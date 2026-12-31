/**
 * main/esp-panel-items.js -- the ESP panel's Palette role: a part of the page's real controls (a sidebar SECTION, the
 * editor's tool row, the active tool's context-bar row, the editor's layer list) -> the board's items (esp32-lab
 * panel/SPEC.md section 5), GENERATED from the markup, never a hand-written list; and the way back: a board value or tap
 * goes into the real control with the events a user's own hand causes (no second code path).
 * Loaded only while the "Connect ESP panel" setting is on (main/esp-panel-switch.js imports main/esp-panel.js lazily).
 *
 *   controlsIn(root)             the controls under `root`, in page order (a range + its number field = ONE control)
 *   sectionControls(panel)       a sidebar section's controls (controlsIn its body)
 *   itemsOf(controls)            those controls as board widgets (CONTROL_WIDGETS)
 *   sectionItems(panel, key, ov) a section's items, the user's overrides (ESP_PANEL_OVERRIDES) applied
 *   readControl / writeControl / actControl   the adapter's get / set / run, by the control's key
 *
 * CONTROL_WIDGETS is the ONE declared mapping: which control becomes which board widget, how its value is read and
 * written, and what a tap on it does. A control is keyed by its id (a range + number pair: the number field's id); a
 * tool button with no id by its first data-* attribute (stableKey). Controls with nothing stable to bind to are left out.
 *
 * The user's overrides are ONE declared data structure, stored per device (localStorage, try/catch):
 *   { v: 4,
 *     sections: { 'panel-skeleton': { hidden: ['density'], order: ['peakShape', ...], as: { density: 'number' }, labels: { peakShape: 'Peak' } } },
 *     editor: { artwork: { tools: {...}, layers: {...}, options: { draw: {...} } } },      (keyed by editor tab and tool)
 *     rules: { editorOpen: 'layers' },         (what the board shows when: main/esp-panel-rules.js ESP_PANEL_RULES)
 *     pins: ['peakShape', 'hold.alt', ...],    (My controls, in order: main/esp-panel-pins.js; any control's key)
 *     hideInApp: { 'section:panel-band': true, sidebar: false },  (main/esp-panel-hide.js; absent = the row's defaultOn)
 *     home: ['btnRandomSeed', 'btnGlobalUndo', 'btnGlobalRedo'] }  (the board Home's actions, button ids in order:
 *                                              main/esp-panel-menu.js ESP_HOME_ACTIONS the default; [] = none) 
 * each entry applied over the generated default: `hidden` leaves a control out, `order` puts the listed ones first (in
 * that order, the rest after them in page order), `as` shows a slider as a number field (or a number with a min and a max
 * as a slider), `labels` gives a control a SHORT label (over the generated one; empty = the generated one). A control the
 * page no longer has is simply not there; nothing is rewritten. Older stored data is carried forward by
 * ESP_PANEL_OVERRIDES_MIGRATIONS (v1 -> v2 adds the empty editor and rules areas; v2 -> v3 the empty pins list and hide-in-app switches; v3 -> v4
 * Home's default actions; every entry kept). A pin whose control the page does not have now is skipped on the board, never dropped from here.
 *
 * The items carry plain values (min / max / step / label ...). The client also takes a function or {bind} for those,
 * sent with `set` without a new layout: room for a later "learn" knob, not used here.
 */
import { VECTOR_COLORS } from '../editor/editor-color.js';
import { isIconSelect, iconSelectOptions, pickIconSelect, isIconGrid } from './icon-select.js';
import { HELD_MODIFIERS, setHeldModifiers } from '../core/held-modifiers.js';
import { ESP_HOME_ACTIONS } from './esp-panel-menu.js';
import { emojiText } from '../core/noto-emoji.js';
import { rowMenuOf, runRowMenu, placeStackRows, rowMenuItems, rowSubject, stackItems, selectEditorRow, chipPicture } from './layer-stack.js';

export const ESP_PANEL_OVERRIDES_KEY = 'bspline.espPanel.overrides';
export const ESP_PANEL_OVERRIDES_VERSION = 4;
/** Home's actions when the user has not changed them (main/esp-panel-menu.js ESP_HOME_ACTIONS). */
export const defaultHome = () => ESP_HOME_ACTIONS.map((a) => a.id);
/** The board's events for a tap / hold / row on a generated item go to the adapter's run with this action. */
export const ESP_CONTROL_ACTION = 'control';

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
/** A text field the board shows as an `input` (it cannot type: the app asks on its own screen). */
const isTextField = (el) => el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && ['text', 'search'].includes(el.type) && !isNumberField(el));
/** The range a number field is paired with (main/ui-bindings.js syncPair: both in one .cad-slider-row). */
export const pairedRange = (el) => el.closest('.cad-slider-row')?.querySelector('input[type="range"]') || null;
/** The number field a range is paired with, or null (a bare range). */
export const rangePartner = (range) => [...(range.closest('.cad-slider-row')?.querySelectorAll('input') || [])].find((i) => i !== range && isNumberField(i)) || null;

