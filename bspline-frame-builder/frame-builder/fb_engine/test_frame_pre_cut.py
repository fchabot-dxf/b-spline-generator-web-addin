"""The Send's bodies arrive already cut to the frame (Fred 2026-12-26, "better to cut before"; fb_engine/frame_pre_cut.py),
and a frame cut that remains (an old payload) touches ONLY the Send's own bodies (Fred: "Just single it out";
fb_engine/cut_scope.py).

Pre-cut: the web app's frame payload says `bodiesPreCut: true`; [Send frame] stamps it on the frame component, and the
solid build then builds the sketches and every bar (main and window) but NOT the trim cut and NOT the window hole cut. An
old payload / an untagged frame builds exactly as before: the cuts run.

Scope: with no shown body but the Send's own, the cut keeps isParticipantsAutomated (every board as built); with a
foreign shown body (a STEP Fred imported himself) the cut names the Send's own shown bodies, from the root.
"""
import os
import sys
import types

_ROOT = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

if "adsk" not in sys.modules:
    adsk = types.ModuleType("adsk")
    adsk.core = types.ModuleType("adsk.core")
    adsk.fusion = types.ModuleType("adsk.fusion")
    sys.modules.update({"adsk": adsk, "adsk.core": adsk.core, "adsk.fusion": adsk.fusion})

import pytest  # noqa: E402
from fb_engine import frame_pre_cut as fpc  # noqa: E402
from fb_engine import cut_scope as cs  # noqa: E402
from fb_engine import solid_coordinator  # noqa: E402
from fb_engine import extrusion_engine  # noqa: E402
from fb_engine import declared_profiles as dp  # noqa: E402
from fb_engine.frame_definition import COMMON_FRAME_FEATURES  # noqa: E402
from fb_engine.test_frame_bars import _plans  # noqa: E402
from fb_engine.test_trim_cut_paint import _coordinator  # noqa: E402
from fb_engine.test_cut_both_sides import fake_adsk, _Extrudes, PLANE_Z0, P  # noqa: E402,F401
from fb_engine import test_send_frame as tsf  # noqa: E402


class _Attrs:
    def __init__(self):
        self.items = {}

    def add(self, g, n, v):
        self.items[(g, n)] = types.SimpleNamespace(value=v)

    def itemByName(self, g, n):
        return self.items.get((g, n))


def _comp(name="Frame_1"):
    return types.SimpleNamespace(name=name, attributes=_Attrs())


# ------------------------------------------------------------------ the payload flag
def test_only_a_literal_true_says_pre_cut():
    assert fpc.pre_cut_of({"bodiesPreCut": True}) is True
    for v in (None, False, "true", 1, "1"):
        assert fpc.pre_cut_of({"bodiesPreCut": v}) is False
    assert fpc.pre_cut_of({}) is False and fpc.pre_cut_of(None) is False
    assert fpc.PRE_CUT_KEY == "bodiesPreCut"  # main/frame-panel.js FRAME_PRE_CUT_KEY


def test_the_stamp_is_written_only_when_pre_cut_and_an_untagged_frame_is_cut():
    c = _comp()
    assert fpc.stamp_pre_cut(c, False) is False and c.attributes.items == {}
    assert fpc.pre_cut_on_comp(c) is False
    assert fpc.pre_cut_on_comp(object()) is False  # unreadable = the add-in cuts, as before
    assert fpc.stamp_pre_cut(c, True) is True
    assert c.attributes.items[fpc.PRE_CUT_ATTR].value == fpc.PRE_CUT_ON and fpc.pre_cut_on_comp(c) is True


# ------------------------------------------------------------------ [Send frame] stamps it
def _send(**extra):
    w = tsf.World()
    tsf.send_bspline(w)
    b = tsf.Builds(w)
    r = tsf.sf.send_frame(w, tsf.payload(**extra), lambda: tsf.Body(), tsf.Log(), resolve_template=tsf.resolve_template,
                          build_sketch=b.sketch, build_solid=b.solid, value_input=lambda e: e)
    frame = [c for c in w.components if c.name == "Frame_1"][0]
    return r, frame, b


