/**
 * Cracked Rock (Filter Lab prototype, Fred 2026-12-26). Designed from Fred's rock-face reference photos (the fractured
 * cliff, the slate cleavage, the top-down jointed surface): a fractured rock face. Angular blocks with flat split
 * planes along joint directions, and a crack network at three sizes.
 *
 *   1. Blocks  -- rock-blocks.js: slabs along Joint Angle cut by cross joints; each block a flat plane with its own
 *                 height and lean, meeting its neighbours at crisp steps.
 *   2. Main fractures -- every joint and diagonal split is a crack; it opens and closes along its length.
 *   3. Medium cracks  -- a polygonal network running ACROSS the blocks, in patches.
 *   4. Hairlines      -- fine cracks along the cleavage, in patches.
 *   5. Skin    -- a light grain + striations along the cleavage.
 * Not Cracked Earth (core/noise/cracked.js): that one is a single warped Voronoi (rounded mud cells, one crack size,
 * no direction); here the blocks are straight-sided, stepped and leaning, follow a joint direction, and carry cracks
 * at three sizes.
 * Clean on the mesh: a step is a blend at least 2.5 mesh cells wide and a crack is a round-bottomed groove at least
 * 5 mesh cells wide (cells.js meshCellsInLattice, the real board's mesh); the grain's finest wave is at least 4 mesh
 * cells long. The mirror line is flat (mirror-seam.js).
 */
import { cellGap, meshCellsInLattice } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/cells.js';
import { mirrorSeam } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/mirror-seam.js';
import { rockBlocks, h2, sm } from './rock-blocks.js';

export const id = 'crackedRock';
export const label = 'Cracked Rock';
export const cMultiplier = 3.0;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-6 + 42, 4x6 board, the 0.5 / 99.5 percentiles
export const nominalRange = [0.15, 0.77]; // p0.5 0.147, p99.5 0.766 (Mirror X and no mirror)

export const tweaks = [
  { key: 'cracks',     label: 'Cracks',       default: 0.6, min: 0.0, max: 1.0, step: 0.05, desc: 'Depth of the main fractures' },
  { key: 'fineCracks', label: 'Fine Cracks',  default: 0.5, min: 0.0, max: 1.0, step: 0.05, desc: 'Amount of medium cracks and hairlines across the blocks' },
  { key: 'jointAngle', label: 'Joint Angle',  default: 35,  min: -90, max: 90,  step: 1,    desc: 'Direction of the main joints (degrees; 0 = level)' },
  { key: 'blockSize',  label: 'Block Size',   default: 1.0, min: 0.4, max: 2.5, step: 0.05, desc: 'Size of the rock blocks' },
  { key: 'relief',     label: 'Block Relief', default: 0.6, min: 0.0, max: 1.0, step: 0.05, desc: 'How far the blocks step and lean against each other' },
  { key: 'grain',      label: 'Surface Grain', default: 0.4, min: 0.0, max: 1.0, step: 0.05, desc: 'Granular skin and cleavage striations' },
];

const MIRROR_BAND = 0.04;   // su
const RISER_CELLS = 1.25;   // half-width of a step blend, in mesh cells
const GROOVE_CELLS = 2.5;   // half-width of a crack, in mesh cells

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const cracks = t.cracks ?? 0.6;
  const fine   = t.fineCracks ?? 0.5;
  const size   = (t.blockSize ?? 1.0) * 0.7;
  const relief = t.relief ?? 0.6;
  const grain  = t.grain ?? 0.4;
  const seed = (Number.isFinite(params.seed) ? params.seed : 42) | 0;

  const f = scale * 0.9;
  const mesh = meshCellsInLattice(params, f * aspect, 1);   // one mesh cell, in x/z units
  const eGroove = Math.max(GROOVE_CELLS * mesh, 0.02 * size);
  const blocks = rockBlocks({
    noiseFine, noiseWarp, seed, angleDeg: t.jointAngle ?? 35, size,
    relief: relief * 0.9, lean: relief * 1.3, warp: 0.09 * warpIntensity * size, bend: 0.45 * warpIntensity * size, crossSpread: 1.3,
    eRise: RISER_CELLS * mesh,
  });
  const o = {};

  const sample = (s) => {
    const x0 = s * f * aspect, z0 = sv * f;
    blocks(x0, z0, o);
    let h = o.h;
    const { x, z, p1, pa } = o;

    // a crisp bevel on each block edge (a fresh split is never a knife edge on the mesh)
    { const r = 1 - sm(o.edge / (0.045 * size)); h -= r * r * 0.03; }

    if (cracks > 0) {
      // main fractures: the joints. Round-bottomed; each opens and closes along its length.
      if (o.d1 < eGroove) {
        const open = sm(0.55 + noiseWarp.noise2(pa * 0.9 / size + o.b1 * 3.7, o.b1 * 5.3 + 0.5) * 1.6);
        h -= (1 - sm(o.d1 / eGroove)) * cracks * 0.2 * (0.3 + 0.7 * open);
      }
      if (o.dj < eGroove) {
        h -= (1 - sm(o.dj / eGroove)) * cracks * 0.2 * (0.15 + 0.85 * h2(o.jb, o.i1, seed + 8));
      }
      if (o.d3 < eGroove) h -= (1 - sm(o.d3 / eGroove)) * cracks * 0.11;   // the diagonal splits: shallower
    }
    if (fine > 0) {
      // medium cracks: a polygonal network across the blocks, in patches
      const mw = Math.max(GROOVE_CELLS * mesh, 0.016 * size);
      const mg = cellGap(x * 1.15 / size + 21.7, z * 1.15 / size + 4.2, seed + 11, 0.9) * size / 2.3;
      if (mg < mw) {
        const patch = sm(noiseWarp.noise2(x * 0.6 / size + 1.4, z * 0.6 / size + 6.6) * 2.4 + fine * 1.3 - 0.45);
        h -= (1 - sm(mg / mw)) * fine * 0.13 * patch;
      }
      // hairlines along the cleavage, in patches (cell walls of a lattice stretched along the slabs)
      const hw = Math.max(GROOVE_CELLS * 0.75 * mesh, 0.012 * size);
      const hg = cellGap(pa * 1.2 / size + 3.3, p1 * 3.6 / size + 7.1, seed + 9, 0.95) * size / 2.4;
      if (hg < hw) {
        const patch = sm(noiseWarp.noise2(x * 0.9 / size + 9.1, z * 0.9 / size + 3.3) * 2.2 + fine * 1.2 - 0.5);
        h -= (1 - sm(hg / hw)) * fine * 0.075 * patch;
      }
    }
    // skin: grain + striations along the cleavage; the finest wave stays >= 4 mesh cells long
    if (grain > 0) {
      const gf = Math.min(5.0, 1 / (8 * mesh)), sf = Math.min(9.0, 1 / (4 * mesh));
      h += noiseFine.fbm(x0 * gf + 17.7, z0 * gf + 3.1, 2, 2.0, 0.6) * grain * 0.045
        + noiseFine.noise2(p1 * sf + 1.9, pa * sf * 0.12 + o.i1 * 2.7) * grain * 0.02;
    }
    return h;
  };
  return mirrorSeam(sample, su, MIRROR_BAND);
};
