/**
 * Fred 2026-12-28 (arch types round 2; AGENTS.md rule 3: saved boards must not change): the round-2 arch types add ARCH_SPECS
 * entries and the declared-rows mechanism on the Arch head's stack builder (arch-surround.js rungRows), which C Arch head
 * and the Keystone arch also go through. A SAVED Arch head board and a saved Keystone board re-lay exactly as on the base:
 * digests taken on the base (origin/frame-arch-head, PIN_ARCH2=1) through the app's own path (runMigrations ->
 * frameBandsOf -> brickLayInput -> generateBricks), as the saved-board pins do.
 */
import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const PINNED = 'tests/fixtures/frame-arch-types-2-saved-pin.json';
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const round = (pieces) => pieces.map((b) => [b.part || '', b.setId ?? '', +(b.heightOffset || 0).toFixed(5), b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)])]);

/** [label, template, W, H, saved brickSettings] -- boards saved before the round-2 types existed (every ladder rung of C) */
const BOARDS = [
  ['T2 4x6 arch head 1in', 'template_2', 4, 6, { frameBandPreset: 'arch_head', brickLengthIn: 1 }],
  ['T2 4x6 arch head 0.75in', 'template_2', 4, 6, { frameBandPreset: 'arch_head', brickLengthIn: 0.75 }],
  ['T2 7x9 arch head 1.25in', 'template_2', 7, 9, { frameBandPreset: 'arch_head', brickLengthIn: 1.25 }],
  ['T2 9x12 arch head 1in', 'template_2', 9, 12, { frameBandPreset: 'arch_head', brickLengthIn: 1 }],
  ['T2 9x12 arch head 0.75in', 'template_2', 9, 12, { frameBandPreset: 'arch_head', brickLengthIn: 0.75 }],
  ['T1 4x6 arch head 0.75in', 'template_1', 4, 6, { frameBandPreset: 'arch_head', brickLengthIn: 0.75 }],
  ['T11 7x9 arch head 0.75in', 'template_11', 7, 9, { frameBandPreset: 'arch_head', brickLengthIn: 0.75 }],
  ['T12 7x9 arch head 1.25in', 'template_12', 7, 9, { frameBandPreset: 'arch_head', brickLengthIn: 1.25 }],
  ['T10 7x9 arch head portal 1in', 'template_10', 7, 9, { frameBandPreset: 'arch_head', brickLengthIn: 1, frameBottomEdge: false }],
  ['T2 9x12 keystone 1in', 'template_2', 9, 12, { frameBandPreset: 'arch_keystone', brickLengthIn: 1 }],
  // (the Keystone portal + sills row is dropped: its arch sill is one stone now on every board -- Fred 2026-12-31, "saved boards, I don't care"; tests/portal-sill-one-stone.test.js)
];

function digest(templateId, W, H, over) {
  const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
  const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
  const saved = { brickSettings: { seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond', ...over } };
  runMigrations(saved);
  const settings = saved.brickSettings;
  const r = generateBricks(brickLayInput(editor, settings, { primitives, bands: frameBandsOf(settings, templateId), templateId }));
  const frame = round([...r.frameBricks, ...(r.archBricks || [])]);
  return `${frame.length}/${r.bricks.length}:${sha(frame)}:${sha(round(r.bricks))}:${r.archStep ?? '-'}:${r.archFit ?? '-'}`;
}

describe('arch types round 2: a saved Arch head / Keystone board re-lays exactly as on the base', () => {
  const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
  const got = {};
  it.each(BOARDS)('%s', (label, templateId, W, H, over) => {
    got[label] = digest(templateId, W, H, over);
    if (process.env.PIN_ARCH2 === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
    expect(pinned[label], `${label}: pinned on the base`).toBeTruthy();
    expect(got[label]).toBe(pinned[label]);
  });
  it('the pins cover every rung of C\'s ladder (0, 1 and 2)', () => {
    const pins = JSON.parse(readFileSync(PINNED, 'utf8'));
    const steps = new Set(Object.entries(pins).filter(([k]) => k.includes('arch head')).map(([, v]) => v.split(':')[3]));
    expect([...steps].sort()).toEqual(['0', '1', '2']);
  });
});
