/**
 * Fred (2026-10-04): "changing the Wall pattern buttons ... and the Frame band preset buttons does
 * NOT change the layout on the canvas" -- then the ruling: in the EDITOR's Brick tab a setting change
 * only saves and marks the layout PENDING; the sticky Generate button (#brickGenerate) re-lays it.
 * In the MAIN SIDEBAR the same setters run with commit 'auto' and re-lay straight away.
 * Declared per binding in main/brick-panel.js (BRICK_COMMIT), not per call site.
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
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []),
    frameCornerEffectFor: vi.fn(actual.frameCornerEffectFor) }; // the real one; a test can say a corner style changes nothing
});
// A usable frame for the Frame tool (resolveFrameGeom needs a frame context + a valid silhouette).
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
// Audit C6: a Stripe style pick re-commits through commitEdit (the editor's real commit pipeline is not
// under test here).
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
// turn 199: the engine's honoured-option list, mutable so a test can stand in for "T86 item 17 landed"
const engineOpts = vi.hoisted(() => ({ extra: [], drop: [] })); // drop: an engine without that key (T86 item 10)
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, get ENGINE_OPTIONS() { return [...actual.ENGINE_OPTIONS.filter((k) => !engineOpts.drop.includes(k)), ...engineOpts.extra]; } };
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
  initBrickPanel, renderFramePresetList, setWallPattern, setFrameBandPreset, selectSet, setBrickSize, setInvert, setSeed, generateBricks,
  setBrickTopMode, setSurfaceStyle, setStripeStyle, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks, runBricksPreview, buildRibbonPrimitives, elementSetId, frameCornerEffectFor, elementSize, elementGroutProfile, elementGroutDepth } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { frameContext } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { FRAME_NEEDS_A_FRAME, FRAME_OFFSET_RANGE } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { setFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { FRAME_PRESETS, FRAME_PICKER, EDGE_TAPER, brickSetById } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { showToast } from '../bspline-frame-builder/b-spline-gen/html/core/toast.js';
import { deselectTool, BRICK_GENERAL_TAB } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { FRAME_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';

const FIXTURE = `
  <div class="sticky-actions"><div id="editorToolbarBrick"></div><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button>
  <div id="brickToolHint"></div>
  <div id="brickBrushSection" style="display:none;">
    <div id="brickSubTools_brush"></div>
    <div id="brickBrushProfileToggle"><button id="brickBtnProfileStripped" class="active"></button><button id="brickBtnProfileContinuous"></button></div>
    <div id="brickBrushOrientationToggle"><button id="brickBtnOrientationStretcher" class="active"></button><button id="brickBtnOrientationSoldier"></button></div>
  </div>
  <div id="brickFramePresetList"></div><div id="brickFrameOptionsRow"><div id="brickFrameOptionsList"></div></div>
  <div id="brickBrushPresetList"></div>
  <div id="brickPatternList"></div>
  <label id="brickFrameBandPatternLabel">Band patterns</label><div id="brickFrameBandPatternList"></div>
  <div id="brickSizePresetList"></div>
  <button id="brickBtnGroutRecessed"></button><button id="brickBtnGroutFlush"></button>
  <button id="brickBtnReliefRaised"></button><button id="brickBtnReliefCarved"></button>
  <button id="brickBtnTopOrganic" class="active"></button><button id="brickBtnTopFlat"></button>
  <div id="brickSurfaceStyleToggle"></div>
  <div id="brickSurfaceWearRow" style="display:none;"><input type="range" id="brickSurfaceWearSlider" min="0" max="1" step="0.05"><input id="brickSurfaceWear"></div>
  <div id="brickBoardLookRow"><div id="brickBoardSetRow"></div><div id="brickBoardColourRow"></div><div id="brickBoardGroutRow"></div></div>
  <div id="brickRaisedLevelRow"><div id="brickRaisedModeToggle"></div><input id="brickRaisedLevel"></div>
  <div id="brickWallSection"></div><div id="brickSharedSet"><div id="brickSetRow"></div></div><!-- the set row inside its block, as the palette has it (a section with no control on screen hides: brick-tab-sections.js) --><div id="brickSharedLayout"><div id="brickSizeBlock"><input id="brickSizeSlider" type="range" min="0" max="1000" step="1" value="226"><input id="brickSize" type="number" value="0.75"></div><div id="brickGroutWidthRow"><input id="brickGroutWidth"></div><div id="brickGroutDepthRow"><input id="brickGroutDepth"></div></div>
  <div id="brickLargeStonesRow" style="display:none;"><input type="range" id="brickLargeStonesSlider" min="0" max="1" step="0.05"><input id="brickLargeStones"></div>
  <span id="stripeColoursLabel">Colours</span><input type="checkbox" id="stripeThree"><button id="stripeColorsReset"></button>
  <div id="stripeColorPresets"></div><div id="stripeColorSwatches"></div><div id="stripeBrickStyles" style="display:none;"></div>
  <div id="stripeTargetHint">Tap a rail, a contour segment or a line.</div>
  <input id="brickLevel_wall" value="0"><input id="brickLevel_frame" value="0">
  <div id="brickEdgeTaperRow"><input type="range" id="brickEdgeTaperSlider"><input id="brickEdgeTaper"></div>
  <input type="number" id="brickFrameOffsetDistance" value="0">
  <div id="brickSidebarNoBricks" style="display:none;"></div><div id="brickStartHint" style="display:none;"></div>
  <div id="brickAccentList"></div><button id="brickAccentClick">Click bricks</button>
  <div id="brickAccentLevelRow" style="display:none;"><input id="brickAccentLevel" value="0.0625"></div>
  <input id="brickReliefHeightSlider" type="range" min="0" max="1" step="0.001"><input id="brickReliefHeight">
  <input id="brickSuppressionSlider" type="range"><input id="brickSuppression">
  <input id="brickClumpingSlider" type="range"><input id="brickClumping">
  <input id="brickSeed"><button id="brickBtnRandomSeed"></button>
  <!-- item 33's #brickFrameCornerList is retired (2026-10-11: a preset bundles its corner) -->
`;

const $ = (id) => document.getElementById(id);
const fire = (id, value, type) => { $(id).value = String(value); $(id).dispatchEvent(new Event(type)); };
const pickSize = (id, v) => { const s = document.getElementById(id); s.value = String(v); s.dispatchEvent(new Event('change')); }; // a typed size (the stepper)
const firstInactive = (sel) => [...document.querySelectorAll(sel)].find((b) => !b.disabled && !b.classList.contains('active'));
const pending = () => $('brickGenerate').classList.contains('pending');

let root;
function setup(tool, { keepPreset = false } = {}) {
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
  if (!keepPreset) P.brickSettings.frameBandPreset = 'single_soldier'; // (keepPreset: a board saved on another preset)
  P.brickSettings.frameBandPatterns = [];
  P.brickSettings.setIds = { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }; // item 23: per element
  P.brickSettings.invert = false;
  initBrickPanel();
  (tool === 'wall' || tool === 'frame' ? selectBrickRegion(tool) : $(`brickTool_${tool}`).click()); // audit C2: selecting the tool only shows its settings...
  if (tool === 'wall' || tool === 'frame') $('brickGenerate').click(); // ...Generate lays it and records what was laid
  vi.clearAllMocks();
}
afterEach(() => { root.remove(); window.svgEditor = null; vi.unstubAllGlobals(); });

/** F35 item 27 (Fred, reversing the morning's "the editor waits for Generate"): an editor control re-lays at
 *  once, exactly once, with the new settings -- and nothing is ever pending (no dot, no tab badge). */
function expectReLaidAtOnce(check) {
  expect(runBricks).toHaveBeenCalledTimes(1);
  if (check) check(runBricks.mock.calls[0]);
  expect(pending()).toBe(false);
  expect($('brickGenerate').textContent).toBe('Generate');
  expect($('editorTabBrick').hasAttribute('data-brick-pending')).toBe(false);
}

// Fred 2026-10-11 (per-pattern defaults): the size and the joint depth / profile are per element -- these read and set
// the active element's (the Wall's unless told), each override ?? its pattern's default
const prof = (k = 'wall') => elementGroutProfile(P.brickSettings, k);
const setProf = (v) => { P.brickSettings.groutProfileByElement = { wall: v, frame: v, brush: v }; };
const depthOf = (k = 'wall') => elementGroutDepth(P.brickSettings, k);

