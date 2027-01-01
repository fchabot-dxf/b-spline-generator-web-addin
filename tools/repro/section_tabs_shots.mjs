// Easy mode, slices 1 + 2 (2026-12-26): shots of the built app + a per-panel report of the rows Easy shows / hides.
// Usage: node tools/repro/easy_mode_shots.mjs <outdir> [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py), headless Chrome, fresh storage, Math.random seeded.
// Phone 390x844 (touch) and desktop 1280x800: Easy with Board > Wood frame open, Easy with Texture > Terrain Texture open, then
// Full. The report: each section's visible controls in Easy, its "N more settings" line, the header's fit, the touch targets.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8987', CDP = Number(process.argv[4] || 9587);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `section-tabs-shots-${CDP}`);
mkdirSync(OUT, { recursive: true }); rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const stop = () => { try { chrome.kill(); } catch {} try { server.kill(); } catch {} };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0) return; } };
async function load(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
}

const V = `await import('/b-spline-gen/html/main/easy-view.js')`;
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}).click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const MODE = process.argv[6] || 'easy';
const ST_TABS = `await import('/b-spline-gen/html/main/sidebar-tabs.js')`;
const open = (t, k) => ev(`(async()=>{ const v=(${V}); const T=(${ST_TABS}); ${MODE === 'full' ? `T.setSidebarTab(${JSON.stringify(t)}); ${k ? `T.revealSidebarSection(${JSON.stringify(k)});` : ''}` : `v.openEasyTab(${JSON.stringify(t)}); ${k ? `v.openEasySection(${JSON.stringify(k)});` : ''}`} await new Promise(r=>setTimeout(r,600)); return 1; })()`);
const PREFIX = process.argv[5] || 'after';
for (const [w, h, mobile, tag] of [[390, 844, true, 'phone'], [1280, 800, false, 'desktop']]) {
  await load(w, h, mobile);
  await tier(MODE);
  for (const [t, k, name] of [['board', 'panel-stock', 'board'], ['shape', 'panel-sculpt-top', 'shape'], ['output', 'panel-export', 'output'], ['layers', null, 'features']]) {
    await open(t, k);
    await shot(`${PREFIX}-${MODE}-${name}-${tag}`);
  }
}
console.log('errors', JSON.stringify(errors));
stop(); process.exit(0);
