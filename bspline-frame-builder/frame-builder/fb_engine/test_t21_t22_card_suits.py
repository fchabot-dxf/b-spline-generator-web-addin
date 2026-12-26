"""
Templates 21 (Spade) and 22 (Diamond) -- the card-suit frames on a fat foot (Fred 2026-12-26, approved silhouettes A2 /
D2): the Fusion builder's side, pure Python, no Fusion.

Contour only, 7 pieces each (three arcs a side over a straight base), every joint a real angle and mitred. Checked
here: the declaration (fb_engine/card_suit_phases.py's one table), the arcs' Fusion :S/:E tags against each arc's own
MEASURED declared turn (a clockwise 3-point arc is tagged swapped -- fusion360-quirks), every weld joining two physical
ends that really coincide, the no-short-grain angles (the spade's top point, every bottom corner) on several boards,
every inner corner resolvable at the default thickness, and the provisional model / extractor.
"""
import math
import os
import sys

import pytest

_HERE = os.path.dirname(os.path.realpath(__file__))
_ROOT = os.path.dirname(_HERE)
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from fb_engine.template_resolver import resolve_template  # noqa: E402
from fb_engine.seed_geometry import apply_seed_geometry  # noqa: E402
from fb_engine.t7_roof_eave import circle_circle_corner, line_circle_corner  # noqa: E402
from fb_engine.frame_shape_fit import FEATURE_EXTRACTORS, provisional_card_suit_model  # noqa: E402
from fb_engine import card_suit_geometry as G  # noqa: E402
from fb_engine.card_suit_phases import CARD_SUITS  # noqa: E402

SUITS = [("template_21", "spade", "Template 21 - Spade"), ("template_22", "diamond", "Template 22 - Diamond")]
PORTRAIT = [(4, 6), (7, 10), (7, 9), (9, 12), (6, 9), (5, 7)]


def _sketch(t, name):
    return next(s for s in t["Sketches"] if s["Name"] == name)


def _steps(sketch):
    return [st for b in sketch["Blocks"] for st in (b.get("BuildSequence") or [])]


def _ev(W, H, bbo=0.25):
    env = {"widthIn": W, "heightIn": H, "boundingboxoffset": bbo}
    return lambda e: eval(e.replace(" in", ""), {"__builtins__": {}}, env)  # noqa: S307 -- test-only, controlled strings


def _pieces(t, W, H, bbo=0.25):
    """{piece id: [declared points]} of the literal loop (Fusion inches, Y up)."""
    ev = _ev(W, H, bbo)
    return {st["ID"]: [(ev(x), ev(y)) for x, y in st["Points"]]
            for st in _steps(_sketch(t, "2_shape_outline")) if st.get("Type") in ("Arc3Point", "Line")}


def _turn(p0, p1, p2):
    return (p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0])


def _physical(pieces, tag):
    """The point Fusion tags `piece:S|E`: a clockwise-declared arc is swapped (measured from its own 3 points)."""
    name, end = tag.split(":")
    pts = pieces[name]
    swapped = len(pts) == 3 and _turn(*pts) < 0
    first, last = pts[0], pts[-1]
    return (last if swapped else first) if end == "S" else (first if swapped else last)


@pytest.mark.parametrize("tid,suit,name", SUITS)
def test_declared_seven_mitred_bars(tid, suit, name):
    t, _ = resolve_template(tid)
    assert t["Name"] == name
    f = t["Frame"]
    pieces = CARD_SUITS[suit]["pieces"]
    assert f["silhouettePreset"] == suit
    assert f["regions"]["outline"] == ["proj_" + p for p in pieces]
    assert len(f["regions"]["miters"]) == 7
    assert [b["name"] for b in f["regions"]["bars"]] == ["frame_right_1", "frame_right_2", "frame_right_3",
                                                        "frame_bottom", "frame_left_3", "frame_left_2", "frame_left_1"]
    assert [b["curves"] for b in f["regions"]["bars"]] == [["proj_" + p] for p in pieces]
    assert f["features"][0]["bodyNames"] == [b["name"] for b in f["regions"]["bars"]]
    assert [(e["id"], e["kind"], e["prim"], e["reverse"]) for e in f["seedMap"]] == [
        (p, "line" if p == "base" else "arc", i, False) for i, p in enumerate(pieces)]
    assert [(h["key"], h["binding"], h["basis"]) for h in f["handles"]] == [("footNeck", "seeded", "hw")]
    assert [p["Name"] for sk in t["Sketches"] for p in sk.get("Parameters", [])] == [
        "widthIn", "heightIn", "boundingboxoffset", "frame_thickness"]  # no new Fusion parameter (Fred's rule)


