/**
 * Three brick rows retired (owner 2026-12-28, the advisor's audit table: "Yes to these"):
 *  - Soften outline (the Bricks card's 'soften' row, brickSettings.softness): blurs the joints away; no brick look needs it.
 *  - Lift on the WALL (#brickLevelRow_wall, elementLevelIn.wall): does exactly what Height does. The Brick frame's own Lift stays.
 *  - Soften edge / Edge rounding (#brickEdgeTaperRow, edgeByElement): the per-brick taper, invisible on screen.
 * bricks-ui-cleanup (2027-01-01): the rows are gone for good; item 10 then made Soften outline and Wall Lift INERT at read time
 * (stored values ignored, never rewritten); Edge rounding still shapes the mask.
 * Since the advisor's call (2026-12-28) each row shows only on a saved board that holds a value off the new-board default (the
 * Overall % rule, main/brick-control-requires.js KEPT_FACT), so it can be seen and set back: tests/bricks-kept-rows.test.js.
 * UI ONLY: a saved board keeps its stored values and lays exactly as before -- the brick masks below are built through the app's
 * own mask pass (main/stamp-mask-manager.js updateStampMasks: brickMaskOptions + the Soften outline blur) and their hashes were
 * taken on origin/bricks-regroup, before the rows went; PIN=1 re-pins tests/fixtures/bricks-three-retired.json. New boards keep
 * today's defaults. The REAL palette markup and the REAL brick panel / card (the lay stubbed).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => ({ ...(await importOriginal()), frameContext: vi.fn(() => ({})) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => ({ ...(await importOriginal()), frameContourSilhouette: vi.fn(() => ({ primitives: [] })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({ preloadSetDetail: vi.fn(async () => {}), sampleDetailAtFor: vi.fn(() => undefined), setDetailSettled: vi.fn(() => true) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { updateStampMasks } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { BRICK_SETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { pascalLike } from './brick-legacy-board-helpers.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
// (the rows themselves -- hidden on a new board, shown with their values on a saved board that uses them, the Overall % rule
// since the advisor's call 2026-12-28 -- are tests/bricks-kept-rows.test.js)

// ---- the brick masks through the app's own pass (updateStampMasks), hashed ----
const PINNED = 'tests/fixtures/bricks-three-retired.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const W = 4, H = 6;
const LAID = (() => {
  const set = BRICK_SETS[0];
  const board = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
  const r = generateBricks({ boardOutline: board, set, seed: 1, suppression: 0 });
  return [...r.bricks.slice(0, 60).map((b) => ({ b, kind: 'wall' })), ...r.bricks.slice(60).map((b) => ({ b, kind: 'frame' }))];
})();
async function passMask(settings) {
  const root = document.createElement('div');
  LAID.forEach(({ b, kind }, k) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    for (const [a, v] of [['data-layer', 'L'], ['data-brick-gen', '1'], ['data-brick', kind], ['data-brick-set', '1'], ['data-brick-seed', '1'],
      ['data-brick-id', `${kind}${k}`], ['data-brick-height-offset', String(b.heightOffset || 0)]]) poly.setAttribute(a, v);
    root.appendChild(poly);
  });
  document.body.appendChild(root);
  const layer = { id: 'L', name: 'Bricks', visible: true, carve: true };
  window.svgEditor = { _layers: [layer], _sketchLayer: { node: root }, _mW: W, _mH: H };
  const was = { b: P.brickSettings, w: P.widthIn, h: P.heightIn };
  P.brickSettings = clone(settings); P.widthIn = W; P.heightIn = H;
  try {
    await updateStampMasks(81, 121);
    const m = layer._brickMask;
    return createHash('sha256').update(Buffer.from(m.body.buffer)).update(Buffer.from(m.isStamped.buffer)).digest('hex').slice(0, 20);
  } finally { P.brickSettings = was.b; P.widthIn = was.w; P.heightIn = was.h; window.svgEditor = null; root.remove(); }
}

describe('saved boards lay exactly as before (hashes taken before the rows went)', () => {
  const cases = {
    'saved board, Soften outline 0.2': pascalLike({ softness: 0.2 }),
    'saved board, Wall Lift 0.05': pascalLike({ elementLevelIn: { wall: 0.05, frame: 0 } }),
    'saved board, Edge rounding 0.08 (wall) / 0.1 (frame)': pascalLike({ edgeByElement: { wall: 0.08, frame: 0.1, brush: null } }),
    'saved board, all three': pascalLike({ softness: 0.2, elementLevelIn: { wall: 0.05, frame: 0.03 }, edgeByElement: { wall: 0.08, frame: 0.1, brush: null } }),
    'saved board, none of them (control)': pascalLike({ edgeByElement: { wall: null, frame: null, brush: null } }),
    'new board (defaults)': clone(DEFAULT.brickSettings),
  };
  for (const [name, s] of Object.entries(cases)) it(name, async () => check(name, await passMask(s)));
  // item 10 (bricks-ui-cleanup follow-up, 2027-01-01): Soften outline (softness) and Wall Lift (elementLevelIn.wall) are INERT at
  // read time -- a saved board's stored value is ignored, not rewritten. Measured: both masks equal the same board with neither key
  // (pascalLike({}) = ae4f7c519e0d1b14032f), and 'all three' equals Edge rounding + Frame lift 0.03 alone (545a8898e20df23ddfb8).
  // Edge rounding and the Brick frame's own Lift stay live.
  it('Soften outline and Wall Lift are inert; Edge rounding and Frame lift still shape the mask', async () => {
    const base = await passMask(pascalLike({}));
    expect(await passMask(pascalLike({ softness: 0.2 }))).toBe(base);
    expect(await passMask(pascalLike({ elementLevelIn: { wall: 0.05, frame: 0 } }))).toBe(base);
    const edge = await passMask(pascalLike({ edgeByElement: { wall: 0.08, frame: 0.1, brush: null } }));
    expect(edge).not.toBe(base);
    const edgeFrame = await passMask(pascalLike({ elementLevelIn: { wall: 0, frame: 0.03 }, edgeByElement: { wall: 0.08, frame: 0.1, brush: null } }));
    expect(edgeFrame).not.toBe(edge);
    expect(await passMask(pascalLike({ softness: 0.2, elementLevelIn: { wall: 0.05, frame: 0.03 }, edgeByElement: { wall: 0.08, frame: 0.1, brush: null } }))).toBe(edgeFrame);
  });
});
