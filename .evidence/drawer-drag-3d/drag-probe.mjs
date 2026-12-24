// drag-probe.mjs <servedRoot(bspline-frame-builder)> <label> <outDir> [httpPort] [cdpPort]
// Real CDP drag on the main-app #resizer; samples the 3D canvas's drawing buffer at the END of every frame (after all
// rAF callbacks, i.e. what the frame presents) + rAF intervals; mid-drag screenshots. Phone 390x844 touch + 1280x800 mouse.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [ROOT, LABEL, OUT, HTTPP = '8997', CDPP = '9597'] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SERVE = 'D:/APPS/b-spline-generator-web-addin-wt/drawer-drag-3d/tools/brick-matrix/serve.py';
const server = spawn('python', [SERVE, HTTPP], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), `drag-probe-${CDPP}-`));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDPP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
const kill = () => { try { spawn('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} try { spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} };
process.on('exit', kill);

let wsUrl = null;
for (let i = 0; i < 100 && !wsUrl; i++) { await sleep(200); try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDPP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let window_rec = false; let id = 0; const pending = new Map(); const errs = [];
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); });
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;

// seeded Math.random (fresh-start boards are random) + an end-of-frame hook: rAF callbacks run through one native rAF
// per frame IN REGISTRATION ORDER (callbacks registered during the flush go to the next frame, as natively), then the
// sampler reads the WebGL drawing buffer -- what this frame presents.
const PRE = `(() => {
  let s = 12345; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const nativeRaf = window.requestAnimationFrame.bind(window), nativeCancel = window.cancelAnimationFrame.bind(window);
  let q = new Map(), nextId = 1, scheduled = false;
  const flush = (ts) => { scheduled = false; const run = q; q = new Map(); for (const cb of run.values()) { try { cb(ts); } catch (e) { setTimeout(() => { throw e; }); } } if (window.__endOfFrame) window.__endOfFrame(ts); if (window.__endOfFrame && !scheduled) { scheduled = true; nativeRaf(flush); } };
  window.requestAnimationFrame = (cb) => { const i = nextId++; q.set(i, cb); if (!scheduled) { scheduled = true; nativeRaf(flush); } return i; };
  window.cancelAnimationFrame = (i) => { q.delete(i); };
})();`;

async function run(mode) {
  const phone = mode === 'phone';
  const W = phone ? 390 : 1280, H = phone ? 844 : 800;
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
  await send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: phone ? 5 : 0 });
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTPP}/b-spline-gen/html/bspline_gen_palette.html?probe=${mode}` });
  for (let i = 0; i < 300; i++) { await sleep(200); if (await js(`!!(window.__preview && document.getElementById('previewCanvas').classList.contains('ready'))`)) break; }
  await sleep(2500);
  await js(`document.querySelectorAll('.loading-card, .splash').forEach(e => e.remove()); true`);
  const geo = await js(`(() => { const r = document.getElementById('resizer').getBoundingClientRect(); const c = document.getElementById('previewCanvas').getBoundingClientRect(); return { r: [r.x, r.y, r.width, r.height], c: [c.x, c.y, c.width, c.height] }; })()`);
  // in-page sampler
  await js(`(() => {
    const gl = document.getElementById('previewCanvas'); const t = document.createElement('canvas'); t.width = 48; t.height = 48; const x = t.getContext('2d', { willReadFrequently: true });
    window.__samples = []; let last = 0; let draws = 0, sets = 0, screenLit = null;
    const R = window.__preview._renderer; const r0 = R.render.bind(R), s0 = R.setSize.bind(R);
    R.render = (...a) => { draws++; return r0(...a); }; R.setSize = (...a) => { sets++; return s0(...a); };
    window.__endOfFrame = (ts) => {
      x.clearRect(0, 0, 48, 48); x.drawImage(gl, 0, 0, 48, 48); const d = x.getImageData(0, 0, 48, 48).data;
      let nb = 0; for (let k = 0; k < d.length; k += 4) if (d[k] + d[k + 1] + d[k + 2] > 30) nb++;
      const c = ((24 * 48) + 24) * 4; const lit = nb / (48 * 48);
      // a canvas nobody touched this frame keeps showing what it presented last; a touched one presents its buffer now
      const touched = draws + sets > 0; if (touched) screenLit = lit; // before the first touched frame the screen is unknown (null, left out)
      window.__samples.push({ t: +ts.toFixed(1), dt: last ? +(ts - last).toFixed(1) : 0, nonBlack: screenLit === null ? null : +screenLit.toFixed(3), bufLit: +lit.toFixed(3), draws, sets, centre: [d[c], d[c + 1], d[c + 2]], buf: [gl.width, gl.height], css: Math.round(gl.getBoundingClientRect().height) });
      last = ts; draws = 0; sets = 0;
    };
    return true; })()`);
  await sleep(300);
  const x0 = phone ? geo.r[0] + geo.r[2] / 2 : geo.r[0] + geo.r[2] / 2, y0 = geo.r[1] + geo.r[3] / 2;
  const axis = phone ? 'y' : 'x';
  const steps = 40, delta = phone ? 6 : -6; // phone: drag the divider DOWN (preview grows); desktop: sidebar resize
  frames.length = 0;
  await send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await sleep(300);
  await js(`window.__samples.length = 0; window.__dragging = true; true`);
  window_rec = true;
  const pt = (k) => ({ x: axis === 'x' ? x0 + delta * k : x0, y: axis === 'y' ? y0 + delta * k : y0 });
  if (phone) await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...pt(0), id: 1 }] });
  else { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...pt(0) }); await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...pt(0), button: 'left', clickCount: 1 }); }
  const shots = [];
  for (let k = 1; k <= steps; k++) {
    if (phone) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...pt(k), id: 1 }] });
    else await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...pt(k), button: 'left', buttons: 1 });
    await sleep(16);
  }
  const drag = await js(`window.__samples.slice()`);
  window_rec = false;
  await send('Page.stopScreencast');
  if (phone) await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  else await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...pt(steps), button: 'left', clickCount: 1 });
  await sleep(500);
  const after = await js(`window.__samples.slice(-5)`);
  await js(`window.__endOfFrame = null; true`);
  // decode the screencast frames (after the drag, so decoding never loads the measured frames): the 3D canvas box's lit fraction
  const cast = [];
  for (const f of frames) {
    const v = await js(`(async () => { const b = await (await fetch('data:image/png;base64,${f.data}')).blob(); const bm = await createImageBitmap(b);
      const c = document.createElement('canvas'); c.width = 48; c.height = 48; const x = c.getContext('2d');
      const sx = bm.width / ${W}; const box = ${JSON.stringify(geo.c)};
      x.drawImage(bm, box[0] * sx + 4, box[1] * sx + 4, box[2] * sx - 8, Math.min(box[3], ${H} - box[1]) * sx - 8, 0, 0, 48, 48);
      const d = x.getImageData(0, 0, 48, 48).data; let nb = 0; for (let k = 0; k < d.length; k += 4) if (d[k] + d[k + 1] + d[k + 2] > 30) nb++; return +(nb / 2304).toFixed(3); })()`);
    cast.push(v);
  }
  const darkCast = frames.map((f, i) => ({ i, lit: cast[i] })).filter((o) => o.lit < 0.5);
  if (darkCast.length) writeFileSync(path.join(OUT, `${LABEL}-${mode}-screencast-darkest.png`), Buffer.from(frames[darkCast.sort((a, b) => a.lit - b.lit)[0].i].data, 'base64'));
  const file = path.join(OUT, `${LABEL}-${mode}-mid-drag.png`);
  if (frames.length) writeFileSync(file, Buffer.from(frames[Math.floor(frames.length / 2)].data, 'base64'));
  const known = drag.filter((s) => s.nonBlack !== null); const nbs = known.map((s) => s.nonBlack), dts = drag.map((s) => s.dt).filter((d) => d > 0);
  const black = known.filter((s) => s.nonBlack < 0.05).length;
  const sorted = [...dts].sort((a, b) => a - b);
  return { mode, geo, frames: known.length, blackFrames: black, minNonBlack: Math.min(...nbs), meanNonBlack: +(nbs.reduce((a, b) => a + b, 0) / nbs.length).toFixed(3),
    dtMedian: sorted[Math.floor(sorted.length / 2)], dtP95: sorted[Math.floor(sorted.length * 0.95)], dtMax: sorted[sorted.length - 1], settled: after, shot: file, screencast: { frames: cast.length, dark: cast.filter((v) => v < 0.5).length, lit: cast }, samples: drag };
}

await send('Page.enable'); await send('Page.addScriptToEvaluateOnNewDocument', { source: PRE });
const frames = [];
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Page.screencastFrame') { if (window_rec) frames.push({ data: m.params.data, ts: m.params.metadata.timestamp, meta: m.params.metadata }); send('Page.screencastFrameAck', { sessionId: m.params.sessionId }); } });
const res = { label: LABEL, phone: await run('phone'), desktop: await run('desktop'), errs };
writeFileSync(path.join(OUT, `${LABEL}-samples.json`), JSON.stringify(res, null, 1));
for (const m of ['phone', 'desktop']) { const r = res[m]; console.log(`${LABEL} ${m}: frames ${r.frames}, black(<5% lit) ${r.blackFrames}, minLit ${r.minNonBlack}, meanLit ${r.meanNonBlack}, rAF dt median ${r.dtMedian} p95 ${r.dtP95} max ${r.dtMax}, settled lit ${r.settled.map((s) => s.nonBlack).join(',')}; screencast frames ${r.screencast.frames}, dark(<50% lit box) ${r.screencast.dark}`); }
console.log('errors', errs.length, errs.slice(0, 3));
ws.close(); kill(); await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(0);
