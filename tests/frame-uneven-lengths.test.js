/**
 * Fred 2026-12-28 ("Yes add it to the frame"): Uneven lengths (the Wall / Strokes' Rustic, library.js RUSTIC) on the BRICK
 * FRAME -- brickSettings.unevenLengths (general-size 2027-01-01: the board's one; was rusticByElement.frame), 0..1. Each band's straight run between two corners lays its whole middle
 * pieces at uneven lengths in the RUSTIC range (seeded per band, row and side), the corner pieces and mitres exactly as
 * today (every piece the mitre zone touches is kept), a lap of RUSTIC.minLap off the course beside it in a band of several
 * rows (no level jitter since settings-overlap: lengths only). Absent / 0 = today's frame, byte-identical (pins taken on the base,
 * origin/bricks-regroup f4380e22, before the change). Motif bands (fixed geometry), alternating bonds, area bands and quoin
 * presets keep their lay; the row is hidden on a preset where no band takes it (library.js frameTakesUnevenLengths).
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { pascalLike, layBoard, layDigest } from './brick-legacy-board-helpers.js';
import { RUSTIC, FRAME_PRESETS, frameTakesUnevenLengths, bandTakesUnevenLengths } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { unevenRunSpans } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/piece-plan.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { frameBandsOf, brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { boardPrimitives } from './brick-legacy-board-helpers.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { polygonIntersection, signedArea } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

// a 9 x 12 portrait board, plain rectangle (the board's own outline) and template_2; Red brick (set 1) at each preset's best size
// (general-size, Fred 2027-01-01: the board's ONE size and ONE Uneven lengths; the Wall inside lays at them too)
const settingsFor = (preset, frame) => {
  const s = pascalLike({
    setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, brickSizeIn: FRAME_PRESETS[preset].bestSize || 1.25,
    edgeByElement: { wall: null, frame: null, brush: null }, frameBandPreset: preset, frameBandPatterns: [], seed: 7, pattern: 'stretcher',
    ...(frame === undefined ? {} : { unevenLengths: frame }),
  });
  delete s.sizeByElement;
  return s;
};
/** a digest's frame half (count and hash): the pins below were taken with the Wall at its own 1 1/4 in, the frame at its best size */
const frameHalf = (d) => { const [counts, frame] = d.split(':'); return `${counts.split('/')[0]}:${frame}`; };
const BOARD_RECT = { templateId: null, W: 9, H: 12 };
const BOARD_T2 = { templateId: 'template_2', W: 9, H: 12 };
const editorOf = (W, H) => ({ _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });
const lay = (preset, frame, board = BOARD_RECT, over = {}) => layBoard({ ...settingsFor(preset, frame), ...over }, board);

// pins taken on the base (origin/bricks-regroup f4380e22), before Uneven lengths existed
const PINS = {
  'plain_soldier_1 rect': '244/210:a43730cccabdb7db:ab8b146749bf70aa',
  'three_band rect': '160/103:99852e78367f5d39:61584d0b642a2236',
  'soldier_stretcher template_2': '130/102:1a2de4612d7705ab:4766a21e7fdae265',
  'dentil_corbel rect': '264/120:1bbc575624fc86b1:9dee5f53213866a0',
  'craftsman_apron rect': '260/84:3603da3b37fd6d69:0cf4c1b7159a2691',
  'three_band 0.75 rect': '438/99:18a5bdc8854da5f3:cb2620c234adc2b3', // 0.75 in: all three bands fit 9 x 12 (1.25 drops the inner)
  'plain_soldier_1 template_2': '224/176:899a826eccde57ea:3f5aae97eee8a872',
};
const SIZE_075 = { brickSizeIn: 0.75 };
const CASES = [['plain_soldier_1', BOARD_RECT, 'plain_soldier_1 rect'], ['three_band', BOARD_RECT, 'three_band rect'],
  ['soldier_stretcher', BOARD_T2, 'soldier_stretcher template_2'], ['dentil_corbel', BOARD_RECT, 'dentil_corbel rect'],
  ['craftsman_apron', BOARD_RECT, 'craftsman_apron rect'], ['three_band', BOARD_RECT, 'three_band 0.75 rect', SIZE_075],
  ['plain_soldier_1', BOARD_T2, 'plain_soldier_1 template_2']];

