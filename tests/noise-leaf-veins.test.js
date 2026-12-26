/**
 * LEAF VEINS (Fred 2026-12-25, "Érable, chêne: wow"): the leaf-species Noise Types, generated from
 * core/noise/leaf-veins.js LEAF_SPECIES and listed after the existing filters. Pinned here:
 *   - saved boards keep their look: the existing filters' ids / order before the leaf entries, and existing filters'
 *     output (hash pins on a small grid, measured on origin/main 89a5e2c2);
 *   - every species is registered, labelled, declares its tweaks, returns finite values near its nominalRange;
 *   - the main vein is centred by default and moves with Main Vein Position; the angle tilts it;
 *   - a mirrored board (Symmetry X / Radial) lines the main vein up with the mirror line;
 *   - the seed changes the leaf;
 *   - Follow Frame: off by default (no outline reaches the heightmap), on = the veins stop at the frame's outline.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { PerlinNoise } from '../bspline-frame-builder/b-spline-gen/html/core/noise.js';
import { NoiseList, NoiseModes, NoiseTweaks, NoiseMetadata } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { LEAF_SPECIES, LEAF_MODES, followsFrame } from '../bspline-frame-builder/b-spline-gen/html/core/noise/leaf-veins.js';
import { foldUV, generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { leafOutlineOf, leafOutlineDigest } from '../bspline-frame-builder/b-spline-gen/html/core/flatten-band-outline.js';

const EXISTING = ['simplex', 'sculptural', 'hetero', 'basalt', 'artifact', 'stone', 'cracked', 'chest', 'carved', 'faceted',
  'ripples', 'sandstone', 'silk', 'eroded', 'magma', 'reef', 'glacier', 'mars', 'moon', 'venus', 'mycelium', 'dunes'];
const LEAVES = [['leaf-maple', 'Leaf: Maple'], ['leaf-oak', 'Leaf: Oak'], ['leaf-beech', 'Leaf: Beech'], ['leaf-fig', 'Leaf: Fig'],
  ['leaf-ginkgo', 'Leaf: Ginkgo'], ['leaf-fern', 'Leaf: Fern'], ['leaf-bamboo', 'Leaf: Bamboo'], ['leaf-cells', 'Leaf: Cells']];
const MIDRIB = ['leaf-maple', 'leaf-oak', 'leaf-beech', 'leaf-fig', 'leaf-fern', 'leaf-bamboo'];

const ASPECT = 4 / 6;
const refs = (seed) => ({ noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) });
const params = (seed, tweaks = {}, extra = {}) => ({ widthIn: 4, heightIn: 6, seed, scale: 3.7, warpIntensity: 1, tweaks, ...extra });
const NO_CELLS = { cellStrength: 0, meshStrength: 0 };

function grid(id, seed, n = 32, tweaks = {}, extra = {}) {
  const r = refs(seed), p = params(seed, tweaks, extra), out = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(NoiseModes[id](i / (n - 1), j / (n - 1), ASPECT, p, r));
  return out;
}
/** Where the main vein crosses row sv: the middle of the row's top plateau (values within 0.01 of the row's peak) inside
 *  su in [lo, hi], cells off. */
function veinAt(id, sv, seed = 42, tweaks = {}, lo = 0.2, hi = 0.8) {
  const r = refs(seed), p = params(seed, { ...NO_CELLS, ...tweaks }), N = 601;
  const vals = [];
  for (let i = 0; i < N; i++) { const su = lo + (hi - lo) * i / (N - 1); vals.push([su, NoiseModes[id](su, sv, ASPECT, p, r)]); }
  const top = Math.max(...vals.map((v) => v[1]));
  const at = vals.filter((v) => v[1] > top - 0.01).map((v) => v[0]);
  return at.reduce((a, b) => a + b, 0) / at.length;
}

