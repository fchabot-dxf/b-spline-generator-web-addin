// ESP board Layers page on a PHONE (owner 2026-12-22: "In the layers layout some layers dont go to their setting on phone
// when i tap them"): the REAL app in headless Chrome emulating a phone (390 x 844, mobile, touch, DPR 3), a FAKE board (the
// page's WebSocket answers like the device on fw 0.75; nothing goes to esp32-lab.local or the cloud), the ESP panel in the
// Layers mode. A project with every row kind (Wood frame; a Vector with three inner layers; a Pixel with two paint layers;
// a Lattice; Bricks with two parts; a Mesh). For EACH row the board's Layers page lists, the board's own tap
// ({ t: 'event', rev, id: <the list's id>, kind: 'select', row }) is sent, then recorded: the editor open?, its tab, the
// row the editor shows selected, the tab's settings panel on screen (inside the 390 px viewport, not display:none), a shot.
//   A  from the 3D view (the editor closed): the main view's list (esp.layers.list)
//   B  the editor already open on ANOTHER row (another tab where there is one): the board's Layers page is then the
//      editor's own list (editorLayerStackList) -- the row tapped there
//   C  the app's own list on the phone (the ESP panel off): each row of the editor's list tapped with real touch input
//   node tools/repro/esp_layers_phone_tap.mjs [outdir] [httpPort] [cdpPort]
// Serves bspline-frame-builder/ with tools/brick-matrix/serve.py; Chrome headless + hidden. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(REPO, '.evidence/esp-layers-phone-tap'));
const HP = Number(process.argv[3] || 8895), CDP = Number(process.argv[4] || 9495);
const ONLY = process.env.ONLY || 'ABCD';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(REPO, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `esp-layers-phone-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--window-size=390,844', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });
process.on('uncaughtException', (e) => { console.error(e); process.exit(1); });

let wsUrl;
for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [], warnings = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'warning' || m.params.type === 'error')) warnings.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
// the phone: 390 x 844 CSS px, DPR 3, mobile, touch
const W = 390, H = 844;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 3, mobile: true, screenWidth: W, screenHeight: H });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  try { localStorage.clear(); } catch (e) {}
  let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const realFetch = window.fetch;
  window.fetch = (input, init) => { const u = typeof input === 'string' ? input : input && input.url; return /esp32-lab[.]local/.test(String(u)) ? Promise.resolve(new Response('', { status: 200 })) : realFetch(input, init); };
  window.__espBoard = { layouts: [], sets: [] };
  class FakeWS {
    constructor(url) { this.url = url; window.__espBoard.ws = this; setTimeout(() => this.onopen && this.onopen(), 0); }
    reply(m) { setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify(m) }), 0); }
    send(d) {
      if (typeof d !== 'string') {
        // a picture over Wi-Fi (the client's sendBin): [id length][id][more][JPEG bytes]
        const u8 = d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
        const n = u8[0], pid = new TextDecoder().decode(u8.subarray(1, 1 + n)), more = u8[1 + n];
        let bin = ''; const part = u8.subarray(2 + n); for (let j = 0; j < part.length; j += 0x8000) bin += String.fromCharCode(...part.subarray(j, j + 0x8000));
        const B = window.__espBoard; B.imgParts = B.imgParts || []; B.imgParts.push(btoa(bin));
        if (!more) { B.images = B.images || []; B.images.push({ id: pid, data: B.imgParts.join('|'), at: Math.round(performance.now()) }); if (B.images.length > 4) B.images.shift(); B.imgParts = []; }
        return;
      }
      for (const line of d.split('\\n')) {
        if (!line) continue;
        const m = JSON.parse(line);
        if (m.t === 'layout') { window.__espBoard.layouts.push(m); if (window.__espBoard.layouts.length > 6) window.__espBoard.layouts.shift(); }
        if (m.t === 'set') { window.__espBoard.sets.push(m); if (window.__espBoard.sets.length > 400) window.__espBoard.sets.shift(); }
        if (m.t === 'image') { const B = window.__espBoard; B.imgParts = (B.imgParts || []); B.imgParts.push(m.data); if (!m.more) { B.images = B.images || []; B.images.push({ id: m.id, data: B.imgParts.join('|'), at: Math.round(performance.now()) }); if (B.images.length > 4) B.images.shift(); B.imgParts = []; } }
        if (m.t === 'ping') this.reply({ t: 'pong', n: m.n });
        if (m.t === 'hello') {
          this.reply({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)', fw: '0.75' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, sizes: ['xxsmall', 'xsmall', 'small', 'normal', 'large'], max: 65536 });
          this.reply({ t: 'kept', models: {} });
        }
        if (m.t === 'mesh' && m.use) this.reply({ t: 'meshed', id: m.id, key: m.key, have: false });
        if (m.t === 'mesh' && m.data && !m.more) this.reply({ t: 'meshed', id: m.id, level: m.level, nv: m.nv, nt: m.nt });
      }
    }
    close() { setTimeout(() => this.onclose && this.onclose({ code: 1000, reason: '' }), 0); }
  }
  window.WebSocket = FakeWS;
})();` });

