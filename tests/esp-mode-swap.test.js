/**
 * The ESP board's TWO-MODE SWAP (owner 2026-12-21: flip between two layouts quickly, e.g. the canvas on the board vs the
 * menus on it). Settings: the main mode (the tiles) and an ALTERNATE (a compact pick among the same modes, or None),
 * stored per device (main/esp-panel-content.js ESP_PANEL_ALT_KEY). The swap: the header's button (linked + an alternate),
 * the board menu's Swap row, the board's key 1 = BOOT (ESP_PANEL_KEYS; owner 2026-12-22: BOOT only for now, PWR left alone). The swap stores the
 * whole SET in force (role, board set, the content types' hide switches as stored), so a Custom one comes back exactly.
 * The REAL palette body; the vendored client runs against a fake WebSocket that answers like the device.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
import { initBrickPanel } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { initEditorToolBar } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { initArtTabs } from '../bspline-frame-builder/b-spline-gen/html/main/art-tabs.js';
import { loadOverrides, saveOverrides, setHideInApp, releaseHeldModifiers, ESP_PANEL_OVERRIDES_KEY } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-items.js';
import { startEspPanel, stopEspPanel, ESP_PANEL_ROLE_KEY, TYPE_PAGE_IDS, ESP_HEADER_SWAP, ESP_PANEL_KEYS } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel.js';
import { ESP_PANEL_BOARD_KEY, ESP_PANEL_ALT_KEY, ESP_MODES } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-content.js';
import { MENU_ROOT_ROWS } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-menu.js';
import { UI_ICONS } from '../bspline-frame-builder/b-spline-gen/html/core/icons.js';
import { LUCIDE_SVG } from '../bspline-frame-builder/b-spline-gen/html/core/lucide-svg.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const CHANGE_WAIT = 160;
const HIDDEN = 'data-esp-hidden-in-app';
const linked = async (s) => { for (let i = 0; i < 250 && s.status.state !== 'linked'; i++) await tick(20); await tick(0); };
const flat = (items) => items.flatMap((it) => (it.items ? flat(it.items) : [it]));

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
  board.lastLayout = () => board.sent.filter((m) => m.t === 'layout').at(-1);
  board.value = (id) => board.sent.filter((m) => m.t === 'set' && m.values[id] && 'value' in m.values[id]).at(-1)?.values[id].value;
  board.event = (ev) => board.socket.onmessage({ data: JSON.stringify({ t: 'event', rev: board.lastLayout().rev, ...ev }) });
  return board;
}
// happy-dom drops a MutationObserver's records after a GC (tests/esp-panel-editor.test.js): the session's observer is kept
const OBSERVERS = new Set();
const RealMutationObserver = globalThis.MutationObserver;
class KeptMutationObserver extends RealMutationObserver {
  constructor(cb) { super(cb); this.cb = cb; }
  observe(target, opts) { OBSERVERS.add(this); this.target = target; super.observe(target, opts); }
  disconnect() { OBSERVERS.delete(this); super.disconnect(); }
}
const deliver = (el) => { for (const mo of [...OBSERVERS]) if (mo.target === el) mo.cb([], mo); };
const closeEditor = () => { const m = $('svgEditorModal'); m.style.display = 'none'; deliver(m); };

beforeAll(() => {
  globalThis.MutationObserver = KeptMutationObserver;
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  window.togglePanel = vi.fn();
  window.svgEditor = { _currentMode: 'select', setMode(m) { this._currentMode = m; document.dispatchEvent(new CustomEvent('editorModeChanged', { detail: { mode: m, editor: this } })); } };
  initEditorToolBar();
  initBrickPanel();
  initArtTabs();
});
afterAll(() => { globalThis.MutationObserver = RealMutationObserver; });
const realFetch = globalThis.fetch;
const boardLook = (input, init) => (/esp32-lab[.]local/.test(String(input?.url ?? input)) ? Promise.resolve(new Response('', { status: 200 })) : realFetch(input, init));
beforeEach(() => { localStorage.clear(); closeEditor(); setEditorTab('artwork'); vi.stubGlobal('fetch', vi.fn(boardLook)); });
afterEach(() => { stopEspPanel(); releaseHeldModifiers(); vi.unstubAllGlobals(); });

const start = async ({ link = false } = {}) => {
  const board = fakeBoard();
  vi.stubGlobal('WebSocket', board.WS);
  const preview = { setOnGeometry: vi.fn(), fitToBoard: vi.fn() };
  const s = startEspPanel({ container: $('espPanelSettings'), preview });
  if (link) { s.connectWifi(); await linked(s); }
  return { board, s, preview };
};
const tile = (id) => document.querySelector(`[data-esp-mode="${id}"]`);
const siteBox = (id) => document.querySelector(`[data-esp-site="${id}"]`);
const modeNow = () => $('espModeNow').dataset.espModeNow;
const pageIds = (board) => board.lastLayout().pages.map((p) => p.id);
const hiddenNow = () => [...document.querySelectorAll(`[${HIDDEN}]`)].map((e) => `${e.id || e.className}=${e.getAttribute(HIDDEN)}`).sort();
const tickBox = async (box, on) => { box.checked = on; box.dispatchEvent(new Event('change')); await tick(CHANGE_WAIT); };
/** What a set is made of, as stored: the role, the board set, the hide-in-app switches. */
const stored = () => ({ role: localStorage.getItem(ESP_PANEL_ROLE_KEY), board: localStorage.getItem(ESP_PANEL_BOARD_KEY), hide: loadOverrides().hideInApp });
const altStored = () => JSON.parse(localStorage.getItem(ESP_PANEL_ALT_KEY));
/** The Settings alternate picker, picked as a hand does: its chip opens the grid, a tile is tapped. */
const pickAlt = async (id) => {
  document.querySelector('#espAltRow .icon-select-button').click();
  document.querySelector(`#espAltRow .icon-select-option[data-value="${id}"]`).click();
  await tick(CHANGE_WAIT);
};
const swapBtn = () => $(ESP_HEADER_SWAP.id);
const swapShown = () => !!swapBtn() && swapBtn().style.display !== 'none';
const keyWidgets = (board) => board.lastLayout().pages.flatMap((p) => flat(p.items).filter((it) => it.type === 'key').map((it) => ({ page: p.id, ...it })));

