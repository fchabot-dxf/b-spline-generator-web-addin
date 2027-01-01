/**
 * THE SELECTION OUTLINE (owner 2026-12-27, "A: blue outline" in the 2D editor AND the main 3D view; main/selection-outline.js,
 * main/layer-stack.js SELECTION_FOOTPRINT, core/preview/selection-outline.js, core/stamp/footprint-store.js):
 *  - one declared footprint source per row kind, read by both views: a Vector layer / Lattice / brick region = its editor
 *    layers (a brick region's joints closed), a Pixel layer = its non-zero pixels, a Mesh = its covered points, a whole
 *    feature = every layer of it; the Wood frame / Thicken line / nothing = no outline;
 *  - 2D: an outline group in the editor's non-interactive overlay stratum (a sibling of the sketch layer, above it and under
 *    the transient previews), the selection blue, built from the selected layer's OWN nodes only; a hidden layer dashed;
 *    the sketch itself untouched (nothing saved changes);
 *  - 3D: the footprint (the stamp masks' own copy -- no remask) as a signed distance field handed to the preview, which draws
 *    it on the top cap's band triangles and the frame rim; a hidden layer = none.
 * Real shapes: the palette's own drawer markup, the editor roster as the app keeps it (editor-tree.test.js), a real encoded
 * Pixel raster, the real TerrainPreview on a carved panel (tests/helpers/drawn-panel.js) with a frame template.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import * as SO from '../bspline-frame-builder/b-spline-gen/html/main/selection-outline.js';
import { noteLayerFootprint, layerFootprint, _resetFootprintStoreForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/footprint-store.js';
import { outlineField, bandIndex, closeMask, trimInside } from '../bspline-frame-builder/b-spline-gen/html/core/preview/selection-outline.js';
import { encodeRaster } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { APP_HANDLE_STROKE } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-transform-handles.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameSolidSpec } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { TerrainPreview } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';
import { frameLoopsWorld } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';
import { FakeTHREE, carvedPanel } from './helpers/drawn-panel.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const SVGNS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder', 'widthIn', 'heightIn'];
const saved = {};
const settle = () => new Promise((r) => setTimeout(r, 0));

/** The roster after a Lattice Generate + a two-layer Vector + Bricks (as the app keeps them; editor-tree.test.js). */
function mkLayers() {
  return [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '6', name: 'Lines Â· Layer 2', layerName: 'Layer 2', featureId: '0', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat1', layers: { rails: '1', ties: '2', nodes: '7' } } },
    { id: '2', name: 'Ties', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, patternOwner: '1' },
    { id: '7', name: 'Nodes', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, patternOwner: '1' },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
  ];
}
/** A Pixel patch (2 x 1.5 in at the board centre) with two paint layers: 'a' a block in the lower left, 'b' empty. */
async function pixel() {
  const cols = 20, rows = 15, a = new Float32Array(cols * rows);
  for (let r = 2; r < 6; r++) for (let c = 3; c < 9; c++) a[r * cols + c] = 0.2;
  return { id: 'h1', name: 'Pixel 1', enabled: true, sizeIn: { w: 2, h: 1.5 }, position: { x: 0, y: 0 }, rotation: 0, layers: [
    { id: 'a', name: 'Paint 1', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: await encodeRaster(a, cols, rows) },
    { id: 'b', name: 'Paint 2', kind: 'paint', visible: true, opacity: 1, blend: 'normal', raster: await encodeRaster(new Float32Array(cols * rows), cols, rows) }] };
}
/** The editor canvas's own strata (editor/init.js): bg, grid, sketch (the drawing, data-layer per node), the transient
 *  previews, the handles -- with the drawing's nodes as the app writes them. */
