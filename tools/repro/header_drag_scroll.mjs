// Fred 2026-12-28 (phone, Easy > Features): "I can't scroll the feature list by dragging on the title headers." A REAL touch
// drag (CDP Input.dispatchTouchEvent: start, moves, end) on each header of the sidebar's Features panel -- the panel title, a
// feature row's head, the pinned Feature head, the pinned Layer head -- at 390x844 with touch emulation: does the sidebar
// scroll? Also each head's computed touch-action / user-select, and a tap still folds / selects.
// Usage: node tools/repro/header_drag_scroll.mjs <outdir> <tag> <easy|full> <bspline-frame-builder root> [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py, so the CSS loads), headless Chrome (never a visible
// window), fresh storage, Math.random seeded. Kills only the server + Chrome it started.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || '.evidence/bricks-regroup'), TAG = process.argv[3] || 'after';
const W = 390, TIER = process.argv[4] || 'easy', SERVE_ROOT = path.resolve(process.argv[5] || path.join(ROOT, 'bspline-frame-builder'));
const HP = process.argv[6] || '18771', CDP = Number(process.argv[7] || 19771);
const H = W < 600 ? 844 : W < 1000 ? 1180 : 900;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
try { await fetch(`http://127.0.0.1:${HP}/`); console.error(`port ${HP} is already in use`); process.exit(2); } catch { /* free */ }
const PROFILE = path.join(os.tmpdir(), `bricks-regroup-${CDP}-${Date.now()}`); // a fresh profile per run (a closing Chrome may still hold the last)
mkdirSync(OUT, { recursive: true }); rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: SERVE_ROOT, stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
// only the PIDs this script started, with their trees (Chrome's renderers hold the profile)
const stop = () => { for (const p of [chrome, server]) { try { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} } };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const phone = W < 600;
const metrics = (h) => send('Emulation.setDeviceMetricsOverride', { width: W, height: h, deviceScaleFactor: 1, mobile: phone });
await metrics(H);
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1000); if (a === await gen() && i > 0) return; } };
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500);
for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
await settle();

const facts = { tag: TAG, tier: TIER, root: SERVE_ROOT, errors, heads: {} };
await ev(`(async()=>{ document.getElementById(${JSON.stringify(TIER === 'easy' ? 'uiTierEasy' : 'uiTierFull')})?.click(); await new Promise(r=>setTimeout(r,700)); return 1; })()`);
await ev(`(async()=>{ const m = await import('/b-spline-gen/html/main/sidebar-tabs.js'); await m.revealSidebarSection('panel-layers'); const s = await import('/b-spline-gen/html/main/layer-stack.js');
  if (!s.stackItems().some((i) => i.type === 'brick')) { await s.addStackFeature('brick'); await new Promise(r=>setTimeout(r,3000)); } return 1; })()`);
