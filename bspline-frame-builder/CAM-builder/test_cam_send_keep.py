"""send-keep-cam (Fred, "If there, yes keep"): a replace-Send KEEPS the CAM that is there and points it at the new board.

MEASURED live 2026-12-28 (2 geometries x legacy root / tagged board, scratch docs; .evidence/send-keep-cam/probe.jsonl):
after the Send every setup's models read EMPTY; when Manufacture activates Fusion rebuilds the B-spline / Frame MMs from
the design and drops our filter features (each then holds the whole board); every operation stays, marked out of date.
Re-running each MM's own rule in place, then re-binding each declared setup to its MM (per role -- a tagged board's BUILD
has no Stock setup, so find_reusable_build is None there) and each setup of the user's own at its recorded model paths,
gave valid models and, after a plain generate, valid toolpaths. Fakes follow test_cam_reuse.py's shapes.

Run with:
    cd bspline-frame-builder/CAM-builder
    python -m pytest test_cam_send_keep.py
"""
import os
import sys
import types

_HERE = os.path.dirname(os.path.realpath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from test_cam_reuse import eng, _Coll, _MM, _Setup, _Cam, _full_build  # noqa: E402,F401


class _Body:
    def __init__(self, name, path=None):
        self.name = name
        self.objectType = 'adsk::fusion::BRepBody'
        self.assemblyContext = types.SimpleNamespace(fullPathName=path) if path else None


class _Occ:
    def __init__(self, path, bodies=(), component=None):
        self.fullPathName = path
        self.bRepBodies = _Coll(bodies)
        self.component = component or types.SimpleNamespace(bRepBodies=_Coll(bodies))


def _design(occs):
    return types.SimpleNamespace(rootComponent=types.SimpleNamespace(allOccurrences=_Coll(occs)))


def _quiet(monkeypatch, sb):
    monkeypatch.setattr(sb, '_propagate_part_position_pass', lambda setups, logger, cam=None: None)
    monkeypatch.setattr(sb, '_saved_stock_dims', lambda cam: None)


# ---- per role ----

def test_a_build_without_its_stock_setup_still_re_binds_every_other_role(eng, monkeypatch):
    # a tagged board's BUILD makes no Stock setup (measured): the whole-build reuse refuses it, the per-role keep does not
    sb = eng.sb
    _quiet(monkeypatch, sb)
    cam, names = _full_build(eng, m=lambda mms, setups: setups.pop(0))
    assert sb.find_reusable_build(cam, names) is None
    mms = {r: m for r, m in zip(eng.mm.MM_RULES, cam.manufacturingModels)}
    out = sb.update_roles_in_place(cam, mms)
    assert [s.name for s in out] == [s['name'] for s in sb.SETUP_SPECS if s['name'] != 'Stock']
    for s in out:
        spec = next(x for x in sb.SETUP_SPECS if x['name'] == s.name)
        assert list(s.models) == [f"{spec['mm_rule']}-body"]        # the MM's CURRENT body


def test_a_role_whose_mm_is_gone_is_skipped_never_created(eng, monkeypatch):
    sb = eng.sb
    _quiet(monkeypatch, sb)
    cam, _ = _full_build(eng)
    mms = {r: m for r, m in zip(eng.mm.MM_RULES, cam.manufacturingModels) if r != 'frame'}
    n_setups = cam.setups.count
    out = sb.update_roles_in_place(cam, mms)
    assert 'Frame' not in [s.name for s in out] and cam.setups.count == n_setups


# ---- the user's own setups ----

def test_the_users_own_setups_are_recorded_declared_ones_are_not(eng):
    sb = eng.sb
    cam, _ = _full_build(eng)
    mine = _Setup('My setup')
    mine.models = _Coll([_Body('panel', 'CAM Component:1+(Unsaved):1+Rose:1+B-Spline Set:1+Stamped:1')])
    whole_mm = _Setup('Bound to an MM')
    whole_mm.models = _Coll([types.SimpleNamespace(objectType='adsk::fusion::Occurrence', fullPathName='MM:1')])
    twin_a, twin_b = _Setup('Twin'), _Setup('Twin')
    for t in (twin_a, twin_b):
        t.models = _Coll([_Body('panel', 'X:1')])
    cam.setups.extend([mine, whole_mm, twin_a, twin_b])
    cam.setups[1].models = _Coll([_Body('panel', 'MM - B-spline set:3+(Unsaved):1')])   # a declared one, bound
    rec = eng.co.record_for_send(cam)
    assert rec == {'My setup': [('CAM Component:1+(Unsaved):1+Rose:1+B-Spline Set:1+Stamped:1', 'panel')]}


def test_a_recorded_design_body_is_found_again_under_the_setups_cam_context(eng):
    sb = eng.sb
    new_panel, other = _Body('panel'), _Body('panel')
    cands = [('Rose:1+B-Spline Set:1+Stamped:1', 'panel', new_panel), ('Rose:1+B-Spline Set:1+Clean:1', 'panel', other)]
    assert sb.resolve_model_ref('CAM Component:1+(Unsaved):1+Rose:1+B-Spline Set:1+Stamped:1', 'panel', cands) is new_panel
    assert sb.resolve_model_ref('CAM Component:1+(Unsaved):1+Rose:1+B-Spline Set:1+Stamped:1', 'surface', cands) is None
    # a '+' boundary, never a bare suffix: 'xRose:1+...' is not under 'Rose:1+...'
    assert sb.resolve_model_ref('xRose:1+B-Spline Set:1+Stamped:1', 'panel', cands) is None


def test_an_mm_body_wins_over_the_design_body_its_path_also_ends_with(eng):
    sb = eng.sb
    design_body, mm_body = _Body('panel'), _Body('panel')
    cands = [('B-Spline Set:1+Stamped:1', 'panel', design_body),
             ('Manufacturing Models:1+MM - B-spline set:3+(Unsaved):1+B-Spline Set:1+Stamped:1', 'panel', mm_body)]
    path = 'Manufacturing Models:1+MM - B-spline set:3+(Unsaved):1+B-Spline Set:1+Stamped:1'
    assert sb.resolve_model_ref(path, 'panel', cands) is mm_body


def test_rebind_recorded_points_an_emptied_setup_at_the_new_body_and_leaves_a_live_one(eng):
    sb = eng.sb
    new_panel = _Body('panel')
    design = _design([_Occ('Rose:1+B-Spline Set:1+Stamped:1', [new_panel])])
    dead, live = _Setup('Dead'), _Setup('Live')
    live.models = _Coll([_Body('panel', 'Q:1')])
    held = list(live.models)
    cam = _Cam([], [dead, live])
    rec = {'Dead': [('CAM Component:1+(Unsaved):1+Rose:1+B-Spline Set:1+Stamped:1', 'panel')],
           'Live': [('Q:1', 'panel')]}
    logged = []
    log = types.SimpleNamespace(log=lambda m, level='INFO': logged.append((level, m)))
    out = sb.rebind_recorded(cam, design, rec, log)
    assert out == {'Dead': 1} and list(dead.models) == [new_panel]
    assert list(live.models) == held


def test_a_recorded_body_that_is_gone_is_logged_and_the_setup_left_alone(eng):
    sb = eng.sb
    dead = _Setup('Dead')
    cam = _Cam([], [dead])
    logged = []
    log = types.SimpleNamespace(log=lambda m, level='INFO': logged.append((level, m)))
    out = sb.rebind_recorded(cam, _design([]), {'Dead': [('Rose:1+Gone:1', 'panel')]}, log)
    assert out == {} and list(dead.models) == []
    assert any(lv == 'WARNING' and 'pick its model again' in m for lv, m in logged)


# ---- the MMs ----

def test_every_existing_mm_gets_its_own_rule_again_in_place(eng, monkeypatch):
    mm = eng.mm
    calls = []
    monkeypatch.setattr(mm, 'get_design', lambda app, logger=None: None)
    eng.adsk.core.Application = types.SimpleNamespace(get=lambda: None)
    monkeypatch.setattr(mm, '_apply_occurrence_filter', lambda m, rule, c, l: calls.append(('filter', rule, m.name)) or (1, 1, 0))
    monkeypatch.setattr(mm, '_apply_bspline_panel_filter', lambda m, l: calls.append(('panel', m.name)))
    monkeypatch.setattr(mm, '_populate_frame_geometry', lambda m, d, l: calls.append(('layout', m.name)))
    names = {r: mm._mm_display_name(r) for r in mm.MM_RULES}
    cam = _Cam([_MM(names['bspline_set']), _MM(names['frame'])], [])        # no Stock MM: skipped, not made
    out = mm.refilter_in_place(cam, design=None)
    assert sorted(out) == ['bspline_set', 'frame'] and cam.manufacturingModels.count == 2
    assert calls == [('filter', 'bspline_set', names['bspline_set']), ('panel', names['bspline_set']),
                     ('filter', 'frame', names['frame']), ('layout', names['frame'])]


# ---- the coordinator: the order and the report ----

def test_keep_after_send_activates_manufacture_first_then_mms_then_setups_then_own(eng, monkeypatch):
    co = eng.co
    seen = []
    monkeypatch.setattr(co.cam_workspace, 'activate_manufacture_workspace', lambda app=None, logger=None: seen.append('manufacture') or True)
    monkeypatch.setattr(co.mm_builder, 'refilter_in_place', lambda cam, d, l=None: seen.append('refilter') or {'bspline_set': 'MM'})
    monkeypatch.setattr(co.setup_builder, 'update_roles_in_place', lambda cam, mms, l=None: seen.append(('roles', mms)) or [types.SimpleNamespace(name='B-spline Top')])
    monkeypatch.setattr(co.setup_builder, 'rebind_recorded', lambda cam, d, rec, l=None: seen.append(('own', rec)) or {'Mine': 1})

    def _op(valid, has=True):
        return types.SimpleNamespace(hasToolpath=has, isToolpathValid=valid)
    s1 = types.SimpleNamespace(allOperations=_Coll([_op(False), _op(False)]))
    s2 = types.SimpleNamespace(allOperations=_Coll([_op(True), _op(False, has=False)]))
    rep = co.keep_after_send(_Cam([], [s1, s2]), design=None, recorded={'Mine': [('p', 'panel')]})
    assert seen == ['manufacture', 'refilter', ('roles', {'bspline_set': 'MM'}), ('own', {'Mine': [('p', 'panel')]})]
    assert rep == {'mms': ['bspline_set'], 'setups': ['B-spline Top'], 'own': {'Mine': 1}, 'ops': 4, 'outdated': 2}
