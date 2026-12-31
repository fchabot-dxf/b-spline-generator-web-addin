// "Draw on relief" PHASE 1 MOCK (Fred 2026-12-30) -- evidence only, NOT app code: a real board in the real app (headless),
// a sample plot file draped on its relief with core/plot/relief-drape.js, drawn in the 3D view and over the 2D editor.
// Usage: node .evidence/relief-plot/mock_shots.mjs <outdir> <http port> <cdp port> [phone|desktop]
//   serve bspline-frame-builder/ first: python tools/brick-matrix/serve.py <http port>. Headless Chrome (windowsHide), Math.random seeded.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8997', CDP = Number(process.argv[4] || 9597);
const MODE = process.argv[5] || 'phone';
const [VW, VH, DPR, MOBILE] = MODE === 'desktop' ? [1440, 900, 1, false] : [390, 844, 2, true];
const BW = 7, BH = 9;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `relief-plot-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${VW + 100},${VH + 100}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | '); console.log('EVAL-EXC', d); errors.push(d); } return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: DPR, mobile: MOBILE });
if (MOBILE) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const enter2d = async () => { await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000); };
const canvasRect = `(()=>{ const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:Math.max(0,c.x),y:Math.max(0,c.y),width:Math.min(c.width,${VW}),height:Math.min(c.height,${VH})}); })()`;

// ── the board: template_3, 7 x 9, Bricks frame Stepped arch + Rosette corners, the default relief ───────────────────────
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('uiTierFull', 700);
await setValue('widthIn', BW, 'change', 1500); await setValue('heightIn', BH, 'change', 1500); await settle();
await enter2d();
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
await frameRegion();
await setValue('editorFrameTemplate', 'template_3', 'change', 2500);
await frameRegion();
await clickEl('brickFramePreset_none', 400);
await clickEl('brickFramePreset_arch_stepped', 800);
await clickEl('brickFrameQuoin_rosette', 800);
await setValue('brickSize', 1, 'change', 1500);
await clickEl('brickGenerate', 3000);
await clickEl('editorApply', 3000); await settle();
await clickEl('viewMode_3d', 4000); await settle();
await ev(`(async()=>{ (${BP}).selectBrickRegion(null); return 1; })()`); await sleep(900);

// ── the sample plot file (Sketch-Studio's plot format: mm, Y down, one <g data-pen-name stroke> per pen, polylines) ─────
const SW = BW * 25.4, SH = BH * 25.4; // the sheet = the board
const f3 = (v) => Number(v.toFixed(3));
const blue = [], green = [];
// a long wave across the whole board (flat relief, then the side bands' grout joints)
blue.push(Array.from({ length: 161 }, (_, k) => { const x = 6 + k * (SW - 12) / 160; return [x, 128 + 9 * Math.sin(x / 11)]; }));
// a spiral in the middle
blue.push(Array.from({ length: 400 }, (_, k) => { const t = k / 399 * 6 * Math.PI, r = 3 + 30 * k / 399; return [SW / 2 + r * Math.cos(t), 92 + r * Math.sin(t)]; }));
// text-like strokes: RELIEF, a 4 x 6 stroke grid per letter
const LET = { R: [[[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]], [[2, 3], [4, 6]]], E: [[[4, 0], [0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]],
  L: [[[0, 0], [0, 6], [4, 6]]], I: [[[2, 0], [2, 6]], [[1, 0], [3, 0]], [[1, 6], [3, 6]]], F: [[[4, 0], [0, 0], [0, 6]], [[0, 3], [3, 3]]] };
const U = 2.6, word = 'RELIEF', x0 = SW / 2 - (word.length * 6 - 2) * U / 2, y0 = 160;
[...word].forEach((ch, n) => LET[ch].forEach((st) => blue.push(st.map(([a, b]) => [x0 + (n * 6 + a) * U, y0 + b * U]))));
// a hatch over the bottom-left corner (the rosette corner block and the band's joints)
for (let c = 150; c <= 300; c += 3) { const pts = []; for (const [x, y] of [[c - 210, 210], [c - 150, 150]]) pts.push([x, y]);
  // clip the 45 deg line to the box x 6..62, y 168..222
  const seg = [[c - 222, 222], [c - 168, 168]].map(([x, y]) => [x, y]); const [[ax, ay], [bx, by]] = seg; const lo = Math.max(0, (6 - ax) / (bx - ax)), hi = Math.min(1, (62 - ax) / (bx - ax));
  if (hi > lo) green.push([[ax + (bx - ax) * lo, ay + (by - ay) * lo], [ax + (bx - ax) * hi, ay + (by - ay) * hi]].map(([x, y]) => [x, y])); }
// an arc under the arch head (the stepped arch's voussoirs)
green.push(Array.from({ length: 121 }, (_, k) => { const t = Math.PI * (1.08 + 0.84 * k / 120); return [SW / 2 + 70 * Math.cos(t), 62 + 46 * Math.sin(t)]; }));
const poly = (l) => `    <polyline points="${l.map(([x, y]) => `${f3(x)},${f3(y)}`).join(' ')}"/>`;
const PLOT_SVG = ['<?xml version="1.0" encoding="UTF-8"?>', '<!-- units: mm, Y down, document coordinates -->',
  `<svg xmlns="http://www.w3.org/2000/svg" width="${f3(SW)}mm" height="${f3(SH)}mm" viewBox="0 0 ${f3(SW)} ${f3(SH)}">`,
  '  <g id="blue" data-pen-name="Blue" stroke="#2040e0" stroke-width="0.5" fill="none">', ...blue.map(poly), '  </g>',
  '  <g id="green" data-pen-name="Green" stroke="#20a040" stroke-width="0.8" fill="none">', ...green.map(poly), '  </g>', '</svg>'].join('\n');
writeFileSync(`${OUT}/../sample_plot.svg`, PLOT_SVG);

// ── in the page: measure the height sources, drape, draw in 3D ──────────────────────────────────────────────────────────
const facts = JSON.parse(await ev(`(async()=>{
  const D = await import('/b-spline-gen/html/core/plot/relief-drape.js');
  const S = await import('/b-spline-gen/html/core/state.js');
  const { frameLoopsWorld } = await import('/b-spline-gen/html/core/preview/frame-mesh.js');
  const { currentFrameSolidSpec } = await import('/b-spline-gen/html/main/frame-panel.js');
  const { pointInPolygon } = await import('/b-spline-gen/html/core/polygon.js');
  const { AppState } = await import('/b-spline-gen/html/main/app-state.js');
  const r = S.lastResult, W = S.P.widthIn, H = S.P.heightIn;
  const board = { heights: r.heights, nx: r.nx, nz: r.nz, widthIn: W, heightIn: H };
  const sample = D.reliefSampler(board), meshZ = D.meshSampler(board);
  const sampleRound = D.reliefSampler(board, { round: (v) => Number(v.toFixed(6)) });
  const spec = currentFrameSolidSpec(W, H);
  const panel = spec ? frameLoopsWorld(spec, { W, H, nx: r.nx, nz: r.nz }).panel : null;
  const onPanel = (x, y) => !panel || pointInPolygon(x, y, panel);
  // 1. the height sources against the carved B-spline: a 0.5 mm lattice offset half a cell (between the grid points)
  const t0 = performance.now();
  const dx = W / (r.nx - 1), step = 0.5 / 25.4;
  let n = 0, sum = 0, max = 0, maxAt = null, errs = [], nSteep = 0, maxSteep = 0, roundMax = 0, bil = 0;
  const bilinear = (x, y) => { const fi = Math.min(r.nx - 1 - 1e-9, Math.max(0, (x + W / 2) / dx)), fj = Math.min(r.nz - 1 - 1e-9, Math.max(0, (y + H / 2) / (H / (r.nz - 1)))); const i = Math.floor(fi), j = Math.floor(fj), s = fi - i, t = fj - j, h = r.heights, nx = r.nx;
    return (1 - s) * (1 - t) * h[j * nx + i] + s * (1 - t) * h[j * nx + i + 1] + (1 - s) * t * h[(j + 1) * nx + i] + s * t * h[(j + 1) * nx + i + 1]; };
  for (let y = -H / 2 + step / 2; y < H / 2; y += step) for (let x = -W / 2 + step / 2; x < W / 2; x += step) {
    if (!onPanel(x, y)) continue;
    const e = sample(x, y), d = Math.abs(meshZ(x, y) - e.z), b = Math.abs(bilinear(x, y) - e.z);
    n++; sum += d; errs.push(d); if (d > max) { max = d; maxAt = [x, y, e.slopeDeg]; } bil = Math.max(bil, b);
    if (e.slopeDeg > 35) { nSteep++; maxSteep = Math.max(maxSteep, d); }
    if (n % 97 === 0) roundMax = Math.max(roundMax, Math.abs(sampleRound(x, y).z - e.z));
  }
  const evalMs = performance.now() - t0;
  errs.sort((a, b) => a - b);
  const mm = (v) => Number((v * 25.4).toFixed(4));
  const heightErr = { points: n, gridSpacingIn: dx, mean_mm: mm(sum / n), p50_mm: mm(errs[Math.floor(n * 0.5)]), p99_mm: mm(errs[Math.floor(n * 0.99)]), max_mm: mm(max),
    maxAt_in: maxAt && maxAt.map((v) => Number(v.toFixed(3))), steepPoints: nSteep, maxOnSteep_mm: mm(maxSteep), bilinearMax_mm: mm(bil), stepRounding6dpMax_mm: mm(roundMax),
    exactEvalUsPerPoint: Number((evalMs * 1000 / n).toFixed(2)) };
  // 2. the drape
  const plot = D.parsePlotSvg(${JSON.stringify(PLOT_SVG)});
  const pens = [];
  const t1 = performance.now(); let nPts = 0, nSteepPts = 0, offPanel = 0;
  for (const pen of plot.pens) {
    const lines = [];
    for (const l of pen.lines) {
      // drop what lies off the carved panel (the frame trim): split the line there
      let run = [];
      const flush = () => { if (run.length >= 2) lines.push(run); run = []; };
      for (const q of l) { const [x, y] = D.sheetToBoard(q, W, H); if (onPanel(x, y)) run.push([x, y]); else { offPanel++; flush(); } }
      flush();
    }
    const draped = lines.map((l) => D.drapeLine(l, sample));
    for (const d of draped) { nPts += d.length; nSteepPts += d.filter((p) => p.steep).length; }
    pens.push({ name: pen.name, colour: pen.colour, widthMm: pen.widthMm, draped });
  }
  const drapeMs = performance.now() - t1;
  // 2b. the Fusion path (coordinator 2026-12-30): fitted splines vs lines. Each draped line is split at plan kinks (a turn
  // over 25 deg), each run of >= 4 points becomes one cubic interpolated through its points (step-frame-cut.js interpolateCubic:
  // chord-length parameters, averaged knots -- the usual fitted-spline construction; Fusion's own fit is assumed alike, NOT
  // measured), evaluated between its fit points and compared with the relief there (vertical) and the plan line (sideways).
  const { interpolateCubic } = await import('/b-spline-gen/html/core/step-frame-cut.js');
  const { deBoor } = await import('/b-spline-gen/html/core/bspline-math.js');
  let splines = 0, splineLines = 0, kinks = 0, fitPts = 0; const vErr = [], hErr = [];
  const KINK = 25 * Math.PI / 180;
  for (const pen of pens) for (const d of pen.draped) {
    const runs = []; let run = [d[0]];
    for (let k = 1; k < d.length; k++) {
      run.push(d[k]);
      if (k < d.length - 1) {
        const a = Math.atan2(d[k].y - d[k - 1].y, d[k].x - d[k - 1].x), b = Math.atan2(d[k + 1].y - d[k].y, d[k + 1].x - d[k].x);
        let t = Math.abs(b - a); if (t > Math.PI) t = 2 * Math.PI - t;
        if (t > KINK) { kinks++; runs.push(run); run = [d[k]]; }
      }
    }
    runs.push(run);
    for (const r of runs) {
      if (r.length < 4) { splineLines += r.length - 1; continue; }
      splines++; fitPts += r.length;
      const L = [0]; for (let k = 1; k < r.length; k++) L.push(L[k - 1] + Math.hypot(r[k].x - r[k - 1].x, r[k].y - r[k - 1].y, r[k].surfaceZ - r[k - 1].surfaceZ));
      const tt = L.map((v) => v / L[L.length - 1]);
      const { U, ctrl } = interpolateCubic(tt, [r.map((q) => q.x), r.map((q) => q.y), r.map((q) => q.surfaceZ)]);
      const coeff = Array.from(ctrl[0], (_, k) => ({ x: ctrl[0][k], y: ctrl[1][k], z: ctrl[2][k] }));
      for (let k = 0; k + 1 < r.length; k++) for (const f of [0.25, 0.5, 0.75]) {
        const c = deBoor(3, U, coeff, tt[k] + (tt[k + 1] - tt[k]) * f);
        vErr.push(Math.abs(c.z - sample(c.x, c.y).z));
        const ax = r[k].x, ay = r[k].y, bx = r[k + 1].x, by = r[k + 1].y, l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-18;
        const u = Math.max(0, Math.min(1, ((c.x - ax) * (bx - ax) + (c.y - ay) * (by - ay)) / l2));
        hErr.push(Math.hypot(c.x - (ax + u * (bx - ax)), c.y - (ay + u * (by - ay))));
      }
    }
  }
  vErr.sort((a, b) => a - b); hErr.sort((a, b) => a - b);
  const q = (arr, f) => Number((arr[Math.min(arr.length - 1, Math.floor(arr.length * f))] * 25.4).toFixed(4));
  const fusionCurves = { asLines: nPts - pens.reduce((s, pn) => s + pn.draped.length, 0), splines, fitPoints: fitPts, extraLinesInShortRuns: splineLines, kinks,
    splineVsRelief_mm: { p50: q(vErr, 0.5), p99: q(vErr, 0.99), max: q(vErr, 1) }, splineOffPlan_mm: { p50: q(hErr, 0.5), p99: q(hErr, 0.99), max: q(hErr, 1) } };
  // 3. the 3D: ribbons ON the surface (lifted a hair), steep pieces red, pen-up hops as faint dashed arcs
  const p = AppState.preview, T = p._THREE;
  const old = p._scene.getObjectByName('plotMock'); if (old) p._scene.remove(old);
  const group = new T.Group(); group.name = 'plotMock';
  const LIFT = 0.1 / 25.4; // each pen's ribbon is drawn at its REAL width: the plot file's <g stroke-width> (parsePlotSvg widthMm)
  // the 3D view's mesh is the control net, not the B-spline: draw at the higher of the two so the ink is never hidden
  const showZ = (x, y) => Math.max(sample(x, y).z, meshZ(x, y)) + LIFT;
  const STEEP = 0xe02020;
  const ribbon = (pts, colour, WIDTH) => {
    const pos = [], idx = [];
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      let tx = b.x - a.x, ty = b.y - a.y; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
      const nx = -ty * WIDTH / 2, ny = tx * WIDTH / 2, q = pts[k];
      pos.push(q.x + nx, q.y + ny, showZ(q.x + nx, q.y + ny), q.x - nx, q.y - ny, showZ(q.x - nx, q.y - ny));
      if (k) { const o = 2 * k; idx.push(o - 2, o - 1, o, o, o - 1, o + 1); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const m = new T.MeshBasicMaterial({ color: colour, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new T.Mesh(g, m); mesh.renderOrder = 5; return mesh;
  };
  let hops = 0, hopTopMax = 0;
  for (const pen of pens) {
    const col = parseInt(pen.colour.slice(1), 16);
    pen.draped.forEach((d, li) => {
      // runs of the same steepness, sharing their joint point
      let run = [d[0]];
      for (let k = 1; k < d.length; k++) {
        run.push(d[k]);
        if (k === d.length - 1 || d[k + 1].steep !== d[k].steep) { if (run.length >= 2) group.add(ribbon(run, d[k].steep ? STEEP : col, pen.widthMm / 25.4)); run = [d[k]]; }
      }
      const nxt = pen.draped[li + 1];
      if (nxt) {
        const a = d[d.length - 1], b = nxt[0], h = D.hopHeight(a, b, sample); hops++; hopTopMax = Math.max(hopTopMax, h);
        const za = a.surfaceZ, zb = b.surfaceZ, k2 = h - (za + zb) / 2, pts = [];
        for (let s = 0; s <= 24; s++) { const t = s / 24; pts.push(new T.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, za + (zb - za) * t + k2 * 4 * t * (1 - t))); }
        const g = new T.BufferGeometry().setFromPoints(pts);
        const line = new T.Line(g, new T.LineDashedMaterial({ color: 0x202020, dashSize: 0.04, gapSize: 0.035, transparent: true, opacity: 0.55 }));
        line.computeLineDistances(); group.add(line);
      }
    });
  }
  p._scene.add(group);
  // the relief in plain wood (the colour drapes hidden) so the ink reads: mock view choice
  for (const k of ['_drapeMesh', '_frameRimDrapeMesh', '_backDrapeMesh']) if (p[k]) p[k].visible = false;
  p._needsRender = true;
  // the steepest spot of the drawing: the 1 in square holding the most steep points (the close-up's target)
  const bins = new Map(); for (const pen of pens) for (const d of pen.draped) for (const q of d) if (q.steep) { const k = Math.floor(q.x) + ',' + Math.floor(q.y); bins.set(k, (bins.get(k) || 0) + 1); }
  const best = [...bins.entries()].sort((a, b) => b[1] - a[1])[0];
  const target = best ? best[0].split(',').map((v) => Number(v) + 0.5) : [0, 0];
  window.__plotMock = { pens: pens.map((q) => ({ name: q.name, colour: q.colour, widthMm: q.widthMm, lines: q.draped.map((d) => d.map((v) => [v.x, v.y, v.steep ? 1 : 0])) })) };
  return JSON.stringify({ board: { W, H, nx: r.nx, nz: r.nz, spacing: S.P.spacing, exportSpacing: S.effectiveExportSpacing(), carveZ: S.P.carveZ, zMin: Math.min(...r.heights), zMax: Math.max(...r.heights), frameBricks: document.querySelectorAll('[data-brick="frame"]').length, panelLoop: !!panel },
    heightErr, fusionCurves, drape: { pens: pens.map((q) => [q.name, q.draped.length, q.widthMm]), points: nPts, steepPoints: nSteepPts, offPanelInputPoints: offPanel, ms: Math.round(drapeMs), hops, hopTopMax_in: Number(hopTopMax.toFixed(3)) }, steepTarget: target, steepBin: best });
})()`) || '{}');
console.log(JSON.stringify(facts, null, 1));

const cam = (euler, r, tx, ty) => ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview, o = p._orbit, T = p._THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(${euler[0]}, ${euler[1]}, ${euler[2]}, 'ZXY')); o._targetOrb.r = ${r}; o._targetOrb.target.set(${tx}, ${ty}, 0.8);
  p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); return ${canvasRect}; })()`);
await shot(`${MODE}_3d_front_above`, JSON.parse(await cam([0.85, 0, 0], BH * (MODE === 'desktop' ? 1.05 : 1.3), 0, -BH * 0.02)));
const [tx, ty] = facts.steepTarget || [0, 0];
await shot(`${MODE}_3d_steep_closeup`, JSON.parse(await cam([0.9, 0, 0.5], 2.2, tx, ty)));
await shot(`${MODE}_3d_arch_closeup`, JSON.parse(await cam([0.8, 0, -0.35], 2.6, 0.6, 3.2)));
await shot(`${MODE}_3d_top`, JSON.parse(await cam([0.0, 0, 0], BH * (MODE === 'desktop' ? 1.15 : 1.5), 0, 0)));

// ── the 2D editor: the same drawing, flat, over the board ───────────────────────────────────────────────────────────────
await enter2d();
await ev(`(async()=>{ (${BP}).selectBrickRegion(null); return 1; })()`); await sleep(900);
const ed = JSON.parse(await ev(`(async()=>{
  const root = window.svgEditor._sketchLayer.node.ownerSVGElement; const vb = root.viewBox.baseVal; const { P } = ${ST};
  const NS = 'http://www.w3.org/2000/svg'; const g = document.createElementNS(NS, 'g'); g.setAttribute('id', 'plotMock2d'); g.setAttribute('pointer-events', 'none');
  // board inches -> the editor's user units (inches, 0..W from the left edge, 0..H down from the back edge; the viewBox adds a margin)
  const kx = 1, ux = (x) => x + P.widthIn / 2, uy = (y) => P.heightIn / 2 - y;
  for (const pen of window.__plotMock.pens) for (const l of pen.lines) {
    let run = [l[0]];
    const out = (pts, c) => { const e = document.createElementNS(NS, 'polyline'); e.setAttribute('points', pts.map((q) => ux(q[0]) + ',' + uy(q[1])).join(' ')); e.setAttribute('fill', 'none'); e.setAttribute('stroke', c); e.setAttribute('stroke-width', String(pen.widthMm * kx / 25.4)); e.setAttribute('stroke-linecap', 'round'); e.setAttribute('stroke-linejoin', 'round'); g.appendChild(e); };
    for (let k = 1; k < l.length; k++) { run.push(l[k]); if (k === l.length - 1 || l[k + 1][2] !== l[k][2]) { out(run, l[k][2] ? '#e02020' : pen.colour); run = [l[k]]; } }
  }
  root.appendChild(g);
  const r = root.getBoundingClientRect();
  return JSON.stringify({ vb: [vb.x, vb.y, vb.width, vb.height], rect: { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, ${VW}), height: Math.min(r.height, ${VH}) } });
})()`));
console.log('editor', JSON.stringify(ed));
await shot(`${MODE}_2d_editor`, ed.rect);
await shot(`${MODE}_2d_full_screen`);
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts, editor: ed, errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
