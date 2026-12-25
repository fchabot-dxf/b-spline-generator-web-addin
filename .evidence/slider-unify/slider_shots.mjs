// Fred 2026-12-25 ("Can we make sliders handle bigger? And I also have 2 types of slider here, should be one only"): the
// Edit Filter's tweak rows next to the Anatomy Amount row, and a paired-slider panel, in the real app.
// Usage: node slider_shots.mjs <outdir> <tag> <http port> <cdp port>   (serve.py serving bspline-frame-builder/ on <http port>)
// iPad portrait 1024x1366 + phone 390x844 (touch = pointer: coarse) and desktop 1280x800 (fine): TERRAIN TEXTURE > Edit Filter
// open, Anatomy Gaunt, the default Simplex filter's tweak rows; then TERRAIN SHAPE's Offset X | Offset Y pair. A JSON of sizes.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), TAG = process.argv[3], HP = process.argv[4] || '8981', CDP = Number(process.argv[5] || 9581);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `slider-unify-chrome-${CDP}`);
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
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${TAG}_${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 40; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0) return; } };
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
// every visible range in a container: box, class, thumb size (the pseudo-element's computed size)
const measure = (sel) => ev(`(()=>{const root=document.querySelector(${JSON.stringify(sel)}); return JSON.stringify([...root.querySelectorAll('input[type=range]')].filter(e=>e.offsetParent).map(e=>{const r=e.getBoundingClientRect(); const row=e.parentElement.getBoundingClientRect(); const t=getComputedStyle(e,'::-webkit-slider-thumb');
  return {id:e.id||e.closest('[data-tweak-key]')?.dataset.tweakKey, cls:e.className, x:Math.round(r.left), w:Math.round(r.width), h:Math.round(r.height), rowRight:Math.round(row.right), thumbVar:getComputedStyle(e).getPropertyValue('--cad-slider-thumb'), hit: document.elementFromPoint(r.left+r.width/2, r.top+r.height/2)===e, appearance:getComputedStyle(e).appearance};}));})()`).then(JSON.parse);
const report = { tag: TAG };
for (const [vp, w, h, mobile] of [['ipad-1024x1366', 1024, 1366, true], ['phone-390x844', 390, 844, true], ['desktop-1280x800', 1280, 800, false]]) {
  console.log('pass', vp);
  await load(w, h, mobile);
  const r = report[vp] = { coarse: await ev(`matchMedia('(pointer: coarse)').matches`), sidebarW: await ev(`Math.round(document.querySelector('.cad-sidebar').getBoundingClientRect().width)`) };
  await ev(`(()=>{const b=document.getElementById('sidebarTab_surface'); const p=document.getElementById('sidebarBranch_surface'); if (b && p && p.hidden) b.click();})()`); await sleep(400);
  await ev(`(()=>{const h=document.querySelector('.cad-sidebar .panel.panel-filter > .panel-header'); if (h.classList.contains('collapsed')) window.togglePanel(h);
    const e=document.querySelector('#filterTweaksPanel > .panel-header'); if (e.classList.contains('collapsed')) window.togglePanel(e);})()`); await sleep(500);
  r.noiseType = await ev(`(async()=>(${ST}).P.noiseType)()`);
  await ev(`(()=>{const s=document.getElementById('anatomy'); s.value='gaunt'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await sleep(500); await settle();
  await ev(`document.getElementById('anatomy').scrollIntoView({block:'center'})`); await sleep(400);
  r.editFilter = await measure('#filterTweaksPanel');
  await shot(`${vp}_editfilter`);
  // TERRAIN SHAPE's paired Offset X | Offset Y
  await ev(`(()=>{const h=document.querySelector('.cad-sidebar .panel.panel-skeleton > .panel-header'); if (h.classList.contains('collapsed')) window.togglePanel(h);})()`); await sleep(500);
  await ev(`document.getElementById('symOffsetXSlider').closest('.cad-paired-steppers').scrollIntoView({block:'center'})`); await sleep(400);
  r.paired = await measure('.cad-sidebar .panel.panel-skeleton');
  r.pairedFits = await ev(`(()=>{const row=document.getElementById('symOffsetYSlider').closest('.cad-paired-steppers'); const body=row.closest('.panel-body').getBoundingClientRect(); const last=document.getElementById('symOffsetY').getBoundingClientRect(); return JSON.stringify({bodyRight:Math.round(body.right), readoutRight:Math.round(last.right), fits: last.right <= body.right + 0.5});})()`).then(JSON.parse);
  await shot(`${vp}_paired`);
  console.log(vp, JSON.stringify(r));
}
report.errors = errors;
writeFileSync(`${OUT}/${TAG}_report.json`, JSON.stringify(report, null, 2));
ws.close(); chrome.kill();
console.log('done');
