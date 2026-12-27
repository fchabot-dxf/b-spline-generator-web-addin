// TEXTURE "Over features below" (Fred 2026-12-27, core/noise/texture-over.js): headless Chrome (hidden) at 820 x 1180, a fresh
// board (hills, seeded Math.random) with one raised V-bit stroke (a Vector band, 90-degree V-bit, 0.25 in), then Anatomy (Gaunt),
// then Plant (Maple), each shot in a 3D close-up on Cover, then on Intersect, through the panel's own buttons. Prints the heights
// on the stroke's flat top, on its slope and off it, with the clean and textured surfaces there, for each.
//   node tools/repro/texture_cover_choice_shots.mjs <outDir> [httpPort=9793] [cdpPort=9794]
// Starts its own tools/brick-matrix/serve.py and Chrome; stops only those two PIDs. workers.dev is blocked.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../bspline-frame-builder');
const OUT = path.resolve(process.argv[2] || 'texture-cover-shots'), HTTP = Number(process.argv[3] || 9793), CDP = Number(process.argv[4] || 9794);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(os.tmpdir(), `texture-cover-shots-${CDP}.log`), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'texture-cover-shots-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--window-size=820,1180', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = JSON.stringify(r.result.exceptionDetails).slice(0, 400); console.log('EVAL', d); return `EVAL ERROR ${d}`; } return r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); console.log('shot', path.join(OUT, name)); };
for (let k = 0; k < 60 && !ws; k++) { try { const p = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); } } catch (_) { /* booting */ } await sleep(500); }
ws.addEventListener('message', (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description || '').split('\n')[0]); else if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); });
try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' });
  await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 1, mobile: false });
  const APP = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HTTP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: APP });
  for (let k = 0; k < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); k++) await sleep(500);
  const settled = () => ev(`(async()=>{ const m=await import('./core/state.js'); let last='', same=0; for (let i=0;i<120;i++){ await new Promise(r=>setTimeout(r,500));
    const h=m.lastResult?.heights; const k=h ? m.lastResultGeneration + ':' + h[Math.floor(h.length/2)] + ':' + h[Math.floor(h.length/3)] : 'none'; if (k===last){ if(++same>=4) return k; } else { same=0; last=k; } } return last; })()`);
  await settled();
  console.log('tier', await ev(`(async()=>{ document.getElementById('uiTierFull')?.click(); await new Promise(r=>setTimeout(r,500)); const { P } = await import('./core/state.js'); return JSON.stringify({ W: P.widthIn, H: P.heightIn, fit: P.terrainFit, carveZ: P.carveZ }); })()`));
  await settled();
  const EDITOR = `const st = await import('./core/state.js'); const L = await import('./editor/layers.js'); const C = await import('./editor/editor-commit.js');
    const W = (ms) => new Promise((r) => setTimeout(r, ms)); const tabs = await import('./main/editor-tabs.js');
    const shown = () => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; };
    if (!shown()) document.getElementById('viewMode_2d')?.click(); for (let i=0;i<80 && !(shown() && window.svgEditor?._sketchLayer);i++) await W(250); await W(1200);
    tabs.setEditorTab('artwork'); const ed = window.svgEditor; const BW = ed._mW || st.P.widthIn, BH = ed._mH || st.P.heightIn;`;
  const APPLY = `document.getElementById('editorApply')?.click(); for (let i=0;i<80 && shown();i++) await W(250); await W(1500);`;
  // the stroke: a raised V-bit band (90 degrees, 0.25 in) across the board's middle, turned 30 degrees
  console.log('stroke', await ev(`(async()=>{ ${EDITOR}
    const v = L.addLayer(ed, { skipUndo: true, name: 'Stroke' }); Object.assign(v, { depth: 0.25, profile: 'vbit', angle: 90, suppression: 0, edgeFilletRadius: 0, layerName: 'Stroke' });
    ed._sketchLayer.ellipse(BW * 0.62, BW * 0.16).center(BW / 2, BH / 2).rotate(-30).attr({ 'data-layer': v.id, fill: '#b5651d', stroke: '#b5651d', 'stroke-width': 0.02 });
    L.setActiveLayer(ed, v.id); C.commitEdit(ed); ${APPLY}
    return JSON.stringify({ stroke: v.id, cover: v.cover, profile: v.profile, BW, BH }); })()`));
  await settled();
  // where the stroke is (from the build's own pass): a point on its flat top, one on its slope, one well off it
  const PTS = await ev(`(async()=>{ const { P, lastResult: r } = await import('./core/state.js'); const R = await import('./core/engine/rebuild.js');
    const passes = R._collectStampPasses(r.nx, r.nz); const xy = (k) => [ -P.widthIn / 2 + (k % r.nx) * P.widthIn / (r.nx - 1), -P.heightIn / 2 + Math.floor(k / r.nx) * P.heightIn / (r.nz - 1) ];
    const art = passes.find((p) => p.kind === 'art'); const body = art.mask.body || art.mask;
    const pick = (f) => { const ks = []; for (let k = 0; k < body.length; k++) if (f(body[k], k)) ks.push(k); return ks.length ? xy(ks[Math.floor(ks.length / 2)]) : null; };
    const on = []; for (let k = 0; k < body.length; k++) if (body[k] > 1e-6) on.push(xy(k));
    const far = (k) => { const [x, y] = xy(k); return Math.abs(x) < P.widthIn * 0.3 && Math.abs(y) < P.heightIn * 0.3 && on.every(([a, b]) => Math.hypot(a - x, b - y) > 0.8); };
    return JSON.stringify({ top: pick((v) => v > 0.999), slope: pick((v) => v > 0.25 && v < 0.6), off: pick((v, k) => !(v > 0) && far(k)), kinds: passes.map((p) => p.kind) }); })()`);
  console.log('points', PTS);
  const pts = JSON.parse(PTS);
  // the heights there, with the textured surface (T = the terrain the build used, its cleanHeights) and the stroke's relief
  const probe = (tag) => ev(`(async()=>{ const { P, lastResult: r } = await import('./core/state.js'); if (!r || !r.heights) return 'no build';
    const idx = (p) => { const [x, y] = p; const i = Math.round((x + P.widthIn / 2) / P.widthIn * (r.nx - 1)), j = Math.round((y + P.heightIn / 2) / P.heightIn * (r.nz - 1)); return j * r.nx + i; };
    const p = ${JSON.stringify(pts)}; const o = { anatomyOver: P.anatomyOver, plantOver: P.plantOver };
    for (const n of ['top', 'slope', 'off']) if (p[n]) { const k = idx(p[n]); o[n] = { h: +r.heights[k].toFixed(4), textured: r.cleanHeights ? +r.cleanHeights[k].toFixed(4) : null }; }
    return JSON.stringify(o); })()`).then((v) => console.log(tag, 'heights', v));
  // the Texture tab, its panel open, then the style picked through its own select
  const pick = (sel, value) => ev(`(async()=>{ const W = (ms) => new Promise((r) => setTimeout(r, ms)); const s = document.getElementById('${sel}'); s.value = '${value}'; s.dispatchEvent(new Event('change', { bubbles: true })); s.dispatchEvent(new Event('input', { bubbles: true })); await W(800); return s.value; })()`);
  const openPanel = (cls, key) => ev(`(async()=>{ const W = (ms) => new Promise((r) => setTimeout(r, ms));
    (await import('./main/sidebar-tabs.js')).revealSidebarSection('${key}'); await W(500);
    const h = document.querySelector('.cad-sidebar .panel.${cls} > .panel-header'); if (h && h.classList.contains('collapsed')) h.click(); await W(400);
    const row = document.querySelector('.cad-sidebar .panel.${cls} [data-param$="Over"]'); row?.scrollIntoView({ block: 'center' }); await W(300);
    return row ? JSON.stringify({ shown: row.offsetParent !== null, h: row.getBoundingClientRect().height, btn: row.querySelector('button').getBoundingClientRect().height }) : 'no row'; })()`);
  const choose = (key, v) => ev(`(async()=>{ const b = document.querySelector('[data-param="${key}"] button[data-value="${v}"]'); if (!b) return 'no button'; b.click(); await new Promise((r) => setTimeout(r, 800)); const { P } = await import('./core/state.js'); return P['${key}']; })()`);
  // the camera: a close oblique on the stroke (the board's middle)
  const frame = () => ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
    o._targetOrb.q.setFromEuler(new T.Euler(1.05, 0, 0.35, 'ZXY')); o._targetOrb.r = 3.0; o._targetOrb.target.set(0, 0, 0.5);
    o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
    p._camera.position.addVectors(o._orb.target, new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q)); p._camera.quaternion.copy(o._orb.q);
    if (typeof p.updateFrustum === 'function') p.updateFrustum(); else if (typeof o.updateFrustum === 'function') o.updateFrustum();
    p._needsRender = true; await new Promise((r) => setTimeout(r, 500)); return 'framed'; })()`);
  for (const T of [{ tag: 'anatomy', sel: 'anatomy', value: 'gaunt', panel: 'panel-anatomy', key: 'anatomyOver' }, { tag: 'plant', sel: 'plant', value: 'leaf-maple', panel: 'panel-plant', key: 'plantOver' }]) {
    console.log(T.tag, 'pick', await pick(T.sel, T.value)); await settled();
    console.log(T.tag, 'panel', await openPanel(T.panel, T.panel));
    for (const v of ['cover', 'intersect']) { console.log(T.tag, v, await choose(T.key, v)); await settled(); await probe(`${T.tag}-${v}`); await frame(); await shot(`${T.tag}-${v}-3d.png`); }
    // the panel's row itself (the sidebar scrolled to it)
    const rect = JSON.parse(await ev(`JSON.stringify(document.querySelector('.cad-sidebar .panel.${T.panel}').getBoundingClientRect())`));
    const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: Math.max(0, rect.y), width: 820, height: Math.min(560, 1180 - Math.max(0, rect.y)), scale: 1 } });
    writeFileSync(path.join(OUT, `${T.tag}-panel.png`), Buffer.from(r.result.data, 'base64')); console.log('shot', path.join(OUT, `${T.tag}-panel.png`));
    console.log(T.tag, 'back to cover', await choose(T.key, 'cover')); console.log(T.tag, 'off', await pick(T.sel, 'none')); await settled();
  }
  await probe('no-texture');
  console.log('exceptions', JSON.stringify(errors));
} finally { stop(); }
setTimeout(() => process.exit(0), 500);
