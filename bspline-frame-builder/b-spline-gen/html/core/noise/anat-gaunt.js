/**
 * Anatomical: Gaunt -- a layered anatomy model of a skinny, older torso (skeleton -> thin muscles from fibres -> thin,
 * draped skin with age creases), fitted to the seed's own hills and blended into the normal noise map. PROTOTYPE
 * (Fred 2026-12-23: "your body parts are too generic, can you think of a way to algoritmicaly make complex anatomy";
 * then "dont want muscular, skinny and old rather").
 *
 * Frame: the half torso, ax = 0 on the axis .. 1 at the board's side, yb = 0 top .. 1 bottom (front view). Distances
 * are in board heights (dX = dax * aspect / 2). Built once per heightmap on a grid (GRID_NX x GRID_NY over ax 0..1,
 * yb 0..1), then each sample reads the grid.
 *
 *   1. SKELETON (dominant): the rib cage, its ribs as bands with intercostal hollows between (how many show: per seed),
 *      the costal arch, the sternum with its angle and the xiphoid, the jugular notch, S-curved clavicles with the deep
 *      hollows above and below them, the acromion, a sharp iliac crest; the belly sinks between the arch and the crest.
 *   2. MUSCLES (the MUSCLES table), thin and flat: each muscle is an origin polyline and an insertion polyline. Fibres
 *      run from a point on the origin to the matching point on the insertion (a bowed curve; 'twist' crosses them, as
 *      the sternal pec does; 'sag' lets the lower fibres droop, so the pec's lower edge sags). Along a fibre: a spindle
 *      belly with tendon ends; across: rounded; a faint striation along the fibres. Each fibre is splatted (rounded
 *      caps, max) into the muscle's own layer; layers join by a soft max with a small groove where they meet. The neck
 *      cords (sternocleidomastoid) keep their tendon high at the sternum. No six-pack: a faint rectus only, so the
 *      linea alba shows as a faint line.
 *   3. SKIN: thin everywhere (a little thicker on the lower belly), the field smoothed in proportion; then the age
 *      detail: horizontal creases across the belly (per seed: count, height, curve, length), loose folds under the
 *      sagging pec edge, short folds at the armpit, a fine crepe texture on the belly and neck, the navel.
 *   4. VARIATION per seed (VARY): ribs showing, rib slope, pec droop, muscle sizes, crease count; on a 'none' board the
 *      two sides are built apart, so a small asymmetry (a mirrored board stays mirrored: the board's own setting).
 *   5. SEED FIT: the hills anat-accent.js detect() finds move the frame: the found pec hill sets where the chest sits
 *      (and how wide), the found ab bump where the belly's middle sits, the found shoulder hill the shoulder.
 * Then, at the Anatomy amount (Fred 2026-12-24: "the detail in smooth hill is lost in anatomical, can we also make
 * sure it stays"): the map is split into a LOW band (the map blurred, from a grid) and a HIGH band (the map minus its
 * low band: the grain). Only the low band moves: the body's relief pushes it into its own headroom (up by
 * d * (b - low), down by d * (low - a), where [a, b] is the room the grain leaves inside 0..1), and the grain goes back
 * on top at full amplitude, so the output stays inside 0..1 with no clamp. The map is read through a small warp along
 * the body's gradient, so the grain bends around the ribs, folds and collarbones.
 */
import * as simplex from './simplex.js';
import { detect } from './anat-accent.js';
import { sstep, gauss, seedRandom, segDist } from './anatomy-kit.js';

export const id = 'anat-gaunt';
export const label = 'Anatomical: Gaunt';
export const cMultiplier = simplex.cMultiplier; // Smooth Hills' own Macro: Anatomy 0 = a Smooth Hills board
export const nominalRange = [0.15, 0.85];

const ANATOMY_DEFAULT = 0.6;
export const tweaks = [
  { key: 'anatomy', label: 'Anatomy', default: ANATOMY_DEFAULT, min: 0, max: 1, step: 0.05, desc: '0 = the plain noise map; 1 = the full layered anatomy, fitted to the map' },
];

const GRID_NX = 110, GRID_NY = 256;
const FIBRES = 30, STEPS = 44;     // fibres per muscle, samples per fibre
const SPLAT = 0.011;               // a fibre sample's cap radius (board heights)
const GROOVE = 0.010;              // the groove where two muscles meet
const RIBS = 10;
const AMOUNT_CURVE = 0.6, RELIEF = 0.9, REPLACE = 0.8, HIGH_MARGIN = 1.5, RELIEF_SD = 2.2;
const LOW_NY = 160, LOW_BLUR = 4;   // the map's low band: a grid over the board, box-blurred twice by LOW_BLUR cells
const FOLLOW_SHIFT = 0.03, FOLLOW_G0 = 12; // the grain's largest shift along the body gradient; the gradient at half of it

