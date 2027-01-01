"""The Plot send's pen sketches (fb_engine/plot_curves.py; Fred 2026-12-31: the pen lines as curves on the carved board).

The palette's 'send_plot' payload = {pens: [{name, colour, widthMm, curves: [[x, y, z, ...]]}]} in MODEL inches
(core/plot/plot-send.js plotCurvesPayload). One sketch "Plot · <pen>" per pen, a fitted spline through each curve's points
(x IN_TO_CM, no other transform), lines under 4 points; then the ray-cast check against the carved body.
Driven with a small fake of the adsk.core / sketch objects the module touches.

LIVE check (2026-12-31, a fresh Fusion, tools/repro/fusion_plot_send_live.py; z-up and y-up alike): on a 4 x 6 in board with the
Trace fixture + 5 acceptance crosses (126 splines + 3 lines), 800 rays, 0 misses, max 0.0133 mm (p99 0.0087 mm); at the fit
points 0.00017 mm. Fusion's sketch on the XY construction plane has the model's frame (measured). The palette-to-add-in wiring
is not part of that check.
"""
import json
import math
import os
import re
import sys
import types

_ROOT = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from fb_engine import plot_curves as pc  # noqa: E402

_REPO = os.path.dirname(_ROOT)  # bspline-frame-builder/
_PLOT_SEND_JS = os.path.join(_REPO, "b-spline-gen", "html", "core", "plot", "plot-send.js")


# ── a fake of what the module touches ───────────────────────────────────────────────────────────────────────────────
class _P:
    def __init__(self, x, y, z):
        self.x, self.y, self.z = x, y, z


class _Coll:
    def __init__(self):
        self.items = []

    def add(self, item):
        self.items.append(item)

    @property
    def count(self):
        return len(self.items)

    def __iter__(self):
        return iter(self.items)


_CORE = types.SimpleNamespace(
    Point3D=types.SimpleNamespace(create=lambda x, y, z: _P(x, y, z)),
    Vector3D=types.SimpleNamespace(create=lambda x, y, z: _P(x, y, z)),
    ObjectCollection=types.SimpleNamespace(create=_Coll),
)
_FUSION = types.SimpleNamespace(BRepEntityTypes=types.SimpleNamespace(BRepFaceEntityType="faces"))


class _Evaluator:
    """A polyline through the curve's points, parameter = length along it."""
    def __init__(self, pts):
        self.pts = pts
        self.cum = [0.0]
        for a, b in zip(pts, pts[1:]):
            self.cum.append(self.cum[-1] + math.dist((a.x, a.y, a.z), (b.x, b.y, b.z)))

    def getParameterExtents(self):
        return True, 0.0, self.cum[-1]

    def getLengthAtParameter(self, t0, t1):
        return True, t1 - t0

    def getParameterAtLength(self, t0, s):
        return True, t0 + s

    def getPointAtParameter(self, t):
        k = max(1, next((i for i, c in enumerate(self.cum) if c >= t), len(self.cum) - 1))
        a, b, span = self.pts[k - 1], self.pts[k], self.cum[k] - self.cum[k - 1]
        f = (t - self.cum[k - 1]) / span if span else 0.0
        return True, _P(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f)


class _Curve:
    def __init__(self, pts):
        self.points = pts
        ev = _Evaluator(pts)
        self.length = ev.cum[-1]
        self.worldGeometry = types.SimpleNamespace(evaluator=ev)


class _Curves(list):
    def __init__(self, refuse=None):
        super().__init__()
        self.refuse = refuse

    def add(self, coll):  # sketchFittedSplines.add(ObjectCollection)
        if self.refuse and self.refuse(coll.items):
            raise RuntimeError("refused")
        self.append(_Curve(list(coll.items)))

    def addByTwoPoints(self, a, b):  # sketchLines
        self.append(_Curve([a, b]))


