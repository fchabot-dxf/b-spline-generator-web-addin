// "Stl are sticking out of frame and aren't cut" (Fred 2026-12-27, the website's 3D view): a fresh board (storage cleared,
// Math.random seeded), a wood frame template, then a Mesh (STL) layer added from a generated soup -- one placed across the
// board edge, one larger than the whole board. Reads the 3D view's real data: the terrain mesh's DRAWN triangles, the
// STL ghost's drawn triangles, against the frame's trim loop (preview._trimPoly) and the board rectangle.
// Usage: node tools/repro/stl_frame_cut_probe.mjs <outdir> <http port> <cdp port> <W> <H> <tag> [templateId|auto|none]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8996', CDP = Number(process.argv[4] || 9596);
const W = Number(process.argv[5] || 1400), H = Number(process.argv[6] || 900), TAG = process.argv[7] || `${W}`;
const TPL = process.argv[8] || 'auto';
const SHAPE = process.argv[9] || 'dome';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `stl-frame-cut-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } else if (m.method === 'Fetch.requestPaused') { ws.send(JSON.stringify({ id: ++id, method: 'Fetch.failRequest', params: { requestId: m.params.requestId, errorReason: 'BlockedByClient' } })); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Fetch.enable', { patterns: [{ urlPattern: '*workers.dev*' }] }); // nothing reaches the cloud
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();

const report = { tag: TAG, errors };
report.board = JSON.parse(await ev(`(async()=>{ const { P } = ${ST}; const fr = await import('/b-spline-gen/html/core/frame-record.js');
  return JSON.stringify({ W: P.widthIn, H: P.heightIn, template: fr.getFrameRecord().templateId, templates: (fr.FRAME_DEFS.templates||[]).map(t=>t.id), tier: document.body.dataset.uiTier }); })()`));
console.log('board', JSON.stringify(report.board));
if (TPL !== 'keep') {
  const want = TPL === 'auto' ? (report.board.template || report.board.templates[0]) : (TPL === 'none' ? null : TPL);
  report.setTemplate = await ev(`(async()=>{ const fr = await import('/b-spline-gen/html/core/frame-record.js'); fr.setFrameRecord({ templateId: ${JSON.stringify(want)} }); return fr.getFrameRecord().templateId; })()`);
  await sleep(1500); await settle();
}

// the 3D view's data: drawn terrain triangles and drawn ghost triangles outside the trim loop / the board rectangle
const MEASURE = `(async()=>{ const { P } = ${ST}; const pv = window.__preview; const fm = await import('/b-spline-gen/html/core/preview/frame-mesh.js');
  const poly = pv._trimPoly; const W = P.widthIn, H = P.heightIn;
  const inPoly = poly ? fm.polygonPointTester(poly) : null;
  const inRect = (x, y) => Math.abs(x) <= W / 2 + 1e-6 && Math.abs(y) <= H / 2 + 1e-6;
  const scan = (pos, ix) => { let n = 0, outPoly = 0, outRect = 0, maxZOut = -Infinity, maxZ = -Infinity; const bb=[Infinity,Infinity,-Infinity,-Infinity], vb=[Infinity,Infinity,-Infinity,-Infinity]; let vOut = 0, maxOutDist = 0;
    for (let t = 0; t < ix.length; t += 3) { const a = ix[t]*3, b = ix[t+1]*3, c = ix[t+2]*3; const x=(pos[a]+pos[b]+pos[c])/3, y=(pos[a+1]+pos[b+1]+pos[c+1])/3, z=Math.max(pos[a+2],pos[b+2],pos[c+2]);
      n++; if (z > maxZ) maxZ = z; bb[0]=Math.min(bb[0],x); bb[1]=Math.min(bb[1],y); bb[2]=Math.max(bb[2],x); bb[3]=Math.max(bb[3],y);
      const op = inPoly ? !inPoly(x, y) : false, or = !inRect(x, y); if (op) { outPoly++; let d = Infinity; for (let i = 0; i < poly.length; i++) { const A = poly[i], B = poly[(i+1)%poly.length], ex = B.x-A.x, ey = B.y-A.y, l2 = ex*ex+ey*ey, tt = l2 > 0 ? Math.max(0, Math.min(1, ((x-A.x)*ex+(y-A.y)*ey)/l2)) : 0; d = Math.min(d, Math.hypot(x-A.x-tt*ex, y-A.y-tt*ey)); } if (d > maxOutDist) maxOutDist = d; } if (or) outRect++; if ((op || or) && z > maxZOut) maxZOut = z;
      for (const v of [a, b, c]) { vb[0]=Math.min(vb[0],pos[v]); vb[1]=Math.min(vb[1],pos[v+1]); vb[2]=Math.max(vb[2],pos[v]); vb[3]=Math.max(vb[3],pos[v+1]); if (inPoly ? !inPoly(pos[v], pos[v+1]) : !inRect(pos[v], pos[v+1])) vOut++; } }
    return { tris: n, outsideTrim: outPoly, outsideBoard: outRect, maxZ: +maxZ.toFixed(3), maxZOutside: maxZOut === -Infinity ? null : +maxZOut.toFixed(3), bbox: bb.map(v=>+v.toFixed(2)), vertBbox: vb.map(v=>+v.toFixed(2)), cornersOutside: vOut, maxCentroidOutsideDist: +maxOutDist.toExponential(2) }; };
  const g = pv._mesh.geometry; const terrain = scan(g.attributes.position.array, g.index.array);
  const ghosts = (pv._stlGhosts || []).map((m) => ({ visible: m.visible, ...scan(m.geometry.attributes.position.array, m.geometry.index.array) }));
  const frames = (pv._frameMeshes || []).map((m) => { m.geometry.computeBoundingBox?.(); const b = m.geometry.boundingBox; return { name: m.name, visible: m.visible, zTop: b ? +b.max.z.toFixed(3) : null }; });
  const pb = poly ? poly.reduce((a,{x,y})=>[Math.min(a[0],x),Math.min(a[1],y),Math.max(a[2],x),Math.max(a[3],y)],[Infinity,Infinity,-Infinity,-Infinity]).map(v=>+v.toFixed(2)) : null;
  return JSON.stringify({ trimPoly: poly ? { n: poly.length, bbox: pb } : null, terrain, ghosts, frames, ghostVisible: (await import('/b-spline-gen/html/core/stl/ghost.js')).ghostState.visible, stl: (P.stlLayers||[]).map(l=>({ name: l.name, pos: l.position, scale: l.scale, unitIn: l.unitIn })) }); })()`;
const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${name}.png`; writeFileSync(f, Buffer.from(s.result.data, 'base64')); console.log('shot', f); };
const view = async () => ev(`(async()=>{ const pv = window.__preview; pv.animateTo?.(Math.PI*0.25, Math.PI*0.32); await new Promise(r=>setTimeout(r,1200)); pv.fitToBoard?.(); await new Promise(r=>setTimeout(r,800)); return 1; })()`);

