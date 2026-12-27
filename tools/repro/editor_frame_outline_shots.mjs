// The frame outline guide (editor-guides.js FRAME_OUTLINE_ROLE), real browser, headless, hidden. 820 x 1180 shots of the 2D editor:
// Pixel tab with a full-board heightmap, Vector and Brick tabs, on template_1 (hourglass) and on a tabTop frame.
//   (cd bspline-frame-builder && python ../tools/brick-matrix/serve.py 8821)
//   node tools/repro/editor_frame_outline_shots.mjs <outDir> http://127.0.0.1:8821/b-spline-gen/html/bspline_gen_palette.html <tag> [cdpPort]
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const [OUT, URL, TAG, PORTARG] = process.argv.slice(2);
const PORT = Number(PORTARG || 9361);
mkdirSync(OUT, { recursive: true });
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${process.env.TEMP}/efo-chrome-${TAG}-${PORT}`,
  '--no-first-run', '--no-default-browser-check', '--host-resolver-rules=MAP *.workers.dev ~NOTFOUND', 'about:blank'], { stdio: 'ignore', windowsHide: true });
const killChrome = () => { try { execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch (_) { /* gone */ } };
let wsUrl = null;
for (let i = 0; i < 50 && !wsUrl; i++) { await sleep(200); try { wsUrl = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch (_) { /* not up */ } }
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
const send = (method, params = {}, ms = 60000) => new Promise((r) => { const i = ++id; const t = setTimeout(() => { pending.delete(i); r({ error: 'timeout ' + method }); }, ms); pending.set(i, (m) => { clearTimeout(t); r(m); }); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJS = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, 180000); return r.result?.exceptionDetails ? 'EVAL ERROR ' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).slice(0, 300) : r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${TAG}-${name}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', name); };

await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 1, mobile: false });
await send('Storage.clearDataForOrigin', { origin: new globalThis.URL(URL).origin, storageTypes: 'all' });
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.navigate', { url: URL }); await sleep(9000);
const opened = await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms));
  for (let i = 0; i < 60 && !document.getElementById('viewMode_2d'); i++) await W(250); await W(1500);
  const shown = () => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; };
  for (const id of ['viewMode_2d', 'btnMainLayersOpenEditor']) { if (shown()) break; document.getElementById(id)?.click(); for (let i = 0; i < 60 && !shown(); i++) await W(250); }
  if (!shown()) { await (await import('./main/frame-panel.js')).openEditorOn('height'); for (let i = 0; i < 120 && !shown(); i++) await W(250); }
  for (let i = 0; i < 60 && !(window.svgEditor && window.svgEditor._sketchLayer); i++) await W(250); await W(1000);
  document.getElementById('editorTabHeight').click(); await W(500);
  document.getElementById('heightNew').click(); await W(1500);
  const m = await import('./main/height-panel.js'); const { P } = await import('./core/state.js');
  const W2 = P.widthIn / 2, H2 = P.heightIn / 2;
  // a full-board heightmap: the patch sized to the board, a raised field with a lowered diamond-ish block in the middle
  const rec = m.activeHeightLayer(); const lay = (P.heightLayers || []).find((l) => l.id === rec.id);
  return JSON.stringify({ ok: shown(), W: P.widthIn, H: P.heightIn, patch: rec.sizeIn || null, pos: rec.position || null, keys: Object.keys(rec) }); })()`);
console.log('opened', opened);
const fill = await evalJS(`(async()=>{ const m = await import('./main/height-panel.js'); const { P } = await import('./core/state.js');
  const W2 = P.widthIn / 2, H2 = P.heightIn / 2;
  m.selectHeightRect([-W2, -H2], [W2, H2]); await m.fillHeight({ heightIn: 0.12 }); m.clearHeightSelection && m.clearHeightSelection();
  m.selectHeightRect([-W2 * 0.6, -H2 * 0.5], [W2 * 0.6, H2 * 0.5]); await m.fillHeight({ heightIn: 0.28 }); m.clearHeightSelection && m.clearHeightSelection();
  await m.whenHeightIdle(); const rec = m.activeHeightLayer(); return JSON.stringify({ size: rec.sizeIn, pos: rec.position }); })()`);
console.log('fill', fill);
const setFrame = (tpl) => evalJS(`(async()=>{ const fp = await import('./main/frame-panel.js'); fp.editFrameNow({ templateId: ${JSON.stringify(tpl)} }); await new Promise(r => setTimeout(r, 1500)); const m = await import('./main/height-panel.js'); m.syncHeightOverlay(); window.svgEditor.fitView && window.svgEditor.fitView(); await new Promise(r => setTimeout(r, 500)); return 'ok'; })()`);
const tab = (btn) => evalJS(`(async()=>{ document.getElementById(${JSON.stringify(btn)}).click(); await new Promise(r => setTimeout(r, 1200)); return document.getElementById('guide-layer') ? document.querySelectorAll('#guide-layer path').length : 'no guide layer'; })()`);
for (const [tplName, tpl] of [['hourglass', 'template_1'], ['tabtop', 'template_18']]) {
  console.log(tplName, 'frame', await setFrame(tpl));
  for (const [tabName, btn] of [['pixel', 'editorTabHeight'], ['vector', 'editorTabArtwork'], ['brick', 'editorTabBrick'], ['lattice', 'editorTabLattice']]) {
    console.log(tplName, tabName, 'guide paths', await tab(btn));
    await shot(`${tplName}-${tabName}`);
  }
}
// hit-test: the guide layer never answers a pointer
console.log('pointer-events', await evalJS(`(()=>{ const g = document.getElementById('guide-layer'); return g ? getComputedStyle(g).pointerEvents + ' ' + [...g.querySelectorAll('path')].every(p => getComputedStyle(p).pointerEvents === 'none') : 'none'; })()`));
console.log('errors', JSON.stringify(errors));
killChrome();
process.exit(0);

