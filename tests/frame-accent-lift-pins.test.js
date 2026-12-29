/**
 * frame-accent-lift (Fred 2026-12-29: the raised pieces of a brick frame "should be considered accents, and adjustable"):
 * brickSettings.frameAccentLiftIn ABSENT (every saved board, and a new board until the user changes the row) lays exactly
 * as before -- the raised / recessed pieces one relief-rule step from the plain ones, as each rule always put them. Pinned
 * here on the code BEFORE the field existed (tests/fixtures/frame-accent-lift-pins.json; PIN=1 re-pins): the Banded arch,
 * the Bead arch, the Arch (Keystone), the Dogtooth band, an ornament corner (Rosette) and a raised corner (Long & short on
 * the Cornice dentil, raised + recessed pieces), each on the ratio rule (a new board) and the absolute rule (a saved board).
 * Synthetic boards (template_10 at 10 x 14, Set 1), never the owner's file.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { pascalLike, layBoard, layDigest } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/frame-accent-lift-pins.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
export const PIN_BOARD = { templateId: 'template_10', W: 10, H: 14 };
/** A board on `rule` with `preset` (Set 1 at the preset's best size, Max Height 0.125 in, no wall pattern) + `over`. */
export const pinBoard = (preset, rule, over = {}) => ({
  ...pascalLike({ frameBandPreset: preset, frameBandPatterns: [], pattern: 'none', reliefIn: 0.125, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
    sizeByElement: { wall: 0.75, frame: FRAME_PRESETS[preset].bestSize || 1.25, brush: 0.75 }, ...over }),
  uniformBricks: true, reliefRule: rule,
});
export const PIN_CASES = Object.freeze([
  ['arch_banded', {}],
  ['arch_bead', {}],
  ['arch_keystone', {}],
  ['dogtooth_band', { pattern: 'stretcher' }], // + the wall (its recessed panel, insideRelief): a wall piece never moves
  ['single_soldier+rosette', { frameBandPreset: 'single_soldier', frameQuoin: { type: 'rosette' } }],
  ['dentil_cornice+long_short', { frameBandPreset: 'dentil_cornice', frameQuoin: { type: 'long_short' } }],
]);
const presetOf = (name, over) => over.frameBandPreset || name;

describe('Accent lift absent: every pinned board lays as before', () => {
  for (const [name, over] of PIN_CASES) {
    for (const rule of ['ratio', 'absolute']) {
      it(`${name} on ${rule}`, () => {
        const s = pinBoard(presetOf(name, over), rule, over);
        expect(s.frameAccentLiftIn).toBeUndefined();
        check(`${name} ${rule}`, layDigest(layBoard(s, PIN_BOARD)));
      });
    }
  }
});
