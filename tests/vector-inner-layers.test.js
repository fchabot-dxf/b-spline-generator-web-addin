/**
 * A Vector feature's INNER LAYERS (Fred 2026-11-30: "Not sure why you need a redesign" -- give a Vector inner layers the
 * SAME way Pixel has paint layers, through the existing code paths):
 *  - the model (core/stamp/order.js featureIdOf): a Vector = the editor layer records sharing a feature id; a record's
 *    `featureId`, ABSENT = its own id -> every saved layer is a one-layer Vector, its key and its passes untouched (pins);
 *  - the stack (main/layer-stack.js FEATURE_TYPES.draw subRows / activeSub, as `height`): the Vector folds its inner
 *    layers in both stacks; a tap on one selects it (the drawing target);
 *  - '＋ Layer' (the Draw tree's Layers branch; Pixel's '＋ Paint layer'): 'Layer N', above the selected one, the new
 *    target, ONE undo step; an inner row's ⋯ = Rename / Move up / Move down / Delete, its eye;
 *  - each inner layer keeps its own stamp settings and its own pass, stamped bottom to top, each from the surface under it.
 * Real shapes: the real rebuild on the real P with an editor roster carrying real masks (as tests/layer-stack.test.js),
 * the real stack on the real editor layer ops, the real Send candidates (export-flow.js exportableStampLayers).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights, _collectStampPasses } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { defaultStackKeys, editorLayerKey } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/order.js';
import {
  FEATURE_TYPES, stackItems, initLayerStack, refreshEditorStack, selectEditorRow, editorSelection, edRowId, rowSubject, rowMenuItems,
  EDITOR_ROW_EYE, addVectorLayer, _resetLayerStackForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { ensureActiveLayer, addInnerLayer, innerLayerName } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { CONTEXT_MENU_ITEMS } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-context-menu.js';
import { exportableStampLayers } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);

// ── the engine: saved boards unchanged; a several-layer Vector stamps as the same layers did ─────────────────────────────
const W = 5, H = 6, SP = 0.1;
function disc(nx, nz, cx, cy, r) {
  return Float32Array.from({ length: nx * nz }, (_, k) => {
    const x = -W / 2 + (k % nx) * W / (nx - 1), y = -H / 2 + Math.floor(k / nx) * H / (nz - 1);
    const d = Math.hypot(x - cx, y - cy);
    return d <= r ? 1 : d <= r + 0.15 ? 1 - (d - r) / 0.15 : 0;
  });
}
// three Vector layers as a saved board holds them: a raised panel, carved text inside it, a raised border piece
const layer = (nx, nz, id, depth, [cx, cy, r], extra = {}) => ({ id, name: `Vector ${Number(id) + 1}`, visible: true, carve: true, depth, profile: 'flat', angle: 90,
  blur: 0, smoothing: 15, suppression: 0.15, edgeFilletRadius: 0, filletPower: 2.2, _mask: disc(nx, nz, cx, cy, r), ...extra });
const panel = (nx, nz, extra) => layer(nx, nz, '0', 0.3, [0, 0, 1.6], extra);
const text = (nx, nz, extra) => layer(nx, nz, '1', -0.2, [0, 0, 0.6], extra);
const border = (nx, nz, extra) => layer(nx, nz, '2', 0.2, [1.5, 2.2, 0.5], extra);
const fnv = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };

const KEYS = ['widthIn', 'heightIn', 'spacing', 'thickenEnabled', 'jobTimeline', 'stlLayers', 'heightLayers', 'brickSettings', 'layerOrder', 'thickness', 'terrainFit'];
const saved = {};
beforeEach(() => {
  for (const k of KEYS) saved[k] = P[k];
  Object.assign(P, { widthIn: W, heightIn: H, spacing: SP, thickenEnabled: true, jobTimeline: null, stlLayers: [], heightLayers: [], layerOrder: null, terrainFit: 'legacy' });
  P.brickSettings = { ...(saved.brickSettings || {}) };
  delete P.brickSettings.placement;
});
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _forgetHeights();
  _resetLayerStackForTests();
  setEditorTab('artwork');
});
async function build(layers) {
  window.svgEditor = { _layers: layers };
  _forgetHeights();
  await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
  return { heights: fnv(lastResult.heights), back: fnv(lastResult.thickenData.offsetPts) };
}
/** The relief height at board point (x, y) of the last build. */
function heightAt(x, y) {
  const { nx, nz } = resolveGrid(W, H, SP);
  const i = Math.round((x + W / 2) / W * (nx - 1)), j = Math.round((y + H / 2) / H * (nz - 1));
  return lastResult.heights[j * nx + i];
}

