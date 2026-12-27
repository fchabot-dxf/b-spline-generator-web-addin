/**
 * The Anatomy and Plant textures' "Over features below" (Fred 2026-12-27: "Anatomical and plant also cover the features, can it
 * be a choice"; core/noise/texture-over.js). MEASURED before the choice (this file's first test): both textures are part of
 * the terrain, every feature is stamped on it, so where a feature is the height = the textured terrain + the feature's relief
 * -- the texture runs over the features too. That stays 'cover' for every SAVED board (absent = it, bit for bit); a NEW board
 * starts on 'intersect' (Fred 2026-12-27; core/state.js NEW_BOARD_ONLY_KEYS + MIGRATIONS 'texture-over-cover'). 'intersect'
 * (owner: "I'd rather it intersects") = the features are built on the clean surface (the terrain without that texture, same
 * fit) and meet the textured surface where they cross: raised max, carved min, off them the textured surface. Real rebuild on the real P, editor-roster stand-ins with real mask arrays (as
 * tests/cover-all-types.test.js).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { P, DEFAULT, lastResult, loadLastSession, NEW_BOARD_ONLY_KEYS } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { rebuild, _forgetHeights, terrainParams } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid, generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { buildStampMask } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/mask.js';
import { createStlLayer, _resetStlCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import { encodeRaster, _resetRasterCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { _resetHeightCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';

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
const tri = (a, b, c) => [...a, ...b, ...c];
const pyramid = () => { const A = [-5, -5, 0], B = [5, -5, 0], C = [5, 5, 0], D = [-5, 5, 0], T = [0, 0, 4];
  return Float32Array.from([tri(A, B, T), tri(B, C, T), tri(C, D, T), tri(D, A, T), tri(A, C, B), tri(A, D, C)].flat()); };

const KEYS = ['widthIn', 'heightIn', 'spacing', 'thickenEnabled', 'jobTimeline', 'stlLayers', 'heightLayers', 'layerOrder', 'clipToStockTop', 'seed',
  'terrainFit', 'anatomy', 'plant', 'anatomyOver', 'plantOver'];
const saved = {};
beforeEach(() => { _resetStlCachesForTests(); _resetRasterCacheForTests(); _resetHeightCachesForTests(); for (const k of KEYS) saved[k] = P[k]; });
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

/** A V-bit stroke (real core/stamp/mask.js buildStampMask) centred at x0, half wide, |y| <= len; depth < 0 = a groove. The
 *  raised stroke: a 150-degree bit (slope 0.268 in/in: 0.027 in per 0.1 in cell, so the texture -- +-0.06 in here -- wins the
 *  slope's foot), 0.15 in deep (0.56 in of slope, then a flat top), 1.6 in wide at x -1.6..0. */
const vbit = (id, x0, half, len, depth, angle = 90) => {
  const { nx, nz } = grid();
  const dist = field((x, y) => Math.min(half - Math.abs(x - x0), len - Math.abs(y)));
  const mask = buildStampMask(dist, nx, nz, half, { stampProfile: 'vbit', stampDepth: Math.abs(depth), stampVBitAngle: angle, edgeFilletRadius: 0, filletPower: 2.2 });
  return { id, name: id, visible: true, carve: true, depth, profile: 'vbit', angle, blur: 0, smoothing: 0, suppression: 0, edgeFilletRadius: 0,
    filletPower: 2.2, _mask: mask };
};
const TOP = 0.15;
const stroke = () => vbit('S', -0.8, 0.8, 2, TOP, 150);
const groove = () => vbit('G', 1.0, 0.5, 1.2, -0.3);
/** The pieces of the Intersect identity, on a legacy-fit board (its terrain fit does not read the texture): T = the textured
 *  surface, C = the clean one, S = the features built on C (the same board, no texture). */
async function pieces(layers, tex, extra = {}) {
  const T = await build([], tex), C = await build([]), S = await build(layers(), extra.untextured || {});
  return { T, C, S, I: await build(layers(), { ...tex, ...extra.over }) };
}
const near = (R, k, cells) => { const { nx, nz } = grid(); const i = k % nx, j = (k / nx) | 0;
  for (let oj = -cells; oj <= cells; oj++) for (let oi = -cells; oi <= cells; oi++) {
    const ii = i + oi, jj = j + oj; if (ii >= 0 && ii < nx && jj >= 0 && jj < nz && Math.abs(R[jj * nx + ii]) > 1e-6) return true; }
  return false; };
