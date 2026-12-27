// Easy mode, hidden BRICK settings counted + marked changed (2026-12-27): the review's case -- Soften edges 0.05, the Wall's
// Level and the Crumble changed -- read back in the real app on a phone, Easy, with shots of the "N more settings" line.
// Usage: node tools/repro/easy_brick_changed_shots.mjs <outdir> [tag] [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py, so the CSS loads), headless Chrome, fresh storage, Math.random
// seeded; 390 x 844 with touch. Writes <tag>_*.png and <tag>-report.json (each card's hiddenSettings + its "more" line).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || '.evidence/easy-brick-changed'), TAG = process.argv[3] || 'after';
const HP = process.argv[4] || '18731', CDP = Number(process.argv[5] || 19731);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
// a stray server already on the port would serve another checkout (or nothing): refuse to run
try { await fetch(`http://127.0.0.1:${HP}/`); console.error(`port ${HP} is already in use`); process.exit(2); } catch { /* free */ }
const PROFILE = path.join(os.tmpdir(), `easy-brick-changed-${CDP}`);
mkdirSync(OUT, { recursive: true }); rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=390,844', 'about:blank'], { stdio: 'ignore', windowsHide: true });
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
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${TAG}_${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0) return; } };
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500);
for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
await settle();
const V = `await import('/b-spline-gen/html/main/easy-view.js')`;
const M = `await import('/b-spline-gen/html/main/easy-mode.js')`;
// the Bricks row (kind null) or a region row's card, in the Easy sheet of Features
const CARD = (kind) => ev(`(async()=>{ const m = await import('/b-spline-gen/html/main/sidebar-tabs.js'); await m.revealSidebarSection('panel-layers');
  const s = await import('/b-spline-gen/html/main/layer-stack.js'); if (!s.stackItems().some((i) => i.type === 'brick')) await s.addStackFeature('brick');
  const l = ${JSON.stringify(kind)} ? (window.svgEditor?._layers || []).find((x) => x && x.brickKind === ${JSON.stringify(kind)}) : null;
  await s.selectSidebarRow('bricks', l ? l.id : null); (${V}).openEasySection('panel-layers'); await new Promise(r=>setTimeout(r,1500)); return l ? l.id : 'bricks'; })()`);
const READ = () => ev(`(async()=>{ const E = ${M}; const p = document.querySelector('.cad-sidebar .panel-layers'); const h = E.hiddenSettings(p);
  const changedKeys = []; const root = E.panelRoot(p);
  for (const c of E.panelControls(p)) { if (E.tierOf(c, root) !== 'full') continue; const k = E.controlKey(c); if (k && E.controlChanged(c, k) && !changedKeys.includes(k)) changedKeys.push(k); }
  const { P } = ${ST}; const b = P.brickSettings || {};
  return JSON.stringify({ count: h.count, changed: h.changed, keys: h.keys, changedKeys, more: document.getElementById('easyMore')?.textContent.trim() || null,
    brick: { softness: b.softness, suppression: b.suppression, elementLevelIn: b.elementLevelIn } }); })()`);
const showMore = () => ev(`(()=>{ const m=document.getElementById('easyMore'); if(!m||m.hidden) return 0; m.scrollIntoView({block:'end'}); return 1; })()`);
// a typed value (the box's own 'change', as a user's Enter)
const type = (boxId, v) => ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(boxId)}); if(!e) return 'missing'; e.value=${JSON.stringify(String(v))};
  e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,600)); return 'ok'; })()`);
const report = { tag: TAG, errors };
await ev(`(async()=>{ document.getElementById('uiTierEasy').click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
report.row = await CARD(null); await settle();
await CARD(null);
report.bricksDefault = JSON.parse(await READ());
await showMore(); await sleep(300); await shot('bricks_default');
// the review's case: Soften edges 0.05 (the Bricks card's Full row), the Wall's Level, the Crumble (General's Full section)
report.typed = {
  soften: await type('layerCardRowNum_soften_bricks', 0.05),
  crumble: await type('brickSuppression', 0.4),
  wallLevel: await type('brickLevel_wall', 0.0625),
};
await settle();
await CARD(null);
report.bricksChanged = JSON.parse(await READ());
await showMore(); await sleep(300); await shot('bricks_changed');
await CARD('wall'); await sleep(500);
report.wallChanged = JSON.parse(await READ());
await showMore(); await sleep(300); await shot('wall_changed');
for (const [name, kind] of [['frameCard', 'frame'], ['strokesCard', 'brush']]) { await CARD(kind); await sleep(400); report[name] = JSON.parse(await READ()); }
// a row picked while the sheet is open (no new sheet render): the Thicken line's card first, then a real tap on the Bricks row
await ev(`(async()=>{ const s = await import('/b-spline-gen/html/main/layer-stack.js'); await s.selectSidebarRow(s.THICKEN_LINE_KEY);
  (${V}).openEasySection('panel-layers'); await new Promise(r=>setTimeout(r,1200)); return 1; })()`);
report.thickenCard = JSON.parse(await READ());
const at = JSON.parse(await ev(`(()=>{ const h=document.querySelector('#layerStackList [data-stack-key="bricks"] .layer-card-head'); if(!h) return 'null'; h.scrollIntoView({block:'center'});
  const r=h.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width * 0.35, y: r.top + r.height / 2 }); })()`));
if (at) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(1800);
}
report.tappedBricks = { at, ...JSON.parse(await READ()) };
await showMore(); await sleep(300); await shot('bricks_after_row_tap');
writeFileSync(`${OUT}/${TAG}-report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
ws.close(); stop();
process.exit(0);
