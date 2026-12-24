// The 2D editor's terrain backdrop on a phone (owner 2026-12-24, phone: "When I open 2D the canvas preview isn't showing ...
// it takes like 2 min"). Headless Chrome over CDP on a served copy of the app; a fresh seeded board (the same board every load).
// Per config it boots the app, taps the viewport's [2D] pill (a real touch tap on a phone), and times, from that tap:
//   modal      the editor modal is showing
//   bgImage    the editor's background layer holds the top-view <image> (its href a PNG data URL)
//   topView    the hidden top-view canvas (#svgEditorTopView) holds a painted terrain (centre pixel opaque)
//   screen     the SCREEN shows it: a screenshot's board area (the board's rect through the svg's CTM) has the terrain's
//              shading spread (luminance stddev over a grid of samples > SCREEN_STD_MIN), read from the PNG's own pixels
// plus the page's long tasks after the tap and full screenshots at fixed times after the tap.
// Configs: phone 390x844 dpr 3 touch + coarse pointer at CPU x4 and x6 (Emulation.setCPUThrottlingRate), desktop 1280x800 x1.
// node tools/repro/phone_2d_preview_probe.mjs <label> <servedRepoRoot> <outDir> [httpPort] [cdpPort] [configs] [capSec] [scenario]
//   configs: comma list of phone4,phone6,desktop (default all); capSec: give up waiting after this many s (default 180)
// Serves <servedRepoRoot>/bspline-frame-builder with tools/brick-matrix/serve.py; Chrome headless + hidden; the network to
// workers.dev / pages.dev blocked. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const [LABEL, ROOT_ARG, OUT_ARG] = process.argv.slice(2);
const ROOT = path.resolve(ROOT_ARG || REPO);
const OUT = path.resolve(OUT_ARG || path.join(REPO, '.evidence/phone-2d-preview'));
const HP = Number(process.argv[5] || 8976), CDP = Number(process.argv[6] || 9576);
const CONFIGS = (process.argv[7] || 'phone4,phone6,desktop').split(',');
const CAP_S = Number(process.argv[8] || 180);
// scenario: fresh -- boot, settle, tap [2D]; early -- tap [2D] the moment it is tappable (the boot's restore may still run);
// param -- boot, change a terrain input in the sidebar (seedOffsetX), tap [2D] 300 ms later; returning -- a first load stores a
// changed board (seedOffsetX), the reload keeps the storage (a returning user) and taps [2D] early; roundtrip -- open 2D, the
// header's [3D] (Apply's way), then the viewport's [2D] again 1 s later (timed from that second tap)
const SCENARIO = process.argv[9] || 'fresh';
const NOISE = process.env.PROBE_NOISE || ''; // a Noise Type id to pick before the tap (e.g. chest, anat-gaunt)
const SCREEN_STD_MIN = 25, SCREEN_MEAN_MAX = 200; // the board's samples: the terrain reads mean ~110-130 / std ~50; a blank board (white + grid lines) mean ~240
const SHOT_AT_S = [1, 3, 6, 12, 30, 60, 120];
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const port of [HP, CDP]) {
  const busy = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (busy) { console.log(`port ${port} is already in use -- pass free ports`); process.exit(2); }
}
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `phone-2d-preview-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log(`${LABEL}: serving ${ROOT} on ${HP}; server pid ${server.pid}, chrome pid ${chrome.pid}`);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });

let wsUrl;
for (let i = 0; i < 120 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = []; const consoleLines = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); return; }
  if (m.method === 'Fetch.requestPaused') { onPaused(m.params); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && /error|warn/.test(m.params.type)) consoleLines.push(`${m.params.type}: ${(m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200)}`);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
const evj = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*', '*pages.dev*'] });
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  try { if (!location.hash.includes('keep')) { localStorage.clear(); sessionStorage.clear(); } } catch (e) {}
  let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  window.__lt = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
})();` });

const SIZES = { phone4: { w: 390, h: 844, dpr: 3, touch: true, cpu: 4 }, phone6: { w: 390, h: 844, dpr: 3, touch: true, cpu: 6 },
  desktop: { w: 1280, h: 800, dpr: 1, touch: false, cpu: 1 },
  // Chrome Android with its URL bar SHOWN (tools/repro/editor_fit_drawer_probe.mjs): the visible viewport 390x788, CSS 100vh the
  // large one (844) -- every served .css / .html has 100vh rewritten to 844px; 100dvh stays the visible 788
  phone4urlbar: { w: 390, h: 788, dpr: 3, touch: true, cpu: 4, lvh: 844 } };
