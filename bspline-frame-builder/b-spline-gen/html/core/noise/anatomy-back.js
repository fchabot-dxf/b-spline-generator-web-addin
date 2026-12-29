/**
 * anatomy-back.js -- the Back body for the Anatomy post-process (core/noise/anatomy.js ANATOMY_TYPES): a gaunt old back
 * seen from behind. BACK A (Fred 2026-12-28: "Anatomy doesn't look like anatomy" -> "Back only is good"; picked from the
 * A / B / C / D renders, .evidence/anatomy-redesign): a hand-built FIXED template -- no seed hill fit, so the frame is never
 * warped by the seed's hills; the seed varies the proportions only (BACK_VARY). It replaced the seed-fitted Back of
 * 2026-12-25 in place (owner override 2026-12-26: a reworked style may replace its code with no old-look pin; main/app-init.js
 * MIGRATIONS 'anatomy-back-template'). anatomy.js's 'back' row carries its own knobs (ANATOMY_TYPES `body`: the low band
 * fully taken over, the grain and the Shape hills cut), so the body carries the board at the default Amount.
 *
 * Frame: as Gaunt's (ax 0 on the axis = the spine .. 1 at the board's side, yb 0 top .. 1 bottom; X = board heights).
 *   1. BIG FORMS: the torso tapering to the waist (a dome, soft sides), the rounded old upper back, the deltoid caps, the
 *      lat's edge; the two shoulder blades as plates (BACK_BLADE_OUTLINE) with the medial border and the lower tip lifted
 *      (winging, per seed), a hollow beside them, the scapular spine ridge out to the acromion and the fossa above it.
 *   2. THE SPINE: the groove the whole length, the vertebra bumps in it (C7 the biggest), the erector columns low down.
 *   3. FINE PARTS: a few ribs at the flank below the blades (their slope: the seed's + Rib Angle), the posterior iliac
 *      crest, the dimples, the buttocks' tops, the top of the cleft, the flank fold.
 * The body sliders (anatomy.js ANATOMY_CONTROLS): Soft Tissue -> the hump, deltoid caps, lat edge and buttocks; Abdomen ->
 * the erector columns and the dimples; Rib Prominence -> the ribs; Skin Detail -> the flank fold; Rib Angle -> the rib slope;
 * Spine -> the groove and the vertebrae; the offsets move the whole body / the chest parts / the belly parts.
 */
import { sstep, gauss, seedRandom, segDist, boxBlur } from './anatomy-fit.js';
import { anatomyControls } from './anatomy.js'; // the body sliders (read at build time only: anatomy.js imports this module)
import { ANATOMY_GRID, bodySides, crease } from './anatomy-gaunt.js';

/** Per-seed draws: { salt, lo, hi, onAxis }. onAxis: a part that meets the spine draws the same on both sides of a board
 *  that is not mirrored (no seam); the others draw per side (a slight asymmetry). The ranges widened a little from the
 *  picked renders (Fred 2026-12-28: "widen the seed variation a little"). */
export const BACK_VARY = Object.freeze({
  width: Object.freeze({ salt: 4011, lo: 0.88, hi: 1.12, onAxis: true }),     // the whole body's width (the frame's sx)
  waist: Object.freeze({ salt: 4101, lo: 0.56, hi: 0.76, onAxis: true }),     // the waist's half width
  hump: Object.freeze({ salt: 4107, lo: 0.5, hi: 1.5, onAxis: true }),        // the rounded upper back
  bladeY: Object.freeze({ salt: 4102, lo: -0.03, hi: 0.045 }),                // the blade's drop
  bladeX: Object.freeze({ salt: 4103, lo: -0.045, hi: 0.045 }),               // its spread from the spine
  wing: Object.freeze({ salt: 4104, lo: 0.7, hi: 1.5 }),                      // how far its medial border and tip lift
  ribGap: Object.freeze({ salt: 4105, lo: 0.042, hi: 0.064 }),                // the rib spacing
  ribDrop: Object.freeze({ salt: 4106, lo: 0.06, hi: 0.18 }),                 // how far the ribs fall toward the flank
  shoulderY: Object.freeze({ salt: 4108, lo: 0.11, hi: 0.19 }),               // the shoulder line's height
});
/** The shoulder blade: its corners, convex, in (ax, yb) -- superior angle, superior border, the glenoid (armpit), the
 *  inferior angle, the medial border's foot -- inset by `round` (board heights), so every corner comes out rounded. */
export const BACK_BLADE_OUTLINE = Object.freeze({ points: Object.freeze([[0.41, 0.125], [0.62, 0.135], [0.82, 0.19], [0.47, 0.465], [0.42, 0.40]]), round: 0.025 });
const VERTEBRAE = 17; // C7 .. L5

