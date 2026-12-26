"""
Templates 21 (Spade) and 22 (Diamond): the phase blocks, built from ONE declared table (CARD_SUITS) -- both outlines
are the same 7-piece loop (three arcs a side over a straight base), only the piece names, which arcs are convex and
the outline construction (fb_engine/card_suit_geometry.py) differ. Each template's own phases/pNN_MM_*.py is a
one-line shim onto the matching function here (the TemplateLoader still finds its phase files by name).

The loop, clockwise from the top point T (Fusion Y up; the app's primitives 0..6, FRAME_SEED_MAP `prim`):
    0 <side 1>_R  T -> J1_R       1 <side 2>_R  J1_R -> N_R     2 foot_R  N_R -> B_R
    3 base        B_R -> B_L      4 foot_L      B_L -> N_L      5 <side 2>_L  N_L -> J1_L      6 <side 1>_L  J1_L -> T

THE ARCS' :S/:E ARE FUSION'S, NOT THE LOOP'S (fusion360-quirks skill: "A SketchArc ALWAYS runs counter-clockwise from
startSketchPoint to endSketchPoint"): an arc whose declared 3-point turn is CLOCKWISE (a CONVEX arc in this clockwise
loop -- the spade's lobes) is tagged swapped, :S at its LAST declared point; a concave arc (every other arc here)
turns counter-clockwise and keeps declared order, like a Line. test_t21_t22_card_suits.py re-measures every arc's
declared turn sign, so `convex` below can never drift from the real geometry. Every weld, miter and corner resolve
below is generated from the PHYSICAL end, never from loop order.

Every joint is a real angle and a MITRE (Fred: "always miter"), resolved by an explicit step
(test_no_miter_miss_possible): the two base corners are line-meets-arc (ResolveLineCircleCorner), the other five
arc-meets-arc (ResolveCircleCircleCorner), each arc with its own Concave flag.
"""
from fb_engine.card_suit_geometry import literal_fractions, spade_outline, diamond_outline

HW = '(widthIn / 2 - 0.25 in)'   # the safe zone's half sizes at the seeds' fit offset (fb_engine/seed_basis.py F14
HH = '(heightIn / 2 - 0.25 in)'  # rewrites widthIn / heightIn onto the seed board: exact at any Trim offset)

CARD_SUITS = {
    "spade": {
        "outline": spade_outline,
        "pieces": ["upper_R", "lobe_R", "foot_R", "base", "foot_L", "lobe_L", "upper_L"],
        "convex": ("lobe_R", "lobe_L"),
        "points": ["T", "S", "N", "B"],  # the right half's piece ends, top to bottom
        "bars": ["frame_right_1", "frame_right_2", "frame_right_3", "frame_bottom",
                 "frame_left_3", "frame_left_2", "frame_left_1"],
    },
    "diamond": {
        "outline": diamond_outline,
        "pieces": ["upper_R", "lower_R", "foot_R", "base", "foot_L", "lower_L", "upper_L"],
        "convex": (),
        "points": ["T", "R", "N", "B"],
        "bars": ["frame_right_1", "frame_right_2", "frame_right_3", "frame_bottom",
                 "frame_left_3", "frame_left_2", "frame_left_1"],
    },
}


def _swapped(suit, piece):
    return piece in CARD_SUITS[suit]["convex"]


def phys_start(suit, piece):
    """The Fusion tag at the piece's start in loop order."""
    return f"{piece}:E" if _swapped(suit, piece) else f"{piece}:S"


def phys_end(suit, piece):
    return f"{piece}:S" if _swapped(suit, piece) else f"{piece}:E"


