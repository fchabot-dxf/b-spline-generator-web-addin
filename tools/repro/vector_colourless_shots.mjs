// Vector layer, "Its own colours" off vs on: the editor canvas with a line + filled shapes at stroke 0.4 (headless Chrome, hidden).
//   node tools/repro/vector_colourless_shots.mjs <outDir> <tag> [httpPort=9791] [cdpPort=9792]   (serves ./bspline-frame-builder of the cwd's repo)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.APP_ROOT ? path.resolve(process.env.APP_ROOT) : path.resolve(HERE, '../../bspline-frame-builder');
const OUT = path.resolve(process.argv[2]), TAG = process.argv[3] || 'x', HTTP = Number(process.argv[4] || 9791), CDP = Number(process.argv[5] || 9792);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(OUT, 'children.log'), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'vc-shots-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1400,900', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result?.result?.value; };
for (let k = 0; k < 60 && !ws; k++) { try { const p = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); } } catch (_) { /* booting */ } await sleep(500); }
ws.addEventListener('message', (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); });
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; window.__uiTierDefault="easy"; })();' });
const APP = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = path.join(OUT, `${TAG}-${name}.png`); writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
async function run(w, h, mobile, label) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HTTP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: APP }); await sleep(9000);
  console.log(label, await ev(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms));
    for (let i=0;i<60 && !document.getElementById('viewMode_2d');i++) await W(250); await W(1500);
    const shown=()=>{const m=document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display!=='none';};
    for (const id of ['viewMode_2d','btnMainLayersOpenEditor']) { if (shown()) break; document.getElementById(id)?.click(); for (let i=0;i<60&&!shown();i++) await W(250); }
    if (!shown()) { await (await import('./main/frame-panel.js')).openEditorOn('artwork'); for (let i=0;i<120&&!shown();i++) await W(250); }
    for (let i=0;i<60 && !(window.svgEditor && window.svgEditor._sketchLayer);i++) await W(250); await W(1000);
    const ed=window.svgEditor; const L=await import('./editor/layers.js');
    let lay=(ed._layers||[]).find(l=>l.type!=='bricks'&&l.type!=='lattice'); if(!lay){ L.addLayer(ed,{}); lay=ed._layers[ed._layers.length-1]; } L.setActiveLayer(ed, lay.id);
    const mk=(el)=>{ el.attr('data-layer', lay.id); return el; };
    const s=ed._sketchLayer; const W0=ed.width||8, H0=ed.height||10;
    mk(s.path('M1 1 L4 3 L2 5').fill('none').stroke({color:'#e53935',width:0.4,linecap:'round',linejoin:'round'}));
    mk(s.polygon('5,1 7,1 7,4 5,4').fill('#43a047').stroke({color:'#1565c0',width:0.4}));
    mk(s.circle(2).center(3,7).fill('#fdd835').stroke({color:'#000',width:0.4}));
    mk(s.rect(2,2).move(5.5,6).fill('none').stroke({color:'#8e24aa',width:0.4}));
    L.applyLayerState(ed); return JSON.stringify({layer:lay.id, n:s.children().length, W0, H0}); })()`));
  const set = (on) => ev(`(async()=>{ const ed=window.svgEditor; const L=await import('./editor/layers.js'); const lay=ed._layers.find(l=>l.type!=='bricks'&&l.type!=='lattice'); L.setLayerShowColor(ed, lay.id, ${on}); await new Promise(r=>setTimeout(r,800)); return 'ok'; })()`);
  await set(true); await sleep(500); await shot(`${label}-colour-on`);
  await set(false); await sleep(500); await shot(`${label}-colour-off`);
}
await run(1400, 900, false, '1400');
await run(820, 1180, true, '820');
stop();
process.exit(0);
