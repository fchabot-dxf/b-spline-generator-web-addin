/**
 * main/plot-controller.js -- the PLOT features (Draw on relief, Fred 2026-12-30): P.plotLayers, the layer stack's 'plot' rows
 * (main/layer-stack.js FEATURE_TYPES.plot). '+ Add feature' > Plot opens the file picker; EACH imported Sketch-Studio plot SVG
 * becomes a NEW Plot feature with ONE PEN LAYER PER PEN (colour) (Fred 2026-12-30, via the advisor; core/plot/plot-place.js
 * withDrawing), so several Plots coexist, each with its own placement. It stands on the board at 1 mm = 1 mm centred (never
 * fitted) and is drawn ON the relief in the 3D view at each pen's real width (core/preview/plot-overlay.js, through
 * TerrainPreview.setPlotDrawing) and on the 2D editor's board. It is NEVER carved: no height reads P.plotLayers, and its keys are
 * never in the stamp order.
 *
 * Its place is the FEATURE's (advisor 2026-12-30): one move / turn for all its pens. The editor's 'plot' tab (main/editor-tabs.js
 * EDITOR_TABS) arms the gesture mode 'plotPlace' (editor/editor-plot-tool.js), which hands the pointer to `editor._plotTool` here.
 * The box is the Vector Select's own (editor/editor-transform-handles.js transformHandleLayout / hitTestHandle /
 * transformHandleSize) over the ACTIVE Plot's place in core/height/layer-place.js terms (placeCorners, insidePlace, turnedPlace):
 * a drag inside MOVES it, the knob TURNS it about its centre (Shift: 15 degree steps). The corner squares (scale) are held off
 * (PLOT_PLACE.scaleHandle): the code that draws and hit-tests them stays, the switch puts them back.
 *
 * Undo: every change is ONE step (plotStep): inside the editor the editor's own (P.plotLayers rides in its entries, the
 * 'plotLayers' undo part), outside it one global step (core/history.js recordStep).
 */
import { P, scheduleSessionSave } from '../core/state.js';
import { recordStep, isEditorOpen } from '../core/history.js';
import { parsePlotSvg, MM_PER_IN } from '../core/plot/relief-drape.js';
import {
  PLOT_PLACE, plotRecords, newPlotFeature, withDrawing, plotRecordOf, plotPlace, recordAtPlace, plotOnBoard, plotScaleText, plotScaleNote, pensBox,
} from '../core/plot/plot-place.js';
import { placeCorners, insidePlace, turnedPlace } from '../core/height/layer-place.js';
import { transformHandleLayout, transformHandleSize, hitTestHandle, APP_HANDLE_STROKE } from '../editor/editor-transform-handles.js';
import { registerUndoPart } from '../editor/undo-parts.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { showToast } from '../core/toast.js';
import { getEditorTab } from './editor-tabs.js';
import { AppState } from './app-state.js';

const NS = 'http://www.w3.org/2000/svg';
const byId = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const editor = () => (typeof window !== 'undefined' ? window.svgEditor : null);
const fmt = (n) => String(Math.round(n * 1e6) / 1e6);
const DRAG_START_PX = 4; // the Pixel layer box's (main/height-panel.js)

// ── the records ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** Every Plot on the board (P.plotLayers read safely). */
export const plots = () => plotRecords(P);
/** Plot `id`, or null. */
export const plotById = (id) => plots().find((r) => String(r.id) === String(id)) || null;
let _active = null; // the Plot the editor's box edits (UI state: never stored)
/** The ACTIVE Plot (the one last picked in a stack or imported, else the top one), or null. */
export function activePlot() { return plotById(_active) || plots()[plots().length - 1] || null; }
/** Plot `id` becomes the active one (a stack row picked: FEATURE_TYPES.plot.pick). UI state only. */
export function setActivePlot(id) {
  if (_active != null && String(_active) === String(id)) return;
  _active = id == null ? null : String(id);
  syncPlot();
}

