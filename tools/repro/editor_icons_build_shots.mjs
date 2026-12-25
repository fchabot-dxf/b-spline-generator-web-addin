// Editor icons build (owner 2026-12-24, the approved rows of .evidence/editor-icon-audit-2): BEFORE / AFTER shots of every
// changed place, phone 390x844 (coarse pointer, DPR 3) first, then desktop 1280x800 (DPR 2). Capture only: nothing in the app
// changes. Headless Chrome over CDP on a served copy of the app, the saved full board (.evidence/editor-layer-props/fixtures/full.json),
// reached with real taps. It also lists every .panel-header whose ::before caret is drawn (the shared base.css rule).
//   node tools/repro/editor_icons_build_shots.mjs <servedRepoRoot> <outDir> <tag: before|after> [httpPort] [cdpPort]
// Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const [rootArg, outArg, TAG = 'after', hp, cdp] = process.argv.slice(2);
const ROOT = path.resolve(rootArg || REPO);
const OUT = path.resolve(outArg || path.join(REPO, '.evidence/editor-icons-build'));
const HP = Number(hp || 8981), CDP = Number(cdp || 9581);
const FIXTURE = path.join(REPO, '.evidence/editor-layer-props/fixtures/full.json');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const port of [HP, CDP]) {
  const busy = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (busy) { console.log(`port ${port} is already in use -- pass free ports`); process.exit(2); }
}
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `editor-icons-build-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log(`serving ${ROOT} on ${HP}; server pid ${server.pid}, chrome pid ${chrome.pid}`);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });

let wsUrl;
for (let i = 0; i < 120 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: m.params.type === 'beforeunload' } })); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | ')); return r.result?.result?.value; };
const evj = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls: ['*workers.dev*', '*pages.dev*'] });
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
let _initScript = null;
async function storageOnLoad(entries) {
  if (_initScript) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: _initScript });
  const r = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    try { localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(entries)})) localStorage.setItem(k, v); } catch (e) {}
    let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  })();` });
  _initScript = r.result.identifier;
}
const SIZES = { phone: { w: 390, h: 844, dpr: 3, touch: true }, desktop: { w: 1280, h: 800, dpr: 2, touch: false } };
let SZ = SIZES.phone;
async function viewport(S) {
  SZ = S;
  await send('Emulation.setDeviceMetricsOverride', { width: S.w, height: S.h, deviceScaleFactor: S.dpr, mobile: !!S.touch });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!S.touch, maxTouchPoints: S.touch ? 5 : 1 });
  await send('Emulation.setEmulatedMedia', { features: S.touch
    ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }, { name: 'any-hover', value: 'none' }]
    : [{ name: 'pointer', value: 'fine' }, { name: 'any-pointer', value: 'fine' }, { name: 'hover', value: 'hover' }, { name: 'any-hover', value: 'hover' }] });
}
async function waitApp() {
  for (let i = 0; i < 120; i++) { await sleep(1000); if (await ev(`!!document.getElementById('viewMode_2d') && !document.getElementById('app-splash-name')?.offsetParent`)) break; }
  for (let i = 0; i < 240; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
  await sleep(1500);
}
const ENTRIES = JSON.parse(readFileSync(FIXTURE, 'utf8'));
async function load(S) {
  await ev('(window.__eibStale = 1)');
  await storageOnLoad(ENTRIES); await viewport(S); await send('Page.navigate', { url: URL }); await waitApp();
  if (await ev('window.__eibStale === 1')) throw new Error('the page did not reload');
}
const click = (sel, wait = 700) => ev(`(async()=>{ const b=document.querySelector(${JSON.stringify(sel)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
async function tapAt(at) {
  if (SZ.touch) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
    await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
  }
}
async function realTap(sel, wait = 700) {
  const at = await evj(`JSON.stringify((() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || !e.getClientRects().length) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
  if (!at) { console.log('  tap MISSING', sel); return 'MISSING'; }
  await tapAt(at); await sleep(wait); return 'ok';
}
async function holdAt(at) {
  if (SZ.touch) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] }); await sleep(800); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at }); await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'right', buttons: 2, clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'right', buttons: 0, clickCount: 1 }); }
  await sleep(900);
}
const escapeKey = async () => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(500);
};
const editorOpen = () => ev(`(() => { const m = document.getElementById('svgEditorModal'); return !!m && getComputedStyle(m).display !== 'none'; })()`);
async function openEditor() {
  if (!(await editorOpen())) await click('#viewMode_2d', 2500);
  for (let i = 0; i < 60 && !(await ev(`!!window.svgEditor?._sketchLayer && document.querySelectorAll('#editorLayerStackList [data-ed-select]').length > 0`)); i++) await sleep(500);
  await sleep(1200);
}
async function closeEditor() { if (await editorOpen()) { if ((await click('#viewMode_3d_editor', 2500)) === 'MISSING') await click('#viewMode_3d', 2500); } await sleep(800); }
const ROWS = `JSON.stringify([...document.querySelectorAll('#editorLayerStackList [data-ed-select]')].map((b) => ({ id: b.id, key: b.dataset.edSelect, sub: b.dataset.edSub ?? null,
  type: b.closest('[data-stack-type]')?.dataset.stackType || (b.closest('[data-stack-fixed]') ? 'fixed:' + b.closest('[data-stack-fixed]').dataset.stackFixed : null) })))`;
