// Old female A2 evidence (branch anatomy-old-female): renders cells in the REAL app as built on this branch (bspline_gen_palette.html,
// its three.js preview, material and lights) in a hidden headless Chrome, from the app's TOP view-cube face; saves each
// cell's canvas PNG and its heights. A copy of .evidence/anatomy-redesign/render.mjs (the prototype renders) with its
// serve-time hooks removed. Starts its own serve.py + Chrome, kills only those PIDs.
//   node render.mjs <jobs.json> <outDir>      jobs = [{ name, set: { key: value, ... } }, ...]
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const HTML = 'bspline-frame-builder/b-spline-gen/html';
const PAGE = `${HTML}/bspline_gen_palette.html`;
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [jobsFile, outDir] = process.argv.slice(2);
const jobs = JSON.parse(readFileSync(jobsFile, 'utf8'));
mkdirSync(outDir, { recursive: true });

const PATCH = {}; // the app as built on this branch: no serve-time hooks

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const HTTP = await freePort();
const profile = mkdtempSync(path.join(os.tmpdir(), 'anat-redesign-chrome-'));
const server = spawn('python', [path.join(ROOT, 'tools', 'brick-matrix', 'serve.py'), String(HTTP)], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', 'about:blank'],
{ stdio: 'ignore', windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
let stopped = false;
const killPid = (pid) => { if (pid) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); };
function stop() { if (stopped) return; stopped = true; killPid(chrome.pid); killPid(server.pid); }
process.on('exit', stop);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => { stop(); process.exit(130); });

