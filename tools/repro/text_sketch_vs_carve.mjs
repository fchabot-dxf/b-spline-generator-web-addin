// Text sketch over its carve (helper for the advisor 2026-12-28): each text layer's Fusion sketch, read from a REAL captured
// Send payload, against the label it carves -- the probe declared in tools/brick-matrix/groups/vector-draw.mjs (TEXT_SKETCH,
// textSketchProbe), run on any build. Headless Chrome + serve.py, hidden windows; only the PIDs it starts are stopped.
//   node tools/repro/text_sketch_vs_carve.mjs <bspline-frame-builder dir to serve> <out.json> [httpPort=9881] [cdpPort=9882]
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXT_SKETCH, textSketchProbe } from '../brick-matrix/groups/vector-draw.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const [ROOT, OUT] = process.argv.slice(2);
const HTTP = Number(process.argv[4] || 9881), CDP = Number(process.argv[5] || 9882);
if (!ROOT || !OUT) { console.error('usage: node tools/repro/text_sketch_vs_carve.mjs <bspline-frame-builder dir> <out.json> [http] [cdp]'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(OUT.replace(/\.json$/, '') + '.children.log', 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'text-sketch-'));
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1400,900', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900)); return r.result?.result?.value; };
for (let k = 0; k < 60 && !ws; k++) { try { const p = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); } } catch (_) { /* booting */ } await sleep(500); }
ws.addEventListener('message', (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description?.slice(0, 300));
  else if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); });
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; window.__uiTierDefault="full"; })();' });
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html` });
for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh').catch(() => false)); i++) await sleep(500);
await sleep(4000);
await ev(`(async()=>{ const W=(ms)=>new Promise((r)=>setTimeout(r,ms)); await (await import('/b-spline-gen/html/main/frame-panel.js')).openEditorOn('artwork');
  for (let i=0;i<120 && !(window.svgEditor && window.svgEditor._sketchLayer);i++) await W(250); await W(1500); return 1; })()`);
const res = JSON.parse(await ev(textSketchProbe()));
const report = { root: ROOT, tolIn: TEXT_SKETCH.tolIn, cases: res, errors };
writeFileSync(OUT, JSON.stringify(report, null, 1));
for (const r of res) console.log(r.id.padEnd(14), r.skipped ? `skipped (${r.skipped})` : `${r.dmax !== null && r.dmax <= TEXT_SKETCH.tolIn ? 'PASS' : 'FAIL'} dmax ${r.dmax}  carve ${JSON.stringify(r.carve)}  sketch ${JSON.stringify(r.sketch)}  ${r.kind} ${r.name || ''}`);
console.log('pageErrors', JSON.stringify(errors.slice(0, 6)));
stop();
process.exit(0);