const ROW_OF = {
  pixelLayer: (rs) => rs.find((r) => r.type === 'height' && r.sub != null),
  vectorLayer: (rs) => rs.find((r) => r.type === 'draw' && r.sub != null),
  lattice: (rs) => rs.find((r) => r.type === 'lattice' && r.sub == null),
  bricks: (rs) => rs.find((r) => r.type === 'brick' && r.sub == null),
};
const folded = () => ev(`!!document.getElementById('editorLayerStack')?.classList.contains('is-folded')`);
async function unfold(wait = 700) { if (!(await folded())) return 'open'; return realTap('#editorLayerStackPathToggle', wait); }
async function fold(wait = 700) { if (await folded()) return 'folded'; return realTap('#editorLayerStackPathToggle', wait); }
async function showSubs(type) {
  const c = await ev(`(() => { const card = document.querySelector('#editorLayerStackList > [data-stack-type="${type}"]'); if (!card || card.classList.contains('subs-open')) return ''; const k = card.querySelector(':scope > .layer-card-head [data-ed-caret]'); if (!k) return ''; k.id = k.id || '__jOpen_${type}'; return k.id; })()`);
  if (c) await realTap('#' + c, 500);
}
async function pick(kind, wait = 1500) {
  await unfold();
  if (kind === 'pixelLayer') await showSubs('height');
  if (kind === 'vectorLayer') await showSubs('draw');
  const r = ROW_OF[kind](await evj(ROWS));
  if (!r) { console.log('  pick: no row', kind); return 'no row'; }
  return realTap('#' + r.id, wait);
}
const scrollLeft0 = (sel) => ev(`(() => { for (const e of document.querySelectorAll(${JSON.stringify(sel)})) { e.scrollLeft = 0; } return 1; })()`);
const q = (s) => `document.querySelector(${JSON.stringify(s)})`;
const nth = (sel, i) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getClientRects().length)[${i}]`;
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length && e.textContent.includes(${JSON.stringify(text)}))`;

async function clipOf(exprs, pad = 2) {
  const r = await evj(`JSON.stringify((() => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const f of [${exprs.map((e) => `() => (${e})`).join(',')}]) { const e = f(); if (!e || !e.getClientRects().length) continue;
    const b = e.getBoundingClientRect(); x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top); x1 = Math.max(x1, b.right); y1 = Math.max(y1, b.bottom); }
    return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null; })())`);
  if (!r) return null;
  const x = Math.max(0, Math.floor(r.x - pad)), y = Math.max(0, Math.floor(r.y - pad));
  return { x, y, width: Math.min(SZ.w, Math.ceil(r.x + r.w + pad)) - x, height: Math.min(SZ.h, Math.ceil(r.y + r.h + pad)) - y };
}
const shots = [];
async function shoot(name, exprs) {
  await sleep(300);
  const clip = exprs ? await clipOf(exprs) : { x: 0, y: 0, width: SZ.w, height: SZ.h };
  if (!clip) { console.log('  NO CLIP', name); shots.push({ name, missing: true }); return; }
  const r = await send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 }, captureBeyondViewport: false });
  const file = path.join(OUT, `${name}-${TAG}.png`);
  writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  shots.push({ name, file: path.relative(REPO, file).replace(/\\/g, '/'), clip });
  console.log('  shot', path.basename(file));
}

