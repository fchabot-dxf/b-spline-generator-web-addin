// Weekly boards: the headless app harness -- the repro probes' pattern (tools/repro/*_probe.mjs: tools/brick-matrix/serve.py
// from bspline-frame-builder/, headless Chrome via raw CDP, fresh storage, Math.random seeded), made reusable: one server
// and one Chrome for a whole batch, a fresh page load per board.
//
// A board is built through the app's OWN code only: the New board (cloud-project-manager.js newProject) or a saved project
// through the Load path (snapshot-manager.js applySnapshot), the sidebar's appliers (ui-bindings.js PARAM_APPLIERS, else
// param-manager.js applyParam), the Frame panel's edit (frame-panel.js editFrameNow), '+ Brick' (layer-stack.js
// FEATURE_TYPES.brick.add) and the Brick tab's setters (brick-panel.js). Each step waits for the app to be idle (no loading
// stage, no rebuild scheduled, the rebuild idle, the build count steady). The project is the app's own Save serializer
// (cloud-project-manager.js buildSnapshot), so a weekly board loads exactly like one Fred saved.
//
// Kills only the PIDs it started (taskkill /PID <pid> /T), deletes its own Chrome profile.
import { redirectDownloads } from '../lib/cdp-downloads.mjs';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { portBusy } from '../brick-matrix/ports.mjs';
import { QUALITIES, recipeProblems, DEFAULT_RULES, normalizeRules, builtRuleViolations } from './recipes.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const H = '/b-spline-gen/html/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The two render views: an oblique 3/4 view from the front-left (Z up; Euler ZXY = [tilt about X, 0, turn about Z],
 *  the orbit controller's convention) and straight down (the 2D preview). */
export const VIEWS = Object.freeze({
  oblique: Object.freeze({ phi: 0.88, theta: -0.42 }),
  top: Object.freeze({ phi: 0, theta: 0 }),
});

async function freePort(from) {
  for (let p = from; p < from + 200; p++) if (!(await portBusy(p))) return p;
  throw new Error(`no free port from ${from}`);
}
function killTree(pid) {
  if (!pid) return;
  try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* already gone */ }
}