const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const M = (p) => `(await import('/b-spline-gen/html/${p}'))`;
const SESSION = `${M('main/esp-panel.js')}.espPanelSession()`;
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const ready = async () => {
  for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  for (let i = 0; i < 120; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
  await quiet();
};
async function quiet(max = 60) {
  for (let i = 0; i < max; i++) {
    const a = await ev(`(async()=>(${ST}).lastResultGeneration)()`); await sleep(700);
    const b = await ev(`(async()=>(${ST}).lastResultGeneration)()`);
    const busy = await ev(`(() => { const c = document.querySelector('.loading-card, #loadingOverlay'); return !!(c && c.offsetParent); })()`);
    if (a === b && !busy && i > 0) return;
  }
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.result.data, 'base64'));
  return `${name}.png`;
}

// ---------------- the project: every row kind ----------------
async function buildProject() {
  return ev(`(async () => {
    const LS = ${M('main/layer-stack.js')}, L = ${M('editor/layers.js')}, HP = ${M('main/height-panel.js')}, STL = ${M('main/stl-panel.js')};
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    out.editorBefore = !!window.svgEditor;
    // a Vector with three inner layers
    const vKey = await LS.FEATURE_TYPES.draw.add(); out.vKey = vKey; await wait(300);
    const ed = window.svgEditor;
    const v0 = vKey && vKey.slice('layer:'.length);
    out.inner1 = L.addInnerLayer(ed, v0)?.id ?? null; await wait(200);
    out.inner2 = L.addInnerLayer(ed, v0)?.id ?? null; await wait(200);
    // a second, one-layer Vector
    out.v2 = await LS.FEATURE_TYPES.draw.add(); await wait(300);
    // Bricks: the Wall + the Brick frame parts
    L.brickKindLayer(ed, 'wall'); L.brickKindLayer(ed, 'frame'); (await import('/b-spline-gen/html/editor/editor-history.js').catch(() => null));
    if (typeof ed.pushState === 'function') ed.pushState();
    if (typeof ed._notifyChange === 'function') ed._notifyChange();
    await wait(300);
    // a Pixel with two paint layers
    const rec = await HP.newHeightPatch(); out.pixel = rec?.id ?? null; await wait(300);
    out.paint2 = (await HP.addPaintLayer())?.id ?? null; await wait(300);
    // a Mesh: a small binary STL (a tetrahedron)
    const tris = [[[0,0,0],[10,0,0],[0,10,0]],[[0,0,0],[0,10,0],[0,0,10]],[[0,0,0],[0,0,10],[10,0,0]],[[10,0,0],[0,10,0],[0,0,10]]];
    const buf = new ArrayBuffer(84 + tris.length * 50), dv = new DataView(buf); dv.setUint32(80, tris.length, true);
    tris.forEach((t, i) => { const o = 84 + i * 50; t.forEach((p, j) => p.forEach((c, k) => dv.setFloat32(o + 12 + j * 12 + k * 4, c, true))); });
    out.mesh = STL.addStlFromBuffer(buf, 'Tetra.stl')?.id ?? null; await wait(300);
    // a Lattice (its add opens the editor on the Lattice tab)
    out.lattice = await LS.FEATURE_TYPES.lattice.add(); await wait(1500);
    // its Generate (the Lattice panel's own button): the layer becomes a Lattice (pattern.id, layers.js isLatticeLayer)
    const g = document.getElementById('latticeGenerate'); out.latticeGenerate = !!g; if (g) { g.click(); await wait(2500); }
    out.rows = LS.stackListRows().map((r) => ({ key: r.key, sub: r.sub, label: r.label }));
    return out;
  })()`);
}

