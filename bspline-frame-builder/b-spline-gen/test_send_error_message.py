"""
Fred 2026-11-30 (Send to Fusion, in the palette): "can't dismiss the error, also what is the error?". The add-in log
said `RuntimeError: 3 : this is not a parametric design` three times -- the document was in Direct modeling (design
history off), so `design.userParameters` refused -- yet the palette only ever got one fixed line, "The Send failed in
Fusion -- see the message there (and the add-in log)". Now a Direct-modeling design is detected before the Send
touches it and the palette gets the how-to (send_errors.DIRECT_MODELING_MSG); any other failure reaches the palette
with its own short reason (the exception's first line, Fusion's "<code> : " off).

Drives the REAL _handle_generate under the shared fake adsk (test_import_failed_no_modal).
"""
import json
import os
import sys
import types

_HERE = os.path.dirname(os.path.realpath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

from test_import_failed_no_modal import bsg, _adsk, _SpyPalette, _SpyUI  # noqa: E402  (same fake adsk + loader)
from send_errors import DIRECT_MODELING_MSG  # noqa: E402

PARAMETRIC, DIRECT = 1, 0  # adsk.fusion.DesignTypes.ParametricDesignType / DirectDesignType


class _Design:
    def __init__(self, design_type, user_parameters_error=None):
        self.designType = design_type
        self._err = user_parameters_error
        self.touched = []

    @property
    def userParameters(self):
        self.touched.append('userParameters')
        if self._err:
            raise self._err
        raise AssertionError('not reached in these tests')


class _App:
    def __init__(self, palette, design):
        self.activeProduct = design
        self.activeDocument = None
        ws = types.SimpleNamespace(activate=lambda: None)
        self.userInterface = types.SimpleNamespace(
            palettes=types.SimpleNamespace(itemById=lambda _id: palette),
            workspaces=types.SimpleNamespace(itemById=lambda _wid: ws))


def _setup(monkeypatch, design):
    palette = _SpyPalette()
    monkeypatch.setattr(bsg, 'app', _App(palette, design))
    monkeypatch.setattr(bsg, 'ui', _SpyUI())
    monkeypatch.setattr(_adsk.fusion, 'Design', types.SimpleNamespace(cast=staticmethod(lambda p: p if isinstance(p, _Design) else None)), raising=False)
    monkeypatch.setattr(_adsk.fusion, 'DesignTypes', types.SimpleNamespace(ParametricDesignType=PARAMETRIC, DirectDesignType=DIRECT), raising=False)
    monkeypatch.setattr(_adsk, 'doEvents', lambda: None, raising=False)
    return palette


def _failed_messages(palette):
    return [json.loads(p)['msg'] for a, p in palette.sent if a == 'import_failed']


def _send(params=None, preview=False):
    bsg.PaletteHTMLEventHandler()._handle_generate({'stepVariants': [], 'frame': None, 'isPreview': preview,
                                                    'params': params if params is not None else {'widthIn': 7, 'heightIn': 9}})


def test_a_direct_modeling_design_gets_the_how_to_and_is_not_touched(monkeypatch):
    design = _Design(DIRECT)
    palette = _setup(monkeypatch, design)
    resolved = []
    monkeypatch.setattr(bsg, '_resolve_send_scope', lambda *a: resolved.append(a) or (_ for _ in ()).throw(AssertionError('scope resolved')))

    _send()

    assert _failed_messages(palette) == [DIRECT_MODELING_MSG]
    assert 'Capture Design History' in DIRECT_MODELING_MSG and 'Traceback' not in DIRECT_MODELING_MSG
    assert resolved == [] and design.touched == []  # detected up front: no board scope, no parameters read


def test_fusions_not_parametric_error_raised_mid_send_reads_as_the_how_to(monkeypatch):
    """The exact error from Fred's log, raised where it was (_sync_user_parameters), on a design whose type read
    parametric (so only the catch can name it)."""
    design = _Design(PARAMETRIC, RuntimeError('3 : this is not a parametric design'))
    palette = _setup(monkeypatch, design)
    monkeypatch.setattr(bsg, '_resolve_send_scope', lambda *a: types.SimpleNamespace(namer=None))
    monkeypatch.setattr(bsg, '_scope_stamp_manifests', lambda *a: None)

    _send()

    assert design.touched == ['userParameters']
    assert _failed_messages(palette) == [DIRECT_MODELING_MSG]


def test_any_other_failure_reaches_the_palette_with_its_first_line(monkeypatch):
    palette = _setup(monkeypatch, _Design(PARAMETRIC))

    def _boom(*a):
        raise RuntimeError('2 : InternalValidationError : the board component is gone\n  File "x.py", line 3')
    monkeypatch.setattr(bsg, '_resolve_send_scope', _boom)

    _send()

    [msg] = _failed_messages(palette)
    assert msg.startswith('The Send failed in Fusion: InternalValidationError : the board component is gone')
    assert '2 :' not in msg and 'File "x.py"' not in msg and 'see the message there' not in msg


def test_a_preview_stays_silent(monkeypatch):
    palette = _setup(monkeypatch, _Design(DIRECT))
    _send(preview=True)
    assert _failed_messages(palette) == []


def test_board_size_read_on_a_direct_design_logs_the_reason(monkeypatch):
    class _NoParams:
        designType = DIRECT

        @property
        def allParameters(self):
            raise RuntimeError('3 : this is not a parametric design')
    _setup(monkeypatch, _NoParams())
    monkeypatch.setattr(_adsk.fusion, 'Design', types.SimpleNamespace(cast=staticmethod(lambda p: p)), raising=False)
    logged = []
    monkeypatch.setattr(bsg, '_log', lambda m: logged.append(m))

    assert bsg._get_current_board_size() == {}
    assert any('Direct modeling' in m for m in logged)
