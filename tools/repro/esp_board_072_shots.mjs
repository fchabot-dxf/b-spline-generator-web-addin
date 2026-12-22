// ESP board Palette 0.72-0.75 evidence (esp-board-072): the REAL app in headless Chrome, a FAKE board (the page's
// WebSocket answers like the device on fw 0.75 (levels cut in the client's Worker, 2-byte chunks past 65 536 corners); nothing goes to esp32-lab.local or the cloud), as
// tools/repro/esp_board_067_shots.mjs:
//   1  the levels the client sends (light / full / fine, then `zoom` after a zoomed final pose: SPEC 4.9 "Zoom detail"),
//      their triangles, raw bytes and wire bytes (the JSON messages, base64 data) and the time at 11 KB/s (Bluetooth,
//      measured with 7fc9361's paced writes): levels_<case>.json
//   2  the board's drawing of the full, fine and zoom levels at one zoomed pose (a port of Mesh3D, as 067), side by side,
//      and the same region of the app's input piece: fine_vs_full_<case>.png
//   3  the cost in the real page: the drawn piece (boardMesh colours, today's path), the fine piece (boardMeshSteps: total
//      and the longest slice as esp-panel.js runs it, BOARD_FINE_SLICE_MS), its key, the client's own meshLevel per level
//      on that input, the long tasks (> 50 ms) the page saw while the piece was sent, the input's memory; and, for the
//      report, the heights stage at the preview's grid and at twice its density (generateHeightmap): timing.json
//   4  the long tasks of ONE send on its own (the same piece under a new geometry count: the fine piece built, the levels
//      cut and sent) and of the zoom cut; the Worker the client made (its scheme, errors, answers); the same brick wall
//      with no Worker (the client's fallback: cutting on the page); a blob: Worker from a file:// page: worker_check.json
//   cases: the default terrain, a framed board with a painted Vector layer (template_1 + a Shape Lattice coloured,
//   tools/repro/_edge_colour_scenario.mjs), a brick wall (the Brick layer's Wall tool)
//   node tools/repro/esp_board_072_shots.mjs [outdir] [httpPort] [cdpPort]
// Serves bspline-frame-builder/ with tools/brick-matrix/serve.py; Chrome headless + hidden. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEdgeColourScenario } from './_edge_colour_scenario.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(REPO, '.evidence/esp-board-072'));
const HP = Number(process.argv[3] || 8879), CDP = Number(process.argv[4] || 9479);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(REPO, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `esp-board-072-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1400,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });

let wsUrl;
for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
const BOARD_W = 232, BOARD_H = 282; // the model's box on a 240 x 320 board (`fill`)
// before any page script: storage cleared, a seeded Math.random, the long tasks kept, the fake board (it keeps each level's bytes)
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const SS = sessionStorage;
  try { localStorage.clear(); } catch (e) {}
  let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  window.__longTasks = [];
  // the client's cutting Worker (0.75): each one made (its URL's scheme), its errors, the messages it answered; a run with
  // cfg.noWorker has none (the client then cuts on the page: the fallback's stall)
  window.__workers = [];
  if ((() => { try { return JSON.parse(SS.getItem('__fbCfg') || '{}').noWorker; } catch (e) { return false; } })()) { try { delete window.Worker; } catch (e) {} window.Worker = undefined; }
  else if (window.Worker) {
    const W0 = window.Worker;
    window.Worker = class extends W0 {
      constructor(u, o) { super(u, o); const rec = { scheme: String(u).split(':')[0], errors: [], answers: 0 }; window.__workers.push(rec);
        this.addEventListener('error', (e) => rec.errors.push(e.message || 'error')); this.addEventListener('message', () => { rec.answers++; }); }
    };
  }
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__longTasks.push({ at: Math.round(e.startTime), ms: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  const realFetch = window.fetch;
  window.fetch = (input, init) => { const u = typeof input === 'string' ? input : input && input.url; return /esp32-lab[.]local/.test(String(u)) ? Promise.resolve(new Response('', { status: 200 })) : realFetch(input, init); };
  const cfg = () => { try { return JSON.parse(SS.getItem('__fbCfg') || '{}'); } catch (e) { return {}; } };
  window.__espBoard = { layouts: [], sets: [], meshes: [], levels: {} };
  class FakeWS {
    constructor(url) { this.url = url; window.__espBoard.ws = this; setTimeout(() => this.onopen && this.onopen(), 0); }
    reply(m) { setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify(m) }), 0); }
    send(d) {
      if (typeof d !== 'string') return;
      for (const line of d.split('\\n')) {
        if (!line) continue;
        const m = JSON.parse(line);
        if (m.t === 'layout') { window.__espBoard.layouts.push(m); if (window.__espBoard.layouts.length > 8) window.__espBoard.layouts.shift(); }
        if (m.t === 'set') window.__espBoard.sets.push(m);
        if (m.t === 'ping') this.reply({ t: 'pong', n: m.n });
        if (m.t === 'hello') {
          const c = cfg();
          this.reply({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)', fw: c.fw || '0.79' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, sizes: ['xxsmall', 'xsmall', 'small', 'normal', 'large'], max: 65536 });
          this.reply({ t: 'kept', models: {} });
          this.reply({ t: 'sizes', models: { piece: [${BOARD_W}, ${BOARD_H}] } });
        }
        if (m.t === 'mesh') {
          if (m.use) { this.reply({ t: 'meshed', id: m.id, key: m.key, have: false }); continue; }
          if (!m.data) continue;
          if (m.nv !== undefined) { this.level = { id: m.id, level: m.level, key: m.key, nv: m.nv, nt: m.nt, ix: m.ix, chunks: m.chunks || null, fc: !!m.fc, pal: m.pal || null, view: m.view || null, win: m.win || null, parts: [], wire: 0, t0: performance.now() }; }
          this.level.parts.push(m.data); this.level.wire += line.length;
          if (!m.more) {
            const L = this.level, bin = L.parts.map((p) => atob(p)).join('');
            window.__espBoard.levels[L.level] = { ...L, bytes: bin.length, data: btoa(bin), parts: L.parts.length };
            window.__espBoard.meshes.push({ level: L.level, key: L.key, nv: L.nv, nt: L.nt, ix: L.ix, chunks: L.chunks ? L.chunks.length : 0, fc: L.fc, palLength: L.pal ? L.pal.length : 0, bytes: bin.length, wire: L.wire, parts: L.parts.length, at: Math.round(performance.now()), view: L.view, win: L.win });
            this.reply({ t: 'meshed', id: m.id, level: m.level, nv: L.nv, nt: L.nt });
          }
        }
      }
    }
    close() { setTimeout(() => this.onclose && this.onclose({ code: 1000, reason: '' }), 0); }
  }
  window.WebSocket = FakeWS;
})();` });

