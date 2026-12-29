"""
Template 23 (Goblet) -- the cup frame (owner 2026-12-27: "make cup frame like other frames, using offset and miters",
4 or 6 pieces, "it depends on the angle of the cup to stem part", "bars need to fit inside 3 or 4 in wide [boards]").
The ONE Python copy of the outline construction; editor-shape-lattice-generator.js gobletConstruction is its JS port
(same constants, same steps -- keep them in sync).

Made like every other frame: the goblet silhouette is the OUTER edge, the inner edge is its constant inward offset by
frame_thickness (Fusion's Offset / the app's offsetOutlineInward), every joint a corner mitre (outer corner -> the
matching inner offset corner). 8 pieces, clockwise on screen from the rim's left end (region-local, centred, Y DOWN,
inches; the left half is the right half's mirror):

    0 rim      convex arc  RIM_L -> (top) -> RIM_R
    1 bowl_R   convex arc  RIM_R -> ST_R             (the bowl, bulging out)
    2 stem_R   line        ST_R -> SB_R              (vertical)
    3 flare_R  line        SB_R -> F_R               (the foot flaring out)
    4 base     convex arc  F_R -> (bottom) -> F_L
    5 flare_L, 6 stem_L, 7 bowl_L                    (the mirrors of 3, 2, 1)

Four seeded handles (fractions; no Fusion parameter), from the designer's goblet (cup-frame-design v3, 9x12):
    cupRimWidth   the rim corners' half width, x the effective half width (goblet 0.95, tulip 0.8)
    cupStemTop    where the bowl meets the stem, x hh, Y DOWN (+ = below the middle; goblet 0.07, martini -0.62)
    cupStemWidth  the stem's half width, x the effective half width (goblet 0.41)
    cupBowlBulge  the bowl arc's outward sagitta, x the effective half width (goblet 0.19; never 0: always an arc)

THE SPLIT RULE (declared once, here, carried ONLY by this template -- FRAME_REGIONS["splitRule"]; the app reads it from
frame-defs, editor-frame-profile.js ruleJoinedMiters): a bend is MITRED when its turn > SPLIT_TURN_DEG (a joined bend
sets the grain on its bisector, each leg then crosses the grain by half the turn: 25 deg at most), OR when the joined
piece would not fit the widest stock board (STOCK_WIDTHS_IN); below SPLIT_TURN_DEG it is JOINED (one piece). The
goblet gives 6 pieces (the bowl-to-stem bend turns 52 deg), a tulip 4 (28 deg), a martini 6 (59 deg).

Portrait boards: the design fills the safe zone up to a width / height of 0.85; a squarer or landscape safe zone uses a
centred PORTRAIT_MAX_ASPECT-wide copy (a graceful fallback, never a resize of the board).
"""
import math

PORTRAIT_MAX_ASPECT = 0.85   # hw / hh up to which the outline fills the safe zone's width

RIM_Y = 0.913                # the rim corners, x hh above the middle (designer: 5.25 / 5.75)
STEM_BOTTOM_Y = 0.452        # the stem's foot, x hh below the middle (2.60 / 5.75)
FOOT_X = 0.746               # the base corners, x the effective half width (3.17 / 4.25)
FOOT_Y = 0.889               # ... x hh below the middle (5.11 / 5.75)

CUP_RIM_WIDTH = 0.95         # handle defaults: the designer's goblet (4.05 / 4.25)
CUP_STEM_TOP = 0.07          # (0.40 / 5.75 below the middle)
CUP_STEM_WIDTH = 0.41        # (1.75 / 4.25)
CUP_BOWL_BULGE = 0.19        # (the 60-deg goblet bowl arc's sagitta, 0.82 / 4.25)

# The handles' declared travel (fractions, as above): the stem top stays between the rim and the stem foot, the bowl is
# always an outward arc (bulge > 0: a straight bowl has no Arc3Point), the stem inside the foot.
CUP_RANGES = {
    "cupRimWidth": (0.6, 1.0),
    "cupStemTop": (-0.65, 0.3),
    "cupStemWidth": (0.2, 0.55),
    "cupBowlBulge": (0.02, 0.35),
}

SPLIT_TURN_DEG = 50.0        # a bend turning more than this is mitred (2 x the 25 deg most a joined leg may cross grain)
STOCK_WIDTHS_IN = (3.0, 4.0)  # the stock boards the owner buys; a joined piece must fit the widest


def effective_half_width(hw, hh):
    return min(hw, PORTRAIT_MAX_ASPECT * hh)


def _bulge_via(a, b, sagitta, cx_sign=1.0):
    """The arc a -> b's midpoint `sagitta` off its chord, on the side AWAY from the centre line (x * cx_sign > chord)."""
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dy)
    nx, ny = -dy / length, dx / length
    if nx * cx_sign < 0:
        nx, ny = -nx, -ny
    return (mx + nx * sagitta, my + ny * sagitta)


