"""
Inner Corner Resolve Step.

Locates the 4 inner-enclosure corner SketchPoints by position and
registers them under the names the miter phase expects, bypassing the
offset's curve-tagging behaviour.

The motivation: at high frame_thickness (relative to silhouette feature
radii), Fusion's inward offset merges colliding side arcs into single
phantom curves whose attribute-set is locked. Our normal proximity
tagger then either mis-tags surviving curves or fails to register
endpoints. But the *corners* of the inner enclosure - formed by
intersection of straight-line offsets (top_edge, bottom_edge, horn_TR,
horn_BL) - never merge. The corner SketchPoints exist as valid
geometry regardless of how badly the side arcs degenerated.

So we side-step the curve-tagging problem entirely for miter targets:
compute each expected inner-corner position from the outer projection +
frame_thickness, find the closest existing SketchPoint in the sketch,
register it directly in entity_map under the miter's expected target
ID. No curve sampling, no type matching, just a position lookup.

H23 item 38 adds a second corner shape: a LINE meeting a CIRCLE at a
cusp (T7's own eave, where the roof line is tangent to the concave
neck arc). ``line_circle_corner_step`` below uses the SAME "compute
expected position, find nearest existing SketchPoint" approach, but
reads the circle's own centre/radius LIVE from the already-built arc
instead of baking a Distance/Direction ahead of time from a
template's own default proportions -- those vary per Send (the app's
own randomized seed), so a value baked from defaults almost never
matches the real corner (MEASURED, H23 item 38).

T84 item 3 adds a third corner shape: two CIRCLES meeting (T17 Tulip's
own concave-upper-side-meets-arch / concave-upper-side-meets-lower-bulge
corners -- 4 of its 6, since neither piece there is a straight line).
``circle_circle_corner_step`` below is the same "compute expected
position, find nearest existing SketchPoint" approach again, reading
BOTH circles' centre/radius LIVE off the already-built arcs.
"""

import math

from fb_engine.t7_roof_eave import circle_circle_corner, line_circle_corner
from fb_engine.t11_geometry import line_line_inner_corner
from fb_engine.board_scope import fusion_expr  # Send targets S2b: the Fusion boundary


