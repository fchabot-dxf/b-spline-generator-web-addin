// Arch types round 2 shots (real app, headless): template_2 portrait boards, each arch tile, 2D + 3D + crown / springer close-ups.
// Usage: node tools/repro/arch_types_2_shots.mjs <outdir> <http port> <cdp port> [size] [tiles csv] [boards csv]
//   serve the checkout first: python tools/serve_app.py <http port>. Headless Chrome (windowsHide), Math.random seeded.
//   tiles: FRAME_PICKER entry ids (one look each), e.g. arch_head,arch_alt,arch_gauged,arch_banded,arch_stepped
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8997', CDP = Number(process.argv[4] || 9597);
const SIZE = Number(process.argv[5] || 1);
const TILES = (process.argv[6] || 'arch_head,arch_alt,arch_gauged,arch_banded,arch_stepped').split(',');
const BOARDSEL = (process.argv[7] || '4x6,9x12').split(',');
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `arch-types-2-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const tier = (t) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const lay = async () => { await clickEl('brickGenerate', 3000); };
const frameFacts = () => ev(`(async()=>{ const { P }=${ST}; const f=[...document.querySelectorAll('[data-brick="frame"]')];
  const note=document.getElementById('brickFrameOptionsNote'); const unfit=[...document.querySelectorAll('#brickFrameOptionsList .unfit')].map((b)=>b.id);
  const parts={}; for (const n of document.querySelectorAll('[data-brick]')) { const k=n.getAttribute('data-brick'); parts[k]=(parts[k]||0)+1; }
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, size: P.brickSettings.sizeByElement, frameBricks: f.length, parts,
    note: note && !note.hidden ? note.textContent.trim() : '', unfit }); })()`);
// the board's rect in the 2D editor (its svg board outline), for a tight crop
const boardRect = () => ev(`(async()=>{ const e=window.svgEditor; const svg=document.querySelector('#editorCanvas svg, .editor-canvas svg, svg#svgEditorRoot') || e?._svg || e?.svg;
  const cand=[...document.querySelectorAll('svg')].map((s)=>s.getBoundingClientRect()).filter((r)=>r.width>200&&r.height>200).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return JSON.stringify(cand ? { x: cand.x, y: cand.y, width: cand.width, height: cand.height } : null); })()`);

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
console.log('flat', await ev(`(async()=>{ const c=document.getElementById('shapeFlat'); if(!c) return 'MISSING'; c.checked=true; c.dispatchEvent(new Event('change')); c.dispatchEvent(new Event('input')); await new Promise(r=>setTimeout(r,1500)); return 'ok'; })()`)); await settle();
const camera = (H) => ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview, o = p._orbit, T = p._THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(1.0, 0, 0.12, 'ZXY')); o._targetOrb.r = ${H} * 1.9; o._targetOrb.target.set(0, -${H}*0.04, 0);
  p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:c.x,y:c.y,width:c.width,height:c.height}); })()`);
