// "Draw on relief" PHASE 2 shots (Fred 2026-12-30) -- evidence only: the BUILT feature in the real app (headless). The sample
// plot file imported through the real file input (CDP DOM.setFileInputFiles), the sidebar, the editor's plot tab moved and
// turned with REAL pointer input, the 3D view.
// NOTE: written against the first Output-section mount (#plotFile, #plotPlaceBtn in .panel-plot, commit beab4936), since
// unwired, and main/plot-controls.js is gone (Plot is a feature type now): plot-feature/shots.mjs is the current script.
// Usage: node .evidence/relief-plot/phase2/shots.mjs <outdir> <http port> <cdp port> [phone|desktop] <plot svg path>
//   serve bspline-frame-builder/ first: python tools/brick-matrix/serve.py <http port>. Headless Chrome (windowsHide), Math.random seeded.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8997', CDP = Number(process.argv[4] || 9597);
const MODE = process.argv[5] || 'phone';
const [VW, VH, DPR, MOBILE] = MODE === 'desktop' ? [1400, 900, 1, false] : [390, 844, 2, true];
const BW = 7, BH = 9;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `relief-plot2-chrome-${CDP}`);
const PLOT = path.resolve(process.argv[6]);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${VW + 100},${VH + 100}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | '); console.log('EVAL-EXC', d); errors.push(d); } return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: DPR, mobile: MOBILE });
if (MOBILE) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const enter2d = async () => { await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000); };
const canvasRect = `(()=>{ const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:Math.max(0,c.x),y:Math.max(0,c.y),width:Math.min(c.width,${VW}),height:Math.min(c.height,${VH})}); })()`;

// ── the board: template_3, 7 x 9, Bricks frame Stepped arch + Rosette corners, the default relief ───────────────────────
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('uiTierFull', 700);
await setValue('widthIn', BW, 'change', 1500); await setValue('heightIn', BH, 'change', 1500); await settle();
await enter2d();
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await frameRegion();
await setValue('editorFrameTemplate', 'template_3', 'change', 2500);
await frameRegion();
await clickEl('brickFramePreset_none', 400);
await clickEl('brickFramePreset_arch_stepped', 800);
await clickEl('brickFrameQuoin_rosette', 800);
await setValue('brickSize', 1, 'change', 1500);
await clickEl('brickGenerate', 3000);
await clickEl('editorApply', 3000); await settle();
await clickEl('viewMode_3d', 4000); await settle();
await ev(`(async()=>{ (${BP}).selectBrickRegion(null); return 1; })()`); await sleep(900);


