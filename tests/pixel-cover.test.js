/**
 * Pixel features: Cover (Fred 2026-12-27, "pixel features above another should cover them no? Or at least include the option
 * for a follow vs cover setting per layer"; then "I want layers to follow terrain but not the other layer and features!").
 * A Pixel feature's "Over features below" row (main/height-panel.js HEIGHT_CONTROLS 'blend') gains Cover: where the feature is
 * painted it sits on the TERRAIN -- every feature BELOW it in the layer stack (Pixel, Vector, any type) stops showing there --
 * so it still follows the terrain (Fred 2026-11-22, "No rigid") but never rides on the others. A NEW Pixel feature starts on Cover; a saved one keeps its
 * stored blend, an absent field = Add (main/app-init.js MIGRATIONS 'pixel-new-cover' writes nothing).
 * Real shapes: the real rebuild on the real P (core/engine/rebuild.js buildHeights' one/two applyStampLayers calls), real
 * encoded rasters (core/height/raster.js), the layer stack's real order (P.layerOrder, core/stamp/order.js).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { P, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { encodeRaster, _resetRasterCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import {
  normaliseHeightLayer, newHeightLayer, heightPass, _resetHeightCachesForTests,
} from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { HEIGHT_CONTROLS } from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';

const W = 5, H = 6, SP = 0.1;
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const F = (v) => Math.f16round(v);

/** A patch record (no `blend` field: the shape of every Pixel feature saved before Cover) of size w x h in at (x, y),
 *  painted by paint(u, v) (patch-local inches, 0 = transparent). */
async function patch(id, { x = 0, y = 0, w, h, paint, ...over }) {
  const cols = Math.round(w * 100), rows = Math.round(h * 100), data = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) data[r * cols + c] = paint(-w / 2 + (c + 0.5) / 100, -h / 2 + (r + 0.5) / 100);
  const rec = { v: 1, id, name: id, enabled: true, position: { x, y }, rotation: 0, sizeIn: { w, h }, pxPerIn: 100,
    raise: true, zOffset: 0, placement: 'withSurface', raster: await encodeRaster(data, cols, rows), ...over };
  return rec;
}
/** Pixel 1 (bottom): a 3 x 3 in square, 0.2 in high everywhere. Pixel 2 (top): a disc r 0.6 in at (0.5, 0), 0.1 in high. */
const lower = (over = {}) => patch('p1', { w: 3, h: 3, paint: () => 0.2, ...over });
const upper = (over = {}) => patch('p2', { x: 0.5, w: 2, h: 2, paint: (u, v) => (Math.hypot(u, v) <= 0.6 ? 0.1 : 0), ...over });

const KEYS = ['widthIn', 'heightIn', 'spacing', 'thickenEnabled', 'jobTimeline', 'stlLayers', 'heightLayers', 'layerOrder', 'clipToStockTop', 'seed'];
const saved = {};
beforeEach(() => {
  _resetRasterCacheForTests(); _resetHeightCachesForTests();
  for (const k of KEYS) saved[k] = P[k];
  Object.assign(P, { widthIn: W, heightIn: H, spacing: SP, thickenEnabled: true, jobTimeline: null, stlLayers: [], heightLayers: [], clipToStockTop: false, seed: 1234 });
  delete P.layerOrder;
});
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _forgetHeights();
});

async function build(heightLayers, extra = {}) {
  window.svgEditor = { _layers: extra.editorLayers || [] };
  P.heightLayers = heightLayers;
  if (extra.layerOrder) P.layerOrder = extra.layerOrder; else delete P.layerOrder;
  _forgetHeights();
  await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
  return Float32Array.from(lastResult.heights);
}
function cellOf(x, y) {
  const { nx, nz } = resolveGrid(W, H, SP);
  const i = Math.round((x + W / 2) / (W / (nx - 1))), j = Math.round((y + H / 2) / (H / (nz - 1)));
  return j * nx + i;
}
const UNDER_TOP = [[0.5, 0], [0.7, 0.2], [0.3, -0.3]]; // inside the disc
const ONLY_LOWER = [[-1, 0], [-1.2, 1.2], [1.3, -1.3]]; // inside the square, outside the disc
const OUTSIDE = [[2, 2.5], [-2.2, -2.7]];

