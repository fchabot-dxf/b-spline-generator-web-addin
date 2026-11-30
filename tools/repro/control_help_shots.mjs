// CONTROL HELP shots (Fred 2026-11-30, main/control-help.js): headless Chrome (hidden). Desktop 1400 x 900 (a mouse): the
// hover title on Carve Depth and on the Vector stamp Height -- headless Chrome never paints a NATIVE tooltip, so the shot
// draws the element's real `title` text where the tooltip shows (a yellow box marked "title"), next to the inline sentence
// its '?' opens. Phone 390 x 844 (touch, coarse pointer): a REAL touch on the '?' of Surface height and of a feature card's
// Z offset. Prints per shot the '?' size, the title read off the page and any page errors.
//   (cd bspline-frame-builder && python ../tools/brick-matrix/serve.py 8821)
//   node tools/repro/control_help_shots.mjs <outDir> http://127.0.0.1:8821/b-spline-gen/html/bspline_gen_palette.html [cdpPort]
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [OUT, URL, PORTARG] = process.argv.slice(2);
const PORT = Number(PORTARG || 9381);
mkdirSync(OUT, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), `chrome-help-${PORT}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const killChrome = () => { try { execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch (_) { /* gone */ } };
let wsUrl = null;
for (let i = 0; i < 50 && !wsUrl; i++) {
  await sleep(200);
  try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch (_) { /* not up yet */ }
}
if (!wsUrl) { console.log('NO CDP'); killChrome(); process.exit(1); }
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); return; }
  if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text).split('\n')[0]);
});
const send = (method, params = {}, ms = 60000) => new Promise((r) => {
  const i = ++id;
  const t = setTimeout(() => { pending.delete(i); console.log('CDP timeout', method); r({ error: `timeout ${method}` }); }, ms);
  pending.set(i, (msg) => { clearTimeout(t); r(msg); });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const evalJS = async (expr, ms = 120000) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, ms); if (r.error || r.result?.exceptionDetails) return `EVAL ERROR ${JSON.stringify(r.error || r.result.exceptionDetails).slice(0, 400)}`; return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
const shot = async (name, clip) => {
  const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  if (!r.result) { console.log('shot failed', name); return; }
  const f = `${OUT}/${name}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f);
};
const touchAt = async ([x, y]) => {
  const pt = [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(600);
};
/** Makes `sel` visible (its sidebar tab + collapsed panel opened, the way a user does), scrolls it to the middle. */
const reveal = (sel) => evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); const e=document.querySelector(${JSON.stringify(sel)});
  if (!e) return 'missing';
  if (!e.getClientRects().length) {
    const panel = e.closest('.panel'); const head = panel && panel.querySelector(':scope > .panel-header');
    // (its branch -- Board / Surface / Features -- is open by default: SIDEBAR_DEFAULT_OPEN)
    if (head && head.classList.contains('collapsed')) head.click();
    await W(500);
  }
  e.scrollIntoView({ block: 'center' }); await W(400); return e.getClientRects().length ? 'ok' : 'hidden'; })()`);
const rectOf = async (sel) => JSON.parse(await evalJS(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if (!e) return 'null'; const r=e.getBoundingClientRect(); return JSON.stringify({ x: r.x, y: r.y, w: r.width, h: r.height }); })()`));
const helpState = (key) => evalJS(`(()=>{ const b=document.querySelector('[data-control-help="${key}"]'); if (!b) return 'no ?';
  const r=b.getBoundingClientRect(); const n=document.getElementById('controlHelpNote'); const lab=b.closest('label') || b.parentElement;
  return JSON.stringify({ q: Math.round(r.width) + 'x' + Math.round(r.height), coarse: matchMedia('(pointer: coarse)').matches, expanded: b.getAttribute('aria-expanded'),
    note: n ? n.textContent : null, noteInLabel: !!(n && lab.contains(n)), labelTitle: lab.title, pageW: document.documentElement.scrollWidth, innerW: innerWidth }); })()`);
