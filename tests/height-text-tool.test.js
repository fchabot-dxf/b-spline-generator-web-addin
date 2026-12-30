/**
 * The Pixel TEXT tool (owner 2026-12-26: "keep vector editable and bake pixel"; "add a Text tool to the Pixel editor: type text or
 * emoji, and it's drawn straight into a Pixel patch in your device's font"). Tap the board, type in a real input, Enter: the text
 * is drawn with the device's own font (canvas fillText: editor/editor-emoji-burn.js paintDeviceGlyphs, the same step as the emoji
 * burn's 'As shown on this device') and becomes ONE new Pixel patch, ONE undo step; it is pixels afterwards, not text. Vector text
 * (emoji included) stays editable text. A saved board is never touched.
 *
 * The canvas is a stand-in with the 2D context's real shape (jsdom has none): measureText, fillText, getImageData.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { takeUndoParts, restoreUndoParts } from '../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js';
import { decodedRaster, ensureRasterDecoded } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import {
  initHeightPanel, _resetHeightPanelForTests, setHeightTool, setHeightField, placeHeightText, whenHeightIdle, HEIGHT_TOOLS, TOOL_DEFAULTS,
} from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { EDITOR_TOOL_BAR } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { heightBrushHandler } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-height-tool.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { burnEmojiText, EMOJI_BURN_DEPS } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-emoji-burn.js';

const DOVE = '\u{1F54A}\uFE0F';
const NS = 'http://www.w3.org/2000/svg';

// ── the stand-ins ───────────────────────────────────────────────────────────────────────────────────────────────────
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
/** A committed Vector text (one line tspan). */
function addText(ed, content) {
  const t = document.createElementNS(NS, 'text');
  for (const [k, v] of Object.entries({ x: 1, y: 1, 'font-size': 1, 'font-family': 'Arial', 'text-anchor': 'start', fill: '#123456' })) t.setAttribute(k, String(v));
  const ts = document.createElementNS(NS, 'tspan');
  ts.textContent = content;
  t.appendChild(ts);
  ed._sketchLayer.node.appendChild(t);
  ed.pushState();
  return t;
}
/** The 2D canvas context: a yellow block over the middle half of whatever size the canvas is; records each fillText. */
const drawn = [];
function stubCanvas() {
  HTMLCanvasElement.prototype.getContext = function getContext() {
    const c = this;
    return {
      font: '', textAlign: '', textBaseline: '', fillStyle: '',
      measureText: () => ({ actualBoundingBoxLeft: 200, actualBoundingBoxRight: 200, actualBoundingBoxAscent: 300, actualBoundingBoxDescent: 40 }),
      fillText(text) { drawn.push({ text, font: this.font }); },
      getImageData(x, y, w, h) {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let r = h / 4; r < (3 * h) / 4; r++) for (let q = w / 4; q < (3 * w) / 4; q++) data.set([255, 200, 0, 255], (r * w + q) * 4);
        return { data, width: w, height: h };
      },
    };
  };
}
const texts = (ed) => [...ed._sketchLayer.node.querySelectorAll('text')];
const at = (X, Y) => ({ x: X + P.widthIn / 2, y: P.heightIn / 2 - Y });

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
  ed.pushState(); // the opened board's own first entry
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = proto;
  P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h; delete window.svgEditor; setEditorTab('artwork'); vi.useRealTimers();
});
const settle = async () => { for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(0); await whenHeightIdle(); } };

describe('the tool is declared once, in the Pixel rail', () => {
  it('a Text row of HEIGHT_TOOLS wears the Lucide "type" icon, and the rail shows it (no second table)', () => {
    expect(HEIGHT_TOOLS.map((t) => t.id)).toContain('text');
    const b = document.querySelector('#editorToolbarHeight [data-height-tool="text"]');
    expect(b).not.toBeNull();
    expect(b.textContent.trim()).toBe(''); // a picture, not a glyph
    expect(b.querySelector('svg')).not.toBeNull();
    expect(b.querySelector('svg').outerHTML).toContain('M12 4v16'); // Lucide type: the stem
  });
  it('its options are the context bar\'s own row: size and rotation, declared with the other tools\' controls', () => {
    expect(EDITOR_TOOL_BAR.height.text.map((i) => i.control)).toEqual(['textSizeIn', 'textRotation']);
    expect(TOOL_DEFAULTS.text).toEqual({ sizeIn: 0.6, rotation: 0 });
    setHeightTool('text');
    setHeightField('textSizeIn', 1.2); setHeightField('textRotation', 90);
    expect(document.querySelector('[data-height-bar="textSizeIn"]')).not.toBeNull();
  });
});

