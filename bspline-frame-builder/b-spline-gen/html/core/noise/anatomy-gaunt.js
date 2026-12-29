/**
 * anatomy-gaunt.js -- the Gaunt body for the Anatomy post-process (core/noise/anatomy.js ANATOMY_TYPES): a layered
 * anatomy model of a skinny, older torso (skeleton -> thin muscles from fibres -> thin, draped skin with age creases),
 * fitted to the board's own Macro hills. Fred 2026-12-23: "your body parts are too generic, can you think of a way to
 * algoritmicaly make complex anatomy", then "dont want muscular, skinny and old rather"; 2026-12-24: "Can anatomy slider
 * just be a new dropdown in each filter?" (so it is a body type, not a filter of its own).
 *
 * Frame: the half torso, ax = 0 on the axis .. 1 at the board's side, yb = 0 top .. 1 bottom (front view, on the BOARD:
 * Map Zoom and the pan move the map, never the body). Distances are in board heights (dX = dax * aspect / 2). Built once
 * per board on a grid (GRID_NX x GRID_NY over ax 0..1, yb 0..1).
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
 *   4. VARIATION per seed (VARY): ribs showing, rib slope, pec droop, muscle sizes, crease count; on a board that is not
 *      mirrored the two sides are built apart, so a small asymmetry.
 *   5. SEED FIT: the hills anatomy-fit.js detectHills() finds move the frame: the found pec hill sets where the chest sits
 *      (and how wide), the found ab bump where the belly's middle sits, the found shoulder hill the shoulder.
 * gauntSides() turns the skin into the post-process's inputs: a relief 0..1 and the warp the grain is read through.
 */
import { sstep, gauss, seedRandom, segDist, detectHills, boxBlur } from './anatomy-fit.js';
import { anatomyControls, defaultControlParams } from './anatomy.js'; // the body sliders (read at build time only: anatomy.js imports this module)

const GRID_NX = 110, GRID_NY = 256;
const FIBRES = 30, STEPS = 44;     // fibres per muscle, samples per fibre
const SPLAT = 0.011;               // a fibre sample's cap radius (board heights)
const GROOVE = 0.010;              // the groove where two muscles meet
const RIBS = 10;
// The ribs' curves (Fred 2026-12-24: "why ribs are always straight, can we add slight curvature"): each rib is a cubic
// Bezier in (ax, yb) that leaves the sternum rising a little, arches over and sweeps down and out. RIB_BOW: the lift of
// its first control (top rib half of it, the bottom rib all); RIB_WRAP: the bottom rib's extra fall at the flank, where
// the lower ribs wrap around and follow the costal arch; RIB_JITTER: [bow, angle] per rib, per seed, per side (+-).
const RIB_BOW = 0.032, RIB_WRAP = 0.07, RIB_JITTER = [0.3, 0.12];
const RELIEF_SD = 2.2;             // the relief's S-curve: tanh((skin - mean) / (RELIEF_SD * sd))
const FOLLOW_SHIFT = 0.03, FOLLOW_G0 = 12, WARP_BLUR = 1, FOLD_LIMIT = 0.6; // the grain's largest shift along the body gradient; the gradient at half of it

/** One row per muscle (the front, default frame). origin / insertion: polylines [ax, yb]; bow: the fibres' bend
 *  (fraction of their length, + = toward the board's side); thick: belly height; order: who covers whom (bigger on
 *  top); tendon: [origin, insertion] tendon share of the fibre; tendonH: the tendon's height (share of the belly);
 *  size: its VARY draw; twist: fibres cross (insertion read in reverse); fan: the insertion spread varies per seed;
 *  sag: the lower fibres droop by the seed's droop. */
