"""
FB-APP S5 (F10): [Send frame] (fb_engine/send_frame.py) on a fake Fusion
world: a timeline (the SAME FakeItem/FakeTimeline shapes test_timeline_order
drives the real FB-ORDER with), components, occurrences and attributes that
delete with their owners. The REAL ensure_frame_before_inlay runs; only the
two builds are stand-ins that add what the live builds were MEASURED to add
(F2/F3: the Frame_N occurrence + 3 sketches; 4 bar extrudes in Frame_N + the
TRIM_CUT in Clean, tagged FrameComponent).

Run with:
    cd bspline-frame-builder/frame-builder
    python -m pytest fb_engine/test_send_frame.py
"""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.realpath(__file__))))

from fb_engine.test_timeline_order import FakeItem, FakeTimeline  # noqa: E402  (shared fakes)
from fb_engine.timeline_order import ensure_frame_before_inlay, FRAME_MEMBER_ATTR  # noqa: E402
from fb_engine.template_resolver import resolve_template  # noqa: E402
from fb_engine import send_frame as sf  # noqa: E402

# H23 item 37: this whole file drives a fake Fusion world -- _face_downward_z's own real
# collaborator (a function building an adsk.core.Point2D, late-bound so this takes) is never
# wanted here; the fake evaluators below (FlatEvaluator) don't care what type a UV point is.
sf._uv_point = lambda u, v: (u, v)


# ------------------------------------------------------------------ fake world
class Attrs:
    def __init__(self, world, owner):
        self._w, self._o = world, owner

    def add(self, group, name, value):
        self._w.attributes.append(Attr(group, name, value, self._o))

    def itemByName(self, group, name):
        for a in self._w.attributes:
            if a.parent is self._o and (a.groupName, a.name) == (group, name):
                return a
        return None


class Attr:
    def __init__(self, group, name, value, parent):
        self.groupName, self.name, self.value, self.parent = group, name, value, parent


class Comp:
    def __init__(self, world, name):
        self.name = name
        self.attributes = Attrs(world, self)


class Entity:
    """A timeline item's entity: `.component` (an occurrence creation) or
    `.parentComponent` (built inside a component), plus attributes."""

    def __init__(self, world, name, parent, creates=None):
        self._w, self.name = world, name
        self.parentComponent = parent
        if creates is not None:
            self.component = creates
        self.attributes = Attrs(world, self)

    def deleteMe(self):
        self._w.explicit_deletes.append(self.name)  # H23 item 55: which ones get an EXPLICIT call
        self._w.delete_entity(self)


class FakeUserParam:
    def __init__(self, world, name, expr):
        self._w, self.name, self.expression = world, name, expr
        self.attributes = Attrs(world, self)
        self.dependents = 0

    @property
    def dependentParameters(self):
        return type("Coll", (), {"count": self.dependents})()

    def deleteMe(self):
        del self._w.user_params[self.name]


class FakeUserParams:
    """design.userParameters (F22: only panel_lip goes through it; the template params stay in World.params)."""

    def __init__(self, world):
        self._w = world

    def itemByName(self, name):
        return self._w.user_params.get(name)

    def add(self, name, value_input, unit, comment):
        p = FakeUserParam(self._w, name, value_input)
        self._w.user_params[name] = p
        return p


class World:
    def __init__(self):
        self.user_params = {}
        self.userParameters = FakeUserParams(self)
        self.attributes = []
        self.timeline = FakeTimeline([])
        self.root = Comp(self, "(Root)")
        self.clean = Comp(self, "Clean")
        self.components = []
        self.rootComponent = self  # allOccurrencesByComponent lives on the root component
        self.params = {}
        self.explicit_deletes = []  # H23 item 55: every entity.deleteMe() CALL, not the cascade it triggers

    # design API ---------------------------------------------------------
    def findAttributes(self, group, name):
        return [a for a in self.attributes if (a.groupName, a.name) == (group, name)]

    def allOccurrencesByComponent(self, comp):
        return [it.entity for it in self.timeline.items if getattr(it.entity, "component", None) is comp]

    # world building -----------------------------------------------------
    def add_item(self, name, parent, creates=None):
        e = Entity(self, name, parent, creates)
        it = FakeItem(name, self.timeline)
        it.entity = e
        self.timeline.items.append(it)
        return e

    def delete_entity(self, e):
        comp = getattr(e, "component", None)
        doomed = {e}
        if comp is not None:  # deleting an occurrence deletes everything built inside its component
            doomed |= {it.entity for it in self.timeline.items if it.entity.parentComponent is comp}
            self.components.remove(comp)
            self.attributes = [a for a in self.attributes if a.parent is not comp]
        self.timeline.items = [it for it in self.timeline.items if it.entity not in doomed]
        self.attributes = [a for a in self.attributes if a.parent not in doomed]

    def names(self):
        return self.timeline.names()

    def frame_names(self):
        return [c.name for c in self.components]


def send_bspline(w, layer="L1"):
    """What Send B-spline adds (MEASURED F2): the body block, then the inlay."""
    if not any(n.startswith(" B-Spline Set") for n in w.names()):
        w.add_item(" B-Spline Set:1", w.root)
        w.add_item(" Clean:1", w.root)
        w.add_item("Base Feature1", w.clean)
    w.add_item(f"Plane for {layer} - vbit", w.root)
    w.add_item(f"Source - {layer} - vbit", w.root)


class Vec3:
    def __init__(self, x, y, z):
        self.x, self.y, self.z = x, y, z


class Pt2:
    def __init__(self, x, y):
        self.x, self.y = x, y


