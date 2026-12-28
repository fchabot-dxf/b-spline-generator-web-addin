/**
 * Three brick rows retired (owner 2026-12-28, the advisor's audit table: "Yes to these"):
 *  - Soften outline (the Bricks card's 'soften' row, brickSettings.softness): blurs the joints away; no brick look needs it.
 *  - Lift on the WALL (#brickLevelRow_wall, elementLevelIn.wall): does exactly what Height does. The Brick frame's own Lift stays.
 *  - Soften edge / Edge rounding (#brickEdgeTaperRow, edgeByElement): the per-brick taper, invisible on screen.
 * UI ONLY: a saved board keeps its stored values and lays exactly as before -- the brick masks below are built through the app's
 * own mask pass (main/stamp-mask-manager.js updateStampMasks: brickMaskOptions + the Soften outline blur) and their hashes were
 * taken on origin/bricks-regroup, before the rows went; PIN=1 re-pins tests/fixtures/bricks-three-retired.json. New boards keep
 * today's defaults. The REAL palette markup and the REAL brick panel / card (the lay stubbed).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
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
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({ preloadSetDetail: vi.fn(async () => {}), sampleDetailAtFor: vi.fn(() => undefined) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as BP from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS, MORE_CARD_ROWS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { initLayerStack, openLayerStackItem, _resetLayerStackForTests, cardRowId } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { updateStampMasks } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { BRICK_SETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { pascalLike } from './brick-legacy-board-helpers.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));
const RETIRED_IDS = ['brickLevelRow_wall', 'brickLevel_wall', 'brickEdgeTaperRow', 'brickEdgeTaper', 'brickEdgeTaperSlider'];

describe('the three rows are gone (main app card + editor: one moved DOM node)', () => {
  it('the palette has no Wall Lift and no Edge rounding row; the Brick frame keeps its Lift', () => {
    for (const id of RETIRED_IDS) expect(HTML.includes(`id="${id}"`), id).toBe(false);
    expect(HTML.includes('id="brickLevelRow_frame"')).toBe(true);
    expect(HTML.includes('id="brickLevel_frame"')).toBe(true);
  });
  it('no section declares them; the Bricks card\'s More has no Soften outline', () => {
    const rows = JSON.stringify(BRICK_TAB_SECTIONS);
    for (const id of ['brickLevelRow_wall', 'brickEdgeTaperRow']) expect(rows.includes(id), id).toBe(false);
    expect(BRICK_TAB_SECTIONS.frame.sections.find((s) => s.rows.includes('brickLevelRow_frame'))?.id).toBe('more');
    expect(MORE_CARD_ROWS).not.toContain('soften');
  });
});

// a board saved with all three off their defaults
const SAVED = () => ({
  ...clone(DEFAULT.brickSettings), heightModel: 'legacy', softness: 0.2, zOffset: 0.05,
  elementLevelIn: { wall: 0.05, frame: 0.03 }, edgeByElement: { wall: 0.08, frame: 0.1, brush: null },
});

describe('a saved board with the three off their defaults: loading and opening the cards rewrites nothing', () => {
  let saved, loaded;
  beforeAll(() => {
    saved = P.brickSettings;
    P.brickSettings = SAVED();
    loaded = clone(P.brickSettings);
    localStorage.clear();
    document.body.innerHTML = BODY;
    const sketch = document.createElement('div');
    sketch.innerHTML = '<svg><polygon data-brick-gen="1" data-brick="wall" data-layer="3" points="0,0 1,0 1,0.5 0,0.5"></polygon></svg>';
    window.svgEditor = { setMode: () => {}, _layers: [{ id: '3', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.125, suppression: 0.2 }],
      _activeLayer: '3', _sketchLayer: { node: sketch.firstChild, children: () => Object.assign([], { toArray: () => [] }) }, _undoStack: [], pushState: vi.fn(), _notifyChange: vi.fn() };
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    BP.initBrickPanel();
    BP.selectBrickRegion('wall');
    _resetLayerStackForTests();
    initLayerStack();
  });
  afterAll(() => { P.brickSettings = saved; window.svgEditor = null; vi.unstubAllGlobals(); _resetLayerStackForTests(); document.body.innerHTML = ''; });

  it('no Soften outline row in the Bricks card; no Wall Lift / Edge rounding in the Wall card; the settings stay the saved ones', () => {
    openLayerStackItem('bricks');
    expect($(cardRowId('soften', 'bricks', 'number'))).toBeNull();
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="soften"]')).toBeNull();
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="zOffset"]')).not.toBeNull(); // the feature's own Lift stays (a saved board's)
    openLayerStackItem('layer:3');
    for (const id of RETIRED_IDS) expect($(id), id).toBeNull();
    openLayerStackItem('bricks');
    expect(P.brickSettings).toEqual(loaded);
  });
});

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
  it('each stored value still shapes the mask (the pins are not blind to them)', () => {
    const v = Object.values(pinned);
    expect(new Set(v).size).toBe(v.length);
  });
});
