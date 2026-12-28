/**
 * BACK FEATURES (Fred 2026-12-28: "I want to be able to add a vector text or pixel on the back after thicken", to label the
 * back of his pieces; the advisor's go the same day). A Vector / Pixel / Lattice dragged under the stack's BACK line carries
 * placement 'onBack' (core/stamp/placement.js): it is stamped alone, mirrored side to side (it is drawn as the back is seen,
 * BACK_VIEW) and laid on the back points (core/engine/build-thicken-data.js backDelta) -- the preview, the STL and the STEP
 * read it from the same offsetPts. The top never carries it. A board without back features builds byte for byte as before.
 * Real shapes: the real rebuild on the real P with an editor roster carrying real mask arrays (as main/stamp-mask-manager.js
 * sets them), the real stack in the real panel markup ids, the real Fusion bake.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
import { showToast } from '../bspline-frame-builder/b-spline-gen/html/core/toast.js';
import { P, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights, backStampDelta } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import * as placement from '../bspline-frame-builder/b-spline-gen/html/core/stamp/placement.js';
import * as stack from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import * as drape from '../bspline-frame-builder/b-spline-gen/html/core/preview/drape-svg.js';
import * as mesh from '../bspline-frame-builder/b-spline-gen/html/core/preview/terrain-mesh.js';
import * as backView from '../bspline-frame-builder/b-spline-gen/html/editor/back-view.js';
import * as io from '../bspline-frame-builder/b-spline-gen/html/editor/editor-io.js';
import * as exportFlow from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { applyLayerState } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { carveMatrix, transformPoint } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-coords.js';

const W = 5, H = 6, SP = 0.1;
function disc(nx, nz, cx, cy, r) {
  return Float32Array.from({ length: nx * nz }, (_, k) => {
    const x = -W / 2 + (k % nx) * W / (nx - 1), y = -H / 2 + Math.floor(k / nx) * H / (nz - 1);
    return Math.hypot(x - cx, y - cy) <= r ? 1 : 0;
  });
}
// a carved label disc, OFF CENTRE (x = +1.4 as the back is seen): its mirror lands at x = -1.4 on the board
const label = (nx, nz, extra = {}) => ({ id: 'L1', name: 'Label', visible: true, carve: true, depth: -0.2, profile: 'flat', angle: 90,
  blur: 0, smoothing: 15, suppression: 0, edgeFilletRadius: 0, filletPower: 2.2, _mask: disc(nx, nz, 1.4, -1.0, 0.5), ...extra });
const art = (nx, nz, extra = {}) => ({ id: 'A1', name: 'Art', visible: true, carve: true, depth: 0.25, profile: 'flat', angle: 90,
  blur: 0, smoothing: 15, suppression: 0.15, edgeFilletRadius: 0, filletPower: 2.2, _mask: disc(nx, nz, -0.3, 0.8, 0.9), ...extra });
const fnv = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
/** The grid index nearest board point (x, y) (inches from the centre, +y up: core/engine row j = y). */
const at = (nx, nz, x, y) => Math.round((y + H / 2) / (H / (nz - 1))) * nx + Math.round((x + W / 2) / (W / (nx - 1)));

const KEYS = ['widthIn', 'heightIn', 'spacing', 'thickenEnabled', 'thickenDir', 'jobTimeline', 'stlLayers', 'heightLayers', 'brickSettings', 'layerOrder', 'backMode', 'terrainFit', 'thickness', 'flatBaseDropIn'];
const saved = {};
beforeEach(() => {
  for (const k of KEYS) saved[k] = P[k];
  Object.assign(P, { widthIn: W, heightIn: H, spacing: SP, thickenEnabled: true, thickenDir: 'down', jobTimeline: null, stlLayers: [], heightLayers: [], layerOrder: null,
    terrainFit: 'legacy', thickness: 0.125, flatBaseDropIn: 0 });
  P.brickSettings = { ...(saved.brickSettings || {}) };
  delete P.brickSettings.placement;
  delete P.backMode;
  showToast.mockClear();
});
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _forgetHeights();
  stack._resetLayerStackForTests();
});
async function build(layers) {
  window.svgEditor = { _layers: layers };
  _forgetHeights();
  await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
  return { heights: Float32Array.from(lastResult.heights), back: lastResult.thickenData && lastResult.thickenData.offsetPts ? Float32Array.from(lastResult.thickenData.offsetPts) : null };
}
const same = (a, b) => a.length === b.length && a.every((v, k) => v === b[k]);
const z = (back, k) => back[k * 3 + 2];