// ── page-side code (evaluated in the app page; only the app's own modules) ──────────────────────────────────────────────
const PAGE_LIB = String.raw`(() => {
  const H = ${JSON.stringify(H)};
  const imp = (p) => import(H + p);
  const W = {};
  W.toasts = [];
  W.idle = async () => {
    const [ls, sch, st] = await Promise.all([imp('core/loading-signal.js'), imp('core/engine/scheduler.js'), imp('core/state.js')]);
    return { stage: (ls.currentLoadingStage() || {}).id || null, scheduled: sch.isRebuildScheduled(), held: sch.isRebuildHeld(),
      gen: st.lastResultGeneration, booted: st.bootRestore.complete && !!(window.__preview && window.__preview._mesh) };
  };
  W.whenIdle = async () => { const e = await imp('core/engine/index.js'); await e.whenRebuildIdle(); return true; };
  // the toasts the app shows (warnings it reports while building)
  new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) {
    if (n.nodeType === 1 && n.parentElement && n.parentElement.id === 'cpmToastHost') W.toasts.push({ text: n.textContent, colour: n.style.background });
  } }).observe(document.documentElement, { childList: true, subtree: true });

  /** The recipe as a list of steps, each one app action (the harness waits for idle between them). */
  W.plan = (recipe, quality, baseSnap) => {
    const steps = [];
    steps.push(['base', async () => {
      const [cpm, dirty] = await Promise.all([imp('main/cloud-project-manager.js'), imp('core/dirty.js')]);
      dirty.markClean(); // a fresh page: nothing to lose (newProject asks only when dirty)
      if (baseSnap) {
        const sm = await imp('main/snapshot-manager.js');
        await sm.applySnapshot(cpm.unpackPoints(JSON.parse(JSON.stringify(baseSnap))), window.__preview, { source: 'load', historyLabel: 'Weekly base' });
      } else {
        await cpm.newProject();
      }
    }]);
    const applyKey = async (k, v) => {
      const [st, ui, pm] = await Promise.all([imp('core/state.js'), imp('main/ui-bindings.js'), imp('main/param-manager.js')]);
      if (!(k in st.DEFAULT)) throw new Error('unknown board key ' + k);
      return (ui.PARAM_APPLIERS[k] || pm.applyParam)(k, v);
    };
    if (recipe.board) {
      steps.push(['board width', () => applyKey('widthIn', recipe.board.widthIn)]);
      steps.push(['board height', () => applyKey('heightIn', recipe.board.heightIn)]);
    }
    // every weekly board has frame bars (Fred): the template, its bars on (frame-bars.js: absent / true = built)
    steps.push(['frame', async () => (await imp('main/frame-panel.js')).editFrameNow({ templateId: recipe.frame, params: {}, bars: true }, 'Weekly frame')]);
    // the filter first: a filter pick carries its own shared sliders (scale, strength...: tweaks-ui.js switchFilterShared), which
    // the recipe's own values then override, whatever order the JSON lists them in
    const params = Object.entries(recipe.params || {}).sort((a, b) => (b[0] === 'noiseType') - (a[0] === 'noiseType'));
    for (const [k, v] of params) steps.push(['param ' + k, () => applyKey(k, v)]);
    if (quality.spacing) steps.push(['preview resolution', () => applyKey('spacing', String(quality.spacing))]);
    const b = recipe.bricks;
    if (b) {
      steps.push(['+ Brick', async () => (await imp('main/layer-stack.js')).FEATURE_TYPES.brick.add()]);
      const bp = () => imp('main/brick-panel.js');
      if (b.seed != null) steps.push(['brick seed', async () => (await bp()).setSeed(b.seed)]);
      if (b.wall) steps.push(['wall ' + b.wall, async () => (await bp()).setWallPattern(b.wall)]);
      if (b.framePreset) steps.push(['brick frame ' + b.framePreset, async () => {
        const m = await bp();
        if (b.framePreset !== 'none') m.requestLay('frame'); // the preset chip's own pick (renderFramePresetList): a pick lays the frame
        m.setFrameBandPreset(b.framePreset);
      }]);
      for (const [kind, id] of Object.entries(b.set || {})) steps.push(['brick type ' + kind, async () => (await bp()).selectSet(id, 'generate', [kind])]);
      for (const [kind, len] of Object.entries(b.size || {})) steps.push(['brick size ' + kind, async () => (await bp()).setBrickSize(len, 'generate', kind)]);
      if ('wear' in b) steps.push(['wear ' + b.wear, async () => (await bp()).setWear(b.wear)]); // the board's one Wear
      if ('corners' in b) steps.push(['corners', async () => (await bp()).setFrameQuoin(b.corners || null)]);
    }
    // the board / frame / param writes go in one go (each is a plain applier call; the app coalesces their rebuild), the app
    // settles once after the last of them; '+ Brick' and every brick setter (each one commits a re-lay) settle one by one
    const firstBrick = steps.findIndex((s) => s[0] === '+ Brick');
    const lastPlain = (firstBrick < 0 ? steps.length : firstBrick) - 1;
    W.steps = steps;
    W.applyKey = applyKey;
    return steps.map((s, i) => ({ name: s[0], wait: i === 0 || i >= lastPlain }));
  };
  W.runStep = async (i) => { await W.steps[i][1](); return true; };
  /** One board key through the same applier as the plan's own steps (the thickness fit lowers carveZ with it). */
  W.setParam = async (k, v) => { await W.applyKey(k, v); return true; };

  /** The app's own Save serializer. */
  W.project = async () => JSON.stringify(await (await imp('main/cloud-project-manager.js')).buildSnapshot());
  /** Load a saved project through the Load path (the round trip). */
  W.load = async (snap) => {
    const [cpm, sm, dirty] = await Promise.all([imp('main/cloud-project-manager.js'), imp('main/snapshot-manager.js'), imp('core/dirty.js')]);
    dirty.markClean();
    await sm.applySnapshot(cpm.unpackPoints(snap), window.__preview, { source: 'load', historyLabel: 'Weekly round trip' });
    return true;
  };
  const fnv = (arr, scale) => { let h = 2166136261; for (let i = 0; i < arr.length; i++) { h ^= Math.round(arr[i] * scale) | 0; h = Math.imul(h, 16777619) >>> 0; } return arr.length + ':' + h.toString(16); };
  /** The build's fingerprint: the carved heights and the drawn 3D mesh. */
  W.hash = async () => {
    const st = await imp('core/state.js');
    const r = st.lastResult, m = window.__preview && window.__preview._mesh;
    return { heights: r && r.heights ? fnv(r.heights, 1e4) : null, mesh: m ? fnv(m.geometry.attributes.position.array, 1e3) : null };
  };
  /** What the review needs to know: the settings, the carve range, the app's own warnings and thin spots. */
  W.facts = async () => {
    const [st, bp, fr] = await Promise.all([imp('core/state.js'), imp('main/brick-panel.js'), imp('core/frame-record.js')]);
    const P = st.P, r = st.lastResult;
    let lo = Infinity, hi = -Infinity;
    if (r && r.heights) for (const v of r.heights) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const spots = window.__preview && window.__preview._visibleWorstPts ? window.__preview._visibleWorstPts() : [];
    const bs = P.brickSettings || {};
    const ed = window.svgEditor;
    const brickLayers = ed && ed._layers ? ed._layers.filter((l) => l && l.brickKind).map((l) => ({ kind: l.brickKind, name: l.name })) : [];
    const textOf = (w) => { if (typeof w.text === 'string') return w.text; try { return w.text({ bandsReduced: bp.lastBandsReduced(), blocksSkipped: [] }); } catch (_) { return null; } };
    const warnings = (bp.currentLayWarnings ? bp.currentLayWarnings() : []).map((w) => ({ id: w.id, text: textOf(w) }));
    return {
      settings: {
        widthIn: P.widthIn, heightIn: P.heightIn, carveZ: P.carveZ, spacing: P.spacing, seed: P.seed, noiseType: P.noiseType,
        symmetry: P.symmetry, scale: P.scale, peakShape: P.peakShape, density: P.density, clustering: P.clustering, mapZoom: P.mapZoom,
        anatomy: P.anatomy, plant: P.plant, backMode: P.backMode, frameTemplate: P.frame ? P.frame.templateId : null, frameBars: !!(P.frame && P.frame.templateId) && fr.frameBarsOn(P.frame),
        bricks: brickLayers.length ? { layers: brickLayers, wall: bs.pattern, framePreset: bs.frameBandPreset, setIds: bs.setIds || null,
          sizes: bs.brickSizes || null, wear: bs.surfaceWear ?? null, corners: bs.frameQuoin || null, seed: bs.seed, reliefIn: bs.reliefIn } : null,
      },
      carve: { minIn: Number.isFinite(lo) ? +lo.toFixed(4) : null, maxIn: Number.isFinite(hi) ? +hi.toFixed(4) : null, carveZ: P.carveZ },
      thickness: W.thickness(P),
      thinSpots: { total: spots.length, through: spots.filter((p) => p && p.kind === 'through').length, thin: spots.filter((p) => !p || p.kind !== 'through').length },
      warnings, bandsReduced: bp.lastBandsReduced ? bp.lastBandsReduced() : null,
      toasts: W.toasts.slice(),
    };
  };
  /** The board's thickness as BUILT (Fred's rule: never over thicknessIn.max): the stock's carve depth, or the built panel's
   *  highest point when it reaches higher (the carved body + the panel's rim / wall meshes), down to the stock bottom (0) or the
   *  flat base's drop under it (Back = Flat / Rim, flatBaseDropIn). MEASURED 2026-12-29: the wood frame bars ('frame-bars')
   *  are their own pieces (z -1 .. 0.8 on T1), not the board, so they are reported apart; the shell back dips ~0.05 in
   *  under z 0 (build-thicken-data.js: kept as is), inside the stock, so the bottom is the stock's, not that dip. */
  W.thickness = (P) => {
    const p = window.__preview, T = p._THREE, panel = new T.Box3(), bars = new T.Box3();
    const grid = p._groundGrid && p._groundGrid._group;
    const isUnder = (o, g) => { for (let x = o; x; x = x.parent) if (x === g) return true; return false; };
    p._scene.traverseVisible((o) => {
      if (!o.isMesh || !o.geometry || (grid && isUnder(o, grid))) return;
      (o.name === 'frame-bars' ? bars : panel).expandByObject(o);
    });
    const carveZ = Number(P.carveZ);
    const drop = P.backMode === 'flat' || P.backMode === 'rim' ? Math.max(0, Number(P.flatBaseDropIn) || 0) : 0;
    const top = Math.max(carveZ, panel.max.z);
    const r4 = (v) => (Number.isFinite(v) ? +v.toFixed(4) : null);
    return { carveZ, panelTopZ: r4(panel.max.z), panelBottomZ: r4(panel.min.z), baseDropIn: drop, measuredIn: r4(top + drop),
      frameBarsZ: bars.isEmpty() ? null : [r4(bars.min.z), r4(bars.max.z)] };
  };
  /** A render of the live scene from a view, fitted to the board's box, at w x h (PNG data URL); the camera is put back. */
  W.render = (w, h, view) => {
    const p = window.__preview, T = p._THREE, cam = p._camera, ren = p._renderer;
    const box = new T.Box3();
    if (p._mesh) box.expandByObject(p._mesh);
    for (const m of p._frameMeshes || []) box.expandByObject(m);
    const c = box.getCenter(new T.Vector3()), half = box.getSize(new T.Vector3()).multiplyScalar(0.5);
    const q = new T.Quaternion().setFromEuler(new T.Euler(view.phi, 0, view.theta, 'ZXY'));
    const right = new T.Vector3(1, 0, 0).applyQuaternion(q), up = new T.Vector3(0, 1, 0).applyQuaternion(q);
    const reach = (a) => Math.abs(a.x) * half.x + Math.abs(a.y) * half.y + Math.abs(a.z) * half.z;
    const aspect = w / h, hh = Math.max(reach(up), reach(right) / aspect) * 1.05;
    const saved = { pos: cam.position.clone(), q: cam.quaternion.clone(), l: cam.left, r: cam.right, t: cam.top, b: cam.bottom, cw: p._canvas.width, ch: p._canvas.height };
    const grid = p._groundGrid && p._groundGrid._group, gridVis = grid ? grid.visible : null;
    if (grid) grid.visible = false;
    cam.quaternion.copy(q);
    cam.position.copy(c).add(new T.Vector3(0, 0, 200).applyQuaternion(q));
    cam.left = -hh * aspect; cam.right = hh * aspect; cam.top = hh; cam.bottom = -hh;
    cam.updateProjectionMatrix();
    ren.setSize(w, h, false);
    ren.render(p._scene, cam);
    const url = ren.domElement.toDataURL('image/png');
    ren.setSize(saved.cw, saved.ch, false);
    cam.position.copy(saved.pos); cam.quaternion.copy(saved.q);
    cam.left = saved.l; cam.right = saved.r; cam.top = saved.t; cam.bottom = saved.b; cam.updateProjectionMatrix();
    if (grid) grid.visible = gridVis;
    p._needsRender = true;
    return url;
  };
  window.__weekly = W;
  return true;
})()`;

