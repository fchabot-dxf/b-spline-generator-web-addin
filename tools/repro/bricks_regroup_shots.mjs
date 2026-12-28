// The Bricks regroup (owner 2026-12-28, the audit's five sections): the main app's Bricks card per row (Wall / Brick frame /
// Strokes / the Bricks row) in Easy and Full, and the editor's Bricks panel for the same rows -- tall shots of the card / the
// panel alone, plus a facts file (each card's sections, their rows, its height).
// Usage: node tools/repro/bricks_regroup_shots.mjs <outdir> <tag> <width> <main|editor> [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py, so the CSS loads), headless Chrome (never a visible
// window), fresh storage, Math.random seeded. Kills only the server + Chrome it started.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || '.evidence/bricks-regroup'), TAG = process.argv[3] || 'after';
const W = Number(process.argv[4] || 390), MODE = process.argv[5] || 'main';
const HP = process.argv[6] || '18761', CDP = Number(process.argv[7] || 19761);
const H = W < 600 ? 844 : W < 1000 ? 1180 : 900;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
try { await fetch(`http://127.0.0.1:${HP}/`); console.error(`port ${HP} is already in use`); process.exit(2); } catch { /* free */ }
const PROFILE = path.join(os.tmpdir(), `bricks-regroup-${CDP}-${Date.now()}`); // a fresh profile per run (a closing Chrome may still hold the last)
mkdirSync(OUT, { recursive: true }); rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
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
const facts = { tag: TAG, width: W, mode: MODE, errors };
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')})?.click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
// the element `sel` shot whole: the viewport grown to hold it (its scrollers too), clipped to its box
const tallShot = async (name, sel) => {
  const box = async () => JSON.parse(await ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; const r=e.getBoundingClientRect(); return JSON.stringify({ x: r.left, y: r.top + scrollY, w: r.width, h: r.height }); })()`));
  let b = await box();
  if (!b) { console.log('MISSING', sel); return null; }
  await metrics(Math.max(H, Math.ceil(b.y + b.h + 40)));
  await sleep(500);
  await ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); for (let p=e; p; p=p.parentElement) { if (p.scrollHeight > p.clientHeight + 2) p.scrollTop = 0; } window.scrollTo(0,0); })()`);
  await sleep(300);
  b = await box();
  // a scroller around it still clips it: grow again by what is hidden
  const hidden = await ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); let worst=0; for (let p=e.parentElement; p; p=p.parentElement) { const s=getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY)) { const pr=p.getBoundingClientRect(), er=e.getBoundingClientRect(); worst=Math.max(worst, er.bottom - pr.bottom); } } return worst; })()`);
  if (hidden > 2) { await metrics(Math.ceil(b.y + b.h + 40 + hidden)); await sleep(500); b = await box(); }
  // the element is (or holds) a scroller itself (the editor's panel): grow the viewport until nothing inside scrolls
  for (let k = 0; k < 4; k++) {
    const inner = await ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); let worst=0; for (const p of [e, ...e.querySelectorAll('*')]) { const s=getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowY) && p.clientHeight > 0) worst=Math.max(worst, p.scrollHeight - p.clientHeight); } return worst; })()`);
    if (!(inner > 2)) break;
    const vh = await ev('innerHeight');
    await metrics(Math.ceil(vh + inner + 20)); await sleep(600); b = await box();
  }
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: Math.max(0, b.x), y: Math.max(0, b.y), width: Math.min(W, b.w), height: b.h, scale: 1 } });
  const f = `${OUT}/${TAG}_${name}.png`;
  writeFileSync(f, Buffer.from(r.result.data, 'base64'));
  console.log('shot', f, Math.round(b.h));
  await metrics(H); await sleep(300);
  return Math.round(b.h);
};
const vis = `const vis=(e)=>!!e && e.getBoundingClientRect().height>0 && getComputedStyle(e).display!=='none';`;
const cardFacts = () => ev(`(()=>{ ${vis} const c=document.getElementById('layerStackCard'); if(!c) return 'null';
  const groups=[...c.querySelectorAll('.layer-card-group')].filter(vis).map(g=>({ id: g.dataset.cardGroup, title: g.querySelector('.layer-card-group-title')?.textContent, folded: g.classList.contains('is-folded'),
    rows: [...g.querySelectorAll('.layer-card-group-body .panel-body > [id], .layer-card-group-rows > [data-card-row-wrap]')].filter(vis).map(r=>r.id || 'card:'+r.dataset.cardRowWrap) }));
  return JSON.stringify({ height: Math.round(c.getBoundingClientRect().height), heads: [...c.querySelectorAll('.layer-card-section-head')].map(h=>h.textContent.trim()), groups,
    loose: [...c.querySelectorAll(':scope .layer-card-body > [data-card-row-wrap]')].filter(vis).map(r=>r.dataset.cardRowWrap), more: document.getElementById('easyMore')?.textContent.trim() || null }); })()`).then((s) => JSON.parse(s));