describe('the placement table: a third value, carved in the back', () => {
  it("'onBack' is a declared placement read as itself; absent / unknown still read 'withSurface'", () => {
    expect(placement.STAMP_PLACEMENTS).toContain('onBack');
    expect(placement.placementOf('onBack')).toBe('onBack');
    expect(placement.placementOf(undefined)).toBe('withSurface');
    expect(placement.BACK_VIEW).toEqual({ placement: 'onBack', axis: 'x' });
  });
  it('mirrorGridX turns a row side to side (column i -> nx - 1 - i), rows kept', () => {
    expect(Array.from(placement.mirrorGridX(Float32Array.from([1, 2, 3, 4, 5, 6]), 3, 2))).toEqual([3, 2, 1, 6, 5, 4]);
  });
});

describe('the engine: a back feature is carved INTO the back, mirrored, and never touches the top', () => {
  it('Flat back: the top is the board without it; the back is cut up 0.2 in at the MIRRORED spot only', async () => {
    P.backMode = 'flat';
    const { nx, nz } = resolveGrid(W, H, SP);
    const off = await build([]);
    const lab = await build([label(nx, nz, { placement: 'onBack' })]);
    expect(same(lab.heights, off.heights)).toBe(true); // the top never carries a back feature
    expect(z(off.back, at(nx, nz, -1.4, -1.0))).toBe(0);
    expect(z(lab.back, at(nx, nz, -1.4, -1.0))).toBeCloseTo(0.2, 4); // carved INTO the wood (up from the flat bottom)
    expect(z(lab.back, at(nx, nz, 1.4, -1.0))).toBe(0); // where it was drawn (as the back is seen): untouched
    for (let k = 0; k < nx * nz; k++) { expect(lab.back[k * 3]).toBe(off.back[k * 3]); expect(lab.back[k * 3 + 1]).toBe(off.back[k * 3 + 1]); }
  }, 60000);

  it('Shell back: the shell plus the label, at the mirrored spot only (the shell itself unchanged elsewhere)', async () => {
    const { nx, nz } = resolveGrid(W, H, SP);
    const off = await build([]);
    const lab = await build([label(nx, nz, { placement: 'onBack' })]);
    expect(same(lab.heights, off.heights)).toBe(true);
    const k = at(nx, nz, -1.4, -1.0), m = at(nx, nz, 1.4, -1.0);
    expect(z(lab.back, k) - z(off.back, k)).toBeCloseTo(0.2, 4);
    expect(z(lab.back, m)).toBe(z(off.back, m));
    let changed = 0; for (let q = 0; q < nx * nz; q++) if (z(lab.back, q) !== z(off.back, q)) changed++;
    expect(changed).toBeGreaterThan(50);
    expect(changed).toBeLessThan(nx * nz / 4);
  }, 60000);

  it('Raised goes OUT of the back; Thicken up (the back above the top) carves downward; Thicken off: no back, nothing', async () => {
    P.backMode = 'flat';
    const { nx, nz } = resolveGrid(W, H, SP);
    const k = at(nx, nz, -1.4, -1.0);
    const raised = await build([label(nx, nz, { placement: 'onBack', depth: 0.2 })]);
    expect(z(raised.back, k)).toBeCloseTo(-0.2, 4);
    delete P.backMode; P.thickenDir = 'up';
    const upOff = await build([]);
    const up = await build([label(nx, nz, { placement: 'onBack' })]);
    expect(z(up.back, k) - z(upOff.back, k)).toBeCloseTo(-0.2, 4);
    P.thickenDir = 'down'; P.thickenEnabled = false;
    const none = await build([]);
    const lab = await build([label(nx, nz, { placement: 'onBack' })]);
    expect(lab.back).toBeNull();
    expect(same(lab.heights, none.heights)).toBe(true);
  }, 60000);

  it('backStampDelta: the passes stamped on zero, then mirrored (the carved disc reads negative at the mirrored spot)', () => {
    const { nx, nz } = resolveGrid(W, H, SP);
    const d = backStampDelta([{ id: 'x', kind: 'height', enabled: true, svg: '1', mask: { body: disc(nx, nz, 1.4, -1.0, 0.5), fillet: null, isStamped: Uint8Array.from(disc(nx, nz, 1.4, -1.0, 0.5)) },
      depth: -1, carve: true, profile: 'flat', edgeFilletRadius: 0, filletPower: 1, placement: 'onBack' }], nx, nz);
    expect(d[at(nx, nz, -1.4, -1.0)]).toBeLessThan(0);
    expect(d[at(nx, nz, 1.4, -1.0)]).toBe(0);
  });
});

