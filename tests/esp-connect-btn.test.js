/**
 * The ESP panel's connect UI (Fred: "make a simple way to connect"; one common connect button across his apps, built into
 * the client: esp32-lab fd8ccf1). The header holds the client's compact link.connectButton -- ONLY while Settings >
 * "Connect ESP panel" is on (main/esp-panel.js ESP_HEADER_CONNECT); Settings keeps the client's full link.connectControl
 * in place of the old hand-made Bluetooth / Wi-Fi / Disconnect buttons. Both follow the one link state. The header button has
 * the client's hideWhenAway (esp32-lab 76267c2): shown only while the board is on -- on an http page the client looks with a
 * no-cors fetch of the board's /panel, never a hello -- Settings' control always. A user's Connect TAKES the board from another
 * app (esp32-lab fd8ccf1, Fred 2026-12-20), with a note through the app's own toast (core/toast.js); a reconnect by itself
 * never takes; when another app takes it from us, the buttons say Connect again.
 *
 * The real palette markup (header, sidebar, Settings), the real vendored client, a fake board on a fake WebSocket that
 * answers like the device (as tests/esp-panel*.test.js): nothing goes to esp32-lab.local.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { startEspPanel, stopEspPanel, ESP_PANEL_APP, ESP_HEADER_CONNECT } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel.js';
import { ESP_MODES, tabTypes, orderTypes } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-content.js';
import { MOBILE_QUERY } from '../bspline-frame-builder/b-spline-gen/html/editor/breakpoints.js';
import { tile, modeNow, boardBox, tabSelect, tickBox, pick } from './esp-tab.js';
import { bindEspPanelSwitch } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-switch.js';
import { ESP_PANEL_ENABLED_KEY } from '../bspline-frame-builder/b-spline-gen/html/core/esp-panel-enabled.js';
import { mountSettingsTabs } from '../bspline-frame-builder/b-spline-gen/html/main/settings-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const HEADER = HTML.slice(HTML.indexOf('<header class="cad-navbar">'), HTML.indexOf('</header>') + 9);
const SIDEBAR = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>', HTML.indexOf('<aside class="cad-sidebar">')) + 8);
const SETTINGS = HTML.slice(HTML.indexOf('<div id="settings-panel-overlay"'), HTML.indexOf('<!-- SVG Editor Modal'));
const WS_URL = 'ws://esp32-lab.local:82/panel';
const HOLDER = { app: { id: 'sketch-studio', name: 'Sketch Studio' }, via: 'wifi', for_s: 300 };
const AUTO_KEY = `espPanel.${ESP_PANEL_APP.id}.auto`;

const $ = (id) => document.getElementById(id);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (fn) => { for (let i = 0; i < 250 && !fn(); i++) await tick(20); await tick(0); };
/** The header's connect button (the client's compact control in its slot), and Settings' full control. */
const head = () => $('espHeaderConnect')?.querySelector('.esp-connect');
const headBtn = () => head()?.querySelector('.esp-connect-button');
const word = () => headBtn()?.querySelector('.esp-connect-word')?.textContent;
const ctl = () => $('espPanelConnect')?.querySelector('.esp-connect');
/** The header button's BOARD MENU (esp32-lab 4ec9221: a click opens it, in <body>), its link buttons' words (2aea87d: the
 *  status row's Disconnect / Stop, the full-width Connect / Take over, the small "or by" Bluetooth / USB links). */
const menu = () => document.querySelector('.esp-menu');
const MENU_ACTS = '.esp-menu-act, .esp-menu-primary, .esp-menu-link';
const menuActs = () => [...(menu()?.querySelectorAll(MENU_ACTS) ?? [])].map((b) => b.textContent);
/** What one tap on the header button did before the menu: now the button opens the menu and its main action runs (what the
 *  state needs: Connect / Take over, the full-width one; Stop / Disconnect, the status row's). */
const headTap = () => { if (!menu()) headBtn().click(); (menu().querySelector('.esp-menu-primary') ?? menu().querySelector('.esp-menu-act')).click(); };
const ctlButtons = () => [...ctl().querySelectorAll('button')].map((b) => b.textContent);

/** A fake board on a fake WebSocket. mode 'ok': answers hello like the device; 'busy': another app holds it (SPEC 8.3:
 *  error busy + holder, unless the hello takes it); 'silent': the socket never opens (a board that is not there yet).
 *  `away`: its /panel page does not answer (the client's hideWhenAway look: a fetch, stubbed here -- never the network). */
