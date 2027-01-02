/**
 * core/plot/tracer.js -- THE one seam to the bitmap-tracing library: traceShapes(picture, options) -> coloured shapes. Nothing
 * else in the app names the library, so it can be swapped here alone (the modal, the palette, speck and paper logic and the Plot
 * hand-off, core/plot/trace-pens.js and main/plot-trace-widget.js, only see this function's result).
 *
 * Two functions, one per kind of result:
 *   traceShapes  filled shapes, one colour each (outlines + holes)          -- imagetracerjs 1.2.6;
 *   traceLines   ONE open line down the middle of each stroke (centre line)  -- VTracer 1.1.0, its lineart mode (a wasm build,
 *                fetched by loadLineTracer the first time a line drawing is traced: 879 KB, 366 KB gzipped).
 * VTracer was picked over skeleton-tracing (LingDong-, 13 KB of JS) on four pictures, 2027-01-01 (.evidence/plot-centerline):
 * it gives fewer, longer lines that run THROUGH a junction (pen drawing 20 lines against 51, the logo 68 against 235), real
 * curves (133 nodes against 1326 points) and 0 to 7 bits under 8 px against 1 to 41; the skeleton's lines are cut into chunks,
 * chamfer every corner and break at every junction. Both take 0.1 to 0.3 s on a 640 px picture.
 *
 * imagetracerjs 1.2.6 (https://github.com/jankovicsandras/imagetracerjs, Unlicense / public domain), vendored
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

/** Picture `im` blurred by `radius` px (0 = itself), sharp edges kept: the library's own "blur first". A new picture. */
export const softened = (im, radius) => (radius > 0 ? globalThis.ImageTracer.blur(im, radius, 20) : im);

// ── centre lines ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** The library behind traceLines. */
export const LINE_TRACER = Object.freeze({ name: 'vtracer', version: '1.1.0', files: Object.freeze({ glue: 'vtracer_wasm.js', wasm: 'vtracer_wasm_bg.wasm' }) });
const HERE = import.meta.url; // held in a name: the test bundler rewrites a literal new URL(x, import.meta.url)
/** Where loadLineTracer reads the library's two files from (tests read them from disk): read(file, 'text' | 'bytes'). */
export const lineTracerSource = {
  read: async (file, as) => {
    const r = await fetch(new URL(`./trace/${file}`, HERE));
    if (!r.ok) throw new Error(`the line tracer did not load (${r.status})`);
    return as === 'text' ? r.text() : new Uint8Array(await r.arrayBuffer());
  },
};
let _lines = null, _loading = null;
/** Load the line tracer, once (a promise). Its upstream build is for Node (a CommonJS file that reads its .wasm with `fs`): it
 *  runs here unedited, handed `exports` and a `require` whose readFileSync gives the fetched bytes.
 *  Kept on purpose (looked at again 2027-01-01): the package publishes only this Node build (pkg/vtracer_wasm.js), so it cannot be
 *  imported as an ES module; as a plain <script> it would need window.exports / require / __dirname set around it and would leave
 *  its top-level names on the page; a web build means compiling the Rust ourselves, and the file would no longer be upstream's. */
export function loadLineTracer() {
  if (_lines) return Promise.resolve();
  if (!_loading) {
    _loading = Promise.all([lineTracerSource.read(LINE_TRACER.files.glue, 'text'), lineTracerSource.read(LINE_TRACER.files.wasm, 'bytes')]).then(([src, bytes]) => {
      const exports = {};
      new Function('exports', 'require', '__dirname', src)(exports, () => ({ readFileSync: () => bytes }), '');
      _lines = exports;
    }).finally(() => { _loading = null; });
  }
  return _loading;
}
/** Whether traceLines can run now (loadLineTracer has finished). */
export const lineTracerReady = () => !!_lines;

/** An SVG path `d` (M L H V C S Q Z, absolute or relative) -> [{ closed, start: [x, y], segs }], every segment absolute: a line
 *  { type: 'L', x, y } or a cubic curve { type: 'C', x1, y1, x2, y2, x, y }. */
function pathLines(d) {
  const tok = String(d).match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [], out = [];
  let i = 0, cmd = '', x = 0, y = 0, cur = null, px = 0, py = 0;
  const num = () => parseFloat(tok[i++]);
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { if (cur) { cur.closed = true; x = cur.start[0]; y = cur.start[1]; } continue; }
    if (C === 'M') { x = ox + num(); y = oy + num(); cur = { closed: false, start: [x, y], segs: [] }; out.push(cur); cmd = rel ? 'l' : 'L'; px = x; py = y; continue; }
    if (!cur) throw new Error('a path that does not start with M');
    if (C === 'L') { x = ox + num(); y = oy + num(); cur.segs.push({ type: 'L', x, y }); px = x; py = y; }
    else if (C === 'H') { x = ox + num(); cur.segs.push({ type: 'L', x, y }); px = x; py = y; }
    else if (C === 'V') { y = oy + num(); cur.segs.push({ type: 'L', x, y }); px = x; py = y; }
    else if (C === 'C' || C === 'S') {
      const x1 = C === 'C' ? ox + num() : 2 * x - px, y1 = C === 'C' ? oy + num() : 2 * y - py;
      const x2 = ox + num(), y2 = oy + num(), ex = ox + num(), ey = oy + num();
      cur.segs.push({ type: 'C', x1, y1, x2, y2, x: ex, y: ey }); px = x2; py = y2; x = ex; y = ey;
    } else if (C === 'Q') { // as the cubic it equals
      const qx = ox + num(), qy = oy + num(), ex = ox + num(), ey = oy + num();
      cur.segs.push({ type: 'C', x1: x + (2 / 3) * (qx - x), y1: y + (2 / 3) * (qy - y), x2: ex + (2 / 3) * (qx - ex), y2: ey + (2 / 3) * (qy - ey), x: ex, y: ey });
      px = ex; py = ey; x = ex; y = ey;
    } else throw new Error(`a path command this reader does not know: ${cmd}`);
  }
  return out.filter((l) => l.segs.length);
}

/**
 * The CENTRE LINES of black-and-white picture `im` ({ data, width, height }, RGBA: ink black, paper white) ->
 *   { width, height, lines: [{ closed, start: [x, y], segs: [{ type: 'L', x, y } | { type: 'C', x1, y1, x2, y2, x, y }] }] }
 * in picture pixels: one line down the middle of each stroke, open unless the stroke is a loop.
 *   simplify  a tolerance (px, 0 = none) the curves may stray by to use fewer nodes.
 * loadLineTracer must have finished (throws otherwise). Repeatable.
 */
export function traceLines(im, { simplify = 0 } = {}) {
  if (!_lines) throw new Error('the line tracer is not loaded (loadLineTracer)');
  const svg = _lines.vectorize_rgba(new Uint8Array(im.data.buffer, im.data.byteOffset, im.data.byteLength), im.width, im.height,
    { clustering: 'bw', mode: 'lineart', binaryThreshold: 128, ...(simplify > 0 ? { simplify } : {}) });
  const lines = [];
  for (const tag of svg.match(/<path\b[^>]*>/g) || []) { const d = /\bd="([^"]*)"/.exec(tag); if (d) lines.push(...pathLines(d[1])); }
  return { width: im.width, height: im.height, lines };
}
