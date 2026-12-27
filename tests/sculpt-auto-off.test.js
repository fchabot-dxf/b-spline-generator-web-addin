/**
 * Owner 2026-12-26 (iPad, after Easy mode): "Sculpt never gets deactivated". Sculpt is only on while its panel is in view;
 * the old trigger watched only the panel body's own 'hidden' class, which Easy's sheet / chips / tabs / Easy|Full switch
 * and the Shape section's fold never set. ONE rule now: Sculpt turns off whenever its panel is no longer SHOWN to the user.
 * The real palette (header + sidebar) + the real stylesheets, through bindControls (main/ui-bindings.js).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { applyParam } from '../bspline-frame-builder/b-spline-gen/html/main/param-manager.js';
import { bindControls } from '../bspline-frame-builder/b-spline-gen/html/main/ui-bindings.js';
import { initSidebarTabs, toggleSidebarBranch } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { initEasyMode, setUiTier, _resetEasyModeForTests } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { initEasyView, openEasySection, openEasyTab, closeEasySheet, _resetEasyViewForTests } from '../bspline-frame-builder/b-spline-gen/html/main/easy-view.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const cut = (open, close) => { const a = HTML.indexOf(open); return HTML.slice(a, HTML.indexOf(close, a) + close.length); };
const PAGE = cut('<header class="cad-navbar">', '</header>') + cut('<aside class="cad-sidebar">', '</aside>');
const STYLES = ['base', 'layout-app'].map((n) => readFileSync(`bspline-frame-builder/styles/${n}.css`, 'utf8')).join('\n');
const $ = (id) => document.getElementById(id);
const tick = () => new Promise((r) => setTimeout(r, 0)); // a MutationObserver delivers in a microtask

async function boot() {
  localStorage.clear();
  _resetEasyModeForTests(); _resetEasyViewForTests();
  document.body.removeAttribute('data-ui-tier'); document.body.className = ''; // <body> outlives a test
  document.head.innerHTML = `<style>${STYLES}</style>`;
  document.body.innerHTML = PAGE;
  window.togglePanel = (h) => { h.classList.toggle('collapsed'); h.nextElementSibling.classList.toggle('hidden'); };
  initSidebarTabs();
  // Sculpt Top's panel body open, as the user has it while sculpting (Full)
  const body = document.querySelector('.panel-sculpt-top > .panel-body');
  P.activeSculptLayer = null;
  body.classList.remove('hidden');
  try { bindControls(null); } catch { /* the rest of the page is not here */ }
  applyParam('activeSculptLayer', 'top'); applyParam('sculptTopMode', 'draw'); // as the Draw tool's tap does (real applyParam)
}
const on = () => P.activeSculptLayer; // 'top' / 'bot', or null -- never the string 'null'
const panel = () => document.querySelector('.panel-sculpt-top');

describe('Sculpt turns off whenever its panel is no longer shown', () => {
  beforeEach(boot);

  it('control: the panel shown -> still on after a tick', async () => {
    await tick();
    expect(on()).toBe('top');
  });

  it('Full: folding the panel itself turns it off (the old trigger, kept)', async () => {
    panel().querySelector(':scope > .panel-body').classList.add('hidden');
    await tick();
    expect(on()).toBe(null);
  });

  it('Full: folding the Shape section (the category split) turns it off', async () => {
    toggleSidebarBranch('shape');
    await tick();
    expect(on()).toBe(null);
  });

  it('Easy: closing the sheet (its X) turns it off', async () => {
    initEasyMode(); initEasyView();
    setUiTier('easy');
    openEasySection('panel-sculpt-top');
    await tick();
    expect(on()).toBe('top'); // shown in the sheet: stays on
    $('easySheetClose').click();
    await tick();
    expect(on()).toBe(null);
  });

  it('Easy: opening another chip turns it off', async () => {
    initEasyMode(); initEasyView();
    setUiTier('easy');
    openEasySection('panel-sculpt-top');
    await tick();
    openEasySection('panel-sculpt-bot');
    await tick();
    expect(on()).toBe(null);
  });

  it('Easy: switching to another tab turns it off', async () => {
    initEasyMode(); initEasyView();
    setUiTier('easy');
    openEasySection('panel-sculpt-top');
    await tick();
    openEasyTab('output');
    await tick();
    expect(on()).toBe(null);
  });

  it('Easy -> Full with the Shape section folded turns it off; with it open it stays on', async () => {
    initEasyMode(); initEasyView();
    setUiTier('easy');
    openEasySection('panel-sculpt-top');
    await tick();
    setUiTier('full');
    await tick();
    expect(on()).toBe('top'); // Shape is open in Full: the panel is still shown
    setUiTier('easy');
    closeEasySheet();
    await tick();
    expect(on()).toBe(null);
  });

  it('Easy: Sculpt Bottom stays on while its own sheet is open, off when it closes', async () => {
    initEasyMode(); initEasyView();
    setUiTier('easy');
    applyParam('activeSculptLayer', 'bot');
    openEasySection('panel-sculpt-bot');
    await tick();
    expect(on()).toBe('bot');
    closeEasySheet();
    await tick();
    expect(on()).toBe(null);
  });
  describe('a press on a control outside the Sculpt panel turns it off (Fred 2026-12-27)', () => {
    const press = (el) => el.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    const addCanvas = () => { const a = document.createElement('div'); a.id = 'previewArea'; a.innerHTML = '<canvas id="previewCanvas"></canvas>'; document.body.appendChild(a); return a.firstChild; };

    it('another sidebar panel header, the top bar and the 2D/3D toggle turn it off', async () => {
      for (const sel of ['.panel-sculpt-bot > .panel-header', '.cad-navbar button', '.cad-sidebar .sidebar-branch-head']) {
        await boot();
        const el = document.querySelector(sel);
        expect(el, sel).toBeTruthy();
        press(el);
        expect(on(), sel).toBe(null);
      }
    });

    it('the pressed control still gets its normal click (not swallowed)', async () => {
      const el = document.querySelector('.cad-navbar button');
      const click = vi.fn(); el.addEventListener('click', click);
      press(el); el.click();
      expect(on()).toBe(null);
      expect(click).toHaveBeenCalledTimes(1);
    });

    it('a Sculpt tool button, the panel body and the 3D canvas keep it on', () => {
      const cv = addCanvas();
      for (const el of [$('btnToolTopSmooth'), document.querySelector('.panel-sculpt-top > .panel-body'), cv]) {
        press(el);
        expect(on()).toBe('top');
      }
    });

    it('turning it off also clears the tool button highlight', () => {
      expect($('btnToolTopDraw').classList.contains('active')).toBe(true);
      press(document.querySelector('.cad-navbar button'));
      expect($('btnToolTopDraw').classList.contains('active')).toBe(false);
    });
  });
});
