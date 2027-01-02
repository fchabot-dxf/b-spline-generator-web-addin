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
import { MERGE_MATCH, colourDistance } from './trace-merge.js';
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

// A layer of DOTS (Fred 2027-01-02: pointillism; core/plot/trace-dots.js): { id, name, colour, widthMm, visible, dots: [x, y, x, y, ...]
// (mm, the sheet's frame), marker: { hex, mm } (the pen it was made for) }: one touch of the pen at each. Every reader gets it as a pen
// whose lines are ONE point each. A layer of SHADING LINES (core/plot/trace-lines.js) is the same with kind: 'lines': four numbers a
// stroke. Neither goes to Fusion: thousands of short curves (core/plot/plot-send.js).
/** What a layer of dots holds: numbers per mark, and its word in names and counts. */
const MARKS = Object.freeze({ dots: Object.freeze({ per: 2, word: 'stippling', one: 'dot', icon: 'plot-stipple' }), benday: Object.freeze({ per: 2, word: 'Ben-Day', one: 'dot', icon: 'plot-benday' }), lines: Object.freeze({ per: 4, word: 'cross-hatching', one: 'line', icon: 'plot-crosshatch' }) });
const marksOf = (pen) => MARKS[pen.kind] || MARKS.dots;
/** How many dots or shading lines a layer holds, and that in words. */
export const markCount = (pen) => pen.dots.length / marksOf(pen).per;
export const markText = (pen) => `${markCount(pen).toLocaleString('en-US')} ${marksOf(pen).one}${markCount(pen) === 1 ? '' : 's'}`;
// ── LAYERS of shapes (Fred 2027-01-01) ────────────────────────────────────────────────────────────────────────────────
// "A layer has a colour and a set of lines, but I may want to make 2 layers of the same colour, one for outline, one for fill";
// "a shape could belong to more than one layer"; "each layer should have the option to have fill, outline, and fill + outline".
// A Plot read from an ordinary SVG (or a traced picture) stores its SHAPES once (rec.shapes: [{ id, colour, lines, filled, rule }])
// and its layers (rec.pens, the code's name) hold a TYPE and a list of shape ids: { ..., type, shapes: [id] }. plotRecordOf gives
// every reader the layer's lines / regions / outline / fill as a pen has them, so the ink, the drape and the send run unchanged.
// A Pen Plotter plot file's pens stay as they are (their own lines; no shapes list).
/** The layer TYPES, in the picker's order: what a layer of that type draws, the suffix of its default name, and the Fusion sketch
 *  group(s) its ink goes to (core/plot/plot-send.js; fb_engine/plot_curves.py PLOT_GROUPS). */
export const LAYER_TYPES = Object.freeze([
  Object.freeze({ id: 'both', label: 'Fill + outline', suffix: '', fill: true, outline: true }),
  Object.freeze({ id: 'fill', label: 'Fill', suffix: ' fill', fill: true, outline: false }),
  Object.freeze({ id: 'outline', label: 'Outline', suffix: ' outline', fill: false, outline: true }),
]);
/** The fill a layer starts with (core/plot/plain-svg.js PLAIN_SVG.fill: today's look). */
export const LAYER_FILL = Object.freeze({ pattern: 'hatch' });
/** Whether `pen` is a layer of shapes (else a plot file's pen, with its own lines). */
export const isShapeLayer = (pen) => !!pen && Array.isArray(pen.shapes);
/** The icon (core/icons.js) of what a traced layer draws. */
export const layerIcon = (pen) => (isDotsLayer(pen) ? marksOf(pen).icon : isShapeLayer(pen) && layerType(pen).fill ? 'plot-fill' : 'plot-pen');
/** Whether `pen` is a layer of dots or of shading lines. */
export const isDotsLayer = (pen) => !!pen && Array.isArray(pen.dots);
/** A parsed trace's dots ([{ hex, mm, points }], mm) as layers, after `pens`; a marker that had a layer of dots among `old` keeps that
 *  layer's settings and place (a width set by hand too). */
