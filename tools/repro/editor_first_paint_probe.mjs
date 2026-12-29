// Editor first paint (owner 2026-12-28, phone: "Canvas never show up" -- it showed after ~1 min). Headless Chrome over CDP on a
// served copy of the app, phone viewport (390x844, mobile, touch, DPR 2.6), seeded Math.random, CPU throttled. Sets Fred's board
// (4 x 6 in, spacing 0.03, frame template_2, Anatomy gaunt 1.5, noise eroded) and times a real tap on 2D: per animation frame, when
// the editor modal shows, when the frame profile / frame outline guide are drawn, and whether the loading card is up; long tasks;
// an optional CPU profile (PROBE_PROFILE=1).
// node tools/repro/editor_first_paint_probe.mjs <label> <servedRepoRoot> <outDir> [httpPort] [cdpPort] [cpuRate] [width] [height]
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const [LABEL, ROOT_ARG, OUT_ARG] = process.argv.slice(2);
const ROOT = path.resolve(ROOT_ARG || REPO);
const OUT = path.resolve(OUT_ARG || path.join(REPO, '.evidence/editor-canvas-blank'));
const HP = Number(process.argv[5] || 8987), CDP = Number(process.argv[6] || 9587), CPU = Number(process.argv[7] || 4);
const VW = Number(process.argv[8] || 390), VH = Number(process.argv[9] || 844);
const MOBILE = VW < 800;
const STATE = JSON.parse(process.env.PROBE_STATE || '{"widthIn":4,"heightIn":6,"spacing":"0.03","template":"template_2","anatomy":"gaunt","anatomyAmount":1.5,"noiseType":"eroded"}');
const PROFILE = process.env.PROBE_PROFILE === '1';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profileDir = path.join(process.env.TEMP || OUT, `editor-first-paint-chrome-${CDP}`);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check',
  ...(process.env.PROBE_GPU === '1' ? ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] : ['--enable-unsafe-swiftshader']),
  '--host-resolver-rules=MAP *.workers.dev ~NOTFOUND', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log(`${LABEL}: serving ${ROOT} on ${HP}; server pid ${server.pid}, chrome pid ${chrome.pid}`);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });

let wsUrl;
for (let i = 0; i < 120 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}, ms = 300000) => new Promise((r) => { const i = ++id; const t = setTimeout(() => { pend.delete(i); r({ error: 'timeout ' + method }); }, ms); pend.set(i, (m) => { clearTimeout(t); r(m); }); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJS = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result?.exceptionDetails ? 'EVAL ERROR ' + String(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).slice(0, 400) : r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); if (r.result) writeFileSync(path.join(OUT, `${LABEL}-${name}.png`), Buffer.from(r.result.data, 'base64')); };

