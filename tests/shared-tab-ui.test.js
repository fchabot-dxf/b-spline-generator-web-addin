/**
 * ONE SHARED SIDEBAR UI (Fred 2026-12-31: "its only one shared ui"): Full and Easy show the same thing -- the category tabs
 * (Board / Shape / Texture / Features / Output), Generate, the section tabs of the open category, the open section. Easy only
 * simplifies the rows inside a section. The builder is main/easy-view.js (both modes); the tree's own chrome stays in the page
 * for its ids (sidebarTab_<id> ...) but is hidden, and a tap on it / setSidebarTab / revealSidebarSection drive the same tabs.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { SIDEBAR_TABS, branchSections, initSidebarTabs, setSidebarTab, revealSidebarSection, sidebarTabState, sectionKey }
  from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { initEasyMode, setUiTier, getUiTier, _resetEasyModeForTests } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { initEasyView, openEasySection, easyViewState, _resetEasyViewForTests } from '../bspline-frame-builder/b-spline-gen/html/main/easy-view.js';
/** A branch's sections on offer: a `hidden` panel (Pen G-code, without a Plot) has no tab. */
const offered = (t) => branchSections(t).filter((k) => !document.querySelector(`.cad-sidebar .panel.${k}`)?.hidden);

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const cut = (open, close) => { const a = HTML.indexOf(open); return HTML.slice(a, HTML.indexOf(close, a) + close.length); };
const PAGE = cut('<header class="cad-navbar">', '</header>') + cut('<aside class="cad-sidebar">', '</aside>');
const CSS = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
const $ = (id) => document.getElementById(id);
const shown = () => [...document.querySelectorAll('.cad-sidebar .panel[data-tab-open]')].map((p) => sectionKey(p.classList));

beforeEach(() => {
  localStorage.clear();
  _resetEasyModeForTests(); _resetEasyViewForTests();
  document.body.removeAttribute('data-ui-tier'); document.body.className = '';
  document.body.innerHTML = PAGE;
  window.togglePanel = (h) => { h.classList.toggle('collapsed'); h.nextElementSibling.classList.toggle('hidden'); };
  initSidebarTabs(); initEasyMode(); initEasyView();
  setUiTier('full');
});

describe('Full mode wears the same tab UI as Easy', () => {
  it('Full: main tabs, Generate, then the section tabs, in that order, with one tab per declared section of each category', () => {
    expect(getUiTier()).toBe('full');
    expect([...$('easyView').children].map((c) => c.id)).toEqual(['easyTabs', 'easyActions', 'easyChips']);
    expect([...$('easyTabs').children].map((b) => b.dataset.tab)).toEqual(SIDEBAR_TABS.map((t) => t.id));
    expect($('easyAction_btnRandomSeed')).not.toBeNull();
    for (const t of SIDEBAR_TABS) {
      $(`easyTab_${t.id}`).click();
      expect([...$('easyChips').querySelectorAll('[role="tab"]')].map((b) => b.dataset.section), t.id).toEqual(offered(t));
      for (const k of offered(t)) {
        $(`easyChip_${k}`).click();
        expect(shown(), `${t.id}/${k}`).toEqual([k]); // one section at a time, every other hidden
      }
    }
  });

  it('Full shows the section\'s every row: no Easy fold, no data-easy-open, and the tree\'s chrome is hidden in the stylesheet for Full too', () => {
    $('easyChip_panel-stock').click();
    expect(document.querySelector('.panel[data-easy-open]')).toBeNull();
    expect($('easyMore').hidden).toBe(true);
    // the rules are not scoped to Easy any more
    expect(CSS).toMatch(/\n\.cad-sidebar \.sidebar-branch-head,\n\.cad-sidebar \.sidebar-group-head \{ display: none; \}/);
    expect(CSS).toMatch(/\n\.cad-sidebar > \.sticky-actions \{ display: none; \}/);
    expect(CSS).toMatch(/:is\(\.sidebar-branch-body, \.sidebar-group\) > \.panel:not\(\[data-tab-open\]\) \{ display: none; \}/);
    expect(CSS).toMatch(/\n#easyView \{\n\s+display: block;/);
  });

  it('the tabs and the tree are one state: the open branch is the current tab; a tap on the hidden branch label, setSidebarTab and revealSidebarSection move the tabs', () => {
    expect(sidebarTabState().open).toEqual([easyViewState().tab]);
    $('sidebarTab_output').click();
    expect(easyViewState().tab).toBe('output');
    expect(sidebarTabState().open).toEqual(['output']);
    const out = SIDEBAR_TABS.find((t) => t.id === 'output');
    expect(shown()).toEqual([out.opens || branchSections(out)[0]]); // its declared opening panel (Resolution)
    setSidebarTab('surface');
    expect(easyViewState().tab).toBe('surface');
    expect(sidebarTabState().open).toEqual(['surface']);
    revealSidebarSection('panel-sculpt-bot');
    expect(easyViewState()).toMatchObject({ tab: 'shape', open: 'panel-sculpt-bot' });
    expect(shown()).toEqual(['panel-sculpt-bot']);
    expect(sidebarTabState().open).toEqual(['shape']);
  });

  it('Easy and Full share the tab and section (one UI): switching the mode keeps them', () => {
    openEasySection('panel-frame');
    setUiTier('easy');
    expect(easyViewState()).toMatchObject({ tab: 'board', open: 'panel-frame' });
    expect(document.querySelector('.panel[data-easy-open]').classList.contains('panel-frame')).toBe(true);
    setUiTier('full');
    expect(shown()).toEqual(['panel-frame']);
    expect(document.querySelector('.panel[data-easy-open]')).toBeNull();
  });

  it('a pinned section stays where it is pinned, shown whatever the tab (the pin survives)', () => {
    document.querySelector('.panel-stock .panel-pin').click();
    $('easyTab_output').click();
    expect($('sidebarPinned').querySelector('.panel-stock')).not.toBeNull();
    expect(CSS).not.toMatch(/#sidebarPinned > \.panel:not\(\[data-tab-open\]\)/);
  });
});

describe('Output opens on Resolution (Fred 2027-01-01)', () => {
  it('picking the Output tab shows Resolution, not View; its other sections stay one tap away', () => {
    $('easyTab_output').click();
    expect(shown()).toEqual(['panel-resolution']);
    expect([...$('easyChips').querySelectorAll('[role="tab"]')].map((b) => b.dataset.section)).toEqual(['panel-view', 'panel-export', 'panel-resolution']);
    $('easyChip_panel-view').click();
    expect(shown()).toEqual(['panel-view']);
    $('easyTab_board').click(); $('easyTab_output').click();
    expect(shown()).toEqual(['panel-resolution']);
  });
  it('the View panel has no Environment picker (it drove nothing)', () => {
    expect(document.getElementById('envMap')).toBeNull();
    expect(HTML).not.toMatch(/Arctic Snow/);
  });
});