let LVH_PX = 0;
async function onPaused(p) {
  const r = await send('Fetch.getResponseBody', { requestId: p.requestId });
  let body = r.result?.base64Encoded ? Buffer.from(r.result.body, 'base64').toString('utf8') : (r.result?.body ?? '');
  if (LVH_PX > 0) body = body.replace(/100vh/g, `${LVH_PX}px`);
  await send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: p.responseStatusCode || 200,
    responseHeaders: (p.responseHeaders || []).filter((h) => !/^content-length$/i.test(h.name)), body: Buffer.from(body, 'utf8').toString('base64') });
}
let SZ = SIZES.desktop;
async function viewport(S) {
  SZ = S;
  await send('Emulation.setDeviceMetricsOverride', { width: S.w, height: S.h, deviceScaleFactor: S.dpr, mobile: !!S.touch });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!S.touch, maxTouchPoints: S.touch ? 5 : 1 });
  await send('Emulation.setEmulatedMedia', { features: S.touch
    ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }]
    : [{ name: 'pointer', value: 'fine' }, { name: 'any-pointer', value: 'fine' }, { name: 'hover', value: 'hover' }, { name: 'any-hover', value: 'hover' }] });
  await send('Emulation.setCPUThrottlingRate', { rate: S.cpu });
  LVH_PX = S.lvh || 0;
  if (LVH_PX) await send('Fetch.enable', { patterns: [{ urlPattern: '*.css', requestStage: 'Response' }, { urlPattern: '*.html', requestStage: 'Response' }] });
  else await send('Fetch.disable');
}
async function waitApp(early = false) {
  for (let i = 0; i < 1200; i++) { await sleep(250); if (await ev(`!!document.getElementById('viewMode_2d')?.getClientRects().length && !document.getElementById('app-splash-name')?.offsetParent`)) break; }
  if (early) return;
  for (let i = 0; i < 600; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
}

/** Minimal PNG decoder (8-bit RGB / RGBA, non-interlaced: what Page.captureScreenshot writes). */
function decodePng(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8 || data[12] !== 0) throw new Error('png: unsupported'); }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0; if (!bpp) throw new Error('png: colour type ' + ct);
  const raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride);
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
/** Luminance spread of a 24x24 grid of samples inside `rect` (CSS px) of a screenshot taken at `scale`. */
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

// the in-page state, read on every poll (cheap)
const STATE = `JSON.stringify((() => {
  const modal = document.getElementById('svgEditorModal'); const ed = window.svgEditor;
  const img = ed && ed._bgLayer && ed._bgLayer.node && ed._bgLayer.node.querySelector('image');
  const href = img ? (img.getAttribute('href') || img.getAttribute('xlink:href') || '') : '';
  const tv = document.getElementById('svgEditorTopView'); let tvA = -1;
  try { if (tv && tv.width > 0) tvA = tv.getContext('2d').getImageData(tv.width >> 1, tv.height >> 1, 1, 1).data[3]; } catch (e) { tvA = -2; }
  let board = null; const svg = ed && ed._draw && ed._draw.node;
  if (svg && svg.getClientRects().length) { const m = svg.getScreenCTM(); const P = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m); };
    const a = P(0, 0), z = P(ed._mW, ed._mH); const s = svg.getBoundingClientRect(); const dr = document.getElementById('editorMobileDrawer');
    const drT = dr && dr.getClientRects().length && getComputedStyle(dr).position === 'fixed' ? dr.getBoundingClientRect().top : innerHeight;
    board = { l: Math.max(Math.min(a.x, z.x), s.left, 0), t: Math.max(Math.min(a.y, z.y), s.top, 0), r: Math.min(Math.max(a.x, z.x), s.right, innerWidth), b: Math.min(Math.max(a.y, z.y), s.bottom, drT, innerHeight) }; }
  const card = [...document.querySelectorAll('[id*=loading i], .loading-card, #loadingOverlay')].some((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0);
  const pc = document.getElementById('previewCanvas'); let view3d = null;
  if (pc && pc.getClientRects().length && (!modal || modal.style.display === 'none')) { const r = pc.getBoundingClientRect(); view3d = { l: Math.max(r.left, 0), t: Math.max(r.top, 0), r: Math.min(r.right, innerWidth), b: Math.min(r.bottom, innerHeight), bw: pc.width, bh: pc.height, cw: pc.clientWidth, ch: pc.clientHeight }; }
  return { now: performance.now(), modal: !!modal && modal.style.display !== 'none', hrefLen: href.length, tv: tv ? [tv.width, tv.height] : null, tvA, board, view3d, card };
})())`;

