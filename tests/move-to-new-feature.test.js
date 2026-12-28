/**
 * "In features that makes sense add a right click option to move to new feature, like the height map could be moved to its own
 * pixel feature" (Fred 2026-12-27): ONE new EDITOR_TREE menu entry, 'toFeature' ("Move to new feature"), on a Vector's inner
 * layer row and a Pixel's layer row -- in the 2D editor's row menu and the main sidebar's (the same table). Never a feature's
 * only layer, a locked layer, a Lattice / Brick region, a Mesh, the Thicken line.
 * The board carves the same after it: the heights of the stamp passes (the engine's own _collectStampPasses + applyStampLayers)
 * hash the same before and after. One undo (the editor's) gives the same roster / patches back; outside the editor it is ONE
 * main-app step (core/history.js recordBoardStep).
 * Real shapes: the real layer-stack, height panel, editor roster ops, VectorEditor.pushState / undo, history.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { VectorEditor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setLayerLocked, getActiveLayer } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { globalHistoryLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { applyStampLayers } from '../bspline-frame-builder/b-spline-gen/html/core/engine/apply-stamp-layers.js';
import { _collectStampPasses } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { encodeRaster, _resetRasterCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { normaliseHeightLayer, decodeHeightLayers, _resetHeightCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { _resetCompositeCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/compose.js';
import { initHeightPanel, _resetHeightPanelForTests, activeHeightLayer, activePatchLayer } from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', async (orig) => ({ ...(await orig()), showToast: vi.fn() }));
import { showToast } from '../bspline-frame-builder/b-spline-gen/html/core/toast.js';
/** The detection-only notice shown (the advisor 2026-12-27: the move never blocks; a carve change is said). */
const noticed = () => showToast.mock.calls.some(([t]) => t === S.MOVED_OVERLAP_NOTICE);

const DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><div id="layerStackCard"></div><span id="layerStackSummary"></span>'
  + '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div>'
  + '<div id="editorMobileDrawer"><div id="editorDrawerContent"><div id="editorLayerStack" class="ed-stack"><div class="ed-stack-head"><button id="editorLayerStackPathToggle"></button><span id="editorLayerStackTitle"></span><span id="editorLayerStackCount"></span>'
  + '<div id="editorLayerStackAddGrid"></div><span id="editorLayerStackPathText"></span></div><div id="editorLayerStackList"></div></div><div id="editorDrawerBody"></div></div></div>';
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder', 'widthIn', 'heightIn'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
const settle = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);

// the build grid of a 4 x 4 in board
const NX = 41, NZ = 41, N = NX * NZ;
const grid = (f) => Float32Array.from({ length: N }, (_, k) => f(k % NX, Math.floor(k / NX)));
const CLEAN = () => grid((i, j) => 0.4 + 0.004 * i - 0.003 * j + 0.03 * Math.sin(i * 0.7 + j * 0.3));
/** An art layer's mask as the stamp-mask manager leaves it: a soft disc (OVERLAPPING discs: the stamp order matters). */
const disc = (ci, cj, r) => { const body = grid((i, j) => { const d = Math.hypot(i - ci, j - cj); return d <= r ? 1 - 0.5 * (d / r) : 0; }); return { body, fillet: null, isStamped: Uint8Array.from(body, (v) => (v > 1e-6 ? 1 : 0)) }; };
/** The board's heights now, through the engine's own pass list and stamp (what the 3D and the export read). */
const heightsHash = () => sha(applyStampLayers(CLEAN(), _collectStampPasses(NX, NZ), NX, NZ, { stampDepth: 0.1, stampEdgeFilletRadius: 0 }));

const base = { visible: true, carve: true, depth: 0.2, profile: 'flat', suppression: 0.3, smoothing: 2, edgeFilletRadius: 0, filletPower: 1 };
/** A board: a lone Vector layer, a three-layer Vector "Leaves" (its feature-wide Strength / Z offset on every record), a
 *  generated Lattice (owner + kind layers), a brick region. */
