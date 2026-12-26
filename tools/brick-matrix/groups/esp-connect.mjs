// Brick matrix group 'esp-connect': the ESP panel's header connect button (the client's link.connectButton with hideWhenAway,
// esp32-lab 9bb1add; main/esp-panel.js ESP_HEADER_CONNECT; on the 390 px phone and in the Fusion palette its iconOnly button:
// the word is its aria-label) in the real app at every size, with NO board: the page's WebSocket is
// a fake that answers like the device (as tests/esp-panel*.test.js and groups/esp-sidebar.mjs), in a mode the row picks -- 'ok'
// (answers hello), 'busy' (another app holds it: error busy + holder, unless the hello takes it), 'silent' (never opens),
// 'refuse' (closes at once: the client retries) -- and the client's "is the board on?" look (a no-cors fetch of the board's
// /panel) is answered in the page too (`away`: no answer). Nothing ever goes to esp32-lab.local.
// Per size (desktop, phone, phone landscape x2, the Fusion palette 1000x731 with body.fusion-mode), on a fresh seeded page:
//   (a) ESP off: no connect button, the header as the app lays it (a full screenshot, pixel-compared with another tree's run:
//       ESP_CONNECT_STATES=a with --root on that tree)
//   then ESP on (the Settings switch) with the board away: the header button hidden, the header exactly (a), Settings showing
//   the status; the board on: the button's states, each tapped with a real pointer -- since esp32-lab 4ec9221 a tap on the
//   button opens the client's BOARD MENU and the menu's main action (what the state needs) is tapped, then Esc closes it:
//   Connect (off) -> Connecting (silent board) -> tap: stopped -> Board (linked) -> tap: disconnected -> busy (an untapped
//   connect: Connect, never taken) -> tap: TAKEN (fd8ccf1: a user's Connect takes it, our toast) -> taken by another app
//   (Connect again, our toast) -> Retrying (the board refuses: hidden again, the link's retries are the look; Settings: lost)
//   per state: the header still one row, every header button the size and row (a) had (they shift left: right-aligned), the
//   project name still readable (it yields room, ends in "..."),
//   nothing past the screen, the connect button on screen and hit-testable, >= 28 px tall on a touch screen, and the
//   Settings control showing the same link state. A header screenshot per size x state: espcb_<size>_<state>.png.
//   Linked, an ALTERNATE set (the shared ESP tab's "Swap with"; main/esp-panel.js ESP_HEADER_SWAP, owner 2026-12-21): the swap button shows
//   beside the connect button on a wide header; on a portrait phone and in the Fusion palette (owner 2026-12-23 B, `iconOnlyHides`) there is
//   none, the Board button stays and the Board menu's own Swap button (esp32-lab e990493) swaps -- the header still one row, no button squeezed, the name readable, the swap on screen, hit-testable,
//   >= 28 px on a touch screen; a real tap swaps (the mode flips), a second one swaps back; None hides it again.
//   THE BOARD MENU itself (esp32-lab 4ec9221, its 2aea87d look; main/esp-panel.js ESP_HEADER_CONNECT.more), opened with a real
//   tap -- a popover at 600 px and wider, a bottom sheet below, in the browser's top layer, inside the screen at every size:
//   not linked, the full-width Connect first and the other ways as "or by" links; linked, Disconnect on the status row, its
//   mode bar = ESP_MODES with the mode in force = Settings' tab's, one preview, the boxes folded under "Choose page by page",
//   BOOT, PWR, then Swap with; a real tap on one of its tiles moves the mode and Settings' tab with it, a tab tile moves the
//   open menu; real taps on the fold and a box make the set Custom (the fold open, "Custom: your own choice"); on a touch
//   screen every control >= 28 px, in the menu (both states) and in Settings' tab; Esc closes it; "More settings…" opens
//   Settings on the Devices tab at the ESP rows. Screenshots espcb_<size>_b1_board_menu_off.png, _d1_board_menu.png,
//   _d1b_board_menu_custom.png, _d1c_more_settings.png.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
import { writeFileSync } from 'node:fs';
import path from 'node:path';

export const ESP_CONNECT = {
  sizes: [
    { name: 'desktop 1280x800', tag: 'desktop', width: 1280, height: 800, mobile: false },
    { name: 'phone 390x844', tag: 'phone', width: 390, height: 844, mobile: true },
    { name: 'landscape 844x390', tag: 'land844', width: 844, height: 390, mobile: true },
    { name: 'landscape 952x360', tag: 'land952', width: 952, height: 360, mobile: true },
    // the Fusion add-in palette: body.fusion-mode set on the page as main.js onFusionDetected does (its ~1000 px header crowded)
    { name: 'fusion palette 1000x731', tag: 'fusion', width: 1000, height: 731, mobile: false, fusion: true },
  ],
  minTouchPx: 28,
  iconOnlyMaxPx: 600, // main/esp-panel.js ESP_HEADER_CONNECT.iconOnly.query: the client's iconOnly button at or below this width (and in Fusion: .bodyClass)
  minNamePx: 18, // the project name yields to the buttons (the phone header's declared rule, 2026-10-14) and ends in "…": a first letter + "…" (390 px phone with the board on: 22 px, "U…"), never vanish
  tolPx: 0.5,
  introducedBy: 'esp-connect-btn',
  swap: { alternate: 'canvas', introducedBy: 'esp-mode-swap' }, // the alternate the swap rows pick; the build that added the button
  menu: { sheetBelowPx: 600, tapMode: 'remote', introducedBy: 'esp-board-menu', // the client's sheet breakpoint (espPanel.js openMenu); the tile the in-step row taps (Remote: nothing leaves the app)
    hideMode: 'preview', // the tile the popover row taps: it takes the 3D view off the app (ESP_HIDE_HOW.view), so the app sends its synthetic resize; the swap rows after it then swap to Canvas, which must not inherit the view's box (a page hides only while its type is on the board)
    customBox: 'Panels: on the board', // the box the Custom row ticks (the Layers mode has Panels off the board: ticked, the set is Custom)
    rows: Object.freeze(['BOOT, short press', 'PWR, short press', 'Swap with']) }, // the menu's select rows in their order (esp32-lab 2aea87d: Swap with last)
};
export const rows = [];

