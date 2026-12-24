// Editor tree probe (owner 2026-12-23, the 2D editor redesign step 1: main/layer-stack.js EDITOR_TREE). Headless Chrome over
// CDP on a served copy of the app; three jobs:
//   fixtures  build the saved-board fixtures (a generated Lattice; a Vector with 2 layers; a Pixel with 2 painted layers) and
//             write each board's whole localStorage to <out>/fixtures/<name>.json -- run it on the BASELINE (origin/main) copy
//   pin       load each fixture, settle, read the heightmap hash + the 3D scene hash + the stored session, then open the
//             editor, tap every tree row (and every chevron), close it with Apply, settle and read them again
//   shots     a board with Pixel (2 layers), Bricks, Vector (2 layers), a generated Lattice and a Mesh; per feature row a shot at
//             1280x800 and 390x844 (the phone folded, then unfolded)
//   jumps     the y movement of the panels after a row tap, a layer-row tap, a chevron, a fold title, the phone's unfold and
//             a tool arm (every frame watched: before, after, the widest swing)
//   sidebar-pin / sidebar-shots / sidebar-jumps (owner 2026-12-23, "Reduced layer in main": the main sidebar's Features list
//             shows the editor tree's rows): the same jobs on the SIDEBAR list, the editor closed -- pin taps every feature
//             row, each of its layer rows and its chevron; shots / jumps load ONE saved full board (fixtures/full.json, built
//             by the first run: run the baseline first) so both builds read the same board
//   feature-icons (owner 2026-12-24, main/feature-icons.js): per size, the sidebar's headers / Features list / add tiles and the
//             editor's list / + menu / each feature row's panel, shot into <outDir>/<label>/, with what each place shows
//             (a library icon's name or an emoji), its size and its centre against the text's (PROBE_NET=assets: the Noto
//             pictures and the icon library load as a visitor's do)
//   feature-menu (owner 2026-12-24, "Feature" over the + menu): per phone case (390x844 as it opens, the drawer raised /
//             lowered / low / peek, the URL-bar model 390x788 with 100vh = 844) a real tap on the editor's +, then the menu's
//             box, scroll, heading, every row's box and what it shows, a hit test at the first row, the fixed containing
//             blocks / stacking contexts above it and the rules sizing a row; <outDir>/<label>/menu-<case>.png +
//             feature-menu-<label>.json (PROBE_ONLY=<case,...> runs some cases; PROBE_TEXT_SCALE=1.3 models Android's text scaling)
// node tools/repro/editor_tree_probe.mjs <job> <label> <servedRepoRoot> <outDir> [httpPort] [cdpPort]
// Serves <servedRepoRoot>/bspline-frame-builder with tools/brick-matrix/serve.py; Chrome headless + hidden; seeded
// Math.random; the network to workers.dev / pages.dev blocked. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const [JOB, LABEL, ROOT_ARG, OUT_ARG] = process.argv.slice(2);
const ROOT = path.resolve(ROOT_ARG || REPO);
const OUT = path.resolve(OUT_ARG || path.join(REPO, '.evidence/editor-tree'));
const HP = Number(process.argv[6] || 8971), CDP = Number(process.argv[7] || 9571);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const port of [HP, CDP]) {
  const busy = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (busy) { console.log(`port ${port} is already in use -- pass free ports`); process.exit(2); }
}
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `editor-tree-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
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
  if (m.method === 'Fetch.requestPaused') { onPaused(m.params); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
// the URL-bar model (tools/repro/editor_fit_drawer_probe.mjs): a size with `lvh` gets every served .css / .html with 100vh
// rewritten to that large-viewport height while the window is the smaller visible one (Chrome Android, its URL bar shown)
let LVH_PX = 0;
async function onPaused(p) {
  const r = await send('Fetch.getResponseBody', { requestId: p.requestId });
  let body = r.result?.base64Encoded ? Buffer.from(r.result.body, 'base64').toString('utf8') : (r.result?.body ?? '');
  if (LVH_PX > 0) body = body.replace(/100vh/g, `${LVH_PX}px`);
  await send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: p.responseStatusCode || 200,
    responseHeaders: (p.responseHeaders || []).filter((h) => !/^content-length$/i.test(h.name)), body: Buffer.from(body, 'utf8').toString('base64') });
}
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
const evj = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
// PROBE_NET=assets: Fred's asset site (pages.dev: the Noto emoji pictures, the icon library) stays reachable, for shots as a
// visitor sees them; the workers stay blocked
await send('Network.setBlockedURLs', { urls: process.env.PROBE_NET === 'assets' ? ['*workers.dev*'] : ['*workers.dev*', '*pages.dev*'] });
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
// storage as the next document starts: exactly `entries`; Math.random seeded (a fresh board is the same board every load)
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
  await sleep(1500);
}
async function load(S, entries = {}) {
  await storageOnLoad(entries); await viewport(S);
  LVH_PX = S.lvh || 0;
  if (LVH_PX) await send('Fetch.enable', { patterns: [{ urlPattern: '*.css', requestStage: 'Response' }, { urlPattern: '*.html', requestStage: 'Response' }] });
  else await send('Fetch.disable');
  await send('Page.navigate', { url: URL }); await waitApp();
}
async function shot(rel) {
  const file = path.join(OUT, rel); mkdirSync(path.dirname(file), { recursive: true });
  const r = await send('Page.captureScreenshot', { format: 'png' });
  if (r.result?.data) writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  return path.relative(REPO, file).replace(/\\/g, '/');
}
const click = (sel, wait = 700) => ev(`(async()=>{ const b=document.querySelector(${JSON.stringify(sel)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
/** A real tap / click at an element's centre (CDP input: the hit test and the gesture code run). */
async function realTap(sel, wait = 700) {
  const at = await evj(`JSON.stringify((() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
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
/** A real mouse drag over the drawing, fractions of the visible SVG (above the phone drawer). */
async function drawStroke(pts) {
  const box = await evj(`JSON.stringify((() => { const s = document.querySelector('#editorSVGContainer svg'); const r = s.getBoundingClientRect(); const d = document.getElementById('editorMobileDrawer'); const b = d && d.getClientRects().length ? Math.min(r.bottom, d.getBoundingClientRect().top) : r.bottom; return { l: r.left, t: r.top, w: r.width, h: b - r.top }; })())`);
  const P = pts.map(([fx, fy]) => ({ x: box.l + box.w * fx, y: box.t + box.h * fy }));
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: P[0].x, y: P[0].y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: P[0].x, y: P[0].y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i < P.length; i++) for (let k = 1; k <= 6; k++) {
    const x = P[i - 1].x + (P[i].x - P[i - 1].x) * k / 6, y = P[i - 1].y + (P[i].y - P[i - 1].y) * k / 6;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 }); await sleep(20);
  }
  const L = P[P.length - 1];
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: L.x, y: L.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(600);
}

// ---------------------------------------------------------------- the app's own state
const HEIGHTS = `(async()=>{ const m=await import('/b-spline-gen/html/core/state.js'); const h=m.lastResult?.heights; if(!h) return 'none';
  let x=2166136261; for (let i=0;i<h.length;i++){ x^=Math.round(h[i]*1e5); x=Math.imul(x,16777619);} return h.length+'#'+(x>>>0).toString(36); })()`;
const BUILT = `import('/b-spline-gen/html/core/engine/rebuild.js').then((m) => (typeof m.whenRebuildIdle !== 'function' ? true
  : Promise.race([m.whenRebuildIdle().then(() => true), new Promise((r) => setTimeout(() => r(false), 0))]))
  .then((idle) => idle && (document.getElementById('loading-stage')?.hidden ?? true)))`;
// tools/brick-matrix/groups/persistence.mjs SCENE_HASH (order-free: each mesh hashed, the sorted list hashed)
const SCENE_HASH = `(async () => {
  const { AppState } = await import('/b-spline-gen/html/main/app-state.js');
  const pv = AppState.preview; if (!pv || !pv._scene) return 'no-preview';
  let h = 0x811c9dc5;
  const mix = (b) => { h ^= b; h = Math.imul(h, 16777619) >>> 0; };
  const f64 = new Float64Array(1), u8 = new Uint8Array(f64.buffer);
  const num = (x) => { f64[0] = x; for (let i = 0; i < 8; i++) mix(u8[i]); };
  const bytes = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < b.length; i++) mix(b[i]); };
  const str = (t) => { for (let i = 0; i < t.length; i++) mix(t.charCodeAt(i) & 255); };
  const each = [];
  pv._scene.updateMatrixWorld(true);
  pv._scene.traverse((o) => {
    if (!o.isMesh && !o.isLine && !o.isPoints) return;
    h = 0x811c9dc5;
    str(o.type); str(o.name || ''); mix(o.visible ? 1 : 2);
    for (const e of o.matrixWorld.elements) num(e);
    const g = o.geometry;
    if (g) { for (const k of Object.keys(g.attributes).sort()) { str(k); bytes(g.attributes[k].array); } if (g.index) bytes(g.index.array); }
    each.push(h.toString(16).padStart(8, '0'));
  });
  each.sort(); h = 0x811c9dc5; str(each.join(','));
  return each.length + ' meshes ' + h.toString(16);
})()`;
// the stored board: the session as saveLastSession writes it NOW, without its dirty flag; its hash + its size
const STORED = `(async () => { const m = await import('/b-spline-gen/html/core/state.js'); m.saveLastSession();
  const s = JSON.parse(localStorage.getItem('splineGenLastSession') || '{}'); delete s.dirty; const t = JSON.stringify(s);
  const hs = (u) => { let x = 2166136261; for (let i = 0; i < u.length; i++) { x ^= u.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36); };
  const x = parseInt(hs(t), 36);
  const perKey = Object.fromEntries(Object.keys(s.P || {}).sort().map((k) => [k, hs(JSON.stringify(s.P[k]) || '')]));
  return JSON.stringify({ perKey, activeLayerIdx: s.P ? s.P.activeLayerIdx : null, hash: (x >>> 0).toString(36), bytes: t.length, layers: (s.P && (s.P.stampLayers || s.P.editorLayers || [])).length ?? null,
    heightLayers: (s.P && s.P.heightLayers || []).map((h) => (h.layers || []).length), keys: Object.keys(s.P || {}).length }); })()`;
async function settled(maxMs = 60000) {
  let last = await ev(HEIGHTS), same = 0; const t0 = Date.now();
  while (Date.now() - t0 < maxMs) { await sleep(800); const h = await ev(HEIGHTS); if (h === last) { if (++same >= 3 && (await ev(BUILT))) return h; } else { same = 0; last = h; } }
  return last;
}
const editorOpen = () => ev(`(() => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; })()`);
async function openEditor() {
  if (!(await editorOpen())) await click('#viewMode_2d', 2500);
  for (let i = 0; i < 60 && !(await ev(`!!window.svgEditor?._sketchLayer && document.querySelectorAll('#editorLayerStackList [data-ed-select]').length > 0`)); i++) await sleep(500);
  await sleep(800);
}
const STL_JS = `(() => { const tris = [[[0,0,0],[40,0,0],[20,40,0]],[[0,0,0],[20,40,0],[20,15,10]],[[0,0,0],[20,15,10],[40,0,0]],[[40,0,0],[20,15,10],[20,40,0]]];
  const b = new ArrayBuffer(84 + 50 * tris.length), v = new DataView(b); v.setUint32(80, tris.length, true);
  tris.forEach((t, i) => { const o = 84 + 50 * i; t.forEach((p, j) => p.forEach((c, k) => v.setFloat32(o + 12 + j * 12 + k * 4, c, true))); }); return b; })()`;
const addType = (type) => ev(`(async () => { const S = await import('/b-spline-gen/html/main/layer-stack.js'); const k = await S.pickAddType(${JSON.stringify(type)}, S.ADD_PICKERS[1]); await new Promise(r => setTimeout(r, 2000)); return String(k); })()`);

// ---------------------------------------------------------------- the boards
async function addVector2() {
  await addType('draw');
  await click('#toolDraw', 500); await drawStroke([[0.3, 0.3], [0.45, 0.25], [0.6, 0.32]]);
  await ev(`(async () => { const S = await import('/b-spline-gen/html/main/layer-stack.js'); await S.addVectorLayer(); await new Promise(r => setTimeout(r, 1500)); return 1; })()`);
  await click('#toolDraw', 500); await drawStroke([[0.3, 0.6], [0.5, 0.66], [0.65, 0.58]]);
  await click('#toolSelect', 400);
}
async function addPixel2() {
  await addType('height');
  return ev(`(async()=>{ const H = await import('/b-spline-gen/html/main/height-panel.js'); const Ra = await import('/b-spline-gen/html/core/height/raster.js');
    if (!H.activeHeightLayer()) return 'no patch';
    while ((H.activeHeightLayer().layers || []).length < 2) await H.addPaintLayer();
    const rec = H.activeHeightLayer();
    for (const [i, l] of rec.layers.entries()) {
      const cols = l.raster.cols, rows = l.raster.rows, d = new Float32Array(cols * rows);
      const cx = cols * (0.3 + 0.3 * i), cy = rows * (0.4 + 0.15 * i), r = Math.min(cols, rows) * 0.2;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const q = Math.hypot(x - cx, y - cy) / r; if (q < 1) d[y * cols + x] = 0.25 * (1 - q * q); }
      H.selectPatchLayer(l.id); H.setPatchLayerField(l.id, 'raster', await Ra.encodeRaster(d, cols, rows));
    }
    await new Promise(r => setTimeout(r, 1000)); return String(H.activeHeightLayer().layers.length); })()`);
}
async function addLatticeGenerated() {
  await addType('lattice');
  return ev(`(async () => { document.getElementById('toolLattice')?.click(); await new Promise(r => setTimeout(r, 1200)); const g = document.getElementById('latticeGenerate'); if (!g) return 'no button'; g.click(); await new Promise(r => setTimeout(r, 6000)); return 'ok'; })()`);
}
async function addBricks() {
  await addType('brick');
  await click('#brickTool_wall', 800); await click('#brickGenerate', 3000);
}
async function addMesh() {
  return ev(`(async () => { const M = await import('/b-spline-gen/html/main/stl-panel.js'); const r = M.addStlFromBuffer(${STL_JS}, 'Tetra.stl'); await new Promise(r => setTimeout(r, 2500)); const S = await import('/b-spline-gen/html/main/layer-stack.js'); S.refreshLayerStack?.(); await new Promise(r => setTimeout(r, 500)); return String(r && (r.id || r)); })()`);
}
const FIXTURES = { lattice: addLatticeGenerated, vector2: addVector2, pixel2: addPixel2 };

async function jobFixtures() {
  const out = {};
  for (const [name, build] of Object.entries(FIXTURES)) {
    await load(SIZES.desktop);
    await openEditor();
    const r = await build();
    await click('#editorApply', 2500);
    await settled();
    await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.saveLastSession(), 1))`);
    const entries = await evj(`JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])))`);
    mkdirSync(path.join(OUT, 'fixtures'), { recursive: true });
    writeFileSync(path.join(OUT, 'fixtures', `${name}.json`), JSON.stringify(entries));
    out[name] = { build: r ?? 'ok', keys: Object.keys(entries).length, sessionBytes: (entries.splineGenLastSession || '').length };
    console.log('fixture', name, JSON.stringify(out[name]));
  }
  writeFileSync(path.join(OUT, `fixtures-${LABEL}.json`), JSON.stringify(out, null, 1));
}

