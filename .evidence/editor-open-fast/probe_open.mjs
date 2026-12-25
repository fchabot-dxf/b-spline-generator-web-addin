// 2D editor open timing on a phone (Fred 2026-12-25, "2d editor preview takes forever to load", board "claude 72").
// Headless Chrome over CDP on a served copy of the app (cloud off: loopback). Reads of the board answered from a local copy;
// every other cloud request is failed (never reaches the real worker). Phone 390x844 dpr 3, touch + coarse pointer,
// CPU throttle (Emulation.setCPUThrottlingRate) for the WHOLE run.
// node probe_2d_open.mjs <label> <servedRepoRoot> <outDir> <board: c72|new> <cpu> <method: pill|edit2d> [httpPort] [cdpPort] [capS]
// Times from the tap (page performance.now, a capture touchstart) to: modal shown, first frame painted after the modal,
// the backdrop <image> set, the sketch layer populated, the board visibly drawn on SCREEN (screenshot pixels), the loading
// overlay on/off (sampled per rAF), long tasks, and per-step durations (wrapped svgEditor methods + the CPU profile).
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [LABEL, ROOT_ARG, OUT_ARG, BOARD = 'c72', CPU_ARG = '4', METHOD = 'pill'] = process.argv.slice(2);
const ROOT = path.resolve(ROOT_ARG), OUT = path.resolve(OUT_ARG), CPU = Number(CPU_ARG);
const HP = Number(process.argv[8] || 8983), CDP = Number(process.argv[9] || 9683), CAP_S = Number(process.argv[10] || 150);
const BOARD_FILE = process.env.BOARD_FILE || path.join(HERE, '..', 'bd', 'c72.json');
const PROJECT = 'claude 72';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const port of [HP, CDP]) {
  const busy = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (busy) { console.log(`port ${port} busy`); process.exit(2); }
}
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(HERE, `chrome-profile-${CDP}`);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
writeFileSync(path.join(OUT, `${LABEL}.pids`), `server ${server.pid}\nchrome ${chrome.pid}\n`);
console.log(`${LABEL}: server pid ${server.pid}, chrome pid ${chrome.pid}`);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });
process.on('SIGINT', () => process.exit(130));

