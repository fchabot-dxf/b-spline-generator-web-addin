/**
 * The ESP Panel integration, v1 (Fred's ESP32-S3 touch board as a second screen; API: esp32-lab panel/INTEGRATING.md,
 * the client vendored unchanged in main/esp-panel-vendor/). Everything is opt-in: the Settings switch "Connect ESP
 * panel" (default off) is the only thing that loads while off. The board is never linked here: the vendored client runs
 * against a fake WebSocket that answers like the device (SPEC 4.1 hello, 4.5 events).
 *
 * The sidebar and Settings markup are the palette's own (bspline_gen_palette.html), not hand-built DOM.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { initSidebarTabs, SIDEBAR_TABS as SIDEBAR_TABS_, tabOfSection } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { syncPair } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';
import { attachFormula } from '../bspline-frame-builder/b-spline-gen/html/core/formula-field.js';
import { syncFlattenBandUI } from '../bspline-frame-builder/b-spline-gen/html/main/flatten-band-ui.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { MOBILE_MAX_PX } from '../bspline-frame-builder/b-spline-gen/html/editor/breakpoints.js';
import {
  sectionControls, sectionItems, readControl, writeControl, loadOverrides, saveOverrides, setControlHidden, setControlLabel, moveControl,
  ESP_PANEL_OVERRIDES_KEY, CONTROL_WIDGETS, setRuleTarget, setPinned, setHome, moveHome, setHideInApp,
} from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-items.js';
import {
  startEspPanel, stopEspPanel, resolveEspPanelRole, ESP_PANEL_ROLE_KEY, ESP_PANEL_SKIN, sectionSkin, ESP_PANEL_APP, PREVIEW_IMAGE_ID, PREVIEW_DEBOUNCE_MS,
  PREVIEW_ZOOM_ACTION, PREVIEW_ZOOM_BUTTONS,
} from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel.js';
import { standingPose, poseAxes, BOARD_ZOOM_STEP, BOARD_TURN_STEP_DEG } from '../bspline-frame-builder/b-spline-gen/html/core/preview/board-camera.js';
import { bindEspPanelSwitch } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-switch.js';
import { mountPanelProfile } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-vendor/panelProfile.js';
import { notoEmojify } from '../bspline-frame-builder/b-spline-gen/html/core/noto-emoji.js';
import { ESP_PANEL_ENABLED_KEY } from '../bspline-frame-builder/b-spline-gen/html/core/esp-panel-enabled.js';

const APP = 'bspline-frame-builder/b-spline-gen/html';
const HTML = readFileSync(`${APP}/bspline_gen_palette.html`, 'utf8');
const SIDEBAR = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>', HTML.indexOf('<aside class="cad-sidebar">')) + 8);
const SETTINGS = HTML.slice(HTML.indexOf('<div id="settings-panel-overlay"'), HTML.indexOf('<!-- SVG Editor Modal'));
// the palette's stylesheets in its order: the shared files, then its own <style> blocks
const CSS = [...['base', 'layout-app', 'editor'].map((n) => readFileSync(`bspline-frame-builder/styles/${n}.css`, 'utf8')),
  ...[...HTML.slice(0, HTML.indexOf('<body')).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1])].join('\n');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>'));

const $ = (id) => document.getElementById(id);
const MENU = 'esp.menu';
/** A layout's menu page (outside the editor: the board's one page). */
const secPage = (layout) => layout.pages.find((p) => p.id === MENU);
const panel = (key) => document.querySelector(`.cad-sidebar .panel.${key}`);
const open = (key) => { // what the palette's own togglePanel does to open a section (_setPanelOpen)
  const p = panel(key);
  p.querySelector(':scope > .panel-header').classList.remove('collapsed');
  p.querySelector(':scope > .panel-body').classList.remove('hidden');
  return p;
};
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
/** Wait (up to 5 s, so a loaded machine cannot flake it) until the fake link is up. */
const linked = async (s) => { for (let i = 0; i < 250 && s.status.state !== 'linked'; i++) await tick(20); await tick(0); };
/** A window-ish matchMedia for a viewport `w` px wide with a fine pointer (the app's queries: editor/breakpoints.js). */
const mediaAt = (w) => (q) => ({
  matches: q.split(',').some((part) => { const m = part.match(/max-width:\s*(\d+)px/); return !!m && !/pointer:\s*coarse/.test(part) && w <= Number(m[1]); }),
  addEventListener() {}, removeEventListener() {},
});

/** Walk the board's menu to a section: home > its branch > it. */
const toSection = async (board, key) => {
  board.event({ id: 'esp.menu.root', kind: 'select', row: tabOfSection(key) });
  await tick(60);
  board.event({ id: 'esp.menu.sections', kind: 'select', row: key });
  await tick(60);
};
/** A fake board on a fake WebSocket: answers the app's hello like the device, records what the app sends. */
function fakeBoard() {
  const board = { sent: [], socket: null };
  class FakeWS {
    constructor(url) { this.url = url; board.socket = this; setTimeout(() => this.onopen?.(), 0); }
    send(data) {
      if (typeof data !== 'string') { board.sent.push({ t: '_binary', bytes: data.length }); return; }
      for (const line of data.split('\n').filter(Boolean)) {
        const m = JSON.parse(line);
        board.sent.push(m);
        if (m.t === 'hello') setTimeout(() => this.onmessage?.({ data: JSON.stringify({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, max: 65536 }) }), 0);
      }
    }
    close() { setTimeout(() => this.onclose?.(), 0); }
  }
  board.WS = FakeWS;
  board.layouts = () => board.sent.filter((m) => m.t === 'layout');
  board.lastLayout = () => board.layouts().at(-1);
  board.event = (ev) => board.socket.onmessage({ data: JSON.stringify({ t: 'event', rev: board.lastLayout().rev, ...ev }) });
  return board;
}

