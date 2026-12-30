/**
 * The emoji burn (editor/editor-emoji-burn.js; the owner 2026-12-26: "Emoji aren't the same from platform to platform,
 * that's fine, but then allow to burn them in the file"). An emoji text becomes fixed geometry in the project:
 *   'Convert to Pixel'  a Pixel patch at the glyph's box (main/height-panel.js addImagePatch, the import's image layer)
 *   'Burn in as Vector' editor shapes with the Noto fills (editor-expand-commit.js commitExpandedPaths)
 * each from a LOOK: Noto (fetched; here a mocked fetch answering the REAL Noto dove, tests/fixtures/noto/emoji_u1f54a.svg)
 * or 'as shown on this device' (the device's glyph drawn on a canvas; here a stand-in picture). One undo each; a failure
 * leaves the text untouched.
 *
 * The editor is a stand-in with the real undo mechanism's shape (editor.js: a stack whose top is the current state, each
 * entry = the drawing + the declared undo parts, editor/undo-parts.js), so the Pixel patch's 'heightLayers' part rides in
 * the same step as the drawing, exactly as in the app.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { NOTO_EMOJI_BASE } from '../bspline-frame-builder/b-spline-gen/html/core/noto-emoji.js';
import { takeUndoParts, restoreUndoParts } from '../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js';
import { decodedRaster, ensureRasterDecoded } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { initHeightPanel, _resetHeightPanelForTests } from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import {
  burnEmojiText, EMOJI_BURN_DEPS, EMOJI_LOOK_KEY, lastEmojiLook, isEmojiText, notoCells, notoShapes, bakePathD,
} from '../bspline-frame-builder/b-spline-gen/html/editor/editor-emoji-burn.js';
import { matchingItems, openContextMenu } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-context-menu.js';
import { expandCurrent } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-expand.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DOVE_SVG = readFileSync(path.join(HERE, 'fixtures/noto/emoji_u1f54a.svg'), 'utf8');
const DOVE = '\u{1F54A}\uFE0F'; // 🕊️ as typed (with its emoji variation selector)
const NS = 'http://www.w3.org/2000/svg';

// ── the stand-ins ───────────────────────────────────────────────────────────────────────────────────────────────────
const IDENT = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
function wrap(node) {
  const w = {
    node,
    get type() { return node.tagName.toLowerCase(); },
    attr(k, v) {
      if (v === undefined) return node.getAttribute(k);
      if (v === null) node.removeAttribute(k); else node.setAttribute(k, String(v));
      return w;
    },
    fill(c) { node.setAttribute('fill', c); return w; },
    stroke(c) { node.setAttribute('stroke', c); return w; },
    matrix() {
      const m = /matrix\(([^)]+)\)/.exec(node.getAttribute('transform') || '');
      if (!m) return { ...IDENT };
      const [a, b, c, d, e, f] = m[1].split(/[\s,]+/).map(Number);
      return { a, b, c, d, e, f };
    },
    remove() { node.remove(); return w; },
  };
  return w;
}
function makeEditor() {
  const g = document.createElementNS(NS, 'g');
  document.body.appendChild(g);
  const ed = {
    _sketchLayer: { node: g, children: () => ({ toArray: () => [...g.children].map(wrap) }), path(d) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); g.appendChild(p); return wrap(p); } },
    _layers: [{ id: 'L1', name: 'Layer 1', visible: true }],
    _undoStack: [],
    _selected: [],
    _snapshotState() { return { svg: g.innerHTML, parts: takeUndoParts() }; },
    pushState() { this._undoStack.push(this._snapshotState()); },
    undo() { this._undoStack.pop(); const top = this._undoStack[this._undoStack.length - 1]; g.innerHTML = top.svg; restoreUndoParts(top.parts); },
    _select(el) { this._selected = [el]; },
    _selectMany(els) { this._selected = els.slice(); },
    _deselect() { this._selected = []; },
    _notifyChange() {},
  };
  return ed;
}
/** A committed editor text (one line tspan, as editor-text-baseline.js buildTspans leaves it). */
function addText(ed, content, attrs = {}) {
  const t = document.createElementNS(NS, 'text');
  const all = { x: 2, y: 3, 'font-size': 1, 'font-family': 'Arial', 'text-anchor': 'start', fill: '#123456', 'data-layer': 'L1', ...attrs };
  for (const [k, v] of Object.entries(all)) t.setAttribute(k, String(v));
  const ts = document.createElementNS(NS, 'tspan');
  ts.textContent = content;
  t.appendChild(ts);
  ed._sketchLayer.node.appendChild(t);
  ed.pushState(); // the text tool's own commit step
  return wrap(t);
}
const okText = (body) => ({ ok: true, status: 200, text: async () => body });
/** The Noto fetch, mocked: the real dove for its computed file name, 404 for anything else. Records each URL. */
function notoFetch() {
  const urls = [];
  const fn = async (url) => { urls.push(url); return url === `${NOTO_EMOJI_BASE}emoji_u1f54a.svg` ? okText(DOVE_SVG) : { ok: false, status: 404, text: async () => '' }; };
  return { fn, urls };
}
/** The Noto picture's raster, a stand-in for the browser's: each cell's square filled light grey, the rest transparent. */
function fakePaintSvgCells(cells, box, w, h) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (const c of cells) {
    const x0 = Math.round(((c.x - box.x) / box.w) * w), x1 = Math.round(((c.x + c.size - box.x) / box.w) * w);
    const y0 = Math.round(((c.y - box.y) / box.h) * h), y1 = Math.round(((c.y + c.size - box.y) / box.h) * h);
    // the dove's body (E0E0E0) on the cell's middle half; the cell's rim stays transparent
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const inner = x >= x0 + (x1 - x0) / 4 && x < x1 - (x1 - x0) / 4 && y >= y0 + (y1 - y0) / 4 && y < y1 - (y1 - y0) / 4;
      if (inner) rgba.set([0xe0, 0xe0, 0xe0, 255], (y * w + x) * 4);
    }
  }
  return Promise.resolve({ width: w, height: h, rgba });
}
/** The device's glyph, a stand-in for fillText on a canvas: a 40 x 40 px picture whose middle 20 x 20 is an opaque yellow
 *  disc-ish square, covering 1.2 x 1.2 text units round the anchor (0.1 left, 0.9 up). */
