/**
 * core/plot/plain-svg.js -- an ORDINARY SVG into a Plot (Fred 2026-12-31: "i want bspline to generate the plotting"): a Trace export
 * (sketch-trace.pages.dev, imagetracer: one <path fill="rgb()" d="M L Q Z"> per colour region, holes as extra subpaths), an
 * Illustrator / Inkscape drawing, anything that is not a Pen Plotter plot file. B-spline makes the pen lines and the fills itself:
 * ONE PEN PER COLOUR, each shape's outline drawn, each FILLED shape hatched inside its region (holes left empty) by the pen's
 * Fill toolpath (core/plot/plot-ink.js, Sketch Studio's shared fills). PURE: no DOM.
 *
 * A Pen Plotter plot file (sketch-studio-plot/1) is read as before by core/plot/relief-drape.js parsePlotSvg; readPlotDrawing
 * below picks the reader (isPlotFile).
 *
 * What is Sketch Studio's and what is b-spline's:
 *   - Sketch's SVG reader (core/plot/svg-import/: the pinned exact copy of packages/core/svg-import.js + import-arcs.js,
 *     tools/sync-sketch-plot.mjs) parses each path's d (M/L/H/V/C/S/Q/T/A/Z, absolute and relative: parsePathSubpaths), points
 *     lists, lengths and units (parseLength, PHYS) and transforms (parseTransform, multiplyMatrix, applyMatrix), and flattens
 *     a cubic (flattenCubic) and an arc (flattenArc, inside parsePathSubpaths).
 *   - Its importSvgGeometry is NOT used: it needs a DOM host to hand it element descriptors and it makes Sketch's sketch
 *     shapes (joints, beziers), not lines; and its page scale (computeImportScale) reads a viewBox with no physical width as
 *     1 mm per unit, where this reader takes px at 96 dpi (SVG's own rule). So the element walk (groups, inherited fill /
 *     stroke / transform, <style> class rules), the page-to-mm map and the colour reading are here, small.
 *
 * A drawing comes out in the plot file's frame (mm, Y down, origin the sheet's top-left), so everything after the reader --
 * the pen layers, the fit to the board, the placement box, the drape -- is the plot file's:
 *   { widthMm, heightMm, pens: [{ name, colour, widthMm, lines, regions?, fill? }] }
 *   lines    every outline, [[x, y], ...] mm (a closed subpath ends on its first point)
 *   regions  the FILLED shapes: [{ lines: [index into lines, ...], rule: 'evenodd' | 'nonzero' }], one per SVG shape -- its
 *            rings become solid parts and holes by that fill rule (core/plot/shared/clip.js regionsFromRings) when the fill runs
 *   fill     the pen's Fill toolpath: PLAIN_SVG.fill when the pen has a region (absent: outline only)
 */
import {
  parsePathSubpaths, parsePoints, parseLength, PHYS, flattenCubic, parseTransform, multiplyMatrix, applyMatrix, IDENTITY_MATRIX,
} from './svg-import/svg-import.js';
import { parsePlotSvg, PLOT_DRAPE } from './relief-drape.js';

/** The plain-SVG reader's declared choices (one table). */
export const PLAIN_SVG = Object.freeze({
  // the chord error allowed when a curve (C/S/Q/T, a circle, an ellipse) becomes straight pieces: the smaller of flattenTolMm and
  // flattenTolOfSheet x the sheet's diagonal -- the drawing is FITTED to the board after the import (core/plot/plot-place.js
  // fitRecordToBoard), so a small sheet (a 120 px Trace is 32 mm) is flattened finer: about 0.05 mm once fitted to a 250 mm board.
  // A path's `A` arcs keep Sketch's own density (flattenArc: 16 pieces per 90 degrees, 0.12 % of the radius).
  flattenTolMm: 0.05,
  flattenTolOfSheet: 2e-4,
  maxCurvePieces: 512,       // one curve never splits into more pieces than this
  pxMm: 25.4 / 96,           // a CSS px (and a unitless width / height) at 96 dpi
  fillRule: 'evenodd',       // a shape with no fill-rule written: nested rings alternate solid / hole (Trace's holes)
  penWidthMm: PLOT_DRAPE.penWidthMm, // every pen at Plot's default width (the file's stroke-width is a screen width, not a pen)
  fill: Object.freeze({ pattern: 'hatch' }), // a pen with a filled shape: hatched, its lines one pen width apart (plot-ink.js LINE_FILLS)
});

