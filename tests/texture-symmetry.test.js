/**
 * TEXTURE SYMMETRY (Fred 2026-12-26: "I want to make sure both texture and shape panels have their own symmetry settings";
 * core/fold.js): P.textureSymmetry folds the texture (Pass 1, its Detail Coverage mask, the Anatomy body's map reads, the
 * Plant) apart from the shape's P.symmetry (Pass 2, the Macro hills). 'shape' / absent = the shape's: every board saved
 * before lays bit for bit as on main bfe37ede (the digests below were computed there, on the same boards).
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { generateHeightmap, terrainHeightAt, foldUV } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

const BASE = { widthIn: 4, heightIn: 6, carveZ: 0.5, seed: 4242, macroScale: 0.35, scale: 3.7, nx: 41, nz: 61,
  detailDensity: 0.6, detailStrength: 0.25, detailDensityRespectSymmetry: true, warpIntensity: 1, filterTweaks: {} };
// saved boards (no textureSymmetry key) and their heightmap digests on main bfe37ede
const SAVED = {
  mirrorX: [{ ...BASE, symmetry: 'x', noiseType: 'stone' }, '25a37031e5b3ea73'],
  radial: [{ ...BASE, symmetry: 'radial', noiseType: 'mars', terrainFit: 'fill', symOffsetX: 0.05, symOffsetY: -0.04, mapZoom: 1.3, seedOffsetX: 0.1 }, 'b1b4b0bf071aa4eb'], // radial (Mars Surface): (re-pinned 2026-12-28, branch filters-rework: the filter was replaced in place by its approved Filter Lab rework, owner override 2026-12-26 -- no old-look pin for a reworked filter)
  respectOff: [{ ...BASE, symmetry: 'x', noiseType: 'simplex', detailDensity: 0.5, detailDensityRespectSymmetry: false }, '54e49e0ab4421c7a'],
  anatomy: [{ ...BASE, symmetry: 'x', noiseType: 'simplex', anatomy: 'gaunt', anatomyAmount: 1 }, 'ccf5977dcf1c0fa0'],
  plantHills: [{ ...BASE, symmetry: 'x', noiseType: 'simplex', plant: 'leaf-maple', plantAmount: 0.8, plantFollowHills: true, plantFollowHillsAmount: 0.7 }, '7ae9f6de6eaee16c'],
};
const heightsOf = (p) => generateHeightmap({ ...p }).heights;
const digest = (p) => createHash('sha256').update(Buffer.from(heightsOf(p).buffer)).digest('hex').slice(0, 16);
// the largest |h(u, v) - h(1 - u, v)| (axis 'x') or |h(u, v) - h(u, 1 - v)| (axis 'y') over the grid: 0 = mirrored exactly
function mirrorGap(h, nx, nz, axis) {
  let m = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k2 = axis === 'x' ? j * nx + (nx - 1 - i) : (nz - 1 - j) * nx + i;
    m = Math.max(m, Math.abs(h[j * nx + i] - h[k2]));
  }
  return m;
}
const TEXTURE_ONLY = { shapeFlat: true, surfaceHeightIn: 0.2 }; // Flat (no hills): the grain alone
const SHAPE_ONLY = { isolateSkeleton: true };                     // Flat (no texture): the hills alone

describe('a board saved before Texture Symmetry lays exactly as before', () => {
  for (const [name, [board, want]] of Object.entries(SAVED)) {
    it(`${name}: absent = 'shape' = its own symmetry spelt out (digest of main bfe37ede)`, () => {
      expect(digest(board)).toBe(want);
      expect(digest({ ...board, textureSymmetry: 'shape' })).toBe(want);
      expect(digest({ ...board, textureSymmetry: board.symmetry })).toBe(want);
    });
  }
  it('MIGRATIONS declares the defaults and writes nothing', () => {
    for (const id of ['texture-symmetry-shape', 'detail-respects-symmetry-retired']) {
      const m = MIGRATIONS.find((x) => x.id === id);
      expect(m, id).toBeTruthy();
      const p = { symmetry: 'x', detailDensityRespectSymmetry: false };
      expect(m.when(p)).toBe(true);
      m.apply(p);
      expect(p).toEqual({ symmetry: 'x', detailDensityRespectSymmetry: false });
    }
  });
});

describe('foldUV: the shape side and the texture side', () => {
  it('shape Mirror X, texture None: the shape folds, the texture does not', () => {
    const p = { symmetry: 'x', textureSymmetry: 'none', symOffsetX: 0.1 };
    const s = foldUV(0.2, 0.3, p), t = foldUV(0.2, 0.3, p, {}, 'texture');
    expect(s.su).toBeCloseTo(Math.abs(0.2 - 0.6) * 2, 12);
    expect(t.su).toBe(t.zu);
    expect(t.zu).toBe(s.zu);
  });
  it('shape None, texture Mirror Y: the texture folds on the shape\'s axis offset', () => {
    const p = { symmetry: 'none', textureSymmetry: 'y', symOffsetY: -0.05, mapZoom: 2 };
    const s = foldUV(0.4, 0.9, p), t = foldUV(0.4, 0.9, p, {}, 'texture');
    expect(s.sv).toBe(s.zv);
    expect(t.sv).toBeCloseTo(Math.abs(s.zv - 0.45) * 2, 12);
    expect(t.su).toBe(s.su);
  });
});

describe('the heightmap: each side mirrors by its own symmetry', () => {
  const X = { ...BASE, noiseType: 'stone', detailDensity: 1 };
  it('shape Mirror X + texture None: the hills mirror, the grain does not', () => {
    const p = { ...X, symmetry: 'x', textureSymmetry: 'none' };
    expect(mirrorGap(heightsOf({ ...p, ...SHAPE_ONLY }), 41, 61, 'x')).toBe(0);
    expect(mirrorGap(heightsOf({ ...p, ...TEXTURE_ONLY }), 41, 61, 'x')).toBeGreaterThan(0.01);
    // and 'Same as shape' mirrors both (today's board)
    expect(mirrorGap(heightsOf({ ...p, textureSymmetry: 'shape', ...TEXTURE_ONLY }), 41, 61, 'x')).toBe(0);
  });
  it('shape None + texture Mirror X: the grain mirrors, the hills do not', () => {
    const p = { ...X, symmetry: 'none', textureSymmetry: 'x' };
    expect(mirrorGap(heightsOf({ ...p, ...TEXTURE_ONLY }), 41, 61, 'x')).toBe(0);
    expect(mirrorGap(heightsOf({ ...p, ...SHAPE_ONLY }), 41, 61, 'x')).toBeGreaterThan(0.01);
  });
  it('shape Mirror X & Y + texture Mirror Y: the grain mirrors in Y only', () => {
    const p = { ...X, symmetry: 'radial', textureSymmetry: 'y', ...TEXTURE_ONLY };
    expect(mirrorGap(heightsOf(p), 41, 61, 'y')).toBe(0);
    expect(mirrorGap(heightsOf(p), 41, 61, 'x')).toBeGreaterThan(0.01);
  });
  it('Detail Coverage\'s mask follows the texture fold (Detail Respects Symmetry on)', () => {
    // simplex's grain under a coverage mask: texture None unfolds the mask with the grain
    const p = { ...BASE, noiseType: 'simplex', detailDensity: 0.4, detailStrength: 0, symmetry: 'x', ...TEXTURE_ONLY };
    expect(mirrorGap(heightsOf({ ...p, textureSymmetry: 'x' }), 41, 61, 'x')).toBe(0);
    expect(mirrorGap(heightsOf({ ...p, textureSymmetry: 'none' }), 41, 61, 'x')).toBeGreaterThan(0.01);
  });
  it('the Anatomy body reads the map through the texture fold', () => {
    const p = { ...SAVED.anatomy[0] };
    expect(digest({ ...p, textureSymmetry: 'none' })).not.toBe(SAVED.anatomy[1]);
    expect(mirrorGap(heightsOf({ ...p, textureSymmetry: 'none', ...TEXTURE_ONLY }), 41, 61, 'x')).toBeGreaterThan(0.001);
  });
  it('the Plant is laid in the texture fold (shape Mirror X, texture None: the leaf is not mirrored)', () => {
    const p = { ...BASE, noiseType: 'simplex', symmetry: 'x', plant: 'leaf-maple', plantAmount: 1, ...TEXTURE_ONLY, isolateSkeleton: false };
    expect(mirrorGap(heightsOf({ ...p, textureSymmetry: 'shape' }), 41, 61, 'x')).toBe(0);
    expect(mirrorGap(heightsOf({ ...p, textureSymmetry: 'none' }), 41, 61, 'x')).toBeGreaterThan(0.001);
  });
});

describe('every sampler takes the same two folds', () => {
  it('terrainHeightAt (and the terrain fit it shares) gives generateHeightmap\'s grid values', () => {
    const p = { ...BASE, noiseType: 'mars', symmetry: 'x', textureSymmetry: 'none', terrainFit: 'fill' };
    const h = heightsOf(p);
    const at = terrainHeightAt({ ...p });
    for (const [i, j] of [[0, 0], [7, 11], [20, 30], [33, 50], [40, 60]]) expect(Math.fround(at(i / 40, j / 60))).toBe(h[j * 41 + i]);
  });
});
