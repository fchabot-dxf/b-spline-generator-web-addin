/**
 * Retired brick rows a SAVED board still uses (owner 2026-12-28, the Overall % precedent; main/brick-control-requires.js KEPT_FACT):
 *  - the 2D look (#brickLookModeRow, Colour | Height grey): a new board's 2D preview is always Colour;
 *  - Missing bricks (#brickSuppressionRow) + Clumping + Crumble top bias, and the frame's "Crumble frame too" (+ its amount);
 *  - the Finish's Ruin chip (editor/brick-surface-styles.js BRICK_FINISHES `retired`): Finish is New / Weathered;
 *  - (the advisor's call, same day: the same rule as the rows above) Soften outline (the Bricks card's 'soften' row, softness),
 *    the Wall's Lift (#brickLevelRow_wall, elementLevelIn.wall) and Edge rounding (#brickEdgeTaperRow, edgeByElement) -- their
 *    lays / masks stay pinned in tests/bricks-three-retired.test.js.
 * A new board shows none of them. A saved board that uses one shows its row (with its value) and lays exactly as before: the
 * lay inputs below go through the app's own editor-brick-tool.js brickLayInput into the REAL engine, hashed on
 * origin/bricks-regroup before the rows went (PIN=1 re-pins tests/fixtures/bricks-kept-rows.json). Loading never rewrites the
 * board. The REAL palette markup and brick panel (the lay stubbed for the panel half).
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
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import * as BP from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { initLayerStack, openLayerStackItem, _resetLayerStackForTests, cardRowId } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { brickLayInput, buildRibbonPrimitives, frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js';
import { rectToPrimitives } from '../bspline-frame-builder/b-spline-gen/html/core/inset-window.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const clone = (o) => JSON.parse(JSON.stringify(o));
const shown = (id) => { const e = $(id); expect(e, id).not.toBeNull(); return e.style.display !== 'none'; };
const KEPT_ROWS = ['brickLookModeRow', 'brickSuppressionRow', 'brickClumpingRow', 'brickTopBiasRow', 'brickFrameCrumbleRow', 'brickLevelRow_wall', 'brickEdgeTaperRow'];
const softenRow = () => { openLayerStackItem('bricks'); return document.querySelector('#layerStackCard [data-card-row-wrap="soften"]'); };

// saved boards (a new board's settings + what it was saved with)
const NEW = () => clone(DEFAULT.brickSettings);
const GREY = () => ({ ...NEW(), lookMode: 'height' });
const CRUMBLE = () => ({ ...NEW(), suppression: 0.3, clumping: 0.6, topBias: 0.4 });
const FRAME_CRUMBLE = () => ({ ...NEW(), suppressFrame: true, frameSuppression: 0.5, clumping: 0.7 });
const SOFT = () => ({ ...NEW(), softness: 0.2 });
const WALL_LIFT = () => ({ ...NEW(), elementLevelIn: { wall: 0.05, frame: 0 } });
const EDGE = () => ({ ...NEW(), edgeByElement: { wall: 0.08, frame: null, brush: null } });
const RUIN = () => ({ ...NEW(), surfaceStyle: 'weathered', surfaceWear: 1, wearIn: 0.04, suppression: 0.3 });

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

  it('a new board: no 2D look, no Missing bricks / Clumping / Crumble top bias, no Crumble frame too; Finish is New | Weathered', () => {
    load(NEW());
    for (const id of KEPT_ROWS) expect(shown(id), id).toBe(false);
    const chips = [...$('brickFinishToggle').querySelectorAll('button')].filter((b) => b.style.display !== 'none').map((b) => b.textContent);
    expect(chips).toEqual(['New', 'Weathered']);
    expect(softenRow()).toBeNull(); // no Soften outline in the Bricks card
  });
  it('a saved board with a Soften outline: the Bricks card shows the row with its value; nothing rewritten', () => {
    const s = SOFT(), was = clone(s);
    load(s);
    expect(softenRow()).not.toBeNull();
    expect(Number($(cardRowId('soften', 'bricks', 'number')).value)).toBe(0.2);
    expect(softenRow().querySelector(':scope > label').childNodes[0].textContent).toBe(`${UI_LABELS.brickSoftenOutline} (in)`);
    expect(P.brickSettings).toEqual(was);
  });
  it('a saved board with a Wall lift: its row shows with the value (not Edge rounding); nothing rewritten', () => {
    const s = WALL_LIFT(), was = clone(s);
    load(s);
    expect(shown('brickLevelRow_wall')).toBe(true);
    expect(Number($('brickLevel_wall').value)).toBe(0.05);
    expect(shown('brickEdgeTaperRow')).toBe(false);
    expect(P.brickSettings).toEqual(was);
  });
  it('a saved board with its own Edge rounding: the row shows the active element\'s; nothing rewritten', () => {
    const s = EDGE(), was = clone(s);
    load(s);
    expect(shown('brickEdgeTaperRow')).toBe(true);
    expect(Number($('brickEdgeTaper').value)).toBe(0.08);
    expect(shown('brickLevelRow_wall')).toBe(false);
    expect(P.brickSettings).toEqual(was);
  });
  it('the Wall lift set back to 0: its row goes', () => {
    load(WALL_LIFT());
    const e = $('brickLevel_wall'); e.value = '0'; e.dispatchEvent(new Event('change', { bubbles: true }));
    expect(P.brickSettings.elementLevelIn.wall).toBe(0);
    expect(shown('brickLevelRow_wall')).toBe(false);
  });
  it('a saved Height grey board: its 2D look row shows, Height grey lit; nothing rewritten', () => {
    const s = GREY(), was = clone(s);
    load(s);
    expect(shown('brickLookModeRow')).toBe(true);
    expect($('brickLook_height').classList.contains('active')).toBe(true);
    for (const id of ['brickSuppressionRow', 'brickFrameCrumbleRow']) expect(shown(id), id).toBe(false);
    expect(P.brickSettings).toEqual(was);
  });
  it('a saved crumbling board: Missing bricks, Clumping and Crumble top bias show with its values; nothing rewritten', () => {
    const s = CRUMBLE(), was = clone(s);
    load(s);
    for (const id of ['brickSuppressionRow', 'brickClumpingRow', 'brickTopBiasRow']) expect(shown(id), id).toBe(true);
    expect([$('brickSuppression').value, $('brickClumping').value, $('brickTopBias').value].map(Number)).toEqual([0.3, 0.6, 0.4]);
    expect(shown('brickFrameCrumbleRow')).toBe(false);
    expect(shown('brickLookModeRow')).toBe(false);
    expect(P.brickSettings).toEqual(was);
  });
  it('a saved board whose frame crumbles: Crumble frame too shows, on, with its amount (and the crumble rows it shapes)', () => {
    const s = FRAME_CRUMBLE(), was = clone(s);
    load(s);
    expect(shown('brickFrameCrumbleRow')).toBe(true);
    expect($('brickSuppressFrame').checked).toBe(true);
    expect(Number($('brickFrameSuppression').value)).toBe(0.5);
    expect(shown('brickClumpingRow')).toBe(true);
    expect(P.brickSettings).toEqual(was);
  });
  it('a saved Ruin board: the Ruin chip shows, lit; Missing bricks shows its 0.3', () => {
    const s = RUIN(), was = clone(s);
    load(s);
    const ruin = $('brickFinish_ruin');
    expect(ruin.style.display).not.toBe('none');
    expect(ruin.classList.contains('active')).toBe(true);
    expect(Number($('brickSuppression').value)).toBe(0.3);
    expect(P.brickSettings).toEqual(was);
  });
  it('set back to the new-board value, the row goes (the Overall % rule); a Finish tap never brings Ruin back', () => {
    load(CRUMBLE());
    const e = $('brickSuppression'); e.value = '0'; e.dispatchEvent(new Event('change', { bubbles: true }));
    expect(P.brickSettings.suppression).toBe(0);
    expect(shown('brickSuppressionRow')).toBe(false);
    load(RUIN());
    $('brickFinish_new').click();
    expect($('brickFinish_ruin').style.display).toBe('none');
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
  it('the crumble values still shape the lay (the pins are not blind to them)', () => {
    const v = ['saved board, Missing bricks 0.3 + Clumping 0.6 + top bias 0.4', 'saved board, Missing bricks 0.15 only',
      'saved board, the frame crumbles 0.5', 'saved board, Ruin', 'new board (defaults)'].map((k) => pinned[k]);
    expect(new Set(v).size).toBe(v.length);
    expect(pinned['saved board, Height grey (the lay ignores the 2D look)']).toBe(pinned['new board (defaults)']);
  });
});
