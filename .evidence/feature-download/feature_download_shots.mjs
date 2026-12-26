// Fred 2026-12-25 ("Can we save each feature image file independently" -- "Oui dans chaque feature"): a feature row's menu
// holds Download (main/download-menu.js FEATURE_DOWNLOADS), in the main app's Features list and in the editor's tree.
// Usage: node feature_download_shots.mjs <outdir> <http port> <cdp port>   (serve.py serving bspline-frame-builder/ on <http port>)
// Phone 390x844 (touch): a board with a Vector stroke, a generated Lattice, a Wall of bricks and a painted Pixel patch; a finger
// held on the Vector row of the Features list opens its menu (shot), Download tapped; then every type's Download (the files
// saved under files/); the editor's tree: a held row's menu (shot). Each saved SVG / PNG is then opened in the browser and shot.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8983', CDP = Number(process.argv[4] || 9583);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `feature-download-chrome-${CDP}`);
mkdirSync(path.join(OUT, 'files'), { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=390,844', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const M = (p) => `await import('/b-spline-gen/html/${p}')`;
const gen = () => ev(`(async()=>(${M('core/state.js')}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 40; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0) return; } };
const touchHold = async (x, y, ms = 700) => {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(ms);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const touchTap = async (x, y) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const centre = (sel) => ev(`(()=>{ const n=document.querySelector(${JSON.stringify(sel)}); if (!n) return null; n.scrollIntoView({ block: 'center' }); const r=n.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()`).then((s) => (s ? JSON.parse(s) : null));
const report = { errors };

await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }] });
await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500);
for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
await settle();

// ---- the board: a Vector stroke, a generated Lattice, a Wall, a painted Pixel patch (the app's own create paths)
await ev(`document.getElementById('viewMode_2d').click()`); await sleep(2500);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(500);
report.board = await ev(`(async()=>{ const S = ${M('main/layer-stack.js')}; const L = ${M('editor/layers.js')}; const C = ${M('editor/editor-commit.js')};
  const ed = window.svgEditor; const key = await S.addStackFeature('draw'); const lid = key.split(':')[1];
  const p = ed._sketchLayer.path('M1.2 2.2 C 2.4 0.8, 4.6 4.2, 5.8 1.8 M1.4 7.4 C 3 5.6, 4 8.6, 5.6 6.8');
  p.attr({ 'data-layer': lid, fill: 'none', stroke: '#1565c0', 'stroke-width': 0.12, 'stroke-linecap': 'round' }); C.commitEdit(ed);
  await S.selectEditorRow(key); return key; })()`);
await sleep(800);
for (const idc of ['artTab_lattice', 'toolLattice']) { await ev(`document.getElementById('${idc}')?.click()`); await sleep(700); }
await ev(`document.getElementById('latticeGenerate')?.click()`); await sleep(3500);
await ev(`(async()=>{ const S = ${M('main/layer-stack.js')}; await S.pickAddType('brick', S.ADD_PICKERS[1]); return 1; })()`); await sleep(1200);
await ev(`(async()=>{ const T = ${M('main/editor-tabs.js')}; await T.setEditorTab('brick'); return 1; })()`); await sleep(800);
await ev(`document.getElementById('brickTool_wall')?.click()`); await sleep(800);
await ev(`document.getElementById('brickGenerate')?.click()`); await sleep(2500);
report.pixel = await ev(`(async()=>{ const S = ${M('main/layer-stack.js')}; await S.addStackFeature('height'); const H = ${M('main/height-panel.js')}; const { P } = ${M('core/state.js')};
  const rec = H.activeHeightLayer(); if (!rec) return 'no patch'; const w = P.widthIn / 2, h = P.heightIn / 2;
  await H.applyHeightGradient([-w * 0.9, 0], [w * 0.9, 0], { startIn: 0, endIn: 0.3, falloff: 'smooth' });
  H.selectHeightRect([-w * 0.4, -h * 0.3], [w * 0.4, h * 0.3]); await H.fillHeight({ heightIn: 0.45 }); H.clearHeightSelection();
  return JSON.stringify({ name: rec.name, w: P.widthIn, h: P.heightIn }); })()`);
await sleep(2000);
await ev(`document.getElementById('editorApply')?.click()`); await sleep(1500); await settle();

// ---- the saveAs catcher (the download itself still goes to the real saveAs)
await ev(`(()=>{ window.__fd = []; const real = window.saveAs; window.saveAs = (blob, name) => { window.__fd.push({ blob, name }); try { if (real) real(blob, name); } catch (_) {} }; return 1; })()`);
const lastFile = async () => JSON.parse(await ev(`(async()=>{ const c = window.__fd.slice(-1)[0]; if (!c) return 'null'; const b = new Uint8Array(await c.blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return JSON.stringify({ name: c.name, type: c.blob.type, b64: btoa(s) }); })()`));

// ---- the main app's Features list: a finger held on the Vector row
await ev(`(async()=>{ const m = ${M('main/sidebar-tabs.js')}; m.revealSidebarSection('panel-layers'); return 1; })()`); await sleep(800);
report.sidebarRows = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#layerStackList > [data-stack-type]')].map((c) => [c.dataset.stackType, c.querySelector('.layer-card-name')?.textContent.trim()]))`));
const files = {};
for (const type of ['draw', 'lattice', 'brick', 'height']) {
  const at = await centre(`#layerStackList > [data-stack-type="${type}"] > .layer-card-head .layer-card-name`);
  if (!at) { console.log('no row', type); continue; }
  await touchHold(at.x, at.y); await sleep(800);
  const labels = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.context-menu-popover .context-menu-row-label')].map((n) => n.textContent.trim()))`));
  report[`menu_${type}`] = labels;
  if (type === 'draw') await shot('phone-main-menu-vector');
  if (type === 'brick') await shot('phone-main-menu-bricks');
  const dl = await centre(`.context-menu-popover .context-menu-row:has(.context-menu-row-label)`).then(async () => JSON.parse(await ev(`(()=>{ const b=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r)=>r.querySelector('.context-menu-row-label')?.textContent.trim()==='Download'); if (!b) return 'null'; const r=b.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2, h: Math.round(r.height) }); })()`)));
  if (!dl) { console.log('no Download', type); continue; }
  report[`downloadRowPx_${type}`] = dl.h;
  const n0 = await ev('window.__fd.length');
  await touchTap(dl.x, dl.y);
  for (let i = 0; i < 60 && (await ev('window.__fd.length')) <= n0; i++) await sleep(500);
  const f = await lastFile();
  if (f && (await ev('window.__fd.length')) > n0) { writeFileSync(path.join(OUT, 'files', f.name), Buffer.from(f.b64, 'base64')); files[type] = f; console.log('saved', f.name); }
  await sleep(800);
}
report.files = Object.fromEntries(Object.entries(files).map(([t, f]) => [t, { name: f.name, type: f.type, bytes: Buffer.from(f.b64, 'base64').length }]));

// ---- the editor's tree: unfold it, hold the Bricks row
await ev(`document.getElementById('viewMode_2d').click()`); await sleep(2500);
const folded = await ev(`document.getElementById('editorLayerStack')?.classList.contains('is-folded')`);
if (folded) { const t = await centre('#editorLayerStackPathToggle'); if (t) { await touchTap(t.x, t.y); await sleep(800); } }
const er = await centre(`#editorLayerStackList > [data-stack-type="brick"] > .layer-card-head .layer-card-name`);
if (er) { await touchHold(er.x, er.y); await sleep(900); report.editorMenu = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.context-menu-popover .context-menu-row-label')].map((n) => n.textContent.trim()))`)); await shot('phone-editor-menu-bricks'); }
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(400);

// ---- each saved file opened in the browser (an SVG as an image on white, the PNG as is), shot
await send('Emulation.setEmulatedMedia', { features: [] });
await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
await send('Emulation.setDeviceMetricsOverride', { width: 700, height: 900, deviceScaleFactor: 1, mobile: false });
for (const [type, f] of Object.entries(files)) {
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  const mime = f.name.endsWith('.png') ? 'image/png' : 'image/svg+xml';
  await ev(`(async()=>{ document.body.style.cssText='margin:0;background:#fff;font:14px sans-serif'; const d=document.createElement('div'); d.textContent=${JSON.stringify(f.name)}; d.style.padding='6px'; document.body.appendChild(d);
    const i=new Image(); i.style.cssText='display:block;width:680px;height:820px;object-fit:contain;margin:0 10px;outline:1px solid #ccc'; i.src='data:${mime};base64,${f.b64}'; document.body.appendChild(i); await i.decode().catch(()=>{}); return i.naturalWidth; })()`);
  await sleep(400);
  await shot(`render-${type}`);
}
writeFileSync(path.join(OUT, 'shots_report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 1));
ws.close(); chrome.kill();
console.log('done');
