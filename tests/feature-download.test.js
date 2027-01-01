/**
 * EACH FEATURE ITS OWN FILE (Fred 2026-12-25: "Can we save each feature image file independently" -- "Oui dans chaque
 * feature"): a feature row's menu, in BOTH lists (the main app's Features list and the 2D editor's Layers tree), holds
 * "Download", declared once (main/download-menu.js FEATURE_DOWNLOADS, by feature type), each type through the exporter the
 * app already has:
 *  - Vector: the SVG download of that feature's layers only (no other feature's art, no bricks, no frame);
 *  - Bricks: the SVG download of the bricks only, each brick its role COLOUR (not the flat height grey) and the grout its
 *    colour, even on a board shown in the Height look;
 *  - Lattice: the SVG download of its kind layers only, each piece in its kind colour;
 *  - Pixel: the patch's 16-bit heightmap PNG (that patch's, not the active one's);
 *  - Mesh: no entry (the app keeps no original STL bytes);
 * named '<board name> - <feature name>.<ext>', sanitised.
 * Real shapes: the palette's own sidebar + editor drawer markup (initSidebarTabs + initLayerStack, as the app wires them), an
 * editor roster as the app keeps it after a Lattice Generate, a two-layer Vector, bricks laid by the real brick tool
 * (runBricks + repaintGrout), the real SVG exporter (editor-io.js saveSvgDownload), a real Pixel patch (height-panel.js).
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PNG_LIB, decodePng16 } from './height-png16.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));
// the heightmap PNG library is loaded from its CDN on first use: the test's real 16-bit PNG writer stands in (its shapes)
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/height/import.js', async (orig) => ({ ...(await orig()), loadPngLib: async () => PNG_LIB }));
const project = vi.hoisted(() => ({ name: null }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/cloud-project-manager.js', async (orig) => ({ ...(await orig()), currentProjectName: () => project.name }));

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { FEATURE_DOWNLOADS, featureFileName, downloadFeature } from '../bspline-frame-builder/b-spline-gen/html/main/download-menu.js';
import { runBricks, repaintGrout, frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { saveSvgDownload } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-io.js';
import { paletteOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/palette.js';
import { initHeightPanel, newHeightPatch, activeHeightLayer, _resetHeightPanelForTests, applyHeightGradient, pickHeightPatch } from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder', 'brickSettings'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let caught = [];
beforeEach(() => { caught = []; window.saveAs = (blob, name) => caught.push({ blob, name }); project.name = 'Oak: 7x9 / test'; });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  delete window.saveAs;
  S._resetLayerStackForTests();
  document.querySelectorAll('.context-menu-popover').forEach((n) => n.remove());
  try { localStorage.clear(); } catch (_) { /* none */ }
  setEditorTab('artwork');
});

const NS = 'http://www.w3.org/2000/svg';
/** The editor as the app holds it: its roster (a two-layer Vector "Lines", a second Vector "Other", a generated Lattice
 *  Rails / Ties / Nodes, the Wall's brick layer) and a real drawing node the svg.js-shaped calls write into. */