const r5 = (v) => Math.round(v * 1e5) / 1e5;
const key = (b) => JSON.stringify(b.polygon.map((p) => [r5(p.x), r5(p.y)]));
/** an axis-aligned 4-point rectangle: a run's middle piece on the plain board (no mitre cut) */
const isRect = (p) => p.length === 4 && p.every((q, i) => { const n = p[(i + 1) % 4]; return Math.abs(q.x - n.x) < 1e-7 || Math.abs(q.y - n.y) < 1e-7; });
const extent = (p) => { const xs = p.map((q) => q.x), ys = p.map((q) => q.y); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };

describe('Uneven lengths on the Brick frame: absent / 0 = today (saved boards unchanged)', () => {
  for (const [preset, board, name, over] of CASES) {
    it(`${name}: absent and 0 lay the pinned frame`, () => {
      expect(frameHalf(layDigest(lay(preset, undefined, board, over)))).toBe(frameHalf(PINS[name]));
      expect(frameHalf(layDigest(lay(preset, 0, board, over)))).toBe(frameHalf(PINS[name]));
    });
  }
});

describe('Uneven lengths on the Brick frame: the lay', () => {
  for (const r of [0.5, 1]) {
    it(`plain soldier, ${r}: middle pieces uneven within the RUSTIC range, every mitred piece as today, nothing under the floor`, () => {
      const base = lay('plain_soldier_1', 0), uneven = lay('plain_soldier_1', r);
      const baseKeys = new Set(base.frameBricks.map(key));
      // every piece the mitre cut (not a plain rectangle) is exactly today's: corners and mitres unchanged
      const cutNow = uneven.frameBricks.filter((b) => !isRect(b.polygon)).map(key).sort();
      const cutBase = base.frameBricks.filter((b) => !isRect(b.polygon)).map(key).sort();
      expect(cutNow).toEqual(cutBase);
      // a soldier's along-run length is its narrow face: the scaled brick height (its pitch) -- read it off today's lay
      const pitchOf = (b) => { const e = extent(b.polygon); return Math.min(e.w, e.h); };
      const basePitches = base.frameBricks.filter((b) => isRect(b.polygon)).map(pitchOf);
      const pitch = basePitches.sort((a, b) => b - a)[Math.floor(basePitches.length / 2)]; // today's whole piece (the median)
      const lo = pitch * (1 - RUSTIC.lengthSpread * r), hi = pitch * (1 + RUSTIC.lengthSpread * r);
      const changed = uneven.frameBricks.filter((b) => !baseKeys.has(key(b)));
      expect(changed.length).toBeGreaterThan(20);
      const lens = changed.map(pitchOf);
      expect(Math.min(...lens)).toBeGreaterThanOrEqual(lo - 1e-6);
      expect(Math.max(...lens)).toBeLessThanOrEqual(hi + 1e-6);
      expect(Math.max(...lens) - Math.min(...lens)).toBeGreaterThan(0.4 * (hi - lo)); // really uneven
      // no sliver: every frame piece at least the smallest fill fraction (a quarter) of a whole piece's face
      const depth = Math.max(...base.frameBricks.filter((b) => isRect(b.polygon)).map((b) => { const e = extent(b.polygon); return Math.max(e.w, e.h); }));
      const area = (p) => Math.abs(p.reduce((s, q, i) => { const n = p[(i + 1) % p.length]; return s + q.x * n.y - n.x * q.y; }, 0) / 2);
      for (const b of uneven.frameBricks) expect(area(b.polygon)).toBeGreaterThanOrEqual(0.25 * pitch * depth - 1e-6);
      // the same piece count (a run's whole pieces are re-cut, never added or dropped)
      expect(uneven.frameBricks.length).toBe(base.frameBricks.length);
      // the Wall inside (a running bond) takes the same one value (General, Fred 2027-01-01)
      expect(layDigest({ frameBricks: [], bricks: uneven.bricks })).not.toBe(layDigest({ frameBricks: [], bricks: base.bricks }));
    });
  }
  it('three bands: every band uneven, corners kept; deterministic per seed, another seed another pattern', () => {
    const base = lay('three_band', 0, BOARD_RECT, SIZE_075), a = lay('three_band', 1, BOARD_RECT, SIZE_075), b = lay('three_band', 1, BOARD_RECT, SIZE_075);
    expect(layDigest(a)).toBe(layDigest(b));
    expect(layDigest(a)).not.toBe(layDigest(base));
    const cut = (r) => r.frameBricks.filter((p) => !isRect(p.polygon)).map(key).sort();
    expect(cut(a)).toEqual(cut(base));
    const baseKeys = new Set(base.frameBricks.map(key));
    const changedBands = new Set(a.frameBricks.filter((p) => !baseKeys.has(key(p))).map((p) => p.bandIndex));
    expect([...changedBands].sort()).toEqual([0, 1, 2]);
    expect(layDigest(lay('three_band', 1, BOARD_RECT, { ...SIZE_075, seed: 8 }))).not.toBe(layDigest(a));
  });
  it('no level jitter: a re-cut piece keeps the offset its id has at 0 (settings-overlap, Fred 2026-12-29: lengths only)', () => {
    const base = lay('plain_soldier_1', 0), uneven = lay('plain_soldier_1', 1);
    // the same ids (same piece count); a kept piece keeps its offset, a re-cut one moves by at most levelIn on top of its own
    const keys = new Set(base.frameBricks.map(key)), baseOff = new Map(base.frameBricks.map((b) => [b.id, b.heightOffset]));
    let moved = 0;
    for (const b of uneven.frameBricks) {
      const d = b.heightOffset - baseOff.get(b.id);
      if (keys.has(key(b))) { expect(d).toBe(0); continue; }
      expect(d).toBe(0);
      moved++;
    }
    expect(moved).toBeGreaterThan(10); // (re-cut pieces there are: their lengths moved, never their heights)
  });
  it('a preset that cannot take it (dentil + corbel motifs) lays as today even with a value saved from another preset', () => {
    expect(frameHalf(layDigest(lay('dentil_corbel', 1)))).toBe(frameHalf(PINS['dentil_corbel rect']));
  });
  it('the engine itself leaves a fixed-geometry motif band (dentil, corbel table) as laid; only plain bands re-cut', () => {
    const primitives = boardPrimitives(null, 9, 12), s = settingsFor('dentil_corbel', 0), bands = frameBandsOf(s);
    const input = (u) => { const i = brickLayInput(editorOf(9, 12), s, { primitives, bands, templateId: null }); if (u) i.frame = { ...i.frame, unevenLengths: u }; return i; };
    const base = generateBricks(input(0)), uneven = generateBricks(input(1));
    const baseKeys = new Set(base.frameBricks.map(key));
    let replain = 0;
    for (const b of uneven.frameBricks) {
      if (!bandTakesUnevenLengths(bands[b.bandIndex])) expect(baseKeys.has(key(b))).toBe(true);
      else if (!baseKeys.has(key(b))) replain++;
    }
    expect(replain).toBeGreaterThan(5);
  });
  it('a band of several rows (Mixed: Apron, its 2-row stretcher band) keeps the lap off the row beside it', () => {
    const base = lay('craftsman_apron', 0), uneven = lay('craftsman_apron', 1);
    expect(layDigest(uneven)).not.toBe(layDigest(base));
    // the top side's two stretcher rows (band 2): joints along x, rows by y
    const rowsOf = (r) => [0, 1].map((row) => r.frameBricks.filter((b) => b.bandIndex === 2 && b.rowIndex === row && isRect(b.polygon)
      && Math.max(...b.polygon.map((q) => q.y)) < 4).map((b) => Math.min(...b.polygon.map((q) => q.x))).sort((a, b) => a - b));
    const [r0, r1] = rowsOf(uneven);
    expect(r0.length).toBeGreaterThan(3);
    const L = 1.25; // the stretcher's pitch at the preset's best size (1.25 in, Red brick 1:1)
    let close = 0;
    for (const x of r1.slice(1, -1)) if (r0.some((y) => Math.abs(x - y) < RUSTIC.minLap * L - 1e-6)) close++;
    expect(close).toBeLessThanOrEqual(1); // the last joint before the end closer is fixed; every other clears the lap
  });
});

