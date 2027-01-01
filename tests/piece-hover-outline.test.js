/**
 * The hover highlight of a FILLED piece (a brick, a curve-end stone, a corner stone, an arch voussoir, a sill, a fan slice) is an
 * OUTLINE of its true polygon (Fred 2026-12-31, "is just a solid shape"). Measured on the live app (template_10 4.5 x 6.5,
 * Arch bead all around, Rosette corners, curve ends on): the hover clone had fill none but stroke-width 0.58 in -- the editor's
 * 0.5 in default pen + the 5 px pad -- on a stone 0.66 in wide: a solid blue blob that hid the stone and stuck out past the frame.
 * Real shapes: the polygon points of a laid curve-end stone (arcs included) and a corner stone, as the engine writes them.
 */
import { describe, it, expect } from 'vitest';
import { setHover } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-ui.js';

const mkEl = (type, initial) => {
  const store = { ...initial };
  const el = {
    type, node: { isConnected: true },
    attr(k, ...r) { if (k && typeof k === 'object') { Object.assign(store, k); return el; } if (!r.length) return store[k]; store[k] = r[0]; return el; },
    stroke(v) { if (v && typeof v === 'object') { store.stroke = v.color; store['stroke-width'] = v.width; store.strokeOpacity = v.opacity; } return el; },
    fill(v) { store.fill = v; return el; },
    clone() { return mkEl(type, { ...store }); },
    addClass() { return el; }, removeClass() { return el; }, back() { return el; }, remove() { el.node.isConnected = false; },
    _store: store,
  };
  return el;
};
const PX = 0.01; // inches per screen px at this zoom
const mkEditor = () => {
  const layer = { add: (e) => e };
  return { _draw: {}, _highlightLayer: layer, _strokeWidth: 0.5, _selectedElements: [], _getDynamicTolerance: (px) => px * PX };
};
// a curve-end stone: an arc-sided polygon; a corner stone: the quad the engine wrote (both measured from the live board)
const CURVE_END = '1.8656,0.2888 1.9723,0.2679 2.25,0.25 2.5277,0.2679 2.6344,0.2888 2.55,0.55 1.95,0.55';
const CORNER = '4.25,6.25 4.25,5.59 3.59,5.59 3.59,6.25';
const SIDE_ARC_STONE = '0.789,2.9868 0.9078,2.9068 0.9352,2.9542 0.9584,3.0';

describe('hover on a filled, stroke-less piece draws its outline (editor/editor-ui.js setHover)', () => {
  for (const [name, pts] of [['curve-end stone', CURVE_END], ['corner stone', CORNER], ['arch voussoir / fan slice', SIDE_ARC_STONE]]) {
    it(`${name}: a 2 px line on the piece's own points, no opaque fill`, () => {
      const ed = mkEditor();
      const piece = mkEl('polygon', { points: pts, fill: 'url(#brick-height-grey-1)', stroke: 'none' });
      setHover(ed, piece);
      const h = ed._hoverHighlight._store;
      expect(h.points).toBe(pts); // the true polygon, not a re-derived quad
      expect(h['stroke-width']).toBeCloseTo(2 * PX, 6); // 0.02 in here, not 0.5 + the pad
      expect(h['stroke-width']).toBeLessThan(0.1);
      expect(h.fill === 'none' || h.fill.opacity <= 0.2).toBe(true); // at most a very light tint
    });
  }
  it('a stroked line keeps its stroke-width + the pad (a Lattice rail is unchanged)', () => {
    const ed = mkEditor();
    setHover(ed, mkEl('line', { x1: 0, y1: 0, x2: 1, y2: 1, stroke: '#000', 'stroke-width': 0.05 }));
    expect(ed._hoverHighlight._store['stroke-width']).toBeCloseTo(0.05 + 5 * PX * 2, 6);
  });
});