/** ONE step for a Plot change: the editor's own entry while the editor is up (a plain push: a Plot never re-masks), else one
 *  global step. Then the session save and everything that shows the Plots. */
function plotStep(label, change) {
  let out;
  if (isEditorOpen()) { out = change(); const ed = editor(); if (ed && typeof ed.pushState === 'function') ed.pushState(); }
  else out = recordStep(label, [], change);
  scheduleSessionSave();
  syncPlot();
  return out;
}
/** P.plotLayers with Plot `id` replaced by fn(record) (a fresh array: the records are never edited in place). */
const replacePlot = (id, fn) => { P.plotLayers = plots().map((r) => (String(r.id) === String(id) ? fn(r) : r)); };

// P.plotLayers rides in the editor's undo entries (editor/undo-parts.js): an editor Undo of a move / turn puts the Plot back
registerUndoPart('plotLayers', {
  take: () => plots(),
  restore: (v) => {
    const next = Array.isArray(v) ? v : [];
    const now = plots();
    if (next.length === now.length && next.every((r, i) => r === now[i])) return; // the records are never edited in place
    P.plotLayers = next;
    scheduleSessionSave();
    syncPlot();
  },
});

/** A plot file's text -> a NEW Plot feature on top of the others (one step): one pen layer per pen, centred, at 100 %, shown,
 *  the active one. Throws the reader's reason (nothing written). Returns its record. */
export function importPlotFile(text, name = '') {
  const base = newPlotFeature(plots());
  const rec = withDrawing(base, parsePlotSvg(text), name);
  plotStep('Import plot drawing', () => { P.plotLayers = [...plots(), rec]; });
  _active = rec.id;
  syncPlot();
  return plotById(rec.id);
}
let _picker = null;
/** '+ Add feature' > Plot: the file picker (opened inside the tap); a picked file becomes a new Plot behind the 'plotImport'
 *  card, then onDone(record). A file that cannot be read says why (a toast) and adds nothing. */
export function openPlotImport(onDone = null) {
  if (typeof document === 'undefined') return null;
  if (!_picker) {
    _picker = document.createElement('input');
    Object.assign(_picker, { type: 'file', accept: '.svg,image/svg+xml', id: 'plotFileInput' });
    _picker.style.display = 'none';
    document.body.appendChild(_picker);
  }
  _picker.value = '';
  _picker.onchange = async () => {
    const f = _picker.files && _picker.files[0];
    if (!f) return;
    try {
      const text = await withLoadingStage('plotImport', () => f.text());
      const rec = importPlotFile(text, f.name);
      if (onDone) onDone(rec);
    } catch (e) {
      showToast(`Could not read ${f.name}: ${e && e.message ? e.message : e}`, 'warn');
    }
  };
  _picker.click();
  return _picker;
}
/** A Plot's own switch: 'show' (its preview) or 'steep' (the steep marking) -- one step. */
export function setPlotFlag(id, field, on) {
  const rec = plotById(id);
  if (!rec || !['show', 'steep'].includes(field) || (rec[field] !== false) === !!on) return false;
  plotStep(field === 'show' ? (on ? 'Show Plot' : 'Hide Plot') : (on ? 'Mark steep spots' : 'Stop marking steep spots'), () => replacePlot(id, (r) => ({ ...r, [field]: !!on })));
  return true;
}
/** Rename Plot `id` (one step). */
export function renamePlot(id, name) {
  const v = String(name || '').trim();
  if (!v || !plotById(id) || plotById(id).name === v) return false;
  plotStep('Rename Plot', () => replacePlot(id, (r) => ({ ...r, name: v })));
  return true;
}
/** Remove Plot `id` (one step). */
export function removePlot(id) {
  if (!plotById(id)) return false;
  plotStep('Delete Plot', () => { P.plotLayers = plots().filter((r) => String(r.id) !== String(id)); });
  return true;
}
/** The Plots in the order `ids` (a stack drop: bottom first; one step). False = the same order or not every Plot. */
export function reorderPlots(ids) {
  const now = plots(), next = ids.map((id) => now.find((r) => String(r.id) === String(id))).filter(Boolean);
  if (next.length !== now.length || next.every((r, i) => r === now[i])) return false;
  plotStep('Reorder Plots', () => { P.plotLayers = next; });
  return true;
}

