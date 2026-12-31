/**
 * Concentric wall (Fred 2026-12-28): a NEW pattern only -- a saved board lays exactly as before (AGENTS.md section 3). The
 * change touches the shared frame machinery (contour-bands.js opts.startDepthIn, primitive-ribbon.js's run rule), both
 * absent unless the wall is Concentric. Pinned through the app's own path (frameBandsOf -> brickLayInput -> generateBricks)
 * against digests taken on origin/batch-1228a 4a610152 (PIN=1 writes tests/fixtures/wall-concentric-saved-boards.json):
 * every wall pattern that existed then on the 9 x 12 boards the concentric shots use (rectangle, T16, T1, T6) under a
 * Soldier frame, and every frame preset on T1 and T6 (the existing frame pin covers the arched family and the plain board).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { boardPrimitives, layDigest } from './brick-legacy-board-helpers.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { BRICK_PATTERNS, FRAME_PRESETS, FRAME_PRESET_ALIASES } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { brickLayInput, frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS * 6 });

const PINNED = 'tests/fixtures/wall-concentric-saved-boards.json';
const W = 9, H = 12;
const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
const BOARDS = [['rectangle', null], ['T16', 'template_16'], ['T1', 'template_1'], ['T6', 'template_6']];

function digest(templateId, pattern, pinnedPreset) {
  // a pinned id folded into another (Fred 2026-12-31, FRAME_PRESET_ALIASES): the kept id at its Bands count -- the same bands
  const alias = FRAME_PRESET_ALIASES[pinnedPreset], preset = alias ? alias.preset : pinnedPreset;
  const settings = { frameBandPreset: preset, ...(alias ? { frameBandCount: alias.bandCount } : {}), sizeByElement: { wall: 1, frame: 1, brush: 1 }, brickLengthIn: 1, seed: 3, suppression: 0.1, clumping: 0.3, pattern, setIds: { wall: 1, frame: 1 } };
  const geom = { primitives: boardPrimitives(templateId, W, H), bands: frameBandsOf(settings), templateId };
  return layDigest(generateBricks(brickLayInput(editor, settings, geom)));
}
const readPinned = () => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } };
const check = (got) => {
  let pinned = readPinned();
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); pinned = { ...pinned, ...got }; }
  expect(Object.keys(got).length).toBeGreaterThan(10);
  for (const k of Object.keys(got)) expect(got[k], k).toBe(pinned[k]);
};

describe('a saved board lays exactly as before Concentric', () => {
  it.each(BOARDS)('%s 9x12: every wall pattern that existed, Soldier frame', (label, templateId) => {
    const pinned = readPinned();
    const patterns = process.env.PIN === '1'
      ? Object.keys(BRICK_PATTERNS).filter((p) => BRICK_PATTERNS[p].kind !== 'rings')
      : [...new Set(Object.keys(pinned).filter((k) => k.startsWith(`${label} wall `)).map((k) => k.split(' ')[2]))];
    const got = {};
    for (const p of patterns) got[`${label} wall ${p}`] = digest(templateId, p, 'single_soldier');
    check(got);
  });
  it.each([['T1', 'template_1'], ['T6', 'template_6']])('%s 9x12: every frame preset that existed, Stretcher wall', (label, templateId) => {
    const pinned = readPinned();
    const presets = process.env.PIN === '1' ? Object.keys(FRAME_PRESETS)
      : [...new Set(Object.keys(pinned).filter((k) => k.startsWith(`${label} frame `)).map((k) => k.split(' ')[2]))];
    const got = {};
    for (const p of presets) got[`${label} frame ${p}`] = digest(templateId, 'stretcher', p);
    check(got);
  });
});
