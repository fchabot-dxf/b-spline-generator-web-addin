/**
 * core/plot/plot-place.js -- "Draw on relief" (Fred 2026-12-30): a PLOT feature's record (P.plotLayers, the layer stack's 'plot'
 * type, main/layer-stack.js FEATURE_TYPES.plot) and its place on the board. PURE: no DOM, no app state.
 *
 * P.plotLayers = [record, ...] (absent / [] = no Plot: a board saved before this feature loads, lays and carves exactly as before --
 * a Plot is NEVER carved, no height reads it). A record:
 *   { id, name, at: [X, Y], turn, scale, show, steep, sheet: { widthMm, heightMm } | null, source, pens: [pen, ...] }
 *   at     where the CENTRE of the pens' box stands (board inches, +Y up, origin the board's centre)
 *   turn   degrees ccw about that centre
 *   scale  1 = 1 mm is 1 mm (the only value today: PLOT_PLACE.scaleHandle is off; a pen's line width never scales)
 *   show   its preview on / off (the 3D view and the editor's board)
 *   steep  mark the steep spots (a spring pen may skid there) in red in the 3D view
 *   sheet  the imported file's sheet (mm); source: the file's name ('' = none yet)
 * PLACEMENT IS THE FEATURE'S (advisor 2026-12-30): one move / turn for all its pens, so the colours never drift apart.
 *
 * A PEN LAYER holds only its drawing and how it shows -- whatever its source (a plot SVG today; a Vector or Pixel layer sent to
 * a Plot later):
 *   { id, name, colour, widthMm, lines: [[[x, y], ...], ...] (mm, Y down, the sheet's frame), visible }
 * Their order is the array's (the file's pen order, bottom first).
 *
 * The place is said in core/height/layer-place.js's own terms ({ at, sizeIn, scale, turn, rot }), so the editor's box runs through
 * that module's placeCorners / insidePlace / turnedPlace and editor-transform-handles.js -- no second transform of its own.
 */
import { MM_PER_IN } from './relief-drape.js';
import { normTurn } from '../height/layer-place.js';

/** The placement box's switches. scaleHandle: the corner handles that scale the drawing -- HELD OFF (advisor 2026-12-30: a scale
 *  spreads or crams the hatch fills Pen Plotter spaced for the pen's width); true puts them back (plotScaleNote warns). */
export const PLOT_PLACE = Object.freeze({ scaleHandle: false });
/** How a Plot's pen layers show in the layer stacks (advisor 2026-12-30, Fred's call pending): 'layers' = one fold-open row per
 *  pen (eye, name, colour); 'folded' = none, the Plot's row stands for all its pens (its card's summary names them). */
export const PLOT_PEN_ROWS = 'layers';

const PLOT_KEY = 'plot:';
/** A Plot's stack key ('plot:<id>'): never in the stamp order (core/stamp/order.js) -- a Plot carves nothing. */
export const plotKey = (rec) => `${PLOT_KEY}${rec.id}`;
export const isPlotKey = (key) => typeof key === 'string' && key.startsWith(PLOT_KEY);

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** The board's Plot records (P.plotLayers read safely). */
export const plotRecords = (p) => (Array.isArray(p && p.plotLayers) ? p.plotLayers.filter((r) => r && typeof r === 'object' && r.id != null) : []);

/** A new, empty Plot feature (no pens yet: its card's Import fills it), standing at the board's centre, unturned, shown, its
 *  steep spots marked. `records`: the Plots already on the board (the next free id and 'Plot N'). */
export function newPlotFeature(records = []) {
  let n = 1;
  const ids = new Set(records.map((r) => String(r.id))), names = new Set(records.map((r) => r.name));
  while (ids.has(`p${n}`) || names.has(`Plot ${n}`)) n++;
  return { id: `p${n}`, name: `Plot ${n}`, at: [0, 0], turn: 0, scale: 1, show: true, steep: true, sheet: null, source: '', pens: [] };
}

/** The pen layers of a parsed plot file (core/plot/relief-drape.js parsePlotSvg): one per pen, visible, in the file's order. */
export function pensFromDrawing(drawing) {
  return ((drawing && drawing.pens) || []).filter((p) => p.lines && p.lines.length).map((p, i) => ({
    id: `pen${i + 1}`, name: p.name || `Pen ${i + 1}`, colour: p.colour || '#202020', widthMm: p.widthMm, lines: p.lines, visible: true,
  }));
}

