// Brick stroke cut (Fred 2026-12-27, iPad shot: "Draw should cut bricks and have a 'number of stripes' (here 2) and make
// arced bricks, or small pieces"): a fresh board, + Brick (Wall + Brick frame), then an S-curve Draw stroke over the wall --
// 2D and 3D shots + facts (wall pieces under the stroke, wall pieces cut, stroke courses, stroke overlaps / gaps at bends).
// Usage: node tools/repro/brick_stroke_cut_shots.mjs <outdir> <http port> <cdp port> <tag> [W H] [stripes] [flags]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. `stripes` (absent or '-': the app's default)
// sets the Strokes tool's Stripes before the stroke. `flags` (comma list): grout = arm the Grout cut (the tool, or on an older
// build the Raised mode toggle) and draw a freehand cut across the wall with REAL pointer input (touch below 1024 px wide),
// measuring the removed wall area against length x joint; delete = select the stroke and remove it with real touch taps (a
// long-press first: what its menu does), then one undo.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8971', CDP = Number(process.argv[4] || 9671), TAG = process.argv[5] || 'shot';
const W = Number(process.argv[6] || 820), H = Number(process.argv[7] || 1180), STRIPES = (process.argv[8] || '').replace('-', ''), FLAGS = (process.argv[9] || '').split(','), GROUT = FLAGS.includes('grout') || FLAGS.includes('1'), DELETE = FLAGS.includes('delete');
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `brick-stroke-cut-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const touch = W < 1024;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: touch });
if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const countOf = (kind) => ev(`document.querySelectorAll('[data-brick-gen="1"][data-brick="${kind}"]').length`);
const steady = async (kind) => { let last = -1, same = 0; for (let i = 0; i < 60; i++) { await sleep(700); const n = await countOf(kind); if (n > 0 && n === last) { if (++same >= 3) return n; } else { same = 0; last = n; } } return last; };
const facts = {};

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 4000); await settle();
await steady('wall');
const rowId = await ev(`(()=>{ const e=[...document.querySelectorAll('[id^="edStackRow_bricks__"]')].find(x=>/strokes/i.test(x.textContent)); return e ? e.id : null; })()`);
console.log('strokes row', rowId, rowId && await clickEl(rowId, 1500));
await clickEl('brickTool_brush', 1200);
if (STRIPES) {
  const r = await ev(`(async()=>{ const b=document.getElementById('brickBrushStripes_${STRIPES}'); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,800)); return 'ok'; })()`);
  console.log('stripes', STRIPES, r);
}
await shot('0-board');
const wallBefore = await countOf('wall');
// Fred's S: down the left of the wall, a bend, then across and up to the right (board inches, from the board's centre)
await ev(`import('/b-spline-gen/html/editor/editor-brick-tool.js').then(async (T)=>{ const ed=window.svgEditor, cx=ed._mW/2, cy=ed._mH/2;
  const pts=[]; for (let i=0;i<=48;i++){ const t=i/48; pts.push({ x: cx - 0.6 + 1.3*Math.sin(t*Math.PI*1.6) - 0.4*t, y: cy - 2.2 + 4.0*t }); }
  T.brickBrushHandler.start(ed, pts[0]); for (const p of pts.slice(1)) T.brickBrushHandler.update(ed, p); await T.brickBrushHandler.finish(ed); return 1; })`);
await steady('brush'); await sleep(2500); await steady('wall');
facts.stroke = JSON.parse(await ev(`(async()=>{ const { polygonIntersection, signedArea, pointInPolygon }=await import('/b-spline-gen/html/core/bricks/geometry.js');
  const ed=window.svgEditor, poly=(n)=>n.getAttribute('points').trim().split(/\\s+/).map((s)=>{ const [x,y]=s.split(',').map(Number); return {x,y}; });
  const of=(k)=>[...ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="'+k+'"]')].map(poly);
  const wall=of('wall'), brush=of('brush'), area=(p)=>p&&p.length>=3?Math.abs(signedArea(p)):0;
  let under=0, underArea=0; for (const w of wall) for (const b of brush) { const a=area(polygonIntersection(w,b)); if (a>1e-4) { under++; underArea+=a; } }
  let selfOver=0; for (let i=0;i<brush.length;i++) for (let j=i+1;j<brush.length;j++) if (area(polygonIntersection(brush[i],brush[j]))>1e-4) selfOver++;
  // a wall piece is CUT when it is not a 4-corner rectangle (the wall lays rectangles)
  const cut=wall.filter((p)=>p.length!==4).length;
  const S=(await import('/b-spline-gen/html/core/state.js')).P.brickSettings;
  return JSON.stringify({ wall: wall.length, brush: brush.length, wallUnderStroke: under, wallUnderArea: +underArea.toFixed(4), strokeSelfOverlaps: selfOver, wallCutPieces: cut, stripes: S.brushStripes ?? null, cut: S.brushCutWall ?? null }); })()`));
facts.stroke.wallBefore = wallBefore;
console.log('facts', JSON.stringify(facts.stroke));
await shot('1-stroke-2d');
// the stroke zoomed: the editor's own zoom onto the stroke's box
await ev(`(async()=>{ const ed=window.svgEditor; const ns=[...ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="brush"]')]; if(!ns.length||!ed.zoomToRect) return 'no zoomToRect';
  const ps=ns.flatMap((n)=>n.getAttribute('points').trim().split(/\\s+/).map((s)=>s.split(',').map(Number)));
  const x0=Math.min(...ps.map(p=>p[0])), x1=Math.max(...ps.map(p=>p[0])), y0=Math.min(...ps.map(p=>p[1])), y1=Math.max(...ps.map(p=>p[1]));
  ed.zoomToRect({ x: x0-0.3, y: y0-0.3, width: x1-x0+0.6, height: y1-y0+0.6 }); await new Promise(r=>setTimeout(r,600)); return 'ok'; })()`).then((r) => console.log('zoom', r));
await shot('2-stroke-2d-zoom');
// real pointer input on the board: points in board inches -> screen through the sketch layer's CTM
const toScreen = async (pts) => JSON.parse(await ev(`(()=>{ const n=window.svgEditor._sketchLayer.node, m=n.getScreenCTM(), pt=n.ownerSVGElement.createSVGPoint();
  return JSON.stringify(${JSON.stringify(pts)}.map(([x,y])=>{ pt.x=x; pt.y=y; const s=pt.matrixTransform(m); return { x: s.x, y: s.y }; })); })()`));
const tp = (p) => ({ x: p.x, y: p.y, radiusX: 4, radiusY: 4, force: 1, id: 1 });
async function drag(screen) {
  if (touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(screen[0])] });
    for (const p of screen.slice(1)) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(p)] }); await sleep(12); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: screen[0].x, y: screen[0].y, button: 'left', buttons: 1, clickCount: 1 });
    for (const p of screen.slice(1)) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'left', buttons: 1 }); await sleep(12); }
    const z = screen.at(-1); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: z.x, y: z.y, button: 'left', buttons: 0, clickCount: 1 });
  }
}
async function tap(p, holdMs = 60) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(p)] }); await sleep(holdMs);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const centreOf = async (elId) => JSON.parse(await ev(`(()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'null'; const r=b.getBoundingClientRect();
  return JSON.stringify({ x: r.left + r.width/2, y: r.top + r.height/2, w: Math.round(r.width), h: Math.round(r.height), shown: r.height>0 && getComputedStyle(b).display!=='none' }); })()`));
const WALL_AREA = `(async()=>{ const { signedArea }=await import('/b-spline-gen/html/core/bricks/geometry.js'); const ed=window.svgEditor;
  const ps=[...ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="wall"]')].map((n)=>n.getAttribute('points').trim().split(/\\s+/).map((s)=>{ const [x,y]=s.split(',').map(Number); return {x,y}; }));
  return JSON.stringify({ n: ps.length, area: ps.reduce((a,p)=>a+Math.abs(signedArea(p)),0), undo: ed._undoStack.length }); })()`;
if (GROUT) {
  await ev(`(async()=>{ const ed=window.svgEditor; if (ed.zoomToFit) ed.zoomToFit(); return 1; })()`);
  const tool = (await ev(`!!document.getElementById('brickTool_groutCut')`)) ? 'brickTool_groutCut' : 'brickRaisedMode_grout'; // an older build: the mode toggle
  const r = await clickEl(tool, 1200);
  facts.grout = { control: tool, click: r, button: await centreOf(tool), mode: await ev('window.svgEditor._currentMode') };
  await shot('3-grout-tool');
  const before = JSON.parse(await ev(WALL_AREA));
  // a freehand wave across the wall's middle (board inches): off any grid on purpose
  const pts = await ev(`(()=>{ const ed=window.svgEditor, cx=ed._mW/2, cy=ed._mH/2, out=[]; for (let i=0;i<=60;i++){ const t=i/60; out.push([cx-2.1+4.2*t, cy+0.9+0.45*Math.sin(t*Math.PI*2.3)+0.013]); } return JSON.stringify(out); })()`);
  await drag(await toScreen(JSON.parse(pts)));
  await sleep(1500); await steady('wall'); await sleep(1500);
  const after = JSON.parse(await ev(WALL_AREA));
  const cut = JSON.parse(await ev(`(async()=>{ const T=await import('/b-spline-gen/html/editor/editor-brick-tool.js'); const ed=window.svgEditor; const cuts=T.groutCutPolylines(ed); const c=cuts.at(-1); if(!c) return 'null';
    const line=c.polyline||c; let len=0; for (let i=1;i<line.length;i++) len+=Math.hypot(line[i].x-line[i-1].x, line[i].y-line[i-1].y);
    const g=(ed._grid&&ed._grid.spacing)||0.25, onGrid=line.filter((p)=>Math.abs(p.x/g-Math.round(p.x/g))<1e-3 && Math.abs(p.y/g-Math.round(p.y/g))<1e-3).length;
    const spine=[...ed._sketchLayer.node.querySelectorAll('[data-brick="brush-spine"]')].at(-1); const set=spine?JSON.parse(spine.getAttribute('data-brick-settings')||'{}'):{};
    return JSON.stringify({ cuts: cuts.length, points: line.length, onGrid, gridIn: g, lengthIn: +len.toFixed(3), fine: c.fine===true, jointIn: set.grout&&set.grout.widthIn, strokeMode: set.strokeMode, strokeLay: set.strokeLay ?? null }); })()`));
  facts.grout.cut = cut; facts.grout.wallBefore = before; facts.grout.wallAfter = after;
  if (cut && cut.jointIn) { facts.grout.removedIn2 = +(before.area - after.area).toFixed(4); facts.grout.lengthTimesJoint = +(cut.lengthIn * cut.jointIn).toFixed(4); facts.grout.ratio = +(facts.grout.removedIn2 / facts.grout.lengthTimesJoint).toFixed(3); }
  console.log('grout', JSON.stringify(facts.grout));
  await shot('3b-grout-cut-2d');
  await clickEl('brickTool_brush', 800);
}
if (DELETE && touch) {
  await ev(`(async()=>{ const ed=window.svgEditor; if (ed.zoomToFit) ed.zoomToFit(); return 1; })()`);
  const sel = await centreOf('brickSubTool_brush_select'); await tap(sel); await sleep(800);
  // a stroke brick's centre on screen
  const brick = JSON.parse(await ev(`(()=>{ const n=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="brush"]')][3]; if(!n) return 'null'; const r=n.getBoundingClientRect(); return JSON.stringify({ x: r.left+r.width/2, y: r.top+r.height/2, owner: n.getAttribute('data-brick-owner') }); })()`));
  const strokeState = () => ev(`(async()=>{ const ed=window.svgEditor; return JSON.stringify({ spines: ed._sketchLayer.node.querySelectorAll('[data-brick="brush-spine"]').length, brush: document.querySelectorAll('[data-brick-gen="1"][data-brick="brush"]').length, wall: document.querySelectorAll('[data-brick-gen="1"][data-brick="wall"]').length, undo: ed._undoStack.length, selected: (await import('/b-spline-gen/html/main/brick-panel.js')).selectedBrickElement() }); })()`).then(JSON.parse);
  facts.del = { start: await strokeState() };
  // long-press on the stroke: what the menu offers, and what its Delete does to a brick stroke
  await tap(brick, 900); await sleep(600);
  facts.del.longPress = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.context-menu-popover .context-menu-row-label')].map((e)=>e.textContent))`));
  await shot('5-long-press');
  const menuDelete = await ev(`(()=>{ const row=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r)=>/Delete/.test(r.textContent)); if(!row) return 'none'; const b=row.getBoundingClientRect(); return JSON.stringify({ x: b.left+b.width/2, y: b.top+b.height/2 }); })()`);
  if (menuDelete !== 'none') { await tap(JSON.parse(menuDelete)); await sleep(2500); }
  facts.del.afterMenuDelete = await strokeState();
  await ev(`(()=>{ document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); return 1; })()`); await sleep(400);
  // select the stroke (a tap on its brick with Select armed) -> the top bar's Delete shows
  await tap(await centreOf('brickSubTool_brush_select')); await sleep(600);
  await tap(brick); await sleep(1500);
  facts.del.selected = await strokeState();
  facts.del.button = await centreOf('brickStrokeDelete');
  await shot('6-stroke-selected-delete');
  const u0 = facts.del.selected.undo;
  if (facts.del.button && facts.del.button.shown) { await tap(facts.del.button); await sleep(2000); await steady('wall'); await sleep(1500); }
  facts.del.afterDelete = await strokeState();
  facts.del.afterDelete.undoSteps = facts.del.afterDelete.undo - u0;
  await shot('7-after-delete');
  await ev(`(()=>{ window.svgEditor.undo(); return 1; })()`); await sleep(2000); await steady('brush'); await sleep(1500);
  facts.del.afterUndo = await strokeState();
  await shot('8-after-undo');
  console.log('delete', JSON.stringify(facts.del));
}
await clickEl('editorApply', 3000); await settle();
await clickEl('viewMode_3d', 4000); await settle();
await shot('4-stroke-3d');
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify({ facts, errors }, null, 2));
console.log('errors', errors.length); console.log('done');
ws.close(); try { chrome.kill(); } catch {} process.exit(0);
