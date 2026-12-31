// CDP harness for the 4x6 test boards. Headless Chrome (hidden), this checkout's app served by the repo's own static
// server (tools/brick-matrix/serve.py, the one with a real listen backlog) from THIS checkout's bspline-frame-builder/,
// on free local ports picked at run time (the server and Chrome are this process's own and are killed by PID at exit).
// The app's cloud API on loopback is the dead URL http://127.0.0.1:9/cloud-off: answered IN THE PAGE (the brick matrix's
// stand-in pattern) -- PUT bodies are captured into window.__cloudPut, nothing leaves the machine. The real worker host
// and any write to it is failed by Fetch interception as a safety net.
//
// Settings (env):
//   BOARDS_OUT        output folder (default <this folder>/out, gitignored)
//   BOARDS_STL_CACHE  SMK mesh cache folder (index.json + *.stl); only the mesh recipes (85, 88) read it
//   CHROME            chrome.exe / msedge.exe path (default: the first one found of Chrome x64, Chrome x86, Edge)
//   PYTHON            python launcher for the static server (default: python, else py)
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { portBusy } from '../../brick-matrix/ports.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url)).replace(/\\/g, '/');
export const REPO = path.resolve(HERE, '../../..').replace(/\\/g, '/');
export const ROOT = `${REPO}/bspline-frame-builder`;
const SERVE = `${REPO}/tools/brick-matrix/serve.py`;
export const WD = path.resolve(process.env.BOARDS_OUT || `${HERE}/out`).replace(/\\/g, '/');
mkdirSync(WD, { recursive: true });
export const STL_CACHE = process.env.BOARDS_STL_CACHE ? path.resolve(process.env.BOARDS_STL_CACHE).replace(/\\/g, '/') : null;
export let HTTP = 0, CDP = 0;
export let APP = null; // set by ensureServer: http://127.0.0.1:<port>/b-spline-gen/html/bspline_gen_palette.html
const CHROME = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  `${process.env.LOCALAPPDATA || ''}/Google/Chrome/Application/chrome.exe`,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => existsSync(p));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PIDS = path.join(WD, 'pids.txt');
const note = (s) => { try { writeFileSync(PIDS, (existsSync(PIDS) ? readFileSync(PIDS, 'utf8') : '') + `${new Date().toISOString()} ${s}\n`); } catch {} };
const killTree = (pid) => { if (!pid) return; try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch {} };

async function freePort(from) {
  for (let p = from; p < from + 400; p++) if (!(await portBusy(p))) return p;
  throw new Error(`no free port from ${from}`);
}

const STAND_IN = `(() => {
  window.__cloudStore = window.__cloudStore || {}; window.__cloudPut = window.__cloudPut || [];
  const real = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    if (/workers\\.dev/.test(url)) return new Response('{"error":"blocked by board harness"}', { status: 503 });
    const api = window.BSPLINE_PRESETS_API_URL ? String(window.BSPLINE_PRESETS_API_URL).replace(/[/]+$/, '') : null;
    if (!api || !url.startsWith(api + '/projects')) return real(input, init);
    const method = String(init.method || 'GET').toUpperCase();
    const name = decodeURIComponent(url.slice((api + '/projects').length).split('?')[0].replace(/^[/]/, ''));
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
    const m = window.__cloudStore;
    if (method === 'PUT' && name) { const savedAt = Date.now(); window.__cloudPut.push({ name, body: init.body, savedAt }); m[name] = { body: init.body, savedAt }; return json({ ok: true, name, savedAt }); }
    if (method === 'GET' && !name) return json({ names: Object.keys(m), items: Object.entries(m).map(([n, v]) => ({ name: n, savedAt: v.savedAt, size: v.body.length })) });
    if (method === 'GET' && m[name]) return new Response(m[name].body, { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (method === 'DELETE') return json({ error: 'no deletes (board harness)' }, 403);
    return json({ error: 'not found (board harness)' }, 404);
  };
  try { localStorage.setItem('bspline.editPassword', 'board-harness-dummy'); } catch (_) {}
  // the Full sidebar (a per-DEVICE view setting, never in the board: main/easy-mode.js): every control the recipes set is
  // shown, as on 2026-12-25 when these recipes were written (Easy mode came 2026-12-26)
  try { if (!localStorage.getItem('bspline.main.uiTier')) localStorage.setItem('bspline.main.uiTier', 'full'); } catch (_) {}
})();`;

async function up(url) { try { const r = await fetch(url); return r.ok; } catch { return false; } }

let serverPid = null;
/** This process's own static server (started once, killed at exit). Serves bspline-frame-builder/ so the palette's
 *  ../../styles/*.css resolve. */
