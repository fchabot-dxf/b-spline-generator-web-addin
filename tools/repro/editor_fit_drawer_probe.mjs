// Editor fit vs the phone drawer (owner 2026-12-23, phone: "the reset view button clips the canvas at the bottom").
// Headless Chrome over CDP on a served copy of the app; a fresh seeded board (the same board every load). Per size it opens
// the 2D editor and reads, after each step, the board's on-screen rect (model 0..W x 0..H through the svg's screen CTM)
// against the VISIBLE canvas (the svg's box, its bottom cut at the drawer's top), plus the floating buttons' rects:
//   open        the editor as it opens (its own fit)
//   fit         a real tap on the canvas-corner fit button
//   raised      the drawer dragged up to half the screen (a real touch drag on its handle), then fit
//   lowered     the drawer dragged back down, then fit
// Sizes: desktop 1280x800, phone 390x844, and phone-urlbar -- Chrome Android with its URL bar SHOWN: the visible viewport
// is 390x788 while CSS 100vh is the LARGE viewport (bar retracted, 844). Headless Chrome has no URL bar (100vh = innerHeight),
// so that row models it: every served .css / .html response has `100vh` rewritten to 844px (100dvh stays the real, visible
// 788), the same split Chrome Android makes (lvh 844 / dvh 788; 56 px = a Pixel's URL bar).
// node tools/repro/editor_fit_drawer_probe.mjs <label> <servedRepoRoot> <outDir> [httpPort] [cdpPort] [boardHeightIn]
// boardHeightIn: type it into the sidebar's board Height before opening the editor (e.g. 14: a tall board, height-bound at peek).
// Serves <servedRepoRoot>/bspline-frame-builder with tools/brick-matrix/serve.py; Chrome headless + hidden; the network to
// workers.dev / pages.dev blocked. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const [LABEL, ROOT_ARG, OUT_ARG] = process.argv.slice(2);
const ROOT = path.resolve(ROOT_ARG || REPO);
const OUT = path.resolve(OUT_ARG || path.join(REPO, '.evidence/editor-fit-drawer'));
const HP = Number(process.argv[5] || 8986), CDP = Number(process.argv[6] || 9586), BOARD_H = Number(process.argv[7] || 0);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const port of [HP, CDP]) {
  const busy = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (busy) { console.log(`port ${port} is already in use -- pass free ports`); process.exit(2); }
}
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `editor-fit-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log(`${LABEL}: serving ${ROOT} on ${HP}; server pid ${server.pid}, chrome pid ${chrome.pid}`);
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
  if (m.method === 'Fetch.requestPaused') { onPaused(m.params); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
let LVH_PX = 0; // > 0: the URL-bar model's large viewport height (100vh rewritten to it)
async function onPaused(p) {
  const r = await send('Fetch.getResponseBody', { requestId: p.requestId });
  let body = r.result?.base64Encoded ? Buffer.from(r.result.body, 'base64').toString('utf8') : (r.result?.body ?? '');
  if (LVH_PX > 0) body = body.replace(/100vh/g, `${LVH_PX}px`);
  await send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: p.responseStatusCode || 200,
    responseHeaders: (p.responseHeaders || []).filter((h) => !/^content-length$/i.test(h.name)), body: Buffer.from(body, 'utf8').toString('base64') });
}
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
const evj = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*', '*pages.dev*'] });
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  try { localStorage.clear(); sessionStorage.clear(); } catch (e) {}
  let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
})();` });

const SIZES = { desktop: { w: 1280, h: 800, dpr: 1, touch: false }, phone: { w: 390, h: 844, dpr: 3, touch: true },
  'phone-urlbar': { w: 390, h: 788, dpr: 3, touch: true, lvh: 844 } };
