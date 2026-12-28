"""
Template 23 (Goblet): the phase blocks, built from ONE declared table (GOBLET) -- the 8-piece loop (rim, bowl, stem,
flare a side, base), its arcs / lines, its corners and the declared split rule. The template's own phases/pNN_MM_*.py
is a one-line shim onto the matching function here (the TemplateLoader still finds its phase files by name), the same
way Templates 21 / 22 read fb_engine/card_suit_phases.py.

The loop, clockwise on screen from the rim's left end (the app's primitives 0..7, FRAME_SEED_MAP `prim`):
    0 rim      RIM_L -> RIM_R   (convex arc)     4 base     F_R -> F_L     (convex arc)
    1 bowl_R   RIM_R -> ST_R    (convex arc)     5 flare_L  F_L -> SB_L    (line)
    2 stem_R   ST_R -> SB_R     (line)           6 stem_L   SB_L -> ST_L   (line)
    3 flare_R  SB_R -> F_R      (line)           7 bowl_L   ST_L -> RIM_L  (convex arc)

THE ARCS' :S/:E ARE FUSION'S, NOT THE LOOP'S (fusion360-quirks: "A SketchArc ALWAYS runs counter-clockwise from
startSketchPoint to endSketchPoint"): every arc here is CONVEX in this clockwise loop, so its declared 3-point turn is
clockwise and Fusion builds it swapped -- :S at its LAST declared point (its loop END). test_t23_goblet.py re-measures
every arc's declared turn, so SWAPPED below can never drift from the real geometry. Every weld, miter and corner
resolve is generated from the PHYSICAL end. A corner whose two pieces are both swapped arcs (the rim corners) is named
by the arriving arc's `:S` (its physical loop end); regions["swapped"] tells the app (declaredMiterJointIndices) to
read those two arcs' tags the other way round.

Every joint is a real angle and a MITRE resolved by an explicit step (test_no_miter_miss_possible): rim / bowl
arc-meets-arc (ResolveCircleCircleCorner), bowl / stem and flare / base line-meets-arc (ResolveLineCircleCorner),
stem / flare line-meets-line (ResolveInnerCorners, true offset-line intersection). The line corners name their
interior side by the opposite base corner (`InteriorID`, fb_engine/inner_corners.py): the board centre is on the WRONG
side of a flare line whose stem is narrow, so the default probe cannot be used there.

Which mitres are actually cut is the declared split rule's (goblet_geometry.SPLIT_TURN_DEG / STOCK_WIDTHS_IN,
regions["splitRule"]): the app sends the joined joints as `joinedMiters` and fb_engine/joined_miters.py merges those
bars (every joint is declared joinable).
"""
import math

from fb_engine.goblet_geometry import (literal_pieces, goblet_outline, LITERAL_BOARD, LITERAL_BBOX,
                                       SPLIT_TURN_DEG, STOCK_WIDTHS_IN)

HW = '(widthIn / 2 - 0.25 in)'   # the safe zone's half sizes at the seeds' fit offset (fb_engine/seed_basis.py F14
HH = '(heightIn / 2 - 0.25 in)'  # rewrites widthIn / heightIn onto the seed board: exact at any Trim offset)

GOBLET = {
    "pieces": ["rim", "bowl_R", "stem_R", "flare_R", "base", "flare_L", "stem_L", "bowl_L"],
    "kinds": {"rim": "arc", "bowl_R": "arc", "stem_R": "line", "flare_R": "line", "base": "arc",
              "flare_L": "line", "stem_L": "line", "bowl_L": "arc"},
    "swapped": ("rim", "bowl_R", "base", "bowl_L"),   # every arc is convex here: Fusion builds it end-first
    "bars": ["frame_top", "frame_right_1", "frame_right_2", "frame_right_3", "frame_bottom",
             "frame_left_3", "frame_left_2", "frame_left_1"],
    # corner k = the start of piece k, as (id, its mirror)
    "corners": [("rimBowlL", "rimBowlR"), ("rimBowlR", "rimBowlL"), ("bowlStemR", "bowlStemL"),
                ("stemFlareR", "stemFlareL"), ("flareBaseR", "flareBaseL"), ("flareBaseL", "flareBaseR"),
                ("stemFlareL", "stemFlareR"), ("bowlStemL", "bowlStemR")],
}
SPLIT_RULE = {"turnDeg": SPLIT_TURN_DEG, "stockWidthsIn": list(STOCK_WIDTHS_IN)}


def _swapped(piece):
    return piece in GOBLET["swapped"]


def phys_start(piece):
    """The Fusion tag at the piece's start in loop order."""
    return f"{piece}:E" if _swapped(piece) else f"{piece}:S"


def phys_end(piece):
    return f"{piece}:S" if _swapped(piece) else f"{piece}:E"