describe('placing text bakes ONE Pixel patch (no text element), ONE undo step', () => {
  it('a dove emoji: one new patch at the tap, no <text>, drawn with this device\'s font; Undo removes the patch', async () => {
    const before = P.heightLayers, steps = ed._undoStack.length;
    const r = await placeHeightText(DOVE, [1, 2], { sizeIn: 1 });
    expect(r.ok).toBe(true);
    expect(P.heightLayers).toHaveLength(before.length + 1);
    expect(texts(ed)).toHaveLength(0);
    expect(drawn).toHaveLength(1);
    expect(drawn[0].text).toBe(DOVE);
    expect(drawn[0].font).toMatch(/Arial/); // the device's own font stack: canvas fillText, no fetched picture
    expect(ed._undoStack.length).toBe(steps + 1);
    const rec = P.heightLayers[P.heightLayers.length - 1];
    expect(rec.layers[0]).toMatchObject({ kind: 'image', mapping: { zero: 'black' } }); // the import's default mapping
    await ensureRasterDecoded(rec.layers[0].raster);
    const v = decodedRaster(rec.layers[0].raster), cols = rec.layers[0].raster.cols, rows = rec.layers[0].raster.rows;
    expect(v[0]).toBe(0);
    expect(v[Math.floor(rows / 2) * cols + Math.floor(cols / 2)]).toBeGreaterThan(0.5);
    ed.undo();
    expect(P.heightLayers).toBe(before); // one Undo: back to what it was
  });
  it('the text\'s visual centre sits on the tap point and turns about it (counter-clockwise, the Text rotation)', async () => {
    // owner 2026-12-27 (iPad: the text landed ~0.8 in above the tap): the glyphs' box centre on the tap, not their baseline
    await placeHeightText('A', [1, 2], { sizeIn: 1, rotation: 0 });
    const flat = P.heightLayers[P.heightLayers.length - 1];
    expect(flat.position.x).toBeCloseTo(1, 6);
    expect(flat.position.y).toBeCloseTo(2, 6);
    expect(flat.rotation).toBe(0);
    // a second text goes INTO the selected Pixel feature (owner 2026-12-29), turned in it: its own turn, its centre on the tap
    await placeHeightText('A', [1, 2], { sizeIn: 1, rotation: 90 });
    expect(P.heightLayers[P.heightLayers.length - 1].id).toBe(flat.id);
    const into = P.heightLayers[P.heightLayers.length - 1].layers.at(-1).textSource;
    expect(into.turn).toBe(90);
    expect(into.at.x).toBeCloseTo(1, 6);
    expect(into.at.y).toBeCloseTo(2, 6);
    // on a board with no Pixel feature, the turned text makes its own patch, turned about its centre
    P.heightLayers = [];
    await placeHeightText('A', [1, 2], { sizeIn: 1, rotation: 90 });
    const turned = P.heightLayers[P.heightLayers.length - 1];
    expect(turned.rotation).toBe(90);
    expect(turned.position.x).toBeCloseTo(1, 6); // turned about its own centre: it stays on the tap
    expect(turned.position.y).toBeCloseTo(2, 6);
  });
  it('typing in the tool\'s real input and Enter does the same: ONE patch, the input gone, no text', async () => {
    setEditorTab('height');
    setHeightTool('text');
    const steps = ed._undoStack.length, n = P.heightLayers.length;
    heightBrushHandler.start(ed, at(0.5, 0.5), { pointerType: 'touch', clientX: 200, clientY: 300 });
    await heightBrushHandler.finish(ed);
    const input = document.getElementById('heightTextInput');
    expect(input).not.toBeNull();
    expect(document.activeElement).toBe(input); // a focused real input: the soft keyboard opens
    expect(parseFloat(input.style.fontSize)).toBeGreaterThanOrEqual(16); // no iOS zoom on focus
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(28);
    input.value = DOVE;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(document.getElementById('heightTextInput')).toBeNull();
    expect(P.heightLayers).toHaveLength(n + 1);
    expect(texts(ed)).toHaveLength(0);
    expect(ed._undoStack.length).toBe(steps + 1);
    const rec = P.heightLayers[P.heightLayers.length - 1];
    expect(rec.position.x).toBeCloseTo(0.5, 6); // the tapped board point (0.5, 0.5 from the centre)
  });
  it('a touch tap\'s ghost mouse events steal the focus at once: the input takes it back (no commit); a real tap away later commits', async () => {
    setEditorTab('height');
    setHeightTool('text');
    const n = P.heightLayers.length;
    heightBrushHandler.start(ed, at(0, 0), { pointerType: 'touch', clientX: 100, clientY: 100 });
    await heightBrushHandler.finish(ed);
    const input = document.getElementById('heightTextInput');
    input.value = 'ab';
    input.blur(); // the compatibility mousedown on the canvas, right after the tap
    await vi.advanceTimersByTimeAsync(5);
    expect(document.getElementById('heightTextInput')).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(P.heightLayers).toHaveLength(n);
    await new Promise((r) => { vi.useRealTimers(); setTimeout(r, 450); }); // past the grace
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    input.blur(); // tapping away
    await settle();
    expect(document.getElementById('heightTextInput')).toBeNull();
    expect(P.heightLayers).toHaveLength(n + 1);
  });
  it('Escape drops the typing: nothing is added', async () => {
    setEditorTab('height');
    setHeightTool('text');
    const n = P.heightLayers.length, steps = ed._undoStack.length;
    heightBrushHandler.start(ed, at(0, 0), { clientX: 100, clientY: 100 });
    await heightBrushHandler.finish(ed);
    const input = document.getElementById('heightTextInput');
    input.value = 'x';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(document.getElementById('heightTextInput')).toBeNull();
    expect(P.heightLayers).toHaveLength(n);
    expect(ed._undoStack.length).toBe(steps);
  });
  it('an empty input adds nothing', async () => {
    const n = P.heightLayers.length;
    expect((await placeHeightText('   ', [0, 0])).ok).toBe(false);
    expect(P.heightLayers).toHaveLength(n);
  });
});