for (let k = 0; k < 3 && await ev(`(()=>{ const m=document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; })()`); k++) { await ev(`document.getElementById('editorApply')?.click()`); await sleep(2500); }
await settle();
// the Wall row picked: both card heads exist (the feature head and the layer head)
await ev(`(async()=>{ const s = await import('/b-spline-gen/html/main/layer-stack.js'); const l=(window.svgEditor?._layers||[]).find((x)=>x && x.brickKind==='wall'); await s.selectSidebarRow('bricks', l ? l.id : null); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
const HEADS = {
  listTitle: `document.getElementById('layerStackActions')`, // the green "Features" head (Fred's shot)
  featureRowName: `document.querySelector('#layerStackList > [data-stack-key="bricks"] > .layer-card-head .layer-card-name')`,
  featureRowIcon: `document.querySelector('#layerStackList > [data-stack-key="bricks"] > .layer-card-head .layer-card-icon')`,
  layerRow: `document.querySelector('#layerStackList > [data-stack-key="bricks"] .ed-stack-sub .ed-stack-sub-pick, #layerStackList > [data-stack-key="bricks"] .ed-stack-sub')`,
  cardFeatureHead: `document.getElementById('layerStackCardHead')`,
  cardLayerHead: `document.getElementById('layerStackCardLayerHead')`,
};
const SC = `(e)=>{ let p=e&&e.parentElement; while (p && !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p=p.parentElement; return p; }`;
// the element brought to the viewport's lower middle (room to drag up), its centre returned, with its scroller's top and styles
const place = (expr) => ev(`(()=>{ const e=${expr}; if(!e) return null; const sc=(${SC})(e); if(!sc) return JSON.stringify({ noScroller: true });
  const r0=e.getBoundingClientRect(); sc.scrollTop += r0.top - (innerHeight * 0.72); const r=e.getBoundingClientRect(); const x=r.left + Math.min(r.width/2, 120), y=r.top + r.height/2;
  const at=document.elementFromPoint(x, y); const cs=getComputedStyle(at||e);
  return JSON.stringify({ x, y, top: sc.scrollTop, max: sc.scrollHeight - sc.clientHeight, sticky: getComputedStyle(e).position, at: at ? (at.id || at.className || at.tagName) : null, touchAction: cs.touchAction, userSelect: cs.userSelect || cs.webkitUserSelect }); })()`).then((s) => (s ? JSON.parse(s) : null));
const scrollTopOf = (expr) => ev(`(()=>{ const e=${expr}; const sc=(${SC})(e); return sc ? sc.scrollTop : -1; })()`);
const touch = async (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 })) });
const drag = async (x, y, dy = -220, steps = 14) => {
  await touch('touchStart', [[x, y]]); await sleep(40);
  for (let i = 1; i <= steps; i++) { await touch('touchMove', [[x, y + dy * i / steps]]); await sleep(16); }
  await touch('touchEnd', []); await sleep(700);
};
if (process.env.HDR_DIAG) { facts.diag = await ev(require_diag()); console.log('chain', facts.diag); }
function require_diag() { return readFileSync(process.env.HDR_DIAG, 'utf8'); }
for (const [name, expr] of Object.entries(HEADS)) {
  const p = await place(expr);
  if (!p || p.noScroller) { facts.heads[name] = p || { missing: true }; console.log(name, JSON.stringify(facts.heads[name])); continue; }
  await ev(`window.getSelection()?.removeAllRanges()`);
  const snap = () => ev(`JSON.stringify([['window', scrollX, scrollY], ...[...document.querySelectorAll('*')].filter((n)=>n.scrollTop||n.scrollLeft).map((n)=>[n.id||String(n.className).slice(0,30)||n.tagName, n.scrollLeft, n.scrollTop])])`).then(JSON.parse);
  const s0 = process.env.HDR_DIAG ? await snap() : null;
  if (process.env.HDR_WAIT) await sleep(Number(process.env.HDR_WAIT));
  await drag(p.x, p.y);
  if (s0) { const s1 = await snap(); const k = (a) => a.map((x) => x.join(':')); facts[`moved_${name}`] = k(s1).filter((x) => !k(s0).includes(x)); console.log('moved', name, JSON.stringify(facts[`moved_${name}`]), 'was', JSON.stringify(k(s0))); }
  const after = await scrollTopOf(expr);
  const sel = await ev(`String(window.getSelection() || '')`);
  facts.heads[name] = { ...p, after, scrolled: after - p.top, selectedText: sel, ...(process.env.HDR_DIAG ? { events: await ev('JSON.stringify((window.__log||[]).splice(0))'), muts: await ev('(()=>{ const n=window.__muts; window.__muts=0; return n; })()'), scrollEvents: await ev('(()=>{ const n=window.__scrolls; window.__scrolls=0; return n; })()') } : {}) };
  console.log(name, JSON.stringify(facts.heads[name]));
}
// a tap still works: on a feature row it selects that row; on the card's feature head it folds the block
const tapAt = async (p) => { await touch('touchStart', [[p.x, p.y]]); await sleep(50); await touch('touchEnd', []); await sleep(900); };
await ev(`(()=>{ window.__clicks=[]; document.addEventListener('click', (e)=>window.__clicks.push(e.target.id || String(e.target.className).slice(0,30)), true); return 1; })()`);
{
  const rowExpr = `document.querySelector('#layerStackList > [data-stack-key="bricks"] > .layer-card-head .layer-card-name')`; // (the Wall picked: a tap on the Bricks row picks the feature)
  const p = await place(rowExpr);
  const key = await ev(`(${rowExpr})?.closest('[data-stack-key]')?.dataset.stackKey || ''`);
  if (p && !p.noScroller) await tapAt(p);
  facts.tapRow = { key, layerHeadGone: !(await ev(`!!document.getElementById('layerStackCardLayerHead')`)), selected: await ev(`[...document.querySelectorAll('#layerStackList > [data-stack-key]')].some((c) => c.dataset.stackKey === ${JSON.stringify(key)} && c.classList.contains('is-selected'))`) };
}
{
  await ev(`(async()=>{ const s = await import('/b-spline-gen/html/main/layer-stack.js'); await s.selectSidebarRow('bricks', null); await new Promise(r=>setTimeout(r,1200)); return 1; })()`);
  const p = await place(HEADS.cardFeatureHead);
  const was = await ev(`document.getElementById('layerStackCardHead')?.getAttribute('aria-expanded')`);
  if (p && !p.noScroller) await tapAt(p);
  const now = await ev(`document.getElementById('layerStackCardHead')?.getAttribute('aria-expanded')`);
  facts.tapFeatureHead = { was, now, clicks: await ev(`JSON.stringify(window.__clicks.splice(0))`) };
  if (was !== now) { const q = await place(HEADS.cardFeatureHead); if (q && !q.noScroller) await tapAt(q); }
}
console.log('taps', JSON.stringify({ row: facts.tapRow, head: facts.tapFeatureHead }));
// a long press on a row's name (Fred's cyan highlight): no text selected
{
  const p = await place(`document.querySelector('#layerStackList > [data-stack-key="bricks"] > .layer-card-head .layer-card-name')`);
  await ev(`window.getSelection()?.removeAllRanges()`);
  if (p && !p.noScroller) { await touch('touchStart', [[p.x, p.y]]); await sleep(900); await touch('touchEnd', []); await sleep(1500); }
  facts.longPressSelection = await ev(`String(window.getSelection() || '')`);
  facts.longPressMenu = await ev(`!!document.querySelector('.context-menu-popover')`); // the hold still opens the row's menu (ROW_DRAG)
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(300);
  console.log('long-press selection', JSON.stringify(facts.longPressSelection), 'menu', facts.longPressMenu);
}
await send('Page.captureScreenshot', { format: 'png' }).then((r) => writeFileSync(`${OUT}/${TAG}_hdrdrag_${TIER}.png`, Buffer.from(r.result.data, 'base64')));
writeFileSync(`${OUT}/${TAG}_hdrdrag_${TIER}_facts.json`, JSON.stringify(facts, null, 2));
ws.close(); stop();
process.exit(0);
