"""
The Send's question (Fred 2026-12-27: "if I want to add to a carving after I've started cutting, I'd like to re-send my
file and be asked whether to replace it"). Before a replace the palette asks 'send_board_check'; the add-in answers
'send_board_state' {exists, scope, owner, name, toolpaths, reason} from the SAME resolution a replace uses (the tagged
board, else the legacy root board). Read-only; the toolpath count is information for the card, never a gate.

Its "Add on top (aligned)" button (Fred, same day: "add it at the same time as the other, to check they are exactly
aligned"): the 'overlay' target builds a NEW tagged board with EXACTLY the transform of the board it is checked against;
the old board is untouched.

Two projects, one file (Fred, same day: "if I send 2 different boards, what happens to the first?"): a replace that
falls back to the legacy root board would wipe ANOTHER project's board. Every Send writes its boardId on its B-Spline
Set (BSPLINE_OWNER_ATTR); the check reports owner 'own' / 'other' / 'unknown'.

FAIL-BEFORE: _handle_send_board_state, send_targets.board_toolpath_count / board_owner and the 'overlay' target did not
exist. Fakes follow the real shapes: a CAM setup's `models` (body proxies whose assemblyContext.fullPathName is their
tree path, or a whole-MM Occurrence with its own fullPathName) and `allOperations` (test_send_clears_cam.py /
CAM-builder/test_cam_keep.py); a board is a root occurrence with `transform2` (a Matrix3D, `copy()`).
"""
import os
import sys
import types

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)
_FB = os.path.join(os.path.dirname(_HERE), 'frame-builder')
if _FB not in sys.path:
    sys.path.insert(0, _FB)

from test_svg_layer_import_plan import _bspline_gen as bsg  # noqa: E402  (same adsk stubs + loader)
from test_send_targets import Comp, Design  # noqa: E402  (the tagged-board fakes Send's own tests use)
import send_targets as st  # noqa: E402

import pytest  # noqa: E402


# ---- CAM fakes ------------------------------------------------------------------------------------------------------
class _Coll:
    def __init__(self, items=()):
        self._items = list(items)

    @property
    def count(self):
        return len(self._items)

    def item(self, i):
        return self._items[i]


class _BodyProxy:
    """A setup model bound to bodies: a BRepBody proxy inside the MM snapshot."""
    objectType = 'adsk::fusion::BRepBody'

    def __init__(self, path):
        self.assemblyContext = types.SimpleNamespace(fullPathName=path)


class _MMOccurrence:
    """A setup bound to the WHOLE Manufacturing Model: the MM's occurrence."""
    objectType = 'adsk::fusion::Occurrence'

    def __init__(self, path):
        self.fullPathName = path


def _setup(models, n_ops):
    return types.SimpleNamespace(models=_Coll(models), allOperations=_Coll([object()] * n_ops))


def _wire_cam(monkeypatch, d, setups):
    cam = types.SimpleNamespace(setups=_Coll(setups))
    d.parentDocument = types.SimpleNamespace(products=types.SimpleNamespace(
        itemByProductType=lambda t: cam if t == 'CAMProductType' else None))
    monkeypatch.setattr(bsg.adsk, 'cam', types.SimpleNamespace(CAM=types.SimpleNamespace(cast=lambda p: p)), raising=False)


def _never_cam(*_a):
    raise RuntimeError('3 : failed to find product')  # live (item 99): a never-CAM document RAISES


@pytest.fixture
def world(monkeypatch):
    """A design holding the legacy root board (a root B-Spline Set built for project bLegacy) and a tagged board
    'Rose' (bRose) with its own Set."""
    monkeypatch.setattr(bsg, '_log', lambda msg: None)
    d = Design()
    d.legacy_set = Comp('B-Spline Set', **{'Bspline.set': '1', 'Bspline.owner': 'bLegacy'})
    d.rootComponent.children.append(d.legacy_set)
    d.a = d.board('Rose', 'bRose')
    d.a.children.append(Comp('B-Spline Set (1)', **{'Bspline.set': '1', 'Bspline.owner': 'bRose'}))
    d.parentDocument = types.SimpleNamespace(products=types.SimpleNamespace(itemByProductType=_never_cam))
    monkeypatch.setattr(bsg, '_active_design', lambda: d)
    return d


def ask(board_id):
    return bsg.PaletteHTMLEventHandler()._handle_send_board_state({'board': {'id': board_id}})


# ---- the reply -------------------------------------------------------------------------------------------------------
def test_the_tagged_board_is_found_by_its_tag(world):
    assert ask('bRose') == {'exists': True, 'scope': 'board', 'owner': 'own', 'name': 'Rose', 'toolpaths': 0,
                            'reason': None}


def test_the_legacy_root_board_of_this_project(world):
    res = ask('bLegacy')  # no tagged board for it: a replace builds into the root board, which this project built
    assert (res['exists'], res['scope'], res['owner'], res['name']) == (True, 'root', 'own', None)


