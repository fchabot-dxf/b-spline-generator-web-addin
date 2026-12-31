/**
 * MIGRATIONS 'quoin-one-level' (Fred 2026-12-29 "one Accent lift for everything", confirmed 2026-12-30: the owner's override of
 * AGENTS.md rule 3 for this change): a raised / recessed Corners pick laid on a band piece that already carries a relief level
 * (Cornice dentil's raised pieces) takes the pick's level INSTEAD of adding its 1/8 in on top (core/bricks/contour-bands.js
 * tagQuoinPieces). Pinned on SAVED boards (pascalLike: saved before the new heights, opened through runMigrations -- the ratio
 * rule, one kind, stand), template_10 at 10 x 14, Set 1, never the owner's file (tests/fixtures/quoin-one-level-pins.json;
 * PIN=1 re-pins):
 *  - Cornice dentil + Long & short: its corner stones now stand at the band's raised level (one raised top), the outlines,
 *    samples and counts exactly as on origin/main 3a546dbf (the '... outlines' pin, captured there), and its lay differs from
 *    the one pinned there ('... before': the double raise);
 *  - boards with no raised corner on a raised band lay byte-identical to origin/main 3a546dbf (pins captured there): a raised
 *    corner on a plain band, the dentil band alone / with a flush corner pick, an arch's own corner stones.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { pascalLike, layBoard, layDigest } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/quoin-one-level-pins.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const BOARD = { templateId: 'template_10', W: 10, H: 14 };
/** A board saved before the new heights (no reliefRule / uniformBricks / heightModel keys), opened as the app opens it. */
const savedBoard = (preset, over = {}) => {
  const p = { brickSettings: pascalLike({ frameBandPreset: preset, frameBandPatterns: [], pattern: 'none', reliefIn: 0.125, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
    sizeByElement: { wall: 0.75, frame: FRAME_PRESETS[preset].bestSize || 1.25, brush: 0.75 }, ...over }) };
  runMigrations(p);
  return p.brickSettings;
};
const frameOf = (r) => [...r.frameBricks, ...(r.archBricks || [])];
const r5 = (v) => Math.round(v * 1e5) / 1e5;
/** Outlines, samples, reliefs and counts -- every piece's lay but its height. */
const outlines = (r) => {
  const of = (list) => list.map((b) => [b.polygon.map((q) => [r5(q.x), r5(q.y)]), b.sampleId || null, b.relief || null]);
  const h = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
  return `${frameOf(r).length}/${r.bricks.length}:${h(of(frameOf(r)))}:${h(of(r.bricks))}`;
};
/** Each laid raised piece's top offset (heightOffset), as one sorted set: one value = one raised level. */
const raisedTops = (list) => [...new Set(list.filter((b) => b.relief === 'raised').map((b) => r5(b.heightOffset || 0)))].sort();

describe("MIGRATIONS 'quoin-one-level' is declared and writes nothing (heights only)", () => {
  it('on the record, never runs on a board', () => {
    const m = MIGRATIONS.find((x) => x.id === 'quoin-one-level');
    expect(m).toBeTruthy();
    expect(m.when({ brickSettings: { frameBandPreset: 'dentil_cornice', frameQuoin: { type: 'long_short' } } })).toBe(false);
  });
});

describe('a saved Cornice dentil + Long & short board lays ONE raised level', () => {
  it('its corner stones stand at the band\'s raised level; the outlines as before; the heights re-pinned', () => {
    const s = savedBoard('dentil_cornice', { frameQuoin: { type: 'long_short' } });
    expect([s.reliefRule, s.uniformBricks, s.heightModel]).toEqual(['ratio', true, 'stand']); // (opened on the new heights)
    const r = layBoard(s, BOARD), frame = frameOf(r);
    check('saved dentil_cornice+long_short outlines', outlines(r)); // captured on origin/main 3a546dbf: no outline moves
    const digest = layDigest(r);
    expect(digest).not.toBe(pinned['saved dentil_cornice+long_short before']); // origin/main's lay (the double raise)
    check('saved dentil_cornice+long_short', digest);
    const stones = frame.filter((b) => b.quoinPart), band = frame.filter((b) => !b.quoinPart);
    expect(stones.length).toBeGreaterThan(0);
    expect(raisedTops(band).length).toBe(1);
    expect(raisedTops(stones)).toEqual(raisedTops(band)); // the stones at the band's raised top, not 1/8 in above it
    expect(raisedTops(frame).length).toBe(1);
  });
  it('a RECESSED corner pick there stands at the band\'s recessed level (one level per piece, not recessed + the motif\'s raise)', () => {
    const r = layBoard(savedBoard('dentil_cornice', { frameQuoin: { type: 'raised', relief: 'recessed' } }), BOARD), frame = frameOf(r);
    const rec = (list) => [...new Set(list.filter((b) => b.relief === 'recessed').map((b) => r5(b.heightOffset || 0)))];
    const stones = frame.filter((b) => b.quoinPart), band = frame.filter((b) => !b.quoinPart);
    expect(stones.length).toBeGreaterThan(0);
    expect(rec(stones)).toEqual(rec(band));
  });
});

/* Boards with no raised corner on a raised band: byte-identical to origin/main 3a546dbf (pins captured there). */
const UNCHANGED = Object.freeze([
  ['single_soldier+long_short', 'single_soldier', { frameQuoin: { type: 'long_short' } }], // a raised corner on a plain band
  ['dentil_cornice', 'dentil_cornice', {}], // the raised band, no corner pick
  ['dentil_cornice+plain', 'dentil_cornice', { frameQuoin: { type: 'plain' } }], // a flush corner pick
  ['dentil_cornice+rosette', 'dentil_cornice', { frameQuoin: { type: 'rosette' } }], // an ornament corner (flush)
  ['chicago_dentil+raised', 'chicago_dentil', { frameQuoin: { type: 'raised' } }], // a raised corner whose stones meet no raised piece
  ['arch_banded+long_short', 'arch_banded', { frameQuoin: { type: 'long_short' } }], // an arch's own corner stones (arch-surround.js)
  // (plain_stretcher_2 folded into plain_stretcher_1 x Bands 2, Fred 2026-12-31 -- the same bands: the pin holds)
  ['plain_stretcher_2+recessed', 'plain_stretcher_1', { frameQuoin: { type: 'raised', relief: 'recessed' }, frameBandCount: 2 }],
]);
describe('a saved board without a raised corner on a raised band lays exactly as before', () => {
  for (const [name, preset, over] of UNCHANGED) it(name, () => check(`saved ${name}`, layDigest(layBoard(savedBoard(preset, over), BOARD))));
});
