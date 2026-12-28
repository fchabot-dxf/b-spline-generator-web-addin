// Fred 2026-12-28 (Thicken > Back gets "Rim": "shell the flat back as one piece ... a bit like frame bars"): the default
// board built in the real app with Back = Shell / Flat / Rim (0.5, 0.75, 1.0 in), each shot at the SAME camera from
// below (3/4) plus a side cut (the middle row's top + back, true scale, drawn from the app's own built arrays).
// Usage: node tools/repro/thicken_rim_back_shots.mjs <outdir> <http port> <cdp port> [frame|noframe|barsoff] [templateId|-] [w1,w2,..]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Chrome headless + hidden; its pid is
// printed and only that pid is killed at the end.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8987', CDP = Number(process.argv[4] || 9587);
const MODE = process.argv[5] || 'frame'; // frame (the default board as it is) | noframe (P.frame null) | barsoff (the frame, Bars Off)
const TEMPLATE = process.argv[6] && process.argv[6] !== '-' ? process.argv[6] : null; // a frame template id (else the board's own)
const WIDTHS = (process.argv[7] || '0.5,0.75,1').split(',').map(Number);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `rim-back-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1400,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const stop = () => { try { execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
if (MODE !== 'frame' || TEMPLATE) {
  await ev(`(async()=>{const S=${ST}; if (${JSON.stringify(TEMPLATE)}) S.P.frame = { templateId: ${JSON.stringify(TEMPLATE)} };
    if (${JSON.stringify(MODE)} === 'noframe') S.P.frame = null; else if (${JSON.stringify(MODE)} === 'barsoff') S.P.frame = { ...S.P.frame, bars: false }; S.saveLastSession();})()`);
  await send('Page.reload'); await sleep(1500); await booted();
}
console.log('board', await ev(`(async()=>{const S=${ST}; return JSON.stringify({W:S.P.widthIn,H:S.P.heightIn,carveZ:S.P.carveZ,thk:S.P.thickness,dir:S.P.thickenDir,fit:S.P.terrainFit,frame:S.P.frame&&S.P.frame.templateId,nx:S.lastResult.nx,nz:S.lastResult.nz});})()`));

const VARIANTS = [
  { name: 'shell', backMode: 'shell' },
  { name: 'flat', backMode: 'flat' },
  ...WIDTHS.map((w) => ({ name: `rim-${w.toFixed(2)}`, backMode: 'rim', rimWidthIn: w })),
];
const report = { errors, variants: {} };
// the same camera every shot: from below, 3/4 (front-right corner, looking up), fitted to the board's box
const CAMERA = `(()=>{ const p=window.__preview, o=p._orbit, T=p._THREE; p.setGroundGridVisible(false); p._leaders?.setData?.([], false);
  o._targetOrb.q.setFromEuler(new T.Euler(Math.PI-0.95, 0, Math.PI*0.80, 'ZXY'));
  o.refit(p._lastWidth, p._lastHeight, -0.3, 1.6); o._targetOrb.r *= 1.08;
  o._orb.q.copy(o._targetOrb.q); o._orb.r=o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
  const pos=new T.Vector3(0,0,o._orb.r).applyQuaternion(o._orb.q); p._camera.position.addVectors(o._orb.target,pos); p._camera.quaternion.copy(o._orb.q); o.updateFrustum(); p._needsRender=true; return 1; })()`;
for (const v of VARIANTS) {
  // the real UI path: the Back select's change event, then the Rim width field's own input + change events
  await ev(`(async()=>{const sel=document.getElementById('backMode'); sel.value=${JSON.stringify(v.backMode)}; sel.dispatchEvent(new Event('change',{bubbles:true})); return 1;})()`);
  await settle();
  if (v.rimWidthIn !== undefined) {
    await ev(`(async()=>{const n=document.getElementById('rimWidthIn'); n.value=${JSON.stringify(String(v.rimWidthIn))}; n.dispatchEvent(new Event('input',{bubbles:true})); n.dispatchEvent(new Event('change',{bubbles:true})); return 1;})()`);
    await settle();
  }
  const info = JSON.parse(await ev(`(async()=>{const S=${ST}; const r=S.lastResult, t=r.thickenData, nx=r.nx, nz=r.nz; const b=t.offsetPts;
    let bmin=Infinity,bmax=-Infinity; for(let k=2;k<b.length;k+=3){bmin=Math.min(bmin,b[k]);bmax=Math.max(bmax,b[k]);}
    let self=0; for(let k=0;k<nx*nz;k++){const i=k%nx,j=(k/nx)|0; if((i<nx-1&&b[k*3]>b[(k+1)*3])||(j<nz-1&&b[k*3+1]>b[(k+nx)*3+1])) self++;}
    const rimRow=document.querySelector('[data-back-flat-row="rimWidth"]');
    return JSON.stringify({ backMode:S.P.backMode, rimWidthIn:S.P.rimWidthIn, rimRowShown: rimRow ? !rimRow.hidden : null, label:(document.getElementById('layerStackThickenState')||{}).textContent, nx, nz, backMin:+bmin.toFixed(4), backMax:+bmax.toFixed(4), foldedCells:self, status:(document.getElementById('statusBar')||{}).textContent });})()`));
  report.variants[v.name] = info; console.log(v.name, JSON.stringify(info));
  await ev(CAMERA); await sleep(700); await ev(CAMERA); await sleep(500);
  const rect = JSON.parse(await ev(`JSON.stringify(document.getElementById('previewCanvas').getBoundingClientRect())`));
  await shot(`below34_${v.name}`, { x: rect.x, y: rect.y, width: rect.width, height: rect.height });
  // straight up from under the board (the rim's plan shape against the outline)
  await ev(CAMERA.replace('new T.Euler(Math.PI-0.95, 0, Math.PI*0.80', 'new T.Euler(Math.PI, 0, 0'));
  await sleep(700);
  await shot(`under_${v.name}`, { x: rect.x, y: rect.y, width: rect.width, height: rect.height });
  // the side cut: the middle row (y = 0) -- top surface and back, true scale, solid wood filled
  await ev(`(async()=>{const S=${ST}; const r=S.lastResult, h=r.heights, b=r.thickenData.offsetPts, nx=r.nx, nz=r.nz, W=S.P.widthIn;
    const j=(nz-1)>>1; let c=document.getElementById('__rimcut'); if(!c){c=document.createElement('canvas'); c.id='__rimcut'; c.width=1200; c.height=420; c.style.cssText='position:fixed;left:0;top:0;z-index:99999;background:#fff'; document.body.appendChild(c);} c.style.display='block';
    const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,c.height);
    const s=(c.width-80)/W, ox=40, oz=300; const X=x=>ox+(x+W/2)*s, Z=z=>oz-z*s;
    g.strokeStyle='#bbb'; g.setLineDash([6,4]); g.beginPath(); g.moveTo(10,Z(0)); g.lineTo(c.width-10,Z(0)); g.stroke(); g.setLineDash([]);
    g.fillStyle='#d4b896'; g.strokeStyle='#5a4630'; g.lineWidth=1.5; g.beginPath();
    for(let i=0;i<nx;i++){const k=j*nx+i; const x=-W/2+i*W/(nx-1); i?g.lineTo(X(x),Z(h[k])):g.moveTo(X(x),Z(h[k]));}
    for(let i=nx-1;i>=0;i--){const k=j*nx+i; g.lineTo(X(b[k*3]),Z(b[k*3+2]));}
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle='#333'; g.font='16px sans-serif'; g.fillText('Side cut, middle row (true scale) -- Back = ' + ${JSON.stringify(v.name)} + '   dashed = z 0 (stock bottom)', 12, 22);
    g.fillText('board ' + W + ' x ' + S.P.heightIn + ' in, carve ' + S.P.carveZ + ' in, thickness ' + S.P.thickness + ' in', 12, 405);
    return 1;})()`);
  await sleep(200);
  await shot(`cut_${v.name}`, { x: 0, y: 0, width: 1200, height: 420 });
  await ev(`document.getElementById('__rimcut').style.display='none'`);
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
ws.close();
console.log('done');
process.exit(0);
