/**
 * Fred 2026-12-29 ("Fix the sampler"; saved boards OPEN WITH THE FIX, an owner override of AGENTS.md rule 3 for this fix
 * only): a 'fill' board's terrain carves inside floor..carveZ. Before, the fit range came from the reference sampling alone
 * (core/terrain.js TERRAIN_FIT_REF), which misses narrow low / high spots -- and Faceted Stone's detail follows the board's
 * own mesh (params.nx), so the carve grid's terrain is not the reference's -- so a grid point could land under the floor or
 * over carveZ. Now the range takes in the grid's own exact lowest / highest value (core/terrain.js gridFitRange).
 *   (a) the measured boards (main 014d9e52, re-measured on main cd8e88d1 for batch-1228d): their lowest point >= 0 and
 *       highest <= carveZ;
 *   (b) a sweep: every filter x 3 seeds x Amount 0.6 / 1 / 2 (an Anatomy style per seed), 'fill': inside 0..carveZ;
 *   (c) boards on another Terrain Fit (legacy, Flat) and fill boards that stayed inside are bit for bit as on main (cd8e88d1);
 *   (d) a SAVED fill board, loaded through the project-load path and MIGRATIONS, carves inside 0..carveZ
 *       (MIGRATIONS 'terrain-fit-fill-sampler' is the declared, no-op record of it).
 */
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { P, DEFAULT, lastResult, NEW_BOARD_ONLY_KEYS } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap, terrainHeightAt } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { NoiseList } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

const clone = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
const fnv = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
const range = (h) => { let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; };
// float noise: the fit's own arithmetic lands the extremes within ~1e-7 of 0 / carveZ (Float32 heights)
const EPS = 1e-6;
const inside = (h, carveZ, tag) => {
  const [lo, hi] = range(h);
  expect(lo, `${tag}: lowest`).toBeGreaterThanOrEqual(-EPS);
  expect(hi, `${tag}: highest`).toBeLessThanOrEqual(carveZ + EPS);
  return [lo, hi];
};

const W7 = { ...DEFAULT, widthIn: 7, heightIn: 10, terrainFit: 'fill' };
// MEASURED on main cd8e88d1 (lowest / highest of the grid, carveZ 1.5). (On main 014d9e52, before the Back A / Old female A2
// templates and the reworked Faceted Stone, the failing boards were Back A2 70 x 100 -0.00099, Old female A0.6 7 x 9 at
// 90 x 128 -0.00053 and Old female A1 / A2 141 x 201 over carveZ by 0.0017 / 0.0019; on cd8e88d1 those three Old female
// boards stay inside, 0.0007 / 0.0018 / 0.0009 .. 1.4949, so they moved to (c)'s kind: bit for bit.)
const FAILING = [
  { tag: 'Faceted 1234 Back A2, 70 x 100 (main: lowest -0.00112)', o: { noiseType: 'faceted', seed: 1234, anatomy: 'back', anatomyAmount: 2, nx: 70, nz: 100 } },
  { tag: 'Faceted 1234 Back A1, 90 x 128 (main: lowest -0.00567)', o: { noiseType: 'faceted', seed: 1234, anatomy: 'back', anatomyAmount: 1, nx: 90, nz: 128 } },
  { tag: 'Faceted 1234 Old female A1, 90 x 128 (main: lowest -0.00421)', o: { noiseType: 'faceted', seed: 1234, anatomy: 'elder', anatomyAmount: 1, nx: 90, nz: 128 } },
  { tag: 'Faceted 7 Old female A2, 7 x 9 at 90 x 128 (main: lowest -0.00039)', o: { noiseType: 'faceted', seed: 7, anatomy: 'elder', anatomyAmount: 2, heightIn: 9, nx: 90, nz: 128 } },
  { tag: 'Faceted 1234 Back A2, 141 x 201 (main: lowest -0.00031)', o: { noiseType: 'faceted', seed: 1234, anatomy: 'back', anatomyAmount: 2, nx: 141, nz: 201 } },
];

describe('(a) the measured boards carve inside floor..carveZ', () => {
  for (const { tag, o } of FAILING) {
    it(tag, () => {
      const p = { ...W7, ...o };
      const [lo, hi] = inside(generateHeightmap(p).heights, p.carveZ, tag);
      // still the fill: the grid's own extremes reach the floor / carveZ exactly (it is fitted by them where it passed the reference)
      expect(Math.min(lo, p.carveZ - hi)).toBeLessThan(1e-5);
    }, 120000);
  }
  it('the ESP zoom\'s point heights (terrainHeightAt, a fresh board: no grid built first) stay inside too, at the grid\'s own values', () => {
    for (const { tag, o } of FAILING) {
      const p = { ...W7, ...o, seedOffsetX: 1e-9 }; // (a board not built yet in this file: its grid range is not remembered)
      const at = terrainHeightAt(p), pts = new Float32Array(p.nx * p.nz);
      for (let j = 0; j < p.nz; j++) for (let i = 0; i < p.nx; i++) pts[j * p.nx + i] = at(i / (p.nx - 1), j / (p.nz - 1));
      inside(pts, p.carveZ, tag);
      const h = generateHeightmap(p).heights;
      let d = 0; for (let k = 0; k < h.length; k++) d = Math.max(d, Math.abs(pts[k] - h[k]));
      expect(d, tag).toBeLessThan(1e-6);
    }
  }, 240000);
});