let js, jsJSON, sleep, checkRow, send, shot, waitApp;
export function bind(ctx) { ({ js, jsJSON, sleep, checkRow, send, shot, waitApp } = ctx); }
export async function run() { await runEspConnect(); }

const OUT = (() => { const i = process.argv.indexOf('--out'); return path.resolve(i > 0 ? process.argv[i + 1] : 'brick-matrix-report'); })();

const SEED_AND_FAKE_BOARD = `try { localStorage.clear(); } catch (e) {}
  (() => { let a = 0x2f6b9d1; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  (() => { const B = window.__espFakeBoard = { mode: 'ok', away: true, hellos: [], sockets: 0, looks: 0 };
    const r0 = (ws) => ws.mode === 'ok' && B.mode === 'ok' && !ws.closed && B.last === ws; B.pings = 0; // this socket pings: an 'ok' board, still the one linked
    const realFetch = window.fetch; // the client's look at the board (hideWhenAway): answered here, never the network
    window.fetch = (input, init) => { const u = typeof input === 'string' ? input : input && input.url; if (!/esp32-lab[.]local/.test(String(u))) return realFetch(input, init);
      B.looks++; return B.away ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(new Response('', { status: 200 })); };
    const HELLO = { t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, max: 65536 };
    const BUSY = { t: 'error', code: 'busy', msg: 'held by Sketch Studio (sketch-studio) over wifi for 300 s', holder: { app: { id: 'sketch-studio', name: 'Sketch Studio' }, via: 'wifi', for_s: 300 } };
    class FakeWS { constructor(url) { this.url = url; this.mode = B.mode; B.sockets++; B.last = this;
        if (this.mode === 'refuse') setTimeout(() => this.onclose && this.onclose(), 0);
        else if (this.mode !== 'silent') setTimeout(() => this.onopen && this.onopen(), 0); }
      send(d) { if (typeof d !== 'string') return; for (const line of d.split('\\n')) { if (!line) continue; const m = JSON.parse(line);
        if (m.t === 'hello') { B.hellos.push({ take: !!m.take }); const r = this.mode !== 'busy' ? HELLO : m.take ? Object.assign({}, HELLO, { took: BUSY.holder }) : BUSY; setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify(r) }), 0); }
        // the board's own keep-alive (SPEC 6: each side pings after 2 s of saying nothing): without it the client heard
        // nothing while it streamed a 3D piece to this board (3D preview: mesh parts, never answered here) and dropped
        // the link after 6 s ('no answer for 6 s'), which a real board's pings prevent
        if (m.t === 'hello' && r0(this) && !this.pinger) this.pinger = setInterval(() => { if (!r0(this)) return; this.onmessage && this.onmessage({ data: JSON.stringify({ t: 'ping', n: ++B.pings }) }); }, 2000);
        if (m.t === 'ping') setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ t: 'pong', n: m.n }) }), 0); } }
      close() { this.closed = true; clearInterval(this.pinger); setTimeout(() => this.onclose && this.onclose(), 0); } }
    window.WebSocket = FakeWS; })();`;
// the session, read only once ESP is on (its Settings box shown): with ESP off the probe must not load the panel modules either
const SESSION = `(document.getElementById('espPanelSettings')?.hidden === false ? (await import('./main/esp-panel.js')).espPanelSession() : null)`;
/** In the page: the header now -- its rect, every header button's rect (by id / the slot's), the connect button. */
const HEADER = `(async () => JSON.stringify(await (async () => {
  const R = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left * 2) / 2, y: Math.round(r.top * 2) / 2, w: Math.round(r.width * 2) / 2, h: Math.round(r.height * 2) / 2 }; };
  const nav = document.querySelector('.cad-navbar'), acts = nav.querySelector('.cad-navbar-actions');
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none'; };
  const btns = {}; for (const b of acts.querySelectorAll('button')) if (shown(b) && !b.closest('#espHeaderConnect')) btns[b.id] = R(b);
  const slot = document.getElementById('espHeaderConnect'); const cb = slot && slot.querySelector('.esp-connect-button');
  let conn = null;
  if (cb) { const r = cb.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    conn = { rect: R(cb), word: (cb.querySelector('.esp-connect-word') || {}).textContent || cb.getAttribute('aria-label') || '', icon: !!cb.querySelector('.esp-connect-icon svg'), title: cb.title, state: slot.firstElementChild && slot.firstElementChild.dataset.state,
      hit: !!hit && (hit === cb || cb.contains(hit)), onScreen: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5 }; }
  const ctl = document.querySelector('#espPanelConnect .esp-connect'); const s = ${SESSION};
  const head = document.querySelector('#espHeaderConnect > .esp-connect');
  const sw = document.getElementById('espHeaderSwap'); let swap = null;
  if (sw && shown(sw)) { const r = sw.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    swap = { rect: R(sw), hit: !!hit && (hit === sw || sw.contains(hit)), onScreen: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5,
      connectShown: !!cb && shown(cb), mode: (s && s.tabState ? s.tabState.mode : null) }; }
  const name = document.getElementById('fmCurrentFileLabel');
  return { nav: R(nav), btns, conn, swap, mode: (s && s.tabState ? s.tabState.mode : null), settings: ctl ? ctl.dataset.state : null, settingsShown: !!ctl && getComputedStyle(ctl).display !== 'none' && !ctl.dataset.away,
    away: head ? head.dataset.away === '1' : null, link: s ? s.status.state : null,
    name: name && shown(name) ? R(name) : null, pageW: document.documentElement.scrollWidth, innerW: innerWidth,
    toasts: [...((document.getElementById('cpmToastHost') || {}).children || [])].map((t) => t.textContent),
    fake: { hellos: window.__espFakeBoard.hellos, sockets: window.__espFakeBoard.sockets, looks: window.__espFakeBoard.looks } }; })()))()`;
