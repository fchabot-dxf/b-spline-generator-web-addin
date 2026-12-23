// Phone editor sheet: can a finger scroll it with the feature list FOLDED? (owner 2026-12-22, Android phone, live site:
// "The layer panel is still wrong" / "I cant scroll it when its collapsed"). Builds the owner's board (Height 1 (Pixel),
// Bricks + its inner Frame, Layer 1 (Vector) + its inner Layer 1), opens the 2D editor on the Vector layer, and swipes
// the sheet with REAL touch input (CDP Input.dispatchTouchEvent) over the tool grid and over the panel below it, folded and
// unfolded; every scroller's scrollTop before / after the swipe, the element under the finger, its touch-action chain.
//   node tools/repro/phone_stack_scroll.mjs [outDir] [httpPort] [cdpPort] [viewports: 412x915,390x844,1280x800]
// Serves bspline-frame-builder/ with tools/brick-matrix/serve.py; Chrome headless + hidden. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(REPO, '.evidence/scroll'));
const HP = Number(process.argv[3] || 8911), CDP = Number(process.argv[4] || 9511);
const VPS = (process.argv[5] || '412x915,390x844,1280x800').split(',');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const port of [HP, CDP]) {
  const busy = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (busy) { console.log(`port ${port} is already in use -- pass free ports: [outDir] [httpPort] [cdpPort]`); process.exit(2); }
}
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(REPO, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `phone-stack-scroll-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });

let wsUrl;
for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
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
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  try { localStorage.clear(); sessionStorage.removeItem('bspline.editor.drawerHeightPx'); } catch (e) {}
  let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
})();` });
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;

async function viewport(w, h) {
  const phone = w < 800;
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: phone ? 3 : 1, mobile: phone });
  await send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: phone ? 5 : 1 });
  await send('Emulation.setEmulatedMedia', { features: phone ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }] : [] });
}
async function waitApp() {
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await ev(`!!document.getElementById('viewMode_2d') && !document.getElementById('app-splash-name')?.offsetParent`)) break; }
  for (let i = 0; i < 180; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
  await sleep(1500);
}
const click = (elId, wait = 900) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.scrollIntoView({ block: 'nearest' }); b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
const rows = () => ev(`JSON.stringify([...document.querySelectorAll('#editorLayerStackList > [data-stack-key]')].map((c) => ({ key: c.dataset.stackKey, type: c.dataset.stackType || null, name: (c.querySelector('.ed-stack-name, .layer-card-name')?.textContent || '').trim(), subs: [...c.querySelectorAll('.ed-stack-sub')].map((s) => s.textContent.trim()), sel: c.classList.contains('is-selected'), shown: c.getClientRects().length > 0 })))`);
const isFolded = () => ev(`!!document.getElementById('editorLayerStack')?.classList.contains('is-folded')`);
async function unfold() {
  if (!(await isFolded())) return;
  const shown = await ev(`([...document.querySelectorAll('#editorLayerStack [data-ed-select]')].find((b) => b.getClientRects().length) || {}).id || ''`);
  if (shown) await click(shown, 700);
}
async function addKind(kind) {
  await unfold();
  const a = await click('editorLayerStackAddBtn', 600); const b = await click(`editorLayerStackAdd_${kind}`, 2500);
  return `${a}/${b}`;
}

