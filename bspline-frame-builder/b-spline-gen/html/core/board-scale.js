/**
 * core/board-scale.js -- "Scale to fit" (Fred 2026-12-27: "change the board to 4 x 6 in and all assets so they fit", an app
 * feature for any board). The STOCK DIMENSIONS size control's choice P.boardResizeMode: 'keep' (the default, and every saved
 * board: what a size change always did -- every piece keeps its size and place in inches) or 'fit' (the user's pick: the
 * whole board's content scales UNIFORMLY by the tighter side's ratio and stays centred on the new board).
 *
 * What scales (s = the step's factor): every size / position IN THE PLANE -- the drawing (Vector, Lattice, text, brick
 * records and pieces), the frame's fixed inches (its inch params, the panel lip, the inset window), the bricks (size,
 * joint, shoulder, painted areas, brush spines, height records, frame blocks, accent clicks), Pixel patches (position and
 * size: the raster keeps its pixels, their pitch scales), Meshes (position and size, its relief height kept), the Flatten
 * band's widths and the flat border. What never scales: every DEPTH (carve depth, Max Height, relief / level / joint depth,
 * Z offsets, bit sizes and angles) and the terrain itself (it is generated over whatever board there is).
 *
 * The factor is taken against a REFERENCE board (P.boardScaleRef = { w, h, s }: the board the content was 1:1 on, and the
 * scale it is at now), so typing the width and then the height (two size changes) lands on the same content as one 7 x 9 ->
 * 4 x 6 change, never a compounded one. A 'keep' size change (or any size write outside the control) drops the reference.
 *
 * Coordinates. Centre-origin records (Pixel, Mesh, the inset window: +Y up, inches from the board centre) map p -> p * s.
 * The drawing and the brick records (editor space: inches from the board's TOP-LEFT) map p -> (p - from/2) * s + to/2.
 * Pure: no DOM writes, no P writes -- main/board-scale.js applies the result as ONE undo step.
 */
import FRAME_DEFS from '../data/frame-defs.js';

export const BOARD_RESIZE_MODES = Object.freeze(['keep', 'fit']);
export const BOARD_RESIZE_DEFAULT = 'keep';
export const resizeModeOf = (p) => (p && BOARD_RESIZE_MODES.includes(p.boardResizeMode) ? p.boardResizeMode : BOARD_RESIZE_DEFAULT);

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

/** One size change in 'fit': `ref` = P.boardScaleRef (null = none yet: the board being left is the reference), `from` /
 *  `to` = { w, h } boards. -> { s: this step's factor, ref: the reference to store }. */
export function fitScaleStep(ref, from, to) {
  const r = ref && finite(ref.w) && finite(ref.h) && finite(ref.s) && ref.w > 0 && ref.h > 0 && ref.s > 0
    ? ref : { w: from.w, h: from.h, s: 1 };
  const total = Math.min(to.w / r.w, to.h / r.h);
  return { s: total / r.s, ref: { w: r.w, h: r.h, s: total } };
}

/** The step's maps: `centre` (centre-origin points), `editor` (top-left editor points), `matrix` (the editor map as an
 *  SVG affine), `len` (a plane length). */
export function boardScaleContext(s, from, to) {
  const e = to.w / 2 - s * from.w / 2, f = to.h / 2 - s * from.h / 2;
  return {
    s, from, to,
    centre: (p) => ({ ...p, x: p.x * s, y: p.y * s }),
    editor: (p) => ({ ...p, x: p.x * s + e, y: p.y * s + f }),
    matrix: { a: s, b: 0, c: 0, d: s, e, f },
    len: (v) => (finite(v) ? v * s : v),
  };
}

/** Every { x, y } (numbers) anywhere inside `v` through `map` -- a brick record's points, a painted area's strokes, a
 *  grout region -- and every `widthIn` (a painted stroke's width) times s. A fresh value. */