describe('Editor Brick tab (Wall tool): item 27 -- a setting change re-lays at once, never pending', () => {
  beforeEach(() => setup('wall'));
  afterEach(() => vi.useRealTimers());
  it('not pending right after the tool laid the bricks', () => { expect(pending()).toBe(false); });
  it('a Wall pattern button', () => {
    $('brickPattern_herringbone').click();
    expect(P.brickSettings.pattern).toBe('herringbone');
    expectReLaidAtOnce((call) => expect(call[1].pattern).toBe('herringbone'));
  });
  // (bricks audit 2: the Grey brick set -- a tap on the lit Red brick changes nothing and re-lays nothing)
  it('the set picker (item 23: the Wall element\'s set)', () => { $('brickSet_4').click(); expectReLaidAtOnce((c) => expect(c[1].setIds.wall).toBe(4)); });
  it('a typed brick size (Fred 2026-12-25: the stepper is the one size control)', () => { pickSize('brickSize', 3); expectReLaidAtOnce(); });
  it('the brick-size stepper, drag and release', () => {
    fire('brickSize', 1.5, 'input'); fire('brickSize', 1.5, 'change');
    expectReLaidAtOnce((c) => expect(elementSize(c[1], 'wall')).toBe(1.5)); // the Wall's own size
  });
  it('Generate is "re-lay now": the same settings, one more lay', () => {
    $('brickGenerate').click();
    expectReLaidAtOnce((c) => expect(c[1].pattern).toBe(P.brickSettings.pattern));
  });
  // F35 item 18 turn 181: the grout PROFILE and DEPTH only drive the joint recess in the height mask --
  // 3D-only ('surface'): re-mask at once, never re-lay, never pending. Grout WIDTH stays a layout setting.
  it('the joint depth field (the one joint setting: 0 = flush, owner 2026-12-28) is 3D-only', () => {
    const notify = vi.fn();
    window.svgEditor._notifyChange = notify;
    fire('brickGroutDepth', 0, 'change'); // 0 = Flush: re-mask
    expect(prof()).toBe('flush');
    expect(notify).toHaveBeenCalledTimes(1);
    fire('brickGroutDepth', 0.07, 'input'); // typing: saved, no re-mask yet (turn 189)
    expect(prof()).toBe('recessed');
    expect(depthOf()).toBe(0.07);
    expect(notify).toHaveBeenCalledTimes(1);
    fire('brickGroutDepth', 0.07, 'change'); // settled: re-mask
    expect(notify).toHaveBeenCalledTimes(2);
    expect(runBricks).not.toHaveBeenCalled();
    expect(pending()).toBe(false);
  });
  it('a grout width field: re-lays once the typing pauses (400 ms)', () => {
    vi.useFakeTimers();
    fire('brickGroutWidth', 0.09, 'input');
    expect(runBricks).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expectReLaidAtOnce((c) => expect(c[1].groutByElement.wall).toBe(0.09)); // the ACTIVE element's joint (Wall)
  });
  it('the seed field: re-lays once the typing pauses (400 ms)', () => {
    vi.useFakeTimers();
    fire('brickSeed', 4, 'input'); fire('brickSeed', 42, 'input');
    expect(runBricks).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expectReLaidAtOnce((c) => expect(c[1].seed).toBe(42));
  });
  it('the random-seed button re-rolls and re-lays', () => { $('brickBtnRandomSeed').click(); expectReLaidAtOnce(); });
  it('changing a setting and changing it back re-lays each time, never pending', () => {
    $('brickPattern_herringbone').click();
    $('brickPattern_stretcher').click();
    expect(runBricks).toHaveBeenCalledTimes(2);
    expect(pending()).toBe(false);
  });
  it('a Brush-only setting never makes the Wall/Frame layout pending', () => {
    $('brickBtnProfileContinuous').click();
    $('brickBtnOrientationSoldier').click();
    const brushPreset = firstInactive('[id^=brickBrushPreset_]');
    if (brushPreset) brushPreset.click();
    expect(pending()).toBe(false);
    expect(runBricks).not.toHaveBeenCalled();
  });
});

describe('Editor Brick tab (Frame tool)', () => {
  beforeEach(() => setup('frame'));
  it('a Frame band preset button', () => {
    $('brickFramePreset_plain').click(); // brick frame redo: a picker entry (Plain, 1 Soldier band) from the board's older preset
    expectReLaidAtOnce((c) => expect(c[2].bands.length).toBe(1));
  });
  it('a per-band pattern button', () => { firstInactive('#brickFrameBandPatternList button[id^=brickFrameBandPattern_]') /* the options, not the picker's chip */.click(); expectReLaidAtOnce(); });
});

describe('Generate with nothing to re-lay', () => {
  beforeEach(() => setup('brush'));
  it('Brush tool active and no Wall/Frame bricks on the canvas: Generate lays nothing', () => {
    expect(generateBricks()).toBe(false);
    expect(runBricks).not.toHaveBeenCalled();
  });
});

describe("Main sidebar ('auto'): the same setters re-lay straight away", () => {
  beforeEach(() => setup('wall'));
  it.each([
    ['wall pattern', () => setWallPattern('flemish', 'auto')],
    ['frame band preset', () => setFrameBandPreset('three_band', 'auto')],
    ['set', () => selectSet(1, 'auto')],
    ['brick size', () => setBrickSize(1.5, 'auto')],
    ['relief', () => setInvert(true, 'auto')],
    ['seed', () => setSeed(7, 'auto')],
  ])('%s', (_name, change) => {
    change();
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(pending()).toBe(false);
  });
});

describe("F35 item 18: brick top Flat | Organic is a 3D-only ('surface') setting", () => {
  let notify;
  beforeEach(() => {
    P.brickSettings.brickTopMode = 'organic';
    setup('wall');
    notify = vi.fn();
    window.svgEditor._notifyChange = notify;
  });
  it('the Flat button: saved, toggles, re-masks at once, never re-lays, never pending', () => {
    $('brickBtnTopFlat').click();
    expect(P.brickSettings.brickTopMode).toBe('flat');
    expect($('brickBtnTopFlat').classList.contains('active')).toBe(true);
    expect($('brickBtnTopOrganic').classList.contains('active')).toBe(false);
    expect(notify).toHaveBeenCalledWith('commit');
    expect(runBricks).not.toHaveBeenCalled();
    expect(pending()).toBe(false);
    $('brickBtnTopOrganic').click();
    expect(P.brickSettings.brickTopMode).toBe('organic');
    expect(notify).toHaveBeenCalledTimes(2);
    expect(pending()).toBe(false);
  });
  it('a layout change re-lays once; a Flat toggle after it only re-masks (no second lay)', () => {
    $('brickPattern_herringbone').click();
    $('brickBtnTopFlat').click();
    expectReLaidAtOnce((c) => expect(c[1].pattern).toBe('herringbone'));
  });
  it('the sidebar entry point (default commit) behaves the same', () => {
    setBrickTopMode('flat');
    expect(P.brickSettings.brickTopMode).toBe('flat');
    expect(notify).toHaveBeenCalledWith('commit');
    expect(runBricks).not.toHaveBeenCalled();
  });
});

describe("F35 item 18 (2): the Surface style (Clean | Weathered) is a 3D-only ('surface') setting", () => {
  let notify;
  beforeEach(() => {
    P.brickSettings.surfaceStyle = 'clean';
    setup('wall');
    notify = vi.fn();
    window.svgEditor._notifyChange = notify;
  });
  it('one button per declared style, Clean active by default', () => {
    expect($('brickSurfaceStyle_clean')).not.toBeNull();
    expect($('brickSurfaceStyle_weathered')).not.toBeNull();
    expect($('brickSurfaceStyle_clean').classList.contains('active')).toBe(true);
  });
  it('Weathered: saved, toggles, re-masks at once, never re-lays, never pending', () => {
    $('brickSurfaceStyle_weathered').click();
    expect(P.brickSettings.surfaceStyle).toBe('weathered');
    expect($('brickSurfaceStyle_weathered').classList.contains('active')).toBe(true);
    expect($('brickSurfaceStyle_clean').classList.contains('active')).toBe(false);
    expect(notify).toHaveBeenCalledWith('commit');
    expect(runBricks).not.toHaveBeenCalled();
    expect(pending()).toBe(false);
  });
  it('an unknown id falls back to Clean (the sidebar entry point)', () => {
    setSurfaceStyle('weathered');
    setSurfaceStyle('bogus');
    expect(P.brickSettings.surfaceStyle).toBe('clean');
    expect(runBricks).not.toHaveBeenCalled();
  });
});

describe('turn 207: Recessed is the new-board start -- Weathered keeps it, Clean leaves it Recessed', () => {
  beforeEach(() => {
    P.brickSettings.surfaceStyle = 'clean';
    setProf('recessed');
    delete P.brickSettings.groutProfileBeforeStyle;
    setup('wall');
  });
  it('nothing to restore: Weathered stores no "before", Clean keeps Recessed', () => {
    $('brickSurfaceStyle_weathered').click();
    expect(prof()).toBe('recessed');
    expect(P.brickSettings.groutProfileBeforeStyle).toBeUndefined();
    $('brickSurfaceStyle_clean').click();
    expect(prof()).toBe('recessed');
    expect(Number($('brickGroutDepth').value)).toBe(depthOf()); // Recessed shows its depth
  });
});

describe('turn 183: Weathered switches the grout to Recessed; Clean restores what it replaced', () => {
  let notify;
  beforeEach(() => {
    P.brickSettings.surfaceStyle = 'clean';
    setProf('flush');
    delete P.brickSettings.groutProfileBeforeStyle;
    setup('wall');
    notify = vi.fn();
    window.svgEditor._notifyChange = notify;
  });
  it('Weathered -> Recessed (button shows it); Clean -> back to Flush; one re-mask each, never pending', () => {
    $('brickSurfaceStyle_weathered').click();
    expect(prof()).toBe('recessed');
    expect(Number($('brickGroutDepth').value)).toBe(depthOf()); // the depth field shows the recess (the Recessed / Flush pair retired 2026-12-28)
    expect(depthOf()).toBeGreaterThan(0);
    $('brickSurfaceStyle_clean').click();
    expect(prof()).toBe('flush');
    expect(Number($('brickGroutDepth').value)).toBe(0); // Flush shows 0
    expect(P.brickSettings.groutProfileBeforeStyle).toBeUndefined();
    expect(notify).toHaveBeenCalledTimes(2);
    expect(pending()).toBe(false);
  });
  it("the user's own grout pick after Weathered wins: Clean does not undo it", () => {
    $('brickSurfaceStyle_weathered').click();
    fire('brickGroutDepth', 0, 'change'); // the user's own pick: flush, then a recess again
    fire('brickGroutDepth', 0.05, 'change');
    $('brickSurfaceStyle_clean').click();
    expect(prof()).toBe('recessed');
  });
  it('already Recessed: Weathered changes nothing to restore, Clean leaves Recessed', () => {
    setProf('recessed');
    setSurfaceStyle('weathered');
    expect(P.brickSettings.groutProfileBeforeStyle).toBeUndefined();
    setSurfaceStyle('clean');
    expect(prof()).toBe('recessed');
  });
});