function dotLayers(pens, dots, old = []) {
  const left = new Map(dots.map((d) => [d.hex, d])), out = [];
  const made = (d, o) => ({ ...o, widthMm: !o.marker || o.widthMm === o.marker.mm ? d.mm : o.widthMm, dots: d.points, kind: d.kind || 'dots', marker: { hex: d.hex, mm: d.mm } });
  const named = (p) => (p.named ? p : { ...p, name: dotsName(p.colour, out.map((q) => q.name), p.kind) });
  for (const p of pens) {
    if (!isDotsLayer(p)) { out.push(p); continue; }
    const d = p.marker && left.get(p.marker.hex);
    if (d) { left.delete(p.marker.hex); out.push((p.kind || 'dots') === (d.kind || 'dots') ? made(d, p) : named(made(d, p))); }
  }
  for (const d of left.values()) out.push(made(d, { id: nextId('pen', [...out, ...old]), name: dotsName(d.hex, out.map((p) => p.name), d.kind), colour: d.hex, visible: true }));
  return out;
}
/** A layer of dots' default name ('Black stippling', 'Black cross-hatching', numbered when `taken`). */
export function dotsName(colour, taken = [], kind = 'dots') {
  const base = `${colourWord(colour)} ${marksOf({ kind }).word}`, used = new Set(taken);
  let name = base;
  for (let n = 2; used.has(name); n++) name = `${base} ${n}`;
  return name;
}
/** Plot `rec` with a marker that both fills and dots loaded ONCE where it can be: the last layer of shapes in a dots layer's colour goes last
 *  of its width, and those dots first. Fills always come before dots (the dots sit on dry paint). */
export function orderDots(rec) {
  const same = (a, b) => String(a.colour).toLowerCase() === String(b.colour).toLowerCase() && a.widthMm === b.widthMm;
  let fills = rec.pens.filter((p) => !isDotsLayer(p)), dots = rec.pens.filter(isDotsLayer);
  for (let i = fills.length - 1; i >= 0; i--) {
    const d = dots.find((q) => same(q, fills[i]));
    if (!d) continue;
    if (fills.slice(i + 1).every((p) => p.widthMm === fills[i].widthMm)) { const [f] = fills.splice(i, 1); fills.push(f); if ((d.kind || 'dots') === 'dots') dots = [d, ...dots.filter((q) => q !== d)]; } // (the others go over each other: theirs is the order they were made in) // (a thinner pen's details stay over it)
    break;
  }
  return { ...rec, pens: [...fills, ...dots] };
}
/** A shape layer's type entry (LAYER_TYPES; an unknown one reads as Fill + outline), or null for a plot file's pen. */
export const layerType = (pen) => (isShapeLayer(pen) ? LAYER_TYPES.find((t) => t.id === pen.type) || LAYER_TYPES[0] : null);
const COLOUR_WORDS = Object.freeze([['Black', 0, 0, 0], ['White', 255, 255, 255], ['Grey', 128, 128, 128], ['Red', 210, 40, 40], ['Orange', 240, 140, 30],
  ['Yellow', 240, 215, 40], ['Green', 50, 150, 60], ['Teal', 0, 128, 128], ['Blue', 40, 100, 200], ['Purple', 130, 50, 160], ['Pink', 225, 90, 160], ['Brown', 120, 75, 45]]);
/** The plain word for colour `hex` (the nearest of COLOUR_WORDS): a layer's default name starts with it. */
export function colourWord(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''));
  if (!m) return 'Layer';
  const [r, g, b] = [1, 2, 3].map((i) => parseInt(m[i], 16));
  let best = COLOUR_WORDS[0], bd = Infinity;
  for (const w of COLOUR_WORDS) { const d = (r - w[1]) ** 2 + (g - w[2]) ** 2 + (b - w[3]) ** 2; if (d < bd) { bd = d; best = w; } }
  return best[0];
}
/** A layer's DEFAULT name: its colour's word + its type's suffix ('Red', 'Red fill', 'Red outline'), numbered from 2 when `taken`
 *  (the other layers' names) already holds it. Fusion's sketches take it (Fred: "Red outline", "Red fill", "Red fill 2"). */
