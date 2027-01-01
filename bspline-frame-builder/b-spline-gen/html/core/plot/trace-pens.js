/**
 * core/plot/trace-pens.js -- a PICTURE into pen shapes (Fred 2026-12-31: "plot should have the option to upload a vector or a
 * raster, and then we could have a tracing widget"). Pure: no DOM; pixels in ({ data, width, height }, RGBA), an SVG string out,
 * which goes on through the ordinary-SVG import (core/plot/plain-svg.js readPlotDrawing: one pen per colour, outline + fill, holes
 * empty, fitted to the board).
 *
 * The tracing LIBRARY sits behind one function, core/plot/tracer.js traceShapes (picture + palette in, coloured shapes out; the
 * library is named there only, so it can be swapped). Everything else is b-spline's own, here: four things a pen needs that the
 * library's own colour mode does not give (measured 2026-12-31 on five pictures, .evidence/plot-trace/eval: imagetracerjs's
 * colour picking asked for 4 colours gave 2 and lost a drawing's whole face, and changed run to run; its only speck rule,
 * pathomit, goes by outline length and took all text under 72 px with it):
 *   1. pickPalette    the N pen colours are picked HERE, repeatably (no Math.random), and handed to the tracer as its fixed
 *                     palette: N asked gives N, a small accent keeps its pen;
 *   2. dropSpecks     small shapes and holes leave by their real AREA;
 *   3. paperColour    the colour along the picture's edge is the paper: named, so the widget skips it;
 *   4. workScale      a small picture is traced at twice its size (thin strokes hold, finer facets), a big one at TRACE_WORK.maxPx.
 * Black & white thresholds the picture first (toBlackWhite), then runs the same path with the palette [black, white]. The SVG
 * is written here too (shapesSvg).
 * LINE DRAWING (Fred 2027-01-01: centre lines) thresholds the same way, then asks traceLines for ONE open line down the middle of
 * each stroke: a single layer of strokes, no fill, nothing closed that was not a loop (linesSvg). Its short bits leave by length.
 */
import { traceShapes, traceLines, loadLineTracer } from './tracer.js';

// ── small helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────
const byte = (n) => Math.max(0, Math.min(255, Math.round(n)));
/** { r, g, b } -> '#rrggbb'. */
export const rgbHex = (c) => `#${[c.r, c.g, c.b].map((n) => byte(n).toString(16).padStart(2, '0')).join('')}`;
/** '#rrggbb' -> { r, g, b }, or null. */
export function hexToRgb(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''));
  return m ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) } : null;
}
/** A colour as an SVG or a caller writes it ('#rgb', '#rrggbb', 'rgb(r, g, b)') -> '#rrggbb' (lower case), or null. */
export function colourHex(value) {
  const v = String(value || '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(v);
  return m ? rgbHex({ r: +m[1], g: +m[2], b: +m[3] }) : null;
}
const cross = (ax, ay, bx, by) => ax * by - bx * ay;
/** The area (px2) a traced ring encloses (core/plot/tracer.js: lines and quadratic curves; Green's theorem, exact for both). */
export function ringArea(ring) {
  let twice = 0;
  for (const s of ring || []) {
    if (s.type === 'Q') twice += (2 / 3) * (cross(s.x1, s.y1, s.x2, s.y2) + cross(s.x2, s.y2, s.x3, s.y3)) + (1 / 3) * cross(s.x1, s.y1, s.x3, s.y3);
    else twice += cross(s.x1, s.y1, s.x2, s.y2);
  }
  return Math.abs(twice) / 2;
}
/** A traced shape's area (px2): its outline less its holes. */
export const shapeArea = (shape) => Math.max(0, ringArea(shape.outline) - shape.holes.reduce((s, h) => s + ringArea(h), 0));
/** Black & white, in place: a pixel darker than `threshold` (its luma, 0..255) becomes black, the rest white. */
export function toBlackWhite(im, threshold) {
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < threshold ? 0 : 255;
    d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
  }
  return im;
}
const num = (n) => String(Math.round(n * 10) / 10);
const ringD = (ring) => `M ${num(ring[0].x1)} ${num(ring[0].y1)} ${ring.map((s) => (s.type === 'Q' ? `Q ${num(s.x2)} ${num(s.y2)} ${num(s.x3)} ${num(s.y3)}` : `L ${num(s.x2)} ${num(s.y2)}`)).join(' ')} Z`;
/** Traced shapes as an SVG (a viewBox in traced pixels): one <path fill="rgb()"> per shape, its holes as further subpaths
 *  (even-odd, so a hole is empty whichever way the library wound it). `colours`: the palette the shapes' `colour` indexes. */
