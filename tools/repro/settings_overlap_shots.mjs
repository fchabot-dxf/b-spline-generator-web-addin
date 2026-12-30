// settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout"; Uneven lengths = lengths only): shots of the built app, headless.
//   3d    -- two boards at Height 0.065, each with a Wall Raised pattern (checker, Uneven lengths 1) and a Brush stroke (checker
//            accent): A = Banded arch + Long & short corners, B = Dogtooth band + Long & short corners. Run it once against the
//            base's served tree and once against this branch's: the before / after pair. Prints each board's laid tops per layer
//            (Height + the pieces' height offsets) and the mask's accent lift.
//   cards -- 390 px (phone, touch): the Editor's General panel with the one Accent lift under the Height, the Wall / Frame /
//            Strokes accent rows with no level box, and the Main app's Bricks card (Easy) with the row.
// Usage: node tools/repro/settings_overlap_shots.mjs <outdir> <served bspline-frame-builder dir> <3d|cards> [http port] [cdp port]
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.resolve(process.argv[2]), SERVED = path.resolve(process.argv[3]), MODE = process.argv[4] || '3d';
const HP = process.argv[5] || '8991', CDP = Number(process.argv[6] || 9591);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `settings-overlap-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools', 'brick-matrix', 'serve.py'), HP], { cwd: SERVED, stdio: 'ignore', windowsHide: true });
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
const region = async (r) => { await ev(`(async()=>{ (${BP}).selectBrickRegion(${JSON.stringify(r)}); return 1; })()`); await sleep(900); };
const draw = (pts) => ev(`(async()=>{ const T=await import('/b-spline-gen/html/editor/editor-brick-tool.js'); const ed=window.svgEditor, cx=ed._mW/2, cy=ed._mH/2, pts=${JSON.stringify(pts)};
  const at=([x,y])=>({ x: cx+x, y: cy+y }); T.brickBrushHandler.start(ed, at(pts[0]));
  for (let k=1;k<pts.length;k++) for (let t=1;t<=8;t++) { const a=pts[k-1], b=pts[k]; T.brickBrushHandler.update(ed, at([a[0]+(b[0]-a[0])*t/8, a[1]+(b[1]-a[1])*t/8])); }
  await T.brickBrushHandler.finish(ed); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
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
};
// the board: Height 0.065 (General), the frame preset + Long & short corners, the Wall's Raised pattern at Uneven lengths 1, a stroke
const buildBoard = async (preset) => {
  await region(null);
  await setValue('brickReliefHeight', 0.065, 'change', 1500);
  await region('frame');
  await ev(`(async()=>{ (${BP}).setFrameBandPreset(${JSON.stringify(preset)}); return 1; })()`); await sleep(2500);
  await ev(`(async()=>{ (${BP}).setFrameQuoin('long_short'); return 1; })()`); await sleep(2500);
  await region('wall');
  await clickEl('brickAccent_checker', 1500);
  await setValue('brickRustic_wall', 1, 'change', 2000);
  await region('strokes');
  await ev(`(async()=>{ const B=${BP}; B.setElementAccent && B.setElementAccent('brush', { preset: 'checker' }); return 1; })()`); await sleep(800);
  await clickEl('brickTool_brush', 600);
  await draw([[-2.6, 2.2], [2.6, 2.2]]);
  await region(null);
};
const tops = () => ev(`(async()=>{ const { P }=${ST}; const M=P.brickSettings.reliefIn, g={};
  for (const el of document.querySelectorAll('[data-brick-gen="1"][data-brick]')) { const k=el.getAttribute('data-brick') + (el.getAttribute('data-brick-arch') ? ':' + el.getAttribute('data-brick-arch') : '');
    const t=+(M+(Number(el.getAttribute('data-brick-height-offset'))||0)).toFixed(4); (g[k]||(g[k]={}))[t]=(g[k][t]||0)+1; }
  const mm = await import('/b-spline-gen/html/main/stamp-mask-manager.js'); const o = mm.brickMaskOptions ? mm.brickMaskOptions(P.brickSettings) : {};
  return JSON.stringify({ M, accentLiftIn: o.accentLiftIn ?? null, wallAccentLevel: o.accent?.levelIn ?? null, brushAccentLevel: o.brushAccent?.levelIn ?? null,
    stored: { accentLiftIn: P.brickSettings.accentLiftIn ?? null, frameAccentLiftIn: P.brickSettings.frameAccentLiftIn ?? null }, tops: g }); })()`);
const view3d = async (name) => {
  await clickEl('editorApply', 3000); await settle();
  await clickEl('viewMode_3d', 3500); await settle();
  const rect = await ev(`(() => { const c = window.__preview._renderer.domElement.getBoundingClientRect(); return { x: c.x, y: c.y, width: c.width, height: c.height }; })()`);
  // front and low: the reliefs against the wall and the joints
  await ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
    o._targetOrb.q.setFromEuler(new T.Euler(1.05, 0, 0, 'ZXY')); o._targetOrb.r = 9.5; o._targetOrb.target.set(0, 0.6, o._orb.target.z);
    o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
    const pos = new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q); p._camera.position.addVectors(o._orb.target, pos); p._camera.quaternion.copy(o._orb.q);
    o.updateFrustum(); p._needsRender = true; await new Promise((r)=>setTimeout(r,2500)); return 1; })()`);
  await shot(`${name}_low`, rect);
  // the top corner close (corner stones, the arch / band, the wall's raised bricks)
  await ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
    o._targetOrb.q.setFromEuler(new T.Euler(1.15, 0, -0.5, 'ZXY')); o._targetOrb.r = 4.2; o._targetOrb.target.set(1.9, 2.8, o._orb.target.z);
    o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
    const pos = new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q); p._camera.position.addVectors(o._orb.target, pos); p._camera.quaternion.copy(o._orb.q);
    o.updateFrustum(); p._needsRender = true; await new Promise((r)=>setTimeout(r,2500)); return 1; })()`);
  await shot(`${name}_corner`, rect);
};
if (MODE === '3d') {
  for (const [tag, preset] of [['A_banded_arch', 'arch_banded'], ['B_dogtooth', 'dogtooth_band']]) {
    await start(820, 1000, false);
    await buildBoard(preset);
    facts[tag] = JSON.parse(await tops());
    console.log(tag, JSON.stringify(facts[tag]));
    await view3d(`3d_${tag}`);
  }
} else {
  // ---- 390 px, phone: the Editor's panels, then the Main app's Bricks card (Easy)
  await start(390, 844, true);
  await buildBoard('dogtooth_band');
  const rowFacts = () => ev(`JSON.stringify({ liftRow: (() => { const e=document.getElementById('brickAccentLiftRow'); return e ? { shown: e.getClientRects().length > 0, value: document.getElementById('brickAccentLift')?.value,
      inGeneral: !!e.closest('#brickSharedLayout'), h: Math.round(document.getElementById('brickAccentLift').getBoundingClientRect().height) } : null; })(),
    gone: ['brickAccentLevelRow', 'brickFrameAccentLiftRow', 'brickAccentLevel_band0', 'brickAccentLevel_band1', 'brickAccentLevel_brush', 'brickAccentLevel'].filter((i) => document.getElementById(i)) })`);
  const scrollTo = (elId) => ev(`(async()=>{ document.getElementById(${JSON.stringify(elId)})?.scrollIntoView({ block: 'center' }); await new Promise((r)=>setTimeout(r,700)); return 1; })()`);
  await viewport(390, 1700, true); await sleep(1200); // (a tall phone page, the editor's bottom drawer raised: its panel rows show)
  await ev(`(async()=>{ const d=document.getElementById('editorMobileDrawer'); if (d) { d.style.height='1250px'; d.classList.remove('is-peek'); } await new Promise((r)=>setTimeout(r,800)); return !!d; })()`);
  await region(null); await scrollTo('brickAccentLiftRow');
  facts.editor_general = JSON.parse(await rowFacts()); console.log('editor_general', JSON.stringify(facts.editor_general));
  await shot('editor_390_general_accent_lift');
  await region('wall'); await scrollTo('brickWallAccentRow'); await shot('editor_390_wall_accent_no_level');
  await region('frame'); await scrollTo('brickFrameQuoinRow'); await shot('editor_390_frame_no_accent_lift');
  await region('strokes'); await scrollTo('brickBrushAccentRow'); await shot('editor_390_strokes_accent_no_level');
  await viewport(390, 844, true); await sleep(1200);
  await clickEl('editorApply', 3000); await settle();
  console.log('tier', await tier('easy'));
  const r = await ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('/b-spline-gen/html/main/layer-stack.js')).then(async (s) => {
    await s.selectSidebarRow('bricks'); await new Promise((r)=>setTimeout(r,1200));
    const e=document.getElementById('brickAccentLiftRow'); e?.scrollIntoView({ block:'center' }); await new Promise((r)=>setTimeout(r,700));
    return JSON.stringify({ inSidebar: !!e?.closest('.cad-sidebar'), shown: !!e && e.getClientRects().length > 0, value: document.getElementById('brickAccentLift')?.value,
      h: e ? Math.round(document.getElementById('brickAccentLift').getBoundingClientRect().height) : null }); })`);
  facts.card_easy = JSON.parse(r); console.log('card_easy', r);
  await shot('card_390_easy_general_accent_lift');
}
writeFileSync(`${OUT}/facts_${MODE}.json`, JSON.stringify({ served: SERVED, facts, errors }, null, 2));
ws.close();
process.exit(0);
