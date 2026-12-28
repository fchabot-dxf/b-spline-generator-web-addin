/**
 * tweaks-ui.js — Edit-Filter slider panel.
 *
 * Renders a per-filter slider list driven by the active mode's `tweaks`
 * schema (declared inside each module under core/noise/<mode>.js).
 *
 * ENTRY TYPES (one schema entry = one row):
 *   (no type)        a slider row: { key, label, default, min, max, step, desc } -- a number, read by the mode fn as
 *                    `params.tweaks?.<key> ?? <default>`.
 *   FILTER TERRAIN   (Fred 2026-12-26 / 28, core/noise/filter-terrain.js) every filter has one more slider row, drawn from its
 *                    terrain declaration (filterTerrainRow(filterId): the declared default, 0..1) by the same buildRow, into
 *                    the TERRAIN TEXTURE panel's own slot under Texture Strength (bindTweaksUI's terrainEl). Its value lives
 *                    with the filter's other tweaks (P.filterTweaks[filterId].filterTerrain), so Reset all, undo and the
 *                    session save cover it as they cover every row.
 *   'symmetryFree'   a checkbox row: { type: 'symmetryFree', key, label, default, desc } -- a feature of the filter that
 *                    IGNORES the texture's Symmetry fold (TERRAIN TEXTURE > Texture Symmetry, core/fold.js; Fred 2026-12-26:
 *                    "allow checkbox for crack overrides and such"), e.g. { type: 'symmetryFree', key: 'cracksFree',
 *                    label: 'Cracks ignore symmetry', default: <today's behaviour> }. Shown only while the texture fold is
 *                    on (core/fold.js textureFoldActive; main/texture-symmetry-ui.js re-syncs it on a symmetry write).
 *                    The filter reads it with core/fold.js symmetryFree(params, params.tweaks?.<key> ?? <default>) --
 *                    false whenever the texture is not folded -- and, where it is free, draws the feature at core/fold.js
 *                    unfoldedUV(params, noiseRefs)
 *                    (the board's own point from noiseRefs.rawU / rawV, zoomed and panned like su / sv, never folded).
 *                    `default` must reproduce the filter's output before the row existed (a hash pin per filter).
 *                    A filter declares one only for a feature it really unmirrors: Mars Surface (cracksFree) and
 *                    Mycelial Web (webFree) do.
 *
 * Values are session-only — they live in `P.filterTweaks[filterId][key]`.
 * Defaults are NOT seeded into state; the engine and each mode fn read
 * `params.tweaks?.<key> ?? <default>`, so an empty store reproduces the
 * pre-tweaks behavior exactly.
 *
 * Public API:
 *   renderTweaksPanel(filterId)          — populate the panel for a filter
 *   resetAllTweaks(filterId)             — clear that filter's overrides
 *   resetOneTweak(filterId, key)         — clear a single override
 *   switchFilterShared(from, to, apply)  — a user filter pick: the five shared sliders follow the filter
 *   resetFilterShared(filterId, apply)   — the five back to the filter's declared best
 *   bindTweaksUI({ panelEl, bodyEl, resetBtnEl, getActiveFilterId,
 *                  onChange })           — one-time wire-up
 *
 * The host (main.js) is responsible for:
 *   - calling renderTweaksPanel() once on init and on noise-type change;
 *   - providing onChange() which schedules a rebuild.
 */

import { NoiseTweaks, FILTER_SHARED_KEYS, filterSharedBest } from './index.js';
import { P, DEFAULT, saveLastSession, scheduleSessionSave, updateP } from '../state.js';
import { syncUItoParam } from '../ui-utils.js';
import { scheduleUndoSnapshot } from '../history.js';
import { textureFoldActive } from '../fold.js';
import { filterTerrainRow } from './filter-terrain.js';

