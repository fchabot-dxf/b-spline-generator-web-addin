/**
 * Fred 2026-12-28 (Uneven lengths on the Brick frame): the frame lays Uneven lengths on a preset that takes it (library.js
 * frameTakesUnevenLengths: plain course bands; tests/frame-uneven-lengths.test.js). general-size (Fred 2027-01-01, "I dont want to
 * decide per element"): the value is the board's ONE (brickSettings.unevenLengths), General's row (brickUnevenRow, in its Bricks section) --
 * the Brick frame's own row (brickRusticRow_frame, shown per preset) left with it. Its value re-lays the frame.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
const engineOpts = vi.hoisted(() => ({ extra: [], without: [] }));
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

import { initBrickPanel, setUnevenLengths, setFrameBandPreset, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';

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
function setup(preset) {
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
  P.brickSettings.frameBandPreset = preset;
  initBrickPanel();
  selectBrickRegion('frame');
  vi.clearAllMocks();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });
const shown = (id) => $(id).style.display !== 'none';

describe('Brick frame: Uneven lengths (General\'s one row)', () => {
  it('the row shows (the engine lists rustic) whatever the frame preset: the value is the board\'s, the Wall and strokes read it too', () => {
    setup('plain_soldier_1');
    expect(shown('brickUnevenRow')).toBe(true);
    for (const preset of ['dentil_corbel', 'arch_keystone', 'plain_soldier_1_quoin', 'plain_header_1']) {
      setFrameBandPreset(preset);
      expect(shown('brickUnevenRow'), preset).toBe(true);
    }
    expect($('brickRusticRow_frame')).toBeNull();
  });
  it('its value is the board\'s one (unevenLengths) and re-lays; the slider shows it; a saved per-element map goes', () => {
    setup('plain_soldier_1');
    P.brickSettings.rusticByElement = { wall: 0, frame: 0.3, brush: 0 }; // a saved board's
    setUnevenLengths(0.5);
    expect(P.brickSettings.unevenLengths).toBe(0.5);
    expect(P.brickSettings.rusticByElement).toBeUndefined();
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(Number($('brickUnevenSlider').value)).toBe(0.5);
  });
  it('declared: the label from core/frame-labels.js, the row in General\'s Bricks (no More: one-more-toggle); no layer declares it', () => {
    expect(UI_LABELS.unevenLengths).toBe('Uneven lengths');
    expect(BRICK_TAB_SECTIONS.general.sections.find((s) => s.id === 'bricks').rows).toContain('brickUnevenRow');
    for (const tab of ['wall', 'frame', 'brush']) {
      const rows = BRICK_TAB_SECTIONS[tab].sections.flatMap((s) => s.rows);
      expect(rows.filter((r) => /Rustic|Uneven/.test(r)), tab).toEqual([]);
    }
  });
});
