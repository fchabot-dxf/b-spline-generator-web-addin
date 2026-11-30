// STL DOWNLOAD (Fred 2026-11-30) evidence: the wizard's Download STL tapped for real on the default board, the .stl read
// back from disk, opened in three.js's own STLLoader in a viewer page and shot beside the app's 3D view; the export panel
// with the STL units at 1400 and 390 px; sizes + build times at Mega Ultra (0.05) and Ultimate (0.03).
//   node tools/repro/stl_export_shots.mjs <outdir> <httpPort> [cdpPort]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <httpPort>. Chrome is headless + hidden; its pid is
// printed and it is killed at the end (only that pid). Timings: run through tools/heavy-run.ps1.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, readdirSync, readFileSync, statSync, rmSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8811', CDP = Number(process.argv[4] || 9417);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const DL = path.join(OUT, 'downloads');
mkdirSync(DL, { recursive: true });
const profile = path.join(OUT, `chrome-${CDP}`);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1400,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stop = () => { try { execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', stop);

let wsUrl;
for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(path.join(OUT, `${n}.png`), Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()' });

const ST = `await import('/b-spline-gen/html/core/state.js')`;
const settle = async () => {
  for (let i = 0; i < 90; i++) {
    const a = await ev(`(async()=>(${ST}).lastResultGeneration)()`); await sleep(1200);
    const b = await ev(`(async()=>(${ST}).lastResultGeneration)()`);
    if (a === b && i > 0) return;
  }
};
async function load(w, h, mobile, fresh) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 90 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  if (fresh) {
    await ev('localStorage.clear(); sessionStorage.clear()'); await send('Page.reload'); await sleep(1500);
    for (let i = 0; i < 90 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  }
  await settle();
}
/** A REAL tap (CDP mouse, or touch on a mobile viewport) at the centre of #id; 'ok' or why not. */
async function realTap(idv, mobile) {
  const r = await ev(`(()=>{ const el=document.getElementById(${JSON.stringify(idv)}); if(!el) return null; el.scrollIntoView({block:'center'}); const b=el.getBoundingClientRect(); const x=b.left+b.width/2, y=b.top+b.height/2; const hit=document.elementFromPoint(x,y); return { x, y, w:b.width, h:b.height, hit: !!hit && (hit===el || el.contains(hit)) }; })()`);
  if (!r) return { ok: false, why: 'missing' };
  if (!r.hit) return { ok: false, why: 'covered', ...r };
  if (mobile) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  }
  return { ok: true, ...r };
}
const newestStl = (since) => readdirSync(DL).filter((f) => f.endsWith('.stl')).map((f) => ({ f, t: statSync(path.join(DL, f)).mtimeMs })).filter((o) => o.t >= since).sort((a, b) => b.t - a.t)[0]?.f;
async function waitDownload(since) { for (let i = 0; i < 240; i++) { const f = newestStl(since); if (f && !readdirSync(DL).some((x) => x.endsWith('.crdownload'))) return f; await sleep(500); } return null; }
function parseStl(buf) {
  const count = buf.readUInt32LE(80);
  const ok = buf.length === 84 + 50 * count;
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], vol = 0;
  for (let t = 0; t < count && ok; t++) {
    const o = 84 + t * 50 + 12, v = [];
    for (let k = 0; k < 9; k++) v.push(buf.readFloatLE(o + k * 4));
    for (let k = 0; k < 9; k++) { lo[k % 3] = Math.min(lo[k % 3], v[k]); hi[k % 3] = Math.max(hi[k % 3], v[k]); }
    vol += v[0] * (v[4] * v[8] - v[5] * v[7]) - v[1] * (v[3] * v[8] - v[5] * v[6]) + v[2] * (v[3] * v[7] - v[4] * v[6]);
  }
  return { header: buf.subarray(0, 80).toString('latin1').replace(/\0+$/, ''), count, sizeOk: ok, bytes: buf.length, lo, hi, volume: vol / 6 };
}
const report = { pageErrors };

// ── desktop: the default board, the app's 3D, the export panel, the wizard, a real-tap download ──────────────────
await load(1400, 900, false, true);
report.board = await ev(`(async()=>{ const { P, lastResult } = ${ST}; const fr = await import('/b-spline-gen/html/core/frame-record.js');
  return { widthIn: P.widthIn, heightIn: P.heightIn, spacing: P.spacing, sameAs: P.sameAsDisplayResolution, exportSpacing: P.exportSpacing,
    thicken: P.thickenEnabled, backMode: P.backMode || 'shell', orientation: P.exportOrientation, stlUnits: P.stlUnits,
    frame: fr.getFrameRecord().templateId, nx: lastResult.nx, nz: lastResult.nz }; })()`);
console.log('board', JSON.stringify(report.board));
await shot('app-3d-desktop');
const canvasClip = await ev(`(()=>{const r=document.getElementById('previewCanvas').getBoundingClientRect(); return {x:r.left,y:r.top,width:r.width,height:r.height};})()`);
await shot('app-3d-view', canvasClip);
// Output > EXPORT SETTINGS (the STL Units select)
await ev(`(async()=>{ document.getElementById('sidebarTab_output')?.click(); await new Promise((r)=>setTimeout(r,400));
  const h=document.querySelector('.panel.panel-export > .panel-header'); if (h && h.classList.contains('collapsed')) window.togglePanel(h);
  await new Promise((r)=>setTimeout(r,300)); document.querySelector('.panel.panel-export').scrollIntoView({block:'start'}); return 1; })()`);
await sleep(600);
const exportClip = await ev(`(()=>{const r=document.querySelector('.panel.panel-export').getBoundingClientRect(); return {x:Math.max(0,r.left),y:Math.max(0,r.top),width:r.width,height:Math.min(r.height+8, innerHeight-Math.max(0,r.top))};})()`);
await shot('export-settings-desktop', exportClip);
// the header's Download ▾ (a real tap): the menu; its STEP opens the export dialog (shot, cancelled); then STL (real taps)
report.tapMenu = await realTap('btnDownload', false); await sleep(600);
await shot('download-menu-desktop');
report.menuDesktop = await ev(`[...document.querySelectorAll('#downloadFormatMenu button')].map((b)=>{ const r=b.getBoundingClientRect(); return b.id + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); })`);
report.tapStep = await realTap('downloadFormat_step', false); await sleep(800);
await shot('wizard-desktop');
await realTap('btnWizardCancel', false); await sleep(300);
await realTap('btnDownload', false); await sleep(400);
let t0 = Date.now();
report.tapStl = await realTap('downloadFormat_stl', false);
const f1 = await waitDownload(t0 - 1000);
report.download = f1 ? { file: f1, ...parseStl(readFileSync(path.join(DL, f1))) } : null;
report.toast = await ev(`(()=>{ const h=document.getElementById('cpmToastHost'); return h ? h.innerText : null; })()`);
console.log('menu', JSON.stringify(report.menuDesktop), 'download', JSON.stringify(report.download), 'toast', report.toast);
await sleep(500);
await shot('after-download-desktop');

// ── sizes + build times at Mega Ultra (0.05) and Ultimate (0.03): Export resolution split off, the whole exportStl and the
//    STL build alone (buildStlFile inside withExportResolution) ─────────────────────────────────────────────────────────
report.timings = [];
for (const sp of [0.05, 0.03]) {
  const r = await ev(`(async()=>{ const { P } = ${ST}; const ef = await import('/b-spline-gen/html/main/export-flow.js');
    const saveReal = window.saveAs; let saved = null; window.saveAs = (b, n) => { saved = { size: b.size, name: n }; };
    P.sameAsDisplayResolution = ${sp === 0.05 ? 'true' : 'false'}; P.exportSpacing = ${sp};
    const t0 = performance.now(); const out = await ef.exportStl(window.__preview); const total = performance.now() - t0;
    let build = null;
    await ef.withExportResolution(window.__preview, async () => { const t1 = performance.now(); ef.buildStlFile(); build = performance.now() - t1; });
    window.saveAs = saveReal; P.sameAsDisplayResolution = true; P.exportSpacing = 0.05;
    return { spacing: ${sp}, nx: out.nx, nz: out.nz, triangles: out.triangles, bytes: out.bytes.byteLength, savedSize: saved && saved.size, totalMs: Math.round(total), buildMs: Math.round(build) }; })()`);
  console.log('timing', JSON.stringify(r));
  report.timings.push(r);
}
await settle();

// ── the STL in three.js's own STLLoader (a viewer page in a second tab), beside the app's view ────────────────────────
if (f1) {
  const b64 = readFileSync(path.join(DL, f1)).toString('base64');
  // the app's own view direction (its camera looks along this), so the STL is seen from the same side
  const dir = await ev(`(()=>{ const v = new THREE.Vector3(); window.__preview._camera.getWorldDirection(v); return [v.x, v.y, v.z]; })()`);
  const tgt = await send('Target.createTarget', { url: 'about:blank' });
  const list = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json();
  const vt = list.find((t) => t.id === tgt.result.targetId);
  const vws = new WebSocket(vt.webSocketDebuggerUrl); await new Promise((r) => vws.addEventListener('open', r));
  let vid = 0; const vp = new Map();
  vws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && vp.has(m.id)) { vp.get(m.id)(m); vp.delete(m.id); } });
  const vsend = (method, params = {}) => new Promise((r) => { const i = ++vid; vp.set(i, r); vws.send(JSON.stringify({ id: i, method, params })); });
  await vsend('Page.enable'); await vsend('Runtime.enable');
  await vsend('Emulation.setDeviceMetricsOverride', { width: 900, height: 700, deviceScaleFactor: 1, mobile: false });
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#f4f4f4}canvas{display:block}#t{position:absolute;left:10px;top:8px;font:13px sans-serif;color:#333}</style></head><body><div id="t"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/STLLoader.js"></script></body></html>`;
  await vsend('Runtime.evaluate', { expression: `document.open(); document.write(${JSON.stringify(html)}); document.close(); 1` });
  for (let i = 0; i < 40; i++) { const r = await vsend('Runtime.evaluate', { expression: '!!(window.THREE && THREE.STLLoader)', returnByValue: true }); if (r.result?.result?.value) break; await sleep(500); }
  const view = await vsend('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async()=>{
    const bin = Uint8Array.from(atob(${JSON.stringify(b64)}), (c) => c.charCodeAt(0)).buffer;
    const geo = new THREE.STLLoader().parse(bin); geo.computeBoundingBox();
    const bb = geo.boundingBox, c = new THREE.Vector3(); bb.getCenter(c); const s = new THREE.Vector3(); bb.getSize(s);
    const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(900, 700); r.setClearColor(0xffffff); document.body.appendChild(r.domElement);
    const scene = new THREE.Scene(); scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const sun = new THREE.DirectionalLight(0xfff4d0, 1.2); sun.position.set(0.4, -0.8, 1); scene.add(sun);
    const fill = new THREE.DirectionalLight(0xb8d0ff, 0.5); fill.position.set(-1, 0.6, 0.3); scene.add(fill);
    const mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: 0xd4b896, specular: 0x111111, shininess: 30 }));
    mesh.position.sub(c); scene.add(mesh);
    const R = Math.max(s.x, s.y, s.z), cam = new THREE.OrthographicCamera(-R * 0.75, R * 0.75, R * 0.58, -R * 0.58, -10 * R, 10 * R);
    const d = ${JSON.stringify(dir)};
    cam.up.set(0, 0, 1); cam.position.set(-d[0] * 3 * R, -d[1] * 3 * R, -d[2] * 3 * R); cam.lookAt(0, 0, 0);
    r.render(scene, cam);
    window.__under = () => { cam.position.set(-d[0] * 3 * R, -d[1] * 3 * R, d[2] * 3 * R); cam.lookAt(0, 0, 0); r.render(scene, cam);
      document.getElementById('t').textContent += ' -- seen from BELOW (the Thicken back)'; return 1; };
    document.getElementById('t').textContent = 'three.js r128 STLLoader: ${f1}, ' + (geo.attributes.position.count / 3) + ' triangles, ' + s.x.toFixed(1) + ' x ' + s.y.toFixed(1) + ' x ' + s.z.toFixed(1) + ' (file units)';
    return { triangles: geo.attributes.position.count / 3, size: [s.x, s.y, s.z] }; })()` });
  report.viewer = view.result?.result?.value || view.result?.exceptionDetails?.exception?.description;
  console.log('viewer', JSON.stringify(report.viewer));
  await sleep(500);
  const vs = await vsend('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(OUT, 'stl-in-threejs-stlloader.png'), Buffer.from(vs.result.data, 'base64')); console.log('shot stl-in-threejs-stlloader');
  await vsend('Runtime.evaluate', { expression: 'window.__under()' }); await sleep(400);
  const vu = await vsend('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(OUT, 'stl-in-threejs-underside.png'), Buffer.from(vu.result.data, 'base64')); console.log('shot stl-in-threejs-underside');
  vws.close();
  await send('Target.closeTarget', { targetId: tgt.result.targetId });
}

// ── 390 px phone: the Download ▾ menu (real touch), its entries' sizes, a real touch on STL; the export panel ──────────
await load(390, 844, true, false);
await shot('app-phone-390');
report.phoneTapMenu = await realTap('btnDownload', true); await sleep(700);
await shot('download-menu-phone-390');
report.phoneMenu = await ev(`[...document.querySelectorAll('#downloadFormatMenu button')].map((b)=>{ const r=b.getBoundingClientRect(); return { id: b.id, w: Math.round(r.width), h: Math.round(r.height), inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; })`);
t0 = Date.now();
report.phoneTapStl = await realTap('downloadFormat_stl', true);
const f2 = await waitDownload(t0 - 1000);
report.phoneDownload = f2 ? { file: f2, ...parseStl(readFileSync(path.join(DL, f2))) } : null;
console.log('phone menu', JSON.stringify(report.phoneMenu), 'phone download', JSON.stringify(report.phoneDownload));
await ev(`(async()=>{ document.getElementById('sidebarTab_output')?.click(); await new Promise((r)=>setTimeout(r,500));
  const h=document.querySelector('.panel.panel-export > .panel-header'); if (h && h.classList.contains('collapsed')) window.togglePanel(h);
  await new Promise((r)=>setTimeout(r,300)); document.querySelector('.panel.panel-export').scrollIntoView({block:'start'}); return 1; })()`);
await sleep(800);
await shot('export-settings-phone-390');

writeFileSync(path.join(OUT, 'stl-export-report.json'), JSON.stringify(report, null, 2));
console.log('page errors', pageErrors.length, JSON.stringify(pageErrors.slice(0, 5)));
ws.close();
stop();
await sleep(1000);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* chrome still letting go */ }
process.exit(0);
