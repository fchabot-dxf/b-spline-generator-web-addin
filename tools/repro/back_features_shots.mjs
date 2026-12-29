// Back features (Fred 2026-12-28, "add a vector text or pixel on the back after thicken"): the Features list with the Back
// line, the 2D editor's back canvas, the 3D seen from below (Flat + Shell). Headless Chrome, hidden windows.
//   node tools/repro/back_features_shots.mjs <outDir> [httpPort=9831] [cdpPort=9832]   (serves ./bspline-frame-builder of this repo)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../bspline-frame-builder');
const OUT = path.resolve(process.argv[2] || path.resolve(HERE, '../../.evidence/back-features'));
const HTTP = Number(process.argv[3] || 9831), CDP = Number(process.argv[4] || 9832);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(OUT, 'children.log'), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'back-shots-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1400,900', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map(); const pageErrors = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800)); return r.result?.result?.value; };
for (let k = 0; k < 60 && !ws; k++) { try { const p = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); } } catch (_) { /* booting */ } await sleep(500); }
ws.addEventListener('message', (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  else if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails?.exception?.description?.slice(0, 300));
  else if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); });
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; window.__uiTierDefault="full"; })();' });
const APP = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
const ST = `(await import('/b-spline-gen/html/core/state.js'))`;
const shot = async (name, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); const f = path.join(OUT, `${name}.png`); writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await ev(`(async()=>(${ST}).lastResultGeneration)()`); await sleep(1500); const b = await ev(`(async()=>(${ST}).lastResultGeneration)()`); if (a === b && i > 0) return; } };
async function viewport(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
}
async function load(w, h, mobile) {
  await viewport(w, h, mobile);
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HTTP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: APP });
  for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh').catch(() => false)); i++) await sleep(500);
  await settle();
}
const editorShown = `(()=>{const m=document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display!=='none';})()`;
async function openEditor() {
  await ev(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); if (!${editorShown}) await (await import('/b-spline-gen/html/main/frame-panel.js')).openEditorOn('artwork');
    for (let i=0;i<120 && !(window.svgEditor && window.svgEditor._sketchLayer && ${editorShown});i++) await W(250); await W(1200); return 'ok'; })()`);
}
async function closeEditor() {
  await ev(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); const b=document.getElementById('viewMode_3d_editor')||document.getElementById('viewMode_3d');
    if (b) b.click();
    for (let i=0;i<60 && ${editorShown};i++) await W(250); await W(800); return ${editorShown}; })()`);
}

