/**
 * plant-ui.js -- the PLANT panel (Fred 2026-12-26: "its own panel", a leaf laid on top of the map, stacking on an Anatomy
 * body; core/noise/leaf-veins.js). The style select (P.plant) and the sliders / checkboxes (PLANT_CONTROLS: P.plantAmount ..
 * P.plantFollowHillsAmount) are plain P controls, bound by main/ui-bindings.js bindControls like any other. This file only
 *   - fills the select's options from PLANT_TYPES and the panel's folding groups from PLANT_GROUPS with the Anatomy
 *     panel's row builder (main/control-groups.js), both before bindControls;
 *   - shows what applies (PLANT_ROW_SHOWS / PLANT_GROUP_SHOWS): the rows while a plant is picked, the vein rows only for a
 *     species with veins (not Cells), a `when` row only while its checkbox is ticked.
 */
import { P } from '../core/state.js';
import { PLANT_TYPES, PLANT_CONTROLS, plantOf, plantRowApplies } from '../core/noise/leaf-veins.js';
import { buildControlGroups, syncControlGroups } from './control-groups.js';
import { textureOverRow } from '../core/noise/texture-over.js';

/** Every row the panel builds, by id (PLANT_CONTROLS + "Over features below", Fred 2026-12-27, core/noise/texture-over.js):
 *  each declares its easy-mode `tier` (main/easy-mode.js). */
export const PLANT_ROWS = Object.freeze(Object.fromEntries([...PLANT_CONTROLS, textureOverRow('plantOver')].map((r) => [r.id, r])));
/** The panel's groups, in order, each a folding sub-section of the rows it names (PLANT_CONTROLS ids). */
export const PLANT_GROUPS = Object.freeze([
  Object.freeze({ id: 'strength', label: 'Strength', rows: Object.freeze(['amount', 'offset', 'over']) }),
  Object.freeze({ id: 'veins', label: 'Veins', rows: Object.freeze(['midribPos', 'midribAngle', 'veinHeight', 'veinWidth', 'veinDensity', 'randomness']) }),
  Object.freeze({ id: 'cells', label: 'Cells', rows: Object.freeze(['cellSize', 'cellStrength', 'meshStrength']) }),
  Object.freeze({ id: 'follow', label: 'Follow', rows: Object.freeze(['followFrame', 'followHills', 'followAmount']) }),
]);
const OPTS = { dataRow: 'plantControl', dataGroup: 'plantGroup' };

export const PLANT_ROW_SHOWS = (r, p) => plantRowApplies(r, p);
export const PLANT_GROUP_SHOWS = (g, p) => g.rows.some((id) => PLANT_ROW_SHOWS(PLANT_ROWS[id], p));
/** The P keys whose write re-syncs the panel: the style and every `when` row's checkbox. */
export const PLANT_UI_KEYS = Object.freeze(['plant', 'plantOver', ...new Set(PLANT_CONTROLS.filter((r) => r.when).map((r) => r.when))]);

export function populatePlantSelect(doc = document) {
  const sel = doc.getElementById('plant');
  if (!sel) return;
  sel.replaceChildren(...PLANT_TYPES.map((t) => Object.assign(doc.createElement('option'), { value: t.id, textContent: t.label })));
  sel.value = plantOf(P).id;
  const box = doc.querySelector('[data-plant-groups]');
  if (box) buildControlGroups(doc, box, PLANT_GROUPS, PLANT_ROWS, P, OPTS);
}

export function syncPlantUI(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return;
  syncControlGroups(doc, PLANT_GROUPS, PLANT_ROWS, { ...OPTS, P, groupShows: (g) => PLANT_GROUP_SHOWS(g, P), rowShows: (r) => PLANT_ROW_SHOWS(r, P) });
}
