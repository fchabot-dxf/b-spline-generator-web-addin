"""
plot_curves.py -- the Plots' pen lines as sketch curves on the carved board (Fred 2026-12-31: "the problem is aligning the two
together, which fusion does well"; .evidence/relief-plot/DESIGN.md "Sending to Fusion").

The palette's 'send_plot' message (main/plot-send.js sendPlotsToFusion; core/plot/plot-send.js plotCurvesPayload):

    { version, units: 'in', orientation, board: {id}, pens: [{ name, group, plot, pen, colour, widthMm, curves }] }

a curve = [x, y, z, x, y, z, ...]: the points of one pen line draped on the relief, in MODEL inches -- already through the web
app's COORD_SYSTEM.transformPoint, the function the carving body's own control points go through. So there is NO transform
here: inches become cm (IN_TO_CM), nothing else. The add-in (b-spline-gen.py _handle_send_plot) makes ONE sketch per row,
named <name> as sent ("Red fill", "Red outline", "Red fill 2"), in the Stamped component (the carving body's own, so a board's
offset applies to both), on its XY construction plane, with one fitted spline through each curve's points (a curve of fewer
than MIN_SPLINE_POINTS points: plain lines). Fred puts a CAM Trace on a row's sketch in the carving's own setup: same stock,
same WCS.

The sketches sit in browser SKETCH GROUPS of that component (Fred 2027-01-01: "group sketch by type such as fill and
outlines"), declared in PLOT_GROUPS: "Plot" holding "Fill" and "Outline"; a row goes into the one its `group` names (none:
"Outline"). No extra component; a group is not a timeline feature. A re-send deletes the earlier Plot sketches (the ones
carrying the PLOT_ATTR_GROUP attribute, wherever they sit) and refills the SAME groups. A nested group is made when a send
first has a sketch for it; one that a later send leaves without a sketch stays, empty. A Fusion whose component has no
`sketchGroups` keeps the sketches ungrouped.

check_on_body is the acceptance check: points spaced evenly along every curve, a ray cast straight down onto the carved body,
the distance between the curve and the body's top reported (max, p99, the worst point, the rays that missed).

The rows are pure; the builders take the adsk.core module (`core`) as an argument, so the tests drive them with a fake.
"""
import json
import math

PLOT_ACTION = "send_plot"              # = core/plot/plot-send.js PLOT_SEND.action (test_plot_curves checks they agree)
PLOT_REPLY = "send_plot_result"        # = PLOT_SEND.reply
PLOT_PENS_KEY = "pens"                 # = PLOT_SEND.key
PLOT_VERSION = 1                       # = PLOT_SEND.version
PLOT_LEGACY_PREFIX = "Plot \u00b7 "    # "Plot · <pen>": a sketch of a send before the groups (still replaced by a re-send)
PLOT_DEFAULT_NAME = "Pen"
PLOT_ATTR_GROUP = "bspline-plot"       # a Plot sketch's attribute group: PLOT_ATTR_NAME = {name, group, plot, pen, colour, widthMm} as JSON
PLOT_ATTR_NAME = "pen"
# the browser sketch groups of a board's Plot sketches: `root` holds one nested group per kind; a row's `group` picks the kind
PLOT_GROUPS = {"root": "Plot", "kinds": ("Fill", "Outline"), "default": "Outline"}
IN_TO_CM = 2.54                        # as sketch_manifest_builder.py
MIN_SPLINE_POINTS = 4                  # a shorter curve is drawn as lines (DESIGN.md)
CHECK_SAMPLES = 200                    # ray casts per pen sketch
CHECK_RAY_LIFT_CM = 100.0              # the ray starts this far above the curve point
UP = {"z-up": (0.0, 0.0, 1.0), "y-up": (0.0, 1.0, 0.0)}  # core/coords.js transformPoint: where board +Z goes


def plot_rows(payload):
    """The payload's pens as [(sketch_name, pen, curves)], or None when it is not a Plot payload (no pen list).
    curves = [[(x, y, z), ...], ...] in model INCHES, each with at least 2 points; a pen with no such curve is skipped.
    sketch_name = the row's `name` as sent (the web app's final name: "Red fill", "Red fill 2"); same-named rows are still
    made distinct ("Blue", "Blue (2)"). The row's sketch group: plot_group(pen)."""
    pens = payload.get(PLOT_PENS_KEY) if isinstance(payload, dict) else None
    if not isinstance(pens, list):
        return None
    out, seen = [], set()
    for pen in pens:
        if not isinstance(pen, dict):
            continue
        curves = []
        for flat in pen.get("curves") or []:
            if not isinstance(flat, (list, tuple)) or len(flat) < 6 or len(flat) % 3:
                continue
            try:
                pts = [(float(flat[k]), float(flat[k + 1]), float(flat[k + 2])) for k in range(0, len(flat), 3)]
            except (TypeError, ValueError):
                continue
            if all(math.isfinite(v) for p in pts for v in p):
                curves.append(pts)
        if not curves:
            continue
        base = str(pen.get("name") or "").strip() or PLOT_DEFAULT_NAME
        name, n = base, 2
        while name in seen:
            name = f"{base} ({n})"
            n += 1
        seen.add(name)
        out.append((name, pen, curves))
    return out


