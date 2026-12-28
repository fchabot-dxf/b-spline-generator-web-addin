/**
 * Wind Dunes (core/noise/dunes.js) -- the v2 rework (Fred 2026-12-26, a full sand sea: linked asymmetric crests, crescent
 * to linear, small dunes, ripples, flats). The heights are pinned against the approved Filter Lab proto in
 * tests/noise-rework-pins.test.js; here: the dune cross-section and the analytic noise gradient it is built on.
 */
import { describe, it, expect } from 'vitest';
import { PerlinNoise } from '../bspline-frame-builder/b-spline-gen/html/core/noise.js';
import * as dunes from '../bspline-frame-builder/b-spline-gen/html/core/noise/dunes.js';
import { _duneProfile, _noiseD } from '../bspline-frame-builder/b-spline-gen/html/core/noise/dunes.js';

const ASPECT = 7 / 9;
// the refs core/terrain.js makeTerrainSampler hands a filter
const refs = (seed) => ({ noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df), rawU: 0, rawV: 0 });
function sample(seed, n, tweaks = {}) {
  const r = refs(seed), params = { scale: 3.7, octaves: 4, roughness: 0.5, warpIntensity: 1.0, symmetry: 'none', tweaks };
  const values = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { r.rawU = i / (n - 1); r.rawV = j / (n - 1); values.push(dunes.fn(r.rawU, r.rawV, ASPECT, params, r)); }
  return values;
}

describe('dunes.js (v2): the filter', () => {
  it('is deterministic per seed, differs between seeds, never NaN, never below the floor (0)', () => {
    const a = sample(42, 64);
    expect(sample(42, 64)).toEqual(a);
    expect(sample(7, 64)).not.toEqual(a);
    for (const v of a) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); }
    expect(Math.max(...a)).toBeGreaterThan(0.4); // real crests
  });
  it('Wind Direction turns the field: a quarter turn differs, a full turn (360) is the same field as 0', () => {
    const at0 = sample(42, 40, { windDirection: 0 });
    expect(sample(42, 40, { windDirection: 90 })).not.toEqual(at0);
    const full = sample(42, 40, { windDirection: 360 });
    let d = 0; for (let k = 0; k < at0.length; k++) d = Math.max(d, Math.abs(at0[k] - full[k]));
    expect(d).toBeLessThan(1e-9);
  });
});

describe('dunes.js (v2): _duneProfile -- gentle windward ramp, steep slip face', () => {
  it('a knife crest is 1 on the crest line and falls to the floor on both sides', () => {
    expect(_duneProfile(0, 1, 0)).toBe(1);
    expect(_duneProfile(1, 1, 0)).toBe(0);
    expect(_duneProfile(-1, 1, 0)).toBe(0);
  });
  it('lee = +1: the d > 0 side (downwind) is the slip face, 3x shorter than the windward ramp; lee = -1 mirrors it', () => {
    const run = (lee, sign) => { let d = 0; while (_duneProfile(sign * d, lee, 0) > 0 && d < 5) d += 0.0005; return d; };
    expect(run(1, +1)).toBeCloseTo(0.10, 2);  // slip face
    expect(run(1, -1)).toBeCloseTo(0.30, 2);  // windward ramp
    expect(run(-1, +1)).toBeCloseTo(0.30, 2);
    expect(run(-1, -1)).toBeCloseTo(0.10, 2);
    // a crest running along the wind (lee 0): two equal flanks
    expect(run(0, +1)).toBeCloseTo(run(0, -1), 3);
  });
  it('rounding lowers the crest and leaves the flanks far from it alone; wide stretches the runs', () => {
    expect(_duneProfile(0, 1, 0.02)).toBeLessThan(1);
    expect(_duneProfile(0, 1, 0.02)).toBeGreaterThan(0.8);
    expect(_duneProfile(-0.2, 1, 0.02)).toBeCloseTo(_duneProfile(-0.2, 1, 0), 6);
    expect(_duneProfile(0.15, 1, 0, 2)).toBeGreaterThan(0); // past the slip face's foot at wide 1 (0.10), still on it at wide 2
    expect(_duneProfile(0.15, 1, 0, 1)).toBe(0);
  });
});

describe('dunes.js (v2): _noiseD = PerlinNoise.noise2 with its gradient', () => {
  it('the value equals core/noise.js noise2 exactly, and the gradient matches a finite difference', () => {
    const n = new PerlinNoise(42), out = [0, 0, 0], e = 1e-6;
    for (const [x, y] of [[0.3, 0.7], [5.25, -3.6], [12.01, 40.99], [-7.5, 2.125], [100.4, 100.6]]) {
      _noiseD(n, x, y, out);
      expect(out[0]).toBe(n.noise2(x, y));
      expect(out[1]).toBeCloseTo((n.noise2(x + e, y) - n.noise2(x - e, y)) / (2 * e), 4);
      expect(out[2]).toBeCloseTo((n.noise2(x, y + e) - n.noise2(x, y - e)) / (2 * e), 4);
    }
  });
});
