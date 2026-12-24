// Fred 2026-12-23 ("a reset per panel, in the panel header", main/panel-reset.js): shots + measures in the real app.
// Usage: node tools/repro/panel_reset_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. A fresh board (storage cleared, Math.random
// seeded). Desktop 1280x800 and phone 390x844: the section headers with their Reset (folded, then open); one before / after
// pair (TERRAIN SHAPE changed, then its header Reset); the header Undo afterwards; the reset keys per section; touch sizes.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8966', CDP = Number(process.argv[4] || 9566), ONLY = process.argv[5] || null; // ONLY: 'desktop' / 'phone' / 'frame'
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `panel-reset-chrome-${CDP}`); // the Chrome profile stays out of the evidence folder
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { console.log('dialog', m.params.type); ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const settle = async () => {
  for (let i = 0; i < 60; i++) {
    const a = await ev(`(async()=>(${ST}).lastResultGeneration)()`); await sleep(1200);
    const b = await ev(`(async()=>(${ST}).lastResultGeneration)()`);
    if (a === b && i > 0) return; }
};
const setNum = (idv, v) => ev(`(()=>{const s=document.getElementById('${idv}'); s.value='${v}'; s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
async function load(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Emulation.setEmitTouchEventsForMouse', { enabled: !!mobile, configuration: mobile ? 'mobile' : 'desktop' });
  // a fresh board: off the page first (its unload would save the session again), then the origin's storage cleared
  await send('Page.navigate', { url: 'about:blank' }); await sleep(800);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
}
const P = (keys) => ev(`(async()=>{const {P}=${ST}; return JSON.stringify(Object.fromEntries(${JSON.stringify(keys)}.map(k=>[k,P[k]])));})()`);
const foldAll = () => ev(`(()=>{for (const h of document.querySelectorAll('.cad-sidebar .cad-sidebar-sections > * .panel > .panel-header')) if (!h.classList.contains('collapsed')) window.togglePanel(h);})()`);
const openPanel = (cls) => ev(`(()=>{const h=document.querySelector('.cad-sidebar .panel.${cls} > .panel-header'); if (h.classList.contains('collapsed')) window.togglePanel(h); h.scrollIntoView({block:'start'});})()`);
// a REAL pointer tap on the panel's Reset (CDP input at its centre), so what the page does on a tap is what is measured
const tapReset = async (cls, mobile) => {
  const c = JSON.parse(await ev(`(()=>{const b=document.querySelector('.cad-sidebar .panel.${cls} > .panel-header > .panel-reset'); b.scrollIntoView({block:'center'}); const r=b.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2});})()`));
  await sleep(300);
  const c2 = JSON.parse(await ev(`(()=>{const r=document.querySelector('.cad-sidebar .panel.${cls} > .panel-header > .panel-reset').getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2});})()`));
  if (mobile) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c2.x, y: c2.y }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: c2.x, y: c2.y, button: 'left', clickCount: 1 });
  }
  return c || c2;
};
const report = {};
for (const [tag, w, h, mobile] of [['desktop-1280x800', 1280, 800, false], ['phone-390x844', 390, 844, true]]) {
  if (ONLY && (ONLY === 'frame' || !tag.startsWith(ONLY))) continue;
  console.log('pass', tag);
  await load(w, h, mobile);
  const r = report[tag] = {};
  // which sections carry a Reset, and the keys each puts back (derived in the page, from its own controls)
  r.sections = JSON.parse(await ev(`(async()=>{const m=await import('/b-spline-gen/html/main/panel-reset.js');
    return JSON.stringify([...document.querySelectorAll('.cad-sidebar .cad-sidebar-sections .panel')].filter(p=>[...p.classList].some(c=>c.startsWith('panel-')&&c!=='panel-body'&&c!=='panel-header')).map(p=>{
      const key=[...p.classList].find(c=>c.startsWith('panel-')&&c!=='panel-body'&&c!=='panel-header'); const b=p.querySelector(':scope > .panel-header > .panel-reset');
      const rr=b&&b.getBoundingClientRect();
      return {key, reset:!!b, title:b&&b.title, beforePin: !!b && !!b.nextElementSibling && b.nextElementSibling.classList.contains('panel-pin'), size: b ? [Math.round(rr.width), Math.round(rr.height)] : null, keys: m.panelResetKeys(p)};
    }));})()`));
  console.log(tag, JSON.stringify(r.sections.map(s => [s.key, s.reset, s.size, s.keys.length])));
  // headers folded
  await foldAll(); await sleep(500);
  await ev(`(()=>{const s=document.querySelector('.cad-sidebar'); s.scrollTop=0; const p=document.getElementById('sidebarBranch_output'); const b=document.getElementById('sidebarTab_output'); if (p && p.hidden) b.click();})()`); await sleep(500);
  await shot(`${tag}_headers_folded`);
  // TERRAIN SHAPE open, changed (shape + mirror), the before shot
  await openPanel('panel-skeleton'); await sleep(500);
  await setNum('macroScale', '2.4'); await setNum('peakShape', '4.5'); await ev(`(()=>{const s=document.getElementById('symmetry'); s.value='none'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await setNum('detailStrength', '0.9'); // TERRAIN TEXTURE: another section's change, must stay
  await settle(); await openPanel('panel-skeleton'); await sleep(600);
  r.before = JSON.parse(await P(['macroScale', 'peakShape', 'symmetry', 'detailStrength']));
  r.foldedBefore = await ev(`document.querySelector('.panel.panel-skeleton > .panel-header').classList.contains('collapsed')`);
  const histBefore = await ev(`(async()=>(await import('/b-spline-gen/html/core/history.js')).globalHistoryLog.length)()`);
  await shot(`${tag}_shape_open_before_reset`);
  console.log('tap'); await tapReset('panel-skeleton', mobile); await sleep(700); await settle();
  await openPanel('panel-skeleton'); await sleep(400);
  r.after = JSON.parse(await P(['macroScale', 'peakShape', 'symmetry', 'detailStrength']));
  r.foldedAfter = await ev(`document.querySelector('.panel.panel-skeleton > .panel-header').classList.contains('collapsed')`);
  r.fields = await ev(`JSON.stringify(['macroScale','peakShape','symmetry'].map(i=>document.getElementById(i).value))`);
  r.historySteps = (await ev(`(async()=>(await import('/b-spline-gen/html/core/history.js')).globalHistoryLog.length)()`)) - histBefore;
  r.lastStep = await ev(`(async()=>(await import('/b-spline-gen/html/core/history.js')).globalHistoryLog.at(-1).label)()`);
  await shot(`${tag}_shape_open_after_reset`);
  // the header Undo: every reset value back
  await ev(`document.getElementById('btnGlobalUndo').click()`); await sleep(600); await settle();
  r.afterUndo = JSON.parse(await P(['macroScale', 'peakShape', 'symmetry', 'detailStrength']));
  await openPanel('panel-skeleton'); await sleep(400);
  await shot(`${tag}_shape_after_undo`);
  // the Stock panel open (its Reset beside the pin), the sidebar scrolled back to its top
  await foldAll(); await sleep(300);
  await ev(`(()=>{const h=document.querySelector('.cad-sidebar .panel.panel-stock > .panel-header'); if (h.classList.contains('collapsed')) window.togglePanel(h);
    let sc=h.parentElement; while (sc && !(sc.scrollHeight>sc.clientHeight && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc=sc.parentElement; (sc||document.scrollingElement).scrollTop=0;})()`); await sleep(600);
  await shot(`${tag}_stock_open`);
  console.log(tag, JSON.stringify({ before: r.before, after: r.after, afterUndo: r.afterUndo, fields: r.fields, folded: [r.foldedBefore, r.foldedAfter], steps: r.historySteps, last: r.lastStep }));
}
// the Wood frame (Fred 2026-12-23, option B), phone: thickness + wood changed, then the header Reset -- the template stays,
// its params and wood go back to a fresh pick of it
if (!ONLY || ONLY === 'phone' || ONLY === 'frame') {
  await load(390, 844, true);
  const r = report['phone-390x844-frame'] = {};
  const FR = `(async()=>{const m=await import('/b-spline-gen/html/core/frame-record.js'); const f=m.getFrameRecord(); return JSON.stringify({t:f.templateId, thick:m.frameParam(m.FRAME_DEFS,f,'frame_thickness'), wood:f.appearance, z:f.frameBottomZ});})()`;
  r.fresh = JSON.parse(await ev(FR));
  await foldAll(); await openPanel('panel-frame'); await sleep(500);
  await setNum('frameThickness', '1.5');
  await ev(`(()=>{const s=document.getElementById('frameAppearance'); const o=[...s.options].map(x=>x.value).find(v=>v!==s.value); s.value=o; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await sleep(800); await settle();
  r.before = JSON.parse(await ev(FR));
  await openPanel('panel-frame'); await sleep(500);
  await shot('phone-390x844_frame_before_reset');
  await tapReset('panel-frame', true); await sleep(900); await settle();
  r.after = JSON.parse(await ev(FR));
  await openPanel('panel-frame'); await sleep(500);
  await shot('phone-390x844_frame_after_reset');
  console.log('frame', JSON.stringify(r));
}
report.errors = errors;
writeFileSync(`${OUT}/measure${ONLY ? '-' + ONLY : ''}.json`, JSON.stringify(report, null, 2));
ws.close(); process.kill(chrome.pid);
