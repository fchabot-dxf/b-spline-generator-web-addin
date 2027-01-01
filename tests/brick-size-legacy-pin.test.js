/**
 * Per-pattern defaults (Fred 2026-10-11): a board saved with the ONE global brick size and board-wide joint depth /
 * profile lays BYTE-IDENTICAL after the 'brick-size-per-element' migration made them every element's overrides. The
 * digests were taken on the code before the change (PIN=1 on that commit writes them): the same legacy-shaped boards,
 * through the app's own lay input (brickLayInput) and the engine, across sizes x frame presets x element sets.
 * general-size (Fred 2027-01-01, re-pinned): the per-element values now fold into the board's ONE size and joint (the Wall's,
 * else the frame's) -- sets0's Wall takes the frame's 0.05 in joint (it had Red's 0.034 in); 'none arch_keystone sets1' lays the
 * arch at the Wall's 0.75 in (Brick 2's length; it was White rocks' 1.1 in). sets1's other boards lay no wall: unchanged.
 * bricks-ui-cleanup item 10 follow-up (2027-01-01): Missing bricks / Clumping / Crumble top bias are inert at read time; the pins
 * that moved were re-taken after measuring that each equals the old code's lay of the same board with those keys at the new-board
 * values (suppression 0, clumping 0.3, top bias 0.8) -- 32 boards, every one equal.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { brickLayInput, buildRibbonPrimitives, frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { asSavedBeforeRedo } from './brick-legacy-board-helpers.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js';
import { rectToPrimitives } from '../bspline-frame-builder/b-spline-gen/html/core/inset-window.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const FIXTURE = 'tests/fixtures/brick-size-legacy-digests.json';
const editor = { _mW: 7, _mH: 9 };
const SIZES = [null, 0.75, 1.25, 3]; // null = a save from before the size key (laid at scale 1)
const PRESETS = ['single_soldier', 'mixed_bands', 'arch_keystone', 'three_band_quoin'];
const SETS = [{ wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, { wall: 2, frame: 3, brush: 1, raisedBrush: 1 }];
// (+ general-size's board fields, 2027-01-01: a board saved before holds none of them -- a load replaces brickSettings whole)
const SIZE_KEYS = ['brickLengthIn', 'sizeByElement', 'groutDepthByElement', 'groutProfileByElement', 'scale', 'frameBrickLengthIn',
  'brickSizeIn', 'groutWidthIn', 'groutDepthIn', 'unevenLengths'];

/** A board as saved before the change: its settings with the one size + the board-wide joint depth / profile. */
function legacyBoard(size, preset, setIds) {
  const b = asSavedBeforeRedo(JSON.parse(JSON.stringify(P.brickSettings))); // nor the frame redo's keys
  for (const k of SIZE_KEYS) delete b[k];
  Object.assign(b, { seed: 7, suppression: 0.3, pattern: 'stretcher', frameBandPreset: preset, frameBandPatterns: [], setIds,
    windowSurround: { preset: 'none' }, grout: { depthIn: 0.07, profile: 'flush' }, groutByElement: { wall: null, frame: 0.05, brush: null } });
  if (size != null) b.brickLengthIn = size;
  const p = { brickSettings: b };
  runMigrations(p); // on the old code: its own migrations; on this branch: + brick-size-per-element
  return p.brickSettings;
}
const fnv = (str) => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
const geom = (s) => ({ primitives: buildRibbonPrimitives(rectToPrimitives({ x1: 0, y1: 0, x2: 7, y2: 9 })), bands: frameBandsOf(s) });
const digest = (s) => {
  const r = generateBricks(brickLayInput(editor, s, geom(s)));
  return fnv(JSON.stringify([r.bricks, r.frameBricks, r.archBricks || null, r.surroundBricks || null]));
};

describe('a saved board lays byte-identical through the per-element size migration', () => {
  it('sizes x frame presets x element sets: the digests taken before the change', () => {
    const now = {};
    for (const size of SIZES) for (const preset of PRESETS) for (const [i, setIds] of SETS.entries()) {
      now[`${size ?? 'none'} ${preset} sets${i}`] = digest(legacyBoard(size, preset, setIds));
    }
    if (process.env.PIN === '1') { writeFileSync(FIXTURE, JSON.stringify(now, null, 1)); return; }
    const pinned = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    expect(Object.keys(now).length).toBe(SIZES.length * PRESETS.length * SETS.length);
    expect(now).toEqual(pinned);
  }, HEAVY_TEST_MS);
});
