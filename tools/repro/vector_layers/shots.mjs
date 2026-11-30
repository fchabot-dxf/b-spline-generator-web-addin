// VECTOR INNER LAYERS screenshots (Fred 2026-11-30, "the SAME way Pixel has paint layers"): one Vector with 3 inner layers
// (a raised panel, carved text, a raised border), folded and unfolded in both stacks, the editor panel showing the
// selected layer's own stamp settings, and the 3D -- at 1400 px (desktop) and 390 px (phone).
//   node tools/repro/vector_layers/shots.mjs <out dir> [httpPort=9775] [cdpPort=9776]
// Serves bspline-frame-builder/ (tools/brick-matrix/serve.py: the styles load), starts ONE hidden headless Chrome, and
// stops both (by the PIDs it started) when done. The board is built through the app's own ops (editor/layers.js addLayer,
// main/layer-stack.js addVectorLayer = the '+ Layer' button's path), the art as plain SVG elements on each layer.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, rmSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../bspline-frame-builder');
const OUT = path.resolve(process.argv[2] || 'vector-layers-shots');
const HTTP = Number(process.argv[3] || 9775), CDP = Number(process.argv[4] || 9776);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(OUT, 'shots-children.log'), 'a');
const server = spawn('python', [path.join(HERE, '../../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'vl-shots-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1400,900', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => {
  for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } }
};
process.on('exit', stop);

let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}, ms = 120000) => new Promise((r) => {
  const i = ++id; const t = setTimeout(() => { pending.delete(i); r({ error: `timeout ${method}` }); }, ms);
  pending.set(i, (msg) => { clearTimeout(t); r(msg); }); ws.send(JSON.stringify({ id: i, method, params }));
});
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.error || r.result?.exceptionDetails) throw new Error(`eval: ${JSON.stringify(r.error || r.result.exceptionDetails).slice(0, 600)}`);
  return r.result?.result?.value;
};
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); console.log('shot', name); };
const size = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 1 : 0 });
};

async function connect() {
  for (let k = 0; k < 60; k++) {
    try { const list = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json(); const page = list.find((t) => t.type === 'page'); if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; } } catch (_) { /* booting */ }
    await sleep(500);
  }
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text).split('\n')[0]);
    if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  });
  await send('Runtime.enable'); await send('Page.enable');
}

