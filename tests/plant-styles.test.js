/**
 * PLANT (Fred 2026-12-25 "Érable, chêne: wow"; 2026-12-26: its own panel, stacking on an Anatomy body; final pick Maple,
 * Oak, Beech, Fig, Cells): core/noise/leaf-veins.js PLANT_TYPES (P.plant), the relief ADDED on top of the map after the
 * body (core/terrain.js: filter -> withAnatomy -> withPlant). Pinned here:
 *   - saved boards keep their look: plant absent / 'none' gives the same heights as origin/main 7f0b3ae1 (with a body too);
 *     the Noise Type list has no leaf entries; the Anatomy dropdown is None + the 3 bodies only;
 *   - the Plant dropdown: None + the five plants; its rows apply per plant (Cells: no vein rows);
 *   - a plant on a filter: differs from the plain filter, never lowers it, keeps its hills; a mirrored board stays exact;
 *   - a plant on a body: differs from both alone and keeps the body's big forms;
 *   - the main vein: centred by default, moved by Main Vein Position, tilted by Main Vein Angle; on the mirror line;
 *   - Follow Frame: the frame outline reaches the heightmap only while on; a flat border strip inside it;
 *   - Follow Hills: bends the leaf, keeps its shape (each side vein tilted at most 25 deg x Amount); at Amount 1 the main
 *     vein on the crest of the board's Macro field; nothing on a Flat board or at Amount 0;
 *   - strength: the main vein at most 1.15 x a side vein.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { PerlinNoise } from '../bspline-frame-builder/b-spline-gen/html/core/noise.js';
import { NoiseList, NoiseModes, NoiseMetadata } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { SeedTypes } from '../bspline-frame-builder/b-spline-gen/html/core/seed/index.js';
import { LEAF_SPECIES, PLANT_CONTROLS, PLANT_TYPES, plantOf, plantRowApplies, withPlant, plantRelief, followsFrame, buildVeinField } from '../bspline-frame-builder/b-spline-gen/html/core/noise/leaf-veins.js';
import { ANATOMY_TYPES } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { foldUV, generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { leafOutlineOf, leafOutlineDigest } from '../bspline-frame-builder/b-spline-gen/html/core/flatten-band-outline.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const PLANTS = [['leaf-maple', 'Maple'], ['leaf-oak', 'Oak'], ['leaf-beech', 'Beech'], ['leaf-fig', 'Fig'], ['leaf-cells', 'Cells']];
const MIDRIB = ['leaf-maple', 'leaf-oak', 'leaf-beech', 'leaf-fig'];
const SP = Object.fromEntries(LEAF_SPECIES.map((s) => [s.id, s]));
const ASPECT = 4 / 6;
const refs = (seed) => ({ noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) });
const NO_CELLS = { plantCellWalls: 0, plantFineMesh: 0 };
const params = (seed, extra = {}) => ({ widthIn: 4, heightIn: 6, seed, scale: 3.7, warpIntensity: 1, ...extra });
const hash = (a) => createHash('sha256').update(Buffer.from(Float64Array.from(a).buffer)).digest('hex').slice(0, 16);
const board = (o) => ({ ...DEFAULT, widthIn: 4, heightIn: 6, nx: 41, nz: 61, seed: 42, ...o });

/** Where the main vein crosses row sv: the middle of the row's top plateau inside su in [lo, hi], cells off. */
function veinAt(id, sv, seed = 42, extra = {}, lo = 0.2, hi = 0.8, cMul = 1) {
  const r = refs(seed), p = params(seed, { ...NO_CELLS, ...extra }), N = 601, vals = [];
  for (let i = 0; i < N; i++) { const su = lo + (hi - lo) * i / (N - 1); vals.push([su, plantRelief(SP[id], su, sv, ASPECT, p, r, cMul)]); }
  const top = Math.max(...vals.map((v) => v[1]));
  const at = vals.filter((v) => v[1] > top - 0.01).map((v) => v[0]);
  return at.reduce((a, b) => a + b, 0) / at.length;
}

