/**
 * Brick-tab v2 (Fred, 2026-10-07: "sections are unique"; "organise the params into actual sections"; "color coded";
 * mockup v2 "Yes, build it"): each Brick-editor tab shows its settings as its OWN foldable, colour-coded sections,
 * declared once in main/brick-tab-sections.js (BRICK_TAB_SECTIONS). The REAL palette body, the engine mocked.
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

import { initBrickPanel, revealBrickControl, activeBrickTab, brickTabs, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { BRICK_REGIONS, BRICK_TAB_SECTIONS, BRICK_DRAWER_TREE, SHARED_ROWS, sectionDomId, applyBrickTabSections, syncBrickSectionVisibility } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { BRICK_SECTION_THEMES, themeTokens, hueOfColor } from '../bspline-frame-builder/b-spline-gen/html/main/section-themes.js';
import { BRICK_KIND_LAYERS } from '../bspline-frame-builder/b-spline-gen/html/editor/layers.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const shellShown = (tab, id) => $(sectionDomId(tab, id)).style.display !== 'none';
const shownSections = (tab) => BRICK_TAB_SECTIONS[tab].sections.filter((s) => shellShown(tab, s.id)).map((s) => s.id);

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.svgEditor = { setMode: () => {} };
  initBrickPanel();
  selectBrickRegion('wall');
});

describe('the declaration', () => {
  it('every declared host and row is in the real palette', () => {
    expect(applyBrickTabSections('wall')).toEqual([]);
  });
  // phase 4: the sections' tabs are the drawer tree's branches (an element branch = its tool's, General its own)
  it('a title is unique within its tab; tabs are the drawer tree\'s branches (General + the tools that have settings)', () => {
    const branchTabs = BRICK_DRAWER_TREE.map((b) => b.armsTool || b.id), stripIds = [...brickTabs().map((t) => t.id), ...BRICK_REGIONS.map((r) => r.tab)];
    for (const b of BRICK_DRAWER_TREE) if (b.armsTool) expect(stripIds, b.id).toContain(b.armsTool); // an element branch arms a tool of the row or a region (Wall / Frame, Fred 2026-12-25)
    for (const [tab, def] of Object.entries(BRICK_TAB_SECTIONS)) {
      // (the Stripe tool, a sub-tool of Brush's tab: its section host sits in the Brush branch)
      expect(branchTabs.includes(tab) || BRICK_DRAWER_TREE.some((b) => b.hosts.includes(def.host)), tab).toBe(true);
      const titles = def.sections.map((s) => s.title);
      expect(new Set(titles).size, tab).toBe(titles.length);
    }
  });
  it('a row sits in ONE section per tab, and in one tab only unless it is a shared per-element row (set, colours)', () => {
    const tabsOf = new Map();
    for (const [tab, def] of Object.entries(BRICK_TAB_SECTIONS)) {
      const rows = def.sections.flatMap((s) => s.rows);
      expect(new Set(rows).size, tab).toBe(rows.length);
      for (const r of rows) tabsOf.set(r, [...(tabsOf.get(r) || []), tab]);
    }
    for (const [r, tabs] of tabsOf) if (tabs.length > 1) expect(SHARED_ROWS, r).toContain(r);
    // the Bricks regroup (owner 2026-12-28, the feature / layer split kept): the board-wide rows are General's alone; each
    // element's own rows are shared by the three regions (one node, moved into the active one)
    // general-size (Fred 2027-01-01): the size and the joint are General's one each -- no layer shares them any more; the Edge
    // rounding row went for good (bricks-ui-cleanup 2027-01-01)
    expect([...SHARED_ROWS].sort()).toEqual(['brickColourRow', 'brickSharedSet']);
    expect(tabsOf.get('brickSharedSet')).not.toContain('general');
  });
  it('the regroup\'s placements: the size and the Grout General\'s one (general-size), the set and colours per card; the rarely-needed rows in their own section (no More: one-more-toggle)', () => {
    const tabsWith = (row) => Object.entries(BRICK_TAB_SECTIONS).filter(([, d]) => d.sections.some((s) => s.rows.includes(row))).map(([t]) => t);
    const secOf = (tab, row) => BRICK_TAB_SECTIONS[tab].sections.find((s) => s.rows.includes(row))?.id;
    for (const r of ['brickGroutPaintRow', 'brickGroutWidthRow', 'brickGroutDepthRow']) { expect(tabsWith(r), r).toEqual(['general']); expect(secOf('general', r), r).toBe('grout'); }
    expect(tabsWith('brickSizeBlock')).toEqual(['general']);
    expect(secOf('general', 'brickSizeBlock')).toBe('bricks');
    expect(tabsWith('brickUnevenRow')).toEqual(['general']);
    expect(secOf('general', 'brickUnevenRow')).toBe('bricks');
    expect(tabsWith('brickColourRow')).toEqual(['wall', 'frame', 'brush']);
    // the set and colours picked in each layer's block only (owner 2026-12-28, "Layer only"): no all-layer picker declared
    for (const r of ['brickBoardSetRow', 'brickBoardColourRow', 'brickBoardGroutRow']) expect(tabsWith(r), r).toEqual([]);
    expect(tabsWith('brickSharedSet')).toEqual(['wall', 'frame', 'brush']);
    for (const r of ['brickSeedRow']) { expect(secOf('general', r), r).toBe('bricks'); expect(tabsWith(r), r).toEqual(['general']); }
    // one-more-toggle (Fred 2027-01-01 option A): no More section anywhere -- the header's Easy | Full switch is the only thing that hides rows
    for (const [tab, def] of Object.entries(BRICK_TAB_SECTIONS)) for (const s of def.sections) { expect(s.id, tab).not.toBe('more'); expect(s.folded, `${tab}.${s.id}`).toBeFalsy(); }
    // (the 2D look, Clumping, Crumble top bias: gone, bricks-ui-cleanup 2027-01-01)
    for (const r of ['brickTopBiasRow', 'brickClumpingRow', 'brickLookModeRow', 'brickSuppressionRow', 'brickFrameCrumbleRow', 'brickLevelRow_wall']) expect(tabsWith(r), r).toEqual([]);
    for (const tab of Object.keys(BRICK_TAB_SECTIONS)) expect(secOf(tab, 'brickGroutProfileRow'), tab).toBeUndefined(); // retired 2026-12-28 (Joint depth 0 = flush)
  });
  it('the four sections in the feature block; a layer\'s Bricks; Fred\'s Frame rows (preset, ornaments, window surround) in its Bricks (no More: one-more-toggle)', () => {
    // general-size (Fred 2027-01-01): the Grout is General's one; bricks-ui-cleanup (2027-01-01): a layer has no Brick top (Edge
    // rounding went) and the Wall no More (its Lift went; its Uneven lengths is General's); Strokes: no More since 2026-12-28
    const want = { general: ['Brick top', 'Bricks', 'Grout', 'On the surface'], wall: ['Bricks'], frame: ['Bricks'], brush: ['Bricks'] };
    for (const [tab, def] of Object.entries(BRICK_TAB_SECTIONS)) expect(def.sections.map((s) => s.title), tab).toEqual(want[tab]);
    const frame = BRICK_TAB_SECTIONS.frame.sections;
    expect(frame.find((s) => s.id === 'bricks').rows).toEqual(expect.arrayContaining(['brickFramePresetRow']));
    expect(frame.find((s) => s.id === 'bricks').rows).toEqual(expect.arrayContaining(['brickFrameOrnamentsRow', 'brickWindowSurroundRow', 'brickFrameFanCentreRow', 'brickFrameOffsetRow']));
  });
});

describe('in the panel', () => {
  it('no shared "Brick" header any more: every visible header in the Brick panel is a section of the active tab or the Layers one', () => {
    const titles = [...$('editorBrickPanel').querySelectorAll('.layers-header')].map((h) => h.textContent.trim());
    expect(titles).not.toContain('Brick');
  });
  it('the Wall tab shows its own sections, in order, each themed by its kind; General\'s live in their own branch', () => {
    expect(activeBrickTab()).toBe('wall');
    // (a layer has no Brick top: its one row, Edge rounding, went for good -- bricks-ui-cleanup 2027-01-01; no Grout: General's
    // one, general-size; no More on the Wall)
    expect(shownSections('wall')).toEqual(['bricks']);
    // phase 4: General's sections are always there, inside the General branch (its fold hides them)
    for (const id of ['top', 'bricks', 'grout', 'surface']) expect($('brickBranch_general').contains($(sectionDomId('general', id))), id).toBe(true);
    const shells = [...$('brickWallSection').querySelectorAll(':scope > .brick-sec')].map((s) => s.querySelector('.panel-header').textContent);
    expect(shells).toEqual(['Bricks']);
    const joint = $(sectionDomId('wall', 'bricks'));
    expect(joint.classList.contains('section-themed-brick')).toBe(true);
    // the regroup (owner 2026-12-28): a region's sections wear its LAYER's colour (the Wall's tint), the feature's are plain
    expect(joint.style.getPropertyValue('--section-stripe')).toBe(themeTokens({ hue: hueOfColor(BRICK_KIND_LAYERS.wall.tint) }, 'light').stripe);
    expect($(sectionDomId('general', 'top')).classList.contains('section-themed-brick')).toBe(false);
    expect(BRICK_SECTION_THEMES['brick-joint']).toBeTruthy();
  });
  it('the shared rows follow the active tab: the set moves into Frame\'s own sections; the joint width stays General\'s', () => {
    expect($(sectionDomId('wall', 'bricks')).contains($('brickSharedSet'))).toBe(true);
    selectBrickRegion('frame');
    expect($(sectionDomId('frame', 'bricks')).contains($('brickSharedSet'))).toBe(true);
    expect($(sectionDomId('general', 'grout')).contains($('brickGroutWidthRow'))).toBe(true);
    expect($(sectionDomId('general', 'bricks')).contains($('brickSizeBlock'))).toBe(true);
    expect(shownSections('wall')).toEqual([]);
    expect(shownSections('frame')).toContain('bricks');
  });
  // 2026-10-11: the Corners picker is retired (a preset bundles its corner); the section holds the fan-centre row alone
  it('a section whose rows are all hidden hides too (the Strokes card\'s Grout cut tool: none of its sections), and a row hidden by its own sync hides inside it (Fan centre on a band-less frame)', () => {
    // the app re-decides on every row show/hide (a MutationObserver); happy-dom delivers those late under a full-suite
    // load, so the rule itself is checked here through the same sync, called directly (the live shots cover the observer)
    $('brickFramePreset_none').click();
    expect($('brickFrameFanCentreList').style.display).toBe('none');
    syncBrickSectionVisibility();
    expect(shellShown('frame', 'bricks')).toBe(true); // (the picker's section: a frame on None shows its picker, bricks-ui-cleanup item 7)
    $('brickFramePreset_plain').click(); // brick frame redo: Plain (1 Soldier band)
    syncBrickSectionVisibility();
    expect($('brickFrameFanCentreList').style.display).not.toBe('none');
  });
  it('General shows Look / Board / Crumble / Randomness, its branch open while no region is selected; the paint row lives there only; the size and joint are General\'s one', () => {
    selectBrickRegion(null, { arm: true }); // brick regions (Fred 2026-12-25): General is the Bricks row's; the row opens it
    expect($('brickBranch_general').classList.contains('open')).toBe(true);
    expect(shownSections('general')).toEqual(['top', 'bricks', 'grout', 'surface']); // general-size: the one Grout is the feature's (no More: one-more-toggle)
    expect($('brickBranch_frame').style.display).toBe('none'); // no region selected: no element's sections
    expect($(sectionDomId('general', 'bricks')).contains($('brickSeedRow'))).toBe(true); // (the 2D look went, bricks-ui-cleanup; More went, one-more-toggle)
    expect($(sectionDomId('general', 'bricks')).contains($('brickReliefHeight'))).toBe(true); // the ONE Height, in Bricks
    // general-size (Fred 2027-01-01): the size in General's Bricks, the joint in its Grout -- no element declares either
    expect($(sectionDomId('general', 'bricks')).contains($('brickSizeBlock'))).toBe(true);
    expect($(sectionDomId('general', 'grout')).contains($('brickGroutWidthRow'))).toBe(true);
    expect($(sectionDomId('general', 'grout')).contains($('brickGroutDepthRow'))).toBe(true);
    for (const tab of ['wall', 'frame', 'brush']) {
      const rows = BRICK_TAB_SECTIONS[tab].sections.flatMap((x) => x.rows);
      for (const r of ['brickSizeBlock', 'brickReliefHeightRow', 'brickGroutWidthRow', 'brickGroutDepthRow', 'brickGroutPaintRow', 'brickUnevenRow']) expect(rows, `${tab} ${r}`).not.toContain(r);
      expect(BRICK_TAB_SECTIONS[tab].sections.find((x) => x.id === 'grout'), tab).toBeUndefined();
    }
  });
  it('revealBrickControl brings up the tab of the section a control sits in', () => {
    selectBrickRegion('frame'); // (the previous test left the Bricks row selected)
    revealBrickControl('brickGroutWidth'); // General's one joint: General's branch opens, Frame stays armed
    expect($('brickBranch_general').classList.contains('open')).toBe(true);
    expect(activeBrickTab()).toBe('frame');
    revealBrickControl('brickQuick_set_1'); // the board-wide Set: General's own (the regroup: the top bias is every card's now)
    expect($('brickBranch_general').classList.contains('open')).toBe(true); // phase 4: General's branch opens; Frame stays armed
    expect(activeBrickTab()).toBe('frame');
    revealBrickControl('brickSurroundPresetList');
    expect(activeBrickTab()).toBe('frame');
  });
  it('a header click folds its section and the fold is remembered per device (the sidebar\'s own store)', () => {
    const shell = $(sectionDomId('frame', 'bricks'));
    shell.querySelector('.panel-header').click();
    expect(shell.querySelector('.panel-body').classList.contains('hidden')).toBe(true);
    expect(JSON.parse(localStorage.getItem('bspline.sidebar.openPanels'))['panel-bricksec-frame-bricks']).toBe(false);
    shell.querySelector('.panel-header').click();
    expect(shell.querySelector('.panel-body').classList.contains('hidden')).toBe(false);
  });
  it('the Grout cut tool (no sections of its own) shows none of the Brush sections', () => {
    $('brickTool_brush').click();
    expect(shownSections('brush')).toContain('bricks'); // (its Stroke settings: the context bar's Brush row)
    $('brickTool_groutCut').click(); // Fred 2026-12-27: the Grout cut is its own tool (the Stripe tool is gone)
    expect(shownSections('brush')).toEqual([]);
    expect(P.brickSettings).toBeTruthy();
  });
});
