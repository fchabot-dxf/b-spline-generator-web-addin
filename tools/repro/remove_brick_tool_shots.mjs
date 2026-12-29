// The Remove tool (Fred 2026-12-28): a fresh board, + Brick, the Wall region, the Remove tool tapped with a REAL touch at 390 px,
// three wall bricks tapped (real touch), then: the count, the carve at a removed spot, a setting change and Generate (the bricks
// stay out), Undo / Redo of a 4th tap, a removed spot tapped back, the 3D view, a brick size whose joints cross a record (the
// stale note), Apply + reload (the records and the removed spots kept). A shot per step + the facts -> <outdir>/<tag>_facts.json.
// Usage: node tools/repro/remove_brick_tool_shots.mjs <outdir> <http port> <cdp port> <W> <H> <tag>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Headless Chrome, its PID killed at the end.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { touchSeq } from '../brick-matrix/touch.mjs';

const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8995', CDP = Number(process.argv[4] || 9595);
const W = Number(process.argv[5] || 390), H = Number(process.argv[6] || 844), TAG = process.argv[7] || `${W}x${H}`;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `remove-brick-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description?.split('\n')[0]); });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const evJ = async (e) => JSON.parse(await ev(e));
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()' });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = "await import('/b-spline-gen/html/core/state.js')";
const PANEL = "await import('/b-spline-gen/html/main/brick-panel.js')";
const TOOL = "await import('/b-spline-gen/html/editor/editor-brick-tool.js')";
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; if (b.getBoundingClientRect().height===0) return 'HIDDEN'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
// a REAL input at a screen point: a touch on the phone, a mouse click on a desktop
const tapAt = async (x, y) => {
  if (phone) { await touchSeq({ send, sleep }, [[x, y]]); return; }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
};
/** a real tap on element `elId`'s centre, only when it is what the finger hits there */
const realTap = async (elId) => {
  const at = await evJ(`JSON.stringify((()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return { miss: 'MISSING' };
    e.scrollIntoView && e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r=e.getBoundingClientRect(); if(!r.width) return { miss: 'HIDDEN' };
    const x=r.left+r.width/2, y=r.top+r.height/2, h=document.elementFromPoint(x, y); return h && (h===e || e.contains(h)) ? { x, y, w: r.width, h: r.height } : { miss: 'COVERED by ' + (h && (h.id || h.className || h.tagName)) }; })())`);
  if (at.miss) return at.miss;
  await tapAt(at.x, at.y);
  return `ok ${Math.round(at.w)}x${Math.round(at.h)}`;
};
const drawerUp = async () => {
  const r = await ev(`(()=>{ const h=document.querySelector('.editor-drawer-handle'); if(!h) return null; const b=h.getBoundingClientRect(); return [b.left+b.width/2, b.top+b.height/2]; })()`);
  if (!r) return;
  const [x, y] = r, to = Math.round(H * 0.5);
  await touchSeq({ send, sleep }, Array.from({ length: 9 }, (_, k) => [x, y + (to - y) * k / 8]));
  await sleep(800);
};
const waitIdle = async () => { await sleep(1200); await settle(); await sleep(1500); await settle(); };
// the board's wall bricks as screen boxes + their board-inch centroid
const wallBricks = () => evJ(`JSON.stringify((()=>{ const ns=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="wall"][data-brick-gen="1"]')];
  return ns.map((n)=>{ const r=n.getBoundingClientRect(); const pts=n.getAttribute('points').trim().split(/\\s+/).map(p=>p.split(',').map(Number));
    return { sx: r.left+r.width/2, sy: r.top+r.height/2, w: r.width, h: r.height, cx: pts.reduce((a,p)=>a+p[0],0)/pts.length, cy: pts.reduce((a,p)=>a+p[1],0)/pts.length }; }); })())`);
const coverAt = (pts) => evJ(`(async()=>{ const g=${TOOL}; const ns=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="wall"][data-brick-gen="1"]')];
  const poly=(n)=>n.getAttribute('points').trim().split(/\\s+/).map(p=>{ const [x,y]=p.split(',').map(Number); return {x,y}; });
  const geo=await import('/b-spline-gen/html/core/bricks/geometry.js');
  return JSON.stringify(${JSON.stringify(pts)}.map((p)=>ns.filter((n)=>geo.pointInPolygon(p.x,p.y,poly(n))).length)); })()`);
const state = (label) => evJ(`(async()=>{ const p=${PANEL}; const s=p.removeState(); const ed=window.svgEditor;
  return JSON.stringify({ label: ${JSON.stringify(label)}, records: s.records.length, removed: s.removed, stale: s.stale, wall: ed._sketchLayer.node.querySelectorAll('[data-brick="wall"][data-brick-gen="1"]').length,
    undo: (ed._undoStack||[]).length, mode: ed._currentMode, count: document.getElementById('brickRemoveCount')?.textContent || null, staleNote: document.getElementById('brickRemoveStale')?.textContent || null,
    layNote: [...document.querySelectorAll('[data-brick-lay-warnings]')].map(e=>e.textContent).filter(Boolean)[0] || null }); })()`);
// the carved height at board point p (the main build's heights; both row conventions, as the check measured them)
const heightAt = (p) => evJ(`(async()=>{ const s=${ST}; const r=s.lastResult; const g=window.__preview._lastGrid; const i=Math.round(${p.x}/g.W*(g.nx-1));
  const jA=Math.round(${p.y}/g.H*(g.nz-1)), jB=(g.nz-1)-jA; return JSON.stringify({ gen: s.lastResultGeneration, a: +r.heights[jA*r.nx+i].toFixed(4), b: +r.heights[jB*r.nx+i].toFixed(4) }); })()`);
const facts = { steps: [] };
// a zoomed shot of the editor canvas (the SVG re-rasterised at `scale`)
const canvasShot = async (n, scale = 2.5) => {
  const r = await evJ(`JSON.stringify((()=>{ const s=window.svgEditor._sketchLayer.node.ownerSVGElement.getBoundingClientRect(); return { x: s.left, y: s.top, w: s.width, h: s.height }; })())`);
  const top = Math.max(0, r.y), bottom = Math.min(H, r.y + r.h);
  const res = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r.x), y: top, width: Math.min(W, r.w), height: bottom - top, scale } });
  const f = `${OUT}/${TAG}_${n}.png`; writeFileSync(f, Buffer.from(res.result.data, 'base64')); console.log('shot', f);
};
/** the wall brick whose centroid is nearest board point (x, y) */
const brickNear = async (x, y) => (await wallBricks()).reduce((best, b) => (Math.hypot(b.cx - x, b.cy - y) < Math.hypot(best.cx - x, best.cy - y) ? b : best));
const log = async (label, extra = {}) => { const s = { ...(await state(label)), ...extra }; facts.steps.push(s); console.log(JSON.stringify(s)); return s; };

// ---- a fresh board with a Wall
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
if (phone) await drawerUp();
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 4000); await waitIdle();
await ev(`(async()=>{ const t=[...document.querySelectorAll('[aria-label="Show the layers"]')].find(e=>e.getBoundingClientRect().height>0); if (t) { t.click(); await new Promise(r=>setTimeout(r,800)); } return !!t; })()`);
const rows = await evJ(`JSON.stringify([...document.querySelectorAll('[id^="edStackRow_bricks__"]')].map(e=>({ id: e.id, t: e.textContent.trim() })))`);
const wallRow = (rows.find((r) => /wall/i.test(r.t)) || {}).id;
console.log('wall row', wallRow, await realTap(wallRow)); await sleep(1200);
const bricks0 = await wallBricks();
// the toolbar facts: every shown tool's box (one line?), the Remove button's size
facts.toolbar = await evJ(`JSON.stringify((()=>{ const vis=(e)=>!!e && e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none';
  const tools=[...document.querySelectorAll('#editorToolbarBrick button')].filter(vis);
  return { tools: tools.map(b=>{ const r=b.getBoundingClientRect(); return { id: b.id, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }),
    rows: [...new Set(tools.map(b=>Math.round(b.getBoundingClientRect().top)))].length, viewport: innerWidth }; })())`);
console.log('toolbar', JSON.stringify(facts.toolbar));
facts.removeTap = await realTap('brickTool_remove'); await sleep(1000);
await log('armed');
await shot('1-toolbar-remove-armed');

// ---- three wall bricks tapped (real input), one at a time
const pick = [];
for (const [x, y] of [[2.4, 2.9], [3.5, 4.5], [4.4, 6.3]]) pick.push(await brickNear(x, y));
const spots = pick.map((b) => ({ x: b.cx, y: b.cy }));
const nb = await brickNear(spots[1].x, spots[1].y - 0.4); // the brick a course above the middle one (not removed)
const neighbour = { x: nb.cx, y: nb.cy };
// the carve BEFORE: Apply the laid wall (the main build carves it), then back into the editor with the tool armed
await realTap('editorApply'); await waitIdle(); await sleep(2000); await settle();
const h0 = { spot: await heightAt(spots[1]), neighbour: await heightAt(neighbour) };
await ev(`(async()=>{ const s=${ST}; const r=s.lastResult; window.__h0 = { h: Array.from(r.heights), nx: r.nx }; })()`);
await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await waitIdle();
if ((await state('x')).mode !== 'brickRemove') { console.log('re-arm', await realTap(wallRow)); await sleep(800); console.log(await realTap('brickTool_remove')); await sleep(800); }
for (const b of pick) Object.assign(b, await brickNear(b.cx, b.cy)); // their screen boxes after the reopen
for (const [k, b] of pick.entries()) { await tapAt(b.sx, b.sy); await waitIdle(); await log(`tap${k + 1}`); }
facts.cover3 = await coverAt(spots);
console.log('cover after 3 taps', JSON.stringify(facts.cover3));
await shot('2-wall-3-removed-2d');
await canvasShot('2b-wall-3-removed-2d-zoom');
await ev(`(async()=>{ const t=${TOOL}; window.__rp = t.removedBrickPolygons(window.svgEditor).wall; })()`);

// ---- the carve: Apply, then the main build's heights at the middle removed spot and a course above it (not removed)
await realTap('editorApply'); await waitIdle(); await sleep(2000); await settle();
facts.carve = { before: h0, after: { spot: await heightAt(spots[1]), neighbour: await heightAt(neighbour) } };
console.log('carve', JSON.stringify(facts.carve));
// the whole height grid before vs after, in both row conventions: changed cells inside the removed bricks (+ a joint) vs outside
facts.carveDiff = await evJ(`(async()=>{ const s=${ST}; const r=s.lastResult; const g=window.__preview._lastGrid; const h0=window.__h0; const geo=await import('/b-spline-gen/html/core/bricks/geometry.js');
  const polys=window.__rp||[]; const near=(x,y)=>polys.some((P)=>geo.pointInPolygon(x,y,P)||P.some((q,k)=>{ const a=P[k],b=P[(k+1)%P.length]; const dx=b.x-a.x,dy=b.y-a.y,L=dx*dx+dy*dy||1; let t=((x-a.x)*dx+(y-a.y)*dy)/L; t=Math.max(0,Math.min(1,t)); return Math.hypot(a.x+t*dx-x,a.y+t*dy-y)<0.08; }));
  const out={ nx:r.nx, nz:g.nz, sameSize: h0.h.length===r.heights.length, polys: polys.length };
  for (const conv of ['a','b']) { let ins=0, outs=0, sb=0, sa=0, n=0; const ex=[];
    for (let j=0;j<g.nz;j++) for (let i=0;i<r.nx;i++) { const k=j*r.nx+i; const x=i/(r.nx-1)*g.W; const y=(conv==='a'? j : (g.nz-1-j))/(g.nz-1)*g.H;
      const inside=polys.some((P)=>geo.pointInPolygon(x,y,P)); if (inside) { sb+=h0.h[k]; sa+=r.heights[k]; n++; }
      if (Math.abs(h0.h[k]-r.heights[k])>1e-6) { if (near(x,y)) ins++; else { outs++; if (ex.length<5) ex.push([+x.toFixed(2),+y.toFixed(2),+h0.h[k].toFixed(3),+r.heights[k].toFixed(3)]); } } }
    out[conv]={ changedNearRemoved: ins, changedElsewhere: outs, examplesElsewhere: ex, insideCells: n, meanInsideBefore: n? +(sb/n).toFixed(4):null, meanInsideAfter: n? +(sa/n).toFixed(4):null }; }
  return JSON.stringify(out); })()`);
console.log('carveDiff', JSON.stringify(facts.carveDiff));
// ---- 3D: the main view, zoomed in on the board's middle (a real wheel)
await ev(`(async()=>{ const b=document.getElementById('viewMode_3d'); if (b) b.click(); await new Promise(r=>setTimeout(r,1500)); })()`);
const c3 = await evJ(`JSON.stringify((()=>{ const c=window.__preview && window.__preview.renderer ? window.__preview.renderer.domElement : document.querySelector('canvas'); const r=c.getBoundingClientRect(); return { x: r.left+r.width/2, y: r.top+r.height/2 }; })())`);
for (let k = 0; k < 2; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c3.x, y: c3.y, deltaX: 0, deltaY: -100 }); await sleep(150); }
await sleep(1200);
await shot('4-wall-3-removed-3d');
await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await waitIdle();
if ((await state('x')).mode !== 'brickRemove') { console.log('re-arm', await realTap(wallRow)); await sleep(800); console.log(await realTap('brickTool_remove')); await sleep(800); }
await log('back-in-2d-after-apply', { cover: await coverAt(spots) });

// ---- Generate (a new seed) and a small setting change (the joint, 0.005 in): the three stay out
await clickEl('brickGenerate', 2500); await waitIdle(); await log('after-generate', { cover: await coverAt(spots) });
await shot('3-after-generate-2d');
const joint = await ev(`Number(document.getElementById('brickGroutWidth').value)`);
await ev(`(()=>{ const i=document.getElementById('brickGroutWidth'); i.value='${Math.round((joint + 0.005) * 1000) / 1000}'; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true})); })()`);
await waitIdle(); await log('after-joint-change', { joint, cover: await coverAt(spots) });

// ---- a 4th tap, Undo, Redo, Undo (one step per tap)
const b4 = (await wallBricks())[Math.floor(bricks0.length * 0.15)];
await tapAt(b4.sx, b4.sy); await waitIdle(); await log('tap4');
await realTap('editorUndo'); await waitIdle(); await log('undo');
await realTap('editorRedo'); await waitIdle(); await log('redo');
await realTap('editorUndo'); await waitIdle(); await log('undo-again');

// ---- a removed spot tapped back, then removed again (toggle)
const back = await evJ(`(async()=>{ const p=${PANEL}; const t=${TOOL}; const polys=t.removedBrickPolygons(window.svgEditor).wall; const ed=window.svgEditor;
  const svg=ed._sketchLayer.node.ownerSVGElement; const pt=svg.createSVGPoint(); const poly=polys[0]; pt.x=poly.reduce((a,q)=>a+q.x,0)/poly.length; pt.y=poly.reduce((a,q)=>a+q.y,0)/poly.length;
  const sp=pt.matrixTransform(ed._sketchLayer.node.getScreenCTM()); return JSON.stringify({ sx: sp.x, sy: sp.y, x: pt.x, y: pt.y }); })()`);
await tapAt(back.sx, back.sy); await waitIdle(); await log('tap-back', { coverBack: await coverAt([back]) });
await tapAt(back.sx, back.sy); await waitIdle(); await log('tap-again', { coverBack: await coverAt([back]) });


// ---- a brick size whose joints cross a record: the stale note
for (const size of [0.8, 0.85, 0.9, 0.95, 1.0, 1.1, 1.2, 0.7, 0.65]) {
  await ev(`(()=>{ const i=document.getElementById('brickSize'); i.value='${size}'; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await waitIdle();
  const s = await log(`size-${size}`);
  if (s.stale > 0) { facts.staleAt = size; break; }
}
await shot('5-stale-note');
await canvasShot('5b-stale-note-zoom');

// ---- Apply + reload: the records and the removed spots kept
const before = await state('pre-apply');
await realTap('editorApply'); await waitIdle();
await send('Page.reload', {}); await sleep(1500); await booted();
await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await waitIdle();
const after = await log('after-reload');
facts.reloadKept = before.records === after.records && before.removed === after.removed;
await shot('6-after-reload');
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify({ facts, errors }, null, 2));
console.log('errors', errors.length, errors.slice(0, 5)); console.log('done');
ws.close(); try { process.kill(chrome.pid); } catch {} process.exit(0);