// ── 1. import: Output > Draw on relief, the real file input ──────────────────────────────────────────────────────────
await ev(`(async()=>{ const { revealSidebarSection } = await import('/b-spline-gen/html/main/sidebar-tabs.js'); revealSidebarSection('panel-plot'); return 1; })()`); await sleep(800);
await ev(`(async()=>{ const h = document.querySelector('.panel-plot > .panel-header'); if (h && h.classList.contains('collapsed')) h.click(); await new Promise(r=>setTimeout(r,500)); return 1; })()`);
const doc = await send('DOM.getDocument', { depth: 0 });
const node = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#plotFile' });
await send('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [PLOT] });
for (let i = 0; i < 40 && !(await ev('!document.getElementById("plotInfo").hidden')); i++) await sleep(250);
await settle();
const panelRect = async () => JSON.parse(await ev(`(()=>{ const p=document.querySelector('.panel-plot'); p.scrollIntoView({block:'start'}); const r=p.getBoundingClientRect(); return JSON.stringify({x:Math.max(0,r.x),y:Math.max(0,r.y),width:Math.min(r.width,${VW}),height:Math.min(r.height,${VH}-Math.max(0,r.y))}); })()`));
const sidebar = JSON.parse(await ev(`(async()=>{ const { P } = ${ST}; const t = (id)=>document.getElementById(id)?.textContent; const b = (id)=>{ const r=document.getElementById(id).getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
  return JSON.stringify({ plot: P.plot && { name: P.plot.name, at: P.plot.at, turn: P.plot.turn, scale: P.plot.scale, show: P.plot.show, svgBytes: P.plot.svg.length }, name: t('plotName'), pens: [...document.querySelectorAll('#plotPens li')].map((l)=>l.textContent), place: t('plotPlaceText'), noteHidden: document.getElementById('plotScaleNote').hidden,
    targets: { import: b('plotImportBtn'), place: b('plotPlaceBtn'), remove: b('plotRemoveBtn'), show: b('plotShow') } }); })()`));
console.log('sidebar', JSON.stringify(sidebar));
await sleep(600);
await shot(`${MODE}_1_import_sidebar`);
await shot(`${MODE}_1_import_panel`, await panelRect());

// ── 2. the 3D view: the drawing on the relief at real pen widths, steep red, hops dashed ───────────────────────────────
const drape = JSON.parse(await ev(`(async()=>{ const p = window.__preview; for (let i=0;i<40 && !p._plotGroup;i++) await new Promise(r=>setTimeout(r,250));
  const g = p._plotGroup; return JSON.stringify({ group: !!g, children: g ? g.children.map((c)=>c.name) : [], draped: (p._plotDraped||[]).map((d)=>({ name: d.name, widthMm: d.widthMm, runs: d.draped.length, points: d.draped.reduce((s,r)=>s+r.length,0), steep: d.draped.reduce((s,r)=>s+r.filter((q)=>q.steep).length,0), hops: d.hops.length })) }); })()`));
console.log('drape', JSON.stringify(drape));
const cam = (euler, r, tx, ty) => ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(${euler[0]}, ${euler[1]}, ${euler[2]}, 'ZXY')); o._targetOrb.r = ${r}; o._targetOrb.target.set(${tx}, ${ty}, 0.8);
  p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); return ${canvasRect}; })()`);
await shot(`${MODE}_2_3d_imported`, JSON.parse(await cam([0.85, 0, 0], BH * (MODE === 'desktop' ? 1.05 : 1.3), 0, -BH * 0.02)));

// ── 3. the editor's plot tab: Move / turn on the board; a REAL drag inside moves it, a REAL drag on the knob turns it ─────
await clickEl('plotPlaceBtn', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer && document.getElementById("plotBox")')); i++) await sleep(500);
await sleep(1200);
const editorRect = async () => JSON.parse(await ev(`(()=>{ const root = window.svgEditor._sketchLayer.node.ownerSVGElement; const r = root.getBoundingClientRect(); return JSON.stringify({ x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, ${VW}), height: Math.min(r.height, ${VH}) }); })()`));
const tab = JSON.parse(await ev(`(async()=>{ const { getEditorTab } = await import('/b-spline-gen/html/main/editor-tabs.js'); const { plotBox } = await import('/b-spline-gen/html/main/plot-panel.js');
  return JSON.stringify({ tab: getEditorTab(), mode: window.svgEditor._currentMode, handles: plotBox()?.records.map((r)=>r.kind), squares: document.querySelectorAll('#plotBox rect').length }); })()`));
console.log('tab', JSON.stringify(tab));
await shot(`${MODE}_3_place_before`);
// screen point of an editor point (inches, y down)
const scr = async (x, y) => JSON.parse(await ev(`(()=>{ const g = document.getElementById('plotDrawing'); const m = g.getScreenCTM(); return JSON.stringify([m.a*${x}+m.c*${y}+m.e, m.b*${x}+m.d*${y}+m.f]); })()`));
const press = async (pts) => {
  if (MOBILE) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] });
    for (const p of pts.slice(1)) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1] }] }); await sleep(40); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts[0][0], y: pts[0][1] });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0][0], y: pts[0][1], button: 'left', clickCount: 1 });
    for (const p of pts.slice(1)) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1], button: 'left', buttons: 1 }); await sleep(40); }
    const l = pts[pts.length - 1]; await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: l[0], y: l[1], button: 'left', clickCount: 1 });
  }
  await sleep(900);
};
const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
// a press on ink of the drawing (inside its box), dragged 0.8 in right and 0.6 in toward the front
const c0 = await scr(BW / 2 - 0.3, BH / 2 + 0.2), c1 = await scr(BW / 2 + 0.5, BH / 2 + 0.8);
await press(line(c0, c1));
const afterMove = await ev(`(async()=>{ const { P } = ${ST}; return JSON.stringify({ at: P.plot.at, turn: P.plot.turn, scale: P.plot.scale }); })()`);
console.log('after move', afterMove);
// the knob: dragged round its centre by 20 deg ccw (screen: the knob sits above the box)
const kn = JSON.parse(await ev(`(async()=>{ const { plotBox } = await import('/b-spline-gen/html/main/plot-panel.js'); const b = plotBox(); const k = b.records[0]; return JSON.stringify({ k: [k.hx, k.hy], c: [b.place.at[0] + ${BW}/2, ${BH}/2 - b.place.at[1]] }); })()`));
const rr = Math.hypot(kn.k[0] - kn.c[0], kn.k[1] - kn.c[1]), a0 = Math.atan2(kn.k[1] - kn.c[1], kn.k[0] - kn.c[0]);
const arc = []; for (let s = 0; s <= 12; s++) { const a = a0 - (20 * Math.PI / 180) * s / 12; arc.push(await scr(kn.c[0] + rr * Math.cos(a), kn.c[1] + rr * Math.sin(a))); }
await press(arc);
const afterTurn = await ev(`(async()=>{ const { P } = ${ST}; return JSON.stringify({ at: P.plot.at, turn: P.plot.turn, scale: P.plot.scale, place: document.getElementById('editorPlotPlace').textContent }); })()`);
console.log('after turn', afterTurn);
await shot(`${MODE}_3_place_moved_turned`);
await shot(`${MODE}_3_place_canvas`, await editorRect());

// ── 4. back in 3D: the moved, turned drawing re-draped on the relief ───────────────────────────────────────────────────
await clickEl('editorApply', 3000); await settle();
await clickEl('viewMode_3d', 4000); await settle();
await sleep(1500);
const drape2 = JSON.parse(await ev(`(async()=>{ const p = window.__preview; return JSON.stringify({ group: !!p._plotGroup, draped: (p._plotDraped||[]).map((d)=>({ name: d.name, runs: d.draped.length, points: d.draped.reduce((s,r)=>s+r.length,0), steep: d.draped.reduce((s,r)=>s+r.filter((q)=>q.steep).length,0) })) }); })()`));
console.log('drape after', JSON.stringify(drape2));
await shot(`${MODE}_4_3d_moved`, JSON.parse(await cam([0.85, 0, 0], BH * (MODE === 'desktop' ? 1.05 : 1.3), 0, -BH * 0.02)));
await shot(`${MODE}_4_3d_closeup`, JSON.parse(await cam([0.9, 0, 0.5], 2.4, 0.5, -0.4)));
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ sidebar, drape, tab, afterMove: JSON.parse(afterMove), afterTurn: JSON.parse(afterTurn), drapeAfter: drape2, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
