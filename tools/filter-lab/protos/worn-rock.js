/**
 * Worn Rock (Filter Lab prototype, Fred 2026-12-26). Designed from Fred's rock reference photos (the pitted rock skin,
 * the granite face, the weathered blocks, the dark rock worn smooth): weathered, rounded rock masses. No cracks and no
 * joint lines (round 2, Fred: "Wear is one filter, cracked another" -- Cracked Rock is cracked-rock.js).
 *
 *   1. Masses -- a soft "billow": |noise| with its V rounded off (sqrt(n^2 + e^2)), on a warped field drawn out along
 *                Flow Angle. Each lobe is a rounded rock mass; where two meet the noise crosses zero and the surface
 *                dips into a soft hollow, never a groove (Wear = how soft and wide the hollows are). A second, smaller
 *                billow adds lobes on the big masses, so they melt into each other.
 *   2. Worn planes -- the tops are cut by a gently tilted plane (smooth minimum): flattened, worn faces; below it soft
 *                worn ledges (a terrace whose treads flatten and whose risers stay rounded: no crease).
 *   3. Swells -- a broad undulation under everything.
 *   4. Runnels -- gentle erosion runnels running down the face, in patches.
 *   5. Skin   -- a fine granular, pitted grain all over (two octaves) + coarser granules.
 *   6. Seams  -- optional thin seams along the bottom of the hollows (default 0 = none).
 * (A first round-2 try -- a soft union of jittered domes -- read as cobblestones: every mass a separate pebble.)
 * Defaults from the round-2 scorer sweeps (DINOv2 vs Fred's refs 1, 2, 5, 8; seeds 42, 1, 2) + the eye: the scorer
 * prefers low relief (0.3); 0.5 is kept so the carving is not shallower than the other filters.
 * Clean on the mesh: the finest grain wave is at least 5 mesh cells long, a runnel / seam at least 4 mesh cells wide.
 * The mirror line is flat (mirror-seam.js); the masses keep their shape with and without Mirror X (rock-blocks.js
 * boardFrame).
 */
import { mirrorSeam } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/mirror-seam.js';
import { sm, smin, symmetryOf, boardFrame, meshUnits } from './rock-blocks.js';

export const id = 'wornRock';
export const label = 'Worn Rock';
export const cMultiplier = 3.0;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-6 + 42, 4x6 board, the 0.5 / 99.5 percentiles
export const nominalRange = [0.31, 0.58]; // p0.5 0.310, p99.5 0.584 (Mirror X and no mirror)

export const tweaks = [
  { key: 'wear',       label: 'Wear',          default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: '0 = masses meet in tighter hollows, 1 = heavily worn: the masses melt into each other' },
  { key: 'massSize',   label: 'Mass Size',     default: 0.85,  min: 0.4, max: 2.5, step: 0.05, desc: 'Size of the rock masses' },
  { key: 'relief',     label: 'Mass Relief',   default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'How far the masses swell above their hollows' },
  { key: 'flowAngle',  label: 'Flow Angle',    default: 15,   min: -90, max: 90,  step: 1,    desc: 'Direction the masses are drawn out along (degrees; 0 = level)' },
  { key: 'stretch',    label: 'Stretch',       default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'How drawn out the masses are (0 = round)' },
  { key: 'flatten',    label: 'Worn Planes',   default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'Flattened, worn faces on the masses' },
  { key: 'runnels',    label: 'Runnels',       default: 0.35, min: 0.0, max: 1.0, step: 0.05, desc: 'Gentle erosion runnels down the face' },
  { key: 'grain',      label: 'Surface Grain', default: 0.85,  min: 0.0, max: 1.0, step: 0.05, desc: 'Granular, pitted skin' },
  { key: 'seams',      label: 'Seams',         default: 0.0,  min: 0.0, max: 1.0, step: 0.05, desc: 'Thin seams along the hollows (0 = none)' },
];

