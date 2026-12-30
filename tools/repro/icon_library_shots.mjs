// THE PIXEL ICON LIBRARY (Fred 2026-12-29) -- shots at 390 x 844 (phone), headless Chrome (hidden), a fresh board (seeded random):
//  1. the editor's Pixel tools with the Icon library button (beside Text), a Pixel feature selected;
//  2. a real tap on it -> the sheet; "cat" typed (CDP insertText) -> All, then the Noto tab, then the Fluent tab;
//  3. a real tap on the Fluent cat -> placed into the selected feature (counts before / after, undo steps);
//  4. the grey it became next to its colour picture (the mapping), then the 3D view of the board.
// The Fluent pictures are not on the asset site yet: their requests (FLUENT_EMOJI_BASE) are answered from the build's out folder
// through CDP (Fetch.fulfillRequest), so the app reads its real declared base. Noto comes from the live asset site. Openverse is
// NEVER called: the app asks the worker's /openverse/images route, which on a loopback page is the dead cloud-off address; those
// requests get the response captured once (tests/fixtures/openverse/images-q-cat-illustration.json) through the same CDP route;
// the drawings themselves load from Wikimedia.
//   node tools/repro/icon_library_shots.mjs [outDir=shots/icon-library] [httpPort=9825] [cdpPort=9826]
// Starts its own tools/brick-matrix/serve.py and Chrome; stops only those two PIDs.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, mkdtempSync, openSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../bspline-frame-builder');
const FLUENT_OUT = path.resolve(HERE, '../fluent-emoji-build/out/fluent-emoji/flat');
const OUT = path.resolve(process.argv[2] || 'shots/icon-library'), HTTP = Number(process.argv[3] || 9825), CDP = Number(process.argv[4] || 9826);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(os.tmpdir(), `icon-library-shots-${CDP}.log`), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'icon-library-shots-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--window-size=390,844', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = JSON.stringify(r.result.exceptionDetails).slice(0, 600); console.log('EVAL', d); return `EVAL ERROR ${d}`; } return r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); console.log('shot', path.join(OUT, name)); };
const FLUENT_PREFIX = 'https://fchabot-assets.pages.dev/fluent-emoji/flat/';
const OPENVERSE_PREFIX = 'http://127.0.0.1:9/cloud-off/openverse/'; // the page's BSPLINE_PRESETS_API_URL on loopback + the route
const OPENVERSE_FIXTURE = readFileSync(path.resolve(HERE, '../../tests/fixtures/openverse/images-q-cat-illustration.json'));
let openverseAsked = [];
for (let k = 0; k < 60 && !ws; k++) { try { const p = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); } } catch (_) { /* booting */ } await sleep(500); }
let fluentServed = 0, fluentMissing = 0;
ws.addEventListener('message', (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description || '').split('\n')[0]);
  else if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  else if (msg.method === 'Fetch.requestPaused') {
    const { requestId, request } = msg.params;
    if (request.url.startsWith(OPENVERSE_PREFIX)) {
      openverseAsked.push(request.url);
      ws.send(JSON.stringify({ id: ++id, method: 'Fetch.fulfillRequest', params: { requestId, responseCode: 200, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: 'application/json' }], body: OPENVERSE_FIXTURE.toString('base64') } }));
      return;
    }
    const name = decodeURIComponent(request.url.slice(FLUENT_PREFIX.length).split('?')[0]);
    const file = path.join(FLUENT_OUT, path.basename(name));
    const headers = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: 'image/svg+xml' }];
    if (name && existsSync(file)) { fluentServed++; ws.send(JSON.stringify({ id: ++id, method: 'Fetch.fulfillRequest', params: { requestId, responseCode: 200, responseHeaders: headers, body: readFileSync(file).toString('base64') } })); }
    else { fluentMissing++; ws.send(JSON.stringify({ id: ++id, method: 'Fetch.fulfillRequest', params: { requestId, responseCode: 404, responseHeaders: headers, body: '' } })); }
  }
});
async function mouseAt(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
}
/** A real tap at the centre of `sel`, only when it is what the pointer hits there. */
async function tap(sel) {
  const at = JSON.parse(await ev(`JSON.stringify((()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return { miss: 'MISSING' }; e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r=e.getBoundingClientRect(); if(!r.width||!r.height) return { miss: 'HIDDEN' }; const x=r.left+r.width/2, y=r.top+r.height/2, h=document.elementFromPoint(x,y);
    return h && (h===e || e.contains(h)) ? { x, y, w: r.width, h: r.height } : { miss: 'COVERED by ' + (h ? (h.id || String(h.className || h.tagName)) : 'nothing') }; })())`));
  if (at.miss) { console.log('tap', sel, at.miss); return at; }
  await mouseAt(at.x, at.y);
  return at;
}
try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
  await send('Fetch.enable', { patterns: [{ urlPattern: `${FLUENT_PREFIX}*`, requestStage: 'Request' }, { urlPattern: `${OPENVERSE_PREFIX}*`, requestStage: 'Request' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  const APP = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HTTP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: APP });
  for (let k = 0; k < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); k++) await sleep(500);
  const settled = () => ev(`(async()=>{ const m=await import('./core/state.js'); let last='', same=0; for (let i=0;i<240;i++){ await new Promise(r=>setTimeout(r,500));
    const h=m.lastResult?.heights; const k=h ? m.lastResultGeneration + ':' + h[Math.floor(h.length/2)] + ':' + h[Math.floor(h.length/3)] : 'none'; if (k===last){ if(++same>=4) return k; } else { same=0; last=k; } } return last; })()`);
  await settled();
  const out = {};
  // a Pixel feature, selected (the '+ Pixel' path; Flat emboss so the icon reads on this textured board), then the editor's Pixel tab
  out.feature = JSON.parse(await ev(`(async()=>{ const HP = await import('./main/height-panel.js'); const f = await HP.newHeightPatch(); HP.setHeightStampFields(f.id, { surfaceFlat: 1, surfaceTexture: 0 }); await HP.whenHeightIdle(); return JSON.stringify({ id: f.id, name: f.name }); })()`));
  await settled();
  await tap('#viewMode_2d'); await sleep(2500);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await ev(`(async()=>{ const T = await import('./main/editor-tabs.js'); T.setEditorTab('height'); await new Promise((r) => setTimeout(r, 900)); return 1; })()`);
  out.button = JSON.parse(await ev(`JSON.stringify((()=>{ const b=document.querySelector('[data-height-tool="iconLibrary"]'); const t=document.querySelector('[data-height-tool="text"]'); if(!b) return null; const r=b.getBoundingClientRect();
    return { label: b.getAttribute('aria-label'), w: r.width, h: r.height, afterText: !!t && t.nextElementSibling === b, svg: !!b.querySelector('svg') }; })())`));
  console.log('button', JSON.stringify(out.button));
  await ev(`(()=>{ const b=document.querySelector('[data-height-tool="iconLibrary"]'); if (b) b.scrollIntoView({ block: 'nearest', inline: 'center' }); return 1; })()`); await sleep(300);
  await shot('01-pixel-tools-icon-library-button.png');
  out.tapButton = await tap('[data-height-tool="iconLibrary"]'); await sleep(1500);
  out.sheetOpen = await ev(`!!document.getElementById('iconLibOverlay')`);
  await ev(`(()=>{ const i=document.getElementById('iconLibQuery'); i && i.focus(); return 1; })()`);
  await send('Input.insertText', { text: 'cat' }); await sleep(2500);
  const count = () => ev(`JSON.stringify({ status: document.getElementById('iconLibStatus')?.textContent, notes: document.getElementById('iconLibNotes')?.textContent || '', tiles: [...document.querySelectorAll('#iconLibGrid .icon-lib-tile')].map((t) => t.dataset.source).reduce((a, s) => (a[s] = (a[s] || 0) + 1, a), {}),
    tile: (() => { const t=document.querySelector('#iconLibGrid .icon-lib-tile'); if(!t) return null; const r=t.getBoundingClientRect(); return [r.width, r.height]; })(), tabs: [...document.querySelectorAll('#iconLibTabs .ui-tab')].map((b) => [b.textContent, b.getBoundingClientRect().height]) })`);
  out.all = JSON.parse(await count()); console.log('all', JSON.stringify(out.all)); await shot('02-search-cat-all.png');
  await ev(`(()=>{ const t=document.querySelector('#iconLibGrid .icon-lib-tile[data-source="openverse"]'); if (t) t.scrollIntoView({ block: 'start' }); return 1; })()`); await sleep(2500);
  await shot('02b-search-cat-all-openverse-after-local.png');
  await ev(`(()=>{ document.querySelector('.icon-lib-results')?.scrollTo(0, 0); return 1; })()`);
  await tap('#iconLibTab_noto'); await sleep(2000); out.noto = JSON.parse(await count()); console.log('noto', JSON.stringify(out.noto)); await shot('03-search-cat-noto-tab.png');
  await tap('#iconLibTab_openverse'); await sleep(3500); out.openverse = JSON.parse(await count()); console.log('openverse', JSON.stringify(out.openverse)); await shot('04b-search-cat-openverse-tab.png');
  await tap('#iconLibTab_fluent'); await sleep(2000); out.fluent = JSON.parse(await count()); console.log('fluent', JSON.stringify(out.fluent)); await shot('04-search-cat-fluent-tab.png');
  // a real tap on the Fluent cat face
  const before = JSON.parse(await ev(`(async()=>{ const { P } = await import('./core/state.js'); const HP = await import('./main/height-panel.js'); const a = HP.activeHeightLayer();
    return JSON.stringify({ features: P.heightLayers.length, layers: a && a.layers ? a.layers.length : 1, active: a && a.id, undo: window.svgEditor?._undoStack?.length ?? -1 }); })()`));
  out.tapCat = await tap('#iconLibGrid .icon-lib-tile[data-emoji="\u{1F431}"]'); await sleep(500);
  await ev(`(async()=>{ const HP = await import('./main/height-panel.js'); for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 250)); await HP.whenHeightIdle(); } return 1; })()`);
  const after = JSON.parse(await ev(`(async()=>{ const { P } = await import('./core/state.js'); const HP = await import('./main/height-panel.js'); const a = HP.activeHeightLayer();
    const l = a && a.layers ? a.layers[a.layers.length - 1] : null;
    return JSON.stringify({ features: P.heightLayers.length, layers: a && a.layers ? a.layers.length : 1, active: a && a.id, undo: window.svgEditor?._undoStack?.length ?? -1, top: l && l.name, sheet: !!document.getElementById('iconLibOverlay') }); })()`));
  out.place = { before, after }; console.log('place', JSON.stringify(out.place));
  await shot('05-placed-in-editor.png');
  // the grey mapping: the cat's colour picture beside the grey the layer holds (the patch's decoded raster, its 1 x 1 in box)
  out.grey = JSON.parse(await ev(`(async()=>{ const HP = await import('./main/height-panel.js'); const R = await import('./core/height/raster.js'); const L = await import('./core/height/layer.js');
    const a = HP.activeHeightLayer(); const l = a.layers[a.layers.length - 1]; await R.ensureRasterDecoded(l.raster); const v = R.decodedRaster(l.raster), cols = l.raster.cols, rows = l.raster.rows;
    const sz = a.sizeIn || { w: 0, h: 0 }; const ppi = cols / sz.w; const cx = cols / 2, cy = rows / 2, half = Math.round(ppi * 0.5);
    const c = document.createElement('canvas'); c.width = 2 * half * 2 + 20; c.height = 2 * half; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    const img = new Image(); img.src = 'https://fchabot-assets.pages.dev/fluent-emoji/flat/cat_face.svg'; img.crossOrigin = 'anonymous'; await img.decode(); g.drawImage(img, 0, 0, 2 * half, 2 * half);
    const id = g.createImageData(2 * half, 2 * half);
    for (let y = 0; y < 2 * half; y++) for (let x = 0; x < 2 * half; x++) { const col = Math.round(cx - half + x), row = Math.round(cy + half - 1 - y); const k = (y * 2 * half + x) * 4;
      const val = col >= 0 && row >= 0 && col < cols && row < rows ? v[row * cols + col] : 0; const gv = Math.round(255 * Math.max(0, Math.min(1, val))); id.data.set([gv, gv, gv, 255], k); }
    g.putImageData(id, 2 * half + 20, 0);
    return JSON.stringify({ png: c.toDataURL('image/png'), grid: [cols, rows], sizeIn: sz, ppi }); })()`));
  writeFileSync(path.join(OUT, '06-grey-mapping-colour-vs-height.png'), Buffer.from(out.grey.png.split(',')[1], 'base64')); delete out.grey.png;
  console.log('grey', JSON.stringify(out.grey));
  // the 3D view
  await tap('#viewMode_3d_editor'); await sleep(2500); await settled();
  await ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
    o._targetOrb.q.setFromEuler(new T.Euler(0.45, 0, 0, 'ZXY')); o._targetOrb.r = 2.4; o._targetOrb.target.set(0, 0, 0.4);
    o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
    p._camera.position.addVectors(o._orb.target, new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q)); p._camera.quaternion.copy(o._orb.q);
    if (typeof p.updateFrustum === 'function') p.updateFrustum(); else if (typeof o.updateFrustum === 'function') o.updateFrustum();
    p._needsRender = true; await new Promise((r) => setTimeout(r, 900)); return 1; })()`);
  await shot('07-placed-icon-3d.png');
  out.fluentRequests = { served: fluentServed, missing: fluentMissing };
  out.openverseRequests = openverseAsked.length; // answered from the fixture, never the real API
  out.exceptions = errors.slice(0, 8);
  writeFileSync(path.join(OUT, 'icon-library-shots.json'), JSON.stringify(out, null, 1));
  console.log('fluent', JSON.stringify(out.fluentRequests), 'exceptions', JSON.stringify(out.exceptions));
} finally { stop(); }
setTimeout(() => process.exit(0), 500);
