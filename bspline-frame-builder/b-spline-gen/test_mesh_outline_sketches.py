"""
2026-12-27 (Fred, approved): b-spline-gen.py's Mesh outline sketches (PaletteHTMLEventHandler._apply_mesh_outline_sketches):
each `stamp.meshOutlines` row -> ONE sketch "Mesh outline · <name>" in the Stamped component, on the artwork plane the brick
outline sketches use (their own import path, _apply_brick_svg_sketch), so Fred can pick its closed profiles as a CAM
machining boundary. No field = nothing touched (every payload before). MUST NEVER RAISE.

Reuses test_bricks_sketch_handler.py's Fusion fakes (sketches, construction planes, the SVG import manager), plus a fake
import that gives the sketch the profiles Fusion makes of its closed paths.
"""
import os
import re
import sys
import types

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from test_bricks_sketch_handler import (  # noqa: E402  (shared Fusion-API fakes + autouse fixtures)
    bsg, _FakeBody, _FakeOcc, _import_group, _face_with_bounding_box, _bricks_component, _handler, _PARAMS,
    _fake_import_manager, _fake_value_input, _fake_board_size,  # noqa: F401  (autouse fixtures, imported to apply here)
)

import pytest  # noqa: E402

DOME = '<svg viewBox="-192 -288 384 576"><path d="M-10 5L20 5L20 40Z" fill="none"/></svg>'
RING = ('<svg viewBox="-192 -288 384 576"><path d="M-50 -50L50 -50L50 50L-50 50Z" fill="none"/>'
        '<path d="M-20 -20L20 -20L20 20L-20 20Z" fill="none"/></svg>')


@pytest.fixture
def fusion_profiles(_fake_import_manager, monkeypatch):
    """The import gives the sketch one profile per closed path region, as Fusion does for these SVGs (an outer loop with a
    loop inside it: 2 profiles, the ring and the island) -- read from the SVG file the add-in really wrote."""
    def import_to_target(options, sketch):
        _fake_import_manager.import_calls.append((options, sketch))
        text = open(options.path, encoding='utf-8').read()
        n = sum(len(re.findall(r'[Zz]', d)) for d in re.findall(r'd="([^"]*)"', text))
        sketch.profiles = types.SimpleNamespace(count=n)
    monkeypatch.setattr(_fake_import_manager, 'importToTarget', import_to_target)
    return _fake_import_manager


def _stamped():
    body = _FakeBody(faces=[_face_with_bounding_box(10, peak=1.5)])
    occ, comp = _bricks_component(body)
    return _import_group([occ]), comp


def _payload(*rows):
    return {'meshOutlines': [{'id': f'stl{i}', 'name': n, 'svg': s} for i, (n, s) in enumerate(rows)]}


class TestMeshOutlineSketches:
    def test_one_sketch_per_mesh_named_with_its_closed_profiles(self, fusion_profiles):
        group, comp = _stamped()
        report = _handler()._apply_mesh_outline_sketches(group, _payload(('Dome', DOME), ('Ring', RING)), _PARAMS)
        assert [s.name for s in comp.sketches] == ['Mesh outline \u00b7 Dome', 'Mesh outline \u00b7 Ring']
        assert [(s.name, s.profiles.count) for s in comp.sketches] == [('Mesh outline \u00b7 Dome', 1), ('Mesh outline \u00b7 Ring', 2)]
        assert report == [{'name': 'Mesh outline \u00b7 Dome', 'loops': 1, 'profiles': 1},
                          {'name': 'Mesh outline \u00b7 Ring', 'loops': 2, 'profiles': 2}]
        assert len(fusion_profiles.import_calls) == 2

    def test_on_the_artwork_plane_above_the_stamped_top(self, fusion_profiles):
        group, comp = _stamped()
        _handler()._apply_mesh_outline_sketches(group, _payload(('Dome', DOME)), _PARAMS)
        sk = list(comp.sketches)[0]
        assert sk.plane is comp.constructionPlanes.added[0]
        target, offset = sk.plane._input.offset_args
        assert target is comp.xYConstructionPlane  # z-up: offset from the Stamped component's own XY plane
        assert offset.realValue == pytest.approx(1.5 + 5.0)  # the brick outlines' plane: the top's peak + 5
        assert sk.plane.name == 'Plane for Mesh outline \u00b7 Dome'

    def test_no_field_no_sketch_and_nothing_touched(self, fusion_profiles):
        group, comp = _stamped()
        _handler()._apply_mesh_outline_sketches(group, _payload(('Dome', DOME)), _PARAMS)
        for payload in ({}, {'meshOutlines': None}, {'brickOutlines': None, 'bricks': None}, None):
            assert _handler()._apply_mesh_outline_sketches(group, payload, _PARAMS) == []
        assert [s.name for s in comp.sketches] == ['Mesh outline \u00b7 Dome']  # the earlier one stays: no instruction
        fresh_group, fresh = _stamped()
        _handler()._apply_mesh_outline_sketches(fresh_group, {}, _PARAMS)
        assert len(fresh.sketches) == 0 and fresh.constructionPlanes.added == []

    def test_a_re_send_replaces_and_drops_a_removed_mesh_only_its_own(self, fusion_profiles):
        group, comp = _stamped()
        other = comp.sketches.add(None); other.name = 'Wall outline'
        h = _handler()
        h._apply_mesh_outline_sketches(group, _payload(('Dome', DOME), ('Ring', RING)), _PARAMS)
        h._apply_mesh_outline_sketches(group, _payload(('Dome', DOME)), _PARAMS)  # Ring removed since
        assert [s.name for s in comp.sketches] == ['Wall outline', 'Mesh outline \u00b7 Dome']
        h._apply_mesh_outline_sketches(group, {'meshOutlines': []}, _PARAMS)  # an empty list: remove them all
        assert [s.name for s in comp.sketches] == ['Wall outline']

    def test_two_meshes_with_one_name_keep_both(self, fusion_profiles):
        group, comp = _stamped()
        _handler()._apply_mesh_outline_sketches(group, _payload(('Dome', DOME), ('Dome', RING)), _PARAMS)
        assert [s.name for s in comp.sketches] == ['Mesh outline \u00b7 Dome', 'Mesh outline \u00b7 Dome (2)']

    def test_fewer_profiles_than_loops_is_logged_detection_only(self, _fake_import_manager, monkeypatch):
        lines = []
        monkeypatch.setattr(bsg, '_log', lambda msg: lines.append(str(msg)))

        def merged(options, sketch):  # Fusion merged the two loops into one region
            _fake_import_manager.import_calls.append((options, sketch))
            sketch.profiles = types.SimpleNamespace(count=1)
        monkeypatch.setattr(_fake_import_manager, 'importToTarget', merged)
        group, comp = _stamped()
        report = _handler()._apply_mesh_outline_sketches(group, _payload(('Ring', RING)), _PARAMS)
        assert report == [{'name': 'Mesh outline \u00b7 Ring', 'loops': 2, 'profiles': 1}]
        assert [s.name for s in comp.sketches] == ['Mesh outline \u00b7 Ring']  # kept: detection only
        assert any('WARNING' in ln and '1 profile(s) for 2 closed loop(s)' in ln for ln in lines)

    def test_an_unreadable_profile_count_is_none(self, _fake_import_manager):
        group, comp = _stamped()  # the stock fake import gives the sketch no profiles attribute
        report = _handler()._apply_mesh_outline_sketches(group, _payload(('Ring', RING)), _PARAMS)
        assert report == [{'name': 'Mesh outline \u00b7 Ring', 'loops': 2, 'profiles': None}]

    def test_no_stamped_component_is_skipped_never_root_or_clean(self, fusion_profiles):
        clean_body = _FakeBody(faces=[_face_with_bounding_box(10)])
        group = _import_group([_FakeOcc('Clean', bodies=[clean_body])])
        assert _handler()._apply_mesh_outline_sketches(group, _payload(('Dome', DOME)), _PARAMS) == []
        assert fusion_profiles.import_calls == []

    def test_a_crash_never_propagates(self, monkeypatch):
        group, comp = _stamped()

        def boom(*a, **kw):
            raise RuntimeError('sketches.add exploded')
        monkeypatch.setattr(comp.sketches, 'add', boom)
        _handler()._apply_mesh_outline_sketches(group, _payload(('Dome', DOME)), _PARAMS)  # must not raise
        _handler()._apply_mesh_outline_sketches(group, {'meshOutlines': [None, 'x', {'name': 3}]}, _PARAMS)