class _Sketch:
    def __init__(self, plane, refuse=None, to_sketch=None):
        self.plane, self.name, self.deleted = plane, "Sketch", False
        self.deferred_log = []
        self.attrs = {}
        self.attributes = types.SimpleNamespace(add=lambda g, n, v: self.attrs.__setitem__((g, n), v))
        self.sketchCurves = types.SimpleNamespace(sketchFittedSplines=_Curves(refuse), sketchLines=_Curves())
        self._to_sketch = to_sketch or (lambda p: p)

    def modelToSketchSpace(self, p):
        return self._to_sketch(p)

    @property
    def isComputeDeferred(self):
        return self.deferred_log[-1] if self.deferred_log else False

    @isComputeDeferred.setter
    def isComputeDeferred(self, v):
        self.deferred_log.append(v)

    def deleteMe(self):
        self.deleted = True
        self.owner.remove(self)


class _Sketches(list):
    def __init__(self, **kw):
        super().__init__()
        self.kw = kw

    def add(self, plane):
        sk = _Sketch(plane, **self.kw)
        sk.owner = self
        self.append(sk)
        return sk


class _Component:
    """`top(x, y)` (cm) = the carved body's top under a ray cast straight down; None = no body there."""
    def __init__(self, top=lambda x, y: 0.0, **kw):
        self.sketches = _Sketches(**kw)
        self.xYConstructionPlane = "XY"
        self.top = top
        self.rays = []

    def findBRepUsingRay(self, origin, direction, kind, tol, visible_only, hits):
        self.rays.append((origin, direction, kind, visible_only))
        z = self.top(origin.x, origin.y)
        if z is None:
            return _Coll()
        hits.add(_P(origin.x, origin.y, z))
        hits.add(_P(origin.x, origin.y, z - 2.0))  # the body's back face, further down the ray
        return hits


def _payload(*pens):
    return {"version": 1, "units": "in", "orientation": "z-up", "board": {"id": "kabc0001"}, "pens": list(pens)}


def _pen(name, curves, **kw):
    return {"name": name, "plot": "Plot 1", "pen": name, "colour": "#1f4fd8", "widthMm": 0.5, "curves": curves, **kw}


_LINE5 = [0, 0, 0.5, 1, 0, 0.5, 2, 0, 0.6, 3, 0, 0.6, 4, 0, 0.5]   # 5 points: a spline
_LINE2 = [0, 1, 0.5, 1, 1, 0.5]                                     # 2 points: a line


# ── the literals the web app shares ──────────────────────────────────────────────────────────────────────────────────
def test_the_action_reply_key_and_version_are_the_web_apps_literals():
    js = open(_PLOT_SEND_JS, encoding="utf-8").read()
    for field, value in (("action", pc.PLOT_ACTION), ("reply", pc.PLOT_REPLY), ("key", pc.PLOT_PENS_KEY)):
        m = re.search(r"\b%s: '([^']+)'" % field, js)
        assert m and m.group(1) == value, field
    assert int(re.search(r"\bversion: (\d+)", js).group(1)) == pc.PLOT_VERSION


# ── the rows ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_not_a_plot_payload_gives_no_rows():
    for payload in (None, {}, {"pens": None}, {"pens": "x"}, "garbage"):
        assert pc.plot_rows(payload) is None
    assert pc.plot_rows({"pens": []}) == []


def test_one_row_per_pen_named_after_it_points_as_triples():
    rows = pc.plot_rows(_payload(_pen("Blue", [_LINE5, _LINE2]), _pen("Green", [_LINE2])))
    assert [n for n, _, _ in rows] == ["Plot \u00b7 Blue", "Plot \u00b7 Green"]
    assert rows[0][2][0][2] == (2.0, 0.0, 0.6) and len(rows[0][2]) == 2 and len(rows[0][2][0]) == 5
    assert rows[0][1]["colour"] == "#1f4fd8"


def test_same_names_made_distinct_bad_curves_and_empty_pens_skipped():
    rows = pc.plot_rows(_payload(
        _pen("Blue", [_LINE2]), _pen("Blue", [_LINE2]), _pen("", [_LINE2]),
        _pen("Short", [[0, 0, 0]]), _pen("Ragged", [[0, 0, 0, 1, 1]]), _pen("Words", [[0, 0, "a", 1, 1, 1]]),
        _pen("NaN", [[0, 0, float("nan"), 1, 1, 1]]), _pen("None", None), None, "x"))
    assert [n for n, _, _ in rows] == ["Plot \u00b7 Blue", "Plot \u00b7 Blue (2)", "Plot \u00b7 Pen"]


