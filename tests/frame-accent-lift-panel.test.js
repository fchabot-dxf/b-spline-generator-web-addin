/**
 * frame-accent-lift (Fred 2026-12-29, the Banded arch's raised band and keystone: "these should be considered accents, and
 * adjustable") -> settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout"): the board's ONE Accent lift row
 * (brickAccentLiftRow, brickSettings.accentLiftIn) shows while the board lays any accent -- the frame's (every arch, a motif
 * band, a raised Corners pick), the Wall's Raised pattern, a band's accent row, the strokes' accent -- and is hidden
 * otherwise; an untouched row shows the step the board's relief rule lays today and writes nothing; a value re-lays the
 * frame. Declared in General's Bricks section, under the Height (Easy too), with the accentLift label and the lift icon. The
 * per-element level boxes (the Wall's brickAccentLevelRow, a band's / the strokes' brickAccentLevel_<key>) are gone.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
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

import { initBrickPanel, setFrameBandPreset, setFrameQuoin, setAccentLift, setAccentPreset, setElementAccent, selectBrickRegion, renderElementAccentRows } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_ROW_ICONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { ACCENT_LEVEL_RANGE } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
import { runBricks, BRICK_RECORD_ATTR, BRICK_RECORD_KINDS, BRICK_LAID_ATTR } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { syncAccentLiftRow } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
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
  <input id="brickReliefHeightSlider" type="range" min="0" max="1" step="0.001"><input id="brickReliefHeight">
  <input id="brickSuppressionSlider" type="range"><input id="brickSuppression">
  <input id="brickClumpingSlider" type="range"><input id="brickClumping">
  <input id="brickSeed"><button id="brickBtnRandomSeed"></button>
  <div id="brickAccentList"></div><div id="brickBrushAccentRow"></div>
  <div id="brickAccentLiftRow" style="display:none;"><input type="range" id="brickAccentLiftSlider" min="-0.125" max="0.125" step="0.001"><input type="number" id="brickAccentLift" value="0.025"></div>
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
  delete P.brickSettings.accentLiftIn;
  P.brickSettings.accent = { preset: 'none', clicks: [] }; P.brickSettings.brushAccent = { preset: 'none', clicks: [] }; P.brickSettings.frameBandAccents = [];
  Object.assign(P.brickSettings, over);
  initBrickPanel();
  selectBrickRegion('frame');
  vi.clearAllMocks();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });
const shown = (id) => $(id).style.display !== 'none';


describe('the ONE Accent lift row (General)', () => {
  it('shown on the arch / motif presets, hidden on plain bands and None -- following the preset pick', () => {
    setup('arch_banded');
    expect(shown('brickAccentLiftRow')).toBe(true);
    for (const [preset, show] of [['single_soldier', false], ['arch_bead', true], ['plain_stretcher_2', false], ['arch_keystone', true],
      ['dogtooth_band', true], ['none', false], ['crenellated_battlement', true], ['ornamental_band', false]]) {
      setFrameBandPreset(preset);
      expect(shown('brickAccentLiftRow'), preset).toBe(show);
    }
  });
  it('a raised Corners pick shows it on plain bands; back to None hides it', () => {
    setup('single_soldier');
    expect(shown('brickAccentLiftRow')).toBe(false);
    setFrameQuoin({ type: 'long_short' });
    expect(shown('brickAccentLiftRow')).toBe(true);
    setFrameQuoin(null);
    expect(shown('brickAccentLiftRow')).toBe(false);
  });
  it('the Wall\'s Raised pattern, a band\'s accent and the strokes\' accent each show it on a plain frame -- and None hides it again', () => {
    setup('three_band');
    expect(shown('brickAccentLiftRow')).toBe(false);
    setAccentPreset('checker');
    expect(shown('brickAccentLiftRow')).toBe(true);
    setAccentPreset('none');
    expect(shown('brickAccentLiftRow')).toBe(false);
    setElementAccent({ kind: 'frameBand', band: 1 }, { preset: 'checker' });
    expect(shown('brickAccentLiftRow')).toBe(true);
    setElementAccent({ kind: 'frameBand', band: 1 }, { preset: 'none' });
    expect(shown('brickAccentLiftRow')).toBe(false);
    setElementAccent({ kind: 'brush' }, { preset: 'checker' });
    expect(shown('brickAccentLiftRow')).toBe(true);
  });
  it('no level box of their own: a band\'s accent row and the strokes\' have none, and a patch\'s levelIn is never written', () => {
    setup('three_band');
    setElementAccent({ kind: 'frameBand', band: 0 }, { preset: 'checker', levelIn: 0.03 });
    setElementAccent({ kind: 'brush' }, { preset: 'checker', levelIn: 0.03 });
    renderElementAccentRows();
    expect(document.querySelector('[id^="brickAccentLevel_"]')).toBeNull();
    expect(P.brickSettings.frameBandAccents[0]).toEqual({ preset: 'checker', clicks: [] });
    expect('levelIn' in P.brickSettings.brushAccent).toBe(false);
    expect('accentLiftIn' in P.brickSettings).toBe(false);
  });
  it("untouched: the box shows the rule's step today (ratio: 0.2 x Max Height) and the board holds no field", () => {
    setup('arch_banded');
    expect(Number($('brickAccentLift').value)).toBeCloseTo(0.025, 9);
    expect(Number($('brickAccentLift').min)).toBe(ACCENT_LEVEL_RANGE.min);
    expect(Number($('brickAccentLift').max)).toBe(ACCENT_LEVEL_RANGE.max);
    expect(Number($('brickAccentLift').step)).toBe(ACCENT_LEVEL_RANGE.step);
    expect('accentLiftIn' in P.brickSettings).toBe(false);
  });
  it('a typed value is the board\'s own, signed, and re-lays the frame', () => {
    setup('arch_banded');
    setAccentLift('-0.0625');
    expect(P.brickSettings.accentLiftIn).toBe(-0.0625);
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(Number($('brickAccentLift').value)).toBe(-0.0625);
    $('brickAccentLift').value = '0.04';
    $('brickAccentLift').dispatchEvent(new Event('change'));
    expect(P.brickSettings.accentLiftIn).toBe(0.04);
  });
  it('a slider + number pair as the Height (the page itself), through the same binder: a drag writes accentLiftIn and re-lays', () => {
    // the real palette: the Accent lift row is built as the Height row -- a cad-slider-row with a range and a stepper's number box
    const page = new DOMParser().parseFromString(readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8'), 'text/html');
    const shape = (rowId) => { const r = page.getElementById(rowId).querySelector('.cad-slider-row');
      return r && [...r.querySelectorAll('input')].map((i) => `${i.type}:${i.className || i.parentElement.className}`); };
    expect(shape('brickAccentLiftRow')).toEqual(shape('brickReliefHeightRow'));
    expect(page.querySelector('#brickAccentLiftRow input[type=range]').id).toBe('brickAccentLiftSlider');
    setup('arch_banded');
    // untouched: the slider shows the rule's step (0.2 x Height) over ACCENT_LEVEL_RANGE, the board holds no field
    expect(Number($('brickAccentLiftSlider').value)).toBeCloseTo(0.025, 9);
    expect([Number($('brickAccentLiftSlider').min), Number($('brickAccentLiftSlider').max)]).toEqual([ACCENT_LEVEL_RANGE.min, ACCENT_LEVEL_RANGE.max]);
    expect('accentLiftIn' in P.brickSettings).toBe(false);
    $('brickAccentLiftSlider').value = '0.05';
    $('brickAccentLiftSlider').dispatchEvent(new Event('input'));
    expect(P.brickSettings.accentLiftIn).toBe(0.05);
    expect(Number($('brickAccentLift').value)).toBe(0.05); // the pair moves together
    $('brickAccentLiftSlider').dispatchEvent(new Event('change'));
    expect(runBricks).toHaveBeenCalled();
    // the Height moves the untouched step only: a set value stays
    delete P.brickSettings.accentLiftIn; P.brickSettings.reliefIn = 0.065;
    $('brickReliefHeight').value = '0.065'; $('brickReliefHeight').dispatchEvent(new Event('change'));
    expect(Number($('brickAccentLiftSlider').value)).toBeCloseTo(0.013, 9);
  });
  it('declared: the accentLift label, the lift icon, General\'s Bricks section under the Height (Easy too); no layer declares it', () => {
    expect(UI_LABELS.accentLift).toBe('Accent lift (in)');
    expect(BRICK_ROW_ICONS.brickAccentLiftRow).toBe('lift');
    expect(BRICK_ROW_ICONS).not.toHaveProperty('brickFrameAccentLiftRow');
    expect(BRICK_ROW_ICONS).not.toHaveProperty('brickAccentLevelRow');
    const bricks = BRICK_TAB_SECTIONS.general.sections.find((x) => x.id === 'bricks');
    expect(bricks.rows.slice(0, 3)).toEqual(['brickSizeBlock', 'brickReliefHeightRow', 'brickAccentLiftRow']); // (the board's one size first, general-size 2027-01-01)
    expect(bricks.easyRows).toContain('brickAccentLiftRow');
    for (const layer of ['wall', 'frame', 'brush']) {
      const rows = BRICK_TAB_SECTIONS[layer].sections.flatMap((x) => x.rows);
      expect(rows, layer).not.toContain('brickAccentLiftRow');
      expect(rows, layer).not.toContain('brickFrameAccentLiftRow');
      expect(rows, layer).not.toContain('brickAccentLevelRow');
    }
  });
});

/* corners-form-audit (Fred 2026-12-31: "frame accent lift does not always show"; hidden only when every frame piece stands at
 * one height): once the canvas holds this session's frame lay, the row's frame part is what that lay laid (runBricks stamps
 * editor._frameLaidAccents with the frame record's laid key; editor-brick-tool.js frameLaidAccentsOf), not the declared guess.
 * tests/frame-accent-lift.test.js holds the laid fact to the heights, every preset. */