const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
/** A button shown as chosen: the app's .active, or its aria-pressed / aria-selected. */
const isOn = (b) => !!b && (b.classList?.contains('active') || b.getAttribute?.('aria-pressed') === 'true' || b.getAttribute?.('aria-selected') === 'true');
const svgOf = (el) => { const s = el?.querySelector?.('svg'); return s ? s.outerHTML : null; };
/** A button's words: its aria-label, else its text, else its title (a tool's title cut before its shortcut / hint). */
// each candidate cleaned before the next is tried: an icon button's markup whitespace is no words
// emojiText: a Noto picture (core/noto-emoji.js) reads as its emoji character, as the glyph did before the swap
const buttonWords = (b) => clean(b.getAttribute('aria-label')) || clean(emojiText(b.querySelector('.ui-tab-label'))) || clean(emojiText(b))
  || clean(String(b.title || '').split(/\s+[—–]\s+|:\s/)[0].replace(/\s*\([^)]*\)\s*$/, ''));

/** data-* attributes that never name one element (a shortcut letter, a tab strip's own tab id, a drawn-icon mark). */
const NOT_A_KEY = new Set(['data-key', 'data-tab', 'data-picto']);
/** The key of an element with nothing better: its id, else its first data-* attribute as a selector. */
export function stableKey(el) {
  if (!el || el.nodeType !== 1) return '';
  if (el.id) return el.id;
  for (const a of el.attributes) if (a.name.startsWith('data-') && !NOT_A_KEY.has(a.name) && a.value) return `[${a.name}="${a.value.replace(/["\\]/g, '\\$&')}"]`;
  return '';
}
const byKey = (key, doc) => {
  if (!key) return null;
  if (key.startsWith('[')) { try { return doc.querySelector(key); } catch (_) { return null; } }
  return doc.getElementById(key);
};

// ---- the segmented choices (a row of buttons, one chosen) ----
const CHOICE = '.relief-toggle, .segmented-group, [role="group"]';
const choiceButtons = (g) => [...g.children].filter((b) => b.tagName === 'BUTTON');
const isChoice = (el) => el.matches(CHOICE) && choiceButtons(el).length >= 2;
/** A choice's key: its id, else its parent's when that parent holds this choice alone (the Style group's segmented row). */
const choiceKey = (g) => {
  if (g.id) return g.id;
  const p = g.parentElement;
  return p?.id && p.querySelectorAll(`input, select, textarea, ${CHOICE}`).length === 1 ? p.id : '';
};
const optionKey = (b, i) => stableKey(b) || `#${i}`;
const optionOf = (b, i) => {
  const o = { id: optionKey(b, i), label: buttonWords(b) || `${i + 1}` };
  return o;
};

// ---- the pickers (main/icon-select.js): a hidden <select> behind an icon chip, or a grid of option buttons ----
/** The picker chip's wrap of a select picker (what shows on the page; the select is hidden). */
const selectPickerWrap = (sel) => { const host = sel.closest('.cad-nested-input') || sel; const w = host.nextElementSibling; return w?.classList.contains('icon-select') ? w : sel.parentElement; };
const gridOptions = (grid) => [...grid.querySelectorAll('button')];
const gridKey = (grid) => grid.id || grid.parentElement?.id || grid.parentElement?.querySelector(':scope > .icon-select-button')?.id || '';

/** The board cannot type: a text is asked for on the app's screen. ONE function, given to the client too (its `input`
 *  widgets' askText, main/esp-panel.js), so the board's Rename and its text fields ask the same way (the client's own
 *  default: the browser's prompt). */
export const askText = (label, now = '') => Promise.resolve(globalThis.prompt?.(label, now) ?? null);

// ---- the editor's layer list (main/layer-stack.js, its editor view): a row per feature / inner layer, and the Thicken line
// (owner 2026-12-21, "anything that we can click can go in the board"): each row's ⋯ menu (layer-stack.js rowMenuOf: the
// same EDITOR_ROW_MENU entries; a toggle's state in its label, as the board's row menu has no tick), Move up / Move down
// (the list's `reorder`: the drag's own path, never past the fixed rows -- they come `locked`)
const layerRows = (list) => [...list.querySelectorAll('[data-ed-select], .ed-stack-line .ed-stack-name')];
const rowKeyOf = (pick) => ({ key: pick.dataset.edSelect ?? pick.closest('[data-stack-key]')?.dataset.stackKey ?? null, sub: pick.dataset.edSub ?? null });
const boardMenuLabel = (m) => (m.on === undefined ? m.label : `${m.label}: ${m.on ? 'on' : 'off'}`);
const indentOf = (pick) => (pick.closest('.ed-stack-sub') ? 1 : 0);
const isFixedRow = (pick) => !!pick.closest('[data-stack-fixed]');
/** The board's reorder (SPEC: Move up / Move down, and the finger drag): row `at` -- with its deeper rows, a feature's inner
 *  layers -- lands at index `to` of the new order. A main row: the main rows' new order through the drag's own path
 *  (placeStackRows); an inner row: its own Move up / Move down entries, step by step, inside its feature. Refused (null,
 *  nothing changes): a fixed row, a row put above one, an inner row taken out of its feature. */
