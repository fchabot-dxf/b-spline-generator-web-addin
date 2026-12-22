// ESP two-mode swap evidence (owner 2026-12-21): the REAL app in headless Chrome, a FAKE board (the page's WebSocket answers
// like the device, the client's "is the board on?" look answered in the page; nothing goes to esp32-lab.local), as
// tools/brick-matrix/groups/esp-connect.mjs. Per size (390 x 844 phone, coarse pointer; 1280 x 800 desktop):
//   1  Settings > ESP panel: the main mode (Fusion compact: the menus on the board) and the alternate (Canvas) picked by hand
//   2  linked: the header with the swap button beside the connect button (+ a header-only crop), BEFORE the swap
//   3  a real pointer tap on the swap button: AFTER the swap (the Canvas mode: the sidebar and the header's actions back)
//   4  a second tap: back to Fusion compact
// and measure.json: the header's buttons, the project name's width, the swap button's rect / hit test, the stored keys.
//   node tools/repro/esp_mode_swap_shots.mjs [outdir] [httpPort] [cdpPort]
// Serves bspline-frame-builder/ with tools/brick-matrix/serve.py; Chrome headless + hidden. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(REPO, '.evidence/esp-mode-swap'));
const HP = Number(process.argv[3] || 8873), CDP = Number(process.argv[4] || 9473);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(REPO, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `esp-mode-swap-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1400,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });

let wsUrl;
for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
// a seeded Math.random (a fresh start draws a random board) and the fake board, before any page script
await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); } catch (e) {}
  (() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();
  (() => { const realFetch = window.fetch;
    window.fetch = (input, init) => { const u = typeof input === 'string' ? input : input && input.url; return /esp32-lab[.]local/.test(String(u)) ? Promise.resolve(new Response('', { status: 200 })) : realFetch(input, init); };
    const HELLO = { t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, max: 65536 };
    window.__espBoard = { layouts: [] };
    class FakeWS { constructor(url) { this.url = url; setTimeout(() => this.onopen && this.onopen(), 0); }
      send(d) { if (typeof d !== 'string') return; for (const line of d.split('\\n')) { if (!line) continue; const m = JSON.parse(line);
        if (m.t === 'layout') window.__espBoard.layouts.push(m);
        if (m.t === 'hello') setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify(HELLO) }), 0);
        if (m.t === 'ping') setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ t: 'pong', n: m.n }) }), 0); } }
      close() { setTimeout(() => this.onclose && this.onclose(), 0); } }
    window.WebSocket = FakeWS; })();` });

