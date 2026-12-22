// ESP board 'model' widget (esp32-lab SPEC 4.9 / 5.2) evidence: what the board would get, from the REAL app in headless
// Chrome, never a board. For three boards (the default terrain, the Hourglass frame, a brick wall in it) the live preview's
// TerrainPreview.boardMesh() -- the merged piece main/esp-panel.js sends with link.model -- is
//   * run through the vendored client's own meshLevel (the levels the client sends: light 5000, Bluetooth full 25 000),
//   * dumped as a binary STL of the Bluetooth full level (board units: +-1 = 16000 steps; x right, y up, z to the viewer),
//   * drawn the way the board's Mesh3D draws it (esp32-lab libraries/Panel/src/Mesh3D.h draw: turned by yaw about y, then
//     pitch about x; orthographic, scale min(w / 1.44, h / 2) * 0.96 * zoom; faces turned away skipped when solid) from
//     main/esp-panel.js BOARD_START_POSE into the board's 232 x 242 box, beside the retired picture render's standing shot,
//   * measured: triangles, corners, bounds, closed or not (the widget's `solid`), the roll.
//   node tools/repro/esp_board_model_shots.mjs <outdir> [httpPort] [cdpPort]
// Serves bspline-frame-builder/ with tools/brick-matrix/serve.py; Chrome headless + hidden. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(REPO, '.evidence/esp-board-model'));
const HP = Number(process.argv[3] || 8871), CDP = Number(process.argv[4] || 9471);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(REPO, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `esp-board-model-chrome-${CDP}`);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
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
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()' });
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });

