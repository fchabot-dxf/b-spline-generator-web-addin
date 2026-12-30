/**
 * The Pixel LAYER BOX (Fred 2026-12-29: "In Pixel I'd like to transform the text layers with the cursor ... and all the Pixel
 * layers"; coordinator: "layers that come from a VECTOR source re-bake sharp at their new size, the same as text"). The Select
 * tool with no pixel selection: a tap on a layer picks it and shows its box -- the Vector Select's own handles
 * (editor/editor-transform-handles.js transformHandleLayout); drag inside = move, a corner = scale (ratio kept), the knob = turn.
 * Each release is ONE step, rendered from the layer's SOURCE (core/height/layer-place.js): a text re-bakes its words, a
 * vectorSource layer is re-rasterised, a raster layer is rendered from its original pixels -- never from an earlier render.
 *
 * The 2D canvas is the stand-in tests/pixel-text-edit.test.js uses (jsdom has none): its glyph box grows with the font's px, it
 * draws one block with anti-aliased edges. The vector painter is a stand-in drawing an anti-aliased disc at the asked px size.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { takeUndoParts, restoreUndoParts } from '../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js';
import { decodedRaster, ensureRasterDecoded, encodeRaster, RASTER_ENC } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { boardToPatchPixel, sampleRaster, heightPass, PIXEL_LAYER_PLACE_DEFAULTS, _resetHeightCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { patchGrid, patchLayers, textSourceOf, compositeKey, patchComposite } from '../bspline-frame-builder/b-spline-gen/html/core/height/compose.js';
import {
  initHeightPanel, _resetHeightPanelForTests, setHeightTool, setHeightField, placeHeightText, whenHeightIdle, addImagePatch, addPaintLayer, paintHeightStroke,
  selectPatchLayer, heightLayerBox, heightLayerPlace, transformHeightLayer, heightMoveState,
} from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { pixelTextDensity } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-pixel-text.js';
import { vectorRasterSize } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-emoji-burn.js';
import { transformHandleSize } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-transform-handles.js';
import { heightBrushHandler } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-height-tool.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

const NS = 'http://www.w3.org/2000/svg';
function makeEditor() {
  const g = document.createElementNS(NS, 'g');
  const svg = document.createElementNS(NS, 'svg');
  svg.appendChild(g);
  document.body.appendChild(svg);
  return {
    _sketchLayer: { node: g },
    _undoStack: [], _currentMode: 'select', _selected: [],
    setMode(m) { this._currentMode = m; },
    pushState() { this._undoStack.push(takeUndoParts()); },
    _deselect() {}, _notifyChange() {},
  };
}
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
/** The vector painter stand-in: a white disc in the picture box (radius `k` of its side), its rim anti-aliased over one px. */
const discPicture = (w, h, k = 0.4) => {
  const values = new Float32Array(w * h), R = k * Math.min(w, h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) values[r * w + c] = Math.min(1, Math.max(0, R + 0.5 - Math.hypot(c + 0.5 - w / 2, r + 0.5 - h / 2)));
  return { width: w, height: h, bits: 8, values };
};
const paintVector = vi.fn(async (vs, w, h) => discPicture(w, h));
/** a 20 x 20 picture: a white disc (radius 7 px) on black */
const disc = () => ({ width: 20, height: 20, bits: 8, values: Float32Array.from({ length: 400 }, (_, i) => ((i % 20) - 10) ** 2 + (Math.floor(i / 20) - 10) ** 2 < 49 ? 1 : 0) });

