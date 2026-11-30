/**
 * Fred 2026-11-30 (Vector tab): the click-by-click straight-line path moves from the Pen to the LINE tool, and the Pen's
 * bare click leaves a dot ("when simply clicking it should make dots"; "the line tool actually makes dots when
 * clicking" -- a zero-length <line> was committed on every bare Line click).
 *   Line: a drag = one <line> press to release (as before); a bare click starts the path -- each click places a point and
 *         a dot marks it (in the draw-preview layer, outside the saved sketch), the dashed segment follows the cursor,
 *         Enter commits ONE path in ONE undo step, Backspace drops the last point, Esc / a tool switch leaves nothing,
 *         a click on the first point closes the shape.
 *   Pen:  a drag = freehand (as before); a bare click = ONE filled <circle>, diameter = the stroke width.
 * Driven through the editor's own mode handler (getModeHandler) against real DOM nodes behind a small svg.js-shaped
 * wrapper (svg.js itself is a CDN script the tests do not load).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { getModeHandler, cancelAnchorPath, commitCurrentDrawing } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-interaction.js';
import { setMode } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-ui.js';
import { VectorEditor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor.js';
import { TOUCH_ROW } from '../bspline-frame-builder/b-spline-gen/html/main/editor-chrome.js';

const NS = 'http://www.w3.org/2000/svg';

function wrap(node) {
  const w = {
    node,
    type: node.tagName.toLowerCase(),
    attr(a, b) {
      if (a && typeof a === 'object') { for (const [k, v] of Object.entries(a)) node.setAttribute(k, String(v)); return w; }
      if (b === undefined) return node.getAttribute(a);
      node.setAttribute(a, String(b)); return w;
    },
    fill(v) { node.setAttribute('fill', String(v)); return w; },
    stroke(o) {
      if (typeof o === 'string') { node.setAttribute('stroke', o); return w; }
      const map = { color: 'stroke', width: 'stroke-width', linecap: 'stroke-linecap', linejoin: 'stroke-linejoin', dasharray: 'stroke-dasharray', opacity: 'stroke-opacity' };
      for (const [k, v] of Object.entries(o || {})) if (map[k] && v != null) node.setAttribute(map[k], String(v));
      return w;
    },
    center(x, y) { node.setAttribute('cx', String(x)); node.setAttribute('cy', String(y)); return w; },
    radius(r) { node.setAttribute('r', String(r)); return w; },
    remove() { node.remove(); return w; },
    addClass(c) { node.classList.add(c); return w; },
    removeClass(c) { node.classList.remove(c); return w; },
    hasClass(c) { return node.classList.contains(c); },
  };
  return w;
}

function group(root, id) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('id', id);
  root.appendChild(g);
  const mk = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); g.appendChild(n); return wrap(n); };
  return {
    node: g,
    path: (d) => mk('path', { d }),
    line: (x1, y1, x2, y2) => mk('line', { x1, y1, x2, y2 }),
    circle: (d) => mk('circle', { r: d / 2 }),
    children: () => { const a = [...g.children].map(wrap); a.toArray = () => a; return a; },
    clear() { g.innerHTML = ''; return this; },
  };
}

let ed, root;
function makeEditor(mode = 'line') {
  root = document.createElementNS(NS, 'svg');
  document.body.appendChild(root);
  const sketch = group(root, 'sketch-layer');
  const preview = group(root, 'draw-preview-layer');
  const e = {
    _sketchLayer: sketch, _drawPreviewLayer: preview,
    _layers: [{ id: '1', name: 'Layer 1', visible: true }], _activeLayer: '1',
    _color: '#ff0000', _strokeWidth: 0.2, _fillMode: 'stroke', _currentMode: mode,
    _points: [], _selectedElements: [], pushes: 0, selected: null,
    _deselect() { this.selected = null; },
    _select(el) { this.selected = el; },
    pushState() { this.pushes++; },
    _notifyChange() {},
    _updateHandles() {}, _updateSelectionHighlight() {}, // setMode's own refresh calls
    _getDynamicTolerance: (px) => px * 0.01,
  };
  e._cancelDrawing = VectorEditor.prototype._cancelDrawing; // the editor's own tool-switch cancel
  return e;
}
const sketchKids = () => [...ed._sketchLayer.node.children];
const previewKids = () => [...ed._drawPreviewLayer.node.children];
const dots = () => previewKids().filter((n) => n.getAttribute('data-click-path-dot') === '1');
const click = (x, y) => { const h = getModeHandler(ed._currentMode); h.start(ed, { x, y }); h.finish(ed); };
const move = (x, y) => getModeHandler(ed._currentMode).update(ed, { x, y });
const press = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
/** the committed path's points, read off its d ("M x,y L x,y ..." from fitCurve) */
const pointsOf = (d) => (String(d).match(/-?\d+(\.\d+)?/g) || []).map(Number).reduce((a, v, i, all) => (i % 2 ? a : [...a, [v, all[i + 1]]]), []);