/** The yellow 'title' box headless Chrome would not paint: the hovered element's real title, under the mouse. */
const drawTitle = (sel, x, y) => evalJS(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); document.getElementById('shotTitleBox')?.remove();
  const t=document.createElement('div'); t.id='shotTitleBox'; t.textContent=e.title;
  t.style.cssText='position:fixed; left:${x + 12}px; top:${y + 18}px; max-width:340px; z-index:99999; background:#ffffe1; color:#000; border:1px solid #767676; font:12px Segoe UI, sans-serif; padding:3px 6px; box-shadow:1px 1px 3px rgba(0,0,0,.3); pointer-events:none;';
  const tag=document.createElement('div'); tag.textContent='title (drawn for the shot: headless Chrome paints no native tooltip)'; tag.style.cssText='font-size:9px; color:#a00; margin-top:2px;'; t.appendChild(tag);
  document.body.appendChild(t); return e.title; })()`);

async function boot(metrics, touch) {
  await send('Emulation.setDeviceMetricsOverride', metrics);
  await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
  await send('Storage.clearDataForOrigin', { origin: new globalThis.URL(URL).origin, storageTypes: 'all' });
  if (!boot.seeded) { boot.seeded = true; await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' }); }
  await send('Page.navigate', { url: URL }); await sleep(8000);
  console.log('boot', await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); for (let i=0;i<80 && !document.querySelector('[data-control-help="carveZ"]');i++) await W(250); await W(1500);
    return document.querySelectorAll('[data-control-help]').length + ' help marks'; })()`));
}

