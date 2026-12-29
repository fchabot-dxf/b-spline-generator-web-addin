/**
 * COVER for every feature type (Fred 2026-12-27: "I want layers to follow terrain but not the other layer and features!";
 * "Yes, Cover for all new layers"). A layer on Cover sits on the TERRAIN where it is painted: every feature stamped before it
 * (any type) stops showing there (core/engine/apply-stamp-layers.js, the pass field `cover`, core/stamp/pass-fields.js).
 *   Vector / Lattice  layer.cover (true | absent = Add); footprint = body + fillet
 *   Bricks            P.brickSettings.cover; footprint = the bricks with their joints closed; a Flat brick's plane is fitted to
 *                     the terrain, not to what is below
 *   Mesh              rec.blend 'cover'; Level keeps its rule on the terrain's base
 *   Pixel             rec.blend 'cover' (tests/pixel-cover.test.js)
 * NEW layers of every type are made on Cover; a saved board keeps its look (main/app-init.js MIGRATIONS 'layer-new-cover',
 * 'brick-cover-legacy', 'mesh-new-cover', 'pixel-new-cover'). Real shapes: the real rebuild on the real P, editor roster
 * stand-ins with real mask arrays (the shapes main/stamp-mask-manager.js sets), real STL / Pixel records.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { P, DEFAULT, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { createStlLayer, normaliseStlLayer, stlPass, _resetStlCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import { encodeRaster, _resetRasterCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { _resetHeightCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { brickPassFieldsOf } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/pass-fields.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { addLayer } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { LATTICE_KIND_LAYER_DEFAULTS } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-lattice-pattern.js';
import { LAYER_TOOLING_FIELDS, restoreLayerTooling } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { save } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-io.js';
import { decodeLayersAttr } from '../bspline-frame-builder/b-spline-gen/html/editor/layers-attr.js';
import { FEATURE_CARD_ROWS, FEATURE_TYPES } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

const W = 5, H = 6, SP = 0.1;
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const grid = () => resolveGrid(W, H, SP);
const xyOf = (k) => { const { nx, nz } = grid(); return [-W / 2 + (k % nx) * W / (nx - 1), -H / 2 + Math.floor(k / nx) * H / (nz - 1)]; };
const field = (f) => { const { nx, nz } = grid(); return Float32Array.from({ length: nx * nz }, (_, k) => f(...xyOf(k))); };
const cellOf = (x, y) => { const { nx, nz } = grid(); return Math.round((y + H / 2) / (H / (nz - 1))) * nx + Math.round((x + W / 2) / (W / (nx - 1))); };

/** A Vector layer as the roster holds it (main/stamp-mask-manager.js: layer._mask = a body array): flat profile, no
 *  suppression / fillet, so its relief is exactly body * depth. `extra` = its own fields (cover, ...). */
const vector = (id, inside, depth, extra = {}) => ({ id, name: id, visible: true, carve: true, depth, profile: 'flat', angle: 90, blur: 0, smoothing: 0,
  suppression: 0, edgeFilletRadius: 0, filletPower: 2.2, _mask: field((x, y) => (inside(x, y) ? 1 : 0)), ...extra });
/** The feature BELOW in every test: a 0.25 in Vector plateau over |x|, |y| <= 1.5 (saved: no cover field). */
const plateau = () => vector('V1', (x, y) => Math.abs(x) <= 1.5 && Math.abs(y) <= 1.5, 0.25);
/** Two bricks 0.9 x 1 in with a 0.2 in joint between them at x = 0 (main/stamp-mask-manager.js's _brickMask shape). */
function wall({ flat = false, cover = false } = {}) {
  const e = 1e-9; // which brick covers (x, y): 0 = left, 1 = right, -1 = none
  const inBrick = (x, y) => (Math.abs(y) > 0.5 + e ? -1 : x >= -1 - e && x <= -0.1 + e ? 0 : x >= 0.1 - e && x <= 1 + e ? 1 : -1);
  const body = field((x, y) => (inBrick(x, y) >= 0 ? 1 : 0));
  const mask = { body, fillet: null, isStamped: Uint8Array.from(body, (v) => (v > 0 ? 1 : 0)) };
  if (flat) {
    const brickOf = new Int32Array(body.length).fill(-1);
    body.forEach((v, k) => { if (v > 0) { const b = inBrick(...xyOf(k)); brickOf[k] = b; } });
    mask.flatTop = { brickOf, count: 2 };
  }
  return { id: 'W', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.25, suppression: 0, smoothing: 0, filletPower: 2.2,
    _brickMask: mask, _brickDepth: 0.15, ...(cover ? { _brickPassFields: { cover: true } } : {}) };
}
const tri = (a, b, c) => [...a, ...b, ...c];
const pyramid = () => { const A = [-5, -5, 0], B = [5, -5, 0], C = [5, 5, 0], D = [-5, 5, 0], T = [0, 0, 4];
  return Float32Array.from([tri(A, B, T), tri(B, C, T), tri(C, D, T), tri(D, A, T), tri(A, C, B), tri(A, D, C)].flat()); };
