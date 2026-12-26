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
  startEspPanel, stopEspPanel, resolveEspPanelRole, ESP_PANEL_ROLE_KEY, ESP_PANEL_SKIN, sectionSkin, ESP_PANEL_APP, PREVIEW_MODEL_ID, PREVIEW_DEBOUNCE_MS,
  PREVIEW_ZOOM_ACTION, PREVIEW_ZOOM_BUTTONS, PREVIEW_POSE_ACTION, BOARD_START_POSE, BOARD_ZOOM_STEP,
  PREVIEW_ZOOM_SIZES, ESP_PANEL_CONNECT, ESP_CLOUD_CODE_PROMPT, previewImageHeight, BOARD_FW_FEATURES, fwAtLeast, BOARD_FINE_SLICE_MS,
} from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel.js';
import { boardMeshKey } from '../bspline-frame-builder/b-spline-gen/html/core/preview/board-mesh.js';
import { bindEspPanelSwitch } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-switch.js';
import { mountPanelProfile } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-vendor/panelProfile.js';
import { notoEmojify } from '../bspline-frame-builder/b-spline-gen/html/core/noto-emoji.js';
import { ESP_PANEL_ENABLED_KEY } from '../bspline-frame-builder/b-spline-gen/html/core/esp-panel-enabled.js';
import { ownItems } from './esp-tab.js';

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
/** The menu's page, its own items (the shared tab's BOOT / PWR key widgets, on every page, left out). */
const secPage = (layout) => { const p = layout.pages.find((x) => x.id === MENU); return p && { ...p, items: ownItems(p.items) }; };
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
    // labelled apart from TERRAIN TEXTURE's own 'Texture Symmetry' (Fred 2026-12-26, core/fold.js)
    expect(by.symmetry).toMatchObject({ type: 'select', label: 'Shape Symmetry' });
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

  it('rows the page hides are left out, and come with the page (the Flatten band\'s real sync; its rows are now greyed, not hidden, while off)', () => {
    const p = open('panel-band');
    P.bandEnabled = false;
    syncFlattenBandUI({}, document);
    const off = sectionItems(p, 'panel-band', null).map((it) => it.id);
    expect(off).toContain('bandEnabled');
    expect(off).toContain('bandHeightIn'); // greyed rows stay on the page (Fred 2026-12-25); the ESP write skips a disabled control
    expect(p.querySelector('#bandHeightIn').disabled).toBe(true);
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
    const preview = { setOnGeometry: vi.fn() };
    const addDoc = vi.spyOn(document, 'addEventListener');
    const b = bindEspPanelSwitch(preview, { load });
    expect($('espPanelEnabled').checked).toBe(false);
    await tick(0);
    expect(load).not.toHaveBeenCalled();
    expect(b.loaded).toBe(false);
    expect(preview.setOnGeometry).not.toHaveBeenCalled();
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

  it('the preview calls no geometry hook until one is set, counts every change, and stopping the panel takes the hook away', async () => {
    const { TerrainPreview, noteGeometryChange } = await import('../bspline-frame-builder/b-spline-gen/html/core/preview/index.js');
    const fake = { _onGeometry: null, _geometryRev: 0 };
    noteGeometryChange(fake);
    expect(fake._geometryRev).toBe(1);
    const fn = vi.fn();
    TerrainPreview.prototype.setOnGeometry.call(fake, fn);
    noteGeometryChange(fake);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fake._geometryRev).toBe(2);
    TerrainPreview.prototype.setOnGeometry.call(fake, null);
    expect(fake._onGeometry).toBeNull();
    expect('renderForBoard' in TerrainPreview.prototype).toBe(false); // the picture path is gone
    const preview = { setOnGeometry: vi.fn() };
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    startEspPanel({ preview, container: $('espPanelSettings') });
    expect(preview.setOnGeometry).toHaveBeenLastCalledWith(expect.any(Function));
    stopEspPanel();
    expect(preview.setOnGeometry).toHaveBeenLastCalledWith(null);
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
    const preview = { setOnGeometry: vi.fn() };
    const s = startEspPanel({ preview, container: $('espPanelSettings'), win, storage: localStorage });
    expect(s.role).toBe('auto');
    expect(s.mode).toBe('preview');
    expect($('espPanelRole').value).toBe('auto');
    $('espPanelRole').value = 'palette';
    $('espPanelRole').dispatchEvent(new Event('change'));
    expect(s.mode).toBe('palette');
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBe('palette');
    expect(preview.setOnGeometry).toHaveBeenLastCalledWith(null);
  });
});

