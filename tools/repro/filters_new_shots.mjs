// Fred 2026-12-28 ("Filters yes finish it"): the four new filters (Worn Rock, Cracked Rock, Honeycomb Rock, Microscopic)
// in the real app, phone 390x844 and desktop 1400x900, each on the texture alone (Flat (no hills)) and on the default hills.
// Usage: node tools/repro/filters_new_shots.mjs <outdir> <http port> <cdp port> [filter id ...]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Per shot: a fresh board (storage cleared,
// Math.random seeded) set to the DEFAULT 7 x 9 board on Simplex (written into P, the session saved, a reload), then the
// filter is PICKED on the real select (#noiseType, a change event) and Edit Filter's "Reset all" pressed (the filter's own
// shared-slider values). Writes <device>_<filter>_<view>.png, also <device>_<filter>_panel.png (the Texture section
// with Edit Filter open), and report.json (the pick's effect: P.noiseType, the heights digest before / after, the tweak rows shown).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8987', CDP = Number(process.argv[4] || 9587);
const FILTERS = process.argv.length > 5 ? process.argv.slice(5) : ['wornRock', 'crackedRock', 'honeycombRock', 'microscopic'];
const DEVICES = [
  { name: 'phone-390x844', width: 390, height: 844, mobile: true },
  { name: 'desktop-1400x900', width: 1400, height: 900, mobile: false },
];
const VIEWS = [{ name: 'texture', shapeFlat: true }, { name: 'hills', shapeFlat: false }];
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `filters-new-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1400,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description); errors.push(r.result.exceptionDetails.exception?.description); } return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const STATE = `(async()=>{ const S=${ST}; const r=S.lastResult, h=r.heights; const u=new Uint8Array(h.buffer,h.byteOffset,h.byteLength); let d=0x811c9dc5;
  for (let i=0;i<u.length;i++){ d^=u[i]; d=Math.imul(d,0x01000193)>>>0; } let mn=Infinity,mx=-Infinity; for (const v of h){ if(v<mn)mn=v; if(v>mx)mx=v; }
  const sel=document.getElementById('noiseType');
  return JSON.stringify({ noiseType:S.P.noiseType, picked: sel.options[sel.selectedIndex]?.textContent, options: sel.options.length, digest:d.toString(16), nx:r.nx, nz:r.nz, min:+mn.toFixed(4), max:+mx.toFixed(4),
    shapeFlat:S.P.shapeFlat, symmetry:S.P.symmetry, textureStrength:S.P.textureStrength, detailDensity:S.P.detailDensity, detailStrength:S.P.detailStrength, scale:S.P.scale,
    tweakRows:[...document.querySelectorAll('#filterTweaksBody input[type=range]')].length,
    tweakLabels:[...document.querySelectorAll('#filterTweaksBody label, #filterTweaksBody .tweak-label')].map(e=>e.textContent.trim()).filter(Boolean).slice(0,20) }); })()`;
const report = { errors };
for (const dev of DEVICES) {
  await send('Emulation.setDeviceMetricsOverride', { width: dev.width, height: dev.height, deviceScaleFactor: 1, mobile: dev.mobile });
  await send('Emulation.setTouchEmulationEnabled', dev.mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
  for (const f of FILTERS) for (const view of VIEWS) {
    const name = `${dev.name}_${f}_${view.name}`;
    await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
    await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
    await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
    // the DEFAULT board on Simplex, saved as the session, restored by a reload
    await ev(`(async()=>{const S=${ST}; const D=S.DEFAULT; Object.assign(S.P, { widthIn:D.widthIn, heightIn:D.heightIn, carveZ:D.carveZ, seed:D.seed, symmetry:D.symmetry, noiseType:'simplex', filterTweaks:{}, filterShared:{},
      textureStrength:D.textureStrength, textureRelief:D.textureRelief, scale:D.scale, detailDensity:D.detailDensity, detailStrength:D.detailStrength, surfaceHeightIn:D.surfaceHeightIn, shapeFlat:${view.shapeFlat} }); S.saveLastSession();})()`);
    await send('Page.reload'); await sleep(1500); await booted();
    const before = JSON.parse(await ev(STATE));
    // the user's pick: the real select, then Edit Filter's Reset all (the filter's own shared-slider values)
    await ev(`(()=>{ const s=document.getElementById('noiseType'); s.value=${JSON.stringify(f)}; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await sleep(800); await settle();
    await ev(`document.getElementById('filterTweaksReset').click()`);
    await sleep(800); await settle();
    const after = JSON.parse(await ev(STATE));
    report[name] = { before: { noiseType: before.noiseType, digest: before.digest }, after };
    console.log(name, JSON.stringify(report[name]));
    await shot(name);
    if (view.name === 'texture') {
      await ev(`(async()=>{ document.getElementById('uiTierFull')?.click(); await new Promise((r)=>setTimeout(r,400)); // Full: Edit Filter's rows are behind Easy's "more settings"
        const m = await import('/b-spline-gen/html/main/sidebar-tabs.js'); m.revealSidebarSection('panel-filter');
        await new Promise((r)=>setTimeout(r,500));
        const t=document.querySelector('#filterTweaksPanel > .panel-header'); if (t && t.classList.contains('collapsed')) t.click();
        await new Promise((r)=>setTimeout(r,400)); const s=document.getElementById('filterTweaksPanel'); if (s) s.scrollIntoView({block:'start'}); await new Promise((r)=>setTimeout(r,300)); })()`);
      report[name].panel = JSON.parse(await ev(STATE));
      await shot(`${dev.name}_${f}_panel`);
    }
  }
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
ws.close(); chrome.kill();
console.log('done');