def plot_group(pen):
    """The nested sketch group a row goes into: its `group` when that is one of PLOT_GROUPS' kinds, else the default."""
    group = pen.get("group") if isinstance(pen, dict) else None
    return group if group in PLOT_GROUPS["kinds"] else PLOT_GROUPS["default"]


def is_plot_sketch(sketch):
    """A sketch this send owns (only these are ever replaced by it): one carrying the PLOT_ATTR_GROUP attribute
    build_plot_sketches writes, or named as a send before the groups named it."""
    try:
        if sketch.attributes.itemByName(PLOT_ATTR_GROUP, PLOT_ATTR_NAME) is not None:
            return True
    except Exception:
        pass
    name = getattr(sketch, "name", None)
    return isinstance(name, str) and name.startswith(PLOT_LEGACY_PREFIX)


def up_vector(orientation):
    """The model direction the board's height points in (an unknown orientation: z-up, the app's default)."""
    return UP.get(orientation, UP["z-up"])


def remove_plot_sketches(component):
    """Delete every Plot sketch of an earlier send in `component` (in a sketch group or not); returns their names. The
    groups themselves stay, emptied, for group_plot_sketches to refill."""
    removed = []
    for sk in list(component.sketches):
        if is_plot_sketch(sk):
            removed.append(sk.name)
            sk.deleteMe()
    return removed


def _to_sketch(sketch, core):
    """model point (cm) -> the sketch's own point. A sketch on the XY construction plane has the model's frame, which is
    MEASURED on a probe point here rather than assumed: only when it differs is every point converted."""
    probe = core.Point3D.create(1.0, 2.0, 3.0)
    try:
        q = sketch.modelToSketchSpace(probe)
        same = abs(q.x - 1.0) < 1e-9 and abs(q.y - 2.0) < 1e-9 and abs(q.z - 3.0) < 1e-9
    except Exception:
        same = True
    return (lambda p: p) if same else sketch.modelToSketchSpace


def _named_group(groups, name):
    """The first sketch group called `name` in a SketchGroups collection, or None (names are not unique in Fusion, and its
    itemByName hands back a vector: the collection is walked instead)."""
    for i in range(groups.count):
        g = groups.item(i)
        if g.name == name:
            return g
    return None


def group_plot_sketches(component, built, log=None):
    """Put the built rows' sketches into `component`'s sketch groups PLOT_GROUPS: root > kind, each row into its `group`.
    Existing groups of those names are REUSED (a re-send never makes "Plot (1)"); a nested group is made only when this send
    has a sketch for it. Returns {kind: [sketch names]}, or None when nothing was grouped: a Fusion with no
    component.sketchGroups, or a refusal (logged) -- the sketches stay in the component, ungrouped. Never raises."""
    groups = getattr(component, "sketchGroups", None)
    if groups is None or not built:
        return None
    try:
        root = _named_group(groups, PLOT_GROUPS["root"]) or groups.add(PLOT_GROUPS["root"], [])
        placed = {}
        for kind in PLOT_GROUPS["kinds"]:
            sketches = [row["sketch"] for row in built if row["group"] == kind]
            if not sketches:
                continue
            nested = _named_group(root.groups, kind)
            if nested is None:
                nested = groups.add(kind, sketches)  # made with its sketches in the component, then moved under the root
                root.add(nested)
                if nested.name != kind:  # a top-level group of the user's had the name: Fusion made "Fill (1)"
                    try:
                        nested.name = kind  # so the next send finds it again
                    except Exception:
                        pass
            else:
                for sk in sketches:
                    nested.add(sk)
            placed[kind] = [row["name"] for row in built if row["group"] == kind]
        return placed
    except Exception as e:
        if log:
            log(f"[PLOT] sketch groups not made (the sketches are built, ungrouped): {e}")
        return None


