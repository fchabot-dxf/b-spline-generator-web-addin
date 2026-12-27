// Move to new feature (Fred 2026-12-27: "In features that makes sense add a right click option to move to new feature, like the
// height map could be moved to its own pixel feature"): a Pixel feature holding a painted layer and an imported heightmap; a
// two-layer Vector. The heightmap row's menu (a long-press on a touch screen / a right-click), the list + 3D after "Move to new
// feature", after the main-app Undo; the 3D heights hashed at each step (lastResult.heights).
// Usage: node tools/repro/move_to_new_feature_shots.mjs <outdir> [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py); headless Chrome; fresh storage, Math.random seeded;
// *workers.dev* blocked. 820x1180 touch (CDP touch, long-press) and 1400x900 mouse (right-click; + the 2D editor's own list).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.resolve(process.argv[2] || '.evidence/move-to-new-feature'), HP = process.argv[3] || '8987', CDP = Number(process.argv[4] || 9587);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `move-to-new-feature-${CDP}`);
mkdirSync(OUT, { recursive: true }); rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1400,900', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const stop = () => { try { chrome.kill(); } catch {} try { server.kill(); } catch {} };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
const HPM = `await import('/b-spline-gen/html/main/height-panel.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0) return; } };
const facts = {};
async function load(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
}
const clickEl = (elId, wait = 1200) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')})?.click(); await new Promise(r=>setTimeout(r,800)); return document.body.dataset.uiTier; })()`);
/** The board: a Pixel ("Pixel 1": a painted stroke on the left, then an imported heightmap -- a dome on the right -- into the
 *  same feature) and a two-layer Vector (a blob in Layer 1, a ring in Layer 2), made in the 2D editor, then back to 3D. */
