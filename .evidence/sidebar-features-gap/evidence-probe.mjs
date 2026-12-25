// probe.mjs <root(bspline-frame-builder dir)> <outDir> <tag> [httpPort] [cdpPort]
// Headless Chrome (windowsHide), measures the sidebar Features stretch at three viewports, screenshots it.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
const WebSocket = createRequire('D:/APPS/b-spline-generator-web-addin/package.json')('ws');

const [root, outDir, tag, httpArg, cdpArg] = process.argv.slice(2);
const HTTP = Number(httpArg || 8743), PORT = Number(cdpArg || 9343);
const SERVE = 'D:/APPS/b-spline-generator-web-addin-wt/sidebar-features-gap/tools/brick-matrix/serve.py';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
mkdirSync(outDir, { recursive: true });
const profile = path.join(os.tmpdir(), `sfg-probe-${PORT}`);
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
const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; };
await send('Page.enable'); await send('Runtime.enable');

const VIEWS = [
  { name: 'ipad-1024x1366', width: 1024, height: 1366, mobile: true, touch: true },
  { name: 'phone-390x844', width: 390, height: 844, mobile: true, touch: true },
  { name: 'desktop-1280x800', width: 1280, height: 800, mobile: false, touch: false },
];
async function waitApp() {
  for (let i = 0; i < 90; i++) { await sleep(1000); if (await js(`!!document.getElementById('viewMode_2d') && !document.getElementById('app-splash-name')?.offsetParent`).catch(() => false)) break; }
  for (let i = 0; i < 180; i++) { const d = await js(`import('./core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : null), () => 'x')`).catch(() => false); if (d === true || d === null) return; await sleep(500); }
}
const MEASURE = `(() => {
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height), mt: cs.marginTop, mb: cs.marginBottom, pt: cs.paddingTop, pb: cs.paddingBottom, minH: cs.minHeight, styleMinH: e.style.minHeight, display: cs.display, hidden: e.hidden }; };
  const pl = document.querySelector('.panel-layers');
  const out = { panelLayers: r(pl), kids: [...pl.children].map((c) => ({ id: c.id || c.className, ...r(c) })) };
  const card = document.getElementById('layerStackCard'); out.cardFirst = r(card && card.firstElementChild);
  out.cardInner = card && card.firstElementChild ? [...card.firstElementChild.children].map((c) => ({ id: c.id || c.className, ...r(c) })) : [];
  const body = document.getElementById('layerStackThickenBody'); out.thickenBodyKids = body ? [...body.children].map((c) => ({ id: c.id || c.className, ...r(c) })) : [];
  out.sculptBot = r(document.querySelector('.panel-sculpt-bot'));
  out.branchHead = r(document.querySelector('[data-branch="layers"] .sidebar-branch-head'));
  out.title = document.getElementById('layerStackTitle')?.textContent + ' ' + document.getElementById('layerStackSummary')?.textContent;
  out.titleBox = r(document.getElementById('layerStackActions'));
  out.pull = r(document.getElementById('btnMainLayersPullFusion'));
  const band = document.querySelector('.panel-band'); out.band = r(band); out.bandHead = r(band && band.querySelector('.panel-header')); out.bandBodyKids = band ? [...band.querySelector('.panel-body').children].slice(0, 3).map((c) => ({ txt: (c.textContent || '').trim().slice(0, 40), ...r(c) })) : [];
  return out; })()`;
