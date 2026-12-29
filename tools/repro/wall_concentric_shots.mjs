// Concentric wall (Fred approved the mock 2026-12-28, centre B): shots of the built app at 390 px (phone, touch) -- a 9 x 12
// portrait board, 1 in Red brick, Plain soldier frame, the Wall on Concentric, for the rectangle, T16, T1 and T6: the 2D
// editor, a corner and a centre close-up of it, and the 3D view; + the Wall pattern picker open.
// Usage: node tools/repro/wall_concentric_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8997', CDP = Number(process.argv[4] || 9597), SILLS = false;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `wall-concentric-chrome-${CDP}`);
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

};
const to2d = async () => { if (!(await ev('!!document.getElementById("brickGenerate")?.offsetParent'))) { await clickEl('viewMode_2d', 2500); await frameRegion(); } };
const BOARDS = [['rectangle', ''], ['T16', 'template_16'], ['T1', 'template_1'], ['T6', 'template_6']];
// the close-ups, in board inches (measured on the engine's lay at these settings): a corner of the rings, and the centre panel
// (T6: the fill the rings leave, its region at the rings' depth does not resolve past the tab)
const CLOSE = {
  rectangle: { corner: [0.3, 8.7, 3.3, 11.7], centre: [2.9, 3.3, 6.1, 8.7] },
  T16: { corner: [0.6, 8.9, 3.6, 11.9], centre: [2.4, 7.4, 6.6, 10.6] },
  T1: { corner: [0.3, 0.3, 3.3, 3.3], centre: [2.4, 2.4, 6.6, 9.6] },
  T6: { corner: [1.2, 2.0, 4.6, 5.4], centre: [2.6, 4.4, 6.4, 8.8] },
};
// board inches -> screen px, through the sketch layer's own transform
const toScreen = (box) => ev(`(()=>{ const n=window.svgEditor?._sketchLayer?.node; const m=n&&n.getScreenCTM(); if(!m) return null; const P=(x,y)=>[m.a*x+m.c*y+m.e, m.b*x+m.d*y+m.f];
  const [x0,y0,x1,y1]=${JSON.stringify(box)}; const a=P(x0,y0), b=P(x1,y1); return JSON.stringify([Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1])]); })()`);
const canvas3d = () => ev(`(()=>{ const c=[...document.querySelectorAll('canvas')].map((e)=>e.getBoundingClientRect()).filter((r)=>r.width>200&&r.height>100).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return c?JSON.stringify([c.left,c.top,c.width,c.height]):null; })()`);
const region = async (id) => { await ev(`(async()=>{ (${BP}).selectBrickRegion(${JSON.stringify(id)}); return 1; })()`); await sleep(900); };
const facts = {};
const layFacts = () => ev(`(async()=>{ const { P }=${ST}; const n=(k)=>document.querySelectorAll('[data-brick="'+k+'"]').length;
  return JSON.stringify({ pattern: P.brickSettings.pattern, preset: P.brickSettings.frameBandPreset, wall: n('wall'), frame: n('frame'), W: P.widthIn ?? null }); })()`);
// the wall's laid pieces on screen: their union box (the close-ups are clipped from it)
const wallBox = () => ev(`(()=>{ const r=[...document.querySelectorAll('[data-brick="wall"]')].map((n)=>n.getBoundingClientRect()).filter((b)=>b.width>0);
  if(!r.length) return null; return JSON.stringify({ x0:Math.min(...r.map(b=>b.left)), y0:Math.min(...r.map(b=>b.top)), x1:Math.max(...r.map(b=>b.right)), y1:Math.max(...r.map(b=>b.bottom)) }); })()`);
const clipShot = async (n, x, y, w, h, scale) => { const r = await send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: w, height: h, scale } }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await start(390, 844, true);
for (const [tag, tpl] of BOARDS) {
  await to2d();
  await setValue('widthIn', 9, 'change', 1500); await setValue('heightIn', 12, 'change', 1500);
  await setValue('editorFrameTemplate', tpl, 'change', 2500);
  await region('frame');
  await setValue('brickSize', 1, 'change', 1200);
  await clickEl('brickFramePreset_plain', 600);
  await clickEl('brickFrameOption_bands_1', 600); await clickEl('brickFrameOption_style_soldier', 600);
  await region('wall');
  await setValue('brickSize', 1, 'change', 1200);
  await clickEl('brickPattern_concentric', 1200);
  await lay();
  facts[tag] = JSON.parse(await layFacts());
  console.log(tag, JSON.stringify(facts[tag]));
  await shot(`${tag}_2d`);
  for (const which of ['corner', 'centre']) {
    const c = JSON.parse((await toScreen(CLOSE[tag][which])) || 'null');
    if (c) await clipShot(`${tag}_2d_${which}`, c[0], c[1], c[2], c[3], Math.min(4, 360 / c[2]));
  }
  if (tag === 'rectangle') { // the Wall pattern picker open, its Concentric tile
    console.log('picker', await ev(`(async()=>{ const t=document.getElementById('brickPatternTrigger'); if(!t) return 'MISSING'; t.click(); await new Promise(r=>setTimeout(r,900)); const b=document.getElementById('brickPattern_concentric'); b?.scrollIntoView({block:'center'}); await new Promise(r=>setTimeout(r,400)); const r=b?.getBoundingClientRect(); return JSON.stringify({ shown: !!b && b.getClientRects().length>0, w: Math.round(r?.width||0), h: Math.round(r?.height||0), active: b?.classList.contains('active'), title: b?.title }); })()`));
    await shot('picker_open');
    await ev(`(async()=>{ document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); document.body.click(); await new Promise(r=>setTimeout(r,500)); return 1; })()`);
  }
  await clickEl('editorApply', 3000); await settle();
  await clickEl('viewMode_3d', 3500); await settle();
  await shot(`${tag}_3d`);
  // seen from above (slightly tilted, so the relief reads), the 3D view's canvas enlarged
  await ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview; p._orbit.animateTo(0, 0.25); p._needsRender = true; await new Promise((r)=>setTimeout(r,2500)); return 1; })()`);
  const cv = JSON.parse((await canvas3d()) || 'null');
  if (cv) await clipShot(`${tag}_3d_top`, cv[0], cv[1], cv[2], cv[3], 2);
}
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
