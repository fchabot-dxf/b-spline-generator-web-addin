"""
Data loss on a tagged board (send-keep-cam probe, MEASURED live 2026-12-28, 3/3): a Send as a new component, then a
replace-Send of that board in the same add-in session, deleted the WHOLE BOARD (its timeline emptied) and the Send
failed "An API Object refers to a deleted Object". Cause, measured step by step in a scratch document: _remove_last_import
deletes `current_import_group` (the board's B-Spline Set, a ROOT-CONTEXT PROXY 'board:1+B-Spline Set:1') first; the
children still listed in `last_imported_occurrences` ('board:1+B-Spline Set:1+Clean:1', ...) keep reading isValid True
but RESOLVE TO THE BOARD: their fullPathName and component read the board's ('board:1'), and deleteMe() on one returned
True and deleted the BOARD occurrence. On the legacy root board the same step was harmless.

Fix: every listed occurrence's path is read BEFORE the group is deleted; one inside the group is gone with it -- dropped,
never deleteMe'd. The fake below reproduces the measured Fusion behaviour.
"""
import types

from test_cross_document_import import FakeDesign, two_docs  # noqa: F401  (fixture)
from test_svg_layer_import_plan import _bspline_gen as bsg  # noqa: E402


class Proxy:
    """An occurrence in root context: its fullPathName, a deleteMe that records itself (and, for a child whose group
    is already deleted, deletes the board instead -- measured)."""
    _n = 0

    def __init__(self, path, board=None, group=None):
        Proxy._n += 1
        self.entityToken = f'proxy-{Proxy._n}'
        self._path, self.board, self.group = path, board, group
        self.isValid = True          # measured: stays True even after its group is deleted
        self.deleted = False
        self.component = types.SimpleNamespace(name=path.split('+')[-1].split(':')[0])

    @property
    def fullPathName(self):  # measured: once its group is deleted, a child proxy reads as the board
        return self.board.fullPathName if self.group is not None and self.group.deleted else self._path

    def deleteMe(self):
        if self.group is not None and self.group.deleted:
            self.board.deleted = True   # what Fusion did with the stale proxy
            return True
        self.deleted = True
        return True


def _board_send(des):
    board = des.own(Proxy('Rose:1'))
    group = des.own(Proxy('Rose:1+B-Spline Set:1', board=board))
    kids = [des.own(Proxy(f'Rose:1+B-Spline Set:1+{n}:1', board=board, group=group)) for n in ('Clean', 'Stamped')]
    return board, group, kids


def test_a_replace_after_a_board_send_deletes_the_set_and_never_the_board(two_docs):
    board, group, kids = _board_send(two_docs.des_a)
    bsg.current_import_group, bsg.last_imported_occurrences = group, list(kids)
    bsg._remove_last_import()
    assert group.deleted is True
    assert board.deleted is False, 'the board itself must survive'
    assert not any(k.deleted for k in kids)          # gone with their group: never deleteMe'd
    assert bsg.current_import_group is None and bsg.last_imported_occurrences == []


def test_an_occurrence_outside_the_deleted_group_is_still_deleted(two_docs):
    # append mode can list occurrences that are not inside the group: those still go, as before
    board, group, kids = _board_send(two_docs.des_a)
    other = two_docs.des_a.own(Proxy('Rose:1+B-Spline Set (1):1', board=board))
    bsg.current_import_group, bsg.last_imported_occurrences = group, kids + [other]
    bsg._remove_last_import()
    assert other.deleted is True and board.deleted is False


def test_a_name_that_only_starts_like_the_group_is_not_inside_it(two_docs):
    board, group, _ = _board_send(two_docs.des_a)
    look_alike = two_docs.des_a.own(Proxy('Rose:1+B-Spline Set:10', board=board))
    bsg.current_import_group, bsg.last_imported_occurrences = group, [look_alike]
    bsg._remove_last_import()
    assert look_alike.deleted is True


def test_without_a_group_the_listed_occurrences_are_deleted_as_before(two_docs):
    board, _, kids = _board_send(two_docs.des_a)
    for k in kids:
        k.group = None
    bsg.current_import_group, bsg.last_imported_occurrences = None, list(kids)
    bsg._remove_last_import()
    assert all(k.deleted for k in kids) and board.deleted is False
