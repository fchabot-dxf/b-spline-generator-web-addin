// DOWNLOAD MENU shots (2026-12-26): the Download menu open at 1400 and 390 px, entry sizes. node tools/repro/download_menu_shots.mjs <outdir> <httpPort> [cdpPort]
// (was) STL DOWNLOAD evidence: the wizard's Download STL tapped for real on the default board, the .stl read
// back from disk, opened in three.js's own STLLoader in a viewer page and shot beside the app's 3D view; the export panel
// with the STL units at 1400 and 390 px; sizes + build times at Mega Ultra (0.05) and Ultimate (0.03).
//   node tools/repro/stl_export_shots.mjs <outdir> <httpPort> [cdpPort]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <httpPort>. Chrome is headless + hidden; its pid is
// printed and it is killed at the end (only that pid). Timings: run through tools/heavy-run.ps1.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, readdirSync, readFileSync, statSync, rmSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8811', CDP = Number(process.argv[4] || 9417);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const DL = path.join(OUT, 'downloads');
mkdirSync(DL, { recursive: true });
const profile = path.join(OUT, `chrome-${CDP}`);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1400,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stop = () => { try { execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', stop);

let wsUrl;
for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(path.join(OUT, `${n}.png`), Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()' });

const ST = `await import('/b-spline-gen/html/core/state.js')`;
const settle = async () => {
  for (let i = 0; i < 90; i++) {
    const a = await ev(`(async()=>(${ST}).lastResultGeneration)()`); await sleep(1200);
    const b = await ev(`(async()=>(${ST}).lastResultGeneration)()`);
    if (a === b && i > 0) return;
  }
};
async function load(w, h, mobile, fresh) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 90 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  if (fresh) {
    await ev('localStorage.clear(); sessionStorage.clear()'); await send('Page.reload'); await sleep(1500);
    for (let i = 0; i < 90 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  }
  await settle();
}

const menuInfo = `JSON.stringify([...document.getElementById('downloadFormatMenu').querySelectorAll('button')].map((b)=>{const r=b.getBoundingClientRect();return {id:b.id,t:b.textContent.trim(),w:Math.round(r.width),h:Math.round(r.height),inView:r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}}))`;
for (const [w, h, mobile, name] of [[1400, 900, false, 'download-menu-desktop'], [390, 844, true, 'download-menu-390']]) {
  await load(w, h, mobile, true);
  await ev(`document.getElementById('btnDownload').click()`); await sleep(500);
  console.log(name, await ev(menuInfo));
  await shot(name);
}
stop(); process.exit(0);
