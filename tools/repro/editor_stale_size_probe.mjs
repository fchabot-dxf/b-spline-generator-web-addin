// Stale editor size probe (2026-12-26): fresh board, resize 7x9 -> 4x6 from the sidebar controls, editor never opened, then '+ Brick'.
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

await load(1280, 800, false);
const setNum = (idv, v) => ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(idv)}); e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,200)); return e.value; })()`);
const ED = `JSON.stringify((()=>{ const e=window.svgEditor; return { edW:e&&e._mW, edH:e&&e._mH, hasSvg: !!(e&&e._draw) }; })())`;
console.log('start', await ev(ED));
console.log('width', await setNum('widthIn', 4), 'height', await setNum('heightIn', 6));
await sleep(2500); await settle();
const st = JSON.parse(await ev(`(async()=>{ const P=(${ST}).P; return JSON.stringify({w:P.widthIn,h:P.heightIn,editorSvg:!!P.editorSvg}); })()`));
console.log('board', JSON.stringify(st), 'editor', await ev(ED));
await ev(`(async()=>{ const m=await import('/b-spline-gen/html/main/layer-stack.js'); await m.FEATURE_TYPES.brick.add(); return 1; })()`);
await sleep(2500); await settle();
console.log('after + Brick, editor', await ev(ED));
console.log('bricks extent', await ev(`JSON.stringify((()=>{ const e=window.svgEditor; const ns=[...e._sketchLayer.node.querySelectorAll('[data-brick-gen="1"] path, [data-brick-gen="1"] polygon, [data-brick-gen="1"] rect, path[data-brick-gen="1"], polygon[data-brick-gen="1"], rect[data-brick-gen="1"]')]; let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(const n of ns){ const b=n.getBBox(); x0=Math.min(x0,b.x);y0=Math.min(y0,b.y);x1=Math.max(x1,b.x+b.width);y1=Math.max(y1,b.y+b.height);} return {n:ns.length, x0,y0,x1,y1}; })())`));
console.log('errors', JSON.stringify(errors));
stop(); process.exit(0);
