/**
 * The Pixel TEXT stays re-editable (owner 2026-12-27: "pixel text burning happens too fast, I still need time to adjust the
 * image, at least save it as large so I can resize, or save a copy to edit the text?" -> "Keep words, re-editable"):
 *  - Enter still bakes at once, but SHARP (editor/editor-pixel-text.js PIXEL_TEXT_SHARP: the patch at 3x the Pixel density, so a
 *    3x resize still has 100 px/in under it) and the image layer keeps its words (`textSource`, core/height/compose.js);
 *  - 'Edit text' (the row menu, EDITOR_TREE menu) or a double-tap with the Text tool reopens the input prefilled; Enter re-bakes
 *    INTO THE SAME LAYER, the user's move / turn / resize kept; ONE undo step; Escape leaves it;
 *  - a layer baked before has no words: no Edit text, and it reads as before.
 *
 * The canvas is a stand-in with the 2D context's real shape (jsdom has none): its glyph box grows with the font's px and the
 * words' length, and it draws one solid block with anti-aliased (partly covered) edges, like a real glyph's.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { takeUndoParts, restoreUndoParts } from '../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js';
import { decodedRaster, ensureRasterDecoded } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { boardToPatchPixel, sampleRaster, HEIGHT_PX_PER_IN } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { patchGrid, textSourceOf, PIXEL_TEXT_SOURCE_FIELDS } from '../bspline-frame-builder/b-spline-gen/html/core/height/compose.js';
import {
  initHeightPanel, _resetHeightPanelForTests, setHeightTool, setHeightField, placeHeightText, rebakeHeightText, editHeightText, whenHeightIdle, addPaintLayer, addImagePatch,
} from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { bakePixelText, textPlacementNow, PIXEL_TEXT_DEPS, PIXEL_TEXT_SHARP } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-pixel-text.js';
import { heightBrushHandler } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-height-tool.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { rowMenuItems, menuOrderOf, STACK_VIEWS, EDITOR_TREE } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

const NS = 'http://www.w3.org/2000/svg';
function makeEditor() {
  const g = document.createElementNS(NS, 'g');
  document.body.appendChild(g);
  return {
    _sketchLayer: { node: g },
    _undoStack: [], _currentMode: 'select', _selected: [],
    setMode(m) { this._currentMode = m; },
    _snapshotState() { return { svg: g.innerHTML, parts: takeUndoParts() }; },
    pushState() { this._undoStack.push(this._snapshotState()); },
    undo() { this._undoStack.pop(); const top = this._undoStack[this._undoStack.length - 1]; g.innerHTML = top.svg; restoreUndoParts(top.parts); },
    _deselect() {}, _notifyChange() {},
  };
}
/** The 2D context: measureText from the font's px and the words' length; one block over [0.2137, 0.7863] x [0.25, 0.75] of the
 *  canvas, its edge columns / rows partly covered (anti-aliased). Records each fillText. */
const drawn = [];
function stubCanvas() {
  HTMLCanvasElement.prototype.getContext = function getContext() {
    return {
      font: '', textAlign: '', textBaseline: '', fillStyle: '',
      measureText(text) {
        const px = parseFloat((/([\d.]+)px/.exec(this.font) || [0, 100])[1]), n = Array.from(String(text)).length;
        return { actualBoundingBoxLeft: 0.3 * px * n, actualBoundingBoxRight: 0.3 * px * n, actualBoundingBoxAscent: 0.7 * px, actualBoundingBoxDescent: 0.2 * px };
      },
      fillText(text) { drawn.push({ text, font: this.font }); },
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
const at = (X, Y) => ({ x: X + P.widthIn / 2, y: P.heightIn / 2 - Y });
const last = () => P.heightLayers[P.heightLayers.length - 1];
const textLayer = (rec) => rec.layers[rec.layers.length - 1];
const enter = (input, key = 'Enter') => input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

let ed;
const saved = {};
const proto = HTMLCanvasElement.prototype.getContext;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  Object.assign(saved, { hl: P.heightLayers, w: P.widthIn, h: P.heightIn });
  P.widthIn = 7; P.heightIn = 9; P.heightLayers = DEFAULT.heightLayers;
  document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div><div id="editorToolBarGroup"><div id="editorToolBar"></div></div>';
  drawn.length = 0;
  stubCanvas();
  _resetHeightPanelForTests();
  ed = makeEditor();
  window.svgEditor = ed;
  initHeightPanel({});
  ed.pushState();
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = proto;
  P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h; delete window.svgEditor; setEditorTab('artwork'); vi.useRealTimers();
});
const settle = async () => { for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(0); await whenHeightIdle(); } };