describe('the preview on the board: the board draws the piece itself (its model widget, esp32-lab SPEC 4.9 / 5.2)', () => {
  // the client's side of the link, as the profile gives it (no network)
  const fakeLink = () => ({
    state: 'linked', device: { screen: { w: 240, h: 320 } }, image: vi.fn(), model: vi.fn(async () => ({ t: 'meshed' })), set: vi.fn(), refresh: vi.fn(),
    placement: () => 'device', setPlacement: vi.fn(), update: vi.fn(), autoConnect: vi.fn(), destroy: vi.fn(),
    pushContext: vi.fn(() => ({ release: vi.fn(), update: vi.fn() })), connectControl: () => ({ remove: vi.fn() }),
  });
  /** A preview as TerrainPreview is to the panel: its geometry hook and counter, its board mesh (an open sheet here). */
  const boardPreview = ({ closed = false } = {}) => {
    const p = { hook: null, geometryRev: 0 };
    p.setOnGeometry = vi.fn((fn) => { p.hook = fn; });
    p.boardMesh = vi.fn(() => ({ positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]), closed }));
    p.change = () => { p.geometryRev++; p.hook?.(); }; // what update() / refreshFrame() do
    return p;
  };
  /** Linked in the Preview role, the first piece sent; the session's RUN through the profile's adapter. */
  const linkedPreview = (opts) => {
    vi.useFakeTimers();
    const preview = boardPreview(opts), link = fakeLink();
    let adapter = null;
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    startEspPanel({ preview, container: $('espPanelSettings'), mount: (_p, a) => { adapter = a; return link; } });
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    const run = (action, ev) => adapter.run(action, ev);
    const items = () => link.pushContext.mock.calls[0][0].panels[0].items();
    return { preview, link, run, items };
  };

  it('the 3D page is the model widget (no picture) in the start pose, above the zoom row; the piece goes once, at the quiet time after linking', () => {
    const { preview, link, items } = linkedPreview();
    const ctx = link.pushContext.mock.calls[0][0];
    expect(ctx.panels[0].header).toBe('Preview');
    const [model, row, ...more] = items();
    expect(more).toEqual([]);
    expect(model).toEqual({ type: 'model', id: PREVIEW_MODEL_ID, action: PREVIEW_POSE_ACTION, yaw: -17, pitch: 12, zoom: 1, x: 0, y: 0, solid: false, height: 242 });
    expect(items().some((it) => it.type === 'image')).toBe(false);
    expect(row).toEqual({ type: 'row', size: 'small', items: PREVIEW_ZOOM_BUTTONS.map((b) => ({ type: 'button', id: b.id, label: b.label, action: PREVIEW_ZOOM_ACTION })) });
    expect(link.model).toHaveBeenCalledTimes(1);
    const [id, mesh] = link.model.mock.calls[0];
    expect(id).toBe('piece');
    expect(mesh.positions).toBe(preview.boardMesh.mock.results[0].value.positions);
    expect(mesh.indices).toBe(preview.boardMesh.mock.results[0].value.indices);
    expect(link.image).not.toHaveBeenCalled();
    expect(link.refresh).toHaveBeenCalled(); // the open piece's solid: false goes with a layout
  });

  it('a burst of geometry changes sends the piece exactly once (debounced); a pose, a Zoom / Reset or a new layout sends none', () => {
    const { preview, link, run } = linkedPreview();
    expect(link.model).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 8; i++) { preview.change(); vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS / 4); }
    expect(link.model).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    expect(link.model).toHaveBeenCalledTimes(2);
    expect(preview.boardMesh).toHaveBeenCalledTimes(2);
    run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'pose', yaw: 30, pitch: 5, zoom: 2, x: 0.1, y: -0.2, final: false });
    run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'pose', yaw: 31, pitch: 5, zoom: 2, x: 0.1, y: -0.2, final: true });
    run(PREVIEW_ZOOM_ACTION, { id: 'preview3d.in', kind: 'tap' });
    run(PREVIEW_ZOOM_ACTION, { id: 'preview3d.reset', kind: 'tap' });
    link.pushContext.mock.calls[0][0].panels[0].items(); // a new layout
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS * 4);
    expect(link.model).toHaveBeenCalledTimes(2);
  });

  it('Zoom + / - step x1.1 from the board\'s last pose and Reset sets the start pose, through link.set; a pose kept from the board\'s events, never echoed', () => {
    const { link, run, items } = linkedPreview();
    expect(BOARD_ZOOM_STEP).toBe(1.1);
    const tap = (id) => run(PREVIEW_ZOOM_ACTION, { id, kind: 'tap' });
    const lastSet = () => link.set.mock.calls.at(-1)[0];
    tap('preview3d.in');
    expect(lastSet()).toEqual({ piece: { yaw: -17, pitch: 12, zoom: 1.1, x: 0, y: 0 } });
    // the board turned and zoomed it: a move, then the release -- kept, never set back (the client keeps a final pose in
    // its values itself, esp32-lab cc0ed35; our echo landed late and snapped the board back: Fred, "it jumps back")
    const n = link.set.mock.calls.length;
    run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'pose', yaw: 40, pitch: -8, zoom: 2, x: 0.25, y: -0.5, final: false });
    run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'pose', yaw: 41.5, pitch: -8, zoom: 2, x: 0.25, y: -0.5, final: true });
    expect(link.set.mock.calls.length).toBe(n);
    tap('preview3d.in');
    expect(lastSet().piece).toEqual({ yaw: 41.5, pitch: -8, zoom: expect.closeTo(2.2, 9), x: 0.25, y: -0.5 });
    tap('preview3d.out');
    tap('preview3d.out');
    expect(lastSet().piece.zoom).toBeCloseTo(2 / 1.1, 9);
    expect(items()[0]).toMatchObject({ yaw: 41.5, pitch: -8, x: 0.25, y: -0.5 }); // a new layout keeps the board's view
    tap('preview3d.reset');
    expect(lastSet()).toEqual({ piece: { ...BOARD_START_POSE } });
    expect(BOARD_START_POSE).toEqual({ yaw: -17, pitch: 12, zoom: 1, x: 0, y: 0 });
  });

  it('the piece goes with its content key (board-mesh.js boardMeshKey: Palette 0.65 kept pieces)', () => {
    const { preview, link } = linkedPreview();
    const sent = preview.boardMesh.mock.results[0].value;
    const [, , opts] = link.model.mock.calls[0];
    expect(opts).toEqual({ key: boardMeshKey(sent.positions, sent.indices) });
  });

  it('the zoom row is xsmall (28 px floor) only on a board whose hello lists it; the model gains the row\'s height; never xxsmall', () => {
    expect(PREVIEW_ZOOM_SIZES).toEqual(['xsmall', 'small']);
    const rowAndModel = (device) => {
      stopEspPanel();
      const { link, items } = linkedPreview();
      link.device = device;
      const [model, row] = items();
      return { size: row.size, height: model.height };
    };
    expect(rowAndModel({ screen: { w: 240, h: 320 }, sizes: ['xxsmall', 'xsmall', 'small', 'normal', 'large'] })).toEqual({ size: 'xsmall', height: 249 });
    expect(rowAndModel({ screen: { w: 240, h: 320 }, sizes: ['small', 'normal', 'large'] })).toEqual({ size: 'small', height: 242 }); // a 0.64 board
    expect(rowAndModel({ screen: { w: 240, h: 320 } })).toEqual({ size: 'small', height: 242 }); // no sizes in its hello
    expect(rowAndModel({ screen: { w: 240, h: 320 }, sizes: ['xxsmall', 'small'] })).toEqual({ size: 'small', height: 242 });
  });

  it('the piece\'s colour (preview.boardColour) goes to the model widget and into the layouts; a drape change sends the new colour, not the piece', () => {
    vi.useFakeTimers();
    const preview = boardPreview(), link = fakeLink();
    let colour = '#a5432e';
    preview.boardColour = vi.fn(() => colour);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    startEspPanel({ preview, container: $('espPanelSettings'), mount: () => link });
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    const items = () => link.pushContext.mock.calls[0][0].panels[0].items();
    expect(link.set).toHaveBeenCalledWith({ piece: { color: '#a5432e' } });
    expect(items()[0].color).toBe('#a5432e');
    expect(link.model).toHaveBeenCalledTimes(1);
    // a palette change: the drape only (setDrapeTexture calls the hook, geometryRev unchanged)
    colour = '#8f8f8a';
    preview.hook();
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    expect(link.set).toHaveBeenLastCalledWith({ piece: { color: '#8f8f8a' } });
    expect(items()[0].color).toBe('#8f8f8a');
    expect(link.model).toHaveBeenCalledTimes(1);
    // the same colour again: nothing sent
    const n = link.set.mock.calls.length;
    preview.hook();
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    expect(link.set.mock.calls.length).toBe(n);
  });

  it('a closed piece: solid true; geometry changed while the board showed something else goes when it shows the piece again', () => {
    vi.useFakeTimers();
    const preview = boardPreview({ closed: true }), link = fakeLink();
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const s = startEspPanel({ preview, container: $('espPanelSettings'), mount: () => link });
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS * 2);
    expect(link.model).not.toHaveBeenCalled(); // the board shows no piece
    preview.change();
    s.setMode('preview');
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    expect(link.model).toHaveBeenCalledTimes(1);
    const panel = link.pushContext.mock.calls.at(-1)[0].panels[0];
    expect(panel.items()[0].solid).toBe(true);
  });
});

