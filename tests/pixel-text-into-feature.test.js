/**
 * A Pixel Text / an emoji's 'Convert to Pixel' goes INTO THE SELECTED Pixel feature (owner 2026-12-29: "In my head, I create a
 * feature and select it to add the text into it"; papa hourglass: the TV came in as its own Smooth feature beside his Flat-emboss
 * one, so Flat emboss never reached it):
 *  - a feature selected: the picture is a new layer of it, laid where it was placed, and the feature's settings carve it (Flat
 *    emboss: one level top); where it reaches past the feature the feature grows by whole pixels, its other layers unmoved;
 *  - none: a new feature, left selected, so the next text goes into it;
 *  - the text re-edits inside the feature: that one layer, same id, one undo step;
 *  - a text saved before (its own patch, no `turn`) carves and re-edits exactly as before (pins measured on cd8e88d1).
 * Real shapes: the real height panel on the real P, the real bake (editor/editor-pixel-text.js) and the real rebuild; the canvas
 * is the 2D context's real shape (tests/pixel-text-edit.test.js's stand-in: one anti-aliased block per word box).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { P, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { takeUndoParts, restoreUndoParts } from '../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { decodedRaster, ensureRasterDecoded, _resetRasterCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { boardToPatchPixel, sampleRaster, _resetHeightCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { patchGrid, textSourceOf } from '../bspline-frame-builder/b-spline-gen/html/core/height/compose.js';
import {
  initHeightPanel, _resetHeightPanelForTests, placeHeightText, rebakeHeightText, whenHeightIdle, newHeightPatch, setHeightStampFields,
  activeHeightLayer, addImagePatch,
} from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

const NS = 'http://www.w3.org/2000/svg';
function makeEditor() {
  const g = document.createElementNS(NS, 'g');
  document.body.appendChild(g);
  return {
    _sketchLayer: { node: g, children: () => { const a = []; a.toArray = () => a; return a; } }, _layers: [], // no Vector layers
    _undoStack: [], _currentMode: 'select', _selected: [],
    setMode(m) { this._currentMode = m; },
    _snapshotState() { return { svg: g.innerHTML, parts: takeUndoParts() }; },
    pushState() { this._undoStack.push(this._snapshotState()); },
    undo() { this._undoStack.pop(); const top = this._undoStack[this._undoStack.length - 1]; g.innerHTML = top.svg; restoreUndoParts(top.parts); },
    _deselect() {}, _notifyChange() {},
  };
}
/** The 2D context (as tests/pixel-text-edit.test.js): glyph box from the font's px and the words' length; one block over
 *  [0.2137, 0.7863] x [0.25, 0.75] of the canvas, its edges partly covered. */
function stubCanvas() {
  HTMLCanvasElement.prototype.getContext = function getContext() {
    return {
      font: '', textAlign: '', textBaseline: '', fillStyle: '',
      measureText(text) {
        const px = parseFloat((/([\d.]+)px/.exec(this.font) || [0, 100])[1]), n = Array.from(String(text)).length;
        return { actualBoundingBoxLeft: 0.3 * px * n, actualBoundingBoxRight: 0.3 * px * n, actualBoundingBoxAscent: 0.7 * px, actualBoundingBoxDescent: 0.2 * px };
      },
      fillText() {},
      getImageData(x, y, w, h) {
        const data = new Uint8ClampedArray(w * h * 4);
        const cover = (i, lo, hi) => Math.max(0, Math.min(i + 1, hi) - Math.max(i, lo));
        const x0 = 0.2137 * w, x1 = 0.7863 * w, y0 = 0.25 * h, y1 = 0.75 * h;
        for (let r = 0; r < h; r++) {
          const cy = cover(r, y0, y1);
          if (!cy) continue;
          for (let q = 0; q < w; q++) { const a = cy * cover(q, x0, x1); if (a) data.set([255, 255, 255, Math.round(255 * a)], (r * w + q) * 4); }
        }
        return { data, width: w, height: h };
      },
    };
  };
}
const W = 5, H = 6, SP = 0.1;
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const std = (xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length); };
const textLayers = (rec) => (rec.layers || []).filter((l) => textSourceOf(l));
const textRec = () => P.heightLayers.find((r) => textLayers(r).length);