beforeEach(() => {
  localStorage.clear();
  window.togglePanel = vi.fn();
  document.body.innerHTML = SIDEBAR + SETTINGS;
  initSidebarTabs();
});
afterEach(() => { stopEspPanel(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('(a) a sidebar section -> board items, generated from its real controls', () => {
  it('Terrain Shape: a range + number pair is ONE slider with the range\'s min/max/step; checkbox -> toggle; select -> its options; a bare number -> number', () => {
    const items = sectionItems(open('panel-skeleton'), 'panel-skeleton', null);
    const by = Object.fromEntries(items.map((it) => [it.id, it]));
    expect(by.peakShape).toMatchObject({ type: 'slider', bind: 'peakShape', label: 'Peak Shape', min: 0.3, max: 5, step: 0.05, decimals: 2 });
    expect(by.macroScale).toMatchObject({ type: 'slider', label: 'Region Scale', min: 0.05, max: 2, step: 0.05 });
    expect(items.some((it) => it.id === 'peakShapeSlider' || it.id === 'macroSlider')).toBe(false); // the pair is one item
    expect(by.shapeFlat).toMatchObject({ type: 'toggle', bind: 'shapeFlat', label: 'Flat (no hills)' });
    expect(by.symmetry).toMatchObject({ type: 'select', label: 'Symmetry' });
    expect(by.symmetry.options).toEqual([
      { id: 'none', label: 'None' }, { id: 'x', label: 'Mirror X' }, { id: 'y', label: 'Mirror Y' }, { id: 'radial', label: 'Mirror X & Y (quadrant)' },
    ]);
    expect(by.seedOffsetX).toMatchObject({ type: 'number', label: 'Pan X', step: 0.05, decimals: 2 });
    // page order, as the sidebar shows them
    const ids = items.map((it) => it.id);
    expect(ids.indexOf('shapeFlat')).toBeLessThan(ids.indexOf('peakShape'));
    expect(ids.indexOf('peakShape')).toBeLessThan(ids.indexOf('symmetry'));
  });

  it('a number field switched to text by the formula binder still pairs with its range', () => {
    attachFormula($('peakShape'), []);
    expect($('peakShape').type).toBe('text');
    const it = sectionItems(open('panel-skeleton'), 'panel-skeleton', null).find((x) => x.id === 'peakShape');
    expect(it).toMatchObject({ type: 'slider', min: 0.3, max: 5 });
  });

  it('rows the page hides are left out, and come with the page (the Flatten band\'s real sync)', () => {
    const p = open('panel-band');
    P.bandEnabled = false;
    syncFlattenBandUI({}, document);
    const off = sectionItems(p, 'panel-band', null).map((it) => it.id);
    expect(off).toContain('bandEnabled');
    expect(off).not.toContain('bandHeightIn');
    P.bandEnabled = true;
    syncFlattenBandUI({}, document);
    const on = sectionItems(p, 'panel-band', null);
    expect(on.find((it) => it.id === 'bandWidthIn')).toMatchObject({ type: 'slider' });
    // Settings lists every control, hidden right now or not
    P.bandEnabled = false;
    syncFlattenBandUI({}, document);
    expect(sectionControls(p, { includeHidden: true }).map((c) => c.key)).toContain('bandWidthIn');
  });

  it('plain buttons and controls with no key are not generated, and the declared table is the only mapping', () => {
    expect(CONTROL_WIDGETS.map((r) => r.kind)).toEqual(['momentary', 'slider', 'toggle', 'thumb', 'thumbGrid', 'select', 'color', 'number', 'input', 'choice', 'tool', 'list']);
    const items = sectionItems(open('panel-band'), 'panel-band', null);
    expect(items.every((it) => ['slider', 'toggle', 'select', 'number', 'input'].includes(it.type) && it.id)).toBe(true);
  });
});

describe('(b) the adapter\'s set goes through the real control, with the events a hand causes', () => {
  it('final=false: input only; final=true: change; the value reaches the range and its number field (real syncPair)', () => {
    open('panel-skeleton');
    syncPair('peakShape', 'peakShapeSlider');
    const seen = [];
    for (const t of ['input', 'change']) $('peakShape').addEventListener(t, () => seen.push(t));
    writeControl('peakShape', 3.1, { final: false });
    expect($('peakShapeSlider').value).toBe('3.1');
    expect($('peakShape').value).toBe('3.1');
    expect(seen).toEqual(['input']);
    writeControl('peakShape', 3.1, { final: true });
    expect(seen).toEqual(['input', 'change']); // one commit: core/ui-utils bind's undo step listens on change
    expect(readControl('peakShape')).toBe(3.1);
  });

  it('a checkbox is clicked (input + change), a select takes the option and fires input + change', () => {
    const seen = [];
    for (const id of ['shapeFlat', 'symmetry']) for (const t of ['input', 'change']) $(id).addEventListener(t, () => seen.push(`${id}:${t}`));
    writeControl('shapeFlat', true, { final: true });
    expect($('shapeFlat').checked).toBe(true);
    writeControl('shapeFlat', true, { final: true }); // already on: no click
    writeControl('symmetry', 'radial', { final: true });
    expect($('symmetry').value).toBe('radial');
    expect(seen).toEqual(['shapeFlat:input', 'shapeFlat:change', 'symmetry:input', 'symmetry:change']);
    expect(readControl('shapeFlat')).toBe(true);
    expect(readControl('symmetry')).toBe('radial');
  });

  it('end to end through the vendored client: the board\'s drag reaches the real control as input, its release as change', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    open('panel-skeleton');
    syncPair('peakShape', 'peakShapeSlider');
    const seen = [];
    for (const t of ['input', 'change']) $('peakShape').addEventListener(t, () => seen.push(t));
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    expect(s.status.state).toBe('linked');
    await toSection(board, 'panel-skeleton'); // the board's menu: Surface > Terrain Shape
    expect(s.focus).toBe('panel-skeleton');
    const layout = board.lastLayout();
    expect(layout.pages.map((p) => p.id)).toEqual([MENU]); // one page: no tab strip
    // the board's header bar names the section as the sidebar's own header does (not the app name)
    const markupTitle = panel('panel-skeleton').querySelector(':scope > .panel-header').firstChild.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    expect(secPage(layout).header).toBe(markupTitle);
    expect(secPage(layout).items.find((it) => it.id === 'peakShape')).toMatchObject({ type: 'slider', min: 0.3, max: 5, step: 0.05 });
    board.event({ id: 'peakShape', kind: 'value', value: 2.5, final: false });
    expect($('peakShape').value).toBe('2.5');
    expect(seen).toEqual(['input']);
    board.event({ id: 'peakShape', kind: 'value', value: 2.5, final: true });
    expect(seen).toEqual(['input', 'change']);
    // the app kept the board's value as is, so nothing is echoed back (esp32-lab e96a30a: over Bluetooth the late echoes of
    // a drag landed after newer values and flipped the board's slider back -- Fred's phone, 2026-12-21)
    await tick(0);
    expect(board.sent.filter((m) => m.t === 'set').some((m) => m.values.peakShape?.value === 2.5)).toBe(false);
  });

  it('a sidebar touch changes nothing by default (ESP_PANEL_RULES sectionTouch -> none)', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    open('panel-skeleton');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    const before = board.layouts().length;
    open('panel-band');
    $('bandEnabled').dispatchEvent(new Event('focusin', { bubbles: true }));
    $('density').dispatchEvent(new Event('click', { bubbles: true }));
    await tick(60);
    expect(s.focus).toBe(null);
    expect(s.menu.level).toBe('root');
    expect(board.layouts().length).toBe(before);
    expect(secPage(board.lastLayout()).header).toBe('Menu');
  });

  it('sectionTouch switched on: a touched section opens INSIDE the tree (home > branch > section), Back climbs to the home', async () => {
    saveOverrides(setRuleTarget(loadOverrides(), 'sectionTouch', 'section'));
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    open('panel-band');
    $('bandEnabled').dispatchEvent(new Event('focusin', { bubbles: true }));
    await tick(60);
    expect(s.focus).toBe('panel-band');
    expect(s.menu).toEqual({ level: 'section', branch: 'surface', key: 'panel-band' });
    expect(secPage(board.lastLayout()).header).toBe(s.titleOf(panel('panel-band')));
    board.event({ id: 'esp.menu.back', kind: 'tap' });
    await tick(60);
    expect(secPage(board.lastLayout()).header).toBe('Surface');
    board.event({ id: 'esp.menu.back', kind: 'tap' });
    await tick(60);
    expect(s.menu.level).toBe('root');
    expect(secPage(board.lastLayout()).header).toBe('Menu');
    expect(secPage(board.lastLayout()).back).toBeUndefined(); // the home: no chevron
  });
});

describe('(c) the user\'s overrides: hide / reorder over the generated default, kept across a reload', () => {
  it('hidden and moved controls, stored in ONE localStorage entry, read back fresh', () => {
    const p = open('panel-skeleton');
    const keys = sectionItems(p, 'panel-skeleton', null).map((it) => it.id);
    let ov = loadOverrides();
    ov = setControlHidden(ov, 'panel-skeleton', 'density', true);
    ov = moveControl(ov, 'panel-skeleton', keys, 'symmetry', -1);
    saveOverrides(ov);
    // a reload: only the stored string survives
    const raw = localStorage.getItem(ESP_PANEL_OVERRIDES_KEY);
    localStorage.clear();
    localStorage.setItem(ESP_PANEL_OVERRIDES_KEY, raw);
    const after = sectionItems(p, 'panel-skeleton', loadOverrides()).map((it) => it.id);
    expect(after).not.toContain('density');
    const i = keys.indexOf('symmetry');
    expect(after.indexOf('symmetry')).toBe(after.indexOf(keys[i - 1]) - 1); // swapped with the one before it
    expect(after.length).toBe(keys.length - 1);
    // a stored entry for a control the page no longer has changes nothing else
    saveOverrides(setControlHidden(loadOverrides(), 'panel-skeleton', 'retiredControl', true));
    expect(sectionItems(p, 'panel-skeleton', loadOverrides()).map((it) => it.id)).toEqual(after);
    // a slider shown as a number field
    const as = { ...loadOverrides() };
    as.sections['panel-skeleton'].as = { peakShape: 'number' };
    expect(sectionItems(p, 'panel-skeleton', as).find((it) => it.id === 'peakShape')).toMatchObject({ type: 'number', min: 0.3, max: 5, step: 0.05 });
  });

  it('a short label: replaces the generated label, survives a reload of the stored data, clearing restores it', () => {
    const p = open('panel-skeleton');
    const gen = sectionItems(p, 'panel-skeleton', null).find((it) => it.id === 'peakShape').label;
    saveOverrides(setControlLabel(loadOverrides(), 'panel-skeleton', 'peakShape', 'Peak'));
    const raw = localStorage.getItem(ESP_PANEL_OVERRIDES_KEY);
    localStorage.clear();
    localStorage.setItem(ESP_PANEL_OVERRIDES_KEY, raw);
    const items = sectionItems(p, 'panel-skeleton', loadOverrides());
    expect(items.find((it) => it.id === 'peakShape').label).toBe('Peak');
    expect(items.find((it) => it.id === 'density').label).not.toBe('Peak');
    saveOverrides(setControlLabel(loadOverrides(), 'panel-skeleton', 'peakShape', '  '));
    expect(sectionItems(p, 'panel-skeleton', loadOverrides()).find((it) => it.id === 'peakShape').label).toBe(gen);
  });

  it('the Settings list: a typed short label reaches the board and is stored; the field shows the generated label as placeholder', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    open('panel-skeleton');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    await toSection(board, 'panel-skeleton');
    const details = $('espPanelControls');
    details.open = true; details.dispatchEvent(new Event('toggle'));
    const sec = document.querySelector('[data-esp-section="panel-skeleton"]');
    sec.open = true; sec.dispatchEvent(new Event('toggle'));
    const field = sec.querySelector('[data-esp-label="density"]');
    expect(field.maxLength).toBe(40);
    expect(field.placeholder).toBe(secPage(board.lastLayout()).items.find((it) => it.id === 'density').label);
    field.value = 'Dens';
    field.dispatchEvent(new Event('change', { bubbles: true }));
    await tick(0);
    expect(secPage(board.lastLayout()).items.find((it) => it.id === 'density').label).toBe('Dens');
    expect(loadOverrides().sections['panel-skeleton'].labels).toEqual({ density: 'Dens' });
  });

  it('unreadable stored data starts on the generated default', () => {
    localStorage.setItem(ESP_PANEL_OVERRIDES_KEY, '{not json');
    expect(loadOverrides().sections).toEqual({});
  });

  it('the Settings list: unticking a control hides it on the board at once', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    open('panel-skeleton');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    await toSection(board, 'panel-skeleton');
    expect(secPage(board.lastLayout()).items.map((it) => it.id)).toContain('density');
    const details = $('espPanelControls');
    details.open = true; details.dispatchEvent(new Event('toggle'));
    const sec = document.querySelector('[data-esp-section="panel-skeleton"]');
    sec.open = true; sec.dispatchEvent(new Event('toggle'));
    const tickBox = sec.querySelector('[data-esp-control="density"]');
    expect(tickBox.checked).toBe(true);
    tickBox.click();
    await tick(0);
    expect(secPage(board.lastLayout()).items.map((it) => it.id)).not.toContain('density');
    expect(loadOverrides().sections['panel-skeleton'].hidden).toEqual(['density']);
  });
});