// every scroller on the sheet (and the page): its scrollTop, box, overflow
const SCROLLERS = `(() => {
  const name = (e) => e ? (e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '')) : null;
  const out = [];
  for (const e of [document.scrollingElement, ...document.querySelectorAll("body *")]) {
    const cs = getComputedStyle(e); if (!e.getClientRects().length) continue;
    if (e !== document.scrollingElement && !/(auto|scroll)/.test(cs.overflowY)) continue;
    const r = e.getBoundingClientRect();
    out.push({ el: name(e), scrollTop: Math.round(e.scrollTop), max: e.scrollHeight - e.clientHeight, top: Math.round(r.top), h: Math.round(r.height), overflowY: cs.overflowY, touchAction: cs.touchAction });
  }
  return JSON.stringify(out);
})()`;
// the element under (x, y), its chain to <body>: overflow / touch-action / box
const HIT = (x, y) => `(() => {
  const name = (e) => e ? (e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '')) : null;
  const t = document.elementFromPoint(${x}, ${y}); const chain = [];
  for (let p = t; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); const r = p.getBoundingClientRect();
    chain.push({ el: name(p), touchAction: cs.touchAction, overflowY: cs.overflowY, position: cs.position, top: Math.round(r.top), h: Math.round(r.height), sh: p.scrollHeight, ch: p.clientHeight }); }
  return JSON.stringify(chain);
})()`;
const BOXES = `JSON.stringify(Object.fromEntries(['editorMobileDrawer', 'editorDrawerHandle', 'editorDrawerContent', 'editorLayerStack', 'editorLayerStackList', 'editorDrawerBody', 'editorLayersPanel', 'editorHeightPanel'].map((i) => { const e = document.getElementById(i); if (!e) return [i, null]; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
  return [i, { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), sh: e.scrollHeight, ch: e.clientHeight, st: Math.round(e.scrollTop), overflowY: cs.overflowY, flex: cs.flex, minH: cs.minHeight, maxH: cs.maxHeight, touchAction: cs.touchAction, display: cs.display }]; })))`;

async function swipe(x, y0, y1, steps = 12) {
  const tp = (y) => [{ x, y, radiusX: 4, radiusY: 4, force: 1, id: 1 }];
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(y0) });
  for (let i = 1; i <= steps; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(y0 + ((y1 - y0) * i) / steps) }); await sleep(16); }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(900);
}
async function shot(file) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  if (r.result?.data) writeFileSync(path.join(OUT, file), Buffer.from(r.result.data, 'base64'));
}
async function wheel(x, y, dy) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy }); await sleep(700); }

const OPEN_ALL = (rootSel) => `(async () => { const root = document.querySelector(${JSON.stringify(rootSel)}); if (!root) return 0; let n = 0;
  for (let pass = 0; pass < 2; pass++) for (const h of root.querySelectorAll('.drawer-branch:not(.open) > .drawer-branch-head, .panel:not(.panel-sub) > .panel-header.collapsed')) { if (h.getClientRects().length) { h.click(); n++; await new Promise((r) => setTimeout(r, 120)); } }
  await new Promise((r) => setTimeout(r, 400)); return n; })()`;
