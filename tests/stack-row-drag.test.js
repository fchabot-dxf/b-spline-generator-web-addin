/**
 * DRAG A ROW FROM ANYWHERE (Fred 2026-11-30, on the desktop stack shot: "Remove hamburger and allow dragging from anywhere";
 * it reverses 2026-11-23's "cards move ONLY by the ≡ handle"): main/layer-stack.js ROW_DRAG, in BOTH stacks (one stackCard).
 *  - no ≡ handle on a feature row (the Thicken line keeps its own);
 *  - a mouse press on the row's head + a move past the click threshold drags (the same drop, one undo step); a still click
 *    selects / opens as before, and the release of a drag is never a click;
 *  - a finger drags after a long-press (ROW_DRAG.holdMs); a quick swipe never drags (the list scrolls);
 *  - the row's buttons (eye, stamp, colour, ⋯, chevron, the sidebar Stamp box) never start a drag; fixed rows never drag.
 * Real shapes: the editor roster as the app keeps it (two Vector layers with drawn nodes, a Lattice, brick parts), an STL
 * record, the real stack builder and drop path.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  initLayerStack, refreshEditorStack, refreshLayerStack, editorSelection, selectEditorRow, stackSequence, THICKEN_LINE_KEY, BACK_LINE_KEY, ROW_DRAG, openStackKey,
  _resetLayerStackForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { MULTISELECT_HOLD_MS } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-multiselect-gesture.js';

const $ = (id) => document.getElementById(id);
const DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><div id="layerStackCard"></div><span id="layerStackSummary"></span>'
  + '<div id="editorMobileDrawer"><div id="editorDrawerContent"><div id="editorLayerStack" class="ed-stack"><div class="ed-stack-head"><button id="editorLayerStackPathToggle"></button><span id="editorLayerStackTitle"></span><span id="editorLayerStackCount"></span>'
  + '<div id="editorLayerStackAddGrid"></div><span id="editorLayerStackPathText"></span></div><div id="editorLayerStackList"></div></div><div id="editorDrawerBody"></div></div></div>';
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = {};
function mount() {
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = DOM;
  const ed = { _layers: [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat1', layers: { rails: '1' } } },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
    { id: '4', name: 'Brick frame', visible: true, carve: true, depth: 0.125, brickKind: 'frame' },
    { id: '5', name: 'Draw 2', visible: true, carve: true, depth: 0.2, profile: 'vbit', angle: 90 },
  ], _activeLayer: '0', pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), _selectedElements: [] };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  svg.appendChild(g);
  for (const id of ['0', '5']) { const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); r.setAttribute('data-layer', id); g.appendChild(r); }
  document.body.appendChild(svg);
  const wrap = (n) => ({ node: n, attr: (k) => n.getAttribute(k), addClass: (c) => n.classList.add(c), removeClass: (c) => n.classList.remove(c), hasClass: (c) => n.classList.contains(c) });
  ed._sketchLayer = { node: g, children: () => { const a = [...g.children].map(wrap); a.toArray = () => a; return a; } };
  window.svgEditor = ed;
  P.stlLayers = [{ id: 's1', name: 'Lion', placement: 'withSurface' }];
  P.heightLayers = [];
  P.layerOrder = null;
  initLayerStack();
  refreshEditorStack();
  return ed;
}
const settle = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const rows = (list) => [...$(list).children];
const row = (list, key) => rows(list).find((c) => c.dataset.stackKey === key || c.dataset.stackFixed === key);
const shown = (list) => rows(list).map((c) => c.dataset.stackKey || `fixed:${c.dataset.stackFixed}`);
const layout = (list) => rows(list).forEach((c, i) => { c.getBoundingClientRect = () => ({ top: i * 40, bottom: i * 40 + 40, height: 40, left: 0, right: 300, width: 300 }); });
const pe = (el, type, clientY, pointerType = 'mouse', clientX = 5) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType, button: type === 'pointermove' ? -1 : 0, clientX, clientY }));
/** A press on `el` at row `from`, a move to row `to`, a release, then the click the release makes (as a browser does). */
const mouseDrag = (el, from, to) => { pe(el, 'pointerdown', from * 40 + 10); pe(el, 'pointermove', to * 40 + 10); pe(el, 'pointerup', to * 40 + 10); el.click(); };

beforeEach(() => { for (const k of KEYS) saved[k] = P[k]; });
afterEach(() => {
  vi.useRealTimers();
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _resetLayerStackForTests();
  setEditorTab('artwork');
});