function mkCanvas() {
  const svg = document.createElementNS(SVGNS, 'svg');
  const g = (id) => { const e = document.createElementNS(SVGNS, 'g'); e.id = id; svg.appendChild(e); return e; };
  g('bg-layer'); g('grid-layer');
  const sketch = g('sketch-layer'), preview = g('outlinePreview'); g('draw-preview-layer'); g('handle-layer'); g('highlight-layer');
  const shape = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); sketch.appendChild(e); return e; };
  shape('ellipse', { cx: 3, cy: 2, rx: 1, ry: 0.5, fill: '#b5651d', 'data-layer': '0' });
  shape('text', { x: 3, y: 5, fill: '#2e7d32', 'data-layer': '6' }).textContent = 'FRED';
  for (let i = 0; i < 3; i++) shape('rect', { x: 0.5 + i * 0.6, y: 7, width: 0.56, height: 0.25, fill: '#a33', class: 'brick-piece', 'data-layer': '3' });
  document.body.appendChild(svg);
  return { svg, sketch, preview };
}
async function mount({ editorUp = true } = {}) {
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<div id="editorDrawerBody"'));
  document.body.innerHTML = `<div id="svgEditorModal" style="display:${editorUp ? 'block' : 'none'}"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><div id="layerStackCard"></div><span id="layerStackSummary"></span>`
    + `${drawer}<div id="editorDrawerBody" class="editor-drawer-body"><aside id="editorLayersPanel"><div id="drawDrawerTree"><div id="drawBranch_stamp">Stamp</div></div></aside>`
    + '<aside id="editorHeightPanel"><div id="heightDrawerTree"><div id="heightBranch_patch">Patch &amp; layers</div><div id="heightBranch_stamp">Stamp</div></div></aside></div></div></div>';
  const c = mkCanvas();
  window.svgEditor = { _layers: mkLayers(), _activeLayer: '0', _sketchLayer: { node: c.sketch, children: () => Object.assign([], { toArray: () => [] }) }, _outlinePreviewLayer: { node: c.preview, clear() {} },
    _mW: 6, _mH: 8, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), _deselect: vi.fn(), _selectedElements: [] };
  P.widthIn = 6; P.heightIn = 8;
  P.stlLayers = [];
  P.heightLayers = [await pixel()];
  P.layerOrder = null;
  S._resetLayerStackForTests(); // a late event of the last test read the stack with no editor: start from here
  S.initLayerStack();
  S.refreshEditorStack();
  await settle();
  return c;
}
const outline = () => $(SO.SELECTION_OUTLINE.groupId);
const layersIn = (g, sel) => [...g.querySelectorAll(`${sel} [data-layer]`)].map((n) => n.getAttribute('data-layer'));

beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; _resetFootprintStoreForTests(); SO._resetSelectionOutlineForTests(); });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  S._resetLayerStackForTests();
  SO._resetSelectionOutlineForTests();
  setEditorTab('artwork');
});

describe('one declared footprint source per row kind (layer-stack.js SELECTION_FOOTPRINT), read by both views', () => {
  it('a Vector layer = that layer; the whole Vector = both layers; a brick region = its layer, joints closed; all Bricks = every region', async () => {
    await mount();
    expect(Object.keys(S.SELECTION_FOOTPRINT).sort()).toEqual(['bricks', 'inner', 'lattice', 'layer', 'paint', 'patch', 'stl', 'vector']);
    const inner = S.selectionFootprint('layer:0', '6');
    expect(inner.layers).toEqual([{ id: '6', hidden: false }]);
    expect(inner.closeGaps).toBe(false);
    expect(S.selectionFootprint('layer:0').layers.map((l) => l.id).sort()).toEqual(['0', '6']);
    const region = S.selectionFootprint('bricks', '3');
    expect(region.layers).toEqual([{ id: '3', hidden: false }]);
    expect(region.closeGaps).toBe(true);
    expect(S.selectionFootprint('bricks')).toMatchObject({ kind: 'bricks', layers: [{ id: '3', hidden: false }], closeGaps: true });
    expect(S.selectionFootprint('layer:1').layers.map((l) => l.id).sort()).toEqual(['1', '2', '7']); // the Lattice group
  });
  it('a Pixel layer = its paint layer; the Pixel row = all its paint layers; the Wood frame / Thicken / nothing = none', async () => {
    await mount();
    const one = S.selectionFootprint('height:h1', 'a');
    expect(one.pixels.map((p) => p.layer.id)).toEqual(['a']);
    expect(one.layers).toEqual([]);
    expect(S.selectionFootprint('height:h1').pixels.map((p) => p.layer.id)).toEqual(['a', 'b']);
    expect(S.selectionFootprint('frame')).toBeNull();
    expect(S.selectionFootprint(S.THICKEN_LINE_KEY)).toBeNull();
    expect(S.selectionFootprint(null)).toBeNull();
  });
  it('a hidden layer says so (2D dashed, 3D none)', async () => {
    await mount();
    window.svgEditor._layers.find((l) => l.id === '6').visible = false;
    expect(S.selectionFootprint('layer:0', '6').layers).toEqual([{ id: '6', hidden: true }]);
  });
});