// ── the board: a Vector 'TULIP 2026' + a small Pixel mark, both carved in the BACK ───────────────────────────────────
await load(1400, 900, false);
await openEditor();
console.log('make', await ev(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms));
  const ed=window.svgEditor, L=await import('/b-spline-gen/html/editor/layers.js'), C=await import('/b-spline-gen/html/editor/editor-commit.js');
  const { P } = ${ST};
  // a Vector on the top (above the Thicken line): Fred's own picture had one
  L.addLayer(ed, {}); const top=ed._layers[ed._layers.length-1]; L.setActiveLayer(ed, top.id);
  const s=ed._sketchLayer, Wd=P.widthIn, Hd=P.heightIn;
  s.circle(1.4).center(Wd*0.5, Hd*0.25).fill('#000').attr('data-layer', top.id);
  C.commitEdit(ed); L.renameLayer && L.renameLayer(ed, top.id, 'Vector 2'); L.setLayerPlacement(ed, top.id, 'afterBack'); await W(600);
  // the back label: drawn in the back's own coordinates (as the back is seen)
  L.addLayer(ed, {}); const lay=ed._layers[ed._layers.length-1]; L.setActiveLayer(ed, lay.id);
  // off centre on purpose (x = 46 % of the width, as the back is seen): the mirror is checked by where it lands
  const t=s.text('TULIP 2026').font({ family: ed._fontFamily || 'sans-serif', size: 0.7, anchor: 'middle', weight: 'bold' }).fill('#c62828'); // its own colour: the 3D back shows it
  t.attr('data-layer', lay.id); t.center(Wd*0.46, Hd*0.30);
  C.commitEdit(ed); L.renameLayer && L.renameLayer(ed, lay.id, 'Vector 3'); await W(400);
  L.setLayerStampField(ed, lay.id, 'depth', -0.06); await W(400);
  L.setLayerStampField(ed, lay.id, 'profile', 'flat'); await W(400);
  L.setLayerPlacement(ed, lay.id, 'onBack'); await W(800);
  // the Pixel mark: a 1.2 in ring + dot, carved 0.05 in, in the back
  const hp=await import('/b-spline-gen/html/main/height-panel.js'), R=await import('/b-spline-gen/html/core/height/raster.js');
  const rec=await hp.newHeightPatch(); const n=120, d=new Float32Array(n*n);
  for (let r=0;r<n;r++) for (let c=0;c<n;c++) { const x=(c-n/2+0.5)/(n/2), y=(r-n/2+0.5)/(n/2), q=Math.hypot(x,y); if ((q>0.72&&q<0.95)||q<0.3) d[r*n+c]=0.05; }
  const raster=await R.encodeRaster(d, n, n);
  P.heightLayers=P.heightLayers.map((x)=>x.id===rec.id?{...x, name:'Pixel 1', sizeIn:{w:1.2,h:1.2}, position:{x:0, y:-Hd*0.22}, raster, raise:false}:x);
  hp.setHeightField('placement', 'onBack', { id: rec.id }); await W(1500);
  return JSON.stringify({ layers: ed._layers.map(l=>[l.id,l.name,l.placement||'-',l.depth]), hp: P.heightLayers.map(x=>[x.id,x.name,x.placement]) }); })()`));
await settle();
// the editor with the back label selected: the back canvas
await ev(`(async()=>{ const ed=window.svgEditor, L=await import('/b-spline-gen/html/editor/layers.js'); const lay=ed._layers.find(l=>l.placement==='onBack'); L.setActiveLayer(ed, lay.id);
  const S=await import('/b-spline-gen/html/main/layer-stack.js'); S.refreshEditorStack && S.refreshEditorStack(); await new Promise(r=>setTimeout(r,1500)); return ed._canvasSide; })()`).then((v) => console.log('side', v));
await shot('editor-back-canvas-1400');
// the same editor with the top Vector selected: the front canvas (the back label hidden)
await ev(`(async()=>{ const ed=window.svgEditor, L=await import('/b-spline-gen/html/editor/layers.js'); const lay=ed._layers.find(l=>l.placement==='afterBack'); L.setActiveLayer(ed, lay.id); await new Promise(r=>setTimeout(r,1500)); return ed._canvasSide; })()`).then((v) => console.log('side', v));
await shot('editor-front-canvas-1400');
await ev(`(async()=>{ const ed=window.svgEditor, L=await import('/b-spline-gen/html/editor/layers.js'); const lay=ed._layers.find(l=>l.placement==='onBack'); L.setActiveLayer(ed, lay.id); await new Promise(r=>setTimeout(r,800)); return 1; })()`);
await viewport(390, 844, true); await sleep(2500);
await shot('editor-back-canvas-390');
await viewport(1400, 900, false); await sleep(1500);
// the Pixel tab with the back patch active: the back canvas too (the patch's side; SIDE_SOURCES 'pixel')
console.log('pixel side', await ev(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); const F=await import('/b-spline-gen/html/main/frame-panel.js'); F.setEditorTab('height'); await W(1500);
  const hp=await import('/b-spline-gen/html/main/height-panel.js'); const { P } = ${ST}; const rec=P.heightLayers.find(x=>x.placement==='onBack'); hp.pickHeightPatch(rec.id); await W(2000);
  return window.svgEditor._canvasSide; })()`));