const rect = (r) => (r ? `${r.w}x${r.h}@${r.x},${r.y}` : 'none');
const same = (a, b, tol) => !!a && !!b && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= tol);
/** A header button not squeezed: its size and row as before (right-aligned, so one more button moves the others left). */
const sameSize = (a, b, tol) => !!a && !!b && ['y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= tol);

async function sizeTo(sz) {
  await send('Emulation.setDeviceMetricsOverride', { width: sz.width, height: sz.height, deviceScaleFactor: 1, mobile: sz.mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: sz.mobile, maxTouchPoints: sz.mobile ? 5 : 1 });
  await send('Emulation.setEmulatedMedia', { features: sz.mobile ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] : [] });
}
/** A screenshot of the header band only (its bottom + 6 px). */
async function headerShot(name, nav) {
  const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: nav.x + nav.w, height: nav.y + nav.h + 6, scale: 1 } });
  writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.result.data, 'base64'));
}
const setMode = (m) => js(`(() => { window.__espFakeBoard.mode = ${JSON.stringify(m)}; return 1; })()`);
const setAway = (on) => js(`(() => { window.__espFakeBoard.away = ${on}; return 1; })()`);
/** A real pointer tap on the element `sel` finds (scrolled into its scroller's view first, hit-tested at its centre). */
async function tapAt(sel) {
  const at = await jsJSON(`JSON.stringify((() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return { miss: 'MISSING' }; b.scrollIntoView({ block: 'nearest' });
    const r = b.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const h = document.elementFromPoint(x, y);
    return h && (h === b || b.contains(h)) ? { x, y } : { miss: 'COVERED' }; })())`);
  if (at.miss) return at.miss;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  return 'ok';
}
const HEAD_BTN = '#espHeaderConnect .esp-connect-button';
// the menu's action for the state (esp32-lab 2aea87d): the status row's Disconnect / Stop, else the full-width Connect / Take over
const MENU_ACTION = '.esp-menu .esp-menu-act, .esp-menu .esp-menu-primary'; // the client's button: its slot is display: contents, no box of its own
const menuOpen = () => js(`!!document.querySelector('.esp-menu')`);
/** A real Esc key (the client's menu closes on it). */
async function pressEsc() {
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
}
/** What the header button's one tap did before the Board menu (esp32-lab 4ec9221): a real tap opens the menu, a real tap on
 *  its main action (Connect / Stop / Disconnect / Take over: what the state needs), then Esc closes it. */
async function tapConnect() {
  const head = await tapAt(HEAD_BTN);
  if (head !== 'ok') return head;
  for (let t = 0; t < 2000 && !(await menuOpen()); t += 100) await sleep(100);
  const act = await tapAt(MENU_ACTION);
  await sleep(100);
  if (await menuOpen()) await pressEsc();
  return act;
}
/** Wait (up to `ms`) until the header's connect button is shown / hidden. */
async function headShown(want, ms = 8000) {
  for (let t = 0; t < ms; t += 100) { if ((await js(`(() => { const h = document.querySelector('#espHeaderConnect > .esp-connect'); return !!h && h.dataset.away !== '1' && !!h.querySelector('button'); })()`)) === want) return true; await sleep(100); }
  return false;
}
/** Wait (up to `ms`) until the link is in `state`. */
async function linkState(state, ms = 6000) {
  for (let t = 0; t < ms; t += 50) { if ((await js(`(async () => { const s = ${SESSION}; return s ? s.status.state : null; })()`)) === state) return true; await sleep(50); }
  return false;
}

/** The shared ESP tab's "Swap with" (the client's link.boardSettings in Settings' #espBoardSettings), picked as a hand does
 *  ('' = None). */
const pickAlternate = (id) => `(() => { const row = [...document.querySelectorAll('#espBoardSettings .esp-settings-row')].find((r) => r.textContent.startsWith('Swap with'));
  const sel = row && row.querySelector('select'); if (!sel) return 'MISSING'; sel.value = ${JSON.stringify(id)}; sel.dispatchEvent(new Event('change')); return 1; })()`;

/** In the page: the open Board menu -- its box, sheet or popover, in the top layer or not, its tiles against ESP_MODES, the
 *  mode in it / in force / in Settings' tab, the fold, the rows' order, the link's buttons, and (`touch`) every control under
 *  the touch minimum, in the menu and in Settings' tab. */
