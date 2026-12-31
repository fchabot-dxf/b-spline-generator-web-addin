// PLOT-SHARED-PLAN probe (2026-12-30) -- evidence only, NOT app code. The board build is .evidence/relief-plot/mock_shots.mjs's
// (template_3 7 x 9, Stepped arch + Rosette, default relief); then a flat 1 mm hatch's spread on the exact relief + a picture.
// Usage: node .evidence/plot-shared-plan/hatch_stretch.mjs <outdir> <http port> <cdp port> [phone|desktop]  (serve bspline-frame-builder/ first)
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
const PROFILE = path.join(os.tmpdir(), `plot-shared-plan-chrome-${CDP}`);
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


// ── PLOT-SHARED-PLAN: how far a FLAT hatch spreads on the relief, and a surface-spaced hatch beside it ─────────────────
// Measured on the exact carved B-spline (core/plot/relief-drape.js reliefSampler). Spacing on the surface between two
// neighbouring hatch lines = the surface's arc length along the hatch NORMAL between them (20 sub-steps per 1 mm).
const facts = JSON.parse(await ev(`(async()=>{
  const D = await import('/b-spline-gen/html/core/plot/relief-drape.js');
  const S = await import('/b-spline-gen/html/core/state.js');
  const { frameLoopsWorld } = await import('/b-spline-gen/html/core/preview/frame-mesh.js');
  const { currentFrameSolidSpec } = await import('/b-spline-gen/html/main/frame-panel.js');
  const { pointInPolygon } = await import('/b-spline-gen/html/core/polygon.js');
  const r = S.lastResult, W = S.P.widthIn, H = S.P.heightIn, MM = 25.4;
  const board = { heights: r.heights, nx: r.nx, nz: r.nz, widthIn: W, heightIn: H };
  const sample = D.reliefSampler(board);
  const spec = currentFrameSolidSpec(W, H);
  const panel = spec ? frameLoopsWorld(spec, { W, H, nx: r.nx, nz: r.nz }).panel : null;
  const onPanel = (x, y) => !panel || pointInPolygon(x, y, panel);
  const z = (x, y) => sample(x, y).z;
  // surface length (mm) along unit plan direction n from p - n*a to p + n*b (plan mm), sub-step h mm
  const arc = (x, y, nx, ny, a, b, h = 0.05) => { let L = 0, px = x - nx * a / MM, py = y - ny * a / MM, pz = z(px, py); const n = Math.round((a + b) / h);
    for (let k = 1; k <= n; k++) { const qx = px + nx * h / MM, qy = py + ny * h / MM, qz = z(qx, qy); L += Math.hypot(h, (qz - pz) * MM); px = qx; py = qy; pz = qz; } return L; };
  const t0 = performance.now();
  const step = 0.5 / MM; const per = {};
  for (const ang of [45, 0, 90]) {
    const a = ang * Math.PI / 180, nx = -Math.sin(a), ny = Math.cos(a); // hatch lines along (cos a, sin a); spacing measured along n
    const g = []; let worst = null;
    for (let y = -H / 2 + step / 2; y < H / 2; y += step) for (let x = -W / 2 + step / 2; x < W / 2; x += step) {
      if (!onPanel(x, y)) continue;
      const L = arc(x, y, nx, ny, 0.5, 0.5); g.push(L);
      if (!worst || L > worst.L) worst = { L, x, y, slopeDeg: sample(x, y).slopeDeg };
    }
    g.sort((p, q) => p - q); const n = g.length, f = (p) => Number(g[Math.min(n - 1, Math.floor(n * p))].toFixed(3));
    const share = (lim) => Number((100 * g.filter((v) => v > lim).length / n).toFixed(2));
    const mean = g.reduce((s, v) => s + v, 0) / n;
    per['hatch' + ang] = { points: n, gapOnSurface_mm_for_1mm_flat: { p50: f(0.5), p90: f(0.9), p99: f(0.99), p999: f(0.999), max: Number(worst.L.toFixed(3)) },
      mean_mm: Number(mean.toFixed(4)), pctArea_over: { '1.05mm': share(1.05), '1.2mm': share(1.2), '1.5mm': share(1.5), '2mm': share(2), '3mm': share(3) },
      worstAt_in: [Number(worst.x.toFixed(3)), Number(worst.y.toFixed(3))], worstSlopeDeg: Number(worst.slopeDeg.toFixed(1)),
      surfaceSpacedLineLengthRatio: Number(mean.toFixed(4)) };
  }
  const measureMs = Math.round(performance.now() - t0);

  // ── the picture: a 1 mm hatch at 45 deg over the bottom-left corner (rosette corner block + the bands' joints) ─────────
  const box = { x0: 6, x1: 62, y0: 168, y1: 222 }; // sheet mm, Y down (the mock's green hatch box)
  const toB = (xm, ym) => D.sheetToBoard([xm, ym], W, H);
  const inBox = (xm, ym) => xm >= box.x0 && xm <= box.x1 && ym >= box.y0 && ym <= box.y1;
  const SP = 1.0, A = 45 * Math.PI / 180, dxs = Math.cos(A), dys = Math.sin(A), nxs = -dys, nys = dxs; // sheet frame
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, R = Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / 2 + 2;
  const pt = (s, t) => [cx + dxs * s + nxs * t, cy + dys * s + nys * t];
  const runsOf = (cols) => { const lines = []; for (const col of cols) { let run = []; for (const q of col) { if (q && inBox(q[0], q[1]) && onPanel(...toB(q[0], q[1]))) run.push(q); else { if (run.length > 1) lines.push(run); run = []; } } if (run.length > 1) lines.push(run); } return lines; };
  // flat: straight lines SP apart in plan
  const flatCols = []; for (let t = -R + SP / 2; t < R; t += SP) { const col = []; for (let s = -R; s <= R; s += 0.5) col.push(pt(s, t)); flatCols.push(col); }
  // surface-spaced: per column s, march t, accumulate surface arc length, a line wherever it crosses (k + 1/2) * SP
  const ds = 0.5, h = 0.05, colsK = new Map();
  for (let s = -R; s <= R; s += ds) {
    let L = 0, k = 0, [px, py] = pt(s, -R), pz = z(...toB(px, py));
    for (let t = -R + h; t <= R; t += h) {
      const [qx, qy] = pt(s, t), qz = z(...toB(qx, qy)), dL = Math.hypot(h, (qz - pz) * MM);
      while (L + dL >= (k + 0.5) * SP) { const f = ((k + 0.5) * SP - L) / dL; if (!colsK.has(k)) colsK.set(k, []); colsK.get(k).push([px + (qx - px) * f, py + (qy - py) * f]); k++; }
      L += dL; px = qx; py = qy; pz = qz;
    }
  }
  const surfCols = [...colsK.values()];
  const flat = runsOf(flatCols), surf = runsOf(surfCols);
  const plen = (ls) => ls.reduce((S0, l) => S0 + l.slice(1).reduce((s2, q, i) => s2 + Math.hypot(q[0] - l[i][0], q[1] - l[i][1]), 0), 0);
  // check: the surface gap between neighbours of each hatch, sampled where both exist (along n, at each line's points)
  const gapStats = (cols) => { const g = []; for (let k = 0; k + 1 < cols.length; k++) { const A0 = cols[k], B0 = cols[k + 1]; const m = Math.min(A0.length, B0.length);
      for (let i = 0; i < m; i += 4) { const a = A0[i], b = B0[i]; if (!inBox(a[0], a[1]) || !inBox(b[0], b[1])) continue; const [ax, ay] = toB(a[0], a[1]), [bx, by] = toB(b[0], b[1]); if (!onPanel(ax, ay) || !onPanel(bx, by)) continue;
        const lp = Math.hypot(b[0] - a[0], b[1] - a[1]); const n0 = Math.max(1, Math.round(lp / 0.05)); let L = 0, pz = z(ax, ay), qx0 = ax, qy0 = ay;
        for (let j = 1; j <= n0; j++) { const xx = ax + (bx - ax) * j / n0, yy = ay + (by - ay) * j / n0, zz = z(xx, yy); L += Math.hypot(Math.hypot(xx - qx0, yy - qy0) * MM, (zz - pz) * MM); qx0 = xx; qy0 = yy; pz = zz; } g.push(L); } }
    g.sort((p, q) => p - q); const n = g.length; const f = (p) => Number(g[Math.min(n - 1, Math.floor(n * p))].toFixed(3)); return { pairs: n, p01: f(0.01), p50: f(0.5), p99: f(0.99), max: f(1) }; };
  const picture = { box_mm: box, spacing_mm: SP, flat: { lines: flat.length, planLength_mm: Math.round(plen(flat)), surfaceGap_mm: gapStats(flatCols) },
    surfaceSpaced: { lines: surf.length, planLength_mm: Math.round(plen(surf)), surfaceGap_mm: gapStats(surfCols) } };

  // ribbons (the mock's): pen 0.5 mm wide in plan, on max(true surface, shown mesh) + 0.1 mm
  const { AppState } = await import('/b-spline-gen/html/main/app-state.js');
  const p = AppState.preview, T = p._THREE, meshZ = D.meshSampler(board);
  const showZ = (x, y) => Math.max(z(x, y), meshZ(x, y)) + 0.1 / MM;
  const ribbon = (ptsB, colour, WIDTH) => { const pos = [], idx = [];
    for (let k = 0; k < ptsB.length; k++) { const a = ptsB[Math.max(0, k - 1)], b = ptsB[Math.min(ptsB.length - 1, k + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1]; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
      const ox = -ty * WIDTH / 2, oy = tx * WIDTH / 2, q = ptsB[k]; pos.push(q[0] + ox, q[1] + oy, showZ(q[0] + ox, q[1] + oy), q[0] - ox, q[1] - oy, showZ(q[0] - ox, q[1] - oy)); if (k) { const o = 2 * k; idx.push(o - 2, o - 1, o, o, o - 1, o + 1); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const mesh = new T.Mesh(g, new T.MeshBasicMaterial({ color: colour, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); mesh.renderOrder = 5; return mesh; };
  const densify = (l) => { const out = [l[0]]; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25)); for (let j = 1; j <= n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); } return out; };
  const mk = (name, lines, col) => { const g = new T.Group(); g.name = name; for (const l of lines) g.add(ribbon(densify(l).map((q) => toB(q[0], q[1])), col, 0.5 / MM)); return g; };
  for (const n of ['hatchFlat', 'hatchSurf', 'plotMock']) { const o = p._scene.getObjectByName(n); if (o) p._scene.remove(o); }
  const gF = mk('hatchFlat', flat, 0x2040e0), gS = mk('hatchSurf', surf, 0x2040e0); gS.visible = false; p._scene.add(gF); p._scene.add(gS);
  for (const k of ['_drapeMesh', '_frameRimDrapeMesh', '_backDrapeMesh']) if (p[k]) p[k].visible = false;
  p._needsRender = true;
  const c = toB(cx, cy);
  return JSON.stringify({ board: { W, H, nx: r.nx, nz: r.nz, zMin: Math.min(...r.heights), zMax: Math.max(...r.heights) }, measureMs, stretch: per, picture, boxCentre_in: c });
})()`) || '{}');
console.log(JSON.stringify(facts, null, 1));
const cam = (euler, r, tx, ty) => ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview, o = p._orbit, T = p._THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(${euler[0]}, ${euler[1]}, ${euler[2]}, 'ZXY')); o._targetOrb.r = ${r}; o._targetOrb.target.set(${tx}, ${ty}, 0.8);
  p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); return ${canvasRect}; })()`);
const show = (which) => ev(`(async()=>{ const { AppState } = await import('/b-spline-gen/html/main/app-state.js'); const p = AppState.preview; p._scene.getObjectByName('hatchFlat').visible = ${which === 'flat'}; p._scene.getObjectByName('hatchSurf').visible = ${which === 'surf'}; p._needsRender = true; await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
const grab = async (clip) => (await send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } })).result.data;
const [bx, by] = facts.boxCentre_in || [0, 0];
const tiles = {};
for (const [view, eul, rad] of [['oblique', [0.95, 0, 0.55], 3.2], ['top', [0, 0, 0], 3.6]]) {
  const clip = JSON.parse(await cam(eul, rad, bx, by));
  for (const which of ['flat', 'surf']) { await show(which); tiles[view + '_' + which] = await grab(clip); }
}
// compose a 2 x 2 sheet in the page: left = flat hatch, right = surface-spaced hatch; rows = oblique, from above
const png = await ev(`(async()=>{ const t = ${JSON.stringify(tiles)}; const load = (b) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + b; });
  const im = {}; for (const k of Object.keys(t)) im[k] = await load(t[k]);
  const w = im.oblique_flat.width, h = im.oblique_flat.height, hd = 34, c = document.createElement('canvas'); c.width = 2 * w + 10; c.height = 2 * h + 2 * hd + 10;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#111'; g.font = 'bold 20px sans-serif';
  const row = (y, a, b, la, lb) => { g.fillText(la, 8, y + 24); g.fillText(lb, w + 18, y + 24); g.drawImage(a, 0, y + hd); g.drawImage(b, w + 10, y + hd); };
  row(0, im.oblique_flat, im.oblique_surf, 'Flat 1 mm hatch (as Pen Plotter makes it)', 'Hatch spaced 1 mm ON the surface');
  row(h + hd + 10, im.top_flat, im.top_surf, 'Same, seen from straight above', 'Same, seen from straight above');
  return c.toDataURL('image/png').split(',')[1]; })()`);
writeFileSync(`${OUT}/hatch_flat_vs_surface.png`, Buffer.from(png, 'base64'));
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ facts, errors }, null, 2));
console.log('wrote', `${OUT}/hatch_flat_vs_surface.png`);
ws.close(); chrome.kill();
process.exit(0);