const mesh = (over = {}) => ({ ...createStlLayer({ soup: pyramid(), name: 'Pyr', board: { widthIn: W, heightIn: H } }).record, id: 'm1', scale: 0.5, ...over });

const KEYS = ['widthIn', 'heightIn', 'spacing', 'thickenEnabled', 'jobTimeline', 'stlLayers', 'heightLayers', 'brickSettings', 'layerOrder', 'clipToStockTop', 'seed', 'terrainFit'];
const saved = {};
beforeEach(() => {
  _resetStlCachesForTests(); _resetRasterCacheForTests(); _resetHeightCachesForTests();
  for (const k of KEYS) saved[k] = P[k];
  Object.assign(P, { widthIn: W, heightIn: H, spacing: SP, thickenEnabled: true, jobTimeline: null, stlLayers: [], heightLayers: [], layerOrder: null, clipToStockTop: false, seed: 777, terrainFit: 'legacy' });
});
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _forgetHeights();
});
async function build(layers, { stl = [], height = [] } = {}) {
  window.svgEditor = { _layers: layers };
  P.stlLayers = stl; P.heightLayers = height;
  _forgetHeights();
  await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
  return Float32Array.from(lastResult.heights);
}
const UNDER = [[0.5, 0], [0.7, 0.2], [0.3, -0.3]];
const disc = (x, y) => Math.hypot(x - 0.5, y) <= 0.6;

describe('Vector / Lattice: a layer on Cover hides the layers below it', () => {
  it('top Vector on Cover = terrain + its own relief; on Add = on the plateau; elsewhere the plateau stays', async () => {
    const terrain = await build([]);
    const add = await build([plateau(), vector('V2', disc, 0.1)]);
    const cover = await build([plateau(), vector('V2', disc, 0.1, { cover: true })]);
    for (const [x, y] of UNDER) {
      const k = cellOf(x, y);
      expect(add[k] - terrain[k]).toBeCloseTo(0.35, 5);
      expect(cover[k] - terrain[k]).toBeCloseTo(0.1, 5);
    }
    for (const [x, y] of [[-1, -1], [1.2, 1.2]]) expect(cover[cellOf(x, y)] - terrain[cellOf(x, y)]).toBeCloseTo(0.25, 5);
  }, 60000);
  it('its footprint is body + fillet: where only its edge fillet reaches, the plateau does not show either', async () => {
    const terrain = await build([]);
    const top = vector('V2', disc, 0.1, { cover: true });
    const fillet = field((x, y) => { const d = Math.hypot(x - 0.5, y); return d > 0.6 && d <= 0.85 ? 0.5 : 0; });
    top._mask = { body: top._mask, fillet, isStamped: Uint8Array.from(top._mask, (v) => (v > 0 ? 1 : 0)) };
    const cover = await build([plateau(), top]);
    const k = cellOf(1.2, 0); // 0.7 from the disc's centre: fillet only
    expect(fillet[k]).toBe(0.5);
    expect(cover[k] - terrain[k]).toBeLessThan(0.25 - 1e-3); // not on the plateau any more
  }, 60000);
});