/** The file is a Pen Plotter plot file (read by parsePlotSvg exactly as before): it says so (data-format="sketch-studio-plot/1" or
 *  a data-pen-name pen group), or it draws only <polyline> / <line> -- every file that reader took before keeps that reader. */
export function isPlotFile(text) {
  const t = String(text || '');
  if (/\bdata-format\s*=\s*["']sketch-studio-plot\//.test(t) || /\bdata-pen-name\s*=/.test(t)) return true;
  return !/<(path|rect|circle|ellipse|polygon)\b/i.test(stripNonDrawn(t));
}

/** A picked file's text -> a drawing: a plot file by parsePlotSvg, any other SVG by parsePlainSvg. */
export function readPlotDrawing(text) {
  return isPlotFile(text) ? parsePlotSvg(text) : parsePlainSvg(text);
}

// ── the XML walk ─────────────────────────────────────────────────────────────────────────────────────────────────────
const stripNonDrawn = (t) => t.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
/** Elements whose children are never drawn where they stand. */
const NOT_DRAWN = new Set(['defs', 'clippath', 'mask', 'symbol', 'pattern', 'marker', 'lineargradient', 'radialgradient', 'filter',
  'style', 'script', 'title', 'desc', 'metadata', 'text', 'foreignobject']);
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line']);
const TAG = /<(\/?)([a-zA-Z][\w:.-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>/g;
const ATTR = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const attrsOf = (s) => { const a = {}; for (let m; (m = ATTR.exec(s));) a[m[1].toLowerCase()] = m[2] != null ? m[2] : m[3]; return a; };
const styleOf = (s) => {
  const out = {};
  for (const part of String(s || '').split(';')) { const k = part.indexOf(':'); if (k > 0) out[part.slice(0, k).trim().toLowerCase()] = part.slice(k + 1).trim(); }
  return out;
};
/** `.a { fill: red }` / `.a, .b { ... }` rules of the file's <style> blocks (Illustrator writes its colours so). */
function classRules(text) {
  const rules = new Map();
  for (const m of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const r of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const props = styleOf(r[2]);
      for (const sel of r[1].split(',')) { const c = /^\s*\.([\w-]+)\s*$/.exec(sel); if (c) rules.set(c[1], { ...(rules.get(c[1]) || {}), ...props }); }
    }
  }
  return rules;
}

// ── colours ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const NAMED = Object.freeze({
  black: '#000000', white: '#ffffff', red: '#ff0000', lime: '#00ff00', green: '#008000', blue: '#0000ff', yellow: '#ffff00',
  cyan: '#00ffff', aqua: '#00ffff', magenta: '#ff00ff', fuchsia: '#ff00ff', silver: '#c0c0c0', gray: '#808080', grey: '#808080',
  maroon: '#800000', olive: '#808000', purple: '#800080', teal: '#008080', navy: '#000080', orange: '#ffa500', pink: '#ffc0cb',
  brown: '#a52a2a', gold: '#ffd700', darkgreen: '#006400', darkblue: '#00008b', darkred: '#8b0000', lightgray: '#d3d3d3', lightgrey: '#d3d3d3',
});
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
/** A paint value -> '#rrggbb', 'none', or null (inherit / not given). currentColor reads `color`; a url() paint (a gradient) its
 *  fallback colour, else black; an unknown name black (the SVG default paint). */
export function paintOf(v, color = '#000000') {
  if (v == null) return null;
  const s = String(v).trim().toLowerCase();
  if (!s || s === 'inherit') return null;
  if (s === 'none' || s === 'transparent') return 'none';
  if (s === 'currentcolor') return paintOf(color) || '#000000';
  if (s.startsWith('url(')) { const rest = s.replace(/^url\([^)]*\)\s*/, ''); return rest ? paintOf(rest, color) : '#000000'; }
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    const h = m[1];
    if (h.length === 3 || h.length === 4) return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
    if (h.length === 6 || h.length === 8) return `#${h.slice(0, 6)}`;
    return '#000000';
  }
  m = /^rgba?\(\s*([^)]*)\)$/.exec(s);
  if (m) {
    const c = m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map((p) => (p.endsWith('%') ? parseFloat(p) * 2.55 : parseFloat(p)));
    return c.length === 3 && c.every(Number.isFinite) ? `#${c.map(hex2).join('')}` : '#000000';
  }
  return NAMED[s] || '#000000';
}
const opacityOf = (v) => { if (v == null || v === '') return 1; const n = parseFloat(v); return Number.isFinite(n) ? (String(v).trim().endsWith('%') ? n / 100 : n) : 1; };

