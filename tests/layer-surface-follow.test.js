/**
 * ORGANIC <-> FLAT + TEXTURE (Fred 2026-12-27: "I'd want a per layer setting that makes a vector or pixel layer from organic
 * follow to flat a slider, and make flat actually flat, and add a follow texture toggle; by default it follows the shape only";
 * then "organic should be texture and shape or shape only", "ok texture slider is cool too"). One per-layer field pair, read by
 * every Vector / Lattice / Pixel pass (core/stamp/pass-fields.js surfaceFollowOf):
 *   surfaceFlat 0..1     0 = Organic (follows the surface under it), 1 = ONE level plane at its mean, between = the blend
 *   surfaceTexture 0..1  0 = the terrain's SHAPE (the terrain without its fine grain and Anatomy / Plant), 1 = shape + the
 *                        full texture (today's Organic), between = part of it
 * NEW layers: 0 % + Texture 0 %. A layer saved before has neither field and keeps its look (its suppression smooths as before).
 * Real shapes: the real rebuild on the real P, editor roster stand-ins with real mask arrays (main/stamp-mask-manager.js's
 * layer._mask), real encoded Pixel rasters (core/height/raster.js).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { P, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { encodeRaster, _resetRasterCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { newHeightLayer, _resetHeightCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { addLayer } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { LATTICE_KIND_LAYER_DEFAULTS } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-lattice-pattern.js';
import { LAYER_TOOLING_FIELDS, restoreLayerTooling } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { save } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-io.js';
import { decodeLayersAttr } from '../bspline-frame-builder/b-spline-gen/html/editor/layers-attr.js';

const W = 5, H = 6, SP = 0.1;
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const grid = () => resolveGrid(W, H, SP);
const xyOf = (k) => { const { nx, nz } = grid(); return [-W / 2 + (k % nx) * W / (nx - 1), -H / 2 + Math.floor(k / nx) * H / (nz - 1)]; };
const field = (f) => { const { nx, nz } = grid(); return Float32Array.from({ length: nx * nz }, (_, k) => f(...xyOf(k))); };
const std = (xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length); };

/** A Vector layer as the roster holds it: flat profile, no fillet, so its relief is exactly body * depth. `extra` = its fields. */
const vector = (id, inside, depth, extra = {}) => ({ id, name: id, visible: true, carve: true, depth, profile: 'flat', angle: 90, blur: 0, smoothing: 15,
  suppression: 0, edgeFilletRadius: 0, filletPower: 2.2, _mask: field((x, y) => (inside(x, y) ? 1 : 0)), ...extra });
/** The layer under test: a 1.6 x 2 in rectangle centred at (0.4, -0.2) -- large enough to span the filter's grain and a hill's slope. */
const rect = (x, y) => Math.abs(x - 0.4) <= 0.8 && Math.abs(y + 0.2) <= 1;
/** A feature below (saved: no fields), a 0.25 in plateau over |x|, |y| <= 1.5. */
const plateau = () => vector('V1', (x, y) => Math.abs(x) <= 1.5 && Math.abs(y) <= 1.5, 0.25);
/** The grid points strictly inside the rectangle (one cell in from its edge: the mask's own edge is a step). */
const inside = () => { const { nx, nz } = grid(); const out = []; for (let k = 0; k < nx * nz; k++) { const [x, y] = xyOf(k); if (Math.abs(x - 0.4) <= 0.7 && Math.abs(y + 0.2) <= 0.9) out.push(k); } return out; };

/** A Pixel record (no Follow fields: the shape of every Pixel saved before them), 0.2 in high over its whole w x h in. */
async function pixel(over = {}) {
  const w = 1.6, h = 2, cols = w * 100, rows = h * 100;
  return { v: 1, id: 'p1', name: 'P', enabled: true, position: { x: 0.4, y: 0.2 }, rotation: 0, sizeIn: { w, h }, pxPerIn: 100,
    raise: true, zOffset: 0, placement: 'withSurface', raster: await encodeRaster(new Float32Array(cols * rows).fill(0.2), cols, rows), ...over };
}
/** Board points inside the Pixel (one cell in). +Y up on the board; the grid row j runs y = -H/2 + j * dy. */
const insidePixel = () => { const { nx, nz } = grid(); const out = []; for (let k = 0; k < nx * nz; k++) { const [x, y] = xyOf(k); if (Math.abs(x - 0.4) <= 0.7 && Math.abs(y - 0.2) <= 0.9) out.push(k); } return out; };

const KEYS = ['widthIn', 'heightIn', 'spacing', 'thickenEnabled', 'jobTimeline', 'stlLayers', 'heightLayers', 'brickSettings', 'layerOrder', 'clipToStockTop',
  'seed', 'terrainFit', 'textureStrength', 'noiseType', 'anatomy', 'plant', 'anatomyOver', 'plantOver'];
