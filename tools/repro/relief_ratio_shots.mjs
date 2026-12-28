// brick-relief-ratio: 820 px 3D shots of a NEW-board frame on a Claude-64-like board (his board read once, never saved),
// served from any checkout (--root): before (origin/main) / after (this branch). The board's brickSettings are replaced by
// the checkout's own core/state.js DEFAULT.brickSettings (a new board's: its relief rule, one kind) with the preset picked,
// the frame re-laid by the app (main/brick-panel.js commitBrickSetting('auto')), then the 3D view framed on the right edge.
// Prints each band's laid top (Max Height + the pieces' height offset). The page cannot reach the cloud (blocked).
//   node tools/repro/relief_ratio_shots.mjs --root <checkout> --out <dir> --tag before [--presets arch_keystone,soldier_string]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const ROOT = opt('--root', process.cwd());
const OUT = opt('--out', '.');
const TAG = opt('--tag', 'shot');
const NAME = opt('--project', 'claude 64');
const PRESETS = opt('--presets', 'arch_keystone,soldier_string,crenellated_battlement').split(',');
const API = opt('--api', 'https://projects-dansemur.dansemur.workers.dev').replace(/\/+$/, '');
const CDP_PORT = Number(opt('--port', 9661));
const HTTP_PORT = CDP_PORT + 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const res = await fetch(`${API}/projects/${encodeURIComponent(NAME)}`); // read only
if (!res.ok) { console.log(`GET ${NAME}: HTTP ${res.status}`); process.exit(1); }
const snapText = await res.text();
const PROFILE = join(tmpdir(), `relief-ratio-shots-${CDP_PORT}`);
mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [join(ROOT, 'tools', 'brick-matrix', 'serve.py'), String(HTTP_PORT)],
  { cwd: join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  'about:blank'], { stdio: 'ignore', windowsHide: true });
const errors = [];
let ws = null;
try {
  let wsUrl = null;
  for (let i = 0; i < 50 && !wsUrl; i++) { await sleep(200); try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* not up yet */ } }
  if (!wsUrl) throw new Error('no CDP');
  ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]); });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJS = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) errors.push('EVAL: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).split('\n')[0]); return r.result?.result?.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 820, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/b-spline-gen/html/bspline_gen_palette.html` });
  for (let i = 0; i < 60; i++) { await sleep(500); if (await evalJS('!!(window.svgEditor && window.__preview)')) break; }
  await sleep(3000);
  await evalJS(`window.__snap = ${snapText}; 1`);
  await evalJS(`(async () => { const { rebuild } = await import('./core/engine.js'); const W = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__idle = async () => { let quiet = 0; for (let t = 0; t < 600 && quiet < 8; t++) { await W(250); quiet = rebuild.isRebuilding ? 0 : quiet + 1; } };
    const { applySnapshot } = await import('./main/snapshot-manager.js');
    await applySnapshot(window.__snap, window.__preview, { source: 'load' }); await window.__idle(); return 1; })()`);
  for (const preset of PRESETS) {
    const info = await evalJS(`(async () => {
      const { P, DEFAULT } = await import('./core/state.js'); const { commitBrickSetting } = await import('./main/brick-panel.js');
      P.brickSettings = { ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), frameBandPreset: ${JSON.stringify(preset)}, seed: 677458 };
      commitBrickSetting('auto'); await window.__idle();
      const M = P.brickSettings.reliefIn, bands = {};
      for (const el of document.querySelectorAll('[data-brick-gen="1"][data-brick="frame"]')) {
        const k = el.getAttribute('data-brick-band') != null ? 'band ' + el.getAttribute('data-brick-band') + (el.getAttribute('data-brick-arch') ? ' ' + el.getAttribute('data-brick-arch') : '') : (el.getAttribute('data-brick-arch') || 'frame');
        const t = M + (Number(el.getAttribute('data-brick-height-offset')) || 0);
        bands[k] = Math.max(bands[k] ?? -1, +t.toFixed(4));
      }
      // the camera: the right edge, close
      const p = window.__preview, o = p._orbit, T = p._THREE;
      o._targetOrb.q.setFromEuler(new T.Euler(0.85, 0, 1.35, 'ZXY')); o._targetOrb.r = 4.2; o._targetOrb.target.set(3.2, 0.5, o._orb.target.z);
      o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
      const pos = new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q); p._camera.position.addVectors(o._orb.target, pos); p._camera.quaternion.copy(o._orb.q);
      o.updateFrustum(); p._needsRender = true; await new Promise((r) => setTimeout(r, 1500));
      const c = p._renderer.domElement.getBoundingClientRect();
      return JSON.stringify({ rule: P.brickSettings.reliefRule, maxHeightIn: M, bands, canvas: { y: c.y, h: c.height } });
    })()`);
    const r = await send('Page.captureScreenshot', { format: 'png' });
    const file = join(OUT, `${TAG}_${preset}.png`);
    writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    console.log(`${TAG} ${preset}`, info, file);
  }
} finally {
  if (errors.length) console.log('PAGE ERRORS', JSON.stringify(errors.slice(0, 8)));
  try { ws && ws.close(); } catch { /* closed */ }
  chrome.kill(); server.kill(); // only the two processes this script started
}