const blurCorr = (h1, h2) => { // the two maps blurred hard: their correlation (the big forms)
  const blur = (h) => { const W = 41, H = 61, o = []; for (let j = 4; j < H - 4; j += 4) for (let i = 4; i < W - 4; i += 4) {
    let s = 0; for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) s += h[(j + b) * W + i + a]; o.push(s); } return o; };
  const A = blur(h1), B = blur(h2), mean = (x) => x.reduce((s, v) => s + v, 0) / x.length, ma = mean(A), mb = mean(B);
  let sab = 0, saa = 0, sbb = 0;
  for (let k = 0; k < A.length; k++) { sab += (A[k] - ma) * (B[k] - mb); saa += (A[k] - ma) ** 2; sbb += (B[k] - mb) ** 2; }
  return sab / Math.sqrt(saa * sbb);
};
const PIN = { none: '83421d4f8ffebd9b', noneStone: '8a723768c20995c3', gauntAbsent: '8f4da136dea5b9cb' }; // gauntAbsent (Wind Dunes): (re-pinned 2026-12-28, branch filters-rework: the filter was replaced in place by its approved Filter Lab rework, owner override 2026-12-26 -- no old-look pin for a reworked filter)
const CASES = { none: { noiseType: 'simplex' }, noneStone: { noiseType: 'stone', symmetry: 'none', seed: 7 }, gauntAbsent: { noiseType: 'dunes', anatomy: 'gaunt' } };

describe('saved boards keep their look', () => {
  it("plant absent (a board saved before): the heights of origin/main 7f0b3ae1, with a body too (sha256 of a 41 x 61 heightmap)", () => {
    for (const [name, o] of Object.entries(CASES)) {
      const p = board(o);
      for (const k of Object.keys(p)) if (k.startsWith('plant')) delete p[k];
      expect(hash(generateHeightmap(p).heights), name).toBe(PIN[name]);
    }
  });
  it("plant 'none' (whatever its sliders): the same heights -- the plant code hands back the map's own fn", () => {
    for (const [name, o] of Object.entries(CASES)) {
      expect(hash(generateHeightmap(board({ ...o, plant: 'none', plantAmount: 1.7, plantVeinHeight: 2 })).heights), name).toBe(PIN[name]);
    }
    const f = () => 0;
    expect(withPlant(f, { plant: 'none' }, { cMultiplier: 1 })).toBe(f);
    expect(withPlant(f, { plant: 'leaf-oak', plantAmount: 0 }, { cMultiplier: 1 })).toBe(f);
  });
  it("an old board without P.plant loads as None (absent = None; MIGRATIONS 'plant-none' declared, writes nothing)", () => {
    expect(plantOf({}).id).toBe('none');
    expect(plantOf({ plant: 'gone' }).id).toBe('none');
    const m = MIGRATIONS.find((x) => x.id === 'plant-none');
    const old = { noiseType: 'simplex', anatomy: 'gaunt' };
    expect(m.when(old)).toBe(true);
    const after = { ...old }; m.apply(after);
    expect(after).toEqual(old);
    expect(DEFAULT.plant).toBe('none');
  });
  it('the Noise Type list carries no plant (they never shipped there)', () => {
    expect(NoiseList.some((m) => m.id.startsWith('leaf-'))).toBe(false);
  });
});

describe('the dropdowns: Anatomy keeps its bodies, Plant has its own', () => {
  it('Anatomy: None + the three bodies only (as on main)', () => {
    expect(ANATOMY_TYPES.map((t) => t.id)).toEqual(['none', 'gaunt', 'back', 'elder']);
  });
  it('Plant: None, then the five plants', () => {
    expect(PLANT_TYPES.map((t) => [t.id, t.label])).toEqual([['none', 'None'], ...PLANTS]);
    expect(LEAF_SPECIES.map((s) => [s.id, s.label])).toEqual(PLANTS);
  });
  it('the plant rows apply while a plant is picked (Cells: no vein rows; the Amount row of Follow Hills while it is ticked)', () => {
    for (const c of PLANT_CONTROLS) {
      expect(plantRowApplies(c, { plant: 'none' }), c.key).toBe(false);
      expect(plantRowApplies(c, { plant: 'leaf-oak', plantFollowHills: true }), c.key).toBe(true);
      expect(plantRowApplies(c, { plant: 'leaf-cells', plantFollowHills: true }), c.key).toBe(!c.veins);
    }
    expect(plantRowApplies(PLANT_CONTROLS.find((c) => c.key === 'plantFollowHillsAmount'), { plant: 'leaf-oak' })).toBe(false);
  });
  it('every plant row is a P key with its default; the toggles default off', () => {
    for (const c of PLANT_CONTROLS) expect(DEFAULT[c.key], c.key).toBe(c.default);
    expect(PLANT_CONTROLS.filter((c) => c.type === 'toggle').map((c) => [c.key, c.default])).toEqual([['plantFollowFrame', false], ['plantFollowHills', false]]);
  });
});