function mkEditor() {
  const node = document.createElementNS(NS, 'g');
  const wrap = (el) => {
    const api = {
      node: el, type: el.tagName.toLowerCase(),
      fill: (v) => { if (typeof v === 'string') el.setAttribute('fill', v); return api; },
      stroke: () => api,
      attr: (k, v) => { if (v === undefined) return el.getAttribute(k); el.setAttribute(k, String(v)); return api; },
      addClass: (c) => { el.classList.add(c); return api; },
      removeClass: (c) => { el.classList.remove(c); return api; },
      remove: () => { el.remove(); return api; },
    };
    return api;
  };
  const make = (tag) => () => { const el = document.createElementNS(NS, tag); node.appendChild(el); return wrap(el); };
  const layers = [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '6', name: 'Lines · Layer 2', layerName: 'Layer 2', featureId: '0', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '8', name: 'Other', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat1', layers: { rails: '1', ties: '2', nodes: '7' } } },
    { id: '2', name: 'Ties', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, patternOwner: '1' },
    { id: '7', name: 'Nodes', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, patternOwner: '1' },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall', holdsBricks: true },
  ];
  const ed = {
    _draw: {}, _mW: 7, _mH: 9, _layers: layers, _activeLayer: '0', pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), open: vi.fn(),
    _sketchLayer: {
      node,
      attr() { return this; }, // the editor's focus dims the drawing (editor-frame-profile.js setEditorFocus) on a tab switch
      polygon: (pts) => { const w = make('polygon')(); w.node.setAttribute('points', pts); return w; },
      path: (d) => { const w = make('path')(); w.node.setAttribute('d', d); return w; },
      rect: () => make('rect')(),
      group: make('g'),
      children: () => { const arr = [...node.children].map(wrap); return { toArray: () => arr, forEach: (f) => arr.forEach(f), map: (f) => arr.map(f) }; },
    },
  };
  ed.saveSvgDownload = (opts) => saveSvgDownload(ed, opts);
  return ed;
}
/** A piece of art on layer `layer`: an id the file is checked for, in its colour (stroke = fill, as the app draws). */
const art = (ed, layer, id, colour) => ed._sketchLayer.rect().attr('id', id).attr('data-layer', layer).attr('x', 1).attr('y', 1).attr('width', 1).attr('height', 1).attr('fill', colour).attr('stroke', colour);
const RECT = [[0, 0, 7, 0], [7, 0, 7, 9], [7, 9, 0, 9], [0, 9, 0, 0]].map(([a, b, c, d]) => ({ type: 'line', p0: { x: a, y: b }, p1: { x: c, y: d } }));
const pixel = () => ({ id: 'h1', name: 'Pixel 1', enabled: true, layers: [
  { id: 'a', name: 'Paint 1', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: { cols: 1, rows: 1 } }] });
function mount() {
  const side = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<!-- Symbol Keyboard (Docked) -->'));
  document.body.innerHTML = `<div id="svgEditorModal" style="display:none"></div>${side}<div>${drawer}</div>`;
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  const ed = mkEditor();
  window.svgEditor = ed;
  // the board shows the HEIGHT look (a saved board's): the brick file must still be in colour
  P.brickSettings = { ...DEFAULT.brickSettings, lookMode: 'height', seed: 3, groutPaint: { color: '#3b3b3b', paintInsetIn: 0 } };
  runBricks(ed, P.brickSettings, { primitives: RECT, bands: frameBandsOf(P.brickSettings) });
  repaintGrout(ed, P.brickSettings);
  art(ed, '0', 'art-lines-1', '#111111'); art(ed, '6', 'art-lines-2', '#222222'); art(ed, '8', 'art-other', '#888888');
  art(ed, '1', 'lat-rail', '#c62828'); art(ed, '2', 'lat-tie', '#f9c80e'); art(ed, '7', 'lat-node', '#1a237e');
  P.stlLayers = [{ id: 's1', name: 'Lion', placement: 'withSurface' }]; P.heightLayers = [pixel()]; P.layerOrder = null;
  initSidebarTabs(document);
  S.initLayerStack();
  S.refreshEditorStack();
  return ed;
}
const FEATURES = { draw: 'layer:0', lattice: 'layer:1', brick: 'bricks', height: 'height:h1' };
const rowOf = (list, key) => [...$(list).children].find((c) => c.dataset.stackKey === key);
/** A REAL right-click on a feature row's name in list `list`: the popover's row labels. */
async function menuLabels(list, key) {
  document.querySelectorAll('.context-menu-popover').forEach((n) => n.remove());
  const row = rowOf(list, key);
  row.querySelector('.layer-card-name').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
  await vi.waitFor(() => expect(document.querySelector('.context-menu-popover')).toBeTruthy());
  return [...document.querySelectorAll('.context-menu-popover .context-menu-row')];
}
const labelOf = (r) => r.querySelector('.context-menu-row-label').textContent;
/** Download picked from a feature row's REAL menu in `list`; resolves to the file it saved, parsed when it is an SVG. */
async function downloadFrom(list, key) {
  const rows = await menuLabels(list, key);
  const dl = rows.find((r) => labelOf(r) === 'Download');
  expect(dl, `${key}: Download in ${list}`).toBeTruthy();
  const n = caught.length;
  dl.click();
  await vi.waitFor(() => expect(caught.length).toBe(n + 1));
  const c = caught[caught.length - 1];
  return c;
}
const svgOf = async (c) => new DOMParser().parseFromString(await c.blob.text(), 'image/svg+xml').documentElement;