describe('no ≡ handle on a feature row, in either stack (the Thicken line keeps its own)', () => {
  it('neither stack has a handle (nor its room) on a row; the head is the drag area; the line keeps its ≡', () => {
    mount();
    for (const list of ['layerStackList', 'editorLayerStackList']) {
      for (const c of rows(list)) {
        const head = c.querySelector(':scope > .layer-card-head');
        if (c.dataset.stackKey === THICKEN_LINE_KEY) { expect(head.querySelector('.layer-card-handle').textContent, list).toBe('≡'); continue; }
        expect(head.querySelector('.layer-card-handle, .layer-card-handle-space'), `${list} ${c.dataset.stackKey || c.dataset.stackFixed}`).toBeNull();
        expect(head.classList.contains('layer-card-drag'), `${list} ${c.dataset.stackKey || c.dataset.stackFixed}`).toBe(!c.dataset.stackFixed && c.dataset.stackKey !== BACK_LINE_KEY); // the Back line (2026-12-28) never drags: rows cross it
      }
    }
    expect(ROW_DRAG.holdMs).toBe(MULTISELECT_HOLD_MS); // the context menu's own long-press
  });
});

describe('a mouse drag from the row body: the same drop as the old handle drag; a still click selects as before', () => {
  it('editor: Draw 1 dragged UP by its NAME above Draw 2 = stamped later + drawn on top, ONE editor step; the release selects nothing', async () => {
    const ed = mount();
    const L = 'editorLayerStackList';
    expect(shown(L)).toEqual(['fixed:frame', THICKEN_LINE_KEY, 'stl:s1', 'layer:5', 'bricks', 'layer:1', 'layer:0', BACK_LINE_KEY]);
    await selectEditorRow('layer:1');
    const steps = ed.pushState.mock.calls.length;
    layout(L);
    mouseDrag(row(L, 'layer:0').querySelector('.layer-card-name'), 6, 3);
    await settle();
    expect(P.layerOrder).toEqual(['layer:1', 'bricks', 'layer:5', 'layer:0', 'stl:s1']); // the old handle drag's own result
    expect([...ed._sketchLayer.node.children].map((n) => n.getAttribute('data-layer'))).toEqual(['5', '0']);
    expect(ed.pushState.mock.calls.length).toBe(steps + 1);
    expect(editorSelection()).toEqual({ key: 'layer:1', sub: null }); // the release's click did not select the dropped row
    // a press + release without moving (within the click threshold) is a click: it selects, nothing moves
    layout(L);
    const before = stackSequence($(L)), order = P.layerOrder;
    const name = row(L, 'layer:5').querySelector('.layer-card-name');
    pe(name, 'pointerdown', 3 * 40 + 10); pe(name, 'pointermove', 3 * 40 + 12); pe(name, 'pointerup', 3 * 40 + 12); name.click();
    await settle();
    expect(stackSequence($(L))).toEqual(before);
    expect(P.layerOrder).toEqual(order);
    expect(editorSelection().key).toBe('layer:5');
  });
  it('sidebar: a mouse drag from the row head crosses the line (placement written); a still click selects the row', async () => {
    const ed = mount();
    const L = 'layerStackList';
    layout(L);
    const icon = row(L, 'layer:0').querySelector('.layer-card-icon'); // anywhere on the head, not only the name
    mouseDrag(icon, 6, 1); // above the Thicken line (row 1)
    await settle();
    expect(ed._layers.find((l) => l.id === '0').placement).toBe('afterBack');
    expect(openStackKey()).toBeNull(); // the release picked nothing
    row(L, 'layer:5').querySelector('.layer-card-name').click();
    expect(openStackKey()).toBe('layer:5');
    expect(row(L, 'layer:5').classList.contains('is-selected')).toBe(true);
  });
});

