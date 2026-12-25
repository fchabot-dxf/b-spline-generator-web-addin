/**
 * Fred 2026-12-24 ("Can anatomy slider just be a new dropdown in each filter?"; "the detail in smooth hill is lost in
 * anatomical, can we also make sure it stays"): core/noise/anatomy.js -- P.anatomy (a body type from ANATOMY_TYPES) shaped
 * into ANY filter's map at P.anatomyAmount, by core/terrain.js. Only the map's low band moves; its grain goes back on top.
 *   - saved boards: anatomy absent (and 'none', and amount 0) = the heights bit for bit as main 48a16378 (PIN below);
 *   - the anatomy prototypes that were filters of their own (Accent, Lean, Muscle, Back, Gaunt) are not in the filter list;
 *   - Gaunt on: the grain kept (high-band RMS >= 0.9 of the plain filter), the carve range held with no clamp.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { generateHeightmap, foldUV } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { NoiseList, NoiseMetadata } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { ANATOMY_TYPES, ANATOMY_DEFAULT, ANATOMY_AMOUNT_DEFAULT, ANATOMY_AMOUNT_MAX, anatomyOf } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';
import { DEFAULT, P, updateP } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { buildAnatomy, seedFit } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy-gaunt.js';
import { PerlinNoise } from '../bspline-frame-builder/b-spline-gen/html/core/noise.js';
import { buildBack, BACK_ANCHOR } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy-back.js';
import { buildElder, ELDER_ANCHOR } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy-elder.js';

const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const board = (extra) => {
  const p = { ...DEFAULT, widthIn: 7, heightIn: 9, nx: 60, nz: 78, ...extra };
  delete p.anatomy; delete p.anatomyAmount;
  return p;
};
const SETS = {
  'smooth hills, fill, x': { noiseType: 'simplex', seed: 7, symmetry: 'x', terrainFit: 'fill' },
  'ridged armor, legacy, none': { noiseType: 'sculptural', seed: 1234, symmetry: 'none', terrainFit: 'legacy' },
};
// sha256 (16 hex) of generateHeightmap(board(set)).heights with NO anatomy keys, measured on main 48a16378 (before the setting)
const PIN = { 'smooth hills, fill, x': 'db30c84b985e120f', 'ridged armor, legacy, none': 'e4c629bce872745e' };

/** RMS of the heights minus their (2R+1)^2 box blur: the grain. */
function grainRms(h, nx, nz, R = 3) {
  const tmp = new Float64Array(h.length), lo = new Float64Array(h.length);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    let s = 0, n = 0;
    for (let d = -R; d <= R; d++) { const ii = i + d; if (ii >= 0 && ii < nx) { s += h[j * nx + ii]; n++; } }
    tmp[j * nx + i] = s / n;
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    let s = 0, n = 0;
    for (let d = -R; d <= R; d++) { const jj = j + d; if (jj >= 0 && jj < nz) { s += tmp[jj * nx + i]; n++; } }
    lo[j * nx + i] = s / n;
  }
  let q = 0, c = 0;
  for (let j = R; j < nz - R; j++) for (let i = R; i < nx - R; i++) { const v = h[j * nx + i] - lo[j * nx + i]; q += v * v; c++; }
  return Math.sqrt(q / c);
}

