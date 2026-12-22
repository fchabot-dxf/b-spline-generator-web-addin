// Phone sheet sticky headers (owner 2026-12-22, phone shot of the live site, Lattice tab: "Header is going down before
// the end of panel is actually at top" / "before the top of panel reached the top"): a panel header pinned ~100 px
// below the sheet's top, over its own panel's content. This probe measures every surface the sticky-head rule
// (styles/layout-app.css, main/sticky-heads.js) serves, scrolling each surface's REAL scroller step by step:
//   per surface: the chain from the first sticky header up to <body> (overflow, scrollTop, paddingTop, the
//   --sticky-head-top it sees / has set inline), the STICKY_HEAD_AREAS scrollers and bars found;
//   per step: the scroller's scrollTop, each visible sticky header's rect, its section's rect, the pinned bar's rect,
//   and the line a header should pin at (the bar's bottom when the bar is pinned in that scroller, else the scroller's
//   top edge); a header "pins early" when it sits below its own section's top (it moved down with the scroll).
//   A shot per step: <outDir>/<surface>_<step>.png; all numbers: <outDir>/<surface>.json.
//   node tools/repro/phone_sheet_sticky_heads.mjs [outDir] [httpPort] [cdpPort] [surfaces,comma,separated]
// Surfaces: lattice, brick, vector, sidebar (phone 390 x 844, DPR 3, touch, coarse pointer), desktop-lattice,
// desktop-brick, desktop-vector, desktop-sidebar (1280 x 800). Seeded Math.random, cleared storage, no network.
// Serves bspline-frame-builder/ with tools/brick-matrix/serve.py; Chrome headless + hidden. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(REPO, '.evidence/phone-sheet-sticky-heads'));
const HP = Number(process.argv[3] || 8897), CDP = Number(process.argv[4] || 9497);
const ONLY = (process.argv[5] || 'lattice,brick,vector,sidebar,desktop-lattice,desktop-brick,desktop-vector,desktop-sidebar').split(',');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// never attach to someone else's Chrome / server: both ports must be free before ours start
for (const port of [HP, CDP]) {
  const busy = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (busy) { console.log(`port ${port} is already in use -- pass free ports: [outDir] [httpPort] [cdpPort]`); process.exit(2); }
}
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(REPO, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `phone-sheet-sticky-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });

let wsUrl;
for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  // a board edited by the previous surface asks "Leave site?" on the next load: accept it (else the navigation hangs)
  if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*'] });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  try { localStorage.clear(); sessionStorage.removeItem('bspline.editor.drawerHeightPx'); } catch (e) {}
  let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
})();` });
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;

async function viewport(phone) {
  if (phone) {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }] });
  } else {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
    await send('Emulation.setEmulatedMedia', { features: [] });
  }
}
async function waitApp() {
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await ev(`!!document.getElementById('viewMode_2d') && !document.getElementById('app-splash-name')?.offsetParent`)) break; }
  for (let i = 0; i < 180; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
  await sleep(1500);
}
async function load(phone) { await viewport(phone); await send('Page.navigate', { url: URL }); await waitApp(); }
const click = (elId, wait = 900) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.scrollIntoView({ block: 'nearest' }); b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);

/** The editor on a layer kind's row (as the matrix's pickLayerRow: the stack's row, else '+ Add layer'). */
async function openEditorOn(kind) {
  if (!(await ev(`!!document.getElementById('editorModal') && getComputedStyle(document.getElementById('editorModal')).display !== 'none' && !!window.svgEditor?._sketchLayer`))) await click('viewMode_2d', 2500);
  for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  if (await ev(`!!document.getElementById('editorLayerStack')?.classList.contains('is-folded')`)) {
    const shown = await ev(`([...document.querySelectorAll('#editorLayerStack [data-ed-select]')].find((b) => b.getClientRects().length) || {}).id || ''`);
    if (shown) await click(shown, 500);
  }
  const rowId = await ev(`(() => { const c = document.querySelector('#editorLayerStackList > [data-stack-type="${kind}"]'); const b = c && c.querySelector(':scope > .layer-card-head [data-ed-select]'); return b ? b.id : ''; })()`);
  if (rowId) return click(rowId, 1200);
  const a = await click('editorLayerStackAddBtn', 600); const b = await click(`editorLayerStackAdd_${kind}`, 2500);
  return `add: ${a} / ${b}`;
}