/** Every tree row (and chevron) of the editor, tapped with real input: the selection changes, nothing stored should. */
async function tapEveryRow() {
  const ids = await evj(`JSON.stringify([...document.querySelectorAll('#editorLayerStackList [data-ed-select]')].map((b) => b.id))`);
  const carets = await evj(`JSON.stringify([...document.querySelectorAll('#editorLayerStackList [data-ed-caret]')].map((b, i) => { b.id = b.id || ('__pinCaret' + i); return b.id; }))`);
  for (const rid of ids) await realTap('#' + rid, 900);
  for (const c of carets) { await realTap('#' + c, 400); await realTap('#' + c, 400); }
  return { rows: ids.length, carets: carets.length };
}
async function jobPin() {
  const res = {};
  for (const name of Object.keys(FIXTURES)) {
    const entries = JSON.parse(readFileSync(path.join(OUT, 'fixtures', `${name}.json`), 'utf8'));
    await load(SIZES.desktop, entries);
    const h0 = await settled(), s0 = await ev(SCENE_HASH), st0 = await evj(STORED);
    await openEditor();
    const tree = await evj(`JSON.stringify([...document.querySelectorAll('#editorLayerStackList [data-ed-select]')].map((b) => (b.textContent || '').trim().slice(0, 24)))`);
    const taps = await tapEveryRow();
    await click('#editorApply', 2500);
    const h1 = await settled(), s1 = await ev(SCENE_HASH), st1 = await evj(STORED);
    const changedKeys = Object.keys({ ...st0.perKey, ...st1.perKey }).filter((k) => st0.perKey[k] !== st1.perKey[k]);
    res[name] = { heights: [h0, h1], scene: [s0, s1], stored: [st0, st1], changedKeys, tree, taps, same: h0 === h1 && s0 === s1 && st0.hash === st1.hash };
    console.log('pin', name, JSON.stringify({ heights: res[name].heights, scene: res[name].scene, stored: [st0.hash, st1.hash], changedKeys, activeLayerIdx: [st0.activeLayerIdx, st1.activeLayerIdx], same: res[name].same }));
  }
  writeFileSync(path.join(OUT, `pin-${LABEL}.json`), JSON.stringify({ res, pageErrors }, null, 1));
}

// ---------------------------------------------------------------- shots + jumps on the full board
async function buildFull() {
  await openEditor();
  await addPixel2(); await addBricks(); await addVector2(); await addLatticeGenerated(); await addMesh();
  await click('#editorApply', 2500); await settled();
  await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.saveLastSession(), 1))`);
  return evj(`JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])))`);
}
const ROWS = `JSON.stringify([...document.querySelectorAll('#editorLayerStackList [data-ed-select]')].map((b) => ({ id: b.id, key: b.dataset.edSelect, sub: b.dataset.edSub ?? null,
  type: b.closest('[data-stack-type]')?.dataset.stackType || (b.closest('[data-stack-fixed]') ? 'fixed:' + b.closest('[data-stack-fixed]').dataset.stackFixed : null), text: (b.textContent || '').trim().slice(0, 30) })))`;
// a feature row: on the branch a generated Lattice is its own 'lattice' row; on origin/main each kind layer is a 'lattice' row
const ROW_OF = {
  pixel: (rs) => rs.find((r) => r.type === 'height' && r.sub == null),
  pixelLayer: (rs) => rs.find((r) => r.type === 'height' && r.sub != null),
  vector: (rs) => rs.find((r) => r.type === 'draw' && r.sub == null),
  vectorLayer: (rs) => rs.find((r) => r.type === 'draw' && r.sub != null),
  lattice: (rs) => rs.find((r) => r.type === 'lattice' && r.sub == null),
  bricks: (rs) => rs.find((r) => r.type === 'brick' && r.sub == null),
  mesh: (rs) => rs.find((r) => r.type === 'stl'),
};
const folded = () => ev(`!!document.getElementById('editorLayerStack')?.classList.contains('is-folded')`);
const SEL_ROW = '#editorLayerStackList .ed-stack-sub.is-selected [data-ed-select], #editorLayerStackList .is-selected > .layer-card-head [data-ed-select]';
/** The phone's unfold, as each build offers it: the branch's path-row Layers button, origin/main's tap on the folded row. */
async function unfold(wait = 700) {
  if (!(await folded())) return 'open';
  return (await ev(`!!document.getElementById('editorLayerStackPathToggle')`)) ? realTap('#editorLayerStackPathToggle', wait) : realTap(SEL_ROW, wait);
}
async function pick(kind, wait = 1200) {
  await unfold();
  if (kind === 'pixelLayer') await showSubs('height');
  if (kind === 'vectorLayer') await showSubs('draw');
  const r = ROW_OF[kind](await evj(ROWS));
  if (!r) return 'no row';
  return realTap('#' + r.id, wait);
}
async function jobShots() {
  await load(SIZES.desktop);
  const entries = await buildFull();
  const shots = [];
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    for (const kind of ['pixelLayer', 'vectorLayer', 'lattice', 'bricks', 'mesh']) {
      const t = await pick(kind, 1500);
      const name = kind.replace('Layer', '');
      if (sk === 'phone') {
        shots.push(await shot(`${sk}-390x844/${name}-folded.png`));
        await unfold(900);
        shots.push(await shot(`${sk}-390x844/${name}-unfolded.png`));
      } else shots.push(await shot(`${sk}-1280x800/${name}.png`));
      console.log('shot', sk, kind, t);
    }
  }
  writeFileSync(path.join(OUT, `shots-${LABEL}.json`), JSON.stringify({ shots, pageErrors }, null, 1));
}

// every frame: the tops of the references; before, after, the widest swing
const WATCH_LIB = `(() => { const A = (window.__J = window.__J || {}); const R = (v) => Math.round(v * 10) / 10;
  A.shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  A.REFS = ['#editorMobileDrawer', '#editorLayerProps', '#editorDrawerBody', 'FIRSTHEAD', '#editorSVGContainer'];
  A.el = (s) => s === 'FIRSTHEAD' ? [...document.querySelectorAll('#editorDrawerBody .drawer-branch > .drawer-branch-head, #editorDrawerBody .panel:not(.panel-sub) > .panel-header')].find((e) => A.shown(e) && e.getBoundingClientRect().height > 0) || null : document.querySelector(s);
  A.tops = () => Object.fromEntries(A.REFS.map((s) => { const e = A.el(s); return [s, e && A.shown(e) ? R(e.getBoundingClientRect().top) : null]; }));
  A.start = () => { const W = (A.W = { before: A.tops(), min: {}, max: {}, stop: false }); const tick = () => { for (const s of A.REFS) { const e = A.el(s); if (!e || !A.shown(e)) continue; const t = e.getBoundingClientRect().top; W.min[s] = Math.min(W.min[s] ?? t, t); W.max[s] = Math.max(W.max[s] ?? t, t); } if (!W.stop) requestAnimationFrame(tick); }; requestAnimationFrame(tick); return 1; };
  A.stop = () => { const W = A.W; W.stop = true; const after = A.tops(); const out = {}; for (const s of A.REFS) { const b = W.before[s], a = after[s]; out[s] = { dy: b != null && a != null ? R(a - b) : null, swing: W.max[s] != null ? R(W.max[s] - W.min[s]) : null }; } return JSON.stringify(out); };
  return 1; })()`;
/** A feature card's layer rows shown: its chevron tapped when they are folded. */
async function showSubs(type) {
  const c = await ev(`(() => { const card = document.querySelector('#editorLayerStackList > [data-stack-type="${type}"]'); if (!card || card.classList.contains('subs-open')) return ''; const k = card.querySelector(':scope > .layer-card-head [data-ed-caret]'); if (!k) return ''; k.id = k.id || '__jOpen'; return k.id; })()`);
  if (c) await realTap('#' + c, 500);
}
async function measure(label, act, wait = 1400) {
  await ev(WATCH_LIB); await ev('window.__J.start()');
  const r = await act();
  await sleep(wait);
  const m = await evj('window.__J.stop()');
  return { label, act: r, ...m };
}
async function jobJumps() {
  await load(SIZES.desktop);
  const entries = await buildFull();
  const out = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    const rows = [];
    await pick('vector');
    // a row tap: Vector -> Pixel (another feature: its panels replace the Vector's -- the panel box must stay put)
    if (S.touch) await unfold();
    rows.push(await measure('row tap (Vector -> Pixel)', async () => { const r = ROW_OF.pixel(await evj(ROWS)); return r ? realTap('#' + r.id, 0) : 'no row'; }));
    if (S.touch) await unfold();
    await showSubs('height'); // its layer rows shown (outside the measure)
    rows.push(await measure('layer row tap (Pixel -> its paint layer)', async () => { const r = ROW_OF.pixelLayer(await evj(ROWS)); return r ? realTap('#' + r.id, 0) : 'no row'; }));
    if (S.touch) await unfold();
    rows.push(await measure('chevron (Pixel layers fold)', async () => { const c = await ev(`(() => { const k = document.querySelector('#editorLayerStackList > [data-stack-type="height"] > .layer-card-head [data-ed-caret]'); if (!k) return ''; k.id = k.id || '__jCaret'; return k.id; })()`); return c ? realTap('#' + c, 0) : 'no chevron'; }));
    // fold so the panels are what the next taps hit (the phone: a pick folds the list)
    if (S.touch && !(await folded())) { const r = ROW_OF.pixel(await evj(ROWS)); if (r) await realTap('#' + r.id, 1200); }
    if (S.touch && !(await folded())) { const r = ROW_OF.pixel(await evj(ROWS)); if (r) await realTap('#' + r.id, 1200); } // origin/main: a tap on the selected row
    rows.push(await measure('fold title (the first panel head)', async () => { const h = await ev(`(() => { const e = [...document.querySelectorAll('#editorDrawerBody .drawer-branch > .drawer-branch-head .drawer-branch-title, #editorDrawerBody .panel:not(.panel-sub) > .panel-header')].find((x) => x.getClientRects().length); if (!e) return ''; e.id = e.id || '__jHead'; return e.id; })()`); return h ? realTap('#' + h, 0) : 'no fold'; }));
    if (S.touch) rows.push(await measure('phone: unfold the list', () => unfold(0), 1600));
    if (S.touch && !(await folded())) { const r = ROW_OF.vectorLayer(await evj(ROWS)); if (r) await realTap('#' + r.id, 1200); } else await pick('vectorLayer');
    rows.push(await measure('tool arm (Pen)', () => realTap('#toolDraw', 0)));
    await click('#toolSelect', 400);
    out[sk] = rows;
    console.log(sk, JSON.stringify(rows));
  }
  writeFileSync(path.join(OUT, `jumps-${LABEL}.json`), JSON.stringify({ out, pageErrors }, null, 1));
}

// ---------------------------------------------------------------- the SIDEBAR's list (owner 2026-12-23, "Reduced layer in main")
// sidebar-pin / sidebar-shots / sidebar-jumps: the same boards, the main sidebar's Features list instead of the editor's tree
// (main/layer-stack.js STACK_VIEWS.sidebar). The editor stays closed throughout.
const revealFeatures = () => ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => new Promise((r) => setTimeout(() => r(1), 600)))`);
const SIDE_ROWS = `JSON.stringify([...document.querySelectorAll('#layerStackList > [data-stack-key], #layerStackList > [data-stack-fixed]')].map((c) => ({ key: c.dataset.stackKey || c.dataset.stackFixed,
  type: c.dataset.stackType || (c.dataset.stackFixed ? 'fixed' : 'line'), open: !c.classList.contains('collapsed'), title: (c.querySelector(':scope > .layer-card-head .layer-card-title')?.textContent || '').trim(),
  subs: [...c.querySelectorAll(':scope > .ed-stack-subs .ed-stack-sub-pick')].map((b) => b.id), eyes: c.querySelectorAll('[data-ed-eye]').length })))`;
const cssKey = (k) => String(k); // stack keys hold no quotes (layer:<id>, height:<id>, stl:<id>, bricks, frame)
const nameSel = (k) => `#layerStackList > [data-stack-key="${cssKey(k)}"] > .layer-card-head [data-stack-open], #layerStackList > [data-stack-fixed="${cssKey(k)}"] > .layer-card-head [data-stack-open]`;
const foldSel = (k) => `#layerStackList [data-stack-fold="${cssKey(k)}"]`;
/** Every sidebar row, tapped with real input: each feature opened, each of its layer rows picked, its chevron closed and
 *  opened, then the feature closed. The selection / open card change; nothing stored should. */