const last = () => P.heightLayers[P.heightLayers.length - 1];
/** An empty board (no Pixel feature: the next text / picture makes its own). */
const freshBoard = () => { P.heightLayers = []; _resetHeightPanelForTests(); initHeightPanel({}); setEditorTab('height'); document.getElementById('heightPatches').getScreenCTM = () => ({ a: 100, b: 0, c: 0, d: 100, e: 0, f: 0 }); };
const topLayer = (rec) => patchLayers(rec)[patchLayers(rec).length - 1];
const layerById = (rec, id) => patchLayers(rec).find((l) => l.id === id);
const toEd = ([X, Y]) => ({ x: X + P.widthIn / 2, y: P.heightIn / 2 - Y });
let ed;
const saved = {};
const proto = HTMLCanvasElement.prototype.getContext;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  Object.assign(saved, { hl: P.heightLayers, w: P.widthIn, h: P.heightIn });
  P.widthIn = 7; P.heightIn = 9; P.heightLayers = DEFAULT.heightLayers;
  document.body.innerHTML = '<div id="svgEditorModal" style="display:flex"><div id="editorCanvasContainer"></div></div><div id="heightPanelBody"></div><div id="editorToolbarHeight"></div><div id="editorToolBarGroup"><div id="editorToolBar"></div></div>';
  stubCanvas();
  paintVector.mockClear();
  _resetHeightPanelForTests(); _resetHeightCachesForTests();
  ed = makeEditor();
  window.svgEditor = ed;
  initHeightPanel({});
  setEditorTab('height');
  // 100 CSS px per board inch on screen (the drag threshold and the stroke widths read the canvas's own transform)
  const g = document.getElementById('heightPatches');
  g.getScreenCTM = () => ({ a: 100, b: 0, c: 0, d: 100, e: 0, f: 0 });
  ed.pushState();
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = proto;
  P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h; delete window.svgEditor; setEditorTab('artwork'); vi.useRealTimers();
});
const settle = async () => { for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(0); await whenHeightIdle(); } };
async function drag(p0, p1, e = {}) {
  heightBrushHandler.start(ed, p0, e);
  heightBrushHandler.update(ed, { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }, e);
  heightBrushHandler.update(ed, p1, e);
  await heightBrushHandler.finish(ed);
  await settle();
}
/** The 10 -> 90 % rise (board inches) of layer `layerId`'s left edge along the horizontal line through `centre` (bilinear, the
 *  pass's own mapping), searched over `span` inches left of it. */
async function edgeWidthIn(rec, layerId, centre, span) {
  const l = layerById(rec, layerId);
  await ensureRasterDecoded(l.raster);
  const v = decodedRaster(l.raster), { cols, rows } = l.raster, board = { widthIn: P.widthIn, heightIn: P.heightIn };
  const [cx, y] = centre, step = 0.0005;
  const val = (x) => { const q = boardToPatchPixel(rec, x, y, board); return q.inside ? sampleRaster(v, cols, rows, q.c, q.r) : 0; };
  let peak = 0;
  for (let x = cx - span; x < cx; x += step) peak = Math.max(peak, val(x));
  let x10 = null, x90 = null;
  for (let x = cx - span; x < cx; x += step) {
    const s = val(x);
    if (x10 == null && s >= 0.1 * peak) x10 = x;
    if (s >= 0.9 * peak) { x90 = x; break; }
  }
  return x90 - x10;
}
/** Drag corner handle `id` of the box so the picture scales by `k` about the opposite corner. */
async function scaleByHandle(id, k, e = {}) {
  const h = heightLayerBox().records.find((r) => r.id === id);
  await drag({ x: h.hx, y: h.hy }, { x: h.ax + k * (h.hx - h.ax), y: h.ay + k * (h.hy - h.ay) }, e);
}
/** Drag the rotate knob `deg` degrees counter-clockwise about the box centre. */
async function turnByKnob(deg) {
  const h = heightLayerBox().records.find((r) => r.kind === 'rotate');
  const a = (-deg * Math.PI) / 180, dx = h.hx - h.cx, dy = h.hy - h.cy; // editor y is down: ccw on the board = -deg on screen
  await drag({ x: h.hx, y: h.hy }, { x: h.cx + dx * Math.cos(a) - dy * Math.sin(a), y: h.cy + dx * Math.sin(a) + dy * Math.cos(a) });
}
/** A 1 x 1 in image patch (the disc) at the board centre, a painted paint layer above it; the image layer picked, Select on. */
async function imageAndPaint() {
  await addImagePatch('disc', disc(), { position: { x: 0, y: 0 }, rotation: 0, sizeIn: { w: 1, h: 1 } });
  const imageId = topLayer(last()).id;
  const paint = await addPaintLayer();
  setHeightTool('brush');
  await paintHeightStroke([[-0.4, 0.45], [0.4, 0.45]], { sizeIn: 0.1, amountIn: 0.1 });
  await settle();
  selectPatchLayer(imageId);
  setHeightTool('move');
  return { imageId, paintId: paint.id };
}