function fakeDeviceGlyphs() {
  const calls = [];
  const fn = async (args) => {
    calls.push(args);
    const W = 40, H = 40, rgba = new Uint8ClampedArray(W * H * 4);
    for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) rgba.set([255, 200, 0, 255], (y * W + x) * 4);
    return { width: W, height: H, rgba, box: { x: -0.1, y: -0.9, w: 1.2, h: 1.2 } };
  };
  return { fn, calls };
}
const deps = (over = {}) => ({ ...EMOJI_BURN_DEPS, paintSvgCells: fakePaintSvgCells, heightPanel: async () => import('../bspline-frame-builder/b-spline-gen/html/main/height-panel.js'), ...over });
const paths = (ed) => [...ed._sketchLayer.node.querySelectorAll('path')];
const texts = (ed) => [...ed._sketchLayer.node.querySelectorAll('text')];
const patchLayersOf = (rec) => (Array.isArray(rec.layers) ? rec.layers : [rec]);
/** Every coordinate pair of a baked path (only absolute M / L / C / Z come out of bakePathD). */
const pairs = (d) => { const n = (d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) || []).map(Number); const out = []; for (let i = 0; i + 1 < n.length; i += 2) out.push([n[i], n[i + 1]]); return out; };

let ed;
const saved = {};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  Object.assign(saved, { hl: P.heightLayers, w: P.widthIn, h: P.heightIn });
  P.widthIn = 7; P.heightIn = 9; P.heightLayers = DEFAULT.heightLayers;
  document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div>';
  localStorage.removeItem(EMOJI_LOOK_KEY);
  _resetHeightPanelForTests();
  ed = makeEditor();
  window.svgEditor = ed;
  initHeightPanel({});
  ed.pushState(); // the opened board's own first entry
});
afterEach(() => { P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h; delete window.svgEditor; vi.useRealTimers(); });

