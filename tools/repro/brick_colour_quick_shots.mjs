// Fred 2026-12-25 ("In main, brick frame doesn't have brick color, only grout color"): the main sidebar's quick Brick colour row.
// Usage: node tools/repro/brick_colour_quick_shots.mjs <outdir> <http port> <cdp port> <W> <H> [shots|probe] [fresh|saved]
// Needs tools/brick-matrix/serve.py serving bspline-frame-builder/ on <http port>. Opens the saved board
// tools/brick-matrix/fixtures/pre-item22-board.splineGenLastSession.json (laid bricks, saved before the Colour look), then
// on the main sidebar's Bricks card: the row closed, a pick of Buff, a pick of Charcoal (picker = the row's swatch chips).
// mode 'probe' prints the facts only (no shots).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8993', CDP = Number(process.argv[4] || 9593);
const W = Number(process.argv[5] || 390), H = Number(process.argv[6] || 844), MODE = process.argv[7] || 'shots';
const TAG = `${W}x${H}`;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const SESSION = readFileSync(path.join(HERE, '..', 'brick-matrix', 'fixtures', 'pre-item22-board.splineGenLastSession.json'), 'utf8');
const PROFILE = path.join(os.tmpdir(), `brick-colour-quick-chrome-${CDP}`);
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
const shot = async (n) => { if (MODE === 'probe') return; const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
const BOARD = process.argv[8] || 'fresh';
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
if (BOARD === 'saved') { // the saved board (laid before the colour roles: its bricks carry no role until re-laid)
  await send('Page.navigate', { url: `http://127.0.0.1:${HP}/` }); await sleep(800);
  await ev(`localStorage.setItem('splineGenLastSession', ${JSON.stringify(SESSION)})`);
  await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
} else { // a fresh board (seeded): a Bricks layer added in the editor, its Wall and Frame laid, Apply -- as the matrix's baseline
  await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
  await clickEl('viewMode_2d', 3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await clickEl('editorLayerStackAddBtn', 600); await clickEl('editorLayerStackAdd_brick', 2500);
  await clickEl('brickTool_wall', 800); await clickEl('brickGenerate', 2500);
  await clickEl('brickTool_frame', 800); await clickEl('brickGenerate', 2500);
  await clickEl('editorApply', 2500); await settle();
}
const facts = async (label) => console.log(label, await ev(`(async()=>{ const S=${ST}; const pal=await import('/b-spline-gen/html/core/bricks/palette.js');
  const row=document.getElementById('brickQuickRow_brickColor'); const b=[...document.querySelectorAll('[id^="brickQuick_brickColor_"]')];
  return JSON.stringify({ look: pal.lookModeOf(S.P.brickSettings), own: S.P.brickSettings.colourByElement, field: Object.fromEntries(pal.PALETTE_KINDS.map(k=>[k,pal.paletteOf(S.P.brickSettings,k).field])),
    row: !!row, visible: row ? row.getBoundingClientRect().height > 0 : false, chips: b.map(x=>x.id.replace('brickQuick_brickColor_','')+(x.disabled?'(off)':'')+(x.classList.contains('active')?'*':'')),
    drape: !!(window.__preview && window.__preview._drapeTexture), layers: (window.svgEditor?._layers||[]).map(l=>l.name+':'+(l.visible!==false?'v':'-')+(l.showColor!==false?'c':'-')),
    roles: window.svgEditor ? window.svgEditor._sketchLayer?.node.querySelectorAll('[data-brick-role]').length : null,
    styleLen: (document.getElementById('brickPaletteStyle')||{}).textContent?.length ?? null,
    bricks: window.svgEditor ? window.svgEditor._sketchLayer?.node.querySelectorAll('[data-brick-gen="1"]').length : null }); })()`));
// the Bricks card in view: its section opened (the sidebar's own tab), then the row scrolled into the middle
const reveal = () => ev(`(async()=>{ const row=document.getElementById('brickQuickRow_brickColor'); if(!row) return 'MISSING';
  if (row.getBoundingClientRect().height===0) { // the matrix's own way in (run.mjs, kind 'sidebar'): the Layers section, the Bricks card
    await (await import('/b-spline-gen/html/main/sidebar-tabs.js')).revealSidebarSection('panel-layers');
    const s=await import('/b-spline-gen/html/main/layer-stack.js'); if (s.stackItems().some((i) => i.type === 'brick')) s.openLayerStackItem('bricks'); }
  await new Promise(r=>setTimeout(r,600)); row.scrollIntoView({ block: 'center' }); await new Promise(r=>setTimeout(r,400)); return row.getBoundingClientRect().height; })()`);
await facts('loaded');
console.log('reveal', await reveal());
await facts('revealed');
await shot('1-row-closed');
const pick = async (c) => { const r = await ev(`(async()=>{ const b=document.getElementById('brickQuick_brickColor_${c}'); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,800)); return 'ok'; })()`); console.log('pick', c, r); await settle(); await reveal(); await facts(`after ${c}`); };
// each pick on the sidebar row, then the board in the 2D view (the viewport's 2D pill: the Colour look paints the bricks
// there), then back to the sidebar (Apply: nothing changed in the editor) for the next pick
const view2d = async (n) => { await clickEl('viewMode_2d', 3500); await shot(n); await clickEl('editorApply', 2500); await settle(); await reveal(); };
await pick('buff');
await shot('2-picked-buff');
await view2d('3-board-buff-2d');
await pick('charcoal');
await shot('4-picked-charcoal');
await view2d('5-board-charcoal-2d');
await facts('end');
writeFileSync(`${OUT}/${TAG}_errors.json`, JSON.stringify(errors, null, 2));
ws.close(); chrome.kill();
console.log('done');
