// PIXEL TEXT INTO THE SELECTED FEATURE (owner 2026-12-29: "In my head, I create a feature and select it to add the text into it").
// Headless Chrome (hidden) on a board loaded from a saved project JSON (read-only: workers.dev is blocked, nothing is saved):
//  1. at 390 x 844 (phone): the sidebar card of record argv 5 (e.g. Fred's TV) -- its head must read "Feature · <its name>";
//  2. at 1280 x 900: a NEW Pixel feature (newHeightPatch, the '+ Pixel' path), Flat emboss (100 %), then a Pixel Text placed with it
//     selected: counts the features before / after, measures the text face's top (std) at Flat and again at Smooth, shoots both.
//   node tools/repro/pixel_text_into_probe.mjs <project.json> <outDir> <tag> <recordId> [httpPort=9815] [cdpPort=9816]
// Starts its own tools/brick-matrix/serve.py and Chrome; stops only those two PIDs.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, mkdtempSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../bspline-frame-builder');
const PROJECT = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || 'shots/pixel-flat-emboss'), TAG = process.argv[4] || 'probe';
const RID = process.argv[5], HTTP = Number(process.argv[6] || 9815), CDP = Number(process.argv[7] || 9816);
mkdirSync(OUT, { recursive: true });
const session = JSON.parse(readFileSync(PROJECT, 'utf8'));
delete session.thumbnail; session.dirty = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(os.tmpdir(), `pixel-text-into-probe-${CDP}.log`), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'pixel-text-into-probe-'));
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
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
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
  const out = {};
  // 1. the card head at 390 px
  out.card = JSON.parse(await ev(`(async()=>{ const L = await import('./main/layer-stack.js'); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const tab = [...document.querySelectorAll('button')].find((b) => b.offsetParent && /^Features/.test(b.textContent.trim())); if (tab) { tab.click(); await wait(600); }
    const row = [...document.querySelectorAll('[data-stack-key="height:${RID}"] .layer-card-name')].find((x) => x.offsetParent);
    if (row) row.click(); else L.openLayerStackItem('height:${RID}'); await wait(800);
    const how = (tab ? 'tab ' : 'no-tab ') + (row ? 'row-tap' : 'openLayerStackItem');
    const h = document.getElementById('layerStackCardHead'); if (!h) return JSON.stringify({ err: 'no card head' }); h.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 400));
    const n = h.querySelector('.layer-card-feature-name'), img = n && n.querySelector('img');
    return JSON.stringify({ how, head: h.textContent.trim(), name: n ? (img ? img.alt : n.textContent) : null, rect: h.getBoundingClientRect().toJSON() }); })()`));
  console.log('card', JSON.stringify(out.card)); await shot(`${TAG}-card-head-390.png`);
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(800); await settled();
  // 2. a new Flat-emboss feature, selected; a text into it
  const made = JSON.parse(await ev(`(async()=>{ const { P } = await import('./core/state.js'); const HP = await import('./main/height-panel.js'); const before = P.heightLayers.length;
    const f = await HP.newHeightPatch(); HP.setHeightStampFields(f.id, { surfaceFlat: 1, surfaceTexture: 0 }); await HP.whenHeightIdle();
    const r = await HP.placeHeightText('HELLO', [0, 2.2], { sizeIn: 0.7 }); await HP.whenHeightIdle();
    const rec = P.heightLayers.find((x) => x.id === f.id);
    return JSON.stringify({ ok: r.ok, before, after: P.heightLayers.length, id: f.id, name: rec.name, layers: rec.layers.map((l) => l.name + (l.textSource ? ' [text]' : '')), active: HP.activeHeightLayer().id,
      grid: rec.layers[0].raster ? [rec.layers[0].raster.cols, rec.layers[0].raster.rows] : null, sizeIn: rec.sizeIn }); })()`));
  console.log('made', JSON.stringify(made)); out.made = made;
  await settled();
  const measure = (tag) => ev(`(async()=>{ const { lastResult: r } = await import('./core/state.js'); const R = await import('./core/engine/rebuild.js');
    const passes = R._collectStampPasses(r.nx, r.nz); const p = passes.find((q) => q.id === 'height:${made.id}'); const h = r.heights, c = r.cleanHeights, nx = r.nx, n = h.length;
    if (!p) return JSON.stringify({ err: 'no pass' });
    const body = p.mask.body; let mx = 0; for (let k = 0; k < n; k++) if (body[k] > mx) mx = body[k];
    const ks = []; for (let k = nx; k < n - nx; k++) { const i = k % nx; if (i < 1 || i >= nx - 1) continue; let ok = true; for (const dd of [-nx - 1, -nx, -nx + 1, -1, 0, 1, nx - 1, nx, nx + 1]) if (!(body[k + dd] >= 0.98 * mx)) { ok = false; break; } if (ok) ks.push(k); }
    const stat = (xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return { n: xs.length, mean: +m.toFixed(4), min: +Math.min(...xs).toFixed(4), max: +Math.max(...xs).toFixed(4), std: +Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length).toFixed(4) }; };
    return JSON.stringify({ tag: ${JSON.stringify(tag)}, surfaceFlat: p.surfaceFlat, faceTop: stat(ks.map((k) => h[k])), terrainUnder: stat(ks.map((k) => c[k])) }); })()`);
  const frame = (el, az, r, tx, ty) => ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
    o._targetOrb.q.setFromEuler(new T.Euler(${el}, 0, ${az}, 'ZXY')); o._targetOrb.r = ${r}; o._targetOrb.target.set(${tx}, ${ty}, 0.4);
    o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
    p._camera.position.addVectors(o._orb.target, new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q)); p._camera.quaternion.copy(o._orb.q);
    if (typeof p.updateFrustum === 'function') p.updateFrustum(); else if (typeof o.updateFrustum === 'function') o.updateFrustum();
    p._needsRender = true; await new Promise((r) => setTimeout(r, 700)); return 'framed'; })()`);
  const pos = { x: 0, y: 2.2 };
  // seen from BEHIND the board (+Y), the text's row nearest the camera (the book in front no longer hides it); its card open
  const shots = async (tag) => { await ev(`(async()=>{ const L = await import('./main/layer-stack.js'); L.openLayerStackItem('height:${made.id}'); return 1; })()`);
    await frame(1.5, Math.PI, 2.6, pos.x, pos.y); await shot(`${tag}-side.png`); await frame(1.1, Math.PI + 0.35, 2.8, pos.x, pos.y); await shot(`${tag}-oblique.png`); };
  out.flat = JSON.parse(await measure('flat')); console.log('flat', JSON.stringify(out.flat)); await shots(`${TAG}-text-in-flat-feature`);
  await ev(`(async()=>{ const HP = await import('./main/height-panel.js'); HP.setHeightStampFields('${made.id}', { surfaceFlat: 0 }); return 1; })()`);
  await settled();
  out.smooth = JSON.parse(await measure('smooth')); console.log('smooth', JSON.stringify(out.smooth)); await shots(`${TAG}-same-at-smooth`);
  writeFileSync(path.join(OUT, `${TAG}.json`), JSON.stringify(out, null, 1));
  console.log('exceptions', JSON.stringify(errors.slice(0, 8)));
} finally { stop(); }
setTimeout(() => process.exit(0), 500);