/** The carve's view of patch `rec`'s top layer along its middle row: the 10 % -> 90 % rise of its left edge, in board inches
 *  (bilinear, core/height/layer.js sampleRaster through boardToPatchPixel -- the pass's own mapping). */
async function edgeWidthIn(rec) {
  const l = textLayer(rec);
  await ensureRasterDecoded(l.raster);
  const v = decodedRaster(l.raster), { cols, rows } = l.raster, board = { widthIn: P.widthIn, heightIn: P.heightIn };
  const y = rec.position.y, x0 = rec.position.x - rec.sizeIn.w / 2, step = 0.0005;
  const val = (x) => { const q = boardToPatchPixel(rec, x, y, board); return sampleRaster(v, cols, rows, q.c, q.r); };
  let peak = 0;
  for (let x = x0; x < rec.position.x; x += step) peak = Math.max(peak, val(x));
  let x10 = null, x90 = null;
  for (let x = x0; x < rec.position.x; x += step) {
    const s = val(x);
    if (x10 == null && s >= 0.1 * peak) x10 = x;
    if (s >= 0.9 * peak) { x90 = x; break; }
  }
  return x90 - x10;
}
function resize(rec, k) { setHeightField('sizeW', rec.sizeIn.w * k); setHeightField('sizeH', rec.sizeIn.h * k); return last(); }

describe('the bake keeps the words and is sharp', () => {
  it('a baked text layer keeps its source: words, font, size, turn, its anchor, its glyph box, scale 1, the patch it made', async () => {
    const r = await placeHeightText('AB', [1, 2], { sizeIn: 0.8, rotation: 30 });
    expect(r.ok).toBe(true);
    const rec = last(), src = textLayer(rec).textSource;
    expect(Object.keys(src).sort()).toEqual(PIXEL_TEXT_SOURCE_FIELDS.filter((f) => f !== 'turn').sort()); // turn: ABSENT = 0 (its own patch)
    expect(src).toMatchObject({ words: 'AB', weight: 'normal', sizeIn: 0.8, rotation: 30, at: { x: 1, y: 2 }, scale: { x: 1, y: 1 } });
    expect(src.family).toMatch(/Arial/);
    expect(src.box.w).toBeGreaterThan(0);
    expect(src.frame).toEqual({ position: rec.position, rotation: 30, sizeIn: rec.sizeIn });
    expect(textSourceOf(textLayer(rec))).not.toBeNull();
    expect(JSON.parse(JSON.stringify(rec)).layers[0].textSource).toEqual(src); // it saves with the project
  });
  it('resized 3x, the new bake\'s edges stay sharp: the 10-90 % edge rise under 0.02 in and under half the old 100 px/in bake\'s', async () => {
    await placeHeightText('AB', [0, 0], { sizeIn: 0.6 });
    const sharp = resize(last(), 3);
    // the bake before this change: the same words through the 100 px/in grid (addImagePatch without its density)
    const old = { ...PIXEL_TEXT_DEPS, heightPanel: async () => ({ addImagePatch: (n, img, place, o) => addImagePatch(n, img, place, { what: o.what }) }) };
    await bakePixelText('AB', [0, 0], { sizeIn: 0.6 }, old);
    const blurry = resize(last(), 3);
    const wSharp = await edgeWidthIn(sharp), wOld = await edgeWidthIn(blurry);
    expect(wOld).toBeGreaterThan(0.02);
    expect(wSharp).toBeLessThan(0.02);
    expect(wSharp).toBeLessThan(wOld / 2);
    const g = patchGrid(sharp);
    expect(g.cols / sharp.sizeIn.w).toBeCloseTo(HEIGHT_PX_PER_IN, -1); // 3x resized: 100 px/in, the carve's own density
  });
  it('a huge text gets a lower density (its grid under PIXEL_TEXT_SHARP.maxPx), never under 100 px/in', async () => {
    await placeHeightText('WWWWWWWWWWWW', [0, 0], { sizeIn: 4 });
    const g = patchGrid(last());
    expect(g.cols * g.rows).toBeLessThanOrEqual(PIXEL_TEXT_SHARP.maxPx * 1.01);
    expect(g.cols / last().sizeIn.w).toBeGreaterThanOrEqual(HEIGHT_PX_PER_IN - 0.5);
  });
});

