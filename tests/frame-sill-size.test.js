/**
 * sill-size (Fred 2026-12-31, "the sill simply needs a slider for size, I can control that"): the portal's Sill size
 * (brickSettings.frameSillSizeIn, inches; the Frame form's row under Sills). On a band preset it is how far each sill reaches
 * up the side and across the band stack (never past the stack's own depth); on the arch it is the sill stone's height. Default
 * 1.1 in = the quoin unit the band sill laid before. Read through the app's own path (pascalLike settings -> frameBandsOf ->
 * brickLayInput -> generateBricks), synthetic boards. FAILS on 29c91969 (the branch before the row): the size changes nothing,
 * DEFAULT has no field, Scale to fit leaves it.
 */
import { describe, it, expect } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { layBoard, pascalLike } from './brick-legacy-board-helpers.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import * as BS from '../bspline-frame-builder/b-spline-gen/html/core/board-scale.js';
import { brickLayInput, frameSillRangeFor, frameBandsOf, elementSize, elementGroutWidth, elementEdgeRadius, elementSettings, resolvedSetFor, scaleFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { openStackDepth } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/contour-bands.js';

const settingsOf = (preset, size, over = {}) => pascalLike({ frameBandPreset: preset, frameBandPatterns: [], sizeByElement: { wall: null, frame: size, brush: null },
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, seed: 7, frameBottomEdge: false, frameSills: true, ...over });
const box = (P) => { const xs = P.map((p) => p.x), ys = P.map((p) => p.y); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };
/** the laid sills' boxes (w across a vertical side, h up it): a band preset's frame-block sills, or the arch's sill stones */
const sillsOf = (r) => [...r.frameBricks, ...(r.archBricks || [])].filter((b) => b.part === 'sillBlock' || /^sill-/.test(String(b.frameBlock || ''))).map((b) => box(b.polygon));
const stackOf = (s) => { const fs = elementSettings(s, 'frame'); return openStackDepth(frameBandsOf(s), { set: resolvedSetFor(fs), scale: scaleFor(fs) }).depthIn; };

describe('the Sill size changes the laid sill', { timeout: HEAVY_TEST_MS }, () => {
  // template_5's straight sides: a sill's box is its reach up the side (h) and across the stack (w)
  const board = { templateId: 'template_5', W: 9, H: 12 };

  it('a band preset: a bigger size reaches further up the side and across the stack, up to the whole stack', () => {
    const small = sillsOf(layBoard(settingsOf('three_band', 0.75, { frameSillSizeIn: 0.8 }), board));
    const big = sillsOf(layBoard(settingsOf('three_band', 0.75, { frameSillSizeIn: 1.3 }), board));
    expect(small).toHaveLength(2);
    expect(big).toHaveLength(2);
    for (let i = 0; i < 2; i++) {
      expect(big[i].h - small[i].h, `sill ${i} up the side`).toBeGreaterThan(0.3);
      expect(big[i].w - small[i].w, `sill ${i} across`).toBeGreaterThan(0.3);
    }
    // past the stack: the sill spans the whole stack the frame lays (this board's fit rule narrows it: bandsReduced), no more
    const s = settingsOf('three_band', 0.75, { frameSillSizeIn: 5 }), r = layBoard(s, board);
    const stack = (r.bandsReduced && r.bandsReduced.depthIn) || stackOf(s);
    expect(stack).toBeGreaterThan(1.3);
    for (const sl of sillsOf(r)) expect(sl.w).toBeCloseTo(stack, 2);
  });

  it('the arch: the size is its sill stone\'s height', () => {
    const tall = (size) => sillsOf(layBoard(settingsOf('arch_keystone', 0.48214, { frameSillSizeIn: size }), { templateId: 'template_2', W: 6, H: 9 })).map((b) => b.h);
    const a = tall(0.8), b = tall(1.6);
    expect(a).toHaveLength(2);
    expect(b).toHaveLength(2);
    for (let i = 0; i < 2; i++) {
      expect(a[i]).toBeCloseTo(0.8, 1);
      expect(b[i]).toBeCloseTo(1.6, 1);
    }
  });
});

describe('the Sill size field', () => {
  it('a new board: 1.1 in (the sill laid before), with its label', () => {
    expect(DEFAULT.brickSettings.frameSillSizeIn).toBe(1.1);
    expect(UI_LABELS.frameSillSize).toBe('Sill size (in)');
  });
  it('the lay sends it only with the bottom edge off and Sills on', () => {
    const geom = (s) => ({ primitives: [{ type: 'line', a: { x: 0, y: 0 }, b: { x: 6, y: 0 } }, { type: 'line', a: { x: 6, y: 0 }, b: { x: 6, y: 9 } }, { type: 'line', a: { x: 6, y: 9 }, b: { x: 0, y: 9 } }, { type: 'line', a: { x: 0, y: 9 }, b: { x: 0, y: 0 } }], bands: frameBandsOf(s) });
    const ed = { W: 6, H: 9 }, input = (over) => { const s = settingsOf('three_band', 0.75, over); return brickLayInput(ed, s, geom(s)).frame; };
    expect(input({ frameSillSizeIn: 1.4 }).sillSizeIn).toBe(1.4);
    expect('sillSizeIn' in input({ frameSillSizeIn: 1.4, frameSills: false })).toBe(false);
    expect('sillSizeIn' in input({ frameSillSizeIn: 1.4, frameBottomEdge: true })).toBe(false);
  });
  it('the row\'s range: one brick of the frame .. the band stack, on the step\'s grid so the slider reaches both ends', () => {
    for (const [preset, size] of [['three_band', 0.75], ['three_band', 1.25], ['double_soldier', 0.48214], ['arch_keystone', 0.48214]]) {
      const s = settingsOf(preset, size), r = frameSillRangeFor(s), stack = stackOf(s), k = (v) => Math.abs(v / r.step - Math.round(v / r.step)) < 1e-6;
      expect(k(r.min) && k(r.max), `${preset} ${size}: ${r.min}..${r.max} on the grid`).toBe(true);
      expect(r.min).toBeLessThanOrEqual(1.1);
      expect(r.max).toBeGreaterThanOrEqual(Math.max(stack, 1.1));
      expect(r.max - Math.max(stack, preset === 'arch_keystone' ? 2.2 : 1.1)).toBeLessThan(r.step);
    }
    expect(frameSillRangeFor(settingsOf('three_band', 0.75), 1.58).max).toBe(1.6); // the laid (reduced) stack
  });
  it('Scale to fit scales it with the board', () => {
    const ctx = BS.boardScaleContext(0.5, { w: 7, h: 9 }, { w: 3.5, h: 4.5 });
    const out = BS.scaleBrickSettings({ ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), frameSillSizeIn: 1.2 }, ctx, { elementSize, elementGroutWidth, elementEdgeRadius });
    expect(out.frameSillSizeIn).toBeCloseTo(0.6, 9);
    expect(BS.BRICK_SCALE_FIELDS.frameSillSizeIn).toBe('plane');
  });
});