describe('the box: a tap picks a layer and shows the Vector Select\'s handles', () => {
  it('a tap on a layer\'s content picks it (no step); the box has four corner squares and a rotate knob; a tap on nothing hides it', async () => {
    const { imageId, paintId } = await imageAndPaint();
    const steps = ed._undoStack.length;
    heightBrushHandler.start(ed, toEd([0, 0.45]), {}); await heightBrushHandler.finish(ed); // on the painted stroke: the paint layer
    expect(heightLayerBox().layerId).toBe(paintId);
    heightBrushHandler.start(ed, toEd([0, 0]), {}); await heightBrushHandler.finish(ed);     // on the disc, outside the stroke's box
    expect(heightLayerBox().layerId).toBe(imageId);
    expect(heightLayerBox().records.map((r) => r.id).sort()).toEqual(['ne', 'nw', 'rotate', 'se', 'sw']);
    expect(document.querySelectorAll('#heightLayerBox .height-layer-handle')).toHaveLength(5);
    expect(ed._undoStack.length).toBe(steps); // a pick writes nothing
    heightBrushHandler.start(ed, toEd([3, 4]), {}); await heightBrushHandler.finish(ed);       // nothing there
    expect(heightLayerBox()).toBeNull();
  });
  it('phone first: at 390 px on a coarse pointer each handle is at least 28 CSS px', () => {
    const box = document.createElement('div'); box.id = 'editorSVGContainer'; document.body.appendChild(box);
    Object.defineProperty(box, 'clientWidth', { value: 390 }); Object.defineProperty(box, 'clientHeight', { value: 600 });
    const view = { x: 0, y: 0, w: 7.6, h: 9.6 }, pxPerIn = Math.min(390 / view.w, 600 / view.h);
    const sz = transformHandleSize({ _draw: { viewbox: () => view }, _pointerType: 'touch' });
    expect(2 * sz * pxPerIn).toBeGreaterThanOrEqual(28 - 1e-9);
  });
});

describe('a text layer scaled 2x by its corner re-bakes its words sharp', () => {
  it('the words at 2x, the bake\'s density (not a 2x stretch of the old grid); edges as sharp as a fresh bake, under 0.75 of a stretch\'s; ONE step', async () => {
    await placeHeightText('AB', [-1.5, 0], { sizeIn: 0.6 });
    const id = last().id, layerId = topLayer(last()).id, w0 = last().sizeIn.w, h0 = last().sizeIn.h;
    setHeightTool('move');
    heightBrushHandler.start(ed, toEd([-1.5, 0]), {}); await heightBrushHandler.finish(ed);
    expect(heightLayerBox()).toMatchObject({ patchId: id, layerId, kind: 'text' });
    const steps = ed._undoStack.length;
    await scaleByHandle('ne', 2);
    expect(ed._undoStack.length).toBe(steps + 1);
    const rec = P.heightLayers.find((r) => r.id === id), src = textSourceOf(topLayer(rec));
    expect(src.words).toBe('AB');
    expect(src.scale.x).toBeCloseTo(2, 6); expect(src.scale.y).toBeCloseTo(2, 6);
    expect(rec.sizeIn.w).toBeCloseTo(2 * w0, 6); expect(rec.sizeIn.h).toBeCloseTo(2 * h0, 6);
    expect(patchGrid(rec).cols / rec.sizeIn.w).toBeCloseTo(pixelTextDensity(rec.sizeIn), 0); // re-baked at the sharp density
    // a fresh bake of the same words at 2x the size, and the old bake stretched 2x (the patch Width / Height), for the edge
    freshBoard();
    await placeHeightText('AB', [1.5, 2.5], { sizeIn: 1.2 });
    const fresh = last();
    freshBoard();
    await placeHeightText('AB', [1.5, -2.5], { sizeIn: 0.6 });
    setHeightField('sizeW', last().sizeIn.w * 2); setHeightField('sizeH', last().sizeIn.h * 2);
    const stretched = last();
    const wNew = await edgeWidthIn(rec, layerId, [rec.position.x, rec.position.y], rec.sizeIn.w / 2);
    const wFresh = await edgeWidthIn(fresh, topLayer(fresh).id, [fresh.position.x, fresh.position.y], fresh.sizeIn.w / 2);
    const wStretch = await edgeWidthIn(stretched, topLayer(stretched).id, [stretched.position.x, stretched.position.y], stretched.sizeIn.w / 2);
    expect(wNew).toBeLessThan(0.75 * wStretch);
    expect(Math.abs(wNew - wFresh)).toBeLessThan(0.2 * wFresh);
  });
  it('a text in a feature with other layers: re-laid into the feature\'s grid; the other layer untouched', async () => {
    const { paintId } = await imageAndPaint();
    setHeightTool('text');
    await placeHeightText('Hi', [0.1, -0.2], { sizeIn: 0.3 }); // into the selected feature
    const rec0 = last(), textId = patchLayers(rec0).find((l) => textSourceOf(l)).id, paintH = layerById(rec0, paintId).raster.h;
    setHeightTool('move');
    expect(await transformHeightLayer({ layerId: textId, scale: 1.5 })).toBe(true);
    const rec = last();
    expect(textSourceOf(layerById(rec, textId)).scale.x).toBeCloseTo(1.5, 6);
    expect(layerById(rec, paintId).raster.h).toBe(paintH);
  });
});

