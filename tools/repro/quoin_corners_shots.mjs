// The quoin system (Fred 2026-12-28, quoin-mock-evidence/PROPOSAL.md): shots of the built app.
//  - card:  the Frame card's Corners row at 390 px (phone, touch): closed, the picker open, Custom's rows, a Custom risk note
//  - types: each Corners type on a 9x12 portrait board, Plain 2 bands, 0.75 in (the 2D editor: whole board + the top-left
//           corner zoomed; then 3D after Apply: whole board + the top-left corner zoomed); + the older L wrap + a Generate pick
// Usage: node tools/repro/quoin_corners_shots.mjs <outdir> <http port> <cdp port> [all|card|types]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596), PART = process.argv[5] || 'all';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `quoin-corners-chrome-${CDP}`);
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
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 2, ...clip } } : {}) }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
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
const facts = { card: {}, types: {} };
const quoinFacts = () => ev(`(async()=>{ const { P }=${ST}; const f=[...document.querySelectorAll('[data-brick="frame"]')];
  const look=f.filter((n)=>n.hasAttribute('data-brick-quoin-look')).length;
  const note=document.getElementById('brickFrameQuoinNote');
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, quoin: P.brickSettings.frameQuoin ?? null, frameBricks: f.length, lookPieces: look,
    chip: (document.getElementById('brickFrameQuoinTriggerName')||{}).textContent||'', note: note && note.style.display!=='none' ? note.textContent : '' }); })()`);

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
await setValue('brickSize', 0.75, 'change', 1500);
await clickEl('brickFramePreset_plain', 800); await clickEl('brickFrameOption_bands_2', 800); await clickEl('brickFrameOption_style_soldier', 800);
await lay();

// the frame's top-left corner on screen (the laid frame bricks' own extent), for the zoomed 2D shot
const cornerClip2d = async () => JSON.parse(await ev(`(()=>{ const f=[...document.querySelectorAll('[data-brick="frame"]')].map((n)=>n.getBoundingClientRect()).filter((r)=>r.width>0);
  const x0=Math.min(...f.map((r)=>r.left)), y0=Math.min(...f.map((r)=>r.top)), x1=Math.max(...f.map((r)=>r.right));
  const s=(x1-x0)*0.34; return JSON.stringify({ x: Math.max(0, x0-4), y: Math.max(0, y0-4), width: s, height: s }); })()`));
// 3D: the camera brought over the top-left corner (a raking tilt so a raised stone's sides and a cut edge read), the canvas shot
const cornerCam3d = async (W, H, ySign) => JSON.parse(await ev(`(async()=>{ const p=window.__preview, o=p._orbit, T=window.THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(0.55, 0, 0.35, 'ZXY')); o._targetOrb.r = 9;
  o._targetOrb.target.set(${-W / 2 + 2.2}, ${ySign} * ${H / 2 - 2.2}, o._targetOrb.target.z || 0);
  await new Promise((r)=>setTimeout(r,2500));
  const c=[...document.querySelectorAll('canvas')].map((n)=>n.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  return JSON.stringify({ x: c.left, y: c.top, width: c.width, height: c.height }); })()`));
const Y_SIGN = Number(process.env.QUOIN_Y_SIGN || 1);