// ── its pen layers ────────────────────────────────────────────────────────────────────────────────────────────────────
const penOf = (rec, penId) => (rec && Array.isArray(rec.pens) ? rec.pens.find((p) => String(p.id) === String(penId)) : null) || null;
/** Pen layer `penId` of Plot `id`, or null. */
export const plotPen = (id, penId) => penOf(plotById(id), penId);
const replacePen = (id, penId, fn) => replacePlot(id, (r) => ({ ...r, pens: r.pens.map((p) => (String(p.id) === String(penId) ? fn(p) : p)) }));
/** A pen layer shown / hidden (its eye; one step): out of the 3D view and the editor's board, its Plot's box unchanged. */
export function setPenVisible(id, penId, on) {
  const p = plotPen(id, penId);
  if (!p || (p.visible !== false) === !!on) return false;
  plotStep(on ? 'Show pen' : 'Hide pen', () => replacePen(id, penId, (q) => ({ ...q, visible: !!on })));
  return true;
}
/** Rename a pen layer (one step). */
export function renamePen(id, penId, name) {
  const v = String(name || '').trim();
  const p = plotPen(id, penId);
  if (!v || !p || p.name === v) return false;
  plotStep('Rename pen', () => replacePen(id, penId, (q) => ({ ...q, name: v })));
  return true;
}
/** The pen layer can move one place `dir` (+1 up = drawn later) within its Plot. */
export function canMovePen(id, penId, dir) {
  const rec = plotById(id), i = rec && Array.isArray(rec.pens) ? rec.pens.findIndex((p) => String(p.id) === String(penId)) : -1;
  return i >= 0 && i + dir >= 0 && i + dir < rec.pens.length;
}
/** Move a pen layer one place `dir` (one step). */
export function movePen(id, penId, dir) {
  if (!canMovePen(id, penId, dir)) return false;
  plotStep(dir > 0 ? 'Move pen up' : 'Move pen down', () => replacePlot(id, (r) => {
    const pens = [...r.pens], i = pens.findIndex((p) => String(p.id) === String(penId));
    [pens[i], pens[i + dir]] = [pens[i + dir], pens[i]];
    return { ...r, pens };
  }));
  return true;
}

/** The placement as said under the scale: 'X 0.00 in · Y 0.00 in · turned 0° · 100 %'. */
export function plotPlaceText(rec) {
  const r = plotRecordOf(rec);
  if (!r) return '';
  return `X ${r.at[0].toFixed(2)} in · Y ${r.at[1].toFixed(2)} in · turned ${Math.round(r.turn)}° · ${plotScaleText(r.scale)}`;
}
/** The Plot's drawing size at its scale: '100 x 120 mm' ('' = no pen). */
export function plotSizeText(rec) {
  const r = plotRecordOf(rec), b = r && pensBox(r.pens);
  return b ? `${((b.x1 - b.x0) * r.scale).toFixed(0)} x ${((b.y1 - b.y0) * r.scale).toFixed(0)} mm` : '';
}

function syncEditorPanel() {
  const name = byId('editorPlotName'), place = byId('editorPlotPlace'), note = byId('editorPlotScaleNote');
  if (!name) return;
  const a = activePlot(), rec = a ? (_xf && _xf.id === a.id ? recordAtPlace(a, _xf.place) : a) : null;
  const has = !!(rec && plotPlace(rec));
  name.textContent = rec ? (has ? `${rec.name} · ${plotSizeText(rec)}` : rec.name) : 'No Plot on this board.';
  place.textContent = has ? plotPlaceText(rec) : '';
  const t = has ? plotScaleNote(rec.scale) : '';
  note.textContent = t;
  note.hidden = !t;
}

