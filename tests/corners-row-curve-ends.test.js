/**
 * corners-row-curve-ends (Fred 2026-12-31, "why is corner brick check box gone?" / "its like corner brick only show on arch"):
 * the Corners row (main/brick-panel.js syncFrameQuoinRow) shows only while editor-brick-tool.js frameTakesQuoinFor says the
 * frame takes a stone. It counted the square corners alone (contour-bands.js cornerCutsOnly) -- a portal (Bottom edge off)
 * drops its bottom corners, and a frame whose only other stones are at curve ends (where "Stones at curve ends" lays) hid the
 * whole row. It now counts the curve ends the bands run through too (the same plan's `curveEnds`). Measured through the app's
 * own path on synthetic boards (template_5 / template_19, Twin soldier, Fred's brick size 0.48214 in), never the owner's file.
 * FAILS on origin/main 904fae36: frameTakesQuoinFor is false on those portals.
 */
import { describe, it, expect } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { layBoard, boardPrimitives, pascalLike } from './brick-legacy-board-helpers.js';
import { frameBandsOf, frameTakesQuoinFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { contourJoints } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/stone-slabs.js';

const editorOf = (W, H) => ({ _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });
const settingsOf = (preset, over = {}) => pascalLike({ frameBandPreset: preset, frameBandPatterns: [], sizeByElement: { wall: null, frame: 0.48214, brush: null },
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, seed: 7, frameQuoin: null, ...over });
const PORTAL = { frameBottomEdge: false, frameSills: true };
const takes = (templateId, W, H, preset, over = {}) => {
  const s = settingsOf(preset, over);
  return frameTakesQuoinFor(editorOf(W, H), s, { primitives: boardPrimitives(templateId, W, H), bands: frameBandsOf(s), templateId });
};
const curveEnds = (templateId, W, H) => contourJoints(boardPrimitives(templateId, W, H)).filter((j) => j.kind === 'curveEnd').length;

describe('the Corners row on a portal whose only stones are at curve ends', { timeout: HEAVY_TEST_MS }, () => {
  // [template, W, H]: portals (Twin soldier, 0.48214 in) that lay no square corner but have curve ends the bands run through
  const PORTALS = [['template_5', 6, 9], ['template_5', 9, 12], ['template_19', 4, 6]];
  it.each(PORTALS)('%s %sx%s: the row shows (closed it showed already)', (templateId, W, H) => {
    expect(curveEnds(templateId, W, H)).toBeGreaterThan(0);
    expect(takes(templateId, W, H, 'double_soldier')).toBe(true);
    expect(takes(templateId, W, H, 'double_soldier', PORTAL)).toBe(true);
  });
  it('the rows it shows act there: Long & short with Stones at curve ends lays curve-end stones on that portal', () => {
    const r = layBoard(settingsOf('double_soldier', { ...PORTAL, frameQuoin: { type: 'long_short', curveEnds: 'on' } }), { templateId: 'template_5', W: 6, H: 9 });
    expect(r.frameBricks.filter((b) => b.curveEnd).length).toBeGreaterThan(0);
  });
  it('a frame with neither a corner stone nor a curve end still hides it (round templates, closed and portal); no band, none', () => {
    for (const id of ['template_14', 'template_17', 'template_21', 'template_22', 'template_23']) {
      expect(curveEnds(id, 9, 12), id).toBe(0);
      expect(takes(id, 9, 12, 'plain_soldier_1'), id).toBe(false);
      expect(takes(id, 9, 12, 'plain_soldier_1', PORTAL), id).toBe(false);
    }
    expect(takes('template_5', 6, 9, 'none', PORTAL)).toBe(false);
  });
  it('the Arch preset hides it with the bottom edge on or off: it lays no band and its springers are no Corners slot', () => {
    expect(takes('template_2', 9, 12, 'arch_keystone')).toBe(false);
    expect(takes('template_2', 9, 12, 'arch_keystone', PORTAL)).toBe(false);
    expect(takes('template_2', 9, 12, 'arch_head', PORTAL)).toBe(true); // its springers take the pick
  });
});