describe('(d) off: nothing loads, listens or changes', () => {
  it('the switch is off by default and never imports the panel module; on imports and starts it; off stops it', async () => {
    const load = vi.fn(async () => mod);
    const mod = { startEspPanel: vi.fn(), stopEspPanel: vi.fn() };
    const preview = { setAfterRender: vi.fn(), requestRender: vi.fn() };
    const addDoc = vi.spyOn(document, 'addEventListener');
    const b = bindEspPanelSwitch(preview, { load });
    expect($('espPanelEnabled').checked).toBe(false);
    await tick(0);
    expect(load).not.toHaveBeenCalled();
    expect(b.loaded).toBe(false);
    expect(preview.setAfterRender).not.toHaveBeenCalled();
    expect(addDoc).not.toHaveBeenCalled();
    expect($('espPanelSettings').hidden).toBe(true);
    // on
    $('espPanelEnabled').click();
    await tick(0);
    expect(localStorage.getItem(ESP_PANEL_ENABLED_KEY)).toBe('1');
    expect(load).toHaveBeenCalledTimes(1);
    expect(mod.startEspPanel).toHaveBeenCalledWith(expect.objectContaining({ preview, container: $('espPanelSettings') }));
    $('espPanelEnabled').click();
    expect(mod.stopEspPanel).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(ESP_PANEL_ENABLED_KEY)).toBe('0');
  });

  it('left on, a later visit loads it at once', async () => {
    localStorage.setItem(ESP_PANEL_ENABLED_KEY, '1');
    const mod = { startEspPanel: vi.fn(), stopEspPanel: vi.fn() };
    bindEspPanelSwitch(null, { load: async () => mod });
    await tick(0);
    expect(mod.startEspPanel).toHaveBeenCalledTimes(1);
  });

  it('the app\'s static import graph from main/main.js never reaches the panel modules or the vendored client', () => {
    const seen = new Set();
    const walk = (file) => {
      if (seen.has(file)) return;
      seen.add(file);
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"](\.{1,2}\/[^'"]+)['"]/gm)) walk(resolve(dirname(file), m[1].split('?')[0]));
      for (const m of src.matchAll(/^\s*import\s+['"](\.{1,2}\/[^'"]+)['"]/gm)) walk(resolve(dirname(file), m[1].split('?')[0]));
    };
    walk(resolve(`${APP}/main/main.js`));
    const files = [...seen].map((f) => f.replace(/\\/g, '/'));
    expect(files.some((f) => f.endsWith('/main/header-controls.js'))).toBe(true);
    expect(files.some((f) => f.endsWith('/main/esp-panel-switch.js'))).toBe(true);
    // every panel module (the link, its Menu / pins / hide / canvas / rules / editor pages, Settings, the vendored client),
    // only the switch itself is loaded at start
    expect(files.filter((f) => /\/main\/esp-panel(?!-switch\.js)[^/]*\.js$|esp-panel-vendor/.test(f))).toEqual([]);
  });

  it('the preview\'s loop calls no hook until one is set, and stopping the panel takes it away', async () => {
    const { TerrainPreview } = await import('../bspline-frame-builder/b-spline-gen/html/core/preview/index.js');
    expect(typeof TerrainPreview.prototype.setAfterRender).toBe('function');
    const fake = { _afterRender: null };
    TerrainPreview.prototype.setAfterRender.call(fake, () => {});
    expect(typeof fake._afterRender).toBe('function');
    TerrainPreview.prototype.setAfterRender.call(fake, null);
    expect(fake._afterRender).toBeNull();
    const preview = { setAfterRender: vi.fn(), requestRender: vi.fn() };
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    startEspPanel({ preview, container: $('espPanelSettings') });
    expect(preview.setAfterRender).toHaveBeenLastCalledWith(expect.any(Function));
    stopEspPanel();
    expect(preview.setAfterRender).toHaveBeenLastCalledWith(null);
    expect($('espPanelSettings').hidden).toBe(true);
  });
});

