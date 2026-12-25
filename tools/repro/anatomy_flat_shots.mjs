// Fred 2026-12-25 ("Anatomical has easily flat spots", phone, main ec61bc38): his board rebuilt in the real app.
// Usage: node tools/repro/anatomy_flat_shots.mjs <outdir> <http port> <cdp port> <variants.json>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Phone 390x844, a fresh board (storage
// cleared, Math.random seeded), then Fred's settings written into P + the session saved + a reload (the app builds it
// exactly as a restored session). variants.json: [{ name, over: {P overrides} }] or [{ name, sessionFile }] (a session another
// build saved -- <name>.session.json, written per variant -- restored as it is: a saved board reloaded). Per variant: a
// full-page shot and the app's own built heights (lastResult) -> <name>.heights.json, with the floor share.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8981', CDP = Number(process.argv[4] || 9581);
const VARIANTS = JSON.parse(readFileSync(process.argv[5], 'utf8'));
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `anatomy-flat-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=390,844', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const report = { errors };
for (const { name, over, sessionFile } of VARIANTS) {
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  if (sessionFile) {
    // a saved board reloaded: the session put in place from a same-origin page that is not the app (so no app unload saves
    // over it), then the app opens on it
    await send('Page.navigate', { url: `http://127.0.0.1:${HP}/` }); await sleep(800);
    await ev(`localStorage.setItem('splineGenLastSession', ${JSON.stringify(readFileSync(path.resolve(sessionFile), 'utf8'))})`);
    await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
  } else {
    // Fred's board into P, saved as the session, then a reload restores it
    await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
    await ev(`(async()=>{const S=${ST}; Object.assign(S.P, ${JSON.stringify(over)}); S.saveLastSession();})()`);
    await send('Page.reload'); await sleep(1500); await booted();
  }
  const info = JSON.parse(await ev(`(async()=>{const S=${ST}; const r=S.lastResult; const h=r.heights; let mn=Infinity,mx=-Infinity; for(const v of h){if(v<mn)mn=v;if(v>mx)mx=v;}
    let f=0; for(const v of h) if(v<=mn+1e-4) f++;
    return JSON.stringify({ nx:r.nx, nz:r.nz, min:mn, max:mx, floorPct: +(100*f/h.length).toFixed(1), P: Object.fromEntries(['widthIn','heightIn','carveZ','seed','noiseType','anatomy','anatomyAmount','textureStrength','scale','detailDensity','symmetry','terrainFit','textureRelief','filterTweaks'].map(k=>[k,S.P[k]])), frame: S.P.frame && S.P.frame.templateId, h: Array.from(h, v=>Math.round(v*1e4)/1e4) });})()`));
  writeFileSync(`${OUT}/${name}.heights.json`, JSON.stringify({ [name]: { nx: info.nx, nz: info.nz, carveZ: info.P.carveZ, stats: { atMinPct: info.floorPct }, h: info.h } }));
  writeFileSync(`${OUT}/${name}.session.json`, await ev(`localStorage.getItem('splineGenLastSession')`) || '');
  delete info.h; report[name] = info; console.log(name, JSON.stringify(info));
  await shot(`phone-390x844_${name}`);
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
ws.close(); chrome.kill();
console.log('done');