describe('Uneven lengths: the run plan (piece-plan.js unevenRunSpans)', () => {
  const J = 0.034, pitch = 1;
  const spansOf = (lens, s0 = 0) => { let s = s0; return lens.map((l) => { const sp = { sA: s, sB: s + l }; s += l + J; return sp; }); };
  const rand = (k) => [0.9, 0.05, 0.6, 0.3, 0.95, 0.1, 0.5, 0.7, 0.2, 0.8][k % 10];
  it('keeps both end pieces and the run length; the middle pieces in range, at least the floor', () => {
    const spans = spansOf([0.5, 1, 1, 1, 1, 1, 1, 0.8]);
    const before = spans.map((s) => ({ ...s }));
    const varied = unevenRunSpans(spans, { pitch, jointWidth: J, rustic: 1, from: 0.5, to: 100, below: [], rand });
    expect(spans[0]).toEqual(before[0]);
    expect(spans[spans.length - 1]).toEqual(before[before.length - 1]);
    expect([...varied]).toEqual([1, 2, 3, 4, 5, 6]);
    for (let i = 1; i < spans.length - 1; i++) {
      const l = spans[i].sB - spans[i].sA;
      expect(l).toBeGreaterThanOrEqual(1 - RUSTIC.lengthSpread - 1e-9);
      expect(l).toBeLessThanOrEqual(1 + RUSTIC.lengthSpread + 1e-9);
      expect(spans[i].sA - spans[i - 1].sB).toBeCloseTo(J, 9); // every joint the declared width
    }
    expect(new Set(spans.slice(1, -1).map((s) => r5(s.sB - s.sA))).size).toBeGreaterThan(3);
  });
  it('a piece the mitre zone touches (outside [from, to]) never changes', () => {
    const spans = spansOf([1, 1, 1, 1, 1, 1, 1]);
    const before = spans.map((s) => ({ ...s }));
    unevenRunSpans(spans, { pitch, jointWidth: J, rustic: 1, from: before[2].sA, to: before[5].sB, below: [], rand });
    for (const i of [0, 1, 6]) expect(spans[i]).toEqual(before[i]);
  });
  it('the lap: each joint it can move keeps RUSTIC.minLap of a piece off the course beside it', () => {
    const below = spansOf([0.5, 1, 1, 1, 1, 1, 1, 1, 1, 0.5]).slice(0, -1).map((s) => s.sB + J / 2);
    const spans = spansOf([1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    unevenRunSpans(spans, { pitch, jointWidth: J, rustic: 1, from: 0, to: 100, below, rand });
    const joints = spans.slice(1, -2).map((s) => s.sB + J / 2); // the last varied joint is fixed by the end piece
    for (const j of joints) for (const b of below) expect(Math.abs(j - b)).toBeGreaterThanOrEqual(RUSTIC.minLap * pitch - 1e-9);
  });
  it('0 changes nothing; a single middle piece cannot vary (both ends kept)', () => {
    const a = spansOf([1, 1, 1, 1]), a0 = a.map((s) => ({ ...s }));
    expect(unevenRunSpans(a, { pitch, jointWidth: J, rustic: 0, from: 0, to: 100, below: [], rand }).size).toBe(0);
    expect(a).toEqual(a0);
    const b = spansOf([1, 1, 1]), b0 = b.map((s) => ({ ...s }));
    unevenRunSpans(b, { pitch, jointWidth: J, rustic: 1, from: 0, to: 100, below: [], rand });
    expect(b).toEqual(b0);
  });
});

describe('Uneven lengths: which presets take it (one declared rule, library.js)', () => {
  it('the app sends frame.unevenLengths only > 0 and on a preset that takes it (the row\'s own rule)', () => {
    const primitives = boardPrimitives(null, 9, 12);
    const sent = (preset, v) => { const st = settingsFor(preset, v); return brickLayInput(editorOf(9, 12), st, { primitives, bands: frameBandsOf(st), templateId: null }).frame.unevenLengths; };
    expect(sent('plain_soldier_1', 0.5)).toBe(0.5);
    expect(sent('plain_soldier_1', 0)).toBeUndefined();
    expect(sent('plain_soldier_1', undefined)).toBeUndefined();
    expect(sent('dentil_corbel', 0.5)).toBeUndefined();
    expect(sent('plain_soldier_1_quoin', 0.5)).toBeUndefined();
  });
  it('plain soldier / three band yes; dentil, zigzag, diaper, corbel, the arch, a quoin preset, flemish-only no', () => {
    for (const id of ['plain_soldier_1', 'plain_soldier_2', 'three_band', 'single_soldier', 'header_band', 'craftsman_apron', 'english_frame']) expect(frameTakesUnevenLengths(FRAME_PRESETS[id], FRAME_PRESETS[id].arch)).toBe(true);
    for (const id of ['arch_keystone', 'zigzag_band', 'diaper_lattice', 'checker_tile_runner', 'plain_soldier_1_quoin', 'quoin_corners', 'none', 'dentil_corbel', 'crenellated_battlement', 'mixed_bands']) {
      expect(frameTakesUnevenLengths(FRAME_PRESETS[id], FRAME_PRESETS[id].arch)).toBe(false);
    }
    expect(bandTakesUnevenLengths({ pattern: 'stretcher', motif: 'dentil' })).toBe(false);
    expect(bandTakesUnevenLengths({ pattern: 'stretcher', motif: 'corbel_table' })).toBe(false);
    expect(bandTakesUnevenLengths({ pattern: 'flemish' })).toBe(false);
    expect(bandTakesUnevenLengths({ pattern: 'soldier', motif: 'raised' })).toBe(true); // a whole-band relief: lengths free
  });
});

// a sweep at Uneven 1 on real templates: never a new overlap, the same piece count, every re-cut piece a plain 4-sided brick
// (no mitre or clip moved). Default: a fast subset; FRAME_UNEVEN_SWEEP_FULL=1 runs every template x 7x9 / 9x12.
const SWEEP_FULL = process.env.FRAME_UNEVEN_SWEEP_FULL === '1';
const SWEEP_TEMPLATES = SWEEP_FULL ? FRAME_DEFS.templates.map((t) => t.id).filter((k) => /^template_\d+$/.test(k)) : ['template_1', 'template_5', 'template_10', 'template_18'];
const SWEEP_BOARDS = SWEEP_FULL ? [[7, 9], [9, 12]] : [[9, 12]];
const SWEEP_PRESETS = ['plain_soldier_3', 'craftsman_apron', 'plain_stretcher_2'];
const polyArea = (p) => Math.abs(signedArea(p));
function overlapPairs(bricks) {
  const boxes = bricks.map((b) => { const xs = b.polygon.map((q) => q.x), ys = b.polygon.map((q) => q.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  let n = 0;
  for (let i = 0; i < bricks.length; i++) for (let j = i + 1; j < bricks.length; j++) {
    const A = boxes[i], B = boxes[j];
    if (A[2] < B[0] || B[2] < A[0] || A[3] < B[1] || B[3] < A[1]) continue;
    if (polyArea(polygonIntersection(bricks[i].polygon, bricks[j].polygon) || []) > 1e-4) n++;
  }
  return n;
}
describe(`Uneven lengths sweep (${SWEEP_FULL ? 'full' : 'fast set'})`, () => {
  for (const tpl of SWEEP_TEMPLATES) for (const [W, H] of SWEEP_BOARDS) {
    it(`${tpl} ${W}x${H}: no new overlap, same count, re-cut pieces plain`, () => {
      for (const preset of SWEEP_PRESETS) {
        const board = { templateId: tpl, W, H }, over = SIZE_075;
        const base = lay(preset, 0, board, over), uneven = lay(preset, 1, board, over);
        expect(uneven.frameBricks.length, preset).toBe(base.frameBricks.length);
        const baseKeys = new Set(base.frameBricks.map(key));
        for (const b of uneven.frameBricks) if (!baseKeys.has(key(b))) expect(b.polygon.length, preset).toBe(4);
        expect(overlapPairs(uneven.frameBricks), preset).toBeLessThanOrEqual(overlapPairs(base.frameBricks));
      }
    });
  }
});