/** One row per muscle (the front, default frame). origin / insertion: polylines [ax, yb]; bow: the fibres' bend
 *  (fraction of their length, + = toward the board's side); thick: belly height; order: who covers whom (bigger on
 *  top); tendon: [origin, insertion] tendon share of the fibre; tendonH: the tendon's height (share of the belly);
 *  size: its VARY draw; twist: fibres cross (insertion read in reverse); fan: the insertion spread varies per seed;
 *  sag: the lower fibres droop by the seed's droop. */
export const MUSCLES = Object.freeze([
  { name: 'sternocleidomastoid, sternal head', origin: [[0.03, 0.098], [0.055, 0.098]], insertion: [[0.30, -0.07], [0.32, -0.07]], bow: 0.02, thick: 0.055, order: 5, tendon: [0.22, 0.05], tendonH: 0.85, size: 'scmSize' },
  { name: 'sternocleidomastoid, clavicular head', origin: [[0.09, 0.093], [0.19, 0.088]], insertion: [[0.33, -0.07], [0.36, -0.06]], bow: -0.02, thick: 0.03, order: 4, tendon: [0.1, 0.05], tendonH: 0.4, size: 'scmSize' },
  { name: 'pec major, clavicular head', origin: [[0.06, 0.12], [0.42, 0.10]], insertion: [[0.92, 0.235], [0.94, 0.265]], bow: -0.05, thick: 0.03, order: 3, tendon: [0.04, 0.22], size: 'pecSize' },
  { name: 'pec major, sternal head', origin: [[0.04, 0.135], [0.04, 0.30], [0.07, 0.40], [0.22, 0.445]], insertion: [[0.94, 0.255], [0.96, 0.32]], twist: true, bow: 0.06, thick: 0.04, order: 3, tendon: [0.03, 0.22], fan: true, sag: true, size: 'pecSize' },
  { name: 'deltoid, anterior head', origin: [[0.62, 0.095], [0.84, 0.08]], insertion: [[1.00, 0.40], [1.01, 0.41]], bow: 0.10, thick: 0.045, order: 4, tendon: [0.04, 0.2], size: 'deltSize' },
  { name: 'deltoid, lateral head', origin: [[0.84, 0.08], [0.96, 0.095]], insertion: [[1.01, 0.41], [1.02, 0.42]], bow: 0.06, thick: 0.045, order: 4, tendon: [0.04, 0.2], size: 'deltSize' },
  { name: 'deltoid, posterior head', origin: [[0.96, 0.095], [1.06, 0.12]], insertion: [[1.02, 0.42], [1.03, 0.43]], bow: 0.0, thick: 0.03, order: 2, tendon: [0.04, 0.2], size: 'deltSize' },
  ...[0, 1, 2, 3, 4].map((k) => ({
    name: `serratus anterior, finger ${k + 1}`,
    origin: [[0.60 + 0.032 * k, 0.425 + 0.056 * k], [0.635 + 0.032 * k, 0.448 + 0.056 * k]],
    insertion: [[0.975, 0.33 + 0.028 * k], [0.985, 0.345 + 0.028 * k]], bow: -0.03, thick: 0.014, order: 2, tendon: [0.05, 0.35], size: 'serratusSize',
  })),
  { name: 'external oblique', origin: [[0.665, 0.475], [0.70, 0.585], [0.735, 0.695], [0.80, 0.80], [0.90, 0.86]], insertion: [[0.37, 0.60], [0.40, 0.78], [0.47, 0.93], [0.72, 0.97], [0.86, 0.95]], bow: 0.03, thick: 0.016, order: 2.5, tendon: [0.08, 0.25], size: 'obliqueSize' },
  { name: 'rectus abdominis (faint)', origin: [[0.03, 1.05], [0.20, 1.05]], insertion: [[0.03, 0.40], [0.34, 0.44]], bow: 0.0, thick: 0.012, order: 1.5, tendon: [0.03, 0.03], size: 'obliqueSize' },
  { name: 'latissimus dorsi', origin: [[1.04, 0.56], [1.07, 0.92]], insertion: [[0.90, 0.33], [0.93, 0.35]], bow: -0.04, thick: 0.03, order: 1, tendon: [0.05, 0.3], size: 'latSize' },
]);

