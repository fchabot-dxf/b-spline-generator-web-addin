/**
 * Reptile Scales (core/noise/scales.js), Fred 2026-12-28 ("Filters yes finish it"; "reptile is an example of one that can
 * benefit from its own terrain expression"): the Filter Lab proto (reptile-scales.js round 3c, origin/filter-scales
 * 50d30fa1) graduated as built -- the smaller-scales / stronger-branches A/B is on hold, these are the proto's values.
 * Its fn is the texture (scales, joints, creases); the big fold rolls are its own FILTER TERRAIN (a crafted `land`,
 * core/noise/filter-terrain.js FILTER_TERRAINS.scales, default 1).
 * Pinned here: the app builds the PROTO's heights (hashes measured on the proto -- fn + Filter Terrain x terrain.land, as
 * the lab's with-terrain.js adds them -- through generateHeightmap on the app's DEFAULT board, before it was copied), the
 * declared tweaks, the terrain split, and that its mirror is the TEXTURE's symmetry.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { NoiseModes, NoiseList, NoiseTweaks } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { FILTER_TERRAINS, withFilterTerrain } from '../bspline-frame-builder/b-spline-gen/html/core/noise/filter-terrain.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as scales from '../bspline-frame-builder/b-spline-gen/html/core/noise/scales.js';

const NX = 121, NZ = 161;
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const heights = (tweaks = {}, extra = {}) => generateHeightmap({ ...DEFAULT, nx: NX, nz: NZ, noiseType: 'scales', filterTweaks: { scales: tweaks }, ...extra }).heights;

describe('scales.js: registered, with the proto\'s tweaks and its own terrain', () => {
  it('is in the filter list as Reptile Scales', () => {
    expect(NoiseModes.scales).toBe(scales.fn);
    expect(NoiseList.find((m) => m.id === 'scales')).toEqual({ id: 'scales', label: 'Reptile Scales' });
  });
  it('declares the proto\'s twelve tweaks at the proto\'s values', () => {
    expect(NoiseTweaks.scales.map((t) => [t.key, t.default])).toEqual([
      ['scaleSize', 1], ['sizeVariation', 0.85], ['dome', 0.55], ['overlap', 0.45], ['keel', 0], ['radialGrain', 0.3], ['jointWidth', 1],
      ['foldAmount', 0.8], ['foldSize', 1], ['foldDirection', 25], ['foldBranching', 0.6], ['creaseDepth', 0.5],
    ]);
  });
  it('its Filter Terrain is crafted: the fold rolls (scales.land), default 1; at 0 the mechanism hands back the texture alone', () => {
    expect(FILTER_TERRAINS.scales).toEqual({ kind: 'own', default: 1, land: scales.land });
    expect(withFilterTerrain(scales.fn, 'scales', { filterTerrain: 0 })).toBe(scales.fn);
    expect(withFilterTerrain(scales.fn, 'scales', {})).not.toBe(scales.fn);
  });
});

describe('scales.js: the app filter builds the proto\'s heights (DEFAULT board, 121 x 161)', () => {
  // measured on tools/filter-lab/protos/reptile-scales.js (50d30fa1): fn + Filter Terrain x terrain.land in NoiseModes for one generateHeightmap
  const PROTO = [
    ['defaults (Filter Terrain 1)', {}, {}, '4eef2d44b8776607'],
    ['Filter Terrain 0.5', { filterTerrain: 0.5 }, {}, 'a8f66f7a19cb9f65'],
    ['Filter Terrain 0 (the texture alone)', { filterTerrain: 0 }, {}, '5381e88d4a0170ac'],
    ['Scale Size 1.6, Dome 0.9, Overlap 0.8, Keel 0.5', { scaleSize: 1.6, dome: 0.9, overlap: 0.8, keel: 0.5 }, {}, '964c6534569325a1'],
    ['Fold Amount 0.4, Direction 90, Branching 1, Crease Depth 0.9, Joint Width 1.5', { foldAmount: 0.4, foldDirection: 90, foldBranching: 1, creaseDepth: 0.9, jointWidth: 1.5 }, {}, '5e147bd29aeaf8d1'],
    ['defaults, Mirror X & Y, Map Zoom 2', {}, { symmetry: 'radial', mapZoom: 2 }, 'a619d8e59868e6e2'],
    ['defaults, no symmetry', {}, { symmetry: 'none' }, 'bce5cac3e3ea3f3b'],
    ['defaults, Flat (no hills)', {}, { shapeFlat: true, surfaceHeightIn: 0 }, 'dabccb9d2c02852a'],
  ];
  for (const [name, tweaks, extra, hash] of PROTO) {
    it(name, () => { expect(sha(heights(tweaks, extra))).toBe(hash); });
  }
});

describe('scales.js: the fold rolls are the terrain, the creases stay in the texture', () => {
  // Flat (no hills), no symmetry: the filter alone. Broad relief = the spread of the 8 x 8 block means.
  const flat = { shapeFlat: true, surfaceHeightIn: 0, symmetry: 'none' };
  const broad = (h) => {
    const B = 8, bw = Math.floor(NX / B), bh = Math.floor(NZ / B), means = [];
    for (let bj = 0; bj < B; bj++) for (let bi = 0; bi < B; bi++) {
      let s = 0, n = 0;
      for (let j = bj * bh; j < (bj + 1) * bh; j++) for (let i = bi * bw; i < (bi + 1) * bw; i++) { s += h[j * NX + i]; n++; }
      means.push(s / n);
    }
    const m = means.reduce((a, b) => a + b, 0) / means.length;
    return Math.sqrt(means.reduce((a, b) => a + (b - m) * (b - m), 0) / means.length);
  };
  it('Filter Terrain 1 raises broad rolls that 0 does not have; with Fold Amount 0 there are no rolls to add', () => {
    expect(broad(heights({}, flat))).toBeGreaterThan(broad(heights({ filterTerrain: 0 }, flat)) * 1.5);
    expect(sha(heights({ foldAmount: 0 }, flat))).toBe(sha(heights({ foldAmount: 0, filterTerrain: 0 }, flat)));
  });
  it('the creases are in the texture: Crease Depth changes the board at Filter Terrain 0', () => {
    expect(sha(heights({ filterTerrain: 0, creaseDepth: 1 }, flat))).not.toBe(sha(heights({ filterTerrain: 0 }, flat)));
  });
  it('the mirror is the TEXTURE\'s symmetry: texture None on a Mirror X shape = the unmirrored skin', () => {
    const texNone = heights({}, { ...flat, symmetry: 'x', textureSymmetry: 'none' });
    expect(sha(texNone)).toBe(sha(heights({}, flat)));
    expect(sha(heights({}, { ...flat, textureSymmetry: 'x' }))).not.toBe(sha(texNone));
  });
});