describe('Palette 0.67 boards (esp32-lab 9f38eff): full colour and the board\'s own hold-reset', () => {
  const hello = (fw, sizes = ['xxsmall', 'xsmall', 'small', 'normal', 'large']) => ({ t: 'hello', device: { name: 'ESP Panel', fw }, screen: { w: 240, h: 320 }, sizes });
  const fakeLink = (fw) => ({
    state: 'linked', device: hello(fw), image: vi.fn(), model: vi.fn(async () => ({ t: 'meshed' })), set: vi.fn(), refresh: vi.fn(),
    placement: () => 'device', setPlacement: vi.fn(), update: vi.fn(), autoConnect: vi.fn(), destroy: vi.fn(),
    pushContext: vi.fn(() => ({ release: vi.fn(), update: vi.fn() })), connectControl: () => ({ remove: vi.fn() }),
  });
  /** A preview with two triangles; `faces` = what boardMesh({ colours: true }) gives now (TerrainPreview: boardFaceColours). */
  const colouredPreview = () => {
    const p = { hook: null, geometryRev: 0, faces: { colors: ['#a5432e', '#d4b896'], faceColor: Uint8Array.from([0, 1]) } };
    p.setOnGeometry = vi.fn((fn) => { p.hook = fn; });
    p.boardMesh = vi.fn((o) => ({ positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]), closed: false, triangles: 2,
      ...(o?.colours ? { faces: p.faces } : {}) }));
    p.boardColour = vi.fn(() => '#a5432e');
    return p;
  };
  const linked = (fw) => {
    vi.useFakeTimers();
    const preview = colouredPreview(), link = fakeLink(fw);
    let adapter = null;
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    startEspPanel({ preview, container: $('espPanelSettings'), mount: (_p, a) => { adapter = a; return link; } });
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    const run = (action, ev) => adapter.run(action, ev);
    const items = () => link.pushContext.mock.calls[0][0].panels[0].items();
    return { preview, link, run, items };
  };

  it('the features are declared by firmware; the version compares number by number (the hello\'s device.fw)', () => {
    expect(BOARD_FW_FEATURES).toEqual({ faceColours: '0.67', holdReset: '0.67', fineInput: '0.72' });
    expect([fwAtLeast('0.67', '0.67'), fwAtLeast('0.70', '0.67'), fwAtLeast('1.0', '0.67'), fwAtLeast('0.66', '0.67'), fwAtLeast('0.7', '0.67'), fwAtLeast(undefined, '0.67')])
      .toEqual([true, true, true, false, false, false]); // '0.7': 7 < 67, number by number, as the client's own fwAtLeast reads it
  });

  it('fw 0.67: the piece goes with colors + faceColor (one index a triangle, <= 256 colours) and a key that holds them', () => {
    const { preview, link } = linked('0.67');
    expect(link.model).toHaveBeenCalledTimes(1);
    expect(preview.boardMesh).toHaveBeenLastCalledWith({ colours: true });
    const [id, mesh, opts] = link.model.mock.calls[0];
    expect(id).toBe(PREVIEW_MODEL_ID);
    expect(opts.colors).toEqual(['#a5432e', '#d4b896']);
    expect(opts.faceColor).toBeInstanceOf(Uint8Array);
    expect(opts.faceColor.length).toBe(mesh.indices.length / 3);
    expect(opts.key).toBe(boardMeshKey(mesh.positions, mesh.indices, preview.faces));
    expect(opts.key).not.toBe(boardMeshKey(mesh.positions, mesh.indices));
    expect(opts.key).toMatch(/^c1\./);
  });

  it('fw 0.65: exactly as before -- the key alone, no colours asked of the preview, the one colour on the widget', () => {
    const { preview, link, items } = linked('0.65');
    expect(preview.boardMesh).toHaveBeenCalledWith();
    const [, mesh, opts] = link.model.mock.calls[0];
    expect(opts).toEqual({ key: boardMeshKey(mesh.positions, mesh.indices) });
    expect(link.set).toHaveBeenCalledWith({ piece: { color: '#a5432e' } });
    expect(items()[0].color).toBe('#a5432e');
  });

  it('fw 0.67: a paint change (the drape hook, the same geometry) with new colours sends the piece again under a new key; the same colours send nothing', () => {
    const { preview, link } = linked('0.67');
    const first = link.model.mock.calls[0][2].key;
    preview.hook();
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    expect(link.model).toHaveBeenCalledTimes(1);
    preview.faces = { colors: ['#a5432e', '#2e6da5'], faceColor: Uint8Array.from([0, 1]) };
    preview.hook();
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    expect(link.model).toHaveBeenCalledTimes(2);
    const second = link.model.mock.calls[1][2];
    expect(second.colors).toEqual(['#a5432e', '#2e6da5']);
    expect(second.key).not.toBe(first);
    // one face's colour index changed, the palette the same: a new key too
    preview.faces = { colors: ['#a5432e', '#2e6da5'], faceColor: Uint8Array.from([1, 1]) };
    preview.hook();
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    expect(link.model).toHaveBeenCalledTimes(3);
    expect(link.model.mock.calls[2][2].key).not.toBe(second.key);
  });

  it('fw 0.67: no zoom row -- the model alone fills the Preview page, in the START pose; fw 0.65: the row as before', () => {
    const now = linked('0.67').items();
    expect(now).toEqual([{ type: 'model', id: PREVIEW_MODEL_ID, action: PREVIEW_POSE_ACTION, ...BOARD_START_POSE, solid: false, color: '#a5432e', fill: true }]);
    stopEspPanel();
    const old = linked('0.65').items();
    expect(old).toHaveLength(2);
    expect(old[0]).toEqual({ type: 'model', id: PREVIEW_MODEL_ID, action: PREVIEW_POSE_ACTION, ...BOARD_START_POSE, solid: false, color: '#a5432e', height: 249 });
    expect(old[1]).toEqual({ type: 'row', size: 'xsmall', items: PREVIEW_ZOOM_BUTTONS.map((b) => ({ type: 'button', id: b.id, label: b.label, action: PREVIEW_ZOOM_ACTION })) });
    // with a Back row above it (the menu's 3D view) the model takes the height less the Back, no zoom row
    expect(previewImageHeight(320, { backRow: true, zoomSize: null })).toBe(320 - 26 - 8 - 4 - 48);
    expect(previewImageHeight(320, { backRow: true, zoomSize: 'xsmall' })).toBe(320 - 26 - 8 - 4 - 33 - 48);
  });

  it('fw 0.67: the layout item keeps the START pose (the board\'s hold resets to it) while the board\'s own pose rides in the values', () => {
    const { link, run, items } = linked('0.67');
    run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'pose', yaw: 40, pitch: -8, zoom: 2, x: 0.25, y: -0.5, final: true });
    expect(link.set.mock.calls.some(([v]) => v.piece?.yaw === 40)).toBe(false); // the client keeps it in its values itself (cc0ed35)
    expect(items()[0]).toMatchObject(BOARD_START_POSE);
    stopEspPanel();
    // a 0.65 board has no hold: its item follows the board's pose, as before
    const old = linked('0.65');
    old.run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'pose', yaw: 40, pitch: -8, zoom: 2, x: 0.25, y: -0.5, final: true });
    expect(old.items()[0]).toMatchObject({ yaw: 40, pitch: -8, zoom: 2, x: 0.25, y: -0.5 });
  });

  it('a hold on the model: the app\'s pose record goes back to the start pose (sent only when the board\'s final pose did not say so)', () => {
    const { link, run } = linked('0.67');
    const n = link.set.mock.calls.length;
    run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'pose', yaw: 40, pitch: -8, zoom: 2, x: 0.25, y: -0.5, final: true });
    // the board resets itself: its final pose (the item's), then the hold event -- nothing to send
    run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'pose', ...BOARD_START_POSE, final: true });
    run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'hold' });
    expect(link.set.mock.calls.length).toBe(n);
    // the pose lost on the way: the hold alone sets the record (and the values) to the start pose
    run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'pose', yaw: 10, pitch: 3, zoom: 1.5, x: 0, y: 0, final: true });
    run(PREVIEW_POSE_ACTION, { id: PREVIEW_MODEL_ID, kind: 'hold' });
    expect(link.set).toHaveBeenLastCalledWith({ piece: { ...BOARD_START_POSE } });
    // and the record is what later steps build on: a 0.65-style zoom step from it (the action still runs if sent)
    run(PREVIEW_ZOOM_ACTION, { id: 'preview3d.in', kind: 'tap' });
    expect(link.set).toHaveBeenLastCalledWith({ piece: { ...BOARD_START_POSE, zoom: BOARD_START_POSE.zoom * BOARD_ZOOM_STEP } });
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