/** The 3D view's drawing: every shown Plot's visible pens on the board (none = cleared). */
function syncPreview() {
  const pv = AppState.preview;
  if (!pv || typeof pv.setPlotDrawing !== 'function') return;
  const pens = plots().filter((r) => r.show !== false).flatMap((r) => plotOnBoard(r));
  pv.setPlotDrawing(pens.length ? pens : null);
}

const _listeners = new Set();
/** fn() after every change of the Plots (an import, a move / turn, a switch, a load / undo, a pick): the layer stack re-reads.
 *  Returns an unsubscribe. */
export function onPlotChange(fn) { _listeners.add(fn); return () => _listeners.delete(fn); }

/** Everything that shows the Plots, from P.plotLayers: the editor's panel and board, the 3D view, every onPlotChange listener. */
export function syncPlot() {
  if (typeof document === 'undefined') return;
  syncEditorPanel();
  syncPlotOverlay();
  syncPreview();
  for (const fn of [..._listeners]) { try { fn(); } catch (e) { console.warn('[plot] a listener failed:', e); } }
}

// ── the editor's board ────────────────────────────────────────────────────────────────────────────────────────────────
let _g = null, _xf = null;
const _inkKeys = new Map(); // Plot id -> { pens, scale } its ink group was drawn from (records are never edited in place)
const svgEl = (tag, attrs, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (parent) parent.appendChild(e);
  return e;
};
/** Board [X, Y] -> editor point (inches, y down). */
const toEditor = ([X, Y]) => ({ x: X + P.widthIn / 2, y: P.heightIn / 2 - Y });
const toBoard = (pt) => [pt.x - P.widthIn / 2, P.heightIn / 2 - pt.y];
function cssPx() {
  const ctm = _g && _g.getScreenCTM && _g.getScreenCTM();
  return ctm && ctm.a ? 1 / Math.abs(ctm.a) : 0.01;
}
/** The box's handles over place `q`: transformHandleLayout (the Vector Select's), corners only -- and, while the scale handle
 *  is held off (PLOT_PLACE.scaleHandle), only the rotate knob is drawn or grabbed. */
function boxHandles(q) {
  const a = ((q.rot + q.turn) * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), w = q.sizeIn.w * q.scale.x, h = q.sizeIn.h * q.scale.y;
  const worldOf = (fx, fy) => { const u = (fx - 0.5) * w, v = (0.5 - fy) * h; return toEditor([q.at[0] + u * cs - v * sn, q.at[1] + u * sn + v * cs]); };
  const sz = transformHandleSize(editor());
  const lay = transformHandleLayout(worldOf, sz, { cornersOnly: true });
  if (!PLOT_PLACE.scaleHandle) return { sz, ...lay, squares: [], records: lay.records.filter((r) => r.kind === 'rotate') };
  return { sz, ...lay };
}
/** Plot `rec`'s place on the board now (the gesture's while one runs on it), or null (no pen). */
const placeOf = (rec) => (_xf && _xf.id === rec.id ? _xf.place : plotPlace(rec));
/** The active Plot's box as the canvas shows it (tests, probes, shots): { id, place, records }, or null (not the plot tab / no
 *  Plot). */
export function plotBox() {
  const a = getEditorTab() === 'plot' ? activePlot() : null, q = a && placeOf(a);
  return q ? { id: a.id, place: q, records: boxHandles(q).records } : null;
}

/** A Plot's visible pens drawn once in its own frame (inches from its box centre, y down) at their real widths; a move / turn is
 *  the group's transform. */