describe('the shared fit: the Noto picture sits in the text\'s em box', () => {
  it('one cell per emoji along the baseline (font-size, x/y, text-anchor)', () => {
    const t = addText(ed, DOVE);
    expect(notoCells(t, 1)).toEqual([{ x: 2.1, y: 3 - 0.86, size: 1 }]);
    const mid = addText(ed, DOVE + DOVE, { 'text-anchor': 'middle', 'font-size': 2 });
    const cells = notoCells(mid, 2);
    expect(cells.map((c) => +c.x.toFixed(6))).toEqual([-0.2, 2.2]); // the pair's 4.8 em centred on x = 2, each picture 0.2 into its cell
    expect(cells[0].size).toBe(2);
  });
  it('the real dove parses to its 10 filled shapes (the fill:none stroke left out), in paint order with their fills', () => {
    const { viewBox, shapes } = notoShapes(DOVE_SVG);
    expect(viewBox).toEqual({ x: 0, y: 0, w: 128, h: 128 });
    expect(shapes.map((s) => s.fill.toUpperCase())).toEqual(['#6B7E37', '#6B7E37', '#6B7E37', '#6B7E37', '#B0B0B0', '#E0E0E0', '#B0B0B0', '#B0B0B0', '#2D2D2D', '#FFC300']);
  });
  it('baking: arcs become cubics, the matrix lands on every point', () => {
    const d = bakePathD('M0 0A1 1 0 0 1 2 0Z', { a: 2, b: 0, c: 0, d: 2, e: 10, f: 0 });
    expect(d.startsWith('M10 0C')).toBe(true);
    expect(d).not.toMatch(/A/);
    expect(d).toMatch(/12 -2C.*14 0L10 0Z$/); // the arc's top at (12, -2): radius 1 x 2; the close back to the start
  });
});

describe('Burn in as Vector (Noto)', () => {
  it('the dove text becomes its 10 shapes with the Noto fills, inside the glyph box, in the text\'s layer; ONE undo restores the text', async () => {
    const t = addText(ed, DOVE);
    const f = notoFetch();
    const steps = ed._undoStack.length;
    const r = await burnEmojiText(ed, t, { target: 'vector', look: 'noto', deps: deps({ fetch: f.fn }) });
    expect(r.reason).toBeUndefined();
    expect(r.ok).toBe(true);
    expect(f.urls).toEqual([`${NOTO_EMOJI_BASE}emoji_u1f54a.svg`]); // the name core/noto-emoji.js computes, FE0F dropped
    expect(texts(ed)).toHaveLength(0);
    const ps = paths(ed);
    expect(ps).toHaveLength(10);
    expect(ps.map((p) => p.getAttribute('fill').toUpperCase())).toEqual(['#6B7E37', '#6B7E37', '#6B7E37', '#6B7E37', '#B0B0B0', '#E0E0E0', '#B0B0B0', '#B0B0B0', '#2D2D2D', '#FFC300']);
    expect(ps.every((p) => p.getAttribute('data-layer') === 'L1' && p.getAttribute('stroke') === 'none' && !p.hasAttribute('transform'))).toBe(true);
    // the glyph's box: x 2.1 .. 3.1, y 2.14 .. 3.14 (one em, the baseline at y = 3)
    const pts = ps.flatMap((p) => pairs(p.getAttribute('d')));
    expect(pts.length).toBeGreaterThan(100);
    for (const [x, y] of pts) { expect(x).toBeGreaterThanOrEqual(2.1 - 1e-3); expect(x).toBeLessThanOrEqual(3.1 + 1e-3); expect(y).toBeGreaterThanOrEqual(2.14 - 1e-3); expect(y).toBeLessThanOrEqual(3.14 + 1e-3); }
    expect(ed._selected).toHaveLength(10);
    expect(ed._undoStack.length).toBe(steps + 1);
    ed.undo();
    expect(paths(ed)).toHaveLength(0);
    expect(texts(ed)).toHaveLength(1);
    expect(texts(ed)[0].textContent).toBe(DOVE);
  });
  it('a turned text: the shapes follow its transform', async () => {
    const t = addText(ed, DOVE, { transform: 'matrix(0,1,-1,0,5,0)' }); // 90 degrees (screen clockwise), then 5 right
    expect((await burnEmojiText(ed, t, { target: 'vector', look: 'noto', deps: deps({ fetch: notoFetch().fn }) })).ok).toBe(true);
    expect(paths(ed)).toHaveLength(10);
    // local box x 2.1..3.1, y 2.14..3.14 -> world x = 5 - y (1.86..2.86), y = x (2.1..3.1)
    for (const [x, y] of paths(ed).flatMap((p) => pairs(p.getAttribute('d')))) {
      expect(x).toBeGreaterThanOrEqual(1.86 - 1e-3); expect(x).toBeLessThanOrEqual(2.86 + 1e-3);
      expect(y).toBeGreaterThanOrEqual(2.1 - 1e-3); expect(y).toBeLessThanOrEqual(3.1 + 1e-3);
    }
  });
});

