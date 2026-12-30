// Corner ornament always shows (Fred 2026-12-29, "just display it, why is it a problem"): the built app, Twin soldier +
// Corners Rosette (Bold rosette) on a small portrait board. Reads each laid corner stone (its size, its look), the Corners
// note, the live height mask inside the stone and the 3D heights inside it at the app's own Display resolution; shots of the
// 2D corner and a 3D close-up of the top-left corner.
// Usage: node tools/repro/corner_ornament_show_shots.mjs <outdir> <http port> <cdp port> <tag> [W H size template]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596), TAG = process.argv[5] || 'now';
const W = Number(process.argv[6] || 4.5), H = Number(process.argv[7] || 6.5), SIZE = process.argv[8] || '', TEMPLATE = process.argv[9] || '';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `corner-ornament-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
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
await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
// the laid stones: size, look, the Corners note; the live height mask (what the 3D carves) inside each, and the 3D heights
const facts = () => ev(`(async()=>{ const { P, lastResult }=${ST}; const M=await import('/b-spline-gen/html/editor/editor-brick-height-mask.js');
  const ed=window.svgEditor, node=ed._sketchLayer.node;
  const pts=(n)=>n.getAttribute('points').trim().split(/\\s+/).map((p)=>p.split(',').map(Number));
  const stones=[...node.querySelectorAll('[data-brick="frame"][data-brick-quoin-look]')].filter((n)=>(n.getAttribute('data-brick-quoin-look')||'').includes('"motif"'));
  const qn=document.getElementById('brickFrameQuoinNote');
  const W=Number(P.widthIn), H=Number(P.heightIn), sp=Number(P.spacing), NX=Math.round(W/sp)+1, NZ=Math.round(H/sp)+1;
  const layer=stones[0] && (ed._layers||[]).find((l)=>l && l.id===stones[0].getAttribute('data-layer'));
  const m=layer ? await M.rasterizeBrickHeightMask(ed, layer, NX, NZ, W, H, {}) : null;
  const rel=Number(P.brickSettings && P.brickSettings.reliefIn)||0.125;
  const R=lastResult, hs=R && (R.heights || R.cleanHeights);
  const inside=(x,y,poly)=>{ let c=false; for(let i=0,j=poly.length-1;i<poly.length;j=i++){ const a=poly[i], b=poly[j]; if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) c=!c; } return c; };
  const per=stones.map((n)=>{ const poly=pts(n), xs=poly.map((p)=>p[0]), ys=poly.map((p)=>p[1]), x0=Math.min(...xs), x1=Math.max(...xs), y0=Math.min(...ys), y1=Math.max(...ys);
    const mv=[], hv=[]; const mg=0.12*(x1-x0);
    for (let x=x0+mg; x<=x1-mg; x+=sp/2) for (let y=y0+mg; y<=y1-mg; y+=sp/2) { if(!inside(x,y,poly)) continue;
      if (m) mv.push(m.body[Math.round((1-y/H)*(NZ-1))*NX+Math.round((x/W)*(NX-1))]*rel);
      if (hs && R.nx && R.nz) { const k=Math.round((1-y/H)*(R.nz-1))*R.nx+Math.round((x/W)*(R.nx-1)); hv.push(hs[k]-(R.baseHeights?R.baseHeights[k]:0)); } }
    const rg=(v)=>v.length?+(Math.max(...v)-Math.min(...v)).toFixed(4):null;
    // the 3D's stamp (heights - the terrain) against the mask, point by point: the share of the mask's own spread it keeps
    const mean=(v)=>v.reduce((a,b)=>a+b,0)/v.length, sd=(v)=>{ const m0=mean(v); return Math.sqrt(mean(v.map((x)=>(x-m0)*(x-m0)))); };
    if (hv.length>3) { // the stone's own tilt and the terrain's slope taken off (a least-squares plane over the samples)
      const X=[], Y=[]; for (let x=x0+mg; x<=x1-mg; x+=sp/2) for (let y=y0+mg; y<=y1-mg; y+=sp/2) if(inside(x,y,poly)) { X.push(x); Y.push(y); }
      const n=hv.length, mx=mean(X), my=mean(Y), mz=mean(hv); let sxx=0,sxy=0,syy=0,sxz=0,syz=0;
      for (let i=0;i<n;i++){ const dx=X[i]-mx, dy=Y[i]-my, dz=hv[i]-mz; sxx+=dx*dx; sxy+=dx*dy; syy+=dy*dy; sxz+=dx*dz; syz+=dy*dz; }
      const det=sxx*syy-sxy*sxy||1, a=(sxz*syy-syz*sxy)/det, b=(syz*sxx-sxz*sxy)/det;
      for (let i=0;i<n;i++) hv[i]-=mz+a*(X[i]-mx)+b*(Y[i]-my);
    }
    let corr=null; if (hv.length===mv.length && mv.length>2) { const a=mean(mv), b=mean(hv); let num=0; for (let i=0;i<mv.length;i++) num+=(mv[i]-a)*(hv[i]-b); corr=+(num/(mv.length*sd(mv)*sd(hv)||1)).toFixed(3); }
    return { w:+(x1-x0).toFixed(3), h:+(y1-y0).toFixed(3), verts: poly.length, maskRangeIn: rg(mv), maskSdIn: mv.length?+sd(mv).toFixed(4):null, stamp3dRangeIn: rg(hv), stamp3dSdIn: hv.length?+sd(hv).toFixed(4):null, corr, samples: mv.length }; });
  return JSON.stringify({ board: [W,H], spacing: sp, grid: R ? [R.nx,R.nz] : null, preset: P.brickSettings.frameBandPreset, quoin: P.brickSettings.frameQuoin ?? null,
    size: document.getElementById('brickSize')?.value, look: stones[0] && stones[0].getAttribute('data-brick-quoin-look'), quoinNote: qn && qn.style.display!=='none' ? qn.textContent : '', stones: per }); })()`);
const cornerClip2d = async () => J(await ev(`(()=>{ const f=[...document.querySelectorAll('[data-brick="frame"][data-brick-quoin-look]')].map((n)=>n.getBoundingClientRect()).filter((r)=>r.width>0).sort((a,b)=>a.left+a.top-b.left-b.top);
  const r=f[0]; if(!r) return JSON.stringify({error:'no stone'}); const s=Math.max(r.width,r.height)*2.2; return JSON.stringify({ x: Math.max(0, r.left-s*0.15), y: Math.max(0, r.top-s*0.15), width: s, height: s }); })()`));
const Y_SIGN = Number(process.env.QUOIN_Y_SIGN || 1);
const closeCam3d = async (x, y, r) => J(await ev(`(async()=>{ const p=window.__preview, o=p._orbit, T=window.THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(0.5, 0, 0.3, 'ZXY')); o._targetOrb.r = ${r};
  o._targetOrb.target.set(${-W / 2} + ${x}, ${Y_SIGN} * (${H / 2} - ${y}), o._targetOrb.target.z || 0);
  await new Promise((r)=>setTimeout(r,2500));
  const c=[...document.querySelectorAll('canvas')].map((n)=>n.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return JSON.stringify({ x: c.left, y: c.top, width: c.width, height: c.height }); })()`));

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await ev(`(async()=>{ const b=document.getElementById('uiTierFull'); if(b) b.click(); await new Promise(r=>setTimeout(r,700)); return 1; })()`);
if (TEMPLATE) await setValue('frameTemplate', TEMPLATE, 'change', 2500); // the main app's frame (the hourglass: template_1)
await setValue('widthIn', W, 'change', 1500); await setValue('heightIn', H, 'change', 1500);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
if (!TEMPLATE) await setValue('editorFrameTemplate', '', 'change', 2500);
await frameRegion();
await clickEl('brickFramePreset_twin', 1500);
if (SIZE) await setValue('brickSize', SIZE, 'change', 1500);
await clickEl('brickFrameQuoin_rosette', 1500);
await clickEl('brickGenerate', 2500);
const f2d = J(await facts());
console.log('2d', JSON.stringify(f2d));
await shot(`${TAG}_2d`);
await shot(`${TAG}_2d_corner`, await cornerClip2d());
await clickEl('editorApply', 3000); await settle();
if (process.env.SPACING) await setValue('spacing', process.env.SPACING, 'change', 2500); // a Display resolution to compare (RESOLUTIONS val)
await clickEl('viewMode_3d', 3500); await settle();
const f3d = J(await facts());
console.log('3d', JSON.stringify(f3d));
const s0 = f3d.stones && f3d.stones[0] ? f3d.stones[0].w : 1;
// the 3D's own heights over the first stone, as text (both row orders: the grid's row 0 at the board's top or bottom)
if (process.env.DUMP) console.log(await ev(`(async()=>{ const { P, lastResult: R }=${ST}; const node=window.svgEditor._sketchLayer.node;
  const st=[...node.querySelectorAll('[data-brick="frame"][data-brick-quoin-look]')][0]; const poly=st.getAttribute('points').trim().split(/\\s+/).map((p)=>p.split(',').map(Number));
  const xs=poly.map((p)=>p[0]), ys=poly.map((p)=>p[1]), W=Number(P.widthIn), H=Number(P.heightIn), ch=' .:-=+*#%@';
  const dump=(flip)=>{ const rows=[]; let lo=Infinity, hi=-Infinity; const g=[];
    for (let j=0;j<R.nz;j++){ const y=flip? j/(R.nz-1)*H : (1-j/(R.nz-1))*H; if(y<Math.min(...ys)||y>Math.max(...ys)) continue; const row=[];
      for (let i=0;i<R.nx;i++){ const x=i/(R.nx-1)*W; if(x<Math.min(...xs)||x>Math.max(...xs)) continue; const k=j*R.nx+i; const v=R.heights[k]-(R.baseHeights?R.baseHeights[k]:0); row.push(v); lo=Math.min(lo,v); hi=Math.max(hi,v); } g.push(row); }
    return (flip?'row0=top':'row0=bottom')+' lo '+lo.toFixed(3)+' hi '+hi.toFixed(3)+'\\n'+g.map((r)=>r.map((v)=>ch[Math.round((v-lo)/(hi-lo||1)*9)].repeat(2)).join('')).join('\\n'); };
  return 'stone '+JSON.stringify([Math.min(...xs),Math.min(...ys)])+'\\n'+dump(false)+'\\n'+dump(true); })()`));
await shot(`${TAG}_3d`);
await shot(`${TAG}_3d_corner_closeup`, { ...(await closeCam3d(s0 / 2, s0 / 2, Math.max(3, 4 * s0))), scale: 1 });
// the motif's own share of the 3D: the heights with the stones' face Plain (a Custom bundle, else the same) subtracted
let motif3d = null;
if (process.env.DIFF) {
  await ev(`(async()=>{ const { lastResult: R }=${ST}; window.__motifA = { h: R.heights.slice(), nx: R.nx, nz: R.nz }; return 1; })()`);
  await clickEl('viewMode_2d', 2500); await frameRegion();
  await ev(`(async()=>{ const B=${BP}; const Q=await import('/b-spline-gen/html/core/bricks/quoin-types.js'); B.setFrameQuoin({ ...Q.quoinParamsOf('rosette'), type:'custom', face:'plain', edge:'chamfer', edgeIn:0.0001 }); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  await clickEl('brickGenerate', 2500); await clickEl('editorApply', 3000); await settle();
  await clickEl('viewMode_3d', 3500); await settle();
  motif3d = J(await ev(`(async()=>{ const { P, lastResult: R }=${ST}; const A=window.__motifA; const node=window.svgEditor._sketchLayer.node;
    const W=Number(P.widthIn), H=Number(P.heightIn), ch=' .:-=+*#%@';
    const stones=[...node.querySelectorAll('[data-brick="frame"][data-brick-quoin-look]')].map((n)=>n.getAttribute('points').trim().split(/\\s+/).map((p)=>p.split(',').map(Number)));
    const out=stones.map((poly)=>{ const xs=poly.map((p)=>p[0]), ys=poly.map((p)=>p[1]); const g=[]; let lo=Infinity, hi=-Infinity;
      for (let j=0;j<R.nz;j++){ const y=(1-j/(R.nz-1))*H; if(y<Math.min(...ys)||y>Math.max(...ys)) continue; const row=[];
        for (let i=0;i<R.nx;i++){ const x=i/(R.nx-1)*W; if(x<Math.min(...xs)||x>Math.max(...xs)) continue; const v=A.h[j*R.nx+i]-R.heights[j*R.nx+i]; row.push(v); lo=Math.min(lo,v); hi=Math.max(hi,v); } g.push(row); }
      return { at: [Math.min(...xs), Math.min(...ys)], lo:+lo.toFixed(4), hi:+hi.toFixed(4), art: g.map((r)=>r.map((v)=>ch[Math.round((v-lo)/(hi-lo||1)*9)].repeat(2)).join('')) }; });
    return JSON.stringify(out); })()`));
  for (const m of motif3d) console.log('motif3d', JSON.stringify(m.at), m.lo, m.hi, '\n' + (m.art || []).join('\n'));
}
writeFileSync(`${OUT}/${TAG}-facts.json`, JSON.stringify({ f2d, f3d, motif3d, errors }, null, 2));
console.log('errors', errors.length);
ws.close(); process.exit(0);
