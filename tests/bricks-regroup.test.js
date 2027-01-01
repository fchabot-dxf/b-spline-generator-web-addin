/**
 * The Bricks regroup (owner 2026-12-28, the audit mock; main/brick-tab-sections.js): every brick card -- the Bricks row, Wall,
 * Brick frame, Strokes -- and the editor's Bricks panel read ONE table of five sections (Brick top, Bricks, Grout, On the
 * surface, More). Easy gets "Finish: New / Weathered / Ruin" (editor/brick-surface-styles.js BRICK_FINISHES), the set is picked
 * in one place, one Height, the dependent rows grey through the declared requirements (main/brick-control-requires.js).
 * Measured before retiring (owner "Don't remove important ones"): only Overall % went (the Height gives nearly the same); Soften
 * outline, Recessed / Flush, both Lifts, Rustic and Smooth ground keep their own effect and stay, under More. A saved board keeps
 * every value and carves with it -- nothing here writes a setting the user did not touch.
 * The REAL palette markup and the REAL brick panel (the lay stubbed).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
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

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as BP from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_TAB_SECTIONS, sectionDomId, applyBrickTabSections } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import * as SURF from '../bspline-frame-builder/b-spline-gen/html/editor/brick-surface-styles.js';
import { brickPassFieldsOf } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/pass-fields.js';
import { initLayerStack, openLayerStackItem, _resetLayerStackForTests, cardRowId } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const TABS = ['general', 'wall', 'frame', 'brush'];
const fire = (id, value, type) => { const e = $(id); e.value = String(value); e.dispatchEvent(new Event(type, { bubbles: true })); };
const sectionOf = (tab, rowId) => BRICK_TAB_SECTIONS[tab].sections.find((s) => s.rows.includes(rowId))?.id;

const LAYERS = ['wall', 'frame', 'brush'];
const rowsOf = (tab) => BRICK_TAB_SECTIONS[tab].sections.flatMap((s) => s.rows);

describe('the table: the five sections inside the feature / layer split (owner 2026-12-28, "I don\'t want that")', () => {
  it('the same section order in both blocks: the feature has no Grout (a layer\'s own), a layer no On the surface (board-wide)', () => {
    expect(BRICK_TAB_SECTIONS.general.sections.map((s) => s.id)).toEqual(['top', 'bricks', 'surface', 'more']);
    // Strokes: no More since its one row (Recessed / Flush) retired (owner 2026-12-28, Joint depth 0 = flush)
    for (const tab of LAYERS) expect(BRICK_TAB_SECTIONS[tab].sections.map((s) => s.id), tab).toEqual(['top', 'bricks', 'grout', ...(tab === 'brush' ? [] : ['more'])]);
  });
  it('no setting in both: no row is declared by the feature block and a layer block', () => {
    const feature = new Set(rowsOf('general'));
    for (const tab of LAYERS) expect(rowsOf(tab).filter((r) => feature.has(r)), tab).toEqual([]);
  });
  it('the board-wide rows are the feature block\'s: Finish, Wear, the ONE Height, Missing bricks, the On-the-surface rows', () => {
    for (const [row, sec] of [['brickFinishRow', 'top'], ['brickSurfaceWearRow', 'top'], ['brickReliefHeightRow', 'bricks'],
      ['brickSuppressionRow', 'bricks'], ['brickReliefRow', 'surface'], ['brickTopModeRow', 'surface'], ['brickCoverRow', 'surface'], ['brickTopRoundRow', 'more']]) {
      expect(sectionOf('general', row), row).toBe(sec);
    }
    expect(BRICK_TAB_SECTIONS.general.sections.filter((s) => /height/i.test(s.title))).toHaveLength(0);
  });
  it('a layer\'s own rows are its block\'s: Edge rounding, its Brick type, size, joint, grout colour', () => {
    for (const tab of LAYERS) {
      for (const [row, sec] of [['brickEdgeTaperRow', 'top'], ['brickSharedSet', 'bricks'], ['brickSizeBlock', 'bricks'], ['brickGroutDepthRow', 'grout'],
        ['brickGroutWidthRow', 'grout'], ['brickGroutPaintRow', 'grout']]) expect(sectionOf(tab, row), `${tab}/${row}`).toBe(sec);
    }
  });
  it('the kept rarely-needed controls sit under More, folded: Rustic, both Lifts; the card rows in the feature\'s', () => {
    expect(sectionOf('wall', 'brickRusticRow_wall')).toBe('more');
    expect(sectionOf('wall', 'brickLevelRow_wall')).toBe('more');
    expect(sectionOf('frame', 'brickLevelRow_frame')).toBe('more');
    for (const tab of LAYERS) expect(sectionOf(tab, 'brickGroutProfileRow'), tab).toBeUndefined(); // Recessed / Flush retired 2026-12-28
    for (const tab of TABS) { const more = BRICK_TAB_SECTIONS[tab].sections.find((s) => s.id === 'more'); if (more) expect(more.folded, tab).toBe(true); }
    expect(BRICK_TAB_SECTIONS.general.sections.find((s) => s.id === 'more').cardRows).toEqual(['strength', 'soften', 'zOffset', 'ground']);
  });
});

describe('Finish: New / Weathered / Ruin -- declared presets over the existing fields', () => {
  let saved;
  beforeAll(() => {
    saved = P.brickSettings;
    P.brickSettings = JSON.parse(JSON.stringify(DEFAULT.brickSettings));
    localStorage.clear();
    document.body.innerHTML = BODY;
    window.svgEditor = { setMode: () => {} };
    BP.initBrickPanel();
    BP.selectBrickRegion('wall');
  });
  afterAll(() => { P.brickSettings = saved; window.svgEditor = null; });

  it('the three finishes are declared, and a new board reads as New (no default changed)', () => {
    expect(SURF.BRICK_FINISHES.map((f) => f.id)).toEqual(['new', 'weathered', 'ruin']);
    expect(BP.finishOf(DEFAULT.brickSettings).id).toBe('new');
    expect(BP.finishOf(P.brickSettings).id).toBe('new');
    expect($('brickFinish_new').classList.contains('active')).toBe(true);
  });
  it('Ruin writes full wear and a 30 % crumble; New puts back what it shows (settings-overlap C4; wear-general: the one Wear)', () => {
    BP.setFinish('ruin', 'settings');
    expect(P.brickSettings).toMatchObject({ surfaceWear: 1, suppression: 0.3 });
    expect(BP.finishOf(P.brickSettings).id).toBe('ruin');
    expect($('brickFinish_ruin').classList.contains('active')).toBe(true);
    BP.setFinish('new', 'settings');
    // settings-overlap C4 (Fred 2026-12-29, "Finish writes only the fields it shows"): New writes its surface + wear; the crumble
    // is the Feature's own row (brickSuppressionRow) and keeps its value
    expect(P.brickSettings).toMatchObject({ surfaceWear: 0, suppression: 0.3 });
    expect(BP.finishOf(P.brickSettings).id).toBe('new');
  });
  it('honest names: a Wear off the finishes reads Custom; a saved board\'s older fields are read as the one Wear', () => {
    expect(BP.finishOf({ ...DEFAULT.brickSettings, surfaceWear: 0.3 })).toBeNull();
    expect(BP.finishOf({ ...DEFAULT.brickSettings, surfaceStyle: 'weathered', surfaceWear: 0.7 })).toBeNull();
    expect(BP.finishOf({ surfaceStyle: 'weathered' }).id).toBe('weathered'); // (a saved Weathered board without its Wear: 0.5)
    expect(BP.finishOf({ ...DEFAULT.brickSettings, surfaceStyle: 'clean', surfaceWear: 0.5, wearIn: 0.05 }).id).toBe('new'); // (Clean = Wear 0; its own depth dropped)
  });
});

describe('dependent rows grey through the declared requirements', () => {
  let saved;
  beforeAll(() => {
    saved = P.brickSettings;
    P.brickSettings = JSON.parse(JSON.stringify(DEFAULT.brickSettings));
    localStorage.clear();
    document.body.innerHTML = BODY;
    window.svgEditor = { setMode: () => {} };
    BP.initBrickPanel();
    BP.selectBrickRegion('wall');
  });
  afterAll(() => { P.brickSettings = saved; window.svgEditor = null; });

  it('Crumble top bias greys at Crumble 0 (like Clumping), with the reason; a crumble enables it', () => {
    expect($('brickTopBias').disabled).toBe(true);
    expect($('brickTopBiasSlider').disabled).toBe(true);
    expect($('brickTopBias').title).toMatch(/Missing bricks 0/);
    fire('brickSuppressionSlider', 0.3, 'input');
    fire('brickSuppressionSlider', 0.3, 'change');
    expect($('brickTopBias').disabled).toBe(false);
    expect($('brickTopBias').title).not.toMatch(/Missing bricks 0/);
  });
  it('the grout paint\'s Edge says 2D / print only, and greys while the grout colour is None', () => {
    expect($('brickGroutEdgeRow').textContent).toMatch(/2D \/ print only/);
    expect($('brickGroutColorNone').classList.contains('active')).toBe(true);
    expect($('brickGroutEdge').disabled).toBe(true);
    BP.setGroutPaint({ color: '#808080' });
    expect($('brickGroutEdge').disabled).toBe(false);
    BP.setGroutPaint({ color: null });
    expect($('brickGroutEdge').disabled).toBe(true);
  });
});

// a board saved with every kept control off its default (and Overall % 50): loading it, opening the cards and moving the rows into
// the five sections writes nothing; every value shows where the user can change it back
const SAVED = () => ({
  ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)),
  heightModel: 'legacy', strength: 0.5, softness: 0.2, zOffset: 0.05,
  groutProfileByElement: { wall: 'flush', frame: null, brush: null },
  elementLevelIn: { wall: 0.05, frame: 0.03 }, rusticByElement: { wall: 0.5, brush: 0 },
});

describe('a saved board with the kept / retired controls off their defaults', () => {
  let saved, loaded;
  beforeAll(() => {
    saved = P.brickSettings;
    P.brickSettings = SAVED();
    loaded = JSON.parse(JSON.stringify(P.brickSettings));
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
  afterAll(() => { P.brickSettings = saved; window.svgEditor = null; vi.unstubAllGlobals(); _resetLayerStackForTests(); });

  it('nothing is rewritten: the settings after loading and opening every card are the saved ones', () => {
    openLayerStackItem('bricks');
    openLayerStackItem('layer:3');
    openLayerStackItem('bricks');
    expect(P.brickSettings).toEqual(loaded);
  });
  it('the engine still gets the saved Overall % and Lift (the pass fields pinned)', () => {
    expect(brickPassFieldsOf(P.brickSettings)).toEqual(brickPassFieldsOf(loaded));
    expect(brickPassFieldsOf(loaded)).toMatchObject({ strength: 0.5 });
  });
  it('Overall %, Soften outline, Lift and Smooth ground show their saved values in the card\'s More group', () => {
    openLayerStackItem('bricks');
    const inMore = (row) => document.querySelector(`#layerStackCard [data-card-row-wrap="${row}"]`)?.closest('[data-card-group]')?.dataset.cardGroup;
    for (const row of ['strength', 'soften', 'zOffset', 'ground']) expect(inMore(row), row).toBe('general_more');
    expect(Number($(cardRowId('strength', 'bricks', 'number')).value)).toBe(50);
    expect(Number($(cardRowId('soften', 'bricks', 'number')).value)).toBeCloseTo(0.2);
    expect(Number($(cardRowId('zOffset', 'bricks', 'number')).value)).toBeCloseTo(0.05);
  });
  it('Rustic and the Wall\'s Lift show their saved values in the Wall section\'s More; a saved Flush shows Joint depth 0', () => {
    applyBrickTabSections('wall');
    const more = $(sectionDomId('wall', 'more'));
    for (const id of ['brickRusticRow_wall', 'brickLevelRow_wall']) expect(more.contains($(id)), id).toBe(true);
    expect(Number($('brickRustic_wall').value)).toBeCloseTo(0.5);
    expect(Number($('brickLevel_wall').value)).toBeCloseTo(0.05);
    expect(Number($('brickGroutDepth').value)).toBe(0); // the Recessed / Flush pair retired (2026-12-28): Flush = Joint depth 0
  });
});

describe('Overall % retired (owner 2026-12-28: "Remove Overall % only")', () => {
  let saved;
  beforeAll(() => { saved = P.brickSettings; });
  afterAll(() => { P.brickSettings = saved; window.svgEditor = null; vi.unstubAllGlobals(); _resetLayerStackForTests(); });
  const open = (settings) => {
    P.brickSettings = settings;
    document.body.innerHTML = BODY;
    window.svgEditor = { setMode: () => {}, _layers: [{ id: '3', name: 'Wall', brickKind: 'wall', visible: true, carve: true, depth: 0.125 }],
      _activeLayer: '3', _sketchLayer: null, _undoStack: [], pushState: vi.fn(), _notifyChange: vi.fn() };
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    BP.initBrickPanel();
    _resetLayerStackForTests();
    initLayerStack();
    openLayerStackItem('bricks');
    return document.querySelector('#layerStackCard [data-card-row-wrap="strength"]');
  };
  it('a new board (100 %, the field absent) has no Overall % row -- nor Soften outline (the same rule since 2026-12-28)', () => {
    expect(open(JSON.parse(JSON.stringify(DEFAULT.brickSettings)))).toBeNull();
    expect(document.querySelector('#layerStackCard [data-card-row-wrap="soften"]')).toBeNull();
  });
  it('a saved board at 50 % keeps the row (so it can go back to 100 %) and its value', () => {
    expect(open({ ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), strength: 0.5 })).not.toBeNull();
    expect(P.brickSettings.strength).toBe(0.5);
  });
});