const MIRROR_BAND = 0.04;   // su
const TERRACE = 0.13;       // the worn ledges' step (mass height units)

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
  const wear    = t.wear ?? 0.7;
  const size    = t.massSize ?? 0.85;
  const relief  = t.relief ?? 0.5;
  const ang     = (t.flowAngle ?? 15) * Math.PI / 180;
  const stretch = t.stretch ?? 0.7;
  const flat    = t.flatten ?? 0.7;
  const runnels = t.runnels ?? 0.35;
  const grain   = t.grain ?? 0.85;
  const seams   = t.seams ?? 0.0;

  const f = scale * 0.9;
  const mesh = meshUnits(params, f * aspect);   // one mesh cell, in x/z units
  const spec = symmetryOf(params, noiseRefs, true);
  const fr = {};
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const L = 0.75 * size;                      // the big masses' wavelength-ish (x/z units)
  const E = 1 + 1.2 * stretch;                // drawn out along the flow
  const e1 = 0.05 + 0.2 * wear, e2 = 0.04 + 0.14 * wear;   // the hollows' softness
  const wq = warpIntensity * size;
  const gf = Math.min(14.0, 1 / (5 * mesh));  // grain: finest wave >= 5 mesh cells
  const rk = 2.2 / size;                      // runnels: across-frequency
  const rw = Math.max(0.42, 4 * mesh * rk * 1.2);   // runnel half-width, in noise units
  const soft = (n, e) => Math.sqrt(n * n + e * e) - e;

  const sample = (s) => {
    boardFrame(s, sv0, params, noiseRefs, spec, fr);
    const X = fr.gx * f * aspect, Z = fr.gz * f;
    // a broad warp: the masses are organic; its first octave is also the broad swell and the worn planes' tilt
    const n1 = noiseWarp.noise2(X * 0.6 / size + 5.1, Z * 0.6 / size + 1.7);
    const n2 = noiseWarp.noise2(X * 0.6 / size + 12.3, Z * 0.6 / size + 8.9);
    const wx = (n1 * 0.45 + noiseWarp.noise2(X * 1.7 / size + 2.2, Z * 1.7 / size + 7.4) * 0.15) * wq;
    const wz = (n2 * 0.45 + noiseWarp.noise2(X * 1.7 / size + 9.6, Z * 1.7 / size + 3.8) * 0.15) * wq;
    const Xw = X + wx, Zw = Z + wz;
    const a = (Xw * ca + Zw * sa) / (L * E), b = (-Xw * sa + Zw * ca) / L;

    // 1. masses: a big soft billow + smaller lobes
    const m1 = noiseFine.noise2(a + 31.7, b + 4.1);
    const m2 = noiseFine.noise2(a * 2.1 + 7.3, b * 2.1 + 19.9);
    let hm = soft(m1, e1) * 0.5 + soft(m2, e2) * 0.17;
    // 2. worn planes: the tops cut off by a gently tilted plane
    if (flat > 0) {
      // the tops cut by a gently tilted plane, and soft worn ledges below it: a terrace whose treads are flattened and
      // whose risers stay rounded (a smoothstep of a smoothstep: no crease anywhere)
      hm = smin(hm, 0.36 - 0.2 * flat + n2 * 0.08, 0.06);
      const tq = (hm + n2 * 0.05) / TERRACE, tf = Math.floor(tq), tr = sm(sm(tq - tf));
      hm += ((tf + tr) * TERRACE - hm - n2 * 0.05) * flat * 0.7;
    }
    let h = 0.34 + hm * relief * 2.1;
    // 3. broad swell
    h += n1 * 0.06 * (0.4 + relief);

    // 6. seams along the bottom of the big hollows, in patches
    if (seams > 0) {
      const sw = Math.max(0.025, 4 * mesh / L * 0.9);
      const q = Math.abs(m1) / sw;
      if (q < 1) h -= (1 - sm(q)) * seams * 0.05 * sm(n2 * 2 + 0.6);
    }

    // 4. runnels down the face (along z), wandering with the warp, in patches
    if (runnels > 0) {
      const n = noiseFine.noise2(X * rk + wz * 2.5 + 3.3, Z * rk * 0.16 + 7.1);
      const q = Math.abs(n) / rw;
      if (q < 1) {
        const patch = sm(n2 * 1.6 + 0.45);
        const r = 1 - q;
        h -= r * r * (3 - 2 * r) * patch * runnels * 0.045;
      }
    }

    // 5. skin: fine pitted grain all over + coarser granules
    if (grain > 0) {
      const g1 = noiseFine.noise2(X * gf + 17.7, Z * gf + 3.1);
      const g2 = noiseFine.noise2(X * gf * 0.47 + 8.3, Z * gf * 0.47 + 22.1);
      const g3 = noiseFine.noise2(X * gf * 0.21 + 41.9, Z * gf * 0.21 + 13.6);
      const pit = g1 < -0.12 ? (g1 + 0.12) : 0;                // the low half of the fine wave dips deeper: pits
      h += (g1 * 0.02 + (0.25 - Math.abs(g2)) * 0.03 + pit * 0.025 + g3 * 0.012) * grain;
    }
    return h;
  };
  let sv0 = 0;
  return (su, sv) => { sv0 = sv; return mirrorSeam(sample, su, MIRROR_BAND); };
}