describe('Bricks on Cover', () => {
  it('Organic: the bricks sit on the terrain over the plateau, and the joint between them shows the terrain, not the plateau', async () => {
    const terrain = await build([]);
    const add = await build([plateau(), wall()]);
    const cover = await build([plateau(), wall({ cover: true })]);
    const brick = cellOf(-0.5, 0), joint = cellOf(0, 0);
    expect(add[brick] - terrain[brick]).toBeCloseTo(0.4, 5);
    expect(cover[brick] - terrain[brick]).toBeCloseTo(0.15, 5);
    expect(add[joint] - terrain[joint]).toBeCloseTo(0.25, 5);
    expect(cover[joint]).toBeCloseTo(terrain[joint], 5);
    const outside = cellOf(1.3, 0); // past the wall, still on the plateau
    expect(cover[outside] - terrain[outside]).toBeCloseTo(0.25, 5);
  }, 60000);
  it('a NEW board\'s Wall is on Add (Fred 2026-12-28): the Vector under it raises its bricks; the card reads Add', async () => {
    P.brickSettings = JSON.parse(JSON.stringify(DEFAULT.brickSettings)); // a new board
    const bricks = wall(); const f = brickPassFieldsOf(P.brickSettings); if (Object.keys(f).length) bricks._brickPassFields = f;
    const alone = await build([bricks]);
    const over = await build([plateau(), bricks]);
    for (const [x, y] of [[-0.5, 0], [0.5, 0.3]]) expect(over[cellOf(x, y)] - alone[cellOf(x, y)]).toBeCloseTo(0.25, 5);
    // the card reads Add: since the Bricks regroup (owner 2026-12-28) the Bricks' Over-features-below is the On the surface
    // section's #brickCoverRow (main/brick-panel.js setBrickCover lights Add while cover !== true), no card row of its own
    expect(FEATURE_TYPES.brick.rows.over).toBeUndefined();
    expect(P.brickSettings.cover === true ? 'cover' : 'add').toBe('add');
  }, 60000);
  it('Flat: the plane is fitted to the terrain and the plateau is not added back (Add: 0.25 higher); with nothing below, Cover = Add byte for byte', async () => {
    const add = await build([plateau(), wall({ flat: true })]);
    const cover = await build([plateau(), wall({ flat: true, cover: true })]);
    for (const [x, y] of [[-0.5, 0], [0.5, 0.3], [-0.9, -0.4]]) expect(add[cellOf(x, y)] - cover[cellOf(x, y)]).toBeCloseTo(0.25, 5);
    expect(sha(await build([wall({ flat: true, cover: true })]))).toBe(sha(await build([wall({ flat: true })])));
  }, 60000);
});

describe('Mesh on Cover', () => {
  it('Follow: over the plateau, where it covers it builds exactly as the Mesh alone; Add rides 0.25 higher', async () => {
    const { nx, nz } = grid();
    const covered = stlPass(mesh(), { nx, nz, widthIn: W, heightIn: H }).mask.isStamped;
    const ks = [...covered.keys()].filter((k) => covered[k]);
    expect(ks.length).toBeGreaterThan(50);
    const alone = await build([], { stl: [mesh()] });
    const cover = await build([plateau()], { stl: [mesh()] });
    const add = await build([plateau()], { stl: [mesh({ blend: 'add' })] });
    for (const k of ks) { expect(cover[k]).toBeCloseTo(alone[k], 5); expect(add[k] - alone[k]).toBeCloseTo(0.25, 5); }
  }, 60000);
  it('Level, After thicken over a Before thicken plateau: on Cover its base is the terrain (= alone); on Add the plateau lifts its base', async () => {
    const { nx, nz } = grid();
    const lvl = (b) => mesh({ surface: 'level', placement: 'afterBack', blend: b });
    const covered = stlPass(lvl('cover'), { nx, nz, widthIn: W, heightIn: H }).mask.isStamped;
    const ks = [...covered.keys()].filter((k) => covered[k]);
    const alone = await build([], { stl: [lvl('cover')] });
    const cover = await build([plateau()], { stl: [lvl('cover')] });
    const add = await build([plateau()], { stl: [lvl('add')] });
    for (const k of ks) { expect(cover[k]).toBeCloseTo(alone[k], 5); expect(add[k] - alone[k]).toBeCloseTo(0.25, 5); }
  }, 60000);
});