let wsUrl;
for (let i = 0; i < 120 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const casts = []; const pend = new Map(); const pageErrors = []; const cloud = [];
const boardJson = BOARD === 'c72' ? readFileSync(BOARD_FILE, 'utf8') : null;
const listJson = JSON.stringify({ names: [PROJECT], items: [{ name: PROJECT, savedAt: 1795424148941, size: boardJson ? boardJson.length : 0 }] });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const JSONH = [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Page.javascriptDialogOpening') { send('Page.handleJavaScriptDialog', { accept: m.params.type === 'beforeunload' }); return; }
  if (m.method === 'Page.screencastFrame') { casts.push({ ts: m.params.metadata.timestamp, data: m.params.data }); send('Page.screencastFrameAck', { sessionId: m.params.sessionId }); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
  if (m.method === 'Fetch.requestPaused') {
    const { requestId, request } = m.params; const u = request.url;
    const pth = decodeURIComponent(new URL(u).pathname.replace('/cloud-off', ''));
    cloud.push(`${request.method} ${u.slice(0, 80)}`);
    if (request.method === 'GET' && /cloud-off/.test(u) && pth === '/projects') { send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: JSONH, body: Buffer.from(listJson).toString('base64') }); return; }
    if (request.method === 'GET' && /cloud-off/.test(u) && pth === `/projects/${PROJECT}` && boardJson) { send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: JSONH, body: Buffer.from(boardJson).toString('base64') }); return; }
    if (request.method === 'GET' && /pages\.dev/.test(u)) { send('Fetch.continueRequest', { requestId }); return; } // static assets (emoji) only
    send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }); // every write and every real-worker call
  }
});
await send('Runtime.enable'); await send('Page.enable');
await send('Fetch.enable', { patterns: [{ urlPattern: '*cloud-off*' }, { urlPattern: '*workers.dev*' }, { urlPattern: '*pages.dev*' }] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  try { if (!location.hash.includes('keep')) { localStorage.clear(); sessionStorage.clear(); } ${process.env.LIST_STYLE ? `localStorage.setItem('bspline.layerListStyle', '${process.env.LIST_STYLE}');` : ''} ${process.env.DRAWER_PX ? `localStorage.setItem('bspline.editor.drawerHeightPx', '${process.env.DRAWER_PX}');` : ''} } catch (e) {}
  let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  window.__lt = []; window.__steps = []; window.__frames = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  // per-rAF sampler (armed by the probe at the tap): the loading overlay, the modal, the backdrop image, the sketch layer
  window.__armFrames = () => {
    window.__frames = []; let last = '';
    const tick = () => {
      const st = document.getElementById('loading-stage');
      const ov = st && !st.hidden ? (st.dataset.stage || '?') + '/' + (st.dataset.surface || '?') : '-';
      const modal = document.getElementById('svgEditorModal'); const mo = !!modal && modal.style.display !== 'none';
      const ed = window.svgEditor; const img = ed && ed._bgLayer && ed._bgLayer.node && ed._bgLayer.node.querySelector('image');
      const href = img ? (img.getAttribute('href') || img.getAttribute('xlink:href') || '').length : 0;
      const sk = ed && ed._sketchLayer && ed._sketchLayer.node ? ed._sketchLayer.node.childElementCount : -1;
      const key = ov + '|' + mo + '|' + (href > 1000) + '|' + sk;
      const now = performance.now();
      window.__frames.push(Math.round(now));
      if (key !== last) { (window.__changes = window.__changes || []).push([Math.round(now), ov, mo, href, sk]); last = key; }
      if (window.__frames.length < 20000) requestAnimationFrame(tick);
    };
    window.__changes = []; requestAnimationFrame(tick);
  };
  window.__wrapEditor = () => {
    const ed = window.svgEditor; if (!ed || ed.__wrapped) return !!ed; ed.__wrapped = true;
    for (const k of ['open', 'sync3DBackground', 'fitView', 'setMode', 'save', 'pushState', 'updateHistoryButtons', 'setActiveLayer', 'renderLayers', 'refreshLayers']) {
      const f = ed[k]; if (typeof f !== 'function') continue;
      ed[k] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { window.__steps.push(['editor.' + k, Math.round(t), Math.round(performance.now() - t)]); } };
    }
    return true;
  };
})();` });

const SZ = { w: 390, h: 844, dpr: 3 };
await send('Emulation.setDeviceMetricsOverride', { width: SZ.w, height: SZ.h, deviceScaleFactor: SZ.dpr, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }] });
await send('Emulation.setCPUThrottlingRate', { rate: CPU });

const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) return 'EVAL-EXC ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).split('\n').slice(0, 2).join(' | '); return r.result?.result?.value; };
const evj = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };

function decodePng(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; } else if (type === 'IDAT') idat.push(data); else if (type === 'IEND') break;
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : 3; const raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[row + x - bpp] : 0, b = y ? px[row - stride + x] : 0, c = x >= bpp && y ? px[row - stride + x - bpp] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[row + x] = v & 255;
    }
  }
  return { w, h, bpp, px };
}
function boardSpread(png, rect, scale) {
  const ls = [];
  for (let j = 1; j < 25; j++) for (let i = 1; i < 25; i++) {
    const x = Math.round((rect.l + (rect.r - rect.l) * i / 25) * scale), y = Math.round((rect.t + (rect.b - rect.t) * j / 25) * scale);
    if (x < 0 || y < 0 || x >= png.w || y >= png.h) continue;
    const o = (y * png.w + x) * png.bpp; ls.push(0.299 * png.px[o] + 0.587 * png.px[o + 1] + 0.114 * png.px[o + 2]);
  }
  if (!ls.length) return { n: 0, mean: 0, std: 0 };
  const mean = ls.reduce((a, b) => a + b, 0) / ls.length, std = Math.sqrt(ls.reduce((a, b) => a + (b - mean) ** 2, 0) / ls.length);
  return { n: ls.length, mean: +mean.toFixed(1), std: +std.toFixed(1) };
}
const BOARD_RECT = `(() => { const ed = window.svgEditor; const svg = ed && ed._draw && ed._draw.node; if (!svg || !svg.getClientRects().length) return null;
  const m = svg.getScreenCTM(); if (!m) return null; const P = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m); };
  const a = P(0, 0), z = P(ed._mW, ed._mH); const s = svg.getBoundingClientRect(); const dr = document.getElementById('editorMobileDrawer');
  const drT = dr && dr.getClientRects().length && getComputedStyle(dr).position === 'fixed' ? dr.getBoundingClientRect().top : innerHeight;
  return { l: Math.max(Math.min(a.x, z.x), s.left, 0), t: Math.max(Math.min(a.y, z.y), s.top, 0), r: Math.min(Math.max(a.x, z.x), s.right, innerWidth), b: Math.min(Math.max(a.y, z.y), s.bottom, drT, innerHeight) }; })()`;
async function shot(rel, scale = 1) {
  const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: SZ.w, height: SZ.h, scale } });
  const buf = r.result?.data ? Buffer.from(r.result.data, 'base64') : null;
  if (buf && rel) writeFileSync(path.join(OUT, rel), buf);
  return buf;
}
async function rectOf(js) {
  return evj(`JSON.stringify((() => { const e = (${js}); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); if (!r.width) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
}
async function tap(js, mark = false) {
  const at = await rectOf(js); if (!at) return null;
  if (mark) await ev(`(() => { window.__tap = 0; const f = () => { if (!window.__tap) window.__tap = performance.now(); }; addEventListener('touchstart', f, { capture: true, once: true }); return 1; })()`);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] }); await sleep(60);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return at;
}
const stageNow = () => ev(`(() => { const st = document.getElementById('loading-stage'); return st && !st.hidden ? (st.dataset.stage || '?') : '-'; })()`);
async function waitIdle(quietMs, capMs) { // no long task and no loading overlay for quietMs
  const t0 = Date.now();
  while (Date.now() - t0 < capMs) {
    const r = await evj(`JSON.stringify((() => { const lt = window.__lt; const last = lt.length ? lt[lt.length - 1][0] + lt[lt.length - 1][1] : 0; const st = document.getElementById('loading-stage'); return { since: performance.now() - last, ov: !!st && !st.hidden }; })())`);
    if (r && r.since > quietMs && !r.ov) return true;
    await sleep(500);
  }
  return false;
}

