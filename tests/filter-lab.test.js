/**
 * Filter Lab (tools/filter-lab, a dev tool): Fred approves texture filters in the lab, so the lab must show EXACTLY what the
 * app builds. Pinned here: (1) every proto in protos/index.js has the core/noise mode shape; (2) the lab's evaluation of an
 * app mode equals the app's own output -- the raw filter values equal core/noise's fn evaluated directly on the app's
 * PerlinNoise refs, and the heights equal generateHeightmap on the app's board params (texture and hills views); (3) a
 * proto goes through the same path and leaves the noise registry as it found it.
 */
import { describe, it, expect } from 'vitest';
import * as lab from '../tools/filter-lab/lab-core.js';
import { PROTOS } from '../tools/filter-lab/protos/index.js';
import { generateHeightmap, foldUV } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { PerlinNoise } from '../bspline-frame-builder/b-spline-gen/html/core/noise.js';
import { NoiseModes, NoiseMetadata } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import * as mycelium from '../bspline-frame-builder/b-spline-gen/html/core/noise/mycelium.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const maxAbsDiff = (a, b) => { let m = 0; for (let k = 0; k < a.length; k++) m = Math.max(m, Math.abs(a[k] - b[k])); return m; };
const SEED = 7;
const STATE = { ...lab.DEFAULT_STATE, mode: 'mycelium', seed: SEED, size: [4, 6], res: 6, tweaks: {} };

describe('Filter Lab protos', () => {
  it('protos/index.js lists at least the example, each with the core/noise mode shape', () => {
    expect(PROTOS.length).toBeGreaterThan(0);
    expect(PROTOS.map((p) => p.id)).toContain('exampleRidges');
    for (const p of PROTOS) expect(lab.protoShapeProblems(p), p.id).toEqual([]);
    // the shape check is real: a broken module is reported
    expect(lab.protoShapeProblems({ id: 'x', label: 'X', cMultiplier: 0, tweaks: [], fn: () => 0 }).length).toBe(2);
  });
  it('the lab lists every app mode, then every proto', () => {
    const keys = lab.labModes().map((m) => m.key);
    for (const id of Object.keys(NoiseModes)) expect(keys).toContain(id);
    for (const p of PROTOS) expect(keys).toContain(`proto:${p.id}`);
  });
});

describe('Filter Lab evaluates what the app builds', () => {
  it('mycelium raw values = core/noise/mycelium.js fn on the app PerlinNoise refs (default tweaks, seed 7)', () => {
    const r = lab.evaluate(STATE);
    const { nx, nz } = r;
    expect(nx * nz).toBeGreaterThan(400);
    // the app's refs (core/terrain.js makeTerrainSampler) and its fold, evaluated independently of the lab
    const refs = { noiseFine: new PerlinNoise(SEED), noiseWarp: new PerlinNoise(SEED ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(SEED ^ 0x5f3759df), rawU: 0, rawV: 0 };
    const params = { ...DEFAULT, widthIn: 4, heightIn: 6, seed: SEED, symmetry: 'none', tweaks: {} };
    const want = new Float64Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const f = foldUV(i / (nx - 1), j / (nz - 1), params);
      refs.rawU = i / (nx - 1); refs.rawV = j / (nz - 1);
      want[j * nx + i] = mycelium.fn(f.su, f.sv, 4 / 6, params, refs);
    }
    expect(maxAbsDiff(r.raw, want)).toBeLessThan(1e-12);
    const st = lab.rangeStats(r.raw);
    expect(st.max).toBeGreaterThan(st.min);
  });

  for (const view of ['texture', 'hills']) {
    it(`mycelium ${view} heights = generateHeightmap on the app board params`, () => {
      const r = lab.evaluate({ ...STATE, view, symmetry: 'x' });
      const P = { ...DEFAULT, widthIn: 4, heightIn: 6, seed: SEED, noiseType: 'mycelium', symmetry: 'x', filterTweaks: {} };
      if (view === 'texture') { P.shapeFlat = true; P.surfaceHeightIn = 0; }
      // core/engine/rebuild.js terrainParams: edgeMargin 0 (edgeMarginIn 0), terrainFloorIn = fillFloorIn(P) (a new board:
      // fill + Thicken down, carveZ 1.5 > thickness 0.125 -> the thickness)
      const want = generateHeightmap({ ...P, nx: r.nx, nz: r.nz, edgeMargin: 0, terrainFloorIn: DEFAULT.thickness }, { mask: null }).heights;
      expect(maxAbsDiff(r.heights, want)).toBe(0);
      if (view === 'texture') expect(Math.max(...r.heights)).toBeGreaterThan(0);
    });
  }

  it('a tweak reaches the filter (tendrilStrength 0 vs 1 differ) and the registry is restored after each run', () => {
    const before = NoiseModes.mycelium;
    const a = lab.evaluate({ ...STATE, tweaks: { tendrilStrength: 0 } });
    const b = lab.evaluate({ ...STATE, tweaks: { tendrilStrength: 1 } });
    expect(maxAbsDiff(a.raw, b.raw)).toBeGreaterThan(1e-3);
    expect(NoiseModes.mycelium).toBe(before);
  });

  it('a proto runs through the same path and leaves no registry entry behind', () => {
    const r = lab.evaluate({ ...STATE, mode: 'proto:exampleRidges', symmetry: 'x', seed: 3 });
    expect(r.info.source).toBe('proto');
    expect(r.raw.some((v) => v !== r.raw[0])).toBe(true);
    // symmetry x: column i mirrors column nx-1-i
    const { nx, nz, raw } = r;
    for (let j = 0; j < nz; j += 5) for (let i = 0; i < nx; i += 3) expect(raw[j * nx + i]).toBeCloseTo(raw[j * nx + (nx - 1 - i)], 12);
    expect('exampleRidges' in NoiseModes).toBe(false);
    expect('exampleRidges' in NoiseMetadata).toBe(false);
  });

  it('URL state round-trips', () => {
    const st = { ...STATE, view: 'hills', symmetry: 'radial', scale: 5, tweaks: { nodeStrength: 0.3 } };
    const view = { exag: 3, cell: 200, vary: { key: 'tendrilStrength', values: [0, 0.5] }, seeds: [1, 2], ref: 'photo.jpg', vary2: null };
    const back = lab.stateFromQuery(lab.queryFromState(st, view));
    expect(back.state).toEqual(st);
    expect(back.view).toEqual(view);
  });
});