class BBox2:
    def __init__(self, u0, v0, u1, v1):
        self.minPoint, self.maxPoint = Pt2(u0, v0), Pt2(u1, v1)


class FlatEvaluator:
    """H23 item 37: a FLAT face (constant normal, unit-Jacobian UV square) -- every
    UV-grid sample agrees, so the area-weighted average trivially equals `nz`
    regardless of grid size. Enough to fake a face's own aggregate score without
    modelling the real curvature the grid-sampling itself is tested against
    separately (TestFaceDownwardZAreaWeighting, below)."""
    def __init__(self, nz):
        self._nz = nz

    def parametricRange(self):
        return BBox2(0, 0, 1, 1)

    def getNormalAtParameter(self, _pt):
        return True, Vec3(0, 0, self._nz)

    def getFirstDerivative(self, _pt):
        return True, Vec3(1, 0, 0), Vec3(0, 1, 0)  # orthonormal -> |dU x dV| = 1 everywhere


class Face:
    def __init__(self, nz, area=1.0):
        """A face whose area-weighted score (_face_downward_z) is exactly `nz`
        (FlatEvaluator) and whose own `.area` is the SEPARATE, real Fusion
        property underside_face's area-dominance check reads -- not derived
        from the evaluator at all, exactly like a real Face."""
        self.evaluator = FlatEvaluator(nz)
        self.area = area


class Body:
    def __init__(self, normals=(1.0, -0.3, -0.998, 0.2), areas=(1.0, 1.0, 100.0, 1.0), faces=None):
        self.faces = faces if faces is not None else [Face(z, a) for z, a in zip(normals, areas)]


class Log:
    def __init__(self):
        self.lines = []

    def log(self, msg, level="INFO"):
        self.lines.append((level, msg))

    def log_error(self, msg):
        self.lines.append(("ERROR", msg))


class Builds:
    """Stand-ins for the two live builds (what F2/F3 measured them to add)."""

    def __init__(self, w):
        self.w, self.sketch_calls, self.solid_calls = w, [], []

    def sketch(self, style_id, external_logger, data):
        self.sketch_calls.append({"style_id": style_id, "data": data})
        w = self.w
        n = 1
        while f"Frame_{n}" in w.frame_names():
            n += 1
        comp = Comp(w, f"Frame_{n}")
        w.components.append(comp)
        comp.attributes.add("FrameBuilder", "ComponentType", "Frame")
        w.add_item(f" Frame_{n}:1", w.root, creates=comp)
        for s in ("T1_1_bounding_box", "T1_2_shape_outline", "T1_3_frame_enclosure"):
            w.add_item(s, comp)
        for k, v in data["ui_data"].items():  # the build turns every ui_data key into a user param
            w.params[k] = v
        ensure_frame_before_inlay(w, comp.name, external_logger)
        return {"ok": True}

    def solid(self, to_face, start_offset_expr, appearance_name, external_logger):
        self.solid_calls.append({"to_face": to_face, "start": start_offset_expr, "wood": appearance_name})
        w = self.w
        comp = w.components[-1]
        for s in ("right", "bottom", "top", "left"):
            w.add_item(f"t1_frame_{s}_Extrude", comp).attributes.add(*FRAME_MEMBER_ATTR, comp.name)
        w.add_item("t1_TRIM_CUT", w.clean).attributes.add(*FRAME_MEMBER_ATTR, comp.name)
        w.params["frame_height_offset"] = start_offset_expr
        ensure_frame_before_inlay(w, comp.name, external_logger)


def payload(**kw):
    p = {"templateId": "template_1", "params": {"frame_thickness": 0.75, "boundingboxoffset": 0.5, "ck_arc_shoulder_weld": 1},
         "seeds": {}, "frameBottomZ": -1.5, "appearance": "3D Oak - Painted"}
    p.update(kw)
    return p


def run(w, pl, body="default"):
    b = Builds(w)
    b_obj = Body() if body == "default" else body
    r = sf.send_frame(w, pl, lambda: b_obj, Log(), resolve_template=resolve_template,
                      build_sketch=b.sketch, build_solid=b.solid, value_input=lambda e: e)
    return r, b


FRAME_BLOCK = [" Frame_1:1", "T1_1_bounding_box", "T1_2_shape_outline", "T1_3_frame_enclosure",
               "t1_frame_right_Extrude", "t1_frame_bottom_Extrude", "t1_frame_top_Extrude", "t1_frame_left_Extrude",
               "t1_TRIM_CUT"]
BODY = [" B-Spline Set:1", " Clean:1", "Base Feature1"]