describe('(e) the board\'s role', () => {
  it('Auto picks Preview at phone width and Palette at desktop width; a chosen role is kept', () => {
    expect(resolveEspPanelRole('auto', mediaAt(390))).toBe('preview');
    expect(resolveEspPanelRole('auto', mediaAt(MOBILE_MAX_PX))).toBe('preview');
    expect(resolveEspPanelRole('auto', mediaAt(1280))).toBe('palette');
    expect(resolveEspPanelRole('preview', mediaAt(1280))).toBe('preview');
    expect(resolveEspPanelRole('palette', mediaAt(390))).toBe('palette');
  });

  // a device with stored settings and no role (owner 2026-12-21: an UNTOUCHED one starts in the Layers mode instead,
  // tests/esp-panel-content.test.js): Auto, as before
  it('the session follows Auto, stores a chosen role per device, and switches at once', () => {
    saveOverrides(setHideInApp(loadOverrides(), 'sidebar', true));
    const win = { matchMedia: mediaAt(390), localStorage, setTimeout: (...a) => setTimeout(...a), clearTimeout: (t) => clearTimeout(t), setInterval: (...a) => setInterval(...a), clearInterval: (t) => clearInterval(t) };
    const preview = { setAfterRender: vi.fn(), requestRender: vi.fn() };
    const s = startEspPanel({ preview, container: $('espPanelSettings'), win, storage: localStorage });
    expect(s.role).toBe('auto');
    expect(s.mode).toBe('preview');
    expect($('espPanelRole').value).toBe('auto');
    $('espPanelRole').value = 'palette';
    $('espPanelRole').dispatchEvent(new Event('change'));
    expect(s.mode).toBe('palette');
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBe('palette');
    expect(preview.setAfterRender).toHaveBeenLastCalledWith(null);
  });
});

describe('the preview on the board', () => {
  // the client's side of the link, as the profile uses it (no network): the board's box 232 x 258
  const fakeLink = () => ({
    state: 'linked', device: { screen: { w: 240, h: 320 } }, imageSize: () => [232, 258], image: vi.fn(),
    placement: () => 'device', setPlacement: vi.fn(), update: vi.fn(), autoConnect: vi.fn(), destroy: vi.fn(),
    pushContext: vi.fn(() => ({ release: vi.fn(), update: vi.fn() })), connectControl: () => ({ remove: vi.fn() }),
  });
  const boardPreview = () => {
    const p = { hook: null, requestRender: vi.fn() };
    p.setAfterRender = (fn) => { p.hook = fn; };
    p.renderForBoard = vi.fn((w, h, pose) => Object.assign(document.createElement('canvas'), { width: w, height: h, pose }));
    return p;
  };
  /** Linked in the Preview role, its first picture sent; returns the session's RUN through the profile's adapter. */
  const linkedPreview = () => {
    vi.useFakeTimers();
    const preview = boardPreview(), link = fakeLink();
    let adapter = null;
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    startEspPanel({ preview, container: $('espPanelSettings'), mount: (_p, a) => { adapter = a; return link; } });
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    preview.hook(document.createElement('canvas'));
    const run = (action, ev) => adapter.run(action, ev);
    const stroke = (phase, x, y, pts) => run('preview.tap', { id: PREVIEW_IMAGE_ID, kind: 'stroke', phase, x, y, ...(pts ? { pts } : {}) });
    const lastPose = () => preview.renderForBoard.mock.calls.at(-1)[2];
    return { preview, link, run, stroke, lastPose };
  };
  const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  const sameView = (p, q) => { const a = poseAxes(p), b = poseAxes(q); return near(a.right, b.right) && near(a.up, b.up) && near(a.back, b.back); };
  /** A drag of `along` pictures in n moves, from (x0, y0), as one stroke (down, moves with pts, up). */
  const drag = (stroke, [x0, y0], [dx, dy], n = 60) => {
    stroke('down', x0, y0);
    for (let i = 1; i <= n; i++) stroke('move', x0 + (dx * i) / n, y0 + (dy * i) / n, [[x0 + (dx * i) / n, y0 + (dy * i) / n]]);
    stroke('up', x0 + dx, y0 + dy, []);
  };

  it('a render while linked waits for the quiet time, asks for one more frame and sends THE BOARD\'S OWN render at the board\'s size (never the on-screen canvas)', () => {
    vi.useFakeTimers();
    const preview = boardPreview(), link = fakeLink();
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    startEspPanel({ preview, container: $('espPanelSettings'), mount: () => link });
    const ctx = link.pushContext.mock.calls[0][0];
    expect(ctx.panels[0].header).toBe('Preview');
    expect(ESP_PANEL_APP.name).toBe('B-spline');
    // the picture (a finger turns it, two zoom it) above the thin zoom row, sized so the page needs no scroll
    expect(ctx.panels[0].items).toEqual([
      { type: 'image', id: PREVIEW_IMAGE_ID, action: 'preview.tap', draw: true, pinch: true, height: 242 },
      { type: 'row', size: 'small', items: PREVIEW_ZOOM_BUTTONS.map((b) => ({ type: 'button', id: b.id, label: b.label, action: PREVIEW_ZOOM_ACTION })) },
    ]);
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS); // the first picture after turning on
    expect(preview.requestRender).toHaveBeenCalledTimes(1);
    const src = document.createElement('canvas');
    preview.hook(src);
    expect(preview.renderForBoard).toHaveBeenCalledTimes(1);
    const [w, h, pose] = preview.renderForBoard.mock.calls[0];
    expect([w, h]).toEqual([232, 258]); // the board's box (link.imageSize)
    expect(sameView(pose, standingPose())).toBe(true); // the standing view to start
    expect(link.image).toHaveBeenCalledTimes(1);
    expect(link.image.mock.calls[0][0]).toBe(PREVIEW_IMAGE_ID);
    expect(link.image.mock.calls[0][1]).toBe(preview.renderForBoard.mock.results[0].value);
    expect(link.image.mock.calls[0][1]).not.toBe(src);
    // an orbit on screen: many renders, no picture until it settles, then exactly one more frame is asked for and sent
    for (let i = 0; i < 10; i++) { preview.hook(src); vi.advanceTimersByTime(16); }
    expect(link.image).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    expect(preview.requestRender).toHaveBeenCalledTimes(2);
    preview.hook(src);
    expect(link.image).toHaveBeenCalledTimes(2);
    expect(preview.renderForBoard).toHaveBeenCalledTimes(2);
    // not linked: renders cost nothing
    link.state = 'off';
    preview.hook(src);
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS * 2);
    expect(preview.requestRender).toHaveBeenCalledTimes(2);
  });

  it('a finger turns the board\'s camera in 10-degree steps, a picture per step crossed: half a picture across = 9 pictures; a whole turn = 36', () => {
    const { preview, stroke, lastPose } = linkedPreview();
    expect(BOARD_TURN_STEP_DEG).toBe(10);
    const before = preview.renderForBoard.mock.calls.length;
    drag(stroke, [0.25, 0.5], [0.5, 0]); // half a picture = 90 degrees
    expect(preview.renderForBoard.mock.calls.length - before).toBe(9);
    // four more half-picture drags: 360 degrees in all, 36 pictures, back at the standing view
    for (let i = 0; i < 3; i++) drag(stroke, [0.25, 0.5], [0.5, 0]);
    expect(preview.renderForBoard.mock.calls.length - before).toBe(36);
    expect(sameView(lastPose(), standingPose())).toBe(true);
  });

  it('free in every direction: dragging up far enough goes over the top, round the back and under, and comes back to the start without a flip', () => {
    const { preview, stroke, lastPose } = linkedPreview();
    const start = standingPose();
    drag(stroke, [0.5, 0.9], [0, -0.5]); // 90 degrees up: the piece's top tips away, the camera goes under it
    expect(poseAxes(lastPose()).back[1]).toBeLessThan(-0.9); // looking up from below
    drag(stroke, [0.5, 0.9], [0, -0.5]); // 180: the piece's back
    expect(poseAxes(lastPose()).back[2]).toBeLessThan(0);
    drag(stroke, [0.5, 0.9], [0, -0.5]);
    drag(stroke, [0.5, 0.9], [0, -0.5]); // 360
    expect(sameView(lastPose(), start)).toBe(true);
    // every step on the way turned the view by one step only (no jump: no flip at a pole)
    const calls = preview.renderForBoard.mock.calls.map((c) => poseAxes(c[2]).back);
    for (let i = 2; i < calls.length; i++) {
      const cos = calls[i].reduce((a, v, k) => a + v * calls[i - 1][k], 0);
      expect(Math.acos(Math.min(1, cos)) * 180 / Math.PI).toBeLessThan(BOARD_TURN_STEP_DEG + 1e-6);
    }
    // a diagonal drag turns both ways at once
    const was = poseAxes(lastPose());
    drag(stroke, [0.2, 0.2], [0.3, 0.3]);
    const now = poseAxes(lastPose());
    expect(now.back[0]).not.toBeCloseTo(was.back[0], 3);
    expect(now.back[1]).not.toBeCloseTo(was.back[1], 3);
  });

  it('a stroke cancelled by a pinch\'s second finger gives back every step it made (the pose at its down)', () => {
    const { preview, stroke, lastPose } = linkedPreview();
    drag(stroke, [0.2, 0.5], [0.2, 0]);
    const atDown = lastPose();
    stroke('down', 0.3, 0.3);
    for (let i = 1; i <= 20; i++) stroke('move', 0.3 + i * 0.02, 0.3 + i * 0.01, [[0.3 + i * 0.02, 0.3 + i * 0.01]]);
    expect(sameView(lastPose(), atDown)).toBe(false);
    const n = preview.renderForBoard.mock.calls.length;
    stroke('cancel', 0.7, 0.5);
    expect(preview.renderForBoard.mock.calls.length).toBe(n + 1);
    expect(sameView(lastPose(), atDown)).toBe(true);
    expect(lastPose().zoom).toBe(atDown.zoom);
  });

  it('zoom: a button press is one 10 % step; a pinch multiplies its scales and moves by whole steps (a picture per step, one at its end); Reset stands it again', () => {
    const { preview, run, lastPose } = linkedPreview();
    expect(BOARD_ZOOM_STEP).toBe(1.1);
    const tap = (id) => run(PREVIEW_ZOOM_ACTION, { id, kind: 'tap' });
    tap('preview3d.in');
    expect(lastPose().zoom).toBeCloseTo(1.1, 9);
    tap('preview3d.in');
    tap('preview3d.out');
    expect(lastPose().zoom).toBeCloseTo(1.1, 9);
    const n = preview.renderForBoard.mock.calls.length;
    const pinch = (scale, final = false) => run('preview.tap', { id: PREVIEW_IMAGE_ID, kind: 'pinch', scale, x: 0.5, y: 0.5, final });
    pinch(1.05); // 1.05: under a step, no picture
    expect(preview.renderForBoard.mock.calls.length).toBe(n);
    pinch(1.05); // 1.1025: one step
    expect(preview.renderForBoard.mock.calls.length).toBe(n + 1);
    expect(lastPose().zoom).toBeCloseTo(1.1 * 1.1, 9);
    pinch(1.21); // the product 1.334: three steps in all
    expect(lastPose().zoom).toBeCloseTo(1.1 ** 4, 9);
    pinch(1, true); // the end: one more picture
    expect(preview.renderForBoard.mock.calls.length).toBe(n + 3);
    pinch(1 / 1.21); // a new pinch, fingers together: two steps out
    expect(lastPose().zoom).toBeCloseTo(1.1 ** 2, 9);
    tap('preview3d.reset');
    expect(sameView(lastPose(), standingPose())).toBe(true);
    expect(lastPose().zoom).toBe(1);
  });
});

