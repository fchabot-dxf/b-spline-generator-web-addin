// FILTER TERRAIN + SHAPE AMOUNT (2026-12-28): shots of the built app's two rows at 390 px (touch) and on the desktop, and a
// report of their touch targets, the panel's width and what a slider move does (the stored amount, the rebuild).
// Usage: node tools/repro/filter_terrain_shots.mjs <outdir> [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py), headless Chrome, fresh storage, Math.random seeded.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || 'shots/filter-terrain'), HP = process.argv[3] || '8991', CDP = Number(process.argv[4] || 9591);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = mkdtempSync(path.join(os.tmpdir(), 'filter-terrain-shots-')); // a fresh profile every run
mkdirSync(OUT, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const killPid = (pid) => { if (pid) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); };
let stopped = false;
const stop = () => { if (stopped) return; stopped = true; killPid(chrome.pid); killPid(server.pid); }; // only the PIDs started here
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); // the leave-page prompt a real tap arms
  else if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { errors.push('eval: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).split('\n')[0]); return undefined; } return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0) return; } };
async function load(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
}
const V = `await import('/b-spline-gen/html/main/easy-view.js')`;
// Easy: the section's sheet; Full: the section revealed in the sidebar (main/sidebar-tabs.js) with its panel body open
const openSection = (k) => ev(`(async()=>{ if (document.body.dataset.uiTier === 'easy') (${V}).openEasySection(${JSON.stringify(k)});
  else { await (await import('/b-spline-gen/html/main/sidebar-tabs.js')).revealSidebarSection(${JSON.stringify(k)});
    const h = document.querySelector('.cad-sidebar .' + ${JSON.stringify(k)} + ' > .panel-header'); if (h && h.classList.contains('collapsed')) h.click(); }
  await new Promise(r=>setTimeout(r,500)); return 1; })()`);
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}).click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const pickFilter = (f) => ev(`(async()=>{ const s=document.getElementById('noiseType'); s.value=${JSON.stringify(f)}; s.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,300)); return s.value; })()`);
// the row as it is on screen: its label, value, each control's box (touch target), whether it is inside the sidebar's width
const ROW = (sel) => `JSON.stringify((()=>{ const row=document.querySelector(${JSON.stringify(sel)}); if(!row||!row.getClientRects().length) return null;
  const box=(e)=>{ const b=e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), left: Math.round(b.left), right: Math.round(b.right) }; };
  const side=document.querySelector('.cad-sidebar').getBoundingClientRect();
  return { label: (row.querySelector('span, label')||row).textContent.replace(/\\s+/g,' ').trim().slice(0,60), value: row.querySelector('input[type=number]')?.value, slider: row.querySelector('input[type=range]')?.value,
    controls: [...row.querySelectorAll('input, button')].filter(e=>e.getClientRects().length).map(e=>({ what: e.type==='range'?'slider':e.type==='number'?'number':(e.className||e.textContent.trim()), ...box(e) })),
    row: box(row), sidebar: { left: Math.round(side.left), right: Math.round(side.right) }, pageScrollW: document.documentElement.scrollWidth, innerW: innerWidth }; })())`;
// a real slider move: set the range and fire the events a drag fires; -> the stored amount, the rebuild's time, the long tasks seen
const drag = (sel, value) => ev(`(async()=>{ const st=${ST}; const r=document.querySelector(${JSON.stringify(sel + ' input[type=range]')}); if(!r) return null;
  const long=[]; const po=new PerformanceObserver((l)=>{ for (const e of l.getEntries()) long.push(Math.round(e.duration)); }); po.observe({ entryTypes: ['longtask'] });
  let cardSeen=false; const card=()=>{ const c=document.querySelector('.loading-card, #loadingCard, .cad-loading'); return !!(c && c.getClientRects().length); };
  const g0=st.lastResultGeneration, t0=performance.now();
  r.value=${JSON.stringify(String(value))}; r.dispatchEvent(new Event('input',{bubbles:true})); r.dispatchEvent(new Event('change',{bubbles:true}));
  let ms=null; for (let i=0;i<400;i++){ await new Promise(q=>requestAnimationFrame(q)); cardSeen = cardSeen || card(); if (st.lastResultGeneration!==g0){ ms=Math.round(performance.now()-t0); break; } }
  await new Promise(q=>setTimeout(q,400)); po.disconnect();
  return JSON.stringify({ noiseType: st.P.noiseType, filterTweaks: st.P.filterTweaks[st.P.noiseType] || null, shapeAmount: st.P.shapeAmount, rebuildMs: ms, longTasksMs: long, loadingCardSeen: cardSeen }); })()`);
