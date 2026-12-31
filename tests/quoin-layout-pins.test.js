/**
 * MIGRATIONS 'quoin-layout' (Fred 2026-12-30: the owner accepts the corner layout fix and Long & short's new size on saved
 * boards -- an override of AGENTS.md rule 3, as 'carve-follows-height'; it covers every chain type). SAVED boards (pascalLike,
 * opened through runMigrations), never the owner's file; digests in tests/fixtures/quoin-layout-pins.json, every
 * '... before' and every unchanged board captured on origin/main 0e102f18 (after quoin-one-level) (PIN=1 re-pins the current values only):
 *  - CHANGED, by the declared fix: a Corners pick with a chain (Long & short -- its new declared size -- and Rusticated:
 *    mirror-matched stones, one count capped per side) and a stone on a band of 2+ rows (no L strip). Each differs from its
 *    origin/main lay and is re-pinned;
 *  - UNCHANGED: no Corners pick, a chainless pick on a one-row band, a saved board's legacy L-wrap quoin (MIGRATIONS
 *    'quoin-picker'), the arch's own corner stones.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { pascalLike, layBoard, layDigest } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/quoin-layout-pins.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const T10 = { templateId: 'template_10', W: 10, H: 14 }, RECT = { templateId: null, W: 9, H: 12 };
const saved = (preset, over = {}) => {
  const size = FRAME_PRESETS[preset] ? FRAME_PRESETS[preset].bestSize || 1.25 : 1.25;
  const p = { brickSettings: pascalLike({ frameBandPreset: preset, frameBandPatterns: [], pattern: 'none', reliefIn: 0.125, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
    sizeByElement: { wall: 0.75, frame: size, brush: 0.75 }, ...over }) };
  runMigrations(p);
  return p.brickSettings;
};
const CHANGED = Object.freeze([
  ['dentil_cornice+long_short T10', 'dentil_cornice', { frameQuoin: { type: 'long_short' } }, T10], // the sheet Fred saw
  ['single_soldier+long_short T10', 'single_soldier', { frameQuoin: 'long_short' }, T10],
  ['dentil_cornice+rusticated T10', 'dentil_cornice', { frameQuoin: 'rusticated' }, T10],
  ['plain_soldier_2+rusticated rect', 'plain_soldier_2', { frameQuoin: 'rusticated' }, RECT],
  ['dentil_cornice+raised T10', 'dentil_cornice', { frameQuoin: { type: 'raised' } }, T10], // no chain: the L strip only
]);
const UNCHANGED = Object.freeze([
  ['dentil_cornice T10', 'dentil_cornice', {}, T10],
  ['single_soldier+raised T10', 'single_soldier', { frameQuoin: { type: 'raised' } }, T10],
  ['single_soldier+plain T10', 'single_soldier', { frameQuoin: { type: 'plain' } }, T10],
  ['quoin_corners (legacy L wrap) rect', 'quoin_corners', {}, RECT],
  ['arch_banded+long_short T10', 'arch_banded', { frameQuoin: { type: 'long_short' } }, T10],
]);

describe("MIGRATIONS 'quoin-layout' is declared and writes nothing (the lay rule and the declared size)", () => {
  it('on the record, never runs on a board', () => {
    const m = MIGRATIONS.find((x) => x.id === 'quoin-layout');
    expect(m).toBeTruthy();
    expect(m.when({ brickSettings: { frameBandPreset: 'dentil_cornice', frameQuoin: 'long_short' } })).toBe(false);
  });
});
describe('a saved board with a chain or a stone on a 2-row band lays the fixed corners (differs from origin/main, re-pinned)', () => {
  for (const [name, preset, over, size] of CHANGED) it(name, () => {
    const digest = layDigest(layBoard(saved(preset, over), size));
    check(`saved ${name}`, digest);
    expect(pinned[`saved ${name} before`]).toBeTruthy();
    expect(digest).not.toBe(pinned[`saved ${name} before`]);
  });
});
describe('a saved board without them lays exactly as on origin/main', () => {
  for (const [name, preset, over, size] of UNCHANGED) it(name, () => check(`saved ${name}`, layDigest(layBoard(saved(preset, over), size))));
});
