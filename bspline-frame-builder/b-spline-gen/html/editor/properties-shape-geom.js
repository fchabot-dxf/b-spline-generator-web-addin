// The selected shape's size / position numbers (owner 2026-12-23, "Only its shape"): when a Vector shape is selected,
// the top bar's settings row (EDITOR_TOOL_BAR 'select.shape' / 'select.text', main/editor-tool-bar.js) shows its stroke
// width, colour, fill style and these four numbers -- X / Y (the selection box's top-left) and W / H (its size), board
// inches, the same box the handles sit on. A typed number moves / scales the selection by the same rules a drag uses
// (editor-transform-handles.js setSelectionBox) and ends as ONE undo step (commitEdit). No limits are added here: a
// number that isn't one just reads back the shape's own value.
import { el, on } from './dom.js';
import { selectionBox, setSelectionBox } from './editor-transform-handles.js';
import { commitEdit } from './editor-commit.js';

/** The four fields: input id -> the box key it edits. */
export const SHAPE_GEOM_FIELDS = [
  { id: 'editorShapeX', key: 'x' },
  { id: 'editorShapeY', key: 'y' },
  { id: 'editorShapeW', key: 'w' },
  { id: 'editorShapeH', key: 'h' },
];

const fmt = (v) => String(Math.round(v * 1000) / 1000);

/** Write the selection's box into the four fields (blank when nothing is selected). A field being typed into keeps
 *  its text. */
export function syncShapeGeom(editor, doc = document) {
  const box = selectionBox(editor);
  for (const f of SHAPE_GEOM_FIELDS) {
    const input = doc.getElementById(f.id);
    if (!input || input === doc.activeElement) continue;
    input.value = box ? fmt(box[f.key]) : '';
  }
}

export function initShapeGeom(editor) {
  if (!el('editorShapeX')) return;
  const resync = () => syncShapeGeom(editor);
  for (const f of SHAPE_GEOM_FIELDS) {
    const input = el(f.id);
    // 'change' (blur / Enter), not 'input': one typed number = one edit = one undo step
    on(input, 'change', () => {
      const v = parseFloat(input.value);
      if (Number.isFinite(v) && setSelectionBox(editor, { [f.key]: v })) commitEdit(editor);
      input.blur?.();
      resync();
    });
    on(input, 'keydown', (e) => { if (e.key === 'Enter') input.blur?.(); e.stopPropagation(); }); // typing a digit is not a tool shortcut
  }
  for (const ev of ['editorSelectionChanged', 'editorCommit', 'editorTabChanged']) document.addEventListener(ev, resync);
  // the box redrawn during a drag / handle edit / undo: follow it, once per frame
  let queued = false;
  document.addEventListener('editorHandlesDrawn', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; resync(); });
  });
  resync();
}
