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
 * Made for the LINE WIDTH that draws it (core/plot/trace-tip.js) and with the colours the user MERGED as one (trace-merge.js),
 * the lightest colour first so a dark edge is drawn last (Fred 2027-01-02).
 * LINE DRAWING (Fred 2027-01-01: centre lines) thresholds the same way, then asks traceLines for ONE open line down the middle of
 * each stroke: a single layer of strokes, no fill, nothing closed that was not a loop (linesSvg). Its short bits leave by length.
 */
import { traceShapes, traceLines, loadLineTracer, softened } from './tracer.js';
import { dropThin, dropSmall, onlyFine, pullIn, coarse, TIP } from './trace-tip.js';
import { matchMerges, matchDrops, cleanDrops } from './trace-merge.js';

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
  Object.freeze({ key: 'mode', kind: 'choice', label: 'plotTraceMode', options: Object.freeze([Object.freeze(['colour', 'plotTraceColour', 'trace-colour']), Object.freeze(['bw', 'plotTraceBw', 'trace-bw']), Object.freeze(['line', 'plotTraceLine', 'trace-line'])]), def: 'colour' }),
  Object.freeze({ key: 'tip', kind: 'slider', icon: 'trace-tip', label: 'plotTraceTip', min: 0.1, max: 5, step: 0.1, def: 2, when: (p) => !(p.mode === 'colour' && p.from === 'mine') }), // Fred's tips: 2 mm (2027-01-02)
  Object.freeze({ key: 'from', kind: 'choice', label: 'plotTraceFrom', options: Object.freeze([Object.freeze(['found', 'plotTraceFound', 'trace-found']), Object.freeze(['mine', 'plotTraceMine', 'trace-mine'])]), def: 'found', when: (p) => p.mode === 'colour' }),
  Object.freeze({ key: 'pens', kind: 'slider', icon: 'trace-layers', label: 'plotTracePens', min: 2, max: 12, step: 1, def: 4, when: (p) => p.mode === 'colour' }),
  Object.freeze({ key: 'bright', kind: 'slider', icon: 'trace-bright', label: 'plotTraceBright', min: -100, max: 100, step: 5, def: 0 }),
  Object.freeze({ key: 'contrast', kind: 'slider', icon: 'trace-contrast', label: 'plotTraceContrast', min: -100, max: 100, step: 5, def: 0 }),
  Object.freeze({ key: 'threshold', kind: 'slider', icon: 'trace-threshold', label: 'plotTraceThreshold', min: 1, max: 254, step: 1, def: 128, when: (p) => p.mode !== 'colour' }),
  Object.freeze({ key: 'specks', kind: 'slider', icon: 'trace-specks', label: 'plotTraceSpecks', min: 0, max: 10, step: 1, def: 3, when: (p) => p.mode !== 'line' }),
  Object.freeze({ key: 'bits', kind: 'slider', icon: 'trace-specks', label: 'plotTraceBits', min: 0, max: 10, step: 1, def: 3, when: (p) => p.mode === 'line' }),
  Object.freeze({ key: 'smooth', kind: 'slider', icon: 'trace-smooth', label: 'plotTraceSmooth', min: 0, max: 10, step: 1, def: 1 }),
  Object.freeze({ key: 'soften', kind: 'slider', icon: 'trace-soften', label: 'plotTraceSoften', min: 0, max: 5, step: 1, def: 0, when: (p) => p.mode === 'colour' }),
]);
/** The controls' defaults: { mode, tip, from, pens, bright, contrast, threshold, specks, bits, smooth, soften }. */
export const TRACE_DEFAULTS = Object.freeze(Object.fromEntries(TRACE_CONTROLS.map((c) => [c.key, c.def])));
/** `value` as control `key` keeps it: a choice's own option, a slider's number inside its range on its step (else its default). */
export function traceParam(key, value) {
  const c = TRACE_CONTROLS.find((x) => x.key === key);
  if (!c) return undefined;
  if (c.kind === 'choice') return c.options.some(([v]) => v === value) ? value : c.def;
  const n = Number(value);
  if (!Number.isFinite(n)) return c.def;
  return Math.min(c.max, Math.max(c.min, +(Math.round(n / c.step) * c.step).toFixed(3)));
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

const lin = (v) => (v <= 10.31 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
/** A colour in CIELAB ({ r: L, g: a, b: b }, so dist2 compares two as the eye does). */
export function labOf(c) {
  const [r, g, b] = [lin(c.r), lin(c.g), lin(c.b)], f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return { r: 116 * y - 16, g: 500 * (x - y), b: 200 * (y - z) };
}
/**
 * Any value as a list of the user's PENS: [{ hex, mm }], each with its own fixed line width (Fred 2027-01-02: "a pen can only use a
 * single width, I can have multiple widths in a set"). A colour alone gets the usual width. A pen is known by its colour, so a second
 * one of the same colour (a fine black beside the wide one) is a shade off, too little to see; the same pen twice counts once.
 */
export function penList(v) {
  const out = [], tip = TRACE_CONTROLS.find((c) => c.key === 'tip');
  for (const q of Array.isArray(v) ? v : []) {
    const c = hexToRgb(typeof q === 'string' ? q : q && q.hex), mm = q && q.mm > 0 ? traceParam('tip', q.mm) : tip.def;
    if (!c) continue;
    const near = (a) => { const b = hexToRgb(a.hex); return b.r === c.r && b.g === c.g && Math.abs(b.b - c.b) <= 3; };
    if (out.some((a) => near(a) && a.mm === mm)) continue;
    for (const step = c.b > 127 ? -1 : 1; out.some((a) => a.hex === rgbHex(c));) c.b += step;
    out.push({ hex: rgbHex(c), mm });
  }
  return out;
}
/** Pens this much thinner than the widest (or more) draw only the details the wide ones have no room for. */
const FINE = 0.5;
/** The pens that draw picture `im`, `n` at most: { wide, fine } ({ r, g, b, a, mm }). The fine ones get up to a third of the layers. */
function choosePens(im, own, n) {
  const pens = penList(own).sort((a, b) => b.mm - a.mm), max = pens[0].mm, mm = new Map(pens.map((q) => [q.hex, q.mm]));
  const side = (fine) => pens.filter((q) => (q.mm <= max * FINE) === fine).map((q) => q.hex), dress = (cs) => cs.map((c) => ({ ...c, mm: mm.get(rgbHex(c)) }));
  const fines = side(true), m = Math.min(fines.length, Math.max(1, Math.floor(n / 3)));
  const wide = dress(bestPens(im, side(false), Math.max(1, n - m)));
  return { wide, fine: dress(bestPens(im, fines, m)) };
}
/** The pens of `own` (hex colours) that draw picture `im` best, at most `n`: one at a time, each the one that brings the whole
 *  picture closest to its own colours as the eye sees them; a pen that brings nothing is not used. [{ r, g, b, a }]. */
export function bestPens(im, own, n) {
  const d = im.data, hist = new Map(), step = Math.max(1, Math.floor(Math.sqrt((im.width * im.height) / PALETTE.samples)));
  for (let y = 0; y < im.height; y += step) for (let x = 0; x < im.width; x += step) {
    const o = (y * im.width + x) * 4, k = ((d[o] >> 3) << 10) | ((d[o + 1] >> 3) << 5) | (d[o + 2] >> 3);
    hist.set(k, (hist.get(k) || 0) + 1);
  }
  const pts = [...hist].map(([k, m]) => ({ c: labOf({ r: ((k >> 10) & 31) * 8 + 4, g: ((k >> 5) & 31) * 8 + 4, b: (k & 31) * 8 + 4 }), m, far: Infinity }));
  const left = own.map(hexToRgb).filter(Boolean).map((c) => ({ c: { ...c, a: 255 }, lab: labOf(c) })), out = [];
  let now = Infinity;
  while (left.length && out.length < n) {
    const cost = left.map((p) => pts.reduce((s, q) => s + q.m * Math.min(q.far, dist2(q.c, p.lab)), 0)), i = cost.indexOf(Math.min(...cost));
    if (!(cost[i] < now)) break;
    now = cost[i];
    const [p] = left.splice(i, 1);
    for (const q of pts) q.far = Math.min(q.far, dist2(q.c, p.lab));
    out.push(p.c);
  }
  return out;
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

/** Picture `im` with "Brightness" and "Contrast" (-100..100, 0 = as it is): a new picture. Brightness bends the middle tones (black
 *  and white stay), contrast spreads them from mid grey. */
export function toned(im, bright, contrast) {
  if (!bright && !contrast) return im;
  const lut = new Uint8ClampedArray(256), g = 2 ** (-bright / 70), k = contrast >= 0 ? 1 + contrast / 50 : 1 + contrast / 100;
  for (let v = 0; v < 256; v++) lut[v] = ((v / 255) ** g - 0.5) * k * 255 + 127.5;
  const data = Uint8ClampedArray.from(im.data);
  for (let i = 0; i < data.length; i += 4) { data[i] = lut[data[i]]; data[i + 1] = lut[data[i + 1]]; data[i + 2] = lut[data[i + 2]]; }
  return { width: im.width, height: im.height, data };
}
/** Each pixel's nearest colour: an index into `colours` (compared through `as`: as they are, or as the eye sees them, labOf). */
function labelled(im, colours, as = (c) => c) {
  const d = im.data, out = new Uint8Array(im.width * im.height), seen = new Map(), cs = colours.map(as);
  for (let i = 0, o = 0; i < out.length; i++, o += 4) {
    const key = (d[o] << 16) | (d[o + 1] << 8) | d[o + 2];
    let l = seen.get(key);
    if (l === undefined) {
      const p = as({ r: d[o], g: d[o + 1], b: d[o + 2] });
      let bd = Infinity;
      cs.forEach((c, k) => { const x = dist2(p, c); if (x < bd) { bd = x; l = k; } });
      seen.set(key, l);
    }
    out[i] = l;
  }
  return out;
}
/** Each pixel's colour of `fine` (indices into `colours`) when it is closer to the picture than the colour `labels` gives it there, else `none`. */
function closer(im, labels, colours, fine, none) {
  const d = im.data, labs = colours.map(labOf), seen = new Map(), out = new Uint8Array(labels.length);
  for (let i = 0, o = 0; i < out.length; i++, o += 4) {
    const key = ((d[o] << 16) | (d[o + 1] << 8) | d[o + 2]) * 16 + labels[i];
    let l = seen.get(key);
    if (l === undefined) {
      const q = labOf({ r: d[o], g: d[o + 1], b: d[o + 2] });
      let bd = dist2(q, labs[labels[i]]) - 1e-3 - TWIN; l = none; // (a pen of the same colour, a shade off, is no closer)
      for (const k of fine) { const x = dist2(q, labs[k]); if (x < bd) { bd = x; l = k; } }
      seen.set(key, l);
    }
    out[i] = l;
  }
  return out;
}
const TWIN = 9; // squared Lab distance: under about 3, nobody sees the difference
/** A label grid as a picture in `n` flat colours the tracer cannot confuse, and that palette. */
const flatColour = (i) => ({ r: (i % 4) * 85, g: ((i >> 2) % 4) * 85, b: 0 });
function flatPicture(labels, w, h) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, o = 0; i < labels.length; i++, o += 4) { const c = flatColour(labels[i]); data[o] = c.r; data[o + 1] = c.g; data[o + 3] = 255; }
  return { width: w, height: h, data };
}
/** Each label's box in the picture: [{ x0, y0, x1, y1 } | null], `n` of them. */
function labelBoxes(labels, w, n) {
  const out = Array.from({ length: n }, () => null);
  for (let i = 0; i < labels.length; i++) {
    const x = i % w, y = (i - x) / w, b = out[labels[i]];
    if (!b) out[labels[i]] = { x0: x, y0: y, x1: x + 1, y1: y + 1 };
    else { if (x < b.x0) b.x0 = x; if (x + 1 > b.x1) b.x1 = x + 1; if (y + 1 > b.y1) b.y1 = y + 1; }
  }
  return out;
}
/** The box around the colours of `palette` (tracePens') not in `off` (a Set of hex), or null. */
export function keptBox(palette, off) {
  const bs = (palette || []).filter((e) => !off.has(e.hex) && e.box).map((e) => e.box);
  return bs.length ? { x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) } : null;
}
const luma = (c) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;

