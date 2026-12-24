/**
 * anatomy-ui.js -- TERRAIN TEXTURE > Edit Filter > Anatomy (Fred 2026-12-24, core/noise/anatomy.js). The select (P.anatomy)
 * and the Amount slider (P.anatomyAmount) are plain P controls, bound by main/ui-bindings.js bindControls like any other
 * (so the panel's Reset, the undo and the session save cover them); this file only
 *   - fills the select's options from ANATOMY_TYPES (before bindControls), and
 *   - shows the rows of ANATOMY_ROWS while they apply (the Amount: while the anatomy is not None).
 */
import { P } from '../core/state.js';
import { ANATOMY_TYPES, anatomyOf } from '../core/noise/anatomy.js';

export const ANATOMY_ROWS = Object.freeze([
  Object.freeze({ row: 'amount', shows: (p) => anatomyOf(p).sides !== null }),
]);
/** The P keys whose write re-syncs the rows. */
export const ANATOMY_UI_KEYS = Object.freeze(['anatomy']);

export function populateAnatomySelect(doc = document) {
  const sel = doc.getElementById('anatomy');
  if (!sel) return;
  sel.replaceChildren(...ANATOMY_TYPES.map((t) => {
    const o = doc.createElement('option');
    o.value = t.id; o.textContent = t.label;
    return o;
  }));
  sel.value = anatomyOf(P).id;
}

export function syncAnatomyUI(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return;
  for (const r of ANATOMY_ROWS) for (const n of doc.querySelectorAll(`[data-anatomy-row="${r.row}"]`)) n.hidden = !r.shows(P);
}
