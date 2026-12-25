/**
 * Shared fixture for the Lattice regions tests (tests/lattice-regions-saved.test.js, tests/lattice-regions.test.js): a mock
 * editor whose sketch layer really holds the generated pieces (generatePattern / regenerateSilhouette run, not stubs), the
 * real palette markup, a digest of the board's lattice pieces, and the saved lattices a board carries (Board / Shape / Frame).
 * The pins were measured with this same code on origin/main 2f813d98 (each lattice regenerated with its OWN tool there:
 * the box # panel's Generate for a Board lattice, the Shape Lattice panel's for Shape / Frame).
 */
import { readFileSync } from 'node:fs';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { setFrameProfileProvider } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { FRAME_DEFS, normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { PATTERN_DEFAULTS, generatePattern } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-lattice-pattern.js';
import { regenerateSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/properties-shape-lattice.js';

export function makeMockEditor() {
  let elements = [];
  function makeElement(type, initial) {
    const store = { ...initial };
    const elObj = {
      type,
      node: { getAttribute: (k) => (store[k] !== undefined ? store[k] : null), hasAttribute: (k) => store[k] !== undefined },
      attr(k, ...rest) {
        if (typeof k === 'object' && k) { for (const [kk, vv] of Object.entries(k)) { if (vv === null || vv === undefined) delete store[kk]; else store[kk] = vv; } return elObj; }
        if (rest.length === 0) return store[k];
        const v = rest[0];
        if (v === null || v === undefined) delete store[k]; else store[k] = v;
        return elObj;
      },
      stroke(v) { if (typeof v === 'object' && v !== null) { if ('color' in v) store.stroke = v.color; if ('width' in v) store['stroke-width'] = v.width; } return elObj; },
      fill(v) { if (v !== undefined) store.fill = v; return elObj; },
      center(x, y) { store.cx = x; store.cy = y; return elObj; },
      addClass() { return elObj; }, removeClass() { return elObj; }, hasClass() { return false; },
      remove() { elements = elements.filter((e) => e !== elObj); },
      clone() { return makeElement(type, { ...store }); },
      _store: store,
    };
    return elObj;
  }
  const sketchLayer = {
    line(x1, y1, x2, y2) { const e = makeElement('line', { x1, y1, x2, y2 }); elements.push(e); return e; },
    circle(d) { const e = makeElement('circle', { r: d / 2 }); elements.push(e); return e; },
    path(d) { const e = makeElement('path', { d }); elements.push(e); return e; },
    add(e) { elements.push(e); return e; },
    children() { const arr = elements.slice(); arr.toArray = () => arr; return arr; },
    node: {},
  };
  let handleElements = [];
  const handleLayer = {
    circle(d) { const e = makeElement('circle', { r: d / 2 }); handleElements.push(e); return e; },
    rect(w, h) { const e = makeElement('rect', { width: w, height: h }); e.move = () => e; handleElements.push(e); return e; },
    clear() { handleElements = []; },
    children() { const arr = handleElements.slice(); arr.toArray = () => arr; return arr; },
  };
  return {
    _mW: 7, _mH: 9, _sketchLayer: sketchLayer, _handleLayer: handleLayer,
    _layers: [{ id: '0', name: 'Lattice 1', visible: true }], _activeLayer: '0',
    _color: '#000', _strokeWidth: 0.02, _selectedElements: [], _pointerType: 'mouse',
    pushState() {}, _notifyChange() {},
  };
}
/** The board's lattice pieces and outline, ids left out (a Generate stamps a time-based pattern id). */
export function digest(editor) {
  const r = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? v ?? null : Math.round(Number(v) * 1e6) / 1e6);
  const rows = editor._sketchLayer.children().map((e) => {
    const s = e._store;
    return JSON.stringify([e.type, s['data-lattice'] || null, s['data-contour-seg'] ?? null, s['data-layer'] || null,
      r(s.x1), r(s.y1), r(s.x2), r(s.y2), r(s.cx), r(s.cy), r(s.r), s.d || null, s.stroke || null, r(s['stroke-width']), s.fill || null]);
  }).sort();
  let h = 0x811c9dc5;
  const str = rows.join('\n');
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return { count: rows.length, hash: h.toString(16).padStart(8, '0') };
}
/** A deterministic Math.random (the seed reroll and any other draw), the same sequence on every run. */
export function seededRandom(seed = 12345) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
/** The saved lattices: a board (box) one, a Shape one, a Frame one -- as a board carries them (settings beyond defaults). */
export const SAVED = {
  box: () => ({ seed: 4242, spacing: 0.25, orientation: 'horizontal',
    rails: { mode: 'spacing', spacing: 0.75, anchor: 'center', spacingCount: null },
    ties: { mode: 'count', count: [6, 9], spanMode: 'cells', span: [1, 3], anchor: 'free', railSnapRows: 1, oneEnded: 1, minSpacing: 0.5, density: 0.4 },
    nodes: { ends: true, crossings: true, railEnds: false } }),
  shape: () => ({ seed: 777, spacing: 0.25, orientation: 'horizontal', extent: { mode: 'boundary' },
    shape: { source: 'generated', preset: 'hourglass', seed: 17, params: {}, segments: null },
    rails: { mode: 'spacing', spacing: 0.5, anchor: 'center', spacingCount: null } }),
  frame: () => ({ seed: 99, spacing: 0.25, orientation: 'vertical', extent: { mode: 'boundary' },
    shape: { source: 'generated', preset: 'hourglass', seed: 17, params: {}, segments: null },
    contour: { fromFrame: { on: true, distance: 0.25, distanceRef: 'outer', userSet: true } },
    rails: { mode: 'spacing', spacing: 0.5, anchor: 'start', spacingCount: null } }),
};

/** The real palette markup in the document (no stylesheets or scripts: nothing to fetch, nothing runs). */
export function loadPalette() {
  const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
  document.documentElement.innerHTML = HTML.replace(/<link[^>]*>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
}
export const tick = () => new Promise((r) => setTimeout(r, 0));
export async function settle(n = 20) { for (let i = 0; i < n; i++) await tick(); }

/** A board carrying saved lattice `kind` ('box' | 'shape' | 'frame'): the pattern as saved, its pieces as generated then. */
export async function savedLatticeBoard(kind) {
  loadPalette();
  setPaintScheduler((cb) => cb());
  setFrameProfileProvider(() => ({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: 'template_1' }) }));
  const editor = makeMockEditor();
  window.svgEditor = editor;
  const saved = SAVED[kind]();
  const p = { ...JSON.parse(JSON.stringify(PATTERN_DEFAULTS)), ...saved };
  for (const k of ['rails', 'ties', 'nodes']) if (saved[k]) p[k] = { ...JSON.parse(JSON.stringify(PATTERN_DEFAULTS[k] || {})), ...saved[k] };
  if (kind !== 'box') regenerateSilhouette(editor, p);
  await generatePattern(editor, p);
  const owner = editor._layers.find((l) => l.pattern) || editor._layers[0];
  return { editor, owner };
}
