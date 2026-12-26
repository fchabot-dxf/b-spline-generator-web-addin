// Fred 2026-12-26 ("both texture and shape panels have their own symmetry settings", core/fold.js): renders in the real app.
// Usage: node tools/repro/texture_symmetry_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Headless Chrome, a fresh board (storage
// cleared, Math.random seeded), a 4 x 6 board with no frame, its settings written into P + the session saved + a reload
// (the app builds it exactly as a restored session). Per variant: the 3D view from above and from the home view; then
// side-by-side sheets, and the TERRAIN TEXTURE section at 390 px with the Texture Symmetry row (its touch size measured).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8991', CDP = Number(process.argv[4] || 9591);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `texture-symmetry-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const grab = async (clip) => (await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).result.data;
const save = (n, b64) => { writeFileSync(`${OUT}/${n}.png`, Buffer.from(b64, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
async function viewport(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
}
async function board(over) {
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
  await ev(`(async()=>{const S=${ST}; Object.assign(S.P, ${JSON.stringify(over)}); S.saveLastSession();})()`);
  await send('Page.reload'); await sleep(1500); await booted();
  // the built heights' mirror gap across the vertical centre line: max |h(i, j) - h(nx-1-i, j)| (0 = mirrored exactly), on the
  // terrain alone (unstampedHeights when the board carries stamps) and on what the 3D shows
  return JSON.parse(await ev(`(async()=>{const S=${ST}; const r=S.lastResult; const gap=(h)=>{ if(!h) return null; let m=0; for(let j=0;j<r.nz;j++) for(let i=0;i<r.nx;i++) m=Math.max(m,Math.abs(h[j*r.nx+i]-h[j*r.nx+r.nx-1-i])); return +m.toFixed(5); };
    return JSON.stringify({ ...Object.fromEntries(['widthIn','heightIn','noiseType','symmetry','textureSymmetry','seed'].map(k=>[k,S.P[k]])), nx:r.nx, nz:r.nz,
      mirrorGapShown: gap(r.heights), mirrorGapTerrain: gap(r.unstampedHeights), editorLayers: (window.svgEditor && window.svgEditor._layers || []).length });})()`));
}
const canvasClip = async () => JSON.parse(await ev(`(()=>{const r=window.__preview._canvas.getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,width:r.width,height:r.height});})()`));
async function views(name) {
  const clip = await canvasClip();
  await ev('window.__preview.animateTo(0, 0)'); await sleep(2500); // straight down: the mirror reads at a glance
  const top = await grab(clip); save(`${name}_top`, top);
  await ev('window.__preview.animateTo(0, 0.9)'); await sleep(2500); // tilted, light across the relief
  const tilt = await grab(clip); save(`${name}_tilt`, tilt);
  // the app's own built heights as a grey map (low dark .. high light; the 3D's side light makes a mirrored relief look
  // lopsided from above), with the vertical centre line dotted red
  const height = await ev(`(async()=>{const S=${ST}; const r=S.lastResult, h=r.heights, k=5; let mn=Infinity,mx=-Infinity; for(const v of h){if(v<mn)mn=v;if(v>mx)mx=v;}
    const c=document.createElement('canvas'); c.width=r.nx*k; c.height=r.nz*k; const g=c.getContext('2d');
    for(let j=0;j<r.nz;j++) for(let i=0;i<r.nx;i++){ const t=Math.round(255*(h[j*r.nx+i]-mn)/((mx-mn)||1)); g.fillStyle='rgb('+t+','+t+','+t+')'; g.fillRect(i*k,(r.nz-1-j)*k,k,k); }
    g.strokeStyle='rgba(220,0,0,0.8)'; g.setLineDash([6,6]); g.beginPath(); g.moveTo(c.width/2,0); g.lineTo(c.width/2,c.height); g.stroke();
    return c.toDataURL('image/png').split(',')[1];})()`);
  save(`${name}_heights`, height);
  return { top, tilt, height };
}
// side by side, labelled, composed in the page (a canvas) -> PNG
async function sheet(name, tiles) {
  const b64 = await ev(`(async()=>{const tiles=${JSON.stringify(tiles)};
    const imgs=await Promise.all(tiles.map(t=>new Promise(r=>{const i=new Image(); i.onload=()=>r(i); i.src='data:image/png;base64,'+t.b64;})));
    const W=imgs.reduce((s,i)=>s+i.width,0)+8*(imgs.length-1), H=Math.max(...imgs.map(i=>i.height))+34;
    const c=document.createElement('canvas'); c.width=W; c.height=H; const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,W,H);
    let x=0; imgs.forEach((im,k)=>{ g.drawImage(im,x,34); g.fillStyle='#111'; g.font='bold 16px sans-serif'; g.fillText(tiles[k].label,x+8,23); x+=im.width+8; });
    return c.toDataURL('image/png').split(',')[1];})()`);
  save(name, b64);
}
const BASE = { widthIn: 4, heightIn: 6, frame: null, seed: 31337, carveZ: 0.75 };
const report = { errors, boards: {} };
await viewport(1280, 900, false);
const V = {};
for (const [name, over, label] of [
  ['stone_shapeX_texShape', { ...BASE, noiseType: 'stone', symmetry: 'x', textureSymmetry: 'shape' }, 'Shape Mirror X, Texture "Same as shape"'],
  ['stone_shapeX_texNone', { ...BASE, noiseType: 'stone', symmetry: 'x', textureSymmetry: 'none' }, 'Shape Mirror X, Texture None'],
  ['stone_shapeNone_texX', { ...BASE, noiseType: 'stone', symmetry: 'none', textureSymmetry: 'x' }, 'Shape None, Texture Mirror X'],
  ['mars_shapeX_texShape', { ...BASE, noiseType: 'mars', symmetry: 'x', textureSymmetry: 'shape' }, 'Mars: Shape Mirror X, Texture "Same as shape"'],
  ['mars_shapeX_texNone', { ...BASE, noiseType: 'mars', symmetry: 'x', textureSymmetry: 'none' }, 'Mars: Shape Mirror X, Texture None'],
]) {
  report.boards[name] = await board(over);
  V[name] = { label, ...(await views(name)) };
}
for (const v of ['top', 'tilt', 'height']) {
  await sheet(`sheet_stone_same-vs-none_${v}`, [V.stone_shapeX_texShape, V.stone_shapeX_texNone].map(t => ({ label: t.label, b64: t[v] })));
  await sheet(`sheet_mars_same-vs-none_${v}`, [V.mars_shapeX_texShape, V.mars_shapeX_texNone].map(t => ({ label: t.label, b64: t[v] })));
  await sheet(`sheet_stone_shapeNone_texX_${v}`, [V.stone_shapeNone_texX].map(t => ({ label: t.label, b64: t[v] })));
}
// the TERRAIN TEXTURE section at 390 px: the Texture Symmetry row (and the Shape Symmetry row, for its label)
await viewport(390, 844, true);
await board({ ...BASE, noiseType: 'stone', symmetry: 'x', textureSymmetry: 'none' });
for (const [cls, sel, nm] of [['panel-filter', 'textureSymmetry', 'phone-390_texture-symmetry-row'], ['panel-skeleton', 'symmetry', 'phone-390_shape-symmetry-row']]) {
  console.log('open', await ev(`(()=>{for (const h of document.querySelectorAll('.panel > .panel-header')) if (!h.classList.contains('collapsed') && h.closest('.panel').classList.contains('panel-skeleton','panel-filter')) window.togglePanel(h);
    const br=document.getElementById('sidebarBranch_surface'); if (br && br.hidden) document.getElementById('sidebarTab_surface').click();
    const h=document.querySelector('.panel.${cls} > .panel-header'); if (!h) return 'no header';
    if (h.classList.contains('collapsed')) window.togglePanel(h);
    document.getElementById('${sel}').scrollIntoView({block:'center'}); return 'ok ' + !!br + ' ' + (br && br.hidden);})()`));
  await sleep(800);
  save(nm, await grab());
  report[nm] = JSON.parse(await ev(`(()=>{const s=document.getElementById('${sel}'); const r=s.getBoundingClientRect(); const box=s.closest('.cad-nested-input').getBoundingClientRect();
    return JSON.stringify({ select: [Math.round(r.width), Math.round(r.height)], box: [Math.round(box.width), Math.round(box.height)], value: s.value,
      label: s.closest('.cad-nested-input').previousElementSibling.textContent.trim(), coarse: matchMedia('(pointer: coarse)').matches,
      legacyRowShown: !document.querySelector('[data-legacy-row="detailRespectsSymmetry"]').hidden });})()`));
  console.log(nm, JSON.stringify(report[nm]));
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
ws.close();
chrome.kill();
process.exit(0);
