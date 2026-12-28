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
import { BRICK_SECTION_THEMES, themeTokens } from '../bspline-frame-builder/b-spline-gen/html/main/section-themes.js';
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
  it('a row sits in ONE section per tab, and in one tab only unless it is a shared per-element row (set, joint)', () => {
    const tabsOf = new Map();
    for (const [tab, def] of Object.entries(BRICK_TAB_SECTIONS)) {
      const rows = def.sections.flatMap((s) => s.rows);
      expect(new Set(rows).size, tab).toBe(rows.length);
      for (const r of rows) tabsOf.set(r, [...(tabsOf.get(r) || []), tab]);
    }
    for (const [r, tabs] of tabsOf) if (tabs.length > 1) expect(SHARED_ROWS, r).toContain(r);
    // Fred 2026-10-11: + the size and the joint depth (per element, the Size & joint section), + Edge taper
    // + Fred 2026-10-15: each element's Colour section (its roles + its grout colour)
    // + Fred 2026-12-27: the Height (each Size & joint + General's own) and the bricks' resolution notice under it
    expect([...SHARED_ROWS].sort()).toEqual(['brickColourRow', 'brickEdgeTaperRow', 'brickGroutDepthRow', 'brickGroutPaintRow', 'brickGroutSpacingHint', 'brickGroutWidthRow', 'brickReliefHeightRow', 'brickSharedSet', 'brickSizeBlock', 'brickSizeSpacingHint']);
    expect(tabsOf.get('brickSharedSet')).not.toContain('general');
  });
  it('Fred\'s placements: the grout colour and the role colours in each element\'s Colour (2026-10-15), the 2D look in General; widths in each element tab; crumble + top bias in General', () => {
    const tabsWith = (row) => Object.entries(BRICK_TAB_SECTIONS).filter(([, d]) => d.sections.some((s) => s.rows.includes(row))).map(([t]) => t);
    expect(tabsWith('brickGroutPaintRow')).toEqual(['wall', 'frame', 'brush']);
    expect(tabsWith('brickColourRow')).toEqual(['wall', 'frame', 'brush']);
    expect(tabsWith('brickLookModeRow')).toEqual(['general']);
    expect(tabsWith('brickGroutWidthRow')).toEqual(['wall', 'frame', 'brush']);
    expect(tabsWith('brickTopBiasRow')).toEqual(['general']);
    expect(BRICK_TAB_SECTIONS.general.sections.find((s) => s.id === 'crumble').rows).toEqual(['brickSuppressionRow', 'brickClumpingRow', 'brickTopBiasRow']);
  });
  it('the accent sections are titled "Accent relief" (Fred); item 9\'s Frame Crumble + Window surround are Frame sections', () => {
    for (const tab of ['wall', 'brush']) expect(BRICK_TAB_SECTIONS[tab].sections.find((s) => s.kind === 'brick-accent').title).toBe('Accent relief');
    const frame = BRICK_TAB_SECTIONS.frame.sections;
    expect(frame.map((s) => s.title)).toEqual(['Bands', 'Bricks', 'Colour', 'Fan centre', 'Height', 'Frame crumble', 'Window surround', 'Size & joint']); // + Colour (2026-10-15) // Corners -> Fan centre (2026-10-11) // 'Frame crumble': General has 'Crumble' (2026-11-27)
    expect(frame.find((s) => s.id === 'crumble').kind).toBe(BRICK_TAB_SECTIONS.general.sections.find((s) => s.id === 'crumble').kind);
  });
});