const editorState = () => ev(`(async () => {
  const LS = ${M('main/layer-stack.js')}, T = ${M('main/editor-tabs.js')};
  const W = ${W}, H = ${H};
  const open = (() => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; })();
  const tab = T.getEditorTab();
  const sel = LS.editorSelection();
  const def = T.EDITOR_TABS.find((t) => t.id === tab);
  const vis = (el) => {
    if (!el) return { exists: false };
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    const onScreen = r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;
    const visibleH = Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0));
    return { exists: true, display: cs.display, visibility: cs.visibility, checkVisibility: el.checkVisibility ? el.checkVisibility() : null,
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], onScreen, visibleH: Math.round(visibleH) };
  };
  const pane = document.getElementById('editorLayerStack');
  const selRow = document.querySelector('#editorLayerStackList [aria-pressed="true"][data-ed-select]');
  return { open, tab, sel, panel: def ? def.panelId : null, panelVis: def ? vis(document.getElementById(def.panelId)) : null,
    folded: !!pane && pane.classList.contains('is-folded'), stackVis: vis(pane), selRowId: selRow ? selRow.id : null, selRowLabel: selRow ? selRow.textContent.trim().slice(0, 40) : null,
    drawer: (() => { const d = document.querySelector('.editor-drawer, #editorDrawer, [data-drawer]'); return d ? { cls: d.className, state: d.dataset.state || d.dataset.drawer || null, rect: vis(d).rect } : null; })(),
    layout: LS.editorStackLayout().id };
})()`);

const espOnLinked = () => ev(`(async () => {
  const cb = document.getElementById('espPanelEnabled'); cb.checked = true; cb.dispatchEvent(new Event('change'));
  for (let i = 0; i < 50 && !${SESSION}; i++) await new Promise((r) => setTimeout(r, 100));
  const s = ${SESSION}; if (s.status.state !== 'linked') s.connectWifi();
  for (let i = 0; i < 100 && s.status.state !== 'linked'; i++) await new Promise((r) => setTimeout(r, 50));
  if (s.setMode) s.setMode('layers');
  await new Promise((r) => setTimeout(r, 600));
  return s.status.state; })()`);

/** The board's Layers page now: its list item (from the last layout) and that list's value (the last 'set' for it). */
const boardList = () => ev(`(() => {
  const B = window.__espBoard, L = B.layouts.at(-1);
  if (!L) return null;
  const items = [];
  const walk = (xs) => { for (const it of xs || []) { items.push(it); if (it.items) walk(it.items); } };
  for (const p of L.pages || []) walk(p.items);
  const list = items.find((it) => it.type === 'list');
  if (!list) return { rev: L.rev, pages: (L.pages || []).map((p) => p.id), list: null };
  const key = list.bind || list.id;
  const fromLayout = L.values ? L.values[key] : undefined;
  const lastSet = [...B.sets].reverse().find((m) => (m.id === key) || (m.values && key in m.values));
  let value = lastSet ? (lastSet.id === key ? lastSet.value : lastSet.values[key]) : (fromLayout ?? list.value);
  if (value && value.value && value.value.rows) value = value.value;
  return { rev: L.rev, pages: (L.pages || []).map((p) => p.id), list: { id: list.id, bind: list.bind, action: list.action }, value };
})()`);

const boardTap = (listId, row) => ev(`(() => { const B = window.__espBoard, rev = B.layouts.at(-1).rev; B.ws.reply({ t: 'event', rev, id: ${JSON.stringify(listId)}, kind: 'select', row: ${JSON.stringify(row)} }); return rev; })()`);
const closeEditor = async () => {
  const r = await ev(`(async () => { const m = document.getElementById('svgEditorModal'); if (!m || getComputedStyle(m).display === 'none') return 'closed';
    const b = document.getElementById('editorApply') || document.getElementById('editorCancel'); b.click(); await new Promise((r) => setTimeout(r, 800)); return getComputedStyle(m).display; })()`);
  await quiet(20);
  return r;
};

const dump = async (name, v) => writeFileSync(path.join(OUT, name), JSON.stringify(v, null, 2));

