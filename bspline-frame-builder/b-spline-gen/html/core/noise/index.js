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
 *                                        (the LISTED modes only: see RETIRED below)
 *   NoiseRetired  [ id ]                 — the retired modes' ids
 *
 * To add a new mode: drop a new file in this folder, then add it to
 * the `_all` array below in the position you want it to appear in
 * the dropdown. The HTML dropdowns are populated from NoiseList at
 * runtime, so no other file needs to change.
 *
 * RETIRED FILTERS (Fred 2026-12-26, "Anatomical can remove, just make sure you
 * learn from that one before"): a mode file declares
 *     export const listed = false;
 * and stays in `_all`. A retired mode is no NEW choice -- it is left out of
 * NoiseList (the picker's offer, the Filter Lab's --all-modes) -- but it keeps
 * its NoiseModes / NoiseMetadata / NoiseLabels / NoiseTweaks entries, so a
 * board saved on it still loads, renders bit for bit as before (it is no
 * unknown id: main/app-init.js MIGRATIONS never resets it) and edits its
 * tweaks. populateNoiseDropdown() writes a retired mode as a hidden, disabled
 * <option>: the picker SHOWS it while the board uses it (an old board reads
 * "Anatomical", not blank) and never offers it. To retire a filter: add the
 * one line to its file -- nothing else changes. Retired so far: chest
 * (Anatomical; the Anatomy panel's bodies, core/noise/anatomy.js, replace it).
 */

import * as simplex    from './simplex.js';
import * as sculptural from './sculptural.js';
import * as hetero     from './hetero.js';
import * as basalt     from './basalt.js';
import * as artifact   from './artifact.js';
import * as stone      from './stone.js';
import * as cracked    from './cracked.js';
import * as chest      from './chest.js';
import * as carved     from './carved.js';
import * as faceted    from './faceted.js';
import * as ripples    from './ripples.js';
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
  simplex, sculptural, hetero, basalt, artifact, stone, cracked,
  chest, carved, faceted, ripples, sandstone, silk, eroded,
  magma, reef, glacier,
  mars, moon, venus, mycelium, dunes,
];

/** A mode is a new choice unless its file declares `listed = false` (retired: see the header). */
const isListed = (m) => m.listed !== false;

export const NoiseModes    = Object.fromEntries(_all.map(m => [m.id, m.fn]));
export const NoiseMetadata = Object.fromEntries(_all.map(m => [m.id, { cMultiplier: m.cMultiplier, nominalRange: m.nominalRange || null }]));
export const NoiseLabels   = Object.fromEntries(_all.map(m => [m.id, m.label]));
export const NoiseList     = _all.filter(isListed).map(m => ({ id: m.id, label: m.label }));
export const NoiseRetired  = Object.freeze(_all.filter(m => !isListed(m)).map(m => m.id));

// Per-filter UI-tweak schemas: id → array of { key, label, default, min, max, step, desc? }.
// Empty array if a filter exposes no tweaks. Used by the Edit-Filter panel.
export const NoiseTweaks   = Object.fromEntries(_all.map(m => [m.id, m.tweaks ?? []]));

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
 * A retired mode's option is hidden + disabled (data-retired): selected
 * (a saved board on it) the picker shows its name, but the list never
 * offers it.
 *
 * Idempotent — calling twice replaces the existing options.
 *
 * @param {HTMLSelectElement} selectEl
 * @param {string} [selectedId] — id to preselect (default: current value or first entry)
 */
export function populateNoiseDropdown(selectEl, selectedId) {
  if (!selectEl) return;
  const want = selectedId ?? selectEl.value ?? selectEl.dataset.default ?? NoiseList[0].id;
  selectEl.innerHTML = '';
  for (const m of _all) {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.label;
    if (!isListed(m)) { opt.hidden = true; opt.disabled = true; opt.dataset.retired = ''; }
    if (m.id === want) opt.selected = true;
    selectEl.appendChild(opt);
  }
}
