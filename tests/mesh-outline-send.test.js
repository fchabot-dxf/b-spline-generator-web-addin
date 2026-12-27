/**
 * Fred 2026-12-27 (approved): "send each Mesh's outline to Fusion so CAM can run a fine finishing pass on just that area".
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
import { footprintLoops } from '../bspline-frame-builder/b-spline-gen/html/core/stl/footprint.js';
import { onFusionApply, fusionMeshOutlines, MESH_OUTLINES_KEY } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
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

describe('Send to Fusion: each visible Mesh\'s outline rides in stamp.meshOutlines', () => {
  it('one Mesh: one row with its id and name, one closed loop round its footprint (board inches); removed: the field is left out', async () => {
    const rec = mesh('Dome');
    P.stlLayers = [rec];
    const p = await send();
    expect(p.stepVariants.map((v) => v.name)).toContain('Stamped');
    const rows = p.stamp[MESH_OUTLINES_KEY];
    expect(rows.map((r) => [r.id, r.name])).toEqual([[rec.id, 'Dome']]);
    const { viewBox, loops } = loopsOf(rows[0].svg);
    expect(viewBox).toBe('0 0 2 2');
    expect(loops).toHaveLength(1);
    // the pyramid's base: 1 in square, centred (fitted to half the 2 in board) -> editor 0.5..1.5, within a grid cell
    const e = ext(loops[0]);
    for (const [v, want] of [[e.x0, 0.5], [e.x1, 1.5], [e.y0, 0.5], [e.y1, 1.5]]) expect(Math.abs(v - want)).toBeLessThanOrEqual(0.1);
    expect(loops[0].length).toBeLessThan(40); // simplified: a square's staircase is not sent point by point

    P.stlLayers = [];
    const none = await send();
    expect(MESH_OUTLINES_KEY in none.stamp).toBe(false); // the payload of before
    expect('brickOutlines' in none.stamp).toBe(true);
  }, 60000);

  it('a hidden Mesh sends no row; two visible ones send one each, in list order', async () => {
    P.stlLayers = [mesh('A', { position: { x: -0.5, y: 0, z: 0 }, scale: 0.5 }), mesh('Off', { enabled: false }), mesh('B', { position: { x: 0.5, y: 0, z: 0 }, scale: 0.5 })];
    const p = await send();
    expect(p.stamp[MESH_OUTLINES_KEY].map((r) => r.name)).toEqual(['A', 'B']);
    const a = ext(loopsOf(p.stamp[MESH_OUTLINES_KEY][0].svg).loops[0]);
    const b = ext(loopsOf(p.stamp[MESH_OUTLINES_KEY][1].svg).loops[0]);
    expect(a.x1).toBeLessThan(b.x0); // A left of B, as placed
  }, 60000);

  it('clipped to the board: a Mesh hanging past the right edge stops at x = W', async () => {
    P.stlLayers = [mesh('Edge', { position: { x: 0.8, y: 0, z: 0 } })]; // base 1.3..2.3 in editor x on a 2 in board
    const p = await send();
    const { loops } = loopsOf(p.stamp[MESH_OUTLINES_KEY][0].svg);
    const e = ext(loops.flat());
    expect(e.x1).toBe(2);
    expect(Math.abs(e.x0 - 1.3)).toBeLessThanOrEqual(0.1);
    for (const q of loops.flat()) { expect(q.x).toBeGreaterThanOrEqual(0); expect(q.x).toBeLessThanOrEqual(2); expect(q.y).toBeGreaterThanOrEqual(0); expect(q.y).toBeLessThanOrEqual(2); }
  }, 60000);

  it('clipped to the frame: template_20 on a 4 x 6 board: a Mesh past its left side stops at the panel loop', async () => {
    Object.assign(P, { widthIn: 4, heightIn: 6, frame: { templateId: 'template_20' } });
    P.stlLayers = [mesh('Left', { position: { x: -1.9, y: 0, z: 0 } })]; // base -2.9..-0.9 world = editor -0.9..1.1 (uncut)
    const p = await send();
    const { loops } = loopsOf(p.stamp[MESH_OUTLINES_KEY][0].svg);
    const pts = loops.flat().map((q) => ({ x: q.x - 2, y: 3 - q.y })); // editor -> world (frame-mesh.js toWorld)
    const panel = frameLoopsWorld(currentFrameSolidSpec(4, 6), { W: 4, H: 6, nx: 41, nz: 61 }).panel;
    const cell = 0.1;
    const near = (q) => pointInPolygon(q.x, q.y, panel) || panel.some((a, i) => {
      const b = panel[(i + 1) % panel.length], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L));
      return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy) <= cell;
    });
    for (const q of pts) expect(near(q)).toBe(true); // nothing past the panel loop (but the trace's half cell)
    // the left side: the panel loop's own leftmost x over the Mesh's rows (world y -1..1), not the board edge
    const side = Math.min(...panel.filter((q) => Math.abs(q.y) <= 1).map((q) => q.x));
    expect(side).toBeGreaterThan(-2 + 0.2); // the frame really cuts inside the board here
    expect(Math.abs(ext(pts).x0 - side)).toBeLessThanOrEqual(cell);
    expect(Math.abs(ext(pts).x1 - -0.9)).toBeLessThanOrEqual(cell); // the right side: the Mesh's own edge
  }, 60000);
});

describe('fusionMeshOutlines: when the field is left out', () => {
  const shared = { widthIn: 2, heightIn: 2, nx: 21, nz: 21 };
  const stamped = [{ name: 'Clean' }, { name: 'Stamped' }];
  it('an append, no Stamped body, no Mesh: null; a Mesh and a Stamped body: its row', () => {
    const layers = [mesh('M')];
    expect(fusionMeshOutlines({ shared, stepVariants: stamped, isAppend: true, layers })).toBeNull();
    expect(fusionMeshOutlines({ shared, stepVariants: [{ name: 'Clean' }], layers })).toBeNull();
    expect(fusionMeshOutlines({ shared, stepVariants: stamped, layers: [] })).toBeNull();
    expect(fusionMeshOutlines({ shared, stepVariants: stamped, layers: [mesh('Gone', { position: { x: 9, y: 9, z: 0 } })] })).toBeNull(); // off the board
    expect(fusionMeshOutlines({ shared, stepVariants: stamped, layers }).map((r) => r.name)).toEqual(['M']);
  });
});

describe('footprintLoops (core/stl/footprint.js)', () => {
  const grid = { nx: 11, nz: 11, widthIn: 1, heightIn: 1 };
  const at = (fn) => { const c = new Uint8Array(121); for (let j = 0; j < 11; j++) for (let i = 0; i < 11; i++) c[j * 11 + i] = fn(i, j) ? 1 : 0; return c; };
  it('a ring: two closed loops (its outside and its hole); grid row 0 is the BOTTOM of the board (editor y = H)', () => {
    const ring = at((i, j) => i >= 2 && i <= 8 && j >= 2 && j <= 8 && !(i >= 4 && i <= 6 && j >= 4 && j <= 6));
    const loops = footprintLoops(ring, grid);
    expect(loops).toHaveLength(2);
    const bottom = footprintLoops(at((i, j) => j <= 1 && i >= 4 && i <= 6), grid);
    expect(bottom).toHaveLength(1);
    expect(ext(bottom[0]).y1).toBe(1); // the bottom rows sit at the board's bottom edge (editor y down), clamped to H
  });
  it('the clip polygon (scene x / y) and the window hole drop the points outside / inside them', () => {
    const all = at(() => true);
    const left = footprintLoops(all, grid, { clipPoly: [{ x: -1, y: -1 }, { x: 0.01, y: -1 }, { x: 0.01, y: 1 }, { x: -1, y: 1 }] });
    expect(left).toHaveLength(1);
    expect(Math.abs(ext(left[0]).x1 - 0.55)).toBeLessThanOrEqual(1e-9); // the last kept column x = 0.5, the trace half a cell past
    const holed = footprintLoops(all, grid, { hole: { x1: -0.21, x2: 0.21, y1: -0.21, y2: 0.21 } });
    expect(holed).toHaveLength(2);
  });
});