const MUSCLES = Object.freeze([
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

export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const band = (x, a, b, soft) => sstep(a, a + soft, x) * (1 - sstep(b - soft, b, x));
/** A skin crease at signed distance d (+ = below it): a groove, and the loose skin it folds over just above. */
export const crease = (d, w) => -gauss(d, w) + 0.45 * gauss(d + 1.7 * w, 1.3 * w);

/** A point at parameter s (0..1, by length) along a polyline. */
export function along(poly, s) {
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
export function makeWarp(fit, K = null) {
  const ky = fit.knots; // [[defaultYb, boardYb], ...] ascending in both
  const map = (k, y, from, to) => {
    for (let i = 1; i < k.length; i++) if (y <= k[i][from] || i === k.length - 1) {
      const a = k[i - 1], b = k[i], t = (y - a[from]) / (b[from] - a[from] || 1);
      return a[to] + (b[to] - a[to]) * t;
    }
    return y;
  };
  const body = K?.bodyOffset || 0, chest = K?.chestOffset || 0, belly = K?.bellyOffset || 0;
  if (!body && !chest && !belly) return {
    fwd: (ax, yb) => [ax * fit.sx, map(ky, yb, 0, 1)],
    inv: (ax, yb) => [ax / fit.sx, map(ky, yb, 1, 0)],
    shoulder: fit.shoulder,
  };
  // the offsets (anatomy.js ANATOMY_CONTROLS, + = up, board heights), on top of the seed fit: a part at default yb sits at
  // yb + D(yb) -- D moves the chest and belly bands (OFFSET_BANDS), its slope kept above -1 by the ramps, so the move
  // never folds -- then the fit, then the whole body; the inverse reads a fine table of yb + D(yb)
  const D = (y) => -chest * offsetBand(y, OFFSET_BANDS.chest) - belly * offsetBand(y, OFFSET_BANDS.belly);
  const T0 = -1, T1 = 2, TN = 3000, tab = new Float64Array(TN + 1);
  for (let k = 0; k <= TN; k++) { const y = T0 + ((T1 - T0) * k) / TN; tab[k] = y + D(y); }
  const invD = (t) => {
    let lo = 0, hi = TN;
    if (t <= tab[0]) return T0 + (t - tab[0]);
    if (t >= tab[TN]) return T1 + (t - tab[TN]);
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m] <= t) lo = m; else hi = m; }
    return T0 + ((T1 - T0) * (lo + (t - tab[lo]) / (tab[hi] - tab[lo] || 1))) / TN;
  };
  return {
    fwd: (ax, yb) => [ax * fit.sx, map(ky, yb + D(yb), 0, 1) - body],
    inv: (ax, yb) => [ax / fit.sx, invD(map(ky, yb + body, 1, 0))],
    shoulder: fit.shoulder,
  };
}
/** The bands the Chest / Belly Offsets move (default-frame yb): full inside [lo, hi], cosine ramps `ramp` wide outside
 *  (wide enough that the largest offsets, even opposed, never fold the body: tests/anatomy.test.js). The belly's runs past
 *  the board's foot, so the hips go with it. */
export const OFFSET_BANDS = Object.freeze({ chest: Object.freeze([0.08, 0.5]), belly: Object.freeze([0.6, 1.3]), ramp: 0.45 });
function offsetBand(y, [lo, hi]) {
  const r = OFFSET_BANDS.ramp;
  if (y <= lo - r || y >= hi + r) return 0;
  if (y < lo) return 0.5 - 0.5 * Math.cos((Math.PI * (y - lo + r)) / r);
  if (y > hi) return 0.5 + 0.5 * Math.cos((Math.PI * (y - hi)) / r);
  return 1;
}

/** The seed fit from anatomy-fit.js detectHills(): which hills move the frame (MEASURED per board, so each seed's body
 *  sits on that seed's own pec / belly / shoulder hills). The ranges below are the frame's reach, not output guards.
 *  ctx = { cMultiplier, fold } (the filter's Macro frequency; terrain.js's foldUV). Exported for the evidence sheets. */
export const GAUNT_ANCHOR = Object.freeze({ pec: 0.24, pecRange: [0.14, 0.42], belly: 0.62 });
export function seedFit(params, noiseRefs, aspect, ctx, anchor = GAUNT_ANCHOR) {
  const parts = detectHills(params, noiseRefs, aspect, ctx.cMultiplier, ctx.fold);
  const a2 = aspect / 2;
  const pec = parts.find((p) => p.kind === 'pec');
  const abs = parts.filter((p) => p.kind === 'abs').sort((a, b) => b.y - a.y)[0]; // the highest ab bump
  const delt = parts.find((p) => p.kind === 'deltoid');
  const knots = [[0, 0]];
  let sx = 1;
  if (pec) {
    knots.push([anchor.pec, Math.min(anchor.pecRange[1], Math.max(anchor.pecRange[0], 1 - pec.y))]);
    sx = Math.min(1.2, Math.max(0.85, pec.x / a2 / 0.5));
  }
  if (abs) {
    const absYb = Math.max(anchor.bellyMin ?? -Infinity, 1 - abs.y), last = knots[knots.length - 1][1]; // bellyMin: how high a body lets its belly go
    if (absYb > last + 0.18 && absYb < 0.9) knots.push([anchor.belly, absYb]);
  }
  knots.push([1, 1]);
  const shoulder = delt ? { dax: Math.max(-0.12, Math.min(0.06, delt.x / a2 - 0.92)), dyb: Math.max(-0.08, Math.min(0.12, (1 - delt.y) - 0.18)) } : { dax: 0, dyb: 0 };
  return { knots, sx, shoulder, parts };
}

