// Bricks can't add strokes (Fred 2026-12-27, iPad Chrome, Editor): a Bricks feature whose Strokes layer was deleted -- every
// add-layer route tried, facts + shots per route.
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port> (this build, or the base's for "before").
// Usage: node tools/repro/bricks_add_strokes_probe.mjs <outdir> <http port> <cdp port> <W> <H> <tag> <tier easy|full> <touch 0|1>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8995', CDP = Number(process.argv[4] || 9595);
const W = Number(process.argv[5] || 820), H = Number(process.argv[6] || 1180), TAG = process.argv[7] || `${W}x${H}`;
const TIER = process.argv[8] || 'full', TOUCH = process.argv[9] === '1';
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `bricks-add-strokes-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: TOUCH });
if (TOUCH) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.scrollIntoView({block:'center'}); b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')})?.click(); await new Promise(r=>setTimeout(r,800)); return document.body.dataset.uiTier; })()`);
const facts = { W, H, TIER, TOUCH };
const brickLayers = () => ev(`(()=>JSON.stringify((window.svgEditor?._layers||[]).filter(l=>l.brickKind).map(l=>l.brickKind)))()`).then(JSON.parse);
const edRowOf = (word) => ev(`(()=>{ const e=[...document.querySelectorAll('[id^="edStackRow_bricks__"]')].find(x=>x.textContent.trim().toLowerCase().includes(${JSON.stringify(word)})); return e?e.id:null; })()`);
const propsBar = () => ev(`(()=>JSON.stringify([...document.querySelectorAll('#edPropsActions button')].map(b=>({ id:b.id, disabled:b.disabled, title:b.title }))))()`).then(JSON.parse);
const deleteStrokes = async () => {
  const r = await edRowOf('strokes');
  if (!r) return 'no strokes row';
  await clickEl(r, 1200);
  return clickEl('edProps_delete', 2000);
};

await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
facts.tier = await tier(TIER);
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 4000); await settle();
facts.start = await brickLayers();
facts.deleteStrokes = await deleteStrokes();
facts.afterDelete = await brickLayers();
await sleep(800);

// route 1: the icon bar's add-layer (the tool row under the list), Bricks row selected, then the Wall row selected
await clickEl('edStackRow_bricks', 1500);
facts.bar_bricksRow = await propsBar();
await shot('1-bar-bricks-row');
facts.bar_click_bricksRow = await clickEl('edProps_addLayer', 2500);
facts.after_bar_bricksRow = await brickLayers();
facts.sel_after_bar = await ev(`(async()=>{ const S=${LS}; const ed=window.svgEditor; const l=ed._layers.find(x=>x.brickKind==='brush'); return JSON.stringify({ sel: S.editorSelection(), strokesId: l?String(l.id):null, region: (await import('/b-spline-gen/html/main/brick-panel.js')).activeBrickRegion?.()?.id || null }); })()`);
await shot('1b-after-bar-click');
if (facts.after_bar_bricksRow.includes('brush')) { facts.redelete1 = await deleteStrokes(); }
const wallRow = await edRowOf('wall');
await clickEl(wallRow, 1500);
facts.bar_wallRow = await propsBar();
facts.bar_click_wallRow = await clickEl('edProps_addLayer', 2500);
facts.after_bar_wallRow = await brickLayers();
if (facts.after_bar_wallRow.includes('brush')) { facts.redelete2 = await deleteStrokes(); }

// route 2: the row's hold / right-click menu (EDITOR_TREE menu) on the Bricks row
facts.menu_bricksRow = await ev(`(async()=>{ const S=${LS}; return JSON.stringify(S.rowMenuEntries('bricks')); })()`).then(JSON.parse);
facts.menu_wallRow = await ev(`(async()=>{ const S=${LS}; const it=S.editorTreeItems().find(i=>i.key==='bricks'); const w=it&&it.ref.find(l=>l.brickKind==='wall'); return JSON.stringify(w?S.rowMenuEntries('bricks', String(w.id)):null); })()`).then(JSON.parse);
const addInMenu = facts.menu_bricksRow.find((m) => m.id === 'addLayer');
if (addInMenu) {
  await ev(`(async()=>{ const S=${LS}; await S.openRowMenu('bricks', null, document.getElementById('edStackRow_bricks')); await new Promise(r=>setTimeout(r,700)); return 1; })()`);
  await shot('2-row-menu');
  facts.menu_click = await ev(`(async()=>{ const b=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find(r=>r.textContent.includes(${JSON.stringify(addInMenu.label)})); if(!b) return 'no row'; b.click(); await new Promise(r=>setTimeout(r,2500)); return 'ok'; })()`);
  facts.after_menu = await brickLayers();
  if (facts.after_menu.includes('brush')) { facts.redelete3 = await deleteStrokes(); }
}

// route 3: the Layers header's + (Add feature) > Bricks
await clickEl('editorLayerStackAddBtn', 700);
await shot('3-header-plus-menu');
facts.header_click = await clickEl('editorLayerStackAdd_brick', 4000); await settle();
facts.after_header = await brickLayers();
facts.toasts = await ev(`(()=>[...document.querySelectorAll('.toast, [class*="toast"]')].map(t=>t.textContent.trim()).filter(Boolean).slice(-3))()`);
await shot('3b-after-header-bricks');
if (facts.after_header.includes('brush')) { facts.redelete4 = await deleteStrokes(); }

// route 4: the main app sidebar (Features card): its row menu and its + Add feature > Bricks
await clickEl('editorApply', 3000); await settle();
facts.sidebar_menu_bricks = await ev(`(async()=>{ const S=${LS}; return JSON.stringify(S.rowMenuEntries('bricks', null, S.STACK_VIEWS.sidebar)); })()`).then(JSON.parse);
if (TIER === 'easy') await ev(`(async()=>{ const V=await import('/b-spline-gen/html/main/easy-view.js'); V.openEasySection('panel-layers'); await new Promise(r=>setTimeout(r,500)); return 1; })()`);
await clickEl('layerStackAddBtn', 800);
facts.sidebar_click = await clickEl('layerStackAdd_brick', 4000); await settle();
facts.after_sidebar = await brickLayers();
await shot('4-after-sidebar-bricks');
facts.errors = errors;
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify(facts, null, 1));
console.log(JSON.stringify(facts, null, 1));
ws.close();
try { process.kill(chrome.pid); } catch {}
process.exit(0);
