// Editor side-handle probe (Fred 2026-12-25, his iPad shot: "Need a handle for side bar too and where is the new feature
// button?"). Headless Chrome over CDP on a served copy of the app; per size (iPad portrait 1024x1366 touch, iPad landscape
// 1366x1024 touch, desktop 1280x800) it opens the 2D editor and reads:
//   plus   the editor title line's + (#editorLayerStackAddGrid / #editorLayerStackAdd / #editorLayerStackAddBtn): in the DOM?
//          its box, its computed display / visibility / opacity, every ancestor that hides or clips it
//   side   the boundary between the canvas and the right column: a separator there? its box, its grip; the column's width
//   drag   (job drag) a real pointer drag of the vertical separator 120 px to the left: the column's width before / after,
//          the stored width, then a reload: the width kept
// Shots: <outDir>/<label>-<size>.png (+ -drag.png).
// node tools/repro/editor_split_min_probe.mjs <job: measure|drag> <label> <servedRepoRoot> <outDir> [httpPort] [cdpPort]
// Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const [JOB, LABEL, ROOT_ARG, OUT_ARG] = process.argv.slice(2);
const ROOT = path.resolve(ROOT_ARG || REPO);
const OUT = path.resolve(OUT_ARG || path.join(REPO, '.evidence/editor-side-handle'));
const HP = Number(process.argv[6] || 8983), CDP = Number(process.argv[7] || 9583);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const port of [HP, CDP]) {
  const busy = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (busy) { console.log(`port ${port} is already in use -- pass free ports`); process.exit(2); }
}
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: process.env.PROBE_SERVE_DIR || path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `editor-side-handle-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1400,1400', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log(`${JOB} ${LABEL}: serving ${ROOT} on ${HP}; server pid ${server.pid}, chrome pid ${chrome.pid}`);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });

let wsUrl;
for (let i = 0; i < 120 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
const evj = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*', '*pages.dev*'] });
// PROBE_SERVE_DIR=<repo>/bspline-frame-builder/dist PROBE_SITE=1: the Pages build as the site serves it (b-spline-gen/html/ at the root)
const APP = process.env.PROBE_SITE ? '' : '/b-spline-gen/html';
const URL = `http://127.0.0.1:${HP}${APP}/bspline_gen_palette.html`;
let _initScript = null;
async function storageOnLoad(clear) {
  if (_initScript) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: _initScript });
  const r = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    try { ${clear ? 'localStorage.clear(); sessionStorage.clear();' : ''} } catch (e) {}
    let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  })();` });
  _initScript = r.result.identifier;
}
const SIZES = {
  'ipad-695': { w: 695, h: 1000, dpr: 2, touch: true },
  'ipad10-portrait': { w: 820, h: 1180, dpr: 2, touch: true },
  'ipad10-landscape': { w: 1180, h: 820, dpr: 2, touch: true },
  phone: { w: 390, h: 844, dpr: 3, touch: true },
  desktop: { w: 1280, h: 800, dpr: 1, touch: false },
};
let SZ;
async function viewport(S) {
  SZ = S;
  await send('Emulation.setDeviceMetricsOverride', { width: S.w, height: S.h, deviceScaleFactor: S.dpr, mobile: !!S.touch });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!S.touch, maxTouchPoints: S.touch ? 5 : 1 });
  await send('Emulation.setEmulatedMedia', { features: S.touch
    ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }]
    : [{ name: 'pointer', value: 'fine' }, { name: 'any-pointer', value: 'fine' }, { name: 'hover', value: 'hover' }, { name: 'any-hover', value: 'hover' }] });
}
async function waitApp() {
  for (let i = 0; i < 120; i++) { await sleep(1000); if (await ev(`!!document.getElementById('viewMode_2d') && !document.getElementById('app-splash-name')?.offsetParent`)) break; }
  for (let i = 0; i < 240; i++) { const d = await ev(`import('${APP}/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
  await sleep(1500);
}
async function load(S, clear = true) { await storageOnLoad(clear); await viewport(S); await send('Page.navigate', { url: URL }); await waitApp(); }
async function shot(rel) {
  const file = path.join(OUT, rel);
  const r = await send('Page.captureScreenshot', { format: 'png' });
  if (r.result?.data) writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  return path.relative(REPO, file).replace(/\\/g, '/');
}
const editorOpen = () => ev(`(() => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; })()`);
async function openEditor() {
  if (!(await editorOpen())) await ev(`(async()=>{ document.getElementById('viewMode_2d')?.click(); await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
  for (let i = 0; i < 60 && !(await ev(`!!window.svgEditor?._sketchLayer && document.querySelectorAll('#editorLayerStackList [data-ed-select]').length > 0`)); i++) await sleep(500);
  await sleep(1000);
}


// what the panel below the list's separator shows, and the list's box
const STATE = `JSON.stringify((() => {
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { y: Math.round(r.top), b: Math.round(r.bottom), h: Math.round(r.height) }; };
  const host = document.getElementById('editorDrawerContent'), split = document.getElementById('editorLayerStackSplit');
  const body = document.getElementById('editorDrawerBody');
  const kids = body ? [...body.querySelectorAll('summary, .section-header, .panel-section-title, h3, label, .control-row, .row')].slice(0, 6).map((e) => ({ t: (e.tagName + '.' + String(e.className)).slice(0, 50), txt: e.textContent.trim().slice(0, 20), ...box(e) })) : null;
  const hb = host.getBoundingClientRect();
  return { vp: [innerWidth, innerHeight], host: box(host), hostClient: host.clientHeight, split: box(split), list: box(document.getElementById('editorLayerStackList')),
    pane: document.getElementById('editorLayerStack').style.getPropertyValue('--ed-list-h'), stored: localStorage.getItem('bspline.editor.layerListHeightPx'),
    bodyBox: box(body), panelVisiblePx: Math.round(hb.bottom - (split ? split.getBoundingClientRect().bottom : 0)), kids };
})())`;
async function drag(fromY, toY, S) {
  const at = await evj(`JSON.stringify((() => { const r = document.getElementById('editorLayerStackSplit').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
  const y0 = at.y, y1 = toY;
  if (S.touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: y0 }] });
    for (let k = 1; k <= 14; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x, y: y0 + (y1 - y0) * k / 14 }] }); await sleep(30); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: y0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: y0, button: 'left', buttons: 1, clickCount: 1 });
    for (let k = 1; k <= 14; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: y0 + (y1 - y0) * k / 14, button: 'left', buttons: 1 }); await sleep(30); }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: y1, button: 'left', buttons: 0, clickCount: 1 });
  }
  await sleep(700);
}
const result = { label: LABEL, job: JOB, sizes: {} };
for (const [name, S] of Object.entries(SIZES)) {
  if (process.env.PROBE_ONLY ? !process.env.PROBE_ONLY.split(',').includes(name) : false) continue;
  await load(S, true);
  await openEditor();
  // Fred's board: Bricks added from the editor
  await ev(`(async () => { const S = await import('${APP}/main/layer-stack.js'); await S.pickAddType('brick', S.ADD_PICKERS[1]); await new Promise(r => setTimeout(r, 3500)); return 1; })()`);
  await sleep(1500);
  const m = { start: await evj(STATE) };
  m.shotStart = await shot(`${LABEL}-${name}-0start.png`);
  if (JOB !== 'measure') {
    await drag(0, S.h + 400, S);
    m.afterDrag = await evj(STATE);
    m.shotDrag = await shot(`${LABEL}-${name}-1dragged.png`);
    // a stored height from a taller screen, then reload
    await ev(`localStorage.setItem('bspline.editor.layerListHeightPx', '5000')`);
    await load(S, false); await openEditor();
    await sleep(1200);
    m.afterRestore = await evj(STATE);
    m.shotRestore = await shot(`${LABEL}-${name}-2restored.png`);
  }
  result.sizes[name] = m;
  console.log(name, JSON.stringify({ start: m.start, afterDrag: m.afterDrag && m.afterDrag.panelVisiblePx, afterRestore: m.afterRestore && m.afterRestore.panelVisiblePx }));
}
result.pageErrors = pageErrors;
writeFileSync(path.join(OUT, `${LABEL}-${JOB}.json`), JSON.stringify(result, null, 1));
console.log('wrote', path.join(OUT, `${LABEL}-${JOB}.json`), 'errors', pageErrors.length);
process.exit(0);