const MENU = `(async () => JSON.stringify(await (async () => {
  const R = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const vis = (e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.height > 0 && getComputedStyle(e).display !== 'none'; };
  const under = (root) => !root ? [] : [...root.querySelectorAll('button, select, input, summary')].filter(vis).map((e) => { const q = e.getBoundingClientRect();
    return { what: e.tagName.toLowerCase() + (e.type === 'checkbox' ? ':box' : '') + ' ' + (e.getAttribute('aria-label') || e.textContent.trim().slice(0, 24)), w: Math.round(q.width), h: Math.round(q.height) }; })
    .filter((x) => x.h < ${ESP_CONNECT.minTouchPx} - 0.5 || (x.what.startsWith('input:box') && x.w < ${ESP_CONNECT.minTouchPx} - 0.5));
  const { ESP_MODES } = await import('./main/esp-panel-content.js'); const s = ${SESSION};
  const modeIn = (tiles) => { const i = tiles.findIndex((t) => t.classList.contains('on')); return i < 0 ? 'custom' : ESP_MODES[i].id; };
  const tab = document.getElementById('espBoardSettings');
  const tabMode = modeIn([...document.querySelectorAll('#espBoardSettings .esp-settings-tile')]);
  const m = document.querySelector('.esp-menu'); if (!m) return { open: false, tabMode, tabSmall: under(tab) };
  const tiles = [...m.querySelectorAll('.esp-settings-tile')];
  const r = m.getBoundingClientRect(), inner = m.clientWidth - parseFloat(getComputedStyle(m).paddingLeft) - parseFloat(getComputedStyle(m).paddingRight); // inside the border and the padding
  const fold = m.querySelector('details.esp-settings-fold'), primary = m.querySelector('.esp-menu-primary');
  let top = false; try { top = m.matches(':popover-open'); } catch (e) { top = false; }
  return { open: true, sheet: m.classList.contains('esp-menu-sheet'), top, rect: R(m), inView: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5,
    tiles: tiles.map((t) => t.textContent.trim()), modes: ESP_MODES.map((x) => x.label), menuMode: modeIn(tiles), mode: s && s.tabState ? s.tabState.mode : null, tabMode,
    preview: !!m.querySelector('.esp-settings-preview svg'), fold: fold ? { open: fold.open, sum: fold.querySelector('summary').textContent } : null,
    rows: [...m.querySelectorAll('.esp-settings-row > span:first-child')].map((n) => n.textContent),
    acts: [...m.querySelectorAll('.esp-menu-act, .esp-menu-primary, .esp-menu-link')].map((b) => b.textContent),
    primaryFull: primary ? Math.abs(primary.getBoundingClientRect().width - inner) <= 1 : null,
    small: under(m), tabSmall: under(tab), more: !!m.querySelector('.esp-menu-more'),
    sizes: Object.fromEntries([['tile', '.esp-settings-tile'], ['summary', 'details.esp-settings-fold > summary'], ['box', '.esp-settings-types input'], ['select', '.esp-settings-row select'],
      ['act', '.esp-menu-act'], ['primary', '.esp-menu-primary'], ['link', '.esp-menu-link'], ['more', '.esp-menu-more']].map(([k, q]) => { const e = [...m.querySelectorAll(q)].find(vis); return [k, e ? Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height) : null]; })),
    title: (m.querySelector('.esp-menu-title') || {}).textContent || '', pageW: document.documentElement.scrollWidth, innerW: innerWidth }; })()))()`;
const boxTxt = (r) => (r ? `${r.w}x${r.h}@${r.x},${r.y}` : 'none');
const openMenuByTap = async () => { const t = await tapAt(HEAD_BTN); for (let i = 0; i < 20 && !(await menuOpen()); i++) await sleep(100); await sleep(300); return t; };
/** The menu's look common to every state: the sheet below 600 px, the popover else, in the top layer, inside the screen. */
const placed = (sz, m) => m.open && m.sheet === (sz.width < ESP_CONNECT.menu.sheetBelowPx) && m.top && m.inView && m.pageW <= m.innerW;

/** Not linked (the board on): the Board menu with the full-width Connect and its "or by" links; the touch minimum. */
async function checkMenuOff(sz, row) {
  const E = ESP_CONNECT;
  if (!(await js(`fetch('./main/esp-panel.js').then((r) => r.text()).then((t) => t.includes('openMoreSettings'))`))) return; // reported by checkMenu
  const tapped = await openMenuByTap();
  const m = await jsJSON(MENU);
  await shot(`espcb_${sz.tag}_b1_board_menu_off`);
  row(`the Board menu, not linked: ${sz.width < E.menu.sheetBelowPx ? 'a bottom sheet' : 'a popover'} in the top layer, inside the screen; Connect full width first, the other ways as links`,
    tapped === 'ok' && placed(sz, m) && m.acts[0] === 'Connect' && m.primaryFull === true && m.acts.slice(1).every((a) => ['Bluetooth', 'USB'].includes(a)),
    `tap ${tapped}; open ${m.open}; sheet ${m.sheet}; top layer ${m.top}; box ${boxTxt(m.rect)} in view ${m.inView}; actions ${JSON.stringify(m.acts)}; Connect full width ${m.primaryFull}; page ${m.pageW}/${m.innerW}`);
  if (sz.mobile) row('the Board menu not linked, on a touch screen: every control >= 28 px (Connect, the "or by" links, the mode bar, the fold, the selects)', m.open && !m.small.length, `under ${E.minTouchPx} px: ${JSON.stringify(m.small)}; sizes ${JSON.stringify(m.sizes)}`);
  await pressEsc();
  await sleep(200);
}

/** Linked: the header button's BOARD MENU (esp32-lab 4ec9221; 2aea87d's look) opened with real taps, measured, in step with
 *  Settings' tab; Custom opens the boxes' fold by itself; Esc closes it; "More settings…" opens Settings on the Devices tab. */
