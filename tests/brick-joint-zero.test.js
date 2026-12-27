/**
 * Joint width 0 (Fred 2026-12-27: ALLOWED -- the bricks touch, no grout; no minimum, no clamp). It froze the page (the
 * Bricks UX audit): two scans stepped by a share of the joint and never advanced at 0 -- core/bricks/tip-fill.js lobeTips
 * (h += J / 4: every framed lay) and layouts/fieldstone.js's corner pocket scan (sampleStep = grout / 4: a stone frame
 * ring). Both now step by library.js jointYardstickIn (the joint itself when > 0, so every board with a joint lays
 * byte-identical; at 0 the set's declared joint). Pinned here: the lays finish (in a worker, so a freeze fails the test
 * instead of hanging the run), the bricks tile the board with no gap, 0 reaches the engine through the app's own lay
 * input, and the 3D height mask (what the board carves) has a brick under every point of a joint-0 wall.
 */
import { describe, it, expect, vi } from 'vitest';
import { Worker } from 'node:worker_threads';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));

import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { signedArea } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { brickLayInput, buildRibbonPrimitives, frameBandsOf, BRICK_GEN_ATTR } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { rectToPrimitives } from '../bspline-frame-builder/b-spline-gen/html/core/inset-window.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

// a file: URL from the repo root (vitest's cwd; under happy-dom import.meta.url is http:, which a worker cannot import)
const BRICKS_URL = `${pathToFileURL(resolve('bspline-frame-builder/b-spline-gen/html/core/bricks')).href}/`;
const FREEZE_MS = 20000; // each case lays in well under a second; the frozen scan never returns

/** The engine lays at joint 0 in a worker thread: { results } or { frozen: true } past FREEZE_MS (the worker killed). */
function layInWorker() {
  const code = `
    const { parentPort, workerData } = require('node:worker_threads');
    (async () => {
      const { generateBricks } = await import(workerData + 'engine.js');
      const { BRICK_SETS, FRAME_PRESETS } = await import(workerData + 'library.js');
      const { signedArea } = await import(workerData + 'geometry.js');
      const board = [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 12 }, { x: 0, y: 12 }];
      const primitives = board.map((p, i) => ({ type: 'line', p0: p, p1: board[(i + 1) % 4] }));
      const area = (l) => l.reduce((s, b) => s + Math.abs(signedArea(b.polygon)), 0);
      const out = {};
      for (const [name, setId, preset] of [['wall', 1, 'none'], ['frame', 1, 'single_soldier'], ['threeBand', 4, 'three_band'], ['stoneFrame', 3, 'single_soldier']]) {
        const S = BRICK_SETS.find((s) => s.id === setId), set = { ...S, grout: { ...S.grout, widthIn: 0 } };
        const r = generateBricks({ boardOutline: board, set, seed: 1, frame: { primitives, bands: FRAME_PRESETS[preset] } });
        out[name] = { wall: r.bricks.length, frame: r.frameBricks.length, cover: (area(r.bricks) + area(r.frameBricks)) / 108 };
      }
      parentPort.postMessage(out);
    })().catch((e) => parentPort.postMessage({ error: String(e && e.stack || e) }));`;
  return new Promise((resolve) => {
    const w = new Worker(code, { eval: true, workerData: BRICKS_URL });
    const timer = setTimeout(() => { w.terminate(); resolve({ frozen: true }); }, FREEZE_MS);
    w.once('message', (m) => { clearTimeout(timer); w.terminate(); resolve(m.error ? { error: m.error } : { results: m }); });
    w.once('error', (e) => { clearTimeout(timer); resolve({ error: String(e) }); });
  });
}

const laid = { ok: false };
const needsLay = () => { if (!laid.ok) throw new Error('the joint-0 lay froze (first test): not laid in-process, it would hang the run'); };
const area = (list) => list.reduce((s, b) => s + Math.abs(signedArea(b.polygon)), 0);

describe('joint width 0: the bricks touch, no grout', () => {
  it('the wall, a framed lay, a three-band frame and a stone frame ring all finish at joint 0, tiling the board', async () => {
    const r = await layInWorker();
    expect(r.frozen ? `froze: no answer in ${FREEZE_MS} ms` : r.error || 'laid').toBe('laid');
    const { wall, frame, threeBand, stoneFrame } = r.results;
    // brick sets: the pieces cover the board exactly (no joint anywhere, no overlap)
    for (const c of [wall, frame, threeBand]) expect(Math.abs(c.cover - 1)).toBeLessThan(1e-4);
    expect(frame.frame).toBeGreaterThan(0);
    expect(threeBand.frame).toBeGreaterThan(frame.frame);
    // the stone set's pieces are rounded at their corners: nearly all of the board, never over it
    expect(stoneFrame.frame).toBeGreaterThan(0);
    expect(stoneFrame.cover).toBeGreaterThan(0.98);
    expect(stoneFrame.cover).toBeLessThanOrEqual(1 + 1e-4);
    laid.ok = true;
  });

  it('through the app\'s own lay input: 0 reaches the engine for the wall and the frame, and they tile the board', () => {
    needsLay();
    const W = 7, H = 9, s = { ...JSON.parse(JSON.stringify(P.brickSettings)), pattern: 'stretcher', frameBandPreset: 'single_soldier', frameBandPatterns: [],
      setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, sizeByElement: { wall: 1, frame: 1, brush: null }, suppression: 0,
      groutByElement: { wall: 0, frame: 0, brush: null } };
    const geom = { primitives: buildRibbonPrimitives(rectToPrimitives({ x1: 0, y1: 0, x2: W, y2: H })), bands: frameBandsOf(s) };
    const input = brickLayInput({ _mW: W, _mH: H }, s, geom);
    expect([input.set.grout.widthIn, input.frame.set.grout.widthIn]).toEqual([0, 0]);
    const r = generateBricks(input);
    expect(r.frameBricks.length).toBeGreaterThan(0);
    expect(Math.abs((area(r.bricks) + area(r.frameBricks)) / (W * H) - 1)).toBeLessThan(1e-4);
  });

  it('the 3D height mask has a brick under every point of a joint-0 wall (the joint-0.034 wall leaves its joints)', async () => {
    needsLay();
    const W = 4, H = 6, NX = 81, NZ = 121;
    const board = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
    const shareOnBrick = async (gw) => {
      const set = { ...(await import('../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js')).BRICK_SETS[0] };
      const r = generateBricks({ boardOutline: board, set: { ...set, grout: { ...set.grout, widthIn: gw } }, seed: 1, suppression: 0 });
      const root = document.createElement('div');
      r.bricks.forEach((b, k) => {
        const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
        for (const [a, v] of [['data-layer', 'L'], [BRICK_GEN_ATTR, '1'], ['data-brick', 'wall'], ['data-brick-set', '1'], ['data-brick-seed', '1'], ['data-brick-id', `p${k}`]]) poly.setAttribute(a, v);
        root.appendChild(poly);
      });
      document.body.appendChild(root);
      const m = await rasterizeBrickHeightMask({ _sketchLayer: { node: root } }, { id: 'L' }, NX, NZ, W, H, { topMode: 'flat' });
      root.remove();
      let on = 0, n = 0;
      for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) { n++; if (m.flatTop.brickOf[j * NX + i] >= 0) on++; } // the board's edge row aside
      return on / n;
    };
    const zero = await shareOnBrick(0), withJoint = await shareOnBrick(0.034);
    expect(zero).toBe(1);
    expect(withJoint).toBeLessThan(0.95);
  });
});