describe('where a tap puts the text (owner 2026-12-27, iPad: it landed ~0.8 in above the tap)', () => {
  it('a finger tap: the input box is centred on the aim point (the touch marker, 40 px above the finger) and the baked words\' centre lands there', async () => {
    setEditorTab('height');
    setHeightTool('text');
    const g = document.getElementById('heightPatches');
    expect(g).not.toBeNull();
    g.getScreenCTM = () => ({ a: 70, b: 0, c: 0, d: 70, e: 28, f: 320 }); // 70 CSS px per inch, the board's corner at (28, 320)
    // the editor hands the tool the AIM point (editor-interaction.js handleStart: applyTouchMarkerOffset) and the finger's client
    const aim = at(0.5, 0.5), aimClient = { x: 70 * aim.x + 28, y: 70 * aim.y + 320 };
    heightBrushHandler.start(ed, aim, { pointerType: 'touch', clientX: aimClient.x, clientY: aimClient.y + 40 });
    await heightBrushHandler.finish(ed);
    const input = document.getElementById('heightTextInput');
    const box = { left: parseFloat(input.style.left), top: parseFloat(input.style.top), w: parseFloat(input.style.width), h: parseFloat(input.style.height || input.style.minHeight) };
    expect(box.left + box.w / 2).toBeCloseTo(aimClient.x, 6);
    expect(box.top + box.h / 2).toBeCloseTo(aimClient.y, 6); // not at the finger (40 px lower)
    expect(input.style.textAlign).toBe('center'); // the typed words centred in it, as they bake
    input.value = 'Hi';
    enter(input);
    await settle();
    const rec = last();
    expect(rec.position.x).toBeCloseTo(0.5, 6); // the glyphs' visual centre on the aim point, both ways
    expect(rec.position.y).toBeCloseTo(0.5, 6);
    expect(textSourceOf(textLayer(rec)).at).toEqual({ x: 0.5, y: 0.5 });
  });
});

