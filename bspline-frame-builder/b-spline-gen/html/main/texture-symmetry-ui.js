/**
 * main/texture-symmetry-ui.js -- TERRAIN TEXTURE > Texture Symmetry (Fred 2026-12-26, core/fold.js TEXTURE_SYMMETRY) on the
 * sidebar: what the generic binder cannot do for it. The dropdown itself (#textureSymmetry, P.textureSymmetry) binds the
 * generic way (main/ui-bindings.js bindControls) and is part of every undo snapshot like its siblings.
 *   - the filters' SYMMETRY-FREE rows (core/noise/tweaks-ui.js, tweak type 'symmetryFree'; data-tweak-type="symmetryFree")
 *     show only while the texture fold is on (core/fold.js textureFoldActive): a write of either symmetry re-syncs them;
 *   - RESPECT_SYMMETRY_RETIREMENT: 'Detail Respects Symmetry' (P.detailDensityRespectSymmetry) retires into the texture's
 *     Symmetry -- its row (data-legacy-row="detailRespectsSymmetry") shows only on a board saved with it OFF, decided when
 *     a board is LOADED (the session restore, a project load, an undo, a New project), never while it is edited: the
 *     main/flatten-band-ui.js FLAT_BORDER_RETIREMENT pattern.
 * syncTextureSymmetryUI() runs on a write of TEXTURE_SYMMETRY_UI_KEYS (main/param-manager.js applyParam) and, with
 * { boardLoaded: true }, after every load (main/app-init.js initApp, main/snapshot-manager.js applySnapshot).
 */
import { P } from '../core/state.js';
import { textureFoldActive } from '../core/fold.js';

/** Detail Respects Symmetry retires into Texture Symmetry: its row shows only on a board that turned it off. */
export const RESPECT_SYMMETRY_RETIREMENT = Object.freeze({ row: 'detailRespectsSymmetry', shows: (p) => p.detailDensityRespectSymmetry === false });
/** The P keys whose write re-syncs the symmetry-free rows (the texture fold depends on both). */
export const TEXTURE_SYMMETRY_UI_KEYS = Object.freeze(['symmetry', 'textureSymmetry']);
export const SYMMETRY_FREE_ROW = '[data-tweak-type="symmetryFree"]';

export function syncTextureSymmetryUI({ boardLoaded = false } = {}, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return;
  const on = textureFoldActive(P);
  for (const n of doc.querySelectorAll(SYMMETRY_FREE_ROW)) n.hidden = !on;
  if (boardLoaded) {
    const r = RESPECT_SYMMETRY_RETIREMENT;
    for (const n of doc.querySelectorAll(`[data-legacy-row="${r.row}"]`)) n.hidden = !r.shows(P);
  }
}
