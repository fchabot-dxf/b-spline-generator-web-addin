// 2D editor audit (owner 2026-12-22: "Make a full audit of the 2d editor sidebar and toolbar"). READ-ONLY: it changes no app
// code; it builds a board like Fred's (Height 1, Bricks + Frame, a Vector with an inner layer, a Mesh, a Lattice), then for
// every size x every feature row MEASURES the editor's right panel / phone drawer and its tool bars:
//   reach    every scroller's scrollHeight / clientHeight / scrollTop before and after a REAL swipe (CDP touch on a phone,
//            mouse wheel on a computer), with the phone list folded and unfolded; controls nobody can bring on screen
//   targets  shown controls under 28 px (either side) on a coarse pointer
//   overlap  a control covered by another (elementFromPoint at its centre) or cut by an overflow ancestor
//   jumps    the y movement of a fixed reference element after a tap on a row, a fold, a tool
//   folds    title and chevron each open AND close; the state after a feature switch
//   type     shown text under 11 px, truncated labels (ellipsis / overflow)
//   focus    a Tab press: is the focused control drawn differently (outline / box-shadow)
//   load     tap 2D -> editor usable, the loading card sampled per rAF
// node tools/repro/editor_audit.mjs [outDir] [httpPort] [cdpPort] [sizes,comma] [types,comma]
// Sizes: phone390 phone412 tablet desktop fusion. Types: vector pixel mesh lattice bricks frame.
// Serves bspline-frame-builder/ with tools/brick-matrix/serve.py; Chrome headless + hidden; seeded Math.random, cleared
// storage, the network to workers.dev blocked. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(REPO, '.evidence/audit'));
const HP = Number(process.argv[3] || 8941), CDP = Number(process.argv[4] || 9541);
const SIZES_ARG = (process.argv[5] || 'phone390,phone412,tablet,desktop,fusion').split(',');
const TYPES_ARG = (process.argv[6] || 'vector,pixel,mesh,lattice,bricks,frame').split(',');
const PHASE = process.env.AUDIT_PHASE || 'full';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const port of [HP, CDP]) {
  const busy = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (busy) { console.log(`port ${port} is already in use -- pass free ports`); process.exit(2); }
}
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(REPO, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `editor-audit-chrome-${CDP}`);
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
const evj = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*', '*pages.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  try { localStorage.clear(); sessionStorage.clear(); } catch (e) {}
  let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
})();` });
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;

const SIZES = {
  phone390: { w: 390, h: 844, dpr: 3, touch: true },
  phone412: { w: 412, h: 915, dpr: 3, touch: true },
  tablet: { w: 768, h: 1024, dpr: 2, touch: true },
  desktop: { w: 1280, h: 800, dpr: 1, touch: false },
  fusion: { w: 1000, h: 850, dpr: 1, touch: false, fusion: true },
};
let SZ = null;
async function viewport(S) {
  SZ = S;
  await send('Emulation.setDeviceMetricsOverride', { width: S.w, height: S.h, deviceScaleFactor: S.dpr, mobile: !!S.touch });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!S.touch, maxTouchPoints: S.touch ? 5 : 1 });
  await send('Emulation.setEmulatedMedia', { features: S.touch
    ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }]
    : [{ name: 'pointer', value: 'fine' }, { name: 'any-pointer', value: 'fine' }, { name: 'hover', value: 'hover' }, { name: 'any-hover', value: 'hover' }] });
}
async function waitApp() {
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await ev(`!!document.getElementById('viewMode_2d') && !document.getElementById('app-splash-name')?.offsetParent`)) break; }
  for (let i = 0; i < 180; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
  await sleep(1500);
}
async function load(S) {
  await viewport(S); await send('Page.navigate', { url: URL }); await waitApp();
  if (S.fusion) await ev(`document.body.classList.add('fusion-mode'), 1`);
}
async function shot(rel) {
  const file = path.join(OUT, rel); mkdirSync(path.dirname(file), { recursive: true });
  const r = await send('Page.captureScreenshot', { format: 'png' });
  if (r.result?.data) writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  return path.relative(REPO, file).replace(/\\/g, '/');
}
const click = (sel, wait = 700) => ev(`(async()=>{ const b=document.querySelector(${JSON.stringify(sel)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
/** A real tap / click at an element's centre (CDP input, so the hit test and the gesture code run). */
async function realTap(sel, wait = 700) {
  const at = await evj(`JSON.stringify((() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
  if (!at) return 'MISSING';
  if (SZ.touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
    await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
  }
  await sleep(wait);
  return 'ok';
}
/** A real swipe up by `dy` px starting at (x, y): touch on a phone/tablet, wheel on a computer. */
async function realSwipe(x, y, dy) {
  if (SZ.touch) {
    const steps = 12;
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= steps; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - (dy * i) / steps }] }); await sleep(16); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy });
  }
  await sleep(600);
}

// ---------------------------------------------------------------- the board like Fred's
// a tiny binary STL (a tetrahedron 40 x 40 x 10 mm): the Mesh feature without a download
const STL_JS = `(() => { const tris = [[[0,0,0],[40,0,0],[20,40,0]],[[0,0,0],[20,40,0],[20,15,10]],[[0,0,0],[20,15,10],[40,0,0]],[[40,0,0],[20,15,10],[20,40,0]]];
  const b = new ArrayBuffer(84 + 50 * tris.length), v = new DataView(b); v.setUint32(80, tris.length, true);
  tris.forEach((t, i) => { const o = 84 + 50 * i; t.forEach((p, j) => p.forEach((c, k) => v.setFloat32(o + 12 + j * 12 + k * 4, c, true))); }); return b; })()`;
async function rows() {
  return evj(`JSON.stringify([...document.querySelectorAll('#editorLayerStackList [data-ed-select]')].map((b) => ({ id: b.id, key: b.dataset.edSelect, sub: b.dataset.edSub ?? null,
    type: b.closest('[data-stack-type]')?.dataset.stackType || (b.closest('[data-stack-fixed]') ? 'fixed:' + b.closest('[data-stack-fixed]').dataset.stackFixed : null), text: (b.textContent || '').trim().slice(0, 30) })))`);
}
async function openEditor() {
  // the load measure: tap 2D -> the editor usable (modal up, the sketch layer, the stack rows), the loading card per rAF
  await ev(`window.__aud = { t0: 0, card: [], done: 0 }; 1`);
  const t = await evj(`(async () => {
    const A = window.__aud; const L = await import('/b-spline-gen/html/core/loading-signal.js');
    const usable = () => { const m = document.getElementById('svgEditorModal'); return m && getComputedStyle(m).display !== 'none' && !!window.svgEditor?._sketchLayer && document.querySelectorAll('#editorLayerStackList [data-ed-select]').length > 0; };
    let frames = 0; const samp = () => { const s = L.currentLoadingStage(); const el = document.getElementById('loading-stage'); A.card.push({ t: Math.round(performance.now() - A.t0), stage: s ? s.id : null, shown: !!(el && !el.hidden && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') }); frames++; if (!A.done && frames < 2000) requestAnimationFrame(samp); };
    A.t0 = performance.now(); requestAnimationFrame(samp);
    document.getElementById('viewMode_2d').click();
    const clickMs = Math.round(performance.now() - A.t0);
    for (let i = 0; i < 600 && !usable(); i++) await new Promise((r) => setTimeout(r, 25));
    A.done = 1; const ms = Math.round(performance.now() - A.t0);
    const firstCard = A.card.find((c) => c.shown); const longGaps = []; for (let i = 1; i < A.card.length; i++) { const g = A.card[i].t - A.card[i - 1].t; if (g > 100) longGaps.push({ at: A.card[i - 1].t, gap: g, cardBefore: A.card[i - 1].shown }); }
    return JSON.stringify({ clickReturnedMs: clickMs, usableMs: ms, usable: usable(), firstCardMs: firstCard ? firstCard.t : null, frames: A.card.length, longFrames: longGaps.slice(0, 8) });
  })()`);
  await sleep(1200);
  return t;
}
async function buildBoard() {
  const log = [];
  const have = async () => (await rows()).map((r) => r.type);
  log.push({ start: await have() });
  const add = async (type) => ev(`(async () => { const S = await import('/b-spline-gen/html/main/layer-stack.js'); const k = await S.pickAddType(${JSON.stringify(type)}, S.ADD_PICKERS[1]); await new Promise(r => setTimeout(r, 1500)); return String(k); })()`);
  let h = await have();
  if (!h.includes('height')) log.push({ add: 'height', key: await add('height') });
  h = await have(); if (!h.includes('brick')) log.push({ add: 'brick', key: await add('brick') });
  h = await have(); if (!h.includes('draw')) log.push({ add: 'draw', key: await add('draw') });
  // a Vector inner layer: select the Vector row, then + Layer
  const vec = (await rows()).find((r) => r.type === 'draw' && r.sub == null);
  if (vec) { await click('#' + vec.id, 1200); log.push({ innerLayer: await ev(`(async () => { const S = await import('/b-spline-gen/html/main/layer-stack.js'); const m = await S.addVectorLayer(); await new Promise(r => setTimeout(r, 1200)); return String(m && (m.id || m)); })()`) }); }
  h = await have(); if (!h.includes('lattice')) log.push({ add: 'lattice', key: await add('lattice') });
  // a GENERATED Lattice (AUDIT_GEN_LATTICE=1): until its first Generate a Lattice is a plain drawing layer (layer-stack.js lattice.add)
  if (process.env.AUDIT_GEN_LATTICE) log.push({ latticeGenerate: await ev(`(async () => { document.getElementById('toolLattice')?.click(); await new Promise(r => setTimeout(r, 1200)); const g = document.getElementById('latticeGenerate'); if (!g) return 'no button'; g.click(); await new Promise(r => setTimeout(r, 6000)); return 'ok'; })()`) });
  h = await have(); if (!h.includes('stl')) log.push({ add: 'stl', key: await ev(`(async () => { const M = await import('/b-spline-gen/html/main/stl-panel.js'); const r = M.addStlFromBuffer(${STL_JS}, 'Tetra.stl'); await new Promise(r => setTimeout(r, 2500)); const S = await import('/b-spline-gen/html/main/layer-stack.js'); S.refreshLayerStack?.(); await new Promise(r => setTimeout(r, 500)); return String(r && (r.id || r)); })()`) });
  log.push({ end: await rows() });
  return log;
}


// ---------------------------------------------------------------- the page-side measures (injected as a function, no escaping)
function pageLib() {
  const A = (window.__A = window.__A || {});
  const R = (v) => Math.round(v * 10) / 10;
  A.name = (e) => {
    if (!e || e.nodeType !== 1) return String(e);
    if (e.id) return '#' + e.id;
    const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter((c) => !/^(active|open|is-|armed|collapsed)/.test(c)).slice(0, 2).join('.') : '';
    let p = e.parentElement, anc = '';
    for (let i = 0; p && i < 4; i++, p = p.parentElement) if (p.id) { anc = '#' + p.id + ' '; break; }
    return anc + e.tagName.toLowerCase() + (cls ? '.' + cls : '');
  };
  A.shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  A.modal = () => document.getElementById('svgEditorModal');
  A.CTRL = 'button, input:not([type=hidden]), select, textarea, a[href], [role=button], [role=tab], [onclick], .drawer-branch-caret, .lattice-section-chevron, summary';
  A.controls = (root) => [...(root || A.modal()).querySelectorAll(A.CTRL)].filter((e) => A.shown(e) && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0 && !e.closest('[hidden]') && !e.closest('#editorToolBarParked'));
  A.clipChain = (e) => { const out = []; for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') out.push(p); } return out; };
  /** the part of e's box a user can see: e's rect cut by every clipping ancestor and the viewport */
  A.visRect = (e) => {
    const b = e.getBoundingClientRect(); let l = b.left, t = b.top, r = b.right, bo = b.bottom;
    for (const p of A.clipChain(e)) { const q = p.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); r = Math.min(r, q.right); bo = Math.min(bo, q.bottom); }
    l = Math.max(l, 0); t = Math.max(t, 0); r = Math.min(r, innerWidth); bo = Math.min(bo, innerHeight);
    return { l, t, r, b: bo, w: Math.max(0, r - l), h: Math.max(0, bo - t), frac: b.width * b.height > 0 ? Math.max(0, r - l) * Math.max(0, bo - t) / (b.width * b.height) : 0 };
  };
  /** a control is usable here when part of it is visible AND the hit test at that part's centre lands on it */
  A.hitOk = (e, v) => { if (v.w < 2 || v.h < 2) return false; const h = document.elementFromPoint(v.l + v.w / 2, v.t + v.h / 2); return !!h && (h === e || e.contains(h) || (h.tagName === 'LABEL' && h.contains(e)) || (!!e.closest('label') && h.closest('label') === e.closest('label'))); };
  A.resetSeen = (rootSel) => { A.seen = new Map(); A.rootSel = rootSel; return A.markSeen(); };
  A.markSeen = () => { const root = document.querySelector(A.rootSel); if (!root) return 0; let n = 0;
    for (const e of A.controls(root)) { const k = A.name(e) + '|' + (e.textContent || e.value || '').trim().slice(0, 20); const v = A.visRect(e); const ok = v.frac >= 0.5 && A.hitOk(e, v); const cur = A.seen.get(k); if (!cur) A.seen.set(k, { ok, e, w: R(e.getBoundingClientRect().width), h: R(e.getBoundingClientRect().height) }); else if (ok) cur.ok = true; if (ok) n++; }
    return n; };
  A.unseen = () => [...A.seen.entries()].filter(([k, v]) => !v.ok && !v.e.closest('#editorLayerStack')).map(([k, v]) => { const b = v.e.getBoundingClientRect(); const vr = A.visRect(v.e); const hit = vr.w > 1 && vr.h > 1 ? document.elementFromPoint(vr.l + vr.w / 2, vr.t + vr.h / 2) : null; return { k, w: v.w, h: v.h, top: R(b.top), visFrac: R(vr.frac), hitBy: hit ? A.name(hit) : null, clipBy: A.clipChain(v.e).slice(0, 2).map(A.name) }; });
  A.scrollers = () => [...A.modal().querySelectorAll('*')].filter((p) => { if (!A.shown(p)) return false; const cs = getComputedStyle(p); return (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1) || (/(auto|scroll)/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1); })
    .map((p) => { const b = p.getBoundingClientRect(); return { el: A.name(p), sH: p.scrollHeight, cH: p.clientHeight, sT: Math.round(p.scrollTop), sW: p.scrollWidth, cW: p.clientWidth, sL: Math.round(p.scrollLeft), top: R(b.top), bottom: R(b.bottom), oy: getComputedStyle(p).overflowY, ox: getComputedStyle(p).overflowX, touchAction: getComputedStyle(p).touchAction }; });
  A.targets = (rootSel) => { const root = rootSel ? document.querySelector(rootSel) : A.modal(); const out = new Map();
    for (const e of A.controls(root)) { const b = e.getBoundingClientRect(); if (b.width >= 28 && b.height >= 28) continue; if (b.right < -500 || b.width <= 2) continue;
      const k = A.name(e); const cur = out.get(k); if (cur) { cur.n++; continue; } out.set(k, { el: k, w: R(b.width), h: R(b.height), n: 1, onScreen: A.visRect(e).frac > 0, text: (e.getAttribute('aria-label') || e.title || e.textContent || e.value || '').trim().slice(0, 24) }); }
    return [...out.values()]; };
  A.overlap = (rootSel) => { const root = rootSel ? document.querySelector(rootSel) : A.modal(); const out = [];
    for (const e of A.controls(root)) { const b = e.getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight || b.right < 0 || b.left > innerWidth) continue;
      const v = A.visRect(e); if (v.frac <= 0.02) continue;
      // a cut by an ancestor that can NOT scroll it into view (overflow hidden / clip, nothing to scroll)
      for (const p of A.clipChain(e)) { const q = p.getBoundingClientRect(); const cs = getComputedStyle(p); const scrollY = /(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1; const scrollX = /(auto|scroll)/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1;
        const cutY = Math.max(0, q.top - b.top) + Math.max(0, b.bottom - q.bottom), cutX = Math.max(0, q.left - b.left) + Math.max(0, b.right - q.right);
        if ((cutY > 2 && !scrollY) || (cutX > 2 && !scrollX)) { out.push({ type: 'clipped', el: A.name(e), by: A.name(p), cutY: R(cutY), cutX: R(cutX), rect: [R(b.left), R(b.top), R(b.width), R(b.height)] }); break; } }
      if (v.w >= 2 && v.h >= 2 && !A.hitOk(e, v)) { const h = document.elementFromPoint(v.l + v.w / 2, v.t + v.h / 2); out.push({ type: 'covered', el: A.name(e), by: A.name(h), z: h ? getComputedStyle(h).zIndex : null, rect: [R(b.left), R(b.top), R(b.width), R(b.height)] }); } }
    return out; };
  A.sticky = () => [...A.modal().querySelectorAll('*')].filter((e) => A.shown(e) && getComputedStyle(e).position === 'sticky').map((e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { el: A.name(e), top: cs.top, z: cs.zIndex, rTop: R(b.top), h: R(b.height), margin: cs.margin }; });
  A.tiny = (rootSel) => { const root = rootSel ? document.querySelector(rootSel) : A.modal(); const out = new Map();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = walker.nextNode())) { const t = n.nodeValue.trim(); if (!t) continue; const e = n.parentElement; if (!A.shown(e)) continue; const fs = parseFloat(getComputedStyle(e).fontSize); if (fs >= 11) continue; const v = A.visRect(e); if (v.frac <= 0) continue;
      const k = A.name(e) + '@' + fs; const cur = out.get(k); if (cur) { cur.n++; continue; } out.set(k, { el: A.name(e), px: fs, n: 1, text: t.slice(0, 30) }); }
    return [...out.values()]; };
  A.trunc = (rootSel) => { const root = rootSel ? document.querySelector(rootSel) : A.modal(); const out = [];
    for (const e of root.querySelectorAll('*')) { if (!A.shown(e) || !e.childNodes.length) continue; const hasText = [...e.childNodes].some((c) => c.nodeType === 3 && c.nodeValue.trim()); if (!hasText) continue;
      const cs = getComputedStyle(e); if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && (cs.textOverflow === 'ellipsis' || cs.overflowX !== 'visible')) out.push({ el: A.name(e), text: e.textContent.trim().slice(0, 40), sW: e.scrollWidth, cW: e.clientWidth, ellipsis: cs.textOverflow === 'ellipsis', onScreen: A.visRect(e).frac > 0 }); }
    return out; };
  A.rect = (sel) => { const e = typeof sel === 'string' ? document.querySelector(sel) : sel; if (!e || !A.shown(e)) return null; const b = e.getBoundingClientRect(); return { top: R(b.top), bottom: R(b.bottom), left: R(b.left), h: R(b.height), w: R(b.width) }; };
  A.REFS = ['#editorMobileDrawer', '#editorLayerStack', '#editorDrawerBody', '#editorToolbarTop', '#editorCanvasContainer', '#editorSVGContainer svg', '.editor-history', 'TOOLROW', 'FIRSTHEAD', 'SELROW'];
  A.refEl = (s) => {
    if (s === 'TOOLROW') return [...document.querySelectorAll('#editorToolbarArtwork, #editorToolbarBrick, #heightToolsHead, #editorToolbarHeight')].find(A.shown) || null;
    if (s === 'FIRSTHEAD') return [...document.querySelectorAll('#editorDrawerBody .drawer-branch > .drawer-branch-head, #editorDrawerBody .panel:not(.panel-sub) > .panel-header')].find((e) => A.shown(e) && e.getBoundingClientRect().height > 0) || null;
    if (s === 'SELROW') return document.querySelector('#editorLayerStackList .ed-stack-sub.is-selected, #editorLayerStackList .is-selected > .layer-card-head');
    return document.querySelector(s);
  };
  A.refs = () => Object.fromEntries(A.REFS.map((s) => [s, (() => { const e = A.refEl(s); if (!e || !A.shown(e)) return null; const b = e.getBoundingClientRect(); return { top: R(b.top), h: R(b.height) }; })()]).concat([['BODYSCROLL', (() => { const e = document.getElementById('editorDrawerBody'); return e ? { top: Math.round(e.scrollTop), h: 0 } : null; })()]]));
  /** watch the refs every frame: before, after, min / max top, the longest frame gap */
  A.watchStart = () => { const W = (A.W = { t0: performance.now(), before: A.refs(), min: {}, max: {}, gaps: 0, last: performance.now(), stop: false });
    const tick = () => { const now = performance.now(); W.gaps = Math.max(W.gaps, now - W.last); W.last = now; for (const s of A.REFS) { const e = A.refEl(s); if (!e || !A.shown(e)) continue; const t = e.getBoundingClientRect().top; W.min[s] = Math.min(W.min[s] ?? t, t); W.max[s] = Math.max(W.max[s] ?? t, t); } if (!W.stop) requestAnimationFrame(tick); };
    requestAnimationFrame(tick); return 1; };
  A.watchStop = () => { const W = A.W; W.stop = true; const after = A.refs(); const out = {};
    for (const s of [...A.REFS, 'BODYSCROLL']) { const b = W.before[s], a = after[s]; if (!b && !a) continue; out[s] = { before: b && b.top, after: a && a.top, dy: b && a ? R(a.top - b.top) : null, dh: b && a ? R(a.h - b.h) : null, swing: W.max[s] != null ? R(W.max[s] - W.min[s]) : null }; }
    return { refs: out, maxFrameGapMs: Math.round(W.gaps) }; };
  A.FOLD_HEADS = '.drawer-branch > .drawer-branch-head, .panel:not(.panel-sub):not(.ed-stack-card) > .panel-header';
  A.foldables = (rootSel) => { const root = document.querySelector(rootSel); if (!root) return []; const list = [];
    for (const h of root.querySelectorAll(A.FOLD_HEADS)) if (A.shown(h) && !h.hidden) list.push(h);
    for (const c of root.querySelectorAll('.lattice-section-chevron')) if (A.shown(c.parentElement)) list.push(c.parentElement);
    A._folds = list; return list.map((h, i) => ({ i, kind: h.classList.contains('drawer-branch-head') ? 'drawer-branch' : h.classList.contains('panel-header') ? 'panel-header' : 'lattice-label', title: (h.querySelector('.drawer-branch-title')?.textContent || h.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30), open: A.foldOpen(i), h: R(h.getBoundingClientRect().height) })); };
  A.foldOpen = (i) => { const h = A._folds[i]; if (!h || !h.isConnected) return null;
    if (h.classList.contains('drawer-branch-head')) return h.parentElement.classList.contains('open');
    if (h.classList.contains('panel-header')) return !(h.classList.contains('collapsed') || h.parentElement.classList.contains('collapsed'));
    const c = h.querySelector('.lattice-section-chevron'); return !(c && /-90/.test(c.style.transform)); };
  /** where to tap: the title (its text) and the chevron (the caret element, or the head's left edge for a ::before arrow) */
  A.foldPoints = (i, scroll) => { const h = A._folds[i]; if (!h || !h.isConnected) return null; if (scroll) h.scrollIntoView({ block: 'center' }); const b = h.getBoundingClientRect();
    const t = h.querySelector('.drawer-branch-title') || h; const tb = t.getBoundingClientRect();
    const c = h.querySelector('.drawer-branch-caret, .lattice-section-chevron'); const cb = c ? c.getBoundingClientRect() : null;
    return { title: { x: R(t === h ? b.left + b.width * 0.4 : tb.left + Math.min(tb.width / 2, 40)), y: R(b.top + b.height / 2) }, chev: cb && cb.width ? { x: R(cb.left + cb.width / 2), y: R(cb.top + cb.height / 2), w: R(cb.width), h: R(cb.height) } : { x: R(b.left + 10), y: R(b.top + b.height / 2), pseudo: true } }; };
  /** a swipe point inside sel's visible part that lands on no control (a swipe on a slider would edit the board) */
  A.swipePoint = (sel) => { const e = document.querySelector(sel); if (!e || !A.shown(e)) return null; const v = A.visRect(e); if (v.h < 40) return null;
    for (const fy of [0.7, 0.55, 0.85, 0.4, 0.3]) for (const fx of [0.97, 0.9, 0.5, 0.75, 0.25, 0.05]) { const x = v.l + v.w * fx, y = v.t + v.h * fy; const h = document.elementFromPoint(x, y); if (h && e.contains(h) && !h.closest('input, select, textarea, button, [role=button], canvas, svg, .ed-stack-card')) return { x: R(x), y: R(y), on: A.name(h), visH: R(v.h) }; }
    return { x: R(v.l + v.w * 0.97), y: R(v.t + v.h * 0.7), on: 'fallback', visH: R(v.h) }; };
  A.focusRules = () => { let fv = 0, f = 0; const walk = (rules) => { for (const r of rules) { if (r.selectorText) { if (r.selectorText.includes(':focus-visible')) fv++; else if (r.selectorText.includes(':focus')) f++; } if (r.cssRules) walk(r.cssRules); } };
    for (const s of document.styleSheets) { try { walk(s.cssRules); } catch (_) { /* cross-origin */ } } return { focusVisibleRules: fv, focusRules: f }; };
  A.focusLook = (e) => { const cs = getComputedStyle(e); return { outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor : 'none', shadow: cs.boxShadow, border: cs.borderColor, bg: cs.backgroundColor }; };
  A.toolState = (id) => ({ mode: (window.svgEditor && window.svgEditor._currentMode) || null, bar: [...document.querySelectorAll('#editorToolBar > *')].filter(A.shown).map((e) => e.id || e.className).join(','), topH: Math.round(document.getElementById('editorToolbarTop').getBoundingClientRect().height), panelText: (document.querySelector('#editorDrawerBody') || document.body).innerText.length, pressed: !!id && (document.getElementById(id)?.classList.contains('active') || document.getElementById(id)?.getAttribute('aria-pressed') === 'true'), menus: [...document.querySelectorAll('.icon-select-popover, [role=menu], [role=listbox]')].filter(A.shown).length });
  A.scrollTopAll = () => { for (const p of document.querySelectorAll('#svgEditorModal *')) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1) p.scrollTop = 0; } return 1; };
  return 1;
}
const LIB = `(${pageLib.toString()})()`;
const A = (expr) => evj(`(() => { const A = window.__A; return JSON.stringify(${expr}); })()`);

// ---------------------------------------------------------------- per-combination measures
const ROW_OF = {
  vector: (rs) => rs.find((r) => r.type === 'draw' && r.sub == null && /Vector/.test(r.text)),
  vectorInner: (rs) => rs.find((r) => r.type === 'draw' && r.sub != null && /Layer 2/.test(r.text)),
  lattice: (rs) => rs.find((r) => r.type === 'draw' && r.sub == null && /Lattice/.test(r.text)),
  latticeGen: (rs) => rs.find((r) => r.type === 'lattice' && r.sub == null),
  pixel: (rs) => rs.find((r) => r.type === 'height' && r.sub == null),
  mesh: (rs) => rs.find((r) => r.type === 'stl'),
  bricks: (rs) => rs.find((r) => r.type === 'brick' && r.sub == null),
  bricksFrame: (rs) => rs.find((r) => r.type === 'brick' && r.sub != null && /frame/i.test(r.text)),
  frame: (rs) => rs.find((r) => r.type === 'fixed:frame'),
};
const isPhone = () => SZ.w < 768;
const folded = () => ev(`!!document.getElementById('editorLayerStack')?.classList.contains('is-folded')`);
const SEL_ROW = '#editorLayerStackList .ed-stack-sub.is-selected [data-ed-select], #editorLayerStackList .is-selected > .layer-card-head [data-ed-select]';
/** select a type's row the way a finger does: on a folded phone list, tap it to unfold first, then the row (which folds again) */
async function selectRow(type) {
  if (await folded()) await realTap(SEL_ROW, 700);
  const r = ROW_OF[type](await rows());
  if (!r) return { err: 'no row for ' + type };
  await ev(`document.getElementById(${JSON.stringify(r.id)})?.scrollIntoView({ block: 'nearest' }), 1`);
  await sleep(200);
  await ev('window.__A.watchStart()');
  const t0 = Date.now();
  const tap = await realTap('#' + r.id, 1400);
  const w = await A('A.watchStop()');
  return { row: r.id, tap, ms: Date.now() - t0, watch: w, tab: await ev(`import('/b-spline-gen/html/main/editor-tabs.js').then((m) => m.getEditorTab())`), folded: await folded() };
}
const ROOT = '#editorDrawerContent';
/** the scroll pass: the drawer / panel swiped from the top to the end; the controls seen on the way */
async function scrollPass(label) {
  const out = { label, before: await A('A.scrollers()') };
  await A('A.scrollTopAll()'); await sleep(300);
  out.seenAtTop = await A(`A.resetSeen(${JSON.stringify(ROOT)})`);
  out.swipes = [];
  for (let i = 0; i < 40; i++) {
    const pt = await A(`A.swipePoint('#editorDrawerBody') || A.swipePoint('#editorDrawerContent')`);
    if (!pt) { out.swipes.push({ err: 'no swipe point' }); break; }
    const s0 = await A('A.scrollers()');
    // a step under the visible window (else a control could pass between two samples unseen); a finger swipe of at most 30 % of the screen
    await realSwipe(pt.x, pt.y, Math.max(40, Math.round(Math.min(SZ.h * 0.3, (pt.visH || 200) * 0.5))));
    const s1 = await A('A.scrollers()');
    await A('A.markSeen()');
    const moved = s1.filter((s) => { const b = s0.find((x) => x.el === s.el); return b && b.sT !== s.sT; }).map((s) => ({ el: s.el, from: s0.find((x) => x.el === s.el).sT, to: s.sT, max: s.sH - s.cH }));
    out.swipes.push({ at: pt, moved });
    if (!moved.length) break;
  }
  out.after = await A('A.scrollers()');
  out.unseen = await A('A.unseen()');
  return out;
}
async function tapPoint(pp) {
  if (SZ.touch) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pp.x, y: pp.y }] }); await sleep(40); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pp.x, y: pp.y }); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pp.x, y: pp.y, button: 'left', buttons: 1, clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pp.x, y: pp.y, button: 'left', buttons: 0, clickCount: 1 }); }
}
async function foldChecks(rootSel, limit = 8) {
  const list = await A(`A.foldables(${JSON.stringify(rootSel)})`);
  const out = [];
  for (const f of list.slice(0, limit)) {
    const seq = [f.open];
    await A(`A.foldPoints(${f.i}, true)`); await sleep(300);
    const tapAt = async (which) => { const q = await A(`A.foldPoints(${f.i}, false)`); if (!q) return null; await tapPoint(which === 'title' ? q.title : q.chev); await sleep(450); return ev(`window.__A.foldOpen(${f.i})`); };
    const y0 = await A(`A.rect(A._folds[${f.i}])`);
    await ev('window.__A.watchStart()');
    seq.push(await tapAt('title'));
    const w = await A('A.watchStop()');
    const y1 = await A(`A.rect(A._folds[${f.i}])`);
    seq.push(await tapAt('title'));
    const pts = await A(`A.foldPoints(${f.i}, false)`);
    seq.push(await tapAt('chev'));
    seq.push(await tapAt('chev'));
    const titleOk = seq[1] === !seq[0] && seq[2] === seq[0], chevOk = seq[3] === !seq[0] && seq[4] === seq[0];
    out.push({ ...f, seq, titleOpensCloses: titleOk, chevOpensCloses: chevOk, chev: pts && pts.chev, headDy: y0 && y1 ? Math.round((y1.top - y0.top) * 10) / 10 : null, titleTapWatch: w });
  }
  return out;
}
async function toolChecks(maxTools = 14) {
  const tools = await A(`[...document.querySelectorAll('#editorToolbarArtwork button[id], #editorToolbarBrick button[id], #heightToolsHead button[id], #editorToolbarHeight button[id]')].filter(A.shown).map((b) => ({ id: b.id, title: b.title || b.getAttribute('aria-label') || b.textContent.trim().slice(0, 16), r: A.rect(b), corner: getComputedStyle(b, '::after').content !== 'none' || !!b.querySelector('[class*=corner], [class*=more]') }))`);
  const out = [];
  for (const t of tools.slice(0, maxTools)) {
    await drawerHalf();
    const reach = await A(`(() => { const e = document.getElementById(${JSON.stringify(t.id)}); const v = A.visRect(e); return { frac: Math.round(v.frac * 100) / 100, hit: A.hitOk(e, v), top: Math.round(e.getBoundingClientRect().top) }; })()`);
    const before = await A(`A.toolState(${JSON.stringify(t.id)})`);
    await ev('window.__A.watchStart()');
    await realTap('#' + t.id, 900);
    const w = await A('A.watchStop()');
    const after = await A(`A.toolState(${JSON.stringify(t.id)})`);
    await realTap('#' + t.id, 600); // a second tap on the same tool (the redesign: a second tap opens its options)
    const again = await A(`A.toolState(${JSON.stringify(t.id)})`);
    const drawerAfter = isPhone() ? await A(`A.rect('#editorMobileDrawer')`) : null;
    out.push({ ...t, reach, drawerAfter, before, after, responds: before.mode !== after.mode || before.bar !== after.bar || before.panelText !== after.panelText || after.pressed !== before.pressed, jump: w, secondTap: again });
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(150);
  }
  return out;
}
async function focusCheck(n = 30) {
  await ev(`(document.activeElement && document.activeElement.blur && document.activeElement.blur(), window.__A.focused = [], 1)`);
  for (let i = 0; i < n; i++) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await sleep(60);
    await ev(`(() => { const A = window.__A, e = document.activeElement; if (e && e !== document.body) A.focused.push({ e, look: A.focusLook(e), inModal: !!e.closest('#svgEditorModal'), shown: A.shown(e), vis: A.visRect(e).frac }); return 1; })()`);
  }
  return A(`(() => { const out = A.focused.map((f) => { const was = f.look; f.e.blur(); const now = A.focusLook(f.e); return { el: A.name(f.e), inModal: f.inModal, shown: f.shown, onScreen: f.vis > 0.3, visible: was.outline !== now.outline || was.shadow !== now.shadow || was.border !== now.border || was.bg !== now.bg, outline: was.outline }; }); return { rules: A.focusRules(), stops: out.length, outsideModal: out.filter((o) => !o.inModal).length, offScreen: out.filter((o) => !o.onScreen).length, noVisibleFocus: out.filter((o) => !o.visible).length, list: out }; })()`);
}
async function snapshot(label, sizeKey, type) {
  return {
    label,
    shot: await shot(`${sizeKey}/${type}-${label}.png`),
    scrollers: await A('A.scrollers()'),
    targets: SZ.touch ? await A('A.targets()') : null,
    overlap: await A('A.overlap()'),
    sticky: await A('A.sticky()'),
    tiny: await A('A.tiny()'),
    trunc: await A('A.trunc()'),
    refs: await A('A.refs()'),
    header: await A(`['#editorHeaderMore', '#editorCancel', '#editorApply', '#editorUndo', '#editorRedo', '#editorDownload', '#editorClear', '#editorModeTabs', '.editor-history', '.editor-sidebar', '#editorToolbarTop', '#editorToolBarGroup', '#editorMobileDrawer', '#editorDrawerHandle'].map((s) => ({ s, r: A.rect(s), shown: A.shown(document.querySelector(s)) }))`),
    topGroups: await A(`[...document.querySelectorAll('#editorToolbarTop > *')].filter(A.shown).map((e) => ({ el: A.name(e), r: A.rect(e), text: e.innerText.replace(/\\s+/g, ' ').slice(0, 40) }))`),
    panels: await A(`[...document.querySelectorAll('#editorDrawerBody > *, #editorDrawerContent > *')].filter(A.shown).map((e) => ({ el: A.name(e), r: A.rect(e), heads: [...e.querySelectorAll(A.FOLD_HEADS + ', [role=tab], .sticky-actions')].filter(A.shown).map((h) => (h.querySelector('.drawer-branch-title')?.textContent || h.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 28)).slice(0, 30) }))`),
    stackRows: await A(`[...document.querySelectorAll('#editorLayerStackList [data-ed-select]')].filter(A.shown).map((b) => ({ id: b.id, text: b.textContent.trim().slice(0, 24), r: A.rect(b) }))`),
    tools: await A(`[...document.querySelectorAll('#editorToolbarArtwork button[id], #editorToolbarBrick button[id], #heightToolsHead button[id], #editorToolbarHeight button[id]')].filter(A.shown).map((b) => ({ id: b.id, r: A.rect(b), parent: A.name(b.parentElement) }))`),
  };
}

/** phone: the drawer dragged by its handle (real touch) to the top and to the bottom: where the undo pill, the canvas and the tool row are */
async function dragHandle(toY) {
  const at = await A(`(() => { const h = document.getElementById('editorDrawerHandle'); if (!h || !A.shown(h)) return null; const r = h.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  if (!at) return null;
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
  for (let i = 1; i <= 12; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x, y: Math.round(at.y + ((toY - at.y) * i) / 12) }] }); await sleep(20); }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(800);
  return A(`({ drawer: A.rect('#editorMobileDrawer'), undo: A.rect('#editorUndo'), undoShown: A.shown(document.getElementById('editorUndo')), historyClass: document.querySelector('.editor-history').className, canvas: A.rect('#editorCanvasContainer'), toolRow: A.rect(A.refEl('TOOLROW')), stack: A.rect('#editorLayerStack'), body: A.rect('#editorDrawerBody'), floatersHidden: document.getElementById('editorCanvasContainer').className })`);
}
/** phone: the drawer back at half (its default at open) by a real drag; a drag of under ~20 px would be a TAP (it cycles the snaps) */
async function drawerHalf() {
  if (!isPhone()) return null;
  const top = await ev(`Math.round(document.getElementById('editorMobileDrawer').getBoundingClientRect().top)`);
  const want = Math.round(SZ.h / 2);
  if (Math.abs(top - want) < 24) return { already: top };
  const r = await dragHandle(want + 14);
  return r;
}
async function drawerSnaps(sizeKey) {
  await selectRow('vector');
  const out = {};
  out.start = await A(`({ drawer: A.rect('#editorMobileDrawer'), undo: A.rect('#editorUndo'), undoShown: A.shown(document.getElementById('editorUndo')), canvas: A.rect('#editorCanvasContainer') })`);
  out.top = await dragHandle(60); out.topShot = await shot(`${sizeKey}/vector-drawer-top.png`);
  out.bottom = await dragHandle(SZ.h - 10); out.bottomShot = await shot(`${sizeKey}/vector-drawer-bottom.png`);
  out.half = await dragHandle(Math.round(SZ.h / 2)); out.halfShot = await shot(`${sizeKey}/vector-drawer-half.png`);
  // back to where it started (the default)
  out.back = await drawerHalf();
  return out;
}

// ---------------------------------------------------------------- the run
const RESULTS = { when: new Date().toISOString(), sizes: {} };
const save = () => writeFileSync(path.join(OUT, `results-${SIZES_ARG.join('_')}${process.argv[6] ? '-' + TYPES_ARG.join('_') : ''}.json`), JSON.stringify(RESULTS, null, 1));
for (const sizeKey of SIZES_ARG) {
  const S = SIZES[sizeKey]; if (!S) { console.log('unknown size', sizeKey); continue; }
  const R0 = (RESULTS.sizes[sizeKey] = { size: S, types: {} });
  await load(S);
  await ev(LIB);
  R0.load = await openEditor();
  await ev(LIB);
  console.log(sizeKey, 'load', JSON.stringify(R0.load));
  R0.board = await buildBoard();
  {
    const b = ROW_OF.bricks(await rows());
    if (b && !ROW_OF.bricksFrame(await rows())) { await realTap('#' + b.id, 1500); if (await folded()) {} R0.frameTool = await click('#brickTool_frame', 1200); R0.frameGen = await click('#brickGenerate', 5000); }
    R0.boardRows = await rows();
  }
  console.log(sizeKey, 'rows', R0.boardRows.map((r) => r.text).join(' | '));
  R0.boardShot = await shot(`${sizeKey}/board.png`);
  if (isPhone()) R0.drawerSnaps = await drawerSnaps(sizeKey);
  await ev(LIB);
  if (!S.touch) { await selectRow('vector'); R0.focus = await focusCheck(60); console.log(sizeKey, 'focus', R0.focus.stops, 'no visible', R0.focus.noVisibleFocus, 'outside', R0.focus.outsideModal); }
  for (const type of TYPES_ARG) {
    const T = (R0.types[type] = {});
    console.log(sizeKey, type, '...');
    T.drawerReset = await drawerHalf();
    T.select = await selectRow(type);
    if (T.select.err) { console.log(sizeKey, type, T.select.err); continue; }
    await sleep(600);
    if (isPhone()) {
      T.folded = await snapshot('folded', sizeKey, type);
      T.foldedScroll = await scrollPass('folded');
      T.foldedBottom = await shot(`${sizeKey}/${type}-folded-bottom.png`);
      await A('A.scrollTopAll()'); await sleep(300);
      await ev('window.__A.watchStart()');
      await realTap(SEL_ROW, 1000);
      T.unfoldJump = await A('A.watchStop()');
      T.unfolded = await snapshot('unfolded', sizeKey, type);
      T.unfoldedScroll = await scrollPass('unfolded');
      T.unfoldedBottom = await shot(`${sizeKey}/${type}-unfolded-bottom.png`);
      const lp = await A(`(() => { const l = document.getElementById('editorLayerStackList'); const b = l.getBoundingClientRect(); return { x: Math.round(b.right - 6), y: Math.round(b.top + b.height * 0.7), sH: l.scrollHeight, cH: l.clientHeight, top: Math.round(b.top), bottom: Math.round(b.bottom) }; })()`);
      await ev(`(document.getElementById('editorLayerStackList').scrollTop = 0, 1)`);
      const before = await A('A.scrollers()');
      await realSwipe(lp.x, Math.min(lp.y, SZ.h - 10), Math.round(Math.max(60, lp.cH * 0.6)));
      T.listSwipe = { ...lp, listScrollTop: await ev(`document.getElementById('editorLayerStackList').scrollTop`), before, after: await A('A.scrollers()') };
      await A('A.scrollTopAll()'); await sleep(200);
      await ev('window.__A.watchStart()');
      const fb = await realTap('#editorLayerStackFold', 900);
      T.foldJump = { tap: fb, ...(await A('A.watchStop()')), folded: await folded() };
      if (!(await folded())) await realTap(SEL_ROW, 900);
    } else {
      T.open = await snapshot('open', sizeKey, type);
      T.scroll = await scrollPass('open');
      T.bottom = await shot(`${sizeKey}/${type}-open-bottom.png`);
    }
    await A('A.scrollTopAll()'); await sleep(200);
    T.folds = await foldChecks('#editorDrawerBody', 10);
    if (['phone390', 'desktop', 'tablet'].includes(sizeKey)) { await A('A.scrollTopAll()'); T.tools = await toolChecks(14); T.toolShot = await shot(`${sizeKey}/${type}-after-tools.png`); }
    if (T.folds.length) {
      const f0 = await A(`(A.foldables('#editorDrawerBody'), A.foldOpen(0))`);
      await A(`((A._folds[0].querySelector('.drawer-branch-caret') || A._folds[0]).click(), 1)`); await sleep(400);
      const f1 = await A('A.foldOpen(0)');
      const other = type === 'vector' ? 'pixel' : 'vector';
      await selectRow(other); await selectRow(type); await sleep(500);
      const f2 = await A(`(A.foldables('#editorDrawerBody'), A.foldOpen(0))`);
      T.foldSurvives = { first: T.folds[0].title, before: f0, toggled: f1, afterSwitch: f2, survives: f2 === f1 };
    }
    save();
  }
  save();
}
RESULTS.pageErrors = pageErrors;
save();
console.log('page errors', pageErrors.length, pageErrors.slice(0, 5));
process.exit(0);