describe('Edit text re-bakes the SAME layer, the user\'s placement kept, ONE undo step', () => {
  it('moved, turned and resized 3x since the bake: Edit text + Enter keeps the layer id, the anchor where it now is and the 3x', async () => {
    await placeHeightText('AB', [1, 2], { sizeIn: 0.6 });
    const id = last().id, layerId = textLayer(last()).id, p0 = last().position;
    setHeightField('posX', p0.x + 0.5); setHeightField('posY', p0.y - 0.25); setHeightField('rotation', 30);
    resize(last(), 3);
    const moved = last();
    // where the tap point went: from the patch centre (1 - p0.x, 2 - p0.y), x3, turned 30 degrees, from the moved centre
    const a = Math.PI / 6, lx = 3 * (1 - p0.x), ly = 3 * (2 - p0.y);
    const want = [moved.position.x + lx * Math.cos(a) - ly * Math.sin(a), moved.position.y + lx * Math.sin(a) + ly * Math.cos(a)];
    const steps = ed._undoStack.length, before = P.heightLayers, oldW = moved.sizeIn.w;
    expect(await editHeightText(id, layerId)).toBe(true);
    const input = document.getElementById('heightTextInput');
    expect(input.value).toBe('AB'); // prefilled
    expect(document.querySelector('[data-height-bar="textSizeIn"]')).not.toBeNull(); // the Text tool is on, its size the bake's
    input.value = 'ABCD';
    enter(input);
    await settle();
    expect(document.getElementById('heightTextInput')).toBeNull();
    const rec = last(), src = textSourceOf(textLayer(rec));
    expect(P.heightLayers).toHaveLength(before.length); // no new patch
    expect(rec.id).toBe(id);
    expect(textLayer(rec).id).toBe(layerId);
    expect(src.words).toBe('ABCD');
    expect(rec.rotation).toBe(30);
    expect(src.scale.x).toBeCloseTo(3, 6);
    const now = textPlacementNow(rec, src).at;
    expect(now[0]).toBeCloseTo(want[0], 6);
    expect(now[1]).toBeCloseTo(want[1], 6);
    expect(rec.position.x).toBeCloseTo(want[0], 6); // the same anchor rule as the bake: the new words' centre on it
    expect(rec.position.y).toBeCloseTo(want[1], 6);
    expect(rec.sizeIn.w).toBeGreaterThan(1.5 * oldW); // four letters, still 3x
    expect(rec.name).toBe('ABCD'); // a name that said the old words follows
    expect(ed._undoStack.length).toBe(steps + 1);
    ed.undo(); // ONE undo: the old words and pixels
    expect(P.heightLayers).toBe(before);
    expect(textSourceOf(textLayer(last())).words).toBe('AB');
  });
  it('a double-tap on the text with the Text tool opens it prefilled; Enter re-bakes it; Escape leaves it as it was', async () => {
    setEditorTab('height');
    setHeightTool('text');
    await placeHeightText('Hi', [0, 0], { sizeIn: 1 });
    const id = last().id, layerId = textLayer(last()).id, c = last().position;
    const tap = async () => { heightBrushHandler.start(ed, at(c.x, c.y), { pointerType: 'touch', clientX: 200, clientY: 300 }); await heightBrushHandler.finish(ed); };
    await tap(); await tap();
    await settle();
    let input = document.getElementById('heightTextInput');
    expect(input.value).toBe('Hi');
    const before = P.heightLayers, steps = ed._undoStack.length;
    input.value = 'Hello';
    enter(input, 'Escape');
    await settle();
    expect(P.heightLayers).toBe(before); // unchanged
    expect(ed._undoStack.length).toBe(steps);
    await vi.advanceTimersByTimeAsync(1000);
    await tap(); await tap();
    await settle();
    input = document.getElementById('heightTextInput');
    input.value = 'Hello';
    enter(input);
    await settle();
    expect(last().id).toBe(id);
    expect(textLayer(last()).id).toBe(layerId);
    expect(textSourceOf(textLayer(last())).words).toBe('Hello');
    expect(ed._undoStack.length).toBe(steps + 1);
  });
  it('in a patch holding other layers too, the re-bake keeps the patch\'s grid (their pixels never move)', async () => {
    await placeHeightText('AB', [0, 0], { sizeIn: 0.6 });
    const id = last().id, layerId = textLayer(last()).id;
    await addPaintLayer();
    await settle();
    const g = patchGrid(last()), place = { position: last().position, sizeIn: last().sizeIn };
    const r = await rebakeHeightText(id, layerId, 'A');
    expect(r.ok).toBe(true);
    const rec = last(), l = rec.layers.find((x) => x.id === layerId);
    expect(patchGrid(rec)).toEqual(g);
    expect({ position: rec.position, sizeIn: rec.sizeIn }).toEqual(place);
    expect(textSourceOf(l).words).toBe('A');
    await ensureRasterDecoded(l.raster);
    expect(Math.max(...decodedRaster(l.raster))).toBeGreaterThan(0.5); // the new words are in it
  });
});

describe('the row menu: Edit text only on a layer that holds words', () => {
  it('a new text layer and its Pixel row offer Edit text in both menus (editor, sidebar); its run opens the input', async () => {
    await placeHeightText('AB', [0, 0]);
    const rec = last(), l = textLayer(rec);
    expect(EDITOR_TREE.menu.order).toContain('editText');
    expect(menuOrderOf(STACK_VIEWS.editor)).toContain('editText');
    expect(menuOrderOf(STACK_VIEWS.sidebar)).toContain('editText');
    expect(rowMenuItems({ kind: 'paint', patch: rec.id, id: String(l.id) }).map((m) => m.id)).toContain('editText');
    const m = rowMenuItems({ kind: 'patch', id: rec.id }).find((x) => x.id === 'editText');
    expect(m.label()).toBe('Edit text');
    await m.run({ kind: 'patch', id: rec.id }, null);
    await settle();
    expect(document.getElementById('heightTextInput').value).toBe('AB');
  });
  it('a text layer baked before (no words stored) offers no Edit text, and it is left exactly as it was', async () => {
    await placeHeightText('AB', [0, 0]);
    const { textSource, ...plain } = textLayer(last());
    P.heightLayers = [...P.heightLayers.slice(0, -1), { ...last(), layers: [plain] }];
    const rec = last(), json = JSON.stringify(P.heightLayers);
    expect(rowMenuItems({ kind: 'paint', patch: rec.id, id: String(plain.id) }).map((m) => m.id)).not.toContain('editText');
    expect(rowMenuItems({ kind: 'patch', id: rec.id }).map((m) => m.id)).not.toContain('editText');
    expect(await editHeightText(rec.id)).toBe(false);
    expect((await rebakeHeightText(rec.id, plain.id, 'X')).ok).toBe(false);
    expect(document.getElementById('heightTextInput')).toBeNull();
    expect(JSON.stringify(P.heightLayers)).toBe(json);
  });
});
