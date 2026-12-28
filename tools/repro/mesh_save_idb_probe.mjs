// MESH-SAVE-IDB headless proof (2026-12-27): add the same Mesh 10 times, check the session copy stays small (Meshes in
// IndexedDB by hash), reload, all 10 back with the same heights; then the boot's IndexedDB read timed on the phone profile
// (4x CPU throttle). Usage: node tools/repro/mesh_save_idb_probe.mjs <outdir> <http port> <cdp port> <W> <H> <tag> <stl file>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3], CDP = Number(process.argv[4]);
const W = Number(process.argv[5]), H = Number(process.argv[6]), TAG = process.argv[7], STL = path.resolve(process.argv[8]);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `mesh-save-idb-chrome-${CDP}`);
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
const state = () => ev(`(async()=>{ const S=${ST}; const B=await import('/b-spline-gen/html/core/blob-store.js');
  const r=S.lastResult; let hh=null; if (r && r.heights) { const d=await crypto.subtle.digest('SHA-256', new Float32Array(r.heights).buffer); hh=[...new Uint8Array(d)].slice(0,8).map(b=>b.toString(16).padStart(2,'0')).join(''); }
  const v=localStorage.getItem('splineGenLastSession')||''; let refs=0, inline=0; try { for (const l of JSON.parse(v).P.stlLayers||[]) { if (l.mesh && l.mesh.ref) refs++; else if (l.mesh && l.mesh.pos) inline++; } } catch(_){}
  const keys = await new Promise((res)=>{ const q=indexedDB.open(B.SESSION_BLOB_IDB.name, B.SESSION_BLOB_IDB.version); q.onupgradeneeded=()=>{ q.result.createObjectStore(B.SESSION_BLOB_IDB.store); }; q.onsuccess=()=>{ const db=q.result; const t=db.transaction(B.SESSION_BLOB_IDB.store); const g=t.objectStore(B.SESSION_BLOB_IDB.store).getAllKeys(); g.onsuccess=()=>{ res(g.result.length); db.close(); }; g.onerror=()=>res(-1); }; q.onerror=()=>res(-1); });
  const inlineChars = JSON.stringify({ P: S.persistableP() }).length; // what the live build's copy holds (Meshes inline, deltas aside)
  return JSON.stringify({ meshes: (S.P.stlLayers||[]).length, meshHashes: (S.P.stlLayers||[]).map(l=>l.mesh && l.mesh.h), triangles: (S.P.stlLayers||[]).map(l=>l.mesh && l.mesh.nt),
    heightsSha: hh, sessionChars: v.length, refs, inline, idbKeys: keys, inlineEstimateChars: inlineChars,
    toasts: [...document.querySelectorAll('#cpmToastHost > div')].map(d=>d.textContent) }); })()`).then(JSON.parse);
try {
  await send('Page.navigate', { url: 'about:blank' }); await sleep(300);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  await bootDone(); await settle();
  facts.adds = [];
  for (let i = 0; i < 10; i++) {
    const n0 = await nStl(); await setFile(STL); await waitN(n0); await settle(800);
    await sleep(1200); // the IndexedDB write lands, the trailing save writes the ref
    const s = await state(); facts.adds.push({ n: s.meshes, sessionChars: s.sessionChars, refs: s.refs, inline: s.inline, idbKeys: s.idbKeys, inlineEstimateChars: s.inlineEstimateChars });
    console.log('add', JSON.stringify(facts.adds.at(-1)));
  }
  await ev(`(async()=>{ (${ST}).flushSessionSave(); return 1; })()`); await sleep(4500); // garbage pass too
  facts.beforeReload = await state(); console.log('before', JSON.stringify(facts.beforeReload));
  await shot('01_ten_meshes_before_reload');
  // reload on the phone profile: 4x CPU throttle
  await send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now();
  await send('Page.reload', {}); await sleep(1000);
  facts.bootRestoreOk = await bootDone(); facts.reloadToBuiltS = +((Date.now() - t0) / 1000).toFixed(1);
  await settle();
  facts.afterReload = await state(); console.log('after', JSON.stringify(facts.afterReload));
  await shot('02_after_reload_all_ten');
  // the boot's IndexedDB step alone, timed (throttled 4x): the same call boot makes before the board is built
  facts.prepareMsThrottled4x = [];
  for (let k = 0; k < 5; k++) {
    facts.prepareMsThrottled4x.push(await ev(`(async()=>{ const B=await import('/b-spline-gen/html/core/blob-store.js'); const S=${ST};
      const sess=JSON.parse(localStorage.getItem('splineGenLastSession')); B.releaseLoadedSessionBlobs(); const t=performance.now(); await S.prepareLastSession(); const ms=performance.now()-t; B.releaseLoadedSessionBlobs(); return +ms.toFixed(1); })()`));
  }
  console.log('prepare ms (4x)', JSON.stringify(facts.prepareMsThrottled4x));
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });
  facts.same = { count: facts.afterReload.meshes === 10, hashes: JSON.stringify(facts.afterReload.meshHashes) === JSON.stringify(facts.beforeReload.meshHashes), heights: facts.afterReload.heightsSha === facts.beforeReload.heightsSha };
  // a second reload: the heights again (determinism of the restore itself)
  await send('Page.reload', {}); await sleep(1000); await bootDone(); await settle();
  facts.afterReload2 = await state(); facts.same.heights2 = facts.afterReload2.heightsSha === facts.afterReload.heightsSha;
  await shot('03_after_second_reload');
  facts.warns = warns.filter(w => /session|quota|Quota|blob|IndexedDB/i.test(w)).slice(0, 8);
} catch (e) { console.log('PROBE ERROR', e && e.stack || e); facts.err = String(e); }
finally { writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify(facts, null, 1)); ws.close(); try { process.kill(chrome.pid); } catch {} process.exit(0); }
