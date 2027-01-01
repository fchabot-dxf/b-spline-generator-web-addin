/**
 * brick-turned-units (owner 2026-12-28): the per-brick TOP PROFILE (turned / bullnose), the Dogtooth and Bullnose frame
 * presets and the Diamond dogtooth panel accent are NEW entries only -- every frame preset and every Wall accent that
 * existed before lays and carves EXACTLY as before (AGENTS.md section 3). Pinned against digests taken on the code BEFORE
 * the change (origin/frame-looks-tiles 3e4dc10d): tests/fixtures/brick-turned-units-pins.json. PIN=1 re-pins.
 *  - every frame preset on a new board (core/state.js DEFAULT: ratio relief, stand heights) at its best size, on the 9x12
 *    rectangle and on template_1 (hourglass) 9x12: the lay (frame + wall pieces, relief, offsets)
 *  - every Wall accent on a new board's stretcher wall: the lay and the height mask
 *  - three frames' height masks (a raised flat-top motif, a plain band, a quoin preset), new board and saved (legacy) board
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => (x, y) => Math.sin(x * 37.1) * Math.cos(y * 41.3)),
}));

import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { ACCENT_PRESETS, PATTERN_ACCENT_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
import { BRICK_GEN_ATTR, brickDepth } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { layBoard, layDigest, pascalLike } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/brick-turned-units-pins.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
/** the ids this change adds (laid by their own tests, never pinned here) */
const NEW_FRAME_PRESETS = ['dogtooth_band', 'bullnose_band'];
/** the arch presets laid on branches this fixture's base never had (frame-arch-head, arch-types-2): each pinned by its own
 *  saved-board test (frame-arch-head-saved-pin, frame-arch-types-2-saved-pin), not here */
const LATER_ARCH_PRESETS = ['arch_head', 'arch_alt', 'arch_gauged', 'arch_banded', 'arch_stepped', 'arch_bead'];
const NEW_ACCENTS = ['dogtoothPanel'];
/** the ids other branches of the same batch add (absent when these digests were taken; each laid and pinned by its own
 *  tests): frame-bands-abc's Chequer band (tests/frame-chequer-band.test.js), wall-banded-fan's Zigzag band accent
 *  (tests/wall-presets.test.js), diamond-band's Diamond band accent (tests/diamond-band-pins.test.js), arch-types-2's Arch head + its four variants (tests/frame-arch-head-saved-pin.test.js,
 *  tests/frame-arch-types-2-saved-pin.test.js), ornament-tiles' Ornamental band family (tests/ornament-frame-band.test.js,
 *  tests/ornament-fit.test.js) */
const OTHER_BRANCH_FRAME_PRESETS = ['chequer_band', ...LATER_ARCH_PRESETS,
  'ornamental_band', 'ornamental_band_bold', 'ornamental_band_beveled',
  // arch-frame-rule's all-around frames (Fred 2026-12-29; pinned by tests/frame-arch-all-around-pins.test.js)
  'arch_keystone_all', 'arch_head_all', 'arch_alt_all', 'arch_gauged_all', 'arch_banded_all', 'arch_stepped_all', 'arch_bead_all'];
const OTHER_BRANCH_ACCENTS = ['zigzagBand', 'diamondBand'];
const clone = (o) => JSON.parse(JSON.stringify(o));
const newBoard = (over = {}) => ({ ...clone(DEFAULT.brickSettings), setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, ...over });
// settings-overlap: a saved board opens through MIGRATIONS 'one-accent-lift' -- its accent's own levelIn (0.0625 here) becomes
// the ONE Accent lift (accentLiftIn), which the mask reads; the old field is gone. Same carve as before (the pins hold).
const opened = (s) => { MIGRATIONS.find((m) => m.id === 'one-accent-lift').apply({ brickSettings: s }); return s; };
const savedBoard = (over = {}) => { const p = { brickSettings: pascalLike({ setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, sizeByElement: { wall: null, frame: null, brush: null }, edgeByElement: { wall: null, frame: null, brush: null }, ...over }) }; runMigrations(p); return p.brickSettings; };
const W = 9, H = 12;

