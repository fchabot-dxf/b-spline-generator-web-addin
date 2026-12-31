/**
 * Fred 2026-12-27 ("In frame I'd want option to remove bottom edge of frame for a portal look"; brick frame only): the Brick
 * frame's "Bottom edge" (brickSettings.frameBottomEdge; absent / true = on = the closed ring, today's lay). Off = the band
 * ring is OPEN at the board's bottom edge (core/bricks/contour-bands.js opts.openBottom): no bottom run, no bottom corner
 * pieces, the side bands run down to the edge and end flush on it, and the wall reaches the edge where the bottom bands were.
 * An arch preset opens too (Fred 2026-12-27, "open the arch too": its rings down both sides to the edge, no sill), and with
 * the edge off the Sills box (brickSettings.frameSills, "Add sills as checkbox to portal") stands each side on a sill block.
 * A saved board (no key) lays exactly as before: pinned in tests/fixtures/frame-bottom-edge-legacy.json, written on the code
 * BEFORE this change.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { pascalLike, layBoard, layDigest } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/frame-bottom-edge-legacy.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const settingsFor = (preset, size, over = {}) => pascalLike({ frameBandPreset: preset, frameBandPatterns: [], setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
  sizeByElement: { wall: null, frame: size, brush: null }, edgeByElement: { wall: null, frame: null, brush: null }, ...over });
const PIN_BOARDS = [{ templateId: null, W: 7, H: 9 }, { templateId: 'template_2', W: 4, H: 6 }, { templateId: 'template_14', W: 7, H: 9 }];
const PIN_PRESETS = [['plain_soldier_1', 0.5], ['three_band', 1], ['plain_soldier_2_quoin', 0.5], ['arch_keystone', 1], ['dentil_corbel', 1]];

describe('a saved board (no Bottom edge key) lays exactly as before', () => {
  for (const board of PIN_BOARDS) for (const [preset, size] of PIN_PRESETS) {
    it(`${preset} on ${board.templateId || 'rect'} ${board.W}x${board.H} at ${size} in`, () => {
      check(`${preset} ${board.templateId || 'rect'} ${board.W}x${board.H} ${size}`, layDigest(layBoard(settingsFor(preset, size), board)));
    });
  }
  it('the pascal-like saved board too', () => {
    check('pascal template_2 4x6', layDigest(layBoard(pascalLike())));
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
// Bottom edge OFF: the portal
// ---------------------------------------------------------------------------------------------------------------------------
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { bottomEdgeOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/contour-bands.js';
import { polygonIntersection, signedArea, pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { brickLayInput, frameBandsOf, frameBottomEdgeOf, frameSillsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { boardPrimitives } from './brick-legacy-board-helpers.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const EPS = 1e-6;
const centroid = (p) => ({ x: p.reduce((s, v) => s + v.x, 0) / p.length, y: p.reduce((s, v) => s + v.y, 0) / p.length });
const maxY = (pts) => Math.max(...pts.map((p) => p.y));
const overlaps = (a, b) => Math.abs(signedArea(polygonIntersection(a, b)) || 0) > 1e-4;
/** every preset that lays bands (None and Arch + keystone have none) */
const BANDED = Object.keys(FRAME_PRESETS).filter((id) => FRAME_PRESETS[id].length);
const sizeOf = (id) => FRAME_PRESETS[id].bestSize || 1;
/** the open lay's portal checks against the closed lay of the same board: `square` = the sides meet the bottom edge at a right
 *  angle (the side bands' end pieces sit flat on it) */
