// Board size "Scale to fit" (Fred 2026-12-27, main/board-scale.js): the real control on a real board, 7 x 9 -> 4 x 6 in.
// Usage: node tools/repro/board_scale_shots.mjs <outdir> <http port> <cdp port> <W> <H> <tag>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. A fresh board (storage cleared, Math.random
// seeded) with a Wood frame + Bricks + a Vector star + a Pixel oval + a Mesh dome (built through the app's own add paths);
// then Scale to fit picked on STOCK DIMENSIONS, 4 typed in Width and 6 in Height (real key input), then the main Undo.
// Shots: before / after / undone (2D + 3D top) and the control; facts (each record's placement) -> <tag>_facts.json.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8997', CDP = Number(process.argv[4] || 9597);
const W = Number(process.argv[5] || 1400), H = Number(process.argv[6] || 900), TAG = process.argv[7] || `${W}`;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `board-scale-chrome-${CDP}`);
rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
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
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const SCENE = `const H = location.origin + '/b-spline-gen/html';
const imp = (p) => import(\`\${H}/\${p}\`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A low dome as a binary STL (24 segments x 8 rings), so the Mesh has a recognisable round footprint. */
function domeStl() {
  const seg = 24, rings = 8, tris = [];
  const pt = (i, j) => { const r = j / rings, a = (i / seg) * Math.PI * 2; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(Math.max(0, 1 - r * r)) * 0.6]; };
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
    if (j > 0) tris.push([a, b, c]); tris.push([a, c, d]);
  }
  for (let i = 0; i < seg; i++) tris.push([[0, 0, 0], pt(i + 1, rings), pt(i, rings)]); // the flat base
  const buf = new ArrayBuffer(84 + tris.length * 50), dv = new DataView(buf);
  dv.setUint32(80, tris.length, true);
  tris.forEach((t, k) => { const o = 84 + k * 50; t.forEach((p, v) => p.forEach((c, x) => dv.setFloat32(o + 12 + v * 12 + x * 4, c, true))); });
  return buf;
}

/** A five-point star path in editor inches (top-left origin). */
function starD(cx, cy, R, r) {
  const p = [];
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, q = k % 2 ? r : R; p.push(\`\${(cx + q * Math.cos(a)).toFixed(3)} \${(cy + q * Math.sin(a)).toFixed(3)}\`); }
  return \`M \${p.join(' L ')} Z\`;
}

/** The demo board: Bricks (frame + wall, the app's own '+ Bricks'), a Vector star, a Pixel oval, a Mesh dome. */
export async function buildScene() {
  const S = await imp('main/layer-stack.js');
  const out = {};
  out.brick = await S.addStackFeature('brick'); await sleep(3500);
  out.draw = await S.addStackFeature('draw'); await sleep(2500);
  const ed = window.svgEditor;
  const L = await imp('editor/layers.js');
  const layerId = L.getActiveLayer(ed);
  const el = ed._sketchLayer.path(starD(2.2, 2.4, 1.3, 0.55)).fill('#000000').stroke({ color: 'none', width: 0 });
  el.attr('data-layer', layerId);
  ed.pushState(); ed._notifyChange('commit'); await sleep(2500);
  out.vectorLayer = layerId;
  const HP = await imp('main/height-panel.js');
  out.height = await S.addStackFeature('height'); await sleep(2500);
  const rec = HP.activeHeightLayer();
  // a 3 x 2 in patch, lower left -- smaller than the board, so a resize visibly leaves it or scales it
  HP.setHeightField('sizeW', 3, { id: rec.id }); HP.setHeightField('sizeH', 2, { id: rec.id });
  HP.setHeightField('posX', -1.2, { id: rec.id }); HP.setHeightField('posY', -2.6, { id: rec.id });
  await sleep(800);
  HP.selectHeightEllipse([-2.6, -1.7], [0.2, -3.5]);
  await HP.fillHeight({ heightIn: 0.6, opacity: 1 }); HP.clearHeightSelection(); await sleep(2000);
  const SP = await imp('main/stl-panel.js');
  const m = SP.addStlFromBuffer(domeStl(), 'dome.stl'); await sleep(1500);
  SP.setStlField('scale', 0.45, m.id); SP.setStlField('posX', 1.6, m.id); SP.setStlField('posY', -2.2, m.id);
  out.stl = m.id; await sleep(2500);
  return JSON.stringify(out);
}

/** A plain snapshot of every record's placement (the report's "before / after" numbers). */
export async function placements() {
  const { P } = await imp('core/state.js');
  return JSON.stringify({
    board: [P.widthIn, P.heightIn],
    height: (P.heightLayers || []).map((r) => ({ pos: r.position, sizeIn: r.sizeIn })),
    stl: (P.stlLayers || []).map((r) => ({ pos: r.position, scale: r.scale, zScale: r.zScale, unitIn: r.unitIn })),
    vector: window.svgEditor ? window.svgEditor._sketchLayer.children().filter((el) => el.type === 'path' && ![...el.node.attributes].some((a) => a.name.startsWith('data-brick'))).map((el) => el.attr('d')) : [],
    bricks: window.svgEditor ? window.svgEditor._sketchLayer.children().filter((el) => el.node.getAttribute('data-brick-gen')).length : 0,
    frame: P.frame ? { templateId: P.frame.templateId, thickness: P.frame.params?.frame_thickness } : null,
    saved: (() => { // the board's saved drawing (P.editorSvg): what a save / the carve reads
      const doc = new DOMParser().parseFromString(P.editorSvg || '<svg/>', 'image/svg+xml');
      const vb = doc.documentElement.getAttribute('viewBox');
      const paths = [...doc.querySelectorAll('path')].filter((el) => ![...el.attributes].some((a) => a.name.startsWith('data-brick')));
      const brickArea = doc.querySelector('[data-brick-area]');
      return { viewBox: vb, vector: paths.map((el) => el.getAttribute('d')).slice(0, 3),
        bricks: doc.querySelectorAll('[data-brick-gen]').length,
        brickArea: brickArea ? (brickArea.getAttribute('data-brick-area') || '').slice(0, 160) : null };
    })(),
  });
}

`;
const SCENE_URL = 'data:text/javascript;base64,' + Buffer.from(SCENE).toString('base64');
const SC = `await import(${JSON.stringify(SCENE_URL)})`;
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const label = (text, colour = '#0a84ff') => ev(`(()=>{ document.querySelectorAll('.bsm-label').forEach(n=>n.remove()); const d=document.createElement('div'); d.className='bsm-label'; d.textContent=${JSON.stringify(text)}; d.style.cssText='position:fixed;z-index:100000;left:6px;top:6px;background:${colour};color:#fff;font:700 13px system-ui;padding:4px 8px;border-radius:5px;pointer-events:none'; document.body.appendChild(d); return 1; })()`);
const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${name}.png`; writeFileSync(f, Buffer.from(s.result.data, 'base64')); console.log('shot', f); };
const facts = {};
const topView = () => ev(`(async()=>{ window.__preview.animateTo(0, 0.001); await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
const views = async (prefix, text, colour) => {
  await clickEl('viewMode_2d', 3500);
  await ev(`(async()=>{ const S=await import('/b-spline-gen/html/main/layer-stack.js'); const h=S.stackItems().find(i=>i.type==='height'); if(h) await S.selectEditorRow(h.key); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  await label(`${text} · 2D`, colour); await shot(`${prefix}_2d`);
  await clickEl('viewMode_3d', 3000); await settle(); await topView(); await label(`${text} · 3D top`, colour); await shot(`${prefix}_3d`);
};
const openBoardBranch = () => ev(`(async()=>{ const vis=(e)=>!!e && e.getClientRects().length>0 && getComputedStyle(e).display!=='none';
  if (!vis(document.querySelector('.panel-stock .cad-paired-steppers'))) document.getElementById('sidebarTab_board')?.click();
  await new Promise(r=>setTimeout(r,600));
  const body=document.querySelector('.panel-stock .panel-body'); if (body && !vis(body)) document.querySelector('.panel-stock .panel-header')?.click();
  await new Promise(r=>setTimeout(r,600)); document.querySelector('.panel-stock')?.scrollIntoView({block:'start'}); await new Promise(r=>setTimeout(r,400));
  return vis(document.querySelector('#boardResizeModeGroup')); })()`);
// a real tap at an element's centre (touch on the phone, a mouse click on the desktop)
const tap = async (sel) => {
  const r = JSON.parse(await ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({block:'center'}); const q=e.getBoundingClientRect(); return JSON.stringify({x:q.left+q.width/2,y:q.top+q.height/2,w:q.width,h:q.height}); })()`));
  if (phone) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 }); }
  await sleep(600); return r;
};
const typeInto = async (id, text) => {
  await tap(`#${id}`);
  await ev(`(()=>{ const e=document.getElementById(${JSON.stringify(id)}); e.focus(); e.select(); return 1; })()`);
  await send('Input.insertText', { text });
  await sleep(300);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await ev(`(()=>{ document.getElementById(${JSON.stringify(id)}).blur(); return 1; })()`); // the commit ('change')
  await sleep(1500);
};
const place = async () => JSON.parse(await ev(`(async()=>(${SC}).placements())()`));

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await ev(`(async()=>{ document.getElementById('uiTierFull')?.click(); await new Promise(r=>setTimeout(r,800)); return 1; })()`);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
console.log('scene', await ev(`(async()=>(${SC}).buildScene())()`));
await clickEl('viewMode_3d', 3000); await settle();
facts.before = await place();
await views('1_before_7x9', 'BEFORE 7 × 9 in', '#30a46c');