export function shapesSvg({ width, height, shapes }, colours) {
  const paths = shapes.map((s) => { const c = colours[s.colour]; return `<path fill="rgb(${c.r},${c.g},${c.b})" fill-rule="evenodd" d="${[s.outline, ...s.holes].map(ringD).join(' ')}" />`; });
  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" version="1.1" xmlns="http://www.w3.org/2000/svg">${paths.join('')}</svg>`;
}
/** The colours traced shapes draw: [{ hex, area (px2, holes taken out), pathCount, share (0..100) }], the largest first. A
 *  colour with no shape is not listed. */
export function tracedPalette(shapes, colours) {
  const by = new Map();
  for (const s of shapes) {
    const row = by.get(s.colour) || { hex: rgbHex(colours[s.colour]), area: 0, pathCount: 0 };
    row.area += shapeArea(s); row.pathCount++;
    by.set(s.colour, row);
  }
  const rows = [...by.values()], total = rows.reduce((s, r) => s + r.area, 0);
  return rows.map((r) => ({ ...r, share: total > 0 ? (100 * r.area) / total : 100 / rows.length })).sort((a, b) => b.share - a.share || a.hex.localeCompare(b.hex));
}

/** The size a picture is traced at: at most maxPx on its long side; a picture of smallPx or less at smallScale times its size. */
export const TRACE_WORK = Object.freeze({ maxPx: 1024, smallPx: 512, smallScale: 2 });
/** The factor a w x h picture is drawn at before tracing (TRACE_WORK). */
export function workScale(w, h) {
  const long = Math.max(w, h);
  if (!(long > 0)) return 1;
  return long > TRACE_WORK.maxPx ? TRACE_WORK.maxPx / long : long <= TRACE_WORK.smallPx ? TRACE_WORK.smallScale : 1;
}

/**
 * The widget's controls, in order (main/plot-trace-widget.js renders them from this table; labels: core/frame-labels.js by
 * `label`). kind 'choice': options [value, label key]; kind 'slider': min / max / step. `when(params)`: the row shows.
 */
export const TRACE_CONTROLS = Object.freeze([
  Object.freeze({ key: 'mode', kind: 'choice', label: 'plotTraceMode', options: Object.freeze([Object.freeze(['colour', 'plotTraceColour']), Object.freeze(['bw', 'plotTraceBw']), Object.freeze(['line', 'plotTraceLine'])]), def: 'colour' }),
  Object.freeze({ key: 'pens', kind: 'slider', label: 'plotTracePens', min: 2, max: 12, step: 1, def: 4, when: (p) => p.mode === 'colour' }),
  Object.freeze({ key: 'threshold', kind: 'slider', label: 'plotTraceThreshold', min: 1, max: 254, step: 1, def: 128, when: (p) => p.mode !== 'colour' }),
  Object.freeze({ key: 'specks', kind: 'slider', label: 'plotTraceSpecks', min: 0, max: 10, step: 1, def: 3, when: (p) => p.mode !== 'line' }),
  Object.freeze({ key: 'bits', kind: 'slider', label: 'plotTraceBits', min: 0, max: 10, step: 1, def: 3, when: (p) => p.mode === 'line' }),
  Object.freeze({ key: 'smooth', kind: 'slider', label: 'plotTraceSmooth', min: 0, max: 10, step: 1, def: 1 }),
  Object.freeze({ key: 'soften', kind: 'slider', label: 'plotTraceSoften', min: 0, max: 5, step: 1, def: 0, when: (p) => p.mode === 'colour' }),
]);
/** The controls' defaults: { mode, pens, threshold, specks, bits, smooth, soften }. */
export const TRACE_DEFAULTS = Object.freeze(Object.fromEntries(TRACE_CONTROLS.map((c) => [c.key, c.def])));
/** `value` as control `key` keeps it: a choice's own option, a slider's number inside its range on its step (else its default). */
export function traceParam(key, value) {
  const c = TRACE_CONTROLS.find((x) => x.key === key);
  if (!c) return undefined;
  if (c.kind === 'choice') return c.options.some(([v]) => v === value) ? value : c.def;
  const n = Number(value);
  if (!Number.isFinite(n)) return c.def;
  return Math.min(c.max, Math.max(c.min, Math.round(n / c.step) * c.step));
}