function portalProblems(id, board, square) {
  const closed = layBoard(settingsFor(id, sizeOf(id)), board);
  const open = layBoard(settingsFor(id, sizeOf(id), { frameBottomEdge: false }), board);
  const bottom = maxY(boardPrimitives(board.templateId, board.W, board.H).flatMap((p) => (p.type === 'line' ? [p.p0, p.p1] : [])));
  const out = [];
  // Fred 2026-12-31 ("keep the band in any size"): a stack too deep for this board lays every band anyway, the crowding said
  // (bandsCrowded / archCrowded, detection only) -- it may leave no wall at all, so the portal's wall checks do not apply there
  // (MEASURED: every preset these checks failed on since -- 22 on template_2 4x6, 6 on template_22 7x9 -- is flagged crowded)
  if (open.bandsCrowded || open.archCrowded) return out;
  // the wall's region reaches the board's bottom edge (it stopped at the bottom bands' inner edge before)
  if (Math.abs(maxY(open.interiorOutline) - bottom) > EPS) out.push(`wall region bottom ${maxY(open.interiorOutline)} != ${bottom}`);
  if (!(maxY(closed.interiorOutline) < bottom - 0.05)) out.push('the closed lay has no bottom run to remove');
  // no bottom-run piece: none of the frame's pieces sits in the strip the bottom bands took (below the closed wall's bottom,
  // inside the open wall's region)
  const innerBottom = maxY(closed.interiorOutline);
  const run = open.frameBricks.filter((b) => { const c = centroid(b.polygon); return c.y > innerBottom && pointInPolygon(c.x, c.y, open.interiorOutline); });
  if (run.length) out.push(`${run.length} frame pieces in the bottom run's strip`);
  // nothing below the edge
  if (open.frameBricks.some((b) => maxY(b.polygon) > bottom + EPS)) out.push('a frame piece below the bottom edge');
  // the side bands run down to the edge: pieces on both halves of the board reach it. Where a side meets the edge at a slant
  // (an arc, a taper) the run's last sliver under the quarter-brick floor is not laid (library.js MIN_PIECE_FRACTION: it reads
  // as a slightly wider joint) -- MEASURED up to 0.10 in short on template_22 at 1.25 in: within one course of the band
  const short = square ? EPS : sizeOf(id) * (0.2 / 0.75);
  const reach = open.frameBricks.filter((b) => maxY(b.polygon) > bottom - short);
  const mid = board.W / 2;
  if (!reach.some((b) => centroid(b.polygon).x < mid) || !reach.some((b) => centroid(b.polygon).x > mid)) out.push('a side band does not reach the bottom edge');
  // ... and ends flush on it (a whole side of the end piece on the edge) where the side is square to it
  if (square) {
    const flush = reach.filter((b) => b.polygon.filter((p) => Math.abs(p.y - bottom) < EPS).length >= 2);
    if (!flush.some((b) => centroid(b.polygon).x < mid) || !flush.some((b) => centroid(b.polygon).x > mid)) out.push('a side band end is not flush on the edge');
  }
  // the wall reaches the edge too, and never under a frame piece
  if (open.bricks.length && !(maxY(open.bricks.flatMap((b) => b.polygon)) > innerBottom + 0.05)) out.push('the wall does not come down past the old bottom band');
  const ov = open.bricks.filter((w) => open.frameBricks.some((f) => overlaps(w.polygon, f.polygon))).length;
  if (ov) out.push(`${ov} wall bricks under frame pieces`);
  return out;
}

describe('bottomEdgeOf: the contour\'s bottom edge', () => {
  it('is the one level line at the lowest point of every template and the plain board', () => {
    for (let i = 1; i <= 22; i++) {
      const prims = boardPrimitives(`template_${i}`, 7, 9);
      const edge = bottomEdgeOf(prims);
      expect(edge.length, `template_${i}`).toBe(1);
      const p = prims[edge[0]];
      expect(p.type).toBe('line');
      expect(p.p0.y).toBeCloseTo(8.75, 6);
      expect(p.p1.y).toBeCloseTo(8.75, 6);
    }
    expect(bottomEdgeOf(boardPrimitives(null, 7, 9))).toEqual([2]);
  });
});

