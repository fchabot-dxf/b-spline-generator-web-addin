// PLOT FEATURE shots (Draw on relief, 2026-12-30) -- evidence only: the Plot feature type in the real app (headless). '+ Add
// feature' > Plot, the sample plot file given to the real file input (CDP DOM.setFileInputFiles), the stack with its pen layers
// and its card, a SECOND import (a second Plot), the editor's plot tab moved and turned with REAL pointer input (one editor undo
// step each), back to 3D.
// Usage: node .evidence/relief-plot/plot-feature/shots.mjs <outdir> <http port> <cdp port> [phone|desktop] <plot svg path>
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
const PROFILE = path.join(os.tmpdir(), `relief-plot3-chrome-${CDP}`);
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
await send('Page.setInterceptFileChooserDialog', { enabled: true }); // the picker never opens a dialog: the file is given to the input below
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: DPR, mobile: MOBILE });
if (MOBILE) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
const PC = `await import('/b-spline-gen/html/main/plot-controller.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const enter2d = async () => { await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000); };
const canvasRect = `(()=>{ const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:Math.max(0,c.x),y:Math.max(0,c.y),width:Math.min(c.width,${VW}),height:Math.min(c.height,${VH})}); })()`;
const rectOf = async (sel) => JSON.parse(await ev(`(()=>{ const p=document.querySelector(${JSON.stringify(sel)}); if (!p) return 'null'; p.scrollIntoView({block:'start'}); const r=p.getBoundingClientRect(); return JSON.stringify({x:Math.max(0,r.x),y:Math.max(0,r.y),width:Math.min(r.width,${VW}),height:Math.max(1,Math.min(r.height,${VH}-Math.max(0,r.y)))}); })()`));
const plots = async () => JSON.parse(await ev(`(async()=>{ const { P } = ${ST}; return JSON.stringify((P.plotLayers||[]).map((r)=>({ id: r.id, name: r.name, source: r.source, at: r.at, turn: r.turn, scale: r.scale, show: r.show, steep: r.steep, pens: r.pens.map((p)=>[p.name, p.colour, p.widthMm, p.lines.length, p.visible]) }))); })()`));

// ── the board: template_3, 7 x 9, Bricks frame Stepped arch + Rosette corners, the default relief (phase 2's) ─────────────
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

// ── 1. '+ Add feature' > Plot (the sidebar's Features), the file given to the picker's input ────────────────────────────
await ev(`(async()=>{ const { revealSidebarSection } = await import('/b-spline-gen/html/main/sidebar-tabs.js'); revealSidebarSection('panel-layers'); return 1; })()`); await sleep(800);
await clickEl('layerStackAddBtn', 700);
const addTiles = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#layerStackAddGrid .layer-add-option')].map((b)=>({ id: b.id, label: b.textContent.trim(), icon: b.querySelector('svg')?.getAttribute('data-ui-icon') || b.querySelector('svg')?.getAttribute('data-lib-icon') || null })))`));
console.log('add tiles', JSON.stringify(addTiles));
await shot(`${MODE}_1_add_menu`);
const importFile = async (n) => {
  const r = await ev(`(async()=>{ const b = document.getElementById('layerStackAdd_plot') || document.querySelector('[id$="Add_plot"]'); if (!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,500)); return document.getElementById('plotFileInput') ? 'ok' : 'NO INPUT'; })()`);
  console.log('add plot', r);
  const doc = await send('DOM.getDocument', { depth: 0 });
  const node = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#plotFileInput' });
  await send('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [PLOT] });
  for (let i = 0; i < 40 && (await plots()).length < n; i++) await sleep(250);
  await settle();
};
await importFile(1);
const afterImport1 = await plots();
console.log('plots', JSON.stringify(afterImport1));
// its pen layers folded open (the row's caret), its card under the list
await ev(`(async()=>{ const c = document.querySelector('#layerStackList [data-ed-caret="plot:p1"]'); if (c && c.getAttribute('aria-expanded') !== 'true') c.click(); await new Promise(r=>setTimeout(r,600)); return 1; })()`);
const stack1 = JSON.parse(await ev(`(async()=>{ const S = ${LS}; const sz = (el)=>{ if(!el) return null; const r=el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
  return JSON.stringify({ sequence: S.stackSequence(), layerOrder: (${ST}).P.layerOrder ?? null,
    rows: [...document.querySelectorAll('#layerStackList [data-stack-key="plot:p1"] .ed-stack-sub')].map((r)=>r.textContent.trim()),
    cardRows: [...document.querySelectorAll('#layerStackCard [data-card-row-wrap]')].map((r)=>r.dataset.cardRowWrap),
    stampBox: !!document.querySelector('#layerStackCard #layerStackCardStamp'),
    summary: document.querySelector('#layerStackCard')?.textContent.replace(/\\s+/g,' ').slice(0, 160),
    targets: { previewOff: sz(document.querySelector('#layerStackCard [data-card-row-wrap="plotShow"] button')), steepOff: sz(document.querySelector('#layerStackCard [data-card-row-wrap="plotSteep"] button')),
      penEye: sz(document.querySelector('#layerStackList [data-stack-key="plot:p1"] .ed-stack-sub [data-ed-eye]')) } }); })()`));
console.log('stack', JSON.stringify(stack1));
await shot(`${MODE}_2_stack_pens`);
await shot(`${MODE}_2_stack_list`, await rectOf('#layerStackList'));
await shot(`${MODE}_2_card`, await rectOf('#layerStackCard'));

// ── 2. the 3D view: the Plot on the relief at real pen widths, steep red, hops dashed ─────────────────────────────────────
const drapeNow = async () => JSON.parse(await ev(`(async()=>{ const p = window.__preview; for (let i=0;i<40 && !p._plotGroup;i++) await new Promise(r=>setTimeout(r,250));
  const g = p._plotGroup; return JSON.stringify({ group: !!g, children: g ? g.children.map((c)=>c.name).filter((n,i,a)=>a.indexOf(n)===i) : [], draped: (p._plotDraped||[]).map((d)=>({ name: d.name, widthMm: d.widthMm, markSteep: d.markSteep, runs: d.draped.length, points: d.draped.reduce((s,r)=>s+r.length,0), steep: d.draped.reduce((s,r)=>s+r.filter((q)=>q.steep).length,0), hops: d.hops.length })) }); })()`));
const drape1 = await drapeNow();
console.log('drape', JSON.stringify(drape1));
const cam = (euler, r, tx, ty) => ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(${euler[0]}, ${euler[1]}, ${euler[2]}, 'ZXY')); o._targetOrb.r = ${r}; o._targetOrb.target.set(${tx}, ${ty}, 0.8);
  p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); return ${canvasRect}; })()`);
await shot(`${MODE}_3_3d_imported`, JSON.parse(await cam([0.85, 0, 0], BH * (MODE === 'desktop' ? 1.05 : 1.3), 0, -BH * 0.02)));

// ── 3. a SECOND import: a second Plot with its own pen layers (Fred 2026-12-30: each import a new feature) ─────────────────
await clickEl('layerStackAddBtn', 700);
await importFile(2);
const afterImport2 = await plots();
console.log('plots 2', JSON.stringify(afterImport2));
await shot(`${MODE}_4_two_plots`, await rectOf('#layerStackList'));

// ── 4. the editor's plot tab (the card's Edit in 2D): a REAL drag inside moves Plot 2, a REAL drag on the knob turns it ──────
const door = await ev(`(async()=>(${LS}).cardDoorId('plot:p2'))()`);
await ev(`(async()=>{ (${LS}).openLayerStackItem('plot:p2'); await new Promise(r=>setTimeout(r,600)); return 1; })()`);
await clickEl(door, 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer && document.getElementById("plotBox")')); i++) await sleep(500);
await sleep(1200);
const editorRect = async () => JSON.parse(await ev(`(()=>{ const root = window.svgEditor._sketchLayer.node.ownerSVGElement; const r = root.getBoundingClientRect(); return JSON.stringify({ x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, ${VW}), height: Math.min(r.height, ${VH}) }); })()`));
const tab = JSON.parse(await ev(`(async()=>{ const { getEditorTab } = await import('/b-spline-gen/html/main/editor-tabs.js'); const { plotBox } = ${PC};
  return JSON.stringify({ tab: getEditorTab(), mode: window.svgEditor._currentMode, box: plotBox()?.id, handles: plotBox()?.records.map((r)=>r.kind), squares: document.querySelectorAll('#plotBox rect').length,
    inks: [...document.querySelectorAll('#plotDrawing g.plot-ink')].map((g)=>g.getAttribute('data-plot-id')),
    editorRows: [...document.querySelectorAll('#editorLayerStackList [data-stack-type="plot"]')].map((c)=>c.dataset.stackKey), undo: window.svgEditor._undoStack.length }); })()`));
console.log('tab', JSON.stringify(tab));
await shot(`${MODE}_5_place_before`);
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
const c0 = await scr(BW / 2 - 0.3, BH / 2 + 0.2), c1 = await scr(BW / 2 + 0.5, BH / 2 + 0.8);
await press(line(c0, c1));
const afterMove = JSON.parse(await ev(`(async()=>{ const { P } = ${ST}; return JSON.stringify({ plots: P.plotLayers.map((r)=>({ id: r.id, at: r.at, turn: r.turn, scale: r.scale })), undo: window.svgEditor._undoStack.length }); })()`));
console.log('after move', JSON.stringify(afterMove));
const kn = JSON.parse(await ev(`(async()=>{ const { plotBox } = ${PC}; const b = plotBox(); const k = b.records[0]; return JSON.stringify({ k: [k.hx, k.hy], c: [b.place.at[0] + ${BW}/2, ${BH}/2 - b.place.at[1]] }); })()`));
const rr = Math.hypot(kn.k[0] - kn.c[0], kn.k[1] - kn.c[1]), a0 = Math.atan2(kn.k[1] - kn.c[1], kn.k[0] - kn.c[0]);
const arc = []; for (let s = 0; s <= 12; s++) { const a = a0 - (20 * Math.PI / 180) * s / 12; arc.push(await scr(kn.c[0] + rr * Math.cos(a), kn.c[1] + rr * Math.sin(a))); }
await press(arc);
const afterTurn = JSON.parse(await ev(`(async()=>{ const { P } = ${ST}; return JSON.stringify({ plots: P.plotLayers.map((r)=>({ id: r.id, at: r.at, turn: r.turn, scale: r.scale })), place: document.getElementById('editorPlotPlace').textContent, undo: window.svgEditor._undoStack.length }); })()`));
console.log('after turn', JSON.stringify(afterTurn));
await shot(`${MODE}_5_place_moved_turned`);
await shot(`${MODE}_5_place_canvas`, await editorRect());
// the editor's Undo: the turn back, then the move back (one step each), then Redo both
const undoRedo = JSON.parse(await ev(`(async()=>{ const ed = window.svgEditor, { P } = ${ST}; const at = () => P.plotLayers.find((r)=>r.id==='p2'); const out = [];
  ed.undo(); await new Promise(r=>setTimeout(r,300)); out.push({ step: 'undo 1', at: at().at, turn: at().turn });
  ed.undo(); await new Promise(r=>setTimeout(r,300)); out.push({ step: 'undo 2', at: at().at, turn: at().turn });
  ed.redo(); ed.redo(); await new Promise(r=>setTimeout(r,300)); out.push({ step: 'redo 2', at: at().at, turn: at().turn }); return JSON.stringify(out); })()`));
console.log('undo/redo', JSON.stringify(undoRedo));

// ── 5. back in 3D: Plot 2 moved and turned, Plot 1 where it was, both on the relief ─────────────────────────────────────
await clickEl('editorApply', 3000); await settle();
await clickEl('viewMode_3d', 4000); await settle();
await sleep(1500);
const drape2 = await drapeNow();
console.log('drape after', JSON.stringify(drape2));
await shot(`${MODE}_6_3d_moved`, JSON.parse(await cam([0.85, 0, 0], BH * (MODE === 'desktop' ? 1.05 : 1.3), 0, -BH * 0.02)));
await shot(`${MODE}_6_3d_closeup`, JSON.parse(await cam([0.9, 0, 0.5], 2.4, 0.5, -0.4)));
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ addTiles, afterImport1, stack1, drape1, afterImport2, tab, afterMove, afterTurn, undoRedo, plotsEnd: await plots(), drapeAfter: drape2, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