# ------------------------------------------------------------------ tests
class TestSendFrame:
    def test_bspline_then_frame_gives_body_frame_block_inlay(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload())
        assert r["ok"] and r["error"] is None and r["frame"] == "Frame_1" and r["deleted"] == []
        assert w.names() == BODY + FRAME_BLOCK + ["Plane for L1 - vbit", "Source - L1 - vbit"]

    def test_a_resend_leaves_exactly_one_Frame_1_and_one_trim_cut(self):
        w = World()
        send_bspline(w)
        run(w, payload())
        r, _ = run(w, payload(params={"frame_thickness": 0.5}))
        assert r["ok"] and r["deleted"] == ["Frame_1"] and r["frame"] == "Frame_1"
        assert w.frame_names() == ["Frame_1"]
        assert w.names().count("t1_TRIM_CUT") == 1  # the old one (in Clean) went with its frame
        assert w.names() == BODY + FRAME_BLOCK + ["Plane for L1 - vbit", "Source - L1 - vbit"]

    def test_a_resend_never_explicitly_deletes_a_bar_extrude_only_the_occurrence_and_the_trim_cut(self):
        # H23 item 55 (MEASURED live: each explicit feature deleteMe() on a real document cost
        # ~0.82-0.85s, same per-call cost as item 51's own .reorder() finding -- 5 of T7's 6
        # tagged features were bar extrudes, ~4.1s wasted every re-Send on work the occurrence
        # delete below does for free). A bar extrude lives INSIDE the frame's own component, so
        # it must NOT get its own explicit deleteMe() call -- only the occurrence (which removes
        # every bar with it, for free) and the TRIM_CUT (which lives in Clean, outside the
        # occurrence's own reach) should.
        w = World()
        send_bspline(w)
        run(w, payload())
        before = len(w.explicit_deletes)
        run(w, payload(params={"frame_thickness": 0.5}))
        new_deletes = w.explicit_deletes[before:]
        assert new_deletes == ["t1_TRIM_CUT", " Frame_1:1"], (
            f"expected only the trim cut + the occurrence to be explicitly deleted, got {new_deletes}")
        # the end state is UNCHANGED from the pre-item-55 behavior (test above, same assertion)
        assert w.frame_names() == ["Frame_1"]
        assert w.names().count("t1_TRIM_CUT") == 1
        assert w.names() == BODY + FRAME_BLOCK + ["Plane for L1 - vbit", "Source - L1 - vbit"]

    def test_the_other_order_a_later_inlay_then_a_resend_still_lands_before_every_inlay(self):
        w = World()
        send_bspline(w)
        run(w, payload())
        send_bspline(w, layer="L2")  # Send B-spline again (append): a new inlay after the frame
        r, _ = run(w, payload())
        assert r["ok"] and w.frame_names() == ["Frame_1"]
        assert w.names() == BODY + FRAME_BLOCK + ["Plane for L1 - vbit", "Source - L1 - vbit",
                                                 "Plane for L2 - vbit", "Source - L2 - vbit"]

    def test_no_bspline_body_is_a_clear_error_and_nothing_is_touched(self):
        w = World()
        r, b = run(w, payload(), body=None)
        assert not r["ok"] and "Send B-spline first" in r["error"]
        assert (b.sketch_calls, b.solid_calls, w.names(), w.params) == ([], [], [], {})

    def test_no_frame_chosen_and_an_unknown_template_are_clear_errors(self):
        for pl, text in ((payload(templateId=None), "No frame chosen"), (payload(templateId="nope"), "Unknown frame template")):
            w = World()
            send_bspline(w)
            r, b = run(w, pl)
            assert not r["ok"] and text in r["error"] and b.sketch_calls == []

    def test_a_body_with_no_downward_face_is_a_clear_error(self):
        # H23 item 37: refusal is no longer "nothing clears a numeric bound" (-0.2 used to fail
        # the old -0.7 bound without pointing down at all meaningfully) -- it's "nothing on the
        # body points down, period". Both faces here are level or upward.
        w = World()
        send_bspline(w)
        r, b = run(w, payload(), body=Body(normals=(1.0, 0.3), areas=(1.0, 1.0)))
        assert not r["ok"] and "downward face" in r["error"] and b.sketch_calls == []

    def test_the_build_gets_the_frame_params_and_no_new_user_params(self):
        w = World()
        send_bspline(w)
        pl = payload(params={"frame_thickness": 0.625, "boundingboxoffset": 0.5, "waistReach": 0.3, "bogus": 1},
                     seeds={"waistReach": 0.4, "cornerRadiusTop": 0.2})
        r, b = run(w, pl)
        template, _ = resolve_template("template_1")
        declared = sf.declared_param_names(template)
        ui = b.sketch_calls[0]["data"]["ui_data"]
        assert ui == {"frame_thickness": "0.625", "boundingboxoffset": "0.5"}
        assert set(w.params) - {"frame_height_offset"} <= declared  # every param the build made is a declared one
        assert "waistReach" not in w.params and "cornerRadiusTop" not in w.params  # seeds never become params
        assert b.sketch_calls[0]["style_id"] == "template_1"

    def test_the_solid_goes_to_the_underside_at_the_frame_bottom_in_the_chosen_wood(self):
        w = World()
        send_bspline(w)
        body = Body()
        r, b = run(w, payload(), body=body)
        call = b.solid_calls[0]
        assert call["to_face"] is body.faces[2]  # n.z = -0.998, the downward face
        assert (call["start"], call["wood"]) == ("-1.5 in", "3D Oak - Painted")

    # H23 item 37 retires the two tests that lived here (items 22/23): both pinned the OLD
    # pointOnFace + 4-corner average's own robustness against a tilted corner/sample -- a
    # mechanism the new area-weighted UV grid doesn't have (there is no "corner" any more, just a
    # dense grid). Replaced below with the real population this item was measured against: every
    # one of 7 captured panels' own exact (z, area) face scores (tools/repro/fusion_t11/
    # underside_results_2026-10-02.jsonl + underside_t7_7x9_refused_2026-10-02.jsonl), run through
    # the SAME full send_frame() integration path the old tests used.
    REAL_PANEL_FACE_SCORES = {
        # tag: [(z, area), ...] -- the body's own true underside is always entry 0 (most negative).
        "t11_7x9": [(-0.9086, 231.0), (0.0, 1.1), (0.0, 2.1), (0.0, 3.4), (0.0, 3.4), (0.0, 2.0),
                    (0.0, 1.1), (0.0, 2.8), (0.0, 3.6), (0.0, 1.3), (0.0, 9.3), (0.0, 1.3),
                    (0.0, 3.5), (0.0, 2.8), (0.9339, 239.0)],
        "t1_9x12": [(-0.9288, 615.1), (0.0, 2.1), (0.0, 3.1), (0.0, 2.8), (0.0, 3.0), (0.0, 2.7),
                    (0.0, 9.5), (0.0, 2.7), (0.0, 3.0), (0.0, 2.8), (0.0, 3.2), (0.0, 2.0),
                    (0.0, 10.4), (0.9602, 628.3)],
        "t1_6x9": [(-0.983, 309.7), (0.0, 1.1), (0.0, 2.6), (0.0, 1.8), (0.0, 2.1), (0.0, 2.3),
                   (0.0, 6.8), (0.0, 2.3), (0.0, 2.1), (0.0, 1.8), (0.0, 2.6), (0.0, 1.1),
                   (0.0, 7.5), (0.9518, 320.6)],
        "t10_7x9": [(-0.9522, 345.1), (0.0, 4.3), (0.0, 0.9), (0.0, 2.1), (0.0, 1.3), (0.0, 2.2),
                    (0.0, 8.7), (0.0, 2.2), (0.0, 1.3), (0.0, 2.1), (0.0, 0.9), (0.0, 4.3),
                    (0.0, 9.3), (0.9551, 357.1)],
        "t12_8x10": [(-0.9692, 425.0), (0.0, 4.1), (0.0, 2.3), (0.0, 2.7), (0.0, 2.8), (0.0, 1.0),
                     (0.0, 8.7), (0.0, 1.0), (0.0, 2.8), (0.0, 2.7), (0.0, 2.3), (0.0, 4.1),
                     (0.0, 10.1), (0.9666, 437.3)],
        "t13_12x16": [(-0.9877, 825.8), (0.0, 5.4), (0.0, 2.5), (0.0, 4.0), (0.0, 5.3), (0.0, 6.3),
                      (0.0, 5.3), (0.0, 4.0), (0.0, 2.5), (0.0, 5.4), (0.0, 12.3), (0.9917, 835.8)],
        # H23 item 37's own regression: T7 @ 7x9's true underside (402 in^2) scored -0.6975 and was
        # refused by the old -0.7 bound (margin -0.0025) -- the next-best was -0.5482 at 10.0 in^2.
        "t7_7x9": [(-0.6975, 401.8), (-0.5482, 10.0), (-0.4787, 12.9), (-0.4787, 12.9),
                   (-0.3276, 10.3), (0.737, 441.4)],
    }

    @pytest.mark.parametrize("tag", list(REAL_PANEL_FACE_SCORES))
    def test_the_real_measured_underside_is_found_on_every_captured_panel(self, tag):
        w = World()
        send_bspline(w)
        faces = [Face(z, a) for z, a in self.REAL_PANEL_FACE_SCORES[tag]]
        r, b = run(w, payload(), body=Body(faces=faces))
        assert r["ok"] and r["error"] is None, f"{tag}: {r.get('error')}"
        assert b.solid_calls[0]["to_face"] is faces[0], f"{tag}: wrong face picked"

    def test_an_ambiguous_pick_two_downward_faces_of_comparable_area_is_a_clear_error(self):
        # Neither face dominates (the second is 60% of the first's area, above
        # AREA_DOMINANCE_RATIO) -- refuse loudly rather than guess.
        w = World()
        send_bspline(w)
        a, b_ = Face(-0.9, area=100.0), Face(-0.85, area=60.0)
        r, b = run(w, payload(), body=Body(faces=[a, b_]))
        assert not r["ok"] and "downward face" in r["error"] and b.sketch_calls == []

    def test_seeds_are_reported_not_applied_never_dropped_silently(self):
        w = World()
        send_bspline(w)
        r, _ = run(w, payload(seeds={"waistReach": 0.4}))
        assert r["ok"] and r["seeds"] == {"count": 1, "applied": False, "reason": sf.SEEDS_NOT_APPLIED}
        r, _ = run(w, payload(seeds={}))
        assert r["seeds"] == {"count": 0, "applied": False, "reason": None}