async function tapEverySidebarRow() {
  await revealFeatures();
  const keys = (await evj(SIDE_ROWS)).filter((r) => r.type !== 'line').map((r) => r.key);
  let rows = 0, subs = 0, chevrons = 0;
  for (const k of keys) {
    await realTap(nameSel(k), 900); rows++;
    const r = (await evj(SIDE_ROWS)).find((x) => x.key === k);
    for (const id of (r && r.subs) || []) { await realTap('#' + id, 900); subs++; }
    if ((await realTap(foldSel(k), 500)) === 'ok') { chevrons++; await realTap(foldSel(k), 500); }
    const open = (await evj(SIDE_ROWS)).find((x) => x.key === k);
    if (open && open.open) await realTap(nameSel(k), 600);
  }
  return { rows, subs, chevrons };
}
async function jobSidebarPin() {
  const res = {};
  for (const name of Object.keys(FIXTURES)) {
    const entries = JSON.parse(readFileSync(path.join(OUT, 'fixtures', `${name}.json`), 'utf8'));
    await load(SIZES.desktop, entries);
    const h0 = await settled(), s0 = await ev(SCENE_HASH), st0 = await evj(STORED);
    await revealFeatures();
    const list = (await evj(SIDE_ROWS)).map((r) => r.title);
    const taps = await tapEverySidebarRow();
    const h1 = await settled(), s1 = await ev(SCENE_HASH), st1 = await evj(STORED);
    const changedKeys = Object.keys({ ...st0.perKey, ...st1.perKey }).filter((k) => st0.perKey[k] !== st1.perKey[k]);
    res[name] = { heights: [h0, h1], scene: [s0, s1], stored: [st0, st1], changedKeys, list, taps, same: h0 === h1 && s0 === s1 && st0.hash === st1.hash };
    console.log('sidebar-pin', name, JSON.stringify({ heights: res[name].heights, scene: res[name].scene, stored: [st0.hash, st1.hash], changedKeys, activeLayerIdx: [st0.activeLayerIdx, st1.activeLayerIdx], taps, same: res[name].same }));
  }
  writeFileSync(path.join(OUT, `sidebar-pin-${LABEL}.json`), JSON.stringify({ res, pageErrors }, null, 1));
}
/** The full board built once (editor), kept as a fixture so both builds load the SAME saved board. */
async function fullBoard() {
  const f = path.join(OUT, 'fixtures', 'full.json');
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  await load(SIZES.desktop);
  const entries = await buildFull();
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(entries));
  return entries;
}
// a card's head near the top of its scroller, clear of the sticky Generate bar (#layerStackList itself is display: contents)
const scrollToCard = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 0; e.scrollIntoView({ block: 'start' });
  for (let n = e.parentElement; n; n = n.parentElement) { const s = getComputedStyle(n); if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight) { n.scrollTop -= 110; break; } }
  return 1; })()`);
async function jobSidebarShots() {
  const entries = await fullBoard();
  const shots = [];
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await revealFeatures();
    const dir = `${LABEL}/${sk}-${S.w}x${S.h}`; // each build its own folder (baseline / branch)
    const rows = await evj(SIDE_ROWS);
    console.log('sidebar rows', sk, JSON.stringify(rows.map((r) => [r.type, r.title, r.eyes])));
    await scrollToCard('#layerStackList > :first-child');
    shots.push(await shot(`${dir}/features-closed.png`));
    const lat = rows.find((r) => r.type === 'lattice');
    if (lat) {
      await realTap(nameSel(lat.key), 1200);
      await scrollToCard(`#layerStackList > [data-stack-key="${lat.key}"]`);
      shots.push(await shot(`${dir}/lattice-opened.png`));
      const subs = (await evj(SIDE_ROWS)).find((r) => r.key === lat.key)?.subs || [];
      if (subs[1]) { await realTap('#' + subs[1], 1200); await scrollToCard(`#layerStackList > [data-stack-key="${lat.key}"]`); shots.push(await shot(`${dir}/lattice-layer-selected.png`)); }
      await realTap(nameSel(lat.key), 800);
    }
    const pix = rows.find((r) => r.type === 'height');
    if (pix) {
      await realTap(nameSel(pix.key), 1200);
      await scrollToCard(`#layerStackList > [data-stack-key="${pix.key}"]`);
      shots.push(await shot(`${dir}/pixel-opened.png`));
      await realTap(nameSel(pix.key), 800);
    }
  }
  writeFileSync(path.join(OUT, `sidebar-shots-${LABEL}.json`), JSON.stringify({ shots, pageErrors }, null, 1));
}
// every frame: the top of the list's first card and of the tapped row (re-resolved each frame: a card may be rebuilt)
const SIDE_WATCH = (tapped) => `(() => { const A = (window.__S = {}); const R = (v) => Math.round(v * 10) / 10;
  A.REFS = { firstCard: '#layerStackList > :first-child', tappedRow: ${JSON.stringify(tapped)} };
  A.top = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? e.getBoundingClientRect().top : null; };
  const W = (A.W = { before: {}, min: {}, max: {}, stop: false });
  for (const [k, s] of Object.entries(A.REFS)) W.before[k] = A.top(s);
  const tick = () => { for (const [k, s] of Object.entries(A.REFS)) { const t = A.top(s); if (t == null) continue; W.min[k] = Math.min(W.min[k] ?? t, t); W.max[k] = Math.max(W.max[k] ?? t, t); } if (!W.stop) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  A.stop = () => { W.stop = true; const out = {}; for (const [k, s] of Object.entries(A.REFS)) { const b = W.before[k], a = A.top(s); out[k] = { dy: b != null && a != null ? R(a - b) : null, swing: W.max[k] != null ? R(W.max[k] - W.min[k]) : null }; } return JSON.stringify(out); };
  return 1; })()`;
async function sideMeasure(label, tappedSel, act, wait = 1400) {
  await ev(SIDE_WATCH(tappedSel));
  const r = await act();
  await sleep(wait);
  return { label, act: r, ...(await evj('window.__S.stop()')) };
}
async function jobSidebarJumps() {
  const entries = await fullBoard();
  const out = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await revealFeatures();
    const rowsNow = await evj(SIDE_ROWS);
    const head = (k) => `#layerStackList > [data-stack-key="${k}"] > .layer-card-head`;
    const rows = [];
    for (const type of ['draw', 'lattice', 'height']) {
      const it = rowsNow.find((r) => r.type === type);
      if (!it) { rows.push({ label: `${type}: no row` }); continue; }
      // each tap's row brought into view BEFORE the watch starts (realTap's own scroll is then a no-op: no scroll is counted)
      await scrollToCard(head(it.key));
      rows.push(await sideMeasure(`row tap (${type} feature opens)`, head(it.key), () => realTap(nameSel(it.key), 0)));
      const subs = (await evj(SIDE_ROWS)).find((r) => r.key === it.key)?.subs || [];
      const sub = subs[subs.length > 1 ? 1 : 0];
      await scrollToCard(head(it.key));
      rows.push(sub ? await sideMeasure(`layer tap (${type}: a layer row)`, head(it.key), () => realTap('#' + sub, 0)) : { label: `layer tap (${type}): no layer rows` });
      await scrollToCard(head(it.key));
      rows.push(await sideMeasure(`chevron (${type} closes)`, head(it.key), () => realTap(foldSel(it.key), 0)));
    }
    out[sk] = rows;
    console.log('sidebar-jumps', sk, JSON.stringify(rows));
  }
  writeFileSync(path.join(OUT, `sidebar-jumps-${LABEL}.json`), JSON.stringify({ out, pageErrors }, null, 1));
}

// ---------------------------------------------------------------- the TOP BAR (owner 2026-12-23, the editor redesign step 2:
// every tool in the top bar, undo / redo in the header). Both builds load the SAME saved full board (fixtures/full.json).
//   topbar-shots  per feature (Vector with and without a selected shape, Lattice, Pixel, Bricks, Wood frame, Mesh) a shot at
//                 1280x800 and 390x844, plus a tool's options open (the branch; origin/main has none) and the header's sizes
//   topbar-jumps  the canvas top and the first panel head, before / after every feature change and every tool arm (every frame
//                 watched: the widest swing too)
ROW_OF.frame = (rs) => rs.find((r) => r.type === 'fixed:frame');
// the tool buttons of the tab on screen, wherever the build keeps them (origin/main: the panel heads; the branch: the top bar)
const TOOL_BUTTONS = `JSON.stringify([...document.querySelectorAll('#editorToolbarArtwork > .tool-btn, #editorToolbarHeight > [data-height-tool], #editorToolbarBrick > .ui-tab')]
  .filter((b) => b.getClientRects().length && getComputedStyle(b).display !== 'none').map((b) => { if (!b.id) b.id = '__tb_' + (b.dataset.heightTool || b.dataset.tab || Math.random().toString(36).slice(2)); return b.id; }))`;
const TB_REFS = `(() => { const A = (window.__T = {}); const R = (v) => Math.round(v * 10) / 10;
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  A.el = { canvas: () => document.getElementById('editorSVGContainer'),
    firstHead: () => [...document.querySelectorAll('#editorDrawerBody .drawer-branch > .drawer-branch-head, #editorDrawerBody .panel:not(.panel-sub) > .panel-header')].find((e) => shown(e) && e.getBoundingClientRect().height > 0) || null,
    drawer: () => document.getElementById('editorDrawerBody') };
  A.tops = () => Object.fromEntries(Object.entries(A.el).map(([k, f]) => { const e = f(); return [k, e && shown(e) ? R(e.getBoundingClientRect().top) : null]; }));
  const W = (A.W = { before: A.tops(), min: {}, max: {}, stop: false });
  const tick = () => { for (const [k, f] of Object.entries(A.el)) { const e = f(); if (!e || !shown(e)) continue; const t = e.getBoundingClientRect().top; W.min[k] = Math.min(W.min[k] ?? t, t); W.max[k] = Math.max(W.max[k] ?? t, t); } if (!W.stop) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  A.stop = () => { W.stop = true; const after = A.tops(); const out = {}; for (const k of Object.keys(A.el)) { const b = W.before[k], a = after[k]; out[k] = { before: b, after: a, dy: b != null && a != null ? R(a - b) : null, swing: W.max[k] != null ? R(W.max[k] - W.min[k]) : null }; } return JSON.stringify(out); };
  return 1; })()`;
async function tbMeasure(label, act, wait = 1200) {
  await ev(TB_REFS);
  const r = await act();
  await sleep(wait);
  return { label, act: r, ...(await evj('window.__T.stop()')) };
}
/** The phone's tree folded again after a pick (so the panels are what the shots show). */
async function refold() { if (SZ.touch && !(await folded()) && (await ev(`!!document.getElementById('editorLayerStackPathToggle')`))) await realTap('#editorLayerStackPathToggle', 600); }
/** A Vector shape selected with the Select tool (the first path of the active Vector layer). */
const selectShape = () => ev(`(async () => { document.getElementById('toolSelect')?.click(); await new Promise((r) => setTimeout(r, 300)); const ed = window.svgEditor;
  const id = (await import('/b-spline-gen/html/editor/layers.js')).getActiveLayer(ed);
  const el = [...ed._sketchLayer.node.querySelectorAll('path, line, rect, ellipse, circle, polyline')].find((n) => n.getAttribute('data-layer') === id) || ed._sketchLayer.node.querySelector('path');
  if (!el) return 'no shape'; ed._select(el.instance || SVG(el)); await new Promise((r) => setTimeout(r, 500)); return String((ed._selectedElements || []).length); })()`);
const HEADER_SIZES = `JSON.stringify(['editorBack', 'editorUndo', 'editorRedo', 'editorHeaderMore', 'editorCancel', 'editorApply'].map((id) => { const e = document.getElementById(id); if (!e || !e.getClientRects().length) return [id, null];
  const r = e.getBoundingClientRect(); const h = document.getElementById('svgEditorHeader').getBoundingClientRect(); return [id, { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), inHeader: r.top >= h.top - 1 && r.bottom <= h.bottom + 1 && r.right <= window.innerWidth + 1 }]; }))`;
async function tbPick(kind, wait = 1400) { const t = await pick(kind, wait); await refold(); return t; }
async function jobTopbarShots() {
  const entries = await fullBoard();
  const shots = [], header = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    const dir = `${LABEL}/${sk}-${S.w}x${S.h}`;
    for (const kind of ['vectorLayer', 'lattice', 'pixelLayer', 'bricks', 'frame', 'mesh']) {
      const t = await tbPick(kind);
      const name = kind.replace('Layer', '');
      shots.push(await shot(`${dir}/${name}.png`));
      if (kind === 'vectorLayer') {
        const n = await selectShape();
        shots.push(await shot(`${dir}/vector-shape-selected.png`));
        console.log('shape selected', sk, n);
        await ev(`(window.svgEditor._deselect?.(), document.getElementById('toolSelect')?.click(), 1)`);
      }
      console.log('shot', sk, kind, t);
    }
    // a tool's options open: the Pixel Marquee (its shape), armed then tapped again (the branch only)
    await tbPick('pixelLayer');
    const mq = await evj(`JSON.stringify((() => { const b = document.querySelector('[data-height-tool="marquee"]'); if (!b) return null; b.id = b.id || '__tbMarquee'; return b.id; })())`);
    if (mq) { await realTap('#' + mq, 700); await realTap('#' + mq, 900); shots.push(await shot(`${dir}/tool-options-open.png`)); }
    await ev(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1)`);
    header[sk] = await evj(HEADER_SIZES);
    console.log('header', sk, JSON.stringify(header[sk]));
  }
  writeFileSync(path.join(OUT, `topbar-shots-${LABEL}.json`), JSON.stringify({ shots, header, pageErrors }, null, 1));
}
async function jobTopbarJumps() {
  const entries = await fullBoard();
  const out = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    const rows = [];
    await tbPick('vector');
    // every feature change, in a ring back to the start
    let from = 'vector';
    for (const kind of ['lattice', 'pixel', 'bricks', 'frame', 'mesh', 'vector']) {
      await unfold();
      const r = ROW_OF[kind](await evj(ROWS));
      rows.push(await tbMeasure(`feature ${from} -> ${kind}`, async () => (r ? realTap('#' + r.id, 0) : 'no row'), 1600));
      await refold();
      from = kind;
    }
    // every tool arm, on each feature that has tools
    for (const kind of ['vector', 'lattice', 'pixel', 'bricks']) {
      await tbPick(kind);
      const ids = await evj(TOOL_BUTTONS);
      for (const id of ids) {
        rows.push(await tbMeasure(`${kind}: arm ${id}`, () => realTap('#' + id, 0), 900));
        await ev(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1)`);
        await sleep(250);
      }
    }
    out[sk] = rows;
    console.log('topbar-jumps', sk, JSON.stringify(rows.map((r) => [r.label, r.canvas?.dy, r.canvas?.swing, r.firstHead?.dy, r.firstHead?.swing])));
  }
  writeFileSync(path.join(OUT, `topbar-jumps-${LABEL}.json`), JSON.stringify({ out, pageErrors }, null, 1));
}

/** Debug: the full board in the editor at one size (argv[8]: desktop | phone), a Vector shape selected, then the JS in
 *  the file argv[9] evaluated and printed. */
async function jobTopbarInspect() {
  const entries = await fullBoard();
  const S = SIZES[process.argv[8] || 'desktop'];
  await load(S, entries); await settled(); await openEditor();
  for (const k of (process.argv[10] || 'vectorLayer').split(',')) await tbPick(k);
  if (!process.argv[10]) await selectShape();
  console.log(await ev(readFileSync(process.argv[9], 'utf8')));
  if (process.argv[11]) await shot(process.argv[11]);
}

// ---------------------------------------------------------------- the PROPERTIES box (owner 2026-12-23, "these should be 4 small
// icon button, actually move i dont need, i just drag.. layer name doesnt need to be there"). Same saved full board.
//   props-drag   can each row kind that had Move up / down be DRAGGED in the tree? A real drag (mouse: press + move; phone: a
//                long-press, then move) from a row onto the row below it; the order read before and after
//   props-shots  a Vector layer, a Pixel paint layer and a feature row selected, then the inline rename open
//   props-jumps  the canvas / panels while selecting rows and opening the rename
//   props-rename the stored board after a rename through the build's own path (the Name box, or the click on the selected
//                row's name): the same name must store the same bytes
const ORDER_OF = (type) => `JSON.stringify((() => { const card = document.querySelector('#editorLayerStackList > [data-stack-type="${type}"]');
  return { features: [...document.querySelectorAll('#editorLayerStackList > [data-stack-key]')].map((c) => c.dataset.stackKey),
    subs: card ? [...card.querySelectorAll('.ed-stack-sub-pick')].map((b) => b.dataset.edSub) : [] }; })())`;
