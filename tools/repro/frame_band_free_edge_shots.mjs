// Free-edge grout before/after (Fred 2026-12-31, claude 64: "the grout should not be there if theres no wall"): a saved board
// loaded through applySnapshot (as a Project Manager load; never the real worker -- loopback runs with the cloud off), its views
// shot as saved (MIGRATIONS 'free-edge-grout-strip': 'strip'), then brickSettings.freeEdgeGrout 'none' through the app's own
// 'surface' commit and the same views again; the heights diff printed.
// HISTORICAL: it made .evidence/frame-band-under at cade3196, where the rule was a setting. Since the owner ruling (every board,
// no setting) the rule is always on: the toggle below is a no-op, both passes show the new carve; check out cade3196 to re-run.
// Usage (under tools/heavy-run.sh): node tools/repro/frame_band_free_edge_shots.mjs <board.json> <outdir> [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py), headless Chrome, fresh storage, Math.random seeded.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [BOARD, OUTARG, HP = '8965', CDP = '9565'] = process.argv.slice(2);
const OUT = path.resolve(OUTARG || '.evidence/frame-band-under');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const VIEWS = [ // [target x, y, z (scene inches, board centred), r (half-height / 0.35), tilt from top, turn about z]
  ['leftarch_inner_top', -2.85, 3.0, 0.7, 1.6, 0, 0], ['leftarch_inner_oblique_s', -2.85, 3.0, 0.7, 1.6, 0.95, 0],
  ['leftarch_inner_oblique_e', -2.85, 3.0, 0.7, 1.6, 0.95, 1.5708], ['rightarch_waist_oblique', 2.9, 1.3, 0.7, 2.4, 0.8, 0.3],
  ['rightarch_waist_top', 2.9, 1.3, 0.7, 2.4, 0, 0]];
async function boot({ root, hp, cdp, W = 1280, H = 900, out }) {
  const URL = `http://127.0.0.1:${hp}/b-spline-gen/html/bspline_gen_palette.html`;
  const PROFILE = path.join(os.tmpdir(), `fbu-probe-${cdp}`);
  mkdirSync(out, { recursive: true }); rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
  const server = spawn('python', [path.join(root, 'tools/brick-matrix/serve.py'), String(hp)], { cwd: path.join(root, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
  const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${cdp}`,
    `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
  console.log('server pid', server.pid, 'chrome pid', chrome.pid);
  const stop = () => { try { chrome.kill(); } catch {} try { server.kill(); } catch {} };
  process.on('exit', stop);
  let wsUrl; for (let i = 0; i < 80 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${cdp}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
  const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map(); const errors = [];
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); } });
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
  const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = path.join(out, `${n}.png`); writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); return f; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
  // belt and braces (loopback already runs with the cloud off): a request to the projects worker is answered empty in the page
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{ const real=window.fetch.bind(window); window.fetch=async(input,init={})=>{ const url=typeof input==='string'?input:input.url; if(/workers\\.dev|projects-dansemur/.test(url)) return new Response(JSON.stringify({items:[]}),{status:200,headers:{'Content-Type':'application/json'}}); return real(input,init); }; })()` });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${hp}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  const ST = `await import('/b-spline-gen/html/core/state.js')`;
  const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
  const settle = async () => { for (let i = 0; i < 120; i++) { const a = await gen(); await sleep(1500); if (a === await gen() && i > 0 && a > 0) return; } };
  for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
  return { ws, send, ev, shot, settle, gen, errors, stop, URL };
}
const app = await boot({ root: ROOT, hp: HP, cdp: Number(CDP), out: OUT, W: 1700, H: 1000 });
const snapText = readFileSync(BOARD, 'utf8');
console.log(await app.ev(`(async()=>{ const snap=JSON.parse(${JSON.stringify(snapText)}); const cpm=await import('/b-spline-gen/html/main/cloud-project-manager.js'); const sm=await import('/b-spline-gen/html/main/snapshot-manager.js'); await sm.applySnapshot(cpm.unpackPoints(snap), window.__preview, { source:'load', historyLabel:'probe' }); return 'loaded'; })()`));
await sleep(3000); await app.settle(); await sleep(2000); await app.settle();
const view = async (tx, ty, tz, r, phi, theta) => {
  await app.ev(`(()=>{ const T=window.THREE; const o=window.__preview._orbit; const q=new T.Quaternion().setFromEuler(new T.Euler(${phi},0,${theta},'ZXY'));
    for (const s of [o._orb,o._targetOrb]) { s.q.copy(q); s.r=${r}; s.target.set(${tx},${ty},${tz}); }
    o._orb.q.x+=1e-4; o._orb.q.normalize(); window.__preview._needsRender=true; return 1; })()`);
  await sleep(2200);
};
const tag = path.basename(BOARD).replace(/\.json$/, '');
const ST = `await import('/b-spline-gen/html/core/state.js')`;
console.log('rule as loaded', await app.ev(`(async()=>(${ST}).P.brickSettings.freeEdgeGrout)()`));
await app.ev(`(async()=>{ window.__h0=Float32Array.from((${ST}).lastResult.heights); return 1; })()`);
for (const [n, ...c] of VIEWS) { await view(...c); await app.shot(`${tag}_before_${n}`); }
await app.ev(`(async()=>{ const st=${ST}; st.P.brickSettings.freeEdgeGrout='none'; (await import('/b-spline-gen/html/main/brick-panel.js')).commitBrickSetting('surface'); return 1; })()`);
await sleep(3000); await app.settle(); await sleep(2000); await app.settle();
const diff = await app.ev(`(async()=>{ const st=${ST}; const a=window.__h0, b=st.lastResult.heights; let n=0, mx=0, lo=0; for (let k=0;k<a.length;k++){ const d=b[k]-a[k]; if (Math.abs(d)>1e-5){ n++; mx=Math.max(mx,Math.abs(d)); if (d<0) lo++; } } return JSON.stringify({ points:a.length, changed:n, lowered:lo, maxAbsIn:+mx.toFixed(4), nx:st.lastResult.nx }); })()`);
console.log('heights diff', diff);
for (const [n, ...c] of VIEWS) { await view(...c); await app.shot(`${tag}_after_${n}`); }
writeFileSync(path.join(OUT, `${tag}_before_after.json`), JSON.stringify({ diff: JSON.parse(diff), errors: app.errors }, null, 1));
app.stop(); process.exit(0);