def inner_corner_step(ctx, sketch, s_name, step):
    """
    Resolve inner-enclosure corner SketchPoints and register under the
    user-specified target IDs.

    Parameters
    ----------
    ctx     : BuildContext
    sketch  : adsk.fusion.Sketch
    s_name  : str -- sketch name key (e.g. ``T1_3_frame_enclosure``)
    step    : dict with keys
                'Distance'  -- expression string evaluated to a cm
                               distance (typically ``'frame_thickness'``)
                'Tolerance' -- max distance (cm) between expected
                               position and nearest SketchPoint to
                               accept as a match. Defaults to 0.05.
                'Corners'   -- mapping of label to corner config:
                                 {
                                   'TL': {
                                     'OuterID':  'proj_top_edge:S',
                                     'InnerID':  'inner_proj_top_edge:S',
                                     'Direction': ( 1, -1),  # inward unit signs
                                   },
                                   ...
                                 }

    Direction is the (dx_sign, dy_sign) inward axis-aligned vector
    applied to the outer corner. Each component is +1 or -1; the
    actual offset magnitude per axis is the resolved Distance value.
    For a TL corner: outer is at top-left of envelope, inward means
    +x (rightward) and -y (downward), so Direction = (1, -1).

    T84 item 9: this Direction*Distance move is only geometrically EXACT when the two edges meeting
    at the corner are perpendicular (90 degrees) -- T13's own TR/BL corners (a slanted "horn" meeting
    the narrow top edge) are 82 degrees, where it was measured off by ~0.11 in, large enough to be the
    real cause of a live Fusion build failure at a short bar (not merely "too close"). When a corner's
    config ALSO declares 'Line1FarID' and 'Line2FarID' (the far -- non-corner -- end of each of the
    two meeting lines, read live from entity_map, the same pattern `line_circle_corner_step` already
    uses), the TRUE offset-line intersection is computed instead via
    `fb_engine.t11_geometry.line_line_inner_corner` (proven at T11's own non-symmetric eave corner).
    At an exact 90-degree corner this returns the IDENTICAL point Direction*Distance already gave (both
    are the same intersection by construction), so every existing 90-degree corner is unaffected;
    Direction/Distance stays the fallback when either Line*FarID is absent (a declared non-line
    neighbour, or a template not yet updated).
    """
    corners = step.get('Corners') or {}
    if not corners:
        ctx.logger.log("INNER CORNER: no Corners declared, skipping", "WARNING")
        return

    distance_expr = step.get('Distance', 'frame_thickness')
    tolerance = float(step.get('Tolerance', 0.05))

    # Resolve the distance to centimetres (Fusion's database unit).
    try:
        dist_cm = ctx.design.unitsManager.evaluateExpression(fusion_expr(distance_expr), 'cm')  # S2b
    except Exception as e:
        ctx.logger.log(
            f"INNER CORNER: failed to evaluate distance '{distance_expr}': {e}",
            "ERROR")
        return

    # Snapshot every SketchPoint in this sketch for the position
    # search. We do this once per phase rather than once per corner.
    all_points = _collect_sketch_points(sketch)
    if not all_points:
        ctx.logger.log(
            f"INNER CORNER: no SketchPoints found in {s_name}, cannot resolve",
            "WARNING")
        return

    for label, cfg in corners.items():
        outer_id = cfg.get('OuterID')
        inner_id = cfg.get('InnerID')
        direction = cfg.get('Direction', (0, 0))
        line1_far_id = cfg.get('Line1FarID')
        line2_far_id = cfg.get('Line2FarID')

        if not outer_id or not inner_id:
            ctx.logger.log(
                f"INNER CORNER {label}: missing OuterID/InnerID, skipping",
                "WARNING")
            continue

        emap = ctx.entity_map.get(s_name, {})
        outer_ent = emap.get(outer_id)
        if not outer_ent:
            ctx.logger.log(
                f"INNER CORNER {label}: outer reference '{outer_id}' not in "
                f"entity_map for {s_name}",
                "WARNING")
            continue

        try:
            outer_geom = outer_ent.geometry
            ox, oy = float(outer_geom.x), float(outer_geom.y)
        except Exception as e:
            ctx.logger.log(
                f"INNER CORNER {label}: failed to read outer geometry "
                f"from '{outer_id}': {e}",
                "WARNING")
            continue

        # T84 item 9: both neighbours declared as lines -- compute the TRUE offset-line
        # intersection (exact at any angle) instead of the Direction*Distance approximation
        # (exact only at 90 degrees).
        expected_x = expected_y = None
        if line1_far_id and line2_far_id:
            far1_ent, far2_ent = emap.get(line1_far_id), emap.get(line2_far_id)
            if far1_ent is None or far2_ent is None:
                ctx.logger.log(
                    f"INNER CORNER {label}: Line1FarID/Line2FarID declared but not in "
                    f"entity_map for {s_name}; falling back to Direction*Distance",
                    "WARNING")
            else:
                try:
                    f1x, f1y = float(far1_ent.geometry.x), float(far1_ent.geometry.y)
                    f2x, f2y = float(far2_ent.geometry.x), float(far2_ent.geometry.y)
                    dir1 = _unit((f1x - ox, f1y - oy))
                    dir2 = _unit((f2x - ox, f2y - oy))
                    _, _, inner = line_line_inner_corner((ox, oy), dir1, dir2, dist_cm, interior_point(emap, cfg))
                    expected_x, expected_y = inner
                except Exception as e:
                    ctx.logger.log(
                        f"INNER CORNER {label}: true-intersection failed ({e}); "
                        f"falling back to Direction*Distance",
                        "WARNING")

        if expected_x is None:
            # Expected inner-corner position: outer pulled inward by the
            # resolved distance on each axis.
            expected_x = ox + direction[0] * dist_cm
            expected_y = oy + direction[1] * dist_cm

        nearest_pt, nearest_dist = _find_nearest_point(
            all_points, expected_x, expected_y)

        axis_aligned = all(abs(abs(float(d)) - 1.0) < 1e-9 for d in direction)
        if (nearest_pt is None or nearest_dist > tolerance) and axis_aligned:
            # H23 item 63 (live, T1 cornerRadiusTop max): when a square corner's SHORT side (a horn)
            # is shorter than frame_thickness, the inward offset drops its copy, so the inner corner
            # is where the surviving straight edge's offset meets the next curve -- still ON that
            # edge's axis line, just slid along it (0.074 cm there, past the 0.05 tolerance). Accept
            # the nearest point lying exactly on either axis line through the expected corner,
            # slid along it. Square (+-1, +-1) corners only.
            # 3 x frame_thickness: a big neighbouring arc (T2 neckLength max: the hip) can end the
            # inner edge 2.85 cm along it (1.5 t), MEASURED live.
            slid_pt, slid_dist = _find_point_slid_along_axis(
                all_points, expected_x, expected_y, max_slide=3 * dist_cm)
            if slid_pt is not None:
                ctx.logger.log(
                    f"INNER CORNER {label}: short side collapsed in the offset; using the point "
                    f"slid {slid_dist:.4f} cm along the surviving edge")
                nearest_pt, nearest_dist = slid_pt, 0.0

        if nearest_pt is None or nearest_dist > tolerance:
            # H23 item 63 (live, T5 waistCenterY min): the WHOLE corner run (top edge, horn, small
            # shoulder arc) can collapse in the offset, leaving the inner corner where two inner
            # ARCS meet -- on neither axis line, 1.83 cm from (outer - t, outer - t). Last resort:
            # the nearest vertex of the inner loop itself (an endpoint of an offset curve, tagged
            # 'inner_*'), within 1.5 x frame_thickness. Outer points never qualify.
            v_pt, v_dist = _find_nearest_point(_inner_loop_vertices(sketch), expected_x, expected_y)
            if v_pt is not None and v_dist <= 1.5 * dist_cm:
                ctx.logger.log(
                    f"INNER CORNER {label}: corner run collapsed in the offset; using the inner "
                    f"loop's own vertex {v_dist:.4f} cm away")
                nearest_pt, nearest_dist = v_pt, 0.0

        if nearest_pt is None or nearest_dist > tolerance:
            ctx.logger.log(
                f"INNER CORNER {label}: no SketchPoint within {tolerance:.3f} "
                f"cm of expected ({expected_x:.3f}, {expected_y:.3f}); "
                f"nearest was {nearest_dist:.4f} cm",
                "WARNING")
            continue

        ctx.set_id(nearest_pt, s_name, "corner", override_id=inner_id)
        ctx.logger.log(
            f"INNER CORNER {label}: resolved {inner_id} at "
            f"({expected_x:.3f}, {expected_y:.3f}) "
            f"[match dist={nearest_dist:.4f} cm]")


