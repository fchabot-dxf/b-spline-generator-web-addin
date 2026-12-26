/**
 * Moon Surface (core/noise/moon.js + crater-model.js), Fred approved 2026-12-26 ("Moon is amazing"): knobbly ground
 * peppered with seam-free craters. Replaced the maria / rille Moon in place, so the old tests of that behaviour are gone.
 * Pinned here: the tweak keys, continuity (no seam, no jump), no cell clip, determinism, tweak effects.
 */
import { describe, it, expect } from 'vitest';
import { PerlinNoise } from '../bspline-frame-builder/b-spline-gen/html/core/noise.js';
import * as moon from '../bspline-frame-builder/b-spline-gen/html/core/noise/moon.js';
import { CRATER_CLASSES } from '../bspline-frame-builder/b-spline-gen/html/core/noise/crater-model.js';
import { NoiseModes } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';

const ASPECT = 7 / 9;
const PARAMS = { scale: 3.7, octaves: 4, roughness: 0.5, warpIntensity: 1.0, tweaks: {} };
const refs = (seed) => ({ noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9) });
const at = (r, su, sv, tweaks = {}) => moon.fn(su, sv, ASPECT, { ...PARAMS, tweaks }, r);

function grid(seed, n, tweaks = {}) {
  const r = refs(seed), out = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(at(r, i / (n - 1), j / (n - 1), tweaks));
  return out;
}

describe('moon.js: declared tweaks', () => {
  it('is the registered mode and declares exactly craterDensity / smallCraters / roughness (all defaults 1)', () => {
    expect(NoiseModes.moon).toBeDefined();
    expect(moon.id).toBe('moon');
    expect(moon.label).toBe('Moon Surface');
    expect(moon.tweaks.map((t) => t.key)).toEqual(['craterDensity', 'smallCraters', 'roughness']);
    for (const t of moon.tweaks) expect(t.default).toBe(1.0);
  });

  it('each tweak changes the output; an old board\'s retired keys are ignored', () => {
    const base = grid(42, 40);
    for (const [k, v] of [['craterDensity', 2], ['smallCraters', 0], ['roughness', 0]]) {
      expect(grid(42, 40, { [k]: v }), k).not.toEqual(base);
    }
    expect(grid(42, 40, { highlandHeight: 1, mariaAmount: 0, rilleAmount: 0.2, craterDepth: 0.7, rimSharpness: 0.3 })).toEqual(base);
  });
});

describe('moon.js: continuity (no seam, no jump)', () => {
  // max |df| / d along many lines; a seam or step makes it grow as the step d shrinks, a smooth field keeps it constant
  function maxSlope(seed, d, tweaks) {
    const r = refs(seed);
    let worst = 0;
    for (let line = 0; line < 6; line++) {
      const fixed = 0.12 + line * 0.15;
      for (let k = 0; k < 3000; k++) {
        const s = 0.02 + (k / 3000) * 0.96;
        worst = Math.max(worst, Math.abs(at(r, s + d, fixed, tweaks) - at(r, s, fixed, tweaks)) / d,
          Math.abs(at(r, fixed, s + d, tweaks) - at(r, fixed, s, tweaks)) / d);
      }
    }
    return worst;
  }
  it('the largest slope stays the same as the step shrinks 8x (about 300 in the design report)', () => {
    for (const seed of [42, 7]) {
      const coarse = maxSlope(seed, 4e-4), fine = maxSlope(seed, 5e-5);
      expect(fine, `seed ${seed}: ${coarse} -> ${fine}`).toBeLessThan(coarse * 1.5);
      expect(fine, `seed ${seed}`).toBeLessThan(800);
    }
  });
});

describe('moon.js: no cell clip', () => {
  it('a crater\'s apron is continuous across every crater-cell edge, for every size class', () => {
    const gap = 2e-7;
    let worst = 0;
    for (const seed of [1, 2, 3, 5, 8, 13, 21, 42, 55, 89, 144, 233]) {
      const r = refs(seed);
      for (const C of CRATER_CLASSES) {
        const cell = 1 / (3.7 * C.f * ASPECT);
        for (let e = 1; e * cell < 1; e++) {
          const su = e * cell;
          for (let k = 0; k < 400; k++) {
            const sv = 0.01 + k * 0.0024;
            worst = Math.max(worst, Math.abs(at(r, su + gap, sv) - at(r, su - gap, sv)));
          }
        }
      }
    }
    // a clipped apron steps by up to 0.08; the smooth field moves about 300 * 4e-7 = 1e-4
    expect(worst).toBeLessThan(1e-3);
  });
});

describe('moon.js: determinism and relief', () => {
  it('the same seed gives the same output, another seed another', () => {
    expect(grid(42, 24)).toEqual(grid(42, 24));
    expect(grid(42, 24)).not.toEqual(grid(43, 24));
  });
  it('stays inside the declared range (never below 0) at default and at every tweak maxed', () => {
    for (const tw of [{}, { craterDensity: 2, smallCraters: 2, roughness: 2 }]) {
      const v = grid(5, 80, tw);
      expect(Math.min(...v)).toBeGreaterThan(0);
      expect(Math.max(...v)).toBeLessThan(1.1);
    }
  });
});