/** The keys two saved projects differ on (P's keys as "P.<key>", the thumbnail ignored): [] = the same project. */
export function projectDiff(a, b) {
  const out = [];
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    if (k === 'thumbnail') continue;
    if (k === 'P') { for (const pk of new Set([...Object.keys(a.P || {}), ...Object.keys(b.P || {})])) if (!same(a.P[pk], b.P[pk])) out.push(`P.${pk}`); }
    else if (!same(a[k], b[k])) out.push(k);
  }
  return out;
}

/** Start the server + Chrome; returns the harness. `log` gets one line per event. */
export async function openHarness({ log = () => {}, httpPort = 8990, cdpPort = 9590 } = {}) {
  const hp = await freePort(httpPort), cp = await freePort(cdpPort);
  const profile = mkdtempSync(path.join(os.tmpdir(), 'weekly-boards-chrome-'));
  const serverLog = openSync(path.join(profile, '..', `weekly-boards-serve-${hp}.log`), 'a');
  const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), String(hp)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: ['ignore', serverLog, serverLog], windowsHide: true });
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${cp}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  log(`server pid ${server.pid} :${hp}, chrome pid ${chrome.pid} :${cp}`);
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    try { ws && ws.close(); } catch { /* */ }
    killTree(chrome.pid); killTree(server.pid);
    for (let i = 0; i < 5; i++) { try { rmSync(profile, { recursive: true, force: true }); break; } catch { execFileSync('cmd', ['/c', 'ping -n 2 127.0.0.1 >nul'], { windowsHide: true }); } }
  };
  process.on('exit', close);
  const url = `http://127.0.0.1:${hp}${H}bspline_gen_palette.html`;

  let wsUrl;
  for (let i = 0; i < 80 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${cp}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* */ } if (!wsUrl) await sleep(250); }
  if (!wsUrl) { close(); throw new Error('no Chrome DevTools endpoint'); }
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0; const pend = new Map(); const pageErrors = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
    if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
    else if (m.method === 'Runtime.exceptionThrown') pageErrors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').split('\n')[0]);
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error((r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text || 'page error').split('\n')[0]);
    return r.result?.result?.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  await redirectDownloads(send, path.join(os.tmpdir(), `weekly-dl-${cp}`)); // never the real Downloads folder
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  /** Wait until the app is idle: no loading stage, no rebuild scheduled or held, the build count steady twice. */
  async function settle({ timeoutMs = 180000 } = {}) {
    const t0 = Date.now(); let last = null, steady = 0;
    while (Date.now() - t0 < timeoutMs) {
      await ev('window.__weekly.whenIdle()');
      const s = await ev('window.__weekly.idle()');
      const quiet = !s.stage && !s.scheduled && !s.held;
      if (quiet && last && s.gen === last.gen) { if (++steady >= 2) return s; } else steady = 0;
      last = s; await sleep(400);
    }
    throw new Error('the app never went idle');
  }

  let seedScript = null;
  /** A fresh page: storage cleared, Math.random seeded with `seed`, the app booted and idle, the page helpers in. */
  async function freshPage(seed) {
    await send('Page.navigate', { url: 'about:blank' }); await sleep(300);
    await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${hp}`, storageTypes: 'all' });
    if (seedScript) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: seedScript });
    const s = (Number(seed) >>> 0) % 2147483646 + 1;
    seedScript = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=${s};Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` })).result.identifier;
    pageErrors.length = 0;
    await send('Page.navigate', { url });
    for (let i = 0; i < 240; i++) {
      await sleep(250);
      try { if (await ev(`(async()=>{ const st = await import('${H}core/state.js'); return st.bootRestore.complete && !!(window.__preview && window.__preview._mesh); })()`)) break; } catch { /* modules still loading */ }
      if (i === 239) throw new Error(`the app never booted (${pageErrors.slice(0, 2).join('; ') || 'no error'})`);
    }
    await ev(PAGE_LIB);
    await settle();
  }

  const png = (dataUrl) => Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');

  /** Build one recipe; writes <out>/<file>.{project.json,preview3d.png,preview2d.png,facts.json}. Returns the facts. */
  async function buildBoard(recipe, { out, quality = 'full', verify = quality === 'full', file = null, rules = DEFAULT_RULES, rulesFile = null } = {}) {
    const Q = QUALITIES[quality];
    if (!Q) throw new Error(`unknown quality ${quality}`);
    const problems = recipeProblems(recipe, rules);
    if (problems.length) throw new Error(`recipe "${recipe.name}": ${problems.join('; ')}`);
    const stem = file || recipe.name.replace(/[^A-Za-z0-9._-]+/g, '_');
    mkdirSync(out, { recursive: true });
    const t = { start: Date.now() };
    const baseSnap = recipe.base && recipe.base.project ? JSON.parse(readFileSync(path.resolve(recipe.base.project), 'utf8')) : null;
    await freshPage(recipe.seed ?? 1);
    t.booted = Date.now();
    const names = await ev(`window.__weekly.plan(${JSON.stringify(recipe)}, ${JSON.stringify(Q)}, ${JSON.stringify(baseSnap)})`);
    const stepMs = {};
    let s0 = Date.now(), group = [];
    for (let i = 0; i < names.length; i++) {
      await ev(`window.__weekly.runStep(${i})`);
      group.push(names[i].name);
      if (!names[i].wait) continue;
      await settle();
      const label = group.length > 1 ? `${group[0]} .. ${group[group.length - 1]}` : group[0];
      stepMs[label] = Date.now() - s0;
      log(`  ${label} ${stepMs[label]} ms`);
      s0 = Date.now(); group = [];
    }
    let facts = await ev('window.__weekly.facts()');
    // Fred's thickness rule on the BUILT board: raised brick accents (band-motif.js reliefLevelOffset) can stand above the
    // carve depth, so a board over thicknessIn.max is fitted -- its carve depth lowered by the overshoot (never less than
    // proportional: 2M - m <= M^2/m) and rebuilt in place -- at most 3 times; still over = a rule violation (save skips it)
    const thicknessFit = [];
    const maxT = rules.thicknessIn && rules.thicknessIn.max;
    while (Number.isFinite(maxT) && facts.thickness && facts.thickness.measuredIn > maxT + 1e-4 && thicknessFit.length < 3) {
      const z0 = Number(facts.thickness.carveZ), over = facts.thickness.measuredIn - maxT;
      const z1 = Math.floor((z0 - over) * 100 + 1e-6) / 100;
      if (!(z1 > 0) || !(z1 < z0)) break;
      thicknessFit.push({ carveZ: z0, measuredIn: facts.thickness.measuredIn, to: z1 });
      log(`  thickness ${facts.thickness.measuredIn} in > ${maxT}: carve depth ${z0} -> ${z1}`);
      await ev(`window.__weekly.setParam('carveZ', ${z1})`);
      await settle();
      facts = await ev('window.__weekly.facts()');
    }
    if (thicknessFit.length) recipe = { ...recipe, params: { ...recipe.params, carveZ: Number(facts.thickness.carveZ) } }; // the recipe that builds THIS board
    t.built = Date.now();
    const hash = await ev('window.__weekly.hash()');
    const project = await ev('window.__weekly.project()');
    const files = {};
    if (Q.writeProject) { files.project = `${stem}.project.json`; writeFileSync(path.join(out, files.project), project); }
    files.preview3d = `${stem}.preview3d.png`; writeFileSync(path.join(out, files.preview3d), png(await ev(`window.__weekly.render(${Q.shot3d[0]}, ${Q.shot3d[1]}, ${JSON.stringify(VIEWS.oblique)})`)));
    const r2 = await ev('(async()=>{ const st = await import(' + JSON.stringify(H + 'core/state.js') + '); return st.P.heightIn / st.P.widthIn; })()');
    files.preview2d = `${stem}.preview2d.png`; writeFileSync(path.join(out, files.preview2d), png(await ev(`window.__weekly.render(${Q.shot2d}, ${Math.round(Q.shot2d * r2)}, ${JSON.stringify(VIEWS.top)})`)));
    t.rendered = Date.now();
    let roundTrip = null;
    if (verify) {
      // the saved project in a FRESH page through the Load path: the same build (heights + mesh) and the same project back
      await freshPage((recipe.seed ?? 1) + 7);
      await ev(`window.__weekly.load(${project})`);
      await settle();
      const again = await ev('window.__weekly.hash()');
      const strip = (s) => { const o = JSON.parse(s); delete o.thumbnail; return JSON.stringify(o); };
      const reSaved = await ev('window.__weekly.project()');
      roundTrip = { hash, reloaded: again, sameBuild: again.heights === hash.heights && again.mesh === hash.mesh, sameProject: strip(reSaved) === strip(project),
        projectDiff: projectDiff(JSON.parse(project), JSON.parse(reSaved)) };
      // MEASURED (2026-12-29): a load re-opens the editor, whose re-serialised drawing gains UI attributes (data-editor-active-layer,
      // xmlns on each <g>, style="cursor: pointer;") -- the app's own load -> save, not a change of the board; the build is the proof
      roundTrip.ok = roundTrip.sameBuild && roundTrip.projectDiff.every((k) => k === 'P.editorSvg');
      if (!roundTrip.sameProject) writeFileSync(path.join(out, `${stem}.reloaded.project.json`), reSaved); // what came back, for a diff
      t.verified = Date.now();
    }
    const timings = { bootMs: t.booted - t.start, buildMs: t.built - t.booted, renderMs: t.rendered - t.built, verifyMs: t.verified ? t.verified - t.rendered : null, totalMs: Date.now() - t.start, stepMs };
    const out_ = { name: recipe.name, description: recipe.description || '', quality, recipe, rules: { file: rulesFile, ...normalizeRules(rules) }, files, ...facts,
      ruleViolations: builtRuleViolations(facts, rules), thicknessFit, hash, roundTrip, pageErrors: pageErrors.slice(0, 10), timings };
    files.facts = `${stem}.facts.json`;
    writeFileSync(path.join(out, files.facts), JSON.stringify(out_, null, 1));
    return out_;
  }

  return { buildBoard, close, url, evaluate: ev }; // evaluate: a page expression (after a build, the board is still on the page)
}