const saved = {};
beforeEach(() => {
  _resetRasterCacheForTests(); _resetHeightCachesForTests();
  for (const k of KEYS) saved[k] = P[k];
  Object.assign(P, { widthIn: W, heightIn: H, spacing: SP, thickenEnabled: true, jobTimeline: null, stlLayers: [], heightLayers: [], layerOrder: null,
    clipToStockTop: false, seed: 777, terrainFit: 'legacy', textureStrength: 1, noiseType: 'simplex', anatomy: 'none', plant: 'none' });
  delete P.anatomyOver; delete P.plantOver;
});
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _forgetHeights();
});
async function build(layers, { height = [] } = {}) {
  window.svgEditor = { _layers: layers };
  P.heightLayers = height;
  _forgetHeights();
  await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
  return Float32Array.from(lastResult.heights);
}
/** The bare terrain with the filter's grain off (Texture Strength 0): on a legacy-fit board, the terrain's SHAPE itself. */
async function shapeTerrain() { const t = P.textureStrength; P.textureStrength = 0; try { return await build([]); } finally { P.textureStrength = t; } }

describe('a NEW layer follows the terrain\'s shape (no grain)', () => {
  it('a new Vector layer (addLayer) = the shape terrain + its relief, not the textured terrain + its relief', async () => {
    const ed = { _layers: [], _activeLayer: null, _notifyChange() {} };
    const made = addLayer(ed, { skipUndo: true });
    const terrain = await build([]);
    const shape = await shapeTerrain();
    const ks = inside();
    expect(Math.max(...ks.map((k) => Math.abs(terrain[k] - shape[k])))).toBeGreaterThan(0.01); // the board HAS a texture to take off
    const heights = await build([vector('N', rect, 0.1, { cover: made.cover, surfaceFlat: made.surfaceFlat, surfaceTexture: made.surfaceTexture })]);
    for (const k of ks) expect(heights[k] - shape[k]).toBeCloseTo(0.1, 5);
    const { nx, nz } = grid(); // outside the layer: the textured terrain, untouched
    for (let k = 0; k < nx * nz; k++) { const [x, y] = xyOf(k); if (Math.abs(x - 0.4) > 0.9 || Math.abs(y + 0.2) > 1.1) expect(heights[k]).toBe(terrain[k]); }
  }, 60000);
  it('on a Fill board (the terrain refitted), the layer\'s base keeps the hills but loses the grain', async () => {
    P.terrainFit = 'fill';
    const terrain = await build([]);
    const heights = await build([vector('N', rect, 0.1, { surfaceFlat: 0, surfaceTexture: 0 })]);
    const { nx } = grid();
    // the grain = the second difference along x (the relief is constant inside the layer, so it is the base's)
    const lap = (a, k) => Math.abs(a[k - 1] - 2 * a[k] + a[k + 1]);
    const ks = inside().filter((k) => k % nx > 0 && k % nx < nx - 1);
    const g = (a) => ks.reduce((s, k) => s + lap(a, k), 0) / ks.length;
    // no rougher than the grain-free terrain itself (Texture Strength 0, refitted on its own: its hills' own bends), and well
    // under the textured terrain (measured: textured 0.071, the layer's base 0.027, the grain-free terrain 0.031)
    const smooth = await shapeTerrain();
    expect(g(heights)).toBeLessThanOrEqual(g(smooth) * 1.05);
    expect(g(terrain)).toBeGreaterThan(2 * g(heights));
    expect(std(ks.map((k) => heights[k]))).toBeGreaterThan(0.005); // still follows the hills: not a plane
  }, 60000);
  it('a new Pixel feature (newHeightLayer) sits on the shape terrain too', async () => {
    const fresh = await newHeightLayer({ widthIn: W, heightIn: H });
    expect(fresh).toMatchObject({ surfaceFlat: 0, surfaceTexture: 0, blend: 'cover' });
    const shape = await shapeTerrain();
    const heights = await build([], { height: [await pixel({ surfaceFlat: fresh.surfaceFlat, surfaceTexture: fresh.surfaceTexture, blend: fresh.blend })] });
    for (const k of insidePixel()) expect(heights[k] - shape[k]).toBeCloseTo(0.2, 2); // the raster is stored as float16
  }, 60000);
});

