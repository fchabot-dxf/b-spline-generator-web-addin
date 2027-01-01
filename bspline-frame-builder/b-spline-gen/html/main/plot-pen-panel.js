/**
 * main/plot-pen-panel.js -- a Plot's PEN SETTINGS (Fred 2026-12-30, "B: full settings inside bspline"): the ACTIVE pen's colour,
 * width, where its shapes come from, and its two toolpaths as the pen plotter has them (Sketch Studio
 * apps/penplotter active-layer-panel.js): Outline (Draw outline, Style, the style's params) and Fill (Pattern, the pattern's
 * params). The styles, patterns and every param (name, range, step, unit, default) are READ from the pinned shared copy
 * (core/plot/shared/ OUTLINE_STYLES / FILL_PATTERNS, through core/plot/plot-ink.js): the params of the style / pattern picked
 * are generated from its declaration, as the pen plotter's panel does; nothing is restated here.
 *
 * ONE block, #plotPenSettings: its home is the editor's Plot tab (#editorPlotPanel); the sidebar card of a Plot hosts it in its
 * LAYER section while a pen row is picked (main/layer-stack.js HOSTED: section 'layer', editorHome). Every change is ONE undo
 * step through main/plot-controller.js (setPenColour ... setPenFill); a slider writes on release, its number box on its own
 * 'change', the colour on its 'change' (a picker drag is one step).
 *
 * The fills need Clipper (~200 KB, loaded on first need): the Fill group says so while it loads, then renders.
 */
import { UI_LABELS } from '../core/frame-labels.js';
import {
  PEN_WIDTH, OUTLINE_DRAW, FILL_NONE, OUTLINE_STYLES, plotFills, loadPlotFills, penOutline, penFill, penFillPattern, penWidth, penInk,
} from '../core/plot/plot-ink.js';
import { outlineStyle } from '../core/plot/shared/outlines/index.js';
import {
  activePlot, activePen, setPenColour, setPenWidth, setPenOutline, setPenFill, setPenShapesFrom, onPlotChange, canRetrace, retracePlot,
} from './plot-controller.js';
import { mountIconGrid } from './icon-select.js';
import { attachControlHelp } from './control-help.js';

const byId = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
/** The block's id (bspline_gen_palette.html, in #editorPlotPanel) and the prefix of every control in it. */
export const PLOT_PEN_BLOCK = 'plotPenSettings';
export const PLOT_PEN_ID = 'plotPen_';
/** The Plot's "Re-trace…" button (a Plot traced from a picture). */
export const PLOT_RETRACE_ID = 'plotRetraceBtn';
const ON_OFF = Object.freeze([['on', 'On'], ['off', 'Off']]);
const ownShapes = 'own'; // the "Shapes from" option meaning the pen's own lines

/**
 * The pen settings, in groups. A row:
 *   kind     'colour' | 'slider' (a declared numeric `field`) | 'choice' (segmented buttons) | 'picker' (the app's icon picker,
 *            main/icon-select.js mountIconGrid, over the same buttons, each with its drawn `icon`) | 'params' (one slider per
 *            param the shared declaration gives for the pen's style / pattern)
 *   options(rec, pen, fills)  a choice / picker's [value, label] pairs;  shown(rec, pen)  the row shows (default: always)
 *   get(pen, fills[, param]) / set(plotId, pen, value[, param])   the value; the write (one undo step, plot-controller.js)
 * A group with `fills` needs the shared fills module (loaded lazily) to render.
 */
