"""
BACK FEATURES (Fred 2026-12-28, "body + back sketch"): a layer carved in the BACK of the board is sent (export-flow.js) with
`side: 'back'` and its own `sketchName` ('Back · Vector 3'), its svg already mirrored into board coordinates. The add-in puts
its sketch on a plane at the body's LOWEST point (_compute_back_plane / back_plane_offset), never on the top's artwork plane
above the peak, and keeps its name as given. Every other layer: exactly as before (side 'top', the artwork plane, the
'Source - ...' name).
"""
import types

from test_svg_layer_import_plan import _bspline_gen as bsg  # noqa: E402  (same adsk stubs + loader)


def _layer(index=1, svg='<svg/>', **extra):
    return {'index': index, 'config': {'profile': 'flat', 'depth': -0.06, 'carve': True}, 'svg': svg, **extra}


def test_plan_reads_the_side_back_only_when_declared():
    plan = bsg._svg_layer_import_plan([
        _layer(1),
        _layer(2, side='back', sketchName='Back · Vector 3'),
        _layer(3, side='sideways'),
    ], design_available=True)
    assert [s['side'] for s in plan] == ['top', 'back', 'top']
    assert plan[1]['sketch_name'] == 'Back · Vector 3'
    assert plan[0]['sketch_name'] == 'L1 - flat (-0.06")'


def test_back_plane_offset_is_the_lowest_face_bound():
    assert bsg.back_plane_offset([0.4, -0.3175, 2.5]) == -0.3175
    assert bsg.back_plane_offset([]) == 0.0
    assert bsg.back_plane_offset(None) == 0.0


class _Recorder:
    """Stands in for the handler: records which plane each step asked for and the name each import got."""
    def __init__(self):
        self.calls = []

    def _compute_artwork_plane(self, target, name, top_face, orientation='z-up'):
        self.calls.append(('top-plane', name))
        return f'top:{name}'

    def _compute_back_plane(self, target, name, body_target, orientation='z-up'):
        self.calls.append(('back-plane', name))
        return f'back:{name}'

    def _import_single_layer_svg(self, target, svg, plane, name, params=None, full_name=None):
        self.calls.append(('import', plane, full_name or f'Source - {name}'))


def test_the_import_loop_puts_a_back_layer_on_the_back_plane_under_its_own_name():
    rec = _Recorder()
    body = types.SimpleNamespace(bRepBodies=types.SimpleNamespace(count=0))
    stamp = {'layers': [_layer(1), _layer(2, side='back', sketchName='Back · Vector 3')]}
    bsg.PaletteHTMLEventHandler._import_all_svg_layers(rec, {'carved': object(), 'root': object()}, body, stamp)
    assert ('back-plane', 'Back · Vector 3') in rec.calls
    assert ('import', 'back:Back · Vector 3', 'Back · Vector 3') in rec.calls
    # the top layer: its artwork plane and the 'Source - ...' name, as before
    assert ('import', 'top:L1 - flat (-0.06")', 'Source - L1 - flat (-0.06")') in rec.calls
    assert not any(c[0] == 'back-plane' and c[1].startswith('L1') for c in rec.calls)
