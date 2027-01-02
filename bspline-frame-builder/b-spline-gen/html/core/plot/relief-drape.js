/**
 * core/plot/relief-drape.js -- "Draw on relief" (Fred 2026-12-30): a pen in a spring holder beside the spindle draws a plot
 * file's lines ON the carved relief, its Z following the surface. PURE: no DOM, no Three.js, no app state.
 *
 * The drawing lands straight down from above (plan projection): a point (x, y) of the drawing is drawn at the relief's own
 * height there, z(x, y), minus the pen's press. The relief is the surface Fusion carves: the STEP's top B-spline, whose
 * control points ARE the heights grid (core/stepWriter.js writes them; core/step-frame-cut.js topSurfaceAsWritten builds
 * the same surface) -- NOT the 3D view's triangles through those control points (core/preview/terrain-mesh.js
 * buildHeightField), which sit off the B-spline wherever the relief bends (grout joints, chamfers: measured in
 * .evidence/relief-plot/DESIGN.md).
 *
 * Units: board inches inside (scene axes: x right, y away from the viewer = the board's back, origin the board's centre,
 * z up from the carve floor), plot files in mm, Y down, origin the sheet's top-left (Sketch-Studio's plot file,
 * packages/core/plot/svg/index.js; the LinuxCNC PLOT page reads the same file, ultimate-bee-linuxcnc/plotdata.py).
 */
import { topSurfaceAsWritten, solveXY, evalSurface } from '../step-frame-cut.js';

export const MM_PER_IN = 25.4;

/** The drape's declared defaults (mm / degrees). One table: the preview and the G-code read these, never their own. */
export const PLOT_DRAPE = Object.freeze({
  maxStepMm: 1.0,      // the longest straight piece of a draped line (the G1 moves' longest)
  minStepMm: 0.05,     // never split a piece shorter than this
  chordTolMm: 0.02,    // split a piece while the relief under its middle leaves its straight chord by more than this
  pressMm: 0.5,        // how far under the surface the pen is commanded (the spring takes it up)
  steepDeg: 35,        // a surface slope above this marks the spot: a vertical spring pen may skid there
  penWidthMm: 0.5,     // a pen whose <g> has no stroke-width draws this wide (Sketch-Studio's own default)
  tipGrid: 8,          // the relief under a pen's tip is looked at this many times per tip radius (tipSampler)
  syncMaxPathMm: 4000, // a drawing with more line than this drapes behind the loading card (main/plot-controller.js; ~10 ms per 2.5 m measured)
});

// ── the plot file ─────────────────────────────────────────────────────────────────────────────────────────────────────

