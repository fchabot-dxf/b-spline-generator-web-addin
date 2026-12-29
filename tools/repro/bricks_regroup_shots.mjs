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
} else if (MODE === 'editor') {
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

// THE PINNED HEADS' STYLE VARIANTS (advisor 2026-12-28, "adjust the style though"): a mock on the live page -- each variant's
// CSS (+ the small DOM it needs: the kind word as a tag, V3's chip) put on the two pinned heads, a viewport shot, measured
function pageVariant(v, app) {
  const q = (s) => document.querySelector(s);
  const F = app === 'main' ? q('#layerStackCardHead') : q('#brickDrawerTree > .drawer-branch-flat[data-branch="general"] > .drawer-branch-head');
  const L = app === 'main' ? q('#layerStackCardLayerHead') : q('#brickDrawerTree > .drawer-branch-flat.drawer-branch-tinted > .drawer-branch-head');
  if (!F || !L) return JSON.stringify({ err: 'no heads' });
  for (const h of [F, L]) { if (h.dataset.hvOrig == null) h.dataset.hvOrig = h.innerHTML; else h.innerHTML = h.dataset.hvOrig; h.classList.remove('hv-feat', 'hv-layer', 'hv-pinned'); }
  document.getElementById('hvStyle')?.remove();
  const block = app === 'main' ? L.parentElement : L.parentElement;
  const tint = getComputedStyle(block).getPropertyValue('--section-stripe').trim() || getComputedStyle(L).borderLeftColor;
  const words = (h) => { // kind / name / note as spans (the editor's title is one string: split for the mock)
    if (app === 'main') { const k = h.querySelector('.layer-card-section-kind'); if (k) { k.textContent = k.textContent.replace(/\s*·\s*$/, ''); k.classList.add('hv-kind'); }
      h.querySelector('.layer-card-feature-name, .layer-card-detail-name')?.classList.add('hv-name'); h.querySelector('.layer-card-section-sub')?.classList.add('hv-sub'); return; }
    const t = h.querySelector('.drawer-branch-title'); const [kind, ...rest] = t.textContent.split(' · ');
    t.textContent = ''; const k = document.createElement('span'); k.className = 'hv-kind'; k.textContent = kind; const n = document.createElement('span'); n.className = 'hv-name'; n.textContent = rest.join(' · ');
    t.replaceWith(k, n); h.querySelector('.drawer-branch-summary')?.classList.add('hv-sub');
  };
  if (v === 0) return JSON.stringify(measure());
  words(F); words(L);
  F.classList.add('hv-feat'); L.classList.add('hv-layer');
  F.style.setProperty('--hv-tint', tint); L.style.setProperty('--hv-tint', tint);
  const probe = document.createElement('span'); probe.style.color = tint; document.body.appendChild(probe);
  const rgb = (getComputedStyle(probe).color.match(/\d+(\.\d+)?/g) || []).map(Number); probe.remove();
  const dark = rgb.length >= 3 && (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) < 160;
  L.style.setProperty('--hv-on', dark ? '#fff' : '#1f2328');
  const pinned = L.getBoundingClientRect().top <= F.getBoundingClientRect().bottom + 1 && block.getBoundingClientRect().top < L.getBoundingClientRect().top - 1;
  if (pinned) L.classList.add('hv-pinned');
  if (v === 3) { // the layer head's words in a rounded tinted chip, with the layer's icon
    const chip = document.createElement('span'); chip.className = 'hv-chip';
    const icon = L.querySelector('.layer-card-section-icon') || (() => { const row = [...document.querySelectorAll('[id^="edStackRow_bricks__"]')].find((r) => /wall/i.test(r.textContent)); const c = row && row.querySelector('svg, img, .layer-chip, [class*="chip"]'); return c ? c.cloneNode(true) : null; })();
    if (icon) { icon.classList.add('hv-icon'); chip.appendChild(icon); }
    for (const c of [...L.querySelectorAll('.hv-kind, .hv-name')]) chip.appendChild(c);
    const chev = L.querySelector(':scope > .drawer-branch-caret, :scope > [class*="chevron"]'); if (chev) chev.after(chip); else L.insertBefore(chip, L.firstChild);
  }
  const base = `
  .hv-feat, .hv-layer { display: flex !important; align-items: center !important; flex-wrap: nowrap !important; gap: 8px !important; box-sizing: border-box !important; min-height: 30px !important; height: 30px !important;
    padding-top: 0 !important; padding-bottom: 0 !important; margin: 0 !important; border-radius: 0 !important; overflow: hidden; }
  .hv-feat .hv-name, .hv-layer .hv-name { font-size: 14px !important; font-weight: 700 !important; flex: 0 0 auto !important; max-width: none !important; overflow: visible !important; text-overflow: clip !important; white-space: nowrap; }
  .hv-sub { flex: 1 1 0 !important; min-width: 0 !important; font-size: 11px !important; white-space: nowrap; overflow: hidden; text-overflow: clip !important; text-align: right; }
  .hv-feat .layer-card-section-icon, .hv-feat > svg:not(.hv-icon) { display: none !important; }
  .hv-feat > .drawer-branch-chevron, .hv-layer > .drawer-branch-chevron, .hv-feat > .panel-chevron { flex: 0 0 auto; }`;
  const V = [null, `
  .hv-feat { background: #e9ebef !important; color: #1f2328 !important; border: 0 !important; border-bottom: 1px solid #d5d9df !important; padding-left: 12px !important; padding-right: 12px !important; }
  .hv-layer { background: var(--hv-tint) !important; color: var(--hv-on) !important; border: 0 !important; padding-left: 12px !important; padding-right: 12px !important; }
  .hv-layer * { color: inherit !important; }
  .hv-kind { font-size: 10px !important; font-weight: 700 !important; text-transform: uppercase; letter-spacing: .08em; padding: 2px 6px; border-radius: 4px; background: rgba(0,0,0,.08); opacity: 1 !important; flex: 0 0 auto; }
  .hv-layer .hv-kind { background: rgba(255,255,255,.22); }
  .hv-sub { opacity: .75; }
  .hv-layer.hv-pinned { box-shadow: 0 4px 8px -3px rgba(0,0,0,.35); }`, `
  .hv-feat, .hv-layer { background: #fff !important; color: #1f2328 !important; border: 0 !important; padding-right: 12px !important; }
  .hv-feat { border-left: 4px solid #9ca3af !important; padding-left: 10px !important; }
  .hv-layer { border-left: 4px solid var(--hv-tint) !important; padding-left: 22px !important; border-top: 1px solid #e5e7eb !important; }
  .hv-layer.hv-pinned { border-bottom: 1px solid #e5e7eb !important; }
  .hv-kind { font-size: 11px !important; font-weight: 500 !important; color: #6b7280 !important; opacity: 1 !important; flex: 0 0 auto; }
  .hv-sub { color: #6b7280 !important; }`, `
  .hv-feat { background: #fff !important; color: #1f2328 !important; border: 0 !important; padding-left: 12px !important; padding-right: 12px !important; }
  .hv-feat .hv-kind { font-size: 11px !important; color: #6b7280 !important; opacity: 1 !important; flex: 0 0 auto; }
  .hv-layer { background: #fff !important; border: 0 !important; padding-left: 20px !important; padding-right: 12px !important; height: 34px !important; min-height: 34px !important; border-bottom: 1px solid #eef0f2 !important; }
  .hv-chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 12px 0 8px; border-radius: 14px; background: color-mix(in srgb, var(--hv-tint) 22%, #fff); border: 1px solid color-mix(in srgb, var(--hv-tint) 55%, #fff); color: #1f2328; flex: 0 0 auto; }
  .hv-chip::before { content: '↳'; color: #9ca3af; margin-right: 2px; }
  .hv-chip .hv-icon { display: inline-flex !important; width: 18px; height: 18px; }
  .hv-chip .hv-icon :is(svg, img) { width: 18px; height: 18px; }
  .hv-chip .hv-kind { font-size: 11px !important; color: #4b5563 !important; opacity: 1 !important; }
  .hv-layer .hv-sub { color: #6b7280 !important; }
  .hv-layer.hv-pinned { box-shadow: 0 3px 6px -3px rgba(0,0,0,.25); }`][v];
  const st = document.createElement('style'); st.id = 'hvStyle'; st.textContent = base + V; document.head.appendChild(st);
  // the layer head pins under the feature head: its offset re-read (both heads changed height)
  const fh = Math.round(F.getBoundingClientRect().height);
  if (app === 'main') F.closest('.layer-card-stacked')?.style.setProperty('--card-feature-head-h', fh + 'px');
  else document.getElementById('brickDrawerTree')?.style.setProperty('--brick-feature-head-h', fh + 'px');
  return JSON.stringify(measure());
  function measure() {
    const r = (e) => e.getBoundingClientRect();
    let sc = F.parentElement; while (sc && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
    const bar = sc ? parseFloat(getComputedStyle(sc).getPropertyValue('--sticky-head-top')) || 0 : 0;
    const nameOf = (h) => h.querySelector('.hv-name, .layer-card-feature-name, .layer-card-detail-name, .drawer-branch-title');
    const fs = (h) => parseFloat(getComputedStyle(nameOf(h)).fontSize);
    const cut = (h) => { const n = nameOf(h); return n.scrollWidth > n.clientWidth + 1; };
    return { v, featureH: Math.round(r(F).height), layerH: Math.round(r(L).height), featureTop: Math.round(r(F).top), layerTop: Math.round(r(L).top), bar: Math.round(bar),
      pinnedTotal: Math.round(bar + r(F).height + r(L).height), pctOf844: +((bar + r(F).height + r(L).height) / 844 * 100).toFixed(1),
      nameFont: [fs(F), fs(L)], nameCut: [cut(F), cut(L)], tint };
  }
}
const variants = async (app, base, view) => {
  facts.variants = facts.variants || {};
  for (const v of [0, 1, 2, 3]) {
    const m = JSON.parse(await ev(`(${pageVariant.toString()})(${v}, ${JSON.stringify(app)})`));
    await sleep(400);
    facts.variants[`${app}_V${v}`] = m; console.log(app, 'V' + v, JSON.stringify(m));
    await view(`${base}_hv${v}`);
  }
};

const HSTYLE = MODE.startsWith('h') || MODE.startsWith('eh'); // hstyle / ehstyle: the pinned heads' style variants (Wall only)
const SCROLLMODE = MODE === 'scroll' || MODE === 'hstyle' ? 'scroll' : MODE === 'escroll' || MODE === 'ehstyle' ? 'escroll' : null;
if (SCROLLMODE) {
  // the pinned heads (owner 2026-12-28): viewport shots right after a layer row is picked, then mid-scroll -- the Wall, a Vector
  // inner layer, a Lattice kind layer (each added when the board has none)
  const view = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${OUT}/${TAG}_${name}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
  const scrollBy = (sel, px) => ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); let p=e; while (p && !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p=p.parentElement; if (p) p.scrollTop += ${px}; return p ? p.scrollTop : -1; })()`);
  const heads = (sel) => ev(`(()=>{ return JSON.stringify([...document.querySelectorAll(${JSON.stringify(sel)})].filter(h=>h.getBoundingClientRect().height>0).map(h=>{ const r=h.getBoundingClientRect(); return { t: h.textContent.trim().slice(0,40), top: Math.round(r.top), h: Math.round(r.height) }; }).filter(x=>x.top>=0 && x.top<innerHeight).slice(0,6)); })()`);
  await tier('full');
  const ensure = (type) => ev(`(async()=>{ const s = await import('/b-spline-gen/html/main/layer-stack.js'); if (!s.stackItems().some((i) => i.type === ${JSON.stringify(type)})) { await s.addStackFeature(${JSON.stringify(type)}); await new Promise(r=>setTimeout(r,3000)); }
    return JSON.stringify(s.stackItems().filter(i=>i.type===${JSON.stringify(type)}).map(i=>({ key: i.key, type: i.type }))); })()`);
  for (const t of ['brick', 'draw', 'lattice']) console.log(t, await ensure(t));
  await settle();
  // adding a Vector / Lattice opens the 2D editor: back to the main app for its shots (Apply keeps what was added)
  if (SCROLLMODE === 'scroll') { for (let k = 0; k < 3 && await ev(`(()=>{ const m=document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; })()`); k++) { await ev(`document.getElementById('editorApply')?.click()`); await sleep(2500); } await settle(); }
  // a feature's first inner layer row: the key + sub the stack lists (stackListRows)
  const subOf = (type, word) => ev(`(async()=>{ const s = await import('/b-spline-gen/html/main/layer-stack.js'); const rows = s.stackListRows(); const items = s.stackItems();
    const keys = new Set(items.filter(i=>i.type===${JSON.stringify(type)}).map(i=>i.key)); const hit = rows.filter(r=>r.sub!=null && [...keys].some(k=>r.key===k || r.key.startsWith(k)));
    const r = hit.find(x=>!${JSON.stringify(word)} || x.label.toLowerCase().includes(${JSON.stringify(word || '')}.toLowerCase())) || hit[0]; return JSON.stringify(r || null); })()`).then(JSON.parse);
  const picks = [['wall', 'brick', 'wall'], ['vector', 'draw', null], ['lattice', 'lattice', null]];
  if (SCROLLMODE === 'scroll') {
    await ev(`(async()=>{ const m = await import('/b-spline-gen/html/main/sidebar-tabs.js'); await m.revealSidebarSection('panel-layers'); })()`);
    for (const [name, type, word] of (HSTYLE ? picks.slice(0, 1) : picks)) {
      const r = await subOf(type, word);
      console.log(name, JSON.stringify(r));
      if (!r) continue;
      await ev(`(async()=>{ const s = await import('/b-spline-gen/html/main/layer-stack.js'); await s.selectSidebarRow(${JSON.stringify(r.key)}, ${JSON.stringify(r.sub)}); await new Promise(r=>setTimeout(r,1500)); })()`);
      facts[`${name}_picked`] = JSON.parse(await heads('#layerStackCard .layer-card-section-head'));
      await view(`main${W}_${name}_picked`);
      await scrollBy('#layerStackCard', 420); await sleep(500);
      facts[`${name}_mid`] = JSON.parse(await heads('#layerStackCard .layer-card-section-head'));
      await view(`main${W}_${name}_midscroll`);
      if (HSTYLE) { await scrollBy('#layerStackCard', 260); await sleep(500); await variants('main', `main${W}_${name}`, view); continue; }
      // the pinned feature head tapped: back up to the feature block
      await ev(`document.getElementById('layerStackCardHead')?.click()`); await sleep(600);
      facts[`${name}_headTap`] = JSON.parse(await heads('#layerStackCard .layer-card-section-head'));
      await view(`main${W}_${name}_headtap`);
    }
  } else {
    await ev(`document.getElementById('viewMode_2d')?.click()`); await sleep(3000);
    for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
    await settle();
    const rows = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('[id^="edStackRow_bricks__"]')].map(e=>({ id: e.id, t: e.textContent.trim() })))`));
    const rid = (rows.find((r) => r.t.toLowerCase().includes('wall')) || {}).id;
    await ev(`(async()=>{ document.getElementById(${JSON.stringify(rid)})?.click(); await new Promise(r=>setTimeout(r,1800)); })()`);
    facts.editor_wall_picked = JSON.parse(await heads('#editorBrickPanel .drawer-branch-head, #editorBrickPanel .brick-sec > .panel-header'));
    await view(`editor${W}_wall_picked`);
    await scrollBy('#brickDrawerTree', 300); await sleep(500);
    facts.editor_wall_mid = JSON.parse(await heads('#editorBrickPanel .drawer-branch-head, #editorBrickPanel .brick-sec > .panel-header'));
    await view(`editor${W}_wall_midscroll`);
    if (HSTYLE) { await scrollBy('#brickDrawerTree', 200); await sleep(500); await variants('editor', `editor${W}_wall`, view); }
  }
}
writeFileSync(`${OUT}/${TAG}_${MODE}${W}_facts.json`, JSON.stringify(facts, null, 2));
console.log(JSON.stringify(facts, null, 1).slice(0, 4000));
ws.close(); stop();
process.exit(0);
