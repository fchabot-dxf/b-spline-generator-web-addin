/**
 * F35 item 31 step 2 (+ 31b/31c/31d, + item 32): the PATTERN BUILDER wired. The Accent row lives in the Wall pattern
 * section; "Custom..." opens the builder (base pattern, unit, a courses x bricks tile, start from a preset, save); the
 * wall accent IS the builder tile while open; a saved pattern (bond + tile + unit + level) is a pattern of its own in
 * the Wall grid; the accent level is signed (sunk bricks).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
const engineOpts = vi.hoisted(() => ({ extra: [], without: ['accentCuts', 'customBond'] })); // T86 items 26 + 27 list accentCuts + customBond: test both states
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

import {
  initBrickPanel, openPatternBuilder, closePatternBuilder, builderToggleCell, builderResize, builderSetBase, builderStartFrom,
  builderSave, applyUserPattern, setWallPattern, setAccentPreset, setAccentLift, patternBuilderState, builderSetUnit, builderSplit, builderShift,
  builderJoin as builderJoinAt,
  BRICK_SEED_RANGE, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { runBricks, accentLiftOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { ACCENT_LEVEL_RANGE, tileOf, ACCENT_PRESETS, accentedBrickIndices } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
import { readFileSync } from 'node:fs';
import { currentLoadingStage, setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { VectorEditor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor.js';
import { commitEdit } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js';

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
  <div id="brickPatternList"></div><div id="brickAccentList"></div><button id="brickAccentCustomOpen"></button><div id="loading-stage" hidden><span class="loading-stage-text"></span></div><div id="brickPatternBuilder" style="display:none;"></div><div id="brickRusticRow_wall" style="display:none;"><input type="range" id="brickRusticSlider_wall"><input id="brickRustic_wall"></div><div id="brickRusticRow_brush" style="display:none;"><input type="range" id="brickRusticSlider_brush"><input id="brickRustic_brush"></div>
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
  <button id="brickAccentClick">Click bricks</button>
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


const acc = () => P.brickSettings.accent;
const cellsOf = (t) => t.cells.map((r) => r.map((x) => (x ? 1 : 0)).join('')).join('/');
const resetAccent = () => { P.brickSettings.accent = { preset: 'none', clicks: [] }; delete P.brickSettings.accentLiftIn; };

describe('item 31d: the Accent row lives in the Wall pattern section', () => {
  it('in the palette: Wall pattern grid, THEN the Accent row (+ Custom... + Click bricks), the builder sub-panel closed', () => {
    const html = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf-8');
    const at = (s) => html.indexOf(s);
    expect(at('id="brickPatternList"')).toBeLessThan(at('id="brickAccentList"'));
    expect(at('id="brickAccentList"')).toBeLessThan(at('id="brickAccentCustomOpen"'));
    expect(at('id="brickAccentCustomOpen"')).toBeLessThan(at('id="brickPatternBuilder"'));
    expect(html).not.toMatch(/>Raised accents</);
    expect(html).toMatch(/id="brickPatternBuilder" style="display:none;/);
  });
});

describe('item 31 step 2: the builder', () => {
  beforeEach(() => { try { localStorage.clear(); } catch { /* */ } P.brickSettings.userPatterns = []; resetAccent(); setup('wall'); });

  it('opens on the wall bond with the default 4 x 6 tile; the 1/2 + 1/4 units hidden until the engine lists accentCuts', () => {
    openPatternBuilder();
    expect(shown('brickPatternBuilder')).toBe(true);
    const s = patternBuilderState();
    expect([s.tile.rows, s.tile.cols, s.tile.base, s.tile.unit]).toEqual([4, 6, 'stretcher', 1]);
    expect(document.querySelectorAll('[id^=brickBuilderCell_]')).toHaveLength(24);
    expect(shown('brickBuilderUnit_whole')).toBe(true);
    expect(shown('brickBuilderUnit_half')).toBe(false);
    expect(shown('brickBuilderUnit_quarter')).toBe(false);
    closePatternBuilder(); root.remove(); engineOpts.extra = ['accentCuts']; resetAccent(); setup('wall'); openPatternBuilder();
    expect(shown('brickBuilderUnit_half')).toBe(true);
  });

  it('a tapped cell raises it: the WALL accent is the builder tile (live preview)', () => {
    openPatternBuilder();
    builderToggleCell(0, 2); builderToggleCell(1, 1);
    expect(acc().preset).toBe('tile');
    expect(cellsOf(acc().tile)).toBe('001000/010000/000000/000000');
    builderToggleCell(0, 2);
    expect(cellsOf(acc().tile)).toBe('000000/010000/000000/000000');
  });

  it('resize keeps the cells (2..8 each); a base change re-lays the wall on that bond (31c)', () => {
    openPatternBuilder();
    builderToggleCell(1, 1);
    builderResize(2, 12);
    expect([acc().tile.rows, acc().tile.cols]).toEqual([2, 8]);
    expect(acc().tile.cells[1][1]).toBe(true);
    runBricks.mockClear();
    builderSetBase('header');
    expect(P.brickSettings.pattern).toBe('header');
    expect(acc().tile.base).toBe('header');
    expect(runBricks).toHaveBeenCalled();
  });

  it('Start from a preset copies ITS tile (tileOf); the preset itself stays', () => {
    openPatternBuilder();
    builderStartFrom('checker');
    expect(cellsOf(acc().tile)).toBe(cellsOf(tileOf(ACCENT_PRESETS.find((p) => p.id === 'checker'))));
    expect(ACCENT_PRESETS.some((p) => p.id === 'checker')).toBe(true);
  });

  it('Save: a pattern of its own -- with the project AND in this browser, in the Wall grid; picking it sets bond + accent', () => {
    openPatternBuilder();
    builderToggleCell(0, 0);
    builderSetBase('header');
    const u = builderSave('My Diamond');
    expect(u).toMatchObject({ id: 'user:my-diamond', label: 'My Diamond', bond: { builtin: 'header' }, unit: 1, level: accentLiftOf(P.brickSettings).liftIn }); // (its level: a record of the board's one Accent lift)
    expect(P.brickSettings.userPatterns.map((x) => x.id)).toEqual(['user:my-diamond']);
    expect(JSON.parse(localStorage.getItem('bspline.brick.userPatterns')).map((x) => x.id)).toEqual(['user:my-diamond']);
    expect($('brickUserPattern_my-diamond')).toBeTruthy();
    expect(shown('brickPatternBuilder')).toBe(false);
    setWallPattern('stack'); // another bond: the tile marks go (they belong to its own bond)
    expect(acc().preset).toBe('none');
    applyUserPattern('user:my-diamond');
    expect(P.brickSettings.pattern).toBe('header');
    expect(acc()).toMatchObject({ preset: 'tile', tile: { userId: 'user:my-diamond', base: 'header' } });
  });

  it('the board copy wins over the browser one (same id)', () => {
    localStorage.setItem('bspline.brick.userPatterns', JSON.stringify([{ id: 'user:x', label: 'Browser', bond: { builtin: 'stack' }, accent: { tile: { rows: 2, cols: 2, cells: [[true, false], [false, false]] } }, unit: 1, level: 0.06 }]));
    P.brickSettings.userPatterns = [{ id: 'user:x', label: 'Board', bond: { builtin: 'stretcher' }, accent: { tile: { rows: 2, cols: 2, cells: [[false, true], [false, false]] } }, unit: 1, level: 0.06 }];
    root.remove(); setup('wall');
    expect($('brickUserPattern_x').title).toBe('Board');
  });
});

