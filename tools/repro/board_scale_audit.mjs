// Board size "Scale to fit" AUDIT (Fred 2026-12-30: "Verify that the scale after resizing boards works correctly, in detail").
// Measures, never fixes. A real board built through the app's own controls, then the real STOCK DIMENSIONS inputs (typed keys),
// the main Undo, a save + reload; every number read back from the app's own state (P, the laid pieces in the editor, lastResult).
// Usage: node tools/repro/board_scale_audit.mjs <outdir> <http port> <cdp port> <board fred|t11> [cases a,b,c,keep,reload,editor]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Headless; kills only the Chrome it started.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8971', CDP = Number(process.argv[4] || 9571);
const BOARD = process.argv[5] || 'fred';
const CASES = (process.argv[6] || 'keep,a,b,c,reload,editor').split(',');
const SHOTS = !process.env.NO_SHOTS;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `board-scale-audit-chrome-${CDP}`);
rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1400,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'],
  { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const killChrome = () => { try { spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} };
process.on('exit', killChrome);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})(); window.__uiTierDefault = "full";` });
let VW = 1400, VH = 900;
const viewport = async (w, h) => { VW = w; VH = h; const phone = w < 600;
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: phone });
  await send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: phone ? 5 : 0 }); await sleep(1200); };
await viewport(1400, 900);

// ── the page side: one module (data: URL), every reader the app's own ────────────────────────────────────────────────
const PAGE = String.raw`const H = location.origin + '/b-spline-gen/html';
const imp = (p) => import(H + '/' + p);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fnv = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36); };

function starD(cx, cy, R, r) {
  const p = [];
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, q = k % 2 ? r : R; p.push((cx + q * Math.cos(a)).toFixed(4) + ' ' + (cy + q * Math.sin(a)).toFixed(4)); }
  return 'M ' + p.join(' L ') + ' Z';
}
const polyOf = (n) => (n.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean).map((t) => { const [x, y] = t.split(',').map(Number); return { x, y }; });
const area = (pg) => { let a = 0; for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) a += (pg[j].x + pg[i].x) * (pg[j].y - pg[i].y); return Math.abs(a / 2); };
const centroid = (pg) => ({ x: pg.reduce((s, p) => s + p.x, 0) / pg.length, y: pg.reduce((s, p) => s + p.y, 0) / pg.length });
const bbox = (pg) => { const xs = pg.map((p) => p.x), ys = pg.map((p) => p.y); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };

/** Every laid piece (editor DOM): kind, arch part, band, quoin look, top axis, polygon. */
export function pieces() {
  const ed = window.svgEditor; if (!ed || !ed._sketchLayer) return [];
  return [...ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick]')].filter((n) => n.getAttribute('points')).map((n) => ({
    kind: n.getAttribute('data-brick'), part: n.getAttribute('data-brick-arch') || null, band: n.getAttribute('data-brick-band'),
    quoin: n.getAttribute('data-brick-quoin-look'), axis: n.getAttribute('data-brick-top-axis'), poly: polyOf(n),
  }));
}
/** The board's saved drawing (P.editorSvg): the user paths (no brick attribute) and its viewBox. */
async function savedDrawing() {
  const { P } = await imp('core/state.js');
  const doc = new DOMParser().parseFromString(P.editorSvg || '<svg/>', 'image/svg+xml');
  const user = [...doc.querySelectorAll('path')].filter((el) => ![...el.attributes].some((a) => a.name.startsWith('data-brick') || a.name.startsWith('data-grout')) && el.getAttribute('data-layer'));
  return { viewBox: doc.documentElement.getAttribute('viewBox'), user: user.map((el) => ({ d: el.getAttribute('d'), t: el.getAttribute('transform'), layer: el.getAttribute('data-layer') })),
    nGen: doc.querySelectorAll('[data-brick-gen="1"]').length };
}
/** The live editor's drawing (what the 2D shows). */
function liveDrawing() {
  const ed = window.svgEditor; if (!ed || !ed._sketchLayer) return null;
  const n = ed._sketchLayer.node;
  const user = [...n.querySelectorAll('path')].filter((el) => ![...el.attributes].some((a) => a.name.startsWith('data-brick') || a.name.startsWith('data-grout')) && el.getAttribute('data-layer'));
  const root = n.ownerSVGElement;
  return { viewBox: root && root.getAttribute('viewBox'), user: user.map((el) => ({ d: el.getAttribute('d'), t: el.getAttribute('transform') })) };
}
const nums = (d) => (String(d).match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || []).map(Number);
const pathPts = (d) => { const v = nums(d), out = []; for (let i = 0; i + 1 < v.length; i += 2) out.push({ x: v[i], y: v[i + 1] }); return out; };

/** The 3D surface height at an editor point (x right, y down from the top-left), through lastResult's grid. */
async function heightAt(x, y) {
  const st = await imp('core/state.js');
  const h = st.lastResult && st.lastResult.heights; if (!h) return null;
  const nx = st.lastNx, nz = st.lastNz, W = +st.P.widthIn, Hh = +st.P.heightIn;
  const i = Math.round((x / W) * (nx - 1));
  const jDown = Math.round((y / Hh) * (nz - 1)), jUp = Math.round(((Hh - y) / Hh) * (nz - 1));
  return { up: h[jUp * nx + i], down: h[jDown * nx + i], nx, nz };
}

