/**
 * The Anatomy and Plant textures' "Over features below" (Fred 2026-12-27: "Anatomical and plant also cover the features, can it
 * be a choice"; core/noise/texture-over.js). MEASURED before the choice (this file's first test): both textures are part of
 * the terrain, every feature is stamped on it, so where a feature is the height = the textured terrain + the feature's relief
 * -- the texture runs over the features too. That stays 'cover' for every SAVED board (absent = it, bit for bit); a NEW board
 * starts on 'around' (Fred 2026-12-27; core/state.js NEW_BOARD_ONLY_KEYS + MIGRATIONS 'texture-over-cover'). 'around' = the
 * features stand clean: under each feature's footprint the terrain is the one without that texture (same terrain fit), the
 * texture shows around them. Real rebuild on the real P, editor-roster stand-ins with real mask arrays (as
 * tests/cover-all-types.test.js).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { P, DEFAULT, lastResult, loadLastSession, NEW_BOARD_ONLY_KEYS } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { rebuild, _forgetHeights, terrainParams } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid, generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';

const W = 5, H = 6, SP = 0.1;
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const grid = () => resolveGrid(W, H, SP);
const xyOf = (k) => { const { nx, nz } = grid(); return [-W / 2 + (k % nx) * W / (nx - 1), -H / 2 + Math.floor(k / nx) * H / (nz - 1)]; };
const field = (f) => { const { nx, nz } = grid(); return Float32Array.from({ length: nx * nz }, (_, k) => f(...xyOf(k))); };
const cellOf = (x, y) => { const { nx, nz } = grid(); return Math.round((y + H / 2) / (H / (nz - 1))) * nx + Math.round((x + W / 2) / (W / (nx - 1))); };

/** A flat-profile Vector plateau, 0.25 in, over |x|, |y| <= 1.5 (no suppression / fillet: its relief is exactly 0.25). */
const plateau = () => ({ id: 'V1', name: 'V1', visible: true, carve: true, depth: 0.25, profile: 'flat', angle: 90, blur: 0, smoothing: 0,
  suppression: 0, edgeFilletRadius: 0, filletPower: 2.2, _mask: field((x, y) => (Math.abs(x) <= 1.5 && Math.abs(y) <= 1.5 ? 1 : 0)) });
/** Organic bricks 1.4 x 1 in at x 1.6..2.2, y -2.6..-1.6 (off the plateau), 0.15 in proud, no joint. */
const bricks = () => {
  const body = field((x, y) => (x >= 1.6 && x <= 2.2 && y >= -2.6 && y <= -1.6 ? 1 : 0));
  return { id: 'W', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.25, suppression: 0, smoothing: 0, filletPower: 2.2,
    _brickMask: { body, fillet: null, isStamped: Uint8Array.from(body, (v) => (v > 0 ? 1 : 0)) }, _brickDepth: 0.15 };
};
const ON_PLATEAU = [[0, 0], [1.2, -0.7], [-0.9, 1.1], [0.4, 1.4]];
const ON_BRICKS = [[1.9, -2.1], [1.7, -1.8]];
const FAR = [[-2.2, -2.7], [2.3, 2.8], [-2.3, 2.6]]; // off every feature
const ANATOMY = { anatomy: 'gaunt' }, PLANT = { plant: 'leaf-maple' };

const KEYS = ['widthIn', 'heightIn', 'spacing', 'thickenEnabled', 'jobTimeline', 'stlLayers', 'heightLayers', 'layerOrder', 'clipToStockTop', 'seed',
  'terrainFit', 'anatomy', 'plant', 'anatomyOver', 'plantOver'];
