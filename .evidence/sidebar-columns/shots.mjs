// Evidence for the sidebar columns (headless Chrome, no window). Usage: node shots.mjs <worktree> <outDir> [only]
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [, , TREE, OUT, ONLY] = process.argv;
const ROOT = path.join(TREE, 'bspline-frame-builder');
mkdirSync(OUT, { recursive: true });
const PORT = 9961, HTTP = 9962;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const profile = mkdtempSync(path.join(os.tmpdir(), 'colshots-'));
const server = spawn('python', [path.join(TREE, 'tools/brick-matrix/serve.py'), String(HTTP)], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore', windowsHide: true });
log('pids chrome', chrome.pid, 'server', server.pid);
let stopped = false;
const stop = () => { if (stopped) return; stopped = true; for (const pid of [chrome.pid, server.pid]) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); };
process.on('exit', stop);

let wsUrl = null;
for (let i = 0; i < 100 && !wsUrl; i++) { await sleep(200); try { wsUrl = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {} }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }); // 'unsaved changes' on leaving
  if (m.method === 'Runtime.exceptionThrown') errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]); });
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) return 'EXC ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text); return r.result?.result?.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.result.data, 'base64')); log('shot', name); };
await send('Page.enable'); await send('Runtime.enable');
const URL = `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html`;

const SEED = (widthPx) => `try { localStorage.clear(); ${widthPx ? `localStorage.setItem('bspline.main.sidebarWidthPx', '${widthPx}');` : ''} } catch (e) {}
  (() => { let a = 0x2f6b9d1; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  (() => { const B = window.__espFakeBoard = { sent: [], socket: null };
    class FakeWS { constructor(url) { this.url = url; B.socket = this; setTimeout(() => this.onopen && this.onopen(), 0); }
      send(d) { if (typeof d !== 'string') return; for (const line of d.split('\\n')) { if (!line) continue; const m = JSON.parse(line); B.sent.push(m.t);
        if (m.t === 'hello') setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, max: 65536 }) }), 0);
        if (m.t === 'ping') setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ t: 'pong', n: m.n }) }), 0); } }
      close() { setTimeout(() => this.onclose && this.onclose(), 0); } }
    window.WebSocket = FakeWS;
    const realFetch = window.fetch;
    window.fetch = (input, init) => (/esp32-lab[.]local/.test(String(input && input.url || input)) ? Promise.resolve(new Response('', { status: 200 })) : realFetch(input, init)); })();`;

let scriptId = null;
async function load(w, h, mobile, widthPx) {
  if (scriptId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId });
  scriptId = (await send('Page.addScriptToEvaluateOnNewDocument', { source: SEED(widthPx) })).result.identifier;
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await js(`!!document.getElementById('viewMode_2d') && !document.getElementById('app-splash-name')?.offsetParent && !!document.querySelector('.sidebar-branch')`).catch(() => false)) break; }
  for (let i = 0; i < 120; i++) { const d = await js(`import('./core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : null))`); if (d !== false) break; await sleep(500); }
  await sleep(2500);
}
const MEASURE = `(() => { const sec = document.querySelector('.cad-sidebar-sections'), sb = document.querySelector('.cad-sidebar');
  const starts = [...sec.querySelectorAll('[data-mc-start]')].map((e) => ({ what: e.className.split(' ').slice(0, 3).join(' '), x: Math.round(e.getBoundingClientRect().left), y: Math.round(e.getBoundingClientRect().top) }));
  const units = [...sec.querySelectorAll('.sidebar-branch-head, .panel')].filter((e) => e.getClientRects().length && !e.closest('.panel-body'));
  const cols = {}; for (const u of units) { const r = u.getBoundingClientRect(); const k = Math.round(r.left / 50) * 50; cols[k] = Math.max(cols[k] || 0, Math.round(r.bottom + sb.scrollTop)); }
  return JSON.stringify({ sidebarW: Math.round(sb.getBoundingClientRect().width), columns: sec.getAttribute('data-mc-columns'), starts, colBottoms: cols,
    view: (() => { const v = document.querySelector('.cad-viewport'); const r = v.getBoundingClientRect(); return v.getClientRects().length ? Math.round(r.width) + 'x' + Math.round(r.height) : 'gone'; })() }); })()`;

