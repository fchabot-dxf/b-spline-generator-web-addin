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
import { startEspPanel, stopEspPanel, ESP_PANEL_APP } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel.js';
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

describe('one tap: the client connects, the way it picks', () => {
  it('on this http page a tap goes by Wi-Fi to our board address; linked = "Board"', async () => {
    const { board, s } = await start();
    expect(location.protocol).toBe('http:');
    headBtn().click();
    expect(board.sockets.at(-1).url).toBe(WS_URL);
    await until(() => s.status.state === 'linked');
    expect(s.status.transport).toBe('websocket');
    expect(word()).toBe('Board');
    expect(headBtn().title).toContain('ESP panel: linked (Wi-Fi)');
  });

  it('a tap while linked disconnects, and the next visit does not reconnect until the next connect', async () => {
    let { board, s } = await start();
    headBtn().click();
    await until(() => s.status.state === 'linked');
    headBtn().click();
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
    headBtn().click();
    await until(() => s.status.state === 'linked');
    stopEspPanel();                           // destroy() goes through the client's disconnect;
    localStorage.setItem(AUTO_KEY, '1');      // closing the page does not
    ({ board, s } = await start());
    await until(() => s.status.state === 'linked');
    expect(s.status.state).toBe('linked');
    expect(board.sockets.length).toBe(1);     // the profile and the session both call autoConnect: one link
    expect(word()).toBe('Board');
  });

  it('a tap while connecting stops it', async () => {
    const { s } = await start('silent');
    headBtn().click();
    expect(word()).toBe('Connecting…');
    headBtn().click();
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
    headBtn().click();                                         // connecting, from the header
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
    headBtn().click();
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
    headBtn().click();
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
    headBtn().click();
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