let SZ = SIZES.desktop;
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
  for (let i = 0; i < 240; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
  await sleep(2500);
}
async function shot(rel) {
  const file = path.join(OUT, rel); mkdirSync(path.dirname(file), { recursive: true });
  const r = await send('Page.captureScreenshot', { format: 'png' });
  if (r.result?.data) writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  return path.relative(REPO, file).replace(/\\/g, '/');
}
async function realTap(sel, wait = 900) {
  const at = await evj(`JSON.stringify((() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
  if (!at) return 'MISSING';
  if (SZ.touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] }); await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
  }
  await sleep(wait);
  return 'ok';
}
/** A real touch drag on the drawer's handle to screen y `toY`. */
async function dragDrawer(toY) {
  const at = await evj(`JSON.stringify((() => { const e = document.getElementById('editorDrawerHandle') || document.querySelector('#editorMobileDrawer [class*=handle]'); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
  if (!at) return 'MISSING';
  const N = 12;
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
  for (let k = 1; k <= N; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x, y: at.y + (toY - at.y) * k / N }] }); await sleep(25); }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(1200);
  return 'ok';
}

// the board's rect on screen vs the visible canvas
const MEASURE = `JSON.stringify((() => {
  const ed = window.svgEditor, svg = ed && ed._draw && ed._draw.node; if (!svg) return null;
  const R = (e) => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); if (!r.width && !r.height) return null; return { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1) }; };
  const m = svg.getScreenCTM(); const P = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m); };
  const a = P(0, 0), z = P(ed._mW, ed._mH);
  const board = { l: +Math.min(a.x, z.x).toFixed(1), t: +Math.min(a.y, z.y).toFixed(1), r: +Math.max(a.x, z.x).toFixed(1), b: +Math.max(a.y, z.y).toFixed(1) };
  const s = R(svg), drawer = R(document.getElementById('editorMobileDrawer'));
  const drawerFixed = drawer && getComputedStyle(document.getElementById('editorMobileDrawer')).position === 'fixed';
  const visBottom = Math.min(s.b, drawerFixed ? drawer.t : Infinity, innerHeight);
  const vis = { l: Math.max(s.l, 0), t: Math.max(s.t, 0), r: Math.min(s.r, innerWidth), b: +visBottom.toFixed(1) };
  return { view: ed._view, mW: ed._mW, mH: ed._mH, board, svg: s, visible: vis, drawer: drawerFixed ? drawer : null,
    drawerVar: getComputedStyle(document.documentElement).getPropertyValue('--drawer-height').trim(),
    container: R(document.getElementById('editorCanvasContainer')),
    innerH: innerHeight,
    modalWin: R(document.querySelector('#svgEditorModal .cad-modal-window')),
    fitBtn: R(document.getElementById('toolFit')), pill: R(document.querySelector('#editorCanvasContainer .view-mode-toggle')),
    clipBottomPx: +(board.b - vis.b).toFixed(1), clipTopPx: +(vis.t - board.t).toFixed(1),
    gapTopPx: +(board.t - vis.t).toFixed(1), gapBottomPx: +(vis.b - board.b).toFixed(1),
    gapLeftPx: +(board.l - vis.l).toFixed(1), gapRightPx: +(vis.r - board.r).toFixed(1) };
})())`;

// the stored board (the session as saveLastSession writes it now, its dirty flag dropped): Fit is view-only, so it must not move
const STORED = `(async () => { const m = await import('/b-spline-gen/html/core/state.js'); m.saveLastSession();
  const s = JSON.parse(localStorage.getItem('splineGenLastSession') || '{}'); delete s.dirty; const t = JSON.stringify(s);
  let x = 2166136261; for (let i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36) + '/' + t.length; })()`;