// Top-level FILTER-panel knobs that live OUTSIDE the per-filter tweaks schema
// (their controls are hardcoded HTML in the outer .panel-body, not in the
// dynamic Edit-Filter sub-panel). Reset-all should also revert these or the
// user is left with stale values after clicking "Reset all". See BUG-03.
// The five SHARED sliders (core/noise/index.js FILTER_SHARED_KEYS) go back to
// the filter's own declared best (resetFilterShared); the rest to DEFAULT.
const OUTER_FILTER_KEYS = [
  'textureSymmetry', // TERRAIN TEXTURE > Texture Symmetry (core/fold.js): back to 'Same as shape'
  'detailDensityRespectSymmetry',
];

/** The entry type of a 'symmetryFree' row (the header above). */
export const SYMMETRY_FREE = 'symmetryFree';

// Module-private references resolved by bindTweaksUI().
let _panelEl       = null;
let _bodyEl        = null;
let _resetBtnEl    = null;
let _terrainEl     = null; // the Filter Terrain row's slot (TERRAIN TEXTURE, under Texture Strength)
// The app's ONE number stepper (main/stepper-steps.js attachNumberSteppers, handed in by the host): run on the rows after
// every render, so a row drawn on a filter pick has the same [-] [+] as the rows drawn at start-up and as its static siblings.
let _attachSteppers = null;
let _getFilterId   = null;
let _onChange      = null;
// How a reset writes an outer-panel key: the host's applyParam (main.js: the value, its fields AND its panel's own sync --
// the Relief buttons), else the value and its fields.
let _applyParam    = (key, value) => { updateP(key, value); syncUItoParam(key, value); };

/** Read the live override for (filterId, key), or undefined. */
function readOverride(filterId, key) {
  const bucket = P.filterTweaks && P.filterTweaks[filterId];
  return bucket ? bucket[key] : undefined;
}

/** Write a value into the live state and notify the host. The session
 *  save mirrors what updateP() does for top-level params -- without it,
 *  filter tweaks would only survive as long as the current process; a
 *  slider row writes on every tick, so it is the coalesced one
 *  (state.js SESSION_SAVE). */
function writeOverride(filterId, key, value) {
  if (!P.filterTweaks) P.filterTweaks = {};
  if (!P.filterTweaks[filterId]) P.filterTweaks[filterId] = {};
  P.filterTweaks[filterId][key] = value;
  scheduleSessionSave();
  if (_onChange) _onChange();
}

/** 2026-10-10: a control that is not a slider row (first written for the photo layer's checkbox / rotation steps, removed
 *  with the photo 2026-11-23) writes a tweak the same way a row does -- one undo step. */
export function setTweak(filterId, key, value) {
  writeOverride(filterId, key, value);
  scheduleUndoSnapshot(`filterTweak:${filterId}:${key}`);
}

/** Drop a single key (revert to schema default). */
export function resetOneTweak(filterId, key) {
  const bucket = P.filterTweaks && P.filterTweaks[filterId];
  if (!bucket) return;
  delete bucket[key];
  // If the bucket is empty, drop the parent key too — keeps state tidy.
  if (Object.keys(bucket).length === 0) delete P.filterTweaks[filterId];
  saveLastSession();
  if (_onChange) _onChange();
  scheduleUndoSnapshot(`filterTweak:${filterId}:${key}`);
}

/** Drop every override for a filter (revert all to schema defaults).
 *  Also resets the outer-panel "Fine Scale / Detail Coverage / Empty Zone
 *  Detail / Detail Respects Symmetry" controls, which the user reasonably
 *  expects "Reset all" to cover even though they're hardcoded outside the
 *  dynamic Edit-Filter rows. See BUG-03. */
export function resetAllTweaks(filterId) {
  // Reset the per-filter overrides (Edit-Filter sub-panel rows).
  if (P.filterTweaks) delete P.filterTweaks[filterId];

  // Fred 2026-12-26 ("A but with a reset filter"): the five shared sliders back to THIS filter's declared best, its
  // remembered entry forgotten.
  resetFilterShared(filterId, _applyParam);

  // Reset the other outer-panel FILTER knobs to their DEFAULT values, and push
  // the change through to both state and DOM controls so the UI reflects it.
  for (const key of OUTER_FILTER_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT, key)) continue;
    _applyParam(key, DEFAULT[key]);
  }

  saveLastSession();
  if (_onChange) _onChange();
  scheduleUndoSnapshot(`filterTweaksReset:${filterId}`);
}