def interior_point(emap, cfg):
    """The point a corner's lines are offset TOWARD (line_line_inner_corner / line_circle_corner's own
    `interior_point`): the board centre (0, 0) -- every template's, as before -- unless the corner declares
    'InteriorID', a tagged point known to lie on the inner side of BOTH its lines, read live (T23 Goblet: the board
    centre is on the WRONG side of a flare line whose stem is narrow; the opposite base corner never is). A declared
    id missing from the entity map falls back to the centre."""
    iid = cfg.get('InteriorID')
    ent = emap.get(iid) if iid else None
    if ent is not None:
        try:
            return (float(ent.geometry.x), float(ent.geometry.y))
        except Exception:
            pass
    return (0.0, 0.0)


def _collect_sketch_points(sketch):
    """Return [(x, y, sketch_point), ...] for every SketchPoint in the sketch."""
    out = []
    try:
        count = sketch.sketchPoints.count
    except Exception:
        return out
    for i in range(count):
        try:
            pt = sketch.sketchPoints.item(i)
            g = pt.geometry
            out.append((float(g.x), float(g.y), pt))
        except Exception:
            continue
    return out


def _unit(v):
    """Normalize a 2D vector; raises ZeroDivisionError on a zero-length input (a degenerate line,
    caught by inner_corner_step's own try/except around this call)."""
    n = math.hypot(v[0], v[1])
    return (v[0] / n, v[1] / n)


