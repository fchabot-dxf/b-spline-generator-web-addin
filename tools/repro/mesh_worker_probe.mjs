// Mesh insert timing probe (mesh-worker, 2026-12-27): drive the real app headless, add a big STL through the real file input on the
// phone profile, and read (1) the insert's stage costs measured in-page with performance.now, (2) the page's responsiveness while
// it runs (every rAF interval from the file's change event until the record is in P, and until the next build), (3) the stored
// record and the built heights hash (so before / after can be compared bit for bit).
// Usage: node tools/repro/mesh_worker_probe.mjs <outdir> <http port> <cdp port> <tag> <throttle> <fixtures dir> <files csv>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. *workers.dev* is blocked.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8975', CDP = Number(process.argv[4] || 9675);
const TAG = process.argv[5] || 'run', THROTTLE = Number(process.argv[6] || 4), FIX = path.resolve(process.argv[7]);
const FILES = (process.argv[8] || 'dome_200k.stl,dome_1m.stl,dome_2m.stl').split(',');
const PROFILE_INSERT = process.argv[9] === 'profile'; // optional: a CPU profile of the main thread from the change to the record
const W = 390, H = 844;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `mesh-worker-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = []; const workerAttach = []; let CUR_RATE = 1;
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  else if (m.method === 'Target.attachedToTarget') {
    // a worker (the Mesh import worker): throttled like the page, so its time is a phone's too (CPU throttling is per target)
    const sid = m.params.sessionId, ty = m.params.targetInfo.type;
    const i1 = ++id; pend.set(i1, (r) => { workerAttach.push({ type: ty, throttle: CUR_RATE, err: r.error ? r.error.message : null }); });
    ws.send(JSON.stringify({ id: i1, sessionId: sid, method: 'Emulation.setCPUThrottlingRate', params: { rate: CUR_RATE } }));
    ws.send(JSON.stringify({ id: ++id, sessionId: sid, method: 'Runtime.runIfWaitingForDebugger' }));
  }
  else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); }
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e, label = '') => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', label, r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable'); await send('Network.enable');
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};
  window.__lt=[]; try{ new PerformanceObserver(l=>{ for(const e of l.getEntries()) window.__lt.push([Math.round(e.startTime),Math.round(e.duration)]); }).observe({type:'longtask',buffered:true}); }catch(_){} })()` });
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async (quietMs = 1500, maxS = 300) => { const t0 = Date.now(); let last = await gen(), since = Date.now(); while (Date.now() - t0 < maxS * 1000) { await sleep(250); const g = await gen(); if (g !== last) { last = g; since = Date.now(); } else if (Date.now() - since > quietMs && g > 0) return Date.now() - t0; } return -1; };
const booted = async () => { for (let i = 0; i < 160 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); return settle(); };
const throttle = (on) => { CUR_RATE = on ? THROTTLE : 1; return send('Emulation.setCPUThrottlingRate', { rate: CUR_RATE }); };
const setFileOn = async (sel, file) => {
  const doc = await send('DOM.getDocument', { depth: 0 }); const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: sel });
  if (!q.result?.nodeId) return 'NO ' + sel;
  await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [file] }); return 'ok';
};
const nStl = () => ev(`(async()=>((${ST}).P.stlLayers||[]).length)()`);
const waitAdded = async (n0, maxS = 600) => { const t0 = Date.now(); while (Date.now() - t0 < maxS * 1000) { if (await nStl() > n0) return Date.now() - t0; const st = await ev(`(()=>{ const s=document.getElementById('stlStatus'); return s && !s.hidden ? s.textContent : ''; })()`); if (/Could not/.test(st || '')) return 'ERR ' + st; await sleep(300); } return -1; };
// every rAF timestamp from the change event on; the card seen per frame; the record's arrival; the first build after it
const instrument = () => ev(`(async()=>{ const S=${ST}; window.__m={ frames:[], card:0 }; window.__lt=[];
  const f=document.getElementById('stlFile'); if (f && !f.__hooked) { f.__hooked=1; f.addEventListener('change',()=>{ window.__m.change=performance.now(); }, true); }
  if (!window.__stlHook) { window.__stlHook=1; document.addEventListener('stlLayersChanged',()=>{ window.__m.added=performance.now(); window.__m.genAtAdd=S.lastResultGeneration; }); }
  window.__m.start=performance.now();
  const loop=(t)=>{ const m=window.__m; m.frames.push(performance.now());
    const e=document.getElementById('loading-stage'); if(e && !e.hidden && getComputedStyle(e).display!=='none') { m.card++; if(!m.cardAt) m.cardAt=performance.now(); m.cardText=e.textContent.trim().slice(0,80); const tx=(e.querySelector('.loading-stage-text')||e).textContent.trim(); (m.cardTexts=m.cardTexts||[]).includes(tx) || m.cardTexts.push(tx); }
    if (m.added && !m.built && S.lastResultGeneration>m.genAtAdd) m.built=performance.now();
    if (!m.stop) requestAnimationFrame(loop); }; requestAnimationFrame(loop); return 1; })()`);