const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const SESSION = `(await import('/b-spline-gen/html/main/esp-panel.js')).espPanelSession()`;
const SIZES = [
  { tag: 'phone390', width: 390, height: 844, mobile: true },
  { tag: 'desktop', width: 1280, height: 800, mobile: false },
];
async function sizeTo(sz) {
  await send('Emulation.setDeviceMetricsOverride', { width: sz.width, height: sz.height, deviceScaleFactor: 1, mobile: sz.mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: sz.mobile, maxTouchPoints: sz.mobile ? 5 : 1 });
  await send('Emulation.setEmulatedMedia', { features: sz.mobile ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] : [] });
}
async function shot(name, clip) {
  const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.result.data, 'base64'));
  console.log('shot', name);
}
/** A real pointer tap at an element's centre (after a hit test). */
async function tap(sel) {
  const at = await ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return { miss: 'MISSING' }; const r = b.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2, h = document.elementFromPoint(x, y); return h && (h === b || b.contains(h)) ? { x, y } : { miss: 'COVERED' }; })()`);
  if (at.miss) return at.miss;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  await sleep(600);
  return 'ok';
}
/** The header now: every shown header button, the project name, the swap button (rect, hit), the stored keys, the mode. */
const HEADER = `(async () => {
  const R = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none'; };
  const nav = document.querySelector('.cad-navbar');
  const btns = [...nav.querySelectorAll('.cad-navbar-actions button')].filter(shown).map((b) => ({ id: b.id || b.className, ...R(b) }));
  const sw = document.getElementById('espHeaderSwap'); let swap = null;
  if (sw && shown(sw)) { const r = sw.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); swap = { ...R(sw), hit: !!h && (h === sw || sw.contains(h)), label: sw.getAttribute('aria-label') }; }
  const name = document.getElementById('fmCurrentFileLabel');
  const s = ${SESSION};
  return { nav: R(nav), btns, swap, name: name && shown(name) ? { ...R(name), text: name.textContent } : null, pageW: document.documentElement.scrollWidth, innerW: innerWidth,
    link: s && s.status.state, mode: document.getElementById('espModeNow')?.dataset.espModeNow, alt: document.getElementById('espAltMode')?.value,
    stored: { alt: localStorage.getItem('bspline.espPanel.alt'), role: localStorage.getItem('bspline.espPanel.role'), board: localStorage.getItem('bspline.espPanel.board') },
    boardPages: (window.__espBoard.layouts.at(-1)?.pages || []).map((p) => p.id),
    boardKeys: (window.__espBoard.layouts.at(-1)?.pages || []).flatMap((p) => (p.items || []).filter((it) => it.type === 'key').map((it) => it.id)) };
})()`;

const measure = {};
for (const sz of SIZES) {
  await sizeTo(sz);
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await sleep(2500);
  // ESP on (the Settings switch), as a hand does; Settings open on its ESP box
  await ev(`(async () => { document.getElementById('settings-btn').click(); await new Promise((r) => setTimeout(r, 400));
    document.getElementById('settingsTab_devices').click(); await new Promise((r) => setTimeout(r, 200)); // the ESP box's tab
    const cb = document.getElementById('espPanelEnabled'); cb.checked = true; cb.dispatchEvent(new Event('change'));
    for (let i = 0; i < 50 && !${SESSION}; i++) await new Promise((r) => setTimeout(r, 100)); return 1; })()`);
  await sleep(600);
  // main = Fusion compact (its tile in the mode grid), alternate = Canvas (the compact picker): real pointer taps
  await ev(`(() => { document.getElementById('espModeRow').scrollIntoView({ block: 'start' }); return 1; })()`);
  await sleep(300);
  const taps = [];
  taps.push(await tap('#espModeChip'));
  taps.push(await tap('[data-esp-mode="fusionCompact"]'));
  taps.push(await tap('#espAltRow .icon-select-button'));
  await shot(`${sz.tag}_0_alternate_picker_open`);
  taps.push(await tap('#espAltRow .icon-select-option[data-value="canvas"]'));
  await ev(`(() => { document.getElementById('espModeRow').scrollIntoView({ block: 'start' }); return 1; })()`);
  await sleep(300);
  await shot(`${sz.tag}_1_settings_main_and_alternate`);
  // link the fake board, close Settings
  await ev(`(async () => { const s = ${SESSION}; s.connectWifi(); for (let i = 0; i < 100 && s.status.state !== 'linked'; i++) await new Promise((r) => setTimeout(r, 50));
    (document.getElementById('close-settings-footer-btn') || document.getElementById('close-settings-btn')).click(); return s.status.state; })()`);
  await sleep(1200);
  const before = await ev(HEADER);
  await shot(`${sz.tag}_2_before_swap_fusion_compact`);
  await shot(`${sz.tag}_2h_header_swap_button`, { x: 0, y: 0, width: before.nav.x + before.nav.w, height: before.nav.y + before.nav.h + 6 });
  const tap1 = await tap('#espHeaderSwap');
  await sleep(800);
  const after = await ev(HEADER);
  await shot(`${sz.tag}_3_after_swap_canvas`);
  await shot(`${sz.tag}_3h_header_after_swap`, { x: 0, y: 0, width: after.nav.x + after.nav.w, height: after.nav.y + after.nav.h + 6 });
  const tap2 = await tap('#espHeaderSwap');
  await sleep(800);
  const back = await ev(HEADER);
  await shot(`${sz.tag}_4_swapped_back_fusion_compact`);
  measure[sz.tag] = { taps, tap1, tap2, before, after, back };
  console.log(sz.tag, JSON.stringify({ taps, tap1, tap2, swapBefore: before.swap, nameBefore: before.name, modes: [before.mode, after.mode, back.mode], alts: [before.alt, after.alt, back.alt] }));
}
measure.pageErrors = pageErrors;
writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify(measure, null, 1));
console.log('page errors', pageErrors.length, pageErrors.slice(0, 5));
process.exit(0);
