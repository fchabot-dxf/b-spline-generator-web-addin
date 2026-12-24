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
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { NoiseList } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { ANATOMY_TYPES, ANATOMY_DEFAULT, ANATOMY_AMOUNT_DEFAULT, ANATOMY_AMOUNT_MAX, anatomyOf } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';
import { DEFAULT, P, updateP } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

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
  it('ANATOMY_TYPES: None (no body) then Gaunt; an unknown id reads None', () => {
    expect(ANATOMY_TYPES.map((t) => [t.id, t.label, t.sides !== null])).toEqual([['none', 'None', false], ['gaunt', 'Gaunt', true]]);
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
