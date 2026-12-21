"""
Get Fusion edits greyed when nothing changed since the last Send (Fred: "is it possible to know if a setting was
indeed changed?"). fusion_fingerprint hashes the board's owned params + the target sketch's curve geometry; a Send
stores it on the board component; 'pull_sketch_available' compares. FAIL-BEFORE: none of it existed.
"""
import os
import sys
import time
import types

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

from test_pull_sketch_handler import two_boards, _sketch, _line, _fitted  # noqa: E402,F401
from test_svg_layer_import_plan import _bspline_gen as bsg  # noqa: E402


class RWAttrs:
    """A board component's attributes with add() as the real Fusion collection (the tag reads of the base fake kept)."""
    def __init__(self, base):
        self.base, self.items = base, {}

    def itemByName(self, group, name):
        if (group, name) in self.items:
            return self.items[(group, name)]
        return self.base.itemByName(group, name)

    def add(self, group, name, value):
        self.items[(group, name)] = types.SimpleNamespace(value=value)


def _arm(d):
    for b in (d.a, d.b):
        b.attributes = RWAttrs(b.attributes)


def ask(bid):
    return bsg.PaletteHTMLEventHandler()._handle_pull_available({'board': {'id': bid}})


def fp(bid='bRoseid'):
    d = bsg._active_design()
    scope, sk = bsg._find_pull_sketch(d, {'board': {'id': bid}})
    return bsg.fusion_fingerprint(d, scope, sk)


def stored(two_boards):
    two_boards('bRoseid')
    d = bsg._active_design()
    _arm(d)
    return d


def test_fingerprint_is_stable_when_nothing_changes(two_boards):
    stored(two_boards)
    assert fp() == fp() and len(fp()) == 16
    assert fp('bRoseid') != fp('bOakid')


def test_fingerprint_changes_on_a_param_edit(two_boards):
    d = stored(two_boards)
    before = fp()
    d._params['bRoseid_frame_thickness'].value += 0.5 * 2.54
    assert fp() != before


def test_fingerprint_changes_on_a_moved_curve_point(two_boards):
    d = stored(two_boards)
    before = fp()
    d.a.sketches[0].sketchCurves.sketchLines[0].endSketchPoint.geometry.x += 0.01 * 2.54
    assert fp() != before


def test_fingerprint_sees_a_moved_spline(two_boards):
    d = stored(two_boards)
    d.a.sketches = [_sketch('Lattice A', d.a, fitted=[_fitted([(0, 0), (1, 1), (2, 0)])])]
    before = fp()
    d.a.sketches = [_sketch('Lattice A', d.a, fitted=[_fitted([(0, 0), (1, 1.2), (2, 0)])])]
    assert fp() != before


def test_a_send_stores_it_on_the_board_component(two_boards):
    d = stored(two_boards)
    got = bsg._store_pull_fingerprint(d, {'board': {'id': 'bRoseid'}})
    assert got == fp()
    assert d.a.attributes.itemByName(*bsg.PULL_FINGERPRINT_ATTR).value == got
    assert d.b.attributes.itemByName(*bsg.PULL_FINGERPRINT_ATTR) is None  # only that board's
    src = open(os.path.join(_HERE, 'b-spline-gen.py'), encoding='utf-8').read()
    assert src.index('_store_pull_fingerprint(des, {') < src.index("importing_done = True\n                _send_stage('fusionFinalize'") \
        or src.replace('\r\n', '\n').index('_store_pull_fingerprint(des, {') < src.replace('\r\n', '\n').index("importing_done = True\n                _send_stage('fusionFinalize'")


def test_no_stored_fingerprint_means_available(two_boards):
    stored(two_boards)
    assert ask('bRoseid')['available'] is True


def test_equal_means_unchanged_and_an_edit_makes_it_available_again(two_boards):
    d = stored(two_boards)
    bsg._store_pull_fingerprint(d, {'board': {'id': 'bRoseid'}})
    res = ask('bRoseid')
    assert (res['available'], res['reason'], res['sketchName']) == (False, 'unchanged', 'Lattice A')
    assert ask('bOakid')['available'] is True  # the other board never Sent
    d._params['bRoseid_frame_thickness'].value += 0.5 * 2.54
    assert ask('bRoseid')['available'] is True


def test_cost_on_a_big_lattice_sketch(two_boards):
    d = stored(two_boards)
    lines = [_line((i * 0.01, 0), (i * 0.01, 1)) for i in range(3000)]
    sp = [_fitted([(0, i * 0.01), (1, 1), (2, 0)]) for i in range(1000)]
    d.a.sketches = [_sketch('Lattice A', d.a, lines=lines, fitted=sp)]
    t = time.perf_counter()
    for _ in range(5):
        fp()
    ms = (time.perf_counter() - t) / 5 * 1000
    print(f'fingerprint of 3000 lines + 1000 splines (fake): {ms:.1f} ms')
    assert ms < 1000


def test_changed_is_true_only_for_a_stored_fingerprint_that_differs(two_boards):
    d = stored(two_boards)
    assert ask('bRoseid')['changed'] is False  # nothing stored: available, but no known change
    bsg._store_pull_fingerprint(d, {'board': {'id': 'bRoseid'}})
    assert ask('bRoseid')['changed'] is False  # stored and equal
    d._params['bRoseid_frame_thickness'].value += 0.5 * 2.54
    res = ask('bRoseid')
    assert (res['available'], res['changed']) == (True, True)  # stored and different