const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const SESSION = `(await import('/b-spline-gen/html/main/esp-panel.js')).espPanelSession()`;
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const ready = async () => {
  for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  for (let i = 0; i < 120; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
  for (let i = 0; i < 90; i++) {
    const a = await ev(`(async()=>(${ST}).lastResultGeneration)()`); await sleep(1200);
    const b = await ev(`(async()=>(${ST}).lastResultGeneration)()`);
    if (a === b && i > 0) return;
  }
};
async function load(cfg) {
  await send('Page.navigate', { url: URL }); await sleep(800);
  await ev(`(() => { sessionStorage.clear(); sessionStorage.setItem('__fbCfg', ${JSON.stringify(JSON.stringify(cfg))}); return 1; })()`);
  await send('Page.reload'); await sleep(1500);
  await ready();
}
const espOnLinked = () => ev(`(async () => {
  localStorage.setItem('bspline.espPanel.role', 'preview');
  const cb = document.getElementById('espPanelEnabled'); cb.checked = true; cb.dispatchEvent(new Event('change'));
  for (let i = 0; i < 50 && !${SESSION}; i++) await new Promise((r) => setTimeout(r, 100));
  const s = ${SESSION}; if (s.status.state !== 'linked') s.connectWifi();
  for (let i = 0; i < 100 && s.status.state !== 'linked'; i++) await new Promise((r) => setTimeout(r, 50));
  return s.status.state; })()`);
const levelCount = (lv) => ev(`window.__espBoard.meshes.filter((m) => m.level === '${lv}').length`);
/** Wait until a level `lv` arrived past count `n`, then a quiet second. */
async function levelAfter(lv, n, tries = 160) {
  for (let i = 0; i < tries; i++) { if ((await levelCount(lv)) > n) break; await sleep(500); }
  await sleep(1500);
}
const click = (elId, wait = 1200) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);

