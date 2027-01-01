/**
 * GENERAL SIZE (Fred 2027-01-01, "I dont want to decide per element"): the brick size is ONE board-wide value
 * (brickSettings.brickSizeIn, editor-brick-tool.js BOARD_LOOKS / brickSizeOf) every element lays at -- the Wall, the Brick
 * frame, the strokes. The stones keep their own sizes: a corner stone's declared unit (the 1.1 in quoin), the arch keystone's
 * width; a stone that spans the band edge to edge (a curve-end stone) follows the band's depth, as before. A board saved with a
 * size per element lays every element at the Wall's (else the Brick frame's) -- folded on read, nothing rewritten.
 * Measured on REAL lays (the app's own path: runMigrations -> frameBandsOf -> brickLayInput -> generateBricks; synthetic
 * boards, never the owner's file). FAILS on batch-0101d 2de0e290: no board size (each element lays at its own pattern's
 * default), no boardStrokeFields.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import * as EBT from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { bricksContourBands } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/contour-bands.js';
import { pascalLike, layBoard, layDigest, boardPrimitives } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const { elementSettings, brickLayInput, frameBandsOf } = EBT;
const clone = (o) => JSON.parse(JSON.stringify(o));
/** A new board's brickSettings with `over`, migrated as a load would. */
const fresh = (over) => { const p = { brickSettings: { ...clone(DEFAULT.brickSettings), ...over } }; runMigrations(p); return p.brickSettings; };
const box = (P) => { const xs = P.map((v) => v.x), ys = P.map((v) => v.y); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const longSide = (b) => Math.max(...box(b.polygon));
const frameOf = (r) => [...r.frameBricks, ...(r.archBricks || [])];
const RECT = { templateId: null, W: 7, H: 9 };

describe('one brick size for every element', () => {
  it('the Wall, the Brick frame and the strokes take the General size together (the settings each lays with)', () => {
    for (const size of [0.75, 1.5]) {
      const s = fresh({ brickSizeIn: size, frameBandPreset: 'three_band', pattern: 'stretcher' });
      for (const kind of ['wall', 'frame', 'brush', 'raisedBrush']) expect(elementSettings(s, kind).brickLengthIn, `${kind} ${size}`).toBe(size);
      // a new stroke freezes the board's size, and every drawn stroke follows it (STROKE_FOLLOWS_GLOBAL)
      expect(EBT.boardStrokeFields(s).brickLengthIn).toBe(size);
      expect(EBT.STROKE_FOLLOWS_GLOBAL).toEqual(expect.arrayContaining(['brickLengthIn', 'rustic', 'grout']));
    }
  });
  it('changing it re-lays the wall AND the frame bricks at the new size (a stretcher wall: its bricks are the size long)', () => {
    const lay = (size) => layBoard(fresh({ brickSizeIn: size, frameBandPreset: 'three_band', pattern: 'stretcher', setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 } }), RECT);
    const a = lay(0.75), b = lay(1.5);
    expect(median(a.bricks.map(longSide))).toBeCloseTo(0.75, 1);
    expect(median(b.bricks.map(longSide))).toBeCloseTo(1.5, 1);
    const fa = median(frameOf(a).map(longSide)), fb = median(frameOf(b).map(longSide));
    expect(fb / fa).toBeGreaterThan(1.6); // the frame's bricks follow too (~2x; a band's cut ends pull the median in)
  });
  it('the joint width, depth and Uneven lengths are the board\'s one too: every element lays with them', () => {
    const s = fresh({ groutWidthIn: 0.05, groutDepthIn: 0, unevenLengths: 0.4 });
    for (const kind of ['wall', 'frame', 'brush']) {
      expect(elementSettings(s, kind).grout, kind).toMatchObject({ widthIn: 0.05, profile: 'flush' });
    }
    expect(EBT.boardStrokeFields(s)).toMatchObject({ rustic: 0.4, grout: { widthIn: 0.05 } });
    const editor = { _mW: 7, _mH: 9, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
    const input = brickLayInput(editor, { ...s, pattern: 'stretcher', frameBandPreset: 'single_soldier' }, { primitives: boardPrimitives(null, 7, 9), bands: frameBandsOf(s) });
    expect(input.rustic).toBe(0.4); // the running-bond Wall reads the one Uneven lengths
    expect(input.set.grout.widthIn).toBe(0.05);
  });
});

describe('a board saved with a size per element (folded on read, nothing rewritten)', () => {
  const saved = (over = {}) => {
    const p = { brickSettings: pascalLike({ setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPreset: 'three_band', frameBandPatterns: [],
      sizeByElement: { wall: 0.75, frame: 1.5, brush: 1 }, groutByElement: { wall: null, frame: 0.06, brush: 0.02 }, rusticByElement: { wall: 0.2, frame: 0.5, brush: 0.8 }, ...over }) };
    runMigrations(p);
    return p.brickSettings;
  };
  it('a board whose Wall lays loads with the Wall\'s own values on every element (the frame\'s where the Wall had none)', () => {
    const s = saved(), before = clone(s);
    for (const kind of ['wall', 'frame', 'brush']) {
      expect(elementSettings(s, kind).brickLengthIn, kind).toBe(0.75);
      expect(elementSettings(s, kind).grout.widthIn, kind).toBe(0.06); // the Wall had no joint of its own: the frame's
    }
    expect(EBT.unevenLengthsOf(s)).toBe(0.2);
    expect(s).toEqual(before); // read, never written
  });
  it('a board with no Wall (pattern None) loads with the Brick frame\'s', () => {
    const s = saved({ pattern: 'none' }), before = clone(s);
    for (const kind of ['wall', 'frame', 'brush']) {
      expect(elementSettings(s, kind).brickLengthIn, kind).toBe(1.5);
      expect(elementSettings(s, kind).grout.widthIn, kind).toBe(0.06);
    }
    expect(EBT.unevenLengthsOf(s)).toBe(0.5);
    expect(s).toEqual(before);
  });
  it('lays exactly as a new board holding those values (one size, one joint)', () => {
    for (const over of [{}, { pattern: 'none' }]) {
      const s = saved(over);
      const one = clone(s);
      for (const m of ['sizeByElement', 'groutByElement', 'rusticByElement']) delete one[m];
      Object.assign(one, { brickSizeIn: EBT.brickSizeOf(s), groutWidthIn: EBT.groutWidthOf(s), unevenLengths: EBT.unevenLengthsOf(s) });
      expect(layDigest(layBoard(s, RECT))).toBe(layDigest(layBoard(one, RECT)));
    }
  });
  it('no value of its own on a laid element: the default (the Wall\'s 1 1/4 in; a frame preset\'s bestSize on a board with no Wall)', () => {
    expect(EBT.brickSizeOf({ pattern: 'stretcher', frameBandPreset: 'three_band', sizeByElement: { wall: null, frame: 1.5, brush: 0.5 } })).toBe(1.5);
    expect(EBT.brickSizeOf({ pattern: 'stretcher', frameBandPreset: 'none', sizeByElement: { wall: null, frame: 1.5, brush: 0.5 } })).toBe(1.25);
    const best = FRAME_PRESETS.three_band.bestSize || 1.25;
    expect(EBT.brickSizeOf({ pattern: 'none', frameBandPreset: 'three_band', sizeByElement: { wall: 0.75, frame: null, brush: 0.5 } })).toBe(best);
    expect(EBT.brickSizeDefault()).toBe(1.25);
  });
});

describe('the stones keep their own size; a stone spanning the band follows the band', () => {
  it('a corner stone (a saved quoin preset\'s 1.1 in unit) is the same at every General size', () => {
    const at = (size) => {
      const p = { brickSettings: pascalLike({ frameBandPreset: 'quoin_corners', setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPatterns: [], sizeByElement: { wall: 1.25, frame: 1.25, brush: 1.25 } }) };
      delete p.brickSettings.frameQuoin;
      runMigrations(p);
      EBT.writeBoardLook(p.brickSettings, 'size', size); // the General size, as its row writes it
      const r = layBoard(p.brickSettings, RECT);
      return { stones: frameOf(r).filter((b) => b.quoinPart === 'stone' && !b.quoinChain && !b.curveEnd).map((b) => box(b.polygon)), wall: median(r.bricks.map(longSide)) };
    };
    const a = at(0.75), b = at(1.5);
    expect(b.wall / a.wall).toBeGreaterThan(1.6); // the bricks moved
    expect(a.stones.length).toBe(4);
    expect(b.stones.length).toBe(4);
    for (const st of [...a.stones, ...b.stones]) { expect(st[0]).toBeCloseTo(1.1, 3); expect(st[1]).toBeCloseTo(1.1, 3); }
  });
  it('the arch keystone keeps its width at every General size (its depth spans the ring: it follows the band)', () => {
    const ks = (size) => frameOf(layBoard(fresh({ frameBandPreset: 'arch_keystone', brickSizeIn: size }), { templateId: 'template_2', W: 9, H: 12 })).filter((b) => b.part === 'keystone').map((b) => box(b.polygon));
    const a = ks(0.75), b = ks(1.5);
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(a[0][0]).toBeCloseTo(0.64, 3);
    expect(b[0][0]).toBeCloseTo(0.64, 3);
    expect(b[0][1]).toBeGreaterThan(a[0][1] * 1.3); // the ring is deeper at the bigger size: the keystone spans it
  });
  it('a curve-end stone still follows its band depth (template_11, Long & short with stones at curve ends)', () => {
    const W = 9, H = 12, T = 'template_11';
    const segDist = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)); return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y); };
    // how far a stone reaches in from the board's edge (its inner face: the band's depth, less its joint)
    const reach = (P, B) => Math.max(...P.map((p) => Math.min(...B.map((a, i) => segDist(p, a, B[(i + 1) % B.length])))));
    const depthAndStones = (size) => {
      const s = fresh({ frameBandPreset: 'single_soldier', pattern: 'none', brickSizeIn: size, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameQuoin: { type: 'long_short', size: 1.5, curveEnds: 'on' } });
      const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
      const { frame, seed, scale } = brickLayInput(editor, s, { primitives: boardPrimitives(T, W, H), bands: frameBandsOf(s), templateId: T });
      const r = bricksContourBands(frame.primitives, frame.bands, { set: frame.set, seed, scale, quoin: frame.quoin, curveEndStones: frame.curveEndStones });
      return { depth: r.wallDepthIn, J: frame.set.grout.widthIn, reach: median(r.bricks.filter((b) => b.curveEnd).map((b) => reach(b.polygon, r.board))) };
    };
    const a = depthAndStones(0.75), b = depthAndStones(1);
    expect(b.depth / a.depth).toBeGreaterThan(1.25); // the soldier band is deeper at the bigger size...
    // ...and the curve-end stone spans it edge to edge at both (its inner face a joint short of the band's)
    for (const m of [a, b]) expect(m.reach).toBeCloseTo(m.depth - m.J, 1);
    expect(b.reach / a.reach).toBeGreaterThan(1.25);
  });
});