describe('the Accent lift row reads the laid frame (the canvas record), else the declared guess', () => {
  const lay = (key, value) => {
    const rec = document.createElement('g');
    rec.setAttribute(BRICK_RECORD_ATTR, BRICK_RECORD_KINDS.frame);
    rec.setAttribute(BRICK_LAID_ATTR, key);
    window.svgEditor._sketchLayer.node.appendChild(rec);
    window.svgEditor._frameLaidAccents = { key, value };
    return rec;
  };
  it('Florentine architrave whose raised band the board dropped: declared shows it, the laid frame (no accent) hides it', () => {
    setup('florentine_architrave');
    expect(shown('brickAccentLiftRow')).toBe(true); // no lay yet: the declared data (a raised soldier band)
    const rec = lay('k1', false);
    syncAccentLiftRow();
    expect(shown('brickAccentLiftRow')).toBe(false);
    rec.setAttribute(BRICK_LAID_ATTR, 'k2'); // the canvas now holds another lay (undo, a load): the fact is stale -> declared
    syncAccentLiftRow();
    expect(shown('brickAccentLiftRow')).toBe(true);
  });
  it('a plain band whose laid frame holds an accent piece shows it; another element\'s accent still shows it on a no-accent frame', () => {
    setup('single_soldier');
    expect(shown('brickAccentLiftRow')).toBe(false);
    lay('k1', true);
    syncAccentLiftRow();
    expect(shown('brickAccentLiftRow')).toBe(true);
    window.svgEditor._frameLaidAccents = { key: 'k1', value: false };
    syncAccentLiftRow();
    expect(shown('brickAccentLiftRow')).toBe(false);
    setAccentPreset('checker'); // the Wall's Raised pattern: the one row is the board's, not the frame's only
    expect(shown('brickAccentLiftRow')).toBe(true);
  });
});
