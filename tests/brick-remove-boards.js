/**
 * The Remove tool's test boards (Fred 2026-12-28): a fake SVG.js editor over a real DOM node (tests/grout-paint.test.js's), the
 * real engine, and the saved boards tests/brick-remove-saved-boards-pin.test.js pins. editor-commit.js is mocked by the caller.
 */
import { runBricks, frameBandsOf, forceRegenerateOwnedBrickElements } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

/** An SVG.js-shaped sketch layer over a real DOM node (tests/grout-paint.test.js's), the real engine. */
export function fakeEditor() {
  const node = document.createElement('div');
  document.body.appendChild(node);
  const wrap = (el) => {
    const api = {
      node: el, type: el.tagName.toLowerCase(),
      fill: (v) => { if (typeof v === 'string') el.setAttribute('fill', v); return api; },
      stroke: () => api,
      attr: (k, v) => { if (v === undefined) return el.getAttribute(k); el.setAttribute(k, String(v)); return api; },
      addClass: (c) => { el.classList.add(c); return api; },
      removeClass: (c) => { el.classList.remove(c); return api; },
      remove: () => { el.remove(); return api; },
    };
    return api;
  };
  const make = (tag) => () => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); node.appendChild(el); return wrap(el); };
  return {
    _draw: {}, _mW: 7, _mH: 9, _activeLayer: '0',
    _layers: [{ id: '0', name: 'Layer 1', visible: true }, { id: 'S', name: 'Strokes', visible: true, brickKind: 'brush' }],
    _sketchLayer: {
      node,
      polygon: (pts) => { const w = make('polygon')(); w.node.setAttribute('points', pts); return w; },
      path: (d) => { const w = make('path')(); w.node.setAttribute('d', d); return w; },
      group: make('g'),
      children: () => { const arr = [...node.children].map(wrap); return { toArray: () => arr, forEach: (f) => arr.forEach(f), map: (f) => arr.map(f) }; },
    },
  };
}
export const RECT = [[0, 0, 7, 0], [7, 0, 7, 9], [7, 9, 0, 9], [0, 9, 0, 0]].map(([a, b, c, d]) => ({ type: 'line', p0: { x: a, y: b }, p1: { x: c, y: d } }));
/** A stroke's spine segment as the Brush draws it (its settings frozen on it). */
export function addSpine(ed, id, x1, y1, x2, y2, settings) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  Object.entries({ x1, y1, x2, y2, 'data-brick': 'brush-spine', 'data-brick-element': id, 'data-layer': 'S', 'data-brick-settings': JSON.stringify(settings) })
    .forEach(([k, v]) => el.setAttribute(k, String(v)));
  ed._sketchLayer.node.appendChild(el);
}
/** The drawn SVG with every random element id (be<time><rand>) replaced by its order of appearance. */
export function canonSvg(ed) {
  const ids = new Map();
  return ed._sketchLayer.node.innerHTML.replace(/be[0-9a-z]{8,}/g, (m) => { if (!ids.has(m)) ids.set(m, `E${ids.size}`); return ids.get(m); });
}
export const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };

/** The boards: a Wall + soldier Frame, an arch board, a running-bond wall without a frame, and two strokes (one plain, one
 *  raised) crossing a wall -- each laid on a fresh editor, no removal key in the settings (a board saved before the tool). */
export const PIN_BOARDS = Object.freeze({
  wallFrame: { settings: { seed: 3, frameBandPreset: 'single_soldier' }, frame: true },
  arch: { settings: { seed: 5, frameBandPreset: 'arch_keystone', brickLengthIn: 1 }, frame: true },
  wallOnly: { settings: { seed: 11, pattern: 'flemish', frameBandPreset: 'none' }, frame: false },
  strokes: { settings: { seed: 7, frameBandPreset: 'none' }, frame: false, strokes: true },
});
export function layBoard(id, extra = {}) {
  const b = PIN_BOARDS[id];
  const base = { ...P.brickSettings };
  delete base.removals; // a board saved before the Remove tool
  const settings = { ...base, ...b.settings, ...extra };
  const ed = fakeEditor();
  if (b.strokes) {
    const st = { ...settings, setId: 1, seed: 2 };
    addSpine(ed, 'st1', 1, 2, 6, 2, st);
    addSpine(ed, 'st2', 3, 0.5, 3, 6, { ...st, levelIn: 0.0625, strokeMode: 'bricks' });
    forceRegenerateOwnedBrickElements(ed);
  }
  runBricks(ed, settings, b.frame ? { primitives: RECT, bands: frameBandsOf(settings) } : null, { kinds: b.frame ? ['wall', 'frame'] : ['wall'] });
  if (b.strokes) forceRegenerateOwnedBrickElements(ed);
  return { ed, settings };
}