// ---------------- run ----------------
await send('Page.navigate', { url: URL }); await sleep(800);
await ev(`(() => { sessionStorage.clear(); localStorage.clear(); return 1; })()`);
await send('Page.reload'); await sleep(1500);
await ready();
const built = await buildProject();
console.log('built', JSON.stringify(built));
await quiet();
await closeEditor();
await shot('00_project_3d');
const results = { viewport: { width: W, height: H, dpr: 3, mobile: true, touch: true }, built, A: [], B: [], C: [] };

const linked = ONLY.replace(/[DE]/g, '') ? await espOnLinked() : 'skipped';
console.log('esp', linked);
await sleep(800);
const list3d = await boardList();
results.boardList3d = list3d;
console.log('board list in 3D', JSON.stringify(list3d).slice(0, 1500));
await dump('results.json', results);

if (process.env.DISCOVER) { await dump('discover.json', { built, list3d, layouts: await ev('window.__espBoard.layouts.map((l) => ({ rev: l.rev, pages: l.pages }))'), errors: pageErrors }); process.exit(0); }

const rowIds = (list3d?.value?.rows || []).map((r) => r.id);
const labelOf = (rid) => (list3d?.value?.rows || []).find((r) => r.id === rid)?.label;
const safe = (s) => String(s).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40);

// A: from the 3D view each time
if (ONLY.includes('A')) {
  let n = 0;
  for (const rid of rowIds) {
    await closeEditor();
    const before = await boardList();
    await boardTap(before.list.id, rid);
    await sleep(1500); await quiet(30); await sleep(400);
    const st = await editorState();
    const after = await boardList();
    const file = await shot(`A_${String(++n).padStart(2, '0')}_${safe(labelOf(rid))}`);
    results.A.push({ row: rid, label: labelOf(rid), listTapped: before.list.id, ...st, boardListAfter: after?.list?.id, boardSelectedAfter: after?.value?.selected ?? null, shot: file });
    console.log('A', rid, st.open, st.tab, JSON.stringify(st.sel), st.panelVis?.onScreen, st.panelVis?.visibleH);
    await dump('results.json', results);
  }
}

// B: the editor already open on another row; the board's Layers page is then the editor's list
if (ONLY.includes('B')) {
  let n = 0;
  await closeEditor();
  // open the editor through a board tap on the first row (the Wood frame), then read the editor list the board shows
  for (const rid of rowIds) {
    await closeEditor();
    const start = await boardList();
    // another row: the first one whose stack tab differs (else just another row)
    const rowTab = (x) => ev(`(async () => { const LS = ${M('main/layer-stack.js')}; const key = ${JSON.stringify(x)}.split('|')[0];
      if (key === 'frame') return 'frame'; const t = key.startsWith('height:') ? 'height' : key.startsWith('stl:') ? 'stl' : key === 'bricks' ? 'brick' : null; return t; })()`);
    const myTab = await rowTab(rid);
    let first = null;
    for (const o of rowIds) { if (o === rid) continue; const t = await rowTab(o); if (t !== myTab) { first = o; break; } }
    first = first || rowIds.find((o) => o !== rid);
    await boardTap(start.list.id, first);
    await sleep(1500); await quiet(30); await sleep(400);
    const mid = await editorState();
    const edList = await boardList();
    const edRows = edList?.value?.rows || [];
    // the same row in the editor's list: its id is edStackRow_<key>[__<sub>]
    const target = await ev(`(async () => { const LS = ${M('main/layer-stack.js')}; const [k, s] = ${JSON.stringify(rid)}.split('|'); return LS.edRowId(k, s ?? null); })()`);
    const listed = edRows.some((r) => r.id === target);
    let st = null, file = null, after = null;
    if (listed) {
      await boardTap(edList.list.id, target);
      await sleep(1500); await quiet(30); await sleep(400);
      st = await editorState();
      after = await boardList();
    }
    file = await shot(`B_${String(++n).padStart(2, '0')}_${safe(labelOf(rid))}`);
    results.B.push({ row: rid, label: labelOf(rid), openedFirstOn: first, midTab: mid.tab, midSel: mid.sel, midFolded: mid.folded, editorListId: edList?.list?.id, editorListRows: edRows.map((r) => r.id), editorRowId: target, listedOnBoard: listed,
      ...(st || {}), boardSelectedAfter: after?.value?.selected ?? null, shot: file });
    console.log('B', rid, 'listed', listed, st && st.tab, st && JSON.stringify(st.sel), st && st.folded, st && st.panelVis?.onScreen);
    await dump('results.json', results);
  }
}

