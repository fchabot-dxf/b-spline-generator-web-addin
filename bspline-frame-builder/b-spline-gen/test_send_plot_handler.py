"""
Fred 2026-12-31 ("the problem is aligning the two together, which fusion does well"): the palette's 'send_plot' action
(main/plot-send.js) puts the Plots' pen lines in the carving body's own component -- the PROJECT's board's Stamped
component, found in the design as it stands -- as one sketch per row, named as the row is, in the sketch groups Plot > Fill / Outline
(fb_engine/plot_curves.py), replaces the Plot sketches of an earlier send, runs the ray-cast check and reports send_plot_result {ok, pens, curves, failed, check, error}.
A long message arrives through the Send's chunked transfer, named by generate_start's `action`.
"""
import json
import os
import sys
import types

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)
_FB = os.path.join(os.path.dirname(_HERE), 'frame-builder')
if _FB not in sys.path:
    sys.path.insert(0, _FB)

from test_svg_layer_import_plan import _bspline_gen as bsg  # noqa: E402  (same adsk stubs + loader)
from fb_engine import plot_curves  # noqa: E402

import pytest  # noqa: E402

PAYLOAD = {'version': 1, 'units': 'in', 'orientation': 'z-up', 'board': {'id': 'kabc0001'},
           'pens': [{'name': 'Blue fill', 'group': 'Fill', 'colour': '#1f4fd8', 'widthMm': 0.5,
                     'curves': [[0, 0, 0.5, 1, 0, 0.5, 2, 0, 0.5, 3, 0, 0.5]]},
                    {'name': 'Blue outline', 'colour': '#1f4fd8', 'widthMm': 0.5, 'curves': [[0, 1, 0.5, 1, 1, 0.5]]}]}
NAMES = ['Blue fill', 'Blue outline']   # the sketch names = the rows' names as sent; GROUPS: a row with no `group` is an Outline
GROUPS = ['Fill', 'Outline']


class _Pal:
    def __init__(self):
        self.sent = []

    def sendInfoToHTML(self, action, data):
        self.sent.append((action, json.loads(data)))


@pytest.fixture
def env(monkeypatch):
    pal = _Pal()
    design = types.SimpleNamespace(name='design')
    app = types.SimpleNamespace(activeProduct=design,
                                userInterface=types.SimpleNamespace(palettes=types.SimpleNamespace(itemById=lambda _id: pal)))
    monkeypatch.setattr(bsg, 'app', app, raising=False)
    monkeypatch.setattr(bsg, '_log', lambda msg: None)
    monkeypatch.setattr(bsg.adsk.fusion, 'Design', types.SimpleNamespace(cast=lambda x: x), raising=False)
    calls = {'order': [], 'other': []}
    carved = types.SimpleNamespace(name='Stamped')

    def fake_scope(des, target, board, params):
        calls['resolved'] = (des, target, board)
        return 'the-project-board'
    monkeypatch.setattr(bsg, '_resolve_send_scope', fake_scope)

    def fake_carved(des, scope):
        calls['carved_for'] = (des, scope)
        return calls.get('carved', carved)
    monkeypatch.setattr(bsg, '_find_carved_component', fake_carved)

    def fake_remove(comp):
        calls['order'].append(('remove', comp))
        return ['Plot \u00b7 Old']
    monkeypatch.setattr(plot_curves, 'remove_plot_sketches', fake_remove)

    def fake_build(comp, rows, core, log=None):
        calls['order'].append(('build', comp, [n for n, _, _ in rows]))
        calls['groups'] = [plot_curves.plot_group(pen) for _, pen, _ in rows]
        return [{'name': n, 'sketch': object(), 'splines': len(c), 'lines': 0, 'points': 4, 'failed': 0} for n, _, c in rows]
    monkeypatch.setattr(plot_curves, 'build_plot_sketches', fake_build)

    def fake_check(comp, built, core, fusion, up):
        calls['order'].append(('check', comp, up))
        return {'samples': 200, 'misses': 0, 'maxMm': 0.012, 'p99Mm': 0.004, 'meanMm': 0.001, 'worst': None, 'pens': []}
    monkeypatch.setattr(plot_curves, 'check_on_body', fake_check)
    # a Plot send builds no body and clears nothing
    for name in ('_remove_last_import', '_delete_bspline_sets', '_delete_frames', '_clear_custom_graphics', '_clear_cam_build'):
        monkeypatch.setattr(bsg, name, (lambda n: (lambda *a, **k: calls['other'].append(n)))(name))
    return types.SimpleNamespace(pal=pal, design=design, calls=calls, carved=carved)


def _notify(action, data):
    bsg.PaletteHTMLEventHandler().notify(types.SimpleNamespace(action=action, data=data if isinstance(data, str) else json.dumps(data)))


def test_the_pens_go_into_the_projects_boards_stamped_component_and_the_check_is_reported(env):
    _notify('send_plot', PAYLOAD)
    assert env.calls['resolved'] == (env.design, 'replace', {'id': 'kabc0001', 'name': 'Board'})
    assert env.calls['carved_for'] == (env.design, 'the-project-board')
    assert env.calls['order'] == [('remove', env.carved), ('build', env.carved, NAMES),
                                  ('check', env.carved, (0.0, 0.0, 1.0))]
    action, r = env.pal.sent[-1]
    assert action == 'send_plot_result'
    assert env.calls['groups'] == GROUPS
    assert r['ok'] is True and r['pens'] == NAMES and r['curves'] == 2 and r['failed'] == 0 and r['error'] is None
    assert r['check']['maxMm'] == 0.012 and r['check']['misses'] == 0


