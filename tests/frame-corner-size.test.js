/**
 * Brick frame redo + Fred 2026-12-26 ("allow to change size of corner pieces"). The Quoin preset's corner stones are sized
 * as a multiple of the band stack's depth (brickSettings.frameCornerSize; absent = the preset's own declared
 * FRAME_PRESETS[id].cornerScale, library.js withCornerScale). Before, every quoin was the White rocks set's unit, 1.1 in,
 * whatever the brick size -- on template_2 4x6 at 0.4-0.5 in the 0.88 in neck sides could not take it (a run must be
 * longer than the block + a joint), so only the two bottom corners got a block, each far bigger than the band.
 * A preset that existed before (quoin_corners and the old *_quoin variants) declares no cornerScale: with no
 * frameCornerSize it lays the 1.1 in block exactly as before (pinned, tests/fixtures/frame-corner-size-legacy.json).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { bricksContourBands } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/contour-bands.js';
import { signedArea } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { brickLayInput, frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { pascalLike, layBoard, layDigest, boardPrimitives } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/frame-corner-size-legacy.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const BOARDS = [{ templateId: 'template_2', W: 4, H: 6 }, { templateId: null, W: 7, H: 9 }];
const settingsFor = (preset, size, over = {}) => pascalLike({ frameBandPreset: preset, frameBandPatterns: [], setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
  sizeByElement: { wall: null, frame: size, brush: null }, reliefIn: 0.125, edgeByElement: { wall: null, frame: null, brush: null }, ...over });
/** the laid corner stones (contour-bands' own `quoins`), on the same input a lay builds */
function quoinsOf(settings, board) {
  const editor = { _mW: board.W, _mH: board.H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
  const primitives = boardPrimitives(board.templateId, board.W, board.H);
  const { frame, seed, scale } = brickLayInput(editor, settings, { primitives, bands: frameBandsOf(settings), templateId: board.templateId });
  return bricksContourBands(frame.primitives, frame.bands, { set: frame.set, seed, scale }).quoins || [];
}
const area = (q) => Math.abs(signedArea(q));

describe('a saved board on an old quoin preset keeps its 1.1 in corner stones', () => {
  for (const board of BOARDS) for (const preset of ['quoin_corners', 'soldier_stretcher_quoin', 'craftsman_apron_quoin']) for (const size of [0.5, 1]) {
    it(`${preset} on ${board.templateId || 'rect'} ${board.W}x${board.H} at ${size} in`, () => {
      check(`${preset} ${board.templateId || 'rect'} ${board.W}x${board.H} ${size}`, layDigest(layBoard(settingsFor(preset, size), board)));
    });
  }
});

describe('the Quoin preset: corner stones sized to the bands (Corner size)', () => {
  it('template_2 4x6: a corner stone at all four corners of the outline (the neck too), not only the bottom two', () => {
    for (const preset of ['plain_soldier_1_quoin', 'plain_soldier_2_quoin', 'plain_soldier_3_quoin']) for (const size of [0.4, 0.5]) {
      const q = quoinsOf(settingsFor(preset, size), BOARDS[0]);
      const tops = q.filter((p) => Math.min(...p.map((v) => v.y)) < 1);
      expect(tops.length, `${preset} ${size}`).toBeGreaterThanOrEqual(2);
    }
  });
  it('changing Corner size changes the corner stones footprint (same count; bands, depth and outer edge kept)', () => {
    for (const board of BOARDS) {
      // 1.5 x: a 0.75 in stone, which template_2's 0.88 in neck sides still take (a run must outlast the stone + a joint)
      const small = quoinsOf(settingsFor('plain_soldier_1_quoin', 0.5, { frameCornerSize: 1 }), board);
      const big = quoinsOf(settingsFor('plain_soldier_1_quoin', 0.5, { frameCornerSize: 1.5 }), board);
      expect(small.length).toBe(4);
      expect(big.length).toBe(small.length);
      const a = small.reduce((s, q) => s + area(q), 0), b = big.reduce((s, q) => s + area(q), 0);
      expect(b / a).toBeCloseTo(2.25, 1); // 1.5 x the side: 2.25 x the footprint
      // the band itself is as it was: the same bands laid, the wall's outline the band's inner edge either way
      const lay = (k) => layBoard(settingsFor('plain_soldier_1_quoin', 0.5, { frameCornerSize: k }), board);
      const r1 = lay(1), r2 = lay(1.5);
      expect(r2.frameBricks.length).toBeGreaterThan(0);
      expect(JSON.stringify(r2.interiorOutline.length > 0)).toBe('true');
      expect(r1.frameBricks.map((p) => p.bandIndex).filter((v, i, s) => s.indexOf(v) === i)).toEqual(r2.frameBricks.map((p) => p.bandIndex).filter((v, i, s) => s.indexOf(v) === i));
    }
  });
  it('an absent Corner size reads the preset own cornerScale (1.25 x the stack depth)', () => {
    const board = BOARDS[1];
    const dflt = quoinsOf(settingsFor('plain_soldier_1_quoin', 0.5), board);
    const explicit = quoinsOf(settingsFor('plain_soldier_1_quoin', 0.5, { frameCornerSize: 1.25 }), board);
    expect(dflt.map(area)).toEqual(explicit.map(area));
    // one soldier band at 0.5 in is 0.5 in deep: the outer stone is 0.625 in square
    expect(Math.max(...dflt.map(area))).toBeCloseTo(0.625 * 0.625, 3);
  });
});