// the icons on screen in the changed places (what each wears: a Lucide class, a library name, or its text)
const ICON_OF = `(e) => { if (!e) return null; const s = e.querySelector('svg'); if (!s) return 'text:' + e.textContent.trim().slice(0, 6);
  return s.getAttribute('data-lib-icon') ? 'lib:' + s.getAttribute('data-lib-icon') : (s.getAttribute('class') || '').split(' ').find((c) => c.startsWith('lucide-')) || 'svg'; }`;
const facts = {};
async function iconFacts(key, pairs) {
  facts[key] = await evj(`JSON.stringify((() => { const of = ${ICON_OF}; return { ${pairs.map(([k, e]) => `${JSON.stringify(k)}: of(${e})`).join(', ')} }; })())`);
  console.log('  icons', key, JSON.stringify(facts[key]));
}

// every .panel-header on the page whose ::before caret is drawn (base.css .panel-header::before), with its words
const PANEL_CARETS = `JSON.stringify([...document.querySelectorAll('.panel-header')].map((h) => { const b = getComputedStyle(h, '::before');
  const drawn = b.content !== 'none' && b.display !== 'none' && b.content !== 'normal';
  const p = h.closest('.panel'); return { drawn, content: b.content, mask: (b.maskImage || b.webkitMaskImage || '').slice(0, 60), shown: !!h.getClientRects().length, headH: Math.round(h.getBoundingClientRect().height * 10) / 10, capW: b.width,
    panel: p ? [...p.classList].filter((c) => c !== 'panel').join(' ') : '', where: h.closest('#svgEditorModal') ? 'editor' : 'main', text: h.textContent.replace(/\\s+/g, ' ').trim().slice(0, 50) }; }).filter((x) => x.drawn))`;