function fakeBoard(mode = 'ok', { away = false } = {}) {
  const board = { sent: [], sockets: [], mode, away, looks: [] };
  board.fetch = vi.fn(async (url) => {
    board.looks.push(String(url));
    if (board.away) throw new TypeError('Failed to fetch');
    return new Response('', { status: 200 });
  });
  class FakeWS {
    constructor(url) { this.url = url; board.sockets.push(this); if (board.mode !== 'silent') setTimeout(() => this.onopen?.(), 0); }
    send(data) {
      if (typeof data !== 'string') return;
      for (const line of data.split('\n').filter(Boolean)) {
        const m = JSON.parse(line);
        board.sent.push(m);
        if (m.t !== 'hello') continue;
        const hello = { t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, max: 65536 };
        const reply = board.mode !== 'busy' ? hello
          : m.take ? { ...hello, took: { app: HOLDER.app } }  // SPEC: a hello that takes says whose it was
          : { t: 'error', code: 'busy', msg: 'held by Sketch Studio (sketch-studio) over wifi for 300 s', holder: HOLDER };
        setTimeout(() => this.onmessage?.({ data: JSON.stringify(reply) }), 0);
      }
    }
    close() { setTimeout(() => this.onclose?.(), 0); }
  }
  board.WS = FakeWS;
  board.hellos = () => board.sent.filter((m) => m.t === 'hello');
  /** Another app takes the board from us (SPEC 8.3 'taken'). */
  board.takenBy = (name) => board.sockets.at(-1).onmessage({ data: JSON.stringify({ t: 'error', code: 'taken', msg: `taken over by ${name}`, by: { app: { id: 'other', name } } }) });
  return board;
}
/** The app's own toasts (core/toast.js showToast hosts them in #cpmToastHost). */
const toasts = () => [...(document.getElementById('cpmToastHost')?.children ?? [])].map((t) => t.textContent);
const shown = (el) => !!el && el.style.display !== 'none' && el.dataset.away !== '1';
const start = async (mode = 'ok', o = {}) => {
  const board = fakeBoard(mode, o);
  vi.stubGlobal('WebSocket', board.WS);
  vi.stubGlobal('fetch', board.fetch);
  const s = startEspPanel({ container: $('espPanelSettings') });
  if (!o.away) await until(() => shown(head())); // the client's first look at the board
  return { board, s };
};

