// Load-saved-board probe (editor-stale-size fix: loading must not write) (2026-12-26): fresh board, resize 7x9 -> 4x6 from the sidebar controls, editor never opened, then '+ Brick'.
// Prints the editor's model size and the laid bricks' extents. Usage: node tools/repro/editor_stale_size_probe.mjs <outdir> [http port] [cdp port]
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
const OUT = path.resolve(process.argv[2] || 'shots/easy-mode'), HP = process.argv[3] || '8987', CDP = Number(process.argv[4] || 9587);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `stale-size-probe-${CDP}`);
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

const DIRTY = `(async()=>(await import('/b-spline-gen/html/core/dirty.js')).isDirty())()`;
const HASH = `(()=>{ const a=window.__preview._mesh.geometry.attributes.position.array; let h=2166136261; for(let i=0;i<a.length;i++){ h^=Math.round(a[i]*1000)|0; h=Math.imul(h,16777619)>>>0; } return a.length+':'+h; })()`;
const STATE = `(async()=>{ const P=(${ST}).P; const e=window.svgEditor; return JSON.stringify({w:P.widthIn,h:P.heightIn,svgLen:(P.editorSvg||'').length,edW:e&&e._mW,edH:e&&e._mH}); })()`;
await load(1280, 800, false);
// Project A: 4x6, empty editorSvg, no bricks; Project B: 5x8 with a brick board (laid through the app, editor open at the resize)
let crafted = null;
const craft = async (w, h, keepSvg) => { const s = JSON.parse(await ev(`localStorage.getItem('splineGenLastSession')`)); s.P.widthIn = w; s.P.heightIn = h; if (!keepSvg) s.P.editorSvg = ''; s.dirty = false; crafted = JSON.stringify(s); return (s.P.editorSvg || '').length; };
const savedSvg = async () => JSON.parse(crafted).P.editorSvg || '';
const reloadOnce = async () => { await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  const inj = await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('splineGenLastSession', ${JSON.stringify(crafted)})` });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: inj.result.identifier }); await settle(); await sleep(1500); };
// the injected session must be the one that loaded (a stale unload-save can win a race): retry until the board size is the crafted one
const reload = async () => { const want = JSON.parse(crafted).P.widthIn; for (let t = 0; t < 4; t++) { await reloadOnce(); if (JSON.parse(await ev(STATE)).w === want) return; console.log('retry load', t); } };
const out = {};
// A
await ev(`(async()=>{ const m=await import('/b-spline-gen/html/core/state.js'); m.saveLastSession(); return 1; })()`);
await craft(4, 6, false);
const aSaved = await savedSvg();
await reload();
out.A = { saved: aSaved.length, state: JSON.parse(await ev(STATE)), same: (await ev(`(async()=>(${ST}).P.editorSvg||'')()`)) === aSaved, dirty: await ev(DIRTY), hash: await ev(HASH), lsSame: JSON.parse(await ev(`localStorage.getItem('splineGenLastSession')`)).P.editorSvg === JSON.parse(crafted).P.editorSvg };
// B: lay a brick board at 5x8 (or reuse the fixture file argv[5]: the lay is not byte-stable run to run)
import { existsSync, readFileSync } from 'node:fs';
const FIX = process.argv[5];
if (FIX && existsSync(FIX)) { crafted = readFileSync(FIX, 'utf8'); } else {
await ev(`(async()=>{ const m=await import('/b-spline-gen/html/main/layer-stack.js'); await m.FEATURE_TYPES.brick.add(); return 1; })()`);
await sleep(2500); await settle();
await ev(`(async()=>{ const m=await import('/b-spline-gen/html/core/state.js'); m.saveLastSession(); return 1; })()`);
await craft(5, 8, true);
if (FIX) writeFileSync(FIX, crafted);
}
const bSaved = await savedSvg();
await reload();
out.B = { saved: bSaved.length, state: JSON.parse(await ev(STATE)), same: (await ev(`(async()=>(${ST}).P.editorSvg||'')()`)) === bSaved, dirty: await ev(DIRTY), hash: await ev(HASH), lsSame: JSON.parse(await ev(`localStorage.getItem('splineGenLastSession')`)).P.editorSvg === JSON.parse(crafted).P.editorSvg };
console.log(JSON.stringify(out, null, 1)); console.log('errors', JSON.stringify(errors));
stop(); process.exit(0);