describe('a plant on a body: stacked (filter -> body -> plant)', () => {
  it('Gaunt + Maple differs from Gaunt alone and from Maple alone, and keeps the body\'s big forms', () => {
    const o = { noiseType: 'simplex', symmetry: 'none' };
    const body = generateHeightmap(board({ ...o, anatomy: 'gaunt' })).heights;
    const leaf = generateHeightmap(board({ ...o, plant: 'leaf-maple' })).heights;
    const both = generateHeightmap(board({ ...o, anatomy: 'gaunt', plant: 'leaf-maple' })).heights;
    expect(hash(both)).not.toBe(hash(body));
    expect(hash(both)).not.toBe(hash(leaf));
    expect(blurCorr(body, both)).toBeGreaterThan(0.9);
    expect(blurCorr(body, both)).toBeGreaterThan(blurCorr(leaf, both)); // closer to the body than to the leaf alone
  });
});

describe('a plant on a filter: added on top, the filter kept', () => {
  const ctxOf = (noiseType, p) => ({ cMultiplier: NoiseMetadata[noiseType].cMultiplier, fold: (u, v, out) => foldUV(u, v, p, out) });
  for (const noiseType of ['stone', 'dunes']) {
    it(`Maple on ${noiseType}: differs from the plain filter, never lower, by at most its own relief`, () => {
      const p = { ...params(42), noiseType, plant: 'leaf-maple', plantAmount: 0.6, tweaks: {} }, r = refs(42);
      const f = withPlant(NoiseModes[noiseType], p, ctxOf(noiseType, p));
      let maxD = 0, minD = Infinity;
      for (let j = 0; j < 30; j++) for (let i = 0; i < 20; i++) {
        const su = i / 19, sv = j / 29;
        r.rawU = su; r.rawV = sv;
        const d = f(su, sv, ASPECT, p, r) - NoiseModes[noiseType](su, sv, ASPECT, p, r);
        maxD = Math.max(maxD, d); minD = Math.min(minD, d);
      }
      expect(minD).toBeGreaterThanOrEqual(0);
      expect(maxD).toBeGreaterThan(0.1);
      expect(maxD).toBeLessThan(0.5); // "less strong" (2026-12-26): it was ~0.6 at the first strength
    });
    it(`Maple on ${noiseType}: the heightmap keeps the filter's hills (its low band) and adds the veins`, () => {
      const plain = generateHeightmap(board({ noiseType, symmetry: 'none' })).heights;
      const leaf = generateHeightmap(board({ noiseType, symmetry: 'none', plant: 'leaf-maple' })).heights;
      expect(hash(leaf)).not.toBe(hash(plain));
      expect(blurCorr(plain, leaf)).toBeGreaterThan(0.9); // the hills: the two maps blurred hard correlate strongly
    });
  }
  it('mirror X stays exact (heightmap columns mirror), radial both ways', () => {
    for (const [sym, both] of [['x', false], ['radial', true]]) {
      const h = generateHeightmap(board({ noiseType: 'simplex', symmetry: sym, plant: 'leaf-oak' })).heights, W = 41, H = 61;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        expect(h[j * W + i]).toBeCloseTo(h[j * W + (W - 1 - i)], 12);
        if (both) expect(h[j * W + i]).toBeCloseTo(h[(H - 1 - j) * W + i], 12);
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
  it('Main Vein Position moves it by that share of the width; Main Vein Angle tilts it', () => {
    for (const id of MIDRIB) {
      expect(Math.abs(veinAt(id, 0.5, 42, { plantMainVeinPos: 0.2 }, 0.45, 0.95) - 0.7), id).toBeLessThan(0.025);
      expect(Math.abs(veinAt(id, 0.5, 42, { plantMainVeinPos: -0.2 }, 0.05, 0.55) - 0.3), id).toBeLessThan(0.025);
    }
    for (const id of ['leaf-oak', 'leaf-beech']) {
      expect(veinAt(id, 0.8, 42, { plantMainVeinAngle: 20 }, 0.35, 0.95) - 0.5, id).toBeGreaterThan(0.08);
      expect(veinAt(id, 0.2, 42, { plantMainVeinAngle: 20 }, 0.05, 0.65) - 0.5, id).toBeLessThan(-0.08);
    }
  });
  it('mirror X: the main vein ON the mirror line (the row peak at the centre column)', () => {
    const n = 41;
    for (const id of MIDRIB) {
      const p = params(42, { ...NO_CELLS, symmetry: 'x' }), r = refs(42), o = {}, a = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { foldUV(i / (n - 1), j / (n - 1), p, o); a.push(plantRelief(SP[id], o.su, o.sv, ASPECT, p, r, 1)); }
      for (let j = 4; j < n - 4; j++) {
        const mid = a[j * n + 20];
        for (let i = 12; i <= 28; i++) expect(mid, `${id} row ${j} col ${i}`).toBeGreaterThanOrEqual(a[j * n + i] - 1e-9);
      }
    }
  });
  it('the seed changes the leaf; the same seed gives the same leaf', () => {
    const grid = (id, seed) => { const r = refs(seed), p = params(seed), o = []; for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) o.push(plantRelief(SP[id], i / 23, j / 23, ASPECT, p, r, 1)); return o; };
    for (const [id] of PLANTS) { const a = grid(id, 42); expect(grid(id, 7), id).not.toEqual(a); expect(grid(id, 42), id).toEqual(a); }
  });
});

describe('Follow Frame (the frame outline becomes the leaf outline)', () => {
  const fb = (o, frame = { templateId: 'template_1' }) => ({ plant: 'leaf-oak', widthIn: 4, heightIn: 6, seed: 42, frame, ...o });
  it('off by default: no outline reaches the heightmap and the heights digest gets no term', () => {
    expect(followsFrame(fb({}))).toBe(false);
    expect(leafOutlineOf(fb({}))).toBe(undefined);
    expect(leafOutlineDigest(fb({}))).toBe('');
    expect(leafOutlineOf(fb({ plantFollowFrame: true, plant: 'none', anatomy: 'gaunt' }))).toBe(undefined); // only a plant reads it
  });
  it("on: the frame's outline (the board rectangle with no frame) reaches the heightmap", () => {
    expect(followsFrame(fb({ plantFollowFrame: true }))).toBe(true);
    expect(leafOutlineOf(fb({ plantFollowFrame: true })).length).toBeGreaterThan(4);
    expect(leafOutlineOf(fb({ plantFollowFrame: true }, null)).length).toBe(4);
    expect(leafOutlineDigest(fb({ plantFollowFrame: true }))).toMatch(/^\|leaf /);
  });
  it('on: no vein outside the outline, a flat border strip inside it with only the cells, the main vein further in', () => {
    const b = fb({ plantFollowFrame: true });
    const bare = params(42, { ...NO_CELLS, plantFollowFrame: true, leafOutline: leafOutlineOf(b) });
    const detail = params(42, { plantFollowFrame: true, leafOutline: leafOutlineOf(b) });
    const r = refs(42), f = (su, sv, p) => plantRelief(SP['leaf-oak'], su, sv, ASPECT, p, r, 1);
    // template_1's sides: the outline 0.25" from the board's edge (su 0.0625 on this 4" board)
    let top = 0, lo = Infinity, hi = 0;
    for (let i = 0; i < 16; i++) for (let k = 0; k < 40; k++) {
      const su = (0.02 + 0.58 * i / 15) / 4, sv = 0.2 + 0.6 * k / 39;
      for (const u of [su, 1 - su]) {
        top = Math.max(top, f(u, sv, bare));
        if (su > 0.27 / 4) { const d = f(u, sv, detail); lo = Math.min(lo, d); hi = Math.max(hi, d); }
      }
    }
    expect(top).toBe(0); // no vein outside the outline or in the strip: no marginal vein, no rim
    expect(hi - lo).toBeGreaterThan(0.05); // the cells + mesh still show in the strip
    expect(f(0.5, 0.3, bare)).toBeGreaterThan(0.5); // the main vein, inside
  });
});

describe('Follow Hills (the veins read the Macro field)', () => {
  // the board's Macro field as terrain.js's coarse pass reads it (Smooth Hills: its cMultiplier; macroScale 0.35)
  const cMul = NoiseMetadata.simplex.cMultiplier;
  const M = (seed, su, sv) => SeedTypes.perlin(su * 0.35 * cMul * ASPECT, sv * 0.35 * cMul, { noiseCoarse: refs(seed).noiseCoarse });
  /** the crests across row sv: the su of every interior local maximum of the Macro field in [0.03, 0.97] */
  const crestsAt = (seed, sv) => {
    const N = 470, v = Array.from({ length: N + 1 }, (_, i) => M(seed, 0.03 + 0.94 * i / N, sv)), out = [];
    for (let i = 1; i < N; i++) if (v[i] >= v[i - 1] && v[i] > v[i + 1]) out.push(0.03 + 0.94 * i / N);
    return out;
  };
  it('on at Amount 1: the main vein climbs onto the crests -- higher ground than the centre line on every board, on a crest on most rows', () => {
    // (a crest that jumps across a saddle is followed at a limited slope, so not every row is on it)
    let onCrest = 0, rows = 0;
    for (const id of ['leaf-oak', 'leaf-beech']) for (const seed of [42, 7, 123]) {
      let gain = 0, moved = 0;
      for (let sv = 0.2; sv <= 0.801; sv += 0.05) {
        const crests = crestsAt(seed, sv);
        const on = veinAt(id, sv, seed, { plantFollowHills: true, plantFollowHillsAmount: 1 }, 0.03, 0.97, cMul);
        rows++;
        if (crests.some((c) => Math.abs(c - on) < 0.06)) onCrest++;
        gain += M(seed, on, sv) - M(seed, 0.5, sv);
        if (Math.abs(on - 0.5) > 0.05) moved++;
      }
      expect(gain, `${id} seed ${seed}`).toBeGreaterThan(0);
      expect(moved, `${id} seed ${seed}`).toBeGreaterThan(2);
    }
    expect(onCrest / rows).toBeGreaterThanOrEqual(0.5);
  });
  it('off by default, and nothing on a Flat board', () => {
    const grid = (extra) => { const r = refs(42), p = params(42, extra), o = []; for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) o.push(plantRelief(SP['leaf-oak'], i / 23, j / 23, ASPECT, p, r, cMul)); return o; };
    const base = grid({});
    expect(grid({ plantFollowHills: true })).not.toEqual(base);
    expect(grid({ plantFollowHills: true, shapeFlat: true })).toEqual(base);
    expect(grid({ plantFollowHills: true, plantFollowHillsAmount: 0 })).toEqual(base); // Amount 0: not bent at all
  });
  it("keeps the leaf's shape (2026-12-26: with it on the species was no longer recognisable): the same side veins in the same order, each tilted at most 25 deg x Amount", () => {
    // the layout in its own frame (buildVeinField's veins), Follow Hills off vs on at the default Amount and at 1
    const tw = (followAmount) => ({ midribPos: 0, midribAngle: 0, veinHeight: 1, veinWidth: 1, veinDensity: 1, randomness: 0.5, followAmount });
    const chord = (v) => { const p = v.pts, n = p.length; return Math.atan2(p[n - 1] - p[1], p[n - 2] - p[0]); };
    let tilted = 0;
    for (const id of ['leaf-oak', 'leaf-beech', 'leaf-fig']) for (const seed of [42, 7, 123]) {
      const hill = { key: [seed], M: (x, y) => M(seed, x, y) };
      const lay = (o) => buildVeinField(SP[id], { seed, aspect: ASPECT, heightIn: 6, ...o }).veins;
      const sides = (o) => lay(o).filter((v) => v.order === 1);
      const off = sides({ tw: tw(0.5) });
      for (const amount of [0.5, 1]) {
        const on = sides({ tw: tw(amount), hill });
        expect(on.length, `${id} seed ${seed}`).toBe(off.length);
        on.forEach((v, k) => {
          const d = Math.abs(Math.atan2(Math.sin(chord(v) - chord(off[k])), Math.cos(chord(v) - chord(off[k])))) * 180 / Math.PI;
          expect(d, `${id} seed ${seed} amount ${amount} vein ${k}`).toBeLessThanOrEqual(25 * amount + 0.5);
          if (d > 2) tilted++;
        });
      }
    }
    expect(tilted).toBeGreaterThan(20); // and they do bend
  });
});

describe('strength (Fred 2026-12-26: "veins less strong", no tall main-vein ridge)', () => {
  it('the main vein stands at most 1.15 x a side vein (still the highest), cells off', () => {
    for (const id of MIDRIB) {
      const r = refs(42), p = params(42, NO_CELLS);
      let top = 0;
      for (let j = 0; j <= 120; j++) for (let i = 0; i <= 80; i++) top = Math.max(top, plantRelief(SP[id], i / 80, j / 120, ASPECT, p, r, 1));
      expect(top, id).toBeLessThanOrEqual(1.15 * SP[id].heights[1] + 1e-9);
      expect(top, id).toBeGreaterThan(SP[id].heights[1] * 0.99);
    }
  });
});

describe('Leaf Offset (Fred 2026-12-26 "a vertical offset to the plant filter"): + moves the whole leaf up, in board heights', () => {
  const heights = (o) => generateHeightmap(board({ noiseType: 'simplex', shapeFlat: true, symmetry: 'none', plant: 'leaf-oak', plantAmount: 1, ...o })).heights;
  const W = 41, H = 61;
  // the plant's own addition: the board with the plant minus the same board with None
  const rows = (h) => { const n = heights({ plant: 'none' }); return Array.from({ length: H }, (_, j) => Array.from(h.slice(j * W, (j + 1) * W), (v, i) => v - n[j * W + i])); };
  it('is a declared easy row: default 0, +-0.25, step 0.01, in DEFAULT', () => {
    const r = PLANT_CONTROLS.find((c) => c.key === 'plantOffset');
    expect([r.id, r.label, r.tier, r.default, r.min, r.max, r.step]).toEqual(['offset', 'Leaf Offset', 'easy', 0, -0.25, 0.25, 0.01]);
    expect(DEFAULT.plantOffset).toBe(0);
  });
  it('moves the pattern: relief at (sv) with +0.15 equals relief at (sv - 0.15) with 0, veins and cells alike', () => {
    const r = refs(42), p0 = params(42, { symmetry: 'none' }), p1 = params(42, { symmetry: 'none', plantOffset: 0.15 });
    for (const sv of [0.3, 0.5, 0.7]) for (const su of [0.2, 0.5, 0.8]) {
      expect(plantRelief(SP['leaf-oak'], su, sv, ASPECT, p1, r, 1)).toBeCloseTo(plantRelief(SP['leaf-oak'], su, sv - 0.15, ASPECT, p0, r, 1), 9);
    }
  });
  it('the heightmap shifts by about offset x H rows (+ = toward the top row), both ways', () => {
    const base = rows(heights({}));
    for (const off of [0.15, -0.15]) {
      const m = rows(heights({ plantOffset: off })), want = Math.round(off * (H - 1));
      let best = 0, bestE = Infinity;
      for (let s = -15; s <= 15; s++) {
        let e = 0; for (let j = 16; j < H - 16; j++) for (let i = 0; i < W; i++) e += (m[j][i] - base[j - s][i]) ** 2;
        if (e < bestE) { bestE = e; best = s; }
      }
      expect(Math.abs(best - want), `offset ${off}: best shift ${best}`).toBeLessThanOrEqual(1);
    }
  });
  it('0 = a board saved before: the same heights with the key absent, 0, or the default (a plant-on pin)', () => {
    const p = board({ noiseType: 'simplex', plant: 'leaf-oak' }); delete p.plantOffset;
    const a = hash(generateHeightmap(p).heights);
    expect(hash(generateHeightmap(board({ noiseType: 'simplex', plant: 'leaf-oak', plantOffset: 0 })).heights)).toBe(a);
    expect(a).toBe('5183e43736702340');
    expect(hash(heights({ plantOffset: 0.1 }))).not.toBe(hash(heights({})));
  });
});
