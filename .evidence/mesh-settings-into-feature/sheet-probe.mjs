// sheet-probe.mjs (the Add-Mesh sheet: its own-file button on a phone), from shots-probe.mjs: <root(bspline-frame-builder dir)> <outDir> <tag> [httpPort] [cdpPort]
// Headless Chrome (windowsHide, own PIDs only): the Features tab -- Easy 390 with no Mesh, Easy 390 with a Mesh selected,
// Full 1400 with a Mesh selected -- plus every Easy tab's chip row (which tabs show chips). Writes <tag>-*.png + <tag>-probe.json.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
const WebSocket = createRequire('D:/APPS/b-spline-generator-web-addin/package.json')('ws');

const [root, outDir, tag, httpArg, cdpArg] = process.argv.slice(2);
const HTTP = Number(httpArg || 8791), PORT = Number(cdpArg || 9391);
const SERVE = path.join(root, '..', 'tools', 'brick-matrix', 'serve.py');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
mkdirSync(outDir, { recursive: true });
const profile = path.join(os.tmpdir(), `msif-probe-${PORT}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python', [SERVE, String(HTTP)], { cwd: root, stdio: 'ignore', windowsHide: true });
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log(`pids server=${server.pid} chrome=${chrome.pid}`);
const stop = () => { try { spawn('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} try { spawn('taskkill', ['/PID', String(server.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} };
process.on('exit', stop);
let pageWs = null;
for (let i = 0; i < 100 && !pageWs; i++) { await sleep(300); try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) pageWs = p.webSocketDebuggerUrl; } catch {} }
const ws = new WebSocket(pageWs, { perMessageDeflate: false });
await new Promise((r) => ws.on('open', r));
let id = 0; const pend = new Map();
ws.on('message', (m) => { const d = JSON.parse(m); if (d.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); return; } if (d.id && pend.has(d.id)) { const { res, rej } = pend.get(d.id); pend.delete(d.id); d.error ? rej(new Error(JSON.stringify(d.error))) : res(d.result); } });
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
await send('Page.enable'); await send('Runtime.enable');

async function waitApp() {
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await js(`!!document.getElementById('viewMode_2d') && !document.getElementById('app-splash-name')?.offsetParent`).catch(() => false)) break; }
  for (let i = 0; i < 180; i++) { const d = await js(`import('./core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : null), () => 'x')`).catch(() => false); if (d === true || d === null) return; await sleep(500); }
}
const URL = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;
async function fresh(v, tier) {
  await send('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: 1, mobile: v.mobile });
  await send('Emulation.setTouchEmulationEnabled', v.touch ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HTTP}`, storageTypes: 'all' });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'Math.random = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();' });
  await send('Page.navigate', { url: URL }); await waitApp(); await sleep(1500);
  await js(`import('./main/easy-mode.js').then((m) => { m.setUiTier(${JSON.stringify(tier)}); return true; })`); await sleep(800);
}
// a small closed box mesh as a binary STL, added through the panel's own import path
const ADD_MESH = `(async () => {
  const V = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,0.5],[1,0,0.5],[1,1,0.5],[0,1,0.5]];
  const F = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  const buf = new ArrayBuffer(84 + 50 * F.length), dv = new DataView(buf); dv.setUint32(80, F.length, true);
  F.forEach((f, t) => { let o = 84 + t * 50 + 12; for (const k of f) for (const c of V[k]) { dv.setFloat32(o, c, true); o += 4; } });
  const m = await import('./main/stl-panel.js'); m.addStlFromBuffer(buf, 'Box.stl'); return (await import('./core/state.js')).P.stlLayers.length; })()`;
const pickMesh = `(() => { const e = document.querySelector('#layerStackList [id^="layerCardName_stl"]'); if (!e) return false; e.click(); return e.id; })()`;
const INFO = `(() => {
  const vis = (e) => !!e && !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
  const chips = document.getElementById('easyChips');
  const card = document.getElementById('layerStackCard');
  return {
    tier: document.body.dataset.uiTier,
    meshSection: vis(document.querySelector('.cad-sidebar .panel.panel-stl')),
    chips: chips ? { shown: vis(chips), ids: [...chips.children].map((c) => c.id) } : null,
    cardBlocks: card ? [...card.querySelectorAll('.layer-card-section-head')].map((h) => h.textContent.replace(/\\s+/g, ' ').trim()) : [],
    stlAddVisible: vis(document.getElementById('stlAdd')), stlBrowseVisible: vis(document.getElementById('stlBrowseSi')), fitVisible: vis(document.getElementById('stlFitOnInsert')),
    stlAddIn: (() => { const e = document.getElementById('stlAdd'); const s = e && e.closest('.layer-card-section'); return s ? s.className : (e && e.closest('.panel') ? e.closest('.panel').className : null); })(),
    stlActiveIn: (() => { const e = document.getElementById('stlActive'); const s = e && e.closest('.layer-card-section'); return s ? s.className : null; })(),
  }; })()`;
async function sidebarShot(file) {
  const box = await js(`(() => { const S = document.querySelector('.cad-sidebar').getBoundingClientRect(); return { x: Math.max(0, S.left), y: Math.max(0, S.top), w: Math.min(innerWidth, S.right) - Math.max(0, S.left), h: Math.min(innerHeight, S.bottom) - Math.max(0, S.top) }; })()`);
  const s = await send('Page.captureScreenshot', { format: 'png', clip: { x: box.x, y: box.y, width: box.w, height: box.h, scale: 1 } });
  writeFileSync(file, Buffer.from(s.data, 'base64'));
}
async function pageShot(file) { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(file, Buffer.from(s.data, 'base64')); }
const scrollTo = (sel, pad = 0) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; let sc = e.parentElement; while (sc && sc !== document.body) { const cs = getComputedStyle(sc); if (/(auto|scroll)/.test(cs.overflowY) && sc.scrollHeight > sc.clientHeight) break; sc = sc.parentElement; } if (!sc || sc === document.body) sc = document.scrollingElement; sc.scrollTop += e.getBoundingClientRect().top - sc.getBoundingClientRect().top - ${pad}; return true; })()`);