async function main() {
  let okServe = false;
  for (let i = 0; i < 100 && !okServe; i++) { await sleep(150); try { okServe = (await fetch(`http://127.0.0.1:${HTTP}/${PAGE}`)).ok; } catch {} }
  if (!okServe) throw new Error('server not up');
  let port = null;
  for (let i = 0; i < 150 && !port; i++) { await sleep(100); const f = path.join(profile, 'DevToolsActivePort'); if (existsSync(f)) port = Number(readFileSync(f, 'utf8').split(/\r?\n/)[0]) || null; }
  let wsUrl = null;
  for (let i = 0; i < 100 && !wsUrl; i++) { await sleep(100); try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} }
  const ws = new WebSocket(wsUrl); await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0; const pending = new Map(); const errors = [];
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const i = ++id; const t = setTimeout(() => { pending.delete(i); reject(new Error(`${method}: timeout`)); }, 300000);
    pending.set(i, (m) => { clearTimeout(t); resolve(m); }); ws.send(JSON.stringify({ id: i, method, params }));
  });
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
    if (m.method === 'Fetch.requestPaused') {
      const url = new URL(m.params.request.url); const rel = url.pathname.replace(`/${HTML}/`, '');
      if (PATCH[rel]) send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }, { name: 'Cache-Control', value: 'no-store' }],
        body: Buffer.from(PATCH[rel]).toString('base64') });
      else send('Fetch.continueRequest', { requestId: m.params.requestId });
    }
  });
  const js = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(`page: ${r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text}`);
    return r.result?.result?.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/core/noise/anatomy.js*', requestStage: 'Request' }, { urlPattern: '*/core/terrain.js*', requestStage: 'Request' }] });
  // a seeded Math.random (a fresh start rolls the board from it): every run boots the same board
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);})();' });
  await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1150, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/${PAGE}` });
  const S = `/${HTML}/core/state.js`, PM = `/${HTML}/main/param-manager.js`, EN = `/${HTML}/core/engine.js`;
  let booted = false;
  for (let i = 0; i < 600 && !booted; i++) { await sleep(200); try { booted = await js(`import('${S}').then(m => m.bootRestore.complete)`); } catch {} }
  if (!booted) throw new Error(`app never booted: ${errors.join(' | ')}`);
  const types = await js(`import('/${HTML}/core/noise/anatomy.js').then(m => m.ANATOMY_TYPES.map(t => t.id).join(','))`);
  console.log('anatomy types:', types);
  console.log('editor:', await js(`(async () => { const st = await import('${S}'); const L = (window.svgEditor && window.svgEditor._layers) || []; const nz = (a) => a ? Array.from(a).filter(v => v).length : null; return JSON.stringify({ pk: ['detailDensity','detailStrength','textureSymmetry','textureStrength','edgeMarginIn','smoothIntensity','bandEnabled','peakShape','clustering','density','macroScale','scale','mapZoom','seedType','symOffsetX','plant','shapeFlat'].map(k => k + '=' + JSON.stringify(st.P[k])).join(' '), pre: nz(st.preDelta), post: nz(st.postDelta), shapeLattice: JSON.stringify(st.P.shapeLattice || st.P.lattice || null).slice(0, 200), keys: Object.keys(st.P).filter(k => /lattice|pull|sculpt|warp/i.test(k)).map(k => k + '=' + JSON.stringify(st.P[k]).slice(0, 60)), svgLen: (st.P.editorSvg || '').length, layers: L.map(l => ({ id: l.id, type: l.type, name: l.name, n: (l.paths || l.strokes || []).length })), stl: (st.P.stlLayers || []).length, height: (st.P.heightLayers || []).length }); })()`));
  // frame off (the Frame panel's Delete frame: a fresh start opens on the Hourglass), so the body fills the view
  await js(`(async () => { const st = await import('${S}'), en = await import('${EN}'); const fp = await import('/${HTML}/main/frame-panel.js');
    fp.deleteFrame(); await new Promise(r => setTimeout(r, 3000));
    await en.whenRebuildIdle(); return st.P.frame?.templateId ?? null; })()`).then((t) => console.log('frame after delete:', t));
  // TOP face (view-cube TOP: theta 0, phi 0.001), settled
  await js(`(async () => { const o = window.__preview._orbit; o.animateTo(0, 0.001); for (let k = 0; k < 400; k++) { await new Promise(r => requestAnimationFrame(r)); } return true; })()`);
  const stats = [];
  for (const job of jobs) {
    const t0 = Date.now();
    if (job.view) await js(`(async () => { const o = window.__preview._orbit; o.animateTo(${job.view[0]}, ${job.view[1]}); for (let k = 0; k < 300; k++) { await new Promise(r => requestAnimationFrame(r)); } return true; })()`);
    const set = JSON.stringify(job.set);
    const res = await js(`(async () => {
      const st = await import('${S}'), pm = await import('${PM}'), en = await import('${EN}');
      const g0 = st.lastResultGeneration; const set = ${set};
      const keys = Object.keys(set);
      keys.forEach((k, n) => pm.applyParam(k, set[k], { rebuild: n === keys.length - 1 }));
      for (let k = 0; k < 6000 && st.lastResultGeneration === g0; k++) await new Promise(r => setTimeout(r, 50));
      await en.whenRebuildIdle();
      for (let k = 0; k < 30; k++) await new Promise(r => requestAnimationFrame(r));
      const r = st.lastResult, h = r.baseHeights || r.heights;
      let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
      const b = new Uint8Array(new Float32Array(h).buffer); let s = ''; for (let k = 0; k < b.length; k += 32768) s += String.fromCharCode.apply(null, b.subarray(k, k + 32768));
      const c = document.getElementById('previewCanvas').getBoundingClientRect();
      return { gen: st.lastResultGeneration > g0, nx: r.nx, nz: r.nz, lo, hi, carveZ: st.P.carveZ, h: btoa(s), rect: [c.x, c.y, c.width, c.height],
        P: { anatomy: st.P.anatomy, seed: st.P.seed, anatomyAmount: st.P.anatomyAmount, density: st.P.density, widthIn: st.P.widthIn, heightIn: st.P.heightIn, frame: st.P.frame?.templateId ?? null, terrainFit: st.P.terrainFit, noiseType: st.P.noiseType, symmetry: st.P.symmetry } };
    })()`);
    const [x, y, w, h] = res.rect;
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: w, height: h, scale: 1 } });
    writeFileSync(path.join(outDir, `${job.name}.png`), Buffer.from(shot.result.data, 'base64'));
    writeFileSync(path.join(outDir, `${job.name}.f32`), Buffer.from(res.h, 'base64'));
    delete res.h;
    stats.push({ name: job.name, set: job.set, ...res, ms: Date.now() - t0 });
    console.log(job.name, JSON.stringify({ gen: res.gen, lo: +res.lo.toFixed(3), hi: +res.hi.toFixed(3), P: res.P }), `${Date.now() - t0} ms`);
    if (!res.gen) console.log('  WARNING: no new build for', job.name);
  }
  writeFileSync(path.join(outDir, 'stats.json'), JSON.stringify({ errors, stats }, null, 1));
  if (errors.length) console.log('page errors:', errors.slice(0, 5).join(' | '));
  ws.close();
}
let code = 0;
try { await main(); } catch (e) { console.error(e.message); code = 1; } finally {
  stop(); await sleep(600);
  for (let i = 0; i < 10; i++) { try { rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(300); } }
}
process.exit(code);