/** Everything the report needs at one moment. */
export async function measure(tag) {
  const st = await imp('core/state.js');
  const { P } = st;
  const pcs = pieces();
  const byKind = {};
  for (const p of pcs) (byKind[p.kind] = byKind[p.kind] || []).push(p);
  const kinds = {};
  for (const [k, list] of Object.entries(byKind)) {
    const areas = list.map((p) => area(p.poly)).sort((a, b) => a - b);
    const med = areas[Math.floor(areas.length / 2)] || 0;
    kinds[k] = { n: list.length, minArea: areas[0], medArea: med, slivers: areas.filter((a) => a < 0.15 * med).length,
      parts: list.reduce((o, p) => { if (p.part) o[p.part] = (o[p.part] || 0) + 1; return o; }, {}),
      quoins: list.filter((p) => p.quoin).length };
  }
  const W = +P.widthIn, Hh = +P.heightIn;
  const off = pcs.filter((p) => p.poly.some((q) => q.x < -1e-3 || q.y < -1e-3 || q.x > W + 1e-3 || q.y > Hh + 1e-3)).length;
  const keystones = pcs.filter((p) => p.part === 'keystone').map((p) => bbox(p.poly));
  const quoins = pcs.filter((p) => p.quoin).map((p) => { const b = bbox(p.poly); return { w: b.x1 - b.x0, h: b.y1 - b.y0, look: p.quoin }; });
  // turned-unit tops: is each piece's top axis still its own (the axis point inside the piece's box, grown by 25 %)
  const axisOff = pcs.filter((p) => p.axis).filter((p) => { const t = p.axis.trim().split(/\s+/); const b = bbox(p.poly), gx = (b.x1 - b.x0) * 0.25 + 0.05, gy = (b.y1 - b.y0) * 0.25 + 0.05;
    const x = +t[1], y = +t[2]; return t[0] === 'L' && !(x >= b.x0 - gx && x <= b.x1 + gx && y >= b.y0 - gy && y <= b.y1 + gy); }).length;
  const saved = await savedDrawing();
  const live = liveDrawing();
  const starSaved = saved.user.length ? pathPts(saved.user[0].d) : [];
  const starC = starSaved.length ? centroid(starSaved.slice(0, 10)) : null;
  const starR = starSaved.length && starC ? Math.max(...starSaved.slice(0, 10).map((q) => Math.hypot(q.x - starC.x, q.y - starC.y))) : null;
  const pd = st.preDelta; let sculpt = null;
  if (pd && st.lastNx) { let k = 0; for (let i = 1; i < pd.length; i++) if (Math.abs(pd[i]) > Math.abs(pd[k])) k = i;
    const nx = st.lastNx, nz = st.lastNz, fx = (k % nx) / (nx - 1), fy = Math.floor(k / nx) / (nz - 1);
    let n = 0; for (let i = 0; i < pd.length; i++) if (Math.abs(pd[i]) > 0.5 * Math.abs(pd[k])) n++;
    sculpt = { peak: pd[k], fx: +fx.toFixed(4), fy: +fy.toFixed(4), xc: +((fx - 0.5) * +P.widthIn).toFixed(4), yc: +((fy - 0.5) * +P.heightIn).toFixed(4), halfAreaIn2: +(n * (+P.widthIn / (nx - 1)) * (+P.heightIn / (nz - 1))).toFixed(4), len: pd.length }; }
  const hist = (await imp('core/history.js')).globalHistoryLog.map((s) => s.label);
  const persist = JSON.stringify(st.persistableP(P));
  const grid = (await imp('core/grid-codec.js')).encodeGrid;
  const exceptKeys = (keys) => { const o = { ...st.persistableP(P) }; for (const k of keys) delete o[k]; return fnv(JSON.stringify(o)); };
  const h = st.lastResult && st.lastResult.heights;
  let hmax = -Infinity, hmin = Infinity; if (h) for (let i = 0; i < h.length; i++) { if (h[i] > hmax) hmax = h[i]; if (h[i] < hmin) hmin = h[i]; }
  const tool = (await imp('editor/editor-brick-tool.js'));
  let roster = null;
  try { const m = (P.editorSvg || '').match(/data-editor-layers="([^"]*)"/); if (m) roster = (await imp('editor/layers-attr.js')).decodeLayersAttr(m[1]).map((l) => ({ id: l.id, name: l.name, brickKind: l.brickKind || null, depth: l.depth, tx: l.tx, ty: l.ty, edgeFilletRadius: l.edgeFilletRadius })); } catch (e) { roster = String(e); }
  const spines = (() => { const doc = new DOMParser().parseFromString(P.editorSvg || '<svg/>', 'image/svg+xml'); return [...doc.querySelectorAll('[data-brick-record]')].map((n) => ({ rec: n.getAttribute('data-brick-record'), d: (n.getAttribute('d') || '').slice(0, 80), settings: (() => { try { const v = JSON.parse(n.getAttribute('data-brick-settings') || 'null'); return v && { brickLengthIn: v.brickLengthIn, grout: v.grout && v.grout.widthIn }; } catch { return null; } })() })); })();
  const bs = P.brickSettings;
  return JSON.stringify({ tag, board: [W, Hh], ref: P.boardScaleRef, mode: P.boardResizeMode, carveZ: P.carveZ, spacing: P.spacing,
    frame: P.frame && { templateId: P.frame.templateId, params: P.frame.params, panelLip: P.frame.panelLip, frameBottomZ: P.frame.frameBottomZ },
    sizes: Object.fromEntries(['wall', 'frame', 'brush'].map((k) => [k, { size: tool.elementSize(bs, k), joint: tool.elementGroutWidth(bs, k), depth: tool.elementGroutDepth(bs, k), shoulder: tool.elementEdgeRadius(bs, k) }])),
    reliefIn: bs.reliefIn, topRoundIn: bs.topRoundIn, rimWidthIn: P.rimWidthIn, presetScale: bs.presetScale ?? null, stampEdgeFilletRadius: P.stampEdgeFilletRadius,
    frameQuoin: bs.frameQuoin, frameBandPreset: bs.frameBandPreset, frameBandAccents: bs.frameBandAccents, heights: bs.heights, removals: bs.removals,
    sculpt, roster, spines, kinds, off, keystones, quoins, axisOff, nPieces: pcs.length,
    star: { c: starC, R: starR, saved: saved.user[0] || null, live: live && live.user[0] || null, savedViewBox: saved.viewBox, liveViewBox: live && live.viewBox, nUserSaved: saved.user.length, nUserLive: live ? live.user.length : null },
    heightsStar: starC ? await heightAt(starC.x, starC.y) : null, heightsCtl: starC ? await heightAt(starC.x + (starR || 1) * 1.6, starC.y) : null,
    grid: [st.lastNx, st.lastNz], hmin, hmax, gen: st.lastResultGeneration,
    hash: { P: fnv(persist), Pexcept: exceptKeys(['widthIn', 'heightIn', 'boardScaleRef', 'boardResizeMode']), PexceptSvg: exceptKeys(['widthIn', 'heightIn', 'boardScaleRef', 'boardResizeMode', 'editorSvg']),
      editorSvg: fnv(P.editorSvg || ''), brickSettings: fnv(JSON.stringify(P.brickSettings)), frame: fnv(JSON.stringify(P.frame)),
      pre: fnv(grid(st.preDelta) || ''), heights: h ? fnv(Array.from(h, (v) => Math.round(v * 1e5)).join(',')) : null,
      layout: fnv(JSON.stringify(pcs.map((p) => [p.kind, p.part, p.poly.map((q) => [+q.x.toFixed(4), +q.y.toFixed(4)])]))) },
    perKey: Object.fromEntries(Object.entries(st.persistableP(P)).map(([k, v]) => [k, fnv(JSON.stringify(v) || 'u')])),
    history: hist.slice(-6), historyLen: hist.length });
}
/** The pieces as plain data (node-side layout comparison). */
export async function piecesJSON(src = 'live') {
  if (src === 'live') return JSON.stringify(pieces().map((p) => ({ k: p.kind, part: p.part, band: p.band, poly: p.poly })));
  const { P } = await imp('core/state.js');
  const doc = new DOMParser().parseFromString(P.editorSvg || '<svg/>', 'image/svg+xml');
  return JSON.stringify([...doc.querySelectorAll('[data-brick-gen="1"][data-brick]')].filter((n) => n.getAttribute('points')).map((n) => ({ k: n.getAttribute('data-brick'), part: n.getAttribute('data-brick-arch') || null, band: n.getAttribute('data-brick-band'), poly: polyOf(n) })));
}
/** P itself (the single-edit truth is computed from it). */
export async function persistJSON() { const st = await imp('core/state.js'); return JSON.stringify(st.persistableP(st.P)); }