/** Where each rule holds: raised max(T, S), carved min(T, S), well off every feature T; returns the counts. */
function expectIntersect({ T, C, S, I }, label) {
  const n = { raised: 0, carved: 0, off: 0, texWins: 0, featWins: 0 };
  for (let k = 0; k < I.length; k++) {
    const R = S[k] - C[k];
    if (R > 1e-6) { n.raised++; expect(I[k], `${label} raised k=${k}`).toBeCloseTo(Math.max(T[k], S[k]), 5); if (T[k] > S[k]) n.texWins++; else n.featWins++; }
    else if (R < -1e-6) { n.carved++; expect(I[k], `${label} carved k=${k}`).toBeCloseTo(Math.min(T[k], S[k]), 5); }
    else if (!near(S.map((v, q) => v - C[q]), k, 8)) { n.off++; expect(I[k], `${label} off k=${k}`).toBe(T[k]); }
  }
  return n;
}

describe('Intersect: the features are built on the clean surface and meet the texture where they cross', () => {
  it('a raised V-bit stroke (Anatomy): on the slope max(textured, clean + relief); flat top = clean + relief above the texture; off = textured', async () => {
    const p = await pieces(() => [stroke()], ANATOMY, { over: { anatomyOver: 'intersect' } });
    const n = expectIntersect(p, 'stroke');
    expect(n.raised).toBeGreaterThan(300);
    expect(n.off).toBeGreaterThan(300);
    // the slope: relief between 0 and TOP; the texture wins its foot somewhere, the slope its top
    const slope = [], top = [];
    for (let k = 0; k < p.I.length; k++) { const R = p.S[k] - p.C[k]; if (R > 1e-6 && R < TOP - 1e-4) slope.push(k); else if (R >= TOP - 1e-4) top.push(k); }
    expect(slope.length).toBeGreaterThan(50);
    const texOnSlope = slope.filter((k) => p.T[k] > p.S[k]).length;
    expect(texOnSlope).toBeGreaterThan(0);
    expect(texOnSlope).toBeLessThan(slope.length);
    // the flat top: the clean surface + TOP wherever that is above the texture (all of it: Gaunt's relief here < TOP)
    expect(top.length).toBeGreaterThan(50);
    for (const k of top) { expect(p.S[k] - p.C[k]).toBeCloseTo(TOP, 5); expect(p.T[k]).toBeLessThan(p.S[k]); expect(p.I[k]).toBeCloseTo(p.C[k] + TOP, 5); }
    // NOT the Cover look: there the texture rides the stroke (top = textured + TOP)
    const cover = await build([stroke()], ANATOMY);
    expect(Math.max(...top.map((k) => Math.abs(cover[k] - p.I[k])))).toBeGreaterThan(0.02);
  }, 120000);
  it('no seam where the slope meets the texture: the height steps across the stroke\'s edge no more than the slope or the texture does', async () => {
    const p = await pieces(() => [stroke()], ANATOMY, { over: { anatomyOver: 'intersect' } });
    const { nx } = grid();
    // the cut-off version (the stroke's max inside its edge, the bare textured surface outside) would step where the texture
    // dips below the clean surface at the edge: the check below sees that step
    const on = (k) => p.S[k] - p.C[k] > 1e-6;
    const cut = p.T.map((t, k) => (on(k) ? Math.max(t, p.S[k]) : t));
    let worst = 0, cutWorst = 0, checked = 0;
    for (let k = 0; k < p.I.length - 1; k++) {
      if ((k + 1) % nx === 0 || on(k) === on(k + 1)) continue; // only the pairs that straddle the edge
      checked++;
      const inside = on(k) ? k : k + 1;
      expect(p.I[inside]).toBeCloseTo(Math.max(p.T[inside], p.S[inside]), 5);
      const own = Math.max(Math.abs(p.T[k] - p.T[k + 1]), Math.abs(p.S[k] - p.S[k + 1]), Math.abs(p.C[k] - p.C[k + 1]) + 0.1);
      worst = Math.max(worst, Math.abs(p.I[k] - p.I[k + 1]) - own);
      cutWorst = Math.max(cutWorst, Math.abs(cut[k] - cut[k + 1]) - Math.max(Math.abs(p.T[k] - p.T[k + 1]), Math.abs(p.S[k] - p.S[k + 1])));
    }
    expect(checked).toBeGreaterThan(40);
    expect(cutWorst).toBeGreaterThan(0.01); // measured 0.052 in: the step this check would catch
    expect(worst).toBeLessThanOrEqual(1e-5);
  }, 120000);
  it('a carved V-bit groove (Plant): min(textured, clean - depth); with a raised stroke and the bricks on the same board', async () => {
    const p = await pieces(() => [stroke(), groove(), bricks()], PLANT, { over: { plantOver: 'intersect' } });
    const n = expectIntersect(p, 'groove');
    expect(n.carved).toBeGreaterThan(100);
    expect(n.raised).toBeGreaterThan(300);
    for (const [x, y] of ON_BRICKS) expect(p.I[cellOf(x, y)]).toBeCloseTo(Math.max(p.T[cellOf(x, y)], p.C[cellOf(x, y)] + 0.15), 5);
  }, 120000);
  it('Pixel and Mesh features meet the texture the same way (max raised, min carved)', async () => {
    const cols = 100, rows = 100;
    const pixel = { v: 1, id: 'p1', name: 'P', enabled: true, position: { x: 1.2, y: 1.6 }, rotation: 0, sizeIn: { w: 1, h: 1 }, pxPerIn: 100,
      raise: true, zOffset: 0, placement: 'withSurface', raster: await encodeRaster(new Float32Array(cols * rows).fill(0.2), cols, rows) };
    const stl = [{ ...createStlLayer({ soup: pyramid(), name: 'Pyr', board: { widthIn: W, heightIn: H } }).record, id: 'm1', scale: 0.2, blend: 'max', position: { x: -1.2, y: -1.5, z: 0 } }];
    const T = await build([], ANATOMY), C = await build([]);
    const S = await build([], { heightLayers: [pixel], stlLayers: stl });
    const I = await build([], { ...ANATOMY, anatomyOver: 'intersect', heightLayers: [pixel], stlLayers: stl });
    const n = expectIntersect({ T, C, S, I }, 'pixel+mesh');
    expect(n.raised).toBeGreaterThan(100);
    expect(n.texWins + n.featWins).toBe(n.raised);
  }, 120000);
  it('Plant on Intersect, Anatomy on Cover: only the leaf is met, the body still rides the features', async () => {
    const T = await build([], { ...ANATOMY, ...PLANT }), C = await build([], ANATOMY), S = await build([stroke()], ANATOMY);
    const I = await build([stroke()], { ...ANATOMY, ...PLANT, plantOver: 'intersect' });
    const n = expectIntersect({ T, C, S, I }, 'plant only');
    expect(n.raised).toBeGreaterThan(300);
  }, 120000);
  it('a filled board: the clean surface keeps the textured terrain\'s fit (only the texture\'s relief goes)', async () => {
    const I = await build([stroke()], { ...PLANT, plantOver: 'intersect' }, 'fill');
    const T = await build([], PLANT, 'fill');
    const { nx, nz } = grid();
    const tp = terrainParams(nx, nz);
    const cleanSameFit = generateHeightmap({ ...tp, plant: 'none', fitFrom: tp }, { mask: null }).heights;
    const cleanOwnFit = generateHeightmap({ ...tp, plant: 'none' }, { mask: null }).heights;
    const top = [[-0.8, 0], [-0.8, 0.9], [-0.7, -1.2]]; // the stroke's flat top
    for (const [x, y] of top) { const k = cellOf(x, y); expect(I[k]).toBeCloseTo(Math.max(T[k], cleanSameFit[k] + TOP), 5); }
    expect(Math.max(...top.map(([x, y]) => Math.abs(cleanOwnFit[cellOf(x, y)] - cleanSameFit[cellOf(x, y)])))).toBeGreaterThan(1e-3);
    for (const [x, y] of FAR) expect(I[cellOf(x, y)]).toBe(T[cellOf(x, y)]);
  }, 120000);
  it('Intersect with no texture picked, or no feature, builds exactly as Cover', async () => {
    expect(sha(await build(features(), { anatomyOver: 'intersect', plantOver: 'intersect' }))).toBe(sha(await build(features())));
    expect(sha(await build([], { ...ANATOMY, anatomyOver: 'intersect' }))).toBe(sha(await build([], ANATOMY)));
  }, 120000);
});