describe('saved boards keep their look', () => {
  it('the existing filters keep their ids and order; the leaf entries come after them', () => {
    const ids = NoiseList.map((m) => m.id);
    expect(ids.slice(0, EXISTING.length)).toEqual(EXISTING);
    expect(ids.slice(EXISTING.length)).toEqual(LEAVES.map((l) => l[0]));
  });
  it("existing filters' output is unchanged (sha256 of a 24 x 24 grid, measured on origin/main)", () => {
    const PIN = { mycelium: 'fb267cddfc256588', faceted: 'b17ba69589f59f14', ripples: '7edaddf3446fe2dd' };
    for (const [id, want] of Object.entries(PIN)) {
      const p = { widthIn: 7, heightIn: 9, nx: 48, nz: 62, seed: 42, scale: 3.7, octaves: 4, roughness: 0.5, warpIntensity: 1, tweaks: {} };
      const r = refs(42), a = new Float64Array(24 * 24);
      for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) a[j * 24 + i] = NoiseModes[id](i / 23, j / 23, 7 / 9, p, r);
      expect(createHash('sha256').update(Buffer.from(a.buffer)).digest('hex').slice(0, 16), id).toBe(want);
    }
  });
});

describe('the leaf species are registered from the LEAF_SPECIES table', () => {
  it('one mode per table row, labelled, in the table order', () => {
    expect(LEAF_SPECIES.map((s) => [s.id, s.label])).toEqual(LEAVES);
    expect(LEAF_MODES.map((m) => m.id)).toEqual(LEAVES.map((l) => l[0]));
    for (const [id, label] of LEAVES) {
      expect(NoiseList.find((m) => m.id === id).label).toBe(label);
      expect(typeof NoiseModes[id]).toBe('function');
      expect(NoiseMetadata[id].nominalRange).toEqual(LEAF_SPECIES.find((s) => s.id === id).range);
    }
  });
  it('each declares its tweaks (defaults inside their ranges); the vein species have the main-vein and cell sliders', () => {
    for (const [id] of LEAVES) {
      const t = NoiseTweaks[id];
      expect(t.length, id).toBeGreaterThan(0);
      for (const r of t) { expect(r.default).toBeGreaterThanOrEqual(r.min); expect(r.default).toBeLessThanOrEqual(r.max); }
      const keys = t.map((r) => r.key);
      expect(keys).toContain('cellSize'); expect(keys).toContain('meshStrength'); expect(keys).toContain('followFrame');
      if (id !== 'leaf-cells') for (const k of ['midribPos', 'midribAngle', 'veinHeight', 'randomness']) expect(keys, `${id} ${k}`).toContain(k);
    }
    expect(NoiseTweaks['leaf-maple'].find((t) => t.key === 'midribPos').default).toBe(0);
    expect(NoiseTweaks['leaf-maple'].find((t) => t.key === 'followFrame').default).toBe(0);
  });
  it('finite on a grid, inside a small margin of its nominalRange, with real relief, every seed', () => {
    for (const [id] of LEAVES) {
      const [lo, hi] = NoiseMetadata[id].nominalRange;
      for (const seed of [42, 7, 123]) {
        const a = grid(id, seed, 40);
        for (const v of a) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(lo - 0.02); expect(v).toBeLessThanOrEqual(hi + 0.08); }
        const inRange = a.filter((v) => v >= lo - 1e-9 && v <= hi + 1e-9).length / a.length;
        expect(inRange, `${id} seed ${seed}`).toBeGreaterThan(0.95);
        expect(Math.max(...a) - Math.min(...a), id).toBeGreaterThan(0.25);
      }
    }
  });
});