// ── desktop ──
await boot({ width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, false);
console.log('reveal carveZ', await reveal('#carveZ'));
{
  const lab = await rectOf('[data-control-help="carveZ"]');
  const mx = Math.round(lab.x - 60), my = Math.round(lab.y + lab.h / 2);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my });
  await sleep(300);
  console.log('carveZ title', await drawTitle('label:has(> [data-control-help="carveZ"])', mx, my));
  await shot('desktop_carve_depth_hover', { x: 0, y: Math.max(0, my - 160), width: 700, height: 320 });
  await evalJS(`document.getElementById('shotTitleBox')?.remove(), 1`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(lab.x + lab.w / 2), y: Math.round(lab.y + lab.h / 2), button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(lab.x + lab.w / 2), y: Math.round(lab.y + lab.h / 2), button: 'left', clickCount: 1 });
  await sleep(400);
  console.log('desktop carveZ ?', await helpState('carveZ'));
  await shot('desktop_carve_depth_open', { x: 0, y: Math.max(0, my - 160), width: 700, height: 320 });
}
// the Vector stamp Height: the editor's Draw tab, its Stamp branch (the selected layer's stamp settings)
console.log('editor', await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); const m=document.getElementById('svgEditorModal'); const shown=()=>!!m && getComputedStyle(m).display!=='none';
  if (!shown()) { await (await import('./main/frame-panel.js')).openEditorOn('artwork'); for (let i=0;i<120 && !shown();i++) await W(250); }
  for (let i=0;i<60 && !(window.svgEditor && window.svgEditor._sketchLayer);i++) await W(250); await W(800);
  document.getElementById('editorTabArtwork')?.click(); await W(600);
  const st=await import('./main/layer-stack.js'); if (!st.stackItems().some((i)=>i.type==='draw')) { await st.FEATURE_TYPES.draw.add(); await W(1500); }
  const head=[...document.querySelectorAll('[data-branch="stamp"] > .drawer-branch-head')].find((h)=>h.getClientRects().length); head?.click(); await W(800);
  const e=document.getElementById('stampHeight'); e?.scrollIntoView({ block: 'center' }); await W(400);
  return (shown() ? 'open' : 'not open') + ' / stampHeight ' + (e && e.getClientRects().length ? 'shown' : 'hidden'); })()`));
{
  const lab = await rectOf('[data-control-help="stampHeight"]');
  if (lab) {
    const mx = Math.round(lab.x - 40), my = Math.round(lab.y + lab.h / 2);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my });
    await sleep(300);
    console.log('stampHeight title', await drawTitle('label:has(> [data-control-help="stampHeight"])', mx, my));
    const x0 = Math.max(0, Math.round(lab.x - 260));
    await shot('desktop_vector_stamp_height_hover', { x: x0, y: Math.max(0, my - 160), width: 720, height: 320 });
    await evalJS(`document.getElementById('shotTitleBox')?.remove(), 1`);
    await evalJS(`document.querySelector('[data-control-help="stampHeight"]').click(), 1`); await sleep(400);
    console.log('desktop stampHeight ?', await helpState('stampHeight'));
    await shot('desktop_vector_stamp_height_open', { x: x0, y: Math.max(0, my - 160), width: 720, height: 320 });
  } else console.log('stampHeight: no ?');
}
console.log('desktop page errors', errors.length ? errors : 'none');
errors.length = 0;

// ── phone (touch, coarse pointer) ──
await boot({ width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, true);
console.log('reveal surfaceHeightIn', await reveal('#surfaceHeightIn'));
{
  const b = await rectOf('[data-control-help="surfaceHeightIn"]');
  await touchAt([Math.round(b.x + b.w / 2), Math.round(b.y + b.h / 2)]);
  console.log('phone surfaceHeightIn ?', await helpState('surfaceHeightIn'));
  await shot('phone_surface_height_open');
}
// a feature card's Z offset: a Vector layer's card (the board's first drawing layer), opened, its '?' touched
console.log('card', await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); const tabs=await import('./main/sidebar-tabs.js');
  const st=await import('./main/layer-stack.js'); let item=st.stackItems().find((i)=>i.type==='draw');
  if (!item) { const k=await st.FEATURE_TYPES.draw.add(); await W(1500); item=st.stackItems().find((i)=>i.type==='draw'); }
  if (!item) return 'no draw item'; st.openLayerStackItem(item.key); await W(1200);
  const b=document.querySelector('#layerStackList [data-card-row-wrap="zOffset"] [data-control-help]'); if (!b) return 'no zOffset ? on ' + item.key;
  b.scrollIntoView({ block: 'center' }); await W(500); return 'ok ' + item.key; })()`));
{
  const b = await rectOf('#layerStackList [data-card-row-wrap="zOffset"] [data-control-help]');
  if (b) {
    await touchAt([Math.round(b.x + b.w / 2), Math.round(b.y + b.h / 2)]);
    console.log('phone card zOffset ?', await helpState('card:zOffset'));
    await shot('phone_card_z_offset_open');
  }
}
// the editor's context bar (one line): the Pixel tab's Fill tool -- its Fill height '?' opens a small pop-up under it
console.log('pixel bar', await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); const m=document.getElementById('svgEditorModal'); const shown=()=>!!m && getComputedStyle(m).display!=='none';
  if (!shown()) { await (await import('./main/frame-panel.js')).openEditorOn('height'); for (let i=0;i<120 && !shown();i++) await W(250); }
  for (let i=0;i<60 && !(window.svgEditor && window.svgEditor._sketchLayer);i++) await W(250); await W(800);
  document.getElementById('editorTabHeight')?.click(); await W(800);
  if (!document.querySelector('[data-height-tool="fill"]')?.getClientRects().length) { document.getElementById('heightNew')?.click(); await W(1500); }
  document.querySelector('[data-height-tool="fill"]')?.click(); await W(800);
  const b=[...document.querySelectorAll('#editorToolBar [data-control-help="height:fillHeightIn"]')].find((x)=>x.getClientRects().length);
  const g=document.getElementById('editorToolBarGroup');
  return b ? JSON.stringify({ q: Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height), barScrolls: !!g && g.scrollWidth > g.clientWidth + 1 }) : 'no fill ?'; })()`));
{
  const b = await evalJS(`(()=>{ const b=[...document.querySelectorAll('#editorToolBar [data-control-help="height:fillHeightIn"]')].find((x)=>x.getClientRects().length); if (!b) return 'null'; const r=b.getBoundingClientRect(); return JSON.stringify([Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]); })()`);
  if (b !== 'null') {
    await touchAt(JSON.parse(b));
    console.log('phone pixel fill ?', await evalJS(`(()=>{ const n=document.getElementById('controlHelpNote'); if (!n) return 'closed'; const r=n.getBoundingClientRect(); return JSON.stringify({ text: n.textContent, pop: n.classList.contains('control-help-pop'), x: Math.round(r.x), right: Math.round(r.right), y: Math.round(r.y), innerW: innerWidth }); })()`));
    await shot('phone_pixel_fill_height_open', { x: 0, y: 0, width: 390, height: 420 });
  }
}
// the touch floor over the whole sidebar (the matrix's own probe rule, for the new '?' alone)
console.log('phone ? sizes', await evalJS(`(()=>{ const small=[]; let n=0; for (const b of document.querySelectorAll('.cad-sidebar [data-control-help]')) { if (!b.getClientRects().length) continue; n++; const r=b.getBoundingClientRect(); if (Math.min(r.width, r.height) < 28) small.push(b.dataset.controlHelp + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); } return JSON.stringify({ shown: n, small }); })()`));
console.log('phone page errors', errors.length ? errors : 'none');

ws.close();
killChrome();
await sleep(500);
try { rmSync(PROFILE, { recursive: true, force: true }); } catch (_) { /* in use */ }
