/**
 * Worn Rock (Filter Lab prototype, Fred 2026-12-26). Designed from Fred's rock reference photos -- above all ref 8, the
 * dark rock worn smooth (also the pitted skin, the granite face, the weathered blocks): layered stone, rounded by wear.
 * No cracks and no joint lines (Fred: "Wear is one filter, cracked another" -- Cracked Rock is cracked-rock.js).
 *
 * Round 4 (Fred on round 3: "Worn grain direction is too even"):
 *   1. Bedding -- the backbone. The beds are the level lines of (across the Flow Angle) + D, D a broad displacement
 *                 field (Flow Variation): they bend and fan, the local direction drifting by tens of degrees over a
 *                 board, without spreading into empty patches; above 0.6 they also close into folds and swirls. Flow
 *                 Angle stays the overall trend (Flow Variation 0 = straight beds).
 *                 Each bed is a broad slab with a fairly flat face (its own height, a gentle lean); where two beds meet
 *                 the surface steps in a smooth rounded step (a worn ledge, Wear = how rounded), and along its length
 *                 every step swells and pinches out, so beds merge and part. Where the beds squeeze together the steps
 *                 keep their width on the board.
 *   2. Cross-bedding -- the beds are cut into sets (packets of ~3 beds bounded by curved surfaces that cut across them).
 *                 A share of the sets (Cross Bedding) are cross-bedded: their foresets run ~27 deg to the set, curve down
 *                 to meet its base, and are truncated by the set above in a rounded step.
 *   3. Undercuts -- a few ledges carry a rounded groove under their lip: a deeper, shadowed shelf.
 *   4. Masses  -- big rounded masses over the beds (a soft billow, drawn out along the flow), polished smooth.
 *   5. Pitting -- a fine pitted grain, only in patches; the faces between stay polished.
 *   6. Seams   -- optional thin seams along the bed boundaries (default 0 = crack-free).
 * Round 3 had straight parallel beds at one angle on every seed (too even), narrower beds and lumpier faces; round 2 (a
 * soft billow of lobes) read too faint and blobby next to ref 8; round 1 sat on the Cracked Rock joint skeleton.
 * Mirror X: by default the beds run straight across the mirror line (laid on the unfolded board, the Cracked Rock /
 * Mars v2 precedent); the masses are mirrored, flat on the line (mirror-seam.js, a wide band); the fine pitting is simply
 * folded (a blend band smoothed it into a visible strip down the line). Beds Follow Symmetry = 1 mirrors the beds too.
 * Clean on the mesh: a step is at least 3 mesh cells wide, a seam at least 4, the finest grain wave at least 5; the
 * foresets' spacing is capped near a set's base so they never bunch below the mesh.
 */
import { mirrorSeam } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/mirror-seam.js';
import { h2, sm, symmetryOf, boardFrame, meshUnits } from './rock-blocks.js';

export const id = 'wornRock';
export const label = 'Worn Rock';
export const cMultiplier = 3.0;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-6 + 42, 4x6 board, the 0.5 / 99.5 percentiles
export const nominalRange = [0.11, 0.78];   // min 0.00, max 0.94; Mirror X 0.10 .. 0.77

