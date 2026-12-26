"""
Templates 21 (Spade) and 22 (Diamond) -- the card-suit frames (Fred 2026-12-26: "the other frame can be a diamond with a
fat foot like this one"; approved silhouettes: spade A2 "Tige plus epaisse", diamond D2 "Carreau de carte", both on the
same fat foot). The ONE Python copy of the outline construction; editor-shape-lattice-generator.js spadeConstruction /
diamondConstruction is its JS port (same constants, same steps -- keep them in sync).

Contour only: one carving area, one bar per piece, EVERY joint a real angle and mitred (Fred: "always miter"). Right
half, clockwise from the top point (the left half is its exact mirror), region-local, centred, Y DOWN, inches:

  Spade (7 pieces): 0 upper_R  concave arc  tip T -> shoulder S (a 10 deg inside crease, so a real mitre)
                    1 lobe_R   convex arc   S -> (widest W) -> neck N
                    2 foot_R   concave arc  N -> bottom corner B
                    3 base     line         B -> mirror(B)
                    4..6       the mirrors of 2, 1, 0
  Diamond (7 pieces): 0 upper_R concave T -> side point R, 1 lower_R concave R -> neck N, 2 foot_R concave N -> B,
                    3 base, 4..6 mirrors.

No short grain (Fred: simple shapes, no needle or hooked tips): the approved silhouettes had a cusp at the spade's top
point; here the top point is a declared ANGLE (SPADE_TIP_DEG), each foot's bottom corner a declared angle
(BASE_CORNER_DEG) -- both exact on every board, because each of those arcs is built from its tangent at that corner
(circle_through_with_tangent) instead of from fractions of the board.

Portrait boards: the design fills the safe zone up to a width / height of 0.85; a squarer or landscape safe zone uses a
centred PORTRAIT_MAX_ASPECT-wide copy (a graceful fallback, never a resize of the board).
"""
import math

PORTRAIT_MAX_ASPECT = 0.85      # hw / hh up to which the outline fills the safe zone's width
DESIGN_ASPECT = 228.0 / 325.0   # the approved mockups' own half-width / half-height (480 x 720 px canvas)

# Spade (A2), fractions of the effective half width / the half height
SPADE_TIP_DEG = 56.0            # the top point (A2: a cusp; 56 deg = no short grain, advisor-confirmed 2026-12-26)
SPADE_CREASE_DEG = -10.0        # the shoulder joint: an inside (reflex) crease of 10 deg -- a real angle to mitre
SPADE_LOBE_REACH = 0.908        # the lobes' widest point, x hw (A2: 207 / 228 px)
SPADE_LOBE_RADIUS = 0.491       # lobe radius, x min(hw, DESIGN_ASPECT x hh) (A2: 112 / 228 px)
SPADE_LOBE_Y = 0.0615           # lobe centre below the middle, x hh (A2: (385 - 365) / 325 px)
SPADE_FLANK_REACH = 205.0 / 228.0   # A2's flank (gen4.py): x = reach x hw x sin(t pi / 2)^pow,
SPADE_FLANK_DROP = 345.0 / 325.0    #   y = -hh + drop x hh x t -- the shoulder S lies on it (advisor 2026-12-26:
SPADE_FLANK_POW = 1.6               #   "concave flanks into the 56 deg tip, A2's lobe size")
SPADE_FLANK_T_RANGE = (0.2, 0.97)   # where the shoulder is searched for on that flank
SPADE_FOOT_NECK = 0.6           # the foot's top half width, x hw -- the "Neck width" handle. A2 drew 0.46 (105 / 228 px); 0.6
#   keeps the neck MITRE buildable: at a reflex neck the lobe's inner edge (r - t) and the foot's (R + t) only meet while
#   t <= (d - R + r) / 2, which at 0.46 was 0.49 in at 7x9 (below the 0.75 in default bar); at 0.6 it is >= 0.81 in on
#   every portrait board from 5x7 up (4x6: 0.66)