class TestTheTargetFaceIsResolvedWhenUsed:
    def test_the_solid_gets_a_face_resolved_after_the_sketch_build(self):
        # MEASURED live (F11): a face taken up front went invalid by the solid build.
        w = World()
        send_bspline(w)
        bodies = [Body(), Body()]  # the body object as found before, and as found after the sketch build
        calls = []

        def find():
            calls.append(len(calls))
            return bodies[min(len(calls) - 1, 1)]
        b = Builds(w)
        r = sf.send_frame(w, payload(), find, Log(), resolve_template=resolve_template,
                          build_sketch=b.sketch, build_solid=b.solid)
        assert r["ok"] and len(calls) == 2
        assert b.solid_calls[0]["to_face"] is bodies[1].faces[2]  # the fresh one, not the early one


# ------------------------------------------------------------------ F11 option B: seed geometry
from fb_engine.seed_geometry import apply_seed_geometry, SeedGeometryError  # noqa: E402


def _steps(template):
    out = {}
    for sk in template["Sketches"]:
        for b in sk.get("Blocks", []):
            for st in b.get("BuildSequence", []) or []:
                if st.get("Type") in ("Line", "Arc3Point"):
                    out[st["ID"]] = st
                elif st.get("Type") == "Radius":  # (p02_09's DeleteDimension reuses the same Name)
                    out[st["Name"]] = st
    return out


