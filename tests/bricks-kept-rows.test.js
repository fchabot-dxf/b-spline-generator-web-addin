/**
 * Retired brick rows (owner 2026-12-28, the Overall % precedent) -- the 2D look (#brickLookModeRow), Missing bricks
 * (#brickSuppressionRow) + Clumping + Crumble top bias, the frame's "Crumble frame too" (+ its amount), the Wall's Lift
 * (#brickLevelRow_wall), Edge rounding (#brickEdgeTaperRow) and the Bricks card's Overall % / Soften outline / Lift / Smooth ground
 * -- were shown only on a saved board that used them. bricks-ui-cleanup (2027-01-01, the owner's 2026-12-31 ruling: saved boards
 * may change) removed them for good: a saved board that uses one LOADS, keeps its stored value, and lays exactly as before -- except
 * "Crumble frame too", Overall %, Soften outline, Lift, Smooth ground and the Wall's Lift, INERT since item 10 (ignored, never rewritten) -- (the
 * lay inputs below go through the app's own editor-brick-tool.js brickLayInput into the REAL engine, hashed on
 * origin/bricks-regroup before the rows went; PIN=1 re-pins tests/fixtures/bricks-kept-rows.json; the masks of Soften outline,
 * Wall lift and Edge rounding: tests/bricks-three-retired.test.js). Nothing edits those values any more. Loading never rewrites
 * the board. The REAL palette markup and brick panel (the lay stubbed for the panel half).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn() };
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
import { initLayerStack, openLayerStackItem, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { brickLayInput, buildRibbonPrimitives, frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js';
import { rectToPrimitives } from '../bspline-frame-builder/b-spline-gen/html/core/inset-window.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));
const KEPT_ROWS = ['brickLookModeRow', 'brickSuppressionRow', 'brickClumpingRow', 'brickTopBiasRow', 'brickFrameCrumbleRow', 'brickLevelRow_wall', 'brickEdgeTaperRow'];

// saved boards (a new board's settings + what it was saved with)
const NEW = () => clone(DEFAULT.brickSettings);
const GREY = () => ({ ...NEW(), lookMode: 'height' });
const CRUMBLE = () => ({ ...NEW(), suppression: 0.3, clumping: 0.6, topBias: 0.4 });
const FRAME_CRUMBLE = () => ({ ...NEW(), suppressFrame: true, frameSuppression: 0.5, clumping: 0.7 });
const SOFT = () => ({ ...NEW(), softness: 0.2 });
const WALL_LIFT = () => ({ ...NEW(), elementLevelIn: { wall: 0.05, frame: 0 } });
const EDGE = () => ({ ...NEW(), edgeByElement: { wall: 0.08, frame: null, brush: null } });
const RUIN = () => ({ ...NEW(), surfaceStyle: 'weathered', surfaceWear: 1, wearIn: 0.04, suppression: 0.3 });
const STRENGTH = () => ({ ...NEW(), strength: 0.5 });

describe('the rows on screen (main app card + editor: one moved DOM node)', () => {
  let saved;
  const load = (settings) => {
    P.brickSettings = settings;
    document.dispatchEvent(new CustomEvent('brickSettingsRestored')); // what a loaded board / an undo sends (main/app-init.js)
  };
  beforeAll(() => {
    saved = P.brickSettings;
    P.brickSettings = NEW();
    localStorage.clear();
    document.body.innerHTML = BODY;
    const sketch = document.createElement('div');
    sketch.innerHTML = '<svg><polygon data-brick-gen="1" data-brick="wall" data-layer="3" points="0,0 1,0 1,0.5 0,0.5"></polygon></svg>';
    window.svgEditor = { setMode: () => {}, _layers: [{ id: '3', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.125 }],
      _activeLayer: '3', _sketchLayer: { node: sketch.firstChild, children: () => Object.assign([], { toArray: () => [] }) }, _undoStack: [], pushState: vi.fn(), _notifyChange: vi.fn() };
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    BP.initBrickPanel();
    BP.selectBrickRegion('wall');
    _resetLayerStackForTests();
    initLayerStack();
  });
  afterAll(() => { P.brickSettings = saved; window.svgEditor = null; vi.unstubAllGlobals(); _resetLayerStackForTests(); document.body.innerHTML = ''; });

  // bricks-ui-cleanup (2027-01-01, the owner's 2026-12-31 ruling "saved boards may change"): the retired rows are gone for good
  // -- a saved board that uses one LOADS without errors, keeps its stored value (it lays / carves as before: the pins below and
  // tests/bricks-three-retired.test.js), and nothing edits it. FAILS on origin/main 62819623: every row was in the page.
  it('no retired row in the page, on a new board or any saved one; the Bricks card has no Overall % / Soften / Lift / Smooth ground', () => {
    for (const id of KEPT_ROWS) expect($(id), id).toBeNull();
    for (const make of [NEW, GREY, CRUMBLE, FRAME_CRUMBLE, SOFT, WALL_LIFT, EDGE, RUIN, STRENGTH]) {
      load(make());
      for (const id of KEPT_ROWS) expect($(id), id).toBeNull();
      openLayerStackItem('bricks');
      for (const r of ['strength', 'soften', 'zOffset', 'ground']) expect(document.querySelector(`#layerStackCard [data-card-row-wrap="${r}"]`), r).toBeNull();
    }
  });
  it('a saved board with any retired value loads without errors and keeps it, nothing rewritten', () => {
    for (const make of [GREY, CRUMBLE, FRAME_CRUMBLE, SOFT, WALL_LIFT, EDGE, STRENGTH]) {
      const s = make(), was = clone(s);
      expect(() => load(s)).not.toThrow();
      expect(P.brickSettings, make.name).toEqual(was);
    }
  });
  it('Finish is New | Weathered on a new board; a saved Ruin board shows its Ruin chip, lit (the Finish row is not in scope)', () => {
    load(NEW());
    const chips = [...$('brickFinishToggle').querySelectorAll('button')].filter((b) => b.style.display !== 'none').map((b) => b.textContent);
    expect(chips).toEqual(['New', 'Weathered']);
    const s = RUIN(), was = clone(s);
    load(s);
    expect($('brickFinish_ruin').classList.contains('active')).toBe(true);
    expect(P.brickSettings).toEqual(was);
  });
});

// ---- saved boards lay exactly as before: the app's lay input into the real engine, hashed ----
const PINNED = 'tests/fixtures/bricks-kept-rows.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const editor = { _mW: 7, _mH: 9 };
const lay = (settings) => {
  const s = { ...settings, seed: 11, frameBandPreset: 'single_soldier', windowSurround: { preset: 'none' } };
  const geom = { primitives: buildRibbonPrimitives(rectToPrimitives({ x1: 0, y1: 0, x2: 7, y2: 9 })), bands: frameBandsOf(s), insetRect: null };
  const r = generateBricks(brickLayInput(editor, s, geom));
  return createHash('sha256').update(JSON.stringify([r.bricks, r.frameBricks])).digest('hex').slice(0, 20);
};

describe('saved boards lay exactly as before (hashes taken before the rows went)', () => {
  const cases = {
    'saved board, Missing bricks 0.3 + Clumping 0.6 + top bias 0.4': CRUMBLE(),
    'saved board, Missing bricks 0.15 only': { ...NEW(), suppression: 0.15 },
    'saved board, the frame crumbles 0.5': FRAME_CRUMBLE(),
    'saved board, Ruin': RUIN(),
    'saved board, Height grey (the lay ignores the 2D look)': GREY(),
    'new board (defaults)': NEW(),
  };
  for (const [name, s] of Object.entries(cases)) it(name, () => check(name, lay(s)));
  // item 10 (bricks-ui-cleanup follow-up, 2027-01-01): "Crumble frame too" (suppressFrame + frameSuppression) is INERT at read
  // time -- the stored values stay, the lay ignores them. Re-pinned after measuring: the frame-crumble board lays exactly the new
  // board (96e8f4b3b222a678e956). Missing bricks / Clumping / top bias stay live (the retired Ruin finish still sets them).
  it('the crumble values still shape the lay (the pins are not blind to them); the frame crumble is inert', () => {
    const v = ['saved board, Missing bricks 0.3 + Clumping 0.6 + top bias 0.4', 'saved board, Missing bricks 0.15 only',
      'saved board, Ruin', 'new board (defaults)'].map((k) => pinned[k]);
    expect(new Set(v).size).toBe(v.length);
    expect(lay(FRAME_CRUMBLE())).toBe(lay(NEW()));
    expect(pinned['saved board, Height grey (the lay ignores the 2D look)']).toBe(pinned['new board (defaults)']);
  });
});