const saved = {};
beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _forgetHeights();
});
/** The board's heights with `layers` and the P fields `over` (anatomyOver / plantOver absent unless given: a saved board). */
async function build(layers, over = {}, fit = 'legacy') {
  Object.assign(P, { widthIn: W, heightIn: H, spacing: SP, thickenEnabled: true, jobTimeline: null, stlLayers: [], heightLayers: [], layerOrder: null,
    clipToStockTop: false, seed: 777, terrainFit: fit, anatomy: 'none', plant: 'none' });
  delete P.anatomyOver; delete P.plantOver;
  Object.assign(P, over);
  window.svgEditor = { _layers: layers };
  _forgetHeights();
  await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
  return Float32Array.from(lastResult.heights);
}
const features = () => [plateau(), bricks()];

describe('today (Cover): the texture is part of the terrain the features sit on', () => {
  it('where a feature is, the height = the textured terrain + the feature\'s relief: the texture runs over it (Anatomy, Plant)', async () => {
    for (const tex of [ANATOMY, PLANT]) {
      const plain = await build([]), textured = await build([], tex), feat = await build(features(), tex);
      const k = cellOf(0, 0);
      expect(Math.abs(textured[k] - plain[k]), JSON.stringify(tex)).toBeGreaterThan(1e-3); // the texture moves this point
      for (const [x, y] of ON_PLATEAU) expect(feat[cellOf(x, y)] - textured[cellOf(x, y)]).toBeCloseTo(0.25, 5);
      for (const [x, y] of ON_BRICKS) expect(feat[cellOf(x, y)] - textured[cellOf(x, y)]).toBeCloseTo(0.15, 5);
    }
  }, 120000);
  it('a SAVED board (Anatomy + Plant, a Vector, bricks; no Over field) builds as before the choice; Cover written = the same bytes', async () => {
    for (const fit of ['legacy', 'fill']) {
      const absent = await build(features(), { ...ANATOMY, ...PLANT }, fit);
      expect(sha(absent), fit).toBe(SAVED_HASH[fit]);
      expect(sha(await build(features(), { ...ANATOMY, ...PLANT, anatomyOver: 'cover', plantOver: 'cover' }, fit)), fit).toBe(SAVED_HASH[fit]);
    }
  }, 120000);
});

describe('Around: the features stand clean, the texture shows around them', () => {
  it('Anatomy on Around: on a feature = the terrain without the body + its relief; off every feature = the textured terrain', async () => {
    const bare = await build([]), textured = await build([], ANATOMY);
    const around = await build(features(), { ...ANATOMY, anatomyOver: 'around' });
    for (const [x, y] of ON_PLATEAU) expect(around[cellOf(x, y)] - bare[cellOf(x, y)]).toBeCloseTo(0.25, 5);
    for (const [x, y] of ON_BRICKS) expect(around[cellOf(x, y)] - bare[cellOf(x, y)]).toBeCloseTo(0.15, 5);
    for (const [x, y] of FAR) expect(around[cellOf(x, y)]).toBe(textured[cellOf(x, y)]);
  }, 120000);
  it('Plant on Around, Anatomy on Cover: on a feature the leaf goes, the body stays', async () => {
    const bodyOnly = await build([], ANATOMY), both = await build([], { ...ANATOMY, ...PLANT });
    const around = await build(features(), { ...ANATOMY, ...PLANT, plantOver: 'around' });
    for (const [x, y] of ON_PLATEAU) expect(around[cellOf(x, y)] - bodyOnly[cellOf(x, y)]).toBeCloseTo(0.25, 5);
    for (const [x, y] of ON_BRICKS) expect(around[cellOf(x, y)] - bodyOnly[cellOf(x, y)]).toBeCloseTo(0.15, 5);
    for (const [x, y] of FAR) expect(around[cellOf(x, y)]).toBe(both[cellOf(x, y)]);
  }, 120000);
  it('a filled board: the terrain under the features keeps the textured terrain\'s fit (only the texture\'s relief goes)', async () => {
    const cover = await build(features(), { ...PLANT }, 'fill');
    const around = await build(features(), { ...PLANT, plantOver: 'around' }, 'fill');
    const { nx, nz } = grid();
    const tp = terrainParams(nx, nz); // P is the Around board now
    const bareSameFit = generateHeightmap({ ...tp, plant: 'none', fitFrom: tp }, { mask: null }).heights;
    const bareOwnFit = generateHeightmap({ ...tp, plant: 'none' }, { mask: null }).heights;
    for (const [x, y] of ON_PLATEAU) {
      const k = cellOf(x, y);
      expect(around[k] - bareSameFit[k]).toBeCloseTo(0.25, 5);
      expect(Math.abs(around[k] - cover[k])).toBeGreaterThan(0); // the leaf went
    }
    // the fit is the textured terrain's: the bare terrain refitted on its own would sit elsewhere
    expect(Math.max(...ON_PLATEAU.map(([x, y]) => Math.abs(bareOwnFit[cellOf(x, y)] - bareSameFit[cellOf(x, y)])))).toBeGreaterThan(1e-3);
    for (const [x, y] of FAR) expect(around[cellOf(x, y)]).toBe(cover[cellOf(x, y)]);
  }, 120000);
  it('Around with no texture picked, or no feature, builds exactly as Cover', async () => {
    expect(sha(await build(features(), { anatomyOver: 'around', plantOver: 'around' }))).toBe(sha(await build(features())));
    expect(sha(await build([], { ...ANATOMY, anatomyOver: 'around' }))).toBe(sha(await build([], ANATOMY)));
  }, 120000);
});