/**
 * Trace picture `im` ({ data, width, height }, RGBA at its WORK size; its pixels may be changed: Black & white thresholds in
 * place) with `params` (TRACE_DEFAULTS' keys; missing = the default) -> { svg, palette, paper, merges, lost, mmPerPx }:
 *   svg      every colour's shapes (shapesSvg: <path fill="rgb()">, holes as subpaths), a viewBox in traced pixels;
 *   palette  [{ hex, mm (the line width it is drawn with), share (0..100), area, pathCount, members (the colours merged in it, itself first), box }], the lightest
 *            first: the order they are drawn in;
 *   paper    the palette hex that is the paper (paperColour), or null;
 *   merges   `merges` (core/plot/trace-merge.js) as they hold on this trace's colours; lost: the ones that do not;
 *   drops    `drops` (deleted colours: trace-merge.js) as they hold on this trace's colours; lostDrops: the ones that do not;
 *   grid     { labels, hexes, picture }: the colour each pixel went to (hexes[labels[i]]) and the picture as it is to look, for the dots (core/plot/trace-dots.js).
 * `scale`: the factor the picture was drawn at (workScale), for the speck size. `fit(box | null, width, height)`: the mm one traced
 * pixel is on the board when the drawing in `box` is placed (`off`: the colours not drawn; null = the paper); without it the line
 * width changes nothing.  `own`: the user's pens (penList), used when `params.from` is 'mine':
 * each drawn at its own width, the wide ones first over the whole picture, then the fine ones on top, only where the wide had no room. Repeatable: the same pixels, the same result.
 */
