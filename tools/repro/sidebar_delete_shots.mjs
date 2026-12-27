// Sidebar row-menu Delete (owner 2026-12-27, "Features can't be deleted in easy"): a long-press (touch) / right-click on a main
// sidebar row opens the menu with Delete; the board after Delete; after Undo. Also maps every delete path per tier.
// Usage: node tools/repro/sidebar_delete_shots.mjs <outdir> [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py); headless Chrome; fresh storage, Math.random seeded.
// Phone 390x844 (coarse pointer, CDP touch) Easy + Full, then 1400x900 Full (right-click). Facts -> facts.json.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.resolve(process.argv[2] || '.evidence/sidebar-delete'), HP = process.argv[3] || '8981', CDP = Number(process.argv[4] || 9581);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `sidebar-delete-${CDP}`);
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
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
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
// a Vector, a Lattice and Bricks added from the editor's '+', back to 3D
async function seed() {
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  for (const t of ['brick', 'draw', 'lattice']) { await clickEl('editorLayerStackAddBtn', 600); await clickEl(`editorLayerStackAdd_${t}`, 3500); }
  await clickEl('viewMode_3d', 3000); await settle();
}
const rowsNow = async () => JSON.parse(await ev(`(async()=>{ const S=${LS}; return JSON.stringify(S.stackItems().map(i=>({key:i.key,type:i.type,label:i.label||i.name||''}))); })()`) || '[]');
const centre = (key) => ev(`(()=>{ const b=document.querySelector('#layerStackList [data-ed-select="'+${JSON.stringify(key)}+'"]'); if(!b) return null; b.scrollIntoView({block:'center'}); const r=b.getBoundingClientRect(); return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}); })()`).then((s) => (s ? JSON.parse(s) : null));
const menuLabels = () => ev(`[...document.querySelectorAll('.context-menu-popover .context-menu-row-label')].map(n=>n.textContent)`);
async function holdMenu(key, mobile) {
  const p = await centre(key); if (!p) return null;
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
async function pickDelete(mobile) {
  const p = JSON.parse(await ev(`(()=>{ const r=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find(n=>/Delete/.test(n.textContent)); if(!r) return 'null'; const b=r.getBoundingClientRect(); return JSON.stringify({x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2),h:Math.round(b.height)}); })()`));
  if (!p) return null;
  if (mobile) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 }); }
  await sleep(2500); await settle();
  return p;
}
// the MAIN app's Undo / Redo (the 3D header buttons): a sidebar Delete is its own step (core/history.js recordStep)
const undo = async () => { await clickEl('btnGlobalUndo', 3000); await settle(); };
const redo = async () => { await clickEl('btnGlobalRedo', 3000); await settle(); };
const layersHash = () => ev(`(async()=>{ const S=${LS}; const ed=window.svgEditor; const s=JSON.stringify((ed&&ed._layers||[]).map(l=>[l.id,l.name,l.brickKind||'',l.depth])); let h=0; for(const c of s) h=(h*31+c.charCodeAt(0))|0; return String(h)+':'+(ed?ed._layers.length:0); })()`);

async function run(name, w, h, mobile, t, key) {
  await load(w, h, mobile); await seed(); console.log('tier', await tier(t));
  if (t === 'easy') await ev(`(async()=>{ (await import('/b-spline-gen/html/main/easy-view.js')).openEasySection('panel-layers'); await new Promise(r=>setTimeout(r,600)); return 1; })()`);
  const before = await rowsNow(); const hb = await layersHash();
  const target = (before.find((r) => r.key === key) || before.find((r) => r.type === key))?.key;
  console.log(name, 'rows', before.map((r) => r.key).join(','), 'target', target);
  const labels = await holdMenu(target, mobile);
  console.log(name, 'menu', labels); await shot(`${name}_1_menu`);
  const hit = await pickDelete(mobile);
  const after = await rowsNow(); const ha = await layersHash(); await shot(`${name}_2_after_delete`);
  await undo(); const back = await rowsNow(); const hu = await layersHash(); await shot(`${name}_3_after_undo`);
  await redo(); const redone = await rowsNow(); const hr = await layersHash();
  facts[name] = { target, menu: labels, deleteTouchTarget: hit, rowsBefore: before.map((r) => r.key), rowsAfter: after.map((r) => r.key), rowsAfterUndo: back.map((r) => r.key), hashBefore: hb, hashAfter: ha, hashUndo: hu, rowsAfterRedo: redone.map((r) => r.key), hashRedo: hr, undoSame: hb === hu && JSON.stringify(before) === JSON.stringify(back) };
}
await run('p390_easy_vector', 390, 844, true, 'easy', 'draw');
await run('p390_full_bricks', 390, 844, true, 'full', 'bricks');
await run('d1400_full_lattice', 1400, 900, false, 'full', 'layer:5'); // the Lattice feature row (its kind layers 5 / 6 / 7 are its Rails / Ties / Nodes)
facts.errors = errors;
writeFileSync(`${OUT}/facts.json`, JSON.stringify(facts, null, 1));
console.log(JSON.stringify(facts, null, 1));
stop(); process.exit(0);
