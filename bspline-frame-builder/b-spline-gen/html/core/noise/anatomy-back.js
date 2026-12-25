/**
 * anatomy-back.js -- the Back body for the Anatomy post-process (core/noise/anatomy.js ANATOMY_TYPES): the Gaunt torso
 * seen from BEHIND (PROTOTYPE, Fred 2026-12-25: "a gaunt body seen from behind"). Skinny and old, built from Gaunt's
 * blocks (anatomy-gaunt.js: ribCurves, muscleField, drapeBody, bodySides -> seedFit + reliefGrids); only its own
 * tables and the per-cell skeleton / skin detail live here.
 *
 * Frame: as Gaunt's (ax 0 on the axis = the spine .. 1 at the board's side, yb 0 top .. 1 bottom; board heights X).
 *   1. SKELETON: the spine down the middle as a chain of spinous processes (C7 the biggest, the thoracic ones a ridge,
 *      the lumbar ones small, in the groove between the erector columns); a rounded upper back (an old kyphosis); the
 *      ribs wrapping out and down from the spine (BACK_RIBS, fainter under the blades); the shoulder blades as two
 *      raised plates (a triangle: superior angle, inferior angle, glenoid) with a lifted medial border (winging, per
 *      seed), a hollow between border and spine, the scapular spine ridge to the acromion and the fossa above it; the
 *      posterior iliac crest, its two dimples and the sacrum; the torso narrows to the waist (the flank falls away).
 *   2. MUSCLES (BACK_MUSCLES): thin trapezius (upper / middle / lower), posterior deltoid, infraspinatus, teres major,
 *      a faint latissimus, and the two erector columns, fullest low (the lumbar ridges either side of the spine groove).
 *   3. SKIN: thin over the spine and the blades, thicker at the waist; loose folds across the flank above the hip and
 *      a few across the lower back, short folds behind the armpit, fine crepe low on the back, the top of the cleft.
 *   4. VARIATION per seed (BACK_VARY): blade height / spread / winging, ribs showing, rib slope, hump, fold count; a
 *      board that is not mirrored builds its two sides apart.
 *   5. SEED FIT (BACK_ANCHOR): the found 'pec' hill sets where the blades sit, the found ab hill the lower back.
 */
import { sstep, gauss, seedRandom, segDist } from './anatomy-fit.js';
import { ANATOMY_GRID, ribCurves, muscleField, drapeBody, bodySides, makeWarp, band, crease, lerp, clamp01 } from './anatomy-gaunt.js';

/** The ribs from behind: they leave the spine (ax 0), rise a little over the rib angle, then fall steeply to the side. */
export const BACK_RIBS = Object.freeze({ n: 10, y0: 0.10, dy: 0.062, w0: 0.010, dw: 0.0010, faint: 0.55, bow: 0.03, wrap: 0.06, jitter: [0.3, 0.12], rise: 0.35, lift: 0.5 });
/** Where the found hills move the frame: the blade's middle (default yb) and its reach; the lower back. */
export const BACK_ANCHOR = Object.freeze({ pec: 0.28, pecRange: [0.20, 0.40], belly: 0.62, bellyMin: 0.52 });