class TestSeedGeometry:
    def test_moves_only_the_named_seeds_as_plain_values(self):
        template, _ = resolve_template("template_1")
        before = _steps(template)
        out = apply_seed_geometry(template, {
            "arc_waist_R": {"points": [[2.8, -0.6], [2.4, 0.0], [2.8, 0.6]]},
            "seed_rad_waist_R": {"radius": 0.7},
        })
        after = _steps(out)
        assert after["arc_waist_R"]["Points"] == [["2.8 in", "-0.6 in"], ["2.4 in", "0.0 in"], ["2.8 in", "0.6 in"]]
        assert after["seed_rad_waist_R"]["Expression"] == "0.7 in"
        assert after["arc_hip_R"] == before["arc_hip_R"]          # untouched
        assert _steps(template)["arc_waist_R"] == before["arc_waist_R"]  # the resolved template is not mutated

    def test_an_unknown_seed_or_a_wrong_point_count_is_refused(self):
        template, _ = resolve_template("template_1")
        for bad in ({"nope": {"points": [[0, 0], [1, 1]]}}, {"arc_waist_R": {"points": [[0, 0], [1, 1]]}},
                    {"seed_rad_waist_R": {"points": [[0, 0]]}}):
            try:
                apply_seed_geometry(template, bad)
                assert False, bad
            except SeedGeometryError:
                pass

    def test_send_frame_passes_the_seed_geometry_to_the_build_never_as_params(self):
        w = World()
        send_bspline(w)
        geo = {"arc_waist_R": {"points": [[2.8, -0.6], [2.4, 0.0], [2.8, 0.6]]}}
        r, b = run(w, payload(seeds={"waistReach": 0.5}, seedGeometry=geo))
        assert r["ok"] and r["seeds"] == {"count": 1, "applied": True, "reason": None}
        assert b.sketch_calls[0]["data"]["seed_geometry"] == geo
        assert "waistReach" not in w.params and "arc_waist_R" not in w.params

    def test_a_bad_seed_geometry_is_refused_before_anything_is_deleted(self):
        w = World()
        send_bspline(w)
        run(w, payload())
        r, b = run(w, payload(seeds={"waistReach": 0.5}, seedGeometry={"nope": {"points": [[0, 0], [1, 1]]}}))
        assert not r["ok"] and "could not be seeded" in r["error"]
        assert b.sketch_calls == [] and w.frame_names() == ["Frame_1"]  # the previous frame is still there

    def test_a_fresh_unseeded_record_still_applies_seed_geometry_one_build_path(self):
        """H23 item 42 (ONE build path, declared): a fresh template pick (seeds == {}, nothing
        touched yet) must still route through the SEEDED construction -- `applied` depends on
        seed_geometry alone, not on `seeds` also being non-empty. Before this item, `applied` was
        False here (bool({}) is False), seed_geometry was silently never passed to build_sketch,
        and the build fell through to the template's own LEGACY literal/formula construction --
        where T7's reflex arc and T10's unsplit miter (item 41) actually come from."""
        w = World()
        send_bspline(w)
        geo = {"arc_waist_R": {"points": [[2.8, -0.6], [2.4, 0.0], [2.8, 0.6]]}}
        r, b = run(w, payload(seeds={}, seedGeometry=geo))
        assert r["ok"] and r["seeds"] == {"count": 0, "applied": True, "reason": None}
        assert b.sketch_calls[0]["data"]["seed_geometry"] == geo


    def test_an_unknown_wood_is_refused_not_silently_replaced(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload(appearance="3D Cherry - Unfinished"))
        assert not r["ok"] and "Unknown wood" in r["error"] and b.sketch_calls == []
        r, b = run(w, payload(appearance="Cherry"))  # F14: retired (the app migrates it before sending)
        assert not r["ok"] and "Unknown wood" in r["error"] and b.sketch_calls == []


class TestPanelLip:
    """F22: the panel lip. panel_lip is the ONE frame-owned user parameter (Fred: "if needed add a param in fusion")."""

    def test_lip_creates_the_tagged_param_and_the_build_gets_the_lip(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload(panelLip=0.0625))
        assert r["ok"] and r["panelLip"] == {"in": 0.0625, "param": "created"}
        p = w.user_params["panel_lip"]
        assert p.expression == "0.0625 in" and p.attributes.itemByName("FrameBuilder", "owner").value == "1"
        assert b.sketch_calls[0]["data"]["panel_lip"] == 0.0625
        assert "panel_lip" not in b.sketch_calls[0]["data"]["ui_data"]  # never through the template-param path
        r, b = run(w, payload(panelLip=0.125))                            # re-send: updated, still one param
        assert r["panelLip"]["param"] == "updated" and w.user_params["panel_lip"].expression == "0.125 in"

    def test_lip_0_is_today_and_removes_an_unreferenced_param(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload())
        assert r["panelLip"] == {"in": 0.0, "param": "none"} and "panel_lip" not in b.sketch_calls[0]["data"]
        run(w, payload(panelLip=0.0625))
        r, _ = run(w, payload(panelLip=0))
        assert r["panelLip"]["param"] == "removed" and "panel_lip" not in w.user_params

    def test_lip_0_keeps_a_param_something_still_references(self):
        w = World()
        send_bspline(w)
        run(w, payload(panelLip=0.0625))
        w.user_params["panel_lip"].dependents = 1  # e.g. Fred used it in his own expression
        r, _ = run(w, payload(panelLip=0))
        assert r["panelLip"]["param"] == "kept" and "panel_lip" in w.user_params

    def test_a_bad_lip_is_0(self):
        assert sf.panel_lip_of({"panelLip": "x"}) == 0.0 and sf.panel_lip_of({"panelLip": -1}) == 0.0
        assert sf.panel_lip_of({}) == 0.0 and sf.panel_lip_of({"panelLip": 0.25}) == 0.25