describe('saved boards: absent anatomy = None = the heights before the setting', () => {
  it('each set, the keys absent / None / Gaunt at amount 0, matches the pin measured on main 48a16378', () => {
    const got = {}, none = {}, zero = {};
    for (const [name, s] of Object.entries(SETS)) {
      got[name] = sha(generateHeightmap(board(s)).heights);
      none[name] = sha(generateHeightmap({ ...board(s), anatomy: 'none', anatomyAmount: 0.8 }).heights);
      zero[name] = sha(generateHeightmap({ ...board(s), anatomy: 'gaunt', anatomyAmount: 0 }).heights);
    }
    expect(got).toEqual(PIN);
    expect(none).toEqual(PIN);
    expect(zero).toEqual(PIN);
  });
  it('Gaunt on changes the heights (the pins are not blind)', () => {
    for (const [name, s] of Object.entries(SETS)) {
      expect(sha(generateHeightmap({ ...board(s), anatomy: 'gaunt', anatomyAmount: 0.6 }).heights), name).not.toBe(PIN[name]);
    }
  });
  it("declared: DEFAULT 'none' / 0.6, a string param; MIGRATIONS 'anatomy-none' once, writing nothing", () => {
    expect([DEFAULT.anatomy, DEFAULT.anatomyAmount]).toEqual([ANATOMY_DEFAULT, ANATOMY_AMOUNT_DEFAULT]);
    expect([ANATOMY_DEFAULT, ANATOMY_AMOUNT_DEFAULT]).toEqual(['none', 0.6]);
    const keep = P.anatomy;
    try { updateP('anatomy', 'gaunt'); expect(P.anatomy).toBe('gaunt'); } finally { P.anatomy = keep; }
    expect(MIGRATIONS.filter((m) => m.id === 'anatomy-none')).toHaveLength(1);
    const p = board({});
    runMigrations(p);
    expect('anatomy' in p).toBe(false);
  });
});

describe('the body types and the filter list', () => {
  it('ANATOMY_TYPES: None (no body), Gaunt, then the Back / Old female prototypes; an unknown id reads None', () => {
    expect(ANATOMY_TYPES.map((t) => [t.id, t.label, t.sides !== null])).toEqual([['none', 'None', false], ['gaunt', 'Gaunt', true], ['back', 'Back', true], ['elder', 'Old female', true]]);
    expect(anatomyOf({ anatomy: 'gaunt' }).id).toBe('gaunt');
    expect(anatomyOf({}).id).toBe('none');
    expect(anatomyOf({ anatomy: 'nope' }).id).toBe('none');
  });
  it('the anatomy prototypes are not filters: no Accent / Lean / Muscle / Back / Gaunt entry; Anatomical (chest) stays', () => {
    const ids = NoiseList.map((m) => m.id);
    for (const gone of ['anat-accent', 'anat-lean', 'anat-muscle', 'anat-back', 'anat-gaunt']) expect(ids).not.toContain(gone);
    expect(ids.filter((id) => id.startsWith('anat'))).toEqual([]);
    expect(ids).toContain('chest');
    expect(ids.slice(ids.indexOf('chest'), ids.indexOf('chest') + 3)).toEqual(['chest', 'carved', 'faceted']);
  });
});

describe('Gaunt on: the grain kept, the carve range held with no clamp', () => {
  it('Smooth Hills, 2 seeds: the grain (high-band RMS) of Gaunt 0.6, 1 and 2 is >= 0.9 of the plain board', () => {
    const nx = 280, nz = 360;
    for (const seed of [42, 7]) {
      const base = { ...DEFAULT, noiseType: 'simplex', seed, widthIn: 7, heightIn: 9, nx, nz, symmetry: 'x' };
      const plain = grainRms(generateHeightmap(base).heights, nx, nz);
      for (const anatomyAmount of [0.6, 1, 2]) {
        const on = grainRms(generateHeightmap({ ...base, anatomy: 'gaunt', anatomyAmount }).heights, nx, nz);
        expect(on / plain, `seed ${seed} amount ${anatomyAmount}`).toBeGreaterThanOrEqual(0.9);
      }
    }
  });
  it('legacy fit: the highest point stays inside the carve depth, and it is a point, not a cut-off plateau', () => {
    for (const noiseType of ['simplex', 'sculptural', 'moon']) for (const anatomyAmount of [1, 2])
      for (const [seed, symmetry, w, h] of [[42, 'x', 7, 9], [7, 'none', 12, 9]]) {
        const p = { ...DEFAULT, noiseType, seed, symmetry, widthIn: w, heightIn: h, nx: 90, nz: 116, terrainFit: 'legacy', anatomy: 'gaunt', anatomyAmount };
        const hts = generateHeightmap(p).heights;
        let mx = 0; for (const v of hts) mx = Math.max(mx, v);
        let atTop = 0; for (const v of hts) if (v === mx) atTop++;
        const tag = `${noiseType} amount ${anatomyAmount} seed ${seed} ${symmetry}`;
        expect(mx, tag).toBeLessThanOrEqual(p.carveZ);
        expect(mx, tag).toBeGreaterThan(0.3 * p.carveZ);
        expect(atTop, tag).toBeLessThanOrEqual(2);
      }
  });
});