/** The cost in the page, the piece's sizes; then the board's own pose event zoomed in (the client's zoom level). */
async function measure(name, zoomPose) {
  // one send on its own, the page quiet: the same piece under a new geometry count (the fake board never keeps it), so
  // the app builds the fine piece (sliced) and the client cuts and sends light, full, fine; every long task from the
  // trigger to the fine level's arrival
  const nf = await levelCount('fine');
  const sendAt = await ev(`(() => { const pv = window.__preview; pv._geometryRev++; pv._onGeometry(); return Math.round(performance.now()); })()`);
  await levelAfter('fine', nf, 120);
  // the board's own pose: zoomed in, final -> the client cuts the zoom level (0.73)
  const nz = await levelCount('zoom');
  const zoomAt = await ev(`(() => { const B = window.__espBoard, rev = B.layouts.at(-1).rev; B.ws.reply({ t: 'event', rev, id: 'piece', kind: 'pose', ...${JSON.stringify(zoomPose)}, final: true }); return Math.round(performance.now()); })()`);
  await levelAfter('zoom', nz, 40);
  const meshes = await ev(`window.__espBoard.meshes`);
  const longTasks = await ev(`window.__longTasks`);
  const t = await ev(`(async () => {
    const pv = window.__preview, BM = await import('/b-spline-gen/html/core/preview/board-mesh.js'), E = await import('/b-spline-gen/html/main/esp-panel.js');
    const C = await import('/b-spline-gen/html/main/esp-panel-vendor/espPanel.js');
    const now = () => performance.now(), r1 = (x) => Math.round(x * 10) / 10;
    const geoHash = () => { const ms = [pv._mesh, ...pv._frameMeshes]; let h = 2166136261; for (const m of ms) for (const a of [m.geometry.attributes.position.array, m.geometry.index ? m.geometry.index.array : []]) { const w = new Uint32Array(Float32Array.from(a).buffer); for (let i = 0; i < w.length; i++) { h ^= w[i]; h = Math.imul(h, 16777619); } } return { hash: (h >>> 0).toString(16), triangles: pv._mesh.geometry.index.array.length / 3 }; };
    const previewBefore = geoHash();
    let t0 = now(); const drawn = pv.boardMesh({ colours: true }); const drawnMs = now() - t0;
    t0 = now(); const fineAtOnce = pv.boardMesh({ colours: true, fine: true }); const fineAtOnceMs = now() - t0;
    // as esp-panel.js runs it: BOARD_FINE_SLICE_MS of work a slice
    const gen = pv.boardMeshSteps({ colours: true }), slices = []; let r;
    do { const s0 = now(); do r = gen.next(); while (!r.done && now() - s0 < E.BOARD_FINE_SLICE_MS); slices.push(now() - s0); await new Promise((q) => setTimeout(q, 0)); } while (!r.done);
    const fine = r.value;
    t0 = now(); const key = BM.boardMeshKey(fine.positions, fine.indices, fine.faces); const keyMs = now() - t0;
    t0 = now(); const drawnKey = BM.boardMeshKey(drawn.positions, drawn.indices, drawn.faces); const drawnKeyMs = now() - t0;
    // the client's own levels on that input (its model() runs these back to back on the main thread)
    const client = {};
    for (const [lv, n] of [['light', 5000], ['full', 100000], ['fine', 150000]]) { t0 = now(); const L = C.meshLevel(fine.positions, fine.indices, n, fine.faces.faceColor); client[lv] = { triangles: L.nt, ms: Math.round(now() - t0) }; }
    const clientDrawn = {};
    for (const [lv, n] of [['light', 5000], ['full', 100000], ['fine', 150000]]) { t0 = now(); const L = C.meshLevel(drawn.positions, drawn.indices, n, drawn.faces.faceColor); clientDrawn[lv] = { triangles: L.nt, ms: Math.round(now() - t0) }; }
    // the heights stage at the preview's grid and at twice its density (for the report: a finer height source)
    const S = await import('/b-spline-gen/html/core/state.js'), T = await import('/b-spline-gen/html/core/terrain.js');
    const g1 = T.resolveGrid(S.P.widthIn, S.P.heightIn, S.P.spacing), g2 = { nx: g1.nx * 2 - 1, nz: g1.nz * 2 - 1 };
    const heights = {};
    for (const [k, g] of [['grid', g1], ['twiceDensity', g2]]) { t0 = now(); T.generateHeightmap({ ...S.P, nx: g.nx, nz: g.nz }, { mask: null }); heights[k] = { nx: g.nx, nz: g.nz, ms: Math.round(now() - t0) }; }
    const memMB = (fine.positions.byteLength + fine.indices.byteLength + fine.faces.faceColor.byteLength) / 1048576;
    return { drawn: { triangles: drawn.triangles, colours: drawn.faces.colors.length, ms: Math.round(drawnMs), keyMs: r1(drawnKeyMs), closed: drawn.closed },
      fine: { triangles: fine.triangles, colours: fine.faces.colors.length, faceColor: fine.faces.faceColor.length, closed: fine.closed, atOnceMs: Math.round(fineAtOnceMs), atOnceSame: fineAtOnce.triangles === fine.triangles,
        slices: slices.length, longestSliceMs: r1(Math.max(...slices)), sumSlicesMs: Math.round(slices.reduce((a, b) => a + b, 0)), keyMs: r1(keyMs), key, inputMB: +memMB.toFixed(2) },
      clientMeshLevelOnFineInput: client, clientMeshLevelOnDrawnPiece: clientDrawn, heightsStage: heights, previewMeshTriangles: pv._mesh.geometry.index.array.length / 3,
      frameMeshes: pv._frameMeshes.map((m) => m.name), frameTemplate: S.P.frame?.templateId ?? null, previewGeometry: { before: previewBefore, after: geoHash() } };
  })()`);
  const KBs = 11 * 1024;
  const last = {};
  for (const m of meshes) last[m.level] = m;
  const levels = Object.fromEntries(Object.entries(last).map(([lv, m]) => [lv, { triangles: m.nt, corners: m.nv, ix: m.ix, chunks: m.chunks, colours: m.palLength, rawBytes: m.bytes, wireBytes: m.wire, parts: m.parts, bluetoothSecondsAt11KBs: +(m.wire / KBs).toFixed(1), ...(m.view ? { view: m.view, win: m.win } : {}) }]));
  // the long tasks around the sends: the client's model() cuts all its levels before the light one goes (one task just
  // before light arrives); the zoom cut runs between the pose event and the zoom level
  const lights = meshes.filter((m) => m.level === 'light'), zoom = meshes.filter((m) => m.level === 'zoom').at(-1);
  const before = (at, from) => longTasks.filter((x) => x.at >= from && x.at + x.ms <= at + 5).sort((a, b) => b.ms - a.ms)[0] ?? null;
  const fineAt = meshes.filter((m) => m.level === 'fine' && m.at > sendAt).at(0)?.at ?? null;
  const within = (from, to) => longTasks.filter((x) => x.at >= from && x.at <= to);
  const clientTasks = {
    oneSend: { triggerAt: sendAt, fineArrivedAt: fineAt, tasksOver50ms: fineAt ? within(sendAt, fineAt) : null, longest: fineAt ? before(fineAt, sendAt) : null },
    zoomCut: zoom ? { poseAt: zoomAt, zoomAt: zoom.at, tasksOver50ms: within(zoomAt, zoom.at), longest: before(zoom.at, zoomAt) } : null,
    levelCutsBeforeEachLight: lights.map((m) => ({ lightAt: m.at, longestTaskBefore: before(m.at, m.at - 8000) })),
    workers: await ev(`window.__workers`),
  };
  const out = { case: name, timing: t, levels, levelsInOrder: meshes.map((m) => `${m.level} ${m.nt} @${m.at}`), clientTasks, longTasksOver50ms: longTasks.filter((x) => x.ms > 50) };
  writeFileSync(path.join(OUT, `levels_${name}.json`), JSON.stringify(out, null, 1));
  console.log(name, JSON.stringify({ clientTasks, preview: t.previewGeometry, drawn: t.drawn, fine: t.fine, client: t.clientMeshLevelOnFineInput, clientDrawn: t.clientMeshLevelOnDrawnPiece, heights: t.heightsStage, levels }));
  return out;
}