describe('Settings > Connect ESP panel', () => {
  it('the switch is declared in the Settings markup, its box empty until on; then the client\'s connect control (esp32-lab 7a1ed27), our words', async () => {
    expect($('espPanelEnabled').type).toBe('checkbox');
    expect($('espPanelEnabled').closest('#settings-panel')).not.toBeNull();
    expect($('espPanelSettings').children.length).toBe(0);
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    const s = startEspPanel({ container: $('espPanelSettings') });
    const control = () => $('espPanelConnect').querySelector('.esp-connect');
    expect(control().dataset.state).toBe('off');
    expect(control().querySelector('.esp-connect-text').textContent).toBe('ESP panel: off');
    // the old hand-made buttons are gone: the control is the one connect UI in Settings
    for (const id of ['espPanelStatus', 'espPanelConnectBt', 'espPanelConnectWifi', 'espPanelDisconnect']) expect($(id), id).toBeNull();
    const button = () => control().querySelector('.esp-connect-button');
    expect(button().textContent).toBe('Connect');
    button().click(); // an http page: the client picks Wi-Fi, our board address
    expect(board.socket.url).toBe('ws://esp32-lab.local:82/panel');
    await linked(s);
    expect(control().querySelector('.esp-connect-text').textContent).toBe('ESP panel: linked (Wi-Fi)');
    expect(button().textContent).toBe('Disconnect');
    button().click();
    await tick(0);
    expect(s.status.state).toBe('off');
    expect($('espPanelSettings').textContent).toContain('only works from an http:// page');
  });
});

describe('the vendored client is the esp32-lab one, unchanged', () => {
  it('matches the hashes noted in main/esp-panel-vendor/README.md (esp32-lab 6ed6400)', () => {
    const readme = readFileSync(`${APP}/main/esp-panel-vendor/README.md`, 'utf8');
    expect(readme).toContain('6ed6400');
    for (const f of ['espPanel.js', 'panelProfile.js']) {
      const sha = createHash('sha256').update(readFileSync(`${APP}/main/esp-panel-vendor/${f}`)).digest('hex');
      expect(readme).toContain(`| ${f} | ${sha} |`);
    }
  });
});