describe('pin: a board WITHOUT back features builds byte for byte as before (AGENTS.md rule 3)', () => {
  // measured on origin/main 8e053c12 (before back features) with this exact board
  const PINS = { shell: { heights: '1f0b36e6', back: 'e9ee9723' }, flat: { heights: '1f0b36e6', back: '8930c965' } };
  for (const mode of ['shell', 'flat']) {
    it(`${mode}: a body Vector + an After-thicken Vector (heights + back hashes)`, async () => {
      if (mode === 'flat') P.backMode = 'flat';
      const { nx, nz } = resolveGrid(W, H, SP);
      const r = await build([art(nx, nz), label(nx, nz, { id: 'L2', placement: 'afterBack' })]);
      expect({ heights: fnv(r.heights), back: fnv(r.back) }).toEqual(PINS[mode]);
    }, 60000);
  }
});

// ── the stack: the Back line ─────────────────────────────────────────────────────────────────────────────────────────
const STACK_DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddRow"><div id="layerStackAddGrid"></div></div><div id="layerStackList"></div><div id="layerStackCard"></div>'
  + '<span id="layerStackSummary"></span><div id="thickenSettingsPark" hidden><div id="thickenSettings" data-job-lock="back"><input type="checkbox" id="thickenEnabled"></div></div>';
function mount(extraLayers = []) {
  document.body.innerHTML = STACK_DOM;
  window.svgEditor = { _layers: [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
    ...extraLayers,
  ], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn() };
  P.stlLayers = [{ id: 's1', name: 'Lion', placement: 'withSurface' }];
  P.heightLayers = [{ id: 'h1', name: 'Pixel 1' }];
  stack.initLayerStack({ onChange: vi.fn() });
}
const listKeys = () => [...document.getElementById('layerStackList').children].map((c) => c.dataset.stackKey || `fixed:${c.dataset.stackFixed}`);