describe('touch: a long-press drags, a swipe scrolls', () => {
  it('a finger held ROW_DRAG.holdMs then moved drags (placement written); a quick swipe never drags', async () => {
    const ed = mount();
    const L = 'layerStackList';
    layout(L);
    const before = stackSequence($(L));
    const name = () => row(L, 'layer:0').querySelector('.layer-card-name');
    // a quick swipe: down, moved past the finger's threshold at once, up
    vi.useFakeTimers();
    pe(name(), 'pointerdown', 6 * 40 + 10, 'touch'); pe(name(), 'pointermove', 1 * 40 + 10, 'touch');
    vi.advanceTimersByTime(ROW_DRAG.holdMs + 50);
    pe(name(), 'pointerup', 1 * 40 + 10, 'touch');
    expect(stackSequence($(L))).toEqual(before);
    expect(ed._layers[0]).not.toHaveProperty('placement');
    // a short tap (shorter than the hold): no drag either
    pe(name(), 'pointerdown', 6 * 40 + 10, 'touch'); vi.advanceTimersByTime(ROW_DRAG.holdMs - 100); pe(name(), 'pointerup', 6 * 40 + 10, 'touch');
    vi.advanceTimersByTime(200);
    expect(stackSequence($(L))).toEqual(before);
    // the long-press: held still, then moved above the line
    pe(name(), 'pointerdown', 6 * 40 + 10, 'touch');
    vi.advanceTimersByTime(ROW_DRAG.holdMs + 10);
    const n = name();
    pe(n, 'pointermove', 1 * 40 + 10, 'touch'); pe(n, 'pointerup', 1 * 40 + 10, 'touch');
    vi.useRealTimers();
    await settle();
    expect(ed._layers.find((l) => l.id === '0').placement).toBe('afterBack');
  });
});

// batch-1228c (matrix layers, "Row drag by touch", failing on a busy page): the hold's timer ran LATE -- the page busy past
// ROW_DRAG.holdMs -- before the swipe's queued pointermoves were dispatched, so the swipe read as held and dragged. A move (or
// release) whose event time is BEFORE the hold fired happened before it: still a swipe (a tap). Both lists, both hold paths.
describe('touch on a busy page: a swipe whose moves arrive after a late hold timer never drags', () => {
  const busy = (ms) => { const t = performance.now(); while (performance.now() - t < ms) { /* the page busy */ } };
  const late = (el, y) => new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', button: -1, clientX: 5, clientY: y });
  for (const L of ['layerStackList', 'editorLayerStackList']) it(`${L}: the swipe's moves, queued behind the late hold, reorder nothing`, async () => {
    const ed = mount();
    layout(L);
    const before = stackSequence($(L));
    const name = () => row(L, 'layer:0').querySelector('.layer-card-name');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); // (the clock events are stamped with stays real)
    const el = name();
    pe(el, 'pointerdown', 6 * 40 + 10, 'touch');
    const moved = late(el, 1 * 40 + 10), up = new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', button: 0, clientX: 5, clientY: 1 * 40 + 10 });
    busy(3); // the swipe happened (its events stamped); the page is busy, the hold's timer runs only now
    vi.advanceTimersByTime(ROW_DRAG.holdMs + 50);
    el.dispatchEvent(moved); el.dispatchEvent(up);
    vi.useRealTimers();
    await settle();
    expect(stackSequence($(L))).toEqual(before);
    expect(ed._layers[0]).not.toHaveProperty('placement');
  });
});

describe('the row\'s buttons never start a drag; a fixed row never drags', () => {
  it('a mouse press on the eye / chevron then a long move reorders nothing; the head does', async () => {
    const ed = mount();
    // the same row in both lists since 2026-12-24: eye + chevron (the rest is in the editor's Properties / the sidebar's card)
    for (const [L, sels] of [['editorLayerStackList', ['[data-ed-eye]', '.ed-stack-caret']], ['layerStackList', ['[data-ed-eye]', '.ed-stack-caret']]]) {
      layout(L);
      const before = stackSequence($(L));
      for (const sel of sels) {
        const b = row(L, 'layer:0').querySelector(`:scope > .layer-card-head ${sel}`);
        expect(b, `${L} ${sel}`).toBeTruthy();
        pe(b, 'pointerdown', 6 * 40 + 10); pe(b, 'pointermove', 1 * 40 + 10); pe(b, 'pointerup', 1 * 40 + 10);
        await settle(2);
        expect(stackSequence($(L)), `${L} ${sel}`).toEqual(before);
        layout(L);
      }
    }
    // the Wood frame row: no drag
    const L = 'editorLayerStackList';
    layout(L);
    const f = row(L, 'frame').querySelector('.layer-card-name');
    pe(f, 'pointerdown', 10); pe(f, 'pointermove', 6 * 40); pe(f, 'pointerup', 6 * 40);
    expect(shown(L)[0]).toBe('fixed:frame');
    expect(P.layerOrder).toBeNull();
    expect(ed._layers.some((l) => 'placement' in l)).toBe(false);
    // ... while the same press on the row's own head does drag (the guard above is not vacuous)
    mouseDrag(row(L, 'layer:0').querySelector('.layer-card-name'), 6, 3);
    await settle();
    expect(P.layerOrder).toEqual(['layer:1', 'bricks', 'layer:5', 'layer:0', 'stl:s1']);
    refreshLayerStack();
  });
});