const out = {};
const PHONE = { width: 390, height: 844, mobile: true, touch: true };
await fresh(PHONE, 'easy');
await js(`import('./main/easy-view.js').then((m) => m.openEasyTab('layers'))`); await sleep(800);
await js(`import('./main/stl-panel.js').then((m) => { m.openStlAddSheet(); return true; })`); await sleep(2500);
out.rules = await js(`(() => { const b = document.getElementById('stlLibFile'); const hits = []; const walk = (rules, media) => { for (const r of rules) { if (r.cssRules && !r.selectorText) { const m = r.media ? r.media.mediaText : ''; if (!m || matchMedia(m).matches) walk(r.cssRules, m); continue; } if (r.selectorText && r.style && (r.style.minHeight || r.style.height) ) { let ok = false; try { ok = b.matches(r.selectorText); } catch (_) {} if (ok) hits.push([media || '', r.selectorText.slice(0, 160), r.style.minHeight, r.style.height, r.style.getPropertyPriority('min-height')]); } } }; for (const sh of document.styleSheets) { try { walk(sh.cssRules, ''); } catch (_) {} } return hits; })()`);
out.fileBtn = await js(`(() => { const b = document.getElementById('stlLibFile'); if (!b) return null; const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), text: b.textContent.trim(), svg: !!b.querySelector('svg'), coarse: matchMedia('(pointer: coarse)').matches, minH: getComputedStyle(b).minHeight, height: getComputedStyle(b).height, maxH: getComputedStyle(b).maxHeight, close: Math.round(document.querySelector('.stl-lib-close').getBoundingClientRect().height), sheets: [...document.styleSheets].map((s) => (s.href || '').split('/').pop()).filter(Boolean) }; })()`);
await pageShot(path.join(outDir, `${tag}-easy390-add-sheet.png`));
writeFileSync(path.join(outDir, `${tag}-sheet-probe.json`), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
ws.close(); stop(); await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(0);
