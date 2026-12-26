/**
 * noise/index.js — Composition root for noise modes.
 *
 * Each mode lives in its own file and exports:
 *   - id            : string key (used by the UI dropdown)
 *   - label         : human-readable name
 *   - cMultiplier   : C-axis multiplier metadata
 *   - fn(su, sv, aspect, params, noiseRefs) → number
 *
 * This file collects them and re-exports the shapes that terrain.js
 * and the rest of the app expect:
 *
 *   NoiseModes    { id → fn }
 *   NoiseMetadata { id → { cMultiplier } }
 *   NoiseLabels   { id → label }
 *   NoiseList     [ { id, label } ]   — dropdown order, single source of truth
 *   REMOVED_FILTERS { id → { label, next } } — filters taken out of the app
 *
 * To add a new mode: drop a new file in this folder, then add it to
 * the `_all` array below in the position you want it to appear in
 * the dropdown. The HTML dropdowns are populated from NoiseList at
 * runtime, so no other file needs to change.
 *
 * To REMOVE a mode (Fred 2026-12-26: "Nothing is kept, just notice and use the
 * next filter"): delete its file, take it out of `_all`, and add a row to
 * REMOVED_FILTERS: its old label and the id that came NEXT in the dropdown.
 * A board that loads naming it goes through ONE migration (main/app-init.js
 * MIGRATIONS 'removed-noise-type-to-next'): its noiseType becomes `next`, the
 * removed filter's tweaks are dropped, and a toast says so.
 *
 * To give a filter its own SHARED-SLIDER values (Fred 2026-12-26, "each filter
 * dictates its slider settings"): TERRAIN TEXTURE's five shared sliders
 * (FILTER_SHARED_KEYS below: Texture Strength, Relief, Fine Scale, Detail
 * Coverage, Empty Zone Detail) follow the filter. A mode module may export
 *     export const shared = { scale: 3.7, textureStrength: 1 };
 * -- its best values for any of those keys (Relief: 'raised' | 'carved'). A key
 * it leaves out reads the app's DEFAULT (core/state.js). They are read through
 * filterSharedBest() only: a user pick of the filter applies them on its first
 * visit (a filter visited before gets back the values it was left with,
 * P.filterShared), and the Edit Filter's "Reset all" puts them back. A load
 * never applies them (core/noise/tweaks-ui.js switchFilterShared).
 */

import * as simplex    from './simplex.js';
import * as sculptural from './sculptural.js';
import * as hetero     from './hetero.js';
import * as artifact   from './artifact.js';
import * as stone      from './stone.js';
import * as cracked    from './cracked.js';
import * as carved     from './carved.js';
import * as faceted    from './faceted.js';
import * as sandstone  from './sandstone.js';
import * as silk       from './silk.js';
import * as eroded     from './eroded.js';
import * as magma      from './magma.js';
import * as reef       from './reef.js';
import * as glacier    from './glacier.js';
import * as mars       from './mars.js';
import * as moon       from './moon.js';
import * as venus      from './venus.js';
import * as mycelium   from './mycelium.js';
import * as dunes      from './dunes.js';

// Order here = dropdown order.
const _all = [
  simplex, sculptural, hetero, artifact, stone, cracked,
  carved, faceted, sandstone, silk, eroded,
  magma, reef, glacier,
  mars, moon, venus, mycelium, dunes,
];

/** The filters taken out of the app (see the header), each with its old label and the filter that came NEXT in the
 *  dropdown at the time (order at origin/main 84821f95: simplex, sculptural, hetero, basalt, artifact, stone, cracked,
 *  chest, carved, faceted, ripples, sandstone, ...). A board saved on one loads on `next`. */
export const REMOVED_FILTERS = Object.freeze({
  basalt:  Object.freeze({ label: 'Terraced Basalt', next: 'artifact' }),  // Fred 2026-12-26: "Terraced basalt can be removed"
  chest:   Object.freeze({ label: 'Anatomical',      next: 'carved' }),    // Fred 2026-12-26: "Anatomical can remove" (the Anatomy panel's bodies replace it)
  ripples: Object.freeze({ label: 'Pond Ripples',    next: 'sandstone' }), // Fred 2026-12-26: "Don't keep pond"
});

export const NoiseModes    = Object.fromEntries(_all.map(m => [m.id, m.fn]));
export const NoiseMetadata = Object.fromEntries(_all.map(m => [m.id, { cMultiplier: m.cMultiplier, nominalRange: m.nominalRange || null }]));
export const NoiseLabels   = Object.fromEntries(_all.map(m => [m.id, m.label]));
export const NoiseList     = _all.map(m => ({ id: m.id, label: m.label }));

// Per-filter UI-tweak schemas: id → array of { key, label, default, min, max, step, desc? }.
// Empty array if a filter exposes no tweaks. Used by the Edit-Filter panel.
export const NoiseTweaks   = Object.fromEntries(_all.map(m => [m.id, m.tweaks ?? []]));

/** The shared TERRAIN TEXTURE sliders a filter may declare (see the header): their P keys, in panel order. */
export const FILTER_SHARED_KEYS = Object.freeze(['textureStrength', 'textureRelief', 'scale', 'detailDensity', 'detailStrength']);
// Per-filter declared shared-slider values: id -> { key: value } ({} = the filter declares none).
export const NoiseShared   = Object.fromEntries(_all.map(m => [m.id, m.shared ?? {}]));

/** A filter's best values for the five shared sliders: its declared `shared` value per key, else `defaults[key]`
 *  (core/state.js DEFAULT -- passed in, this registry never imports the app state). */
export function filterSharedBest(id, defaults) {
  const declared = NoiseShared[id] ?? {};
  return Object.fromEntries(FILTER_SHARED_KEYS.map(k => [k, k in declared ? declared[k] : defaults[k]]));
}

/**
 * Return a {key:value} object filled with each tweak's default value
 * for the given filter id. Useful for "reset all" in the UI.
 */
export function getTweakDefaults(id) {
  const schema = NoiseTweaks[id] ?? [];
  return Object.fromEntries(schema.map(t => [t.key, t.default]));
}

/**
 * Populate a <select> element with one <option> per noise mode in
 * dropdown order. Preserves any `data-default` attribute as the
 * initially-selected option; falls back to the first entry.
 *
 * Idempotent — calling twice replaces the existing options.
 *
 * @param {HTMLSelectElement} selectEl
 * @param {string} [selectedId] — id to preselect (default: current value or first entry)
 */
export function populateNoiseDropdown(selectEl, selectedId) {
  if (!selectEl) return;
  const want = selectedId ?? selectEl.value ?? selectEl.dataset.default ?? _all[0].id;
  selectEl.innerHTML = '';
  for (const m of _all) {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.label;
    if (m.id === want) opt.selected = true;
    selectEl.appendChild(opt);
  }
}
