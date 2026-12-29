// Fred 2026-12-28 (Thicken > Back: Rim): the Thicken line's settings on a phone (390 x 844), Back = Shell / Flat / Rim --
// the Rim width row shown only on Rim, Base below 0 on Flat and Rim, the line's label. Real taps (CDP touch) on the line.
// Usage: node tools/repro/thicken_rim_ui_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Chrome headless + hidden; only its pid is
// killed at the end.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8987', CDP = Number(process.argv[4] || 9597);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `rim-ui-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=390,844', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.exception?.description?.split('\n')[0]); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500);
for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
await settle();
async function tap(idv) {
  const r = await ev(`(()=>{const el=document.getElementById(${JSON.stringify(idv)}); if(!el) return null; el.scrollIntoView({block:'center'}); const b=el.getBoundingClientRect(); const x=b.left+b.width/2, y=b.top+b.height/2; const hit=document.elementFromPoint(x,y); return JSON.stringify({x,y,hit:!!hit&&(hit===el||el.contains(hit))});})()`);
  if (!r) return 'missing'; const p = JSON.parse(r); if (!p.hit) return 'covered';
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return 'ok';
}
console.log('Full mode', await tap('uiTierFull')); await sleep(800);
await ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => new Promise((r) => setTimeout(() => r(1), 600)))`);
console.log('open the Thicken line', await tap('layerCardName_thicken')); await sleep(800);
for (const mode of ['shell', 'flat', 'rim']) {
  await ev(`(()=>{const s=document.getElementById('backMode'); s.value=${JSON.stringify(mode)}; s.dispatchEvent(new Event('change',{bubbles:true})); return 1;})()`);
  await settle();
  const st = await ev(`JSON.stringify({ label:(document.getElementById('layerStackThickenState')||{}).textContent, rimRow:!document.querySelector('[data-back-flat-row="rimWidth"]').hidden, dropRow:!document.querySelector('[data-back-flat-row="flatBaseDrop"]').hidden, rimInputH: document.getElementById('rimWidthIn').getBoundingClientRect().height })`);
  console.log(mode, st);
  await ev(`document.getElementById('backMode').scrollIntoView({block:'center'})`); await sleep(300);
  await shot(`phone-390_thicken-back-${mode}`);
}
ws.close();
console.log('done');
process.exit(0);
