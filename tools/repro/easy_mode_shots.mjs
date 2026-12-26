// Easy mode, slices 1 + 2 (2026-12-26): shots of the built app + a per-panel report of the rows Easy shows / hides.
// Usage: node tools/repro/easy_mode_shots.mjs <outdir> [http port] [cdp port]
// Serves bspline-frame-builder/ itself (tools/brick-matrix/serve.py), headless Chrome, fresh storage, Math.random seeded.
// Phone 390x844 (touch) and desktop 1280x800: Easy with Board > Wood frame open, Easy with Texture > Terrain Texture open, then
// Full. The report: each section's visible controls in Easy, its "N more settings" line, the header's fit, the touch targets.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || 'shots/easy-mode'), HP = process.argv[3] || '8987', CDP = Number(process.argv[4] || 9587);
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `easy-mode-shots-${CDP}`);
mkdirSync(OUT, { recursive: true }); rmSync(PROFILE, { recursive: true, force: true }); mkdirSync(PROFILE, { recursive: true });
const server = spawn('python', [path.join(ROOT, 'tools/brick-matrix/serve.py'), HP], { cwd: path.join(ROOT, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore', windowsHide: true });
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
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
await send('Runtime.enable'); await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 60; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0) return; } };
async function load(w, h, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(600);
  await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
  await send('Page.navigate', { url: URL }); await sleep(1500);
  for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  await settle();
}
const V = `await import('/b-spline-gen/html/main/easy-view.js')`;
const M = `await import('/b-spline-gen/html/main/easy-mode.js')`;
const openSection = (k) => ev(`(async()=>{ (${V}).openEasySection(${JSON.stringify(k)}); await new Promise(r=>setTimeout(r,500)); return 1; })()`);
const tier = (t) => ev(`(async()=>{ document.getElementById(${JSON.stringify(t === 'easy' ? 'uiTierEasy' : 'uiTierFull')}).click(); await new Promise(r=>setTimeout(r,700)); return document.body.dataset.uiTier; })()`);
// a frame on the board (the Wood frame sheet then shows its rows): the template select's second option (a real pick)
const pickFrame = () => ev(`(async()=>{ const s=document.getElementById('frameTemplate'); const o=[...s.options].find(o=>/hourglass/i.test(o.textContent)) || s.options[1]; if(!o) return null; s.value=o.value; s.dispatchEvent(new Event('change',{bubbles:true})); await new Promise(r=>setTimeout(r,800)); return o.value; })()`);
const VISIBLE = `(()=>{ const vis=(e)=>e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden';
  const p=document.querySelector('.cad-sidebar .panel[data-easy-open]'); if(!p) return JSON.stringify(null);
  const labels=[...p.querySelectorAll('label, .tweak-row > span')].filter(vis).map(l=>l.textContent.replace(/\\s+/g,' ').trim().slice(0,40)).filter(Boolean);
  const more=document.getElementById('easyMore'); return JSON.stringify({ key:[...p.classList].find(c=>c.startsWith('panel-')&&c!=='panel-body'), labels, more: more && !more.hidden ? more.textContent.trim() : '' }); })()`;
const HEADER = `JSON.stringify((()=>{ const h=document.querySelector('header.cad-navbar'); const r=h.getBoundingClientRect(); const over=[...h.querySelectorAll('button')].filter(b=>b.getClientRects().length).map(b=>({id:b.id, r:b.getBoundingClientRect()})).filter(x=>x.r.right>window.innerWidth+0.5||x.r.left<-0.5).map(x=>x.id);
  const small=[...document.querySelectorAll('#easyView button, #uiTierToggle button, #easyMore button')].filter(b=>b.getClientRects().length).map(b=>({id:b.id||b.className, h:Math.round(b.getBoundingClientRect().height), w:Math.round(b.getBoundingClientRect().width)})).filter(x=>x.h<28||x.w<28);
  const rect=(sel)=>{ const e=document.querySelector(sel); if(!e) return null; const b=e.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width) }; };
  return { headerH: Math.round(r.height), home: rect('[data-fred-home-mount]'), title: rect('.cad-nav-titlebox'), actions: rect('.cad-navbar-actions'), overflow: over, smallTargets: small, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth }; })())`;
