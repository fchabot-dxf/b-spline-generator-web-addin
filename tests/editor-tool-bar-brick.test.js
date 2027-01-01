/**
 * The CONTEXT BAR on the Brick tab (owner 2026-11-27; main/editor-tool-bar.js EDITOR_TOOL_BAR.brick): the armed tool's
 * sub-tools first, then what its sub-tool or its next stroke uses -- the Area width + Clear areas, the Heights row, the Blocks
 * row, 'Click bricks', the Brush's Profile / Orientation / Width-pattern (its Accent in the '⋯'), the Raised brush's
 * Lift (Fred 2026-12-27: the Grout cut is its own tool, the Stripe tool is gone). The Wall / Frame / General settings and the SHARED_ROWS stay in the panel's sections.
 * The REAL palette body, the engine mocked (the brick-tab-sections suite's set-up).
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));

import { initBrickPanel, brickToolBarKey, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { SHARED_ROWS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { initEditorToolBar, openToolBarMore, toolBarHostIds, toolBarItems } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const activeRow = () => [...$('editorToolBar').querySelectorAll('[data-tool-bar-row]')].find((r) => r.style.display !== 'none') || null;
const inBar = (id) => !!activeRow() && activeRow().contains($(id));
const inPanel = (id) => $('editorBrickPanel').contains($(id));

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { _currentMode: 'select', setMode(m) { this._currentMode = m; document.dispatchEvent(new CustomEvent('editorModeChanged', { detail: { mode: m, editor: this } })); } };
  initEditorToolBar();
  initBrickPanel();
  setEditorTab('brick');
});

describe('the Brick rows', () => {
  // Fred 2026-12-28 ("start editor tools"): a region's canvas tools are TOOLS in the tools row (#editorToolBarTools), not a
  // sub-mode row in the settings bar; the settings row holds only what the armed one uses
  const inTools = (id) => $('editorToolBarTools').contains($(id)) && $(id).style.display !== 'none';
  it('Wall: its tools in the tools row (Select armed, an empty settings row); Heights: the Heights row; Area: the width chips and Clear areas', () => {
    selectBrickRegion('wall');
    expect(brickToolBarKey()).toBe('wall');
    for (const id of ['brickTool_select', 'brickTool_area', 'brickTool_heights', 'brickTool_pick']) {
      if (id === 'brickTool_area' && $(id).style.display === 'none') continue; // hidden until the engine lists wallRegion
      expect(inTools(id), id).toBe(true);
    }
    expect(inTools('brickTool_blocks')).toBe(false); // the Frame's
    expect($('brickTool_select').classList.contains('active')).toBe(true);
    expect(toolBarItems('brick', 'wall')).toEqual([]); // Select: no settings
    expect($('brickSubTools_wall')).toBeNull(); // the sub-mode row is gone
    expect($('brickAccentClick')).toBeNull();
    $('brickTool_heights').click();
    expect(brickToolBarKey()).toBe('wall.heights');
    expect(inBar('brickHeightPickRow_wall')).toBe(true);
    expect($('brickTool_heights').classList.contains('active')).toBe(true);
    expect($('brickTool_select').classList.contains('active')).toBe(false);
    if ($('brickTool_area').style.display !== 'none') {
      $('brickTool_area').click();
      expect(brickToolBarKey()).toBe('wall.area');
      expect(inBar('brickWallAreaRow')).toBe(true);
    }
    // the Wall's own settings stay in its panel sections
    for (const id of ['brickWallPatternRow', 'brickWallAccentRow']) expect(inPanel(id), id).toBe(true); // (the Wall's Lift retired 2026-12-28; its Uneven lengths: General's one, general-size 2027-01-01)
  });
  it('Frame: its tools in the tools row; Blocks: the Blocks row; Heights: its own Heights row', () => {
    selectBrickRegion('frame');
    for (const id of ['brickTool_select', 'brickTool_heights', 'brickTool_blocks']) expect(inTools(id), id).toBe(true);
    for (const id of ['brickTool_area', 'brickTool_pick']) expect(inTools(id), id).toBe(false); // the Wall's
    expect($('brickSubTools_frame')).toBeNull();
    $('brickTool_blocks').click();
    expect(brickToolBarKey()).toBe('frame.blocks');
    expect(inBar('brickBlocksRow_frame')).toBe(true);
    $('brickTool_heights').click();
    expect(inBar('brickHeightPickRow_frame')).toBe(true);
    expect(inPanel('brickFramePresetRow')).toBe(true);
  });
  it('Brush: Width-pattern on the bar, Profile + Orientation in its \'⋯\' (Uneven lengths: General\'s one), the Accent row (too big) in its panel section; a bar button writes the same setting', () => {
    $('brickTool_brush').click();
    expect(brickToolBarKey()).toBe('brush');
    for (const id of ['brickSubTools_brush', 'brickBrushProfileRow', 'brickBrushOrientationRow', 'brickBrushPresetRow']) { expect(inBar(id), id).toBe(true); expect(inPanel(id), id).toBe(false); }
    const sheet = openToolBarMore();
    // batch-1229b (Select first narrowed the bar): the Profile pair rides in the '⋯' with the Orientation it governs
    for (const id of ['brickBrushProfileRow', 'brickBrushOrientationRow']) expect(sheet.contains($(id)), id).toBe(true);
    expect($('brickRusticRow_brush')).toBeNull(); // (general-size 2027-01-01: the one Uneven lengths is General's)
    expect(sheet.contains($('brickBrushPresetRow'))).toBe(false);
    expect(inPanel('brickBrushAccentRow')).toBe(true);
    $('brickBtnProfileContinuous').click();
    expect(P.brickSettings.profile).toBe('continuous');
    expect($('brickBtnProfileContinuous').classList.contains('active')).toBe(true);
    $('brickBtnProfileStripped').click();
    expect(P.brickSettings.profile).toBe('bricks');
  });
  it('Fred 2026-12-27 ("a tool not a panel"): the Brick stroke\'s Lift + Stripes are its bar row; the Grout cut is its own tool, no mode row', () => {
    // brick regions (Fred 2026-12-25): the Raised brush is gone as a tool; Raised level 0 = a plain stroke
    expect($('brickTool_raisedBrush')).toBeNull();
    expect($('brickRaisedModeRow')).toBeNull(); // the Bricks / Grout cut toggle: the Grout cut is a tool now
    $('brickTool_brush').click();
    for (const id of ['brickRaisedLevelRow', 'brickBrushStripesRow']) { expect(inBar(id), id).toBe(true); expect(inPanel(id), id).toBe(false); }
    expect($('brickBrushSection').contains($('brickRaisedLevelRow'))).toBe(false); // (no Height section since the regroup: none of the Brush's sections)
    expect($('brickBrushStripesToggle').querySelectorAll('button').length).toBe(4); // BRUSH_STRIPES.choices
    $('brickTool_groutCut').click();
    expect(brickToolBarKey()).toBe('groutCut');
    for (const id of ['brickSubTools_brush', 'brickRaisedLevelRow', 'brickBrushStripesRow']) expect(inBar(id), id).toBe(false);
  });
  it('Fred 2026-12-27 ("Stripe is stupid"): no Stripe sub-tool, no Stripe section', () => {
    $('brickTool_brush').click();
    expect($('brickSubTool_brush_stripe')).toBeNull();
    expect($('brickStripeSection')).toBeNull();
  });
  it('the Grid (the brush\'s drawing aid) shows with the Brush only, not with Wall / Frame', () => {
    selectBrickRegion('wall');
    expect($('editorGridGroup').style.display).toBe('none');
    $('brickTool_brush').click();
    expect($('editorGridGroup').style.display).toBe('flex');
    selectBrickRegion('frame');
    expect($('editorGridGroup').style.display).toBe('none');
  });
  // (the regroup, 2026-12-28: Window surround is a row of the Frame's More now, beside the offset / bands; the Wall's More went
  // 2027-01-01 -- its Uneven lengths to General, general-size; its Lift for good, bricks-ui-cleanup -- so the rule is checked on
  // the Frame's More with every row of it hidden)
  it('a section with no control on screen hides (the Frame\'s More while its rows are hidden)', async () => {
    const { syncBrickSectionVisibility, sectionDomId, BRICK_TAB_SECTIONS } = await import('../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js');
    selectBrickRegion('frame');
    const rows = BRICK_TAB_SECTIONS.frame.sections.find((x) => x.id === 'more').rows.map((id) => $(id)).filter(Boolean);
    const was = rows.map((r) => r.style.display);
    syncBrickSectionVisibility();
    expect($(sectionDomId('frame', 'more')).style.display).toBe('');
    rows.forEach((r) => { r.style.display = 'none'; });
    syncBrickSectionVisibility();
    expect($(sectionDomId('frame', 'more')).style.display).toBe('none');
    rows.forEach((r, k) => { r.style.display = was[k]; });
    syncBrickSectionVisibility();
    expect($(sectionDomId('frame', 'more')).style.display).toBe('');
    selectBrickRegion('wall');
  });
  it('no SHARED_ROWS node is hosted by the bar (they stay in the element sections)', () => {
    const hosted = new Set(toolBarHostIds());
    for (const r of SHARED_ROWS) expect(hosted.has(r), r).toBe(false);
  });
});