/** Per-seed draws: [salt, lo, hi]. */
const VARY = {
  fan: [301, 0.85, 1.2],          // pec insertion spread
  pecSize: [302, 0.8, 1.2],
  deltSize: [303, 0.8, 1.2],
  serratusSize: [305, 0.5, 1.5],
  obliqueSize: [306, 0.8, 1.2],
  latSize: [307, 0.8, 1.25],
  ribsShown: [308, 4, 8.99],      // floored: how many of the lower ribs show fully
  ribDrop: [309, 0.10, 0.20],     // how steeply the ribs fall toward the flank
  navel: [311, 0.71, 0.77],
  droop: [312, 0.02, 0.065],      // how far the pec's lower edge sags
  scmSize: [313, 0.8, 1.3],
  creases: [314, 3, 5.99],        // floored: belly creases
};

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const band = (x, a, b, soft) => sstep(a, a + soft, x) * (1 - sstep(b - soft, b, x));
/** A skin crease at signed distance d (+ = below it): a groove, and the loose skin it folds over just above. */
const crease = (d, w) => -gauss(d, w) + 0.45 * gauss(d + 1.7 * w, 1.3 * w);

/** A point at parameter s (0..1, by length) along a polyline. */
function along(poly, s) {
  if (poly.length === 1) return poly[0];
  let total = 0;
  const seg = [];
  for (let i = 1; i < poly.length; i++) { const l = Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]); seg.push(l); total += l; }
  let d = s * total;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i] || i === seg.length - 1) { const t = seg[i] > 0 ? Math.min(1, d / seg[i]) : 0; return [lerp(poly[i][0], poly[i + 1][0], t), lerp(poly[i][1], poly[i + 1][1], t)]; }
    d -= seg[i];
  }
  return poly[poly.length - 1];
}

/** The frame warp from the seed fit: default (ax, yb) -> board (ax, yb), and its inverse. Separable: ax scaled about
 *  the axis, yb through a monotonic piecewise-linear map. */
function makeWarp(fit) {
  const ky = fit.knots; // [[defaultYb, boardYb], ...] ascending in both
  const map = (k, y, from, to) => {
    for (let i = 1; i < k.length; i++) if (y <= k[i][from] || i === k.length - 1) {
      const a = k[i - 1], b = k[i], t = (y - a[from]) / (b[from] - a[from] || 1);
      return a[to] + (b[to] - a[to]) * t;
    }
    return y;
  };
  return {
    fwd: (ax, yb) => [ax * fit.sx, map(ky, yb, 0, 1)],
    inv: (ax, yb) => [ax / fit.sx, map(ky, yb, 1, 0)],
    shoulder: fit.shoulder,
  };
}

/** The seed fit from anat-accent.js detect(): which hills move the frame (MEASURED per board, so each seed's body
 *  sits on that seed's own pec / belly / shoulder hills). The ranges below are the frame's reach, not output guards. */
function seedFit(params, noiseRefs, aspect) {
  const f = detect(params, noiseRefs, aspect);
  const a2 = aspect / 2;
  const pec = f.parts.find((p) => p.kind === 'pec');
  const abs = f.parts.filter((p) => p.kind === 'abs').sort((a, b) => b.y - a.y)[0]; // the highest ab bump
  const delt = f.parts.find((p) => p.kind === 'deltoid');
  const knots = [[0, 0]];
  let sx = 1;
  if (pec) {
    knots.push([0.24, Math.min(0.42, Math.max(0.14, 1 - pec.y))]);
    sx = Math.min(1.2, Math.max(0.85, pec.x / a2 / 0.5));
  }
  if (abs) {
    const absYb = 1 - abs.y, last = knots[knots.length - 1][1];
    if (absYb > last + 0.18 && absYb < 0.9) knots.push([0.62, absYb]);
  }
  knots.push([1, 1]);
  const shoulder = delt ? { dax: Math.max(-0.12, Math.min(0.06, delt.x / a2 - 0.92)), dyb: Math.max(-0.08, Math.min(0.12, (1 - delt.y) - 0.18)) } : { dax: 0, dyb: 0 };
  return { knots, sx, shoulder, parts: f.parts };
}

/** Build the anatomy for one board side. -> { skel, muscles, body, skin, cover, fibres, ... } (Float32Array grids
 *  GRID_NX+1 x GRID_NY+1, row = yb, column = ax, in the board frame) */
