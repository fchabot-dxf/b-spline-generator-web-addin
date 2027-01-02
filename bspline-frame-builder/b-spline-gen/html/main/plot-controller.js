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
 * a drag inside MOVES it, the knob TURNS it about its centre (Shift: 15 degree steps), a corner SCALES it (uniform, the opposite
 * corner kept: PLOT_PLACE.scaleHandle) -- the pens' fills are made again at the new size (core/plot/plot-ink.js).
 *
 * Its PENS (Fred 2026-12-30, "B: full settings"): colour, width, "Show pen width", the outline and fill toolpaths (Sketch Studio's
 * own declarations, core/plot/shared/), where its shapes come from; add / delete / order. The ACTIVE pen (the last pen row picked)
 * is the one the pen settings edit (main/plot-pen-panel.js).
 *
 * Undo: every change is ONE step (plotStep): inside the editor the editor's own (P.plotLayers rides in its entries, the
 * 'plotLayers' undo part), outside it one global step (core/history.js recordStep).
 */
import { P, scheduleSessionSave } from '../core/state.js';
import { plotFills, loadPlotFills, PEN_WIDTH, PEN_COLOURS, OUTLINE_DRAW, penOutline, penFill, penShowsWidth, penWidth } from '../core/plot/plot-ink.js';
import { coerceParam } from '../core/plot/shared/params.js';
import { outlineStyle } from '../core/plot/shared/outlines/index.js';
import { recordStep, isEditorOpen } from '../core/history.js';
import { MM_PER_IN } from '../core/plot/relief-drape.js';
import { readPlotDrawing, parsePlainSvg } from '../core/plot/plain-svg.js';
import { matchInks } from '../core/plot/trace-merge.js';
import { isPictureFile, openPlotTrace, PLOT_PICTURE } from './plot-trace-widget.js';
import {
  PLOT_PLACE, plotRecords, newPlotFeature, withDrawing, withRetrace, layerTraced, tracedInks, traceWidth, isShapeLayer, isDotsLayer, dotsName, orderDots, layerType, layerName, takenNames, newLayer, shapeAt, LAYER_TYPES, plotRecordOf, plotPlace, recordAtPlace, plotOnBoard, plotInkLocal, fitRecordToBoard, plotScaleText, plotScaleNote, pensBox, newPen,
} from '../core/plot/plot-place.js';
import { placeCorners, insidePlace, turnedPlace, scaledPlace, inPicture } from '../core/height/layer-place.js';
import { transformHandleLayout, transformHandleSize, hitTestHandle, minScaleFactor, APP_HANDLE_STROKE } from '../editor/editor-transform-handles.js';
import { cornerScale } from '../editor/handle-edit.js';
import { registerUndoPart } from '../editor/undo-parts.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { showToast } from '../core/toast.js';
import { getEditorTab } from './editor-tabs.js';
import { AppState } from './app-state.js';

const NS = 'http://www.w3.org/2000/svg';
const byId = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const editor = () => (typeof window !== 'undefined' ? window.svgEditor : null);
const fmt = (n) => String(Math.round(n * 1e6) / 1e6);
const PICK_TOL_PX = 10; // how near a line a tap picks its shape (choosing a layer's shapes)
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

/** Traced Plot `rec` with each layer in the pen colour chosen for its traced colour (`inks`). Only what changed from `was` (the
 *  choices the window opened with) is written: a layer given its own colour on the board keeps it. */
function inInks(rec, inks, was = {}) {
  const traced = new Map(rec.pens.map((p) => [p.id, layerTraced(rec, p)])), had = matchInks(was, [...new Set([...traced.values()].filter(Boolean))]);
  let out = rec;
  for (const [pid, c] of traced) {
    const ink = (inks && inks[c]) || c;
    if (c && ink !== (had[c] || c)) out = { ...out, pens: out.pens.map((q) => (q.id === pid ? defaultNamed(out, { ...q, colour: ink }) : q)) };
  }
  return out;
}
/** A traced drawing's pens at the line width each was traced for. */
const tipped = (drawing, trace) => (trace && trace.params && trace.params.tip > 0 ? { ...drawing, pens: drawing.pens.map((p) => ({ ...p, widthMm: traceWidth(trace, p.colour) })) } : drawing);