const readM = () => ev(`(()=>{ const m=window.__m; m.stop=1; const t0=m.change||m.start;
  // the frames in [a - 200 ms, b], plus the first frame after b (the one that ends a task running at b)
  const gaps=(a,b)=>{ const B=b||1e15; const nxt=m.frames.find(x=>x>B); const f=m.frames.filter(x=>x>=a-200 && x<=B).concat(nxt!==undefined?[nxt]:[]); let mx=0, over=0; for(let i=1;i<f.length;i++){ const d=f[i]-f[i-1]; if(d>mx) mx=d; if(d>100) over+=d; } return { maxGap: Math.round(mx), over100Total: Math.round(over), frames: f.length }; };
  const lt=window.__lt.filter(([s])=>s>=m.start);
  const ltIn=(a,b)=>lt.filter(([s])=>s>=a-50 && s<=b);
  return JSON.stringify({ toAdded: m.added && Math.round(m.added-t0), toBuilt: m.built && Math.round(m.built-t0), cardAfter: m.cardAt ? Math.round(m.cardAt-t0) : null, cardFrames: m.card, cardText: m.cardText, cardTexts: m.cardTexts,
    insert: gaps(t0, m.added), rebuild: m.added ? gaps(m.added, m.built) : null, whole: gaps(t0, m.built || m.added),
    longestTaskInsert: ltIn(t0, m.added||1e15).reduce((a,[,d])=>Math.max(a,d),0), longestTaskAll: lt.reduce((a,[,d])=>Math.max(a,d),0) }); })()`);
const recFacts = () => ev(`(async()=>{ const S=${ST}; const r=(S.P.stlLayers||[]).slice(-1)[0]; if(!r) return 'null';
  return JSON.stringify({ meshH: r.mesh && r.mesh.h, nv: r.mesh && r.mesh.nv, nt: r.mesh && r.mesh.nt, unitIn: r.unitIn, zScale: r.zScale, origTris: r.origTris, storedTris: r.storedTris, health: r.health, rotation: r.rotation }); })()`);
const heightsHash = () => ev(`(async()=>{ const r=(${ST}).lastResult; if(!r||!r.heights) return null; let h=2166136261; const u=new Uint32Array(r.heights.buffer, r.heights.byteOffset, r.heights.length); for (let i=0;i<u.length;i++){ h^=u[i]; h=Math.imul(h,16777619); } return (h>>>0).toString(36)+':'+r.nx+'x'+r.nz; })()`);
// the insert's pure stages, inline on the main thread, each timed (a hidden probe input holds the same file)
const stages = () => ev(`(async()=>{ let inp=document.getElementById('__probeFile'); const f=inp.files[0]; const buf=await f.arrayBuffer();
  const Pz=await import('/b-spline-gen/html/core/stl/parse.js'); const Ms=await import('/b-spline-gen/html/core/stl/mesh.js');
  const t=[]; let a=performance.now(); const mark=(n)=>{ const b=performance.now(); t.push([n, Math.round(b-a)]); a=b; };
  const p=Pz.parseStl(buf); mark('parse'); const m=Ms.indexMesh(p.soup); mark('weld (indexMesh)'); const d=Ms.decimate(m, 50000); mark('reduce (decimate)');
  Ms.meshHealth(m); mark('health'); Ms.encodeMesh(d); mark('encode'); Ms.meshBounds(m.positions); mark('bounds');
  return JSON.stringify(t); })()`);

const facts = { tag: TAG, throttle: THROTTLE, files: {} };
try {
  for (const file of FILES) {
    const fx = {};
    await throttle(false);
    await send('Page.navigate', { url: 'about:blank' }); await sleep(300);
    await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
    await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
    fx.hashBoard = await heightsHash();
    await throttle(true);
    await instrument();
    if (PROFILE_INSERT) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 200 }); await send('Profiler.start'); }
    const tw = Date.now();
    console.log(file, 'setFile', await setFileOn('#stlFile', path.join(FIX, file)));
    fx.wait = await waitAdded(0);
    if (PROFILE_INSERT) {
      const prof = (await send('Profiler.stop')).result.profile;
      const self = new Map(); const byId = new Map(prof.nodes.map((n) => [n.id, n]));
      const dt = prof.timeDeltas; for (let i = 0; i < prof.samples.length; i++) { const n = byId.get(prof.samples[i]); const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').slice(-2).join('/')}:${n.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); }
      fx.profileTop = [...self].filter(([k]) => !/^\(idle\)|^\(program\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, ms]) => [k, Math.round(ms)]);
    } fx.settle = await settle(1500, 600); fx.wallMs = Date.now() - tw;
    Object.assign(fx, JSON.parse(await readM() || '{}'));
    await throttle(false);
    fx.rec = JSON.parse(await recFacts() || 'null');
    fx.hash = await heightsHash();
    // stage costs, inline (the old path's work), same throttle
    await ev(`(()=>{ const i=document.createElement('input'); i.type='file'; i.id='__probeFile'; i.hidden=true; document.body.appendChild(i); return 1; })()`);
    await setFileOn('#__probeFile', path.join(FIX, file));
    await throttle(true);
    fx.stagesInline = JSON.parse(await stages() || '[]');
    await throttle(false);
    facts.files[file] = fx;
    console.log(file, JSON.stringify(fx));
  }
} catch (e) { console.log('PROBE ERROR', e && e.stack || e); facts.probeError = String(e && e.message || e); }
finally {
  facts.errors = errors; facts.workerAttach = workerAttach;
  writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify(facts, null, 1));
  ws.close(); try { process.kill(chrome.pid); } catch {}
  process.exit(0);
}
