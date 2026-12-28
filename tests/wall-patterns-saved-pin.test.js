/**
 * Wall presets (Fred 2026-12-28: B Banded running bond, C European fan, accent E Zigzag band): the new entries are ADDED
 * to BRICK_PATTERNS / ACCENT_PRESETS / PATTERN_ACCENT_PRESETS only. A saved board lays, carves and looks as before:
 * every pattern and every accent preset that existed before the change, laid through the app's own path
 * (core/state.js DEFAULT.brickSettings -> brickLayInput -> generateBricks -> accentedBrickIndices) on a 9 x 12 portrait
 * board at 0.75 and 1 in, against digests taken on origin/batch-1228a 4a610152 BEFORE the change
 * (WALL_PIN=1 writes them). A key in the fixture whose pattern / preset is gone fails too.
 */
import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { BRICK_PATTERNS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { ACCENT_PRESETS, PATTERN_ACCENT_PRESETS, accentedBrickIndices, accentPresetById } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const PINNED = 'tests/fixtures/wall-patterns-saved.json';
const W = 9, H = 12, SIZES = [0.75, 1];
const editor = { _mW: W, _mH: H };
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const r6 = (p) => p.map((q) => [+q.x.toFixed(6), +q.y.toFixed(6)]);
const settingsFor = (pattern, L, accent) => ({ ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), pattern, brickLengthIn: L, seed: 1,
  sizeByElement: { wall: L, frame: null, brush: null }, ...(accent ? { accent: { preset: accent, levelIn: 0.0625, clicks: [] } } : {}) });
const lay = (pattern, L) => generateBricks(brickLayInput(editor, settingsFor(pattern, L), null)).bricks;
const wallDigest = (bricks) => `${bricks.length}:${sha(bricks.map((b) => [b.id, b.pieceId, b.sampleId, b.flip, +(b.heightOffset || 0).toFixed(9), r6(b.polygon)]))}`;
const accentDigest = (bricks, id) => { const s = [...accentedBrickIndices(bricks, { preset: id, levelIn: 0.0625, clicks: [] }, { seed: 1 })].sort((a, b) => a - b); return `${s.length}:${sha(s)}`; };

// the accent presets a board can hold: the general list + every pattern's own list (each laid on its own pattern;
// the general ones on Stretcher, the default wall)
const accentCases = () => [
  ...ACCENT_PRESETS.map((p) => ['stretcher', p.id]),
  ...Object.entries(PATTERN_ACCENT_PRESETS).flatMap(([pat, list]) => list.map((p) => [BRICK_PATTERNS[pat] ? pat : 'square_grid', p.id])),
];

function measure() {
  const got = {};
  for (const pattern of Object.keys(BRICK_PATTERNS)) for (const L of SIZES) got[`wall ${pattern} ${L}`] = wallDigest(lay(pattern, L));
  const laid = new Map();
  for (const [pattern, id] of accentCases()) {
    if (!laid.has(pattern)) laid.set(pattern, lay(pattern, 0.75));
    got[`accent ${pattern} ${id}`] = accentDigest(laid.get(pattern), id);
  }
  return got;
}

describe('a saved board lays as before: every pre-existing wall pattern and accent preset, byte for byte', () => {
  it('9x12 portrait, 0.75 and 1 in: the pinned digests', () => {
    const got = measure();
    if (process.env.WALL_PIN === '1') { writeFileSync(PINNED, JSON.stringify(got, null, 1) + '\n'); return; }
    const pinned = JSON.parse(readFileSync(PINNED, 'utf8'));
    expect(Object.keys(pinned).length).toBeGreaterThan(100);
    for (const [k, v] of Object.entries(pinned)) {
      const [kind, pattern, idOrL] = k.split(' ');
      expect(BRICK_PATTERNS[pattern], `${k}: the pattern still exists`).toBeTruthy();
      if (kind === 'accent') expect(accentPresetById(idOrL), `${k}: the accent preset still exists`).toBeTruthy();
      expect(got[k], k).toBe(v);
    }
  });
});