def corners(suit):
    """The 7 corners in loop order, each {'id', 'a' (arriving piece), 'b' (departing piece), 'owner'}: corner k sits at
    the start of piece k (0 = the top point). `owner` = the Fusion tag naming the corner's outer point: the departing
    piece's start when it is not swapped, else the arriving piece's end (so it always reads the same in the app's
    loop order, editor-frame-profile.js declaredMiterJointIndices)."""
    pieces = CARD_SUITS[suit]["pieces"]
    ids = ["tip", "J1_R", "N_R", "B_R", "B_L", "N_L", "J1_L"]
    out = []
    for k, b in enumerate(pieces):
        a = pieces[k - 1]
        owner = f"{b}:S" if not _swapped(suit, b) else f"{a}:E"
        out.append({"id": ids[k], "a": a, "b": b, "owner": owner})
    return out


def frame_regions(suit):
    """template_data.FRAME_REGIONS for this suit (outline / inner / miters / surround / bars)."""
    pieces = CARD_SUITS[suit]["pieces"]
    outline = ["proj_" + p for p in pieces]
    bars = [{"name": n, "curves": ["proj_" + p]} for n, p in zip(CARD_SUITS[suit]["bars"], pieces)]
    return {
        "outline": outline,
        "inner": ["inner_" + o for o in outline],
        "miters": [["proj_" + c["owner"], "inner_proj_" + c["owner"]] for c in corners(suit)],
        "surround": "surround_rect",
        "bars": bars,
    }


def seed_map(suit):
    """template_data.FRAME_SEED_MAP: piece i = the app's primitive i, declared in loop order (reverse False)."""
    return [{"id": p, "kind": "line" if p == "base" else "arc", "prim": i, "reverse": False}
            for i, p in enumerate(CARD_SUITS[suit]["pieces"])]


# ---------------------------------------------------------------------------------------------------------------------
# Sketch 2 (shape outline)
# ---------------------------------------------------------------------------------------------------------------------
def projs_block():
    """The safe zone's bottom LINE: the base rides it (p02_03), at any board and Trim offset."""
    return {
        "PhaseID": "p02_01_projs",
        "Name": "Projections",
        "Projections": [
            {'SourceSketch': '1_bounding_box', 'SourceID': 'offset_BB_bottom', 'TargetID': 'proj_off_BB_bottom'},
        ],
    }


def _pt(f, mirror=False):
    x, y = f
    return [f'{(-x if mirror else x):.9f} * {HW}', f'{y:.9f} * {HH}']


def loop_block(suit):
    """The 7-piece loop. Literal (unseeded) points: the app's own outline at fb_engine.card_suit_geometry.LITERAL_BOARD
    as fractions of the safe zone (literal_fractions) -- exact there, close on other aspects; every Send replaces them
    with the app's solved outline (FRAME_SEED_MAP). Each arc's ends are Fixed on the literal path only (UnseededOnly:
    a lone mitred arc has no tangent chain to hold its branch, fusion360-quirks "Fix the arc's own endpoints
    directly"), as Templates 14-17."""
    s = CARD_SUITS[suit]
    F = literal_fractions(s["outline"])
    p0, p1, p2, p3 = (F[k] for k in s["points"])  # T, J1, N, B (right half)
    v0, v1, v2 = F["v0"], F["v1"], F["v2"]
    pc = s["pieces"]
    right = [(pc[0], p0, v0, p1), (pc[1], p1, v1, p2), (pc[2], p2, v2, p3)]
    seq = []
    for name, a, v, b in right:
        seq.append({'ID': name, 'Type': 'Arc3Point', 'Points': [_pt(a), _pt(v), _pt(b)],
                    'StartID': f'{name}:S', 'EndID': f'{name}:E'})
    seq.append({'ID': 'base', 'Type': 'Line', 'Points': [_pt(p3), _pt(p3, mirror=True)],
                'StartID': 'base:S', 'EndID': 'base:E'})
    for name, (_, a, v, b) in zip(pc[4:], reversed(right)):  # the mirrors, in loop order
        seq.append({'ID': name, 'Type': 'Arc3Point', 'Points': [_pt(b, True), _pt(v, True), _pt(a, True)],
                    'StartID': f'{name}:S', 'EndID': f'{name}:E'})
    for name in pc:
        if name != 'base':
            seq.append({'Type': 'Fix', 'Targets': [f'{name}:S', f'{name}:E'], 'UnseededOnly': True})
    return {'Name': 'Silhouette', 'PhaseID': 'p02_02_loop', 'BuildSequence': seq}