let ed;
const KEYS = ['widthIn', 'heightIn', 'spacing', 'thickenEnabled', 'jobTimeline', 'stlLayers', 'heightLayers', 'brickSettings', 'layerOrder', 'clipToStockTop',
  'seed', 'terrainFit', 'textureStrength', 'noiseType', 'anatomy', 'plant'];
const saved = {};
const proto = HTMLCanvasElement.prototype.getContext;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  _resetRasterCacheForTests(); _resetHeightCachesForTests();
  for (const k of KEYS) saved[k] = P[k];
  Object.assign(P, { widthIn: W, heightIn: H, spacing: SP, thickenEnabled: true, jobTimeline: null, stlLayers: [], heightLayers: [], layerOrder: null,
    clipToStockTop: false, seed: 777, terrainFit: 'legacy', textureStrength: 1, noiseType: 'simplex', anatomy: 'none', plant: 'none' });
  document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div><div id="editorToolBarGroup"><div id="editorToolBar"></div></div>';
  stubCanvas();
  _resetHeightPanelForTests();
  ed = makeEditor();
  window.svgEditor = ed;
  initHeightPanel({});
  ed.pushState();
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = proto;
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  delete window.svgEditor; setEditorTab('artwork'); vi.useRealTimers();
  _forgetHeights();
});
const settle = async () => { for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(0); await whenHeightIdle(); } };

async function build() {
  _forgetHeights();
  vi.useRealTimers(); // the rebuild's own yields run on real timers
  try { await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {}); } finally { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); }
  return Float32Array.from(lastResult.heights);
}
/** Board grid points (the carve's own grid) where layer `l` of patch `rec` is full (> 0.99): the text's face. */
async function facePoints(rec, l) {
  await ensureRasterDecoded(l.raster);
  const v = decodedRaster(l.raster), { cols, rows } = l.raster, { nx, nz } = resolveGrid(W, H, SP), out = [];
  for (let k = 0; k < nx * nz; k++) {
    const x = -W / 2 + (k % nx) * W / (nx - 1), y = -H / 2 + Math.floor(k / nx) * H / (nz - 1);
    const q = boardToPatchPixel(rec, x, y, { widthIn: W, heightIn: H });
    if (q.c >= 0 && q.r >= 0 && q.c <= cols - 1 && q.r <= rows - 1 && sampleRaster(v, cols, rows, q.c, q.r) > 0.99) out.push(k);
  }
  return out;
}
/** Layer `l` of patch `rec` read at board points `pts` (the carve's mapping: boardToPatchPixel + bilinear). */
async function readAt(rec, l, pts) {
  await ensureRasterDecoded(l.raster);
  const v = decodedRaster(l.raster), { cols, rows } = l.raster;
  return pts.map(([x, y]) => { const q = boardToPatchPixel(rec, x, y, { widthIn: W, heightIn: H }); return sampleRaster(v, cols, rows, q.c, q.r); });
}