function reorderLayerRow(picks, at, to) {
  const pick = picks[at];
  let end = at + 1;
  while (end < picks.length && indentOf(picks[end]) > indentOf(pick)) end++;
  const block = picks.slice(at, end), rest = [...picks.slice(0, at), ...picks.slice(end)];
  const t = Math.max(0, Math.min(rest.length, Math.round(to)));
  const order = [...rest.slice(0, t), ...block, ...rest.slice(t)];
  if (isFixedRow(pick) || order.every((p, i) => p === picks[i])) return null;
  const firstFree = order.findIndex((p) => !isFixedRow(p));
  if (order.slice(firstFree).some(isFixedRow)) return null; // the fixed rows stay on top (the drag passes none either)
  const { key, sub } = rowKeyOf(pick);
  if (sub == null) return placeStackRows(order.filter((p) => indentOf(p) === 0 && !isFixedRow(p)).map((p) => rowKeyOf(p).key));
  const sibs = (list) => list.filter((p) => indentOf(p) > 0 && rowKeyOf(p).key === key);
  const head = order.slice(0, order.indexOf(pick)).reverse().find((p) => indentOf(p) === 0);
  if (!head || rowKeyOf(head).key !== key) return null; // out of its feature
  const steps = sibs(order).indexOf(pick) - sibs(picks).indexOf(pick), id = steps < 0 ? 'up' : 'down';
  return (async () => {
    for (let n = 0; n < Math.abs(steps); n++) {
      if (!rowMenuItems(rowSubject(stackItems().find((i) => i.key === key), sub)).some((m) => m.id === id)) break;
      await runRowMenu(key, sub, id, askText);
    }
    return true;
  })();
}
/** A row's eye (EDITOR_ROW_EYE): the button beside its pick button. */
const layerEye = (pick) => (pick.closest('.ed-stack-sub, .layer-card-head') || pick.parentElement)?.querySelector(':scope > [data-ed-eye]') || null;
function readLayerList(list) {
  const rows = [];
  let selected = null;
  for (const pick of layerRows(list)) {
    const id = pick.id || stableKey(pick);
    if (!id) continue;
    const r = { id, label: clean(emojiText(pick.querySelector('.layer-card-title, .ed-stack-sub-name')) || pick.title || emojiText(pick)) || id };
    const detail = clean(emojiText(pick.querySelector('.layer-card-type')));
    if (detail) r.detail = detail;
    if (pick.closest('.ed-stack-sub')) r.indent = 1;
    if (pick.closest('[data-stack-fixed]')) r.locked = true; // a fixed row never moves (the drag passes none either)
    const { key, sub } = rowKeyOf(pick);
    const menu = key ? rowMenuOf(key, sub).map((m) => ({ id: m.id, label: boardMenuLabel(m) })) : [];
    if (menu.length) r.menu = menu;
    const pic = key ? chipPicture(key, sub) : {}; // the row's own picture (layer-stack.js chipPicture: the chip the sidebar draws)
    if (pic.svg) { r.svg = pic.svg; if (pic.color) r.iconColor = pic.color; }
    const eye = layerEye(pick);
    if (eye) r.toggle = eye.getAttribute('aria-pressed') === 'true';
    if (pick.getAttribute('aria-pressed') === 'true') selected = id;
    rows.push(r);
  }
  return { rows, selected };
}

// ---- the held modifiers (Alt / Shift: core/held-modifiers.js), held while the board's button is down ----
const ESP_HOLDER = 'esp-panel';
const _held = new Set(); // the event keys the board holds now
const holdKey = (m) => `hold.${m.id}`;
const heldDecl = (key) => HELD_MODIFIERS.find((m) => holdKey(m) === key) || null;
/** Let go of every modifier the board holds (the page changed, the link dropped, the panel stopped). */
export function releaseHeldModifiers() { _held.clear(); setHeldModifiers(ESP_HOLDER, []); }
/** The held modifiers as controls (kind 'momentary'): appended to the editor's Tools page. */
export const modifierControls = () => HELD_MODIFIERS.map((m) => ({ key: holdKey(m), kind: 'momentary', el: m, label: m.label }));