function mkEditor() {
  const leaves = { strength: 0.8, zOffset: 0.02, placement: 'withSurface' };
  const ed = {
    _layers: [
      { ...base, id: '0', name: 'Lines', _mask: disc(10, 10, 6) },
      { ...base, ...leaves, id: '10', name: 'Leaves', _mask: disc(20, 20, 9) },
      { ...base, ...leaves, id: '11', name: 'Leaves · Layer 2', featureId: '10', layerName: 'Veins', depth: -0.1, _mask: disc(23, 18, 8) },
      { ...base, ...leaves, id: '12', name: 'Leaves · Layer 3', featureId: '10', layerName: 'Stems', depth: 0.15, _mask: disc(18, 24, 7) },
      { ...base, id: '1', name: 'Rails', pattern: { id: 'lat1', layers: { rails: '1', ties: '2' } } },
      { ...base, id: '2', name: 'Ties', patternOwner: '1' },
      { ...base, id: '30', name: 'Wall', brickKind: 'wall' },
    ],
    _activeLayer: '0', _sketchLayer: { clear() {}, svg: () => '', children() { const a = []; a.toArray = () => a; a.forEach = () => {}; return a; }, node: {} },
    _undoStack: [], _redoStack: [], _maxUndo: 40, _selectedElement: null, _selectedElements: [], _onChange: null, _onCommit: null, _deselect() {},
    setMode: vi.fn(), open: vi.fn(),
  };
  for (const k of ['pushState', '_snapshotState', 'undo', 'redo', '_restoreState', '_notifyChange']) ed[k] = VectorEditor.prototype[k];
  return ed;
}
/** A Pixel feature "Height 2": a painted layer (left), an imported heightmap (right, apart from it), a top paint layer; its
 *  own place, rotation, Strength, Z offset, ground. Plus a one-layer patch (slice-1 shape). */
async function pixelPatches() {
  const cols = 200, rows = 200; // 2 x 2 in at 100 px/in
  const paint = new Float32Array(cols * rows), img = new Float32Array(cols * rows), top = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (Math.hypot(c - 50, r - 100) < 40) paint[r * cols + c] = 0.1 + 0.0005 * c;
    if (Math.hypot(c - 150, r - 100) < 40) img[r * cols + c] = 0.25 + 0.002 * (r - 100); // grey 0..1 (an image layer: mapped)
    if (Math.hypot(c - 100, r - 30) < 15) top[r * cols + c] = 0.05;
  }
  const hp1 = {
    ...normaliseHeightLayer({}), id: 'hp1', name: 'Height 2', sizeIn: { w: 2, h: 2 }, position: { x: 0.3, y: -0.4 }, rotation: 15,
    zOffset: 0.03, strength: 0.9, suppression: 0.2, placement: 'withSurface',
    layers: [
      { id: 'pa', name: 'Layer 1', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: await encodeRaster(paint, cols, rows) },
      { id: 'im', name: 'dome.png', kind: 'image', visible: true, opacity: 1, blend: 'normal', raster: await encodeRaster(img, cols, rows), mapping: { zero: 'black', whiteIn: 0.3, darkIn: 0.25 } },
      { id: 'tp', name: 'Layer 3', kind: 'paint', visible: true, opacity: 1, blend: 'add', raster: await encodeRaster(top, cols, rows) },
    ],
  };
  const hp2 = { ...normaliseHeightLayer({}), id: 'hp2', name: 'Height 3', sizeIn: { w: 1, h: 1 }, raster: await encodeRaster(new Float32Array(100 * 100).fill(0.02), 100, 100) };
  return [hp1, hp2];
}
async function mount({ heights = false, order = null } = {}) {
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = DOM;
  window.svgEditor = mkEditor();
  P.widthIn = 4; P.heightIn = 4;
  P.stlLayers = []; P.heightLayers = heights ? await pixelPatches() : []; P.layerOrder = order;
  if (heights) await decodeHeightLayers(P.heightLayers);
  _resetHeightPanelForTests();
  initHeightPanel({});
  window.svgEditor.pushState();
  S.initLayerStack();
  return window.svgEditor;
}
const ids = (m) => m.map((x) => x.id);
/** A row's own menu (a right-click / a hold) in view `V`, its "Move to new feature" row picked. */
async function moveFromMenu(key, sub, V = S.STACK_VIEWS.editor) {
  await S.openRowMenu(key, sub, { clientX: 10, clientY: 10 }, V);
  const row = [...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r) => /Move to new feature/.test(r.textContent));
  expect(row, 'Move to new feature in the row menu').toBeTruthy();
  row.click();
  await settle(8);
}
const roster = (ed) => JSON.stringify(ed._layers.map(({ _mask, ...l }) => l));
const patches = () => JSON.stringify(P.heightLayers.map((r) => ({ ...r, raster: r.raster && r.raster.h, layers: r.layers && r.layers.map((l) => ({ ...l, raster: l.raster.h })) })));