export function mapBoardPoints(v, map, s) {
  if (Array.isArray(v)) return v.map((x) => mapBoardPoints(x, map, s));
  if (!v || typeof v !== 'object') return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = k === 'widthIn' && finite(x) ? x * s : mapBoardPoints(x, map, s);
  return finite(v.x) && finite(v.y) ? map(out) : out;
}

// ── Pixel / Mesh ────────────────────────────────────────────────────────────────────────────────────────────────────
/** A Pixel patch (core/height/layer.js): position and size times s (a legacy record without a size followed the board:
 *  it is given the size it had on the board being left); the raster, its heights, Z offset and mapping untouched. */
export function scaleHeightLayer(rec, ctx) {
  if (!rec) return rec;
  const size = rec.sizeIn && finite(rec.sizeIn.w) ? rec.sizeIn : { w: ctx.from.w, h: ctx.from.h };
  const out = { ...rec, position: ctx.centre({ x: 0, y: 0, ...(rec.position || {}) }), sizeIn: { w: size.w * ctx.s, h: size.h * ctx.s } };
  if (finite(rec.softness)) out.softness = rec.softness * ctx.s;
  return out;
}

/** A Mesh (core/stl/layer.js): position x / y, size and edge softness times s; its relief height (unitIn * scale * zScale)
 *  kept -- zScale / s; position.z (a Z offset) and the crop (fractions of the model's own box) untouched. */
export function scaleStlLayer(rec, ctx) {
  if (!rec) return rec;
  const pos = { x: 0, y: 0, z: 0, ...(rec.position || {}) };
  const out = {
    ...rec,
    position: { ...pos, x: pos.x * ctx.s, y: pos.y * ctx.s },
    scale: (finite(rec.scale) ? rec.scale : 1) * ctx.s,
    zScale: (finite(rec.zScale) ? rec.zScale : 1) / ctx.s,
  };
  if (finite(rec.softness)) out.softness = rec.softness * ctx.s;
  if (rec.cropFalloff && finite(rec.cropFalloff.widthIn)) out.cropFalloff = { ...rec.cropFalloff, widthIn: rec.cropFalloff.widthIn * ctx.s };
  return out;
}

// ── Bricks ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The brick elements with their own size / joint / shoulder (editor-brick-tool.js JOINT_ELEMENT's targets). */
export const BRICK_SCALE_KINDS = Object.freeze(['wall', 'frame', 'brush']);
/** The brick settings holding board points (editor space) -- every { x, y } inside maps. */
export const BRICK_POINT_FIELDS = Object.freeze(['heights', 'frameBlocks', 'accent', 'brushAccent', 'removals']);
/** Per-element maps of plane lengths, each with the resolver of its effective value (an unset one = the pattern's / set's
 *  default, made explicit at s times that). */
export const BRICK_ELEMENT_LENGTHS = Object.freeze([
  { map: 'sizeByElement', resolve: 'elementSize' },
  { map: 'groutByElement', resolve: 'elementGroutWidth' },
  { map: 'edgeByElement', resolve: 'elementEdgeRadius' },
]);

/** P.brickSettings (or a record's settings snapshot: the same shape plus its resolved brickLengthIn / grout) at s.
 *  `resolve` = editor-brick-tool.js's { elementSize, elementGroutWidth, elementEdgeRadius }. Depths untouched. */