describe('saved boards keep their look; NEW layers are on Cover', () => {
  it('a saved board (Vector layers, bricks, a Mesh, a Pixel feature; no cover anywhere) builds its heights as on main e3e7bd04', async () => {
    P.brickSettings = { ...DEFAULT.brickSettings }; delete P.brickSettings.cover; // a load replaces brickSettings whole
    runMigrations(P);
    const bricks = wall(); const f = brickPassFieldsOf(P.brickSettings); if (Object.keys(f).length) bricks._brickPassFields = f;
    const cols = 150, rows = 150, data = new Float32Array(cols * rows).fill(0.2);
    const pixel = { v: 1, id: 'p1', name: 'P', enabled: true, position: { x: -0.5, y: 0.5 }, rotation: 0, sizeIn: { w: 1.5, h: 1.5 }, pxPerIn: 100,
      raise: true, zOffset: 0, placement: 'withSurface', raster: await encodeRaster(data, cols, rows) };
    const heights = await build([plateau(), vector('V2', disc, 0.1), bricks], { stl: [mesh({ blend: 'max', position: { x: -0.8, y: -1, z: 0 } })], height: [pixel] });
    expect(P.brickSettings.cover === true).toBe(false);
    expect(sha(heights)).toBe(SAVED_BOARD_HASH);
  }, 60000);
  it('new: addLayer makes a Vector / Lattice layer on Cover (a brick layer: the bricks\' own setting); a new Mesh is on Cover; a new board\'s bricks on Add (Fred 2026-12-28)', () => {
    const ed = { _layers: [], _activeLayer: null, _notifyChange() {} };
    expect(addLayer(ed, { skipUndo: true }).cover).toBe(true);
    expect(addLayer(ed, { ...LATTICE_KIND_LAYER_DEFAULTS.rails, skipUndo: true }).cover).toBe(true);
    expect(addLayer(ed, { name: 'Wall', brickKind: 'wall', skipUndo: true }).cover).toBeUndefined();
    expect(mesh().blend).toBe('cover');
    expect(normaliseStlLayer({}).blend).toBe('max'); // a saved Mesh without the field: Max, as before
    expect(DEFAULT.brickSettings.cover).toBe(false);
  });
  it('MIGRATIONS: brick-cover-legacy, layer-new-cover and mesh-new-cover write nothing (a saved board\'s bricks read Add: no key)', () => {
    const m = (id) => MIGRATIONS.find((x) => x.id === id);
    for (const id of ['brick-cover-legacy', 'layer-new-cover', 'mesh-new-cover']) {
      const p = { stlLayers: [{ id: 's' }], editorSvg: '<svg/>', brickSettings: { reliefIn: 0.125 } }; const before = JSON.stringify(p);
      expect(m(id), id).toBeTruthy();
      if (m(id).when(p)) m(id).apply(p);
      expect(JSON.stringify(p)).toBe(before);
    }
  });
  it('the layer field is saved with the drawing and undone like the other stamp settings', () => {
    expect(LAYER_TOOLING_FIELDS).toContain('cover');
    const layers = [{ id: 'a', depth: 0.25, cover: true }];
    restoreLayerTooling(layers, [{ id: 'a', depth: 0.25 }]);
    expect(layers[0]).not.toHaveProperty('cover');
    const ed = { _draw: {}, _sketchLayer: { node: { innerHTML: '' } }, _mW: 5, _mH: 6, _activeLayer: '0',
      _layers: [{ id: '0', name: 'A', visible: true, carve: true, cover: true }, { id: '1', name: 'B', visible: true, carve: true }] };
    const svg = save(ed);
    const attr = /data-editor-layers='([^']*)'/.exec(svg) || /data-editor-layers="([^"]*)"/.exec(svg);
    const roster = decodeLayersAttr(attr[1]);
    expect(roster[0].cover).toBe(true);
    expect('cover' in roster[1]).toBe(false);
  });
  it('the card row: "Over features below", Cover / Add for Vector, Lattice, Bricks; Cover / Add / Max for Pixel and Mesh; Full tier', () => {
    const row = FEATURE_CARD_ROWS.find((r) => r.id === 'over');
    expect(row.label).toBe('Over features below');
    for (const t of ['draw', 'lattice', 'brick']) expect(row.optionsByType[t].map((o) => o[0]), t).toEqual(['cover', 'add']);
    expect(row.options.map((o) => o[0])).toEqual(['cover', 'add', 'max']);
    for (const t of ['draw', 'lattice', 'brick', 'height', 'stl']) expect(row.tier[t], t).toBe('full');
  });
});

const SAVED_BOARD_HASH = '641d6d4136e0bde4'; // measured on main e3e7bd04 (before Cover)
