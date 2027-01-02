"""
The CAM setups' stock and work zero for the web app (cam_stock.py; Fred 2027-01-02 "the app should pull that from fusion").
The numbers are the ones MEASURED live that day on a 7 x 9 x 1.1 in panel: zero in mm, the boxes in cm.
FAIL-BEFORE: cam_stock did not exist.
"""
import math
import os
import sys
from types import SimpleNamespace as NS

import pytest

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

import cam_stock as cs  # noqa: E402


class Coll(list):
    count = property(len)

    def item(self, i):
        return self[i]


def matrix(t, axes=cs.IDENTITY):
    return NS(getCell=lambda i, j: t[i] if j == 3 else axes[j][i])


def body(lo, hi, ctx=None):
    p = lambda v: NS(x=v[0] * 2.54, y=v[1] * 2.54, z=v[2] * 2.54)  # noqa: E731
    return NS(boundingBox=NS(minPoint=p(lo), maxPoint=p(hi)), assemblyContext=ctx)


def setup(name, zero_mm, stock_cm, model_cm, axes=cs.IDENTITY, models=None):
    vals = {}
    for kind, (lo, hi) in (('stock', stock_cm), ('surface', model_cm)):
        for k, a in enumerate('XYZ'):
            vals[f'{kind}{a}Low'], vals[f'{kind}{a}High'] = lo[k], hi[k]
    return NS(name=name, workCoordinateSystem=matrix(zero_mm, axes),
              parameters=NS(itemByName=lambda n: NS(value=NS(value=vals[n]))),
              models=Coll(models if models is not None else [body((-3.5, -4.5, 0), (3.5, 4.5, 1.1))]))


FIXED = dict(zero_mm=(-101.6, -127.0, 39.37), stock_cm=((0, 0, -5.08), (20.32, 25.4, 0)),
             model_cm=((1.27, 1.27, -3.937), (19.05, 24.13, -1.143)))
FLIPPED = dict(zero_mm=(101.6, 127.0, -11.43), axes=((1, 0, 0), (0, -1, 0), (0, 0, -1)),
               stock_cm=((-20.32, 0, -5.08), (0, 25.4, 0)), model_cm=((-19.05, 1.27, -3.937), (-1.27, 24.13, -1.143)))


def test_fixed_box_reads_in_inches():
    r = cs.read_setup(setup('Top', **FIXED))
    assert r['zero'] == pytest.approx([-4, -5, 1.55])
    assert r['stock'] == {'lo': pytest.approx([0, 0, -2]), 'hi': pytest.approx([8, 10, 0])}
    assert r['model']['lo'] == pytest.approx([0.5, 0.5, -1.55])
    assert r['checked'] is True


def test_flipped_setup_checks_out_and_keeps_its_axes():
    r = cs.read_setup(setup('Back', **FLIPPED))
    assert r['axes'] == [[1, 0, 0], [0, -1, 0], [0, 0, -1]]
    assert r['checked'] is True


def test_a_wrong_unit_is_caught():
    bad = dict(FIXED, zero_mm=(-10.16, -12.7, 3.937))  # the zero in cm, as if Fusion changed it
    assert cs.read_setup(setup('Top', **bad))['checked'] is False


def test_unreadable_models_are_unknown_not_wrong():
    assert cs.read_setup(setup('Top', **FIXED, models=[]))['checked'] is None


def test_the_zero_is_measured_from_a_moved_and_turned_board():
    c, s = math.cos(math.radians(90)), math.sin(math.radians(90))
    board_axes = ((c, s, 0), (-s, c, 0), (0, 0, 1))
    r = cs.read_setup(setup('Top', **FIXED, models=[]), board=([10, 0, 0], board_axes))
    # world zero (-4, -5, 1.55) is 14 in on the board's +Y and 5 in on its -X
    assert r['zero'] == pytest.approx([-5, 14, 1.55])
    assert r['axes'][0] == pytest.approx([0, -1, 0])


def test_the_setups_own_copy_of_the_board_is_the_reference():
    occ = NS(component=NS(name='Stamped (2)'), transform2=matrix((25.4, 0, 0)))
    s = setup('Top', **FIXED, models=[body((0, 0, 0), (1, 1, 1), occ)])
    design = ([1, 0, 0], cs.IDENTITY)
    rows = cs.read_setups(Coll([s, setup('Frame', **FIXED)]), 'Stamped', design)
    assert [r['carves'] for r in rows] == [True, False]
    assert rows[0]['zero'] == pytest.approx([-14, -5, 1.55])  # from the copy at +10 in
    assert rows[1]['zero'] == pytest.approx([-5, -5, 1.55])   # from the board in the design, at +1 in


def test_a_setup_that_cannot_be_read_does_not_hide_the_others():
    broken, logged = NS(name='Broken'), []
    rows = cs.read_setups(Coll([broken, setup('Top', **FIXED)]), None, None, lambda s: False, logged.append)
    assert [(r['name'], r['mine']) for r in rows] == [('Top', False)]
    assert len(logged) == 1


# ── the handler ──────────────────────────────────────────────────────────────────────────────────────────────────────
from test_pull_sketch_handler import two_boards  # noqa: E402,F401
from test_svg_layer_import_plan import _bspline_gen as bsg  # noqa: E402


def ask(board='bRoseid'):
    return bsg.PaletteHTMLEventHandler()._handle_pull_stock({'board': {'id': board}})


def test_handler_reasons(two_boards, monkeypatch):
    two_boards('bRoseid')
    des = bsg._active_design()

    def no_cam(_):
        raise RuntimeError('3 : failed to find product')
    des.parentDocument = NS(name='Board v3', products=NS(itemByProductType=no_cam))
    monkeypatch.setattr(bsg, '_find_carved_component', lambda d, s: None)
    assert (ask()['ok'], ask()['reason'], ask()['doc']) == (False, 'no_board', 'Board v3')
    monkeypatch.setattr(bsg, '_find_carved_component', lambda d, s: NS(name='Stamped'))
    assert ask()['reason'] == 'no_cam'
    monkeypatch.setattr(bsg, '_active_design', lambda: None)
    assert ask()['reason'] == 'no_design'
