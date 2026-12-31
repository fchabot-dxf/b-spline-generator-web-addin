// LinuxCNC 3D PLOT preview SAMPLE (2026-12-30, the advisor for Fred): one of Fred's saved projects (a read-only copy in memory,
// never re-saved: the page runs on loopback, where the app's cloud is off), its Vector layers as pens, draped on the carved
// B-spline, plus the board as the app's own STL export, reduced with the app's own decimate. Evidence only.
// Usage: node .evidence/relief-plot/linuxcnc-sample/make_sample.mjs <outdir> <http port> <cdp port> <snapshot.json> <project name>
//   serve bspline-frame-builder/ first: python tools/brick-matrix/serve.py <http port>. Headless Chrome (windowsHide), Math.random seeded.
// Writes <outdir>/relief.stl (binary, mm, <= 100k triangles), <outdir>/plot3d.json ("bspline-relief-plot/1" DRAFT), <outdir>/check.json.
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8993', CDP = Number(process.argv[4] || 9593);
const SNAP = readFileSync(path.resolve(process.argv[5]), 'utf8'), PROJECT = process.argv[6] || '?';
const HTML = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../bspline-frame-builder/b-spline-gen/html');
const { indexMesh, decimate, meshHealth } = await import(pathToFileURL(path.join(HTML, 'core/stl/mesh.js')).href);
const MM = 25.4, TARGET_TRIS = 100000;
// the pens' colours, in plotting order (one per Vector layer); every pen the same declared width
const PEN_COLOURS = ['#1f5fbf', '#c62828', '#2e7d32', '#ef6c00', '#6a1b9a', '#00838f'];
const PEN_WIDTH_MM = 0.5;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `relief-plot-lcnc-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const t0 = Date.now();
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1500,1000', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | '); console.log('EVAL-EXC', d); errors.push(d); } return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500);
for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
await settle();
console.log('booted', ((Date.now() - t0) / 1000).toFixed(1), 's; cloud url', await ev('window.BSPLINE_PRESETS_API_URL'));

// ── the project: the real applySnapshot (a project load), from the read-only copy ────────────────────────────────────────
{
  const r = await ev(`(async()=>{ const snap = JSON.parse(${JSON.stringify(SNAP)}); const { applySnapshot } = await import('/b-spline-gen/html/main/snapshot-manager.js');
    window.__savedSvg = (snap.P.stampLayers || []).map((l) => l.svg).find((x) => x) || null; // the drawing as saved (a legacy stamp)
    await applySnapshot(snap, window.__preview, { source: 'load' }); return 'ok'; })()`);
  console.log('load', r);
  await sleep(1500); await settle();
  // MEASURED 2026-12-30: this legacy save (its drawing in P.stampLayers[0].svg, no P.editorSvg) loads with an EMPTY drawing in
  // today's app. In memory only (the cloud is off here): its saved drawing goes back on the editor's Layer 1 -- the layer that
  // carried it when saved (stampLayers[0]: V-bit 90, 0.25 in) -- and the editor's Apply carves it.
  const inj = await ev(`(async()=>{ const { P } = ${ST}; const saved = window.__savedSvg; if (!saved) return 'no saved drawing';
    const cur = new DOMParser().parseFromString(P.editorSvg, 'image/svg+xml').documentElement;
    const hold = document.createElement('div'); hold.innerHTML = saved; const old = hold.querySelector('svg'); // the HTML parser: the saved text is not strict XML
    const first = JSON.parse(cur.getAttribute('data-editor-layers') || '[]')[0];
    let n = 0; for (const el of [...old.children]) { const c = cur.ownerDocument.importNode(el, true); c.setAttribute('data-layer', String(first.id)); c.removeAttribute('display'); cur.appendChild(c); n++; }
    P.editorSvg = new XMLSerializer().serializeToString(cur); return 'moved ' + n + ' elements onto layer ' + first.id + ' (' + first.name + ')'; })()`);
  console.log('drawing back', inj);
  await ev(`(async()=>{ document.getElementById('viewMode_2d').click(); return 1; })()`);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await sleep(2500);
  console.log('editor elements', await ev(`(()=>{ const r = window.svgEditor._sketchLayer.node.ownerSVGElement; return r.querySelectorAll('path, polygon, polyline, circle, ellipse, line, rect').length; })()`));
  await ev(`(async()=>{ document.getElementById('editorApply').click(); return 1; })()`); await sleep(3000); await settle();
  await ev(`(async()=>{ document.getElementById('viewMode_3d').click(); return 1; })()`); await sleep(3000); await settle();
}

// ── the pens: every drawn element of the Vector layer's SVG (the stamp that carves), one pen per editor layer, sampled along
//    its length in the board's editor frame (inches, y down), split where a subpath jumps; then to board inches ──────────────
const page = JSON.parse(await ev(`(async()=>{
  const { P, lastResult } = ${ST};
  const W = P.widthIn, H = P.heightIn;
  // the drawing: the loaded board's editor SVG (P.editorSvg, editor frame: inches, y down; what the Vector layers carve), else a
  // legacy stamp's own SVG
  const stamp = (P.stampLayers || []).filter((l) => l.enabled !== false && l.svg);
  for (const L of stamp) if ((L.tx || 0) !== 0 || (L.ty || 0) !== 0 || (L.rotation || 0) !== 0 || (L.scale ?? 1) !== 1 || L.mirrorX || L.mirrorY) throw new Error('a stamp is placed (tx/ty/rot/scale/mirror): not handled here');
  const svgText = window.__savedSvg || ((typeof P.editorSvg === 'string' && P.editorSvg.includes('<svg')) ? P.editorSvg : (stamp[0] && stamp[0].svg));
  if (!svgText) throw new Error('no drawing on the loaded board; svg keys: ' + Object.keys(P).filter((k) => typeof P[k] === 'string' && P[k].includes('<svg')).join(','));
  const hold = document.createElement('div'); hold.innerHTML = svgText; // the HTML parser: the saved text is not strict XML
  const src = hold.querySelector('svg');
  const layers = JSON.parse(src.getAttribute('data-editor-layers') || '[]');
  const vb = (src.getAttribute('viewBox') || '').replace(/,/g, ' ').trim().split(/ +/).map(Number); // (no backslash: this runs inside a template literal)
  if (vb.length !== 4 || Math.abs(vb[0]) > 1e-9 || Math.abs(vb[1]) > 1e-9 || Math.abs(vb[2] - W) > 1e-6 || Math.abs(vb[3] - H) > 1e-6) throw new Error('the drawing viewBox is not 0 0 W H: ' + src.getAttribute('viewBox') + ' vs board ' + JSON.stringify([W, H, typeof W]));
  const host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  host.setAttribute('viewBox', src.getAttribute('viewBox')); host.setAttribute('preserveAspectRatio', 'none');
  host.setAttribute('width', String(W * 96)); host.setAttribute('height', String(H * 96));
  host.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none';
  const ref = document.createElementNS('http://www.w3.org/2000/svg', 'g'); host.appendChild(ref);
  for (const n of [...src.childNodes]) ref.appendChild(document.importNode(n, true));
  document.body.appendChild(host);
  const inv = ref.getScreenCTM().inverse();
  const STEP = 0.01, JUMP = 0.03; // inches: the sample spacing along a line; a gap wider than JUMP between two samples = a new subpath
  const byLayer = new Map();
  const els = [...ref.querySelectorAll('path, polyline, polygon, circle, ellipse, line, rect')].filter((e) => !e.closest('[data-brick],[data-brick-record]') && !e.hasAttribute('data-brick'));
  for (const el of els) {
    const lay = el.getAttribute('data-layer') || el.closest('[data-layer]')?.getAttribute('data-layer') || '?';
    const meta = layers.find((l) => String(l.id) === String(lay));
    if (meta && meta.visible === false) continue;
    const m = inv.multiply(el.getScreenCTM());
    const len = el.getTotalLength(); if (!(len > 0)) continue;
    const n = Math.max(1, Math.ceil(len / STEP));
    const lines = []; let cur = []; let prev = null;
    for (let k = 0; k <= n; k++) {
      const p = el.getPointAtLength(len * k / n);
      const x = m.a * p.x + m.c * p.y + m.e, y = m.b * p.x + m.d * p.y + m.f;
      if (prev && Math.hypot(x - prev[0], y - prev[1]) > JUMP) { if (cur.length >= 2) lines.push(cur); cur = []; }
      cur.push([x - W / 2, H / 2 - y]); prev = [x, y];
    }
    if (cur.length >= 2) lines.push(cur);
    if (!byLayer.has(lay)) byLayer.set(lay, { id: lay, name: meta?.name || ('Layer ' + lay), elements: 0, lines: [] });
    const e = byLayer.get(lay); e.elements++; e.lines.push(...lines);
  }
  host.remove();
  if (!byLayer.size) throw new Error('no pen lines: ' + JSON.stringify({ els: els.length, all: ref.querySelectorAll('*').length, head: svgText.slice(0, 600),
    stamps: (P.stampLayers || []).map((l) => [l.name, l.enabled, (l.svg || '').length]), svgKeys: Object.keys(P).filter((k) => typeof P[k] === 'string' && P[k].includes('<')).map((k) => [k, P[k].length]),
    edLayers: window.svgEditor && window.svgEditor._layers ? window.svgEditor._layers.map((l) => [l.id, l.name, l.visible, l.type || l.kind]) : null }));
  const order = layers.map((l) => String(l.id));
  const pens = [...byLayer.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  // the drape: the carved B-spline of the grid the STL is built from (the export resolution), cut at the panel's trim
  const { withExportResolution, buildStlFile } = await import('/b-spline-gen/html/main/export-flow.js');
  const { drapeForView } = await import('/b-spline-gen/html/core/preview/plot-overlay.js');
  let out = null, grid = null, draped = null;
  await withExportResolution(window.__preview, async () => {
    out = buildStlFile();
    const r = (${ST}).lastResult;
    grid = { heights: Array.from(r.heights), nx: r.nx, nz: r.nz, W, H };
    draped = drapeForView(pens.map((p) => ({ name: p.name, colour: '#000', widthMm: 0.5, lines: p.lines })), grid, window.__preview._trimPoly || null);
  });
  let b = ''; const u8 = new Uint8Array(out.bytes); for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return JSON.stringify({ source: svgText === window.__savedSvg ? 'the saved stamp svg (snapshot P.stampLayers[0].svg)' : (svgText === P.editorSvg ? 'P.editorSvg' : 'stamp svg'), viewBox: vb, editorLayers: layers, W, H, carveZ: P.carveZ, units: out.units, orientation: P.exportOrientation, triangles: out.triangles, nx: grid.nx, nz: grid.nz, spacing: P.spacing,
    sameAsDisplay: P.sameAsDisplayResolution, exportSpacing: P.exportSpacing, trim: window.__preview._trimPoly || null,
    heightsMin: Math.min(...grid.heights), heightsMax: Math.max(...grid.heights),
    pens: pens.map((p, i) => ({ id: p.id, name: p.name, elements: p.elements, inLines: p.lines.length, runs: draped[i].draped.map((run) => run.map((q) => [q.x, q.y, q.surfaceZ, q.steep ? 1 : 0])) })),
    stl: btoa(b) });
})()`));
console.log('page done', ((Date.now() - t0) / 1000).toFixed(1), 's; grid', page.nx, 'x', page.nz, 'spacing', page.spacing, 'units', page.units, 'triangles', page.triangles);
ws.close(); chrome.kill();

// ── the STL: the app's own export (full), reduced with the app's own decimate (core/stl/mesh.js, vertex clustering) ─────────
const full = Buffer.from(page.stl, 'base64');
const soupOf = (buf) => { const n = buf.readUInt32LE(80), s = new Float32Array(n * 9); for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) s[t * 9 + k] = buf.readFloatLE(84 + t * 50 + 12 + k * 4); return s; };
const fullSoup = soupOf(full);
const fullMesh = indexMesh(fullSoup);
const reduced = decimate(fullMesh, TARGET_TRIS);
const writeStl = (mesh, header) => {
  const nt = mesh.indices.length / 3, buf = Buffer.alloc(84 + nt * 50); buf.write(header.slice(0, 79), 0, 'ascii'); buf.writeUInt32LE(nt, 80);
  const P_ = mesh.positions, I = mesh.indices;
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P_[b] - P_[a], uy = P_[b + 1] - P_[a + 1], uz = P_[b + 2] - P_[a + 2], vx = P_[c] - P_[a], vy = P_[c + 1] - P_[a + 1], vz = P_[c + 2] - P_[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const o = 84 + t * 50; [nx, ny, nz, P_[a], P_[a + 1], P_[a + 2], P_[b], P_[b + 1], P_[b + 2], P_[c], P_[c + 1], P_[c + 2]].forEach((v, k) => buf.writeFloatLE(v, o + k * 4));
  }
  return buf;
};
const stlOut = writeStl(reduced, `B-Spline Generator STL, mm, z-up, reduced to ${reduced.indices.length / 3} tris (decimate)`);
writeFileSync(`${OUT}/relief.stl`, stlOut);

// ── a ray cast straight down: the highest triangle over (x, y) (a 2D bucket grid over the triangles) ─────────────────────
function caster(mesh) {
  const P_ = mesh.positions, I = mesh.indices, nt = I.length / 3;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let v = 0; v < P_.length; v += 3) { x0 = Math.min(x0, P_[v]); x1 = Math.max(x1, P_[v]); y0 = Math.min(y0, P_[v + 1]); y1 = Math.max(y1, P_[v + 1]); }
  const G = 256, cw = (x1 - x0) / G || 1, ch = (y1 - y0) / G || 1, cells = Array.from({ length: G * G }, () => []);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const i0 = Math.max(0, Math.floor((Math.min(P_[a], P_[b], P_[c]) - x0) / cw)), i1 = Math.min(G - 1, Math.floor((Math.max(P_[a], P_[b], P_[c]) - x0) / cw));
    const j0 = Math.max(0, Math.floor((Math.min(P_[a + 1], P_[b + 1], P_[c + 1]) - y0) / ch)), j1 = Math.min(G - 1, Math.floor((Math.max(P_[a + 1], P_[b + 1], P_[c + 1]) - y0) / ch));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * G + i].push(t);
  }
  return (x, y) => {
    const i = Math.min(G - 1, Math.max(0, Math.floor((x - x0) / cw))), j = Math.min(G - 1, Math.max(0, Math.floor((y - y0) / ch)));
    let top = null;
    for (const t of cells[j * G + i]) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      const d = (P_[b + 1] - P_[c + 1]) * (P_[a] - P_[c]) + (P_[c] - P_[b]) * (P_[a + 1] - P_[c + 1]);
      if (Math.abs(d) < 1e-12) continue; // a vertical wall seen from above
      const l1 = ((P_[b + 1] - P_[c + 1]) * (x - P_[c]) + (P_[c] - P_[b]) * (y - P_[c + 1])) / d;
      const l2 = ((P_[c + 1] - P_[a + 1]) * (x - P_[c]) + (P_[a] - P_[c]) * (y - P_[c + 1])) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-7 || l2 < -1e-7 || l3 < -1e-7) continue;
      const z = l1 * P_[a + 2] + l2 * P_[b + 2] + l3 * P_[c + 2];
      if (top === null || z > top) top = z;
    }
    return top;
  };
}
const castFull = caster(fullMesh), castRed = caster(reduced);

// ── plot3d.json: the pens in mm, the same frame as relief.stl ────────────────────────────────────────────────────────────
const r3 = (v) => Math.round(v * 1000) / 1000;
const pens = page.pens.map((p, i) => ({ name: p.name, color: PEN_COLOURS[i % PEN_COLOURS.length], widthMm: PEN_WIDTH_MM,
  polylines: p.runs.map((run) => run.map(([x, y, z]) => [r3(x * MM), r3(y * MM), r3(z * MM)])) }));
const allPts = pens.flatMap((p) => p.polylines.flat().map((q) => ({ pen: p.name, q })));
let topFull = -Infinity; // the highest point of the carving (the full mesh)
for (let v = 2; v < fullMesh.positions.length; v += 3) topFull = Math.max(topFull, fullMesh.positions[v]);
const W = page.W * MM, H = page.H * MM, carveZ = page.carveZ * MM;
const plot = {
  format: 'bspline-relief-plot/1', status: 'DRAFT: not frozen (2026-12-30)', units: 'mm',
  source: { app: 'B-Spline Generator', project: PROJECT, note: 'a read-only copy of the saved project; pens = its Vector layers, in plotting order' },
  frame: {
    origin: 'board centre, on the carve floor', originXYZ: [0, 0, 0],
    x: 'right', y: 'toward the back edge', z: 'height above the carve floor; stock top = carveZ',
    boardXRangeMm: [r3(-W / 2), r3(W / 2)], boardYRangeMm: [r3(-H / 2), r3(H / 2)],
    fusionOrigin: 'The carving the app sends to Fusion (the STEP body) is written in this same frame (board centre, z up from the carve floor). Where Fred sets the CAM WCS in Fusion is not known to this file.',
  },
  board: { widthMm: r3(W), heightMm: r3(H), sizeXMm: r3(W), sizeYMm: r3(H), floorZMm: 0, highestZMm: r3(topFull), carveZMm: r3(carveZ), carveDepthMm: r3(carveZ - page.heightsMin * MM) },
  points: 'exactly on the carved surface (the top B-spline the STEP writes): no pen press, no lift; no pen-up moves, no feeds',
  warning: 'Z above the carve floor is NOT a machine height. This file is for the preview only; nothing here may be used to move the machine. The real moves come from Fusion\'s G-code (Trace).',
  pens,
};
writeFileSync(`${OUT}/plot3d.json`, JSON.stringify(plot));

// ── the checks ─────────────────────────────────────────────────────────────────────────────────────────────────────────
let s = 777; const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
const pick = Array.from({ length: 50 }, () => allPts[Math.floor(rnd() * allPts.length)]);
const pts50 = pick.map(({ pen, q }) => { const zr = castRed(q[0], q[1]), zf = castFull(q[0], q[1]); return { pen, x: q[0], y: q[1], z: q[2], stlReduced: zr === null ? null : r3(zr), stlFull: zf === null ? null : r3(zf), dReduced: zr === null ? null : r3(q[2] - zr), dFull: zf === null ? null : r3(q[2] - zf) }; });
const maxAbs = (k) => Math.max(...pts50.filter((p) => p[k] !== null).map((p) => Math.abs(p[k])));
// reduced vs full: the top at 20 000 random points of the board (inside the full mesh's top)
let devMax = 0, devAt = null, devN = 0; const devs = [];
for (let k = 0; k < 20000; k++) {
  const x = (rnd() - 0.5) * W, y = (rnd() - 0.5) * H, zf = castFull(x, y); if (zf === null) continue;
  const zr = castRed(x, y); if (zr === null) continue;
  const d = Math.abs(zf - zr); devs.push(d); devN++; if (d > devMax) { devMax = d; devAt = [r3(x), r3(y), r3(zf), r3(zr)]; }
}
devs.sort((a, b) => a - b);
const checkPen = pens[0], cq = checkPen.polylines[Math.floor(checkPen.polylines.length / 2)]; const cp = cq[Math.floor(cq.length / 2)];
const check = {
  project: PROJECT, drawing: { source: page.source, viewBox: page.viewBox, editorLayers: page.editorLayers }, seconds: (Date.now() - t0) / 1000, errors,
  export: { units: page.units, orientation: page.orientation, grid: [page.nx, page.nz], spacingIn: page.spacing, sameAsDisplayResolution: page.sameAsDisplay ?? '(default true)', fullTriangles: page.triangles },
  reduced: { triangles: reduced.indices.length / 3, health: meshHealth(reduced), fullHealth: meshHealth(fullMesh), deviationVsFullMm: { max: r3(devMax), at_xy_zFull_zReduced: devAt, p50: r3(devs[Math.floor(devs.length / 2)]), p95: r3(devs[Math.floor(devs.length * 0.95)]), samples: devN } },
  pens: page.pens.map((p, i) => ({ name: p.name, editorLayer: p.id, color: pens[i].color, elements: p.elements, polylines: pens[i].polylines.length, points: pens[i].polylines.reduce((n, l) => n + l.length, 0) })),
  rayCast50: { maxAbsVsReducedMm: maxAbs('dReduced'), maxAbsVsFullMm: maxAbs('dFull'), points: pts50 },
  checkPoint: { pen: checkPen.name, x: cp[0], y: cp[1], z: cp[2], stlReducedZ: r3(castRed(cp[0], cp[1])), stlFullZ: r3(castFull(cp[0], cp[1])) },
  trim: !!page.trim,
};
writeFileSync(`${OUT}/check.json`, JSON.stringify(check, null, 2));
console.log(JSON.stringify({ ...check, rayCast50: { maxAbsVsReducedMm: check.rayCast50.maxAbsVsReducedMm, maxAbsVsFullMm: check.rayCast50.maxAbsVsFullMm } }, null, 1));
process.exit(0);
