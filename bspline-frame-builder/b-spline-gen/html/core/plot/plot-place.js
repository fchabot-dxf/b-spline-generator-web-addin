/**
 * core/plot/plot-place.js -- "Draw on relief" (Fred 2026-12-30): a PLOT feature's record (P.plotLayers, the layer stack's 'plot'
 * type, main/layer-stack.js FEATURE_TYPES.plot) and its place on the board. PURE: no DOM, no app state.
 *
 * P.plotLayers = [record, ...] (absent / [] = no Plot: a board saved before this feature loads, lays and carves exactly as before --
 * a Plot is NEVER carved, no height reads it). A record:
 *   { id, name, at: [X, Y], turn, scale, show, steep, sheet: { widthMm, heightMm } | null, source, pens: [pen, ...] }
 *   at     where the CENTRE of the pens' box stands (board inches, +Y up, origin the board's centre)
 *   turn   degrees ccw about that centre
 *   scale  1 = 1 mm is 1 mm; the box's corners scale it (uniform). A pen's FILLS are made at that size (core/plot/plot-ink.js:
 *          spacing stays in mm); the imported lines are scaled with it; a pen's line width never scales
 *   show   its preview on / off (the 3D view and the editor's board)
 *   steep  kept as saved (default true); the 3D view no longer reads it -- its steep spots are the view's steep-spot pill
 *          (core/preview/leader-lines.js STEEP_SPOT_BADGE, Fred 2026-12-30)
 *   sheet  the imported file's sheet (mm); source: the file's name ('' = none yet)
 * PLACEMENT IS THE FEATURE'S (advisor 2026-12-30): one move / turn for all its pens, so the colours never drift apart.
 *
 * A PEN LAYER holds its drawing, how it shows and its toolpaths -- whatever its source (a plot SVG today; a Vector or Pixel layer
 * sent to a Plot later):
 *   { id, name, colour, widthMm, lines: [[[x, y], ...], ...] (mm, Y down, the sheet's frame), visible,
 *     showWidth?, outline?, fill?, shapesFrom?, regions? }   (core/plot/plot-ink.js: absent = the lines as imported, at the pen's width;
 *     regions = an ordinary SVG's filled shapes, [{ lines: [index into lines, ...], rule }], core/plot/plain-svg.js)
 * Their order is the array's (the file's pen order, bottom first) = the plotting order.
 *
 * The place is said in core/height/layer-place.js's own terms ({ at, sizeIn, scale, turn, rot }), so the editor's box runs through
 * that module's placeCorners / insidePlace / turnedPlace and editor-transform-handles.js -- no second transform of its own.
 */
import { MM_PER_IN } from './relief-drape.js';
import { normTurn } from '../height/layer-place.js';
import { penInk, penWidth, penShowsWidth, PEN_WIDTH, PEN_COLOURS, FILL_NONE } from './plot-ink.js';

/** The placement box's switches. scaleHandle: the corner handles that scale the drawing (uniform) -- ON (Fred 2026-12-30, "B: full
 *  settings": a resize re-runs the pens' fills at the new size, core/plot/plot-ink.js; plotScaleNote says what scales). */
export const PLOT_PLACE = Object.freeze({ scaleHandle: true });
/** How a Plot's pen layers show in the layer stacks (advisor 2026-12-30, Fred's call pending): 'layers' = one fold-open row per
 *  pen (eye, name, colour); 'folded' = none, the Plot's row stands for all its pens (its card's summary names them). */
export const PLOT_PEN_ROWS = 'layers';

/** "Fit to board" (Fred 2026-12-31, "Resize svg to board for convenience"): a drawing is scaled uniformly (aspect kept) so its box, as
 *  turned, fits inside the board's box with `margin` (a fraction of each side) to spare, and is centred on the board. Only the
 *  drawing's scale / place change, never the board; a pen's line width never scales. */
export const PLOT_FIT = Object.freeze({ margin: 0.04 });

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
    // an ordinary SVG's pen (core/plot/plain-svg.js): its filled shapes and its Fill toolpath (a plot file's pens have neither)
    ...(Array.isArray(p.regions) && p.regions.length ? { regions: p.regions } : {}),
    ...(p.fill ? { fill: { ...p.fill } } : {}),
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
 *  stands at the board's centre, at 100 %). Throws when the file holds no line (nothing to draw). Fit it with fitRecordToBoard (the controller does on import). */