/** The single-edit truth: the board content from 'p0' scaled ONCE through the app's own scaler to 'to'. */
export async function singleEditTruth(p0json, to) {
  const B = await imp('core/board-scale.js'), T = await imp('editor/editor-brick-tool.js');
  const p0 = JSON.parse(p0json), from = { w: +p0.widthIn, h: +p0.heightIn };
  const s = Math.min(to.w / from.w, to.h / from.h);
  const out = B.scaleBoardContent(p0, B.boardScaleContext(s, from, to), { elementSize: T.elementSize, elementGroutWidth: T.elementGroutWidth, elementEdgeRadius: T.elementEdgeRadius });
  const { P } = await imp('core/state.js');
  const cmp = {};
  for (const k of Object.keys(out)) { if (k === 'editorSvg') continue; cmp[k] = JSON.stringify(out[k]) === JSON.stringify(P[k]); }
  // the frame record is normalised on write: compare its numbers
  // which brickSettings fields differ between the single edit and what the app holds now
  const brickDiff = {};
  const a = out.brickSettings || {}, b = P.brickSettings || {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const ja = JSON.stringify(a[k]), jb = JSON.stringify(b[k]);
    if (ja !== jb) brickDiff[k] = { single: (ja || 'undefined').slice(0, 400), app: (jb || 'undefined').slice(0, 400) };
  }
  return JSON.stringify({ s, cmp, brickDiff, frameTruth: out.frame && out.frame.params, frameNow: P.frame && P.frame.params });
}