async function checkMenu(sz, row) {
  const E = ESP_CONNECT, M = E.menu;
  if (!(await js(`fetch('./main/esp-panel.js').then((r) => r.text()).then((t) => t.includes('openMoreSettings'))`))) {
    checkRow('esp-connect', `ESP connect ${sz.name}: the Board menu`, false, '', M.introducedBy); return;
  }
  const tapped = await openMenuByTap();
  const m = await jsJSON(MENU);
  await shot(`espcb_${sz.tag}_d1_board_menu`);
  row(`the Board menu: a real tap opens it (${sz.width < M.sheetBelowPx ? 'a bottom sheet' : 'a popover'} in the top layer), inside the screen; Disconnect on the status row; its mode bar = ESP_MODES, the mode in force = Settings' tab's; one preview; the boxes folded; BOOT, PWR, then Swap with; "More settings…"`,
    tapped === 'ok' && placed(sz, m) && JSON.stringify(m.acts) === '["Disconnect"]' && JSON.stringify(m.tiles) === JSON.stringify(m.modes) && m.menuMode === m.mode && m.tabMode === m.mode
      && m.preview && m.fold && !m.fold.open && m.fold.sum === 'Choose page by page' && JSON.stringify(m.rows) === JSON.stringify(M.rows) && m.more,
    `tap ${tapped}; open ${m.open}; sheet ${m.sheet}; top layer ${m.top}; box ${boxTxt(m.rect)} in view ${m.inView}; title "${m.title}"; actions ${JSON.stringify(m.acts)}; tiles ${JSON.stringify(m.tiles)}; `
    + `modes menu ${m.menuMode} / in force ${m.mode} / tab ${m.tabMode}; preview ${m.preview}; fold ${JSON.stringify(m.fold)}; rows ${JSON.stringify(m.rows)}; more ${m.more}; page ${m.pageW}/${m.innerW}`);
  // in step: a real tap on a menu tile -> the mode in force and the tab; a tab tile (as a hand in Settings) -> the open menu
  const was = m.mode;
  const idxOf = (id) => js(`import('./main/esp-panel-content.js').then((x) => x.ESP_MODES.findIndex((q) => q.id === ${JSON.stringify(id)}))`);
  const t1 = await tapAt(`.esp-menu .esp-settings-tile:nth-child(${(await idxOf(M.tapMode)) + 1})`);
  await sleep(400);
  const a1 = await jsJSON(MENU);
  const backToWas = async () => { await js(`(() => { const t = document.querySelectorAll('#espBoardSettings .esp-settings-tile')[${await idxOf(was)}]; if (!t) return 0; t.click(); return 1; })()`); await sleep(400); };
  await backToWas();
  const a2 = await jsJSON(MENU);
  row(`in step with Settings' tab: a real tap on the menu's ${M.tapMode} tile moves the mode and the tab; the tab's ${was} tile moves the open menu back`,
    t1 === 'ok' && was !== M.tapMode && a1.open && a1.mode === M.tapMode && a1.tabMode === M.tapMode && a1.menuMode === M.tapMode && a2.open && a2.mode === was && a2.menuMode === was && a2.tabMode === was,
    `tap ${t1}; ${was} -> menu ${a1.menuMode} / in force ${a1.mode} / tab ${a1.tabMode} -> back: menu ${a2.menuMode} / in force ${a2.mode} / tab ${a2.tabMode}`);
  // the popover stays open while a mode is picked (esp32-lab c4be9f7): a real tap on a mode that takes the 3D view off, which
  // sends the app's synthetic resize (esp-panel-hide.js, for the 3D view); before it the popover closed on any resize. The
  // 3D view's box it sets no longer reaches the swap rows below: a page hides only while its type is on the board
  if (sz.width >= M.sheetBelowPx) {
    await js(`(() => { window.__mxResizes = 0; window.addEventListener('resize', () => { window.__mxResizes++; }); const m = document.querySelector('.esp-menu'); if (m) m.dataset.mxOpen = '1'; return 1; })()`);
    const t5 = await tapAt(`.esp-menu .esp-settings-tile:nth-child(${(await idxOf(M.hideMode)) + 1})`);
    await sleep(700);
    const h = await jsJSON(MENU);
    const same = await js(`document.querySelector('.esp-menu')?.dataset.mxOpen === '1'`);
    const resizes = await js('window.__mxResizes');
    row(`the popover, linked: a real tap on the ${M.hideMode} tile (the 3D view leaves the app: the app sends a resize) leaves the SAME popover open, on ${M.hideMode} (esp32-lab c4be9f7)`,
      t5 === 'ok' && resizes > 0 && h.open && same && h.menuMode === M.hideMode && h.mode === M.hideMode,
      `tap ${t5}; resize events ${resizes}; open ${h.open} (the same one ${same}); menu ${h.menuMode} / in force ${h.mode} / tab ${h.tabMode}`);
    await backToWas();
  }
  // Custom: a real tap opens "Choose page by page", a real tap on a box makes the set Custom (the fold stays open)
  const t3 = await tapAt('.esp-menu details.esp-settings-fold > summary');
  await sleep(200);
  const t4 = await tapAt(`.esp-menu input[aria-label="${M.customBox}"]`);
  await sleep(400);
  const c = await jsJSON(MENU);
  await shot(`espcb_${sz.tag}_d1b_board_menu_custom`);
  row(`Custom: real taps on "Choose page by page" and on "${M.customBox}": the mode Custom in the menu, in force and in the tab; the fold open, "Custom: your own choice"; still inside the screen`,
    t3 === 'ok' && t4 === 'ok' && placed(sz, c) && c.menuMode === 'custom' && c.mode === 'custom' && c.tabMode === 'custom' && c.fold && c.fold.open && c.fold.sum === 'Custom: your own choice',
    `taps ${t3} / ${t4}; modes menu ${c.menuMode} / in force ${c.mode} / tab ${c.tabMode}; fold ${JSON.stringify(c.fold)}; box ${boxTxt(c.rect)} in view ${c.inView}`);
  if (sz.mobile) row('the Board menu linked, the boxes open, on a touch screen: every control >= 28 px (Disconnect, the mode bar, the fold, the boxes, the selects, More settings)', c.open && !c.small.length, `under ${E.minTouchPx} px: ${JSON.stringify(c.small)}; sizes ${JSON.stringify(c.sizes)}`);
  await backToWas();
  await pressEsc();
  await sleep(200);
  const closed = !(await menuOpen());
  row('Esc closes the Board menu', closed, `closed ${closed}`);
  // "More settings…": Settings, on the Devices tab, at the ESP rows; the tab's own controls >= 28 px on a touch screen (its fold open)
  await openMenuByTap();
  const t2 = await tapAt('.esp-menu .esp-menu-more');
  await sleep(400);
  const st = await jsJSON(`JSON.stringify((() => { const o = document.getElementById('settings-panel-overlay'); const sec = document.getElementById('espPanelSection'); const pane = sec && sec.closest('[data-settings-pane]');
    const r = sec ? sec.getBoundingClientRect() : null;
    return { menu: !!document.querySelector('.esp-menu'), overlay: o ? getComputedStyle(o).display : null, pane: pane ? pane.dataset.settingsPane : null, paneShown: !!pane && !pane.hidden, secTop: r ? Math.round(r.top) : null, innerH: innerHeight }; })())`);
  await shot(`espcb_${sz.tag}_d1c_more_settings`);
  row('"More settings…": the menu closes, Settings opens on the Devices tab with the ESP rows on screen',
    t2 === 'ok' && !st.menu && st.overlay !== 'none' && st.pane === 'devices' && st.paneShown && st.secTop !== null && st.secTop < st.innerH,
    `tap ${t2}; menu ${st.menu}; overlay ${st.overlay}; pane ${st.pane} shown ${st.paneShown}; ESP rows top ${st.secTop} / ${st.innerH}`);
  if (sz.mobile) {
    await js(`(() => { const d = document.querySelector('#espBoardSettings details.esp-settings-fold'); if (d) d.open = true; return 1; })()`);
    await sleep(200);
    const t = await jsJSON(MENU);
    row('Settings\' ESP tab, its boxes open, on a touch screen: every control >= 28 px (the mode bar, the fold, the boxes, the selects, Disconnect)', !t.tabSmall.length, `under ${E.minTouchPx} px: ${JSON.stringify(t.tabSmall)}`);
    await js(`(() => { const d = document.querySelector('#espBoardSettings details.esp-settings-fold'); if (d) d.open = false; return 1; })()`);
  }
  await js(`(() => { document.getElementById('close-settings-footer-btn')?.click(); return 1; })()`);
  await sleep(200);
}