const PALETTE = Object.freeze({ samples: 60000, rounds: 8 }); // about this many pixels sampled; Lloyd rounds
const BLACK_WHITE = Object.freeze([Object.freeze({ r: 0, g: 0, b: 0, a: 255 }), Object.freeze({ r: 255, g: 255, b: 255, a: 255 })]);
const dist2 = (p, c) => (p.r - c.r) ** 2 + (p.g - c.g) ** 2 + (p.b - c.b) ** 2;

/**
 * The `n` pen colours of a picture: [{ r, g, b, a: 255 }], repeatable. A 5-bit-per-channel histogram of a pixel grid; the first
 * seed is the fullest bucket, each next one the bucket farthest from the seeds so far weighted by the root of its share (a small
 * accent far from everything gets a pen; sensor noise does not); then PALETTE.rounds Lloyd rounds. Fewer than n when the picture
 * has fewer colours.
 */
export function pickPalette(im, n) {
  const d = im.data, hist = new Map(), step = Math.max(1, Math.floor(Math.sqrt((im.width * im.height) / PALETTE.samples)));
  for (let y = 0; y < im.height; y += step) {
    for (let x = 0; x < im.width; x += step) {
      const o = (y * im.width + x) * 4, k = ((d[o] >> 3) << 10) | ((d[o + 1] >> 3) << 5) | (d[o + 2] >> 3);
      let b = hist.get(k);
      if (!b) hist.set(k, b = [0, 0, 0, 0]);
      b[0] += d[o]; b[1] += d[o + 1]; b[2] += d[o + 2]; b[3]++;
    }
  }
  const pts = [...hist.values()].map((b) => ({ r: b[0] / b[3], g: b[1] / b[3], b: b[2] / b[3], n: b[3] }));
  if (!pts.length) return [];
  const total = pts.reduce((s, p) => s + p.n, 0);
  const first = pts.reduce((a, p) => (p.n > a.n ? p : a));
  const cs = [{ r: first.r, g: first.g, b: first.b }];
  while (cs.length < n) {
    let best = null, score = 0;
    for (const p of pts) {
      let m = Infinity;
      for (const c of cs) m = Math.min(m, dist2(p, c));
      const s = m * Math.sqrt(p.n / total);
      if (s > score) { score = s; best = p; }
    }
    if (!best) break;
    cs.push({ r: best.r, g: best.g, b: best.b });
  }
  for (let it = 0; it < PALETTE.rounds; it++) {
    const acc = cs.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < cs.length; i++) { const x = dist2(p, cs[i]); if (x < bd) { bd = x; bi = i; } }
      const a = acc[bi];
      a[0] += p.r * p.n; a[1] += p.g * p.n; a[2] += p.b * p.n; a[3] += p.n;
    }
    acc.forEach((a, i) => { if (a[3]) cs[i] = { r: a[0] / a[3], g: a[1] / a[3], b: a[2] / a[3] }; });
  }
  return cs.map((c) => ({ r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b), a: 255 }));
}

const PAPER = Object.freeze({ band: 0.03, minBandPx: 2, share: 0.5 }); // the edge band (of the short side); the share of it a colour needs
/**
 * The PAPER colour: the palette colour (`palette`: [{ hex }]) most of the picture's edge BAND is nearest to (a band, not the
 * outermost line: a scan's 1 px frame line is not the paper), when it holds over PAPER.share of the band; else null.
 */