def corners():
    """The 8 corners in loop order, each {'id', 'mirror', 'a' (arriving piece), 'b' (departing piece), 'owner'}.
    `owner` names the corner's outer point by a Fusion tag the app reads in loop order: the departing piece's `:S`
    when it is not swapped, else the arriving piece's `:E` when THAT is not swapped, else (both arcs swapped: the rim
    corners) the arriving arc's `:S` -- its physical loop end, read the other way round through regions["swapped"]."""
    pieces = GOBLET["pieces"]
    out = []
    for k, b in enumerate(pieces):
        a = pieces[k - 1]
        cid, mirror = GOBLET["corners"][k]
        if not _swapped(b):
            owner = f"{b}:S"
        elif not _swapped(a):
            owner = f"{a}:E"
        else:
            owner = phys_end(a)
        out.append({"id": cid, "mirror": mirror, "a": a, "b": b, "owner": owner})
    return out


def _bar_of(piece):
    return GOBLET["bars"][GOBLET["pieces"].index(piece)]


def frame_regions():
    """template_data.FRAME_REGIONS (outline / inner / miters / surround / bars / joinable / swapped / splitRule)."""
    pieces = GOBLET["pieces"]
    outline = ["proj_" + p for p in pieces]
    return {
        "outline": outline,
        "inner": ["inner_" + o for o in outline],
        "miters": [["proj_" + c["owner"], "inner_proj_" + c["owner"]] for c in corners()],
        "surround": "surround_rect",
        "bars": [{"name": _bar_of(p), "curves": ["proj_" + p]} for p in pieces],
        # every joint may be built as one piece (no cut there): the split rule picks the default set from the
        # geometry, a tap on a joint marker overrides it (editor-frame-profile.js effectiveJoinedMiters)
        "joinable": [{"id": c["id"], "bars": [_bar_of(c["a"]), _bar_of(c["b"])], "miterSource": "proj_" + c["owner"],
                      "mirror": c["mirror"]} for c in corners()],
        "swapped": ["proj_" + p for p in GOBLET["swapped"]],
        "splitRule": dict(SPLIT_RULE),
    }


def seed_map():
    """template_data.FRAME_SEED_MAP: piece i = the app's primitive i, declared in loop order (reverse False)."""
    return [{"id": p, "kind": GOBLET["kinds"][p], "prim": i, "reverse": False} for i, p in enumerate(GOBLET["pieces"])]


# ---------------------------------------------------------------------------------------------------------------------
# Sketch 2 (shape outline)
# ---------------------------------------------------------------------------------------------------------------------
def projs_block():
    """No projection is constrained to (the seeds place every point); the safe zone's bottom line is projected for
    the record, as every contour template."""
    return {
        "PhaseID": "p02_01_projs",
        "Name": "Projections",
        "Projections": [
            {'SourceSketch': '1_bounding_box', 'SourceID': 'offset_BB_bottom', 'TargetID': 'proj_off_BB_bottom'},
        ],
    }


def _pt(f):
    x, y = f
    return [f'{x:.9f} * {HW}', f'{y:.9f} * {HH}']


def loop_block():
    """The 8-piece loop. Literal (unseeded) points: the app's own outline at goblet_geometry.LITERAL_BOARD as
    fractions of the safe zone -- exact there, close on other aspects; every Send replaces them with the app's solved
    outline (FRAME_SEED_MAP). Each arc's ends are Fixed on the literal path only (UnseededOnly: a lone mitred arc has
    no tangent chain to hold its branch), as Templates 14-17 and 21-22."""
    seq = []
    for name, kind, pts in literal_pieces():
        seq.append({'ID': name, 'Type': 'Arc3Point' if kind == 'arc' else 'Line', 'Points': [_pt(p) for p in pts],
                    'StartID': f'{name}:S', 'EndID': f'{name}:E'})
    for name in GOBLET["pieces"]:
        if GOBLET["kinds"][name] == 'arc':
            seq.append({'Type': 'Fix', 'Targets': [f'{name}:S', f'{name}:E'], 'UnseededOnly': True})
    return {'Name': 'Silhouette', 'PhaseID': 'p02_02_loop', 'BuildSequence': seq}


def welds_block():
    """Each corner welds the two PHYSICAL ends that meet there. No other constraint: the seeds place every point."""
    seq = [{'Type': 'Coincident', 'Targets': [phys_end(c["a"]), phys_start(c["b"])], 'Name': f'{c["id"]}_weld'}
           for c in corners()]
    return {'Name': 'Welds', 'PhaseID': 'p02_03_welds', 'BuildSequence': seq}


def orientation_block():
    """The stems stay vertical (the construction's own rule; the seeds already place them so)."""
    return {'Name': 'Orientation', 'PhaseID': 'p02_04_orientation',
            'BuildSequence': [{'Type': 'Vertical', 'Targets': ['stem_R']}, {'Type': 'Vertical', 'Targets': ['stem_L']}]}


# ---------------------------------------------------------------------------------------------------------------------
# Sketch 3 (frame enclosure)
# ---------------------------------------------------------------------------------------------------------------------
def encl_projs_block():
    return {
        "PhaseID": "p03_01_encl_projs",
        "Name": "Enclosure Projections",
        "Projections": [{'SourceSketch': '2_shape_outline', 'SourceID': p, 'TargetID': 'proj_' + p}
                        for p in GOBLET["pieces"]],
    }