async function runPass(sk) {
  const S = SIZES[sk];
  console.log(`== ${sk} (${TAG})`);
  await load(S);
  // the main app first (the editor closed): the sidebar's panels with the shared card caret, the Sculpt panel, the Thicken line
  facts[`${sk}:panelCaretsMain`] = await evj(PANEL_CARETS);
  if (sk === 'phone') {
    await shoot(`${sk}-main-sidebar`, null);
  } else {
    await shoot(`${sk}-main-sidebar`, [q('.cad-sidebar')]);
  }
  // the Sculpt panel, opened (its Smooth tool)
  await ev(`(() => { const p = document.querySelector('.panel-sculpt-top'); if (!p) return 0; const h = p.querySelector(':scope > .panel-header'); if (p.classList.contains('collapsed') || h.classList.contains('collapsed')) h.click(); p.scrollIntoView({ block: 'start' }); return 1; })()`);
  await sleep(800);
  await iconFacts(`${sk}:sculpt`, [['topSmooth', q('#btnToolTopSmooth')], ['botSmooth', q('#btnToolBotSmooth')]]);
  await shoot(`${sk}-sculpt-panel`, [q('.panel-sculpt-top')]);
  // the sidebar list's Thicken line
  await ev(`(() => { const c = [...document.querySelectorAll('.layer-thicken-line')].find((e) => e.getClientRects().length && !e.closest('#svgEditorModal')); if (c) c.scrollIntoView({ block: 'center' }); return !!c; })()`);
  await sleep(500);
  await shoot(`${sk}-sidebar-thicken`, [`[...document.querySelectorAll('.layer-thicken-line')].find((e) => e.getClientRects().length && !e.closest('#svgEditorModal'))`]);

  await openEditor();
  // 1. Vector bar
  await pick('vectorLayer'); await realTap('#toolSelect', 500); await scrollLeft0('#editorToolBarTools, #editorToolBarGroup, #editorToolBarSettings');
  await iconFacts(`${sk}:vector`, [['stripe', q('#toolStripe')], ['line', q('#toolLine')], ['erase', q('#toolErase')], ['pen', q('#toolDraw')]]);
  await shoot(`${sk}-vector-bar`, [q('#editorToolbarTop')]);
  // 2. Pixel bar: the Brush (its modes), then Blur armed (before: the Brush in Smooth mode -- the same action)
  await pick('pixelLayer'); await realTap('[data-height-tool="brush"]', 700); await scrollLeft0('#editorToolBarTools, #editorToolBarGroup, #editorToolBarSettings');
  const px = (t) => q(`[data-height-tool="${t}"]`);
  await iconFacts(`${sk}:pixel`, ['brush', 'eraser', 'blur', 'shapeStamp', 'selectLasso', 'wand', 'eyedropper', 'gradient', 'fill'].map((t) => [t, px(t)]));
  facts[`${sk}:brushModes`] = await evj(`JSON.stringify([...document.querySelectorAll('#editorToolBar [data-height-choice^="mode:"]')].filter((b) => b.getClientRects().length).map((b) => b.getAttribute('data-height-choice')))`);
  console.log('  brush modes', JSON.stringify(facts[`${sk}:brushModes`]));
  await shoot(`${sk}-pixel-bar-brush`, [q('#editorToolbarTop')]);
  if (await ev(`!!document.querySelector('[data-height-tool="blur"]')`)) await realTap('[data-height-tool="blur"]', 700);
  else await realTap('#editorToolBar [data-height-choice="mode:smooth"]', 500);
  await scrollLeft0('#editorToolBarTools, #editorToolBarGroup, #editorToolBarSettings');
  facts[`${sk}:pixelArmed`] = await ev(`import('/b-spline-gen/html/main/height-panel.js').then((m) => m.heightTool() + ':' + m.heightBrush().mode)`);
  await shoot(`${sk}-pixel-bar-blur`, [q('#editorToolbarTop')]);
  await realTap('[data-height-tool="brush"]', 500);
  // 3. Lattice bar + its options popover
  await pick('lattice'); await realTap('#toolLattice', 700); await scrollLeft0('#editorToolBarTools, #editorToolBarGroup, #editorToolBarSettings');
  await iconFacts(`${sk}:lattice`, [['stripe', q('#toolStripe')], ['erase', q('#toolErase')], ['rail', nth('#editorLatticeKindRow > button', 1)], ['tie', nth('#editorLatticeKindRow > button', 2)], ['node', nth('#editorLatticeKindRow > button', 3)]]);
  await shoot(`${sk}-lattice-bar`, [q('#editorToolbarTop')]);
  await realTap('#toolLattice', 900);
  await iconFacts(`${sk}:latticePopover`, [1, 2, 3].map((i) => [['rail', 'tie', 'node'][i - 1], nth('#editorToolOptionsPick .icon-select-grid button', i)]));
  facts[`${sk}:latticePopoverColours`] = await evj(`JSON.stringify([...document.querySelectorAll('#editorToolOptionsPick .icon-select-grid button')].filter((e) => e.getClientRects().length).map((b) => { const s = b.querySelector('svg'); if (!s) return null;
    const n = s.querySelector('line, circle'); return n ? [getComputedStyle(n).stroke, getComputedStyle(n).fill].join(' / ') : null; }))`);
  await shoot(`${sk}-lattice-popover`, [q('#editorToolbarTop'), q('#editorToolOptionsPick .icon-select-grid')]);
  await escapeKey();
  // 4. the layer list's Thicken line
  await pick('vectorLayer'); await unfold();
  await ev(`(() => { const c = [...document.querySelectorAll('#editorLayerStackList .layer-card')].find((e) => e.textContent.includes('Thicken')); if (c) c.scrollIntoView({ block: 'center' }); return !!c; })()`); await sleep(500);
  await iconFacts(`${sk}:thicken`, [['editor', `${byText('#editorLayerStackList .layer-card > .layer-card-head', 'Thicken')}?.querySelector('.layer-card-icon')`]]);
  await shoot(`${sk}-layer-list-thicken`, [q('#editorLayerStack')]);
  // 5. the canvas menu (long-press / right-click on the empty canvas) + the Fit corner
  await click('#toolSelect', 400); await ev(`(window.svgEditor._deselect?.(), 1)`);
  const at = await evj(`JSON.stringify((() => { const r = document.getElementById('editorCanvasContainer').getBoundingClientRect(); return { x: r.left + 30, y: r.top + 120 }; })())`);
  await holdAt(at);
  await iconFacts(`${sk}:canvasMenu`, [['fitView', `${byText('.context-menu-popover .context-menu-row', 'Fit view')}?.querySelector('.context-menu-row-icon')`], ['corner', q('#toolFit')]]);
  await shoot(`${sk}-canvas-menu`, sk === 'phone' ? [q('.context-menu-popover'), q('#toolFit')] : [q('.context-menu-popover')]);
  await shoot(`${sk}-canvas-corner-fit`, [q('#toolFit')]);
  await escapeKey(); await ev(`(document.querySelector('.context-menu-popover')?.remove(), 1)`);
  // 6. a drawer panel's section carets (the Lattice tool's tree: one folded, the others open)
  await pick('lattice'); if (!(await ev(`!!document.querySelector('#toolLattice.active')`))) await realTap('#toolLattice', 800); if (await ev(`!!document.querySelector('#editorToolOptionsPick .icon-select-grid:not([style*="display: none"])')`)) await escapeKey(); await fold();
  const h = await ev(`(() => { const hs = [...document.querySelectorAll('#editorDrawerBody .drawer-branch-head')].filter((e) => e.getClientRects().length); if (!hs[1]) return '';
    hs[1].id = hs[1].id || '__eibHead1'; return hs[1].id; })()`);
  if (h) await realTap('#' + h, 600);
  facts[`${sk}:drawerCarets`] = await evj(`JSON.stringify([...document.querySelectorAll('#editorDrawerBody .drawer-branch-caret')].filter((e) => e.getClientRects().length).map((e) => { const s = e.querySelector('svg'); return s ? (s.getAttribute('class') || '').split(' ').find((c) => c.startsWith('lucide-')) : 'text:' + e.textContent.trim(); }))`);
  console.log('  drawer carets', JSON.stringify(facts[`${sk}:drawerCarets`]));
  await ev(`(() => { const hs = [...document.querySelectorAll('#editorDrawerBody .drawer-branch-head')].filter((e) => e.getClientRects().length); if (hs[0]) hs[0].scrollIntoView({ block: 'start' }); return 1; })()`); await sleep(400);
  await shoot(`${sk}-drawer-carets`, [nth('#editorDrawerBody .drawer-branch-head', 0), nth('#editorDrawerBody .drawer-branch-head', 2)]);
  // the lattice subsections' own chevron (the Shape Lattice tool's Shape / Segments sub-blocks)
  facts[`${sk}:latticeSubChevrons`] = await evj(`JSON.stringify([...document.querySelectorAll('.lattice-section-chevron')].map((e) => { const s = e.querySelector('svg'); return s ? (s.getAttribute('class') || '').split(' ').find((c) => c.startsWith('lucide-')) : 'text:' + e.textContent.trim(); }))`);
  await unfold();
  // the Brick cards' fold caret (.panel-header::before), the Wall tool
  await pick('bricks'); await realTap('#brickTool_brush', 800); await scrollLeft0('#editorToolBarTools, #editorToolBarGroup, #editorToolBarSettings');
  await iconFacts(`${sk}:brick`, ['wall', 'frame', 'brush', 'raisedBrush'].map((t) => [t, q(`#brickTool_${t}`)]));
  await shoot(`${sk}-brick-bar`, [q('#editorToolbarTop')]); // the Brick brushes compose the Pixel brush glyph (editor/brick-tool-icons.js)
  await realTap('#brickTool_wall', 800); await fold();
  await ev(`(() => { const hs = [...document.querySelectorAll('#editorDrawerBody .panel-header')].filter((e) => e.getClientRects().length); if (hs[0]) hs[0].scrollIntoView({ block: 'start' }); return hs.length; })()`); await sleep(500);
  await shoot(`${sk}-brick-cards`, [nth('#editorDrawerBody .panel-header', 0), nth('#editorDrawerBody .panel-header', 1), nth('#editorDrawerBody .panel-header', 2)]);
  facts[`${sk}:panelCaretsEditor`] = await evj(PANEL_CARETS);
  await unfold();
  await closeEditor();
}

for (const sk of ['phone', 'desktop']) await runPass(sk);
writeFileSync(path.join(OUT, `shots-${TAG}.json`), JSON.stringify({ tag: TAG, root: ROOT, shots, facts, pageErrors }, null, 1));
console.log('page errors:', pageErrors.length ? pageErrors : 'none');
process.exit(0);