def _find_nearest_point(all_points, ex, ey):
    """Linear-scan nearest point to (ex, ey). Returns (point, distance_cm)."""
    best_pt = None
    best_d = math.inf
    for px, py, pt in all_points:
        dx = px - ex
        dy = py - ey
        d = math.sqrt(dx * dx + dy * dy)
        if d < best_d:
            best_d = d
            best_pt = pt
    return best_pt, best_d


def _inner_loop_vertices(sketch):
    """[(x, y, sketch_point)] for the endpoints of every curve whose FrameBuilder ID starts with
    'inner_' (the offset's own children)."""
    out = []
    curves = getattr(sketch, 'sketchCurves', None)
    if curves is None:
        return out
    for c in curves:
        try:
            a = c.attributes.itemByName('FrameBuilder', 'ID')
            if not a or not str(a.value).startswith('inner_'):
                continue
            for sp in (c.startSketchPoint, c.endSketchPoint):
                out.append((float(sp.geometry.x), float(sp.geometry.y), sp))
        except Exception:
            continue
    return out


def _find_point_slid_along_axis(all_points, ex, ey, max_slide, on_line_eps=1e-3):
    """Nearest point lying on the horizontal or vertical line through (ex, ey) (within
    `on_line_eps` cm), at most `max_slide` cm from (ex, ey) along that line. Returns
    (point, slide_cm) or (None, inf)."""
    best_pt, best_s = None, math.inf
    for px, py, pt in all_points:
        for off_axis, along in ((abs(py - ey), abs(px - ex)), (abs(px - ex), abs(py - ey))):
            if off_axis <= on_line_eps and along <= max_slide and along < best_s:
                best_pt, best_s = pt, along
    return best_pt, best_s