const SELECTOR = '.panel:not(.panel-sub) > .panel-header, .drawer-branch > .drawer-branch-head';
const MEASURE = (rootSel) => `(() => {
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top * 10) / 10, bottom: Math.round(b.bottom * 10) / 10, h: Math.round(b.height * 10) / 10 }; };
  const name = (e) => e ? (e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).slice(0, 3).join('.') : '')) : null;
  const shown = (e) => e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const root = document.querySelector(${JSON.stringify(rootSel)});
  const heads = root ? [...root.querySelectorAll(${JSON.stringify(SELECTOR)})].filter(shown) : [];
  const scrollerOf = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const cs = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(cs.overflowY + ' ' + cs.overflowX)) return p; } return document.scrollingElement; };
  const sc = heads.length ? scrollerOf(heads[0]) : null;
  const chain = [];
  if (heads.length) for (let p = heads[0].parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p);
    chain.push({ el: name(p), overflowY: cs.overflowY, scrollTop: Math.round(p.scrollTop), scrollH: p.scrollHeight, clientH: p.clientHeight, padTop: cs.paddingTop,
      inlineVar: p.style.getPropertyValue('--sticky-head-top') || null, seenVar: cs.getPropertyValue('--sticky-head-top').trim() || null, top: r(p).top });
  }
  // the bar pinned in the real scroller: a sticky .sticky-actions whose nearest scroller is sc
  const bars = sc ? [...sc.querySelectorAll('.sticky-actions')].filter((b) => shown(b) && getComputedStyle(b).position === 'sticky' && scrollerOf(b) === sc) : [];
  const scR = sc ? sc.getBoundingClientRect() : null;
  const scTop = scR ? scR.top + sc.clientTop : 0;
  const bar = bars[0] || null;
  const barR = bar ? bar.getBoundingClientRect() : null;
  // the bar is pinned when it sits at its sticky top inside the scroller
  const line = barR && barR.bottom > scTop ? barR.bottom : scTop;
  const hs = heads.map((h) => { const sec = h.parentElement; const hr = h.getBoundingClientRect(), sr = sec.getBoundingClientRect();
    return { head: name(h), text: (h.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 40), top: Math.round(hr.top * 10) / 10, h: Math.round(hr.height), secTop: Math.round(sr.top * 10) / 10, secBottom: Math.round(sr.bottom * 10) / 10,
      stickyTop: getComputedStyle(h).top, stuck: hr.top - sr.top > 2, early: hr.top - sr.top > 2 && sr.top > line + 2, low: hr.top - sr.top > 2 && hr.top > line + 2 && hr.bottom < sr.bottom - 2, pinOff: Math.round((hr.top - line) * 10) / 10 }; });
  return JSON.stringify({ scroller: name(sc), scTop: Math.round(scTop * 10) / 10, scrollTop: sc ? Math.round(sc.scrollTop) : null, maxScroll: sc ? sc.scrollHeight - sc.clientHeight : null,
    bar: bar ? { el: name(bar), ...r(bar), stickyTop: getComputedStyle(bar).top, parents: (() => { const o = []; for (let p = bar.parentElement; p && p !== sc; p = p.parentElement) o.push({ el: name(p), ...r(p), display: getComputedStyle(p).display }); return o; })(),
      kids: [...bar.children].filter(shown).map((k) => ({ el: name(k), ...r(k) })) } : null, line: Math.round(line * 10) / 10, heads: hs, chain });
})()`;
const SET_SCROLL = (rootSel, y) => `(() => { const root = document.querySelector(${JSON.stringify(rootSel)}); const h = root && [...root.querySelectorAll(${JSON.stringify(SELECTOR)})].find((e) => e.getClientRects().length);
  if (!h) return -1; let p = h.parentElement; for (; p; p = p.parentElement) { const cs = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(cs.overflowY + ' ' + cs.overflowX)) break; }
  p = p || document.scrollingElement; p.scrollTop = ${y}; return p.scrollTop; })()`;

async function shot(file) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  if (r.result?.data) writeFileSync(path.join(OUT, file), Buffer.from(r.result.data, 'base64'));
}

async function scrollPass(surface, rootSel, stepPx = 40, maxSteps = 16) {
  const out = { surface, rootSel, steps: [] };
  const first = JSON.parse(await ev(MEASURE(rootSel)));
  out.chainAtStart = first.chain;
  for (let i = 0; i < maxSteps; i++) {
    await ev(SET_SCROLL(rootSel, i * stepPx)); await sleep(250);
    const m = JSON.parse(await ev(MEASURE(rootSel)));
    delete m.chain;
    out.steps.push(m);
    await shot(`${surface}_${String(i).padStart(2, '0')}.png`);
    const early = m.heads.filter((h) => h.early);
    console.log(`${surface} step ${i}: scrollTop ${m.scrollTop}/${m.maxScroll} line ${m.line} bar ${m.bar ? m.bar.bottom : '-'} | ${m.heads.filter((h) => h.stuck).map((h) => `${h.text.slice(0, 12)} @${h.top} sec ${h.secTop} off ${h.pinOff}${h.early ? ' EARLY' : ''}${h.low ? ' LOW' : ''}`).join('; ')}`);
    if (process.env.BAR_DETAIL && (i === 0 || i === 6) && m.bar) console.log(`${surface} step ${i} bar`, JSON.stringify(m.bar));
    if (m.scrollTop >= m.maxScroll) break;
  }
  out.earlyCount = out.steps.reduce((n, s) => n + s.heads.filter((h) => h.early || h.low).length, 0); // a header pinned before its card reached the line, or below the line
  out.areas = JSON.parse(await ev(`(async () => { const S = await import('/b-spline-gen/html/main/sticky-heads.js');
    return JSON.stringify(S.STICKY_HEAD_AREAS.flatMap((a) => [...document.querySelectorAll(a.scroller)].filter((s) => s.getClientRects().length).map((s) => { const cs = getComputedStyle(s); const b = a.bar ? s.querySelector(a.bar) : null;
      return { scroller: a.scroller, id: s.id, overflowY: cs.overflowY, padTop: cs.paddingTop, inlineVar: s.style.getPropertyValue('--sticky-head-top'), bar: b ? { id: b.id, h: Math.round(b.getBoundingClientRect().height), position: getComputedStyle(b).position, top: getComputedStyle(b).top } : null }; }))); })()`));
  writeFileSync(path.join(OUT, `${surface}.json`), JSON.stringify(out, null, 1));
  console.log(`${surface}: chain`, JSON.stringify(first.chain.slice(0, 6)));
  console.log(`${surface}: areas`, JSON.stringify(out.areas));
  console.log(`${surface}: EARLY/LOW header samples: ${out.earlyCount}`);
  return out;
}