describe('the main vein: centred by default, adjustable', () => {
  it('sits at the board centre (+-0.02 of the width) on every row and seed, cells off', () => {
    for (const id of MIDRIB) for (const seed of [42, 7, 123]) for (const sv of [0.25, 0.5, 0.75]) {
      expect(Math.abs(veinAt(id, sv, seed) - 0.5), `${id} seed ${seed} sv ${sv}`).toBeLessThan(0.02);
    }
  });
  it('Main Vein Position moves it by that share of the width', () => {
    for (const id of MIDRIB) {
      expect(Math.abs(veinAt(id, 0.5, 42, { midribPos: 0.2 }, 0.45, 0.95) - 0.7), id).toBeLessThan(0.025);
      expect(Math.abs(veinAt(id, 0.5, 42, { midribPos: -0.2 }, 0.05, 0.55) - 0.3), id).toBeLessThan(0.025);
    }
  });
  it('Main Vein Angle tilts it: the vein crosses the upper and lower rows on opposite sides of the centre', () => {
    for (const id of ['leaf-oak', 'leaf-beech', 'leaf-fern']) {
      const up = veinAt(id, 0.8, 42, { midribAngle: 20 }, 0.35, 0.95), down = veinAt(id, 0.2, 42, { midribAngle: 20 }, 0.05, 0.65);
      expect(up - 0.5, id).toBeGreaterThan(0.08);
      expect(down - 0.5, id).toBeLessThan(-0.08);
    }
  });
});

describe('Symmetry (core/terrain.js folds su / sv before the filter)', () => {
  const folded = (id, sym, seed = 42, n = 41, tweaks = {}) => {
    const p = { ...params(seed, tweaks), symmetry: sym }, r = refs(seed), o = {}, out = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { foldUV(i / (n - 1), j / (n - 1), p, o); out.push(NoiseModes[id](o.su, o.sv, ASPECT, p, r)); }
    return out;
  };
  it('mirror X: equal values at mirrored points, and the main vein ON the mirror line (the row peak at the centre column)', () => {
    const n = 41;
    for (const id of MIDRIB) {
      const a = folded(id, 'x', 42, n, NO_CELLS);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) expect(a[j * n + i]).toBe(a[j * n + (n - 1 - i)]);
        const mid = a[j * n + (n - 1) / 2];
        for (let i = 12; i <= 28; i++) expect(mid, `${id} row ${j} col ${i}`).toBeGreaterThanOrEqual(a[j * n + i] - 1e-9);
      }
    }
  });
  it('radial: mirrored both ways, finite, the main vein still on the vertical mirror line', () => {
    const n = 41;
    for (const id of ['leaf-maple', 'leaf-oak']) {
      const a = folded(id, 'radial', 42, n, NO_CELLS);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        expect(Number.isFinite(a[j * n + i])).toBe(true);
        expect(a[j * n + i]).toBe(a[(n - 1 - j) * n + (n - 1 - i)]);
      }
      const j = 30, mid = a[j * n + 20];
      for (let i = 12; i <= 28; i++) expect(mid).toBeGreaterThanOrEqual(a[j * n + i] - 1e-9);
    }
  });
});

describe('the seed and the randomness change the leaf', () => {
  it('different seeds give different fields', () => {
    for (const [id] of LEAVES) {
      const a = grid(id, 42);
      expect(grid(id, 7), id).not.toEqual(a);
      expect(grid(id, 123), id).not.toEqual(a);
      expect(grid(id, 42), id).toEqual(a); // deterministic
    }
  });
  it('Vein Randomness changes the veins', () => {
    for (const id of MIDRIB) expect(grid(id, 42, 32, { randomness: 0 }), id).not.toEqual(grid(id, 42, 32, { randomness: 1 }));
  });
});

