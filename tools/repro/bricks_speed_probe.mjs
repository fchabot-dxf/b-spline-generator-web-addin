// Bricks speed (Fred 2026-12-28, "start speed"): the stage profile + heights hash of the brick edits on a phone rig.
// Headless Chrome, 390x844, coarse pointer, REAL CDP touch for the timed taps, CPU x4 for each timed action only; a fresh
// board (storage cleared, Math.random seeded) so every run times the same board. Each case prints its total busy time
// (the last long task's end after the action), when the loading card first showed, the blind ms before it, the in-page
// stage sums (core/perf-stage.js measures, globalThis.__bsplinePerf) and the FNV hash of the built heights
// (lastResult.heights) -- the pin a speed-up must keep identical.
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
// Usage: node tools/repro/bricks_speed_probe.mjs <outdir> <http port> <cdp port> [tag] [cpu=4] [WxH=390x844]
// AGENTS.md section 4 (a timing probe is a heavy run): it waits while the gate (or DDCS's) runs or free RAM is low, takes
// the shared CPU lock itself (tools/cpu-lock.mjs; a no-op under heavy-run.sh/.ps1 or the gate) and leaves the probe
// marker ~/.bspline-status/probes/<PROBE_SEAT, default bricks-speed> the gate waits on -- removed on exit / signals.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { takeCpuLock } from '../cpu-lock.mjs';
import { heavyRunVerdictNow } from '../heavy-run-guard.mjs';
import path from 'node:path';
import os from 'node:os';
import { touchSeq } from '../brick-matrix/touch.mjs';
import { blame, PROF_MARK } from '../brick-matrix/blame.mjs';
// PROBE_PROFILE=<regex>: those cases run under the CPU profiler and print the app code before their card (blame.mjs)
const PROF = process.env.PROBE_PROFILE ? new RegExp(process.env.PROBE_PROFILE, 'i') : null;

const OUT = path.resolve(process.argv[2] || 'bricks-speed-out'), HP = process.argv[3] || '8961', CDP = Number(process.argv[4] || 9561);
const TAG = process.argv[5] || 'run', CPU = Number(process.argv[6] || 4);
const [VW, VH] = (process.argv[7] || '390x844').split('x').map(Number), MOBILE = VW < 600;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `bricks-speed-chrome-${CDP}`);
for (let v = heavyRunVerdictNow(); !v.ok; v = heavyRunVerdictNow()) { console.log(`waiting: ${v.why}`); await new Promise((r) => setTimeout(r, 30000)); }
await takeCpuLock(`bricks speed probe ${TAG}`, 6);
const MARKER = path.join(os.homedir(), '.bspline-status', 'probes', process.env.PROBE_SEAT || 'bricks-speed');
mkdirSync(path.dirname(MARKER), { recursive: true });
writeFileSync(MARKER, `bricks speed timing probe ${TAG} pid ${process.pid} ${new Date().toISOString()}\n`);
process.on('exit', () => { try { rmSync(MARKER, { force: true }); } catch {} });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => process.exit(130));
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${VW},${VH}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { process.kill(chrome.pid); } catch {} }); // our own Chrome only, by its pid
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const jsJSON = async (e) => JSON.parse(await js(e));
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${TAG}_${n}.png`, Buffer.from(r.result.data, 'base64')); };
const touch = (points, stepMs = 30) => touchSeq({ send, sleep }, points, stepMs);
const centreOf = (sel) => jsJSON(`JSON.stringify((() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null;
  e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return r.width && r.height ? [r.left + r.width / 2, r.top + r.height / 2] : null; })())`);
const tap = async (sel) => { const c = await centreOf(sel); if (!c) return false; await touch([c]); return true; };

await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
// the blind group's fresh page (tools/brick-matrix/groups/blind.mjs FRESH_SEEDED) + the stage timings on
await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); } catch (e) {}
  globalThis.__bsplinePerf = true;
  (() => { let a = 0x2f6b9d1; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();` });
await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: MOBILE });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
if (MOBILE) await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] });
await send('Page.navigate', { url: URL });
for (let i = 0; i < 90; i++) { await sleep(1000); if (await js(`!!document.getElementById('viewMode_2d') && !document.getElementById('app-splash-name')?.offsetParent`).catch(() => false)) break; }
for (let i = 0; i < 180; i++) { const d = await js(`import('./core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : null), () => 'x')`); if (d === true || d === null) break; await sleep(500); }
await sleep(3000);

