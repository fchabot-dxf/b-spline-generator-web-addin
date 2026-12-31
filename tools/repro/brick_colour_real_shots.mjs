// BRICK COLOUR ONLY WHERE THE BRICKS ARE REAL (Fred 2026-12-31: "joints painted only when they're real, same with the actual
// bricks too"): headless Chrome (hidden) at 820 x 1180, a fresh flat board, '+ Add feature > Bricks' (the Wall) in the Colour
// look with a white grout paint, then a Mesh (a pyramid) on Cover over the wall's middle -- shot in 3D (the 3D view clipped, 2x).
// Prints the drape's mask facts and the heights hash (the carving must not change with the colours).
//   node tools/repro/brick_colour_real_shots.mjs <outDir> <tag> [httpPort=9795] [cdpPort=9796]
// Starts its own tools/brick-matrix/serve.py and Chrome; stops only those two PIDs. workers.dev is blocked.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, openSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../bspline-frame-builder');
const OUT = path.resolve(process.argv[2] || 'brick-colour-real'), TAG = process.argv[3] || 'shot';
const HTTP = Number(process.argv[4] || 9795), CDP = Number(process.argv[5] || 9796);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(os.tmpdir(), `brick-colour-real-${CDP}.log`), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'brick-colour-real-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--window-size=820,1180', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = JSON.stringify(r.result.exceptionDetails).slice(0, 400); console.log('EVAL', d); return `EVAL ERROR ${d}`; } return r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: 100, y: 40, width: 620, height: 330, scale: 2 } }); const f = path.join(OUT, `${TAG}-${name}.png`); writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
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
    const h=m.lastResult?.heights; const k=h ? m.lastResultGeneration + ':' + h[Math.floor(h.length/2)] + ':' + h[Math.floor(h.length/3)] + ':' + !!window.__preview?._drapeTexture : 'none'; if (k===last){ if(++same>=6) return k; } else { same=0; last=k; } } return last; })()`);
  await settled();
  console.log('flat', await ev(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); document.getElementById('uiTierFull')?.click(); await W(500);
    const f=document.getElementById('shapeFlat'); if (f && !f.checked) f.click(); const t=document.getElementById('textureStrength');
    if (t) { t.value='0'; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('change')); } await W(3000); return 'flat ' + (f && f.checked); })()`));
  await settled();
  const EDITOR = `const W = (ms) => new Promise((r) => setTimeout(r, ms));
    const shown = () => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; };
    if (!shown()) document.getElementById('viewMode_2d')?.click(); for (let i=0;i<80 && !(shown() && window.svgEditor?._sketchLayer);i++) await W(250); await W(1200);
    const ed = window.svgEditor;`;
  const APPLY = `document.getElementById('editorApply')?.click(); for (let i=0;i<80 && shown();i++) await W(250); await W(1500);`;
  console.log('bricks', await ev(`(async()=>{ ${EDITOR}
    document.getElementById('editorLayerStackAddBtn')?.click(); await W(600); document.getElementById('editorLayerStackAdd_brick')?.click(); await W(6000);
    ${APPLY} return JSON.stringify({ layers: ed._layers.map((l) => l.name), bricks: ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"]').length }); })()`));
  await settled();
  // the Colour look, a white grout paint (the joints read as white lines): the brick panel's own setters
  console.log('look', await ev(`(async()=>{ const B = await import('./main/brick-panel.js'); B.setLookMode('colour'); await new Promise(r=>setTimeout(r,1500));
    B.setGroutPaint({ color: '#ffffff' }, null); await new Promise(r=>setTimeout(r,2500)); const { P } = await import('./core/state.js'); return JSON.stringify({ look: P.brickSettings.lookMode, grout: P.brickSettings.groutPaint }); })()`));
  await settled();
  // a Mesh (a pyramid soup) on Cover over the middle of the wall
  console.log('mesh', await ev(`(async()=>{ const M = await import('./main/stl-panel.js'); const tri = (a, b, c) => [...a, ...b, ...c];
    const A = [-5, -5, 0], B = [5, -5, 0], C = [5, 5, 0], D = [-5, 5, 0], T = [0, 0, 4];
    const rec = M.addStlFromSoup(Float32Array.from([tri(A, B, T), tri(B, C, T), tri(C, D, T), tri(D, A, T), tri(A, C, B), tri(A, D, C)].flat()), 'Pyramid');
    M.setStlField('posX', 0, rec.id); M.setStlField('posY', 0, rec.id); M.setStlField('scale', 0.8, rec.id);
    return JSON.stringify({ id: rec.id, blend: rec.blend }); })()`));
  await settled(); await sleep(2500); await settled();
  console.log('facts', await ev(`(async()=>{ const { lastResult: r } = await import('./core/state.js');
    const bs = r && r.brickShown ? Object.entries(r.brickShown).map(([k, g]) => [k, g.filter((v) => v < 1).length]) : 'no brickShown field';
    return JSON.stringify({ nx: r.nx, nz: r.nz, brickShown: bs, drape: !!window.__preview._drapeTexture }); })()`));
  const heights = await ev(`(async()=>{ const { lastResult: r } = await import('./core/state.js'); return Array.from(new Uint8Array(r.heights.buffer, r.heights.byteOffset, r.heights.byteLength)); })()`);
  console.log('heights sha', createHash('sha256').update(Buffer.from(heights)).digest('hex').slice(0, 16));
  await shot('3d');
  // the mesh's placement gizmo + ghost hidden (display only), then the same view again
  console.log('gizmo off', await ev(`(async()=>{ const p = window.__preview; const objs = [...(p._stlGizmo?.sceneObjects() || []), ...(p._stlGhosts || []), ...(p._stlMeetLines || [])];
    objs.forEach((o) => { o.visible = false; }); p._needsRender = true; await new Promise(r=>setTimeout(r,1200)); return objs.length; })()`));
  await shot('3d-nogizmo');
  console.log('exceptions', JSON.stringify(errors));
} finally { stop(); }
setTimeout(() => process.exit(0), 500);
