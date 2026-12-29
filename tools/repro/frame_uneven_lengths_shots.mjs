// Uneven lengths on the Brick frame (Fred 2026-12-28, "Yes add it to the frame"): shots of the built app -- a 9 x 12 portrait
// board (plain rectangle), the Brick frame at 0.75 in, Plain soldier 1 band and Plain soldier 3 bands, Uneven lengths 0 / 0.5 / 1,
// the 2D editor and the 3D view at 820 px; + the frame's More section with the row, and whether the row shows per preset.
// Usage: node tools/repro/frame_uneven_lengths_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8997', CDP = Number(process.argv[4] || 9597);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `frame-uneven-lengths-chrome-${CDP}`);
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
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const viewport = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
};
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
const facts = { runs: {}, rowShown: {} };
const layFacts = () => ev(`(async()=>{ const { P }=${ST}; const n=document.querySelectorAll('[data-brick="frame"]').length;
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, uneven: (P.brickSettings.rusticByElement || {}).frame, frameBricks: n,
    rowShown: document.getElementById('brickRusticRow_frame')?.style.display !== 'none' }); })()`);
const BOARD = { W: 9, H: 12, tpl: '', size: 0.75 };
const PRESETS = [
  { tag: 'plain-soldier-1', entry: 'plain', options: [['bands', 1], ['style', 'soldier']] },
  { tag: 'plain-soldier-3', entry: 'plain', options: [['bands', 3], ['style', 'soldier']] },
];
let boardNow = null;
const setBoard = async (b) => {
  if (boardNow === b) return;
  await setValue('widthIn', b.W, 'change', 1500); await setValue('heightIn', b.H, 'change', 1500);
  await setValue('editorFrameTemplate', b.tpl, 'change', 2500);
  await frameRegion();
  await setValue('brickSize', b.size, 'change', 1500);
  boardNow = b;
};
const start = async (vw, vh, mobile) => {
  await viewport(vw, vh, mobile);
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
  console.log('tier', await tier('full'));
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
  await frameRegion();
  boardNow = null;
};
const to2d = async () => { if (!(await ev('!!document.getElementById("brickGenerate")?.offsetParent'))) { await clickEl('viewMode_2d', 2500); await frameRegion(); } };
await start(820, 1000, false);
for (const p of PRESETS) {
  for (const u of [0, 0.5, 1]) {
    await to2d();
    await setBoard(BOARD);
    await clickEl('brickFramePreset_none', 400);
    await clickEl(`brickFramePreset_${p.entry}`, 600);
    for (const [k, v] of p.options) await clickEl(`brickFrameOption_${k}_${v}`, 600);
    await setValue('brickRustic_frame', u, 'change', 1500);
    await lay();
    const key = `820_${p.tag}_uneven-${u}`;
    facts.runs[key] = JSON.parse(await layFacts());
    console.log(key, JSON.stringify(facts.runs[key]));
    await ev(`(async()=>{ window.svgEditor.fitView && window.svgEditor.fitView(); await new Promise(r=>setTimeout(r,900)); return 1; })()`);
    await shot(`${key}_2d`);
    // the top-left corner magnified (3x): the frame's outer corner and the start of its top and left runs
    const box = JSON.parse(await ev(`(async()=>{ let x0=1e9,y0=1e9; for (const n of document.querySelectorAll('[data-brick="frame"]')) { const r=n.getBoundingClientRect(); if (r.width>0) { x0=Math.min(x0,r.left); y0=Math.min(y0,r.top); } } return JSON.stringify({ x0, y0 }); })()`));
    { const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, box.x0 - 4), y: Math.max(0, box.y0 - 4), width: 260, height: 260, scale: 3 } }); const f = `${OUT}/${key}_2d_corner.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); }
    await clickEl('editorApply', 3000); await settle();
    await clickEl('viewMode_3d', 3500); await settle();
    await ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview; p._orbit.animateTo(0, 0.35); p._needsRender = true; await new Promise((r)=>setTimeout(r,2500)); return 1; })()`);
    await shot(`${key}_3d`);
  }
}
// the row per picker entry (hidden where the preset cannot take it: Fred 2026-12-28)
await to2d();
for (const [entry, opts] of [['plain', [['bands', 1], ['style', 'soldier']]], ['mixed', []], ['quoin', []], ['raised', []], ['arch', []]]) {
  await clickEl(`brickFramePreset_${entry}`, 800);
  for (const [k, v] of opts) await clickEl(`brickFrameOption_${k}_${v}`, 600);
  facts.rowShown[entry] = JSON.parse(await layFacts());
}
// the Brick frame's More section open, the row beside the Lift (Plain soldier 3 bands at 1)
await clickEl('brickFramePreset_plain', 600); await clickEl('brickFrameOption_bands_3', 600); await clickEl('brickFrameOption_style_soldier', 600);
await setValue('brickRustic_frame', 1, 'change', 1200);
console.log('more', await ev(`(async()=>{ const s=document.getElementById('brickSec_frame_more'); if(!s) return 'no section';
  if (!s.classList.contains('open') && s.querySelector('.panel-body')?.offsetParent === null) s.querySelector('.panel-header').click();
  await new Promise(r=>setTimeout(r,600)); const row=document.getElementById('brickRusticRow_frame'); row.scrollIntoView({ block:'center' });
  await new Promise(r=>setTimeout(r,500)); const r=row.getBoundingClientRect(); return JSON.stringify({ shown: r.height > 0, h: Math.round(r.height), label: row.querySelector('label')?.textContent }); })()`));
await shot('820_editor_frame_more_row');
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
