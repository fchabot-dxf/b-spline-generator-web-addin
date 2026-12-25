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
import { anatomyControls } from './anatomy.js'; // the body sliders (read at build time only: anatomy.js imports this module)
import { ANATOMY_GRID, ribCurves, muscleField, drapeBody, bodySides, makeWarp, band, crease, lerp, clamp01 } from './anatomy-gaunt.js';

/** The ribs from behind: they leave the spine (ax 0), rise a little over the rib angle, then fall steeply to the side. */
export const BACK_RIBS = Object.freeze({ n: 10, y0: 0.10, dy: 0.062, w0: 0.010, dw: 0.0010, faint: 0.55, bow: 0.03, wrap: 0.06, jitter: [0.3, 0.12], rise: 0.35, lift: 0.5 });
/** Where the found hills move the frame: the blade's middle (default yb) and its reach; the lower back. */
export const BACK_ANCHOR = Object.freeze({ pec: 0.28, pecRange: [0.20, 0.40], belly: 0.62, bellyMin: 0.52 });

/** Thin back muscles (rows as anatomy-gaunt.js MUSCLES; 'deltoid...' follows the found shoulder). */
const BACK_MUSCLES = Object.freeze([
  { name: 'trapezius, upper', origin: [[0.02, -0.10], [0.05, 0.03]], insertion: [[0.62, 0.115], [0.90, 0.10]], bow: 0.04, thick: 0.022, order: 3, tendon: [0.05, 0.25], size: 'trapSize' },
  { name: 'trapezius, middle', origin: [[0.02, 0.05], [0.02, 0.27]], insertion: [[0.42, 0.19], [0.84, 0.13]], bow: 0.0, thick: 0.010, order: 2.6, tendon: [0.22, 0.08], size: 'trapSize' },
  { name: 'trapezius, lower', origin: [[0.02, 0.30], [0.02, 0.62]], insertion: [[0.36, 0.20], [0.40, 0.205]], bow: -0.02, thick: 0.009, order: 2.5, tendon: [0.15, 0.2], size: 'trapSize', steps: 70 },
  { name: 'deltoid, posterior head', origin: [[0.70, 0.135], [0.95, 0.11]], insertion: [[1.00, 0.38], [1.01, 0.39]], bow: 0.05, thick: 0.034, order: 4, tendon: [0.04, 0.2], size: 'deltSize' },
  { name: 'infraspinatus', origin: [[0.40, 0.26], [0.43, 0.42]], insertion: [[0.88, 0.22], [0.90, 0.24]], bow: 0.02, thick: 0.014, order: 1.5, tendon: [0.03, 0.3], size: 'cuffSize' },
  { name: 'teres major', origin: [[0.44, 0.45], [0.49, 0.48]], insertion: [[0.86, 0.29], [0.88, 0.31]], bow: -0.03, thick: 0.020, order: 2, tendon: [0.05, 0.3], size: 'cuffSize' },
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

/** The shoulder blade from behind (Fred 2026-12-25: "Shape of [the shoulder blade] is weird"): a flat, slightly curved
 *  triangle. outline: its corners, convex, in (ax, yb) -- superior angle, the superior border, the glenoid (armpit), the
 *  inferior angle, the medial border's foot -- inset by round (board heights), so every corner comes out rounded:
 *  a long, near-vertical medial border ~0.1 board heights from the spine, a rounded lower tip, the lateral border up
 *  and out to the armpit. spine: the scapular spine, from its root on the medial border (a little triangle) up and
 *  out to the acromion. */
export const BACK_BLADE_SHAPE = Object.freeze({
  outline: [[0.41, 0.125], [0.62, 0.135], [0.82, 0.19], [0.47, 0.465], [0.42, 0.40]],
  round: 0.025,
  root: [0.36, 0.20], acromion: [0.92, 0.12],
});
/** The blade's profile (rows = the variants Fred compares; BACK_BLADE_DEFAULT is used unless params.backBlade names
 *  another -- a prototype key). All heights in the skeleton's units, widths in board heights:
 *   soft: the edge's half-width (a soft shadow, never a cut line); inner: how far in the plate reaches full height;
 *   plate / dome: its height and its gentle curve; wing / wingReach: the medial border lifted, and how far in the lift
 *   runs; tip: the inferior angle lifted; shadow: the soft hollow just outside the lifted border and tip; rim: the thick
 *   lateral border; ridge / ridgeW: the scapular spine's height and width (wider at its root); fossa: the hollow above
 *   it; acromion: the shoulder tip; ribHide: how much the plate hides the ribs under it. */
export const BACK_BLADES = Object.freeze({
  A: Object.freeze({ label: 'anatomical, moderate wing', soft: 0.022, inner: 0.02, plate: 0.035, dome: 0.02, wing: 0.03, wingReach: 0.03, tip: 0.02, shadow: 0.022, rim: 0.024, ridge: 0.058, ridgeW: 0.013, fossa: 0.02, acromion: 0.035, ribHide: 0.85 }),
  B: Object.freeze({ label: 'stronger wing, the medial border lifted', soft: 0.022, inner: 0.02, plate: 0.035, dome: 0.02, wing: 0.06, wingReach: 0.025, tip: 0.035, shadow: 0.04, rim: 0.024, ridge: 0.058, ridgeW: 0.013, fossa: 0.02, acromion: 0.035, ribHide: 0.85 }),
  C: Object.freeze({ label: 'soft: the ridge and the medial border, the plate blended in', soft: 0.04, inner: 0.04, plate: 0.012, dome: 0.015, wing: 0.03, wingReach: 0.02, tip: 0.012, shadow: 0.014, rim: 0.01, ridge: 0.062, ridgeW: 0.015, fossa: 0.012, acromion: 0.035, ribHide: 0.5 }),
});
export const BACK_BLADE_DEFAULT = 'A';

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
  const K = anatomyControls(params); // the body sliders (anatomy.js ANATOMY_CONTROLS): 1 / 0 = today's body bit for bit
  const { ribW, ribShow, ribDist } = ribCurves(BACK_RIBS, rnd, ribsShown, v('ribDrop'), a2, K.ribAngle);
  const bY = v('bladeY'), bX = v('bladeX'), wing = v('wing'), waist = v('waist');
  const hump = v('hump');
  // the blade (BACK_BLADE_SHAPE, moved by the seed's draws), in board heights (X, yb)
  const bl = BACK_BLADES[params.backBlade] || BACK_BLADES[BACK_BLADE_DEFAULT], shape = BACK_BLADE_SHAPE, R0 = shape.round;
  const poly = shape.outline.map(([x, y], k) => [(x + bX) * a2, y + bY * (k === 2 ? 0.5 : 1)]); // the glenoid moves half as far
  const area = poly.reduce((acc, p, k) => { const q = poly[(k + 1) % poly.length]; return acc + p[0] * q[1] - q[0] * p[1]; }, 0);
  // the signed distance (- inside) to the inset outline, less the rounding: a convex outline with rounded corners
  const bladeSd = (X, Y) => {
    let e = -Infinity, d = Infinity;
    for (let k = 0; k < poly.length; k++) {
      const [x0, y0] = poly[k], [x1, y1] = poly[(k + 1) % poly.length];
      e = Math.max(e, -Math.sign(area) * ((x1 - x0) * (Y - y0) - (y1 - y0) * (X - x0)) / Math.hypot(x1 - x0, y1 - y0));
      d = Math.min(d, segDist(X, Y, x0, y0, x1, y1));
    }
    return (e <= 0 ? e : d) - R0;
  };
  const [Sx, Sy] = poly[0], [Gx, Gy] = poly[2], [Ix, Iy] = poly[3], [Fx, Fy] = poly[4]; // superior angle, glenoid, inferior angle, medial foot
  const Cx = poly.reduce((acc, p) => acc + p[0], 0) / poly.length;
  const Rx = (shape.root[0] + bX) * a2, Ry = shape.root[1] + bY;
  const Ax = (shape.acromion[0] + warp.shoulder.dax) * a2, Ay = shape.acromion[1] + warp.shoulder.dyb;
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
    const sd = bladeSd(X, yb), inBlade = sstep(bl.soft, -bl.soft, sd);
    // the ribs: bands out from the spine, faint under the blade
    const ribMask = sstep(0.07, 0.16, ax) * sstep(-0.08, 0.2, e) * (1 - bl.ribHide * inBlade) * (1 - sstep(0.93, 1.02, ax));
    if (ribMask > 0) {
      let rb = 0;
      for (let k = 0; k < BACK_RIBS.n; k++) rb = Math.max(rb, ribShow[k] * gauss(ribDist(k, ax, yb), ribW[k]));
      s += (0.06 * rb - 0.028) * ribMask * K.ribs;
    }
    // the spine: spinous processes on a low ridge (thoracic), sunk between the erectors low down
    let sp = 0;
    for (const q of vert) sp = Math.max(sp, q.amp * gauss(yb - q.y, q.wy));
    s += sp * gauss(X, 0.010) + 0.018 * gauss(X, 0.016) * (1 - sstep(0.55, 0.7, yb));
    s -= 0.03 * gauss(X, 0.035) * sstep(0.5, 0.68, yb) * (1 - sstep(0.95, 1.05, yb)) * K.abdomen; // the lumbar groove (Abdomen)
    // the blade (BACK_BLADES row): a plate with soft edges that domes a little; the medial border and the inferior angle
    // lifted (winging, per seed), a soft shadow just outside them; the lateral border thick; every edge a soft shadow
    s += bl.plate * sstep(bl.soft, -bl.inner, sd) + bl.dome * sstep(0, -0.07, sd);
    const dMed = Math.max(0, segDist(X, yb, Sx, Sy, Fx, Fy) - R0), dTip = Math.max(0, Math.hypot(X - Ix, yb - Iy) - R0);
    s += wing * inBlade * (bl.wing * gauss(dMed, bl.wingReach) + bl.tip * gauss(dTip, 0.03));
    const medialSide = sstep(Cx, Cx - 0.05, X) + 0.6 * gauss(dTip, 0.05);
    s -= bl.shadow * wing * Math.min(1, medialSide) * gauss(sd - 0.018, 0.016);
    s += bl.rim * gauss(sd + 0.012, 0.013) * gauss(Math.max(0, segDist(X, yb, Ix, Iy, Gx, Gy) - R0), 0.02);
    // the scapular spine: from its root on the medial border up and out to the acromion, rising and narrowing as it goes
    {
      const dx = Ax - Rx, dy = Ay - Ry, t = Math.max(0, Math.min(1, ((X - Rx) * dx + (yb - Ry) * dy) / (dx * dx + dy * dy)));
      const d = Math.hypot(X - (Rx + t * dx), yb - (Ry + t * dy)), w = bl.ridgeW * (1 + 1.2 * (1 - t) * (1 - t));
      s += bl.ridge * (0.55 + 0.45 * t) * gauss(d, w);
      s -= bl.fossa * gauss(Math.hypot(X - (Rx + t * dx), yb + 0.04 - (Ry + t * dy)), 0.02) * inBlade;  // the fossa above it
    }
    s += bl.acromion * gauss(Math.hypot(X - Ax, yb - Ay), 0.02);          // the acromion
    // the posterior iliac crest, its dimples, the sacrum
    const crest = Math.min(segDist(X, yb, 0.20 * a2, 0.925, 0.50 * a2, 0.865), segDist(X, yb, 0.50 * a2, 0.865, 0.92 * a2, 0.885));
    s += 0.04 * gauss(crest, 0.014) + 0.015 * gauss(crest, 0.045);
    s -= 0.04 * gauss(Math.hypot(X - 0.19 * a2, yb - 0.945), 0.014) * K.abdomen; // the dimples (Abdomen)
    s += 0.022 * gauss(X, 0.05) * band(yb, 0.9, 1.05, 0.04);              // the sacrum
    skel[j * W + i] = s;
    // skin thickness, 0..1: least over the spine and the blades, most at the waist and the lower back's sides
    const t = 0.2 - 0.16 * gauss(X, 0.015) - 0.1 * inBlade + 0.4 * sstep(0.62, 0.85, yb) * sstep(0.3, 0.8, ax);
    thickSkin[j * W + i] = clamp01(t * K.softTissue);
  }

  // ── 2. muscles ──
  const { muscles, grooveField, fibres } = muscleField(BACK_MUSCLES, { v, warp, a2, droop: 0, W, H });
  if (K.softTissue !== 1) for (let c = 0; c < N; c++) muscles[c] *= K.softTissue;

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
      s += K.skinDetail * q.amp * sstep(q.start, q.start + 0.15, ax) * (0.7 + 0.3 * Math.sin(ax * 6 + q.ph)) * crease(yb - ly, 0.006);
    }
    for (const q of armpit) s += K.skinDetail * q.amp * (-gauss(segDist(X, yb, q.x0 * a2, q.y0, q.x1 * a2, q.y1), 0.005) + 0.35 * gauss(segDist(X, yb, q.x0 * a2, q.y0, q.x1 * a2, q.y1), 0.014));
    const crepe = sstep(0.6, 0.72, yb) + 0.6 * (1 - sstep(0.04, 0.1, yb));
    s += K.skinDetail * 0.0035 * crepe * nf.noise2(X * 16 + 517.3, yb * 95 + 29.1);       // fine crepe, along the body
    s -= 0.03 * gauss(X, 0.008) * sstep(0.95, 1.0, yb);                     // the top of the cleft
    skin[c] = s;
  }
  return { W, H, a2, skel, body, skin, fibres, fit };
}

/** Back's sides (anatomy.js ANATOMY_TYPES). */
export const backSides = bodySides(buildBack, BACK_ANCHOR);
