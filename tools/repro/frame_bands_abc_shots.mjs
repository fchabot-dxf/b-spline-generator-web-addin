// frame-bands-abc evidence (owner 2026-12-28, the frame mock sheet's "B Chequer band"): the Chequer band on a NEW 9 x 12 portrait
// board -- the 2D editor, a close-up of one corner's mitre, the 3D face view (ground grid hidden) -- and the Frame picker open at
// 390 px (touch) with the Chequer tile. Math.random seeded, headless Chrome (windowsHide), the Chrome it starts killed on exit.
// Usage: node tools/repro/frame_bands_abc_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596), PART = 'after';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `frame-bands-abc-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1400,1100', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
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

const shotClip = async (n, rect) => {
  const params = { format: 'png' };
  if (rect) params.clip = { x: rect.x, y: rect.y, width: rect.w, height: rect.h, scale: rect.scale || 1 };
  const r = await send('Page.captureScreenshot', params); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f);
};
const boardRect2d = async () => JSON.parse((await ev(`(async()=>{ const c=[...document.querySelectorAll('[data-brick]')]; if(!c.length) return null;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(const n of c){ const r=n.getBoundingClientRect(); if(!r.width) continue; x0=Math.min(x0,r.left); y0=Math.min(y0,r.top); x1=Math.max(x1,r.right); y1=Math.max(y1,r.bottom); }
  return JSON.stringify({x:x0,y:y0,w:x1-x0,h:y1-y0}); })()`)) || 'null');
const canvasRect3d = async () => JSON.parse((await ev(`(async()=>{ const c=[...document.querySelectorAll('canvas')].filter(c=>c.getClientRects().length).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; if(!c) return null; const r=c.getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height}); })()`)) || 'null');
const bp = (expr) => ev(`(async()=>{ const B=${BP}; ${expr}; await new Promise(r=>setTimeout(r,700)); return 1; })()`);
await viewport(1400, 1100, false);
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await setValue('widthIn', 9, 'change', 1500); await setValue('heightIn', 12, 'change', 1500);
await setValue('editorFrameTemplate', '', 'change', 2500);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await frameRegion();
console.log('pick', await clickEl('brickFramePreset_chequer', 800));
await bp(`B.selectBrickRegion('wall')`); await bp(`B.setWallPattern('running_bond', 'none')`); await bp(`B.setBrickSize(0.75, 'none', 'wall')`);
await clickEl('brickGenerate', 4000); await settle();
console.log('facts', await ev(`(async()=>{ const { P }=${ST}; return JSON.stringify({ frame: P.brickSettings.frameBandPreset, reliefRule: P.brickSettings.reliefRule, sizes: P.brickSettings.sizeByElement,
  frameBricks: document.querySelectorAll('[data-brick="frame"]').length, wallBricks: document.querySelectorAll('[data-brick="wall"]').length, board: [P.widthIn, P.heightIn] }); })()`));
const r2 = await boardRect2d();
await shotClip('chequer_2d', { ...r2, scale: Math.max(1, 900 / r2.h) });
// one corner (top right): 1.6 in of the board's 9 in width, at 4x
const cw = (r2.w * 1.6) / 9;
await shotClip('chequer_corner_2d', { x: r2.x + r2.w - cw, y: r2.y, w: cw, h: cw, scale: 4 });
await clickEl('editorApply', 3500); await settle();
await clickEl('viewMode_3d', 4000); await settle();
console.log('view', await ev(`(async()=>{ const v=window.__preview; try{ v.setGroundGridVisible(false); }catch(e){} try{ v.setCurvesVisible(false); }catch(e){} try{ v.setSelectionOutline(null); }catch(e){} v._orbit._homeIndex=0; const h=v.goHome(); await new Promise(r=>setTimeout(r,3000)); return h && h.id; })()`));
await shotClip('chequer_3d', await canvasRect3d());
// the picker at 390 px, touch
await viewport(390, 844, true); await sleep(1200);
console.log('tier', await tier('easy'));
console.log('sidebar', await ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
  const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
  await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
  const e=document.querySelector('.cad-sidebar #brickFramePresetRow') || document.getElementById('brickFramePresetRow'); e?.scrollIntoView({ block:'start' }); await new Promise((r)=>setTimeout(r,500)); return 'ok'; })`));
await shot('bands_390');
await clickEl('brickFramePresetTrigger', 800); await shot('picker-open_390');
console.log('tiles', await ev(`JSON.stringify([...document.querySelectorAll('[id^="brickFramePreset_"]')].map((b)=>b.id.replace('brickFramePreset_','')))`));
console.log('tile sizes', await ev(`JSON.stringify([...document.querySelectorAll('[id^="brickFramePreset_"]')].map((b)=>{ const r=b.getBoundingClientRect(); return [b.id.replace('brickFramePreset_',''), Math.round(r.width), Math.round(r.height)]; }))`));
console.log('errors', JSON.stringify(errors));
ws.close(); process.exit(0);
