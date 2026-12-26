/**
 * Worn Rock (Filter Lab prototype, Fred 2026-12-26). Designed from Fred's rock reference photos -- above all ref 8, the
 * dark rock worn smooth (also the pitted skin, the granite face, the weathered blocks): layered stone, rounded by wear.
 * No cracks and no joint lines (Fred: "Wear is one filter, cracked another" -- Cracked Rock is cracked-rock.js).
 *
 * Round 3 (ref 8: "bold smooth slabs, long flowing seams and shelves, polished faces, a few undercut ledges"):
 *   1. Bedding -- the backbone. Long bedding planes along Flow Angle, warped and bent, at irregular spacing. Each bed
 *                 is a slab with its own height and lean; where two beds meet the surface steps up or down in a smooth
 *                 rounded step (a worn ledge, Wear = how rounded). Along its length every step swells and pinches
 *                 out (it widens into a gentle ramp), so beds merge and part like real bedding.
 *   2. Undercuts -- a few ledges carry a rounded groove under their lip: a deeper, shadowed shelf.
 *   3. Masses  -- big rounded masses over the beds (a soft billow, drawn out along the flow), polished smooth.
 *   4. Pitting -- a fine pitted grain, only in patches; the faces between stay polished.
 *   5. Seams   -- optional thin seams along the bed boundaries (default 0 = crack-free).
 * Round 2 (a soft billow of lobes with flattened tops) read too faint and blobby next to ref 8; round 1 sat on the
 * Cracked Rock joint skeleton.
 * Mirror X: by default the beds run straight across the mirror line (laid on the unfolded board, the Cracked Rock /
 * Mars v2 precedent); the masses and the pitted skin are mirrored, flat on the line (mirror-seam.js). Beds Follow
 * Symmetry = 1 mirrors the beds too (they meet the line as chevrons).
 * Clean on the mesh: a step is at least 3 mesh cells wide, a seam at least 4, the finest grain wave at least 5.
 */
import { mirrorSeam } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/mirror-seam.js';
import { h2, sm, symmetryOf, boardFrame, meshUnits } from './rock-blocks.js';

export const id = 'wornRock';
export const label = 'Worn Rock';
export const cMultiplier = 3.0;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-6 + 42, 4x6 board, the 0.5 / 99.5 percentiles
export const nominalRange = [0.12, 0.80];   // min 0.01, max 0.95; Mirror X the same