/** The board's drawing (Mesh3D port, 067's) of each level it holds at `pose`, side by side. */
async function drawLevels(name, pose, title) {
  const res = await ev(`(async () => {
    const W = ${BOARD_W}, H = ${BOARD_H}, pose = ${JSON.stringify(pose)};
    const draw = (L) => {
      const raw = Uint8Array.from(atob(L.data), (c) => c.charCodeAt(0)), dv = new DataView(raw.buffer);
      const nv = L.nv, nt = L.nt, ix = L.ix, V = new Int16Array(nv * 3), Ti = new Uint32Array(nt * 3), FC = new Uint8Array(nt);
      for (let i = 0; i < nv * 3; i++) V[i] = dv.getInt16(i * 2, true);
      const t0 = nv * 6; for (let i = 0; i < nt * 3; i++) Ti[i] = ix === 2 ? dv.getUint16(t0 + i * 2, true) : dv.getUint32(t0 + i * 4, true);
      // chunks (0.75, SPEC 4.9): each chunk's indices count from its own first corner
      if (L.chunks) { let vb = 0, tb = 0; for (const [cv, ct] of L.chunks) { for (let i = tb * 3; i < (tb + ct) * 3; i++) Ti[i] += vb; vb += cv; tb += ct; } }
      const c0 = t0 + nt * 3 * ix; if (L.fc) for (let i = 0; i < nt; i++) FC[i] = raw[c0 + i];
      const pal = L.pal || [];
      const rgb565 = (c) => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31].map(Math.round);
      const D = Math.PI / 180, yaw = pose.yaw * D, pitch = pose.pitch * D;
      const s = Math.min(W / 1.44, H / 2) * 0.96 * pose.zoom, cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const sv = new Float32Array(nv * 3);
      for (let i = 0; i < nv; i++) {
        const x = V[i * 3] / 16000, y = V[i * 3 + 1] / 16000, z = V[i * 3 + 2] / 16000;
        const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw, y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
        sv[i * 3] = W / 2 + (x1 - pose.x) * s; sv[i * 3 + 1] = H / 2 - (y2 - pose.y) * s; sv[i * 3 + 2] = z2;
      }
      const BG = 0x18E3, shade = (c, i) => { const r = (c >> 11) & 31, g = (c >> 5) & 63, b = c & 31, k = 0.16 + 0.84 * i / 31; return ((Math.floor(r * k) << 11) | (Math.floor(g * k) << 5) | Math.floor(b * k)); };
      const buf = new Uint16Array(W * H).fill(BG), zb = new Uint16Array(W * H).fill(0xffff);
      const solid = (window.__espBoard.layouts.at(-1)?.pages.find((p) => p.id === 'esp.preview')?.items?.[0]?.solid) !== false;
      const Lx = -0.35, Ly = -0.45, Lz = 0.82, zs = 13000, zo = 2.5;
      for (let t = 0; t < nt; t++) {
        const a = Ti[t * 3], b = Ti[t * 3 + 1], c = Ti[t * 3 + 2];
        let A = [sv[a * 3], sv[a * 3 + 1], sv[a * 3 + 2]], B = [sv[b * 3], sv[b * 3 + 1], sv[b * 3 + 2]], C = [sv[c * 3], sv[c * 3 + 1], sv[c * 3 + 2]];
        const miny = Math.min(A[1], B[1], C[1]), maxy = Math.max(A[1], B[1], C[1]), minx = Math.min(A[0], B[0], C[0]), maxx = Math.max(A[0], B[0], C[0]);
        if (maxy < 0 || miny >= H || maxx < 0 || minx >= W) continue;
        let area = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
        if (solid && area >= 0) continue;
        if (Math.abs(area) < 1e-4) continue;
        if (area < 0) { const X = B; B = C; C = X; area = -area; }
        const ys = Math.max(0, Math.ceil(miny - 0.5)), ye = Math.min(H - 1, Math.floor(maxy - 0.5));
        if (ys > ye) continue;
        const ux = B[0] - A[0], uy = B[1] - A[1], uz = (B[2] - A[2]) * s, vx = C[0] - A[0], vy = C[1] - A[1], vz = (C[2] - A[2]) * s;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = nx * nx + ny * ny + nz * nz;
        let si = nl > 0 ? Math.trunc(Math.abs(nx * Lx + ny * Ly + nz * Lz) / Math.sqrt(nl) * 31) : 0; si = Math.max(0, Math.min(31, si));
        const col = shade(L.fc && pal.length ? pal[FC[t] < pal.length ? FC[t] : 0] : 0xDE55, si);
        const Ae = [B[1] - C[1], C[1] - A[1], A[1] - B[1]], Be = [C[0] - B[0], A[0] - C[0], B[0] - A[0]];
        const Ce = [B[0] * C[1] - C[0] * B[1], C[0] * A[1] - A[0] * C[1], A[0] * B[1] - B[0] * A[1]], iA = Ae.map((e) => (Math.abs(e) > 1e-6 ? 1 / e : 0));
        const ia = 1 / area, dzx = (Ae[0] * A[2] + Ae[1] * B[2] + Ae[2] * C[2]) * ia, dzy = (Be[0] * A[2] + Be[1] * B[2] + Be[2] * C[2]) * ia, dz0 = (Ce[0] * A[2] + Ce[1] * B[2] + Ce[2] * C[2]) * ia;
        for (let yy = ys; yy <= ye; yy++) {
          const cy = yy + 0.5; let lo = minx - 0.5, hi = maxx - 0.5;
          for (let e = 0; e < 3; e++) { const k = Be[e] * cy + Ce[e]; if (iA[e] > 0) lo = Math.max(lo, -k * iA[e] - 0.5); else if (iA[e] < 0) hi = Math.min(hi, -k * iA[e] - 0.5); else if (k < 0) { lo = 1; hi = 0; } }
          const xs = Math.max(0, Math.ceil(lo)), xe = Math.min(W - 1, Math.floor(hi));
          let z = dz0 + dzx * (xs + 0.5) + dzy * cy;
          for (let xx = xs; xx <= xe; xx++, z += dzx) {
            let d = Math.trunc((zo - z) * zs); d = d < 0 ? 0 : d > 65534 ? 65534 : d;
            if (d < zb[yy * W + xx]) { zb[yy * W + xx] = d; buf[yy * W + xx] = col; }
          }
        }
      }
      const bc = document.createElement('canvas'); bc.width = W; bc.height = H; const bg = bc.getContext('2d'), img = bg.createImageData(W, H);
      for (let i = 0; i < W * H; i++) img.data.set([...rgb565(buf[i]), 255], i * 4);
      bg.putImageData(img, 0, 0);
      return bc;
    };
    const B = window.__espBoard.levels, names = ['light', 'full', 'fine', 'zoom'].filter((k) => B[k]);
    const sx = 2, gap = 14, head = 44, out = document.createElement('canvas');
    out.width = names.length * (W * sx + gap); out.height = H * sx + head;
    const og = out.getContext('2d'); og.fillStyle = '#fff'; og.fillRect(0, 0, out.width, out.height); og.imageSmoothingEnabled = false;
    og.fillStyle = '#000'; og.font = '14px sans-serif'; og.fillText(${JSON.stringify(title)} + ' -- pose yaw ' + pose.yaw + ' pitch ' + pose.pitch + ' zoom ' + pose.zoom + ' at (' + pose.x + ', ' + pose.y + ')', 4, 16);
    names.forEach((k, i) => { og.drawImage(draw(B[k]), i * (W * sx + gap), head, W * sx, H * sx); og.fillStyle = '#000'; og.font = '13px sans-serif'; og.fillText(k + ': ' + B[k].nt + ' triangles' + (k === 'zoom' ? ' (the part seen)' : ''), i * (W * sx + gap) + 4, 36); });
    return { png: out.toDataURL('image/png').split(',')[1], drawn: names };
  })()`);
  writeFileSync(path.join(OUT, `fine_vs_full_${name}.png`), Buffer.from(res.png, 'base64'));
  console.log('drew', name, res.drawn);
}