@pytest.mark.parametrize("tid,suit,_n", SUITS)
@pytest.mark.parametrize("W,H", [(7, 9), (4, 6), (9, 12)])
def test_the_convex_table_matches_each_arcs_measured_turn(tid, suit, _n, W, H):
    """Only the spade's lobes are declared clockwise (convex, Fusion-swapped); every other arc counter-clockwise."""
    t, _ = resolve_template(tid)
    P = _pieces(t, W, H)
    for name, pts in P.items():
        if len(pts) == 3:
            assert (_turn(*pts) < 0) == (name in CARD_SUITS[suit]["convex"]), f"{tid} {W}x{H} {name}"


@pytest.mark.parametrize("tid,suit,_n", SUITS)
@pytest.mark.parametrize("W,H,bbo", [(7, 9, 0.25), (4, 6, 0.25), (9, 12, 0.5)])
def test_every_weld_joins_two_physical_ends_that_coincide(tid, suit, _n, W, H, bbo):
    t, _ = resolve_template(tid)
    P = _pieces(t, W, H, bbo)
    welds = [st for st in _steps(_sketch(t, "2_shape_outline"))
             if st.get("Type") == "Coincident" and all(":" in x and not x.startswith("proj_") for x in st["Targets"])]
    assert len(welds) == 7
    for st in welds:
        a, b = (_physical(P, x) for x in st["Targets"])
        assert math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9, st
    # the base lies on the safe zone's bottom line, the top point on the centre line at its top
    hh = H / 2 - bbo
    assert P["base"][0][1] == pytest.approx(-hh) and P["base"][1][1] == pytest.approx(-hh)
    assert P["upper_R"][0] == pytest.approx((0.0, hh))


@pytest.mark.parametrize("W,H", PORTRAIT)
def test_no_short_grain_angles_on_portrait_boards(W, H):
    """The spade's top point is 56 deg (A2's own was a cusp), its shoulder a 10 deg inside crease, every bottom
    corner 45 deg; the diamond's top point never under 55 deg at the default pinch; every joint a real angle."""
    hw, hh = W / 2 - 0.25, H / 2 - 0.25
    s = G.corner_angles(G.spade_outline(hw, hh)["pieces"])
    assert s["tip"] == pytest.approx(56.0, abs=1e-6)
    assert s["j0"] == pytest.approx(-10.0, abs=1e-3)
    assert s["base"] == pytest.approx(45.0, abs=1e-6)
    d = G.corner_angles(G.diamond_outline(hw, hh)["pieces"])
    assert d["tip"] >= 55.0
    assert d["base"] == pytest.approx(45.0, abs=1e-6)
    assert d["j0"] > 90  # the side point: a convex corner of 70-80 deg
    for a in (s["j0"], s["j1"], d["j0"], d["j1"]):
        assert abs(a) > 3.0  # a real angle: the app draws a mitre there (frameMiters' tangent test is ~2.6 deg)


@pytest.mark.parametrize("tid,suit,_n", SUITS)
def test_the_literal_build_is_the_outline_at_7x9(tid, suit, _n):
    t, _ = resolve_template(tid)
    P = _pieces(t, 7, 9)
    o = (G.spade_outline if suit == "spade" else G.diamond_outline)(3.25, 4.25)
    pts = [o["points"][k] for k in CARD_SUITS[suit]["points"]]
    F = lambda p: (p[0], -p[1])  # noqa: E731 -- region (Y down) -> Fusion (Y up)
    for i, name in enumerate(CARD_SUITS[suit]["pieces"][:3]):
        start, via, end = o["pieces"][i]
        for got, want in zip(P[name], (F(start), F(via), F(end))):
            assert got == pytest.approx(want, abs=1e-8), name
        # and its mirror
        mirror = CARD_SUITS[suit]["pieces"][6 - i]
        for got, want in zip(P[mirror], [(-x, y) for x, y in (F(end), F(via), F(start))]):
            assert got == pytest.approx(want, abs=1e-8), mirror
    assert pts[0] == (0.0, -4.25) and pts[-1] == (3.25, 4.25)


@pytest.mark.parametrize("tid,suit,_n", SUITS)
@pytest.mark.parametrize("W,H,ft", [(7, 9, 0.5), (7, 9, 0.75), (5, 7, 0.75), (7, 10, 0.75), (9, 12, 0.75), (8, 10, 0.75),
                                    (12, 16, 1.0)])