def test_only_its_own_sketches_are_owned_and_removed():
    assert pc.is_plot_sketch("Plot \u00b7 Blue")
    for other in ("Bricks", "Mesh outline \u00b7 Dome", "Plot", "Plotter", None, 3):
        assert not pc.is_plot_sketch(other)
    comp = _Component()
    for name in ("Plot \u00b7 Blue", "Bricks", "Plot \u00b7 Green", "Source - L1"):
        comp.sketches.add("XY").name = name
    assert pc.remove_plot_sketches(comp) == ["Plot \u00b7 Blue", "Plot \u00b7 Green"]
    assert [s.name for s in comp.sketches] == ["Bricks", "Source - L1"]


def test_up_follows_the_export_orientation():
    assert pc.up_vector("z-up") == (0.0, 0.0, 1.0)
    assert pc.up_vector("y-up") == (0.0, 1.0, 0.0)  # core/coords.js transformPoint: [x, z, -y]
    assert pc.up_vector(None) == (0.0, 0.0, 1.0)


# ── the sketches ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_a_sketch_per_pen_a_fitted_spline_through_the_points_in_cm_lines_when_short():
    comp = _Component()
    built = pc.build_plot_sketches(comp, pc.plot_rows(_payload(_pen("Blue", [_LINE5, _LINE2]), _pen("Green", [_LINE5]))), _CORE)
    assert [s.name for s in comp.sketches] == ["Plot \u00b7 Blue", "Plot \u00b7 Green"]
    blue = comp.sketches[0]
    assert blue.plane == "XY"
    assert [(b["name"], b["splines"], b["lines"], b["points"], b["failed"]) for b in built] == [
        ("Plot \u00b7 Blue", 1, 1, 7, 0), ("Plot \u00b7 Green", 1, 0, 5, 0)]
    spline = blue.sketchCurves.sketchFittedSplines[0]
    # model inches x 2.54, nothing else: no offset, no flip, z kept
    assert [(round(p.x, 9), round(p.y, 9), round(p.z, 9)) for p in spline.points] == [
        (0.0, 0.0, 1.27), (2.54, 0.0, 1.27), (5.08, 0.0, 1.524), (7.62, 0.0, 1.524), (10.16, 0.0, 1.27)]
    line = blue.sketchCurves.sketchLines[0]
    assert [(round(p.x, 9), round(p.y, 9), round(p.z, 9)) for p in line.points] == [(0.0, 2.54, 1.27), (2.54, 2.54, 1.27)]
    assert blue.deferred_log == [True, False]  # one solve, at the end
    assert json.loads(blue.attrs[(pc.PLOT_ATTR_GROUP, "pen")]) == {
        "name": "Blue", "plot": "Plot 1", "pen": "Blue", "colour": "#1f4fd8", "widthMm": 0.5}


def test_a_three_point_curve_is_two_lines_a_four_point_one_a_spline():
    comp = _Component()
    three, four = [0, 0, 0, 1, 0, 0, 1, 1, 0], [0, 0, 0, 1, 0, 0, 1, 1, 0, 2, 1, 0]
    built = pc.build_plot_sketches(comp, pc.plot_rows(_payload(_pen("Blue", [three, four]))), _CORE)
    assert (built[0]["splines"], built[0]["lines"]) == (1, 2)


def test_a_sketch_whose_frame_is_not_the_models_gets_its_points_converted():
    comp = _Component(to_sketch=lambda p: _P(p.x, -p.y, p.z))  # a frame that flips y (never the XY plane's: measured, not assumed)
    pc.build_plot_sketches(comp, pc.plot_rows(_payload(_pen("Blue", [_LINE2]))), _CORE)
    line = comp.sketches[0].sketchCurves.sketchLines[0]
    assert [(round(p.x, 9), round(p.y, 9)) for p in line.points] == [(0.0, -2.54), (2.54, -2.54)]