describe('Amount 0..2 (Fred 2026-12-24: "Can we do 0 to 2x?"): above 1 the body itself grows', () => {
  const legacy = (seed, extra) => generateHeightmap({ ...DEFAULT, noiseType: 'simplex', seed, widthIn: 7, heightIn: 9, nx: 90, nz: 116, symmetry: 'x', terrainFit: 'legacy', ...extra }).heights;
  const rmsDiff = (a, b) => { let q = 0; for (let i = 0; i < a.length; i++) q += (a[i] - b[i]) ** 2; return Math.sqrt(q / a.length); };
  it('the range ends at 2: a value past it reads as 2', () => {
    expect(ANATOMY_AMOUNT_MAX).toBe(2);
    expect(sha(legacy(42, { anatomy: 'gaunt', anatomyAmount: 3 }))).toBe(sha(legacy(42, { anatomy: 'gaunt', anatomyAmount: 2 })));
  });
  it('2 is visibly stronger than 1: the body (heights minus the plain board) is larger, on 2 seeds', () => {
    for (const seed of [42, 7]) {
      const plain = legacy(seed, {});
      const one = rmsDiff(legacy(seed, { anatomy: 'gaunt', anatomyAmount: 1 }), plain);
      const two = rmsDiff(legacy(seed, { anatomy: 'gaunt', anatomyAmount: 2 }), plain);
      expect(two / one, `seed ${seed}`).toBeGreaterThan(1.2);
    }
  });
});

describe('Gaunt ribs curve (Fred 2026-12-24: "why ribs are always straight, can we add slight curvature")', () => {
  // follow a rib's ridge in the built skeleton (board frame) from the column at ax 0.5 out to ax 0.2 and 0.85; its bow =
  // how far it rises above the chord between its ends (in board heights)
  const ridgeBow = (A, i0, j0) => {
    const { W, H, skel } = A, at = (i, j) => skel[j * W + i];
    const peak = (i, j) => { let b = j; for (let d = -4; d <= 4; d++) if (at(i, j + d) > at(i, b)) b = j + d; return b; };
    const pts = [[i0, peak(i0, j0)]];
    for (let i = i0 - 1, j = pts[0][1]; i >= Math.round(0.2 * (W - 1)); i--) pts.unshift([i, j = peak(i, j)]);
    for (let i = i0 + 1, j = pts[pts.length - 1][1]; i <= Math.round(0.85 * (W - 1)); i++) pts.push([i, j = peak(i, j)]);
    const [ia, ja] = pts[0], [ib, jb] = pts[pts.length - 1];
    return Math.max(...pts.map(([i, j]) => ja + ((jb - ja) * (i - ia)) / (ib - ia) - j)) / (H - 1);
  };
  it('each side, 4 seeds: the ribs arch (median bow > 0.025 board heights; the straight ribs bowed ~0.01), a lower rib the most', () => {
    for (const seed of [7, 1234, 42, 5]) {
      const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 9, symmetry: 'none' };
      const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
      const fit = seedFit(p, refs, 7 / 9, { cMultiplier: NoiseMetadata[p.noiseType].cMultiplier, fold: (u, v, o) => foldUV(u, v, p, o) });
      for (const side of [0, 1]) {
        const A = buildAnatomy(p, refs, 7 / 9, side, fit), i0 = Math.round(0.5 * (A.W - 1));
        const rows = []; // the ribs crossing the column at ax 0.5, yb 0.25..0.65
        for (let j = Math.round(0.25 * (A.H - 1)); j < Math.round(0.65 * (A.H - 1)); j++) {
          const v = A.skel[j * A.W + i0];
          if (v > A.skel[(j - 1) * A.W + i0] && v >= A.skel[(j + 1) * A.W + i0]) rows.push(j);
        }
        const bows = rows.map((j) => ridgeBow(A, i0, j)), tag = `seed ${seed} side ${side}`;
        expect(rows.length, tag).toBeGreaterThanOrEqual(4);
        const sorted = [...bows].sort((a, b) => a - b);
        expect(sorted[Math.floor(sorted.length / 2)], tag).toBeGreaterThan(0.025);
        // the lower ribs bend more: the most bowed rib is in the lower half (the lowest ridge can be the costal arch's edge)
        const half = Math.floor(bows.length / 2);
        expect(Math.max(...bows.slice(-half)), tag).toBeGreaterThan(Math.max(...bows.slice(0, half)));
      }
    }
  });
});