const NUM = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`).exec(tag); return m ? m[1] : null; };
const mmOf = (text) => { const m = /^\s*([-+\d.eE]+)\s*(mm|in|)\s*$/.exec(text || ''); if (!m) return null; const v = Number(m[1]); return m[2] === 'in' ? v * MM_PER_IN : v; };

/**
 * A Sketch-Studio plot file: `<svg width="Wmm" height="Hmm" viewBox="0 0 W H">`, one `<g data-pen-name stroke>` per pen,
 * `<polyline points>` inside (1 user unit = 1 mm, Y down). Returns { widthMm, heightMm, pens: [{ name, colour, widthMm, lines }] },
 * lines = [[[x, y], ...], ...] in mm as written (Y down); a pen's widthMm = its <g>'s stroke-width (the pen's real line width,
 * which the preview draws), PLOT_DRAPE.penWidthMm when the <g> has none. A polyline outside any pen group goes to a pen of its
 * own stroke.
 */
export function parsePlotSvg(text) {
  const svg = /<svg\b[^>]*>/.exec(text || '');
  if (!svg) throw new Error('parsePlotSvg: not an SVG');
  const box = (attr(svg[0], 'viewBox') || '').match(NUM)?.map(Number) || [];
  const widthMm = mmOf(attr(svg[0], 'width')) ?? box[2] ?? 0;
  const heightMm = mmOf(attr(svg[0], 'height')) ?? box[3] ?? 0;
  const pens = [];
  const penOf = (name, colour, width) => {
    let p = pens.find((q) => q.name === name);
    if (!p) { p = { name, colour, widthMm: width, lines: [] }; pens.push(p); }
    return p;
  };
  const stack = [];
  const tagRe = /<\/g\s*>|<g\b[^>]*>|<polyline\b[^>]*>|<line\b[^>]*>/g;
  for (let m; (m = tagRe.exec(text));) {
    const t = m[0];
    if (t.startsWith('</g')) { stack.pop(); continue; }
    if (t.startsWith('<g')) {
      const up = stack[stack.length - 1] || null;
      const name = attr(t, 'data-pen-name');
      const sw = Number(attr(t, 'stroke-width'));
      stack.push(name != null ? { name, colour: (attr(t, 'stroke') || '#000000').toLowerCase(), width: sw > 0 ? sw : PLOT_DRAPE.penWidthMm } : up);
      continue;
    }
    const g = stack[stack.length - 1];
    const colour = (attr(t, 'stroke') || g?.colour || '#000000').toLowerCase();
    let pts;
    if (t.startsWith('<polyline')) {
      const v = (attr(t, 'points') || '').match(NUM)?.map(Number) || [];
      pts = []; for (let k = 0; k + 1 < v.length; k += 2) pts.push([v[k], v[k + 1]]);
    } else {
      pts = [['x1', 'y1'], ['x2', 'y2']].map(([a, b]) => [Number(attr(t, a) || 0), Number(attr(t, b) || 0)]);
    }
    const sw = Number(attr(t, 'stroke-width'));
    if (pts.length >= 2) penOf(g?.name ?? colour, g?.colour ?? colour, g?.width ?? (sw > 0 ? sw : PLOT_DRAPE.penWidthMm)).lines.push(pts);
  }
  return { widthMm, heightMm, pens };
}

/** A plot file's line (mm, Y down from the sheet's top) on the board (inches, scene axes): the sheet's top-left corner on the
 *  board's back-left corner, 1 mm = 1 mm (the editor's own SVG convention: y = 0 is the board's back edge). */
export function sheetToBoard([xMm, yMm], widthIn, heightIn) {
  return [xMm / MM_PER_IN - widthIn / 2, heightIn / 2 - yMm / MM_PER_IN];
}

// ── the relief ────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The carved relief's height at a board point: the STEP's top B-spline (topSurfaceAsWritten over the heights grid),
 * solved for (u, v) at (x, y) and evaluated there. Returns sample(x, y) -> { z, slopeDeg, inside } (inches / degrees);
 * outside the board: the nearest edge point's height, inside false. `round` = the STEP file's coordinate rounding
 * (identity by default: it moves z under 1e-6 in).
 */
export function reliefSampler({ heights, nx, nz, widthIn: W, heightIn: H }, { round = (v) => v } = {}) {
  const S = topSurfaceAsWritten(heights, nx, nz, W, H, round, (k) => k);
  let u = 0.5, v = 0.5; // the last solve: the next point along a line starts from it
  return function sample(x, y) {
    const inside = x >= -W / 2 && x <= W / 2 && y >= -H / 2 && y <= H / 2;
    const cx = Math.min(W / 2, Math.max(-W / 2, x)), cy = Math.min(H / 2, Math.max(-H / 2, y));
    const near = Math.abs(u - (cx + W / 2) / W) < 0.05 && Math.abs(v - (cy + H / 2) / H) < 0.05;
    const s = solveXY(S, cx, cy, near ? u : (cx + W / 2) / W, near ? v : (cy + H / 2) / H);
    u = s.u; v = s.v;
    const e = evalSurface(S, u, v);
    // the height's gradient in x, y: [zu zv] = [zx zy] J, J = [[xu xv], [yu yv]]
    const det = e.xu * e.yv - e.xv * e.yu;
    const zx = det ? (e.zu * e.yv - e.zv * e.yu) / det : 0;
    const zy = det ? (e.zv * e.xu - e.zu * e.xv) / det : 0;
    return { z: e.z, slopeDeg: Math.atan(Math.hypot(zx, zy)) * 180 / Math.PI, inside };
  };
}

/**
 * Where a round tip `tipMm` wide touches the relief: sample(x, y) with z = how high the tip's lowest point stands when the tip, a
 * ball, first touches anything under it. On the flat that is the surface; beside a wall the tip rides up it; over a joint narrower
 * than itself it stays on the two edges (the shop's LinuxCNC session, 2027-01-02: followed as a point, a 2 mm tip went up to
 * 3.6 mm into the steep walls). The heights are kept as they are looked up, so a whole drawing asks for each spot once.
 */
export function tipSampler(sample, tipMm, grid = PLOT_DRAPE.tipGrid) {
  const R = tipMm / 2 / MM_PER_IN;
  if (!(R > 0)) return sample;
  const step = R / grid, rows = new Map(), heightAt = (i, j) => {
    let row = rows.get(j); if (!row) rows.set(j, row = new Map());
    let z = row.get(i); if (z === undefined) row.set(i, z = sample(i * step, j * step).z);
    return z;
  };
  return function touch(x, y) {
    const s = sample(x, y); let z = s.z;
    for (let j = Math.ceil((y - R) / step); j * step <= y + R; j++) {
      for (let i = Math.ceil((x - R) / step); i * step <= x + R; i++) {
        const left = R * R - (i * step - x) ** 2 - (j * step - y) ** 2;
        if (left >= 0) z = Math.max(z, heightAt(i, j) + Math.sqrt(left) - R);
      }
    }
    return { ...s, z };
  };
}

/** The 3D view's surface: the triangles through the heights grid (terrain-mesh.js buildHeightField + its a b c / c b d
 *  split), for measuring how far it sits off the carved B-spline. sample(x, y) -> z (inches). */
export function meshSampler({ heights, nx, nz, widthIn: W, heightIn: H }) {
  const dx = W / (nx - 1), dy = H / (nz - 1);
  return function meshZ(x, y) {
    const fi = Math.min(nx - 1 - 1e-9, Math.max(0, (x + W / 2) / dx)), fj = Math.min(nz - 1 - 1e-9, Math.max(0, (y + H / 2) / dy));
    const i = Math.floor(fi), j = Math.floor(fj), s = fi - i, t = fj - j;
    const a = heights[j * nx + i], b = heights[j * nx + i + 1], c = heights[(j + 1) * nx + i], d = heights[(j + 1) * nx + i + 1];
    return s + t <= 1 ? a + s * (b - a) + t * (c - a) : d + (1 - s) * (c - d) + (1 - t) * (b - d);
  };
}

// ── the drape ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * One line of the drawing (board inches) draped on the relief: pieces of at most maxStepMm, each split again while the
 * relief under its middle leaves its straight chord by more than chordTolMm (down to minStepMm), so the pen's straight G1
 * moves stay within chordTolMm of the surface. Returns [{ x, y, z, surfaceZ, slopeDeg, steep, inside }] (inches; z = the
 * commanded pen height = surface - press; `steep` = slope above steepDeg).
 */
export function drapeLine(line, sample, opt = {}) {
  const o = { ...PLOT_DRAPE, ...opt };
  const maxStep = o.maxStepMm / MM_PER_IN, minStep = o.minStepMm / MM_PER_IN, tol = o.chordTolMm / MM_PER_IN, press = o.pressMm / MM_PER_IN;
  const at = (x, y) => { const s = sample(x, y); return { x, y, surfaceZ: s.z, slopeDeg: s.slopeDeg, inside: s.inside }; };
  const out = [];
  const split = (a, b, depth) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= minStep || depth > 24) { out.push(b); return; }
    const m = at((a.x + b.x) / 2, (a.y + b.y) / 2);
    if (Math.abs(m.surfaceZ - (a.surfaceZ + b.surfaceZ) / 2) <= tol) {
      // the middle sits on the chord: check the quarter points too (a bump between the middle and an end)
      const q1 = at((3 * a.x + b.x) / 4, (3 * a.y + b.y) / 4), q3 = at((a.x + 3 * b.x) / 4, (a.y + 3 * b.y) / 4);
      if (Math.abs(q1.surfaceZ - (3 * a.surfaceZ + b.surfaceZ) / 4) <= tol && Math.abs(q3.surfaceZ - (a.surfaceZ + 3 * b.surfaceZ) / 4) <= tol) { out.push(b); return; }
    }
    split(a, m, depth + 1); split(m, b, depth + 1);
  };
  let prev = null;
  for (const [x, y] of line) {
    if (!prev) { prev = at(x, y); out.push(prev); continue; }
    const x0 = prev.x, y0 = prev.y, len = Math.hypot(x - x0, y - y0);
    const n = Math.max(1, Math.ceil(len / maxStep));
    for (let k = 1; k <= n; k++) {
      const b = at(x0 + (x - x0) * k / n, y0 + (y - y0) * k / n);
      split(prev, b, 0); prev = b;
    }
  }
  for (const p of out) { p.z = p.surfaceZ - press; p.steep = p.slopeDeg > o.steepDeg; }
  return out;
}

/** The total length (mm) of the pens' lines: how much draping a drawing asks (PLOT_DRAPE.syncMaxPathMm). `pens` in board inches. */
export function pathLengthMm(pens) {
  let L = 0;
  for (const pen of pens || []) for (const l of pen.lines || []) for (let k = 1; k < l.length; k++) L += Math.hypot(l[k][0] - l[k - 1][0], l[k][1] - l[k - 1][1]);
  const dots = (pens || []).reduce((n, pen) => n + (pen.lines || []).filter((l) => l.length === 1).length, 0);
  return L * MM_PER_IN + dots; // a dot is one look at the relief, as 1 mm of line is
}

/**
 * Every pen's lines (board inches) draped on the relief, then cut where they leave the carved panel (`inside(x, y)`, the
 * frame's trim; absent = the whole board): the cut falls between two draped points, so within maxStepMm of the trim.
 * Returns [{ name, colour, widthMm, showWidth, draped: [[points]] }]. A pen's widthMm is passed through as it is (the real line width). Each point's
 * `steep` is what the 3D view's steep-spot pill counts and marks (core/preview/plot-overlay.js steepSpots).
 */
export function drapePens(pens, sample, { inside = null, ...opt } = {}) {
  return (pens || []).map((pen) => {
    const draped = [];
    for (const l of pen.lines || []) {
      if (!l || !l.length) continue;
      const least = Math.min(2, l.length); // one point = a dot
      let run = [];
      const flush = () => { if (run.length >= least) draped.push(run); run = []; };
      for (const q of drapeLine(l, sample, opt)) { if (!inside || inside(q.x, q.y)) run.push(q); else flush(); }
      flush();
    }
    return { name: pen.name, colour: pen.colour, widthMm: pen.widthMm, showWidth: pen.showWidth !== false, draped };
  });
}