beforeEach(() => {
  localStorage.clear();
  window.togglePanel = vi.fn();
  document.body.innerHTML = HEADER + SIDEBAR + SETTINGS;
  initSidebarTabs();
});
afterEach(() => { stopEspPanel(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('the header connect button: shown only while "Connect ESP panel" is on', () => {
  it('off (the default): no connect button, nothing loaded, the header exactly as the markup has it', async () => {
    const before = [...document.querySelector('.cad-navbar-actions').children].map((e) => e.outerHTML);
    const load = vi.fn();
    bindEspPanelSwitch(null, { load });
    await tick(0);
    expect(load).not.toHaveBeenCalled();
    expect($('espHeaderConnect')).toBeNull();
    expect(document.querySelector('.esp-connect')).toBeNull();
    expect([...document.querySelector('.cad-navbar-actions').children].map((e) => e.outerHTML)).toEqual(before);
  });

  it('on: the client\'s compact button (small, outline) with the header\'s buttons, before Settings; off again: gone', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    vi.stubGlobal('fetch', board.fetch);
    localStorage.setItem(ESP_PANEL_ENABLED_KEY, '1');
    bindEspPanelSwitch(null);
    await until(() => shown(head()));
    const slot = $('espHeaderConnect');
    expect(slot.parentElement).toBe(document.querySelector('.cad-navbar-actions'));
    expect(slot.nextElementSibling).toBe($('settings-btn'));
    expect(head().classList.contains('esp-connect-compact')).toBe(true);
    expect(head().dataset).toMatchObject({ size: 'small', look: 'outline', state: 'off' });
    expect(headBtn().querySelector('.esp-connect-dot')).not.toBeNull();
    expect(word()).toBe('Connect');
    $('espPanelEnabled').click(); // untick
    expect($('espHeaderConnect')).toBeNull();
    expect(document.querySelector('.esp-connect')).toBeNull();
  });
});

describe('the header button only while the board is on (hideWhenAway); Settings always', () => {
  it('board away: the header button hidden (no gap left), Settings shows the status; the board appears: shown, no hello sent', async () => {
    const { board } = await start('ok', { away: true });
    await until(() => board.looks.length > 0);
    await tick(20);
    expect(board.looks[0]).toBe('http://esp32-lab.local/panel');  // the client's look (stubbed fetch), never a link
    expect(head().dataset.away).toBe('1');
    expect(head().style.display).toBe('none');
    expect(head().querySelector('button')).toBeNull();
    expect(shown(ctl())).toBe(true);
    expect(ctl().dataset.state).toBe('off');
    expect(ctlButtons()[0]).toBe('Connect');
    board.away = false;                                       // the board is switched on
    await until(() => shown(head()));
    expect(shown(head())).toBe(true);
    expect(word()).toBe('Connect');
    expect(board.sockets.length).toBe(0);                     // looking never links, never says hello
    expect(board.hellos().length).toBe(0);
  });
});

describe('the header button opens the Board menu; its action connects, the way the client picks', () => {
  it('on this http page the menu\'s Connect goes by Wi-Fi to our board address; linked = "Board"', async () => {
    const { board, s } = await start();
    expect(location.protocol).toBe('http:');
    headTap();
    expect(board.sockets.at(-1).url).toBe(WS_URL);
    await until(() => s.status.state === 'linked');
    expect(s.status.transport).toBe('websocket');
    expect(word()).toBe('Board');
    expect(headBtn().title).toContain('ESP panel: linked (Wi-Fi)');
  });

  it('the menu\'s Disconnect while linked disconnects, and the next visit does not reconnect until the next connect', async () => {
    let { board, s } = await start();
    headTap();
    await until(() => s.status.state === 'linked');
    expect(menuActs()[0]).toBe('Disconnect');
    headTap();
    await tick(0);
    expect(s.status.state).toBe('off');
    expect(word()).toBe('Connect');
    expect(localStorage.getItem(AUTO_KEY)).toBe('0');
    stopEspPanel();
    ({ board, s } = await start());
    await tick(50);
    expect(board.sockets.length).toBe(0);
  });

  it('after a link, the next visit links by itself (the client\'s autoConnect), once', async () => {
    let { board, s } = await start();
    headTap();
    await until(() => s.status.state === 'linked');
    stopEspPanel();                           // destroy() goes through the client's disconnect;
    localStorage.setItem(AUTO_KEY, '1');      // closing the page does not
    ({ board, s } = await start());
    await until(() => s.status.state === 'linked');
    expect(s.status.state).toBe('linked');
    expect(board.sockets.length).toBe(1);     // the profile and the session both call autoConnect: one link
    expect(word()).toBe('Board');
  });

  it('the menu\'s Stop while connecting stops it', async () => {
    const { s } = await start('silent');
    headTap();
    expect(word()).toBe('Connecting…');
    expect(menuActs()).toEqual(['Stop']);
    headTap();
    await tick(0);
    expect(s.status.state).toBe('off');
    expect(word()).toBe('Connect');
  });
});

describe('the header and Settings show the same link state; Settings keeps the full control', () => {
  it('off / connecting / linked / lost / busy: the same state in both, the header\'s word, Settings\' buttons', async () => {
    const same = () => { expect(head().dataset.state).toBe(ctl().dataset.state); expect(ctl().dataset.state).toBe(startS.status.state); };
    const { board, s: startS } = await start('silent');
    same();
    expect(ctlButtons()[0]).toBe('Connect');
    expect(ctl().querySelector('.esp-connect-text').textContent).toBe('ESP panel: off');
    headTap();                                                 // connecting, from the header's menu
    same();
    expect(word()).toBe('Connecting…');
    expect(ctlButtons()).toEqual(['Stop']);
    ctl().querySelector('.esp-connect-button').click();       // Stop, from Settings: the header follows
    await tick(0);
    same();
    expect(word()).toBe('Connect');
    board.mode = 'ok';
    ctl().querySelector('.esp-connect-button').click();       // Connect, from Settings
    await until(() => startS.status.state === 'linked');
    same();
    expect(word()).toBe('Board');
    expect(ctlButtons()).toEqual(['Disconnect']);
    board.sockets.at(-1).onclose();                            // the board drops: the client retries
    await until(() => startS.status.state === 'lost');
    same();
    expect(head().dataset.away).toBe('1');                     // hideWhenAway: its retries are the look, hidden until it links
    expect(head().style.display).toBe('none');
    expect(ctlButtons()).toEqual(['Stop']);                    // Settings always shows it
    ctl().querySelector('.esp-connect-button').click();       // Stop, from Settings
    await tick(0);
    await until(() => shown(head()));
    board.mode = 'busy';
    startS.connectWifi();                                      // a connect the user did not tap (as a reconnect): never takes
    await until(() => startS.status.state === 'busy');
    same();
    expect(word()).toBe('Connect');                            // fd8ccf1: Connect takes it
    expect(headBtn().title).toContain('in use by Sketch Studio');
    expect(ctlButtons()).toEqual(['Connect']);
    expect(board.hellos().at(-1).take).toBeFalsy();
  });

  it('a tap on Connect TAKES a board another app holds, with the app\'s toast; a reconnect by itself never takes', async () => {
    let { board, s } = await start('busy');
    headTap();
    await until(() => s.status.state === 'linked');
    expect(board.hellos().at(-1).take).toBe(true);
    expect(ctl().dataset.state).toBe('linked');
    expect(toasts()).toContain('Took the board from Sketch Studio');
    stopEspPanel();                                           // a later visit: the client's autoConnect
    localStorage.setItem(AUTO_KEY, '1');
    ({ board, s } = await start('busy'));
    await until(() => s.status.state === 'busy');
    expect(board.hellos().length).toBe(1);
    expect(board.hellos()[0].take).toBeFalsy();               // never takes by itself
    expect(word()).toBe('Connect');
  });

  it('another app takes the board from us: its note in our toast, both controls say Connect again', async () => {
    const { board, s } = await start();
    headTap();
    await until(() => s.status.state === 'linked');
    board.takenBy('Sketch Studio');
    await tick(0);
    expect(s.status.state).toBe('taken');
    expect(word()).toBe('Connect');
    expect(ctlButtons()).toEqual(['Connect']);
    expect(toasts()).toContain('Sketch Studio took the board');
  });

  it('with Bluetooth in the browser, Settings also offers our "Connect (Bluetooth)" (the header stays one button)', async () => {
    vi.stubGlobal('navigator', { ...navigator, bluetooth: { requestDevice: vi.fn(() => new Promise(() => {})), getDevices: async () => [] } });
    await start();
    expect(ctlButtons()).toEqual(['Connect', 'Connect (Bluetooth)']);
    expect(head().querySelectorAll('button').length).toBe(1);
    headBtn().click();                                         // the Board menu: the client's own short words (esp32-lab de47270 menuLabels; we pass none)
    expect(menuActs()).toEqual(['Connect', 'Bluetooth']);
  });

  it('the Bluetooth note no longer promises a reconnect by itself (measured on Chrome 159: only with the "Experimental Web Platform features" flag)', async () => {
    vi.stubGlobal('navigator', { ...navigator, bluetooth: { requestDevice: vi.fn(() => new Promise(() => {})), getDevices: async () => [] } });
    await start();
    const text = document.getElementById('espPanelSettings').textContent;
    expect(text).not.toMatch(/reconnect by themselves/i);
    expect(text).toContain('Bluetooth asks you to pick the board each visit, unless Chrome\'s "Experimental Web Platform features" flag is on.');
  });
});

describe('the client\'s own look, restyled by plain CSS (esp32-lab 7a1ed27: no inline styles, a weightless stylesheet)', () => {
  // the palette's own ESP rules: the header button's and Settings' (.esp-header-connect / #espPanelConnect)
  const espRules = () => [...HTML.matchAll(/^\s*(?:\.esp-header-connect|#espPanelConnect)[^{]*\{[^}]*\}/gm)].map((m) => m[0]);
  it('the palette\'s .esp-connect rules need no !important any more', () => {
    expect(espRules().length).toBeGreaterThanOrEqual(8);
    expect(espRules().filter((r) => r.includes('!important'))).toEqual([]);
  });

  it('a portrait phone (<= 600 px): the header holds the client\'s icon-only button (its board icon + the dot; the word is its name)', async () => {
    const phone = (q) => ({ matches: /max-width:\s*600px/.test(q), addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal('matchMedia', phone);
    const { s } = await start();
    expect(headBtn().querySelector('.esp-connect-icon svg')).not.toBeNull();
    expect(headBtn().querySelector('.esp-connect-dot')).not.toBeNull();
    expect(headBtn().querySelector('.esp-connect-word')).toBeNull();
    expect(headBtn().getAttribute('aria-label')).toBe('Connect');
    headTap();
    await until(() => s.status.state === 'linked');
    expect(headBtn().getAttribute('aria-label')).toBe('Board');
    expect(headBtn().title).toContain('ESP panel: linked (Wi-Fi)');
  });

  it('wider than a portrait phone: the word button, as before', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    await start();
    expect(headBtn().querySelector('.esp-connect-icon')).toBeNull();
    expect(word()).toBe('Connect');
  });

  it('the Fusion palette (body.fusion-mode, ~1000 px of header): the icon-only button too, also when the class lands after the session started', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const icon = () => !!headBtn()?.querySelector('.esp-connect-icon svg') && !headBtn().querySelector('.esp-connect-word');
    try {
      document.body.classList.add('fusion-mode');
      await start();
      expect(icon()).toBe(true);
      expect($('espHeaderConnect').hasAttribute('data-icon-only')).toBe(true); // the CSS square (bspline_gen_palette.html)
      expect(headBtn().getAttribute('aria-label')).toBe('Connect');
      stopEspPanel();
      document.body.classList.remove('fusion-mode');
      await start();
      expect(icon()).toBe(false);
      expect(word()).toBe('Connect');
      document.body.classList.add('fusion-mode');                // main.js onFusionDetected, after the page (and the session) started
      await until(() => icon());
      expect(head().querySelectorAll('button').length).toBe(1);  // made again, not added
      document.body.classList.remove('fusion-mode');
      await until(() => !icon());
      expect(word()).toBe('Connect');
    } finally { document.body.classList.remove('fusion-mode'); }
  });

  it('the Fusion palette hides Settings\' "Connect (Bluetooth)" and the Bluetooth note (.web-only: no picker there, "no device chosen"); Wi-Fi stays', async () => {
    vi.stubGlobal('navigator', { ...navigator, bluetooth: { requestDevice: vi.fn(() => new Promise(() => {})), getDevices: async () => [] } });
    const css = document.createElement('style');
    css.textContent = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
    document.head.append(css);
    const shownEl = (el) => getComputedStyle(el).display !== 'none';
    try {
      await start();
      const alt = () => document.querySelector('#espPanelConnect .esp-connect-alt');
      const btNote = () => [...document.querySelectorAll('#espPanelSettings .web-only')].find((n) => /Bluetooth asks you/.test(n.textContent));
      expect(alt().textContent).toBe('Connect (Bluetooth)');
      expect(btNote()).toBeTruthy();
      expect(shownEl(alt())).toBe(true);                         // on the web: offered
      expect(shownEl(btNote())).toBe(true);
      stopEspPanel();
      // in Fusion (a fresh Settings: jsdom keeps an element's computed style when only an ancestor's class changes)
      document.body.classList.add('fusion-mode');
      await start();
      expect(alt().textContent).toBe('Connect (Bluetooth)');     // the client still draws it ...
      expect(shownEl(alt())).toBe(false);                        // ... and the one Fusion-mode rule hides it
      expect(shownEl(btNote())).toBe(false);
      const connect = document.querySelector('#espPanelConnect .esp-connect-button');
      expect(connect.textContent).toBe('Connect');               // Wi-Fi stays
      expect(shownEl(connect)).toBe(true);
      expect(document.getElementById('espPanelSettings').textContent).toContain('Wi-Fi (ws://esp32-lab.local:82/panel) only works from an http:// page');
    } finally { document.body.classList.remove('fusion-mode'); css.remove(); }
  });
});

describe('Settings tabs (main/settings-tabs.js SETTINGS_TABS): every ESP Settings row is in the Devices tab', () => {
  it('the connect control, Home\'s buttons, the hide switches, the rules and the controls lists all sit in the Devices pane', async () => {
    mountSettingsTabs(document);
    await start();
    for (const d of $('espPanelSettings').querySelectorAll('details')) { d.open = true; d.dispatchEvent(new Event('toggle')); }
    const pane = (id) => $(id)?.closest('[data-settings-pane]')?.dataset.settingsPane;
    const ids = ['espPanelEnabled', 'espPanelConnect', 'espPanelHome', 'espPanelHomeAdd', 'espPanelHide', 'espPanelRules', 'espPanelControls', 'espPanelRole'];
    expect(Object.fromEntries(ids.map((id) => [id, pane(id)]))).toEqual(Object.fromEntries(ids.map((id) => [id, 'devices'])));
  });
});

describe('the Board menu (esp32-lab 4ec9221): the header button opens the link and OUR board settings, in step with Settings\' ESP tab', () => {
  /** In the open menu: its mode tiles (one per ESP_MODES entry, in order), a type's "On the board" box, a select by its row's words. */
  const mTiles = () => [...menu().querySelectorAll('.esp-settings-tile')];
  const mTile = (id) => mTiles()[ESP_MODES.findIndex((m) => m.id === id)];
  const mMode = () => { const i = mTiles().findIndex((t) => t.classList.contains('on')); return i < 0 ? 'custom' : ESP_MODES[i].id; };
  const mBoardBox = (id) => menu().querySelector(`input[aria-label="${tabTypes().find((t) => t.id === id).label}: on the board"]`);
  const mFold = () => menu().querySelector('details.esp-settings-fold');
  const mSelect = (words) => [...menu().querySelectorAll('.esp-settings-row')].find((r) => r.textContent.startsWith(words))?.querySelector('select') ?? null;
  const stored = () => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)]));

  it('(a) a click on the header button opens a menu holding our modes (a tile per ESP_MODES), our content types\' boxes, Swap with / BOOT / PWR; nothing written; the button again closes it', async () => {
    const { s } = await start();
    const before = stored();
    expect(menu()).toBeNull();
    headBtn().click();
    expect(menu()?.getAttribute('role')).toBe('dialog');
    expect(headBtn().getAttribute('aria-expanded')).toBe('true');
    expect(menuActs()).toEqual(['Connect']);                               // the state's action first
    expect(document.activeElement).toBe(menu());                           // the dialog has the focus, not its first button (esp32-lab c88a037: Enter disconnected)
    expect(mTiles().map((t) => t.querySelector('.esp-settings-name').textContent)).toEqual(ESP_MODES.map((m) => m.label));
    expect(mMode()).toBe(s.tabState.mode);                                 // the mode in force, as the tab shows it
    expect(mMode()).toBe(modeNow());
    expect([...menu().querySelectorAll('.esp-settings-type')].map((n) => n.textContent)).toEqual(tabTypes().map((t) => t.label));
    for (const w of ['Swap with', 'BOOT, short press', 'PWR, short press']) expect(mSelect(w)?.value, w).toBe(tabSelect(w).value);
    expect([...mSelect('Swap with').options].map((o) => o.value)).toEqual(['', ...ESP_MODES.map((m) => m.id), '=now']);
    // esp32-lab 2aea87d: one preview of the set in use; the boxes folded (shut: a mode is in force); Swap with after BOOT / PWR
    expect(menu().querySelector('.esp-settings-preview svg')).not.toBeNull();
    expect(mFold().open).toBe(false);
    expect(mFold().querySelector('summary').textContent).toBe('Choose page by page');
    expect(mFold().contains(mBoardBox('layers'))).toBe(true);
    expect([...menu().querySelectorAll('.esp-settings-row > span:first-child')].map((n) => n.textContent)).toEqual(['BOOT, short press', 'PWR, short press', 'Swap with']);
    expect(menu().querySelector('.esp-settings-connect')).toBeNull();     // the link is the menu's head: no second connect control
    expect(stored()).toEqual(before);                                      // opening it writes nothing (an untouched device stays untouched)
    headBtn().click();                                                     // the button again: closed
    expect(menu()).toBeNull();
    expect(headBtn().getAttribute('aria-expanded')).toBe('false');
  });

  it('(a) without a Settings box (no #espPanelSettings) the menu still holds our modes: the tab\'s state alone, no tab drawn', async () => {
    const board = fakeBoard();
    vi.stubGlobal('WebSocket', board.WS);
    vi.stubGlobal('fetch', board.fetch);
    const s = startEspPanel({ container: null });
    await until(() => shown(head()));
    expect(document.querySelector('.esp-settings')).toBeNull();           // no tab anywhere in the page (not even a detached one's connect control)
    headBtn().click();
    expect(mTiles().map((t) => t.querySelector('.esp-settings-name').textContent)).toEqual(ESP_MODES.map((m) => m.label));
    mTile('canvas').click();
    expect(s.tabState.mode).toBe('canvas');
    expect(s.role).toBe('canvas');
  });

  it('(b) a change made in the menu shows in the Settings tab and in our settings; a change made in the tab shows in the open menu', async () => {
    const { s } = await start();
    headBtn().click();
    // menu -> tab and our settings: a mode tile
    const pickMode = ESP_MODES.find((m) => m.id === 'remote');
    expect(mMode()).not.toBe(pickMode.id);
    mTile(pickMode.id).click();
    await tick(0);
    expect(s.tabState.mode).toBe(pickMode.id);
    expect(modeNow()).toBe(pickMode.id);                                   // the tab's tile
    expect(s.content.board).toEqual(orderTypes(pickMode.board));          // our boxes (the role / board set) followed
    expect(mMode()).toBe(pickMode.id);
    // menu -> tab: a select (Swap with)
    await pick(mSelect('Swap with'), 'canvas', () => tick(0));
    expect(tabSelect('Swap with').value).toBe('canvas');
    expect(s.alternate).toBe('canvas');
    // tab -> menu: a box ticked in the tab, the menu open meanwhile
    const off = tabTypes().map((t) => t.id).find((id) => !pickMode.board.includes(id));
    expect(mBoardBox(off).checked).toBe(false);
    await tickBox(boardBox(off), true, () => tick(0));
    expect(s.content.board).toContain(off);
    expect(mBoardBox(off).checked).toBe(true);                             // the open menu redrew
    expect(mMode()).toBe('custom');
    expect(mFold().open).toBe(true);                                       // Custom: the boxes open by themselves (2aea87d)
    expect(mFold().querySelector('summary').textContent).toBe('Custom: your own choice');
    expect(mMode()).toBe(modeNow());
    // tab -> menu: a key choice; a tile
    await pick(tabSelect('PWR, short press'), 'swap', () => tick(0));
    expect(mSelect('PWR, short press').value).toBe('swap');
    await pick(mSelect('BOOT, short press'), 'none', () => tick(0));       // menu -> tab: a key choice
    expect(tabSelect('BOOT, short press').value).toBe('none');
    expect(s.tabState.keys).toEqual({ 1: 'none', 2: 'swap' });
    tile('preview').click();
    await tick(0);
    expect(mMode()).toBe('preview');
    expect(s.role).toBe('preview');
  });

  it('"More settings…" (ESP_HEADER_CONNECT.more) closes the menu and opens Settings on the Devices tab, at the ESP rows', async () => {
    const tabs = mountSettingsTabs(document);
    tabs.select('general');
    const opened = vi.fn();
    $('settings-btn').addEventListener('click', opened);                  // the header's Settings button (the page's inline handler opens the modal)
    await start();
    headBtn().click();
    const more = menu().querySelector('.esp-menu-more');
    expect(more?.textContent).toBe('More settings…');
    more.click();
    expect(menu()).toBeNull();
    expect(opened).toHaveBeenCalledTimes(1);                               // Settings' own button: the page opens its modal
    expect(tabs.current()).toBe('devices');
    expect($('espPanelSection').closest('[data-settings-pane]').hidden).toBe(false);
    expect(ESP_HEADER_CONNECT.more).toEqual({ open: 'settings-btn', tab: 'devices', row: 'espPanelSection' });
    expect($('espBoardSettings').closest('[data-settings-pane]').dataset.settingsPane).toBe('devices');
  });
});

describe('the preview draws OUR window (esp32-lab 8b0127b window: { shape, parts }): its layout picked as the header button\'s icon-only is, in the tab and the menu', () => {
  // layoutPicture's window: a PC window 42 x 31.5, a phone 17.5 x 33; each part a faint block, read back in the frame's
  // 0-100 (block(): x = cx + x * cw / 100 + 0.4, w = w * cw / 100 - 0.8; the frame inset 1.4 / 1.2 in a wide window)
  const SHAPE_OF = { '42x31.5': 'wide', '19x34': 'tall', '17.5x33': 'phone' };
  const drawn = (root) => {
    const svg = root?.querySelector('.esp-settings-preview svg')?.outerHTML ?? '';
    const m = svg.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="[23]" fill="currentColor" fill-opacity="0.04"/);
    if (!m) return { shape: null, parts: [] };
    const [sx, sy, sw, sh] = m.slice(1).map(Number), shape = SHAPE_OF[`${m[3]}x${m[4]}`] ?? `${m[3]}x${m[4]}`;
    const cx = sx + 1.4, cy = sy + 4 + 1.2, cw = sw - 2.8, ch = sh - 4 - 2.6; // a wide window's frame (8b0127b)
    const parts = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="0.8" fill="currentColor" opacity="0.1"/g)]
      .map((p) => p.slice(1).map(Number)).map(([x, y, w, h]) => shape !== 'wide' ? 'part'
        : { x: Math.round((x - 0.4 - cx) / cw * 1000) / 10, w: Math.round((w + 0.8) / cw * 1000) / 10 });
    return { shape, parts };
  };
  const both = () => { if (!menu()) headBtn().click(); const r = { tab: drawn($('espBoardSettings')), menu: drawn(menu()) }; headBtn().click(); return r; };
  // the screen by its media query only (owner 2026-12-23: "Fusion is just a screen size"): `phone` = whether the app's own stacking
  // query (MOBILE_QUERY, editor/breakpoints.js) matches; a flip fires the queries' 'change' listeners as a real window does
  const screen = { phone: false, listeners: new Set() };
  const media = (phone) => { screen.phone = phone; screen.listeners.clear();
    vi.stubGlobal('matchMedia', (q) => ({ get matches() { return screen.phone && q === MOBILE_QUERY; },
      addEventListener(_, fn) { screen.listeners.add(fn); }, removeEventListener(_, fn) { screen.listeners.delete(fn); } })); };
  const flip = (phone) => { screen.phone = phone; for (const fn of [...screen.listeners]) fn(); };
  // the measured frames' columns (ESP_SITE_REGIONS): header, sidebar, view
  const PC = [{ x: 0, w: 100 }, { x: 0, w: 20.3 }, { x: 21.1, w: 78.9 }];
  const PHONE = ['part', 'part', 'part'];
  const PC_BOTH = { tab: { shape: 'wide', parts: PC }, menu: { shape: 'wide', parts: PC } };
  const PHONE_BOTH = { tab: { shape: 'phone', parts: PHONE }, menu: { shape: 'phone', parts: PHONE } };

  it('the layout is the screen\'s only: MOBILE_QUERY matches -> the phone frame, else our 1280 pc frame; the Fusion palette (body.fusion-mode) changes nothing, before the start or after it', async () => {
    try {
      media(false);
      await start();
      expect(both()).toEqual(PC_BOTH);
      stopEspPanel();
      media(true);
      await start();
      expect(both()).toEqual(PHONE_BOTH);
      stopEspPanel();
      // the Fusion palette (a wide window, 1000 px): the pc frame, the same as a browser's; the class is not a layout
      media(false);
      document.body.classList.add('fusion-mode');
      await start();
      expect(both()).toEqual(PC_BOTH);
      stopEspPanel();
      document.body.classList.remove('fusion-mode');
      await start();
      expect(both()).toEqual(PC_BOTH);
      document.body.classList.add('fusion-mode'); // main.js onFusionDetected, after the session started: the picture stays the pc one
      await tick(60);
      expect(both()).toEqual(PC_BOTH);
      // a narrow Fusion palette (the app stacks): the phone frame, by the query, class or not
      flip(true);
      await until(() => drawn($('espBoardSettings')).shape === 'phone');
      expect(both()).toEqual(PHONE_BOTH);
    } finally { document.body.classList.remove('fusion-mode'); }
  });

  it('the screen changing size after the start (the window narrows to the stacked layout and back): the tab and the open menu draw the new frame', async () => {
    media(false);
    await start();
    expect(both()).toEqual(PC_BOTH);
    headBtn().click(); // the menu stays open across the flips
    flip(true);
    await until(() => drawn($('espBoardSettings')).shape === 'phone' && drawn(menu()).shape === 'phone');
    expect({ tab: drawn($('espBoardSettings')), menu: drawn(menu()) }).toEqual(PHONE_BOTH);
    flip(false);
    await until(() => drawn($('espBoardSettings')).shape === 'wide' && drawn(menu()).shape === 'wide');
    expect({ tab: drawn($('espBoardSettings')), menu: drawn(menu()) }).toEqual(PC_BOTH);
  });
});