async function realDrag(fromSel, toSel) {
  const pts = await evj(`JSON.stringify((() => { const a = document.querySelector(${JSON.stringify(fromSel)}), b = document.querySelector(${JSON.stringify(toSel)});
    if (!a || !b) return null; const r = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, ty: q.bottom + 4 }; })())`);
  if (!pts) return 'MISSING';
  const steps = 12;
  if (SZ.touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts.x, y: pts.y }] });
    await sleep(700); // past the long-press hold (ROW_DRAG holdMs)
    for (let k = 1; k <= steps; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pts.x, y: pts.y + (pts.ty - pts.y) * k / steps }] }); await sleep(30); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts.x, y: pts.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts.x, y: pts.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let k = 1; k <= steps; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts.x, y: pts.y + (pts.ty - pts.y) * k / steps, button: 'left', buttons: 1 }); await sleep(30); }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pts.x, y: pts.ty, button: 'left', buttons: 0, clickCount: 1 });
  }
  await sleep(1500);
  return 'ok';
}
async function jobPropsDrag() {
  const entries = await fullBoard();
  const out = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    const rows = [];
    for (const [kind, type] of [['vectorLayer', 'draw'], ['pixelLayer', 'height']]) {
      await pick(kind, 1200); await unfold(); await showSubs(type);
      const before = await evj(ORDER_OF(type));
      const card = `#editorLayerStackList > [data-stack-type="${type}"]`;
      const t = await realDrag(`${card} .ed-stack-sub:nth-child(1) .ed-stack-sub-name`, `${card} .ed-stack-sub:nth-child(2)`);
      await unfold(); await showSubs(type);
      const after = await evj(ORDER_OF(type));
      rows.push({ kind, act: t, before: before.subs, after: after.subs, moved: before.subs.join('|') !== after.subs.join('|') });
    }
    // a feature row (the Vector's head) dragged below the next feature
    await pick('vector', 1200); await unfold();
    const f0 = await evj(ORDER_OF('draw'));
    const vi = f0.features.indexOf(await ev(`document.querySelector('#editorLayerStackList > [data-stack-type="draw"]')?.dataset.stackKey || ''`));
    const next = f0.features[vi + 1];
    const t = next ? await realDrag(`#editorLayerStackList > [data-stack-key="${f0.features[vi]}"] > .layer-card-head .layer-card-title`, `#editorLayerStackList > [data-stack-key="${next}"] > .layer-card-head`) : 'no next';
    await unfold();
    const f1 = await evj(ORDER_OF('draw'));
    rows.push({ kind: 'feature', act: t, before: f0.features, after: f1.features, moved: f0.features.join('|') !== f1.features.join('|') });
    out[sk] = rows;
    console.log('props-drag', sk, JSON.stringify(rows));
  }
  writeFileSync(path.join(OUT, `props-drag-${LABEL}.json`), JSON.stringify({ out, pageErrors }, null, 1));
}

/** The selected row's name element (the branch renames by a click on it). */
const SEL_NAME = '#editorLayerStackList .ed-stack-sub.is-selected .ed-stack-sub-name, #editorLayerStackList .is-selected:not(.sub-selected) > .layer-card-head .layer-card-title';
/** Open the rename the build offers: the baseline's Name box focused, else a real click on the selected row's name. */
async function openRename() {
  if (await ev(`!!document.getElementById('edPropsName')`)) return realTap('#edPropsName', 500);
  await unfold();
  return realTap(SEL_NAME, 600);
}
/** Type `text` into the focused rename (every character replaced) and press Enter -- real CDP keys. */
async function typeRename(text) {
  await ev(`(() => { const a = document.activeElement; if (a && a.select) a.select(); return a ? a.id || a.className : 'none'; })()`);
  await send('Input.insertText', { text });
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await sleep(1200);
}
const MENU_LABELS = `(() => { const m = document.querySelector('.context-menu-popover'); return m ? [...m.querySelectorAll('.context-menu-row-label')].map((x) => x.textContent).join(' | ') : 'no menu'; })()`;
/** Right-click (mouse) or hold (touch, no move) on a row: the row menu. `move` px: the finger moves that far during the hold. */
async function rowMenu(sel, { move = 0, holdMs = 800 } = {}) {
  const at = await evj(`JSON.stringify((() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left + Math.min(60, r.width / 2), y: r.top + r.height / 2 }; })())`);
  if (!at) return 'MISSING';
  if (SZ.touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
    if (move) for (let k = 1; k <= 6; k++) { await sleep(30); await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x, y: at.y + move * k / 6 }] }); }
    await sleep(holdMs);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'right', buttons: 2, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'right', buttons: 0, clickCount: 1 });
  }
  await sleep(900);
  return ev(MENU_LABELS);
}
const closeMenu = () => ev(`(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), document.querySelector('.context-menu-popover')?.remove(), 1)`);
const escapeKey = async () => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(600);
};
async function jobPropsShots() {
  const entries = await fullBoard();
  const shots = [], notes = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    const dir = `${LABEL}/${sk}-${S.w}x${S.h}`;
    for (const [kind, name] of [['vectorLayer', 'vector-layer'], ['pixelLayer', 'pixel-layer'], ['vector', 'feature']]) {
      await pick(kind, 1500);
      if (sk === 'phone') {
        await refold(); shots.push(await shot(`${dir}/${name}-folded.png`));
        await unfold(900); shots.push(await shot(`${dir}/${name}-open.png`));
      } else shots.push(await shot(`${dir}/${name}.png`));
      notes[`${sk}:${kind}:props`] = await ev(`[...document.querySelectorAll('#editorLayerProps button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()).join(' | ')`);
    }
    await pick('vectorLayer', 1500);
    notes[`${sk}:rename`] = await openRename();
    shots.push(await shot(`${dir}/rename-open.png`));
    notes[`${sk}:renameFocus`] = await ev(`(() => { const a = document.activeElement; return a ? (a.id || a.className) + ' = ' + a.value : 'none'; })()`);
    await escapeKey();
    // the row menu (right-click / hold) on the selected Vector layer row (the branch; the baseline has none)
    await unfold();
    notes[`${sk}:menu`] = await rowMenu('#editorLayerStackList .ed-stack-sub.is-selected');
    shots.push(await shot(`${dir}/menu-open.png`));
    await closeMenu(); await sleep(400);
    console.log('props-shots', sk, JSON.stringify(Object.fromEntries(Object.entries(notes).filter(([k]) => k.startsWith(sk)))));
  }
  writeFileSync(path.join(OUT, `props-shots-${LABEL}.json`), JSON.stringify({ shots, notes, pageErrors }, null, 1));
}
/** The gestures with real input: a hold / right-click opens the menu, a moved hold does not, a drag still reorders, a quick
 *  tap selects, the second tap on the selected name renames. */
async function jobPropsGestures() {
  const entries = await fullBoard();
  const out = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    const r = {};
    await pick('vectorLayer', 1500); await unfold();
    r.hold = await rowMenu('#editorLayerStackList .ed-stack-sub.is-selected'); await closeMenu(); await sleep(300);
    if (S.touch) { await unfold(); r.movedHold = await rowMenu('#editorLayerStackList .ed-stack-sub.is-selected', { move: 30 }); await closeMenu(); await sleep(300); }
    await unfold();
    const f0 = await evj(ORDER_OF('draw'));
    const lat = await ev(`document.querySelector('#editorLayerStackList > [data-stack-type="lattice"]')?.dataset.stackKey || ''`);
    const drawKey = await ev(`document.querySelector('#editorLayerStackList > [data-stack-type="draw"]')?.dataset.stackKey || ''`);
    const vi = f0.features.indexOf(drawKey), next = f0.features[vi + 1];
    r.drag = next ? await realDrag(`#editorLayerStackList > [data-stack-key="${drawKey}"] > .layer-card-head .layer-card-title`, `#editorLayerStackList > [data-stack-key="${next}"] > .layer-card-head`) : 'no next';
    r.menuAfterDrag = await ev(MENU_LABELS); await closeMenu();
    await unfold();
    const f1 = await evj(ORDER_OF('draw'));
    r.dragMoved = f0.features.join('|') !== f1.features.join('|');
    await unfold();
    r.tap = await realTap(`#editorLayerStackList > [data-stack-key="${lat}"] > .layer-card-head .layer-card-title`, 1200);
    r.tapSelected = await ev(`import('/b-spline-gen/html/main/layer-stack.js').then((m) => JSON.stringify(m.editorSelection()))`);
    await unfold(); await showSubs('draw');
    const vr = ROW_OF.vectorLayer(await evj(ROWS));
    await realTap('#' + vr.id, 1200);
    await unfold();
    await realTap(SEL_NAME, 800);
    r.secondTapRename = await ev(`(() => { const a = document.activeElement; return a && a.classList.contains('ed-stack-rename') ? 'rename open: ' + a.value : 'no rename (' + (a && (a.id || a.className)) + ')'; })()`);
    await escapeKey();
    out[sk] = r;
    console.log('props-gestures', sk, JSON.stringify(r));
  }
  writeFileSync(path.join(OUT, `props-gestures-${LABEL}.json`), JSON.stringify({ out, pageErrors }, null, 1));
}
async function jobPropsJumps() {
  const entries = await fullBoard();
  const out = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    const rows = [];
    await pick('vector', 1500);
    for (const [kind, label] of [['vectorLayer', 'select a Vector layer row'], ['pixelLayer', 'select a Pixel paint layer row'], ['vector', 'select a feature row (Vector)'], ['vectorLayer', 'select a Vector layer row again']]) {
      await unfold(); if (kind === 'vectorLayer') await showSubs('draw'); if (kind === 'pixelLayer') await showSubs('height');
      const r = ROW_OF[kind](await evj(ROWS));
      rows.push(await measure(label, async () => (r ? realTap('#' + r.id, 0) : 'no row'), 1600));
    }
    await unfold();
    rows.push(await measure('open the rename', () => openRename(), 1200));
    await escapeKey();
    out[sk] = rows;
    console.log('props-jumps', sk, JSON.stringify(rows.map((r) => [r.label, ...['#editorSVGContainer', '#editorLayerProps', '#editorDrawerBody', 'FIRSTHEAD'].map((k) => (r[k] ? `${r[k].dy}/${r[k].swing}` : null))])));
  }
  writeFileSync(path.join(OUT, `props-jumps-${LABEL}.json`), JSON.stringify({ out, pageErrors }, null, 1));
}
/** The stored board after the same renames through the build's own path (feature, Vector layer, Pixel paint layer). */
async function jobPropsRename() {
  const res = {};
  for (const [fixture, kinds] of [['vector2', ['vector', 'vectorLayer']], ['pixel2', ['pixel', 'pixelLayer']]]) {
    const entries = JSON.parse(readFileSync(path.join(OUT, 'fixtures', `${fixture}.json`), 'utf8'));
    await load(SIZES.desktop, entries); await settled();
    const st0 = await evj(STORED);
    await openEditor();
    const acts = [];
    for (const [i, kind] of kinds.entries()) {
      acts.push(await pick(kind, 1500));
      acts.push(await openRename());
      await typeRename(`Renamed ${i + 1}`);
    }
    const tree = await evj(`JSON.stringify([...document.querySelectorAll('#editorLayerStackList [data-ed-select]')].map((b) => (b.textContent || '').trim().slice(0, 24)))`);
    await click('#editorApply', 2500);
    const h1 = await settled(), st1 = await evj(STORED);
    const changedKeys = Object.keys({ ...st0.perKey, ...st1.perKey }).filter((k) => st0.perKey[k] !== st1.perKey[k]);
    res[fixture] = { before: st0.hash, after: st1.hash, perKey: st1.perKey, changedKeys, heights: h1, tree, acts };
    console.log('props-rename', fixture, JSON.stringify({ before: st0.hash, after: st1.hash, changedKeys, tree, acts }));
  }
  writeFileSync(path.join(OUT, `props-rename-${LABEL}.json`), JSON.stringify({ res, pageErrors }, null, 1));
}
// the list styles (owner 2026-12-23: main/layer-stack.js LAYER_LIST_STYLES on #editorLayerStack); a Vector layer selected, the
// list open; the contrast of the row text / icons on their own (composited) background, from the computed colours, and a pixel
// sample of the screenshot under the selected row's name
const CONTRAST = `JSON.stringify((() => {
  const rgb = (c) => { const m = String(c).match(/[\\d.]+/g) || []; return { r: +m[0], g: +m[1], b: +m[2], a: m[3] == null ? 1 : +m[3] }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (e) => { const stack = []; for (let n = e; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.a > 0) { stack.push(c); if (c.a >= 1) break; } } let out = { r: 255, g: 255, b: 255 }; for (const c of stack.reverse()) out = { r: c.r * c.a + out.r * (1 - c.a), g: c.g * c.a + out.g * (1 - c.a), b: c.b * c.a + out.b * (1 - c.a) }; return out; };
  const ratio = (e) => { if (!e) return null; const fg = rgb(getComputedStyle(e).color); let op = 1; for (let n = e; n; n = n.parentElement) op *= +getComputedStyle(n).opacity; const bg = bgOf(e);
    const k = op * fg.a, f = { r: fg.r * k + bg.r * (1 - k), g: fg.g * k + bg.g * (1 - k), b: fg.b * k + bg.b * (1 - k) };
    const L1 = lum(f), L2 = lum(bg); return Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100; };
  const q = (s) => document.querySelector(s);
  return { featureName: ratio(q('#editorLayerStackList .layer-card:not(.is-selected):not(.ed-stack-line) > .layer-card-head .layer-card-title')),
    layerName: ratio(q('#editorLayerStackList .ed-stack-sub:not(.is-selected) .ed-stack-sub-name')),
    selectedName: ratio(q('#editorLayerStackList .ed-stack-sub.is-selected .ed-stack-sub-name')),
    eye: ratio(q('#editorLayerStackList .layer-card:not(.is-selected) .ed-stack-eye:not(.is-hidden)')),
    selectedEye: ratio(q('#editorLayerStackList .ed-stack-sub.is-selected .ed-stack-eye')),
    lockOff: ((e) => (e ? getComputedStyle(e).visibility : null))(q('#editorLayerStackList .ed-stack-tog[data-row-entry="lock"].is-off')), // listmock2: no icon unless locked / hovered
    lockOn: ratio(q('#editorLayerStackList .ed-stack-tog[data-row-entry="lock"]:not(.is-off)')),
    title: ratio(q('#editorLayerStackTitle')),
    rowH: Math.round(q('#editorLayerStackList .layer-card:not(.ed-stack-line) > .layer-card-head')?.getBoundingClientRect().height || 0),
    subH: Math.round(q('#editorLayerStackList .ed-stack-sub')?.getBoundingClientRect().height || 0) };
})())`;
async function jobPropsVariants() {
  const entries = await fullBoard();
  const shots = [], contrast = {};
  const LS = `import('/b-spline-gen/html/core/layer-list-style.js')`;
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    const styles = await evj(`${LS}.then((m) => JSON.stringify(m.LAYER_LIST_STYLES.map((s) => s.id)))`);
    await pick('vectorLayer', 1500); await unfold(900);
    for (const v of styles) {
      await ev(`${LS}.then((m) => (m.setLayerListStyle('${v}'), 1))`); await sleep(600);
      await unfold();
      shots.push(await shot(`variants/variant-${v}-${sk}.png`));
      contrast[`${v}:${sk}`] = await evj(CONTRAST);
      console.log('variant', v, sk, JSON.stringify(contrast[`${v}:${sk}`]));
    }
    // a lock ON (the Vector feature locked through its own row toggle), sampled, then unlocked again
    await ev(`(() => { const b = document.querySelector('#editorLayerStackList > [data-stack-type="draw"] > .layer-card-head .ed-stack-tog[data-row-entry="lock"]'); b && b.click(); return 1; })()`); await sleep(800);
    await unfold();
    contrast[`${sk}:locked`] = await evj(CONTRAST);
    shots.push(await shot(`variants/locked-${sk}.png`));
    await ev(`(() => { const b = document.querySelector('#editorLayerStackList .ed-stack-tog[data-row-entry="lock"]:not(.is-off)'); b && b.click(); return 1; })()`); await sleep(500);
    console.log('locked', sk, JSON.stringify(contrast[`${sk}:locked`]));
    await ev(`${LS}.then((m) => (m.setLayerListStyle(null), 1))`);
  }
  // the list's own menu (owner: "I'd pick in the layer list by right clicking"): a right-click / a hold on its title
  const listMenu = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    await pick('vectorLayer', 1500); await unfold(900);
    listMenu[sk] = await rowMenu('#editorLayerStackTitle');
    listMenu[`${sk}:checked`] = await ev(`[...document.querySelectorAll('.context-menu-popover .context-menu-row')].map((r) => r.getAttribute('aria-checked')).join(',')`);
    listMenu[`${sk}:folded`] = await folded(); // a hold on the title opened the menu, never folded the list
    shots.push(await shot(`variants/list-menu-${sk}.png`));
    await closeMenu(); await sleep(300);
    console.log('list menu', sk, JSON.stringify(listMenu));
  }
  writeFileSync(path.join(OUT, `props-variants-${LABEL}.json`), JSON.stringify({ shots, contrast, listMenu, pageErrors }, null, 1));
}


