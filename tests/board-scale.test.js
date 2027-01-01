/**
 * Board size "Scale to fit" (Fred 2026-12-27, core/board-scale.js): each feature type's record scaled by the tighter side's
 * ratio about the board centre -- read back through the app's OWN readers of each record (placeMesh, boardToPatchPixel,
 * frameParam, the brick resolvers, the SVG the editor opens), never by restating the scaler's arithmetic.
 */
import { describe, it, expect } from 'vitest';
import {
  fitScaleStep, boardScaleContext, scaleHeightLayer, scaleStlLayer, scaleBrickSettings, scaleFrameRecord, scaleEditorSvg,
  scalePathData, scaleBoardContent, resizeModeOf,
} from '../bspline-frame-builder/b-spline-gen/html/core/board-scale.js';
import { placeMesh } from '../bspline-frame-builder/b-spline-gen/html/core/stl/raster.js';
import { normaliseStlLayer } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import { boardToPatchPixel } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import { defaultFrameRecord, frameParam } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { brickSizeOf, groutWidthOf, elementEdgeRadius, boardJointOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { encodeLayersAttr, decodeLayersAttr } from '../bspline-frame-builder/b-spline-gen/html/editor/layers-attr.js';

const RESOLVE = { brickSizeOf, groutWidthOf, elementEdgeRadius }; // main/board-scale.js BRICK_RESOLVE
const B79 = { w: 7, h: 9 }, B46 = { w: 4, h: 6 };
const S = 4 / 7; // the tighter side of 7 x 9 -> 4 x 6
const ctx = boardScaleContext(S, B79, B46);

describe('the factor: the tighter side, against the reference board', () => {
  it('7 x 9 -> 4 x 6 in one change is the width ratio', () => {
    expect(fitScaleStep(null, B79, B46).s).toBeCloseTo(S, 12);
  });
  it('typing the width then the height lands on the SAME content as one change (never compounded)', () => {
    const a = fitScaleStep(null, B79, { w: 4, h: 9 });
    const b = fitScaleStep(a.ref, { w: 4, h: 9 }, B46);
    expect(a.s * b.s).toBeCloseTo(S, 12); // 4/7 then x1, not 4/7 x 6/9
    // and back to 7 x 9 restores 1:1
    const c = fitScaleStep(b.ref, B46, B79);
    expect(a.s * b.s * c.s).toBeCloseTo(1, 12);
  });
  it('a board without the choice reads Keep sizes; a new board starts on Scale to fit (Fred 2026-12-31)', () => {
    expect(resizeModeOf({})).toBe('keep');
    expect(DEFAULT.boardResizeMode).toBe('fit');
  });
});

describe('Mesh: size and place scale, its relief height does not', () => {
  const mesh = { positions: new Float32Array([0, 0, 0, 2, 0, 0, 2, 1, 0, 0, 1, 0, 1, 0.5, 0.8]) };
  const rec = normaliseStlLayer({ position: { x: 1.6, y: -2.2, z: 0.1 }, scale: 0.45, unitIn: 1.7, zScale: 1.3 });
  it('every placed vertex lands at s x its old XY; the height (hMax) and Z offset are kept', () => {
    const before = placeMesh(mesh, rec), after = placeMesh(mesh, scaleStlLayer(rec, ctx));
    for (let i = 0; i < before.xyz.length; i += 3) {
      expect(after.xyz[i]).toBeCloseTo(before.xyz[i] * S, 9);
      expect(after.xyz[i + 1]).toBeCloseTo(before.xyz[i + 1] * S, 9);
      expect(after.xyz[i + 2]).toBeCloseTo(before.xyz[i + 2], 9);
    }
    expect(after.hMax).toBeCloseTo(before.hMax, 9);
    expect(scaleStlLayer(rec, ctx).position.z).toBe(0.1);
  });
});

describe('Pixel: the patch scales and moves, its pixels stay', () => {
  const raster = { cols: 300, rows: 200, enc: 'f16z', data: '', h: 'x' };
  const rec = { id: 'p', position: { x: -1.2, y: -2.6 }, rotation: 15, sizeIn: { w: 3, h: 2 }, raster, zOffset: 0.2 };
  it('the board point s x P reads the same patch pixel P read; the raster and Z offset untouched', () => {
    const after = scaleHeightLayer(rec, ctx);
    for (const [X, Y] of [[-1.2, -2.6], [-2, -2], [0, -3.1], [-0.5, -1.9]]) {
      const a = boardToPatchPixel(rec, X, Y, { widthIn: 7, heightIn: 9 });
      const b = boardToPatchPixel(after, X * S, Y * S, { widthIn: 4, heightIn: 6 });
      expect(b.c).toBeCloseTo(a.c, 9); expect(b.r).toBeCloseTo(a.r, 9);
    }
    expect(after.raster).toBe(raster);
    expect(after.zOffset).toBe(0.2);
  });
  it('a legacy patch with no size (it covered the board) keeps covering the board it was on, scaled', () => {
    expect(scaleHeightLayer({ ...rec, sizeIn: null }, ctx).sizeIn).toEqual({ w: 7 * S, h: 9 * S });
  });
});

describe('Bricks: size, joint, shoulder and every board point scale; depths do not', () => {
  const bs = { ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)),
    heights: [{ id: 'h1', level: 0.05, pick: 'points', points: [{ x: 3.5, y: 4.5 }, { x: 1, y: 2 }] }],
    frameBlocks: [{ id: 'b1', x: 0.5, y: 8.5 }],
    accent: { preset: 'none', levelIn: 0.0625, clicks: [{ x: 6, y: 1 }] } };
  const out = scaleBrickSettings(bs, ctx, RESOLVE);
  it('the board lays at s x its one size / joint, each element at s x its shoulder (unset ones made explicit)', () => {
    expect(brickSizeOf(out)).toBeCloseTo(brickSizeOf(bs) * S, 9);
    expect(out.brickSizeIn).toBeCloseTo(brickSizeOf(bs) * S, 9);
    expect(groutWidthOf(out)).toBeCloseTo(groutWidthOf(bs) * S, 9);
    expect(boardJointOf(out)).toEqual(boardJointOf(bs)); // a depth
    for (const k of ['wall', 'frame', 'brush']) expect(elementEdgeRadius(out, k)).toBeCloseTo(elementEdgeRadius(bs, k) * S, 9);
  });
  it('a saved board\'s per-element size and joint (folded) are made the board\'s one at s x, the per-element maps dropped', () => {
    const saved = { ...bs, brickSizeIn: undefined, groutWidthIn: undefined, pattern: 'stretcher', frameBandPreset: 'three_band',
      sizeByElement: { wall: null, frame: 0.8, brush: 1.5 }, groutByElement: { wall: 0.02, frame: 0.06, brush: null } };
    delete saved.brickSizeIn; delete saved.groutWidthIn;
    const o = scaleBrickSettings(saved, ctx, RESOLVE);
    expect(o.brickSizeIn).toBeCloseTo(0.8 * S, 9); // the Wall had none: the frame's
    expect(o.groutWidthIn).toBeCloseTo(0.02 * S, 9); // the Wall's
    expect(o.sizeByElement).toBeUndefined();
    expect(o.groutByElement).toBeUndefined();
  });
  it('height records / frame blocks / accent clicks follow the board centre; their levels stay', () => {
    // the 7 x 9 board's centre (3.5, 4.5) is the 4 x 6 board's centre (2, 3)
    expect(out.heights[0].points[0]).toEqual({ x: 2, y: 3 });
    expect(out.heights[0].points[1].x).toBeCloseTo(2 + (1 - 3.5) * S, 9);
    expect(out.heights[0].level).toBe(0.05);
    expect(out.frameBlocks[0].y).toBeCloseTo(3 + 4 * S, 9);
    expect(out.accent.clicks[0].x).toBeCloseTo(2 + 2.5 * S, 9);
    expect(out.accent.levelIn).toBe(0.0625);
    expect(out.reliefIn).toBe(bs.reliefIn);
  });
});