/** Fred's board shape, through the app's own add paths and panel setters. */
export async function build(cfg) {
  const out = {};
  const S = await imp('main/layer-stack.js'), BP = await imp('main/brick-panel.js');
  const st = await imp('core/state.js');
  out.brick = await S.addStackFeature('brick'); await sleep(3500);
  const tpl = document.getElementById('editorFrameTemplate');
  if (tpl) { tpl.value = cfg.template; tpl.dispatchEvent(new Event('change')); await sleep(3000); }
  out.template = st.P.frame && st.P.frame.templateId;
  BP.selectBrickRegion('frame'); await sleep(900);
  BP.setFrameBandPreset(cfg.preset); await sleep(1500);
  BP.setFrameQuoin(cfg.quoin); await sleep(1500);
  document.getElementById('brickGenerate')?.click(); await sleep(4000);
  BP.selectBrickRegion('wall'); await sleep(900);
  document.getElementById('brickGenerate')?.click(); await sleep(4000);
  out.preset = st.P.brickSettings.frameBandPreset; out.quoin = st.P.brickSettings.frameQuoin;
  return JSON.stringify(out);
}
/** The Vector layer's star (a carve), drawn on the Vector feature's own layer. */
export async function addStar(cx, cy, R) {
  const S = await imp('main/layer-stack.js');
  await S.addStackFeature('draw'); await sleep(2500);
  const ed = window.svgEditor, L = await imp('editor/layers.js');
  const layerId = L.getActiveLayer(ed);
  const el = ed._sketchLayer.path(starD(cx, cy, R, R * 0.42)).fill('#000000').stroke({ color: 'none', width: 0 });
  el.attr('data-layer', layerId);
  ed.pushState(); ed._notifyChange('commit'); await sleep(2500);
  return JSON.stringify({ layerId, name: (ed._layers.find((l) => String(l.id) === String(layerId)) || {}).name });
}
/** Records on the bricks: a band accent click, a height record and a removal, each on a real laid piece's centroid. */
export async function addRecords() {
  const st = await imp('core/state.js'), BP = await imp('main/brick-panel.js');
  const pcs = pieces();
  const band0 = pcs.filter((p) => p.kind === 'frame' && (p.part === 'side' || !p.part) && !p.quoin);
  const wall = pcs.filter((p) => p.kind === 'wall').sort((a, b) => area(b.poly) - area(a.poly));
  const pick = band0[Math.floor(band0.length / 3)], w1 = wall[2], w2 = wall[5];
  const c = (p) => { const q = centroid(p.poly); return { x: +q.x.toFixed(4), y: +q.y.toFixed(4) }; };
  const bs = st.P.brickSettings;
  if (pick) bs.frameBandAccents = [{ preset: 'custom', clicks: [c(pick)] }];
  if (w1) bs.heights = [{ id: 'audit-h1', level: 0.05, pick: 'points', points: [c(w1)] }];
  if (w2) bs.removals = [{ id: 'audit-r1', kind: 'wall', pick: 'points', points: [c(w2)] }];
  BP.commitBrickSetting('generate'); await sleep(4000);
  return JSON.stringify({ accent: pick && c(pick), height: w1 && c(w1), removal: w2 && c(w2) });
}
/** A sculpt bump (Sculpt Top's delta grid, core/state.js preDelta) at board fractions (fx, fy), then a rebuild. */
export async function addSculptBump(fx, fy, rIn, hIn) {
  const st = await imp('core/state.js');
  const nx = st.lastNx, nz = st.lastNz, W = +st.P.widthIn, Hh = +st.P.heightIn;
  const d = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const dx = (i / (nx - 1) - fx) * W, dy = (j / (nz - 1) - fy) * Hh; d[j * nx + i] = hIn * Math.exp(-(dx * dx + dy * dy) / (rIn * rIn)); }
  st.setPreDelta(d);
  if (!st.postDelta || st.postDelta.length !== d.length) st.setPostDelta(new Float32Array(d.length));
  (await imp('main/param-manager.js')).applyParam('carveZ', st.P.carveZ);
  await sleep(3000);
  return JSON.stringify({ nx, nz });
}
/** Keep the board's drawing now (the undo reference) / where today's drawing first differs from it. */
export async function keepSvg() { const { P } = await imp('core/state.js'); window.__bsaSvg0 = P.editorSvg; return JSON.stringify({ len: (P.editorSvg || '').length }); }
export async function svgDiff() {
  const { P } = await imp('core/state.js'); const a = window.__bsaSvg0 || '', b = P.editorSvg || '';
  if (a === b) return JSON.stringify({ same: true });
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let ja = a.length - 1, jb = b.length - 1; while (ja > i && jb > i && a[ja] === b[jb]) { ja--; jb--; }
  return JSON.stringify({ same: false, lenBefore: a.length, lenNow: b.length, at: i, before: a.slice(Math.max(0, i - 80), Math.min(ja + 1, i + 260)), now: b.slice(Math.max(0, i - 80), Math.min(jb + 1, i + 260)) });
}
/** Which laid piece of 'kind' holds board point q (index into that kind's list), and that piece's box. */
export function pieceAt(kind, x, y, band) {
  const pip = (px, py, pg) => { let o = false; for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) { const a = pg[i], b = pg[j]; if ((a.y > py) !== (b.y > py) && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) o = !o; } return o; };
  const list = pieces().filter((p) => p.kind === kind && (band == null || p.band === String(band)));
  const k = list.findIndex((p) => pip(x, y, p.poly));
  return JSON.stringify(k < 0 ? null : { k, box: bbox(list[k].poly), c: centroid(list[k].poly) });
}
`;
const PAGE_URL = 'data:text/javascript;base64,' + Buffer.from(PAGE).toString('base64');
const PG = `(await import(${JSON.stringify(PAGE_URL)}))`;
const call = async (fn, ...args) => { const v = await ev(`(async()=>${PG}.${fn}(${args.map((a) => JSON.stringify(a)).join(',')}))()`); try { return JSON.parse(v); } catch { return v; } };
const ST = `(await import('/b-spline-gen/html/core/state.js'))`;
const gen = () => ev(`(async()=>${ST}.lastResultGeneration)()`);
const idle = () => ev(`(async()=>{ const m=await import('/b-spline-gen/html/core/engine/rebuild.js'); if (typeof m.whenRebuildIdle!=='function') return true; return await Promise.race([m.whenRebuildIdle().then(()=>true), new Promise(r=>setTimeout(()=>r(false),0))]) && (document.getElementById('loading-stage')?.hidden ?? true); })()`);
const settle = async () => { for (let i = 0; i < 150; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0 && await idle()) return; } console.log('settle: timed out'); };
const booted = async () => { for (let i = 0; i < 120 && !(await ev(`(async()=>{ try { return ${ST}.bootRestore.complete && !!window.__preview?._mesh; } catch { return false; } })()`)); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
const setValue = async (elId, v, event = 'change', wait = 1500) => ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return e.value; })()`);
const editorOpen = () => ev(`getComputedStyle(document.getElementById('svgEditorModal')).display !== 'none'`);
const to2d = async () => { await clickEl('viewMode_2d', 3000); for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000); await sleep(1500); };
const to3d = async () => { if (await editorOpen()) await clickEl('editorApply', 3000); await clickEl('viewMode_3d', 3000); await settle(); };
const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${BOARD}_${VW}_${name}.png`; writeFileSync(f, Buffer.from(s.result.data, 'base64')); console.log('shot', f); return f; };
const label = (text, colour = '#0a84ff') => ev(`(()=>{ document.querySelectorAll('.bsa-label').forEach(n=>n.remove()); const d=document.createElement('div'); d.className='bsa-label'; d.textContent=${JSON.stringify(text)}; d.style.cssText='position:fixed;z-index:100000;left:6px;top:6px;background:${colour};color:#fff;font:700 13px system-ui;padding:4px 8px;border-radius:5px;pointer-events:none'; document.body.appendChild(d); return 1; })()`);
const topView = () => ev(`(async()=>{ window.__preview.animateTo(0, 0.001); await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
const phoneNow = () => VW < 600;
const tap = async (sel) => {
  const r = JSON.parse(await ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; e.scrollIntoView({block:'center'}); const q=e.getBoundingClientRect(); return JSON.stringify({x:q.left+q.width/2,y:q.top+q.height/2,w:q.width,h:q.height}); })()`));
  if (!r) return null;
  if (phoneNow()) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 }); }
  await sleep(600); return r;
};
const openBoardBranch = () => ev(`(async()=>{ const vis=(e)=>!!e && e.getClientRects().length>0 && getComputedStyle(e).display!=='none';
  if (!vis(document.querySelector('.panel-stock .cad-paired-steppers'))) document.getElementById('sidebarTab_board')?.click();
  await new Promise(r=>setTimeout(r,600));
  const body=document.querySelector('.panel-stock .panel-body'); if (body && !vis(body)) document.querySelector('.panel-stock .panel-header')?.click();
  await new Promise(r=>setTimeout(r,600)); document.querySelector('.panel-stock')?.scrollIntoView({block:'start'}); await new Promise(r=>setTimeout(r,400));
  return vis(document.querySelector('#boardResizeModeGroup')); })()`);
const typeInto = async (elId, text) => {
  await openBoardBranch();
  await tap(`#${elId}`);
  await ev(`(()=>{ const e=document.getElementById(${JSON.stringify(elId)}); e.focus(); e.select(); return 1; })()`);
  await send('Input.insertText', { text: String(text) });
  await sleep(300);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await ev(`(()=>{ document.getElementById(${JSON.stringify(elId)}).blur(); return 1; })()`);
  await sleep(2500); await settle();
};
const pickMode = async (mode) => { await openBoardBranch(); await tap(`#boardResizeModeGroup [data-value="${mode}"]`); await sleep(800); return ev(`(async()=>${ST}.P.boardResizeMode)()`); };
const undo = async () => { if (await editorOpen()) await to3d(); await clickEl('btnGlobalUndo', 3000); await sleep(2500); await settle(); };
const views = async (prefix, text, colour) => {
  if (!SHOTS) return [];
  const files = [];
  for (const [w, h] of [[1400, 900], [390, 844]]) {
    await viewport(w, h);
    await to2d(); await ev(`(async()=>{ (await import('/b-spline-gen/html/main/brick-panel.js')).selectBrickRegion(null); return 1; })()`); await sleep(1200);
    await label(`${text} · 2D`, colour); files.push(await shot(`${prefix}_2d`));
    await to3d(); await topView(); await label(`${text} · 3D top`, colour); files.push(await shot(`${prefix}_3d`));
  }
  await viewport(1400, 900);
  return files;
};

// ── the layout comparison (node side): the pieces after vs the pieces before mapped through the scale ───────────────
const area = (pg) => { let a = 0; for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) a += (pg[j].x + pg[i].x) * (pg[j].y - pg[i].y); return Math.abs(a / 2); };
const cen = (pg) => ({ x: pg.reduce((s, p) => s + p.x, 0) / pg.length, y: pg.reduce((s, p) => s + p.y, 0) / pg.length });
function compareLayouts(before, after, s, from, to) {
  const e = to.w / 2 - s * from.w / 2, f = to.h / 2 - s * from.h / 2;
  const out = {};
  for (const k of [...new Set([...before.map((p) => p.k), ...after.map((p) => p.k)])]) {
    const B = before.filter((p) => p.k === k).map((p) => { const c = cen(p.poly); return { c: { x: c.x * s + e, y: c.y * s + f }, a: area(p.poly) * s * s, part: p.part, used: false }; });
    const A = after.filter((p) => p.k === k).map((p) => ({ c: cen(p.poly), a: area(p.poly), part: p.part }));
    let matched = 0, worstD = 0; const unmatched = [];
    for (const p of A) {
      let best = null, bd = Infinity;
      for (const q of B) { if (q.used) continue; const d = Math.hypot(q.c.x - p.c.x, q.c.y - p.c.y); if (d < bd) { bd = d; best = q; } }
      if (best && bd < 0.01 * Math.max(s, 0.5) && Math.abs(best.a - p.a) / Math.max(best.a, 1e-9) < 0.02) { best.used = true; matched++; worstD = Math.max(worstD, bd); }
      else if (unmatched.length < 6) unmatched.push({ c: { x: +p.c.x.toFixed(3), y: +p.c.y.toFixed(3) }, a: +p.a.toFixed(4), part: p.part, nearest: best ? +bd.toFixed(3) : null });
    }
    out[k] = { before: B.length, after: A.length, matchedScaledCopy: matched, worstMatchedDist: +worstD.toFixed(5), unmatchedSample: unmatched };
  }
  return out;
}

