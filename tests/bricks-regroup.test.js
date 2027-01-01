/**
 * The Bricks regroup (owner 2026-12-28, the audit mock; main/brick-tab-sections.js): every brick card -- the Bricks row, Wall,
 * Brick frame, Strokes -- and the editor's Bricks panel read ONE table of five sections (Brick top, Bricks, Grout, On the
 * surface, More). Brick top is the one Wear (its Finish row removed 2027-01-01, Fred: one Wear slider), the set is picked
 * in one place, one Height, the dependent rows grey through the declared requirements (main/brick-control-requires.js).
 * Measured before retiring (owner "Don't remove important ones"): only Overall % went (the Height gives nearly the same); Soften
 * outline, Recessed / Flush, both Lifts, Rustic (Uneven lengths, General's one since general-size 2027-01-01) and Smooth ground keep their own effect and stay, under More. A saved board keeps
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
  it('the same section order in both blocks: a layer has no Grout and no On the surface (the feature\'s one each, general-size 2027-01-01)', () => {
    expect(BRICK_TAB_SECTIONS.general.sections.map((s) => s.id)).toEqual(['top', 'bricks', 'grout', 'surface', 'more']);
    // Strokes: no More since its one row (Recessed / Flush) retired (owner 2026-12-28, Joint depth 0 = flush)
    for (const tab of LAYERS) expect(BRICK_TAB_SECTIONS[tab].sections.map((s) => s.id), tab).toEqual(['top', 'bricks', ...(tab === 'brush' ? [] : ['more'])]);
  });
  it('no setting in both: no row is declared by the feature block and a layer block', () => {
    const feature = new Set(rowsOf('general'));
    for (const tab of LAYERS) expect(rowsOf(tab).filter((r) => feature.has(r)), tab).toEqual([]);
  });
  it('the board-wide rows are the feature block\'s: Wear, the ONE size and Height, Missing bricks, the Grout, the On-the-surface rows', () => {
    for (const [row, sec] of [['brickSurfaceWearRow', 'top'], ['brickSizeBlock', 'bricks'], ['brickReliefHeightRow', 'bricks'],
      ['brickGroutDepthRow', 'grout'], ['brickGroutWidthRow', 'grout'], ['brickGroutPaintRow', 'grout'], ['brickUnevenRow', 'more'],
      ['brickSuppressionRow', 'bricks'], ['brickReliefRow', 'surface'], ['brickTopModeRow', 'surface'], ['brickCoverRow', 'surface'], ['brickTopRoundRow', 'more']]) {
      expect(sectionOf('general', row), row).toBe(sec);
    }
    expect(BRICK_TAB_SECTIONS.general.sections.filter((s) => /height/i.test(s.title))).toHaveLength(0);
  });
  it('a layer\'s own rows are its block\'s: Edge rounding, its Brick type (its size, joint and grout colour: General\'s one each)', () => {
    for (const tab of LAYERS) {
      for (const [row, sec] of [['brickEdgeTaperRow', 'top'], ['brickSharedSet', 'bricks']]) expect(sectionOf(tab, row), `${tab}/${row}`).toBe(sec);
      for (const row of ['brickSizeBlock', 'brickGroutDepthRow', 'brickGroutWidthRow', 'brickGroutPaintRow', 'brickUnevenRow']) expect(sectionOf(tab, row), `${tab}/${row}`).toBeUndefined();
    }
  });
  it('the kept rarely-needed controls sit under More, folded: Uneven lengths (General\'s), both Lifts; the card rows in the feature\'s', () => {
    expect(sectionOf('general', 'brickUnevenRow')).toBe('more');
    expect(sectionOf('wall', 'brickLevelRow_wall')).toBe('more');
    expect(sectionOf('frame', 'brickLevelRow_frame')).toBe('more');
    for (const tab of LAYERS) expect(sectionOf(tab, 'brickGroutProfileRow'), tab).toBeUndefined(); // Recessed / Flush retired 2026-12-28
    for (const tab of TABS) { const more = BRICK_TAB_SECTIONS[tab].sections.find((s) => s.id === 'more'); if (more) expect(more.folded, tab).toBe(true); }
    expect(BRICK_TAB_SECTIONS.general.sections.find((s) => s.id === 'more').cardRows).toEqual(['strength', 'soften', 'zOffset', 'ground']);
  });
});

describe('Brick top is the one Wear (the Finish row removed, Fred 2027-01-01: "ONE Wear slider")', () => {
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

  it('no Finish row and no Finish API: the Brick top section is the Wear alone; a new board reads Wear 0', () => {
    expect($('brickFinishRow')).toBeNull();
    expect(SURF.BRICK_FINISHES).toBeUndefined();
    expect(BP.setFinish).toBeUndefined();
    expect(BRICK_TAB_SECTIONS.general.sections.find((x) => x.id === 'top').rows).toEqual(['brickSurfaceWearRow']);
    expect($('brickSurfaceWear').value).toBe('0');
  });
  it('a saved Ruin board (its Finish fields) loads: Wear 1, its 30 % crumble kept, nothing rewritten', () => {
    const ruin = { ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), surfaceStyle: 'weathered', surfaceWear: 1, wearIn: 0.04, suppression: 0.3 };
    P.brickSettings = JSON.parse(JSON.stringify(ruin)); document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect($('brickSurfaceWear').value).toBe('1');
    expect(P.brickSettings).toEqual(ruin);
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
});

// a board saved with every kept control off its default (and Overall % 50): loading it, opening the cards and moving the rows into
// the five sections writes nothing; every value shows where the user can change it back
// (saved before general-size: no board-wide size / joint / Uneven lengths fields -- a load replaces brickSettings whole)
const SAVED = () => {
  const b = { ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)),
    heightModel: 'legacy', strength: 0.5, softness: 0.2, zOffset: 0.05,
    groutProfileByElement: { wall: 'flush', frame: null, brush: null },
    elementLevelIn: { wall: 0.05, frame: 0.03 }, rusticByElement: { wall: 0.5, brush: 0 } };
  for (const k of ['brickSizeIn', 'groutWidthIn', 'groutDepthIn', 'unevenLengths']) delete b[k];
  return b;
};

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
  it('Uneven lengths (General\'s More, the Wall\'s saved value folded) and the Wall\'s Lift (its More) show their saved values; a saved Flush shows Joint depth 0', () => {
    applyBrickTabSections('wall');
    expect($(sectionDomId('general', 'more')).contains($('brickUnevenRow'))).toBe(true);
    expect($(sectionDomId('wall', 'more')).contains($('brickLevelRow_wall'))).toBe(true);
    expect(Number($('brickUneven').value)).toBeCloseTo(0.5);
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
