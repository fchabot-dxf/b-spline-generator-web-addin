/**
 * F35 item 26 -- the main sidebar drag-resizes on desktop (declared min/max, persisted per viewer), its button/icon
 * grids gain columns with the width (one declared cell min, CSS auto-fit), and (owner 2026-12-21) the drag sets its
 * column count: 1-4 columns of SIDEBAR_COLUMN_PX, a release snapping to whole columns (main/multi-column.js; its
 * packing is tests/multi-column.test.js). Declarations: SIDEBAR_LAYOUT + SIDEBAR_COLUMNS (main/sidebar-layout.js).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { SIDEBAR_LAYOUT, SIDEBAR_COLUMNS, SIDEBAR_COLUMN_PX, sidebarBounds, initSidebarLayout, EASY_SHEET_LAYOUT } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-layout.js';
import { columnSnaps } from '../bspline-frame-builder/b-spline-gen/html/main/multi-column.js';
import { makeSplitter } from '../bspline-frame-builder/b-spline-gen/html/editor/splitter.js';

const ROOT = 'bspline-frame-builder/';
const html = readFileSync(ROOT + 'b-spline-gen/html/bspline_gen_palette.html', 'utf-8');
const css = readFileSync(ROOT + 'styles/layout-app.css', 'utf-8');
const baseCss = readFileSync(ROOT + 'styles/base.css', 'utf-8');

function stubMedia(phone) {
  window.matchMedia = vi.fn(() => ({ matches: phone, addEventListener: () => {}, removeEventListener: () => {} }));
}

describe('F35 item 26: the declaration', () => {
  it('min/max bound the drag; the 3D view always keeps its declared room', () => {
    expect(sidebarBounds(1600)).toEqual({ min: SIDEBAR_LAYOUT.minPx, max: SIDEBAR_LAYOUT.maxPx });
    expect(sidebarBounds(800).max).toBe(800 - SIDEBAR_LAYOUT.keepViewportPx);
    expect(sidebarBounds(300).max).toBe(SIDEBAR_LAYOUT.minPx); // never a max below the min
  });
  it('one column = today\'s default width; the widest = 4 columns; the snap is on', () => {
    expect(SIDEBAR_COLUMN_PX).toBe(260);
    expect(SIDEBAR_LAYOUT.defaultPx).toBe(SIDEBAR_COLUMN_PX);
    expect(SIDEBAR_COLUMNS.columnPx).toBe(SIDEBAR_COLUMN_PX);
    expect(SIDEBAR_COLUMNS.maxColumns).toBe(4);
    expect(SIDEBAR_LAYOUT.maxPx).toBe(4 * SIDEBAR_COLUMN_PX);
    expect(SIDEBAR_COLUMNS.snap).toBe(true);
  });
  it('the handle tells the drag (columns) and the tap', () => {
    expect(SIDEBAR_LAYOUT.handleTitle).toMatch(/Drag.*columns.*Click/);
  });
  it('the side is the stylesheet\'s (one declaration, two readers): the 3D view, the handle, then the sidebar -- desktop and Easy alike', () => {
    // the declaration sits on the grid itself (its var(--cad-sidebar-width) resolves there, so Easy's width reaches the track)
    const rootAt = css.indexOf('.cad-main-content {\n    display: grid;');
    const root = css.slice(rootAt, css.indexOf('\n}', rootAt));
    const v = (n) => Number(new RegExp(`${n}: (\\d+);`).exec(root)?.[1]);
    const order = [['viewport', v('--cad-viewport-column')], ['resizer', v('--cad-resizer-column')], ['sidebar', v('--cad-sidebar-column')]]
      .sort((a, b) => a[1] - b[1]).map((x) => x[0]);
    expect(order).toEqual(SIDEBAR_LAYOUT.side === 'right' ? ['viewport', 'resizer', 'sidebar'] : ['sidebar', 'resizer', 'viewport']);
    expect(root).toMatch(/--cad-main-columns: minmax\(0, 1fr\) auto var\(--cad-sidebar-width\);/);
    for (const [sel, n] of [['.cad-sidebar', 'sidebar'], ['.cad-resizer', 'resizer'], ['.cad-viewport', 'viewport']]) {
      expect(css, sel).toMatch(new RegExp(`\\n\\${sel} \\{\\s*grid-column: var\\(--cad-${n}-column\\);`));
    }
    // Easy (main/easy-mode.js) keeps the same order: it changes only the width, never a column
    const easy = css.slice(css.indexOf('EASY MODE'));
    expect(easy).toContain('body[data-ui-tier="easy"] .cad-main-content { --cad-sidebar-width: var(--easy-sheet-w); }');
    const desktopEasy = easy.slice(0, easy.indexOf('@media (max-width: 900px) and (orientation: portrait)'));
    expect(desktopEasy).not.toMatch(/\.cad-main-content > \.cad-(sidebar|viewport) \{[^}]*grid-column/);
  });
  it('the default is the CSS default (one number, two readers)', () => {
    expect(css).toContain(`--cad-sidebar-width: ${SIDEBAR_LAYOUT.defaultPx}px;`);
  });
});

describe('F35 item 26: the splitter persists per viewer when asked', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  const mk = (storage) => {
    const handle = document.createElement('div');
    return makeSplitter(document.createElement('div'), {
      handle, axis: 'width', computeRawSize: (x) => x, snaps: () => [{ name: 'a', px: 100 }],
      min: () => 50, max: () => 900, storageKey: 'k', ...(storage ? { storage } : {}), applySize: () => {}, readSize: () => 0,
    });
  };
  it("storage 'local' -> localStorage (survives the session)", () => {
    mk('local').setSize(321);
    expect(localStorage.getItem('k')).toBe('321');
    expect(sessionStorage.getItem('k')).toBeNull();
  });
  it('default stays sessionStorage (the phone splitters, "per session")', () => {
    mk().setSize(222);
    expect(sessionStorage.getItem('k')).toBe('222');
    expect(localStorage.getItem('k')).toBeNull();
  });
});

describe('F35 item 26: initSidebarLayout', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('style');
    document.body.innerHTML = '<main><aside class="cad-sidebar"><div class="cad-sidebar-sections"></div></aside><div id="resizer"></div></main>';
    // the module's synthetic 'resize' (it re-fits the 3D view) -- happy-dom leaves isTrusted unset, so the splitter's
    // own trusted-only guard cannot tell it apart and would recurse; the browser can (proved live)
    vi.spyOn(window, 'dispatchEvent').mockImplementation(() => true);
  });
  const sidebar = () => document.querySelector('.cad-sidebar');
  const width = () => document.documentElement.style.getPropertyValue('--cad-sidebar-width');
  const cols = () => document.querySelector('.cad-sidebar-sections').getAttribute('data-mc-columns');
  // happy-dom lays nothing out: the sidebar's box is the width the splitter set
  const boxFollowsWidth = () => { sidebar().getBoundingClientRect = () => ({ width: parseFloat(width()) || 0, height: 600, top: 0, left: 0, right: parseFloat(width()) || 0, bottom: 600 }); };

  it("desktop, a viewer's saved width comes back as whole columns (an old free width settles on the nearest)", () => {
    stubMedia(false);
    localStorage.setItem(SIDEBAR_LAYOUT.storageKey, '572');
    boxFollowsWidth();
    initSidebarLayout();
    expect(width()).toBe('520px');
    expect(cols()).toBeNull(); // flow off (Fred 2027-01-01, "make panel take the whole width"): the one open panel fills the width
    expect(SIDEBAR_COLUMNS.flow).toBe(false);
    expect(sidebar().classList.contains('sidebar-desktop')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--sidebar-cell-min')).toBe(`${SIDEBAR_LAYOUT.cellMinPx}px`);
    expect(document.getElementById('resizer').title).toBe(SIDEBAR_LAYOUT.handleTitle);
  });
  it('the sidebar is on the RIGHT (Fred 2026-12-26): its handle on its left edge, so a drag to the LEFT widens it, one column at a time', () => {
    expect(SIDEBAR_LAYOUT.side).toBe('right');
    stubMedia(false);
    boxFollowsWidth();
    initSidebarLayout();
    expect(width()).toBe(`${SIDEBAR_LAYOUT.defaultPx}px`);
    const press = (node, type, x) => node.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, clientX: x, clientY: 300 }));
    // (this block swallows window.dispatchEvent: the moves bubble up to the window's listeners from the page)
    const h = document.getElementById('resizer');
    press(h, 'pointerdown', 1135);
    press(document.body, 'pointermove', 1000);
    press(document.body, 'pointermove', 870);
    press(document.body, 'pointerup', 870); // 265 px left: two columns
    expect(width()).toBe(`${2 * SIDEBAR_COLUMN_PX}px`);
    expect(localStorage.getItem(SIDEBAR_LAYOUT.storageKey)).toBe(String(2 * SIDEBAR_COLUMN_PX)); // the same saved width, as before
    press(h, 'pointerdown', 870);
    press(document.body, 'pointermove', 1000);
    press(document.body, 'pointermove', 1135);
    press(document.body, 'pointerup', 1135); // back right: one column
    expect(width()).toBe(`${SIDEBAR_COLUMN_PX}px`);
  });
  it('Easy (desktop): the same handle drags the Easy sheet the same way, remembered apart; Full keeps its own width (coordinator 2026-12-26)', () => {
    stubMedia(false);
    boxFollowsWidth();
    initSidebarLayout();
    const E = EASY_SHEET_LAYOUT;
    expect(E.defaultPx).toBe(440);
    expect(css).toContain(`--easy-sheet-w: ${E.defaultPx}px;`); // one number, two readers
    const sheet = () => document.documentElement.style.getPropertyValue(E.cssVar);
    const press = (node, type, x) => node.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 8, pointerType: 'mouse', button: 0, clientX: x, clientY: 300 }));
    const h = document.getElementById('resizer');
    document.body.dataset.uiTier = 'easy';
    press(h, 'pointerdown', 900); press(document.body, 'pointermove', 850); press(document.body, 'pointermove', 800); press(document.body, 'pointerup', 800);
    expect(sheet()).toBe(`${E.defaultPx + 100}px`); // 100 px left = 100 px wider
    expect(localStorage.getItem(E.storageKey)).toBe(String(E.defaultPx + 100));
    expect(width()).toBe(`${SIDEBAR_LAYOUT.defaultPx}px`); // Full's width untouched
    expect(localStorage.getItem(SIDEBAR_LAYOUT.storageKey)).toBeNull();
    // never narrower than the five tabs need
    press(h, 'pointerdown', 800); press(document.body, 'pointermove', 1000); press(document.body, 'pointermove', 1300); press(document.body, 'pointerup', 1300);
    expect(sheet()).toBe(`${E.minPx}px`);
    // Full: the handle drags the sidebar again, the sheet's width stays remembered
    document.body.dataset.uiTier = 'full';
    press(h, 'pointerdown', 1135); press(document.body, 'pointermove', 1000); press(document.body, 'pointermove', 870); press(document.body, 'pointerup', 870);
    expect(width()).toBe(`${2 * SIDEBAR_COLUMN_PX}px`);
    expect(sheet()).toBe(`${E.minPx}px`);
    delete document.body.dataset.uiTier;
  });
  it('the handle shows in Easy on the desktop (hidden only on a phone, where the sheet sits under the view)', () => {
    const easy = css.slice(css.indexOf('EASY MODE'));
    const phoneAt = easy.indexOf('@media (max-width: 900px) and (orientation: portrait)');
    expect(easy.slice(0, phoneAt)).not.toMatch(/\.cad-resizer \{ display: none/);
    expect(easy.slice(phoneAt, easy.indexOf('\n}', phoneAt))).toMatch(/body\[data-ui-tier="easy"\] \.cad-main-content > \.cad-resizer \{ display: none !important; \}/);
  });
  it('a fresh viewer gets the default, one column (no CSS columns at all)', () => {
    stubMedia(false);
    boxFollowsWidth();
    initSidebarLayout();
    expect(width()).toBe(`${SIDEBAR_LAYOUT.defaultPx}px`);
    expect(cols()).toBeNull();
  });
  it('a saved width is clamped to the declared max, then settles on the most whole columns that fit', () => {
    stubMedia(false);
    localStorage.setItem(SIDEBAR_LAYOUT.storageKey, '5000');
    boxFollowsWidth();
    initSidebarLayout();
    const fit = columnSnaps(sidebarBounds(window.innerWidth).max, SIDEBAR_COLUMNS);
    expect(width()).toBe(`${fit[fit.length - 1].px}px`);
  });
  it('phones: untouched (mobile-resizer.js owns the handle there), one column, no desktop grids', () => {
    stubMedia(true);
    localStorage.setItem(SIDEBAR_LAYOUT.storageKey, '572');
    initSidebarLayout();
    expect(width()).toBe('');
    expect(sidebar().className).toBe('cad-sidebar');
    expect(cols()).toBeNull();
    expect(document.getElementById('resizer').hasAttribute('title')).toBe(false);
  });
});

describe('F35 item 26: the page and the CSS read the declaration', () => {
  const aside = html.slice(html.indexOf('<aside class="cad-sidebar">'), html.indexOf('<div class="cad-resizer" id="resizer">'));
  it('every sidebar section sits inside .cad-sidebar-sections (the column container); the pinned actions outside', () => {
    const sections = aside.slice(aside.indexOf('<div class="cad-sidebar-sections">'));
    expect(aside.indexOf('class="sticky-actions"')).toBeLessThan(aside.indexOf('<div class="cad-sidebar-sections">'));
    expect((aside.match(/class="panel /g) || []).length).toBe((sections.match(/class="panel /g) || []).length);
  });
  it('the old inline desktop drag is gone (one drag, the declared one), and the tool groups carry no fixed 2-column style', () => {
    expect(html).not.toMatch(/Resizer Compatibility logic/);
    expect(html).not.toMatch(/cad-tool-group" style=/);
  });
  it('the columns never split a section; grids auto-fit the declared cell; both desktop-scoped', () => {
    expect(css).toMatch(/\[data-mc-columns\]\s*\{[^}]*column-count:\s*var\(--mc-columns\)/);
    expect(css).toMatch(/\[data-mc-columns\] \[data-mc-start\]\s*\{[^}]*break-before:\s*column/);
    // the tree (phase 5): a section sits inside its branch, at any depth; a branch head never ends a column
    expect(css).toMatch(/\.cad-sidebar-sections \.panel\s*\{[^}]*break-inside:\s*avoid/);
    expect(css).toMatch(/\.sidebar-branch-head\s*\{[^}]*break-after:\s*avoid/);
  });
  it('a tool group is 1, 2 or 4 per row, never 3 + 1: the cell switches between 25% / 50% / 100% at 4 / 2 declared cells', () => {
    const rule = css.slice(css.indexOf('.cad-sidebar.sidebar-desktop .cad-tool-group {'));
    const body = rule.slice(0, rule.indexOf('}'));
    expect(body).toContain('clamp(calc(25% - 2px), calc((4 * var(--sidebar-cell-min) + 6px - 100%) * 999), calc(50% - 2px))');
    expect(body).toContain('calc((2 * var(--sidebar-cell-min) + 2px - 100%) * 999)');
    expect(body).toMatch(/min\(100%, max\(/);
    expect(body).toContain('repeat(auto-fit, minmax(var(--tool-cell), 1fr))');
  });
  it('a slider never sets its row minimum (width 0 + flex 1): the paired Offset X | Y rows fit the default width', () => {
    const rule = baseCss.slice(baseCss.indexOf('input[type="range"].cad-slider {'));
    expect(rule.slice(0, rule.indexOf('}'))).toMatch(/flex: 1;[\s\S]*width: 0;/);
  });
});
