/**
 * frame-accent-lift (Fred 2026-12-29, the Banded arch's raised band and keystone: "these should be considered accents, and
 * adjustable"): the Brick frame layer's Accent lift row (brickFrameAccentLiftRow, brickSettings.frameAccentLiftIn) shows only
 * while the frame lays a raised or recessed piece -- every arch, a motif band, a raised Corners pick -- and is hidden on plain
 * bands; an untouched row shows the step the board's relief rule lays today and writes nothing; a value re-lays the frame.
 * Declared in the frame's Bricks section (out of More, Easy too) with the accentLift label and the lift icon.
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

import { initBrickPanel, setFrameBandPreset, setFrameQuoin, setFrameAccentLift, selectBrickRegion, useNewBrickHeights, keepsOldBrickHeights } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_ROW_ICONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { ACCENT_LEVEL_RANGE } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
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
  <div id="brickFrameAccentLiftRow" style="display:none;"><input type="number" id="brickFrameAccentLift" value="0.025"></div>
  <div id="brickNewHeightsRow" style="display:none;"><button type="button" id="brickNewHeights">Use new brick heights</button></div>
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
function setup(preset, over = {}) {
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
  P.brickSettings.reliefRule = 'ratio';
  P.brickSettings.reliefIn = 0.125;
  P.brickSettings.frameQuoin = null;
  delete P.brickSettings.frameAccentLiftIn;
  Object.assign(P.brickSettings, over);
  initBrickPanel();
  selectBrickRegion('frame');
  vi.clearAllMocks();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });
const shown = (id) => $(id).style.display !== 'none';


describe('Brick frame: Accent lift row', () => {
  it('shown on the arch / motif presets, hidden on plain bands and None -- following the preset pick', () => {
    setup('arch_banded');
    expect(shown('brickFrameAccentLiftRow')).toBe(true);
    for (const [preset, show] of [['single_soldier', false], ['arch_bead', true], ['plain_stretcher_2', false], ['arch_keystone', true],
      ['dogtooth_band', true], ['none', false], ['crenellated_battlement', true], ['ornamental_band', false]]) {
      setFrameBandPreset(preset);
      expect(shown('brickFrameAccentLiftRow'), preset).toBe(show);
    }
  });
  it('a raised Corners pick shows it on plain bands; back to None hides it', () => {
    setup('single_soldier');
    expect(shown('brickFrameAccentLiftRow')).toBe(false);
    setFrameQuoin({ type: 'long_short' });
    expect(shown('brickFrameAccentLiftRow')).toBe(true);
    setFrameQuoin(null);
    expect(shown('brickFrameAccentLiftRow')).toBe(false);
  });
  it("untouched: the box shows the rule's step today (ratio: 0.2 x Max Height) and the board holds no field", () => {
    setup('arch_banded');
    expect(Number($('brickFrameAccentLift').value)).toBeCloseTo(0.025, 9);
    expect(Number($('brickFrameAccentLift').min)).toBe(ACCENT_LEVEL_RANGE.min);
    expect(Number($('brickFrameAccentLift').max)).toBe(ACCENT_LEVEL_RANGE.max);
    expect(Number($('brickFrameAccentLift').step)).toBe(ACCENT_LEVEL_RANGE.step);
    expect('frameAccentLiftIn' in P.brickSettings).toBe(false);
  });
  it('a typed value is the frame\'s own, signed, and re-lays the frame', () => {
    setup('arch_banded');
    setFrameAccentLift('-0.0625');
    expect(P.brickSettings.frameAccentLiftIn).toBe(-0.0625);
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(Number($('brickFrameAccentLift').value)).toBe(-0.0625);
    $('brickFrameAccentLift').value = '0.04';
    $('brickFrameAccentLift').dispatchEvent(new Event('change'));
    expect(P.brickSettings.frameAccentLiftIn).toBe(0.04);
  });
  it('declared: the accentLift label, the lift icon, the frame\'s Bricks section (not More), shown in Easy', () => {
    expect(UI_LABELS.accentLift).toBe('Accent lift (in)');
    expect(BRICK_ROW_ICONS.brickFrameAccentLiftRow).toBe('lift');
    const secs = BRICK_TAB_SECTIONS.frame.sections;
    const bricks = secs.find((s) => s.id === 'bricks'), more = secs.find((s) => s.id === 'more');
    expect(bricks.rows).toContain('brickFrameAccentLiftRow');
    expect(bricks.easyRows).toContain('brickFrameAccentLiftRow');
    expect(more.rows).not.toContain('brickFrameAccentLiftRow');
  });
});

describe('Brick frame: Use new brick heights (an older board keeps its heights until the user taps)', () => {
  const NEW = { reliefRule: 'ratio', uniformBricks: true, heightModel: 'stand' };
  it('shown while any of the new-board height fields differs (rule, one kind, stand model); hidden on a new board', () => {
    for (const [over, show] of [[{}, false], [{ reliefRule: 'absolute' }, true], [{ reliefRule: 'share' }, true], [{ uniformBricks: false }, true],
      [{ heightModel: 'legacy' }, true], [{ reliefRule: 'absolute', uniformBricks: false, heightModel: 'legacy' }, true]]) {
      setup('arch_banded', { ...NEW, ...over });
      expect(shown('brickNewHeightsRow'), JSON.stringify(over)).toBe(show);
      for (const [k, v] of Object.entries({ ...NEW, ...over })) expect(P.brickSettings[k], `${k}: opening the panel writes nothing`).toBe(v);
      root.remove();
    }
    setup('arch_banded');
    delete P.brickSettings.reliefRule; // a board saved before the key (a load writes 'absolute' first; here: still old)
    expect(keepsOldBrickHeights()).toBe(true);
  });
  it('one tap (papa Hourglass\'s shape: absolute, jitter, legacy): the new height set, the Accent lift back to its default, one re-lay; the button goes', () => {
    setup('arch_banded', { reliefRule: 'absolute', uniformBricks: false, heightModel: 'legacy', zOffset: 0.075, frameAccentLiftIn: 0.1 });
    expect(Number($('brickFrameAccentLift').value)).toBe(0.1);
    $('brickNewHeights').click();
    expect(P.brickSettings.reliefRule).toBe('ratio');
    expect(P.brickSettings.uniformBricks).toBe(true);
    expect(P.brickSettings.heightModel).toBe('stand');
    expect(P.brickSettings.zOffset).toBe(0.075); // kept as saved: the stand model does not add it (apply-stamp-layers.js stand branch)
    expect('frameAccentLiftIn' in P.brickSettings).toBe(false);
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(shown('brickNewHeightsRow')).toBe(false);
    expect(Number($('brickFrameAccentLift').value)).toBeCloseTo(0.025, 9); // the new rule's step: 0.2 x Max Height 0.125
    useNewBrickHeights(); // nothing left to do: no second re-lay
    expect(runBricks).toHaveBeenCalledTimes(1);
  });
  it('declared: the label from core/frame-labels.js, beside the Accent lift in the Bricks section, Easy too', () => {
    expect(UI_LABELS.useNewBrickHeights).toBe('Use new brick heights');
    const bricks = BRICK_TAB_SECTIONS.frame.sections.find((x) => x.id === 'bricks');
    expect(bricks.rows.indexOf('brickNewHeightsRow')).toBe(bricks.rows.indexOf('brickFrameAccentLiftRow') + 1);
    expect(bricks.easyRows).toContain('brickNewHeightsRow');
  });
});
