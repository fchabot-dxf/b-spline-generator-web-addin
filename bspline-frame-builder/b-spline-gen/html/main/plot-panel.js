/**
 * main/plot-panel.js -- "Draw on relief" phase 2 (Fred 2026-12-30): Output > DRAW ON RELIEF. A Sketch-Studio plot SVG is
 * imported (the file picker), stands on the board at 1 mm = 1 mm centred (core/plot/plot-place.js newPlotRecord; never fitted),
 * and is drawn ON the relief in the 3D view at each pen's real width (core/preview/plot-overlay.js, through
 * TerrainPreview.setPlotDrawing) and on the 2D editor's board. It is NEVER carved: no height reads P.plot.
 *
 * Its place: the editor's 'plot' tab (main/editor-tabs.js EDITOR_TABS, no tab button: the sidebar's Move / turn opens it),
 * whose gesture mode 'plotPlace' (editor/editor-plot-tool.js) hands the pointer to `editor._plotTool` here. The box is the
 * Vector Select's own (editor/editor-transform-handles.js transformHandleLayout / hitTestHandle / transformHandleSize) over the
 * drawing's place in core/height/layer-place.js terms (placeCorners, insidePlace, turnedPlace): a drag inside MOVES it, the
 * knob TURNS it about its centre (Shift: 15 degree steps). The corner squares (scale) are held off (PLOT_PLACE.scaleHandle,
 * advisor 2026-12-30): the code that draws and hit-tests them stays, the switch puts them back.
 *
 * Undo: the sidebar's Import / Show / Remove are ONE global step each (core/history.js recordStep); a move / turn inside the
 * editor has no step of its own yet (the editor's undo owns its own stacks; follow-up).
 */
import { P, scheduleSessionSave } from '../core/state.js';
import { recordStep } from '../core/history.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { UI_LABELS } from '../core/frame-labels.js';
import { parsePlotSvg, MM_PER_IN } from '../core/plot/relief-drape.js';
import {
  PLOT_PLACE, drawingBox, newPlotRecord, plotRecordOf, plotPlace, recordAtPlace, plotOnBoard, plotScaleText, plotScaleNote,
} from '../core/plot/plot-place.js';
import { placeCorners, insidePlace, turnedPlace } from '../core/height/layer-place.js';
import { transformHandleLayout, transformHandleSize, hitTestHandle, APP_HANDLE_STROKE } from '../editor/editor-transform-handles.js';
import { getEditorTab } from './editor-tabs.js';
import { openEditorOn } from './frame-panel.js';
import { AppState } from './app-state.js';

const NS = 'http://www.w3.org/2000/svg';
const byId = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const editor = () => (typeof window !== 'undefined' ? window.svgEditor : null);
const fmt = (n) => String(Math.round(n * 1e6) / 1e6);
const DRAG_START_PX = 4; // the Pixel layer box's (main/height-panel.js)

// ── the drawing ───────────────────────────────────────────────────────────────────────────────────────────────────────
let _parsed = { svg: null, drawing: null };
/** The parsed drawing of record `rec` (cached per file text), or null. */
function drawingOf(rec) {
  const r = plotRecordOf(rec);
  if (!r) return null;
  if (_parsed.svg !== r.svg) {
    let d = null;
    try { d = parsePlotSvg(r.svg); } catch (_) { d = null; }
    _parsed = { svg: r.svg, drawing: d && drawingBox(d) ? d : null };
  }
  return _parsed.drawing;
}
/** The record and its drawing now, or null (no drawing / unreadable). */
function current() {
  const rec = plotRecordOf(P.plot), drawing = rec && drawingOf(rec);
  return rec && drawing ? { rec, drawing } : null;
}
/** The placement as said under the scale: 'X 0.00 in · Y 0.00 in · turned 0° · 100 %'. */
export function plotPlaceText(rec) {
  const r = plotRecordOf(rec);
  if (!r) return '';
  return `X ${r.at[0].toFixed(2)} in · Y ${r.at[1].toFixed(2)} in · turned ${Math.round(r.turn)}° · ${plotScaleText(r.scale)}`;
}

/** A plot file's text -> P.plot (one undo step): the drawing at 100 %, centred, shown. Throws the reader's reason. */
export function importPlotText(text, name = '') {
  const rec = newPlotRecord(text, name);
  recordStep('Import plot drawing', [], () => { P.plot = rec; });
  scheduleSessionSave();
  syncPlotPanel();
  return rec;
}
/** Show / hide the drawing (one undo step). */
export function setPlotShown(on) {
  const r = plotRecordOf(P.plot);
  if (!r || r.show === !!on) return;
  recordStep(on ? 'Show plot drawing' : 'Hide plot drawing', [], () => { P.plot = { ...P.plot, show: !!on }; });
  scheduleSessionSave();
  syncPlotPanel();
}
/** Remove the drawing (one undo step). */
export function removePlot() {
  if (P.plot == null) return;
  recordStep('Remove plot drawing', [], () => { P.plot = null; });
  scheduleSessionSave();
  syncPlotPanel();
}