/** A Vector layer (the shape main/stamp-mask-manager.js sets: layer._mask = a body array): a raised 0.25 in plateau over
 *  x in [-1.5, 1.5], y in [-1.5, 1.5] -- under both Pixel features. */
function vectorLayer() {
  const { nx, nz } = resolveGrid(W, H, SP);
  const body = Float32Array.from({ length: nx * nz }, (_, k) => {
    const x = -W / 2 + (k % nx) * W / (nx - 1), y = -H / 2 + Math.floor(k / nx) * H / (nz - 1);
    return Math.abs(x) <= 1.5 && Math.abs(y) <= 1.5 ? 1 : 0;
  });
  return { id: 'V1', name: 'Plateau', visible: true, carve: true, depth: 0.25, profile: 'flat', suppression: 0, smoothing: 0,
    edgeFilletRadius: 0, filletPower: 1, _mask: body };
}

describe('Cover: a Pixel feature hides the features below it where it is painted', () => {
  it('two overlapping features: top on Cover = terrain + its own height under it; on Add = both stacked; the lower one stays elsewhere', async () => {
    const terrain = await build([]);
    const add = await build([await lower(), await upper({ blend: 'add' })]);
    const cover = await build([await lower(), await upper({ blend: 'cover' })]);
    for (const [x, y] of UNDER_TOP) {
      const k = cellOf(x, y);
      expect(add[k] - terrain[k], `add at ${x},${y}`).toBeCloseTo(F(0.2) + F(0.1), 5);
      expect(cover[k] - terrain[k], `cover at ${x},${y}`).toBeCloseTo(F(0.1), 5); // the lower feature does not show; the terrain is still under it
    }
    for (const [x, y] of ONLY_LOWER) {
      const k = cellOf(x, y);
      expect(cover[k] - terrain[k]).toBeCloseTo(F(0.2), 5);
      expect(add[k]).toBe(cover[k]);
    }
    for (const [x, y] of OUTSIDE) expect(cover[cellOf(x, y)]).toBe(terrain[cellOf(x, y)]);
  }, 60000);

  it('it follows the terrain: under the cover the height is the terrain + its own, on a sloping terrain too (no level top)', async () => {
    const terrain = await build([]);
    const cover = await build([await lower(), await upper({ blend: 'cover' })]);
    const ks = UNDER_TOP.map(([x, y]) => cellOf(x, y));
    expect(new Set(ks.map((k) => terrain[k])).size).toBeGreaterThan(1); // the terrain there is not flat
    for (const k of ks) expect(cover[k] - terrain[k]).toBeCloseTo(F(0.1), 5);
  }, 60000);

  it('only features BELOW it: moved under the other in the layer stack, a Cover feature hides nothing (= Add)', async () => {
    const order = ['height:p2', 'height:p1']; // stamped first first: p2 is now the lower one
    const add = await build([await lower(), await upper({ blend: 'add' })], { layerOrder: order });
    const cover = await build([await lower(), await upper({ blend: 'cover' })], { layerOrder: order });
    expect(sha(cover)).toBe(sha(add));
  }, 60000);

  it('an After thicken Cover feature hides a Before thicken one below it on the top too (the two stamp calls share the record)', async () => {
    const terrain = await build([]);
    const cover = await build([await lower(), await upper({ blend: 'cover', placement: 'afterBack' })]);
    for (const [x, y] of UNDER_TOP) expect(cover[cellOf(x, y)] - terrain[cellOf(x, y)]).toBeCloseTo(F(0.1), 5);
  }, 60000);

  it('a Carved Cover feature cuts from the terrain, not from the lower feature', async () => {
    const terrain = await build([]);
    const cover = await build([await lower(), await upper({ blend: 'cover', raise: false })]);
    for (const [x, y] of UNDER_TOP) expect(cover[cellOf(x, y)] - terrain[cellOf(x, y)]).toBeCloseTo(-F(0.1), 5);
  }, 60000);

  it('any type below: a Vector layer under it stops showing too (Add rides on it); elsewhere the Vector layer stays', async () => {
    const terrain = await build([]);
    const editorLayers = [vectorLayer()];
    const add = await build([await upper({ blend: 'add' })], { editorLayers: [vectorLayer()] });
    const cover = await build([await upper({ blend: 'cover' })], { editorLayers });
    for (const [x, y] of UNDER_TOP) {
      const k = cellOf(x, y);
      expect(add[k] - terrain[k]).toBeCloseTo(0.25 + F(0.1), 4);
      expect(cover[k] - terrain[k]).toBeCloseTo(F(0.1), 4);
    }
    for (const [x, y] of ONLY_LOWER) expect(cover[cellOf(x, y)] - terrain[cellOf(x, y)]).toBeCloseTo(0.25, 4);
  }, 60000);

  it('soft edges blend by coverage: with Soften edges, deep inside it hides fully; at the rim the lower feature shows partly', async () => {
    const terrain = await build([]);
    const cover = await build([await lower(), await upper({ blend: 'cover', softness: 0.15 })]);
    const mid = cellOf(0.5, 0);
    expect(cover[mid] - terrain[mid]).toBeCloseTo(F(0.1), 3);
    const rim = cellOf(1.1, 0); // on the disc's edge (r 0.6 from x 0.5): half covered
    const d = cover[rim] - terrain[rim];
    expect(d).toBeGreaterThan(0.06);
    expect(d).toBeLessThan(F(0.2) + 0.05);
    const pass = heightPass(await upper({ blend: 'cover', softness: 0.15 }), { ...resolveGrid(W, H, SP), widthIn: W, heightIn: H });
    expect(pass.blend).toBe('cover');
    expect(pass.mask.coverage[rim]).toBeGreaterThan(0.2);
    expect(pass.mask.coverage[rim]).toBeLessThan(0.8);
  }, 60000);
});

