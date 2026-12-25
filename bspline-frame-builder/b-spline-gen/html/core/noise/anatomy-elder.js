/**
 * anatomy-elder.js -- the Old female body for the Anatomy post-process (core/noise/anatomy.js ANATOMY_TYPES): an
 * elderly woman's thin, bony torso from the front (PROTOTYPE, Fred 2026-12-25: "old female chest, bony"), sculptural
 * like a classical life-study carving. Built from Gaunt's blocks (anatomy-gaunt.js: ribCurves, muscleField, drapeBody,
 * bodySides -> seedFit + reliefGrids); only its own tables and the per-cell skeleton / skin detail live here.
 *
 * Frame: as Gaunt's (ax 0 on the axis .. 1 at the board's side, yb 0 top .. 1 bottom; board heights X).
 *   1. SKELETON: prominent S-curved clavicles with deep hollows above and below, a deep jugular notch, a prominent
 *      sternum with its angle, the upper ribs showing across the chest above the breasts and the lower ribs at the
 *      flank (ELDER_RIBS, hidden under the breasts), the costal arch, the iliac crest; a thin neck base (the neck column
 *      narrow, the shoulders falling away beside it).
 *   2. MUSCLES (ELDER_MUSCLES): strong neck cords (sternocleidomastoid) to the notch, a thin flat pec and deltoid, a
 *      faint oblique and rectus. No serratus.
 *   3. BREASTS: small, soft and low; a long flat upper slope and a fuller, rounded lower pole that rests on a soft fold
 *      (per seed: size, how low, how far apart). Kept small and modest, as a sculpted study.
 *   4. SKIN: thin over the bones, soft at the breasts and the lower belly; fine vertical lines on the breastbone, rings
 *      on the neck, a few soft belly creases, fine crepe on the chest and neck, the navel.
 *   5. VARIATION per seed (ELDER_VARY); a board that is not mirrored builds its two sides apart.
 *   6. SEED FIT (ELDER_ANCHOR): the found 'pec' hill sets where the breasts sit, the found ab hill the belly.
 */
import { sstep, gauss, seedRandom, segDist } from './anatomy-fit.js';
import { anatomyControls } from './anatomy.js'; // the body sliders (read at build time only: anatomy.js imports this module)
import { ANATOMY_GRID, ribCurves, muscleField, drapeBody, bodySides, makeWarp, band, crease, lerp, clamp01 } from './anatomy-gaunt.js';

/** The ribs from the front: as Gaunt's, the upper ones showing as much as the lower (a bony chest). */
export const ELDER_RIBS = Object.freeze({ n: 10, y0: 0.165, dy: 0.064, w0: 0.0095, dw: 0.0010, faint: 0.85, bow: 0.03, wrap: 0.07, jitter: [0.3, 0.12], rise: 0.2, lift: 0.6 });
/** Where the found hills move the frame: the breasts' middle (default yb) and its reach; the belly. */
export const ELDER_ANCHOR = Object.freeze({ pec: 0.48, pecRange: [0.40, 0.56], belly: 0.62, bellyMin: 0.6 });

const ELDER_MUSCLES = Object.freeze([
  { name: 'sternocleidomastoid, sternal head', origin: [[0.035, 0.10], [0.06, 0.10]], insertion: [[0.26, -0.08], [0.28, -0.08]], bow: 0.02, thick: 0.06, order: 5, tendon: [0.25, 0.05], tendonH: 0.85, size: 'scmSize' },
  { name: 'sternocleidomastoid, clavicular head', origin: [[0.09, 0.096], [0.17, 0.092]], insertion: [[0.29, -0.08], [0.31, -0.07]], bow: -0.02, thick: 0.03, order: 4, tendon: [0.1, 0.05], tendonH: 0.4, size: 'scmSize' },
  { name: 'pec major, clavicular head (thin)', origin: [[0.06, 0.13], [0.40, 0.11]], insertion: [[0.90, 0.24], [0.92, 0.27]], bow: -0.04, thick: 0.014, order: 3, tendon: [0.04, 0.25], size: 'pecSize' },
  { name: 'pec major, sternal head (thin)', origin: [[0.045, 0.15], [0.045, 0.32]], insertion: [[0.92, 0.26], [0.94, 0.31]], twist: true, bow: 0.04, thick: 0.014, order: 3, tendon: [0.03, 0.25], size: 'pecSize' },
  { name: 'deltoid, anterior head', origin: [[0.64, 0.10], [0.84, 0.085]], insertion: [[1.00, 0.40], [1.01, 0.41]], bow: 0.08, thick: 0.03, order: 4, tendon: [0.04, 0.2], size: 'deltSize' },
  { name: 'deltoid, lateral head', origin: [[0.84, 0.085], [0.96, 0.10]], insertion: [[1.01, 0.41], [1.02, 0.42]], bow: 0.05, thick: 0.03, order: 4, tendon: [0.04, 0.2], size: 'deltSize' },
  { name: 'external oblique (faint)', origin: [[0.68, 0.50], [0.74, 0.70], [0.84, 0.84]], insertion: [[0.40, 0.62], [0.47, 0.90], [0.75, 0.97]], bow: 0.03, thick: 0.010, order: 2, tendon: [0.1, 0.3], size: 'bellySize' },
  { name: 'rectus abdominis (faint)', origin: [[0.03, 1.05], [0.20, 1.05]], insertion: [[0.03, 0.45], [0.32, 0.48]], bow: 0.0, thick: 0.009, order: 1.5, tendon: [0.03, 0.03], size: 'bellySize' },
]);