def test_every_inner_corner_resolves_at_the_default_bar(tid, suit, _n, W, H, ft):
    """The p03_03 steps' own math, on the literal geometry: every circle-circle / line-circle corner has its offset
    intersection (no fallback), within a few thicknesses of its outer corner. The spade's NECK is the tight one: a
    reflex corner of a convex lobe (inner edge r - t) and the concave foot (R + t) -- they meet only while
    t <= (d - R + r) / 2, so its default neck (0.6 x hw, A2 drew 0.46) is set to keep a 0.75 in bar buildable."""
    from fb_engine.card_suit_geometry import circle_3pt
    t, _ = resolve_template(tid)
    P = _pieces(t, W, H)
    circles = {n: circle_3pt(*pts) for n, pts in P.items() if len(pts) == 3}
    step = next(b for b in _sketch(t, "3_frame_enclosure")["Blocks"] if b.get("PhaseID") == "p03_03_inner_corner_resolve")
    seen = 0
    for st in step["BuildSequence"]:
        for label, c in st["Corners"].items():
            if st["Type"] == "ResolveCircleCircleCorner":
                (c1, r1), (c2, r2) = circles[c["Arc1ID"][5:]], circles[c["Arc2ID"][5:]]
                outer = _physical(P, c["OuterID"][5:])
                inner = circle_circle_corner(c1, r1, c["Concave1"], c2, r2, c["Concave2"], ft, outer)
            else:
                far, near = _physical(P, c["LineFarID"][5:]), _physical(P, c["LineNearID"][5:])
                cc, rr = circles[c["ArcID"][5:]]
                outer = near
                inner = line_circle_corner(far, near, (0.0, 0.0), ft, cc, rr, concave=c["Concave"])
            d = math.hypot(inner[0] - outer[0], inner[1] - outer[1])
            assert ft * 0.99 < d < 5 * ft, f"{tid} {W}x{H} {label}: inner corner {d:.3f} in from the outer one"
            seen += 1
    assert seen == 7


@pytest.mark.parametrize("tid,suit,_n", SUITS)
def test_seeds_replace_every_piece(tid, suit, _n):
    t, _ = resolve_template(tid)
    seeds = {p: {"points": [[0.1 * i, 0.2], [0.3, 0.4 + i]] if p == "base" else [[0, 1], [0.5, 0.2 + i], [1, 0]]}
             for i, p in enumerate(CARD_SUITS[suit]["pieces"])}
    out = apply_seed_geometry(t, seeds)
    steps = _steps(_sketch(out, "2_shape_outline"))
    assert not [st for st in steps if st.get("UnseededOnly")]  # the literal-only Fix steps drop on a seeded build
    assert len([st for st in steps if st.get("Type") == "Arc3Point"]) == 6


def test_provisional_models_and_the_extractor():
    for tid, suit, _n in SUITS:
        t, _ = resolve_template(tid)
        prov = t["Frame"]["provisionalShape"]
        n = G.SPADE_FOOT_NECK if suit == "spade" else G.DIAMOND_FOOT_NECK
        assert list(prov.values()) == [n]
        assert provisional_card_suit_model(n)["features"] == {"footNeck": {"hw": n, "hh": 0.0}}
        # the extractor on the literal 7x9 build (Fusion's own tag convention) reads the neck back
        P = _pieces(t, 7, 9)
        curves = {name: {"start": _physical(P, f"{name}:S"), "end": _physical(P, f"{name}:E")} for name in P}
        ok, feats = FEATURE_EXTRACTORS[suit](curves, 3.25, 4.25)
        assert ok
        assert feats["footNeck"] == pytest.approx(n * 3.25, abs=1e-6)


def test_landscape_falls_back_to_a_centred_portrait_copy():
    """A safe zone wider than 0.85 x its height gets the portrait shape at 0.85 x hh half width (never the board
    resized); the angles stay the declared ones."""
    hw, hh = 5.75, 3.75
    for fn in (G.spade_outline, G.diamond_outline):
        o = fn(hw, hh)
        assert o["points"]["B"] == pytest.approx((0.85 * hh, hh))
        assert G.corner_angles(o["pieces"])["base"] == pytest.approx(45.0, abs=1e-6)


@pytest.mark.parametrize("W,H", PORTRAIT)
def test_spade_follows_a2_concave_flank_and_lobe(W, H):
    """Advisor 2026-12-26 ("concave flanks sweeping into the 56 deg tip; A2's lobe size"): the shoulder S lies on A2's
    own flank (gen4.py), the upper arc is concave (its centre outside the spade), and the one lobe arc runs through
    A2's widest point W and is at least A2's lobe circle in size (it carries A2's flank bulge too)."""
    hw, hh = W / 2 - 0.25, H / 2 - 0.25
    o = G.spade_outline(hw, hh)
    hwe = G.effective_half_width(hw, hh)
    s = o["points"]["S"]
    t = (s[1] + hh) / (G.SPADE_FLANK_DROP * hh)
    assert s == pytest.approx(G.spade_flank(t, hwe, hh), abs=1e-12)
    (cu, ru) = G.circle_3pt(*o["pieces"][0])
    assert cu[0] > s[0]  # concave: the upper arc's centre is outside, beyond the shoulder
    (cl, rl) = G.circle_3pt(*o["pieces"][1])
    assert o["pieces"][1][1] == pytest.approx((G.SPADE_LOBE_REACH * hwe, G.SPADE_LOBE_Y * hh))
    assert rl >= G.SPADE_LOBE_RADIUS * min(hwe, G.DESIGN_ASPECT * hh) - 1e-9