describe('saved boards unchanged (AGENTS.md rule 3): every saved layer is a one-layer Vector', () => {
  // PINS measured on origin/main 364a7add (before inner layers) with this same board and this same rebuild
  const PIN_NO_ORDER = { heights: '9bfb2fdb', back: 'e7086d63' };
  const PIN_ORDER = { heights: 'b2c57175', back: 'b78a9631' };
  it('pin: three old Vector layers, no stack order -> the pre-change heights + back, byte for byte', async () => {
    const { nx, nz } = resolveGrid(W, H, SP);
    expect(await build([panel(nx, nz), text(nx, nz), border(nx, nz)])).toEqual(PIN_NO_ORDER);
  }, 60000);
  it('pin: the same board with a written stack order -> the pre-change heights + back', async () => {
    const { nx, nz } = resolveGrid(W, H, SP);
    P.layerOrder = ['layer:1', 'layer:0', 'layer:2']; // the text stamped BEFORE the panel: the order matters here
    expect(await build([panel(nx, nz), text(nx, nz), border(nx, nz)])).toEqual(PIN_ORDER);
  }, 60000);
  it('they load as N Vectors with ONE inner layer each (Pixel\'s one paint layer), keys as before, nothing written', () => {
    const roster = [{ id: '0', name: 'Panel', visible: true }, { id: '1', name: 'Text', visible: true }, { id: '2', name: 'Border', visible: true }];
    window.svgEditor = { _layers: roster.map((l) => ({ ...l })), _activeLayer: '0' };
    const items = stackItems();
    expect(items.map((i) => [i.key, i.type, FEATURE_TYPES.draw.name(i)])).toEqual([['layer:0', 'draw', 'Panel'], ['layer:1', 'draw', 'Text'], ['layer:2', 'draw', 'Border']]);
    for (const i of items) expect(FEATURE_TYPES.draw.subRows(i)).toEqual([{ id: i.ref.id, name: 'Layer 1', icon: '✒', chip: 'vector', layer: roster.find((l) => l.id === i.ref.id) }]); // chip + layer: the row's LAYER_CHIPS kind and its own layer (read only)
    expect(FEATURE_TYPES.height.subRows({ ref: { id: 'h', raster: { cols: 1, rows: 1 } } }).map((s) => s.name)).toEqual(['Layer 1']); // the same as Pixel
    expect(window.svgEditor._layers).toEqual(roster); // no field written by showing them
  });
});

describe('a several-layer Vector: its inner layers are its records, stamped bottom to top', () => {
  it('ONE stack key for the feature (its first record\'s), the passes in roster order -- the same as those layers stamped apart', async () => {
    const { nx, nz } = resolveGrid(W, H, SP);
    const grouped = [panel(nx, nz), text(nx, nz, { featureId: '0' }), border(nx, nz)];
    expect(grouped.map(editorLayerKey)).toEqual(['layer:0', 'layer:0', 'layer:2']);
    expect(defaultStackKeys(grouped, [], [])).toEqual(['layer:0', 'layer:2']);
    window.svgEditor = { _layers: grouped };
    expect(_collectStampPasses(nx, nz).map((p) => p.id)).toEqual(['0', '1', '2']);
    // grouping changes no stamp: the same records, the same order -> the same heights as three separate layers
    const apart = await build([panel(nx, nz), text(nx, nz), border(nx, nz)]);
    expect(await build([panel(nx, nz), text(nx, nz, { featureId: '0' }), border(nx, nz)])).toEqual(apart);
  }, 60000);
  it('a stack order moves the feature WITH its inner layers (each pass at the feature\'s rank, its layers in their order)', () => {
    const { nx, nz } = resolveGrid(W, H, SP);
    window.svgEditor = { _layers: [border(nx, nz), panel(nx, nz), text(nx, nz, { featureId: '0' })] };
    P.layerOrder = ['layer:0', 'layer:2'];
    expect(_collectStampPasses(nx, nz).map((p) => p.id)).toEqual(['0', '1', '2']);
  });
  it('a Carved inner layer ABOVE a Raised one cuts into it; moved below it, the panel is raised over the cut instead', async () => {
    const { nx, nz } = resolveGrid(W, H, SP);
    await build([panel(nx, nz)]);
    const panelTop = heightAt(0, 0);
    await build([panel(nx, nz), text(nx, nz, { featureId: '0' })]);
    const cut = heightAt(0, 0);
    expect(cut).toBeLessThan(panelTop - 0.1); // the text is cut down into the panel's top
    expect(heightAt(1.2, 0)).toBeCloseTo(panelTop, 1); // beside the text: the panel (its smoothing reaches a little past the cut)
    await build([text(nx, nz, { featureId: '0' }), panel(nx, nz)]); // the text BELOW the panel (Move down)
    expect(heightAt(0, 0)).toBeGreaterThan(cut + 0.05); // each layer stamps from the surface under it: the order is the 3D
  }, 60000);
});

