/**
 * Brick frame redo (Fred 2026-12-26, "Build it": one brick kind, one height on NEW boards). brickSettings.uniformBricks
 * (core/state.js DEFAULT true): the resolved set (editor-brick-tool.js resolvedSetFor, library.js uniformSet) lays every
 * base brick with no height jitter and no odd samples, and the height mask (opts.uniform) carves no random chips. A
 * SAVED board has no key (a load replaces brickSettings whole): main/app-init.js MIGRATIONS 'brick-uniform-legacy' writes
 * false, then 'new-brick-heights' (Fred 2026-12-29, "Tout seuls a l'ouverture": the owner's override of AGENTS.md rule 3) moves
 * it onto one kind -- no jitter, no odd samples, no random chips. PIN=1 re-pins tests/fixtures/brick-uniform-legacy.json
 * (taken on the code before the redo; the saved-board pins re-pinned on frame-accent-lift for the new heights).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));

import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as tool from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { pascalLike, layBoard, layDigest } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/brick-uniform-legacy.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const saved = (over) => { const p = { brickSettings: pascalLike(over) }; runMigrations(p); return p.brickSettings; };
const clone = (o) => JSON.parse(JSON.stringify(o));
const ODD = new Set(['rw_44', 'rw_45', 'rw_46', 'rw_47']); // Set 1's declared odd samples (library.js BRICK_SETS[0])

describe('a saved board (no uniformBricks key) opens as one kind (MIGRATIONS new-brick-heights)', () => {
  it('Pascal-like board: the frame and wall lay as pinned (polygons, samples, heights)', () => {
    const s = saved();
    check('pascal T2 4x6', layDigest(layBoard(s)));
    expect(s.uniformBricks).toBe(true); // 'brick-uniform-legacy' false, then 'new-brick-heights'
  });
  it('the same board on Set 1 (odd samples declared): every sample id as pinned, none odd', () => {
    const s = saved({ setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 } });
    const r = layBoard(s);
    check('set1 samples', [...r.frameBricks, ...r.bricks].map((b) => b.sampleId).join(','));
    expect([...r.frameBricks, ...r.bricks].filter((b) => ODD.has(b.sampleId))).toEqual([]);
    check('set1 T2 4x6', layDigest(r));
  });
});

describe('a NEW board lays one kind, one height', () => {
  it('every base piece has height offset 0 and no odd sample, on the frame and the wall', () => {
    const s = clone(DEFAULT.brickSettings);
    expect(s.uniformBricks).toBe(true);
    const r = layBoard(s, { templateId: null, W: 7, H: 9 });
    const pieces = [...r.frameBricks, ...r.bricks];
    expect(pieces.length).toBeGreaterThan(50);
    expect(pieces.filter((b) => (b.heightOffset || 0) !== 0)).toEqual([]);
    // Set 1 declares odd samples (BRICK_SETS[0].oddSampleRate): none is drawn
    const s1 = { ...s, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 } };
    const r1 = layBoard(s1, { templateId: null, W: 7, H: 9 });
    expect([...r1.frameBricks, ...r1.bricks].filter((b) => ODD.has(b.sampleId))).toEqual([]);
    expect([...layBoard({ ...s1, uniformBricks: false }, { templateId: null, W: 7, H: 9 }).bricks].some((b) => ODD.has(b.sampleId))).toBe(true);
  });
  it('the resolved set: jitter, odd samples and chips 0 (crown, edge and photo detail kept)', () => {
    const on = tool.resolvedSetFor(tool.elementSettings({ ...clone(DEFAULT.brickSettings), setIds: { wall: 1, frame: 1, brush: 1 } }, 'wall'));
    const off = tool.resolvedSetFor(tool.elementSettings({ ...clone(DEFAULT.brickSettings), uniformBricks: false, setIds: { wall: 1, frame: 1, brush: 1 } }, 'wall'));
    expect([on.heightJitterIn, on.oddSampleRate, on.heightProfile.chipRate]).toEqual([0, 0, 0]);
    expect(off.heightJitterIn).toBeGreaterThan(0);
    expect(off.heightProfile.chipRate).toBeGreaterThan(0);
    expect(on.heightProfile.crown).toBe(off.heightProfile.crown);
    expect(on.heightProfile.edgeRadiusIn).toBe(off.heightProfile.edgeRadiusIn);
    expect(on.heightProfile.surfaceShare).toBe(off.heightProfile.surfaceShare);
  });
  it('the height mask carves no chips with opts.uniform (as a set declaring chipRate 0), and chips without it', async () => {
    const r = layBoard({ ...clone(DEFAULT.brickSettings), setIds: { wall: 1, frame: 1, brush: 1 } }, { templateId: null, W: 7, H: 9 });
    const laid = [...r.bricks.map((b) => ({ b, kind: 'wall' })), ...r.frameBricks.map((b) => ({ b, kind: 'frame' }))];
    const mask = async (opts) => {
      const root = document.createElement('div');
      laid.forEach(({ b, kind }, k) => {
        const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
        for (const [a, v] of [['data-layer', 'L'], [tool.BRICK_GEN_ATTR, '1'], ['data-brick', kind], ['data-brick-set', '1'], ['data-brick-seed', '1'],
          ['data-brick-id', `${kind}${k}`], ['data-brick-height-offset', String(b.heightOffset || 0)]]) poly.setAttribute(a, v);
        root.appendChild(poly);
      });
      document.body.appendChild(root);
      try { return await rasterizeBrickHeightMask({ _sketchLayer: { node: root } }, { id: 'L' }, 141, 181, 7, 9, opts); } finally { root.remove(); }
    };
    const h = (m) => createHash('sha256').update(Buffer.from(m.body.buffer)).digest('hex');
    const uniform = await mask({ uniform: true });
    const noChipStyle = await mask({ surfaceStyle: { id: 'nochip', profileScale: { chipRate: 0 } } });
    const plain = await mask({});
    expect(h(uniform)).toBe(h(noChipStyle));
    expect(h(plain)).not.toBe(h(uniform));
  });
});
