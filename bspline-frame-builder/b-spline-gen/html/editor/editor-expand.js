/**
 * "Expand" turns a selected element into a filled outline path. The
 * strategies are tried in order; the first one that handles the element
 * wins. First: a text of emoji is BURNED IN as Vector (editor-emoji-burn.js,
 * the remembered look) -- the font strategy has no emoji glyphs and the
 * trace would take whatever emoji font this device has.
 */
import { isEmojiText, burnEmojiText } from './editor-emoji-burn.js';
import { expandText } from './editor-expand-text.js';
import { expandShape } from './editor-expand-shape.js';
import { expandTrace } from './editor-expand-trace.js';
import { fusLog } from '../core/fusion-bridge.js';
import { dbg } from '../core/debug.js';

// SE8c/SA-DEAD-1: routed through the declared dbg() gate instead of
// hand-rolling window.__editorDebug === 'EXPAND-ORCH'.
function _oLog(msg) {
    dbg('EXPAND-ORCH', msg);
    try { fusLog('[EXPAND-ORCH] ' + msg); } catch (_) {}
}

export async function expandCurrent(editor, detail = 1.0, simplify = 15, accuracy = 1.0, commit = true) {
    if (!editor._selectedElement) {
        _oLog('no selection -> abort');
        return;
    }
    const el = editor._selectedElement;

    // Guard: do not expand elements whose layer is currently hidden.
    // Hidden layers are excluded from stamp/export; expand should be
    // consistent with that — operating on invisible geometry produces
    // confusing results and may corrupt the layer's content silently.
    const elLayerId = el.attr && el.attr('data-layer');
    if (elLayerId != null && Array.isArray(editor._layers)) {
        const layerObj = editor._layers.find(l => String(l.id) === String(elLayerId));
        if (layerObj && layerObj.visible === false) {
            _oLog('element is on a hidden layer -> abort');
            return;
        }
    }
    const opts = { detail, simplify, accuracy, commit };
    _oLog('begin  selType=' + el.type + '  children=' + editor._sketchLayer.children().toArray().length);

    if (commit && isEmojiText(el)) {
        const r0 = await burnEmojiText(editor, el, { target: 'vector' });
        _oLog('burnEmojiText returned ' + JSON.stringify({ ok: r0.ok, reason: r0.reason }));
        return; // done, or the text left untouched with the reason shown: never a half-way glyph trace
    }

    const r1 = await expandText(editor, el, opts);
    _oLog('expandText returned ' + r1 + '  children=' + editor._sketchLayer.children().toArray().length);
    if (r1) return;

    const r2 = await expandShape(editor, el, opts);
    _oLog('expandShape returned ' + r2 + '  children=' + editor._sketchLayer.children().toArray().length);
    if (r2) return;

    _oLog('falling through to expandTrace');
    const r3 = await expandTrace(editor, el, opts);
    _oLog('expandTrace returned ' + r3 + '  children=' + editor._sketchLayer.children().toArray().length);
}