// ── the sidebar ───────────────────────────────────────────────────────────────────────────────────────────────────────
function showError(msg) {
  const el = byId('plotError');
  if (!el) return;
  el.textContent = msg || '';
  el.hidden = !msg;
}
function syncSidebar() {
  const cur = current(), info = byId('plotInfo'), imp = byId('plotImportBtn');
  if (imp) imp.textContent = cur ? UI_LABELS.plotReplace : UI_LABELS.plotImport;
  if (!info) return;
  info.hidden = !cur;
  if (!cur) return;
  const { rec, drawing } = cur, b = drawingBox(drawing);
  byId('plotName').textContent = `${rec.name || 'Plot drawing'} · ${((b.x1 - b.x0) * rec.scale).toFixed(0)} x ${((b.y1 - b.y0) * rec.scale).toFixed(0)} mm`;
  const ul = byId('plotPens');
  ul.textContent = '';
  for (const pen of drawing.pens) {
    const li = document.createElement('li');
    const sw = document.createElement('span');
    sw.className = 'plot-swatch';
    sw.style.background = pen.colour || '#202020';
    li.append(sw, document.createTextNode(`${pen.name} · ${pen.widthMm} mm · ${pen.lines.length} line${pen.lines.length === 1 ? '' : 's'}`));
    ul.appendChild(li);
  }
  byId('plotShow').checked = rec.show;
  byId('plotPlaceText').textContent = plotPlaceText(rec);
  const note = byId('plotScaleNote'), t = plotScaleNote(rec.scale);
  note.textContent = t;
  note.hidden = !t;
}
function syncEditorPanel() {
  const cur = current();
  const name = byId('editorPlotName'), place = byId('editorPlotPlace'), note = byId('editorPlotScaleNote');
  if (!name) return;
  const rec = cur ? (_xf ? recordAtPlace(cur.rec, _xf.place) : cur.rec) : null;
  name.textContent = rec ? rec.name || 'Plot drawing' : 'No plot drawing: import one in Output > Draw on relief.';
  place.textContent = rec ? plotPlaceText(rec) : '';
  const t = rec ? plotScaleNote(rec.scale) : '';
  note.textContent = t;
  note.hidden = !t;
}

/** The 3D view's drawing: the pens on the board when shown, else none. */
function syncPreview() {
  const pv = AppState.preview;
  if (!pv || typeof pv.setPlotDrawing !== 'function') return;
  const cur = current();
  pv.setPlotDrawing(cur && cur.rec.show ? plotOnBoard(cur.rec, cur.drawing) : null);
}

/** Everything that shows the drawing, from P.plot: the sidebar, the editor's panel and board, the 3D view. */
export function syncPlotPanel() {
  if (typeof document === 'undefined') return;
  syncSidebar();
  syncEditorPanel();
  syncPlotOverlay();
  syncPreview();
}

// ── the editor's board ────────────────────────────────────────────────────────────────────────────────────────────────
let _g = null, _ink = null, _inkSvg = null, _xf = null;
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
/** The drawing's place on the board now (the gesture's while one runs), or null. */
function placeNow() {
  const cur = current();
  if (!cur) return null;
  return _xf ? _xf.place : plotPlace(cur.rec, cur.drawing);
}
/** The box as the canvas shows it (tests, probes, shots): { place, records }, or null (not the plot tab / no drawing). */
export function plotBox() {
  const q = getEditorTab() === 'plot' ? placeNow() : null;
  return q ? { place: q, records: boxHandles(q).records } : null;
}

/** The pens drawn once in the drawing's own frame (inches from its box centre, y down) at their real widths; a move / turn
 *  is the group's transform. */
