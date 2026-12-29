/**
 * F35 item 22 slice 1 step 4: SELECT for Wall and Frame. Click a brick -> its element (record) is selected, its
 * bricks outlined in the highlight overlay (never in the drawing), its tool's section shows and edits only it;
 * nothing selected = the section shows the next element's settings; Esc deselects (then, as before, the tool).
 * The Wall's Area sub-tool is declared but hidden until the engine lists 'wallRegion' (seat B, T86 item 18).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
const engineOpts = vi.hoisted(() => ({ extra: [], without: ['wallRegion'] })); // T86 item 18 lists wallRegion: test both states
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
  initBrickPanel, deselectTool, selectedBrickElement, BRICK_SUB_TOOLS, selectBrickRegion, activeBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import {
  runBricks, brickElementAt, showElementSelection, BRICK_RECORD_KINDS, ELEMENT_SELECT_OUTLINE,
} from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { FRAME_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';

const FIXTURE = `
  <div class="sticky-actions"><button id="brickGenerate">Generate</button></div>
  <button id="editorTabBrick">Brick</button>
  <div id="editorToolbarBrick"></div>
  <div id="brickToolHint"></div>
  <div id="brickBrushSection" style="display:none;">
    <div id="brickBrushProfileToggle"><button id="brickBtnProfileStripped" class="active"></button><button id="brickBtnProfileContinuous"></button></div>
    <div id="brickBrushOrientationToggle"><button id="brickBtnOrientationStretcher" class="active"></button><button id="brickBtnOrientationSoldier"></button></div>
  </div>
  <div id="brickFrameSection"><div id="brickHeightPickRow_frame" style="display:none;"></div><div id="brickElementLabel_frame"></div></div><div id="brickFramePresetList"></div>
  <div id="brickBrushPresetList"></div>
  <div id="brickWallSection"><div id="brickHeightPickRow_wall" style="display:none;"></div><div id="brickElementLabel_wall"></div></div><div id="brickPatternList"></div>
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
const IDS = { wall: 'beWALL', frame: 'beFRAME' };
// wall bricks at x 1..2, frame bricks at x 5..6 (board inches)
const SQ = { wall: '1,0 2,0 2,0.3 1,0.3', frame: '5,0 6,0 6,0.3 5,0.3' };
function highlightLayer() {
  const added = [];
  return { added, polygon: (pts) => { const el = { pts, removed: false, fill: () => el, stroke: () => el, attr: () => el, remove: () => { el.removed = true; } }; added.push(el); return el; } };
}
function setup() {
  root = document.createElement('div');
  root.innerHTML = FIXTURE;
  document.body.appendChild(root);
  const modes = [];
  window.svgEditor = { setMode: (m) => modes.push(m), modes, _layers: [{ id: 'b', name: 'Bricks', holdsBricks: true }],
    _sketchLayer: { node: document.createElement('div') }, _highlightLayer: highlightLayer(), _undoStack: [] };
  // the real contract: a record per laid element; its bricks carry its id as owner
  runBricks.mockImplementation((ed, _s, _fg, opts) => {
    const node = ed._sketchLayer.node;
    for (const kind of opts?.kinds || []) {
      if (!node.querySelector(`[data-brick-record="${BRICK_RECORD_KINDS[kind]}"]`)) {
        const rec = document.createElement('g'); rec.setAttribute('data-brick-record', BRICK_RECORD_KINDS[kind]); rec.setAttribute('data-brick-element', IDS[kind]); node.appendChild(rec);
      }
      node.querySelectorAll(`[data-brick="${kind}"]`).forEach((n) => n.remove());
      const el = document.createElement('polygon');
      el.setAttribute('data-brick-gen', '1'); el.setAttribute('data-brick', kind); el.setAttribute('data-brick-owner', IDS[kind]); el.setAttribute('points', SQ[kind]);
      node.appendChild(el);
    }
    return { wallCount: 1, frameCount: 1 };
  });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  P.brickSettings.pattern = 'stretcher';
  P.brickSettings.frameBandPreset = 'single_soldier';
  P.brickSettings.frameBandPatterns = [];
  initBrickPanel();
  selectBrickRegion('wall'); $('brickGenerate').click();
  selectBrickRegion('frame'); $('brickGenerate').click();
  selectBrickRegion('wall');
}
afterEach(() => { root?.remove(); window.svgEditor = null; vi.unstubAllGlobals(); engineOpts.extra = []; });

describe('item 22 step 4: the hit + the outline (editor side)', () => {
  it('brickElementAt: the element whose brick is under the point; none elsewhere', () => {
    setup();
    expect(brickElementAt(window.svgEditor, { x: 1.5, y: 0.1 })).toEqual({ id: IDS.wall, kind: 'wall' });
    expect(brickElementAt(window.svgEditor, { x: 5.5, y: 0.1 })).toEqual({ id: IDS.frame, kind: 'frame' });
    expect(brickElementAt(window.svgEditor, { x: 3.5, y: 0.1 })).toBeNull();
  });
  it('the outline lives in the HIGHLIGHT layer (one per owned brick), never in the drawing; null clears it', () => {
    setup();
    const ed = window.svgEditor;
    const drawing = ed._sketchLayer.node.innerHTML;
    expect(showElementSelection(ed, IDS.wall)).toBe(1);
    expect(ed._highlightLayer.added.map((e) => e.pts)).toEqual([SQ.wall]);
    expect(ed._sketchLayer.node.innerHTML).toBe(drawing);
    expect(showElementSelection(ed, null)).toBe(0);
    expect(ed._highlightLayer.added.every((e) => e.removed)).toBe(true);
    expect(ELEMENT_SELECT_OUTLINE.color).toMatch(/^#/);
  });
});

describe('item 22 step 4: Select in the panel', () => {
  it('Wall opens on Select (the editor mode is armed); Area is declared but hidden until the engine lists wallRegion', () => {
    setup();
    expect(window.svgEditor.modes.at(-1)).toBe('brickElementSelect');
    expect($('brickTool_select').classList.contains('active')).toBe(true); // Fred 2026-12-28: a top-bar tool
    expect($('brickTool_area').style.display).toBe('none');
    selectBrickRegion('frame');
    expect($('brickTool_select').classList.contains('active')).toBe(true); // the Frame opens on Select too
    expect($('brickTool_area').style.display).toBe('none'); // Area is the Wall's only
    selectBrickRegion('wall');
    expect(Object.keys(BRICK_SUB_TOOLS)).toEqual(['draw', 'select', 'heights', 'blocks', 'pick', 'remove', 'area']); // F35 item 36: + the brushes' Draw; brick regions (Fred 2026-12-25): + Pick bricks (a Wall tool); Fred 2026-12-27: Stripe gone; Fred 2026-12-28: + Remove
    root.remove(); engineOpts.extra = ['wallRegion'];
    setup();
    expect($('brickTool_area').style.display).toBe('');
  });

  it('clicking a FRAME brick with the Wall tool: the frame element is selected, the Frame section shows, outlined', () => {
    setup();
    expect($('brickElementLabel_wall').textContent).toMatch(/next wall/);
    window.svgEditor._brickElementSelect({ x: 5.5, y: 0.1 });
    expect(selectedBrickElement()).toEqual({ id: IDS.frame, kind: 'frame' });
    expect(activeBrickRegion().id).toBe('frame'); // brick regions (Fred 2026-12-25): the tap selects the Frame REGION (no tool button)
    expect($('brickElementLabel_frame').textContent).toBe(`Editing: this ${FRAME_LABELS.brick}`);
    expect(window.svgEditor._highlightLayer.added.filter((e) => !e.removed).map((e) => e.pts)).toEqual([SQ.frame]);
  });

  it('Esc drops the selection first (the tool stays), then the tool; an empty click deselects too', () => {
    setup();
    window.svgEditor._brickElementSelect({ x: 1.5, y: 0.1 });
    expect(selectedBrickElement().kind).toBe('wall');
    deselectTool();
    expect(selectedBrickElement()).toBeNull();
    expect(activeBrickRegion().id).toBe('wall'); // (Wall is a region now: no tool button to read)
    deselectTool();
    expect(activeBrickRegion()).toBeNull();
    selectBrickRegion('wall');
    window.svgEditor._brickElementSelect({ x: 1.5, y: 0.1 });
    window.svgEditor._brickElementSelect({ x: 3.5, y: 0.1 });
    expect(selectedBrickElement()).toBeNull();
  });

  it('a re-lay keeps the selected element outlined (its new bricks)', () => {
    setup();
    window.svgEditor._brickElementSelect({ x: 1.5, y: 0.1 });
    $('brickGenerate').click();
    expect(window.svgEditor._highlightLayer.added.filter((e) => !e.removed).map((e) => e.pts)).toEqual([SQ.wall]);
  });
});

describe('Fred 2026-10-11: Wall / Frame > Heights -- pick bricks, Raise / Lower them (records in P.brickSettings.heights)', () => {
  const tap = (pt) => window.svgEditor._brickHeightTap(pt);
  it('the sub-tool arms the pick mode; a tap picks the brick under it, outlines it, and a second tap unpicks it', () => {
    setup();
    $('brickTool_heights').click();
    expect(window.svgEditor.modes.at(-1)).toBe('brickHeightPick');
    expect($('brickHeightPickRow_wall').style.display).not.toBe('none');
    expect($('brickHeightRaise').disabled).toBe(true); // nothing picked yet
    const before = window.svgEditor._highlightLayer.added.length;
    tap({ x: 1.5, y: 0.1 });
    expect($('brickHeightPicked').textContent).toMatch(/^1 brick picked/);
    expect(window.svgEditor._highlightLayer.added.length).toBeGreaterThan(before); // its outline
    expect($('brickHeightRaise').disabled).toBe(false);
    tap({ x: 1.5, y: 0.1 });
    expect($('brickHeightPicked').textContent).toBe('No bricks picked');
  });
  it('Raise writes ONE record that re-matches the brick by point; Lower steps it back; Reset clears it; clear all empties the list', () => {
    setup();
    P.brickSettings.heights = [];
    $('brickTool_heights').click();
    tap({ x: 1.5, y: 0.1 });
    $('brickHeightRaise').click();
    expect(P.brickSettings.heights).toHaveLength(1);
    expect(P.brickSettings.heights[0]).toMatchObject({ level: 0.0625, pick: 'points', points: [{ x: 1.5, y: 0.1 }] });
    expect($('brickHeightPicked').textContent).toMatch(/\+0\.0625 in/);
    $('brickHeightRaise').click();
    expect(P.brickSettings.heights.at(-1).level).toBe(0.125);
    $('brickHeightLower').click();
    expect(P.brickSettings.heights.at(-1).level).toBe(0.0625);
    expect($('brickHeightTotal').textContent).toMatch(/^1 raised brick/);
    $('brickHeightReset').click();
    expect($('brickHeightTotal').textContent).toMatch(/^0 raised bricks/);
    $('brickHeightClearAll').click();
    expect(P.brickSettings.heights).toEqual([]);
  });
  it('a box drag hands a region pick: the whole bricks whose centroid is in it (on the Frame too)', () => {
    setup();
    P.brickSettings.heights = [];
    selectBrickRegion('frame');
    $('brickTool_heights').click();
    expect(window.svgEditor.modes.at(-1)).toBe('brickHeightPick');
    window.svgEditor._brickHeightBox([{ x: 4.5, y: -1 }, { x: 6.5, y: -1 }, { x: 6.5, y: 1 }, { x: 4.5, y: 1 }]);
    expect($('brickHeightPicked').textContent).toMatch(/^1 brick picked/);
    $('brickHeightRaise').click();
    expect(P.brickSettings.heights[0].pick).toBe('region');
  });
  it('picking another tool drops the picks', async () => {
    setup();
    $('brickTool_heights').click();
    tap({ x: 1.5, y: 0.1 });
    selectBrickRegion('frame');
    selectBrickRegion('wall');
    $('brickTool_heights').click();
    expect($('brickHeightPicked').textContent).toBe('No bricks picked');
  });
  it('Heights and the Brush do not fight: picking the Brush drops the picks and leaves pick mode, and Esc then touches no heights', async () => {
    setup();
    P.brickSettings.heights = [];
    expect($('brickTool_raisedBrush')).toBeNull(); // brick regions (Fred 2026-12-25): the Raised brush merged into the Brush
    $('brickTool_heights').click();
    tap({ x: 1.5, y: 0.1 });
    $('brickHeightRaise').click();
    expect($('brickHeightPicked').textContent).toMatch(/^1 brick picked/); // Raise keeps the picks
    $('brickTool_brush').click();
    await Promise.resolve(); // the row follows the sub-tool on a microtask
    expect(window.svgEditor.modes.at(-1)).not.toBe('brickHeightPick'); // the Brush arms its own draw mode
    expect($('brickHeightPickRow_wall').style.display).toBe('none');
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(P.brickSettings.heights).toHaveLength(1); // Esc is Heights' only while it holds picks
    selectBrickRegion('wall');
    $('brickTool_heights').click();
    expect($('brickHeightPicked').textContent).toBe('No bricks picked');
  });
});
