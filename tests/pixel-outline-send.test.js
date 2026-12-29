/**
 * Fred 2026-12-28: "add outline of pixels as sketches to a send" -- the Pixel twin of tests/mesh-outline-send.test.js: stamp.pixelOutlines,
 * one row per visible Pixel layer, its PAINTED pixels as closed loops (a hole stays a hole). Was: "send each Mesh's outline to Fusion so CAM can run a fine finishing pass on just that area".
 * The Send (main/export-flow.js) carries `stamp.meshOutlines` = [{ id, name, svg }]: one row per visible Mesh, its footprint
 * (the stamp's own coverage, core/stl/footprint.js) as closed loops in board inches, clipped to the board and to the frame's
 * panel loop. The add-in makes each row the sketch "Mesh outline · <name>" (b-spline-gen.py _apply_mesh_outline_sketches).
 * No Mesh / an append / no Stamped body: the field is left out (the payload of before).
 * Real shapes: the real rebuild builds the passes from a real STL record; the real onFusionApply builds the payload; only
 * the bridge's transfer is captured (tests/send-stamped-relief.test.js's harness).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const sent = [];
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/fusion-bridge.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    sendFusionPayloadChunked: vi.fn(async (payload) => { sent.push(payload); }),
    startFusionPolling: vi.fn(), stopFusionPolling: vi.fn(), setFusionActionState: vi.fn(),
    fusionActionButton: () => null, setFusionStatus: vi.fn(),
  };
});

import { P, setIsFusionMode } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { createStlLayer, _resetStlCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import { OUTLINE_SOURCES } from '../bspline-frame-builder/b-spline-gen/html/core/stl/footprint.js';
import { encodeRaster, _resetRasterCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { normaliseHeightLayer, _resetHeightCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { onFusionApply, fusionPixelOutlines, PIXEL_OUTLINES_KEY, MESH_OUTLINES_KEY } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { currentFrameSolidSpec } from '../bspline-frame-builder/b-spline-gen/html/main/frame-panel.js';
import { frameLoopsWorld, pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';

const tri = (a, b, c) => [...a, ...b, ...c];
/** A 10 x 10 x 4 pyramid: fitted to half the board's shorter side (core/stl/layer.js fitUnitIn), its base a square. */
function pyramidSoup() {
  const a = [-5, -5, 0], b = [5, -5, 0], c = [5, 5, 0], d = [-5, 5, 0], t = [0, 0, 4];
  return Float32Array.from([tri(a, b, t), tri(b, c, t), tri(c, d, t), tri(d, a, t), tri(a, c, b), tri(a, d, c)].flat());
}

const KEYS = ['widthIn', 'heightIn', 'spacing', 'stlLayers', 'heightLayers', 'thickenEnabled', 'jobTimeline', 'sameAsDisplayResolution',
  'exportOrientation', 'clipToStockTop', 'carveZ', 'layerOrder', 'frame', 'decalEnabled'];
const saved = {};
beforeEach(() => {
  for (const k of KEYS) saved[k] = P[k];
  Object.assign(P, { widthIn: 2, heightIn: 2, spacing: 0.1, stlLayers: [], heightLayers: [], thickenEnabled: false, jobTimeline: null,
    sameAsDisplayResolution: true, exportOrientation: 'z-up', layerOrder: null, frame: null, decalEnabled: false });
  delete P.clipToStockTop;
  sent.length = 0;
  _resetStlCachesForTests();
  _resetRasterCacheForTests(); _resetHeightCachesForTests();
  _forgetHeights();
  window.svgEditor = null;
});
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  setIsFusionMode(false);
  _forgetHeights();
  delete window.svgEditor;
});

function mesh(name, place = {}) {
  const { record } = createStlLayer({ soup: pyramidSoup(), name, board: { widthIn: P.widthIn, heightIn: P.heightIn } });
  return { ...record, ...place };
}
async function send() {
  _forgetHeights();
  await rebuild(null, () => {}, () => {});
  sent.length = 0;
  setIsFusionMode(true);
  onFusionApply(null);
  await vi.waitFor(() => { if (sent.length !== 1) throw new Error('not sent yet'); }, { timeout: 30000, interval: 20 });
  return JSON.parse(sent[0]);
}
/** A row's SVG -> its loops ([[{x, y}]]: one per closed path) and its viewBox. */
function loopsOf(svg) {
  const viewBox = svg.match(/viewBox="([^"]+)"/)[1];
  const loops = [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => {
    expect(m[1].trim().endsWith('Z')).toBe(true); // every loop is closed
    const nums = m[1].replace(/[MLZ]/g, ' ').trim().split(/\s+/).map(Number);
    const pts = [];
    for (let i = 0; i < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] });
    return pts;
  });
  return { viewBox, loops };
}
const ext = (pts) => ({ x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) });