describe('2D: the outline in the editor overlay stratum', () => {
  it('a Vector layer row: one outline group of ONLY that layer\'s shapes, in the selection blue, above the drawing, under the previews', async () => {
    const c = await mount();
    const before = c.sketch.innerHTML;
    await S.selectEditorRow('layer:0', '6');
    await SO.refreshSelectionOutline();
    const g = outline();
    expect(g).toBeTruthy();
    expect(g.parentNode).toBe(c.svg);
    expect(g.nextSibling).toBe(c.preview); // the overlay stratum: after the sketch (and the Pixel patches), before the previews
    expect(g.getAttribute('pointer-events')).toBe('none');
    expect(layersIn(g, '[data-sel-solid]')).toEqual(['6']);
    expect(g.querySelector('[data-sel-dashed]')).toBeNull();
    expect([...g.querySelectorAll('feFlood')].map((f) => f.getAttribute('flood-color'))).toContain(APP_HANDLE_STROKE);
    expect(APP_HANDLE_STROKE).toBe('#0066cc');
    expect(c.sketch.innerHTML).toBe(before); // the drawing itself is untouched: nothing saved changes
  });
  it('a brick region: its bricks, the joints closed (a closing in the filter); the whole Vector: both layers', async () => {
    await mount();
    await S.selectEditorRow('bricks', '3');
    await SO.refreshSelectionOutline();
    expect(layersIn(outline(), '[data-sel-solid]')).toEqual(['3', '3', '3']);
    expect(outline().querySelectorAll('feMorphology[operator="erode"]').length).toBe(1);
    await S.selectEditorRow('layer:0');
    await SO.refreshSelectionOutline();
    expect(layersIn(outline(), '[data-sel-solid]').sort()).toEqual(['0', '6']);
    expect(outline().querySelectorAll('feMorphology[operator="erode"]').length).toBe(0);
  });
  it('a Pixel layer: its non-zero pixels as one path, placed on the patch', async () => {
    await mount();
    await S.selectEditorRow('height:h1', 'a');
    await SO.refreshSelectionOutline();
    const path = outline().querySelector('[data-sel-solid] path[data-sel-pixel="a"]');
    expect(path).toBeTruthy();
    // rows 2..5 (from the bottom) x columns 3..8 painted: one run, 6 wide and 4 high, its top at y = 15 - 6 = 9
    expect(path.getAttribute('d')).toBe('M3 9h6v4h-6z');
    expect(path.getAttribute('transform')).toBe('translate(3 4) rotate(0) translate(-1 -0.75) scale(0.1 0.1)');
  });
  it('a hidden layer: dashed (its own group under a stripe mask, no glow)', async () => {
    await mount();
    window.svgEditor._layers.find((l) => l.id === '6').visible = false;
    await S.selectEditorRow('layer:0', '6');
    await SO.refreshSelectionOutline();
    const g = outline();
    expect(g.querySelector('[data-sel-solid]')).toBeNull();
    const dashed = g.querySelector('[data-sel-dashed]');
    expect(dashed.getAttribute('mask')).toBe('url(#selOutlineDash)');
    expect(layersIn(g, '[data-sel-dashed]')).toEqual(['6']);
    expect(g.querySelector('#selOutlineRingHidden feGaussianBlur')).toBeNull();
  });
  it('no selection (the Wood frame row) or the editor closed: no outline', async () => {
    await mount();
    await S.selectEditorRow('layer:0', '6');
    await SO.refreshSelectionOutline();
    expect(outline()).toBeTruthy();
    await S.selectEditorRow('frame');
    await SO.refreshSelectionOutline();
    expect(outline()).toBeNull();
    await S.selectEditorRow('layer:0', '6');
    await SO.refreshSelectionOutline();
    expect(outline()).toBeTruthy();
    $('svgEditorModal').style.display = 'none';
    await SO.refreshSelectionOutline();
    expect(outline()).toBeNull();
  });
});

