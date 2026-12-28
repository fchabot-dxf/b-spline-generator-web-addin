/**
 * Settings modal TABS (Fred 2026-12-20): General | Devices | Fusion | Help. SETTINGS_TABS declares which row (the
 * .cad-panel-section ids) sits in which tab; mountSettingsTabs moves them and renders the one tab strip. Markup checks
 * read the REAL palette; behaviour runs on that real modal markup.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderDeviceSettings } from '../bspline-frame-builder/b-spline-gen/html/core/device-settings.js';
import { SETTINGS_TABS, SETTINGS_TAB_KEY, mountSettingsTabs, savedSettingsTab } from '../bspline-frame-builder/b-spline-gen/html/main/settings-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const MODAL = BODY.slice(BODY.indexOf('<div id="settings-panel-overlay"'), BODY.indexOf('<!-- SVG Editor Modal'));
const realRowIds = () => {
  const d = new DOMParser().parseFromString(`<!doctype html><html><body>${MODAL}</body></html>`, 'text/html');
  return [...d.querySelectorAll('#settings-panel .cad-modal-body > .cad-panel-section')].map((r) => r.id);
};
const mount = () => { document.body.innerHTML = MODAL; renderDeviceSettings(document); return mountSettingsTabs(document); };
const buttons = () => [...document.querySelectorAll('#settingsTabs .ui-tab')];
const paneOf = (id) => document.getElementById(id).closest('[data-settings-pane]')?.dataset.settingsPane;

beforeEach(() => { localStorage.clear(); document.body.className = ''; });

describe('the declaration against the real markup', () => {
  it('every row in the modal has an id and sits in exactly one tab; every declared row exists', () => {
    const real = realRowIds();
    expect(real.length).toBeGreaterThanOrEqual(11);
    for (const id of real) { expect(id, 'row without id').not.toBe(''); expect(SETTINGS_TABS.filter((t) => t.rows.includes(id)).length, id).toBe(1); }
    for (const t of SETTINGS_TABS) for (const id of t.rows) expect(real, id).toContain(id);
  });
  it('four short tabs: General, Devices, Fusion, Help', () => {
    expect(SETTINGS_TABS.map((t) => t.label)).toEqual(['General', 'Devices', 'Fusion', 'Help']);
  });
});

describe('the strip and the panes', () => {
  it('the strip is rendered from the declared table, with the shared tab-strip classes', () => {
    mount();
    expect(buttons().map((b) => b.dataset.tab)).toEqual(SETTINGS_TABS.map((t) => t.id));
    expect(buttons().map((b) => b.textContent)).toEqual(SETTINGS_TABS.map((t) => t.label));
    expect(document.getElementById('settingsTabs').classList.contains('ui-tab-strip')).toBe(true);
  });
  it('each row is moved into its tab pane, controls keep their ids', () => {
    mount();
    for (const t of SETTINGS_TABS) for (const id of t.rows) expect(paneOf(id), id).toBe(t.id);
    for (const id of ['undo-limit', 'hapticEnabled', 'jobTimelineEnabled', 'thickenYellowOffset', 'espPanelEnabled', 'gamepadEnabled', 'btnCopyLog', 'editPasswordInput', 'build-badge', 'addinInstallLinks', 'btnClearFusionDesign']) {
      expect(document.getElementById(id), id).not.toBeNull();
    }
  });
  it('first open is General; only the active pane is shown', () => {
    const m = mount();
    expect(m.current()).toBe('general');
    expect([...document.querySelectorAll('.settings-pane')].filter((p) => !p.hidden).map((p) => p.dataset.settingsPane)).toEqual(['general']);
    expect(document.querySelector('#settingsTabs .ui-tab.active').dataset.tab).toBe('general');
  });
});

describe('the last tab is remembered', () => {
  it('picking a tab saves it under one key and the next mount opens it', () => {
    mount();
    document.getElementById('settingsTab_help').click();
    expect(localStorage.getItem(SETTINGS_TAB_KEY)).toBe('help');
    const m = mount();
    expect(m.current()).toBe('help');
    expect(document.querySelector('.settings-pane[data-settings-pane="help"]').hidden).toBe(false);
  });
  it('an unknown saved value falls back to General', () => {
    localStorage.setItem(SETTINGS_TAB_KEY, 'gone');
    expect(savedSettingsTab()).toBe('general');
  });
});

describe('a tab with nothing to show is hidden', () => {
  it('the Fusion tab loses its button when both of its rows are hidden, and its pane is never left active', () => {
    localStorage.setItem(SETTINGS_TAB_KEY, 'fusion');
    const m = mount();
    expect(document.getElementById('settingsTab_fusion').hidden).toBe(false);
    document.getElementById('addinInstallSection').style.display = 'none'; // the browser's row hidden (Fusion mode does this)
    document.getElementById('settingsSendCentrelinesRow').style.display = 'none';
    m.refresh();
    expect(document.getElementById('settingsTab_fusion').hidden).toBe(true);
    expect(m.current()).toBe('general');
  });
  it('a .fusion-only row counts as hidden outside Fusion mode', () => {
    document.body.innerHTML = MODAL;
    document.getElementById('addinInstallSection').classList.add('fusion-only');
    document.getElementById('clearFusionSection').style.display = '';
    document.getElementById('clearFusionSection').classList.add('fusion-only');
    document.getElementById('settingsSendCentrelinesRow').classList.add('fusion-only');
    const m = mountSettingsTabs(document);
    expect(document.getElementById('settingsTab_fusion').hidden).toBe(true);
    document.body.classList.add('fusion-mode');
    m.refresh();
    expect(document.getElementById('settingsTab_fusion').hidden).toBe(false);
  });
});

describe('the pane layout (CSS)', () => {
  const CSS = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
  it('sections in a pane are spaced, and every pane shares one grid cell so the modal keeps one height across tabs', () => {
    expect(CSS).toMatch(/\.settings-pane > \.cad-panel-section \+ \.cad-panel-section \{ margin-top: 14px; \}/);
    expect(CSS).toMatch(/\.settings-pane \{ grid-area: 1 \/ 1;/);
    expect(CSS).toMatch(/\.settings-pane\[hidden\] \{ display: block; visibility: hidden; \}/);
  });
});