/** Linked: an alternate set -> the header's swap button (ESP_HEADER_SWAP) shown, fitting; two real taps = swap and back;
 *  None -> hidden, the connect button back. */
async function checkSwap(sz, a, row) {
  const E = ESP_CONNECT, W = E.swap;
  if (!(await js(`fetch('./main/esp-panel.js').then((r) => r.text()).then((t) => t.includes('ESP_HEADER_SWAP'))`))) {
    checkRow('esp-connect', `ESP connect ${sz.name}: the header swap button`, false, '', W.introducedBy); return;
  }
  const iconOnly = sz.width <= E.iconOnlyMaxPx || !!sz.fusion;
  const modeWas = (await jsJSON(HEADER)).mode;
  await js(pickAlternate(W.alternate));
  await sleep(300);
  const h = await jsJSON(HEADER);
  await headerShot(`espcb_${sz.tag}_d2_swap_button`, h.nav);
  const moved = Object.keys(a.btns).filter((id) => !sameSize(h.btns[id], a.btns[id], E.tolPx));
  const nameOk = !a.name || (h.name && h.name.w >= Math.min(a.name.w, E.minNamePx));
  const w = h.swap || {};
  if (iconOnly) {
    // owner 2026-12-23 B: no header swap where the connect button is icon-only; the Board button stays, the swap is the menu's
    const c = h.conn || {};
    row('linked + an alternate (icon-only header): NO swap button, the Board button stays, nothing squeezed, the name readable',
      !h.swap && !!h.conn && c.onScreen && c.hit && same(h.nav, a.nav, E.tolPx) && !moved.length && nameOk && h.pageW <= h.innerW,
      `swap ${h.swap ? rect(w.rect) : 'none'}; Board ${h.conn ? rect(c.rect) : 'none'} on screen ${c.onScreen}, hit ${c.hit}; header ${rect(h.nav)} vs ${rect(a.nav)}; squeezed: ${moved.join(', ') || 'none'}; `
      + `name ${rect(h.name)} (was ${rect(a.name)}); page ${h.pageW}/${h.innerW}`);
    const SW = '.esp-menu .esp-settings-swap';
    const swapState = () => jsJSON(`(async () => JSON.stringify(await (async () => { const b = document.querySelector(${JSON.stringify(SW)}); const s = ${SESSION};
      return { open: !!document.querySelector('.esp-menu'), label: b ? b.textContent : null, h: b ? Math.round(b.getBoundingClientRect().height) : 0, mode: s && s.tabState ? s.tabState.mode : null }; })()))()`);
    await openMenuByTap();
    const s0 = await swapState();
    await shot(`espcb_${sz.tag}_d3_menu_swap_open`); // the open menu with its Swap button, before the tap
    const t1 = await tapAt(SW); await sleep(500);
    const s1 = await swapState();
    await shot(`espcb_${sz.tag}_d3_menu_swapped`); // after the tap: "Swap back", the menu still open
    const t2 = await tapAt(SW); await sleep(500);
    const s2 = await swapState();
    await pressEsc(); await sleep(300);
    const big = !sz.mobile || s0.h >= E.minTouchPx - 0.5;
    row(`the Board menu's Swap button (esp32-lab e990493): a real tap = the ${W.alternate} mode, the menu stays open, "Swap back"; a second tap: back`,
      t1 === 'ok' && t2 === 'ok' && /^Swap to /.test(s0.label || '') && big && s1.mode === W.alternate && s1.open && s1.label === 'Swap back' && s2.mode === modeWas,
      `taps ${t1}/${t2}; "${s0.label}" ${s0.h} px -> ${s1.mode} open ${s1.open} "${s1.label}" -> ${s2.mode} (was ${modeWas})`);
  } else {
  const tall = !sz.mobile || (w.rect && w.rect.h >= E.minTouchPx - 0.5);
  row('linked + an alternate: the swap button beside the connect button, nothing squeezed, the name readable',
    !!h.swap && w.onScreen && w.hit && tall && w.connectShown && same(h.nav, a.nav, E.tolPx) && !moved.length && nameOk && h.pageW <= h.innerW,
    `swap ${rect(w.rect)} on screen ${w.onScreen}, hit ${w.hit}; connect shown ${w.connectShown}; header ${rect(h.nav)} vs ${rect(a.nav)}; squeezed: ${moved.join(', ') || 'none'}; `
    + `name ${rect(h.name)} (was ${rect(a.name)}); page ${h.pageW}/${h.innerW}`);
  const tapSwap = async () => {
    const at = await jsJSON(`JSON.stringify((() => { const b = document.getElementById('espHeaderSwap'); if (!b) return { miss: 'MISSING' }; const r = b.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2, hh = document.elementFromPoint(x, y); return hh && (hh === b || b.contains(hh)) ? { x, y } : { miss: 'COVERED' }; })())`);
    if (at.miss) return at.miss;
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
    await sleep(500);
    return (await jsJSON(HEADER)).mode;
  };
  const m1 = await tapSwap();
  const after = await jsJSON(HEADER);
  await headerShot(`espcb_${sz.tag}_d3_after_swap`, after.nav);
  const m2 = await tapSwap();
  row(`a tap on the swap button: the ${W.alternate} mode; a second tap: back`, m1 === W.alternate && m2 === modeWas && !!after.swap, `modes ${modeWas} -> ${m1} -> ${m2}; still shown ${!!after.swap}; link ${after.link}; Board ${!!after.conn}`);
  }
  await js(pickAlternate(''));
  await sleep(300);
  const z = await jsJSON(HEADER);
  row('alternate None: the swap button gone, the connect button back', !z.swap && !!z.conn, `swap ${!!z.swap}; connect ${!!z.conn}`);
}

