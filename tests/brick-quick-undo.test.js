/**
 * Item 71 (seat E, measured live on main 3a6c2a7): a sidebar Brick quick pick (pattern / size / frame bands / grout
 * colour) took NO global undo step -- the main screen's Undo then undid the older Apply step: pre-lay brick settings
 * came back while the laid bricks and the 3D stayed as picked. Now each pick is ONE global step through
 * core/history.js recordBoardStep: its settings in P, its drawing as the step's own restore. Live: Undo -> settings,
 * brick geometry, 3D and the quick row all back; Redo -> the pick again (pattern, size, frame bands, grout colour).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { globalHistoryLog, globalRedoLog, takeSnapshot, recordBoardStep, unifiedUndo, unifiedRedo } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js', async (importOriginal) => {
  const actual = await importOriginal();
  const red = actual.BRICK_SETS.find((s) => s.id === 1);
  const sets = Object.freeze([...actual.BRICK_SETS, { ...red, id: 7, name: 'Grey Brick' }]);
  return { ...actual, BRICK_SETS: sets, brickSetById: (id) => sets.find((s) => s.id === id) || null };
});

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
const engineOpts = vi.hoisted(() => ({ extra: [] }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, get ENGINE_OPTIONS() { return [...actual.ENGINE_OPTIONS, ...engineOpts.extra]; } };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, frameContext: vi.fn(() => ({})) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, frameContourSilhouette: vi.fn(() => ({ primitives: [] })) };
});

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { boardWearOf } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-surface-styles.js';

const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button><button id="editorDrawerTab-layers">Brick</button>
  <div id="editorToolbarBrick"></div>
  <div id="brickToolHint"></div>
  <div id="brickBrushSection" style="display:none;">
    <div id="brickBrushProfileToggle"><button id="brickBtnProfileStripped" class="active"></button><button id="brickBtnProfileContinuous"></button></div>
    <div id="brickBrushOrientationToggle"><button id="brickBtnOrientationStretcher" class="active"></button><button id="brickBtnOrientationSoldier"></button></div>
  </div>
  <div id="brickFramePresetList"></div>
  <div id="brickBrushPresetList"></div>
  <div id="brickPatternList"></div><div id="brickRusticRow_wall" style="display:none;"><input type="range" id="brickRusticSlider_wall"><input id="brickRustic_wall"></div><div id="brickRusticRow_brush" style="display:none;"><input type="range" id="brickRusticSlider_brush"><input id="brickRustic_brush"></div>
  <label id="brickFrameBandPatternLabel">Band patterns</label><div id="brickFrameBandPatternList"></div>
  <div id="brickSetRow"></div>
  <div id="brickSizePresetList"></div>
  <input id="brickSizeSlider" type="range" min="0" max="1000" step="1" value="226"><input id="brickSize" type="number" value="0.75">
  <input id="brickGroutWidth"><input id="brickGroutDepth">
  <button id="brickBtnGroutRecessed"></button><button id="brickBtnGroutFlush"></button>
  <button id="brickBtnReliefRaised"></button><button id="brickBtnReliefCarved"></button>
  <button id="brickBtnTopOrganic" class="active"></button><button id="brickBtnTopFlat"></button>
  <div id="brickSurfaceWearRow" style="display:none;"><input type="range" id="brickSurfaceWearSlider" min="0" max="1" step="0.05"><input id="brickSurfaceWear"></div>
  <div id="brickBoardLookRow"><div id="brickBoardSetRow"></div><div id="brickBoardColourRow"></div><div id="brickBoardGroutRow"></div></div>
  <div id="brickRaisedSection"><div id="brickRaisedModeToggle"></div><input id="brickRaisedLevel"></div>
  <div id="brickSharedSet"></div><div id="brickSharedLayout"></div>
  <div id="brickLargeStonesRow" style="display:none;"><input type="range" id="brickLargeStonesSlider" min="0" max="1" step="0.05"><input id="brickLargeStones"></div>
  <span id="stripeColoursLabel">Colours</span><input type="checkbox" id="stripeThree"><button id="stripeColorsReset"></button>
  <div id="stripeColorPresets"></div><div id="stripeColorSwatches"></div><div id="stripeBrickStyles" style="display:none;"></div>
  <div id="stripeTargetHint">Tap a rail, a contour segment or a line.</div>
  <input id="brickLevel_wall" value="0"><input id="brickLevel_frame" value="0">
  <div id="brickSidebarNoBricks" style="display:none;"></div><div id="brickStartHint" style="display:none;"></div>
  <div id="brickAccentList"></div><button id="brickAccentClick">Click bricks</button>
  <div id="brickAccentLevelRow" style="display:none;"><input id="brickAccentLevel" value="0.0625"></div>
  <input id="brickReliefHeightSlider" type="range" min="-1" max="1" step="0.001"><input id="brickReliefHeight">
  <input id="brickSuppressionSlider" type="range"><input id="brickSuppression">
  <input id="brickClumpingSlider" type="range"><input id="brickClumping">
  <input id="brickSeed"><button id="brickBtnRandomSeed"></button>
`;
const $ = (id) => document.getElementById(id);
let root;
function setup(tool = 'wall') {
  root = document.createElement('div');
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  window.svgEditor = { setMode: () => {}, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }], _sketchLayer: { node: document.createElement('div') }, _undoStack: [] };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  P.brickSettings.pattern = 'stretcher';
  P.brickSettings.rusticByElement = { wall: 0, brush: 0 };
  P.brickSettings.frameBandPatterns = [];
  initBrickPanel();
  (tool === 'wall' || tool === 'frame' ? selectBrickRegion(tool) : $(`brickTool_${tool}`).click());
  vi.clearAllMocks();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); engineOpts.extra = []; });

const resetHistory = () => { globalHistoryLog.length = 0; globalRedoLog.length = 0; takeSnapshot('Initial'); };

describe('item 71: recordBoardStep -- a sidebar board change is one global step that restores its drawing', () => {
  afterEach(() => { document.getElementById('svgEditorModal')?.remove(); });

  it('the step keeps the drawing before it; Undo restores that drawing (and the P before), Redo the drawing after', () => {
    resetHistory();
    P.editorSvg = '<svg>before</svg>';
    const out = recordBoardStep('Bricks: test', () => { P.brickSettings.pattern = 'herringbone'; return 42; });
    expect(out).toBe(42);
    const step = globalHistoryLog[globalHistoryLog.length - 1];
    expect(step.label).toBe('Bricks: test');
    expect(step.restore).toEqual({ editorSvg: { before: '<svg>before</svg>' } });
    P.editorSvg = '<svg>after</svg>'; // the re-lay's own serialize lands later
    const seen = [];
    unifiedUndo((snap, restore) => seen.push(['undo', snap.label, restore]));
    unifiedRedo((snap, restore) => seen.push(['redo', snap.label, restore]));
    // only the drawing differed from Initial -- a key the global undo never restores (core/history.js UNDO_KEEPS): no
    // baseline; the step's own restore carries the drawing
    expect(seen).toEqual([['undo', 'Initial', { editorSvg: '<svg>before</svg>' }], ['redo', 'Bricks: test', { editorSvg: '<svg>after</svg>' }]]);
  });

  it('records the current board first when the newest snapshot no longer matches it', () => {
    resetHistory();
    P.brickSettings.seed = (P.brickSettings.seed || 0) + 1; // a change that took no step
    recordBoardStep('Bricks: test', () => {});
    expect(globalHistoryLog.map((s) => s.label)).toEqual(['Initial', 'Before Bricks: test', 'Bricks: test']);
  });

  it('inside the editor no global step is taken (the editor owns its undo)', () => {
    resetHistory();
    const modal = document.createElement('div'); modal.id = 'svgEditorModal'; modal.style.display = 'block'; document.body.appendChild(modal);
    let ran = false;
    recordBoardStep('Bricks: test', () => { ran = true; });
    expect(ran).toBe(true);
    expect(globalHistoryLog.map((s) => s.label)).toEqual(['Initial']);
  });
});

describe('item 71: every sidebar quick Brick pick is one global step', () => {
  afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });

  // brick regions (Fred 2026-12-25): the quick Wall pattern row moved into the Wall panel; the quick Set row is the pick left
  it('a quick Set pick: one step named after its row, keeping the drawing before it', () => {
    setup();
    resetHistory();
    P.editorSvg = '<svg>laid</svg>';
    const chip = $('brickQuick_set_7');
    chip.disabled = false; // the fixture board has no laid bricks (BRICK_CONTROL_REQUIRES greys it); the gating is not under test
    chip.click();
    const step = globalHistoryLog[globalHistoryLog.length - 1];
    expect(step.label).toBe('Bricks: Brick type · all layers');
    expect(step.restore.editorSvg.before).toBe('<svg>laid</svg>');
    expect(globalHistoryLog.map((s) => s.label)).toEqual(['Initial', 'Bricks: Brick type · all layers']); // its re-lay's commit folds into it
  });
  // brick regions (Fred 2026-12-25; ASUS matrix undo group on 4ef827db): the Wall card in the MAIN app is the editor's Wall
  // panel -- its pattern pick took no global step, so the main Undo took back the older step (the board's bricks gone)
  it('a Wall card pattern pick in the main app: one global step keeping the drawing before it; inside the editor none', () => {
    setup();
    resetHistory();
    P.editorSvg = '<svg>laid</svg>';
    const chip = $('brickPattern_herringbone');
    chip.disabled = false;
    chip.click();
    expect(P.brickSettings.pattern).toBe('herringbone');
    expect(globalHistoryLog.map((s) => s.label)).toEqual(['Initial', 'Bricks: setting']);
    expect(globalHistoryLog.at(-1).restore.editorSvg.before).toBe('<svg>laid</svg>');
    const modal = document.createElement('div'); modal.id = 'svgEditorModal'; modal.style.display = 'block'; document.body.appendChild(modal);
    $('brickPattern_stretcher').click();
    modal.remove();
    expect(globalHistoryLog.map((s) => s.label)).toEqual(['Initial', 'Bricks: setting']);
  });
});

// Seat D 2026-10-09 (the advisor's review of 96372dc): a comment typed into the grout row's declaration swallowed its
// `iconFor` -- the grout chips lost their swatches and nothing caught it. Every row that declares an icon renders one
// in EVERY chip; the grout colour row is pinned to declare one (its swatches are the only way to tell the chips apart).
describe('the sidebar quick settings render their declared icons', () => {
  afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });
  it('every iconFor row shows an svg in each chip; the grout colour chips show their swatches', async () => {
    const { BRICK_QUICK_SETTINGS, GROUT_COLOR_CHOICES } = await import('../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js');
    setup();
    const grout = BRICK_QUICK_SETTINGS.find((r) => r.id === 'groutColor');
    expect(typeof grout.iconFor).toBe('function');
    const iconRows = BRICK_QUICK_SETTINGS.filter((r) => typeof r.iconFor === 'function');
    expect(iconRows.map((r) => r.id)).toEqual(expect.arrayContaining(['brickColor', 'groutColor'])); // brick regions (Fred 2026-12-25): the pattern / frame bands rows moved to their panels
    for (const row of iconRows) {
      const chips = [...document.querySelectorAll(`[id^="brickQuick_${row.id}_"]`)];
      expect(chips.length, row.id).toBe(row.choices().length);
      for (const c of chips) expect(c.querySelector('svg'), c.id).not.toBeNull();
    }
    for (const choice of GROUT_COLOR_CHOICES) {
      const rect = $(`brickQuick_groutColor_${choice.id}`).querySelector('svg rect');
      expect(rect.getAttribute('fill'), choice.id).toBe(choice.color || '#ffffff');
    }
  });
});


// Fred 2026-12-25 ("In main, brick frame doesn't have brick color, only grout color"): the quick rows' Brick colour, right
// before Grout colour -- every element's FIELD role through the editor Colour section's setElementColour, paint only (no
// re-lay), one global step; isCurrent / Mixed read the elements' own colours; rendering the row writes nothing.
describe('the sidebar quick Brick colour row', () => {
  afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });
  const kinds = ['wall', 'frame', 'brush'];
  const tap = (id) => { const b = $(id); b.disabled = false; b.click(); }; // the fixture has no laid bricks (bricksLaid greys the row); not under test
  const mixedShown = () => $('brickQuickMixed_brickColor').style.display !== 'none';
  const active = () => [...document.querySelectorAll('[id^="brickQuick_brickColor_"].active')].map((b) => b.id);

  it('is declared right before Grout colour, one swatch chip per declared choice', async () => {
    const { BRICK_QUICK_SETTINGS, BRICK_COLOR_CHOICES } = await import('../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js');
    const ids = BRICK_QUICK_SETTINGS.map((r) => r.id);
    expect(ids.indexOf('brickColor')).toBe(ids.indexOf('groutColor') - 1);
    setup();
    for (const c of BRICK_COLOR_CHOICES) expect($(`brickQuick_brickColor_${c.id}`).querySelector('svg rect'), c.id).not.toBeNull();
    expect($(`brickQuick_brickColor_buff`).querySelector('svg rect').getAttribute('fill')).toBe('#d4b483');
  });

  it('a pick paints every element\u2019s bricks (field) and shows the Colour look: one step, nothing re-laid, the other roles kept', async () => {
    const { runBricks } = await import('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js');
    const { paletteOf } = await import('../bspline-frame-builder/b-spline-gen/html/core/bricks/palette.js');
    P.brickSettings.lookMode = 'height'; // a board saved before the Colour look
    P.brickSettings.colourByElement = { wall: {}, frame: { accent: '#123456' }, brush: {} };
    setup();
    resetHistory();
    const before = globalHistoryLog.length;
    tap('brickQuick_brickColor_buff');
    for (const k of kinds) expect(paletteOf(P.brickSettings, k).field, k).toBe('#d4b483');
    expect(P.brickSettings.colourByElement.frame.accent).toBe('#123456');
    expect(P.brickSettings.lookMode).toBe('colour');
    expect(runBricks).not.toHaveBeenCalled();
    const steps = globalHistoryLog.slice(before).map((s) => s.label).filter((l) => l === 'Bricks: Brick colour · all layers');
    expect(steps).toEqual(['Bricks: Brick colour · all layers']);
    let undone = null;
    unifiedUndo((snap) => { undone = snap; });
    expect(undone.P.brickSettings.colourByElement.wall.field ?? null).toBeNull();
    expect(undone.P.brickSettings.lookMode).toBe('height');
    expect(active()).toEqual(['brickQuick_brickColor_buff']);
  });

  it('isCurrent and Mixed follow the elements\u2019 own colours; the set\u2019s own clears them', () => {
    P.brickSettings.lookMode = 'colour';
    P.brickSettings.colourByElement = { wall: { field: '#A5432E' }, frame: {}, brush: {} }; // a per-element pick in the editor
    setup();
    expect(active()).toEqual([]);
    expect(mixedShown()).toBe(true);
    tap('brickQuick_brickColor_charcoal');
    expect(active()).toEqual(['brickQuick_brickColor_charcoal']);
    expect(mixedShown()).toBe(false);
    tap('brickQuick_brickColor_set');
    for (const k of kinds) expect(P.brickSettings.colourByElement[k].field, k).toBeNull();
    expect(active()).toEqual(['brickQuick_brickColor_set']);
    P.brickSettings.colourByElement = { wall: { field: '#a5432e' }, frame: { field: '#a5432e' }, brush: { field: '#a5432e' } };
    root.remove(); setup();
    expect(active()).toEqual(['brickQuick_brickColor_red']);
    expect(mixedShown()).toBe(false);
  });

  it('an untouched saved board: rendering the row writes nothing (its settings stay byte-identical)', () => {
    P.brickSettings.lookMode = 'height';
    delete P.brickSettings.colourByElement; // a board saved before the colour plan
    const saved = JSON.stringify(P.brickSettings);
    root = document.createElement('div'); root.innerHTML = FIXTURE; document.body.appendChild(root);
    window.svgEditor = { setMode: () => {}, _layers: [], _sketchLayer: { node: document.createElement('div') }, _undoStack: [] };
    vi.stubGlobal('requestAnimationFrame', () => 1); vi.stubGlobal('cancelAnimationFrame', () => {});
    initBrickPanel();
    expect(JSON.stringify(P.brickSettings)).toBe(saved);
    expect(active()).toEqual(['brickQuick_brickColor_set']);
  });
});

// Bricks UI review B1 (2026-12-26, live at 1400 and 390): Relief Carved, then Surface Weathered -- one main Undo took back
// both and Redo never brought Weathered back: only the re-lay commits ('generate' / 'auto') took a global step, the
// 3D-only ('surface') and next-stroke ('settings') commits none. Every released brick commit is now ONE step of its own.
describe('B1: every committed brick setting is its own main-app undo step that Redo restores', () => {
  afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });
  // (the Relief Raised | Carved pair went: bricks-ui-cleanup item 14 -- a Height below 0 carves; wear-general: the Wear slider
  // writes the board's one Wear -- read as the app does, a saved board's surface style folded in)
  const look = (snap) => [snap.P.brickSettings.reliefIn < 0 ? 'carved' : 'raised', boardWearOf(snap.P.brickSettings) > 0 ? 'weathered' : 'clean', snap.P.brickSettings.brickTopMode];

  it('a carved Height, Wear 0.5, Brick top Flat: three steps; three Undos and three Redos walk them one at a time', () => {
    delete P.brickSettings.invert; P.brickSettings.reliefIn = 0.125; P.brickSettings.surfaceStyle = 'clean'; P.brickSettings.brickTopMode = 'organic';
    setup();
    resetHistory();
    const tap = (id) => { const b = $(id); b.disabled = false; b.click(); }; // the fixture has no laid bricks (requires greys them); not under test
    const h = $('brickReliefHeightSlider'); h.disabled = false; h.value = '-0.125'; h.dispatchEvent(new Event('change'));
    const w = $('brickSurfaceWearSlider'); w.value = '0.5'; w.dispatchEvent(new Event('change')); // (the Finish row removed: the one Wear)
    tap('brickBtnTopFlat');
    expect(globalHistoryLog.map((s) => s.label)).toEqual(['Initial', 'Bricks: setting', 'Bricks: setting', 'Bricks: setting']);
    const seen = [];
    for (let i = 0; i < 3; i++) unifiedUndo((snap) => seen.push(look(snap)));
    for (let i = 0; i < 3; i++) unifiedRedo((snap) => seen.push(look(snap)));
    expect(seen).toEqual([
      ['carved', 'weathered', 'organic'], ['carved', 'clean', 'organic'], ['raised', 'clean', 'organic'],
      ['carved', 'clean', 'organic'], ['carved', 'weathered', 'organic'], ['carved', 'weathered', 'flat'],
    ]);
  });

  it('tapping the ACTIVE choice again (nothing changed) is no step', () => {
    P.brickSettings.brickTopMode = 'organic';
    setup();
    resetHistory();
    const tap = (id) => { const b = $(id); b.disabled = false; b.click(); };
    tap('brickBtnTopFlat');
    tap('brickBtnTopFlat');
    expect(globalHistoryLog.map((x) => x.label)).toEqual(['Initial', 'Bricks: setting']); // (Finish Weathered was this test's choice; the Finish row is gone)
  });

  it('a slider makes ONE step per drag (the release), none per input tick', () => {
    P.brickSettings.surfaceStyle = 'weathered';
    setup();
    resetHistory();
    const s = $('brickSurfaceWearSlider');
    for (const v of ['0.2', '0.4', '0.6']) { s.value = v; s.dispatchEvent(new Event('input')); }
    expect(globalHistoryLog.map((x) => x.label)).toEqual(['Initial']);
    s.dispatchEvent(new Event('change'));
    expect(globalHistoryLog.map((x) => x.label)).toEqual(['Initial', 'Bricks: setting']);
    expect(globalHistoryLog.at(-1).P.brickSettings.surfaceWear).toBe(0.6);
  });

  it('a next-stroke setting (Raised level) committed in the main app is a step; inside the editor none', () => {
    setup();
    resetHistory();
    const lvl = $('brickRaisedLevel');
    lvl.value = '0.2'; lvl.dispatchEvent(new Event('input')); lvl.dispatchEvent(new Event('change'));
    expect(globalHistoryLog.map((x) => x.label)).toEqual(['Initial', 'Bricks: setting']);
    const modal = document.createElement('div'); modal.id = 'svgEditorModal'; modal.style.display = 'block'; document.body.appendChild(modal);
    lvl.value = '0.3'; lvl.dispatchEvent(new Event('input')); lvl.dispatchEvent(new Event('change'));
    modal.remove();
    expect(globalHistoryLog.map((x) => x.label)).toEqual(['Initial', 'Bricks: setting']);
  });
});