describe('Back and Old female (PROTOTYPES, Fred 2026-12-25): built from Gaunt\'s blocks, same rules', () => {
  const built = (build, anchor, seed, side = 0, symmetry = 'none') => {
    const p = { ...DEFAULT, seed, widthIn: 7, heightIn: 10, noiseType: 'chest', symmetry };
    const refs = { noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df) };
    const ctx = { cMultiplier: NoiseMetadata.chest.cMultiplier, fold: (u, v, o) => foldUV(u, v, p, o) };
    return build(p, refs, 0.7, side, seedFit(p, refs, 0.7, ctx, anchor));
  };
  it('Smooth Hills, 2 seeds: the grain of each at Amount 1 and 2 is >= 0.9 of the plain board', () => {
    const nx = 200, nz = 280;
    for (const seed of [42, 7]) {
      const base = { ...DEFAULT, noiseType: 'simplex', seed, widthIn: 7, heightIn: 10, nx, nz, symmetry: 'x' };
      const plain = grainRms(generateHeightmap(base).heights, nx, nz);
      for (const anatomy of ['back', 'elder']) for (const anatomyAmount of [1, 2]) {
        const on = grainRms(generateHeightmap({ ...base, anatomy, anatomyAmount }).heights, nx, nz);
        expect(on / plain, `${anatomy} seed ${seed} amount ${anatomyAmount}`).toBeGreaterThanOrEqual(0.9);
      }
    }
  });
  it('legacy fit: the highest point stays inside the carve depth and is a point, not a plateau', () => {
    for (const anatomy of ['back', 'elder']) for (const [seed, symmetry] of [[42, 'x'], [7, 'none']]) {
      const p = { ...DEFAULT, noiseType: 'chest', seed, symmetry, widthIn: 7, heightIn: 10, nx: 90, nz: 128, terrainFit: 'legacy', anatomy, anatomyAmount: 2, filterTweaks: { chest: { absStrength: 0.3 } } };
      const hts = generateHeightmap(p).heights;
      let mx = 0; for (const v of hts) mx = Math.max(mx, v);
      let atTop = 0; for (const v of hts) if (v === mx) atTop++;
      expect(mx, `${anatomy} ${seed}`).toBeLessThanOrEqual(p.carveZ);
      expect(atTop, `${anatomy} ${seed}`).toBeLessThanOrEqual(2);
    }
  });
  it('the three bodies differ: each style moves the same board away from the others', () => {
    const h = (anatomy) => generateHeightmap({ ...DEFAULT, noiseType: 'chest', seed: 1234, widthIn: 7, heightIn: 10, nx: 70, nz: 100, anatomy, anatomyAmount: 1 }).heights;
    const g = h('gaunt'), b = h('back'), e = h('elder');
    const rms = (x, y) => { let q = 0; for (let i = 0; i < x.length; i++) q += (x[i] - y[i]) ** 2; return Math.sqrt(q / x.length); };
    for (const [x, y, tag] of [[g, b, 'gaunt/back'], [g, e, 'gaunt/elder'], [b, e, 'back/elder']]) expect(rms(x, y), tag).toBeGreaterThan(0.02);
  });
  it('Back: the spine is a chain of vertebrae (>= 12 bumps down the axis), on 3 seeds', () => {
    for (const seed of [7, 1234, 90038]) {
      const A = built(buildBack, BACK_ANCHOR, seed);
      let bumps = 0;
      for (let j = 2; j < A.H - 2; j++) {
        const at = (jj) => A.skel[jj * A.W];
        if (at(j) > at(j - 1) && at(j) >= at(j + 1) && at(j) > at(j - 2) && at(j) >= at(j + 2)) bumps++;
      }
      expect(bumps, `seed ${seed}`).toBeGreaterThanOrEqual(12);
    }
  });
  it('Old female: each breast is a soft rise below the chest (its middle above the ring around it), on 3 seeds', () => {
    for (const seed of [7, 1234, 90038]) {
      const A = built(buildElder, ELDER_ANCHOR, seed);
      // the skeleton's highest point in the breast zone (ax 0.3..0.75, yb 0.35..0.65) stands over that zone's edge
      let best = -Infinity, bi = 0, bj = 0;
      for (let j = Math.round(0.35 * (A.H - 1)); j <= Math.round(0.65 * (A.H - 1)); j++)
        for (let i = Math.round(0.3 * (A.W - 1)); i <= Math.round(0.75 * (A.W - 1)); i++) if (A.skel[j * A.W + i] > best) { best = A.skel[j * A.W + i]; bi = i; bj = j; }
      const ring = [];
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * 2 * Math.PI, i = Math.round(bi + Math.cos(a) * 0.3 * (A.W - 1)), j = Math.round(bj + Math.sin(a) * 0.1 * (A.H - 1));
        if (i >= 0 && i < A.W && j >= 0 && j < A.H) ring.push(A.skel[j * A.W + i]);
      }
      const mean = ring.reduce((x, y) => x + y, 0) / ring.length;
      expect(best - mean, `seed ${seed}`).toBeGreaterThan(0.04);
      expect(bj / (A.H - 1), `seed ${seed}: it sits low`).toBeGreaterThan(0.38);
    }
  });
  it('Old female: the breast size is a per-seed draw (Fred: "Vary size still"): 5 seeds draw >= 3 sizes inside 0.8..1.2, spread > 0.15', () => {
    const seeds = [7, 42, 1234, 90038, 31337], got = seeds.map((seed) => built(buildElder, ELDER_ANCHOR, seed, 0, 'x'));
    const sizes = got.map((A) => A.breast.size);
    for (const z of sizes) { expect(z).toBeGreaterThanOrEqual(0.8); expect(z).toBeLessThanOrEqual(1.2); }
    expect(new Set(sizes.map((z) => z.toFixed(2))).size).toBeGreaterThanOrEqual(3);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeGreaterThan(0.15);
  });
  it('a board not mirrored builds two sides, and they meet on the axis without a step (both bodies, skin layer)', () => {
    for (const [build, anchor] of [[buildBack, BACK_ANCHOR], [buildElder, ELDER_ANCHOR]]) for (const seed of [7, 1234, 90038]) {
      const R = built(build, anchor, seed, 0), L = built(build, anchor, seed, 1);
      let step = 0; for (let j = 0; j < R.H; j++) step = Math.max(step, Math.abs(R.skin[j * R.W] - L.skin[j * L.W]));
      expect(step, `seed ${seed}`).toBeLessThan(0.002);
    }
  });
});