if (MODE === 'main') {
  const CARD = (kind) => ev(`(async()=>{ const m = await import('/b-spline-gen/html/main/sidebar-tabs.js'); await m.revealSidebarSection('panel-layers');
    const s = await import('/b-spline-gen/html/main/layer-stack.js'); if (!s.stackItems().some((i) => i.type === 'brick')) { await s.addStackFeature('brick'); await new Promise(r=>setTimeout(r,2500)); }
    const l = ${JSON.stringify(kind)} ? (window.svgEditor?._layers || []).find((x) => x && x.brickKind === ${JSON.stringify(kind)}) : null;
    await s.selectSidebarRow('bricks', l ? l.id : null); await new Promise(r=>setTimeout(r,1500)); return l ? l.id : 'bricks'; })()`);
  await CARD(null); await settle();
  for (const t of ['full', 'easy']) {
    await tier(t);
    for (const [name, kind] of [['wall', 'wall'], ['frame', 'frame'], ['strokes', 'brush'], ['bricks', null]]) {
      await CARD(kind); await sleep(600);
      if (t === 'easy') await ev(`(async()=>{ const v = await import('/b-spline-gen/html/main/easy-view.js'); v.openEasySection?.('panel-layers'); await new Promise(r=>setTimeout(r,900)); })()`);
      facts[`${t}_${name}`] = await cardFacts();
      facts[`${t}_${name}`].shotHeight = await tallShot(`main${W}_${t}_${name}`, '#layerStackCard');
    }
  }
} else {
  await tier('full');
  await ev(`document.getElementById('viewMode_2d')?.click()`); await sleep(3000);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await ev(`(async()=>{ document.getElementById('editorLayerStackAddBtn')?.click(); await new Promise(r=>setTimeout(r,600)); document.getElementById('editorLayerStackAdd_brick')?.click(); await new Promise(r=>setTimeout(r,4000)); })()`);
  await settle();
  const rows = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('[id^="edStackRow_bricks__"]')].map(e=>({ id: e.id, t: e.textContent.trim() })))`));
  const rowOf = (word) => (rows.find((r) => r.t.toLowerCase().includes(word.toLowerCase())) || {}).id;
  for (const [name, word] of [['wall', 'Wall'], ['frame', 'frame'], ['strokes', 'Strokes'], ['bricks', null]]) {
    const rid = word ? rowOf(word) : 'edStackRow_bricks';
    await ev(`(async()=>{ document.getElementById(${JSON.stringify(rid)})?.click(); await new Promise(r=>setTimeout(r,1500)); })()`);
    facts[`editor_${name}`] = JSON.parse(await ev(`(()=>{ ${vis} return JSON.stringify({ secs: [...document.querySelectorAll('#editorBrickPanel .brick-sec')].filter(vis).map(s=>({ id: s.id, title: s.querySelector('.panel-header')?.textContent, open: !s.querySelector('.panel-body')?.classList.contains('hidden'),
      rows: [...s.querySelectorAll(':scope > .panel-body > [id]')].filter(vis).map(r=>r.id) })) }); })()`));
    await tallShot(`editor${W}_${name}`, '#editorBrickPanel');
  }
}
writeFileSync(`${OUT}/${TAG}_${MODE}${W}_facts.json`, JSON.stringify(facts, null, 2));
console.log(JSON.stringify(facts, null, 1).slice(0, 4000));
ws.close(); stop();
process.exit(0);
