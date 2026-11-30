// PIXEL STAMP shots (Fred 2026-11-30, main/height-panel.js HEIGHT_TOOLS 'shapeStamp'): headless Chrome (hidden), desktop
// 1400 x 900 and phone 390 x 844 (touch): the Stamp armed with its context-bar row, the bar's '⋯', the Shape picker open
// (all ten shapes), the star cursor over the canvas (desktop: a mouse hover), one stamp of each shape on a patch in 2D, then
// the 3D build of that board. Prints the bar row and the picker's tile count per viewport.
//   (cd bspline-frame-builder && python ../tools/brick-matrix/serve.py 8817)
//   node tools/repro/pixel_stamp_shots.mjs <outDir> http://127.0.0.1:8817/b-spline-gen/html/bspline_gen_palette.html [cdpPort] [desktop|phone|both]
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const [OUT, URL, PORTARG, ONLY] = process.argv.slice(2);
const PORT = Number(PORTARG || 9367);
mkdirSync(OUT, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = `${OUT}/chrome-ps-${PORT}`;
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
const evalJS = async (expr, ms = 180000) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, ms); if (r.error || r.result?.exceptionDetails) return `EVAL ERROR ${JSON.stringify(r.error || r.result.exceptionDetails).slice(0, 300)}`; return r.result?.result?.value; };
let TAG = '';
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); if (!r.result) { console.log('shot failed', name); return; } const f = `${OUT}/${TAG}-${name}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
const click = async (sel, wait = 500) => {
  const q = JSON.stringify(sel);
  let v = await evalJS(`(()=>{ const b=document.querySelector(${q}); if (!b) return 'missing ' + ${q}; b.scrollIntoView?.({ block: 'nearest' }); return 'ok'; })()`);
  if (v === 'ok') { await sleep(350); v = await evalJS(`(()=>{ const b=document.querySelector(${q}); if (!b) return 'missing'; b.click(); return 'ok'; })()`); }
  if (v !== 'ok') console.log(TAG, v);
  await sleep(wait);
  return v;
};
const barState = () => evalJS(`(()=>{ const bar = document.getElementById('editorToolBar'); const row = bar && [...bar.querySelectorAll('[data-tool-bar-row]')].find((r) => r.style.display !== 'none');
  if (!row) return 'no row'; const items = [...row.children].filter((c) => c.getClientRects().length && getComputedStyle(c).display !== 'none');
  const g = document.getElementById('editorToolBarGroup'); const ctrls = [...row.querySelectorAll('button, input')].filter((c) => c.getClientRects().length && !c.closest('.tool-bar-more-sheet'));
  return JSON.stringify({ row: row.dataset.toolBarTool, items: items.length, names: items.map((c) => c.getAttribute('data-height-control-bar') || c.getAttribute('data-height-bar-widget') || (c.hasAttribute('data-tool-bar-more') ? 'more' : c.className)),
    scrolls: g.scrollWidth > g.clientWidth + 1, minControlPx: ctrls.reduce((m, c) => Math.min(m, Math.round(c.getBoundingClientRect().height)), 999) }); })()`);

async function run(tag, metrics, touch) {
  TAG = tag;
  await send('Emulation.setDeviceMetricsOverride', metrics);
  await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
  await send('Storage.clearDataForOrigin', { origin: new globalThis.URL(URL).origin, storageTypes: 'all' });
  if (!run.seeded) { run.seeded = true; await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' }); }
  await send('Page.navigate', { url: URL }); await sleep(9000);
  // a flat board (Flat (no hills) on, no texture grain): the stamps read on their own in 3D
  console.log(tag, 'flat', await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); for (let i = 0; i < 60 && !document.getElementById('shapeFlat'); i++) await W(250);
    const f=document.getElementById('shapeFlat'); if (f && !f.checked) f.click(); const t=document.getElementById('textureStrength');
    if (t) { t.value='0'; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('change')); } await W(4000); return (f ? 'flat ' + f.checked : 'no flat') + ', texture ' + (t ? t.value : 'none'); })()`));
  const v = await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms));
    for (let i = 0; i < 60 && !document.getElementById('viewMode_2d'); i++) await W(250); await W(1500);
    const shown = () => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; };
    for (const id of ['viewMode_2d', 'btnMainLayersOpenEditor']) { if (shown()) break; document.getElementById(id)?.click(); for (let i = 0; i < 60 && !shown(); i++) await W(250); }
    if (!shown()) { await (await import('./main/frame-panel.js')).openEditorOn('artwork'); for (let i = 0; i < 120 && !shown(); i++) await W(250); }
    for (let i = 0; i < 60 && !(window.svgEditor && window.svgEditor._sketchLayer); i++) await W(250); await W(1000);
    return shown() ? 'open' : 'not open'; })()`);
  console.log(tag, 'editor', v);
  await click('#editorTabHeight', 800);
  await click('#heightNew', 1500);
  await click('[data-height-tool="shapeStamp"]', 600);
  console.log(tag, 'bar', await barState());
  await shot('1-bar');
  await click('[data-tool-bar-row]:not([style*="none"]) .tool-bar-more-btn'); await shot('2-bar-more');
  await click('#editorCanvasContainer', 300);
  if (touch) { // the phone: the drawer raised (the panel's Stamp section in view), the chip scrolled to
    await evalJS(`(async()=>{ const dr = await import('./editor/editor-drawer.js'); const d = document.getElementById('editorMobileDrawer'); if (d) d.style.height = dr.drawerHeightPx('full', innerHeight) + 'px';
      await new Promise((r) => setTimeout(r, 700)); document.getElementById('height_stampShapeChip')?.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 500)); return 1; })()`);
  }
  await click('#height_stampShapeChip', 600);
  console.log(tag, 'picker tiles', await evalJS(`(()=>{ const g=document.querySelector('#height_stampShapePicker .icon-select-grid'); const t=[...document.querySelectorAll('[data-height-choice^="stampShape:"]')];
    return JSON.stringify({ open: !!g && getComputedStyle(g).display !== 'none', tiles: t.length, withIcon: t.filter((b) => b.querySelector('svg path')).length, visible: t.filter((b) => b.getClientRects().length).length }); })()`));
  await shot('3-picker-open');
  await click('[data-height-choice="stampShape:star"]', 600);
  if (!touch) { // the cursor: a real mouse hover over the board centre
    const at = await evalJS(`(async()=>{ const { P } = await import('./core/state.js'); const m=document.getElementById('heightPatches').getScreenCTM(); const ex=P.widthIn/2, ey=P.heightIn/2;
      return JSON.stringify([m.a*ex+m.c*ey+m.e, m.b*ex+m.d*ey+m.f]); })()`);
    const [x, y] = JSON.parse(at);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 }); await sleep(400);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 2, y: y + 1, button: 'none', buttons: 0 }); await sleep(400);
    await shot('4-star-cursor');
  }
  // one stamp of each shape, a grid over the board (the stamp's own path: stampHeight = a click's)
  const laid = await evalJS(`(async()=>{ const { P } = await import('./core/state.js'); const H = await import('./main/height-panel.js'); const B = await import('./core/height/brush.js');
    const W = P.widthIn, Ht = P.heightIn, cols = 3, rows = 4, s = 0.8 * Math.min(W / cols, Ht / rows);
    let n = 0; for (const [i, shape] of B.STAMP_SHAPES.entries()) { const c = i % cols, r = Math.floor(i / cols);
      const X = -W / 2 + (c + 0.5) * W / cols, Y = Ht / 2 - (r + 0.5) * Ht / rows;
      await H.stampHeight([X, Y], { shape, sizeIn: s, rotation: 0 }, { mode: 'raise', amountIn: 0.3, hardness: 0.85, falloff: 'smooth', opacity: 1 }); n++; }
    await H.whenHeightIdle(); return JSON.stringify({ n, board: [W, Ht], size: s }); })()`);
  console.log(tag, 'laid', laid);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2, button: 'none', buttons: 0 });
  await sleep(1200);
  await shot('5-all-shapes-2d');
  await click('#viewMode_3d_editor', 1000);
  const built = await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); for (let i = 0; i < 120; i++) { const m = document.getElementById('svgEditorModal'); if (m && getComputedStyle(m).display === 'none') break; await W(250); }
    await W(12000); const { lastResult: r } = await import('./core/state.js'); return r && r.heights ? 'built ' + r.nx + 'x' + r.nz : 'no build'; })()`, 240000);
  console.log(tag, '3d', built);
  await shot('6-all-shapes-3d');
}

try {
  await send('Runtime.enable'); await send('Page.enable');
  const only = ONLY || 'both';
  if (only !== 'phone') await run('desktop', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, false);
  if (only !== 'desktop') await run('phone', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, true);
  console.log('exceptions', JSON.stringify(errors));
} finally { killChrome(); }
process.exit(0);
