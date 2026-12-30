// All-around brick frames (Fred 2026-12-29): the seven new tiles in the Brick frame picker at 390 px (phone, touch, Easy) --
// the card, the open picker scrolled to the new tiles (their sizes measured: touch targets >= 28 px), and the card on the
// Keystone all around with its Corners row.
// Usage: node tools/repro/arch_all_around_picker_shots.mjs <outdir> <http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8961', CDP = Number(process.argv[4] || 9593);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `arch-all-around-picker-chrome-${CDP}`);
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
const lay = async () => { await clickEl('brickGenerate', 2500); };
const NEW = ['arch_all', 'arch_head_all', 'arch_alt_all', 'arch_gauged_all', 'arch_banded_all', 'arch_stepped_all', 'arch_bead_all'];
const facts = {};
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await setValue('editorFrameTemplate', 'template_2', 'change', 2500);
await frameRegion();
await clickEl('brickFramePreset_arch_head_all', 600);
await lay();
await clickEl('editorApply', 3000); await settle();
await viewport(390, 844, true); await sleep(1200);
console.log('tier', await tier('easy'));
const toCard = () => ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
  const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
  await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
  const e=document.querySelector('.cad-sidebar #brickFramePresetRow') || document.getElementById('brickFramePresetRow'); e?.scrollIntoView({ block:'start' }); await new Promise((r)=>setTimeout(r,500)); return 'ok'; })`);
console.log('sidebar', await toCard());
await shot('card_390_arch_head_all');
await clickEl('brickFramePresetTrigger', 800);
await ev(`(async()=>{ document.getElementById('brickFramePreset_arch_all')?.scrollIntoView({ block:'start' }); await new Promise((r)=>setTimeout(r,600)); return 1; })()`);
await shot('picker-open_390_new-tiles');
facts.tiles = JSON.parse(await ev(`JSON.stringify(${JSON.stringify(NEW)}.map((id)=>{ const b=document.getElementById('brickFramePreset_'+id); if(!b) return { id, missing:true }; const r=b.getBoundingClientRect();
  return { id, name: b.dataset.name || b.getAttribute('aria-label') || b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), shown: r.width > 0 && r.height > 0, icon: !!b.querySelector('svg') }; }))`));
console.log('tiles', JSON.stringify(facts.tiles));
// pick the Keystone all around from the open picker (a real tap on its tile): the card shows it, with its Corners row
await clickEl('brickFramePreset_arch_all', 1500);
await ev(`(async()=>{ document.querySelector('.cad-popover-close, [data-popover-close]')?.click(); await new Promise((r)=>setTimeout(r,400)); return 1; })()`);
console.log('sidebar', await toCard());
facts.keystoneAll = JSON.parse(await ev(`(async()=>{ const { P }=${ST}; const w=document.getElementById('brickFrameQuoinTriggerWrap'); const r=w?.getBoundingClientRect();
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, name: document.getElementById('brickFramePresetTriggerName')?.textContent, cornersRow: !!(r && r.width > 0), cornersH: r ? Math.round(r.height) : 0 }); })()`));
console.log('keystoneAll', JSON.stringify(facts.keystoneAll));
await shot('card_390_arch_all');
writeFileSync(`${OUT}/picker-facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill(); process.exit(0);