/** What the trace window gave (`traced`), read: its shapes, and its dots in the sheet's mm. */
function readTraced(traced) {
  if (!traced.dots) return readPlotDrawing(traced.svg);
  const d = parsePlainSvg(traced.svg), k = d.widthMm / traced.width;
  return { ...d, dots: traced.dots.map((q) => ({ hex: q.hex, mm: q.mm, kind: q.kind, points: q.points.map((v) => Math.round(v * k * 100) / 100) })) };
}
/** An SVG's text -> a NEW Plot feature on top of the others (one step): one pen layer per pen, fitted to the board and centred (the board itself never resizes), shown,
 *  the active one. A Pen Plotter plot file keeps its pens; any other SVG gets one pen per colour, outlined and its filled shapes
 *  hatched (core/plot/plain-svg.js readPlotDrawing, Fred 2026-12-31). Throws the reader's reason (nothing written). Returns its record. */
export function importPlotFile(text, name = '', trace = null, drawing = null) {
  const base = newPlotFeature(plots());
  const fitted = fitRecordToBoard(withDrawing(base, tipped(drawing || readPlotDrawing(text), trace), name), P.widthIn, P.heightIn);
  const rec = trace ? orderDots(inInks({ ...fitted, trace }, trace.inks)) : fitted; // a traced picture: kept with its settings, for Re-trace // fitted to the board, centred (Fred 2026-12-31)
  plotStep('Import plot drawing', () => { P.plotLayers = [...plots(), rec]; });
  _active = rec.id;
  syncPlot();
  return plotById(rec.id);
}
/** "Fit to board": Plot `id` scaled (uniform) and centred to fit the board, ONE step; its lines and fills follow as in any resize.
 *  False when it has no drawing. */
export function fitPlotToBoard(id = activePlot() && activePlot().id) {
  const r = plotById(id);
  if (!r || !plotPlace(r)) return false;
  const next = fitRecordToBoard(r, P.widthIn, P.heightIn);
  plotStep('Fit Plot to board', () => replacePlot(r.id, () => next));
  return true;
}
/** The mm one traced pixel is on the board, for the trace window's line width: a Plot being traced again keeps its size; a new one
 *  is fitted to the board (importPlotFile). */
const traceFit = (rec = null) => (box, w, h) => {
  const sheet = rec && plotRecordOf(rec), sheetW = Number(rec && rec.sheet && rec.sheet.widthMm);
  if (sheet && sheetW > 0) return (sheetW * sheet.scale) / w;
  const b = box || { x0: 0, y0: 0, x1: w, y1: h }, as = { id: 'fit', pens: [{ lines: [[[b.x0, b.y0], [b.x1, b.y1]]] }] };
  return fitRecordToBoard(as, P.widthIn, P.heightIn).scale;
};
/** Whether Plot `id` came from a traced picture it still holds (Re-trace shows). */
export const canRetrace = (id) => { const r = plotById(id); return !!(r && r.trace && typeof r.trace.picture === 'string' && r.trace.picture); };
/** "Re-trace…": the trace window again on Plot `id`'s kept picture, with the settings it was traced with. Its "Add to board"
 *  replaces the Plot's shapes in ONE step (core/plot/plot-place.js withRetrace: same place, turn and size; a colour it already
 *  had keeps its settings). False when it has no picture or the window is closed without adding. */