const out = { label: LABEL, root: ROOT, board: BOARD, cpu: CPU, method: METHOD, listStyle: process.env.LIST_STYLE || 'compact(default)', size: '390x844@3', capS: CAP_S };
const APP_URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
await send('Page.navigate', { url: APP_URL });
const tBoot = Date.now();
for (let i = 0; i < 1200; i++) { await sleep(250); if (await ev(`!!document.getElementById('viewMode_2d')?.getClientRects().length && !document.getElementById('app-splash-name')?.offsetParent`)) break; }
for (let i = 0; i < 600; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d === true) break; await sleep(500); }
await waitIdle(2500, 120000);
out.bootS = +((Date.now() - tBoot) / 1000).toFixed(1);
if (BOARD === 'c72') {
  const tLoad = Date.now();
  await ev(`document.getElementById('btnOpenProjectManager').click(); 1`); await sleep(2500);
  out.tile = await tap(`document.querySelector('[data-name="${PROJECT}"]')`); await sleep(800);
  let pillAt = null;
  if (METHOD.startsWith('mid')) { // everything the timed tap needs is set up BEFORE the Load (the page may be busy after it)
    pillAt = await evj(`JSON.stringify((() => { const r = document.getElementById('viewMode_2d').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
    await ev(`window.__wrapEditor(); window.__armFrames(); window.__steps.length = 0; window.__tap = 0; addEventListener('touchstart', (e) => { if (!window.__tap && e.target && e.target.id === 'viewMode_2d') window.__tap = performance.now(); }, { capture: true }); 1`);
  }
  out.loadBtn = await tap(`[...document.querySelectorAll('button')].find((b) => b.offsetParent && b.textContent.trim() === 'Load')`);
  if (METHOD.startsWith('mid')) { // the 2D tap lands DURING the load: a fixed delay after the Load tap, wherever the load is
    out.midDelayMs = Number(METHOD.slice(3)); await sleep(out.midDelayMs);
    await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 }); await send('Profiler.start');
    out.midDispatchWall = Date.now();
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pillAt] }); await sleep(60);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
  // the board is in: P carries its Mesh layer (the load applied it). 'early': the 2D tap comes right then (the load's
  // carve + build still to run); otherwise wait for the load's work to settle first.
  for (let i = 0; i < 2400; i++) { const n = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.P.stlLayers || []).length)`); if (n > 0) break; await sleep(100); }
  out.boardInS = +((Date.now() - tLoad) / 1000).toFixed(1);
  if (METHOD !== 'early') { await sleep(1500); out.loadIdle = await waitIdle(3000, 240000); }
  out.loadS = +((Date.now() - tLoad) / 1000).toFixed(1);
  }
  if (!METHOD.startsWith('mid')) out.layersAfterLoad = await evj(`import('/b-spline-gen/html/core/state.js').then((m) => JSON.stringify({ stl: (m.P.stlLayers || []).length, height: (m.P.heightLayers || []).length, svgLen: (m.P.editorSvg || '').length, W: m.P.widthIn, H: m.P.heightIn }))`);
}
if (METHOD.startsWith('returning')) { // a returning user: the same page reloaded with its stored session (the boot restores it)
  out.storedSession = await ev(`(localStorage.getItem('splineGenLastSession') || '').length`);
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Page.navigate', { url: APP_URL + '#keep' });
  const tRe = Date.now();
  for (let i = 0; i < 2400; i++) { await sleep(100); if (await ev(`!!document.getElementById('viewMode_2d')?.getClientRects().length && !document.getElementById('app-splash-name')?.offsetParent`)) break; }
  out.reloadTappableS = +((Date.now() - tRe) / 1000).toFixed(1);
  out.restoreCompleteAtTap = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? !!m.bootRestore.complete : 'n/a'))`);
  if (METHOD === 'returning-late') { for (let i = 0; i < 600; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d === true) break; await sleep(500); } await waitIdle(3000, 240000); out.reloadIdleS = +((Date.now() - tRe) / 1000).toFixed(1); }
  out.layersAfterReload = await evj(`import('/b-spline-gen/html/core/state.js').then((m) => JSON.stringify({ stl: (m.P.stlLayers || []).length, height: (m.P.heightLayers || []).length, svgLen: (m.P.editorSvg || '').length }))`);
}
if (METHOD !== 'early' && METHOD !== 'returning' && !METHOD.startsWith('mid')) await shot(`${LABEL}-before.png`, 1);
if (!METHOD.startsWith('mid')) out.editorTabBefore = await ev(`import('/b-spline-gen/html/main/frame-panel.js').then((m) => m.getEditorTab ? m.getEditorTab() : '?')`);
if (!METHOD.startsWith('mid')) await ev(`window.__wrapEditor()`);
if (METHOD === 'throwbg') { // SIMULATION: the open aborted by one exception in its first backdrop sync (what the screen then shows)
  out.simulated = await ev(`(() => { const ed = window.svgEditor; const f = ed.sync3DBackground; let n = 0; ed.sync3DBackground = function (...a) { if (n++ === 0) throw new Error('probe: simulated backdrop failure'); return f.apply(this, a); }; return 'armed'; })()`);
}
if (METHOD === 'edit2d' || METHOD === 'brickpill') { // the sidebar's Bricks card, then its "Edit in 2D"
  out.cardTap = await tap(`[...document.querySelectorAll('.layer-card *')].find((e) => e.children.length === 0 && e.textContent.trim() === 'Bricks' && e.offsetParent)`);
  await sleep(2000); await waitIdle(1500, 30000);
  if (METHOD === 'brickpill') {
    await tap(`[...document.querySelectorAll('button,a')].filter((e) => e.offsetParent && e.textContent.trim() === 'Edit in 2D').pop()`);
    await sleep(3000); await waitIdle(2000, 60000);
    await tap(`document.getElementById('viewMode_3d_editor')`);
    await sleep(3000); await waitIdle(2000, 120000);
    out.closedAfterBrick = await ev(`document.getElementById('svgEditorModal').style.display`);
    out.editorTabBefore = await ev(`import('/b-spline-gen/html/main/frame-panel.js').then((m) => m.getEditorTab ? m.getEditorTab() : '?')`);
  }
}
let at, tNode0;
if (METHOD.startsWith('mid')) { at = { mid: true }; tNode0 = out.midDispatchWall; } else {
await ev(`window.__armFrames(); window.__steps.length = 0; 1`);
await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 }); await send('Profiler.start');
const target = METHOD === 'edit2d'
  ? `[...document.querySelectorAll('button,a')].filter((e) => e.offsetParent && e.textContent.trim() === 'Edit in 2D').pop()`
  : `document.getElementById('viewMode_2d')`;
if (process.env.SCREENCAST) await send('Page.startScreencast', { format: 'png', maxWidth: 1170, maxHeight: 2532, everyNthFrame: 1 });
at = await tap(target, true);
tNode0 = Date.now();
// editor-open-fast: the screen at the moment the modal (with the drawing) first shows -- polled fast, one capture
if (process.env.DRAW_SHOT) {
  for (let i = 0; i < 400; i++) {
    const shown = await ev(`(() => { const m = document.getElementById('svgEditorModal'); return !!m && m.style.display !== 'none'; })()`);
    if (shown) {
      await shot(`${LABEL}-firstdraw.png`, 1);
      out.firstDrawShot = await evj(`JSON.stringify((() => { const ed = window.svgEditor; const img = ed._bgLayer.node.querySelector('image'); const st = document.getElementById('loading-stage');
        return { t: Math.round(performance.now() - window.__tap), terrainHref: img ? (img.getAttribute('href') || img.getAttribute('xlink:href') || '').length : 0, sketchKids: ed._sketchLayer.node.childElementCount, stage: st && !st.hidden ? st.dataset.stage : '-' }; })())`);
      break;
    }
    await sleep(15);
  }
}
}
if (!at) { out.error = 'no target for ' + METHOD; }
const first = {}; const polls = []; const SHOT_AT = [0.5, 1, 2, 4, 8, 16, 32, 64]; const shots = {};
let doneAt = 0;
while (at && (Date.now() - tNode0) / 1000 < CAP_S) {
  const st = await evj(`JSON.stringify({ now: performance.now(), tap: window.__tap || 0, rect: ${BOARD_RECT} })`);
  const wallS = +((Date.now() - tNode0) / 1000).toFixed(2);
  const tS = st && st.tap ? +((st.now - st.tap) / 1000).toFixed(2) : wallS;
  let spread = null;
  if (st && st.rect && st.rect.r > st.rect.l + 10 && st.rect.b > st.rect.t + 10) { const png = await shot(null, 1 / SZ.dpr); if (png) { const d = decodePng(png); spread = boardSpread(d, st.rect, d.w / SZ.w); } }
  polls.push({ tS, wallS, spread });
  if (spread && spread.std > 25 && spread.mean < 200 && first.screen == null) { first.screen = tS; first.screenWallS = wallS; doneAt = Date.now(); }
  while (SHOT_AT.length && wallS >= SHOT_AT[0]) { const k = SHOT_AT.shift(); await shot(`${LABEL}-${k}s.png`, 1); shots[k] = `${LABEL}-${k}s.png`; }
  if (doneAt && Date.now() - doneAt > 5000) break;
  await sleep(300);
}
const prof = await send('Profiler.stop');
writeFileSync(path.join(OUT, `${LABEL}.cpuprofile`), JSON.stringify(prof.result.profile));
await waitIdle(1500, 20000);
await shot(`${LABEL}-final.png`, 1);
const tapT = await ev('window.__tap || 0');
const rel = (t) => Math.round(t - tapT);
const changes = (await evj('JSON.stringify(window.__changes || [])')).map(([t, ov, mo, href, sk]) => ({ t: rel(t), overlay: ov, modal: mo, hrefLen: href, sketchKids: sk }));
const frames = (await evj('JSON.stringify(window.__frames || [])')).map(rel);
const gaps = []; for (let i = 1; i < frames.length; i++) if (frames[i] - frames[i - 1] > 100) gaps.push([frames[i - 1], frames[i] - frames[i - 1]]);
out.first = first;
if (process.env.SCREENCAST) { // the screen as painted, frame by frame: the first frame with the drawing, before the terrain lands
  await send('Page.stopScreencast');
  const tapEpochMs = await ev('performance.timeOrigin + (window.__tap || 0)');
  const drawAt0 = changes.find((c) => c.t >= 0 && c.modal)?.t ?? 0;
  const rels = casts.map((c) => ({ rel: Math.round(c.ts * 1000 - tapEpochMs), data: c.data }));
  out.castFrames = rels.map((c) => c.rel);
  const fdir = path.join(OUT, `frames-${LABEL}`); mkdirSync(fdir, { recursive: true });
  for (const c of rels) if (c.rel >= drawAt0 - 200 && c.rel <= drawAt0 + 1500) writeFileSync(path.join(fdir, `${String(c.rel).padStart(5, '0')}.png`), Buffer.from(c.data, 'base64'));
  // the editor is on screen: its Apply button (top right, blue) is painted
  const editorShown = (c) => { try { const d = decodePng(Buffer.from(c.data, 'base64')); const sx = d.w / SZ.w; const o = (Math.round(16 * sx) * d.w + Math.round(343 * sx)) * d.bpp; return d.px[o + 2] > 200 && d.px[o] < 80; } catch { return false; } };
  const pick = rels.find((c) => c.rel >= drawAt0 - 50 && editorShown(c));
  if (pick) { writeFileSync(path.join(OUT, `${LABEL}-firstdraw.png`), Buffer.from(pick.data, 'base64')); out.firstDrawFrameAt = pick.rel; }
  const later = rels.filter((c) => c.rel >= (out.firstDrawFrameAt || drawAt0) + 1500)[0] || rels[rels.length - 1];
  if (later) { writeFileSync(path.join(OUT, `${LABEL}-after1500ms.png`), Buffer.from(later.data, 'base64')); out.laterFrameAt = later.rel; }
}
out.drawAt = changes.find((c) => c.t >= 0 && c.modal)?.t ?? null; // the first frame painted with the modal (and its drawing)
out.backdropAt = changes.find((c) => c.t >= 0 && c.modal && c.hrefLen > 1000)?.t ?? null; // ... with the terrain image in
out.firstModal = changes.find((c) => c.modal)?.t ?? null;
out.firstFrameAfterModal = (() => { const m = changes.find((c) => c.modal); return m ? m.t : null; })();
out.firstImage = changes.find((c) => c.hrefLen > 1000)?.t ?? null;
out.overlaySpans = (() => { const s = []; let cur = null; for (const c of changes) { if (c.overlay !== '-' && (!cur || cur.stage !== c.overlay)) { if (cur) { cur.end = c.t; s.push(cur); } cur = { stage: c.overlay, start: c.t }; } else if (c.overlay === '-' && cur) { cur.end = c.t; s.push(cur); cur = null; } } if (cur) s.push(cur); return s; })();
out.changes = changes;
out.frameGapsOver100ms = gaps;
out.longTasks = (await evj('JSON.stringify(window.__lt || [])')).filter((x) => x[0] >= tapT - 50).map(([s, d]) => [rel(s), d]);
out.steps = (await evj('JSON.stringify(window.__steps || [])')).map(([k, t, d]) => [k, rel(t), d]);
out.polls = polls; out.shots = shots;
// the profile: self + total time per function (url:line), top 40
{
  const p = prof.result.profile; const byId = new Map(p.nodes.map((n) => [n.id, n])); const dt = new Map();
  for (let i = 0; i < p.samples.length; i++) dt.set(p.samples[i], (dt.get(p.samples[i]) || 0) + (p.timeDeltas[i + 1] || 0));
  const parent = new Map(); for (const n of p.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const self = new Map(), total = new Map();
  const keyOf = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.replace(/^.*\/html\//, '')}:${n.callFrame.lineNumber + 1}`;
  for (const [nid, us] of dt) {
    const n = byId.get(nid); const k = keyOf(n); self.set(k, (self.get(k) || 0) + us);
    const seen = new Set(); for (let x = nid; x != null; x = parent.get(x)) { const kk = keyOf(byId.get(x)); if (seen.has(kk)) continue; seen.add(kk); total.set(kk, (total.get(kk) || 0) + us); }
  }
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).filter(([k]) => !/^\((idle|program|root)\)/.test(k)).slice(0, 45).map(([k, us]) => [k, Math.round(us / 1000)]);
  out.profileSelf = top(self); out.profileTotal = top(total);
}
out.viewAfter = await evj(`JSON.stringify((() => { const ed = window.svgEditor; const b = ed._draw.node.getBoundingClientRect(); const d = document.getElementById('editorMobileDrawer').getBoundingClientRect(); return { view: ed._view, fit: ed._fitSnapshot, svgBox: [Math.round(b.top), Math.round(b.height)], drawerTop: Math.round(d.top), drawerH: Math.round(d.height), stored: localStorage.getItem('bspline.editor.drawerHeightPx') }; })())`);
out.drawerPx = process.env.DRAWER_PX || null;
out.pageErrors = pageErrors.slice(0, 20); out.cloud = cloud;
writeFileSync(path.join(OUT, `${LABEL}.json`), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ label: LABEL, drawAt: out.drawAt, backdropAt: out.backdropAt, firstDrawFrameAt: out.firstDrawFrameAt, castFrames: (out.castFrames || []).slice(0, 40), bootS: out.bootS, loadS: out.loadS, layers: out.layersAfterLoad, tabBefore: out.editorTabBefore, firstModal: out.firstModal, firstImage: out.firstImage, screen: first.screen, overlay: out.overlaySpans, longTasks: out.longTasks.slice(0, 15), steps: out.steps.slice(0, 20), errors: pageErrors.length }, null, 0));
process.exit(0);
