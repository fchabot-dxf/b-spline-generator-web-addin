// Shots of the Icon library's Openverse PHOTOS (Fred 2026-12-30: "the Wikipedia pictures are great too"), at 390 px:
//  1. "cat" in All: the emoji, then Openverse's photos + drawings (the All | Drawings | Photos strip under the search box);
//  2. the Openverse tab on Photos, then on Drawings;
//  3. a real tap on a photo -> a layer of the selected Pixel feature; its colour picture beside the grey it became; the 3D view.
// Openverse is NEVER called: the app's search goes to the worker route (on a loopback page the dead cloud-off address) and is
// answered from tests/fixtures/openverse/ by its category; Openverse's thumbnail URLs (api.openverse.org/v1/images/<id>/thumb/)
// are answered with a redirect to the same file's 330 px copy on Wikimedia Commons; the full photos load from Commons.
//   node tools/repro/openverse_photos_shots.mjs [outDir=.evidence/openverse-photos] [httpPort=9827] [cdpPort=9828]
// Starts its own tools/brick-matrix/serve.py and Chrome; stops only those two PIDs.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, mkdtempSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../bspline-frame-builder');
const FIX = path.resolve(HERE, '../../tests/fixtures/openverse');
const OUT = path.resolve(process.argv[2] || '.evidence/openverse-photos'), HTTP = Number(process.argv[3] || 9827), CDP = Number(process.argv[4] || 9828);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(os.tmpdir(), `openverse-photos-shots-${CDP}.log`), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'openverse-photos-shots-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--window-size=390,844', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = JSON.stringify(r.result.exceptionDetails).slice(0, 600); console.log('EVAL', d); return `EVAL ERROR ${d}`; } return r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); console.log('shot', path.join(OUT, name)); };

const ROUTE = 'http://127.0.0.1:9/cloud-off/openverse/'; // the page's BSPLINE_PRESETS_API_URL on loopback + the route
const THUMBS = 'https://api.openverse.org/';
const FIXTURES = { illustration: readFileSync(path.join(FIX, 'images-q-cat-illustration.json')), photograph: readFileSync(path.join(FIX, 'images-q-cat-photograph.json')), all: readFileSync(path.join(FIX, 'images-q-cat-all.json')) };
// id -> its picture's 330 px copy on Commons (/commons/a/ab/F.jpg -> /commons/thumb/a/ab/F.jpg/330px-F.jpg)
const thumbOf = new Map();
for (const buf of Object.values(FIXTURES)) for (const r of JSON.parse(buf).results) {
  const m = /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/(\w\/\w\w)\/([^/?#]+)/.exec(r.url);
  if (m) thumbOf.set(r.id, `${m[1]}/thumb/${m[2]}/${m[3]}/330px-${m[3]}`);
}
const asked = { search: [], thumbs: 0, thumbMissing: 0 };
const fulfil = (requestId, code, headers, body = '') => ws.send(JSON.stringify({ id: ++id, method: 'Fetch.fulfillRequest', params: { requestId, responseCode: code, responseHeaders: headers, body } }));

for (let k = 0; k < 60 && !ws; k++) { try { const p = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); } } catch (_) { /* booting */ } await sleep(500); }
ws.addEventListener('message', (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description || '').split('\n')[0]);
  else if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  else if (msg.method === 'Fetch.requestPaused') {
    const { requestId, request } = msg.params;
    if (request.url.startsWith(ROUTE)) {
      const category = new URL(request.url).searchParams.get('category') || 'all';
      asked.search.push(category);
      fulfil(requestId, 200, [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: 'application/json' }], (FIXTURES[category] || FIXTURES.all).toString('base64'));
    } else if (request.url.startsWith(THUMBS)) { // a thumbnail: never the real API
      const oid = (/\/images\/([^/]+)\/thumb/.exec(request.url) || [])[1];
      const to = oid && thumbOf.get(oid);
      if (to) { asked.thumbs++; fulfil(requestId, 302, [{ name: 'Location', value: to }]); } else { asked.thumbMissing++; fulfil(requestId, 404, [{ name: 'Content-Type', value: 'text/plain' }]); }
    } else ws.send(JSON.stringify({ id: ++id, method: 'Fetch.continueRequest', params: { requestId } }));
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
const imagesLoaded = () => ev(`(async()=>{ for (let i = 0; i < 60; i++) { const imgs=[...document.querySelectorAll('#iconLibGrid .icon-lib-tile[data-source="openverse"] img.icon-lib-thumb')];
  if (imgs.length && imgs.every((im) => im.complete)) break; await new Promise((r) => setTimeout(r, 250)); } return 1; })()`);
