// HISTORIC (2026-12-25): Anatomy left the Edit Filter for its own panel -- the current shots are .evidence/anatomy-styles/panelshots.mjs
// Fred 2026-12-24 ("Can anatomy slider just be a new dropdown in each filter?", core/noise/anatomy.js): the Edit Filter's
// Anatomy rows in the real app. Usage: node tools/repro/anatomy_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. A fresh board (storage cleared, Math.random
// seeded). Desktop 1280x800 and phone 390x844: TERRAIN TEXTURE > Edit Filter open -- Anatomy None (no Amount row), then
// Gaunt picked (the Amount row; the board rebuilt), the Amount slider dragged with a REAL pointer (the board rebuilt, one undo
// step), the header Undo, then the section's header Reset (anatomy None again, the Amount back to its default). Shots of
// the box and of the 3D board with Gaunt on; a JSON report of every measure.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8977', CDP = Number(process.argv[4] || 9577);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `anatomy-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const HIST = `(await import('/b-spline-gen/html/core/history.js')).globalHistoryLog`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0) return; } };
// a digest of the built heights, to tell the board really changed
const heightsSum = () => ev(`(async()=>{const r=(${ST}).lastResult; const h=r&&r.heights; if(!h) return null; let s=0; for (let i=0;i<h.length;i+=7) s+=h[i]*((i%13)+1); return Math.round(s*1e4)/1e4;})()`);
const Pget = (keys) => ev(`(async()=>{const {P}=${ST}; return JSON.stringify(Object.fromEntries(${JSON.stringify(keys)}.map(k=>[k,P[k]])));})()`).then(JSON.parse);
async function load(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Emulation.setEmitTouchEventsForMouse', { enabled: !!mobile, configuration: mobile ? 'mobile' : 'desktop' });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(800);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
}
const rectOf = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const r=e.getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height});})()`).then((s) => s && JSON.parse(s));
async function pointerDrag(x0, x1, y, mobile) {
  if (mobile) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
    for (let k = 1; k <= 8; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * k) / 8, y }] }); await sleep(30); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y, button: 'left', clickCount: 1 });
    for (let k = 1; k <= 8; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + ((x1 - x0) * k) / 8, y, button: 'left', buttons: 1 }); await sleep(30); }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y, button: 'left', clickCount: 1 });
  }
}
async function tap(sel, mobile) {
  await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'center'})`); await sleep(300);
  const r = await rectOf(sel); const x = r.x + r.w / 2, y = r.y + r.h / 2;
  if (mobile) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}
const report = {};
for (const [tag, w, h, mobile] of [['phone-390x844', 390, 844, true], ['desktop-1280x800', 1280, 800, false]]) {
  console.log('pass', tag);
  await load(w, h, mobile);
  const r = report[tag] = {};
  // Surface tab, TERRAIN TEXTURE open, its Edit Filter box open
  await ev(`(()=>{const b=document.getElementById('sidebarTab_surface'); const p=document.getElementById('sidebarBranch_surface'); if (b && p && p.hidden) b.click();})()`); await sleep(400);
  await ev(`(()=>{const h=document.querySelector('.cad-sidebar .panel.panel-filter > .panel-header'); if (h.classList.contains('collapsed')) window.togglePanel(h);
    const e=document.querySelector('#filterTweaksPanel > .panel-header'); if (e.classList.contains('collapsed')) window.togglePanel(e);
    document.getElementById('filterTweaksPanel').scrollIntoView({block:'start'});})()`); await sleep(600);
  r.options = JSON.parse(await ev(`JSON.stringify([...document.getElementById('anatomy').options].map(o=>o.value+':'+o.textContent))`));
  r.none = { P: await Pget(['anatomy', 'anatomyAmount']), amountRowHidden: await ev(`document.querySelector('[data-anatomy-row="amount"]').hidden`), select: await rectOf('#anatomy') };
  await shot(`${tag}_editfilter_anatomy_none`);
  // pick Gaunt the way a pick does (the select's value + its 'change')
  const g0 = await gen(), s0 = await heightsSum(), h0 = await ev(`(async()=>${HIST}.length)()`);
  await ev(`(()=>{const s=document.getElementById('anatomy'); s.value='gaunt'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await sleep(500); await settle();
  r.gaunt = { P: await Pget(['anatomy', 'anatomyAmount']), amountRowHidden: await ev(`document.querySelector('[data-anatomy-row="amount"]').hidden`),
    rebuilt: (await gen()) > g0, heightsChanged: (await heightsSum()) !== s0, undoSteps: (await ev(`(async()=>${HIST}.length)()`)) - h0,
    slider: await rectOf('#anatomyAmountSlider') };
  await ev(`document.getElementById('filterTweaksPanel').scrollIntoView({block:'start'})`); await sleep(300);
  await shot(`${tag}_editfilter_anatomy_gaunt`);
  // drag the Amount slider with a real pointer, right to left
  await ev(`document.getElementById('anatomyAmountSlider').scrollIntoView({block:'center'})`); await sleep(400);
  const sr = await rectOf('#anatomyAmountSlider');
  const g1 = await gen(), s1 = await heightsSum(), h1 = await ev(`(async()=>${HIST}.length)()`);
  await pointerDrag(sr.x + sr.w * 0.6, sr.x + sr.w * 0.15, sr.y + sr.h / 2, mobile);
  await sleep(600); await settle();
  r.drag = { P: await Pget(['anatomyAmount']), field: await ev(`document.getElementById('anatomyAmount').value`), rebuilt: (await gen()) > g1,
    heightsChanged: (await heightsSum()) !== s1, undoSteps: (await ev(`(async()=>${HIST}.length)()`)) - h1,
    lastStep: await ev(`(async()=>{const l=${HIST}; return l.length ? l.at(-1).label : null;})()`) };
  // the header Undo: the Amount back
  await ev(`document.getElementById('btnGlobalUndo').click()`); await sleep(600); await settle();
  r.afterUndo = await Pget(['anatomy', 'anatomyAmount']);
  // the 3D board with Gaunt on (the amount after the undo)
  await shot(`${tag}_board_gaunt`);
  // TERRAIN TEXTURE's header Reset (a real tap)
  const g2 = await gen();
  await tap('.cad-sidebar .panel.panel-filter > .panel-header > .panel-reset', mobile);
  await sleep(600); await settle();
  r.reset = { P: await Pget(['anatomy', 'anatomyAmount']), select: await ev(`document.getElementById('anatomy').value`),
    amountRowHidden: await ev(`document.querySelector('[data-anatomy-row="amount"]').hidden`), rebuilt: (await gen()) > g2 };
  console.log(tag, JSON.stringify(r));
}
report.errors = errors;
writeFileSync(`${OUT}/anatomy-report.json`, JSON.stringify(report, null, 2));
ws.close(); chrome.kill();
console.log('done');