describe('item 31: pattern and accent never conflict (Fred)', () => {
  beforeEach(() => { resetAccent(); setup('wall'); });
  it('a periodic preset is RE-APPLIED on a new bond (it stays); a custom tile never moves to another bond', () => {
    setAccentPreset('checker');
    setWallPattern('stack');
    expect(acc().preset).toBe('checker');
    openPatternBuilder(); builderToggleCell(0, 0);
    setWallPattern('soldier');
    expect(acc().preset).toBe('none');
    expect(acc().tile).toBeUndefined();
    expect(shown('brickPatternBuilder')).toBe(false);
  });
});

describe('item 32: the signed accent lift (settings-overlap: the board\'s ONE Accent lift)', () => {
  beforeEach(() => { P.brickSettings.accent = { preset: 'checker', clicks: [] }; delete P.brickSettings.accentLiftIn; setup('wall'); });
  afterEach(() => { delete P.brickSettings.accentLiftIn; });
  it('a negative Accent lift redraws the preset icons SUNK (the stepper\'s range is the declared one; typing is never clamped)', () => {
    expect([ACCENT_LEVEL_RANGE.min, ACCENT_LEVEL_RANGE.max]).toEqual([-0.125, 0.125]);
    setAccentLift(-0.5);
    expect(P.brickSettings.accentLiftIn).toBe(-0.5);
    expect(acc()).not.toHaveProperty('levelIn');
    expect($('brickAccent_checker').innerHTML).toMatch(/#5a2416/);
    setAccentLift(0.0625);
    expect($('brickAccent_checker').innerHTML).not.toMatch(/#5a2416/);
  });
  it('the tile accent marks the same bricks raised or sunk (the level carries the sign, the marks do not)', () => {
    const wall = [];
    for (let c = 0; c < 6; c++) for (let i = 0; i < 8; i++) { const x = i + (c % 2) * 0.5, y = (5 - c) * 0.4; wall.push({ polygon: [{ x, y }, { x: x + 0.95, y }, { x: x + 0.95, y: y + 0.36 }, { x, y: y + 0.36 }] }); }
    const tile = { rows: 2, cols: 2, cells: [[true, false], [false, true]] };
    const up = accentedBrickIndices(wall, { preset: 'tile', tile, levelIn: 0.06 });
    const down = accentedBrickIndices(wall, { preset: 'tile', tile, levelIn: -0.06 });
    expect([...down]).toEqual([...up]);
    expect(up.size).toBeGreaterThan(0);
  });
});

describe('item 31b: the tile at 1/2 and 1/4 brick', () => {
  beforeEach(() => { resetAccent(); engineOpts.extra = ['accentCuts']; setup('wall'); });
  const cellWidth = (id) => parseFloat($(id).style.width);

  it('a unit change re-lays the wall at once (the engine cuts the bricks), and so does a cell tap at 1/2; at 1 a tap only re-masks', () => {
    openPatternBuilder();
    runBricks.mockClear();
    builderToggleCell(0, 0);
    expect(runBricks).not.toHaveBeenCalled(); // unit 1: the marks only (3D), the bricks are unchanged
    builderSetUnit(0.5);
    expect(acc().tile.unit).toBe(0.5);
    expect(runBricks).toHaveBeenCalledTimes(1);
    runBricks.mockClear();
    builderToggleCell(0, 1);
    expect(runBricks).toHaveBeenCalledTimes(1); // the cut moves
    const cut = JSON.stringify(acc().tile);
    setAccentLift(-0.0625);
    expect(JSON.stringify(acc().tile)).toBe(cut); // a lift never cuts (it re-lays the frame's accents: one value for all)
    delete P.brickSettings.accentLiftIn;
  });

  it('leaving a cut tile for a preset re-lays (whole bricks again)', () => {
    openPatternBuilder();
    builderSetUnit(0.25);
    builderToggleCell(0, 0);
    runBricks.mockClear();
    setAccentPreset('checker');
    expect(runBricks).toHaveBeenCalledTimes(1);
  });

  it('the builder draws a cell as that fraction of a brick, on the unstaggered grid, counted as Cells', () => {
    openPatternBuilder();
    const whole = cellWidth('brickBuilderCell_0_0');
    expect($('brickBuilderCell_1_0').style.left).not.toBe($('brickBuilderCell_0_0').style.left); // unit 1: the bond's stagger
    builderSetUnit(0.5);
    expect(cellWidth('brickBuilderCell_0_0')).toBeLessThan(whole);
    expect($('brickBuilderCell_1_0').style.left).toBe($('brickBuilderCell_0_0').style.left);
    expect($('brickPatternBuilder').textContent).toMatch(/Cells/);
    expect($('brickBuilderCell_0_0').title).toBe('course 1, cell 1');
  });

  it('a saved pattern keeps its unit and lays cut when picked', () => {
    openPatternBuilder();
    builderSetUnit(0.5);
    builderToggleCell(0, 1);
    builderSave('Half');
    resetAccent();
    runBricks.mockClear();
    applyUserPattern('user:half');
    expect(acc().tile.unit).toBe(0.5);
    expect(runBricks).toHaveBeenCalledTimes(1);
  });
});

describe('item 31e: the builder edits the bond (base Custom)', () => {
  beforeEach(() => { try { localStorage.clear(); } catch { /* */ } P.brickSettings.userPatterns = []; resetAccent(); engineOpts.extra = ['accentCuts', 'customBond']; setup('wall'); });
  const pieces = (r) => acc().tile.bond.courses[r].pieces;
  const fire = (target, type) => target.dispatchEvent(new Event(type, { bubbles: true }));
  const drag = (r, from, to) => { fire($(`brickBuilderCell_${r}_${from}`), 'pointerdown'); fire($(`brickBuilderCell_${r}_${to}`), 'pointerenter'); fire(window, 'pointerup'); };

  it('Custom is hidden until the engine lists customBond', () => {
    root.remove(); engineOpts.extra = ['accentCuts']; setup('wall'); openPatternBuilder();
    expect($('brickBuilderBase_custom')).toBeNull();
    closePatternBuilder(); root.remove(); engineOpts.extra = ['accentCuts', 'customBond']; setup('wall'); openPatternBuilder();
    expect($('brickBuilderBase_custom')).toBeTruthy();
  });

  it('Custom starts from a blank grid on the stretcher course grid, and re-lays', () => {
    openPatternBuilder();
    runBricks.mockClear();
    $('brickBuilderBase_custom').click();
    expect(acc().tile.base).toBe('custom');
    expect(acc().tile.bond.courses).toHaveLength(4);
    expect(pieces(0)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(P.brickSettings.pattern).toBe('stretcher');
    expect(runBricks).toHaveBeenCalledTimes(1);
  });

  it('a drag across cells JOINS them into one brick (one re-lay = one undo step); a press-release on a brick raises all of it', () => {
    openPatternBuilder(); $('brickBuilderBase_custom').click();
    runBricks.mockClear();
    drag(0, 1, 3);
    expect(pieces(0)).toEqual([3, 1, 1, 1]);
    expect(runBricks).toHaveBeenCalledTimes(1);
    expect($('brickBuilderJoint_0_2')).toBeTruthy(); // the joints inside the joined brick are split handles
    expect($('brickBuilderJoint_0_4')).toBeNull(); // between two bricks: a real joint, no handle
    runBricks.mockClear();
    drag(0, 2, 2); // a tap
    expect(acc().tile.cells[0].map(Number).join('')).toBe('011100');
    expect(runBricks).toHaveBeenCalledTimes(1); // the engine marks custom pieces: a re-lay
  });

  it('a tap on a joint splits the brick; the course offset buttons shift a course (marks travel with it)', () => {
    openPatternBuilder(); $('brickBuilderBase_custom').click();
    drag(1, 0, 3); drag(1, 0, 0);
    expect(pieces(1)).toEqual([4, 1, 1]);
    $('brickBuilderJoint_1_2').click();
    expect(pieces(1)).toEqual([2, 2, 1, 1]);
    runBricks.mockClear();
    $('brickBuilderOffset_1_right').click();
    expect(acc().tile.bond.courses[1].offset).toBe(5); // the engine's sense: 5 cells left = 1 right, mod 6
    expect(acc().tile.cells[1].map(Number).join('')).toBe('011110');
    expect(runBricks).toHaveBeenCalledTimes(1);
    builderShift(1, -1);
    expect(acc().tile.bond.courses[1].offset).toBe(0);
    builderSplit(1, 0); // a brick's own start: nothing
    expect(pieces(1)).toEqual([2, 2, 1, 1]);
  });

  it('Save -> { bond: custom, accent, unit, level }; another bond drops it; picking the saved one brings bond + marks back', () => {
    openPatternBuilder(); $('brickBuilderBase_custom').click();
    builderSetUnit(0.5);
    drag(0, 0, 1); drag(0, 0, 0);
    const u = builderSave('Half bond');
    expect(u).toMatchObject({ bond: { custom: { courses: expect.any(Array) } }, unit: 0.5, level: accentLiftOf(P.brickSettings).liftIn });
    expect(u.bond.custom.courses[0].pieces).toEqual([2, 1, 1, 1, 1]);
    setWallPattern('stretcher'); // the plain bond: the custom tile goes (it belongs to its own bond)
    expect(acc().preset).toBe('none');
    runBricks.mockClear();
    applyUserPattern('user:half-bond');
    expect(P.brickSettings.pattern).toBe('stretcher');
    expect(acc().tile).toMatchObject({ base: 'custom', unit: 0.5, userId: 'user:half-bond' });
    expect(acc().tile.bond.courses[0].pieces).toEqual([2, 1, 1, 1, 1]);
    expect(runBricks).toHaveBeenCalledTimes(1);
  });
});

describe('item 38: editor Undo / Redo restore the brick SETTINGS that laid the canvas', () => {
  // the REAL VectorEditor push / undo / redo / restore (h20 convention: .call on a mock editor); a lay = the runBricks
  // mock writing the canvas the settings produce, then the real commitEdit (one entry), as the real runBricks does
  function undoEditor() {
    let content = '';
    const el = document.createElement('i');
    el.setAttribute('data-layer', 'b');
    const child = { svg: () => content, node: el, attr: (k) => el.getAttribute(k), addClass: (c) => el.classList.add(c), removeClass: (c) => el.classList.remove(c),
      hasClass: (c) => el.classList.contains(c), toggleClass: (c, on) => el.classList.toggle(c, on), remove() {} };
    const sketch = { node: document.createElement('div'), clear() { content = ''; }, svg(str) { if (str === undefined) return content; content = str; return sketch; },
      children() { const arr = content ? [child] : []; arr.toArray = () => arr; return arr; } };
    const ed = { _sketchLayer: sketch, _layers: [{ id: 'b', name: 'Bricks', visible: true, holdsBricks: true }], _activeLayer: 'b', _undoStack: [], _redoStack: [], _maxUndo: 40,
      _selectedElement: null, _selectedElements: [], _onChange: null, _onCommit: null, _deselect() {}, setMode() {},
      pushState: VectorEditor.prototype.pushState, _snapshotState: VectorEditor.prototype._snapshotState, undo: VectorEditor.prototype.undo,
      redo: VectorEditor.prototype.redo, _restoreState: VectorEditor.prototype._restoreState, _notifyChange: VectorEditor.prototype._notifyChange };
    ed.canvas = () => content;
    return ed;
  }
  let ed;
  const layFrom = (s) => `wall:${s.pattern}:${JSON.stringify(s.accent && s.accent.tile && s.accent.tile.bond ? s.accent.tile.bond.courses.map((c) => c.pieces) : null)}`;
  beforeEach(() => {
    try { localStorage.clear(); } catch { /* */ }
    P.brickSettings.userPatterns = []; resetAccent(); engineOpts.extra = ['accentCuts', 'customBond'];
    setup('wall');
    ed = undoEditor();
    window.svgEditor = ed;
    runBricks.mockImplementation(() => { ed._sketchLayer.svg(layFrom(P.brickSettings)); commitEdit(ed); return { wallCount: 3, frameCount: 0 }; });
    runBricks(); // the session's first lay: the baseline entry
  });
  afterEach(() => { runBricks.mockImplementation(() => ({ wallCount: 3, frameCount: 0 })); });

  it('stretcher -> stack -> Undo: the pattern reads stretcher, its chip is active, the canvas is back; Redo: stack again', () => {
    const base = ed.canvas();
    setWallPattern('stack');
    expect(ed.canvas()).toBe('wall:stack:null');
    expect(ed._undoStack).toHaveLength(2);
    ed.undo();
    expect(ed.canvas()).toBe(base);
    expect(P.brickSettings.pattern).toBe('stretcher');
    expect($('brickPattern_stretcher').classList.contains('active')).toBe(true);
    expect($('brickPattern_stack').classList.contains('active')).toBe(false);
    ed.redo();
    expect(P.brickSettings.pattern).toBe('stack');
    expect($('brickPattern_stack').classList.contains('active')).toBe(true);
  });

  it('a custom join -> Undo: the tile (its bond) is back, in the open builder too', () => {
    openPatternBuilder(); $('brickBuilderBase_custom').click();
    const before = JSON.stringify(acc().tile.bond);
    builderJoinAt(0, 0, 2);
    expect(acc().tile.bond.courses[0].pieces).toEqual([3, 1, 1, 1]);
    ed.undo();
    expect(JSON.stringify(acc().tile.bond)).toBe(before);
    expect(patternBuilderState().tile.bond.courses[0].pieces).toEqual([1, 1, 1, 1, 1, 1]); // the builder shows it
    expect($('brickBuilderJoint_0_1')).toBeNull(); // no joined brick drawn any more
  });

  it('the Accent lift is an undo step of its own; Undo puts it back (absent again), the accent kept', () => {
    setAccentPreset('checker');
    const depth = ed._undoStack.length;
    setAccentLift(-0.0625);
    expect(P.brickSettings.accentLiftIn).toBe(-0.0625);
    expect(ed._undoStack).toHaveLength(depth + 1);
    ed.undo();
    expect('accentLiftIn' in P.brickSettings).toBe(false);
    expect(acc().preset).toBe('checker');
  });

  it('Undo never takes back a SAVED pattern (BRICK_UNDO_KEEPS: the library is kept)', () => {
    openPatternBuilder(); builderToggleCell(0, 0);
    builderSave('Kept');
    setWallPattern('stack');
    ed.undo(); ed.undo(); ed.undo();
    expect(P.brickSettings.userPatterns.map((u) => u.id)).toEqual(['user:kept']);
  });
});

describe('item 39: Generate = re-lay now with a NEW seed, every element (a restored board refreshes too)', () => {
  beforeEach(() => { resetAccent(); setup('wall'); P.brickSettings.seed = 1; });
  it('a press rolls a new brick seed and re-lays once with it; two presses lay two different layouts', () => {
    runBricks.mockClear();
    $('brickGenerate').click();
    expect(runBricks).toHaveBeenCalledTimes(1);
    const s1 = runBricks.mock.calls[0][1].seed;
    expect(s1).not.toBe(1);
    expect(P.brickSettings.seed).toBe(s1);
    expect($('brickSeed').value).toBe(String(s1));
    $('brickGenerate').click();
    expect(runBricks).toHaveBeenCalledTimes(2);
    expect(runBricks.mock.calls[1][1].seed).not.toBe(s1);
  });
  it('the lay uses the PANEL’s current settings (a restored board whose pieces disagree takes the panel’s set)', () => {
    P.brickSettings.setIds = { ...(P.brickSettings.setIds || {}), wall: 1 };
    runBricks.mockClear();
    $('brickGenerate').click();
    expect(runBricks.mock.calls[0][1].setIds.wall).toBe(1);
  });
  it('one seed rule: Random seed and Generate both draw from BRICK_SEED_RANGE', () => {
    for (let i = 0; i < 20; i++) {
      $('brickGenerate').click(); expect(P.brickSettings.seed).toBeGreaterThanOrEqual(0); expect(P.brickSettings.seed).toBeLessThan(BRICK_SEED_RANGE);
      $('brickBtnRandomSeed').click(); expect(P.brickSettings.seed).toBeLessThan(BRICK_SEED_RANGE);
    }
  });
});

describe('item 41: opening the pattern builder paints its pill first', () => {
  beforeEach(() => { resetAccent(); setup('wall'); });
  afterEach(() => setPaintScheduler((cb) => cb()));
  it('the button shows "Refreshing - opening the pattern builder", the builder opens after the paint', () => {
    const frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb) => { frames.push(cb); return frames.length; });
    setPaintScheduler(null);
    $('brickAccentCustomOpen').click();
    expect(currentLoadingStage()).toEqual({ id: 'openBuilder', text: 'Refreshing - opening the pattern builder', surface: 'pill' });
    expect(patternBuilderState()).toBe(null); // not yet
    frames.shift()(); frames.shift()();
    expect(patternBuilderState()).not.toBe(null);
    vi.unstubAllGlobals();
  });
});