/**
 * SHARED SLIDERS PER FILTER (Fred 2026-12-26, "each filter dictates its slider settings", option "A but with a reset
 * filter"): TERRAIN TEXTURE's five shared sliders (core/noise/index.js FILTER_SHARED_KEYS) follow the filter.
 *
 * switchFilterShared(fromId, toId, apply) -- a USER pick of another filter (main/param-manager.js applyParam, the one
 * noiseType change path every control takes: the Edit Filter select, the ESP panel driving it): the five as they are now
 * are remembered under the filter left (P.filterShared[fromId], saved with the board), then the new filter's remembered
 * values are applied; a filter not visited yet in this board keeps the five as they are (Fred: "use my own value within
 * a file"). Its declared best (filterSharedBest: its `shared`, DEFAULT for a key it leaves out) is applied by Reset all
 * and by a New project (newSharedForBoard). `apply`
 * writes one key (the host's applyParam without a rebuild: the pick's own rebuild covers them, and its undo step).
 * A load / session restore / undo never calls it: they write P directly.
 *
 * resetFilterShared(filterId, apply) -- the Edit Filter's Reset all: the five back to the filter's declared best, its
 * remembered entry forgotten.
 *
 * P.filterShared is replaced, never mutated in place (P starts as a shallow copy of DEFAULT: an in-place write would
 * write DEFAULT's own {}).
 */
const sharedNow = () => Object.fromEntries(FILTER_SHARED_KEYS.map((k) => [k, P[k]]));

export function switchFilterShared(fromId, toId, apply) {
  P.filterShared = { ...(P.filterShared || {}), [fromId]: sharedNow() };
  // Fred 2026-12-26 ("use my own value within a file, reset to default in a new file"): a filter not visited yet in
  // this board keeps the user's values as they are; only one visited before gets its own remembered values back.
  // The declared best is for Reset all and a New project (main/cloud-project-manager.js newProject).
  const next = P.filterShared[toId];
  if (!next) return;
  for (const k of FILTER_SHARED_KEYS) if (k in next) apply(k, next[k]);
}

export function resetFilterShared(filterId, apply) {
  if (P.filterShared && Object.prototype.hasOwnProperty.call(P.filterShared, filterId)) {
    const { [filterId]: _forgotten, ...rest } = P.filterShared;
    P.filterShared = rest;
  }
  const best = filterSharedBest(filterId, DEFAULT);
  for (const k of FILTER_SHARED_KEYS) apply(k, best[k]);
}

/**
 * Build a single tweak row: [label] [range slider] [number input] [↺]
 * Each control writes back to P.filterTweaks via writeOverride().
 */