@pytest.mark.parametrize("extra, stamped", [({"bodiesPreCut": True}, fpc.PRE_CUT_ON), ({}, None), ({"bodiesPreCut": False}, None)])
def test_send_frame_stamps_a_pre_cut_payload_on_the_frame_and_still_builds_its_sketch_and_solid(extra, stamped):
    r, frame, b = _send(**extra)
    assert r["ok"] is True
    a = frame.attributes.itemByName(*fpc.PRE_CUT_ATTR)
    assert (a.value if a else None) == stamped
    assert len(b.sketch_calls) == 1  # the frame's sketches are built either way (Pull from Fusion reads them)
    assert "bodiesPreCut" not in b.sketch_calls[0]["data"]["ui_data"]  # never a user parameter


# ------------------------------------------------------------------ the solid build hands it to the extruder
def _run_solid(monkeypatch, comp, to_face_body=None, design=None):
    monkeypatch.setattr(solid_coordinator.timeline_order, "ensure_frame_before_inlay", lambda *a, **k: {})
    strategy = types.SimpleNamespace(capture=lambda b: None, restore=lambda b, c: None, finish=lambda *a: None)
    sc = _coordinator([], strategy)
    if to_face_body is not None:
        sc.to_face = types.SimpleNamespace(body=to_face_body)
    if design is not None:
        sc.design = design
    sc.discovery.find_frame_component = lambda: comp
    seen = {}
    sc.extrusion_engine.extrude_profiles = lambda *a, **k: (seen.update(k), [])[1]
    sc.extrusion_engine.failed = []
    sc.run("Frame_1")
    return seen


@pytest.mark.parametrize("pre_cut, expected", [(False, True), (True, False)])
def test_the_solid_build_skips_the_cut_only_on_a_pre_cut_frame(monkeypatch, pre_cut, expected):
    comp = _comp()
    fpc.stamp_pre_cut(comp, pre_cut)
    assert _run_solid(monkeypatch, comp).get("cut") is expected


# ------------------------------------------------------------------ the extruder: pre-cut drops the cuts
def _extrude(**kw):
    e = extrusion_engine.ExtrusionEngine.__new__(extrusion_engine.ExtrusionEngine)
    e.log = types.SimpleNamespace(log=lambda *a, **k: None)
    built = []
    e._collect_declared = lambda sketch, frame, start: _plans()
    e._extrude_one_profile = lambda ex, prof, plan, i, *a, **k: built.append((plan["kind"], plan["order"], plan["name"])) or []
    comp = types.SimpleNamespace(name="Frame_1", features=types.SimpleNamespace(extrudeFeatures=None))
    sketch = types.SimpleNamespace(name="sk", profiles=types.SimpleNamespace(count=5))
    e.extrude_profiles(comp, sketch, "t1", "FACE", "frame_height_offset", "0 in", declared={"features": []}, **kw)
    return built


def test_pre_cut_builds_every_bar_and_no_cut():
    assert _extrude(cut=False) == [("BAR", "bars", "frame_top"), ("BAR", "bars", "frame_left"),
                                   ("BAR", "window_bars", "frame_window_top")]


def test_without_the_flag_every_declared_profile_is_built_as_before():
    assert [k for k, _, _ in _extrude()] == ["BAR", "BAR", "BAR", "SURROUND", "SURROUND"]


def test_pre_cut_with_bars_off_builds_nothing():
    assert _extrude(cut=False, bars=False) == []


# ------------------------------------------------------------------ the cut scope: only the Send's own bodies
class _Occ:
    def __init__(self, path, bodies=(), children=(), parent=None, shown=True):
        self.fullPathName, self.assemblyContext, self.childOccurrences = path, parent, list(children)
        self.bRepBodies = []
        for name, comp, vis in bodies:
            self.bRepBodies.append(types.SimpleNamespace(name=name, assemblyContext=self, isVisible=vis and shown,
                                                         parentComponent=types.SimpleNamespace(name=comp),
                                                         boundingBox=types.SimpleNamespace(minPoint=P(-5, -7, -1), maxPoint=P(5, 7, 4))))


def _world(foreign_shown=True, foreign_hidden=False):
    """A legacy Send: B-Spline Set > Clean (hidden occurrence: panel, surface) + Stamped (panel shown, surface hidden),
    the frame's bars, and Fred's own imported STEP overlapping the panel."""
    bset = _Occ("B-Spline Set:1")
    clean = _Occ("B-Spline Set:1+Clean:1", [("panel", "Clean", True), ("surface", "Clean", True)], parent=bset, shown=False)
    stamped = _Occ("B-Spline Set:1+Stamped:1", [("panel", "Stamped", True), ("surface", "Stamped", False)], parent=bset)
    bset.childOccurrences = [clean, stamped]
    frame = _Occ("Frame_1:1", [("frame_top", "Frame_1", True), ("frame_left", "Frame_1", True)])
    occs = [bset, clean, stamped, frame]
    if foreign_shown:
        occs.append(_Occ("Fred import:1", [("Body1", "Fred import", True)]))
    if foreign_hidden:
        occs.append(_Occ("Old copy:1", [("Body1", "Old copy", False)]))
    root = types.SimpleNamespace(bRepBodies=[], allOccurrences=occs)
    return types.SimpleNamespace(rootComponent=root), clean.bRepBodies[0], {o.fullPathName: o for o in occs}


