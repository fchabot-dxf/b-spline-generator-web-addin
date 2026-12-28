// Ornamental tiles on CURVED and ANGLED frames (Fred 2026-12-28: "How do ornament pieces react in angled or curved quoin
// blocks?"): templates with arcs (Arched Head, Hourglass) and angled corners (Trapezoid), the ornament presets and the
// Rosette / Fleur corner stones -- 2D, 3D whole + close-ups at the app's own resolution, and per-piece read-back.
// Usage: node tools/repro/ornament_angled_shots.mjs <outdir> <http port> <cdp port>
// (the shared helpers below are ornament_tiles_shots.mjs's)
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596), PART = process.argv[5] || 'all';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `ornament-mock-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
/** a page answer parsed, or { error } (one bad read never stops the run) */
const J = (t) => { try { return JSON.parse(t); } catch { return { error: String(t) }; } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { if (clip && clip.error) clip = null; const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 2, ...clip } } : {}) }); if (!r.result?.data) { console.log('SHOT-FAIL', n); return; } const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const viewport = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
};
await viewport(1000, 900, false);
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const tier = (t) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const lay = async () => { await clickEl('brickGenerate', 2500); };
const facts = { presets: {}, quoins: {}, card: {} };
const ornFacts = () => ev(`(async()=>{ const { P }=${ST}; const f=[...document.querySelectorAll('[data-brick="frame"]')];
  const orn=f.filter((n)=>n.hasAttribute('data-brick-ornament')), ids={};
  for (const n of orn) { const o=JSON.parse(n.getAttribute('data-brick-ornament')); const k=o.id+(o.profile?':'+o.profile:''); ids[k]=(ids[k]||0)+1; }
  const note=document.getElementById('brickFrameOptionsNote'), qn=document.getElementById('brickFrameQuoinNote');
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, quoin: P.brickSettings.frameQuoin ?? null, frameBricks: f.length, ornamentPieces: orn.length, ids,
    look: f.filter((n)=>n.hasAttribute('data-brick-quoin-look')).map((n)=>n.getAttribute('data-brick-quoin-look')).slice(0,1),
    note: note && note.style.display!=='none' ? note.textContent : '', quoinNote: qn && qn.style.display!=='none' ? qn.textContent : '' }); })()`);
// the live height mask read back off the drawn pieces (data-brick-ornament): the spread of the mask inside each ornament piece
// vs a plain piece of the same frame (the 3D carves what this returns)
const maskReadBack = () => ev(`(async()=>{ const M=await import('/b-spline-gen/html/editor/editor-brick-height-mask.js');
  const ed=window.svgEditor, node=ed._sketchLayer.node, el=node.querySelector('[data-brick="frame"][data-brick-ornament]') || node.querySelector('[data-brick="frame"][data-brick-quoin-look]');
  if (!el) return JSON.stringify({ error: 'no ornament piece or quoin stone drawn' });
  const layer=(ed._layers||[]).find((l)=>l && l.id===el.getAttribute('data-layer'));
  const { P }=${ST}, W=Number(P.widthIn)||9, H=Number(P.heightIn)||12, NX=Math.round(W/0.02)+1, NZ=Math.round(H/0.02)+1;
  const m=await M.rasterizeBrickHeightMask(ed, layer, NX, NZ, W, H, {});
  const at=(x,y)=>m.body[Math.round((1-y/H)*(NZ-1))*NX+Math.round((x/W)*(NX-1))];
  const pts=(n)=>n.getAttribute('points').trim().split(/\\s+/).map((p)=>p.split(',').map(Number));
  const spread=(n)=>{ const P2=pts(n), xs=P2.map((p)=>p[0]), ys=P2.map((p)=>p[1]); const v=[]; for(let i=3;i<17;i++) for(let j=3;j<17;j++){ v.push(at(Math.min(...xs)+i/20*(Math.max(...xs)-Math.min(...xs)), Math.min(...ys)+j/20*(Math.max(...ys)-Math.min(...ys)))); } return Math.max(...v)-Math.min(...v); };
  const orn=[...node.querySelectorAll('[data-brick="frame"][data-brick-ornament]')], plain=[...node.querySelectorAll('[data-brick="frame"]:not([data-brick-ornament])')].filter((n)=>pts(n).length===4);
  const s=orn.slice(0,12).map(spread), p=plain.slice(0,12).map(spread), rel=Number(P.brickSettings && P.brickSettings.reliefIn)||0.125; // body = inches / the set's reliefIn (rasterizeBrickHeightMask)
  const stones=[...node.querySelectorAll('[data-brick="frame"][data-brick-quoin-look]')].filter((n)=>(n.getAttribute('data-brick-quoin-look')||'').includes('"motif"'));
  return JSON.stringify({ reliefIn: rel, quoinMotifSpreadIn: stones.slice(0,4).map((n)=>+(spread(n)*rel).toFixed(4)), ornamentSpreadIn: s.map((v)=>+(v*rel).toFixed(4)), plainSpreadIn: p.map((v)=>+(v*rel).toFixed(4)) }); })()`);
const resolution = (v) => setValue('spacing', v, 'change', 2500);
const closeCam3d = async (W, H, ySign, x, y, r) => J(await ev(`(async()=>{ const p=window.__preview, o=p._orbit, T=window.THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(0.5, 0, 0.3, 'ZXY')); o._targetOrb.r = ${r};
  o._targetOrb.target.set(${-W / 2} + ${x}, ${ySign} * (${H / 2} - ${y}), o._targetOrb.target.z || 0);
  await new Promise((r)=>setTimeout(r,2500));
  const c=[...document.querySelectorAll('canvas')].map((n)=>n.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return JSON.stringify({ x: c.left, y: c.top, width: c.width, height: c.height }); })()`));
const to2d = async () => { if (!(await ev('!!document.getElementById("brickGenerate")?.offsetParent'))) { await clickEl('viewMode_2d', 2500); await frameRegion(); } };
const shoot3d = async (name, extra) => {
  await clickEl('editorApply', 3000); await settle();
  await clickEl('viewMode_3d', 3500); await settle();
  await shot(`${name}_3d`);
  await shot(`${name}_3d_corner`, { ...(await cornerCam3d(9, 12, Y_SIGN)), scale: 1 });
  if (extra) await extra();
  await clickEl('viewMode_2d', 2500); await frameRegion();
};

// the frame's top-left corner on screen (the laid frame bricks' own extent), for the zoomed 2D shot
const cornerClip2d = async () => J(await ev(`(()=>{ const f=[...document.querySelectorAll('[data-brick="frame"]')].map((n)=>n.getBoundingClientRect()).filter((r)=>r.width>0);
  const x0=Math.min(...f.map((r)=>r.left)), y0=Math.min(...f.map((r)=>r.top)), x1=Math.max(...f.map((r)=>r.right));
  const s=(x1-x0)*0.34; return JSON.stringify({ x: Math.max(0, x0-4), y: Math.max(0, y0-4), width: s, height: s }); })()`));
// 3D: the camera brought over the top-left corner (a raking tilt so a raised stone's sides and a cut edge read), the canvas shot
const cornerCam3d = async (W, H, ySign) => J(await ev(`(async()=>{ const p=window.__preview, o=p._orbit, T=window.THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(0.55, 0, 0.35, 'ZXY')); o._targetOrb.r = 9;
  o._targetOrb.target.set(${-W / 2 + 2.2}, ${ySign} * ${H / 2 - 2.2}, o._targetOrb.target.z || 0);
  await new Promise((r)=>setTimeout(r,2500));
  const c=[...document.querySelectorAll('canvas')].map((n)=>n.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return JSON.stringify({ x: c.left, y: c.top, width: c.width, height: c.height }); })()`));
const Y_SIGN = Number(process.env.QUOIN_Y_SIGN || 1);
// boot: a fresh 9x12 portrait board in the Full tier, a Bricks layer, the Frame region
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await setValue('widthIn', 9, 'change', 1500); await setValue('heightIn', 12, 'change', 1500);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await setValue('editorFrameTemplate', '', 'change', 2500);
await frameRegion();

// one piece's read-back: the mask spread inside it (inches) and how much of its motif frame (the u/v box the motif is laid
// in) the piece's outline covers -- 1 = a rectangle; under 1 = the motif is clipped by the outline (a curve, a mitre, a slant)
const pieceFacts = (sel, limit) => ev(`(async()=>{ const M=await import('/b-spline-gen/html/editor/editor-brick-height-mask.js'), O=await import('/b-spline-gen/html/core/bricks/ornaments.js');
  const ed=window.svgEditor, node=ed._sketchLayer.node, els=[...node.querySelectorAll(${JSON.stringify(sel)})];
  if (!els.length) return JSON.stringify({ error: 'none: ' + ${JSON.stringify(sel)} });
  const layer=(ed._layers||[]).find((l)=>l && l.id===els[0].getAttribute('data-layer'));
  const { P }=${ST}, W=Number(P.widthIn)||9, H=Number(P.heightIn)||12, NX=Math.round(W/0.01)+1, NZ=Math.round(H/0.01)+1;
  const m=await M.rasterizeBrickHeightMask(ed, layer, NX, NZ, W, H, {}), rel=Number(P.brickSettings && P.brickSettings.reliefIn)||0.125;
  const at=(x,y)=>m.body[Math.round((1-y/H)*(NZ-1))*NX+Math.round((x/W)*(NX-1))];
  const pts=(n)=>n.getAttribute('points').trim().split(/\\s+/).map((p)=>{ const [x,y]=p.split(',').map(Number); return { x, y }; });
  const area=(Q)=>Math.abs(Q.reduce((a,p,i)=>{ const q=Q[(i+1)%Q.length]; return a+p.x*q.y-q.x*p.y; },0))/2;
  const inside=(Q,x,y)=>{ let c=false; for(let i=0,j=Q.length-1;i<Q.length;j=i++){ if(((Q[i].y>y)!==(Q[j].y>y)) && x<(Q[j].x-Q[i].x)*(y-Q[i].y)/(Q[j].y-Q[i].y)+Q[i].x) c=!c; } return c; };
  return JSON.stringify(els.slice(0, ${limit}).map((n)=>{ const Q=pts(n), o=n.hasAttribute('data-brick-ornament') ? JSON.parse(n.getAttribute('data-brick-ornament')) : null;
    const look=n.getAttribute('data-brick-quoin-look'), id=o ? o.id : look ? JSON.parse(look).motif : null, up=o && o.up ? o.up : { x:0, y:-1 };
    const fr=O.ornamentFrame(Q, up, (O.ORNAMENT_MOTIFS[id]||{}).cellAspect||1);
    const v=[]; const xs=Q.map((p)=>p.x), ys=Q.map((p)=>p.y), x0=Math.min(...xs), y0=Math.min(...ys), x1=Math.max(...xs), y1=Math.max(...ys);
    for(let i=1;i<40;i++) for(let j=1;j<40;j++){ const x=x0+i/40*(x1-x0), y=y0+j/40*(y1-y0); if(inside(Q,x,y)) v.push(at(x,y)); }
    const c={ x: xs.reduce((a,b)=>a+b,0)/xs.length, y: ys.reduce((a,b)=>a+b,0)/ys.length };
    return { id, vertices: Q.length, centre: { x:+c.x.toFixed(2), y:+c.y.toFixed(2) }, motifBox: { u:+fr.lenU.toFixed(3), v:+fr.lenV.toFixed(3), cells: fr.n },
      coverOfMotifBox: +(area(Q)/(fr.lenU*fr.lenV)).toFixed(3), maskSpreadIn: +((Math.max(...v)-Math.min(...v))*rel).toFixed(4) }; })); })()`);
const allFacts = {};
const cases = [
  ['mock_curved_arch_bead', 'template_18', 'ornamental', 1, null, '[data-brick="frame"][data-brick-ornament]'],
  ['mock_tapered_hourglass_lozenge_rosette', 'template_1', 'ornamental_bold', 1.25, null, '[data-brick="frame"][data-brick-ornament]'],
  ['mock_angled_trapezoid_bead_border', 'template_20', 'ornamental_bold', 1.25, 'bead_border', '[data-brick="frame"][data-brick-quoin-look]'],
  ['mock_angled_trapezoid_lozenge', 'template_20', 'ornamental_bold', 1.25, 'lozenge', '[data-brick="frame"][data-brick-quoin-look]'],
  ['mock_angled_trapezoid_rosette_fixed', 'template_20', 'ornamental_bold', 1.25, 'rosette', '[data-brick="frame"][data-brick-quoin-look]'],
  ['mock_curved_arch_rosette_fixed', 'template_18', 'ornamental', 1, 'rosette', '[data-brick="frame"][data-brick-quoin-look]'],
  ['mock_curved_arch_bead_border', 'template_18', 'ornamental', 1, 'bead_border', '[data-brick="frame"][data-brick-quoin-look]'],
];
for (const [name, tpl, tile, size, quoin, sel] of cases) {
  await to2d();
  await setValue('editorFrameTemplate', tpl, 'change', 3000);
  await frameRegion();
  await clickEl(`brickFramePreset_${tile}`, 1200);
  await setValue('brickSize', size, 'change', 1500);
  if (quoin === 'bead_border' || quoin === 'lozenge') await ev(`(async()=>{ const B=${BP}; const Q=await import('/b-spline-gen/html/core/bricks/quoin-types.js'); B.setFrameQuoin({ ...Q.quoinParamsOf('rosette'), type:'custom', motif:${JSON.stringify(quoin)}, size:1.75 }); return 1; })()`);
  else await clickEl(`brickFrameQuoin_${quoin || 'none'}`, 1200);
  await lay();
  const f = J(await ornFacts());
  // curved / non-rectangular pieces first (the question), then the rest
  const pieces = J(await pieceFacts(sel, 400));
  const list = Array.isArray(pieces) ? pieces.sort((a, b) => a.coverOfMotifBox - b.coverOfMotifBox) : pieces;
  allFacts[name] = { template: tpl, preset: f.preset, quoin: f.quoin, ornamentPieces: f.ornamentPieces, ids: f.ids, note: f.note, quoinNote: f.quoinNote,
    pieces: Array.isArray(list) ? list.slice(0, 8) : list, rectangularShare: Array.isArray(list) ? +(list.filter((p) => p.coverOfMotifBox > 0.97).length / Math.max(1, list.length)).toFixed(2) : null };
  console.log(name, JSON.stringify(allFacts[name]).slice(0, 600));
  await shot(`${name}_2d`);
  await clickEl('editorApply', 3000); await settle();
  await clickEl('viewMode_3d', 3500); await settle();
  await shot(`${name}_3d`);
  const target = Array.isArray(list) && list[0] ? list[0].centre : { x: 1.5, y: 1.5 };
  await shot(`${name}_3d_closeup`, { ...(await closeCam3d(9, 12, Y_SIGN, target.x, target.y, 2.6)), scale: 1 });
  await clickEl('viewMode_2d', 2500); await frameRegion();
}
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts: allFacts, errors }, null, 2));
console.log('errors', errors.length);
ws.close(); process.exit(0);
