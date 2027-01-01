/**
 * core/plot/tracer.js -- THE one seam to the bitmap-tracing library: traceShapes(picture, options) -> coloured shapes. Nothing
 * else in the app names the library, so it can be swapped here alone (the modal, the palette, speck and paper logic and the Plot
 * hand-off, core/plot/trace-pens.js and main/plot-trace-widget.js, only see this function's result).
 *
 * The library today: imagetracerjs 1.2.6 (https://github.com/jankovicsandras/imagetracerjs, Unlicense / public domain), vendored
 * as its own upstream file in core/plot/trace/ with its licence (Fred 2027-01-01: the library itself, not Sketch Studio's
 * wrapper around it). It is a UMD that sets a global; this module loads it.
 */
import './tracer-self.js';
import './trace/imagetracer_v1.2.6.js';

/** The library behind traceShapes. */
export const TRACER = Object.freeze({ name: 'imagetracerjs', version: '1.2.6' });

const ring = (path) => path.segments.map((s) => (s.type === 'Q'
  ? { type: 'Q', x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, x3: s.x3, y3: s.y3 }
  : { type: 'L', x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }));

/**
 * Trace picture `im` ({ data, width, height }, RGBA) in the colours `palette` ([{ r, g, b }]: every pixel goes to its nearest
 * one, the palette is kept as given) ->
 *   { width, height, shapes: [{ colour: index into palette, outline: ring, holes: [ring, ...] }] }
 * in picture pixels; a ring is a closed run of segments, each a line { type: 'L', x1, y1, x2, y2 } or a quadratic curve
 * { type: 'Q', x1, y1, x2, y2 (control), x3, y3 }. Shapes come colour by colour, in palette order.
 *   tolerance  how far (px) a fitted line / curve may sit from the pixel edge (1 = tight);
 *   soften     a blur radius (px, 0 = none) on the picture before its colours are read.
 * Repeatable: the same pixels and options, the same shapes.
 */
export function traceShapes(im, { palette, tolerance = 1, soften = 0 } = {}) {
  const lib = globalThis.ImageTracer, pal = (palette || []).map((c) => ({ r: c.r, g: c.g, b: c.b, a: 255 }));
  const opt = lib.checkoptions({ pal, numberofcolors: pal.length, colorquantcycles: 1, mincolorratio: 0, blurradius: soften, blurdelta: 20,
    ltres: tolerance, qtres: tolerance, pathomit: 8, rightangleenhance: true });
  const td = lib.imagedataToTracedata(im, opt), shapes = [];
  td.layers.forEach((layer, colour) => {
    for (const p of layer) {
      if (!p || p.isholepath || !p.segments || !p.segments.length) continue;
      shapes.push({ colour, outline: ring(p), holes: (p.holechildren || []).map((h) => layer[h]).filter((h) => h && h.segments && h.segments.length).map(ring) });
    }
  });
  return { width: td.width, height: td.height, shapes };
}
