/**
 * The quoin system (Fred 2026-12-28; quoin-mock-evidence/PROPOSAL.md): the Corners pick (brickSettings.frameQuoin) is read
 * by the engine as input.frame.quoin and lays what its PARAMETERS say (core/bricks/quoin-types.js QUOIN_PARAMS; the named
 * types are presets over them). Every check lays a 9x12 portrait board through the app's own path (frameBandsOf ->
 * brickLayInput -> generateBricks) and reads the real pieces.
 */
import { describe, it, expect } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { layBoard, layDigest, boardPrimitives, pascalLike } from './brick-legacy-board-helpers.js';
import { frameBandsOf, frameTakesQuoinFor, frameQuoinRiskCtx } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { QUOIN_TYPES, generateGoodQuoin, quoinRisks, quoinParamsOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { quoinTopHeight } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-profile.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

const BOARD = { templateId: null, W: 9, H: 12 };
const settingsOf = (preset, frameQuoin, over = {}) => pascalLike({
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPreset: preset, frameBandPatterns: [],
  sizeByElement: { wall: 0.75, frame: 0.75, brush: 0.75 }, reliefIn: 0.125, edgeByElement: { wall: null, frame: null, brush: null },
  seed: 7, frameQuoin, ...over });
const box = (poly) => {
  const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};
const centroid = (poly) => ({ x: poly.reduce((a, p) => a + p.x, 0) / poly.length, y: poly.reduce((a, p) => a + p.y, 0) / poly.length });
const cornerStones = (r) => r.frameBricks.filter((b) => b.quoinPart === 'stone' && !b.quoinChain);
const chainStones = (r) => r.frameBricks.filter((b) => b.quoinChain);

describe('each named type lays the stone its parameters say (9x12, Plain 2 bands, 0.75 in)', { timeout: HEAVY_TEST_MS }, () => {
  const settings = (t) => settingsOf('plain_soldier_2', t);
  const stack = frameQuoinRiskCtx(settings(null)).stackDepth; // the laid band stack's depth: the stone is size x this
  it('None lays the mitred bands: no stone, no chain', () => {
    const r = layBoard(settings(null), BOARD);
    expect(r.frameBricks.some((b) => b.quoinPart)).toBe(false);
  });
  for (const id of Object.keys(QUOIN_TYPES).filter((t) => t !== 'none')) {
    it(`${QUOIN_TYPES[id].label}: four corner stones of size x stack, its chain, relief and look`, () => {
      const q = quoinParamsOf(id), r = layBoard(settings(id), BOARD);
      const stones = cornerStones(r);
      expect(stones.length).toBe(4);
      for (const s of stones) {
        const b = box(s.polygon);
        expect(b.w).toBeCloseTo(q.size * stack, 1);
        expect(b.h).toBeCloseTo(q.size * stack, 1);
      }
      // the chain after the stone: `stones` blocks along each arm of each corner
      const chain = chainStones(r);
      expect(chain.length).toBe(4 * 2 * q.stones);
      for (const c of chain) expect(Math.min(box(c.polygon).w, box(c.polygon).h)).toBeCloseTo(q.course * stack - 0.034, 1); // a course, less a joint
      if (q.alternation === 'long_short') { // long and short alternate: the long reaches the stone's size, the short the band
        // stack's depth (Fred 2026-12-30, "short is band width": Long & short's declared shortDepth; 1 / ratio before)
        const reach = chain.map((c) => Math.max(box(c.polygon).w, box(c.polygon).h));
        expect(reach.some((v) => Math.abs(v - q.size * stack) < 0.05)).toBe(true);
        expect(reach.some((v) => Math.abs(v - (id === 'long_short' ? stack : (q.size * stack) / q.ratio)) < 0.05)).toBe(true);
      }
      for (const s of [...stones, ...chain]) {
        if (q.relief === 'raised') { expect(s.relief).toBe('raised'); expect(s.heightOffset).toBeGreaterThan(0.08); } // proud of the frame
        else expect(s.relief || null).toBe(null);
        if (q.edge === 'set' && q.face === 'plain') expect(s.quoinLook).toBeUndefined(); // Plain: the set's own brick face
        else {
          // (curve-end-wider, the band rule's motifUp 'inward': a motif turned in quarter turns to face the opening)
          const { motifUp, ...look } = s.quoinLook || {};
          expect(look).toEqual({ edge: q.edge, edgeIn: q.edgeIn, face: q.face, motif: q.motif });
          if (motifUp) expect(Math.abs(motifUp.x) + Math.abs(motifUp.y)).toBe(1);
        }
      }
    });
  }
});

describe('2 bands (Fred 2026-12-28, option B): ONE stone spans both bands, no L wrap', { timeout: HEAVY_TEST_MS }, () => {
  it('Plain on Plain 2 bands: the stone covers the whole stack, no band piece sits inside it, nothing wraps it', () => {
    const s = settingsOf('plain_soldier_2', 'plain'), r = layBoard(s, BOARD);
    expect(frameBandsOf(s).map((b) => b.cornerStyle || null)).toEqual(['block', null]);
    const stack = frameQuoinRiskCtx(s).stackDepth;
    const stones = cornerStones(r).map((b) => box(b.polygon));
    expect(stones.length).toBe(4);
    for (const b of stones) expect(b.w).toBeGreaterThan(stack); // deeper than both bands together
    expect(r.frameBricks.some((b) => b.quoinPart === 'wrap')).toBe(false);
    const inside = r.frameBricks.filter((b) => !b.quoinPart).filter((b) => {
      const c = centroid(b.polygon);
      return stones.some((k) => c.x > k.x0 && c.x < k.x1 && c.y > k.y0 && c.y < k.y1);
    });
    expect(inside.length).toBe(0);
  });
  it('an older board (the migration\'s wrap: L) keeps the inner band wrapping the stone', () => {
    const r = layBoard(settingsOf('plain_soldier_2', { type: 'plain', size: 1.25, wrap: 'L' }), BOARD);
    expect(r.frameBricks.filter((b) => b.quoinPart === 'wrap').length).toBe(4);
  });
});

describe('Generate: a seeded draw that stores its parameters and is never drawn again', { timeout: HEAVY_TEST_MS }, () => {
  const ctx = frameQuoinRiskCtx(settingsOf('plain_soldier_2', null));
  it('same seed = same quoin; every draw handed out has no risk note', () => {
    expect(generateGoodQuoin(5, ctx)).toEqual(generateGoodQuoin(5, ctx));
    const draws = Array.from({ length: 40 }, (_, k) => generateGoodQuoin(k + 1, ctx));
    expect(new Set(draws.map((q) => JSON.stringify({ ...q, seed: 0 }))).size).toBeGreaterThan(10); // a real draw, not one answer
    for (const q of draws) expect(quoinRisks(q, ctx)).toEqual([]);
  });
  it('the board lays the STORED parameters: its seed is never drawn again, a load or a lay never rewrites them', () => {
    const stored = { ...quoinParamsOf(generateGoodQuoin(11, ctx)), type: 'generated', seed: 11 };
    // (a board on the new brick heights: a load moves an older one onto them, MIGRATIONS new-brick-heights -- not this test's subject)
    const NEW_HEIGHTS = { reliefRule: 'ratio', uniformBricks: true, heightModel: 'stand' };
    const s = settingsOf('plain_soldier_2', stored, NEW_HEIGHTS);
    const before = JSON.stringify(s);
    const a = layDigest(layBoard(s, BOARD));
    expect(JSON.stringify(s)).toBe(before);
    expect(layDigest(layBoard(settingsOf('plain_soldier_2', { ...stored, seed: 999 }, NEW_HEIGHTS), BOARD))).toBe(a); // the seed lays nothing
    const loaded = { brickSettings: JSON.parse(before) };
    runMigrations(loaded);
    expect(loaded.brickSettings.frameQuoin).toEqual(stored);
    expect(layDigest(layBoard(loaded.brickSettings, BOARD))).toBe(a);
  });
});

describe('the Corners row shows only on a frame with a corner that takes a stone', { timeout: HEAVY_TEST_MS }, () => {
  const editorOf = (W, H) => ({ _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });
  const takes = (templateId, preset = 'plain_soldier_1') => {
    const s = settingsOf(preset, null);
    return frameTakesQuoinFor(editorOf(9, 12), s, { primitives: boardPrimitives(templateId, 9, 12), bands: frameBandsOf(s), templateId });
  };
  it('square corners take one (the board, Narrow Neck, Arched Hourglass, Trapezoid)', () => {
    for (const id of [null, 'template_2', 'template_10', 'template_20']) expect(takes(id), String(id)).toBe(true);
  });
  it('round / cup outlines have none: hidden (Sand Timer, Tulip, Spade, Diamond, Goblet)', () => {
    for (const id of ['template_14', 'template_17', 'template_21', 'template_22', 'template_23']) expect(takes(id), id).toBe(false);
  });
  it('a frame that lays no band hides it; the arch head shows it (its springers take the pick)', () => {
    expect(takes(null, 'none')).toBe(false);
    expect(takes(null, 'arch_keystone')).toBe(false);
    expect(takes(null, 'arch_head')).toBe(true);
  });
});

describe('the arch head\'s springers follow the Corners pick (one setting)', { timeout: HEAVY_TEST_MS }, () => {
  const springers = (frameQuoin) => {
    const s = settingsOf('arch_head', frameQuoin, { sizeByElement: { wall: 0.5, frame: 0.5, brush: 0.5 } });
    return (layBoard(s, BOARD).archBricks || []).filter((b) => b.quoinLook);
  };
  it('no pick: the spec\'s plain springer; Rusticated: the springers carry its look and relief', () => {
    expect(springers(null).length).toBe(0);
    const r = springers('rusticated');
    expect(r.length).toBe(2);
    for (const b of r) { expect(b.quoinLook).toMatchObject({ edge: 'vjoint', face: 'tooled' }); expect(b.relief).toBe('raised'); }
  });
});

describe('a stone\'s face and edge cut DOWN from its top (quoinTopHeight): the clamp never flattens them', () => {
  const sq = [{ x: 0, y: 0 }, { x: 1.5, y: 0 }, { x: 1.5, y: 1.5 }, { x: 0, y: 1.5 }];
  const set = { reliefIn: 0.125, reliefMaxIn: 0.25 };
  const stone = (quoinLook, heightOffset = 0.25) => ({ id: 'q', polygon: sq, quoinLook, heightOffset });
  it('a raised stone tops at the clamp; a chamfer cuts its arris, a V-joint takes the edge to the ground', () => {
    const ch = stone({ edge: 'chamfer', edgeIn: 0.05, face: 'plain', motif: 'rosette' });
    expect(quoinTopHeight(0.75, 0.75, ch, set, 1)).toBeCloseTo(0.25, 6);
    expect(quoinTopHeight(0.01, 0.75, ch, set, 1)).toBeCloseTo(0.25 - 0.04, 6);
    expect(quoinTopHeight(0, 0.75, stone({ edge: 'vjoint', edgeIn: 0.07, face: 'plain', motif: 'rosette' }), set, 1)).toBeCloseTo(0, 6);
  });
  it('a rosette on a stone at the clamp keeps its relief: the ground sinks, the boss stays at the top', () => {
    const r = stone({ edge: 'square', edgeIn: 0.04, face: 'motif', motif: 'rosette' });
    const hs = [];
    for (let i = 1; i < 30; i++) for (let j = 1; j < 30; j++) hs.push(quoinTopHeight((i * 1.5) / 30, (j * 1.5) / 30, r, set, 1));
    expect(Math.max(...hs)).toBeCloseTo(0.25, 3);
    expect(Math.max(...hs) - Math.min(...hs)).toBeGreaterThan(0.03);
  });
});