export function buildRow(filterId, schema) {
  if (schema.type === SYMMETRY_FREE) return buildSymmetryFreeRow(filterId, schema);
  const { key, label, default: def, min, max, step, desc } = schema;
  const cur = readOverride(filterId, key);
  const value = (typeof cur === 'number') ? cur : def;

  const wrap = document.createElement('label');
  wrap.className = 'tweak-row';
  wrap.dataset.tweakKey = key;
  if (schema.tier) wrap.dataset.tier = schema.tier; // its own easy-mode tier, if declared (else the Edit Filter fold's: main/easy-mode.js)
  if (desc) wrap.title = desc;

  const lbl = document.createElement('span');
  lbl.textContent = label;
  wrap.appendChild(lbl);

  // Fred 2026-12-25 ("I also have 2 types of slider here, should be one only"): the same slider + stepper row as
  // every other sidebar slider (the palette's own `.cad-slider-row` > `.cad-slider` + `.cad-stepper` width 75px,
  // e.g. the Anatomy Amount row just above these). This row's own reset sits on its label's line (layout-app.css
  // .tweak-row), so the slider keeps the Amount row's width: beside the stepper it was squeezed to nothing at 260 px.
  const sliderRow = document.createElement('div');
  sliderRow.className = 'cad-slider-row';

  const range = document.createElement('input');
  range.type = 'range';
  range.className = 'cad-slider';
  range.min = String(min);
  range.max = String(max);
  range.step = String(step);
  range.value = String(value);

  const num = document.createElement('input');
  num.type = 'number';
  num.min = String(min);
  num.max = String(max);
  num.step = String(step);
  num.value = String(value);

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'tweak-reset';
  reset.title = `Reset to default (${def})`;
  reset.textContent = '↺';

  // Slider/number stay in sync; either one writes back.
  const apply = (raw) => {
    let v = parseFloat(raw);
    if (!Number.isFinite(v)) return;
    // Clamp into schema range — paranoia for direct number-input typing.
    v = Math.max(min, Math.min(max, v));
    range.value = String(v);
    num.value = String(v);
    writeOverride(filterId, key, v);
    // Visual "modified" hint when value diverges from default.
    wrap.classList.toggle('tweak-modified', Math.abs(v - def) > 1e-9);
  };

  range.addEventListener('input', (e) => apply(e.target.value));
  num.addEventListener('input', (e) => apply(e.target.value));
  num.addEventListener('change', (e) => {
    apply(e.target.value);
    scheduleUndoSnapshot(`filterTweak:${filterId}:${key}`);
  });
  // UX-UNDO: range inputs never fire 'change' from num's own listener
  // above (they're separate elements) — the slider's OWN release needs
  // its own commit hook, same "input live, change commits" split as
  // every other sidebar slider.
  range.addEventListener('change', (e) => {
    apply(e.target.value);
    scheduleUndoSnapshot(`filterTweak:${filterId}:${key}`);
  });

  reset.addEventListener('click', () => {
    resetOneTweak(filterId, key);
    range.value = String(def);
    num.value = String(def);
    wrap.classList.remove('tweak-modified');
  });

  // Initial modified state.
  if (typeof cur === 'number' && Math.abs(cur - def) > 1e-9) {
    wrap.classList.add('tweak-modified');
  }

  // the stepper box main/ui-bindings.js attachNumberSteppers fills with its - / + (it adds them to a wrapper it finds)
  const stepper = document.createElement('div');
  stepper.className = 'cad-stepper';
  stepper.style.width = '75px';
  stepper.appendChild(num);

  sliderRow.appendChild(range);
  sliderRow.appendChild(stepper);
  wrap.appendChild(reset); // after the label span: [label ... reset] / [slider stepper]
  wrap.appendChild(sliderRow);

  return wrap;
}

/** A 'symmetryFree' entry's row: a checkbox with its label -- the look of the sidebar's other checkbox rows
 *  (main/control-groups.js toggleRow: label.ck-toggle.control-toggle) -- hidden while the texture is not folded. Its value is
 *  a boolean in P.filterTweaks like any row's; a click is one undo step (setTweak). */
function buildSymmetryFreeRow(filterId, schema) {
  const { key, label, default: def, desc } = schema;
  const cur = readOverride(filterId, key);
  const wrap = document.createElement('div');
  wrap.className = 'tweak-row-check';
  wrap.dataset.tweakKey = key;
  wrap.dataset.tweakType = SYMMETRY_FREE;
  if (schema.tier) wrap.dataset.tier = schema.tier; // as buildRow
  wrap.hidden = !textureFoldActive(P);
  if (desc) wrap.title = desc;
  const lab = document.createElement('label');
  lab.className = 'ck-toggle control-toggle';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = typeof cur === 'boolean' ? cur : !!def;
  box.addEventListener('change', () => setTweak(filterId, key, box.checked));
  lab.append(box, document.createTextNode(label));
  wrap.appendChild(lab);
  return wrap;
}

// F34 item 1 (Fred: "show the photo's effect params inside the Photo tab
// too... reuse the same generic Edit Filter control rendering, not a
// copy"): a SECOND (or third, ...) place the same schema renders into.
// Row-level behavior (writeOverride, reset) is unchanged either way -- it's
// the same buildRow() writing to the same P.filterTweaks[filterId], so
// editing a slider in one location updates the other the next time either
// one re-renders (both are re-rendered together below).
const _secondaryTargets = []; // [{ panelEl, bodyEl }]