/** A muscles table (rows as MUSCLES) built from fibres, on the body's grid (shared by every body): each muscle's fibres
 *  splatted into its own layer, the layers joined by a soft max with a groove field where the top muscle changes.
 *  env = { v: the body's VARY draw, warp: makeWarp's, a2, droop: a sag row's droop, W, H } -> { muscles, grooveField,
 *  fibres, pecEdge: the sagging row's lowest fibre, board frame }. A row named 'deltoid...' follows the found shoulder,
 *  'pec...' 0.6 of it. */
export function muscleField(MUSCLES, env) {
  const { v, warp, a2, droop, W, H } = env;
  const N = W * H, cellAx = 1 / (W - 1), cellYb = 1 / (H - 1);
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
      const line = [], steps = m.steps ?? STEPS; // a long muscle may ask for more samples (its caps must overlap)
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
        const px = a * ox + b * cx + c * ix, py = a * oy + b * cy + c * iy;
        if ((f % 3 === 1 || f === FIBRES - 1) && k % 2 === 0) line.push([px, py]);
        const [tA, tB] = m.tendon;
        const tb = clamp01((t - tA) / (1 - tA - tB));
        const belly = t < tA || t > 1 - tB ? tendonH : tendonH + (1 - tendonH) * Math.pow(Math.sin(Math.PI * tb), 0.6);
        const h = thick * belly * across * striae;
        // splat: a rounded cap, kept by max
        const i0 = Math.max(0, Math.floor((px - r / a2) / cellAx)), i1 = Math.min((W - 1), Math.ceil((px + r / a2) / cellAx));
        const j0 = Math.max(0, Math.floor((py - r) / cellYb)), j1 = Math.min((H - 1), Math.ceil((py + r) / cellYb));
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
  return { muscles, grooveField, fibres, pecEdge };
}

/** The grid every body is built on (GRID_NX x GRID_NY cells over ax 0..1, yb 0..1). */
export const ANATOMY_GRID = Object.freeze({ nx: GRID_NX, ny: GRID_NY });

/** Skeleton + muscles, a groove where muscles meet; then the skin drapes it: a small and a large blur, which the body
 *  mixes per cell by its skin thickness (shared by every body). */
export function drapeBody(skel, muscles, grooveField, W, H) {
  const body = new Float32Array(W * H);
  for (let c = 0; c < body.length; c++) {
    body[c] = skel[c] + muscles[c] - GROOVE * Math.min(1, grooveField[c] * 2.5);
  }
  return { body, blurS: boxBlur(body, W, H, 1), blurL: boxBlur(body, W, H, 3) };
}

/** Gaunt's rib cage (front view): RIBS ribs, rib k at yb y0 + dy * k, band width w0 + dw * k; the upper ones faint
 *  (the pec lies over them). The other bodies declare their own (anatomy-back.js, anatomy-elder.js). */
export const GAUNT_RIBS = Object.freeze({ n: RIBS, y0: 0.165, dy: 0.066, w0: 0.010, dw: 0.0012, faint: 0.5, bow: RIB_BOW, wrap: RIB_WRAP, jitter: RIB_JITTER, rise: 0.2, lift: 0.6 });

/** A rib cage's curves (shared by every body): each rib a cubic Bezier in (ax, yb), controls y0..y3 at ax = 0, 1/3, 2/3,
 *  1 (so x = t), leaving the axis rising a little (bow), arching over and falling (fall) toward the side; the lower ribs
 *  bow and wrap more; per seed, per side, each rib's bow and angle jitter. shown: how many of the lower ribs show fully
 *  (the rest at cfg.faint). -> { ribC, ribW, ribShow, ribDist(k, ax, yb) } (ribDist in board heights). */
