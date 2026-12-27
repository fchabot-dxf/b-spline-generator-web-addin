// Pixel move probe: can a Pixel patch / its heightmap be MOVED with the Select tool (main/height-panel.js 'move')?
// Three patches -- a painted paint layer, an imported heightmap (image layer), a Pixel Text bake (image layer) -- each dragged
// by a REAL pointer (CDP mouse, or CDP touch on a coarse pointer), reading the patch record before / after (position, the
// layer raster's centroid), the float state and the panel status. Shots before / after into <outDir>.
//   node tools/repro/pixel_move_probe.mjs <outDir> <httpPort serving bspline-frame-builder/> <cdpPort> [desktop|ipad|phone]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const [OUT, HP, CDP, MODE = 'desktop'] = process.argv.slice(2);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), `pixel-move-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEW = { desktop: { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, ipad: { width: 820, height: 1180, deviceScaleFactor: 2, mobile: true }, phone: { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } }[MODE];
const touch = MODE !== 'desktop';

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
let wsUrl = null;
for (let i = 0; i < 50 && !wsUrl; i++) { await sleep(200); try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch (_) { /* not up */ } }
if (!wsUrl) { console.log('NO CDP'); chrome.kill(); process.exit(1); }
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise((r, rej) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error(`CDP timeout ${method}`)); } }, 60000); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EXC', (r.result.exceptionDetails.exception?.description || JSON.stringify(r.result.exceptionDetails)).split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
const shot = async (n) => { await sleep(500); const r = await send('Page.captureScreenshot', { format: 'png' }); const f = path.join(OUT, `${MODE}_${n}.png`); writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };

await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()' });
await send('Emulation.setDeviceMetricsOverride', VIEW);
if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

