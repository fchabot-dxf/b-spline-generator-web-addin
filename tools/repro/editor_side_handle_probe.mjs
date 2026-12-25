// Editor side-handle probe (Fred 2026-12-25, his iPad shot: "Need a handle for side bar too and where is the new feature
// button?"). Headless Chrome over CDP on a served copy of the app; per size (iPad portrait 1024x1366 touch, iPad landscape
// 1366x1024 touch, desktop 1280x800) it opens the 2D editor and reads:
//   plus   the editor title line's + (#editorLayerStackAddGrid / #editorLayerStackAdd / #editorLayerStackAddBtn): in the DOM?
//          its box, its computed display / visibility / opacity, every ancestor that hides or clips it
//   side   the boundary between the canvas and the right column: a separator there? its box, its grip; the column's width
//   drag   (job drag) a real pointer drag of the vertical separator 120 px to the left: the column's width before / after,
//          the stored width, then a reload: the width kept
// Shots: <outDir>/<label>-<size>.png (+ -drag.png).
// node tools/repro/editor_side_handle_probe.mjs <job: measure|drag> <label> <servedRepoRoot> <outDir> [httpPort] [cdpPort]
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
  'ipad-portrait': { w: 1024, h: 1366, dpr: 2, touch: true },
  'ipad10-portrait': { w: 820, h: 1180, dpr: 2, touch: true }, // Fred's iPad (10th gen): 820x1180 CSS px
  'ipad10-landscape': { w: 1180, h: 820, dpr: 2, touch: true },
  'ipad-landscape': { w: 1366, h: 1024, dpr: 2, touch: true },
  desktop: { w: 1280, h: 800, dpr: 1, touch: false },
  phone: { w: 390, h: 844, dpr: 3, touch: true, only: true }, // (PROBE_ONLY=phone) the drawer keeps its own handles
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

const MEASURE = `JSON.stringify((() => {
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const cs = (e, keys) => { if (!e) return null; const s = getComputedStyle(e); return Object.fromEntries(keys.map((k) => [k, s[k]])); };
  const K = ['display', 'visibility', 'opacity', 'overflow', 'width', 'height', 'position'];
  const hiders = (e) => { const out = []; for (let n = e; n && n !== document.documentElement; n = n.parentElement) { const s = getComputedStyle(n);
    if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0' || (s.overflow !== 'visible' && s.overflow !== 'visible visible')) out.push({ el: (n.id ? '#' + n.id : n.tagName.toLowerCase()) + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\\s+/).join('.') : ''), display: s.display, visibility: s.visibility, opacity: s.opacity, overflow: s.overflow, box: box(n) }); } return out; };
  const grid = document.getElementById('editorLayerStackAddGrid');
  const wrap = document.getElementById('editorLayerStackAdd');
  const chip = document.getElementById('editorLayerStackAddBtn');
  const head = document.querySelector('#editorLayerStack .ed-stack-head');
  const hit = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); if (!r.width) return 'zero-size'; const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t ? ((t.id ? '#' + t.id : t.tagName.toLowerCase()) + (t === e || e.contains(t) ? ' (itself)' : ' (COVERED)')) : 'offscreen'; };
  const side = document.getElementById('editorSideSplit');
  const right = document.getElementById('editorDrawerContent');
  const canvas = document.getElementById('editorSVGContainer');
  return {
    viewport: [innerWidth, innerHeight], coarse: matchMedia('(pointer: coarse)').matches,
    head: { box: box(head), html: head ? head.outerHTML.slice(0, 700) : null, children: head ? [...head.children].map((c) => ({ id: c.id, cls: c.className, box: box(c), display: getComputedStyle(c).display })) : null },
    grid: grid ? { box: box(grid), childCount: grid.childElementCount, style: cs(grid, K), parentId: grid.parentElement && grid.parentElement.id, parentCls: grid.parentElement && grid.parentElement.className } : 'MISSING',
    wrap: wrap ? { box: box(wrap), style: cs(wrap, K), parent: wrap.parentElement && (wrap.parentElement.id || wrap.parentElement.className), hiders: hiders(wrap) } : 'MISSING',
    chip: chip ? { box: box(chip), style: cs(chip, K), text: chip.textContent.trim().slice(0, 40), hit: hit(chip), hiders: hiders(chip) } : 'MISSING',
    side: side ? { box: box(side), role: side.getAttribute('role'), orient: side.getAttribute('aria-orientation'), style: cs(side, ['display', 'cursor', 'touchAction']), grip: box(side.querySelector('.editor-drawer-grip')), hit: hit(side),
      hitLeftEdge: (() => { const r = side.getBoundingClientRect(); if (!r.width) return 'zero-size'; const t = document.elementFromPoint(r.left + 2, r.top + r.height / 2); return t === side || side.contains(t) ? 'itself' : (t && (t.id || t.tagName)); })() } : 'MISSING',
    right: box(right), rightStyle: cs(right, ['display', 'width', 'flexBasis']), canvas: box(canvas),
    rightPanels: [...document.querySelectorAll('#svgEditorModal .cad-modal-body > *')].map((c) => ({ id: c.id, cls: String(c.className).slice(0, 60), box: box(c), display: getComputedStyle(c).display })),
    mainResizer: (() => { const r = document.getElementById('resizer'); return r ? { box: box(r), grip: box(r.querySelector('.editor-drawer-grip')), display: getComputedStyle(r).display } : 'MISSING'; })(),
  };
})())`;