// ── the stack: Pixel's paint-layer rows, controls and patterns ─────────────────────────────────────────────────────────
const DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><div id="layerStackCard"></div><span id="layerStackSummary"></span>'
  + '<div id="editorMobileDrawer"><div id="editorDrawerContent"><div id="editorLayerStack" class="ed-stack"><div id="editorLayerStackTree"><div class="ed-stack-head"><button id="editorLayerStackPathToggle"></button><span id="editorLayerStackTitle"></span><span id="editorLayerStackCount"></span>'
  + '<div id="editorLayerStackAddGrid"></div><span id="editorLayerStackPathText"></span></div><div id="editorLayerStackList"></div></div></div><div id="editorLayerProps"></div><div id="editorDrawerBody"></div></div></div>';
function mount() {
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = DOM;
  const ed = { _layers: [
    { id: '0', name: 'Vector 1', visible: true, carve: true, depth: 0.3, profile: 'flat', angle: 90 },
    { id: '1', name: 'Vector 2', visible: true, carve: true, depth: 0.2, profile: 'vbit', angle: 90 },
  ], _activeLayer: '0', pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), _selectedElements: [] };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  svg.appendChild(g);
  for (const id of ['0', '1']) { const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); r.setAttribute('data-layer', id); g.appendChild(r); }
  document.body.appendChild(svg);
  const wrap = (n) => ({ node: n, attr: (k) => n.getAttribute(k), addClass: (c) => n.classList.add(c), removeClass: (c) => n.classList.remove(c), hasClass: (c) => n.classList.contains(c), remove: () => n.remove() });
  ed._sketchLayer = { node: g, children: () => { const a = [...g.children].map(wrap); a.toArray = () => a; return a; } };
  window.svgEditor = ed;
  P.stlLayers = []; P.heightLayers = []; P.layerOrder = null;
  initLayerStack();
  refreshEditorStack();
  return ed;
}
const settle = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const item = (key) => stackItems().find((i) => i.key === key);
const innerNames = (key) => FEATURE_TYPES.draw.subRows(item(key)).map((s) => s.name);
const edCard = (key) => [...$('editorLayerStackList').children].find((c) => c.dataset.stackKey === key);
const sideCard = (key) => [...$('layerStackList').children].find((c) => c.dataset.stackKey === key);
const run = (s, id) => rowMenuItems(s).find((m) => m.id === id).run(s, null);