describe('Convert to Pixel (Noto)', () => {
  it('a new Pixel patch at the glyph box: brightness -> height by the import\'s default, transparent = 0; the text removed; ONE undo restores both', async () => {
    const t = addText(ed, DOVE);
    const before = P.heightLayers;
    const steps = ed._undoStack.length;
    const r = await burnEmojiText(ed, t, { target: 'pixel', look: 'noto', deps: deps({ fetch: notoFetch().fn }) });
    expect(r.reason).toBeUndefined();
    expect(r.ok).toBe(true);
    expect(P.heightLayers).toHaveLength(before.length + 1);
    const rec = P.heightLayers[P.heightLayers.length - 1];
    // the box 2.1..3.1 x 2.14..3.14 on a 7 x 9 board: centre (2.6, 2.64) -> x -0.9, y +1.86 (+Y up)
    expect(rec.position.x).toBeCloseTo(-0.9, 9);
    expect(rec.position.y).toBeCloseTo(1.86, 9);
    expect(rec.rotation).toBe(0);
    expect(rec.sizeIn.w).toBeCloseTo(1, 9);
    expect(rec.sizeIn.h).toBeCloseTo(1, 9);
    expect(rec.layers).toHaveLength(1);
    const layer = rec.layers[0];
    expect(layer).toMatchObject({ kind: 'image', mapping: { zero: 'black', whiteIn: 0.25, darkIn: 0.25 } });
    expect(layer.raster).toMatchObject({ cols: 100, rows: 100 });
    await ensureRasterDecoded(layer.raster);
    const v = decodedRaster(layer.raster);
    expect(v[0]).toBe(0); // a corner: transparent -> no height
    expect(v[50 * 100 + 50]).toBeCloseTo(0xe0 / 255, 3); // the middle: the light grey's brightness
    expect(texts(ed)).toHaveLength(0);
    expect(ed._undoStack.length).toBe(steps + 1);
    ed.undo();
    expect(P.heightLayers).toBe(before);
    expect(texts(ed)).toHaveLength(1);
  });
  it('the layer keeps its vector source as the Noto URL (Fred 2026-12-29: re-rasterised sharp when the layer box scales it); the device look keeps none', async () => {
    const t = addText(ed, DOVE);
    const nf = notoFetch();
    expect((await burnEmojiText(ed, t, { target: 'pixel', look: 'noto', deps: deps({ fetch: nf.fn }) })).ok).toBe(true);
    const layer = P.heightLayers[P.heightLayers.length - 1].layers[0];
    expect(layer.vectorSource).toEqual({ kind: 'svg-url', cells: [{ url: `${NOTO_EMOJI_BASE}emoji_u1f54a.svg`, x: 0, y: 0, w: 1, h: 1 }] });
    expect(layer.xform).toMatchObject({ sizeIn: { w: 1, h: 1 }, scale: { x: 1, y: 1 }, turn: 0, rasterH: layer.raster.h });
    expect(JSON.stringify(layer.vectorSource)).not.toMatch(/<svg/); // the project keeps the reference, not the markup
    // the re-raster: the URL fetched once (then remembered), the picture drawn through the burn's own painter at the asked size
    const { paintVectorSource } = await import('../bspline-frame-builder/b-spline-gen/html/editor/editor-emoji-burn.js');
    const painted = vi.fn(fakePaintSvgCells);
    const before = nf.urls.length;
    const img = await paintVectorSource(layer.vectorSource, 300, 300, deps({ fetch: nf.fn, paintSvgCells: painted }));
    await paintVectorSource(layer.vectorSource, 120, 120, deps({ fetch: nf.fn, paintSvgCells: painted }));
    expect(nf.urls.length - before).toBeLessThanOrEqual(1);
    expect(painted.mock.calls[0][0][0]).toMatchObject({ svg: DOVE_SVG, x: 0, y: 0, w: 1, h: 1 });
    expect([img.width, img.height]).toEqual([300, 300]);
    const t2 = addText(ed, DOVE);
    expect((await burnEmojiText(ed, t2, { target: 'pixel', look: 'device', deps: deps({ fetch: vi.fn(), paintDeviceGlyphs: fakeDeviceGlyphs().fn }) })).ok).toBe(true);
    const dl = patchLayersOf(P.heightLayers[P.heightLayers.length - 1]); // (laid into the selected feature: its newest layer)
    expect(dl).toHaveLength(2);
    expect(dl[1].vectorSource).toBeUndefined(); expect(dl[1].xform).toBeUndefined();
  });
  it('a turned text: the patch turns with it (the editor\'s clockwise 90 = the patch\'s -90)', async () => {
    const t = addText(ed, DOVE, { transform: 'matrix(0,1,-1,0,5,0)' });
    expect((await burnEmojiText(ed, t, { target: 'pixel', look: 'noto', deps: deps({ fetch: notoFetch().fn }) })).ok).toBe(true);
    const rec = P.heightLayers[P.heightLayers.length - 1];
    expect(rec.rotation).toBeCloseTo(-90, 9);
    expect(rec.position.x).toBeCloseTo(5 - 2.64 - 3.5, 9);
    expect(rec.position.y).toBeCloseTo(4.5 - 2.6, 9);
  });
});