// the list refinements (owner 2026-12-23, listmock2 "Proposed"): the lock only when locked (dark) or under the mouse (faint),
// two levels (feature 36 px / 600, layer 32 px / 14 px, a 24 px rounded-square chip), the parent of the selected layer tinted,
// the Lattice kind chips drawn in the kinds' colours. One lattice layer (Rails) locked, a Vector layer selected, and on the
// desktop the mouse resting on the Ties row; computed styles read on the real rows
const REFINE = `JSON.stringify((() => {
  const q = (s) => document.querySelector(s), cs = (e) => (e ? getComputedStyle(e) : null), R = (v) => Math.round(v * 10) / 10;
  const box = (e) => (e ? e.getBoundingClientRect() : null);
  const lockOf = (row) => row && row.querySelector('.ed-stack-tog[data-row-entry="lock"]');
  const L = (row) => { const b = lockOf(row), c = cs(b); return b ? { vis: c.visibility, op: c.opacity, color: c.color, w: R(box(b).width) } : null; };
  const subs = [...document.querySelectorAll('#editorLayerStackList .ed-stack-sub')];
  const byName = (n) => subs.find((r) => (r.querySelector('.ed-stack-sub-name')?.textContent || '').trim() === n);
  const locked = subs.find((r) => lockOf(r) && !lockOf(r).classList.contains('is-off'));
  const hovered = subs.find((r) => r.matches(':hover'));
  const plain = [...document.querySelectorAll('#editorLayerStackList .layer-card:not(.is-selected):not(.ed-stack-line) > .layer-card-head')].find((h) => lockOf(h) && !h.matches(':hover'));
  const selSub = q('#editorLayerStackList .ed-stack-sub.is-selected'), parent = q('#editorLayerStackList .layer-card.sub-selected > .layer-card-head');
  const feat = q('#editorLayerStackList .layer-card:not(.ed-stack-line) > .layer-card-head'), sub = subs[0];
  const chip = sub && sub.querySelector('.ed-stack-sub-icon'), fchip = feat && feat.querySelector('.layer-card-icon');
  const eyeX = (row) => { const e = row && row.querySelector('.ed-stack-eye'); return e ? R(box(e).left) : null; };
  const pics = [...document.querySelectorAll('#editorLayerStackList .ed-stack-chip-pic')].map((c) => {
    const g = c.querySelector('svg [style]'); const st = cs(g); return { kind: c.dataset.chipKind, fill: st.fill, stroke: st.stroke }; });
  return { lockedRow: locked ? locked.querySelector('.ed-stack-sub-name').textContent.trim() : null, lockOn: L(locked),
    hoveredRow: hovered ? hovered.querySelector('.ed-stack-sub-name').textContent.trim() : null, lockHover: L(hovered),
    plainRow: plain ? plain.querySelector('.layer-card-title').textContent.trim() : null, lockPlain: L(plain),
    eyesX: [...new Set([locked, hovered, plain, selSub].filter(Boolean).map(eyeX))],
    featH: R(box(feat).height), featWeight: cs(feat.querySelector('.layer-card-title')).fontWeight, featChip: fchip ? [R(box(fchip).width), cs(fchip).borderRadius] : null,
    subH: R(box(sub).height), subFont: cs(sub.querySelector('.ed-stack-sub-name')).fontSize, subWeight: cs(sub.querySelector('.ed-stack-sub-name')).fontWeight,
    subChip: chip ? [R(box(chip).width), R(box(chip).height), cs(chip).borderRadius, cs(chip).backgroundColor] : null,
    parentBg: parent ? cs(parent).backgroundColor : null, parentRow: parent ? parent.querySelector('.layer-card-title').textContent.trim() : null,
    selectedBg: selSub ? cs(selSub).backgroundColor : null, plainBg: plain ? cs(plain).backgroundColor : null, pics };
})())`;
async function jobPropsRefine() {
  const entries = await fullBoard();
  const out = {}, shots = [];
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    await pick('vectorLayer', 1500); await unfold(900);
    await showSubs('lattice');
    // Rails locked through its own lock (an unlocked lock has no icon on screen: the app's toggle, clicked in place)
    out[`${sk}:lock`] = await ev(`(() => { const r = [...document.querySelectorAll('#editorLayerStackList .ed-stack-sub')].find((x) => (x.querySelector('.ed-stack-sub-name')?.textContent || '').trim() === 'Rails');
      const b = r && r.querySelector('.ed-stack-tog[data-row-entry="lock"]'); if (!b) return 'no Rails lock'; b.click(); return 'ok'; })()`);
    await sleep(800);
    await ev(`document.querySelector('#editorLayerStackList .ed-stack-sub.is-selected')?.scrollIntoView({ block: 'nearest' }), 1`); await sleep(200);
    if (!S.touch) { // the mouse resting on the Ties row (a row with a lock; a Vector's inner layers have none)
      const at = await evj(`JSON.stringify((() => { const r = [...document.querySelectorAll('#editorLayerStackList .ed-stack-sub')].find((x) => (x.querySelector('.ed-stack-sub-name')?.textContent || '').trim() === 'Ties'); if (!r) return null;
        r.scrollIntoView({ block: 'nearest' }); const b = r.getBoundingClientRect(); return { x: b.left + b.width * 0.4, y: b.top + b.height / 2 }; })())`);
      if (at) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y }); await sleep(400); }
    }
    out[sk] = await evj(REFINE);
    shots.push(await shot(`refine/${sk}.png`));
    console.log('props-refine', sk, out[`${sk}:lock`], JSON.stringify(out[sk]));
  }
  writeFileSync(path.join(OUT, `props-refine-${LABEL}.json`), JSON.stringify({ out, shots, pageErrors }, null, 1));
}

// the conscious collapse + the list's separator (owner 2026-12-23): the title line folds / opens the list; a pick never folds
// it; the separator (a REAL drag) sets the list's height, all the way up folds it; the canvas never moves
const LIST_STATE = `JSON.stringify((() => { const p = document.getElementById('editorLayerStack'), l = document.getElementById('editorLayerStackList'), h = document.getElementById('editorLayerStackSplit');
  const R = (v) => Math.round(v * 10) / 10, c = document.getElementById('editorSVGContainer')?.getBoundingClientRect();
  return { folded: p.classList.contains('is-folded'), listH: l.getClientRects().length ? R(l.getBoundingClientRect().height) : 0, path: document.getElementById('editorLayerStackPathText')?.dataset.path || '',
    pathShown: !!document.getElementById('editorLayerStackPathText')?.getClientRects().length, props: !!document.getElementById('editorLayerProps')?.getClientRects().length,
    split: h && h.getClientRects().length ? R(h.getBoundingClientRect().height) : 0, chevron: R(document.getElementById('editorLayerStackPathToggle')?.getBoundingClientRect().height || 0),
    stored: localStorage.getItem('bspline.editor.layerListHeightPx'), canvas: c ? [R(c.top), R(c.height)] : null }; })())`;
