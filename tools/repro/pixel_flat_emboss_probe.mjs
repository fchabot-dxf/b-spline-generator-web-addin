// PIXEL FLAT EMBOSS (Fred 2026-12-29, "not flat embossed"): headless Chrome (hidden) at 1280 x 900 on a board loaded from a
// saved project JSON (read-only: workers.dev is blocked, nothing is saved), a Pixel feature with its own relief (a book-like
// image: a 0.06 in slab, a 0.10 in bar, raised pages 0.12..0.18 in, 0 = transparent around it) added as a NEW patch
// (HEIGHT_NEW_FIELDS: Cover), then Flat emboss (100 % Flat) tapped through setHeightStampFields. Prints, over the points the
// patch paints (and their 8 neighbours too), the base under the relief (final height - painted height - Z offset), the slab's
// top, and the terrain under it; shoots a low side view.
// PLACEMENT (argv 5): 'withSurface' (default) or 'onBack' (below the stack's Back line: carved in the back) -- the back points
// (thickenData.offsetPts z) under the patch are measured too: the back's base under the relief (z + the relief laid there).
//   node tools/repro/pixel_flat_emboss_probe.mjs <project.json> <outDir> <tag> [placement=withSurface] [httpPort=9815] [cdpPort=9816]
// Starts its own tools/brick-matrix/serve.py and Chrome; stops only those two PIDs.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, mkdtempSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../bspline-frame-builder');
const PROJECT = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || 'shots/pixel-flat-emboss'), TAG = process.argv[4] || 'probe';
const PLACEMENT = process.argv[5] || 'withSurface', HTTP = Number(process.argv[6] || 9815), CDP = Number(process.argv[7] || 9816);
mkdirSync(OUT, { recursive: true });
const session = JSON.parse(readFileSync(PROJECT, 'utf8'));
delete session.thumbnail; session.dirty = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(os.tmpdir(), `pixel-flat-emboss-probe-${CDP}.log`), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'pixel-flat-emboss-probe-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--window-size=1280,900', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = JSON.stringify(r.result.exceptionDetails).slice(0, 600); console.log('EVAL', d); return `EVAL ERROR ${d}`; } return r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); console.log('shot', path.join(OUT, name)); };
for (let k = 0; k < 60 && !ws; k++) { try { const p = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); } } catch (_) { /* booting */ } await sleep(500); }
ws.addEventListener('message', (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description || '').split('\n')[0]); else if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); });
try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  const APP = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HTTP}`, storageTypes: 'all' });
  const inj = await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { if (!sessionStorage.getItem('__pfe')) { sessionStorage.setItem('__pfe', '1'); localStorage.setItem('splineGenLastSession', ${JSON.stringify(JSON.stringify(session))}); } } catch (e) {}` });
  await send('Page.navigate', { url: APP });
  for (let k = 0; k < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); k++) await sleep(500);
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: inj.result.identifier });
  const settled = () => ev(`(async()=>{ const m=await import('./core/state.js'); let last='', same=0; for (let i=0;i<240;i++){ await new Promise(r=>setTimeout(r,500));
    const h=m.lastResult?.heights; const k=h ? m.lastResultGeneration + ':' + h[Math.floor(h.length/2)] + ':' + h[Math.floor(h.length/3)] : 'none'; if (k===last){ if(++same>=4) return k; } else { same=0; last=k; } } return last; })()`);
  await settled();
  console.log('board', await ev(`(async()=>{ const { P } = await import('./core/state.js'); return JSON.stringify({ W: P.widthIn, H: P.heightIn, fit: P.terrainFit, carveZ: P.carveZ, noise: P.noiseType, tex: P.textureStrength, back: P.backMode, spacing: P.spacing, bricks: !!P.brickSettings, heightLayers: (P.heightLayers||[]).length }); })()`));
  // the Pixel: a NEW patch (HEIGHT_NEW_FIELDS), one image layer of the book relief, 2.8 x 2.6 in a little above the centre
  const PIX = JSON.parse(await ev(`(async()=>{ const st = await import('./core/state.js'); const R = await import('./core/height/raster.js');
    const HL = await import('./core/height/layer.js'); const HP = await import('./main/height-panel.js');
    const w = 2.8, h = 2.6, cols = Math.round(w * 100), rows = Math.round(h * 100), d = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const u = -w / 2 + (c + 0.5) / 100, v = -h / 2 + (r + 0.5) / 100;
      let z = 0; if (Math.abs(u) < 1.3 && Math.abs(v) < 1.2) z = 0.06;                       // the slab
      if (Math.abs(u) < 1.15 && v > -0.45 && v < 1.05) z = 0.12 + 0.06 * Math.abs(Math.sin(u * Math.PI / 2.3)); // the pages
      if (Math.abs(u) < 1.0 && v > -1.05 && v < -0.75) z = 0.10;                            // the bar
      d[r * cols + c] = z; }
    const raster = await R.encodeRaster(d, cols, rows);
    const rec = { ...HL.normaliseHeightLayer({}), ...HL.HEIGHT_NEW_FIELDS, id: 'hpprobe1', name: 'Book', sizeIn: { w, h }, position: { x: 0, y: 0.4 }, placement: ${JSON.stringify(PLACEMENT)}, raster };
    st.P.heightLayers = [...(st.P.heightLayers || []), rec];
    HP.setHeightStampFields(rec.id, { surfaceFlat: 1, surfaceTexture: 0 }); // Flat emboss (SEAT_CHIPS 'flat' from a new patch's 0 / 0)
    return JSON.stringify({ id: rec.id, w, h }); })()`));
  console.log('pixel', JSON.stringify(PIX));
  await settled();
  const probe = await ev(`(async()=>{ const { P, lastResult: r } = await import('./core/state.js'); const R = await import('./core/engine/rebuild.js');
    const passes = R._collectStampPasses(r.nx, r.nz); const p = passes.find((q) => q.id === 'height:hpprobe1'); const h = r.heights, c = r.cleanHeights, nx = r.nx, n = h.length;
    if (!p) return JSON.stringify({ err: 'no pass', kinds: passes.map((q) => q.kind + ':' + q.id) });
    const body = p.mask.body, st = p.mask.isStamped; const ks = [];
    for (let k = nx; k < n - nx; k++) { const i = k % nx; if (i < 1 || i >= nx - 1) continue; let ok = true; for (const dd of [-nx - 1, -nx, -nx + 1, -1, 0, 1, nx - 1, nx, nx + 1]) if (!st[k + dd]) { ok = false; break; } if (ok) ks.push(k); }
    const stat = (xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return { n: xs.length, min: +Math.min(...xs).toFixed(4), max: +Math.max(...xs).toFixed(4), std: +Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length).toFixed(4) }; };
    const z = p.zOffset || 0;
    const slab = ks.filter((k) => Math.abs(body[k] - 0.06) < 0.002);
    // the back points (board coordinates: an onBack pass is drawn as the back is seen, mirrored side to side)
    const pts = r.thickenData && r.thickenData.offsetPts; const back = p.placement === 'onBack';
    const mir = (k) => { const i = k % nx, j = (k - i) / nx; return j * nx + (nx - 1 - i); };
    const backBase = pts && back ? stat(ks.map((k) => pts[mir(k) * 3 + 2] + body[k] + z)) : null;
    const backSlab = pts && back ? stat(slab.map((k) => pts[mir(k) * 3 + 2])) : null;
    const backUnder = pts && back ? stat(ks.map((k) => pts[mir(k) * 3 + 2])) : null;
    return JSON.stringify({ backBase, backSlab, backUnder, fields: [p.surfaceFlat, p.surfaceTexture, p.blend, p.cover, p.placement, p.strength], base: stat(ks.map((k) => h[k] - body[k] - z)), slabTop: stat(slab.map((k) => h[k])), terrain: stat(ks.map((k) => c[k])),
      passes: passes.map((q) => q.kind + ':' + q.id + ':' + (q.placement || '')) }); })()`);
  console.log(TAG, probe);
  writeFileSync(path.join(OUT, `${TAG}.json`), probe);
  // a low side view along the board's x axis, looking at the patch
  const frame = (el, az, r) => ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
    o._targetOrb.q.setFromEuler(new T.Euler(${el}, 0, ${az}, 'ZXY')); o._targetOrb.r = ${r}; o._targetOrb.target.set(0, 0.4, 0.4);
    o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
    p._camera.position.addVectors(o._orb.target, new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q)); p._camera.quaternion.copy(o._orb.q);
    if (typeof p.updateFrustum === 'function') p.updateFrustum(); else if (typeof o.updateFrustum === 'function') o.updateFrustum();
    p._needsRender = true; await new Promise((r) => setTimeout(r, 700)); return 'framed'; })()`);
  await frame(1.42, 0, 7); await shot(`${TAG}-side.png`);
  await frame(1.0, 0.5, 7.5); await shot(`${TAG}-oblique.png`);
  if (PLACEMENT === 'onBack') { await frame(1.72, 0, 7); await shot(`${TAG}-back-side.png`); await frame(2.2, 0.5, 7.5); await shot(`${TAG}-back-oblique.png`); }
  console.log('exceptions', JSON.stringify(errors.slice(0, 8)));
} finally { stop(); }
setTimeout(() => process.exit(0), 500);