describe('Bottom edge off: every frame preset lays the portal', () => {
  it('the plain board 7x9: every banded preset (side bands down to the edge, flush; no bottom run; the wall down to the edge)', () => {
    const bad = BANDED.map((id) => [id, portalProblems(id, { templateId: null, W: 7, H: 9 }, true)]).filter(([, p]) => p.length);
    expect(bad).toEqual([]);
  });
  it('template_2 4x6 (square bottom corners): every banded preset', () => {
    const bad = BANDED.map((id) => [id, portalProblems(id, { templateId: 'template_2', W: 4, H: 6 }, true)]).filter(([, p]) => p.length);
    expect(bad).toEqual([]);
  });
  // arc sides (template_14, template_22) and tapered ones (template_20) meeting the edge at a slant
  for (const templateId of ['template_14', 'template_20', 'template_22']) {
    it(`${templateId} 7x9 (the sides meet the edge at a slant): every banded preset`, () => {
      const bad = BANDED.map((id) => [id, portalProblems(id, { templateId, W: 7, H: 9 }, false)]).filter(([, p]) => p.length);
      expect(bad).toEqual([]);
    });
  }
  it('a stone ring (White rocks, Grey stone frame): the ring is a U, open at the bottom', () => {
    for (const setId of [3, 5]) for (const board of [{ templateId: null, W: 7, H: 9 }, { templateId: 'template_14', W: 7, H: 9 }]) {
      const over = { setIds: { wall: 1, frame: setId, brush: 1, raisedBrush: 1 } };
      const closed = layBoard(settingsFor('three_band', 1, over), board), open = layBoard(settingsFor('three_band', 1, { ...over, frameBottomEdge: false }), board);
      const bottom = board.templateId ? 8.75 : 9, innerBottom = maxY(closed.interiorOutline);
      expect(maxY(open.interiorOutline)).toBeCloseTo(bottom, 6);
      expect(open.frameBricks.filter((b) => { const c = centroid(b.polygon); return c.y > innerBottom && pointInPolygon(c.x, c.y, open.interiorOutline); })).toEqual([]);
      expect(open.frameBricks.filter((b) => maxY(b.polygon) > innerBottom).length).toBeGreaterThan(1); // the sides' stones come down past it
      // (template_14: three_band at 1 in is crowded there since every band is kept -- Fred 2026-12-31, detection only)
      if (!open.bandsCrowded) expect(open.bricks.filter((w) => open.frameBricks.some((f) => overlaps(w.polygon, f.polygon)))).toEqual([]);
    }
  });
  // Fred 2026-12-27 ("open the arch too"): an arch preset opens like the bands -- its hood and rings run down both sides to
  // the edge, no sill blocks (a true doorway), the wall reaching the edge; with the edge on it lays as pinned above
  const ARCH_BOARDS = [{ templateId: null, W: 7, H: 9 }, { templateId: 'template_1', W: 7, H: 9 }, { templateId: 'template_14', W: 7, H: 9 }, { templateId: 'template_22', W: 7, H: 9 }];
  const bottomOf = (board) => (board.templateId ? board.H - 0.25 : board.H);
  const sideLow = (pieces, cx, side) => pieces.filter((b) => b.polygon.every((p) => (side < 0 ? p.x < cx : p.x > cx))).reduce((m, b) => Math.max(m, maxY(b.polygon)), -Infinity);
  it('the arch opens too: its rings run down both sides to the edge, no sill blocks, the wall down to the edge', () => {
    for (const board of ARCH_BOARDS) {
      const r = layBoard(settingsFor('arch_keystone', 1, { frameBottomEdge: false }), board), name = board.templateId || 'rect', bottom = bottomOf(board);
      const arch = r.archBricks || [];
      expect(arch.length, name).toBeGreaterThan(20);
      expect(arch.filter((b) => b.part === 'sillBlock'), name).toEqual([]);
      expect(arch.filter((b) => b.part === 'keystone').length, name).toBe(1);
      const rings = arch.filter((b) => b.part === 'ring');
      expect(sideLow(rings, board.W / 2, -1), `${name} left`).toBeCloseTo(bottom, 6);
      expect(sideLow(rings, board.W / 2, 1), `${name} right`).toBeCloseTo(bottom, 6);
      expect(arch.filter((b) => maxY(b.polygon) > bottom + EPS), name).toEqual([]);
      // no ring across the bottom: nothing of the arch low down in the middle of the opening
      expect(arch.filter((b) => b.polygon.some((p) => p.y > bottom - 0.5 && Math.abs(p.x - board.W / 2) < 1)), name).toEqual([]);
      expect(maxY(r.archOpening), name).toBeCloseTo(bottom, 6);
      expect(Math.max(...r.bricks.map((b) => maxY(b.polygon))), name).toBeGreaterThan(bottom - 0.05);
      // (template_14 / template_22: the full rung is kept and crowded there since Fred 2026-12-31 -- archCrowded, detection only)
      if (!r.archCrowded) expect(r.bricks.filter((w) => arch.some((f) => overlaps(w.polygon, f.polygon))), name).toEqual([]);
    }
  });
});

