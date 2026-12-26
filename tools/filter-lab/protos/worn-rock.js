/**
 * Worn Rock (Filter Lab prototype, Fred 2026-12-26). Designed from Fred's rock-face reference photos (the pitted rock
 * skin, the granite face, the weathered jointed blocks): weathered rock masses. Rounded, worn edges, soft undulating
 * planes, a granular pitted skin, and little or no cracking.
 *
 *   1. Blocks -- rock-blocks.js: slabs along Joint Angle cut by cross joints; each block a plane with its own height
 *                and lean. Strongly warped, so the masses are organic rather than straight-sided.
 *   2. Wear   -- the block's top rounds off toward its joints (lightly eased -> pillowed, heavily worn), the steps
 *                between blocks soften and the joints widen into shallow valleys.
 *   3. Undulation -- broad soft swells across each face.
 *   4. Seams  -- an optional thin seam at the bottom of the joints (off = no cracking at all).
 *   5. Skin   -- grain + small pits.
 * Clean on the mesh: a step is a blend at least 2.5 mesh cells wide, a seam at least 4 (cells.js meshCellsInLattice);
 * the grain's finest wave is at least 4 mesh cells long. The mirror line is flat (mirror-seam.js).
 */
import { meshCellsInLattice } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/cells.js';
import { mirrorSeam } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/mirror-seam.js';
import { rockBlocks, sm } from './rock-blocks.js';

export const id = 'wornRock';
export const label = 'Worn Rock';
export const cMultiplier = 3.0;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-6 + 42, 4x6 board, the 0.5 / 99.5 percentiles
export const nominalRange = [0.20, 0.65]; // p0.5 0.201, p99.5 0.651 (Mirror X and no mirror)

export const tweaks = [
  { key: 'wear',       label: 'Wear',          default: 0.6,  min: 0.0, max: 1.0, step: 0.05, desc: '0 = lightly eased edges, 1 = heavily worn, pillowed masses' },
  { key: 'jointAngle', label: 'Joint Angle',   default: 20,   min: -90, max: 90,  step: 1,    desc: 'Direction of the main joints (degrees; 0 = level)' },
  { key: 'blockSize',  label: 'Block Size',    default: 1.0,  min: 0.4, max: 2.5, step: 0.05, desc: 'Size of the rock masses' },
  { key: 'relief',     label: 'Block Relief',  default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'How far the masses step and lean against each other' },
  { key: 'undulation', label: 'Undulation',    default: 0.5,  min: 0.0, max: 1.0, step: 0.05, desc: 'Broad soft swells across the faces' },
  { key: 'seams',      label: 'Seams',         default: 0.2,  min: 0.0, max: 1.0, step: 0.05, desc: 'A thin seam along the joints (0 = no cracking)' },
  { key: 'grain',      label: 'Surface Grain', default: 0.7,  min: 0.0, max: 1.0, step: 0.05, desc: 'Granular, pitted skin' },
];

const MIRROR_BAND = 0.04;   // su
const RISER_CELLS = 1.25;   // half-width of a step blend, in mesh cells
const GROOVE_CELLS = 2.0;   // half-width of a seam, in mesh cells

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const wear   = t.wear ?? 0.6;
  const size   = t.blockSize ?? 1.0;
  const relief = t.relief ?? 0.5;
  const undul  = t.undulation ?? 0.5;
  const seams  = t.seams ?? 0.2;
  const grain  = t.grain ?? 0.7;
  const seed = (Number.isFinite(params.seed) ? params.seed : 42) | 0;

  const f = scale * 0.9;
  const mesh = meshCellsInLattice(params, f * aspect, 1);   // one mesh cell, in x/z units
  const eGroove = Math.max(GROOVE_CELLS * mesh, 0.018 * size);
  const rWear = (0.07 + 0.2 * wear) * size;                 // how far in from a joint the top rounds off
  const blocks = rockBlocks({
    noiseFine, noiseWarp, seed, angleDeg: t.jointAngle ?? 20, size,
    relief: relief * 0.8, lean: relief * 0.9, warp: (0.16 + 0.1 * wear) * warpIntensity * size, bend: 0.6 * warpIntensity * size, crossSpread: 1.5,
    eRise: Math.max(RISER_CELLS * mesh, (0.02 + 0.09 * wear) * size),
  });
  const o = {};

  const sample = (s) => {
    const x0 = s * f * aspect, z0 = sv * f;
    blocks(x0, z0, o);
    let h = o.h;

    // wear: the top rounds off toward the joints, which become valleys
    { const r = 1 - sm(o.edge / rWear); h -= r * r * (0.05 + 0.13 * wear); }

    // broad soft swells
    if (undul > 0) h += noiseWarp.fbm(x0 * 1.3 / size + 31.1, z0 * 1.3 / size + 12.9, 2) * undul * 0.16;

    // a thin seam at the bottom of the joints
    if (seams > 0 && o.edge < eGroove) {
      const open = sm(0.5 + noiseWarp.noise2(o.pa * 0.9 / size + o.b1 * 3.7, o.p1 * 0.9 / size + 0.5) * 1.6);
      h -= (1 - sm(o.edge / eGroove)) * seams * 0.12 * (0.25 + 0.75 * open);
    }

    // skin: grain + small pits; the finest wave stays >= 4 mesh cells long
    if (grain > 0) {
      const gf = Math.min(5.0, 1 / (8 * mesh));
      const g = noiseFine.fbm(x0 * gf + 17.7, z0 * gf + 3.1, 2, 2.0, 0.6);
      const pit = Math.max(0, noiseFine.noise2(x0 * gf * 0.9 + 4.4, z0 * gf * 0.9 + 9.2) - 0.25);
      const lump = noiseFine.fbm(x0 * 2.2 + 8.3, z0 * 2.2 + 22.1, 2, 2.0, 0.55);   // mid-size lumps under the grain
      h += g * grain * 0.09 + lump * grain * 0.06 - pit * pit * grain * 1.6;
    }
    return h;
  };
  return mirrorSeam(sample, su, MIRROR_BAND);
};