beforeEach(() => { ed = makeEditor('line'); });
afterEach(() => { cancelAnchorPath(ed); root.remove(); });

describe('Line tool: a bare click starts the click-by-click path (Fred 2026-11-30)', () => {
  it('a bare click commits nothing: no zero-length line, one dot and the dashed segment in the preview layer', () => {
    click(1, 1);
    expect(sketchKids().filter((n) => n.tagName.toLowerCase() === 'line')).toHaveLength(0);
    expect(ed.pushes).toBe(0);
    expect(ed._anchorMode).toBe(true);
    expect(dots()).toHaveLength(1);
    const dash = previewKids().find((n) => n.tagName.toLowerCase() === 'line');
    expect(dash && dash.getAttribute('stroke-dasharray')).toBe('5 4');
    // the aids live outside the saved sketch: the sketch holds only the path being built
    expect(sketchKids().map((n) => n.tagName.toLowerCase())).toEqual(['path']);
    expect(previewKids().every((n) => n.getAttribute('pointer-events') === 'none')).toBe(true);
  });

  it('the dashed segment follows the cursor from the last point', () => {
    click(1, 1); click(4, 1);
    move(6, 3);
    const dash = previewKids().find((n) => n.tagName.toLowerCase() === 'line');
    expect([dash.getAttribute('x1'), dash.getAttribute('y1'), dash.getAttribute('x2'), dash.getAttribute('y2')].map(Number)).toEqual([4, 1, 6, 3]);
  });

  it('3 clicks place 3 points with one dot each; Enter commits ONE 3-point path in ONE undo step and clears the aids', () => {
    click(1, 1); click(4, 1); click(4, 4);
    expect(dots()).toHaveLength(3);
    expect(ed.pushes).toBe(0);
    press('Enter');
    const kids = sketchKids();
    expect(kids).toHaveLength(1);
    expect(kids[0].tagName.toLowerCase()).toBe('path');
    expect(pointsOf(kids[0].getAttribute('d'))).toEqual([[1, 1], [4, 1], [4, 4]]);
    expect(kids[0].getAttribute('d')).not.toMatch(/Z/); // open in stroke mode
    expect(ed.pushes).toBe(1);
    expect(ed.selected && ed.selected.node).toBe(kids[0]);
    expect(previewKids()).toHaveLength(0);
    expect(ed._anchorMode).toBe(false);
  });

  it('Backspace drops the last point and its dot; Enter then commits the rest', () => {
    click(1, 1); click(4, 1); click(4, 4);
    press('Backspace');
    expect(dots()).toHaveLength(2);
    expect(pointsOf(sketchKids()[0].getAttribute('d'))).toEqual([[1, 1], [4, 1]]);
    press('Enter');
    expect(pointsOf(sketchKids()[0].getAttribute('d'))).toEqual([[1, 1], [4, 1]]);
    expect(ed.pushes).toBe(1);
  });

  it('a click on the first point closes the shape and commits it', () => {
    click(1, 1); click(4, 1); click(4, 4); click(1, 1);
    const kids = sketchKids();
    expect(kids).toHaveLength(1);
    expect(kids[0].getAttribute('d').trim()).toMatch(/Z$/);
    expect(pointsOf(kids[0].getAttribute('d'))).toEqual([[1, 1], [4, 1], [4, 4]]);
    expect(ed.pushes).toBe(1);
    expect(previewKids()).toHaveLength(0);
  });

  it('a second press on the last point (a double-click) adds no point', () => {
    click(1, 1); click(4, 1); click(4, 1);
    expect(dots()).toHaveLength(2);
  });

  it('Esc leaves nothing: no path, no dot, no dashed segment, no undo step', () => {
    click(1, 1); click(4, 1);
    press('Escape');
    expect(sketchKids()).toHaveLength(0);
    expect(previewKids()).toHaveLength(0);
    expect(ed.pushes).toBe(0);
    expect(ed._anchorMode).toBe(false);
  });

  it('a tool switch (setMode) leaves nothing either', () => {
    click(1, 1); click(4, 1); click(4, 4);
    setMode(ed, 'select');
    expect(sketchKids()).toHaveLength(0);
    expect(previewKids()).toHaveLength(0);
    expect(ed.pushes).toBe(0);
  });

  it('Enter with one point commits nothing', () => {
    click(1, 1);
    press('Enter');
    expect(sketchKids()).toHaveLength(0);
    expect(previewKids()).toHaveLength(0);
    expect(ed.pushes).toBe(0);
  });

  it('the touch row declares Done beside Cancel, and Done commits the open path', () => {
    expect(TOUCH_ROW.whileDrawing).toEqual(['editorTouchDone', 'editorTouchCancel']);
    const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf-8');
    expect(html).toMatch(/id="editorTouchDone"/);
    click(1, 1); click(4, 1);
    commitCurrentDrawing(ed);
    expect(sketchKids()).toHaveLength(1);
    expect(pointsOf(sketchKids()[0].getAttribute('d'))).toEqual([[1, 1], [4, 1]]);
    expect(ed.pushes).toBe(1);
  });
});