export function withDrawing(rec, drawing, source = '') {
  const pens = pensFromDrawing(drawing);
  if (!pensBox(pens)) throw new Error('This file has no lines to draw.');
  return { ...rec, sheet: { widthMm: num(drawing.widthMm, 0), heightMm: num(drawing.heightMm, 0) }, source: String(source || ''), pens };
}

/** The pen settings a re-traced pen keeps from the old pen of its colour: everything but its shapes. */
const PEN_SHAPE_KEYS = Object.freeze(['id', 'lines', 'regions']);
/**
 * Plot `rec` RE-TRACED (its picture traced again, `drawing` the result): the new shapes replace the old ones and stand where the
 * picture stood -- same turn and scale, and `at` moved by however much the shapes' box centre moved in the picture (a Plot stands
 * by its box centre). A new pen of a colour the Plot already had keeps that pen's settings (name, width, outline, fill, shown).
 * `trace`: what to keep for the next Re-trace. Throws when the drawing holds no line.
 */
export function withRetrace(rec, drawing, trace) {
  const r = plotRecordOf(rec), was = r && pensBox(r.pens), next = withDrawing(rec, drawing, rec.source);
  const old = new Map((r ? r.pens : []).map((p) => [String(p.colour).toLowerCase(), p]));
  const pens = next.pens.map((p) => {
    const o = old.get(String(p.colour).toLowerCase());
    if (!o) return p;
    const keep = Object.fromEntries(Object.entries(o).filter(([k]) => !PEN_SHAPE_KEYS.includes(k)));
    return { ...p, ...keep, ...(p.fill && !o.fill ? { fill: p.fill } : {}) };
  });
  const now = pensBox(pens);
  let at = r.at;
  if (was && now) {
    const dx = ((now.x0 + now.x1) / 2 - (was.x0 + was.x1) / 2) * r.scale / MM_PER_IN, dy = -((now.y0 + now.y1) / 2 - (was.y0 + was.y1) / 2) * r.scale / MM_PER_IN;
    const a = (r.turn * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
    at = [r.at[0] + dx * cs - dy * sn, r.at[1] + dx * sn + dy * cs];
  }
  return { ...next, at, pens, ...(trace ? { trace } : {}) };
}

/** Record `rec` fitted to a board `widthIn` x `heightIn` (centred on the board's origin): the largest uniform scale at which its
 *  pens' box (turned by the record's turn) sits inside the board less PLOT_FIT.margin; at = the board's centre. `rec` itself when it
 *  has no box (no pen) or the board has no size. Keeps the turn. */
export function fitRecordToBoard(rec, widthIn, heightIn) {
  const r = plotRecordOf(rec), b = r && pensBox(r.pens);
  if (!b || !(widthIn > 0) || !(heightIn > 0)) return rec;
  const a = (r.turn * Math.PI) / 180, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const w = bw * c + bh * sn, h = bw * sn + bh * c; // the turned box's extent, at 100 %
  const room = 1 - 2 * PLOT_FIT.margin;
  const fits = [];
  if (w > 1e-9) fits.push((widthIn * MM_PER_IN * room) / w);
  if (h > 1e-9) fits.push((heightIn * MM_PER_IN * room) / h);
  if (!fits.length) return rec;
  return { ...rec, at: [0, 0], scale: Math.min(...fits) };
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

/** The pen whose lines pen `pen`'s shapes come from: itself, or (shapesFrom) another pen of the same Plot (null: that pen is gone). */
const shapePenOf = (rec, pen) => (pen.shapesFrom == null || String(pen.shapesFrom) === String(pen.id) ? pen
  : (rec.pens || []).find((p) => String(p.id) === String(pen.shapesFrom)) || null);
/** The lines pen `pen`'s shapes come from: its own, or (shapesFrom) another pen's of the same Plot. */
export function shapeLinesOf(rec, pen) {
  const src = shapePenOf(rec, pen);
  return src ? src.lines || [] : [];
}
/** Those lines' filled shapes (an ordinary SVG's pen: core/plot/plain-svg.js regions), or null (each closed line is a shape). */
export function shapeRegionsOf(rec, pen) {
  const src = shapePenOf(rec, pen);
  return src && Array.isArray(src.regions) ? src.regions : null;
}
/** What each VISIBLE pen of Plot `rec` draws, in the Plot's LOCAL frame: mm from the box centre of all its pens, Y down, at its
 *  scale (core/plot/plot-ink.js penInk: the toolpaths run at that size). [{ pen, lines, waiting }]; [] = no pen line yet. */
export function plotInkLocal(rec, fills) {
  const r = plotRecordOf(rec), b = r && pensBox(r.pens);
  if (!b) return [];
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, s = r.scale;
  const toLocal = ([x, y]) => [(x - cx) * s, (y - cy) * s];
  return r.pens.filter((pen) => pen.visible !== false).map((pen) => ({ pen, ...penInk(pen, shapeLinesOf(r, pen), toLocal, fills, shapeRegionsOf(r, pen)) }));
}
/** The VISIBLE pens on the board: [{ name, colour, widthMm, showWidth, waiting, lines: [[[X, Y], ...]] }] in board
 *  inches (+Y up): each pen's ink (plotInkLocal) turned ccw by `turn` about the box centre and moved to `at`. A pen's widthMm is
 *  its own (never scaled); waiting = its fill waits for the shared fills to load. */
export function plotOnBoard(rec, fills) {
  const r = plotRecordOf(rec);
  if (!r) return [];
  const a = (r.turn * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const to = ([x, y]) => { const u = x / MM_PER_IN, v = -y / MM_PER_IN; return [r.at[0] + u * cs - v * sn, r.at[1] + u * sn + v * cs]; };
  return plotInkLocal(r, fills).map(({ pen, lines, waiting }) => ({ name: pen.name, colour: pen.colour, widthMm: penWidth(pen), showWidth: penShowsWidth(pen),
    waiting, lines: lines.map((l) => l.map(to)) }));
}

/** A NEW pen for Plot `rec` (Add pen): the next free id / 'Pen N', the next colour, the declared width; no lines of its own -- it
 *  fills the shapes of the Plot's first pen that has lines (Pen Plotter's fill toolpath: hatch, outline off). */
export function newPen(rec) {
  const pens = (rec && rec.pens) || [];
  let n = pens.length + 1;
  const ids = new Set(pens.map((p) => String(p.id))), names = new Set(pens.map((p) => p.name));
  while (ids.has(`pen${n}`) || names.has(`Pen ${n}`)) n++;
  const src = pens.find((p) => (p.lines || []).length);
  return { id: `pen${n}`, name: `Pen ${n}`, colour: PEN_COLOURS[(n - 1) % PEN_COLOURS.length], widthMm: PEN_WIDTH.default, lines: [], visible: true,
    ...(src ? { shapesFrom: src.id, outline: { draw: false }, fill: { pattern: 'hatch' } } : { fill: { pattern: FILL_NONE.id } }) };
}

/** A Plot's pens said in one line: 'Blue 0.5 mm · Green 0.8 mm' ('' = none). */
export const pensText = (rec) => (plotRecordOf(rec) || { pens: [] }).pens.map((p) => `${p.name} ${num(p.widthMm, 0)} mm`).join(' · ');
/** How many lines a Plot draws (every pen). */
export const plotLineCount = (rec) => (plotRecordOf(rec) || { pens: [] }).pens.reduce((n, p) => n + p.lines.length, 0);

/** The scale as shown next to the placement: '100 %'. */
export const plotScaleText = (scale) => `${Math.round(num(scale, 1) * 100)} %`;
/** Detection only (no clamp, nothing blocked): the IMPORTED lines scale with the Plot -- a hatch that came in the file spreads or
 *  crams -- while the fills set here are made again at the new size. '' at 100 %. */
export function plotScaleNote(scale) {
  const s = num(scale, 1), pct = Math.round(s * 100);
  if (pct === 100) return '';
  return `The file's own lines are drawn at ${pct}%: a hatch that came in the file is ${s > 1 ? 'further apart' : 'closer together'}. Fills set here keep their spacing.`;
}