export function paperColour(im, palette) {
  const cols = (palette || []).map((e) => ({ hex: e.hex, c: hexToRgb(e.hex) })).filter((e) => e.c);
  if (!cols.length) return null;
  const { width: w, height: h, data: d } = im;
  const band = Math.max(PAPER.minBandPx, Math.round(Math.min(w, h) * PAPER.band)), st = Math.max(1, Math.floor(band / 4));
  const votes = new Map();
  let n = 0;
  for (let y = 0; y < h; y += st) {
    const inner = y >= band && y < h - band;
    for (let x = 0; x < w; x += st) {
      if (inner && x >= band && x < w - band) { x = Math.max(x, w - band - st); continue; }
      const o = (y * w + x) * 4, p = { r: d[o], g: d[o + 1], b: d[o + 2] };
      let best = null, bd = Infinity;
      for (const e of cols) { const x2 = dist2(p, e.c); if (x2 < bd) { bd = x2; best = e.hex; } }
      votes.set(best, (votes.get(best) || 0) + 1);
      n++;
    }
  }
  const top = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] / n > PAPER.share ? top[0] : null;
}

/**
 * Traced `shapes` (core/plot/tracer.js) less the specks: a shape whose outline holds under `minArea` px2 leaves with its holes,
 * a hole under it is filled. A new list; the shapes kept are new objects.
 */
export function dropSpecks(shapes, minArea) {
  if (!(minArea > 0)) return shapes;
  return shapes.filter((s) => ringArea(s.outline) >= minArea).map((s) => ({ ...s, holes: s.holes.filter((h) => ringArea(h) >= minArea) }));
}
/** The area (traced px2) under which the "Drop small specks" value `v` drops a shape: (2v)^2 picture pixels, at the work scale. */
export const speckArea = (v, scale = 1) => ((2 * v) ** 2) * (scale > 1 ? scale * scale : 1);

/** "Smooth the edges" v as the tracer's fit tolerance (px): 1 (tight) at 0, then 1 + v^2 / 2. */
export const fitTolerance = (v) => 1 + v * v * 0.5;

/**
 * Trace picture `im` ({ data, width, height }, RGBA at its WORK size; its pixels may be changed: Black & white thresholds in
 * place) with `params` (TRACE_DEFAULTS' keys; missing = the default) -> { svg, palette, paper }:
 *   svg      every colour's shapes (shapesSvg: <path fill="rgb()">, holes as subpaths), a viewBox in traced pixels;
 *   palette  [{ hex, share (0..100), area, pathCount }], the largest first;
 *   paper    the palette hex that is the paper (paperColour), or null.
 * `scale`: the factor the picture was drawn at (workScale), for the speck size. Repeatable: the same pixels, the same result.
 */
export function tracePens(im, params = {}, { scale = 1 } = {}) {
  const p = Object.fromEntries(TRACE_CONTROLS.map((c) => [c.key, traceParam(c.key, params[c.key] === undefined ? c.def : params[c.key])]));
  const edge = { width: im.width, height: im.height, data: Uint8ClampedArray.from(im.data) }; // the picture before any pre-pass
  if (p.mode === 'line') return traceLinePen(im, p, scale);
  const bw = p.mode === 'bw';
  if (bw) toBlackWhite(im, p.threshold);
  const colours = bw ? BLACK_WHITE : pickPalette(im, p.pens);
  const traced = traceShapes(im, { palette: colours, tolerance: fitTolerance(p.smooth), soften: bw ? 0 : p.soften });
  const shapes = dropSpecks(traced.shapes, speckArea(p.specks, scale));
  const palette = tracedPalette(shapes, colours);
  return { svg: shapesSvg({ ...traced, shapes }, colours), palette, paper: paperColour(edge, palette) };
}