export function buildAnatomy(params, noiseRefs, aspect, side = 0, fitIn = null) {
  const a2 = aspect / 2;
  const W = GRID_NX + 1, H = GRID_NY + 1, N = W * H;
  const rnd = (salt) => seedRandom(noiseRefs.noiseFine, salt + 37 * side);
  const v = (name) => { const [salt, lo, hi] = VARY[name]; return lo + rnd(salt) * (hi - lo); };
  const fit = fitIn || seedFit(params, noiseRefs, aspect);
  const warp = makeWarp(fit);
  const cellAx = 1 / GRID_NX, cellYb = 1 / GRID_NY;
  const dax = (a, b) => (a - b) * a2; // an ax difference in board heights

  // ── 1. skeleton, per cell (in the default frame, through the inverse warp) ──
  const skel = new Float32Array(N), thickSkin = new Float32Array(N), torso = new Float32Array(N);
  const ribsShown = Math.floor(v('ribsShown')), ribDrop = v('ribDrop'), navel = v('navel');
  const ribY = [], ribW = [], ribShow = [];
  for (let k = 0; k < RIBS; k++) {
    ribY.push(0.165 + 0.066 * k); ribW.push(0.010 + 0.0012 * k);
    ribShow.push(k >= RIBS - ribsShown ? 1 : 0.5); // the upper ones fainter (the pec lies over them)
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const [ax, yb] = warp.inv(i * cellAx, j * cellYb);
    const X = ax * a2;
    const clavY = 0.105 - 0.035 * ax + 0.012 * Math.sin(ax * 7.4);       // the S-curved clavicle
    const marginY = 0.44 + 0.27 * Math.pow(ax, 0.85);                     // the costal arch
    const below = sstep(marginY - 0.012, marginY + 0.03, yb);
    const e = 1 - (ax * ax) / 1.08 - ((yb - 0.36) / 0.37) ** 2;
    let s = 0.12 * sstep(-0.1, 0.5, e) * (1 - 0.85 * below);              // the rib cage
    // the ribs: raised bands, hollows between
    const ribMask = (0.35 + 0.65 * sstep(0.12, 0.28, ax)) * sstep(0.03, 0.07, ax) * (1 - below) * sstep(clavY + 0.03, clavY + 0.07, yb) * (1 - sstep(0.93, 1.02, ax));
    if (ribMask > 0) {
      let rb = 0;
      for (let k = 0; k < RIBS; k++) rb = Math.max(rb, ribShow[k] * gauss(yb - (ribY[k] + ribDrop * (1 + 0.12 * k) * Math.pow(ax, 1.5)), ribW[k]));
      s += (0.065 * rb - 0.03) * ribMask;
    }
    s += 0.03 * gauss(yb - marginY, 0.011) * band(ax, 0.02, 0.92, 0.08);  // the costal arch's edge
    s += 0.035 * gauss(X, 0.013) * band(yb, 0.10, 0.445, 0.03);           // sternum
    s += 0.012 * gauss(X, 0.02) * gauss(yb - 0.17, 0.01);                  // the sternal angle
    s += 0.02 * gauss(X, 0.008) * gauss(yb - 0.455, 0.012);                // the xiphoid
    s -= 0.06 * gauss(X, 0.022) * gauss(yb - 0.085, 0.018);                // the jugular notch
    s += 0.07 * gauss(yb - clavY, 0.0095) * band(ax, 0.04, 0.93, 0.05);   // clavicles
    s += 0.035 * gauss(dax(ax, 0.09), 0.015) * gauss(yb - clavY, 0.013);  // the clavicle's sternal end
    s -= 0.06 * gauss(yb - (clavY - 0.05), 0.022) * band(ax, 0.18, 0.78, 0.12);  // the hollow above the clavicle
    s -= 0.035 * gauss(yb - (clavY + 0.035), 0.014) * band(ax, 0.45, 0.86, 0.1); // and below it
    s += 0.04 * gauss(Math.hypot(dax(ax, 0.93), yb - 0.085), 0.02);       // the acromion
    const crest = Math.min(segDist(X, yb, 0.58 * a2, 0.985, 0.76 * a2, 0.90), segDist(X, yb, 0.76 * a2, 0.90, 0.98 * a2, 0.855));
    s += 0.075 * gauss(crest, 0.015) + 0.02 * gauss(crest, 0.05);          // the iliac crest
    s += 0.02 * gauss(Math.hypot(dax(ax, 0.58), yb - 0.985), 0.015);      // its front spine
    // the belly sinks between the arch and the crest; the waist hollows at the side
    s -= 0.035 * sstep(marginY, marginY + 0.08, yb) * (1 - sstep(0.88, 0.99, yb)) * (1 - 0.4 * ax);
    s -= 0.03 * sstep(marginY, marginY + 0.05, yb) * gauss(crest, 0.06) * sstep(0.6, 0.85, ax);
    skel[j * W + i] = s;
    torso[j * W + i] = clamp01(sstep(-0.25, 0.15, e) + band(yb, 0.4, 1.1, 0.1) * (1 - sstep(0.95, 1.1, ax)));
    // skin thickness, 0..1: thin everywhere, least over the sternum and clavicles, most on the lower belly
    const t = 0.18 - 0.15 * gauss(X, 0.02) * (1 - sstep(0.4, 0.5, yb)) - 0.15 * gauss(yb - clavY, 0.02)
      + 0.45 * sstep(0.66, 0.88, yb) * (1 - 0.6 * ax);
    thickSkin[j * W + i] = clamp01(t);
  }

  // ── 2. muscles from fibres ──
  const droop = v('droop');
  const shoulderShift = (p, m) => (m.name.startsWith('deltoid') ? [p[0] + warp.shoulder.dax, p[1] + warp.shoulder.dyb] : p);
  const layers = [], fibres = [];
  let pecEdge = null; // the sagging pec's lowest fibre, board frame
  for (const m of MUSCLES) {
    const L = new Float32Array(N);
    const thick = m.thick * v(m.size);
    const fanK = m.fan ? v('fan') : 1;
    const tendonH = m.tendonH ?? 0.18;
    const mf = [];
    // the fibre curves first (quadratic: origin, control, insertion; in the board frame)
    const curves = [];
    for (let f = 0; f < FIBRES; f++) {
      const s = (f + 0.5) / FIBRES;
      const o = shoulderShift(along(m.origin, s), m);
      let ins = along(m.insertion, m.twist ? 1 - s : s);
      if (m.fan) { const c = along(m.insertion, 0.5); ins = [c[0] + (ins[0] - c[0]) * fanK, c[1] + (ins[1] - c[1]) * fanK]; }
      ins = shoulderShift(ins, m);
      if (m.name.startsWith('pec')) ins = [ins[0] + warp.shoulder.dax * 0.6, ins[1] + warp.shoulder.dyb * 0.6];
      const [ox, oy] = warp.fwd(o[0], o[1]), [ix, iy] = warp.fwd(ins[0], ins[1]);
      // the bow: the control point off the chord (in board heights, toward the side for bow > 0); a sagging muscle's
      // lower fibres hang lower
      const dX = (ix - ox) * a2, dY = iy - oy, len = Math.hypot(dX, dY) || 1;
      let nx = -dY / len, ny = dX / len; if (nx < 0) { nx = -nx; ny = -ny; }
      curves.push({ s, ox, oy, ix, iy, cx: (ox + ix) / 2 + (nx * m.bow * len) / a2, cy: (oy + iy) / 2 + ny * m.bow * len + (m.sag ? 2 * droop * s * s : 0) });
    }
    // the cap radius covers the widest gap between neighbouring fibres, so the muscle reads as one sheet
    const at = (q, t) => [(1 - t) * (1 - t) * q.ox + 2 * (1 - t) * t * q.cx + t * t * q.ix, (1 - t) * (1 - t) * q.oy + 2 * (1 - t) * t * q.cy + t * t * q.iy];
    let gap = 0;
    for (let f = 1; f < FIBRES; f++) for (const t of [0.2, 0.5, 0.8]) {
      const p0 = at(curves[f - 1], t), p1 = at(curves[f], t);
      gap = Math.max(gap, Math.hypot((p1[0] - p0[0]) * a2, p1[1] - p0[1]));
    }
    const r = Math.max(SPLAT, 1.1 * gap);
    for (let f = 0; f < FIBRES; f++) {
      const { s, ox, oy, ix, iy, cx, cy } = curves[f];
      // across: rounded; a slack lower edge tapers off gently instead of ending firm
      const across = m.sag && s > 0.5 ? Math.pow(Math.sin(Math.PI * s), 1.3) : Math.pow(Math.sin(Math.PI * s), 0.4);
      const striae = 1 - 0.06 * (0.5 + 0.5 * Math.cos(s * FIBRES * 0.9 * Math.PI));
      const line = [];
      for (let k = 0; k <= STEPS; k++) {
        const t = k / STEPS, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
        const px = a * ox + b * cx + c * ix, py = a * oy + b * cy + c * iy;
        if ((f % 3 === 1 || f === FIBRES - 1) && k % 2 === 0) line.push([px, py]);
        const [tA, tB] = m.tendon;
        const tb = clamp01((t - tA) / (1 - tA - tB));
        const belly = t < tA || t > 1 - tB ? tendonH : tendonH + (1 - tendonH) * Math.pow(Math.sin(Math.PI * tb), 0.6);
        const h = thick * belly * across * striae;
        // splat: a rounded cap, kept by max
        const i0 = Math.max(0, Math.floor((px - r / a2) / cellAx)), i1 = Math.min(GRID_NX, Math.ceil((px + r / a2) / cellAx));
        const j0 = Math.max(0, Math.floor((py - r) / cellYb)), j1 = Math.min(GRID_NY, Math.ceil((py + r) / cellYb));
        for (let jj = j0; jj <= j1; jj++) for (let ii = i0; ii <= i1; ii++) {
          const ex = (ii * cellAx - px) * a2, ey = jj * cellYb - py, d2 = (ex * ex + ey * ey) / (r * r);
          if (d2 < 1) { const val = h * Math.sqrt(1 - d2); const c2 = jj * W + ii; if (val > L[c2]) L[c2] = val; }
        }
      }
      if (m.sag && f === FIBRES - 1) pecEdge = line;
      if (line.length) mf.push(line);
    }
    layers.push({ m, L });
    fibres.push({ name: m.name, lines: mf });
  }
  // join: soft max of the two tallest (order breaks near-ties), a groove where the top muscle changes
  const muscles = new Float32Array(N), labels = new Int16Array(N).fill(-1);
  for (let c = 0; c < N; c++) {
    let h1 = 0, h2 = 0, l1 = -1;
    for (let k = 0; k < layers.length; k++) {
      const val = layers[k].L[c] * (1 + 0.04 * layers[k].m.order);
      if (val > h1) { h2 = h1; h1 = val; l1 = k; } else if (val > h2) h2 = val;
    }
    const kk = 0.01;
    muscles[c] = (h1 + h2 + Math.sqrt((h1 - h2) * (h1 - h2) + kk * kk) - kk) / 2;
    if (h2 > 0.004) labels[c] = l1; // only where two muscles meet
  }
  const edge = new Float32Array(N);
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
    const c = j * W + i, l = labels[c];
    if (l < 0) continue;
    const nb = [labels[c - 1], labels[c + 1], labels[c - W], labels[c + W]];
    if (nb.some((q) => q >= 0 && q !== l)) edge[c] = 1;
  }
  const grooveField = boxBlur(edge, W, H, 2);

  // ── 3. skin: thin and draped (smoothing in proportion to its thickness), then the age detail ──
  const body = new Float32Array(N), cover = new Float32Array(N);
  for (let c = 0; c < N; c++) {
    body[c] = skel[c] + muscles[c] - GROOVE * Math.min(1, grooveField[c] * 2.5);
    cover[c] = Math.max(torso[c], sstep(0.003, 0.02, muscles[c]));
  }
  const blurS = boxBlur(body, W, H, 1), blurL = boxBlur(body, W, H, 3);
  // the pec's sagging lower edge, per column: where the loose folds under it run
  const edgeY = new Float32Array(W).fill(NaN);
  if (pecEdge) {
    const pts = pecEdge.slice().sort((p, q) => p[0] - q[0]);
    for (let i = 0; i < W; i++) {
      const ax = i * cellAx;
      for (let k = 1; k < pts.length; k++) if (ax >= pts[k - 1][0] && ax <= pts[k][0]) {
        const t = (ax - pts[k - 1][0]) / (pts[k][0] - pts[k - 1][0] || 1); edgeY[i] = lerp(pts[k - 1][1], pts[k][1], t); break;
      }
    }
  }
  const nCreases = Math.floor(v('creases'));
  const belly = [];
  for (let k = 0; k < nCreases; k++) belly.push({
    y: 0.58 + (0.34 * (k + 0.5 + 0.6 * (rnd(350 + k) - 0.5))) / nCreases,
    curve: (rnd(360 + k) - 0.4) * 0.06, wig: 9 + 6 * rnd(370 + k), ph: 6.283 * rnd(380 + k),
    end: 0.45 + 0.4 * rnd(390 + k), amp: 0.010 + 0.008 * rnd(400 + k),
  });
  const armpit = [0, 1, 2].map((k) => ({ x0: 0.80 + 0.045 * k, y0: 0.255 + 0.022 * k, x1: 0.89 + 0.04 * k, y1: 0.34 + 0.03 * k, amp: 0.010 - 0.002 * k }));
  const nf = noiseRefs.noiseFine;
  const skin = new Float32Array(N);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const c = j * W + i, t = thickSkin[c];
    const [ax, yb] = warp.inv(i * cellAx, j * cellYb);
    const X = ax * a2, bx = i * cellAx, by = j * cellYb;
    let s = lerp(blurS[c], blurL[c], t);
    s += 0.025 * gauss(X, 0.17) * gauss(yb - 0.88, 0.06);                   // the soft lower belly
    for (const q of belly) {                                                // belly creases
      const ly = q.y + q.curve * ax * ax + 0.005 * Math.sin(ax * q.wig + q.ph);
      s += q.amp * (0.7 + 0.3 * Math.sin(ax * 5 + q.ph)) * (1 - sstep(q.end - 0.15, q.end, ax)) * crease(yb - ly, 0.006);
    }
    if (!Number.isNaN(edgeY[i])) {                                          // loose folds under the pec
      const alongPec = band(bx, 0.08, 0.86, 0.12);
      s += alongPec * (0.016 * crease(by - (edgeY[i] + 0.012), 0.006) + 0.009 * crease(by - (edgeY[i] + 0.036), 0.007));
    }
    for (const q of armpit) s += q.amp * (-gauss(segDist(X, yb, q.x0 * a2, q.y0, q.x1 * a2, q.y1), 0.005) + 0.35 * gauss(segDist(X, yb, q.x0 * a2, q.y0, q.x1 * a2, q.y1), 0.014));
    const crepe = sstep(0.58, 0.7, yb) * (1 - sstep(0.97, 1.0, yb)) + (1 - sstep(0.06, 0.11, yb));
    s += 0.0035 * crepe * nf.noise2(X * 16 + 311.7, yb * 95 + 71.3);       // fine crepe, along the body
    s -= 0.035 * gauss(Math.hypot(X, yb - navel), 0.011);                   // the navel
    s += 0.012 * gauss(Math.hypot(X, yb - navel + 0.02), 0.012);            // and the fold over it
    s -= 0.006 * gauss(X, 0.006) * band(yb, 0.46, 0.95, 0.04);              // a faint linea alba
    skin[c] = s;
  }
  return { W, H, a2, skel, muscles, body, skin, cover, fibres, labels, fit };
}

