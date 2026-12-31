// The 2D editor's long blank wait + "it disappears when I resize the drag bar" (owner 2026-12-30, Pixel phone, Chrome, live).
// Headless Chrome over CDP on a served copy of the app (tools/brick-matrix/serve.py, cloud requests failed), phone emulation
// (390 x 844, DPR 2.625, mobile, touch, coarse pointer), seeded Math.random, storage cleared.
//  1. builds a board with a Vector feature holding artwork (2D, + Vector, a MAGENTA filled rectangle (the board border is red) drawn with the Rect tool by
//     real touch, Apply) -- the magenta is the artwork's own colour, so its pixels are unambiguous;
//  2. CPU throttled (argv cpu), taps 2D and times, from the tap (performance.now in the page): per rAF the editor's DOM state
//     (modal, the svg's box, the sketch layer, the backdrop image), and per SCREENCAST frame (Page.screencastFrame, the
//     compositor's real output) the first frame with any non-grid pixel in the canvas and the first frame with red artwork;
//  3. drags each bottom-sheet handle (the drawer's #editorDrawerHandle, the layer list's #editorLayerStackSplit) up and down
//     with real touch input, and after each drag (and after a pause) counts the red artwork pixels on screen + reads the
//     editor's state (svg box, viewBox, view).
// node tools/repro/editor_blank_wait_probe.mjs <label> <servedRepoRoot> <outDir> [cpu] [httpPort] [cdpPort]
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const [LABEL = 'probe', ROOT_ARG, OUT_ARG, CPU_ARG = '1'] = process.argv.slice(2);
const ROOT = path.resolve(ROOT_ARG || REPO), OUT = path.resolve(OUT_ARG || path.join(REPO, '.evidence/editor-blank-wait'));
const CPU = Number(CPU_ARG), HP = Number(process.argv[6] || 8991), CDP = Number(process.argv[7] || 9691);
const SZ = { w: Number(process.env.VW || 390), h: Number(process.env.VH || 844), dpr: Number(process.env.DPR || 2.625) };
// BOARD=fred: the owner's board from his 2026-12-30 diagnostics (7 x 9 in, carveZ 1.3, spacing 0.03, seed 85662, frame template_3,
// a generated Lattice, Bricks with the Brick frame on Stepped arch + Rosette corners at brick size 0.825) + the magenta tracer rect
const BOARD = process.env.BOARD || 'plain';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logFile = path.join(OUT, `${LABEL}.server.log`);
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profileDir = path.join(process.env.TEMP || OUT, `editor-blank-wait-chrome-${CDP}`);
try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* fresh */ }
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check', '--enable-unsafe-swiftshader',
  '--host-resolver-rules=MAP *.workers.dev ~NOTFOUND', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log(`${LABEL}: serving ${ROOT} on ${HP}; server pid ${server.pid}, chrome pid ${chrome.pid}`);
void logFile;
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });
process.on('SIGINT', () => process.exit(130));