export function scaleBrickSettings(bs, ctx, resolve) {
  if (!bs || typeof bs !== 'object') return bs;
  const out = clone(bs);
  for (const f of BRICK_POINT_FIELDS) if (out[f] != null) out[f] = mapBoardPoints(out[f], ctx.editor, 1);
  if (resolve) {
    for (const { map, resolve: fn } of BRICK_ELEMENT_LENGTHS) {
      const next = { ...(out[map] || {}) };
      for (const k of BRICK_SCALE_KINDS) { const v = resolve[fn](bs, k); if (finite(v)) next[k] = v * ctx.s; }
      out[map] = next;
    }
  }
  if (finite(out.brickLengthIn)) out.brickLengthIn *= ctx.s; // a snapshot's resolved size
  if (out.grout && finite(out.grout.widthIn)) out.grout = { ...out.grout, widthIn: out.grout.widthIn * ctx.s };
  if (finite(out.wallAreaWidthIn)) out.wallAreaWidthIn *= ctx.s;
  if (out.groutPaint && finite(out.groutPaint.paintInsetIn)) out.groutPaint = { ...out.groutPaint, paintInsetIn: out.groutPaint.paintInsetIn * ctx.s };
  if (out.groutPaintByElement) {
    for (const [k, v] of Object.entries(out.groutPaintByElement)) {
      if (v && finite(v.paintInsetIn)) out.groutPaintByElement[k] = { ...v, paintInsetIn: v.paintInsetIn * ctx.s };
    }
  }
  return out;
}

// ── the frame ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** The frame record (core/frame-record.js): its template's inch params (owner 'frame', unit 'in' -- a stored value, and the
 *  Frame Spec ones at their default when unset: frame_thickness, boundingboxoffset), the panel lip and the inset window
 *  (centre-origin) times s. Its seeds are fractions of the board: they follow the new board as they always did. */
export function scaleFrameRecord(rec, ctx, defs = FRAME_DEFS) {
  if (!rec) return rec;
  const out = clone(rec);
  const tpl = (defs.templates || []).find((t) => t.id === rec.templateId);
  const params = { ...(out.params || {}) };
  for (const p of (tpl && tpl.params) || []) {
    if (p.unit !== 'in' || p.owner !== 'frame') continue;
    if (finite(params[p.name])) params[p.name] *= ctx.s;
    else if (p.category === 'Frame Spec' && finite(p.default)) params[p.name] = p.default * ctx.s;
  }
  out.params = params;
  if (finite(out.panelLip)) out.panelLip *= ctx.s;
  const w = out.insetWindow;
  if (w && typeof w === 'object') out.insetWindow = { ...w, cx: (+w.cx || 0) * ctx.s, cy: (+w.cy || 0) * ctx.s, w: (+w.w || 0) * ctx.s, h: (+w.h || 0) * ctx.s };
  return out;
}

// ── the drawing ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** A layer's plane-length tooling (editor/layers.js TOOLING_DEFAULTS): its offset and edge fillet. Its scale / rotation /
 *  mirror are about the board centre and need nothing; depth / angle / blur (grid cells) never scale. */
export const LAYER_LENGTH_FIELDS = Object.freeze(['tx', 'ty', 'edgeFilletRadius']);
/** A Lattice layer's pattern lengths (editor/editor-lattice-pattern.js PATTERN_DEFAULTS), as paths. */
export const LATTICE_LENGTH_PATHS = Object.freeze([
  'spacing', 'size.width', 'size.height', 'rails.offset', 'rails.spacing', 'ties.minSpacing',
  'widths.rails', 'widths.ties', 'widths.nodeDiameter', 'boundary.joints.size', 'contour.width', 'contour.fromFrame.distance',
]);
const scalePath = (obj, path, s) => {
  const keys = path.split('.'), last = keys.pop();
  let o = obj;
  for (const k of keys) { if (!o || typeof o !== 'object') return; o = o[k]; }
  if (o && typeof o === 'object' && finite(o[last])) o[last] *= s;
};
/** One layer of the roster (data-editor-layers) at s. */
export function scaleEditorLayer(layer, ctx) {
  if (!layer || typeof layer !== 'object') return layer;
  const out = clone(layer);
  for (const f of LAYER_LENGTH_FIELDS) if (finite(out[f])) out[f] *= ctx.s;
  if (out.pattern && typeof out.pattern === 'object') {
    for (const p of LATTICE_LENGTH_PATHS) scalePath(out.pattern, p, ctx.s);
    if (out.pattern.rails && Array.isArray(out.pattern.rails.custom)) out.pattern.rails.custom = out.pattern.rails.custom.map((v) => (finite(v) ? v * ctx.s : v));
  }
  return out;
}