console.log('board branch', await openBoardBranch());
facts.fitButton = await tap('#boardResizeModeGroup [data-value="fit"]');
facts.modeAfterTap = await ev(`(async()=>(${ST}).P.boardResizeMode)()`);
await openBoardBranch();
await label('Scale to fit picked (real control)', '#0a84ff'); await shot('2_control');
await typeInto('widthIn', '4');
await typeInto('heightIn', '6');
await sleep(3000); await settle();
facts.after = await place();
facts.historyAfter = await ev(`(async()=>{ const H=await import('/b-spline-gen/html/core/history.js'); return H.globalHistoryLog.map(s=>s.label); })()`);
await openBoardBranch(); await label('After: 4 × 6 typed', '#0a84ff'); await shot('3_control_after');
await views('4_after_4x6', 'AFTER: Scale to fit 4 × 6', '#ff9f0a');

// two size edits (Width, then Height) = two undo steps, each putting its own scale back
await clickEl('btnGlobalUndo', 4000); await sleep(3000); await settle();
facts.undoneOnce = await place();
await clickEl('btnGlobalUndo', 4000); await sleep(3000); await settle();
facts.undone = await place();
facts.historyUndone = await ev(`(async()=>{ const H=await import('/b-spline-gen/html/core/history.js'); return H.globalHistoryLog.map(s=>s.label); })()`);
await views('5_undone', 'UNDO x2 (Height, then Width)', '#6e56cf');

facts.errors = errors;
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify(facts, null, 1));
ws.close();
try { spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} // only the Chrome this script started
process.exit(0);