describe('the skin: every source resolves to a real value on the app\'s own markup and CSS', () => {
  // the source -> its raw CSS value, the way the vendored readSkin resolves it (a function first, then '--var' on the
  // root, or an element's computed property); toHex needs a canvas the test DOM lacks, so the raw value is checked
  const raw = (src) => {
    const s = typeof src === 'function' ? src() : src;
    if (typeof s === 'string' && s.startsWith('--')) return getComputedStyle(document.documentElement).getPropertyValue(s).trim();
    if (s && s.from) { const el = document.querySelector(s.from); expect(el, s.from).not.toBeNull(); return getComputedStyle(el).getPropertyValue(s.prop).trim(); }
    return s;
  };
  const COLOUR = /^(#[0-9a-f]{3,8}|rgba?\(|hsla?\()/i;
  beforeEach(() => {
    document.head.innerHTML = `<style>${CSS}</style>`;
    document.body.innerHTML = BODY.slice(BODY.indexOf('>') + 1);
  });
  afterEach(() => { document.head.innerHTML = ''; });

  it('13 colours read as colours, radius / borderWidth as px, the label case / weight as CSS keywords', () => {
    const colours = ['bg', 'panel', 'raised', 'header', 'headerInk', 'text', 'dim', 'accent', 'onAccent', 'border', 'good', 'warn', 'danger'];
    expect(Object.keys(ESP_PANEL_SKIN).filter((k) => colours.includes(k)).sort()).toEqual([...colours].sort());
    for (const k of colours) expect(raw(ESP_PANEL_SKIN[k]), k).toMatch(COLOUR);
    expect(parseFloat(raw(ESP_PANEL_SKIN.radius))).toBe(2);        // .cad-stepper: var(--cad-radius-sm)
    expect(parseFloat(raw(ESP_PANEL_SKIN.borderWidth))).toBe(1);   // its 1 px outline
    // the control labels (.cad-label) as the live app paints them: no capitals, regular (measured in Chrome: 111 of 114
    // labels 400/none); the test DOM leaves an unset property's initial value out, hence '' -> the CSS initial value
    expect(raw(ESP_PANEL_SKIN.labelCase) || 'none').toBe('none');
    const w = raw(ESP_PANEL_SKIN.labelWeight) || 'normal';
    expect(({ normal: 400, bold: 700 })[w] ?? Number(w)).toBeLessThan(600);
    expect(['normal', 'compact']).toContain(ESP_PANEL_SKIN.density);
    expect(['filled', 'outline', 'flat']).toContain(ESP_PANEL_SKIN.buttons);
    expect(['fill', 'ring']).toContain(ESP_PANEL_SKIN.active);
    expect(['underline', 'pill']).toContain(ESP_PANEL_SKIN.tabs);
  });

  it('the accent is what an active button paints (#0696d7, not the other declared blues)', () => {
    expect(raw(ESP_PANEL_SKIN.accent).toLowerCase()).toBe('#0696d7');              // no active button: the variable they use
    const b = document.querySelector('.cad-btn');
    b.classList.add('active');
    expect(raw(ESP_PANEL_SKIN.accent).replace(/\s/g, '')).toMatch(/^(rgb\(6,150,215\)|#0696d7)$/i);
    expect(raw(ESP_PANEL_SKIN.onAccent).replace(/\s/g, '')).toMatch(/^(white|#fff(fff)?|rgb\(255,255,255\))$/i);
  });

  it('a section page\'s header tint: every sidebar section with a header resolves', () => {
    const keys = [...document.querySelectorAll('.cad-sidebar-sections > .panel')].filter((p) => p.querySelector(':scope > .panel-header'))
      .map((p) => [...p.classList].find((c) => c.startsWith('panel-')));
    expect(keys.length).toBeGreaterThanOrEqual(10);
    for (const k of keys) { const sk = sectionSkin(k); expect(document.querySelector(sk.header.from), k).not.toBeNull(); expect(raw(sk.headerInk), k).toMatch(COLOUR); }
  });
});

describe('the menu: the board\'s HOME is the root of one tree (Palette role, outside the editor)', () => {
  /** The last value the app sent the board for widget `id`. */
  const lastValue = (board, id) => board.sent.filter((m) => m.t === 'set' && m.values[id]?.value !== undefined).at(-1)?.values[id].value;
  const lastSet = (board, id, k) => board.sent.filter((m) => m.t === 'set' && m.values[id]?.[k] !== undefined).at(-1)?.values[id][k];
  const settle = () => tick(60);
  const flat = (items) => items.flatMap((it) => (it.items ? flat(it.items) : [it]));
  const page = (board) => secPage(board.lastLayout());
  const start = async ({ preview = null } = {}) => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    open('panel-skeleton');
    const s = startEspPanel({ container: $('espPanelSettings'), preview });
    s.connectWifi();
    await linked(s);
    return { board, s };
  };
  // the sidebar's own sections per branch, read from the markup (what the menu must list, generated)
  const domSections = (branch) => [...document.querySelectorAll('.cad-sidebar .panel')]
    .map((p) => [...p.classList].find((c) => c.startsWith('panel-') && c !== 'panel-body' && c !== 'panel-header'))
    .filter((k) => k && SIDEBAR_TABS_.find((t) => t.id === branch).sections.includes(k));

  it('the board opens on the home: Home\'s actions, the pins hint, ONE list (the branches, then 3D view); no Back, no tab strip', async () => {
    const { board, s } = await start();
    expect(s.view).toBe('menu');
    expect(s.menu).toEqual({ level: 'root', branch: null, key: null });
    const layout = board.lastLayout();
    expect(layout.pages.map((p) => p.id)).toEqual([MENU]); // one page: the board draws no tabs
    expect(page(board).header).toBe('Menu');
    expect(page(board).back).toBeUndefined(); // Home: no chevron in the title bar
    expect(page(board).items.map((it) => it.type)).toEqual(['row', 'text', 'list']);
    expect(loadOverrides().home).toEqual(['btnRandomSeed', 'btnGlobalUndo', 'btnGlobalRedo']); // the default Home actions
    // this page is the sidebar + Settings: the header's Undo / Redo are not on it, so they are skipped (never dropped)
    expect(flat(page(board).items).map((it) => it.id)).toEqual(['home:btnRandomSeed', 'esp.mine.hint', 'esp.menu.root']);
    expect(lastValue(board, 'esp.mine.hint')).toBe('Pin controls in Settings');
    const rows = lastValue(board, 'esp.menu.root').rows;
    expect(rows.map((r) => r.id)).toEqual([...SIDEBAR_TABS_.map((t) => t.id), 'esp.view3d']); // no pins: no My controls row
    expect(rows.map((r) => r.label)).toEqual([...SIDEBAR_TABS_.map((t) => t.label), '3D view']);
  });

  it('home > branch > section > the title bar\'s Back x3: the section, its branch, the home -- and Back stops there', async () => {
    const { board, s } = await start();
    board.event({ id: 'esp.menu.root', kind: 'select', row: 'surface' });
    await settle();
    expect(page(board).header).toBe('Surface');
    // Back is the title bar's plain chevron (esp32-lab 09b6265 Palette 0.33: the page's `back`, no label), not a row
    expect(page(board).back).toEqual({ id: 'esp.menu.back' });
    expect(flat(page(board).items).map((it) => it.id)).not.toContain('esp.menu.back');
    expect(lastValue(board, 'esp.menu.sections').rows.map((r) => r.id)).toEqual(domSections('surface'));
    board.event({ id: 'esp.menu.sections', kind: 'select', row: 'panel-band' });
    await settle();
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([MENU]);
    expect(page(board).header).toBe('FLATTEN BAND');
    expect(page(board).back).toEqual({ id: 'esp.menu.back' });
    expect(page(board).items.map((it) => it.id)).toEqual(sectionItems(panel('panel-band'), 'panel-band', null).map((it) => it.id));
    // a value from the section's controls reaches the real control
    board.event({ id: 'bandEnabled', kind: 'value', value: !$('bandEnabled').checked, final: true });
    expect($('bandEnabled').checked).toBe(readControl('bandEnabled'));
    board.event({ id: 'esp.menu.back', kind: 'tap' }); // the board's header tap (SPEC 0.33: {t:event, id, kind:tap})
    await settle();
    expect(page(board).header).toBe('Surface');
    board.event({ id: 'esp.menu.back', kind: 'tap' });
    await settle();
    expect(page(board).header).toBe('Menu');
    expect(s.menu.level).toBe('root');
    expect(page(board).back).toBeUndefined();
    board.event({ id: 'esp.menu.back', kind: 'tap' }); // an old layout's Back: the home stays the home
    await settle();
    expect(s.menu.level).toBe('root');
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([MENU]);
  });

  it('a folded section is listed and opens with its controls (folding is only how the sidebar scrolls)', async () => {
    const { board, s } = await start();
    const folded = panel('panel-export');
    expect(folded.querySelector(':scope > .panel-body').classList.contains('hidden') || folded.querySelector(':scope > .panel-header').classList.contains('collapsed')).toBe(true);
    await toSection(board, 'panel-export');
    expect(s.focus).toBe('panel-export');
    expect(page(board).header).toBe(s.titleOf(folded));
  });

  it('My controls: a root row only while a pin is on the page (the hint otherwise); it opens the pins, Back the home', async () => {
    const { board, s } = await start();
    expect(lastValue(board, 'esp.menu.root').rows.map((r) => r.id)).not.toContain('esp.mine');
    saveOverrides(setPinned(loadOverrides(), 'peakShape', true));
    s.overridesChanged();
    await settle();
    expect(lastValue(board, 'esp.menu.root').rows[0]).toEqual({ id: 'esp.mine', label: 'My controls' });
    expect(flat(page(board).items).map((it) => it.id)).not.toContain('esp.mine.hint');
    board.event({ id: 'esp.menu.root', kind: 'select', row: 'esp.mine' });
    await settle();
    expect(board.lastLayout().pages.map((p) => p.id)).toEqual([MENU]);
    expect(page(board).header).toBe('My controls');
    expect(page(board).back).toEqual({ id: 'esp.menu.back' });
    expect(page(board).items.map((it) => it.id)).toEqual(['pin:peakShape']);
    board.event({ id: 'esp.menu.back', kind: 'tap' });
    await settle();
    expect(s.menu.level).toBe('root');
  });

  it('3D view: a root row; the preview\'s picture on the menu page (fed only while it shows), Back the home', async () => {
    const preview = { setAfterRender: vi.fn(), requestRender: vi.fn() };
    const { board, s } = await start({ preview });
    expect(preview.setAfterRender).not.toHaveBeenCalled();
    board.event({ id: 'esp.menu.root', kind: 'select', row: 'esp.view3d' });
    await settle();
    expect(page(board).header).toBe('3D view');
    expect(page(board).back).toEqual({ id: 'esp.menu.back' });
    // Back is in the title bar: the picture fills the page above its zoom row
    expect(page(board).items).toEqual([{ type: 'image', id: PREVIEW_IMAGE_ID, draw: true, pinch: true, height: 242 },
      { type: 'row', size: 'small', items: PREVIEW_ZOOM_BUTTONS.map((b) => ({ type: 'button', id: b.id, label: b.label })) }]);
    expect(preview.setAfterRender).toHaveBeenLastCalledWith(expect.any(Function));
    board.event({ id: 'esp.menu.back', kind: 'tap' });
    await settle();
    expect(s.menu.level).toBe('root');
    expect(preview.setAfterRender).toHaveBeenLastCalledWith(null);
  });

  it('Home\'s actions: a tap is the real button\'s click; enabled follows the real button (Undo / Redo with nothing to undo)', async () => {
    // the header's Undo as the palette ships it (disabled: nothing to undo yet); this suite's page is the sidebar + Settings
    const header = HTML.slice(HTML.indexOf('<header class="cad-navbar">'), HTML.indexOf('</header>') + 9);
    document.body.insertAdjacentHTML('afterbegin', header);
    expect($('btnGlobalUndo').disabled).toBe(true);
    const clicks = [];
    for (const id of ['btnRandomSeed', 'btnGlobalUndo']) $(id).addEventListener('click', () => clicks.push(id));
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 200 }))); // the header button's board look: never the network
    const { board } = await start();
    expect(flat(page(board).items).find((it) => it.id === 'home:btnGlobalUndo')).toMatchObject({ type: 'button', label: 'Undo' });
    const gen = flat(page(board).items).find((it) => it.id === 'home:btnRandomSeed');
    expect(gen).toMatchObject({ type: 'button', label: 'Generate New Seed', size: 'wide' });
    board.event({ id: 'home:btnRandomSeed', kind: 'tap' });
    expect(clicks).toEqual(['btnRandomSeed']);
    await settle();
    expect(lastSet(board, 'home:btnGlobalUndo', 'enabled')).toBe(false);
    board.event({ id: 'home:btnGlobalUndo', kind: 'tap' }); // disabled: left alone, as a hand finds it
    expect(clicks).toEqual(['btnRandomSeed']);
    $('btnGlobalUndo').disabled = false;
    $('btnGlobalUndo').dispatchEvent(new Event('change', { bubbles: true })); // the app changed: the board looks again
    await tick(250);
    expect(lastSet(board, 'home:btnGlobalUndo', 'enabled')).toBe(true);
    board.event({ id: 'home:btnGlobalUndo', kind: 'tap' });
    expect(clicks).toEqual(['btnRandomSeed', 'btnGlobalUndo']);
  });

  it('Home is the user\'s: a reordered / shortened `home` list is what the board shows', async () => {
    saveOverrides(setHome(moveHome(loadOverrides(), 'btnGlobalRedo', -1), 'btnGlobalUndo', false));
    expect(loadOverrides().home).toEqual(['btnRandomSeed', 'btnGlobalRedo']);
    document.body.insertAdjacentHTML('afterbegin', HTML.slice(HTML.indexOf('<header class="cad-navbar">'), HTML.indexOf('</header>') + 9));
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 200 })));
    const { board } = await start();
    expect(flat(page(board).items).filter((it) => it.id.startsWith('home:')).map((it) => it.id)).toEqual(['home:btnRandomSeed', 'home:btnGlobalRedo']);
    saveOverrides(setHome(loadOverrides(), 'btnRandomSeed', false));
    expect(loadOverrides().home).toEqual(['btnGlobalRedo']);
  });

  it('a section added to the page later is listed by itself (generated, never a hand list)', async () => {
    const extra = document.createElement('div');
    extra.className = 'panel panel-zzz-later';
    extra.innerHTML = '<div class="panel-header">Later Section</div><div class="panel-body"><label for="zzzTick">Later tick</label><input type="checkbox" id="zzzTick"></div>';
    document.querySelector('.cad-sidebar .cad-sidebar-sections').append(extra);
    const { board } = await start();
    board.event({ id: 'esp.menu.root', kind: 'select', row: 'surface' }); // an unlisted section's branch (SIDEBAR_UNLISTED_TAB)
    await settle();
    const rows = lastValue(board, 'esp.menu.sections').rows;
    expect(rows.find((r) => r.id === 'panel-zzz-later')).toEqual({ id: 'panel-zzz-later', label: 'Later Section' });
    board.event({ id: 'esp.menu.sections', kind: 'select', row: 'panel-zzz-later' });
    await settle();
    expect(page(board).items.find((it) => it.id === 'zzzTick')).toMatchObject({ type: 'toggle', label: 'Later tick' });
  });
});

