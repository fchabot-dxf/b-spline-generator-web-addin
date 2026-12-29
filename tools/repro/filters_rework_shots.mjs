// filters-rework (2026-12-28): Mars Surface, Wind Dunes, Faceted Stone and Mycelial Web were replaced by their approved
// Filter Lab reworks. Evidence: each filter in the REAL app (headless Chrome), texture view ('Flat (no hills)') and the
// default hills view, desktop (1280 x 900) and phone (390 x 844), beside the matching PROTO's lab render.
// Usage: node tools/repro/filters_rework_shots.mjs <outdir> [app port] [root port] [cdp port]
// It starts its own two tools/brick-matrix/serve.py servers (bspline-frame-builder/ for the app, the repo root for the lab
// + the proto copies in .evidence/filters-rework/protos/) and its own headless Chrome, hidden, and stops only those.
// The board: the app DEFAULT (every P key reset to it; so Symmetry is the app's default, Mirror X), 4 x 6 in, no frame. The
// proto is rendered through the lab (lab-core evaluate) on the same board, grid and symmetry. Per case:
//   <filter>_<view>_desktop_app.png / _phone_app.png   the app page as it is
//   <filter>_<view>_sheet_desktop.png / _sheet_phone.png  [app 3D from above | app's built heights, lab shading | proto, lab render]
//   <filter>_phone_edit-filter.png                       the Edit Filter rows at 390 px (EDIT_ONLY=1: only these again)
// report.json: per case the app grid, max |app heights - proto lab heights| (inches) and the page errors; per filter the
// Edit Filter rows' sizes on the phone.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.resolve(process.argv[2]);
const AP = process.argv[3] || '8947', RP = process.argv[4] || '8948', CDP = Number(process.argv[5] || 9647);
const APP = `http://127.0.0.1:${AP}/b-spline-gen/html/bspline_gen_palette.html`;
const LAB = `http://127.0.0.1:${RP}/tools/filter-lab/index.html?mode=simplex&res=4`;
const PROFILE = path.join(os.tmpdir(), `filters-rework-chrome-${CDP}`);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const SERVE = path.join(ROOT, 'tools/brick-matrix/serve.py');
const hidden = { stdio: 'ignore', windowsHide: true };
const kids = [
  spawn('python', [SERVE, AP], { ...hidden, cwd: path.join(ROOT, 'bspline-frame-builder') }),
  spawn('python', [SERVE, RP], { ...hidden, cwd: ROOT }),
  spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
    `--user-data-dir=${PROFILE}`, '--no-first-run', '--window-size=1280,900',
    // two tabs (the app, the lab): the one behind must keep its timers and frames
    '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', 'about:blank'], hidden),
];
console.log('pids (serve app, serve root, chrome)', kids.map((k) => k.pid).join(' '));
const stop = () => { for (const k of kids) { try { k.kill(); } catch { /* gone */ } } };
process.on('exit', stop);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function attach(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pend = new Map(); const errors = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text).split('\n')[0]);
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (e) => {
    const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) { const d = r.result.exceptionDetails.exception?.description?.split('\n')[0]; console.log('EVAL-EXC', d); errors.push('eval: ' + d); }
    return r.result?.result?.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  return { send, ev, errors, ws };
}
let list; for (let i = 0; i < 240 && !list; i++) { try { list = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json(); } catch { await sleep(250); } }
if (!list) { console.log('no DevTools endpoint on port', CDP, 'after 60 s'); stop(); process.exit(1); }
const app = await attach(list.find((t) => t.type === 'page'));
const labTarget = await (await fetch(`http://127.0.0.1:${CDP}/json/new?${encodeURIComponent(LAB)}`, { method: 'PUT' })).json();
const labp = await attach(labTarget);

const grab = async (p, clip) => (await p.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).result.data;
const save = (n, b64) => { writeFileSync(path.join(OUT, `${n}.png`), Buffer.from(b64, 'base64')); console.log('shot', n); };