/** A seed's draw (a BACK_VARY row). */
function draw(noiseRefs, name, side) {
  const { salt, lo, hi, onAxis } = BACK_VARY[name];
  return lo + (hi - lo) * seedRandom(noiseRefs.noiseFine, salt + (onAxis ? 0 : 37 * side));
}

/** Back's frame: FIXED (no seed hill fit) -- the default frame, the width scaled per seed; the shape of seedFit()'s result
 *  (anatomy-gaunt.js), so bodySides hands it on. */
export function backFit(noiseRefs) {
  return { knots: [[0, 0], [1, 1]], sx: draw(noiseRefs, 'width', 0), shoulder: { dax: 0, dyb: 0 }, parts: [] };
}

/** A soft band a..b, edges soft s wide on each side. */
const softBand = (x, a, b, s) => sstep(a - s, a + s, x) * (1 - sstep(b - s, b + s, x));

/** The torso's mass: inside its outline (half width halfW(yb), top edge topY(ax): the neck and the trapezius slope), a
 *  dome. -> 0..1 */
function torsoMass(ax, yb, halfW, topY) {
  const inside = sstep(halfW + 0.12, halfW - 0.2, ax) * sstep(topY - 0.03, topY + 0.06, yb); // a soft side (no hard rim)
  const r = Math.min(1, ax / Math.max(0.3, halfW));
  return inside * (0.65 + 0.35 * (1 - r * r));
}

/** Build the Back for one board side. -> { W, H, a2, skin, fit, blade: { medial, inferior } } (blade: this side's outline
 *  points, board heights; for the tests) */