// C: the app's own list (the ESP panel off): the editor's list, each row tapped with real touch input at its centre
if (ONLY.includes('C')) {
  await ev(`(async () => { const s = ${SESSION}; if (s) s.disconnect?.(); const cb = document.getElementById('espPanelEnabled'); cb.checked = false; cb.dispatchEvent(new Event('change')); await new Promise((r) => setTimeout(r, 2500)); return 1; })()`);
  await closeEditor();
  // the editor opened on the Wood frame row (the app's own door: the frame panel's editor button)
  await ev(`(async () => { const LS = ${M('main/layer-stack.js')}; await LS.openStackRowInEditor('frame'); return 1; })()`);
  await sleep(1500); await quiet(30);
  const touch = async (x, y) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(400);
  };
  const rowRect = (rowId) => ev(`(() => { const b = document.getElementById(${JSON.stringify(rowId)}); if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); const cx = r.left + Math.min(r.width / 2, 60), cy = r.top + r.height / 2; const top = document.elementFromPoint(cx, cy); return { x: cx, y: cy, w: r.width, h: r.height, hit: top ? (top.closest('[data-ed-select]')?.id || top.id || top.className) : null }; })()`);
  let n = 0;
  for (const rid of rowIds) {
    const target = await ev(`(async () => { const LS = ${M('main/layer-stack.js')}; const [k, s] = ${JSON.stringify(rid)}.split('|'); return LS.edRowId(k, s ?? null); })()`);
    const pre = await editorState();
    const taps = [];
    // up to two taps: the phone's folded list opens on the first (EDITOR_STACK_LAYOUTS fold), the row is picked on the next
    for (let t = 0; t < 2; t++) {
      let rr = await rowRect(target);
      if (!rr || rr.w === 0) {
        // folded away: tap the folded list (its selected row) to unfold it
        const selId = (await editorState()).selRowId;
        rr = selId ? await rowRect(selId) : null;
        if (!rr) break;
        await touch(rr.x, rr.y); taps.push({ unfoldTap: true, hit: rr.hit }); await sleep(500);
        continue;
      }
      await touch(rr.x, rr.y); taps.push({ x: Math.round(rr.x), y: Math.round(rr.y), hit: rr.hit }); await sleep(900); await quiet(20);
      const s = await editorState();
      if (s.sel && (s.sel.key + (s.sel.sub != null ? '|' + s.sel.sub : '')) === rid) break;
    }
    const st = await editorState();
    const file = await shot(`C_${String(++n).padStart(2, '0')}_${safe(labelOf(rid))}`);
    results.C.push({ row: rid, label: labelOf(rid), editorRowId: target, preTab: pre.tab, preFolded: pre.folded, taps, ...st, shot: file });
    console.log('C', rid, taps.length, st.tab, JSON.stringify(st.sel), st.folded, st.panelVis?.onScreen);
    await dump('results.json', results);
  }
}