describe('＋ Layer: a new inner layer in the selected Vector (Pixel\'s ＋ Paint layer)', () => {
  it('the palette: ＋ Layer lives in the editor tree\'s Properties (owner 2026-12-23): the Draw tree\'s own Layers fold is gone', () => {
    expect(HTML).not.toContain('id="drawLayerActions"');
    expect(HTML).not.toContain('id="drawLayerAdd"');
    expect(HTML).toContain('id="editorLayerProps"');
  });
  it('a REAL tap on the Properties\' ＋ Layer: one feature, two inner rows, the new one "Layer 2" just above the selected one and active; ONE undo step', async () => {
    const ed = mount();
    await selectEditorRow('layer:0');
    const steps = ed.pushState.mock.calls.length;
    $('edProps_addLayer').click();
    for (let i = 0; i < 50 && ed._layers.length < 3; i++) await settle();
    await settle();
    expect(stackItems().map((i) => i.key)).toEqual(['layer:0', 'layer:1']); // still two features
    const made = ed._layers.find((l) => !['0', '1'].includes(l.id));
    expect(made).toMatchObject({ featureId: '0', layerName: 'Layer 2', name: 'Vector 1 · Layer 2' });
    expect(ed._layers.map((l) => l.id)).toEqual(['0', made.id, '1']); // above its anchor, under the next feature
    expect(ed._activeLayer).toBe(made.id);
    expect(ed.pushState.mock.calls.length).toBe(steps + 1);
    expect(innerNames('layer:0')).toEqual(['Layer 2', 'Layer 1']);
    // both stacks: the Vector folds two inner rows, the new one selected
    expect(editorSelection()).toEqual({ key: 'layer:0', sub: made.id });
    expect([...edCard('layer:0').querySelectorAll('.ed-stack-sub .ed-stack-sub-name')].map((n) => n.textContent)).toEqual(['Layer 2', 'Layer 1']);
    expect($(edRowId('layer:0', made.id)).closest('.ed-stack-sub').classList.contains('is-selected')).toBe(true);
    expect(edCard('layer:0').classList.contains('subs-open')).toBe(true);
    expect(sideCard('layer:0').querySelectorAll('.ed-stack-sub').length).toBe(2); // the sidebar card opened on it (Pixel's openForSub)
    // a second one goes above the SELECTED one (the new Layer 2): Layer 3 on top
    await addVectorLayer();
    expect(innerNames('layer:0')).toEqual(['Layer 3', 'Layer 2', 'Layer 1']);
  });
  it('nothing selected that is a Vector: nothing is added (Pixel\'s addPaintLayer without a patch)', async () => {
    const ed = mount();
    ed._layers.push({ id: '9', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' });
    ed._activeLayer = '9'; // a Brick part selected
    expect(await addVectorLayer()).toBeNull();
    expect(ed._layers).toHaveLength(3);
  });
  it('the new layer takes the FEATURE\'s Thicken side, Strength, Z offset and Stamp switch; its stamp settings are fresh', () => {
    const ed = mount();
    Object.assign(ed._layers[0], { placement: 'afterBack', strength: 0.5, zOffset: 0.1, depth: -0.4, profile: 'ballnose' });
    const made = addInnerLayer(ed, '0');
    expect(made).toMatchObject({ placement: 'afterBack', strength: 0.5, zOffset: 0.1, carve: true });
    expect(made.depth).toBeGreaterThan(0); // its own Relief: a new layer's default (raised), not the anchor's
    expect(made.profile).not.toBe('ballnose');
  });
});

describe('selecting an inner layer = the drawing target (today\'s active-layer rule)', () => {
  it('a tap on an inner row selects it; drawing goes into it; a tap on the Vector row (the feature) keeps it as the target', async () => {
    const ed = mount();
    const made = addInnerLayer(ed, '0');
    await selectEditorRow('layer:0', '0');
    expect(ed._activeLayer).toBe('0');
    expect(ensureActiveLayer(ed)).toBe('0'); // what a stroke / shape / text lands on
    $(edRowId('layer:0', made.id)).click();
    await settle();
    expect(ed._activeLayer).toBe(made.id);
    expect(ensureActiveLayer(ed)).toBe(made.id);
    await selectEditorRow('layer:0'); // the feature row: its selected inner layer stays the target
    expect(ed._activeLayer).toBe(made.id);
    expect(editorSelection()).toEqual({ key: 'layer:0', sub: null }); // the tree: the FEATURE row is the selection (its panels)
    await selectEditorRow('layer:1');
    expect(editorSelection()).toEqual({ key: 'layer:1', sub: null });
    await selectEditorRow('layer:1', '1');
    expect(editorSelection()).toEqual({ key: 'layer:1', sub: '1' }); // a one-layer Vector: its one inner row
  });
  it('the phone\'s folded tree: ONE path row "Vector 1 › Layer 2"; its Layers button folds / unfolds it; unfolding picks nothing', async () => {
    const ed = mount();
    window.matchMedia = (q) => ({ matches: q.includes('max-width: 767px'), media: q, addEventListener() {}, removeEventListener() {} });
    const made = addInnerLayer(ed, '0');
    await selectEditorRow('layer:0', made.id);
    // (the phone starts folded: EDITOR_STACK_LAYOUTS startFolded)
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(true);
    expect($('editorLayerStackPathText').dataset.path).toBe('Vector 1 › Layer 2'); // the words (the icons are aria-hidden)
    $('editorLayerStackPathToggle').click();
    expect($('editorLayerStack').classList.contains('is-folded')).toBe(false);
    expect(ed._activeLayer).toBe(made.id); // unfolding picks nothing
  });
  it('the editor\'s chevron folds / unfolds the inner rows', async () => {
    const ed = mount();
    addInnerLayer(ed, '0');
    refreshEditorStack();
    expect(edCard('layer:0').classList.contains('subs-open')).toBe(true);
    edCard('layer:0').querySelector('[data-ed-caret]').click();
    expect(edCard('layer:0').classList.contains('subs-open')).toBe(false);
    edCard('layer:0').querySelector('[data-ed-caret]').click();
    expect(edCard('layer:0').classList.contains('subs-open')).toBe(true);
  });
});

describe('an inner row\'s ⋯: Rename / Move up / Move down / Delete, and its eye (Pixel\'s paint-layer rows)', () => {
  it('the menus: an inner row as a paint layer; the several-layer Vector row as a feature; a one-layer Vector row as before', () => {
    const ed = mount();
    expect(rowMenuItems(rowSubject(item('layer:1'))).map((m) => m.id)).toEqual(['rename', 'stamp', 'colour', 'lock', 'delete']); // as before
    expect(rowMenuItems(rowSubject(item('layer:1'), '1')).map((m) => m.id)).toEqual(['rename', 'stamp', 'colour']); // its only inner layer: no move, no delete; its own Stamp + Colour (Fred 2026-12-26)
    const made = addInnerLayer(ed, '0');
    expect(rowMenuItems(rowSubject(item('layer:0'), made.id)).map((m) => m.id)).toEqual(['rename', 'stamp', 'colour', 'down', 'toFeature', 'delete']); // the top one (+ Move to new feature, Fred 2026-12-27)
    expect(rowMenuItems(rowSubject(item('layer:0'), '0')).map((m) => m.id)).toEqual(['rename', 'stamp', 'colour', 'up', 'toFeature', 'delete']);
    expect(rowMenuItems(rowSubject(item('layer:0'))).map((m) => m.id)).toEqual(['rename', 'stamp', 'colour', 'lock', 'delete']);
    refreshEditorStack();
    expect($(`edStackEye_${edRowId('layer:0', made.id).slice('edStackRow_'.length)}`)).toBeTruthy();
    expect(edCard('layer:0').querySelector('.ed-stack-sub [data-ed-tog]')).toBeNull(); // no stamp / colour toggles on an inner row (Pixel's)
  });
  it('Move down / up reorders the inner layers -- the stamp order and the drawing with them, ONE step each', () => {
    const ed = mount();
    const made = addInnerLayer(ed, '0');
    const { nx, nz } = resolveGrid(W, H, SP);
    for (const l of ed._layers) l._mask = new Float32Array(nx * nz);
    expect(_collectStampPasses(nx, nz).map((p) => p.id)).toEqual(['0', made.id, '1']);
    ed._sketchLayer.node.appendChild(Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'circle'), {})).setAttribute('data-layer', made.id);
    const steps = ed.pushState.mock.calls.length;
    run(rowSubject(item('layer:0'), made.id), 'down');
    expect(ed.pushState.mock.calls.length).toBe(steps + 1);
    expect(_collectStampPasses(nx, nz).map((p) => p.id)).toEqual([made.id, '0', '1']);
    expect(innerNames('layer:0')).toEqual(['Layer 1', 'Layer 2']);
    expect([...ed._sketchLayer.node.children].map((n) => n.getAttribute('data-layer'))).toEqual([made.id, '0', '1']); // drawn under it now
    run(rowSubject(item('layer:0'), made.id), 'up');
    expect(_collectStampPasses(nx, nz).map((p) => p.id)).toEqual(['0', made.id, '1']);
  });
  it('Rename writes the inner layer\'s own name (the feature keeps its name); the Vector row\'s Rename is the feature\'s', () => {
    const ed = mount();
    const made = addInnerLayer(ed, '0');
    const input = () => document.querySelector('.ed-stack-rename');
    refreshEditorStack();
    run(rowSubject(item('layer:0'), '0'), 'rename'); // no row passed: nothing to edit in place
    expect(input()).toBeNull();
    const row = $(edRowId('layer:0', '0')).closest('.ed-stack-sub');
    const s = rowSubject(item('layer:0'), '0');
    rowMenuItems(s).find((m) => m.id === 'rename').run(s, row);
    expect(input().value).toBe('Layer 1');
    input().value = 'Raised panel';
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(ed._layers[0]).toMatchObject({ name: 'Vector 1', layerName: 'Raised panel' });
    expect(innerNames('layer:0')).toEqual(['Layer 2', 'Raised panel']);
    expect(innerLayerName(made)).toBe('Layer 2');
  });
  it('Delete removes the inner layer and its art; the layer under it becomes the target; ONE step; never the last one', () => {
    const ed = mount();
    const made = addInnerLayer(ed, '0');
    ed._sketchLayer.node.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'circle')).setAttribute('data-layer', made.id);
    const steps = ed.pushState.mock.calls.length;
    run(rowSubject(item('layer:0'), made.id), 'delete');
    expect(ed.pushState.mock.calls.length).toBe(steps + 1);
    expect(ed._layers.map((l) => l.id)).toEqual(['0', '1']);
    expect(ed._sketchLayer.node.querySelector(`[data-layer="${made.id}"]`)).toBeNull();
    expect(ed._activeLayer).toBe('0');
    expect(rowMenuItems(rowSubject(item('layer:0'), '0')).map((m) => m.id)).not.toContain('delete');
  });
  it('the eye hides that inner layer only; the several-layer Vector row\'s eye hides all of it', async () => {
    const ed = mount();
    const made = addInnerLayer(ed, '0');
    await EDITOR_ROW_EYE.inner.set(rowSubject(item('layer:0'), made.id), false);
    expect(ed._layers.map((l) => l.visible)).toEqual([true, false, true]);
    const v = rowSubject(item('layer:0'));
    expect(v.kind).toBe('vector');
    EDITOR_ROW_EYE.vector.set(v, false);
    expect(ed._layers.filter((l) => l.id !== '1').map((l) => l.visible)).toEqual([false, false]);
    expect(ed._layers.find((l) => l.id === '1').visible).toBe(true);
  });
  it('the several-layer Vector row\'s Delete removes every inner layer, ONE step', () => {
    const ed = mount();
    addInnerLayer(ed, '0');
    const steps = ed.pushState.mock.calls.length;
    run(rowSubject(item('layer:0')), 'delete');
    expect(ed._layers.map((l) => l.id)).toEqual(['1']);
    expect(ed.pushState.mock.calls.length).toBe(steps + 1);
  });
});