describe('F35 item 18 (3): the main sidebar 🧱 BRICK section -- 3D controls + quick settings, applied at once', () => {
  beforeEach(() => setup('wall'));
  it('Max Height (moved to the sidebar): drag previews, release re-lays once, never pending', () => {
    fire('brickReliefHeightSlider', 0.2, 'input');
    expect(runBricks).not.toHaveBeenCalled();
    fire('brickReliefHeightSlider', 0.2, 'change');
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(runBricks.mock.calls[0][1].reliefIn).toBe(0.2);
    expect(pending()).toBe(false);
  });
  it('the Raised/Carved relief toggle (moved to the sidebar) re-lays at once', () => {
    $('brickBtnReliefCarved').click();
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(runBricks.mock.calls[0][1].invert).toBe(true);
    expect(pending()).toBe(false);
  });
  // brick regions (Fred 2026-12-25): the quick Brick size / Wall pattern / Frame bands rows moved to their region panels
  // (#brickSize, the pattern picker, the frame preset picker); the board-wide rows left are Set, Brick colour, Grout colour
  it('one quick row per declared setting, a button per choice, the current one active', () => {
    // (the regroup, owner 2026-12-28: each in its own host -- the feature block's Bricks and Grout sections -- said "all layers")
    const rows = ['brickBoardSetRow', 'brickBoardColourRow', 'brickBoardGroutRow'].flatMap((h) => [...($(h)?.querySelectorAll('label') || [])].map((l) => l.textContent));
    expect(rows).toEqual(['Brick type · all layers', 'Brick colour · all layers', 'Grout colour · all layers']); // + F35 item 55; + Brick colour (Fred 2026-12-25)
    expect($('brickQuick_set_1').classList.contains('active')).toBe(true);
    for (const gone of ['brickQuickRow_size', 'brickQuickRow_pattern', 'brickQuickRow_frameBands']) expect($(gone), gone).toBeNull();
    expect($('brickPattern_stretcher').classList.contains('active')).toBe(true); // the Wall panel's own picker
    expect($('brickFramePreset_single_soldier').classList.contains('active')).toBe(true);
  });
  it.each([
    // (bricks audit 2: Grey brick -- the lit Red brick tapped again re-lays nothing)
    ['set', 'brickQuick_set_4', (c) => expect(c[1].setIds).toMatchObject({ wall: 4, frame: 4, brush: 4 }), 'brickSet_4'],
  ])("quick %s: re-lays once, never pending, and the editor's own button follows", (_n, quickId, check, editorId) => {
    $(quickId).click();
    expect(runBricks).toHaveBeenCalledTimes(1);
    if (check) check(runBricks.mock.calls[0]);
    expect(pending()).toBe(false);
    expect($(quickId).classList.contains('active')).toBe(true);
    expect($(editorId).classList.contains('active')).toBe(true);
  });
  it('a pattern / frame bands pick in the region panels (the same nodes in the main app\'s card) re-lays once, never pending', () => {
    $('brickPattern_herringbone').click();
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(runBricks.mock.calls[0][1].pattern).toBe('herringbone');
    expect(pending()).toBe(false);
    expect($('brickPattern_herringbone').classList.contains('active')).toBe(true);
    runBricks.mockClear();
    $('brickFramePreset_plain').click();
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(pending()).toBe(false);
    expect($('brickFramePreset_plain').classList.contains('active')).toBe(true);
  });
  it('an editor change (re-laid at once, item 27) lays once', () => {
    $('brickPattern_flemish').click();
    expect($('brickPattern_flemish').classList.contains('active')).toBe(true);
    expect(runBricks).toHaveBeenCalledTimes(1);
  });
  it('the Wall panel\'s brick size re-lays at once', () => {
    pickSize('brickSize', 3);
    expect(elementSize(P.brickSettings, 'wall')).toBe(3); // the Wall's size (Fred 2026-10-11; the quick row moved here)
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect($('brickSize').value).toBe('3');
  });
});

// Audit B1-B3 + item 22: the key stamped on each element's RECORD records what is on the canvas; undo/redo,
// Cancel and reload all carry it. Item 27: nothing is pending, whatever the key says.
describe('the laid key through undo, reload and Cancel (item 27: never pending)', () => {
  beforeEach(() => setup('wall'));
  const wallRecord = () => window.svgEditor._sketchLayer.node.querySelector('[data-brick-record="wall-full"]');
  const wallKey = () => wallRecord()?.getAttribute('data-brick-laid');
  const layersChanged = () => document.dispatchEvent(new CustomEvent('editorLayersChanged'));

  it('Generate stamps the current settings key on the wall element', () => {
    const before = wallKey();
    $('brickPattern_herringbone').click();
    $('brickGenerate').click();
    expect(wallKey()).not.toBe(before);
    expect(wallKey()).toContain('herringbone');
  });

  it('undo restoring an older layer key, a reloaded document with a different key, a key-less old board: never pending, never re-laid', () => {
    const stretcherKey = wallKey();
    wallRecord().setAttribute('data-brick-laid', stretcherKey.replace('stretcher', 'stack')); layersChanged(); // what undo / a reopen restores
    expect(pending()).toBe(false);
    wallRecord().removeAttribute('data-brick-laid'); layersChanged(); // bricks saved before the key existed
    expect(pending()).toBe(false);
    expect(runBricks).not.toHaveBeenCalled();
  });

  it('Cancel restoring the entry settings (brickSettingsRestored) re-syncs the panel', () => {
    const entry = JSON.parse(JSON.stringify(P.brickSettings));
    $('brickPattern_basketweave').click();
    Object.assign(P.brickSettings, entry);
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect($('brickPattern_stretcher').classList.contains('active')).toBe(true);
    expect($('brickPattern_basketweave').classList.contains('active')).toBe(false);
    expect(pending()).toBe(false);
  });
});