const all = {};
const ZOOM = { yaw: 0, pitch: 0, zoom: 3, x: 0, y: 0 };

// 1. the default terrain
await load({ fw: '0.79' });
console.log('link', await espOnLinked());
await levelAfter('full', 0); await levelAfter('fine', 0, 20);
all.default_terrain = await measure('default_terrain', ZOOM);
await drawLevels('default_terrain', ZOOM, 'default terrain');

// 2. a framed board with a painted Vector layer (template_1 + a coloured Shape Lattice)
await load({ fw: '0.79' });
console.log('link (vector)', await espOnLinked());
await levelAfter('full', 0);
let n = await levelCount('full');
const scen = await buildEdgeColourScenario(ev, sleep, { template: 'template_1' });
await click('editorApply', 4000);
await click('viewMode_3d', 3000);
await ready();
// the frame through the Frame panel's own edit (the scenario's select change leaves no frame mesh in the 3D here)
const frameSet = await ev(`(async () => { const F = await import('/b-spline-gen/html/main/frame-panel.js'); F.editFrameNow({ templateId: 'template_1', params: {} }); await new Promise((r) => setTimeout(r, 3000)); return window.__preview._frameMeshes.map((m) => m.name); })()`);
console.log('frame meshes', frameSet);
await ready();
await levelAfter('full', n); await sleep(3000);
const ZV = { yaw: 0, pitch: 0, zoom: 3, x: 0.35, y: 0.6 };
all.framed_vector = await measure('framed_vector', ZV);
all.framed_vector.steps = [JSON.stringify(scen)];
writeFileSync(path.join(OUT, 'levels_framed_vector.json'), JSON.stringify(all.framed_vector, null, 1));
await drawLevels('framed_vector', ZV, 'framed board + painted Vector layer');

