// Fred 2026-12-25 (Anatomy as its own sidebar panel): the ANATOMY panel in the real app. Usage: node panelshots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. A fresh board (storage cleared, Math.random seeded).
// Phone 390x844 and iPad 1024x1366: Gaunt on Smooth Hills (groups open), Back (Spine), the Anatomical filter with Gaunt (its own
// sliders inside ANATOMY, none in the Edit Filter) and with None; a real-pointer drag of Chest Offset (P, rebuild, one undo step,
// Undo); the touch targets; a JSON report.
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
  await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'center'})`); await sleep(300);
  const r = await rectOf(sel); const x = r.x + r.w / 2, y = r.y + r.h / 2;
  if (mobile) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}
const AP = `(await import('/b-spline-gen/html/main/param-manager.js')).applyParam`;
const setP = async (k, v) => { await ev(`(async()=>{${AP}; (await import('/b-spline-gen/html/main/param-manager.js')).applyParam(${JSON.stringify(k)}, ${JSON.stringify(v)});})()`); };
const openPanel = async (cls) => ev(`(()=>{const b=document.getElementById('sidebarTab_surface'); const p=document.getElementById('sidebarBranch_surface'); if (b && p && p.hidden) b.click();
  const h=document.querySelector('.cad-sidebar .panel.${cls} > .panel-header'); if (h.classList.contains('collapsed')) window.togglePanel(h);})()`);
// the whole panel: the viewport made tall for the shot (same width, same pointer), then back
let VIEW = null;
const panelShot = async (name, sel) => {
  await send('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: 2600, deviceScaleFactor: 1, mobile: VIEW.mobile }); await sleep(700);
  await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'start'})`); await sleep(500);
  const r = await rectOf(sel); const vw = await ev('innerWidth');
  await shot(name, { x: 0, y: Math.max(0, r.y - 6), width: Math.min(vw, r.x + r.w + 12), height: r.h + 12 });
  await send('Emulation.setDeviceMetricsOverride', { width: VIEW.w, height: VIEW.h, deviceScaleFactor: 1, mobile: VIEW.mobile }); await sleep(500);
};
const labels = () => ev(`JSON.stringify([...document.querySelectorAll('.panel-anatomy [data-anatomy-group]')].filter(g=>!g.hidden).map(g=>[g.dataset.anatomyGroup,
  [...g.querySelectorAll('.cad-label, .tweak-row > span')].filter(l=>!l.closest('[hidden]')).map(l=>l.textContent)]))`).then(JSON.parse);
const editFilterRows = () => ev(`JSON.stringify({shown: getComputedStyle(document.getElementById('filterTweaksPanel')).display, rows: [...document.querySelectorAll('#filterTweaksBody .tweak-row > span')].map(s=>s.textContent)})`).then(JSON.parse);
const targets = () => ev(`JSON.stringify([...document.querySelectorAll('.panel-anatomy [data-anatomy-group] input')].filter(i=>!i.closest('[hidden]')).map(i=>{const r=i.getBoundingClientRect(); return [i.id||i.closest('[data-tweak-key]')?.dataset.tweakKey, i.type, Math.round(r.height)];}))`).then(JSON.parse);
const report = {};
for (const [tag, w, h, mobile] of [['phone-390x844', 390, 844, true], ['ipad-1024x1366', 1024, 1366, true]]) {
  console.log('pass', tag);
  await load(w, h, mobile);
  VIEW = { w, h, mobile };
  const r = report[tag] = {};
  await openPanel('panel-anatomy'); await sleep(400);
  await setP('noiseType', 'simplex'); await setP('seed', 1234); await setP('anatomy', 'gaunt'); await sleep(500); await settle();
  r.gaunt = { labels: await labels(), targets: await targets() };
  await panelShot(`${tag}_anatomy_gaunt_smoothhills`, '.cad-sidebar .panel.panel-anatomy');
  // a real-pointer drag of Chest Offset
  await ev(`document.getElementById('anatomyChestOffsetSlider').scrollIntoView({block:'center'})`); await sleep(400);
  const sr = await rectOf('#anatomyChestOffsetSlider');
  const g1 = await gen(), s1 = await heightsSum(), h1 = await ev(`(async()=>${HIST}.length)()`);
  await pointerDrag(sr.x + sr.w * 0.5, sr.x + sr.w * 0.2, sr.y + sr.h / 2, mobile);
  await sleep(600); await settle();
  r.drag = { P: await Pget(['anatomyChestOffset']), field: await ev(`document.getElementById('anatomyChestOffset').value`), rebuilt: (await gen()) > g1,
    heightsChanged: (await heightsSum()) !== s1, undoSteps: (await ev(`(async()=>${HIST}.length)()`)) - h1 };
  await shot(`${tag}_board_gaunt_chestoffset`);
  await ev(`document.getElementById('btnGlobalUndo').click()`); await sleep(600); await settle();
  r.afterUndo = { P: await Pget(['anatomyChestOffset']), field: await ev(`document.getElementById('anatomyChestOffset').value`) };
  await setP('anatomy', 'back'); await sleep(500); await settle();
  r.back = { labels: await labels() };
  await panelShot(`${tag}_anatomy_back_smoothhills`, '.cad-sidebar .panel.panel-anatomy');
  await setP('anatomy', 'gaunt'); await setP('noiseType', 'chest'); await ev(`(()=>{const s=document.getElementById('noiseType'); s.value='chest'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await sleep(500); await settle();
  r.chestGaunt = { labels: await labels(), editFilter: await editFilterRows(), targets: await targets() };
  await panelShot(`${tag}_anatomy_chest_gaunt`, '.cad-sidebar .panel.panel-anatomy');
  await openPanel('panel-filter'); await sleep(300);
  await ev(`(()=>{const e=document.querySelector('#filterTweaksPanel > .panel-header'); if (e.classList.contains('collapsed')) window.togglePanel(e);})()`);
  await panelShot(`${tag}_texture_chest`, '.cad-sidebar .panel.panel-filter');
  await setP('anatomy', 'none'); await sleep(500); await settle();
  r.chestNone = { labels: await labels() };
  await panelShot(`${tag}_anatomy_chest_none`, '.cad-sidebar .panel.panel-anatomy');
  console.log(tag, JSON.stringify(r));
}
report.errors = errors;
writeFileSync(`${OUT}/panel-report.json`, JSON.stringify(report, null, 2));
ws.close(); chrome.kill();
console.log('done');
