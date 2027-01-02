"""
cam_stock.py -- the stock and the work zero of the open design's CAM setups, read for the web app (Fred 2027-01-02: "the
app should pull that from fusion, this is where im used to enter and work it"; "Dim and offsets"). Read-only.

The palette's 'pull_stock' {board: {id}} is answered with 'stock_pulled':
  { ok, reason ('no_design' | 'no_board' | 'no_cam' | 'no_setup' | 'error' | None), doc, setups: [row] }
  row = { name, zero: [x, y, z], axes: [X, Y, Z], stock: {lo, hi}, model: {lo, hi}, mine, carves, checked }
in INCHES. `mine` = it machines this project's board; `carves` = its model is the carved body itself (board_copy). `zero` and `axes` (unit vectors) are in the BOARD's model coordinates -- the ones the app's curves are sent in
(core/coords.js transformPoint) -- so a board moved in the design, or in the
setup's own Manufacturing Model, is already taken out: the board component's hidden origin is the reference (board_copy). `stock` / `model` are the boxes
[x, y, z] low / high corners in the SETUP's own axes, measured from its zero. They are what Fusion computed, so every stock
type (fixed box, relative offsets, from a solid, from the previous setup) and any edit made by hand in Fusion reads the same.

UNITS, MEASURED live 2027-01-02 (4 setups: relative and fixed boxes, zero on 'top 1' and 'bottom 3', one flipped; the
document in inches and in mm): workCoordinateSystem's translation is in MILLIMETRES, the stock / surface parameters'
values in CENTIMETRES. `checked` proves it on each setup: the model box put back through the zero and the axes must sit on
the setup's own bodies (None = they could not be read).

Duck-typed: no adsk import, the tests drive it with fakes.
"""
import re

PULL_STOCK = 'pull_stock'      # = core/fusion-stock.js FUSION_STOCK.action (tests/fusion-stock.test.js checks they agree)
STOCK_PULLED = 'stock_pulled'  # = FUSION_STOCK.reply
MM_PER_IN = 25.4
CM_PER_IN = 2.54
CHECK_TOL_IN = 0.25            # a body's bounding box is loose on a B-spline; a wrong unit is off by inches
IDENTITY = ((1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0))


def _dot(a, b):
    return sum(p * q for p, q in zip(a, b))


def _columns(m):
    """A Matrix3D's three axes (its columns)."""
    return [[m.getCell(i, j) for i in range(3)] for j in range(3)]


def frame_of(matrix, units_per_in):
    """(origin in inches, [X, Y, Z]) of a Matrix3D whose translation counts `units_per_in` units to the inch."""
    return [matrix.getCell(i, 3) / units_per_in for i in range(3)], _columns(matrix)


def to_local(origin, axes, point):
    """World `point` in the frame (origin, axes)."""
    d = [p - o for p, o in zip(point, origin)]
    return [_dot(d, a) for a in axes]


def to_world(origin, axes, point):
    return [origin[i] + sum(point[j] * axes[j][i] for j in range(3)) for i in range(3)]


def _base_name(name):
    return re.sub(r' \(\d+\)$', '', name or '').lower()


def board_copy(setup, component_name):
    """(origin in inches, axes) of the board AS THIS SETUP MACHINES IT: the occurrence its model bodies sit in, when that is a
    copy of the carved component (`component_name`, Fusion's ' (N)' ignored). None = the setup machines something else."""
    try:
        ms = setup.models
        for i in range(ms.count):
            occ = getattr(ms.item(i), 'assemblyContext', None)
            if occ is not None and _base_name(occ.component.name) == _base_name(component_name):
                return frame_of(occ.transform2, CM_PER_IN)
    except Exception:
        pass
    return None


def _box(setup, kind):
    def val(axis, end):
        return setup.parameters.itemByName(f'{kind}{axis}{end}').value.value / CM_PER_IN
    return {'lo': [val(a, 'Low') for a in 'XYZ'], 'hi': [val(a, 'High') for a in 'XYZ']}


def _corners(lo, hi):
    return [[(lo, hi)[i & 1][0], (lo, hi)[i >> 1 & 1][1], (lo, hi)[i >> 2 & 1][2]] for i in range(8)]


def _bounds(points):
    return [min(c) for c in zip(*points)], [max(c) for c in zip(*points)]


def model_sits(models, origin, axes, box):
    """True when `box` (setup axes) put back in the world sits on the setup's own `models`, False when it does not, None when
    the models' boxes cannot be read."""
    try:
        pts = []
        for m in models:
            bb = m.boundingBox
            pts += [[c / CM_PER_IN for c in (p.x, p.y, p.z)] for p in (bb.minPoint, bb.maxPoint)]
        if not pts:
            return None
        want = _bounds(pts)
    except Exception:
        return None
    got = _bounds([to_world(origin, axes, c) for c in _corners(box['lo'], box['hi'])])
    return all(abs(a - b) <= CHECK_TOL_IN for k in (0, 1) for a, b in zip(want[k], got[k]))


def _r(values, digits=5):
    return [round(v, digits) + 0.0 for v in values]


def read_setup(setup, board=None, mine=True, carves=False):
    """One setup's row. `board` = (origin in, axes) of the board in the world (None = at the origin). Raises when Fusion
    holds no stock for it."""
    origin, axes = frame_of(setup.workCoordinateSystem, MM_PER_IN)
    stock, model = _box(setup, 'stock'), _box(setup, 'surface')
    try:
        ms = setup.models
        models = [ms.item(i) for i in range(ms.count)]
    except Exception:
        models = []
    b_origin, b_axes = board or ([0.0, 0.0, 0.0], IDENTITY)
    return {
        'name': setup.name,
        'zero': _r(to_local(b_origin, b_axes, origin)),
        'axes': [_r([_dot(a, b) for b in b_axes], 9) for a in axes],
        'stock': {k: _r(v) for k, v in stock.items()},
        'model': {k: _r(v) for k, v in model.items()},
        'mine': bool(mine),
        'carves': bool(carves),
        'checked': model_sits(models, origin, axes, model),
    }


def read_setups(setups, carved_name=None, board=None, is_mine=None, log=None):
    """Every readable setup's row, in Fusion's order, measured from the board copy it machines, else from `board` (the
    one in the design). A setup that cannot be read is logged and left out."""
    rows = []
    for i in range(setups.count):
        s = setups.item(i)
        try:
            copy = board_copy(s, carved_name)
            rows.append(read_setup(s, copy or board, is_mine(s) if is_mine else True, copy is not None))
        except Exception as e:
            if log:
                log(f'[PULL STOCK] setup {i} not read: {e}')
    return rows