// ── the page: user units -> mm ───────────────────────────────────────────────────────────────────────────────────────
/** A root <svg>'s width / height / viewBox -> { widthMm, heightMm, m }: m maps user units to sheet mm (Y down). A width in mm / cm /
 *  in / pt is converted (PHYS), px or unitless at 96 dpi; a viewBox is mapped onto that size (uniform, centred: SVG's default
 *  xMidYMid meet); a missing width / height is the viewBox's in px (or the other side's by the viewBox's ratio). */
export function sheetOf(a) {
  const vb = String(a.viewbox || '').trim().split(/[\s,]+/).map(Number);
  const box = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0 ? vb : null;
  const mm = (s) => { const L = parseLength(s); if (!L || !(L.value > 0) || L.unit === '%') return null; return L.unit === '' || L.unit === 'px' ? L.value * PLAIN_SVG.pxMm : PHYS[L.unit] != null ? L.value * PHYS[L.unit] : null; };
  let w = mm(a.width), h = mm(a.height);
  if (box) {
    if (w == null && h == null) { w = box[2] * PLAIN_SVG.pxMm; h = box[3] * PLAIN_SVG.pxMm; }
    else if (w == null) w = h * box[2] / box[3];
    else if (h == null) h = w * box[3] / box[2];
    const s = Math.min(w / box[2], h / box[3]);
    const tx = (w - box[2] * s) / 2 - box[0] * s, ty = (h - box[3] * s) / 2 - box[1] * s;
    return { widthMm: w, heightMm: h, m: [s, 0, 0, s, tx, ty] };
  }
  const s = PLAIN_SVG.pxMm; // no viewBox: user units are px
  return { widthMm: w || 0, heightMm: h || 0, m: [s, 0, 0, s, 0, 0] };
}

// ── curves to lines ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Pieces for a cubic (mm) within `tol`: Wang's bound, n = sqrt(3/4 * max |second difference| / tol). */
function cubicPieces(p0, p1, p2, p3, tol) {
  const d1 = Math.hypot(p0[0] - 2 * p1[0] + p2[0], p0[1] - 2 * p1[1] + p2[1]), d2 = Math.hypot(p1[0] - 2 * p2[0] + p3[0], p1[1] - 2 * p2[1] + p3[1]);
  return Math.max(1, Math.min(PLAIN_SVG.maxCurvePieces, Math.ceil(Math.sqrt((0.75 * Math.max(d1, d2)) / tol))));
}
/** One parsed subpath (parsePathSubpaths) -> a polyline in mm: its points through `m`, each bezier flattened within `tol`. */
function subpathLine(sp, m, tol) {
  const P = (p) => { const q = applyMatrix(m, p.x, p.y); return [q.x, q.y]; };
  const bez = new Map((sp.beziers || []).map((b) => [b.to, b]));
  const out = [P(sp.pts[0])];
  for (let k = 1; k < sp.pts.length; k++) {
    const b = bez.get(k);
    if (!b) { out.push(P(sp.pts[k])); continue; }
    const p0 = P(sp.pts[b.from]), c1 = P(b.c1), c2 = P(b.c2), p3 = P(sp.pts[k]);
    flattenCubic(p0[0], p0[1], c1[0], c1[1], c2[0], c2[1], p3[0], p3[1], (x, y) => out.push([x, y]), cubicPieces(p0, c1, c2, p3, tol));
  }
  return closeIf(out, sp.closed);
}
function closeIf(line, closed) {
  if (closed && line.length > 2) { const a = line[0], b = line[line.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-9) line.push([a[0], a[1]]); }
  return line;
}
/** An ellipse (user units, axis-aligned, then `m`) as a closed line within `tol` mm. */
function ellipseLine(cx, cy, rx, ry, m, tol) {
  const s = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1, r = Math.max(rx, ry) * Math.max(s, Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3]));
  const step = r > tol ? 2 * Math.acos(1 - tol / r) : Math.PI / 2;
  const n = Math.max(8, Math.min(PLAIN_SVG.maxCurvePieces, Math.ceil((2 * Math.PI) / step)));
  const out = [];
  for (let k = 0; k <= n; k++) { const t = (k % n) / n * 2 * Math.PI, q = applyMatrix(m, cx + rx * Math.cos(t), cy + ry * Math.sin(t)); out.push([q.x, q.y]); }
  return out;
}
const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