const TABS = `JSON.stringify([...document.querySelectorAll('#easyTabs .easy-tab')].map(b=>{ const r=b.getBoundingClientRect(), row=b.querySelector('.easy-tab-icons'), rr=row&&row.getBoundingClientRect();
  return { tab:b.dataset.tab, w:Math.round(r.width), h:Math.round(r.height), icons: row ? row.children.length : 0, rowW: rr ? Math.round(row.scrollWidth) : 0, fits: !!row && row.scrollWidth <= row.clientWidth + 0.5 && rr.right <= r.right + 0.5,
    iconsShown: row ? [...row.children].filter(i=>{ const q=i.getBoundingClientRect(); return q.width>0 && q.right<=r.right+0.5; }).length : 0 }; }))`;
const shotTabs = async (n) => { const b = JSON.parse(await ev(`JSON.stringify((()=>{ const r=document.getElementById('easyView').getBoundingClientRect(); return { x:r.left, y:r.top, width:r.width, height:Math.min(r.height, 150) }; })())`));
  const r = await send('Page.captureScreenshot', { format: 'png', clip: { ...b, scale: 2 } }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(r.result.data, 'base64')); console.log('shot', n); };
const SIDE = `JSON.stringify((()=>{ const r=(s)=>{ const e=document.querySelector(s); if(!e||!e.getClientRects().length) return null; const b=e.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
  return { W: innerWidth, sidebar: r('.cad-main-content > .cad-sidebar'), resizer: r('.cad-main-content > .cad-resizer'), viewport: r('.cad-main-content > .cad-viewport'), cube: r('#previewArea .view-cube'), home: r('#previewArea .view-home'), pill: r('#previewArea .view-mode-toggle'), hud: r('#canvasTotalHeights') }; })())`;
// the brick cards in Easy (coordinator 2026-12-26: each card shows its declared rows; "N more settings - Show" the rest)
const BRICK_REGION = (kind) => ev(`(async()=>{ const m = await import('/b-spline-gen/html/main/sidebar-tabs.js'); await m.revealSidebarSection('panel-layers');
  const s = await import('/b-spline-gen/html/main/layer-stack.js'); if (!s.stackItems().some((i) => i.type === 'brick')) await s.addStackFeature('brick');
  const l = ${JSON.stringify(kind)} ? (window.svgEditor?._layers || []).find((x) => x && x.brickKind === ${JSON.stringify(kind)}) : null;
  await s.selectSidebarRow('bricks', l ? l.id : null); (${V}).openEasySection('panel-layers'); await new Promise(r=>setTimeout(r,1500)); return l ? l.id : 'bricks'; })()`);
const CARD = `JSON.stringify((()=>{ const card=document.getElementById('layerStackCard'); if(!card) return null; const vis=(e)=>e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden';
  const groups=[...card.querySelectorAll('[data-card-group]')].filter(vis).map(g=>g.querySelector('.layer-card-group-title')?.textContent);
  const rows=[...card.querySelectorAll('label.cad-label, .layer-card-group-title, .brick-sec-title-label')].filter(vis).map(l=>l.textContent.trim().replace(/\\s+/g,' ').slice(0,40)).filter(Boolean);
  return { groups, rows, more: document.getElementById('easyMore')?.textContent.trim() || null }; })())`;
const PICKER = (chip) => `JSON.stringify((()=>{ const open=[...document.querySelectorAll('.cad-sidebar .icon-select-grid')].filter((g)=>g.style.display!=='none' && g.getClientRects().length);
  const c=document.getElementById(${JSON.stringify(chip)}), g=c && c.closest('.icon-select')?.querySelector('.icon-select-grid'), r=g && g.style.display!=='none' ? g.getBoundingClientRect() : null;
  return { openGrids: open.length, chip: !!(c && c.getClientRects().length), grid: r && { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), cols: getComputedStyle(g).gridTemplateColumns.split(' ').length }, W: innerWidth, H: innerHeight }; })())`;
const scrollTo = (js) => ev(`(()=>{ const card=document.getElementById('layerStackCard'); let sc=card.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc=sc.parentElement; sc=sc||document.scrollingElement;
  const el=${js}; if (!el) return 0; const v=document.getElementById('easyView').getBoundingClientRect(); sc.scrollTop += el.getBoundingClientRect().top - v.bottom - 8; return 1; })()`);