def test_absent_when_neither_the_tag_nor_a_root_set_is_there(world):
    world.rootComponent.children.remove(world.legacy_set)
    res = ask('bLegacy')
    assert (res['exists'], res['scope'], res['owner'], res['toolpaths']) == (False, 'root', None, 0)
    assert ask('bRose')['exists'] is True  # the tagged board still is


def test_no_design(world, monkeypatch):
    monkeypatch.setattr(bsg, '_active_design', lambda: None)
    assert ask('bRose') == {'exists': False, 'scope': None, 'owner': None, 'name': None, 'toolpaths': 0,
                            'reason': 'no_design'}


# ---- two projects, one file --------------------------------------------------------------------------------------------
def test_another_projects_root_board_is_reported_as_other(world):
    res = ask('bProjectB')  # project B's replace would land on project A's (bLegacy's) root board
    assert (res['exists'], res['scope'], res['owner']) == (True, 'root', 'other')
    assert ask('')['owner'] == 'other'  # a project with no board id yet: never this project's


def test_a_root_board_built_before_the_owner_was_written_is_unknown(world):
    world.legacy_set.attributes.tags.pop('Bspline.owner')
    assert ask('bLegacy')['owner'] == 'unknown'
    assert ask('')['owner'] == 'unknown'


def test_board_owner_rule():
    assert st.board_owner(['bA'], 'bA') == 'own'
    assert st.board_owner(['bA', 'bA'], 'bA') == 'own'
    assert st.board_owner(['bA'], 'bB') == 'other'
    assert st.board_owner(['bA', None], 'bA') == 'unknown'  # one Set says nothing: not provably this project's
    assert st.board_owner(['bA', None], 'bB') == 'other'
    assert st.board_owner([None], '') == 'unknown'


def test_every_send_writes_its_owner_on_the_set_it_builds():
    src = open(os.path.join(_HERE, 'b-spline-gen.py'), encoding='utf-8').read()
    i_tag = src.index("current_import_group.component.attributes.add(*BSPLINE_SET_ATTR, '1')")
    i_owner = src.index("current_import_group.component.attributes.add(*BSPLINE_OWNER_ATTR, board['id'])")
    assert 0 < i_owner - i_tag < 300
    assert st.BSPLINE_OWNER_ATTR == ('Bspline', 'owner')


# ---- toolpaths ---------------------------------------------------------------------------------------------------------
def test_toolpaths_count_only_the_setups_machining_this_board(world, monkeypatch):
    world.b = world.board('Oak', 'bOak')
    _wire_cam(monkeypatch, world, [
        _setup([_BodyProxy('B-spline Back MM:1+Doc v3:1+Rose:1+B-Spline Set (1):1+Clean (1):1')], 3),  # Rose's
        _setup([_BodyProxy('B-spline Top MM:1+Doc v3:1+Oak:1+B-Spline Set (2):1+Clean (2):1')], 5),    # Oak's
        _setup([_BodyProxy('B-spline Top MM:1+Doc v3:1+B-Spline Set:1+Clean:1')], 2),                  # legacy root's
        _setup([_MMOccurrence('Fred whole MM:1')], 4),                                                  # whole MM: every board
    ])
    assert ask('bRose')['toolpaths'] == 3 + 4
    assert ask('bOak')['toolpaths'] == 5 + 4
    assert ask('bLegacy')['toolpaths'] == 2 + 4  # the legacy board: models under no tagged board


def test_a_board_without_cam_reads_zero_and_a_cam_failure_never_blocks(world, monkeypatch):
    assert ask('bRose')['toolpaths'] == 0  # the never-CAM document RAISES on itemByProductType
    _wire_cam(monkeypatch, world, [types.SimpleNamespace(models=None, allOperations=None)])
    res = ask('bRose')
    assert (res['exists'], res['toolpaths']) == (True, 0)


class _LostLinkSetup:
    """MEASURED live 2026-12-28: a setup bound straight to a design body whose body a Replace deleted -- reading its
    `models` RAISES ('3 : input is null'); its operations are still there."""
    allOperations = _Coll([object()] * 2)

    @property
    def models(self):
        raise RuntimeError('3 : input is null')


def test_a_setup_with_a_lost_model_link_does_not_zero_the_others(world, monkeypatch):
    # live: the direct-bound setup (lost link) zeroed the whole count; the MM setup's 3 ops vanished from the card
    _wire_cam(monkeypatch, world, [
        _LostLinkSetup(),
        _setup([_BodyProxy('Manufacturing Models:1+claude MM:2+(Unsaved):1+B-Spline Set:1+Clean:1')], 3),
    ])
    assert ask('bLegacy')['toolpaths'] == 3


def test_the_action_replies_send_board_state():
    src = open(os.path.join(_HERE, 'b-spline-gen.py'), encoding='utf-8').read()
    assert 'elif action == SEND_BOARD_CHECK:' in src and 'sendInfoToHTML(SEND_BOARD_STATE' in src
    assert (st.SEND_BOARD_CHECK, st.SEND_BOARD_STATE) == ('send_board_check', 'send_board_state')