/** One shape element (its attributes, its full matrix to mm) -> { lines, closed } in mm, or null (nothing drawable). */
function shapeLines(tag, a, m, tol) {
  switch (tag) {
    case 'path': {
      const { subpaths } = parsePathSubpaths(a.d || '');
      return subpaths.filter((sp) => sp.pts && sp.pts.length >= 2).map((sp) => subpathLine(sp, m, tol));
    }
    case 'rect': {
      const x = num(a.x), y = num(a.y), w = num(a.width), h = num(a.height);
      if (!(w > 0) || !(h > 0)) return null;
      let rx = a.rx != null ? num(a.rx) : null, ry = a.ry != null ? num(a.ry) : null;
      if (rx == null) rx = ry; if (ry == null) ry = rx;
      rx = Math.min(Math.max(0, rx || 0), w / 2); ry = Math.min(Math.max(0, ry || 0), h / 2);
      if (rx > 0 && ry > 0) { // a rounded rect: the same four corner arcs as SVG's own rule, through the path reader
        const d = `M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}`
          + `H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`;
        return shapeLines('path', { d }, m, tol);
      }
      return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([u, v]) => { const q = applyMatrix(m, u, v); return [q.x, q.y]; })];
    }
    case 'circle': { const r = num(a.r); return r > 0 ? [ellipseLine(num(a.cx), num(a.cy), r, r, m, tol)] : null; }
    case 'ellipse': {
      let rx = a.rx != null ? num(a.rx) : null, ry = a.ry != null ? num(a.ry) : null;
      if (rx == null) rx = ry; if (ry == null) ry = rx;
      return rx > 0 && ry > 0 ? [ellipseLine(num(a.cx), num(a.cy), rx, ry, m, tol)] : null;
    }
    case 'polygon': case 'polyline': {
      const pts = parsePoints(a.points);
      if (!pts || pts.length < 2) return null;
      return [closeIf(pts.map((p) => { const q = applyMatrix(m, p.x, p.y); return [q.x, q.y]; }), tag === 'polygon')];
    }
    case 'line': {
      const p = applyMatrix(m, num(a.x1), num(a.y1)), q = applyMatrix(m, num(a.x2), num(a.y2));
      return [[[p.x, p.y], [q.x, q.y]]];
    }
    default: return null;
  }
}

/**
 * An ordinary SVG's text -> a drawing (see the header): one pen per colour (a shape's fill colour when it is filled, else its
 * stroke), in the order the colours first appear; a pen's name is its colour's hex. A filled shape's subpaths are its outlines
 * AND one region; a stroke-only shape (fill none) gives outlines only; a shape with neither paint, or drawn at opacity 0, nothing.
 * Elements inside <defs>, <clipPath>, <mask>, <symbol>, ... and display="none" / visibility="hidden" ones are not drawn; <use>,
 * <text> and <image> are not read. Throws when the text is not an SVG.
 */