const results = {};
for (const vp of VPS) {
  const [w, h] = vp.split('x').map(Number); const phone = w < 800;
  await viewport(w, h); await send('Page.navigate', { url: URL }); await waitApp();
  await click('viewMode_2d', 2500);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  let rs = JSON.parse(await rows());
  console.log(vp, 'rows at start', JSON.stringify(rs.map((r) => `${r.type}:${r.name}[${r.subs.join('|')}]`)));
  // the owner's board: a Pixel (height), Bricks, a Vector (draw) -- add what the fresh board lacks
  for (const kind of ['height', 'brick', 'draw']) if (!rs.some((r) => r.type === kind)) { console.log(vp, 'add', kind, await addKind(kind)); rs = JSON.parse(await rows()); }
  console.log(vp, 'rows', JSON.stringify(rs.map((r) => `${r.type}:${r.name}[${r.subs.join('|')}]`)));
  // select the Vector's inner layer (as the owner's shot: Layer 1 + its inner Layer 1 selected)
  await unfold();
  const drawSub = await ev(`(() => { const c = document.querySelector('#editorLayerStackList > [data-stack-type="draw"]'); const s = c && c.querySelector('.ed-stack-sub [data-ed-select], .ed-stack-sub-pick'); const b = c && c.querySelector(':scope > .layer-card-head [data-ed-select]'); return (s && s.id) || (b && b.id) || ''; })()`);
  console.log(vp, 'pick vector row', drawSub, await click(drawSub, 1500));
  const res = { vp };
  const STATES = phone ? ['folded', 'folded-open', 'unfolded', 'unfolded-open', 'pixel-folded'] : ['desktop', 'desktop-open'];
  for (const state of STATES) {
    if (state === 'pixel-folded') { // the Pixel's split panel (its settings scroll on their own): its row picked, folded
      await unfold();
      const px = await ev(`(() => { const c = document.querySelector('#editorLayerStackList > [data-stack-type="height"]'); const b = c && c.querySelector(':scope > .layer-card-head [data-ed-select]'); return b ? b.id : ''; })()`);
      console.log(vp, 'pick pixel row', px, await click(px, 1500));
    }
    if (phone && /folded$/.test(state) && !state.startsWith('unfolded') && !(await isFolded())) { // a tap on the selected row folds it (layer-stack.js)
      const sid = await ev(`(document.querySelector('#editorLayerStack .ed-stack-sub.is-selected [data-ed-select], #editorLayerStack .ed-stack-sub.is-selected .ed-stack-sub-pick, #editorLayerStack .ed-stack-card.is-selected > .layer-card-head [data-ed-select]') || {}).id || ''`);
      console.log(vp, 'fold via', sid, await click(sid, 900));
      if (!(await isFolded())) console.log(vp, 'fold button', await click('editorLayerStackFold', 900));
    }
    if (phone && state.startsWith('unfolded')) await unfold();
    if (state.endsWith('-open')) console.log(vp, state, 'opened panels:', await ev(OPEN_ALL('#editorLayersPanel')));
    await sleep(800);
    const boxes = JSON.parse(await ev(BOXES));
    console.log(vp, state, 'folded?', await isFolded(), 'boxes', JSON.stringify(boxes));
    await shot(`${w}x${h}-${state}-0-before.png`);
    // swipe points: over the tool grid, and over the panel below it (the drawer body's content), each at mid-width
    const body = boxes.editorDrawerBody, drawer = boxes.editorMobileDrawer;
    const stack = boxes.editorLayerStack;
    const pts = phone ? {
      overStackRow: stack ? Math.round(stack.top + Math.min(40, stack.h / 2)) : null,
      overBodyTop: body ? Math.min(body.bottom - 40, body.top + 60) : null,
      overBodyLow: body ? Math.min(body.bottom, drawer.bottom) - 30 : null, // folded, the body is plain flow (its box runs past the sheet)
    } : { overBodyTop: body ? body.top + 80 : null };
    res[state] = { boxes, swipes: {} };
    let n = 0;
    for (const [where, y] of Object.entries(pts)) {
      if (y == null) continue;
      const x = phone ? Math.round(w / 2) + 30 : w - 118; // desktop: the right-hand column
      const hit = JSON.parse(await ev(HIT(x, y)));
      const before = JSON.parse(await ev(SCROLLERS));
      if (phone) await swipe(x, y, Math.max(drawer.top + 40, y - 260)); else await wheel(x, y, 300);
      const after = JSON.parse(await ev(SCROLLERS));
      const moved = after.map((a) => ({ el: a.el, from: (before.find((b) => b.el === a.el) || {}).scrollTop, to: a.scrollTop, max: a.max })).filter((m) => m.from !== m.to);
      res[state].swipes[where] = { y, hit: hit.slice(0, 8), before, moved };
      console.log(vp, state, where, 'y', y, 'hit', hit.slice(0, 4).map((c) => `${c.el}(${c.touchAction})`).join(' < '));
      console.log(vp, state, where, 'scrollers', JSON.stringify(before.map((b) => `${b.el} ${b.scrollTop}/${b.max} h${b.h}`)));
      console.log(vp, state, where, 'MOVED', JSON.stringify(moved));
      await shot(`${w}x${h}-${state}-${++n}-after-${where}.png`);
      // back to the top for the next swipe
      await ev(`(() => { for (const e of [document.scrollingElement, ...document.querySelectorAll("body *")]) if (e.scrollTop) e.scrollTop = 0; })()`); await sleep(300);
    }
  }
  results[vp] = res;
}
writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ pageErrors, results }, null, 1));
console.log('page errors', pageErrors.length, pageErrors.slice(0, 5));
process.exit(0);