// a card in Easy: its pickers CLOSED as in Full (owner 2026-12-26), then the picker open (a tap on its chip), then Escape
const shotCard = async (n, chip, out) => {
  for (let k = 0; k < 12; k++) if (!(await ev(`(()=>{ const b=[...document.querySelectorAll('#layerStackCard [data-card-group-toggle][aria-expanded="false"]')].find((x)=>x.getClientRects().length); if(!b) return 0; b.click(); return 1; })()`))) break; else await sleep(350);
  await scrollTo(`document.getElementById('layerStackCard')`); await sleep(400);
  out.closed = JSON.parse(await ev(PICKER(chip)));
  await shot(`${n}_closed`);
  await ev(`(async()=>{ document.getElementById(${JSON.stringify(chip)})?.click(); await new Promise(r=>setTimeout(r,700)); return 1; })()`);
  out.open = JSON.parse(await ev(PICKER(chip)));
  await shot(`${n}_open`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(400);
  out.afterEscape = JSON.parse(await ev(PICKER(chip)));
  if (out.afterEscape.grid) { await ev(`(()=>{ document.body.click(); return 1; })()`); await sleep(300); }
  // the Brick set row (a segmented row: its choices are its buttons, no grid)
  if (await scrollTo(`document.getElementById('brickSharedSet')`)) { await sleep(300); await shot(`${n}_set`); }
};
const report = { errors };
for (const [tag, w, h, mobile] of [['phone', 390, 844, true], ['desktop', 1000, 800, false]]) {
  await load(w, h, mobile);
  report[tag] = { tier: await ev('document.body.dataset.uiTier'), frame: await pickFrame() };
  await settle();
  await tier('easy');
  await openSection('panel-frame'); await sleep(600);
  report[tag].frameSheet = JSON.parse(await ev(VISIBLE));
  report[tag].sideEasy = JSON.parse(await ev(SIDE));
  report[tag].header = JSON.parse(await ev(HEADER));
  await shot(`easy_${tag}_board-frame`);
  report[tag].tabs = JSON.parse(await ev(TABS));
  await shotTabs(`easy_${tag}_tabs`);
  await openSection('panel-filter'); await sleep(600);
  report[tag].textureSheet = JSON.parse(await ev(VISIBLE));
  await shot(`easy_${tag}_texture`);
  report[tag].panels = {};
  for (const k of JSON.parse(await ev(`(async()=>JSON.stringify((${V}).easyTabs(document).flatMap(t=>t.sections)))()`))) {
    await openSection(k); await sleep(250);
    report[tag].panels[k] = JSON.parse(await ev(VISIBLE));
  }
  report[tag].brickCards = {};
  for (const [name, kind, chip] of [['bricks', null, null], ['wall', 'wall', 'brickPatternTrigger'], ['frame', 'frame', 'brickFramePresetTrigger'], ['strokes', 'brush', null]]) {
    report[tag].brickCards[name] = { row: await BRICK_REGION(kind) };
    report[tag].brickCards[name].easy = JSON.parse(await ev(CARD));
    if (chip) await shotCard(`easy_${tag}_card-${name}`, chip, report[tag].brickCards[name]);
    // "Show": the rest of the card (Full's rows) in the sheet, then back
    await ev(`(async()=>{ document.getElementById('easyMoreShow')?.click(); await new Promise(r=>setTimeout(r,600)); return 1; })()`);
    report[tag].brickCards[name].shown = JSON.parse(await ev(CARD));
    await ev(`(async()=>{ document.getElementById('easyMoreShow')?.click(); await new Promise(r=>setTimeout(r,400)); return 1; })()`);
  }
  await openSection('panel-filter'); await tier('full'); await sleep(800);
  report[tag].headerFull = JSON.parse(await ev(HEADER));
  report[tag].sideFull = JSON.parse(await ev(SIDE));
  await shot(`full_${tag}`);
  // the 2D editor open (its side column: on the right, as the main app's since Fred 2026-12-26)
  if (!mobile) {
    await ev(`(async()=>{ document.getElementById('viewMode_2d')?.click(); for (let i=0;i<30 && !window.svgEditor?._sketchLayer;i++) await new Promise(r=>setTimeout(r,1000)); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
    report[tag].editor = JSON.parse(await ev(`JSON.stringify((()=>{ const r=(s)=>{ const e=document.querySelector(s); if(!e||!e.getClientRects().length) return null; const b=e.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right) }; }; return { side: r('#editorDrawerContent'), W: innerWidth }; })())`));
    await shot(`editor_${tag}`);
    await ev(`(async()=>{ (document.getElementById('viewMode_3d_editor') || document.getElementById('viewMode_3d'))?.click(); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  }
}
writeFileSync(`${OUT}/easy-mode-report.json`, JSON.stringify(report, null, 2));
ws.close(); stop();
console.log('done', errors.length, 'page errors');
process.exit(0);
