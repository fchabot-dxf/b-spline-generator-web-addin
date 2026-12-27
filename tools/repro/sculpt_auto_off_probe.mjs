// Sculpt auto-off on touch devices (2026-12-27): turns a Sculpt tool on, then does each "leave the panel" action with REAL touch taps
// (CDP Input.dispatchTouchEvent) and reports whether Sculpt turned off. iPad portrait 820x1180 and phone 390x844, Easy and Full.
// Usage: node tools/repro/sculpt_auto_off_probe.mjs <outdir> [http port] [cdp port]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || 'shots/sculpt-auto-off'), HP = process.argv[3] || '8991', CDP = Number(process.argv[4] || 9591);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `sculpt-auto-off-${CDP}`);
mkdirSync(OUT, { recursive: true }); rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const stop = () => { try { chrome.kill(); } catch {} try { server.kill(); } catch {} };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0) return; } };
async function load(w, h) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
}
const tap = async (x, y) => {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(500);
};
// tap the centre of the first element matching `sel` that is on screen (scrolls it into view first)
const tapSel = async (sel) => {
  const p = await ev(`(()=>{ const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.getClientRects().length); if(!e) return null; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2}); })()`);
  if (!p) return false; await sleep(150);
  const q = await ev(`(()=>{ const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.getClientRects().length); const r=e.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2}); })()`);
  const { x, y } = JSON.parse(q); await tap(x, y); return true;
};
const P = (k) => ev(`(async()=>(${ST}).P.${k})()`);
const active = () => P('activeSculptLayer');
const hint = () => ev(`document.getElementById('previewHint')?.textContent`);
const toolActive = () => ev(`document.getElementById('btnToolTopDraw')?.classList.contains('active')`);
const tierSet = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}).click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const closeEditor = () => ev(`(async()=>{ if (document.getElementById('svgEditorModal')?.style.display !== 'none') { document.getElementById('editorApply')?.click(); await new Promise(r=>setTimeout(r,1500)); } return 1; })()`);
// bring the Sculpt Top panel on screen and turn the Draw tool on by a real tap
async function sculptOn(tier) {
  await closeEditor();
  await ev(`(async()=>{ const V=await import('/b-spline-gen/html/main/easy-view.js'); const S=await import('/b-spline-gen/html/main/sidebar-tabs.js');
    if (${JSON.stringify(tier)}==='easy') V.openEasySection('panel-sculpt-top'); else await S.revealSidebarSection('panel-sculpt-top');
    const b=document.querySelector('.panel-sculpt-top > .panel-body'); if (b && b.classList.contains('hidden')) b.classList.remove('hidden'); await new Promise(r=>setTimeout(r,700)); return 1; })()`);
  if (await active() !== 'top') await tapSel('#btnToolTopDraw');
  await sleep(500);
  return await active() === 'top';
}
// where the empty background beside the board is: a corner of the 3D canvas that isOnSculptBoard() says is off the board
const FAR = `(()=>{ const cv=window.__preview._canvas, r=cv.getBoundingClientRect(); const pts=[[8,8],[r.width-8,8],[8,r.height-8],[r.width-8,r.height-8]];
  for (const [dx,dy] of pts){ const x=r.left+dx,y=r.top+dy; if (!window.__preview.isOnSculptBoard || !window.__preview.isOnSculptBoard(x,y)) return JSON.stringify({x,y}); } return null; })()`;
const SCEN = [
  ['fold-panel', async () => tapSel('.panel-sculpt-top > .panel-header')],
  ['switch-tab', async (tier) => tier === 'easy' ? tapSel('#easyTabs .easy-tab:not(.active):not([aria-selected="true"])') : tapSel('.sidebar-branch-head')],
  ['open-editor', async () => tapSel('#viewMode_2d')],
  ['tap-beside-board', async () => { const p = await ev(FAR); if (!p) return false; const { x, y } = JSON.parse(p); await tap(x, y); return true; }],
  // new rule (step 2): a tap on a control outside the Sculpt panel
  ['outside-setting', async (tier) => tier === 'easy' ? tapSel('#uiTierToggle button:not(.active)') : tapSel('.cad-sidebar .panel:not(.panel-sculpt-top):not(.panel-sculpt-bot) > .panel-header')],
  // must stay ON
  ['inside-tool-button', async () => tapSel('#btnToolTopSmooth')],
  ['stroke-on-board', async () => { const p = await ev(`(()=>{ const cv=window.__preview._canvas, r=cv.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2}); })()`); const { x, y } = JSON.parse(p);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60);
    for (let i = 1; i <= 5; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + i * 12, y }] }); await sleep(30); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(500); return true; }],
];
const report = [];
for (const [w, h] of [[820, 1180], [390, 844]]) {
  await load(w, h);
  for (const tier of ['easy', 'full']) {
    await tierSet(tier);
    for (const [name, run] of SCEN) {
      const on = await sculptOn(tier);
      if (name === 'inside-tool-button') { await sculptOn(tier); }
      const before = await shot(`${w}-${tier}-${name}-0-on`) ?? null;
      const did = await run(tier);
      await sleep(400);
      const after = await active();
      const row = { viewport: `${w}x${h}`, tier, scenario: name, wasOn: on, tapped: did, activeAfter: after, toolBtnActive: await toolActive(), hint: await hint() };
      report.push(row); console.log(JSON.stringify(row));
      await shot(`${w}-${tier}-${name}-1-after`);
      await closeEditor();
    }
  }
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
stop(); process.exit(0);