describe('an untouched device: no alternate, nothing new written, nothing new on the board or in the header', () => {
  it('start, link, pick a mode tile: no alternate key, no swap button, no Swap row, no key widget', async () => {
    const { board, s } = await start({ link: true });
    await tick(CHANGE_WAIT);
    // the untouched default (the Layers mode) stores nothing, the alternate included, with the session running and linked
    for (const k of [ESP_PANEL_ALT_KEY, ESP_PANEL_ROLE_KEY, ESP_PANEL_BOARD_KEY, ESP_PANEL_OVERRIDES_KEY]) expect(localStorage.getItem(k), k).toBeNull();
    expect(s.alternate).toBeNull();
    expect(swapShown()).toBe(false);
    expect($('espAltMode').value).toBe('none');
    tile('remote').click();
    await tick(CHANGE_WAIT);
    expect(localStorage.getItem(ESP_PANEL_ALT_KEY)).toBeNull();
    expect(board.value('esp.menu.root').rows.map((r) => r.id)).not.toContain('esp.swap');
    expect(keyWidgets(board)).toEqual([]);
    expect(swapShown()).toBe(false);
  });
});

describe('Settings: the alternate, a compact pick among the same modes (or None)', () => {
  it('the picker lists None + every mode; a pick stores { mode } per device, None removes the key', async () => {
    const { s } = await start();
    expect([...$('espAltMode').options].map((o) => o.value)).toEqual(['none', ...ESP_MODES.map((m) => m.id)]);
    await pickAlt('canvas');
    expect(altStored()).toEqual({ mode: 'canvas' });
    expect(s.alternate).toEqual({ mode: 'canvas' });
    expect($('espAltMode').value).toBe('canvas');
    // picking the alternate changes nothing of the main side: the untouched device's main stays unwritten
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBeNull();
    expect(localStorage.getItem(ESP_PANEL_BOARD_KEY)).toBeNull();
    await pickAlt('none');
    expect(localStorage.getItem(ESP_PANEL_ALT_KEY)).toBeNull();
    expect(s.alternate).toBeNull();
  });
});