def test_with_only_the_sends_own_bodies_shown_the_cut_stays_automated():
    design, core, _ = _world(foreign_shown=False, foreign_hidden=True)  # a hidden body is never an automated participant
    plan = cs.plan_cut_scope(design, core, _comp())
    assert plan["participants"] is None and plan["foreign"] == []
    assert sorted(cs.body_key(b) for b in plan["own"]) == [
        ("B-Spline Set:1+Clean:1", "panel"), ("B-Spline Set:1+Clean:1", "surface"),
        ("B-Spline Set:1+Stamped:1", "panel"), ("B-Spline Set:1+Stamped:1", "surface")]


def test_a_foreign_shown_body_is_never_a_participant_the_sends_own_shown_bodies_are():
    design, core, _ = _world(foreign_shown=True)
    plan = cs.plan_cut_scope(design, core, _comp())
    assert plan["foreign"] == [("Fred import:1", "Body1")]
    # exactly what the automated cut chose of the Send's own (the shown Stamped panel), and nothing else
    assert [cs.body_key(b) for b in plan["participants"]] == [("B-Spline Set:1+Stamped:1", "panel")]


def test_a_core_body_with_no_bspline_set_above_it_keeps_the_cut_of_before():
    body = types.SimpleNamespace(name="panel", assemblyContext=None)
    assert cs.plan_cut_scope(None, body, _comp()) == {"own": None, "participants": None, "foreign": []}


def test_the_solid_build_hands_the_scope_to_the_extruder(monkeypatch):
    design, core, _ = _world(foreign_shown=True)
    seen = _run_solid(monkeypatch, _comp(), to_face_body=core, design=design)
    assert [cs.body_key(b) for b in seen["participants"]] == [("B-Spline Set:1+Stamped:1", "panel")]
    assert len(seen["reach_bodies"]) == 4  # the flat back's reach: the Send's own bodies, hidden ones too


def test_a_pre_cut_frame_hands_no_participants(monkeypatch):
    design, core, _ = _world(foreign_shown=True)
    comp = _comp()
    fpc.stamp_pre_cut(comp, True)
    seen = _run_solid(monkeypatch, comp, to_face_body=core, design=design)
    assert seen["cut"] is False and seen["participants"] is None


TRIM = [f for f in COMMON_FRAME_FEATURES if f["id"] == "trim"][0]


def _engine(design, participants=None, reach=None, back_mode=None):
    e = extrusion_engine.ExtrusionEngine.__new__(extrusion_engine.ExtrusionEngine)
    e.log = types.SimpleNamespace(log=lambda *a, **k: None)
    e.design, e.back_mode, e.cut_participants, e.reach_bodies = design, back_mode, participants, reach
    return e


def test_explicit_participants_name_only_the_sends_bodies(fake_adsk):
    design, core, _ = _world()
    own = [core]
    ex = _Extrudes()
    _engine(design, participants=own)._extrude_one_profile(ex, PLANE_Z0, dp.extrude_plan(TRIM, None, "x"), 0, "t1", "FACE", "Frame_1")
    i = ex.inputs[0]
    assert i.isParticipantsAutomated is False and i.participantBodies == own


def test_no_participants_keeps_the_automated_cut(fake_adsk):
    design, _, _ = _world(foreign_shown=False)
    ex = _Extrudes()
    _engine(design)._extrude_one_profile(ex, PLANE_Z0, dp.extrude_plan(TRIM, None, "x"), 0, "t1", "FACE", "Frame_1")
    assert ex.inputs[0].isParticipantsAutomated is True


