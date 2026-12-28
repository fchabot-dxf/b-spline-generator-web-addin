/**
 * main/terrain-shape-flat.js -- TERRAIN SHAPE's 'Flat (no hills)' switch in the sidebar (Fred 2026-11-22,
 * TERRAIN-FLAT-DESIGN.md). The switch (P.shapeFlat) and the surface height (P.surfaceHeightIn) bind the generic way
 * (main/ui-bindings.js); this module only reflects the switch on the panels:
 *   - SHAPE_FLAT_ROWS declares the rows it greys: a row greys while P.shapeFlat === greysWhen -- the rows Flat no longer
 *     reads (core/terrain.js skips the coarse pass: Region Scale, Peak Shape, Density, Clustering) while it is on, the
 *     surface height and TERRAIN TEXTURE's Relief (a flat board's setting) while it is off. Greyed = the photo section's own
 *     greyed style, still shown and still editable (the values act again once the switch flips; never disabled, so the job
 *     timeline's lock stays the one owner of `disabled`). Markup hooks: data-shape-flat-row="<row>" on the row, and for a
 *     row with a `note` its one line, data-shape-flat-note="<row>", shown while the row is greyed (bspline_gen_palette.html).
 *   - the surface height's slider travels 0..carveZ (the typed field has no min / max: a typed value is kept as typed).
 *   - TERRAIN TEXTURE > Relief (P.textureRelief, Fred 2026-11-30): the buttons of #textureReliefGroup, one per
 *     core/texture-relief.js TEXTURE_RELIEF key (data-value); a tap writes the param (applyParam) and records one undo step.
 * tests/terrain-flat.test.js checks the greyed rows against the real heightmap (each key moved alone);
 * tests/texture-relief.test.js the Relief control.
 */
import { P } from '../core/state.js';
import { TEXTURE_RELIEF, textureReliefOf } from '../core/texture-relief.js';

export const SHAPE_FLAT_ROWS = Object.freeze([
  Object.freeze({ row: 'surfaceHeight', greysWhen: false, params: Object.freeze(['surfaceHeightIn']) }),
  Object.freeze({ row: 'shapeAmount', greysWhen: true, params: Object.freeze(['shapeAmount']) }), // Flat has no hills to scale
  Object.freeze({ row: 'regionScale', greysWhen: true, params: Object.freeze(['macroScale']) }),
  Object.freeze({ row: 'peaks', greysWhen: true, params: Object.freeze(['peakShape', 'density', 'clustering']) }),
  // TERRAIN TEXTURE's Relief: a hills board never reads it (core/terrain.js); its control is #textureReliefGroup
  Object.freeze({ row: 'textureRelief', greysWhen: false, params: Object.freeze(['textureRelief']), note: 'Applies with Flat (no hills) on' }),
]);
export const SHAPE_FLAT_GREYED_CLASS = 'shape-flat-greyed';
/** The Relief buttons' group (one button per TEXTURE_RELIEF key, data-value). */
export const TEXTURE_RELIEF_GROUP_ID = 'textureReliefGroup';
/** The P keys whose write re-syncs these panels (main/param-manager.js applyParam): the switch, the carve depth (the slider's
 *  travel), the surface height and the Relief buttons -- a write by code (a panel's Reset, main/panel-reset.js) shows like a tap. */
export const SHAPE_FLAT_UI_KEYS = Object.freeze(['shapeFlat', 'carveZ', 'surfaceHeightIn', 'textureRelief']);

/** Reflect P.shapeFlat / P.carveZ / P.surfaceHeightIn / P.textureRelief on the Shape and Texture panels. */
export function syncShapeFlatUI(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return;
  const on = P.shapeFlat === true;
  for (const r of SHAPE_FLAT_ROWS) {
    const greyed = on === r.greysWhen;
    for (const n of doc.querySelectorAll(`[data-shape-flat-row="${r.row}"]`)) n.classList.toggle(SHAPE_FLAT_GREYED_CLASS, greyed);
    for (const n of doc.querySelectorAll(`[data-shape-flat-note="${r.row}"]`)) { n.hidden = !greyed; if (r.note) n.textContent = r.note; }
  }
  const slider = doc.getElementById('surfaceHeightInSlider');
  if (slider) {
    const top = Number(P.carveZ);
    if (Number.isFinite(top) && top > 0) slider.max = String(top);
    slider.min = '0';
    // a range input clips its value to the max it had: put the stored value back once the travel is right
    if (Number.isFinite(Number(P.surfaceHeightIn))) slider.value = String(P.surfaceHeightIn);
  }
  const relief = textureReliefOf(P);
  for (const b of doc.querySelectorAll(`#${TEXTURE_RELIEF_GROUP_ID} > button`)) {
    const sel = b.dataset.value === relief;
    b.classList.toggle('active', sel);
    b.setAttribute('aria-pressed', String(sel));
  }
}

/** Wire it (main.js, after bindControls): the switch, the carve depth that sets the slider's travel, and the Relief buttons.
 *  `applyParam` / `snapshot` are the app's own (passed in: no import cycle). A load / an undo re-syncs through
 *  main/snapshot-manager.js applySnapshot and main/app-init.js initApp (and the checkbox's 'change', fired by
 *  core/ui-utils.js syncUItoParam). */
export function bindShapeFlat(doc = document, { applyParam, snapshot } = {}) {
  const sync = () => syncShapeFlatUI(doc);
  doc.getElementById('shapeFlat')?.addEventListener('change', sync);
  for (const id of ['carveZ', 'carveZSlider']) {
    doc.getElementById(id)?.addEventListener('input', sync);
    doc.getElementById(id)?.addEventListener('change', sync);
  }
  for (const b of doc.querySelectorAll(`#${TEXTURE_RELIEF_GROUP_ID} > button`)) {
    b.addEventListener('click', () => {
      const v = b.dataset.value;
      if (!TEXTURE_RELIEF[v] || textureReliefOf(P) === v || !applyParam) return;
      applyParam('textureRelief', v);
      sync();
      if (snapshot) snapshot('textureRelief', 'Terrain texture: relief');
    });
  }
  sync();
}