const enter2d = async () => {
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
};
if (process.env.SPACING) { console.log('spacing', await setValue('spacing', process.env.SPACING, 'change', 2500)); await settle(); }
await enter2d();
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await frameRegion();
const BOARDS = { '4x6': { W: 4, H: 6 }, '9x12': { W: 9, H: 12 } };
const facts = {};
for (const bk of BOARDSEL) {
  const b = BOARDS[bk];
  await setValue('widthIn', b.W, 'change', 1500); await setValue('heightIn', b.H, 'change', 1500);
  await setValue('editorFrameTemplate', 'template_2', 'change', 2500);
  await frameRegion();
  for (const entry of TILES) {
    await clickEl('brickFramePreset_none', 400);
    await clickEl(`brickFramePreset_${entry}`, 600);
    if (entry === 'arch_head') await clickEl('brickFrameOption_look_head', 800);
    await setValue('brickSize', SIZE, 'change', 1500);
    await lay();
    const tag = `${bk}_${entry}`;
    facts[tag] = JSON.parse(await frameFacts());
    console.log(tag, JSON.stringify(facts[tag]));
    await ev(`(async()=>{ (${BP}).selectBrickRegion(null); return 1; })()`); await sleep(700);
    const br = JSON.parse(await boardRect()); console.log('rect2d', JSON.stringify(br));
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 3, mobile: false }); await sleep(1500);
    await shot(`${tag}_2d`, br);
    // close-ups: the crown (round the keystone, arch-stone-0) and the left springer (arch-stone-1), the app's own nodes:
    // their screen rects (2D) and their centroids in board inches (the polygon's own points; 3D)
    const stoneOf = (sid) => ev(`(async()=>{ const n=document.querySelector('[data-brick-id="${sid}"]'); if(!n) return 'null'; const r=n.getBoundingClientRect();
      const pts=n.getAttribute('points').trim().split(/\\s+/).map((q)=>q.split(',').map(Number)); const c=pts.reduce((a,q)=>[a[0]+q[0]/pts.length,a[1]+q[1]/pts.length],[0,0]);
      return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height,cx:c[0],cy:c[1]}); })()`);
    const key = JSON.parse(await stoneOf('arch-stone-0')), spr = JSON.parse(await stoneOf('arch-stone-1'));
    if (key && spr) {
      const box = (r, kx, ky) => { const w = Math.max(r.w, r.h) * kx, h = Math.max(r.w, r.h) * ky; return { x: Math.max(br.x, r.x + r.w / 2 - w / 2), y: Math.max(br.y, r.y + r.h / 2 - h / 2), width: w, height: h }; };
      await shot(`${tag}_2d_crown`, box(key, 6, 4));
      await shot(`${tag}_2d_springer`, box(spr, 4, 5));
      facts[tag].closeups = { key, spr };
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false }); await sleep(800);
    facts[tag].rect2d = br;
    facts[tag].board = b;
    await frameRegion();
    await clickEl('editorApply', 3000); await settle();
    await clickEl('viewMode_3d', 4000); await settle();
    const cr = JSON.parse(await camera(b.H));
    await shot(`${tag}_3d`, cr);
    // 3D close-ups: the camera nearer, aimed at the crown and at the left springer (board inches from the 2D facts)
    const aims = facts[tag].closeups ? [['crown', facts[tag].closeups.key], ['springer', facts[tag].closeups.spr]] : [];
    for (const [nm, st] of aims) {
      const fx = st.cx / b.W, fy = st.cy / b.H, r = (nm === 'crown' ? 2.4 : 2.0) / Math.min(b.W, b.H); // a fixed 2 - 2.4 in view
      const c2 = JSON.parse(await ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview, o = p._orbit, T = p._THREE;
        o._targetOrb.q.setFromEuler(new T.Euler(0.75, 0, 0.0, 'ZXY')); o._targetOrb.r = ${Math.min(b.W, b.H)} * ${r};
        o._targetOrb.target.set(${(fx - 0.5) * b.W}, ${(0.5 - fy) * b.H}, 0);
        p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:c.x,y:c.y,width:c.width,height:c.height}); })()`));
      await shot(`${tag}_3d_${nm}`, c2);
    }
    const hinfo = await ev(`(async()=>{ const S=${ST}; const r=S.lastResult; if(!r||!r.heights) return null; const fs=await import('/b-spline-gen/html/core/state.js'); return JSON.stringify({ nx:r.nx, nz:r.nz, spacing: S.P.spacing, exportSpacing: S.P.exportSpacing, n:r.heights.length }); })()`);
    console.log('heights', hinfo); facts[tag].heights = hinfo && JSON.parse(hinfo);
    if (process.env.DUMP_HEIGHTS) { const b64 = await ev(`(async()=>{ const S=${ST}; const h=S.lastResult.heights; const f=new Float32Array(h.length); for(let i=0;i<h.length;i++) f[i]=h[i]; let s=''; const u=new Uint8Array(f.buffer); for(let i=0;i<u.length;i+=32768) s+=String.fromCharCode.apply(null,u.subarray(i,i+32768)); return btoa(s); })()`); if (b64) writeFileSync(`${OUT}/${tag}_heights.f32`, Buffer.from(b64, 'base64')); }
    await enter2d(); await frameRegion();
  }
}
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
