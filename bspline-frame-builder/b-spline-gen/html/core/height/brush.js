/**
 * height/brush.js -- HEIGHT-PAINTER (HEIGHT-PAINTER-DESIGN.md section 4): the dab engine of the height brush. Pure.
 *
 * Photoshop semantics (Fred 2026-11-22: "opacity 50% and value % are similar until they cross over each other"):
 *  - a DAB's falloff: 1 inside hardness * R, then a roll-off to 0 at R shaped by the brush's PROFILE (BRUSH_FALLOFFS;
 *    'smooth' = a smoothstep) (hardness 1 = a hard edge, 0 = all roll-off);
 *  - a STROKE keeps a coverage buffer: each dab moves a pixel's coverage toward the dab's cap (the opacity, x the pen
 *    pressure when "pressure -> opacity" is on) by flow x falloff. So one stroke never passes the opacity at a pixel,
 *    however often it scrubs over it;
 *  - the pixel's value is its height at the stroke's START, moved by that coverage `a`:
 *      raise  base + a * amount          lower  base - a * amount
 *      set    base (1 - a) + target a    erase  base (1 - a)          (0 = transparent: no effect on the board)
 *      smooth base (1 - a) + blur a      (blur = the box mean of the stroke-start heights around the pixel)
 *      erase with b.eraseIn = Q (the Height Eraser): base toward 0 by a max(Q, |base|), never past 0 (see eraseQ below)
 *    so a SECOND stroke starts from what is there: set moves toward the value by the opacity again, raise / lower stack.
 * Units: sizes in inches; pixel (c, r) has its centre at (c, r); `pxPerInX` / `pxPerInY` say how many pixels an inch is
 * (a stretched patch has two). Only the pixels under a dab are read or written.
 */
// the falloff curves live in core/falloff.js (shared with the STL crop-edge falloff); re-exported so importers are unchanged
import { DEFAULT_CUSTOM_CURVE, BRUSH_FALLOFFS, curveFromPoints, curvePointsFromProfile, brushFalloff } from '../falloff.js';
export { BRUSH_FALLOFFS, curveFromPoints, curvePointsFromProfile, brushFalloff };
import { f16Round } from './raster.js'; // the Eraser's removal on the layer's storage grid (eraseQ below)

export const BRUSH_MODES = Object.freeze(['raise', 'lower', 'set', 'smooth', 'erase']);

/**
 * The TIP shapes (slice 3; Fred 2026-11-22: "a brush shape tool too, square, circle, bevel brush, angle adjustment"). A tip
 * has its own frame: u along its long axis (the `angle`), v across it; `roundness` k squashes it along v. `dist(u, v, R, k)`
 * (inches) is the distance the falloff / hardness read (core/falloff.js brushFalloff, against the radius R; Infinity =
 * outside); `box` is the footprint for the touched box and the on-canvas cursor ('ellipse' or 'rect', half-sizes R and kR).
 *  - round:  radial (an ellipse when squashed) -- with k = 1 the slice-1 dab, byte for byte (createStroke keeps its code);
 *  - square: Chebyshev in the tip frame -- square + Linear = a crisp chamfer (a bevel), square + Plateau = a flat top;
 *  - chisel: a flat blade -- the falloff across its thickness (kR) only, full strength along it, square ends.
 * `seedRoundness`: picking the tip while the roundness is still 1 starts it there (the panel's alsoSet; never a rule).
 *
 * The STAMP shapes (Fred 2026-11-30: "a dot/stamp tool in Pixel, with a stamp selector and size: round, square are obvious,
 * but lozenge, star, donut, +5") are rows of this SAME table, laid by the same dab (main/height-panel.js, the Stamp tool):
 *  - `brush: true`  the brush's Tip picker lists it (round, square, chisel -- the brush's three, unchanged);
 *  - `stamp: true`  the Stamp tool's Shape picker lists it (the ten below, round and square included);
 *  - `circumR`      the tip's bounding-circle radius in its own `dist` frame at R = 1 (the Stamp's Size is the DIAMETER of
 *                   that circle: the stamp lays the dab at R = Size / 2 / circumR). round 1, square sqrt 2;
 *  - `rings`        the outline, closed rings of [u, v] in that frame at R = 1 (even-odd: the donut's hole is its 2nd ring):
 *                   the picker's icon and the Stamp cursor, from the one declaration.
 * A new shape's `dist` is its signed distance NORMALISED (sdfTip below): R x (1 + sdf / depth), sdf = the shape's signed
 * distance at circumradius 1 (< 0 inside), depth = its deepest inside point -- 0 at that point, R on the outline, > R outside,
 * so the falloff / hardness read it like a radius (a regular polygon's: its own gauge, exactly; hardness 1 = a crisp edge).
 */