// recorders: long tasks + the card's first visible frame (blind.mjs RECORDERS)
await js(`(() => { const el = () => document.getElementById('loading-stage'); window.__vis = () => { const e = el(); return !!e && !e.hidden && e.getClientRects().length > 0; };
  window.__long = []; window.__shown = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push({ start: e.startTime, dur: e.duration }); }).observe({ entryTypes: ['longtask'] });
  { let was = false; const tick = () => { const v = window.__vis(); if (v && !was) window.__shown.push(performance.now()); was = v; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  return 1; })()`);
// settled: 1200 ms with no long task since the action, no card, the rebuild idle; -> the case's numbers
const SETTLE = (t0) => `(async () => { const W = (ms) => new Promise((r) => setTimeout(r, ms)); const R = await import('./core/engine/rebuild.js'); const S = await import('./core/state.js');
  const t1 = performance.now(), tEnd = t1 + 60000;
  for (;;) { await W(100); const last = window.__long.filter((e) => e.start >= ${t0} - 5).reduce((m, e) => Math.max(m, e.start + e.dur), t1);
    const idle = await Promise.race([R.whenRebuildIdle().then(() => true), W(0).then(() => false)]);
    if ((performance.now() - last >= 1200 && !window.__vis() && idle) || performance.now() > tEnd) break; }
  const tasks = window.__long.filter((e) => e.start >= ${t0} - 5), shown = window.__shown.find((t) => t >= ${t0} - 5), cut = shown ?? Infinity;
  const ms = performance.getEntriesByType('measure').filter((m) => m.startTime >= ${t0} - 5);
  const stages = {}; for (const m of ms) { const s = stages[m.name] || (stages[m.name] = { n: 0, ms: 0 }); s.n++; s.ms += m.duration; }
  for (const s of Object.values(stages)) s.ms = Math.round(s.ms);
  const h = S.lastResult && S.lastResult.heights; let hash = 'none';
  if (h) { const u = new Uint32Array(h.buffer, h.byteOffset, h.length); let x = 0x811c9dc5; for (let i = 0; i < u.length; i++) { x ^= u[i]; x = Math.imul(x, 0x01000193); } hash = (x >>> 0).toString(16).padStart(8, '0') + '/' + S.lastResult.nx + 'x' + S.lastResult.nz; }
  const end = Math.max(tasks.reduce((e, t) => Math.max(e, t.start + t.dur), ${t0}), ms.reduce((e, m) => Math.max(e, m.startTime + m.duration), ${t0}));
  return JSON.stringify({ totalMs: Math.round(end - ${t0}), cardMs: shown == null ? null : Math.round(shown - ${t0}),
    blindMs: Math.round(tasks.reduce((s, e) => s + Math.max(0, Math.min(e.start + e.dur, cut) - e.start), 0)),
    longestMs: Math.round(tasks.reduce((m, e) => Math.max(m, e.dur), 0)), stages, hash, gen: S.lastResultGeneration }); })()`;

const results = [];
async function timed(name, act) {
  await sleep(1500);
  await send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const prof = !!PROF && PROF.test(name);
  let markT = null;
  if (prof) { await js(PROF_MARK); await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 }); await send('Profiler.start'); markT = await js('window.__profMark()'); }
  const t0 = await js('performance.now()');
  let did;
  try { did = await act(); } catch (e) { did = String(e); }
  const m = await jsJSON(SETTLE(t0));
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });
  if (prof) {
    const p = (await send('Profiler.stop')).result?.profile;
    if (p) for (const b of blame(p, [['before card', t0, t0 + (m.cardMs ?? m.totalMs)], ['after card', t0 + (m.cardMs ?? m.totalMs), t0 + m.totalMs]], markT, 5)) console.log(`   PROFILE ${name} ${b.w}: ${b.top.map(([ms, c]) => ms + 'ms ' + c).join('\n        ')}`);
  }
  m.name = name; m.did = did;
  results.push(m);
  const st = Object.entries(m.stages).sort((a, b) => b[1].ms - a[1].ms).map(([k, v]) => `${k}=${v.ms}${v.n > 1 ? `(x${v.n})` : ''}`).join(' ');
  console.log(`CASE ${name.padEnd(22)} did=${did} total=${m.totalMs} card=${m.cardMs} blind=${m.blindMs} longest=${m.longestMs} hash=${m.hash}\n     ${st}`);
  return m;
}
const openSidebar = async (tab) => {
  if (!(await js(`!!document.getElementById('sidebarTab_${tab}')?.closest('.sidebar-branch')?.classList.contains('open')`))) await tap('#sidebarTab_' + tab);
  await sleep(800);
};
const setField = (fid, v) => js(`(() => { const e = document.getElementById(${JSON.stringify(fid)}); if (!e) return 'missing'; e.value = String(${JSON.stringify(v)});
  e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`);