describe('a text with a Pixel feature selected goes INTO it, as a layer, and its settings carve it', () => {
  it('a new Flat-emboss feature selected: the text is its layer (no new feature, ONE undo step) and its face carves level', async () => {
    const feat = await newHeightPatch();
    setHeightStampFields(feat.id, { surfaceFlat: 1, surfaceTexture: 0 });
    await settle();
    const steps = ed._undoStack.length;
    const r = await placeHeightText('ABCD', [0.4, 0.2], { sizeIn: 1.2 });
    await settle();
    expect(r.ok).toBe(true);
    expect(P.heightLayers).toHaveLength(1); // no second feature
    const rec = P.heightLayers[0];
    expect(rec.id).toBe(feat.id);
    expect(rec.surfaceFlat).toBe(1);
    expect(rec.layers).toHaveLength(2); // its empty base + the text
    expect(textSourceOf(rec.layers[1]).words).toBe('ABCD');
    expect(ed._undoStack.length).toBe(steps + 1);
    expect(activeHeightLayer().id).toBe(feat.id);
    const face = await facePoints(rec, rec.layers[1]);
    expect(face.length).toBeGreaterThan(20);
    const flat = await build();
    expect(std(face.map((k) => flat[k]))).toBeLessThan(0.001); // one level top
    // the same feature at Smooth (Organic 0 %): the face follows the terrain -- the look Fred got
    setHeightStampFields(feat.id, { surfaceFlat: 0 });
    await settle();
    const smooth = await build();
    expect(std(face.map((k) => smooth[k]))).toBeGreaterThan(0.005);
  }, 60000);
  it('the picture keeps its spot: laid into the feature\'s grid where it was placed (its centre on the tap)', async () => {
    const feat = await newHeightPatch();
    await placeHeightText('AB', [-1, 1.5], { sizeIn: 1 });
    await settle();
    const rec = P.heightLayers[0], l = rec.layers[1];
    expect(rec.id).toBe(feat.id);
    const [centre, far] = await readAt(rec, l, [[-1, 1.5], [1.5, -2]]);
    expect(centre).toBeGreaterThan(0.99);
    expect(far).toBe(0); // transparent away from it
  });
  it('an emoji\'s Convert to Pixel (addImagePatch, what: emoji) goes in the same way: ONE step, its beforeCommit inside it', async () => {
    const feat = await newHeightPatch();
    await settle();
    const steps = ed._undoStack.length, before = vi.fn();
    const img = { width: 4, height: 4, values: new Float32Array(16).fill(1) };
    const rec = await addImagePatch('🖥️ (Flat)', img, { position: { x: 0, y: 0 }, rotation: 0, sizeIn: { w: 1, h: 1 } }, { beforeCommit: before });
    await settle();
    expect(rec.id).toBe(feat.id);
    expect(P.heightLayers).toHaveLength(1);
    expect(P.heightLayers[0].layers).toHaveLength(2);
    expect(before).toHaveBeenCalledTimes(1);
    expect(ed._undoStack.length).toBe(steps + 1);
  });
});

describe('no Pixel feature: a NEW feature, left selected, and the next text goes into it', () => {
  it('first text: its own feature, selected; second text: a layer of it; one Undo takes only the second', async () => {
    const steps = ed._undoStack.length;
    await placeHeightText('A', [0, 0], { sizeIn: 1 });
    await settle();
    expect(P.heightLayers).toHaveLength(1);
    const first = P.heightLayers[0];
    expect(activeHeightLayer().id).toBe(first.id);
    await placeHeightText('B', [0.2, 0], { sizeIn: 1 });
    await settle();
    expect(P.heightLayers).toHaveLength(1);
    expect(P.heightLayers[0].id).toBe(first.id);
    expect(textLayers(P.heightLayers[0]).map((l) => textSourceOf(l).words)).toEqual(['A', 'B']);
    expect(ed._undoStack.length).toBe(steps + 2);
    ed.undo();
    expect(textLayers(P.heightLayers[0]).map((l) => textSourceOf(l).words)).toEqual(['A']);
  });
  it('a text reaching past the feature grows it by whole pixels: the first text\'s pixels read the same on the board', async () => {
    await placeHeightText('A', [0, 0], { sizeIn: 0.6 });
    await settle();
    const small = P.heightLayers[0], g0 = patchGrid(small), l0 = small.layers[0];
    const pts = []; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) pts.push([i * 0.05, j * 0.05]);
    const was = await readAt(small, l0, pts);
    await placeHeightText('WIDE WORDS', [0.6, -0.4], { sizeIn: 0.6 });
    await settle();
    const big = P.heightLayers[0], g1 = patchGrid(big);
    expect(P.heightLayers).toHaveLength(1);
    expect(g1.cols).toBeGreaterThan(g0.cols);
    expect(g1.rows).toBeGreaterThan(g0.rows);
    const now = await readAt(big, big.layers[0], pts);
    for (let i = 0; i < pts.length; i++) expect(now[i]).toBeCloseTo(was[i], 6); // never moved or resampled
    // the whole new text is in: its centre full, and the patch holds both its ends
    const [c] = await readAt(big, big.layers[1], [[0.6, -0.4]]);
    expect(c).toBeGreaterThan(0.99);
  });
});