def test_the_send_calls_it_after_the_brick_outlines_outside_the_stamp_toggle():
    src = open(os.path.join(_HERE, 'b-spline-gen.py'), encoding='utf-8').read()
    bricks = src.index("_send_timed('Brick outline sketches'")
    mesh = src.index("_send_timed('Mesh outline sketches', self._apply_mesh_outline_sketches, current_import_group, stamp_data, params, orientation)")
    assert bricks < mesh < src.index('# ── Finalise', bricks)


class TestPixelOutlineSketches:
    """2026-12-28 (Fred): the same mechanism, kind 'pixel' -> "Pixel outline \u00b7 <name>"; Mesh sketches are never touched by it."""

    def test_a_painted_ring_makes_one_sketch_with_two_closed_loops(self, fusion_profiles):
        group, comp = _stamped()
        payload = {'pixelOutlines': [{'id': 'hp1', 'name': 'Ring', 'svg': RING}]}
        report = _handler()._apply_mesh_outline_sketches(group, payload, _PARAMS, 'z-up', 'pixel')
        assert [s.name for s in comp.sketches] == ['Pixel outline \u00b7 Ring']
        assert report == [{'name': 'Pixel outline \u00b7 Ring', 'loops': 2, 'profiles': 2}]

    def test_mesh_and_pixel_sketches_coexist_and_re_sends_replace_only_their_own(self, fusion_profiles):
        group, comp = _stamped()
        h = _handler()
        h._apply_mesh_outline_sketches(group, _payload(('Dome', DOME)), _PARAMS)
        h._apply_mesh_outline_sketches(group, {'pixelOutlines': [{'name': 'Ring', 'svg': RING}]}, _PARAMS, 'z-up', 'pixel')
        h._apply_mesh_outline_sketches(group, {'pixelOutlines': [{'name': 'Ring2', 'svg': RING}]}, _PARAMS, 'z-up', 'pixel')
        assert [s.name for s in comp.sketches] == ['Mesh outline \u00b7 Dome', 'Pixel outline \u00b7 Ring2']

    def test_no_pixel_field_touches_nothing_and_the_send_calls_it(self, fusion_profiles):
        group, comp = _stamped()
        h = _handler()
        h._apply_mesh_outline_sketches(group, {'pixelOutlines': [{'name': 'Ring', 'svg': RING}]}, _PARAMS, 'z-up', 'pixel')
        assert h._apply_mesh_outline_sketches(group, {}, _PARAMS, 'z-up', 'pixel') == []
        assert [s.name for s in comp.sketches] == ['Pixel outline \u00b7 Ring']
        src = open(os.path.join(_HERE, 'b-spline-gen.py'), encoding='utf-8').read()
        assert "_send_timed('Pixel outline sketches', self._apply_mesh_outline_sketches, current_import_group, stamp_data, params, orientation, 'pixel')" in src