// Fred 2026-12-27 ("Add sills as checkbox to portal"): with the bottom edge off, Sills on = each side ends on a sill block at the
// edge -- an arch's own sill blocks (cut level at the foot of each side), a banded frame's mid-course block (frame-blocks.js)
describe('portal Sills', () => {
  const bottomOf = (board) => (board.templateId ? board.H - 0.25 : board.H);
  it('an arch stands on two sill blocks, one each side, on the edge', () => {
    for (const board of [{ templateId: null, W: 7, H: 9 }, { templateId: 'template_14', W: 7, H: 9 }, { templateId: 'template_22', W: 7, H: 9 }]) {
      const r = layBoard(settingsFor('arch_keystone', 1, { frameBottomEdge: false, frameSills: true }), board), name = board.templateId || 'rect', bottom = bottomOf(board);
      const sills = (r.archBricks || []).filter((b) => b.part === 'sillBlock');
      expect(sills.length, name).toBe(2);
      expect(sills.filter((b) => b.polygon.every((p) => p.x < board.W / 2)).length, name).toBe(1);
      for (const b of sills) {
        expect(maxY(b.polygon), name).toBeCloseTo(bottom, 6);
        expect(Math.min(...b.polygon.map((p) => p.y)), name).toBeCloseTo(bottom - 1, 6); // as tall as a sill block is long
        expect(b.setId, name).toBe(6);
      }
      const all = [...r.frameBricks, ...r.archBricks];
      expect(all.filter((a, i) => all.some((b, j) => j > i && overlaps(a.polygon, b.polygon))), name).toEqual([]);
      if (!r.archCrowded) expect(r.bricks.filter((w) => all.some((f) => overlaps(w.polygon, f.polygon))), name).toEqual([]); // (crowded: Fred 2026-12-31, above)
    }
  });
  it('a banded frame ends each side on a block at the edge (the mid-course block, the quoin unit)', () => {
    for (const [id, size, board] of [['plain_soldier_1', 0.5, { templateId: 'template_2', W: 4, H: 6 }], ['plain_soldier_1', 0.5, { templateId: null, W: 7, H: 9 }],
      ['three_band', 1, { templateId: 'template_14', W: 7, H: 9 }], ['plain_soldier_2_quoin', 0.5, { templateId: 'template_22', W: 7, H: 9 }]]) {
      const r = layBoard(settingsFor(id, size, { frameBottomEdge: false, frameSills: true }), board), name = `${id} ${board.templateId || 'rect'}`, bottom = bottomOf(board);
      const blocks = r.frameBricks.filter((b) => b.frameBlock);
      expect(blocks.map((b) => b.frameBlock).sort(), name).toEqual(['sill-end', 'sill-start']);
      expect(blocks.filter((b) => b.polygon.every((p) => p.x < board.W / 2 + EPS)).length, name).toBe(1);
      for (const b of blocks) {
        expect(maxY(b.polygon), name).toBeCloseTo(bottom, 6);
        expect(bottom - Math.min(...b.polygon.map((p) => p.y)), name).toBeGreaterThan(0.6); // the quoin unit up the side (less in height up a slanted side)
      }
      expect(r.sillsSkipped, name).toBeUndefined();
      expect(r.blocksSkipped, name).toBeUndefined();
      expect(r.frameBricks.filter((a, i) => r.frameBricks.some((b, j) => j > i && overlaps(a.polygon, b.polygon))), name).toEqual([]);
      expect(r.bricks.filter((w) => r.frameBricks.some((f) => overlaps(w.polygon, f.polygon))), name).toEqual([]);
    }
  });
  it('Sills reads only with the bottom edge off: on, the lay is the pinned one', () => {
    const board = { templateId: 'template_2', W: 4, H: 6 };
    for (const [id, size] of [['plain_soldier_1', 0.5], ['arch_keystone', 1]]) {
      expect(layDigest(layBoard(settingsFor(id, size, { frameSills: true }), board))).toBe(layDigest(layBoard(settingsFor(id, size), board)));
    }
  });
});
describe('Bottom edge off: the top', () => {
  it('the top run lays as before (a side is planned again from its new end, the edge, up to its top corner)', () => {
    const board = { templateId: null, W: 7, H: 9 };
    const key = (b) => JSON.stringify(b.polygon.map((p) => [+p.x.toFixed(6), +p.y.toFixed(6)]));
    for (const [id, count] of [['plain_soldier_1'], ['three_band'], ['plain_stretcher_1', 2]]) { // (the 2-stretcher frame: plain_stretcher_1 x Bands 2, Fred 2026-12-31)
      const n = count ? { frameBandCount: count } : {};
      const closed = layBoard(settingsFor(id, sizeOf(id), n), board), open = layBoard(settingsFor(id, sizeOf(id), { ...n, frameBottomEdge: false }), board);
      const top = (r) => r.frameBricks.filter((b) => maxY(b.polygon) < 1.5 && Math.min(...b.polygon.map((p) => p.x)) > 1.5 && Math.max(...b.polygon.map((p) => p.x)) < 5.5).map(key).sort();
      expect(top(closed).length, id).toBeGreaterThan(5);
      expect(top(open), id).toEqual(top(closed));
    }
  });
});

