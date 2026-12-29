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
import { NoiseList } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { ANATOMY_TYPES } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';
import { PLANT_TYPES } from '../bspline-frame-builder/b-spline-gen/html/core/noise/leaf-veins.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import * as cli from '../tools/filter-lab/cli.mjs';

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

  it('a tweak reaches the filter (tubeAmount 0 vs 1 differ) and the registry is restored after each run', () => {
    const before = NoiseModes.mycelium;
    const a = lab.evaluate({ ...STATE, tweaks: { tubeAmount: 0 } });
    const b = lab.evaluate({ ...STATE, tweaks: { tubeAmount: 1 } });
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
    const st = { ...STATE, view: 'hills', symmetry: 'radial', scale: 5, tweaks: { hubSize: 1.3 } };
    const view = { exag: 3, cell: 200, vary: { key: 'tubeAmount', values: [0, 0.5] }, seeds: [1, 2], ref: 'photo.jpg', vary2: null };
    const back = lab.stateFromQuery(lab.queryFromState(st, view));
    expect(back.state).toEqual(st);
    expect(back.view).toEqual(view);
  });
});

// ── relief layers (Anatomy, Plant), --all-modes / --all-frames, --score (filter-lab-2) ──────────────────────────────
/** FNV-1a over the heights' bytes. */
const fnv = (f32) => { const b = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength); let h = 0x811c9dc5; for (const x of b) { h ^= x; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
/** grid.mjs's own path: the CLI flags -> the lab URL -> the page's state + grid (lab-core), no browser. */
const fromCli = (...args) => {
  const { opt, error } = cli.parseArgs([...args, '--out', 'x.png']);
  if (error) throw new Error(error);
  const built = cli.buildQuery(opt);
  if (built.error) throw new Error(built.error);
  return { ...lab.stateFromQuery(built.query), notes: built.notes };
};
const SMALL = ['--res', '6', '--set', 'seed=7']; // the pinned board: seed 7, 4x6 at 6 samples/in
const heightsHash = (state) => fnv(lab.evaluate(state).heights);

describe('Filter Lab relief layers (Anatomy, Plant) from the CLI', () => {
  // the lab's heights on main f181c130 (before the layers existed), mycelium / simplex, seed 7, 4x6 at 6 samples/in
  // (the two mycelium values: re-pinned 2026-12-28, filters-rework -- Mycelial Web was replaced in place by its approved
  // rework, owner override 2026-12-26; the simplex values are main f181c130's)
  const MAIN = { 'mycelium texture': 'd43ab49f', 'mycelium hills': '6892f880', 'simplex texture': 'be0ee660', 'simplex hills': '5ccc0902' };
  for (const [k, want] of Object.entries(MAIN)) {
    const [mode, view] = k.split(' ');
    it(`--anatomy none --plant none = main's lab output (${k})`, () => {
      const { state } = fromCli('--mode', mode, '--view', view, '--anatomy', 'none', '--plant', 'none', ...SMALL);
      expect(state.anatomy).toBe('none');
      expect(state.plant).toBe('none');
      expect(heightsHash(state)).toBe(want);
    });
  }
  it('--plant and --anatomy change the heights (every declared id vs none)', () => {
    const none = heightsHash(fromCli('--mode', 'mycelium', ...SMALL).state);
    expect(none).toBe(MAIN['mycelium texture']);
    const seen = new Set([none]);
    for (const t of PLANT_TYPES.filter((x) => x.id !== 'none')) {
      const { state } = fromCli('--mode', 'mycelium', '--plant', t.id, ...SMALL);
      const h = heightsHash(state);
      expect(h, t.id).not.toBe(none);
      seen.add(h);
    }
    for (const t of ANATOMY_TYPES.filter((x) => x.id !== 'none')) {
      const h = heightsHash(fromCli('--mode', 'mycelium', '--anatomy', t.id, ...SMALL).state);
      expect(h, t.id).not.toBe(none);
      seen.add(h);
    }
    expect(seen.size).toBe(PLANT_TYPES.length + ANATOMY_TYPES.length - 1); // every layer its own heights
    // stacked: filter -> anatomy -> plant differs from either alone
    const both = heightsHash(fromCli('--mode', 'mycelium', '--anatomy', 'gaunt', '--plant', 'leaf-maple', ...SMALL).state);
    expect(seen.has(both)).toBe(false);
  });
  it('the layers are the app\'s: a plant through the lab = generateHeightmap on the board with P.plant', () => {
    const r = lab.evaluate(fromCli('--mode', 'mycelium', '--plant', 'leaf-oak', '--set', 'plantAmount=1.2', ...SMALL).state);
    const P = { ...DEFAULT, widthIn: 4, heightIn: 6, seed: SEED, noiseType: 'mycelium', symmetry: 'none', filterTweaks: {}, shapeFlat: true, surfaceHeightIn: 0, plant: 'leaf-oak', plantAmount: 1.2 };
    const want = generateHeightmap({ ...P, nx: r.nx, nz: r.nz, edgeMargin: 0, terrainFloorIn: DEFAULT.thickness }, { mask: null }).heights;
    expect(maxAbsDiff(r.heights, want)).toBe(0);
  });
  it('--vary sweeps plantAmount / plantFollowHillsAmount / plant / anatomy: one distinct tile per value', () => {
    for (const [vary, n] of [['plantAmount=0,0.6,1.5', 3], ['plantFollowHillsAmount=0,1', 2], ['plant=leaf-oak,leaf-fig', 2], ['anatomy=*', ANATOMY_TYPES.length]]) {
      const { state, view } = fromCli('--mode', 'simplex', '--view', 'hills', '--plant', 'leaf-beech', '--set', 'plantFollowHills=1', '--vary', vary, ...SMALL);
      const g = lab.gridCells(state, view);
      expect(g.cells.length, vary).toBe(n);
      const hashes = new Set(g.cells.map((c) => heightsHash(c.state)));
      expect(hashes.size, vary).toBe(n);
    }
  });
  it('--frame + Follow Frame: the frame outline reaches the heights (a template differs from no frame)', () => {
    const noFrame = heightsHash(fromCli('--mode', 'mycelium', '--plant', 'leaf-maple', '--set', 'plantFollowFrame=1', ...SMALL).state);
    const st = fromCli('--mode', 'mycelium', '--plant', 'leaf-maple', '--frame', 'template_21', '--set', 'plantFollowFrame=1', ...SMALL).state;
    expect(lab.evaluate(st).params.leafOutline.length).toBeGreaterThan(4);
    expect(heightsHash(st)).not.toBe(noFrame);
  });
});

describe('Filter Lab --all-modes / --all-frames', () => {
  it('--all-modes: one tile per declared filter (every NoiseList entry, in order), each labelled with its name', () => {
    const { state, view } = fromCli('--plant', 'leaf-maple', '--all-modes');
    const g = lab.gridCells(state, view);
    expect(g.cells.map((c) => c.state.mode)).toEqual(NoiseList.map((m) => m.id));
    expect(g.cells.map((c) => c.label)).toEqual(NoiseList.map((m) => m.label));
    expect(g.cells.every((c) => c.state.plant === 'leaf-maple')).toBe(true);
    expect([g.nCols, g.nRows]).toEqual([cli.ALL_WRAP, Math.ceil(NoiseList.length / cli.ALL_WRAP)]);
    expect(cli.cellCount(cli.buildQuery(cli.parseArgs(['--all-modes', '--out', 'x.png']).opt).query)).toBe(NoiseList.length);
  });
  it('--all-frames: one tile per frame template (data/frame-defs.js), Follow Frame on, each a real outline', () => {
    const { state, view } = fromCli('--plant', 'leaf-maple', '--all-frames');
    const g = lab.gridCells(state, view);
    expect(g.cells.map((c) => c.state.frame).sort()).toEqual(FRAME_DEFS.templates.map((t) => t.id).sort());
    for (const c of g.cells) {
      expect(c.state.layer.plantFollowFrame, c.label).toBe(true);
      expect(c.label).toMatch(/^T\d+ /);
    }
    const one = lab.buildParams({ ...g.cells[0].state, res: 4 });
    expect(Array.isArray(one.leafOutline)).toBe(true);
    // without a plant there is no outline to follow: said, not silently empty
    expect(fromCli('--all-frames').notes.join(' ')).toMatch(/no --plant/);
  });
  it('the CLI refuses a third grid axis', () => {
    const { opt } = cli.parseArgs(['--all-modes', '--all-frames', '--vary', 'seed=1,2', '--out', 'x.png']);
    expect(cli.buildQuery(opt).error).toMatch(/at most two/);
  });
});

describe('Filter Lab --score (the local DINOv2 scorer)', () => {
  // captured from C:\Users\danse\.bspline-tools\dino_score.py on 2026-12-26 (stdout, CRLF line ends, as printed)
  const REAL = '1.0000  .evidence/filter-lab-2/ref-terraced-basalt-tile.png\r\n0.7394  .evidence/filter-lab-2/smoke-plant-amount.png\r\n';
  it('parses the scorer\'s real output and ranks the tiles best first', () => {
    const parsed = cli.parseScoreOutput(REAL);
    expect(parsed).toEqual([
      { score: 1, file: '.evidence/filter-lab-2/ref-terraced-basalt-tile.png' },
      { score: 0.7394, file: '.evidence/filter-lab-2/smoke-plant-amount.png' },
    ]);
    const { rows, unscored } = cli.rankScores([
      { label: 'Smoke', file: '.evidence/filter-lab-2/smoke-plant-amount.png' },
      { label: 'Basalt', file: '.evidence\\filter-lab-2\\ref-terraced-basalt-tile.png' },
      { label: 'Missing', file: 'nope.png' },
    ], parsed);
    expect(rows.map((r) => [r.rank, r.label, r.score])).toEqual([[1, 'Basalt', 1], [2, 'Smoke', 0.7394]]);
    expect(unscored).toEqual(['Missing']);
    expect(cli.formatScoreTable(rows).split('\n')[1]).toMatch(/^\s+1\s+1\.0000\s+Basalt$/);
    expect(cli.scoreJsonPath('D:/x/maple-all-modes.png')).toBe('D:/x/maple-all-modes.scores.json');
  });
  it('the scorer path comes from FILTER_LAB_SCORER / FILTER_LAB_SCORER_PYTHON; a missing one is reported, not run', () => {
    const sc = cli.scorerCommand({ FILTER_LAB_SCORER: 'Z:/no/such/dino_score.py', FILTER_LAB_SCORER_PYTHON: 'Z:/no/python.exe' });
    expect(sc.script).toBe('Z:/no/such/dino_score.py');
    expect(sc.missing).toEqual(['Z:/no/such/dino_score.py', 'Z:/no/python.exe']);
  });
});

describe('Filter Lab: Detail Coverage / Empty Zone Detail and Honeycomb Rock (an app filter since 2026-12-28)', () => {
  const HC = { ...lab.DEFAULT_STATE, mode: 'honeycombRock', seed: 42, size: [4, 6], res: 20, tweaks: { poreGrain: 0, beddingLines: 0 } };
  const pitShare = (r) => { let n = 0; for (const v of r.raw) if (v < 0.4) n++; return n / r.raw.length; };
  it('coverage / emptyDetail are the board\'s detailDensity / detailStrength (lab keys, the URL and the CLI --set)', () => {
    const P = lab.buildParams({ ...HC, coverage: 0.6, emptyDetail: 1 });
    expect(P.detailDensity).toBe(0.6);
    expect(P.detailStrength).toBe(1);
    expect(lab.buildParams(HC).detailDensity).toBe(DEFAULT.detailDensity);
    expect(lab.stateFromQuery('mode=honeycombRock&coverage=0.6&emptyDetail=1').state.coverage).toBe(0.6);
    expect(lab.withAxis(HC, 'coverage', 0.4).coverage).toBe(0.4);
  });
  it('Honeycomb Rock: Detail Coverage below 1 leaves smooth rock (the surface, 0.5); at 1 the pits fill the board', () => {
    const full = lab.evaluate({ ...HC, coverage: 1 }), part = lab.evaluate({ ...HC, coverage: 0.5, emptyDetail: 1 });
    expect(pitShare(full)).toBeGreaterThan(0.15);
    expect(pitShare(part)).toBeLessThan(pitShare(full) * 0.6);
    expect(pitShare(part)).toBeGreaterThan(0.01);
    // full screen: pits in every quarter of the board (a value well under the surface)
    const { nx, nz, raw } = full;
    for (const [i0, j0] of [[0, 0], [nx >> 1, 0], [0, nz >> 1], [nx >> 1, nz >> 1]]) {
      let deep = 0;
      for (let j = j0; j < j0 + (nz >> 1); j++) for (let i = i0; i < i0 + (nx >> 1); i++) if (raw[j * nx + i] < 0.3) deep++;
      expect(deep).toBeGreaterThan(20);
    }
  });
  it('Honeycomb Rock on Mirror X: the pits are NOT mirrored (no pit is cut by the line) and the height is continuous across it', () => {
    const r = lab.evaluate({ ...HC, coverage: 1, symmetry: 'x', res: 40 });
    const { nx, nz, raw } = r, mid = (nx - 1) / 2;
    expect(Number.isInteger(mid)).toBe(true);
    let differ = 0, n = 0, step = 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < mid; i++) { n++; if (Math.abs(raw[j * nx + i] - raw[j * nx + (nx - 1 - i)]) > 0.05) differ++; }
      step = Math.max(step, Math.abs(raw[j * nx + mid + 1] - raw[j * nx + mid - 1]));
    }
    expect(differ / n).toBeGreaterThan(0.2);   // a mirrored field would give 0
    let worst = 0; // the largest step between any two samples 2 apart, anywhere on the board
    for (let j = 0; j < nz; j++) for (let i = 1; i < nx - 1; i++) worst = Math.max(worst, Math.abs(raw[j * nx + i + 1] - raw[j * nx + i - 1]));
    expect(step).toBeLessThanOrEqual(worst);   // the line is no steeper than a pit wall elsewhere
    expect(step).toBeLessThan(0.45);
  });
  it('a mode\'s own shared-slider values (its `shared`) apply when the mode is picked; a value set by hand stays', () => {
    const picked = lab.stateFromQuery('mode=honeycombRock').state;
    expect([picked.strength, picked.coverage, picked.emptyDetail]).toEqual([2, 0.6, 1]);
    expect(lab.buildParams(picked).textureStrength).toBe(2);
    expect(lab.buildParams(picked).detailDensity).toBe(0.6);
    // a value in the URL wins, also when it is the lab's default (Detail Coverage 1)
    expect(lab.stateFromQuery('mode=honeycombRock&coverage=1').state.coverage).toBe(1);
    expect(lab.stateFromQuery('mode=honeycombRock&shared=0').state.strength).toBe(lab.DEFAULT_STATE.strength);
    // the URL of a state: the mode's own values are not written, a moved one is, and it reads back the same
    expect(lab.queryFromState(picked)).not.toMatch(/strength|coverage/);
    const moved = { ...picked, coverage: 1 };
    expect(lab.queryFromState(moved)).toMatch(/coverage=1/);
    expect(lab.stateFromQuery(lab.queryFromState(moved)).state.coverage).toBe(1);
    // picking another mode (the picker, a `mode` axis): the untouched shared sliders follow the mode, a moved one stays
    const back = lab.withAxis(moved, 'mode', 'stone');
    expect(back.strength).toBe(lab.DEFAULT_STATE.strength);
    expect(lab.withAxis({ ...picked, strength: 3 }, 'mode', 'stone').strength).toBe(3);
    expect(lab.withMode({ ...lab.DEFAULT_STATE, tweaks: {} }, 'honeycombRock').strength).toBe(2);
  });
  it('Honeycomb Rock: the cells are packed (thin shared walls), and Big Hollows adds alcoves with a proud rim', () => {
    const base = { ...HC, coverage: 1, res: 40, tweaks: { poreGrain: 0, beddingLines: 0, nestedPits: 0, bigHollows: 0 } };
    const flat = lab.evaluate(base);
    // the wall share: samples within 15 % of a cell's depth of the surface (round 2: 0.63 of a 4x6 board)
    let wall = 0; for (const v of flat.raw) if (v >= 0.5 - 0.15 * 0.32 * 0.9) wall++;
    expect(wall / flat.raw.length).toBeLessThan(0.5);
    expect(Math.max(...flat.raw)).toBeLessThanOrEqual(0.5 + 1e-9); // no hollow: nothing stands above the surface
    const big = lab.evaluate({ ...base, tweaks: { ...base.tweaks, bigHollows: 1 } });
    expect(Math.max(...big.raw)).toBeGreaterThan(0.52);            // the rim wall is taller than the cells' walls
    expect(Math.min(...big.raw)).toBeLessThan(Math.min(...flat.raw) - 0.03); // a hollow's depth adds to its cells'
    expect(Math.min(...big.raw)).toBeGreaterThan(0);
  });
});