const scroller = `(() => { let e = document.querySelector('.panel-layers'); while (e && e !== document.body) { const cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight) return e; e = e.parentElement; } return document.scrollingElement; })()`;
async function shot(file, fromSel, toSel) {
  // scroll so fromSel is at the top of the scroller, then clip from fromSel top to toSel bottom (visible part)
  const box = await js(`(() => { const sc = ${scroller}; const a = document.querySelector(${JSON.stringify(fromSel)}); const sb = sc.getBoundingClientRect(); sc.scrollTop += a.getBoundingClientRect().top - Math.max(0, sb.top) - 4;
    return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => { const A = a.getBoundingClientRect(), B = document.querySelector(${JSON.stringify(toSel)}).getBoundingClientRect(), S = sc.getBoundingClientRect();
      res({ x: Math.max(0, Math.min(A.left, B.left) - 4), y: Math.max(S.top, A.top - 4), w: Math.max(A.width, B.width) + 8, bottom: Math.min(innerHeight, S.bottom, B.bottom + 4) }); }))); })()`);
  const s = await send('Page.captureScreenshot', { format: 'png', clip: { x: box.x, y: box.y, width: box.w, height: Math.max(10, box.bottom - box.y), scale: 1 } });
  writeFileSync(file, Buffer.from(s.data, 'base64'));
}
const tap = async (elId) => {
  const c = await js(`(() => { const e = document.getElementById(${JSON.stringify(elId)}); if (!e) return null; let b0 = e.getBoundingClientRect(); if (b0.top < 60 || b0.bottom > innerHeight - 10) e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + Math.min(30, b.width / 2), y: b.top + b.height / 2 }; })()`);
  if (!c) return false; await sleep(200);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 });
  await sleep(600); return true;
};

