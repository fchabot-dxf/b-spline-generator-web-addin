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
//   --set key=value (repeatable: a GLOBALS key -- seed scale strength warp macroScale mapZoom coverage emptyDetail -- or a tweak)
//     (a mode's own shared-slider values -- its `shared` -- apply unless set here; --set shared=0 = the app defaults)
//   --page (save a screenshot of the whole page instead of the lab canvas)  --lock (take the shared CPU lock)
//   --anatomy <id> / --plant <id> / --frame <template id>: the relief layers stacked on the filter (core/noise/anatomy.js,
//   core/noise/leaf-veins.js; --set plantAmount=.. etc. for their rows, which --vary sweeps too)
//   --all-modes (one tile per app filter)  --all-frames (one tile per frame template, Follow Frame on)  --wrap <columns>
//   --score <reference image> (rank every tile vs the reference with the local DINOv2 scorer, greyscale; FILTER_LAB_SCORER)
//   --out <file.png> (required)
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, buildQuery, cellCount, scorerCommand, parseScoreOutput, rankScores, formatScoreTable, scoreJsonPath } from './cli.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PAGE = 'tools/filter-lab/index.html';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── args ──────────────────────────────────────────────────────────────────────
const parsed = parseArgs(process.argv.slice(2));
if (parsed.error) { console.error(`grid.mjs: ${parsed.error}`); process.exit(2); }
const opt = parsed.opt;
if (!opt.out) { console.error('grid.mjs: --out <file.png> is required'); process.exit(2); }
const built = buildQuery(opt);
if (built.error) { console.error(`grid.mjs: ${built.error}`); process.exit(2); }
const q = built.query;
for (const n of built.notes) console.error(`grid.mjs: note: ${n}`);
const dataUrlOf = (file) => {
  const buf = readFileSync(path.resolve(file));
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${buf.toString('base64')}`;
};
let refData = null;
if (opt.ref) {
  if (/^https?:/.test(opt.ref)) q.set('ref', opt.ref);
  else refData = dataUrlOf(opt.ref);
}
// --score: the scorer must exist (never installed by the lab); a missing one is a one-line note and no scoring
let scorer = null, scoreRef = null;
if (opt.score) {
  const sc = scorerCommand();
  if (sc.missing.length) console.error(`grid.mjs: note: --score skipped: no scorer at ${sc.missing.join(' / ')} (set FILTER_LAB_SCORER / FILTER_LAB_SCORER_PYTHON)`);
  else if (!existsSync(path.resolve(opt.score))) { console.error(`grid.mjs: --score ${opt.score}: no such file`); process.exit(2); }
  else { scorer = sc; scoreRef = dataUrlOf(opt.score); }
}

// the cells (for the lock decision): lab-core gridCells, the page's own layout
const cells = cellCount(q);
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
  // --score: every tile and the reference, GREYSCALE (the page converts them), for the scorer
  let tiles = null, refGrey = null;
  if (scorer) {
    tiles = await js('window.__lab.tiles({ grey: true })');
    refGrey = await js(`window.__lab.grey(${JSON.stringify(scoreRef)})`);
    if (!refGrey) throw new Error('the --score reference did not load');
  }
  ws.close();
  return { file, status, errors, tiles, refGrey };
}

/** Run the scorer on the greyscale tiles vs the greyscale reference; print the ranked table, write it next to the PNG. */
function score(file, tiles, refGrey) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'filter-lab-score-'));
  try {
    const b64 = (u) => Buffer.from(u.replace(/^data:image\/png;base64,/, ''), 'base64');
    const refFile = path.join(dir, 'reference-grey.png');
    writeFileSync(refFile, b64(refGrey));
    const tileFiles = tiles.map((t, k) => { const f = path.join(dir, `tile-${String(k).padStart(3, '0')}.png`); writeFileSync(f, b64(t.png)); return { label: t.label || `tile ${k + 1}`, file: f }; });
    const env = { ...process.env, HF_HUB_OFFLINE: process.env.HF_HUB_OFFLINE ?? '1' }; // the model is in the scorer's cache
    const r = spawnSync(scorer.python, [scorer.script, refFile, ...tileFiles.map((t) => t.file)], { encoding: 'utf8', windowsHide: true, env, timeout: 600000, maxBuffer: 16 << 20 });
    if (r.status !== 0) throw new Error(`the scorer failed (exit ${r.status}): ${String(r.stderr || r.error || '').trim().split(/\r?\n/).pop()}`);
    const { rows, unscored } = rankScores(tileFiles, parseScoreOutput(r.stdout));
    console.log(formatScoreTable(rows));
    if (unscored.length) console.error(`grid.mjs: no score for ${unscored.join(', ')}`);
    const json = scoreJsonPath(file);
    writeFileSync(json, JSON.stringify({ png: path.basename(file), reference: path.relative(ROOT, path.resolve(opt.score)).replace(/\\/g, '/'), greyscale: true,
      scorer: path.basename(scorer.script), metric: 'cosine (DINOv2-small, CLS + mean patch)', ranked: rows.map(({ rank, label, score: s }) => ({ rank, label, score: s })), unscored }, null, 2));
    console.log(json);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

let code = 0;
try {
  const { file, status, errors, tiles, refGrey } = await main();
  console.log(file);
  console.error(`grid.mjs: ${status}${errors.length ? ` (page errors: ${errors.join(' | ')})` : ''}`);
  stop(); // Chrome + the server are done before the scorer runs
  if (tiles) score(file, tiles, refGrey);
} catch (e) {
  console.error(`grid.mjs: ${e.message}`); code = 1;
} finally {
  stop();
  await sleep(500); await dropProfile();
}
process.exit(code);
