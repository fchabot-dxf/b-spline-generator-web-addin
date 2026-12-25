/**
 * 2026-12-25 (Fred's phone, live site, board "claude 72": the 2D editor opened on an EMPTY canvas -- the CSS dot grid
 * only -- for a long time). Measured at 390x844, CPU 4x: the open was ONE 1.27 s task; the terrain backdrop (the top
 * view's 384-wide heightmap + its PNG encode) ran first, in setModelMetrics, and then AGAIN right after it in open(),
 * before the drawing was imported. Now:
 *   (a) the backdrop is synced once per open (one PNG encode);
 *   (b) the open-the-editor tap imports the drawing first; the terrain comes a frame later, behind the 'backdrop' stage;
 *   (c) a terrain that throws leaves the drawing as it is and is named in the diagnostics (Settings > Log for Claude).
 *
 * The REAL editor-io open() / sync3DBackground and VectorEditor.prototype.setModelMetrics / pushState run on an editor
 * whose svg.js layers are thin wrappers over real DOM nodes (this environment has no svg.js; the app loads it from a
 * CDN), and the REAL openEditorSession drives it.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { VectorEditor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor.js';
import { open } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-io.js';
import { openEditorSession } from '../bspline-frame-builder/b-spline-gen/html/main/stamp/svg-source.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { diagErrors } from '../bspline-frame-builder/b-spline-gen/html/main/copy-diagnostics.js';
import { actionLog } from '../bspline-frame-builder/b-spline-gen/html/core/action-log.js';

const NS = 'http://www.w3.org/2000/svg';
const settle = () => new Promise((r) => setTimeout(r, 0)); // the paint step is immediate in tests (tests/setup-paint.js)

/** A thin svg.js-like wrapper over a real DOM node: what open() / sync3DBackground / setModelMetrics call. */
function wrap(node) {
  const w = {
    node,
    get type() { return node.nodeName.toLowerCase(); },
    clear() { while (node.firstChild) node.removeChild(node.firstChild); return w; },
    svg(str) {
      if (str === undefined) return node.innerHTML;
      const doc = new DOMParser().parseFromString(`<svg xmlns="${NS}">${str}</svg>`, 'image/svg+xml');
      for (const ch of [...doc.documentElement.childNodes]) node.appendChild(document.importNode(ch, true));
      return w;
    },
    children() { const arr = [...node.children].map(wrap); arr.toArray = () => arr; return arr; },
    add(child) { node.appendChild(child.node); return child; },
    image(href) { const el = document.createElementNS(NS, 'image'); el.setAttribute('href', href); node.appendChild(el); return wrap(el); },
    rect(rw, rh) { const el = document.createElementNS(NS, 'rect'); el.setAttribute('width', rw); el.setAttribute('height', rh); node.appendChild(el); return wrap(el); },
    group() { const el = document.createElementNS(NS, 'g'); node.appendChild(el); return wrap(el); },
    findOne(sel) { const el = node.querySelector(sel); return el ? wrap(el) : null; },
    size(sw, sh) { node.setAttribute('width', sw); node.setAttribute('height', sh); return w; },
    attr(k, v) {
      if (typeof k === 'object') { for (const [a, b] of Object.entries(k)) node.setAttribute(a, b); return w; }
      if (v === undefined) return node.getAttribute(k);
      node.setAttribute(k, v); return w;
    },
    fill() { return w; }, stroke() { return w; }, css() { return w; }, id(v) { node.setAttribute('id', v); return w; },
    hasClass(c) { return node.classList.contains(c); }, addClass(c) { node.classList.add(c); return w; }, removeClass(c) { node.classList.remove(c); return w; },
    back() { node.parentNode.insertBefore(node, node.parentNode.firstChild); return w; },
    after(o) { node.after(o.node); return w; },
    remove() { node.remove(); return w; },
    viewbox() { return w; },
  };
  return w;
}

/** A real VectorEditor (its prototype) on DOM-backed layers. */
function makeEditor() {
  const svg = document.createElementNS(NS, 'svg');
  document.body.appendChild(svg);
  const layer = () => { const g = document.createElementNS(NS, 'g'); svg.appendChild(g); return wrap(g); };
  const ed = Object.create(VectorEditor.prototype);
  Object.assign(ed, {
    _draw: Object.assign(wrap(svg), { node: svg }), _bgLayer: layer(), _gridLayer: null, _sketchLayer: layer(), _guideLayer: { clear() {} },
    _handleLayer: layer(), _highlightLayer: layer(), _mW: 7, _mH: 9, _layers: [], _activeLayer: null, _nextLayerId: 0,
    _selectedElements: [], _selectedNodes: [], _undoStack: [], _redoStack: [], _fontSize: 1, _notifyChange() {},
  });
  return ed;
}