export const tweaks = [
  { key: 'layering',   label: 'Layering',      default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'How strongly the bedding planes step into ledges' },
  { key: 'wear',       label: 'Wear',          default: 0.75, min: 0.0, max: 1.0, step: 0.05, desc: '0 = crisper ledges, 1 = heavily worn: every step rounded off' },
  { key: 'relief',     label: 'Relief',        default: 0.8,  min: 0.0, max: 1.0, step: 0.05, desc: 'Overall depth of the rock' },
  { key: 'massSize',   label: 'Size',          default: 1.0,  min: 0.4, max: 2.5, step: 0.05, desc: 'Size of the beds and masses' },
  { key: 'flowAngle',  label: 'Flow Angle',    default: 15,   min: -90, max: 90,  step: 1,    desc: 'Overall direction of the bedding (degrees; 0 = level)' },
  { key: 'flowVariation', label: 'Flow Variation', default: 0.6, min: 0.0, max: 1.0, step: 0.05, desc: '0 = straight parallel beds; higher = the beds bend, fan, swirl and fold' },
  { key: 'crossBedding', label: 'Cross Bedding', default: 0.5, min: 0.0, max: 1.0, step: 0.05, desc: 'Share of cross-bedded sets: beds at an angle, cut off by a curved surface' },
  { key: 'masses',     label: 'Masses',        default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Big rounded masses over the beds' },
  { key: 'undercuts',  label: 'Undercuts',     default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Deeper undercut ledges' },
  { key: 'pitting',    label: 'Pitting',       default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Fine pitted grain, in patches' },
  { key: 'seams',      label: 'Seams',         default: 0.0,  min: 0.0, max: 1.0, step: 0.05, desc: 'Thin seams along the beds (0 = none)' },
  { key: 'bedsFollowSymmetry', label: 'Beds Follow Symmetry', default: 0, min: 0, max: 1, step: 1, desc: 'Off: a bed crosses the mirror line as one bed. On: the beds are mirrored with the rest' },
];

const MIRROR_BAND = 0.04;   // su
const MIRROR_BAND_LOW = 0.1;   // su: the smooth masses meet their reflection over a wider band
const JIT = 0.75;           // bed spacing irregularity

// The per-board setup (constants + the sampling closure) is built once per heightmap: generateHeightmap hands every
// sample the same params and noiseRefs objects, so they key the cache (a new board, seed or tweak = new objects).
let cache = null;
export const fn = (su, sv, aspect, params, noiseRefs) => {
  if (!cache || cache.params !== params || cache.noiseRefs !== noiseRefs || cache.aspect !== aspect) {
    cache = { params, noiseRefs, aspect, run: build(aspect, params, noiseRefs) };
  }
  return cache.run(su, sv);
};

function build(aspect, params, noiseRefs) {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const noiseCoarse = noiseRefs.noiseCoarse ?? noiseWarp;
  const t = params.tweaks ?? {};
  const layering = t.layering ?? 0.7;
  const wear     = t.wear ?? 0.75;
  const relief   = t.relief ?? 0.8;
  const size     = (t.massSize ?? 1.0) * 0.65;   // Size 1 = the scale the round-3 sweeps ranked best
  const ang      = (t.flowAngle ?? 15) * Math.PI / 180;
  const fvar     = t.flowVariation ?? 0.6;
  const cross    = t.crossBedding ?? 0.5;
  const masses   = t.masses ?? 0.5;
  const under    = t.undercuts ?? 0.5;
  const pitting  = t.pitting ?? 0.5;
  const seams    = t.seams ?? 0.0;
  const follow   = (t.bedsFollowSymmetry ?? 0) >= 0.5;
  const seed = (Number.isFinite(params.seed) ? params.seed : 42) | 0;

  const f = scale * 0.9;
  const mesh = meshUnits(params, f * aspect);   // one mesh cell, in x/z units
  const spec = symmetryOf(params, noiseRefs, follow);
  const fr = {};
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const Lb = 0.55 * size;                       // mean bed thickness (x/z units; round 3: 0.45 * size)
  const wq = warpIntensity * size;
  const wMin = Math.max(1.5 * mesh / Lb, 0.05); // a step's half-width, in bed units: never under 3 mesh cells wide
  const wCrisp = wMin + (0.01 + 0.05 * wear) * size / Lb;    // a full step's half-width (bed units)
  const wPinch = 0.4;                           // a pinched-out step: a ramp across 0.8 of a bed
  const gf = Math.min(14.0, 1 / (5 * mesh));    // grain: finest wave >= 5 mesh cells
  const sw = Math.max(2 * mesh / Lb, 0.03);     // seam half-width, in bed units
  const g0 = h2(seed, 3, 5);
  // a bed system = one family of beds: key 0 = the main bedding, key 1 + set = a cross-bedded set's foresets
  const bnd = (k, key) => k + (h2(k, 7 + key * 131, seed) - 0.5) * JIT;           // boundary k, in bed units
  // bed k's height, about -1..1: a golden-ratio walk (neighbours always differ by a clear step) + a jitter
  const bedH = (k, key) => { const g = k * 0.6180339887 + g0 + key * 0.37; return (g - Math.floor(g)) * 1.6 - 0.8 + (h2(k, 11 + key * 131, seed) - 0.5) * 0.5; };
  const bedLean = (k, key) => (h2(k, 13 + key * 131, seed) - 0.5) * 0.5;          // a gentle lean: faces stay flat
  const stepW = (k, key, a) => {
    const n = noiseWarp.noise2(a * 0.55 / size + k * 3.71 + key * 1.9, k * 1.37 + 0.5);
    const strong = sm(n * 2.0 + 0.2 + 0.9 * layering);
    return wPinch + (wCrisp - wPinch) * strong;
  };
  const soft = (n, e) => Math.sqrt(n * n + e * e) - e;

  // FLOW VARIATION: the beds are the level lines of b + D (b = across the Flow Angle, a = along it), D a broad field.
  // Up to 0.6, D varies mostly ALONG the beds (its slope across them stays small), so the beds bend and fan by tens of
  // degrees but never spread apart into an empty patch; above 0.6 an even part fades in that closes them into folds
  // and swirls.
  const kD = 0.2 / size;
  const fBend = Math.min(fvar, 0.6) / 0.6, fFold = Math.max(0, fvar - 0.6) / 0.4;
  const D = (a, b) => {
    let d = fBend * 0.55 * noiseCoarse.noise2(a * kD + 61.7, b * kD * 0.35 + 23.3) / kD;
    if (fFold > 0) d += fFold * 0.6 * noiseCoarse.noise2(a * kD * 0.8 + 11.1, b * kD * 0.8 + 5.5) / kD;
    return d;
  };
  const eD = 0.02 * size;

  // one bed system's height at coordinate tt (bed units), along-coordinate a; gm widens the steps where the beds are
  // squeezed together (so a step keeps its width on the board). Leaves the nearest boundary distance in dNear / stepAmt.
  let dNear = 1, stepAmt = 0;
  const slab = (k, key, tt, l0, l1, a) => bedH(k, key) + bedLean(k, key) * (tt - (l0 + l1) * 0.5)
    + noiseFine.noise2(a * 0.8 / size + k * 5.31 + key * 2.7, k * 2.17 + 0.5) * 0.55
    + noiseFine.noise2(a * 2.6 / size + k * 1.93 + key * 3.1, k * 4.41 + 0.5) * 0.12;
  const system = (tt, a, key, gm) => {
    let i = Math.floor(tt);
    if (tt < bnd(i, key)) i--;
    else if (tt >= bnd(i + 1, key)) i++;
    const lo = bnd(i, key), hi = bnd(i + 1, key);
    const hOwn = slab(i, key, tt, lo, hi, a);
    const dLo = tt - lo, dHi = hi - tt;
    const wL = Math.min(stepW(i, key, a) * gm, 0.45), wH = Math.min(stepW(i + 1, key, a) * gm, 0.45);
    const wC = Math.min(wCrisp * gm, 0.45);
    let hb = hOwn, groove = 0, hLoN = NaN, hHiN = NaN;
    stepAmt = 0; dNear = Math.min(dLo, dHi) / gm;
    if (dLo < wL) { hLoN = slab(i - 1, key, tt, bnd(i - 1, key), lo, a); hb += (hLoN - hOwn) * 0.5 * (1 - sm(dLo / wL)); stepAmt = Math.max(stepAmt, 1 - dLo / wL); }
    if (dHi < wH) { hHiN = slab(i + 1, key, tt, hi, bnd(i + 2, key), a); hb += (hHiN - hOwn) * 0.5 * (1 - sm(dHi / wH)); stepAmt = Math.max(stepAmt, 1 - dHi / wH); }
    // undercuts: a few strong boundaries carry a rounded groove at the foot of the step, on the lower bed's side
    if (under > 0) {
      for (let q = 0; q < 2; q++) {
        const k = q === 0 ? i : i + 1, d = q === 0 ? dLo : dHi, w = q === 0 ? wL : wH;
        if (h2(k, 17 + key * 131, seed) > 0.06 + 0.4 * under || d > w * 1.5) continue;
        let hN = q === 0 ? hLoN : hHiN;
        if (Number.isNaN(hN)) hN = q === 0 ? slab(i - 1, key, tt, bnd(i - 1, key), lo, a) : slab(i + 1, key, tt, hi, bnd(i + 2, key), a);
        if (hOwn >= hN) continue;                                    // only on the lower bed
        const g = (d - w * 0.9) / (w * 0.6);
        if (g > -1 && g < 1) {
          const crisp = Math.max(0, 1 - (w - wC) / (wPinch * gm - wC + 1e-9));   // fades where the ledge pinches out
          const along = sm(noiseWarp.noise2(a * 1.2 / size + k * 9.13 + key, k * 0.71) * 2.5 + 0.2);   // deep in places
          groove = Math.max(groove, (1 - g * g) * (1 - g * g) * (hN - hOwn) * crisp * along);
        }
      }
    }
    return hb - groove * under * 0.6;
  };

  // CROSS-BEDDING: the bedding is cut into sets (thick packets bounded by curved surfaces that cut across the beds). A
  // share of the sets are cross-bedded: their beds (foresets) run at an angle to the set, curving down to meet its base
  // tangentially, and are truncated by the set above -- a rounded step along the bounding surface.
  const SETN = 3.2;                                     // beds per set
  const isCross = (s) => h2(s, 23, seed) < cross * 0.75;
  const Lc = 2.6, KF = 5, EF = 0.15;                               // foresets: spacing along the set (bed units), count across a set (~27 deg)
  const setSys = (s, ts, tb, a, gm) => {
    if (!isCross(s)) return system(tb, a, 0, gm);
    const us = Math.max(0, ts - s);
    const dir = h2(s, 29, seed) < 0.5 ? -1 : 1;
    // the foresets curve down toward the set's base (sqrt), their spacing capped (eF) so they never bunch below the mesh
    const r = Math.sqrt(us + EF);
    const tc = dir * (a / Lb) / Lc + KF * (r - Math.sqrt(EF)) + h2(s, 31, seed) * 7;
    const gmC = Math.max(1, gm * Math.hypot(1 / Lc, KF / (2 * SETN * r)));   // how squeezed the foresets are
    return system(tc, a, 1 + (s & 1023), gmC) * 0.9 + (h2(s, 37, seed) - 0.5) * 0.6;
  };
  const wSet = Math.min(wCrisp * 1.6 / SETN, 0.2);      // the truncation step's half-width (set units)

  // the beds at board point (X, Z) (x/z units): main bedding + sets + undercuts + seams
  let n1 = 0, n2b = 0;
  const beds = (X, Z) => {
    n1 = noiseWarp.noise2(X * 0.45 / size + 5.1, Z * 0.45 / size + 1.7);
    n2b = noiseWarp.noise2(X * 0.45 / size + 12.3, Z * 0.45 / size + 8.9);
    const Xw = X + (n1 * 0.35 + noiseWarp.noise2(X * 1.4 / size + 2.2, Z * 1.4 / size + 7.4) * 0.08) * wq;
    const Zw = Z + (n2b * 0.35 + noiseWarp.noise2(X * 1.4 / size + 9.6, Z * 1.4 / size + 3.8) * 0.08) * wq;
    const a = Xw * ca + Zw * sa;
    let b = -Xw * sa + Zw * ca, gm = 1;
    if (fvar > 0) {
      const d0 = D(a, b), da = (D(a + eD, b) - d0) / eD, db = (D(a, b + eD) - d0) / eD;
      b += d0;
      gm = Math.min(Math.max(Math.hypot(da, 1 + db), 1), 3);   // how squeezed the beds are here
    }
    const tb = b / Lb + n1 * 0.5 + noiseWarp.noise2(a * 1.2 / size + 3.3, b * 0.3 / size + 6.1) * 0.45;   // across the beds (bed units)
    let hb;
    if (cross > 0) {
      const ts = tb / SETN + noiseCoarse.noise2(a * 0.7 / size + 19.1, b * 0.5 / size + 2.9) * 0.25;   // across the sets
      const s = Math.floor(ts), us = ts - s;
      hb = setSys(s, ts, tb, a, gm);
      const dn = dNear, st = stepAmt;
      const ws = Math.min(wSet * gm, 0.3);
      // the bounding surfaces: a rounded step where a cross-bedded set meets its neighbour
      if (us < ws && (isCross(s) || isCross(s - 1))) hb += (setSys(s - 1, ts, tb, a, gm) - hb) * 0.5 * (1 - sm(us / ws));
      else if (1 - us < ws && (isCross(s) || isCross(s + 1))) hb += (setSys(s + 1, ts, tb, a, gm) - hb) * 0.5 * (1 - sm((1 - us) / ws));
      dNear = dn; stepAmt = st;
    } else hb = system(tb, a, 0, gm);
    let h = hb * (0.35 + 0.65 * layering) * 0.26;
    // seams along the bed boundaries
    if (seams > 0 && dNear < sw) h -= (1 - sm(dNear / sw)) * seams * 0.035 * (0.4 + 0.6 * stepAmt);
    return h;
  };

  // the masses and the broad swell (smooth: mirrored with a flat mirror line)
  const restLow = (X, Z, n2 = noiseWarp.noise2(X * 0.45 / size + 12.3, Z * 0.45 / size + 8.9)) => {
    let h = n2 * 0.05;                         // broad swell
    if (masses > 0) {                          // big rounded masses, polished: a soft billow drawn out along the flow
      const a = X * ca + Z * sa, b = -X * sa + Z * ca;
      const mA = a / (0.55 * size * 1.6), mB = b / (0.55 * size);
      const m = soft(noiseFine.noise2(mA + 31.7, mB + 4.1), 0.18) * 0.7 + soft(noiseFine.noise2(mA * 2.1 + 7.3, mB * 2.1 + 19.9), 0.12) * 0.1;
      h += (m - 0.18) * masses * 0.6;
    }
    return h;
  };
  // pitting, in patches (polished faces between): fine, so it is simply folded (no blend band: blending a fine grain
  // with its reflection smooths it into a visible strip down the mirror line)
  const pits = (X, Z) => {
    if (pitting <= 0) return 0;
    const patch = sm(noiseWarp.noise2(X * 1.1 / size + 41.3, Z * 1.1 / size + 17.9) * 2.4 + pitting * 1.2 - 0.7);
    if (patch <= 0) return 0;
    const g1 = noiseFine.noise2(X * gf + 17.7, Z * gf + 3.1);
    const g2 = noiseFine.noise2(X * gf * 0.47 + 8.3, Z * gf * 0.47 + 22.1);
    const pit = g1 < -0.1 ? g1 + 0.1 : 0;
    return (g1 * 0.012 + pit * 0.04 + (0.25 - Math.abs(g2)) * 0.016) * patch * pitting;
  };

  let sv0 = 0;
  const lowFolded = (s) => {
    boardFrame(s, sv0, params, noiseRefs, spec, fr);
    return restLow(fr.gx * f * aspect, fr.gz * f);
  };
  const bedsFolded = (s) => {
    boardFrame(s, sv0, params, noiseRefs, spec, fr);
    return beds(fr.gx * f * aspect, fr.gz * f);
  };
  const OUT = 1.9;
  return (su, sv) => {
    sv0 = sv;
    boardFrame(su, sv, params, noiseRefs, spec, fr);
    const X = fr.gx * f * aspect, Z = fr.gz * f;
    const hp = pits(X, Z);
    // the beds: on the unfolded board under symmetry (straight across the mirror line), else folded with a flat line
    const hb = spec.unfold ? beds(fr.ux * f * aspect, fr.uz * f) : (spec.fx ? mirrorSeam(bedsFolded, su, MIRROR_BAND) : beds(X, Z));
    const hl = spec.fx ? mirrorSeam(lowFolded, su, MIRROR_BAND_LOW) : spec.unfold ? restLow(X, Z) : restLow(X, Z, n2b);   // n2b: the beds' own swell at (X, Z)
    return 0.5 + (hb + hl + hp) * relief * OUT;
  };
}