/** An SVG path's `d` through a uniform scale + translate (no rotation: H / V stay H / V, an arc stays an arc with its
 *  radii times s and its flags kept). Absolute coordinates map, relative ones only scale. */
export function scalePathData(d, m) {
  const s = m.a;
  const toks = String(d).match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
  const out = [];
  let i = 0, cmd = null;
  const num = () => Number(toks[i++]);
  const fmt = (v) => String(+v.toFixed(6));
  const X = (v, rel) => (rel ? v * s : v * s + m.e), Y = (v, rel) => (rel ? v * s : v * s + m.f);
  // an arc's flags may be written glued ("011"): split a flag token into its first character
  const flag = () => { const t = toks[i]; if (/^[01]$/.test(t)) { i++; return t; } const c = t[0]; toks[i] = t.slice(1); return c; };
  while (i < toks.length) {
    if (/^[a-zA-Z]$/.test(toks[i])) { cmd = toks[i++]; out.push(cmd); if (cmd === 'Z' || cmd === 'z') continue; }
    if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    if (C === 'Z') { i++; continue; }
    if (C === 'H') out.push(fmt(X(num(), rel)));
    else if (C === 'V') out.push(fmt(Y(num(), rel)));
    else if (C === 'A') {
      const rx = num(), ry = num(), rot = num(), la = flag(), sw = flag(), x = num(), y = num();
      out.push(fmt(rx * Math.abs(s)), fmt(ry * Math.abs(s)), fmt(rot), la, sw, fmt(X(x, rel)), fmt(Y(y, rel)));
    } else {
      const n = { M: 1, L: 1, T: 1, C: 3, S: 2, Q: 2 }[C] || 1;
      for (let k = 0; k < n; k++) { const x = num(), y = num(); out.push(fmt(X(x, rel)), fmt(Y(y, rel))); }
    }
  }
  return out.join(' ');
}

/** The element kinds whose geometry bakes exactly under the map (an element WITH its own transform, text, an image, a
 *  group with a transform: the map is put in front of its transform instead). */
const GEOMETRY = Object.freeze({
  path: { points: [], lengths: [] },
  line: { points: [['x1', 'y1'], ['x2', 'y2']], lengths: [] },
  circle: { points: [['cx', 'cy']], lengths: ['r'] },
  ellipse: { points: [['cx', 'cy']], lengths: ['rx', 'ry'] },
  rect: { points: [['x', 'y']], lengths: ['width', 'height', 'rx', 'ry'] },
  polyline: { points: [], lengths: [] },
  polygon: { points: [], lengths: [] },
});
/** Data attributes holding board points / settings / lengths / an inner drawing, and how each scales. */
export const SVG_DATA_SCALES = Object.freeze({
  'data-brick-area': 'points', // a painted wall area's strokes [{ points, widthIn }]
  'data-grout-region': 'points', // a joint region [{ outer, holes }]
  'data-grout-removed': 'points', // the bricks the Remove tool took out of that element [[{ x, y }...]]
  'data-grout-removed-by': 'points', // the record points that took each one out [[{ x, y }...]]
  'data-brick-settings': 'brickSettings', // a brick record's / spine's settings snapshot
  'data-override-width': 'length', // a lattice piece's own width
  'data-grout-inset': 'length', // a painted joint's inset
  'data-original-svg': 'drawing', // the pre-Expand source of an expanded piece
  'data-original-text-svg': 'drawing',
});
const fmtN = (v) => String(+(+v).toFixed(6));
const numAttr = (el, a) => { const v = el.getAttribute(a); return v == null || v === '' ? null : Number(v); };