export function tracePens(im, params = {}, { scale = 1, merges = null, drops = null, fit = null, off = null, own = null } = {}) {
  const p = Object.fromEntries(TRACE_CONTROLS.map((c) => [c.key, traceParam(c.key, params[c.key] === undefined ? c.def : params[c.key])]));
  const edge = { width: im.width, height: im.height, data: Uint8ClampedArray.from(im.data) }; // the picture before any pre-pass
  const w = im.width, h = im.height, src = toned(im, p.bright, p.contrast);
  if (p.mode === 'line') return { ...traceLinePen(src, p, scale), merges: [], lost: [], drops: [], lostDrops: cleanDrops(drops), mmPerPx: fit ? fit(null, w, h) : 0 };
  const bw = p.mode === 'bw', pens = !bw && p.from === 'mine' ? penList(own) : [], mine = pens.length > 0;
  const mm = mine ? Math.max(...pens.map((q) => q.mm)) : p.tip, wide = fit ? mm / fit(null, w, h) : 0; // the widest line in traced pixels, the whole picture placed
  if (bw) toBlackWhite(src, p.threshold);
  const pic = bw ? src : softened(src, p.soften);
  const seen = bw ? null : coarse(src, Math.floor(wide / 4)), chosen = mine ? choosePens(seen, pens, p.pens) : null;
  const main = bw ? BLACK_WHITE : mine ? chosen.wide : pickPalette(seen, p.pens), colours = mine ? [...main, ...chosen.fine] : main;
  const hexes = colours.map(rgbHex), held = matchMerges(merges, hexes);
  const into = hexes.map((x) => { const m = held.merges.find((q) => q.members.includes(x)); return hexes.indexOf(m ? m.target : x); });
  const found = paperColour(toned(edge, p.bright, p.contrast), hexes.slice(0, main.length).map((hex) => ({ hex }))), paper = found && hexes[into[hexes.indexOf(found)]];
  // deleted colours: each of their pixels goes to the closest colour left, never to the paper (that would be a hole); the last one stays
  const as = mine ? labOf : undefined, own1 = hexes.filter((x, i) => into[i] === i && x !== paper), cut = bw ? { drops: [], lost: cleanDrops(drops) } : matchDrops(drops, own1);
  const isOut = (i) => cut.drops.includes(hexes[into[i]]), left = main.map((_, i) => i).filter((i) => !isOut(i) && hexes[into[i]] !== paper);
  if (!left.length) { cut.lost = cleanDrops(drops); cut.drops = []; }
  let labels = labelled(pic, main, as);
  if (cut.drops.length) { const next = labelled(pic, left.map((i) => main[i]), as); labels = labels.map((l, i) => (isOut(l) ? left[next[i]] : l)); }
  labels = labels.map((l) => into[l]);
  const drawn = new Set(labels), rows = [...drawn].map((i) => ({ hex: hexes[i] }));
  const boxes = labelBoxes(labels, w, colours.length);
  const mmPerPx = fit ? fit(keptBox(rows.map((e) => ({ ...e, box: boxes[hexes.indexOf(e.hex)] })), new Set(off || [paper])), w, h) : 0;
  const none = colours.length, widths = [...colours.map((c) => c.mm || p.tip), 0], tips = widths.map((v) => (mmPerPx > 0 ? v / mmPerPx : 0)), tip = mmPerPx > 0 ? mm / mmPerPx : 0;
  const line = mine ? tips : tip, min = speckArea(p.specks, scale), wideLine = tip >= TIP.minPx, px = new Float64Array(none + 1);
  const fine = colours.map((_, i) => i).slice(main.length).filter((i) => into[i] === i && !isOut(i));
  const shared = new Set(colours.map((_, i) => i).slice(0, main.length).filter((i) => fine.some((k) => dist2(labOf(colours[i]), labOf(colours[k])) <= TWIN)));
  if (wideLine) labels = dropSmall(dropThin(labels, w, h, line, shared), w, h, min);
  const outlined = (grid, least) => {
    for (const l of grid) px[l]++;
    const t = traceShapes(flatPicture(pullIn(grid, w, h, line, none), w, h), { palette: Array.from({ length: none + 1 }, (_, i) => flatColour(i)), tolerance: fitTolerance(p.smooth) });
    return { ...t, shapes: dropSpecks(t.shapes.filter((s) => s.colour !== none), least).sort((a, b) => luma(colours[b.colour]) - luma(colours[a.colour]) || a.colour - b.colour) };
  };
  const traced = outlined(labels, wideLine ? 0 : min);
  let all = labels;
  if (fine.length && wideLine) {
    const thin = Math.max(...fine.map((i) => tips[i])), speck = Math.max(min * (thin / tip) ** 2, thin ** 2); // under a dot of its own line: nothing
    const grid = dropSmall(dropThin(onlyFine(closer(pic, labels, colours, fine, none), w, h, tip, none), w, h, tips), w, h, speck);
    labelBoxes(grid, w, none).forEach((b, i) => { boxes[i] = boxes[i] || b; });
    all = labels.map((l, i) => (grid[i] === none ? l : grid[i]));
    traced.shapes.push(...outlined(grid, 0).shapes); // drawn last, over the wide pens
  }
  const shapes = traced.shapes;
  const order = [...new Set(shapes.map((s) => s.colour))], total = order.reduce((n, i) => n + px[i], 0) || 1;
  const palette = order.map((i) => ({ hex: hexes[i], mm: widths[i], share: (100 * px[i]) / total, area: px[i], pathCount: shapes.filter((s) => s.colour === i).length,
    members: (held.merges.find((m) => m.target === hexes[i]) || { members: [hexes[i]] }).members, box: boxes[i] }));
  return { svg: shapesSvg({ ...traced, shapes }, colours), palette, paper: palette.some((e) => e.hex === paper) ? paper : null, merges: held.merges, lost: held.lost, drops: cut.drops, lostDrops: cut.lost, mmPerPx,
    grid: { labels: all, hexes, picture: bw ? toned(edge, p.bright, p.contrast) : src } };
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