const result = { label: LABEL, job: JOB, sizes: {} };
for (const [name, S] of Object.entries(SIZES)) {
  if (process.env.PROBE_ONLY ? !process.env.PROBE_ONLY.split(',').includes(name) : S.only) continue;
  await load(S, true);
  const before = await evj(MEASURE.replace('JSON.stringify((() => {', 'JSON.stringify((() => {'));
  const sidebarShot = await shot(`${LABEL}-${name}-main.png`);
  await openEditor();
  // PROBE_BOARD=pixel: Fred's board -- a Pixel feature added from the editor (its Layer 1 row selected)
  if (process.env.PROBE_BOARD === 'pixel') { await ev(`(async () => { const S = await import('${APP}/main/layer-stack.js'); await S.pickAddType('height', S.ADD_PICKERS[1]); await new Promise(r => setTimeout(r, 2500)); return 1; })()`); await sleep(800); }
  const m = await evj(MEASURE);
  m.mainResizerBeforeEditor = before.mainResizer;
  m.shot = await shot(`${LABEL}-${name}.png`);
  m.sidebarShot = sidebarShot;
  if (JOB === 'drag' && m.side && m.side !== 'MISSING' && m.side.box) {
    const x0 = m.side.box.x + m.side.box.w / 2, y0 = m.side.box.y + m.side.box.h / 2, dx = -120;
    const w0 = m.right && m.right.w;
    if (S.touch) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
      for (let k = 1; k <= 10; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * k / 10, y: y0 }] }); await sleep(30); }
      m.midDragShot = await shot(`${LABEL}-${name}-middrag.png`);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0 });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', buttons: 1, clickCount: 1 });
      for (let k = 1; k <= 10; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + dx * k / 10, y: y0, button: 'left', buttons: 1 }); await sleep(30); }
      m.midDragShot = await shot(`${LABEL}-${name}-middrag.png`);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x0 + dx, y: y0, button: 'left', buttons: 0, clickCount: 1 });
    }
    await sleep(600);
    const after = await evj(MEASURE);
    m.drag = { widthBefore: w0, widthAfter: after.right && after.right.w, stored: await ev(`JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter(k => /width|split|resiz/i.test(k)).map(k => [k, localStorage.getItem(k)])))`), afterShot: await shot(`${LABEL}-${name}-drag.png`) };
    await load(S, false); await openEditor();
    const re = await evj(MEASURE);
    m.drag.widthAfterReload = re.right && re.right.w;
  }
  result.sizes[name] = m;
  console.log(name, JSON.stringify({ plus: m.chip === 'MISSING' ? 'MISSING' : m.chip.box, grid: m.grid === 'MISSING' ? 'MISSING' : m.grid.childCount, side: m.side === 'MISSING' ? 'MISSING' : m.side.box, right: m.right, drag: m.drag }));
}
result.pageErrors = pageErrors;
writeFileSync(path.join(OUT, `${LABEL}-${JOB}.json`), JSON.stringify(result, null, 1));
console.log('wrote', path.join(OUT, `${LABEL}-${JOB}.json`), 'errors', pageErrors.length);
process.exit(0);