describe('a raster layer: moved exactly, scaled / turned from its source', () => {
  it('move an image layer: its pixels land at the new spot, value for value; the other layer, the patch and every other pixel unchanged; ONE step', async () => {
    const { imageId, paintId } = await imageAndPaint();
    const rec0 = last(), d0 = Float32Array.from(decodedRaster(layerById(rec0, imageId).raster)), paintH = layerById(rec0, paintId).raster.h, steps = ed._undoStack.length;
    await drag(toEd([0, 0]), toEd([0.1, 0.05])); // +10 px right, +5 px up
    expect(heightMoveState().floating).toBe(false);
    expect(ed._undoStack.length).toBe(steps + 1);
    const rec = last(), l = layerById(rec, imageId), d = decodedRaster(l.raster);
    expect([l.raster.cols, l.raster.rows]).toEqual([100, 100]);
    expect(rec.position).toEqual(rec0.position); expect(rec.sizeIn).toEqual(rec0.sizeIn);
    expect(layerById(rec, paintId).raster.h).toBe(paintH);
    let bad = 0;
    for (let r = 0; r < 100; r++) for (let c = 0; c < 100; c++) {
      const want = c - 10 >= 0 && r - 5 >= 0 ? d0[(r - 5) * 100 + c - 10] : 0;
      if (d[r * 100 + c] !== want) bad++;
    }
    expect(bad).toBe(0);
    expect(l.xform).toBeUndefined(); expect(l.sourceRaster).toBeUndefined(); // a plain move stores nothing more
  });
  it('turn by the knob, then turn back: the raster is the original bit for bit (same hash); four turns from the source never degrade', async () => {
    const { imageId } = await imageAndPaint();
    const h0 = layerById(last(), imageId).raster.h;
    await turnByKnob(20); // (its turned corners stay on the patch: no growth, so the grid is the same)
    const l1 = layerById(last(), imageId);
    expect(l1.raster.h).not.toBe(h0);
    expect(l1.xform.turn).toBeCloseTo(20, 6);
    expect(l1.sourceRaster).toBeTruthy();
    await turnByKnob(-20);
    expect(layerById(last(), imageId).raster.h).toBe(h0);
    for (const t of [30, 30, 30, -90]) expect(await transformHeightLayer({ layerId: imageId, turn: t })).toBe(true);
    expect(layerById(last(), imageId).raster.h).toBe(h0);
  });
  it('scale 2x then 0.5x: back to the original raster (rendered from the source, not from the 2x render)', async () => {
    const { imageId } = await imageAndPaint();
    const h0 = layerById(last(), imageId).raster.h;
    await scaleByHandle('ne', 1.25);
    expect(layerById(last(), imageId).xform.scale.x).toBeCloseTo(1.25, 6);
    expect(await transformHeightLayer({ layerId: imageId, scale: 0.8 })).toBe(true);
    const l = layerById(last(), imageId);
    expect(l.xform.scale.x).toBeCloseTo(1, 9);
  });
  it('Shift frees the ratio on a corner; without it the ratio is kept', async () => {
    const { imageId } = await imageAndPaint();
    const h = heightLayerBox().records.find((r) => r.id === 'ne');
    await drag({ x: h.hx, y: h.hy }, { x: h.ax + 1.5 * (h.hx - h.ax), y: h.ay + 1.1 * (h.hy - h.ay) }, { shiftKey: true });
    const s = layerById(last(), imageId).xform.scale;
    expect(s.x).toBeCloseTo(1.5, 6); expect(s.y).toBeCloseTo(1.1, 6);
  });
  it('each gesture is ONE undo step; that step puts back the exact record', async () => {
    const { imageId } = await imageAndPaint();
    for (const run of [() => drag(toEd([0, 0]), toEd([0.1, 0])), () => turnByKnob(20), () => scaleByHandle('sw', 1.2)]) {
      const was = JSON.stringify(last()), before = ed._undoStack.length;
      await run();
      expect(ed._undoStack.length).toBe(before + 1);
      expect(JSON.stringify(last())).not.toBe(was);
      restoreUndoParts(ed._undoStack[before - 1]);
      expect(JSON.stringify(last())).toBe(was);
      ed._undoStack.length = before;
      selectPatchLayer(imageId);
    }
  });
  it('scaled past the patch, the patch grows by whole pixels (the other layer stays put on the board)', async () => {
    const { imageId, paintId } = await imageAndPaint();
    const rec0 = last(), at = (rec, X, Y) => { const q = boardToPatchPixel(rec, X, Y), l = layerById(rec, paintId); return decodedRaster(l.raster)[Math.round(q.r) * l.raster.cols + Math.round(q.c)]; };
    const probe = at(rec0, -0.3, 0.45);
    expect(probe).toBeGreaterThan(0);
    expect(await transformHeightLayer({ layerId: imageId, scale: 2 })).toBe(true);
    const rec = last();
    expect(patchGrid(rec).cols).toBeGreaterThan(100);
    expect(at(rec, -0.3, 0.45)).toBe(probe);
  });
});