describe('Edit text on a text layer INSIDE a feature', () => {
  it('re-bakes only that layer: same id, the feature\'s other layer untouched, ONE undo step', async () => {
    const feat = await newHeightPatch();
    await placeHeightText('AB', [0, 0], { sizeIn: 1 });
    await settle();
    const rec = P.heightLayers[0], base = rec.layers[0], layerId = rec.layers[1].id, g = patchGrid(rec);
    const face0 = (await facePoints(rec, rec.layers[1])).length;
    const steps = ed._undoStack.length;
    const r = await rebakeHeightText(rec.id, layerId, 'ABCDEF', { sizeIn: 1 }); // its size kept (the tool's own is 0.6)
    await settle();
    expect(r.ok).toBe(true);
    const now = P.heightLayers[0];
    expect(P.heightLayers).toHaveLength(1);
    expect(now.id).toBe(feat.id);
    expect(now.layers.map((l) => l.id)).toEqual([base.id, layerId]);
    expect(now.layers[0].raster).toBe(base.raster); // untouched
    expect(patchGrid(now)).toEqual(g);
    expect(textSourceOf(now.layers[1]).words).toBe('ABCDEF');
    expect((await facePoints(now, now.layers[1])).length).toBeGreaterThan(face0 * 2); // the longer words, at the same size
    expect(ed._undoStack.length).toBe(steps + 1);
  });
  it('of two texts in one feature, a re-edit grows the feature when the words get longer and leaves the other text where it is', async () => {
    await placeHeightText('A', [0, 0], { sizeIn: 0.6 });
    await placeHeightText('B', [0.5, 0], { sizeIn: 0.6 });
    await settle();
    const rec = P.heightLayers[0], [la, lb] = textLayers(rec), g0 = patchGrid(rec);
    const pts = [[0, 0], [0.05, 0.05], [-0.05, 0.02]];
    const was = await readAt(rec, la, pts);
    const r = await rebakeHeightText(rec.id, lb.id, 'BBBBBBBB', { sizeIn: 0.6 });
    await settle();
    expect(r.ok).toBe(true);
    const now = P.heightLayers[0];
    expect(patchGrid(now).cols).toBeGreaterThan(g0.cols);
    expect(textLayers(now).map((l) => l.id)).toEqual([la.id, lb.id]);
    const is = await readAt(now, textLayers(now)[0], pts);
    for (let i = 0; i < pts.length; i++) expect(is[i]).toBeCloseTo(was[i], 6);
  });
});

describe('a text saved before (its own patch, no turn) carves and re-edits as before (AGENTS.md rule 3)', () => {
  // PINS measured on origin/main cd8e88d1 with this same board, bake and rebuild
  const PIN = { carve: 'ca84dfb601034687', rebake: '74f3ce77f795d039', frame: 'ec0828daf11fcefb' };
  it('a saved Pixel text patch: the same carve; Edit text re-bakes it to the same raster and frame', async () => {
    await placeHeightText('AB', [0.3, -0.5], { sizeIn: 0.8, rotation: 30 });
    await settle();
    const savedBoard = JSON.parse(JSON.stringify(P.heightLayers)); // as the project file holds it
    expect('turn' in savedBoard[0].layers[0].textSource).toBe(false);
    _resetHeightPanelForTests(); _resetRasterCacheForTests(); _resetHeightCachesForTests();
    P.heightLayers = savedBoard;
    initHeightPanel({});
    const carve = sha(await build());
    const rec = P.heightLayers[0];
    const r = await rebakeHeightText(rec.id, rec.layers[0].id, 'ABC', { sizeIn: 0.8, rotation: 30 });
    await settle();
    expect(r.ok).toBe(true);
    const now = P.heightLayers[0], l = now.layers[0];
    await ensureRasterDecoded(l.raster);
    const rebake = sha(decodedRaster(l.raster));
    const frame = createHash('sha256').update(JSON.stringify({ p: now.position, r: now.rotation, s: now.sizeIn, g: patchGrid(now), t: l.textSource })).digest('hex').slice(0, 16);
    expect({ carve, rebake, frame }).toEqual(PIN);
  }, 60000);
});