# ------------------------------------------------------------------ T82 item 6: the inset window
class TestInsetWindow:
    """T82 item 6: [Send frame] threads the inset window record through to the sketch build, the same way
    panel_lip/seed_geometry already do (data_dict, never ui_data -- it is not a single scalar param)."""

    WINDOW = {"enabled": True, "cx": 0.5, "cy": -0.25, "w": 3.0, "h": 2.0}

    def test_an_enabled_window_reaches_the_sketch_build_as_inset_window(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload(insetWindow=self.WINDOW))
        assert r["ok"]
        assert b.sketch_calls[0]["data"]["inset_window"] == self.WINDOW
        assert "insetWindow" not in b.sketch_calls[0]["data"]["ui_data"]  # never through the template-param path

    def test_disabled_or_absent_never_reaches_the_build(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload())
        assert r["ok"] and "inset_window" not in b.sketch_calls[0]["data"]
        r, b = run(w, payload(insetWindow={**self.WINDOW, "enabled": False}))
        assert r["ok"] and "inset_window" not in b.sketch_calls[0]["data"]

    def test_a_malformed_window_is_dropped_not_sent_to_the_build(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload(insetWindow={"enabled": True, "cx": "nope", "cy": 0, "w": 3, "h": 2}))
        assert r["ok"] and "inset_window" not in b.sketch_calls[0]["data"]
        r, b = run(w, payload(insetWindow={"enabled": True}))
        assert r["ok"] and "inset_window" not in b.sketch_calls[0]["data"]

    def test_the_window_and_the_lip_can_be_sent_together(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload(insetWindow=self.WINDOW, panelLip=0.0625))
        assert r["ok"]
        data = b.sketch_calls[0]["data"]
        assert data["inset_window"] == self.WINDOW and data["panel_lip"] == 0.0625

    def test_inset_window_of_is_strict(self):
        assert sf.inset_window_of({}) is None
        assert sf.inset_window_of({"insetWindow": {**self.WINDOW, "enabled": False}}) is None
        assert sf.inset_window_of({"insetWindow": {"enabled": True, "cx": 0, "cy": 0, "w": "nope", "h": 1}}) is None
        assert sf.inset_window_of({"insetWindow": self.WINDOW}) == self.WINDOW


# ------------------------------------------------------------------ F31 item 2c: joined miters
class TestJoinedMiters:
    """F31 item 2c (Fred: "the side can sometimes be one piece"): [Send frame] threads the joined-
    joint ids through to the sketch build, the same way inset_window/panel_lip already do (data_dict,
    never ui_data -- it is a list, not a single scalar param)."""

    WINDOW = TestInsetWindow.WINDOW

    def test_joined_ids_reach_the_sketch_build_as_joined_miters(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload(templateId="template_14", joinedMiters=["pinchR"]))
        assert r["ok"]
        assert b.sketch_calls[0]["data"]["joined_miters"] == ["pinchR"]
        assert "joinedMiters" not in b.sketch_calls[0]["data"]["ui_data"]  # never through the template-param path

    def test_absent_or_empty_never_reaches_the_build(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload(templateId="template_14"))
        assert r["ok"] and "joined_miters" not in b.sketch_calls[0]["data"]
        r, b = run(w, payload(templateId="template_14", joinedMiters=[]))
        assert r["ok"] and "joined_miters" not in b.sketch_calls[0]["data"]

    def test_a_malformed_joinedMiters_is_dropped_not_sent_to_the_build(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload(templateId="template_14", joinedMiters="pinchR"))  # a bare string, not a list
        assert r["ok"] and "joined_miters" not in b.sketch_calls[0]["data"]
        r, b = run(w, payload(templateId="template_14", joinedMiters=[1, 2]))  # non-string entries
        assert r["ok"] and "joined_miters" not in b.sketch_calls[0]["data"]

    def test_the_joined_ids_and_the_window_and_the_lip_can_all_be_sent_together(self):
        w = World()
        send_bspline(w)
        r, b = run(w, payload(templateId="template_14", joinedMiters=["pinchR"],
                              insetWindow=self.WINDOW, panelLip=0.0625))
        assert r["ok"]
        data = b.sketch_calls[0]["data"]
        assert data["joined_miters"] == ["pinchR"] and data["inset_window"] == self.WINDOW and data["panel_lip"] == 0.0625

    def test_joined_miters_of_is_strict(self):
        assert sf.joined_miters_of({}) == []
        assert sf.joined_miters_of({"joinedMiters": "pinchR"}) == []  # not a list at all
        assert sf.joined_miters_of({"joinedMiters": [1, 2]}) == []  # every entry non-string
        assert sf.joined_miters_of({"joinedMiters": ["pinchR", 1, "pinchL"]}) == ["pinchR", "pinchL"]  # non-strings filtered out, strings kept
        assert sf.joined_miters_of({"joinedMiters": ["pinchR"]}) == ["pinchR"]


class SplitEvaluator:
    """H23 item 37: a UV square split in half by v (v<0.5 vs v>=0.5), each half with its OWN
    constant normal.z and its OWN constant local-area scale (|dU x dV| = the derivative's own y
    magnitude, since dU=(1,0,0) throughout) -- lets a test choose the two halves' own area
    WEIGHTS independently of their normals, to prove _face_downward_z's average is weighted by
    area and not a naive mean of samples."""
    def __init__(self, z_lo, scale_lo, z_hi, scale_hi):
        self._z_lo, self._s_lo, self._z_hi, self._s_hi = z_lo, scale_lo, z_hi, scale_hi

    def parametricRange(self):
        return BBox2(0, 0, 1, 1)

    def getNormalAtParameter(self, pt):
        _u, v = pt
        return True, Vec3(0, 0, self._z_lo if v < 0.5 else self._z_hi)

    def getFirstDerivative(self, pt):
        _u, v = pt
        s = self._s_lo if v < 0.5 else self._s_hi
        return True, Vec3(1, 0, 0), Vec3(0, s, 0)