report.noStl = JSON.parse(await ev(MEASURE)); console.log('noStl', JSON.stringify(report.noStl));
// a dome soup (radius 1 mesh unit, height 1): a smooth relief, so the cut edge reads in a shot
const ADD = (name, px, py, scaleMul) => `(async()=>{ const sp = await import('/b-spline-gen/html/main/stl-panel.js'); const { P } = ${ST};
  const SHAPE = ${JSON.stringify(SHAPE)}; const N = 48, soup = [];
  if (SHAPE === 'box') { const q = (a, b, c, d) => soup.push(...a, ...b, ...c, ...a, ...c, ...d); const P0 = [-1,-1,0], P1 = [1,-1,0], P2 = [1,1,0], P3 = [-1,1,0], T0 = [-1,-1,0.5], T1 = [1,-1,0.5], T2 = [1,1,0.5], T3 = [-1,1,0.5];
    q(P0, P3, P2, P1); q(T0, T1, T2, T3); q(P0, P1, T1, T0); q(P1, P2, T2, T1); q(P2, P3, T3, T2); q(P3, P0, T0, T3); } else { const pt = (i, j) => { const r = i / N, a = j / N * 2 * Math.PI; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(Math.max(0, 1 - r * r))]; };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1); soup.push(...a, ...b, ...c, ...a, ...c, ...d); }
  for (let j = 0; j < N; j++) { const a = pt(N, j), b = pt(N, j + 1); soup.push(0, 0, 0, ...b, ...a); } }
  const rec = sp.addStlFromSoup(new Float32Array(soup), ${JSON.stringify(name)});
  P.stlLayers = P.stlLayers.map((r) => r.id === rec.id ? { ...r, position: { ...r.position, x: ${px}, y: ${py} }, scale: ${scaleMul}, zScale: 1 } : r);
  document.dispatchEvent(new CustomEvent('stlLayersChanged')); (await import('/b-spline-gen/html/main/stl-panel.js')).syncStlPanel?.();
  window.dispatchEvent(new Event('bspline-rebuild'));
  return rec.id; })()`;