let wsUrl;
for (let i = 0; i < 120 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; let traceEvents = []; let traceDone = null; const pend = new Map(); const pageErrors = []; let casts = []; let casting = false;
const send = (method, params = {}, ms = 300000) => new Promise((r) => { const i = ++id; const t = setTimeout(() => { pend.delete(i); r({ error: 'timeout ' + method }); }, ms); pend.set(i, (m) => { clearTimeout(t); r(m); }); ws.send(JSON.stringify({ id: i, method, params })); });
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Page.javascriptDialogOpening') { send('Page.handleJavaScriptDialog', { accept: true }); return; }
  if (m.method === 'Page.screencastFrame') { if (casting) casts.push({ ts: m.params.metadata.timestamp, data: m.params.data }); send('Page.screencastFrameAck', { sessionId: m.params.sessionId }); return; }
  if (m.method === 'Tracing.dataCollected') { for (const t of m.params.value) traceEvents.push(t); return; }
  if (m.method === 'Tracing.tracingComplete') { if (traceDone) traceDone(); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result?.exceptionDetails ? 'EVAL ERROR ' + String(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).slice(0, 400) : r.result?.result?.value; };
const evj = async (expr) => { const v = await ev(expr); try { return JSON.parse(v); } catch { return v; } };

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
// the canvas region's pixels (css rect `r`): red artwork pixels, and "anything but the grid" (the canvas is #ececec with #ccc
// dots at 0.7 opacity -- every grid pixel is a grey between ~#d3d3d3 and #ececec)
function classify(png, r) {
  const s = png.w / SZ.w; let red = 0, other = 0, n = 0;
  const x0 = Math.max(0, Math.round(r.l * s)), x1 = Math.min(png.w, Math.round(r.r * s)), y0 = Math.max(0, Math.round(r.t * s)), y1 = Math.min(png.h, Math.round(r.b * s));
  for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
    const o = (y * png.w + x) * png.bpp, R = png.px[o], G = png.px[o + 1], B = png.px[o + 2]; n++;
    if (R > 180 && G < 90 && B > 180) red++;
    else if (Math.max(Math.abs(R - G), Math.abs(G - B)) > 12 || R < 195) other++;
  }
  return { n, red, other };
}
async function shot(rel) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  const buf = r.result?.data ? Buffer.from(r.result.data, 'base64') : null;
  if (buf && rel) writeFileSync(path.join(OUT, rel), buf);
  return buf;
}
const CANVAS_RECT = `(() => { const c = document.getElementById('editorCanvasContainer'); if (!c) return null; const r = c.getBoundingClientRect();
  const dr = document.getElementById('editorMobileDrawer'); const drT = dr && dr.getClientRects().length && getComputedStyle(dr).position === 'fixed' ? dr.getBoundingClientRect().top : innerHeight;
  const hud = document.getElementById('editorCanvasTotalHeights'); const hb = hud ? hud.getBoundingClientRect() : null;
  return { l: r.left + 2, t: Math.max(r.top + 2, hb ? hb.bottom + 2 : 0), r: r.right - 2, b: Math.min(r.bottom, drT) - 2 }; })()`;
const STATE = `(() => { const ed = window.svgEditor; const svg = ed && ed._draw && ed._draw.node; const sb = svg ? svg.getBoundingClientRect() : null;
  const box = document.getElementById('editorSVGContainer'); const bb = box ? box.getBoundingClientRect() : null;
  const dr = document.getElementById('editorMobileDrawer'); const db = dr ? dr.getBoundingClientRect() : null;
  const cc = document.getElementById('editorCanvasContainer'); const cb = cc ? cc.getBoundingClientRect() : null;
  const vb = svg ? svg.getAttribute('viewBox') : null;
  const art = ed && ed._sketchLayer ? ed._sketchLayer.node.querySelector('rect,path,polygon') : null; const ab = art ? art.getBoundingClientRect() : null;
  return { svg: sb && [Math.round(sb.top), Math.round(sb.width), Math.round(sb.height)], box: bb && [Math.round(bb.top), Math.round(bb.height)],
    canvas: cb && [Math.round(cb.top), Math.round(cb.height), getComputedStyle(cc).paddingBottom], drawer: db && [Math.round(db.top), Math.round(db.height)],
    vb, view: ed && ed._view, art: ab && [Math.round(ab.left), Math.round(ab.top), Math.round(ab.width), Math.round(ab.height)],
    kids: ed && ed._sketchLayer ? ed._sketchLayer.node.querySelectorAll('*').length : -1 }; })()`;

await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: SZ.w, height: SZ.h, deviceScaleFactor: SZ.dpr, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  window.__lt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {} })();` });
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL });
const IDLE = `window.__idle = async (quietMs = 1500) => { const W = ms => new Promise(r=>setTimeout(r,ms)); const { rebuild } = await import('./core/engine.js');
  let quiet = 0; const t0 = performance.now(); const el = document.getElementById('loading-stage');
  while (quiet < quietMs && performance.now() - t0 < 240000) { await W(100); const lt = window.__lt; const busy = lt.length && performance.now() - (lt[lt.length-1][0] + lt[lt.length-1][1]) < 200;
    quiet = (rebuild.isRebuilding || (el && !el.hidden) || busy) ? 0 : quiet + 100; }
  return Math.round(performance.now() - t0); }; 1`;
for (let i = 0; i < 480; i++) { await sleep(250); if (await ev(`!!document.getElementById('viewMode_2d')?.getClientRects().length && !document.getElementById('app-splash-name')?.offsetParent`)) break; }
await ev(IDLE);
console.log('boot idle', await ev(`window.__idle(2000)`));

async function centerOf(js) {
  return evj(`JSON.stringify((() => { const e = (${js}); if (!e) return null; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
}
async function tapAt(at) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] }); await sleep(50);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function tap(js) { const at = await centerOf(js); if (at) await tapAt(at); return at; }
async function touchDrag(from, to, steps = 12, stepMs = 16) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
  for (let i = 1; i <= steps; i++) { await sleep(stepMs); await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps }] }); }
  await sleep(stepMs); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