await shot('editor-pixel-back-canvas-1400');
await ev(`(async()=>{ const F=await import('/b-spline-gen/html/main/frame-panel.js'); F.setEditorTab('artwork'); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
await closeEditor();
await settle();

// ── the main sidebar's Features list (390 + 820) ─────────────────────────────────────────────────────────────────
async function featuresShot(w, h, mobile, name) {
  await viewport(w, h, mobile); await sleep(2000);
  const clip = await ev(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms));
    const S=await import('/b-spline-gen/html/main/layer-stack.js'); const ed=window.svgEditor; const lay=ed._layers.find(l=>l.placement==='onBack');
    S.refreshLayerStack(); await S.selectSidebarRow(S.stackItems().find(i=>i.ref&&i.ref.id===lay.id)?.key || 'thicken'); await W(800);
    const pane=document.getElementById('layerStackPane'); pane.scrollIntoView({ block: 'start' }); await W(800);
    const r=pane.getBoundingClientRect(); const card=document.getElementById('layerStackCard'); const rc=card?card.getBoundingClientRect():r;
    return { x: Math.max(0, r.left-4), y: Math.max(0, r.top-30), width: Math.min(innerWidth, r.width+8), height: Math.min(innerHeight - Math.max(0, r.top-30), Math.max(r.bottom, Math.min(rc.bottom, r.bottom+220)) - r.top + 34) }; })()`);
  await shot(`${name}-page`);
  await shot(name, clip);
}
await featuresShot(390, 844, true, 'features-list-390');
await featuresShot(820, 1180, true, 'features-list-820');
// a refused drop (the Thicken line dragged under the Back line): the declared reason as a toast, nothing written
await viewport(390, 844, true); await sleep(1500);
console.log('refused', await ev(`(async()=>{ const S=await import('/b-spline-gen/html/main/layer-stack.js'); const seq=S.stackSequence().filter(k=>k!==S.THICKEN_LINE_KEY);
  const r=await S.applyStackDrop([S.THICKEN_LINE_KEY, ...seq]); await new Promise(r=>setTimeout(r,400)); return JSON.stringify(r); })()`));
await shot('features-refused-toast-390');
console.log('stack', await ev(`(async()=>[...document.querySelectorAll('#layerStackList > [data-stack-key], #layerStackList > [data-stack-fixed]')].map(c=>(c.dataset.stackKey||c.dataset.stackFixed)+(c.classList.contains('layer-card-back')?' [back]':'')+(c.classList.contains('layer-card-after')?' [top]':'')).join(' | '))()`));

// ── 3D from below: Flat and Shell ──────────────────────────────────────────────────────────────────────────────
await viewport(1400, 900, false); await sleep(1500);
for (const mode of ['flat', 'shell']) {
  await ev(`(async()=>{ const pm=await import('/b-spline-gen/html/main/param-manager.js'); pm.applyParam('backMode', '${mode}'); return 1; })()`);
  await settle();
  const info = await ev(`(async()=>{ const { P, lastResult } = ${ST}; const o=lastResult.thickenData&&lastResult.thickenData.offsetPts; let lo=1e9, hi=-1e9; if(o) for(let k=2;k<o.length;k+=3){ lo=Math.min(lo,o[k]); hi=Math.max(hi,o[k]); }
    return JSON.stringify({ backMode: P.backMode, thicken: P.thickenEnabled, thickness: P.thickness, nx: lastResult.nx, nz: lastResult.nz, backZ: [lo, hi] }); })()`);
  console.log(mode, info);
  // seen from below, the piece flipped side to side (a half turn about the board's vertical axis)
  await ev(`(async()=>{ const o=window.__preview._orbit; o.animateTo(Math.PI, Math.PI); await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
  const clip = await ev(`(()=>{const r=document.getElementById('previewCanvas').getBoundingClientRect(); return {x:r.left,y:r.top,width:r.width,height:r.height};})()`);
  await shot(`3d-from-below-${mode}`, clip);
  await ev(`(async()=>{ const o=window.__preview._orbit; o.animateTo(Math.PI/4, 2.2); await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
  await shot(`3d-below-angle-${mode}`, clip);
  // the editor's back canvas on this back
  await openEditor();
  await ev(`(async()=>{ const ed=window.svgEditor, L=await import('/b-spline-gen/html/editor/layers.js'); const lay=ed._layers.find(l=>l.placement==='onBack'); L.setActiveLayer(ed, lay.id);
    const S=await import('/b-spline-gen/html/editor/back-view.js'); S.syncCanvasSide(ed, { force: true }); await new Promise(r=>setTimeout(r,2000)); return ed._canvasSide; })()`);
  await shot(`editor-back-canvas-${mode}-1400`);
  await closeEditor(); await settle();
}
console.log('pageErrors', JSON.stringify(pageErrors.slice(0, 10)));
stop();
process.exit(0);