await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: MOBILE ? 2.6 : 1, mobile: MOBILE });
if (MOBILE) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{ let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();` });
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.navigate', { url: URL });
const booted = await evalJS(`(async()=>{ const W = ms => new Promise(r=>setTimeout(r,ms));
  for (let i = 0; i < 240 && !document.getElementById('viewMode_2d'); i++) await W(250);
  const { rebuild } = await import('./core/engine.js');
  window.__idle = async () => { let quiet = 0; const t0 = performance.now(); const el = document.getElementById('loading-stage');
    while (quiet < 1500 && performance.now() - t0 < 240000) { await W(100); quiet = (rebuild.isRebuilding || (el && !el.hidden)) ? 0 : quiet + 100; }
    return Math.round(performance.now() - t0); };
  await window.__idle();
  return 'booted'; })()`);
console.log('boot', booted);
// Fred's board: set it through the real controls, then let it rebuild
const setup = await evalJS(`(async()=>{ const W = ms => new Promise(r=>setTimeout(r,ms));
  const set = (id, v) => { const e = document.getElementById(id); if (!e) return id + ' missing'; e.value = String(v);
    e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return e.value === String(v) ? 'ok' : 'not set'; };
  const S = ${JSON.stringify(STATE)}; const out = {};
  const { P } = await import('./core/state.js');
  out.w = set('widthIn', S.widthIn); await window.__idle();
  out.h = set('heightIn', S.heightIn); await window.__idle();
  out.sp = set('spacing', S.spacing); await window.__idle();
  if (S.noiseType) { out.noise = set('noiseType', S.noiseType); await window.__idle(); }
  if (S.anatomy) { if (S.anatomyAmount != null) P.anatomyAmount = S.anatomyAmount; out.anat = set('anatomy', S.anatomy); await window.__idle(); }
  if (S.template) { const fp = await import('./main/frame-panel.js'); fp.editFrameNow({ templateId: S.template }); await W(800); await window.__idle(); }
  out.P = { w: P.widthIn, h: P.heightIn, spacing: P.spacing, frame: P.frame && P.frame.templateId, noise: P.noiseType, anatomy: P.anatomy, amt: P.anatomyAmount };
  return JSON.stringify(out); })()`);
console.log('setup', setup);
await shot('main');
const RELOAD = process.env.PROBE_RELOAD === '1';
if (RELOAD) { // the phone flow: the board saved, the page reloaded, 2D tapped as soon as it exists (the boot's own work still running)
  await evalJS(`new Promise(r => setTimeout(r, 4000))`); // the autosave debounce
  await send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await send('Page.reload', { ignoreCache: true });
  await sleep(300);
  console.log('reloaded', await evalJS(`(async()=>{ const W = ms => new Promise(r=>setTimeout(r,ms)); for (let i = 0; i < 2400 && !document.getElementById('viewMode_2d'); i++) await W(50);
    const st = await import('./core/state.js'); const saved = JSON.parse(localStorage.getItem('splineGenLastSession') || '{}');
    const t0 = performance.now(); while (performance.now() - t0 < 60000 && st.P.widthIn !== ${STATE.widthIn}) await W(20);
    const restoreMs = Math.round(performance.now() - t0);
    const { rebuild } = await import('./core/engine.js'); const { P } = await import('./core/state.js');
    window.__idle = async () => { let quiet = 0; const t0 = performance.now(); const el = document.getElementById('loading-stage');
      while (quiet < 1500 && performance.now() - t0 < 240000) { await W(100); quiet = (rebuild.isRebuilding || (el && !el.hidden)) ? 0 : quiet + 100; }
      return Math.round(performance.now() - t0); };
    return JSON.stringify({ restoreMs, savedW: saved.P && saved.P.widthIn, w: P.widthIn, h: P.heightIn, spacing: P.spacing, anatomy: P.anatomy, frame: P.frame && P.frame.templateId, rebuilding: rebuild.isRebuilding }); })()`));
}
const FLOW = process.env.PROBE_FLOW || '';
if (FLOW === 'fred') { // Fred's failing session (2026-12-28 log): 2D, Add a Vector feature, its rows, Apply -- then the TIMED 2D below
  console.log('fred flow', await evalJS(`(async()=>{ const W = ms => new Promise(r=>setTimeout(r,ms)); const out = [];
    const click = async (id, ms = 800) => { const e = document.getElementById(id); out.push(id + (e ? '' : ' MISSING')); if (e) e.click(); await W(ms); };
    await click('viewMode_2d', 1500); await window.__idle();
    await click('editorLayerStackPathToggle'); await click('editorLayerStackAddBtn'); await click('editorLayerStackAdd_draw', 1500); await window.__idle();
    const ed = window.svgEditor; out.push('layers ' + JSON.stringify((ed._layers || []).map((l) => ({ id: l.id, name: l.name, pattern: !!l.pattern, spacing: l.pattern && l.pattern.spacing }))));
    out.push('grid ' + JSON.stringify(ed._grid));
    await click('editorApply', 1500); await window.__idle();
    return out.join(' | '); })()`));
}
await send('Emulation.setCPUThrottlingRate', { rate: CPU });
if (PROFILE) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 2000 }); await send('Profiler.start'); }
const timeline = await evalJS(`(async()=>{ const W = ms => new Promise(r=>setTimeout(r,ms));
  const rows = []; const longs = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) longs.push({ start: Math.round(e.startTime), dur: Math.round(e.duration) }); }).observe({ entryTypes: ['longtask'] });
  const stage = document.getElementById('loading-stage');
  const read = () => { const m = document.getElementById('svgEditorModal'); const modal = !!m && getComputedStyle(m).display !== 'none';
    const c = document.getElementById('editorSVGContainer'); const cr = c ? c.getBoundingClientRect() : null;
    const fp = document.getElementById('frame-profile'); const fr = fp ? fp.getBoundingClientRect() : null;
    const vis = !!(fr && cr && fr.width > 2 && fr.height > 2 && fr.right > cr.left && fr.left < cr.right && fr.bottom > cr.top && fr.top < cr.bottom);
    return { modal, ed: !!(window.svgEditor && window.svgEditor._sketchLayer), frame: !!fp, frameVis: vis,
      guide: document.querySelectorAll('#guide-layer path').length, card: !!stage && !stage.hidden ? (stage.textContent || '').trim() : '' }; };
  let last = ''; const t0 = performance.now();
  const tick = () => { const r = read(); const k = JSON.stringify(r); if (k !== last) { rows.push({ t: Math.round(performance.now() - t0), ...r }); last = k; } };
  let on = true; (function loop() { tick(); if (on) requestAnimationFrame(loop); })();
  document.getElementById('viewMode_2d').click();
  for (let i = 0; i < 2400; i++) { await W(100); const r = read(); if (r.modal && r.frameVis && r.guide > 0 && !r.card && performance.now() - t0 > 3000) break; }
  await window.__idle(); tick(); on = false;
  return JSON.stringify({ totalMs: Math.round(performance.now() - t0), rows, longs: longs.filter((e) => e.start >= t0 - 5).map((e) => ({ at: Math.round(e.start - t0), dur: e.dur })) }); })()`);
await send('Emulation.setCPUThrottlingRate', { rate: 1 });
if (PROFILE) {
  const p = await send('Profiler.stop');
  const prof = p.result.profile; const byId = new Map(prof.nodes.map((n) => [n.id, n]));
  const key = (n) => { const cf = n.callFrame; return `${cf.functionName || '(anon)'} ${cf.url.split('/').slice(-2).join('/')}:${cf.lineNumber + 1}`; };
  const counts = new Map(); prof.samples.forEach((s, i) => counts.set(s, (counts.get(s) || 0) + (prof.timeDeltas[i] || 0)));
  const self = new Map(); for (const [nid, us] of counts) { const k = key(byId.get(nid)); self.set(k, (self.get(k) || 0) + us); }
  const parent = new Map(); for (const n of prof.nodes) for (const c of (n.children || [])) parent.set(c, n.id);
  const incl = new Map();
  for (const [nid, us] of counts) { const seen = new Set(); let cur = nid; while (cur != null) { const k = key(byId.get(cur)); if (!seen.has(k)) { incl.set(k, (incl.get(k) || 0) + us); seen.add(k); } cur = parent.get(cur); } }
  const fmt = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `${Math.round(us / 1000)}ms ${k}`);
  writeFileSync(path.join(OUT, `${LABEL}-profile.json`), JSON.stringify({ self: fmt(self, 40), inclusive: fmt(incl, 80) }, null, 1));
  console.log('profile self top:\n' + fmt(self, 15).join('\n'));
}
await shot('open');
if (process.env.PROBE_LAYERS === '1') { // the composited layers at the open editor (their sizes x DPR = the GPU tiles to raster)
  let tree = null; const onTree = (e) => { const m = JSON.parse(e.data); if (m.method === 'LayerTree.layerTreeDidChange' && m.params.layers) tree = m.params.layers; };
  ws.addEventListener('message', onTree);
  await send('LayerTree.enable'); await evalJS(`new Promise(r => { document.body.style.outline = '0px solid transparent'; requestAnimationFrame(() => requestAnimationFrame(r)); })`); await sleep(1500);
  const rows = [];
  for (const l of (tree || []).filter((x) => x.drawsContent)) {
    const rr = await send('LayerTree.compositingReasons', { layerId: l.layerId });
    let node = '';
    if (l.backendNodeId) { const d = await send('DOM.describeNode', { backendNodeId: l.backendNodeId }); const n = d.result && d.result.node; node = n ? `${n.localName}${(n.attributes || []).reduce((a, v, i, arr) => (i % 2 === 0 && (v === 'id' || v === 'class') ? a + (v === 'id' ? '#' : '.') + arr[i + 1] : a), '')}` : ''; }
    rows.push({ w: Math.round(l.width), h: Math.round(l.height), node, reasons: (rr.result && rr.result.compositingReasonIds) || [] });
  }
  console.log('layers', JSON.stringify(rows.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 25)));
}
console.log('timeline', timeline);
console.log('errors', JSON.stringify(pageErrors.slice(0, 10)));
writeFileSync(path.join(OUT, `${LABEL}-timeline.json`), JSON.stringify({ label: LABEL, cpu: CPU, vw: VW, vh: VH, state: STATE, setup, timeline: JSON.parse(timeline || '{}'), errors: pageErrors }, null, 1));
process.exit(0);
