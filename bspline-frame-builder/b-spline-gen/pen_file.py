"""
pen_file.py -- saves a pen's G-code where Fred picks (2027-01-02: "ask for the destination"). The palette's 'save_pen_gcode'
{name, text} opens Fusion's own Save window and is answered with 'pen_gcode_saved' {ok, path, cancelled, error}.
The folder picked last is where the next one opens, until Fusion closes.

Duck-typed: no adsk import, the tests drive it with a fake `ui`.
"""
import os

SAVE_PEN = 'save_pen_gcode'    # = core/plot/pen-gcode.js PEN_SAVE.action (tests/pen-gcode.test.js checks they agree)
PEN_SAVED = 'pen_gcode_saved'  # = PEN_SAVE.reply

_last_folder = None


def save_pen_file(ui, name, text, dialog_ok=0):
    """Asks where, writes `text` there. `dialog_ok` = adsk.core.DialogResults.DialogOK. Never raises."""
    global _last_folder
    res = {'ok': False, 'path': None, 'cancelled': False, 'error': None}
    try:
        dlg = ui.createFileDialog()
        dlg.title = 'Save the pen G-code'
        dlg.filter = 'G-code (*.ngc)'
        dlg.initialFilename = name
        if _last_folder and os.path.isdir(_last_folder):
            dlg.initialDirectory = _last_folder
        if dlg.showSave() != dialog_ok:
            res['cancelled'] = True
            return res
        path = dlg.filename
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)
        _last_folder = os.path.dirname(path)
        res.update(ok=True, path=path)
    except Exception as e:
        res['error'] = str(e)
    return res