describe('another tab\'s hello on a shared Bluetooth link (esp32-lab 901c2de, Palette 0.86)', () => {
  it('a linked app hears a board hello it did not ask for: no new layout, no change of state (Chrome shares one Bluetooth link between tabs)', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    await tick(50);
    const layouts = board.layouts().length, sent = board.sent.length;
    board.socket.onmessage({ data: JSON.stringify({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, max: 65536 }) });
    await tick(50);
    expect(s.status.state).toBe('linked');
    expect(board.layouts().length).toBe(layouts);
    expect(board.sent.length).toBe(sent);
    stopEspPanel();
  });
});

describe('Settings > Connect ESP panel: a board updating itself (esp32-lab 17d8e5b, Palette 0.81)', () => {
  it('the link reads connecting with its progress IN THE VISIBLE TEXT (a phone shows no tooltip; esp32-lab f5b054f), not a frozen "linked"', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    const s = startEspPanel({ container: $('espPanelSettings') });
    s.connectWifi();
    await linked(s);
    const text = () => $('espPanelConnect').querySelector('.esp-connect-text');
    board.socket.onmessage({ data: JSON.stringify({ t: 'updating', pct: 40, what: 'firmware' }) });
    await tick(0);
    expect(s.status.state).toBe('connecting');
    expect(s.status.message).toBe('the board is updating: 40 %');
    expect(text().textContent).toBe('ESP panel: board updating 40 %');
    stopEspPanel();
  });
});

