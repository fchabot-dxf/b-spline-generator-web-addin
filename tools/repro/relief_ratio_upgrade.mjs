// brick-relief-ratio (Fred 2026-12-27, "Yes, update Claude 64"): what moving a SAVED board onto the 1.25x relief rule does,
// measured in the real app, headless -- WITHOUT saving anything. The project is read with one GET (no password), the app's
// cloud host is blocked at the network layer inside the page, and nothing is written back.
//   1. load the project (main/snapshot-manager.js applySnapshot, source 'load': MIGRATIONS run as on a real open)
//   2. BEFORE: per band, the laid pieces' stored height offset and the carved top from the brick height mask
//   3. the upgrade: P.brickSettings.reliefRule = 'ratio', then the app's own re-lay with the board's SAME seed
//      (main/brick-panel.js commitBrickSetting('auto') -- a setting change's re-lay; the Generate button would re-roll the seed)
//   4. AFTER: the same numbers
// The save itself is left to a person (Fred's yes): open the board, run step 3 in the console, Save.
//
//   node tools/repro/relief_ratio_upgrade.mjs ["claude 64"] [--api https://...] [--port 9651] [--shot out.png] [--control]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const NAME = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) || 'claude 64';
const API = opt('--api', 'https://projects-dansemur.dansemur.workers.dev').replace(/\/+$/, '');
const CDP_PORT = Number(opt('--port', 9651));
const HTTP_PORT = CDP_PORT + 1;
const SHOT = opt('--shot', null);
const CONTROL = args.includes('--control'); // re-lay WITHOUT the rule change: what a plain re-lay of the saved board does today
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const res = await fetch(`${API}/projects/${encodeURIComponent(NAME)}`); // read only
if (!res.ok) { console.log(`GET ${NAME}: HTTP ${res.status}`); process.exit(1); }
const snapText = await res.text();

const PROFILE = join(tmpdir(), `relief-ratio-upgrade-${CDP_PORT}`);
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
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] }); // the page can neither read nor write the cloud
  await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 820, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/b-spline-gen/html/bspline_gen_palette.html` });
  for (let i = 0; i < 60; i++) { await sleep(500); if (await evalJS('!!(window.svgEditor && window.__preview)')) break; }
  await sleep(3000);
  await evalJS(`window.__snap = ${snapText}; 1`);
  // in-page helpers: wait for the app to settle; per-band numbers from the laid pieces + the brick height mask
  await evalJS(`(async () => {
    const { rebuild } = await import('./core/engine.js');
    const W = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__idle = async () => { let quiet = 0; for (let t = 0; t < 600 && quiet < 8; t++) { await W(250); quiet = rebuild.isRebuilding ? 0 : quiet + 1; } };
    window.__bands = async () => {
      const { P } = await import('./core/state.js');
      const L = (window.svgEditor._layers || []).find((l) => l && l._brickMask);
      const M = L && L._brickMask, depth = L && L._brickDepth, nx = M && M.nx, nz = M && M.nz, Wd = P.widthIn, Hd = P.heightIn;
      const pip = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j];
        if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
      const groups = {};
      for (const el of document.querySelectorAll('[data-brick-gen="1"][data-brick="frame"]')) {
        const part = el.getAttribute('data-brick-arch'), band = el.getAttribute('data-brick-band');
        const key = band != null ? 'band ' + band + (part ? ' (' + part + ')' : '') : (part || 'frame');
        const g = groups[key] || (groups[key] = { off: [], top: [] });
        g.off.push(Number(el.getAttribute('data-brick-height-offset')) || 0);
        if (!M || !el.getAttribute('points')) continue;
        const pts = el.getAttribute('points').trim().split(/\\s+/).map((s) => s.split(',').map(Number));
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const i0 = Math.max(0, Math.floor(Math.min(...xs) / Wd * (nx - 1))), i1 = Math.min(nx - 1, Math.ceil(Math.max(...xs) / Wd * (nx - 1)));
        for (let i = i0; i <= i1; i++) for (let j = 0; j < nz; j++) {
          const x = i / (nx - 1) * Wd, y = Hd * (1 - j / (nz - 1)); // the mask's own grid (editor-brick-height-mask.js)
          if (y < Math.min(...ys) || y > Math.max(...ys) || !pip(x, y, pts)) continue;
          const k = j * nx + i; if (M.isStamped[k]) g.top.push(M.body[k] * depth);
        }
      }
      const q = (a, f) => { if (!a.length) return null; const s = [...a].sort((u, v) => u - v); return +s[Math.min(s.length - 1, Math.floor(f * (s.length - 1)))].toFixed(4); };
      const maxIn = P.brickSettings.reliefIn;
      const rows = Object.entries(groups).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([key, g]) => ({
        band: key, pieces: g.off.length, nominalTopIn: +(maxIn + q(g.off, 0.5)).toFixed(4), carvedMedianIn: q(g.top, 0.5), carvedP90In: q(g.top, 0.9) }));
      return { reliefRule: P.brickSettings.reliefRule, maxHeightIn: maxIn, seed: P.brickSettings.seed, rows };
    };
    return 1;
  })()`);
  await evalJS(`(async () => { const { applySnapshot } = await import('./main/snapshot-manager.js');
    await applySnapshot(window.__snap, window.__preview, { source: 'load' }); await window.__idle(); return 1; })()`);
  const before = await evalJS('window.__bands()');
  // THE UPGRADE (the console recipe): the stored rule, then the app's own re-lay -- same seed
  await evalJS(`(async () => { const { P } = await import('./core/state.js'); const { commitBrickSetting } = await import('./main/brick-panel.js');
    if (!${CONTROL}) P.brickSettings.reliefRule = 'ratio'; commitBrickSetting('auto'); await window.__idle(); return 1; })()`);
  const after = await evalJS('window.__bands()');
  const ratioRows = (r) => r.rows.map((x, i, a) => ({ ...x, xNext: a[i + 1] ? +(Math.max(x.nominalTopIn, a[i + 1].nominalTopIn) / Math.max(1e-9, Math.min(x.nominalTopIn, a[i + 1].nominalTopIn))).toFixed(3) : null }));
  const report = { project: NAME, saved: false, before: before && { ...before, rows: ratioRows(before) }, after: after && { ...after, rows: ratioRows(after) } };
  for (const [label, r] of [['BEFORE', report.before], ['AFTER', report.after]]) {
    if (!r) { console.log(label, 'n/a'); continue; }
    console.log(`${label}: reliefRule ${r.reliefRule}, Max Height ${r.maxHeightIn} in, seed ${r.seed}`);
    for (const x of r.rows) console.log(`  ${x.band.padEnd(18)} ${String(x.pieces).padStart(4)} pieces  top ${x.nominalTopIn.toFixed(4)} in  carved median ${x.carvedMedianIn} / p90 ${x.carvedP90In}${x.xNext ? `  x${x.xNext} vs next` : ''}`);
  }
  if (SHOT) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(SHOT, Buffer.from(r.result.data, 'base64'));
  }
  console.log('JSON', JSON.stringify(report));
} finally {
  if (errors.length) console.log('PAGE ERRORS', JSON.stringify(errors.slice(0, 8)));
  try { ws && ws.close(); } catch { /* closed */ }
  chrome.kill(); server.kill(); // only the two processes this script started
}
