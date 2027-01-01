/**
 * corners-form-audit (Fred 2026-12-31: "the quoin form is a mess, settings dont change anything" -- "some dont"). Measured on
 * boards shaped like his shot (synthetic, never his file): the Narrow Neck (template_2) portal -- Bottom edge off, frame brick
 * 0.6 in, a Custom quoin (Oblong, Long side 2, Long along Up, no stone per arm, curve ends Off, Raised, Chamfer 0.04, Motif
 * Palmette) -- on an all-around arch (every corner stone the arch's springer slot) and on a plain band frame.
 *  - THE GUARD (the settings-overlap guard Fred wants): every Corners row the card SHOWS changes the laid corners for at least
 *    one of its values on the test board, and every row it HIDES changes nothing for any value (quoin-types.js quoinRowShown,
 *    editor-brick-tool.js frameQuoinSlotsFor: held to the engine's lay). Fails on origin/main 904fae36: no such filter -- on
 *    the all-around arch the card showed Corner size, the shape, the chain and Stones at curve ends, none of which lays anything.
 *  - the edge note: "The edge is wider than the stone" fired on EVERY arch board (an arch frame's own band stack is 0, so the
 *    stone read as 0 in); it now reads the stone the springer slot lays. Fails on origin/main 904fae36.
 *  - the no-room note: an oblong whose long side is longer than the frame's sides lays no corner stone (each corner takes the
 *    mitre, primitive-ribbon.js buildBlockJoint) -- every row then reads as doing nothing; the card now says so. Detection only.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { QUOIN_PARAMS, QUOIN_SLOTS, quoinParamsOf, quoinRowShown, laidQuoinStoneIn } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { frameBandsOf, frameQuoinBoardFor, frameCornerStonesFor, frameQuoinRisksFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { layBoard, boardPrimitives, sha } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const r5 = (v) => +(+v || 0).toFixed(5);
const editorOf = (W, H) => ({ _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });
/** Fred's shot's Custom quoin. */
const FRED_Q = Object.freeze({ ...quoinParamsOf('plain'), type: 'custom', size: 1.25, shape: 'oblong', longShare: 2, longArm: 'vertical', stones: 0, curveEnds: 'off',
  relief: 'raised', edge: 'chamfer', edgeIn: 0.04, face: 'motif', motif: 'palmette', motifProfile: null, motifRelief: null });
/** A new board (core/state.js DEFAULT) with the frame at 0.6 in and the Bottom edge off, on `preset`, holding `q`. */
const boardSettings = (preset, q) => ({ ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), frameBandPreset: preset,
  sizeByElement: { wall: null, frame: 0.6, brush: null }, frameBottomEdge: false, frameQuoin: q });
const geomOf = (board, s) => ({ primitives: boardPrimitives(board.templateId, board.W, board.H), bands: frameBandsOf(s), templateId: board.templateId });
/** The laid frame as drawn (editor-brick-tool.js drawBrick: the outline, the height offset, the relief, the quoin look, the
 *  ornament) -- what the canvas, the height mask and the carve read. */
function drawnDigest(r) {
  const frame = [...r.frameBricks, ...(r.archBricks || [])];
  return sha(frame.map((b) => [b.polygon.map((p) => [r5(p.x), r5(p.y)]), b.sampleId || '', r5(b.heightOffset), b.relief || '', b.quoinLook ? JSON.stringify(b.quoinLook) : '',
    b.ornament ? JSON.stringify(b.ornament) : '']));
}
/** Every value a row offers for bundle `q` (an enum's own -- `valuesOf` -- else min..max by step). */
const valuesOf = (key, q) => {
  const d = QUOIN_PARAMS[key];
  if (d.kind === 'enum') return [...(d.valuesOf ? d.valuesOf(q) : d.values)];
  return Array.from({ length: Math.round((d.max - d.min) / d.step) + 1 }, (_, k) => +(d.min + k * d.step).toFixed(4));
};
const FRED_ALL = Object.freeze({ name: 'all-around arch (Banded), Narrow Neck 6x9', preset: 'arch_banded_all', board: { templateId: 'template_2', W: 6, H: 9 }, q: FRED_Q });
const CASES = Object.freeze([
  FRED_ALL,
  { name: 'plain band, 9x12, square + 2 stones per arm long & short', preset: 'plain_soldier_1', board: { templateId: null, W: 9, H: 12 }, q: { ...FRED_Q, shape: 'square', stones: 2, alternation: 'long_short' } },
  { name: 'plain band, 9x12, oblong', preset: 'plain_soldier_1', board: { templateId: null, W: 9, H: 12 }, q: FRED_Q },
  { name: 'arch head (Banded), Narrow Neck 6x9', preset: 'arch_banded', board: { templateId: 'template_2', W: 6, H: 9 }, q: FRED_Q },
]);