/** DECLARED: which control becomes which board widget (first match wins). The generator reads only this table.
 *  A row: kind, match(el), widget(el), and where the default does not fit: key(el) (default its id), label(el, root)
 *  (default labelOf), shownEl(el) (whose visibility counts), container (its children are its options: not walked),
 *  read(el) / write(el, value, ev) (default: the v1 number / checkbox / select ways), act(el, ev) (a tap, a hold, a row
 *  event: the item then carries action ESP_CONTROL_ACTION), lit (a button lit while read(el) is true), bound: false (no
 *  value bound), dom: false (not an element: the held modifiers). Plain buttons are not listed: they are left out. */
export const CONTROL_WIDGETS = Object.freeze([
  Object.freeze({ kind: 'momentary', dom: false, match: (x) => HELD_MODIFIERS.includes(x), bound: false,
    widget: (m) => ({ type: 'button', momentary: true, label: m.label }),
    act: (m, ev) => {
      if (ev.kind === 'down') _held.add(m.key); else if (ev.kind === 'up') _held.delete(m.key); else return;
      setHeldModifiers(ESP_HOLDER, [..._held]);
    } }),
  Object.freeze({ kind: 'slider', match: (el) => isInput(el, 'range'),
    widget: (el) => ({ type: 'slider', min: num(el.min) ?? 0, max: num(el.max) ?? 100, step: num(el.step) ?? 1, decimals: decimalsOf(el.step || 1) }) }),
  Object.freeze({ kind: 'toggle', match: (el) => isInput(el, 'checkbox'), widget: () => ({ type: 'toggle' }) }),
  // a picker over a <select> (main/icon-select.js mountIconSelect): its options with their icons as colour thumbnails
  Object.freeze({ kind: 'thumb', match: (el) => el.tagName === 'SELECT' && isIconSelect(el), shownEl: selectPickerWrap,
    widget: (el) => ({ type: 'select', picker: true, options: iconSelectOptions(el).map((o) => ({ id: o.value, label: o.label, ...(o.svg ? { thumb: o.svg } : {}) })) }),
    read: (el) => el.value,
    write: (el, value) => { pickIconSelect(el, String(value)); return true; } }),
  // a picker over option buttons (mountIconGrid: brick presets, patterns, accents, brush tips...): a tap = the tile's own click
  Object.freeze({ kind: 'thumbGrid', match: isIconGrid, container: true, key: gridKey, shownEl: (el) => el.parentElement,
    label: (el, root) => labelOf(el.parentElement, root) || clean(el.parentElement?.querySelector(':scope > .icon-select-button')?.title.split(':')[0]),
    widget: (el) => ({ type: 'select', picker: true, options: gridOptions(el).map((b, i) => { const o = optionOf(b, i); const svg = svgOf(b); return svg ? { ...o, thumb: svg } : o; }) }),
    read: (el) => { const i = gridOptions(el).findIndex(isOn); return i < 0 ? undefined : optionKey(gridOptions(el)[i], i); },
    write: (el, value) => { const bs = gridOptions(el); const b = bs.find((x, i) => optionKey(x, i) === String(value)); if (!b || b.disabled) return false; if (!isOn(b)) b.click(); return true; } }),
  Object.freeze({ kind: 'select', match: (el) => el.tagName === 'SELECT',
    widget: (el) => ({ type: 'select', inline: true, options: [...el.options].map((o) => ({ id: o.value, label: clean(o.textContent) })) }) }),
  // a colour input: the app's own colour palette (editor/editor-color.js VECTOR_COLORS, its picker's mosaic) as swatches
  Object.freeze({ kind: 'color', match: (el) => isInput(el, 'color'),
    widget: () => ({ type: 'select', picker: true, options: VECTOR_COLORS.flat().map((hex) => ({ id: hex, color: hex })) }),
    read: (el) => String(el.value || '').toLowerCase() }),
  Object.freeze({ kind: 'number', match: isNumberField,
    widget: (el) => {
      const w = { type: 'number', inline: true, step: num(el.step) ?? 1, decimals: decimalsOf(el.step || 1) };
      if (num(el.min) !== undefined) w.min = num(el.min);
      if (num(el.max) !== undefined) w.max = num(el.max);
      return w;
    } }),
  Object.freeze({ kind: 'input', match: isTextField, widget: (el) => ({ type: 'input', inline: true, ...(el.placeholder ? { hint: el.placeholder } : {}) }),
    read: (el) => el.value }),
  // a row of buttons, one chosen (.relief-toggle, a segmented group): a choice; a pick = that button's own click
  Object.freeze({ kind: 'choice', match: isChoice, container: true, key: choiceKey,
    widget: (el) => { const bs = choiceButtons(el); return { type: 'select', ...(bs.length > 4 ? { picker: true } : { inline: true }), options: bs.map(optionOf) }; },
    read: (el) => { const bs = choiceButtons(el); const i = bs.findIndex(isOn); return i < 0 ? undefined : optionKey(bs[i], i); },
    write: (el, value) => { const bs = choiceButtons(el); const b = bs.find((x, i) => optionKey(x, i) === String(value)); if (!b || b.disabled) return false; if (!isOn(b)) b.click(); return true; } }),
  // an editor tool button (Vector / Lattice / Pixel's .tool-btn, Brick's tab strip): lit while active, a tap = its click
  Object.freeze({ kind: 'tool', match: (el) => el.tagName === 'BUTTON' && (el.classList.contains('tool-btn') || (el.classList.contains('ui-tab') && el.getAttribute('role') === 'tab')),
    key: stableKey, label: (el) => buttonWords(el), bound: false, lit: true,
    widget: (el) => { const svg = svgOf(el); return { type: 'button', toggle: true, ...(svg ? { svg } : {}) }; },
    read: (el) => isOn(el),
    act: (el, ev) => { if (ev.kind === 'tap' && !el.disabled) el.click(); } }),
  // the editor's layer list: a row per feature (an inner layer indented), its eye as the row's switch
  Object.freeze({ kind: 'list', match: (el) => el.classList.contains('ed-stack-list'), container: true,
    label: (el) => clean(el.getAttribute('aria-label')) || 'Layers',
    widget: () => ({ type: 'list', reorder: true }),
    read: readLayerList,
    act: (el, ev) => {
      const rows = layerRows(el), at = rows.findIndex((p) => (p.id || stableKey(p)) === ev.row), pick = rows[at];
      if (!pick) return;
      const { key, sub } = rowKeyOf(pick);
      // a pick: the row selected through the editor list's own select (layer-stack.js selectEditorRow), never the row's click
      // -- on a phone the list is folded and a click there only unfolds it (EDITOR_STACK_LAYOUTS fold: 'tap it to unfold'), so
      // the board's tap selected nothing (owner 2026-12-22: "some layers dont go to their setting on phone when i tap them")
      if (ev.kind === 'select') { if (pick.dataset.edSelect != null) return selectEditorRow(key, sub); }
      else if (ev.kind === 'toggle') { const eye = layerEye(pick); if (eye && (eye.getAttribute('aria-pressed') === 'true') !== !!ev.value) eye.click(); }
      else if (ev.kind === 'menu') return runRowMenu(key, sub, String(ev.item), askText);
      else if (ev.kind === 'reorder' && Number.isFinite(+ev.to)) return reorderLayerRow(rows, at, +ev.to);
    } }),
]);
const ruleOf = (el) => {
  const dom = !!el && el.nodeType === 1;
  return CONTROL_WIDGETS.find((r) => (r.dom === false ? r.match(el) : dom && r.match(el))) || null;
};

