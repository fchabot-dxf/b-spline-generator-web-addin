/**
 * Fred 2026-12-28 (Uneven lengths on the Brick frame; the advisor relaying Fred: "In preset that cant use it dont show it"):
 * the Brick frame's Uneven lengths row (brickRusticRow_frame, brickSettings.rusticByElement.frame) shows on a preset that takes
 * it (library.js frameTakesUnevenLengths: plain course bands) and is HIDDEN on a motif preset (dentil...), a quoin preset and
 * the arch -- as the Wall's Rustic row is off a running bond. Its value re-lays the frame.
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

import { initBrickPanel, setRustic, setFrameBandPreset, setFrameBandPattern, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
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
  <div id="brickPatternList"></div><div id="brickRusticRow_wall" style="display:none;"><input type="range" id="brickRusticSlider_wall"><input id="brickRustic_wall"></div><div id="brickRusticRow_frame" style="display:none;"><input type="range" id="brickRusticSlider_frame"><input id="brickRustic_frame"></div><div id="brickRusticRow_brush" style="display:none;"><input type="range" id="brickRusticSlider_brush"><input id="brickRustic_brush"></div>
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
let root;
function setup(preset) {
  root = document.createElement('div');
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  window.svgEditor = { setMode: () => {}, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }], _sketchLayer: { node: document.createElement('div') }, _undoStack: [] };
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  P.brickSettings.pattern = 'stretcher';
  P.brickSettings.rusticByElement = { wall: 0, brush: 0 };
  P.brickSettings.frameBandPatterns = [];
  P.brickSettings.frameBandPreset = preset;
  initBrickPanel();
  selectBrickRegion('frame');
  vi.clearAllMocks();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });
const shown = (id) => $(id).style.display !== 'none';

describe('Brick frame: Uneven lengths row', () => {
  it('shown on a plain soldier preset, hidden on dentil presets, a quoin preset and the arch -- following the preset pick', () => {
    setup('plain_soldier_1');
    expect(shown('brickRusticRow_frame')).toBe(true);
    for (const [preset, show] of [['crenellated_battlement', false], ['dentil_corbel', false], ['plain_soldier_2', true], ['arch_keystone', false],
      ['plain_soldier_1_quoin', false], ['craftsman_apron', true], ['zigzag_band', false], ['plain_header_1', true]]) {
      setFrameBandPreset(preset);
      expect(shown('brickRusticRow_frame'), preset).toBe(show);
    }
  });
  it('an Edit-bands change to an alternating bond hides it; back to a course shows it', () => {
    setup('plain_soldier_1');
    setFrameBandPattern(0, 'flemish');
    expect(shown('brickRusticRow_frame')).toBe(false);
    setFrameBandPattern(0, 'stretcher');
    expect(shown('brickRusticRow_frame')).toBe(true);
  });
  it('its value is the frame\'s own (rusticByElement.frame) and re-lays the frame; the slider shows it', () => {
    setup('plain_soldier_1');
    setRustic('frame', 0.5);
    expect(P.brickSettings.rusticByElement).toEqual({ wall: 0, brush: 0, frame: 0.5 });
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(Number($('brickRusticSlider_frame').value)).toBe(0.5);
  });
  it('declared: the label from core/frame-labels.js, the row in the Brick frame layer block (More, beside its Lift)', () => {
    expect(UI_LABELS.unevenLengths).toBe('Uneven lengths');
    const more = BRICK_TAB_SECTIONS.frame.sections.find((s) => s.id === 'more');
    expect(more.rows.indexOf('brickRusticRow_frame')).toBe(more.rows.indexOf('brickLevelRow_frame') - 1);
  });
});