/** Register an additional {panelEl, bodyEl} pair to keep in sync with the
 * primary one (bindTweaksUI's own). Render-only -- no separate "Reset all"
 * button; use the primary one for that. Call BEFORE the next
 * renderTweaksPanel() so it isn't left stale. */
export function registerTweaksTarget(panelEl, bodyEl) {
  if (bodyEl) _secondaryTargets.push({ panelEl, bodyEl });
}

function _allTargets() {
  const targets = _secondaryTargets.slice();
  if (_bodyEl) targets.unshift({ panelEl: _panelEl, bodyEl: _bodyEl });
  return targets;
}

/**
 * Populate EVERY registered panel body for a given filter (the primary one
 * from bindTweaksUI, plus any registerTweaksTarget() ones). Hides a target's
 * own wrapping panelEl if the filter declares no tweaks (skipped for a
 * target with no panelEl -- e.g. a plain section with no collapsible header
 * of its own -- or one marked data-tweaks-keep-shown).
 */
export function renderTweaksPanel(filterId) {
  const schema = NoiseTweaks[filterId] ?? [];
  if (_terrainEl) { // the filter's Filter Terrain row: the same row builder, from the filter's terrain declaration
    _terrainEl.innerHTML = '';
    _terrainEl.appendChild(buildRow(filterId, filterTerrainRow(filterId)));
    if (_attachSteppers) _attachSteppers(_terrainEl);
  }
  for (const { panelEl, bodyEl } of _allTargets()) {
    bodyEl.innerHTML = '';
    if (schema.length === 0) {
      // a panel marked data-tweaks-keep-shown holds other rows too
      if (panelEl && !panelEl.hasAttribute('data-tweaks-keep-shown')) panelEl.style.display = 'none';
      continue;
    }
    if (panelEl) panelEl.style.display = '';
    for (const t of schema) bodyEl.appendChild(buildRow(filterId, t));
    if (_attachSteppers) _attachSteppers(bodyEl);
  }
}

/**
 * One-time setup. Called from main.js after DOMContentLoaded.
 *
 * @param {object} cfg
 * @param {HTMLElement} cfg.panelEl              — wrapping .panel-sub
 * @param {HTMLElement} cfg.bodyEl               — .panel-body that holds rows
 * @param {HTMLElement} cfg.resetBtnEl           — "Reset all" button
 * @param {() => string} cfg.getActiveFilterId   — returns the current noiseType
 * @param {() => void}   cfg.onChange            — called on any value change
 * @param {HTMLElement} [cfg.terrainEl]          — the Filter Terrain row's slot (core/noise/filter-terrain.js)
 * @param {(root: HTMLElement) => void} [cfg.attachSteppers] — adds the app's - / + to the number boxes under `root`
 * @param {(key, value) => void} [cfg.applyParam] — how Reset all writes an outer-panel key (main.js: applyParam, no rebuild)
 */
export function bindTweaksUI({ panelEl, bodyEl, resetBtnEl, getActiveFilterId, onChange, applyParam, terrainEl, attachSteppers }) {
  if (applyParam) _applyParam = applyParam;
  _panelEl     = panelEl;
  _bodyEl      = bodyEl;
  _resetBtnEl  = resetBtnEl;
  _terrainEl   = terrainEl || null;
  _attachSteppers = attachSteppers || null;
  _getFilterId = getActiveFilterId;
  _onChange    = onChange;

  if (_resetBtnEl) {
    _resetBtnEl.addEventListener('click', (e) => {
      // Don't bubble up into a panel-header collapse-toggle.
      e.stopPropagation();
      const id = _getFilterId();
      if (!id) return;
      resetAllTweaks(id);
      renderTweaksPanel(id);
    });
  }
}

/**
 * A New project's five shared sliders and memory (Fred 2026-12-26, "reset to default in a new file"): the starting
 * filter's declared best, and no remembered values. Written into the new board's snapshot by newProject.
 */
export function newSharedForBoard(snapP) {
  Object.assign(snapP, filterSharedBest(snapP.noiseType, DEFAULT));
  snapP.filterShared = {};
}
