// FRED'S PIXEL (Fred 2026-12-29, his saved board) -- a copy of pixel_flat_emboss_probe.mjs measuring an EXISTING record.
// PIXEL FLAT EMBOSS (Fred 2026-12-29, "not flat embossed"): headless Chrome (hidden) at 1280 x 900 on a board loaded from a
// saved project JSON (read-only: workers.dev is blocked, nothing is saved), a Pixel feature with its own relief (a book-like
// image: a 0.06 in slab, a 0.10 in bar, raised pages 0.12..0.18 in, 0 = transparent around it) added as a NEW patch
// (HEIGHT_NEW_FIELDS: Cover), then Flat emboss (100 % Flat) tapped through setHeightStampFields. Prints, over the points the
// patch paints (and their 8 neighbours too), the base under the relief (final height - painted height - Z offset), the slab's
// top, and the terrain under it; shoots a low side view.
// PLACEMENT (argv 5): 'withSurface' (default) or 'onBack' (below the stack's Back line: carved in the back) -- the back points
// (thickenData.offsetPts z) under the patch are measured too: the back's base under the relief (z + the relief laid there).
//   node tools/repro/pixel_flat_emboss_probe.mjs <project.json> <outDir> <tag> <recordId>  (env PFE_SET_FLAT=1: then at Flat emboss too) [httpPort=9815] [cdpPort=9816]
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
  // Fred's own Pixel features (argv 5 = the record id to measure, e.g. his TV): as saved, then at Flat emboss (written in the page only:
  // workers.dev is blocked, nothing is saved)
  const RID = PLACEMENT; // (argv 5 here: the record id)
  const measure = (tag) => ev(`(async()=>{ const { P, lastResult: r } = await import('./core/state.js'); const R = await import('./core/engine/rebuild.js');
    const passes = R._collectStampPasses(r.nx, r.nz); const p = passes.find((q) => q.id === 'height:${RID}'); const h = r.heights, c = r.cleanHeights, nx = r.nx, n = h.length;
    if (!p) return JSON.stringify({ err: 'no pass', kinds: passes.map((q) => q.kind + ':' + q.id) });
    const body = p.mask.body, st = p.mask.isStamped; const ks = [];
    for (let k = nx; k < n - nx; k++) { const i = k % nx; if (i < 1 || i >= nx - 1) continue; let ok = true; for (const dd of [-nx - 1, -nx, -nx + 1, -1, 0, 1, nx - 1, nx, nx + 1]) if (!st[k + dd]) { ok = false; break; } if (ok) ks.push(k); }
    const stat = (xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return { n: xs.length, mean: +m.toFixed(4), min: +Math.min(...xs).toFixed(4), max: +Math.max(...xs).toFixed(4), std: +Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length).toFixed(4) }; };
    // the screen face: the most common painted height (+/- 0.006 in), inner points only
    const hist = new Map(); for (const k of ks) { const q = Math.round(body[k] / 0.004); hist.set(q, (hist.get(q) || 0) + 1); }
    const mode = [...hist.entries()].sort((a, b) => b[1] - a[1])[0][0] * 0.004; const face = ks.filter((k) => Math.abs(body[k] - mode) <= 0.006);
    const z = p.zOffset || 0; const rec = P.heightLayers.find((x) => x.id === '${RID}');
    return JSON.stringify({ tag: ${JSON.stringify(tag)}, fields: { surfaceFlat: p.surfaceFlat, surfaceTexture: p.surfaceTexture, blend: p.blend, placement: p.placement, softness: rec.softness, strength: p.strength, zOffset: z },
      base: stat(ks.map((k) => h[k] - body[k] - z)), faceTop: stat(face.map((k) => h[k])), faceRaster: stat(face.map((k) => body[k])), terrain: stat(ks.map((k) => c[k])),
      faceTerrain: stat(face.map((k) => c[k])), passes: passes.map((q) => q.kind + ':' + q.id + ':' + (q.placement || '') + ':' + q.surfaceFlat) }); })()`);
  const frame = (el, az, r, tx, ty) => ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
    o._targetOrb.q.setFromEuler(new T.Euler(${el}, 0, ${az}, 'ZXY')); o._targetOrb.r = ${r}; o._targetOrb.target.set(${tx}, ${ty}, 0.4);
    o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
    p._camera.position.addVectors(o._orb.target, new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q)); p._camera.quaternion.copy(o._orb.q);
    if (typeof p.updateFrustum === 'function') p.updateFrustum(); else if (typeof o.updateFrustum === 'function') o.updateFrustum();
    p._needsRender = true; await new Promise((r) => setTimeout(r, 700)); return 'framed'; })()`);
  const pos = JSON.parse(await ev(`(async()=>{ const { P } = await import('./core/state.js'); const r = P.heightLayers.find((x) => x.id === '${RID}'); return JSON.stringify(r ? r.position : null); })()`)) || { x: 0, y: 0 };
  const shots = async (tag) => { await frame(1.45, 0, 4.5, pos.x, pos.y); await shot(`${tag}-side.png`); await frame(1.05, 0.45, 5, pos.x, pos.y); await shot(`${tag}-oblique.png`); };
  const out = {};
  out.saved = JSON.parse(await measure('saved')); console.log('saved', JSON.stringify(out.saved)); await shots(`${TAG}-as-saved`);
  if (process.env.PFE_SET_FLAT) {
    await ev(`(async()=>{ const HP = await import('./main/height-panel.js'); HP.setHeightStampFields('${RID}', { surfaceFlat: 1, surfaceTexture: 0 }); return 1; })()`);
    await settled();
    out.flat = JSON.parse(await measure('flat')); console.log('flat', JSON.stringify(out.flat)); await shots(`${TAG}-at-flat`);
  }
  writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify(out, null, 1));
  console.log('exceptions', JSON.stringify(errors.slice(0, 8)));
} finally { stop(); }
setTimeout(() => process.exit(0), 500);
