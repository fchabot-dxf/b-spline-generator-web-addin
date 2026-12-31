/**
 * Item 33's CORNERS row is RETIRED (Fred 2026-10-11): a frame preset bundles its corner -- the corner variants are presets
 * ("<look> · <corner>": Soldier · butt / · quoin, Soldier x2 · lapped, the quoin variants of library.js QUOIN_VARIANT_OF),
 * there is no corner picker, and a preset pick drops a legacy explicit corner (the preset's own corner from then on).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { readFileSync } from 'node:fs';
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

import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { WALL_AREA_HINT, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { initBrickPanel, setFrameRock } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks, FRAME_FAN_CENTRES } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { frameContext } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { FRAME_NEEDS_A_FRAME } from '../bspline-frame-builder/b-spline-gen/html/main/brick-control-requires.js';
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
  <div id="brickFramePresetList"></div><div id="brickFrameOptionsRow"><div id="brickFrameOptionsList"></div></div><label id="brickFrameFanCentreLabel">Fan centre</label><div id="brickFrameFanCentreList"></div>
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
  <div id="brickFinishToggle"></div>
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



describe('Fred 2026-10-11: a frame preset bundles its corner (the Corners row is retired)', () => {
  beforeEach(() => { P.brickSettings.frameBandPreset = 'single_soldier'; P.brickSettings.frameCorner = null; P.brickSettings.frameBandPatterns = []; });
  it('no corner picker: no corner buttons are rendered (even into the old row’s container), none in the palette', () => {
    const old = document.createElement('div'); old.id = 'brickFrameCornerList'; document.body.appendChild(old); // the retired row's slot
    setup('frame');
    expect(document.querySelectorAll('[id^=brickFrameCorner_]').length).toBe(0);
    old.remove();
    expect(readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8')).not.toMatch(/id="brickFrameCorner(Row|Label|List)"/);
  });
  // Brick frame redo (Fred 2026-12-26): the picker is None + its entries; a pre-redo corner variant is listed only while the
  // board uses it, as an older preset named "<look> · <corner>". The quoin system (Fred 2026-12-28): the corner stones left the
  // frame picker for their own, Corners (tests/frame-picker.test.js)
  it('the corner variants: no Quoin entry; a pre-redo one is an older preset named "<look> · <corner>" while used', () => {
    setup('frame');
    expect($('brickFramePreset_quoin')).toBeNull();
    const older = { butt_frame: 'Soldier · butt', quoin_corners: 'Soldier · quoin', double_course: 'Soldier x2 · lapped',
      three_band_quoin: 'Soldier / Stretcher / Soldier · quoin', mixed_bands_quoin: 'Header / Flemish / Soldier · quoin',
      soldier_stretcher_quoin: 'Soldier + Stretcher · quoin', recessed_panel_quoin: 'Recessed panel · quoin' };
    for (const [id, name] of Object.entries(older)) {
      root.remove(); // one panel at a time (setup appends a fresh one)
      P.brickSettings.frameBandPreset = id;
      setup('frame');
      expect($(`brickFramePreset_${id}`).title, id).toBe(`Older preset: ${name}`);
      for (const other of Object.keys(older)) if (other !== id) expect($(`brickFramePreset_${other}`), other).toBeNull();
    }
  });
  it('a board saved with an explicit corner: a preset pick drops it and re-lays at once (the preset’s own corner)', () => {
    P.brickSettings.frameCorner = 'block'; // the retired row's pick, still read (tests/frame-corner-legacy-pin.test.js)
    setup('frame');
    runBricks.mockClear();
    $('brickFramePreset_apron').click();
    expect(P.brickSettings.frameBandPreset).toBe('craftsman_apron');
    expect(P.brickSettings.frameCorner).toBeNull();
    expect(runBricks).toHaveBeenCalled();
  });
  // F35 item 58 follow-up (advisor, item 33's precedent): band accents are stored by band NUMBER, so a new preset
  // drops them; a pattern change on one band keeps that band's accent
  it('a band accent survives its band’s pattern change and is dropped by a new preset', () => {
    P.brickSettings.frameBandAccents = [];
    setup('frame');
    $('brickAccent_band0_checker').click();
    // (settings-overlap: no level box of its own -- every accent stands the ONE Accent lift above its plain bricks)
    expect($('brickAccentLevel_band0')).toBeNull();
    expect(P.brickSettings.frameBandAccents[0]).toMatchObject({ preset: 'checker' });
    expect('levelIn' in P.brickSettings.frameBandAccents[0]).toBe(false);
    $('brickFrameBandPattern_0_header').click();
    expect(P.brickSettings.frameBandAccents[0]).toMatchObject({ preset: 'checker' });
    $('brickFramePreset_plain').click();
    expect(P.brickSettings.frameBandAccents).toEqual([]);
    expect($('brickAccent_band0_none').classList.contains('active')).toBe(true);
  });
  it('audit N10: the preset buttons and every band’s pattern buttons carry their name as the tooltip', () => {
    setup('frame');
    $('brickFramePreset_plain').click();
    expect($('brickFrameOption_style_soldier').title).toBe('Plain · Soldier');
    $('brickFramePreset_soldier_between').click();
    expect(P.brickSettings.frameBandPreset).toBe('plain_soldier_3');
    expect($('brickFramePreset_plain').title).toMatch(/^Plain/);
    expect($('brickFramePreset_soldier_between').title).toMatch(/^Soldier between/);
    for (const i of [0, 1, 2]) expect($(`brickFrameBandPattern_${i}_header`).title, `band ${i}`).toBe('Header');
    // turn 261: a band row lists only what a band can lay -- the Wall-only patterns are absent, not greyed
    for (const id of ['herringbone', 'basketweave', 'chevron', 'square_grid', 'none']) expect($(`brickFrameBandPattern_0_${id}`), id).toBeNull();
    expect($('brickFrameBandPattern_0_fieldstone')).toBeTruthy(); // band-capable
  });
});

const activeFanCentre = () => [...document.querySelectorAll('[id^=brickFrameFanCentre_]')].filter((b) => b.classList.contains('active')).map((b) => b.id);

// T86 item 16e (Fred on the fan mock: "I like them all, add a choice"): the Fan centre row, its own section (was Corners)
describe('item 16e: the Fan centre row', () => {
  beforeEach(() => { P.brickSettings.frameBandPreset = 'single_soldier'; P.brickSettings.frameCorner = null; P.brickSettings.frameFanCentre = null; P.brickSettings.frameBandPatterns = []; });
  it('one button per fan centre, each with its tooltip; an absent pick shows Needle active', () => {
    setup('frame');
    expect(FRAME_FAN_CENTRES.map((c) => c.id)).toEqual(['needle', 'eye', 'stone']);
    for (const c of FRAME_FAN_CENTRES) expect($(`brickFrameFanCentre_${c.id}`).title, c.id).toBe(c.title);
    expect(activeFanCentre()).toEqual(['brickFrameFanCentre_needle']);
    expect(shown('brickFrameFanCentreList')).toBe(true);
  });
  it('a pick sets the element’s fan centre and re-lays at once; it survives a preset change (not per band)', () => {
    setup('frame');
    runBricks.mockClear();
    $('brickFrameFanCentre_stone').click();
    expect(P.brickSettings.frameFanCentre).toBe('stone');
    expect(activeFanCentre()).toEqual(['brickFrameFanCentre_stone']);
    expect(runBricks).toHaveBeenCalled();
    $('brickFramePreset_plain').click();
    expect(P.brickSettings.frameFanCentre).toBe('stone');
    expect(activeFanCentre()).toEqual(['brickFrameFanCentre_stone']);
  });
  it('hidden for no bands (None) and for a rock frame', () => {
    setup('frame');
    $('brickFramePreset_none').click();
    expect(shown('brickFrameFanCentreList')).toBe(false);
    $('brickFramePreset_plain').click();
    expect(shown('brickFrameFanCentreList')).toBe(true);
    setFrameRock(true);
    expect(shown('brickFrameFanCentreList')).toBe(false);
    setFrameRock(false);
  });
});

// F35 item 63 (Fred: the main sidebar's Frame bands pick did nothing on T18 with a wall laid and no Frame element --
// measured: frame 0 bricks, 3D unchanged): the pick LAYS the frame (or re-lays it); greyed with no frame contour
describe('item 63: the sidebar Frame bands pick lays the frame', () => {
  const addWall = () => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    n.setAttribute('data-brick-gen', '1'); n.setAttribute('data-brick', 'wall'); n.setAttribute('points', '1,1 2,1 2,2 1,2');
    window.svgEditor._sketchLayer.node.appendChild(n);
    document.dispatchEvent(new Event('editorCommit')); // the lay's own commit: the sidebar controls apply now
  };
  const kindsOfLastLay = () => runBricks.mock.calls.at(-1)?.[3]?.kinds;
  beforeEach(() => { P.brickSettings.frameBandPreset = 'single_soldier'; P.brickSettings.frameCorner = null; P.brickSettings.frameBandPatterns = []; });
  it('a wall but no Frame element: the pick lays the frame too; the next re-lay does not add it by itself', () => {
    setup('wall');
    addWall();
    runBricks.mockClear();
    $('brickFramePreset_plain').click();
    expect(P.brickSettings.frameBandPreset).toBe('plain_soldier_1');
    expect(kindsOfLastLay()).toEqual(expect.arrayContaining(['wall', 'frame']));
    $('brickFramePreset_plain').click(); // the already-chosen entry lays it too
    expect(kindsOfLastLay()).toEqual(expect.arrayContaining(['wall', 'frame']));
    $('brickPattern_herringbone').click(); // any other re-lay: only what is on the canvas (the mock lays nothing)
    expect(kindsOfLastLay()).toEqual(['wall']);
  });
  // item 66: no template = the board rectangle -- MEASURED live, the frame provider still returns a context there
  // ({defs, record} with no templateId), so the bands follow the board edge and the row stays live
  it('template None (a context with no template): the row stays live and the pick lays the bands', () => {
    frameContext.mockReturnValue({ defs: { templates: [] }, record: { templateId: null } });
    frameContourSilhouette.mockReturnValue({ error: 'noFrame' });
    setup('wall');
    addWall();
    expect($('brickFramePreset_single_soldier').disabled).toBe(false);
    runBricks.mockClear();
    $('brickFramePreset_single_soldier').click();
    expect(kindsOfLastLay()).toEqual(expect.arrayContaining(['wall', 'frame']));
    frameContext.mockReturnValue({});
    frameContourSilhouette.mockReturnValue({ primitives: [] });
  });
  it('a frame whose outline can’t carry bands: the row is greyed with FRAME_NEEDS_A_FRAME', () => {
    frameContext.mockReturnValue({ defs: { templates: [] }, record: { templateId: 'template_x' } });
    frameContourSilhouette.mockReturnValue({ error: 'frameInvalid' });
    setup('wall');
    addWall();
    const btn = $('brickFramePreset_single_soldier');
    expect(btn.disabled).toBe(true);
    expect(btn.title).toBe(FRAME_NEEDS_A_FRAME);
    frameContourSilhouette.mockReturnValue({ primitives: [] });
    document.dispatchEvent(new Event('editorCommit'));
    expect($('brickFramePreset_single_soldier').disabled).toBe(false);
    frameContext.mockReturnValue({});
  });
});

// item 68 (measured: one Brick size change on a board with a brush stroke pushed TWO undo entries -- the strokes' new
// footprints re-lay the wall from inside the first lay's commit): the brush-change re-lay corrects the step its
// gesture pushed (commitEdit `amend`) instead of pushing a second one
describe('item 68: a wall re-lay caused by the brush strokes folds into the gesture’s undo step', () => {
  it('the re-lay carries `amend` = the step the triggering commit pushed', async () => {
    setPaintScheduler((cb) => cb());
    setup('wall');
    const node = window.svgEditor._sketchLayer.node;
    const rec = document.createElement('g'); rec.setAttribute('data-brick-record', 'wall-full'); rec.setAttribute('data-brick-laid', 'k#frame:x'); // laid with no strokes
    const stroke = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    stroke.setAttribute('data-brick-gen', '1'); stroke.setAttribute('data-brick', 'brush'); stroke.setAttribute('points', '1,1 2,1 2,1.3 1,1.3');
    node.append(rec, stroke);
    const gestureStep = { svg: 'the gesture' };
    window.svgEditor._lastPushedState = gestureStep;
    runBricks.mockClear();
    document.dispatchEvent(new Event('editorCommit'));
    expect(runBricks).not.toHaveBeenCalled(); // not from inside the commit: the gesture's step is not on top yet
    await Promise.resolve(); await Promise.resolve();
    expect(runBricks).toHaveBeenCalled();
    expect(runBricks.mock.calls.at(-1)[3].amend).toBe(gestureStep);
    setPaintScheduler(null);
  });
});

// item 68 (the editor audit): with painted areas and none selected, a Wall pick changes no area -- said in the section
describe('item 68: the Wall section says when a pick changes no painted area', () => {
  it('shown while areas exist and none is selected; hidden with no areas or with one selected', () => {
    setup('wall');
    const hint = document.createElement('div'); hint.id = 'brickWallAreaHint'; hint.style.display = 'none'; root.appendChild(hint);
    const shown = () => hint.style.display !== 'none';
    document.dispatchEvent(new Event('editorCommit'));
    expect(shown()).toBe(false); // no areas
    const area = document.createElement('g');
    area.setAttribute('data-brick-record', 'wall-area'); area.setAttribute('data-brick-element', 'area-1');
    window.svgEditor._sketchLayer.node.appendChild(area);
    document.dispatchEvent(new Event('editorCommit'));
    expect(shown()).toBe(true);
    expect(hint.textContent).toBe(WALL_AREA_HINT);
    window.svgEditor._brickWallAreaId = 'area-1'; // an area selected: the section edits it
    document.dispatchEvent(new Event('editorCommit'));
    expect(shown()).toBe(false);
  });
});

// item 68 (measured: a Grout width stepper click = 'input' + 'change' pushed TWO undo entries; Undo kept the new
// value): the release commits, and the typing settle still pending is dropped -- one re-lay
describe('item 68: a number box edited by its stepper re-lays once', () => {
  it('input + change, then the settle window passes: ONE re-lay', () => {
    setPaintScheduler((cb) => cb());
    setup('wall');
    vi.useFakeTimers();
    runBricks.mockClear();
    const box = $('brickGroutWidth');
    box.value = '0.049';
    box.dispatchEvent(new Event('input')); box.dispatchEvent(new Event('change'));
    vi.advanceTimersByTime(1000);
    expect(runBricks).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
    setPaintScheduler(null);
  });
});

// item 68 (advisor, item 38's precedent; audit: Undo right after a next-stroke setting took back the last stroke and
// left the setting): a setting for the next stroke is ONE settings-only undo step, and a restore re-syncs its buttons
describe('item 68: a next-stroke setting is its own undo step', () => {
  it('Brush profile / preset: one push each, nothing re-laid', () => {
    setup('brush');
    const pushState = vi.fn(); window.svgEditor.pushState = pushState; window.svgEditor._notifyChange = vi.fn();
    window.svgEditor._sketchLayer.children = () => { const a = []; a.toArray = () => a; return a; }; // the commit's stroke regen
    runBricks.mockClear();
    $('brickBtnProfileContinuous').click();
    expect(P.brickSettings.profile).toBe('continuous');
    expect(pushState).toHaveBeenCalledTimes(1);
    $('brickBrushPreset_stretcher_2_running').click();
    expect(pushState).toHaveBeenCalledTimes(2);
    expect(runBricks).not.toHaveBeenCalled();
    $('brickBtnProfileStripped').click();
  });
  it('a settings restore (Undo) re-syncs the brush preset buttons', () => {
    setup('brush');
    $('brickBrushPreset_stretcher_2_running').click();
    P.brickSettings = { ...P.brickSettings, brushBandPreset: 'stretcher_1' }; // what Undo puts back
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect($('brickBrushPreset_stretcher_1').classList.contains('active')).toBe(true);
    expect($('brickBrushPreset_stretcher_2_running').classList.contains('active')).toBe(false);
  });
});