# Diamond (D2)
DIAMOND_SIDE_X = 0.956          # the side point, x hw (D2: 218 / 228 px)
DIAMOND_SIDE_Y = -0.2           # ... above the middle, x hh (D2: (300 - 365) / 325 px)
DIAMOND_LOW_Y = 0.477           # the diamond's own (hidden) lower point, x hh (D2: (520 - 365) / 325 px)
DIAMOND_FOOT_NECK = 0.35        # the foot's top half width, x hw (D2: 80 / 228 px) -- the "Neck width" handle
DIAMOND_SIDE_PINCH = 0.55       # the sides' inward curve (D2: 0.55) -- the "Side pinch" handle
DIAMOND_TIP_PINCH_K = 0.4       # top point: the half angle is the straight side's x (1 - K x pinch)
DIAMOND_LOWER_SAGITTA_K = 0.1   # lower sides: sagitta = K x pinch x chord

BASE_CORNER_DEG = 45.0          # each foot meets the base at this angle (A2 / D2: ~40, the flare kept, no needle)


def _unit(v):
    n = math.hypot(v[0], v[1])
    return (v[0] / n, v[1] / n)


def _cross(a, b):
    return a[0] * b[1] - a[1] * b[0]


def circle_3pt(a, b, c):
    """(centre, radius) of the circle through three points."""
    ax, ay = a
    bx, by = b
    cx, cy = c
    d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
    ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d
    uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d
    return (ux, uy), math.hypot(ax - ux, ay - uy)


def circle_through_with_tangent(p, d, q):
    """The circle through p with unit tangent d at p, through q: (centre, radius, via), via = the minor arc's
    midpoint (the 3rd point Fusion's Arc3Point gets)."""
    nx, ny = -d[1], d[0]
    wx, wy = p[0] - q[0], p[1] - q[1]
    den = 2 * (nx * wx + ny * wy)
    if abs(den) < 1e-12:  # q on the tangent line: no circle -- nudge into a huge one (never reached by the defaults)
        den = 1e-12 if den >= 0 else -1e-12
    rho = -(wx * wx + wy * wy) / den
    c = (p[0] + rho * nx, p[1] + rho * ny)
    r = abs(rho)
    m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
    ml = math.hypot(m[0] - c[0], m[1] - c[1])
    via = (c[0] + r * (m[0] - c[0]) / ml, c[1] + r * (m[1] - c[1]) / ml)
    return c, r, via


def _travel_dir(c, start, through, at):
    """Travel direction at `at` along the circle centred `c`, travelled from `start` through `through` (the minor
    arc's sense)."""
    s = 1.0 if _cross((start[0] - c[0], start[1] - c[1]), (through[0] - c[0], through[1] - c[1])) > 0 else -1.0
    rx, ry = at[0] - c[0], at[1] - c[1]
    return _unit((-ry * s, rx * s))


def _signed_turn_deg(a, b):
    """The turn from direction a to direction b (Y down: + = a right turn on screen = a convex corner)."""
    return math.degrees(math.atan2(_cross(a, b), a[0] * b[0] + a[1] * b[1]))


def effective_half_width(hw, hh):
    return min(hw, PORTRAIT_MAX_ASPECT * hh)


def _foot(n_pt, b_pt):
    """The concave foot N -> B, meeting the base at BASE_CORNER_DEG (its tangent at B, arriving)."""
    a = math.radians(BASE_CORNER_DEG)
    _, _, via = circle_through_with_tangent(b_pt, (-math.cos(a), -math.sin(a)), n_pt)
    return via


def spade_flank(t, hwe, hh):
    """A2's own flank (gen4.py: x = 205 sin(t pi / 2)^1.6, y = 40 + 345 t, px), t in [0, 1] from the top point down
    to the lobe's widest point -- concave from the top, then the convex bulge that makes A2's lobe."""
    return (SPADE_FLANK_REACH * hwe * math.sin(math.pi * t / 2) ** SPADE_FLANK_POW, -hh + SPADE_FLANK_DROP * hh * t)