def test_a_scoped_cut_on_the_legacy_board_is_built_from_the_root(fake_adsk):
    design, core, occs = _world()
    root_ex = _Extrudes()
    frame_occ = occs["Frame_1:1"]
    design.rootComponent.features = types.SimpleNamespace(extrudeFeatures=root_ex)
    design.rootComponent.allOccurrencesByComponent = lambda c: types.SimpleNamespace(count=1, item=lambda k: frame_occ)
    e = _engine(design)
    e._collect_declared = lambda sketch, frame, start: [(types.SimpleNamespace(
        area=1.0, plane=PLANE_Z0.plane, createForAssemblyContext=lambda occ: ("proxy", occ)), dp.extrude_plan(TRIM, None, "x"), 0)]
    own_ex = _Extrudes()
    comp = types.SimpleNamespace(name="Frame_1", features=types.SimpleNamespace(extrudeFeatures=own_ex))
    sketch = types.SimpleNamespace(name="sk", profiles=types.SimpleNamespace(count=1))
    e.extrude_profiles(comp, sketch, "t1", "FACE", "x", "0 in", declared={"features": []}, participants=[core])
    assert own_ex.inputs == [] and len(root_ex.inputs) == 1
    assert root_ex.inputs[0].participantBodies == [core] and root_ex.inputs[0].isParticipantsAutomated is False


def test_a_flat_backs_reach_is_measured_over_the_sends_own_bodies(fake_adsk):
    far = types.SimpleNamespace(boundingBox=types.SimpleNamespace(minPoint=P(0, 0, -50), maxPoint=P(1, 1, 50)))
    design = types.SimpleNamespace(rootComponent=types.SimpleNamespace(bRepBodies=[far], allOccurrences=[]))
    own = types.SimpleNamespace(boundingBox=types.SimpleNamespace(minPoint=P(0, 0, -1), maxPoint=P(1, 1, 4)))
    assert _engine(design, reach=[own])._cut_reach_cm(PLANE_Z0) == pytest.approx(4)
    assert _engine(design)._cut_reach_cm(PLANE_Z0) == pytest.approx(50)  # unknown scope: every body, as before


# ------------------------------------------------------------------ the extruder: a pre-cut bar EXTENDS the underside
BARS = [f for f in COMMON_FRAME_FEATURES if f["id"] == "bars"][0]


def _bar_chained(fake_adsk, monkeypatch, **kw):
    """The isChained a bar's to-face extent is created with, through the real extrude_profiles + _extrude_one_profile."""
    seen = []
    monkeypatch.setattr(fake_adsk.fusion, "ToEntityExtentDefinition", types.SimpleNamespace(
        create=lambda face, chained, off: seen.append((face, chained)) or ("toEntity", off)), raising=False)
    e = extrusion_engine.ExtrusionEngine.__new__(extrusion_engine.ExtrusionEngine)
    e.log = types.SimpleNamespace(log=lambda *a, **k: None)
    e.design = None
    e._collect_declared = lambda sketch, frame, start: [(PLANE_Z0, dp.extrude_plan(BARS, "frame_right", start), 1)]
    comp = types.SimpleNamespace(name="Frame_1", features=types.SimpleNamespace(extrudeFeatures=_Extrudes()))
    sketch = types.SimpleNamespace(name="sk", profiles=types.SimpleNamespace(count=1))
    e.extrude_profiles(comp, sketch, "t1", "FACE", "frame_height_offset", "0 in", declared={"features": []}, **kw)
    assert e.failed == [] and len(seen) == 1 and seen[0][0] == "FACE"
    return seen[0][1]


def test_a_pre_cut_bar_extends_the_underside_face_instead_of_chaining_to_the_panels_walls(fake_adsk, monkeypatch):
    """Live 2027-01-01 (main 11d9bcdd, T1 hourglass 7 x 9 with bricks, fixture in the fix's notes): the pre-cut panel's
    edge IS the bar profile's outer edge, to ~0.002 mm (the STEP's cut is a fitted curve, the sketch's an arc). Chained,
    the profile's hairline past the panel found no face: frame_right / frame_left refused, EXTRUDE_CREATION_FAIL_ERROR
    'The extrusion profile falls outside the boundary of the selected body', ~10 s each. Not chained (Fusion extends
    the underside face) both built in 0.6 s; frame_top / frame_bottom came out identical either way (volume, faces)."""
    assert _bar_chained(fake_adsk, monkeypatch, cut=False) is False
    assert fpc.TO_FACE_CHAINED_BY_PRE_CUT == {False: True, True: False}


def test_a_bar_on_a_panel_the_add_in_cuts_is_chained_as_before(fake_adsk, monkeypatch):
    assert _bar_chained(fake_adsk, monkeypatch) is True
    assert _bar_chained(fake_adsk, monkeypatch, cut=True) is True