describe('the card rows and the Stamp settings: the feature\'s vs. the selected inner layer\'s', () => {
  it('Relief / Soften / Organic <-> Flat edit the SELECTED inner layer; Strength / Z offset / Thicken / Stamp the whole feature', async () => {
    const ed = mount();
    const made = addInnerLayer(ed, '0');
    const it0 = () => item('layer:0'), R = FEATURE_TYPES.draw.rows;
    await selectEditorRow('layer:0', made.id);
    R.relief.set(it0(), 'carved');
    expect(made.depth).toBeLessThan(0);
    expect(ed._layers[0].depth).toBe(0.3);
    R.follow.set(it0(), 40); // Organic <-> Flat replaced Ground under it on a Vector (Fred 2026-12-27)
    expect(made.surfaceFlat).toBe(0.4);
    R.strength.set(it0(), 50);
    R.zOffset.set(it0(), 0.25);
    expect([ed._layers[0].strength, made.strength]).toEqual([0.5, 0.5]);
    expect([ed._layers[0].zOffset, made.zOffset]).toEqual([0.25, 0.25]);
    FEATURE_TYPES.draw.setPlacement(it0(), 'afterBack');
    expect([ed._layers[0].placement, made.placement]).toEqual(['afterBack', 'afterBack']);
    FEATURE_TYPES.draw.enabled.set(it0(), false);
    expect([ed._layers[0].carve, made.carve, ed._layers[2].carve]).toEqual([false, false, true]);
  });
});

