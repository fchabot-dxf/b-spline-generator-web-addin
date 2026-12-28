// Rustic on the Strokes layer (Fred 2026-12-28, "Make it work"): shots of the built app -- the Brush (Strokes layer, its default
// 1-1/4 in brick), a Striped and a Continuous stroke set (a long straight stroke, Stripes 2, and an L with a bend) drawn at
// Rustic 0 / 0.5 / 1, the 2D editor (whole board + the straight stroke magnified) and the 3D view at 820 px; + the facts (each
// stroke's lay version and frozen Rustic, its brick lengths along the straight stroke, the row live or greyed).
// Usage: node tools/repro/strokes_rustic_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8997', CDP = Number(process.argv[4] || 9597);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `strokes-rustic-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const viewport = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
};
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const tier = (t) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const strokesRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('strokes'); return 1; })()`); await sleep(900); };
const facts = { runs: {} };
const CLEAR_STROKES = `(async()=>{ const T=await import('/b-spline-gen/html/editor/editor-brick-tool.js'); const ed=window.svgEditor;
  ed._sketchLayer.node.querySelectorAll('[data-brick="brush-spine"]').forEach((n)=>n.remove()); T.forceRegenerateOwnedBrickElements(ed); return 1; })()`;
// strokes round the board's centre (in): a long straight one (Stripes 2) and an L with a bend (one course)
const STROKES = [
  { pts: [[-3.2, -2.6], [3.2, -2.6]], stripes: 2 },
  { pts: [[-3.2, 0.4], [-0.4, 0.4], [1.2, 0.9], [2.0, 2.2], [2.2, 4.2]], stripes: 1 },
];
const draw = (pts) => ev(`(async()=>{ const T=await import('/b-spline-gen/html/editor/editor-brick-tool.js'); const ed=window.svgEditor, cx=ed._mW/2, cy=ed._mH/2, pts=${JSON.stringify(pts)};
  const at=([x,y])=>({ x: cx+x, y: cy+y }); T.brickBrushHandler.start(ed, at(pts[0]));
  for (let k=1;k<pts.length;k++) for (let t=1;t<=8;t++) { const a=pts[k-1], b=pts[k]; T.brickBrushHandler.update(ed, at([a[0]+(b[0]-a[0])*t/8, a[1]+(b[1]-a[1])*t/8])); }
  await T.brickBrushHandler.finish(ed); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
const strokeFacts = () => ev(`(async()=>{ const { P }=${ST}; const ed=window.svgEditor;
  const poly=(n)=>n.getAttribute('points').trim().split(/\\s+/).map((s)=>{ const [x,y]=s.split(',').map(Number); return {x,y}; });
  const spines=[...ed._sketchLayer.node.querySelectorAll('[data-brick="brush-spine"]')];
  const owners=[...new Set(spines.map((n)=>n.getAttribute('data-brick-element')))];
  const snaps=owners.map((o)=>JSON.parse(spines.find((n)=>n.getAttribute('data-brick-element')===o).getAttribute('data-brick-settings')||'{}'));
  const bricksOf=(o)=>[...ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="brush"]')].filter((n)=>(n.getAttribute('data-brick-owner')||'').split(':')[0]===o).map(poly);
  const first=owners[0] ? bricksOf(owners[0]) : [];
  const rows=new Map(); for (const p of first) { const y=(p.reduce((s,q)=>s+q.y,0)/p.length).toFixed(2); if(!rows.has(y)) rows.set(y,[]); rows.get(y).push(p); }
  const lens=[...rows.values()].map((r)=>r.sort((a,b)=>Math.min(...a.map((q)=>q.x))-Math.min(...b.map((q)=>q.x))).map((p)=>+(Math.max(...p.map((q)=>q.x))-Math.min(...p.map((q)=>q.x))).toFixed(3)));
  return JSON.stringify({ profile: P.brickSettings.profile, rustic: (P.brickSettings.rusticByElement||{}).brush, strokes: owners.length,
    lays: snaps.map((s)=>s.strokeLay), frozenRustic: snaps.map((s)=>s.rustic), bricks: owners.map((o)=>bricksOf(o).length), straightLengths: lens,
    rowDisabled: !!document.getElementById('brickRustic_brush')?.disabled }); })()`);
const to2d = async () => { if (!(await ev('!!window.svgEditor?._sketchLayer && !!document.getElementById("brickRustic_brush")?.offsetParent'))) { await clickEl('viewMode_2d', 2500); await strokesRegion(); } };
const start = async (vw, vh, mobile) => {
  await viewport(vw, vh, mobile);
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
  console.log('tier', await tier('full'));
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
  await strokesRegion();
};
await start(820, 1000, false);
for (const [profile, btn] of [['striped', 'brickBtnProfileStripped'], ['continuous', 'brickBtnProfileContinuous']]) {
  for (const u of [0, 0.5, 1]) {
    await to2d();
    await ev(CLEAR_STROKES);
    await strokesRegion();
    await clickEl('brickTool_brush', 600);
    await clickEl(btn, 600);
    await setValue('brickRustic_brush', u, 'change', 800);
    for (const s of STROKES) {
      await ev(`(async()=>{ const { P }=${ST}; P.brickSettings.brushStripes=${s.stripes}; return 1; })()`); // the Stripes the stroke freezes
      await draw(s.pts);
    }
    const key = `820_${profile}_rustic-${u}`;
    facts.runs[key] = JSON.parse(await strokeFacts());
    console.log(key, JSON.stringify(facts.runs[key]));
    await ev(`(async()=>{ window.svgEditor.fitView && window.svgEditor.fitView(); await new Promise(r=>setTimeout(r,900)); return 1; })()`);
    await shot(`${key}_2d`);
    // the straight stroke magnified (2x): its bricks' lengths
    const box = JSON.parse(await ev(`(async()=>{ const ed=window.svgEditor; const o=[...ed._sketchLayer.node.querySelectorAll('[data-brick="brush-spine"]')][0]?.getAttribute('data-brick-element');
      let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for (const n of ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="brush"]')) { if ((n.getAttribute('data-brick-owner')||'').split(':')[0]!==o) continue; const r=n.getBoundingClientRect(); x0=Math.min(x0,r.left); y0=Math.min(y0,r.top); x1=Math.max(x1,r.right); y1=Math.max(y1,r.bottom); }
      return JSON.stringify({ x0, y0, x1, y1 }); })()`));
    { const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, box.x0 - 6), y: Math.max(0, box.y0 - 6), width: Math.min(810, box.x1 - box.x0 + 12), height: box.y1 - box.y0 + 12, scale: 2 } }); const f = `${OUT}/${key}_2d_straight.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); }
    await clickEl('editorApply', 3000); await settle();
    await clickEl('viewMode_3d', 3500); await settle();
    await ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview; p._orbit.animateTo(0, 0.35); p._needsRender = true; await new Promise((r)=>setTimeout(r,2500)); return 1; })()`);
    await shot(`${key}_3d`);
    // the 3D board magnified (2.5x): the board's own box on the canvas
    const cb = JSON.parse(await ev(`(async()=>{ const c=[...document.querySelectorAll('canvas')].map((n)=>n.getBoundingClientRect()).filter((r)=>r.width>200).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
      return JSON.stringify(c ? { x: c.left + c.width * 0.36, y: c.top + 20, w: c.width * 0.28, h: c.height - 20 } : null); })()`));
    if (cb) { const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: cb.x, y: cb.y, width: cb.w, height: cb.h, scale: 2.5 } }); const f = `${OUT}/${key}_3d_zoom.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); }
  }
}
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