async function dragSplit(dy, { steps = 14 } = {}) {
  const at = await evj(`JSON.stringify((() => { const e = document.getElementById('editorLayerStackSplit'); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
  if (!at) return 'MISSING';
  if (SZ.touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
    for (let k = 1; k <= steps; k++) { await sleep(25); await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x, y: at.y + dy * k / steps }] }); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let k = 1; k <= steps; k++) { await sleep(25); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y + dy * k / steps, button: 'left', buttons: 1 }); }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y + dy, button: 'left', buttons: 0, clickCount: 1 });
  }
  return 'ok';
}
async function jobPropsFold() {
  const entries = await fullBoard();
  const out = {}, shots = [];
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor(); // a fresh device: no stored height; a phone starts folded (the peek keeps Generate), a desktop open
    const r = { steps: [] };
    const st = async (label) => { const v = await evj(LIST_STATE); r.steps.push([label, v]); return v; };
    await st('editor opened');
    shots.push(await shot(`fold/${sk}-start.png`));
    await pick('vectorLayer', 1500);
    await st('a Vector layer picked');
    shots.push(await shot(`fold/${sk}-open.png`));
    // a pick with the list open: it stays open, nothing moves
    r.pickJump = await measure('pick a Pixel layer with the list open', async () => { await showSubs('height'); const x = ROW_OF.pixelLayer(await evj(ROWS)); return x ? realTap('#' + x.id, 0) : 'no row'; }, 1600);
    await st('a Pixel layer picked');
    await pick('vectorLayer', 1500);
    r.chevron = await realTap('#editorLayerStackPathToggle', 900);
    await st('chevron tapped');
    shots.push(await shot(`fold/${sk}-folded.png`));
    r.title = await realTap('#editorLayerStackTitle', 900);
    await st('word Layers tapped');
    // the separator: shorter, taller (the canvas watched through each drag), then all the way up, then down from folded
    r.dragUp = await measure('separator dragged up 60', () => dragSplit(-60), 900);
    await st('separator up 60');
    shots.push(await shot(`fold/${sk}-split-short.png`));
    r.dragDown = await measure('separator dragged down 140', () => dragSplit(140), 900);
    await st('separator down 140');
    shots.push(await shot(`fold/${sk}-split-tall.png`));
    r.dragTop = await measure('separator dragged all the way up', () => dragSplit(-600), 900);
    await st('separator to the top');
    shots.push(await shot(`fold/${sk}-split-top.png`));
    r.dragOpen = await measure('separator dragged down 120 from folded', () => dragSplit(120), 900);
    const opened = await st('separator down from folded');
    // the stored height (an app preference, localStorage): the page reloaded with it, the editor reopened
    await load(S, { ...entries, 'bspline.editor.layerListHeightPx': String(opened.stored) }); await settled(); await openEditor(); await unfold();
    const back = await st('reloaded');
    r.restored = back.listH === opened.listH;
    out[sk] = r;
    console.log('props-fold', sk, JSON.stringify(r.steps.map(([l, v]) => [l, v.folded, v.listH, v.path, v.stored, v.canvas && v.canvas.join('/')])),
      JSON.stringify(['pickJump', 'dragUp', 'dragDown', 'dragTop', 'dragOpen'].map((k) => [k, r[k]['#editorSVGContainer']])), 'restored', r.restored);
  }
  writeFileSync(path.join(OUT, `props-fold-${LABEL}.json`), JSON.stringify({ out, shots, pageErrors }, null, 1));
}

// the title line's + as the Add feature MENU (owner 2026-12-23): a mouse hovers it open (no click), a finger taps it open
const ADD_MENU = `JSON.stringify((() => { const g = document.getElementById('editorLayerStackAddGrid'); const open = !!g && g.style.display !== 'none';
  return { open, items: open ? [...g.querySelectorAll('.layer-add-option')].map((b) => b.textContent.trim()) : [], rowH: open ? Math.round(g.querySelector('.layer-add-option').getBoundingClientRect().height) : 0,
    add: (() => { const b = document.getElementById('edProps_addLayer'); return b ? { title: b.title, disabled: b.disabled } : null; })() }; })())`;
async function jobPropsAddMenu() {
  const entries = await fullBoard();
  const out = {}, shots = [];
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await openEditor();
    await pick('vectorLayer', 1500);
    const at = await evj(`JSON.stringify((() => { const r = document.getElementById('editorLayerStackAddBtn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
    if (SZ.touch) {
      out[`${sk}:before`] = await evj(ADD_MENU);
      await realTap('#editorLayerStackAddBtn', 700);
    } else {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x - 120, y: at.y + 40 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
      await sleep(60); out[`${sk}:at60ms`] = await evj(ADD_MENU);
      await sleep(400);
    }
    out[sk] = await evj(ADD_MENU);
    shots.push(await shot(`addmenu/${sk}-open.png`));
    if (!SZ.touch) { // the pointer leaves both: it closes
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x - 400, y: at.y + 300 });
      await sleep(600); out[`${sk}:left`] = await evj(ADD_MENU);
    } else { await realTap('#editorLayerStackTitle', 500); await realTap('#editorLayerStackTitle', 500); }
    // the bar's Add layer on a feature without layers (the Lattice): greyed
    await pick('lattice', 1200);
    out[`${sk}:lattice`] = (await evj(ADD_MENU)).add;
    shots.push(await shot(`addmenu/${sk}-lattice-bar.png`));
    console.log('props-addmenu', sk, JSON.stringify(Object.fromEntries(Object.entries(out).filter(([k]) => k.startsWith(sk)))));
  }
  writeFileSync(path.join(OUT, `props-addmenu-${LABEL}.json`), JSON.stringify({ out, shots, pageErrors }, null, 1));
}

// ---------------------------------------------------------------- feature icons (owner 2026-12-24)
// "We can also use the same icon we use for layers for their panels": the feature icons (core/feature-icons.js) in the layer
// lists, the + menus and the feature panels' headers. Per size: the sidebar's headers (Wood frame, Mesh settings) and its
// Features list + its add tiles; the editor's list, its + menu and each feature row selected (its panel). The measures:
// what each place shows (a library icon's name, else its emoji), its box, the gap between its centre and the text's.
const ICON_AT = `(sel) => { const h = document.querySelector(sel); if (!h || !h.getClientRects().length) return null;
  const i = h.querySelector('svg[data-lib-icon], img.noto-emoji, .layer-card-icon, .layer-add-icon');
  const pic = i && (i.matches('svg[data-lib-icon], img.noto-emoji') ? i : i.querySelector('svg[data-lib-icon], img.noto-emoji'));
  const name = pic ? (pic.getAttribute('data-lib-icon') || 'emoji:' + pic.getAttribute('alt')) : (i ? 'text:' + i.textContent.trim() : null);
  const r = pic ? pic.getBoundingClientRect() : null, hr = h.getBoundingClientRect();
  const rng = document.createRange(); const tn = [...h.querySelectorAll('*'), h].flatMap((e) => [...e.childNodes]).find((n) => n.nodeType === 3 && /[A-Za-z]/.test(n.textContent));
  let tc = null; if (tn) { rng.selectNodeContents(tn); const tr = rng.getBoundingClientRect(); tc = tr.top + tr.height / 2; }
  const fs = parseFloat(getComputedStyle(tn ? tn.parentElement : h).fontSize);
  return { name, w: r && Math.round(r.width * 10) / 10, h: r && Math.round(r.height * 10) / 10, em: r && fs ? Math.round(r.height / fs * 100) / 100 : null,
    centreOff: r && tc != null ? Math.round((r.top + r.height / 2 - tc) * 10) / 10 : null, rowH: Math.round(hr.height) }; }`;
const ICONS_NOW = `JSON.stringify((() => { const at = ${ICON_AT};
  const heads = Object.fromEntries([...document.querySelectorAll('.cad-sidebar .panel > .panel-header')].map((h) => [[...h.parentElement.classList].find((c) => c.startsWith('panel-') && c !== 'panel-body') || '?', h]).filter(([k]) => k !== '?').map(([k, h]) => { h.dataset.__fi = k; return [k, at('[data-__fi="' + k + '"]')]; }));
  const rows = (list) => [...document.querySelectorAll('#' + list + ' > [data-stack-type], #' + list + ' > [data-stack-fixed]')].map((c, n) => { const head = c.querySelector(':scope > .layer-card-head'); head.dataset.__fr = list + n; return [c.dataset.stackType || 'fixed:' + c.dataset.stackFixed, at('[data-__fr="' + list + n + '"]')]; });
  const tiles = (grid) => [...document.querySelectorAll('#' + grid + ' .layer-add-option')].map((b) => [b.id.replace(/^.*_/, ''), at('#' + b.id)]);
  const edHeads = [...document.querySelectorAll('#editorDrawerContent .layers-header, #editorDrawerContent .editor-lattice-panel-header')].filter((h) => h.getClientRects().length).map((h, n) => { h.dataset.__fe = n; return [h.closest('[id]')?.id, at('[data-__fe="' + n + '"]')]; });
  return { sidebarHeaders: heads, sidebarRows: rows('layerStackList'), editorRows: rows('editorLayerStackList'), sidebarTiles: tiles('layerStackAddGrid'), editorTiles: tiles('editorLayerStackAddGrid'), editorHeaders: edHeads };
})())`;
ROW_OF.frame = (rs) => rs.find((r) => r.type === 'fixed:frame');
const foldAllSidebar = () => ev(`(() => { for (const h of document.querySelectorAll('.cad-sidebar .cad-sidebar-sections .panel > .panel-header')) if (!h.classList.contains('collapsed') && window.togglePanel) window.togglePanel(h); return 1; })()`);
const sidebarTo = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 0; e.scrollIntoView({ block: 'start' });
  for (let n = e.parentElement; n; n = n.parentElement) { const s = getComputedStyle(n); if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight) { n.scrollTop -= 60; break; } } return 1; })()`);
async function jobFeatureIcons() {
  const entries = await fullBoard();
  const out = {}, shots = [];
  for (const [sk, S] of Object.entries(SIZES)) {
    const dir = `${LABEL}/${sk}-${S.w}x${S.h}`;
    await load(S, entries); await settled();
    // the sidebar: every panel folded, its three branches open; the Board headers, the Mesh header, the Features list
    await foldAllSidebar();
    for (const b of ['board', 'surface', 'layers']) await ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => (m.setSidebarTab('${b}'), 1))`);
    await sleep(800);
    await sidebarTo('.cad-sidebar .panel.panel-stock'); await sleep(400);
    shots.push(await shot(`${dir}/sidebar-board-headers.png`));
    await sidebarTo('.cad-sidebar .panel.panel-filter'); await sleep(400);
    shots.push(await shot(`${dir}/sidebar-mesh-header.png`));
    await sidebarTo('#layerStackList > :first-child'); await sleep(400);
    shots.push(await shot(`${dir}/sidebar-features.png`));
    if ((await realTap('#layerStackAddBtn', 700)) === 'ok') { shots.push(await shot(`${dir}/sidebar-add-tiles.png`)); out[`${sk}:sidebar`] = await evj(ICONS_NOW); await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(300); await realTap('#layerStackAddBtn', 500); }
    else out[`${sk}:sidebar`] = await evj(ICONS_NOW);
    // the editor: its list, its + menu, each feature row selected
    await openEditor();
    await pick('vector', 1500); await unfold(800);
    shots.push(await shot(`${dir}/editor-list.png`));
    const at = await evj(`JSON.stringify((() => { const r = document.getElementById('editorLayerStackAddBtn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
    if (SZ.touch) await realTap('#editorLayerStackAddBtn', 700);
    else { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y }); await sleep(500); }
    shots.push(await shot(`${dir}/editor-add-menu.png`));
    out[`${sk}:editorMenu`] = await evj(ICONS_NOW);
    if (SZ.touch) { await realTap('#editorLayerStackTitle', 500); await realTap('#editorLayerStackTitle', 500); }
    else { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x - 400, y: at.y + 300 }); await sleep(600); }
    for (const kind of ['frame', 'vector', 'lattice', 'bricks', 'pixel', 'mesh']) {
      const t = await pick(kind, 1500); await unfold(800);
      shots.push(await shot(`${dir}/editor-${kind}.png`));
      out[`${sk}:editor:${kind}`] = { tap: t, ...(await evj(ICONS_NOW)) };
      out[`${sk}:editor:${kind}`] = { tap: t, editorHeaders: out[`${sk}:editor:${kind}`].editorHeaders, editorRows: kind === 'frame' ? out[`${sk}:editor:${kind}`].editorRows : undefined };
    }
    await click('#editorCancel', 1200);
    console.log('feature-icons', sk, JSON.stringify(out[`${sk}:sidebar`]).slice(0, 600));
  }
  writeFileSync(path.join(OUT, `feature-icons-${LABEL}.json`), JSON.stringify({ out, shots, pageErrors }, null, 1));
}

// ---------------------------------------------------------------- sidebar-list (owner 2026-12-23 mock, "Great"; 2026-12-24: the main
// sidebar's Features section takes the 2D editor's list: one frame, its rows, the selected row's card UNDER the list).
//   sl-shots  per size: the Features list; the Lattice open with Ties selected (the mock's state); a Vector layer selected; the
//             Wood frame selected; the row menu open (the branch only). Each build its own folder (<label>/).
//   sl-jumps  per size: every row / layer row / chevron tap, real input, the rects of the title line, every list row and the
//             card's top read before and after (the shift outside the card), and the sidebar's scrollTop
// Both builds load the SAME saved full board (<out>/fixtures/full.json: copy it from an earlier run).
const SL_ROWS = `JSON.stringify([...document.querySelectorAll('#layerStackList > [data-stack-key], #layerStackList > [data-stack-fixed]')].map((c) => ({ key: c.dataset.stackKey || c.dataset.stackFixed,
  type: c.dataset.stackType || (c.dataset.stackFixed ? 'fixed' : 'line'), title: (c.querySelector(':scope > .layer-card-head .layer-card-title')?.textContent || '').trim(),
  subs: [...c.querySelectorAll(':scope > .ed-stack-subs .ed-stack-sub-pick')].map((b) => ({ id: b.id, name: (b.textContent || '').trim() })) })))`;
/** A feature's layer rows shown (the branch: its chevron; the baseline: its card opened by its name). */
async function slShowSubs(key) {
  const rows = await evj(SL_ROWS), r = rows.find((x) => x.key === key);
  if (r && r.subs.length && (await ev(`!!document.getElementById(${JSON.stringify(r.subs[0].id)})?.getClientRects().length`))) return r.subs;
  if ((await realTap(`#layerStackList [data-ed-caret="${key}"]`, 900)) === 'MISSING') await realTap(`#${'layerCardName_' + key.replace(/[^A-Za-z0-9_-]/g, '_')}`, 1200);
  return ((await evj(SL_ROWS)).find((x) => x.key === key) || {}).subs || [];
}
const slName = (key) => `#layerCardName_${key.replace(/[^A-Za-z0-9_-]/g, '_')}`;
async function jobSlShots() {
  const entries = await fullBoard();
  const shots = [], notes = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    const dir = `${LABEL}/${sk}-${S.w}x${S.h}`;
    await load(S, entries); await settled(); await revealFeatures();
    const rows = await evj(SL_ROWS);
    notes[sk] = { rows: rows.map((r) => [r.type, r.title, r.subs.length]) };
    const top = () => sidebarTo('#layerStackActions'); // the frame's title line (both builds have it)
    await top(); await sleep(400);
    shots.push(await shot(`${dir}/1-features.png`));
    const lat = rows.find((r) => r.type === 'lattice');
    if (lat) {
      const subs = await slShowSubs(lat.key);
      const ties = subs.find((s) => /ties/i.test(s.name)) || subs[1];
      if (ties) await realTap('#' + ties.id, 1500);
      await top(); await sleep(400);
      shots.push(await shot(`${dir}/2-lattice-ties.png`));
      notes[sk].ties = await evj(`JSON.stringify({ card: (document.querySelector('#layerStackCard .layer-card-detail-head')?.textContent || '').trim(), rows: [...document.querySelectorAll('#layerStackCard [data-card-row-wrap]')].map((x) => x.dataset.cardRowWrap) })`);
    }
    const vec = rows.find((r) => r.type === 'draw');
    if (vec) {
      const subs = await slShowSubs(vec.key);
      if (subs[0]) await realTap('#' + subs[0].id, 1500);
      await top(); await sleep(400);
      shots.push(await shot(`${dir}/3-vector-layer.png`));
    }
    await realTap(slName('frame'), 1500);
    await top(); await sleep(400);
    shots.push(await shot(`${dir}/4-wood-frame.png`));
    if (lat && (await ev(`!!document.getElementById('layerStackCard')`))) {
      notes[sk].menu = await rowMenu(slName(lat.key));
      shots.push(await shot(`${dir}/5-row-menu.png`));
      await closeMenu(); await sleep(300);
    }
    console.log('sl-shots', sk, JSON.stringify(notes[sk]));
  }
  // the mock's own crop (scratchpad sidebarmock/mock.png: the Features frame + the card under it, the Lattice's Ties selected):
  // a phone 390 px wide, tall enough that the sidebar shows the whole section, clipped from the title line to the card's end
  const TALL = { w: 390, h: 2400, dpr: 2, touch: true };
  await load(TALL, entries); await settled(); await revealFeatures();
  const lat = (await evj(SL_ROWS)).find((r) => r.type === 'lattice');
  if (lat) { const subs = await slShowSubs(lat.key); const ties = subs.find((x) => /ties/i.test(x.name)) || subs[1]; if (ties) await realTap('#' + ties.id, 1500); }
  await sidebarTo('#layerStackActions'); await sleep(500);
  const clip = await evj(`JSON.stringify((() => { const t = document.getElementById('layerStackActions').getBoundingClientRect();
    const b = Math.max(...['layerStackList', 'layerStackCard'].map((id) => document.getElementById(id)).filter((e) => e && e.getClientRects().length).map((e) => e.getBoundingClientRect().bottom));
    return { x: 0, y: Math.max(0, t.top - 8), width: 390, height: Math.min(b + 8, innerHeight) - Math.max(0, t.top - 8), scale: 1 }; })())`);
  const file = path.join(OUT, `${LABEL}/mock-crop-390.png`); mkdirSync(path.dirname(file), { recursive: true });
  const r = await send('Page.captureScreenshot', { format: 'png', clip });
  if (r.result?.data) { writeFileSync(file, Buffer.from(r.result.data, 'base64')); shots.push(path.relative(REPO, file).replace(/\\/g, '/')); }
  notes.mockCrop = clip;
  writeFileSync(path.join(OUT, `sl-shots-${LABEL}.json`), JSON.stringify({ shots, notes, pageErrors }, null, 1));
}
// the rects outside the card: the title line, every list row (feature rows, layer rows, the line); the card's own top
const SL_RECTS = `JSON.stringify((() => { const R = (v) => Math.round(v * 10) / 10; const out = {};
  const head = document.querySelector('.panel-layers .ed-stack-head') || document.getElementById('layerStackActions'); if (head) out.head = R(head.getBoundingClientRect().top);
  for (const c of document.querySelectorAll('#layerStackList > *')) { const k = c.dataset.stackKey || c.dataset.stackFixed; const h = c.querySelector(':scope > .layer-card-head'); if (h) out['row:' + k] = R(h.getBoundingClientRect().top);
    for (const s of c.querySelectorAll(':scope > .ed-stack-subs .ed-stack-sub')) if (s.getClientRects().length) out['sub:' + k + ':' + s.dataset.edSubRow] = R(s.getBoundingClientRect().top); }
  const card = document.getElementById('layerStackCard'); if (card && card.getClientRects().length) out.cardTop = R(card.getBoundingClientRect().top);
  let sc = null; for (let n = document.getElementById('layerStackList'); n; n = n.parentElement) { const s = getComputedStyle(n); if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight) { sc = n; break; } }
  out.scrollTop = sc ? R(sc.scrollTop) : null; out.scrollMax = sc ? R(sc.scrollHeight - sc.clientHeight) : null; return out; })())`;
