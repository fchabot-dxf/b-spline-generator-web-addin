// Brick frame Bottom edge (Fred 2026-12-27, "remove bottom edge of frame for a portal look"; Brick frame only): shots of the
// built app -- template_2 4x6 at 0.5 in, three presets (Plain soldier 1 band, Quoin 2 bands, Arch + keystone), the Bottom
// edge On and Off, the 2D editor and the 3D view, at 390 px (phone, touch) and 820 px; plus the Frame card at 390 Easy.
// Usage: node tools/repro/brick_frame_open_bottom_shots.mjs <outdir> <http port> <cdp port> [sills]
// sills: 820 px only, every preset with the edge Off, the portal Sills box off and on (Fred 2026-12-27, "Add sills as
// checkbox to portal"; the arch opens too), + the Frame card with the Sills box.
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8997', CDP = Number(process.argv[4] || 9597), SILLS = process.argv[5] === 'sills';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `brick-frame-open-bottom-chrome-${CDP}`);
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
// what the laid frame is: its pieces, how far down they reach, and the wall's
const facts = {};
const layFacts = () => ev(`(async()=>{ const { P }=${ST}; const ys=(sel)=>[...document.querySelectorAll(sel)].map((n)=>{ try { const b=n.getBBox(); return b.y+b.height; } catch(_) { return NaN; } });
  const f=ys('[data-brick="frame"]'), w=ys('[data-brick="wall"]');
  return JSON.stringify({ preset: P.brickSettings.frameBandPreset, bottomEdge: P.brickSettings.frameBottomEdge, frameBricks: f.length, wallBricks: w.length,
    frameLowest: Math.max(...f), wallLowest: Math.max(...w), rowShown: document.getElementById('brickFrameBottomEdgeRow')?.style.display !== 'none',
    sills: P.brickSettings.frameSills, sillsShown: document.getElementById('brickFrameSillsRow')?.style.display !== 'none' }); })()`);
// the arch does not fit template_2 4x6 at 0.5 in (the option says so): it is shot on the 7x9 board at its own 1 in
const T2 = { W: 4, H: 6, tpl: 'template_2', size: 0.5 }, RECT = { W: 7, H: 9, tpl: '', size: 1 };
const PRESETS = [
  { tag: 'plain-soldier-1', entry: 'plain', options: [['bands', 1], ['style', 'soldier']], board: T2 },
  { tag: 'quoin-2', entry: 'quoin', options: [['bands', 2]], board: T2 },
  { tag: 'arch-keystone', entry: 'arch', options: [], board: RECT },
];
let boardNow = null;
const setBoard = async (b) => {
  if (boardNow === b) return;
  await setValue('widthIn', b.W, 'change', 1500); await setValue('heightIn', b.H, 'change', 1500);
  await setValue('editorFrameTemplate', b.tpl, 'change', 2500);
  await frameRegion();
  await setValue('brickSize', b.size, 'change', 1500);
  boardNow = b;
};
const start = async (vw, vh, mobile) => {
  await viewport(vw, vh, mobile);
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
  console.log('tier', await tier('full'));
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
  await frameRegion();
  boardNow = null;
};
const to2d = async () => { if (!(await ev('!!document.getElementById("brickGenerate")?.offsetParent'))) { await clickEl('viewMode_2d', 2500); await frameRegion(); } };
const setSills = (on) => ev(`(async()=>{ const b=document.getElementById('brickFrameSills'); if(!b) return 'MISSING'; b.checked=${on}; b.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,800)); return 'ok'; })()`);
const RUNS = SILLS ? [['off', false], ['off', true]] : [['on', null], ['off', null]];
for (const [vw, vh, mobile] of SILLS ? [[820, 1000, false]] : [[390, 844, true], [820, 1000, false]]) {
  await start(vw, vh, mobile);
  for (const p of PRESETS) {
    for (const [edge, sills] of RUNS) {
      await to2d();
      await setBoard(p.board);
      await clickEl('brickFramePreset_none', 400);
      await clickEl(`brickFramePreset_${p.entry}`, 600);
      for (const [k, v] of p.options) await clickEl(`brickFrameOption_${k}_${v}`, 600);
      await clickEl(`brickFrameBottomEdge_${edge}`, 800);
      if (sills !== null) console.log('sills', sills, await setSills(sills));
      await lay();
      const key = `${vw}_${p.tag}_edge-${edge}${sills === null ? '' : sills ? '_sills-on' : '_sills-off'}`;
      facts[key] = JSON.parse(await layFacts());
      console.log(key, JSON.stringify(facts[key]));
      await shot(`${key}_2d`);
      await clickEl('editorApply', 3000); await settle();
      await clickEl('viewMode_3d', 3500); await settle();
      // the board seen from the front, tilted down from the top (the bottom edge nearest): where the portal opens
      await ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview; p._orbit.animateTo(0, 0.6); p._needsRender = true; await new Promise((r)=>setTimeout(r,2500)); return 1; })()`);
      await shot(`${key}_3d`);
    }
  }
}
// the Frame card in the main app's sidebar at 390 (phone, Easy): the Bottom edge row under the preset (Plain soldier, Off)
if (!SILLS) { await viewport(390, 844, true); await sleep(800); }
await to2d(); await setBoard(T2); await clickEl('brickFramePreset_plain', 600); await clickEl('brickFrameBottomEdge_off', 800); await lay();
await clickEl('editorApply', 3000); await settle();
console.log('tier', await tier('easy'));
console.log('sidebar', await ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
  const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
  await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
  const e=document.getElementById('brickFrameBottomEdgeRow'); e?.scrollIntoView({ block:'center' }); await new Promise((r)=>setTimeout(r,500));
  const btns=[...document.querySelectorAll('#brickFrameBottomEdgeRow button, #brickFrameSillsRow label')].map((b)=>({ id:b.id || b.tagName, h:Math.round(b.getBoundingClientRect().height), w:Math.round(b.getBoundingClientRect().width), active:b.classList.contains('active') }));
  return JSON.stringify({ inSidebar: !!e?.closest('.cad-sidebar'), shown: !!e && e.getClientRects().length > 0, btns }); })`));
await shot(SILLS ? 'card_820_easy_sills' : 'card_390_easy_bottom-edge');
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