function boxBlur(src, W, H, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let s = 0, n = 0;
    for (let d = -r; d <= r; d++) { const ii = i + d < 0 ? -(i + d) : i + d >= W ? 2 * W - 2 - (i + d) : i + d; s += src[j * W + ii]; n++; }
    tmp[j * W + i] = s / n;
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let s = 0, n = 0;
    for (let d = -r; d <= r; d++) { const jj = Math.max(0, Math.min(H - 1, j + d)); s += tmp[jj * W + i]; n++; }
    out[j * W + i] = s / n;
  }
  return out;
}

/** The relief (0..1 over the board) and cover grids for one side. */
function sideGrids(params, noiseRefs, aspect, side, fit) {
  const A = buildAnatomy(params, noiseRefs, aspect, side, fit);
  // relief 0..1 by a smooth S-curve about the mean (tanh: never reaches 0 or 1, so no clipping): the few tall bones
  // don't squash the rest
  let mean = 0, sq = 0;
  for (const v of A.skin) { mean += v; sq += v * v; }
  mean /= A.skin.length; const sd = Math.sqrt(Math.max(1e-12, sq / A.skin.length - mean * mean));
  const relief = new Float32Array(A.skin.length);
  for (let c = 0; c < relief.length; c++) relief[c] = 0.5 + 0.5 * Math.tanh((A.skin[c] - mean) / (RELIEF_SD * sd));
  // the warp the grain is read through: along the relief's gradient (per unit ax / yb), largest FOLLOW_SHIFT
  const W = A.W, H = A.H, du = new Float32Array(relief.length), dv = new Float32Array(relief.length);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const c = j * W + i;
    const gx = (relief[j * W + Math.min(W - 1, i + 1)] - relief[j * W + Math.max(0, i - 1)]) * (W - 1) / 2 / A.a2; // per board height
    const gy = (relief[Math.min(H - 1, j + 1) * W + i] - relief[Math.max(0, j - 1) * W + i]) * (H - 1) / 2;
    const k = FOLLOW_SHIFT / (FOLLOW_G0 + Math.hypot(gx, gy));
    du[c] = (gx * k) / A.a2; dv[c] = gy * k; // in ax units, yb units
  }
  return { relief, du, dv, W, H };
}