describe('NEW boards start on Intersect; a LOADED board saved before the choice keeps Cover', () => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const all = { ...P };
  afterEach(() => { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, all); localStorage.clear(); });
  it('a fresh board (DEFAULT): Anatomy and Plant on Intersect; both keys are new-board-only', () => {
    expect(DEFAULT.anatomyOver).toBe('intersect');
    expect(DEFAULT.plantOver).toBe('intersect');
    for (const k of ['anatomyOver', 'plantOver']) expect(NEW_BOARD_ONLY_KEYS).toContain(k);
    const fresh = clone(DEFAULT);
    runMigrations(fresh); // a new board's keys are there: nothing rewritten
    expect([fresh.anatomyOver, fresh.plantOver]).toEqual(['intersect', 'intersect']);
  });
  it("MIGRATIONS 'texture-over-cover' (declared once) writes Cover where a key is absent, never over a stored value", () => {
    expect(MIGRATIONS.filter((m) => m.id === 'texture-over-cover')).toHaveLength(1);
    const old = { noiseType: 'simplex', anatomy: 'gaunt', plant: 'leaf-maple' };
    runMigrations(old);
    expect([old.anatomyOver, old.plantOver]).toEqual(['cover', 'cover']);
    const mixed = { anatomyOver: 'intersect' };
    runMigrations(mixed);
    expect([mixed.anatomyOver, mixed.plantOver]).toEqual(['intersect', 'cover']);
  });
  it('a session saved before the choice, restored: Cover (absent, never the new board\'s Intersect), then the saved heights', async () => {
    for (const k of Object.keys(DEFAULT)) P[k] = clone(DEFAULT[k]); // the page's P before the restore: a new board's (Intersect)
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
