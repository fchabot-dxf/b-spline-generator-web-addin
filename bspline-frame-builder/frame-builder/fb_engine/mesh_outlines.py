"""
mesh_outlines.py -- the Send's Mesh outline rows (Fred 2026-12-27, approved: "send each Mesh's outline to Fusion so CAM can
run a fine finishing pass on just that area").

The web app's Send carries, in `stamp`, the optional field MESH_OUTLINES_KEY = [{id, name, svg}] (main/export-flow.js
fusionMeshOutlines, the same literal): one row per visible Mesh whose footprint lands on the board, its SVG the closed
outline loops baked into the carve frame (bakeSvgForCarving), exactly like the brick outline sketches' rows. The add-in
(b-spline-gen.py _apply_mesh_outline_sketches) imports each row as ONE sketch named MESH_OUTLINE_SKETCH_PREFIX + <name> in
the Stamped component, through the brick outline sketches' own import (_apply_brick_svg_sketch: the artwork plane above
the Stamped top), so Fred can pick its closed profiles as a CAM machining boundary. No CAM operation is made.

  field absent / not a list  -> None: NO instruction (an append, a board without a Mesh, an app older than this field):
                                the add-in does exactly what it did before
  a list                     -> the rows to import; every older "Mesh outline · ..." sketch in the Stamped component is
                                replaced (a Mesh removed or renamed since the last Send leaves no stale sketch)

Pure: no adsk import, so the fake-free tests drive it directly.
"""
import re

MESH_OUTLINES_KEY = "meshOutlines"           # = main/export-flow.js MESH_OUTLINES_KEY (test_mesh_outlines checks they agree)
MESH_OUTLINE_SKETCH_PREFIX = "Mesh outline \u00b7 "  # "Mesh outline · <name>"
MESH_OUTLINE_DEFAULT_NAME = "Mesh"           # a row with no name (core/stl/layer.js createStlLayer's own fallback)

# 2026-12-28 (Fred: "add outline of pixels as sketches to a send"): THE declared table of outline layer types, one row each:
# type -> (stamp field, sketch-name prefix, default name). = core/stl/footprint.js OUTLINE_SOURCES (test_mesh_outlines checks
# the keys agree). The Mesh row is the constants above, byte for byte.
OUTLINE_KINDS = {
    "mesh": (MESH_OUTLINES_KEY, MESH_OUTLINE_SKETCH_PREFIX, MESH_OUTLINE_DEFAULT_NAME),
    "pixel": ("pixelOutlines", "Pixel outline \u00b7 ", "Pixel"),
}

_PATH_D = re.compile(r"""\bd\s*=\s*(["'])(.*?)\1""", re.S)


def outline_rows(stamp_data, kind="mesh"):
    """The payload's Mesh outline rows as [(sketch_name, svg)], or None when the payload gives no instruction (field absent
    or not a list). A row without an SVG is skipped. Two Meshes with the same name get distinct sketch names ("Dome",
    "Dome (2)"), so one never replaces the other."""
    key, prefix, default = OUTLINE_KINDS[kind]
    rows = (stamp_data or {}).get(key) if isinstance(stamp_data, dict) else None
    if not isinstance(rows, list):
        return None
    out, seen = [], set()
    for row in rows:
        if not isinstance(row, dict):
            continue
        svg = row.get("svg")
        if not isinstance(svg, str) or not svg.strip():
            continue
        base = str(row.get("name") or "").strip() or default
        name, n = prefix + base, 2
        while name in seen:
            name = f"{prefix}{base} ({n})"
            n += 1
        seen.add(name)
        out.append((name, svg))
    return out


def mesh_outline_rows(stamp_data):
    """The Mesh rows (outline_rows, kind 'mesh')."""
    return outline_rows(stamp_data, "mesh")


def is_outline_sketch(name, kind="mesh"):
    """A sketch this field owns (only these are ever replaced or removed by it)."""
    return isinstance(name, str) and name.startswith(OUTLINE_KINDS[kind][1])


def is_mesh_outline_sketch(name):
    return is_outline_sketch(name, "mesh")


def closed_loop_count(svg):
    """How many closed loops the row's SVG draws: one per closing command (Z / z) of its paths -- the closed profiles the
    import should give (the add-in logs it beside the sketch's real profile count; detection only)."""
    return sum(len(re.findall(r"[Zz]", m.group(2))) for m in _PATH_D.finditer(svg or ""))