describe('a VECTOR-sourced layer re-rasterises sharp at its new size', () => {
  const place = (s) => ({ position: { x: 0, y: 0 }, rotation: 0, sizeIn: { w: s, h: s } });
  const picture = (s, k = 0.4) => { const px = vectorRasterSize({ w: s, h: s }, 100); return discPicture(px.w, px.h, k); };
  it('scaled 3x: the same edge width as a fresh bake at that size; a raster-only copy scaled 3x is clearly blurrier; the project keeps the URL only', async () => {
    const vectorSource = { kind: 'svg-url', url: 'https://example.invalid/icons/disc.svg' };
    await addImagePatch('icon', picture(0.5), place(0.5), { vectorSource });
    const id = last().id, l0 = topLayer(last());
    expect(l0.vectorSource).toEqual(vectorSource);
    expect(l0.xform).toMatchObject({ sizeIn: { w: 0.5, h: 0.5 }, scale: { x: 1, y: 1 }, rasterH: l0.raster.h });
    expect((await heightLayerPlace()).kind).toBe('vector');
    expect(await transformHeightLayer({ scale: 3 }, { paintVector })).toBe(true);
    expect(paintVector).toHaveBeenCalledTimes(1);
    expect(paintVector.mock.calls[0][0]).toEqual(vectorSource);
    const scaled = P.heightLayers.find((r) => r.id === id), sl = topLayer(scaled);
    expect(sl.sourceRaster).toBeUndefined();
    expect(JSON.stringify(sl.vectorSource)).toBe(JSON.stringify(vectorSource));
    // a fresh bake at 1.5 in (its own new feature) and a raster-only layer scaled 3x
    freshBoard();
    await addImagePatch('icon', picture(1.5), place(1.5));
    const fresh = last();
    freshBoard();
    await addImagePatch('icon', picture(0.5, 0.3), place(0.5)); // (its disc clear of the patch edge: the raster layer's box is its content)
    expect(await transformHeightLayer({ scale: 3 })).toBe(true);
    const blurry = last();
    // along the line half a radius above the centre (the same 30 degrees across each rim; clear of a raster layer's box edge)
    const w = async (rec, radius) => edgeWidthIn(rec, topLayer(rec).id, [0, radius / 2], 0.75);
    const wScaled = await w(scaled, 0.6), wFresh = await w(fresh, 0.6), wBlurry = await w(blurry, 0.45);
    expect(Math.abs(wScaled - wFresh)).toBeLessThan(0.15 * wFresh);
    expect(wBlurry).toBeGreaterThan(1.5 * wFresh);
  });
});