describe('the PC popover stays open while a mode is picked in it, linked (esp32-lab c4be9f7: only a real resize closes it)', () => {
  it('linked, the popover open: a mode tile, then the synthetic resize the app sends when a mode hides a panel (esp-panel-hide.js, for the 3D view) -- the same popover stays open, on the new mode; Esc still closes it', async () => {
    const { s } = await start();
    headTap();
    await until(() => s.status.state === 'linked');
    if (!menu()) headBtn().click();
    const open = menu();
    expect(open.classList.contains('esp-menu-sheet')).toBe(false); // the PC popover (jsdom: 1024 px wide)
    const pick = ESP_MODES.find((m) => m.offSite.includes('panels')); // hides the sidebar (ESP_HIDE_HOW.sidebar: resize)
    [...open.querySelectorAll('.esp-settings-tile')][ESP_MODES.indexOf(pick)].click();
    window.dispatchEvent(new window.Event('resize')); // the window's size unchanged, as esp-panel-hide.js sends it
    await tick(20);
    expect(menu(), 'the popover closed on the synthetic resize').toBe(open);
    expect([...menu().querySelectorAll('.esp-settings-tile')].findIndex((t) => t.classList.contains('on'))).toBe(ESP_MODES.indexOf(pick));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(menu()).toBeNull();
  });
});
