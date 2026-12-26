#!/usr/bin/env node
// Filter Lab CLI (dev tool): renders the lab page in a hidden headless Chrome and writes a PNG -- a variant grid for Fred, or
// one view. Starts its own server (tools/brick-matrix/serve.py, from the repo root) and Chrome (fresh profile in the OS
// temp dir), and stops both by their own PIDs on every exit path.
//
//   node tools/filter-lab/grid.mjs --mode mycelium --vary tendrilStrength=0.1,0.3,0.6,1 --out shot.png
//   node tools/filter-lab/grid.mjs --mode proto:exampleRidges --seeds 1,2,3,4 --sym x --ref photo.jpg --out grid.png
//
// Options: --mode <id | proto:id> --vary key=a,b,c  --vary2 key=a,b  --seeds 1,2,3  --ref <file | url>  --size WxH
//   --res <samples/in>  --view texture|hills  --sym none|x|y|radial  --exag <relief x>  --cell <px>
//   --set key=value (repeatable: a GLOBALS key -- seed scale strength warp macroScale mapZoom -- or a tweak)
//   --page (save a screenshot of the whole page instead of the lab canvas)  --lock (take the shared CPU lock)
//   --out <file.png> (required)
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PAGE = 'tools/filter-lab/index.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── args ──────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const opt = { set: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) { console.error(`grid.mjs: unexpected argument ${a}`); process.exit(2); }
  const k = a.slice(2);
  if (k === 'page' || k === 'lock') { opt[k] = true; continue; }
  const v = argv[++i];
  if (v === undefined) { console.error(`grid.mjs: --${k} needs a value`); process.exit(2); }
  if (k === 'set') opt.set.push(v); else opt[k] = v;
}
if (!opt.out) { console.error('grid.mjs: --out <file.png> is required'); process.exit(2); }
const q = new URLSearchParams();
q.set('mode', opt.mode || 'mycelium');
if (opt.size) q.set('size', opt.size);
if (opt.res) q.set('res', opt.res);
if (opt.view) q.set('view', opt.view);
if (opt.sym) q.set('sym', opt.sym);
if (opt.exag) q.set('exag', opt.exag);
if (opt.cell) q.set('cell', opt.cell);
if (opt.vary) q.set('vary', opt.vary);
if (opt.vary2) q.set('vary2', opt.vary2);
if (opt.seeds) q.set('seeds', opt.seeds);
const GLOBAL_KEYS = ['seed', 'scale', 'strength', 'warp', 'macroScale', 'mapZoom'];
for (const kv of opt.set) {
  const m = kv.match(/^([A-Za-z0-9_]+)=(.+)$/);
  if (!m) { console.error(`grid.mjs: --set ${kv}: want key=value`); process.exit(2); }
  q.set(GLOBAL_KEYS.includes(m[1]) ? m[1] : `t.${m[1]}`, m[2]);
}
let refData = null;
if (opt.ref) {
  if (/^https?:/.test(opt.ref)) q.set('ref', opt.ref);
  else {
    const buf = readFileSync(path.resolve(opt.ref));
    const ext = path.extname(opt.ref).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    refData = `data:${mime};base64,${buf.toString('base64')}`;
  }
}

// the cells (for the lock decision): lab-core gridCells -- seeds fill the free axis (columns, else rows)
const count = (s) => (s ? String(s).split(/[:=]/).pop().split(',').filter(Boolean).length : 0);
const nSeeds = opt.seeds ? opt.seeds.split(',').filter(Boolean).length : 0;
const cells = Math.max(1, count(opt.vary) || nSeeds) * Math.max(1, count(opt.vary2) || (opt.vary ? nSeeds : 0));
if (opt.lock || cells > 16) {
  const { takeCpuLock } = await import('../cpu-lock.mjs');
  await takeCpuLock('filter-lab grid', 2);
}

// ── server + Chrome (own PIDs only) ───────────────────────────────────────────
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer(); s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const HTTP = await freePort();
const profile = mkdtempSync(path.join(os.tmpdir(), 'filter-lab-chrome-'));
const server = spawn('python', [path.join(ROOT, 'tools', 'brick-matrix', 'serve.py'), String(HTTP)], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', 'about:blank'],
{ stdio: 'ignore', windowsHide: true });
let stopped = false;
const killPid = (pid) => { if (!pid) return; if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else { try { process.kill(pid); } catch {} } };
function stop() {
  if (stopped) return; stopped = true;
  killPid(chrome.pid); killPid(server.pid);
}
const dropProfile = async () => { for (let i = 0; i < 10; i++) { try { rmSync(profile, { recursive: true, force: true }); return; } catch { await sleep(300); } } };
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => { stop(); try { rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(130); });
process.on('exit', stop);

async function main() {
  // our server must serve THIS tree (another process could hold the port): compare the page bytes
  const want = readFileSync(path.join(ROOT, PAGE));
  let okServe = false;
  for (let i = 0; i < 100 && !okServe; i++) {
    await sleep(150);
    try { okServe = Buffer.from(await (await fetch(`http://127.0.0.1:${HTTP}/${PAGE}`)).arrayBuffer()).equals(want); } catch {}
  }
  if (!okServe) throw new Error(`the server on port ${HTTP} is not serving ${ROOT}`);
  // Chrome writes its DevTools port into the profile
  let port = null;
  for (let i = 0; i < 150 && !port; i++) {
    await sleep(100);
    const f = path.join(profile, 'DevToolsActivePort');
    if (existsSync(f)) port = Number(readFileSync(f, 'utf8').split(/\r?\n/)[0]) || null;
  }
  if (!port) throw new Error('no Chrome DevTools port');
  let wsUrl = null;
  for (let i = 0; i < 100 && !wsUrl; i++) { await sleep(100); try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} }
  if (!wsUrl) throw new Error('no Chrome page target');
  const ws = new WebSocket(wsUrl); await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0; const pending = new Map(); const errors = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const i = ++id;
    const t = setTimeout(() => { pending.delete(i); reject(new Error(`DevTools ${method}: no reply in 120 s`)); }, 120000);
    pending.set(i, (m) => { clearTimeout(t); resolve(m); });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const js = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(`page: ${r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text}`);
    return r.result?.result?.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
  const url = `http://127.0.0.1:${HTTP}/${PAGE}?${q}`;
  await send('Page.navigate', { url });
  let ok = false;
  for (let i = 0; i < 200 && !ok; i++) { await sleep(100); try { ok = await js('!!(window.__lab) && window.__lab.ready.then(() => true)'); } catch {} }
  if (!ok) throw new Error(`the lab page never became ready${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  if (refData) { const loaded = await js(`window.__lab.setRef(${JSON.stringify(refData)})`); if (!loaded) throw new Error('the reference photo did not load'); }
  await js('window.__lab.render().then(() => true)');
  const status = await js("document.getElementById('status').textContent");
  if (/^error/.test(status)) throw new Error(status);
  let b64;
  if (opt.page) {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    b64 = r.result.data;
  } else {
    b64 = (await js('window.__lab.png()')).replace(/^data:image\/png;base64,/, '');
  }
  const file = path.resolve(opt.out);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(b64, 'base64'));
  ws.close();
  return { file, status, errors };
}

let code = 0;
try {
  const { file, status, errors } = await main();
  console.log(file);
  console.error(`grid.mjs: ${status}${errors.length ? ` (page errors: ${errors.join(' | ')})` : ''}`);
} catch (e) {
  console.error(`grid.mjs: ${e.message}`); code = 1;
} finally {
  stop();
  await sleep(500); await dropProfile();
}
process.exit(code);