/** A whole-board (2 x 2 in, 100 px/in) Pixel layer painted 0.1 in high on a square 0.4..1.6 in with a 0.6 x 0.6 in hole (editor
 *  y down: the raster's row 0 is the BOTTOM edge). */
async function ringPixel(name, over = {}) {
  const cols = 200, rows = 200, data = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = (c + 0.5) / 100, y = (r + 0.5) / 100; // board-centred layer: u = x - 1, v = y - 1
    const inSq = x >= 0.4 && x <= 1.6 && y >= 0.4 && y <= 1.6, inHole = x >= 0.7 && x <= 1.3 && y >= 0.7 && y <= 1.3;
    if (inSq && !inHole) data[r * cols + c] = 0.1;
  }
  return { ...normaliseHeightLayer({}), id: 'hp' + name, name, sizeIn: { w: 2, h: 2 }, raster: await encodeRaster(data, cols, rows), ...over };
}
async function pixelSend(layers) {
  P.heightLayers = layers;
  _resetHeightCachesForTests();
  return send();
}

describe('Send to Fusion: each visible Pixel layer\'s painted outline rides in stamp.pixelOutlines', () => {
  it('one painted ring: its outer loop and its hole, both closed, at the painted edges; Mesh rows untouched', async () => {
    const px = await ringPixel('Ring');
    P.stlLayers = [mesh('Dome')];
    const p = await pixelSend([px]);
    const rows = p.stamp[PIXEL_OUTLINES_KEY];
    expect(rows.map((r) => [r.id, r.name])).toEqual([[px.id, 'Ring']]);
    const { viewBox, loops } = loopsOf(rows[0].svg);
    expect(viewBox).toBe('0 0 2 2');
    expect(loops).toHaveLength(2); // the outside and the hole
    const sizes = loops.map((l) => ext(l)).sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0));
    for (const [v, want] of [[sizes[0].x0, 0.4], [sizes[0].x1, 1.6], [sizes[0].y0, 0.4], [sizes[0].y1, 1.6]]) expect(Math.abs(v - want)).toBeLessThanOrEqual(0.1);
    for (const [v, want] of [[sizes[1].x0, 0.7], [sizes[1].x1, 1.3], [sizes[1].y0, 0.7], [sizes[1].y1, 1.3]]) expect(Math.abs(v - want)).toBeLessThanOrEqual(0.1);
    expect(p.stamp[MESH_OUTLINES_KEY].map((r) => r.name)).toEqual(['Dome']); // the Mesh row, as before
  }, 60000);

  it('not the patch rectangle: the patch spans the whole board but only the painted ring is outlined', async () => {
    const p = await pixelSend([await ringPixel('Ring')]);
    const all = loopsOf(p.stamp[PIXEL_OUTLINES_KEY][0].svg).loops.flat();
    expect(ext(all).x0).toBeGreaterThan(0.2);
  }, 60000);

  it('a hidden Pixel (eye off, visible:false) sends no row; an unpainted one none; the field is left out with none', async () => {
    const p = await pixelSend([await ringPixel('Off', { visible: false }), await ringPixel('On')]);
    expect(p.stamp[PIXEL_OUTLINES_KEY].map((r) => r.name)).toEqual(['On']);
    const none = await pixelSend([await ringPixel('Off', { visible: false })]);
    expect(PIXEL_OUTLINES_KEY in none.stamp).toBe(false);
    expect(MESH_OUTLINES_KEY in none.stamp).toBe(false);
  }, 60000);

  it('a Mesh-only board carries no pixelOutlines (the payload of before)', async () => {
    P.stlLayers = [mesh('Dome')];
    const p = await pixelSend([]);
    expect(PIXEL_OUTLINES_KEY in p.stamp).toBe(false);
    expect(MESH_OUTLINES_KEY in p.stamp).toBe(true);
  }, 60000);
});

describe('fusionPixelOutlines / OUTLINE_SOURCES', () => {
  const shared = { widthIn: 2, heightIn: 2, nx: 21, nz: 21 };
  const stamped = [{ name: 'Clean' }, { name: 'Stamped' }];
  it('append, no Stamped body, no layers: null', async () => {
    const layers = [await ringPixel('R')];
    expect(fusionPixelOutlines({ shared, stepVariants: stamped, isAppend: true, layers })).toBeNull();
    expect(fusionPixelOutlines({ shared, stepVariants: [{ name: 'Clean' }], layers })).toBeNull();
    expect(fusionPixelOutlines({ shared, stepVariants: stamped, layers: [] })).toBeNull();
  });
  it('the table declares mesh and pixel with their stamp fields', () => {
    expect(OUTLINE_SOURCES.map((o) => [o.type, o.key, o.list])).toEqual([['mesh', 'meshOutlines', 'stlLayers'], ['pixel', 'pixelOutlines', 'heightLayers']]);
  });
});