export async function ensureServer() {
  if (serverPid) return serverPid;
  HTTP = await freePort(Number(process.env.BOARDS_HTTP_PORT || 8811));
  APP = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
  const py = process.env.PYTHON || (spawnSync('python', ['--version'], { windowsHide: true }).status === 0 ? 'python' : 'py');
  const s = spawn(py, [SERVE, String(HTTP)], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
  try { os.setPriority(s.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
  serverPid = s.pid; note(`server ${s.pid} port ${HTTP} root ${ROOT}`);
  process.on('exit', () => killTree(serverPid));
  for (let i = 0; i < 75 && !(await up(APP)); i++) await sleep(200);
  if (!(await up(APP))) throw new Error(`static server did not answer on ${HTTP} (${py} ${SERVE})`);
  return s.pid;
}
export function stopServer() { killTree(serverPid); serverPid = null; }

export async function startBrowser({ smk = null, preload = null } = {}) {
  await ensureServer();
  if (!CHROME) throw new Error('no Chrome / Edge found: set CHROME to chrome.exe or msedge.exe');
  CDP = await freePort(Number(process.env.BOARDS_CDP_PORT || 9351));
  const profile = mkdtempSync(path.join(os.tmpdir(), 'boards-4x6-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1400,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  note(`chrome ${chrome.pid}`); try { os.setPriority(chrome.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
  let wsUrl = null;
  for (let i = 0; i < 150 && !wsUrl; i++) { await sleep(200); try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} }
  if (!wsUrl) { killTree(chrome.pid); await sleep(3000); try { rmSync(profile, { recursive: true, force: true }); } catch {} if (!startBrowser._retry) { startBrowser._retry = true; try { return await startBrowser({ smk, preload }); } finally { startBrowser._retry = false; } } throw new Error('no DevTools endpoint'); }
  const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map(); const pageErrors = []; const consoleErrors = [];
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const i = ++id; const t = setTimeout(() => { pending.delete(i); reject(new Error(`${method} timeout`)); }, 180000);
    pending.set(i, (m) => { clearTimeout(t); resolve(m); }); ws.send(JSON.stringify({ id: i, method, params }));
  });
  ws.addEventListener('message', async (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') pageErrors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
    if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
    if (m.method === 'Fetch.requestPaused') {
      const u = m.params.request.url, rid = m.params.requestId;
      if (/workers\.dev/.test(u)) { send('Fetch.failRequest', { requestId: rid, errorReason: 'BlockedByClient' }); return; }
      if (/api\.smk\.dk/.test(u) && smk) {
        const file = smk(u);
        if (file && existsSync(file)) {
          const body = readFileSync(file).toString('base64');
          send('Fetch.fulfillRequest', { requestId: rid, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/octet-stream' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body });
          return;
        }
        send('Fetch.failRequest', { requestId: rid, errorReason: 'ConnectionRefused' }); return;
      }
      send('Fetch.continueRequest', { requestId: rid });
    }
  });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*workers.dev*' }, { urlPattern: '*api.smk.dk*' }] });
  if (preload) await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__cloudStore = Object.assign(window.__cloudStore || {}, ${JSON.stringify(Object.fromEntries(Object.entries(preload).map(([n, body]) => [n, { body, savedAt: Date.now() - 60000 }])))});` });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: STAND_IN });
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error('page: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
  const shot = async (file, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(file, Buffer.from(r.result.data, 'base64')); };
  const close = async () => { try { ws.close(); } catch {} killTree(chrome.pid); await sleep(4000); try { rmSync(profile, { recursive: true, force: true }); } catch {} };
  return { send, js, shot, close, pageErrors, consoleErrors, chromePid: chrome.pid };
}

export async function waitApp(b) {
  for (let i = 0; i < 120; i++) { await sleep(1000); if (await b.js(`!!document.getElementById('viewMode_2d') && !document.getElementById('app-splash-name')?.offsetParent`).catch(() => false)) break; }
  for (let i = 0; i < 180; i++) {
    const done = await b.js(`import('./core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : null), () => 'import-failed')`).catch(() => false);
    if (done === null) { await sleep(3000); return true; }
    if (done === true) return true;
    if (done === 'import-failed') throw new Error('app import failed');
    await sleep(500);
  }
  throw new Error('app never booted');
}

/** Wait until the app says it is built (rebuild idle, no loading card) and the heightmap is stable. */
export async function settle(b, maxMs = 90000) {
  const H = `(async()=>{ const m=await import('./core/state.js'); const h=m.lastResult?.heights; if(!h) return 'none'; let x=2166136261; for (let i=0;i<h.length;i+=7){ x^=Math.round(h[i]*1e5); x=Math.imul(x,16777619);} return h.length+'#'+(x>>>0).toString(36); })()`;
  const BUILT = `import('./core/engine/rebuild.js').then((m) => (typeof m.whenRebuildIdle !== 'function' ? true : Promise.race([m.whenRebuildIdle().then(() => true), new Promise((r) => setTimeout(() => r(false), 0))]))).then((idle) => idle && (document.getElementById('loading-stage')?.hidden ?? true))`;
  let last = await b.js(H), same = 0; const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    await sleep(800); const h = await b.js(H);
    if (h === last) { if (++same >= 3 && (await b.js(BUILT))) return h; } else { same = 0; last = h; }
  }
  return last;
}

export const click = (b, id, wait = 800) => b.js(`(async()=>{ const e=document.getElementById(${JSON.stringify(id)}); if(!e) return 'MISSING'; if(e.disabled) return 'DISABLED'; e.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
export const setValue = (b, id, v, ev = 'change') => b.js(`(()=>{ const e=document.getElementById(${JSON.stringify(id)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event(${JSON.stringify(ev)},{bubbles:true})); return 'ok'; })()`);

/** A real mouse tap at the centre of a selector (only if it is what the pointer hits). */
export async function tap(b, sel) {
  const at = JSON.parse(await b.js(`JSON.stringify((()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return { miss: 'MISSING' }; e.scrollIntoView?.({block:'nearest',inline:'nearest'}); const r=e.getBoundingClientRect(); if(!r.width||!r.height) return { miss:'HIDDEN' }; const x=r.left+r.width/2,y=r.top+r.height/2; const h=document.elementFromPoint(x,y); return h&&(h===e||e.contains(h))?{x,y}:{miss:'COVERED by '+(h?(h.id||String(h.className||h.tagName)):'nothing')}; })())`));
  if (at.miss) return at.miss;
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, button: 'none', buttons: 0 });
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
  return 'ok';
}

/** The app's own Save As (header Save with no project associated -> the name prompt -> PUT). Returns the PUT body. */
export async function saveAs(b, name) {
  const n0 = await b.js('window.__cloudPut.length');
  await b.js(`(async()=>{ const m = await import('./main/cloud-project-manager.js'); m.quickSave(); return 1; })()`);
  for (let i = 0; i < 40 && !(await b.js(`!!document.querySelector('.pm-prompt-input')`)); i++) await sleep(250);
  const r = await b.js(`(()=>{ const i=document.querySelector('.pm-prompt-input'); if(!i) return 'no prompt'; i.value=${JSON.stringify(name)}; document.querySelector('.pm-prompt-ok').click(); return 'ok'; })()`);
  if (r !== 'ok') throw new Error('save prompt: ' + r);
  for (let i = 0; i < 240; i++) { if ((await b.js('window.__cloudPut.length')) > n0) break; await sleep(500); }
  // a "replace?" confirm would block: none expected for a new name
  const put = await b.js(`JSON.stringify(window.__cloudPut[window.__cloudPut.length-1] || null)`);
  const p = JSON.parse(put);
  if (!p || p.name !== name) throw new Error('no PUT captured for ' + name);
  return p.body;
}

/** The app's own Projects load of `name` (body served by the in-page stand-in): open the manager, double-click the tile. */
export async function loadProject(b, name, body) {
  await b.js(`(()=>{ window.__cloudStore[${JSON.stringify(name)}] = { body: ${JSON.stringify(body)}, savedAt: Date.now() - 60000 }; return 1; })()`);
  await click(b, 'btnOpenProjectManager', 2500);
  let ok = false;
  for (let i = 0; i < 40; i++) { ok = await b.js(`!!document.querySelector('#fmProjectList [data-name="${name.replace(/"/g, '\\"')}"]')`); if (ok) break; await sleep(400); }
  if (!ok) throw new Error('tile not listed');
  await b.js(`(()=>{ const t=document.querySelector('#fmProjectList [data-name="${name.replace(/"/g, '\\"')}"]'); t.dispatchEvent(new MouseEvent('dblclick',{bubbles:true})); return 1; })()`);
  for (let i = 0; i < 120; i++) { await sleep(500); if ((await b.js(`document.getElementById('fmCurrentFileLabel')?.textContent || ''`)) === name) break; }
}

/** The old run.ps1's wait, kept: no build while the bspline merge gate runs or with < 4 GB free RAM (checked together).
 *  The machine-wide CPU lock is taken OUTSIDE, by tools/heavy-run.sh / .ps1 (see README). */
export async function waitTurn(log = console.log) {
  const gate = path.join(os.homedir(), '.bspline-status', 'gate_running');
  for (;;) {
    const freeGb = os.freemem() / 2 ** 30;
    if (!existsSync(gate) && freeGb >= 4) return;
    log(`waiting: gate=${existsSync(gate)} free=${freeGb.toFixed(1)} GB`);
    await sleep(30000);
  }
}

export function writeProbeMarker() { const d = path.join(os.homedir(), '.bspline-status', 'probes'); if (existsSync(path.join(os.homedir(), '.bspline-status', 'gate_running'))) return; try { mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, 'boards-4x6'), `${process.pid} ${new Date().toISOString()}\n`); } catch {} }
export function dropProbeMarker() { try { rmSync(path.join(os.homedir(), '.bspline-status', 'probes', 'boards-4x6'), { force: true }); } catch {} }
