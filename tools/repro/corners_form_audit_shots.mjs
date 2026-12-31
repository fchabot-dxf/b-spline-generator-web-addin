// corners-form-audit (Fred 2026-12-31: "the quoin form is a mess, settings dont change anything"): the Corners card on a board
// shaped like his shot -- template_2 (Narrow Neck) 6 x 9, frame brick 0.6 in, Bottom edge off, a Custom quoin (Oblong, Long side
// 2, Long along Up, no stone per arm, curve ends Off, Raised, Chamfer 0.04, Motif Palmette) -- on the Banded arch all around
// (every corner stone the arch's springer) and on a plain soldier band. Phone (390 px, touch) and desktop shots of the card.
// Usage: node tools/repro/corners_form_audit_shots.mjs <outdir> <http port> <cdp port> <label: before|after>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8997', CDP = Number(process.argv[4] || 9597), LABEL = process.argv[5] || 'after';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `corners-form-audit-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 1, ...clip }, captureBeyondViewport: true } : {}) }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const viewport = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
};
await viewport(1400, 1000, false);
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const tier = (t) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const lay = async () => { await clickEl('brickGenerate', 2500); await settle(); };
const FRED_Q = { type: 'custom', size: 1.25, shape: 'oblong', longShare: 2, longArm: 'vertical', stones: 0, course: 1, alternation: 'none', ratio: 2, wrap: 'none', curveEnds: 'off',
  relief: 'raised', edge: 'chamfer', edgeIn: 0.04, face: 'motif', motif: 'palmette', motifProfile: null, motifRelief: null };
const facts = {};
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
console.log('tier', await tier('full'));
await setValue('widthIn', 6, 'change', 1500); await setValue('heightIn', 9, 'change', 1500);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await setValue('editorFrameTemplate', 'template_2', 'change', 2500);
await frameRegion();
const cardFacts = () => ev(`(async()=>{ const c=document.getElementById('brickFrameQuoinParams'); if(!c) return 'null';
  const rows=[...c.querySelectorAll('[id^="brickFrameQuoinParam_"]')].map((e)=>e.id.replace('brickFrameQuoinParam_','')).filter((k)=>!/_|Slider$|Trigger/.test(k));
  const r=c.getBoundingClientRect(); const small=[...c.querySelectorAll('button, input')].filter((b)=>{ const q=b.getBoundingClientRect(); return q.width>0 && q.height>0 && q.height<28; }).map((b)=>b.id||b.className);
  return JSON.stringify({ quoin: (${ST}).P.brickSettings.frameQuoin, preset: (${ST}).P.brickSettings.frameBandPreset, rows, headings: [...c.querySelectorAll('.quoin-param-group')].map((h)=>h.textContent),
    note: document.getElementById('brickFrameQuoinNote')?.style.display === 'none' ? '' : document.getElementById('brickFrameQuoinNote')?.textContent, cardH: Math.round(r.height), under28: small }); })()`);
const toCard = () => ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
  const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
  await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
  const e=document.getElementById('brickFrameQuoinRow'); e?.scrollIntoView({ block:'start' });
  let n=e?.parentElement; while(n && !(n.scrollHeight>n.clientHeight+1 && /auto|scroll/.test(getComputedStyle(n).overflowY))) n=n.parentElement; if(n) n.scrollTop -= 90; // clear the pinned card heads
  await new Promise((r)=>setTimeout(r,500)); return e ? 'ok' : 'no row'; })`);
const cardClip = () => ev(`(async()=>{ const e=document.getElementById('brickFrameQuoinRow'); const r=e.getBoundingClientRect(); return JSON.stringify({ x: Math.max(0, r.left - 8), y: Math.max(0, r.top + window.scrollY - 8), width: r.width + 16, height: r.height + 16 }); })()`);
for (const [name, preset] of [['arch_banded_all', 'arch_banded_all'], ['plain_soldier_1', 'plain_soldier_1']]) {
  await viewport(1400, 1000, false); await sleep(800);
  await clickEl('editorTabBrick', 800).catch(() => {});
  await frameRegion();
  await ev(`(async()=>{ const B=${BP}; B.setFrameBandPreset(${JSON.stringify(preset)}); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  await setValue('brickSize', 0.6, 'change', 1500);
  await clickEl('brickFrameBottomEdge_off', 1500);
  await ev(`(async()=>{ const B=${BP}; B.setFrameQuoin(${JSON.stringify(FRED_Q)}); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  await lay();
  await ev(`(async()=>{ document.activeElement?.blur?.(); return 1; })()`);
  await shot(`${LABEL}_${name}_frame_2d`);
  await clickEl('editorApply', 3000); await settle();
  for (const [vw, vh, mobile, tag] of [[390, 844, true, '390'], [1400, 1000, false, 'desktop']]) {
    await viewport(vw, vh, mobile); await sleep(1200);
    console.log('card', await toCard()); await sleep(800);
    facts[`${name}_${tag}`] = JSON.parse(await cardFacts());
    // viewport shots (a clip past a scrolled sidebar's box renders blank): the card's top, then one screen further down
    await shot(`${LABEL}_${name}_corners_${tag}`);
    await ev(`(async()=>{ const e=document.getElementById('brickFrameQuoinRow'); let n=e.parentElement; while(n && !(n.scrollHeight>n.clientHeight+1 && /auto|scroll/.test(getComputedStyle(n).overflowY))) n=n.parentElement; if(n) n.scrollTop += Math.round(n.clientHeight*0.8); return 1; })()`); await sleep(500);
    await shot(`${LABEL}_${name}_corners_${tag}_more`);
  }
  // back to the editor for the next preset
  await viewport(1400, 1000, false); await sleep(800);
  await clickEl('viewMode_2d', 3000);
}
console.log(JSON.stringify(facts, null, 1));
writeFileSync(`${OUT}/${LABEL}-facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill(); process.exit(0);
