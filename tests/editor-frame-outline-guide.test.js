/**
 * Fred 2026-12-27 ("I need to see the frame shape all the time"): the wood frame's outline is a GUIDE (editor-guides.js,
 * the same non-interactive #guide-layer the lattice boundary uses), drawn from the frame profile's own paths, ABOVE every
 * content layer in every tab -- the sketch layer, the Pixel patches group, the bricks -- and never hit-testable.
 * A DOM-backed svg.js stand-in (no real svg.js in node) under the REAL createEditorCanvas, drawFrameProfile, refreshGuides
 * and syncHeightOverlay.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { createEditorCanvas } from '../bspline-frame-builder/b-spline-gen/html/editor/init.js';
import { drawFrameProfile, setFrameProfileProvider, frameCutProfile } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { refreshGuides, GUIDE_LAYER_ID, FRAME_OUTLINE_CLASSES } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-guides.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import {
  initHeightPanel, newHeightPatch, syncHeightOverlay, _resetHeightPanelForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';

const NS = 'http://www.w3.org/2000/svg';
/** The slice of svg.js these modules use, over real DOM nodes. */
function wrap(node) {
  const w = {
    node,
    add(child) { node.appendChild(child.node); return w; },
    _make(tag, attrs = {}) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); node.appendChild(n); return wrap(n); },
    group() { return w._make('g'); },
    path(d) { return w._make('path', { d }); },
    rect(width, height) { return w._make('rect', { width, height }); },
    circle(d) { return w._make('circle', { r: d / 2 }); },
    id(v) { node.id = v; return w; },
    attr(k, v) {
      if (typeof k === 'object') { for (const [a, b] of Object.entries(k)) node.setAttribute(a, b); return w; }
      if (v === undefined) return node.getAttribute(k);
      if (v === null) node.removeAttribute(k); else node.setAttribute(k, String(v));
      return w;
    },
    addClass(c) { node.classList.add(c); return w; },
    fill(v) { node.setAttribute('fill', typeof v === 'object' ? v.color : v); return w; },
    stroke(v) { node.setAttribute('stroke', v.color); node.setAttribute('stroke-width', v.width); return w; },
    move() { return w; }, center() { return w; },
    children() { const a = [...node.children].map(wrap); a.toArray = () => a; return a; },
    clear() { node.replaceChildren(); return w; },
    remove() { node.remove(); return w; },
    findOne(sel) { const n = node.querySelector(sel); return n ? wrap(n) : null; },
    before(o) { node.before(o.node); return w; },
    after(o) { node.after(o.node); return w; },
  };
  return w;
}
function mountEditor() {
  document.body.innerHTML = '<div id="editorSVGContainer"></div><div id="editorTabHeight"></div><div id="editorTabArtwork"></div><aside id="editorHeightPanel"><div id="heightPanelBody"></div></aside>';
  window.SVG = () => ({ addTo(sel) { const s = document.createElementNS(NS, 'svg'); document.querySelector(sel).appendChild(s); const d = wrap(s); d.size = () => d; return d; } });
  const c = createEditorCanvas('editorSVGContainer');
  return {
    _draw: c.draw, _bgLayer: c.bgLayer, _gridLayer: c.gridLayer, _sketchLayer: c.sketchLayer,
    _outlinePreviewLayer: c.outlinePreviewLayer, _handleLayer: c.handleLayer, _highlightLayer: c.highlightLayer,
    _mW: 4, _mH: 6, _layers: [], _currentMode: 'select', _undoStack: [], _notifyChange() {}, pushState() {},
  };
}
const saved = {};
beforeEach(() => { Object.assign(saved, { hl: P.heightLayers, w: P.widthIn, h: P.heightIn }); });
afterEach(() => {
  setFrameProfileProvider(null); P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h;
  delete window.svgEditor; delete window.SVG; setEditorTab('artwork');
});
const lines = (editor) => [...editor._guideLayer.node.querySelectorAll('.' + FRAME_OUTLINE_CLASSES.line)];
const order = (editor) => [...editor._draw.node.children].map((n) => n.id);

describe('the frame outline guide', () => {
  it('Pixel tab with a patch present: the outline is in the guide layer, ABOVE the patches group and the sketch layer, and not hit-testable', async () => {
    P.widthIn = 4; P.heightIn = 6; P.heightLayers = DEFAULT.heightLayers;
    const editor = mountEditor();
    window.svgEditor = editor;
    _resetHeightPanelForTests(); initHeightPanel({});
    const record = normalizeFrameRecord({ templateId: 'template_1' });
    setFrameProfileProvider(() => ({ defs: FRAME_DEFS, record }));
    await newHeightPatch();
    setEditorTab('height');
    syncHeightOverlay();
    drawFrameProfile(editor);

    const ids = order(editor);
    expect(ids).toContain('heightPatches');
    expect(ids.indexOf(GUIDE_LAYER_ID)).toBeGreaterThan(ids.indexOf('heightPatches'));
    expect(ids.indexOf(GUIDE_LAYER_ID)).toBeGreaterThan(ids.indexOf('sketch-layer'));
    expect(editor._guideLayer.node.getAttribute('pointer-events')).toBe('none');
    const outline = frameCutProfile(FRAME_DEFS, record, { widthIn: 4, heightIn: 6 });
    expect(lines(editor).map((n) => n.getAttribute('d'))).toContain(outline.pathD);
    // a halo under every line
    expect(editor._guideLayer.node.querySelectorAll('.' + FRAME_OUTLINE_CLASSES.halo).length).toBe(lines(editor).length);
  });

  it('no frame: nothing drawn; a template change redraws it to the new shape (no duplicates)', () => {
    const editor = mountEditor();
    let record = normalizeFrameRecord({ templateId: null });
    setFrameProfileProvider(() => ({ defs: FRAME_DEFS, record }));
    drawFrameProfile(editor);
    expect(editor._guideLayer ? lines(editor) : []).toEqual([]);
    record = normalizeFrameRecord({ templateId: 'template_1' });
    drawFrameProfile(editor);
    const a = lines(editor).map((n) => n.getAttribute('d'));
    drawFrameProfile(editor);
    expect(lines(editor).map((n) => n.getAttribute('d'))).toEqual(a);
    record = normalizeFrameRecord({ templateId: 'template_10' });
    drawFrameProfile(editor);
    expect(lines(editor).map((n) => n.getAttribute('d'))).not.toEqual(a);
  });

  it('an inset window adds its opening to the outline; a board-size change follows', () => {
    const editor = mountEditor();
    const record = normalizeFrameRecord({ templateId: 'template_1', insetWindow: { enabled: true, cx: 0, cy: 0, w: 3, h: 3 } });
    setFrameProfileProvider(() => ({ defs: FRAME_DEFS, record }));
    drawFrameProfile(editor);
    const n = lines(editor).length;
    const plain = normalizeFrameRecord({ templateId: 'template_1' });
    setFrameProfileProvider(() => ({ defs: FRAME_DEFS, record: plain }));
    drawFrameProfile(editor);
    expect(n).toBe(lines(editor).length + 1);
    const d0 = lines(editor)[0].getAttribute('d');
    editor._mW = 5; editor._mH = 7;
    drawFrameProfile(editor);
    expect(lines(editor)[0].getAttribute('d')).not.toBe(d0);
    refreshGuides(editor);
    expect(editor._guideLayer.node.querySelectorAll('.' + FRAME_OUTLINE_CLASSES.line).length).toBe(lines(editor).length);
  });
});