class TestFaceDownwardZAreaWeighting:
    """_face_downward_z's own grid-sampling + area-weighting mechanics (H23 item 37), independent
    of underside_face's selection logic above."""

    def test_a_uniform_face_scores_exactly_its_own_constant_normal(self):
        face = type("F", (), {"evaluator": SplitEvaluator(-0.6, 1.0, -0.6, 1.0), "area": 1.0})()
        assert sf._face_downward_z(face) == pytest.approx(-0.6)

    def test_the_larger_area_half_dominates_the_average_not_a_naive_mean(self):
        # v<0.5: z=+0.5 at scale 1; v>=0.5: z=-0.9 at scale 9 (9x the local area). A grid divisible
        # by 2 (UNDERSIDE_GRID default is 9, odd -- pass an even grid explicitly) splits the 2
        # halves into equal SAMPLE COUNTS, so only the scale drives the weighting.
        face = type("F", (), {"evaluator": SplitEvaluator(0.5, 1.0, -0.9, 9.0), "area": 1.0})()
        weighted = sf._face_downward_z(face, grid=10)
        naive_mean = (0.5 + -0.9) / 2
        expected = (1.0 * 0.5 + 9.0 * -0.9) / (1.0 + 9.0)  # = -0.76
        assert weighted == pytest.approx(expected, abs=1e-9)
        assert abs(weighted - naive_mean) > 0.5  # decisively NOT a naive average -- the weighting is real