const ST = `await import('/b-spline-gen/html/core/state.js')`;
const HPm = `await import('/b-spline-gen/html/main/height-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await ev(`(async()=>{const S=${ST}; Object.assign(S.P, { shapeFlat: true, textureStrength: 0 }); S.saveLastSession();})()`);
await send('Page.reload'); await sleep(1500); await booted();

const W = 'const W=(ms)=>new Promise(r=>setTimeout(r,ms));';
console.log('open:', await ev(`(async()=>{${W}
  document.getElementById('viewMode_2d').click(); await W(3500);
  const ed = window.svgEditor; const layers = await import('/b-spline-gen/html/editor/layers.js'); layers.ensureActiveLayer(ed);
  const T = await import('/b-spline-gen/html/main/editor-tabs.js'); T.setEditorTab('height'); await W(800);
  ed.fitView && ed.fitView(); await W(500);
  return JSON.stringify({ tab: T.getEditorTab(), mode: ed._currentMode });
})()`));

// the patch's facts: position, its active layer's kind, the raster's weighted centroid (patch pixels) and the float state
const facts = () => ev(`(async()=>{const H=${HPm}; const C=await import('/b-spline-gen/html/core/height/compose.js'); const R=await import('/b-spline-gen/html/core/height/raster.js');
  const rec=H.activeHeightLayer(); if(!rec) return 'no patch'; const l=H.activePatchLayer(); await R.ensureRasterDecoded(l.raster); const d=R.decodedRaster(l.raster);
  let s=0,sc=0,sr=0; const cols=l.raster.cols, rows=l.raster.rows; for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){const v=Math.abs(d[r*cols+c]); s+=v; sc+=v*c; sr+=v*r;}
  const st=document.getElementById('heightStatus');
  return JSON.stringify({ id: rec.id, pos: rec.position||null, size: rec.sizeIn||null, kind: l.kind, grid: [cols, rows], centroid: s? [+(sc/s).toFixed(1), +(sr/s).toFixed(1)] : null, move: H.heightMoveState(), status: st && !st.hidden ? st.textContent : '', statusVisible: !!(st && st.offsetParent), undo: window.svgEditor._undoStack.length });})()`);

// the board point [X, Y] (inches from the centre, +Y up) on screen
const screenOf = async (X, Y) => JSON.parse(await ev(`(async()=>{const { P } = ${ST}; const m = window.svgEditor._sketchLayer.node.getScreenCTM(); const x = X0 => X0 + P.widthIn/2; const px = ${X} + P.widthIn/2, py = P.heightIn/2 - ${Y}; return JSON.stringify([m.a*px + m.c*py + m.e, m.b*px + m.d*py + m.f]);})()`));
const drag = async ([x0, y0], [x1, y1], steps = 10, held = null) => {
  if (touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
    for (let i = 1; i <= steps; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps }] }); await sleep(30); }
    if (held) await held();
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', clickCount: 1 });
    for (let i = 1; i <= steps; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps, button: 'left', buttons: 1 }); await sleep(30); }
    if (held) await held();
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: y1, button: 'left', clickCount: 1 });
  }
  await sleep(400);
};
const tap = async (x, y) => {
  if (touch) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); }
  await sleep(500);
};
// arm the Select tool as a user does: a real tap on its rail button
const armSelect = async () => {
  const rb = JSON.parse(await ev(`(()=>{const b=document.querySelector('[data-height-tool="move"]'); if(!b) return 'null'; b.scrollIntoView({block:'nearest',inline:'center'}); const r=b.getBoundingClientRect(); return JSON.stringify([r.left+r.width/2, r.top+r.height/2]);})()`));
  if (rb) { await sleep(300); await tap(rb[0], rb[1]); }
  const t = await ev(`(async()=>(${HPm}).heightTool())()`);
  if (t !== 'move') { console.log('  (rail tap did not arm Select: setHeightTool)'); await ev(`(async()=>(${HPm}).setHeightTool('move'))()`); }
};
const drop = async () => { await ev(`(async()=>{const H=${HPm}; await H.dropHeightMove(); await H.whenHeightIdle();})()`); await sleep(400); };

// a REAL tap on the editor tree's row for the active patch: its feature row ('feature') or its active layer row ('layer')
const pickRow = async (which, tries = 2) => {
  const q = await ev(`(async()=>{const H=${HPm}; const rec=H.activeHeightLayer(), l=H.activePatchLayer(); const key='height:'+rec.id;
    const b = [...document.querySelectorAll('[data-ed-select]')].find((x)=>x.getClientRects().length && x.dataset.edSelect===key && ('${which}'==='layer' ? x.dataset.edSub===String(l.id) : x.dataset.edSub==null));
    if(!b) return 'null'; b.scrollIntoView({block:'center'}); await new Promise(r=>setTimeout(r,300)); const r=b.getBoundingClientRect(); return JSON.stringify([r.left+Math.min(40,r.width/2), r.top+r.height/2]);})()`);
  const xy = JSON.parse(q);
  if (!xy) {
    if (which === 'layer' && tries > 1) { console.log('  (layer row folded: the feature row first opens it)'); await pickRow('feature', 1); return pickRow('layer', 1); }
    console.log('  (no tree row for', which, ')'); return;
  }
  await tap(xy[0], xy[1]); await sleep(600);
  console.log('  picked', which, 'row at', xy.map(Math.round), 'hit', await ev(`(()=>{const e=document.elementFromPoint(${xy[0]},${xy[1]}); return e ? (e.className||e.tagName)+' ' + (e.closest('[data-ed-select]')?.dataset.edSelect||'') + '/' + (e.closest('[data-ed-select]')?.dataset.edSub??'-') : 'none';})()`),
    'editorSelection:', await ev(`(async()=>JSON.stringify((await import('/b-spline-gen/html/main/layer-stack.js')).editorSelection()))()`),
    'pressed:', await ev(`(()=>[...document.querySelectorAll('[data-ed-select][aria-pressed="true"]')].map(b=>b.dataset.edSelect+'/'+(b.dataset.edSub??'-')).join(','))()`));
};
const encOf = () => ev(`(async()=>(${HPm}).activePatchLayer().raster.enc)()`);

async function scenario(name, make, at) {
  console.log(`\n== ${name}`);
  console.log('  make:', await ev(`(async()=>{${W} const H=${HPm}; ${make}; await H.whenHeightIdle(); await W(600); return 'ok';})()`));
  for (const which of ['layer', 'feature']) {
    await pickRow(which);
    await armSelect();
    const tag = `${name}_${which}`;
    console.log(`  -- ${which} row`); console.log('  before:', await facts(), 'enc', await encOf());
    await shot(`${tag}_before`);
    const a = await screenOf(at[0], at[1]); const b = await screenOf(at[0] + 0.5, at[1] - 0.25); // drag 0.5 in right, 0.25 in down
    await drag(a, b, 10, async () => { console.log('  mid-drag (held):', await facts()); await shot(`${tag}_held`); });
    await drop();
    console.log('  after drop:', await facts(), 'enc', await encOf());
    await shot(`${tag}_after`);
    console.log('  after undo:', await ev(`(async()=>{window.svgEditor.undo(); await new Promise(r=>setTimeout(r,800)); return 'ok';})()`), await facts());
    await ev(`(async()=>{window.svgEditor.redo(); await new Promise(r=>setTimeout(r,800));})()`); // keep the move for the 3D shot
  }
}

// 1. a paint layer: a new board-size patch, one stroke at the centre
await scenario('paint', `await H.newHeightPatch(); await H.paintHeightStroke([[-0.5, 0], [0.5, 0]], { sizeIn: 0.6, amountIn: 0.1 })`, [0, 0]);
// 2. an imported heightmap (a white disc on black, PNG) as a new patch -- the image import path
await scenario('import', `const cv=document.createElement('canvas'); cv.width=200; cv.height=200; const g=cv.getContext('2d'); g.fillStyle='#000'; g.fillRect(0,0,200,200); g.fillStyle='#fff'; g.beginPath(); g.arc(100,100,50,0,7); g.fill();
  const blob=await new Promise(r=>cv.toBlob(r,'image/png')); const bytes=new Uint8Array(await blob.arrayBuffer()); await H.importHeightmap({ name:'disc.png', bytes }, { asNewPatch: true })`, [0, 0]);
// 3. a Pixel Text bake at the centre
await scenario('text', `const PT=await import('/b-spline-gen/html/editor/editor-pixel-text.js'); await PT.bakePixelText('Hi', [0, 2], { sizeIn: 1 })`, [0, 2]);

// the 3D view after the moves (Apply the editor first: its 3D waits for the editor to close)
await ev(`(async()=>{document.getElementById('viewMode_3d_editor').click();})()`); await sleep(4000); await settle(); await sleep(3000); await settle();
await shot('3d_end');
ws.close(); chrome.kill(); await sleep(300);
process.exit(0);