export const PLOT_PEN_SETTINGS = Object.freeze([
  Object.freeze({ id: 'pen', label: UI_LABELS.plotPenGroup, rows: Object.freeze([
    Object.freeze({ id: 'colour', kind: 'colour', label: UI_LABELS.plotPenColour, help: UI_LABELS.plotPenColourHelp,
      get: (pen) => String(pen.colour || '#202020'), set: (id, pen, v) => setPenColour(id, pen.id, v) }),
    Object.freeze({ id: 'width', kind: 'slider', field: PEN_WIDTH, help: UI_LABELS.plotPenWidthHelp,
      get: (pen) => penWidth(pen), set: (id, pen, v) => setPenWidth(id, pen.id, v) }),
    // ("Show pen width" is the pen ROW's toggle beside its eye: main/layer-stack.js EDITOR_ROW_MENU penWidth, Fred 2026-12-30)
    // another pen's shapes (a fill in a second colour inside the first pen's lines); only when the Plot has another pen
    Object.freeze({ id: 'shapesFrom', kind: 'choice', label: UI_LABELS.plotShapesFrom, help: UI_LABELS.plotShapesFromHelp,
      shown: (rec) => (rec.pens || []).length > 1,
      options: (rec, pen) => [[ownShapes, UI_LABELS.plotShapesOwn], ...(rec.pens || []).filter((q) => String(q.id) !== String(pen.id)).map((q) => [String(q.id), q.name || 'Pen'])],
      get: (pen) => (pen.shapesFrom == null || String(pen.shapesFrom) === String(pen.id) ? ownShapes : String(pen.shapesFrom)),
      set: (id, pen, v) => setPenShapesFrom(id, pen.id, v === ownShapes ? null : v) }),
  ]) }),
  Object.freeze({ id: 'outline', label: UI_LABELS.plotOutlineGroup, rows: Object.freeze([
    Object.freeze({ id: 'draw', kind: 'choice', label: OUTLINE_DRAW.label, options: () => ON_OFF,
      get: (pen) => (penOutline(pen).draw ? 'on' : 'off'), set: (id, pen, v) => setPenOutline(id, pen.id, OUTLINE_DRAW.key, v === 'on') }),
    Object.freeze({ id: 'style', kind: 'picker', label: UI_LABELS.plotOutlineStyle, options: () => OUTLINE_STYLES.map((s) => [s.id, s.label]),
      icon: (value, fills) => toolpathIcon({ outline: { style: value }, fill: { pattern: FILL_NONE.id } }, fills),
      get: (pen) => penOutline(pen).style, set: (id, pen, v) => setPenOutline(id, pen.id, 'style', v) }),
    Object.freeze({ id: 'outlineParams', kind: 'params', params: (pen) => outlineStyle(penOutline(pen).style).params,
      get: (pen, fills, d) => penOutline(pen)[d.key], set: (id, pen, v, d) => setPenOutline(id, pen.id, d.key, v) }),
  ]) }),
  Object.freeze({ id: 'fill', label: UI_LABELS.plotFillGroup, help: UI_LABELS.plotFillHelp, fills: true, rows: Object.freeze([
    Object.freeze({ id: 'pattern', kind: 'picker', label: UI_LABELS.plotFillPattern,
      options: (rec, pen, fills) => [[FILL_NONE.id, FILL_NONE.label], ...fills.FILL_PATTERNS.map((e) => [e.id, e.label])],
      icon: (value, fills) => toolpathIcon({ fill: { pattern: value } }, fills),
      get: (pen) => penFillPattern(pen), set: (id, pen, v) => setPenFill(id, pen.id, 'pattern', v) }),
    Object.freeze({ id: 'fillParams', kind: 'params', params: (pen, fills) => { const e = fills.fillPattern(penFillPattern(pen)); return e ? e.params : []; },
      get: (pen, fills, d) => penFill(pen, fills)[d.key], set: (id, pen, v, d) => setPenFill(id, pen.id, d.key, v) }),
  ]) }),
]);