def test_a_refused_curve_is_counted_and_the_others_are_built():
    logs = []
    comp = _Component(refuse=lambda pts: len(pts) == 5)
    six = _LINE5 + [5, 0, 0.5]
    built = pc.build_plot_sketches(comp, pc.plot_rows(_payload(_pen("Blue", [_LINE5, six]))), _CORE, logs.append)
    assert (built[0]["splines"], built[0]["failed"]) == (1, 1)
    assert comp.sketches[0].deferred_log == [True, False]
    assert any("refused" in m for m in logs)


# ── the ray-cast check ───────────────────────────────────────────────────────────────────────────────────────────────
def _built_on(top, curves, **kw):
    comp = _Component(top=top, **kw)
    return comp, pc.build_plot_sketches(comp, pc.plot_rows(_payload(_pen("Blue", curves))), _CORE)


def test_curves_on_the_body_report_zero_and_every_ray_is_cast_down_at_hidden_bodies_too():
    flat = [0, 0, 0.5, 1, 0, 0.5, 2, 0, 0.5, 3, 0, 0.5]
    comp, built = _built_on(lambda x, y: 1.27, [flat])
    c = pc.check_on_body(comp, built, _CORE, _FUSION, samples=50)
    assert c["samples"] == 50 and c["misses"] == 0
    assert c["maxMm"] < 1e-9 and c["p99Mm"] < 1e-9
    origin, direction, kind, visible_only = comp.rays[0]
    assert (direction.x, direction.y, direction.z) == (0.0, 0.0, -1.0)
    assert origin.z == 1.27 + pc.CHECK_RAY_LIFT_CM and kind == "faces" and visible_only is False


def test_the_distance_is_to_the_first_face_met_in_mm_with_the_worst_point():
    flat = [0, 0, 0.5, 1, 0, 0.5, 2, 0, 0.5, 3, 0, 0.5]  # the curve at z = 1.27 cm
    # the body's top is 0.03 cm (0.3 mm) above the curve beyond x = 5.08 cm (2 in)
    comp, built = _built_on(lambda x, y: 1.30 if x > 5.08 else 1.27, [flat])
    c = pc.check_on_body(comp, built, _CORE, _FUSION, samples=60)
    assert abs(c["maxMm"] - 0.3) < 1e-9
    assert c["worst"]["sketch"] == "Plot \u00b7 Blue" and c["worst"]["at"][0] > 2.0 and abs(c["worst"]["at"][2] - 0.5) < 1e-9
    assert 0 < c["meanMm"] < 0.3
    assert c["pens"] == [{"name": "Plot \u00b7 Blue", "samples": 60, "misses": 0, "maxMm": c["maxMm"]}]


def test_a_ray_that_meets_no_body_is_a_miss():
    flat = [0, 0, 0.5, 1, 0, 0.5, 2, 0, 0.5, 3, 0, 0.5]
    comp, built = _built_on(lambda x, y: None if x > 3.81 else 1.27, [flat])  # no body past 1.5 in: half the line
    c = pc.check_on_body(comp, built, _CORE, _FUSION, samples=40)
    assert c["samples"] == 40 and c["misses"] == 20 and c["maxMm"] < 1e-9


def test_y_up_rays_run_along_minus_y():
    flat = [0, 0.5, 0, 1, 0.5, 0, 2, 0.5, 0, 3, 0.5, 0]  # model y is the height
    comp = _Component()
    comp.findBRepUsingRay = lambda origin, direction, kind, tol, vis, hits: (
        hits.add(_P(origin.x, 1.27 + 0.01, origin.z)), comp.rays.append(direction), hits)[2]
    built = pc.build_plot_sketches(comp, pc.plot_rows(_payload(_pen("Blue", [flat]))), _CORE)
    c = pc.check_on_body(comp, built, _CORE, _FUSION, up=pc.up_vector("y-up"), samples=10)
    assert (comp.rays[0].x, comp.rays[0].y, comp.rays[0].z) == (0.0, -1.0, 0.0)
    assert abs(c["maxMm"] - 0.1) < 1e-9