describe('in the panel', () => {
  it('no shared "Brick" header any more: every visible header in the Brick panel is a section of the active tab or the Layers one', () => {
    const titles = [...$('editorBrickPanel').querySelectorAll('.layers-header')].map((h) => h.textContent.trim());
    expect(titles).not.toContain('Brick');
  });
  it('the Wall tab shows its own sections, in order, each themed by its kind; General\'s live in their own branch', () => {
    expect(activeBrickTab()).toBe('wall');
    expect(shownSections('wall')).toEqual(['pattern', 'bricks', 'colour', 'accent', 'height', 'joint']);
    // phase 4: General's sections are always there, inside the General branch (its fold hides them)
    for (const id of ['look', 'crumble', 'random']) expect($('brickBranch_general').contains($(sectionDomId('general', id))), id).toBe(true);
    const shells = [...$('brickWallSection').querySelectorAll(':scope > .brick-sec')].map((s) => s.querySelector('.panel-header').textContent);
    expect(shells).toEqual(['Pattern', 'Bricks', 'Colour', 'Accent relief', 'Height', 'Size & joint']);
    const joint = $(sectionDomId('wall', 'joint'));
    expect(joint.classList.contains('section-themed-brick')).toBe(true);
    expect(joint.style.getPropertyValue('--section-stripe')).toBe(themeTokens('brick-joint', 'light').stripe);
    expect(BRICK_SECTION_THEMES['brick-joint']).toBeTruthy();
  });
  it('the shared rows follow the active tab: the set and the joint width move into Frame\'s own sections', () => {
    expect($(sectionDomId('wall', 'bricks')).contains($('brickSharedSet'))).toBe(true);
    selectBrickRegion('frame');
    expect($(sectionDomId('frame', 'bricks')).contains($('brickSharedSet'))).toBe(true);
    expect($(sectionDomId('frame', 'joint')).contains($('brickGroutWidthRow'))).toBe(true);
    expect(shownSections('wall')).toEqual([]);
    expect(shownSections('frame')).toContain('joint');
  });
  // 2026-10-11: the Corners picker is retired (a preset bundles its corner); the section holds the fan-centre row alone
  it('a section whose rows are all hidden hides too (Fan centre on a band-less frame), and comes back with bands', () => {
    // the app re-decides on every row show/hide (a MutationObserver); happy-dom delivers those late under a full-suite
    // load, so the rule itself is checked here through the same sync, called directly (the live shots cover the observer)
    $('brickFramePreset_none').click();
    expect($('brickFrameFanCentreList').style.display).toBe('none');
    syncBrickSectionVisibility();
    expect(shellShown('frame', 'fanCentre')).toBe(false);
    $('brickFramePreset_plain').click(); // brick frame redo: Plain (1 Soldier band)
    syncBrickSectionVisibility();
    expect(shellShown('frame', 'fanCentre')).toBe(true);
  });
  it('General shows Look / Board / Crumble / Randomness, its branch open while no region is selected; the paint row lives there only; the size is per element', () => {
    selectBrickRegion(null, { arm: true }); // brick regions (Fred 2026-12-25): General is the Bricks row's; the row opens it
    expect($('brickBranch_general').classList.contains('open')).toBe(true);
    expect(shownSections('general')).toEqual(['look', 'board', 'height', 'crumble', 'random']); // Fred 2026-10-11: no global size any more; + Height (2026-12-27)
    expect($('brickBranch_frame').style.display).toBe('none'); // no region selected: no element's sections
    expect($(sectionDomId('general', 'look')).contains($('brickLook_colour'))).toBe(true); // Fred 2026-10-15: the grout colour moved to each Colour
    // the size + joint depth sit in every element tab's own Size & joint section (declared; one DOM row moved per tab)
    for (const tab of ['wall', 'frame', 'brush']) { // brick regions: the Raised rows merged into the Brush's Height section
      const joint = BRICK_TAB_SECTIONS[tab].sections.find((x) => x.id === 'joint');
      expect(joint.rows, tab).toEqual(expect.arrayContaining(['brickSizeBlock', 'brickGroutWidthRow', 'brickGroutDepthRow']));
    }
  });
  it('revealBrickControl brings up the tab of the section a control sits in', () => {
    selectBrickRegion('frame'); // (the previous test left the Bricks row selected)
    revealBrickControl('brickGroutWidth');
    expect(activeBrickTab()).toBe('frame');
    revealBrickControl('brickTopBias');
    expect($('brickBranch_general').classList.contains('open')).toBe(true); // phase 4: General's branch opens; Frame stays armed
    expect(activeBrickTab()).toBe('frame');
    revealBrickControl('brickSurroundPresetList');
    expect(activeBrickTab()).toBe('frame');
  });
  it('a header click folds its section and the fold is remembered per device (the sidebar\'s own store)', () => {
    const shell = $(sectionDomId('frame', 'height'));
    shell.querySelector('.panel-header').click();
    expect(shell.querySelector('.panel-body').classList.contains('hidden')).toBe(true);
    expect(JSON.parse(localStorage.getItem('bspline.sidebar.openPanels'))['panel-bricksec-frame-height']).toBe(false);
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