describe('NEW boards start on Around; a LOADED board saved before the choice keeps Cover', () => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const all = { ...P };
  afterEach(() => { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, all); localStorage.clear(); });
  it('a fresh board (DEFAULT): Anatomy and Plant on Around; both keys are new-board-only', () => {
    expect(DEFAULT.anatomyOver).toBe('around');
    expect(DEFAULT.plantOver).toBe('around');
    for (const k of ['anatomyOver', 'plantOver']) expect(NEW_BOARD_ONLY_KEYS).toContain(k);
    const fresh = clone(DEFAULT);
    runMigrations(fresh); // a new board's keys are there: nothing rewritten
    expect([fresh.anatomyOver, fresh.plantOver]).toEqual(['around', 'around']);
  });
  it("MIGRATIONS 'texture-over-cover' (declared once) writes Cover where a key is absent, never over a stored value", () => {
    expect(MIGRATIONS.filter((m) => m.id === 'texture-over-cover')).toHaveLength(1);
    const old = { noiseType: 'simplex', anatomy: 'gaunt', plant: 'leaf-maple' };
    runMigrations(old);
    expect([old.anatomyOver, old.plantOver]).toEqual(['cover', 'cover']);
    const mixed = { anatomyOver: 'around' };
    runMigrations(mixed);
    expect([mixed.anatomyOver, mixed.plantOver]).toEqual(['around', 'cover']);
  });
  it('a session saved before the choice, restored: Cover (absent, never the new board\'s Around), then the saved heights', async () => {
    for (const k of Object.keys(DEFAULT)) P[k] = clone(DEFAULT[k]); // the page's P before the restore: a new board's (Around)
    const sessP = { ...clone(DEFAULT), anatomy: 'gaunt', plant: 'leaf-maple' };
    delete sessP.anatomyOver; delete sessP.plantOver;
    localStorage.setItem('splineGenLastSession', JSON.stringify({ P: sessP }));
    expect(loadLastSession()).toBe(true);
    expect('anatomyOver' in P).toBe(false);
    runMigrations();
    expect([P.anatomyOver, P.plantOver]).toEqual(['cover', 'cover']);
    expect(sha(await build(features(), { ...ANATOMY, ...PLANT, anatomyOver: P.anatomyOver, plantOver: P.plantOver }, 'fill'))).toBe(SAVED_HASH.fill);
  }, 60000);
});

// measured on origin/pixel-cover a1d73dd3 (before the choice): the board's heights as saved
const SAVED_HASH = { legacy: 'b0b3d8a6c5baafea', fill: '87030666054f3a37' };