describe('Vector text is untouched: it stays editable text', () => {
  it('an emoji Vector text stays a <text> (no auto-burn) with its markup unchanged, even after Pixel text is placed', async () => {
    const t = addText(ed, DOVE);
    const html = ed._sketchLayer.node.innerHTML;
    await placeHeightText('hi', [0, 0]);
    expect(texts(ed)).toHaveLength(1);
    expect(texts(ed)[0].textContent).toBe(DOVE);
    expect(ed._sketchLayer.node.innerHTML).toBe(html);
    expect(t.isConnected).toBe(true);
  });
  it('the right-click burn is still the only way to turn a Vector emoji into Pixel (it still works)', async () => {
    const t = addText(ed, DOVE);
    const wrapEl = { node: t, get type() { return 'text'; }, attr: (k) => t.getAttribute(k), matrix: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), remove: () => t.remove() };
    const g = async () => ({ width: 40, height: 40, rgba: new Uint8ClampedArray(40 * 40 * 4).fill(255), box: { x: -0.1, y: -0.9, w: 1.2, h: 1.2 } });
    const r = await burnEmojiText(ed, wrapEl, { target: 'pixel', look: 'device', deps: { ...EMOJI_BURN_DEPS, paintDeviceGlyphs: g } });
    expect(r.ok).toBe(true);
    expect(texts(ed)).toHaveLength(0);
  });
});

describe('a saved board is unaffected', () => {
  it('loading a board (its patches, its emoji text) and merely arming / leaving the Text tool changes nothing', async () => {
    addText(ed, DOVE);
    const layers = P.heightLayers, html = ed._sketchLayer.node.innerHTML, json = JSON.stringify(P.heightLayers);
    setEditorTab('height');
    setHeightTool('text');
    setHeightTool('brush');
    await settle();
    expect(P.heightLayers).toBe(layers);
    expect(JSON.stringify(P.heightLayers)).toBe(json);
    expect(ed._sketchLayer.node.innerHTML).toBe(html);
    expect(TOOL_DEFAULTS.text).toEqual({ sizeIn: 0.6, rotation: 0 }); // UI state: never in the saved project
    expect(Object.keys(P).some((k) => /pixelText|heightText/i.test(k))).toBe(false);
  });
});