describe('As shown on this device (the device\'s own glyph, no network)', () => {
  it('Pixel: the drawn glyph becomes the patch over its drawn box; no fetch at all', async () => {
    const t = addText(ed, DOVE);
    const g = fakeDeviceGlyphs();
    const fetch = vi.fn();
    const r = await burnEmojiText(ed, t, { target: 'pixel', look: 'device', deps: deps({ fetch, paintDeviceGlyphs: g.fn }) });
    expect(r.ok).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
    expect(g.calls[0]).toMatchObject({ text: DOVE, family: 'Arial', fontSize: 1, anchor: 'start', hanging: false });
    const rec = P.heightLayers[P.heightLayers.length - 1];
    // box: anchor (2, 3) + (-0.1, -0.9) .. 1.2 x 1.2 -> x 1.9..3.1, y 2.1..3.3; centre (2.5, 2.7)
    expect(rec.position.x).toBeCloseTo(-1, 9);
    expect(rec.position.y).toBeCloseTo(1.8, 9);
    expect(rec.sizeIn.w).toBeCloseTo(1.2, 9);
    await ensureRasterDecoded(rec.layers[0].raster);
    const v = decodedRaster(rec.layers[0].raster);
    const cols = rec.layers[0].raster.cols;
    expect(v[0]).toBe(0);
    expect(v[60 * cols + 60]).toBeCloseTo((255 + 200 + 0) / 3 / 255, 3); // the yellow's brightness (the import's mean)
    ed.undo();
    expect(P.heightLayers.length).toBe(DEFAULT.heightLayers.length);
    expect(texts(ed)).toHaveLength(1);
  });
  it('Vector: the drawn glyph\'s outline, traced, in the text\'s colour; ONE undo', async () => {
    const t = addText(ed, DOVE);
    const steps = ed._undoStack.length;
    const r = await burnEmojiText(ed, t, { target: 'vector', look: 'device', deps: deps({ paintDeviceGlyphs: fakeDeviceGlyphs().fn }) });
    expect(r.ok).toBe(true);
    const ps = paths(ed);
    expect(ps).toHaveLength(1);
    expect(ps[0].getAttribute('fill')).toBe('#123456');
    // the opaque square: px 10..30 of 40 over 1.9..3.1 -> 2.2..2.8 across, 2.4..3.0 down (the trace rounds its corners:
    // a control point may stand 0.1 out)
    const pts = pairs(ps[0].getAttribute('d'));
    expect(pts[0]).toEqual([2.2, 2.4]);
    for (const [x, y] of pts) { expect(x).toBeGreaterThan(2.09); expect(x).toBeLessThan(2.91); expect(y).toBeGreaterThan(2.29); expect(y).toBeLessThan(3.11); }
    expect(ed._undoStack.length).toBe(steps + 1);
    ed.undo();
    expect(paths(ed)).toHaveLength(0);
    expect(texts(ed)).toHaveLength(1);
  });
});

