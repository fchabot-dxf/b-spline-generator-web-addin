/**
 * Ornamental tiles phase 1 (Fred 2026-12-28) must not move a saved board (AGENTS.md section 3): every new field is optional
 * (a BAND_MOTIFS slot's third entry, band.ornamentProfile / ornamentRelief, brickSettings.frameOrnamentProfile /
 * frameOrnamentRelief, the quoin bundle's motifProfile / motifRelief) and absent on every board saved before. Pinned on the
 * code BEFORE the ornaments (origin/quoin-corners; PIN=1 re-pins tests/fixtures/ornament-legacy-pin.json):
 *   - the layDigest of EVERY frame preset that existed then (9x12 portrait, at its best size and at 0.75 in), with no piece
 *     carrying an ornament;
 *   - the height mask (what the 3D carves) of boards with no ornament: a raised-motif frame (Dentil: relief levels), a flat
 *     plateau frame (Zigzag: topFlat + joinRaised) and a Rusticated Corners pick (the quoin face rule ornaments now share).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));

import { layBoard, layDigest, pascalLike, sha } from './brick-legacy-board-helpers.js';
import { FRAME_PRESETS, FRAME_PRESET_ALIASES } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { BRICK_GEN_ATTR, BRICK_QUOIN_LOOK_ATTR, BRICK_TOP_FLAT_ATTR, BRICK_JOIN_RAISED_ATTR } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const PINNED = 'tests/fixtures/ornament-legacy-pin.json';
const BOARD = { templateId: null, W: 9, H: 12 };
const pinning = process.env.PIN === '1';
let pinned = {};
try { pinned = JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { /* first pin */ }
const got = {};
const savedBoard = (preset, L, over = {}) => {
  const saved = { brickSettings: pascalLike({ setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPreset: preset, frameBandPatterns: [],
    sizeByElement: { wall: L, frame: L, brush: L }, edgeByElement: { wall: null, frame: null, brush: null }, reliefIn: 0.125, seed: 3, ...over }) };
  runMigrations(saved);
  return saved.brickSettings;
};
const check = (key, value) => {
  got[key] = value;
  if (pinning) { pinned[key] = value; writeFileSync(PINNED, JSON.stringify(pinned, null, 1) + '\n'); }
  expect(value, key).toBe(pinned[key]);
};

describe('every frame preset from before the ornaments lays exactly as before (9x12)', () => {
  // the presets pinned: every id the fixture holds (pinning: every FRAME_PRESETS id the code before declares)
  const ids = pinning ? Object.keys(FRAME_PRESETS) : [...new Set(Object.keys(pinned).filter((k) => k.startsWith('lay ')).map((k) => k.split(' ')[1]))];
  it('the pin holds every preset (none dropped)', () => {
    if (!pinning) expect(ids.length).toBeGreaterThan(55);
    for (const id of ids) expect(FRAME_PRESETS[id] || FRAME_PRESET_ALIASES[id], id).toBeTruthy(); // (a folded id loads through its alias: MIGRATIONS)
  });
  for (const id of ids) {
    it(`${id}: at its best size and 0.75 in, no piece carries an ornament`, () => {
      for (const L of [...new Set([FRAME_PRESETS[FRAME_PRESET_ALIASES[id] ? FRAME_PRESET_ALIASES[id].preset : id].bestSize || 1.25, 0.75])]) {
        const r = layBoard(savedBoard(id, L), BOARD);
        expect([...r.frameBricks, ...(r.archBricks || [])].some((b) => b.ornament)).toBe(false);
        check(`lay ${id} ${L}`, layDigest(r));
      }
    });
  }
});

/** the laid frame drawn as drawBrick writes it, through the app's own height mask */
async function maskHash(r) {
  const root = document.createElement('div');
  [...r.frameBricks, ...(r.archBricks || [])].forEach((b, k) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    for (const [a, v] of [['data-layer', 'L'], [BRICK_GEN_ATTR, '1'], ['data-brick', 'frame'], ['data-brick-set', '1'], ['data-brick-seed', '3'], ['data-brick-id', `p${k}`],
      ['data-brick-height-offset', String(b.heightOffset || 0)]]) poly.setAttribute(a, v);
    if (b.topFlat) poly.setAttribute(BRICK_TOP_FLAT_ATTR, '1');
    if (b.joinRaised) poly.setAttribute(BRICK_JOIN_RAISED_ATTR, '1');
    if (b.quoinLook) poly.setAttribute(BRICK_QUOIN_LOOK_ATTR, JSON.stringify(b.quoinLook));
    root.appendChild(poly);
  });
  document.body.appendChild(root);
  try {
    const m = await rasterizeBrickHeightMask({ _sketchLayer: { node: root } }, { id: 'L', depth: 0.125 }, 181, 241, BOARD.W, BOARD.H);
    return sha(Array.from(m.body, (v) => Math.round(v * 1e6)));
  } finally { root.remove(); }
}

describe('the height mask of a board with no ornament is unchanged', () => {
  for (const [label, preset, over] of [['dentil', 'crenellated_battlement', {}], ['zigzag', 'zigzag_band', {}],
    ['rusticated corners', 'plain_soldier_2', { frameQuoin: 'rusticated' }], ['raised corners', 'plain_soldier_2', { frameQuoin: 'raised' }]]) {
    it(`${label}: the mask's hash`, async () => {
      const r = layBoard(savedBoard(preset, 0.75, over), BOARD);
      check(`mask ${label}`, await maskHash(r));
    });
  }
});