export async function retracePlot(id = activePlot() && activePlot().id) {
  const r = plotById(id);
  if (!canRetrace(id)) return false;
  const traced = await openPlotTrace(r.trace.picture, { params: r.trace.params, off: r.trace.off, merges: r.trace.merges, drops: r.trace.drops, inks: tracedInks(r), own: r.trace.own, dots: r.trace.dots, name: r.source || r.name }, traceFit(r));
  if (!traced || !plotById(id)) return false;
  const next = inInks(withRetrace(plotById(id), tipped(readTraced(traced), traced.trace), traced.trace), traced.trace.inks, tracedInks(r));
  plotStep('Re-trace Plot', () => replacePlot(id, () => next));
  return true;
}
let _picker = null;
/** '+ Add feature' > Plot: the file picker (opened inside the tap), for a VECTOR (an SVG, a Pen Plotter plot file) or a PICTURE
 *  (Fred 2026-12-31). A vector becomes a new Plot behind the 'plotImport' card, as before. A picture opens the tracing widget
 *  (main/plot-trace-widget.js); its "Add to board" hands the traced shapes to the same import (Cancel adds nothing). Then
 *  onDone(record). A file that cannot be read says why (a toast) and adds nothing. */
export function openPlotImport(onDone = null) {
  if (typeof document === 'undefined') return null;
  if (!_picker) {
    _picker = document.createElement('input');
    Object.assign(_picker, { type: 'file', accept: `.svg,image/svg+xml,${PLOT_PICTURE.accept}`, id: 'plotFileInput' });
    _picker.style.display = 'none';
    document.body.appendChild(_picker);
  }
  _picker.value = '';
  _picker.onchange = async () => {
    const f = _picker.files && _picker.files[0];
    if (!f) return;
    try {
      let text, trace = null, drawing = null;
      if (isPictureFile(f)) {
        const traced = await openPlotTrace(f, null, traceFit());
        if (!traced) return; // cancelled: nothing added
        text = traced.svg; trace = traced.trace || null; drawing = readTraced(traced);
      } else text = await withLoadingStage('plotImport', () => f.text());
      const rec = importPlotFile(text, f.name, trace, drawing);
      if (onDone) onDone(rec);
    } catch (e) {
      showToast(`Could not read ${f.name}: ${e && e.message ? e.message : e}`, 'warn');
    }
  };
  _picker.click();
  return _picker;
}
/** A Plot's own switch: 'show' (its preview) -- one step. (Its steep spots: the 3D view's steep-spot pill, Fred 2026-12-30.) */
export function setPlotFlag(id, field, on) {
  const rec = plotById(id);
  if (!rec || field !== 'show' || (rec[field] !== false) === !!on) return false;
  plotStep(on ? 'Show Plot' : 'Hide Plot', () => replacePlot(id, (r) => ({ ...r, [field]: !!on })));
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
  plotStep('Rename pen', () => replacePen(id, penId, (q) => ({ ...q, name: v, ...(isShapeLayer(q) || isDotsLayer(q) ? { named: true } : {}) }))); // a layer named by hand keeps its name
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

let _activePen = null; // { plot, pen }: the pen the pen settings edit (UI state: never stored)
/** The ACTIVE pen of Plot `id` (the last pen row picked in it, else its top pen), or null. */
export function activePen(id = activePlot() && activePlot().id) {
  const rec = plotById(id);
  if (!rec || !Array.isArray(rec.pens) || !rec.pens.length) return null;
  return (_activePen && String(_activePen.plot) === String(rec.id) && penOf(rec, _activePen.pen)) || rec.pens[rec.pens.length - 1];
}
/** Pen `penId` of Plot `id` becomes the active one (a pen row picked). UI state only. */
export function setActivePen(id, penId) {
  const same = _activePen && String(_activePen.plot) === String(id) && String(_activePen.pen) === String(penId);
  _activePen = id == null ? null : { plot: String(id), pen: penId == null ? null : String(penId) };
  if (id != null) _active = String(id);
  if (!same) syncPlot();
}
/** A pen's colour (#rrggbb; one step). */
export function setPenColour(id, penId, colour) {
  const p = plotPen(id, penId), v = String(colour || '').toLowerCase();
  if (!p || !/^#[0-9a-f]{6}$/.test(v) || String(p.colour || '').toLowerCase() === v) return false;
  plotStep('Pen colour', () => replacePen(id, penId, (q) => defaultNamed(plotById(id), { ...q, colour: v })));
  return true;
}
/** A pen's width (mm; its declared range, core/plot/plot-ink.js PEN_WIDTH: the value kept as Sketch's own field keeps it). */
export function setPenWidth(id, penId, mm) {
  const p = plotPen(id, penId);
  if (!p || !Number.isFinite(+mm)) return false;
  const v = coerceParam(PEN_WIDTH, mm);
  if (v === penWidth(p)) return false;
  plotStep('Line width', () => replacePen(id, penId, (q) => ({ ...q, widthMm: v })));
  return true;
}
/** The pen draws at its real width in the previews, or as a hairline (one step). */
export function setPenShowWidth(id, penId, on) {
  const p = plotPen(id, penId);
  if (!p || penShowsWidth(p) === !!on) return false;
  plotStep(on ? 'Show pen width' : 'Hide pen width', () => replacePen(id, penId, (q) => ({ ...q, showWidth: !!on })));
  return true;
}
/** One OUTLINE setting of a pen (one step): 'draw' (on / off), 'style' (an OUTLINE_STYLES id) or one of its style's declared
 *  params (kept by the shared coerceParam: the declared range, as Sketch's own fields keep it). */
export function setPenOutline(id, penId, key, value) {
  const p = plotPen(id, penId);
  if (!p) return false;
  const now = penOutline(p);
  let v;
  if (key === OUTLINE_DRAW.key) v = !!value;
  else if (key === 'style') { if (!outlineStyle(value)) return false; v = value; }
  else { const d = outlineStyle(now.style).params.find((x) => x.key === key); if (!d || !Number.isFinite(+value)) return false; v = coerceParam(d, value); }
  if (now[key] === v) return false;
  plotStep('Pen outline', () => replacePen(id, penId, (q) => ({ ...q, outline: { ...(q.outline || {}), [key]: v } })));
  return true;
}
/** One FILL setting of a pen (one step): 'pattern' ('none' or a FILL_PATTERNS id) or one of its pattern's declared params. Needs
 *  the shared fills (loadPlotFills) for a param or a pattern id; resolves to whether it wrote. */
export async function setPenFill(id, penId, key, value) {
  const fills = await loadPlotFills();
  const p = plotPen(id, penId);
  if (!p) return false;
  const now = penFill(p, fills);
  let v;
  if (key === 'pattern') { if (value !== 'none' && !fills.fillPattern(value)) return false; v = value; }
  else { const e = fills.fillPattern(now.pattern), d = e && e.params.find((x) => x.key === key); if (!d || !Number.isFinite(+value)) return false; v = coerceParam(d, value); }
  if (now[key] === v) return false;
  plotStep('Pen fill', () => replacePen(id, penId, (q) => ({ ...q, fill: { ...(q.fill || {}), [key]: v } })));
  return true;
}
/** Where a pen's shapes come from: its own lines (null / its id) or another pen's of the same Plot (one step). */
export function setPenShapesFrom(id, penId, fromId) {
  const rec = plotById(id), p = plotPen(id, penId);
  if (!p) return false;
  const v = fromId == null || String(fromId) === String(penId) ? null : String(fromId);
  if (v != null && !penOf(rec, v)) return false;
  if ((p.shapesFrom == null ? null : String(p.shapesFrom)) === v) return false;
  plotStep('Pen shapes', () => replacePen(id, penId, (q) => { const { shapesFrom, ...rest } = q; return v == null ? rest : { ...rest, shapesFrom: v }; }));
  return true;
}
/** Add a pen on top of Plot `id`'s pens (core/plot/plot-place.js newPen; one step); it becomes the active pen. */
export function addPen(id) {
  const rec = plotById(id);
  if (!rec) return null;
  const pen = newPen(rec);
  plotStep('Add pen', () => replacePlot(id, (r) => ({ ...r, pens: [...(r.pens || []), pen] })));
  _activePen = { plot: String(id), pen: pen.id };
  syncPlot();
  return plotPen(id, pen.id);
}
/** Delete a pen (one step). A pen another pen takes its shapes from leaves that one drawing its own lines (none). */
export function removePen(id, penId) {
  if (!plotPen(id, penId)) return false;
  plotStep('Delete pen', () => replacePlot(id, (r) => ({ ...r, pens: r.pens.filter((p) => String(p.id) !== String(penId))
    .map((p) => (p.shapesFrom != null && String(p.shapesFrom) === String(penId) ? (({ shapesFrom, ...rest }) => rest)(p) : p)) })));
  return true;
}

// ── layers of shapes (core/plot/plot-place.js LAYER_TYPES) ──────────────────────────────────────────────────────────────
/** Shape layer `pen` under its DEFAULT name (colour + type), unless it was named by hand. */
function defaultNamed(rec, pen) {
  if (isDotsLayer(pen) && !pen.named) return { ...pen, name: dotsName(pen.colour, takenNames(rec && rec.pens, pen.id), pen.kind) };
  if (!isShapeLayer(pen) || pen.named) return pen;
  return { ...pen, name: layerName(pen.colour, layerType(pen).id, takenNames(rec && rec.pens, pen.id)) };
}
/** A layer's TYPE (Fill + outline / Fill / Outline; one step). Its default name follows. */
export function setLayerType(id, penId, type) {
  const p = plotPen(id, penId);
  if (!isShapeLayer(p) || !LAYER_TYPES.some((t) => t.id === type) || layerType(p).id === type) return false;
  plotStep('Layer type', () => replacePen(id, penId, (q) => defaultNamed(plotById(id), { ...q, type })));
  return true;
}
/** A layer's SHAPES (ids of the Plot's shapes; one step). An empty list is kept: the layer stays, drawing nothing. */
export function setLayerShapes(id, penId, shapeIds) {
  const rec = plotById(id), p = plotPen(id, penId);
  if (!isShapeLayer(p)) return false;
  const known = new Set((rec.shapes || []).map((s) => String(s.id))), next = [...new Set((shapeIds || []).map(String))].filter((x) => known.has(x));
  if (next.length === p.shapes.length && next.every((x, i) => x === String(p.shapes[i]))) return false;
  plotStep('Layer shapes', () => replacePen(id, penId, (q) => ({ ...q, shapes: next })));
  return true;
}
/** A NEW layer of `type` and `colour` holding `shapeIds`, on top (one step), the active one. Null when the Plot has no shapes. */
export function addLayer(id, { type = 'fill', colour = null, shapes = [] } = {}) {
  const rec = plotById(id);
  if (!rec || !Array.isArray(rec.shapes)) return null;
  const pen = newLayer(rec, type, colour || PEN_COLOURS[rec.pens.length % PEN_COLOURS.length], shapes);
  plotStep('New layer', () => replacePlot(id, (r) => ({ ...r, pens: [...r.pens, pen] })));
  _activePen = { plot: String(id), pen: pen.id };
  syncPlot();
  return plotPen(id, pen.id);
}
/** A copy of layer `penId` right above it (one step): the same shapes, type and settings, its own default name. */
export function duplicateLayer(id, penId) {
  const rec = plotById(id), p = plotPen(id, penId);
  if (!isShapeLayer(p)) return null;
  const base = newLayer(rec, layerType(p).id, p.colour, p.shapes), copy = { ...p, id: base.id, name: base.name, shapes: [...p.shapes] };
  delete copy.named;
  plotStep('Duplicate layer', () => replacePlot(id, (r) => { const i = r.pens.findIndex((q) => String(q.id) === String(penId)); return { ...r, pens: [...r.pens.slice(0, i + 1), copy, ...r.pens.slice(i + 1)] }; }));
  _activePen = { plot: String(id), pen: copy.id };
  syncPlot();
  return plotPen(id, copy.id);
}

// CHOOSING SHAPES on the editor's board (Fred: "create new layer, select the type fill or outline, and choose shape"): while a
// pick is open, a tap on the active Plot toggles the shape under it (core/plot/plot-place.js shapeAt); Done writes ONE step.
let _pick = null; // { plot, pen (null = a new layer), type, ids: Set }
/** The open shape pick: { plot, pen, type, ids: [shape ids] }, or null. */
export const shapePick = () => (_pick ? { plot: _pick.plot, pen: _pick.pen, type: _pick.type, ids: [..._pick.ids] } : null);
/** Start choosing shapes for Plot `id`: layer `penId`'s (its list as it stands), or a NEW layer's of `type` (penId null). */
export function startShapePick(id, penId = null, type = 'fill') {
  const rec = plotById(id), p = penId != null ? plotPen(id, penId) : null;
  if (!rec || !Array.isArray(rec.shapes) || (penId != null && !isShapeLayer(p))) return false;
  _pick = { plot: String(id), pen: p ? String(p.id) : null, type: p ? layerType(p).id : (LAYER_TYPES.some((t) => t.id === type) ? type : 'fill'), ids: new Set(p ? p.shapes.map(String) : []) };
  _active = String(id);
  _inkKeys.delete(String(id));
  syncPlot();
  return true;
}
/** The type of the NEW layer being picked for (no effect on an existing layer's pick). */
export function setShapePickType(type) {
  if (!_pick || _pick.pen != null || !LAYER_TYPES.some((t) => t.id === type) || _pick.type === type) return false;
  _pick.type = type;
  syncPlot();
  return true;
}
/** Add / remove shape `shapeId` in the open pick. */
export function toggleShapePick(shapeId) {
  const rec = _pick && plotById(_pick.plot), k = String(shapeId);
  if (!rec || !(rec.shapes || []).some((s) => String(s.id) === k)) return false;
  if (_pick.ids.has(k)) _pick.ids.delete(k); else _pick.ids.add(k);
  _inkKeys.delete(_pick.plot);
  syncPlot();
  return true;
}
/** Close the pick. `keep`: write it (ONE step) -- the layer's new list, or the new layer (of the pick's type, in its first
 *  shape's colour); returns that layer. Not kept, or a new layer with no shape picked: nothing changes (null). */
export function endShapePick(keep) {
  const pk = _pick;
  if (!pk) return null;
  _pick = null;
  _inkKeys.delete(pk.plot);
  const rec = plotById(pk.plot), ids = rec ? (rec.shapes || []).map((s) => String(s.id)).filter((x) => pk.ids.has(x)) : [];
  let out = null;
  if (keep && rec && pk.pen != null) { setLayerShapes(rec.id, pk.pen, ids); out = plotPen(rec.id, pk.pen); }
  else if (keep && rec && ids.length) out = addLayer(rec.id, { type: pk.type, colour: rec.shapes.find((s) => String(s.id) === ids[0]).colour, shapes: ids });
  syncPlot();
  return out;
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

/** The Re-trace button at the top of the editor's Plot panel (the palette markup), beside Fit to board. */
export const PLOT_RETRACE_EDITOR_ID = 'editorPlotRetrace';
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
  const again = byId(PLOT_RETRACE_EDITOR_ID); // beside Fit to board, at the top of the panel: in reach on the phone's sheet
  if (again) again.hidden = !(rec && canRetrace(rec.id));
}

/** A pen's fill waits for the shared fills: load them (once), then draw everything again. */
let _fillsAsked = false;
function askFills() {
  if (_fillsAsked || plotFills()) return;
  _fillsAsked = true;
  loadPlotFills().then(() => syncPlot(), (e) => console.warn('[plot] the shared fills did not load:', e));
}
/** The 3D view's drawing: every shown Plot's visible pens on the board (none = cleared). */
function syncPreview() {
  const pv = AppState.preview;
  if (!pv || typeof pv.setPlotDrawing !== 'function') return;
  const pens = plots().filter((r) => r.show !== false).flatMap((r) => plotOnBoard(r, plotFills()));
  if (pens.some((p) => p.waiting)) askFills();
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
const _inkKeys = new Map(); // Plot id -> { pens, scale, fills } its ink group was drawn from (records are never edited in place)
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

/** The editor's hairline for a pen whose "Show pen width" is off (mm, as the 3D view's PLOT_LOOK.hairlineMm). */
const HAIRLINE_MM = 0.15;
/** A Plot's visible pens drawn in its own frame (inches from its box centre, y down) at their widths, AT ITS SCALE (the pens'
 *  toolpaths run at that size: core/plot/plot-place.js plotInkLocal); a move / turn is the group's transform. */
function drawInk(ink, rec) {
  while (ink.firstChild) ink.firstChild.remove();
  const drawn = plotInkLocal(rec, plotFills());
  if (drawn.some((d) => d.waiting)) askFills();
  for (const { pen, lines } of drawn) {
    const w = penShowsWidth(pen) ? penWidth(pen) : HAIRLINE_MM;
    const g = svgEl('g', { fill: 'none', stroke: pen.colour || '#202020', 'stroke-width': String(w / MM_PER_IN), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'data-plot-pen': pen.name, 'data-plot-pen-id': pen.id }, ink);
    if (pen.dots) { svgEl('path', { d: lines.map(([[x, y], to]) => `M${fmt(x / MM_PER_IN)} ${fmt(y / MM_PER_IN)}${to ? `L${fmt(to[0] / MM_PER_IN)} ${fmt(to[1] / MM_PER_IN)}` : 'h0'}`).join('') }, g); continue; } // one path: a round cap is the dot
    for (const l of lines) svgEl('polyline', { points: l.map(([x, y]) => `${fmt(x / MM_PER_IN)},${fmt(y / MM_PER_IN)}`).join(' ') }, g);
  }
  if (_pick && String(rec.id) === _pick.plot) drawPick(ink, rec);
}
/** The pick's look: the picked shapes in orange (apart from any ink colour's blue box and handles), the others a faint grey line. */
const PICK_LOOK = Object.freeze({ on: '#ff7a00', fill: 'rgba(255,122,0,0.38)', off: 'rgba(60,60,60,0.45)' });
/** The shapes of the open pick over the Plot's ink: every shape faint (what can be tapped), the picked ones lit. */
function drawPick(ink, rec) {
  const r = plotRecordOf(rec), b = r && pensBox(r.pens);
  if (!b || !Array.isArray(rec.shapes)) return;
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, s = r.scale, w = 1.5 * cssPx();
  const g = svgEl('g', { class: 'plot-pick', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, ink);
  for (const sh of rec.shapes) {
    const on = _pick.ids.has(String(sh.id));
    const d = sh.lines.map((l) => `M${l.map(([x, y]) => `${fmt(((x - cx) * s) / MM_PER_IN)} ${fmt(((y - cy) * s) / MM_PER_IN)}`).join('L')}`).join('');
    svgEl('path', { d, 'data-plot-shape': sh.id, 'data-picked': on ? '1' : '0', 'fill-rule': 'evenodd', fill: on && sh.filled ? PICK_LOOK.fill : 'none',
      stroke: on ? PICK_LOOK.on : PICK_LOOK.off, 'stroke-width': String(on ? 2.4 * w : 0.7 * w) }, g);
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
    const k = _inkKeys.get(String(rec.id)), fills = !!plotFills();
    if (!k || k.pens !== rec.pens || k.scale !== q.scale.x || k.fills !== fills) {
      drawInk(ink, q.scale.x === rec.scale ? rec : { ...rec, scale: q.scale.x }); // a scale gesture: its pens at the size it shows
      _inkKeys.set(String(rec.id), { pens: rec.pens, scale: q.scale.x, fills });
    }
    const c = toEditor(q.at);
    ink.setAttribute('transform', `translate(${fmt(c.x)} ${fmt(c.y)}) rotate(${fmt(-q.turn)})`);
    ink.setAttribute('opacity', rec.show !== false ? '1' : '0.35');
  }
  let box = _g.querySelector('#plotBox');
  const q = inTab && a && !(_pick && _pick.plot === String(a.id)) ? placeOf(a) : null; // (no box while its shapes are chosen: it cannot move, and its handles would cover shapes)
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
  if (_pick && String(a.id) === _pick.plot) { // choosing shapes: the tap toggles the shape under it; the Plot does not move
    const hit = shapeAt(a, toBoard(at), PICK_TOL_PX * cssPx());
    if (hit != null) toggleShapePick(hit);
    return true;
  }
  const h = hitTestHandle(boxHandles(q).records, at);
  const [X, Y] = toBoard(at);
  const kind = h ? h.kind : insidePlace(q, X, Y) ? 'move' : null;
  if (!kind) return false;
  if (ed) ed._grabAtFinger = true; // the drag follows the finger, not the aim marker
  _xf = { id: a.id, kind, pt0: at, start: [X, Y], place0: q, place: q, moved: false, grip: h ? toBoard({ x: h.hx, y: h.hy }) : null,
    anchor: h && h.kind === 'scale' ? toBoard({ x: h.ax, y: h.ay }) : null };
  return true;
}
function move(pt, e) {
  const x = _xf;
  if (!x) return;
  if (!x.moved && Math.hypot(pt.x - x.pt0.x, pt.y - x.pt0.y) / cssPx() < DRAG_START_PX) return;
  x.moved = true;
  const [X, Y] = toBoard(pt), q0 = x.place0;
  if (x.kind === 'move') x.place = { ...q0, at: [q0.at[0] + X - x.start[0], q0.at[1] + Y - x.start[1]] }; // free: no pixel to snap to
  else if (x.kind === 'scale') {
    // the Pixel box's corner (main/height-panel.js): the drag from the opposite corner along the box's turned axes, the ratio
    // kept (a Plot's scale is one number), the Vector handles' floor
    const a0 = inPicture(q0, x.anchor[0], x.anchor[1]), g = inPicture(q0, x.grip[0], x.grip[1]), n = inPicture(q0, X, Y);
    const f = Math.max(minScaleFactor(q0.sizeIn.w * q0.scale.x), minScaleFactor(q0.sizeIn.h * q0.scale.y), cornerScale(g[0] - a0[0], g[1] - a0[1], n[0] - a0[0], n[1] - a0[1]));
    x.place = scaledPlace(q0, { x: f, y: f }, x.anchor);
  } else {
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
  if (x && x.moved && plotById(x.id)) plotStep(x.kind === 'move' ? 'Move Plot' : x.kind === 'scale' ? 'Resize Plot' : 'Turn Plot', () => replacePlot(x.id, (r) => recordAtPlace(r, x.place)));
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
  document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('#editorPlotFit')) fitPlotToBoard(); else if (e.target && e.target.closest && e.target.closest(`#${PLOT_RETRACE_EDITOR_ID}`)) retracePlot().catch((err) => console.warn('[plot] the Re-trace did not open:', err)); }); // the panel's Fit to board button
  for (const ev of ['editorBoardResized', 'editorViewChanged', 'editorTopViewUpdated']) document.addEventListener(ev, () => syncPlotOverlay());
  document.addEventListener('stockSizeChanged', () => syncPlot()); // Scale to fit moved the Plots (core/board-scale.js 'plotLayers')
  syncPlot();
}
