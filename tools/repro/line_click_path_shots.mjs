// LINE click path + PEN dots shots (Fred 2026-11-30): headless Chrome (hidden), desktop 1400 x 900 (mouse) and phone
// 390 x 844 (touch). Per size: the tool strip with Line armed, a Line path mid-way (3 dots + the dashed segment), the
// committed path (Enter on desktop, the touch row's Done on the phone), Pen dots from a few clicks. Prints what the canvas
// holds after each step and, on the phone, the Done / Cancel buttons' boxes (the >= 28 px touch floor).
//   python tools/serve_app.py 8811
//   node tools/repro/line_click_path_shots.mjs <outDir> http://127.0.0.1:8811/b-spline-gen/html/bspline_gen_palette.html [cdpPort] [desktop|phone|both]
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';

const [OUT, URL, PORTARG, ONLY] = process.argv.slice(2);
const PORT = Number(PORTARG || 9370);
mkdirSync(OUT, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = `${OUT}/chrome-lcp-${PORT}`;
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
await send('Runtime.enable');
await send('Page.enable'); // the leave-page dialog of a drawn-on board reaches the handler above (accepted) -- without it the next navigate hung
const evalJS = async (expr, ms = 180000) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, ms); if (r.error || r.result?.exceptionDetails) return `EVAL ERROR ${JSON.stringify(r.error || r.result.exceptionDetails).slice(0, 300)}`; return r.result?.result?.value; };
let TAG = '', touchOn = false;
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); if (!r.result) { console.log('shot failed', name); return; } const f = `${OUT}/${TAG}-${name}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
const click = async (sel, wait = 500) => { const v = await evalJS(`(()=>{ const b=document.querySelector(${JSON.stringify(sel)}); if (!b) return 'missing'; b.click(); return 'ok'; })()`); if (v !== 'ok') console.log(TAG, sel, v); await sleep(wait); return v; };
const at = async ([fx, fy]) => JSON.parse(await evalJS(`(()=>{ const r=window.svgEditor._sketchLayer.node.ownerSVGElement.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width * ${fx}, y: r.top + r.height * ${fy} }); })()`));
const centreOf = async (sel) => { const v = await evalJS(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return null; const r=e.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); })()`); return v ? JSON.parse(v) : null; };
async function tapAt(p) {
  if (touchOn) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none', buttons: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1 });
  }
  await sleep(400);
}
const hover = async (p) => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none', buttons: 0 }); await sleep(300); };
const key = async (k, vk) => { await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code: k, windowsVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: vk }); await sleep(500); };
const state = () => evalJS(`JSON.stringify((()=>{ const ed=window.svgEditor; const kids=[...ed._sketchLayer.node.children]; const last=kids[kids.length-1];
  const box=(id)=>{ const b=document.getElementById(id); if (!b || !b.getClientRects().length || getComputedStyle(b).display==='none') return 'hidden'; const r=b.getBoundingClientRect(); return Math.round(r.width)+'x'+Math.round(r.height); };
  return { mode: ed._currentMode, open: !!ed._anchorMode, sketch: kids.length, dots: ed._drawPreviewLayer ? ed._drawPreviewLayer.node.querySelectorAll('[data-click-path-dot]').length : 'no layer',
    preview: ed._drawPreviewLayer ? ed._drawPreviewLayer.node.children.length : 'no layer', last: last ? last.tagName.toLowerCase() + (last.getAttribute('d') ? ' d=' + last.getAttribute('d') : '') + (last.getAttribute('r') ? ' r=' + last.getAttribute('r') : '') : null,
    undo: (ed._undoStack||[]).length, done: box('editorTouchDone'), cancel: box('editorTouchCancel'), style: box('editorFillModeGroup'), sw: ed._strokeWidth }; })())`);
const note = async (n) => console.log(TAG, n, await state());

const PTS = [[0.3, 0.32], [0.62, 0.3], [0.64, 0.6]];
async function run(tag, metrics, touch) {
  TAG = tag; touchOn = touch;
  await send('Emulation.setDeviceMetricsOverride', metrics);
  await send('Emulation.setTouchEmulationEnabled', { enabled: touchOn, maxTouchPoints: touchOn ? 5 : 1 });
  await send('Storage.clearDataForOrigin', { origin: new globalThis.URL(URL).origin, storageTypes: 'all' });
  if (!run.seeded) { run.seeded = true; await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' }); }
  await send('Page.navigate', { url: URL }); await sleep(9000);
  const v = await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms));
    for (let i = 0; i < 60 && !document.getElementById('viewMode_2d'); i++) await W(250); await W(1500);
    const shown = () => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; };
    for (const id of ['viewMode_2d', 'btnMainLayersOpenEditor']) { if (shown()) break; document.getElementById(id)?.click(); for (let i = 0; i < 60 && !shown(); i++) await W(250); }
    if (!shown()) { await (await import('./main/frame-panel.js')).openEditorOn('artwork'); for (let i = 0; i < 120 && !shown(); i++) await W(250); }
    for (let i = 0; i < 60 && !(window.svgEditor && window.svgEditor._sketchLayer); i++) await W(250); await W(1000);
    return shown() ? 'open' : 'not open'; })()`);
  console.log(tag, 'editor', v);
  await evalJS(`(async()=>{ (await import('./main/frame-panel.js')).openEditorOn?.('artwork'); return 1; })()`); await sleep(1200);
  // a thicker stroke so the path and the dots read in the shots
  await evalJS(`(()=>{ window.svgEditor._deselect(); window.svgEditor.setStrokeWidth(0.12); return 1; })()`);
  await click('#toolLine', 600); await note('line armed'); await shot('1-line-tool-strip');
  const ps = []; for (const f of PTS) ps.push(await at(f));
  for (const p of ps) await tapAt(p);
  if (!touchOn) await hover(await at([0.36, 0.66]));
  await note('line mid-path'); await shot('2-line-midpath');
  if (touchOn) { // the row as it was with Cancel alone (the Style group's room), for comparison
    await evalJS(`(()=>{ document.getElementById('editorTouchDone').style.display='none'; return 1; })()`); await sleep(200);
    await note('line mid-path, Done hidden (Cancel alone, as before)'); await shot('2b-midpath-cancel-only');
    await evalJS(`(()=>{ document.getElementById('editorTouchDone').style.display=''; return 1; })()`); await sleep(200);
  }
  if (touchOn) { const d = await centreOf('#editorTouchDone'); console.log(TAG, 'Done at', d); if (d) await tapAt(d); else await key('Enter', 13); }
  else await key('Enter', 13);
  await note('line committed'); await shot('3-line-committed');
  await click('#toolDraw', 600);
  for (const f of [[0.25, 0.78], [0.4, 0.8], [0.55, 0.78], [0.7, 0.8]]) await tapAt(await at(f));
  await note('pen dots'); await shot('4-pen-dots');
}
try {
  if (ONLY !== 'phone') await run('desktop', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, false);
  if (ONLY !== 'desktop') await run('phone', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, true);
  console.log('page errors', errors.length, errors.slice(0, 5));
} finally {
  ws.close(); killChrome(); await sleep(800);
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch (_) { /* Chrome still letting go */ }
}
