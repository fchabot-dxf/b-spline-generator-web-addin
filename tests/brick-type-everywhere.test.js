/**
 * Brick type everywhere (Fred 2026-12-28: "every wall and frame pattern that can do it should allow choosing brick types";
 * his picks: "Keep the look"; hide the types that lose a frame look; a pick of a pattern the type cannot lay moves the layer to
 * that pattern's first type). One declared table (core/bricks/library.js BRICK_TYPE_FITS), read by one function
 * (brickTypesFor): the layer's Brick type row shows the types its pattern / preset lists, plus the type it lays now (a saved
 * board's combination stays shown and active); fewer than two = the row hides.
 * (Mocks / fixture / setup: tests/frame-set-row.test.js's own.)
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
// N2 ("P.brickSettings REPLACED") re-renders every panel; MEASURED timing out at 5 s under the fleet's shared CPU (8.1 s alone
// on a loaded machine, 0.3 s on a quiet one) -- the declared heavy-test timeout, not a known failure (advisor)
vi.setConfig({ testTimeout: HEAVY_TEST_MS });
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
// A usable frame for the Frame tool (resolveFrameGeom needs a frame context + a valid silhouette).
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
// Audit C6: a Stripe style pick re-commits through commitEdit (the editor's real commit pipeline is not
// under test here).
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
// turn 199: the engine's honoured-option list, mutable so a test can stand in for "T86 item 17 landed"
const engineOpts = vi.hoisted(() => ({ extra: [] }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, get ENGINE_OPTIONS() { return [...actual.ENGINE_OPTIONS, ...engineOpts.extra]; } };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => {
  const actual = await importOriginal();
  // a FRAMED context, as the app's provider gives with a template picked (item 66: no templateId = the board rectangle)
  return { ...actual, frameContext: vi.fn(() => ({ defs: { templates: [] }, record: { templateId: 'template_1' } })) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, frameContourSilhouette: vi.fn(() => ({ primitives: [] })) };
});

import {
  initBrickPanel, setWallPattern, setFrameBandPreset, selectSet, setBrickSize, setInvert, setSeed, generateBricks,
  setBrickTopMode, setSurfaceStyle, setStripeStyle, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks, runBricksPreview, buildRibbonPrimitives, elementSetId, isRockFrame } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { frameContext } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { FRAME_NEEDS_A_FRAME } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { setFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { showToast } from '../bspline-frame-builder/b-spline-gen/html/core/toast.js';
import { deselectTool } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button>
  <div id="editorToolbarBrick"></div>
  <div id="brickToolHint"></div>
  <div id="brickBrushSection" style="display:none;">
    <div id="brickBrushProfileToggle"><button id="brickBtnProfileStripped" class="active"></button><button id="brickBtnProfileContinuous"></button></div>
    <div id="brickBrushOrientationToggle"><button id="brickBtnOrientationStretcher" class="active"></button><button id="brickBtnOrientationSoldier"></button></div>
  </div>
  <div id="brickFramePresetList"></div>
  <div id="brickBrushPresetList"></div>
  <div id="brickPatternList"></div>
  <label id="brickFrameBandPatternLabel">Band patterns</label><div id="brickFrameBandPatternList"></div>
  <div id="brickSetRow"></div>
  <div id="brickSizePresetList"></div>
  <input id="brickSizeSlider" type="range" min="0" max="1000" step="1" value="226"><input id="brickSize" type="number" value="0.75">
  <input id="brickGroutWidth"><input id="brickGroutDepth">
  <button id="brickBtnGroutRecessed"></button><button id="brickBtnGroutFlush"></button>
  <button id="brickBtnReliefRaised"></button><button id="brickBtnReliefCarved"></button>
  <button id="brickBtnTopOrganic" class="active"></button><button id="brickBtnTopFlat"></button>
  <div id="brickSurfaceStyleToggle"></div>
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
  <input id="brickReliefHeightSlider" type="range" min="0" max="1" step="0.001"><input id="brickReliefHeight">
  <input id="brickSuppressionSlider" type="range"><input id="brickSuppression">
  <input id="brickClumpingSlider" type="range"><input id="brickClumping">
  <input id="brickSeed"><button id="brickBtnRandomSeed"></button>
`;

const $ = (id) => document.getElementById(id);
const fire = (id, value, type) => { $(id).value = String(value); $(id).dispatchEvent(new Event(type)); };
const firstInactive = (sel) => [...document.querySelectorAll(sel)].find((b) => !b.disabled && !b.classList.contains('active'));
const pending = () => $('brickGenerate').classList.contains('pending');

let root;
function setup(tool) {
  root = document.createElement('div');
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  // A Bricks layer + a runBricks mock honouring the real contract: the laid key is stamped on it.
  window.svgEditor = { setMode: () => {}, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }], _sketchLayer: { node: document.createElement('div') } };
  // ...and, like the real one, it leaves the laid kinds' bricks on the canvas (audit v2 N4/N5 read them)
  runBricks.mockImplementation((ed, _s, _fg, opts) => {
    // the real contract (item 22): each laid element's RECORD carries the key
    for (const kind of opts?.kinds || []) {
      const node = ed._sketchLayer?.node;
      if (!node?.querySelector) continue;
      const rk = kind === 'wall' ? 'wall-full' : kind;
      let rec = node.querySelector(`[data-brick-record="${rk}"]`);
      if (!rec) { rec = document.createElement('g'); rec.setAttribute('data-brick-record', rk); node.appendChild(rec); }
      if (opts.laidKey != null) rec.setAttribute('data-brick-laid', opts.laidKey);
    }
    const node = ed._sketchLayer?.node;
    for (const kind of opts?.kinds || []) {
      if (!node?.appendChild || node.querySelector(`[data-brick="${kind}"]`)) continue;
      const el = document.createElement('polygon');
      el.setAttribute('data-brick-gen', '1'); el.setAttribute('data-brick', kind);
      node.appendChild(el);
    }
  });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  P.brickSettings.pattern = 'stretcher';
  P.brickSettings.frameBandPreset = 'single_soldier';
  P.brickSettings.frameBandPatterns = [];
  P.brickSettings.setIds = { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }; // item 23: per element
  P.brickSettings.wallStoneSetId = null; // (a stone pattern's own type: none picked)
  P.brickSettings.invert = false;
  initBrickPanel();
  (tool === 'wall' || tool === 'frame' ? selectBrickRegion(tool) : $(`brickTool_${tool}`).click()); // audit C2: selecting the tool only shows its settings...
  if (tool === 'wall' || tool === 'frame') $('brickGenerate').click(); // ...Generate lays it and records what was laid
  vi.clearAllMocks();
}
afterEach(() => { root?.remove(); root = null; window.svgEditor = null; vi.unstubAllGlobals(); });

import { brickLayInput, wallLayoutFor, withWallFields } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { generateBricks as layBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { BRICK_TYPE_FITS, FRAME_PICKER } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';

const shownSets = () => [...document.querySelectorAll('#brickSetRow button')].filter((b) => b.style.display !== 'none').map((b) => Number(b.id.replace('brickSet_', '')));
const activeSet = () => [...document.querySelectorAll('#brickSetRow button.active')].map((b) => Number(b.id.replace('brickSet_', '')));
const rowShown = () => $('brickSharedSet').style.display !== 'none' && !$('brickSharedSet').classList.contains('hidden');
const RED = 1, ROCKS = 3, GREY = 4, STONE = 5, ASHLAR = 6;

describe('the engine lays the picked type', () => {
  const board = { _mW: 4, _mH: 4, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
  const lay = (extra) => {
    const s = { ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), frameBandPreset: 'none', ...extra };
    const input = brickLayInput(board, s, null);
    return { s, input, bricks: layBricks(input).bricks };
  };
  it('a stone pattern lays the type picked for it (Fieldstone in Grey stone faces)', () => {
    const { s, bricks } = lay({ pattern: 'fieldstone', wallStoneSetId: STONE });
    expect(elementSetId(s, 'wall')).toBe(STONE);
    expect(bricks.length).toBeGreaterThan(5);
    expect(bricks.every((b) => /^gs_/.test(b.sampleId))).toBe(true);
  });
  it('a saved stone wall (no pick of its own) keeps its pattern\'s own set', () => {
    const { s, bricks } = lay({ pattern: 'fieldstone', setIds: { wall: RED, frame: RED, brush: RED, raisedBrush: RED } });
    expect(elementSetId(s, 'wall')).toBe(ROCKS);
    expect(bricks.every((b) => /^stone_/.test(b.sampleId))).toBe(true);
  });
  it('a wall area painted before (its snapshot has no stone type) keeps its pattern\'s own set when the wall picks one', () => {
    const shared = { ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), pattern: 'fieldstone', wallStoneSetId: STONE };
    const olderArea = { pattern: 'fieldstone', setIds: { wall: RED } };
    expect(elementSetId(withWallFields(shared, olderArea), 'wall')).toBe(ROCKS);
    expect(elementSetId(withWallFields(shared, { ...olderArea, wallStoneSetId: ASHLAR }), 'wall')).toBe(ASHLAR);
  });
  it('Grey stone on a bond lays the bond (rectangular courses of its faces), not its own coursed rubble', () => {
    const { s, input, bricks } = lay({ pattern: 'stretcher', setIds: { wall: STONE, frame: RED, brush: RED, raisedBrush: RED } });
    expect(input.set.layout).toBe('bond');
    expect(wallLayoutFor(s)).toBe('bond');
    expect(bricks.every((b) => /^gs_/.test(b.sampleId))).toBe(true);
    // a 4 x 4 board in courses: most pieces whole rectangles (coursed rubble lays none with 4 corners)
    expect(bricks.filter((b) => b.polygon.length === 4).length / bricks.length).toBeGreaterThan(0.5);
  });
});

describe('the Brick type row offers what each pattern can lay (Fred: keep the look)', () => {
  it('every Brick frame picker entry declares its own row (a new entry is never left on the older presets\' offer)', () => {
    for (const e of FRAME_PICKER) expect(Object.keys(BRICK_TYPE_FITS.frame), e.id).toContain(e.id);
  });
  it('sits right after the pattern / preset row in the Wall and the Brick frame', () => {
    const rows = (tab) => BRICK_TAB_SECTIONS[tab].sections.find((s) => s.id === 'bricks').rows;
    expect(rows('wall').indexOf('brickSharedSet')).toBe(rows('wall').indexOf('brickWallPatternRow') + 1);
    expect(rows('frame').indexOf('brickSharedSet')).toBe(rows('frame').indexOf('brickFrameOptionsRow') + 1);
  });
  it('Wall bonds and weaves: Red brick, Grey brick, Grey stone (the square stones lose the bond)', () => {
    setup('wall');
    expect(shownSets()).toEqual([RED, GREY, STONE]);
    setWallPattern('herringbone');
    expect(shownSets()).toEqual([RED, GREY, STONE]);
  });
  it('Wall tiles and stone patterns: every type', () => {
    setup('wall');
    setWallPattern('hexagon');
    expect(shownSets()).toEqual([RED, ROCKS, GREY, STONE, ASHLAR]);
    setWallPattern('coursed_rubble');
    expect(shownSets()).toEqual([RED, ROCKS, GREY, STONE, ASHLAR]);
  });
  it('Fieldstone: its own White rocks active; Grey stone picked keeps the pattern and lays Grey stone', () => {
    setup('wall');
    setWallPattern('fieldstone');
    expect(activeSet()).toEqual([ROCKS]);
    $('brickSet_5').click();
    expect(P.brickSettings.pattern).toBe('fieldstone');
    expect(elementSetId(P.brickSettings, 'wall')).toBe(STONE);
    expect(activeSet()).toEqual([STONE]);
    // ...and the brick type kept for the bonds comes back with a bond
    setWallPattern('stretcher');
    expect(elementSetId(P.brickSettings, 'wall')).toBe(RED);
  });
  it('Wall None: no Brick type row (nothing is laid)', () => {
    setup('wall');
    expect(rowShown()).toBe(true);
    setWallPattern('none');
    expect(rowShown()).toBe(false);
  });
  it('Brick frame: Plain every type; Mixed and Raised the brick types; Quoin + Grey ashlar', () => {
    setup('frame');
    setFrameBandPreset('plain_soldier_1');
    expect(shownSets()).toEqual([RED, ROCKS, GREY, STONE, ASHLAR]);
    setFrameBandPreset('craftsman_apron');
    expect(shownSets()).toEqual([RED, GREY]);
    setFrameBandPreset('zigzag_band');
    expect(shownSets()).toEqual([RED, GREY]);
    setFrameBandPreset('plain_soldier_2_quoin');
    expect(shownSets()).toEqual([RED, GREY, ASHLAR]);
    setFrameBandPreset('arch_keystone');
    expect(shownSets()).toEqual([RED, ROCKS, GREY, STONE, ASHLAR]);
  });
  it('Brick frame None: no Brick type row', () => {
    setup('frame');
    setFrameBandPreset('none');
    expect(rowShown()).toBe(false);
  });
  it('Strokes: Red brick, Grey brick, Grey stone', () => {
    setup('brush');
    expect(shownSets()).toEqual([RED, GREY, STONE]);
  });
});

describe('a type the new pattern cannot lay (Fred: the layer moves to its first type, on the user\'s own pick only)', () => {
  it('Brick frame: Plain + Grey stone, Raised picked -> Red brick', () => {
    setup('frame');
    setFrameBandPreset('plain_soldier_1');
    $('brickSet_5').click();
    expect(elementSetId(P.brickSettings, 'frame')).toBe(STONE);
    setFrameBandPreset('zigzag_band');
    expect(elementSetId(P.brickSettings, 'frame')).toBe(RED);
    expect(activeSet()).toEqual([RED]);
  });
  it('Brick frame: a White rocks frame picking Raised leaves rock -> Red brick', () => {
    setup('frame');
    setFrameBandPreset('plain_soldier_1');
    $('brickSet_3').click();
    expect(isRockFrame(P.brickSettings)).toBe(true);
    setFrameBandPreset('diaper_lattice');
    expect(isRockFrame(P.brickSettings)).toBe(false);
    expect(elementSetId(P.brickSettings, 'frame')).toBe(RED);
  });
  it('Wall: Hexagon in White rocks, Stretcher picked -> Red brick', () => {
    setup('wall');
    setWallPattern('hexagon');
    $('brickSet_3').click();
    expect(elementSetId(P.brickSettings, 'wall')).toBe(ROCKS);
    setWallPattern('stretcher');
    expect(elementSetId(P.brickSettings, 'wall')).toBe(RED);
  });
  it('a saved board keeps its combination: Raised + Grey stone shown, active and not rewritten', () => {
    root = document.createElement('div');
    root.innerHTML = FIXTURE;
    document.body.appendChild(root);
    window.svgEditor = { setMode: () => {}, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }], _sketchLayer: { node: document.createElement('div') } };
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    P.brickSettings.pattern = 'stretcher';
    P.brickSettings.frameBandPreset = 'zigzag_band';
    P.brickSettings.frameBandPatterns = [];
    P.brickSettings.setIds = { wall: 1, frame: 5, brush: 1, raisedBrush: 1 };
    initBrickPanel();
    selectBrickRegion('frame');
    expect(P.brickSettings.setIds.frame).toBe(STONE);
    expect(shownSets()).toEqual([RED, GREY, STONE]);
    expect(activeSet()).toEqual([STONE]);
  });
});
