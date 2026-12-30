// Corner ornament on a SAVED board (Fred 2026-12-29): a project snapshot file (a cloud save downloaded read-only, never
// written back -- the loopback page's cloud is off) restored as the app's last session, then read: the corner stones as laid
// (polygon, look, height offset), the brick settings that size their carve (reliefIn, heightModel, top mode, Max Height),
// and the 3D heights over each stone (the terrain taken off, as text). Shots: the whole 3D and a close-up of each stone.
// Usage: node tools/repro/corner_ornament_board_probe.mjs <snapshot.json> <outdir> <http port> <cdp port> <tag>
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const SNAP = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3]), HP = process.argv[4] || '8941', CDP = Number(process.argv[5] || 9547), TAG = process.argv[6] || 'board';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `corner-ornament-board-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const snapshot = readFileSync(SNAP, 'utf8');
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} });
const J = (t) => { try { return JSON.parse(t); } catch { return { error: String(t) }; } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 1, ...clip } } : {}) }); if (!r.result?.data) { console.log('SHOT-FAIL', n); return; } const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 120; i++) { const a = await gen(); await sleep(1500); if (a === await gen() && i > 0 && a > 0) return; } };
// the snapshot as the app's last session, at the next document's start
await send('Page.navigate', { url: 'about:blank' }); await sleep(400);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); localStorage.setItem('splineGenLastSession', ${JSON.stringify(snapshot)}); } catch (e) {}` });
await send('Page.navigate', { url: URL }); await sleep(2000);
for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
await settle();
const facts = J(await ev(`(async()=>{ const { P, lastResult: R }=${ST}; const b=P.brickSettings||{};
  const doc=new DOMParser().parseFromString(P.editorSvg||'', 'image/svg+xml');
  const live=window.svgEditor && window.svgEditor._sketchLayer ? window.svgEditor._sketchLayer.node : doc;
  const pts=(n)=>n.getAttribute('points').trim().split(/\\s+/).map((p)=>p.split(',').map(Number));
  const stones=[...live.querySelectorAll('[data-brick="frame"][data-brick-quoin-look]')];
  const W=Number(P.widthIn), H=Number(P.heightIn), ch=' .:-=+*#%@';
  const per=stones.map((n)=>{ const poly=pts(n), xs=poly.map((p)=>p[0]), ys=poly.map((p)=>p[1]); const g=[]; let lo=Infinity, hi=-Infinity;
    for (let j=0;R&&j<R.nz;j+=Math.max(1,Math.round(R.nz/220))){ const y=(1-j/(R.nz-1))*H; if(y<Math.min(...ys)||y>Math.max(...ys)) continue; const row=[];
      for (let i=0;i<R.nx;i+=Math.max(1,Math.round(R.nx/150))){ const x=i/(R.nx-1)*W; if(x<Math.min(...xs)||x>Math.max(...xs)) continue; const k=j*R.nx+i; const v=R.heights[k]-(R.baseHeights?R.baseHeights[k]:0); row.push(v); lo=Math.min(lo,v); hi=Math.max(hi,v); } g.push(row); }
    const step=Math.max(1,Math.floor(g.length/18)), cstep=Math.max(1,Math.floor((g[0]||[]).length/18));
    return { id:n.getAttribute('data-brick-id'), at:[+Math.min(...xs).toFixed(3),+Math.min(...ys).toFixed(3)], w:+(Math.max(...xs)-Math.min(...xs)).toFixed(3), h:+(Math.max(...ys)-Math.min(...ys)).toFixed(3), verts:poly.length,
      look:n.getAttribute('data-brick-quoin-look'), heightOffset:+n.getAttribute('data-brick-height-offset'), stamp3dRangeIn:+(hi-lo).toFixed(4),
      art: g.filter((_,r)=>r%step===0).map((r)=>r.filter((_,c)=>c%cstep===0).map((v)=>ch[Math.round((v-lo)/(hi-lo||1)*9)].repeat(2)).join('')) }; });
  return JSON.stringify({ board:[W,H], spacing:P.spacing, grid:R?[R.nx,R.nz]:null, settings:{ reliefIn:b.reliefIn, reliefRule:b.reliefRule, heightModel:b.heightModel, brickTopMode:b.brickTopMode, frameQuoin:b.frameQuoin,
    size:b.sizeByElement, surfaceStyle:b.surfaceStyle, surfaceWear:b.surfaceWear, wearIn:b.wearIn, zOffset:b.zOffset, frameOffset:b.frameOffset }, stones: per }); })()`));
console.log(JSON.stringify({ ...facts, stones: (facts.stones || []).map(({ art, ...s }) => s) }, null, 1));
for (const s of facts.stones || []) console.log(`stone ${s.id} at ${s.at}\n` + s.art.join('\n'));
// a line through each stone's middle, along the top run and down the side, 1 in past the stone (the stone's own joints and
// its neighbours' tops, the terrain taken off)
console.log(await ev(`(async()=>{ const { P, lastResult: R }=${ST}; const W=Number(P.widthIn), H=Number(P.heightIn);
  const at=(x,y)=>{ const i=Math.round(x/W*(R.nx-1)), j=Math.round((1-y/H)*(R.nz-1)), k=j*R.nx+i; return R.heights[k]-(R.baseHeights?R.baseHeights[k]:0); };
  const live=window.svgEditor && window.svgEditor._sketchLayer ? window.svgEditor._sketchLayer.node : null; if(!live) return 'no editor';
  const out=[]; for (const n of live.querySelectorAll('[data-brick="frame"][data-brick-quoin-look]')) {
    const poly=n.getAttribute('points').trim().split(/\\s+/).map((p)=>p.split(',').map(Number)), xs=poly.map((p)=>p[0]), ys=poly.map((p)=>p[1]);
    const x0=Math.min(...xs), x1=Math.max(...xs), y0=Math.min(...ys), y1=Math.max(...ys), cy=(y0+y1)/2, cx=(x0+x1)/2, left=x0<W/2;
    const row=[]; for (let t=-0.1; t<=x1-x0+1.0; t+=0.022) { const x=left? x0+t : x1-t; row.push(at(x,cy)); }
    const col=[]; for (let t=-0.1; t<=y1-y0+1.0; t+=0.022) col.push(at(cx, y0+t));
    out.push(n.getAttribute('data-brick-id')+' along the top (from the outer edge inward, 0.022 in steps, mils): '+row.map((v)=>Math.round(v*1000)).join(' '));
    out.push(n.getAttribute('data-brick-id')+' down the side: '+col.map((v)=>Math.round(v*1000)).join(' ')); }
  return out.join('\\n'); })()`));
await shot(`${TAG}_3d`);
writeFileSync(`${OUT}/${TAG}-facts.json`, JSON.stringify({ facts, errors }, null, 2));
console.log('errors', errors.length);
ws.close(); process.exit(0);
