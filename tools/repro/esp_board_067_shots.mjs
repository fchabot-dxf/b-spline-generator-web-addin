// ESP board Palette 0.67 evidence (esp-board-067): the REAL app in headless Chrome, a FAKE board (the page's WebSocket
// answers like the device; nothing goes to esp32-lab.local or the cloud), as tools/repro/esp_board_065_shots.mjs:
//   1  FULL COLOUR: on a fw 0.67 board the piece goes with per-face colours (the client's colors + faceColor, on the wire
//      the first part's `pal` (RGB565) + `fc: true` and one colour byte a triangle after the indices). The fake board
//      keeps the bytes it got; the probe decodes the full level and draws it with a port of the board's own Mesh3D
//      (esp32-lab libraries/Panel/src/Mesh3D.h at 9f38eff: yaw about y then pitch about x, orthographic, scale
//      min(w / 1.44, h / 2) * 0.96 * zoom, the light (-0.35, -0.45, 0.82), 32 shades a colour 0.16 + 0.84 i / 31,
//      faces turned away skipped when solid, z-buffered) beside the app's own 3D (a screenshot of its canvas), for
//      the default terrain, a brick wall (the Brick layer's Wall tool) and a painted Vector layer (a frame + a Shape
//      Lattice with coloured rails / ties / nodes: tools/repro/_edge_colour_scenario.mjs). Colours are compared by
//      SAMPLING PIXELS: for the palette colours covering the most of the board's drawing, a pixel the board drew in that
//      colour, its triangle's centre taken back to the app's world, projected with the app's camera (a raycast says
//      whether the app sees that point) and the app's pixel there: face_colours_<case>.json.
//   2  the Preview page's layout on a 0.67 board (no zoom row, the model `fill`, the START pose) and on a 0.65 one (the
//      row as before): layout_fw067.json / layout_fw065.json
//   3  hold to reset: the board's own hold sends its final pose (the item's: the start pose) then a hold event; the
//      app's link.set / values after it: hold_reset.json
//   node tools/repro/esp_board_067_shots.mjs [outdir] [httpPort] [cdpPort]
// Serves bspline-frame-builder/ with tools/brick-matrix/serve.py; Chrome headless + hidden. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEdgeColourScenario } from './_edge_colour_scenario.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(REPO, '.evidence/esp-board-067'));
const HP = Number(process.argv[3] || 8877), CDP = Number(process.argv[4] || 9477);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(REPO, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `esp-board-067-chrome-${CDP}`);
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
// before any page script: storage cleared, a seeded Math.random, the fake board (it keeps the mesh bytes it gets)
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const SS = sessionStorage;
  try { localStorage.clear(); } catch (e) {}
  let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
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
          this.reply({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)', fw: c.fw || '0.67' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, ...(c.sizes ? { sizes: c.sizes } : {}), max: 65536 });
          this.reply({ t: 'kept', models: {} });
        }
        if (m.t === 'mesh') {
          if (m.use) { this.reply({ t: 'meshed', id: m.id, key: m.key, have: false }); continue; }
          if (!m.data) continue;
          if (m.nv !== undefined) { this.level = { id: m.id, level: m.level, key: m.key, nv: m.nv, nt: m.nt, ix: m.ix, fc: !!m.fc, pal: m.pal || null, parts: [] }; }
          this.level.parts.push(m.data);
          if (!m.more) {
            const L = this.level, bin = L.parts.map((p) => atob(p)).join('');
            window.__espBoard.levels[L.level] = { ...L, bytes: bin.length, data: btoa(bin), parts: L.parts.length };
            window.__espBoard.meshes.push({ level: L.level, key: L.key, nv: L.nv, nt: L.nt, fc: L.fc, palLength: L.pal ? L.pal.length : 0, bytes: bin.length, at: Math.round(performance.now()) });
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
/** Wait for a full level whose mesh count grew past `n`, then a quiet second. */
async function meshAfter(n) {
  for (let i = 0; i < 160; i++) {
    const k = await ev(`window.__espBoard.meshes.filter((m) => m.level === 'full').length`);
    if (k > n) break;
    await sleep(500);
  }
  await sleep(1500);
}
const fullCount = () => ev(`window.__espBoard.meshes.filter((m) => m.level === 'full').length`);
const PREVIEW_NOW = `(() => { const L = window.__espBoard.layouts.at(-1); return { rev: L && L.rev, page: L && L.pages.find((p) => p.id === 'esp.preview') }; })()`;

// the board's drawing (Mesh3D port) of the full level the fake board holds, and the colour comparison with the app's 3D
const BOARD_W = 232, BOARD_H = 282; // the model's box on a 240 x 320 board: the page's width less its pads; `fill` = the view less PAD x 2 and GAP
async function boardVsApp(name) {
  // the app's 3D canvas, as the page shows it
  const rect = await ev(`(() => { const r = window.__preview._renderer.domElement.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  await ev(`(() => { const p = window.__preview; p._renderer.render(p._scene, p._camera); return 1; })()`);
  await sleep(300);
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h, scale: 1 } });
  writeFileSync(path.join(OUT, `app_3d_${name}.png`), Buffer.from(shot.result.data, 'base64'));
  const res = await ev(`(async () => {
    const E = await import('/b-spline-gen/html/main/esp-panel.js');
    const pv = window.__preview, T = window.THREE, L = window.__espBoard.levels.full, pose = E.BOARD_START_POSE;
    const raw = Uint8Array.from(atob(L.data), (c) => c.charCodeAt(0)), dv = new DataView(raw.buffer);
    const nv = L.nv, nt = L.nt, ix = L.ix, V = new Int16Array(nv * 3), Ti = new Uint32Array(nt * 3), FC = new Uint8Array(nt);
    for (let i = 0; i < nv * 3; i++) V[i] = dv.getInt16(i * 2, true);
    const t0 = nv * 6; for (let i = 0; i < nt * 3; i++) Ti[i] = ix === 2 ? dv.getUint16(t0 + i * 2, true) : dv.getUint32(t0 + i * 4, true);
    const c0 = t0 + nt * 3 * ix; if (L.fc) for (let i = 0; i < nt; i++) FC[i] = raw[c0 + i];
    const pal = L.pal || [];
    const rgb565 = (c) => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31].map(Math.round);
    // ---- Mesh3D (9f38eff) ----
    const W = ${BOARD_W}, H = ${BOARD_H}, D = Math.PI / 180, yaw = pose.yaw * D, pitch = pose.pitch * D, zoom = pose.zoom;
    const s = Math.min(W / 1.44, H / 2) * 0.96 * zoom, cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const sv = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      const x = V[i * 3] / 16000, y = V[i * 3 + 1] / 16000, z = V[i * 3 + 2] / 16000;
      const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw, y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      sv[i * 3] = W / 2 + (x1 - pose.x) * s; sv[i * 3 + 1] = H / 2 - (y2 - pose.y) * s; sv[i * 3 + 2] = z2;
    }
    const BG = 0x18E3, shade = (c, i) => { const r = (c >> 11) & 31, g = (c >> 5) & 63, b = c & 31, k = 0.16 + 0.84 * i / 31; return ((Math.floor(r * k) << 11) | (Math.floor(g * k) << 5) | Math.floor(b * k)); };
    const buf = new Uint16Array(W * H).fill(BG), zb = new Uint16Array(W * H).fill(0xffff), who = new Int32Array(W * H).fill(-1);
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
      const base = L.fc && pal.length ? pal[FC[t] < pal.length ? FC[t] : 0] : 0xDE55;
      const col = shade(base, si);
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
          if (d < zb[yy * W + xx]) { zb[yy * W + xx] = d; buf[yy * W + xx] = col; who[yy * W + xx] = t; }
        }
      }
    }
    // ---- the picture: the board's drawing (x2) beside the app's 3D ----
    const app = await new Promise((r) => { const im = new Image(); im.onload = () => r(im); im.src = 'data:image/png;base64,${shot.result.data}'; });
    const ac = document.createElement('canvas'); ac.width = app.width; ac.height = app.height; const ag = ac.getContext('2d'); ag.drawImage(app, 0, 0);
    const appPx = ag.getImageData(0, 0, ac.width, ac.height).data;
    const bc = document.createElement('canvas'); bc.width = W; bc.height = H; const bg = bc.getContext('2d'), img = bg.createImageData(W, H);
    for (let i = 0; i < W * H; i++) { const [r, g, b] = rgb565(buf[i]); img.data.set([r, g, b, 255], i * 4); }
    bg.putImageData(img, 0, 0);
    // ---- sampling: the palette colours covering the most of the board's drawing ----
    const byIdx = new Map();
    // a pixel inside its colour (its 5 x 5 neighbours the same colour): not an edge, where one pixel is half of each
    const idxAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H || who[y * W + x] < 0 ? -1 : FC[who[y * W + x]]);
    const inside = (i) => { const x = i % W, y = Math.floor(i / W), k = idxAt(x, y); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (idxAt(x + dx, y + dy) !== k) return false; return true; };
    for (let i = 0; i < W * H; i++) { if (who[i] < 0) continue; const k = FC[who[i]]; const e = byIdx.get(k) || { n: 0, px: [], inner: [] }; e.n++; e.px.push(i); if (inside(i)) e.inner.push(i); byIdx.set(k, e); }
    const top = [...byIdx.entries()].sort((x, y) => y[1].n - x[1].n).slice(0, 8);
    // the board frame -> the app's world (meshLevel's fit, undone; the roll undone)
    const m = pv.boardMesh(), P = m.positions, I = m.indices;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < I.length; k++) for (let a = 0; a < 3; a++) { const v = P[I[k] * 3 + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
    const ctr = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2), sc = 16000 / Math.max((hi[0] - lo[0]) / 1.44, (hi[1] - lo[1]) / 2, 1e-9);
    const toWorld = (q) => { const x = q[0] / sc + ctr[0], y = q[1] / sc + ctr[1], z = q[2] / sc + ctr[2]; return m.roll ? [y, -x, z] : [x, y, z]; };
    const cam = pv._camera, rc = new T.Raycaster(), targets = [pv._mesh, ...pv._frameMeshes].filter(Boolean);
    // the hue / chroma of a colour: its direction (r, g, b) / (r + g + b), lighting aside (both renderers shade it)
    const dir = (c) => { const s3 = c[0] + c[1] + c[2] || 1; return c.map((v) => +(v / s3).toFixed(3)); };
    const hexOf = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
    const samples = [];
    for (const [k, e] of top) {
      const mx = e.px.reduce((s2, i) => s2 + (i % W), 0) / e.n, my = e.px.reduce((s2, i) => s2 + Math.floor(i / W), 0) / e.n;
      // pixels inside that colour, nearest its middle first; up to 5 the app sees too, 6 px apart on the board
      const order = (e.inner.length ? e.inner : e.px).slice().sort((i1, i2) => ((i1 % W - mx) ** 2 + (Math.floor(i1 / W) - my) ** 2) - ((i2 % W - mx) ** 2 + (Math.floor(i2 / W) - my) ** 2));
      const points = [];
      for (const i of order.slice(0, 3000)) {
        if (points.length >= 5) break;
        if (points.some((p) => (p.boardAt[0] - i % W) ** 2 + (p.boardAt[1] - Math.floor(i / W)) ** 2 < 36)) continue;
        const t = who[i], q = [0, 1, 2].map((a) => (V[Ti[t * 3] * 3 + a] + V[Ti[t * 3 + 1] * 3 + a] + V[Ti[t * 3 + 2] * 3 + a]) / 3);
        const w = new T.Vector3(...toWorld(q)), ndc = w.clone().project(cam);
        if (Math.abs(ndc.x) > 0.98 || Math.abs(ndc.y) > 0.98) continue;
        rc.setFromCamera(new T.Vector2(ndc.x, ndc.y), cam);
        const hit = rc.intersectObjects(targets, false)[0];
        if (!hit || hit.point.distanceTo(w) > 0.03) continue; // the app does not see that point (hidden or another part in front)
        const ax = Math.round((ndc.x + 1) / 2 * ac.width), ay = Math.round((1 - ndc.y) / 2 * ac.height), o = (ay * ac.width + ax) * 4;
        const appRgb = [appPx[o], appPx[o + 1], appPx[o + 2]], boardRgb = rgb565(buf[i]);
        const bd = dir(boardRgb), ad = dir(appRgb);
        points.push({ boardAt: [i % W, Math.floor(i / W)], boardRgb, appAt: [ax, ay], appRgb, hitPart: hit.object.name || 'terrain', hueDiff: +Math.max(...bd.map((v, j) => Math.abs(v - ad[j]))).toFixed(3) });
        bg.strokeStyle = '#ff00ff'; bg.lineWidth = 1; bg.strokeRect(i % W - 3, Math.floor(i / W) - 3, 7, 7);
        ag.strokeStyle = '#ff00ff'; ag.lineWidth = 2; ag.strokeRect(ax - 6, ay - 6, 13, 13);
      }
      const diffs = points.map((p) => p.hueDiff).sort((a, b) => a - b);
      const fc = rgb565(pal[k]);
      samples.push({ faceColour: hexOf(fc), faceDir: dir(fc), paletteIndex: k, boardPixels: e.n, points, medianHueDiff: diffs.length ? diffs[diffs.length >> 1] : null,
        ...(points.length ? {} : { why: 'the app sees none of its first 3000 points' }) });
    }
    const out = document.createElement('canvas'); const sx = 2, gap = 16, head = 26;
    const appScale = Math.min(1, (H * sx) / ac.height); const aw = Math.round(ac.width * appScale), ah = Math.round(ac.height * appScale);
    out.width = W * sx + gap + aw; out.height = Math.max(H * sx, ah) + head;
    const og = out.getContext('2d'); og.fillStyle = '#fff'; og.fillRect(0, 0, out.width, out.height);
    og.imageSmoothingEnabled = false; og.drawImage(bc, 0, head, W * sx, H * sx); og.imageSmoothingEnabled = true; og.drawImage(ac, W * sx + gap, head, aw, ah);
    og.fillStyle = '#000'; og.font = '13px sans-serif';
    og.fillText('the board (Mesh3D port, per-face colours, ' + pal.length + ' colours, x2)', 4, 17); og.fillText("the app's 3D", W * sx + gap + 4, 17);
    return { png: out.toDataURL('image/png').split(',')[1], nv, nt, fc: L.fc, palLength: pal.length, key: L.key, bytes: L.bytes, parts: L.parts, samples, board: { w: W, h: H, solid, pose } };
  })()`);
  writeFileSync(path.join(OUT, `board_vs_app_${name}.png`), Buffer.from(res.png, 'base64'));
  delete res.png;
  const faces = await ev(`(() => { const m = window.__preview.boardMesh({ colours: true }); return { triangles: m.triangles, colours: m.faces.colors.length, exact: m.faces.exact, distinct: m.faces.distinct, first: m.faces.colors.slice(0, 12) }; })()`);
  const t0 = Date.now(); await ev(`(() => { window.__preview.boardMesh({ colours: true }); return 1; })()`); const ms = Date.now() - t0;
  const out = { case: name, appFaces: faces, boardMeshWithColoursMs: ms, ...res };
  writeFileSync(path.join(OUT, `face_colours_${name}.json`), JSON.stringify(out, null, 1));
  console.log(name, JSON.stringify({ nt: res.nt, pal: res.palLength, fc: res.fc, key: res.key, faces, ms, samples: res.samples.map((x) => ({ c: x.faceColour, n: x.points.length, med: x.medianHueDiff, parts: [...new Set(x.points.map((p) => p.hitPart))] })) }));
  return out;
}

const SIZES = ['xxsmall', 'xsmall', 'small', 'normal', 'large'];
const click = (elId, wait = 1200) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);

// 2a. a 0.65 board: the row as before
await load({ fw: '0.65', sizes: SIZES });
console.log('fw 0.65 link', await espOnLinked());
await meshAfter(0);
const l65 = await ev(PREVIEW_NOW);
const m65 = await ev(`window.__espBoard.meshes`);
writeFileSync(path.join(OUT, 'layout_fw065.json'), JSON.stringify({ board: { fw: '0.65', sizes: SIZES }, ...l65, meshesSent: m65 }, null, 1));

// 1a + 2b + 3. a 0.67 board: the default terrain
await load({ fw: '0.67', sizes: SIZES });
console.log('fw 0.67 link', await espOnLinked());
await meshAfter(0);
const l67 = await ev(PREVIEW_NOW);
writeFileSync(path.join(OUT, 'layout_fw067.json'), JSON.stringify({ board: { fw: '0.67', sizes: SIZES }, ...l67, meshesSent: await ev(`window.__espBoard.meshes`) }, null, 1));
const terrain = await boardVsApp('default_terrain');

// 3. hold to reset: the board turned (a final pose), then its hold: the final pose (the item's), then a hold event
const hold = await ev(`(async () => {
  const B = window.__espBoard, E = await import('/b-spline-gen/html/main/esp-panel.js'), rev = () => B.layouts.at(-1).rev;
  const event = (m) => B.ws.reply({ t: 'event', rev: rev(), id: 'piece', ...m });
  const wait = () => new Promise((r) => setTimeout(r, 300));
  const n0 = B.sets.length;
  event({ kind: 'pose', yaw: 40, pitch: -8, zoom: 2, x: 0.25, y: -0.5, final: true }); await wait();
  const afterTurn = B.sets.slice(n0).map((m) => m.values);
  const n1 = B.sets.length;
  event({ kind: 'pose', ...E.BOARD_START_POSE, final: true }); await wait();
  event({ kind: 'hold' }); await wait();
  const afterHold = B.sets.slice(n1).map((m) => m.values);
  const s = ${SESSION};
  return { startPose: E.BOARD_START_POSE, layoutItemPose: (({ yaw, pitch, zoom, x, y }) => ({ yaw, pitch, zoom, x, y }))(B.layouts.at(-1).pages.find((p) => p.id === 'esp.preview').items[0]),
    setsAfterTheTurn: afterTurn, setsAfterTheHold: afterHold, linked: s.status.state };
})()`);
writeFileSync(path.join(OUT, 'hold_reset.json'), JSON.stringify(hold, null, 1));
console.log('hold', JSON.stringify(hold));

// 1b. a brick wall (the editor's own buttons), back in 3D
let n = await fullCount();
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
await meshAfter(n);
const brick = await boardVsApp('brick_wall');
brick.steps = steps;

// 1c. a painted Vector layer: a frame + a Shape Lattice, its rails / ties / nodes coloured (a fresh board)
await load({ fw: '0.67', sizes: SIZES });
console.log('fw 0.67 link (vector)', await espOnLinked());
await meshAfter(0);
n = await fullCount();
const scen = await buildEdgeColourScenario(ev, sleep, { template: 'template_1' });
const vsteps = [JSON.stringify(scen)];
vsteps.push(await click('editorApply', 4000));
vsteps.push(await click('viewMode_3d', 3000));
await ready();
await meshAfter(n);
const vector = await boardVsApp('vector_lattice');
vector.steps = vsteps;
writeFileSync(path.join(OUT, 'face_colours_brick_wall.json'), JSON.stringify(brick, null, 1));
writeFileSync(path.join(OUT, 'face_colours_vector_lattice.json'), JSON.stringify(vector, null, 1));

console.log('layouts', JSON.stringify({ fw065: l65.page?.items?.map((i) => ({ type: i.type, size: i.size, height: i.height, fill: i.fill })), fw067: l67.page?.items?.map((i) => ({ type: i.type, fill: i.fill, height: i.height, yaw: i.yaw, pitch: i.pitch })) }));
console.log('errors', pageErrors.slice(0, 5));
writeFileSync(path.join(OUT, 'page_errors.json'), JSON.stringify(pageErrors, null, 1));
ws.close();
process.exit(0);