beforeEach(() => { showToast.mockClear(); _resetRasterCacheForTests(); _resetHeightCachesForTests(); _resetCompositeCacheForTests(); });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  S._resetLayerStackForTests();
  document.querySelectorAll('.context-menu-popover').forEach((n) => n.remove());
  document.body.innerHTML = '';
});

describe('where the menu offers it', () => {
  it('a Vector inner layer and a Pixel image layer: in the editor menu AND the sidebar menu', async () => {
    await mount({ heights: true });
    for (const V of [S.STACK_VIEWS.editor, S.STACK_VIEWS.sidebar]) {
      expect(ids(S.rowMenuEntries('layer:10', '11', V)), V.id).toContain('toFeature');
      expect(ids(S.rowMenuEntries('height:hp1', 'im', V)), V.id).toContain('toFeature');
    }
    expect(S.rowMenuEntries('height:hp1', 'im').find((m) => m.id === 'toFeature').label).toBe('Move to new feature');
  });
  it('never a lone layer, a feature row, a Lattice or Brick region, a one-layer Pixel, a Mesh, the Thicken line, a locked layer', async () => {
    const ed = await mount({ heights: true });
    P.stlLayers = [{ id: 's1', name: 'Mesh 1', enabled: true }];
    S.refreshEditorStack();
    const has = (key, sub) => ids(S.rowMenuEntries(key, sub)).includes('toFeature');
    expect(has('layer:0', null)).toBe(false); // a one-layer Vector
    expect(has('layer:10', null)).toBe(false); // the Vector's feature row
    expect(has('height:hp1', null)).toBe(false); // the Pixel's feature row
    expect(has('layer:1', '2')).toBe(false); // a Lattice kind layer
    expect(has('bricks', '30')).toBe(false); // a brick region
    expect(has('height:hp2', 'base')).toBe(false); // a Pixel's only layer
    expect(has('stl:s1', null)).toBe(false);
    expect(S.rowMenuEntries(S.THICKEN_LINE_KEY, null)).toEqual([]);
    setLayerLocked(ed, '11', true);
    expect(has('layer:10', '11')).toBe(false);
  });
});

