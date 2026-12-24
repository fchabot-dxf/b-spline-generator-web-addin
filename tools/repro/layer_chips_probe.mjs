// Layer row pictures probe (main/layer-stack.js LAYER_CHIPS, owner 2026-12-24): headless Chrome over CDP on a served copy
// of the app, the saved full board (.evidence/editor-layer-props/fixtures/full.json: Pixel 2 layers, Bricks, Vector 2 layers,
// a generated Lattice, a Mesh). Per size (desktop 1280x800, phone 390x844) and list style (Compact, Previews): the editor
// list with every feature's layers shown (a shot + each layer row's chip / thumbnail), the sidebar list (Compact), and on
// desktop the list's render time (refreshEditorStack: one cold build, then 20 warm). Changes nothing in the app.
// node tools/repro/layer_chips_probe.mjs <servedRepoRoot> <outDir> [httpPort] [cdpPort]   (CHIPS_ONLY_SIDEBAR=1: the sidebar shots only)
// Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const [ROOT_ARG, OUT_ARG] = process.argv.slice(2);
const ROOT = path.resolve(ROOT_ARG || REPO);
const OUT = path.resolve(OUT_ARG || path.join(REPO, '.evidence/editor-icons'));
const HP = Number(process.argv[4] || 8956), CDP = Number(process.argv[5] || 9556);
const FIXTURE = path.join(REPO, '.evidence/editor-layer-props/fixtures/full.json');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const port of [HP, CDP]) {
  const busy = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (busy) { console.log(`port ${port} is already in use -- pass free ports`); process.exit(2); }
}
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `layer-chips-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log(`serving ${ROOT} on ${HP}; server pid ${server.pid}, chrome pid ${chrome.pid}`);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });

let wsUrl;
for (let i = 0; i < 120 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: false } })); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
const evj = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*', '*pages.dev*'] });
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
let _initScript = null;
async function storageOnLoad(entries) {
  if (_initScript) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: _initScript });
  const r = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    try { localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(entries)})) localStorage.setItem(k, v); } catch (e) {}
    let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  })();` });
  _initScript = r.result.identifier;
}
const SIZES = { desktop: { w: 1280, h: 800, dpr: 1, touch: false }, phone: { w: 390, h: 844, dpr: 3, touch: true } };
let SZ = SIZES.desktop, SK = 'desktop';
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
  await sleep(1500);
}
async function load(S, entries = {}) { await storageOnLoad(entries); await viewport(S); await send('Page.navigate', { url: URL }); await waitApp(); }
async function shot(rel, clip) {
  const file = path.join(OUT, rel); mkdirSync(path.dirname(file), { recursive: true });
  const r = await send('Page.captureScreenshot', clip ? { format: 'png', clip: { ...clip, scale: 1 }, captureBeyondViewport: false } : { format: 'png' });
  if (r.result?.data) writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  return path.relative(OUT, file).replace(/\\/g, '/');
}
const click = (sel, wait = 700) => ev(`(async()=>{ const b=document.querySelector(${JSON.stringify(sel)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
async function realTap(sel, wait = 700) {
  const at = await evj(`JSON.stringify((() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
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
const escapeKey = async () => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(500);
};
const editorOpen = () => ev(`(() => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; })()`);
async function openEditor() {
  if (!(await editorOpen())) await click('#viewMode_2d', 2500);
  for (let i = 0; i < 60 && !(await ev(`!!window.svgEditor?._sketchLayer && document.querySelectorAll('#editorLayerStackList [data-ed-select]').length > 0`)); i++) await sleep(500);
  await sleep(1200);
}
const ROWS = `JSON.stringify([...document.querySelectorAll('#editorLayerStackList [data-ed-select]')].map((b) => ({ id: b.id, key: b.dataset.edSelect, sub: b.dataset.edSub ?? null,
  type: b.closest('[data-stack-type]')?.dataset.stackType || (b.closest('[data-stack-fixed]') ? 'fixed:' + b.closest('[data-stack-fixed]').dataset.stackFixed : null), text: (b.textContent || '').trim().slice(0, 30) })))`;
const ROW_OF = {
  pixelLayer: (rs) => rs.find((r) => r.type === 'height' && r.sub != null),
  vectorLayer: (rs) => rs.find((r) => r.type === 'draw' && r.sub != null),
  lattice: (rs) => rs.find((r) => r.type === 'lattice' && r.sub == null),
  bricks: (rs) => rs.find((r) => r.type === 'brick' && r.sub == null),
  mesh: (rs) => rs.find((r) => r.type === 'stl'),
  frame: (rs) => rs.find((r) => r.type === 'fixed:frame'),
};
const folded = () => ev(`!!document.getElementById('editorLayerStack')?.classList.contains('is-folded')`);
async function unfold(wait = 700) { if (!(await folded())) return 'open'; return realTap('#editorLayerStackPathToggle', wait); }
async function showSubs(type) {
  const c = await ev(`(() => { const card = document.querySelector('#editorLayerStackList > [data-stack-type="${type}"]'); if (!card || card.classList.contains('subs-open')) return ''; const k = card.querySelector(':scope > .layer-card-head [data-ed-caret]'); if (!k) return ''; k.id = k.id || '__jOpen'; return k.id; })()`);
  if (c) await realTap('#' + c, 500);
}
async function pick(kind, wait = 1500) {
  await unfold();
  if (kind === 'pixelLayer') await showSubs('height');
  if (kind === 'vectorLayer') await showSubs('draw');
  const r = ROW_OF[kind](await evj(ROWS));
  if (!r) return 'no row';
  return realTap('#' + r.id, wait);
}
const selectShape = () => ev(`(async () => { document.getElementById('toolSelect')?.click(); await new Promise((r) => setTimeout(r, 300)); const ed = window.svgEditor;
  const id = (await import('/b-spline-gen/html/editor/layers.js')).getActiveLayer(ed);
  const el = [...ed._sketchLayer.node.querySelectorAll('path, line, rect, ellipse, circle, polyline')].find((n) => n.getAttribute('data-layer') === id) || ed._sketchLayer.node.querySelector('path');
  if (!el) return 'no shape'; ed._select(el.instance || SVG(el)); await new Promise((r) => setTimeout(r, 500)); return String((ed._selectedElements || []).length); })()`);
// ---------------------------------------------------------------------------------------------------------------- chips
const STYLE_KEY = 'bspline.layerListStyle';
async function showAllSubs() {
  await unfold();
  for (const t of ['draw', 'height', 'lattice', 'brick']) await showSubs(t);
  await sleep(600);
}
// every feature's layers folded but `type`'s (null: all folded), through each row's own chevron
async function foldAllBut(type) {
  await unfold();
  for (const t of ['brick', 'draw', 'height', 'lattice']) {
    const want = t === type;
    const c = await ev(`(() => { const card = document.querySelector('#editorLayerStackList > [data-stack-type="${t}"]'); if (!card) return ''; const k = card.querySelector(':scope > .layer-card-head [data-ed-caret]');
      if (!k || card.classList.contains('subs-open') === ${want}) return ''; k.id = k.id || '__jFold_${t}'; return k.id; })()`);
    if (c) await realTap('#' + c, 500);
  }
  await sleep(400);
}
// the list scrolled so the `type` feature's row is its first one
const scrollListTo = async (type) => { await ev(`(() => { const l = document.getElementById('editorLayerStackList'), c = l && l.querySelector(':scope > [data-stack-type="${type}"]'); if (!c) return 0;
  l.scrollTop += c.getBoundingClientRect().top - l.getBoundingClientRect().top; return 1; })()`); await sleep(400); };
const listClip = () => evj(`JSON.stringify((() => { const p = document.getElementById('editorLayerStack'); if (!p) return null; const r = p.getBoundingClientRect(); return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: Math.min(r.width, innerWidth), height: Math.min(r.height, innerHeight - Math.max(0, r.top)) }; })())`);
const CHIPS = `JSON.stringify([...document.querySelectorAll('#editorLayerStackList .ed-stack-sub')].map((r) => { const t = r.querySelector('.ed-stack-thumb'), c = r.querySelector('.ed-stack-sub-icon');
  const tr = t ? t.getBoundingClientRect() : null, cr = c ? c.getBoundingClientRect() : null;
  return { name: (r.querySelector('.ed-stack-sub-name') || {}).textContent, kind: c && c.dataset.chipKind, chip: c ? (c.querySelector('svg')?.getAttribute('data-lib-icon') || (c.childElementCount ? 'other' : 'empty')) : null,
    chipPx: cr ? Math.round(cr.width) : 0, thumb: t ? (t.firstElementChild ? t.firstElementChild.tagName.toLowerCase() : 'empty') : null, thumbPx: tr ? Math.round(tr.width) : 0,
    nameX: Math.round((r.querySelector('.ed-stack-sub-name') || r).getBoundingClientRect().left) }; }))`;
// each FEATURE row's preview slot (owner 2026-12-24, "the preview of the whole feature should be additive of all"): what it
// holds, the layers its picture stacks (data-thumb-layer) and its shape count
const FEATURE_THUMBS = `JSON.stringify([...document.querySelectorAll('#editorLayerStackList .layer-card-head')].map((h) => { const t = h.querySelector('.ed-stack-thumb'), p = t && t.firstElementChild;
  return { name: (h.querySelector('.layer-card-title') || {}).textContent, type: h.closest('[data-stack-type]')?.dataset.stackType || 'fixed', cls: t ? t.className : null,
    thumb: p ? p.tagName.toLowerCase() : (t ? 'empty' : null), layers: p ? (p.getAttribute('data-thumb-layer') || p.getAttribute('data-thumb-raster') || '') : '',
    shapes: p && p.tagName.toLowerCase() === 'svg' ? p.querySelectorAll('[data-layer]').length : null,
    bg: t ? getComputedStyle(t).backgroundImage.slice(0, 40) : null }; }))`;
// list render time: refreshEditorStack N times (the first a cold build of every thumbnail when the cache is cleared)
const TIMING = (n) => `(async () => { const S = await import('/b-spline-gen/html/main/layer-stack.js'); const T = await import('/b-spline-gen/html/main/layer-thumbnails.js').catch(() => null);
  const colds = []; // PROBE_COLD_N cold builds (the cache cleared before each): their median, every one listed
  for (let c = 0; c < ${Number(process.env.PROBE_COLD_N || 1)}; c++) {
    if (T && T._resetLayerThumbnailsForTests) T._resetLayerThumbnailsForTests();
    const t0 = performance.now(); S.refreshEditorStack(); colds.push(+(performance.now() - t0).toFixed(1));
  }
  const cold = [...colds].sort((a, b) => a - b)[Math.floor(colds.length / 2)]; const warm = [];
  for (let i = 0; i < ${n}; i++) { const a = performance.now(); S.refreshEditorStack(); warm.push(performance.now() - a); }
  warm.sort((a, b) => a - b);
  const ed = window.svgEditor, nodes = ed && ed._sketchLayer ? ed._sketchLayer.node.children.length : 0;
  const brickIds = new Set((ed._layers || []).filter((l) => l.brickKind).map((l) => String(l.id)));
  const bricks = ed && ed._sketchLayer ? [...ed._sketchLayer.node.children].filter((n) => brickIds.has(n.getAttribute('data-layer'))).reduce((t, n) => t + 1 + n.querySelectorAll('*').length, 0) : 0;
  return JSON.stringify({ cold: +cold.toFixed(1), colds, warmMedian: +warm[Math.floor(warm.length / 2)].toFixed(1), warmMax: +warm[warm.length - 1].toFixed(1), rows: document.querySelectorAll('#editorLayerStackList .ed-stack-sub').length, layers: (ed._layers || []).length, nodes, bricks }); })()`;
const report = { when: new Date().toISOString(), root: ROOT, shots: [], chips: {}, timing: {} };
try {
  const base = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  for (const [sk, S] of Object.entries(SIZES)) {
    SK = sk;
    for (const style of (process.env.CHIPS_ONLY_SIDEBAR ? ['compact'] : ['compact', 'previews'])) {
      await load(S, { ...base, [STYLE_KEY]: style, 'bspline.editor.layerListHeightPx': sk === 'phone' ? '1400' : '640' }); // a tall list: every layer row in the shot
      // the sidebar list (a text list: Compact), the Lattice card open so its kind layers show
      if (style === 'compact') {
        if (await editorOpen()) { await click('#editorCancel', 1500); } // a board that opens in the editor (the phone): back to the app
        await ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => { m.revealSidebarSection('panel-layers'); return 1; })`); await sleep(600);
        const fold = await ev(`(() => { const b = document.querySelector('#layerStackList [data-stack-type="lattice"] .layer-card-fold'); if (!b) return ''; b.id = b.id || '__latFold'; return b.id; })()`);
        if (fold) await realTap('#' + fold, 800);
        // (#layerStackList is display: contents: the Lattice card scrolled near the top of its scroller, a viewport shot)
        await ev(`(() => { const e = document.querySelector('#layerStackList > [data-stack-type="lattice"]'); if (!e) return 0; e.scrollIntoView({ block: 'start' });
          for (let n = e.parentElement; n; n = n.parentElement) { const s = getComputedStyle(n); if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight) { n.scrollTop -= 160; break; } }
          return 1; })()`); await sleep(500);
        report.chips[`${sk}-sidebar`] = await evj(`JSON.stringify([...document.querySelectorAll('#layerStackList .ed-stack-sub')].map((r) => { const c = r.querySelector('.ed-stack-sub-icon');
          return { name: (r.querySelector('.ed-stack-sub-name') || {}).textContent, kind: c && c.dataset.chipKind, chip: c ? (c.querySelector('svg')?.getAttribute('data-lib-icon') || (c.childElementCount ? 'other' : 'empty')) : null }; }))`);
        report.shots.push(await shot(`${sk}/sidebar-${style}.png`));
      }
      if (process.env.CHIPS_ONLY_SIDEBAR) continue;
      await openEditor();
      // the style as the list's own menu sets it (core/layer-list-style.js: the list re-reads it on its event)
      await ev(`import('/b-spline-gen/html/core/layer-list-style.js').then((m) => { m.setLayerListStyle(${JSON.stringify(style)}); return 1; })`); await sleep(800);
      await showAllSubs();
      report.chips[`${sk}-${style}`] = await evj(CHIPS);
      report.chips[`${sk}-${style}-features`] = await evj(FEATURE_THUMBS);
      const clip = await listClip();
      report.shots.push(await shot(`${sk}/editor-${style}.png`, clip && clip.height > 0 ? clip : null));
      report.shots.push(await shot(`${sk}/editor-${style}-full.png`));
      // the list's end too (a phone's list is shorter than its rows): scrolled to the bottom, the same clip
      await ev(`(() => { const l = document.getElementById('editorLayerStackList'); l.scrollTop = l.scrollHeight; return 1; })()`); await sleep(400);
      const clip2 = await listClip();
      report.shots.push(await shot(`${sk}/editor-${style}-end.png`, clip2 && clip2.height > 0 ? clip2 : null));
      // PROBE_HIDE=1 also: every feature folded (its row and its picture only: a phone shows Vector, Lattice, Bricks and Pixel
      // at once), the list from the Lattice down; then only the Vector's layers open for the hidden-layer shot
      if (process.env.PROBE_HIDE && style === 'previews') {
        await foldAllBut(null);
        await scrollListTo('lattice');
        report.chips[`${sk}-${style}-folded-features`] = await evj(FEATURE_THUMBS);
        const clipF = await listClip();
        report.shots.push(await shot(`${sk}/editor-${style}-features.png`, clipF && clipF.height > 0 ? clipF : null));
        await foldAllBut('draw');
      }
      // PROBE_HIDE=1: the Vector's top layer hidden by its eye (its feature's picture then leaves it out), a shot, then shown again
      if (process.env.PROBE_HIDE && style === 'previews') {
        await scrollListTo('draw');
        const eye = await ev(`(() => { const b = document.querySelector('#editorLayerStackList > [data-stack-type="draw"] .ed-stack-sub [data-ed-eye][data-ed-sub]'); if (!b) return ''; b.id = b.id || '__jEye'; return b.id; })()`);
        if (eye) {
          await realTap('#' + eye, 2500);
          await scrollListTo('draw');
          report.chips[`${sk}-${style}-hidden-features`] = await evj(FEATURE_THUMBS);
          const clip3 = await listClip();
          report.shots.push(await shot(`${sk}/editor-${style}-hidden.png`, clip3 && clip3.height > 0 ? clip3 : null));
          const eye2 = await ev(`(() => { const b = document.querySelector('#editorLayerStackList > [data-stack-type="draw"] .ed-stack-sub [data-ed-eye][data-ed-sub]'); if (!b) return ''; b.id = b.id || '__jEye2'; return b.id; })()`);
          if (eye2) await realTap('#' + eye2, 2500);
          await showAllSubs();
        } else report.chips[`${sk}-${style}-hidden-features`] = 'no vector layer eye';
      }
      if (sk === 'desktop') {
        report.timing[style] = await evj(TIMING(20));
        // a BIG brick board: the Wall layer's drawing repeated to ~6000 shapes (a copy of the board's own brick elements,
        // display only: the timing scales with the shapes a thumbnail copies), then the same timing
        await ev(`(() => { const ed = window.svgEditor, root = ed._sketchLayer.node; const ids = new Set(ed._layers.filter((l) => l.brickKind).map((l) => String(l.id)));
          const src = [...root.children].filter((n) => ids.has(n.getAttribute('data-layer'))); if (!src.length) return 0;
          let count = src.reduce((t, n) => t + 1 + n.querySelectorAll('*').length, 0), k = 0;
          while (count < 6000 && k < 4000) { const c = src[k % src.length].cloneNode(true); c.removeAttribute('id'); c.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id')); c.setAttribute('data-probe-copy', '1'); root.appendChild(c); count += 1 + c.querySelectorAll('*').length; k++; }
          return count; })()`);
        report.timing[`${style}-bigBricks`] = await evj(TIMING(20));
        await ev(`(() => { document.querySelectorAll('[data-probe-copy]').forEach((n) => n.remove()); return 1; })()`);
      }
      console.log(sk, style, JSON.stringify(report.timing[style] || ''), JSON.stringify(report.timing[`${style}-bigBricks`] || ''));
    }
  }
  writeFileSync(path.join(OUT, 'chips-report.json'), JSON.stringify({ ...report, pageErrors }, null, 1));
} catch (e) {
  console.log('PROBE ERROR', e && e.stack || e);
  process.exitCode = 1;
} finally {
  if (pageErrors.length) console.log('page errors:', pageErrors.slice(0, 10).join(' || '));
  try { ws.close(); } catch { /* closed */ }
  kill(chrome); kill(server);
  process.exit(process.exitCode || 0);
}
