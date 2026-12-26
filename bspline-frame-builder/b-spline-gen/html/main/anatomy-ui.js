/**
 * anatomy-ui.js -- the ANATOMY panel (Fred 2026-12-24 / 25, core/noise/anatomy.js; its own sidebar section since
 * 2026-12-25, main/sidebar-tabs.js). The style select (P.anatomy), the Amount (P.anatomyAmount) and the body sliders
 * (P.anatomySoftTissue .. P.anatomyBellyOffset) are plain P controls, bound by main/ui-bindings.js bindControls like any
 * other (core/state.js SLIDER_PAIRS: so the panel's Reset, the undo and the session save cover them). This file only
 *   - fills the select's options from ANATOMY_TYPES (an optgroup per ANATOMY_TYPE_GROUPS row: Anatomy, then Plant; None
 *     above them) and the panel's folding groups from ANATOMY_GROUPS (the sidebar's own
 *     sub-section: .panel-sub > .panel-header + .panel-body, folded by togglePanel), one row per slider -- the cad-slider
 *     pair (label, .cad-slider-row: range + .cad-stepper number), ids <key> / <key>Slider -- a row of type 'toggle' a
 *     checkbox (id <key>, P holds true / false) -- all before bindControls;
 *   - gives each chest-filter row a HOST beside it ([data-tweak-host="chest:<key>"]): on the Anatomical filter its own
 *     Soft Tissue .. Rib Angle render there (core/noise/tweaks-ui.js renderTweaksPanel), not in the Edit Filter -- one set;
 *   - shows what applies (ANATOMY_ROW_SHOWS / ANATOMY_GROUP_SHOWS): the style's rows while it is not None (a body: the
 *     body rows, a plant: the plant rows, each by its `styles`), a group while one of its rows shows; on the
 *     Anatomical filter its own sliders whatever the style (they shape that filter), the style's copy of them never.
 */
import { P } from '../core/state.js';
import { ANATOMY_TYPES, ANATOMY_TYPE_GROUPS, ANATOMY_CONTROLS, ANATOMY_AMOUNT_DEFAULT, ANATOMY_AMOUNT_MAX, ANATOMY_CHEST_FILTER, anatomyOf,
  controlApplies } from '../core/noise/anatomy.js';
import { TWEAK_HOST_ATTR, renderTweaksPanel } from '../core/noise/tweaks-ui.js';

/** The Amount, as a row like the others (0..ANATOMY_AMOUNT_MAX: Fred 2026-12-24 "0 to 2x"). */
const AMOUNT_ROW = Object.freeze({ key: 'anatomyAmount', id: 'amount', label: 'Amount', default: ANATOMY_AMOUNT_DEFAULT, min: 0,
  max: ANATOMY_AMOUNT_MAX, step: 0.05, desc: 'How far the filter\'s map takes the body (a plant: how high it stands); past 1 the body itself grows' });
const ROWS = Object.freeze(Object.fromEntries([AMOUNT_ROW, ...ANATOMY_CONTROLS].map((r) => [r.id, r])));
/** The panel's groups, in order (Fred 2026-12-25), each a folding sub-section of the rows it names (ANATOMY_CONTROLS ids). */
export const ANATOMY_GROUPS = Object.freeze([
  Object.freeze({ id: 'strength', label: 'Strength', rows: Object.freeze(['amount']) }),
  Object.freeze({ id: 'bones', label: 'Bones', rows: Object.freeze(['ribs', 'ribAngle', 'spine']) }),
  Object.freeze({ id: 'flesh', label: 'Flesh', rows: Object.freeze(['softTissue', 'abdomen', 'skinDetail']) }),
  Object.freeze({ id: 'position', label: 'Position', rows: Object.freeze(['bodyOffset', 'chestOffset', 'bellyOffset']) }),
  // the plant styles' groups (core/noise/leaf-veins.js PLANT_CONTROLS ids)
  Object.freeze({ id: 'veins', label: 'Veins', rows: Object.freeze(['midribPos', 'midribAngle', 'veinHeight', 'veinWidth', 'veinDensity', 'randomness']) }),
  Object.freeze({ id: 'cells', label: 'Cells', rows: Object.freeze(['cellSize', 'cellStrength', 'meshStrength']) }),
  Object.freeze({ id: 'follow', label: 'Follow', rows: Object.freeze(['followFrame', 'followHills', 'followAmount']) }),
]);

const styleOn = (p) => anatomyOf(p).id !== 'none';
const onChest = (p) => p.noiseType === ANATOMY_CHEST_FILTER;
const toggleOn = (p, key) => p[key] === true || p[key] === 1;
/** A style's row shows while the style is on and the row applies to it (its `styles`) and its toggle (`when`) is on --
 *  not a chest row on the Anatomical filter, where that filter's own slider (hosted beside it) is the one set. */