describe('a saved board does not change (AGENTS.md rule 3)', () => {
  const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
  /** a saved layered patch with NO transform fields: a 60 x 40 paint layer (a ramp block) under an image layer (a disc) */
  async function savedRecord() {
    const paint = new Float32Array(60 * 40), img = new Float32Array(60 * 40);
    for (let r = 0; r < 40; r++) for (let c = 0; c < 60; c++) {
      if (c > 10 && c < 40 && r > 5 && r < 30) paint[r * 60 + c] = 0.002 * (c - 10);
      if ((c - 40) ** 2 + (r - 20) ** 2 < 100) img[r * 60 + c] = 0.8;
    }
    return {
      id: 'hpSaved', name: 'Saved', position: { x: 0.25, y: -0.5 }, rotation: 20, sizeIn: { w: 0.6, h: 0.4 }, raise: true, blend: 'add', zOffset: 0, placement: 'withSurface',
      layers: [
        { id: 'base', name: 'Layer 1', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: await encodeRaster(paint, 60, 40, RASTER_ENC) },
        { id: 'hl1', name: 'disc', kind: 'image', visible: true, opacity: 1, blend: 'normal', raster: await encodeRaster(img, 60, 40, 'u16-deflate-b64'), mapping: { zero: 'black', whiteIn: 0.25, darkIn: 0.25 } },
      ],
    };
  }
  it('declared: the per-layer fields default to "no transform"', () => {
    expect(PIXEL_LAYER_PLACE_DEFAULTS).toEqual({ xform: null, sourceRaster: null, vectorSource: null });
  });
  it('a saved layer with no transform fields carves and composites exactly as before (pinned); showing its box writes nothing', async () => {
    const rec = await savedRecord();
    P.widthIn = 2; P.heightIn = 2;
    P.heightLayers = [rec];
    const grid = { nx: 81, nz: 81, widthIn: 2, heightIn: 2 };
    const pass = heightPass(rec, grid);
    expect(sha(patchComposite(rec))).toBe(PIN.composite);
    expect(sha(pass.mask.body)).toBe(PIN.body);
    expect(sha(pass.mask.isStamped)).toBe(PIN.stamped);
    // the box reads it as a plain raster at its content, no transform; nothing is written to the record
    const before = P.heightLayers, json = JSON.stringify(rec);
    setHeightTool('move');
    const q = await heightLayerPlace('hpSaved', 'hl1');
    expect(q).toMatchObject({ kind: 'raster', scale: { x: 1, y: 1 }, turn: 0, rot: 20 });
    heightBrushHandler.start(ed, toEd(q.at), {}); await heightBrushHandler.finish(ed); // a tap on it: the box
    expect(heightLayerBox()).toMatchObject({ patchId: 'hpSaved', layerId: 'hl1' });
    expect(P.heightLayers).toBe(before);
    expect(JSON.stringify(P.heightLayers[0])).toBe(json);
    // a STALE transform (its raster hash is not the layer's: painted since) reads as none
    const stale = { ...rec, layers: [rec.layers[0], { ...rec.layers[1], xform: { at: { x: 9, y: 9 }, sizeIn: { w: 1, h: 1 }, scale: { x: 3, y: 3 }, turn: 45, frame: { position: { x: 0, y: 0 }, rotation: 0, sizeIn: { w: 1, h: 1 } }, rasterH: 'old' } }] };
    P.heightLayers = [stale];
    expect(await heightLayerPlace('hpSaved', 'hl1')).toEqual(q);
  });
});
// computed on the code BEFORE the layer box (origin/batch-1229b 9a4f5979's core/height) and on this branch: the same
const PIN = { composite: '605f0f26e2d0ee90', body: 'b0f195d361c3ef0d', stamped: '7fc7b6555fe56439' };

describe('the source raster is a stored blob like the layer\'s own raster', () => {
  it('the height blob store visits a layer\'s sourceRaster too (the undo history and the session copy keep it once, by its hash)', async () => {
    const { BLOB_STORES, eachBlob } = await import('../bspline-frame-builder/b-spline-gen/html/core/blob-store.js');
    const s = BLOB_STORES.find((x) => x.list === 'heightLayers');
    const { imageId } = await imageAndPaint();
    expect(await transformHeightLayer({ layerId: imageId, turn: 15 })).toBe(true);
    const l = layerById(last(), imageId), seen = [];
    expect(l.sourceRaster).toBeTruthy();
    eachBlob(s, last(), (b) => seen.push(b.h));
    expect(seen).toContain(l.sourceRaster.h);
    expect(seen).toContain(l.raster.h);
  });
});