describe('Settings > Connect ESP panel over USB (esp32-lab cc034d5, Palette 0.80; Fred: "je veux android usb"); one Connect, USB first, Wi-Fi then Bluetooth (5fbbcab)', () => {
  /** A board on the computer's USB (Web Serial): one port of Espressif's vendor id; newline JSON both ways, as its
   *  Wi-Fi socket; a hello answered with a 0.80 hello. `lines` is every message from the app. */
  function serialBoard({ allowed = false } = {}) {
    const board = { lines: [], asked: 0, opened: null };
    let rx;
    const enc = new TextEncoder(), dec = new TextDecoder();
    let buf = '';
    const port = {
      getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }),
      readable: null, writable: null,
      async open(o) {
        board.opened = o;
        port.readable = new ReadableStream({ start(c) { rx = c; } });
        port.writable = new WritableStream({ write(chunk) {
          buf += dec.decode(chunk, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
            if (!line.trim()) continue;
            const m = JSON.parse(line);
            board.lines.push(m);
            if (m.t === 'hello') setTimeout(() => rx.enqueue(enc.encode(JSON.stringify({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake USB)', fw: '0.80' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, max: 65536 }) + '\n')), 0);
          }
        } });
      },
      async close() {},
    };
    board.serial = { getPorts: async () => (allowed ? [port] : []), requestPort: async (o) => { board.asked++; board.filters = o?.filters; return port; } };
    return board;
  }

  /** The page's navigator as plain data (happy-dom's getters cannot be copied), with `over` on top: no USB unless given. */
  const fakeNavigator = (over) => ({ userAgent: navigator.userAgent, language: 'en-US', languages: ['en-US'], platform: 'Win32', maxTouchPoints: 0, onLine: true, ...over });

  it('a computer browser with Web Serial: the control has a USB button; a tap picks the Espressif board and links over the cable', async () => {
    const board = serialBoard();
    vi.stubGlobal('navigator', fakeNavigator({ serial: board.serial, userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131' }));
    const s = startEspPanel({ container: $('espPanelSettings') });
    const control = () => $('espPanelConnect').querySelector('.esp-connect');
    const usb = [...control().querySelectorAll('button')].find((b) => b.textContent === 'Connect (USB)');
    expect(usb).toBeTruthy();
    usb.click();
    await vi.waitFor(() => expect(s.status.state).toBe('linked'));
    expect(board.asked).toBe(1);
    expect(board.filters).toEqual([{ usbVendorId: 0x303a }]);
    expect(control().querySelector('.esp-connect-text').textContent).toBe('ESP panel: linked (USB)');
    // the app speaks over the cable as over Wi-Fi: its hello, then its layout
    expect(board.lines[0]).toMatchObject({ t: 'hello', app: { id: 'bspline-generator' } });
    await vi.waitFor(() => expect(board.lines.some((m) => m.t === 'layout')).toBe(true));
    stopEspPanel();
  });

  it('USB first (Fred: "Usb first, Wifi then blutooth"): the app opens with an allowed board on the cable -- it links over it by itself, no chooser, no tap, Wi-Fi never tried', async () => {
    const board = serialBoard({ allowed: true });
    vi.stubGlobal('navigator', fakeNavigator({ serial: board.serial, userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131' }));
    const ws = fakeBoard();
    vi.stubGlobal('WebSocket', ws.WS);
    const s = startEspPanel({ container: $('espPanelSettings') });
    await vi.waitFor(() => expect(s.status.state).toBe('linked'));
    expect(board.asked).toBe(0);
    expect(ws.socket).toBeFalsy();
    expect($('espPanelConnect').querySelector('.esp-connect-text').textContent).toBe('ESP panel: linked (USB)');
    stopEspPanel();
  });

  it('a Connect tapped while the app is still linking over the cable by itself (just opened): one link, it ends linked (USB)', async () => {
    const board = serialBoard({ allowed: true });
    vi.stubGlobal('navigator', fakeNavigator({ serial: board.serial, userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131' }));
    const ws = fakeBoard();
    vi.stubGlobal('WebSocket', ws.WS);
    const s = startEspPanel({ container: $('espPanelSettings') });
    $('espPanelConnect').querySelector('.esp-connect .esp-connect-button').click(); // at once: the quiet USB reconnect is in flight
    await vi.waitFor(() => expect(s.status.state).toBe('linked'));
    await tick(100);
    expect(s.status.state).toBe('linked');
    expect($('espPanelConnect').querySelector('.esp-connect-text').textContent).toBe('ESP panel: linked (USB)');
    expect(board.lines.filter((m) => m.t === 'hello')).toHaveLength(1);
    expect(board.asked).toBe(0);
    stopEspPanel();
  });

  it('a Stop while Connect is still asking the USB ports (a slow getPorts): the connect ends there -- no Wi-Fi socket, no hello, off (esp32-lab 25a76b6)', async () => {
    const board = serialBoard({ allowed: false });
    const slow = board.serial.getPorts;
    vi.stubGlobal('navigator', fakeNavigator({ serial: { ...board.serial, getPorts: () => new Promise((r) => setTimeout(() => r(slow()), 300)) }, userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131' }));
    const ws = fakeBoard();
    vi.stubGlobal('WebSocket', ws.WS);
    const s = startEspPanel({ container: $('espPanelSettings') });
    await tick(700); // the quiet start's own USB look is over
    const button = () => $('espPanelConnect').querySelector('.esp-connect .esp-connect-button');
    button().click(); // Connect: the USB look starts (300 ms)
    await tick(20);
    expect(s.status.state).toBe('connecting');
    s.disconnect(); // Stop, before the ports answer
    await tick(700);
    expect(ws.socket).toBeFalsy();
    expect(s.status.state).toBe('off');
    stopEspPanel();
  });

  it('Connect with no board on the cable: on to Wi-Fi (an http page: our board address), the USB chooser never opened', async () => {
    const board = serialBoard({ allowed: false });
    vi.stubGlobal('navigator', fakeNavigator({ serial: board.serial, userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131' }));
    const ws = fakeBoard();
    vi.stubGlobal('WebSocket', ws.WS);
    const s = startEspPanel({ container: $('espPanelSettings') });
    $('espPanelConnect').querySelector('.esp-connect .esp-connect-button').click();
    await vi.waitFor(() => expect(ws.socket?.url).toBe('ws://esp32-lab.local:82/panel'));
    await linked(s);
    expect(board.asked).toBe(0);
    expect($('espPanelConnect').querySelector('.esp-connect-text').textContent).toBe('ESP panel: linked (Wi-Fi)');
    stopEspPanel();
  });

  it('a browser with no USB for pages: no USB button', () => {
    vi.stubGlobal('navigator', fakeNavigator({}));
    startEspPanel({ container: $('espPanelSettings') });
    const labels = [...$('espPanelConnect').querySelectorAll('.esp-connect button')].map((b) => b.textContent);
    expect(labels).not.toContain('Connect (USB)');
    stopEspPanel();
  });
});

/** A board that keeps pieces (Palette 0.65, SPEC 4.9) over its sockets, as the real one does over a page reload: its hello
 *  lists the sizes and fw 0.65, then `kept`; it answers a keyed ask (`use`) with have true / false and each level with
 *  `meshed`. `log` is every message from the app, socket by socket. */
function keepingBoard() {
  const board = { kept: {}, log: [], socket: null, sockets: 0 };
  class FakeWS {
    constructor(url) { this.url = url; this.n = ++board.sockets; board.socket = this; setTimeout(() => this.onopen?.(), 0); }
    reply(m) { setTimeout(() => this.onmessage?.({ data: JSON.stringify(m) }), 0); }
    send(data) {
      if (typeof data !== 'string') return;
      for (const line of data.split('\n').filter(Boolean)) {
        const m = JSON.parse(line);
        board.log.push({ socket: this.n, ...m });
        if (m.t === 'hello') {
          this.reply({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)', fw: '0.65' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, sizes: ['xxsmall', 'xsmall', 'small', 'normal', 'large'], max: 65536 });
          this.reply({ t: 'kept', models: { ...board.kept } });
        } else if (m.t === 'mesh' && m.use) {
          const have = board.kept[m.id] === m.key;
          this.reply({ t: 'meshed', id: m.id, key: m.key, have, ...(have ? { level: 'full', nv: 4, nt: 2 } : {}) });
        } else if (m.t === 'mesh' && m.data) {
          if (m.nv !== undefined) this.level = { key: m.key, nv: m.nv, nt: m.nt };
          if (!m.more) { if (m.level === 'full' && this.level.key) board.kept[m.id] = this.level.key; this.reply({ t: 'meshed', id: m.id, level: m.level, nv: this.level.nv, nt: this.level.nt }); }
        }
      }
    }
    close() { setTimeout(() => this.onclose?.(), 0); }
  }
  board.WS = FakeWS;
  board.meshes = (socket) => board.log.filter((m) => m.socket === socket && m.t === 'mesh');
  return board;
}

describe('kept pieces (Palette 0.65): after a reload the board shows the piece it kept, nothing sent again', () => {
  it('the first page sends the piece with its key; the reloaded page asks, the board has it: no mesh data on the link', async () => {
    const board = keepingBoard();
    vi.stubGlobal('WebSocket', board.WS);
    const mesh = { positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), closed: false };
    const page = async () => {
      const preview = { setOnGeometry: vi.fn(), geometryRev: 1, boardMesh: () => ({ ...mesh, positions: mesh.positions.slice(), indices: mesh.indices.slice() }) };
      localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
      const s = startEspPanel({ preview, container: $('espPanelSettings') });
      for (let i = 0; i < 50 && s.status.state !== 'linked'; i++) await tick(20); // a reload links by itself (the client's autoConnect)
      if (s.status.state !== 'linked') { s.connectWifi(); await linked(s); }
      for (let i = 0; i < 100 && !board.meshes(board.sockets).some((m) => m.use || m.data); i++) await tick(20);
      await tick(PREVIEW_DEBOUNCE_MS);
      return s;
    };
    await page();
    const key = boardMeshKey(mesh.positions, mesh.indices);
    const first = board.meshes(1);
    expect(first[0]).toMatchObject({ t: 'mesh', id: 'piece', key, use: true }); // asked first: the board had none
    expect(first.filter((m) => m.data).length).toBeGreaterThan(0);
    expect(first.find((m) => m.data)).toMatchObject({ key, nv: 4, nt: 2 });
    expect(board.kept).toEqual({ piece: key });
    stopEspPanel(); // the page goes (a reload)
    await tick(20);
    await page();
    const second = board.meshes(2);
    expect(board.sockets).toBe(2);
    expect(second).toEqual([{ socket: 2, t: 'mesh', id: 'piece', key, use: true }]); // the ask only, no level
  });
});

describe('the cloud link (Palette 0.64, SPEC 8.4): an https page with no Bluetooth (the iPad) pairs with the board\'s code', () => {
  it('Settings\' Connect asks the code through the app\'s askText, pairs on the worker, links over the cloud', async () => {
    expect(ESP_CLOUD_CODE_PROMPT).toBe('Cloud code shown on the board (6 digits):');
    const asked = [];
    vi.stubGlobal('prompt', (label, now) => { asked.push([label, now]); return '123456'; });
    vi.stubGlobal('location', { protocol: 'https:', host: 'bspline-generator.pages.dev', href: 'https://bspline-generator.pages.dev/' });
    const calls = [];
    vi.stubGlobal('fetch', vi.fn(async (url, init) => { calls.push([String(url), init]); return new Response(JSON.stringify({ board: 'b1', name: 'ESP Panel', token: 'T0K' }), { status: 200 }); }));
    const board = fakeBoard();
    board.WS.prototype.close = function close() { setTimeout(() => this.onclose?.({ code: 1000, reason: '' }), 0); }; // a browser's close event
    vi.stubGlobal('WebSocket', board.WS);
    expect(navigator.bluetooth).toBeUndefined();
    const s = startEspPanel({ container: $('espPanelSettings') });
    const control = () => $('espPanelConnect').querySelector('.esp-connect');
    control().querySelector('.esp-connect-button').click();
    await linked(s);
    expect(asked).toEqual([[ESP_CLOUD_CODE_PROMPT, '']]);
    const pair = calls.find(([u]) => u.endsWith('/panel/pair'));
    expect(pair[0]).toBe('https://projects-dansemur.dansemur.workers.dev/panel/pair');
    expect(JSON.parse(pair[1].body)).toEqual({ code: '123456', app: ESP_PANEL_APP.id });
    expect(board.socket.url).toBe('wss://projects-dansemur.dansemur.workers.dev/panel/app?token=T0K');
    expect(s.status.state).toBe('linked');
    expect(control().querySelector('.esp-connect-text').textContent).toBe('ESP panel: linked (cloud)');
    expect(typeof ESP_PANEL_CONNECT.askCode).toBe('function');
  });
});

describe('Palette 0.72-0.73 boards (esp32-lab 76df515): the fine input, built a slice at a time', () => {
  const hello = (fw) => ({ t: 'hello', device: { name: 'ESP Panel', fw }, screen: { w: 240, h: 320 }, sizes: ['xxsmall', 'xsmall', 'small', 'normal', 'large'] });
  const fakeLink = (fw) => ({
    state: 'linked', device: hello(fw), image: vi.fn(), model: vi.fn(async () => ({ t: 'meshed' })), set: vi.fn(), refresh: vi.fn(),
    placement: () => 'device', setPlacement: vi.fn(), update: vi.fn(), autoConnect: vi.fn(), destroy: vi.fn(),
    pushContext: vi.fn(() => ({ release: vi.fn(), update: vi.fn() })), connectControl: () => ({ remove: vi.fn() }),
  });
  const piece = (z) => ({ positions: new Float32Array([0, 0, z, 1, 0, 0, 0, 1, 0, 1, 1, 0]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]), closed: false, triangles: 2,
    faces: { colors: ['#a5432e', '#d4b896'], faceColor: Uint8Array.from([0, 1]) } });
  /** A preview whose fine piece takes `steps` yields (each 5 ms of the clock) and is piece(z) for its geometryRev z. */
  const finePreview = (steps = 10) => {
    const p = { hook: null, geometryRev: 0, started: 0 };
    p.setOnGeometry = vi.fn((fn) => { p.hook = fn; });
    p.boardMesh = vi.fn(() => piece(-1));
    p.boardColour = vi.fn(() => '#a5432e');
    p.boardMeshSteps = vi.fn(function* steps_(o) { p.started++; const z = p.geometryRev; for (let i = 0; i < steps; i++) { clock += 5; yield; } return piece(z); });
    return p;
  };
  let clock = 0;
  const linked = (fw, preview = finePreview()) => {
    vi.useFakeTimers();
    clock = 0;
    vi.spyOn(window.performance, 'now').mockImplementation(() => clock);
    const link = fakeLink(fw);
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'preview');
    startEspPanel({ preview, container: $('espPanelSettings'), mount: () => link });
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    return { preview, link };
  };

  it('fw 0.73: the piece is the preview\'s boardMeshSteps, run BOARD_FINE_SLICE_MS at a time with a timer between slices, then sent with its colours and key', () => {
    const { preview, link } = linked('0.73');
    expect(BOARD_FINE_SLICE_MS).toBe(8);
    expect(preview.boardMeshSteps).toHaveBeenCalledWith({ colours: true });
    expect(preview.boardMesh).not.toHaveBeenCalled();
    expect(link.model).not.toHaveBeenCalled(); // 10 steps of 5 ms: more than one slice, the page drew in between
    const slices = (n) => { for (let i = 0; i < n; i++) vi.advanceTimersByTime(1); };
    slices(3);
    expect(link.model).not.toHaveBeenCalled(); // still being built: 4 slices so far
    slices(5);
    expect(link.model).toHaveBeenCalledTimes(1);
    const [, mesh, opts] = link.model.mock.calls[0], p = piece(0);
    expect(Array.from(mesh.positions)).toEqual(Array.from(p.positions));
    expect(opts).toEqual({ key: boardMeshKey(p.positions, p.indices, p.faces), colors: p.faces.colors, faceColor: p.faces.faceColor });
    expect(opts.fine).toBeUndefined(); // the client's own fine target and zoom budget (SPEC 4.9)
  });

  it('4da8f10 lightMask: the piece\'s light flags go to link.model with it (the light level shows the relief\'s face only)', () => {
    const p = finePreview(1), lightMask = Uint8Array.from([1, 0]);
    p.boardMeshSteps = vi.fn(function* steps_() { yield; return { ...piece(p.geometryRev), lightMask }; });
    const { link } = linked('0.76', p);
    vi.advanceTimersByTime(5);
    expect(link.model).toHaveBeenCalledTimes(1);
    const [, , opts] = link.model.mock.calls[0];
    expect(opts.lightMask).toBe(lightMask);
    expect(opts.faceColor).toBeInstanceOf(Uint8Array);
  });

  it('esp32-lab 5968f83 zoomMesh: the piece\'s zoomSteps goes to link.model as o.zoomMesh -- the region and the terrain sampled now, run a slice at a time; a newer piece drops it', async () => {
    const p = finePreview(1), finer = { positions: new Float32Array(9), indices: Uint32Array.from([0, 1, 2]), faceColor: Uint8Array.from([1]) };
    const zoomSteps = vi.fn(function* zs() { for (let i = 0; i < 6; i++) { clock += 5; yield; } return finer; });
    p.boardMeshSteps = vi.fn(function* steps_() { yield; return { ...piece(p.geometryRev), lightMask: Uint8Array.from([1, 1]), zoomSteps }; });
    const { link } = linked('0.79', p);
    vi.advanceTimersByTime(5);
    expect(link.model).toHaveBeenCalledTimes(1);
    const [, , opts] = link.model.mock.calls[0];
    expect(typeof opts.zoomMesh).toBe('function');
    const region = { lo: [0, 0, 0], hi: [1, 1, 1], pixel: 0.002 };
    const answer = opts.zoomMesh(region);
    expect(zoomSteps).toHaveBeenCalledWith(region, expect.any(Function)); // terrain.js terrainHeightAt over P, read with the piece
    for (let i = 0; i < 6; i++) vi.advanceTimersByTime(1); // BOARD_FINE_SLICE_MS a slice: the page drew in between
    await expect(answer).resolves.toBe(finer);
    // a newer piece went to the board: the older piece's zoom answers null (the client keeps to the newer piece)
    p.geometryRev = 1; p.hook(); vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS); for (let i = 0; i < 20; i++) vi.advanceTimersByTime(1);
    expect(link.model).toHaveBeenCalledTimes(2);
    await expect(opts.zoomMesh(region)).resolves.toBeNull();
    expect(typeof link.model.mock.calls[1][2].zoomMesh).toBe('function'); // the newer piece's own
    // (a piece without zoomSteps: no zoomMesh -- the first test above, its opts exactly { key, colors, faceColor })
  });

  it('fw 0.73: a geometry change while the fine piece is being built drops it -- only the newer piece goes to the board', () => {
    const { preview, link } = linked('0.73');
    vi.advanceTimersByTime(1);
    preview.geometryRev = 1; preview.hook();
    vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS);
    for (let i = 0; i < 20; i++) vi.advanceTimersByTime(1);
    expect(preview.started).toBe(2);
    expect(link.model).toHaveBeenCalledTimes(1);
    expect(link.model.mock.calls[0][1].positions[2]).toBe(1); // piece(1): the newer geometry
  });

  it('fw 0.67 and older: exactly as before -- one boardMesh, no fine piece built', () => {
    const { preview, link } = linked('0.67');
    expect(preview.boardMeshSteps).not.toHaveBeenCalled();
    expect(preview.boardMesh).toHaveBeenLastCalledWith({ colours: true });
    expect(link.model).toHaveBeenCalledTimes(1);
    expect([fwAtLeast('0.72', BOARD_FW_FEATURES.fineInput), fwAtLeast('0.73', BOARD_FW_FEATURES.fineInput), fwAtLeast('0.71', BOARD_FW_FEATURES.fineInput)]).toEqual([true, true, false]);
  });
});

describe('the vendored client is the esp32-lab one, unchanged', () => {
  it('matches the hashes noted in main/esp-panel-vendor/README.md (esp32-lab: espPanel.js b241394, panelProfile.js 9e2e8a0)', () => {
    const readme = readFileSync(`${APP}/main/esp-panel-vendor/README.md`, 'utf8');
    expect(readme).toContain('`espPanel.js` at commit **b241394**');
    expect(readme).toContain('`panelProfile.js` at commit **9e2e8a0**');
    for (const f of ['espPanel.js', 'panelProfile.js']) {
      const sha = createHash('sha256').update(readFileSync(`${APP}/main/esp-panel-vendor/${f}`)).digest('hex');
      expect(readme).toContain(`| ${f} | ${sha} |`);
    }
  });

  it('the profile passes the client\'s model() and set() through (a2f135e): the 3D piece and its view', () => {
    const p = mountPanelProfile({ app: ESP_PANEL_APP, panels: [] }, { get: () => undefined, run: () => {} }, { autoConnect: false });
    try {
      expect(typeof p.model).toBe('function');
      expect(typeof p.set).toBe('function');
    } finally { p.destroy(); }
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
    expect(page(board).header).toBe('FLAT BORDER');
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
    const preview = { setOnGeometry: vi.fn() };
    const { board, s } = await start({ preview });
    expect(preview.setOnGeometry).not.toHaveBeenCalled();
    board.event({ id: 'esp.menu.root', kind: 'select', row: 'esp.view3d' });
    await settle();
    expect(page(board).header).toBe('3D view');
    expect(page(board).back).toEqual({ id: 'esp.menu.back' });
    // Back is in the title bar: the board's own 3D piece fills the page above its zoom row
    expect(page(board).items).toEqual([{ type: 'model', id: PREVIEW_MODEL_ID, yaw: -17, pitch: 12, zoom: 1, x: 0, y: 0, height: 242 },
      { type: 'row', size: 'small', items: PREVIEW_ZOOM_BUTTONS.map((b) => ({ type: 'button', id: b.id, label: b.label })) }]);
    expect(preview.setOnGeometry).toHaveBeenLastCalledWith(expect.any(Function));
    board.event({ id: 'esp.menu.back', kind: 'tap' });
    await settle();
    expect(s.menu.level).toBe('root');
    expect(preview.setOnGeometry).toHaveBeenLastCalledWith(null);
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
