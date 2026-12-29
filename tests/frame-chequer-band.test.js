/**
 * frame-bands-abc (owner 2026-12-28, the frame mock sheet's "B Chequer band"): FRAME_PRESETS.chequer_band -- a stretcher
 * course either side of two rows of square tiles, raised / flush alternating (BAND_MOTIFS.checker) -- is a picker tile of
 * its own, and on a new 9 x 12 portrait board it lays through the app's path with:
 *   - every corner FILLED: no point of the band stack's corner square is further than one joint from a frame piece (where
 *     joints meet, a point is up to 0.85 of a joint from the pieces round it, MEASURED; a missing half tile leaves 0.08 in+;
 *     the mock's area-band prototypes left a hole at a corner);
 *   - a clean MITRE: no thin cut piece -- every piece at least a fifth of a tile thick (2 x area / perimeter; a half-tile
 *     triangle on the mitre is 0.29 of its legs) and at least a quarter of a tile's area;
 *   - the raised / flush checker, on the 1.25x neighbour ratio rule a new board lays with.
 * And on the templates (arcs, chamfers, notches) it lays with no piece thinner than that either.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { FRAME_PRESETS, FRAME_PICKER, framePickOf, framePickPreset, BRICK_SETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { signedArea, pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';

vi.setConfig({ testTimeout: 4 * HEAVY_TEST_MS });

const W = 9, H = 12, SET = BRICK_SETS[0];
const editor = (w, h) => ({ _mW: w, _mH: h, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });
const rectPrims = (w, h) => buildRibbonPrimitives([{ type: 'line', p0: { x: 0, y: 0 }, p1: { x: w, y: 0 } }, { type: 'line', p0: { x: w, y: 0 }, p1: { x: w, y: h } },
  { type: 'line', p0: { x: w, y: h }, p1: { x: 0, y: h } }, { type: 'line', p0: { x: 0, y: h }, p1: { x: 0, y: 0 } }]);
const templatePrims = (templateId) => buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);

/** A NEW board (core/state.js DEFAULT) on Set 1 with the Chequer band at brick size L, laid as the app lays it. */
function lay(L, prims = rectPrims(W, H), templateId = null) {
  const s = { ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPreset: 'chequer_band', seed: 1,
    brickLengthIn: L, sizeByElement: { wall: L, frame: L, brush: L } };
  const input = brickLayInput(editor(W, H), s, { primitives: prims, bands: frameBandsOf(s), templateId });
  return { r: generateBricks(input), input, settings: s };
}
const perimeter = (p) => p.reduce((a, q, i) => a + Math.hypot(p[(i + 1) % p.length].x - q.x, p[(i + 1) % p.length].y - q.y), 0);
const thickness = (p) => (2 * Math.abs(signedArea(p))) / perimeter(p);
function distToPolygon(x, y, poly) {
  if (pointInPolygon(x, y, poly)) return 0;
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey || 1e-18;
    const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / l2));
    d = Math.min(d, Math.hypot(a.x + t * ex - x, a.y + t * ey - y));
  }
  return d;
}

describe('the Chequer band is a picker tile of its own', () => {
  it('chequer_band is declared and its tile picks it', () => {
    expect(FRAME_PRESETS.chequer_band.map((b) => [b.rows, b.pattern, b.motif || null])).toEqual([[1, 'stretcher', null], [2, 'header', 'checker'], [1, 'stretcher', null]]);
    expect(FRAME_PRESETS.chequer_band.bestSize).toBe(1);
    const { entry, legacy } = framePickOf('chequer_band');
    expect(legacy).toBe(false);
    expect([entry.id, entry.label, entry.axes.length]).toEqual(['chequer', 'Chequer', 0]);
    expect(framePickPreset('chequer')).toBe('chequer_band');
    expect(FRAME_PICKER.filter((e) => e.options.some((o) => o.preset === 'chequer_band'))).toHaveLength(1);
  });
});

describe('Chequer band on a new 9x12 portrait board', () => {
  it.each([0.75, 1, 1.25])('at %s in: every corner filled, a clean mitre, the raised checker on the ratio rule', (L) => {
    const { r, input, settings } = lay(L);
    const pieces = r.frameBricks;
    const Hs = SET.brickHeightIn * input.scale, J = input.set.grout.widthIn, tile = Hs - J;
    // the checker: raised and flush tiles, the two plain courses untagged
    expect(pieces.filter((b) => b.relief === 'raised').length).toBeGreaterThan(50);
    expect(pieces.filter((b) => b.relief === 'flush').length).toBeGreaterThan(50);
    expect(settings.reliefRule).toBe('ratio');
    // corners filled: the stack's corner square (4 courses deep, less a joint at the wall) sampled on a 0.01 in grid
    const D = 4 * Hs - J;
    for (const [cx, cy, sx, sy] of [[0, 0, 1, 1], [W, 0, -1, 1], [W, H, -1, -1], [0, H, 1, -1]]) {
      const near = pieces.filter((b) => b.polygon.some((q) => Math.abs(q.x - cx) < D + 0.5 && Math.abs(q.y - cy) < D + 0.5));
      let worst = 0;
      for (let i = 0; i <= 100; i++) for (let j = 0; j <= 100; j++) {
        const x = cx + sx * (i / 100) * D, y = cy + sy * (j / 100) * D;
        worst = Math.max(worst, Math.min(...near.map((b) => distToPolygon(x, y, b.polygon))));
      }
      expect(worst, `corner ${cx},${cy}: the furthest point from a piece`).toBeLessThanOrEqual(J);
    }
    // a clean mitre: no thin cut piece anywhere in the frame
    for (const b of pieces) {
      expect(thickness(b.polygon), `${b.id} thickness`).toBeGreaterThanOrEqual(0.2 * tile);
      expect(Math.abs(signedArea(b.polygon)), `${b.id} area`).toBeGreaterThanOrEqual(0.25 * tile * tile);
    }
  });

  it.each(['template_2', 'template_5', 'template_7', 'template_8', 'template_18'])('%s 9x12 at 1 in: lays, no thin piece', (templateId) => {
    const { r, input } = lay(1, templatePrims(templateId), templateId);
    const Hs = SET.brickHeightIn * input.scale, J = input.set.grout.widthIn, tile = Hs - J;
    expect(r.frameBricks.length).toBeGreaterThan(100);
    expect(r.frameBricks.some((b) => b.relief === 'raised')).toBe(true);
    const thin = r.frameBricks.filter((b) => thickness(b.polygon) < 0.2 * tile).map((b) => `${b.id} ${thickness(b.polygon).toFixed(3)}`);
    expect(thin).toEqual([]);
  });
});