function scaleDataAttrs(el, ctx, resolve) {
  for (const [a, kind] of Object.entries(SVG_DATA_SCALES)) {
    const raw = el.getAttribute(a);
    if (raw == null || raw === '') continue;
    try {
      if (kind === 'points') el.setAttribute(a, JSON.stringify(mapBoardPoints(JSON.parse(raw), ctx.editor, ctx.s)));
      else if (kind === 'brickSettings') el.setAttribute(a, JSON.stringify(scaleBrickSettings(JSON.parse(raw), ctx, resolve)));
      else if (kind === 'length') { const v = Number(raw); if (Number.isFinite(v)) el.setAttribute(a, fmtN(v * ctx.s)); }
      else if (kind === 'drawing') el.setAttribute(a, scaleDrawingFragment(raw, ctx, resolve));
    } catch (_) { /* a value that does not parse is left as it was */ }
  }
}

function scaleStrokeWidth(el, s) {
  const w = numAttr(el, 'stroke-width');
  if (w != null && Number.isFinite(w)) el.setAttribute('stroke-width', fmtN(w * s));
  const style = el.getAttribute('style');
  if (style && /stroke-width\s*:/.test(style)) {
    el.setAttribute('style', style.replace(/stroke-width\s*:\s*([-\d.eE+]+)/, (m, v) => `stroke-width:${fmtN(Number(v) * s)}`));
  }
}

const matrixText = (m) => `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map(fmtN).join(' ')})`;