async function slMeasure(label, act, wait = 1500, target = null) {
  // the target scrolled into view FIRST (realTap's own scrollIntoView is the probe's, not the app's): then the rects
  if (target) { await ev(`(() => { const e = document.querySelector(${JSON.stringify(target)}); if (e) e.scrollIntoView({ block: 'nearest' }); return 1; })()`); await sleep(300); }
  const a = await evj(SL_RECTS);
  const r = await act();
  await sleep(wait);
  const b = await evj(SL_RECTS);
  // the rows / title present both times (a chevron adds or removes its own layer rows: those are new, not moved)
  const keys = Object.keys(a).filter((k) => k !== 'cardTop' && k !== 'scrollTop' && k !== 'scrollMax' && k in b);
  const moved = keys.filter((k) => a[k] !== b[k]).map((k) => `${k} ${a[k]}->${b[k]}`);
  return { label, act: r, rowsCompared: keys.length, maxShift: keys.reduce((m, k) => Math.max(m, Math.abs(b[k] - a[k])), 0), moved, cardTop: [a.cardTop ?? null, b.cardTop ?? null], scrollTop: [a.scrollTop, b.scrollTop], scrollMax: [a.scrollMax, b.scrollMax] };
}
async function jobSlJumps() {
  const entries = await fullBoard();
  const out = {};
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled(); await revealFeatures();
    await sidebarTo('#layerStackActions'); await sleep(400);
    const rows = await evj(SL_ROWS);
    const res = [];
    for (const r of rows) {
      if (r.type === 'line') continue;
      res.push(await slMeasure(`row ${r.type} ${r.title}`, () => realTap(slName(r.key), 0), 1500, slName(r.key)));
      if (await ev(`!!document.querySelector('#layerStackList [data-ed-caret="${r.key}"]')`)) {
        const open = await ev(`document.querySelector('#layerStackList [data-ed-caret="${r.key}"]').getAttribute('aria-expanded') === 'true'`);
        if (!open) res.push(await slMeasure(`chevron opens ${r.title}`, () => realTap(`#layerStackList [data-ed-caret="${r.key}"]`, 0), 1500, `#layerStackList [data-ed-caret="${r.key}"]`));
        const subs = ((await evj(SL_ROWS)).find((x) => x.key === r.key) || {}).subs || [];
        for (const s of subs.slice(0, 3)) res.push(await slMeasure(`layer ${r.title} > ${s.name}`, () => realTap('#' + s.id, 0), 1500, '#' + s.id));
      }
    }
    res.push(await slMeasure('Thicken line', () => realTap('#layerCardName_thicken', 0), 1500, '#layerCardName_thicken'));
    out[sk] = { maxShift: res.reduce((m, x) => Math.max(m, x.maxShift), 0), taps: res.length, res };
    console.log('sl-jumps', sk, JSON.stringify({ maxShift: out[sk].maxShift, taps: res.length, moved: res.filter((x) => x.moved.length).map((x) => [x.label, x.moved.slice(0, 3)]) }));
  }
  writeFileSync(path.join(OUT, `sl-jumps-${LABEL}.json`), JSON.stringify({ out, pageErrors }, null, 1));
}

// ---------------------------------------------------------------- the + menu on a phone (owner 2026-12-24, his phone shot:
// "Feature" over the menu; its first row cut at the top). Per case -- the drawer as it opens, raised (less room left), and the
// URL-bar model (dvh 788, lvh 844) -- a real tap on the +, then: the menu's box, its scroll, its heading, every row's box,
// whether each row is fully inside the menu's visible box and the viewport, and what a tap at the first row's centre hits.
const MENU_NOW = `JSON.stringify((() => { const g = document.getElementById('editorLayerStackAddGrid'); if (!g) return null;
  const R = (e) => { const r = e.getBoundingClientRect(); return { t: Math.round(r.top * 10) / 10, b: Math.round(r.bottom * 10) / 10, l: Math.round(r.left), r: Math.round(r.right), h: Math.round(r.height * 10) / 10 }; };
  const open = g.style.display !== 'none'; if (!open) return { open };
  const box = R(g), vh = innerHeight, vv = window.visualViewport ? Math.round(visualViewport.height) : vh;
  const inside = (x) => x.t >= box.t - 0.5 && x.b <= box.b + 0.5 && x.t >= -0.5 && x.b <= vv + 0.5;
  const head = g.firstElementChild && !g.firstElementChild.matches('.layer-add-option') ? g.firstElementChild : null;
  const rows = [...g.querySelectorAll('.layer-add-option')].map((b) => { const x = R(b);
    // what the row SHOWS (its icon and label may overflow a box held to a fixed height): the union of its children's boxes
    const kids = [...b.children].map(R), c = kids.length ? { t: Math.min(...kids.map((k) => k.t)), b: Math.max(...kids.map((k) => k.b)) } : x;
    return { id: b.id.replace(/^.*_/, ''), ...x, content: c, fullyVisible: inside(x) && inside({ t: Math.min(x.t, c.t), b: Math.max(x.b, c.b) }) }; });
  const f = rows[0], hit = f ? document.elementFromPoint((f.l + f.r) / 2, (f.t + f.b) / 2) : null;
  const cb = []; for (let n = g.parentElement; n; n = n.parentElement) { const c = getComputedStyle(n); if (c.transform !== 'none' || c.filter !== 'none' || /paint|layout|strict|content/.test(c.contain) || /transform|filter/.test(c.willChange) || c.backdropFilter && c.backdropFilter !== 'none') cb.push((n.id || n.className || n.tagName).toString().slice(0, 40) + ' ' + [c.transform, c.contain, c.willChange].join('/')); }
  const sc = []; for (let n = g.parentElement; n && n !== document.body; n = n.parentElement) { const c = getComputedStyle(n); if ((c.position !== 'static' && c.zIndex !== 'auto') || Number(c.opacity) < 1 || c.isolation === 'isolate' || (c.overflow !== 'visible')) sc.push([(n.id || n.className || n.tagName).toString().slice(0, 30), c.position, c.zIndex, c.opacity, c.overflow]); }
  return { open, innerHeight: vh, stacking: sc, visualViewport: vv, button: R(document.getElementById('editorLayerStackAddBtn')), menu: box, styleTop: g.style.top, styleMaxH: g.style.maxHeight,
    scrollTop: g.scrollTop, scrollH: g.scrollHeight, clientH: g.clientHeight, heading: head ? { text: head.textContent.trim(), ...R(head), fullyVisible: inside(R(head)) } : null, rows,
    firstRowCss: (() => { const b = g.querySelector('.layer-add-option'); const c = b && getComputedStyle(b); return c && { minHeight: c.minHeight, height: c.height, maxHeight: c.maxHeight, coarse: matchMedia('(pointer: coarse)').matches, gridRows: getComputedStyle(g).gridTemplateRows, gridH: getComputedStyle(g).height, alignContent: getComputedStyle(g).alignContent, alignItems: getComputedStyle(g).alignItems, inline: b.getAttribute('style'), rules: (() => { const out = []; const walk = (rules, media) => { for (const r of rules) { if (r.cssRules && !r.selectorText) { walk(r.cssRules, (r.media && r.media.mediaText) || media); continue; } try { if (r.selectorText && b.matches(r.selectorText) && (r.style.minHeight || r.style.height || r.style.maxHeight)) out.push([r.selectorText.slice(0, 80), media || '', r.style.minHeight, r.style.height, r.style.maxHeight, (r.parentStyleSheet && r.parentStyleSheet.href || '').split('/').pop()]); } catch (_) {} } }; for (const sh of document.styleSheets) { try { walk(sh.cssRules, ''); } catch (_) {} } return out; })() }; })(),
    firstRowHit: hit ? (hit.closest('.layer-add-option')?.id || hit.id || hit.className || hit.tagName).toString().slice(0, 40) : null, fixedContainingBlock: cb };
})())`;
async function jobFeatureMenu() {
  const entries = await fullBoard();
  const out = {}, shots = [];
  const CASES = [['phone-390x844', SIZES.phone, null], ['phone-390x844-raised', SIZES.phone, 0.3], ['phone-390x844-lowered', SIZES.phone, 0.62], ['phone-390x844-low', SIZES.phone, 0.8], ['phone-390x844-peek', SIZES.phone, 0.92],
    ['phone-urlbar-390x788', { w: 390, h: 788, dpr: 3, touch: true, lvh: 844 }, null], ['phone-urlbar-390x788-raised', { w: 390, h: 788, dpr: 3, touch: true, lvh: 844 }, 0.3]];
  for (const [name, S, dragTo] of CASES) {
    if (process.env.PROBE_ONLY && !process.env.PROBE_ONLY.split(',').includes(name)) continue; // PROBE_ONLY=<case,...>
    await load(S, entries); await settled(); await openEditor();
    await pick('vector', 1500); await unfold(800);
    if (dragTo != null) {
      const at = await evj(`JSON.stringify((() => { const e = document.getElementById('editorDrawerHandle') || document.querySelector('#editorMobileDrawer [class*=handle]'); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
      if (at) {
        const toY = Math.round(S.h * dragTo);
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
        for (let k = 1; k <= 12; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x, y: at.y + (toY - at.y) * k / 12 }] }); await sleep(25); }
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(1200);
      }
    }
    // PROBE_TEXT_SCALE=1.3: Android's text scaling (Chrome's Accessibility > Text scaling scales every font size; headless
    // has no switch for it) -- modelled by scaling the menu rows' font sizes
    if (process.env.PROBE_TEXT_SCALE) await ev(`(() => { const s = document.createElement('style'); s.textContent = '.icon-grid-menu > .layer-add-option { font-size: calc(15px * ${Number(process.env.PROBE_TEXT_SCALE)}) !important; }'; document.head.appendChild(s); })()`);
    await realTap('#editorLayerStackAddBtn', 800);
    out[name] = await evj(MENU_NOW);
    shots.push(await shot(`${LABEL}/menu-${name}.png`));
    const m = out[name];
    console.log('feature-menu', name, JSON.stringify(m && { menu: m.menu, maxH: m.styleMaxH, scroll: [m.scrollTop, m.scrollH, m.clientH], head: m.heading, css: m.firstRowCss, rows: m.rows && m.rows.map((r) => [r.id, r.t, r.b, r.content.t, r.content.b, r.fullyVisible]), hit: m.firstRowHit, cb: m.fixedContainingBlock, sc: m.stacking }));
  }
  writeFileSync(path.join(OUT, `feature-menu-${LABEL}.json`), JSON.stringify({ out, shots, pageErrors }, null, 1));
}

// eye-3d (advisor 2026-12-24, the sidebar eye's meaning): per eye kind, what the EDITOR's eye (the one shared flag) changes --
// the relief heights, the 3D scene geometry, the rendered 3D picture (pixels that differ), the Send candidates, the stored board
const R3D = `(async () => { const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const pv = AppState.preview;
  if (!pv || !pv._renderer) return null; pv._renderer.render(pv._scene, pv._camera); const c = pv._renderer.domElement;
  const img = new Image(); img.src = c.toDataURL('image/png'); await img.decode();
  const k = document.createElement('canvas'); k.width = img.width; k.height = img.height; const g = k.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, k.width, k.height).data; const prev = window.__eyeBase; let diff = 0;
  if (prev && prev.length === d.length) for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2]) > 24) diff++;
  if (!prev) window.__eyeBase = d; return { w: k.width, h: k.height, diff: prev ? diff : null }; })()`;
const SEND = `(async () => { const E = await import('/b-spline-gen/html/main/export-flow.js');
  const ids = (a) => a.map((x) => String((x.layer && x.layer.id) ?? x.id ?? x.name)).sort();
  return JSON.stringify({ carving: ids(E.activeStampLayers()), shipped: ids(E.exportableStampLayers()) }); })()`;
async function eyeRead() {
  const heights = await settled(), scene = await ev(SCENE_HASH), stored = await evj(STORED), send = await evj(SEND);
  await send0('Emulation.setDeviceMetricsOverride', { width: SZ.w, height: SZ.h, deviceScaleFactor: SZ.dpr, mobile: !!SZ.touch });
  await sleep(600);
  const r3d = await evj(`(${R3D}).then((v) => JSON.stringify(v))`);
  return { heights, scene, stored: stored.hash, perKey: stored.perKey, send, r3d };
}
const send0 = send;
async function jobEye3d() {
  const entries = await fullBoard();
  const CASES = [['control-no-tap', null], ['vector-layer', 'vectorLayer'], ['vector-feature', 'vector'], ['lattice-feature', 'lattice'], ['bricks-feature', 'bricks'], ['pixel-feature', 'pixel'], ['pixel-paint-layer', 'pixelLayer']];
  const res = {};
  for (const [name, rowKind] of CASES) {
    await load(SIZES.desktop, entries);
    await ev(`(window.__eyeBase = null, 1)`);
    await shot(`${LABEL}/${name}-0-before.png`);
    const a = await eyeRead();
    await openEditor();
    if (!rowKind) { // open the editor and Apply, no tap: what an open + Apply alone changes
      await click('#editorApply', 2500); const b0 = await eyeRead();
      res[name] = { before: a, after: b0, heightsChanged: a.heights !== b0.heights, sceneChanged: a.scene !== b0.scene, storedChanged: a.stored !== b0.stored, pixels3dDiffer: b0.r3d && b0.r3d.diff };
      console.log('eye-3d', name, JSON.stringify({ heightsChanged: res[name].heightsChanged, sceneChanged: res[name].sceneChanged, pixels3dDiffer: res[name].pixels3dDiffer, storedChanged: res[name].storedChanged, keys: Object.keys({ ...a.perKey, ...(res[name].after.perKey) }).filter((k) => a.perKey[k] !== res[name].after.perKey[k]) }));
      continue;
    }
    let rows = await evj(ROWS);
    if (rowKind.endsWith('Layer')) { await showSubs(rowKind === 'vectorLayer' ? 'draw' : 'height'); rows = await evj(ROWS); }
    const row = ROW_OF[rowKind](rows);
    if (!row) { res[name] = { error: 'no row', rows }; console.log('eye-3d', name, 'NO ROW'); continue; }
    const eyeSel = `#editorLayerStackList [data-ed-eye="${row.key}"]` + (row.sub != null ? `[data-ed-sub="${row.sub}"]` : ':not([data-ed-sub])');
    const pressedBefore = await ev(`document.querySelector(${JSON.stringify(eyeSel)})?.getAttribute('aria-pressed') ?? 'MISSING'`);
    const tap = await realTap(eyeSel, 900);
    const pressedAfter = await ev(`document.querySelector(${JSON.stringify(eyeSel)})?.getAttribute('aria-pressed') ?? 'MISSING'`);
    const canvasShown = await ev(`(() => { const s = document.querySelector('#editorSVGContainer svg'); return s ? [...s.querySelectorAll('[display=none], .layer-hidden')].length : -1; })()`);
    await click('#editorApply', 2500);
    const b = await eyeRead();
    await shot(`${LABEL}/${name}-1-eye-off.png`);
    res[name] = { row: [row.type, row.key, row.sub, row.text], tap, pressed: [pressedBefore, pressedAfter], hiddenOnCanvas: canvasShown, before: a, after: b,
      heightsChanged: a.heights !== b.heights, sceneChanged: a.scene !== b.scene, storedChanged: a.stored !== b.stored,
      sendChanged: JSON.stringify(a.send) !== JSON.stringify(b.send), pixels3dDiffer: b.r3d && b.r3d.diff };
    console.log('eye-3d', name, JSON.stringify({ tap, scene: [a.scene, b.scene], row: res[name].row, pressed: res[name].pressed, hiddenOnCanvas: canvasShown, heightsChanged: res[name].heightsChanged, sceneChanged: res[name].sceneChanged,
      pixels3dDiffer: res[name].pixels3dDiffer, of: b.r3d && b.r3d.w * b.r3d.h, sendChanged: res[name].sendChanged, send: [a.send, b.send], storedChanged: res[name].storedChanged, keys: Object.keys({ ...a.perKey, ...(res[name].after.perKey) }).filter((k) => a.perKey[k] !== res[name].after.perKey[k]) }));
  }
  writeFileSync(path.join(OUT, `eye-3d-${LABEL}.json`), JSON.stringify({ res, pageErrors }, null, 1));
}