// Audit C9/C8 (C3/C11's pending badge retired by item 27).
describe('Generate visibility, no pending badge, and a hidden Bricks layer', () => {
  // item 43: the strip shares Generate's pinned block, so only the BUTTON hides
  const slotShown = () => $('brickGenerate').style.display !== 'none';
  const badged = (id) => $(id).hasAttribute('data-brick-pending');

  // Fred 2026-10-10: "in the General tab the Generate button has no purpose" -- BRICK_GENERAL_TAB.generates: false
  // phase 4: General is a branch of the drawer tree, open BESIDE the armed element's -- Generate follows the armed tool
  it('C9: Generate shows for Wall and Frame, hides for Brush, Grout cut, Scissors and no tool; opening General changes nothing', () => {
    expect(BRICK_GENERAL_TAB.generates).toBe(false);
    setup('wall');
    expect(slotShown()).toBe(true);
    for (const t of ['brush', 'scissors']) { $(`brickTool_${t}`).click(); expect(slotShown(), t).toBe(false); }
    $('brickTool_groutCut').click(); // Fred 2026-12-27: the Grout cut tool (the Stripe tool is gone)
    expect(slotShown(), 'groutCut').toBe(false);
    expect($('editorToolbarBrick').closest('.sticky-actions').style.display).not.toBe('none');
    selectBrickRegion('frame');
    expect(slotShown()).toBe(true);
    $('brickTab_general').click(); // the General branch opens; Frame stays armed
    expect(slotShown(), 'general beside frame').toBe(true);
    deselectTool();
    expect(slotShown(), 'no tool').toBe(false);
  });

  it('item 27: no pending badge anywhere -- the Brick tab button -- after a change, with or without a tool', () => {
    setup('wall');
    setEditorTab('brick');
    $('brickPattern_herringbone').click();
    deselectTool();
    for (const id of ['editorTabBrick']) expect(badged(id), id).toBe(false); // the drawer's label went with its tab pair (the Art tabs)
  });

  it('C8: laying bricks onto a hidden Bricks layer warns, and leaves the layer hidden', () => {
    setup('wall');
    window.svgEditor._layers[0].visible = false;
    // item 22 slice 3: the warning reads the laid ELEMENT's layer (its record's) -- the wall lives on that hidden layer
    const node = window.svgEditor._sketchLayer.node;
    let rec = node.querySelector('[data-brick-record="wall-full"]');
    if (!rec) { rec = document.createElementNS('http://www.w3.org/2000/svg', 'g'); rec.setAttribute('data-brick-record', 'wall-full'); node.appendChild(rec); }
    rec.setAttribute('data-layer', window.svgEditor._layers[0].id);
    $('brickPattern_flemish').click(); // item 27: this change re-lays (and warns) at once
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast.mock.calls[0][1]).toBe('warn');
    expect(window.svgEditor._layers[0].visible).toBe(false);
  });

  it('C8: a visible Bricks layer lays without a warning', () => {
    setup('wall');
    $('brickPattern_flemish').click();
    $('brickGenerate').click();
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('audit K2: the Band patterns heading follows the preset', () => {
  beforeEach(() => setup('frame'));
  it('hidden for the None preset (no bands), shown again for a preset with bands', () => {
    $('brickFramePreset_none').click();
    expect($('brickFrameBandPatternLabel').style.display).toBe('none');
    expect($('brickFrameBandPatternList').children.length).toBe(0);
    $('brickFramePreset_plain').click();
    expect($('brickFrameBandPatternLabel').style.display).toBe('');
  });
});

describe('audit C1/C2 (F35 item 16): Wall and Frame are their own tools', () => {
  const kindsOfCall = (i = 0) => runBricks.mock.calls[i][3].kinds;
  const putOnCanvas = (kind) => {
    const node = document.createElement('div');
    const el = document.createElement('polygon');
    el.setAttribute('data-brick-gen', '1');
    el.setAttribute('data-brick', kind);
    node.appendChild(el);
    window.svgEditor._sketchLayer = { node };
  };
  beforeEach(() => setup('brush'));

  it('C2: picking Wall or Frame only shows its settings -- nothing is laid', () => {
    selectBrickRegion('wall');
    selectBrickRegion('frame');
    expect(runBricks).not.toHaveBeenCalled();
  });
  it('C1: Wall + Generate on an empty board lays the wall only', () => {
    selectBrickRegion('wall');
    $('brickGenerate').click();
    expect(kindsOfCall()).toEqual(['wall']);
  });
  it('C1: Frame + Generate lays the frame bands only', () => {
    selectBrickRegion('frame');
    $('brickGenerate').click();
    expect(kindsOfCall()).toEqual(['frame']);
  });
  it('Generate re-lays what is already on the canvas plus the active tool\'s own kind', () => {
    putOnCanvas('frame');
    selectBrickRegion('wall');
    $('brickGenerate').click();
    expect(kindsOfCall()).toEqual(['wall', 'frame']);
  });
  it('the Wall hint no longer claims the whole board', () => {
    selectBrickRegion('wall');
    expect($('brickToolHint').textContent).toMatch(/frame's interior/);
    expect($('brickToolHint').textContent).not.toMatch(/^Fills the whole board/);
  });
});

describe('F35 item 16 + 66: the band contour (the retired Offset-from-frame is a LEGACY read), and per-element Level', () => {
  let notify;
  beforeEach(() => {
    delete P.brickSettings.frameOffset; // item 66: a new board never writes it
    P.brickSettings.elementLevelIn = { wall: 0, frame: 0 };
    setup('frame');
    notify = vi.fn();
    window.svgEditor._notifyChange = notify;
    window.svgEditor._mW = 7; window.svgEditor._mH = 9;
  });
  it('Fred 2026-10-10: Offset from frame is back (a distance only); untouched, the bands follow the OUTER edge (0) and nothing is written', () => {
    const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf-8');
    expect(html).toMatch(/id="brickFrameOffsetDistance"/);
    expect(html).not.toMatch(/id="brickFrameOffsetOn"/); // the ON/OFF box stays retired
    expect($('brickFrameOffsetDistance').value).toBe('0');
    $('brickGenerate').click();
    expect(frameContourSilhouette.mock.calls.at(-1)[1]).toBe(0);
    expect(P.brickSettings).not.toHaveProperty('frameOffset');
  });
  it('a distance change writes frameOffset { on: true, distance } and re-lays once at it (one commit)', () => {
    const calls = runBricks.mock.calls.length;
    fire('brickFrameOffsetDistance', 0.25, 'change');
    expect(P.brickSettings.frameOffset).toEqual({ on: true, distance: 0.25 });
    expect(runBricks.mock.calls.length - calls).toBe(1);
    expect(frameContourSilhouette.mock.calls.at(-1)[1]).toBe(0.25);
    expect(pending()).toBe(false);
  });
  it('Fred 2026-12-26: the distance may be negative (the bands start OUT past the frame edge): the range allows -0.5, the input offers it, -0.25 is stored and laid at', () => {
    expect(FRAME_OFFSET_RANGE).toEqual({ min: -0.5, max: 1, step: 0.0625 });
    fire('brickFrameOffsetDistance', -0.25, 'change');
    expect($('brickFrameOffsetDistance').min).toBe('-0.5');
    expect($('brickFrameOffsetDistance').max).toBe('1');
    expect(P.brickSettings.frameOffset).toEqual({ on: true, distance: -0.25 });
    expect(frameContourSilhouette.mock.calls.at(-1)[1]).toBe(-0.25);
    expect($('brickFrameOffsetDistance').value).toBe('-0.25');
  });
  it('legacy read: a board saved with a distance keeps laying at it (byte-identical to before item 66)', () => {
    P.brickSettings.frameOffset = { on: true, distance: 0.3 };
    $('brickGenerate').click();
    expect(frameContourSilhouette.mock.calls.at(-1)[1]).toBe(0.3);
  });
  it('legacy read: a board saved with OFF keeps following the board outline', () => {
    P.brickSettings.frameOffset = { on: false, distance: 0 };
    buildRibbonPrimitives.mockClear();
    $('brickGenerate').click();
    const contour = buildRibbonPrimitives.mock.calls.at(-1)[0];
    expect(contour.map((p) => [p.p0.x, p.p0.y])).toEqual([[0, 0], [7, 0], [7, 9], [0, 9]]);
  });
  it('audit v2 N6 (closed by item 27): Level, saved per element kind, re-lays at once like every setting', () => {
    fire('brickLevel_frame', 0.0625, 'change');
    fire('brickLevel_wall', -0.03125, 'change');
    expect(P.brickSettings.elementLevelIn).toEqual({ wall: -0.03125, frame: 0.0625 });
    expect(runBricks).toHaveBeenCalledTimes(2);
    expect(runBricks.mock.calls[1][1].elementLevelIn).toEqual({ wall: -0.03125, frame: 0.0625 });
    expect(pending()).toBe(false);
  });
});

describe("turn 189 (Fred): the Wear slider shows only for Weathered, saves on drag, re-masks on release", () => {
  let notify;
  beforeEach(() => {
    P.brickSettings.surfaceStyle = 'clean';
    P.brickSettings.surfaceWear = 0.5;
    setup('wall');
    notify = vi.fn();
    window.svgEditor._notifyChange = notify;
  });
  it('hidden for Clean, shown (at the saved value) for Weathered, hidden again for Clean', () => {
    expect($('brickSurfaceWearRow').style.display).toBe('none');
    $('brickSurfaceStyle_weathered').click();
    expect($('brickSurfaceWearRow').style.display).toBe('');
    expect($('brickSurfaceWear').value).toBe('0.5');
    $('brickSurfaceStyle_clean').click();
    expect($('brickSurfaceWearRow').style.display).toBe('none');
  });
  it('drag ticks only save; release re-masks once; never re-lays, never pending', () => {
    $('brickSurfaceStyle_weathered').click();
    notify.mockClear();
    fire('brickSurfaceWearSlider', 0.8, 'input');
    fire('brickSurfaceWearSlider', 0.9, 'input');
    expect(P.brickSettings.surfaceWear).toBe(0.9);
    expect(notify).not.toHaveBeenCalled();
    fire('brickSurfaceWearSlider', 0.9, 'change');
    expect(notify).toHaveBeenCalledTimes(1);
    expect(runBricks).not.toHaveBeenCalled();
    expect(pending()).toBe(false);
  });
});

describe('audit C6: the Brick tab Stripe picks a brick STYLE per run (A/B/C thumbnails)', () => {
  let commit;
  beforeEach(async () => {
    P.brickSettings.stripeStyles = ['red_bricks', 'white_continuous', 'red_continuous'];
    setup('brush');
    commit = (await import('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js')).commitEdit;
    commit.mockClear();
  });
  const visible = (id) => $(id).style.display !== 'none';
  // (Fred 2026-12-27, "Stripe is stupid": the Brick Stripe tool is gone, so its panel checks went with it; a striped
  // stroke drawn before keeps its runs and their picked styles -- tests/brick-stroke-cut.test.js pins its lay)

  it('a pick is saved, re-commits once (every striped run follows), never re-lays or pends the Wall', () => {
    $('stripeBrickStyle_B_white_bricks').click();
    expect(P.brickSettings.stripeStyles).toEqual(['red_bricks', 'white_bricks', 'red_continuous']);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(window.svgEditor._brickSettings).toBe(P.brickSettings);
    expect(runBricks).not.toHaveBeenCalled();
    expect(pending()).toBe(false);
    setStripeStyle(0, 'nope');
    expect(P.brickSettings.stripeStyles[0]).toBe('red_bricks');
  });
});

describe('turn 195: Generate failure, and items 20 + 27 (a brush stroke change re-lays the Wall at once)', () => {
  beforeEach(() => setup('wall'));
  it('an engine throw: error toast, the change reports failure, the previous bricks are kept', () => {
    runBricks.mockImplementationOnce(() => { throw new Error('engine boom'); });
    $('brickPattern_herringbone').click();
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast.mock.calls[0][1]).toBe('error');
    expect(showToast.mock.calls[0][0]).toMatch(/previous bricks are kept/);
    expect(pending()).toBe(false);
  });
  it('with a Wall laid, adding or deleting a brush stroke (an editor commit) re-lays the Wall once; an unrelated commit does not', async () => {
    const node = window.svgEditor._sketchLayer.node; // setup laid the wall onto it
    window.svgEditor._sketchLayer.children = () => ({ toArray: () => [] });
    // item 68: the brush re-lay runs a microtask after the commit (it amends the gesture's own undo step)
    const commit = async () => { document.dispatchEvent(new CustomEvent('editorCommit', { detail: { editor: window.svgEditor } })); await Promise.resolve(); await Promise.resolve(); };
    await commit(); // nothing changed: no re-lay
    expect(runBricks).not.toHaveBeenCalled();
    const stroke = document.createElement('polygon');
    stroke.setAttribute('data-brick-gen', '1'); stroke.setAttribute('data-brick', 'brush'); stroke.setAttribute('points', '1,1 2,1 2,1.3 1,1.3');
    node.appendChild(stroke);
    await commit();
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(runBricks.mock.calls[0][3].kinds).toContain('wall');
    await commit(); // laid around it now: no second re-lay
    expect(runBricks).toHaveBeenCalledTimes(1);
    stroke.remove();
    await commit();
    expect(runBricks).toHaveBeenCalledTimes(2);
    expect(pending()).toBe(false);
  });
  // brick regions (ASUS matrix brush group on 618f0795: 'Raised brush mode: Grout' left the grout stroke after one Undo --
  // its re-lay was merged into a relay still queued from the mode click and kept THAT step's amend, no longer the stack's
  // top, so the lay pushed a second step): a queued relay that takes a newer gesture's relay amends the NEWER step
  it('a brush re-lay merged into a still-queued relay amends the newest gesture\'s step (one stroke = one undo step)', async () => {
    const { setPaintScheduler } = await import('../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js');
    const held = []; setPaintScheduler((fn) => held.push(fn));
    try {
      const ed = window.svgEditor, node = ed._sketchLayer.node;
      ed._sketchLayer.children = () => ({ toArray: () => [] });
      const commit = async () => { document.dispatchEvent(new CustomEvent('editorCommit', { detail: { editor: ed } })); await Promise.resolve(); await Promise.resolve(); };
      const addStroke = (y) => { const s = document.createElement('polygon'); s.setAttribute('data-brick-gen', '1'); s.setAttribute('data-brick', 'brush'); s.setAttribute('points', `1,${y} 2,${y} 2,${y + 0.3} 1,${y + 0.3}`); node.appendChild(s); };
      const first = { step: 'first' }, second = { step: 'second' };
      addStroke(1); ed._lastPushedState = first; await commit(); // queued, its lay waits for the paint
      addStroke(2); ed._lastPushedState = second; await commit(); // the next gesture, its step now on top
      expect(runBricks).not.toHaveBeenCalled();
      while (held.length) held.shift()();
      await Promise.resolve();
      expect(runBricks).toHaveBeenCalledTimes(1);
      expect(runBricks.mock.calls[0][3].amend).toBe(second);
    } finally { setPaintScheduler((fn) => fn()); }
  });
});

describe('turn 197: Stripe hides the shared rows; F35 item 21 Large stones (fieldstone walls only)', () => {
  const shown = (id) => $(id).style.display !== 'none';
  // phase 4: a row can sit in a FOLDED branch of the drawer tree -- on screen = no ancestor hides it
  const onScreen = (id) => { for (let e = $(id); e; e = e.parentElement) if (e.style.display === 'none' || e.hidden) return false; return true; };
  beforeEach(() => {
    try { localStorage.removeItem('bspline.brick.drawerOpen'); } catch (_) { /* the tree's first look (BRICK_TREE_OPEN_KEY) */ }
    P.brickSettings.largeStones = 0.5;
    setup('wall');
  });
  // item 43 changes turn 197's "Set and Brick size..Seed show for a tool": each block shows by its declared SCOPE --
  // global (suppression..seed) only in General, element (Set, size + joint since 2026-10-11) in a tool's tab
  it('Grout cut declares sharedRows: false -> its tab shows no shared row; the Wall tab shows its element rows only', () => {
    expect(shown('brickSharedSet')).toBe(true);
    expect(shown('brickGroutWidthRow')).toBe(true);
    expect(shown('brickSizeBlock')).toBe(true); // per element since 2026-10-11 (the Wall's Size & joint)
    $('brickTool_groutCut').click(); // Fred 2026-12-27 (was the Stripe tool, gone)
    for (const id of ['brickSharedSet', 'brickGroutWidthRow', 'brickSizeBlock', 'brickGroutDepthRow']) expect(shown(id), id).toBe(false);
    selectBrickRegion('wall');
    expect(shown('brickSharedSet')).toBe(true);
    expect(shown('brickGroutWidthRow')).toBe(true);
  });
  // brick regions (Fred 2026-12-25): the Wall / Frame / Strokes rows keep the size + joint as the region's own. The Bricks
  // regroup (Fred 2026-12-28, "general above + layer"): General (the feature block) shows ABOVE the selected region's
  it('brick regions: General always shows; the selected region\'s sections under it, none while no region is selected', () => {
    expect(onScreen('brickSharedLayout')).toBe(true); // General's host: shown above the Wall's
    for (const id of ['brickSharedSet', 'brickSizeBlock', 'brickGroutWidthRow', 'brickWallSection', 'brickToolHint']) expect(onScreen(id), id).toBe(true);
    selectBrickRegion(null, { arm: true }); // the Bricks row
    expect(onScreen('brickSharedLayout')).toBe(true);
    expect(onScreen('brickWallSection')).toBe(false);
    $('brickTab_general').click(); // the title folds like the caret (a second tap closes it)
    expect(onScreen('brickSharedLayout')).toBe(false);
    $('brickBranch_general').querySelector('.drawer-branch-caret').click();
    expect(onScreen('brickSharedLayout')).toBe(true);
    $('brickBranch_general').querySelector('.drawer-branch-caret').click();
    expect(onScreen('brickSharedLayout')).toBe(false);
  });
  it('the Large stones row shows only for a fieldstone wall (item 23: the Fieldstone pattern = the rock set)', () => {
    expect(shown('brickLargeStonesRow')).toBe(false); // red brick, stretcher
    $('brickPattern_fieldstone').click();
    expect(shown('brickLargeStonesRow')).toBe(true);
    $('brickPattern_stretcher').click(); // a bond: bricks again (brick type everywhere: a type tap keeps Fieldstone)
    expect(P.brickSettings.pattern).toBe('stretcher');
    expect(shown('brickLargeStonesRow')).toBe(false);
    engineOpts.extra = [];
  });
  it('a layout setting: the slider previews while dragged, re-lays with it on release', () => {
    $('brickPattern_fieldstone').click();
    runBricks.mockClear();
    fire('brickLargeStonesSlider', 0.8, 'input');
    expect(runBricks).not.toHaveBeenCalled();
    fire('brickLargeStonesSlider', 0.8, 'change');
    expect(P.brickSettings.largeStones).toBe(0.8);
    expectReLaidAtOnce((c) => expect(c[1].largeStones).toBe(0.8));
  });
});

describe("audit (88's matrix): controls grey out while their declared requirement is unmet", () => {
  beforeEach(() => {
    P.brickSettings.suppression = 0;
    setProf('flush');
    setup('wall');
  });
  it('Clumping (both inputs) is disabled at Suppression 0, with the reason; Suppression > 0 enables it', () => {
    expect($('brickClumpingSlider').disabled).toBe(true);
    expect($('brickClumping').disabled).toBe(true);
    expect($('brickClumping').title).toMatch(/Missing bricks 0/); // the reason names the control by its label (Suppression -> 'Remove bricks', Fred 2026-11-22 -> 'Crumble', 2026-12-26; the regroup's mock 2026-12-28 -> 'Missing bricks')
    fire('brickSuppressionSlider', 0.3, 'input');
    fire('brickSuppressionSlider', 0.3, 'change');
    expect($('brickClumpingSlider').disabled).toBe(false);
    expect($('brickClumping').title).toBe('');
  });
  it('Joint depth is never greyed (owner 2026-12-28: the one joint setting, 0 = flush): live at Flush and at a recess', () => {
    window.svgEditor._notifyChange = vi.fn();
    expect($('brickGroutDepth').disabled).toBe(false);
    fire('brickGroutDepth', 0.05, 'change');
    expect($('brickGroutDepth').disabled).toBe(false);
    fire('brickGroutDepth', 0, 'change');
    expect($('brickGroutDepth').disabled).toBe(false);
  });
  // A2 (3D-panel audit, measured: under Flush the field was greyed but its + still moved 0.05 -> 0.055): a number
  // field's -/+ stepper (ui-bindings.js attachNumberSteppers' wrapper, buttons without ids) follows the field's rule
  it('a greyed number field greys its -/+ stepper too, with the same reason', () => {
    window.svgEditor._notifyChange = vi.fn();
    // (was Grout depth under Flush; that rule left with the Recessed / Flush pair, 2026-12-28 -- Clumping at Missing bricks 0 now)
    const input = $('brickClumping');
    const wrap = document.createElement('div'); wrap.className = 'cad-stepper';
    input.parentNode.insertBefore(wrap, input);
    const minus = document.createElement('button'), plus = document.createElement('button');
    wrap.append(minus, input, plus);
    fire('brickSuppressionSlider', 0.3, 'change');
    fire('brickSuppressionSlider', 0, 'change');
    expect([minus.disabled, plus.disabled]).toEqual([true, true]);
    expect(plus.title).toMatch(/Missing bricks 0/);
    fire('brickSuppressionSlider', 0.3, 'change');
    expect([minus.disabled, plus.disabled]).toEqual([false, false]);
  });
});

describe('turn 197 (88): a number box applies while typing, once the typing pauses', () => {
  afterEach(() => vi.useRealTimers());
  it('Grout depth (3D-only): each keystroke saves; ONE re-mask 400 ms after the last one', () => {
    setup('wall');
    vi.useFakeTimers();
    const notify = vi.fn();
    window.svgEditor._notifyChange = notify;
    setProf('recessed');
    fire('brickGroutDepth', 0.06, 'input');
    vi.advanceTimersByTime(200);
    fire('brickGroutDepth', 0.07, 'input');
    expect(depthOf()).toBe(0.07);
    expect(notify).not.toHaveBeenCalled();
    vi.advanceTimersByTime(399);
    expect(notify).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(runBricks).not.toHaveBeenCalled();
  });
});

describe('turn 201: the Raised brush merged into the Brush (Level + modes in its Height section; Level 0 = a plain stroke)', () => {
  beforeEach(() => {
    delete P.brickSettings.brushLevelIn; // absent = a plain stroke (every board saved before the merge)
    delete P.brickSettings.brushRaisedMode;
    engineOpts.extra = [];
    setup('wall');
    window.svgEditor.setMode = vi.fn();
  });
  it('brick regions (Fred 2026-12-25): no Raised tool button; a plain Brush stroke freezes no level / mode, a raised one freezes { levelIn, strokeMode }', () => {
    expect($('brickTool_raisedBrush')).toBeNull();
    $('brickTool_brush').click();
    expect(window.svgEditor.setMode).toHaveBeenCalledWith('brickBrush');
    expect(window.svgEditor._brickSettings).toBe(P.brickSettings);
    // item 23: only its own set is frozen in; item 29: + Rustic; + its joint; + (2026-10-11) the Brush's size, which every stroke follows
    expect(window.svgEditor._brickStrokeOverrides()).toEqual({ setId: 1, rustic: 0, brickLengthIn: elementSize(P.brickSettings, 'brush'), grout: expect.objectContaining({ widthIn: 0.034 }) });
    fire('brickRaisedLevel', 0.125, 'input'); // changed AFTER picking the tool: the next stroke still gets it
    expect(window.svgEditor._brickStrokeOverrides()).toMatchObject({ setId: 1, rustic: 0, levelIn: 0.125, strokeMode: 'bricks' });
    expect(window.svgEditor._brickStrokeOverrides().grout.widthIn).toBe(0.034); // + its own joint (grout per element)
    expect(P.brickSettings.brushLevelIn).toBe(0.125);
    expect($('brickBrushSection').style.display).not.toBe('none');
  });
  it('Level back to 0 (and mode Raised bricks) is a plain stroke again: its overrides carry no Raised fields', () => {
    $('brickTool_brush').click();
    fire('brickRaisedLevel', 0.125, 'input');
    expect(window.svgEditor._brickStrokeOverrides().levelIn).toBe(0.125);
    fire('brickRaisedLevel', 0, 'input');
    expect(window.svgEditor._brickStrokeOverrides()).toEqual({ setId: 1, rustic: 0, brickLengthIn: elementSize(P.brickSettings, 'brush'), grout: expect.objectContaining({ widthIn: 0.034 }) });
  });
  it('the Grout cut TOOL shows and arms now the engine lists groutCut (T86 item 10); hidden + refused without it', () => {
    // Fred 2026-12-27 ("I want a grout cut and a brick stroke as separate tools"): was the Raised brush's Grout cut mode
    const resync = () => document.dispatchEvent(new CustomEvent('brickSettingsRestored')); // the panel's full re-sync
    engineOpts.drop = ['groutCut'];
    $('brickTool_brush').click(); resync();
    expect($('brickTool_groutCut').style.display).toBe('none');
    $('brickTool_groutCut').click();
    expect(window.svgEditor._brickStrokeOverrides().strokeMode).not.toBe('grout'); // refused while hidden
    engineOpts.drop = [];
    resync();
    expect($('brickTool_groutCut').style.display).toBe('');
    $('brickTool_groutCut').click();
    expect(window.svgEditor._brickStrokeOverrides()).toMatchObject({ levelIn: 0, strokeMode: 'grout' }); // a grout cut freezes its mode even at level 0
    $('brickTool_brush').click();
  });
  it('Brush Raised settings never make the Wall pending', () => {
    $('brickTool_brush').click();
    fire('brickRaisedLevel', 0.1, 'input');
    expect(pending()).toBe(false);
    expect(runBricks).not.toHaveBeenCalled();
  });
});

describe('F35 item 13: the Wall pattern picker is an engine-drawn icon grid (flattened: one grid, family order)', () => {
  beforeEach(() => setup('wall'));
  it('every pattern appears once, in ONE grid with no family headings, in the declared family order; icon only, name as tooltip', async () => {
    const { BRICK_PATTERNS } = await import('../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js');
    expect($('brickPatternList').querySelectorAll('.brick-pattern-family, .brick-pattern-family-label')).toHaveLength(0);
    const order = [...$('brickPatternList').children].map((b) => b.id.replace('brickPattern_', ''));
    expect(order.slice(0, 7)).toEqual(['none', 'stretcher', 'banded_running', 'stack', 'soldier', 'header', 'flemish']); // Bonds first; Banded (a stretcher wall with soldier courses) sits beside Stretcher
    expect(order.indexOf('herringbone')).toBeLessThan(order.indexOf('fieldstone'));
    const btns = [...$('brickPatternList').querySelectorAll('button')];
    expect(btns.map((b) => b.id.replace('brickPattern_', '')).sort()).toEqual(Object.keys(BRICK_PATTERNS).sort());
    const hb = $('brickPattern_herringbone');
    expect(hb.title).toBe('Herringbone');
    expect(hb.querySelector('svg')).not.toBeNull();
    expect(hb.textContent.trim()).toBe('');
  });
  it('the quick Wall pattern row is gone (its icons are the Wall panel\'s grid, above); the quick Set row stays text', () => {
    expect($('brickQuickRow_pattern')).toBeNull(); // brick regions (Fred 2026-12-25)
    expect($('brickQuick_set_1').textContent).toBe('Red brick');
  });
});

describe('F35 item 15: raised accents -- a preset icon grid + Click bricks, 3D-only (never pending)', () => {
  beforeEach(() => { P.brickSettings.accent = { preset: 'none', levelIn: 0.0625, clicks: [] }; setup('wall'); });
  it('None + the tailored presets, icon only with the name as tooltip; the level row hidden for None', async () => {
    const { accentPresetsForPattern } = await import('../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js');
    const btns = [...$('brickAccentList').querySelectorAll('button')];
    const presets = accentPresetsForPattern(P.brickSettings.pattern);
    expect(btns.map((b) => b.id)).toEqual(['brickAccent_none', ...presets.map((p) => `brickAccent_${p.id}`)]);
    expect($('brickAccent_zigzag').title).toBe('Stepped zigzag');
    expect($('brickAccent_zigzag').querySelector('svg')).not.toBeNull();
    expect($('brickAccent_zigzag').textContent.trim()).toBe('');
    expect($('brickAccent_none').classList.contains('active')).toBe(true);
    expect($('brickAccentLevelRow').style.display).toBe('none');
  });
  it('a preset pick and the level are 3D-only: saved, re-masked, never re-laid or pending', () => {
    const notify = vi.fn();
    window.svgEditor._notifyChange = notify;
    $('brickAccent_zigzag').click();
    expect(P.brickSettings.accent.preset).toBe('zigzag');
    expect($('brickAccent_zigzag').classList.contains('active')).toBe(true);
    expect($('brickAccentLevelRow').style.display).toBe('');
    fire('brickAccentLevel', -0.03125, 'change');
    expect(P.brickSettings.accent.levelIn).toBe(-0.03125);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(runBricks).not.toHaveBeenCalled();
    expect(pending()).toBe(false);
  });
  it('Pick bricks (a Wall sub-tool, brick regions 2026-12-25) arms the canvas mode as Custom; another region or a preset disarms it', () => {
    const modes = [];
    window.svgEditor.setMode = (m) => { window.svgEditor._currentMode = m; modes.push(m); };
    $('brickTool_pick').click();
    expect(P.brickSettings.accent.preset).toBe('custom');
    expect(window.svgEditor._currentMode).toBe('brickAccentClick');
    expect($('brickTool_pick').classList.contains('active')).toBe(true);
    $('brickAccent_checker').click();
    expect(window.svgEditor._currentMode).not.toBe('brickAccentClick'); // back to the Wall's own mode (Select)
    $('brickTool_pick').click();
    expect(window.svgEditor._currentMode).toBe('brickAccentClick');
    selectBrickRegion('frame');
    expect(window.svgEditor._currentMode).not.toBe('brickAccentClick');
    expect($('brickTool_pick').classList.contains('active')).toBe(false);
  });
});

describe('audit v2 (AUDIT-BRICK-TAB-v2.md): N2 N3 N4 N5 N7 N9 N11', () => {
  const shown = (id) => $(id).style.display !== 'none';
  beforeEach(() => { P.editorSvg = null; });

  it("N2: P.brickSettings REPLACED (reload / project load) -> the panel shows the board's values (the one panel, editor + main card)", () => {
    setup('brush');
    const before = P.brickSettings;
    P.brickSettings = { ...JSON.parse(JSON.stringify(before)), pattern: 'fieldstone', sizeByElement: { wall: 1.5, frame: 1.5, brush: 1.5 }, surfaceStyle: 'weathered' };
    window.svgEditor._brickSettings = before; // an armed Brush still holds the old object
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect($('brickPattern_fieldstone').classList.contains('active')).toBe(true);
    P.brickSettings.pattern = 'herringbone';
    document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
    expect($('brickPattern_herringbone').classList.contains('active')).toBe(true);
    expect($('brickSize').value).toBe('1.5');
    expect(window.svgEditor._brickSettings).toBe(P.brickSettings);
    P.brickSettings = before;
  });

  it('N4: a brush-only board never shows a Generate dot (nothing for Generate to re-lay)', () => {
    setup('brush');
    pickSize('brickSize', 3);
    $('brickSet_1').click();
    expect(pending()).toBe(false);
    expect($('editorTabBrick').hasAttribute('data-brick-pending')).toBe(false);
  });

  it('N5: no Wall/Frame bricks -> the sidebar BRICK controls are greyed with a visible reason; a Generate enables them', () => {
    setup('brush');
    expect($('brickBtnReliefCarved').disabled).toBe(true);
    // (the board-wide quick Set left the page: the Bricks regroup, Fred 2026-12-28 -- Brick type is per layer only)
    expect($('brickBtnReliefCarved').title).toMatch(/No bricks on this board yet/);
    expect(shown('brickSidebarNoBricks')).toBe(true);
    selectBrickRegion('wall');
    $('brickGenerate').click();
    expect($('brickBtnReliefCarved').disabled).toBe(false);
    expect(shown('brickSidebarNoBricks')).toBe(false);
  });

  it('N5: a reloaded board whose saved drawing has wall bricks counts as laid before the editor loads it', () => {
    P.editorSvg = '<svg><polygon data-brick-gen="1" data-brick="wall" points="0,0 1,0 1,1"/></svg>';
    setup('brush');
    expect($('brickBtnReliefCarved').disabled).toBe(false);
  });

  it("N7: Scissors hides the shared rows too (a cut keeps each piece's draw-time settings)", () => {
    setup('wall');
    $('brickTool_scissors').click();
    for (const id of ['brickSharedSet', 'brickGroutWidthRow', 'brickSizeBlock', 'brickGroutDepthRow']) expect(shown(id), id).toBe(false); // item 43: by scope
  });

  // item 66 inverts N9's "no template -> a toast": no template = the bands follow the board rectangle; the toast stays
  // for a template whose outline cannot carry a contour
  it('item 66: the Frame tool with NO template lays its bands along the board rectangle (no toast)', () => {
    setup('frame');
    window.svgEditor._mW = 7; window.svgEditor._mH = 9;
    frameContext.mockImplementation(() => null);
    try {
      buildRibbonPrimitives.mockClear();
      $('brickGenerate').click();
      expect(showToast).not.toHaveBeenCalledWith(FRAME_NEEDS_A_FRAME, 'warn');
      expect(buildRibbonPrimitives.mock.calls.at(-1)[0].map((p) => [p.p0.x, p.p0.y])).toEqual([[0, 0], [7, 0], [7, 9], [0, 9]]);
    } finally {
      frameContext.mockImplementation(() => ({ defs: { templates: [] }, record: { templateId: 'template_1' } }));
    }
  });
  it('N9: a template whose outline cannot carry a contour says so in a toast (not only the console)', () => {
    setup('frame');
    frameContourSilhouette.mockImplementationOnce(() => ({ error: 'degenerate' }));
    $('brickGenerate').click();
    expect(showToast).toHaveBeenCalledWith(FRAME_NEEDS_A_FRAME, 'warn');
  });

  it('N11: the Brick tab with no tool on a board with no bricks shows the start hint, naming the tools', () => {
    setup('brush');
    setEditorTab('brick');
    deselectTool();
    expect(shown('brickStartHint')).toBe(true);
    expect($('brickStartHint').textContent).toMatch(/Wall/);
    expect($('brickStartHint').textContent).toContain(FRAME_LABELS.brick);
    expect($('brickStartHint').textContent).toMatch(/Brick stroke/); // Fred 2026-12-27: the Brush is the Brick stroke tool
    selectBrickRegion('wall');
    expect(shown('brickStartHint')).toBe(false);
    setEditorTab('artwork');
    expect(shown('brickStartHint')).toBe(false);
  });
});

describe('turn 207 (Fred / 88): the Frame element (and the Wall in it) follows the frame record', () => {
  let modal;
  const openEditor = (open) => {
    modal = modal || Object.assign(document.createElement('div'), { id: 'svgEditorModal' });
    if (!modal.isConnected) document.body.appendChild(modal);
    modal.style.display = open ? '' : 'none';
  };
  afterEach(() => { modal?.remove(); modal = null; P.frame = null; });

  afterEach(() => vi.useRealTimers());
  it.each([['editor open', true], ['editor closed (sidebar)', false]])('%s: a template change re-lays the laid kinds once it settles (350 ms), never pending (item 27)', (_n, open) => {
    vi.useFakeTimers();
    setup('wall');
    openEditor(open);
    setFrameRecord({ templateId: 'template_3', params: {} });
    expect(runBricks).not.toHaveBeenCalled(); // settling
    vi.advanceTimersByTime(350);
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect(runBricks.mock.calls[0][3].kinds).toEqual(['wall']);
    expect(pending()).toBe(false);
  });

  it('a handle DRAG re-lays once, after the release settles -- not per drag tick', () => {
    vi.useFakeTimers();
    setup('wall');
    openEditor(true);
    window.svgEditor._frameHandleDrag = 'h1';
    for (let k = 1; k <= 5; k++) { setFrameRecord({ templateId: 'template_3', params: { k } }); vi.advanceTimersByTime(100); }
    vi.advanceTimersByTime(1000);
    expect(runBricks).not.toHaveBeenCalled(); // still dragging
    window.svgEditor._frameHandleDrag = null; // released
    vi.advanceTimersByTime(350);
    expect(runBricks).toHaveBeenCalledTimes(1);
  });

  it('a frame write that leaves the frame as laid re-lays nothing; a tab switch never re-lays', () => {
    vi.useFakeTimers();
    setFrameRecord({ templateId: 'template_3', params: {} }); // a real record, then the bricks laid on it
    setup('wall');
    vi.advanceTimersByTime(350); // that write's own settle: laid on it already -> nothing
    setFrameRecord({}); // a write that changes nothing
    vi.advanceTimersByTime(350);
    setEditorTab('frame'); setEditorTab('brick');
    vi.advanceTimersByTime(1000);
    expect(runBricks).not.toHaveBeenCalled();
  });

  it('no laid bricks: a frame change re-lays nothing', () => {
    setup('brush');
    openEditor(false);
    setFrameRecord({ templateId: 'template_3', params: {} });
    expect(runBricks).not.toHaveBeenCalled();
  });

  // item 66 changes turn 207's "template None clears the Frame": with no template the bands follow the board rectangle,
  // so the Frame element re-lays there; a template whose outline cannot carry a contour still clears it (no geometry)
  it('Frame bricks on the canvas, template switched to None: Generate re-lays the Frame along the board rectangle', () => {
    setup('frame');
    frameContext.mockImplementation(() => null);
    try {
      $('brickGenerate').click();
      const call = runBricks.mock.calls.at(-1);
      expect(call[3].kinds).toContain('frame');
      expect(call[2]).toBeTruthy();
    } finally {
      frameContext.mockImplementation(() => ({ defs: { templates: [] }, record: { templateId: 'template_1' } }));
    }
  });
  it('Frame bricks on the canvas, a template whose outline cannot carry a contour: the Frame kind re-lays with no frame = clears it', () => {
    setup('frame');
    frameContourSilhouette.mockImplementation(() => ({ error: 'degenerate' }));
    try {
      $('brickGenerate').click();
      const call = runBricks.mock.calls.at(-1);
      expect(call[3].kinds).toContain('frame');
      expect(call[2]).toBeFalsy();
    } finally {
      frameContourSilhouette.mockImplementation(() => ({ primitives: [] }));
    }
  });
});

describe('F35 item 23: per-element Set, Fieldstone = the rock set', () => {
  const bandIds = () => [...document.querySelectorAll('#brickFrameBandPatternList button[id^=brickFrameBandPattern_]')].map((b) => b.id);
  beforeEach(() => { P.brickSettings.frameBandPatterns = []; });

  it('the Set row lists the BRICK sets from their declarations -- no White Rocks', () => {
    setup('wall');
    // T86 item 24 (seat B): Grey brick (set 4, a bond set) joins by its own declaration; Grey stone (set 5, coursed
    // rubble) is not a bond set, so like White Rocks it is not listed here
    // item 61: the row holds every set some element can take; the Wall shows its own (the Frame adds the band-capable ones)
    // brick type everywhere (Fred 2026-12-28, "keep the look"): a bond also takes Grey stone (a block bond), not the square stones
    expect([...document.querySelectorAll('#brickSetRow button')].filter((b) => b.style.display !== 'none').map((b) => [b.id, b.textContent])).toEqual([['brickSet_1', 'Red brick'], ['brickSet_4', 'Grey brick'], ['brickSet_5', 'Grey stone']]);
    expect([...document.querySelectorAll('#brickBoardSetRow [id^=brickQuick_set_]')].map((b) => b.id)).toEqual(['brickQuick_set_1', 'brickQuick_set_4']);
  });

  it('Wall + Fieldstone: the wall is rock (no brick set shown active), laid with the Fieldstone pattern', () => {
    setup('wall');
    $('brickPattern_fieldstone').click();
    expect($('brickSet_1').classList.contains('active')).toBe(false);
    expect(runBricks.mock.calls.at(-1)[1].pattern).toBe('fieldstone');
    // brick type everywhere (Fred 2026-12-28): Red brick picked for it lays Fieldstone in Red brick faces -- the pattern stays
    $('brickSet_1').click();
    expect(P.brickSettings.pattern).toBe('fieldstone');
    expect(elementSetId(P.brickSettings, 'wall')).toBe(1);
    expect($('brickSet_1').classList.contains('active')).toBe(true);
  });

  // F35 item 46 (Fred: "these can't be changed back after clicking") inverts item 23's "then only Fieldstone is offered":
  // a band row always lists every band pattern, so a rock frame can go back to bricks
  it('Frame: Fieldstone is offered (bandCapable); picking it on one band makes EVERY band fieldstone, and every row STILL lists every band pattern', () => {
    setup('frame');
    $('brickFramePreset_plain').click(); $('brickFrameOption_bands_3').click(); // brick frame redo: Plain, 3 bands (setup() resets to the 1-band preset)
    expect($('brickFrameBandPattern_0_fieldstone').disabled).toBe(false);
    expect(bandIds()).toContain('brickFrameBandPattern_0_soldier');
    const full = bandIds().length;
    $('brickFrameBandPattern_1_fieldstone').click();
    expect(P.brickSettings.frameBandPatterns).toEqual(FRAME_PRESETS.plain_soldier_3.map(() => 'fieldstone'));
    expect(bandIds()).toHaveLength(full);
    for (let i = 0; i < FRAME_PRESETS.plain_soldier_3.length; i++) expect(bandIds()).toContain(`brickFrameBandPattern_${i}_soldier`);
    expect(runBricks).toHaveBeenCalled();
  });

  it('item 46: Fieldstone, then Soldier on band 1 -> band 1 soldier, the frame is bricks again (its own set), rows still full', () => {
    setup('frame');
    $('brickFramePreset_plain').click(); $('brickFrameOption_bands_3').click(); // brick frame redo: Plain, 3 bands
    const full = bandIds().length;
    $('brickFrameBandPattern_0_fieldstone').click();
    expect(elementSetId(P.brickSettings, 'frame')).not.toBe(elementSetId({ ...P.brickSettings, frameBandPatterns: [] }, 'frame')); // rock: the derived rock set
    runBricks.mockClear();
    $('brickFrameBandPattern_0_soldier').click();
    expect(P.brickSettings.frameBandPatterns[0]).toBe('soldier');
    expect(P.brickSettings.frameBandPatterns.slice(1).every((p) => p !== 'fieldstone')).toBe(true);
    expect(elementSetId(P.brickSettings, 'frame')).toBe(1); // Red Brick, the frame's own brick set
    expect(bandIds()).toHaveLength(full);
    expect(runBricks).toHaveBeenCalledTimes(1);
  });

  it('a rock frame stays rock across a preset change (every band of the new preset fieldstone)', () => {
    setup('frame');
    $('brickFramePreset_plain').click(); $('brickFrameOption_bands_3').click(); // brick frame redo: Plain, 3 bands
    $('brickFrameBandPattern_0_fieldstone').click();
    $('brickFrameOption_bands_1').click();
    expect(P.brickSettings.frameBandPreset).toBe('plain_soldier_1');
    expect(P.brickSettings.frameBandPatterns).toEqual(FRAME_PRESETS.plain_soldier_1.map(() => 'fieldstone'));
  });

  it('per element: the Set row with the Frame tool turns ONLY the frame back to bricks; the rock wall stays rock', () => {
    setup('wall');
    $('brickPattern_fieldstone').click();
    selectBrickRegion('frame');
    $('brickFrameBandPattern_0_fieldstone').click();
    $('brickSet_1').click(); // with the Frame tool active
    expect(P.brickSettings.frameBandPatterns).toEqual([]);
    expect(P.brickSettings.pattern).toBe('fieldstone'); // the wall untouched
  });

  it('the sidebar quick Set applies to ALL elements (rock ones back to bricks)', () => {
    setup('wall');
    $('brickPattern_fieldstone').click();
    selectBrickRegion('frame');
    $('brickFrameBandPattern_0_fieldstone').click();
    $('brickQuick_set_1').click();
    // brick type everywhere (Fred 2026-12-28): the Fieldstone wall takes Red brick as its own type (the pattern stays)
    expect(P.brickSettings.pattern).toBe('fieldstone');
    expect(elementSetId(P.brickSettings, 'wall')).toBe(1);
    expect(P.brickSettings.frameBandPatterns).toEqual([]);
    expect(P.brickSettings.setIds).toEqual({ wall: 1, frame: 1, brush: 1, raisedBrush: 1 });
    expect($('brickQuick_set_1').classList.contains('active')).toBe(true);
  });

  it('(c) a wall can carry a raised preset while the frame has none: accents are the Wall\'s alone', () => {
    setup('wall');
    $('brickAccent_diamond').click();
    expect(P.brickSettings.accent.preset).toBe('diamond');
    expect(runBricks.mock.calls.every((c) => !c[3].kinds.includes('frame') || c[3].kinds.includes('wall'))).toBe(true);
  });
});

describe('item 67: the panel wires its page (document) listeners once per page', () => {
  it('a second initBrickPanel adds no document listener (a copy per init re-ran every handler: N2 3.7 s after ~80 inits)', () => {
    setup('wall'); // an init has run (here or in an earlier test)
    const add = vi.spyOn(document, 'addEventListener');
    initBrickPanel();
    expect(add).not.toHaveBeenCalled();
    add.mockRestore();
  });
});

/** Seat D 2026-10-08 (phone profile, CPU x4): Generate's control-requires sync (the corner facts: a full contour-band pass,
 *  ~55 ms cold) ran in the tap handler, before the staged lay's card could paint -- the first Generate froze 81-101 ms with
 *  no card. It now runs inside the lay's stage, before the card clears; a press in the gap flushes it first (advisor's
 *  condition: no tap may land on a control that should already be greyed). */
describe('Generate: the control-requires sync runs under the bricks card, never behind a stale tap', async () => {
  const { setPaintScheduler, currentLoadingStage, resetLoadingSignal } = await import('../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js');
  let frames;
  const butt = () => $('brickFramePreset_butt_frame'); // the corner rule's control: the preset whose corner is butt (2026-10-11)
  beforeEach(() => {
    // brick frame redo (2026-12-26): a pre-redo corner preset is listed only while a board uses it -- a board saved on butt_frame
    P.brickSettings.frameBandPreset = 'butt_frame';
    setup('frame', { keepPreset: true });
    root.insertAdjacentHTML('beforeend', '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div>');
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb) => { frames.push(cb); return frames.length; });
    setPaintScheduler(null); // the real two-frame paint (the suite's is immediate)
    resetLoadingSignal();
    frameCornerEffectFor.mockReturnValue({ butt: false, block: true, lapped: true }); // a butt corner changes nothing here
  });
  afterEach(() => { setPaintScheduler((cb) => cb()); resetLoadingSignal(); frameCornerEffectFor.mockReset(); });

  it('the corner rule greys its control only after the card is up, and while it is still up', () => {
    expect(butt()).not.toBeNull();
    expect(butt().disabled).toBe(false);
    $('brickGenerate').click();
    expect(currentLoadingStage()?.id).toBe('bricks');
    expect(butt().disabled).toBe(false); // not in the tap: the card paints first
    while (frames.length) frames.shift()();
    expect(butt().disabled).toBe(true); // greyed by the staged lay ...
    expect(currentLoadingStage()).not.toBeNull(); // ... while its card is still on screen (Generate's sequence keeps it up)
  });

  it('a press in the gap greys the control before its click: the stale tap does nothing', () => {
    const before = JSON.stringify(P.brickSettings);
    $('brickGenerate').click();
    expect(butt().disabled).toBe(false); // still the old state, the lay not run yet
    butt().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(butt().disabled).toBe(true); // the press flushed the deferred sync first
    butt().click(); // a disabled button gets no click
    expect(JSON.stringify(P.brickSettings)).toBe(before.replace(/"seed":[^,}]+/, `"seed":${JSON.stringify(P.brickSettings.seed)}`)); // only Generate's new seed
    while (frames.length) frames.shift()();
    expect(butt().disabled).toBe(true);
  });

  // gate-flakes 2026-12-24 (the blind matrix's 'Wall Generate, the first lay', phone CPU x4: 60-69 ms frozen before the card --
  // its profile: the layer stack's rebuild for 'layerStackStale' and the release's session save, in the tap): both wait for
  // the staged lay, then run once, while its card is up
  it('the tap leaves the session save and the layer stack\'s summary to the staged lay; both run once it runs', () => {
    localStorage.removeItem('splineGenLastSession');
    let stale = 0;
    const onStale = () => { stale++; };
    document.addEventListener('layerStackStale', onStale);
    try {
      $('brickGenerate').click();
      expect(currentLoadingStage()?.id).toBe('bricks');
      expect(localStorage.getItem('splineGenLastSession')).toBeNull(); // not saved in the tap
      expect(stale).toBe(0); // the stack not rebuilt in the tap
      while (frames.length) frames.shift()();
      expect(JSON.parse(localStorage.getItem('splineGenLastSession')).P.brickSettings.seed).toBe(P.brickSettings.seed); // Generate's new seed saved
      expect(stale).toBe(1);
      expect(currentLoadingStage()).not.toBeNull(); // while the card is still up
    } finally { document.removeEventListener('layerStackStale', onStale); }
  });
});