// every editor header control's rect (tools/repro/editor_tree_probe.mjs HEADER_SIZES + the 2D | 3D pill, owner 2026-12-23: it moved into
// the header) -- inside the header's box and the screen; and where the pill is (header / canvas)
const HEADER = `JSON.stringify((() => { const h = document.getElementById('svgEditorHeader').getBoundingClientRect();
  const ids = ['viewMode_2d_editor', 'viewMode_3d_editor', 'editorBack', 'editorUndo', 'editorRedo', 'editorHeaderMore', 'editorDownload', 'editorClear', 'editorCancel', 'editorApply'];
  const ctl = Object.fromEntries(ids.map((id) => { const e = document.getElementById(id); if (!e || !e.getClientRects().length) return [id, null]; const r = e.getBoundingClientRect(); if (!r.width) return [id, null];
    return [id, { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), inHeader: r.top >= h.top - 1 && r.bottom <= h.bottom + 1 && r.left >= -1 && r.right <= innerWidth + 1 }]; }));
  const pill = document.querySelector('.view-mode-toggle [id$=_editor]')?.parentElement;
  return { headerH: Math.round(h.height), headerTop: Math.round(h.top), pillIn: pill ? (pill.closest('#svgEditorHeader') ? 'header' : pill.closest('#editorCanvasContainer') ? 'canvas' : 'elsewhere') : 'none', ctl }; })())`;
const out = { label: LABEL, sizes: {} };
for (const [name, S] of Object.entries(SIZES)) {
  await viewport(S);
  LVH_PX = S.lvh || 0;
  if (LVH_PX) await send('Fetch.enable', { patterns: [{ urlPattern: '*.css', requestStage: 'Response' }, { urlPattern: '*.html', requestStage: 'Response' }] });
  else await send('Fetch.disable');
  await send('Page.navigate', { url: URL });
  await waitApp();
  if (BOARD_H > 0) {
    await ev(`(() => { const i = document.getElementById('heightIn'); i.value = '${BOARD_H}'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    await sleep(5000);
  }
  await realTap('#viewMode_2d', 3500);
  for (let i = 0; i < 40 && !(await ev(`!!window.svgEditor?._draw && !!document.getElementById('toolFit')?.getClientRects().length`)); i++) await sleep(500);
  await sleep(1200);
  const rows = {};
  rows.storedAtOpen = await ev(STORED);
  rows.open = await evj(MEASURE); rows.open.shot = await shot(`${LABEL}/${name}-open.png`);
  rows.header = await evj(HEADER); console.log(name, 'header', JSON.stringify(rows.header));
  await realTap('#toolFit'); rows.fit = await evj(MEASURE); rows.fit.shot = await shot(`${LABEL}/${name}-fit.png`);
  if (S.touch) {
    rows.raisedDrag = await dragDrawer(Math.round(S.h * 0.45));
    rows.raisedNoFit = await evj(MEASURE); rows.raisedNoFit.shot = await shot(`${LABEL}/${name}-raised-nofit.png`);
    await realTap('#toolFit'); rows.raised = await evj(MEASURE); rows.raised.shot = await shot(`${LABEL}/${name}-raised-fit.png`);
    rows.loweredDrag = await dragDrawer(S.h - 40);
    await realTap('#toolFit'); rows.lowered = await evj(MEASURE); rows.lowered.shot = await shot(`${LABEL}/${name}-lowered-fit.png`);
  }
  rows.storedAfterFits = await ev(STORED);
  console.log(name, 'stored board at open', rows.storedAtOpen, 'after the fits / drags', rows.storedAfterFits, rows.storedAtOpen === rows.storedAfterFits ? 'SAME' : 'CHANGED');
  out.sizes[name] = rows;
  for (const [k, v] of Object.entries(rows)) if (v && typeof v === 'object') console.log(name, k, 'board', JSON.stringify(v.board), 'visible', JSON.stringify(v.visible), 'drawer', JSON.stringify(v.drawer), 'modalWin', JSON.stringify(v.modalWin), 'innerH', v.innerH, 'var', v.drawerVar, 'clipBottom', v.clipBottomPx, 'gapT/B/L/R', v.gapTopPx, v.gapBottomPx, v.gapLeftPx, v.gapRightPx);
}
out.pageErrors = pageErrors;
writeFileSync(path.join(OUT, `${LABEL}.json`), JSON.stringify(out, null, 1));
console.log('errors', pageErrors.length, pageErrors.slice(0, 5));
process.exit(0);