describe('saved boards keep their blend; new features start on Cover', () => {
  it('a saved feature without the field reads Add, and the board lays byte-identical (heights hash pinned on main e3e7bd04)', async () => {
    expect(normaliseHeightLayer(await upper()).blend).toBe('add');
    const old = await build([await lower(), await upper()]);
    expect(sha(old)).toBe(sha(await build([await lower(), await upper({ blend: 'add' })])));
    expect(sha(old)).toBe(OLD_BOARD_HASH);
  }, 60000);

  it('a NEW Pixel feature is made on Cover', async () => {
    const rec = await newHeightLayer({ widthIn: 2, heightIn: 1 });
    expect(rec.blend).toBe('cover');
  });

  it("the new default is declared in MIGRATIONS ('pixel-new-cover') and writes nothing to a saved board", async () => {
    const m = MIGRATIONS.find((x) => x.id === 'pixel-new-cover');
    expect(m).toBeTruthy();
    const p = { heightLayers: [await upper()] };
    const before = JSON.stringify(p);
    if (m.when(p)) m.apply(p);
    expect(JSON.stringify(p)).toBe(before);
    expect('blend' in p.heightLayers[0]).toBe(false);
  });

  it('the row: "Over features below", Cover first, then Add and Max', () => {
    const row = HEIGHT_CONTROLS.find((c) => c.id === 'blend');
    expect(row.label).toBe('Over features below');
    expect(row.options.map((o) => o[0])).toEqual(['cover', 'add', 'max']);
    expect(row.options.map((o) => o[1])).toEqual(['Cover', 'Add', 'Max']);
  });
});

const OLD_BOARD_HASH = '903a999f95f589d3'; // measured on main e3e7bd04, before Cover existed