export function layerName(colour, typeId, taken = []) {
  const t = LAYER_TYPES.find((x) => x.id === typeId) || LAYER_TYPES[0], base = `${colourWord(colour)}${t.suffix}`, used = new Set(taken);
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
/** The mark a layer holding no shape carries in the lists (it stays after a Re-trace; its settings are kept). */
export const LAYER_EMPTY_MARK = '0 shapes';
/** A layer's name as the layer lists show it: marked when it is a shape layer with no shape. */
export const layerRowName = (pen) => { const name = (pen && pen.name) || 'Pen'; return isShapeLayer(pen) && !pen.shapes.length ? `${name} · ${LAYER_EMPTY_MARK}` : name; };
const nextId = (prefix, list) => { const ids = new Set((list || []).map((x) => String(x.id))); let n = (list || []).length + 1; while (ids.has(`${prefix}${n}`)) n++; return `${prefix}${n}`; };
/** The names `pens` hold (less layer `exceptId`'s), as a new default name must avoid them: a Fill + outline layer also holds its
 *  two Fusion sketch names ('<name> fill', '<name> outline'; recordForSend), so no second layer is named as one of them. */
export function takenNames(pens, exceptId = null) {
  return (pens || []).filter((p) => exceptId == null || String(p.id) !== String(exceptId)).flatMap((p) => {
    const t = layerType(p);
    return t && t.fill && t.outline ? [p.name, ...LAYER_TYPES.filter((x) => x.suffix).map((x) => `${p.name}${x.suffix}`)] : [p.name];
  });
}
/** A NEW layer of type `typeId` and colour `colour` holding shapes `shapeIds`, for Plot `rec`: the next free id, its default name. */
export function newLayer(rec, typeId, colour, shapeIds = []) {
  const pens = (rec && rec.pens) || [], t = LAYER_TYPES.find((x) => x.id === typeId) || LAYER_TYPES[0];
  return { id: nextId('pen', pens), name: layerName(colour, t.id, takenNames(pens)), colour, widthMm: PEN_WIDTH.default, visible: true,
    type: t.id, shapes: [...shapeIds], fill: { ...LAYER_FILL } };
}
/** An ordinary SVG's drawing (core/plot/plain-svg.js, `plain`) as { shapes, pens }: every filled shape (its rings) and every
 *  stroke-only line is ONE shape; ONE layer per colour holds that colour's shapes -- Fill + outline when any is filled (today's
 *  look: outlined, hatched), Outline when none is (a line drawing). */
export function layersFromDrawing(drawing) {
  const shapes = [], pens = [];
  for (const p of (drawing && drawing.pens) || []) {
    if (!p.lines || !p.lines.length) continue;
    const ids = [], inRegion = new Set();
    const add = (lines, filled, rule) => { const id = `s${shapes.length + 1}`; shapes.push({ id, colour: p.colour || '#202020', lines, filled, ...(filled ? { rule: rule || 'evenodd' } : {}) }); ids.push([id, Math.min(...lines.map((l) => p.lines.indexOf(l)))]); };
    for (const r of p.regions || []) { for (const i of r.lines) inRegion.add(i); add(r.lines.map((i) => p.lines[i]).filter(Boolean), true, r.rule); }
    p.lines.forEach((l, i) => { if (!inRegion.has(i)) add([l], false); });
    ids.sort((a, b) => a[1] - b[1]); // the file's drawing order
    const filled = (p.regions || []).length > 0, colour = p.colour || '#202020', type = filled ? 'both' : 'outline';
    pens.push({ id: `pen${pens.length + 1}`, name: layerName(colour, type, pens.map((q) => q.name)), colour, widthMm: p.widthMm, visible: true,
      type, shapes: ids.map((x) => x[0]), fill: { ...LAYER_FILL, ...(p.fill || {}) } });
  }
  return { shapes, pens };
}
const _asPen = new WeakMap(); // layer -> { shapes (the record's list it was read against), pen }
/** Shape layer `pen` of a record whose shapes are `shapes`, AS A PEN: its lines and regions (its shapes', in its list's order),
 *  its outline drawn or not and its fill on or off by its type. Another pen as it is. */
function layerAsPen(pen, shapes) {
  if (isDotsLayer(pen)) {
    let p = _asPen.get(pen);
    if (!p) { const lines = [], { per } = marksOf(pen); for (let i = 0; i + per <= pen.dots.length; i += per) { const l = []; for (let k = i; k < i + per; k += 2) l.push([pen.dots[k], pen.dots[k + 1]]); lines.push(l); } _asPen.set(pen, p = { ...pen, lines }); }
    return p;
  }
  if (!isShapeLayer(pen)) return pen;
  const hit = _asPen.get(pen);
  if (hit && hit.shapes === shapes) return hit.pen;
  const t = layerType(pen), byId = new Map((shapes || []).map((s) => [String(s.id), s])), lines = [], regions = [];
  for (const id of pen.shapes) {
    const s = byId.get(String(id));
    if (!s) continue;
    const first = lines.length;
    for (const l of s.lines) lines.push(l);
    if (s.filled) regions.push({ lines: s.lines.map((_, k) => first + k), rule: s.rule || 'evenodd' });
  }
  const out = { ...pen, lines, regions, outline: { ...(pen.outline || {}), draw: t.outline }, fill: t.fill ? { ...LAYER_FILL, ...(pen.fill || {}) } : { pattern: FILL_NONE.id } };
  _asPen.set(pen, { shapes, pen: out });
  return out;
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
  const layered = drawing && drawing.plain ? layersFromDrawing(drawing) : null, pens = layered ? layered.pens : pensFromDrawing(drawing);
  const { shapes: _old, ...base } = rec; // an ordinary SVG's shapes replace the old ones; a plot file's pens hold their own lines
  const next = { ...base, sheet: { widthMm: num(drawing.widthMm, 0), heightMm: num(drawing.heightMm, 0) }, source: String(source || ''), pens: drawing && drawing.dots ? dotLayers(pens, drawing.dots) : pens, ...(layered ? { shapes: layered.shapes } : {}) };
  if (!pensBox(plotRecordOf(next).pens)) throw new Error('This file has no lines to draw.');
  return next;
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
  const r = plotRecordOf(rec), was = r && pensBox(r.pens);
  let next;
  if (Array.isArray(rec.shapes) && drawing && drawing.plain) next = retracedLayers(rec, drawing);
  else {
    const fresh = withDrawing(rec, drawing, rec.source), old = new Map((rec.pens || []).map((p) => [String(p.colour).toLowerCase(), p]));
    next = { ...fresh, pens: fresh.pens.map((p) => {
      const o = old.get(String(p.colour).toLowerCase());
      return o ? { ...p, ...Object.fromEntries(Object.entries(o).filter(([k]) => !PEN_SHAPE_KEYS.includes(k))) } : p;
    }) };
  }
  // traced for another line width: the layers still at the old one follow it (a width set by hand stays)
  next = { ...next, pens: next.pens.map((p) => {
    const o = rec.pens.find((q) => q.id === p.id), had = o && traceWidth(rec.trace, layerTraced(rec, o)), tip = traceWidth(trace, layerTraced(next, p));
    return tip > 0 && had > 0 && p.widthMm === had && tip !== had ? { ...p, widthMm: tip } : p;
  }) };
  if (next.pens.some(isDotsLayer) || (drawing && drawing.dots)) next = { ...next, pens: dotLayers(next.pens, (drawing && drawing.dots) || [], rec.pens) };
  const now = pensBox(plotRecordOf(next).pens);
  if (!now) throw new Error('This file has no lines to draw.');
  let at = r.at;
  if (was) {
    const dx = ((now.x0 + now.x1) / 2 - (was.x0 + was.x1) / 2) * r.scale / MM_PER_IN, dy = -((now.y0 + now.y1) / 2 - (was.y0 + was.y1) / 2) * r.scale / MM_PER_IN;
    const a = (r.turn * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
    at = [r.at[0] + dx * cs - dy * sn, r.at[1] + dx * sn + dy * cs];
  }
  return { ...next, at, ...(trace ? { trace } : {}) };
}
/** The line width (mm) traced colour `hex` is drawn with in `trace` (a Plot's): its own pen's, else the one width of the trace. */
export const traceWidth = (trace, hex) => (trace && ((trace.tips && trace.tips[String(hex).toLowerCase()]) || (trace.params && trace.params.tip))) || 0;
/** The ONE traced colour layer `pen`'s shapes have (the picture's, whatever colour the layer draws in), or null. */
export function layerTraced(rec, pen) {
  if (!isShapeLayer(pen)) return null;
  const ids = new Set(pen.shapes), cs = new Set((rec.shapes || []).filter((s) => ids.has(s.id)).map((s) => String(s.colour).toLowerCase()));
  return cs.size === 1 ? [...cs][0] : null;
}
/** The pen colours chosen for a traced Plot's colours, as its layers hold them now: { traced hex: layer colour }. */
export function tracedInks(rec) {
  const out = {};
  for (const p of rec.pens || []) { const c = layerTraced(rec, p), ink = String(p.colour).toLowerCase(); if (c && !(c in out) && ink !== c) out[c] = ink; }
  return out;
}
const shapeBox = (s) => pensBox([s]);
const RETRACE_MATCH = 0.5; // a re-traced shape IS an old one when their boxes share over this much (intersection / union)
const RETRACE_PAD_MM = 0.5; // each box grown by this: a straight stroke's box has no height, and still has to match
function boxShare(p, q) {
  const grow = (c) => ({ x0: c.x0 - RETRACE_PAD_MM, y0: c.y0 - RETRACE_PAD_MM, x1: c.x1 + RETRACE_PAD_MM, y1: c.y1 + RETRACE_PAD_MM }), a = grow(p), b = grow(q);
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (!(w > 0 && h > 0)) return 0;
  const i = w * h, u = (a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - i;
  return u > 0 ? i / u : 0;
}
/**
 * Shape-layer Plot `rec` with its picture traced again (`drawing`): the LAYERS stay (names, types, settings, order); the shapes
 * are the new ones. A new shape that matches an old one (the same colour, their boxes sharing over RETRACE_MATCH) takes its id,
 * so it stays in every layer the old one was in. A new shape with no match joins its colour's first layer that outlines and (a
 * filled one) its first that fills -- a new layer of its colour when there is none. "Its colour's" layer is the one that held that
 * traced colour, whatever colour the layer was given since (Fred 2027-01-02: the colours of the pens really used). A shape that is gone leaves its layers; a
 * layer left with no shape stays (its settings are kept; the list marks it "0 shapes").
 */
function retracedLayers(rec, drawing) {
  const fresh = layersFromDrawing(drawing), left = rec.shapes.map((s) => ({ s, box: shapeBox(s), colour: String(s.colour).toLowerCase() }));
  const used = new Set(), shapes = [], added = [], low = (c) => String(c).toLowerCase();
  // each new colour's old one: the nearest within MERGE_MATCH, one to one (a setting changed moves a colour a little)
  const was = new Map(), olds = [...new Set(left.map((o) => o.colour))], news = [...new Set(fresh.shapes.map((f) => low(f.colour)))];
  const pairs = news.flatMap((n) => olds.map((o) => ({ n, o, d: colourDistance(n, o) }))).filter((p) => p.d <= MERGE_MATCH).sort((p, q) => p.d - q.d);
  for (const p of pairs) if (!was.has(p.n) && ![...was.values()].includes(p.o)) was.set(p.n, p.o);
  const held = new Map(rec.pens.map((p) => [p.id, new Set(isShapeLayer(p) ? left.filter((o) => p.shapes.includes(o.s.id)).map((o) => o.colour) : [])]));
  for (const f of fresh.shapes) {
    const box = shapeBox(f), colour = was.get(low(f.colour)) || low(f.colour);
    let best = null, share = RETRACE_MATCH;
    for (const o of left) { if (used.has(o.s.id) || o.colour !== colour || !o.box || !box) continue; const v = boxShare(o.box, box); if (v > share) { share = v; best = o; } }
    if (best) { used.add(best.s.id); shapes.push({ ...f, id: best.s.id }); } else added.push(f);
  }
  const ids = new Set([...rec.shapes.map((s) => String(s.id)), ...shapes.map((s) => String(s.id))]);
  let n = ids.size;
  for (const f of added) { do n++; while (ids.has(`s${n}`)); ids.add(`s${n}`); shapes.push({ ...f, id: `s${n}` }); f.newId = `s${n}`; }
  const kept = new Set(shapes.map((s) => String(s.id)));
  let pens = rec.pens.map((p) => (isShapeLayer(p) ? { ...p, shapes: p.shapes.filter((id) => kept.has(String(id))) } : p));
  for (const f of added) {
    const mine = (want) => pens.findIndex((p) => isShapeLayer(p) && (held.get(p.id) && held.get(p.id).size ? held.get(p.id).has(was.get(low(f.colour))) : low(p.colour) === low(f.colour)) && layerType(p)[want]);
    let targets = [...new Set([mine('outline'), f.filled ? mine('fill') : -1].filter((i) => i >= 0))];
    if (!targets.length) { pens = [...pens, { ...newLayer({ pens }, f.filled ? 'both' : 'outline', f.colour, []), widthMm: fresh.pens[0].widthMm }]; targets = [pens.length - 1]; }
    pens = pens.map((p, i) => (targets.includes(i) ? { ...p, shapes: [...p.shapes, f.newId] } : p));
  }
  return { ...rec, sheet: { widthMm: num(drawing.widthMm, 0), heightMm: num(drawing.heightMm, 0) }, shapes: shapes.map(({ newId, ...sh }) => sh), pens };
}

/** The topmost shape of shape-layer Plot `rec` at board point [X, Y] (inches, +Y up), or null: inside a filled shape, or within
 *  `tolIn` of any shape's line (the editor's "choose shapes" tap). */
export function shapeAt(rec, pt, tolIn = 0.05) {
  const r = plotRecordOf(rec), b = r && pensBox(r.pens);
  if (!b || !Array.isArray(rec.shapes)) return null;
  const a = (r.turn * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), dx = pt[0] - r.at[0], dy = pt[1] - r.at[1];
  const u = dx * cs + dy * sn, v = -dx * sn + dy * cs; // unturned, inches from the box centre
  const x = (u * MM_PER_IN) / r.scale + (b.x0 + b.x1) / 2, y = (-v * MM_PER_IN) / r.scale + (b.y0 + b.y1) / 2, tol = (tolIn * MM_PER_IN) / r.scale;
  const near = (l) => { for (let i = 1; i < l.length; i++) { const [ax, ay] = l[i - 1], [bx, by] = l[i], ex = bx - ax, ey = by - ay, q = ex * ex + ey * ey;
    const t = q > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / q)) : 0; if (Math.hypot(x - ax - t * ex, y - ay - t * ey) <= tol) return true; } return false; };
  const inside = (s) => { let c = false; for (const l of s.lines) for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const [xi, yi] = l[i], [xj, yj] = l[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  let hit = null, area = Infinity; // the smallest shape under the point: a small shape inside a big one stays pickable
  for (const s of rec.shapes) {
    if (!(s.lines.some(near) || (s.filled && inside(s)))) continue;
    const sb = shapeBox(s), ar = sb ? (sb.x1 - sb.x0) * (sb.y1 - sb.y0) : Infinity;
    if (ar <= area) { area = ar; hit = s.id; }
  }
  return hit;
}
/** The names of the two Fusion sketch groups a Plot's ink goes to (fb_engine/plot_curves.py PLOT_GROUPS.kinds). */
export const SEND_GROUPS = Object.freeze({ fill: 'Fill', outline: 'Outline' });
/** Plot `rec` as it is SENT and downloaded: one pen per Fusion sketch, each with its `group`. A Fill + outline layer becomes two
 *  ('<name> fill' in Fill, '<name> outline' in Outline; Fred 2027-01-01); a single-type layer and a plot file's pen stay one. */
export function recordForSend(rec) {
  if (!rec || !Array.isArray(rec.pens)) return rec;
  return { ...rec, pens: rec.pens.flatMap((p) => {
    const t = layerType(p);
    if (!t) return [{ ...p, group: p.outline && p.outline.draw === false ? SEND_GROUPS.fill : SEND_GROUPS.outline }];
    if (t.fill && t.outline) return [{ ...p, type: 'fill', name: `${p.name} fill`, group: SEND_GROUPS.fill }, { ...p, type: 'outline', name: `${p.name} outline`, group: SEND_GROUPS.outline }];
    return [{ ...p, group: t.fill ? SEND_GROUPS.fill : SEND_GROUPS.outline }];
  }) };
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
    steep: rec.steep !== false, pens: Array.isArray(rec.pens) ? rec.pens.filter(Boolean).map((p) => layerAsPen(p, rec.shapes)).filter((p) => Array.isArray(p.lines)) : [] };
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
    waiting, lines: lines.map((l) => l.map(to)), ...(pen.dots ? { marks: true } : {}), ...(pen.group ? { group: pen.group } : {}) }));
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
/** What a Plot holds, for its row: '3 layers · 180 shapes' for a Plot of shapes, '2 pens · 14 lines' for a plot file's. */
export function plotSummary(rec) {
  const n = ((rec && rec.pens) || []).length, plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  const marks = Object.keys(MARKS).map((kind) => ({ kind, dots: ((rec && rec.pens) || []).filter((p) => isDotsLayer(p) && marksOf(p) === MARKS[kind]).flatMap((p) => p.dots) })).filter((m) => m.dots.length).map((m) => ` · ${markText(m)}`).join('');
  return Array.isArray(rec && rec.shapes) ? `${plural(n, 'layer')} · ${plural(rec.shapes.length, 'shape')}${marks}` : `${plural(n, 'pen')} · ${plural(plotLineCount(rec), 'line')}`;
}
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
