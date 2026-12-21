"""
Pull availability (Fred 2026-12-20: the From Fusion button greyed when there is nothing to pull). The add-in's
_handle_pull_available answers {available, sketchName, reason} from the SAME board scoping and sketch selection as
_handle_pull_sketch (_find_pull_sketch), reading no curves and no parameters, modifying nothing.
FAIL-BEFORE: _handle_pull_available did not exist (AttributeError).
"""
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

from test_pull_sketch_handler import two_boards, _sketch  # noqa: E402,F401  (same fakes + fixture)
from test_svg_layer_import_plan import _bspline_gen as bsg  # noqa: E402


def ask(board_id):
    return bsg.PaletteHTMLEventHandler()._handle_pull_available({'board': {'id': board_id}})


def test_board_with_a_sketch_is_available_and_names_its_own_sketch(two_boards):
    two_boards('bRoseid')  # builds the design and points _active_design at it
    assert ask('bRoseid') == {'available': True, 'sketchName': 'Lattice A', 'reason': None, 'scope': 'board', 'changed': False}
    assert ask('bOakid')['sketchName'] == 'Lattice B'  # never the other board's


def test_no_design(two_boards, monkeypatch):
    two_boards('bRoseid')
    monkeypatch.setattr(bsg, '_active_design', lambda: None)
    assert ask('bRoseid') == {'available': False, 'sketchName': None, 'reason': 'no_design', 'scope': None, 'changed': False}


def test_board_not_in_the_design_falls_back_to_the_root_like_pull(two_boards):
    two_boards('bRoseid')
    d = bsg._active_design()
    d.rootComponent.sketches = [_sketch('Root drawing', d.rootComponent)]
    res = ask('bGoneid')  # the pull would read the root's sketch, so it is available -- scope says which
    assert (res['available'], res['sketchName'], res['scope']) == (True, 'Root drawing', 'root')


def test_board_not_in_the_open_design_and_nothing_at_root_is_no_sketch(two_boards):
    two_boards('bRoseid')
    d = bsg._active_design()
    for b in (d.a, d.b):
        b.sketches = []
    d.rootComponent.sketches = []
    # a board id the design does not hold, and the legacy board has nothing either
    res = ask('bGoneid')
    assert (res['reason'], res['scope']) == ('no_sketch', 'root')


def test_board_present_without_a_sketch_is_no_sketch(two_boards):
    two_boards('bRoseid')
    bsg._active_design().a.sketches = []
    res = ask('bRoseid')
    assert (res['available'], res['reason']) == (False, 'no_sketch')
    assert ask('bOakid')['available'] is True  # the other board is unaffected


def test_it_reads_no_parameters_and_no_curves(two_boards):
    two_boards('bRoseid')
    d = bsg._active_design()

    class Boom:
        def __getattr__(self, n):
            raise AssertionError('availability must not read ' + n)
    d._params = Boom()  # allParameters would blow up
    for b in (d.a, d.b):
        for sk in b.sketches:
            sk.sketchCurves = Boom()
    assert ask('bRoseid')['available'] is True


def test_the_action_replies_pull_availability():
    src = open(os.path.join(_HERE, 'b-spline-gen.py'), encoding='utf-8').read()
    assert "action == 'pull_sketch_available'" in src and "'pull_availability'" in src
