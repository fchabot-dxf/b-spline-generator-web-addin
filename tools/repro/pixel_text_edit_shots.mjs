// The Pixel Text stays re-editable (owner 2026-12-27, "Keep words, re-editable"): type -> bake -> resize 3x (the sharp bake beside
// the old 100 px/in one) -> Edit text (the row menu, then a double-tap) -> re-bake, as touch shots.
// Usage: node tools/repro/pixel_text_edit_shots.mjs <outdir> <http port> <cdp port> [W] [H]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. A fresh board (storage cleared, Math.random
// seeded); *workers.dev* blocked. Facts per step -> facts.json.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8997', CDP = Number(process.argv[4] || 9597);
const W = Number(process.argv[5] || 820), H = Number(process.argv[6] || 1180);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `pixel-text-edit-chrome-${CDP}`);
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
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const HPm = `await import('/b-spline-gen/html/main/height-panel.js')`;
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
const facts = {};
const shot = async (name, clip = null) => {
  const s = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 2 } } : {}) });
  const file = `${OUT}/${name}.png`; writeFileSync(file, Buffer.from(s.result.data, 'base64')); console.log('shot', file);
};
const tap = async (x, y) => {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); await sleep(60);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const key = async (k, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); };
/** Board point (inches, +Y up) -> client px, through the overlay's own transform. */
const client = (X, Y) => ev(`(async()=>{ const { P } = ${ST}; const g=document.getElementById('heightPatches'); const m=g&&g.getScreenCTM(); if(!m) return null;
  const x=${X}+P.widthIn/2, y=P.heightIn/2-(${Y}); return JSON.stringify({ x: m.a*x+m.c*y+m.e, y: m.b*x+m.d*y+m.f, pxPerIn: Math.abs(m.a) }); })()`).then((s) => (s ? JSON.parse(s) : null));
const state = () => ev(`(async()=>{ const H=${HPm}; const { P } = ${ST}; await H.whenHeightIdle(); return JSON.stringify((P.heightLayers||[]).map((r)=>{ const l=r.layers?r.layers[r.layers.length-1]:null; return { id:r.id, name:r.name, pos:r.position, rot:r.rotation, size:r.sizeIn, grid:l&&l.raster?[l.raster.cols,l.raster.rows]:null, layerId:l&&l.id, words:l&&l.textSource?l.textSource.words:null }; })); })()`).then((s) => JSON.parse(s || '[]'));

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('2d', await clickEl('viewMode_2d', 3000));
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
console.log('tab', await ev(`(async()=>{ const T=await import('/b-spline-gen/html/main/editor-tabs.js'); T.setEditorTab('height'); const H=${HPm}; H.setHeightTool('text'); await new Promise(r=>setTimeout(r,800)); return T.getEditorTab()+'/'+H.heightTool(); })()`));
await sleep(800);
// 1. type: a tap on the board, the words typed in the real input
const p1 = await client(0.9, 1.6);
facts.view = p1;
await tap(p1.x, p1.y); await sleep(700);
await send('Input.insertText', { text: 'Hello' }); await sleep(300);
facts.typing = await ev(`(()=>{ const i=document.getElementById('heightTextInput'); if(!i) return null; const r=i.getBoundingClientRect(); return { value: i.value, focused: document.activeElement===i, boxCentre: [r.left + r.width / 2, r.top + r.height / 2] }; })()`);
facts.finger = [p1.x, p1.y];
await shot('1_typed');
// 2. bake: Enter
await key('Enter', 13); await sleep(1500);
let st = await state(); facts.baked = st;
// where the baked words' centre is on screen vs where the input box was centred (the tap's aim point)
facts.bakedCentreClient = await client(st[0].pos.x, st[0].pos.y);
facts.offsetPx = facts.typing && facts.bakedCentreClient ? [facts.bakedCentreClient.x - facts.typing.boxCentre[0], facts.bakedCentreClient.y - facts.typing.boxCentre[1]] : null;
console.log('box centre', JSON.stringify(facts.typing), 'baked centre', JSON.stringify(facts.bakedCentreClient), 'offset px', JSON.stringify(facts.offsetPx));
await shot('2_baked');
// the old bake beside it (the 100 px/in grid this change replaces: addImagePatch without its density), for the comparison
console.log('old', await ev(`(async()=>{ const H=${HPm}; const T=await import('/b-spline-gen/html/editor/editor-pixel-text.js');
  const deps={ ...T.PIXEL_TEXT_DEPS, heightPanel: async()=>({ addImagePatch:(n,img,place,o)=>H.addImagePatch(n,img,place,{ what:o.what }) }) };
  const r=await T.bakePixelText('Hello', [-0.9, 1.6], { sizeIn: 0.6 }, deps); return r.ok; })()`));