/** Shown on the page? Attribute / class / inline-style walk up to `root` (what the app toggles), then the browser's
 *  own checkVisibility where there is layout (a test DOM has none: the walk alone decides there). `reveal`: a selector of
 *  boxes counted as shown although folded (a context-bar row's '⋯' sheet: the board has the room). */
export function isShown(el, root, reveal = null) {
  const opened = reveal ? el.closest?.(reveal) : null;
  for (let n = el; n && n !== root; n = n.parentElement) {
    if (n === opened) continue;
    if (n.hidden || n.classList?.contains('hidden') || n.style?.display === 'none') return false;
  }
  if (!opened && typeof el.checkVisibility === 'function' && typeof root?.checkVisibility === 'function' && root.getClientRects?.().length) {
    try { return el.checkVisibility(); } catch (_) { return true; }
  }
  return true;
}

/** A node's own text nodes joined by ' ' (as before the Noto swap). core/noto-emoji.js turns one text node into a
 *  span.noto-emoji-run (words + pictures: read as that text) or bare pictures (read as their emoji, glued together). */
function ownText(node) {
  let s = '', prev = null; // the last piece: 'text' | 'img' | 'gap' (an element between)
  for (const n of node.childNodes) {
    const img = n.nodeType === 1 && n.tagName === 'IMG' && n.classList.contains('noto-emoji');
    const run = n.nodeType === 1 && n.classList.contains('noto-emoji-run');
    if (n.nodeType !== 3 && !img && !run) { if (prev) prev = 'gap'; continue; }
    if (prev === 'gap' || (prev === 'text' && !img)) s += ' ';
    s += emojiText(n);
    prev = img ? 'img' : 'text';
  }
  return s;
}
/** A label's own words: its text nodes (not its hint span); a label that only wraps (a checkbox row) -> all its text. */
function labelText(lab) {
  const own = clean(ownText(lab));
  if (own) return own;
  const c = lab.cloneNode(true);
  c.querySelectorAll('input, select, textarea, button').forEach((n) => n.remove());
  return clean(emojiText(c));
}
const LABELS = 'label, .cad-label, .tool-bar-label';

/** The words the page shows for a control: label[for], a wrapping <label>, else the nearest label before it (up the
 *  tree, stopping at a sibling that holds other controls), else its title / aria-label / id. */
