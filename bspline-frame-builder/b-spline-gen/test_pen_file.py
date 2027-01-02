"""Saving a pen's G-code where Fred picks (pen_file.py, 2027-01-02). FAIL-BEFORE: pen_file did not exist."""
import os
import sys
from types import SimpleNamespace as NS

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import pen_file  # noqa: E402


def ui_picking(path, answer=0, seen=None):
    def make():
        d = NS(filename=str(path), initialDirectory=None)
        d.showSave = lambda: (seen.append((d.initialFilename, d.initialDirectory)) if seen is not None else None, answer)[1]
        return d
    return NS(createFileDialog=make)


def test_writes_where_picked_and_opens_there_next(tmp_path, monkeypatch):
    monkeypatch.setattr(pen_file, '_last_folder', None)
    seen, to = [], tmp_path / 'renamed.ngc'
    r = pen_file.save_pen_file(ui_picking(to, seen=seen), 'Jean - 1 Blue.ngc', 'G21\nM30\n')
    assert r == {'ok': True, 'path': str(to), 'cancelled': False, 'error': None}
    assert to.read_bytes() == b'G21\nM30\n'
    pen_file.save_pen_file(ui_picking(to, seen=seen), 'Jean - 2 Red.ngc', 'x')
    assert seen == [('Jean - 1 Blue.ngc', None), ('Jean - 2 Red.ngc', str(tmp_path))]


def test_cancel_writes_nothing(tmp_path):
    to = tmp_path / 'a.ngc'
    r = pen_file.save_pen_file(ui_picking(to, answer=1), 'a.ngc', 'x')
    assert (r['ok'], r['cancelled'], to.exists()) == (False, True, False)


def test_a_folder_that_refuses_is_said(tmp_path):
    r = pen_file.save_pen_file(ui_picking(tmp_path / 'gone' / 'a.ngc'), 'a.ngc', 'x')
    assert r['ok'] is False and r['cancelled'] is False and r['error']
