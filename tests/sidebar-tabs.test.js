/**
 * Redesign phase 5 (seat D's mockups shots/seatD/redesign/mock_Sidebar_*): the main sidebar's former tabs are the
 * BRANCHES of one collapse tree, Generate New Seed pinned above; item 47's PIN keeps a section at the top. Fred
 * 2026-10-11 (final): three branches; the "2D editor" group (Vector stamping) retired 2026-11-23 with its panel. The real
 * sidebar markup is loaded from the palette (the shapes the app really has), not a hand-built DOM.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  SIDEBAR_TABS, SIDEBAR_DEFAULT_OPEN, SIDEBAR_OPEN_STORAGE_KEY, SIDEBAR_PINNED_STORAGE_KEY, SIDEBAR_LEGACY_TAB_STORAGE_KEY, SIDEBAR_TAB_ALIASES, BRANCH_CARET,
  initSidebarTabs, setSidebarTab, toggleSidebarBranch, toggleSidebarPin, sectionKey, tabOfSection, revealSidebarSection, initialOpenBranches,
  declaredSectionOrder, branchSections, groupOfSection,
} from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const SIDEBAR = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>', HTML.indexOf('<aside class="cad-sidebar">')) + 8);

const panels = () => [...document.querySelectorAll('.cad-sidebar-sections .panel')].filter((p) => sectionKey(p.classList));
// on screen = not inside a folded branch (jsdom has no layout: the [hidden] body is what folds it)
const shown = () => panels().filter((p) => !p.closest('.sidebar-branch-body[hidden]')).map((p) => sectionKey(p.classList));
const $ = (id) => document.getElementById(id);
const sectionsOf = (id) => branchSections(SIDEBAR_TABS.find((t) => t.id === id));
// a branch's sections as they stand in the page (its own, then its groups')
const inBranch = (id) => [...$(`sidebarBranch_${id}`).querySelectorAll('.panel')].filter((p) => sectionKey(p.classList)).map((p) => sectionKey(p.classList));
const BOARD = sectionsOf('board'), SHAPE = sectionsOf('shape'), SURFACE = sectionsOf('surface'), LAYERS = sectionsOf('layers'), OUTPUT = sectionsOf('output');

beforeEach(() => {
  localStorage.clear();
  window.togglePanel = vi.fn();
  document.body.innerHTML = SIDEBAR;
});

describe('phase 5: the main sidebar tree', () => {
  it('every section in the real sidebar is declared exactly once', () => {
    const keys = [...document.querySelectorAll('.cad-sidebar-sections > .panel')].map((p) => sectionKey(p.classList));
    expect(keys.length).toBeGreaterThanOrEqual(11);
    for (const k of keys) expect(SIDEBAR_TABS.flatMap(branchSections).filter((s) => s === k).length, k).toBe(1);
  });

  it('Fred 2026-10-11 (final) + 2026-11-23 (the layer stack): five branches (Surface split into Shape + Texture, Fred 2026-12-26); no "2D editor" group / Vector stamping panel; the LAYERS branch after Texture', () => {
    expect(SIDEBAR_TABS.map((t) => t.id)).toEqual(['board', 'shape', 'surface', 'layers', 'output']);
    expect(BOARD).toEqual(['panel-stock', 'panel-frame']);
    expect(SHAPE).toEqual(['panel-skeleton', 'panel-band', 'panel-sculpt-top', 'panel-sculpt-bot']);
    expect(SURFACE).toEqual(['panel-filter', 'panel-anatomy', 'panel-plant']); // ANATOMY after Texture (Fred 2026-12-25), PLANT after it (2026-12-26) // the Brick panel's body is the Brick card's (layer stack); the Flatten band after Texture (Fred 2026-11-25)
    // the stack alone (its Thicken line holds the retired Thicken panel's settings; the Mesh settings section retired into a
    // Mesh card's feature block, Fred 2026-12-28: "Mesh setting, don't need that, no?")
    expect(LAYERS).toEqual(['panel-layers']);
    expect(SIDEBAR_TABS.flatMap(branchSections)).not.toContain('panel-stl');
    // the Vector stamping panel (an Open SVG Editor button + a pointer note) retired: nothing declares it, nothing in the page carries it
    expect(SIDEBAR_TABS.flatMap(branchSections)).not.toContain('panel-stamp');
    expect(SIDEBAR_TABS.flatMap((t) => t.groups || [])).toEqual([]);
    expect(groupOfSection('panel-plant')).toBeNull();
    initSidebarTabs();
    expect(document.querySelector('.panel-stl')).toBeNull(); // no Mesh settings section in the page either
    expect(document.querySelector('.panel-stamp')).toBeNull();
    expect($('btnStampEdit')).toBeNull();
    expect($('sidebarGroup_editor')).toBeNull();
    expect(document.querySelector('.sidebar-group-head')).toBeNull();
    // Fred 2026-11-23 ("Remove photo"): no Photo section anywhere in the sidebar
    expect(SIDEBAR_TABS.flatMap(branchSections)).not.toContain('panel-photo');
    expect(document.querySelector('.panel-photo')).toBeNull();
  });

  it('Generate New Seed stays first and alone in the pinned bar; the branches follow in SIDEBAR_TABS order, each in its DECLARED order', () => {
    initSidebarTabs();
    const actions = document.querySelector('.cad-sidebar > .sticky-actions');
    expect([...actions.children].map((c) => c.id)).toEqual(['btnRandomSeed']);
    const branches = [...document.querySelectorAll('.cad-sidebar-sections > .sidebar-branch')];
    expect(branches.map((b) => b.dataset.branch)).toEqual(SIDEBAR_TABS.map((t) => t.id));
    expect(branches.map((b) => b.querySelector('.sidebar-branch-label').textContent)).toEqual(['Board', 'Shape', 'Texture', 'Features', 'Output']);
    // the page's markup has its sections in its own order: the declaration, not the markup, orders them
    for (const t of SIDEBAR_TABS) expect(inBranch(t.id), t.id).toEqual(branchSections(t));
  });

  it('declaredSectionOrder: branch by branch in the declared order; an undeclared section after its branch\'s own', () => {
    expect(declaredSectionOrder(['panel-view', 'panel-layers', 'panel-stock', 'panel-new', 'panel-skeleton']))
      .toEqual(['panel-stock', 'panel-skeleton', 'panel-new', 'panel-layers', 'panel-view']);
  });

  it('the first look is the mockup\'s: Board, Shape, Texture and the Features stack open, Output folded', () => {
    initSidebarTabs();
    expect(SIDEBAR_DEFAULT_OPEN).toEqual(['board', 'shape', 'surface', 'layers']);
    expect(shown()).toEqual([...BOARD, ...SHAPE, ...SURFACE, ...LAYERS]);
    expect($('sidebarTab_board').getAttribute('aria-expanded')).toBe('true');
    const outCaret = document.querySelector('[data-branch="output"] .sidebar-branch-caret');
    expect(outCaret.dataset.open).toBe('false'); // icon audit 2: the Lucide chevron (paintCaret), right while folded
    expect(outCaret.querySelector('svg')?.getAttribute('class') || outCaret.textContent).toMatch(/chevron-right|^\u25B8$/);
    void BRANCH_CARET;
  });

  it('a caret folds and unfolds its own branch only; the open set is remembered per device', () => {
    initSidebarTabs();
    document.querySelector('[data-branch="board"] .sidebar-branch-caret').click();
    expect(shown()).toEqual([...SHAPE, ...SURFACE, ...LAYERS]);
    document.querySelector('[data-branch="output"] .sidebar-branch-caret').click();
    expect(shown()).toEqual([...SHAPE, ...SURFACE, ...LAYERS, ...OUTPUT]);
    expect(JSON.parse(localStorage.getItem(SIDEBAR_OPEN_STORAGE_KEY))).toEqual(['shape', 'surface', 'layers', 'output']);
    document.body.innerHTML = SIDEBAR;
    initSidebarTabs();
    expect(shown()).toEqual([...SHAPE, ...SURFACE, ...LAYERS, ...OUTPUT]);
  });

  it('a branch label (the former tab id) toggles like the caret; setSidebarTab (code) only ever opens and scrolls', () => {
    initSidebarTabs();
    toggleSidebarBranch('surface');
    if (!shown().includes('panel-filter')) toggleSidebarBranch('surface');
    expect(shown()).toContain('panel-filter');
    $('sidebarTab_surface').click(); // open -> closed
    expect(shown()).not.toContain('panel-filter');
    $('sidebarTab_surface').click(); // closed -> open
    expect(shown()).toContain('panel-filter');
    const head = document.querySelector('[data-branch="surface"] .sidebar-branch-head');
    head.scrollIntoView = vi.fn();
    setSidebarTab('surface'); // programmatic: an open branch stays open
    expect(shown()).toContain('panel-filter');
    expect(head.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    toggleSidebarBranch('surface');
    setSidebarTab('surface'); // a folded one opens
    expect(shown()).toContain('panel-filter');
  });

  it('the retired Decor id: setSidebarTab("decor") opens Surface (its 2D editor group is gone); no element carries it', () => {
    expect(SIDEBAR_TAB_ALIASES.decor).toEqual({ tab: 'surface' });
    initSidebarTabs();
    toggleSidebarBranch('surface');
    const head = document.querySelector('[data-branch="surface"] .sidebar-branch-head');
    head.scrollIntoView = vi.fn();
    setSidebarTab('decor');
    expect(shown()).toContain('panel-filter');
    expect(head.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect($('sidebarTab_decor')).toBeNull();
  });

  it('a device\'s saved state from before the merge: a stored "decor" open flag reads as Surface, the old Decor tab too', () => {
    expect(initialOpenBranches(['decor', 'output'], null, ['board', 'shape', 'surface', 'layers', 'output'])).toEqual(['surface', 'output']);
    expect(initialOpenBranches(['board'], 'decor')).toEqual(['board']); // a saved set wins
    expect(initialOpenBranches(null, 'decor')).toEqual(['board', 'shape', 'surface', 'layers']);
    expect(initialOpenBranches(null, 'output')).toEqual(['board', 'shape', 'surface', 'layers', 'output']);
    expect(initialOpenBranches(['gone'], null)).toEqual([]); // unknown ids dropped
    localStorage.setItem(SIDEBAR_OPEN_STORAGE_KEY, JSON.stringify(['decor']));
    initSidebarTabs();
    expect(shown()).toEqual([...SHAPE, ...SURFACE]); // (a device that predates Shape: Surface open opens Shape too)
  });

  it('Surface split (Fred 2026-12-26): a saved open set with Surface but not Shape opens Shape too, once; after that Shape follows its own state', () => {
    const all = ['board', 'shape', 'surface', 'layers', 'output'];
    expect(initialOpenBranches(['surface'], null)).toEqual(['shape', 'surface']);
    expect(initialOpenBranches(['board', 'surface', 'layers'], null)).toEqual(['board', 'shape', 'surface', 'layers']);
    expect(initialOpenBranches(['output'], null)).toEqual(['output']); // Surface was folded: Shape stays folded
    expect(initialOpenBranches(['surface'], null, all)).toEqual(['surface']); // Shape is known to the device: closed stays closed
    expect(initialOpenBranches(null, 'surface')).toEqual(['board', 'shape', 'surface', 'layers']);
    localStorage.setItem(SIDEBAR_OPEN_STORAGE_KEY, JSON.stringify(['surface']));
    initSidebarTabs();
    expect(shown()).toEqual([...SHAPE, ...SURFACE]);
    toggleSidebarBranch('shape'); // the user folds Shape: it stays folded on the next load
    document.body.innerHTML = SIDEBAR;
    initSidebarTabs();
    expect(shown()).toEqual(SURFACE);
  });

  it('Features holds the layer list alone (Mesh settings retired 2026-12-28); Sculpt Bottom in Shape right after Sculpt Top (DOM, not only the table)', () => {
    initSidebarTabs();
    expect(inBranch('layers')).toEqual(['panel-layers']);
    expect(inBranch('shape')).toEqual(['panel-skeleton', 'panel-band', 'panel-sculpt-top', 'panel-sculpt-bot']);
    expect(inBranch('surface')).toEqual(['panel-filter', 'panel-anatomy', 'panel-plant']);
    expect(tabOfSection('panel-sculpt-bot')).toBe('shape');
    expect(tabOfSection('panel-layers')).toBe('layers');
  });

  it('a device with no tree state yet: the default plus the tab it last had open', () => {
    localStorage.setItem(SIDEBAR_LEGACY_TAB_STORAGE_KEY, JSON.stringify('output'));
    initSidebarTabs();
    expect(shown()).toContain('panel-export');
  });

  it('a pinned section moves to the top, shows whatever is folded, and goes back into its place when unpinned', () => {
    initSidebarTabs();
    const brick = document.querySelector('.panel.panel-plant'); // (the Plant section)
    const pin = brick.querySelector('.panel-header > .panel-pin');
    pin.click();
    expect(window.togglePanel).not.toHaveBeenCalled(); // the pin never folds the section
    expect(brick.parentElement.id).toBe('sidebarPinned');
    toggleSidebarBranch('board'); toggleSidebarBranch('shape'); toggleSidebarBranch('surface'); toggleSidebarBranch('layers');
    expect(shown()).toEqual(['panel-plant']);
    expect(pin.classList.contains('pinned')).toBe(true);
    expect(JSON.parse(localStorage.getItem(SIDEBAR_PINNED_STORAGE_KEY))).toEqual(['panel-plant']);
    toggleSidebarPin('panel-plant');
    expect(inBranch('surface')).toEqual(SURFACE);
    expect(brick.parentElement.id).toBe('sidebarBranch_surface');
  });

  it('the pinned block sits first among the sections; pins keep the declared order', () => {
    initSidebarTabs();
    toggleSidebarPin('panel-view');
    toggleSidebarPin('panel-plant');
    toggleSidebarPin('panel-sculpt-bot');
    const box = $('sidebarPinned');
    expect(box.parentElement.firstElementChild).toBe(box);
    expect([...box.children].map((p) => sectionKey(p.classList))).toEqual(['panel-sculpt-bot', 'panel-plant', 'panel-view']);
  });

  it('revealSidebarSection: its branch opens and the section unfolds (the brick matrix uses it); a pinned one stays put', () => {
    window.togglePanel = (h) => h.classList.toggle('collapsed');
    initSidebarTabs();
    toggleSidebarBranch('surface'); // (folds it; revealSidebarSection opens it again)
    const header = document.querySelector('.panel.panel-plant > .panel-header');
    expect(header.classList.contains('collapsed')).toBe(true);
    revealSidebarSection('panel-plant');
    expect(shown()).toContain('panel-plant');
    expect(header.classList.contains('collapsed')).toBe(false);
    toggleSidebarPin('panel-view');
    revealSidebarSection('panel-view');
    expect($('sidebarTab_output').getAttribute('aria-expanded')).toBe('false');
  });

  it('a section no branch declares falls into the declared default (never vanishes)', () => {
    expect(tabOfSection('panel-something-new')).toBe('surface');
  });

  it('blocked storage: starts on the default open set with nothing pinned, and still folds / opens', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    try {
      initSidebarTabs();
      expect(shown()).toEqual([...BOARD, ...SHAPE, ...SURFACE, ...LAYERS]);
      setSidebarTab('output');
      expect(shown()).toContain('panel-export');
    } finally { get.mockRestore(); set.mockRestore(); }
  });
});
