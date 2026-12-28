// Bricks audit 2 fixes (2026-12-28): before / after shots + facts at one width, headless Chrome (installed; no window), a fresh
// board (Math.random seeded 12345), Bricks added from the editor's '+ Add feature' (editor scenes) or the main app's (main scenes).
// Usage: node tools/repro/bricks_audit_fixes_shots.mjs <outdir> <http port> <cdp port> <tag> <W> <H> [scenes]
//   scenes (comma list, default all): bar (the Brick stroke's bar row), groutcut (the Grout cut armed), arch (the Frame's Set row
//   on the Arch preset), sits (the main card's Wall sits row), same (a tap on the lit Wall sits choice: does a rebuild run?)
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Kills only the Chrome it started.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8977', CDP = Number(process.argv[4] || 9677), TAG = process.argv[5] || 'shot';
const W = Number(process.argv[6] || 820), H = Number(process.argv[7] || 1180), SCENES = (process.argv[8] || 'bar,groutcut,arch,sits,same').split(',');
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `bricks-audit-fixes-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { chrome.kill(); } catch {} });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); else if (m.method === 'Runtime.exceptionThrown') console.log('EXC', m.params.exceptionDetails.exception?.description?.split('\n')[0]); });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); const f = path.join(OUT, `${TAG}_${W}_${n}.png`); writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
const facts = {};
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()' });
const touch = W < 1024;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: touch });
if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const gen = () => ev(`(async()=>(await import('/b-spline-gen/html/core/state.js')).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0 && a > 0) return; } };
const clickEl = async (elId, wait = 1200) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
const rectOf = async (sel) => JSON.parse(await ev(`(()=>{ const b=document.querySelector(${JSON.stringify(sel)}); if(!b) return 'null'; const r=b.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width/2, y: r.top + r.height/2, l: r.left, t: r.top, w: r.width, h: r.height }); })()`));
const tapAt = async (p) => {
  if (touch) { const tp = { x: p.x, y: p.y, radiusX: 4, radiusY: 4, force: 1, id: 1 }; await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp] }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 }); }
};
const fresh = async () => {
  await send('Page.navigate', { url: 'about:blank' }); await sleep(400);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
};
const topBand = { x: 0, y: 0, width: W, height: touch && W < 768 ? 160 : 110 };
const BAR = `(()=>{ const g=document.getElementById('editorToolBarGroup'), r=(e)=>{ const b=e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; };
  const chip=document.querySelector('#brickBrushPresetRow .icon-select-button');
  return JSON.stringify({ bar: r(g), rowWidth: g.scrollWidth, barWidth: g.clientWidth, fits: g.scrollWidth <= g.clientWidth + 1, scrollsSideways: g.scrollWidth > g.clientWidth + 1,
    presetChip: chip ? { text: chip.textContent.trim(), w: Math.round(chip.clientWidth), textW: chip.scrollWidth } : null,
    stripes: [...document.querySelectorAll('#brickBrushStripesRow button')].filter(b=>b.getBoundingClientRect().width>0).map((b)=>b.id || b.className).length,
    grid: r(document.getElementById('editorGridGroup')) }); })()`;