// ── run ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const CFG = BOARD === 't11'
  ? { template: 'template_11', preset: 'arch_stepped_all', quoin: 'long_short', carveZ: 1.5, spacing: '0.05', star: [3.5, 4.5, 1.1] }
  : { template: 'template_3', preset: 'arch_stepped', quoin: 'rosette', carveZ: 1.3, spacing: '0.03', star: [3.5, 5.2, 1.1] };
const facts = { board: BOARD, cfg: CFG, cases: {} };
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('uiTierFull', 800);
console.log('carveZ', await setValue('carveZ', CFG.carveZ));
console.log('spacing', await setValue('spacing', CFG.spacing));
await settle();
await to2d();
facts.build = await call('build', CFG); console.log('build', JSON.stringify(facts.build));
facts.star = await call('addStar', ...CFG.star); console.log('star', JSON.stringify(facts.star));
console.log('fillet', await setValue('stampEdgeFilletRadius', 0.1));
facts.records = await call('addRecords'); console.log('records', JSON.stringify(facts.records));
// a Strokes brush stroke, drawn with the real pointer across the lower part of the wall
await ev(`(async()=>{ (await import('/b-spline-gen/html/main/brick-panel.js')).selectBrickRegion('strokes'); await new Promise(r=>setTimeout(r,900)); const t=document.getElementById('brickTool_brush'); if (t && !t.classList.contains('active')) t.click(); await new Promise(r=>setTimeout(r,900)); return 1; })()`);
{
  const at = async ([x, y]) => JSON.parse(await ev(`(()=>{ const n=window.svgEditor._sketchLayer.node, m=n.getScreenCTM(), pt=n.ownerSVGElement.createSVGPoint(); pt.x=${x}; pt.y=${y}; const s=pt.matrixTransform(m); return JSON.stringify({x:s.x, y:s.y}); })()`));
  const ps = []; for (const q of [[2.0, 7.0], [3.5, 6.6], [5.0, 7.0]]) ps.push(await at(q));
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ps[0].x, y: ps[0].y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ps[0].x, y: ps[0].y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i < ps.length; i++) for (let k = 1; k <= 12; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ps[i - 1].x + (ps[i].x - ps[i - 1].x) * k / 12, y: ps[i - 1].y + (ps[i].y - ps[i - 1].y) * k / 12, button: 'left', buttons: 1 }); await sleep(15); }
  const z = ps[ps.length - 1];
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: z.x, y: z.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(4000);
  facts.stroke = await ev(`window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="brush"]').length`); console.log('stroke bricks', facts.stroke);
}
facts.layers = await ev(`JSON.stringify(window.svgEditor._layers.map(l=>({id:l.id,name:l.name,brickKind:l.brickKind||null})))`);
await to3d();
facts.sculpt = await call('addSculptBump', 0.3, 0.25, 0.35, 0.08); await settle(); console.log('sculpt', JSON.stringify(facts.sculpt));
facts.shots = { before: await views('1_before', `BEFORE ${CFG.template} 7 × 9 in`, '#30a46c') };
const M0 = await call('measure', 'before'); facts.before = M0;
const L0 = await call('piecesJSON', 'live'), L0s = await call('piecesJSON', 'saved');
await call('keepSvg');
{ const c = M0.frameBandAccents && M0.frameBandAccents[0] && M0.frameBandAccents[0].clicks[0]; M0.accentPiece = c ? await call('pieceAt', 'frame', c.x, c.y, null) : null; }
const P0 = await ev(`(async()=>${PG}.persistJSON())()`);
console.log('before', JSON.stringify({ board: M0.board, kinds: M0.kinds, keystones: M0.keystones, quoins: M0.quoins.length, hash: M0.hash }));