// 3. resize both 3x (the patch's own Width / Height)
st = await state();
for (const r of st) console.log('resize', await ev(`(async()=>{ const H=${HPm}; H.pickHeightPatch(${JSON.stringify(r.id)}); H.setHeightField('sizeW', ${r.size.w * 3}); H.setHeightField('sizeH', ${r.size.h * 3}); return 1; })()`));
// the new one on top, the old one under it, both large
console.log('place', await ev(`(async()=>{ const H=${HPm}; const { P } = ${ST}; const [a,b]=P.heightLayers; H.pickHeightPatch(b.id); H.setHeightField('posX', 0); H.setHeightField('posY', -0.8); H.pickHeightPatch(a.id); H.setHeightField('posX', 0); H.setHeightField('posY', 1.2); H.setHeightTool('text'); return 1; })()`));
await sleep(1200);
st = await state(); facts.resized = st;
await shot('3_resized_3x');
const L = await client(-2.4, 2.1), R = await client(2.4, -1.7);
if (L && R) await shot('3b_resized_3x_zoom_new_top_old_bottom', { x: Math.min(L.x, R.x), y: Math.min(L.y, R.y), width: Math.abs(R.x - L.x), height: Math.abs(R.y - L.y) });
// 4. Edit text from the row menu (the editor tree's Pixel row)
const newId = st[0].id;
facts.menu = await ev(`(async()=>{ const S=await import('/b-spline-gen/html/main/layer-stack.js'); return JSON.stringify({ editor: S.rowMenuEntries('height:${newId}'), sidebar: S.rowMenuEntries('height:${newId}', null, S.STACK_VIEWS.sidebar), oldRow: S.rowMenuEntries('height:${st[1].id}') }); })()`);
console.log('menu', facts.menu);
await ev(`(async()=>{ const S=await import('/b-spline-gen/html/main/layer-stack.js'); const row=document.querySelector('[data-stack-key="height:${newId}"]'); const r=row&&row.getBoundingClientRect(); await S.openRowMenu('height:${newId}', null, r ? { clientX: r.left + 40, clientY: r.top + 10 } : { clientX: 200, clientY: 200 }); await new Promise(r=>setTimeout(r,600)); return 1; })()`);
await shot('4a_row_menu_edit_text');
const picked = await ev(`(async()=>{ const it=[...document.querySelectorAll('.context-menu-item, [role="menuitem"], .ctx-item, button')].find((b)=>/Edit text/.test(b.textContent||'')); if(!it) return 'no item'; it.click(); await new Promise(r=>setTimeout(r,1200)); const i=document.getElementById('heightTextInput'); return i ? i.value : 'no input'; })()`);
facts.editFromMenu = picked; console.log('edit from menu', picked);
await shot('4b_edit_text_open');
await ev(`(()=>{ const i=document.getElementById('heightTextInput'); if(i){ i.select(); } return 1; })()`);
await send('Input.insertText', { text: 'Fred!' }); await sleep(300);
await shot('4c_edit_text_typed');
await key('Enter', 13); await sleep(2000);
st = await state(); facts.rebaked = st;
await shot('5_rebaked_same_layer');
// 6. a double-tap on it with the Text tool reopens it
const c = await client(st[0].pos.x, st[0].pos.y);
await tap(c.x, c.y); await sleep(120); await tap(c.x, c.y); await sleep(1200);
facts.doubleTap = await ev(`(()=>{ const i=document.getElementById('heightTextInput'); return i ? i.value : null; })()`);
await shot('6_double_tap_reopens');
await key('Escape', 27); await sleep(600);
facts.afterEscape = await state();
facts.errors = errors;
writeFileSync(`${OUT}/facts.json`, JSON.stringify(facts, null, 1));
ws.close();
try { process.kill(chrome.pid); } catch {}
process.exit(0);