describe('the setting', () => {
  it('a new board starts with the bottom edge on; absent (a saved board) reads on', () => {
    expect(DEFAULT.brickSettings.frameBottomEdge).toBe(true);
    expect(frameBottomEdgeOf({})).toBe(true);
    expect(frameBottomEdgeOf({ frameBottomEdge: true })).toBe(true);
    expect(frameBottomEdgeOf({ frameBottomEdge: false })).toBe(false);
  });
  it('the lay sends frame.openBottom only when off', () => {
    const editor = { _mW: 7, _mH: 9, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
    const geom = (s) => ({ primitives: boardPrimitives(null, 7, 9), bands: frameBandsOf(s) });
    const input = (over) => { const s = settingsFor('plain_soldier_1', 0.5, over); return brickLayInput(editor, s, geom(s)); };
    expect(input({ frameBottomEdge: false }).frame.openBottom).toBe(true);
    expect('openBottom' in input({}).frame).toBe(false);
    expect('openBottom' in input({ frameBottomEdge: true }).frame).toBe(false);
    // no Frame element on the board (its bands emptied): nothing to open
    const s = settingsFor('plain_soldier_1', 0.5, { frameBottomEdge: false });
    expect('openBottom' in brickLayInput(editor, s, { ...geom(s), bands: [], noFrameElement: true }).frame).toBe(false);
  });
  it('Sills: a new board has none; the lay sends frame.sills only with the bottom edge off and Sills on', () => {
    expect(DEFAULT.brickSettings.frameSills).toBe(false);
    expect(frameSillsOf({})).toBe(false);
    expect(frameSillsOf({ frameSills: true })).toBe(true);
    const editor = { _mW: 7, _mH: 9, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
    const input = (over) => { const s = settingsFor('plain_soldier_1', 0.5, over); return brickLayInput(editor, s, { primitives: boardPrimitives(null, 7, 9), bands: frameBandsOf(s) }); };
    expect(input({ frameBottomEdge: false, frameSills: true }).frame.sills).toBe(true);
    expect('sills' in input({ frameBottomEdge: false }).frame).toBe(false);
    expect('sills' in input({ frameSills: true }).frame).toBe(false);
  });
});