describe('icons and emoji we send (esp32-lab 6ed6400: an icon NAME with no app SVG now becomes Lucide; a leading emoji in a label becomes the icon)', () => {
  // every raw item the app hands the profile, on every menu level (home, each branch, each section, My controls, 3D view):
  // the profile's own pushContext is wrapped, the panels' items() read as the board's next sync would
  const EMOJI = /\p{Extended_Pictographic}/u;
  const walk = (items, out) => {
    for (const it of items || []) {
      out.push(it);
      for (const o of it.options || []) out.push({ ...o, _option: true });
      for (const r of it.rows || []) out.push({ ...r, _row: true });
      if (it.items) walk(it.items, out);
    }
    return out;
  };
  it('no icon name goes out bare (none at all today: icons are SVGs or thumbnails); no label or header starts with, or holds, an emoji', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    saveOverrides(setPinned(loadOverrides(), 'peakShape', true));
    const contexts = [];
    let adapterIcon;
    const mount = (profile, adapter, o) => {
      adapterIcon = adapter.icon;
      const link = mountPanelProfile(profile, adapter, o);
      const push = link.pushContext.bind(link);
      link.pushContext = (ctx) => { contexts.push(ctx); return push(ctx); };
      return link;
    };
    const s = startEspPanel({ container: $('espPanelSettings'), mount });
    s.connectWifi();
    await linked(s);
    const seen = [];
    const look = () => { const ctx = contexts.at(-1); for (const p of ctx.panels) { walk(typeof p.items === 'function' ? p.items() : p.items, seen); const h = typeof p.header === 'function' ? p.header() : p.header; if (h) seen.push({ id: `${p.id}.header`, label: h }); } };
    look();                                                            // home (Home actions, My controls, branches, 3D view)
    const back = async () => { board.event({ id: 'esp.menu.back', kind: 'tap' }); await tick(60); };
    for (const t of SIDEBAR_TABS_) {
      board.event({ id: 'esp.menu.root', kind: 'select', row: t.id }); await tick(60); look();
      for (const key of t.sections.filter((k) => panel(k))) {
        board.event({ id: 'esp.menu.sections', kind: 'select', row: key }); await tick(60); look();
        await back();
      }
      await back();
    }
    board.event({ id: 'esp.menu.root', kind: 'select', row: 'esp.mine' }); await tick(60); look(); await back();
    board.event({ id: 'esp.menu.root', kind: 'select', row: 'esp.view3d' }); await tick(60); look(); await back();
    expect(s.menu.level).toBe('root');
    expect(seen.length).toBeGreaterThan(40);
    // an icon NAME must be resolved by our adapter (we have no adapter.icon) or asked for by name ('ms:' Material)
    expect(adapterIcon).toBeUndefined();
    const named = seen.filter((it) => typeof it.icon === 'string');
    expect(named.filter((it) => !/^ms:/.test(it.icon)).map((it) => `${it.id}: ${it.icon}`)).toEqual([]);
    // a list's rows (the branches, a branch's sections) go out as its value: every row the app sent
    const rows = board.sent.filter((m) => m.t === 'set').flatMap((m) => Object.values(m.values)).flatMap((v) => (Array.isArray(v?.value?.rows) ? v.value.rows : Array.isArray(v?.rows) ? v.rows : []));
    expect(rows.length).toBeGreaterThan(10);
    // labels: plain words (a section title's leading glyph is cut by titleOf), so the client adds no Noto icon from a label
    const withEmoji = [...seen, ...rows].filter((it) => [it.label, it.detail, it.text].some((t) => typeof t === 'string' && EMOJI.test(t)));
    expect(withEmoji.map((it) => `${it.id}: ${it.label}`)).toEqual([]);
    expect(rows.filter((r) => typeof r.icon === 'string' && !/^ms:/.test(r.icon))).toEqual([]);
    // the section rows the board lists are the sidebar's header words without the emoji they carry on screen
    const stock = rows.find((r) => r.id === 'panel-stock');
    expect(panel('panel-stock').querySelector(':scope > .panel-header').textContent).toMatch(EMOJI);
    expect(stock.label).toBe('STOCK DIMENSIONS');
  });
});