/** One element (and, through a plain group, its children) through the map. */
function scaleElement(el, ctx, resolve) {
  scaleDataAttrs(el, ctx, resolve);
  const tag = (el.localName || el.tagName || '').toLowerCase();
  if (tag === 'defs' || tag === 'title' || tag === 'desc' || tag === 'style') return;
  const own = el.getAttribute('transform');
  const geo = GEOMETRY[tag];
  if (tag === 'g' && !own) { for (const c of Array.from(el.children)) scaleElement(c, ctx, resolve); return; }
  if (!geo || own) { el.setAttribute('transform', own ? `${matrixText(ctx.matrix)} ${own}` : matrixText(ctx.matrix)); return; }
  const m = ctx.matrix;
  if (tag === 'path') { const d = el.getAttribute('d'); if (d) el.setAttribute('d', scalePathData(d, m)); }
  if (tag === 'polyline' || tag === 'polygon') {
    const nums = (el.getAttribute('points') || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
    const pts = [];
    for (let k = 0; k + 1 < nums.length; k += 2) pts.push(`${fmtN(nums[k] * m.a + m.e)},${fmtN(nums[k + 1] * m.d + m.f)}`);
    el.setAttribute('points', pts.join(' '));
  }
  for (const [ax, ay] of geo.points) {
    const x = numAttr(el, ax), y = numAttr(el, ay);
    if (x != null) el.setAttribute(ax, fmtN(x * m.a + m.e));
    if (y != null) el.setAttribute(ay, fmtN(y * m.d + m.f));
    if (x == null && y != null) el.setAttribute(ax, fmtN(m.e)); // an absent x is 0
    if (y == null && x != null) el.setAttribute(ay, fmtN(m.f));
  }
  for (const a of geo.lengths) { const v = numAttr(el, a); if (v != null && Number.isFinite(v)) el.setAttribute(a, fmtN(v * ctx.s)); }
  scaleStrokeWidth(el, ctx.s);
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function parseSvg(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const root = doc.documentElement;
  return root && (root.localName || '').toLowerCase() === 'svg' && !doc.getElementsByTagName('parsererror').length ? { doc, root } : null;
}
const serialize = (node) => new XMLSerializer().serializeToString(node);

/** An inner drawing (markup of elements, no root) at s. */
function scaleDrawingFragment(markup, ctx, resolve) {
  const parsed = parseSvg(`<svg xmlns="${SVG_NS}">${markup}</svg>`);
  if (!parsed) return markup;
  for (const c of Array.from(parsed.root.children)) scaleElement(c, ctx, resolve);
  return Array.from(parsed.root.childNodes).map(serialize).join('');
}

/** P.editorSvg at s: every element through the map (geometry baked where exact, else the map in front of its transform),
 *  its stroke widths and lengths, its data records; the root's viewBox / size at the new board; the layer roster's
 *  lengths. null / unparsable = returned as it was. */
export function scaleEditorSvg(svgText, ctx, resolve = null) {
  if (typeof svgText !== 'string' || !svgText) return svgText;
  const parsed = parseSvg(svgText);
  if (!parsed) return svgText;
  const { root } = parsed;
  for (const c of Array.from(root.children)) scaleElement(c, ctx, resolve);
  if (root.hasAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${fmtN(ctx.to.w)} ${fmtN(ctx.to.h)}`);
  const dpi = Number(root.getAttribute('data-export-dpi')) || 96; // the root's pixel size (editor-io.js: inches x dpi)
  if (root.hasAttribute('width')) root.setAttribute('width', fmtN(ctx.to.w * dpi));
  if (root.hasAttribute('height')) root.setAttribute('height', fmtN(ctx.to.h * dpi));
  const roster = root.getAttribute('data-editor-layers');
  if (roster) {
    try { root.setAttribute('data-editor-layers', JSON.stringify(JSON.parse(roster).map((l) => scaleEditorLayer(l, ctx)))); } catch (_) { /* kept */ }
  }
  return serialize(root);
}

/** A Plot record (P.plotLayers, core/plot/plot-place.js) on the scaled board: its centre follows the board centre (p -> p * s);
 *  its size, turn and pen widths stay (position only, for now). A fresh value; anything not a record passes through. */
export function scalePlotRecord(v, ctx) {
  if (!v || typeof v !== 'object' || !Array.isArray(v.at) || !finite(v.at[0]) || !finite(v.at[1])) return v;
  return { ...v, at: [v.at[0] * ctx.s, v.at[1] * ctx.s] };
}

// ── the board ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** P keys that are plane lengths (inches across the board): the Flatten band's widths, the flat border. */
export const BOARD_PLANE_KEYS = Object.freeze(['edgeMarginIn', 'bandWidthIn', 'bandInnerFeatherIn', 'bandOuterFeatherIn']);

/** THE declared table: each P key that holds content in the plane, and its scaler. */
export const BOARD_SCALE_TYPES = Object.freeze([
  { key: 'heightLayers', scale: (v, ctx) => (Array.isArray(v) ? v.map((r) => scaleHeightLayer(r, ctx)) : v) },
  { key: 'stlLayers', scale: (v, ctx) => (Array.isArray(v) ? v.map((r) => scaleStlLayer(r, ctx)) : v) },
  { key: 'brickSettings', scale: (v, ctx, resolve) => scaleBrickSettings(v, ctx, resolve) },
  { key: 'frame', scale: (v, ctx) => scaleFrameRecord(v, ctx) },
  { key: 'stampLayers', scale: (v, ctx) => (Array.isArray(v) ? v.map((l) => scaleEditorLayer(l, ctx)) : v) },
  { key: 'editorSvg', scale: (v, ctx, resolve) => scaleEditorSvg(v, ctx, resolve) },
  // The Plot features (Draw on relief, centre-origin): their POSITION only -- held at 1 mm = 1 mm (advisor 2026-12-30: the
  // hatch fills were spaced for the pen's width; core/plot/plot-place.js PLOT_PLACE.scaleHandle).
  { key: 'plotLayers', scale: (v, ctx) => (Array.isArray(v) ? v.map((r) => scalePlotRecord(r, ctx)) : v) },
  ...BOARD_PLANE_KEYS.map((key) => ({ key, scale: (v, ctx) => ctx.len(v) })),
]);

/** The board `p` (P-shaped) scaled by `ctx`: { key: new value } for every BOARD_SCALE_TYPES key `p` holds. */
export function scaleBoardContent(p, ctx, resolve = null) {
  const out = {};
  for (const t of BOARD_SCALE_TYPES) if (p && p[t.key] != null) out[t.key] = t.scale(p[t.key], ctx, resolve);
  return out;
}
