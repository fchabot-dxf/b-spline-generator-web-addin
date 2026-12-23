/**
 * The ESP board's TWO-MODE SWAP (owner 2026-12-21: flip between two layouts quickly, e.g. the canvas on the board vs the
 * menus on it), now in the SHARED ESP TAB (owner 2026-12-22, "Ok move to shared setting": the client's link.boardSettings,
 * esp32-lab 1a0f0b2): its tiles are the main mode, its "Swap with" the ALTERNATE (a mode, or None), kept in the tab's own
 * store (the client's own; we never write it). The swap is the tab's (its mode <-> the alternate, and back): the tab keeps
 * our main side EXACTLY (its snapshot() = the role, the board set, the switches as stored; esp32-lab d22252d), so a round
 * trip is the identity, Auto and a 'mixed' pair included; a Custom alternate carries such a set too. The header's button
 * (linked + an alternate), the board menu's Swap row and the board's BOOT key (the tab's keys: ESP_TAB_KEYS, BOOT = swap,
 * PWR = nothing; owner 2026-12-22 "Utilise boot button seulement pour l'instant") all call it. Our old alternate key
 * (ESP_PANEL_ALT_KEY) is handed to the tab once (tab.set), then removed.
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
import { startEspPanel, stopEspPanel, ESP_PANEL_ROLE_KEY, TYPE_PAGE_IDS, ESP_HEADER_SWAP, ESP_PANEL_APP } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel.js';
import { ESP_PANEL_BOARD_KEY, ESP_PANEL_ALT_KEY, ESP_MODES, ESP_TAB_KEYS } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-content.js';
import { tile, modeNow, boardBox, offBox, tabSelect, tickBox as tickTabBox, pick } from './esp-tab.js';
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
const pageIds = (board) => board.lastLayout().pages.map((p) => p.id);
const hiddenNow = () => [...document.querySelectorAll(`[${HIDDEN}]`)].map((e) => `${e.id || e.className}=${e.getAttribute(HIDDEN)}`).sort();
const tickBox = (box, on) => tickTabBox(box, on, () => tick(CHANGE_WAIT));
/** What a set is made of, as stored: the role, the board set, the hide-in-app switches. */
const stored = () => ({ role: localStorage.getItem(ESP_PANEL_ROLE_KEY), board: localStorage.getItem(ESP_PANEL_BOARD_KEY), hide: loadOverrides().hideInApp });
/** The tab's own store (the client's key; read here, never written by the app). */
const ESP_TAB_STORE_KEY = `espPanel.${ESP_PANEL_APP.id}.boardSettings`;
const tabStore = () => JSON.parse(localStorage.getItem(ESP_TAB_STORE_KEY));
/** The tab's "Swap with", picked as a hand does ('' = None). */
const pickAlt = (id) => pick(tabSelect('Swap with'), id === 'none' ? '' : id, () => tick(CHANGE_WAIT));
const swapBtn = () => $(ESP_HEADER_SWAP.id);
const swapShown = () => !!swapBtn() && swapBtn().style.display !== 'none';
const keyWidgets = (board) => board.lastLayout().pages.flatMap((p) => flat(p.items).filter((it) => it.type === 'key').map((it) => ({ page: p.id, ...it })));
/** Stored settings as the pre-tab build left them: the Remote mode with Panels off the site (a hand-set main). */
const seedRemoteish = () => {
  localStorage.setItem(ESP_PANEL_ROLE_KEY, 'types');
  localStorage.setItem(ESP_PANEL_BOARD_KEY, JSON.stringify(['panels', 'tools', 'layers', 'actions']));
  saveOverrides({ ...loadOverrides(), hideInApp: { sidebar: true, tools: false, options: false, layers: false, actions: false } });
};