export function labelOf(el, root) {
  if (!el) return '';
  if (el.id) {
    const l = root.querySelector(`label[for="${el.id.replace(/["\\]/g, '\\$&')}"]`);
    if (l) return labelText(l);
  }
  const wrap = el.closest('label');
  if (wrap && root.contains(wrap)) { const t = labelText(wrap); if (t) return t; }
  for (let n = el; n && n !== root; n = n.parentElement) {
    for (let p = n.previousElementSibling; p; p = p.previousElementSibling) {
      if (p.matches(LABELS)) { const t = labelText(p); if (t) return t; }
      if (p.querySelector('input, select, textarea')) return clean(el.getAttribute('aria-label') || el.title || el.id);
    }
  }
  return clean(el.getAttribute('aria-label') || el.title || el.id);
}

/** The controls under `root`, in page order: { key, kind, el (what a hand moves), label }. A range and its number field
 *  are one control, keyed by the number field's id (the param), moved by the range. A container control (a choice, a
 *  picker grid, the layer list) brings its own buttons. `includeHidden`: rows the page hides right now too (Settings).
 *  `reveal`: see isShown. */
export function controlsIn(root, { includeHidden = false, reveal = null } = {}) {
  if (!root) return [];
  const out = [];
  const seen = new Set();
  const visit = (el) => {
    const rule = ruleOf(el);
    if (rule && el.type !== 'hidden' && !(rule.kind === 'number' && pairedRange(el))) { // a paired number field: its range brings it
      let key = rule.key ? rule.key(el) : el.id;
      if (rule.kind === 'slider') { const partner = rangePartner(el); if (partner?.id) key = partner.id; }
      if (key && !seen.has(key) && (includeHidden || isShown(rule.shownEl ? rule.shownEl(el) || el : el, root, reveal))) {
        seen.add(key);
        out.push({ key, kind: rule.kind, el, label: (rule.label ? rule.label(el, root) : labelOf(el, root)) || key });
      }
      if (rule.container) return;
    }
    for (const c of el.children) visit(c);
  };
  for (const c of root.children) visit(c);
  return out;
}

/** A section's (.panel) controls in page order (controlsIn its body). */
export function sectionControls(panel, opts = {}) {
  const body = panel?.querySelector(':scope > .panel-body') || panel;
  return body ? controlsIn(body, opts) : [];
}

/** Controls -> board widgets (SPEC 5.2): a value bound to its control's key, a tap / hold / row event to its action. */
export const itemsOf = (controls) => controls.map((c) => {
  const rule = ruleOf(c.el);
  const it = { ...rule.widget(c.el), id: c.key, label: c.label };
  if (rule.bound !== false) it.bind = c.key;
  if (rule.act) it.action = ESP_CONTROL_ACTION;
  if (rule.lit) it.lit = c.key;
  return it;
});

/** One item shown as the other kind (`as`): a slider as a number field keeps its min / max / step; a number field
 *  becomes a slider only when it has both a min and a max. */
function asKind(it, kind) {
  if (kind === 'number' && it.type === 'slider') return { ...it, type: 'number', inline: true };
  if (kind === 'slider' && it.type === 'number' && it.min !== undefined && it.max !== undefined) { const { inline, ...rest } = it; return { ...rest, type: 'slider' }; }
  return it;
}

/** The user's overrides for one list of items applied over the generated items (see the header). Pure. */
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
  return applyOverrides(itemsOf(sectionControls(panel)), overridesAt(overrides, key));
}

// ---- the overrides, stored per device ----
/** DECLARED: how older stored overrides are carried forward, one version at a time (nothing is dropped). */
export const ESP_PANEL_OVERRIDES_MIGRATIONS = Object.freeze([
  Object.freeze({ id: 'v1-add-editor-and-rules', from: 1, run: (o) => ({ ...o, v: 2, editor: {}, rules: {} }) }),
  Object.freeze({ id: 'v2-add-pins-and-hide-in-app', from: 2, run: (o) => ({ ...o, v: 3, pins: [], hideInApp: {} }) }),
  Object.freeze({ id: 'v3-add-home-actions', from: 3, run: (o) => ({ ...o, v: 4, home: defaultHome() }) }),
]);
export const emptyOverrides = () => ({ v: ESP_PANEL_OVERRIDES_VERSION, sections: {}, editor: {}, rules: {}, pins: [], hideInApp: {}, home: defaultHome() });
/** The editor pages an editor tab's entry holds (keyed by tab, then by page; Tool options by tool). */
export const EDITOR_OVERRIDE_PAGES = Object.freeze(['tools', 'layers']);