def test_nothing_else_is_touched(env):
    _notify('send_plot', PAYLOAD)
    assert env.calls['other'] == []


def test_a_y_up_payload_checks_along_y(env):
    _notify('send_plot', dict(PAYLOAD, orientation='y-up'))
    assert env.calls['order'][-1] == ('check', env.carved, (0.0, 1.0, 0.0))


def test_a_board_not_in_the_design_is_reported_and_nothing_is_built(env):
    env.calls['carved'] = None
    _notify('send_plot', PAYLOAD)
    action, r = env.pal.sent[-1]
    assert action == 'send_plot_result' and r['ok'] is False and 'Send the board first' in r['error'] and 'Stamped' not in r['error']
    assert env.calls['order'] == []


def test_no_design_and_no_line_are_reported_not_raised(env, monkeypatch):
    _notify('send_plot', {'pens': []})
    assert env.pal.sent[-1][1]['ok'] is False and 'no Plot line' in env.pal.sent[-1][1]['error']
    monkeypatch.setattr(bsg.app, 'activeProduct', None)
    _notify('send_plot', PAYLOAD)
    assert env.pal.sent[-1][1]['ok'] is False and 'No active Fusion design' in env.pal.sent[-1][1]['error']
    _notify('send_plot', 'not json')
    assert env.pal.sent[-1][1]['ok'] is False
    assert env.calls['order'] == []


def test_a_failed_check_still_reports_the_built_curves(env, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError('no ray')
    monkeypatch.setattr(plot_curves, 'check_on_body', boom)
    _notify('send_plot', PAYLOAD)
    r = env.pal.sent[-1][1]
    assert r['ok'] is True and r['curves'] == 2 and r['check'] is None


def test_a_chunked_message_named_send_plot_reaches_the_same_handler_and_never_the_send(env, monkeypatch):
    generated = []
    monkeypatch.setattr(bsg.PaletteHTMLEventHandler, '_handle_generate', lambda self, data, step_text=None: generated.append(data))
    text = json.dumps(PAYLOAD)
    _notify('generate_start', {'totalChunks': 2, 'action': 'send_plot'})
    _notify('generate_chunk', {'index': 0, 'data': text[:40]})
    _notify('generate_chunk', {'index': 1, 'data': text[40:]})
    _notify('generate_finish', {})
    assert generated == []
    assert env.pal.sent[-1][0] == 'send_plot_result' and env.pal.sent[-1][1]['ok'] is True
    assert env.calls['order'][1] == ('build', env.carved, NAMES)


def test_a_chunked_message_with_no_action_is_still_the_send(env, monkeypatch):
    generated = []
    monkeypatch.setattr(bsg.PaletteHTMLEventHandler, '_handle_generate', lambda self, data, step_text=None: generated.append(data))
    _notify('generate_start', {'totalChunks': 1})
    _notify('generate_chunk', {'index': 0, 'data': '{"params": {"widthIn": 7}}'})
    _notify('generate_finish', {})
    assert generated == [{'params': {'widthIn': 7}}]
    assert env.pal.sent == []


def _set(*names):
    """A B-Spline Set occurrence as Fusion hands it: child occurrences, each with its component (name as the STEP import
    leaves it, "Stamped (1)" in a second board)."""
    kids = [types.SimpleNamespace(isValid=True, component=types.SimpleNamespace(name=n), childOccurrences=types.SimpleNamespace(count=0))
            for n in names]
    return types.SimpleNamespace(component=types.SimpleNamespace(name='B-Spline Set'),
                                 childOccurrences=types.SimpleNamespace(count=len(kids), item=lambda i: kids[i]))


def _comp(occ, name):
    kids = occ.childOccurrences
    return next(kids.item(i).component for i in range(kids.count) if kids.item(i).component.name == name)


def test_the_carved_component_is_the_boards_sets_stamped_one(monkeypatch):
    clean_only, both = _set('Clean'), _set('Clean (1)', 'Stamped (1)')
    monkeypatch.setattr(bsg, '_bspline_set_occurrences',
                        lambda des, scope=None: [clean_only, both] if scope == 'board' else [])
    assert bsg._find_carved_component('des', 'board') is _comp(both, 'Stamped (1)')   # a Stamped wins over an earlier Clean
    assert bsg._find_carved_component('des', 'another') is None


def test_a_board_with_no_stamped_relief_takes_its_clean_component(monkeypatch):
    """Live 2027-01-01 (main 11d9bcdd): a board with nothing stamped is sent as ONE variant (bases=Clean), so its Set
    holds no Stamped component and Send Plot lines was refused with 'Send the board first'. Its Clean body IS the
    carved surface then (the Plot is draped on those same heights)."""
    clean_only = _set('Clean')
    monkeypatch.setattr(bsg, '_bspline_set_occurrences', lambda des, scope=None: [clean_only])
    assert bsg._find_carved_component('des', 'board') is _comp(clean_only, 'Clean')
    assert bsg._find_stamped_component(clean_only) is None   # the carving sketches' own rule stays: never Clean