// 3. a brick wall (the Brick layer's Wall tool)
async function brickWall(cfg) {
  await load(cfg);
  console.log('link (bricks)', await espOnLinked());
  await levelAfter('full', 0);
  const n0 = await levelCount('full');
  const steps = [];
  steps.push(await click('viewMode_2d', 3000));
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  steps.push(await click('editorLayerStackAddBtn', 600));
  steps.push(await click('editorLayerStackAdd_brick', 2500));
  steps.push(await click('brickTool_wall', 900));
  steps.push(await click('brickGenerate', 4000));
  steps.push(await click('editorApply', 4000));
  steps.push(await click('viewMode_3d', 3000));
  await ready();
  await levelAfter('full', n0); await sleep(3000);
  return steps;
}
let steps = await brickWall({ fw: '0.79' });
all.brick_wall = await measure('brick_wall', ZOOM);
all.brick_wall.steps = steps;
writeFileSync(path.join(OUT, 'levels_brick_wall.json'), JSON.stringify(all.brick_wall, null, 1));
await drawLevels('brick_wall', ZOOM, 'brick wall');

// 4. the same brick wall where no Worker can start: the client cuts on the page (its fallback): the stall it costs
steps = await brickWall({ fw: '0.79', noWorker: true });
all.brick_wall_no_worker = await measure('brick_wall_no_worker', ZOOM);
all.brick_wall_no_worker.steps = steps;
writeFileSync(path.join(OUT, 'levels_brick_wall_no_worker.json'), JSON.stringify(all.brick_wall_no_worker, null, 1));