export function parsePlainSvg(text) {
  const src = stripNonDrawn(String(text || ''));
  const root = /<svg\b[^>]*>/i.exec(src);
  if (!root) throw new Error('parsePlainSvg: not an SVG');
  const sheet = sheetOf(attrsOf(root[0].slice(4)));
  const diag = Math.hypot(sheet.widthMm, sheet.heightMm);
  const tol = diag > 0 ? Math.min(PLAIN_SVG.flattenTolMm, PLAIN_SVG.flattenTolOfSheet * diag) : PLAIN_SVG.flattenTolMm;
  const classes = classRules(String(text || '').replace(/<!--[\s\S]*?-->/g, '')); // a <style> often wraps its rules in CDATA: read before it is dropped
  const pens = [];
  const penOf = (colour) => {
    let p = pens.find((q) => q.colour === colour);
    if (!p) { p = { name: colour, colour, widthMm: PLAIN_SVG.penWidthMm, lines: [], regions: [] }; pens.push(p); }
    return p;
  };
  // the inherited state: matrix (user -> mm), paints, rule, opacities, color, hidden (inside a not-drawn element)
  const top = { m: sheet.m, fill: '#000000', stroke: 'none', rule: null, fillOp: 1, strokeOp: 1, op: 1, color: '#000000', hidden: 0, visible: true };
  const stack = [];
  let cur = top, seenRoot = false;
  TAG.lastIndex = 0;
  for (let t; (t = TAG.exec(src));) {
    const [, close, rawTag, rawAttrs, selfClose] = t;
    const tag = rawTag.toLowerCase().replace(/^svg:/, '');
    if (close) { if (stack.length) cur = stack.pop(); continue; }
    const isRoot = tag === 'svg' && !seenRoot; // the root's paints inherit; its own place is the sheet map (a nested <svg> is a group)
    if (isRoot) seenRoot = true;
    const a = attrsOf(rawAttrs);
    // presentation attributes, then class rules, then the style attribute (CSS order)
    const props = { ...a, ...(a.class ? String(a.class).split(/\s+/).reduce((o, c) => ({ ...o, ...(classes.get(c) || {}) }), {}) : {}), ...styleOf(a.style) };
    const color = paintOf(props.color) && paintOf(props.color) !== 'none' ? paintOf(props.color) : cur.color;
    const next = {
      m: a.transform && !isRoot ? multiplyMatrix(cur.m, parseTransform(a.transform)) : cur.m,
      fill: paintOf(props.fill, color) ?? cur.fill,
      stroke: paintOf(props.stroke, color) ?? cur.stroke,
      rule: props['fill-rule'] === 'nonzero' || props['fill-rule'] === 'evenodd' ? props['fill-rule'] : cur.rule,
      fillOp: props['fill-opacity'] != null ? opacityOf(props['fill-opacity']) : cur.fillOp,
      strokeOp: props['stroke-opacity'] != null ? opacityOf(props['stroke-opacity']) : cur.strokeOp,
      op: cur.op * opacityOf(props.opacity),
      color,
      hidden: cur.hidden + (NOT_DRAWN.has(tag) || props.display === 'none' ? 1 : 0),
      visible: props.visibility === 'hidden' || props.visibility === 'collapse' ? false : props.visibility === 'visible' ? true : cur.visible,
    };
    if (SHAPES.has(tag) && !next.hidden && next.visible) {
      const filled = tag !== 'line' && next.fill !== 'none' && next.fillOp * next.op > 0;
      const stroked = next.stroke !== 'none' && next.strokeOp * next.op > 0;
      const lines = (filled || stroked) ? shapeLines(tag, a, next.m, tol) : null;
      if (lines && lines.length) {
        const pen = penOf(filled ? next.fill : next.stroke);
        const first = pen.lines.length;
        for (const l of lines) pen.lines.push(l);
        if (filled) pen.regions.push({ lines: lines.map((_, k) => first + k), rule: next.rule || PLAIN_SVG.fillRule });
      }
    }
    if (!selfClose) { stack.push(cur); cur = next; }
  }
  return {
    widthMm: sheet.widthMm, heightMm: sheet.heightMm, plain: true, // an ordinary SVG: its shapes become Plot layers (core/plot/plot-place.js)
    pens: pens.map((p) => (p.regions.length ? { ...p, fill: { ...PLAIN_SVG.fill } } : (({ regions, ...rest }) => rest)(p))),
  };
}
