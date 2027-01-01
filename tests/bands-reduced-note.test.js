/**
 * F35 item 35: the Frame's band-fit note. When the engine reduces a frame stack to fit the board (generateBricks
 * `bandsReduced`, T86 item 28), the Frame section says so in plain words in place of the empty-wall warning (which
 * stays only when the reduced stack still does not fit), and the bands it dropped grey out with why.
 * bricks-ui-cleanup item 5 (2027-01-01, the owner's "one setting, one place"): the note is said ONCE, where the band count is
 * picked (the Options note, #brickFrameOptionsNote) -- it showed three times (the lay notes, the Frame note line, the Options
 * note's own "Lays N of M bands"). The fit itself is unchanged.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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

import { initBrickPanel, bandsReducedText, selectBrickRegion, setFrameBandPreset, requestLay } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { BRICK_CONTROL_REQUIRES } from '../bspline-frame-builder/b-spline-gen/html/main/brick-control-requires.js';
vi.setConfig({ testTimeout: HEAVY_TEST_MS }); // the declared heavy-test timeout: timed out at 5 s under the fleet's load (turns 261-265)

const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button>
  <div id="editorToolbarBrick"></div>
  <div id="brickToolHint"></div>
  <div id="brickBrushSection" style="display:none;">
    <div id="brickBrushProfileToggle"><button id="brickBtnProfileStripped" class="active"></button><button id="brickBtnProfileContinuous"></button></div>
    <div id="brickBrushOrientationToggle"><button id="brickBtnOrientationStretcher" class="active"></button><button id="brickBtnOrientationSoldier"></button></div>
  </div>
  <div id="brickFramePresetList"></div><div id="brickFrameOptionsRow"><div id="brickFrameOptionsList"></div></div>
  <div id="brickBrushPresetList"></div>
  <div id="brickPatternList"></div><div id="brickRusticRow_wall" style="display:none;"><input type="range" id="brickRusticSlider_wall"><input id="brickRustic_wall"></div><div id="brickRusticRow_brush" style="display:none;"><input type="range" id="brickRusticSlider_brush"><input id="brickRustic_brush"></div>
  <div id="brickFrameBandsNoteRow"><div id="brickFrameBandsNote" data-brick-lay-notes="frame" style="display:none;"></div></div><div id="brickLayWarnings" data-brick-lay-warnings style="display:none;"></div><label id="brickFrameBandPatternLabel">Band patterns</label><div id="brickFrameBandPatternList"></div>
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
  P.brickSettings.rusticByElement = { wall: 0, brush: 0 };
  P.brickSettings.frameBandPatterns = [];
  initBrickPanel();
  (tool === 'wall' || tool === 'frame' ? selectBrickRegion(tool) : $(`brickTool_${tool}`).click());
  vi.clearAllMocks();
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); engineOpts.extra = []; });

const shown = (id) => $(id).style.display !== 'none';
const OPTIONS_NOTE = 'brickFrameOptionsNote'; // where the band count is picked (bricks-ui-cleanup item 5)


const NOTE_DROP = { requested: 3, kept: 2, steps: [{ band: 2, step: 'row' }, { band: 2, step: 'drop' }], gapIn: 0.1, limitIn: 2, requestedDepthIn: 3, depthIn: 1.9, fits: true };
// a real change each time (re-picking the same preset re-lays nothing): away, then back to 3 bands
// brick frame redo (2026-12-26): Plain's Bands option -- 1, then 3
const lay = (counts) => { runBricks.mockReturnValue(counts); $('brickFramePreset_plain').click(); $('brickFrameOption_bands_1').click(); $('brickFrameOption_bands_3').click(); };

describe('F35 item 35: the bands-reduced note', () => {
  beforeEach(() => { runBricks.mockReset(); });
  it('in plain words: how many of the bands were laid, and which were narrowed', () => {
    expect(bandsReducedText(NOTE_DROP)).toBe('Bands reduced to fit the board: 2 of 3 laid.');
    expect(bandsReducedText({ ...NOTE_DROP, kept: 3, steps: [{ band: 2, step: 'row' }] })).toBe('Bands reduced to fit the board: 3 of 3 laid; band 3 narrowed.');
    expect(bandsReducedText(null)).toBe('');
    // T86 item 30: a band narrowed to fit a feature -- its bricks are cut to the row depth
    expect(bandsReducedText({ requested: 1, kept: 1, steps: [{ band: 0, step: 'narrow', toIn: 0.87 }], fits: true }))
      .toBe('Bands reduced to fit the board: 1 of 1 laid; band 1 narrowed; bricks cut to the row depth.');
  });
  it('a reduced stack that FITS: ONE note, under the Options (the band count), no empty-wall warning; band 3 HIDDEN (Fred: "unused band should just be hidden")', () => {
    setup('frame');
    lay({ wallCount: 12, frameCount: 200, bandsReduced: NOTE_DROP });
    expect(shown(OPTIONS_NOTE)).toBe(true);
    expect($(OPTIONS_NOTE).textContent).toBe('Bands reduced to fit the board: 2 of 3 laid.');
    expect(shown('brickFrameBandsNote')).toBe(false); // (it said it a second time)
    expect(shown('brickLayWarnings')).toBe(false);
    expect(document.body.textContent.split('Bands reduced to fit the board').length - 1).toBe(1);
    expect($('brickFrameBandPattern_2_header')).toBe(null); // band 3's pattern row: not there at all
    expect(document.querySelectorAll('[id^="brickFrameBandPattern_2_"]').length).toBe(0);
    expect(document.querySelector('[data-accent-for="band2"]')).toBe(null); // and its accent block
    expect($('brickFrameBandPattern_1_header').disabled).toBe(false); // the laid bands as before
    // and it comes back when a lay fits it again
    lay({ wallCount: 12, frameCount: 200, bandsReduced: null });
    expect($('brickFrameBandPattern_2_header')).not.toBe(null);
    expect($('brickFrameBandPattern_2_header').disabled).toBe(false);
    expect(document.querySelector('[data-accent-for="band2"]')).not.toBe(null);
  });
  it('even with an empty wall, a stack that FITS says the note, not the warning; one that still does NOT fit keeps the warning', () => {
    setup('frame');
    // a Wall element on the board (its record), so a frame change re-lays the wall too
    const rec = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    rec.setAttribute('data-brick-record', 'wall-full'); rec.setAttribute('data-layer', 'b');
    window.svgEditor._sketchLayer.node.appendChild(rec);
    lay({ wallCount: 0, frameCount: 300, bandsReduced: NOTE_DROP });
    expect(shown('brickLayWarnings')).toBe(false);
    lay({ wallCount: 0, frameCount: 300, bandsReduced: { ...NOTE_DROP, kept: 1, fits: false } });
    expect(shown('brickLayWarnings')).toBe(true);
    expect(shown(OPTIONS_NOTE)).toBe(true);
  });
  // T86 item 30: a band NARROWED to fit a feature can leave no wall (T9 7x9 1.5 in: the band fills the web) -- that fit
  // is not item 28's (a wall always remains), so the empty-wall warning shows beside the note (the brick-matrix lay row)
  it('a narrowed band with an empty wall: the warning shows too, beside the note', () => {
    setup('frame');
    const rec = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    rec.setAttribute('data-brick-record', 'wall-full'); rec.setAttribute('data-layer', 'b');
    window.svgEditor._sketchLayer.node.appendChild(rec);
    const NARROWED = { requested: 3, kept: 1, steps: [{ band: 2, step: 'drop' }, { band: 1, step: 'drop' }, { band: 0, step: 'narrow', toIn: 1.46 }], gapIn: 2.94, limitIn: 0.98, requestedDepthIn: 3.2, depthIn: 1.46, fits: true };
    lay({ wallCount: 0, frameCount: 92, bandsReduced: NARROWED });
    expect(shown('brickLayWarnings')).toBe(true);
    expect($('brickLayWarnings').textContent).toMatch(/no room for the wall/);
    expect(shown(OPTIONS_NOTE)).toBe(true);
    lay({ wallCount: 40, frameCount: 92, bandsReduced: NARROWED });
    expect(shown('brickLayWarnings')).toBe(false);
  });
  // A1 (3D-panel audit: a sidebar Frame bands pick that only partly fits said nothing there): the Options row is the sidebar
  // Frame card's too (mirrored) -- so the sidebar's lay-notes box no longer repeats it (bricks-ui-cleanup item 5); read from the
  // REAL page, not this fixture's copy
  it('the main sidebar\'s lay-notes box does not repeat the band-fit note (the Options note says it)', () => {
    setup('frame');
    const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
    const real = html.match(/<div id="brickLayWarnings"[^>]*>/)[0];
    const holder = document.createElement('div'); holder.innerHTML = real + '</div>';
    $('brickLayWarnings').replaceWith(holder.firstChild);
    lay({ wallCount: 12, frameCount: 200, bandsReduced: NOTE_DROP });
    expect(shown('brickLayWarnings')).toBe(false);
    expect($(OPTIONS_NOTE).textContent).toBe('Bands reduced to fit the board: 2 of 3 laid.');
    lay({ wallCount: 12, frameCount: 200, bandsReduced: null });
    expect(shown(OPTIONS_NOTE)).toBe(false);
  });
  // the lay brick-matrix row (T1 7x9 three_band, 1 of 3 laid): an OLDER preset (a saved board's id no picker entry names --
  // no option rows) had the note only in the lay-notes box; item 5 left it nowhere (FAILS on 7c2b436f: the Options row hid)
  it('an older preset (a saved board\u2019s, no picker entry) still says it, under the Options', () => {
    setup('frame');
    runBricks.mockReturnValue({ wallCount: 12, frameCount: 90, bandsReduced: { ...NOTE_DROP, kept: 1, steps: [{ band: 2, step: 'drop' }, { band: 1, step: 'drop' }] } });
    requestLay('frame'); setFrameBandPreset('three_band');
    expect(P.brickSettings.frameBandPreset).toBe('three_band');
    expect($(OPTIONS_NOTE) && shown(OPTIONS_NOTE)).toBe(true);
    expect(shown('brickFrameOptionsRow')).toBe(true);
    expect($(OPTIONS_NOTE).textContent).toBe('Bands reduced to fit the board: 1 of 3 laid.');
    // and an older preset laid as requested shows no Options row (nothing to say, no rows)
    runBricks.mockReturnValue({ wallCount: 40, frameCount: 60 });
    requestLay('frame'); setFrameBandPreset('single_soldier');
    expect(shown('brickFrameOptionsRow')).toBe(false);
  });
  it('a stack laid as requested: no note, nothing greyed', () => {
    setup('frame');
    lay({ wallCount: 40, frameCount: 120 });
    expect(shown('brickFrameBandsNote')).toBe(false);
    expect(shown(OPTIONS_NOTE)).toBe(false);
    expect($('brickFrameBandPattern_2_header').disabled).toBe(false);
  });
  it('the note row is gated on the engine\u2019s bandFit option (declared like every hidden control)', () => {
    const entry = BRICK_CONTROL_REQUIRES.find((r) => r.controls.includes('brickFrameBandsNoteRow'));
    expect(entry && entry.requires).toEqual({ engineOption: 'bandFit' });
    expect(entry.hides).toBe(true);
  });
});