def spade_outline(hw, hh, foot_neck=SPADE_FOOT_NECK):
    """The spade's right half: {'points': {T, S, W, N, B}, 'pieces': [(start, via, end) x 3]} (region-local, Y down;
    the arcs in loop order: upper_R, lobe_R, foot_R).
    upper_R: CONCAVE, from the top point T (built from its declared 56 deg angle) to the shoulder S on A2's own flank.
    lobe_R: one CONVEX arc S -> W (A2's widest point) -> N (the neck, on A2's lobe circle): A2's flank bulge and lobe.
    S is where the two meet at the declared inside crease (a real angle to mitre)."""
    hwe = effective_half_width(hw, hh)
    r_l = SPADE_LOBE_RADIUS * min(hwe, DESIGN_ASPECT * hh)
    c_l = (SPADE_LOBE_REACH * hwe - r_l, SPADE_LOBE_Y * hh)
    t_pt, b_pt = (0.0, -hh), (hwe, hh)
    a = math.radians(SPADE_TIP_DEG / 2)
    d_tip = (math.sin(a), math.cos(a))
    w_pt = (c_l[0] + r_l, c_l[1])
    dx = max(-0.95 * r_l, min(0.95 * r_l, foot_neck * hwe - c_l[0]))
    n_pt = (c_l[0] + dx, c_l[1] + math.sqrt(r_l * r_l - dx * dx))

    def at(t):
        s_pt = spade_flank(t, hwe, hh)
        c_u, _, via = circle_through_with_tangent(t_pt, d_tip, s_pt)
        c_lb, _ = circle_3pt(s_pt, w_pt, n_pt)
        upper_end = _travel_dir(c_u, t_pt, via, s_pt)
        lobe_start = _travel_dir(c_lb, s_pt, w_pt, s_pt)
        return s_pt, via, _signed_turn_deg(upper_end, lobe_start)

    # the shoulder S: the point of A2's flank where the two arcs meet at the declared crease (bisection on the flank
    # parameter; no root -> the nearer end, a graceful fallback for an odd board)
    lo, hi = SPADE_FLANK_T_RANGE
    f_lo, f_hi = at(lo)[2] - SPADE_CREASE_DEG, at(hi)[2] - SPADE_CREASE_DEG
    if f_lo * f_hi > 0:
        t = lo if abs(f_lo) < abs(f_hi) else hi
    else:
        for _ in range(60):
            mid = (lo + hi) / 2
            f_mid = at(mid)[2] - SPADE_CREASE_DEG
            if (f_mid > 0) == (f_lo > 0):
                lo, f_lo = mid, f_mid
            else:
                hi = mid
        t = (lo + hi) / 2
    s_pt, v_upper, _ = at(t)
    v_foot = _foot(n_pt, b_pt)
    return {"points": {"T": t_pt, "S": s_pt, "W": w_pt, "N": n_pt, "B": b_pt},
            "pieces": [(t_pt, v_upper, s_pt), (s_pt, w_pt, n_pt), (n_pt, v_foot, b_pt)]}


def _sagitta_via(a, b, frac, toward=(0.0, 0.0)):
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dy)
    nx, ny = -dy / length, dx / length
    if nx * (toward[0] - mx) + ny * (toward[1] - my) < 0:
        nx, ny = -nx, -ny
    return (mx + nx * frac * length, my + ny * frac * length)