function drawInk(ink, rec, scale) {
  const b = pensBox(rec.pens), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  while (ink.firstChild) ink.firstChild.remove();
  for (const pen of rec.pens) {
    if (pen.visible === false) continue;
    const g = svgEl('g', { fill: 'none', stroke: pen.colour || '#202020', 'stroke-width': String(pen.widthMm / MM_PER_IN / scale), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-plot-pen': pen.name }, ink);
    for (const l of pen.lines) svgEl('polyline', { points: l.map(([x, y]) => `${fmt((x - cx) / MM_PER_IN)},${fmt((y - cy) / MM_PER_IN)}`).join(' ') }, g);
  }
}

/** Draw every Plot on the editor's board (a hidden one only on the plot tab, faint), with the active one's box on the plot tab. */
export function syncPlotOverlay() {
  const ed = editor();
  const sketch = ed && ed._sketchLayer && ed._sketchLayer.node, host = sketch && sketch.parentNode;
  if (!host) return;
  if (!_g) _g = svgEl('g', { id: 'plotDrawing', 'pointer-events': 'none' });
  if (_g.parentNode !== host || _g.previousSibling !== sketch) host.insertBefore(_g, sketch.nextSibling); // over the drawing
  const inTab = getEditorTab() === 'plot', all = plots(), a = activePlot();
  const ids = new Set(all.map((r) => String(r.id)));
  for (const ink of [..._g.querySelectorAll('g.plot-ink')]) {
    const id = ink.getAttribute('data-plot-id');
    if (!ids.has(id)) { _inkKeys.delete(id); ink.remove(); }
  }
  for (const rec of all) {
    let ink = _g.querySelector(`g.plot-ink[data-plot-id="${rec.id}"]`);
    const q = placeOf(rec);
    if (!q || (rec.show === false && !inTab)) { if (ink) ink.setAttribute('display', 'none'); continue; }
    if (!ink) ink = svgEl('g', { class: 'plot-ink', 'data-plot-id': rec.id }, _g);
    ink.removeAttribute('display');
    const k = _inkKeys.get(String(rec.id));
    if (!k || k.pens !== rec.pens || k.scale !== q.scale.x) { drawInk(ink, rec, q.scale.x); _inkKeys.set(String(rec.id), { pens: rec.pens, scale: q.scale.x }); }
    const c = toEditor(q.at);
    ink.setAttribute('transform', `translate(${fmt(c.x)} ${fmt(c.y)}) rotate(${fmt(-q.turn)}) scale(${fmt(q.scale.x)})`);
    ink.setAttribute('opacity', rec.show !== false ? '1' : '0.35');
  }
  let box = _g.querySelector('#plotBox');
  const q = inTab && a ? placeOf(a) : null;
  if (!q) { if (box) box.setAttribute('display', 'none'); return; }
  if (!box) box = svgEl('g', { id: 'plotBox' }, _g);
  if (box !== _g.lastChild) _g.appendChild(box); // over every Plot's ink
  box.removeAttribute('display');
  box.setAttribute('data-plot-id', a.id);
  while (box.firstChild) box.firstChild.remove();
  const lay = boxHandles(q), sz = lay.sz, sw = sz * (0.0025 / 0.012); // the Vector handles' stroke ratio
  const pts = placeCorners(q).map(toEditor).map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ');
  svgEl('polygon', { points: pts, fill: 'none', stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw), 'stroke-dasharray': `${fmt(4 * sw)} ${fmt(3 * sw)}`, class: 'plot-box' }, box);
  const r = lay.rotate;
  svgEl('line', { x1: fmt(r.x1), y1: fmt(r.y1), x2: fmt(r.x2), y2: fmt(r.y2), stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw) }, box);
  for (const [i, s] of lay.squares.entries()) svgEl('rect', { x: fmt(s.x - sz), y: fmt(s.y - sz), width: fmt(2 * sz), height: fmt(2 * sz), fill: '#ffffff', stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw), class: 'plot-handle', 'data-handle': lay.records[i].id }, box);
  svgEl('circle', { cx: fmt(r.x2), cy: fmt(r.y2), r: fmt(sz), fill: '#ffffff', stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw), class: 'plot-handle', 'data-handle': 'rotate' }, box);
}