function normaliseOne(s) {
  if (!s || typeof s !== 'object') return null;
  const e = {};
  if (Array.isArray(s.hidden)) e.hidden = s.hidden.filter((x) => typeof x === 'string');
  if (Array.isArray(s.order)) e.order = s.order.filter((x) => typeof x === 'string');
  if (s.as && typeof s.as === 'object') e.as = { ...s.as };
  if (s.labels && typeof s.labels === 'object') {
    const l = Object.fromEntries(Object.entries(s.labels).filter(([, t]) => typeof t === 'string' && t.trim()).map(([id, t]) => [id, t.trim()]));
    if (Object.keys(l).length) e.labels = l;
  }
  return e;
}
function migrate(o) {
  let x = o;
  for (let guard = 0; guard < 10 && (x.v ?? 1) < ESP_PANEL_OVERRIDES_VERSION; guard++) {
    const m = ESP_PANEL_OVERRIDES_MIGRATIONS.find((r) => r.from === (x.v ?? 1));
    if (!m) break;
    x = m.run(x);
  }
  return x;
}
function normalise(o) {
  const out = emptyOverrides();
  if (!o || typeof o !== 'object' || typeof o.sections !== 'object' || !o.sections) return out;
  const x = migrate(o);
  for (const [k, s] of Object.entries(x.sections || {})) { const e = normaliseOne(s); if (e) out.sections[k] = e; }
  for (const [tab, t] of Object.entries(x.editor && typeof x.editor === 'object' ? x.editor : {})) {
    if (!t || typeof t !== 'object') continue;
    const e = {};
    for (const page of EDITOR_OVERRIDE_PAGES) { const one = normaliseOne(t[page]); if (one) e[page] = one; }
    if (t.options && typeof t.options === 'object') {
      const opts = {};
      for (const [tool, s] of Object.entries(t.options)) { const one = normaliseOne(s); if (one) opts[tool] = one; }
      e.options = opts;
    }
    out.editor[tab] = e;
  }
  if (x.rules && typeof x.rules === 'object') for (const [id, page] of Object.entries(x.rules)) if (typeof page === 'string') out.rules[id] = page;
  if (Array.isArray(x.pins)) out.pins = [...new Set(x.pins.filter((k) => typeof k === 'string' && k))];
  // true and false both kept: an explicit off must beat a switch that defaults on (esp-panel-hide.js `defaultOn`)
  if (x.hideInApp && typeof x.hideInApp === 'object') for (const [id, on] of Object.entries(x.hideInApp)) if (typeof on === 'boolean') out.hideInApp[id] = on;
  if (Array.isArray(x.home)) out.home = [...new Set(x.home.filter((k) => typeof k === 'string' && k))];
  return out;
}
/** Where an entry lives: a section key (v1), or a path: ['editor', tab, 'tools' | 'layers'] / ['editor', tab, 'options', tool]. */
const pathOf = (where) => (Array.isArray(where) ? where : ['sections', where]);
/** The entry at `where`, or undefined. */
export function overridesAt(o, where) {
  let n = o;
  for (const k of pathOf(where)) { if (!n || typeof n !== 'object') return undefined; n = n[k]; }
  return n || undefined;
}
export function loadOverrides(storage = globalThis.localStorage) {
  try { const raw = storage?.getItem(ESP_PANEL_OVERRIDES_KEY); return raw ? normalise(JSON.parse(raw)) : emptyOverrides(); } catch (_) { return emptyOverrides(); }
}
export function saveOverrides(o, storage = globalThis.localStorage) {
  try { storage?.setItem(ESP_PANEL_OVERRIDES_KEY, JSON.stringify(normalise(o))); } catch (_) { /* not remembered */ }
}
const withEntry = (o, where, fn) => {
  const n = normalise(o);
  const path = pathOf(where);
  let box = n;
  for (const k of path.slice(0, -1)) { if (!box[k] || typeof box[k] !== 'object') box[k] = {}; box = box[k]; }
  const last = path[path.length - 1];
  box[last] = fn({ ...(box[last] || {}) });
  return n;
};
/** Show / hide one control of an entry (`where`: a section key or an editor path). Pure: a new overrides object. */
export const setControlHidden = (o, where, key, hide) => withEntry(o, where, (s) => {
  const h = new Set(s.hidden || []);
  if (hide) h.add(key); else h.delete(key);
  return { ...s, hidden: [...h] };
});
/** Give one control a short board label (empty / blank = back to the generated one). Pure. */
export const setControlLabel = (o, where, key, text) => withEntry(o, where, (s) => {
  const labels = { ...(s.labels || {}) };
  const t = String(text ?? '').trim();
  if (t) labels[key] = t; else delete labels[key];
  return { ...s, labels };
});
/** Move one control up (-1) or down (+1) among `keys` (the entry's controls in their current board order). Pure. */
export const moveControl = (o, where, keys, key, delta) => withEntry(o, where, (s) => {
  const order = [...keys];
  const i = order.indexOf(key), j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return s;
  [order[i], order[j]] = [order[j], order[i]];
  return { ...s, order };
});

