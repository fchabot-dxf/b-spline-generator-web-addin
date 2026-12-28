/**
 * Fred 2026-10-14 (advisor): a SAVED board re-lays exactly as before. The wood-frame family commits (d4b2ec1) laid
 * quoin_corners on the arched templates (T10 / T16 / T18 / T19) as a new soldier_quoin arch with no bands -- every saved
 * quoin board there re-laid differently, with no migration and no pin. Pinned here through the app's own path
 * (main/brick-panel.js resolveFrameGeom: frameBandsOf(settings, templateId) -> editor-brick-tool.js brickLayInput ->
 * generateBricks), against digests taken on origin/main 92bccb4 (before those commits): every preset that existed
 * then, on the arched templates + the plain board, at 0.75 and 1.25 in. PIN=1 re-pins (fixtures/frame-preset-saved-boards.json).
 * Re-pinned (seat E, curve-quoin, Fred picked the curved quoin): the 5 quoin presets (quoin_corners + the _quoin variants)
 * on T10 / T16 / T18 only -- 30 of 200 rows; T19, the plain board and every other preset unchanged.
 * Re-pinned (seat E, cell-parts.js, Fred's pick A): the WALL half of T18 / T19 at 1.25 in, every preset -- one piece ADDED (a
 * stretcher the board clip lost whole across a bridge), every piece laid before identical (id, sample, flip, height, polygon).
 * Re-pinned (2026-12-27, arch-engine-determinism): 'no template arch_keystone 1.25' only -- the pin held V8's lay, where
 * the rectangle's sill-block span read as the WHOLE loop (arch-surround.js sub) and the ladder dropped the hood; JavaScriptCore
 * (the owner's iPad) laid the full stack. Now the full stack on every engine: 82 -> 155 arch pieces, the wall 120 -> 80.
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

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const PINNED = 'tests/fixtures/frame-preset-saved-boards.json';
const W = 7, H = 10, SIZES = [0.75, 1.25];
const BOARDS = ['template_10', 'template_16', 'template_18', 'template_19', null]; // the arched family + no template
const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);

function digest(templateId, preset, L) {
  const primitives = templateId
    ? buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives)
    : buildRibbonPrimitives([{ type: 'line', p0: { x: 0, y: 0 }, p1: { x: W, y: 0 } }, { type: 'line', p0: { x: W, y: 0 }, p1: { x: W, y: H } },
      { type: 'line', p0: { x: W, y: H }, p1: { x: 0, y: H } }, { type: 'line', p0: { x: 0, y: H }, p1: { x: 0, y: 0 } }]);
  // a SAVED board loads through the app's migrations (main/app-init.js runMigrations: since 2026-10-11 the one saved size
  // becomes every element's own, 'brick-size-per-element'), as the app reads it
  const saved = { brickSettings: { frameBandPreset: preset, brickLengthIn: L, seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond' } };
  runMigrations(saved);
  const settings = saved.brickSettings;
  // resolveFrameGeom's shape (main/brick-panel.js): the bands for these settings on this template
  const geom = { primitives, bands: frameBandsOf(settings, templateId), templateId };
  const r = generateBricks(brickLayInput(editor, settings, geom));
  const frame = [...r.frameBricks, ...(r.archBricks || [])].map((b) => b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)]));
  return `${frame.length}/${r.bricks.length}:${sha(frame)}:${sha(r.bricks.map((b) => b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)])))}`;
}

describe('a saved frame board re-lays exactly as before the wood-frame family commits', () => {
  it.each(BOARDS.map((t) => [t || 'no template']))('%s, every preset that existed then, at 0.75 and 1.25 in', (label) => {
    const templateId = label === 'no template' ? null : label;
    let pinned = {};
    try { pinned = JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { /* first pin */ }
    const got = {};
    const presets = process.env.PIN === '1' ? Object.keys(FRAME_PRESETS) : [...new Set(Object.keys(pinned).filter((k) => k.startsWith(`${label} `)).map((k) => k.slice(label.length + 1).split(' ')[0]))];
    for (const preset of presets) for (const L of SIZES) got[`${label} ${preset} ${L}`] = digest(templateId, preset, L);
    if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); pinned = { ...pinned, ...got }; }
    expect(Object.keys(got).length).toBeGreaterThan(20);
    for (const k of Object.keys(got)) expect(got[k], k).toBe(pinned[k]);
  });
});

// Brick frame redo (Fred 2026-12-26, "Build it"): the SMALL board the redo's picker is drawn on -- template_2 at 4x6, every
// preset that existed before the redo at 0.4 and 0.5 in (Pascal's frame size and the new presets' best size). Pinned on the
// code before the redo (PIN_SMALL=1); the redo adds presets and options and must not move one of these.
const SMALL = { W: 4, H: 6, templateId: 'template_2', sizes: [0.4, 0.5], label: 'T2 4x6' };
function digestSmall(preset, L) {
  const ed = { ...editor, _mW: SMALL.W, _mH: SMALL.H };
  const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: SMALL.templateId }), board: { widthIn: SMALL.W, heightIn: SMALL.H } }, 0, 0).primitives);
  const saved = { brickSettings: { frameBandPreset: preset, brickLengthIn: L, seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond' } };
  runMigrations(saved);
  const settings = saved.brickSettings;
  const r = generateBricks(brickLayInput(ed, settings, { primitives, bands: frameBandsOf(settings), templateId: SMALL.templateId }));
  const frame = [...r.frameBricks, ...(r.archBricks || [])].map((b) => b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)]));
  return `${frame.length}/${r.bricks.length}:${sha(frame)}:${sha(r.bricks.map((b) => b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)])))}`;
}
describe('a saved frame board on the small template_2 4x6 re-lays exactly as before the frame redo', () => {
  it('every preset that existed before the redo, at 0.4 and 0.5 in', () => {
    let pinned = {};
    try { pinned = JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { /* first pin */ }
    const got = {};
    const own = (k) => k.startsWith(`${SMALL.label} `);
    const presets = process.env.PIN_SMALL === '1' ? Object.keys(FRAME_PRESETS) : [...new Set(Object.keys(pinned).filter(own).map((k) => k.slice(SMALL.label.length + 1).split(' ')[0]))];
    for (const preset of presets) for (const L of SMALL.sizes) got[`${SMALL.label} ${preset} ${L}`] = digestSmall(preset, L);
    if (process.env.PIN_SMALL === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); pinned = { ...pinned, ...got }; }
    expect(Object.keys(got).length).toBeGreaterThan(80);
    for (const k of Object.keys(got)) expect(got[k], k).toBe(pinned[k]);
  });
});