describe('the guard: every Corners row shown acts, every row hidden does nothing (laid, not read off the table)', () => {
  for (const c of CASES) {
    it(c.name, () => {
      const s0 = boardSettings(c.preset, c.q), q0 = quoinParamsOf(c.q);
      const board = frameQuoinBoardFor(editorOf(c.board.W, c.board.H), s0, geomOf(c.board, s0));
      expect(board.slots.length).toBeGreaterThan(0);
      const base = drawnDigest(layBoard(s0, c.board));
      const idle = [], acting = [];
      for (const key of Object.keys(QUOIN_PARAMS).filter((k) => QUOIN_PARAMS[k].custom !== false)) {
        const shown = quoinRowShown(key, q0, board);
        const changed = valuesOf(key, q0).filter((v) => drawnDigest(layBoard(boardSettings(c.preset, { ...c.q, [key]: v }), c.board)) !== base);
        if (shown && !changed.length) idle.push(key);
        // a hidden row the bundle itself never reads (shownWhen) may still be set; one hidden ONLY for this frame must lay nothing
        if (!shown && quoinRowShown(key, q0, null) && changed.length) acting.push(`${key}: ${changed.join(',')}`);
      }
      expect(idle, 'shown rows that change nothing').toEqual([]);
      expect(acting, 'hidden rows that change the lay').toEqual([]);
    });
  }
  it("Fred's all-around arch: the card shows only the look rows (the springer slot's `uses`); a band frame shows the shape and the chain", () => {
    const s = boardSettings(FRED_ALL.preset, FRED_Q), q = quoinParamsOf(FRED_Q);
    const board = frameQuoinBoardFor(editorOf(6, 9), s, geomOf(FRED_ALL.board, s));
    expect(board).toEqual({ slots: ['springer'], curveEnds: true });
    const shown = Object.keys(QUOIN_PARAMS).filter((k) => QUOIN_PARAMS[k].custom !== false && quoinRowShown(k, q, board));
    expect(shown).toEqual(['relief', 'edge', 'edgeIn', 'face']); // (ornament-families retired the motif rows: the Ornaments' Blocks pick)
    expect(shown.every((k) => QUOIN_SLOTS.springer.uses.includes(k))).toBe(true);
    // the same quoin on a plain band round the same Narrow Neck: the frame corner slot reads every row
    const band = boardSettings('plain_soldier_1', FRED_Q), bandBoard = frameQuoinBoardFor(editorOf(6, 9), band, geomOf(FRED_ALL.board, band));
    expect(bandBoard).toEqual({ slots: ['frame_corner'], curveEnds: true });
    for (const k of ['size', 'shape', 'longShare', 'longArm', 'stones', 'curveEnds']) expect(quoinRowShown(k, q, bandBoard), k).toBe(true);
    // a rectangle has no curve end: Stones at curve ends hides there
    const rect = frameQuoinBoardFor(editorOf(9, 12), band, geomOf({ templateId: null, W: 9, H: 12 }, band));
    expect(rect).toEqual({ slots: ['frame_corner'], curveEnds: false });
    expect(quoinRowShown('curveEnds', q, rect)).toBe(false);
  });
});

describe("the edge note reads the stone the frame lays (Fred's 0.04 in chamfer on a 0.6 in brick)", () => {
  const s = boardSettings(FRED_ALL.preset, FRED_Q);
  const r = layBoard(s, FRED_ALL.board);
  const stoneIn = laidQuoinStoneIn([...r.frameBricks, ...(r.archBricks || [])].filter((b) => b.quoinLook).map((b) => b.polygon));
  const board = { ...frameQuoinBoardFor(editorOf(6, 9), s, geomOf(FRED_ALL.board, s)), stoneIn };
  const EDGE_NOTE = 'The edge is wider than the stone: no flat face is left.';
  it('the springer stones are a quarter inch and more: no note at 0.04 in (it fired on every arch board: the stone read 0 in)', () => {
    expect(stoneIn).toBeGreaterThan(0.25);
    expect(frameQuoinRisksFor(s, null, board)).not.toContain(EDGE_NOTE);
  });
  it('a really wide edge still says so (0.2 in each side on that stone)', () => {
    // (curve-end-wider: the least stone this board lays is a mitred curve-end stone, about 0.52 in across -- main's springer was 0.38)
    const wide = boardSettings(FRED_ALL.preset, { ...FRED_Q, edgeIn: 0.2 });
    expect(2 * 0.2).toBeGreaterThan(0.6 * stoneIn);
    expect(frameQuoinRisksFor(wide, null, board)).toContain(EDGE_NOTE);
  });
});

// corner-stones-full-size (Fred 2027-01-01): a stone longer than the frame's sides is laid all the same, at its size -- the
// note (now: no square corner at all) stays off
describe('the no-stone note: a stone longer than the frame\'s sides is laid at its size -- no note (detection only)', () => {
  const SMALL = { templateId: 'template_2', W: 4, H: 6 };
  const NOTE = /no square corner to stand a corner stone on/;
  const stonesLaid = (s) => layBoard(s, SMALL).frameBricks.filter((b) => b.quoinPart === 'stone' && !b.quoinChain).length;
  for (const [name, q, laid] of [["Fred's oblong (Up, 2 x 0.75 in) on the 4x6 Narrow Neck", FRED_Q, true], ['the same stone square', { ...FRED_Q, shape: 'square' }, true]]) {
    it(name, () => {
      const s = boardSettings('plain_soldier_1', q), geom = geomOf(SMALL, s);
      const count = frameCornerStonesFor(editorOf(4, 6), s, geom, quoinParamsOf(q));
      expect(count > 0).toBe(laid);
      expect(stonesLaid(s) > 0, 'the engine agrees').toBe(laid); // the count is held to the lay
      const notes = frameQuoinRisksFor(s, null, { ...frameQuoinBoardFor(editorOf(4, 6), s, geom), cornersLaid: count });
      expect(notes.some((n) => NOTE.test(n))).toBe(!laid);
    });
  }
});
