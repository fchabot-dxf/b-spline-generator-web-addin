/**
 * frame-bands-abc (owner 2026-12-28: the new Chequer band preset; Herringbone and Basketweave were dropped by the owner):
 * every frame preset that existed BEFORE it lays exactly as before -- frame pieces (polygon, sample, height, relief)
 * and the wall inside them -- through the app's own path (editor-brick-tool.js frameBandsOf -> brickLayInput -> generateBricks)
 * on a saved board (main/app-init.js runMigrations). Pinned on origin/frame-looks-tiles 3e4dc10d, before this branch
 * (PIN=1 re-pins; the preset list is the pinned keys', so a new preset never joins it).
 * Boards: the plain 9x12 portrait board, template_7 (chamfered: 135-degree corners) and template_5 (oval: arcs only).
 */
import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

vi.setConfig({ testTimeout: 10 * HEAVY_TEST_MS });

const PINNED = 'tests/fixtures/frame-bands-abc-pin.json';
const W = 9, H = 12, SIZES = [0.75, 1.25];
const BOARDS = [null, 'template_7', 'template_5'];
const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);

function primitivesOf(templateId) {
  return templateId
    ? buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives)
    : buildRibbonPrimitives([{ type: 'line', p0: { x: 0, y: 0 }, p1: { x: W, y: 0 } }, { type: 'line', p0: { x: W, y: 0 }, p1: { x: W, y: H } },
      { type: 'line', p0: { x: W, y: H }, p1: { x: 0, y: H } }, { type: 'line', p0: { x: 0, y: H }, p1: { x: 0, y: 0 } }]);
}
function digest(templateId, preset, L) {
  const saved = { brickSettings: { frameBandPreset: preset, brickLengthIn: L, seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond' } };
  runMigrations(saved);
  const settings = saved.brickSettings;
  const r = generateBricks(brickLayInput(editor, settings, { primitives: primitivesOf(templateId), bands: frameBandsOf(settings), templateId }));
  // (quoin-corners' `quoinPart`, a tag naming a corner stone's piece, is left out: every other field of all 348 pinned lays
  // matched to the byte with it dropped, measured on batch-1228b -- the tag came with the merge, the lay did not move)
  const frame = [...r.frameBricks, ...(r.archBricks || [])].map(({ quoinPart: _tag, ...b }) => b);
  return `${frame.length}/${r.bricks.length}:${sha(frame)}:${sha(r.bricks)}`;
}

describe('every frame preset that existed before the Chequer band lays exactly as before', () => {
  it.each(BOARDS.map((t) => [t || 'plain']))('%s 9x12, every preset, at 0.75 and 1.25 in', (label) => {
    const templateId = label === 'plain' ? null : label;
    let pinned = {};
    try { pinned = JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { /* first pin */ }
    const own = (k) => k.startsWith(`${label} `);
    const presets = process.env.PIN === '1' ? Object.keys(FRAME_PRESETS) : [...new Set(Object.keys(pinned).filter(own).map((k) => k.slice(label.length + 1).split(' ')[0]))];
    const got = {};
    for (const preset of presets) for (const L of SIZES) got[`${label} ${preset} ${L}`] = digest(templateId, preset, L);
    if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); pinned = { ...pinned, ...got }; }
    expect(Object.keys(got).length).toBeGreaterThan(100);
    for (const k of Object.keys(got)) expect(got[k], k).toBe(pinned[k]);
  });
});
