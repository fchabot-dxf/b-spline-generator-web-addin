// MESH-SAVE-IDB boot timing, worst case (2026-12-27): 10 DIFFERENT Mesh-sized blobs (~0.6 M characters each, a 50k-triangle
// Mesh's stored size) read back by the boot's own step (blob-store.js prepareSessionBlobs), phone profile (4x CPU throttle).
// Usage: node tools/repro/mesh_save_idb_timing.mjs <outdir> <http port> <cdp port> <W> <H> <tag> <unused>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3], CDP = Number(process.argv[4]);
const W = Number(process.argv[5]), H = Number(process.argv[6]), TAG = process.argv[7], STL = path.resolve(process.argv[8]);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `mesh-save-idb-timing-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const warns = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  else if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  else if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'warning' || m.params.type === 'error')) warns.push(m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  else if (m.method === 'Fetch.requestPaused') ws.send(JSON.stringify({ id: ++id, method: 'Fetch.fulfillRequest', params: { requestId: m.params.requestId, responseCode: 404, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }], body: '' } })); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('DOM.enable');
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Fetch.enable', { patterns: [{ urlPattern: '*3d-api.si.edu*' }, { urlPattern: '*api.smk.dk*' }, { urlPattern: '*api.si.edu*' }] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async (q = 1500) => { const t0 = Date.now(); let last = await gen(), since = Date.now(); while (Date.now() - t0 < 240000) { await sleep(250); const g = await gen(); if (g !== last) { last = g; since = Date.now(); } else if (Date.now() - since > q && g > 0) return; } };
const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${name}.png`; writeFileSync(f, Buffer.from(s.result.data, 'base64')); console.log('shot', f); };
const setFile = async (file) => { const doc = await send('DOM.getDocument', { depth: 0 }); const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#stlFile' }); await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [file] }); };
const nStl = () => ev(`(async()=>((${ST}).P.stlLayers||[]).length)()`);
const waitN = async (n) => { for (let i = 0; i < 200; i++) { if (await nStl() > n) return true; await sleep(300); } return false; };
const bootDone = async () => { for (let i = 0; i < 480; i++) { if (await Promise.race([ev(`(async()=>(${ST}).bootRestore.complete)()`), sleep(8000).then(() => false)]) === true) return true; await sleep(500); } return false; };
// the board's state: Mesh count + their hashes, the built heights' SHA-256, the session copy's size, IndexedDB's keys, toasts
const facts = {};
try {
  await send('Page.navigate', { url: 'about:blank' }); await sleep(300);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  await bootDone(); await settle();
  facts.wrote = await ev(`(async()=>{ const B=await import('/b-spline-gen/html/core/blob-store.js'); const I=B.SESSION_BLOB_IDB;
    const db = await new Promise((res,rej)=>{ const q=indexedDB.open(I.name, I.version); q.onupgradeneeded=()=>{ if(!q.result.objectStoreNames.contains(I.store)) q.result.createObjectStore(I.store); }; q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error); });
    const pad = 'QUJD'.repeat(150000); // 600 k characters of base64
    await new Promise((res,rej)=>{ const t=db.transaction(I.store,'readwrite'); const s=t.objectStore(I.store); for (let i=0;i<10;i++) s.put(JSON.stringify({ v:1, h:'t'+i, nv:0, nt:0, pos: pad + i, idx: '' }), 'stlLayers:t'+i); t.oncomplete=res; t.onerror=()=>rej(t.error); });
    db.close(); return 10 * (pad.length + 1); })()`);
  await send('Emulation.setCPUThrottlingRate', { rate: 4 });
  facts.prepareMs10DistinctThrottled4x = [];
  for (let k = 0; k < 5; k++) {
    facts.prepareMs10DistinctThrottled4x.push(await ev(`(async()=>{ const B=await import('/b-spline-gen/html/core/blob-store.js');
      const p = { stlLayers: Array.from({ length: 10 }, (_, i) => ({ id: 's'+i, mesh: { ref: 't'+i } })) };
      B.releaseLoadedSessionBlobs(); const t=performance.now(); const r = await B.prepareSessionBlobs(p); const ms=performance.now()-t;
      const back = B.sessionBlobsIn(p).stlLayers.filter(l => l.mesh && typeof l.mesh.pos === 'string').length; B.releaseLoadedSessionBlobs();
      return { ms: +ms.toFixed(1), read: r.read, back }; })()`));
  }
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log('timing', JSON.stringify(facts));
} catch (e) { console.log('PROBE ERROR', e && e.stack || e); facts.err = String(e); }
finally { writeFileSync(`${OUT}/${TAG}_timing_facts.json`, JSON.stringify(facts, null, 1)); ws.close(); try { process.kill(chrome.pid); } catch {} process.exit(0); }
