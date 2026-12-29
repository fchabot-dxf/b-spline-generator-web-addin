"""The Send's Mesh outline rows (fb_engine/mesh_outlines.py; Fred 2026-12-27: each Mesh's outline as a CAM machining boundary).

The web app's `stamp.meshOutlines` = [{id, name, svg}] (main/export-flow.js fusionMeshOutlines). Absent / not a list = no
instruction (every payload before the field); a list = one sketch "Mesh outline · <name>" per row, names made distinct.
"""
import os
import re
import sys

_ROOT = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from fb_engine import mesh_outlines as mo  # noqa: E402

_REPO = os.path.dirname(_ROOT)  # bspline-frame-builder/
_EXPORT_FLOW = os.path.join(_REPO, "b-spline-gen", "html", "main", "export-flow.js")

# a real row's SVG as fusionMeshOutlines writes it (core/stl/footprint.js footprintSvg), before the bake: two loops
_SVG2 = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 6">'
         '<path d="M 1 1 L 2 1 L 2 2 Z" fill="none"/><path d="M 3 3 L 3.5 3 L 3.5 4 Z" fill="none"/></svg>')
_SVG1 = '<svg><path d="M-10 5L20 5L20 40Z"/></svg>'  # bakeSvgForCarving's compact form


def test_the_key_is_the_web_apps_literal():
    js = open(_EXPORT_FLOW, encoding="utf-8").read()
    m = re.search(r"export const MESH_OUTLINES_KEY = '([^']+)'", js)
    assert m and m.group(1) == mo.MESH_OUTLINES_KEY


def test_no_field_is_no_instruction():
    for stamp in (None, {}, {"brickOutlines": None}, {"meshOutlines": None}, {"meshOutlines": "garbage"}, "garbage"):
        assert mo.mesh_outline_rows(stamp) is None


def test_one_sketch_name_per_row_prefixed():
    rows = mo.mesh_outline_rows({"meshOutlines": [{"id": "stl1", "name": "Dome", "svg": _SVG2},
                                                  {"id": "stl2", "name": "Rose", "svg": _SVG1}]})
    assert rows == [("Mesh outline \u00b7 Dome", _SVG2), ("Mesh outline \u00b7 Rose", _SVG1)]


def test_same_names_made_distinct_and_empty_rows_skipped():
    rows = mo.mesh_outline_rows({"meshOutlines": [
        {"name": "Dome", "svg": _SVG1}, {"name": "Dome", "svg": _SVG1}, {"name": "", "svg": _SVG1},
        {"name": "NoSvg", "svg": ""}, {"name": "NoSvg2"}, None, "x"]})
    assert [n for n, _ in rows] == ["Mesh outline \u00b7 Dome", "Mesh outline \u00b7 Dome (2)", "Mesh outline \u00b7 Mesh"]


def test_an_empty_list_is_an_instruction_with_no_rows():
    assert mo.mesh_outline_rows({"meshOutlines": []}) == []


def test_only_its_own_sketches_are_owned():
    assert mo.is_mesh_outline_sketch("Mesh outline \u00b7 Dome")
    for other in ("Bricks", "Wall outline", "Frame outline", "Source - L1", "Mesh outline", None, 3):
        assert not mo.is_mesh_outline_sketch(other)


def test_closed_loop_count_reads_the_paths():
    assert mo.closed_loop_count(_SVG2) == 2
    assert mo.closed_loop_count(_SVG1) == 1
    assert mo.closed_loop_count("<svg><path d='M 0 0 L 1 1'/></svg>") == 0  # an open path: no profile
    assert mo.closed_loop_count("") == 0


def test_pixel_outlines_are_the_same_mechanism_with_their_own_field_and_prefix():
    stamp = {"pixelOutlines": [{"id": "hp1", "name": "Ring", "svg": _SVG2}, {"id": "hp2", "name": "", "svg": _SVG1}]}
    assert mo.outline_rows(stamp, "pixel") == [("Pixel outline \u00b7 Ring", _SVG2), ("Pixel outline \u00b7 Pixel", _SVG1)]
    assert mo.outline_rows(stamp, "mesh") is None  # a Pixel field is no Mesh instruction
    assert mo.outline_rows({"meshOutlines": []}, "pixel") is None
    assert mo.is_outline_sketch("Pixel outline \u00b7 Ring", "pixel") and not mo.is_outline_sketch("Mesh outline \u00b7 Ring", "pixel")
    assert not mo.is_mesh_outline_sketch("Pixel outline \u00b7 Ring")


def test_the_kinds_table_agrees_with_the_web_apps_declared_table():
    js = open(os.path.join(_REPO, "b-spline-gen", "html", "core", "stl", "footprint.js"), encoding="utf-8").read()
    for kind, (key, _prefix, _default) in mo.OUTLINE_KINDS.items():
        assert re.search(r"type: '%s', key: '%s'" % (kind, key), js), kind
    flow = open(_EXPORT_FLOW, encoding="utf-8").read()
    assert re.search(r"export const PIXEL_OUTLINES_KEY = '%s'" % mo.OUTLINE_KINDS["pixel"][0], flow)