async function runEspConnect() {
  const E = ESP_CONNECT;
  const onlyA = process.env.ESP_CONNECT_STATES === 'a';
  const { result: { identifier } } = await send('Page.addScriptToEvaluateOnNewDocument', { source: SEED_AND_FAKE_BOARD });
  try {
    for (const sz of E.sizes) {
      const row = (state, ok, detail) => checkRow('esp-connect', `ESP connect ${sz.name}: ${state}`, ok, detail);
      await sizeTo(sz);
      await send('Page.reload', {});
      const boot = await waitApp();
      if (sz.fusion) await js(`import('./core/header-faces.js').then((m) => { document.body.classList.add('fusion-mode'); // as main.js onFusionDetected:
        const dl = document.getElementById('btnDownloadAddin'); if (dl) dl.style.display = 'none';            // the add-in download gone,
        const hb = document.getElementById('btnDownload'); if (hb) m.applyHeaderFace(hb, 'fusion'); return 1; })`); // Download's Fusion face
      await sleep(2500);
      const a = await jsJSON(HEADER);
      await shot(`espcb_${sz.tag}_a_esp_off`);
      await headerShot(`espcb_${sz.tag}_a_esp_off_header`, a.nav);
      row('(a) ESP off: no connect button, the header as the app lays it', boot.booted && !a.conn && !a.link && a.pageW <= a.innerW,
        `booted ${boot.booted}${boot.booted ? "" : " (" + boot.why + ")"}${boot.reloaded ? " after one " + boot.reloaded : ""}; header ${rect(a.nav)}; buttons ${Object.keys(a.btns).length}; name ${rect(a.name)}; page ${a.pageW}/${a.innerW}`);
      if (onlyA) continue;
      if (!(await js(`fetch('./main/esp-panel.js').then((r) => r.text()).then((t) => t.includes('ESP_HEADER_CONNECT'))`))) { // not imported: read
        checkRow('esp-connect', `ESP connect ${sz.name}: the header connect button`, false, '', E.introducedBy); continue;
      }
      await js(`(async () => { const cb = document.getElementById('espPanelEnabled'); cb.checked = true; cb.dispatchEvent(new Event('change'));
        for (let i = 0; i < 50 && !${SESSION}; i++) await new Promise((r) => setTimeout(r, 100)); return 1; })()`);
      await sleep(400);
      /** A state where the header button is hidden (board away / the link retrying): the header exactly as (a) -- no gap,
       *  nothing moved --, Settings' control shown with the link's state. */
      const checkHidden = async (label, tag, want) => {
        const h = await jsJSON(HEADER);
        await headerShot(`espcb_${sz.tag}_${tag}`, h.nav);
        const moved = Object.keys(a.btns).filter((id) => !same(h.btns[id], a.btns[id], E.tolPx));
        const ok = !h.conn && h.away === true && same(h.nav, a.nav, E.tolPx) && !moved.length && same(h.name, a.name, E.tolPx)
          && h.settingsShown && h.settings === want && h.link === want;
        row(label, ok, `header button hidden ${h.away} (button ${!!h.conn}); header ${rect(h.nav)} vs ${rect(a.nav)}; moved: ${moved.join(', ') || 'none'}; `
          + `name ${rect(h.name)} vs ${rect(a.name)}; Settings shown ${h.settingsShown}, ${h.settings}; link ${h.link}; looks ${h.fake.looks}, sockets ${h.fake.sockets}`);
        return h;
      };
      await headShown(false, 1500);
      const away = await checkHidden('board away (ESP on): no header button, the header exactly as (a); Settings shows the status', 'b0_board_away', 'off');
      row('board away: the client only looked (no link, no hello)', away.fake.looks > 0 && away.fake.sockets === 0 && !away.fake.hellos.length,
        `looks ${away.fake.looks}; sockets ${away.fake.sockets}; hellos ${away.fake.hellos.length}`);
      await setAway(false); // the board is switched on
      row('the board comes on: the header button appears by itself', await headShown(true), 'shown within 8 s (the client looks every 3 s)');
      /** The header in this state: one row, every header button where (a) had it, the connect button on screen, the same
       *  link state in Settings; its header screenshot. */
      const check = async (label, tag, want) => {
        const h = await jsJSON(HEADER);
        await headerShot(`espcb_${sz.tag}_${tag}`, h.nav);
        const moved = Object.keys(a.btns).filter((id) => !sameSize(h.btns[id], a.btns[id], E.tolPx)); // squeezed / wrapped / gone
        const nameOk = !a.name || (h.name && h.name.w >= Math.min(a.name.w, E.minNamePx)); // the project name yields room, but stays readable
        const c = h.conn || {};
        const tall = !sz.mobile || (c.rect && c.rect.h >= E.minTouchPx - 0.5);
        const ok = !!h.conn && c.state === want.state && c.word === want.word && h.settings === want.state && h.link === want.state
          && same(h.nav, a.nav, E.tolPx) && !moved.length && nameOk && c.onScreen && c.hit && tall && h.pageW <= h.innerW
          && c.icon === (sz.width <= E.iconOnlyMaxPx || !!sz.fusion); // a portrait phone or the Fusion palette: the client's icon-only button (ESP_HEADER_CONNECT.iconOnly)
        row(`${label}`, ok, `button "${c.word}"${c.icon ? ' (icon only)' : ''} ${rect(c.rect)} (${c.state}; title "${c.title}"); Settings ${h.settings}; link ${h.link}; header ${rect(h.nav)} vs ${rect(a.nav)}; `
          + `squeezed: ${moved.join(', ') || 'none'}; name ${rect(h.name)} (was ${rect(a.name)}); on screen ${c.onScreen}, hit ${c.hit}; page ${h.pageW}/${h.innerW}`);
        return h;
      };
      await check('Connect (on, never linked): the button before Settings, no header button squeezed', 'b_connect', { state: 'off', word: 'Connect' });
      await checkMenuOff(sz, row);
      // Connecting: a board that never answers; a tap stops it
      await setMode('silent');
      await tapConnect();
      await linkState('connecting');
      await check('Connecting… (tapped, the board not answering yet)', 'c_connecting', { state: 'connecting', word: 'Connecting…' });
      await tapConnect();
      row('tap while connecting: stopped', await linkState('off'), 'link off after the second tap');
      // Board: linked; a tap disconnects
      await setMode('ok');
      await tapConnect();
      await linkState('linked');
      await check('Board (linked)', 'd_board', { state: 'linked', word: 'Board' });
      await checkMenu(sz, row);
      await checkSwap(sz, a, row);
      await tapConnect();
      const off = await linkState('off');
      const auto = await js(`localStorage.getItem('espPanel.bspline-generator.auto')`);
      row('tap while linked: disconnected, no auto-reconnect until the next connect', off && auto === '0', `off ${off}; stored auto ${auto}`);
      // Busy: another app holds the board (a connect nobody tapped, as a reconnect, never takes): the button says Connect;
      // a tap TAKES it (esp32-lab fd8ccf1), the app's toast says whose it was
      await setMode('busy');
      await js(`(async () => { ${SESSION}.connectWifi(); return 1; })()`);
      await linkState('busy');
      const busy = await check('Busy (another app holds the board): Connect, the title says who', 'e_busy_connect', { state: 'busy', word: 'Connect' });
      row('busy: the untapped connect did not take it', busy.fake.hellos.length > 0 && !busy.fake.hellos.at(-1).take && /Sketch Studio/.test(busy.conn?.title || ''),
        `hellos ${JSON.stringify(busy.fake.hellos)}; title "${busy.conn?.title}"`);
      await tapConnect();
      const took = await linkState('linked');
      await sleep(300);
      const after = await jsJSON(HEADER);
      await headerShot(`espcb_${sz.tag}_e2_took_board`, after.nav);
      row('tap Connect on a busy board: taken (a hello with take), linked, our toast "Took the board from Sketch Studio"',
        took && after.fake.hellos.at(-1)?.take === true && after.toasts.includes('Took the board from Sketch Studio'),
        `linked ${took}; last hello ${JSON.stringify(after.fake.hellos.at(-1))}; toasts ${JSON.stringify(after.toasts)}`);
      // Taken: another app takes the board from us: Connect again, its note in our toast
      await js(`(() => { window.__espFakeBoard.last.onmessage({ data: JSON.stringify({ t: 'error', code: 'taken', msg: 'taken over by Sketch Studio', by: { app: { id: 'sketch-studio', name: 'Sketch Studio' } } }) }); return 1; })()`);
      await linkState('taken');
      await sleep(300);
      const taken = await check('Taken by another app: Connect again', 'g_taken', { state: 'taken', word: 'Connect' });
      row('taken: our toast "Sketch Studio took the board"', taken.toasts.includes('Sketch Studio took the board'), `toasts ${JSON.stringify(taken.toasts)}`);
      await setMode('ok');
      await tapConnect(); // take it back, for the next step
      await linkState('linked');
      // Retrying: the board drops and refuses; the client retries by itself
      await setMode('refuse');
      await js(`(() => { const B = window.__espFakeBoard; B.last.onclose && B.last.onclose(); return 1; })()`); // the board's link drops
      await linkState('lost');
      await checkHidden('Retrying (the board dropped; the client retries): the header button hidden, Settings says lost', 'f_retrying_hidden', 'lost');
      await js(`(() => { document.querySelector('#espPanelConnect .esp-connect-button').click(); return 1; })()`); // Settings' Stop
      await linkState('off');
      await js(`(async () => { document.getElementById('espPanelEnabled').click(); return 1; })()`); // ESP off again
      await sleep(300);
      const z = await jsJSON(HEADER);
      row('ESP off again: the connect button gone, the header as (a)', !z.conn && same(z.nav, a.nav, E.tolPx) && Object.keys(a.btns).every((id) => same(z.btns[id], a.btns[id], E.tolPx)),
        `connect ${!!z.conn}; header ${rect(z.nav)}`);
    }
  } finally {
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await js(`(() => { try { localStorage.clear(); } catch (e) {} return 1; })()`);
    await send('Page.reload', {}); await waitApp();
  }
}