// 2026-10-11 (a preset bundles its corner): the corner grey moved onto the preset chips -- on a frame with NO bands (None)
// every style "cut nothing" over zero bands and greyed every corner chip (MEASURED, matrix frame-ui): the chips that lead
// INTO a quoin / butt / lapped frame were dead. They are judged on a plain frame then (CORNER_FACT_BANDS_WHEN_NONE).
describe('the entry into a frame stays live on a frame with no bands (the Corners pick kept for it)', async () => {
  const { setPaintScheduler, resetLoadingSignal } = await import('../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js');
  beforeEach(() => {
    setup('frame');
    setPaintScheduler((cb) => cb()); resetLoadingSignal();
    // the engine's answer, by the bands it is asked about: zero bands cut nothing, a real stack cuts every style
    frameCornerEffectFor.mockImplementation((ed, s, geom) => ((geom && geom.bands && geom.bands.length) ? { butt: true, block: true, lapped: true } : { butt: false, block: false, lapped: false }));
  });
  afterEach(() => { frameCornerEffectFor.mockReset(); });
  // the quoin system (Fred 2026-12-28): the corner stones are their own pick (frameQuoin), kept across frame picks -- from None
  // the Plain entry is live and lays its bands with the board's corner stones
  it('None: the Plain entry is live after the sync; picking it lays its frame with the kept Corners pick', () => {
    P.brickSettings.frameQuoin = 'plain';
    $('brickFramePreset_none').click();
    $('brickGenerate').click();
    expect($('brickFramePreset_plain').disabled).toBe(false);
    $('brickFramePreset_plain').click();
    expect(P.brickSettings.frameBandPreset).toMatch(/^plain_/);
    expect(P.brickSettings.frameQuoin).toBe('plain');
    P.brickSettings.frameQuoin = null;
  });
});

