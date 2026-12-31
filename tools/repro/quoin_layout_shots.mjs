// quoin-layout (Fred 2026-12-30, "add it as a slider, from 1 to 1.5x"): the Corners section's Corner size slider at 1, 1.25 and 1.5
// (390 px phone, touch) and the frame at each (template_10 10 x 14, Cornice dentil + Long & short, 2D editor).
// Usage: node tools/repro/quoin_layout_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
// (built from quoin_corners_shots.mjs:)
//  - card:  the Frame card's Corners row at 390 px (phone, touch): closed, the picker open, Custom's rows, a Custom risk note
//  - types: each Corners type on a 9x12 portrait board, Plain 2 bands, 0.75 in (the 2D editor: whole board + the top-left
//           corner zoomed; then 3D after Apply: whole board + the top-left corner zoomed); + the older L wrap + a Generate pick
// Usage: node tools/repro/quoin_corners_shots.mjs <outdir> <http port> <cdp port> [all|card|types]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596), PART = process.argv[5] || 'all';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `quoin-layout-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 2, ...clip } } : {}) }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const viewport = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
};
await viewport(1000, 900, false);
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const tier = (t) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const lay = async () => { await clickEl('brickGenerate', 2500); };
const facts = { card: {}, types: {} };
const quoinFacts = () => ev(`(async()=>{ const { P }=${ST}; const f=[...document.querySelectorAll('[data-brick="frame"]')];
  const look=f.filter((n)=>n.hasAttribute('data-brick-quoin-look')).length;
  const note=document.getElementById('brickFrameQuoinNote');
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, quoin: P.brickSettings.frameQuoin ?? null, frameBricks: f.length, lookPieces: look,
    chip: (document.getElementById('brickFrameQuoinTriggerName')||{}).textContent||'', note: note && note.style.display!=='none' ? note.textContent : '' }); })()`);


await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await setValue('widthIn', 10, 'change', 1500); await setValue('heightIn', 14, 'change', 1500);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await setValue('editorFrameTemplate', 'template_10', 'change', 2500);
await frameRegion();
await ev(`(async()=>{ const B=${BP}; B.setFrameBandPreset('dentil_cornice'); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
await clickEl('brickFrameQuoin_long_short', 1500); await lay();
const SIZES = ['1', '1.25', '1.5'];
const sizeFacts = () => ev(`(async()=>{ const { P }=${ST}; const s=document.getElementById('brickFrameQuoinParam_sizeSlider'), b=document.getElementById('brickFrameQuoinParam_size');
  const r=s?.getBoundingClientRect(), rb=b?.getBoundingClientRect();
  return JSON.stringify({ quoin: P.brickSettings.frameQuoin ?? null, slider: s ? [s.min, s.max, s.step, s.value] : null, box: b?.value, unit: b?.closest('.cad-slider-row')?.lastElementChild?.textContent, rowRight: Math.round(Math.max(...[...(b?.closest('.cad-slider-row')?.querySelectorAll('*') || [])].map((e)=>e.getBoundingClientRect().right))), rowBoxRight: Math.round(b?.closest('.cad-slider-row')?.getBoundingClientRect().right || 0), plusW: Math.round(b?.parentElement?.querySelector('button:last-child')?.getBoundingClientRect().width || 0),
    sliderH: r ? Math.round(r.height) : 0, sliderW: r ? Math.round(r.width) : 0, boxH: rb ? Math.round(rb.height) : 0,
    sliders: document.querySelectorAll('#brickFrameQuoinParam_sizeSlider').length, cornerSizeRows: document.querySelectorAll('[id*="CornerSize"]').length }); })()`);
for (const v of SIZES) {
  await setValue('brickFrameQuoinParam_sizeSlider', v, 'change', 1500); await lay();
  facts.types[`desktop ${v}`] = JSON.parse(await sizeFacts());
  await ev(`(async()=>{ document.activeElement?.blur?.(); return 1; })()`);
  await shot(`frame_2d_size_${v.replace('.', 'p')}`);
  const box = JSON.parse(await ev(`(()=>{ const c=document.querySelector('#svgEditorCanvas, .svg-editor-canvas, svg'); const r=[...document.querySelectorAll('svg')].map((x)=>x.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({ x:r.x, y:r.y, w:r.width, h:r.height }); })()`));
  facts.types[`board ${v}`] = box;
  await shot(`frame_2d_size_${v.replace('.', 'p')}_bottom_left`, { x: 75, y: 560, width: 330, height: 335 });
  await shot(`frame_2d_size_${v.replace('.', 'p')}_shoulder_left`, { x: 75, y: 90, width: 330, height: 330 });
}
await clickEl('editorApply', 3000); await settle();
await viewport(390, 844, true); await sleep(1200);
const toCorners = () => ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
  const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
  await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
  const e=document.getElementById('brickFrameQuoinParam_sizeSlider'); e?.scrollIntoView({ block:'center' }); await new Promise((r)=>setTimeout(r,500)); return 'ok'; })`);
for (const v of SIZES) {
  console.log('sidebar', await toCorners());
  await setValue('brickFrameQuoinParam_sizeSlider', v, 'change', 2500); await settle(); await sleep(1500);
  console.log('sidebar', await toCorners()); await sleep(800);
  facts.card[`390 ${v}`] = JSON.parse(await sizeFacts());
  await shot(`corners_390_size_${v.replace('.', 'p')}`);
}
console.log(JSON.stringify(facts));
writeFileSync(`${OUT}/slider-facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill(); process.exit(0);
