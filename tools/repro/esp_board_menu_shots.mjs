// The header's BOARD MENU (esp32-lab 4ec9221) before / after the editor redesign step 2 (owner 2026-12-23: the one Tools content
// type split into Tools (its top bar's buttons) and Tool settings (its settings row)). The REAL app in headless Chrome, a FAKE
// board (as tools/repro/esp_mode_swap_shots.mjs: the page's WebSocket answers like the device). Per size (390 x 844 phone,
// coarse pointer; 1280 x 800 desktop): ESP on, the Remote mode's tile tapped, the board linked, Settings closed, a real
// pointer tap on the header's board button: the menu open (its content types, the mode), and measure.json (its rows' words).
//   node tools/repro/esp_board_menu_shots.mjs <outdir> <httpPort> <cdpPort> [root: the checkout to serve]
// Serves bspline-frame-builder/ with tools/brick-matrix/serve.py; Chrome headless + hidden. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(REPO, '.evidence/editor-topbar/board-menu'));
const HP = Number(process.argv[3] || 8873), CDP = Number(process.argv[4] || 9473);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.resolve(process.argv[5] || REPO);
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `esp-board-menu-chrome-${CDP}`);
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
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.result.data, 'base64'));
  console.log('shot', name);
}
async function tap(sel) {
  const at = await ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return { miss: 'MISSING' }; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2, h = document.elementFromPoint(x, y); return h && (h === b || b.contains(h)) ? { x, y } : { miss: 'COVERED' }; })()`);
  if (at.miss) return at.miss;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  await sleep(700);
  return 'ok';
}
const MENU = `JSON.stringify((() => { const m = document.querySelector('.esp-menu'); if (!m) return null; const r = m.getBoundingClientRect();
  return { rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    labels: [...m.querySelectorAll('label, .esp-settings-tile, .esp-settings-row > span, input[aria-label]')].map((e) => (e.getAttribute('aria-label') || e.textContent || '').replace(/\\s+/g, ' ').trim()).filter(Boolean),
    stored: { role: localStorage.getItem('bspline.espPanel.role'), board: localStorage.getItem('bspline.espPanel.board') } }; })())`;
const measure = {};
for (const sz of SIZES) {
  await sizeTo(sz);
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await sleep(2500);
  await ev(`(async () => { document.getElementById('settings-btn').click(); await new Promise((r) => setTimeout(r, 400));
    document.getElementById('settingsTab_devices')?.click(); await new Promise((r) => setTimeout(r, 200));
    const cb = document.getElementById('espPanelEnabled'); cb.checked = true; cb.dispatchEvent(new Event('change'));
    for (let i = 0; i < 50 && !${SESSION}; i++) await new Promise((r) => setTimeout(r, 100)); return 1; })()`);
  await sleep(800);
  // the Remote mode (its tile: the second of the tab's tiles, ESP_MODES order), a real tap
  const remote = await ev(`(() => { const t = [...document.querySelectorAll('#espBoardSettings .esp-settings-tile')][1]; if (!t) return 'MISSING'; t.id = t.id || '__remoteTile'; return t.id; })()`);
  const taps = [remote === 'MISSING' ? 'MISSING' : await tap('#' + remote)];
  await ev(`(async () => { const s = ${SESSION}; s.connectWifi(); for (let i = 0; i < 100 && s.status.state !== 'linked'; i++) await new Promise((r) => setTimeout(r, 50));
    (document.getElementById('close-settings-footer-btn') || document.getElementById('close-settings-btn')).click(); return s.status.state; })()`);
  await sleep(1200);
  const btn = await ev(`(() => { const s = document.getElementById('espHeaderConnect'); const b = s && (s.matches('button') ? s : s.querySelector('button')); if (!b) return null; b.id = b.id || '__espBoardBtn'; return b.id; })()`);
  taps.push(btn ? await tap('#' + btn) : 'MISSING');
  await sleep(600);
  await shot(`${sz.tag}_board_menu`);
  // its per-type boxes ("Choose page by page"): opened, scrolled to them
  const fold = await ev(`(() => { const m = document.querySelector('.esp-menu'); const f = m && [...m.querySelectorAll('summary, button, [role="button"]')].find((e) => /page by page/i.test(e.textContent)); if (!f) return null; f.id = f.id || '__espTypesFold'; return f.id; })()`);
  taps.push(fold ? await tap('#' + fold) : 'MISSING');
  await ev(`(() => { const m = document.querySelector('.esp-menu'); const b = m && m.querySelector('input[aria-label="Tools: on the board"], input[aria-label$=": on the board"]'); b?.scrollIntoView({ block: 'center' }); return 1; })()`);
  await sleep(400);
  await shot(`${sz.tag}_board_menu_types`);
  measure[sz.tag] = { taps, menu: JSON.parse(await ev(MENU) || 'null') };
  console.log(sz.tag, JSON.stringify(measure[sz.tag]).slice(0, 600));
}
measure.pageErrors = pageErrors;
writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify(measure, null, 1));
console.log('page errors', pageErrors.length, pageErrors.slice(0, 5));
process.exit(0);