describe('an untouched device: no alternate, nothing new written, nothing new in the header', () => {
  it('start, link, pick a mode tile: no alternate, no tab store until a change, no swap button, no Swap row', async () => {
    const { board, s } = await start({ link: true });
    await tick(CHANGE_WAIT);
    // the untouched default (the Layers mode) stores nothing, the tab's store included, with the session running and linked
    for (const k of [ESP_TAB_STORE_KEY, ESP_PANEL_ALT_KEY, ESP_PANEL_ROLE_KEY, ESP_PANEL_BOARD_KEY, ESP_PANEL_OVERRIDES_KEY]) expect(localStorage.getItem(k), k).toBeNull();
    expect(s.alternate).toBeNull();
    expect(swapShown()).toBe(false);
    expect(tabSelect('Swap with').value).toBe('');
    tile('remote').click();
    await tick(CHANGE_WAIT);
    expect(tabStore().alt).toBe('');
    expect(board.value('esp.menu.root').rows.map((r) => r.id)).not.toContain('esp.swap');
    expect(swapShown()).toBe(false);
  });
});

describe('the tab\'s "Swap with": a pick among the same modes (or None), kept in the tab\'s store', () => {
  it('lists None + every mode; a pick is the alternate, the main side unchanged; None clears it', async () => {
    const { s } = await start();
    expect([...tabSelect('Swap with').options].map((o) => o.value)).toEqual(['', ...ESP_MODES.map((m) => m.id), '=now']); // '=now': "This set now", a Custom alternate
    await pickAlt('canvas');
    expect(tabStore().alt).toBe('canvas');
    expect(s.alternate).toBe('canvas');
    // picking the alternate changes nothing of the main side: the untouched device's main stays unwritten
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBeNull();
    expect(localStorage.getItem(ESP_PANEL_BOARD_KEY)).toBeNull();
    expect(modeNow()).toBe('layers');
    await pickAlt('none');
    expect(tabStore().alt).toBe('');
    expect(s.alternate).toBeNull();
  });
});