describe('a Vector layer moved to its own feature', () => {
  it('a middle layer: its own one-layer Vector named after the layer, right above, the rest keep the feature; heights unchanged', async () => {
    const ed = await mount();
    const h0 = heightsHash();
    await moveFromMenu('layer:10', '11');
    const l = ed._layers.find((x) => x.id === '11');
    expect(l.featureId).toBeUndefined();
    expect(l.name).toBe('Veins');
    expect(l.layerName).toBe('Veins');
    expect([l.strength, l.zOffset, l.depth]).toEqual([0.8, 0.02, -0.1]); // its own + the feature-wide settings it carried
    expect(ed._layers.filter((x) => x.featureId === '10').map((x) => x.id)).toEqual(['12']);
    const keys = S.stackItems().map((i) => i.key);
    expect(keys.indexOf('layer:11')).toBe(keys.indexOf('layer:10') + 1); // stamped right after it: on screen directly above
    expect(String(getActiveLayer(ed))).toBe('11');
    expect(S.editorSelection()).toEqual({ key: 'layer:11', sub: null });
    expect(heightsHash()).toBe(h0);
    expect(noticed(), 'exact: no notice').toBe(false);
  });
  it('the feature head leaves: the next layer keys the rest and keeps the feature name; heights unchanged (a written stack order too)', async () => {
    const ed = await mount({ order: ['layer:0', 'layer:10', 'layer:1', 'bricks'] });
    const h0 = heightsHash();
    await moveFromMenu('layer:10', '10');
    const by = (id) => ed._layers.find((x) => x.id === id);
    expect(by('10').featureId).toBeUndefined();
    expect(by('10').name).toBe('Layer 1');
    expect(by('11').featureId).toBeUndefined();
    expect(by('11').name).toBe('Leaves');
    expect(by('12').featureId).toBe('11');
    // the bottom layer stays stamped first: its feature right BEFORE the rest (on screen right below)
    expect(P.layerOrder).toEqual(['layer:0', 'layer:10', 'layer:11', 'layer:1', 'bricks']);
    expect(heightsHash()).toBe(h0);
  });
  it('the top layer with a written stack order: right after its feature; heights unchanged', async () => {
    await mount({ order: ['layer:0', 'layer:10', 'layer:1', 'bricks'] });
    const h0 = heightsHash();
    await moveFromMenu('layer:10', '12', S.STACK_VIEWS.sidebar);
    expect(P.layerOrder).toEqual(['layer:0', 'layer:10', 'layer:12', 'layer:1', 'bricks']);
    expect(heightsHash()).toBe(h0);
    expect(noticed(), 'exact: no notice').toBe(false);
  });
  it('ONE editor undo step; one Undo gives the roster and the stack order back exactly', async () => {
    const ed = await mount({ order: ['layer:0', 'layer:10', 'layer:1', 'bricks'] });
    const before = roster(ed), depth = ed._undoStack.length;
    await moveFromMenu('layer:10', '10');
    expect(ed._undoStack.length).toBe(depth + 1);
    ed.undo();
    expect(roster(ed)).toBe(before);
    expect(P.layerOrder).toEqual(['layer:0', 'layer:10', 'layer:1', 'bricks']);
  });
  it('outside the editor: ONE main-app step that puts the drawing back', async () => {
    await mount();
    const n = globalHistoryLog.length;
    await moveFromMenu('layer:10', '11', S.STACK_VIEWS.sidebar);
    const added = globalHistoryLog.slice(n).filter((s) => s.label !== 'Before Move to new feature');
    expect(added.map((s) => s.label)).toEqual(['Move to new feature']);
    expect(added[0].restore).toHaveProperty('editorSvg');
  });
});

describe('a Pixel layer (an imported heightmap) moved to its own Pixel feature', () => {
  it('a new patch holding the layer with every patch setting, named after it, right above; the patch keeps the rest; heights unchanged', async () => {
    await mount({ heights: true });
    const h0 = heightsHash();
    const hp1 = P.heightLayers[0];
    await moveFromMenu('height:hp1', 'im');
    expect(P.heightLayers.map((r) => r.id).slice(0, 1)).toEqual(['hp1']);
    const made = P.heightLayers[1];
    expect(made.id).not.toBe('hp1');
    expect(made.name).toBe('dome');
    expect(made.layers).toHaveLength(1);
    expect(made.layers[0]).toBe(hp1.layers[1]); // the same layer: raster, mapping, blend, opacity
    for (const f of ['sizeIn', 'position', 'rotation', 'zOffset', 'strength', 'suppression', 'placement', 'raise', 'blend', 'enabled']) expect(made[f], f).toEqual(hp1[f]);
    expect(P.heightLayers[0].layers.map((l) => l.id)).toEqual(['pa', 'tp']);
    const keys = S.stackItems().map((i) => i.key);
    expect(keys.indexOf(`height:${made.id}`)).toBe(keys.indexOf('height:hp1') + 1);
    expect(activeHeightLayer().id).toBe(made.id);
    expect(activePatchLayer().id).toBe('im');
    await decodeHeightLayers(P.heightLayers);
    expect(heightsHash()).toBe(h0);
    expect(noticed(), 'apart from the other layers: no notice').toBe(false);
  });
  it('the bottom layer with a written stack order: right before the patch (still composited first)', async () => {
    await mount({ heights: true, order: ['layer:0', 'layer:10', 'layer:1', 'bricks', 'height:hp1', 'height:hp2'] });
    await moveFromMenu('height:hp1', 'pa', S.STACK_VIEWS.sidebar);
    const made = P.heightLayers.find((r) => r.layers && r.layers.length === 1 && r.layers[0].id === 'pa');
    expect(made.name).toBe('Layer 1');
    expect(P.heightLayers.map((r) => r.id)).toEqual([made.id, 'hp1', 'hp2']);
    expect(P.layerOrder).toEqual(['layer:0', 'layer:10', 'layer:1', 'bricks', `height:${made.id}`, 'height:hp1', 'height:hp2']);
  });
  it('ONE editor undo step; one Undo gives the patches and the stack order back exactly', async () => {
    const ed = await mount({ heights: true, order: ['layer:0', 'layer:10', 'layer:1', 'bricks', 'height:hp1', 'height:hp2'] });
    const before = patches(), depth = ed._undoStack.length;
    await moveFromMenu('height:hp1', 'im');
    const made = P.heightLayers.find((r) => r.name === 'dome');
    const rowOf = () => document.querySelector(`[data-ed-select="height:${made.id}"]`);
    expect(rowOf(), 'the new feature has its row').toBeTruthy();
    expect(ed._undoStack.length).toBe(depth + 1);
    ed.undo();
    expect(patches()).toBe(before);
    expect(rowOf(), 'both lists drop its row on the Undo').toBeNull();
    expect(P.layerOrder).toEqual(['layer:0', 'layer:10', 'layer:1', 'bricks', 'height:hp1', 'height:hp2']);
  });
  it('outside the editor: ONE main-app step holding the patches after it, the one before holding them before', async () => {
    await mount({ heights: true });
    const before = patches(), n = globalHistoryLog.length;
    await moveFromMenu('height:hp1', 'im', S.STACK_VIEWS.sidebar);
    const added = globalHistoryLog.slice(n);
    expect(added.filter((s) => s.label === 'Move to new feature')).toHaveLength(1);
    const step = globalHistoryLog.length - 1, prev = globalHistoryLog[step - 1];
    expect(globalHistoryLog[step].label).toBe('Move to new feature');
    expect(prev.P.heightLayers.map((r) => r.id)).toEqual(JSON.parse(before).map((r) => r.id));
    expect(globalHistoryLog[step].P.heightLayers).toHaveLength(3);
  });
});

