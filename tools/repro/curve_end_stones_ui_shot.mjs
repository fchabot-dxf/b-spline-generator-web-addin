// curve-end-stones (Fred 2026-12-30): the Corners card's "Stones at curve ends" row at 390 px (phone, touch) -- template_11 9 x 12,
// Cornice dentil + Long & short, the row Off then On (the frame laid again with the stones), and the frame in the 2D editor.
// Usage: node tools/repro/curve_end_stones_ui_shot.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596), PART = process.argv[5] || 'all';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `curve-end-ui-chrome-${CDP}`);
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
const facts = {};
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await setValue('widthIn', 9, 'change', 1500); await setValue('heightIn', 12, 'change', 1500);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await setValue('editorFrameTemplate', 'template_11', 'change', 2500);
await frameRegion();
await ev(`(async()=>{ const B=${BP}; B.setFrameBandPreset('dentil_cornice'); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
await clickEl('brickFrameQuoin_long_short', 1500);
await clickEl('brickFrameQuoinParam_curveEnds_on', 1500); await lay();
const pieces = () => ev(`(async()=>{ const f=[...document.querySelectorAll('[data-brick="frame"]')]; return f.length; })()`);
facts.frame2dOn = { pieces: await pieces(), quoin: await ev(`(async()=>JSON.stringify((${ST}).P.brickSettings.frameQuoin))()`) };
await ev(`(async()=>{ document.activeElement?.blur?.(); return 1; })()`);
await shot('frame_2d_curve_ends_on');
await clickEl('editorApply', 3000); await settle();
await viewport(390, 844, true); await sleep(1200);
const toRow = () => ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
  const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
  await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
  const e=document.getElementById('brickFrameQuoinParam_curveEnds'); e?.scrollIntoView({ block:'center' }); await new Promise((r)=>setTimeout(r,500)); return e ? 'ok' : 'no row'; })`);
const rowFacts = () => ev(`(async()=>{ const g=document.getElementById('brickFrameQuoinParam_curveEnds'); if(!g) return 'null';
  return JSON.stringify({ quoin: (${ST}).P.brickSettings.frameQuoin, buttons: [...g.querySelectorAll('button')].map((b)=>{ const r=b.getBoundingClientRect(); return { text: b.textContent, active: b.classList.contains('active'), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) }; }),
    label: g.previousElementSibling?.textContent, rowsShown: [...document.querySelectorAll('#brickFrameQuoinParams [id^="brickFrameQuoinParam_"]')].map((e)=>e.id).filter((x)=>!/_(on|off)$|Slider$/.test(x)) }); })()`);
console.log('row', await toRow()); await sleep(800);
facts.on390 = JSON.parse(await rowFacts());
await shot('corners_390_curve_ends_on');
await ev(`(async()=>{ document.getElementById('brickFrameQuoinParam_curveEnds_off')?.click(); return 1; })()`); await settle(); await sleep(1500);
console.log('row', await toRow()); await sleep(800);
facts.off390 = JSON.parse(await rowFacts());
await shot('corners_390_curve_ends_off');
console.log(JSON.stringify(facts));
writeFileSync(`${OUT}/ui-facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill(); process.exit(0);