/** Open every folded branch / panel inside root (as a finger does). */
const OPEN_ALL = (rootSel) => `(async () => { const root = document.querySelector(${JSON.stringify(rootSel)}); if (!root) return 0; let n = 0;
  for (let pass = 0; pass < 2; pass++) for (const h of root.querySelectorAll('.drawer-branch:not(.open) > .drawer-branch-head, .panel:not(.panel-sub) > .panel-header.collapsed')) { if (h.getClientRects().length) { h.click(); n++; await new Promise((r) => setTimeout(r, 120)); } }
  await new Promise((r) => setTimeout(r, 400)); return n; })()`;
/** Phone: the editor drawer dragged by its handle (a real pointer drag, as a finger does) to half the screen (the owner's
 *  shot: the sheet's top at ~48% of the screen). Returns the drawer's height after the drag. */
async function dragDrawerHalf() {
  const at = JSON.parse(await ev(`JSON.stringify((() => { const h = document.getElementById('editorDrawerHandle'), d = document.getElementById('editorMobileDrawer');
    if (!h || !h.getClientRects().length) return null; const r = h.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: d.getBoundingClientRect().height }; })())`));
  if (!at) return 'no handle';
  const toY = at.y - (Math.round(844 / 2) - at.size);
  const mv = (type, y, buttons) => send('Input.dispatchMouseEvent', { type, x: at.x, y, button: 'left', buttons, clickCount: 1 });
  await mv('mouseMoved', at.y, 0); await mv('mousePressed', at.y, 1);
  for (let i = 1; i <= 10; i++) { await mv('mouseMoved', at.y + ((toY - at.y) * i) / 10, 1); await sleep(30); }
  await mv('mouseReleased', toY, 0); await sleep(700);
  return ev(`Math.round(document.getElementById('editorMobileDrawer').getBoundingClientRect().height) + 'px, top ' + Math.round(document.getElementById('editorMobileDrawer').getBoundingClientRect().top)`);
}

const SURFACES = {
  lattice: { phone: true, kind: 'lattice', root: '#editorLayersPanel' },
  brick: { phone: true, kind: 'brick', root: '#editorBrickPanel' },
  vector: { phone: true, kind: 'draw', root: '#editorLayersPanel' },
  sidebar: { phone: true, kind: null, root: '.cad-sidebar' },
  'desktop-lattice': { phone: false, kind: 'lattice', root: '#editorLayersPanel' },
  'desktop-brick': { phone: false, kind: 'brick', root: '#editorBrickPanel' },
  'desktop-vector': { phone: false, kind: 'draw', root: '#editorLayersPanel' },
  'desktop-sidebar': { phone: false, kind: null, root: '.cad-sidebar' },
};
const results = {};
let lastPhone = null;
for (const s of ONLY) {
  const S = SURFACES[s]; if (!S) { console.log('unknown surface', s); continue; }
  await load(S.phone); lastPhone = S.phone;
  if (S.kind) {
    console.log(s, 'open:', await openEditorOn(S.kind));
    if (S.kind === 'lattice') console.log(s, 'lattice tool:', await click('toolLattice', 1200));
    if (S.kind === 'brick') console.log(s, 'wall tool:', await click('brickTool_wall', 1500));
    if (S.phone) console.log(s, 'drawer:', await dragDrawerHalf());
  } else {
    console.log(s, 'sidebar tab:', await click('sidebarTab_terrain', 800));
  }
  console.log(s, 'opened folds:', await ev(OPEN_ALL(S.root)));
  results[s] = await scrollPass(s, S.root, S.phone ? 40 : 60);
}
writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ pageErrors, early: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.earlyCount])) }, null, 1));
console.log('page errors', pageErrors.length, pageErrors.slice(0, 5));
console.log('EARLY/LOW per surface', JSON.stringify(Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.earlyCount]))));
process.exit(0);