/** Thin back muscles (rows as anatomy-gaunt.js MUSCLES; 'deltoid...' follows the found shoulder). */
const BACK_MUSCLES = Object.freeze([
  { name: 'trapezius, upper', origin: [[0.02, -0.10], [0.05, 0.03]], insertion: [[0.62, 0.115], [0.90, 0.10]], bow: 0.04, thick: 0.022, order: 3, tendon: [0.05, 0.25], size: 'trapSize' },
  { name: 'trapezius, middle', origin: [[0.02, 0.05], [0.02, 0.27]], insertion: [[0.40, 0.18], [0.80, 0.13]], bow: 0.0, thick: 0.010, order: 2.6, tendon: [0.22, 0.08], size: 'trapSize' },
  { name: 'trapezius, lower', origin: [[0.02, 0.30], [0.02, 0.62]], insertion: [[0.33, 0.19], [0.37, 0.20]], bow: -0.02, thick: 0.009, order: 2.5, tendon: [0.15, 0.2], size: 'trapSize', steps: 70 },
  { name: 'deltoid, posterior head', origin: [[0.70, 0.135], [0.95, 0.11]], insertion: [[1.00, 0.38], [1.01, 0.39]], bow: 0.05, thick: 0.034, order: 4, tendon: [0.04, 0.2], size: 'deltSize' },
  { name: 'infraspinatus', origin: [[0.44, 0.27], [0.45, 0.42]], insertion: [[0.88, 0.22], [0.90, 0.24]], bow: 0.02, thick: 0.014, order: 1.5, tendon: [0.03, 0.3], size: 'cuffSize' },
  { name: 'teres major', origin: [[0.41, 0.44], [0.45, 0.47]], insertion: [[0.86, 0.29], [0.88, 0.31]], bow: -0.03, thick: 0.020, order: 2, tendon: [0.05, 0.3], size: 'cuffSize' },
  { name: 'latissimus dorsi (faint)', origin: [[0.04, 0.60], [0.10, 0.84], [0.30, 0.93]], insertion: [[0.92, 0.30], [0.95, 0.33]], bow: 0.03, thick: 0.009, order: 1, tendon: [0.25, 0.2], size: 'latSize', steps: 90 },
  { name: 'erector spinae', origin: [[0.05, 1.06], [0.22, 1.06]], insertion: [[0.05, 0.30], [0.12, 0.33]], bow: 0.0, thick: 0.034, order: 3.5, tendon: [0.04, 0.35], tendonH: 0.35, size: 'erectorSize', steps: 110 },
]);

/** Per-seed draws: [salt, lo, hi] (salts apart from Gaunt's, so the bodies don't share their draws). */
const BACK_VARY = {
  trapSize: [701, 0.8, 1.2],
  deltSize: [702, 0.8, 1.2],
  cuffSize: [703, 0.7, 1.3],
  latSize: [704, 0.7, 1.3],
  erectorSize: [705, 0.8, 1.25],
  ribsShown: [706, 5, 9.99],      // floored: how many of the lower ribs show fully
  ribDrop: [707, 0.16, 0.24],     // how steeply the ribs fall toward the flank (steeper than the front's)
  bladeY: [708, -0.025, 0.035],   // the blade's drop
  bladeX: [709, -0.03, 0.03],     // its spread from the spine
  wing: [710, 0.6, 1.35],         // how far its medial border lifts
  hump: [711, 0.6, 1.4],          // the rounded upper back
  folds: [712, 3, 5.99],          // floored: flank folds
  waist: [713, 0.85, 1.15],       // how much the waist narrows
};

const BACK_ON_AXIS = new Set(['trapSize', 'latSize', 'erectorSize', 'hump']); // their parts meet the spine
const VERTEBRAE = 18;              // C7 .. L5, down the board