async function seed() {
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  const r = await ev(`(async()=>{
    const hp=${HPM}, P=(${ST}).P, W=P.widthIn, H=P.heightIn;
    await hp.newHeightPatch();
    await hp.paintHeightStroke([[-W*0.28,-H*0.25],[-W*0.28,0],[-W*0.22,H*0.25]], { sizeIn: 0.5, amountIn: 0.08 });
    const c=document.createElement('canvas'); c.width=256; c.height=Math.round(256*H/W); const g=c.getContext('2d');
    g.fillStyle='#000'; g.fillRect(0,0,c.width,c.height);
    const gr=g.createRadialGradient(c.width*0.72,c.height*0.45,0,c.width*0.72,c.height*0.45,c.width*0.18); gr.addColorStop(0,'#fff'); gr.addColorStop(1,'#000');
    g.fillStyle=gr; g.fillRect(0,0,c.width,c.height);
    const bytes=new Uint8Array(await (await new Promise(res=>c.toBlob(res,'image/png'))).arrayBuffer());
    await hp.importHeightmap({ name:'dome.png', bytes }, { asNewPatch:false });
    await hp.whenHeightIdle();
    // Carved: the terrain of a fresh board reaches the stock top, which clips anything raised there (the 3D would not show it)
    hp.setHeightStampField(hp.activeHeightLayer().id, 'raise', false);
    const rec=hp.activeHeightLayer();
    return JSON.stringify({ patch: rec.id, layers: rec.layers.map(l=>[l.id,l.name,l.kind]) });
  })()`);
  console.log('pixel', r);
  await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_draw', 3500);
  const v = await ev(`(async()=>{
    const L=await import('/b-spline-gen/html/editor/layers.js'), C=await import('/b-spline-gen/html/editor/editor-commit.js'), P=(${ST}).P;
    const ed=window.svgEditor, a=String(L.getActiveLayer(ed)), W=P.widthIn, H=P.heightIn;
    ed._layers.find(l=>String(l.id)===a).depth = -0.15; // carved (a raised one is clipped at the stock top here)
    ed._sketchLayer.ellipse(W*0.3,H*0.12).center(W*0.5,H*0.78).attr({ fill:'#000000', stroke:'none', 'data-layer': a });
    C.commitEdit(ed);
    const made=L.addInnerLayer(ed, a);
    made.depth = -0.1;
    ed._sketchLayer.circle(W*0.2).center(W*0.5,H*0.2).fill('none').stroke({ color:'#2e7d32', width: 0.12 }).attr('data-layer', String(made.id));
    C.commitEdit(ed);
    return JSON.stringify({ feature: a, inner: [a, String(made.id)] });
  })()`);
  console.log('vector', v);
  await clickEl('viewMode_3d', 3000); await settle();
  return { pixel: JSON.parse(r || '{}'), vector: JSON.parse(v || '{}') };
}
const rowsNow = async () => JSON.parse(await ev(`(async()=>{ const S=${LS}; return JSON.stringify(S.stackItems().map(i=>i.key)); })()`) || '[]');
const heightsHash = () => ev(`(async()=>{ const h=(${ST}).lastResult?.heights; if(!h) return null; const b=new Uint8Array(h.buffer,h.byteOffset,h.byteLength); let x=2166136261>>>0; for(let i=0;i<b.length;i++){ x^=b[i]; x=Math.imul(x,16777619)>>>0; } return x.toString(16)+':'+h.length; })()`);
const patchesNow = () => ev(`(async()=>JSON.stringify(((${ST}).P.heightLayers||[]).map(r=>({id:r.id,name:r.name,layers:(r.layers||[]).map(l=>l.name)}))))()`).then((s) => JSON.parse(s || '[]'));
const rosterNow = () => ev(`JSON.stringify((window.svgEditor?._layers||[]).filter(l=>!l.brickKind&&!l.holdsBricks).map(l=>({id:l.id,name:l.name,featureId:l.featureId||null,layerName:l.layerName||null})))`).then((s) => JSON.parse(s || '[]'));
const listSel = (list) => `#${list}`;
/** Row `key` / `sub` of list `list` into view; its centre. The sub rows open first (the feature row selected). */
async function centre(list, key, sub) {
  if (sub != null) await ev(`(async()=>{ const S=${LS}; ${list === 'layerStackList' ? 'await S.selectSidebarRow' : 'await S.selectEditorRow'}(${JSON.stringify(key)}, ${JSON.stringify(sub)}); ${list === 'layerStackList' ? 'S.refreshLayerStack()' : 'S.refreshEditorStack()'}; await new Promise(r=>setTimeout(r,500)); return 1; })()`);
  const q = `${listSel(list)} [data-ed-select="${key}"]${sub != null ? `[data-ed-sub="${sub}"]` : ':not([data-ed-sub])'}`;
  const s = await ev(`(()=>{ const b=document.querySelector(${JSON.stringify(q)}); if(!b) return null; b.scrollIntoView({block:'center'}); const r=b.getBoundingClientRect(); return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}); })()`);
  return s ? JSON.parse(s) : null;
}
const menuLabels = () => ev(`[...document.querySelectorAll('.context-menu-popover .context-menu-row-label')].map(n=>n.textContent)`);
async function openMenu(list, key, sub, mobile) {
  const p = await centre(list, key, sub); if (!p) return null;
  if (mobile) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    await sleep(900);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'right', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'right', clickCount: 1 });
  }
  await sleep(700);
  return menuLabels();
}
async function pickMove(mobile) {
  const p = JSON.parse(await ev(`(()=>{ const r=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find(n=>/Move to new feature/.test(n.textContent)); if(!r) return 'null'; const b=r.getBoundingClientRect(); return JSON.stringify({x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2),h:Math.round(b.height)}); })()`));
  if (!p) return null;
  if (mobile) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 }); }
  await sleep(2500); await settle();
  return p;
}
const undo = async () => { await clickEl('btnGlobalUndo', 3000); await settle(); };
const selNow = () => ev(`(async()=>JSON.stringify((${LS}).sidebarSelection()))()`).then((s) => JSON.parse(s || 'null'));

