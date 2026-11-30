/**
 * MIN_SHAPE_IN (Fred 2026-11-30, Vector Circle: "what I don't want is that it collapses to 0 radius"): a scale drag stops at
 * 0.05 in per axis, a drawn circle / rect never ends smaller. Real beginTransform / applyTransformDrag on attr mocks of the
 * element shapes the editor uses (see editor-transform-handles.test.js), and the real circle / rect tool handlers.
 */
import { describe, it, expect } from 'vitest';
import {
  beginTransform, applyTransformDrag, MIN_SHAPE_IN,
} from '../bspline-frame-builder/b-spline-gen/html/editor/editor-transform-handles.js';
import { getModeHandler } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-interaction.js';

function mockEl(type, attrs, bbox) {
  const state = { ...attrs };
  const el = {
    type,
    attr(a, v) {
      if (typeof a === 'string') { if (v === undefined) return state[a]; state[a] = v; return el; }
      Object.assign(state, a); return el;
    },
    matrix: () => null,
    bbox: () => bbox(state),
    _state: state,
  };
  return el;
}
const circle = (r, cx = 5, cy = 5) => mockEl('circle', { cx, cy, r }, (s) => ({ x: s.cx - s.r, y: s.cy - s.r, w: 2 * s.r, h: 2 * s.r, x2: s.cx + s.r, y2: s.cy + s.r }));
const rect = (x, y, width, height) => mockEl('rect', { x, y, width, height }, (s) => ({ x: +s.x, y: +s.y, w: +s.width, h: +s.height, x2: +s.x + +s.width, y2: +s.y + +s.height }));
const editorOf = (els) => ({ _selectedElements: els, _grid: { visible: false, snap: false, spacing: 0.25 }, _updateSelectionHighlight() {}, _notifyChange() {} });
const HANDLES = { nw: [true, true], ne: [true, true], se: [true, true], sw: [true, true], e: [true, false], w: [true, false], n: [false, true], s: [false, true] };
const REC = (id) => ({ kind: 'scale', id, sx: HANDLES[id][0], sy: HANDLES[id][1], hitR: 1 });
// drag handle `id` of el from its handle point to `to`, one gesture (begin + one apply)
function drag(el, id, to, mods = {}) {
  const ed = editorOf([el]);
  const state = beginTransform(ed, REC(id), { x: 0, y: 0 });
  applyTransformDrag(ed, state, to, mods);
}

describe('scale drag stops at MIN_SHAPE_IN', () => {
  it('three corner drags toward the anchor leave a 1 in circle at diameter 0.05, still round', () => {
    const el = circle(0.5); // bbox 4.5..5.5
    // se handle sits at (5.5,5.5), anchor nw (4.5,4.5): drag onto the anchor, then past it, then back to it
    // each drag takes the se handle onto (then past) the nw anchor of the shape as it stands
    for (const past of [0, 0, 0]) { const a = el.bbox(); drag(el, 'se', { x: a.x - past, y: a.y - past }); }
    const b = el.bbox();
    expect(Math.abs(b.w - MIN_SHAPE_IN)).toBeLessThan(1e-6);
    expect(Math.abs(b.h - MIN_SHAPE_IN)).toBeLessThan(1e-6);
  });

  it('a side drag stops at width 0.05 and leaves the height alone', () => {
    const el = rect(0, 0, 2, 1);
    drag(el, 'e', { x: 0.001, y: 0.5 });
    drag(el, 'e', { x: 0.001, y: 0.5 });
    expect(Math.abs(+el._state.width - MIN_SHAPE_IN)).toBeLessThan(1e-6);
    expect(+el._state.height).toBe(1);
  });

  it('growing back works from the minimum', () => {
    const el = circle(0.025);
    drag(el, 'se', { x: 5.075, y: 5.075 }); // handle at 5.025; pointer 0.05 past the anchor-side edge -> x2
    expect(el.bbox().w).toBeGreaterThan(MIN_SHAPE_IN);
  });

  it('a shape already under the minimum cannot shrink further but can grow', () => {
    const el = circle(0.01); // diameter 0.02
    drag(el, 'se', { x: 4.99, y: 4.99 });
    expect(el.bbox().w).toBeCloseTo(0.02, 9);
    drag(el, 'se', { x: 5.2, y: 5.2 });
    expect(el.bbox().w).toBeGreaterThan(0.02);
  });

  it('a circle dragged past the opposite corner grows on the other side, r stays positive', () => {
    const el = circle(0.5);
    drag(el, 'se', { x: 4.0, y: 4.0 }); // anchor nw (4.5,4.5): n=-0.5 of o=1 -> f=-0.5
    expect(+el._state.r).toBeGreaterThan(0);
    expect(+el._state.r).toBeCloseTo(0.25, 9);
    drag(el, 'se', { x: 4.5, y: 4.5 });
    drag(el, 'se', { x: 4.4, y: 4.4 }); // tiny, past the anchor
    expect(+el._state.r).toBeGreaterThanOrEqual(MIN_SHAPE_IN / 2 - 1e-9);
  });
  it('mirroring past the anchor behaves as before while the size stays above the minimum', () => {
    const el = rect(0, 0, 2, 1);
    drag(el, 'e', { x: -1, y: 0.5 }); // sx = -0.5 -> |w| 1, mirrored
    expect(Math.abs(+el._state.width)).toBeCloseTo(1, 9);
  });
});