let roots = [];
afterEach(() => { roots.forEach((r) => r.remove()); roots = []; });
/** the laid pieces drawn as drawBrick draws them (the attributes the height mask reads) */
function drawn(s, r) {
  const root = document.createElement('div');
  const laid = [...r.bricks.map((b) => ['wall', b]), ...r.frameBricks.map((b) => ['frame', b])];
  laid.forEach(([kind, b], k) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    for (const [a, v] of [['data-layer', 'L'], [BRICK_GEN_ATTR, '1'], ['data-brick', kind], ['data-brick-set', '1'], ['data-brick-seed', '1'],
      ['data-brick-id', String(b.id)], ['data-brick-height-offset', String(b.heightOffset || 0)], ['data-brick-sample', b.sampleId || '']]) poly.setAttribute(a, v);
    if (b.topFlat) poly.setAttribute('data-brick-top-flat', '1');
    if (b.joinRaised) poly.setAttribute('data-brick-join-raised', '1');
    root.appendChild(poly);
  });
  document.body.appendChild(root);
  roots.push(root);
  return { _sketchLayer: { node: root } };
}
async function maskDigest(s, r) {
  const m = await rasterizeBrickHeightMask(drawn(s, r), { id: 'L', depth: brickDepth(s) }, 91, 121, W, H, brickMaskOptions(s));
  return createHash('sha1').update(Buffer.from(Float32Array.from(m.body, (v) => Math.round(v * 1e6) / 1e6).buffer)).digest('hex').slice(0, 16);
}

// general-size (Fred 2027-01-01): the board's ONE brick size -- a preset's bestSize no longer sizes the frame beside a laid Wall, so
// each preset is laid with the board at its best size (brickSizeIn) and held to the pinned FRAME half (count + hash) of the
// digest: the Wall inside now lays at that size too (its half was taken at 1 1/4 in)
const atBestSize = (id, over = {}) => newBoard({ frameBandPreset: id, brickSizeIn: FRAME_PRESETS[id].bestSize || 1.25, ...over });
const frameHalf = (d) => { const [counts, frame] = String(d).split(':'); return `${counts.split('/')[0]}:${frame}`; };
describe('every frame preset from before lays exactly as before (new board, best size)', () => {
  const ids = Object.keys(FRAME_PRESETS).filter((id) => !NEW_FRAME_PRESETS.includes(id) && !OTHER_BRANCH_FRAME_PRESETS.includes(id) && !LATER_ARCH_PRESETS.includes(id));
  it.each([['rect', null], ['template_1', 'template_1']])('%s 9x12', (name, templateId) => {
    for (const id of ids) {
      const key = `frame ${name} ${id}`, d = layDigest(layBoard(atBestSize(id), { templateId, W, H }));
      // (PIN=1 re-pins a key only where its frame half moved: measured, template_1's plain_soldier_3(_quoin) --
      // two inner pieces the Wall's bricks trim, identical to the base's lay with its Wall at that size)
      if (process.env.PIN === '1' && frameHalf(d) !== frameHalf(pinned[key])) { check(key, d); continue; }
      expect(pinned[key], key).toBeTruthy();
      expect(frameHalf(d), key).toBe(frameHalf(pinned[key]));
    }
  });
});

describe('every Wall accent from before lays and carves exactly as before', () => {
  const ids = [...new Set([...ACCENT_PRESETS, ...Object.values(PATTERN_ACCENT_PRESETS).flat()].map((p) => p.id))].filter((id) => !NEW_ACCENTS.includes(id) && !OTHER_BRANCH_ACCENTS.includes(id));
  it('the stretcher wall with each accent: lay + mask', async () => {
    for (const id of ids) {
      const s = opened(newBoard({ frameBandPreset: 'none', accent: { preset: id, levelIn: 0.0625, clicks: [] } }));
      const r = layBoard(s, { templateId: null, W, H });
      check(`accent ${id} lay`, layDigest(r));
      check(`accent ${id} mask`, await maskDigest(s, r));
    }
  });
});

describe('frame height masks from before carve exactly as before', () => {
  it.each(['zigzag_band', 'english_frame', 'plain_soldier_2_quoin', 'crenellated_battlement'])('%s, new and saved board', async (id) => {
    const n = atBestSize(id); // (general-size: the board at the preset's best size, the Wall too -- re-pinned where that moved it)
    check(`mask new ${id}`, await maskDigest(n, layBoard(n, { templateId: null, W, H })));
    const sv = savedBoard({ frameBandPreset: id, frameBandPatterns: [] });
    check(`mask saved ${id}`, await maskDigest(sv, layBoard(sv, { templateId: null, W, H })));
  });
});
