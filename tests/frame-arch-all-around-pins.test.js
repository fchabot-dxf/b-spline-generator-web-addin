/**
 * Fred 2026-12-29 (all-around brick frames; AGENTS.md rule 3: saved boards must not change): the all-around frames are NEW
 * presets beside the arches -- every existing arch type stays exactly as it was. Pinned here: each existing arch preset x
 * Bottom edge On / Off, with no Corners pick and with one, on two template_2 boards. Digests taken on the base before the
 * change through the app's own path (runMigrations -> frameBandsOf -> brickLayInput -> generateBricks), as the saved-board
 * pins do. Re-captured 2026-12-30 on origin/batch-1229b-fix ae8fea5c (the base with the new-brick-heights migration, WITHOUT
 * the all-around change; PIN_ALL_AROUND=1 in a scratch worktree): only heightOffset moved vs the first capture (014d9e52 +
 * arch-types-2 1a22e005 + ornament-tiles 03d1a215), every polygon identical. The new presets' pins were re-taken on the
 * merged batch-1229c code for the same reason (heightOffset only).
 * ornament-families (2026-12-31): both files re-taken -- a stone's quoinLook no longer carries the retired Corners motif key
 * ("motif":"bold_rosette", read only by a Motif face); MEASURED: with that key put back every digest here matched the old pins.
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

const PINNED = 'tests/fixtures/frame-arch-all-around-pins.json';
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const round = (pieces) => pieces.map((b) => [b.part || '', b.setId ?? '', +(b.heightOffset || 0).toFixed(5), b.relief || '', b.quoinLook ? JSON.stringify(b.quoinLook) : '',
  b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)])]);

/** every arch preset that existed before the all-around frames */
const ARCHES = ['arch_keystone', 'arch_head', 'arch_alt', 'arch_gauged', 'arch_banded', 'arch_stepped', 'arch_bead'];
/** [board, W, H] at 1 in bricks; the Keystone arch does not fit template_2 4x6 (archTooNarrow at 1, 0.75 and 0.5 in, MEASURED):
 *  its small board is 7x9 */
const sizesFor = (preset) => (preset.startsWith('arch_keystone') ? [['7x9', 7, 9], ['9x12', 9, 12]] : [['4x6', 4, 6], ['9x12', 9, 12]]);
const CORNERS = [['no corners', null], ['rusticated corners', { type: 'rusticated' }]];
const boardsOf = (presets) => presets.flatMap((preset) => sizesFor(preset).flatMap(([sz, W, H]) => [true, false].flatMap((edge) => CORNERS.map(([cl, q]) => [
  `T2 ${sz} ${preset} edge ${edge ? 'on' : 'off'} ${cl}`, 'template_2', W, H,
  { frameBandPreset: preset, brickLengthIn: 1, ...(edge ? {} : { frameBottomEdge: false }), ...(q ? { frameQuoin: q } : {}) }]))));
const BOARDS = boardsOf(ARCHES);
/** the seven all-around presets this change adds (library.js ALL_AROUND_ARCHES): pinned as built (PIN_ALL_AROUND_NEW=1, sha
 *  in the fixture's commit), the same boards as their arches -- any later change to how they lay shows here */
const PINNED_NEW = 'tests/fixtures/frame-arch-all-around-new-pins.json';
const NEW_BOARDS = boardsOf(ARCHES.map((id) => `${id}_all`));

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

describe('all-around frames: every existing arch type lays exactly as on the base', () => {
  const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
  const got = {};
  it.each(BOARDS)('%s', (label, templateId, W, H, over) => {
    got[label] = digest(templateId, W, H, over);
    if (process.env.PIN_ALL_AROUND === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
    expect(pinned[label], `${label}: pinned on the base`).toBeTruthy();
    expect(got[label]).toBe(pinned[label]);
  });
  it('every pinned board laid its arch (no fit note): the pins are real arches, not empty frames', () => {
    const pins = JSON.parse(readFileSync(PINNED, 'utf8'));
    expect(Object.keys(pins).length).toBe(BOARDS.length);
    const unfit = Object.entries(pins).filter(([, v]) => v.split(':')[4] !== '-').map(([k]) => k);
    expect(unfit).toEqual([]);
  });
});

describe('all-around frames: the seven new presets lay as built', () => {
  const pinned = (() => { try { return JSON.parse(readFileSync(PINNED_NEW, 'utf8')); } catch (_) { return {}; } })();
  const got = {};
  it.each(NEW_BOARDS)('%s', (label, templateId, W, H, over) => {
    got[label] = digest(templateId, W, H, over);
    if (process.env.PIN_ALL_AROUND_NEW === '1') { writeFileSync(PINNED_NEW, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
    expect(pinned[label], `${label}: pinned as built`).toBeTruthy();
    expect(got[label]).toBe(pinned[label]);
  });
  it('every new pin laid its arch (no fit note)', () => {
    const pins = JSON.parse(readFileSync(PINNED_NEW, 'utf8'));
    expect(Object.keys(pins).length).toBe(NEW_BOARDS.length);
    expect(Object.entries(pins).filter(([, v]) => v.split(':')[4] !== '-').map(([k]) => k)).toEqual([]);
  });
});
