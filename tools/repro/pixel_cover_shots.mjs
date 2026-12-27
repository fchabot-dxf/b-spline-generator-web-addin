// PIXEL COVER shots (Fred 2026-12-27, main/height-panel.js HEIGHT_CONTROLS 'blend' "Over features below"): headless Chrome
// (hidden), 820 x 1180. A fresh flat board, two overlapping Pixel features made in the editor's Pixel tab (Pixel 1: a 3.5 in
// square 0.3 in high; Pixel 2: a 2.5 in disc 0.15 in high over its corner), Pixel 2 on Add, then on Cover: the 2D tab (the
// row shown) and the 3D build of each. Prints the heights at the overlap / the disc alone / the square alone per state.
//   (cd bspline-frame-builder && python ../tools/brick-matrix/serve.py 8841)
//   node tools/repro/pixel_cover_shots.mjs <outDir> http://127.0.0.1:8841/b-spline-gen/html/bspline_gen_palette.html [cdpPort]
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const [OUT, URL, PORTARG] = process.argv.slice(2);
const PORT = Number(PORTARG || 9371);
mkdirSync(OUT, { recursive: true });
const PROFILE = `${OUT}/../chrome-pc-${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--window-size=820,1180', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
const killChrome = () => { try { execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch (_) { /* gone */ } };
let wsUrl = null;
for (let i = 0; i < 50 && !wsUrl; i++) {
  await sleep(200);
  try { wsUrl = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch (_) { /* not up yet */ }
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
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); if (!r.result) { console.log('shot failed', name); return; } const f = `${OUT}/${name}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
const click = async (sel, wait = 500) => {
  const v = await evalJS(`(()=>{ const b=document.querySelector(${JSON.stringify(sel)}); if (!b) return 'missing'; b.click(); return 'ok'; })()`);
  if (v !== 'ok') console.log(sel, v);
  await sleep(wait);
  return v;
};
const editorShown = `(()=>{ const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; })()`;
async function openPixelTab() {
  console.log('editor', await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); const shown = () => ${editorShown};
    for (const id of ['viewMode_2d', 'btnMainLayersOpenEditor']) { if (shown()) break; document.getElementById(id)?.click(); for (let i = 0; i < 60 && !shown(); i++) await W(250); }
    for (let i = 0; i < 60 && !(window.svgEditor && window.svgEditor._sketchLayer); i++) await W(250); await W(1000); return shown() ? 'open' : 'not open'; })()`));
  await click('#editorTabHeight', 1200);
}
async function to3d(tag) {
  await click('#viewMode_3d_editor', 1000);
  console.log(tag, '3d', await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); for (let i = 0; i < 120 && ${editorShown}; i++) await W(250);
    const S = await import('./core/state.js'); let g = -1; for (let i = 0; i < 60; i++) { await W(1000); if (S.lastResultGeneration === g && i > 2) break; g = S.lastResultGeneration; }
    return S.lastResult && S.lastResult.heights ? 'built ' + S.lastResult.nx + 'x' + S.lastResult.nz : 'no build'; })()`, 240000));
}
// the final heights at three board points (inches from the centre, +Y up): the overlap, the disc alone, the square alone, a bare spot
const probe = (tag) => evalJS(`(async()=>{ const { P, lastResult: r } = await import('./core/state.js'); if (!r || !r.heights) return 'no build';
  const at = (x, y) => { const i = Math.round((x + P.widthIn / 2) / P.widthIn * (r.nx - 1)), j = Math.round((y + P.heightIn / 2) / P.heightIn * (r.nz - 1)); return +r.heights[j * r.nx + i].toFixed(4); };
  return JSON.stringify({ overlap: at(0.6, 0.6), discOnly: at(1.6, 1.6), squareOnly: at(-1, -1), bare: at(-1.5, 2.5),
    blends: (P.heightLayers || []).map((l) => l.name + ':' + (l.blend || '(absent)')) }); })()`).then((v) => console.log(tag, 'heights', v));

try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 1, mobile: false });
  await send('Storage.clearDataForOrigin', { origin: new globalThis.URL(URL).origin, storageTypes: 'all' });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' });
  await send('Page.navigate', { url: URL }); await sleep(9000);
  console.log('flat', await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); for (let i = 0; i < 60 && !document.getElementById('shapeFlat'); i++) await W(250);
    const f=document.getElementById('shapeFlat'); if (f && !f.checked) f.click(); const t=document.getElementById('textureStrength');
    if (t) { t.value='0'; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('change')); } await W(4000); return (f ? 'flat ' + f.checked : 'no flat'); })()`));
  await openPixelTab();
  console.log('made', await evalJS(`(async()=>{ const H = await import('./main/height-panel.js'); const W=ms=>new Promise(r=>setTimeout(r,ms));
    document.getElementById('heightNew').click(); await W(1500);
    await H.stampHeight([-0.5, -0.5], { shape: 'square', sizeIn: 3.5, rotation: 0 }, { mode: 'raise', amountIn: 0.3, hardness: 0.9, falloff: 'smooth', opacity: 1 });
    document.getElementById('heightNew').click(); await W(1500);
    await H.stampHeight([1, 1], { shape: 'round', sizeIn: 2.5, rotation: 0 }, { mode: 'raise', amountIn: 0.15, hardness: 0.9, falloff: 'smooth', opacity: 1 });
    await H.whenHeightIdle(); const { P } = await import('./core/state.js'); return JSON.stringify(P.heightLayers.map((l) => [l.id, l.name, l.blend])); })()`));
  const top = await evalJS(`(async()=>{ const { P } = await import('./core/state.js'); return P.heightLayers[P.heightLayers.length - 1].id; })()`);
  for (const blend of ['add', 'cover']) {
    // the real tap: the Stamp branch opened, then the row's own button on the active patch (Pixel 2, the last made)
    console.log(blend, await evalJS(`(async()=>{ const W=ms=>new Promise(r=>setTimeout(r,ms)); const row = document.getElementById('height_blend');
      if (row && !row.getClientRects().length) { document.getElementById('heightBranch_stamp_head')?.click(); await W(700); }
      row?.scrollIntoView({ block: 'center' }); await W(500); row?.querySelector('[data-height-choice="blend:${blend}"]')?.click(); await W(900);
      return row ? [...row.querySelectorAll('[data-height-choice]')].map((b) => b.textContent + (b.classList.contains('active') || b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' | ') + ' / ' + (row.textContent.slice(0, 30)) : 'no row'; })()`));
    await shot(`${blend}-2d`);
    await to3d(blend);
    await probe(blend);
    await shot(`${blend}-3d`);
    await openPixelTab();
  }
  console.log('exceptions', JSON.stringify(errors));
} finally { killChrome(); }
process.exit(0);