/** Per-seed draws: [salt, lo, hi] (salts apart from Gaunt's and Back's). */
const ELDER_VARY = {
  scmSize: [801, 0.9, 1.35],
  pecSize: [802, 0.8, 1.2],
  deltSize: [803, 0.8, 1.2],
  bellySize: [804, 0.8, 1.2],
  ribsShown: [805, 4, 7.99],      // floored: how many of the lower ribs show fully (the upper ones show anyway)
  ribDrop: [806, 0.10, 0.18],
  breast: [807, 0.8, 1.2],        // size
  low: [808, 0.0, 0.05],          // how far the breasts hang
  apart: [809, 0.47, 0.57],       // how far from the axis (ax)
  navel: [810, 0.72, 0.78],
  creases: [811, 2, 4.99],        // floored: soft belly creases
  lines: [812, 3, 5.99],          // floored: fine lines on the breastbone
};

const ELDER_ON_AXIS = new Set(['scmSize', 'pecSize', 'bellySize', 'creases', 'navel']); // their parts start at or cross the midline

/** Build the Old female body for one board side (exported for the evidence sheets). -> { W, H, a2, skel, body, skin,
 *  fibres, fit } */
export function buildElder(params, noiseRefs, aspect, side, fit) {
  const a2 = aspect / 2;
  const W = ANATOMY_GRID.nx + 1, H = ANATOMY_GRID.ny + 1, N = W * H;
  const rnd = (salt) => seedRandom(noiseRefs.noiseFine, salt + 37 * side);
  // a draw for a part that meets the axis is the same on both sides (no seam on a board that is not mirrored)
  const v = (name) => { const [salt, lo, hi] = ELDER_VARY[name]; return lo + (ELDER_ON_AXIS.has(name) ? seedRandom(noiseRefs.noiseFine, salt) : rnd(salt)) * (hi - lo); };
  const K = anatomyControls(params); // the body sliders (anatomy.js ANATOMY_CONTROLS): 1 / 0 = today's body bit for bit
  const warp = makeWarp(fit, K);     // (the offsets move the frame)
  const cellAx = 1 / ANATOMY_GRID.nx, cellYb = 1 / ANATOMY_GRID.ny;
  const dax = (a, b) => (a - b) * a2;
  const { ribW, ribShow, ribDist } = ribCurves(ELDER_RIBS, rnd, Math.floor(v('ribsShown')), v('ribDrop'), a2, K.ribAngle);
  const navel = v('navel');
  // the breast: centre (ax, yb), radii in board heights (wide, a long upper slope, a short full lower pole)
  const bs = v('breast'), bCx = v('apart'), bCy = 0.48 + v('low');
  const bRx = 0.105 * bs, bRu = 0.17 * bs, bRd = 0.065 * bs, bAmp = 0.085 * bs;
  // its height (0..1) at (X, yb); grow: its radii times this, pw: the profile's power (soft: the wide zone it hides)
  const breastAt = (X, yb, grow = 1, pw = 2.2) => {
    const dx = X - bCx * a2 - 0.25 * Math.max(0, yb - bCy), dy = yb - bCy; // the lower pole sits a little outward
    const r2 = ((dx / bRx) ** 2 + (dy / (dy < 0 ? bRu : bRd)) ** 2) / (grow * grow);
    return r2 < 1 ? Math.pow(1 - r2, pw) : 0;
  };

  // ── 1. skeleton (and the breasts, which the skin drapes like the rest) ──
  const skel = new Float32Array(N), thickSkin = new Float32Array(N), soft = new Float32Array(N);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const [ax, yb] = warp.inv(i * cellAx, j * cellYb);
    const X = ax * a2;
    const clavY = 0.11 - 0.035 * ax + 0.013 * Math.sin(ax * 7.4);
    const marginY = 0.46 + 0.26 * Math.pow(ax, 0.85);
    const below = sstep(marginY - 0.012, marginY + 0.03, yb);
    const e = 1 - (ax * ax) / 1.08 - ((yb - 0.37) / 0.37) ** 2;
    const b = breastAt(X, yb);
    const hide = breastAt(X, yb, 1.5, 1.5);
    soft[j * W + i] = hide;
    let s = 0.10 * sstep(-0.1, 0.5, e) * (1 - 0.85 * below);
    // a thin neck base: beside the neck column, above the clavicle, the shoulders fall away
    s -= 0.05 * sstep(0.2, 0.36, ax) * (1 - sstep(clavY - 0.07, clavY - 0.01, yb));
    // the ribs: the upper ones across the chest too, hidden under the breast
    const ribMask = (0.5 + 0.5 * sstep(0.1, 0.25, ax)) * sstep(0.03, 0.07, ax) * (1 - below) * sstep(clavY + 0.025, clavY + 0.06, yb) * (1 - sstep(0.93, 1.02, ax)) * (1 - 0.9 * hide);
    if (ribMask > 0) {
      let rb = 0;
      for (let k = 0; k < ELDER_RIBS.n; k++) rb = Math.max(rb, ribShow[k] * gauss(ribDist(k, ax, yb), ribW[k]));
      s += (0.06 * rb - 0.028) * ribMask * K.ribs;
    }
    s += 0.028 * gauss(yb - marginY, 0.011) * band(ax, 0.02, 0.92, 0.08) * (1 - 0.8 * hide) * K.ribs;
    s += 0.042 * gauss(X, 0.014) * band(yb, 0.10, 0.46, 0.03);            // sternum, prominent
    s += 0.016 * gauss(X, 0.022) * gauss(yb - 0.175, 0.011);               // the sternal angle
    s += 0.018 * gauss(X, 0.008) * gauss(yb - 0.47, 0.012);                // the xiphoid
    s -= 0.075 * gauss(X, 0.022) * gauss(yb - 0.09, 0.02);                 // the jugular notch, deep
    s += 0.085 * gauss(yb - clavY, 0.0095) * band(ax, 0.04, 0.93, 0.05);  // clavicles, prominent
    s += 0.045 * gauss(dax(ax, 0.09), 0.015) * gauss(yb - clavY, 0.013);  // the clavicle's sternal end
    s -= 0.07 * gauss(yb - (clavY - 0.045), 0.02) * band(ax, 0.14, 0.78, 0.12);   // the deep hollow above it
    s -= 0.045 * gauss(yb - (clavY + 0.035), 0.014) * band(ax, 0.35, 0.86, 0.1);  // and below it
    s += 0.04 * gauss(Math.hypot(dax(ax, 0.93), yb - 0.09), 0.02);        // the acromion
    const crest = Math.min(segDist(X, yb, 0.58 * a2, 0.99, 0.76 * a2, 0.91), segDist(X, yb, 0.76 * a2, 0.91, 0.98 * a2, 0.87));
    s += 0.05 * gauss(crest, 0.016) + 0.015 * gauss(crest, 0.05);          // the iliac crest
    s -= 0.03 * sstep(marginY, marginY + 0.08, yb) * (1 - sstep(0.86, 0.98, yb)) * (1 - 0.4 * ax) * K.abdomen;
    // the breast: small and soft, low; it rests on a fold
    s += bAmp * b;
    skel[j * W + i] = s;
    const t = 0.2 - 0.16 * gauss(X, 0.02) * (1 - sstep(0.42, 0.5, yb)) - 0.16 * gauss(yb - clavY, 0.02)
      + 0.5 * hide + 0.4 * sstep(0.68, 0.9, yb) * (1 - 0.6 * ax);
    thickSkin[j * W + i] = clamp01(t * K.softTissue);
  }

  // ── 2. muscles ──
  const { muscles, grooveField, fibres } = muscleField(ELDER_MUSCLES, { v, warp, a2, droop: 0, W, H });
  // the breast lies over the pec: the muscles sink under it
  for (let c = 0; c < N; c++) muscles[c] *= 1 - 0.7 * soft[c];
  if (K.softTissue !== 1) for (let c = 0; c < N; c++) muscles[c] *= K.softTissue;

  // ── 3. skin ──
  const { blurS, blurL, body } = drapeBody(skel, muscles, grooveField, W, H);
  const nCreases = Math.floor(v('creases')), nLines = Math.floor(v('lines'));
  const belly = [];
  const r0 = (salt) => seedRandom(noiseRefs.noiseFine, salt); // the creases cross the axis: one draw for both sides
  for (let k = 0; k < nCreases; k++) belly.push({
    y: 0.62 + (0.3 * (k + 0.5 + 0.6 * (r0(830 + k) - 0.5))) / nCreases,
    curve: (r0(840 + k) - 0.4) * 0.05, ph: 6.283 * r0(850 + k), end: 0.45 + 0.35 * rnd(860 + k), amp: 0.007 + 0.006 * r0(870 + k),
  });
  // fine lines on the breastbone, fanning a little down and out from the sternum
  const lines = [];
  for (let k = 0; k < nLines; k++) {
    const x0 = 0.03 + 0.05 * (k + rnd(880 + k)) / nLines, y0 = 0.2 + 0.06 * rnd(890 + k);
    lines.push({ x0, y0, x1: x0 + 0.04 + 0.05 * rnd(900 + k), y1: y0 + 0.12 + 0.08 * rnd(910 + k), amp: 0.004 + 0.003 * rnd(920 + k) });
  }
  const nf = noiseRefs.noiseFine;
  const skin = new Float32Array(N);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const c = j * W + i;
    const [ax, yb] = warp.inv(i * cellAx, j * cellYb);
    const X = ax * a2;
    let s = lerp(blurS[c], blurL[c], thickSkin[c]);
    // the soft fold the breast rests on: a crease along its lower edge, a little outward
    const dxB = X - bCx * a2 - 0.25 * Math.max(0, yb - bCy), foldY = bCy + bRd * Math.sqrt(Math.max(0, 1 - (dxB / (bRx * 1.05)) ** 2));
    s += 0.025 * (1 - sstep(0.85, 1.05, Math.abs(dxB) / bRx)) * crease(yb - foldY - 0.004, 0.006);
    for (const q of lines) s += K.skinDetail * q.amp * (1 - soft[c]) * crease(segDist(X, yb, q.x0 * a2, q.y0, q.x1 * a2, q.y1), 0.0035);
    for (let k = 0; k < 3; k++) {                                           // neck rings
      const ly = 0.015 + 0.022 * k + 0.004 * Math.sin(ax * 9 + k);
      s += K.skinDetail * 0.008 * (1 - sstep(0.18, 0.3, ax)) * crease(yb - ly, 0.004);
    }
    for (const q of belly) {
      const ly = q.y + q.curve * ax * ax + 0.004 * Math.sin(ax * 10 + q.ph);
      s += K.skinDetail * q.amp * (1 - sstep(q.end - 0.15, q.end, ax)) * crease(yb - ly, 0.006);
    }
    const crepe = (1 - sstep(0.30, 0.42, yb)) + sstep(0.62, 0.74, yb) * (1 - sstep(0.97, 1.0, yb));
    s += K.skinDetail * 0.0035 * crepe * nf.noise2(X * 16 + 143.9, yb * 95 + 811.3);
    s -= K.abdomen * 0.03 * gauss(Math.hypot(X, yb - navel), 0.011);                    // the navel
    s += K.abdomen * 0.01 * gauss(Math.hypot(X, yb - navel + 0.02), 0.012);
    skin[c] = s;
  }
  return { W, H, a2, skel, body, skin, fibres, fit, breast: { size: bs, cx: bCx, cy: bCy } }; // breast: this side's draws (evidence + tests)
}

/** Old female's sides (anatomy.js ANATOMY_TYPES). */
export const elderSides = bodySides(buildElder, ELDER_ANCHOR);