describe('Move to layer (the canvas context menu): it lists the inner layers', () => {
  it('a several-layer Vector\'s layers read "<feature> › <layer>"; a one-layer Vector reads its name, as before', () => {
    const ed = mount();
    addInnerLayer(ed, '0');
    const move = CONTEXT_MENU_ITEMS.find((m) => m.id === 'move-to-layer');
    expect(move.submenu(ed, { selection: [] }).map((r) => r.label)).toEqual(['Vector 1 › Layer 1', 'Vector 1 › Layer 2', 'Vector 2', 'New layer…']);
  });
});

describe('Move to layer \u203a "New layer\u2026": a new INNER layer of the selection\'s Vector feature (owner 2026-12-29)', () => {
  it('a shape on Vector 2, Vector 1 active: the new layer is Vector 2\'s inner layer (its feature fields copied), the shape in it, ONE undo step', () => {
    const ed = mount();
    Object.assign(ed._layers[1], { strength: 0.4, zOffset: 0.1, placement: 'afterBack' });
    const node = ed._sketchLayer.node.querySelector('[data-layer="1"]');
    const shape = { node, attr: (k) => node.getAttribute(k) };
    const before = ed._layers.length;
    ed.pushState.mockClear();
    const sub = CONTEXT_MENU_ITEMS.find((m) => m.id === 'move-to-layer').submenu(ed, { selection: [shape] });
    sub.find((r) => r.label === 'New layer\u2026').run();
    expect(ed._layers).toHaveLength(before + 1);
    const made = ed._layers.find((l) => String(l.id) === node.getAttribute('data-layer'));
    expect(made.featureId).toBe('1'); // in Vector 2, not a new feature
    expect(made.name).toBe('Vector 2 \u00b7 Layer 2'); // the record's name; the stack shows 'Layer 2'
    expect([made.strength, made.zOffset, made.placement]).toEqual([0.4, 0.1, 'afterBack']);
    expect(innerNames('layer:1')).toEqual(['Layer 2', 'Layer 1']); // top first
    expect(ed.pushState).toHaveBeenCalledTimes(1); // the new layer and the move: one step
  });
  it('nothing selected on a Vector: the active layer\'s feature takes it', () => {
    const ed = mount();
    const sub = CONTEXT_MENU_ITEMS.find((m) => m.id === 'move-to-layer').submenu(ed, { selection: [] });
    ed.pushState.mockClear();
    sub.find((r) => r.label === 'New layer\u2026').run();
    expect(ed._layers.find((l) => l.featureId === '0')).toBeTruthy();
    expect(ed.pushState).toHaveBeenCalledTimes(1);
  });
});

