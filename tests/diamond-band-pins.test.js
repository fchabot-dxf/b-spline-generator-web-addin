/**
 * diamond-band (owner 2026-12-28, "Add bands of diamonds as a setting in any wall that can use horizontal bands"): the
 * Diamond band is a NEW accent entry -- every Wall accent the stretcher family offered before (the Zigzag band and the
 * Diamond dogtooth panel included) lays and carves EXACTLY as before, on the Stretcher and the Banded running bond walls.
 * Digests taken on the code BEFORE the change (diamond-band 56e00ef0, the wall-banded-fan merge):
 * tests/fixtures/diamond-band-pins.json. PIN=1 re-pins.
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
import { encodeTopAxis } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js';
import { accentPresetsForPattern, ACCENT_MARK_ATTR } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
import * as tool from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { layBoard, layDigest } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/diamond-band-pins.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const NEW_ACCENTS = ['diamondBand']; // laid by its own tests (tests/diamond-band.test.js)
const clone = (o) => JSON.parse(JSON.stringify(o));
const newBoard = (over = {}) => ({ ...clone(DEFAULT.brickSettings), setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, ...over });
// settings-overlap: a saved board opens through MIGRATIONS 'one-accent-lift' -- its accent's own levelIn (0.0625 here) becomes
// the ONE Accent lift (accentLiftIn), which the mask reads; the old field is gone. Same carve as before (the pins hold).
const opened = (s) => { MIGRATIONS.find((m) => m.id === 'one-accent-lift').apply({ brickSettings: s }); return s; };
const W = 9, H = 12;
let roots = [];
afterEach(() => { roots.forEach((r) => r.remove()); roots = []; });
function drawn(r) {
  const root = document.createElement('div');
  [...r.bricks.map((b) => ['wall', b]), ...r.frameBricks.map((b) => ['frame', b])].forEach(([kind, b]) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    for (const [a, v] of [['data-layer', 'L'], [tool.BRICK_GEN_ATTR, '1'], ['data-brick', kind], ['data-brick-set', '1'], ['data-brick-seed', '1'],
      ['data-brick-id', String(b.id)], ['data-brick-height-offset', String(b.heightOffset || 0)], ['data-brick-sample', b.sampleId || '']]) poly.setAttribute(a, v);
    if (b.accentMarked !== undefined) poly.setAttribute(ACCENT_MARK_ATTR, b.accentMarked ? '1' : '0');
    if (b.topFlat) poly.setAttribute(tool.BRICK_TOP_FLAT_ATTR, '1');
    if (b.joinRaised) poly.setAttribute(tool.BRICK_JOIN_RAISED_ATTR, '1');
    if (b.top && b.top.profile && b.top.axis) { poly.setAttribute(tool.BRICK_TOP_PROFILE_ATTR, b.top.profile); poly.setAttribute(tool.BRICK_TOP_AXIS_ATTR, encodeTopAxis(b.top.axis)); }
    if (b.top && Number.isFinite(b.top.angleDeg)) poly.setAttribute(tool.BRICK_TOP_ANGLE_ATTR, String(b.top.angleDeg));
    root.appendChild(poly);
  });
  document.body.appendChild(root);
  roots.push(root);
  return { _sketchLayer: { node: root } };
}
async function maskDigest(s, r) {
  const m = await rasterizeBrickHeightMask(drawn(r), { id: 'L', depth: tool.brickDepth(s) }, 91, 121, W, H, brickMaskOptions(s));
  return createHash('sha1').update(Buffer.from(Float32Array.from(m.body, (v) => Math.round(v * 1e6) / 1e6).buffer)).digest('hex').slice(0, 16);
}

describe('every stretcher-family Wall accent from before lays and carves exactly as before', () => {
  it.each(['stretcher', 'banded_running'])('%s wall', async (pattern) => {
    const ids = accentPresetsForPattern(pattern).map((p) => p.id).filter((id) => !NEW_ACCENTS.includes(id));
    expect(ids).toContain('zigzagBand');
    expect(ids).toContain('dogtoothPanel');
    for (const id of ids) {
      const s = opened(newBoard({ frameBandPreset: 'none', pattern, accent: { preset: id, levelIn: 0.0625, clicks: [] } }));
      const r = layBoard(s, { templateId: null, W, H });
      check(`${pattern} ${id} lay`, layDigest(r));
      check(`${pattern} ${id} mask`, await maskDigest(s, r));
    }
  });
});