/** Pin a control to My controls (at the end) or unpin it. Pure. */
export function setPinned(o, key, on) {
  const n = normalise(o);
  n.pins = n.pins.filter((k) => k !== key);
  if (on) n.pins.push(key);
  return n;
}
/** Turn a page's "hide in the app while the board shows it" switch on / off (main/esp-panel-hide.js): the user's explicit
 *  choice is stored either way (true / false), so a later default never overrides it. Pure. */
export function setHideInApp(o, id, on) {
  const n = normalise(o);
  n.hideInApp[id] = !!on;
  return n;
}
/** Move a pin up (-1) or down (+1) in My controls. Pure. */
export function movePin(o, key, delta) {
  const n = normalise(o);
  const i = n.pins.indexOf(key), j = i + delta;
  if (i < 0 || j < 0 || j >= n.pins.length) return n;
  [n.pins[i], n.pins[j]] = [n.pins[j], n.pins[i]];
  return n;
}

/** Add a button to Home (at the end) or take it off. Pure. */
export function setHome(o, id, on) {
  const n = normalise(o);
  n.home = n.home.filter((k) => k !== id);
  if (on) n.home.push(id);
  return n;
}
/** Move a Home button up (-1) or down (+1). Pure. */
export function moveHome(o, id, delta) {
  const n = normalise(o);
  const i = n.home.indexOf(id), j = i + delta;
  if (i < 0 || j < 0 || j >= n.home.length) return n;
  [n.home[i], n.home[j]] = [n.home[j], n.home[i]];
  return n;
}

/** Pick the page a rule brings (main/esp-panel-rules.js); null / '' = back to its default. Pure. */
export const setRuleTarget = (o, id, page) => withEntry(o, ['rules'], (r) => { const n = { ...r }; if (page) n[id] = String(page); else delete n[id]; return n; });

// ---- the adapter's way into the real controls ----
/** The control for a key: { el, driver (what a hand moves: the range of a range + number pair), rule }. A key naming a
 *  box that holds one choice (choiceKey) finds that choice. */
export function controlOf(key, doc = document) {
  const decl = heldDecl(key);
  if (decl) return { el: decl, driver: decl, rule: ruleOf(decl) };
  let el = byKey(key, doc);
  if (!el) return null;
  let rule = ruleOf(el);
  if (!rule) { const inner = [...el.querySelectorAll(CHOICE)].find(isChoice); if (inner) { el = inner; rule = ruleOf(el); } }
  return { el, driver: (isNumberField(el) && pairedRange(el)) || el, rule };
}

/** The control's current value: checkbox -> boolean, select -> option value, number / range -> number; a declared row's
 *  own read (a choice: the chosen option, a tool: lit, the layer list: its rows ...). */
export function readControl(key, doc = document) {
  const c = controlOf(key, doc);
  if (!c) return undefined;
  const { el, driver, rule } = c;
  if (rule?.read) return rule.read(el);
  if (isInput(el, 'checkbox')) return el.checked;
  if (el.tagName === 'SELECT') return el.value;
  const v = Number.parseFloat(el.value);
  if (Number.isFinite(v)) return v;
  const d = Number.parseFloat(driver.value);
  return Number.isFinite(d) ? d : undefined;
}

/** A board value into the real control, as a hand does it: a checkbox is clicked (click -> input + change); a choice /
 *  picker: its option's own click (or the picker's pick); anything else takes the value and gets 'input' (while
 *  dragging, ev.final === false, that is all) and on the final value 'change' too -- the event the app commits on (one
 *  undo step, core/ui-utils.js bind). A disabled control is left alone (a hand cannot move it either). Returns whether
 *  it wrote. */
export function writeControl(key, value, ev = {}, doc = document) {
  const c = controlOf(key, doc);
  if (!c || c.driver.disabled) return false;
  if (c.rule?.write) return c.rule.write(c.el, value, ev);
  const d = c.driver;
  if (isInput(d, 'checkbox')) {
    if (d.checked !== !!value) d.click();
    return true;
  }
  const before = d.value;
  d.value = String(value);
  if (d.value !== before) fire(d, 'input');
  if (ev.final !== false) fire(d, 'change');
  return true;
}

/** A board event that is not a value (a tap on a tool, a hold's down / up, a list row's select / toggle / menu / reorder)
 *  into the real control, as a hand does it. Returns whether the control takes such events; an act that finishes later
 *  (a row menu's entry, a move) returns a promise of that, settled when it is done. */
export function actControl(key, ev = {}, doc = document) {
  const c = controlOf(key, doc);
  if (!c || !c.rule?.act) return false;
  const out = c.rule.act(c.el, ev);
  return out && typeof out.then === 'function' ? out.then(() => true, (e) => { console.warn('[esp-panel] act', e); return true; }) : true;
}
