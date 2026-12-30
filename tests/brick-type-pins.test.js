/**
 * Brick type everywhere (Fred 2026-12-28: "every wall and frame pattern that can do it should allow choosing brick types"):
 * every combination a board could hold BEFORE this change lays exactly as before (AGENTS Â§3). Pinned on origin/bricks-regroup
 * f4380e22 (PIN=1 re-pins, tests/fixtures/brick-type-pins.json), through the app's own path (brickLayInput -> generateBricks;
 * bricksForBrushStroke):
 *   - the Wall: every BRICK_PATTERNS pattern with each type the Wall offered then (Red brick, Grey brick) -- a stone pattern's
 *     own set is implied, as before;
 *   - the Brick frame: every FRAME_PICKER option with each type the Frame offered then (Red brick, White rocks -- every band
 *     fieldstone, as selectSet writes it --, Grey brick, Grey stone);
 *   - Strokes: every BRUSH_PRESETS preset with Red brick and Grey brick.
 */
import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { BRICK_PATTERNS, FRAME_PICKER, FRAME_PRESETS, BRUSH_PRESETS, ALL_AROUND_ARCHES } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput, elementSettings, resolvedSetFor, scaleFor, bricksForBrushStroke }
  from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const PINNED = 'tests/fixtures/brick-type-pins.json';
const W = 7, H = 10;
const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
const primitives = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: 'template_10' }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const polys = (pieces) => pieces.map((b) => [b.sampleId, b.polygon.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5)])]);
const base = (extra) => ({ ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), ...extra });

function wallDigest(pattern, setId) {
  const s = base({ pattern, frameBandPreset: 'none', setIds: { wall: setId, frame: 1, brush: 1, raisedBrush: 1 } });
  const r = generateBricks(brickLayInput(editor, s, { primitives, bands: [] }));
  return `${r.bricks.length}:${sha(polys(r.bricks))}`;
}
// batch-1228c: the Arch head tiles x Grey stone on this board THREW on origin/main 014d9e52 (contour-bands.js
// openWallPrimitives read an arc's p0); fixed in this batch, they now lay their declared archTooNarrow (nothing laid, '0/..'),
// pinned as that lay -- a throw fails here
const frameDigest = (preset, setId) => frameDigestOf(preset, setId);
function frameDigestOf(preset, setId) {
  const s = base({ pattern: 'stretcher', frameBandPreset: preset, setIds: { wall: 1, frame: setId === 3 ? 1 : setId, brush: 1, raisedBrush: 1 } });
  if (setId === 3) s.frameBandPatterns = frameBandsOf(s).map(() => 'fieldstone'); // White rocks: the frame turns rock (selectSet)
  const r = generateBricks(brickLayInput(editor, s, { primitives, bands: frameBandsOf(s) }));
  const frame = [...r.frameBricks, ...(r.archBricks || [])];
  return `${frame.length}/${r.bricks.length}:${sha(polys(frame))}:${sha(polys(r.bricks))}`;
}
const STROKE = [{ x: 1, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 4 }, { x: 2, y: 6 }];
function strokeDigest(preset, setId) {
  const s = base({ brushBandPreset: preset, setIds: { wall: 1, frame: 1, brush: setId, raisedBrush: setId }, strokeLay: 2 });
  const es = elementSettings(s, 'brush');
  const pieces = bricksForBrushStroke(STROKE, s, { set: resolvedSetFor(es), scale: scaleFor(es), seed: 1, profile: 'bricks', orientation: 'stretcher' });
  return `${pieces.length}:${sha(polys(pieces))}`;
}

function check(got) {
  let pinned = {};
  try { pinned = JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { /* first pin */ }
  if (process.env.PIN === '1') { pinned = { ...pinned, ...got }; writeFileSync(PINNED, JSON.stringify(pinned, null, 1) + '\n'); }
  for (const k of Object.keys(got)) expect(got[k], k).toBe(pinned[k]);
}

describe('brick type everywhere: every combination a board could hold before lays exactly as before', () => {
  it('the Wall: every pattern x Red brick / Grey brick (a stone pattern implies its own set)', () => {
    const got = {};
    for (const p of Object.keys(BRICK_PATTERNS)) if (p !== 'none') for (const id of [1, 4]) got[`wall ${p} ${id}`] = wallDigest(p, id);
    expect(Object.keys(got).length).toBeGreaterThanOrEqual(50);
    check(got);
  });
  // (batch-1228c: one test per type and arch / other -- the Arch head x Grey stone lays now run their full head search instead of throwing at
  // once, and the four types in one test passed the 30 s heavy timeout under the full suite's load: 31.5 s, 13 s alone)
  // (batch-1228d: arch-frame-rule's all-around tiles are new -- no board held one before; they are pinned by
  // tests/frame-arch-all-around-pins.test.js, and every type x board by tests/arch-tiles-every-type.test.js)
  const ALL_AROUND = ALL_AROUND_ARCHES.map(([, , preset]) => `${preset}_all`);
  const OPTIONS = FRAME_PICKER.flatMap((e) => e.options.map((o) => o.preset)).filter((p) => p !== 'none' && !ALL_AROUND.includes(p));
  it('the Brick frame: every picker option x 4 types is pinned (> 70 combinations)', () => expect(OPTIONS.length * 4).toBeGreaterThan(70));
  for (const [id, name] of [[1, 'Red brick'], [3, 'White rocks'], [4, 'Grey brick'], [5, 'Grey stone']]) for (const arch of [false, true]) {
    it(`the Brick frame: every ${arch ? 'arch' : 'other'} picker option x ${name}`, () => {
      const got = {};
      for (const p of OPTIONS) if (!!(FRAME_PRESETS[p] && FRAME_PRESETS[p].arch) === arch) got[`frame ${p} ${id}`] = frameDigest(p, id);
      expect(Object.keys(got).length).toBeGreaterThanOrEqual(7);
      check(got);
    });
  }
  it('Strokes: every brush preset x Red brick / Grey brick', () => {
    const got = {};
    for (const p of Object.keys(BRUSH_PRESETS)) for (const id of [1, 4]) got[`stroke ${p} ${id}`] = strokeDigest(p, id);
    check(got);
  });
});