describe('the menu: Download on every declared feature type, in both lists', () => {
  it('Vector, Lattice, Bricks, Pixel rows: a real right-click shows Download (sidebar and editor); Mesh rows and layer rows do not', async () => {
    mount();
    expect(Object.keys(FEATURE_DOWNLOADS).sort()).toEqual(['brick', 'draw', 'height', 'lattice', 'plot']); // plot: its pens' plot file (tests/plot-send.test.js)
    for (const list of ['layerStackList', 'editorLayerStackList']) {
      for (const [type, key] of Object.entries(FEATURES)) {
        const labels = (await menuLabels(list, key)).map(labelOf);
        expect(labels, `${list} ${type}`).toContain('Download');
      }
      expect((await menuLabels(list, 'stl:s1')).map(labelOf), `${list} Mesh`).not.toContain('Download');
    }
    // as data, both views; a LAYER row (a Vector's inner layer, a brick part, a lattice kind, a paint layer) has none
    for (const V of [S.STACK_VIEWS.sidebar, S.STACK_VIEWS.editor]) {
      for (const key of Object.values(FEATURES)) expect(S.rowMenuEntries(key, null, V).map((m) => m.id), `${V.id} ${key}`).toContain('download');
      for (const [key, sub] of [['layer:0', '6'], ['bricks', '3'], ['layer:1', '2'], ['height:h1', 'a']]) expect(S.rowMenuEntries(key, sub, V).map((m) => m.id), `${V.id} ${key}/${sub}`).not.toContain('download');
    }
  });
});