const ST = `await import('/b-spline-gen/html/core/state.js')`;
const settle = async () => {
  for (let i = 0; i < 90; i++) {
    const a = await ev(`(async()=>(${ST}).lastResultGeneration)()`); await sleep(1200);
    const b = await ev(`(async()=>(${ST}).lastResultGeneration)()`);
    if (a === b && i > 0) return;
  }
};
const click = (elId, wait = 1200) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
async function fresh() {
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await ev('localStorage.clear(); sessionStorage.clear()'); await send('Page.reload'); await sleep(1500);
  for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  for (let i = 0; i < 120; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
  await settle();
}

// In the page: the piece (boardMesh), its levels (the client's meshLevel), stats, an STL of the Bluetooth full level and
// the board's drawing from the start pose (Mesh3D's own math, with three.js), beside the retired standing picture.
const OLD = (name) => { const f = path.join(REPO, '.evidence/esp-board-render', name); return existsSync(f) ? 'data:image/png;base64,' + readFileSync(f).toString('base64') : null; };
const PIECE = (oldPng) => `(async()=>{
  const C = await import('/b-spline-gen/html/main/esp-panel-vendor/espPanel.js');
  const E = await import('/b-spline-gen/html/main/esp-panel.js');
  const pv = window.__preview, T = window.THREE;
  const m = pv.boardMesh();
  const light = C.meshLevel(m.positions, m.indices, 5000), full = C.meshLevel(m.positions, m.indices, 25000), all = C.meshLevel(m.positions, m.indices, Infinity);
  // the STL of the Bluetooth full level (board units)
  const L = full, k = 1 / 16000, buf = new ArrayBuffer(84 + 50 * L.nt), dv = new DataView(buf);
  dv.setUint32(80, L.nt, true);
  for (let t = 0; t < L.nt; t++) {
    const o = 84 + t * 50, p = [0, 1, 2].map((c) => [0, 1, 2].map((a) => L.v[L.t[t * 3 + c] * 3 + a] * k));
    const u = p[1].map((v, a) => v - p[0][a]), w = p[2].map((v, a) => v - p[0][a]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
    n.forEach((v, a) => dv.setFloat32(o + a * 4, v / l, true));
    p.forEach((q, c) => q.forEach((v, a) => dv.setFloat32(o + 12 + c * 12 + a * 4, v, true)));
  }
  let bin = ''; const bytes = new Uint8Array(buf); for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  // the board's drawing: Mesh3D.h draw -- x1 = R_y(yaw) then R_x(pitch); screen x right, y up; ortho scale min(w/1.44, h/2)*0.96*zoom
  const W = 232, H = 242, pose = E.BOARD_START_POSE, D = Math.PI / 180, s = Math.min(W / 1.44, H / 2) * 0.96 * pose.zoom;
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(Float32Array.from(L.v, (v) => v * k), 3));
  geo.setIndex(new T.BufferAttribute(Uint32Array.from(L.t), 1));
  geo.computeVertexNormals();
  const mat = new T.MeshLambertMaterial({ color: 0xdecaaa, flatShading: true, side: m.closed ? T.FrontSide : T.DoubleSide });
  const mesh = new T.Mesh(geo, mat);
  mesh.rotation.set(pose.pitch * D, pose.yaw * D, 0, 'XYZ'); // three's XYZ: p' = Rx(pitch) Ry(yaw) p, Mesh3D's order
  const scene = new T.Scene(); scene.add(mesh); scene.add(new T.AmbientLight(0xffffff, 0.45));
  const sun = new T.DirectionalLight(0xffffff, 0.7); sun.position.set(0.3, 0.6, 1); scene.add(sun);
  const cam = new T.OrthographicCamera(-W / 2 / s + pose.x, W / 2 / s + pose.x, H / 2 / s + pose.y, -H / 2 / s + pose.y, -10, 10);
  cam.position.set(0, 0, 5); cam.lookAt(0, 0, 0);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const r = new T.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true }); r.setClearColor(0x303540, 1); r.render(scene, cam);
  // side by side: the board's own drawing | the retired picture render (standing) where there is one
  const old = ${oldPng ? JSON.stringify(oldPng) : 'null'};
  const img = old ? await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = old; }) : null;
  const out = document.createElement('canvas'); out.width = img ? W + 16 + Math.round(img.width * H / img.height) : W; out.height = H + 22;
  const g = out.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height);
  g.drawImage(cv, 0, 22); g.fillStyle = '#000'; g.font = '12px sans-serif'; g.fillText('model widget, start pose', 2, 14);
  if (img) { g.drawImage(img, W + 16, 22, out.width - W - 16, H); g.fillText('retired picture (standing)', W + 18, 14); }
  r.dispose();
  return { stl: btoa(bin), png: out.toDataURL('image/png').split(',')[1],
    stats: { triangles: m.triangles, corners: m.positions.length / 3, closed: m.closed, roll: m.roll, solid: m.closed,
      boundsIn: { min: m.min.map((v) => +v.toFixed(3)), max: m.max.map((v) => +v.toFixed(3)) },
      levels: { light: [light.nv, light.nt], bluetoothFull: [full.nv, full.nt], wifiFull: [all.nv, all.nt] },
      bluetoothFullBytes: full.v.byteLength + full.t.byteLength, wifiFullBytes: all.v.byteLength + all.t.byteLength,
      geometryRev: pv.geometryRev, pose,
      parts: await (async () => { const B = await import('/b-spline-gen/html/core/preview/board-mesh.js');
        return B.boardMeshParts(pv._mesh, pv._frameMeshes).map((q) => { const x = B.mergeBoardMesh([q]); return { name: q.name || 'terrain', triangles: x.triangles, closed: x.closed }; }); })(),
      meshIsSolid: pv._meshIsSolid, adaptive: !!pv._mesh.geometry.userData?.adaptive } };
})()`;
const report = { pageErrors, boards: {} };
async function dump(name, oldShot) {
  await settle();
  const r = await ev(PIECE(OLD(oldShot)));
  if (!r) { report.boards[name] = 'no result'; console.log(name, 'no result'); return; }
  writeFileSync(path.join(OUT, `${name}.stl`), Buffer.from(r.stl, 'base64'));
  writeFileSync(path.join(OUT, `${name}_start_pose.png`), Buffer.from(r.png, 'base64'));
  report.boards[name] = r.stats;
  console.log(name, JSON.stringify(r.stats));
}

// 1. the default terrain (a fresh board, seeded)
await fresh();
await dump('terrain', 'board_terrain_standing.png');
// 2. the Hourglass frame (template 18) on that board
report.frameSet = await ev(`(async()=>{ const sel = document.getElementById('frameTemplate'); if (!sel) return 'MISSING';
  sel.value = 'template_18'; sel.dispatchEvent(new Event('change')); await new Promise((r)=>setTimeout(r,2500));
  return JSON.stringify({ value: sel.value, frameMeshes: (window.__preview._frameMeshes || []).map((m) => m.name) }); })()`);
await dump('frame_hourglass', 'board_frame_template18_standing.png');
// 3. a brick wall in that frame: the Brick layer's Wall tool, Generate, Apply (the editor's own buttons)
const steps = [];
steps.push(await click('viewMode_2d', 3000));
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
steps.push(await click('editorLayerStackAddBtn', 600));
steps.push(await click('editorLayerStackAdd_brick', 2500));
steps.push(await click('brickTool_wall', 900));
steps.push(await click('brickGenerate', 4000));
steps.push(await click('editorApply', 4000));
report.brickSteps = steps;
await dump('brick_wall', 'board_brick_wall_standing.png');
writeFileSync(path.join(OUT, 'mesh-stats.json'), JSON.stringify(report, null, 1));
console.log('frame', report.frameSet, 'brick steps', steps.join(','), 'errors', pageErrors.slice(0, 3));
ws.close();
process.exit(0);