describe('3D: the footprint field handed to the preview', () => {
  const NX = 13, NZ = 17;
  const fakePreview = () => ({ _lastNx: NX, _lastNz: NZ, _lastWidth: 6, _lastHeight: 8, _geometryRev: 1, _trimPoly: null, setSelectionOutline: vi.fn() });
  const block = (i0, i1, j0, j1) => { const m = new Uint8Array(NX * NZ); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) m[j * NX + i] = 1; return m; };
  it('the selected Vector layer\'s stored carve footprint (no remask): inside < 128 < outside, exactly on its points', async () => {
    await mount({ editorUp: false });
    noteLayerFootprint('6', NX, NZ, [{ isStamped: block(3, 6, 4, 9) }, null]);
    noteLayerFootprint('0', NX, NZ, [{ isStamped: block(8, 10, 1, 2) }]);
    const p = fakePreview();
    SO.initSelectionOutline(p);
    await S.selectSidebarRow('layer:0', '6');
    await SO.refreshSelectionOutline();
    const o = p.setSelectionOutline.mock.calls.at(-1)[0];
    expect(o).toMatchObject({ nx: NX, nz: NZ, any: true, colour: APP_HANDLE_STROKE });
    const want = block(3, 6, 4, 9);
    for (let k = 0; k < NX * NZ; k++) expect(o.bytes[k] < 128).toBe(!!want[k]);
    // the editor closed and re-opened replaces the records (their _mask gone): the store still has it
    expect(layerFootprint('6', NX, NZ)).toHaveLength(1);
  });
  it('a whole feature = all its layers; a hidden layer = none; the Pixel layer = its painted points', async () => {
    await mount({ editorUp: false });
    noteLayerFootprint('6', NX, NZ, [{ isStamped: block(3, 6, 4, 9) }]);
    noteLayerFootprint('0', NX, NZ, [{ isStamped: block(8, 10, 1, 2) }]);
    const p = fakePreview();
    SO.initSelectionOutline(p);
    await S.selectSidebarRow('layer:0');
    await SO.refreshSelectionOutline();
    let o = p.setSelectionOutline.mock.calls.at(-1)[0];
    const both = block(3, 6, 4, 9); block(8, 10, 1, 2).forEach((v, k) => { if (v) both[k] = 1; });
    for (let k = 0; k < NX * NZ; k++) expect(o.bytes[k] < 128).toBe(!!both[k]);
    window.svgEditor._layers.find((l) => l.id === '6').visible = false;
    await S.selectSidebarRow('layer:0', '6');
    await SO.refreshSelectionOutline();
    expect(p.setSelectionOutline.mock.calls.at(-1)[0]).toBeNull();
    await S.selectSidebarRow('height:h1', 'a');
    await SO.refreshSelectionOutline();
    o = p.setSelectionOutline.mock.calls.at(-1)[0];
    // the patch spans x -1..1, y -0.75..0.75; painted columns 3..8 (x -0.7..-0.1), rows 2..5 (y -0.55..-0.15): grid point
    // (6, 8) is x 0, y 0 (unpainted); (5, 7) is x -0.5, y -0.5 (painted)
    expect(o.bytes[7 * NX + 5]).toBeLessThan(128);
    expect(o.bytes[8 * NX + 6]).toBeGreaterThan(128);
  });
  it('nothing picked in the sidebar yet: no outline (its default row is nobody\'s choice)', async () => {
    await mount({ editorUp: false });
    noteLayerFootprint('0', NX, NZ, [{ isStamped: block(8, 10, 1, 2) }]);
    const p = fakePreview();
    SO.initSelectionOutline(p);
    await SO.refreshSelectionOutline();
    expect(p.setSelectionOutline).toHaveBeenCalled();
    expect(p.setSelectionOutline.mock.calls.at(-1)[0]).toBeNull();
  });
});