export const tweaks = [
  { key: 'layering',   label: 'Layering',      default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'How strongly the bedding planes step into ledges' },
  { key: 'wear',       label: 'Wear',          default: 0.75, min: 0.0, max: 1.0, step: 0.05, desc: '0 = crisper ledges, 1 = heavily worn: every step rounded off' },
  { key: 'relief',     label: 'Relief',        default: 0.8,  min: 0.0, max: 1.0, step: 0.05, desc: 'Overall depth of the rock' },
  { key: 'massSize',   label: 'Size',          default: 1.0,  min: 0.4, max: 2.5, step: 0.05, desc: 'Size of the beds and masses' },
  { key: 'flowAngle',  label: 'Flow Angle',    default: 15,   min: -90, max: 90,  step: 1,    desc: 'Direction of the bedding (degrees; 0 = level)' },
  { key: 'masses',     label: 'Masses',        default: 0.75, min: 0.0, max: 1.0, step: 0.05, desc: 'Big rounded masses over the beds' },
  { key: 'undercuts',  label: 'Undercuts',     default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Deeper undercut ledges' },
  { key: 'pitting',    label: 'Pitting',       default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Fine pitted grain, in patches' },
  { key: 'seams',      label: 'Seams',         default: 0.0,  min: 0.0, max: 1.0, step: 0.05, desc: 'Thin seams along the beds (0 = none)' },
  { key: 'bedsFollowSymmetry', label: 'Beds Follow Symmetry', default: 0, min: 0, max: 1, step: 1, desc: 'Off: a bed crosses the mirror line as one bed. On: the beds are mirrored with the rest' },
];

const MIRROR_BAND = 0.04;   // su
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
  const t = params.tweaks ?? {};
  const layering = t.layering ?? 0.7;
  const wear     = t.wear ?? 0.75;
  const relief   = t.relief ?? 0.8;
  const size     = (t.massSize ?? 1.0) * 0.65;   // Size 1 = the scale the round-3 sweeps ranked best
  const ang      = (t.flowAngle ?? 15) * Math.PI / 180;
  const masses   = t.masses ?? 0.75;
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
  const Lb = 0.45 * size;                       // mean bed thickness (x/z units)
  const wq = warpIntensity * size;
  const wMin = Math.max(1.5 * mesh / Lb, 0.06); // a step's half-width, in bed units: never under 3 mesh cells wide
  const wCrisp = wMin + (0.015 + 0.07 * wear) * size / Lb;   // a full step's half-width (bed units)
  const wPinch = 0.4;                           // a pinched-out step: a ramp across 0.8 of a bed
  const gf = Math.min(14.0, 1 / (5 * mesh));    // grain: finest wave >= 5 mesh cells
  const sw = Math.max(2 * mesh / Lb, 0.03);     // seam half-width, in bed units
  const bnd = (k) => k + (h2(k, 7, seed) - 0.5) * JIT;                 // bed boundary k, in bed units
  // bed k's height, about -1..1: a golden-ratio walk (neighbours always differ by a clear step) + a jitter
  const g0 = h2(seed, 3, 5);
  const bedH = (k) => { const g = k * 0.6180339887 + g0; return (g - Math.floor(g)) * 1.6 - 0.8 + (h2(k, 11, seed) - 0.5) * 0.5; };
  const bedLean = (k) => (h2(k, 13, seed) - 0.5) * 0.9;                // bed k's lean across the beds (per bed)
  // a boundary's half-width here: crisp where the ledge is strong, a broad ramp where it pinches out
  const stepW = (k, a) => {
    const n = noiseWarp.noise2(a * 0.55 / size + k * 3.71, k * 1.37 + 0.5);
    const strong = sm(n * 2.0 + 0.2 + 0.9 * layering);
    return wPinch + (wCrisp - wPinch) * strong;
  };
  const soft = (n, e) => Math.sqrt(n * n + e * e) - e;

  // the warped flow frame at board point (X, Z): n1 / n2 (broad noise), a (along the flow), b (across)
  let n1 = 0, n2 = 0, fa = 0, fb = 0;
  const flowFrame = (X, Z) => {
    n1 = noiseWarp.noise2(X * 0.45 / size + 5.1, Z * 0.45 / size + 1.7);
    n2 = noiseWarp.noise2(X * 0.45 / size + 12.3, Z * 0.45 / size + 8.9);
    const Xw = X + (n1 * 0.35 + noiseWarp.noise2(X * 1.4 / size + 2.2, Z * 1.4 / size + 7.4) * 0.08) * wq;
    const Zw = Z + (n2 * 0.35 + noiseWarp.noise2(X * 1.4 / size + 9.6, Z * 1.4 / size + 3.8) * 0.08) * wq;
    fa = Xw * ca + Zw * sa; fb = -Xw * sa + Zw * ca;
  };
  // each bed varies along its length too (a slab rises and sinks), so the beds read as separate slabs and masses
  let tb = 0, ta = 0;
  const slab = (k, l0, l1) => bedH(k) + bedLean(k) * (tb - (l0 + l1) * 0.5) + noiseFine.noise2(ta * 1.1 / size + k * 5.31, k * 2.17 + 0.5) * 0.9
    + noiseFine.noise2(ta * 2.6 / size + k * 1.93, k * 4.41 + 0.5) * 0.3;

  // 1, 2, 5: the beds, undercuts and seams (flowFrame already called for this point)
  const beds = () => {
    const a = fa, b = fb;
    ta = a;
    tb = b / Lb + n1 * 0.5 + noiseWarp.noise2(a * 1.2 / size + 3.3, b * 0.3 / size + 6.1) * 0.45;   // across the beds (bed units)
    // bed i's slab, stepped against its neighbours at the two nearest boundaries
    let i = Math.floor(tb);
    if (tb < bnd(i)) i--;
    else if (tb >= bnd(i + 1)) i++;
    const lo = bnd(i), hi = bnd(i + 1);
    const hOwn = slab(i, lo, hi);
    const dLo = tb - lo, dHi = hi - tb;
    const wL = stepW(i, a), wH = stepW(i + 1, a);
    let hb = hOwn, stepAmt = 0, groove = 0;
    let hLoN = 0, hHiN = 0;
    if (dLo < wL) {
      hLoN = slab(i - 1, bnd(i - 1), lo);
      hb += (hLoN - hOwn) * 0.5 * (1 - sm(dLo / wL));
      stepAmt = Math.max(stepAmt, 1 - dLo / wL);
    }
    if (dHi < wH) {
      hHiN = slab(i + 1, hi, bnd(i + 2));
      hb += (hHiN - hOwn) * 0.5 * (1 - sm(dHi / wH));
      stepAmt = Math.max(stepAmt, 1 - dHi / wH);
    }
    // 2. undercuts: a few strong boundaries carry a rounded groove at the foot of the step, on the lower bed's side
    if (under > 0) {
      for (let q = 0; q < 2; q++) {
        const k = q === 0 ? i : i + 1, d = q === 0 ? dLo : dHi, w = q === 0 ? wL : wH;
        if (h2(k, 17, seed) > 0.06 + 0.4 * under || d > w * 1.5) continue;
        const hN = q === 0 ? (dLo < wL ? hLoN : slab(i - 1, bnd(i - 1), lo)) : (dHi < wH ? hHiN : slab(i + 1, hi, bnd(i + 2)));
        if (hOwn >= hN) continue;                                    // only on the lower bed
        const g = (d - w * 0.9) / (w * 0.6);
        if (g > -1 && g < 1) {
          const crisp = 1 - (w - wCrisp) / (wPinch - wCrisp + 1e-9);   // fades where the ledge pinches out
          const along = sm(noiseWarp.noise2(a * 1.2 / size + k * 9.13, k * 0.71) * 2.5 + 0.2);   // deep in places
          groove = Math.max(groove, (1 - g * g) * (1 - g * g) * (hN - hOwn) * crisp * along);
        }
      }
    }
    let h = hb * (0.35 + 0.65 * layering) * 0.2 - groove * under * 0.12;

    // 5. seams along the bed boundaries
    if (seams > 0) {
      const d = Math.min(dLo, dHi);
      if (d < sw) h -= (1 - sm(d / sw)) * seams * 0.035 * (0.4 + 0.6 * stepAmt);
    }

    return h;
  };

  // 3, 4: the masses, the broad swell and the pitting (flowFrame already called for this point)
  const rest = (X, Z) => {
    const a = fa, b = fb;
    let h = 0;
    // 3. big rounded masses, polished: a soft billow drawn out along the flow
    if (masses > 0) {
      const mA = a / (0.55 * size * 1.6), mB = b / (0.55 * size);
      const m = soft(noiseFine.noise2(mA + 31.7, mB + 4.1), 0.18) * 0.7 + soft(noiseFine.noise2(mA * 2.1 + 7.3, mB * 2.1 + 19.9), 0.12) * 0.25;
      h += (m - 0.18) * masses * 0.6;
    }
    h += n2 * 0.05;                            // broad swell

    // 4. pitting, in patches (polished faces between)
    if (pitting > 0) {
      const patch = sm(noiseWarp.noise2(X * 1.1 / size + 41.3, Z * 1.1 / size + 17.9) * 2.4 + pitting * 1.2 - 0.7);
      if (patch > 0) {
        const g1 = noiseFine.noise2(X * gf + 17.7, Z * gf + 3.1);
        const g2 = noiseFine.noise2(X * gf * 0.47 + 8.3, Z * gf * 0.47 + 22.1);
        const pit = g1 < -0.1 ? g1 + 0.1 : 0;
        h += (g1 * 0.012 + pit * 0.04 + (0.25 - Math.abs(g2)) * 0.016) * patch * pitting;
      }
    }
    return h;
  };

  const sample = (s) => {      // everything on the folded board (no symmetry, or Beds Follow Symmetry)
    boardFrame(s, sv0, params, noiseRefs, spec, fr);
    const X = fr.gx * f * aspect, Z = fr.gz * f;
    flowFrame(X, Z);
    return 0.5 + (beds() + rest(X, Z)) * relief * 1.9;
  };
  const restFolded = (s) => {
    boardFrame(s, sv0, params, noiseRefs, spec, fr);
    const X = fr.gx * f * aspect, Z = fr.gz * f;
    flowFrame(X, Z);
    return rest(X, Z);
  };
  let sv0 = 0;
  return (su, sv) => {
    sv0 = sv;
    if (spec.unfold) {
      // the beds on the unfolded board (straight across the mirror line); the masses and the skin mirrored
      boardFrame(su, sv, params, noiseRefs, spec, fr);
      flowFrame(fr.ux * f * aspect, fr.uz * f);
      const hb = beds();
      return 0.5 + (hb + mirrorSeam(restFolded, su, MIRROR_BAND)) * relief * 1.9;
    }
    return mirrorSeam(sample, su, MIRROR_BAND);
  };
}