const runs = [];
const want = (n) => !ONLY || ONLY.split(',').includes(n);
for (const [W, H] of [[1280, 800], [1920, 1080]]) {
  for (const n of [1, 2, 3, 4]) {
    if (!want(`d${n}`)) continue;
    if (n * 260 > W - 300) continue; // does not fit beside the 3D view
    await load(W, H, false, n === 1 ? null : n * 260);
    const m = await js(MEASURE);
    runs.push([`${W}x${H} ${n} col`, m]); log(`${W}x${H} ${n}:`, m);
    await shot(`desktop_${W}x${H}_${n}col_3d`);
  }
}
// an icon picker open in column 2/3: '+ Add feature' (the Features branch) at 3 columns, 1280x800
if (want('picker')) {
  await load(1280, 800, false, 780);
  const p = await js(`(async () => { const b = document.getElementById('layerStackAddBtn'); if (!b) return 'no button'; b.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 300)); b.click(); await new Promise((r) => setTimeout(r, 600));
    const g = document.getElementById('layerStackAddGrid'); const r = g.getBoundingClientRect(), br = b.getBoundingClientRect();
    const hits = [[r.left + 8, r.top + 8], [r.right - 8, r.top + 8], [r.left + 8, r.bottom - 8], [r.right - 8, r.bottom - 8], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]].map(([x, y]) => g.contains(document.elementFromPoint(x, y)));
    return JSON.stringify({ buttonX: Math.round(br.left), grid: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], display: getComputedStyle(g).display, allCornersHitGrid: hits.every(Boolean), hits, inViewport: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }); })()`);
  runs.push(['picker 3 col', p]); log('picker:', p);
  await shot('desktop_1280x800_3col_picker_open');
}
// a sticky header in a column + fold re-pack
if (want('fold')) {
  await load(1280, 800, false, 780);
  const before = await js(MEASURE);
  const f = await js(`(async () => { const h = document.querySelector('.panel-stock > .panel-header'); h.click(); await new Promise((r) => setTimeout(r, 400)); return 'ok'; })()`);
  const after = await js(MEASURE);
  runs.push(['fold stock: before', before], ['fold stock: after', after]); log('fold', f, before, after);
  await shot('desktop_1280x800_3col_after_fold');
  const s = await js(`(async () => { const sb = document.querySelector('.cad-sidebar'); sb.scrollTop = 300; await new Promise((r) => setTimeout(r, 300)); return sb.scrollTop; })()`);
  log('scrolled', s);
  await shot('desktop_1280x800_3col_scrolled_sticky_heads');
}
// sticky headers inside a column: every section open, the sidebar scrolled
if (want('sticky')) {
  await load(1280, 800, false, 520);
  const r = await js(`(async () => { for (const h of document.querySelectorAll('.cad-sidebar-sections .panel:not(.layer-card) > .panel-header.collapsed')) { if (typeof window.togglePanel === 'function') window.togglePanel(h); else h.click(); }
    await new Promise((r) => setTimeout(r, 1200));
    const sb = document.querySelector('.cad-sidebar'); sb.scrollTop = 500; await new Promise((r) => setTimeout(r, 500));
    const line = sb.getBoundingClientRect().top + parseFloat(getComputedStyle(sb).paddingTop) + parseFloat(sb.style.getPropertyValue('--sticky-head-top') || 0);
    const stuck = [...document.querySelectorAll('.cad-sidebar-sections .panel:not(.panel-sub):not(.layer-card) > .panel-header')].map((h) => { const p = h.parentElement.getBoundingClientRect(), r = h.getBoundingClientRect();
      return p.top < line - 2 && p.bottom > line + r.height + 2 ? { panel: h.parentElement.className.split(' ')[1], headTop: Math.round(r.top), line: Math.round(line), x: Math.round(r.left) } : null; }).filter(Boolean);
    return JSON.stringify({ scrollTop: sb.scrollTop, scrollH: sb.scrollHeight, stuck }); })()`);
  runs.push(['sticky 2 col', r]); log('sticky', r);
  await shot('desktop_1280x800_2col_all_open_scrolled_sticky_heads');
}
// the layer stack's drag across columns (real mouse input): four features, the stack split over two columns
if (want('drag')) {
  await load(1280, 560, false, 520);
  const add = await js(`(async () => { const m = await import('./main/layer-stack.js'); const out = [];
    for (const t of ['height', 'height', 'height', 'height', 'height', 'height', 'height', 'height']) { try { out.push(await m.addStackFeature(t)); } catch (e) { out.push('ERR ' + e.message); } await new Promise((r) => setTimeout(r, 800)); }
    for (const c of document.querySelectorAll('#layerStackList > .layer-card:not(.collapsed) [data-stack-open]')) c.click();
    const T = await import('./main/sidebar-tabs.js'); T.toggleSidebarBranch('board'); T.toggleSidebarBranch('surface'); // folded: the stack is most of the flow
    await new Promise((r) => setTimeout(r, 1500)); return JSON.stringify(out); })()`);
  log('added', add);
  const ROWS = `JSON.stringify([...document.querySelectorAll('#layerStackList > [data-stack-key]')].map((c) => { const r = c.getBoundingClientRect(); return { key: c.dataset.stackKey, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), start: c.hasAttribute('data-mc-start') }; }))`;
  const rows0 = JSON.parse(await js(ROWS));
  log('rows before', JSON.stringify(rows0));
  await shot('desktop_1280x560_2col_stack_before_drag');
  // drag the FIRST feature row of the stack's first column to just before the 2nd row of its second column
  const xs = [...new Set(rows0.map((r) => r.x))];
  const first = rows0.filter((r) => r.x === xs[0] && r.key !== 'thicken'), second = rows0.filter((r) => r.x === (xs[1] ?? xs[0]));
  const src = first[0], dst = second[1] || second[0];
  const mouse = (type, x, y, buttons = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mousePressed' || type === 'mouseReleased' ? 1 : 0 });
  const sx = src.x + 120, sy = src.y + src.h / 2;
  await mouse('mouseMoved', sx, sy, 0); await mouse('mousePressed', sx, sy);
  for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', sx + ((dst.x + 120 - sx) * i) / 12, sy + ((dst.y + dst.h * 0.25 - sy) * i) / 12); await sleep(40); }
  await shot('desktop_1280x560_2col_stack_while_dragging');
  await mouse('mouseReleased', dst.x + 120, dst.y + dst.h * 0.25); await sleep(1500);
  const rows1 = JSON.parse(await js(ROWS));
  const order0 = rows0.map((r) => r.key), order1 = rows1.map((r) => r.key);
  const res = { columns: xs.length, moved: src.key, onto: dst.key, before: order0, after: order1, movedIndex: order1.indexOf(src.key), ontoIndex: order1.indexOf(dst.key) };
  runs.push(['drag across columns', JSON.stringify(res)]); log('drag', JSON.stringify(res));
  await shot('desktop_1280x560_2col_stack_after_drag');
}
// the 3D view out of the layout: ESP 3D preview mode, fake board
if (want('esp')) {
  for (const [W, H] of [[1280, 800], [1920, 1080]]) {
    await load(W, H, false, null);
    const SESSION = `(await import('./main/esp-panel.js')).espPanelSession()`;
    const r = await js(`(async () => { const cb = document.getElementById('espPanelEnabled'); cb.checked = true; cb.dispatchEvent(new Event('change'));
      for (let i = 0; i < 50 && !${SESSION}; i++) await new Promise((r) => setTimeout(r, 100));
      const s = ${SESSION}; s.connectWifi(); for (let i = 0; i < 50 && s.status.state !== 'linked'; i++) await new Promise((r) => setTimeout(r, 100));
      s.setMode('preview'); await new Promise((r) => setTimeout(r, 1500)); document.getElementById('close-settings-btn')?.click();
      return JSON.stringify({ state: s.status.state, attr: document.querySelector('.cad-main-content').getAttribute('data-esp-hidden-in-app') }); })()`);
    await sleep(800);
    const m = await js(MEASURE);
    runs.push([`esp view hidden ${W}x${H}`, r + ' ' + m]); log('esp', W, r, m);
    await shot(`desktop_${W}x${H}_esp_3d_preview_view_hidden_columns`);
  }
}
if (want('phone')) {
  await load(390, 844, true, 780); // a wide saved desktop width: the phone ignores it
  const m = await js(MEASURE);
  runs.push(['phone 390', m]); log('phone', m);
  await shot('phone_390x844_unchanged');
}
writeFileSync(path.join(OUT, `measure${ONLY ? '_' + ONLY.replace(/,/g, '-') : ''}.json`), JSON.stringify({ runs, errors }, null, 1));
log('errors', errors);
ws.close(); stop();
await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(0);