describe('Line tool: a drag is unchanged', () => {
  it('press, drag, release = one <line> from press to release, one undo step, no path aids', () => {
    const h = getModeHandler('line');
    h.start(ed, { x: 1, y: 1 }); h.update(ed, { x: 3, y: 2 }); h.update(ed, { x: 5, y: 3 }); h.finish(ed);
    const kids = sketchKids();
    expect(kids).toHaveLength(1);
    expect(kids[0].tagName.toLowerCase()).toBe('line');
    expect(['x1', 'y1', 'x2', 'y2'].map((a) => Number(kids[0].getAttribute(a)))).toEqual([1, 1, 5, 3]);
    expect(kids[0].getAttribute('stroke-linecap')).toBe('round');
    expect(ed.pushes).toBe(1);
    expect(ed._anchorMode).toBeFalsy();
    expect(previewKids()).toHaveLength(0);
  });
});

describe('Pen: a bare click leaves a dot; a drag still draws freehand', () => {
  beforeEach(() => { root.remove(); ed = makeEditor('draw'); });

  it('a click = ONE filled circle, diameter = the stroke width, in the current colour; one undo step; no click path', () => {
    click(2, 3);
    const kids = sketchKids();
    expect(kids).toHaveLength(1);
    const c = kids[0];
    expect(c.tagName.toLowerCase()).toBe('circle');
    expect(Number(c.getAttribute('r')) * 2).toBeCloseTo(0.2, 10);
    expect([Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))]).toEqual([2, 3]);
    expect(c.getAttribute('fill')).toBe('#ff0000');
    expect(c.getAttribute('stroke')).toBe('none');
    expect(c.getAttribute('data-layer')).toBe('1');
    expect(c.getAttribute('data-lattice')).toBeNull(); // a plain dot, not a lattice node
    expect(ed.pushes).toBe(1);
    expect(ed._anchorMode).toBeFalsy();
    expect(previewKids()).toHaveLength(0);
  });

  it('a few clicks = that many dots', () => {
    click(1, 1); click(2, 2); click(3, 1);
    expect(sketchKids().map((n) => n.tagName.toLowerCase())).toEqual(['circle', 'circle', 'circle']);
    expect(ed.pushes).toBe(3);
  });

  it('a drag = one freehand path, no circle', () => {
    const h = getModeHandler('draw');
    h.start(ed, { x: 1, y: 1 });
    for (let i = 1; i <= 12; i++) h.update(ed, { x: 1 + i * 0.4, y: 1 + Math.sin(i / 2) });
    h.finish(ed);
    const kids = sketchKids();
    expect(kids).toHaveLength(1);
    expect(kids[0].tagName.toLowerCase()).toBe('path');
    expect(kids[0].getAttribute('stroke-linecap')).toBe('round');
    expect(pointsOf(kids[0].getAttribute('d')).length).toBeGreaterThan(2);
    expect(ed.pushes).toBe(1);
  });
});
