/**
 * Fred 2026-12-20: (1) "pull constrained sketch from Fusion doesn't need to be there in Chrome" -- the header's From Fusion and
 * the Projects window's twin show in Fusion mode only, by the ONE class (.fusion-only, body.fusion-mode); (2) a Full screen
 * header button for Android + Windows (main/fullscreen-button.js), only where document.fullscreenEnabled, never in the Fusion
 * palette (.web-only); (3) the Settings checkbox rows sit box-beside-label (the global `label { flex-direction: column }` won).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PM_TOOLBAR, renderPmToolbar } from '../bspline-frame-builder/b-spline-gen/html/main/pm-toolbar.js';
import { renderDeviceSettings } from '../bspline-frame-builder/b-spline-gen/html/core/device-settings.js';
import { bindFullscreenButton, FULLSCREEN_FACES } from '../bspline-frame-builder/b-spline-gen/html/main/fullscreen-button.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const LAYOUT = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
const BASE = readFileSync('bspline-frame-builder/styles/base.css', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '').replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');

describe('From Fusion shows in Fusion mode only (header + Projects window)', () => {
  // (the page's computed cascade is not reliable in the test DOM: assert the declared class on the real elements + the ONE CSS rule pair)
  it('the one switch: .fusion-only is display:none unless body.fusion-mode, and sets no display value of its own', () => {
    expect(LAYOUT).toMatch(/body:not\(\.fusion-mode\) \.fusion-only \{ display: none !important; \}/);
    expect(LAYOUT).not.toMatch(/body\.fusion-mode \.send-menu-wrap/); // the old per-element pair is gone
  });
  it('the header button carries the class', () => {
    document.body.innerHTML = BODY;
    expect(document.getElementById('btnPullFromFusion').classList.contains('fusion-only')).toBe(true);
  });
  it('the Projects window twin is declared fusionOnly and rendered with the class (only it)', () => {
    expect(PM_TOOLBAR.find((x) => x.id === 'fmBtnPullFromFusion').fusionOnly).toBe(true);
    expect(PM_TOOLBAR.filter((x) => x.fusionOnly).length).toBe(1);
    document.body.innerHTML = '<div id="bar"></div>';
    renderPmToolbar(document.getElementById('bar'));
    expect(document.getElementById('fmBtnPullFromFusion').classList.contains('fusion-only')).toBe(true);
    expect(document.getElementById('fmBtnSave').classList.contains('fusion-only')).toBe(false);
  });
  it('the Send menu uses the same class (no second Fusion-mode mechanism)', () => {
    document.body.innerHTML = BODY;
    expect(document.querySelector('.send-menu-wrap').classList.contains('fusion-only')).toBe(true);
  });
});

describe('the Full screen header button', () => {
  const fakeDoc = ({ enabled = true, full = null } = {}) => {
    const d = new EventTarget();
    Object.assign(d, { fullscreenEnabled: enabled, fullscreenElement: full,
      exitFullscreen: vi.fn(() => Promise.resolve()), documentElement: { requestFullscreen: vi.fn(() => Promise.resolve()) } });
    return d;
  };
  const mkBtn = () => { document.body.innerHTML = '<div><button id="btnFullscreen" title="Full screen"><span></span></button></div>'; return document.getElementById('btnFullscreen'); };

  it('is in the real header, before Settings, web-only', () => {
    document.body.innerHTML = BODY;
    const b = document.getElementById('btnFullscreen');
    expect(b.classList.contains('web-only')).toBe(true);
    expect(b.nextElementSibling.id).toBe('settings-btn');
    expect(b.classList.contains('cad-nav-phone-hidden')).toBe(false); // Android phones are the main target
    // the ONE Fusion-mode hide rule: .web-only, its selector list may also name what a client draws with no class of ours
    // (esp-home: Settings' "Connect (Bluetooth)", #espPanelConnect .esp-connect-alt)
    expect(LAYOUT).toMatch(/body\.fusion-mode \.web-only(?:,\s*[^{]+)? \{ display: none !important; \}/);
    expect(LAYOUT.match(/body\.fusion-mode \.web-only/g)).toHaveLength(1);
  });
  it('is removed where document.fullscreenEnabled is false (iPhone Safari)', () => {
    const b = mkBtn();
    expect(bindFullscreenButton(b, fakeDoc({ enabled: false }))).toBe(false);
    expect(document.getElementById('btnFullscreen')).toBeNull();
  });
  it('a click enters full screen on the page element, and exits when already full', () => {
    const d = fakeDoc();
    const b = mkBtn(); bindFullscreenButton(b, d);
    b.click();
    expect(d.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(d.exitFullscreen).not.toHaveBeenCalled();
    d.fullscreenElement = {}; d.dispatchEvent(new Event('fullscreenchange'));
    b.click();
    expect(d.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(d.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
  });
  it('the icon and title follow fullscreenchange (Esc / back gesture too)', () => {
    const d = fakeDoc();
    const b = mkBtn(); bindFullscreenButton(b, d);
    expect(b.title).toBe('Full screen');
    expect(b.querySelector('path').getAttribute('d')).toBe('M4 9V4h5');
    d.fullscreenElement = {}; d.dispatchEvent(new Event('fullscreenchange'));
    expect(b.title).toBe('Exit full screen');
    expect(b.querySelector('path').getAttribute('d')).toBe('M9 4v5H4');
    d.fullscreenElement = null; d.dispatchEvent(new Event('fullscreenchange'));
    expect(b.title).toBe('Full screen');
    expect(b.querySelector('path').getAttribute('d')).toBe('M4 9V4h5');
    expect(FULLSCREEN_FACES.enter.icon).not.toBe(FULLSCREEN_FACES.exit.icon);
  });
});

describe('Settings checkbox rows are a row (box beside label)', () => {
  it('one rule in base.css makes a checkbox label in #settings-panel a row, left-aligned, >= 28 px', () => {
    const m = BASE.match(/#settings-panel label:has\(> input\[type="checkbox"\]\) \{([^}]*)\}/);
    expect(m).not.toBeNull();
    expect(m[1]).toMatch(/flex-direction:\s*row/);
    expect(m[1]).toMatch(/align-items:\s*center/);
    expect(m[1]).toMatch(/min-height:\s*28px/);
  });
  it('the four switch rows are checkbox-first labels in the Settings window', () => {
    document.body.innerHTML = BODY;
    renderDeviceSettings(document);   // the first two rows are painted from core/device-settings.js into their shells
    for (const id of ['hapticEnabled', 'jobTimelineEnabled', 'espPanelEnabled', 'gamepadEnabled']) {
      const c = document.getElementById(id);
      expect(c.parentElement.matches('#settings-panel label'), id).toBe(true);
      expect(c.parentElement.firstElementChild).toBe(c);
    }
  });
});