describe('the swap: the tab\'s, main <-> alternate, exactly as that mode\'s tile, and back', () => {
  it('Remote main, Canvas alternate: a swap = the Canvas tile (role, board, hides, pages); a second swap restores every stored value', async () => {
    const { board, s } = await start({ link: true });
    tile('remote').click();
    await tick(CHANGE_WAIT);
    const before = { stored: stored(), pages: pageIds(board), hidden: hiddenNow(), role: s.role };
    await pickAlt('canvas');
    expect(s.swap()).toBe(true);
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('canvas');
    expect(s.content.board).toEqual(['canvas']);
    expect(s.tabState).toMatchObject({ mode: 'canvas', alt: 'canvas', onAlt: true });
    const afterSwap = { stored: stored(), pages: pageIds(board), hidden: hiddenNow(), role: s.role };
    // back: exactly as before (the tab handed our snapshot back)
    expect(s.swap()).toBe(true);
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('remote');
    expect(s.tabState.onAlt).toBe(false);
    expect({ stored: stored(), pages: pageIds(board), hidden: hiddenNow(), role: s.role }).toEqual(before);
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
    // "exactly as if the user had tapped that tile": the Canvas tile from Remote gives what the swap gave
    tile('canvas').click();
    await tick(CHANGE_WAIT);
    expect({ stored: stored(), pages: pageIds(board), hidden: hiddenNow(), role: s.role }).toEqual(afterSwap);
  });

  // the editor redesign step 2 (owner 2026-12-23): the old Tools pair is two types, one switch each -- set apart in Advanced
  // it is Tools off the app and Tool settings on it (no half tick any more)
  it('a CUSTOM main (a box by hand, the old Tools pair set apart in Advanced: Tools off the app, Tool settings on it) comes back exactly after two swaps', async () => {
    const { s } = await start({ link: true });
    tile('remote').click();
    await tick(CHANGE_WAIT);
    await tickBox(offBox('panels'), false); // Panels back on the site (Remote takes it off, owner 2026-12-23): no mode matches
    saveOverrides(setHideInApp(loadOverrides(), 'options', false)); // Advanced: the tool bar hidden, its settings row back on the site
    s.overridesChanged();
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('custom');
    expect([s.content.site.toolbar, s.content.site.toolSettings]).toEqual([false, true]);
    expect(s.tabState.partOff).toEqual([]); // told to the tab: no half-ticked box
    expect([offBox('toolbar').checked, offBox('toolSettings').checked]).toEqual([true, false]);
    const custom = stored();
    await pickAlt('layers');
    s.swap();
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('layers');
    s.swap();
    await tick(CHANGE_WAIT);
    expect(stored()).toEqual(custom);
    expect(modeNow()).toBe('custom');
    expect([s.content.site.toolbar, s.content.site.toolSettings]).toEqual([false, true]);
    expect([offBox('toolbar').checked, offBox('toolSettings').checked]).toEqual([true, false]);
  });

  it('a round trip is the identity, the AUTO role and the old Tools pair set apart included (the old swap\'s rule; the tab\'s snapshot)', async () => {
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'auto');
    saveOverrides({ ...loadOverrides(), hideInApp: { sidebar: false, tools: true, options: false } });
    const { board, s } = await start({ link: true });
    await tick(CHANGE_WAIT);
    expect(s.role).toBe('auto');
    expect([s.content.site.toolbar, s.content.site.toolSettings]).toEqual([false, true]);
    const before = { stored: stored(), pages: pageIds(board), hidden: hiddenNow(), role: s.role, mode: s.mode };
    await pickAlt('canvas');
    s.swap();
    await tick(CHANGE_WAIT);
    expect(s.role).toBe('canvas');
    s.swap();
    await tick(CHANGE_WAIT);
    expect({ stored: stored(), pages: pageIds(board), hidden: hiddenNow(), role: s.role, mode: s.mode }).toEqual(before);
    expect(localStorage.getItem(ESP_PANEL_BOARD_KEY)).toBeNull(); // absent stays absent
  });

  it('"This set now": the set on screen (with our snapshot) becomes a Custom alternate; a swap out to it and back are exact', async () => {
    const { s } = await start({ link: true });
    tile('remote').click();
    await tick(CHANGE_WAIT);
    await tickBox(offBox('panels'), false); // Remote takes Panels off the site; back on it: a set no mode matches
    const custom = stored();
    await pick(tabSelect('Swap with'), '=now', () => tick(CHANGE_WAIT));
    expect(s.alternate).toMatchObject({ label: 'Custom', board: ['panels', 'toolbar', 'toolSettings', 'layers', 'actions'], offSite: ['toolbar', 'toolSettings', 'layers', 'actions'], app: { role: 'types', board: ['panels', 'toolbar', 'toolSettings', 'layers', 'actions'], site: custom.hide } });
    tile('canvas').click();
    await tick(CHANGE_WAIT);
    const canvas = stored();
    s.swap();
    await tick(CHANGE_WAIT);
    expect(stored()).toEqual(custom);
    s.swap();
    await tick(CHANGE_WAIT);
    expect(stored()).toEqual(canvas);
    expect(modeNow()).toBe('canvas');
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
    expect(modeNow()).toBe('remote');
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

  it('not linked + an alternate: hidden; linked + an alternate: shown, a tap is the tab\'s swap; None: hidden again; ESP off: gone', async () => {
    localStorage.setItem(ESP_TAB_STORE_KEY, JSON.stringify({ alt: 'canvas' }));
    const { s } = await start();
    expect(swapShown()).toBe(false);
    s.connectWifi();
    await linked(s);
    expect(swapShown()).toBe(true);
    swapBtn().click();
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('canvas');
    expect(s.tabState).toMatchObject({ mode: 'canvas', onAlt: true });
    expect(tabStore()).toMatchObject({ alt: 'canvas', onAlt: true, saved: { board: ['layers'], offSite: ['layers'], app: { role: 'types', board: ['layers'], site: { layers: true } } } }); // the untouched default kept for the way back
    swapBtn().click();
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('layers');
    await pickAlt('none');
    expect(swapShown()).toBe(false);
    stopEspPanel();
    expect(swapBtn()).toBeNull();
  });

  it('icon-only header (the Fusion palette; owner 2026-12-23 B): no swap button, the Board button stays; back to a wide header: both', async () => {
    localStorage.setItem(ESP_TAB_STORE_KEY, JSON.stringify({ alt: 'canvas' }));
    const { s } = await start();
    s.connectWifi();
    await linked(s);
    const board = () => document.querySelector('#espHeaderConnect .esp-connect-button');
    expect({ swap: swapShown(), board: !!board() }, 'a wide header').toEqual({ swap: true, board: true });
    document.body.classList.add('fusion-mode');
    await tick(0);
    expect({ swap: swapShown(), board: !!board(), iconOnly: $('espHeaderConnect').hasAttribute('data-icon-only') }, 'the Fusion palette')
      .toEqual({ swap: false, board: true, iconOnly: true });
    expect(HTML, 'no CSS hides the Board button for the swap any more').not.toMatch(/data-swap/);
    // the swap there is the Board menu's own button (esp32-lab e990493): a tap swaps, the menu stays open, a second swaps back
    board().click();
    const menuSwap = () => document.querySelector('.esp-menu .esp-settings-swap');
    expect(menuSwap(), 'the Board menu\'s Swap button').toBeTruthy();
    expect(menuSwap().textContent).toMatch(/^Swap to /);
    menuSwap().click();
    await tick(CHANGE_WAIT);
    expect({ mode: modeNow(), menuOpen: !!document.querySelector('.esp-menu'), label: menuSwap()?.textContent }).toEqual({ mode: 'canvas', menuOpen: true, label: 'Swap back' });
    menuSwap().click();
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('layers');
    board().click(); // close the menu
    document.body.classList.remove('fusion-mode');
    await tick(0);
    expect({ swap: swapShown(), board: !!board() }, 'wide again').toEqual({ swap: true, board: true });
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
  it('Remote with a Canvas alternate: the Panels tab\'s root list starts with Swap layout; its tap is the tab\'s swap', async () => {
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
    expect(s.tabState.onAlt).toBe(true);
    expect(s.content.board).toEqual(['canvas']);
  });

  it('the Palette role\'s menu (Home) lists it too', async () => {
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    localStorage.setItem(ESP_TAB_STORE_KEY, JSON.stringify({ alt: 'layers' }));
    const { board, s } = await start({ link: true });
    await tick(CHANGE_WAIT);
    expect(s.mode).toBe('palette');
    expect(board.value('esp.menu.root').rows[0].id).toBe('esp.swap');
  });
});

describe('the board\'s keys: the tab\'s (link.keys), BOOT (1) = swap by default, PWR (2) = nothing (Fred: "Utilise boot button seulement pour l\'instant")', () => {
  it('declared: ESP_TAB_KEYS BOOT swap, PWR nothing; the tab shows them; our own key widget table is gone (one mechanism per key)', async () => {
    expect(ESP_TAB_KEYS).toEqual({ 1: 'swap', 2: 'none' });
    const mod = await import('../bspline-frame-builder/b-spline-gen/html/main/esp-panel.js');
    expect(mod.ESP_PANEL_KEYS).toBeUndefined();
    await start();
    expect(tabSelect('BOOT, short press').value).toBe('swap');
    expect(tabSelect('PWR, short press').value).toBe('none');
  });

  it('no alternate: no BOOT widget on any page (the board keeps its own next page); one picked: a BOOT widget on every page, a press swaps (a hold does not), again = back; PWR does nothing', async () => {
    const { board, s } = await start({ link: true });
    tile('remote').click();
    await tick(CHANGE_WAIT);
    expect(keyWidgets(board).filter((k) => k.key === 1)).toEqual([]);
    expect(keyWidgets(board).filter((k) => k.key === 2)).toEqual([]); // PWR on 'none': key 2 left alone, no widget (esp32-lab c570e39)
    await pickAlt('canvas');
    await tick(CHANGE_WAIT);
    expect(keyWidgets(board).filter((k) => k.key === 1).map((k) => k.page)).toEqual(pageIds(board));
    expect(keyWidgets(board).filter((k) => k.key === 2)).toEqual([]); // still none with an alternate
    board.event({ id: 'esp.key1', kind: 'hold' });
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('remote');
    board.event({ id: 'esp.key2', kind: 'press' });
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('remote');
    board.event({ id: 'esp.key1', kind: 'press' });
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('canvas');
    expect(s.content.board).toEqual(['canvas']);
    // the Canvas role's own page (the preview while the editor is closed) carries it too
    expect(keyWidgets(board).filter((k) => k.key === 1).map((k) => k.page)).toEqual(pageIds(board));
    board.event({ id: 'esp.key1', kind: 'press' });
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('remote');
    expect(s.content.board).toEqual(['panels', 'toolbar', 'toolSettings', 'layers', 'actions']);
    // None again: the BOOT widget goes (the board's own next page back)
    await pickAlt('none');
    await tick(CHANGE_WAIT);
    expect(keyWidgets(board).filter((k) => k.key === 1)).toEqual([]);
  });
});

describe('carry-over: settings saved before the shared tab open in it the same (the old alternate key handed to the tab once, then removed)', () => {
  it('a picked alternate ({ mode }) and a hand-set main: the tab shows the same boxes, the same alternate; the board the same pages; nothing of ours rewritten', async () => {
    seedRemoteish();
    localStorage.setItem(ESP_PANEL_ALT_KEY, JSON.stringify({ mode: 'canvas' }));
    const before = stored();
    const { board } = await start({ link: true });
    await tick(CHANGE_WAIT);
    expect(stored()).toEqual(before);
    expect(modeNow()).toBe('custom');
    // (stored before the split: the board set holds 'tools', read as both halves of the top bar; the store is not rewritten)
    expect(Object.fromEntries(['panels', 'toolbar', 'toolSettings', 'layers', 'view3d', 'canvas', 'actions'].map((id) => [id, [boardBox(id).checked, offBox(id).checked]]))).toEqual({
      panels: [true, true], toolbar: [true, false], toolSettings: [true, false], layers: [true, false], view3d: [false, false], canvas: [false, false], actions: [true, false] });
    expect(tabSelect('Swap with').value).toBe('canvas');
    expect(pageIds(board)).toEqual([TYPE_PAGE_IDS.panels, TYPE_PAGE_IDS.layers, TYPE_PAGE_IDS.actions]);
    expect(swapShown()).toBe(true);
    expect(localStorage.getItem(ESP_PANEL_ALT_KEY)).toBeNull(); // handed over: the tab keeps it now
    // once: None picked in the tab stays None on the next start
    await pickAlt('none');
    stopEspPanel();
    await start();
    expect(tabSelect('Swap with').value).toBe('');
  });

  it('a set a mode matches (the main the last swap left, Remote) while the board shows Canvas: the tab swaps with Remote', async () => {
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'canvas');
    saveOverrides({ ...loadOverrides(), hideInApp: { canvas: true } });
    localStorage.setItem(ESP_PANEL_ALT_KEY, JSON.stringify({ set: { role: 'types', board: ['panels', 'tools', 'layers', 'actions'], site: { sidebar: true, tools: true, options: true, layers: true, actions: true } } }));
    const { s } = await start({ link: true });
    expect(modeNow()).toBe('canvas');
    expect(tabSelect('Swap with').value).toBe('remote');
    expect(s.swap()).toBe(true);
    await tick(CHANGE_WAIT);
    expect(modeNow()).toBe('remote');
  });

  it('a set no mode matches (a hand-set main, Auto and the old Tools pair set apart): a Custom alternate holding the set; the swap applies it exactly, and back', async () => {
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'types');
    localStorage.setItem(ESP_PANEL_BOARD_KEY, JSON.stringify(['layers']));
    saveOverrides({ ...loadOverrides(), hideInApp: { layers: true } });
    const set = { role: 'auto', board: null, site: { sidebar: true, tools: true, options: false } };
    localStorage.setItem(ESP_PANEL_ALT_KEY, JSON.stringify({ set }));
    const { s } = await start({ link: true });
    expect(modeNow()).toBe('layers');
    const main = stored();
    expect(s.alternate).toEqual({ board: ['panels', 'toolbar', 'toolSettings', 'layers', 'view3d', 'actions'], offSite: ['panels', 'toolbar'], partOff: [], label: 'Custom', app: set });
    expect(tabSelect('Swap with').value).toBe('=own');
    expect(localStorage.getItem(ESP_PANEL_ALT_KEY)).toBeNull();
    expect(s.swap()).toBe(true);
    await tick(CHANGE_WAIT);
    expect(stored()).toEqual({ role: 'auto', board: null, hide: { sidebar: true, tools: true, options: false } });
    expect(s.role).toBe('auto');
    expect([s.content.site.toolbar, s.content.site.toolSettings]).toEqual([false, true]);
    expect(s.swap()).toBe(true);
    await tick(CHANGE_WAIT);
    expect(stored()).toEqual(main);
    expect(modeNow()).toBe('layers');
  });

  it('a device set in Advanced only (the Palette role): the tab is told its boxes (Custom), the role stays Palette, the board its menu', async () => {
    localStorage.setItem(ESP_PANEL_ROLE_KEY, 'palette');
    const { board, s } = await start({ link: true });
    await tick(CHANGE_WAIT);
    expect(s.role).toBe('palette');
    expect(localStorage.getItem(ESP_PANEL_ROLE_KEY)).toBe('palette');
    expect(modeNow()).toBe('custom');
    expect(s.tabState).toMatchObject({ board: ['panels', 'toolbar', 'toolSettings', 'layers', 'view3d', 'actions'], offSite: ['panels'], alt: '' });
    expect(pageIds(board)).toEqual(['esp.menu']);
  });

  it('the app never writes the tab\'s store: an Advanced change is told with tab.set (no onChange: nothing of ours rewritten)', async () => {
    const { s } = await start();
    tile('remote').click();
    await tick(CHANGE_WAIT);
    const set = vi.spyOn(s, 'setContent');
    saveOverrides(setHideInApp(loadOverrides(), 'options', false)); // Remote hides tools and options both; the settings row back on the site
    s.overridesChanged();
    expect(s.tabState.offSite).not.toContain('toolSettings');
    expect(offBox('toolSettings').checked).toBe(false);
    expect(set).not.toHaveBeenCalled();
    // the app names no key of the tab's store: only the client writes it (set() keeps what it is told)
    const src = readFileSync('bspline-frame-builder/b-spline-gen/html/main/esp-panel.js', 'utf8');
    expect(src).not.toMatch(/boardSettings`|\.boardSettings'|espPanel\.\$\{/);
  });
});

describe('a page is never gone from both the app and the board: an off-the-app box hides its type only while the type is on the board', () => {
  it('3D preview, back to Layers, Swap with Canvas, the swap: the 3D view stays in the app (Canvas does not put it on the board), the header keeps its Board and swap buttons; back on 3D preview it leaves again', async () => {
    const { s } = await start({ link: true });
    const viewHidden = () => /\bview\b/.test(document.querySelector('.cad-main-content')?.getAttribute(HIDDEN) ?? '');
    tile('preview').click(); await tick(CHANGE_WAIT);
    expect(viewHidden(), '3D preview: the view on the board only').toBe(true);
    tile('layers').click(); await tick(CHANGE_WAIT);
    expect(viewHidden(), 'Layers').toBe(false);
    await pickAlt('canvas');
    swapBtn().click(); await tick(CHANGE_WAIT);
    expect(s.content.board).toEqual(['canvas']);
    expect({ swap: swapShown(), board: !!document.querySelector('#espHeaderConnect .esp-connect-button') }, 'the header\'s swap and Board buttons').toEqual({ swap: true, board: true });
    expect(viewHidden(), 'Canvas (the swap): the 3D view, not on the board, stays in the app').toBe(false);
    swapBtn().click(); await tick(CHANGE_WAIT); // back to Layers
    tile('preview').click(); await tick(CHANGE_WAIT);
    expect(viewHidden(), '3D preview again: the view leaves the app as the user set it').toBe(true);
  });
});