describe('each type: its declared exporter, that feature only', () => {
  it('Vector: the SVG holds that feature\'s two layers\' art, not the other Vector\'s, the lattice\'s, the bricks or the frame', async () => {
    mount();
    for (const list of ['layerStackList', 'editorLayerStackList']) {
      const c = await downloadFrom(list, 'layer:0');
      expect(c.name).toBe('Oak 7x9 test - Lines.svg');
      const root = await svgOf(c);
      expect(root.querySelector('#art-lines-1')).toBeTruthy();
      expect(root.querySelector('#art-lines-2')).toBeTruthy();
      for (const id of ['art-other', 'lat-rail', 'lat-tie', 'lat-node']) expect(root.querySelector(`[id="${id}"]`), id).toBeNull();
      expect(root.querySelectorAll('g[id^="bricks:"], g[id^="grout:"], g#frame')).toHaveLength(0);
    }
  });
  it('Bricks: the SVG holds the bricks only, each in its role colour (not grey, the board in the Height look), the grout its colour', async () => {
    mount();
    const c = await downloadFrom('layerStackList', 'bricks');
    expect(c.name).toBe('Oak 7x9 test - Bricks.svg');
    const root = await svgOf(c);
    const bricks = [...root.querySelectorAll('g[id^="bricks:"] path')];
    expect(bricks.length).toBeGreaterThan(10);
    const field = paletteOf(P.brickSettings, 'wall').field;
    const fills = new Set(bricks.map((p) => p.getAttribute('fill').toLowerCase()));
    expect(fills.has(field.toLowerCase())).toBe(true);
    for (const f of fills) expect(f, 'a flat grey').not.toMatch(/^#([0-9a-f]{2})\1\1$/i);
    const grout = [...root.querySelectorAll('g[id^="grout:"] path')];
    expect(grout.length).toBeGreaterThan(0);
    for (const g of grout) expect(g.getAttribute('fill')).toBe('#3b3b3b');
    for (const id of ['art-lines-1', 'art-other', 'lat-rail']) expect(root.querySelector(`[id="${id}"]`), id).toBeNull();
    // the board's own look and the whole-drawing download are left as they were (grey there)
    expect(P.brickSettings.lookMode).toBe('height');
    const whole = new DOMParser().parseFromString(await window.svgEditor.saveSvgDownload(), 'image/svg+xml').documentElement;
    for (const p of whole.querySelectorAll('g[id^="bricks:"] path')) expect(p.getAttribute('fill')).toMatch(/^#([0-9a-f]{2})\1\1$/i);
  });
  it('Lattice: the SVG holds its Rails, Ties and Nodes in their kind colours, nothing else', async () => {
    mount();
    const c = await downloadFrom('editorLayerStackList', 'layer:1');
    expect(c.name).toBe('Oak 7x9 test - Lattice 1.svg');
    const root = await svgOf(c);
    expect([...root.querySelectorAll('g[id^="art:"]')].map((g) => g.id)).toEqual(['art:1', 'art:2', 'art:7']);
    expect(root.querySelector('#lat-rail').getAttribute('stroke')).toBe('#c62828');
    expect(root.querySelector('#lat-tie').getAttribute('stroke')).toBe('#f9c80e');
    expect(root.querySelector('#lat-node').getAttribute('stroke')).toBe('#1a237e');
    for (const id of ['art-lines-1', 'art-other']) expect(root.querySelector(`[id="${id}"]`), id).toBeNull();
    expect(root.querySelectorAll('g[id^="bricks:"], g#frame')).toHaveLength(0);
  });
});

describe('Pixel: that patch\'s heightmap PNG (height-panel.js exportHeightmap)', () => {
  const keep = {};
  beforeEach(() => {
    Object.assign(keep, { w: P.widthIn, h: P.heightIn });
    P.widthIn = 2; P.heightIn = 1; P.heightLayers = DEFAULT.heightLayers;
    document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div>';
    _resetHeightPanelForTests();
    window.svgEditor = { _undoStack: [], pushState() { this._undoStack.push({}); }, _notifyChange() {} };
    initHeightPanel({});
  });
  afterEach(() => { P.widthIn = keep.w; P.heightIn = keep.h; });
  it('the feature\'s own patch, not the active one: its gradient comes back in the PNG, named <board> - <feature>.png', async () => {
    const first = await newHeightPatch();
    await applyHeightGradient([-0.995, 0], [0.995, 0], { startIn: 0, endIn: 0.4, falloff: 'linear' });
    const second = await newHeightPatch(); // flat, and now the active patch
    expect(activeHeightLayer().id).toBe(second.id);
    const out = await downloadFeature(S.featureOfRow({ key: `height:${first.id}`, type: 'height', ref: first }));
    expect(out.fileName).toBe(`Oak 7x9 test - ${first.name}.png`);
    expect(caught.map((c) => c.name)).toEqual([out.fileName]);
    expect(caught[0].blob.type).toBe('image/png');
    const png = decodePng16(out.bytes);
    expect(png.width).toBeGreaterThan(1);
    const row = Array.from(png.data.slice(0, png.width));
    expect(row[row.length - 1]).toBeGreaterThan(row[0]); // the first patch's ramp (the active one is flat)
    expect(activeHeightLayer().id).toBe(second.id); // the active patch is left as it was
    pickHeightPatch(second.id);
  });
});

describe('the file name: <board name> - <feature name>.<ext>, sanitised', () => {
  it('characters a file cannot hold are dropped, the .json of a project name drops, no board = B-Spline', () => {
    expect(featureFileName('Oak 7x9.json', 'Lines', 'svg')).toBe('Oak 7x9 - Lines.svg');
    expect(featureFileName('a/b\\c:d', 'x*y?"z<>|', 'png')).toBe('abcd - xyz.png');
    expect(featureFileName(null, 'Bricks', 'svg')).toBe('B-Spline - Bricks.svg');
    expect(featureFileName('  ', '', 'svg')).toBe('B-Spline - Feature.svg');
  });
});