// eye-hide (owner 2026-12-24, "Hidden layers shouldn't be carved"): on the phone, the SIDEBAR eye of the Bricks row and of the
// Lattice's Ties row -- per tap the loading card (sampled per frame, CPU x4 for the tap, long tasks before it), then the
// output: the relief heights, the STL download's bytes, the Send's candidates; the 3D picture shot (<label>/3d-*.png) and
// the screen. Unhide: the same hashes as before. A NEW board (fixtures/full.json under <outDir>) and, as `legacy`, a board
// saved before (PROBE_LEGACY=<entries.json>: MIGRATIONS hidden-layers-legacy's choice).
const STL_HASH = `(async () => { const E = await import('/b-spline-gen/html/main/export-flow.js'); const { lastResult } = await import('/b-spline-gen/html/core/state.js');
  const f = E.buildStlFile(lastResult, { projectName: 'probe' }); if (!f) return 'none'; const u = f.bytes instanceof ArrayBuffer ? new Uint8Array(f.bytes) : new Uint8Array(f.bytes.buffer, f.bytes.byteOffset, f.bytes.byteLength);
  let x = 2166136261; for (let i = 0; i < u.length; i++) { x ^= u[i]; x = Math.imul(x, 16777619); } return u.length + '#' + (x >>> 0).toString(36); })()`;
const CARD_SAMPLER = `(() => { const st = { t0: performance.now(), card: null, tasks: [] };
  try { const po = new PerformanceObserver((l) => { for (const e of l.getEntries()) st.tasks.push([Math.round(e.startTime - st.t0), Math.round(e.duration)]); }); po.observe({ type: 'longtask' }); st.po = po; } catch (_) {}
  const shown = () => { const c = document.getElementById('loading-stage'); return !!c && !c.hidden && c.getClientRects().length > 0 && getComputedStyle(c).visibility !== 'hidden'; };
  const tick = () => { if (st.card == null && shown()) st.card = Math.round(performance.now() - st.t0); if (performance.now() - st.t0 < 8000) requestAnimationFrame(tick); };
  requestAnimationFrame(tick); window.__eyeCard = st; return 1; })()`;
const CARD_READ = `JSON.stringify((() => { const st = window.__eyeCard; if (!st) return null; try { st.po && st.po.disconnect(); } catch (_) {}
  const cut = st.card == null ? Infinity : st.card; const blind = st.tasks.reduce((s, [a, d]) => s + Math.max(0, Math.min(a + d, cut) - Math.max(a, 0)), 0);
  return { cardMs: st.card, blindMs: Math.round(blind), tasks: st.tasks.slice(0, 8) }; })())`;
async function shot3d(rel) {
  const url = await ev(`(async () => { const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const pv = AppState.preview; if (!pv || !pv._renderer) return null;
    pv._renderer.render(pv._scene, pv._camera); return pv._renderer.domElement.toDataURL('image/png'); })()`);
  if (!url) return null;
  const file = path.join(OUT, rel); mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  return path.relative(REPO, file).replace(/\\/g, '/');
}
async function outputNow() {
  const heights = await settled();
  return { heights, stl: await ev(STL_HASH), send: await evj(SEND), mode: await ev(`import('/b-spline-gen/html/core/state.js').then((m) => String(m.P.hiddenLayers))`) };
}
async function eyeTap(sel) {
  await sidebarTo(sel); await sleep(300);
  await ev(CARD_SAMPLER);
  await send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t = await realTap(sel, 200);
  await sleep(2500);
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const card = await evj(CARD_READ);
  return { tap: t, card, pressed: await ev(`document.querySelector(${JSON.stringify(sel)})?.getAttribute('aria-pressed') ?? 'MISSING'`) };
}
async function jobEyeHide() {
  const boards = [['new', await fullBoard()]];
  if (process.env.PROBE_LEGACY) boards.push(['legacy', JSON.parse(readFileSync(process.env.PROBE_LEGACY, 'utf8'))]);
  const S = SIZES.phone, res = {};
  for (const [bname, entries] of boards) {
    await load(S, entries); await settled(); await revealFeatures();
    const dir = `${LABEL}/${bname}-phone-${S.w}x${S.h}`;
    const out = res[bname] = { cases: {} };
    out.before = await outputNow();
    await shot3d(`${dir}/3d-0-all-shown.png`);
    const rows = await evj(SL_ROWS);
    const lat = rows.find((r) => r.type === 'lattice');
    const cases = [['bricks', '#layerCardEye_bricks']];
    if (lat) {
      const subs = await slShowSubs(lat.key);
      const tie = subs.find((x) => /ties/i.test(x.name));
      if (tie) {
        const eyeId = await ev(`(() => { const r = document.getElementById(${JSON.stringify(tie.id)})?.closest('.ed-stack-sub'); const e = r && r.querySelector('[data-ed-eye]'); return e ? e.id : null; })()`);
        if (eyeId) cases.push(['lattice-ties', `#${eyeId}`]);
      }
    }
    for (const [cname, sel] of cases) {
      const off = await eyeTap(sel);
      const hidden = await outputNow();
      await sidebarTo(sel); await sleep(300);
      await shot(`${dir}/${cname}-1-eye-off-screen.png`);
      await shot3d(`${dir}/3d-${cname}-hidden.png`);
      const on = await eyeTap(sel);
      const shown = await outputNow();
      out.cases[cname] = { off, on, hidden, shown, outputChangedWhileHidden: hidden.heights !== out.before.heights || hidden.stl !== out.before.stl, restored: shown.heights === out.before.heights && shown.stl === out.before.stl };
      console.log('eye-hide', bname, cname, JSON.stringify({ mode: hidden.mode, card: [off.card, on.card], pressed: [off.pressed, on.pressed], heights: [out.before.heights, hidden.heights, shown.heights], stl: [out.before.stl, hidden.stl, shown.stl], send: [out.before.send, hidden.send], restored: out.cases[cname].restored }));
    }
  }
  writeFileSync(path.join(OUT, `eye-hide-${LABEL}.json`), JSON.stringify({ res, pageErrors }, null, 1));
}

// ---------------------------------------------------------------- the row chevron (owner 2026-12-24, "left but big", "compact but
// big"): per list (the editor's, the sidebar's) and size, each feature row with a chevron -- its column, its glyph (an svg's
// box or the text glyph's), its stroke and colour, the box a tap lands on (scanned across and down the row), and where the
// row's chip / name / eye and its layer rows' names start, so the before / after shift is read, not guessed.
const CARET_NOW = (listSel) => `JSON.stringify((() => { const L = document.querySelector(${JSON.stringify(listSel)}); if (!L) return null; // (the sidebar's list is display: contents -- no box of its own)
  const x0 = (e) => e && e.getClientRects().length ? Math.round(e.getBoundingClientRect().left * 10) / 10 : null;
  return [...L.querySelectorAll(':scope > [data-stack-key]')].map((card) => {
    const head = card.querySelector(':scope > .layer-card-head'), k = head && head.querySelector('.ed-stack-caret');
    if (!k || k.classList.contains('ed-stack-caret-none')) return { key: card.dataset.stackKey, caret: false, name: x0(head && head.querySelector('.ed-stack-name, .layer-card-title')) };
    const r = k.getBoundingClientRect(), svg = k.querySelector('svg');
    let g; if (svg) g = svg.getBoundingClientRect(); else { const rg = document.createRange(); rg.selectNodeContents(k); g = rg.getBoundingClientRect(); }
    const cy = r.top + r.height / 2, cx = r.left + r.width / 2, hr = head.getBoundingClientRect();
    const on = (x, y) => { const h = document.elementFromPoint(x, y); return !!h && !!h.closest && h.closest('.ed-stack-caret') === k; };
    let hl = null, hrx = null; for (let x = Math.floor(hr.left); x <= r.right + 16; x += 0.5) if (on(x, cy)) { if (hl == null) hl = x; hrx = x; }
    let ht = null, hb = null; for (let y = Math.floor(hr.top); y <= hr.bottom; y += 0.5) if (on(cx, y)) { if (ht == null) ht = y; hb = y; }
    const cs = getComputedStyle(svg || k);
    const subs = [...card.querySelectorAll('.ed-stack-sub')].filter((x) => x.getClientRects().length).map((x) => ({ chip: x0(x.querySelector('.ed-stack-sub-icon')), name: x0(x.querySelector('.ed-stack-sub-name')), eye: x0(x.querySelector('.ed-stack-eye')) }));
    return { key: card.dataset.stackKey, caret: true, open: k.getAttribute('aria-expanded'), glyphKind: svg ? (svg.getAttribute('class') || 'svg') : JSON.stringify(k.textContent),
      column: { l: Math.round(r.left * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }, glyph: { w: Math.round(g.width * 10) / 10, h: Math.round(g.height * 10) / 10 },
      stroke: svg ? cs.strokeWidth : null, color: cs.color, opacity: getComputedStyle(k).opacity,
      hit: { w: hl == null ? 0 : hrx - hl + 0.5, h: ht == null ? 0 : hb - ht + 0.5, l: hl, rowH: Math.round(hr.height * 10) / 10 },
      chip: x0(head.querySelector('.layer-card-icon')), name: x0(head.querySelector('.ed-stack-name, .layer-card-title')), eye: x0(head.querySelector('.ed-stack-eye')), subs };
  }); })())`;
async function jobRowCaret() {
  const entries = await fullBoard();
  const out = {}, shots = [];
  for (const [sk, S] of Object.entries(SIZES)) {
    await load(S, entries); await settled();
    await foldAllSidebar();
    await ev(`import('/b-spline-gen/html/main/sidebar-tabs.js').then((m) => (m.setSidebarTab('layers'), 1))`); await sleep(800);
    await sidebarTo('#layerStackList > :first-child'); await sleep(400);
    out[`${sk}:sidebar`] = await evj(CARET_NOW('#layerStackList'));
    shots.push(await shot(`${LABEL}/${sk}/caret-sidebar.png`));
    await openEditor();
    await pick('vector', 1500); await unfold(800);
    await showSubs('draw'); // the Vector open
    // the Lattice folded (a tap on its chevron when its rows show)
    const lat = await ev(`(() => { const c = document.querySelector('#editorLayerStackList > [data-stack-type="lattice"]'); if (!c || !c.classList.contains('subs-open')) return ''; const k = c.querySelector(':scope > .layer-card-head [data-ed-caret]'); if (!k) return ''; k.id = k.id || '__jFold'; return k.id; })()`);
    if (lat) await realTap('#' + lat, 600);
    await ev(`document.querySelector('#editorLayerStackList > [data-stack-type="draw"]')?.scrollIntoView({ block: 'start' })`); await sleep(300);
    out[`${sk}:editor`] = await evj(CARET_NOW('#editorLayerStackList'));
    shots.push(await shot(`${LABEL}/${sk}/caret-editor.png`));
    await click('#editorCancel', 1200);
    for (const k of ['sidebar', 'editor']) for (const r of out[`${sk}:${k}`] || []) if (r.caret) console.log('row-caret', sk, k, r.key, 'open', r.open, r.glyphKind, 'col', JSON.stringify(r.column), 'glyph', JSON.stringify(r.glyph), 'stroke', r.stroke, r.color, 'hit', JSON.stringify(r.hit), 'chip', r.chip, 'name', r.name, 'eye', r.eye, 'subs', JSON.stringify(r.subs));
  }
  writeFileSync(path.join(OUT, `row-caret-${LABEL}.json`), JSON.stringify({ out, shots, pageErrors }, null, 1));
}

try {
  if (JOB === 'eye-hide') await jobEyeHide();
  else if (JOB === 'eye-3d') await jobEye3d();
  else if (JOB === 'row-caret') await jobRowCaret();
  else if (JOB === 'sl-shots') await jobSlShots();
  else if (JOB === 'sl-jumps') await jobSlJumps();
  else if (JOB === 'feature-icons') await jobFeatureIcons();
  else if (JOB === 'feature-menu') await jobFeatureMenu();
  else if (JOB === 'fixtures') await jobFixtures();
  else if (JOB === 'props-shots') await jobPropsShots();
  else if (JOB === 'props-gestures') await jobPropsGestures();
  else if (JOB === 'props-jumps') await jobPropsJumps();
  else if (JOB === 'props-rename') await jobPropsRename();
  else if (JOB === 'props-variants') await jobPropsVariants();
  else if (JOB === 'props-fold') await jobPropsFold();
  else if (JOB === 'props-refine') await jobPropsRefine();
  else if (JOB === 'props-addmenu') await jobPropsAddMenu();
  else if (JOB === 'props-drag') await jobPropsDrag();
  else if (JOB === 'topbar-shots') await jobTopbarShots();
  else if (JOB === 'topbar-jumps') await jobTopbarJumps();
  else if (JOB === 'topbar-inspect') await jobTopbarInspect();
  else if (JOB === 'pin') await jobPin();
  else if (JOB === 'shots') await jobShots();
  else if (JOB === 'jumps') await jobJumps();
  else if (JOB === 'sidebar-pin') await jobSidebarPin();
  else if (JOB === 'sidebar-shots') await jobSidebarShots();
  else if (JOB === 'sidebar-jumps') await jobSidebarJumps();
  else console.log('job: props-drag | props-shots | props-gestures | props-jumps | props-rename | props-variants | fixtures | pin | shots | jumps | sidebar-pin | sidebar-shots | sidebar-jumps');
} catch (e) {
  console.log('PROBE ERROR', e && e.stack || e);
  process.exitCode = 1;
} finally {
  if (pageErrors.length) console.log('page errors:', pageErrors.slice(0, 10).join(' || '));
  try { ws.close(); } catch { /* closed */ }
  kill(chrome); kill(server);
  process.exit(process.exitCode || 0);
}