const FT = '#filterTerrainBody .tweak-row', SA = '[data-shape-flat-row="shapeAmount"]';
const report = { errors };
for (const [tag, w, h, mobile] of [['phone', 390, 844, true], ['desktop', 1280, 800, false]]) {
  await load(w, h, mobile);
  const R = report[tag] = { tier: await ev('document.body.dataset.uiTier') };
  for (const t of ['easy', 'full']) {
    await tier(t);
    await openSection('panel-filter'); await sleep(400);
    await pickFilter('moon'); await settle();
    R[`${t}_moon_row`] = JSON.parse(await ev(ROW(FT)) || 'null');
    await ev(`(()=>{ document.querySelector(${JSON.stringify(FT)})?.scrollIntoView({ block: 'center' }); return 1; })()`); await sleep(300);
    await shot(`${tag}_${t}_texture-moon`);
    R[`${t}_moon_drag_0.4`] = JSON.parse(await drag(FT, 0.4) || 'null'); await settle();
    await shot(`${tag}_${t}_texture-moon-0.4`);
    await pickFilter('stone'); await settle();
    R[`${t}_stone_row`] = JSON.parse(await ev(ROW(FT)) || 'null');
    // a real tap on the row's + (CDP mouse input at the button's centre): the amount steps by 0.05 and stays the filter's own
    R[`${t}_stone_plus`] = await (async () => {
      await ev(`(()=>{ document.querySelector(${JSON.stringify(FT)})?.scrollIntoView({ block: 'center' }); return 1; })()`); await sleep(300);
      const b = JSON.parse(await ev(`JSON.stringify((()=>{ const bs=[...document.querySelectorAll(${JSON.stringify(FT + ' .cad-stepper button')})]; const e=bs[bs.length-1]; if(!e) return null; const r=e.getBoundingClientRect(); return { x:r.left+r.width/2, y:r.top+r.height/2, n:bs.length }; })())`) || 'null');
      if (!b) return { buttons: 0 };
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: b.x, y: b.y, button: 'left', clickCount: 1 });
      await sleep(500);
      return { buttons: b.n, after: JSON.parse(await ev(`(async()=>JSON.stringify((${ST}).P.filterTweaks.stone || null))()`)), box: await ev(`document.querySelector(${JSON.stringify(FT + ' input[type=number]')}).value`) };
    })();
    await settle();
    R[`${t}_stone_drag_1`] = JSON.parse(await drag(FT, 1) || 'null'); await settle();
    await ev(`(()=>{ document.querySelector(${JSON.stringify(FT)})?.scrollIntoView({ block: 'center' }); return 1; })()`); await sleep(300);
    await shot(`${tag}_${t}_texture-stone-1`);
    await openSection('panel-skeleton'); await sleep(400);
    R[`${t}_shape_row`] = JSON.parse(await ev(ROW(SA)) || 'null');
    R[`${t}_shape_drag_0.5`] = JSON.parse(await drag(SA, 0.5) || 'null'); await settle();
    await ev(`(()=>{ document.querySelector(${JSON.stringify(SA)})?.scrollIntoView({ block: 'center' }); return 1; })()`); await sleep(300);
    await shot(`${tag}_${t}_shape-0.5`);
    // back to the defaults for the next round: the filter's Reset all, Shape Amount 1
    await ev(`(async()=>{ document.getElementById('filterTweaksReset')?.click(); await new Promise(r=>setTimeout(r,300)); return 1; })()`);
    R[`${t}_shape_back`] = JSON.parse(await drag(SA, 1) || 'null'); await settle();
    R[`${t}_after_reset`] = await ev(`(async()=>JSON.stringify((${ST}).P.filterTweaks))()`);
  }
}
writeFileSync(`${OUT}/filter-terrain-report.json`, JSON.stringify(report, null, 2));
ws.close(); stop();
console.log('done', errors.length, 'page errors', errors.slice(0, 5).join(' | '));
process.exit(0);
