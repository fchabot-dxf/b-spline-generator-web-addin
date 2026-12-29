"""
Template 23 (Goblet) -- the cup frame (owner 2026-12-27, the cup-frame v3 sheet): the Fusion builder's side, pure
Python, no Fusion.

Eight pieces (rim arc, bowl arcs, straight stems, straight flares, base arc), every joint a corner mitre; its own split
rule (regions.splitRule, declared once in fb_engine/goblet_geometry.py) picks which bends the app sends as joined --
6 pieces for the goblet, 4 for a tulip. Checked here: the declaration, every arc's Fusion :S/:E swap against its own
MEASURED turn, every weld on two coinciding physical ends, the literal build = the construction, the bend turns the
rule reads (goblet / tulip / martini), every inner corner resolvable at the default bar (incl. the InteriorID probe
the narrow-stem flare needs), seeds replacing every piece, the joined bars Fusion builds (6 / 4 bodies) and the
provisional model / extractor.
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
from fb_engine.t11_geometry import line_line_inner_corner  # noqa: E402
from fb_engine.inner_corners import interior_point  # noqa: E402
from fb_engine.joined_miters import apply_joined_miters  # noqa: E402
from fb_engine.declared_profiles import classify  # noqa: E402
from fb_engine.frame_shape_fit import FEATURE_EXTRACTORS, provisional_goblet_model  # noqa: E402
from fb_engine import goblet_geometry as G  # noqa: E402
from fb_engine.goblet_phases import GOBLET, SPLIT_RULE  # noqa: E402

TID = "template_23"
PIECES = ["rim", "bowl_R", "stem_R", "flare_R", "base", "flare_L", "stem_L", "bowl_L"]
BARS = ["frame_top", "frame_right_1", "frame_right_2", "frame_right_3", "frame_bottom", "frame_left_3",
        "frame_left_2", "frame_left_1"]
TULIP = dict(rim_width=0.8, stem_top=0.174, stem_width=0.353, bowl_bulge=0.073)
MARTINI = dict(rim_width=0.95, stem_top=-0.617, stem_width=0.282, bowl_bulge=0.03)


def _tpl():
    t, _ = resolve_template(TID)
    return t


def _sketch(t, name):
    return next(s for s in t["Sketches"] if s["Name"] == name)


def _steps(sketch):
    return [st for b in sketch["Blocks"] for st in (b.get("BuildSequence") or [])]


def _ev(W, H, bbo=0.25):
    env = {"widthIn": W, "heightIn": H, "boundingboxoffset": bbo}
    return lambda e: eval(e.replace(" in", ""), {"__builtins__": {}}, env)  # noqa: S307 -- test-only, controlled strings


def _pieces(t, W, H, bbo=0.25):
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


def test_declared_eight_mitred_bars_and_the_split_rule():
    t = _tpl()
    f = t["Frame"]
    assert t["Name"] == "Template 23 - Goblet"
    assert f["silhouettePreset"] == "goblet"
    assert GOBLET["pieces"] == PIECES
    assert f["regions"]["outline"] == ["proj_" + p for p in PIECES]
    assert len(f["regions"]["miters"]) == 8
    assert [b["name"] for b in f["regions"]["bars"]] == BARS
    assert [b["curves"] for b in f["regions"]["bars"]] == [["proj_" + p] for p in PIECES]
    assert f["features"][0]["bodyNames"] == BARS
    assert [(e["id"], e["kind"], e["prim"]) for e in f["seedMap"]] == [
        (p, "line" if p.startswith(("stem", "flare")) else "arc", i) for i, p in enumerate(PIECES)]
    assert [(h["key"], h["binding"], h["basis"]) for h in f["handles"]] == [
        ("cupRimWidth", "seeded", "hw"), ("cupStemTop", "seeded", "hh"), ("cupStemWidth", "seeded", "hw"),
        ("cupBowlBulge", "seeded", "hw")]
    assert [p["Name"] for sk in t["Sketches"] for p in sk.get("Parameters", [])] == [
        "widthIn", "heightIn", "boundingboxoffset", "frame_thickness"]  # no new Fusion parameter
    # the rule: declared once (goblet_geometry), carried in regions; 8 joinable joints, each with its mirror
    assert f["regions"]["splitRule"] == SPLIT_RULE == {"turnDeg": 50.0, "stockWidthsIn": [3.0, 4.0]}
    assert SPLIT_RULE["turnDeg"] == G.SPLIT_TURN_DEG and tuple(SPLIT_RULE["stockWidthsIn"]) == G.STOCK_WIDTHS_IN
    joinable = f["regions"]["joinable"]
    assert [j["id"] for j in joinable] == ["rimBowlL", "rimBowlR", "bowlStemR", "stemFlareR", "flareBaseR",
                                           "flareBaseL", "stemFlareL", "bowlStemL"]
    by_id = {j["id"]: j for j in joinable}
    for j in joinable:
        assert by_id[j["mirror"]]["mirror"] == j["id"]
    # every joint's miterSource is one of the declared miters
    sources = {src for src, _ in f["regions"]["miters"]}
    assert {j["miterSource"] for j in joinable} <= sources


def test_no_other_template_carries_the_split_rule():
    sketches = os.path.join(_ROOT, "sketches")
    ids = sorted(d for d in os.listdir(sketches) if d.startswith("template_") and os.path.isdir(os.path.join(sketches, d)))
    assert TID in ids and len(ids) > 20
    for tid in ids:
        if tid == TID:
            continue
        t, _ = resolve_template(tid)
        assert "splitRule" not in t.get("Frame", {}).get("regions", {}), tid


@pytest.mark.parametrize("W,H", [(9, 12), (7, 9), (4, 6), (12, 16)])
def test_the_swapped_table_matches_each_arcs_measured_turn(W, H):
    """Every goblet arc is convex: declared clockwise in Fusion (Y up), so built start/end swapped."""
    t = _tpl()
    P = _pieces(t, W, H)
    swapped = {s[5:] for s in t["Frame"]["regions"]["swapped"]}
    assert swapped == set(GOBLET["swapped"]) == {"rim", "bowl_R", "base", "bowl_L"}
    for name, pts in P.items():
        if len(pts) == 3:
            assert (_turn(*pts) < 0) == (name in swapped), f"{W}x{H} {name}"


@pytest.mark.parametrize("W,H,bbo", [(9, 12, 0.25), (7, 9, 0.25), (12, 16, 0.5)])
def test_every_weld_joins_two_physical_ends_that_coincide(W, H, bbo):
    t = _tpl()
    P = _pieces(t, W, H, bbo)
    welds = [st for st in _steps(_sketch(t, "2_shape_outline"))
             if st.get("Type") == "Coincident" and all(":" in x and not x.startswith("proj_") for x in st["Targets"])]
    assert len(welds) == 8
    for st in welds:
        a, b = (_physical(P, x) for x in st["Targets"])
        assert math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9, st
    hh = H / 2 - bbo
    assert max(y for _, y in P["rim"]) == pytest.approx(hh)
    assert min(y for _, y in P["base"]) == pytest.approx(-hh)
    assert P["stem_R"][0][0] == pytest.approx(P["stem_R"][1][0])  # the stems vertical


def test_the_literal_build_is_the_outline_at_9x12():
    t = _tpl()
    P = _pieces(t, 9, 12)
    o = G.goblet_outline(4.25, 5.75)
    for name, _kind, pts in o["pieces"]:
        want = [(x, -y) for x, y in pts]  # region (Y down) -> Fusion (Y up)
        for got, w in zip(P[name], want):
            assert got == pytest.approx(w, abs=1e-8), name


def test_bend_turns_the_rule_reads():
    """Corner k = the start of piece k. Goblet 9x12: only the stem -> flare bends (30 deg) are under 50, so the app
    joins them (6 pieces); a tulip's bowl -> stem bend is under 50 too (4 pieces); a martini's is over (6)."""
    hw, hh = 4.25, 5.75
    g = G.bend_turns(G.goblet_outline(hw, hh))
    assert g == pytest.approx([68.3, 68.3, 51.8, 29.6, 96.8, 96.8, 29.6, 51.8], abs=0.1)
    assert [k for k, a in enumerate(g) if a <= G.SPLIT_TURN_DEG] == [3, 6]
    tu = G.bend_turns(G.goblet_outline(hw, hh, **TULIP))
    assert tu[2] < G.SPLIT_TURN_DEG and tu[7] < G.SPLIT_TURN_DEG
    assert [k for k, a in enumerate(tu) if a <= G.SPLIT_TURN_DEG] == [2, 3, 6, 7]
    ma = G.bend_turns(G.goblet_outline(hw, hh, **MARTINI))
    assert ma[2] > G.SPLIT_TURN_DEG
    assert [k for k, a in enumerate(ma) if a <= G.SPLIT_TURN_DEG] == [3, 6]
    for k in range(8):  # symmetric
        assert g[k] == pytest.approx(g[(9 - k) % 8], abs=1e-9)


@pytest.mark.parametrize("W,H,ft,shape", [(9, 12, 0.75, {}), (9, 12, 0.5, {}), (7, 9, 0.75, {}), (12, 16, 1.0, {}),
                                          (9, 12, 0.75, TULIP), (9, 12, 0.75, MARTINI), (7, 10, 0.75, MARTINI)])
def test_every_inner_corner_resolves_at_the_default_bar(W, H, ft, shape):
    """The p03_03 steps' own math on the declared steps (line-line with its InteriorID, line-circle with its
    InteriorID, circle-circle): every corner has its offset intersection, a sane distance from its outer corner,
    INSIDE the outline. The pieces come from the construction (a seeded Send replaces the literal; same tags)."""
    t = _tpl()
    hw, hh = W / 2 - 0.25, H / 2 - 0.25
    o = G.goblet_outline(hw, hh, **shape)
    P = {name: [(x, -y) for x, y in pts] for name, _k, pts in o["pieces"]}
    circles = {n: G.circle_3pt(*pts) for n, pts in P.items() if len(pts) == 3}
    tags = lambda tag: _physical(P, tag[5:])  # noqa: E731 -- 'proj_x:S' -> its point

    class _E:  # a stand-in sketch point (the live step reads entity.geometry.x / .y)
        def __init__(self, p):
            self.geometry = type("g", (), {"x": p[0], "y": p[1]})()

    step = next(b for b in _sketch(t, "3_frame_enclosure")["Blocks"] if b.get("PhaseID") == "p03_03_inner_corner_resolve")
    seen = 0
    for st in step["BuildSequence"]:
        for label, c in st["Corners"].items():
            emap = {c["InteriorID"]: _E(tags(c["InteriorID"]))} if "InteriorID" in c else {}
            if st["Type"] == "ResolveInnerCorners":
                outer = tags(c["OuterID"])
                f1, f2 = tags(c["Line1FarID"]), tags(c["Line2FarID"])
                u = lambda q: ((q[0] - outer[0]) / math.hypot(q[0] - outer[0], q[1] - outer[1]),  # noqa: E731
                               (q[1] - outer[1]) / math.hypot(q[0] - outer[0], q[1] - outer[1]))
                _, _, inner = line_line_inner_corner(outer, u(f1), u(f2), ft, interior_point(emap, c))
            elif st["Type"] == "ResolveLineCircleCorner":
                far, near = tags(c["LineFarID"]), tags(c["LineNearID"])
                cc, rr = circles[c["ArcID"][5:]]
                outer = near
                inner = line_circle_corner(far, near, interior_point(emap, c), ft, cc, rr, concave=c["Concave"])
            else:
                (c1, r1), (c2, r2) = circles[c["Arc1ID"][5:]], circles[c["Arc2ID"][5:]]
                outer = tags(c["OuterID"])
                inner = circle_circle_corner(c1, r1, c["Concave1"], c2, r2, c["Concave2"], ft, outer)
            d = math.hypot(inner[0] - outer[0], inner[1] - outer[1])
            assert ft * 0.99 < d < 5 * ft, f"{W}x{H} {label}: inner corner {d:.3f} in from the outer one"
            assert _inside(inner, o), f"{W}x{H} {label}: inner corner outside the outline"
            seen += 1
    assert seen == 8


def _inside(p, outline, n=24):
    """Point-in-polygon on the outline sampled (arcs n points), Fusion frame (Y up)."""
    poly = []
    for _name, kind, pts in outline["pieces"]:
        pts = [(x, -y) for x, y in pts]
        if kind == "line":
            poly.append(pts[0])
            continue
        (cx, cy), r = G.circle_3pt(*pts)
        a0 = math.atan2(pts[0][1] - cy, pts[0][0] - cx)
        a1 = math.atan2(pts[2][1] - cy, pts[2][0] - cx)
        am = math.atan2(pts[1][1] - cy, pts[1][0] - cx)
        sweep = (a1 - a0) % (2 * math.pi)
        if (am - a0) % (2 * math.pi) > sweep:
            sweep -= 2 * math.pi
        poly += [(cx + r * math.cos(a0 + sweep * i / n), cy + r * math.sin(a0 + sweep * i / n)) for i in range(n)]
    x, y = p
    inside = False
    for i in range(len(poly)):
        (x1, y1), (x2, y2) = poly[i], poly[i - 1]
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            inside = not inside
    return inside


def test_the_narrow_stem_flare_needs_its_interior_point():
    """The board centre is on the WRONG side of a flare line whose stem is narrow (the martini): offsetting toward it
    puts the stem -> flare inner corner outside the frame; the declared InteriorID (the opposite base corner) never
    does. interior_point falls back to the centre for every corner that declares none (all other templates)."""
    hw, hh = 4.25, 5.75
    o = G.goblet_outline(hw, hh, **MARTINI)
    P = {name: [(x, -y) for x, y in pts] for name, _k, pts in o["pieces"]}
    outer = P["flare_R"][0]
    u = lambda q: ((q[0] - outer[0]) / math.hypot(q[0] - outer[0], q[1] - outer[1]),  # noqa: E731
                   (q[1] - outer[1]) / math.hypot(q[0] - outer[0], q[1] - outer[1]))
    d1, d2 = u(P["flare_R"][1]), u(P["stem_R"][0])
    foot_l = P["base"][2]
    _, _, good = line_line_inner_corner(outer, d1, d2, 0.75, foot_l)
    _, _, bad = line_line_inner_corner(outer, d1, d2, 0.75, (0.0, 0.0))
    side = lambda d, q: d[0] * (q[1] - outer[1]) - d[1] * (q[0] - outer[0])  # noqa: E731 -- + left of the line
    # the centre lies OUTSIDE the flare line (the material side is the foot's), so offsetting toward it puts the
    # corner 0.75 in off the frame, on the wrong side of the flare; the opposite foot gives the true inner corner
    assert side(d1, (0.0, 0.0)) * side(d1, foot_l) < 0
    assert side(d1, bad) * side(d1, foot_l) < 0
    assert side(d1, good) * side(d1, foot_l) > 0 and side(d2, good) * side(d2, foot_l) > 0
    assert abs(side(d1, good)) == pytest.approx(0.75) and abs(side(d2, good)) == pytest.approx(0.75)
    assert _inside(good, o)
    assert interior_point({}, {}) == (0.0, 0.0)
    assert interior_point({}, {"InteriorID": "proj_x:S"}) == (0.0, 0.0)  # a missing id falls back

    class _E:
        geometry = type("g", (), {"x": 1.5, "y": -2.0})()
    assert interior_point({"proj_x:S": _E()}, {"InteriorID": "proj_x:S"}) == (1.5, -2.0)


def test_seeds_replace_every_piece():
    t = _tpl()
    seeds = {p: {"points": [[0.1 * i, 0.2], [0.3, 0.4 + i]] if p.startswith(("stem", "flare"))
                 else [[0, 1], [0.5, 0.2 + i], [1, 0]]} for i, p in enumerate(PIECES)}
    out = apply_seed_geometry(t, seeds)
    steps = _steps(_sketch(out, "2_shape_outline"))
    assert not [st for st in steps if st.get("UnseededOnly")]
    assert len([st for st in steps if st.get("Type") == "Arc3Point"]) == 4
    assert len([st for st in steps if st.get("Type") == "Line"]) == 4


def _miter_construction(t):
    return {m["Source"]: m["IsConstruction"] for sk in t["Sketches"] for b in sk.get("Blocks", []) for m in (b.get("Miters") or [])}


def test_joined_goblet_builds_six_bodies():
    """The app's default for the goblet (the rule): stem -> flare joined a side -> 6 bars, 2 miters construction."""
    t = _tpl()
    out = apply_joined_miters(t, ["stemFlareR", "stemFlareL"])
    bars = out["Frame"]["regions"]["bars"]
    assert [b["name"] for b in bars] == ["frame_top", "frame_right_1", "frame_right_2", "frame_bottom", "frame_left_3",
                                        "frame_left_1"]
    assert out["Frame"]["features"][0]["bodyNames"] == [b["name"] for b in bars]
    assert sorted(b["curves"] for b in bars if len(b["curves"]) > 1) == [["proj_flare_L", "proj_stem_L"],
                                                                         ["proj_stem_R", "proj_flare_R"]]
    mc = _miter_construction(out)
    joinable = {j["id"]: j for j in t["Frame"]["regions"]["joinable"]}
    assert [s for s, c in mc.items() if c] == [joinable["stemFlareR"]["miterSource"], joinable["stemFlareL"]["miterSource"]]
    assert sum(mc.values()) == 2
    assert not any(_miter_construction(t).values())  # the declared template untouched


