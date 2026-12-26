// Vector > Surface (Organic | Flat) shots: ONE Vector stamp over textured terrain in 3D (same camera) with Organic then Flat, plus
// the layer card in Easy and Full, phone (390) and desktop (1280). Headless Chrome + tools/brick-matrix/serve.py; stops only its own PIDs.
//   node tools/repro/vector_surface_shots.mjs <outDir> [httpPort=9781] [cdpPort=9782]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, openSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../bspline-frame-builder');
const OUT = path.resolve(process.argv[2] || 'vector-surface-shots'), HTTP = Number(process.argv[3] || 9781), CDP = Number(process.argv[4] || 9782);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = openSync(path.join(OUT, 'children.log'), 'a');
const server = spawn('python', [path.join(HERE, '../brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
const profile = mkdtempSync(path.join(os.tmpdir(), 'vs-shots-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,800', 'about:blank'], { stdio: ['ignore', log, log], windowsHide: true });
console.log(`pids: server ${server.pid}, chrome ${chrome.pid}`);
const stop = () => { for (const p of [chrome, server]) { try { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) { /* gone */ } } };
process.on('exit', stop);
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result?.result?.value; };
const shot = async (name, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64')); console.log('shot', name); };
for (let k = 0; k < 60 && !ws; k++) { try { const p = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); } } catch (_) { /* booting */ } await sleep(500); }
ws.addEventListener('message', (m) => { const msg = JSON.parse(m.data); if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } else if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description || '').split('\n')[0]); else if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); });
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; window.__uiTierDefault="easy"; })();' });
const APP = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
const settled = () => ev(`(async()=>{ const m=await import('./core/state.js'); let last='', same=0; for (let i=0;i<80;i++){ await new Promise(r=>setTimeout(r,500));
  const h=m.lastResult?.heights; const k=h ? h.length + ':' + h[Math.floor(h.length/2)] + ':' + h[Math.floor(h.length/3)] : 'none'; if (k===last){ if(++same>=4) return k; } else { same=0; last=k; } } return last; })()`);
async function boot(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HTTP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: APP });
  for (let k = 0; k < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh').catch(() => false)); k++) await sleep(500);
  await settled();
}
// a textured board, ONE Vector (a raised rectangle), stamped (the founder layer)
const BUILD = `(async()=>{
  const st = await import('./core/state.js'); const L = await import('./editor/layers.js'); const C = await import('./editor/editor-commit.js');
  const tabs = await import('./main/editor-tabs.js');
  document.getElementById('viewMode_2d')?.click();
  for (let i=0;i<60 && !window.svgEditor?._sketchLayer;i++) await new Promise(r=>setTimeout(r,250)); await new Promise(r=>setTimeout(r,1500));
  tabs.setEditorTab('artwork'); const ed = window.svgEditor;
  const W = ed._mW || st.P.widthIn, H = ed._mH || st.P.heightIn;
  const v = L.addLayer(ed, { skipUndo: true, name: 'Sign' }); L.setActiveLayer(ed, v.id);
  Object.assign(v, { depth: 0.2, profile: 'flat', layerName: 'Sign' });
  ed._sketchLayer.rect(W * 0.56, H * 0.36).move(W * 0.22, H * 0.32).attr({ 'data-layer': v.id, fill: '#b5651d', stroke: '#b5651d', 'stroke-width': 0.02 });
  C.commitEdit(ed);
  document.getElementById('editorApply')?.click(); await new Promise(r=>setTimeout(r,2500));
  const S = await import('./main/layer-stack.js');
  return JSON.stringify({ id: v.id, W, H, suppression: v.suppression });
})()`;
const TEXTURE = `(async()=>{ const sel=document.getElementById('noiseType'); sel.value=[...sel.options].find(o=>o.value==='stone')?.value||sel.value; sel.dispatchEvent(new Event('change',{bubbles:true}));
  const t=document.getElementById('textureStrength'); t.value='3'; t.dispatchEvent(new Event('input',{bubbles:true})); t.dispatchEvent(new Event('change',{bubbles:true})); return sel.value; })()`;
const openCard = () => ev(`(async()=>{ const S = await import('./main/layer-stack.js'); const k=S.stackItems? null : null;
  const row=[...document.querySelectorAll('#layerStackList [data-stack-key]')].find(r=>/^layer:/.test(r.dataset.stackKey)); if(!row) return 'no row';
  row.querySelector('.layer-card-name')?.click(); await new Promise(r=>setTimeout(r,500)); return row.dataset.stackKey; })()`);
const reveal = () => ev(`(async()=>{ const V=await import('./main/easy-view.js'); const p=document.getElementById('layerStackPane').closest('.panel'); const key=[...p.classList].find(c=>/^panel-/.test(c)&&c!=='panel-body');
  if (document.body.dataset.uiTier==='easy') V.openEasySection(key); else (await import('./main/sidebar-tabs.js')).revealSidebarSection(key); await new Promise(r=>setTimeout(r,700)); (document.querySelector('#layerStackCard [data-card-row-wrap="surface"]')||document.getElementById('layerStackCard')).scrollIntoView({block:'center'}); await new Promise(r=>setTimeout(r,400)); return key; })()`);
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}).click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
const press = (v) => ev(`(async()=>{ const b=document.querySelector('#layerStackCard [data-card-row-wrap="surface"] [data-card-choice="${v}"]'); if(!b) return 'NO BUTTON'; b.click(); await new Promise(r=>setTimeout(r,500)); return b.getAttribute('aria-pressed'); })()`);
const cardInfo = () => ev(`JSON.stringify([...document.querySelectorAll('#layerStackCard [data-card-row-wrap]')].map(r=>({ row:r.dataset.cardRowWrap, tier:r.dataset.tier, shown:r.getClientRects().length>0 })))`);
const report = { errors }; const say = (m) => console.log(new Date().toISOString().slice(11,19), m);
for (const [tag, w, h, mobile] of [['desktop', 1280, 800, false], ['phone', 390, 844, true]]) {
  say('boot '+tag); await boot(w, h, mobile); say('booted');
  report[tag] = { texture: await ev(TEXTURE) }; await settled();
  say('texture ok'); report[tag].board = JSON.parse(await ev(BUILD)); say('built'); await settled();
  await tier('easy'); report[tag].card = await openCard(); await reveal();
  // 3D: same camera for both (the viewport at its load view); Organic first, then Flat
  if (tag === 'desktop') {
    report[tag].organic = await press('organic'); await settled(); await ev(`document.getElementById('layerStackCard').scrollIntoView({block:'center'})`);
    await shot(`vector_organic_${tag}_3d.png`);
    report[tag].flat = await press('flat'); await settled();
    await shot(`vector_flat_${tag}_3d.png`);
  } else { await press('flat'); await settled(); }
  await reveal(); report[tag].easyRows = JSON.parse(await cardInfo()); await shot(`card_easy_${tag}.png`);
  await tier('full'); await openCard(); await reveal(); report[tag].fullRows = JSON.parse(await cardInfo()); await shot(`card_full_${tag}.png`);
  report[tag].suppression = await ev(`window.svgEditor._layers.map(l=>l.suppression).join(',')`);
}
writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
ws.close(); stop();
console.log('done', errors.length, 'page errors', JSON.stringify(errors.slice(0, 3)));
process.exit(0);