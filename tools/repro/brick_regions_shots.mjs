// Brick regions (Fred 2026-12-25, bricks = regions): main app + editor per region. (was: brick polish, the claude 72 audit, .evidence/brick-diag/brick-polish-sheet.png): each changed place, in the real app.
// Usage: node tools/repro/brick_regions_shots.mjs <outdir> <http port> <cdp port> <W> <H> <tag>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port> (this build, or the base's for "before").
// A fresh board (storage cleared, Math.random seeded): + Brick in the editor (the three regions), then each region's row
// in the editor's Layers (Wall / Frame / Strokes / the Bricks row), then Apply and the same rows in the main app's list
// (its attached card). Facts per step (sections shown + fold state, the tool bar, the group headers' colours) ->
// <tag>_facts.json.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8995', CDP = Number(process.argv[4] || 9595);
const W = Number(process.argv[5] || 390), H = Number(process.argv[6] || 844), TAG = process.argv[7] || `${W}x${H}`;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `brick-regions-chrome-${CDP}`);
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
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
// an element brought to the middle of its scroller (the editor panel / the sidebar)
const show = (elId) => ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.scrollIntoView({ block: 'center' }); await new Promise(r=>setTimeout(r,500)); const b=e.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.height)].join(','); })()`);
// the phone's editor drawer dragged up by its handle (a real touch drag), so the panel's sections are on screen
const drawerUp = async () => {
  const r = await ev(`(()=>{ const h=document.querySelector('.editor-drawer-handle'); if(!h) return null; const b=h.getBoundingClientRect(); return [b.left+b.width/2, b.top+b.height/2]; })()`);
  if (!r) { console.log('drawer handle MISSING'); return; }
  const [x, y] = r, to = Math.round(H * 0.3);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let k = 1; k <= 8; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (to - y) * k / 8 }] }); await sleep(30); }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(800);
  console.log('drawer', await ev(`document.querySelector('.editor-drawer')?.getBoundingClientRect().height`));
};
const facts = {};
const note = async (label, expr) => { facts[label] = await ev(`(async()=>{ const $=(i)=>document.getElementById(i); const vis=(e)=>!!e && e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none'; return JSON.stringify(${expr}); })()`).then((s) => { try { return JSON.parse(s); } catch { return s; } }); console.log(label, JSON.stringify(facts[label])); };


const rowShot = async (n) => shot(n);
const sideRow = (sub) => ev(`(()=>{ const items=[...document.querySelectorAll('[id^="layerCardSub_bricks__"], [id^="layerCardName_bricks"]')]; return items.map(e=>e.id+':'+e.textContent.trim().slice(0,20)); })()`);
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
if (phone) await drawerUp();
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 4000); await settle();
await note('afterAdd', `{ rows: [...document.querySelectorAll('[id^="edStackRow_bricks"]')].map(e=>e.id+':'+e.textContent.trim().slice(0,24)), tools: [...document.querySelectorAll('#editorToolbarBrick button')].filter(vis).map(b=>b.id), wallBricks: document.querySelectorAll('[data-brick-gen="1"][data-brick="wall"]').length, frameBricks: document.querySelectorAll('[data-brick-gen="1"][data-brick="frame"]').length, pattern: (${ST}).P.brickSettings.pattern, bands: (${ST}).P.brickSettings.frameBandPreset, secs: [...document.querySelectorAll('.brick-sec')].filter(vis).map(s=>s.id) }`);
await shot('E0-new-board-after-add');
const edRows = async () => JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('[id^="edStackRow_bricks__"]')].map(e=>({ id: e.id, t: e.textContent.trim() })))`));
const rows = await edRows(); console.log('rows', JSON.stringify(rows));
const rowOf = (word) => (rows.find((r) => r.t.toLowerCase().includes(word.toLowerCase())) || {}).id;
const region = async (word, tag) => {
  const id = word ? rowOf(word) : 'edStackRow_bricks';
  console.log('pick', word, id, await clickEl(id, 1500));
  await ev(`(()=>{ const s=[...document.querySelectorAll('.brick-sec')].find(e=>e.getBoundingClientRect().height>0); if (s) s.scrollIntoView({ block: 'start' }); })()`); await sleep(400);
  await note(`ed_${tag}`, `{ label: [...document.querySelectorAll('[id^="brickElementLabel_"]')].filter(vis).map(e=>e.textContent.trim()), hdr: [...document.querySelectorAll('.brick-sec > .panel-header')].filter(vis).slice(0,3).map(h=>getComputedStyle(h).backgroundColor+'|'+getComputedStyle(h).borderLeftWidth), secs: [...document.querySelectorAll('.brick-sec')].filter(vis).map(s=>s.id), bar: [...document.querySelectorAll('#editorToolBarGroup button')].filter(vis).map(b=>b.id||b.textContent.trim()).slice(0,12), tools: [...document.querySelectorAll('#editorToolbarBrick button')].filter(vis).map(b=>b.id) }`);
  await shot(`E-${tag}`);
};
await region('Wall', 'wall'); await region('Frame', 'frame'); await region('Strokes', 'strokes'); await region(null, 'bricks');
await clickEl('editorApply', 3000); await settle();
const side = async (word, tag) => {
  const id = await ev(`(()=>{ const e=[...document.querySelectorAll(${word ? `'[id^="layerCardSub_bricks"]'` : `'[id^="layerCardName_"]'`})].find(x=>${word ? `x.textContent.trim().toLowerCase().includes(${JSON.stringify(word)}.toLowerCase())` : `x.id.startsWith('layerCardName_') && x.textContent.trim().startsWith('Bricks')`}); return e ? e.id : null; })()`);
  console.log('side', word, id, id && await clickEl(id, 1500));
  await show('layerStackCard');
  await note(`main_${tag}`, `{ card: document.getElementById('layerStackCard')?.textContent.trim().slice(0,80), groups: [...document.querySelectorAll('#layerStackCard .layer-card-group')].filter(vis).map(g=>g.dataset.cardGroup+(g.classList.contains('is-folded')?':folded':':open')), door: !!document.querySelector('#layerStackCard .layer-card-edit2d, #layerStackCard .layer-card-door'), tools: [...document.querySelectorAll('#layerStackCard [id^="brickSubTool_"], #layerStackCard [id^="brickTool_"]')].filter(vis).map(b=>b.id), hdr: [...document.querySelectorAll('#layerStackCard .layer-card-group-head')].filter(vis).slice(0,3).map(h=>getComputedStyle(h).backgroundColor+'|'+getComputedStyle(h).borderLeftWidth), secHdrShown: [...document.querySelectorAll('#layerStackCard .brick-sec > .panel-header')].filter(vis).length, lead: [...document.querySelectorAll('#layerStackCard [id^="brickElementLabel_"]')].filter(vis).map(e=>e.textContent.trim()), rows: [...document.querySelectorAll('[id^="layerCardSub_bricks__"]')].map(e=>e.textContent.trim()+':'+(!!e.querySelector('svg'))) }`);
  await shot(`M-${tag}`);
};
await side('Wall', 'wall'); await side('Frame', 'frame'); await side('Strokes', 'strokes'); await side(null, 'bricks');
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify({ facts, errors }, null, 2));
console.log('errors', errors.length); console.log('done');
ws.close(); try { process.kill(chrome.pid); } catch {} process.exit(0);
