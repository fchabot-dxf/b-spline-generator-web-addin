/**
 * F35 item 29 (a) + (b): the RUSTIC slider (Uneven lengths, the board's one since general-size 2027-01-01; hidden until the
 * engine lists 'rustic', seat B T86-22) and WEAR on rock walls (the existing Weathered Wear slider must show for a
 * fieldstone wall too: the engine side is seat B's T86-23).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
const engineOpts = vi.hoisted(() => ({ extra: [], without: ['rustic'] })); // T86 item 22 lists rustic: test both states
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, get ENGINE_OPTIONS() { return [...actual.ENGINE_OPTIONS.filter((o) => !engineOpts.without.includes(o)), ...engineOpts.extra]; } };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, frameContext: vi.fn(() => ({})) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, frameContourSilhouette: vi.fn(() => ({ primitives: [] })) };
});

import { initBrickPanel, setUnevenLengths, setWallPattern, setWear, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks, isRunningBond } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';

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
  <div id="brickPatternList"></div><div id="brickUnevenRow" style="display:none;"><input type="range" id="brickUnevenSlider"><input id="brickUneven"></div>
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
  delete P.brickSettings.rusticByElement;
  P.brickSettings.unevenLengths = 0;
  P.brickSettings.frameBandPatterns = [];
  initBrickPanel();
  (tool === 'wall' || tool === 'frame' ? selectBrickRegion(tool) : $(`brickTool_${tool}`).click());
  vi.clearAllMocks();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); engineOpts.extra = []; });

const shown = (id) => $(id).style.display !== 'none';

describe('item 29 (a): Rustic', () => {
  it('a running bond = a coursed pattern whose courses stagger (from BRICK_PATTERNS, not a name list)', () => {
    expect(isRunningBond('stretcher')).toBe(true);
    expect(isRunningBond('header')).toBe(true);
    for (const p of ['stack', 'soldier', 'flemish', 'herringbone', 'fieldstone', 'none']) expect(isRunningBond(p), p).toBe(false);
  });
  // general-size (Fred 2027-01-01, "I dont want to decide per element"): ONE Uneven lengths row (General's), the board's value
  // every element reads where its lay takes it (a running-bond Wall, a Brick frame preset that takes it, a Striped stroke)
  it('hidden until the engine lists rustic -- then the one row shows, whatever the Wall pattern (the frame and strokes read it too)', () => {
    setup();
    expect(shown('brickUnevenRow')).toBe(false);
    root.remove(); engineOpts.extra = ['rustic'];
    setup();
    expect(shown('brickUnevenRow')).toBe(true);
    setWallPattern('stack');
    expect(shown('brickUnevenRow')).toBe(true);
  });
  it('the board\'s one value: it re-lays, clamps to 0..1, and a new stroke freezes it', () => {
    engineOpts.extra = ['rustic'];
    setup();
    setUnevenLengths(0.4);
    expect(P.brickSettings.unevenLengths).toBe(0.4);
    expect(runBricks).toHaveBeenCalledTimes(1);
    setUnevenLengths(1.7); // clamped to 0..1
    expect(P.brickSettings.unevenLengths).toBe(1);
    $('brickTool_brush').click();
    expect(window.svgEditor._brickStrokeOverrides().rustic).toBe(1);
  });
});

describe('item 29 (b): Wear on rocks', () => {
  it('the Wear slider shows for a rock (fieldstone) wall exactly as for bricks -- the board\'s one Wear, whatever the Finish (wear-general)', () => {
    setup();
    setWear(0.5);
    expect(shown('brickSurfaceWearRow')).toBe(true);
    setWallPattern('fieldstone');
    setWear(0.5);
    expect(shown('brickSurfaceWearRow')).toBe(true);
    setWear(0);
    expect(shown('brickSurfaceWearRow')).toBe(true);
  });
});