// ── line drawing ──────────────────────────────────────────────────────────────────────────────────────────────────────
const BEZ = 8; // chords a curve's length is measured by
/** The length (px) of a traced line (core/plot/tracer.js traceLines). */
export function lineLength(line) {
  let [x, y] = line.start, len = 0;
  for (const s of line.segs) {
    if (s.type === 'C') {
      let ax = x, ay = y;
      for (let k = 1; k <= BEZ; k++) {
        const t = k / BEZ, u = 1 - t, bx = u * u * u * x + 3 * u * u * t * s.x1 + 3 * u * t * t * s.x2 + t * t * t * s.x;
        const by = u * u * u * y + 3 * u * u * t * s.y1 + 3 * u * t * t * s.y2 + t * t * t * s.y;
        len += Math.hypot(bx - ax, by - ay); ax = bx; ay = by;
      }
    } else len += Math.hypot(s.x - x, s.y - y);
    x = s.x; y = s.y;
  }
  return len;
}
/** The length (traced px) under which the "Drop short bits" value `v` drops a line: 4v picture pixels, at the work scale. */
export const bitLength = (v, scale = 1) => 4 * v * (scale > 1 ? scale : 1);
/** Traced `lines` less those shorter than `minLength` px (a new list). */
export const dropShortLines = (lines, minLength) => (minLength > 0 ? lines.filter((l) => lineLength(l) >= minLength) : lines);
/** Traced lines as an SVG (a viewBox in traced pixels): one <path fill="none" stroke="rgb()"> per line, open unless the line is a
 *  loop. `ink`: { r, g, b }. */
export function linesSvg({ width, height, lines }, ink) {
  const d = (l) => `M ${num(l.start[0])} ${num(l.start[1])} ${l.segs.map((s) => (s.type === 'C'
    ? `C ${num(s.x1)} ${num(s.y1)} ${num(s.x2)} ${num(s.y2)} ${num(s.x)} ${num(s.y)}` : `L ${num(s.x)} ${num(s.y)}`)).join(' ')}${l.closed ? ' Z' : ''}`;
  const paths = lines.map((l) => `<path fill="none" stroke="rgb(${ink.r},${ink.g},${ink.b})" stroke-width="1" d="${d(l)}" />`);
  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" version="1.1" xmlns="http://www.w3.org/2000/svg">${paths.join('')}</svg>`;
}
/** What tracePens needs loaded for `params` (a promise): the line tracer for a Line drawing, nothing else. Await it first. */
export const traceReady = (params) => (params && params.mode === 'line' ? loadLineTracer() : Promise.resolve());

/** The Line drawing path of tracePens: `im` thresholded (in place), its ink the side that is NOT the paper (light lines on a
 *  dark ground are flipped), its centre lines less the short bits -> { svg, palette: [the one ink], paper }. */
function traceLinePen(im, p, scale) {
  toBlackWhite(im, p.threshold);
  const BW = [{ hex: '#000000' }, { hex: '#ffffff' }];
  const paper = paperColour(im, BW) || '#ffffff', dark = paper === '#ffffff'; // dark ink on light paper
  if (!dark) for (let i = 0, d = im.data; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; }
  const traced = traceLines(im, { simplify: p.smooth * 0.5 });
  const lines = dropShortLines(traced.lines, bitLength(p.bits, scale));
  const ink = dark ? BLACK_WHITE[0] : BLACK_WHITE[1];
  return { svg: linesSvg({ ...traced, lines }, ink), palette: lines.length ? [{ hex: rgbHex(ink), share: 100, area: 0, pathCount: lines.length }] : [], paper };
}

/** Traced `svg` less the colours in `skip` (hex strings / a Set): every <path> filled (or, with no fill, stroked) with one of them
 *  is removed. */
export function keptSvg(svg, skip) {
  const off = new Set([...(skip || [])].map((h) => colourHex(h)).filter(Boolean));
  if (!off.size) return String(svg || '');
  return String(svg || '').replace(/<path\b[^>]*\/>/g, (tag) => {
    const f = /\bfill="([^"]*)"/.exec(tag), st = /\bstroke="([^"]*)"/.exec(tag), hex = (f && colourHex(f[1])) || (st && colourHex(st[1]));
    return hex && off.has(hex) ? '' : tag;
  });
}