const unfold = (g) => js(`(async()=>{ const h=document.querySelector('[data-card-group-toggle="${g}"]'); if (!h) return 'missing'; if (h.getAttribute('aria-expanded')!=='true') { h.click(); await new Promise(r=>setTimeout(r,400)); } return 'ok'; })()`);

// ---- the cases, in order, each on the board the one before left (Full: every Bricks control in the page)
await js(`(async()=>{ document.getElementById('uiTierFull')?.click(); await new Promise(r=>setTimeout(r,800)); return document.body.dataset.uiTier; })()`);
await openSidebar('layers');
await tap('#layerStackAddBtn'); await sleep(900);
await timed('fresh + Bricks', () => tap('#layerStackAdd_brick'));
await shot('1-fresh-bricks');
// the main app's Bricks card, the Wall layer's block (the Bricks regroup, owner 2026-12-28: the set and the colours are picked
// in each layer's block; the blind matrix group's rows 'Wall card: brick type' / 'brick colour from the mosaic')
await js(`(()=>{ const e=document.getElementById('layerCardName_bricks'); if(e) e.click(); return 1; })()`); await sleep(1500);
const wallRow = await js(`(()=>{ const l=(window.svgEditor?._layers||[]).find((x)=>x && x.brickKind==='wall'); return l ? 'layerCardSub_bricks__' + String(l.id).replace(/[^A-Za-z0-9_-]/g, '_') : ''; })()`);
console.log('wall row', wallRow, wallRow ? await tap('#' + wallRow) : false); await sleep(1500);
// the mosaic opens before the clock starts (opening it is not the pick); the timed act is the cell tap
const openMosaic = async () => { const ok = await tap('#brickColour_field'); await sleep(800); return ok; };
await timed('brick set Grey brick', () => tap('#brickSet_4'));
console.log('mosaic', await openMosaic());
await timed('brick colour (mosaic)', () => tap('.color-mosaic-cell:nth-child(5)'));
console.log('mosaic', await openMosaic());
await timed('brick colour same', () => tap('.color-mosaic-cell:nth-child(5)'));
await timed('Wear 0.03', () => setField('brickWearIn', 0.03));
await timed('Height 0.25', () => setField('brickReliefHeight', 0.25));
await shot('2-after-taps');
// the editor: a Grout cut stroke on the Wall
await js(`(async () => { document.getElementById('viewMode_2d').click(); for (let i = 0; i < 80 && !window.svgEditor?._sketchLayer; i++) await new Promise((r) => setTimeout(r, 250)); return 1; })()`);
await sleep(3000);
await js(`(async () => { const L = await import('./main/layer-stack.js'); const it = L.editorTreeItems ? L.editorTreeItems().find((i) => i.key === 'bricks') : null;
  const row = document.getElementById('edStackRow_bricks'); if (row) row.click(); await new Promise((r) => setTimeout(r, 1200)); return 1; })()`);
const gc = await js(`(()=>{ const b=document.getElementById('brickTool_groutCut'); if(!b) return 'missing'; b.click(); return 'ok'; })()`);
console.log('grout cut tool', gc); await sleep(1200);
await shot('3-editor-groutcut');
const strokePts = await jsJSON(`JSON.stringify((() => { const ed = window.svgEditor, m = ed._sketchLayer.node.getScreenCTM(); const P = [[0.3, 0.2], [0.7, 0.75]].map(([fx, fy]) => [ed._mW * fx, ed._mH * fy]);
  const out = []; for (let k = 0; k <= 12; k++) { const x = P[0][0] + (P[1][0] - P[0][0]) * k / 12, y = P[0][1] + (P[1][1] - P[0][1]) * k / 12; out.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]); } return out; })())`);
await timed('Grout cut stroke', async () => { await touch(strokePts); return 'ok'; });
await shot('4-after-cut');
await timed('Apply (3D) after cut', () => tap('#editorApply'));
await shot('5-after-apply');

writeFileSync(`${OUT}/${TAG}.json`, JSON.stringify({ results, errors }, null, 1));
console.log('errors', errors.length, errors.slice(0, 5));
ws.close();
try { process.kill(chrome.pid); } catch {}
process.exit(0);