const diffKeys = (a, b) => Object.keys({ ...a.perKey, ...b.perKey }).filter((k) => a.perKey[k] !== b.perKey[k]);
const accentCheck = async (M, s, from, to) => { // the band-accent click: which band-0 piece it hits, vs where the scaled piece is
  const c = M0.frameBandAccents && M0.frameBandAccents[0] && M0.frameBandAccents[0].clicks[0];
  if (!c) return null;
  const e = to.w / 2 - s * from.w / 2, f = to.h / 2 - s * from.h / 2;
  const nowClick = M.frameBandAccents && M.frameBandAccents[0] && M.frameBandAccents[0].clicks[0];
  return { clickBefore: c, clickNow: nowClick, expected: { x: +(c.x * s + e).toFixed(4), y: +(c.y * s + f).toFixed(4) },
    pieceUnderStoredClick: nowClick ? await call('pieceAt', 'frame', nowClick.x, nowClick.y, null) : null,
    pieceUnderExpected: await call('pieceAt', 'frame', c.x * s + e, c.y * s + f, null),
    pieceUnderClickBefore: M0.accentPiece };
};
async function scaleCase(name, edits, sFinal, toFinal) {
  console.log('== case', name);
  console.log('mode', await pickMode('fit'));
  const hist0 = M0.historyLen;
  const steps = [];
  for (const [elId, v] of edits) { await typeInto(elId, v); const m = await call('measure', `${name}-after-${elId}`); steps.push({ elId, v, board: m.board, ref: m.ref }); }
  const M = await call('measure', `${name}-after`);
  const L = await call('piecesJSON', 'live'), Ls = await call('piecesJSON', 'saved');
  const from = { w: M0.board[0], h: M0.board[1] };
  const c = { edits, steps, sExpected: sFinal, after: M, layout: compareLayouts(L0, L, sFinal, from, toFinal), layoutSaved: compareLayouts(L0s, Ls, sFinal, from, toFinal),
    truth: await call('singleEditTruth', P0, toFinal), accent: await accentCheck(M, sFinal, from, toFinal),
    starExpected: M0.star.c && { x: M0.star.c.x * sFinal + (toFinal.w / 2 - sFinal * from.w / 2), y: M0.star.c.y * sFinal + (toFinal.h / 2 - sFinal * from.h / 2), R: M0.star.R * sFinal },
    keystoneRatio: M.keystones[0] && M0.keystones[0] ? +((M.keystones[0].x1 - M.keystones[0].x0) / (M0.keystones[0].x1 - M0.keystones[0].x0)).toFixed(4) : null,
    quoinRatio: M.quoins[0] && M0.quoins[0] ? +(M.quoins[0].w / M0.quoins[0].w).toFixed(4) : null,
    historyAdded: M.historyLen - hist0, changedKeys: diffKeys(M0, M) };
  // the main Undo, once per edit: back to the board before, bit for bit
  const undone = [];
  for (let i = 0; i < edits.length; i++) { await undo(); const u = await call('measure', `${name}-undo${i + 1}`); undone.push({ board: u.board, ref: u.ref, hash: u.hash }); }
  const U1 = await call('measure', `${name}-undone-edits`); // still on Scale to fit (the pick is its own step)
  await undo(); // the mode pick
  const U = await call('measure', `${name}-undone`);
  c.undo = { steps: undone, afterEditUndos: { board: U1.board, ref: U1.ref, mode: U1.mode, PexceptModeSame: U1.hash.Pexcept === M0.hash.Pexcept, changedKeysVsBefore: diffKeys(M0, U1) },
    final: { board: U.board, ref: U.ref, mode: U.mode }, bitExactP: U.hash.P === M0.hash.P, bitExactLayout: U.hash.layout === M0.hash.layout,
    bitExactHeights: U.hash.heights === M0.hash.heights, changedKeysVsBefore: diffKeys(M0, U), hashes: { before: M0.hash, undone: U.hash }, svgDiff: await call('svgDiff') };
  console.log(name, JSON.stringify({ board: M.board, ref: M.ref, layout: c.layout, keystoneRatio: c.keystoneRatio, quoinRatio: c.quoinRatio, truth: c.truth.cmp, accent: c.accent, undo: { P: c.undo.bitExactP, layout: c.undo.bitExactLayout, heights: c.undo.bitExactHeights, keys: c.undo.changedKeysVsBefore } }));
  facts.cases[name] = c;
  writeFileSync(`${OUT}/${BOARD}_facts.json`, JSON.stringify({ ...facts, errors }, null, 1));
}