export function ribCurves(cfg, rnd, shown, ribDrop0, a2, angleDeg = 0) {
  // angleDeg (the Rib Angle control): degrees added to the seed's slope, + sweeps down (0: the seed's own, bit for bit)
  const ribDrop = angleDeg ? ribDrop0 + Math.tan((angleDeg * Math.PI) / 180) * a2 : ribDrop0;
  const ribY = [], ribW = [], ribShow = [], ribC = [];
  const n = cfg.n;
  for (let k = 0; k < n; k++) {
    ribY.push(cfg.y0 + cfg.dy * k); ribW.push(cfg.w0 + cfg.dw * k);
    ribShow.push(k >= n - shown ? 1 : cfg.faint);
    const q = k / (n - 1);
    const bow = cfg.bow * (0.5 + 0.5 * q) * (1 + cfg.jitter[0] * (2 * rnd(500 + k) - 1));
    const fall = ribDrop * (1 + 0.12 * k) * (1 + cfg.jitter[1] * (2 * rnd(600 + k) - 1)) + cfg.wrap * Math.pow(q, 1.5);
    const y0 = ribY[k];
    ribC.push([y0, y0 - bow, y0 + cfg.rise * fall - cfg.lift * bow, y0 + fall]);
  }
  // the distance (board heights) from (ax, yb) to rib k's curve: the vertical gap over the slope's secant (first order)
  const ribDist = (k, ax, yb) => {
    const [y0, y1, y2, y3] = ribC[k], t = Math.min(1, Math.max(0, ax)), u = 1 - t;
    const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
    const dy = 3 * (u * u * (y1 - y0) + 2 * u * t * (y2 - y1) + t * t * (y3 - y2)) / a2; // dyb / dX
    return (yb - y) / Math.sqrt(1 + dy * dy);
  };
  return { ribC, ribW, ribShow, ribDist };
}

/** Build the anatomy for one board side (exported for the layer and fibre evidence sheets, .evidence/anatomical/
 *  layers.mjs). fit: seedFit()'s. -> { skel, body, skin, fibres, ... } (Float32Array grids
 *  GRID_NX+1 x GRID_NY+1, row = yb, column = ax, in the board frame) */
