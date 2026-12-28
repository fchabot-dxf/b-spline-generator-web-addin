// Editor side-handle probe (Fred 2026-12-25, his iPad shot: "Need a handle for side bar too and where is the new feature
// button?"). Headless Chrome over CDP on a served copy of the app; per size (iPad portrait 1024x1366 touch, iPad landscape
// 1366x1024 touch, desktop 1280x800) it opens the 2D editor and reads:
//   plus   the editor title line's + (#editorLayerStackAddGrid / #editorLayerStackAdd / #editorLayerStackAddBtn): in the DOM?
//          its box, its computed display / visibility / opacity, every ancestor that hides or clips it
//   side   the boundary between the canvas and the right column: a separator there? its box, its grip; the column's width
//   drag   (job drag) a real pointer drag of the vertical separator 120 px to the left: the column's width before / after,
//          the stored width, then a reload: the width kept
// Shots: <outDir>/<label>-<size>.png (+ -drag.png).
// node tools/repro/layout_add_menu_probe.mjs <job: measure|drag> <label> <servedRepoRoot> <outDir> [httpPort] [cdpPort]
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
    let s = ${globalThis.__SEED || 12345}; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  })();` });
  _initScript = r.result.identifier;
}
const SIZES = { phone: { w: 390, h: 844, dpr: 1, touch: true } };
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



const mouseTap = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
};
const realTap = async (id) => {
  const at = await evj(`JSON.stringify((()=>{ const e=document.getElementById(${JSON.stringify(id)}); if(!e) return { miss: 'MISSING' }; if(e.disabled) return { miss: 'DISABLED' };
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r=e.getBoundingClientRect(); if(!r.width || !r.height) return { miss: 'HIDDEN' };
    const x=r.left+r.width/2, y=r.top+r.height/2; const h=document.elementFromPoint(x, y);
    return h && (h===e || e.contains(h)) ? { x, y } : { miss: 'COVERED by ' + (h ? (h.id || String(h.className || h.tagName)) : 'nothing') }; })())`);
  if (at.miss) return at.miss;
  await mouseTap(at.x, at.y); return 'ok';
};
const MENU = `JSON.stringify((()=>{ const g=document.getElementById('editorLayerStackAddGrid'), b=document.getElementById('editorLayerStackAddBtn'), h=document.getElementById('editorLayerStackAdd_height');
  const r=(e)=>e?(({left,top,width,height})=>[Math.round(left),Math.round(top),Math.round(width),Math.round(height)])(e.getBoundingClientRect()):null;
  const cs=g?getComputedStyle(g):null; return { gridDisplay: g&&g.style.display, cssDisplay: cs&&cs.display, vis: cs&&cs.visibility, grid: r(g), btn: r(b), item: r(h), expanded: b&&b.getAttribute('aria-expanded'),
    drawerH: Math.round(document.getElementById('editorMobileDrawer').getBoundingClientRect().height), folded: document.getElementById('editorLayerStack').classList.contains('is-folded'),
    rows: [...document.querySelectorAll('#editorLayerStackList > [data-stack-type]')].map((c)=>c.dataset.stackType) }; })())`;
const rowIdFor = (kind) => ev(`(()=>{ const kind=${JSON.stringify(kind)}; if (kind === 'frame') return document.getElementById('edStackRow_frame') ? 'edStackRow_frame' : '';
  const ed=window.svgEditor, act=ed && ed._activeLayer != null ? String(ed._activeLayer) : null;
  const cards=[...document.querySelectorAll('#editorLayerStackList > [data-stack-type="' + kind + '"]')];
  const holds=(x) => act && (x.dataset.stackKey === 'layer:' + act || (x.dataset.stackMembers || '').split('|').includes('layer:' + act));
  const c=cards.find(holds) || cards[0];
  const b=c && c.querySelector(':scope > .layer-card-head [data-ed-select]'); return b ? b.id : ''; })()`);
async function pickLayerRow(kind, wait = 900) {
  if (await ev(`!!document.getElementById('editorLayerStack')?.classList.contains('is-folded')`)) { await realTap('editorLayerStackPathToggle'); await sleep(400); }
  for (let i = 0, last = null; i < 30; i++) { const top = await ev(`Math.round(document.getElementById('editorLayerStackList')?.getBoundingClientRect().top ?? -1)`); if (top === last) break; last = top; await sleep(120); }
  const id = await rowIdFor(kind);
  if (!id) {
    if (kind === 'frame') return 'no Frame row';
    await ev(`(() => { window.__fr = []; const t1 = performance.now(); let last = ''; const tick = () => { const b = document.getElementById('editorLayerStackAddBtn'), c = document.getElementById('editorDrawerContent'), l = document.getElementById('editorLayerStackList'); if (b && c) { const x = b.getBoundingClientRect(); const h = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
      const row = [Math.round(x.top), c.scrollTop, Math.round(l.getBoundingClientRect().height), (h && (h.id || h.className) || '').toString().slice(0, 24)]; const k = row.join('|'); if (k !== last) { last = k; window.__fr.push([Math.round(performance.now() - t1), ...row]); } } if (performance.now() - t1 < 900) requestAnimationFrame(tick); }; requestAnimationFrame(tick); return 1; })()`);
    const a = await realTap('editorLayerStackAddBtn'); await sleep(500);
    const mid = await evj(MENU);
    const b = await realTap(`editorLayerStackAdd_${kind}`); await sleep(wait + 1500);
    const fr = await evj('JSON.stringify(window.__fr)'); return { a, b, mid, fr };
  }
  const r = await realTap(id); await sleep(wait); return { r };
}
const setDrawer = (state) => ev(`(async () => { const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms)); const drawer=document.getElementById('editorMobileDrawer'); const dr=await import('${APP}/editor/editor-drawer.js');
  drawer.style.height=(${JSON.stringify(state)}==='peek'?96:dr.drawerHeightPx(${JSON.stringify(state)}, window.innerHeight))+'px'; await sleep(500); return 1; })()`);
const N = Number(process.env.PROBE_N || 12);
const results = [];
for (let n = 0; n < N; n++) {
  globalThis.__SEED = 1000 + n * 7919;
  await load(SIZES.phone, true);
  await openEditor();
  const out = { n, steps: [] };
  for (const kind of ['frame', 'draw', 'lattice', 'brick', 'height']) {
    const r = await pickLayerRow(kind);
    out.steps.push({ kind, ...(typeof r === 'object' ? { a: r.a, b: r.b, r: r.r, midItem: r.mid && r.mid.item, midDisp: r.mid && r.mid.gridDisplay, fr: r.fr } : { r }) });
    if (kind === 'height') break;
    for (const st of ['peek', 'half', 'full']) await setDrawer(st);
  }
  results.push(out);
  const last = out.steps[out.steps.length - 1];
  console.log(JSON.stringify({ n, last: last.b === 'ok' ? { b: 'ok' } : last }));
}
writeFileSync(path.join(OUT, `${LABEL}-loop.json`), JSON.stringify(results, null, 1));
console.log('bad', results.filter((r) => { const l = r.steps[r.steps.length - 1]; return l.b !== undefined && l.b !== 'ok'; }).length, 'of', results.length, 'errors', pageErrors.length);
process.exit(0);