def diamond_outline(hw, hh, foot_neck=DIAMOND_FOOT_NECK, side_pinch=DIAMOND_SIDE_PINCH):
    """The diamond's right half: {'points': {T, R, N, B}, 'pieces': [(start, via, end) x 3]} (region-local, Y down;
    upper_R, lower_R, foot_R)."""
    hwe = effective_half_width(hw, hh)
    t_pt, r_pt, low = (0.0, -hh), (DIAMOND_SIDE_X * hwe, DIAMOND_SIDE_Y * hh), (0.0, DIAMOND_LOW_Y * hh)
    b_pt = (hwe, hh)
    straight = math.atan2(r_pt[0], r_pt[1] - t_pt[1])
    a = straight * (1 - DIAMOND_TIP_PINCH_K * side_pinch)
    _, _, v_upper = circle_through_with_tangent(t_pt, (math.sin(a), math.cos(a)), r_pt)
    # the lower side: the arc R -> (the hidden lower point), cut where the foot starts (x = the neck)
    v_full = _sagitta_via(r_pt, low, DIAMOND_LOWER_SAGITTA_K * side_pinch)
    (cx, cy), r = circle_3pt(r_pt, v_full, low)
    x = foot_neck * hwe
    dy = math.sqrt(max(0.0, r * r - (x - cx) ** 2))
    y_chord = r_pt[1] + (low[1] - r_pt[1]) * (r_pt[0] - x) / (r_pt[0] - low[0])
    n_pt = min(((x, cy + dy), (x, cy - dy)), key=lambda p: abs(p[1] - y_chord))
    a0 = math.atan2(r_pt[1] - cy, r_pt[0] - cx)
    a1 = math.atan2(n_pt[1] - cy, n_pt[0] - cx)
    if abs(a1 - a0) > math.pi:
        a1 += 2 * math.pi * (1 if a0 > a1 else -1)
    am = (a0 + a1) / 2
    v_lower = (cx + r * math.cos(am), cy + r * math.sin(am))
    v_foot = _foot(n_pt, b_pt)
    return {"points": {"T": t_pt, "R": r_pt, "N": n_pt, "B": b_pt},
            "pieces": [(t_pt, v_upper, r_pt), (r_pt, v_lower, n_pt), (n_pt, v_foot, b_pt)]}


def corner_angles(pieces):
    """{'tip', 'j0', 'j1', 'base'} in degrees for a right half (start, via, end) x 3: the top point's full angle,
    the two joints' signed turns (+ convex, - inside/reflex) and the bottom corner's angle."""
    dirs = []
    for s, v, e in pieces:
        c, _ = circle_3pt(s, v, e)
        dirs.append((_travel_dir(c, s, v, s), _travel_dir(c, s, v, e)))
    tip = 2 * math.degrees(math.acos(max(-1.0, min(1.0, dirs[0][0][1]))))
    end = dirs[2][1]
    base = math.degrees(math.acos(max(-1.0, min(1.0, end[0]))))
    return {"tip": tip, "j0": _signed_turn_deg(dirs[0][1], dirs[1][0]), "j1": _signed_turn_deg(dirs[1][1], dirs[2][0]),
            "base": base}


# The literal (unseeded) Fusion build -- Sketch Builder, goldens -- is written at this board (the templates' own
# default widthIn / heightIn, bbox 0.25): each point a fraction of the safe zone's half sizes, exact here and on
# every board of the same safe-zone aspect, close elsewhere. A seeded Send (every real build) replaces them with
# the app's own solved outline (FRAME_SEED_MAP), exact at every board.
LITERAL_BOARD = (7.0, 9.0)
LITERAL_BBOX = 0.25


def literal_fractions(outline_fn):
    """{name: (x / hw, y / hh)} in FUSION's frame (Y UP) for the outline's right-half points and its 3 arcs' via
    points (keys 'v0', 'v1', 'v2'), at LITERAL_BOARD."""
    hw, hh = LITERAL_BOARD[0] / 2 - LITERAL_BBOX, LITERAL_BOARD[1] / 2 - LITERAL_BBOX
    o = outline_fn(hw, hh)
    out = {k: (p[0] / hw, -p[1] / hh) for k, p in o["points"].items()}
    for i, (_, v, _) in enumerate(o["pieces"]):
        out[f"v{i}"] = (v[0] / hw, -v[1] / hh)
    return out