export const ANATOMY_ROW_SHOWS = (r, p) => styleOn(p) && controlApplies(r, p) && !(r.chestKey && onChest(p))
  && (!r.when || toggleOn(p, r.when));
/** A group shows while one of its rows does (the Amount: while the style is on) -- or, on the Anatomical filter, when it
 *  hosts that filter's own sliders. */
export const ANATOMY_GROUP_SHOWS = (g, p) =>
  g.rows.some((id) => (ROWS[id] === AMOUNT_ROW ? styleOn(p) : ANATOMY_ROW_SHOWS(ROWS[id], p)))
  || (onChest(p) && g.rows.some((id) => ROWS[id].chestKey));
/** The P keys whose write re-syncs the panel. */
export const ANATOMY_UI_KEYS = Object.freeze(['anatomy', 'noiseType', ...new Set(ANATOMY_CONTROLS.filter((r) => r.when).map((r) => r.when))]);

export function populateAnatomySelect(doc = document) {
  const sel = doc.getElementById('anatomy');
  if (!sel) return;
  const option = (t) => Object.assign(doc.createElement('option'), { value: t.id, textContent: t.label });
  sel.replaceChildren(
    ...ANATOMY_TYPES.filter((t) => !t.group).map(option),
    ...ANATOMY_TYPE_GROUPS.map((g) => {
      const og = Object.assign(doc.createElement('optgroup'), { label: g.label });
      og.append(...ANATOMY_TYPES.filter((t) => t.group === g.id).map(option));
      return og;
    }));
  sel.value = anatomyOf(P).id;
  populateAnatomyGroups(doc);
}

/** The groups and their rows, once (every row is there -- so the panel's Reset finds each key -- what does not apply hidden). */
function populateAnatomyGroups(doc) {
  const box = doc.querySelector('[data-anatomy-groups]');
  if (!box) return;
  const make = (tag, props = {}, data = {}) => { const e = Object.assign(doc.createElement(tag), props); Object.assign(e.dataset, data); return e; };
  const toggle = (r) => {
    const box = make('input', { type: 'checkbox', id: r.key, checked: typeof P[r.key] === 'boolean' ? P[r.key] : !!r.default });
    const lab = make('label', { className: 'ck-toggle anatomy-toggle', htmlFor: r.key });
    lab.append(box, doc.createTextNode(r.label));
    const wrap = make('div', { title: r.desc || '' }, { anatomyControl: r.key });
    wrap.append(lab);
    return [wrap];
  };
  const row = (r) => {
    if (r.type === 'toggle') return toggle(r);
    const value = String(typeof P[r.key] === 'number' ? P[r.key] : r.default);
    const range = { min: String(r.min), max: String(r.max), step: String(r.step), value };
    const stepper = make('div', { className: 'cad-stepper' });
    stepper.style.width = '75px';
    stepper.append(make('input', { type: 'number', id: r.key, ...range }));
    const pair = make('div', { className: 'cad-slider-row' });
    pair.style.marginBottom = '12px';
    pair.append(make('input', { type: 'range', id: `${r.key}Slider`, className: 'cad-slider', ...range }), stepper);
    const wrap = make('div', { title: r.desc || '' }, { anatomyControl: r.key });
    wrap.append(make('label', { className: 'cad-label', htmlFor: r.key, textContent: r.label }), pair);
    if (!r.chestKey) return [wrap];
    const host = make('div');
    host.setAttribute(TWEAK_HOST_ATTR, `${ANATOMY_CHEST_FILTER}:${r.chestKey}`);
    return [wrap, host];
  };
  box.replaceChildren(...ANATOMY_GROUPS.map((g) => {
    const head = make('div', { className: 'panel-header' });
    head.setAttribute('onclick', 'togglePanel(this)');
    head.append(make('span', { textContent: g.label }));
    const body = make('div', { className: 'panel-body' });
    body.append(...g.rows.flatMap((id) => row(ROWS[id])));
    const sub = make('div', { className: 'panel-sub' }, { anatomyGroup: g.id });
    sub.append(head, body);
    return sub;
  }));
}

export function syncAnatomyUI(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return;
  for (const g of ANATOMY_GROUPS) for (const n of doc.querySelectorAll(`[data-anatomy-group="${g.id}"]`)) n.hidden = !ANATOMY_GROUP_SHOWS(g, P);
  for (const r of Object.values(ROWS)) {
    const shows = r === AMOUNT_ROW ? styleOn(P) : ANATOMY_ROW_SHOWS(r, P);
    for (const n of doc.querySelectorAll(`[data-anatomy-control="${r.key}"]`)) n.hidden = !shows;
  }
  // the Anatomical filter's own rows in their hosts (an undo / a load restored P.filterTweaks; the filter changed)
  renderTweaksPanel(P.noiseType);
}
