// The mesh library sheet's close button must be on screen when 100vh is taller than the visible viewport (iPad Chrome:
// 100vh 768 / 100dvh 682). Usage: node tools/repro/stl_library_close_shots.mjs <outdir> <http port> <cdp port> <W> <H> <tag> [largeVh]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. largeVh (px): emulates the large-viewport
// 100vh by pinning the overlay's old inline window height to it ("before" sizing); omitted = the app's own CSS.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596);
const W = Number(process.argv[5] || 1180), H = Number(process.argv[6] || 682), TAG = process.argv[7] || `${W}x${H}`;
const LARGE = process.argv[8] ? Number(process.argv[8]) : null;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `stl-close-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch (_) {} if (!wsUrl) await sleep(500); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EX', JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result?.result?.value; };
try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  const phone = W < 600;
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: URL }); await sleep(4000);
  const r = await ev(`(async()=>{
    const { openStlLibrarySheet } = await import('/b-spline-gen/html/main/stl-library-sheet.js');
    const { STL_LIBRARIES } = await import('/b-spline-gen/html/core/stl/libraries.js');
    const fetchImpl = async () => new Response(JSON.stringify({ items: [], rows: [], response: { rows: [], rowCount: 0 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    const sheet = openStlLibrarySheet({ libraries: STL_LIBRARIES, fetchImpl, onPick() {} });
    const win = document.querySelector('.stl-lib-window');
    const large = ${LARGE};
    if (large) win.style.height = large + 'px';   // the old inline 100vh on an iPad (large viewport)
    await new Promise(r => setTimeout(r, 600));
    const b = document.querySelector('.stl-lib-close').getBoundingClientRect(), w = win.getBoundingClientRect();
    return JSON.stringify({ inner: [innerWidth, innerHeight], vh100: (()=>{const d=document.createElement('div');d.style.cssText='position:fixed;height:100vh';document.body.appendChild(d);const h=d.getBoundingClientRect().height;d.remove();return h;})(),
      win: [w.top, w.bottom, w.height], close: [b.left, b.top, b.width, b.height], closeOnScreen: b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth });
  })()`);
  console.log(TAG, r);
  const s = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/${TAG}.png`, Buffer.from(s.result.data, 'base64'));
} finally { ws.close(); try { process.kill(chrome.pid); } catch (_) {} }
