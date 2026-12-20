/**
 * main/esp-panel-items.js -- the ESP panel's Palette role: a sidebar SECTION's real controls -> the board's items
 * (esp32-lab panel/SPEC.md section 5), GENERATED from the markup, never a hand-written list; and the way back: a
 * board value goes into the real control with the events a user's own hand causes (no second code path).
 * Loaded only while the "Connect ESP panel" setting is on (main/esp-panel-switch.js imports main/esp-panel.js lazily).
 *
 *   sectionControls(panel)       the section's controls, in page order (a range + its number field = ONE control)
 *   sectionItems(panel, ov)      those controls as board widgets, the user's overrides (ESP_PANEL_OVERRIDES) applied
 *   readControl(key) / writeControl(key, value, ev)   the adapter's get / set, by the control's id
 *
 * The user's overrides are ONE declared data structure, stored per device (localStorage, try/catch):
 *   { v: 1, sections: { 'panel-skeleton': { hidden: ['density'], order: ['peakShape', ...], as: { density: 'number' }, labels: { peakShape: 'Peak' } } } }
 * applied over the generated default: `hidden` leaves a control out, `order` puts the listed ones first (in that order,
 * the rest after them in page order), `as` shows a slider as a number field (or a number with a min and a max as a
 * slider), `labels` gives a control a SHORT label (over the generated one; empty = the generated one). A control the page no longer has is simply not there; nothing is rewritten.
 *
 * The items carry plain values (min / max / step / label ...). The client (Palette 0.18) also takes a function or
 * {bind} for those, sent with `set` without a new layout: room for a later "learn" knob, not used in v1.
 */
export const ESP_PANEL_OVERRIDES_KEY = 'bspline.espPanel.overrides';
export const ESP_PANEL_OVERRIDES_VERSION = 1;

const num = (v) => { if (v === null || v === undefined || v === '') return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; };
/** Decimals a step shows: '0.01' -> 2, '1' -> 0 ('any' / none -> 2). */
export const decimalsOf = (step) => {
  const s = String(step ?? '').trim();
  if (!s || s === 'any') return 2;
  const m = s.match(/e-(\d+)$/i);
  if (m) return Number(m[1]);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
};
const isInput = (el, type) => el.tagName === 'INPUT' && el.type === type;
/** A number field: type="number", or one core/formula-field.js switched to text (it keeps data-formula-orig-type). */
export const isNumberField = (el) => el.tagName === 'INPUT' && (el.type === 'number' || (el.type === 'text' && el.dataset.formulaOrigType === 'number'));
/** The range a number field is paired with (main/ui-bindings.js syncPair: both in one .cad-slider-row). */
export const pairedRange = (el) => el.closest('.cad-slider-row')?.querySelector('input[type="range"]') || null;
/** The number field a range is paired with, or null (a bare range). */
export const rangePartner = (range) => [...(range.closest('.cad-slider-row')?.querySelectorAll('input') || [])].find((i) => i !== range && isNumberField(i)) || null;

/** DECLARED: which control becomes which board widget (first match wins). The generator reads only this table;
 *  buttons, pickers (main/icon-select.js hides its <select>) and anything not listed are left out (v1). */
export const CONTROL_WIDGETS = Object.freeze([
  Object.freeze({ kind: 'slider', match: (el) => isInput(el, 'range'),
    widget: (el) => ({ type: 'slider', min: num(el.min) ?? 0, max: num(el.max) ?? 100, step: num(el.step) ?? 1, decimals: decimalsOf(el.step || 1) }) }),
  Object.freeze({ kind: 'toggle', match: (el) => isInput(el, 'checkbox'), widget: () => ({ type: 'toggle' }) }),
  Object.freeze({ kind: 'select', match: (el) => el.tagName === 'SELECT',
    widget: (el) => ({ type: 'select', inline: true, options: [...el.options].map((o) => ({ id: o.value, label: o.textContent.replace(/\s+/g, ' ').trim() })) }) }),
  Object.freeze({ kind: 'number', match: isNumberField,
    widget: (el) => {
      const w = { type: 'number', inline: true, step: num(el.step) ?? 1, decimals: decimalsOf(el.step || 1) };
      if (num(el.min) !== undefined) w.min = num(el.min);
      if (num(el.max) !== undefined) w.max = num(el.max);
      return w;
    } }),
]);
const ruleOf = (el) => CONTROL_WIDGETS.find((r) => r.match(el)) || null;

/** Shown on the page? Attribute / class / inline-style walk up to `root` (what the app toggles), then the browser's
 *  own checkVisibility where there is layout (a test DOM has none: the walk alone decides there). */