// A saved board: two strokes on one layer (the shape P.editorSvg has after draw + Apply).
const SAVED = `<svg xmlns="${NS}" width="672" height="864" viewBox="0 0 7 9" data-editor-layers="[{&quot;id&quot;:&quot;1&quot;,&quot;name&quot;:&quot;Layer 1&quot;}]" data-editor-active-layer="1">`
  + '<path fill="#000000" data-layer="1" d="M1 1 L3 1 L3 3 L1 3 Z"/><path fill="#000000" data-layer="1" d="M4 4 L6 4 L6 6 Z"/></svg>';

let canvas, encodes, events, editor;
beforeEach(() => {
  document.body.innerHTML = '<div id="svgEditorModal" style="display:none"></div><canvas id="svgEditorTopView" width="4" height="4"></canvas>';
  canvas = document.getElementById('svgEditorTopView');
  encodes = 0; events = [];
  canvas.toDataURL = () => { encodes++; events.push(`encode(drawn paths: ${editor._sketchLayer.node.querySelectorAll('path').length})`); return 'data:image/png;base64,TERRAIN'; };
  editor = makeEditor();
  window.svgEditor = editor;
  P.editorSvg = SAVED; P.widthIn = 7; P.heightIn = 9;
});
afterEach(() => { delete window.svgEditor; });

const drawnPaths = () => editor._sketchLayer.node.querySelectorAll('path').length;
const terrain = () => editor._bgLayer.node.querySelectorAll('image');

describe('editor open: the backdrop is synced once, after the drawing', () => {
  it('(a) one open = ONE terrain PNG encode (setModelMetrics synced it, then open() synced it again)', async () => {
    const before = diagErrors().length;
    open(editor, SAVED, 7, 9);
    await settle();
    expect(diagErrors().slice(before)).toEqual([]); // the fixture runs the whole open cleanly
    expect(encodes).toBe(1);
    expect(terrain().length).toBe(1);
    expect(drawnPaths()).toBe(2);
  });

  it('(a) the same through the open-the-editor tap (openEditorSession), terrain under the board border', async () => {
    openEditorSession();
    await settle();
    expect(encodes).toBe(1);
    expect(terrain().length).toBe(1);
    expect(editor._bgLayer.node.firstElementChild.nodeName.toLowerCase()).toBe('image'); // drawn a frame later, still at the back
    expect(editor._bgLayer.node.querySelectorAll('rect').length).toBe(1); // the board border, once
  });

  it('(b) the tap imports the drawing BEFORE the terrain work starts; the terrain lands a frame later', async () => {
    openEditorSession();
    // the tap's own task is over: the drawing is in the DOM, the terrain not encoded yet
    expect(drawnPaths()).toBe(2);
    expect(encodes).toBe(0);
    await settle();
    expect(events).toEqual(['encode(drawn paths: 2)']);
    expect(terrain().length).toBe(1);
  });

  it('(b) every other open (boot restore, Cancel, an undo\'s reopen) still draws its terrain in the same call, once', () => {
    open(editor, SAVED, 7, 9);
    expect(encodes).toBe(1);
    expect(terrain().length).toBe(1);
  });

  it('(c) a terrain that throws leaves the drawing on screen and is named in Settings > Log for Claude', async () => {
    canvas.toDataURL = () => { throw new Error('canvas readback lost'); };
    const before = diagErrors().length;
    openEditorSession();
    await settle();
    expect(drawnPaths()).toBe(2);
    expect(editor._layers.map((l) => l.id)).toEqual(['1']);
    expect(editor._undoStack.length).toBe(1); // the open finished: its undo baseline is there
    const added = diagErrors().slice(before);
    expect(added).toEqual(['editor open: backdrop failed: canvas readback lost']);
    expect(actionLog().filter((e) => e.a === 'step-failed').pop()).toMatchObject({ action: 'editor open', step: 'backdrop', msg: 'canvas readback lost' });
  });

  it('(c) a step of the open that throws is named and the open goes on (the tool is still set)', async () => {
    let mode = null;
    editor.setMode = (m) => { mode = m; };
    editor.setModelMetrics = () => { throw new Error('grid failed'); };
    const before = diagErrors().length;
    openEditorSession();
    await settle();
    expect(drawnPaths()).toBe(2);
    expect(mode).not.toBe(null);
    expect(diagErrors().slice(before)).toEqual(['editor open: metrics failed: grid failed']);
  });

  it('a newer backdrop sync supersedes a terrain still waiting (one image, the newest)', async () => {
    openEditorSession();
    editor.sync3DBackground(); // e.g. a rebuild landing while the editor is open (core/render-topview.js)
    await settle();
    expect(encodes).toBe(1);
    expect(terrain().length).toBe(1);
  });
});