def line_circle_corner_step(ctx, sketch, s_name, step):
    """
    Resolve a cusp-like inner corner where a LINE is tangent to a CIRCLE (H23 item 38: T7's own
    eave, where the roof line meets the concave neck arc) -- computed LIVE from the real,
    already-built geometry (the line's own two endpoints, the circle's own centre/radius read
    straight off the real arc), via fb_engine.t7_roof_eave.line_circle_corner.

    Parameters
    ----------
    ctx, sketch, s_name : as inner_corner_step
    step : dict with keys
             'Tolerance'      -- max distance (cm) between expected position and nearest
                                  SketchPoint to accept as a match. Defaults to 0.05.
             'FrameThickness' -- expression string evaluated to a cm distance (defaults to
                                  'frame_thickness').
             'Corners'        -- mapping of label to corner config:
                                    {
                                      'eave_R': {
                                        'LineFarID':  'proj_roof_R:S',   # far end (not tangent)
                                        'LineNearID': 'proj_roof_R:E',   # near end (tangent pt)
                                        'ArcID':      'proj_arc_neck_R', # the circle itself
                                        'InnerID':    'inner_proj_arc_neck_R:S',
                                        'Concave':    True,  # see line_circle_corner's own docstring
                                      },
                                      ...
                                    }
    The "interior" reference point used to pick the correct offset side is the board's own
    centre, (0, 0) in Fusion's sketch coordinates -- true for any board-centred symmetric
    template, not just T7; no per-corner config needed -- unless the corner declares 'InteriorID'
    (interior_point below: T23 Goblet, whose flare line can pass on the far side of the centre).
    """
    corners = step.get('Corners') or {}
    if not corners:
        ctx.logger.log("LINE-CIRCLE CORNER: no Corners declared, skipping", "WARNING")
        return

    tolerance = float(step.get('Tolerance', 0.05))
    try:
        ft_cm = ctx.design.unitsManager.evaluateExpression(fusion_expr(step.get('FrameThickness', 'frame_thickness')), 'cm')
    except Exception as e:
        ctx.logger.log(f"LINE-CIRCLE CORNER: failed to evaluate frame thickness: {e}", "ERROR")
        return

    all_points = _collect_sketch_points(sketch)
    if not all_points:
        ctx.logger.log(f"LINE-CIRCLE CORNER: no SketchPoints found in {s_name}, cannot resolve", "WARNING")
        return

    for label, cfg in corners.items():
        far_id, near_id, arc_id, inner_id = (cfg.get('LineFarID'), cfg.get('LineNearID'),
                                              cfg.get('ArcID'), cfg.get('InnerID'))
        if not (far_id and near_id and arc_id and inner_id):
            ctx.logger.log(f"LINE-CIRCLE CORNER {label}: missing LineFarID/LineNearID/ArcID/InnerID, skipping", "WARNING")
            continue

        emap = ctx.entity_map.get(s_name, {})
        far_ent, near_ent, arc_ent = emap.get(far_id), emap.get(near_id), emap.get(arc_id)
        missing = [n for n, e in (('LineFarID', far_ent), ('LineNearID', near_ent), ('ArcID', arc_ent)) if e is None]
        if missing:
            ctx.logger.log(f"LINE-CIRCLE CORNER {label}: {', '.join(missing)} not in entity_map for {s_name}", "WARNING")
            continue

        try:
            far_pt = (float(far_ent.geometry.x), float(far_ent.geometry.y))
            near_pt = (float(near_ent.geometry.x), float(near_ent.geometry.y))
            arc_geom = arc_ent.geometry
            circle_center = (float(arc_geom.center.x), float(arc_geom.center.y))
            circle_radius = float(arc_geom.radius)
        except Exception as e:
            ctx.logger.log(f"LINE-CIRCLE CORNER {label}: failed to read live geometry: {e}", "WARNING")
            continue

        concave = cfg.get('Concave', True)
        try:
            e_in = line_circle_corner(far_pt, near_pt, interior_point(emap, cfg), ft_cm, circle_center, circle_radius,
                                       concave=concave)
        except Exception:
            e_in = near_pt  # no intersection left: search around the outer corner instead
        nearest_pt, nearest_dist = _find_nearest_point(all_points, e_in[0], e_in[1])

        if nearest_pt is None or nearest_dist > tolerance:
            # H23 item 63 (live, T10 waistCenterY min): when the LINE is shorter than frame_thickness,
            # the offset drops its copy, so the inner corner is where the circle's offset meets the
            # NEXT curve instead -- still exactly ON the offset circle, just further round it. Accept
            # the nearest point lying on that circle within 2 x frame_thickness of the expected corner.
            r_in = circle_radius + ft_cm if concave else circle_radius - ft_cm
            on_circle = [(px, py, pt) for px, py, pt in all_points
                         if abs(math.hypot(px - circle_center[0], py - circle_center[1]) - r_in) <= 1e-3]
            slid_pt, slid_dist = _find_nearest_point(on_circle, e_in[0], e_in[1])
            if slid_pt is not None and slid_dist <= 2 * ft_cm:
                ctx.logger.log(
                    f"LINE-CIRCLE CORNER {label}: line collapsed in the offset; using the point "
                    f"{slid_dist:.4f} cm round the offset circle")
                nearest_pt, nearest_dist = slid_pt, 0.0

        if nearest_pt is None or nearest_dist > tolerance:
            ctx.logger.log(
                f"LINE-CIRCLE CORNER {label}: no SketchPoint within {tolerance:.3f} "
                f"cm of expected ({e_in[0]:.3f}, {e_in[1]:.3f}); nearest was {nearest_dist:.4f} cm",
                "WARNING")
            continue

        ctx.set_id(nearest_pt, s_name, "corner", override_id=inner_id)
        ctx.logger.log(
            f"LINE-CIRCLE CORNER {label}: resolved {inner_id} at "
            f"({e_in[0]:.3f}, {e_in[1]:.3f}) [match dist={nearest_dist:.4f} cm]")