export function isShown(el, root) {
  for (let n = el; n && n !== root; n = n.parentElement) {
    if (n.hidden || n.classList?.contains('hidden') || n.style?.display === 'none') return false;
  }
  if (typeof el.checkVisibility === 'function' && typeof root?.checkVisibility === 'function' && root.getClientRects?.().length) {
    try { return el.checkVisibility(); } catch (_) { return true; }
  }
  return true;
}

const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
/** A label's own words: its text nodes (not its hint span); a label that only wraps (a checkbox row) -> all its text. */
function labelText(lab) {
  const own = clean([...lab.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
  if (own) return own;
  const c = lab.cloneNode(true);
  c.querySelectorAll('input, select, textarea, button').forEach((n) => n.remove());
  return clean(c.textContent);
}

/** The words the sidebar shows for a control: label[for], a wrapping <label>, else the nearest label before it (up
 *  the tree, stopping at a sibling that holds other controls), else its title / aria-label / id. */
export function labelOf(el, root) {
  if (el.id) {
    const l = root.querySelector(`label[for="${el.id.replace(/["\\]/g, '\\$&')}"]`);
    if (l) return labelText(l);
  }
  const wrap = el.closest('label');
  if (wrap && root.contains(wrap)) { const t = labelText(wrap); if (t) return t; }
  for (let n = el; n && n !== root; n = n.parentElement) {
    for (let p = n.previousElementSibling; p; p = p.previousElementSibling) {
      if (p.matches('label, .cad-label')) { const t = labelText(p); if (t) return t; }
      if (p.querySelector('input, select, textarea')) return clean(el.getAttribute('aria-label') || el.title || el.id);
    }
  }
  return clean(el.getAttribute('aria-label') || el.title || el.id);
}

/** A section's (.panel) controls in page order: { key, kind, el (what a hand moves), label }. A range and its number
 *  field are one control, keyed by the number field's id (the param), moved by the range. Controls with no id have
 *  nothing stable to bind to and are left out (v1). `includeHidden`: rows the page hides right now too (Settings). */
export function sectionControls(panel, { includeHidden = false } = {}) {
  const body = panel?.querySelector(':scope > .panel-body') || panel;
  if (!body) return [];
  const out = [];
  for (const el of body.querySelectorAll('input, select')) {
    const rule = ruleOf(el);
    if (!rule || el.type === 'hidden') continue;
    let key = el.id;
    if (rule.kind === 'number' && pairedRange(el)) continue; // its range brings it
    if (rule.kind === 'slider') { const partner = rangePartner(el); if (partner?.id) key = partner.id; }
    if (!key) continue;
    if (!includeHidden && !isShown(el, body)) continue;
    out.push({ key, kind: rule.kind, el, label: labelOf(el, body) || key });
  }
  return out;
}

/** Controls -> board widgets (SPEC 5.2), each bound to its control's key. */
export const itemsOf = (controls) => controls.map((c) => ({ ...ruleOf(c.el).widget(c.el), id: c.key, label: c.label, bind: c.key }));

/** One item shown as the other kind (`as`): a slider as a number field keeps its min / max / step; a number field
 *  becomes a slider only when it has both a min and a max. */
function asKind(it, kind) {
  if (kind === 'number' && it.type === 'slider') return { ...it, type: 'number', inline: true };
  if (kind === 'slider' && it.type === 'number' && it.min !== undefined && it.max !== undefined) { const { inline, ...rest } = it; return { ...rest, type: 'slider' }; }
  return it;
}

/** The user's overrides for one section applied over the generated items (see the header). Pure. */
export function applyOverrides(items, ov) {
  if (!ov) return items;
  const hidden = new Set(ov.hidden || []);
  let out = items.filter((it) => !hidden.has(it.id));
  const order = (ov.order || []).filter((k) => out.some((it) => it.id === k));
  if (order.length) {
    const rank = new Map(order.map((k, i) => [k, i]));
    out = [...out.filter((it) => rank.has(it.id)).sort((a, b) => rank.get(a.id) - rank.get(b.id)), ...out.filter((it) => !rank.has(it.id))];
  }
  if (ov.as) out = out.map((it) => (ov.as[it.id] ? asKind(it, ov.as[it.id]) : it));
  return ov.labels ? out.map((it) => (ov.labels[it.id] ? { ...it, label: ov.labels[it.id] } : it)) : out;
}

/** A section's board items: generated from its shown controls, the user's overrides for it applied. */
export function sectionItems(panel, key, overrides) {
  return applyOverrides(itemsOf(sectionControls(panel)), overrides?.sections?.[key]);
}

// ---- the overrides, stored per device ----
export const emptyOverrides = () => ({ v: ESP_PANEL_OVERRIDES_VERSION, sections: {} });
function normalise(o) {
  const out = emptyOverrides();
  if (!o || typeof o !== 'object' || typeof o.sections !== 'object' || !o.sections) return out;
  for (const [k, s] of Object.entries(o.sections)) {
    if (!s || typeof s !== 'object') continue;
    const e = {};
    if (Array.isArray(s.hidden)) e.hidden = s.hidden.filter((x) => typeof x === 'string');
    if (Array.isArray(s.order)) e.order = s.order.filter((x) => typeof x === 'string');
    if (s.as && typeof s.as === 'object') e.as = { ...s.as };
    if (s.labels && typeof s.labels === 'object') {
      const l = Object.fromEntries(Object.entries(s.labels).filter(([, t]) => typeof t === 'string' && t.trim()).map(([id, t]) => [id, t.trim()]));
      if (Object.keys(l).length) e.labels = l;
    }
    out.sections[k] = e;
  }
  return out;
}
export function loadOverrides(storage = globalThis.localStorage) {
  try { const raw = storage?.getItem(ESP_PANEL_OVERRIDES_KEY); return raw ? normalise(JSON.parse(raw)) : emptyOverrides(); } catch (_) { return emptyOverrides(); }
}
export function saveOverrides(o, storage = globalThis.localStorage) {
  try { storage?.setItem(ESP_PANEL_OVERRIDES_KEY, JSON.stringify(normalise(o))); } catch (_) { /* not remembered */ }
}
const withSection = (o, key, fn) => { const n = normalise(o); n.sections[key] = fn({ ...(n.sections[key] || {}) }); return n; };
/** Show / hide one control of a section. Pure: a new overrides object. */
export const setControlHidden = (o, section, key, hide) => withSection(o, section, (s) => {
  const h = new Set(s.hidden || []);
  if (hide) h.add(key); else h.delete(key);
  return { ...s, hidden: [...h] };
});
/** Give one control a short board label (empty / blank = back to the generated one). Pure. */
export const setControlLabel = (o, section, key, text) => withSection(o, section, (s) => {
  const labels = { ...(s.labels || {}) };
  const t = String(text ?? '').trim();
  if (t) labels[key] = t; else delete labels[key];
  return { ...s, labels };
});
/** Move one control up (-1) or down (+1) among `keys` (the section's controls in their current board order). Pure. */
export const moveControl = (o, section, keys, key, delta) => withSection(o, section, (s) => {
  const order = [...keys];
  const i = order.indexOf(key), j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return s;
  [order[i], order[j]] = [order[j], order[i]];
  return { ...s, order };
});

// ---- the adapter's way into the real controls ----
/** The element a user's hand moves for a key: the range of a range + number pair, else the control itself. */
export function controlOf(key, doc = document) {
  const el = doc.getElementById(key);
  if (!el) return null;
  return { el, driver: (isNumberField(el) && pairedRange(el)) || el };
}

/** The control's current value: checkbox -> boolean, select -> option value, number / range -> number. */
export function readControl(key, doc = document) {
  const c = controlOf(key, doc);
  if (!c) return undefined;
  const { el, driver } = c;
  if (isInput(el, 'checkbox')) return el.checked;
  if (el.tagName === 'SELECT') return el.value;
  const v = Number.parseFloat(el.value);
  if (Number.isFinite(v)) return v;
  const d = Number.parseFloat(driver.value);
  return Number.isFinite(d) ? d : undefined;
}

/** A board value into the real control, as a hand does it: a checkbox is clicked (click -> input + change); anything
 *  else takes the value and gets 'input' (while dragging, ev.final === false, that is all) and on the final value
 *  'change' too -- the event the app commits on (one undo step, core/ui-utils.js bind). A disabled control is left
 *  alone (a hand cannot move it either). Returns whether it wrote. */
export function writeControl(key, value, ev = {}, doc = document) {
  const c = controlOf(key, doc);
  if (!c || c.driver.disabled) return false;
  const d = c.driver;
  const fire = (type) => d.dispatchEvent(new Event(type, { bubbles: true }));
  if (isInput(d, 'checkbox')) {
    if (d.checked !== !!value) d.click();
    return true;
  }
  const before = d.value;
  d.value = String(value);
  if (d.value !== before) fire('input');
  if (ev.final !== false) fire('change');
  return true;
}