if (SHAPE === 'relief') {
  // claude 64 (Fred 2026-12-27): a thin relief with a flat back plate, cropped (capped) -- the ghost's flat sheets
  report.addRelief = await ev(`(async()=>{ const sp = await import('/b-spline-gen/html/main/stl-panel.js'); const { P } = ${ST};
    const nx = 60, ny = 45, sx = 4, sy = 3, soup = [];
    const top = (i, j) => { const x = -sx / 2 + (i / nx) * sx, y = -sy / 2 + (j / ny) * sy; return [x, y, 0.15 + 0.25 * Math.exp(-(x * x + y * y) * 1.5) + 0.05 * Math.sin(5 * x) * Math.cos(4 * y)]; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) soup.push(...top(i, j), ...top(i + 1, j), ...top(i + 1, j + 1), ...top(i, j), ...top(i + 1, j + 1), ...top(i, j + 1));
    const base = (p) => [p[0], p[1], 0];
    const wall = (a, b) => soup.push(...a, ...base(a), ...base(b), ...a, ...base(b), ...b);
    for (let i = 0; i < nx; i++) { wall(top(i + 1, 0), top(i, 0)); wall(top(i, ny), top(i + 1, ny)); }
    for (let j = 0; j < ny; j++) { wall(top(0, j), top(0, j + 1)); wall(top(nx, j + 1), top(nx, j)); }
    for (let k = 0; k < 6; k++) { const y0 = -sy / 2 + k * sy / 6, y1 = y0 + sy / 6; soup.push(-sx / 2, y0, 0, -sx / 2, y1, 0, sx / 2, y1, 0, -sx / 2, y0, 0, sx / 2, y1, 0, sx / 2, y0, 0); } // the flat back: long strips, facing down
    const rec = sp.addStlFromSoup(new Float32Array(soup), 'Relief', { crop: { x: [0.08, 0.92], y: [0.05, 0.95] } });
    P.stlLayers = P.stlLayers.map((r) => r.id === rec.id ? { ...r, scale: 2.2 } : r);
    document.dispatchEvent(new CustomEvent('stlLayersChanged'));
    return JSON.stringify({ id: rec.id, crop: rec.crop, tris: rec.storedTris }); })()`);
  await ev(`(async()=>{ const sp = await import('/b-spline-gen/html/main/stl-panel.js'); sp.setStlField?.('scale', 2.2); return 1; })()`);
  await sleep(2000); await settle();
  report.relief = JSON.parse(await ev(MEASURE)); console.log('relief', JSON.stringify(report.relief.ghosts), report.addRelief);
  await ev(`(async()=>{ const pv = window.__preview; pv.animateTo?.(Math.PI*0.3, Math.PI*0.38); await new Promise(r=>setTimeout(r,1200)); pv.fitToBoard?.(); await new Promise(r=>setTimeout(r,600)); pv._orbit._targetOrb.r *= 0.6; await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  await shot('relief_zoom');
  writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify(report, null, 1));
  ws.close(); try { process.kill(chrome.pid); } catch {} process.exit(0);
}
// across the right edge: centred on the board's right edge, half the board's short side across (the default fit)
const B = report.board;
report.addEdge = await ev(ADD('Edge dome', B.W / 2, 0, 1));
// a rebuild is asked through the app's own path (stl-panel commit); wait for it
await sleep(2000); await settle();
report.edge = JSON.parse(await ev(MEASURE)); console.log('edge', JSON.stringify(report.edge));
await view(); await shot('edge');
report.addBig = await ev(ADD('Big dome', 0, 0, 3));
await sleep(2000); await settle();
report.big = JSON.parse(await ev(MEASURE)); console.log('big', JSON.stringify(report.big));
await view(); await shot('big');
// every visible mesh in the scene with its world box (what the shot shows)
report.scene = JSON.parse(await ev(`(async()=>{ const pv = window.__preview; const out = []; pv._scene.traverse((o) => { if (!o.isMesh || !o.visible || !o.geometry) return; let vis = true; for (let q = o; q; q = q.parent) if (!q.visible) vis = false; if (!vis) return; o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); out.push({ name: o.name || o.type, stlId: o.userData?.stlId || null, opacity: o.material?.opacity, min: [b.min.x, b.min.y, b.min.z].map(v=>+v.toFixed(2)), max: [b.max.x, b.max.y, b.max.z].map(v=>+v.toFixed(2)) }); }); return JSON.stringify(out); })()`));
console.log('scene', JSON.stringify(report.scene));
report.ghostsOff = await ev(`(async()=>{ const g = await import('/b-spline-gen/html/core/stl/ghost.js'); return JSON.stringify(Object.keys(g).filter(k=>/ghost/i.test(k))); })()`);
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify(report, null, 1));
ws.close();
try { process.kill(chrome.pid); } catch {}
process.exit(0);
