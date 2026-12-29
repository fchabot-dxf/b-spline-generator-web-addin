/**
 * Mars Surface (core/noise/mars.js) -- the v2 rework (Fred 2026-12-26: the old one looked like "terraced earth"): a plain
 * at 0.5 with clustered old craters, chaos knobs, long fissures, a rare fresh crater and small craters. The heights are
 * pinned against the approved Filter Lab proto in tests/noise-rework-pins.test.js; here: what the model promises.
 */
import { describe, it, expect } from 'vitest';
import { PerlinNoise } from '../bspline-frame-builder/b-spline-gen/html/core/noise.js';
import * as mars from '../bspline-frame-builder/b-spline-gen/html/core/noise/mars.js';
import * as moon from '../bspline-frame-builder/b-spline-gen/html/core/noise/moon.js';

const ASPECT = 7 / 9;
// the refs core/terrain.js makeTerrainSampler hands a filter
const refs = (seed) => ({ noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df), rawU: 0, rawV: 0 });
function sample(mod, seed, n, tweaks = {}) {
  const r = refs(seed), params = { scale: 3.7, octaves: 4, roughness: 0.5, warpIntensity: 1.0, symmetry: 'none', tweaks };
  const values = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { r.rawU = i / (n - 1); r.rawV = j / (n - 1); values.push(mod.fn(r.rawU, r.rawV, ASPECT, params, r)); }
  return values;
}
const ALL_OFF = { craterAmount: 0, freshCraters: 0, smallCraters: 0, chaosKnobs: 0, fissures: 0, plainRoughness: 0, plainsDetail: 0, wrinkleRidges: 0 };

describe('mars.js (v2)', () => {
  it('is deterministic per seed, differs between seeds and from Moon', () => {
    const a = sample(mars, 42, 48);
    expect(sample(mars, 42, 48)).toEqual(a);
    expect(sample(mars, 7, 48)).not.toEqual(a);
    expect(sample(moon, 42, 48)).not.toEqual(a);
  });

  it('stays above 0 on every seed: Flat (no hills) keeps max(0, filter), so no crater floor is cut to a dead disk', () => {
    // (the old Mars spanned -0.5 .. 0.42: every floor below 0 was cut flat)
    for (const seed of [1, 7, 42, 100, 1234]) {
      const v = sample(mars, seed, 96);
      for (const x of v) expect(Number.isFinite(x)).toBe(true);
      expect(Math.min(...v), `seed ${seed}`).toBeGreaterThan(0);
      expect(Math.max(...v), `seed ${seed}`).toBeLessThan(1);
    }
  });

  it('every layer off = the bare plain: level at 0.5 but for a faint undulation', () => {
    const v = sample(mars, 42, 96, ALL_OFF);
    expect(Math.min(...v)).toBeGreaterThan(0.47);
    expect(Math.max(...v)).toBeLessThan(0.53);
  });

  it('fissures cut DOWN (no berm) and craters raise rims: each layer alone moves the plain the way it says', () => {
    const base = sample(mars, 42, 96, ALL_OFF);
    const delta = (tweaks) => sample(mars, 42, 96, { ...ALL_OFF, ...tweaks }).map((x, k) => x - base[k]);
    const fis = delta({ fissures: 1 });
    expect(Math.min(...fis)).toBeLessThan(-0.05);          // a crack is cut into the plain
    expect(Math.max(...fis)).toBeLessThanOrEqual(1e-9);    // ... and nothing is raised beside it
    const old = delta({ craterAmount: 2 });
    expect(Math.max(...old)).toBeGreaterThan(0.02);        // rims above the plain
    expect(Math.min(...old)).toBeLessThan(-0.02);          // floors below it
  });
});
