/**
 * F35 item 14 (panel side): the Tiles family in the Wall grid (a heading declared on the family) and a pattern's
 * declared params as chips under the grid (the user's pick kept per pattern, re-laid at once).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';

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
  <div id="brickAccentList"></div><div id="brickAccentOptionsRow" style="display:none;"></div><button id="brickAccentClick">Click bricks</button>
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
  P.brickSettings.rusticByElement = { wall: 0, brush: 0 };
  P.brickSettings.frameBandPatterns = [];
  initBrickPanel();
  (tool === 'wall' || tool === 'frame' ? selectBrickRegion(tool) : $(`brickTool_${tool}`).click());
  vi.clearAllMocks();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); engineOpts.extra = []; });

const shown = (id) => $(id).style.display !== 'none';


describe('F35 item 14: the Tiles in the Wall grid + their param chips', () => {
  beforeEach(() => { P.brickSettings.patternParams = {}; P.brickSettings.pattern = 'stretcher'; });
  it('the grid shows a Tiles heading before the tile patterns, each an icon button', () => {
    setup('wall');
    const heading = $('brickPatternFamily_tiles');
    expect(heading && heading.textContent).toBe('Tiles');
    const after = [];
    for (let n = heading.nextElementSibling; n && after.length < 6; n = n.nextElementSibling) after.push(n.id);
    expect(after).toEqual(['square_grid', 'square_diamond', 'octagon_square', 'hexagon', 'lozenge', 'framed_square'].map((id) => `brickPattern_${id}`));
  });
  it('a pattern with declared params shows its chips (the default active); one without shows none', () => {
    setup('wall');
    $('brickPattern_square_grid').click();
    expect($('brickPatternParams').style.display).toBe('none');
    $('brickPattern_octagon_square').click();
    expect($('brickPatternParams').style.display).toBe('');
    const chips = [0, 1, 2].map((i) => $(`brickPatternParam_ratio_${i}`));
    expect(chips.every(Boolean)).toBe(true);
    expect(chips.map((c) => c.classList.contains('active'))).toEqual([false, true, false]);
  });
  it('a chip stores the pick for THAT pattern and re-lays at once', () => {
    setup('wall');
    $('brickPattern_octagon_square').click();
    runBricks.mockClear();
    $('brickPatternParam_ratio_2').click();
    expect(P.brickSettings.patternParams).toEqual({ octagon_square: { ratio: 0.58 } });
    expect(runBricks).toHaveBeenCalled();
    expect($('brickPatternParam_ratio_2').classList.contains('active')).toBe(true);
  });
});

describe('Wall presets (Fred 2026-12-28): Banded running bond + European fan in the grid, the Zigzag band height chips', () => {
  beforeEach(() => { P.brickSettings.patternParams = {}; P.brickSettings.pattern = 'stretcher'; P.brickSettings.accent = { preset: 'none', levelIn: 0.0625, clicks: [] }; });
  it('Banded running bond sits beside Stretcher; European fan is in the Tiles; each an engine-drawn icon that lays', () => {
    setup('wall');
    expect($('brickPattern_stretcher').nextElementSibling.id).toBe('brickPattern_banded_running');
    let n = $('brickPatternFamily_tiles');
    const tiles = [];
    for (n = n.nextElementSibling; n && n.id.startsWith('brickPattern_'); n = n.nextElementSibling) tiles.push(n.id);
    expect(tiles).toContain('brickPattern_european_fan');
    for (const id of ['banded_running', 'european_fan']) {
      expect($(`brickPattern_${id}`).querySelector('svg polygon'), id).toBeTruthy();
      runBricks.mockClear();
      $(`brickPattern_${id}`).click();
      expect(P.brickSettings.pattern).toBe(id);
      expect(runBricks).toHaveBeenCalled();
    }
  });
  it('the Zigzag band shows its declared height chips (the default active); a preset without options shows none', () => {
    setup('wall');
    expect($('brickAccentOptionsRow').style.display).toBe('none');
    $('brickAccent_zigzagBand').click();
    expect($('brickAccentOptionsRow').style.display).toBe('');
    const chips = [0, 1, 2, 3].map((i) => $(`brickAccentOption_zoneFrom_${i}`));
    expect(chips.map((c) => c.textContent)).toEqual(['Low', 'Mid-low', 'Mid-high', 'High']);
    expect(chips.map((c) => c.classList.contains('active'))).toEqual([false, false, true, false]);
    $('brickAccent_checker').click();
    expect($('brickAccentOptionsRow').style.display).toBe('none');
  });
  it('a chip stores the pick for the Zigzag band (a re-mask, no re-lay) and shows it active', () => {
    setup('wall');
    $('brickAccent_zigzagBand').click();
    runBricks.mockClear();
    $('brickAccentOption_zoneFrom_0').click();
    expect(P.brickSettings.accent.params).toEqual({ zigzagBand: { zoneFrom: 0.15 } });
    expect(P.brickSettings.accent.preset).toBe('zigzagBand');
    expect(runBricks).not.toHaveBeenCalled();
    expect($('brickAccentOption_zoneFrom_0').classList.contains('active')).toBe(true);
  });
});

describe('diamond-band (owner 2026-12-28): the Diamond band\'s declared chips and its Ridge angle, kept per preset', () => {
  beforeEach(() => { P.brickSettings.patternParams = {}; P.brickSettings.pattern = 'stretcher'; P.brickSettings.accent = { preset: 'none', levelIn: 0.0625, clicks: [] }; });
  it('Bands 1 / 2 / 3 (2 active) and Centre panel Off / Diamond (Off active), the Ridge angle row, no Level row', () => {
    setup('wall');
    $('brickAccent_diamondBand').click();
    expect(P.brickSettings.accent.preset).toBe('diamondBand');
    expect($('brickAccentOptionsRow').style.display).toBe('');
    const count = [0, 1, 2].map((i) => $(`brickAccentOption_count_${i}`));
    expect(count.map((c) => c.textContent)).toEqual(['1', '2', '3']);
    expect(count.map((c) => c.classList.contains('active'))).toEqual([false, true, false]);
    const centre = [0, 1].map((i) => $(`brickAccentOption_centrePanel_${i}`));
    expect(centre.map((c) => c.textContent)).toEqual(['Off', 'Diamond']);
    expect(centre.map((c) => c.classList.contains('active'))).toEqual([true, false]);
    expect($('brickAccentRidgeRow').style.display).toBe('');
    expect($('brickAccentRidge').value).toBe('90');
    expect($('brickAccentLevelRow').style.display).toBe('none');
  });
  it('a chip stores the pick under accent.params.diamondBand and re-lays the wall (the lay reads it)', () => {
    setup('wall');
    $('brickAccent_diamondBand').click();
    runBricks.mockClear();
    $('brickAccentOption_centrePanel_1').click();
    expect(P.brickSettings.accent.params).toEqual({ diamondBand: { centrePanel: 'diamond' } });
    expect(runBricks).toHaveBeenCalled();
    expect($('brickAccentOption_centrePanel_1').classList.contains('active')).toBe(true);
    runBricks.mockClear();
    $('brickAccentOption_count_2').click();
    expect(P.brickSettings.accent.params).toEqual({ diamondBand: { centrePanel: 'diamond', count: 3 } });
    expect(runBricks).toHaveBeenCalled();
  });
  it('the Ridge angle is kept per preset: the band\'s and the Diamond dogtooth panel\'s apart', () => {
    setup('wall');
    $('brickAccent_diamondBand').click();
    runBricks.mockClear();
    $('brickAccentRidge').value = '30';
    $('brickAccentRidge').dispatchEvent(new Event('change'));
    expect(P.brickSettings.accent.params).toEqual({ diamondBand: { ridgeAngle: 30 } });
    expect(runBricks).toHaveBeenCalled();
    $('brickAccent_dogtoothPanel').click();
    expect($('brickAccentRidge').value).toBe('90');
    $('brickAccentRidge').value = '50';
    $('brickAccentRidge').dispatchEvent(new Event('change'));
    expect(P.brickSettings.accent.params).toEqual({ diamondBand: { ridgeAngle: 30 }, dogtoothPanel: { ridgeAngle: 50 } });
    $('brickAccent_diamondBand').click();
    expect($('brickAccentRidge').value).toBe('30');
  });
});
