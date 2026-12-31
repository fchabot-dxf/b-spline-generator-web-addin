// curve-end-stones, the masonry judge's two checks on frame_2d_curve_ends_on.png (T11 9 x 12, Cornice dentil + Long & short
// 1.5, the 2D editor): (1) the wall showing inside the frame band at the lower inner bends -- measured on main, on this branch
// with Stones at curve ends Off, and On; (2) whether a lower curve-end stone's outer face follows the frame's outer curve.
// Usage: node tools/repro/curve_end_stones_judge.mjs <outdir> <branch http port> <main http port> <cdp port>
// Needs tools/brick-matrix/serve.py serving each checkout's bspline-frame-builder/ on its port.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8977', MP = process.argv[4] || '8978', CDP = Number(process.argv[5] || 9578), PART = 'all';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `curve-end-judge-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1000,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} }); // the Chrome this script started, even on a throw
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 2, ...clip } } : {}) }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const viewport = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 0 });
};
await viewport(1000, 900, false);
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const BP = `await import('/b-spline-gen/html/main/brick-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const tier = (t) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}); if(!b) return 'MISSING'; b.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const frameRegion = async () => { await ev(`(async()=>{ (${BP}).selectBrickRegion('frame'); return 1; })()`); await sleep(900); };
const lay = async () => { await clickEl('brickGenerate', 2500); };

const MEASURE = `(async()=>{
  const ed = window.svgEditor, { P } = ${ST};
  const { frameContext } = await import('/b-spline-gen/html/editor/editor-frame-profile.js');
  const { frameContourSilhouette } = await import('/b-spline-gen/html/editor/contour-from-frame.js');
  const { buildRibbonPrimitives } = await import('/b-spline-gen/html/editor/editor-brick-tool.js');
  const off = P.brickSettings.frameOffset || { on: true, distance: 0 };
  const prims = buildRibbonPrimitives(frameContourSilhouette(frameContext(ed), Number(off.distance) || 0, 0).primitives);
  // the contour, finely: arcs every 0.005 in
  const pts = [];
  for (const pr of prims) {
    if (pr.type === 'line') { pts.push(pr.p0); continue; }
    const n = Math.max(2, Math.ceil(Math.abs(pr.theta2 - pr.theta1) * pr.r / 0.005));
    for (let k = 0; k < n; k++) { const t = pr.theta1 + (pr.theta2 - pr.theta1) * k / n; pts.push({ x: pr.cx + pr.r * Math.cos(t), y: pr.cy + pr.r * Math.sin(t) }); }
  }
  const segD = (p, a, b) => { const dx=b.x-a.x, dy=b.y-a.y, l2=dx*dx+dy*dy||1, t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l2)); return Math.hypot(a.x+dx*t-p.x, a.y+dy*t-p.y); };
  const dC = (p) => { let m = Infinity; for (let i = 0; i < pts.length; i++) { const d = segD(p, pts[i], pts[(i+1)%pts.length]); if (d < m) m = d; } return m; };
  const inPoly = (x, y, Q) => { let c = false; for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) { const a = Q[i], b = Q[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
  // curve ends: a line meeting an arc smoothly (tangents within 20 deg)
  const tan = (pr, end) => pr.type === 'line' ? (() => { const dx=pr.p1.x-pr.p0.x, dy=pr.p1.y-pr.p0.y, l=Math.hypot(dx,dy)||1; return { x: dx/l, y: dy/l }; })()
    : (() => { const th = end ? pr.theta2 : pr.theta1, sg = Math.sign(pr.theta2 - pr.theta1) || 1; return { x: -Math.sin(th)*sg, y: Math.cos(th)*sg }; })();
  const endOf = (pr, e) => pr.type === 'line' ? (e ? pr.p1 : pr.p0) : { x: pr.cx + pr.r*Math.cos(e ? pr.theta2 : pr.theta1), y: pr.cy + pr.r*Math.sin(e ? pr.theta2 : pr.theta1) };
  const ends = [];
  prims.forEach((a, k) => { const b = prims[(k+1)%prims.length]; if ((a.type === 'arc') === (b.type === 'arc')) return; const ta = tan(a, true), tb = tan(b, false);
    if (Math.acos(Math.max(-1, Math.min(1, ta.x*tb.x + ta.y*tb.y))) * 180 / Math.PI <= 20) ends.push(endOf(a, true)); });
  const parse = (el) => el.getAttribute('points').trim().split(/\\s+/).map((s) => { const [x, y] = s.split(',').map(Number); return { x, y }; });
  const frame = [...document.querySelectorAll('[data-brick="frame"]')].map((el) => ({ id: el.getAttribute('data-brick-id'), poly: parse(el) }));
  const wall = [...document.querySelectorAll('[data-brick="wall"]')].map((el) => parse(el));
  const ce = frame.filter((b) => /curve-end/.test(b.id));
  const plain = frame.filter((b) => !/quoin|curve-end|block-/.test(b.id));
  const stack = Math.max(...plain.flatMap((b) => b.poly.map(dC)));
  const W = ed._mW, H = ed._mH, out = { stackIn: +stack.toFixed(3), ends: ends.map((p) => [+p.x.toFixed(3), +p.y.toFixed(3)]), bends: [] };
  for (const e of ends.filter((p) => p.y > H / 2)) {
    // (1) a 1.6 in box round the curve end, every 0.01 in: inside the outer contour AND within the band's depth --
    // covered by a frame piece, by a wall piece, or bare
    let fr = 0, wl = 0, bare = 0, wallPts = [], barePts = []; const st = 0.01, cell = st * st;
    for (let x = e.x - 0.8; x <= e.x + 0.8; x += st) for (let y = e.y - 0.8; y <= e.y + 0.8; y += st) {
      if (!inPoly(x, y, pts)) continue;
      const d = dC({ x, y }); if (d > stack) continue;
      if (frame.some((b) => inPoly(x, y, b.poly))) fr++;
      else if (wall.some((q) => inPoly(x, y, q))) { wl++; wallPts.push([x, y, d]); }
      else { bare++; barePts.push([x, y, d]); }
    }
    // the wall inside the band, past the joint zone (deeper than 0.1 in from the band's inner edge = clearly in the band)
    const deepWall = wallPts.filter(([, , d]) => d < stack - 0.1).length;
    const deepBare = barePts.filter(([, , d]) => d < stack - 0.1).length;
    // the bare spots as blobs (8-neighbour on the 0.01 in grid): a joint is a thin line, a hole is a blob -- the largest blob,
    // its area and its widest reach (the diameter of the biggest disc of bare grid cells: how wide the hole is, not how long)
    const key = (x, y) => Math.round(x / st) + ',' + Math.round(y / st), bareSet = new Map(barePts.map((q) => [key(q[0], q[1]), q]));
    const seen = new Set(), blobs = [];
    for (const [k0] of bareSet) { if (seen.has(k0)) continue; const stack2 = [k0], cells = []; seen.add(k0);
      while (stack2.length) { const k = stack2.pop(); cells.push(k); const [i, j] = k.split(',').map(Number);
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const n = (i + di) + ',' + (j + dj); if (bareSet.has(n) && !seen.has(n)) { seen.add(n); stack2.push(n); } } }
      blobs.push(cells); }
    // a blob's width: the largest r such that some cell has every cell within r inside the blob (grid erosion count)
    const widthOf = (cells) => { let cur = new Set(cells), r = 0; while (cur.size) { const nxt = new Set(); for (const k of cur) { const [i, j] = k.split(',').map(Number); let ok = true; for (let di = -1; di <= 1 && ok; di++) for (let dj = -1; dj <= 1; dj++) if (!cur.has((i + di) + ',' + (j + dj))) { ok = false; break; } if (ok) nxt.add(k); } if (!nxt.size) break; cur = nxt; r++; } return (2 * r + 1) * st; };
    const big = blobs.map((c) => ({ c, w: widthOf(c) })).sort((x, y) => y.w - x.w || y.c.length - x.c.length)[0];
    const cen = big ? big.c.map((k) => k.split(',').map(Number)).reduce((m, [i, j], _, A) => [m[0] + i * st / A.length, m[1] + j * st / A.length], [0, 0]) : null;
    const b = { at: [+e.x.toFixed(3), +e.y.toFixed(3)], widestBareBlob: big ? { sqIn: +(big.c.length * cell).toFixed(3), widthIn: +big.w.toFixed(2), at: cen.map((v) => +v.toFixed(2)) } : null, bandSqIn: +((fr + wl + bare) * cell).toFixed(3), wallInBandSqIn: +(wl * cell).toFixed(3), bareSqIn: +(bare * cell).toFixed(3),
      wallDeepInBandSqIn: +(deepWall * cell).toFixed(3), bareDeepSqIn: +(deepBare * cell).toFixed(3),
      wallPtsCentroid: wallPts.length ? [+(wallPts.reduce((s, p) => s + p[0], 0) / wallPts.length).toFixed(2), +(wallPts.reduce((s, p) => s + p[1], 0) / wallPts.length).toFixed(2)] : null };
    // (2) the curve-end stone at this end: its outer face -- vertices within 0.02 in of the contour -- and how far that face
    // (each edge sampled 20x) strays from the true contour
    const st2 = ce.find((s) => s.poly.some((v) => Math.hypot(v.x - e.x, v.y - e.y) < 0.6));
    if (st2) {
      const P2 = st2.poly, onEdge = P2.map((v) => dC(v) < 0.02);
      let worst = 0, n = 0;
      P2.forEach((a, i) => { const c = P2[(i+1)%P2.length]; if (!onEdge[i] || !onEdge[(i+1)%P2.length]) return; n++; for (let k = 1; k < 20; k++) { const q = { x: a.x + (c.x-a.x)*k/20, y: a.y + (c.y-a.y)*k/20 }; worst = Math.max(worst, dC(q)); } });
      b.stone = { id: st2.id, vertices: P2.length, outerVertices: onEdge.filter(Boolean).length, outerEdges: n, outerFaceMaxOffContourIn: +worst.toFixed(4) };
    }
    out.bends.push(b);
  }
  return JSON.stringify(out);
})()`;
const screenBox = (x0, y0, x1, y1) => ev(`(()=>{ const el=document.querySelector('[data-brick="frame"]'); const m=el.getScreenCTM(); const pt=(x,y)=>({ x: m.a*x+m.c*y+m.e, y: m.b*x+m.d*y+m.f }); const a=pt(${x0},${y0}), b=pt(${x1},${y1}); return JSON.stringify({ x: Math.min(a.x,b.x), y: Math.min(a.y,b.y), width: Math.abs(b.x-a.x), height: Math.abs(b.y-a.y) }); })()`);
const facts = {};
const runVariant = async (name, port, curve) => {
  const url = `http://127.0.0.1:${port}/b-spline-gen/html/bspline_gen_palette.html`;
  await viewport(1000, 900, false);
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${port}`, storageTypes: 'all' });
  await send('Page.navigate', { url }); await sleep(1500); await booted();
  await tier('full');
  await setValue('widthIn', 9, 'change', 1500); await setValue('heightIn', 12, 'change', 1500);
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
  await setValue('editorFrameTemplate', 'template_11', 'change', 2500);
  await frameRegion();
  await ev(`(async()=>{ const B=${BP}; B.setFrameBandPreset('dentil_cornice'); await new Promise(r=>setTimeout(r,1500)); B.setFrameQuoin(${JSON.stringify({ type: 'long_short', size: 1.5, ...(curve ? { curveEnds: 'on' } : {}) })}); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  await lay();
  // deselect (no selection glow over the frame) and blur
  await ev(`(async()=>{ document.activeElement?.blur?.(); try { window.svgEditor?.clearSelection?.(); window.svgEditor?._clearSelection?.(); } catch {} document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await new Promise(r=>setTimeout(r,600)); return 1; })()`);
  facts[name] = { quoin: await ev(`(async()=>JSON.stringify((${ST}).P.brickSettings.frameQuoin))()`), ...JSON.parse(await ev(MEASURE)) };
  // what is drawn at the crescent the judge saw (board 0.96, 9.51 -- the lower-left inner bend): every element under it, top first
  facts[name].underCrescent = JSON.parse(await ev(`(()=>{ const el=document.querySelector('[data-brick="frame"]'); const m=el.getScreenCTM(); const x=m.a*0.96+m.c*9.51+m.e, y=m.b*0.96+m.d*9.51+m.f;
    return JSON.stringify(document.elementsFromPoint(x, y).slice(0, 6).map((n) => ({ tag: n.tagName, brick: n.getAttribute('data-brick'), id: n.getAttribute('data-brick-id'), role: n.getAttribute('data-brick-role'), lift: n.getAttribute('data-brick-height-offset'), cls: (n.getAttribute('class') || '').slice(0, 40), fill: n.getAttribute('fill'), op: n.getAttribute('fill-opacity') || n.getAttribute('opacity') }))); })()`));
  // the roles of the frame pieces (colour-roles.js: motif = raised / recessed, field = flush) -- how many of each
  facts[name].frameRoles = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('[data-brick="frame"]')].reduce((m, n) => { const r = n.getAttribute('data-brick-role'); m[r] = (m[r] || 0) + 1; return m; }, {}))`));
  const L = facts[name].bends.find((b) => b.at[0] < 4.5);
  if (L) await shot(`judge_${name}_lower_left`, JSON.parse(await screenBox(L.at[0] - 0.4, L.at[1] - 1.0, L.at[0] + 1.6, L.at[1] + 1.0)));
  console.log(name, JSON.stringify(facts[name]));
};
await runVariant('main_off', MP, false);
await runVariant('branch_off', HP, false);
await runVariant('branch_on', HP, true);
writeFileSync(`${OUT}/judge-facts.json`, JSON.stringify({ facts, errors }, null, 2));
ws.close(); chrome.kill(); process.exit(0);