describe('Follow Frame (the frame outline becomes the leaf outline)', () => {
  const board = (tweaks, frame = { templateId: 'template_1' }) => ({ noiseType: 'leaf-oak', widthIn: 4, heightIn: 6, seed: 42, frame, filterTweaks: { 'leaf-oak': tweaks } });
  it('off by default: no outline reaches the heightmap and the heights digest gets no term', () => {
    expect(followsFrame(board({}))).toBe(false);
    expect(leafOutlineOf(board({}))).toBe(undefined);
    expect(leafOutlineDigest(board({}))).toBe('');
    expect(leafOutlineOf({ ...board({ followFrame: 1 }), noiseType: 'mycelium' })).toBe(undefined); // only a leaf species reads it
  });
  it("on: the frame's outline (the board rectangle with no frame) reaches the heightmap", () => {
    expect(followsFrame(board({ followFrame: 1 }))).toBe(true);
    const o = leafOutlineOf(board({ followFrame: 1 }));
    expect(Array.isArray(o) && o.length > 4).toBe(true); // template_1: lines + arcs
    expect(leafOutlineOf(board({ followFrame: 1 }, null)).length).toBe(4); // no frame: the rectangle
    expect(leafOutlineDigest(board({ followFrame: 1 }))).toMatch(/^\|leaf /);
  });
  it('on: the veins stop at the outline -- outside it only the cells remain; inside, the main vein is still there', () => {
    const b = board({ followFrame: 1, cellStrength: 0, meshStrength: 0 });
    const p = { ...params(42, b.filterTweaks['leaf-oak']), leafOutline: leafOutlineOf(b) };
    const off = params(42, { cellStrength: 0, meshStrength: 0 });
    const r = refs(42), f = NoiseModes['leaf-oak'];
    // template_1's outline sits 0.25" inside the board's sides: su 0.02 is outside it
    let outside = 0, outsideOff = 0;
    for (let k = 0; k < 50; k++) { const sv = 0.05 + 0.9 * k / 49; outside = Math.max(outside, f(0.02, sv, ASPECT, p, r)); outsideOff = Math.max(outsideOff, f(0.02, sv, ASPECT, off, r)); }
    expect(outside).toBeCloseTo(0.06, 6); // BASE: no vein
    expect(outsideOff).toBeGreaterThan(0.2); // with Follow Frame off, side veins run there
    expect(f(0.5, 0.3, ASPECT, p, r)).toBeGreaterThan(0.5); // the main vein, inside (clear of the border strip + fade)
  });
  it('on: a flat border strip just inside the outline -- no marginal vein, no rim; only the cells + fine mesh show there', () => {
    // Fred 2026-12-26: "border isn't nice, I'll just use a flat border with the small detail showing"
    const b = board({ followFrame: 1, cellStrength: 0, meshStrength: 0 });
    const bare = { ...params(42, b.filterTweaks['leaf-oak']), leafOutline: leafOutlineOf(b) };
    const bd = board({ followFrame: 1 });
    const detail = { ...params(42, bd.filterTweaks['leaf-oak']), leafOutline: leafOutlineOf(bd) };
    const r = refs(42), f = NoiseModes['leaf-oak'];
    // template_1's sides: the outline at 0.25" from the board's edge (su 0.0625 on this 4" board); the strip = the next 0.35"
    let top = 0, lo = Infinity, hi = 0;
    for (let i = 0; i < 12; i++) for (let k = 0; k < 40; k++) {
      const su = (0.27 + 0.33 * i / 11) / 4, sv = 0.2 + 0.6 * k / 39;
      for (const u of [su, 1 - su]) {
        top = Math.max(top, f(u, sv, ASPECT, bare, r));
        const d = f(u, sv, ASPECT, detail, r); lo = Math.min(lo, d); hi = Math.max(hi, d);
      }
    }
    expect(top).toBeCloseTo(0.06, 6); // BASE everywhere in the strip: flat, no vein along the contour
    expect(hi - lo).toBeGreaterThan(0.05); // the cells + mesh still show there
  });
  it('the heightmap with it on differs only when asked: params without leafOutline build as before', () => {
    const base = { widthIn: 4, heightIn: 6, seed: 42, nx: 21, nz: 31, noiseType: 'leaf-oak', filterTweaks: { 'leaf-oak': { followFrame: 1 } } };
    const a = generateHeightmap(base).heights, b = generateHeightmap({ ...base, filterTweaks: {} }).heights;
    expect(Array.from(a)).toEqual(Array.from(b)); // the toggle alone, with no outline handed in, changes nothing
    const c = generateHeightmap({ ...base, leafOutline: leafOutlineOf({ ...base, frame: { templateId: 'template_1' } }) }).heights;
    expect(Array.from(c)).not.toEqual(Array.from(a));
  });
});