const stickyBottom = `(() => { const b = document.querySelector('.cad-sidebar .sticky-actions'); if (!b) return 0; const r = b.getBoundingClientRect(); return getComputedStyle(b).display === 'none' ? 0 : Math.max(0, Math.round(r.bottom)); })()`;
async function clipShot(file, fromSel, toSel) {
  const box = await js(`(() => { const sb = ${stickyBottom}; const A = document.querySelector(${JSON.stringify(fromSel)}).getBoundingClientRect(), B = document.querySelector(${JSON.stringify(toSel)}).getBoundingClientRect(); const S = document.querySelector('.cad-sidebar').getBoundingClientRect();
    return { x: Math.max(0, S.left), y: Math.max(sb, S.top, A.top - 6), w: S.width, bottom: Math.min(innerHeight, S.bottom, B.bottom + 6) }; })()`);
  const s = await send('Page.captureScreenshot', { format: 'png', clip: { x: box.x, y: box.y, width: box.w, height: Math.max(10, box.bottom - box.y), scale: 1 } });
  writeFileSync(file, Buffer.from(s.data, 'base64')); return box;
}
const out = {};
for (const v of VIEWS) {
  await send('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: 1, mobile: v.mobile });
  await send('Emulation.setTouchEmulationEnabled', v.touch ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html` });
  await waitApp(); await js('localStorage.clear(); sessionStorage.clear(); true');
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/b-spline-gen/html/bspline_gen_palette.html` });
  await waitApp(); await sleep(1500);
  const R = out[v.name] = {};
  // Fred's board: one Pixel feature (his "Features 1")
  let n = await js(`document.querySelectorAll('#layerStackList [id^="layerCardName_height"]').length`);
  if (!n) { await js(`import('./main/layer-stack.js').then((m) => m.pickAddType('height'))`); await sleep(2500); }
  R.rows = await js(`[...document.querySelectorAll('#layerStackList [id^="layerCardName_"]')].map((e) => e.id)`);
  const pix = R.rows.find((x) => /height/.test(x));
  await js(`document.getElementById(${JSON.stringify(pix)}).click(); true`); await sleep(1500);
  await js(`(() => { const sc = document.querySelector('.cad-sidebar'); sc.scrollTop = sc.scrollHeight; return true; })()`); await sleep(500);
  await js(`document.getElementById('layerCardName_thicken').click(); true`); await sleep(2500);
  R.m = await js(`(() => { const c = document.getElementById('layerStackCard'), k = c.firstElementChild, p = document.getElementById('btnMainLayersPullFusion'), sc = document.querySelector('.cad-sidebar');
    return { cardBox: Math.round(c.getBoundingClientRect().height), cardContent: Math.round(k.getBoundingClientRect().height), cardMinH: c.style.minHeight, cardBottomToPull: Math.round(p.getBoundingClientRect().top - k.getBoundingClientRect().bottom), room: sc.style.getPropertyValue('--card-hold-room'), inset: (() => { const L = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }; const body = document.getElementById('sidebarBranch_layers'); const bl = body.getBoundingClientRect().left + parseFloat(getComputedStyle(body).paddingLeft);
      const stl = document.querySelector('.panel-stl'), sh = stl.querySelector(':scope > .panel-header'), sb = document.querySelector('.panel-sculpt-bot');
      return { sidebar: L(sc), branchContentLeft: Math.round(bl), pane: L(document.getElementById('layerStackPane')), list: L(document.getElementById('layerStackList')), card: L(k),
        meshPanel: L(stl), meshHeadText: Math.round(sh.getBoundingClientRect().left + parseFloat(getComputedStyle(sh).borderLeftWidth) + parseFloat(getComputedStyle(sh).paddingLeft)), sculptBotPanel: L(sb),
        layersMarginLeft: getComputedStyle(document.querySelector('.panel-layers')).marginLeft }; })(), title: [document.getElementById('layerStackTitle').hidden, document.getElementById('layerStackTitle').textContent, document.getElementById('layerStackSummary').textContent] }; })()`);
  R.shotGap = await clipShot(path.join(outDir, `${tag}-${v.name}-gap.png`), '#layerStackList', '.panel-sculpt-bot');
  // the heading: the FEATURES branch head just under the sticky bar
  await js(`(() => { const sc = document.querySelector('.cad-sidebar'); const h = document.querySelector('[data-branch="layers"] .sidebar-branch-head'); sc.scrollTop += h.getBoundingClientRect().top - ${stickyBottom} - 60; return true; })()`); await sleep(600);
  R.shotHead = await clipShot(path.join(outDir, `${tag}-${v.name}-heading.png`), '[data-branch="layers"] .sidebar-branch-head', '#layerStackCard');
  // the selected Pixel's card under the list (Fred: "PIXEL 1" with its Stamp box, Relief, Strength)
  await js(`document.getElementById(${JSON.stringify(pix)}).click(); true`); await sleep(1500);
  await js(`(() => { const sc = document.querySelector('.cad-sidebar'); const h = document.querySelector('[data-branch="layers"] .sidebar-branch-head'); sc.scrollTop += h.getBoundingClientRect().top - ${stickyBottom} - 10; return true; })()`); await sleep(2000);
  R.card = await js(`(() => { const L = document.getElementById('layerStackList').getBoundingClientRect(), k = document.getElementById('layerStackCard').firstElementChild, K = k.getBoundingClientRect(), h = k.querySelector(':scope > .panel-header'), cs = getComputedStyle(k), hs = getComputedStyle(h);
    const sel = document.querySelector('#layerStackList .is-selected:not(.sub-selected) > .layer-card-head, #layerStackList .ed-stack-sub.is-selected');
    return { listBottom: Math.round(L.bottom), cardTop: Math.round(K.top), gap: Math.round(K.top - L.bottom), list: [Math.round(L.left), Math.round(L.right)], card: [Math.round(K.left), Math.round(K.right)], cardBorder: [cs.borderLeftWidth, cs.borderLeftColor, cs.borderTopWidth], listBorder: getComputedStyle(document.getElementById('layerStackList')).borderLeftColor,
      headBg: hs.backgroundColor, headStripe: hs.borderLeftWidth, headText: h.textContent.trim().slice(0, 30), headTransform: hs.textTransform, selectedRowBg: sel ? getComputedStyle(sel).backgroundColor : null, attached: k.classList.contains('layer-card-attached') }; })()`);
  R.shotCard = await clipShot(path.join(outDir, `${tag}-${v.name}-card.png`), '[data-branch="layers"] .sidebar-branch-head', '#layerStackCard');
  writeFileSync(path.join(outDir, `${tag}-evidence.json`), JSON.stringify(out, null, 1));
}
console.log(JSON.stringify(out, null, 1));
ws.close(); stop(); await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {}
process.exit(0);
