"""
Fred 2026-11-30, in Fusion's palette: "can't copy logs". The palette's web view refuses navigator.clipboard and drops
a page download, and the error a Send names is in the ADD-IN's log, which the palette cannot read. Copy log in the
palette now asks the add-in ('copy_log'): the end of b_spline_gen_log.txt + the palette's JSON go on the Windows
clipboard and into bspline-log-copy.txt next to the log; the palette hears 'log_copied' {copied, path, kb}.

The clipboard itself is stubbed (a test run must not overwrite the user's clipboard); the file is real.
"""
import json
import os
import sys

_HERE = os.path.dirname(os.path.realpath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from test_import_failed_no_modal import bsg, _SpyPalette  # noqa: E402  (same fake adsk + loader)
import log_copy  # noqa: E402
import types  # noqa: E402


def _palette_app(palette):
    return types.SimpleNamespace(userInterface=types.SimpleNamespace(palettes=types.SimpleNamespace(itemById=lambda _id: palette)))


def test_copy_log_puts_the_addin_log_end_and_the_palette_log_on_the_clipboard_and_saves_it(monkeypatch, tmp_path):
    log = tmp_path / 'b_spline_gen_log.txt'
    old = ''.join(f'[2026-11-30 10:00:00] old line {i}\n' for i in range(5000))  # far more than the declared tail
    err = ('[2026-11-30 10:05:00] _handle_generate EXCEPTION:\n'
           'RuntimeError: 3 : this is not a parametric design\n')
    log.write_text(old + err, encoding='utf-8')
    monkeypatch.setattr(bsg, 'LOG_FILE', str(log))
    copied = []
    monkeypatch.setattr(log_copy, 'copy_to_windows_clipboard', lambda text: copied.append(text) or True)
    palette = _SpyPalette()
    monkeypatch.setattr(bsg, 'app', _palette_app(palette))

    bsg._handle_copy_log(json.dumps({'report': '{"app":"b-spline frame builder","log":[]}'}))

    [text] = copied
    assert 'RuntimeError: 3 : this is not a parametric design' in text  # the error the Send named
    assert '"app":"b-spline frame builder"' in text                    # the palette's own log came along
    assert 'old line 0\n' not in text                                   # only the END of a long log
    assert len(text.encode('utf-8')) < bsg.ADDIN_LOG['copyTailBytes'] + 1024
    saved = tmp_path / 'bspline-log-copy.txt'
    assert saved.read_text(encoding='utf-8') == text
    [(action, payload)] = palette.sent
    reply = json.loads(payload)
    assert action == 'log_copied' and reply['copied'] is True and reply['path'] == str(saved) and reply['kb'] >= 1


def test_clipboard_refused_still_saves_and_says_where(monkeypatch, tmp_path):
    log = tmp_path / 'b_spline_gen_log.txt'
    log.write_text('[t] one line\n', encoding='utf-8')
    monkeypatch.setattr(bsg, 'LOG_FILE', str(log))
    monkeypatch.setattr(log_copy, 'copy_to_windows_clipboard', lambda text: False)
    palette = _SpyPalette()
    monkeypatch.setattr(bsg, 'app', _palette_app(palette))

    bsg._handle_copy_log(json.dumps({'report': None, 'reportKb': 900}))

    reply = json.loads(palette.sent[0][1])
    assert reply['copied'] is False and reply['path'] == str(tmp_path / 'bspline-log-copy.txt')
    text = (tmp_path / 'bspline-log-copy.txt').read_text(encoding='utf-8')
    assert '[t] one line' in text and '900 KB, too large' in text


def test_the_palette_action_is_routed():
    src = open(os.path.join(_HERE, 'b-spline-gen.py'), encoding='utf-8').read()
    at = src.index("if action == 'copy_log':")
    assert '_handle_copy_log(htmlArgs.data)' in src[at:at + 120]