try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
  await send('Fetch.enable', { patterns: [{ urlPattern: `${ROUTE}*`, requestStage: 'Request' }, { urlPattern: `${THUMBS}*`, requestStage: 'Request' }] });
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
  out.feature = JSON.parse(await ev(`(async()=>{ const HP = await import('./main/height-panel.js'); const f = await HP.newHeightPatch(); HP.setHeightStampFields(f.id, { surfaceFlat: 1, surfaceTexture: 0 }); await HP.whenHeightIdle(); return JSON.stringify({ id: f.id, name: f.name }); })()`));
  await settled();
  await tap('#viewMode_2d'); await sleep(2500);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await ev(`(async()=>{ const T = await import('./main/editor-tabs.js'); T.setEditorTab('height'); await new Promise((r) => setTimeout(r, 900)); return 1; })()`);
  await ev(`(()=>{ const b=document.querySelector('[data-height-tool="iconLibrary"]'); if (b) b.scrollIntoView({ block: 'nearest', inline: 'center' }); return 1; })()`); await sleep(300);
  out.tapButton = await tap('[data-height-tool="iconLibrary"]'); await sleep(1500);
  await ev(`(()=>{ const i=document.getElementById('iconLibQuery'); i && i.focus(); return 1; })()`);
  await send('Input.insertText', { text: 'cat' }); await sleep(2500); await imagesLoaded();
  const count = () => ev(`JSON.stringify({ status: document.getElementById('iconLibStatus')?.textContent, notes: document.getElementById('iconLibNotes')?.textContent || '',
    kindsShown: !document.querySelector('.icon-lib-kind-row')?.hidden, kinds: [...document.querySelectorAll('#iconLibKinds .ui-tab')].map((b) => [b.textContent, Math.round(b.getBoundingClientRect().height), b.classList.contains('active')]),
    tiles: [...document.querySelectorAll('#iconLibGrid .icon-lib-tile')].map((t) => t.dataset.kind || t.dataset.source).reduce((a, s) => (a[s] = (a[s] || 0) + 1, a), {}),
    noPicture: document.querySelectorAll('#iconLibGrid .stl-lib-nopic').length })`);
  out.all = JSON.parse(await count()); console.log('all', JSON.stringify(out.all)); await shot('01-search-cat-all.png');
  await ev(`(()=>{ const t=document.querySelector('#iconLibGrid .icon-lib-tile[data-source="openverse"]'); if (t) t.scrollIntoView({ block: 'start' }); return 1; })()`); await sleep(1500); await imagesLoaded();
  await shot('02-search-cat-all-openverse-photos-and-drawings.png');
  await ev(`(()=>{ document.querySelector('.icon-lib-results')?.scrollTo(0, 0); return 1; })()`);
  await tap('#iconLibTab_openverse'); await sleep(1500);
  out.tapPhotos = await tap('#iconLibKind_photos'); await sleep(2500); await imagesLoaded();
  out.photos = JSON.parse(await count()); console.log('photos', JSON.stringify(out.photos)); await shot('03-openverse-photos.png');
  await tap('#iconLibKind_drawings'); await sleep(2500); await imagesLoaded();
  out.drawings = JSON.parse(await count()); console.log('drawings', JSON.stringify(out.drawings)); await shot('04-openverse-drawings.png');
  await tap('#iconLibKind_photos'); await sleep(2500); await imagesLoaded();
  // a real tap on the first photo
  const before = JSON.parse(await ev(`(async()=>{ const { P } = await import('./core/state.js'); const HP = await import('./main/height-panel.js'); const a = HP.activeHeightLayer();
    return JSON.stringify({ features: P.heightLayers.length, layers: a && a.layers ? a.layers.length : 1, active: a && a.id, undo: window.svgEditor?._undoStack?.length ?? -1 }); })()`));
  out.photoPicked = await ev(`(()=>{ const t=document.querySelector('#iconLibGrid .icon-lib-tile[data-kind="photo"]'); return t ? t.getAttribute('aria-label') : null; })()`);
  out.tapPhoto = await tap('#iconLibGrid .icon-lib-tile[data-kind="photo"]'); await sleep(500);
  await ev(`(async()=>{ const HP = await import('./main/height-panel.js'); for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 250)); await HP.whenHeightIdle(); } return 1; })()`);
  const after = JSON.parse(await ev(`(async()=>{ const { P } = await import('./core/state.js'); const HP = await import('./main/height-panel.js'); const a = HP.activeHeightLayer();
    const l = a && a.layers ? a.layers[a.layers.length - 1] : null;
    return JSON.stringify({ features: P.heightLayers.length, layers: a && a.layers ? a.layers.length : 1, active: a && a.id, undo: window.svgEditor?._undoStack?.length ?? -1, top: l && l.name,
      iconSource: l && l.iconSource ? { library: l.iconSource.library, url: l.iconSource.url, licence: l.iconSource.credit && l.iconSource.credit.licence, creator: l.iconSource.credit && l.iconSource.credit.creator } : null,
      vectorSource: !!(l && l.vectorSource), sheet: !!document.getElementById('iconLibOverlay') }); })()`));
  out.place = { before, after }; console.log('place', JSON.stringify(out.place));
  await shot('05-photo-placed-in-editor.png');
  // the grey mapping: the photo (its own aspect) beside the grey the layer holds around the feature's centre
  out.grey = JSON.parse(await ev(`(async()=>{ const HP = await import('./main/height-panel.js'); const R = await import('./core/height/raster.js');
    const a = HP.activeHeightLayer(); const l = a.layers[a.layers.length - 1]; await R.ensureRasterDecoded(l.raster); const v = R.decodedRaster(l.raster), cols = l.raster.cols, rows = l.raster.rows;
    const sz = a.sizeIn || { w: 0, h: 0 }; const ppi = cols / sz.w; const cx = cols / 2, cy = rows / 2, half = Math.round(ppi * 0.5);
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = l.iconSource.url; await img.decode();
    const k = Math.min(2 * half / img.naturalWidth, 2 * half / img.naturalHeight), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const c = document.createElement('canvas'); c.width = 2 * half * 2 + 20; c.height = 2 * half; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, Math.round((2 * half - w) / 2), Math.round((2 * half - h) / 2), w, h);
    const id = g.createImageData(2 * half, 2 * half);
    for (let y = 0; y < 2 * half; y++) for (let x = 0; x < 2 * half; x++) { const col = Math.round(cx - half + x), row = Math.round(cy + half - 1 - y); const q = (y * 2 * half + x) * 4;
      const val = col >= 0 && row >= 0 && col < cols && row < rows ? v[row * cols + col] : 0; const gv = Math.round(255 * Math.max(0, Math.min(1, val))); id.data.set([gv, gv, gv, 255], q); }
    g.putImageData(id, 2 * half + 20, 0);
    return JSON.stringify({ png: c.toDataURL('image/png'), grid: [cols, rows], sizeIn: sz, ppi, photo: [img.naturalWidth, img.naturalHeight] }); })()`));
  if (out.grey && out.grey.png) { writeFileSync(path.join(OUT, '06-grey-mapping-photo-vs-height.png'), Buffer.from(out.grey.png.split(',')[1], 'base64')); delete out.grey.png; }
  console.log('grey', JSON.stringify(out.grey));
  await tap('#viewMode_3d_editor'); await sleep(2500); await settled();
  await ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
    o._targetOrb.q.setFromEuler(new T.Euler(0.45, 0, 0, 'ZXY')); o._targetOrb.r = 2.4; o._targetOrb.target.set(0, 0, 0.4);
    o._orb.q.copy(o._targetOrb.q); o._orb.r = o._targetOrb.r; o._orb.target.copy(o._targetOrb.target);
    p._camera.position.addVectors(o._orb.target, new T.Vector3(0, 0, o._orb.r).applyQuaternion(o._orb.q)); p._camera.quaternion.copy(o._orb.q);
    if (typeof p.updateFrustum === 'function') p.updateFrustum(); else if (typeof o.updateFrustum === 'function') o.updateFrustum();
    p._needsRender = true; await new Promise((r) => setTimeout(r, 900)); return 1; })()`);
  await shot('07-photo-placed-3d.png');
  out.requests = asked; // the searches answered from the fixtures by category; thumbnails redirected to Commons
  out.exceptions = errors.slice(0, 8);
  writeFileSync(path.join(OUT, 'openverse-photos-shots.json'), JSON.stringify(out, null, 1));
  console.log('requests', JSON.stringify(asked), 'exceptions', JSON.stringify(out.exceptions));
} finally { stop(); }
setTimeout(() => process.exit(0), 500);