/** Build the Back for one board side (exported for the evidence sheets). -> { W, H, a2, skel, body, skin, fibres, fit } */
export function buildBack(params, noiseRefs, aspect, side, fit) {
  const a2 = aspect / 2;
  const W = ANATOMY_GRID.nx + 1, H = ANATOMY_GRID.ny + 1, N = W * H;
  const rnd = (salt) => seedRandom(noiseRefs.noiseFine, salt + 37 * side);
  // a draw for a part that meets the axis is the same on both sides (no seam on a board that is not mirrored)
  const v = (name) => { const [salt, lo, hi] = BACK_VARY[name]; return lo + (BACK_ON_AXIS.has(name) ? seedRandom(noiseRefs.noiseFine, salt) : rnd(salt)) * (hi - lo); };
  const warp = makeWarp(fit);
  const cellAx = 1 / ANATOMY_GRID.nx, cellYb = 1 / ANATOMY_GRID.ny;
  const ribsShown = Math.floor(v('ribsShown'));
  const { ribW, ribShow, ribDist } = ribCurves(BACK_RIBS, rnd, ribsShown, v('ribDrop'), a2);
  const bY = v('bladeY'), bX = v('bladeX'), wing = v('wing'), waist = v('waist');
  const hump = v('hump');
  // the blade (ax, yb): superior angle S, inferior angle I, glenoid G; its spine from the border M to the acromion A
  const S = [0.30 + bX, 0.10 + bY], I = [0.40 + bX, 0.47 + bY], G = [0.80, 0.21 + 0.5 * bY];
  const M = [0.31 + bX, 0.185 + bY], A = [0.92 + warp.shoulder.dax, 0.12 + warp.shoulder.dyb];
  const P = (q) => [q[0] * a2, q[1]];
  const [Sx, Sy] = P(S), [Ix, Iy] = P(I), [Gx, Gy] = P(G), [Mx, My] = P(M), [Ax, Ay] = P(A);
  // a signed distance to the blade's triangle (- inside), board heights
  const edge = (X, Y, x0, y0, x1, y1) => ((x1 - x0) * (Y - y0) - (y1 - y0) * (X - x0)) / Math.hypot(x1 - x0, y1 - y0);
  const orient = Math.sign(edge(Gx, Gy, Sx, Sy, Ix, Iy));
  const bladeSd = (X, Y) => {
    const e = Math.max(-orient * edge(X, Y, Sx, Sy, Ix, Iy), -orient * edge(X, Y, Ix, Iy, Gx, Gy), -orient * edge(X, Y, Gx, Gy, Sx, Sy));
    if (e <= 0) return e;
    return Math.min(segDist(X, Y, Sx, Sy, Ix, Iy), segDist(X, Y, Ix, Iy, Gx, Gy), segDist(X, Y, Gx, Gy, Sx, Sy));
  };
  const vert = [];
  for (let k = 0; k < VERTEBRAE; k++) {
    // the spine is on the axis: its draws are the same for both sides (no seam on a board that is not mirrored)
    const y = 0.035 + k * (1.0 - 0.035) / (VERTEBRAE - 1) + 0.004 * (2 * seedRandom(noiseRefs.noiseFine, 720 + k) - 1);
    const amp = k === 0 ? 0.06 : k < 12 ? 0.042 - 0.0012 * k : 0.024; // C7, thoracic, lumbar
    vert.push({ y, amp, wy: k < 12 ? 0.015 : 0.019 });
  }

  // ── 1. skeleton ──
  const skel = new Float32Array(N), thickSkin = new Float32Array(N);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const [ax, yb] = warp.inv(i * cellAx, j * cellYb);
    const X = ax * a2;
    // the torso's half width: full at the shoulders, narrowest at the waist, a little wider over the hips
    const halfW = 0.97 - 0.22 * waist * gauss(yb - 0.76, 0.16) + 0.03 * sstep(0.9, 1.05, yb);
    let s = -0.09 * sstep(halfW - 0.18, halfW + 0.06, ax);                // the flank falls away: the waist narrows
    s += 0.055 * hump * gauss(X, 0.20) * gauss(yb - 0.22, 0.13);          // the rounded old upper back
    const e = 1 - (ax * ax) / 1.1 - ((yb - 0.38) / 0.40) ** 2;
    s += 0.05 * sstep(-0.1, 0.4, e);                                       // the rib cage's volume
    const sd = bladeSd(X, yb), inBlade = sstep(0.03, -0.02, sd), dome = sstep(0.02, -0.045, sd);
    // the ribs: bands out from the spine, faint under the blade
    const ribMask = sstep(0.07, 0.16, ax) * sstep(-0.08, 0.2, e) * (1 - 0.85 * inBlade) * (1 - sstep(0.93, 1.02, ax));
    if (ribMask > 0) {
      let rb = 0;
      for (let k = 0; k < BACK_RIBS.n; k++) rb = Math.max(rb, ribShow[k] * gauss(ribDist(k, ax, yb), ribW[k]));
      s += (0.06 * rb - 0.028) * ribMask;
    }
    // the spine: spinous processes on a low ridge (thoracic), sunk between the erectors low down
    let sp = 0;
    for (const q of vert) sp = Math.max(sp, q.amp * gauss(yb - q.y, q.wy));
    s += sp * gauss(X, 0.010) + 0.018 * gauss(X, 0.016) * (1 - sstep(0.55, 0.7, yb));
    s -= 0.03 * gauss(X, 0.035) * sstep(0.5, 0.68, yb) * (1 - sstep(0.95, 1.05, yb)); // the lumbar groove
    // the blade: a raised plate, its medial border lifted (winging), the lateral border a rounded edge
    s += 0.035 * inBlade + 0.07 * dome;                                    // a plate that domes a little
    const dMed = segDist(X, yb, Sx, Sy, Ix, Iy);
    s += 0.034 * wing * gauss(dMed, 0.013) + 0.016 * gauss(segDist(X, yb, Ix, Iy, Gx, Gy), 0.018);
    s += 0.02 * wing * gauss(Math.hypot(X - Ix, yb - Iy), 0.016);        // the inferior angle juts
    // the hollow between the border and the spine (the rhomboids sunk in)
    s -= 0.025 * gauss(segDist(X + 0.035, yb, Sx, Sy, Ix, Iy), 0.022) * sstep(-0.005, 0.01, sd) * (X < Ix ? 1 : 0.4);
    // the scapular spine to the acromion, the fossa above it
    s += 0.05 * gauss(segDist(X, yb, Mx, My, Ax, Ay), 0.011);
    s -= 0.028 * gauss(segDist(X, yb + 0.04, Mx, My, Ax, Ay), 0.018) * band(ax, 0.3, 0.85, 0.08);
    s += 0.04 * gauss(Math.hypot(X - Ax, yb - Ay), 0.02);                 // the acromion
    // the posterior iliac crest, its dimples, the sacrum
    const crest = Math.min(segDist(X, yb, 0.20 * a2, 0.925, 0.50 * a2, 0.865), segDist(X, yb, 0.50 * a2, 0.865, 0.92 * a2, 0.885));
    s += 0.04 * gauss(crest, 0.014) + 0.015 * gauss(crest, 0.045);
    s -= 0.04 * gauss(Math.hypot(X - 0.19 * a2, yb - 0.945), 0.014);      // the dimples
    s += 0.022 * gauss(X, 0.05) * band(yb, 0.9, 1.05, 0.04);              // the sacrum
    skel[j * W + i] = s;
    // skin thickness, 0..1: least over the spine and the blades, most at the waist and the lower back's sides
    const t = 0.2 - 0.16 * gauss(X, 0.015) - 0.1 * inBlade + 0.4 * sstep(0.62, 0.85, yb) * sstep(0.3, 0.8, ax);
    thickSkin[j * W + i] = clamp01(t);
  }

  // ── 2. muscles ──
  const { muscles, grooveField, fibres } = muscleField(BACK_MUSCLES, { v, warp, a2, droop: 0, W, H });

  // ── 3. skin ──
  const { body, blurS, blurL } = drapeBody(skel, muscles, grooveField, W, H);
  const nFolds = Math.floor(v('folds'));
  const flank = [];
  for (let k = 0; k < nFolds; k++) flank.push({
    y: 0.70 + (0.18 * (k + 0.5 + 0.6 * (rnd(730 + k) - 0.5))) / nFolds,
    curve: (rnd(740 + k) - 0.3) * 0.05, ph: 6.283 * rnd(750 + k), start: 0.28 + 0.25 * rnd(760 + k), amp: 0.010 + 0.008 * rnd(770 + k),
  });
  const armpit = [0, 1, 2].map((k) => ({ x0: 0.78 + 0.04 * k, y0: 0.30 + 0.025 * k, x1: 0.90 + 0.035 * k, y1: 0.25 + 0.02 * k, amp: 0.009 - 0.002 * k }));
  const nf = noiseRefs.noiseFine;
  const skin = new Float32Array(N);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const c = j * W + i;
    const [ax, yb] = warp.inv(i * cellAx, j * cellYb);
    const X = ax * a2;
    let s = lerp(blurS[c], blurL[c], thickSkin[c]);
    for (const q of flank) {                                                // loose folds across the flank and lower back
      const ly = q.y - q.curve * ax * ax + 0.004 * Math.sin(ax * 11 + q.ph);
      s += q.amp * sstep(q.start, q.start + 0.15, ax) * (0.7 + 0.3 * Math.sin(ax * 6 + q.ph)) * crease(yb - ly, 0.006);
    }
    for (const q of armpit) s += q.amp * (-gauss(segDist(X, yb, q.x0 * a2, q.y0, q.x1 * a2, q.y1), 0.005) + 0.35 * gauss(segDist(X, yb, q.x0 * a2, q.y0, q.x1 * a2, q.y1), 0.014));
    const crepe = sstep(0.6, 0.72, yb) + 0.6 * (1 - sstep(0.04, 0.1, yb));
    s += 0.0035 * crepe * nf.noise2(X * 16 + 517.3, yb * 95 + 29.1);       // fine crepe, along the body
    s -= 0.03 * gauss(X, 0.008) * sstep(0.95, 1.0, yb);                     // the top of the cleft
    skin[c] = s;
  }
  return { W, H, a2, skel, body, skin, fibres, fit };
}

/** Back's sides (anatomy.js ANATOMY_TYPES). */
export const backSides = bodySides(buildBack, BACK_ANCHOR);