describe('the look is a per-device pick, remembered', () => {
  it('the menu offers both burns on an emoji text (not on words), each asking the look, the last pick checked', async () => {
    const t = addText(ed, DOVE);
    const words = addText(ed, 'Hello');
    const ids = (el) => matchingItems({ kind: 'text', el, editor: ed, selection: [el] }).map((i) => i.id);
    expect(ids(t)).toEqual(expect.arrayContaining(['emoji-pixel', 'emoji-vector']));
    expect(ids(words)).not.toContain('emoji-pixel');
    expect(isEmojiText(words)).toBe(false);
    const item = matchingItems({ kind: 'text', el: t, editor: ed, selection: [t] }).find((i) => i.id === 'emoji-pixel');
    expect(item.submenu(ed, { el: t }).map((s) => [s.label, s.checked])).toEqual([['Noto (the same on every device)', true], ['As shown on this device', false]]);
    expect(lastEmojiLook()).toBe('noto');
    await burnEmojiText(ed, t, { target: 'vector', look: 'device', deps: deps({ paintDeviceGlyphs: fakeDeviceGlyphs().fn }) });
    expect(localStorage.getItem(EMOJI_LOOK_KEY)).toBe('device');
    expect(lastEmojiLook()).toBe('device');
    const t2 = addText(ed, DOVE);
    expect(item.submenu(ed, { el: t2 }).map((s) => s.checked)).toEqual([false, true]);
  });
  it('the canvas menu end to end: Burn in as Vector > Noto burns it, and the pick closes the submenu too', async () => {
    const t = addText(ed, DOVE);
    const f = notoFetch();
    vi.stubGlobal('fetch', f.fn);
    try {
      openContextMenu(ed, { editor: ed, kind: 'text', el: t, selection: [t], point: null, cutIntent: null }, 10, 10);
      const row = [...document.querySelectorAll('.context-menu-row')].find((b) => b.textContent.includes('Burn in as Vector'));
      row.click();
      const look = [...document.querySelectorAll('.context-menu-popover')].pop();
      expect([...look.querySelectorAll('.context-menu-row')].map((b) => [b.textContent, b.getAttribute('aria-checked')])).toEqual([['Noto (the same on every device)', 'true'], ['As shown on this device', 'false']]);
      [...look.querySelectorAll('.context-menu-row')][0].click();
      expect(document.querySelectorAll('.context-menu-popover')).toHaveLength(0); // was: the submenu stayed open over the canvas
      for (let i = 0; i < 500 && paths(ed).length === 0; i++) await Promise.resolve(); // the burn runs on (fetch, parse, commit)
      expect(paths(ed)).toHaveLength(10);
    } finally { vi.unstubAllGlobals(); }
    expect(f.urls).toEqual([`${NOTO_EMOJI_BASE}emoji_u1f54a.svg`]);
  });
  it('Expand on an emoji text burns it in as Vector with the remembered look (no glyph trace)', async () => {
    const t = addText(ed, DOVE);
    ed._selectedElement = t;
    const f = notoFetch();
    vi.stubGlobal('fetch', f.fn);
    try { await expandCurrent(ed, 1, 15, 1, true); } finally { vi.unstubAllGlobals(); }
    expect(f.urls).toEqual([`${NOTO_EMOJI_BASE}emoji_u1f54a.svg`]);
    expect(paths(ed)).toHaveLength(10);
    expect(texts(ed)).toHaveLength(0);
  });
});

describe('a failure changes nothing', () => {
  const toastText = () => document.getElementById('cpmToastHost')?.textContent || '';
  for (const [name, fetch] of [['offline (fetch throws)', async () => { throw new TypeError('Failed to fetch'); }], ['a missing picture (404)', async () => ({ ok: false, status: 404, text: async () => '' })]]) {
    for (const target of ['vector', 'pixel']) {
      it(`${target}, ${name}: the text stays, no shape / patch, no undo step, a notice`, async () => {
        const t = addText(ed, DOVE);
        const before = P.heightLayers, steps = ed._undoStack.length, html = ed._sketchLayer.node.innerHTML;
        const r = await burnEmojiText(ed, t, { target, look: 'noto', deps: deps({ fetch }) });
        expect(r.ok).toBe(false);
        expect(ed._sketchLayer.node.innerHTML).toBe(html);
        expect(P.heightLayers).toBe(before);
        expect(ed._undoStack.length).toBe(steps);
        expect(toastText()).toMatch(target === 'pixel' ? /Could not convert the emoji to Pixel: / : /Could not burn in the emoji as Vector: /);
      });
    }
  }
  it('a text of words and emoji is refused (burn the emoji alone), untouched', async () => {
    const t = addText(ed, `${DOVE} peace`);
    const f = notoFetch();
    const r = await burnEmojiText(ed, t, { target: 'vector', look: 'noto', deps: deps({ fetch: f.fn }) });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/emoji only/);
    expect(f.urls).toHaveLength(0);
    expect(texts(ed)).toHaveLength(1);
  });
});