function drawInk(drawing, scale) {
  const b = drawingBox(drawing), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  while (_ink.firstChild) _ink.firstChild.remove();
  for (const pen of drawing.pens) {
    const g = svgEl('g', { fill: 'none', stroke: pen.colour || '#202020', 'stroke-width': String(pen.widthMm / MM_PER_IN / scale), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-plot-pen': pen.name }, _ink);
    for (const l of pen.lines) svgEl('polyline', { points: l.map(([x, y]) => `${fmt((x - cx) / MM_PER_IN)},${fmt((y - cy) / MM_PER_IN)}`).join(' ') }, g);
  }
}

/** Draw the drawing on the editor's board (every tab, when shown), with its box on the plot tab. */
export function syncPlotOverlay() {
  const ed = editor();
  const sketch = ed && ed._sketchLayer && ed._sketchLayer.node, host = sketch && sketch.parentNode;
  if (!host) return;
  if (!_g) { _g = svgEl('g', { id: 'plotDrawing', 'pointer-events': 'none' }); _ink = svgEl('g', { class: 'plot-ink' }, _g); }
  if (_g.parentNode !== host || _g.previousSibling !== sketch) host.insertBefore(_g, sketch.nextSibling); // over the drawing
  const cur = current(), q = placeNow(), inTab = getEditorTab() === 'plot';
  if (!cur || !q || (!cur.rec.show && !inTab)) { _g.setAttribute('display', 'none'); return; }
  _g.removeAttribute('display');
  const key = `${cur.rec.svg.length}|${cur.rec.svg.slice(0, 64)}|${q.scale.x}`;
  if (_inkSvg !== key || _ink.parentNode !== _g) { drawInk(cur.drawing, q.scale.x); _inkSvg = key; }
  const c = toEditor(q.at);
  _ink.setAttribute('transform', `translate(${fmt(c.x)} ${fmt(c.y)}) rotate(${fmt(-q.turn)}) scale(${fmt(q.scale.x)})`);
  _ink.setAttribute('opacity', cur.rec.show ? '1' : '0.35');
  let box = _g.querySelector('#plotBox');
  if (!inTab) { if (box) box.setAttribute('display', 'none'); return; }
  if (!box) box = svgEl('g', { id: 'plotBox' }, _g);
  box.removeAttribute('display');
  while (box.firstChild) box.firstChild.remove();
  const lay = boxHandles(q), sz = lay.sz, sw = sz * (0.0025 / 0.012); // the Vector handles' stroke ratio
  const pts = placeCorners(q).map(toEditor).map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ');
  svgEl('polygon', { points: pts, fill: 'none', stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw), 'stroke-dasharray': `${fmt(4 * sw)} ${fmt(3 * sw)}`, class: 'plot-box' }, box);
  const r = lay.rotate;
  svgEl('line', { x1: fmt(r.x1), y1: fmt(r.y1), x2: fmt(r.x2), y2: fmt(r.y2), stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw) }, box);
  for (const [i, s] of lay.squares.entries()) svgEl('rect', { x: fmt(s.x - sz), y: fmt(s.y - sz), width: fmt(2 * sz), height: fmt(2 * sz), fill: '#ffffff', stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw), class: 'plot-handle', 'data-handle': lay.records[i].id }, box);
  svgEl('circle', { cx: fmt(r.x2), cy: fmt(r.y2), r: fmt(sz), fill: '#ffffff', stroke: APP_HANDLE_STROKE, 'stroke-width': fmt(sw), class: 'plot-handle', 'data-handle': 'rotate' }, box);
}

// ── the gesture (editor._plotTool) ────────────────────────────────────────────────────────────────────────────────────
function start(pt) {
  const ed = editor(), at = (ed && ed._pressFinger) || pt; // an existing thing is grabbed at the FINGER (the editor's rule)
  const cur = current();
  if (!cur || getEditorTab() !== 'plot') return false;
  const q = plotPlace(cur.rec, cur.drawing), h = hitTestHandle(boxHandles(q).records, at);
  const [X, Y] = toBoard(at);
  const kind = h ? h.kind : insidePlace(q, X, Y) ? 'move' : null;
  if (!kind || kind === 'scale') return false; // (scale: held off; its records are not offered)
  if (ed) ed._grabAtFinger = true; // the drag follows the finger, not the aim marker
  _xf = { kind, pt0: at, start: [X, Y], place0: q, place: q, moved: false, grip: h ? toBoard({ x: h.hx, y: h.hy }) : null };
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
function end() {
  const x = _xf;
  _xf = null;
  if (x && x.moved && P.plot) {
    P.plot = recordAtPlace(plotRecordOf(P.plot), x.place);
    scheduleSessionSave();
  }
  syncPlotPanel();
}
function cancel() { if (_xf) { _xf = null; syncPlotPanel(); } }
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
/** Wire the sidebar section and the editor tab (once). */
export function initPlotPanel() {
  if (_bound || typeof document === 'undefined') return;
  _bound = true;
  const file = byId('plotFile');
  byId('plotImportBtn')?.addEventListener('click', () => { showError(''); if (file) { file.value = ''; file.click(); } });
  file?.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    try {
      const text = await withLoadingStage('plotImport', () => f.text());
      importPlotText(text, f.name);
      showError('');
    } catch (err) {
      showError(`Could not read ${f.name}: ${err && err.message ? err.message : err}`);
    }
  });
  byId('plotShow')?.addEventListener('change', (e) => setPlotShown(e.target.checked));
  byId('plotRemoveBtn')?.addEventListener('click', () => removePlot());
  byId('plotPlaceBtn')?.addEventListener('click', () => openEditorOn('plot'));
  document.addEventListener('editorTabChanged', onTabChanged);
  for (const ev of ['editorBoardResized', 'editorViewChanged', 'editorTopViewUpdated']) document.addEventListener(ev, () => syncPlotOverlay());
  document.addEventListener('stockSizeChanged', () => syncPlotPanel()); // Scale to fit moved the drawing (core/board-scale.js 'plot')
  syncPlotPanel();
}
