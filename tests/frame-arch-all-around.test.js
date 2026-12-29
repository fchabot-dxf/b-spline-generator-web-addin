/**
 * Fred 2026-12-29 (all-around brick frames; "Keep arches, add new", all seven; corner stones "Square, full band"): each arch
 * gets an all-around version -- arch bricks on the curve, a corner stone at every corner (top and bottom) with the Corners
 * pick's look, plain bricks at full width down the sides and along the bottom, and with Bottom edge Off the sides run to the
 * edge. One declared field (arch-surround.js SURROUND_MODES, ARCH_SPECS `<id>_all`, library.js ALL_AROUND_ARCHES).
 * Every board here is laid through the app's own path (runMigrations -> frameBandsOf -> brickLayInput -> generateBricks).
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { scaledSet, brickSetById } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { quoinLookOf, quoinParamsOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { brickRoleOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/colour-roles.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput, frameTakesQuoinFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const W = 9, H = 12, TPL = 'template_2';
const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: TPL }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
const ends = primitives.flatMap((p) => (p.type === 'line' ? [p.p0, p.p1] : [{ x: p.cx + p.r * Math.cos(p.theta1), y: p.cy + p.r * Math.sin(p.theta1) }, { x: p.cx + p.r * Math.cos(p.theta2), y: p.cy + p.r * Math.sin(p.theta2) }]));
const X0 = Math.min(...ends.map((p) => p.x)), X1 = Math.max(...ends.map((p) => p.x)), Y1 = Math.max(...ends.map((p) => p.y)); // the frame's sides and bottom
const S0 = brickSetById(1), S = scaledSet(S0, 1 / S0.brickLengthIn), BH = S.brickHeightIn, J = S.grout.widthIn; // the board's bricks at 1 in (L = 1)

function lay(over) {
  const saved = { brickSettings: { seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond', brickLengthIn: 1, ...over } };
  runMigrations(saved);
  const settings = saved.brickSettings;
  const r = generateBricks(brickLayInput(editor, settings, { primitives, bands: frameBandsOf(settings, TPL), templateId: TPL }));
  return { r, settings, arch: r.archBricks || [] };
}
const bbox = (q) => { const xs = q.map((p) => p.x), ys = q.map((p) => p.y); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
const cen = (q) => q.reduce((a, p) => ({ x: a.x + p.x / q.length, y: a.y + p.y / q.length }), { x: 0, y: 0 });
const HEADS = ['arch_head', 'arch_alt', 'arch_gauged', 'arch_banded', 'arch_stepped', 'arch_bead'];
const RUST = { type: 'rusticated' };

describe('all-around frames: no thin row -- the band below the springers is the head\'s depth, in courses a brick high', () => {
  it.each(HEADS)('%s_all', (id) => {
    const { r, arch } = lay({ frameBandPreset: `${id}_all` });
    expect(r.archFit, `${id}_all laid`).toBeUndefined();
    const spr = arch.filter((b) => b.part === 'springer').map((b) => bbox(b.polygon));
    expect(spr.length).toBe(2);
    const left = spr.reduce((a, b) => (b.x0 < a.x0 ? b : a)), headDepth = left.x1 - X0; // the springer: the head's full depth
    // the left side band between the springer's foot and the bottom corner: its depth from the frame's side
    const side = arch.filter((b) => b.part === 'side' && cen(b.polygon).x < W / 2 && cen(b.polygon).y > left.y1 + 0.5 && cen(b.polygon).y < Y1 - 2);
    expect(side.length, 'side pieces').toBeGreaterThan(0);
    const sideDepth = Math.max(...side.flatMap((b) => b.polygon.map((p) => p.x))) - X0;
    expect(sideDepth, `${id}_all side depth vs head depth ${headDepth.toFixed(3)}`).toBeGreaterThan(headDepth - 2 * J);
    // its courses: as many as fit the depth a brick high each (round), each within a quarter of a brick height of one
    const courses = new Set(side.map((b) => b.bandIndex)).size;
    expect(courses).toBe(Math.round(headDepth / BH));
    expect(Math.abs(headDepth / courses - BH)).toBeLessThan(0.25 * BH);
  });
  it('the arch as it was keeps its one thin course (the all-around frames are new tiles, the arches unchanged)', () => {
    const { arch } = lay({ frameBandPreset: 'arch_head' });
    const left = arch.filter((b) => b.part === 'springer').map((b) => bbox(b.polygon)).reduce((a, b) => (b.x0 < a.x0 ? b : a));
    const side = arch.filter((b) => b.part === 'side' && cen(b.polygon).x < W / 2 && cen(b.polygon).y > left.y1 + 0.5 && cen(b.polygon).y < Y1 - 2);
    expect(Math.max(...side.flatMap((b) => b.polygon.map((p) => p.x))) - X0).toBeLessThan(BH + J);
  });
});

describe('all-around frames: a square, full-band corner stone at each bottom corner, the Corners look on it', () => {
  it.each(HEADS)('%s_all + Rusticated', (id) => {
    const { arch } = lay({ frameBandPreset: `${id}_all`, frameQuoin: RUST });
    const corners = arch.filter((b) => b.part === 'cornerStone');
    expect(corners.length, 'two bottom corner stones').toBe(2);
    const spr = arch.filter((b) => b.part === 'springer');
    const sprSide = bbox(spr[0].polygon).x1 - bbox(spr[0].polygon).x0;
    const look = quoinLookOf(quoinParamsOf(RUST));
    for (const st of corners) {
      const b = bbox(st.polygon);
      // at a bottom corner: on the frame's bottom and on one of its sides
      expect(b.y1).toBeCloseTo(Y1, 3);
      expect(Math.min(Math.abs(b.x0 - X0), Math.abs(b.x1 - X1))).toBeLessThan(1e-3);
      // square, the band's full depth (the springer's side, within a joint)
      expect(Math.abs((b.x1 - b.x0) - (b.y1 - b.y0))).toBeLessThan(1e-3);
      expect(Math.abs((b.x1 - b.x0) - sprSide)).toBeLessThan(J);
      // the Corners look and relief, as the springers carry them; a stone (the springers' set and colour role)
      expect(st.quoinLook).toEqual(look);
      expect(st.relief).toBe('raised');
      expect(st.setId).toBe(spr[0].setId);
      expect(brickRoleOf(st, 'frame')).toBe('stone');
    }
    for (const s of spr) expect(s.quoinLook).toEqual(look);
  });
  it('Corners None: the corner stones are still laid, plain (no look, flush)', () => {
    const corners = lay({ frameBandPreset: 'arch_head_all' }).arch.filter((b) => b.part === 'cornerStone');
    expect(corners.length).toBe(2);
    for (const st of corners) { expect(st.quoinLook).toBeUndefined(); expect(st.relief).toBeUndefined(); }
  });
});

describe('all-around frames: the full Arch (Keystone) all around honours Corners', () => {
  it('its springers and sill blocks carry the Corners look and relief; the Arch as it was does not', () => {
    const look = quoinLookOf(quoinParamsOf(RUST));
    const all = lay({ frameBandPreset: 'arch_keystone_all', frameQuoin: RUST }).arch;
    const stones = all.filter((b) => b.part === 'springer' || b.part === 'sillBlock');
    expect(stones.map((b) => b.part).sort()).toEqual(['sillBlock', 'sillBlock', 'springer', 'springer']);
    for (const st of stones) { expect(st.quoinLook).toEqual(look); expect(st.relief).toBe('raised'); }
    for (const st of lay({ frameBandPreset: 'arch_keystone', frameQuoin: RUST }).arch.filter((b) => b.part === 'springer' || b.part === 'sillBlock')) expect(st.quoinLook).toBeUndefined();
  });
  it('the Corners row shows on it (the Arch as it was has none)', () => {
    expect(frameTakesQuoinFor(null, { frameBandPreset: 'arch_keystone_all' }, { primitives })).toBe(true);
    expect(frameTakesQuoinFor(null, { frameBandPreset: 'arch_keystone' }, { primitives })).toBe(false);
  });
});

describe('all-around frames: with Bottom edge Off the sides run to the edge', () => {
  it.each(HEADS)('%s_all', (id) => {
    const { r, arch } = lay({ frameBandPreset: `${id}_all`, frameBottomEdge: false, frameQuoin: RUST });
    expect(r.archFit).toBeUndefined();
    expect(arch.filter((b) => b.part === 'cornerStone').length, 'no bottom corners: none').toBe(0);
    const side = arch.filter((b) => b.part === 'side');
    for (const [name, pick] of [['left', (c) => c.x < W / 2], ['right', (c) => c.x > W / 2]]) {
      const atEdge = side.filter((b) => pick(cen(b.polygon)) && bbox(b.polygon).y1 > Y1 - 1e-3);
      expect(atEdge.length, `${name} side reaches the edge`).toBeGreaterThan(0);
      // the full band reaches it: its depth there as the side's
      const depth = name === 'left' ? Math.max(...atEdge.map((b) => bbox(b.polygon).x1)) - X0 : X1 - Math.min(...atEdge.map((b) => bbox(b.polygon).x0));
      const spr = arch.filter((b) => b.part === 'springer').map((b) => bbox(b.polygon).x1 - bbox(b.polygon).x0)[0];
      expect(depth).toBeGreaterThan(spr - 2 * J);
    }
    // nothing along the bottom: the band is open there
    expect(side.filter((b) => { const c = cen(b.polygon); return c.y > Y1 - 0.5 && c.x > W / 2 - 1 && c.x < W / 2 + 1; }).length).toBe(0);
  });
});