@pytest.mark.parametrize("order", [["bowlStemR", "stemFlareR", "stemFlareL", "bowlStemL"],
                                   ["bowlStemL", "stemFlareL", "stemFlareR", "bowlStemR"]])
def test_joined_tulip_chain_builds_four_bodies_in_any_order(order):
    """A tulip (the rule joins bowl -> stem -> flare a side): each CHAIN becomes one bar named after its first, the
    same whatever order the ids arrive in; classify resolves the whole chain to that one body."""
    t = _tpl()
    out = apply_joined_miters(t, order)
    bars = out["Frame"]["regions"]["bars"]
    assert [b["name"] for b in bars] == ["frame_top", "frame_right_1", "frame_bottom", "frame_left_3"]
    assert out["Frame"]["features"][0]["bodyNames"] == ["frame_top", "frame_right_1", "frame_bottom", "frame_left_3"]
    assert sum(_miter_construction(out).values()) == 4
    _feat, body = classify({"proj_bowl_R", "proj_stem_R", "proj_flare_R"}, out["Frame"])
    assert body == "frame_right_1"
    _feat, body = classify({"proj_flare_L", "proj_stem_L", "proj_bowl_L"}, out["Frame"])
    assert body == "frame_left_3"


def test_provisional_model_and_the_extractor():
    t = _tpl()
    prov = t["Frame"]["provisionalShape"]
    assert prov == {"cupRimWidthOfHw": G.CUP_RIM_WIDTH, "cupStemTopOfHh": G.CUP_STEM_TOP,
                    "cupStemWidthOfHw": G.CUP_STEM_WIDTH, "cupBowlBulgeOfHw": G.CUP_BOWL_BULGE}
    assert provisional_goblet_model(0.95, 0.07, 0.41, 0.19)["features"]["cupStemTop"] == {"hw": 0.0, "hh": 0.07}
    # the extractor on the literal 9x12 build (Fusion's own tag convention) reads the handles back
    P = _pieces(t, 9, 12)
    curves = {name: {"start": _physical(P, f"{name}:S"), "end": _physical(P, f"{name}:E"),
                     **({"center": G.circle_3pt(*P[name])[0], "radius": G.circle_3pt(*P[name])[1]} if len(P[name]) == 3 else {})}
              for name in P}
    ok, feats = FEATURE_EXTRACTORS["goblet"](curves, 4.25, 5.75)
    assert ok
    assert feats["cupRimWidth"] == pytest.approx(G.CUP_RIM_WIDTH * 4.25, abs=1e-6)
    assert feats["cupStemWidth"] == pytest.approx(G.CUP_STEM_WIDTH * 4.25, abs=1e-6)
    assert feats["cupStemTop"] == pytest.approx(G.CUP_STEM_TOP * 5.75, abs=1e-6)
    assert feats["cupBowlBulge"] == pytest.approx(G.CUP_BOWL_BULGE * 4.25, abs=1e-6)


def test_landscape_falls_back_to_a_centred_portrait_copy():
    """A safe zone wider than 0.85 x its height draws the portrait goblet at 0.85 x hh (never the board resized)."""
    o = G.goblet_outline(5.75, 3.75)
    hwe = 0.85 * 3.75
    assert o["points"]["RIM"][0] == pytest.approx(G.CUP_RIM_WIDTH * hwe)
    assert o["points"]["F"][0] == pytest.approx(G.FOOT_X * hwe)