describe('the stack shows a Back line under the body rows; back features sit below it (both views, one table)', () => {
  it('display: Wood frame, top-only, Thicken, the body, Back, the back features ("in back")', () => {
    mount([{ id: '7', name: 'Vector 3', visible: true, carve: true, depth: -0.06, profile: 'flat', angle: 90, placement: 'onBack' }]);
    expect(listKeys()).toEqual(['fixed:frame', stack.THICKEN_LINE_KEY, 'height:h1', 'stl:s1', 'bricks', 'layer:0', stack.BACK_LINE_KEY, 'layer:7']);
    const back = document.querySelector('[data-stack-key="layer:7"]');
    expect(back.classList.contains('layer-card-back')).toBe(true);
    expect(back.querySelector('.layer-card-type').textContent).toBe('in back');
    const line = document.querySelector(`[data-stack-key="${stack.BACK_LINE_KEY}"]`);
    expect(line.querySelector('.layer-card-title').textContent).toBe('Back');
    expect(line.querySelector('.layer-card-handle:not(.layer-card-handle-none)')).toBeNull(); // rows cross it; the line stays
  });
  it('Thicken off: the Back line greys with its one-line reason (display only); on again: back to its type line', () => {
    mount();
    P.thickenEnabled = false;
    stack.refreshLayerStack();
    const line = () => document.querySelector(`[data-stack-key="${stack.BACK_LINE_KEY}"]`);
    expect(line().classList.contains(stack.LINE_GREYED_CLASS)).toBe(true);
    expect(line().querySelector(`[data-line-note="${stack.BACK_LINE_KEY}"]`).textContent).toBe('Thicken is off: no back to carve');
    P.thickenEnabled = true;
    stack.refreshLayerStack();
    expect(line().classList.contains(stack.LINE_GREYED_CLASS)).toBe(false);
  });
  it('a Vector dropped under the Back line is written onBack; a Pixel too (its own field); back above: the field removed', async () => {
    mount();
    // stamp order (the display reversed): the rows under the Back line come FIRST
    const r = await stack.applyStackDrop(['layer:0', 'height:h1', stack.BACK_LINE_KEY, 'bricks', 'stl:s1', stack.THICKEN_LINE_KEY]);
    expect(r.refused).toBeUndefined();
    expect(window.svgEditor._layers.find((l) => l.id === '0').placement).toBe('onBack');
    expect(P.heightLayers[0].placement).toBe('onBack');
    expect(listKeys().slice(-3)).toEqual([stack.BACK_LINE_KEY, 'height:h1', 'layer:0']);
    await stack.applyStackDrop([stack.BACK_LINE_KEY, 'layer:0', 'height:h1', 'bricks', 'stl:s1', stack.THICKEN_LINE_KEY]);
    expect(window.svgEditor._layers.find((l) => l.id === '0')).not.toHaveProperty('placement');
  });
  it('Bricks or a Mesh under the Back line: refused, nothing written, the declared reason shown (STACK_DROP_RULES)', async () => {
    mount();
    for (const seq of [['bricks', stack.BACK_LINE_KEY, 'layer:0', 'height:h1', 'stl:s1', stack.THICKEN_LINE_KEY],
      ['stl:s1', stack.BACK_LINE_KEY, 'layer:0', 'height:h1', 'bricks', stack.THICKEN_LINE_KEY]]) {
      showToast.mockClear();
      const r = await stack.applyStackDrop(seq);
      expect(r.refused).toBe('backTypes');
      expect(showToast).toHaveBeenCalledWith(stack.STACK_DROP_RULES.find((x) => x.id === 'backTypes').reason, 'warn');
    }
    expect(P.brickSettings).not.toHaveProperty('placement');
    expect(P.stlLayers[0].placement).toBe('withSurface');
    expect(P.layerOrder).toBeNull();
  });
  it('a Lattice may go under it (owner 2026-12-28): its layers are written onBack', async () => {
    mount([{ id: '8', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat9', layers: { rails: '8', ties: '9' } } },
      { id: '9', name: 'Ties', visible: true, carve: false, depth: 0.08, profile: 'vbit', angle: 90 }]);
    const lat = stack.stackItems().filter((i) => i.type === 'lattice').map((i) => i.key);
    expect(lat).toEqual(['layer:8', 'layer:9']); // the Rails + Ties kind layers (one card, two stack items)
    const r = await stack.applyStackDrop([...lat, stack.BACK_LINE_KEY, 'layer:0', 'height:h1', 'bricks', 'stl:s1', stack.THICKEN_LINE_KEY]);
    expect(r.refused).toBeUndefined();
    expect(window.svgEditor._layers.find((l) => l.id === '8').placement).toBe('onBack');
    expect(window.svgEditor._layers.find((l) => l.id === '9').placement).toBe('onBack');
  });
  it('the Thicken line dragged under the Back line: refused with its reason (the zones would read upside down)', async () => {
    mount();
    const r = await stack.applyStackDrop([stack.THICKEN_LINE_KEY, 'layer:0', stack.BACK_LINE_KEY, 'height:h1', 'bricks', 'stl:s1']);
    expect(r.refused).toBe('lineOrder');
    expect(showToast).toHaveBeenCalledWith('The Thicken line stays above the Back line', 'warn');
    expect(window.svgEditor._layers.find((l) => l.id === '0')).not.toHaveProperty('placement');
  });
  it('dropZones: an old sequence without the Back line reads exactly as before (no row goes to the back)', () => {
    const byKey = new Map([['a', {}], ['b', {}], ['c', {}]]);
    expect([...stack.dropZones(['a', stack.THICKEN_LINE_KEY, 'b', 'c'], byKey)]).toEqual([['c', 'afterBack'], ['b', 'afterBack'], ['a', 'withSurface']]);
    expect([...stack.dropZones(['a', 'b'], byKey)]).toEqual([['b', 'withSurface'], ['a', 'withSurface']]);
  });
});

// ── the 2D editor: the BACK canvas (Fred 2026-12-28, "The canvas needs to be a preview of the back not the front") ────────
const el = (layer) => { const cls = new Set(); return { attr: (k) => (k === 'data-layer' ? layer : null), addClass: (c) => cls.add(c), removeClass: (c) => cls.delete(c), hasClass: (c) => cls.has(c), cls }; };
function fakeEditor(active) {
  const bg = { t: null, attr(k, v) { if (k === 'transform') this.t = v; return this; } };
  const els = [el('0'), el('7')];
  return { _layers: [{ id: '0', name: 'Top', visible: true }, { id: '7', name: 'Label', visible: true, placement: 'onBack' }], _activeLayer: active, _mW: 5, _mH: 6,
    _bgLayer: bg, _sketchLayer: { children: () => ({ forEach: (f) => els.forEach(f) }) }, _selectedElements: [], els, sync3DBackground: vi.fn() };
}
describe('the editor shows the BACK canvas while a back feature is the one edited', () => {
  beforeEach(() => { document.body.innerHTML = '<div id="editorCanvasContainer"></div>'; });
  afterEach(() => backView.setCanvasSideSource('test', null));
  it('a back layer active: the background mirrored side to side, the badge, the front features hidden (display only)', () => {
    const ed = fakeEditor('7');
    applyLayerState(ed);
    expect(ed._canvasSide).toBe('back');
    expect(ed._bgLayer.t).toBe('matrix(-1,0,0,1,5,0)');
    expect(document.getElementById('editorCanvasContainer').classList.contains('canvas-back-view')).toBe(true);
    expect(document.querySelector('.canvas-side-badge').textContent).toBe('Back · seen flipped over');
    expect(ed.els[0].cls.has('layer-hidden')).toBe(true);  // the top's feature
    expect(ed.els[1].cls.has('layer-hidden')).toBe(false); // the label, drawn as the back is seen
    expect(ed._layers[0].visible).toBe(true); // never a write to its eye
    expect(ed.sync3DBackground).toHaveBeenCalled(); // the surface image of the back
  });
  it('a front layer active: the front canvas (no mirror, no badge), the back features hidden', () => {
    const ed = fakeEditor('7');
    applyLayerState(ed);
    ed._activeLayer = '0';
    applyLayerState(ed);
    expect(ed._canvasSide).toBe('front');
    expect(ed._bgLayer.t).toBeNull();
    expect(document.querySelector('.canvas-side-badge').hidden).toBe(true);
    expect(ed.els[0].cls.has('layer-hidden')).toBe(false);
    expect(ed.els[1].cls.has('layer-hidden')).toBe(true);
  });
  it('a registered source wins (the Pixel tab: its active patch carved in the back shows the back canvas)', () => {
    const ed = fakeEditor('0');
    backView.setCanvasSideSource('test', () => 'back');
    expect(backView.canvasSideFor(ed)).toBe('back');
    backView.setCanvasSideSource('test', () => null);
    expect(backView.canvasSideFor(ed)).toBe('front');
  });
  it('a board without back features never leaves the front (no class, no badge)', () => {
    const ed = fakeEditor('0');
    ed._layers[1] = { id: '7', name: 'Plain', visible: true };
    applyLayerState(ed);
    expect(ed._canvasSide).toBe('front');
    expect(document.querySelector('.canvas-side-badge')).toBeNull();
    expect(ed.els.some((e) => e.cls.has('layer-hidden'))).toBe(false);
  });
});

// ── 3D: the back shows the back features' own colours ────────────────────────────────────────────────────────────────
describe('the 3D back paints the back features, not the top', () => {
  const SK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 6"><circle data-layer="0" cx="1" cy="1" r="0.5" fill="#c62828"/><rect data-layer="7" x="1" y="2" width="2" height="1" fill="#1565c0"/></svg>';
  const layers = [{ id: '0', visible: true }, { id: '7', visible: true, placement: 'onBack' }];
  it('the top drape leaves the back features out; the back drape is them only', () => {
    expect(drape.buildDrapeSvg(layers, SK)).toContain('#c62828');
    expect(drape.buildDrapeSvg(layers, SK)).not.toContain('#1565c0');
    expect(drape.buildDrapeSvg(layers, SK, { side: 'back' })).toContain('#1565c0');
    expect(drape.buildDrapeSvg(layers, SK, { side: 'back' })).not.toContain('#c62828');
    expect(drape.hasBackLayers(layers)).toBe(true);
    expect(drape.hasBackLayers([layers[0]])).toBe(false);
  });
  it('the solid index splits into off / on the bottom cap; the back uvs are mirrored', () => {
    const count = 4; // a 2x2 grid: top 0-3, bottom 4-7, walls 8+
    const { keep, bottom } = mesh.bottomCapSplit([0, 1, 2, 4, 6, 5, 8, 9, 10, 4, 9, 5], count);
    expect(bottom).toEqual([4, 6, 5]);
    expect(keep).toEqual([0, 1, 2, 8, 9, 10, 4, 9, 5]);
    expect(Array.from(mesh.mirroredUvs(Float32Array.from([0, 0.25, 0.75, 1])))).toEqual([1, 0.25, 0.25, 1]);
  });
});

// ── Fusion: body + back sketch (Fred's pick 2026-12-28) ─────────────────────────────────────────────────────────────
describe('Fusion: a back layer goes as a mirrored sketch named for it', () => {
  it('backToBoardMatrix mirrors side to side BEFORE the carve matrix (as-seen x = 1 lands where board x = W - 1 does)', () => {
    const m = io.backToBoardMatrix(carveMatrix(7, 9, 96), 7);
    expect(transformPoint(m, { x: 1, y: 2 })).toEqual(transformPoint(carveMatrix(7, 9, 96), { x: 6, y: 2 }));
    expect(io.isReflection(m)).toBe(true);
    expect(io.isReflection(carveMatrix(7, 9, 96))).toBe(false);
  });
  it("the sketch name: 'Back · <feature>', its inner layer's name added when the feature has several", () => {
    const one = [{ id: '7', name: 'Vector 3' }];
    expect(exportFlow.backSketchName(one, one[0])).toBe('Back · Vector 3');
    const two = [{ id: '7', name: 'Vector 3' }, { id: '9', name: 'Layer 2', featureId: '7' }];
    expect(exportFlow.backSketchName(two, two[1])).toBe('Back · Vector 3 · Layer 2');
  });
  it('the export candidates mark only back layers (a board without them: no new field at all)', () => {
    const m = new Float32Array(4).fill(1);
    window.svgEditor = { _layers: [{ id: '0', name: 'Top', visible: true, carve: true, depth: 0.2, _mask: m }, { id: '7', name: 'Vector 3', visible: true, carve: true, depth: -0.06, _mask: m, placement: 'onBack' }] };
    const c = exportFlow.activeStampLayers();
    expect(c.map((l) => l.id)).toEqual(['0', '7']);
    expect(c[0]).not.toHaveProperty('back');
    expect(c[0]).not.toHaveProperty('sketchName');
    expect(c[1]).toMatchObject({ back: true, sketchName: 'Back · Vector 3' });
  });
});