def welds_block(suit):
    """Each corner welds the two PHYSICAL ends that meet there; the base starts on the safe zone's bottom line and
    stays horizontal (p02_04). No corner pin: the seeds place every point (the landscape fallback's narrower base
    included)."""
    seq = [{'Type': 'Coincident', 'Targets': [phys_end(suit, c["a"]), phys_start(suit, c["b"])], 'Name': f'{c["id"]}_weld'}
           for c in corners(suit)]
    seq.append({'Type': 'Coincident', 'Targets': ['base:S', 'proj_off_BB_bottom']})
    return {'Name': 'Welds', 'PhaseID': 'p02_03_welds', 'BuildSequence': seq}


def orientation_block():
    return {'Name': 'Orientation', 'PhaseID': 'p02_04_orientation',
            'BuildSequence': [{'Type': 'Horizontal', 'Targets': ['base']}]}


# ---------------------------------------------------------------------------------------------------------------------
# Sketch 3 (frame enclosure)
# ---------------------------------------------------------------------------------------------------------------------
def encl_projs_block(suit):
    return {
        "PhaseID": "p03_01_encl_projs",
        "Name": "Enclosure Projections",
        "Projections": [{'SourceSketch': '2_shape_outline', 'SourceID': p, 'TargetID': 'proj_' + p}
                        for p in CARD_SUITS[suit]["pieces"]],
    }


def encl_offset_block(suit):
    outline = ['proj_' + p for p in CARD_SUITS[suit]["pieces"]]
    return {
        "PhaseID": "p03_02_encl_offset",
        "Name": "Enclosure Offset",
        "Steps": [{"Type": "Offset", "SourceID": outline, "DistanceExpr": "frame_thickness",
                   "TargetIDs": ['inner_' + o for o in outline]}],
    }


def inner_corner_block(suit):
    line_corners, circle_corners = {}, {}
    for c in corners(suit):
        a, b = c["a"], c["b"]
        inner = 'inner_proj_' + c["owner"]
        if 'base' in (a, b):
            arc = a if b == 'base' else b
            at_start = b == 'base'  # B_R: the base starts here; B_L: it ends here
            line_corners[c["id"]] = {
                'LineFarID': 'proj_base:E' if at_start else 'proj_base:S',
                'LineNearID': 'proj_base:S' if at_start else 'proj_base:E',
                'ArcID': 'proj_' + arc, 'InnerID': inner, 'Concave': not _swapped(suit, arc)}
        else:
            circle_corners[c["id"]] = {
                'Arc1ID': 'proj_' + a, 'Arc2ID': 'proj_' + b, 'OuterID': 'proj_' + c["owner"], 'InnerID': inner,
                'Concave1': not _swapped(suit, a), 'Concave2': not _swapped(suit, b)}
    return {
        "PhaseID": "p03_03_inner_corner_resolve",
        "Name": "Inner Corner Resolve",
        "BuildSequence": [
            {'Type': 'ResolveLineCircleCorner', 'FrameThickness': 'frame_thickness', 'Tolerance': 0.2,
             'Corners': line_corners},
            {'Type': 'ResolveCircleCircleCorner', 'FrameThickness': 'frame_thickness', 'Tolerance': 0.2,
             'Corners': circle_corners},
        ],
    }


def miters_block(suit):
    return {
        "PhaseID": "p03_04_encl_miters",
        "Name": "Enclosure Miters",
        "Miters": [{'Source': src, 'Target': tgt, 'IsConstruction': False}
                   for src, tgt in frame_regions(suit)["miters"]],
    }