describe('the field and the overlay mesh (core/preview/selection-outline.js, TerrainPreview.setSelectionOutline)', () => {
  it('the field\'s zero lies midway between a covered and an uncovered point, in inches; all covered = all inside', () => {
    const nx = 21, nz = 5, m = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < 10; i++) m[j * nx + i] = 1;
    const f = outlineField(m, nx, nz, 0.1, 0.1, 0.8);
    const sd = (k) => ((f.bytes[k] - 128) / 127) * 0.8;
    expect(sd(2 * nx + 9)).toBeCloseTo(-0.05, 2);
    expect(sd(2 * nx + 10)).toBeCloseTo(0.05, 2);
    expect(sd(2 * nx + 13)).toBeCloseTo(0.35, 2);
    expect(sd(2 * nx + 5)).toBeCloseTo(-0.45, 2);
    expect(outlineField(new Uint8Array(nx * nz).fill(1), nx, nz, 0.1, 0.1).bytes.every((b) => b === 0)).toBe(true);
    expect(outlineField(new Uint8Array(nx * nz), nx, nz, 0.1, 0.1).any).toBe(false);
  });
  it('closeMask closes a mortar-wide gap and keeps a wide one; trimInside follows the loop', () => {
    const nx = 20, nz = 3, row = (cs) => { const m = new Uint8Array(nx * nz); for (let j = 0; j < nz; j++) for (const i of cs) m[j * nx + i] = 1; return m; };
    const thin = closeMask(row([0, 1, 2, 3, 5, 6, 7]), nx, nz, 0.1, 0.1, 0.1);
    expect(thin[nx + 4]).toBe(1);
    const wide = closeMask(row([0, 1, 2, 3, 8, 9, 10]), nx, nz, 0.1, 0.1, 0.1);
    expect([4, 5, 6, 7].map((i) => wide[nx + i])).toEqual([0, 0, 0, 0]);
    const tri = trimInside([{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 1 }], 5, 5, 2, 2);
    // x + y <= 0 on a 0.5 grid, rows from the bottom (the apex row, y = 1, is the half-open scanline's top: out)
    expect([...tri]).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
  it('the preview draws it on the top cap\'s band triangles (shared position / uv) and on the frame rim; a new frame rebuilds it', () => {
    const W = 6, H = 8, nx = 31, nz = 41;
    const { mesh, grid } = carvedPanel(W, H, nx, nz, () => 1, 1.5);
    const THREE = {
      ...FakeTHREE,
      BufferGeometry: class extends FakeTHREE.BufferGeometry { deleteAttribute(k) { delete this.attributes[k]; } dispose() { this.disposed = true; } },
      Mesh: class extends FakeTHREE.Mesh { constructor(g, m) { super(g, m); this.userData = {}; this.visible = true; } },
      DataTexture: class { constructor(data, w, h) { Object.assign(this, { data, w, h }); } dispose() { this.disposed = true; } },
      ShaderMaterial: class { constructor(o) { Object.assign(this, o); } dispose() { this.disposed = true; } },
      Vector2: class { constructor(x, y) { Object.assign(this, { x, y }); } },
      Vector3: class { constructor(x, y, z) { Object.assign(this, { x, y, z }); } },
      Color: class { constructor() { this.r = 0; this.g = 0.4; this.b = 0.8; } },
      LinearFilter: 1, ClampToEdgeWrapping: 2, RGBAFormat: 3, UnsignedByteType: 4, DoubleSide: 5,
    };
    mesh.visible = true;
    const scene = { objs: new Set(), add(o) { this.objs.add(o); }, remove(o) { this.objs.delete(o); } };
    const h = Object.assign(Object.create(TerrainPreview.prototype), {
      _THREE: THREE, _scene: scene, _mesh: mesh, _lastGrid: grid, _frameMeshes: [], _frameRimDrapeMesh: null, _leaders: { setData() {} }, _worstPts: [],
      _lastNx: nx, _lastNz: nz, _lastWidth: W, _lastHeight: H, _selOutlineMeshes: [], _needsRender: false,
    });
    const spec = frameSolidSpec(FRAME_DEFS, normalizeFrameRecord({ templateId: 'template_3' }), { widthIn: W, heightIn: H });
    h._frameProvider = () => spec;
    h._applyFrame();
    const m = new Uint8Array(nx * nz);
    for (let j = 10; j < 20; j++) for (let i = 8; i < 16; i++) m[j * nx + i] = 1;
    const f = outlineField(m, nx, nz, W / (nx - 1), H / (nz - 1));
    h.setSelectionOutline({ ...f, nx, nz, colour: '#0066cc' });
    const drawn = [...scene.objs].filter((o) => o.name === 'selection-outline');
    expect(drawn).toHaveLength(2); // the top band and the rim
    const top = drawn.find((o) => o.userData.ownIndex);
    expect(top.geometry.attributes.position).toBe(mesh.geometry.attributes.position); // shared, never copied
    expect(top.geometry.attributes.uv).toBe(mesh.geometry.attributes.uv);
    const ix = top.geometry.index.array;
    expect(ix.length).toBeGreaterThan(0);
    const all = mesh.geometry.index.array, topTris = [];
    for (let t = 0; t < all.length; t += 3) if (all[t] < nx * nz && all[t + 1] < nx * nz && all[t + 2] < nx * nz) topTris.push(t);
    expect(ix.length / 3).toBeLessThan(topTris.length * 0.6); // a band, not the board
    expect(ix.every((v) => v < nx * nz)).toBe(true); // the top cap only
    // every drawn triangle is one the edge can reach: a corner short of saturated
    for (let t = 0; t < ix.length; t += 3) expect([ix[t], ix[t + 1], ix[t + 2]].some((k) => f.bytes[k] > 0 && f.bytes[k] < 255)).toBe(true);
    expect(ix).toEqual(bandIndex(mesh.geometry.index.array, f.bytes, nx, nz));
    expect(drawn.find((o) => !o.userData.ownIndex).geometry).toBe(h._frameRimMesh.geometry);
    expect(top.material.uniforms.uRange.value).toBe(f.rangeIn);
    // a frame change (refreshFrame -> _applyFrame): the old overlay goes (its own index freed, the shared buffers kept), a new one comes
    h._applyFrame();
    expect(top.geometry.disposed).toBe(true);
    expect(mesh.geometry.attributes.position).toBeTruthy();
    expect([...scene.objs].filter((o) => o.name === 'selection-outline')).toHaveLength(2);
    h.setSelectionOutline(null);
    expect([...scene.objs].filter((o) => o.name === 'selection-outline')).toHaveLength(0);
  });
});

describe('the 2D outline clip follows the frame region along its true curves (Fred 2026-12-31, "why is the outline so wrong")', () => {
  const W = 6, H = 8, TOL = 0.03; // inches
  const dSeg = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
  const distTo = (p, loop) => { let m = Infinity; for (let i = 0; i < loop.length; i++) m = Math.min(m, dSeg(p, loop[i], loop[(i + 1) % loop.length])); return m; };
  /** The laid outline, sampled finely and independently of the clip (the primitives' own parameter walk at 0.005 in). */
  const truth = (tpl) => {
    const spec = frameSolidSpec(FRAME_DEFS, normalizeFrameRecord({ templateId: tpl }), { widthIn: W, heightIn: H });
    const n = Math.ceil(Math.max(W, H) / 0.005) + 1;
    return frameLoopsWorld(spec, { W, H, nx: n, nz: n }).panel.map((p) => ({ x: p.x + W / 2, y: H / 2 - p.y }));
  };
  for (const tpl of ['template_16', 'template_10', 'template_18']) {
    it(`${tpl}: the clip's points stay within ${TOL} in of the frame outline, the arch top included`, () => {
      P.widthIn = W; P.heightIn = H;
      const ctx = { defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: tpl }) };
      const loop = SO.selectionTrimLoop(ctx), ref = truth(tpl);
      const worst = (a, b) => Math.max(...a.map((p) => distTo(p, b)));
      expect(worst(loop, ref)).toBeLessThan(TOL); // no chord cuts across a curve
      expect(worst(ref, loop)).toBeLessThan(TOL); // nothing of the outline (the arch) is left out
      expect(loop.length).toBeGreaterThan(100); // sampled on the curves, not a handful of corners
      expect(Math.min(...loop.map((p) => p.y))).toBeCloseTo(Math.min(...ref.map((p) => p.y)), 1); // the top of the arch is inside the clip
    });
  }
});