def goblet_outline(hw, hh, rim_width=CUP_RIM_WIDTH, stem_top=CUP_STEM_TOP, stem_width=CUP_STEM_WIDTH,
                   bowl_bulge=CUP_BOWL_BULGE):
    """The goblet: {'points': {RIM, TOP, ST, SB, F, BOT} (right half), 'pieces': [(name, kind, pts) x 8]} in loop
    order (region-local, Y down; an arc's pts = (start, via, end), a line's = (start, end))."""
    hwe = effective_half_width(hw, hh)
    rim = (rim_width * hwe, -RIM_Y * hh)
    top = (0.0, -hh)
    st = (stem_width * hwe, stem_top * hh)
    sb = (stem_width * hwe, STEM_BOTTOM_Y * hh)
    foot = (FOOT_X * hwe, FOOT_Y * hh)
    bot = (0.0, hh)
    v_bowl = _bulge_via(rim, st, bowl_bulge * hwe)
    m = lambda p: (-p[0], p[1])  # noqa: E731
    pieces = [
        ("rim", "arc", (m(rim), top, rim)),
        ("bowl_R", "arc", (rim, v_bowl, st)),
        ("stem_R", "line", (st, sb)),
        ("flare_R", "line", (sb, foot)),
        ("base", "arc", (foot, bot, m(foot))),
        ("flare_L", "line", (m(foot), m(sb))),
        ("stem_L", "line", (m(sb), m(st))),
        ("bowl_L", "arc", (m(st), m(v_bowl), m(rim))),
    ]
    return {"points": {"RIM": rim, "TOP": top, "ST": st, "SB": sb, "F": foot, "BOT": bot, "VB": v_bowl},
            "pieces": pieces}


def circle_3pt(a, b, c):
    """(centre, radius) of the circle through three points."""
    ax, ay = a
    bx, by = b
    cx, cy = c
    d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
    ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d
    uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d
    return (ux, uy), math.hypot(ax - ux, ay - uy)


def _unit(v):
    n = math.hypot(v[0], v[1])
    return (v[0] / n, v[1] / n)


def _cross(a, b):
    return a[0] * b[1] - a[1] * b[0]


def _dirs(kind, pts):
    """(travel direction at the start, at the end) of a piece."""
    if kind == "line":
        d = _unit((pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]))
        return d, d
    s, v, e = pts
    c, _ = circle_3pt(s, v, e)
    sign = 1.0 if _cross((s[0] - c[0], s[1] - c[1]), (v[0] - c[0], v[1] - c[1])) > 0 else -1.0

    def at(p):
        return _unit((-(p[1] - c[1]) * sign, (p[0] - c[0]) * sign))
    return at(s), at(e)


def bend_turns(outline):
    """The turn (deg, unsigned) at each corner, corner k = the start of piece k (0 = the rim's left end). The split
    rule's first test; the app measures the same turn on its own outline (editor-frame-profile.js)."""
    pcs = outline["pieces"]
    out = []
    for k, (_, kind, pts) in enumerate(pcs):
        pk, ppts = pcs[k - 1][1], pcs[k - 1][2]
        a = _dirs(pk, ppts)[1]
        b = _dirs(kind, pts)[0]
        out.append(abs(math.degrees(math.atan2(_cross(a, b), a[0] * b[0] + a[1] * b[1]))))
    return out


def arc_turns_clockwise(pts):
    """True when an arc's declared 3 points turn CLOCKWISE in Fusion's frame (Y up) -- in this region-local Y-down
    frame that is a counter-clockwise turn (+ cross). Fusion then builds it start/end swapped (fusion360-quirks: "a
    SketchArc ALWAYS runs counter-clockwise from startSketchPoint to endSketchPoint")."""
    s, v, e = pts
    return _cross((v[0] - s[0], v[1] - s[1]), (e[0] - v[0], e[1] - v[1])) > 0


# The literal (unseeded) Fusion build -- Sketch Builder, goldens -- is written at this board (the template's own
# default widthIn / heightIn, bbox 0.25, the designer's board): each point a fraction of the safe zone's half sizes,
# exact here and on every board of the same safe-zone aspect. A seeded Send (every real build) replaces them with the
# app's own solved outline (FRAME_SEED_MAP), exact at every board.
LITERAL_BOARD = (9.0, 12.0)
LITERAL_BBOX = 0.25


def literal_pieces():
    """[(name, kind, [(x / hw, y / hh), ...])] in FUSION's frame (Y UP), at LITERAL_BOARD, loop order."""
    hw, hh = LITERAL_BOARD[0] / 2 - LITERAL_BBOX, LITERAL_BOARD[1] / 2 - LITERAL_BBOX
    o = goblet_outline(hw, hh)
    return [(name, kind, [(p[0] / hw, -p[1] / hh) for p in pts]) for name, kind, pts in o["pieces"]]