// ── the app ──────────────────────────────────────────────────────────────────────────────────────────────────────
await app.send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const gen = () => app.ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await app.ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
async function viewport(w, h, mobile) {
  await app.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await app.send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
}
let first = true;
/** Load the app on a board: every P key back to DEFAULT, then `over`; saved and reloaded (built as a restored session). */
async function board(over) {
  if (first) {
    await app.send('Page.navigate', { url: 'about:blank' }); await sleep(400);
    await app.send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${AP}`, storageTypes: 'all' });
    first = false;
  }
  await app.send('Page.bringToFront'); // (the lab tab was opened after it: a tab behind gets no animation frames)
  await app.send('Page.navigate', { url: APP }); await sleep(1500); await booted();
  console.log('app booted');
  await app.ev(`(async()=>{const S=${ST}; for (const k of Object.keys(S.DEFAULT)) { const v=S.DEFAULT[k]; S.P[k] = v && typeof v==='object' ? JSON.parse(JSON.stringify(v)) : v; }
    Object.assign(S.P, ${JSON.stringify(over)}); S.saveLastSession(); (await import('/b-spline-gen/html/main/easy-mode.js')).setUiTier('full'); })()`);
  await app.send('Page.reload'); await sleep(1500); await booted();
  return JSON.parse(await app.ev(`(async()=>{const S=${ST}; const r=S.lastResult; const h=r.baseHeights||r.heights; /* the terrain alone (generateHeightmap), before any stamp layer */ const b=new Uint8Array(h.buffer,h.byteOffset,h.byteLength); let s=''; for(let i=0;i<b.length;i+=8192) s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));
    return JSON.stringify({ nx:r.nx, nz:r.nz, noiseType:S.P.noiseType, seed:S.P.seed, widthIn:S.P.widthIn, heightIn:S.P.heightIn, shapeFlat:S.P.shapeFlat, symmetry:S.P.symmetry,
      notDefault: Object.fromEntries(Object.keys(S.P).filter(k => JSON.stringify(S.P[k]) !== JSON.stringify(S.DEFAULT[k]) && k !== 'editorSvg').map(k => [k, JSON.stringify(S.P[k]).slice(0, 80)])), b64: btoa(s) });})()`));
}
const canvasClip = async () => JSON.parse(await app.ev(`(()=>{const r=window.__preview._canvas.getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,width:r.width,height:r.height});})()`));

// ── the lab page (repo root server): lab-core + the proto copies ─────────────────────────────────────────────────
await sleep(1500);
const PROTO = { mars: ['mars-v2.js', 'marsV2'], dunes: ['dunes-v2.js', 'dunesV2'], faceted: ['faceted-v3.js', 'facetedV3'], mycelium: ['mycelium-v2.js', 'myceliumV2'] };
await labp.ev(`(async()=>{ window.lab = await import('/tools/filter-lab/lab-core.js'); const { PROTOS } = await import('/tools/filter-lab/protos/index.js');
  for (const f of ${JSON.stringify(Object.values(PROTO).map((p) => p[0]))}) PROTOS.push(await import('/.evidence/filters-rework/protos/' + f));
  window.png = (h, nx, nz, w, hh, exag, k) => { const px = lab.shade(h, nx, nz, w, hh, exag); const c = document.createElement('canvas'); c.width = nx; c.height = nz; c.getContext('2d').putImageData(new ImageData(px, nx, nz), 0, 0);
    const o = document.createElement('canvas'); o.width = Math.round(nx * k); o.height = Math.round(nz * k); const g = o.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/png').split(',')[1]; };
  return PROTOS.map((p) => p.id).join(','); })()`);
const EXAG = 2;
/** The proto's lab render on the app's grid + the app's own heights in the same shading + their max difference. */
async function labSide(filter, view, b, tileH) {
  return JSON.parse(await labp.ev(`(async()=>{ const bin = atob(${JSON.stringify(b.b64)}); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const appH = new Float32Array(u.buffer); const nx = ${b.nx}, nz = ${b.nz}, W = ${b.widthIn}, H = ${b.heightIn};
    const r = lab.evaluate({ ...lab.DEFAULT_STATE, mode: 'proto:${PROTO[filter][1]}', view: '${view}', symmetry: '${b.symmetry}', size: [W, H], res: (nx - 1) / W, seed: ${b.seed} });
    let d = -1; if (r.nx === nx && r.nz === nz) { d = 0; for (let k = 0; k < appH.length; k++) d = Math.max(d, Math.abs(appH[k] - r.heights[k])); }
    const k = ${tileH} / nz;
    return JSON.stringify({ labGrid: [r.nx, r.nz], maxAbsDiffIn: d, proto: png(r.heights, r.nx, r.nz, W, H, ${EXAG}, ${tileH} / r.nz), app: png(appH, nx, nz, W, H, ${EXAG}, k) }); })()`));
}
// side by side, labelled, composed in the lab page (a canvas) -> PNG
async function sheet(name, title, tiles) {
  const b64 = await labp.ev(`(async()=>{const tiles=${JSON.stringify(tiles)};
    const imgs=await Promise.all(tiles.map(t=>new Promise(r=>{const i=new Image(); i.onload=()=>r(i); i.src='data:image/png;base64,'+t.b64;})));
    const TH=Math.max(...imgs.map(i=>i.height)), W=imgs.reduce((s,i)=>s+i.width,0)+10*(imgs.length-1)+20, H=TH+78;
    const c=document.createElement('canvas'); c.width=Math.max(W, 640); c.height=H; const g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,H);
    g.fillStyle='#111'; g.font='bold 17px sans-serif'; g.fillText(${JSON.stringify(title)},10,24);
    let x=10; imgs.forEach((im,k)=>{ g.drawImage(im,x,68); g.fillStyle='#333'; g.font='13px sans-serif'; g.fillText(tiles[k].label,x,56,Math.max(im.width,150)); x+=im.width+10; });
    return c.toDataURL('image/png').split(',')[1];})()`);
  save(name, b64);
}

const FILTERS = [['mars', 'Mars Surface'], ['dunes', 'Wind Dunes'], ['faceted', 'Faceted Stone'], ['mycelium', 'Mycelial Web']];
const VIEWS = { texture: { shapeFlat: true, surfaceHeightIn: 0 }, hills: {} };
const report = { exag: EXAG, cases: {}, editFilter: {}, errors: { app: app.errors, lab: labp.errors } };
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const [filter, label] of FILTERS) {
  if (only && !only.includes(filter)) continue;
  for (const [view, extra] of Object.entries(VIEWS)) {
    const over = { widthIn: 4, heightIn: 6, frame: null, noiseType: filter, ...extra };
    for (const [dev, w, h, mobile] of [['desktop', 1280, 900, false], ['phone', 390, 844, true]]) {
      if (process.env.EDIT_ONLY && !(dev === 'phone' && view === 'hills')) continue; // (only the Edit Filter shots again)
      await viewport(w, h, mobile);
      const b = await board(over);
      if (!process.env.EDIT_ONLY) save(`${filter}_${view}_${dev}_app`, await grab(app));
      const clip = await canvasClip();
      await app.ev('window.__preview.animateTo(0, 0)'); await sleep(2500); // straight down
      const top = clip.width > 4 && clip.height > 4 ? await grab(app, clip) : null;
      const tileH = top ? Math.round(clip.height) : 480;
      const side = await labSide(filter, view, b, tileH);
      report.cases[`${filter} ${view} ${dev}`] = { appGrid: [b.nx, b.nz], labGrid: side.labGrid, maxAbsDiffIn: side.maxAbsDiffIn, seed: b.seed, shapeFlat: b.shapeFlat, notDefault: b.notDefault, canvas: [Math.round(clip.width), Math.round(clip.height)] };
      console.log(filter, view, dev, JSON.stringify(report.cases[`${filter} ${view} ${dev}`]));
      const diff = side.maxAbsDiffIn === 0 ? 'heights identical (max diff 0)' : side.maxAbsDiffIn < 0 ? 'grids differ' : `max height diff ${side.maxAbsDiffIn.toExponential(2)} in`;
      if (!process.env.EDIT_ONLY) await sheet(`${filter}_${view}_sheet_${dev}`, `${label} -- ${view} view, ${dev} ${w} px, 4 x 6 in, symmetry ${b.symmetry}, grid ${b.nx} x ${b.nz}: ${diff}`, [
        ...(top ? [{ label: 'APP: 3D view from above', b64: top }] : []),
        { label: `APP: built heights (lab shading x${EXAG})`, b64: side.app },
        { label: `PROTO ${PROTO[filter][0]}: lab render (x${EXAG})`, b64: side.proto },
      ]);
      if (dev === 'phone' && view === 'hills') {
        // the Edit Filter rows at 390 px (a tall page, so every row is in one shot): the sidebar's filter section open, the
        // sub-panel expanded. `restored` = the rows the panel holds after the session restore; then the filter is picked in
        // the dropdown as a user does (a change event), which renders its rows.
        await viewport(390, 2600, true); await sleep(600);
        const rows = await app.ev(`(async()=>{ const m = await import('/b-spline-gen/html/main/sidebar-tabs.js'); m.revealSidebarSection('panel-filter'); await new Promise(r=>setTimeout(r,500));
          const p = document.getElementById('filterTweaksPanel'); const h = p.querySelector('.panel-header'); if (h.classList.contains('collapsed')) window.togglePanel(h);
          const body = document.getElementById('filterTweaksBody'); const sel = document.getElementById('noiseType');
          const restored = { select: sel.value, rows: [...body.children].map(n => n.dataset.tweakKey) };
          sel.value = ${JSON.stringify(filter)}; sel.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise(r=>setTimeout(r,600)); p.scrollIntoView({ block: 'center' }); await new Promise(r=>setTimeout(r,600));
          return JSON.stringify({ coarse: matchMedia('(pointer: coarse)').matches, shown: p.getBoundingClientRect().height > 0, restored, select: sel.value,
            rows: [...body.children].map(n => { const r = n.getBoundingClientRect(); const s = n.querySelector('input[type=range]'), c = n.querySelector('input[type=checkbox]'), lab = n.querySelector('label');
              const t = (s || lab || n).getBoundingClientRect(); return { key: n.dataset.tweakKey, type: n.dataset.tweakType || 'slider', hidden: n.hidden, row: [Math.round(r.width), Math.round(r.height)], target: [Math.round(t.width), Math.round(t.height)], checked: c ? c.checked : undefined }; }) }); })()`);
        report.editFilter[filter] = JSON.parse(rows);
        console.log(filter, 'edit filter', JSON.stringify({ restored: report.editFilter[filter].restored, rows: report.editFilter[filter].rows.map((r) => `${r.key}${r.hidden ? ' (hidden)' : ''} ${r.target.join('x')}`) }));
        save(`${filter}_phone_edit-filter`, await grab(app));
      }
    }
  }
}
writeFileSync(path.join(OUT, process.env.EDIT_ONLY ? 'report-edit-filter.json' : 'report.json'), JSON.stringify(report, null, 1));
console.log('errors', JSON.stringify(report.errors));
app.ws.close(); labp.ws.close();
stop();
process.exit(0);