// 5. a blob: Worker from a file:// page (as Fusion's palette loads bspline_gen_palette.html: file:///...?host=fusion), in
// this Chrome: does it start and answer? (Fusion's own QtWebEngine is not run here)
await send('Page.navigate', { url: 'file:///' + path.join(REPO, 'bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html').replace(/\\/g, '/') + '?host=fusion' });
await sleep(2500);
const fileWorker = await ev(`(async () => {
  const out = { origin: location.origin, href: location.href.split('?')[0].slice(0, 12) };
  try {
    const w = new Worker(URL.createObjectURL(new Blob(['onmessage = (e) => postMessage(e.data * 2)'], { type: 'text/javascript' })));
    out.answer = await new Promise((r) => { w.onmessage = (e) => r(e.data); w.onerror = (e) => r('error: ' + (e.message || 'worker error')); w.postMessage(21); setTimeout(() => r('no answer in 3 s'), 3000); });
    w.terminate();
  } catch (e) { out.answer = 'threw: ' + e.message; }
  out.csp = [...document.querySelectorAll('meta[http-equiv]')].map((m) => m.httpEquiv + ': ' + m.content);
  return out;
})()`);
console.log('file:// blob worker', JSON.stringify(fileWorker));
writeFileSync(path.join(OUT, 'worker_check.json'), JSON.stringify({ httpPage: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.clientTasks.workers])), filePage: fileWorker }, null, 1));

writeFileSync(path.join(OUT, 'timing.json'), JSON.stringify(Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.timing])), null, 1));
console.log('errors', pageErrors.slice(0, 5));
writeFileSync(path.join(OUT, 'page_errors.json'), JSON.stringify(pageErrors, null, 1));
ws.close();
process.exit(0);
