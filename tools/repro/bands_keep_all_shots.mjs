// Band-fit ruling (Fred 2026-12-31, "i want to keep the band in any size..") + the Bands count: real app, headless at 390 px
// (phone), a NEW board (cleared storage, Math.random seeded): the frame preset at each frame Brick size, 3D like Fred's shots
// 34 / 35 (Arch all around, Bottom edge on, Corners Long & short, template_2 portrait), and the Bands row of the frame card.
// Usage: node tools/repro/bands_keep_all_shots.mjs <outdir> <http port> <cdp port> [board WxH] [tag]
//   serve the checkout first: python tools/brick-matrix/serve.py <http port> (from bspline-frame-builder/). Run the same
//   script against a base checkout for the "before" shots (tag names the run). Env: TEMPLATE (template_2), ENTRY (arch_all),
//   CORNERS (long_short; 'none' = no pick), SIZES (0.6,0.625), COUNTS (csv of Bands counts to also lay at the first size), UI=1
//   (the frame card's Bands row, clipped).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8993', CDP = Number(process.argv[4] || 9593);
const [BW, BH] = (process.argv[5] || '4.75x7').split('x').map(Number);
const TAG = process.argv[6] || 'after';
const ENTRY = process.env.ENTRY || 'arch_all', CORNERS = process.env.CORNERS || 'long_short';
const SIZES = (process.env.SIZES || '0.6,0.625').split(',').map(Number);
const COUNTS = (process.env.COUNTS || '').split(',').filter(Boolean).map(Number);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `bands-keep-all-chrome-${CDP}`);
const VW = 390, VH = 844, DPR = 2;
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
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: DPR, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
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
// what the lay laid: the frame's pieces by part / band, the Frame note's text, the settings that decide it
const facts = () => ev(`(async()=>{ const { P }=${ST}; const f=[...document.querySelectorAll('[data-brick="frame"]')];
  const parts={}; for (const n of f) { const k=n.getAttribute('data-brick-part')||n.getAttribute('data-part')||'?'; parts[k]=(parts[k]||0)+1; }
  const note=document.getElementById('brickFrameBandsNote');
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, size: (P.brickSettings.sizeByElement||{}).frame, fit: P.brickSettings.frameBandFit ?? '(absent)', count: P.brickSettings.frameBandCount ?? null,
    frameBricks: f.length, parts, note: note && note.style.display !== 'none' ? note.textContent.trim() : '' }); })()`);
const camera = (H) => ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview, o = p._orbit, T = p._THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(0, 0, 0, 'ZXY')); o._targetOrb.r = ${H} * 1.35; o._targetOrb.target.set(0, 0, 0);
  p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:Math.max(0,c.x),y:Math.max(0,c.y),width:Math.min(c.width,${VW}),height:Math.min(c.height,${VH})}); })()`);
const enter2d = async () => { await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000); };
const boardRect = () => ev(`(async()=>{ const cand=[...document.querySelectorAll('svg')].map((s)=>s.getBoundingClientRect()).filter((r)=>r.width>150&&r.height>150).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return JSON.stringify(cand ? { x: Math.max(0, cand.x), y: Math.max(0, cand.y), width: Math.min(cand.width, ${VW}), height: Math.min(cand.height, ${VH}) } : null); })()`);

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
console.log('flat', await ev(`(async()=>{ const c=document.getElementById('shapeFlat'); if(!c) return 'MISSING'; c.checked=true; c.dispatchEvent(new Event('change')); c.dispatchEvent(new Event('input')); await new Promise(r=>setTimeout(r,1500)); return 'ok'; })()`)); await settle();
await enter2d();
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await frameRegion();
await setValue('widthIn', BW, 'change', 1500); await setValue('heightIn', BH, 'change', 1500);
await setValue('editorFrameTemplate', process.env.TEMPLATE || 'template_2', 'change', 2500);
await frameRegion();
const out = {};
const runs = [...SIZES.map((size) => ({ size, count: null })), ...COUNTS.map((count) => ({ size: SIZES[0], count }))];
for (const { size, count } of runs) {
  await clickEl('brickFramePreset_none', 400);
  if ((await clickEl(`brickFramePreset_${ENTRY}`, 800)) !== 'ok') { out[`${ENTRY}_${size}`] = { missing: true }; continue; }
  if (CORNERS !== 'none') await clickEl(`brickFrameQuoin_${CORNERS}`, 800);
  await clickEl('brickFrameBottomEdge_on', 800);
  await setValue('brickSize', size, 'change', 1500);
  if (count != null) await setValue('brickFrameBandCount', count, 'change', 1500);
  await lay();
  const tag = `${TAG}_${BW}x${BH}_${ENTRY}_${size}${count != null ? `_bands${count}` : ''}`;
  out[tag] = JSON.parse(await facts());
  console.log(tag, JSON.stringify(out[tag]));
  if (process.env.UI) { // the frame card's Bands row + the note under it, at 390 px
    const r = JSON.parse(await ev(`(async()=>{ const row=document.getElementById('brickFrameBandCountRow'); if(!row) return 'null'; row.scrollIntoView({ block:'center' }); await new Promise((r)=>setTimeout(r,600));
      const rr=row.getBoundingClientRect(), btns=[...row.querySelectorAll('button, input')].map((b)=>{ const q=b.getBoundingClientRect(); return { tag: b.tagName, text: (b.textContent||b.value||'').trim(), w: Math.round(q.width), h: Math.round(q.height) }; });
      const top=document.getElementById('brickFrameOptionsRow')?.getBoundingClientRect()?.top ?? rr.top - 120;
      return JSON.stringify({ clip: { x: 0, y: Math.max(0, Math.min(top, rr.top - 140)), width: ${VW}, height: Math.min(${VH}, rr.height + 300) }, row: { shown: row.style.display !== 'none', w: Math.round(rr.width), h: Math.round(rr.height) }, btns }); })()`) || 'null');
    if (r) { out[tag].ui = { row: r.row, btns: r.btns }; await shot(`${tag}_ui390`); } // (the whole 390 px viewport: the row sits in the scrolled panel)
  }
  await ev(`(async()=>{ (${BP}).selectBrickRegion(null); return 1; })()`); await sleep(700);
  const br = JSON.parse(await boardRect());
  if (br) await shot(`${tag}_2d`, br);
  await frameRegion();
  await clickEl('editorApply', 3000); await settle();
  await clickEl('viewMode_3d', 4000); await settle();
  await ev(`(async()=>{ (${BP}).selectBrickRegion(null); return 1; })()`); await sleep(900);
  await shot(`${tag}_3d`, JSON.parse(await camera(BH)));
  await enter2d(); await frameRegion();
}
writeFileSync(`${OUT}/facts-${TAG}.json`, JSON.stringify({ out, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