const editorScenes = SCENES.filter((s) => ['bar', 'groutcut', 'arch'].includes(s));
if (editorScenes.length) {
  await fresh();
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 5000); await settle();
  const rowId = await ev(`(()=>{ const e=[...document.querySelectorAll('[id^="edStackRow_bricks__"]')].find(x=>/strokes/i.test(x.textContent)); return e ? e.id : null; })()`);
  if (rowId) await clickEl(rowId, 1500);
  if (SCENES.includes('bar')) {
    await clickEl('brickTool_brush', 1500);
    facts.bar = JSON.parse(await ev(BAR));
    await shot('1_strokes_bar', topBand); await shot('1_strokes_full');
  }
  if (SCENES.includes('groutcut')) {
    await clickEl('brickTool_groutCut', 1500);
    facts.groutcut = JSON.parse(await ev(`(()=>{ const out=[]; for (const e of document.querySelectorAll('#brickToolHint, .tool-bar-note')) { const b=e.getBoundingClientRect(); const top=document.elementFromPoint(Math.min(innerWidth-1, b.left+b.width/2), Math.min(innerHeight-1, b.top+Math.min(8, b.height/2)));
      out.push({ el: e.id || e.className, text: e.textContent.trim().slice(0, 40), shown: b.height > 0 && getComputedStyle(e).display !== 'none', onScreen: b.top >= 0 && b.bottom <= innerHeight, uncovered: !!top && (e === top || e.contains(top)) }); } return JSON.stringify(out); })()`));
    await shot('2_groutcut_bar', topBand); await shot('2_groutcut_full');
  }
  if (SCENES.includes('arch')) {
    await ev(`(async()=>{ (await import('/b-spline-gen/html/main/brick-panel.js')).selectBrickRegion('frame'); return 1; })()`); await sleep(1000);
    await ev(`(async()=>{ (await import('/b-spline-gen/html/main/brick-panel.js')).setFrameBandPreset('arch_keystone'); return 1; })()`); await settle(); await sleep(800);
    facts.arch = JSON.parse(await ev(`(()=>JSON.stringify([...document.querySelectorAll('#brickSetRow button')].filter(b=>b.style.display!=='none').map((b)=>({ id: b.id, text: b.textContent.trim(), active: b.classList.contains('active'), disabled: b.disabled, title: b.title }))))()`));
    await ev(`document.getElementById('brickSetRow')?.scrollIntoView({ block: 'center' })`); await sleep(600);
    const r = await rectOf('#brickSetRow');
    if (r) await shot('3_arch_setrow', { x: Math.max(0, r.l - 40), y: Math.max(0, r.t - 60), width: Math.min(W - Math.max(0, r.l - 40), r.w + 80), height: r.h + 120 });
  }
}
const mainScenes = SCENES.filter((s) => ['sits', 'same'].includes(s));
if (mainScenes.length) {
  await fresh();
  await clickEl('uiTierFull', 1500); await clickEl('layerStackAddBtn', 600); await clickEl('layerStackAdd_brick', 5000); await settle(); await sleep(1200);
  await ev(`document.getElementById('brickTopModeToggle')?.scrollIntoView({ block: 'center' })`); await sleep(500);
  if (SCENES.includes('sits')) {
    facts.sits = JSON.parse(await ev(`(()=>JSON.stringify([...document.querySelectorAll('#brickTopModeToggle button')].map((b)=>{ const s=b.querySelector('span'), cs=getComputedStyle(s), lh=parseFloat(cs.lineHeight)||parseFloat(cs.fontSize)*1.2; return { id: b.id, text: b.textContent.trim(), lines: Math.round(s.getBoundingClientRect().height/lh), font: cs.fontSize, w: Math.round(b.getBoundingClientRect().width) }; })))()`));
    const r = await rectOf('#brickTopModeToggle');
    if (r) await shot('4_wallsits', { x: Math.max(0, r.l - 20), y: Math.max(0, r.t - 40), width: Math.min(W - Math.max(0, r.l - 20), r.w + 40), height: r.h + 60 });
  }
  if (SCENES.includes('same')) {
    const lit = await ev(`(()=>{ const b=[...document.querySelectorAll('#brickTopModeToggle button')].find((x)=>x.classList.contains('active')); return b ? b.id : null; })()`);
    const before = await gen();
    await ev(`(()=>{ window.__cardSeen=0; const f=()=>{ const c=document.getElementById('loading-stage'); if (c && !c.hidden) window.__cardSeen++; window.__raf=requestAnimationFrame(f); }; f(); })()`);
    const t0 = Date.now(); await tapAt(await rectOf('#' + lit)); await sleep(4500);
    facts.same = { lit, rebuilds: (await gen()) - before, loadingCardFrames: await ev('(()=>{ cancelAnimationFrame(window.__raf); return window.__cardSeen; })()'), waitedMs: Date.now() - t0 };
  }
}
console.log('facts', JSON.stringify(facts));
writeFileSync(path.join(OUT, `${TAG}_${W}_facts.json`), JSON.stringify(facts, null, 1));
try { chrome.kill(); } catch {}
process.exit(0);
