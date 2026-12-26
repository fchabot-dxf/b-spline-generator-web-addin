// Frame offset below 0 (Fred 2026-12-26): the Frame bands laid at Offset from frame 0, -0.125, -0.25 -- 2D editor + 3D.
// Usage: node tools/repro/brick_frame_offset_negative_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8995', CDP = Number(process.argv[4] || 9595);
const W = 1366, H = 800;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `brick-frameoff-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setOffset = async (d) => { // the real control: type the value, fire change
  console.log('offset', d, await ev(`(async()=>{ const el=document.getElementById('brickFrameOffsetDistance'); if(!el) return 'MISSING'; el.value=${JSON.stringify(String(d))}; el.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,500)); return [el.min, el.max, el.value].join(','); })()`));
  await clickEl('brickGenerate', 3500);
};

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await ev(`import('/b-spline-gen/html/main/brick-panel.js').then((m) => m.selectBrickRegion('frame'))`); await sleep(1000);
await clickEl('brickFramePreset_single_soldier', 2500); await clickEl('brickGenerate', 3000);
console.log('template', await ev(`(async()=>{ const m=await import('/b-spline-gen/html/core/frame-record.js'); return JSON.stringify(m.getFrameRecord?.()?.templateId ?? null); })()`));
const facts = {};
for (const [tag, d] of [['0', 0], ['-0.125', -0.125], ['-0.25', -0.25]]) {
  await setOffset(d);
  facts[tag] = await ev(`(async()=>{ const n=document.querySelectorAll('[data-brick="frame"]').length; const s=(await import('/b-spline-gen/html/core/state.js')).P.brickSettings.frameOffset; return JSON.stringify({ frameBricksOnCanvas:n, frameOffset:s }); })()`);
  console.log(tag, facts[tag]);
  await shot(`offset${tag}_2d-editor`);
}
// 3D: Apply, then the 3D view at each distance is the applied board; re-apply per distance
for (const [tag, d] of [['0', 0], ['-0.125', -0.125], ['-0.25', -0.25]]) {
  await clickEl('viewMode_2d', 1500);
  await setOffset(d);
  await clickEl('editorApply', 3000); await settle();
  await clickEl('viewMode_3d', 3500);
  await shot(`offset${tag}_3d`);
}
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