export function buildAnatomy(params, noiseRefs, aspect, side, fit) {
  const a2 = aspect / 2;
  const W = GRID_NX + 1, H = GRID_NY + 1, N = W * H;
  const rnd = (salt) => seedRandom(noiseRefs.noiseFine, salt + 37 * side);
  const v = (name) => { const [salt, lo, hi] = VARY[name]; return lo + rnd(salt) * (hi - lo); };
  const K = anatomyControls(params); // the body sliders (anatomy.js ANATOMY_CONTROLS): 1 / 0 = today's body bit for bit
  const warp = makeWarp(fit, K);     // (the offsets move the frame)
  const cellAx = 1 / GRID_NX, cellYb = 1 / GRID_NY;
  const dax = (a, b) => (a - b) * a2; // an ax difference in board heights

  // ── 1. skeleton, per cell (in the default frame, through the inverse warp) ──
  const skel = new Float32Array(N), thickSkin = new Float32Array(N);
  const ribsShown = Math.floor(v('ribsShown')), ribDrop = v('ribDrop'), navel = v('navel');
  const { ribW, ribShow, ribDist } = ribCurves(GAUNT_RIBS, rnd, ribsShown, ribDrop, a2, K.ribAngle);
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
      for (let k = 0; k < RIBS; k++) rb = Math.max(rb, ribShow[k] * gauss(ribDist(k, ax, yb), ribW[k]));
      s += (0.065 * rb - 0.03) * ribMask * K.ribs;
    }
    s += 0.03 * gauss(yb - marginY, 0.011) * band(ax, 0.02, 0.92, 0.08) * K.ribs;  // the costal arch's edge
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
    s -= 0.035 * sstep(marginY, marginY + 0.08, yb) * (1 - sstep(0.88, 0.99, yb)) * (1 - 0.4 * ax) * K.abdomen;
    s -= 0.03 * sstep(marginY, marginY + 0.05, yb) * gauss(crest, 0.06) * sstep(0.6, 0.85, ax);
    skel[j * W + i] = s;
    // skin thickness, 0..1: thin everywhere, least over the sternum and clavicles, most on the lower belly
    const t = 0.18 - 0.15 * gauss(X, 0.02) * (1 - sstep(0.4, 0.5, yb)) - 0.15 * gauss(yb - clavY, 0.02)
      + 0.45 * sstep(0.66, 0.88, yb) * (1 - 0.6 * ax);
    thickSkin[j * W + i] = clamp01(t * K.softTissue);
  }

  // ── 2. muscles from fibres ──
  const droop = v('droop');
  const { muscles, grooveField, fibres, pecEdge } = muscleField(MUSCLES, { v, warp, a2, droop, W, H });
  if (K.softTissue !== 1) for (let c = 0; c < N; c++) muscles[c] *= K.softTissue;

  // ── 3. skin: thin and draped (smoothing in proportion to its thickness), then the age detail ──
  const { body, blurS, blurL } = drapeBody(skel, muscles, grooveField, W, H);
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
    s += 0.025 * gauss(X, 0.17) * gauss(yb - 0.88, 0.06) * K.softTissue;    // the soft lower belly
    for (const q of belly) {                                                // belly creases
      const ly = q.y + q.curve * ax * ax + 0.005 * Math.sin(ax * q.wig + q.ph);
      s += K.skinDetail * q.amp * (0.7 + 0.3 * Math.sin(ax * 5 + q.ph)) * (1 - sstep(q.end - 0.15, q.end, ax)) * crease(yb - ly, 0.006);
    }
    if (!Number.isNaN(edgeY[i])) {                                          // loose folds under the pec
      const alongPec = band(bx, 0.08, 0.86, 0.12);
      s += K.skinDetail * alongPec * (0.016 * crease(by - (edgeY[i] + 0.012), 0.006) + 0.009 * crease(by - (edgeY[i] + 0.036), 0.007));
    }
    for (const q of armpit) s += K.skinDetail * q.amp * (-gauss(segDist(X, yb, q.x0 * a2, q.y0, q.x1 * a2, q.y1), 0.005) + 0.35 * gauss(segDist(X, yb, q.x0 * a2, q.y0, q.x1 * a2, q.y1), 0.014));
    const crepe = sstep(0.58, 0.7, yb) * (1 - sstep(0.97, 1.0, yb)) + (1 - sstep(0.06, 0.11, yb));
    s += K.skinDetail * 0.0035 * crepe * nf.noise2(X * 16 + 311.7, yb * 95 + 71.3);       // fine crepe, along the body
    s -= K.abdomen * 0.035 * gauss(Math.hypot(X, yb - navel), 0.011);       // the navel
    s += K.abdomen * 0.012 * gauss(Math.hypot(X, yb - navel + 0.02), 0.012); // and the fold over it
    s -= K.abdomen * 0.006 * gauss(X, 0.006) * band(yb, 0.46, 0.95, 0.04);              // a faint linea alba
    skin[c] = s;
  }
  return { W, H, a2, skel, body, skin, fibres, fit };
}

/** The relief (0..1 over the board) and the grain's warp grids for one side, from a built body's skin (shared by every
 *  body: A = { W, H, a2, skin }). */