describe("Fred 2026-10-11: EDGE TAPER per element -- the active element's shoulder, 3D only", () => {
  let notify;
  beforeEach(() => {
    P.brickSettings.edgeByElement = { wall: null, frame: null, brush: null };
    setup('frame');
    notify = vi.fn();
    window.svgEditor._notifyChange = notify;
  });
  const ownEdge = (kind) => brickSetById(elementSetId(P.brickSettings, kind)).heightProfile.edgeRadiusIn;
  it("untouched: the row shows the element's set's own shoulder, its range from the declaration, nothing written", () => {
    expect(Number($('brickEdgeTaper').value)).toBe(ownEdge('frame'));
    expect([$('brickEdgeTaperSlider').min, $('brickEdgeTaperSlider').max, $('brickEdgeTaperSlider').step]).toEqual(
      [String(EDGE_TAPER.minIn), String(EDGE_TAPER.maxIn), String(EDGE_TAPER.stepIn)]);
    expect(P.brickSettings.edgeByElement).toEqual({ wall: null, frame: null, brush: null });
  });
  it('a drag writes the ACTIVE element only; the release re-masks once; never re-lays, never pending', () => {
    fire('brickEdgeTaperSlider', 0.06, 'input');
    expect(P.brickSettings.edgeByElement).toEqual({ wall: null, frame: 0.06, brush: null });
    expect(notify).not.toHaveBeenCalled();
    fire('brickEdgeTaperSlider', 0.06, 'change');
    expect(notify).toHaveBeenCalledTimes(1);
    expect(runBricks).not.toHaveBeenCalled();
    expect(pending()).toBe(false);
  });
  it("another element's tab shows ITS shoulder (the Wall untouched = its set's own)", () => {
    fire('brickEdgeTaperSlider', 0, 'change');
    selectBrickRegion('wall');
    expect(Number($('brickEdgeTaper').value)).toBe(ownEdge('wall'));
    selectBrickRegion('frame');
    expect(Number($('brickEdgeTaper').value)).toBe(0);
  });
});

