// COVER per type (Fred 2026-12-27, "Yes, Cover for all new layers"; main/layer-stack.js FEATURE_CARD_ROWS 'over'): headless
// Chrome (hidden) at 820 x 1180, a fresh flat board with a 0.25 in Vector plateau ("Base") under everything, then ONE feature
// of each type over its edge -- a Vector, a Mesh, the Bricks (a Wall), a Lattice -- shot in 3D on Add, then on Cover, through
// each type's own "Over features below" card setter. Prints the heights on / off the plateau under each feature.
//   node tools/repro/cover_all_types_shots.mjs <outDir> [httpPort=9791] [cdpPort=9792]
// Starts its own tools/brick-matrix/serve.py and Chrome; stops only those two PIDs. workers.dev is blocked.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../bspline-frame-builder');
const OUT = path.resolve(process.argv[2] || 'cover-shots'), HTTP = Number(process.argv[3] || 9791), CDP = Number(process.argv[4] || 9792);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(os.tmpdir(), `cover-shots-${CDP}.log`), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'cover-shots-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--window-size=820,1180', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = JSON.stringify(r.result.exceptionDetails).slice(0, 400); console.log('EVAL', d); return `EVAL ERROR ${d}`; } return r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); console.log('shot', path.join(OUT, name)); };
for (let k = 0; k < 60 && !ws; k++) { try { const p = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); } } catch (_) { /* booting */ } await sleep(500); }
ws.addEventListener('message', (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description || '').split('\n')[0]); else if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); });
try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' });
  await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 1, mobile: false });
  const APP = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HTTP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: APP });
  for (let k = 0; k < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); k++) await sleep(500);
  const settled = () => ev(`(async()=>{ const m=await import('./core/state.js'); let last='', same=0; for (let i=0;i<120;i++){ await new Promise(r=>setTimeout(r,500));
    const h=m.lastResult?.heights; const k=h ? m.lastResultGeneration + ':' + h[Math.floor(h.length/2)] + ':' + h[Math.floor(h.length/3)] : 'none'; if (k===last){ if(++same>=4) return k; } else { same=0; last=k; } } return last; })()`);
  await settled();
  console.log('flat', await ev(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); document.getElementById('uiTierFull')?.click(); await W(500);
    const f=document.getElementById('shapeFlat'); if (f && !f.checked) f.click(); const t=document.getElementById('textureStrength');
    if (t) { t.value='0'; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('change')); } await W(3000); return 'flat ' + (f && f.checked); })()`));
  await settled();
  // the editor, the Base plateau (saved-style: no cover) and the Vector on top
  const EDITOR = `const st = await import('./core/state.js'); const L = await import('./editor/layers.js'); const C = await import('./editor/editor-commit.js');
    const W = (ms) => new Promise((r) => setTimeout(r, ms)); const tabs = await import('./main/editor-tabs.js');
    const shown = () => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; };
    if (!shown()) document.getElementById('viewMode_2d')?.click(); for (let i=0;i<80 && !(shown() && window.svgEditor?._sketchLayer);i++) await W(250); await W(1200);
    tabs.setEditorTab('artwork'); const ed = window.svgEditor; const BW = ed._mW || st.P.widthIn, BH = ed._mH || st.P.heightIn;`;
  const APPLY = `document.getElementById('editorApply')?.click(); for (let i=0;i<80 && shown();i++) await W(250); await W(1500);`;
  console.log('base+vector', await ev(`(async()=>{ ${EDITOR}
    const b = L.addLayer(ed, { skipUndo: true, name: 'Base' }); delete b.cover; Object.assign(b, { depth: 0.25, profile: 'flat', suppression: 0, layerName: 'Base' });
    ed._sketchLayer.rect(BW * 0.5, BH * 0.4).move(BW * 0.25, BH * 0.3).attr({ 'data-layer': b.id, fill: '#8a8a8a', stroke: '#8a8a8a', 'stroke-width': 0.02 });
    const v = L.addLayer(ed, { skipUndo: true, name: 'Sign' }); Object.assign(v, { depth: 0.12, profile: 'flat', suppression: 0, layerName: 'Sign' });
    ed._sketchLayer.circle(BW * 0.3).move(BW * 0.6, BH * 0.36).attr({ 'data-layer': v.id, fill: '#b5651d', stroke: '#b5651d', 'stroke-width': 0.02 });
    L.setActiveLayer(ed, v.id); C.commitEdit(ed); ${APPLY}
    return JSON.stringify({ base: b.id, sign: v.id, cover: v.cover, BW, BH }); })()`));
  await settled();
  const S = `const S = await import('./main/layer-stack.js'); const W = (ms) => new Promise((r) => setTimeout(r, ms));`;
  // heights at board points (inches from the board's centre, +Y up)
  const probe = (tag, pts) => ev(`(async()=>{ const { P, lastResult: r } = await import('./core/state.js'); if (!r || !r.heights) return 'no build';
    const at = ([x, y]) => { const i = Math.round((x + P.widthIn / 2) / P.widthIn * (r.nx - 1)), j = Math.round((y + P.heightIn / 2) / P.heightIn * (r.nz - 1)); return +r.heights[j * r.nx + i].toFixed(4); };
    return JSON.stringify(${JSON.stringify(pts)}.map(at)); })()`).then((v) => console.log(tag, 'heights', v));
  const setOver = (pred, v) => ev(`(async()=>{ ${S} const it = S.stackItems().find(${pred}); if (!it) return 'no item';
    const spec = S.FEATURE_TYPES[it.type].rows.over; await spec.set(it, '${v}'); await W(800); return it.key + ' ' + spec.get(S.stackItems().find((i) => i.key === it.key)); })()`);
  const pair = async (tag, pred, pts) => {
    for (const v of ['add', 'cover']) { console.log(tag, v, await setOver(pred, v)); await settled(); await probe(`${tag}-${v}`, pts); await shot(`${tag}-${v}-3d.png`); }
  };
  // board 7 x 9 (the fresh board; editor y runs down): the plateau spans x -1.75..1.75, y -1.8..1.8; the Sign disc (r 1.05) is
  // centred at (1.75, 0.21) -- probed on the plateau under it, past the plateau under it, and on the plateau alone
  await pair('vector', `(i) => i.type === 'draw' && /Sign/.test(i.ref.name || '')`, [[1.3, 0.21], [2.3, 0.21], [-1, -1]]);
  console.log('sign off', await ev(`(async()=>{ const L = await import('./editor/layers.js'); const ed = window.svgEditor; const v = ed._layers.find((l) => l.name === 'Sign'); L.setLayerStampField(ed, v.id, 'carve', false); return 'ok'; })()`));
  await settled();
  // a Mesh (a pyramid soup) over the plateau's corner
  console.log('mesh', await ev(`(async()=>{ const M = await import('./main/stl-panel.js'); const tri = (a, b, c) => [...a, ...b, ...c];
    const A = [-5, -5, 0], B = [5, -5, 0], C = [5, 5, 0], D = [-5, 5, 0], T = [0, 0, 4];
    const rec = M.addStlFromSoup(Float32Array.from([tri(A, B, T), tri(B, C, T), tri(C, D, T), tri(D, A, T), tri(A, C, B), tri(A, D, C)].flat()), 'Pyramid');
    M.setStlField('posX', 1.6, rec.id); M.setStlField('posY', -1.6, rec.id); M.setStlField('scale', 0.6, rec.id);
    return JSON.stringify({ id: rec.id, blend: rec.blend }); })()`));
  await settled();
  await pair('mesh', `(i) => i.type === 'stl'`, [[1.6, -1.6], [1.0, -1.0], [2.2, -2.2]]);
  console.log('mesh off', await ev(`(async()=>{ const M = await import('./main/stl-panel.js'); const { P } = await import('./core/state.js'); M.setStlEnabled(P.stlLayers[0].id, false); return 'ok'; })()`));
  await settled();
  // the Bricks: '+ Add feature > Bricks' in the editor's stack (lays the Wall)
  console.log('bricks', await ev(`(async()=>{ ${EDITOR}
    document.getElementById('editorLayerStackAddBtn')?.click(); await W(600); document.getElementById('editorLayerStackAdd_brick')?.click(); await W(6000);
    ${APPLY} const { P: PP } = await import('./core/state.js'); return JSON.stringify({ cover: PP.brickSettings && PP.brickSettings.cover, layers: ed._layers.map((l) => l.name) }); })()`));
  await settled();
  await pair('bricks', `(i) => i.type === 'brick'`, [[0, 0], [1.2, 1.2], [3, 4]]);
  console.log('bricks off', await ev(`(async()=>{ ${S} const it = S.stackItems().find((i) => i.type === 'brick'); if (it) await S.FEATURE_TYPES.brick.enabled.set(it, false); await W(800); return 'ok'; })()`));
  await settled();
  // a Lattice: '+ Add feature > Lattice' (generated, stamped); Cover / Add written to every kind layer of it
  console.log('lattice', await ev(`(async()=>{ ${EDITOR}
    document.getElementById('editorLayerStackAddBtn')?.click(); await W(600); document.getElementById('editorLayerStackAdd_lattice')?.click(); await W(8000);
    ${APPLY} return JSON.stringify(ed._layers.map((l) => [l.name, l.cover])); })()`));
  await settled();
  for (const v of ['add', 'cover']) {
    console.log('lattice', v, await ev(`(async()=>{ ${S} const L = await import('./editor/layers.js'); const it = S.stackItems().find((i) => i.type === 'lattice'); if (!it) return 'no lattice';
      const kinds = window.svgEditor._layers.filter((l) => ['Rails', 'Ties', 'Nodes', 'Contour'].includes(l.name)); const ids = kinds.map((l) => l.id); L.setLayerStampField(window.svgEditor, ids, 'cover', '${v}' === 'cover' ? true : undefined); await W(800); return ids.join(','); })()`));
    await settled(); await probe(`lattice-${v}`, [[0, 0], [1, 1], [-1.2, 0.8]]); await shot(`lattice-${v}-3d.png`);
  }
  console.log('exceptions', JSON.stringify(errors));
} finally { stop(); }
setTimeout(() => process.exit(0), 500);