# ---- overlay: the new board on top, same transform -------------------------------------------------------------------
class _Matrix:
    """adsk.core.Matrix3D's shape: create() = identity, copy(), translation, asArray()."""

    def __init__(self, cells=None):
        self.cells = list(cells) if cells else [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
        self.translation = None

    @classmethod
    def create(cls):
        return cls()

    def copy(self):
        return _Matrix(self.cells)

    def asArray(self):
        return tuple(self.cells)


class _WritableAttrs:
    def __init__(self):
        self.tags = {}

    def add(self, group, name, value):
        self.tags[f'{group}.{name}'] = value

    def itemByName(self, group, name):
        v = self.tags.get(f'{group}.{name}')
        return types.SimpleNamespace(value=v) if v is not None else None


class _PlacedOcc:
    def __init__(self, comp, m):
        self.component, self.transform2 = comp, m


class _PlacingRoot(Comp):
    """The root, as an overlay meets it: occurrences.addNewComponent(matrix) places a new component; each board's
    root occurrence carries its transform2 (allOccurrencesByComponent)."""

    def __init__(self):
        super().__init__('(Root)')
        self.placed = {}

    @property
    def occurrences(self):
        root = self

        class _Occs(list):
            def addNewComponent(self, m):
                c = Comp('Component1')
                c.attributes = _WritableAttrs()
                root.children.append(c)
                root.placed[id(c)] = _PlacedOcc(c, m)
                return root.placed[id(c)]
        return _Occs()

    def allOccurrencesByComponent(self, comp):
        o = self.placed.get(id(comp))
        return [o] if o is not None else []


@pytest.fixture
def placing(monkeypatch):
    monkeypatch.setattr(bsg, '_log', lambda msg: None)
    monkeypatch.setattr(bsg.adsk.core, 'Matrix3D', _Matrix, raising=False)
    monkeypatch.setattr(bsg.adsk.core, 'Vector3D', types.SimpleNamespace(create=lambda x, y, z: (x, y, z)), raising=False)
    monkeypatch.setattr(bsg, '_content_max_x_in', lambda des: 10.0)
    d = Design()
    d.rootComponent = _PlacingRoot()
    rose = d.board('Rose', 'bRose')
    # Rose sits rotated 90 deg about Z, 30 cm along X, 1.5 cm up (a board Fred moved)
    d.rootComponent.placed[id(rose)] = _PlacedOcc(rose, _Matrix([0, -1, 0, 30, 1, 0, 0, 0, 0, 0, 1, 1.5, 0, 0, 0, 1]))
    d.rose = rose
    return d


def test_overlay_is_declared_and_new_component_is_unchanged():
    assert st.SEND_TARGET_PLAN['overlay'] == {'where': 'new', 'clears_own': False, 'place': 'alignedTo'}
    assert st.SEND_TARGET_PLAN['newComponent'] == {'where': 'new', 'clears_own': False, 'place': 'beside'}
    assert st.send_target_of({'target': 'overlay'}) == 'overlay'
    assert st.align_with_of({'alignWith': 'bRose'}) == 'bRose' and st.align_with_of({}) == ''


def test_overlay_places_the_new_board_with_the_existing_boards_transform(placing):
    s = bsg._resolve_send_scope(placing, 'overlay', {'id': 'bNew', 'name': 'Rose'}, {'widthIn': 7}, 'bRose')
    new_occ = placing.rootComponent.placed[id(s.host)]
    old_occ = placing.rootComponent.placed[id(placing.rose)]
    assert s.is_board and s.host is not placing.rose
    assert s.host.attributes.itemByName('Bspline', 'board').value == 'bNew'  # its own board id
    assert new_occ.transform2.asArray() == old_occ.transform2.asArray()      # same origin, X/Y, Z and orientation
    assert new_occ.transform2 is not old_occ.transform2                       # a copy: the old board is untouched
    assert old_occ.transform2.asArray() == (0, -1, 0, 30, 1, 0, 0, 0, 0, 0, 1, 1.5, 0, 0, 0, 1)


def test_overlay_on_the_legacy_root_board_sits_at_the_origin(placing):
    s = bsg._resolve_send_scope(placing, 'overlay', {'id': 'bNew', 'name': 'Rose'}, {'widthIn': 7}, '')
    assert placing.rootComponent.placed[id(s.host)].transform2.asArray() == _Matrix().asArray()


def test_new_component_still_goes_beside(placing):
    s = bsg._resolve_send_scope(placing, 'newComponent', {'id': 'bNew2', 'name': 'Oak'}, {'widthIn': 7})
    assert placing.rootComponent.placed[id(s.host)].transform2.translation == ((10.0 + st.BOARD_SPACING_IN + 3.5) * 2.54, 0, 0)


def test_the_send_passes_the_payloads_align_with():
    src = open(os.path.join(_HERE, 'b-spline-gen.py'), encoding='utf-8').read()
    assert "scope = _resolve_send_scope(des, target, board, data.get('params', {}), align_with_of(data))" in src