describe('Flat is ACTUALLY flat', () => {
  it('Vector at 100 %: the top over the layer is one plane (std < 0.001 in) at any Texture, on Add over a plateau too', async () => {
    const ks = inside();
    const terrain = await build([]);
    expect(std(ks.map((k) => terrain[k]))).toBeGreaterThan(0.01); // the ground under it is far from flat
    for (const surfaceTexture of [0, 0.5, 1]) {
      const h = await build([vector('N', rect, 0.1, { surfaceFlat: 1, surfaceTexture })]);
      expect(std(ks.map((k) => h[k])), `texture ${surfaceTexture}`).toBeLessThan(0.001);
    }
    const onPlateau = await build([plateau(), vector('N', rect, 0.1, { surfaceFlat: 1, surfaceTexture: 0 })]);
    expect(std(ks.map((k) => onPlateau[k]))).toBeLessThan(0.001);
  }, 60000);
  it('where the flat top sits: the mean of the surface under the layer (shape only here) + its height + its Z offset', async () => {
    const shape = await shapeTerrain();
    const painted = []; field((x, y) => (rect(x, y) ? 1 : 0)).forEach((v, k) => { if (v > 0) painted.push(k); });
    const mean = painted.reduce((a, k) => a + shape[k], 0) / painted.length;
    const h = await build([vector('N', rect, 0.1, { surfaceFlat: 1, surfaceTexture: 0, zOffset: 0.05 })]);
    for (const k of inside()) expect(h[k]).toBeCloseTo(mean + 0.1 + 0.05, 4);
  }, 60000);
  it('the old Flat (suppression 1, no fields) was NOT flat: a smoothed copy of the terrain, its hills left in', async () => {
    const old = await build([vector('N', rect, 0.1, { suppression: 1 })]);
    expect(std(inside().map((k) => old[k]))).toBeGreaterThan(0.005);
  }, 60000);
  it('Pixel at 100 %: its top is one plane (std < 0.001 in)', async () => {
    const h = await build([], { height: [await pixel({ surfaceFlat: 1, surfaceTexture: 0, blend: 'cover' })] });
    const ks = insidePixel();
    expect(std(ks.map((k) => h[k]))).toBeLessThan(0.001);
  }, 60000);
  it('50 % is halfway between following and the plane, point by point', async () => {
    const at = async (f) => build([vector('N', rect, 0.1, { surfaceFlat: f, surfaceTexture: 0 })]);
    const a = await at(0), b = await at(0.5), c = await at(1);
    expect(Math.max(...inside().map((k) => Math.abs(a[k] - c[k])))).toBeGreaterThan(0.01); // the two ends differ
    for (const k of inside()) expect(b[k]).toBeCloseTo((a[k] + c[k]) / 2, 5);
  }, 60000);
});

describe('Texture 100 % = today\'s Organic; between = part of the texture', () => {
  it('Texture 50 % is halfway between the shape and the full texture, point by point', async () => {
    const at = async (t) => build([vector('N', rect, 0.1, { surfaceFlat: 0, surfaceTexture: t })]);
    const a = await at(0), b = await at(0.5), c = await at(1);
    expect(Math.max(...inside().map((k) => Math.abs(a[k] - c[k])))).toBeGreaterThan(0.01);
    for (const k of inside()) expect(b[k]).toBeCloseTo((a[k] + c[k]) / 2, 5);
  }, 60000);
  it('Vector: Organic 0 % + Texture 100 % builds byte for byte as a saved Organic layer (suppression 0), whatever its old suppression', async () => {
    const organic = await build([plateau(), vector('N', rect, 0.1)]);
    expect(sha(await build([plateau(), vector('N', rect, 0.1, { surfaceFlat: 0, surfaceTexture: 1 })]))).toBe(sha(organic));
    expect(sha(await build([plateau(), vector('N', rect, 0.1, { suppression: 0.15, surfaceFlat: 0, surfaceTexture: 1 })]))).toBe(sha(organic));
  }, 60000);
  it('Pixel: Organic 0 % + Texture 100 % builds byte for byte as a saved one', async () => {
    const before = await build([], { height: [await pixel()] });
    expect(sha(await build([], { height: [await pixel({ surfaceFlat: 0, surfaceTexture: 1 })] }))).toBe(sha(before));
  }, 60000);
});

describe('saved boards keep their look (no fields = as before)', () => {
  // measured on origin/texture-cover-choice 3870cd27, before the Follow fields
  it('a saved Vector board, Organic (suppression 0) over a plateau', async () => {
    expect(sha(await build([plateau(), vector('N', rect, 0.1, { suppression: 0 })]))).toBe(SAVED.vectorOrganic);
  }, 60000);
  it('a saved Vector board, Flat (suppression 1) over a plateau', async () => {
    expect(sha(await build([plateau(), vector('N', rect, 0.1, { suppression: 1 })]))).toBe(SAVED.vectorFlat);
  }, 60000);
  it('a saved Pixel board (no blend, no Follow fields) over a Vector plateau', async () => {
    expect(sha(await build([plateau()], { height: [await pixel()] }))).toBe(SAVED.pixel);
  }, 60000);
});