describe('the swap: main <-> alternate, exactly as that mode\'s tile, and back exactly', () => {
  it('Remote main, Canvas alternate: a swap = the Canvas tile (role, board, hides, pages); the alternate now holds Remote\'s set; a second swap restores every stored value', async () => {
    const { board, s } = await start({ link: true });
    tile('remote').click();
    await tick(CHANGE_WAIT);
    const before = stored();
    await pickAlt('canvas');
    expect(s.swap()).toBe(true);
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('canvas');
    expect(s.content.board).toEqual(['canvas']);
    expect(tile('canvas').classList.contains('active')).toBe(true);
    const afterSwap = { stored: stored(), pages: pageIds(board), hidden: hiddenNow(), role: s.role };
    // the alternate is now the set Remote was, shown in Settings as Remote
    expect(altStored()).toEqual({ set: { role: before.role, board: JSON.parse(before.board), site: before.hide } });
    expect($('espAltMode').value).toBe('remote');
    // back
    expect(s.swap()).toBe(true);
    await tick(CHANGE_WAIT);
    expect(stored()).toEqual(before);
    expect(modeNow()).toBe('remote');
    expect(s.role).toBe('types');
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
    // "exactly as if the user had tapped that tile": the Canvas tile from Remote gives what the swap gave
    tile('canvas').click();
    await tick(CHANGE_WAIT);
    expect({ stored: stored(), pages: pageIds(board), hidden: hiddenNow(), role: s.role }).toEqual(afterSwap);
  });

  it('a CUSTOM main (a box by hand, the Tools pair set apart in Advanced) comes back exactly after two swaps', async () => {
    const { s } = await start({ link: true });
    tile('remote').click();
    await tick(CHANGE_WAIT);
    await tickBox(siteBox('panels'), false); // Panels off the site: no mode matches
    saveOverrides(setHideInApp(loadOverrides(), 'tools', true)); // Advanced: the tool bar hidden, its settings row not
    s.overridesChanged();
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('custom');
    expect(s.content.site.tools).toBe('mixed');
    const custom = stored();
    await pickAlt('layers');
    s.swap();
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('layers');
    expect($('espAltMode').value).toBe('custom'); // the set the swap kept matches no mode
    expect(altStored().set.site).toEqual({ sidebar: true, tools: true, options: false, layers: false, actions: false });
    s.swap();
    await tick(CHANGE_WAIT);
    expect(stored()).toEqual(custom);
    expect(modeNow()).toBe('custom');
    expect(s.content.site.tools).toBe('mixed');
    expect(altStored()).toEqual({ set: { role: 'types', board: ['layers'], site: { sidebar: true, tools: true, options: false, layers: true, actions: false } } });
  });

  it('an untouched device with an alternate: the first swap stores the default it showed first, so swapping back is the Layers mode as before', async () => {
    const { s } = await start({ link: true });
    await pickAlt('preview');
    s.swap();
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('preview');
    s.swap();
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('layers');
    expect(s.content.board).toEqual(['layers']);
    expect(stored()).toEqual({ role: 'types', board: '["layers"]', hide: { layers: true } });
  });

  it('no alternate: swap does nothing', async () => {
    const { s } = await start({ link: true });
    tile('remote').click();
    await tick(CHANGE_WAIT);
    const before = stored();
    expect(s.swap()).toBe(false);
    expect(stored()).toEqual(before);
    expect(localStorage.getItem(ESP_PANEL_ALT_KEY)).toBeNull();
  });
});

describe('the header\'s swap button (ESP_HEADER_SWAP): beside the connect button, only while linked with an alternate', () => {
  it('a Lucide icon (arrow-left-right), just before the connect slot (which stays right before Settings), a header icon button', async () => {
    await start();
    expect(UI_ICONS[ESP_HEADER_SWAP.icon]).toEqual({ lucide: 'arrow-left-right' });
    expect(LUCIDE_SVG['arrow-left-right']).toBeTruthy();
    const b = swapBtn();
    expect(b.tagName).toBe('BUTTON');
    expect(b.classList.contains('cad-nav-btn')).toBe(true);
    expect(b.getAttribute('aria-label')).toBe(ESP_HEADER_SWAP.label);
    expect(b.querySelector('svg.lucide-arrow-left-right')).toBeTruthy();
    expect(b.nextElementSibling.id).toBe('espHeaderConnect');
    expect(b.nextElementSibling.nextElementSibling.id).toBe('settings-btn');
  });

  it('not linked + an alternate: hidden; linked, no alternate: hidden; linked + an alternate: shown, a tap swaps; None: hidden again; ESP off: gone', async () => {
    localStorage.setItem(ESP_PANEL_ALT_KEY, JSON.stringify({ mode: 'canvas' }));
    const { s } = await start();
    expect(swapShown()).toBe(false);
    expect($('espHeaderConnect').hasAttribute(ESP_HEADER_SWAP.slotAttr)).toBe(false);
    s.connectWifi();
    await linked(s);
    expect(swapShown()).toBe(true);
    // where the connect button is icon-only (a phone, the Fusion palette) the swap takes its place: the slot says so (CSS)
    expect(ESP_HEADER_SWAP.takesConnect).toBe(true);
    expect($('espHeaderConnect').hasAttribute(ESP_HEADER_SWAP.slotAttr)).toBe(true);
    expect(HTML).toMatch(/\.esp-header-connect\[data-icon-only\]\[data-swap\] > \* \{ display: none; \}/);
    swapBtn().click();
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('canvas');
    expect(altStored().set.role).toBe('types'); // the untouched default kept as the alternate
    await pickAlt('none');
    expect(swapShown()).toBe(false);
    expect($('espHeaderConnect').hasAttribute(ESP_HEADER_SWAP.slotAttr)).toBe(false); // the connect button back
    stopEspPanel();
    expect(swapBtn()).toBeNull();
  });

  it('linked without an alternate: hidden; the link going away hides it', async () => {
    const { s } = await start({ link: true });
    expect(swapShown()).toBe(false);
    await pickAlt('remote');
    expect(swapShown()).toBe(true);
    s.disconnect();
    for (let i = 0; i < 50 && s.status.state === 'linked'; i++) await tick(20);
    expect(swapShown()).toBe(false);
  });
});

