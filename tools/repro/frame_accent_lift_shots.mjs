// frame-accent-lift (Fred 2026-12-29, "these should be considered accents, and adjustable"): shots of the built app, headless.
// (settings-overlap 2026-12-29: the row is General's brickAccentLiftRow now -- the ONE Accent lift, brickSettings.accentLiftIn)
//   - Main app: the Brick frame card at 390 px (phone, touch, Easy) with the Accent lift row (a new board);
//   - Editor: the Brick frame panel at 390 px with the row;
//   - 3D at 820 px: Banded arch at Accent lift = the rule's step today, 0 and -0.0625, and the Bead arch at today's step.
// Prints each row's touch-target heights and each 3D case's laid tops (Max Height + the pieces' height offset).
// Usage: node tools/repro/frame_accent_lift_shots.mjs <outdir> [http port] [cdp port]
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8987', CDP = Number(process.argv[4] || 9587);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `frame-accent-lift-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools', 'brick-matrix', 'serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('pids', server.pid, chrome.pid);
const cleanup = () => { for (const pid of [chrome.pid, server.pid]) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); };
process.on('exit', cleanup); // only the two processes this script started
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip = null) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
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
const preset = async (p) => { await ev(`(async()=>{ (${BP}).setFrameBandPreset(${JSON.stringify(p)}); return 1; })()`); await sleep(2500); };
const targets = (sel) => ev(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(sel)})].filter((b)=>b.getClientRects().length).map((b)=>({ id: b.id || b.tagName + (b.textContent ? ':' + b.textContent.trim() : ''), h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width) })))`);
const facts = {};
const start = async (vw, vh, mobile) => {
  await viewport(vw, vh, mobile);
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
  console.log('tier', await tier('full'));
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
  await setValue('widthIn', 7, 'change', 1500); await setValue('heightIn', 9, 'change', 1500);
  await setValue('editorFrameTemplate', '', 'change', 2500);
  await frameRegion();
  await setValue('brickSize', 1, 'change', 1500);
};
const card = async (name) => {
  await clickEl('editorApply', 3000); await settle();
  console.log('tier', await tier('easy'));
  const r = await ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
    const l=(window.svgEditor?._layers || []).find((x) => x && x.brickKind === 'frame'); if (!l) return 'no frame layer';
    await s.selectSidebarRow('bricks', l.id); await new Promise((r)=>setTimeout(r,900));
    const e=document.getElementById('brickAccentLiftRow'); e?.scrollIntoView({ block:'center' }); await new Promise((r)=>setTimeout(r,600));
    return JSON.stringify({ inSidebar: !!e?.closest('.cad-sidebar'), shown: !!e && e.getClientRects().length > 0, value: document.getElementById('brickAccentLift')?.value }); })`);
  console.log(name, r); facts[name] = { card: JSON.parse(r), targets: JSON.parse(await targets('#brickAccentLiftRow input, #brickAccentLiftRow button')) };
  console.log(name, 'targets', JSON.stringify(facts[name].targets));
  await shot(name);
};
// ---- 390 px: the Editor panel, then the Main app card (new board)
await start(390, 844, true);
await preset('arch_banded');
await clickEl('brickGenerate', 3000);
await ev(`(async()=>{ const e=document.getElementById('brickAccentLiftRow'); e?.scrollIntoView({ block:'center' }); await new Promise((r)=>setTimeout(r,600)); return 1; })()`);
facts.editor_390 = { targets: JSON.parse(await targets('#brickAccentLiftRow input, #brickAccentLiftRow button')),
  shown: await ev(`document.getElementById('brickAccentLiftRow')?.getClientRects().length > 0`), inEditor: await ev(`!!document.getElementById('brickAccentLiftRow')?.closest('#brickFrameSection')`) };
console.log('editor_390', JSON.stringify(facts.editor_390));
await shot('editor_390_accent_lift');
await card('card_390_easy_accent_lift');
// ---- 820 px: 3D of the Banded arch at the rule's step, 0, -1/16; the Bead arch at the step
await start(820, 1000, false);
const tops = () => ev(`(async()=>{ const { P }=${ST}; const M=P.brickSettings.reliefIn, g={};
  for (const el of document.querySelectorAll('[data-brick-gen="1"][data-brick="frame"]')) { const k=el.getAttribute('data-brick-arch')||'band'; const t=+(M+(Number(el.getAttribute('data-brick-height-offset'))||0)).toFixed(4); (g[k]||(g[k]=new Set())).add(t); }
  return JSON.stringify({ M, lift: P.brickSettings.accentLiftIn ?? null, tops: Object.fromEntries(Object.entries(g).map(([k,s])=>[k,[...s].sort()])) }); })()`);
for (const [tag, p, lift] of [['banded_today', 'arch_banded', null], ['banded_0', 'arch_banded', 0], ['banded_-0.0625', 'arch_banded', -0.0625], ['bead_today', 'arch_bead', null]]) {
  if (!(await ev('!!document.getElementById("brickGenerate")?.offsetParent'))) { await clickEl('viewMode_2d', 2500); await frameRegion(); }
  await preset(p);
  if (lift !== null) await ev(`(async()=>{ (${BP}).setAccentLift(${lift}); return 1; })()`);
  else await ev(`(async()=>{ const { P }=${ST}; if ('accentLiftIn' in P.brickSettings) { delete P.brickSettings.accentLiftIn; (${BP}).commitBrickSetting('generate'); } return 1; })()`);
  await sleep(2500);
  facts[tag] = JSON.parse(await tops());
  console.log(tag, JSON.stringify(facts[tag]));
  await clickEl('editorApply', 3000); await settle();
  await clickEl('viewMode_3d', 3500); await settle();
  // the arch's head, seen from the front and low (its raised band + keystone against the rings)
  await ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
    o._targetOrb.q.setFromEuler(new T.Euler(1.2, 0, 0, 'ZXY')); o._targetOrb.r = 4.6; o._targetOrb.target.set(0, 2.6, o._orb.target.z);
    o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
    const pos = new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q); p._camera.position.addVectors(o._orb.target, pos); p._camera.quaternion.copy(o._orb.q);
    o.updateFrustum(); p._needsRender = true; await new Promise((r)=>setTimeout(r,2000)); return 1; })()`);
  const rect = await ev(`(() => { const c = window.__preview._renderer.domElement.getBoundingClientRect(); return { x: c.x, y: c.y, width: c.width, height: c.height }; })()`);
  await shot(`3d_${tag}`, rect);
}
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close();
process.exit(0);