export function skinStats(skin) {
  let mean = 0, sq = 0;
  for (const v of skin) { mean += v; sq += v * v; }
  mean /= skin.length; const sd = Math.sqrt(Math.max(1e-12, sq / skin.length - mean * mean));
  return { mean, sd };
}
export function reliefGrids(A, ref = null) {
  // relief 0..1 by a smooth S-curve about the mean (tanh: never reaches 0 or 1, so no clipping): the few tall bones
  // don't squash the rest. ref: the mean / spread to scale by (bodySides: the default body's, so the body sliders act
  // absolutely); none = this skin's own
  const { mean, sd } = ref || skinStats(A.skin);
  const relief = new Float32Array(A.skin.length);
  for (let c = 0; c < relief.length; c++) relief[c] = 0.5 + 0.5 * Math.tanh((A.skin[c] - mean) / (RELIEF_SD * sd));
  // the warp the grain is read through: along the relief's gradient (per unit ax / yb), largest FOLLOW_SHIFT
  const W = A.W, H = A.H, du = new Float32Array(relief.length), dv = new Float32Array(relief.length);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const c = j * W + i;
    // across the axis the body is mirrored: the column left of it is column 1 (so the shift is 0 on the axis and the
    // grain is never pulled across it)
    const gx = (relief[j * W + Math.min(W - 1, i + 1)] - relief[j * W + (i === 0 ? 1 : i - 1)]) * (W - 1) / 2 / A.a2; // per board height
    const gy = (relief[Math.min(H - 1, j + 1) * W + i] - relief[Math.max(0, j - 1) * W + i]) * (H - 1) / 2;
    const k = FOLLOW_SHIFT / (FOLLOW_G0 + Math.hypot(gx, gy));
    du[c] = (gx * k) / A.a2; dv[c] = gy * k; // in ax units, yb units
  }
  // the grain is read at (ax - du, yb - dv): where the shift grows faster than the distance (d shift / d distance >= 1)
  // the read point runs backwards and the grain folds over itself into a ring (the jugular notch's steep pit did). So,
  // lightly smoothed, the shift is eased where its stretch passes FOLD_LIMIT -- there only (the ribs keep their bend)
  const sm = (f) => boxBlur(f, W, H, WARP_BLUR);
  const su = sm(du), sv = sm(dv), ease = new Float32Array(relief.length);
  const dX = A.a2 / (W - 1), dY = 1 / (H - 1); // board heights per cell
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const c = j * W + i;
    const sx = ((su[j * W + Math.min(W - 1, i + 1)] - su[j * W + Math.max(0, i - 1)]) * A.a2) / (2 * dX);
    const sy = (sv[Math.min(H - 1, j + 1) * W + i] - sv[Math.max(0, j - 1) * W + i]) / (2 * dY);
    const stretch = Math.max(sx, sy, 0);
    ease[c] = stretch > FOLD_LIMIT ? FOLD_LIMIT / stretch : 1;
  }
  // spread to the neighbours (the lowest within 3 cells), then softened, so the eased patch has no edge of its own
  const lowN = new Float32Array(relief.length);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let m = 1;
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
      const ii = Math.abs(i + di), jj = j + dj; // mirrored across the axis
      if (ii < W && jj >= 0 && jj < H) m = Math.min(m, ease[jj * W + ii]);
    }
    lowN[j * W + i] = m;
  }
  const e2 = boxBlur(boxBlur(lowN, W, H, 2), W, H, 2);
  for (let c = 0; c < relief.length; c++) { su[c] *= e2[c]; sv[c] *= e2[c]; }
  return { relief, du: su, dv: sv, W, H };
}

/** A body's sides fn for ANATOMY_TYPES (shared by every body): build(params, noiseRefs, aspect, side, fit) -> its
 *  skin; anchor: where the found hills move its frame (seedFit). The fn returns the post-process's inputs, per side:
 *  { R, L } (L only on a board that is not mirrored: the left side its own draws), each { relief, du, dv, W, H } over
 *  (ax, yb). ctx = { cMultiplier, fold, folded }. frameOf(params, noiseRefs, aspect, ctx) -> the frame, for a body on a
 *  FIXED frame (anatomy-back.js backFit: no hill fit); absent = seedFit by the anchor (Gaunt, Old female). */
export function bodySides(build, anchor = GAUNT_ANCHOR, frameOf = null) {
  return (params, noiseRefs, aspect, ctx) => {
    const fit = frameOf ? frameOf(params, noiseRefs, aspect, ctx) : seedFit(params, noiseRefs, aspect, ctx, anchor);
    // the body sliders act absolutely (as the chest filter's do): a body built with sliders moved is scaled by the spread
    // of the SAME seed's body at the default sliders (built once more, per side), not by its own -- so Rib Prominence
    // max raises the ribs on the board instead of only reweighting the parts. At the defaults: its own (bit for bit)
    const base = defaultControlParams(params);
    const side = (k) => reliefGrids(build(params, noiseRefs, aspect, k, fit), base ? skinStats(build(base, noiseRefs, aspect, k, fit).skin) : null);
    return { R: side(0), L: ctx.folded ? null : side(1) };
  };
}

/** Gaunt's sides (anatomy.js ANATOMY_TYPES). */
export const gauntSides = bodySides(buildAnatomy);
