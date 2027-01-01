/**
 * core/plot/trace-pens.js -- a PICTURE into pen shapes (Fred 2026-12-31: "plot should have the option to upload a vector or a
 * raster, and then we could have a tracing widget"). Pure: no DOM; pixels in ({ data, width, height }, RGBA), an SVG string out,
 * which goes on through the ordinary-SVG import (core/plot/plain-svg.js readPlotDrawing: one pen per colour, outline + fill, holes
 * empty, fitted to the board).
 *
 * The tracer is Sketch Studio's, the pinned copy core/plot/trace/ (the vendored imagetracerjs 1.2.6; tools/sync-sketch-plot.mjs,
 * never edited here). This file is b-spline's OWN wrapper around it: four things a pen needs that Sketch's Trace app does not do
 * (measured 2026-12-31 on five pictures, .evidence/plot-trace/eval: Sketch's colour mode asked for 4 colours gave 2 and lost a
 * drawing's whole face, changed run to run, and its "simplify" deleted all text under 72 px):
 *   1. pickPalette    the N pen colours are picked HERE, repeatably (no Math.random), and handed to the tracer as its fixed
 *                     palette (options.pal, one quantise cycle, no ratio rule): N asked gives N, a small accent keeps its pen;
 *   2. dropSpecks     small shapes and holes leave by their real AREA;
 *   3. paperColour    the colour along the picture's edge is the paper: named, so the widget skips it;
 *   4. workScale      a small picture is traced at twice its size (thin strokes hold, finer facets), a big one at TRACE_WORK.maxPx.
 * Black & white uses Sketch's own pre-pass (applyThreshold), then the same path with the palette [black, white].
 */
import { ImageTracer, applyThreshold, ensureSvgViewBox, extractPaletteFromTracedata, tracedPathArea, normalizeHex, hexToRgb } from './trace/index.js';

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
  Object.freeze({ key: 'mode', kind: 'choice', label: 'plotTraceMode', options: Object.freeze([Object.freeze(['colour', 'plotTraceColour']), Object.freeze(['bw', 'plotTraceBw'])]), def: 'colour' }),
  Object.freeze({ key: 'pens', kind: 'slider', label: 'plotTracePens', min: 2, max: 12, step: 1, def: 4, when: (p) => p.mode !== 'bw' }),
  Object.freeze({ key: 'threshold', kind: 'slider', label: 'plotTraceThreshold', min: 1, max: 254, step: 1, def: 128, when: (p) => p.mode === 'bw' }),
  Object.freeze({ key: 'specks', kind: 'slider', label: 'plotTraceSpecks', min: 0, max: 10, step: 1, def: 3 }),
  Object.freeze({ key: 'smooth', kind: 'slider', label: 'plotTraceSmooth', min: 0, max: 10, step: 1, def: 1 }),
  Object.freeze({ key: 'soften', kind: 'slider', label: 'plotTraceSoften', min: 0, max: 5, step: 1, def: 0, when: (p) => p.mode !== 'bw' }),
]);
/** The controls' defaults: { mode, pens, threshold, specks, smooth, soften }. */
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
 * Shapes and holes under `minArea` px2 leave the tracer's tracedata (in place; returns it): a dropped shape takes its holes with
 * it, a dropped hole is filled. (The tracer writes a path only when it is not a hole path, and a hole only through its parent's
 * holechildren: core/plot/trace/vendor getsvgstring.)
 */
export function dropSpecks(td, minArea) {
  if (!(minArea > 0)) return td;
  for (const layer of td.layers) {
    for (const p of layer) {
      if (!p || p.isholepath) continue;
      if (tracedPathArea(p) < minArea) { p.isholepath = true; p.holechildren = []; continue; }
      p.holechildren = (p.holechildren || []).filter((h) => tracedPathArea(layer[h]) >= minArea);
    }
  }
  return td;
}
/** The area (traced px2) under which the "Drop small specks" value `v` drops a shape: (2v)^2 picture pixels, at the work scale. */
export const speckArea = (v, scale = 1) => ((2 * v) ** 2) * (scale > 1 ? scale * scale : 1);

/** The tracer's options for params `p` with the palette `pal`: the palette kept as given (one quantise cycle, no ratio rule);
 *  the line / curve tolerances are Sketch's own mapping of "smooth" (core/plot/trace/trace-image.js buildOptions). */
export function tracerOptions(p, pal) {
  const t = 1 + p.smooth * p.smooth * 0.5;
  return { pal, numberofcolors: pal.length, colorquantcycles: 1, mincolorratio: 0, blurradius: p.mode === 'bw' ? 0 : p.soften, blurdelta: 20,
    ltres: t, qtres: t, pathomit: 8, rightangleenhance: true };
}

/**
 * Trace picture `im` ({ data, width, height }, RGBA at its WORK size; its pixels may be changed: Black & white thresholds in
 * place) with `params` (TRACE_DEFAULTS' keys; missing = the default) -> { svg, palette, paper }:
 *   svg      every colour's shapes (<path fill="rgb()">, holes as subpaths), a viewBox in traced pixels;
 *   palette  [{ hex, share (0..100), area, pathCount }], the largest first;
 *   paper    the palette hex that is the paper (paperColour), or null.
 * `scale`: the factor the picture was drawn at (workScale), for the speck size. Repeatable: the same pixels, the same result.
 */
export function tracePens(im, params = {}, { scale = 1 } = {}) {
  const p = Object.fromEntries(TRACE_CONTROLS.map((c) => [c.key, traceParam(c.key, params[c.key] === undefined ? c.def : params[c.key])]));
  const edge = { width: im.width, height: im.height, data: Uint8ClampedArray.from(im.data) }; // the picture before any pre-pass
  const bw = p.mode === 'bw';
  if (bw) applyThreshold(im, p.threshold);
  const pal = bw ? BLACK_WHITE.map((c) => ({ ...c })) : pickPalette(im, p.pens);
  const opt = ImageTracer.checkoptions(tracerOptions(p, pal));
  const td = dropSpecks(ImageTracer.imagedataToTracedata(im, opt), speckArea(p.specks, scale));
  const palette = extractPaletteFromTracedata(td);
  return { svg: ensureSvgViewBox(ImageTracer.getsvgstring(td, opt)), palette, paper: paperColour(edge, palette) };
}

/** Traced `svg` less the colours in `skip` (hex strings / a Set): every <path> filled with one of them is removed. */
export function keptSvg(svg, skip) {
  const off = new Set([...(skip || [])].map((h) => normalizeHex(h)).filter(Boolean));
  if (!off.size) return String(svg || '');
  return String(svg || '').replace(/<path\b[^>]*\/>/g, (tag) => {
    const m = /\bfill="([^"]*)"/.exec(tag), hex = m && normalizeHex(m[1]);
    return hex && off.has(hex) ? '' : tag;
  });
}
