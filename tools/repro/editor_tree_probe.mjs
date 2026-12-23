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
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
const evj = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*', '*pages.dev*'] });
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
async function load(S, entries = {}) { await storageOnLoad(entries); await viewport(S); await send('Page.navigate', { url: URL }); await waitApp(); }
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
  A.REFS = ['#editorMobileDrawer', '#editorLayerProps', '#editorDrawerBody', 'FIRSTHEAD'];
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

try {
  if (JOB === 'fixtures') await jobFixtures();
  else if (JOB === 'topbar-shots') await jobTopbarShots();
  else if (JOB === 'topbar-jumps') await jobTopbarJumps();
  else if (JOB === 'topbar-inspect') await jobTopbarInspect();
  else if (JOB === 'pin') await jobPin();
  else if (JOB === 'shots') await jobShots();
  else if (JOB === 'jumps') await jobJumps();
  else if (JOB === 'sidebar-pin') await jobSidebarPin();
  else if (JOB === 'sidebar-shots') await jobSidebarShots();
  else if (JOB === 'sidebar-jumps') await jobSidebarJumps();
  else console.log('job: fixtures | pin | shots | jumps | sidebar-pin | sidebar-shots | sidebar-jumps');
} catch (e) {
  console.log('PROBE ERROR', e && e.stack || e);
  process.exitCode = 1;
} finally {
  if (pageErrors.length) console.log('page errors:', pageErrors.slice(0, 10).join(' || '));
  try { ws.close(); } catch { /* closed */ }
  kill(chrome); kill(server);
  process.exit(process.exitCode || 0);
}