describe('the board\'s menu: a Swap row, first, only while an alternate is set', () => {
  it('Remote with a Canvas alternate: the Panels tab\'s root list starts with Swap layout; its tap swaps', async () => {
    expect(MENU_ROOT_ROWS[0]).toMatchObject({ id: 'esp.swap', run: 'swap', when: 'swap' });
    const { board, s } = await start({ link: true });
    tile('remote').click();
    await tick(CHANGE_WAIT);
    expect(board.value('esp.menu.root').rows.map((r) => r.id)).not.toContain('esp.swap');
    await pickAlt('canvas');
    await tick(CHANGE_WAIT);
    const rows = board.value('esp.menu.root').rows;
    expect(rows[0]).toEqual({ id: 'esp.swap', label: 'Swap layout' });
    board.event({ id: 'esp.menu.root', kind: 'select', row: 'esp.swap' });
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('canvas');
    expect(s.content.board).toEqual(['canvas']);
  });

  it('the Palette role\'s menu (Home) lists it too', async () => {
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    localStorage.setItem(ESP_PANEL_ALT_KEY, JSON.stringify({ mode: 'layers' }));
    const { board, s } = await start({ link: true });
    await tick(CHANGE_WAIT);
    expect(s.mode).toBe('palette');
    expect(board.value('esp.menu.root').rows[0].id).toBe('esp.swap');
  });
});

describe('the board\'s physical keys (ESP_PANEL_KEYS): key 1 (BOOT) = swap while an alternate is set (Fred: "Utilise boot button seulement pour l\'instant"); key 2 (PWR) untouched', () => {
  it('declared: key 1 (BOOT) press = swap; key 2 (PWR) not listed', () => {
    expect(ESP_PANEL_KEYS.map((k) => [k.key, k.press])).toEqual([[1, 'swap']]);
    expect(ESP_PANEL_KEYS.some((k) => k.key === 2)).toBe(false);
  });

  it('no alternate: no key widget on any page; an alternate: one key-1 (BOOT) widget on EVERY page, none for key 2; a press swaps, a hold does not', async () => {
    const { board, s } = await start({ link: true });
    tile('remote').click();
    await tick(CHANGE_WAIT);
    expect(keyWidgets(board)).toEqual([]);
    await pickAlt('canvas');
    await tick(CHANGE_WAIT);
    const keys = keyWidgets(board);
    expect(keys.map((k) => k.page)).toEqual(pageIds(board));
    for (const k of keys) expect(k).toEqual({ page: k.page, type: 'key', id: `${k.page}#key1`, key: 1 });
    expect(keys.some((k) => k.key === 2)).toBe(false);
    board.event({ id: `${TYPE_PAGE_IDS.layers}#key1`, kind: 'hold' });
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('remote');
    board.event({ id: `${TYPE_PAGE_IDS.layers}#key1`, kind: 'press' });
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('canvas');
    // the Canvas role's own page (the preview while the editor is closed) carries it too
    expect(keyWidgets(board).map((k) => k.id)).toEqual(pageIds(board).map((id) => `${id}#key1`));
    expect(keyWidgets(board).length).toBeGreaterThan(0);
  });
});