// raster / paint cost (the compositor's work CPU throttling does not slow): trace events summed by name
const TRACE_NAMES = ['RecordingSource::FinishDisplayItemListUpdate', 'RasterTask', 'Paint', 'PaintImage', 'Decode Image', 'ImageDecodeTask', 'Layout', 'UpdateLayerTree', 'PrePaint', 'Layerize', 'Commit', 'ScheduledAction::kActionCommit'];
async function traceStart() { traceEvents = []; await send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['cc', 'viz', 'blink', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-cc.debug.display_items'] } }); }
async function traceEnd(tag) {
  const done = new Promise((r) => { traceDone = r; }); await send('Tracing.end'); await Promise.race([done, sleep(20000)]); traceDone = null;
  if (process.env.TRACE_DIR && tag) writeFileSync(path.join(process.env.TRACE_DIR, `${LABEL}-${tag}.trace.json`), JSON.stringify(traceEvents));
  const sum = {}; let firstTs = Infinity;
  for (const e of traceEvents) if (e.ph === 'X' && e.ts < firstTs) firstTs = e.ts;
  for (const e of traceEvents) { if (e.ph !== 'X' || !TRACE_NAMES.includes(e.name)) continue; const d = (e.dur || 0) / 1000; const k = e.name; const s = sum[k] || (sum[k] = { n: 0, ms: 0, max: 0 }); s.n++; s.ms += d; s.max = Math.max(s.max, d); }
  for (const k of Object.keys(sum)) { sum[k].ms = Math.round(sum[k].ms); sum[k].max = Math.round(sum[k].max); }
  return sum;
}
const out = { label: LABEL, root: ROOT, cpu: CPU, size: `${SZ.w}x${SZ.h}@${SZ.dpr}` };

// ---- 1. the board ----
const byId = (i) => `document.getElementById('${i}')`;
if (BOARD === 'fred') {
  out.fredSetup = await ev(`(async () => { const W = ms => new Promise(r => setTimeout(r, ms)); const o = {};
    const { applyParam } = await import('./main/param-manager.js'); const { P } = await import('./core/state.js');
    const sel = (id, v) => { const e = document.getElementById(id); if (!e) return id + ' missing'; e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return e.value; };
    o.w = sel('widthIn', 7); await window.__idle(); o.h = sel('heightIn', 9); await window.__idle();
    o.carveZ = sel('carveZ', 1.3); await window.__idle();
    applyParam('seed', 85662); await window.__idle();
    o.spacing = sel('spacing', '0.03'); await window.__idle();
    const fp = await import('./main/frame-panel.js'); fp.editFrameNow({ templateId: 'template_3' }); await W(800); await window.__idle();
    o.P = { w: P.widthIn, h: P.heightIn, carveZ: P.carveZ, spacing: P.spacing, seed: P.seed, frame: P.frame && P.frame.templateId, appearance: P.frame && P.frame.appearance };
    return JSON.stringify(o); })()`);
  console.log('fred setup', out.fredSetup);
}
await tap(byId('viewMode_2d')); await sleep(1500); await ev(`window.__idle()`);
await ev(`(() => { const t = ${byId('editorLayerStackPathToggle')}; if (t && t.getAttribute('aria-expanded') === 'false') t.click(); return 1; })()`); await sleep(400);
if (BOARD === 'fred') {
  out.fredLayers = await ev(`(async () => { const W = ms => new Promise(r => setTimeout(r, ms)); const o = {}; const c = (id) => { const e = document.getElementById(id); if (!e) return id + ' MISSING'; e.click(); return 'ok'; };
    o.addL = c('editorLayerStackAddBtn'); await W(600); o.lat = c('editorLayerStackAdd_lattice'); await W(6000); await window.__idle();
    o.addB = c('editorLayerStackAddBtn'); await W(600); o.brick = c('editorLayerStackAdd_brick'); await W(2500); await window.__idle();
    const BP = await import('./main/brick-panel.js'); BP.selectBrickRegion('frame'); await W(900);
    o.preset = c('brickFramePreset_arch_stepped'); await W(1500); await window.__idle();
    o.quoin = c('brickFrameQuoin_rosette'); await W(1500); await window.__idle();
    const bs = document.getElementById('brickSize'); if (bs) { bs.value = '0.825'; bs.dispatchEvent(new Event('change', { bubbles: true })); } await W(1500); await window.__idle();
    if (${JSON.stringify(process.env.LOOK || '')}) { BP.setLookMode(${JSON.stringify(process.env.LOOK || '')}); await W(1500); await window.__idle(); }
    o.gen = c('brickGenerate'); await W(3000); await window.__idle(2000);
    BP.selectBrickRegion(null); await W(600);
    { const L = await import('./editor/layers.js'); const ids = window.svgEditor._layers.filter((l) => ['Wall', 'Brick frame', 'Strokes'].includes(l.name)).map((l) => l.id);
      o.carve = L.setLayerStampField(window.svgEditor, ids, 'carve', true); await W(3000); await window.__idle(3000); }
    const { P } = await import('./core/state.js'); const s = P.brickSettings || {};
    o.bricks = { preset: s.frameBandPreset, quoin: s.frameQuoin, size: s.brickSize || s.size, look: s.lookMode, polys: document.querySelectorAll('#sketch-layer [data-brick]').length, patternFills: [...document.querySelectorAll('#sketch-layer [fill^="url("]')].length,
      masks: window.svgEditor._layers.map((l) => [l.name, !!l.carve, l._brickMask ? l._brickMask.nx + 'x' + l._brickMask.nz : null]) };
    o.layers = window.svgEditor._layers.map((l) => l.name);
    return JSON.stringify(o); })()`);
  console.log('fred layers', out.fredLayers);
}
await ev(`${byId('editorLayerStackAddBtn')}.click()`); await sleep(600);
await ev(`${byId('editorLayerStackAdd_draw')}.click()`); await sleep(1500); await ev(`window.__idle()`);
out.colour = await ev(`(() => { const c = ${byId('editorColor')}; if (!c) return 'no colour input'; c.value = '#ff00ff'; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); return window.svgEditor._color; })()`);
out.fill = await ev(`(() => { const b = ${byId('editorFillModeFill')}; if (!b) return 'no fill button'; b.click(); return window.svgEditor._fillMode; })()`);
await ev(`window.svgEditor.setMode('rect'); 1`); await sleep(300);
const cr = await evj(`JSON.stringify(${CANVAS_RECT})`);
const cx = (cr.l + cr.r) / 2, cy = (cr.t + cr.b) / 2, hw = (cr.r - cr.l) * 0.22, hh = (cr.b - cr.t) * 0.22;
await touchDrag({ x: cx - hw, y: cy - hh }, { x: cx + hw, y: cy + hh }, 14, 20); await sleep(800);
out.drawn = await evj(`JSON.stringify(${STATE})`);
await ev(`window.svgEditor.setMode('select'); 1`);
await shot(`${LABEL}-drawn.png`);
if (BOARD === 'fred') { // his bricks show their height greys (his piece dump: fill="url(#brick-height-grey-2)"): the masks made now, as a rebuild makes them
  out.fredMasks = await ev(`(async () => { const { P } = await import('./core/state.js'); const { resolveGrid } = await import('./core/terrain.js');
    const sm = await import('./main/stamp-mask-manager.js'); const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing); await sm.updateStampMasks(nx, nz);
    return JSON.stringify({ nx, nz, urlFills: window.svgEditor._sketchLayer.node.querySelectorAll('[fill^="url(#brick-height-grey"]').length, patterns: document.querySelectorAll('#editorSVGContainer pattern').length }); })()`);
  console.log('fred masks', out.fredMasks);
}
await tap(byId('editorApply')); await sleep(1500); await ev(`window.__idle(2500)`);
out.afterApply = await ev(`(async () => { const { P } = await import('./core/state.js'); const m = ${byId('svgEditorModal')}; return JSON.stringify({ modal: m.style.display, svgLen: (P.editorSvg || '').length, red: /ff00ff/i.test(P.editorSvg || '') }); })()`);
console.log('board', JSON.stringify({ colour: out.colour, fill: out.fill, drawn: out.drawn, afterApply: out.afterApply }));
await shot(`${LABEL}-main.png`);

// ---- 2. the timed open ----
await send('Emulation.setCPUThrottlingRate', { rate: CPU });
await ev(`window.__idle(2000)`);
await ev(`(() => { window.__rows = []; window.__tap = 0; let last = '';
  addEventListener('touchstart', (e) => { if (!window.__tap) window.__tap = performance.now(); }, { capture: true, once: true });
  const tick = () => { const st = document.getElementById('loading-stage'); const m = document.getElementById('svgEditorModal');
    const ed = window.svgEditor; const img = ed && ed._bgLayer && ed._bgLayer.node.querySelector('image');
    const href = img ? (img.getAttribute('href') || img.getAttribute('xlink:href') || '').length : 0;
    const svg = ed && ed._draw && ed._draw.node; const sb = svg ? svg.getBoundingClientRect() : null;
    const art = ed && ed._sketchLayer ? ed._sketchLayer.node.querySelector('rect,path,polygon') : null; const ab = art ? art.getBoundingClientRect() : null;
    const k = [st && !st.hidden ? (st.dataset.stage || '?') : '-', !!m && m.style.display !== 'none', href > 1000, sb ? Math.round(sb.height) : -1, ab ? Math.round(ab.width) : -1].join('|');
    if (k !== last) { window.__rows.push([Math.round(performance.now()), k]); last = k; }
    if (window.__rows.length < 5000 && performance.now() - (window.__tap || performance.now()) < 60000) requestAnimationFrame(tick); };
  requestAnimationFrame(tick); return 1; })()`);
casts = []; casting = true;
await send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
await sleep(300);
const pill = await centerOf(byId('viewMode_2d'));
await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 1000 }); await send('Profiler.start');
await traceStart();
await tapAt(pill);
const tWall = Date.now();
for (let i = 0; i < 600; i++) { await sleep(100); const done = await ev(`(() => { const st = document.getElementById('loading-stage'); const m = document.getElementById('svgEditorModal'); return !!m && m.style.display !== 'none' && (!st || st.hidden) && performance.now() - window.__tap > 2500; })()`); if (done && Date.now() - tWall > 3000) break; }
await ev(`window.__idle(1500)`);
await sleep(500);
casting = false; await send('Page.stopScreencast');
out.openTrace = await traceEnd('open'); console.log('open trace', JSON.stringify(out.openTrace));
{ const p = (await send('Profiler.stop')).result.profile; const byNode = new Map(p.nodes.map((n) => [n.id, n])); const dt = new Map();
  for (let i = 0; i < p.samples.length; i++) dt.set(p.samples[i], (dt.get(p.samples[i]) || 0) + (p.timeDeltas[i + 1] || 0));
  const parent = new Map(); for (const n of p.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const self = new Map(), total = new Map(); const keyOf = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.replace(/^.*\/html\//, '')}:${n.callFrame.lineNumber + 1}`;
  for (const [nid, us] of dt) { const k = keyOf(byNode.get(nid)); self.set(k, (self.get(k) || 0) + us);
    const seen = new Set(); for (let x = nid; x != null; x = parent.get(x)) { const kk = keyOf(byNode.get(x)); if (seen.has(kk)) continue; seen.add(kk); total.set(kk, (total.get(kk) || 0) + us); } }
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).filter(([k]) => !/^\((idle|program|root)\)/.test(k)).slice(0, 40).map(([k, us]) => [k, Math.round(us / 1000)]);
  out.profileSelf = top(self); out.profileTotal = top(total); }
const tapEpoch = await ev(`performance.timeOrigin + window.__tap`);
const tapPerf = await ev(`window.__tap`);
const crOpen = await evj(`JSON.stringify(${CANVAS_RECT})`);
const frames = [];
for (const c of casts) {
  const rel = Math.round(c.ts * 1000 - tapEpoch);
  try { const d = decodePng(Buffer.from(c.data, 'base64')); frames.push({ rel, ...classify(d, crOpen), data: c.data }); } catch { /* bad frame */ }
}
const modalFrame = (await evj(`JSON.stringify(window.__rows)`)).map(([t, k]) => ({ t: Math.round(t - tapPerf), k }));
const modalAt = (modalFrame.find((r) => r.t >= 0 && r.k.split('|')[1] === 'true') || {}).t ?? 0; // the editor modal shown (DOM)
out.open = {
  rows: modalFrame, modalAt,
  firstAnything: frames.find((f) => f.rel >= modalAt && f.other > 200)?.rel ?? null,
  firstArtwork: frames.find((f) => f.rel >= modalAt && f.red > 50)?.rel ?? null,
  frames: frames.map((f) => [f.rel, f.red, f.other]),
  longTasks: (await evj(`JSON.stringify(window.__lt)`)).filter(([s]) => s >= tapPerf - 50).map(([s, d]) => [Math.round(s - tapPerf), d]),
};
const fa = frames.find((f) => f.rel >= modalAt && f.red > 50);
if (fa) writeFileSync(path.join(OUT, `${LABEL}-first-artwork.png`), Buffer.from(fa.data, 'base64'));
out.openState = await evj(`JSON.stringify(${STATE})`);
out.svgStats = await evj(`JSON.stringify((() => { const svg = window.svgEditor._draw.node; const all = svg.querySelectorAll('*'); const lens = [];
  for (const e of all) { const d = (e.getAttribute('d') || '') + (e.getAttribute('points') || ''); if (d.length > 2000) lens.push([e.tagName, e.getAttribute('data-brick') || e.getAttribute('class') || e.id || '', d.length, e.closest('[style*="display: none"],[display="none"]') ? 'hidden' : 'shown']); }
  lens.sort((a, b) => b[2] - a[2]);
  return { nodes: all.length, polys: svg.querySelectorAll('#sketch-layer [data-brick]').length, urlFills: [...svg.querySelectorAll('[fill^="url("]')].length, patterns: svg.querySelectorAll('pattern').length,
    images: [...svg.querySelectorAll('image')].map((i) => (i.getAttribute('href') || '').length), totalPathChars: [...all].reduce((a, e) => a + (e.getAttribute('d') || '').length + (e.getAttribute('points') || '').length, 0), longest: lens.slice(0, 8) }; })())`);
console.log('svg stats', JSON.stringify(out.svgStats));
await shot(`${LABEL}-open.png`);
console.log('open', JSON.stringify({ firstAnything: out.open.firstAnything, firstArtwork: out.open.firstArtwork, rows: out.open.rows, longTasks: out.open.longTasks, state: out.openState }));

// ---- EXPERIMENTS=1: which part of the page makes each drawer-drag frame expensive (the same 3 drawer drags per variant,
// the main thread's display-list finish summed from the trace) ----
if (process.env.EXPERIMENTS) {
  const IMG = `window.svgEditor._bgLayer.node.querySelector('image')`;
  const RESET = `${IMG}.setAttribute('href', window.__origHref); ${IMG}.removeAttribute('display'); ${IMG}.style.willChange = ''`;
  if (['3', '4'].includes(process.env.EXPERIMENTS)) console.log('masks now', await ev(`(async () => { const { P } = await import('./core/state.js'); const { resolveGrid } = await import('./core/terrain.js');
    const sm = await import('./main/stamp-mask-manager.js'); const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing); const t0 = performance.now(); await sm.updateStampMasks(nx, nz);
    return JSON.stringify({ ms: Math.round(performance.now() - t0), nx, nz, masks: window.svgEditor._layers.map((l) => [l.name, l._brickMask ? l._brickMask.nx + 'x' + l._brickMask.nz : null]),
      urlFills: window.svgEditor._sketchLayer.node.querySelectorAll('[fill^="url(#brick-height-grey"]').length, patterns: [...document.querySelectorAll('#editorSVGContainer pattern image')].map((i) => (i.getAttribute('href') || '').length) }); })()`));
  out.topView = await evj(`JSON.stringify((() => { const c = document.getElementById('svgEditorTopView'); const i = ${IMG}; window.__origHref = i.getAttribute('href'); return { w: c.width, h: c.height, hrefLen: window.__origHref.length }; })())`);
  console.log('top view', JSON.stringify(out.topView));
  const FILLS = `[...window.svgEditor._sketchLayer.node.querySelectorAll('[fill^="url(#brick-height-grey"]')]`;
  const SK = `window.svgEditor._sketchLayer.node`;
  const VARIANTS = (process.env.EXPERIMENTS === '4') ? [
    ['baseline', ''],
    ['terrain-wc', `${IMG}.style.willChange = 'transform'`],
    ['terrain-wc+sketch-wc', `${SK}.style.willChange = 'transform'`],
  ] : (process.env.EXPERIMENTS === '3') ? [
    ['baseline', `window.__fills = ${FILLS}.map((e) => [e, e.getAttribute('fill')]); console.log(window.__fills.length)`],
    ['terrain-will-change', `${IMG}.style.willChange = 'transform'`],
    ['terrain-wc+neutral-brick-fills', `for (const [e] of window.__fills) e.setAttribute('fill', '#a0a0a0')`],
    ['neutral-brick-fills-only', `${IMG}.style.willChange = ''`],
    ['baseline-again', `for (const [e, f] of window.__fills) e.setAttribute('fill', f)`],
  ] : (process.env.EXPERIMENTS === '2') ? [
    ['baseline', ''],
    ['blob-url', `await new Promise((r) => document.getElementById('svgEditorTopView').toBlob((b) => { ${IMG}.setAttribute('href', URL.createObjectURL(b)); r(); }, 'image/png'))`],
    ['jpeg-data-url', `${RESET}; ${IMG}.setAttribute('href', document.getElementById('svgEditorTopView').toDataURL('image/jpeg', 0.9))`],
    ['quarter-size', `${RESET}; { const c = document.getElementById('svgEditorTopView'); const q = document.createElement('canvas'); q.width = Math.max(1, c.width >> 1); q.height = Math.max(1, c.height >> 1); q.getContext('2d').drawImage(c, 0, 0, q.width, q.height); ${IMG}.setAttribute('href', q.toDataURL('image/png')); }`],
    ['will-change', `${RESET}; ${IMG}.style.willChange = 'transform'`],
    ['baseline-again', `${RESET}`],
  ] : [
    ['baseline', ''],
    ['no-terrain-image', `window.svgEditor._bgLayer.node.querySelectorAll('image').forEach((i) => i.setAttribute('display', 'none'))`],
    ['no-svg', `document.getElementById('editorSVGContainer').style.visibility = 'hidden'`],
    ['svg-back+no-grid-css', `document.getElementById('editorSVGContainer').style.visibility = ''; document.querySelector('#editorCanvasContainer .canvas-grid').style.display = 'none'`],
    ['no-drawer-content', `document.querySelector('#editorCanvasContainer .canvas-grid').style.display = ''; document.getElementById('editorDrawerContent').style.visibility = 'hidden'`],
  ];
  out.experiments = {};
  for (const [name, js] of VARIANTS) {
    if (js) console.log('variant', name, await ev(`(async () => { ${js}; return 1; })()`));
    await sleep(1500);
    await traceStart();
    for (const dy of [-120, 160, -40]) { const at = await centerOf(byId('editorDrawerHandle')); if (at) await touchDrag(at, { x: at.x, y: at.y + dy }, 10, 24); await sleep(800); }
    const t = await traceEnd(`exp-${name}`);
    out.experiments[name] = t['RecordingSource::FinishDisplayItemListUpdate'] || null;
    console.log('experiment', name, JSON.stringify(out.experiments[name]), 'commit', JSON.stringify(t.Commit || null));
  }
  if (process.env.EXPERIMENTS === '4') { // sharpness after a zoom-in: the sketch layer composited (will-change) vs not
    const sharp = async (tag) => { await sleep(1500); const r = await evj(`JSON.stringify(${CANVAS_RECT})`); const png = decodePng(await shot(`${LABEL}-zoom-${tag}.png`)); const sc = png.w / SZ.w;
      let g = 0, n = 0; for (let y = Math.round(r.t * sc) + 2; y < Math.round(r.b * sc) - 2; y += 1) for (let x = Math.round(r.l * sc) + 2; x < Math.round(r.r * sc) - 2; x += 1) { const o = (y * png.w + x) * png.bpp, o2 = o + png.bpp; const d = Math.abs(png.px[o] - png.px[o2]) + Math.abs(png.px[o + 1] - png.px[o2 + 1]); if (d > 40) g++; n++; }
      return { strongEdges: g, n }; };
    await ev(`(async () => { const v = await import('./editor/editor-view.js'); const ed = window.svgEditor; ed._view = { zoom: 5, cx: ed._mW * 0.3, cy: ed._mH * 0.85 }; v.applyView(ed); return 1; })()`);
    out.zoomWc = await sharp('sketch-wc');
    await ev(`(() => { window.svgEditor._sketchLayer.node.style.willChange = ''; return 1; })()`);
    out.zoomNoWc = await sharp('no-wc');
    console.log('zoom sharpness', JSON.stringify({ wc: out.zoomWc, noWc: out.zoomNoWc }));
  }
  writeFileSync(path.join(OUT, `${LABEL}.json`), JSON.stringify(out, null, 1));
  process.exit(0);
}
// ---- 3. the drag bars ----
const drags = [];
async function sample(tag) {
  const st = await evj(`JSON.stringify(${STATE})`); const r = await evj(`JSON.stringify(${CANVAS_RECT})`);
  const png = await shot(null); const c = png && r && r.b > r.t + 4 ? classify(decodePng(png), r) : null;
  return { tag, red: c ? c.red : null, other: c ? c.other : null, canvasPx: r ? Math.round(r.b - r.t) : null, ...st };
}
const HANDLES = [['drawer', 'editorDrawerHandle'], ['list', 'editorLayerStackSplit']];
const MOVES = [-160, 220, -260, 120, -300, 300, -90];
let n = 0;
await traceStart();
for (const [name, hid] of HANDLES) {
  for (const dy of MOVES) {
    const at = await centerOf(byId(hid));
    if (!at) { drags.push({ tag: `${name} ${dy}: handle not on screen` }); continue; }
    const r0 = await evj(`JSON.stringify(${CANVAS_RECT})`);
    casts = []; casting = true; await send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
    const tDrag = Date.now();
    await touchDrag(at, { x: at.x, y: Math.max(4, Math.min(SZ.h - 4, at.y + dy)) }, 10, 24);
    const a = await sample(`${name} ${dy > 0 ? '+' : ''}${dy} (just after)`);
    await sleep(80); const b = await sample(`${name} ${dy > 0 ? '+' : ''}${dy} (+80ms)`);
    await sleep(1500); const c = await sample(`${name} ${dy > 0 ? '+' : ''}${dy} (+1.6s)`);
    casting = false; await send('Page.stopScreencast');
    { // every painted frame of the drag: the artwork on screen? (the canvas part visible both before and after the drag)
      const r1 = await evj(`JSON.stringify(${CANVAS_RECT})`); const rr = r0 && r1 ? { l: r0.l, r: r0.r, t: Math.max(r0.t, r1.t), b: Math.min(r0.b, r1.b) } : null;
      const fr = []; if (rr && rr.b > rr.t + 30) for (const f of casts) { try { const cl = classify(decodePng(Buffer.from(f.data, 'base64')), rr); fr.push([Math.round(f.ts * 1000 - tDrag), cl.red]); } catch { /* bad frame */ } }
      const blankFrames = fr.filter(([, red]) => red === 0);
      c.castFrames = fr.length; c.castBlankFrames = blankFrames.length; c.castMinRed = fr.length ? Math.min(...fr.map(([, red]) => red)) : null;
      if (blankFrames.length) { const f0 = casts.find((f) => Math.round(f.ts * 1000 - tDrag) === blankFrames[0][0]); if (f0) writeFileSync(path.join(OUT, `${LABEL}-dragframe-${String(n + 1).padStart(2, '0')}-${name}${dy}-blank.png`), Buffer.from(f0.data, 'base64')); }
    }
    drags.push(a, b, c);
    if (c.red === 0 || a.red === 0) await shot(`${LABEL}-drag-${String(++n).padStart(2, '0')}-${name}${dy}-blank.png`);
  }
}
out.dragTrace = await traceEnd('drags'); console.log('drag trace', JSON.stringify(out.dragTrace));
await shot(`${LABEL}-after-drags.png`);
out.drags = drags;
out.dragBlank = drags.filter((d) => d.red === 0).map((d) => d.tag);
console.log('drags', JSON.stringify(drags.map((d) => [d.tag, d.red, d.canvasPx, d.svg, d.castFrames, d.castBlankFrames, d.castMinRed])));
await send('Emulation.setCPUThrottlingRate', { rate: 1 });
out.errors = pageErrors.slice(0, 20);
writeFileSync(path.join(OUT, `${LABEL}.json`), JSON.stringify(out, null, 1));
console.log('blank after drags:', JSON.stringify(out.dragBlank), 'errors', pageErrors.length);
process.exit(0);