function bilinear(g, W, H, ax, yb) {
  const fx = Math.min(W - 1 - 1e-6, Math.max(0, ax * (W - 1))), fy = Math.min(H - 1 - 1e-6, Math.max(0, yb * (H - 1)));
  const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, c = j * W + i;
  return (g[c] * (1 - tx) + g[c + 1] * tx) * (1 - ty) + (g[c + W] * (1 - tx) + g[c + W + 1] * tx) * ty;
}

/** The map's low band over the board, in fn's own (su, sv) space: the map sampled on a grid and box-blurred. */
function lowBand(mapParams, noiseRefs, aspect, folded) {
  const NY = LOW_NY, NX = Math.max(8, Math.round((LOW_NY * aspect) / (folded ? 2 : 1)));
  const W = NX + 1, H = NY + 1, g = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) g[j * W + i] = simplex.fn(i / NX, j / NY, aspect, mapParams, noiseRefs);
  const low = boxBlur(boxBlur(g, W, H, LOW_BLUR), W, H, LOW_BLUR);
  // the band the body's low part moves in: 0..1 less the room the grain needs (its largest swing on the grid, with
  // HIGH_MARGIN to spare), so the grain never has to shrink to fit
  let hPos = 0, hNeg = 0;
  for (let c = 0; c < g.length; c++) { hPos = Math.max(hPos, g[c] - low[c]); hNeg = Math.max(hNeg, low[c] - g[c]); }
  return { g: low, W, H, A: HIGH_MARGIN * hNeg, B: 1 - HIGH_MARGIN * hPos };
}

