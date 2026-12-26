// Fred 2026-12-26 (Surface split into Shape + Texture): the sidebar tree, headless, fresh board (storage cleared, Math.random seeded).
// Usage: node tools/repro/sidebar_shape_texture_shots.mjs <outdir> <label> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Per viewport (phone 390x844, desktop 1280x800):
// <label>_<vp>_open (the first look) and <label>_<vp>_folded (every branch folded: the branch list), plus the branch order printed.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), LABEL = process.argv[3], HP = process.argv[4] || '8992', CDP = Number(process.argv[5] || 9592);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `sidebar-shape-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;
const save = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await sleep(2500); };
for (const [vp, w, h, mobile] of [['phone', 390, 844, true], ['desktop', 1280, 800, false]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
  console.log(vp, 'branches:', await ev(`JSON.stringify([...document.querySelectorAll('.sidebar-branch')].map(b=>({id:b.dataset.branch,label:b.querySelector('.sidebar-branch-label').textContent,sections:[...b.querySelectorAll(':scope > .sidebar-branch-body > .panel')].map(p=>[...p.classList].find(c=>c.startsWith('panel-')&&c!=='panel-body'))})))`));
  await ev(`document.querySelector('.cad-sidebar').scrollTop=0`); await sleep(400); await save(`${LABEL}_${vp}_open`);
  await ev(`document.querySelectorAll('.sidebar-branch.open .sidebar-branch-caret').forEach(c=>c.click())`); await sleep(500);
  await ev(`document.querySelector('.cad-sidebar').scrollTop=0`); await sleep(300); await save(`${LABEL}_${vp}_folded`);
}
chrome.kill(); process.exit(0);
