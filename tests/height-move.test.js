/**
 * HEIGHT-PAINTER slice 3: the MOVE tool (Photoshop semantics; Fred 2026-11-22 "even if height map is pixel we can still have
 * a select or move tool"). core/height/move.js is the pixel work (lift / place / shift a mask); main/height-panel.js runs it
 * as the HEIGHT_TOOLS 'move' gesture:
 *  - with a selection a drag LIFTS the selected pixels (the mask's soft edge included) into a floating piece; it stays
 *    floating after the release; Enter / a tool switch / another action DROPS it (normal blend over what is there, the hole
 *    = 0, transparent); Esc cancels; the selection moves with the piece; arrows nudge 1 px (Shift: 10 px);
 *  - with no selection the drag moves the whole active layer, any kind (pixels pushed off the patch are lost on the drop; a note
 *    says so) -- since Fred 2026-12-29 through the layer BOX (tests/pixel-layer-transform.test.js): stored on the release, ONE
 *    step -- or, the FEATURE row picked in the list, the whole PATCH (its position; one step on the release; owner 2026-12-27);
 *  - Alt+drag moves the marquee only;
 *  - each drop = ONE undo step.
 * Raster frame (core/height/layer.js): pixel (c, r), row 0 = the patch's BOTTOM edge; editor y is down.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { liftPiece, placePiece, shiftMask } from '../bspline-frame-builder/b-spline-gen/html/core/height/move.js';
import { rectMask } from '../bspline-frame-builder/b-spline-gen/html/core/height/selection.js';
import { f16Round, decodedRaster } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  initHeightPanel, newHeightPatch, activeHeightLayer, _resetHeightPanelForTests, setHeightTool, selectHeightRect, fillHeight,
  heightSelection, paintHeightStroke, HEIGHT_TOOLS, heightMoveState, setHeightField, heightToolSettings, addImagePatch, setHeightRowScope, setPatchLayerField, addPaintLayer, selectPatchLayer,
} from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { heightBrushHandler } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-height-tool.js';
import { patchLayers } from '../bspline-frame-builder/b-spline-gen/html/core/height/compose.js';
import { boardToPatchPixel } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

describe('core/height/move.js', () => {
  it('liftPiece: the hole is the layer x (1 - mask) (a hard mask leaves 0); the piece keeps the values; its box', () => {
    const cols = 6, rows = 4, d = new Float32Array(cols * rows).fill(0.5);
    const m = rectMask(cols, rows, 1, 1, 2, 2);
    m[0] = 0.25; // a soft pixel
    const f = liftPiece(d, cols, rows, m);
    expect(f.hole[1 * cols + 1]).toBe(0);
    expect(f.hole[0]).toBe(Math.fround(0.5 * 0.75));
    expect(f.hole[3 * cols + 5]).toBe(0.5);
    expect(f.piece[1 * cols + 1]).toBe(0.5);
    expect(f.box).toEqual({ c0: 0, r0: 0, c1: 2, r1: 2 });
    expect(d[1 * cols + 1]).toBe(0.5); // the input is untouched
  });
  it('placePiece: normal blend over the hole at the offset; a 0 pixel of the piece is transparent; off the grid = lost', () => {
    const cols = 6, rows = 4, d = new Float32Array(cols * rows);
    d[1 * cols + 1] = 0.4; d[1 * cols + 2] = 0;   // the piece: one raised pixel and one transparent one
    d[1 * cols + 3] = 0.1;                         // something already there, under where the soft pixel lands
    d[1 * cols + 4] = 0.9;                         // and under where the transparent pixel lands
    const m = rectMask(cols, rows, 1, 1, 2, 1);
    m[1 * cols + 1] = 0.5;                         // a soft edge: half
    const f = liftPiece(d, cols, rows, m);
    const out = new Float32Array(cols * rows);
    placePiece(f, 2, 0, out);
    expect(out[1 * cols + 3]).toBe(Math.fround(Math.fround(0.1) * 0.5 + Math.fround(0.4) * 0.5)); // normal: under (1 - a) + v a
    expect(out[1 * cols + 4]).toBe(Math.fround(0.9));                                  // a transparent pixel never covers
    expect(out[1 * cols + 1]).toBe(Math.fround(0.2));                                  // the hole: 0.4 x (1 - 0.5)
    placePiece(f, 10, 0, out);                                                          // all off the grid
    expect(out[1 * cols + 1]).toBe(Math.fround(0.2));
    expect(out.filter((v) => v !== 0).length).toBe(3); // the hole's soft pixel + the 0.1 + the 0.9
  });
  it('shiftMask: moved by whole pixels; what leaves the grid is lost, what comes in is 0', () => {
    const m = rectMask(5, 3, 0, 0, 1, 0);
    const s = shiftMask(m, 5, 3, 3, 1);
    expect(s[1 * 5 + 3]).toBe(1); expect(s[1 * 5 + 4]).toBe(1); expect(s[0]).toBe(0);
    expect(shiftMask(m, 5, 3, 4, 0).reduce((a, v) => a + v, 0)).toBe(1); // one pixel pushed off
  });
});

describe('the Move tool in the panel', () => {
  const saved = {};
  const at = (d, c, r) => d[r * 200 + c];
  const key = (k, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }));
  let ed;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    Object.assign(saved, { hl: P.heightLayers, w: P.widthIn, h: P.heightIn });
    P.widthIn = 2; P.heightIn = 2; P.heightLayers = DEFAULT.heightLayers;
    document.body.innerHTML = '<div id="svgEditorModal" style="display:flex"><div id="editorCanvasContainer"></div><button id="editorApply"></button><button id="editorCancel"></button></div><div id="heightPanelBody"></div><div id="editorToolbarHeight"></div>';
    _resetHeightPanelForTests();
    ed = window.svgEditor = { _undoStack: [], _currentMode: 'select', setMode(m) { this._currentMode = m; }, pushState() { this._undoStack.push({}); }, _notifyChange() {} };
    initHeightPanel({});
    setEditorTab('height');
  });
  afterEach(() => { P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h; delete window.svgEditor; setEditorTab('artwork'); vi.useRealTimers(); });

  /** a 0.2 in block at c 50..99, r 50..99 (board X -0.5..0, Y -0.5..0), left selected */
  async function block() {
    await newHeightPatch(); // 200 x 200 over the 2 x 2 in board
    selectHeightRect([-0.5, -0.5], [0, 0]);
    await fillHeight({ heightIn: 0.2 });
  }
  async function drag(p0, p1, e = {}) {
    heightBrushHandler.start(ed, p0, e);
    heightBrushHandler.update(ed, p1, e);
    return heightBrushHandler.finish(ed);
  }

  it('is a declared tool with its rail button', () => {
    expect(HEIGHT_TOOLS.map((t) => t.id)).toContain('move');
    expect(document.querySelector('#editorToolbarHeight [data-height-tool="move"]')).toBeTruthy();
  });

  it('a drag lifts the selection; it floats after the release (nothing stored); Enter drops it: ONE step, the selection follows', async () => {
    await block();
    const h0 = activeHeightLayer().raster.h, steps = ed._undoStack.length;
    setHeightTool('move');
    await drag({ x: 0.75, y: 1.25 }, { x: 1.05, y: 1.45 }); // +0.3 in right, 0.2 in down the screen: dc +30, dr -20
    expect(heightMoveState()).toMatchObject({ floating: true, dc: 30, dr: -20 });
    expect(activeHeightLayer().raster.h).toBe(h0);
    expect(ed._undoStack.length).toBe(steps);
    expect(document.getElementById('heightMoveBar').hidden).toBe(false); // Drop / Cancel while floating
    key('Enter');
    await vi.waitFor(() => expect(activeHeightLayer().raster.h).not.toBe(h0));
    expect(ed._undoStack.length).toBe(steps + 1);
    expect(heightMoveState().floating).toBe(false);
    const d = decodedRaster(activeHeightLayer().raster);
    expect(at(d, 100, 40)).toBe(f16Round(0.2)); expect(at(d, 129, 30)).toBe(f16Round(0.2)); // the new place: c 80..129, r 30..79
    expect(at(d, 60, 90)).toBe(0); expect(at(d, 90, 85)).toBe(0);                              // the hole left behind
    expect(at(d, 130, 40)).toBe(0); expect(at(d, 100, 29)).toBe(0);
    const sel = heightSelection().mask;
    expect(at(sel, 100, 40)).toBe(1); expect(at(sel, 60, 90)).toBe(0);
    expect(document.getElementById('heightMoveBar').hidden).toBe(true);
  });

  it('Esc cancels: everything back, no step; arrows nudge 1 px, Shift 10 px; a tool switch drops', async () => {
    await block();
    const h0 = activeHeightLayer().raster.h, steps = ed._undoStack.length;
    setHeightTool('move');
    await drag({ x: 0.75, y: 1.25 }, { x: 1.05, y: 1.25 });
    key('Escape');
    expect(heightMoveState().floating).toBe(false);
    expect(heightMoveState().tool).toBe('move'); // Esc cancels the move, it does not leave the tool
    expect(activeHeightLayer().raster.h).toBe(h0);
    expect(ed._undoStack.length).toBe(steps);
    expect(at(heightSelection().mask, 50, 50)).toBe(1);
    key('ArrowRight'); key('ArrowUp', { shiftKey: true });
    expect(heightMoveState()).toMatchObject({ floating: true, dc: 1, dr: 10 });
    setHeightTool('brush');
    await vi.waitFor(() => expect(activeHeightLayer().raster.h).not.toBe(h0));
    expect(ed._undoStack.length).toBe(steps + 1);
    const d = decodedRaster(activeHeightLayer().raster);
    expect(at(d, 100, 109)).toBe(f16Round(0.2)); expect(at(d, 50, 55)).toBe(0); expect(at(d, 51, 60)).toBe(f16Round(0.2));
  });

  it('no selection, a LAYER row picked: the drag moves the whole layer; on a board-size patch pixels pushed off the board are lost (and the note says so)', async () => {
    await newHeightPatch();
    await fillHeight({ heightIn: 0.1 }); // the whole layer
    setHeightTool('move');
    await drag({ x: 1, y: 1 }, { x: 1.5, y: 1 }); // +50 px
    key('Enter');
    await vi.waitFor(() => expect(heightMoveState().pending).toBe(0));
    expect(statusText()).toMatch(/10000 px went past the board edge and were cut off\. Undo brings them back/); // a board-size patch cannot grow
    await drag({ x: 1.5, y: 1 }, { x: 1, y: 1 }); // back -50 px
    key('Enter');
    await vi.waitFor(() => expect(heightMoveState().pending).toBe(0));
    const d = decodedRaster(activeHeightLayer().raster);
    expect(at(d, 10, 100)).toBe(f16Round(0.1)); expect(at(d, 149, 100)).toBe(f16Round(0.1));
    expect(at(d, 150, 100)).toBe(0); expect(at(d, 199, 3)).toBe(0); // the strip pushed off the right edge is gone
    expect(activeHeightLayer().position).toEqual({ x: 0, y: 0 });
  });

  // owner 2026-12-27 ("Can't move height maps in pixel"): by the list's pick -- the FEATURE row: the drag moves the whole patch
  // (its position, any layer kind, one step on the release); a LAYER row: that layer's pixels, an image layer's too
  const statusText = () => { const s = document.getElementById('heightStatus'); return s && !s.hidden ? s.textContent : ''; };
  // a 20 x 20 picture: a white disc (radius 7 px) on black
  const disc = () => ({ width: 20, height: 20, bits: 8, values: Float32Array.from({ length: 400 }, (_, i) => ((i % 20) - 10) ** 2 + (Math.floor(i / 20) - 10) ** 2 < 49 ? 1 : 0) });
  const centroid = (d, cols) => { let s0 = 0, sc = 0, sr = 0; d.forEach((v, k) => { if (v > 0.5) { s0++; sc += k % cols; sr += Math.floor(k / cols); } }); return [sc / s0, sr / s0]; };
  it('the FEATURE row picked, no selection: the drag moves the whole patch (position), not its pixels; ONE step on the release', async () => {
    await newHeightPatch();
    await fillHeight({ heightIn: 0.1 });
    setHeightRowScope(() => 'feature');
    const h0 = activeHeightLayer().raster.h, steps = ed._undoStack.length;
    setHeightTool('move');
    heightBrushHandler.start(ed, { x: 1, y: 1 }, {});
    heightBrushHandler.update(ed, { x: 1.5, y: 0.8 }, {}); // +0.5 in right, 0.2 in up the screen
    expect(heightMoveState().floating).toBe(false);
    expect(activeHeightLayer().position).toEqual({ x: 0, y: 0 }); // nothing written mid-drag
    await heightBrushHandler.finish(ed);
    expect(activeHeightLayer().position.x).toBeCloseTo(0.5, 6);
    expect(activeHeightLayer().position.y).toBeCloseTo(0.2, 6);
    expect(activeHeightLayer().raster.h).toBe(h0);
    expect(ed._undoStack.length).toBe(steps + 1);
  });

  it('the FEATURE row picked: an imported heightmap patch moves by the dragged amount; ONE undo puts it back', async () => {
    const { takeUndoParts, restoreUndoParts } = await import('../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js');
    ed.pushState = function () { this._undoStack.push(takeUndoParts()); };
    await addImagePatch('disc', disc(), { position: { x: -0.25, y: 0.1 }, rotation: 15, sizeIn: { w: 0.5, h: 0.5 } }, { what: 'import' });
    setHeightRowScope(() => 'feature');
    const rec0 = activeHeightLayer(), before = ed._undoStack.length;
    expect(patchLayers(rec0)[0].kind).toBe('image');
    setHeightTool('move');
    await drag({ x: 0.75, y: 0.9 }, { x: 1.05, y: 0.6 }); // +0.3 in right, 0.3 in up
    const rec = activeHeightLayer();
    expect(rec.position.x).toBeCloseTo(0.05, 6);
    expect(rec.position.y).toBeCloseTo(0.4, 6);
    expect(rec.rotation).toBe(15); expect(rec.sizeIn).toEqual({ w: 0.5, h: 0.5 });
    expect(patchLayers(rec)[0].raster).toBe(patchLayers(rec0)[0].raster); // the pixels are the same stored raster
    expect(ed._undoStack.length).toBe(before + 1);
    restoreUndoParts(ed._undoStack[before - 1]);
    expect(activeHeightLayer().position).toEqual({ x: -0.25, y: 0.1 });
  });

  it('the FEATURE row: a click (no travel) writes nothing; a cancelled drag (a pinch) puts the patch back', async () => {
    await addImagePatch('disc', disc(), { position: { x: 0, y: 0 }, rotation: 0, sizeIn: { w: 0.5, h: 0.5 } });
    setHeightRowScope(() => 'feature');
    const steps = ed._undoStack.length;
    setHeightTool('move');
    heightBrushHandler.start(ed, { x: 1, y: 1 }, {}); await heightBrushHandler.finish(ed);
    expect(ed._undoStack.length).toBe(steps);
    heightBrushHandler.start(ed, { x: 1, y: 1 }, {});
    heightBrushHandler.update(ed, { x: 1.4, y: 1 }, {});
    ed._heightTool.cancel();
    await heightBrushHandler.finish(ed);
    expect(activeHeightLayer().position).toEqual({ x: 0, y: 0 });
    expect(ed._undoStack.length).toBe(steps);
  });

  it('a LAYER row picked: an image layer\'s pixels move (its u16 encoding kept, the patch stays put); ONE undo restores them', async () => {
    const { takeUndoParts, restoreUndoParts } = await import('../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js');
    ed.pushState = function () { this._undoStack.push(takeUndoParts()); };
    await addImagePatch('disc', disc(), { position: { x: 0, y: 0 }, rotation: 0, sizeIn: { w: 1, h: 1 } }); // 100 x 100 px
    const l0 = patchLayers(activeHeightLayer())[0], before = ed._undoStack.length;
    const c0 = centroid(decodedRaster(l0.raster), 100);
    setHeightTool('move');
    await drag({ x: 1, y: 1 }, { x: 1.1, y: 0.95 }); // +10 px right, +5 px up (the disc, c / r 15..85, stays on the patch)
    expect(heightMoveState().floating).toBe(false); // the layer box (Fred 2026-12-29): stored on the release, nothing floats
    await vi.waitFor(() => expect(patchLayers(activeHeightLayer())[0].raster.h).not.toBe(l0.raster.h));
    const l1 = patchLayers(activeHeightLayer())[0];
    expect(l1.raster.enc).toBe(l0.raster.enc); expect(l1.raster.enc).toBe('u16-deflate-b64');
    expect(l1.kind).toBe('image'); expect(l1.mapping).toEqual(l0.mapping);
    const c1 = centroid(decodedRaster(l1.raster), 100);
    expect(c1[0] - c0[0]).toBeCloseTo(10, 6); expect(c1[1] - c0[1]).toBeCloseTo(5, 6);
    expect(activeHeightLayer().position).toEqual({ x: 0, y: 0 });
    expect(ed._undoStack.length).toBe(before + 1);
    expect(statusText()).not.toMatch(/paint layer above/i);
    restoreUndoParts(ed._undoStack[before - 1]);
    expect(patchLayers(activeHeightLayer())[0].raster.h).toBe(l0.raster.h);
  });

  it('a Mid-grey = 0 image layer: the place it leaves is mid-grey (no change), not black', async () => {
    await addImagePatch('disc', disc(), { position: { x: 0, y: 0 }, rotation: 0, sizeIn: { w: 1, h: 1 } });
    const l0 = patchLayers(activeHeightLayer())[0];
    setPatchLayerField(l0.id, ['mapping', 'zero'], 'mid');
    const h0 = patchLayers(activeHeightLayer())[0].raster.h;
    setHeightTool('move');
    await drag({ x: 1, y: 1 }, { x: 1.3, y: 1 }); // +30 px
    key('Enter');
    await vi.waitFor(() => expect(patchLayers(activeHeightLayer())[0].raster.h).not.toBe(h0));
    const d = decodedRaster(patchLayers(activeHeightLayer())[0].raster);
    expect(patchLayers(activeHeightLayer())[0].raster.cols).toBe(130); // black is content here: the whole layer moved, the patch grew
    expect(d[50 * 130 + 5]).toBeCloseTo(0.5, 4);   // came in from the left edge: mid-grey
    expect(d[50 * 130 + 40]).toBeCloseTo(0, 4);    // c 40 holds what was at c 10 (black, outside the disc): moved, kept black
  });

  it('an image layer WITH a selection: its selected pixels move; Select never shows the paint tools\' note', async () => {
    await addImagePatch('disc', disc(), { position: { x: 0, y: 0 }, rotation: 0, sizeIn: { w: 1, h: 1 } });
    setHeightTool('brush');
    await paintHeightStroke([[0, 0], [0.1, 0]]); // a paint tool on an image layer: its note
    expect(statusText()).toMatch(/paint layer above/i);
    selectHeightRect([-0.25, -0.25], [0.25, 0.25]);
    setHeightTool('move');
    expect(statusText()).not.toMatch(/paint layer above/i); // the tool switch cleared it
    await drag({ x: 1, y: 1 }, { x: 1.3, y: 1 });
    expect(heightMoveState()).toMatchObject({ floating: true, dc: 30 });
    expect(statusText()).not.toMatch(/paint layer above/i);
  });

  // owner 2026-12-27: a layer dragged past its patch's edge GROWS the patch (every layer padded in its own encoding, the
  // centre moved so nothing else moves on the board), up to the board's edge; ONE undo restores the exact record
  describe('a layer dragged past the patch edge grows the patch', () => {
    const sum = (d) => d.reduce((a, v) => a + v, 0);
    const layerData = (rec, id) => decodedRaster(patchLayers(rec).find((l) => l.id === id).raster);
    /** layer `id`'s value at board point [X, Y] (nearest pixel; null off the patch) */
    const sampleAt = (rec, id, X, Y) => {
      const q = boardToPatchPixel(rec, X, Y), g = patchLayers(rec).find((l) => l.id === id).raster;
      const c = Math.round(q.c), r = Math.round(q.r);
      return q.inside && c >= 0 && r >= 0 && c < g.cols && r < g.rows ? layerData(rec, id)[r * g.cols + c] : null;
    };
    /** a 1 x 1 in image patch (the disc) at [X, Y] turned `rot`, a painted paint layer above it; the image layer picked */
    async function twoLayers(X = 0, Y = 0, rot = 0) {
      const { takeUndoParts } = await import('../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js');
      ed.pushState = function () { this._undoStack.push(takeUndoParts()); };
      await addImagePatch('disc', disc(), { position: { x: X, y: Y }, rotation: rot, sizeIn: { w: 1, h: 1 } });
      const imageId = patchLayers(activeHeightLayer())[0].id;
      const paint = await addPaintLayer();
      setHeightTool('brush');
      await paintHeightStroke([[X - 0.3, Y + 0.3], [X + 0.3, Y - 0.2]], { sizeIn: 0.15, amountIn: 0.1 });
      selectPatchLayer(imageId);
      setHeightTool('move');
      return { imageId, paintId: paint.id };
    }
    const onOld = (vals, old) => vals.filter((_, i) => old[i] !== null); // the board points that were on the patch before
    const pts = (X, Y) => { const out = []; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) out.push([X + i * 0.11 + 0.0023, Y + j * 0.11 + 0.0031]); return out; }; // (off the pixel-centre ties)
    async function dragDrop(p0, p1) { await drag(p0, p1); key('Enter'); await vi.waitFor(() => expect(heightMoveState().pending).toBe(0)); }

    it('grows on the side the content left by: the layer whole (same pixel sum), the other layer still at the same board points, size and centre moved', async () => {
      const { imageId, paintId } = await twoLayers();
      const rec0 = activeHeightLayer(), d0 = layerData(rec0, imageId), s0 = sum(d0), samples = pts(0, 0).map(([X, Y]) => sampleAt(rec0, paintId, X, Y));
      let maxC = 0; d0.forEach((v, k) => { if (v !== 0) maxC = Math.max(maxC, k % 100); });          // the disc's right-most pixel (~85)
      await dragDrop({ x: 1, y: 1 }, { x: 1.3, y: 1 }); // +30 px: the disc would leave the 100 px patch by maxC + 30 - 99
      const C = maxC + 30 + 1, rec = activeHeightLayer(), img = patchLayers(rec).find((l) => l.id === imageId);
      expect(C).toBeGreaterThan(100);
      expect([img.raster.cols, img.raster.rows]).toEqual([C, 100]);
      for (const l of patchLayers(rec)) expect([l.raster.cols, l.raster.rows]).toEqual([C, 100]); // every layer padded
      expect(img.raster.enc).toBe('u16-deflate-b64'); expect(patchLayers(rec).find((l) => l.id === paintId).raster.enc).toBe('f16-deflate-b64');
      expect(rec.sizeIn.w).toBeCloseTo(C / 100, 9); expect(rec.sizeIn.h).toBeCloseTo(1, 9);
      expect(rec.position.x).toBeCloseTo((C - 100) / 200, 9); expect(rec.position.y).toBeCloseTo(0, 9);
      expect(sum(layerData(rec, imageId))).toBeCloseTo(s0, 3);                                        // nothing cut off
      expect(onOld(pts(0, 0).map(([X, Y]) => sampleAt(rec, paintId, X, Y)), samples)).toEqual(onOld(samples, samples)); // the paint did not move
      expect(statusText()).toBe('');
    });

    it('a turned patch grows along its own axes; the other layer stays put on the board', async () => {
      const { imageId, paintId } = await twoLayers(0.1, -0.1, 30);
      const rec0 = activeHeightLayer(), s0 = sum(layerData(rec0, imageId)), samples = pts(0.1, -0.1).map(([X, Y]) => sampleAt(rec0, paintId, X, Y));
      await dragDrop({ x: 1.1, y: 1.1 }, { x: 1.4, y: 1.1 }); // 0.3 in right on the board: along the patch's turned pixels
      const rec = activeHeightLayer(), g = patchLayers(rec)[0].raster;
      expect(g.cols).toBeGreaterThan(100);
      expect(rec.rotation).toBe(30);
      expect(sum(layerData(rec, imageId))).toBeCloseTo(s0, 3);
      expect(onOld(pts(0.1, -0.1).map(([X, Y]) => sampleAt(rec, paintId, X, Y)), samples)).toEqual(onOld(samples, samples)); // (a point off the old patch reads 0 on the grown one)
    });

    it('ONE undo puts back the exact patch record', async () => {
      const { restoreUndoParts } = await import('../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js');
      await twoLayers();
      const was = JSON.stringify(activeHeightLayer()), before = ed._undoStack.length;
      await dragDrop({ x: 1, y: 1 }, { x: 1.3, y: 1.2 });
      expect(ed._undoStack.length).toBe(before + 1);
      expect(JSON.stringify(activeHeightLayer())).not.toBe(was);
      restoreUndoParts(ed._undoStack[before - 1]);
      expect(JSON.stringify(activeHeightLayer())).toBe(was);
    });

    it('it grows only to the board edge: past it the content is cut and the note says so', async () => {
      const { imageId } = await twoLayers(0.5, 0); // the patch's right edge IS the board's (x = 1)
      const s0 = sum(layerData(activeHeightLayer(), imageId));
      await dragDrop({ x: 1.5, y: 1 }, { x: 1.8, y: 1 });
      const rec = activeHeightLayer();
      expect(patchLayers(rec)[0].raster.cols).toBe(100);
      expect(rec.sizeIn).toEqual({ w: 1, h: 1 }); expect(rec.position).toEqual({ x: 0.5, y: 0 });
      expect(sum(layerData(rec, imageId))).toBeLessThan(s0 - 1);
      expect(statusText()).toMatch(/px went past the board edge and were cut off/);
    });

    it('a Mid-grey = 0 image grows with mid-grey (no change) where nothing was, the paint layer with 0', async () => {
      const { imageId, paintId } = await twoLayers();
      setPatchLayerField(imageId, ['mapping', 'zero'], 'mid');
      setHeightTool('move');
      await dragDrop({ x: 1, y: 1 }, { x: 1.2, y: 1 }); // black is content on a Mid-grey = 0 image: the whole layer moves 20 px
      const rec = activeHeightLayer(), img = layerData(rec, imageId), pnt = layerData(rec, paintId);
      expect(patchLayers(rec)[0].raster.cols).toBe(120);
      expect(img[50 * 120 + 5]).toBeCloseTo(0.5, 4);   // the strip it left: mid-grey
      expect(img[50 * 120 + 115]).toBeCloseTo(0, 4);   // the grown strip: the image's black, moved there
      expect(pnt[50 * 120 + 115]).toBe(0);              // the paint layer's grown strip: nothing
    });
  });

  it('Alt+drag on a selection moves the marquee only: no pixel changes, no step', async () => {
    await block();
    const h0 = activeHeightLayer().raster.h, steps = ed._undoStack.length;
    setHeightTool('move');
    await drag({ x: 0.75, y: 1.25 }, { x: 1.25, y: 1.25 }, { altKey: true }); // +50 px
    expect(heightMoveState().floating).toBe(false);
    expect(activeHeightLayer().raster.h).toBe(h0);
    expect(ed._undoStack.length).toBe(steps);
    const m = heightSelection().mask;
    expect(at(m, 100, 60)).toBe(1); expect(at(m, 60, 60)).toBe(0);
  });

  it('the Drop / Cancel buttons (touch): Cancel puts it back, Drop stores it; each at least 28 px tall', async () => {
    await block();
    const h0 = activeHeightLayer().raster.h;
    setHeightTool('move');
    await drag({ x: 0.75, y: 1.25 }, { x: 1.05, y: 1.25 }, { pointerType: 'touch' });
    const drop = document.getElementById('heightMoveDrop'), cancel = document.getElementById('heightMoveCancel');
    for (const b of [drop, cancel]) expect(parseFloat(b.style.minHeight)).toBeGreaterThanOrEqual(28);
    cancel.click();
    expect(heightMoveState().floating).toBe(false);
    expect(activeHeightLayer().raster.h).toBe(h0);
    await drag({ x: 0.75, y: 1.25 }, { x: 1.05, y: 1.25 }, { pointerType: 'touch' });
    drop.click();
    await vi.waitFor(() => expect(activeHeightLayer().raster.h).not.toBe(h0));
  });

  it('the editor\'s Apply drops a floating piece (it is stored), its Cancel throws it away', async () => {
    await block();
    const h0 = activeHeightLayer().raster.h;
    setHeightTool('move');
    await drag({ x: 0.75, y: 1.25 }, { x: 1.05, y: 1.25 });
    document.getElementById('editorCancel').dispatchEvent(new Event('pointerdown'));
    expect(heightMoveState().floating).toBe(false);
    expect(activeHeightLayer().raster.h).toBe(h0);
    await drag({ x: 0.75, y: 1.25 }, { x: 1.05, y: 1.25 });
    document.getElementById('editorApply').dispatchEvent(new Event('pointerdown'));
    await vi.waitFor(() => expect(activeHeightLayer().raster.h).not.toBe(h0));
    expect(at(decodedRaster(activeHeightLayer().raster), 120, 60)).toBe(f16Round(0.2));
  });

  it('a drop is undone by ONE editor undo step (the raster before the lift comes back)', async () => {
    const { takeUndoParts, restoreUndoParts } = await import('../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js');
    ed.pushState = function () { this._undoStack.push(takeUndoParts()); };
    await block();
    const h0 = activeHeightLayer().raster.h, before = ed._undoStack.length;
    setHeightTool('move');
    await drag({ x: 0.75, y: 1.25 }, { x: 1.05, y: 1.25 });
    key('Enter');
    await vi.waitFor(() => expect(ed._undoStack.length).toBe(before + 1));
    restoreUndoParts(ed._undoStack[before - 1]);
    expect(activeHeightLayer().raster.h).toBe(h0);
  });

  it('a brush stroke while floating is impossible without leaving the tool: switching to the brush drops first', async () => {
    await block();
    setHeightTool('move');
    await drag({ x: 0.75, y: 1.25 }, { x: 1.05, y: 1.25 });
    setHeightTool('brush');
    await paintHeightStroke([[0.8, 0.8], [0.85, 0.8]], { sizeIn: 0.05 });
    const d = decodedRaster(activeHeightLayer().raster);
    expect(at(d, 100, 60)).toBe(f16Round(0.2)); // the dropped piece is in the stored raster under the new stroke
  });

  // owner 2026-11-27 ("in pixel, the marquee selection should move pixel"): the selection tools move their pixels too
  describe('a selection tool: a drag that starts inside the selection moves its pixels', () => {
    const rasterNow = () => Array.from(decodedRaster(activeHeightLayer().raster));
    it('the Marquee is ONE tool with a Rectangle / Ellipse shape; old selectRect / selectEllipse ids open on it', () => {
      const ids = HEIGHT_TOOLS.map((t) => t.id);
      expect(ids).toContain('marquee'); expect(ids).not.toContain('selectRect'); expect(ids).not.toContain('selectEllipse');
      expect(ids).toContain('move'); expect(HEIGHT_TOOLS.find((t) => t.id === 'move').label).toBe('Select');
      setHeightField('selShape', 'ellipse');
      setHeightTool('move'); setHeightTool('marquee');
      expect(heightMoveState().tool).toBe('marquee');
      setHeightTool('selectRect');                       // a stored old id
      expect(heightMoveState().tool).toBe('marquee'); expect(heightToolSettings('select').shape).toBe('rect');
      setHeightTool('selectEllipse');
      expect(heightMoveState().tool).toBe('marquee'); expect(heightToolSettings('select').shape).toBe('ellipse');
      expect(document.querySelector('#editorToolbarHeight [data-height-tool="marquee"]')).toBeTruthy();
      for (const id of ['marquee', 'selectLasso']) expect(HEIGHT_TOOLS.find((x) => x.id === id).title).toMatch(/drag inside the selection to move its pixels/i);
    });
    it('the shape setting switches what a drag makes (rect <-> ellipse) and the rail icon follows it', async () => {
      await newHeightPatch();
      setHeightTool('marquee');
      await drag({ x: 0.5, y: 0.5 }, { x: 1.5, y: 1.5 }); // rectangle: the corner pixel is in
      expect(at(heightSelection().mask, 55, 55)).toBe(1);
      setHeightField('selShape', 'ellipse');
      await drag({ x: 0.5, y: 0.5 }, { x: 1.5, y: 1.5 }); // ellipse: the corner is out
      expect(at(heightSelection().mask, 55, 55)).toBe(0); expect(at(heightSelection().mask, 100, 100)).toBe(1);
    });
    it('inside: the pixels float and Enter stores ONE step; outside: a new selection, the pixels untouched', async () => {
      await block();
      const h0 = activeHeightLayer().raster.h, steps = ed._undoStack.length;
      setHeightTool('marquee');
      await drag({ x: 1.5, y: 0.5 }, { x: 1.8, y: 0.7 }); // starts OUTSIDE the block: a new selection
      expect(heightMoveState().floating).toBe(false);
      expect(activeHeightLayer().raster.h).toBe(h0);
      expect(at(heightSelection().mask, 160, 140)).toBe(1); expect(at(heightSelection().mask, 60, 60)).toBe(0);
      selectHeightRect([-0.5, -0.5], [0, 0]);
      await drag({ x: 0.75, y: 1.25 }, { x: 1.05, y: 1.45 }); // starts INSIDE: +30 px right, 20 px down the screen
      expect(heightMoveState()).toMatchObject({ floating: true, dc: 30, dr: -20 });
      key('Enter');
      await vi.waitFor(() => expect(activeHeightLayer().raster.h).not.toBe(h0));
      expect(ed._undoStack.length).toBe(steps + 1);
      const d = decodedRaster(activeHeightLayer().raster);
      expect(at(d, 100, 40)).toBe(f16Round(0.2)); expect(at(d, 60, 90)).toBe(0);
    });
    it('Esc after an inside drag restores the layer exactly; one undo step undoes an Enter', async () => {
      const { takeUndoParts, restoreUndoParts } = await import('../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js');
      ed.pushState = function () { this._undoStack.push(takeUndoParts()); };
      await block();
      const h0 = activeHeightLayer().raster.h, before = ed._undoStack.length, was = rasterNow();
      setHeightTool('marquee');
      await drag({ x: 0.75, y: 1.25 }, { x: 0.95, y: 1.25 });
      expect(heightMoveState().floating).toBe(true);
      key('Escape');
      expect(heightMoveState().floating).toBe(false);
      expect(rasterNow()).toEqual(was);
      expect(ed._undoStack.length).toBe(before);
      await drag({ x: 0.75, y: 1.25 }, { x: 0.95, y: 1.25 });
      key('Enter');
      await vi.waitFor(() => expect(ed._undoStack.length).toBe(before + 1));
      restoreUndoParts(ed._undoStack[before - 1]);
      expect(activeHeightLayer().raster.h).toBe(h0);
    });
    it('a click inside lifts nothing; a click outside deselects; with a piece floating it is committed first, then deselected', async () => {
      await block();
      const h0 = activeHeightLayer().raster.h;
      setHeightTool('marquee');
      heightBrushHandler.start(ed, { x: 0.75, y: 1.25 }, {}); await heightBrushHandler.finish(ed); // a click INSIDE
      expect(heightMoveState().floating).toBe(false); expect(heightSelection()).toBeTruthy();
      heightBrushHandler.start(ed, { x: 1.7, y: 0.3 }, {}); await heightBrushHandler.finish(ed);   // a click OUTSIDE
      expect(heightSelection()).toBeNull();
      expect(activeHeightLayer().raster.h).toBe(h0);
      selectHeightRect([-0.5, -0.5], [0, 0]);
      await drag({ x: 0.75, y: 1.25 }, { x: 0.95, y: 1.25 });
      expect(heightMoveState().floating).toBe(true);
      heightBrushHandler.start(ed, { x: 1.7, y: 0.3 }, {}); await heightBrushHandler.finish(ed);
      expect(heightMoveState().floating).toBe(false);
      expect(heightSelection()).toBeNull();
      await vi.waitFor(() => expect(activeHeightLayer().raster.h).not.toBe(h0)); // committed
      expect(at(decodedRaster(activeHeightLayer().raster), 110, 60)).toBe(f16Round(0.2));
    });
    it('Shift / Alt outside never deselect on a click; Shift (add) and Alt (subtract) inside select instead of moving', async () => {
      await block();
      const h0 = activeHeightLayer().raster.h;
      setHeightTool('marquee');
      heightBrushHandler.start(ed, { x: 1.7, y: 0.3 }, { shiftKey: true }); await heightBrushHandler.finish(ed);
      heightBrushHandler.start(ed, { x: 1.7, y: 0.3 }, { altKey: true }); await heightBrushHandler.finish(ed);
      expect(heightSelection()).toBeTruthy();
      await drag({ x: 0.9, y: 1.25 }, { x: 1.2, y: 1.5 }, { shiftKey: true });
      expect(heightMoveState().floating).toBe(false);
      expect(activeHeightLayer().raster.h).toBe(h0);
    });
    it('the Lasso and a touch drag move too; the Wand: a drag inside moves, a click still picks', async () => {
      await block();
      setHeightTool('selectLasso');
      await drag({ x: 0.75, y: 1.25 }, { x: 0.95, y: 1.25 }, { pointerType: 'touch' });
      expect(heightMoveState().floating).toBe(true);
      key('Escape');
      setHeightTool('wand');
      await drag({ x: 0.75, y: 1.25 }, { x: 0.95, y: 1.25 });
      expect(heightMoveState().floating).toBe(true);
      key('Escape');
      heightBrushHandler.start(ed, { x: 0.75, y: 1.25 }, {}); await heightBrushHandler.finish(ed); // a click inside: the wand picks
      expect(heightMoveState().floating).toBe(false);
      expect(heightSelection()).toBeTruthy();
    });
    it('the canvas shows a move cursor over the selection with a selection tool', async () => {
      await block();
      setHeightTool('marquee');
      const box = document.getElementById('editorCanvasContainer');
      heightBrushHandler.hover(ed, { x: 0.75, y: 1.25 });
      expect(box.style.cursor).toBe('move');
      heightBrushHandler.hover(ed, { x: 1.7, y: 0.3 });
      expect(box.style.cursor).toBe('');
    });
  });
});
