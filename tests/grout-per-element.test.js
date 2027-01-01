/**
 * Grout per element (advisor; Fred: rubble gets wider joints) -- superseded by general-size (Fred 2027-01-01, "I dont want to
 * decide per element"): the joint width is the board's ONE (brickSettings.groutWidthIn; a saved board's groutByElement folded in
 * on read); the Grout box (General's) edits it and every element lays it; a set change keeps the joint it had (Fred 2026-12-31:
 * the joint is not part of the type). The saved-board migration 'grout-per-element' still runs on a board from before it.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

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

import { initBrickPanel, setWallPattern, selectSet, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks, groutWidthOf, elementSettings, ROCK_SET_ID } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { brickSetById as setForId } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS }); // the full parallel suite timed these out at 5 s (2026-10-05, seat C 02); alone they pass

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
  <input id="brickReliefHeightSlider" type="range" min="0" max="1" step="0.001"><input id="brickReliefHeight">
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
  P.brickSettings.frameBandPatterns = [];
  initBrickPanel();
  (tool === 'wall' || tool === 'frame' ? selectBrickRegion(tool) : $(`brickTool_${tool}`).click());
  vi.clearAllMocks();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); engineOpts.extra = []; });

const shown = (id) => $(id).style.display !== 'none';

const box = () => $('brickGroutWidth');
const type = (v) => { box().value = String(v); box().dispatchEvent(new Event('change')); };

const clearJoint = () => { delete P.brickSettings.groutByElement; P.brickSettings.groutWidthIn = null; };
const widths = () => ['wall', 'frame', 'brush'].map((k) => elementSettings(P.brickSettings, k).grout.widthIn);

describe('the board\'s one joint width (general-size)', () => {
  it('the box edits the board\'s joint: every element takes it; every region shows the same', () => {
    setup('frame');
    clearJoint();
    type(0.06);
    expect(P.brickSettings.groutWidthIn).toBe(0.06);
    expect(widths()).toEqual([0.06, 0.06, 0.06]);
    selectBrickRegion('wall');
    expect(Number(box().value)).toBe(0.06);
  });
  it('a Fieldstone pick makes the wall rock: the joint stays as it was (Fred 2026-12-31: the joint is not part of the type)', () => {
    setup('wall');
    delete P.brickSettings.groutByElement;
    P.brickSettings.groutWidthIn = 0.05;
    setWallPattern('fieldstone');
    expect(groutWidthOf(P.brickSettings)).toBe(0.05);
    expect(Number(box().value)).toBe(0.05);
    expect(runBricks).toHaveBeenCalled(); // and the stones re-lay
  });
  it('a Fieldstone pick with no own joint freezes the joint it had (the Red brick\u2019s), not the rock set\u2019s wider one', () => {
    clearJoint(); // (before init: the panel's baseline reads it)
    setup('wall');
    const before = groutWidthOf(P.brickSettings);
    setWallPattern('fieldstone');
    expect(groutWidthOf(P.brickSettings)).toBe(before);
    expect(P.brickSettings.groutWidthIn).toBe(before); // frozen as the board's own
    expect(setForId(ROCK_SET_ID).grout.widthIn).toBeGreaterThan(before);
  });
  it('the same set picked again changes nothing', () => {
    setup('wall');
    delete P.brickSettings.groutByElement;
    P.brickSettings.groutWidthIn = 0.05;
    selectSet(1, 'auto', ['wall']);
    expect(P.brickSettings.groutWidthIn).toBe(0.05);
  });
});

describe("migration 'grout-per-element'", () => {
  const m = () => MIGRATIONS.find((x) => x.id === 'grout-per-element');
  it('runs after brick-set-per-element; a saved board keeps its exact width on every element', () => {
    const ids = MIGRATIONS.map((x) => x.id);
    expect(ids.indexOf('grout-per-element')).toBeGreaterThan(ids.indexOf('brick-set-per-element'));
    const p = { brickSettings: { setIds: { wall: 1 }, grout: { widthIn: 0.05, depthIn: 0.04, profile: 'flush' } } };
    expect(m().when(p)).toBe(true);
    m().apply(p);
    expect(p.brickSettings.groutByElement).toEqual({ wall: 0.05, frame: 0.05, brush: 0.05 });
    expect(p.brickSettings.grout).toEqual({ depthIn: 0.04, profile: 'flush' });
    expect(m().when(p)).toBe(false); // once
    // general-size: a board holding the one joint width never runs it (it would write the per-element map back)
    expect(m().when({ brickSettings: { setIds: { wall: 1 }, grout: { widthIn: 0.05 }, groutWidthIn: 0.04 } })).toBe(false);
  });
});