if (PART === 'all' || PART === 'types' || PART === 'camera') {
  const TYPES = PART === 'camera' ? ['raised'] : JSON.parse(await ev(`(async()=>JSON.stringify(Object.keys((await import('/b-spline-gen/html/core/bricks/quoin-types.js')).QUOIN_TYPES)))()`));
  const cases = PART === 'camera' ? TYPES.map((t) => [t, () => clickEl(`brickFrameQuoin_${t}`, 1500)]) : [...TYPES.map((t) => [t, () => clickEl(`brickFrameQuoin_${t}`, 1500)]),
    ['older-L-wrap', () => ev(`(async()=>{ const B=${BP}; B.setFrameQuoin({ type:'plain', size:1.25, wrap:'L' }); await new Promise(r=>setTimeout(r,1500)); return 1; })()`)],
    ['generated', () => ev(`(async()=>{ const B=${BP}; B.generateFrameQuoin(4242); await new Promise(r=>setTimeout(r,1500)); return 1; })()`)]];
  for (const [name, pick] of cases) {
    if (!(await ev('!!document.getElementById("brickGenerate")?.offsetParent'))) { await clickEl('viewMode_2d', 2500); await frameRegion(); }
    await pick(); await lay();
    facts.types[name] = JSON.parse(await quoinFacts());
    console.log(name, JSON.stringify(facts.types[name]));
    await shot(`type_${name}_2d`);
    await shot(`type_${name}_2d_corner`, await cornerClip2d());
    await clickEl('editorApply', 3000); await settle();
    await clickEl('viewMode_3d', 3500); await settle();
    await shot(`type_${name}_3d`);
    await shot(`type_${name}_3d_corner`, { ...(await cornerCam3d(9, 12, Y_SIGN)), scale: 1 });
    await clickEl('viewMode_2d', 2500); await frameRegion();
  }
}

if (PART === 'all' || PART === 'card') {
  if (!(await ev('!!document.getElementById("brickGenerate")?.offsetParent'))) { await clickEl('viewMode_2d', 2500); await frameRegion(); }
  await clickEl('brickFrameQuoin_long_short', 1500); await lay();
  await clickEl('editorApply', 3000); await settle();
  await viewport(390, 844, true); await sleep(1200);
  const sidebarCorners = (rowId = 'brickFrameQuoinRow') => ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
    const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
    await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
    const e=document.getElementById(${JSON.stringify(rowId)}); e?.scrollIntoView({ block:'start' }); await new Promise((r)=>setTimeout(r,500)); return e && e.getClientRects().length ? 'ok' : 'ROW HIDDEN'; })`);
  const touch = () => ev(`JSON.stringify([...document.querySelectorAll('#brickFrameQuoinRow button, #brickFrameQuoinRow input')].filter((b)=>b.getClientRects().length).map((b)=>({ id:b.id, h:Math.round(b.getBoundingClientRect().height), w:Math.round(b.getBoundingClientRect().width) })).filter((x)=>x.h<28||x.w<28))`);
  for (const t of ['easy', 'full']) {
    console.log('tier', await tier(t));
    console.log('sidebar', await sidebarCorners());
    facts.card[`390-${t}`] = { small: JSON.parse(await touch()), ...JSON.parse(await quoinFacts()) };
    await shot(`card_390_${t}_corners`);
  }
  await clickEl('brickFrameQuoinTrigger', 800); await shot('card_390_full_corners-picker-open');
  facts.card.pickerOpen = { small: JSON.parse(await touch()) };
  await clickEl('brickFrameQuoin_custom', 1500);
  console.log('sidebar', await sidebarCorners('brickFrameQuoinParams'));
  facts.card.custom = { small: JSON.parse(await touch()), ...JSON.parse(await quoinFacts()) };
  await shot('card_390_full_corners-custom');
  await ev(`(async()=>{ document.getElementById('brickFrameQuoinParams').scrollIntoView({ block:'end' }); await new Promise(r=>setTimeout(r,400)); return 1; })()`);
  await shot('card_390_full_corners-custom-end');
  // a combination the rules flag (detection only): a V-joint on a small stone -- allowed, the note says why
  await clickEl('brickFrameQuoinParam_edge_vjoint', 1200);
  await setValue('brickFrameQuoinParam_edgeIn', 0.02, 'change', 1200);
  await ev(`(async()=>{ document.getElementById('brickFrameQuoinNote').scrollIntoView({ block:'center' }); await new Promise(r=>setTimeout(r,400)); return 1; })()`);
  facts.card.risk = JSON.parse(await quoinFacts());
  await shot('card_390_full_corners-custom-risk-note');
  await viewport(1000, 900, false); await sleep(1000);
}
writeFileSync(`${OUT}/facts${PART === 'all' ? '' : '-' + PART}.json`, JSON.stringify({ facts, errors }, null, 2));
console.log('errors', errors.length);
ws.close(); process.exit(0);