describe('Send (Fusion) payload: a two-layer Vector ships exactly as the same two layers did', () => {
  const mockEditor = (layers, content) => ({ _draw: {}, _mW: 7, _mH: 9, _layers: layers,
    _sketchLayer: { node: { innerHTML: content }, children: () => { const a = []; a.toArray = () => a; return a; } } });
  it('the Send candidates (export-flow.js exportableStampLayers) are equal, layer for layer', () => {
    const content = '<rect data-layer="0" width="1" height="1"/><circle data-layer="1" r="1"/>';
    const apart = mockEditor([{ id: '0', name: 'Vector 1', visible: true, carve: true, depth: 0.3, profile: 'flat', _mask: { body: new Float32Array(4) } },
      { id: '1', name: 'Vector 1 · Layer 2', visible: true, carve: true, depth: -0.2, profile: 'vbit', _mask: { body: new Float32Array(4) } }], content);
    window.svgEditor = apart;
    const today = exportableStampLayers();
    const grouped = mockEditor([{ id: '0', name: 'Vector 1', visible: true, carve: true, depth: 0.3, profile: 'flat', _mask: { body: new Float32Array(4) } }], content);
    window.svgEditor = grouped;
    const made = addInnerLayer(grouped, '0'); // the real ＋ Layer op
    Object.assign(made, { depth: -0.2, profile: 'vbit', _mask: { body: new Float32Array(4) } });
    expect(made.id).toBe('1');
    const strip = (c) => c.map(({ mask, ...rest }) => rest);
    expect(strip(exportableStampLayers())).toEqual(strip(today));
    expect(today).toHaveLength(2);
  });
});