// D (the other way, owner 2026-12-22: "if 2d canvas is on board i need it to show the 2d canvas that match the setting"): the
// board in the Canvas mode; the app's focus moved to each feature (its sidebar card opened; its editor row tapped): the
// editor's tab, the board's canvas header, the board's last picture (the JPEG the client sent, saved)
if (ONLY.includes('D')) {
  results.D = [];
  const s0 = await ev(`(async () => { const s = ${SESSION}; return !!s; })()`);
  console.log('D start', s0);
  if (!s0 || ONLY === 'D') console.log('D linked', await espOnLinked());
  await ev(`(async () => { const s = ${SESSION}; if (s.status.state !== 'linked') s.connectWifi(); for (let i = 0; i < 100 && s.status.state !== 'linked'; i++) await new Promise((r) => setTimeout(r, 50)); s.setMode('canvas'); await new Promise((r) => setTimeout(r, 800)); return s.status.state; })()`);
  console.log('D canvas mode', JSON.stringify(await ev(`(() => { const L = window.__espBoard.layouts.at(-1); return L && L.pages.map((p) => p.id + ':' + p.header); })()`)));
  const boardCanvas = () => ev(`(() => { const B = window.__espBoard, L = B.layouts.at(-1), img = (B.images || []).at(-1);
    return { rev: L && L.rev, pages: L ? (L.pages || []).map((p) => ({ id: p.id, title: p.title, header: p.header })) : [], image: img ? { id: img.id, at: img.at, n: B.images.length, data: img.data } : null }; })()`);
  const saveImg = (name, img) => { if (!img) return null; const buf = Buffer.concat(img.data.split('|').map((p) => Buffer.from(p, 'base64'))); writeFileSync(path.join(OUT, `${name}_board.jpg`), buf); return `${name}_board.jpg`; };
  const features = (await ev(`(async () => (${M('main/layer-stack.js')}).stackListRows().filter((r) => r.sub == null).map((r) => ({ key: r.key, label: r.label })))()`));
  const tabOfKey = (key) => (key === 'frame' ? 'frame' : key.startsWith('height:') ? 'height' : key.startsWith('stl:') ? 'stl' : key === 'bricks' ? 'brick' : null);
  let n = 0;
  // D1: the editor closed; each feature's sidebar card opened (a tap on its head)
  await closeEditor();
  // start on the Vector tab's picture (the editor opened once on it, then closed): a later card is another feature
  console.log('D features', JSON.stringify(features));
  for (const f of features) {
    console.log('D1 tap', f.key);
    const tapped = await ev(`(async () => { const list = document.getElementById('layerStackList'); const card = [...(list ? list.children : [])].find((c) => (c.dataset.stackKey || c.dataset.stackFixed) === ${JSON.stringify(f.key)});
      if (!card) return 'no card'; const head = card.querySelector('.layer-card-head'); if (!head) return 'no head';
      const LS = ${M('main/layer-stack.js')}; if (LS.openStackKey() === ${JSON.stringify(f.key)}) return 'open already';
      // the card's NAME (a tap there opens the card; the head's left part holds the Stamp box and the chevron)
      const name = head.querySelector('.layer-card-title') || head; name.scrollIntoView({ block: 'center' }); const r = name.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
      return { x, y, w: r.width, hit: hit ? (hit.className || hit.tagName) : null, onName: !!(hit && name.contains(hit)) }; })()`);
    if (tapped && tapped.x && tapped.w > 0 && tapped.onName) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tapped.x, y: tapped.y }] }); await sleep(60);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else if (tapped && tapped.x !== undefined) {
      await ev(`(async () => { const card = [...document.getElementById('layerStackList').children].find((c) => (c.dataset.stackKey || c.dataset.stackFixed) === ${JSON.stringify(f.key)}); card.querySelector('.layer-card-head').click(); return 1; })()`);
    }
    await sleep(1800); await quiet(20);
    const st = await editorState();
    const focus = await ev(`(async () => (${M('main/layer-stack.js')}).openStackKey())()`);
    const bc = await boardCanvas();
    const name = `D1_${String(++n).padStart(2, '0')}_${safe(f.label)}`;
    const img = saveImg(name, bc.image);
    const file = await shot(name);
    results.D.push({ part: 'D1 sidebar card, editor closed', feature: f.key, label: f.label, focusTab: tabOfKey(f.key), tap: tapped, openStackKey: focus, editorOpen: st.open, editorTab: st.tab, editorSel: st.sel,
      boardPages: bc.pages, boardImageAt: bc.image && bc.image.at, boardImages: bc.image && bc.image.n, boardImage: img, shot: file });
    console.log('D1', f.key, 'focus', focus, 'editorOpen', st.open, 'tab', st.tab, 'header', JSON.stringify(bc.pages.map((p) => p.header)));
    await dump('results.json', results);
  }
  // D2: the editor open (on the Wood frame); each feature's editor row tapped with real touch (the folded list opened first)
  await ev(`(async () => { const LS = ${M('main/layer-stack.js')}; await LS.openStackRowInEditor('frame'); return 1; })()`);
  await sleep(1500); await quiet(30);
  const touch = async (x, y) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(500); };
  const rect = (rowId) => ev(`(() => { const b = document.getElementById(${JSON.stringify(rowId)}); if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2, w: r.width }; })()`);
  for (const f of features) {
    const target = await ev(`(async () => (${M('main/layer-stack.js')}).edRowId(${JSON.stringify(f.key)}))()`);
    for (let t = 0; t < 3; t++) {
      const st0 = await editorState();
      if (st0.sel && st0.sel.key === f.key) break;
      let rr = await rect(target);
      if (!rr || rr.w === 0 || st0.folded) { const sid = st0.selRowId; rr = sid ? await rect(sid) : rr; }
      if (!rr) break;
      await touch(rr.x, rr.y); await sleep(600); await quiet(15);
    }
    await sleep(1200);
    const st = await editorState();
    const bc = await boardCanvas();
    const name = `D2_${String(++n).padStart(2, '0')}_${safe(f.label)}`;
    const img = saveImg(name, bc.image);
    const file = await shot(name);
    results.D.push({ part: 'D2 editor row, editor open', feature: f.key, label: f.label, focusTab: tabOfKey(f.key), editorOpen: st.open, editorTab: st.tab, editorSel: st.sel,
      boardPages: bc.pages, boardImageAt: bc.image && bc.image.at, boardImages: bc.image && bc.image.n, boardImage: img, shot: file });
    console.log('D2', f.key, 'tab', st.tab, 'sel', JSON.stringify(st.sel), 'header', JSON.stringify(bc.pages.map((p) => p.header)));
    await dump('results.json', results);
  }
}