/** One main-sidebar move: the row's menu, the move, the main-app Undo; shots + facts at each step. */
async function sidebarMove(name, mobile, key, sub) {
  const before = { rows: await rowsNow(), patches: await patchesNow(), roster: await rosterNow(), heights: await heightsHash() };
  const labels = await openMenu('layerStackList', key, sub, mobile);
  console.log(name, 'menu', labels); await shot(`${name}_1_menu`);
  const hit = await pickMove(mobile);
  const after = { rows: await rowsNow(), patches: await patchesNow(), roster: await rosterNow(), heights: await heightsHash(), selected: await selNow() };
  await shot(`${name}_2_after_move`);
  await undo();
  const back = { rows: await rowsNow(), patches: await patchesNow(), roster: await rosterNow(), heights: await heightsHash() };
  await shot(`${name}_3_after_undo`);
  facts[name] = { key, sub, menu: labels, menuRowTarget: hit, before, after, back,
    heightsSameAfterMove: before.heights === after.heights, undoRestores: JSON.stringify([before.rows, before.patches, before.roster]) === JSON.stringify([back.rows, back.patches, back.roster]), heightsSameAfterUndo: before.heights === back.heights };
}

/** The heights hash SEES both features: each hidden in turn changes it (then shown again). */
async function control(s) {
  const all = await heightsHash();
  const flip = async (code) => { await ev(`(async()=>{ ${code}; return 1; })()`); await sleep(1500); await settle(); return heightsHash(); };
  const noPixel = await flip(`(${HPM}).setPatchShown(${JSON.stringify(s.pixel.patch)}, false)`);
  await flip(`(${HPM}).setPatchShown(${JSON.stringify(s.pixel.patch)}, true)`);
  const L = `await import('/b-spline-gen/html/editor/layers.js')`;
  const noVector = await flip(`const L=${L}; for (const id of ${JSON.stringify(s.vector.inner)}) L.setLayerVisible(window.svgEditor, id, false)`);
  const back = await flip(`const L=${L}; for (const id of ${JSON.stringify(s.vector.inner)}) L.setLayerVisible(window.svgEditor, id, true)`);
  return { all, noPixel, noVector, back, sees: all !== noPixel && all !== noVector && all === back };
}
async function run(name, w, h, mobile) {
  await load(w, h, mobile); console.log('tier', await tier('full'));
  const s = await seed();
  facts[`${name}_control`] = await control(s); console.log('control', JSON.stringify(facts[`${name}_control`]));
  await sidebarMove(`${name}_pixel`, mobile, `height:${s.pixel.patch}`, s.pixel.layers?.find((l) => l[2] === 'image')?.[0]);
  await sidebarMove(`${name}_vector`, mobile, `layer:${s.vector.feature}`, s.vector.inner?.[1]);
  return s;
}
await run('t820', 820, 1180, true);
const s = await run('d1400', 1400, 900, false);
// the 2D editor's own list (1400, right-click): the Pixel heightmap row, moved there; the editor's own undo
{
  await clickEl('viewMode_2d', 3000);
  const key = `height:${s.pixel.patch}`, sub = s.pixel.layers?.find((l) => l[2] === 'image')?.[0];
  const before = { rows: await rowsNow(), patches: await patchesNow() };
  const labels = await openMenu('editorLayerStackList', key, sub, false);
  await shot('d1400_editor_1_menu');
  await pickMove(false);
  const after = { rows: await rowsNow(), patches: await patchesNow(), selected: await ev(`(async()=>JSON.stringify((${LS}).editorSelection()))()`) };
  await shot('d1400_editor_2_after_move');
  await ev(`(async()=>{ window.svgEditor.undo(); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  const back = { rows: await rowsNow(), patches: await patchesNow() };
  await shot('d1400_editor_3_after_undo');
  facts.d1400_editor = { menu: labels, before, after, back, undoRestores: JSON.stringify(before) === JSON.stringify(back) };
}
facts.errors = errors;
writeFileSync(`${OUT}/facts.json`, JSON.stringify(facts, null, 1));
console.log(JSON.stringify(facts, null, 1));
stop(); process.exit(0);