describe('Noto pictures in the DOM (core/noto-emoji.js) and the board: control labels keep the real emoji, section rows and headers stay plain', () => {
  const BASE = { base: 'https://noto.test/svg/', flagBase: 'https://noto.test/flags/' };
  it('a control label shown as a Noto picture still goes out starting with the real emoji character (client 6ed6400 makes it the board icon)', () => {
    const p = open('panel-skeleton');
    const lab = p.querySelector('label[for="peakShape"]') || [...p.querySelectorAll('label, .cad-label')].find((l) => /Peak Shape/.test(l.textContent));
    lab.insertBefore(document.createTextNode('⛰️ '), lab.firstChild);
    expect(notoEmojify(lab, BASE)).toBe(1);
    expect(lab.querySelector('img.noto-emoji')).not.toBeNull();
    expect(lab.textContent).not.toMatch(/⛰/);                       // the DOM holds the picture, not the character
    const it = sectionItems(p, 'panel-skeleton', null).find((x) => x.id === 'peakShape');
    expect(it.label.startsWith('⛰️')).toBe(true);
    expect(it.label).toBe('⛰️ Peak Shape');
  });

  it('a section row and its page header: the header\'s words without the emoji, also when the header shows the Noto picture', async () => {
    const h = panel('panel-stock').querySelector(':scope > .panel-header');
    expect(notoEmojify(h, BASE)).toBe(1);
    expect(h.querySelector('img.noto-emoji')).not.toBeNull();
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    board.event({ id: 'esp.menu.root', kind: 'select', row: 'board' }); await tick(60);
    const rows = board.sent.filter((m) => m.t === 'set').flatMap((m) => Object.values(m.values)).flatMap((v) => (Array.isArray(v?.value?.rows) ? v.value.rows : []));
    expect(rows.find((r) => r.id === 'panel-stock')?.label).toBe('STOCK DIMENSIONS');
    board.event({ id: 'esp.menu.sections', kind: 'select', row: 'panel-stock' }); await tick(60);
    expect(secPage(board.lastLayout()).header).toBe('STOCK DIMENSIONS');
  });
});

describe('the client\'s notes go through the app\'s toast, their kind mapped (esp32-lab 7a1ed27 toast(text, kind))', () => {
  it('ok -> the green ok toast; info (another app took the board) -> the orange warn toast', () => {
    let opts = null;
    const link = { state: 'off', placement: () => 'device', setPlacement: vi.fn(), update: vi.fn(), refresh: vi.fn(), autoConnect: vi.fn(), destroy: vi.fn(), showPage: vi.fn(),
      pushContext: vi.fn(() => ({ release: vi.fn(), update: vi.fn() })), connectControl: () => ({ remove: vi.fn() }), connectButton: () => ({ remove: vi.fn() }) };
    startEspPanel({ container: $('espPanelSettings'), mount: (profile, adapter, o) => { opts = o; return link; } });
    opts.toast('Board connected', 'ok');
    opts.toast('Sketch Studio took the board', 'info');
    const host = document.getElementById('cpmToastHost');
    const bg = [...host.children].map((t) => [t.textContent, t.style.background.replace(/\s/g, '')]);
    expect(bg[0][0]).toBe('Board connected');
    expect(bg[0][1]).toMatch(/^(#2a7|rgb\(34,170,119\))$/);   // core/toast.js 'ok'
    expect(bg[1][0]).toBe('Sketch Studio took the board');
    expect(bg[1][1]).toMatch(/^(#a60|rgb\(170,102,0\))$/);    // core/toast.js 'warn'
  });
});