describe('Fred 2026-10-14 ("suggest, don\'t hide"): a wood-frame family orders the presets, never rewrites or hides one', () => {
  beforeEach(() => { setup('frame'); });
  afterEach(() => { P.frame = null; });
  it('a template outside the preset\'s family keeps the board\'s preset (it was rewritten to the family default)', () => {
    P.brickSettings.frameBandPreset = 'quoin_corners';
    setFrameRecord({ templateId: 'template_7', params: {} }); // Family 3 (gables): quoin_corners is not one of its presets
    expect(P.brickSettings.frameBandPreset).toBe('quoin_corners');
  });
  // brick frame redo (2026-12-26): the picker's entries are None + 5 (+ the board's older preset); none is hidden by a family
  it('the preset popover lists EVERY entry: None, then the family\'s, marked "fits this frame", then the rest', () => {
    setFrameRecord({ templateId: 'template_10', params: {} }); // Family 2 (arched)
    const list = $('brickFramePresetList');
    renderFramePresetList(list);
    const ids = [...list.querySelectorAll('button[id^="brickFramePreset_"]')].map((b) => b.id.replace('brickFramePreset_', ''));
    expect([...ids].sort()).toEqual([...FRAME_PICKER.map((e) => e.id), P.brickSettings.frameBandPreset].sort()); // + the older chip
    const fits = ids.filter((id) => $(`brickFramePreset_${id}`).classList.contains('fits-frame'));
    expect(fits).toContain('arch'); // every entry has a fitting option on the arched family -- one group, no "Other presets"
    expect(ids[0]).toBe('none');
    expect(ids.slice(1, 1 + fits.length)).toEqual(fits); // the family's first, after the off switch
    expect($('brickFramePreset_arch').title).toMatch(/fits this frame/);
    expect($('brickFramePresetGroup_fits')).not.toBeNull();
    // the gables family: the Arch has no fitting option -- listed after the family's entries, under "Other presets"
    setFrameRecord({ templateId: 'template_7', params: {} }); // Family 3 (gables)
    renderFramePresetList(list);
    const ids7 = [...list.querySelectorAll('button[id^="brickFramePreset_"]')].map((b) => b.id.replace('brickFramePreset_', ''));
    const fits7 = ids7.filter((id) => $(`brickFramePreset_${id}`).classList.contains('fits-frame'));
    expect([...ids7].sort()).toEqual([...ids].sort());
    expect(fits7).not.toContain('arch');
    expect(fits7.length).toBeGreaterThan(0);
    expect(ids7.slice(1, 1 + fits7.length)).toEqual(fits7);
    expect($('brickFramePresetGroup_other')).not.toBeNull();
  });  it('inside the picker (main/icon-select.js): the headings span the grid, the chip names the preset alone', () => {
    setFrameRecord({ templateId: 'template_7', params: {} }); // Family 3 (gables): both headings (the Arch fits no gable)
    P.brickSettings.frameBandPreset = 'arch_keystone';
    const list = $('brickFramePresetList');
    renderFramePresetList(list);
    expect(list.closest('.icon-grid-picker')).not.toBeNull();
    for (const id of ['brickFramePresetGroup_fits', 'brickFramePresetGroup_other']) expect($(id).style.gridColumn, id).toBe('1 / -1');
    const name = $('brickFramePresetTriggerName').textContent;
    expect(name).toBe($('brickFramePreset_arch').dataset.name);
    expect(name).not.toMatch(/fits this frame/); // the tooltip says it; the chip names the preset
  });
});