describe('Frame: its fixed inches scale (thickness, lip, inset window); its seeds follow the board as before', () => {
  it('frame_thickness reads s x its default, the window scales about the centre, frameBottomZ (a depth) stays', () => {
    const rec = { ...defaultFrameRecord(), templateId: 'template_1', panelLip: 0.2, insetWindow: { enabled: true, cx: 1, cy: -0.5, w: 2, h: 3 }, seeds: { a: 0.3 } };
    const out = scaleFrameRecord(rec, ctx);
    expect(frameParam(FRAME_DEFS, out, 'frame_thickness')).toBeCloseTo(frameParam(FRAME_DEFS, rec, 'frame_thickness') * S, 9);
    expect(out.panelLip).toBeCloseTo(0.2 * S, 9);
    expect(out.insetWindow).toEqual({ enabled: true, cx: S, cy: -0.5 * S, w: 2 * S, h: 3 * S });
    expect(out.seeds).toEqual({ a: 0.3 });
    expect(out.frameBottomZ).toBe(rec.frameBottomZ);
  });
});

describe('Vector / Lattice / brick records in the drawing: the editor document at the new board', () => {
  const roster = [{ id: '3', name: 'Vector 1', depth: 0.25, tx: 0.5, ty: -1, edgeFilletRadius: 0.1,
    pattern: { spacing: 0.25, widths: { rails: 0.25 }, size: { width: null, height: null } } }];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7 9" preserveAspectRatio="none" data-editor-layers="${encodeLayersAttr(roster)}">`
    + '<path data-layer="3" d="M 3.5 4.5 L 5 4.5 l 1 1 H 2 V 8 A 1 1 0 0 1 4 8 Z" stroke-width="0.5" fill="#000"/>'
    + '<circle data-layer="3" cx="1" cy="1" r="0.5"/>'
    + '<text data-layer="3" x="1" y="2" font-size="0.6">Hi</text>'
    + `<g data-brick-record="wall-area" data-brick-area='${JSON.stringify([{ points: [{ x: 3.5, y: 4.5 }, { x: 7, y: 9 }], widthIn: 1 }])}' style="display:none"></g>`
    + '</svg>';
  const out = scaleEditorSvg(svg, ctx, RESOLVE);
  const doc = new DOMParser().parseFromString(out, 'image/svg+xml');
  const root = doc.documentElement;
  it('the root is the new board; the layer offsets / fillet / lattice widths scale, the depth does not', () => {
    expect(root.getAttribute('viewBox')).toBe('0 0 4 6');
    const l = decodeLayersAttr(out.match(/data-editor-layers="([^"]*)"/)[1])[0];
    expect(l.tx).toBeCloseTo(0.5 * S, 9); expect(l.ty).toBeCloseTo(-S, 9); expect(l.edgeFilletRadius).toBeCloseTo(0.1 * S, 9);
    expect(l.depth).toBe(0.25);
    expect(l.pattern.spacing).toBeCloseTo(0.25 * S, 9); expect(l.pattern.widths.rails).toBeCloseTo(0.25 * S, 9);
    expect(l.pattern.size).toEqual({ width: null, height: null }); // follows the board itself
  });
  it('a path: absolute points map about the centre, relative ones and arc radii scale, the stroke scales', () => {
    const p = doc.querySelector('path');
    const nums = p.getAttribute('d').match(/[-\d.]+(?:e-?\d+)?/g).map(Number);
    expect(nums.slice(0, 2)).toEqual([2, 3]); // M at the old centre -> the new centre
    expect(nums[2]).toBeCloseTo(2 + 1.5 * S, 5); // L 5 4.5
    expect(nums[4]).toBeCloseTo(S, 5); // l 1 1 (relative)
    expect(nums[6]).toBeCloseTo(2 - 1.5 * S, 5); // H 2
    expect(nums[7]).toBeCloseTo(3 + 3.5 * S, 5); // V 8
    expect(nums[8]).toBeCloseTo(S, 5); // the arc's rx
    expect(+p.getAttribute('stroke-width')).toBeCloseTo(0.5 * S, 5);
  });
  it('a circle bakes; text (no exact bake) takes the map as its transform; a painted area\'s strokes map', () => {
    const c = doc.querySelector('circle');
    expect(+c.getAttribute('cx')).toBeCloseTo(2 - 2.5 * S, 5); expect(+c.getAttribute('r')).toBeCloseTo(0.5 * S, 5);
    expect(doc.querySelector('text').getAttribute('transform')).toMatch(/^matrix\(/);
    const area = JSON.parse(doc.querySelector('[data-brick-area]').getAttribute('data-brick-area'));
    expect(area[0].points[0]).toEqual({ x: 2, y: 3 });
    expect(area[0].points[1]).toEqual({ x: 4, y: 3 + 4.5 * S });
    expect(area[0].widthIn).toBeCloseTo(S, 9);
  });
  it('the arc flags survive written glued ("011")', () => {
    expect(scalePathData('M0 0a1 1 0 011 1', { a: 2, b: 0, c: 0, d: 2, e: 10, f: 20 })).toBe('M 10 20 a 2 2 0 0 1 2 2');
  });
});

describe('the declared table', () => {
  it('scales only the keys a board holds; plane widths scale, everything else is not in the patch', () => {
    const out = scaleBoardContent({ bandWidthIn: 0.5, carveZ: 1.5, stlLayers: [] }, ctx);
    expect(out.bandWidthIn).toBeCloseTo(0.5 * S, 9);
    expect('carveZ' in out).toBe(false);
    expect(out.stlLayers).toEqual([]);
  });
});

describe('the Plot features (P.plotLayers, Draw on relief): position only, for now', () => {
  it("each Plot's centre follows the board centre; every pen line moves rigidly (size, turn and pen widths kept, 1 mm = 1 mm)", async () => {
    const { parsePlotSvg } = await import('../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js');
    const { newPlotFeature, withDrawing, plotOnBoard } = await import('../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js');
    const svg = '<svg width="200mm" height="200mm"><g data-pen-name="Blue" stroke="#00f" stroke-width="0.6" fill="none"><polyline points="20,30 80,30 80,90"/></g></svg>';
    const rec = { ...withDrawing(newPlotFeature([]), parsePlotSvg(svg), 'p.svg'), at: [1.2, -2.1], turn: 30 };
    const other = { ...rec, id: 'p2', at: [-0.5, 0.25], turn: 0 };
    const [out, out2] = scaleBoardContent({ plotLayers: [rec, other] }, ctx).plotLayers;
    const before = plotOnBoard(rec)[0], after = plotOnBoard(out)[0];
    expect(out.at[0]).toBeCloseTo(1.2 * S, 12);
    expect(out.at[1]).toBeCloseTo(-2.1 * S, 12);
    expect(out2.at[0]).toBeCloseTo(-0.5 * S, 12);
    expect(out.turn).toBe(30);
    expect(out.scale).toBe(1);
    expect(out.pens).toBe(rec.pens); // the pen layers untouched: 1 mm = 1 mm
    expect(after.widthMm).toBe(0.6);
    before.lines[0].forEach((p, k) => {
      expect(after.lines[0][k][0] - p[0]).toBeCloseTo(1.2 * (S - 1), 12);
      expect(after.lines[0][k][1] - p[1]).toBeCloseTo(-2.1 * (S - 1), 12);
    });
    expect(rec.at).toEqual([1.2, -2.1]); // a fresh value
    // an empty list stays empty (the patch also makes an absent rimWidthIn explicit -- board-scale.js BOARD_PLANE_ABSENT)
    expect(scaleBoardContent({ plotLayers: [] }, ctx).plotLayers).toEqual([]);
  });
});