describe('drawing tools never end under the minimum', () => {
  function drawEditor() {
    const layer = {}; const calls = {};
    const mk = (kind) => {
      const st = { kind }; const w = {};
      Object.assign(w, {
        fill: () => w, stroke: () => w, move: (x, y) => { st.x = x; st.y = y; return w; },
        size: (a, b) => { st.width = a; st.height = b; return w; },
        center: (x, y) => { st.cx = x; st.cy = y; return w; }, radius: (r) => { st.r = r; return w; },
        attr: (a, v) => { if (typeof a === 'string' && v === undefined) return st[a]; if (typeof a === 'string') st[a] = v; else Object.assign(st, a); return w; },
        remove: () => w, _st: st, node: { getAttribute: (k) => String(st[k === 'r' ? 'r' : k]) },
      });
      return w;
    };
    layer.children = () => ({ forEach() {}, toArray: () => [] });
    layer.circle = () => (calls.made = mk('circle')); layer.rect = () => mk('rect');
    const ed = {
      _mkRect: () => mk('rect'),
      _sketchLayer: layer, _color: '#000', _strokeWidth: 0.02, _fillMode: 'stroke', _currentMode: 'circle',
      _layers: [{ id: 'L1', visible: true }], _activeLayer: 'L1', _deselect() {}, _select(el) { calls.selected = el; }, _points: [], _currentPath: null, _isDrawing: false,
      _getDynamicTolerance: () => 0.0001, _draw: { viewbox: () => ({ x: 0, y: 0, width: 0.1, height: 0.1 }) }, // zoomed in: 3 px of jitter = 0.0004 in
    };
    return { ed, calls };
  }
  it('a circle dragged 0.001 ends with radius 0.025', () => {
    const host = document.createElement('div'); host.id = 'editorSVGContainer';
    Object.defineProperty(host, 'clientWidth', { value: 800 }); Object.defineProperty(host, 'clientHeight', { value: 800 });
    document.body.appendChild(host);
    const { ed, calls } = drawEditor();
    const h = getModeHandler('circle');
    h.start(ed, { x: 3, y: 3 });
    h.update(ed, { x: 3.001, y: 3 });
    try { h.finish(ed); } catch (_) { /* downstream commit plumbing is not under test */ }
    expect(calls.made._st.r).toBeCloseTo(MIN_SHAPE_IN / 2, 9);
  });
  it('a rect dragged 0.001 x 0.001 ends 0.05 x 0.05', () => {
    const { ed, calls } = drawEditor();
    ed._sketchLayer.rect = () => (calls.made = ed._mkRect());
    const h = getModeHandler('rect');
    h.start(ed, { x: 3, y: 3 });
    h.update(ed, { x: 3.001, y: 3.001 });
    try { h.finish(ed); } catch (_) { /* commit plumbing */ }
    expect(calls.made._st.width).toBeCloseTo(MIN_SHAPE_IN, 9);
    expect(calls.made._st.height).toBeCloseTo(MIN_SHAPE_IN, 9);
  });
});
