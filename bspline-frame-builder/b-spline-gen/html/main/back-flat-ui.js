/**
 * main/back-flat-ui.js -- the Thicken settings' Back: Shell / Flat (P.backMode, Fred 2026-11-23) reflected on the panels.
 * DISPLAY ONLY: a row greys (Terrain Shape's own greyed style, main/terrain-shape-flat.js) while it has no effect; it stays
 * shown and editable -- never disabled (the job timeline's lock stays the one owner of `disabled`), its values act again
 * once they matter. BACK_FLAT_ROWS declares the rows; markup hooks: data-back-flat-row="<row>" on each greyed element,
 * data-back-flat-note="<row>" on a row's one-line note (bspline_gen_palette.html).
 *   - sculptBottom: a flat back reads no sculpted bottom (core/engine/build-thicken-data.js) -- its strokes are kept and
 *     act again on Shell.
 *   - thickenOffset: the thickness has no effect on a flat back whose fill floor is 0 (a legacy board, a tiny carve depth);
 *     on a 'fill' board it is the wood left under the deepest valley (fillFloorIn), so it stays live there.
 *   - flatBaseDrop (a `shows` row: hidden, not greyed): Base below 0 (P.flatBaseDropIn, Fred 2026-11-24) exists for Flat and
 *     Rim (2026-12-28: the rim's bottom drops with it).
 *   - rimWidth (a `shows` row): Rim width (P.rimWidthIn, Fred 2026-12-28) exists for Rim only. On Rim, Sculpt bottom and
 *     the thickness stay live (the middle is the shell).
 * BACK_MODE_PICKS (Fred 2026-12-28) declares what a USER pick of a Back does besides writing it: picking Rim turns the
 * Wood frame's bars off (they sat on the rim's band, zigzag where they met) -- ONE undo step with the Back change, a toast
 * so it isn't silent; the user can turn them back on. Read by main/param-manager.js applyParam (backModePickOf), never on
 * a restore (an undo, a load) nor while the app initialises: saved boards keep their bars.
 * syncBackFlatUI() runs on every write of these settings -- a tap (param-manager.js applyParam), an undo / a project load
 * (snapshot-manager.js applySnapshot), the session restore (app-init.js initApp) -- and announces THICKEN_SETTINGS_SYNCED,
 * which the Thicken line's label follows (main/layer-stack.js, its one label function).
 */
import { P } from '../core/state.js';
import { fillFloorIn } from '../core/engine/build-thicken-data.js';
import { SHAPE_FLAT_GREYED_CLASS } from './terrain-shape-flat.js';
import { getFrameRecord } from '../core/frame-record.js';
import { frameBarsOn } from '../core/frame-bars.js';
import { recordStep } from '../core/history.js';
import { showToast } from '../core/toast.js';
import { withLoadingStageShownFirst } from '../core/loading-signal.js';

// a `shows` row's `why`: the words the settings search gives beside it while it is hidden (main/settings-search.js SEARCH_WHY)
export const BACK_FLAT_ROWS = Object.freeze([
  Object.freeze({ row: 'sculptBottom', greys: (p) => p.backMode === 'flat', note: 'No effect with a flat back' }),
  Object.freeze({ row: 'thickenOffset', greys: (p) => p.backMode === 'flat' && fillFloorIn(p) === 0, note: null }),
  // Base below 0 (Fred 2026-11-24): SHOWN only while Back is Flat or Rim (the rim's bottom drops with it; hidden on Shell)
  Object.freeze({ row: 'flatBaseDrop', shows: (p) => p.backMode === 'flat' || p.backMode === 'rim', why: 'Pick Back: Flat or Rim first' }),
  // Rim width (Fred 2026-12-28): a Rim-only field -- SHOWN only while Back is Rim
  Object.freeze({ row: 'rimWidth', shows: (p) => p.backMode === 'rim', why: 'Pick Back: Rim first' }),
]);
// a row: `applies(frameRecord)` -- the pick changes the frame only then; `frame` -- the frame patch; `toast` -- its note
export const BACK_MODE_PICKS = Object.freeze({
  rim: Object.freeze({ label: 'Back: Rim', frame: Object.freeze({ bars: false }), toast: 'Bars turned off for Rim',
    applies: (rec) => !!(rec && rec.templateId) && frameBarsOn(rec) }),
});
/** The BACK_MODE_PICKS row a user pick from `prev` to `next` runs, or null. */
export function backModePickOf(prev, next, rec = getFrameRecord()) {
  const row = BACK_MODE_PICKS[next];
  return row && prev !== next && row.applies(rec) ? row : null;
}
/** Runs a row AFTER the Back is written: one step (the board before the pick is the newest snapshot -- applyParam took it),
 *  the frame's before / after as its restore, so ONE Undo puts back both; the 'frame' stage on screen first (editFrame's). */
export function runBackModePick(row) {
  // frame-panel.js loaded lazily (as main/layer-stack.js does): a static import here put its document listeners into every
  // module graph that reaches param-manager.js (measured: tests/stack-row-drag.test.js's mock editor broke on them)
  return import('./frame-panel.js').then(({ editFrameNow }) => withLoadingStageShownFirst('frame', () => {
    recordStep(row.label, ['frame'], () => editFrameNow(row.frame, row.label), { written: true });
    showToast(row.toast, 'info');
  }));
}
export const THICKEN_SETTINGS_SYNCED = 'thickenSettingsSynced';
/** The P keys whose write re-syncs it (main/param-manager.js applyParam). */
export const BACK_FLAT_KEYS = Object.freeze(['backMode', 'thickness', 'thickenEnabled', 'thickenDir', 'carveZ', 'terrainFit']);

export function syncBackFlatUI(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return;
  for (const r of BACK_FLAT_ROWS) {
    if (r.shows) { for (const n of doc.querySelectorAll(`[data-back-flat-row="${r.row}"]`)) n.hidden = !r.shows(P); continue; }
    const on = !!r.greys(P);
    for (const n of doc.querySelectorAll(`[data-back-flat-row="${r.row}"]`)) n.classList.toggle(SHAPE_FLAT_GREYED_CLASS, on);
    for (const n of doc.querySelectorAll(`[data-back-flat-note="${r.row}"]`)) { n.hidden = !on; if (r.note) n.textContent = r.note; }
  }
  doc.dispatchEvent(new CustomEvent(THICKEN_SETTINGS_SYNCED));
}
