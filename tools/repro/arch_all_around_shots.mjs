// All-around brick frames (Fred 2026-12-29) mock shots, real app, headless at 390 px (phone): each arch beside its all-around
// version, Bottom edge On and Off, a Corners pick on, 2D (the editor's board) + 3D.
// Usage: node tools/repro/arch_all_around_shots.mjs <outdir> <http port> <cdp port> [board WxH] [corners id] [pairs csv]
//   serve the checkout first: python tools/brick-matrix/serve.py <http port> (from bspline-frame-builder/). Headless Chrome
//   (windowsHide), Math.random seeded. pairs: FRAME_PICKER entry ids; each is shot with its `<id>_all` tile too (ONLY_ALL=1:
//   that tile only). EDGES=on,off picks the Bottom edge runs.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8993', CDP = Number(process.argv[4] || 9593);
const [BW, BH] = (process.argv[5] || '9x12').split('x').map(Number);
const CORNERS = process.argv[6] || 'rusticated';
const PAIRS = (process.argv[7] || 'arch,arch_head,arch_alt,arch_gauged,arch_banded,arch_stepped,arch_bead').split(',');
const EDGES = (process.env.EDGES || 'on,off').split(',');
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `arch-all-around-chrome-${CDP}`);
const VW = 390, VH = 844, DPR = 2; // one pixel ratio all run: the 3D renderer reads it once
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=500,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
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
const viewport = (dpr) => send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: dpr, mobile: true });
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await viewport(DPR); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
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
  const note=document.getElementById('brickFrameOptionsNote');
  const parts={}; for (const n of f) { const k=n.getAttribute('data-brick-part')||n.getAttribute('data-part')||'?'; parts[k]=(parts[k]||0)+1; }
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, quoin: P.brickSettings.frameQuoin, bottomEdge: P.brickSettings.frameBottomEdge, frameBricks: f.length, parts,
    cornersRow: !!document.getElementById('brickFrameQuoinTriggerWrap')?.getClientRects().length,
    note: note && !note.hidden ? note.textContent.trim() : '' }); })()`);
const boardRect = () => ev(`(async()=>{ const cand=[...document.querySelectorAll('svg')].map((s)=>s.getBoundingClientRect()).filter((r)=>r.width>150&&r.height>150).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return JSON.stringify(cand ? { x: Math.max(0, cand.x), y: Math.max(0, cand.y), width: Math.min(cand.width, ${VW}), height: Math.min(cand.height, ${VH}) } : null); })()`);
const camera = (H) => ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview, o = p._orbit, T = p._THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(1.0, 0, 0.12, 'ZXY')); o._targetOrb.r = ${H} * 1.5; o._targetOrb.target.set(0, -${H}*0.04, 0);
  p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:Math.max(0,c.x),y:Math.max(0,c.y),width:Math.min(c.width,${VW}),height:Math.min(c.height,${VH})}); })()`);
const enter2d = async () => { await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000); };

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
console.log('flat', await ev(`(async()=>{ const c=document.getElementById('shapeFlat'); if(!c) return 'MISSING'; c.checked=true; c.dispatchEvent(new Event('change')); c.dispatchEvent(new Event('input')); await new Promise(r=>setTimeout(r,1500)); return 'ok'; })()`)); await settle();
await enter2d();
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await frameRegion();
await setValue('widthIn', BW, 'change', 1500); await setValue('heightIn', BH, 'change', 1500);
await setValue('editorFrameTemplate', process.env.TEMPLATE || 'template_2', 'change', 2500); // TEMPLATE=template_1: another frame
await frameRegion();
const facts = {};
for (const base of PAIRS) {
  for (const entry of process.env.ONLY_ALL ? [`${base}_all`] : [base, `${base}_all`]) { // ONLY_ALL=1: the all-around tiles only
    for (const edge of EDGES) {
      await clickEl('brickFramePreset_none', 400);
      if ((await clickEl(`brickFramePreset_${entry}`, 800)) !== 'ok') { facts[`${entry}_edge-${edge}`] = { missing: true }; continue; }
      await clickEl(`brickFrameQuoin_${CORNERS}`, 800);
      await clickEl(`brickFrameBottomEdge_${edge}`, 800);
      await setValue('brickSize', 1, 'change', 1500);
      await lay();
      const tag = `${BW}x${BH}_${entry}_edge-${edge}`;
      facts[tag] = JSON.parse(await frameFacts());
      console.log(tag, JSON.stringify(facts[tag]));
      await ev(`(async()=>{ (${BP}).selectBrickRegion(null); return 1; })()`); await sleep(700);
      const br = JSON.parse(await boardRect());
      await shot(`${tag}_2d`, br);
      await frameRegion();
      await clickEl('editorApply', 3000); await settle();
      await clickEl('viewMode_3d', 4000); await settle();
      await ev(`(async()=>{ (${BP}).selectBrickRegion(null); return 1; })()`); await sleep(900);
      const cr = JSON.parse(await camera(BH));
      await shot(`${tag}_3d`, cr);
      // the bottom-left corner up close (where the all-around frame differs: the side band and its corner stone)
      const cc = JSON.parse(await ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview, o = p._orbit, T = p._THREE;
        o._targetOrb.q.setFromEuler(new T.Euler(0.85, 0, 0.35, 'ZXY')); o._targetOrb.r = 3.2; o._targetOrb.target.set(${-BW / 2 + 0.9}, ${-BH / 2 + 1.1}, 0);
        p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:Math.max(0,c.x),y:Math.max(0,c.y),width:Math.min(c.width,${VW}),height:Math.min(c.height,${VH})}); })()`));
      await shot(`${tag}_3d_corner`, cc);
      // the top half (TOP3D=1): the head, its corner stones and the springers at both ends of each curve, tilted
      if (process.env.TOP3D) {
        const ct = JSON.parse(await ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview, o = p._orbit, T = p._THREE;
          o._targetOrb.q.setFromEuler(new T.Euler(0.7, 0, 0, 'ZXY')); o._targetOrb.r = ${BW} * 0.95; o._targetOrb.target.set(0, ${BH / 2 - 2.3}, 0);
          p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:Math.max(0,c.x),y:Math.max(0,c.y),width:Math.min(c.width,${VW}),height:Math.min(c.height,${VH})}); })()`));
        await shot(`${tag}_3d_top`, ct);
      }
      await enter2d(); await frameRegion();
    }
  }
}
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