if (CASES.includes('keep')) {
  console.log('== case keep');
  const mode = await pickMode('keep');
  await typeInto('widthIn', 6);
  const K = await call('measure', 'keep-after');
  facts.cases.keep = { mode, after: { board: K.board, ref: K.ref, kinds: K.kinds, star: K.star, frame: K.frame, sizes: K.sizes, sculpt: K.sculpt, roster: K.roster }, svgDiff: await call('svgDiff'),
    changedKeys: diffKeys(M0, K), PexceptSizeSame: K.hash.Pexcept === M0.hash.Pexcept, PexceptSizeAndSvgSame: K.hash.PexceptSvg === M0.hash.PexceptSvg,
    starSame: JSON.stringify(K.star.saved) === JSON.stringify(M0.star.saved), brickSettingsSame: K.hash.brickSettings === M0.hash.brickSettings, frameSame: K.hash.frame === M0.hash.frame };
  await undo();
  const KU = await call('measure', 'keep-undone');
  facts.cases.keep.undo = { board: KU.board, bitExactP: KU.hash.P === M0.hash.P, bitExactLayout: KU.hash.layout === M0.hash.layout, bitExactHeights: KU.hash.heights === M0.hash.heights, changedKeysVsBefore: diffKeys(M0, KU), svgDiff: await call('svgDiff') };
  console.log('keep', JSON.stringify(facts.cases.keep));
}
if (CASES.includes('a')) await scaleCase('a', [['widthIn', 3.5], ['heightIn', 4.5]], 0.5, { w: 3.5, h: 4.5 });
if (CASES.includes('b')) await scaleCase('b', [['widthIn', 14], ['heightIn', 18]], 2, { w: 14, h: 18 });
if (CASES.includes('c')) await scaleCase('c', [['widthIn', 5]], 5 / 7, { w: 5, h: 9 });