async function smallShot(scale) {
  const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: SZ.w, height: SZ.h, scale } });
  return r.result?.data ? Buffer.from(r.result.data, 'base64') : null;
}
async function fullShot(rel) {
  const file = path.join(OUT, rel); mkdirSync(path.dirname(file), { recursive: true });
  const r = await send('Page.captureScreenshot', { format: 'png' });
  if (r.result?.data) writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  return path.relative(REPO, file).replace(/\\/g, '/');
}
async function tapAt(sel) {
  const at = await evj(`JSON.stringify((() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
  if (!at) return null;
  // the tap's page time: the first touchstart / mousedown it fires (capture, before any app listener)
  await ev(`(() => { window.__tap = 0; const f = () => { if (!window.__tap) window.__tap = performance.now(); }; addEventListener('touchstart', f, { capture: true, once: true }); addEventListener('mousedown', f, { capture: true, once: true }); return 1; })()`);
  if (SZ.touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] }); await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
  }
  return at;
}
const sysLoad = () => { const c = os.cpus(); return { cpus: c.length, freeGB: +(os.freemem() / 2 ** 30).toFixed(1) }; };

const out = { label: LABEL, root: ROOT, scenario: SCENARIO, noise: NOISE || null, capS: CAP_S, screenStdMin: SCREEN_STD_MIN, screenMeanMax: SCREEN_MEAN_MAX, configs: {} };
for (const name of CONFIGS) {
  const S = SIZES[name]; if (!S) { console.log('unknown config', name); continue; }
  await viewport(S);
  const row = { cpu: S.cpu, size: `${S.w}x${S.h}`, scenario: SCENARIO, polls: [], shots: {} };
  const setSeedX = (v) => ev(`(() => { const i = document.getElementById('seedOffsetX'); i.value = '${v}'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
  if (SCENARIO === 'returning') {
    await send('Page.navigate', { url: URL });
    await waitApp(); await sleep(2000);
    await setSeedX('0.35'); await sleep(8000);
    row.storedBeforeReload = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => { m.saveLastSession(); return (localStorage.getItem('splineGenLastSession') || '').length; })`);
    await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  }
  await send('Page.navigate', { url: SCENARIO === 'returning' ? URL + '#keep' : URL });
  const tBoot = Date.now();
  const early = SCENARIO === 'early' || SCENARIO === 'returning';
  await waitApp(early);
  if (!early) await sleep(3000); // the boot's tail (idle work) settles
  row.bootS = +((Date.now() - tBoot) / 1000).toFixed(1);
  row.bootRestoreCompleteAtTap = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? !!m.bootRestore.complete : 'n/a'))`);
  if (NOISE) { // PROBE_NOISE: the board's Noise Type, picked in the sidebar before the tap; its rebuild lands first
    row.noise = await ev(`(() => { const s = document.getElementById('noiseType'); if (![...s.options].some((o) => o.value === '${NOISE}')) return 'missing'; s.value = '${NOISE}'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
    await sleep(1500);
    await ev(`import('/b-spline-gen/html/core/engine/rebuild.js').then((m) => (m.whenRebuildIdle ? m.whenRebuildIdle() : 0)).then(() => 1)`);
    await sleep(1000);
  }
  if (SCENARIO === 'param') { await setSeedX('0.35'); await sleep(300); }
  if (SCENARIO === 'gpucrash') { // Android kills a background Chrome's GPU process: every GPU context of the page is lost
    await ev(`(() => { window.__ctxEv = []; const c = document.getElementById('svgEditorTopView'); if (c) { c.addEventListener('contextlost', () => window.__ctxEv.push(['lost', Math.round(performance.now())])); c.addEventListener('contextrestored', () => window.__ctxEv.push(['restored', Math.round(performance.now())])); } return 1; })()`);
    const t = await send('Target.createTarget', { url: 'chrome://gpucrash', background: true });
    await sleep(4000);
    await send('Target.closeTarget', { targetId: t.result?.targetId });
    await sleep(1500);
    row.ctxEvBeforeTap = await evj('JSON.stringify(window.__ctxEv)');
  }
  if (SCENARIO === 'resume') { // the user switched to another app and back: another tab in front for 10 s (this page hidden)
    const pageId = wsUrl.split('/').pop();
    const t = await send('Target.createTarget', { url: 'about:blank', background: false });
    await send('Target.activateTarget', { targetId: t.result?.targetId });
    await sleep(500); row.hiddenState = await ev('document.visibilityState');
    await sleep(10000);
    await send('Target.activateTarget', { targetId: pageId });
    await send('Target.closeTarget', { targetId: t.result?.targetId });
    await sleep(300); row.resumedState = await ev('document.visibilityState');
  }
  if (SCENARIO === 'roundtrip') {
    await tapAt('#viewMode_2d');
    for (let i = 0; i < 120 && !(await ev(`!!document.getElementById('viewMode_3d_editor')?.getClientRects().length`)); i++) await sleep(500);
    await sleep(3000);
    await tapAt('#viewMode_3d_editor');
    for (let i = 0; i < 120 && (await ev(`document.getElementById('svgEditorModal').style.display !== 'none'`)); i++) await sleep(250);
    await sleep(1000);
  }
  row.sysAtTap = sysLoad();
  const preTap = await evj(STATE); row.preTap = preTap;
  if (SCENARIO === 'back3d') { // open 2D, wait, then the TIMED tap is the header's [3D]: the 3D view on screen again
    await tapAt('#viewMode_2d');
    for (let i = 0; i < 120 && !(await ev(`!!document.getElementById('viewMode_3d_editor')?.getClientRects().length`)); i++) await sleep(500);
    await sleep(3000);
  }
  const at = await tapAt(SCENARIO === 'back3d' ? '#viewMode_3d_editor' : '#viewMode_2d');
  const tNode0 = Date.now();
  if (!at) { row.error = 'no #viewMode_2d'; out.configs[name] = row; continue; }
  const first = {}; const shotsLeft = SHOT_AT_S.slice();
  let doneAt = 0;
  while ((Date.now() - tNode0) / 1000 < CAP_S) {
    const st = await evj(STATE);
    const tap = await ev('window.__tap || 0');
    const tS = +(tap ? (st.now - tap) / 1000 : (Date.now() - tNode0) / 1000).toFixed(2);
    const wallS = +((Date.now() - tNode0) / 1000).toFixed(2);
    let spread = null;
    const area = SCENARIO === 'back3d' ? st.view3d : st.board;
    if (area && area.r > area.l && area.b > area.t) {
      const png = await smallShot(1 / S.dpr);
      if (png) { const d = decodePng(png); spread = boardSpread(d, area, d.w / S.w); }
    }
    const p = { tS, wallS, modal: st.modal, hrefLen: st.hrefLen, tvA: st.tvA, card: st.card, view3d: st.view3d, spread };
    row.polls.push(p);
    if (st.modal && first.modal == null) first.modal = tS;
    if (st.hrefLen > 10000 && first.bgImage == null) first.bgImage = tS;
    if (st.tvA > 0 && first.topView == null) first.topView = tS;
    if (spread && spread.std > SCREEN_STD_MIN && spread.mean < SCREEN_MEAN_MAX && first.screen == null) first.screen = tS;
    while (shotsLeft.length && wallS >= shotsLeft[0]) { const k = shotsLeft.shift(); row.shots[`${k}s`] = await fullShot(`${LABEL}/${name}-${k}s.png`); }
    if (first.screen != null && !doneAt) doneAt = Date.now();
    if (doneAt && Date.now() - doneAt > 4000 && (!shotsLeft.length || shotsLeft[0] > 12)) break;
    await sleep(400);
  }
  row.first = first;
  row.firstScreenS = first.screen ?? null;
  const tap = await ev('window.__tap || 0');
  row.longTasksAfterTap = (await evj('JSON.stringify(window.__lt || [])')).filter((x) => x[0] >= tap - 50).map(([s, d]) => [+((s - tap) / 1000).toFixed(2), d]);
  row.final = await fullShot(`${LABEL}/${name}-final.png`);
  row.ctxEv = await evj('JSON.stringify(window.__ctxEv || null)');
  console.log(name, SCENARIO, 'cpu x' + S.cpu, 'boot', row.bootS, 'restore done at tap', row.bootRestoreCompleteAtTap, 's; from the tap:', JSON.stringify(first), 'longtasks', JSON.stringify(row.longTasksAfterTap.slice(0, 12)));
  out.configs[name] = row;
}
out.pageErrors = pageErrors; out.console = consoleLines.slice(0, 40);
writeFileSync(path.join(OUT, `${LABEL}.json`), JSON.stringify(out, null, 1));
console.log('errors', pageErrors.length, pageErrors.slice(0, 5));
process.exit(0);