def build_plot_sketches(component, rows, core, log=None):
    """One sketch per row in `component`, on its XY construction plane: a fitted spline through each curve's points (lines
    under MIN_SPLINE_POINTS), at the payload's coordinates x IN_TO_CM; then the sketches into their sketch groups
    (group_plot_sketches). Returns [{name, group, sketch, splines, lines, points, failed}].
    A curve Fusion refuses is logged and skipped (`failed` counts them); the others are still built."""
    built = []
    for name, pen, curves in rows:
        sketch = component.sketches.add(component.xYConstructionPlane)
        sketch.name = name
        try:
            meta = {k: pen.get(k) for k in ("name", "plot", "pen", "colour", "widthMm")}
            meta["group"] = plot_group(pen)
            sketch.attributes.add(PLOT_ATTR_GROUP, PLOT_ATTR_NAME, json.dumps(meta))
        except Exception as e:
            if log:
                log(f"[PLOT] {name}: attribute not written: {e}")
        to_sketch = _to_sketch(sketch, core)
        row = {"name": name, "group": plot_group(pen), "sketch": sketch, "splines": 0, "lines": 0, "points": 0, "failed": 0}
        sketch.isComputeDeferred = True  # one solve at the end, as sketch_manifest_builder.py
        try:
            for pts in curves:
                p3 = [to_sketch(core.Point3D.create(x * IN_TO_CM, y * IN_TO_CM, z * IN_TO_CM)) for x, y, z in pts]
                try:
                    if len(p3) >= MIN_SPLINE_POINTS:
                        col = core.ObjectCollection.create()
                        for p in p3:
                            col.add(p)
                        sketch.sketchCurves.sketchFittedSplines.add(col)
                        row["splines"] += 1
                    else:
                        for a, b in zip(p3, p3[1:]):
                            sketch.sketchCurves.sketchLines.addByTwoPoints(a, b)
                            row["lines"] += 1
                    row["points"] += len(p3)
                except Exception as e:
                    row["failed"] += 1
                    if log:
                        log(f"[PLOT] {name}: a curve of {len(p3)} points was refused: {e}")
        finally:
            sketch.isComputeDeferred = False
        built.append(row)
    group_plot_sketches(component, built, log)
    return built


def _curve_samples(geom, spacing, carry):
    """Points along one curve geometry, `spacing` (cm) apart, the first at `carry` from its start. Returns (points, carry for
    the next curve)."""
    ev = geom.evaluator
    ok, t0, t1 = ev.getParameterExtents()
    if not ok:
        return [], carry
    ok, length = ev.getLengthAtParameter(t0, t1)
    if not ok or length <= 0:
        return [], carry
    pts, s = [], carry
    while s <= length:
        ok, t = ev.getParameterAtLength(t0, s)
        if ok:
            ok, p = ev.getPointAtParameter(t)
            if ok:
                pts.append(p)
        s += spacing
    return pts, s - length


def _sketch_curves(sketch):
    out = []
    for coll in (sketch.sketchCurves.sketchFittedSplines, sketch.sketchCurves.sketchLines):
        for c in coll:
            out.append(c)
    return out


def check_on_body(component, built, core, fusion, up=(0.0, 0.0, 1.0), samples=CHECK_SAMPLES):
    """The acceptance check (DESIGN.md): for each built pen sketch, `samples` points spaced evenly by length along its curves;
    from each, a ray cast against `up` onto `component`'s faces (hidden bodies too); the distance from the curve point to the
    first face the ray meets, along `up`. Returns {samples, misses, maxMm, p99Mm, meanMm, worst: {sketch, mm, at: [x, y, z] in},
    pens: [{name, samples, misses, maxMm}]}; a ray that meets no face is a miss (the curve is off the body there)."""
    ux, uy, uz = up
    down = core.Vector3D.create(-ux, -uy, -uz)
    all_d, misses, worst, pens = [], 0, None, []
    for row in built:
        curves = _sketch_curves(row["sketch"])
        geoms = [c.worldGeometry for c in curves]
        total = sum(c.length for c in curves)
        pen = {"name": row["name"], "samples": 0, "misses": 0, "maxMm": 0.0}
        if total > 0 and samples > 0:
            spacing, carry = total / samples, total / samples / 2.0
            for g in geoms:
                pts, carry = _curve_samples(g, spacing, carry)
                for p in pts:
                    pen["samples"] += 1
                    origin = core.Point3D.create(p.x + ux * CHECK_RAY_LIFT_CM, p.y + uy * CHECK_RAY_LIFT_CM, p.z + uz * CHECK_RAY_LIFT_CM)
                    hits = core.ObjectCollection.create()
                    component.findBRepUsingRay(origin, down, fusion.BRepEntityTypes.BRepFaceEntityType, -1.0, False, hits)
                    if hits.count == 0:
                        pen["misses"] += 1
                        continue
                    # the first face met = the hit highest along `up`
                    top = max(((h.x - p.x) * ux + (h.y - p.y) * uy + (h.z - p.z) * uz) for h in hits)
                    mm = abs(top) * 10.0
                    all_d.append(mm)
                    pen["maxMm"] = max(pen["maxMm"], mm)
                    if worst is None or mm > worst["mm"]:
                        worst = {"sketch": row["name"], "mm": mm, "at": [p.x / IN_TO_CM, p.y / IN_TO_CM, p.z / IN_TO_CM]}
        misses += pen["misses"]
        pens.append(pen)
    all_d.sort()
    n = len(all_d)
    return {
        "samples": n + misses, "misses": misses,
        "maxMm": all_d[-1] if n else 0.0,
        "p99Mm": all_d[min(n - 1, int(math.ceil(0.99 * n)) - 1)] if n else 0.0,
        "meanMm": (sum(all_d) / n) if n else 0.0,
        "worst": worst, "pens": pens,
    }