const cache = new WeakMap();
let lastBuild = null;

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const amount = clamp01(params.tweaks?.anatomy ?? ANATOMY_DEFAULT);
  let e = cache.get(params);
  if (!e || e.noiseRefs !== noiseRefs || e.aspect !== aspect || e.tweaks !== params.tweaks) {
    e = { noiseRefs, aspect, tweaks: params.tweaks, mapParams: { ...params, tweaks: {} }, amt: Math.pow(amount, AMOUNT_CURVE),
      folded: params.symmetry === 'x' || params.symmetry === 'radial', R: null, L: null, low: null };
    if (amount > 0) {
      // the same board asked again (the fit-range pass builds its own params object): reuse the last build
      const { nx, nz, tweaks, ...rest } = params;
      const key = JSON.stringify([rest, aspect]);
      if (lastBuild && lastBuild.key === key) { e.R = lastBuild.R; e.L = lastBuild.L; e.low = lastBuild.low; }
      else {
        const fit = seedFit(params, noiseRefs, aspect);
        e.R = sideGrids(params, noiseRefs, aspect, 0, fit);
        if (!e.folded) e.L = sideGrids(params, noiseRefs, aspect, 1, fit); // a 'none' board: the left side its own draws
        e.low = lowBand(e.mapParams, noiseRefs, aspect, e.folded);
        lastBuild = { key, R: e.R, L: e.L, low: e.low };
      }
    }
    cache.set(params, e);
  }
  if (amount <= 0) return simplex.fn(su, sv, aspect, e.mapParams, noiseRefs); // Anatomy 0: the plain map, exactly
  const ax = e.folded ? su : Math.abs(su - 0.5) * 2, yb = 1 - sv;
  const g = !e.folded && su < 0.5 ? e.L : e.R;
  const rel = bilinear(g.relief, g.W, g.H, ax, yb);
  // the grain follows the body: the map is read a little way along the body's gradient
  const dax = e.amt * bilinear(g.du, g.W, g.H, ax, yb), dyb = e.amt * bilinear(g.dv, g.W, g.H, ax, yb);
  const wu = e.folded ? Math.abs(su - dax) : su - (su < 0.5 ? -0.5 : 0.5) * dax, wv = sv + dyb;
  const map = simplex.fn(wu, wv, aspect, e.mapParams, noiseRefs);
  const low = bilinear(e.low.g, e.low.W, e.low.H, wu, wv), high = map - low;
  // only the low band moves, inside the room the grain leaves in 0..1; the grain goes back on top unchanged
  // the body's version of the low band: the low band partly replaced by mid-band, then pushed by the relief inside
  // [A, B]; the low band moves to it by the Anatomy amount and the grain goes back on top unchanged (both ends stay
  // inside 0..1: the plain map, and the body's version plus a grain smaller than its room)
  const L = e.low;
  const base = low + REPLACE * ((L.A + L.B) / 2 - low);
  const d = RELIEF * (2 * rel - 1);                            // |d| <= RELIEF < 1
  const body = d >= 0 ? base + d * (L.B - base) : base + d * (base - L.A);
  return low + e.amt * (body - low) + high;
};