// one Anatomy style per seed, so every style is in. (The full sweep, all three styles on every seed, MEASURED on main
// 014d9e52: only Faceted Stone failed, first at seed 7 Back 2, lowest -0.0041 in; every other filter passed all 27 boards.
// It takes 3 x the time, ~100 s. On main cd8e88d1 this sweep fails Worn Rock (seed 7 Back 2: -0.0012), Cracked Rock
// (seed 1234 Old female 1: -0.0055) and Faceted Stone (seed 90038 Gaunt 1: -0.00027); with the fix every filter passes.)
describe('(b) sweep: every filter x 3 seeds (each with an Anatomy style) x Amount 0.6 / 1 / 2, fill, 70 x 100', () => {
  const ids = NoiseList.map((m) => m.id);
  for (const noiseType of ids) {
    it(noiseType, () => {
      for (const [seed, anatomy] of [[7, 'back'], [1234, 'elder'], [90038, 'gaunt']]) for (const anatomyAmount of [0.6, 1, 2]) {
        const p = { ...W7, nx: 70, nz: 100, noiseType, seed, anatomy, anatomyAmount };
        inside(generateHeightmap(p).heights, p.carveZ, `${noiseType} seed ${seed} ${anatomy} ${anatomyAmount}`);
      }
    }, 600000);
  }
});

describe('(c) the boards the fix does not reach: bit for bit as on main (cd8e88d1)', () => {
  // MEASURED on main cd8e88d1 (fnv-1a of the Float32 heights; re-pinned for batch-1228d -- main's Back A / Old female A2 /
  // reworked Faceted Stone moved the four Faceted boards; on 014d9e52 they were 11ecf711 / f4c09491 / d6bc80b9 / a6f173f1)
  const PIN = {
    legacyFaceted: 'e0d02b55',
    legacyElder: '65bd3013',
    flatFill: 'f0f66449',
    fillInside: '5b86e24f',
    fillSimplex: '3b5c3bdc',
  };
  const BOARDS = {
    legacyFaceted: { ...W7, terrainFit: 'legacy', noiseType: 'faceted', seed: 1234, anatomy: 'back', anatomyAmount: 2, nx: 70, nz: 100 },
    legacyElder: { ...W7, terrainFit: 'legacy', noiseType: 'faceted', seed: 1234, anatomy: 'elder', anatomyAmount: 2, nx: 141, nz: 201 },
    flatFill: { ...W7, shapeFlat: true, surfaceHeightIn: 0.5, noiseType: 'faceted', seed: 1234, anatomy: 'back', anatomyAmount: 2, nx: 70, nz: 100 },
    fillInside: { ...W7, noiseType: 'faceted', seed: 1234, anatomy: 'elder', anatomyAmount: 1, nx: 70, nz: 100 }, // main: 0.00089 .. 1.47207
    fillSimplex: { ...W7, noiseType: 'simplex', seed: 42, nx: 141, nz: 201 },
  };
  for (const k of Object.keys(PIN)) it(k, () => { expect(fnv(generateHeightmap(BOARDS[k]).heights)).toBe(PIN[k]); }, 120000);
});

describe("(d) a saved 'fill' board opens with the fix (MIGRATIONS 'terrain-fit-fill-sampler')", () => {
  it('declared once; a no-op record on fill boards (writes nothing)', () => {
    const m = MIGRATIONS.filter((x) => x.id === 'terrain-fit-fill-sampler');
    expect(m).toHaveLength(1);
    expect(m[0].when({ terrainFit: 'fill' })).toBe(true);
    expect(m[0].when({ terrainFit: 'legacy' })).toBe(false);
    const p = { ...clone(W7) };
    const before = JSON.stringify(p);
    m[0].apply(p);
    expect(JSON.stringify(p)).toBe(before);
  });

  const saved = { ...P };
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved); window.svgEditor = null; _forgetHeights(); localStorage.clear(); });
  it('a project load (snapshot-manager applySnapshot: DEFAULT for missing keys, then MIGRATIONS): inside 0..carveZ (main cd8e88d1: lowest -0.00031)', async () => {
    // his kind of board as it saves: Faceted Stone 1234, Back at Amount 2, 7 x 10 at the default spacing (141 x 201). (On
    // 014d9e52 this was Old female A2, over carveZ at 1.50194; on cd8e88d1 that board stays inside.)
    const SNAP = { widthIn: 7, heightIn: 10, carveZ: 1.5, spacing: 0.05, terrainFit: 'fill', noiseType: 'faceted', seed: 1234, anatomy: 'back', anatomyAmount: 2 };
    for (const k of Object.keys(DEFAULT)) {
      if (k in SNAP) continue;
      if (NEW_BOARD_ONLY_KEYS.includes(k)) { delete P[k]; continue; }
      P[k] = clone(DEFAULT[k]);
    }
    Object.assign(P, clone(SNAP));
    runMigrations(P);
    expect(P.terrainFit).toBe('fill');
    window.svgEditor = { _layers: [] };
    _forgetHeights();
    await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
    inside(lastResult.heights, P.carveZ, 'loaded board');
  }, 180000);
});