# ------------------------------------------------------------------ frame-holds-shape: the declared holds
class TestFrameHolds:
    """MEASURED live 2026-12-20 (T1 Hourglass, 7x9, Send, then ONLY widthIn 7 -> 7.5 in Fusion): the frame bent --
    corner radii 0.625 -> 0.78 / 0.79, waist 0.68 -> 0.55, new 0.03 / 0.04 in arcs in the offset -- because sketch 2
    carried no dimension at all (the seeds put it in place; p02_09 deletes the seed radii). The template now declares
    one dimension per free shape value (FRAME_HOLDS); the app sends each one's expression in seedGeometry."""

    # what the app sends (the rule it lays each value by, editor/frame-handles.js frameHoldSeeds); any text here
    HOLD_EXPR = {
        "dim_rad_shoulder_R": "(0.005992 * (widthIn / 2 - boundingboxoffset))",
        "dim_rad_waist_R": "(0.016953 * (widthIn / 2 - boundingboxoffset))",
        "dim_rad_hip_R": "(0.005992 * (widthIn / 2 - boundingboxoffset))",
        "dim_waist_x_R": "(0.9 * (widthIn / 2 - boundingboxoffset))",
        "dim_shoulder_y_R": "((heightIn / 2 - boundingboxoffset) - 1.27 in)",
    }

    @staticmethod
    def _outline(template):
        return next(sk for sk in template["Sketches"] if sk["Name"] == "2_shape_outline")

    def test_template_1_holds_every_frame_arc_radius_and_the_waist_centre(self):
        spec, _ = resolve_template("template_1")
        holds = spec["Frame"]["holds"]
        arcs = [st["ID"] for b in self._outline(spec)["Blocks"] for st in b.get("BuildSequence") or []
                if st.get("Type") == "Arc3Point"]
        assert len(arcs) == 6
        held = {h["dim"]["Target"] for h in holds if h["dim"]["Type"] == "Radius"}
        mirror = lambda a: a[:-1] + ("L" if a.endswith("R") else "R")
        # every arc's radius is held: by its own dimension on the right, through the pins / tangency on the left
        # (a dimension there too would over-constrain: p02_11's own hip_equal note)
        for arc in arcs:
            assert (arc in held) != (mirror(arc) in held), arc
        assert held == {"arc_shoulder_R", "arc_waist_R", "arc_hip_R"}
        # + the waist centre's x (its pin's length) and the chain's height (on the shoulder centre: Fusion refuses a
        # vertical dimension on the waist centre, measured live 2026-12-28): one hold per handle, nothing more
        assert len(holds) == len(spec["Frame"]["handles"]) == 5
        others = sorted((h["dim"]["Type"], tuple(h["dim"]["Targets"])) for h in holds if h["dim"]["Type"] != "Radius")
        assert others == [("HorizontalDistance", ("skel_waist_pin_R:S", "skel_waist_pin_R:E")),
                          ("VerticalDistance", ("proj_off_corner_TR", "skel_shoulder_pin_R:E"))]
        assert sorted(h["id"] for h in holds) == sorted(self.HOLD_EXPR)

    def test_only_template_1_declares_holds_and_each_hold_targets_its_own_sketch_geometry(self):
        from fb_engine.template_resolver import _ensure_template_registry
        registry = _ensure_template_registry()
        declaring = []
        for tid in sorted(e["id"] for e in registry):
            spec, _ = resolve_template(tid)
            holds = (spec.get("Frame") or {}).get("holds") or []
            if holds:
                declaring.append(tid)
            ids = {st.get("ID") for sk in spec.get("Sketches", []) for b in sk.get("Blocks", [])
                   for st in b.get("BuildSequence") or []}
            for h in holds:
                for t in [h["dim"].get("Target")] + list(h["dim"].get("Targets") or []):
                    if t:
                        assert t.split(":")[0] in ids or t.startswith("proj_"), (tid, h["id"], t)
        assert declaring == ["template_1"]

    def test_the_sent_holds_become_dimensions_after_the_welds_and_symmetry_and_only_when_sent(self):
        template, _ = resolve_template("template_1")
        n_blocks = len(self._outline(template)["Blocks"])
        out = apply_seed_geometry(template, dict({k: {"expression": v} for k, v in self.HOLD_EXPR.items()},
                                                 arc_waist_R={"points": [[2.8, -0.6], [2.4, 0.0], [2.8, 0.6]]}))
        blocks = self._outline(out)["Blocks"]
        assert len(blocks) == n_blocks + 1 and blocks[-2]["PhaseID"] == "p02_11_symmetry"
        steps = blocks[-1]["BuildSequence"]
        assert [(s["Name"], s["Type"], s["Expression"]) for s in steps] == [
            (h["id"], h["dim"]["Type"], self.HOLD_EXPR[h["id"]]) for h in template["Frame"]["holds"]]
        assert steps[0]["Target"] == "arc_shoulder_R" and steps[4]["Orientation"] == "Vertical"
        assert len(self._outline(template)["Blocks"]) == n_blocks  # the resolved template is not mutated
        # a Send without holds (an older palette) builds exactly as before
        plain = apply_seed_geometry(template, {"arc_waist_R": {"points": [[2.8, -0.6], [2.4, 0.0], [2.8, 0.6]]}})
        assert [b["PhaseID"] for b in self._outline(plain)["Blocks"]] == [b["PhaseID"] for b in blocks[:-1]]
        # a hold with no expression is refused like any bad seed (before anything is deleted, send_frame)
        with pytest.raises(SeedGeometryError, match="expression"):
            apply_seed_geometry(template, {"dim_rad_waist_R": {"radius": 0.7}})

    def test_every_hold_dimension_lands_on_its_declared_geometry(self, monkeypatch):
        """The real dispatcher (parametric_engine._process_sequence) and dimension code (fb_engine/dimensions.py)
        on a recording sketch: a radial dimension on each right arc, the pin's horizontal length, the corner-to-
        centre vertical distance -- each driven by its sent expression under its own name."""
        import types
        if "adsk" not in sys.modules:  # dimensions imports adsk at module level (test_board_naming's minimal stub)
            _adsk = types.ModuleType("adsk")
            _adsk.core, _adsk.fusion = types.ModuleType("adsk.core"), types.ModuleType("adsk.fusion")
            sys.modules.update({"adsk": _adsk, "adsk.core": _adsk.core, "adsk.fusion": _adsk.fusion})
        if "adsk.cam" not in sys.modules:
            sys.modules["adsk.cam"] = sys.modules["adsk"].cam = types.ModuleType("adsk.cam")
        from fb_engine import dimensions, parametric_engine
        monkeypatch.setattr(dimensions.adsk.core, "Point3D", types.SimpleNamespace(create=lambda x, y, z: (x, y)), raising=False)
        monkeypatch.setattr(dimensions.adsk.fusion, "DimensionOrientations", types.SimpleNamespace(
            HorizontalDimensionOrientation="H", VerticalDimensionOrientation="V", AlignedDimensionOrientation="A"), raising=False)
        P = lambda x, y: types.SimpleNamespace(geometry=types.SimpleNamespace(x=x, y=y))
        arc = lambda: types.SimpleNamespace(geometry=types.SimpleNamespace(center=types.SimpleNamespace(x=7.0, y=1.0)))
        ents = {"arc_shoulder_R": arc(), "arc_waist_R": arc(), "arc_hip_R": arc(), "proj_off_corner_TR": P(8.3, 10.8),
                "skel_waist_pin_R:S": P(0.0, 0.0), "skel_waist_pin_R:E": P(7.4, 0.0), "skel_shoulder_pin_R:E": P(6.7, 3.2)}
        made = []

        class Dim:
            def __init__(self, *call):
                made.append(self)
                self.call, self.parameter = call, types.SimpleNamespace(name="d1", expression=None)

        sketch = types.SimpleNamespace(name="T1_2_shape_outline", sketchDimensions=types.SimpleNamespace(
            addRadialDimension=lambda e, pt: Dim("radial", e),
            addDistanceDimension=lambda a, b, o, pt: Dim("distance", a, b, o)))
        ctx = types.SimpleNamespace(entity_map={"T1_2_shape_outline": dict(ents)}, active_vars={},
                                    logger=types.SimpleNamespace(log=lambda *a, **k: None), set_id=lambda *a, **k: None)
        template, _ = resolve_template("template_1")
        out = apply_seed_geometry(template, {k: {"expression": v} for k, v in self.HOLD_EXPR.items()})
        holds_block = self._outline(out)["Blocks"][-1]
        builder = types.SimpleNamespace(ctx=ctx)
        parametric_engine.ParametricSketchBuilder._process_sequence(builder, sketch, "T1_2_shape_outline",
                                                                    holds_block["BuildSequence"])
        got = {d.parameter.name: (d.call, d.parameter.expression) for d in made}
        assert got == {
            "dim_rad_shoulder_R": (("radial", ents["arc_shoulder_R"]), self.HOLD_EXPR["dim_rad_shoulder_R"]),
            "dim_rad_waist_R": (("radial", ents["arc_waist_R"]), self.HOLD_EXPR["dim_rad_waist_R"]),
            "dim_rad_hip_R": (("radial", ents["arc_hip_R"]), self.HOLD_EXPR["dim_rad_hip_R"]),
            "dim_waist_x_R": (("distance", ents["skel_waist_pin_R:S"], ents["skel_waist_pin_R:E"], "H"),
                              self.HOLD_EXPR["dim_waist_x_R"]),
            "dim_shoulder_y_R": (("distance", ents["proj_off_corner_TR"], ents["skel_shoulder_pin_R:E"], "V"),
                                 self.HOLD_EXPR["dim_shoulder_y_R"]),
        }
