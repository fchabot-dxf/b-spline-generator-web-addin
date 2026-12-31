/**
 * Fred 2026-12-28 ("C Arch head", AGENTS.md rule 3: saved boards must not change): the Arch head preset adds an arch spec
 * (arch-surround.js ARCH_SPECS arch_head) and an open-run option to the band engine (contour-bands.js opts.openRun, the
 * portal's open chain with declared cuts). A SAVED Keystone-arch board -- closed and as a portal, with and without sills --
 * and a plain portal frame re-lay exactly as before: digests taken on the base (origin/batch-1228a 4a610152, PIN_ARCH=1)
 * through the app's own path (runMigrations -> frameBandsOf -> brickLayInput -> generateBricks), as the saved-board pin does.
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

const PINNED = 'tests/fixtures/frame-arch-head-saved-pin.json';
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const round = (pieces) => pieces.map((b) => b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)]));

/** [label, template, W, H, saved brickSettings] -- every row a board saved before Arch head existed */
const BOARDS = [
  ['T2 7x9 keystone 1in', 'template_2', 7, 9, { frameBandPreset: 'arch_keystone', brickLengthIn: 1 }],
  ['T2 9x12 keystone 1in', 'template_2', 9, 12, { frameBandPreset: 'arch_keystone', brickLengthIn: 1 }],
  ['T2 9x12 keystone 0.75in', 'template_2', 9, 12, { frameBandPreset: 'arch_keystone', brickLengthIn: 0.75 }],
  ['T10 7x9 keystone portal 1in', 'template_10', 7, 9, { frameBandPreset: 'arch_keystone', brickLengthIn: 1, frameBottomEdge: false }],
  // (the Keystone portal + sills row is dropped: its arch sill is one stone now on every board -- Fred 2026-12-31, "saved boards, I don't care"; tests/portal-sill-one-stone.test.js)
  ['T2 7x9 plain soldier 2 portal 0.5in', 'template_2', 7, 9, { frameBandPreset: 'plain_soldier_2', brickLengthIn: 0.5, frameBottomEdge: false }],
  ['T13 7x9 plain stretcher 1 portal + sills 0.5in', 'template_13', 7, 9, { frameBandPreset: 'plain_stretcher_1', brickLengthIn: 0.5, frameBottomEdge: false, frameSills: true }],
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

describe('Arch head: a saved Keystone-arch board (and a portal frame) re-lays exactly as on the base', () => {
  const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
  const got = {};
  it.each(BOARDS)('%s', (label, templateId, W, H, over) => {
    got[label] = digest(templateId, W, H, over);
    if (process.env.PIN_ARCH === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
    expect(pinned[label], `${label}: pinned on the base`).toBeTruthy();
    expect(got[label]).toBe(pinned[label]);
  });
});