describe('the fields: made on a NEW layer, saved, undone, declared', () => {
  it('addLayer: a Vector / Lattice layer gets Organic 0 % + Texture 0 %; a brick layer does not', () => {
    const ed = { _layers: [], _activeLayer: null, _notifyChange() {} };
    expect(addLayer(ed, { skipUndo: true })).toMatchObject({ surfaceFlat: 0, surfaceTexture: 0 });
    expect(addLayer(ed, { ...LATTICE_KIND_LAYER_DEFAULTS.rails, skipUndo: true })).toMatchObject({ surfaceFlat: 0, surfaceTexture: 0 });
    const wall = addLayer(ed, { name: 'Wall', brickKind: 'wall', skipUndo: true });
    expect('surfaceFlat' in wall || 'surfaceTexture' in wall).toBe(false);
  });
  it('saved with the drawing, undone like the other stamp settings', () => {
    for (const f of ['surfaceFlat', 'surfaceTexture']) expect(LAYER_TOOLING_FIELDS).toContain(f);
    const layers = [{ id: 'a', depth: 0.25, surfaceFlat: 0.4, surfaceTexture: 0 }];
    restoreLayerTooling(layers, [{ id: 'a', depth: 0.25 }]);
    expect(layers[0]).not.toHaveProperty('surfaceFlat');
    expect(layers[0]).not.toHaveProperty('surfaceTexture');
    const ed = { _draw: {}, _sketchLayer: { node: { innerHTML: '' } }, _mW: 5, _mH: 6, _activeLayer: '0',
      _layers: [{ id: '0', name: 'A', visible: true, carve: true, surfaceFlat: 0.4, surfaceTexture: 0 }, { id: '1', name: 'B', visible: true, carve: true }] };
    const svg = save(ed);
    const attr = /data-editor-layers='([^']*)'/.exec(svg) || /data-editor-layers="([^"]*)"/.exec(svg);
    const roster = decodeLayersAttr(attr[1]);
    expect(roster[0]).toMatchObject({ surfaceFlat: 0.4, surfaceTexture: 0 });
    expect('surfaceFlat' in roster[1] || 'surfaceTexture' in roster[1]).toBe(false);
  });
  it('MIGRATIONS declares the new-layer default and writes nothing on a saved board', () => {
    const m = MIGRATIONS.find((x) => x.id === 'layer-surface-follow-new');
    expect(m).toBeTruthy();
    const p = { heightLayers: [{ id: 'h' }], editorSvg: '<svg/>' }, before = JSON.stringify(p);
    if (m.when(p)) m.apply(p);
    expect(JSON.stringify(p)).toBe(before);
  });
});

const SAVED = { vectorOrganic: '24391c130740275d', vectorFlat: '5227fc0783f354c3', pixel: '67a8b3057143b946' }; // origin/texture-cover-choice 3870cd27

// TEXTURE INTERSECT (texture-cover-choice, owner 2026-12-27: Anatomy / Plant "Over features below" = Intersect): the features
// are stamped on the CLEAN surface (no Anatomy) and then meet the textured one (raised: max). A layer's Organic <-> Flat +
// Texture works on the surface it is stamped on, so with a relief taller than the texture it shows exactly as on Cover.
describe('with Anatomy on Intersect (core/engine/texture-intersect.js)', () => {
  const ANAT = () => Object.assign(P, { anatomy: 'gaunt' });
  it('100 % Flat still lays ONE level top; Texture 0 % the same clean shape as on Cover', async () => {
    ANAT();
    const flat = (over) => { if (over) P.anatomyOver = over; else delete P.anatomyOver; return build([vector('L', rect, 0.5, { surfaceFlat: 1, surfaceTexture: 0 })]); };
    const hc = await flat('cover'), hi = await flat('intersect');
    const ks = inside();
    expect(std(ks.map((k) => hi[k]))).toBeLessThan(0.001); // still exactly flat
    for (const k of ks) expect(hi[k]).toBeCloseTo(hc[k], 4); // the same plane: the shape has every texture off on both
    const shaped = (over) => { P.anatomyOver = over; return build([vector('L', rect, 0.5, { surfaceFlat: 0, surfaceTexture: 0 })]); };
    const sc = await shaped('cover'), si = await shaped('intersect');
    for (const k of ks) expect(si[k]).toBeCloseTo(sc[k], 4);
    // and Intersect really is on: at Texture 100 % the Anatomy rides the layer on Cover, not on Intersect
    const full = (over) => { P.anatomyOver = over; return build([vector('L', rect, 0.5, { surfaceFlat: 0, surfaceTexture: 1 })]); };
    const fc = await full('cover'), fi = await full('intersect');
    expect(Math.max(...ks.map((k) => Math.abs(fc[k] - fi[k])))).toBeGreaterThan(0.001);
  });
});