// Fred 2026-12-28 (the quoin system, MIGRATIONS 'quoin-picker'): the Quoin preset left the frame picker -- a board saved on ANY
// old quoin preset (quoin_corners + every <id>_quoin, sized or not, with and without the user's Corner size) loads as its plain
// bands + a Corners pick { type: 'plain', size, wrap: 'L' } and must lay EXACTLY as before: the old L wrap kept through the
// migration (only a new board's pick lays option B, one stone across every band). Pinned on the code BEFORE the picker
// (PIN_QUOIN=1): every piece's polygon, sample, height offset and relief, frame and wall, on the plain 9x12 board, template_10
// 9x12 and template_2 4x6.
const QUOIN_LEGACY_IDS = ['quoin_corners', 'soldier_stretcher_quoin', 'three_band_quoin', 'mixed_bands_quoin', 'recessed_panel_quoin',
  'craftsman_apron_quoin', 'double_soldier_quoin', 'tudor_frieze_quoin', 'corbelled_cornice_quoin', 'plain_soldier_1_quoin',
  'plain_soldier_2_quoin', 'plain_soldier_3_quoin'];
const QUOIN_BOARDS = [[null, 9, 12, 0.75], ['template_10', 9, 12, 0.75], ['template_2', 4, 6, 0.5]];
const r5 = (v) => +(Number(v) || 0).toFixed(5);
function digestQuoin(preset, templateId, W, H, L, cornerSize) {
  const ed = { ...editor, _mW: W, _mH: H };
  const primitives = templateId
    ? buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives)
    : buildRibbonPrimitives([{ type: 'line', p0: { x: 0, y: 0 }, p1: { x: W, y: 0 } }, { type: 'line', p0: { x: W, y: 0 }, p1: { x: W, y: H } },
      { type: 'line', p0: { x: W, y: H }, p1: { x: 0, y: H } }, { type: 'line', p0: { x: 0, y: H }, p1: { x: 0, y: 0 } }]);
  const saved = { brickSettings: { frameBandPreset: preset, brickLengthIn: L, seed: 1, suppression: 0, clumping: 0, pattern: 'running_bond', ...(cornerSize ? { frameCornerSize: cornerSize } : {}) } };
  runMigrations(saved);
  const settings = saved.brickSettings;
  const r = generateBricks(brickLayInput(ed, settings, { primitives, bands: frameBandsOf(settings), templateId }));
  const of = (list) => list.map((b) => [b.polygon.map((p) => [r5(p.x), r5(p.y)]), b.sampleId || null, r5(b.heightOffset), b.relief || null]);
  const frame = [...r.frameBricks, ...(r.archBricks || [])];
  return { key: `${frame.length}/${r.bricks.length}:${sha(of(frame))}:${sha(of(r.bricks))}`, settings };
}
const QUOIN_PIN_ROWS = QUOIN_LEGACY_IDS.flatMap((id) => QUOIN_BOARDS.flatMap(([t, W, H, L]) => [null, 2].map((cs) => ({ id, t, W, H, L, cs, key: `QUOIN ${t || 'rect'} ${W}x${H} ${id} ${L} ${cs || '-'}` }))));
describe('a board saved on an old quoin preset re-lays exactly as before the Corners picker (MIGRATIONS quoin-picker)', () => {
  it.each(QUOIN_BOARDS.map(([t, W, H]) => [`${t || 'rect'} ${W}x${H}`]))('%s: every old quoin preset, with and without a Corner size', (label) => {
    let pinned = {};
    try { pinned = JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { /* first pin */ }
    const got = {};
    for (const row of QUOIN_PIN_ROWS.filter((r) => `${r.t || 'rect'} ${r.W}x${r.H}` === label)) got[row.key] = digestQuoin(row.id, row.t, row.W, row.H, row.L, row.cs).key;
    if (process.env.PIN_QUOIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...JSON.parse(readFileSync(PINNED, 'utf8')), ...got }, null, 1) + '\n'); pinned = { ...pinned, ...got }; }
    expect(Object.keys(got).length).toBe(QUOIN_LEGACY_IDS.length * 2);
    for (const k of Object.keys(got)) expect(got[k], k).toBe(pinned[k]);
  });
  it('the migration really ran: each old quoin board loads on its plain bands + a Plain Corners pick that keeps the L wrap', () => {
    for (const id of QUOIN_LEGACY_IDS) for (const cs of [null, 2]) {
      const { settings } = digestQuoin(id, 'template_2', 4, 6, 0.5, cs);
      expect(settings.frameBandPreset, id).toBe(id === 'quoin_corners' ? 'single_soldier' : id.replace(/_quoin$/, ''));
      expect(settings.frameQuoin, id).toEqual({ type: 'plain', size: cs || FRAME_PRESETS[id].cornerScale || null, wrap: 'L' });
      expect('frameCornerSize' in settings, id).toBe(false);
    }
  });
});