// E (owner 2026-12-22, "Open the 2D editor"): the Canvas mode, linked, the editor closed; the Bricks card opened in the
// sidebar with a real touch on its name -> the 2D editor on the Brick tab, Bricks selected, the board on its canvas
if (ONLY.includes('E')) {
  results.E = [];
  if (ONLY === 'E') await espOnLinked();
  await ev(`(async () => { const s = ${SESSION}; if (s.status.state !== 'linked') s.connectWifi(); for (let i = 0; i < 100 && s.status.state !== 'linked'; i++) await new Promise((r) => setTimeout(r, 50)); s.setMode('canvas'); await new Promise((r) => setTimeout(r, 800)); return s.status.state; })()`);
  await closeEditor();
  const key = 'bricks';
  // the card closed first (a tap opens it), its name centred on screen
  await ev(`(async () => { const LS = ${M('main/layer-stack.js')}; if (LS.openStackKey() === ${JSON.stringify(key)}) { const card = [...document.getElementById('layerStackList').children].find((c) => c.dataset.stackKey === ${JSON.stringify(key)}); card.querySelector('.layer-card-title').click(); } return 1; })()`);
  await sleep(600);
  const at = await ev(`(() => { const card = [...document.getElementById('layerStackList').children].find((c) => c.dataset.stackKey === ${JSON.stringify(key)});
    const name = card.querySelector('.layer-card-title'); name.scrollIntoView({ block: 'center' }); const r = name.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y); return { x, y, onName: !!(hit && name.contains(hit)) }; })()`);
  const pre = await editorState();
  await shot('E_00_before_tap');
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] }); await sleep(60);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(2500); await quiet(30); await sleep(1500);
  const st = await editorState();
  const bc = await ev(`(() => { const B = window.__espBoard, L = B.layouts.at(-1), img = (B.images || []).at(-1);
    return { pages: L ? (L.pages || []).map((p) => ({ id: p.id, header: p.header })) : [], image: img ? { id: img.id, at: img.at, data: img.data } : null }; })()`);
  let boardImage = null;
  if (bc.image) { writeFileSync(path.join(OUT, 'E_01_Bricks_board.jpg'), Buffer.concat(bc.image.data.split('|').map((x) => Buffer.from(x, 'base64')))); boardImage = 'E_01_Bricks_board.jpg'; }
  const file = await shot('E_01_Bricks_phone');
  results.E.push({ card: key, tap: at, before: { open: pre.open, tab: pre.tab }, editorOpen: st.open, editorTab: st.tab, editorSel: st.sel, panelVis: st.panelVis,
    boardPages: bc.pages, boardImageId: bc.image && bc.image.id, boardImage, shot: file });
  console.log('E', key, 'onName', at.onName, 'open', st.open, 'tab', st.tab, 'sel', JSON.stringify(st.sel), 'header', JSON.stringify(bc.pages.map((p) => p.header)), 'img', boardImage);
  await dump('results.json', results);
}

results.pageErrors = pageErrors; results.warnings = warnings.slice(-40);
await dump('results.json', results);
console.log('errors', pageErrors.length, 'warnings', warnings.length);
ws.close();
process.exit(0);
