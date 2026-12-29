// Bricks editor tools (Fred 2026-12-28, "start editor tools"): the selected region's canvas tools (Select / Area / Heights /
// Pick bricks / Blocks) as TOP-BAR tools, next to today's sub-mode row. One fresh board per run: + Brick in the editor, then
// the Wall row (its default tool), its Area and Heights, the Frame row and its Blocks, the Strokes row. A shot per step plus
// the facts (the tools row's shown buttons, the lit one, any shown sub-mode row) -> <tag>_facts.json.
// Usage: node tools/repro/bricks_editor_tools_shots.mjs <outdir> <http port> <cdp port> <W> <H> <tag> <before|after>
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port> (this build, or the base's for "before").
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8995', CDP = Number(process.argv[4] || 9595);
const W = Number(process.argv[5] || 390), H = Number(process.argv[6] || 844), TAG = process.argv[7] || `${W}x${H}`;
const MODE = process.argv[8] || 'after';
// the tool buttons: today's sub-mode row ids vs the top-bar tools (main/brick-panel.js BRICK_TOOLS `action`)
const TOOL = MODE === 'before'
  ? { area: 'brickSubTool_wall_area', heights: 'brickSubTool_wall_heights', pick: 'brickSubTool_wall_pick', blocks: 'brickSubTool_frame_blocks', frameHeights: 'brickSubTool_frame_heights' }
  : { area: 'brickTool_area', heights: 'brickTool_heights', pick: 'brickTool_pick', blocks: 'brickTool_blocks', frameHeights: 'brickTool_heights' };
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `bricks-editor-tools-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 40 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description?.split('\n')[0]); });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; if (b.getBoundingClientRect().height===0) return 'HIDDEN'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
const drawerUp = async () => {
  const r = await ev(`(()=>{ const h=document.querySelector('.editor-drawer-handle'); if(!h) return null; const b=h.getBoundingClientRect(); return [b.left+b.width/2, b.top+b.height/2]; })()`);
  if (!r) { console.log('drawer handle MISSING'); return; }
  const [x, y] = r, to = Math.round(H * 0.45);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let k = 1; k <= 8; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (to - y) * k / 8 }] }); await sleep(30); }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(800);
};
const facts = {};
// the tools row's shown buttons (id + its title's name), the lit one, the settings row's shown sub-mode buttons
const note = async (label) => { facts[label] = JSON.parse(await ev(`(()=>{ const vis=(e)=>!!e && e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none';
  const tools=[...document.querySelectorAll('#editorToolbarBrick button')].filter(vis);
  const top=document.getElementById('editorToolbarTop')?.getBoundingClientRect();
  return JSON.stringify({ tools: tools.map(b=>b.id+':'+(b.title||'').split(' -- ')[0]), lit: tools.filter(b=>b.classList.contains('active')).map(b=>b.id),
    toolRects: tools.map(b=>{ const r=b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width)]; }),
    subModeButtons: [...document.querySelectorAll('[id^="brickSubTool_"]')].filter(vis).map(b=>b.id),
    settingsRow: [...document.querySelectorAll('#editorToolBar [data-tool-bar-row]')].filter(vis).map(r=>r.dataset.toolBarTool),
    mode: window.svgEditor && window.svgEditor._currentMode, topBar: top ? [Math.round(top.width), Math.round(top.height)] : null }); })()`)); console.log(label, JSON.stringify(facts[label])); };
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('viewMode_2d', 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
if (phone) await drawerUp();
await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 4000); await settle();
// the layer list folds after + Brick on this base: its title line's chevron opens it (the region rows are tapped)
await ev(`(async()=>{ const t=[...document.querySelectorAll('[aria-label="Show the layers"]')].find(e=>e.getBoundingClientRect().height>0); if (t) { t.click(); await new Promise(r=>setTimeout(r,800)); } return !!t; })()`);
const rows = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('[id^="edStackRow_bricks__"]')].map(e=>({ id: e.id, t: e.textContent.trim() })))`));
const rowOf = (word) => (rows.find((r) => r.t.toLowerCase().includes(word.toLowerCase())) || {}).id;
const step = async (label, ids) => { for (const i of ids) console.log(label, i, await clickEl(i, 1500)); await note(label); await shot(label); };
await step('1-wall', [rowOf('Wall')]);
await step('2-wall-area', [TOOL.area]);
await step('3-wall-heights', [TOOL.heights]);
await step('4-wall-pick', [TOOL.pick]);
await step('5-frame', [rowOf('frame')]);
await step('6-frame-blocks', [TOOL.blocks]);
await step('7-strokes', [rowOf('Strokes')]);
writeFileSync(`${OUT}/${TAG}_facts.json`, JSON.stringify({ mode: MODE, facts, errors }, null, 2));
console.log('errors', errors.length, errors.slice(0, 5)); console.log('done');
ws.close(); try { process.kill(chrome.pid); } catch {} process.exit(0);