describe('the carve changes where the layer met others: the move still runs, and a notice says so', () => {
  it('a Vector middle layer with a written stack order, its art over the layer above it: moved, heights differ, the notice', async () => {
    const ed = await mount({ order: ['layer:0', 'layer:10', 'layer:1', 'bricks'] });
    const h0 = heightsHash();
    await moveFromMenu('layer:10', '11');
    expect(ed._layers.find((x) => x.id === '11').featureId).toBeUndefined(); // never blocked
    expect(heightsHash()).not.toBe(h0);
    expect(noticed()).toBe(true);
  });
  it('the same layer when its art does not meet the layer above it: no notice, heights unchanged', async () => {
    const ed = await mount({ order: ['layer:0', 'layer:10', 'layer:1', 'bricks'] });
    ed._layers.find((x) => x.id === '12')._mask = disc(36, 5, 3);
    const h0 = heightsHash();
    await moveFromMenu('layer:10', '11');
    expect(heightsHash()).toBe(h0);
    expect(noticed()).toBe(false);
  });
  it('a Pixel image layer over a painted one (normal blend): moved, heights differ, the notice', async () => {
    await mount({ heights: true });
    const cols = 200, rows = 200, paint = new Float32Array(cols * rows), img = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { if (Math.hypot(c - 90, r - 100) < 50) paint[r * cols + c] = 0.1; if (Math.hypot(c - 120, r - 100) < 50) img[r * cols + c] = 0.5; }
    P.heightLayers = [{ ...normaliseHeightLayer({}), id: 'hp9', name: 'Height 9', sizeIn: { w: 2, h: 2 }, layers: [
      { id: 'pa', name: 'Layer 1', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: await encodeRaster(paint, cols, rows) },
      { id: 'im', name: 'dome.png', kind: 'image', visible: true, opacity: 1, blend: 'normal', raster: await encodeRaster(img, cols, rows), mapping: { zero: 'black', whiteIn: 0.3, darkIn: 0.25 } },
    ] }];
    await decodeHeightLayers(P.heightLayers);
    S.refreshEditorStack();
    const h0 = heightsHash();
    await moveFromMenu('height:hp9', 'im');
    expect(P.heightLayers).toHaveLength(2); // never blocked
    await decodeHeightLayers(P.heightLayers);
    expect(heightsHash()).not.toBe(h0);
    expect(noticed()).toBe(true);
  });
});
