/**
 * BRICKS SPEED (Fred 2026-12-28, "start speed"; MEASURED on the phone rig, 390 px, CPU x4, a fresh board + Bricks): every brick
 * tap re-ran the terrain, re-made the Wall's height mask (a new object, so the 3D rebuilt in full even for a colour pick:
 * 1.5-1.9 s) and smoothed the same terrain twice. Each reuse below is byte-identical by construction -- the same exact inputs
 * give a copy of the same output -- and these tests hold it to that: the reused result equals a fresh one bit for bit, it is
 * reused only while every input is the same, and nothing a build reads after the heights reads the keys the digest leaves to
 * the masks.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const terrainCalls = vi.hoisted(() => ({ n: 0 }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/terrain.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, generateHeightmap: (...a) => { terrainCalls.n++; return actual.generateHeightmap(...a); } };
});
const smoothCalls = vi.hoisted(() => ({ n: 0 }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/gaussian.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, gaussianSmooth: (...a) => { smoothCalls.n++; return actual.gaussianSmooth(...a); } };
});
const settled = vi.hoisted(() => ({ v: true }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
  setDetailSettled: vi.fn(() => settled.v),
}));

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { gaussianSmooth } from '../bspline-frame-builder/b-spline-gen/html/core/gaussian.js';
import {
  generateTerrainReusing, terrainParams, _forgetHeights, rebuildInputDigest, BUILD_VIA_MASKS_KEYS,
} from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { smoothReusing, _forgetSmoothMemo } from '../bspline-frame-builder/b-spline-gen/html/core/engine/apply-stamp-layers.js';
import { noteLayerFootprint, footprintRevision, _resetFootprintStoreForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/footprint-store.js';
import { rasterizeBrickHeightMask, brickHeightMaskKey, brickHeightMaskText, LIVE_BRICK_ATTRS } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { BRICK_GEN_ATTR, BRICK_ATTR, BRICK_TOP_FLAT_ATTR, BRICK_JOIN_RAISED_ATTR, buildRibbonPrimitives } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { ACCENT_MARK_ATTR } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { BRICK_SETS, FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { rectToPrimitives } from '../bspline-frame-builder/b-spline-gen/html/core/inset-window.js';
import { clipPanelToOutline, _forgetClipPlans } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';

const HTML = path.resolve(process.cwd(), 'bspline-frame-builder/b-spline-gen/html');
const bits = (a) => new Uint32Array(a.buffer, a.byteOffset, a.length);
const sameBits = (a, b) => a.length === b.length && bits(a).every((w, k) => w === bits(b)[k]);
const saved = {};
const setP = (k, v) => { if (!(k in saved)) saved[k] = structuredClone(P[k]); P[k] = v; };
afterEach(() => { for (const [k, v] of Object.entries(saved)) { P[k] = v; delete saved[k]; } window.svgEditor = undefined; });

describe('the terrain is reused while its params are the same (generateTerrainReusing)', () => {
  beforeEach(() => { _forgetHeights(); terrainCalls.n = 0; });

  it('a second call with the same params: no new terrain, a copy bit-identical to a fresh generateHeightmap', () => {
    const params = terrainParams(41, 53);
    const a = generateTerrainReusing(params);
    const b = generateTerrainReusing(terrainParams(41, 53));
    expect(terrainCalls.n).toBe(1);
    const fresh = generateHeightmap(terrainParams(41, 53), { mask: null }).heights;
    expect(sameBits(a.heights, fresh)).toBe(true);
    expect(sameBits(b.heights, fresh)).toBe(true);
    expect(b.heights).not.toBe(a.heights); // a copy: a caller writing into its terrain never reaches the next
    b.heights[3] += 1;
    expect(sameBits(generateTerrainReusing(terrainParams(41, 53)).heights, fresh)).toBe(true);
  });

  it('any terrain input changed (the seed, the grid, a nested shape value) makes a new one; a display-only key does not', () => {
    generateTerrainReusing(terrainParams(41, 53));
    setP('showMesh', !P.showMesh); // HEIGHTS_INERT: never read by the terrain
    generateTerrainReusing(terrainParams(41, 53));
    expect(terrainCalls.n).toBe(1);
    setP('seed', (P.seed || 0) + 7);
    const t = generateTerrainReusing(terrainParams(41, 53));
    expect(terrainCalls.n).toBe(2);
    expect(sameBits(t.heights, generateHeightmap(terrainParams(41, 53), { mask: null }).heights)).toBe(true);
    generateTerrainReusing(terrainParams(41, 54));
    expect(terrainCalls.n).toBe(4); // (the line above counted the fresh comparison)
  });

  it('-0 and 0 are different inputs (JSON would merge them)', () => {
    const p = terrainParams(21, 21);
    generateTerrainReusing({ ...p, edgeMargin: 0 });
    generateTerrainReusing({ ...p, edgeMargin: -0 });
    expect(terrainCalls.n).toBe(2);
  });
});

describe('a smoothing of the same grid is reused (smoothReusing)', () => {
  beforeEach(() => { _forgetSmoothMemo(); smoothCalls.n = 0; });

  it('the same bits + sigma: one gaussianSmooth, bit-identical copies; one changed value: smoothed again', () => {
    const g = Float32Array.from({ length: 30 * 20 }, (_, k) => Math.sin(k * 0.37) * 0.2);
    const fresh = gaussianSmooth(g, 30, 20, 2.5); smoothCalls.n = 0;
    const a = smoothReusing(g, 30, 20, 2.5), b = smoothReusing(Float32Array.from(g), 30, 20, 2.5);
    expect(smoothCalls.n).toBe(1);
    expect(sameBits(a, fresh) && sameBits(b, fresh)).toBe(true);
    expect(b).not.toBe(a);
    smoothReusing(g, 30, 20, 3); // another sigma
    expect(smoothCalls.n).toBe(2);
    g[17] += 1e-7; // one value moved, in place
    expect(sameBits(smoothReusing(g, 30, 20, 2.5), gaussianSmooth(g, 30, 20, 2.5))).toBe(true);
    expect(smoothCalls.n).toBe(4);
  });
});

describe('the build digest leaves the brick settings and the drawing to the masks (BUILD_VIA_MASKS_KEYS)', () => {
  it('a brick colour pick (brickSettings + editorSvg rewritten, the masks the same objects) builds nothing', () => {
    const mask = { body: new Float32Array(4) };
    window.svgEditor = { _layers: [{ id: '0', carve: true, _brickMask: mask, _brickDepth: 0.25 }] };
    const d0 = rebuildInputDigest(null, 10, 10);
    setP('brickSettings', { ...P.brickSettings, brickColor: 'charcoal' });
    setP('editorSvg', `${P.editorSvg || ''}<!-- colour -->`);
    expect(rebuildInputDigest(null, 10, 10)).toBe(d0);
    window.svgEditor._layers[0]._brickMask = { body: new Float32Array(4) }; // a change the heights see: a new mask
    expect(rebuildInputDigest(null, 10, 10)).not.toBe(d0);
  });

  it('every such key is a real P key, and no code after the heights stage reads one (the thicken, the preview, the top view, the ghosts)', () => {
    for (const k of BUILD_VIA_MASKS_KEYS) expect(k in DEFAULT, k).toBe(true);
    const dir = (d) => readdirSync(path.join(HTML, d)).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`);
    const files = ['core/engine/build-thicken-data.js', ...dir('core/preview'), 'core/render-topview.js', 'core/fusion-bridge.js',
      'core/thicken.js', 'core/sculpt.js', ...dir('core/stl')];
    for (const f of files) {
      const src = readFileSync(path.join(HTML, f), 'utf8');
      for (const k of BUILD_VIA_MASKS_KEYS) expect(src.includes(k), `${f} reads ${k}`).toBe(false);
    }
  });
});

describe('the selection outline: a kept mask notes no new footprint revision', () => {
  it('the same arrays again: the revision stays; a new array: it moves', () => {
    _resetFootprintStoreForTests();
    const m = { isStamped: new Uint8Array(12).fill(1) };
    noteLayerFootprint('L', 4, 3, [m, null]);
    const r = footprintRevision();
    noteLayerFootprint('L', 4, 3, [m, null]);
    expect(footprintRevision()).toBe(r);
    noteLayerFootprint('L', 4, 3, [{ isStamped: new Uint8Array(12).fill(1) }, null]);
    expect(footprintRevision()).toBe(r + 1);
  });
});

// the Wall + a motif frame laid by the engine, written as the editor draws it (tests/brick-mask-pieces-pin.test.js's fixture)
const W = 7, H = 10, SET = BRICK_SETS[0];
function laidFixture() {
  const r = generateBricks({ boardOutline: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], set: SET, seed: 1, scale: 1.25 / SET.brickLengthIn,
    suppression: 0, clumping: 0, frame: { primitives: buildRibbonPrimitives(rectToPrimitives({ x1: 0, y1: 0, x2: W, y2: H })), bands: FRAME_PRESETS.zigzag_band } });
  const root = document.createElement('div');
  r.frameBricks.forEach((b, k) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    poly.setAttribute('data-layer', 'L');
    poly.setAttribute(BRICK_GEN_ATTR, '1');
    poly.setAttribute('data-brick', 'frame');
    poly.setAttribute('data-brick-set', '1');
    poly.setAttribute('data-brick-seed', '1');
    poly.setAttribute('data-brick-id', `p${k}`);
    poly.setAttribute('data-brick-height-offset', String(b.heightOffset || 0));
    root.appendChild(poly);
  });
  document.body.appendChild(root);
  return { root, editor: { _sketchLayer: { node: root } }, cleanup: () => root.remove() };
}
const maskBits = (m) => ['body', 'fillet', 'isStamped'].map((k) => Array.from(m[k] || []).join(',')).join('|');

describe('a brick height mask is kept only while its key is the same (brickHeightMaskKey)', () => {
  afterEach(() => { settled.v = true; });

  it('the same drawing and options: the same key and the same raster; any piece attribute, the depth, the grid or an option: a new key', async () => {
    const f = laidFixture();
    const layer = { id: 'L', depth: 0.25 }, opts = { topMode: 'flat' };
    const k0 = brickHeightMaskKey(f.editor, layer, 41, 57, W, H, opts);
    expect(brickHeightMaskKey(f.editor, { ...layer }, 41, 57, W, H, { ...opts })).toBe(k0);
    const m0 = await rasterizeBrickHeightMask(f.editor, layer, 41, 57, W, H, opts);
    const m1 = await rasterizeBrickHeightMask(f.editor, layer, 41, 57, W, H, opts);
    expect(maskBits(m1)).toBe(maskBits(m0)); // the raster is a function of the key's inputs
    expect(brickHeightMaskKey(f.editor, { ...layer, depth: 0.3 }, 41, 57, W, H, opts)).not.toBe(k0);
    expect(brickHeightMaskKey(f.editor, layer, 41, 58, W, H, opts)).not.toBe(k0);
    expect(brickHeightMaskKey(f.editor, layer, 41, 57, W, H, { ...opts, topMode: 'domed' })).not.toBe(k0);
    const piece = f.root.children[3];
    for (const a of LIVE_BRICK_ATTRS) {
      const was = piece.getAttribute(a);
      piece.setAttribute(a, `${was ?? ''}x`);
      expect(brickHeightMaskKey(f.editor, layer, 41, 57, W, H, opts), a).not.toBe(k0);
      if (was === null) piece.removeAttribute(a); else piece.setAttribute(a, was);
    }
    expect(brickHeightMaskKey(f.editor, layer, 41, 57, W, H, opts)).toBe(k0);
    f.cleanup();
  });

  it('no key while a set\'s photo detail is still loading (that raster is made again, as before)', () => {
    const f = laidFixture();
    const settledText = brickHeightMaskKey(f.editor, { id: 'L', depth: 0.25 }, 41, 57, W, H, {});
    settled.v = false;
    expect(brickHeightMaskKey(f.editor, { id: 'L', depth: 0.25 }, 41, 57, W, H, {})).toBe(null);
    // the same text, marked unsettled: main/stamp-mask-manager.js keys that raster once the detail settles, if it reads the same
    expect(brickHeightMaskText(f.editor, { id: 'L', depth: 0.25 }, 41, 57, W, H, {})).toEqual({ text: settledText, settled: false });
    f.cleanup();
  });

  it('LIVE_BRICK_ATTRS names every attribute the raster reads off a piece', () => {
    const src = readFileSync(path.join(HTML, 'editor/editor-brick-height-mask.js'), 'utf8');
    const consts = { BRICK_ATTR, BRICK_TOP_FLAT_ATTR, BRICK_JOIN_RAISED_ATTR, ACCENT_MARK_ATTR };
    const read = new Set();
    for (const [, arg] of src.matchAll(/\.(?:getAttribute|hasAttribute)\(([^)]+)\)/g)) {
      const a = arg.trim();
      if (a === 'a') continue; // brickHeightMaskKey's own loop over LIVE_BRICK_ATTRS
      read.add(/^['"]/.test(a) ? a.slice(1, -1) : consts[a] ?? `unknown:${a}`);
    }
    expect(read.size).toBeGreaterThan(10);
    for (const a of read) expect(LIVE_BRICK_ATTRS, a).toContain(a);
  });
});

// a 31 x 23 panel grid (two triangles a cell, as the preview draws it) and a wavy outline crossing it everywhere
function panelGrid(zOf) {
  const nx = 31, nz = 23, pos = [], col = [], index = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = -3 + (6 * i) / (nx - 1), y = -2 + (4 * j) / (nz - 1);
    pos.push(x, y, zOf(x, y)); col.push(Math.abs(Math.sin(x)), Math.abs(Math.cos(y)), zOf(x, y) * 0.5);
  }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    index.push(a, b, d, a, d, c);
  }
  return { pos: Float32Array.from(pos), index, attrs: { color: { array: Float32Array.from(col), itemSize: 3 } } };
}
const outline = Array.from({ length: 97 }, (_, k) => {
  const a = (2 * Math.PI * k) / 97, r = 1.7 + 0.25 * Math.sin(5 * a);
  return { x: 1.4 * r * Math.cos(a), y: r * Math.sin(a) };
});
const clipText = (c) => JSON.stringify({ kept: c.kept, rim: Object.fromEntries(Object.entries(c.rim).map(([k, v]) => [k, Array.from(v)])) });

describe('the frame trim replays its plan while the panel\'s x, y and the outline are the same (clipPanelToOutline)', () => {
  beforeEach(() => _forgetClipPlans());

  it('new heights on the same grid: the same output, bit for bit, as a trim from scratch', () => {
    const before = panelGrid((x, y) => 0.1 * Math.sin(x * y));
    clipPanelToOutline(before.pos, before.index, outline, before.attrs, 0.2); // the plan
    const after = panelGrid((x, y) => 0.3 * Math.cos(x + 2 * y) - 0.05);
    const replayed = clipPanelToOutline(after.pos, after.index, outline, after.attrs, 0.2);
    _forgetClipPlans();
    const fresh = clipPanelToOutline(after.pos, after.index, outline, after.attrs, 0.2);
    expect(fresh.rim.index.length).toBeGreaterThan(100); // the outline really cuts pieces
    expect(clipText(replayed)).toBe(clipText(fresh));
    expect(replayed.kept).not.toBe(fresh.kept);
  });

  it('a moved outline point, a moved vertex x or another cell: trimmed again (the same as from scratch)', () => {
    const g = panelGrid((x, y) => 0.1 * x);
    clipPanelToOutline(g.pos, g.index, outline, g.attrs, 0.2);
    const moved = outline.map((p, k) => (k === 10 ? { x: p.x + 0.3, y: p.y } : p));
    const a = clipPanelToOutline(g.pos, g.index, moved, g.attrs, 0.2);
    const pos2 = g.pos.slice(); pos2[3 * 200] += 0.05;
    const b = clipPanelToOutline(pos2, g.index, outline, g.attrs, 0.2);
    const c = clipPanelToOutline(g.pos, g.index, outline, g.attrs, 0.25);
    _forgetClipPlans(); const a0 = clipPanelToOutline(g.pos, g.index, moved, g.attrs, 0.2);
    _forgetClipPlans(); const b0 = clipPanelToOutline(pos2, g.index, outline, g.attrs, 0.2);
    _forgetClipPlans(); const c0 = clipPanelToOutline(g.pos, g.index, outline, g.attrs, 0.25);
    expect(clipText(a)).toBe(clipText(a0));
    expect(clipText(b)).toBe(clipText(b0));
    expect(clipText(c)).toBe(clipText(c0));
  });
});