// ── the pickers' icons: what a pen with that style / pattern draws in a circle (core/plot/plot-ink.js penInk, the same run) ──
const ICON = Object.freeze({ box: 40, r: 14, steps: 48 });
const ICON_RING = Array.from({ length: ICON.steps + 1 }, (_, i) => {
  const a = (i % ICON.steps) / ICON.steps * 2 * Math.PI;
  return [ICON.box / 2 + ICON.r * Math.cos(a), ICON.box / 2 + ICON.r * Math.sin(a)];
});
const _icons = new Map();
/** An svg string of what `pen` (its outline / fill settings) draws in a circle of 28 mm, in a 40 mm box. */
export function toolpathIcon(pen, fills = plotFills()) {
  const key = JSON.stringify([pen, !!fills]);
  if (_icons.has(key)) return _icons.get(key);
  const { lines } = penInk(pen, [ICON_RING], (p) => p, fills);
  const d = lines.map((l) => `M${l.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}`).join('');
  const svg = `<svg viewBox="0 0 ${ICON.box} ${ICON.box}" width="32" height="32" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  _icons.set(key, svg);
  return svg;
}

// ── the block ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v);
  }
  for (const c of kids) if (c) e.appendChild(c);
  return e;
};
const cad = (text) => el('label', { class: 'cad-label', text });
const TOUCH = 'min-height:var(--touch-target-min, 0px);';
/** A param's label as the pen plotter writes it: its label + its unit ("Spacing (mm)"). */
export const paramLabel = (d) => (d.unit ? `${d.label} (${d.unit})` : d.label);
/** The id of a slider row's number box (its slider: + 'Slider'). */
export const sliderId = (group, key) => `${PLOT_PEN_ID}${group}_${key}`;

function sliderRow(group, d, value, onSet, help) {
  const id = sliderId(group, d.key), step = d.step != null ? d.step : d.integer ? 1 : 0.1;
  const attrs = { min: d.min != null ? String(d.min) : null, max: d.max != null ? String(d.max) : null, step: String(step) };
  const s = el('input', { type: 'range', id: `${id}Slider`, class: 'cad-slider', ...attrs, 'data-plot-pen-param': `${group}:${d.key}` });
  const n = el('input', { type: 'number', id, ...attrs, 'data-plot-pen-param': `${group}:${d.key}` });
  s.value = String(value); n.value = String(value);
  s.addEventListener('input', () => { n.value = s.value; });
  s.addEventListener('change', () => onSet(+s.value));
  n.addEventListener('change', () => onSet(n.value === '' ? NaN : +n.value));
  const lab = cad(paramLabel(d));
  if (help) attachControlHelp(lab, [s, n], help, `plotPen:${group}:${d.key}`);
  return el('div', { 'data-plot-pen-row': `${group}:${d.key}` }, [lab, el('div', { class: 'cad-slider-row', style: 'margin-bottom:8px;' }, [s, el('div', { class: 'cad-stepper', style: 'width:66px;' }, [n])])]);
}

function choiceRow(row, opts, value, onSet, { icons = null } = {}) {
  const box = el('div', { class: 'relief-toggle', id: `${PLOT_PEN_ID}${row.id}`, style: 'margin-bottom:8px; flex-wrap:wrap;' },
    opts.map(([key, text]) => {
      const b = el('button', { type: 'button', class: `relief-toggle-btn${String(key) === String(value) ? ' active' : ''}`, 'data-plot-pen-choice': `${row.id}:${key}`,
        title: String(text), 'aria-label': String(text), 'aria-pressed': String(String(key) === String(value)), text: icons ? null : String(text), style: TOUCH });
      // a picker's tile: its drawn icon over its name; the chip shows the icon alone, the name beside it (layout-app.css)
      if (icons) { b.innerHTML = icons(key); b.appendChild(el('span', { class: 'plot-pen-opt-name', text: String(text) })); Object.assign(b.style, { flexDirection: 'column', gap: '2px', fontSize: '11px' }); }
      b.addEventListener('click', () => { if (String(key) !== String(value)) onSet(key); });
      return b;
    }));
  const lab = cad(row.label);
  if (row.help) attachControlHelp(lab, [box], row.help, `plotPen:${row.id}`);
  return { wrap: el('div', { 'data-plot-pen-row': row.id }, [lab, box]), box };
}

function colourRow(row, value, onSet) {
  const input = el('input', { type: 'color', id: `${PLOT_PEN_ID}${row.id}`, 'aria-label': row.label, style: 'width:44px; min-height:var(--touch-target-min, 24px); height:28px; padding:0 2px;' });
  input.value = value;
  input.addEventListener('change', () => onSet(input.value));
  const lab = cad(row.label);
  if (row.help) attachControlHelp(lab, [input], row.help, `plotPen:${row.id}`);
  return el('div', { 'data-plot-pen-row': row.id, style: 'margin-bottom:8px;' }, [lab, input]);
}

let _sig = null;
/** What the block shows now: a change re-renders it, the same leaves it (a box drag syncs the Plots on every move). */
function sigOf(rec, pen, fills) {
  return JSON.stringify(rec && pen ? [rec.id, pen, (rec.pens || []).map((p) => [p.id, p.name]), !!fills, canRetrace(rec.id)] : null);
}

/** Render the ACTIVE Plot's ACTIVE pen's settings into the block (nothing to show: emptied). Returns whether it rendered. */
export function renderPlotPenSettings(host = byId(PLOT_PEN_BLOCK), { force = false } = {}) {
  if (!host) return false;
  const rec = activePlot(), pen = rec ? activePen(rec.id) : null, fills = plotFills();
  const sig = sigOf(rec, pen, fills);
  if (!force && sig === _sig && host.childElementCount) return false;
  _sig = sig;
  host.replaceChildren();
  if (!rec || !pen) return true;
  const write = (fn) => { Promise.resolve(fn()).catch((e) => console.warn('[plot] a pen setting did not write:', e)); };
  host.appendChild(el('div', { class: 'plot-pen-title', 'data-plot-pen-title': '', style: 'display:flex; align-items:center; gap:6px; font-weight:700; margin:4px 0 6px;' }, [
    el('span', { style: `display:inline-block; width:12px; height:12px; border-radius:50%; background:${pen.colour || '#202020'};` }),
    el('span', { text: `${UI_LABELS.plotPenGroup} · ${pen.name || 'Pen'}` })]));
  if (canRetrace(rec.id)) { // a Plot traced from a picture it still holds (an SVG's Plot has none)
    const again = el('button', { type: 'button', class: 'cad-btn cad-btn-secondary', id: PLOT_RETRACE_ID, text: UI_LABELS.plotRetrace, title: UI_LABELS.plotRetraceTip,
      style: 'min-height:var(--touch-target-min, 28px); margin:0 0 8px;' });
    again.addEventListener('click', () => write(() => retracePlot(rec.id)));
    host.appendChild(again);
  }
  for (const g of PLOT_PEN_SETTINGS) {
    const sec = el('div', { class: 'plot-pen-group', 'data-plot-pen-group': g.id }, [el('div', { class: 'brick-row-head', text: g.label })]);
    host.appendChild(sec);
    if (g.help) sec.appendChild(el('div', { class: 'photo-layer-note', text: g.help, style: 'margin-bottom:6px;' }));
    if (g.fills && !fills) {
      sec.appendChild(el('div', { class: 'photo-layer-note', 'data-plot-pen-loading': '', text: UI_LABELS.plotFillsLoading }));
      loadPlotFills().then(() => renderPlotPenSettings(), (e) => console.warn('[plot] the shared fills did not load:', e));
      continue;
    }
    for (const row of g.rows) {
      if (row.shown && !row.shown(rec, pen)) continue;
      if (row.kind === 'colour') sec.appendChild(colourRow(row, row.get(pen, fills), (v) => write(() => row.set(rec.id, pen, v))));
      else if (row.kind === 'slider') sec.appendChild(sliderRow(g.id, row.field, row.get(pen, fills), (v) => write(() => row.set(rec.id, pen, v)), row.help));
      else if (row.kind === 'params') for (const d of row.params(pen, fills)) sec.appendChild(sliderRow(g.id, d, row.get(pen, fills, d), (v) => write(() => row.set(rec.id, pen, v, d))));
      else {
        const picker = row.kind === 'picker';
        const { wrap, box } = choiceRow(row, row.options(rec, pen, fills), row.get(pen, fills), (v) => write(() => row.set(rec.id, pen, v)),
          picker ? { icons: (key) => row.icon(key, fills) } : {});
        sec.appendChild(wrap);
        if (picker) mountIconGrid(box, { label: row.label, ids: { wrap: `${PLOT_PEN_ID}${row.id}Picker`, chip: `${PLOT_PEN_ID}${row.id}Chip` } });
      }
    }
  }
  return true;
}

let _bound = false;
/** Render now and after every change of the Plots (main/plot-controller.js onPlotChange), once. */
export function initPlotPenPanel() {
  if (_bound || typeof document === 'undefined') return;
  _bound = true;
  onPlotChange(() => renderPlotPenSettings());
  renderPlotPenSettings();
}
