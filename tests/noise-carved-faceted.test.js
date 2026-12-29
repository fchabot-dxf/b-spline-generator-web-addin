/**
 * Faceted Stone (core/noise/faceted.js) -- the v3 rework (Fred 2026-12-26): a stone wall built as explicit geometry, baked
 * once per board (power-diagram stones, broken shared edges, chink stones, a height grid read bilinearly). The heights
 * are pinned against the approved Filter Lab proto in tests/noise-rework-pins.test.js; here: what the model promises.
 * (The file keeps its name from T79 item 1, Hand-Carved + Faceted Stone; Hand-Carved was removed 2026-12-26.)
 */
import { describe, it, expect } from 'vitest';
import { PerlinNoise } from '../bspline-frame-builder/b-spline-gen/html/core/noise.js';
import { NoiseList, NoiseTweaks } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { latticeSalt, APPROVED_SEED } from '../bspline-frame-builder/b-spline-gen/html/core/noise/cells.js';
import * as faceted from '../bspline-frame-builder/b-spline-gen/html/core/noise/faceted.js';

const ASPECT = 7 / 9;
const params = (seed, extra = {}, tweaks = {}) => ({ scale: 3.7, octaves: 4, roughness: 0.5, warpIntensity: 1.0, seed, nx: 71, symmetry: 'none', ...extra, tweaks });
const refs = (seed) => ({ noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df), rawU: 0, rawV: 0 });

function sample(seed, n = 71, extra = {}, tweaks = {}) {
  const r = refs(seed); const p = params(seed, extra, tweaks); const out = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(faceted.fn(i / (n - 1), j / (n - 1), ASPECT, p, r));
  return out;
}

describe('Faceted Stone (v3)', () => {
  it('sits in the filter list right after Stone, under its own name', () => {
    const ids = NoiseList.map((m) => m.id);
    const at = ids.indexOf('stone');
    // (the rocks added 2026-12-28 sit between the two: tests/noise-new-filters.test.js pins that order)
    expect(ids.slice(at + 1).find((id) => !['wornRock', 'crackedRock', 'honeycombRock'].includes(id))).toBe('faceted');
    expect(NoiseList.find((m) => m.id === 'carved')).toBeUndefined();
    expect(NoiseList.find((m) => m.id === 'faceted').label).toBe('Faceted Stone');
    expect(NoiseTweaks.faceted).toBe(faceted.tweaks);
  });

  it('is deterministic per seed, never NaN, stays in range, and varies with the seed', () => {
    const a = sample(42);
    expect(sample(42)).toEqual(a);
    for (const v of a) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThan(-0.1); expect(v).toBeLessThan(1.2); }
    expect(sample(7)).not.toEqual(a);
  });

  it('is a wall: flat-ish stone faces high, a joint floor at 0 between them', () => {
    const a = sample(42, 71, {}, { grain: 0 });
    const floor = a.filter((v) => v < 0.05).length / a.length, face = a.filter((v) => v > 0.5).length / a.length;
    expect(Math.min(...a)).toBe(0);
    expect(floor).toBeGreaterThan(0.01); // joints are there
    expect(floor).toBeLessThan(0.35);    // ... and thin
    expect(face).toBeGreaterThan(0.5);   // most of the board is stone face
  });

  it('bakes once per board + settings: the same board again and a Grain change re-use the wall, a layout tweak re-bakes', () => {
    sample(4242, 41, { nx: 41 });
    const n0 = faceted._stats.bakes;
    sample(4242, 41, { nx: 41 });
    sample(4242, 41, { nx: 41 }, { grain: 1 });
    expect(faceted._stats.bakes).toBe(n0);
    sample(4242, 41, { nx: 41 }, { stoneSize: 1.5 });
    expect(faceted._stats.bakes).toBe(n0 + 1);
  });

  it('Stone Size makes fewer, bigger stones; Chink Stones 0 cuts no corner pocket', () => {
    sample(42, 41, { nx: 41 }, { stoneSize: 1 });
    const small = faceted._stats.last.solids;
    sample(42, 41, { nx: 41 }, { stoneSize: 2 });
    expect(faceted._stats.last.solids).toBeLessThan(small);
    // (at the board's usual density: a chink too small for the mesh to carve is not made, so a coarse grid has none)
    sample(42, 8, { nx: 141 }, { chinkStones: 0 });
    expect(faceted._stats.last.pockets).toBe(0);
    sample(42, 8, { nx: 141 }, { chinkStones: 1 });
    expect(faceted._stats.last.pockets).toBeGreaterThan(0);
  });

  it('a mirrored board has no crease on the mirror line: the slope across it is 0', () => {
    // (core/terrain.js foldUV hands su = the distance from the line, x2; su = 0 is the line)
    // Grain off: the fine speckle is laid per sample on the folded coordinate, not baked with the mirrored stones
    const r = refs(42), p = params(42, { symmetry: 'x' }, { grain: 0 });
    let worst = 0;
    for (let j = 1; j < 50; j++) worst = Math.max(worst, Math.abs(faceted.fn(1e-4, j / 50, ASPECT, p, r) - faceted.fn(0, j / 50, ASPECT, p, r)) / 1e-4);
    expect(worst).toBeLessThan(0.05);
  });
});

describe('T79 item 1: shared cell lattice (core/noise/cells.js; the Plant layer still reads it)', () => {
  it('seed 42 keeps the approved lattice; other seeds get their own', () => {
    expect(APPROVED_SEED).toBe(42);
    expect(latticeSalt(4, 42)).toBe(4);
    expect(latticeSalt(1, 42)).toBe(1);
    expect(latticeSalt(1, 7)).not.toBe(1);
    expect(latticeSalt(1, undefined)).toBe(1);
  });
});