// ── the gesture (editor._plotTool) on the ACTIVE Plot ─────────────────────────────────────────────────────────────────────
function start(pt) {
  const ed = editor(), at = (ed && ed._pressFinger) || pt; // an existing thing is grabbed at the FINGER (the editor's rule)
  const a = getEditorTab() === 'plot' ? activePlot() : null, q = a && plotPlace(a);
  if (!q) return false;
  const h = hitTestHandle(boxHandles(q).records, at);
  const [X, Y] = toBoard(at);
  const kind = h ? h.kind : insidePlace(q, X, Y) ? 'move' : null;
  if (!kind || kind === 'scale') return false; // (scale: held off; its records are not offered)
  if (ed) ed._grabAtFinger = true; // the drag follows the finger, not the aim marker
  _xf = { id: a.id, kind, pt0: at, start: [X, Y], place0: q, place: q, moved: false, grip: h ? toBoard({ x: h.hx, y: h.hy }) : null };
  return true;
}
function move(pt, e) {
  const x = _xf;
  if (!x) return;
  if (!x.moved && Math.hypot(pt.x - x.pt0.x, pt.y - x.pt0.y) / cssPx() < DRAG_START_PX) return;
  x.moved = true;
  const [X, Y] = toBoard(pt), q0 = x.place0;
  if (x.kind === 'move') x.place = { ...q0, at: [q0.at[0] + X - x.start[0], q0.at[1] + Y - x.start[1]] }; // free: no pixel to snap to
  else {
    const ang = (p) => Math.atan2(p[1] - q0.at[1], p[0] - q0.at[0]);
    let deg = ((ang([X, Y]) - ang(x.grip)) * 180) / Math.PI;
    if (e && e.shiftKey) deg = Math.round(deg / 15) * 15; // the Vector rotate handle's Shift
    x.place = turnedPlace(q0, deg);
  }
  syncPlotOverlay();
  syncEditorPanel();
}
/** The gesture's end: a real move / turn is ONE step (plotStep: the editor's undo entry). */
function end() {
  const x = _xf;
  _xf = null;
  if (x && x.moved && plotById(x.id)) plotStep(x.kind === 'move' ? 'Move Plot' : 'Turn Plot', () => replacePlot(x.id, (r) => recordAtPlace(r, x.place)));
  else syncPlot();
}
function cancel() { if (_xf) { _xf = null; syncPlot(); } }
const TOOL = { start, move, end, hover() {}, cancel };
function ensureTool() { const ed = editor(); if (ed && ed._plotTool !== TOOL) ed._plotTool = TOOL; }

function onTabChanged(e) {
  const tab = e && e.detail ? e.detail.tab : getEditorTab();
  ensureTool();
  if (tab !== 'plot') cancel();
  const ed = editor();
  // the plot tab's own tool is armed on entry (global-events.js drops it again on a switch away)
  if (tab === 'plot' && ed && typeof ed.setMode === 'function' && ed._currentMode !== 'plotPlace') ed.setMode('plotPlace');
  syncEditorPanel();
  syncPlotOverlay();
}

let _bound = false;
/** Wire the editor tab and the board events (once). */
export function initPlotController() {
  if (_bound || typeof document === 'undefined') return;
  _bound = true;
  document.addEventListener('editorTabChanged', onTabChanged);
  for (const ev of ['editorBoardResized', 'editorViewChanged', 'editorTopViewUpdated']) document.addEventListener(ev, () => syncPlotOverlay());
  document.addEventListener('stockSizeChanged', () => syncPlot()); // Scale to fit moved the Plots (core/board-scale.js 'plotLayers')
  syncPlot();
}