def encl_offset_block():
    outline = ['proj_' + p for p in GOBLET["pieces"]]
    return {
        "PhaseID": "p03_02_encl_offset",
        "Name": "Enclosure Offset",
        "Steps": [{"Type": "Offset", "SourceID": outline, "DistanceExpr": "frame_thickness",
                   "TargetIDs": ['inner_' + o for o in outline]}],
    }


def _far(piece, corner_is_start):
    """A line piece's far end from the corner (its other end), as a proj_ tag."""
    return 'proj_' + (phys_end(piece) if corner_is_start else phys_start(piece))


def _interior_for(cid):
    """A point always on the inner side of this corner's lines: the OPPOSITE base corner (right-side corners read
    F_L = the base's loop end, left-side corners F_R = its loop start)."""
    return 'proj_' + (phys_end('base') if cid.endswith('R') else phys_start('base'))


def _literal_inner_direction(k):
    """ResolveInnerCorners' declared fallback Direction for corner k (only read if the true offset-line
    intersection cannot be computed): the inner corner's offset per unit thickness at the literal board, Y up."""
    hw, hh = LITERAL_BOARD[0] / 2 - LITERAL_BBOX, LITERAL_BOARD[1] / 2 - LITERAL_BBOX
    pcs = goblet_outline(hw, hh)["pieces"]
    (_, _, a), (_, _, b) = pcs[k - 1], pcs[k]
    o = b[0]
    d1 = (a[0][0] - o[0], a[0][1] - o[1])
    d2 = (b[-1][0] - o[0], b[-1][1] - o[1])
    u1 = (d1[0] / math.hypot(*d1), d1[1] / math.hypot(*d1))
    u2 = (d2[0] / math.hypot(*d2), d2[1] / math.hypot(*d2))
    s = (u1[0] + u2[0], u1[1] + u2[1])
    # the bisector points into the material at a convex corner and out of it at a reflex one: orient it toward the
    # corner's interior point (the opposite base corner, _interior_for), as the step itself does
    foot = pcs[4][2][2] if GOBLET["corners"][k][0].endswith('R') else pcs[4][2][0]
    if s[0] * (foot[0] - o[0]) + s[1] * (foot[1] - o[1]) < 0:
        s = (-s[0], -s[1])
    sl = math.hypot(*s)
    sin_half = math.sqrt(max(1e-12, (1 - (u1[0] * u2[0] + u1[1] * u2[1])) / 2))
    # Y down -> Y up, and |offset| = 1 / sin(half the corner angle)
    return (round(s[0] / sl / sin_half, 6), round(-s[1] / sl / sin_half, 6))


def inner_corner_block():
    line_line, line_circle, circle_circle = {}, {}, {}
    kinds = GOBLET["kinds"]
    for k, c in enumerate(corners()):
        a, b, cid = c["a"], c["b"], c["id"]
        inner = 'inner_proj_' + c["owner"]
        outer = 'proj_' + c["owner"]
        ka, kb = kinds[a], kinds[b]
        if ka == 'line' and kb == 'line':
            line_line[cid] = {'OuterID': outer, 'InnerID': inner, 'Direction': _literal_inner_direction(k),
                              'Line1FarID': _far(b, True), 'Line2FarID': _far(a, False), 'InteriorID': _interior_for(cid)}
        elif ka == 'arc' and kb == 'arc':
            circle_circle[cid] = {'Arc1ID': 'proj_' + a, 'Arc2ID': 'proj_' + b, 'OuterID': outer, 'InnerID': inner,
                                  'Concave1': not _swapped(a), 'Concave2': not _swapped(b)}
        else:
            line, arc = (b, a) if kb == 'line' else (a, b)
            at_start = kb == 'line'  # the line starts at this corner
            line_circle[cid] = {
                'LineFarID': _far(line, at_start), 'LineNearID': 'proj_' + (phys_start(line) if at_start else phys_end(line)),
                'ArcID': 'proj_' + arc, 'InnerID': inner, 'Concave': not _swapped(arc), 'InteriorID': _interior_for(cid)}
    return {
        "PhaseID": "p03_03_inner_corner_resolve",
        "Name": "Inner Corner Resolve",
        "BuildSequence": [
            {'Type': 'ResolveInnerCorners', 'Distance': 'frame_thickness', 'Tolerance': 0.05, 'Corners': line_line},
            {'Type': 'ResolveLineCircleCorner', 'FrameThickness': 'frame_thickness', 'Tolerance': 0.2,
             'Corners': line_circle},
            {'Type': 'ResolveCircleCircleCorner', 'FrameThickness': 'frame_thickness', 'Tolerance': 0.2,
             'Corners': circle_circle},
        ],
    }


def miters_block():
    return {
        "PhaseID": "p03_04_encl_miters",
        "Name": "Enclosure Miters",
        "Miters": [{'Source': src, 'Target': tgt, 'IsConstruction': False} for src, tgt in frame_regions()["miters"]],
    }