export function buildBack(params, noiseRefs, aspect, side, fit) {
  const a2 = aspect / 2, W = ANATOMY_GRID.nx + 1, H = ANATOMY_GRID.ny + 1;
  const v = (name) => draw(noiseRefs, name, side);
  const K = anatomyControls(params); // the body sliders: 1 / 0 at their defaults
  const waist = v('waist'), hump = v('hump'), bY = v('bladeY'), bX = v('bladeX'), wing = v('wing');
  const ribGap = v('ribGap'), shY = v('shoulderY');
  // Rib Angle: degrees added to the seed's slope (as Gaunt's ribCurves: + sweeps down toward the flank, - up)
  const ribDrop = v('ribDrop') + Math.tan((K.ribAngle * Math.PI) / 180) * a2;
  const blade = BACK_BLADE_OUTLINE.points.map(([x, y], k) => [(x + bX) * a2, y + bY * (k === 2 ? 0.5 : 1)]); // the glenoid moves half as far
  const area = blade.reduce((acc, p, k) => { const q = blade[(k + 1) % blade.length]; return acc + p[0] * q[1] - q[0] * p[1]; }, 0);
  // the signed distance (- inside) to the inset outline, less the rounding: a convex outline with rounded corners
  const bladeSd = (X, Y) => {
    let e = -Infinity, d = Infinity;
    for (let k = 0; k < blade.length; k++) {
      const [x0, y0] = blade[k], [x1, y1] = blade[(k + 1) % blade.length];
      e = Math.max(e, -Math.sign(area) * ((x1 - x0) * (Y - y0) - (y1 - y0) * (X - x0)) / Math.hypot(x1 - x0, y1 - y0));
      d = Math.min(d, segDist(X, Y, x0, y0, x1, y1));
    }
    return (e <= 0 ? e : d) - BACK_BLADE_OUTLINE.round;
  };
  const [Sx, Sy] = blade[0], [Ix, Iy] = blade[3], [Fx, Fy] = blade[4];
  const Rx = (0.42 + bX) * a2, Ry = 0.2 + bY, Ax = 0.92 * a2, Ay = shY - 0.005; // the scapular spine: root -> acromion
  const bulk = K.softTissue, low = Math.min(2, K.abdomen);
  const skin = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const ax = (i / (W - 1)) / fit.sx, y0 = j / (H - 1) + K.bodyOffset;
    const yc = y0 + K.chestOffset, ylo = y0 + K.bellyOffset; // the chest parts / the belly parts
    const X = ax * a2;
    // 1. big forms
    const halfW = 1.02 - (1.02 - waist) * gauss(ylo - 0.72, 0.17) - 0.06 * sstep(0.86, 1.02, ylo);
    const topY = 0.015 + (shY - 0.015) * sstep(0.2, 0.85, ax);
    let s = 0.22 * torsoMass(ax, y0, halfW, topY);
    s += bulk * 0.05 * hump * gauss(X, 0.2) * gauss(yc - 0.22, 0.12);                          // the rounded old upper back
    s += bulk * 0.07 * gauss(Math.hypot((ax - 0.98) * a2, yc - (shY + 0.07)), 0.065);           // the deltoid caps
    s += bulk * 0.025 * gauss(segDist(ax, ylo, 0.95, 0.33, 0.7, 0.66), 0.05) * sstep(halfW + 0.02, halfW - 0.1, ax); // the lat's edge
    // the blades: a plate, domed; the medial border and the lower tip lifted, a hollow beside them; the scapular spine
    const sd = bladeSd(X, yc), inB = sstep(0.02, -0.02, sd);
    s += 0.065 * sstep(0.02, -0.03, sd) + 0.025 * sstep(0, -0.08, sd);
    const dMed = Math.max(0, segDist(X, yc, Sx, Sy, Fx, Fy) - 0.025), dTip = Math.max(0, Math.hypot(X - Ix, yc - Iy) - 0.025);
    s += wing * inB * (0.05 * gauss(dMed, 0.025) + 0.035 * gauss(dTip, 0.03));
    const medialSide = Math.min(1, sstep(0.6 * a2, 0.5 * a2, X) + 0.6 * gauss(dTip, 0.05));
    s -= 0.04 * wing * medialSide * gauss(sd - 0.02, 0.02);
    {
      const dx = Ax - Rx, dy = Ay - Ry, t = Math.max(0, Math.min(1, ((X - Rx) * dx + (yc - Ry) * dy) / (dx * dx + dy * dy)));
      const d = Math.hypot(X - (Rx + t * dx), yc - (Ry + t * dy));
      s += 0.04 * (0.6 + 0.4 * t) * gauss(d, 0.012 * (1 + (1 - t)));                            // the ridge, wider at its root
      s -= 0.02 * gauss(Math.hypot(X - (Rx + t * dx), yc + 0.04 - (Ry + t * dy)), 0.022) * inB; // the fossa above it
    }
    // 2. the spine: the groove the whole length (Spine), the vertebra bumps in it, the erector columns low down (Abdomen)
    s -= 0.05 * K.spine * gauss(X, 0.022) * sstep(0.06, 0.14, y0) * (1 - sstep(0.96, 1.03, y0));
    s += 0.05 * low * gauss(X - 0.068, 0.03) * sstep(0.4, 0.6, ylo) * (1 - sstep(0.9, 0.99, ylo));
    let vb = 0;
    for (let k = 0; k < VERTEBRAE; k++) {
      const yk = 0.07 + k * 0.053, amp = k === 0 ? 0.035 : k < 11 ? 0.018 - 0.0006 * k : 0.009;
      vb = Math.max(vb, amp * gauss(y0 - yk, k < 11 ? 0.012 : 0.015));
    }
    s += K.spine * vb * gauss(X, 0.009);
    // 3. fine parts: a few ribs at the flank below the blades (Rib Prominence), the hips, the dimples, the flank fold
    const ribMask = sstep(0.3, 0.45, ax) * (1 - sstep(0.9, 1.0, ax)) * softBand(yc, 0.44, 0.7, 0.04) * (1 - inB);
    if (ribMask > 0) {
      let rb = 0;
      for (let k = 0; k < 9; k++) rb = Math.max(rb, gauss(yc - (0.3 + k * ribGap + ribDrop * Math.pow(ax, 1.3)), 0.0085));
      s += (0.022 * rb - 0.008) * ribMask * K.ribs;
    }
    s += 0.025 * gauss(segDist(ax, ylo, 0.15, 0.925, 0.8, 0.865), 0.016);                 // the posterior iliac crest
    s += bulk * 0.08 * gauss(Math.hypot((ax - 0.4) * a2, ylo - 1.1), 0.12);                // the buttocks' tops
    s -= 0.045 * low * gauss(Math.hypot(X - 0.075, ylo - 0.9), 0.014);                     // the dimples
    s -= 0.06 * gauss(X, 0.01) * sstep(0.95, 1.0, ylo);                                    // the top of the cleft
    s += 0.015 * K.skinDetail * crease(ylo - 0.74 - 0.03 * ax, 0.008) * sstep(0.5, 0.75, ax); // the flank fold
    skin[j * W + i] = s;
  }
  return { W, H, a2, skin: boxBlur(skin, W, H, 1), fit, blade: { medial: [[Sx, Sy], [Fx, Fy]], inferior: [Ix, Iy] } };
}

/** Back's sides (anatomy.js ANATOMY_TYPES): on its fixed frame. */
export const backSides = bodySides(buildBack, null, (params, noiseRefs) => backFit(noiseRefs));