const APP = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
async function boot(w, h, mobile) {
  await size(w, h, mobile);
  await send('Page.navigate', { url: 'about:blank' }); await sleep(800);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HTTP}`, storageTypes: 'all' });
  // a fresh board is random per load: seed Math.random (memory: probe fresh-start seed)
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' });
  await send('Page.navigate', { url: APP });
  for (let k = 0; k < 60 && !(await ev(`!!document.getElementById('viewMode_2d')`).catch(() => false)); k++) await sleep(500);
  await sleep(6000);
}
const openEditor = () => ev(`(async()=>{ if (!document.getElementById('svgEditorModal') || getComputedStyle(document.getElementById('svgEditorModal')).display === 'none') document.getElementById('viewMode_2d')?.click();
  for (let i=0;i<60 && !window.svgEditor?._sketchLayer;i++) await new Promise(r=>setTimeout(r,250)); await new Promise(r=>setTimeout(r,1500)); return !!window.svgEditor; })()`);
const closeEditor = () => ev(`(async()=>{ document.getElementById('editorApply')?.click(); await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
const settled = () => ev(`(async()=>{ const m=await import('./core/state.js'); let last='', same=0; for (let i=0;i<80;i++){ await new Promise(r=>setTimeout(r,500));
  const h=m.lastResult?.heights; const k=h ? h.length + ':' + h[Math.floor(h.length/2)] + ':' + h[Math.floor(h.length/3)] : 'none'; if (k===last){ if(++same>=4) return k; } else { same=0; last=k; } } return last; })()`);

// the board: ONE Vector, its three inner layers (bottom to top) -- the founder record + two '+ Layer' adds
const BUILD = `(async()=>{
  const L = await import('./editor/layers.js'); const S = await import('./main/layer-stack.js'); const C = await import('./editor/editor-commit.js');
  const tabs = await import('./main/editor-tabs.js'); tabs.setEditorTab('artwork');
  const ed = window.svgEditor; const st = await import('./core/state.js');
  const W = ed._mW || st.P.widthIn, H = ed._mH || st.P.heightIn;
  const v = L.addLayer(ed, { skipUndo: true, name: 'Sign' }); L.setActiveLayer(ed, v.id);
  Object.assign(v, { depth: 0.15, profile: 'flat', layerName: 'Raised panel' });
  ed._sketchLayer.rect(W * 0.56, H * 0.36).move(W * 0.22, H * 0.32).attr({ 'data-layer': v.id, fill: '#b5651d', stroke: '#b5651d', 'stroke-width': 0.02 });
  C.commitEdit(ed);
  const t = await S.addVectorLayer(); Object.assign(t, { depth: -0.08, profile: 'vbit', angle: 60, layerName: 'Carved text' });
  ed._sketchLayer.text('FRED').font({ family: 'Arial', size: H * 0.11, weight: 'bold', anchor: 'middle' }).attr({ 'data-layer': t.id, fill: '#1e3a8a', x: W * 0.5, y: H * 0.54 });
  C.commitEdit(ed);
  const b = await S.addVectorLayer(); Object.assign(b, { depth: 0.1, profile: 'flat', layerName: 'Raised border' });
  ed._sketchLayer.rect(W * 0.8, H * 0.7).move(W * 0.1, H * 0.15).attr({ 'data-layer': b.id, fill: 'none', stroke: '#2e7d32', 'stroke-width': Math.min(W, H) * 0.04 });
  C.commitEdit(ed);
  // the panel shows the CARVED TEXT's own settings: select its inner row
  const key = 'layer:' + v.id; await S.selectEditorRow(key, t.id); S.refreshEditorStack();
  return JSON.stringify({ key, ids: [v.id, t.id, b.id], layers: ed._layers.map((l) => ({ id: l.id, name: l.name, featureId: l.featureId, layerName: l.layerName, depth: l.depth })) });
})()`;
const openStampBranch = () => ev(`(()=>{ const b=document.getElementById('drawBranch_stamp'); if (b && !b.classList.contains('open')) b.querySelector('.drawer-branch-caret')?.click();
  document.getElementById('drawBranch_layers')?.scrollIntoView({ block: 'center' }); return 1; })()`); // 'start' sits under the sticky tool row
const editorCaret = (key) => ev(`(()=>{ const c=document.querySelector('#editorLayerStackList > [data-stack-key="${key}"] > .layer-card-head [data-ed-caret]'); if (c) c.click(); return c ? c.getAttribute('aria-expanded') : 'none'; })()`);
const sidebarCard = (key, open) => ev(`(async()=>{ const m=await import('./main/sidebar-tabs.js'); m.revealSidebarSection('panel-layers'); await new Promise(r=>setTimeout(r,500));
  const c=document.querySelector('#layerStackList > [data-stack-key="${key}"]'); if (!c) return 'no card'; const isOpen=!c.classList.contains('collapsed');
  if (isOpen !== ${open}) c.querySelector('.layer-card-fold')?.click(); await new Promise(r=>setTimeout(r,500));
  const c2=document.querySelector('#layerStackList > [data-stack-key="${key}"]'); c2?.scrollIntoView({ block: 'start' }); return String(!c2.classList.contains('collapsed')) + ' inner ' + c2.querySelectorAll('.ed-stack-sub').length; })()`);

async function pass(tag, w, h, mobile) {
  await boot(w, h, mobile);
  await openEditor();
  const built = JSON.parse(await ev(BUILD));
  console.log(tag, 'board', JSON.stringify(built));
  writeFileSync(path.join(OUT, `${tag}_board.json`), JSON.stringify(built, null, 1));
  await sleep(2500);
  if (mobile) await ev(`(()=>{ const p=document.getElementById('editorLayerStack'); if (p && p.classList.contains('is-folded')) ([...p.querySelectorAll('[data-ed-select]')].find((b)=>b.getClientRects().length))?.click(); return 1; })()`);
  await openStampBranch(); await sleep(800);
  await shot(`${tag}_editor_unfolded_carved_text_selected.png`);
  if (mobile) { // the phone drawer: the selected layer's Stamp settings below the list
    await ev(`(()=>{ document.getElementById('drawBranch_stamp')?.scrollIntoView({ block: 'start' }); return 1; })()`); await sleep(600);
    await shot(`${tag}_editor_stamp_settings.png`);
  }
  console.log(tag, 'caret', await editorCaret(built.key)); await sleep(600);
  if (mobile) await ev(`(()=>{ document.getElementById('editorLayerStack')?.scrollIntoView({ block: 'start' }); return 1; })()`);
  await shot(`${tag}_editor_folded.png`);
  await editorCaret(built.key);
  await closeEditor();
  console.log(tag, '3D', await settled());
  console.log(tag, 'sidebar open', await sidebarCard(built.key, true)); await sleep(800);
  await shot(`${tag}_sidebar_unfolded_3d.png`);
  console.log(tag, 'sidebar folded', await sidebarCard(built.key, false)); await sleep(800);
  await shot(`${tag}_sidebar_folded_3d.png`);
}

try {
  await connect();
  await pass('desk1400', 1400, 900, false);
  await pass('phone390', 390, 844, true);
  if (errors.length) console.log('page exceptions:', JSON.stringify([...new Set(errors)]));
  else console.log('page exceptions: none');
} catch (e) { console.log('FAILED', e.message); process.exitCode = 1; }
finally { try { ws && ws.close(); } catch (_) { /* closed */ } stop(); await sleep(1500); try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* locked */ } }
