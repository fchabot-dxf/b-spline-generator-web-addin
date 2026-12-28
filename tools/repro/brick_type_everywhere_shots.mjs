// Brick type everywhere (Fred 2026-12-28, "every wall and frame pattern that can do it should allow choosing brick types"):
// the main app's layer card at a phone width, the Bricks section from its head down to the Brick type row, per pattern / preset
// (Wall Stretcher / Fieldstone / None, Brick frame Plain / Raised / Quoin, Strokes) -- plus a facts file (the types shown, the
// active one, the row hidden or not, each button's height: touch targets >= 28 px).
// Usage: node tools/repro/brick_type_everywhere_shots.mjs <outdir> [width] [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py, so the CSS loads), headless Chrome (never a visible
// window), fresh storage, Math.random seeded. Kills only the server + Chrome it started.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || '.evidence/brick-type-everywhere');
const W = Number(process.argv[3] || 390), HP = process.argv[4] || '18771', CDP = Number(process.argv[5] || 19771);
const H = 844;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
try { await fetch(`http://127.0.0.1:${HP}/`); console.error(`port ${HP} is already in use`); process.exit(2); } catch { /* free */ }
const PROFILE = path.join(os.tmpdir(), `brick-type-${CDP}-${Date.now()}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const stop = () => { for (const p of [chrome, server]) { try { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} } try { rmSync(PROFILE, { recursive: true, force: true }); } catch {} };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const metrics = (h) => send('Emulation.setDeviceMetricsOverride', { width: W, height: h, deviceScaleFactor: 1, mobile: true });
await metrics(H);
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0) return; } };
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500);
for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
await settle();
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')})?.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const CARD = (kind) => ev(`(async()=>{ const m = await import('/b-spline-gen/html/main/sidebar-tabs.js'); await m.revealSidebarSection('panel-layers');
  const s = await import('/b-spline-gen/html/main/layer-stack.js'); if (!s.stackItems().some((i) => i.type === 'brick')) { await s.addStackFeature('brick'); await new Promise(r=>setTimeout(r,2500)); }
  const l = (window.svgEditor?._layers || []).find((x) => x && x.brickKind === ${JSON.stringify(kind)});
  await s.selectSidebarRow('bricks', l ? l.id : null); await new Promise(r=>setTimeout(r,1500)); return l ? l.id : null; })()`);
const vis = `const vis=(e)=>!!e && e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none';`;
const rowFacts = () => ev(`(async()=>{ ${vis} const row=document.getElementById('brickSharedSet'); const st = await import('/b-spline-gen/html/core/state.js');
  const btns=[...row.querySelectorAll('[id^="brickSet_"]')].filter(vis);
  return JSON.stringify({ rowShown: vis(row) && !row.classList.contains('hidden'), shown: btns.map(b=>b.id+':'+b.textContent.trim()), active: btns.filter(b=>b.classList.contains('active')).map(b=>b.id),
    buttonH: btns.map(b=>Math.round(b.getBoundingClientRect().height)), setIds: st.P.brickSettings.setIds, wallStoneSetId: st.P.brickSettings.wallStoneSetId ?? null,
    pattern: st.P.brickSettings.pattern, frameBandPreset: st.P.brickSettings.frameBandPreset }); })()`).then(JSON.parse);
// the Bricks group of the card, from its head down to the Brick type row (+ the next row); the whole group when the row is hidden
const shot = async (name, anchor) => {
  await metrics(H);
  const card = JSON.parse(await ev(`(()=>{ const c=document.getElementById('layerStackCard'); const r=c.getBoundingClientRect(); return JSON.stringify({ y: r.top+scrollY, h: r.height }); })()`));
  await metrics(Math.max(H, Math.ceil(card.y + card.h + 60))); await sleep(500);
  await ev(`(()=>{ const e=document.getElementById('layerStackCard'); for (let p=e; p; p=p.parentElement) { if (p.scrollHeight > p.clientHeight + 2) p.scrollTop = 0; } window.scrollTo(0,0); })()`);
  await sleep(300);
  const b = JSON.parse(await ev(`(()=>{ ${vis} const a=document.getElementById(${JSON.stringify(anchor)}); const set=document.getElementById('brickSharedSet');
    const g=(a && a.closest('.layer-card-group')) || a; const gr=g.getBoundingClientRect();
    let bottom = gr.bottom; if (vis(set) && !set.classList.contains('hidden')) { const n=[...set.parentElement.children].slice([...set.parentElement.children].indexOf(set)+1).find(vis); bottom = Math.min(gr.bottom, (n||set).getBoundingClientRect().bottom + 6); }
    else bottom = Math.min(gr.bottom, a.getBoundingClientRect().bottom + 160);
    return JSON.stringify({ x: gr.left, y: gr.top+scrollY, w: gr.width, h: bottom-gr.top }); })()`));
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: Math.max(0, b.x), y: Math.max(0, b.y), width: Math.min(W, b.w), height: Math.max(20, b.h), scale: 1 } });
  const f = `${OUT}/bt${W}_${name}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f, Math.round(b.h));
  await metrics(H); await sleep(300);
};
const click = async (btn) => { await ev(`document.getElementById(${JSON.stringify(btn)})?.click()`); await sleep(800); await settle(); };
const CASES = [
  ['wall_stretcher', 'wall', 'brickPattern_stretcher', 'brickWallPatternRow'],
  ['wall_fieldstone', 'wall', 'brickPattern_fieldstone', 'brickWallPatternRow'],
  ['wall_fieldstone_greystone', 'wall', 'brickSet_5', 'brickWallPatternRow'],
  ['wall_none', 'wall', 'brickPattern_none', 'brickWallPatternRow'],
  ['frame_plain', 'frame', 'brickFramePreset_plain', 'brickFramePresetRow'],
  ['frame_raised', 'frame', 'brickFramePreset_raised', 'brickFramePresetRow'],
  ['frame_quoin', 'frame', 'brickFramePreset_quoin', 'brickFramePresetRow'],
  ['strokes', 'brush', null, 'brickSharedSet'],
];
const facts = { width: W, errors };
for (const t of ['full', 'easy']) {
  await tier(t);
  for (const [name, kind, btn, anchor] of CASES) {
    if (t === 'easy' && !['wall_stretcher', 'frame_plain', 'strokes'].includes(name)) continue;
    await CARD(kind); await sleep(500);
    if (t === 'easy') await ev(`(async()=>{ const v = await import('/b-spline-gen/html/main/easy-view.js'); v.openEasySection?.('panel-layers'); await new Promise(r=>setTimeout(r,900)); })()`);
    if (btn) await click(btn);
    facts[`${t}_${name}`] = await rowFacts();
    console.log(t, name, JSON.stringify(facts[`${t}_${name}`]));
    await shot(`${t}_${name}`, anchor);
  }
}
writeFileSync(`${OUT}/bt${W}_facts.json`, JSON.stringify(facts, null, 2));
ws.close(); stop();
process.exit(0);