def circle_circle_corner_step(ctx, sketch, s_name, step):
    """
    Resolve an inner corner where TWO CIRCLES meet (T84 item 3: T17 Tulip's own concave-upper-side
    corners -- 4 of its 6, since neither piece there is a straight line, so `line_circle_corner_step`
    above cannot resolve them). Sibling of that function, same "compute expected position, find
    nearest existing SketchPoint" approach, fed LIVE centre/radius off BOTH already-built arcs via
    fb_engine.t7_roof_eave.circle_circle_corner.

    Parameters
    ----------
    ctx, sketch, s_name : as line_circle_corner_step
    step : dict with keys
             'Tolerance'      -- max distance (cm) between expected position and nearest
                                  SketchPoint to accept as a match. Defaults to 0.05.
             'FrameThickness' -- expression string evaluated to a cm distance (defaults to
                                  'frame_thickness').
             'Corners'        -- mapping of label to corner config:
                                    {
                                      'topR': {
                                        'Arc1ID':   'proj_arch',      # either order -- symmetric
                                        'Arc2ID':   'proj_upper_R',
                                        'OuterID':  'proj_arch:S',    # the un-offset shared corner,
                                                                      # only used to pick the right
                                                                      # one of the 2 intersection roots
                                        'InnerID':  'inner_proj_arch:S',
                                        'Concave1': False,            # fb_engine.t7_roof_eave
                                        'Concave2': True,             # .circle_circle_corner's own
                                                                      # per-circle convention
                                      },
                                      ...
                                    }
    Unlike `line_circle_corner_step`, there is no single shared "interior reference point" here --
    each circle's own offset direction is already fully determined by its own `Concave*` flag.
    """
    corners = step.get('Corners') or {}
    if not corners:
        ctx.logger.log("CIRCLE-CIRCLE CORNER: no Corners declared, skipping", "WARNING")
        return

    tolerance = float(step.get('Tolerance', 0.05))
    try:
        ft_cm = ctx.design.unitsManager.evaluateExpression(fusion_expr(step.get('FrameThickness', 'frame_thickness')), 'cm')
    except Exception as e:
        ctx.logger.log(f"CIRCLE-CIRCLE CORNER: failed to evaluate frame thickness: {e}", "ERROR")
        return

    all_points = _collect_sketch_points(sketch)
    if not all_points:
        ctx.logger.log(f"CIRCLE-CIRCLE CORNER: no SketchPoints found in {s_name}, cannot resolve", "WARNING")
        return

    for label, cfg in corners.items():
        arc1_id, arc2_id, outer_id, inner_id = (cfg.get('Arc1ID'), cfg.get('Arc2ID'),
                                                  cfg.get('OuterID'), cfg.get('InnerID'))
        if not (arc1_id and arc2_id and outer_id and inner_id):
            ctx.logger.log(f"CIRCLE-CIRCLE CORNER {label}: missing Arc1ID/Arc2ID/OuterID/InnerID, skipping", "WARNING")
            continue

        emap = ctx.entity_map.get(s_name, {})
        arc1_ent, arc2_ent, outer_ent = emap.get(arc1_id), emap.get(arc2_id), emap.get(outer_id)
        missing = [n for n, e in (('Arc1ID', arc1_ent), ('Arc2ID', arc2_ent), ('OuterID', outer_ent)) if e is None]
        if missing:
            ctx.logger.log(f"CIRCLE-CIRCLE CORNER {label}: {', '.join(missing)} not in entity_map for {s_name}", "WARNING")
            continue

        try:
            g1, g2 = arc1_ent.geometry, arc2_ent.geometry
            c1, r1 = (float(g1.center.x), float(g1.center.y)), float(g1.radius)
            c2, r2 = (float(g2.center.x), float(g2.center.y)), float(g2.radius)
            outer_pt = (float(outer_ent.geometry.x), float(outer_ent.geometry.y))
        except Exception as e:
            ctx.logger.log(f"CIRCLE-CIRCLE CORNER {label}: failed to read live geometry: {e}", "WARNING")
            continue

        concave1 = cfg.get('Concave1', True)
        concave2 = cfg.get('Concave2', True)
        try:
            e_in = circle_circle_corner(c1, r1, concave1, c2, r2, concave2, ft_cm, outer_pt)
        except ValueError:
            e_in = outer_pt  # no intersection left: search around the outer corner instead

        nearest_pt, nearest_dist = _find_nearest_point(all_points, e_in[0], e_in[1])

        if nearest_pt is None or nearest_dist > tolerance:
            # Mirrors line_circle_corner_step's own "further round the offset circle" fallback
            # (H23 item 63): when one of the two pieces collapses in the offset, the real inner
            # corner can still be exactly ON one of the two offset circles, just further round it
            # than the computed intersection. Try both circles.
            r1_in = r1 + ft_cm if concave1 else r1 - ft_cm
            r2_in = r2 + ft_cm if concave2 else r2 - ft_cm
            on_either_circle = [(px, py, pt) for px, py, pt in all_points
                                 if abs(math.hypot(px - c1[0], py - c1[1]) - r1_in) <= 1e-3
                                 or abs(math.hypot(px - c2[0], py - c2[1]) - r2_in) <= 1e-3]
            slid_pt, slid_dist = _find_nearest_point(on_either_circle, e_in[0], e_in[1])
            if slid_pt is not None and slid_dist <= 2 * ft_cm:
                ctx.logger.log(
                    f"CIRCLE-CIRCLE CORNER {label}: a piece collapsed in the offset; using the "
                    f"point {slid_dist:.4f} cm round one of the two offset circles")
                nearest_pt, nearest_dist = slid_pt, 0.0

        if nearest_pt is None or nearest_dist > tolerance:
            # Mirrors inner_corner_step's own last resort (H23 item 63): when the whole corner run
            # collapses, the inner corner is wherever two inner curves actually meet -- the
            # nearest vertex of the inner loop itself, within 1.5 x frame_thickness.
            v_pt, v_dist = _find_nearest_point(_inner_loop_vertices(sketch), e_in[0], e_in[1])
            if v_pt is not None and v_dist <= 1.5 * ft_cm:
                ctx.logger.log(
                    f"CIRCLE-CIRCLE CORNER {label}: corner run collapsed in the offset; using the "
                    f"inner loop's own vertex {v_dist:.4f} cm away")
                nearest_pt, nearest_dist = v_pt, 0.0

        if nearest_pt is None or nearest_dist > tolerance:
            ctx.logger.log(
                f"CIRCLE-CIRCLE CORNER {label}: no SketchPoint within {tolerance:.3f} "
                f"cm of expected ({e_in[0]:.3f}, {e_in[1]:.3f}); nearest was {nearest_dist:.4f} cm",
                "WARNING")
            continue

        ctx.set_id(nearest_pt, s_name, "corner", override_id=inner_id)
        ctx.logger.log(
            f"CIRCLE-CIRCLE CORNER {label}: resolved {inner_id} at "
            f"({e_in[0]:.3f}, {e_in[1]:.3f}) [match dist={nearest_dist:.4f} cm]")