/** iq's polygon signed distance (< 0 inside; any winding). */
function polygonSdf(pts) {
  return (x, y) => {
    let d = (x - pts[0][0]) ** 2 + (y - pts[0][1]) ** 2, s = 1;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i++) {
      const ex = pts[j][0] - pts[i][0], ey = pts[j][1] - pts[i][1], wx = x - pts[i][0], wy = y - pts[i][1];
      const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
      const bx = wx - ex * t, by = wy - ey * t;
      d = Math.min(d, bx * bx + by * by);
      const c1 = y >= pts[i][1], c2 = y < pts[j][1], c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * Math.sqrt(d);
  };
}
/** `n` points on a circle of radius `r` round [cx, cy], from angle `a0` (degrees), counter-clockwise. */
const circlePts = (n, r, a0 = 0, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => { const a = ((a0 + (360 * i) / n) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
/** The STAMP_SHAPE_GEOMETRY numbers (declared once; the shapes below read them). */
export const STAMP_SHAPE_GEOMETRY = Object.freeze({
  starInner: 0.382,   // the star's inner radius (a regular pentagram)
  donutInner: 0.5,    // the donut's hole radius
  crossHalfWidth: 0.3, // the cross's arm half-width (its arm ends touch the bounding circle)
  crescentCut: Object.freeze({ cx: 0.4, cy: 0, r: 0.8 }), // the circle cut out of the unit disc
  depthGrid: 128,     // the deepest-point search grid (sdfTip)
});
const G = STAMP_SHAPE_GEOMETRY;
/** The heart: the classic parametric curve, centred on its smallest bounding circle and scaled into the unit one. */
const HEART = (() => {
  const raw = Array.from({ length: 96 }, (_, i) => { const t = (2 * Math.PI * i) / 96, s = Math.sin(t); return [16 * s * s * s, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]; });
  const far = (cy) => Math.max(...raw.map(([x, y]) => Math.hypot(x, y - cy)));
  let lo = -17, hi = 13;
  for (let i = 0; i < 60; i++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (far(a) < far(b)) hi = b; else lo = a; }
  const cy = (lo + hi) / 2, k = far(cy);
  return raw.map(([x, y]) => [x / k, (y - cy) / k]);
})();
const STAR = Array.from({ length: 10 }, (_, i) => { const a = ((90 + 36 * i) * Math.PI) / 180, r = i % 2 ? G.starInner : 1; return [r * Math.cos(a), r * Math.sin(a)]; });
const CROSS = (() => { const w = G.crossHalfWidth, L = Math.sqrt(1 - w * w); return [[L, w], [w, w], [w, L], [-w, L], [-w, w], [-L, w], [-L, -w], [-w, -w], [-w, -L], [w, -L], [w, -w], [L, -w]]; })();
const CRESCENT_RINGS = (() => {
  const { cx, cy, r } = G.crescentCut;
  // the two circles meet at x = (1 + cx^2 - r^2) / (2 cx) (cy 0): the outer arc round the back, the cut arc back inside
  const xi = (1 + cx * cx - r * r) / (2 * cx), a = Math.acos(xi), b = Math.atan2(Math.sqrt(1 - xi * xi), xi - cx);
  const arc = (n, from, to, R, ox, oy) => Array.from({ length: n + 1 }, (_, i) => { const t = from + ((to - from) * i) / n; return [ox + R * Math.cos(t), oy + R * Math.sin(t)]; });
  return [[...arc(48, a, 2 * Math.PI - a, 1, 0, 0), ...arc(32, 2 * Math.PI - b, b, r, cx, cy).slice(1, -1)]];
})();
/** A stamp row from a signed distance at circumradius 1 (`sdf`, < 0 inside): its normalised `dist` (see above). The depth
 *  (the deepest inside point's distance to the outline) is found once, on a grid, at the first dab. */
function sdfTip(label, title, sdf, rings, extra = {}) {
  let depth = 0;
  const deep = () => {
    if (depth > 0) return depth;
    const n = G.depthGrid;
    let best = Math.max(0, -sdf(0, 0));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) best = Math.max(best, -sdf(-1 + (2 * i) / n, -1 + (2 * j) / n));
    depth = best;
    return depth;
  };
  return Object.freeze({ label, title, box: 'ellipse', circumR: 1, stamp: true, rings, sdf, ...extra, depth: deep,
    dist: (u, v, R, k) => R * (1 + sdf(u / R, v / (k * R)) / deep()) });
}
const polyTip = (label, title, pts, extra) => sdfTip(label, title, polygonSdf(pts), [pts], extra);
export const BRUSH_TIPS = Object.freeze({
  round: Object.freeze({ label: 'Round', title: 'A circle (an ellipse when squashed)', box: 'ellipse', dist: (u, v, R, k) => Math.hypot(u, v / k),
    brush: true, stamp: true, circumR: 1, rings: [circlePts(64, 1)] }),
  square: Object.freeze({ label: 'Square', title: 'A square: with a Linear falloff, a chamfer (bevel)', box: 'rect', dist: (u, v, R, k) => Math.max(Math.abs(u), Math.abs(v) / k),
    brush: true, stamp: true, circumR: Math.SQRT2, rings: [[[1, 1], [-1, 1], [-1, -1], [1, -1]]] }),
  chisel: Object.freeze({ label: 'Chisel', title: 'A flat blade: the falloff across its thickness only, square ends', box: 'rect', seedRoundness: 0.25,
    dist: (u, v, R, k) => (Math.abs(u) <= R ? Math.abs(v) / k : Infinity), brush: true }),
  // the Stamp's own shapes (Fred 2026-11-30)
  // the lozenge = the square turned 45 degrees (its vertices on the bounding circle): L1, |u| + |v|, exactly
  lozenge: Object.freeze({ label: 'Lozenge', title: 'A diamond (the square turned 45 degrees)', box: 'ellipse', dist: (u, v, R, k) => Math.abs(u) + Math.abs(v) / k,
    stamp: true, circumR: 1, rings: [[[1, 0], [0, 1], [-1, 0], [0, -1]]] }),
  star: polyTip('Star', 'A five-pointed star', STAR),
  donut: sdfTip('Donut', 'A ring: the hole half the size', (x, y) => Math.abs(Math.hypot(x, y) - (1 + G.donutInner) / 2) - (1 - G.donutInner) / 2,
    [circlePts(64, 1), circlePts(64, G.donutInner).reverse()]),
  triangle: polyTip('Triangle', 'An equilateral triangle, point up', circlePts(3, 1, 90)),
  hexagon: polyTip('Hexagon', 'A regular hexagon', circlePts(6, 1, 0)),
  cross: polyTip('Cross', 'A plus sign', CROSS),
  heart: polyTip('Heart', 'A heart', HEART),
  crescent: sdfTip('Crescent', 'A crescent moon', (x, y) => { const { cx, cy, r } = G.crescentCut; return Math.max(Math.hypot(x, y) - 1, r - Math.hypot(x - cx, y - cy)); }, CRESCENT_RINGS),
});
/** The Stamp tool's shapes, in the picker's order (BRUSH_TIPS rows with `stamp`). */
export const STAMP_SHAPES = Object.freeze(Object.keys(BRUSH_TIPS).filter((k) => BRUSH_TIPS[k].stamp));
/** The brush's Tip picker's tips (BRUSH_TIPS rows with `brush`). */
export const BRUSH_TIP_KEYS = Object.freeze(Object.keys(BRUSH_TIPS).filter((k) => BRUSH_TIPS[k].brush));
/** The Stamp tool's settings at the start of a session (UI state, like the brush's; main/height-panel.js TOOL_DEFAULTS). */
export const STAMP_DEFAULTS = Object.freeze({ shape: 'round', sizeIn: 0.5, rotation: 0 });
/**
 * The brush ONE stamp is laid with: brush `b` (its mode, opacity, amount / target, hardness, falloff -- the brush's own) on
 * stamp settings `st` (STAMP_DEFAULTS' shape): its tip = the shape, its R = Size / 2 / circumR (Size = the bounding
 * circle's diameter), its angle = the stamp's Rotation, never squashed, never turned by a stroke, no pen-pressure size.
 */
export function stampBrush(b, st) {
  const tip = BRUSH_TIPS[st.shape] && BRUSH_TIPS[st.shape].stamp ? st.shape : STAMP_DEFAULTS.shape;
  return { ...b, tip, sizeIn: st.sizeIn / BRUSH_TIPS[tip].circumR, angle: Number.isFinite(st.rotation) ? st.rotation : 0, roundness: 1, followStroke: false, pressureSize: false };
}

/** Alt held while painting with the Brush (slice 3b, Fred 2026-11-22): that stroke's mode (Photoshop's Alt). */
export const BRUSH_ALT_MODE = Object.freeze({ raise: 'lower', lower: 'raise' });

/** The brush a new session starts with (UI state; main/height-panel.js HEIGHT_CONTROLS edits it). */
export const BRUSH_DEFAULTS = Object.freeze({
  mode: 'raise',
  sizeIn: 0.5,       // the dab's diameter
  hardness: 0.5,
  falloff: 'smooth', // BRUSH_FALLOFFS: the roll-off's shape outside the hard core
  opacity: 1,
  flow: 1,
  spacing: 0.1,      // between dabs, as a fraction of the size
  amountIn: 0.05,    // raise / lower: the height a full-coverage stroke adds / takes
  targetIn: 0.1,     // set: the height it moves toward
  pressureSize: false,
  pressureOpacity: false,
  customCurve: DEFAULT_CUSTOM_CURVE, // the 'custom' falloff's points [t, value]: t 0 = hardness edge, 1 = rim
  // slice 3, the tip (an absent key reads as these: the slice-1 round dab)
  tip: 'round',        // BRUSH_TIPS
  roundness: 1,        // 1 = a full circle / square; lower = squashed across the tip
  angle: 0,            // degrees, counter-clockwise on the board (with followStroke: from the drag direction)
  followStroke: false, // the tip turns with the drag direction
  // slice 3b: true (absent) = each dab builds on the stroke's coverage (slice 1); false = the stroke keeps the tip's PROFILE
  // (a pixel's coverage is the highest single dab's), so a bevel / chisel / dome stroke has the profile's cross-section
  buildUp: true,
  // slice 5 (Fred 2026-11-23): paint the opposite -- applied once, at the stroke's setup (main/height-panel.js strokeBrush)
  invert: false,
});

/** The smooth mode's box half-width, as a fraction of the dab radius (at least one pixel). */
export const SMOOTH_KERNEL_FRACTION = 0.25;

/** A summed-area table of `src` (cols x rows) for box means. */
function summedArea(src, cols, rows) {
  const W = cols + 1;
  const s = new Float64Array(W * (rows + 1));
  for (let r = 0; r < rows; r++) {
    let run = 0;
    for (let c = 0; c < cols; c++) { run += src[r * cols + c]; s[(r + 1) * W + c + 1] = s[r * W + c + 1] + run; }
  }
  return s;
}

/**
 * A stroke on `raster` ({ cols, rows, data: Float32Array }, written in place) with brush `b` (BRUSH_DEFAULTS' shape).
 * addPoint(x, y, pressure) lays dabs along the path every spacing x size (the first at the first point); cancel() puts
 * the touched pixels back. `dabs` = how many were laid, `bbox` = { c0, r0, c1, r1 } (inclusive) of the touched pixels or null.
 * `mask` (slice 2, core/height/selection.js: Float32 0..1 per pixel, or null = everywhere) multiplies the effect: a pixel
 * the mask leaves at 0 is never written.
 * The TIP (slice 3, BRUSH_TIPS: b.tip, b.roundness, b.angle, b.followStroke; absent = round, 1, 0, off): `rotationDeg` is
 * the patch's own turn, so the angle stays on the BOARD. With followStroke the tip's angle is b.angle from the drag
 * direction, and the first dab waits for that direction (the next point; finish() lays it at b.angle when the stroke never
 * moved). A round tip of roundness 1 runs the slice-1 code, byte for byte (tests/height-brush-tip-pin.test.js).
 */
export function createStroke(raster, b, { pxPerInX, pxPerInY, mask = null, rotationDeg = 0 }) {
  const { cols, rows, data } = raster;
  const base = Float32Array.from(data);
  const cov = new Float64Array(cols * rows);
  const R0 = b.sizeIn / 2;
  const step = b.spacing * b.sizeIn;
  const mode = b.mode;
  const customFn = b.falloff === 'custom' ? curveFromPoints(b.customCurve || BRUSH_DEFAULTS.customCurve) : null; // once per stroke
  const tip = BRUSH_TIPS[b.tip] || BRUSH_TIPS.round;
  const kTip = Number.isFinite(b.roundness) ? b.roundness : BRUSH_DEFAULTS.roundness;
  const plain = tip === BRUSH_TIPS.round && kTip === 1; // a circle turns into itself: the slice-1 dab
  const follow = !!b.followStroke;
  const buildUp = b.buildUp !== false; // absent = slice 1
  // the Eraser's SUBTRACT (Fred 2026-11-23, "soft but accurate"): b.eraseIn = Q, the height the brush paints at full
  // coverage (main/height-panel.js ERASE_SCALE: Raise / Lower -> Amount, Set -> |target|, Smooth -> 0). A pixel moves
  // toward 0 by a x max(Q, |v|) (v = its height at the stroke's start), never past 0: the same brush over the same path
  // removes its own stroke with no rim, and a height above Q (a Fill, an import) goes like a x |v|, the hard centre to 0 in
  // one pass. The removal is rounded to the STORAGE grid (core/height/raster.js f16Round, Float32 then Float16 -- the same
  // two roundings a painted a x Q took on its way to the layer), so a stroke painted from 0 and erased with the same brush
  // lands on exactly 0 (no Float16 leftover: the shaded view draws any nonzero pixel). Only partly undone: a Set stroke
  // over other paint, a Smooth stroke (the heights before them aren't stored). Absent (a direct createStroke caller) =
  // the slice-1 multiply, v (1 - a).
  const eraseQ = Number.isFinite(b.eraseIn) ? Math.abs(b.eraseIn) : null;
  const angle0 = (((Number.isFinite(b.angle) ? b.angle : 0) - (follow ? 0 : rotationDeg)) * Math.PI) / 180; // in the raster frame
  let sat = null, kSmooth = 0;
  let last = null;       // { x, y, p }
  let toNext = 0;        // inches still to go along the path before the next dab
  let waiting = false;   // followStroke: the first dab waits for the drag direction
  const s = { dabs: 0, bbox: null };

  const blurAt = (c, r) => {
    if (!sat) { sat = summedArea(base, cols, rows); kSmooth = Math.max(1, Math.round(SMOOTH_KERNEL_FRACTION * R0 * Math.max(pxPerInX, pxPerInY))); }
    const c0 = Math.max(0, c - kSmooth), c1 = Math.min(cols - 1, c + kSmooth), r0 = Math.max(0, r - kSmooth), r1 = Math.min(rows - 1, r + kSmooth);
    const W = cols + 1;
    const sum = sat[(r1 + 1) * W + c1 + 1] - sat[r0 * W + c1 + 1] - sat[(r1 + 1) * W + c0] + sat[r0 * W + c0];
    return sum / ((c1 - c0 + 1) * (r1 - r0 + 1));
  };

  function dab(x, y, p, phi = angle0) {
    s.dabs++;
    const R = b.pressureSize ? R0 * p : R0;
    const cap = b.pressureOpacity ? b.opacity * p : b.opacity;
    if (!(R > 0) || !(cap > 0)) return;
    // the footprint's half-extents in inches (a turned / squashed tip; the plain round dab keeps its R)
    const cs = Math.cos(phi), sn = Math.sin(phi), ka = Math.abs(kTip);
    const ex = plain ? R : tip.box === 'rect' ? R * (Math.abs(cs) + ka * Math.abs(sn)) : R * Math.hypot(cs, ka * sn);
    const ey = plain ? R : tip.box === 'rect' ? R * (Math.abs(sn) + ka * Math.abs(cs)) : R * Math.hypot(sn, ka * cs);
    const c0 = Math.max(0, Math.floor(x - ex * pxPerInX)), c1 = Math.min(cols - 1, Math.ceil(x + ex * pxPerInX));
    const r0 = Math.max(0, Math.floor(y - ey * pxPerInY)), r1 = Math.min(rows - 1, Math.ceil(y + ey * pxPerInY));
    if (c0 > c1 || r0 > r1) return;
    // a pixel's distance in the TIP frame (u along the tip, v across it)
    const tipDist = (c, r) => { const dx = (c - x) / pxPerInX, dy = (r - y) / pxPerInY; return tip.dist(cs * dx + sn * dy, cs * dy - sn * dx, R, kTip); };
    let touched = false;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const f = brushFalloff(plain ? Math.hypot((c - x) / pxPerInX, (r - y) / pxPerInY) : tipDist(c, r), R, b.hardness, b.falloff, customFn);
        // slice 5 (Fred 2026-11-23): a custom curve may go below 0 -- the coverage is then SIGNED (it builds toward -cap).
        // A falloff >= 0 runs the slice-1 arithmetic unchanged (an existing 0..1 curve paints byte for byte).
        if (!(f > 0) && !(f < 0)) continue;
        const k = r * cols + c;
        const m = mask ? mask[k] : 1;
        if (!(m > 0)) continue;
        const a0 = cov[k];
        let a1;
        if (f > 0) {
          if (!(a0 < cap)) continue;
          // Build up off: the dab with the largest |contribution| wins (with a0 >= 0 that is Math.max, as before)
          a1 = buildUp ? a0 + (cap - a0) * (b.flow * f) : a0 >= 0 ? Math.max(a0, cap * b.flow * f) : (cap * b.flow * f > -a0 ? cap * b.flow * f : a0);
        } else {
          if (!(a0 > -cap)) continue;
          const d = cap * b.flow * f; // < 0
          a1 = buildUp ? a0 + (-cap - a0) * (b.flow * -f) : (-d > Math.abs(a0) ? d : a0);
        }
        cov[k] = a1;
        const a = mask ? a1 * m : a1; // the selection scales the effect, never the coverage
        const aa = Math.abs(a);       // = a for every falloff >= 0 (the slice-1 numbers)
        const h = base[k];
        if (mode === 'raise') data[k] = h + a * b.amountIn;           // a < 0: the opposite (a moat)
        else if (mode === 'lower') data[k] = h - a * b.amountIn;
        else if (mode === 'set') data[k] = h * (1 - aa) + b.targetIn * a; // a < 0: toward -|a| T
        else if (mode === 'erase') data[k] = eraseQ === null ? h * (1 - aa) : Math.sign(h) * Math.max(0, Math.abs(h) - f16Round(aa * Math.max(eraseQ, Math.abs(h))));
        else if (mode === 'smooth') data[k] = h * (1 - aa) + blurAt(c, r) * aa;
        touched = true;
      }
    }
    if (!touched) return;
    const bb = s.bbox;
    s.bbox = bb ? { c0: Math.min(bb.c0, c0), r0: Math.min(bb.r0, r0), c1: Math.max(bb.c1, c1), r1: Math.max(bb.r1, r1) } : { c0, r0, c1, r1 };
  }

  const EPS = 1e-9; // inches: a dab that lands on a segment's end within rounding is laid there, not lost
  s.addPoint = (x, y, pressure = 1) => {
    const p = pressure;
    if (!last) { if (follow) waiting = true; else dab(x, y, p); last = { x, y, p }; toNext = step; return; }
    const len = Math.hypot((x - last.x) / pxPerInX, (y - last.y) / pxPerInY);
    let phi = angle0;
    if (follow) {
      if (!(len > 0)) return; // no direction yet
      phi = angle0 + Math.atan2((y - last.y) / pxPerInY, (x - last.x) / pxPerInX);
      if (waiting) { waiting = false; dab(last.x, last.y, last.p, phi); }
    }
    if (!(step > 0)) { dab(x, y, p, phi); last = { x, y, p }; return; } // no spacing: a dab at every pointer sample
    let at = toNext;
    while (at <= len + EPS) {
      const t = len > 0 ? Math.min(1, at / len) : 1;
      dab(last.x + (x - last.x) * t, last.y + (y - last.y) * t, last.p + (p - last.p) * t, phi);
      at += step;
    }
    toNext = Math.max(0, at - len);
    last = { x, y, p };
  };
  /** The stroke's end: a followStroke tap that never moved still lays its one dab (at the set angle). */
  s.finish = () => { if (waiting && last) { waiting = false; dab(last.x, last.y, last.p, angle0); } };
  s.cancel = () => {
    const bb = s.bbox;
    if (!bb) return;
    for (let r = bb.r0; r <= bb.r1; r++) for (let c = bb.c0; c <= bb.c1; c++) data[r * cols + c] = base[r * cols + c];
  };
  return s;
}