/** The box (mm, as written: Y down) around every line of `pens` (pen layers or a parsed drawing's pens), or null (no line). */
export function pensBox(pens) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pen of pens || []) for (const l of pen.lines || []) for (const [x, y] of l) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < x0 ? null : { x0, y0, x1, y1 };
}
/** The box around a parsed drawing's lines (its pens), or null. */
export const drawingBox = (drawing) => pensBox(drawing && drawing.pens);

/** Plot `rec` holding parsed drawing `drawing` (an import: its pens replace the old ones, its placement stays -- a first import
 *  stands at the board's centre, at 100 %). Throws when the file holds no line (nothing to draw). Never fitted to the board. */
export function withDrawing(rec, drawing, source = '') {
  const pens = pensFromDrawing(drawing);
  if (!pensBox(pens)) throw new Error('This file has no lines to draw.');
  return { ...rec, sheet: { widthMm: num(drawing.widthMm, 0), heightMm: num(drawing.heightMm, 0) }, source: String(source || ''), pens };
}

/** A record read safely (a hand-edited / partial one): its numbers or their defaults; null when it is not a Plot record. */
export function plotRecordOf(rec) {
  if (!rec || typeof rec !== 'object' || rec.id == null) return null;
  const at = Array.isArray(rec.at) ? [num(rec.at[0], 0), num(rec.at[1], 0)] : [0, 0];
  return { ...rec, at, turn: num(rec.turn, 0), scale: num(rec.scale, 1) > 0 ? num(rec.scale, 1) : 1, show: rec.show !== false,
    steep: rec.steep !== false, pens: Array.isArray(rec.pens) ? rec.pens.filter((p) => p && Array.isArray(p.lines)) : [] };
}

/** The Plot's PLACE (core/height/layer-place.js shape): the box of ALL its pens (a hidden pen keeps the box where it is), or null
 *  (no pen yet). */
export function plotPlace(rec) {
  const r = plotRecordOf(rec), b = r && pensBox(r.pens);
  if (!b) return null;
  return { kind: 'plot', at: [r.at[0], r.at[1]], sizeIn: { w: (b.x1 - b.x0) / MM_PER_IN, h: (b.y1 - b.y0) / MM_PER_IN }, scale: { x: r.scale, y: r.scale }, turn: r.turn, rot: 0 };
}

/** Record `rec` at place `q` (a box gesture's result): its centre, turn and (uniform) scale -- every pen with it. */
export function recordAtPlace(rec, q) {
  return { ...rec, at: [q.at[0], q.at[1]], turn: normTurn(q.turn), scale: q.scale.x };
}

/** The VISIBLE pens on the board: [{ name, colour, widthMm, markSteep, lines: [[[X, Y], ...]] }] in board inches (+Y up). Each
 *  point is said from the box centre of all the pens, scaled, turned ccw by `turn`, moved to `at`. A pen's widthMm is its own
 *  (never scaled); markSteep is the Plot's steep marking. */
export function plotOnBoard(rec) {
  const r = plotRecordOf(rec), b = r && pensBox(r.pens);
  if (!b) return [];
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, k = r.scale / MM_PER_IN;
  const a = (r.turn * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const to = ([x, y]) => { const u = (x - cx) * k, v = (cy - y) * k; return [r.at[0] + u * cs - v * sn, r.at[1] + u * sn + v * cs]; };
  return r.pens.filter((pen) => pen.visible !== false)
    .map((pen) => ({ name: pen.name, colour: pen.colour, widthMm: pen.widthMm, markSteep: r.steep, lines: pen.lines.map((l) => l.map(to)) }));
}

/** A Plot's pens said in one line: 'Blue 0.5 mm · Green 0.8 mm' ('' = none). */
export const pensText = (rec) => (plotRecordOf(rec) || { pens: [] }).pens.map((p) => `${p.name} ${num(p.widthMm, 0)} mm`).join(' · ');
/** How many lines a Plot draws (every pen). */
export const plotLineCount = (rec) => (plotRecordOf(rec) || { pens: [] }).pens.reduce((n, p) => n + p.lines.length, 0);

/** The scale as shown next to the placement: '100 %'. */
export const plotScaleText = (scale) => `${Math.round(num(scale, 1) * 100)} %`;
/** Detection only (advisor 2026-12-30: no clamp, nothing blocked): Pen Plotter spaced its hatch fills for the pen's width, and
 *  the widths stay real, so a scaled drawing spreads or crams them. '' at 100 %. */
export function plotScaleNote(scale) {
  const s = num(scale, 1), pct = Math.round(s * 100);
  if (pct === 100) return '';
  return `Fills were spaced for 100%: at ${pct}% the hatch lines ${s > 1 ? 'are further apart' : 'overlap'}.`;
}