if (CASES.includes('reload')) {
  // save + reload after a scale: the reloaded board lays and carves the same
  console.log('== case reload');
  await pickMode('fit');
  await typeInto('widthIn', 3.5); await typeInto('heightIn', 4.5);
  await to2d(); await to3d();
  if (SHOTS) facts.shots.afterA = await views('2_after_scale_to_fit', 'AFTER Scale to fit 3.5 × 4.5 in (s=0.5)', '#ff9f0a');
  const R0 = await call('measure', 'reload-before');
  await ev(`(async()=>{ ${ST}.saveLastSession(); return 1; })()`); await sleep(1500);
  await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
  await to2d(); await to3d();
  const R1 = await call('measure', 'reload-after');
  facts.cases.reload = { before: { board: R0.board, ref: R0.ref, hash: R0.hash, kinds: R0.kinds }, after: { board: R1.board, ref: R1.ref, hash: R1.hash, kinds: R1.kinds },
    sameP: R0.hash.P === R1.hash.P, sameLayout: R0.hash.layout === R1.hash.layout, sameHeights: R0.hash.heights === R1.hash.heights, changedKeys: diffKeys(R0, R1) };
  console.log('reload', JSON.stringify({ sameP: facts.cases.reload.sameP, sameLayout: facts.cases.reload.sameLayout, sameHeights: facts.cases.reload.sameHeights, keys: facts.cases.reload.changedKeys }));
  if (SHOTS) facts.cases.reload.shots = await views('3_reloaded_a', `RELOADED after Scale to fit ${R1.board.join(' × ')} in`, '#6e56cf');
}

if (CASES.includes('editor')) {
  // the size edit with the 2D EDITOR open (its own undo owns it): the editor and the 3D after Apply agree with P
  console.log('== case editor');
  await pickMode('fit');
  await to2d();
  const E0 = await call('measure', 'editor-open-before');
  await typeInto('widthIn', +(E0.board[0] / 2).toFixed(4)); // half the width: s = 0.5 against the board's reference
  const E1 = await call('measure', 'editor-open-after');
  await to3d();
  const E2 = await call('measure', 'editor-applied');
  facts.cases.editor = { before: { board: E0.board, ref: E0.ref, star: E0.star, kinds: E0.kinds, hash: E0.hash }, inEditor: { board: E1.board, star: E1.star, kinds: E1.kinds, stampEdgeFilletRadius: E1.stampEdgeFilletRadius },
    afterApply: { board: E2.board, star: E2.star, kinds: E2.kinds, heightsStar: E2.heightsStar, heightsCtl: E2.heightsCtl, grid: E2.grid, hash: E2.hash } };
  console.log('editor', JSON.stringify(facts.cases.editor));
  await undo();
  const E3 = await call('measure', 'editor-undone');
  facts.cases.editor.undo = { board: E3.board, ref: E3.ref, star: E3.star.c, kinds: E3.kinds, sizes: E3.sizes, frame: E3.frame, history: E3.history,
    backToBefore: { P: E3.hash.P === E0.hash.P, layout: E3.hash.layout === E0.hash.layout, changedKeys: diffKeys(E0, E3) } };
  console.log('editor undo', JSON.stringify(facts.cases.editor.undo));
}

// the editor's Cancel after a size edit made inside it (not in the fix's scope: measured to report)
if (CASES.includes('cancel')) {
  console.log('== case cancel');
  await pickMode('fit');
  await to2d();
  const C0 = await call('measure', 'cancel-before');
  await typeInto('widthIn', +(C0.board[0] / 2).toFixed(4));
  await clickEl('editorCancel', 2000);
  await ev(`(()=>{ const b=[...document.querySelectorAll('button')].find((x)=>x.textContent.trim()==='Discard' && x.offsetParent); if (b) b.click(); return !!b; })()`);
  await sleep(2500); await clickEl('viewMode_3d', 3000); await settle();
  const C1 = await call('measure', 'cancel-after');
  const pick = (m) => ({ board: m.board, ref: m.ref, star: m.star.c, starR: m.star.R, viewBox: m.star.savedViewBox, frame: m.frame, sizes: m.sizes.wall, presetScale: m.presetScale });
  facts.cases.cancel = { before: pick(C0), after: pick(C1), history: C1.history };
  console.log('cancel', JSON.stringify(facts.cases.cancel));
}

facts.errors = errors;
writeFileSync(`${OUT}/${BOARD}_facts.json`, JSON.stringify(facts, null, 1));
ws.close();
killChrome();
process.exit(0);
