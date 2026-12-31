// PLOT PEN SETTINGS shots (Fred 2026-12-30, "B: full settings inside bspline") -- evidence only: a Plot's pen settings in the real
// app (headless): the sidebar card's pen section (colour, width, Show pen width, Shapes from, Outline, Fill), the Style and Pattern
// pickers opened by a real tap on their chip, Dashed + Hatch picked, a new pen filling the first pen's shapes, the 3D view, the
// editor's Plot tab with the same block, and a REAL corner drag resizing the Plot (its fills made again at the new size).
// Usage: node .evidence/relief-plot/pen-settings/shots.mjs <outdir> <http port> <cdp port> [phone|desktop] <plot svg path>
//   serve bspline-frame-builder/ first: python tools/brick-matrix/serve.py <http port>. Headless Chrome (windowsHide), Math.random seeded.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const OUT = path.resolve(process.argv[2]), HP = process.argv[3] || '8971', CDP = Number(process.argv[4] || 9571);
const MODE = process.argv[5] || 'phone';
const [VW, VH, DPR, MOBILE] = MODE === 'desktop' ? [1400, 900, 1, false] : [390, 844, 2, true];
const BW = 7, BH = 9;
const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const PROFILE = path.join(os.tmpdir(), `relief-plot-pens-chrome-${CDP}`);
const PLOT = path.resolve(process.argv[6]);
mkdirSync(OUT, { recursive: true }); mkdirSync(PROFILE, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', `--window-size=${VW + 100},${VH + 100}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('chrome pid', chrome.pid);
process.on('exit', () => { try { chrome.kill(); } catch {} });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let wsUrl; for (let i = 0; i < 160 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find(t => t.type === 'page')?.webSocketDebuggerUrl; } catch {} if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Page.javascriptDialogOpening') { ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } })); } else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails.exception?.description?.split('\n')[0]; errors.push(d); console.log('EXC', d); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { const d = r.result.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' | '); console.log('EVAL-EXC', d); errors.push(d); } return r.result?.result?.value; };
const shot = async (n, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); const f = `${OUT}/${n}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.setInterceptFileChooserDialog', { enabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let s=12345;Math.random=()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})()` });
await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: DPR, mobile: MOBILE });
if (MOBILE) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
const PC = `await import('/b-spline-gen/html/main/plot-controller.js')`;
const gen = () => ev(`(async()=>(${ST}).lastResultGeneration)()`);
const settle = async () => { for (let i = 0; i < 90; i++) { const a = await gen(); await sleep(1200); if (a === await gen() && i > 0 && a > 0) return; } };
const booted = async () => { for (let i = 0; i < 80 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500); await settle(); };
const clickEl = async (elId, wait = 1200) => { const r = await ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('click', elId, r); return r; };
const setValue = async (elId, v, event = 'change', wait = 800) => { const r = await ev(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event(${JSON.stringify(event)})); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`); console.log('set', elId, v, r); return r; };
const canvasRect = `(()=>{ const c=[...document.querySelectorAll('canvas')].map((c)=>c.getBoundingClientRect()).sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return JSON.stringify({x:Math.max(0,c.x),y:Math.max(0,c.y),width:Math.min(c.width,${VW}),height:Math.min(c.height,${VH})}); })()`;
const rectOf = async (sel, scroll = true) => JSON.parse(await ev(`(()=>{ const p=document.querySelector(${JSON.stringify(sel)}); if (!p) return 'null'; ${scroll ? "p.scrollIntoView({block:'start'});" : ''} const r=p.getBoundingClientRect(); return JSON.stringify({x:Math.max(0,r.x),y:Math.max(0,r.y),width:Math.min(r.width,${VW}),height:Math.max(1,Math.min(r.height,${VH}-Math.max(0,r.y)))}); })()`));
const plots = async () => JSON.parse(await ev(`(async()=>{ const { P } = ${ST}; return JSON.stringify((P.plotLayers||[]).map((r)=>({ id: r.id, scale: r.scale, pens: r.pens.map((p)=>({ id: p.id, name: p.name, colour: p.colour, widthMm: p.widthMm, lines: p.lines.length, showWidth: p.showWidth, outline: p.outline, fill: p.fill, shapesFrom: p.shapesFrom })) }))); })()`));
// a REAL tap / click at a point (CDP input): touch on the phone, the mouse on the desktop
const tapAt = async (x, y) => {
  if (MOBILE) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); }
  await sleep(700);
};
const centreOf = async (sel) => JSON.parse(await ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'null'; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return JSON.stringify([r.x+r.width/2, r.y+r.height/2]); })()`));
const tap = async (sel) => { const c = await centreOf(sel); console.log('tap', sel, c); if (c) await tapAt(c[0], c[1]); return !!c; };
// the block's controls and their sizes (touch targets >= 28 px on a coarse pointer)
const panelFacts = async (root) => JSON.parse(await ev(`(()=>{ const h=document.querySelector(${JSON.stringify(root)}); if(!h) return 'null';
  const sz=(e)=>{ const r=e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
  return JSON.stringify({ inside: h.parentElement && h.parentElement.closest('[id]') ? h.parentElement.closest('[id]').id : null, title: h.querySelector('[data-plot-pen-title]')?.textContent,
    groups: [...h.querySelectorAll('[data-plot-pen-group]')].map((g)=>g.dataset.plotPenGroup),
    rows: [...h.querySelectorAll('[data-plot-pen-row]')].map((r)=>r.dataset.plotPenRow),
    active: [...h.querySelectorAll('.relief-toggle-btn.active')].map((b)=>b.dataset.plotPenChoice),
    chips: [...h.querySelectorAll('.icon-select-button')].map((b)=>[b.id, sz(b)]),
    help: [...h.querySelectorAll('[data-control-help]')].slice(0,1).map((e)=>sz(e)),
    smallest: [...h.querySelectorAll('button, input')].filter((e)=>e.offsetParent && !e.hasAttribute('data-control-help')).map((e)=>[e.id||e.dataset.plotPenChoice||e.type, sz(e)]).sort((a,b)=>Math.min(...a[1])-Math.min(...b[1])).slice(0,4) }); })()`));

// ── the board: 7 x 9, the default relief ─────────────────────────────────────────────────────────────────────────────────
await send('Page.navigate', { url: 'about:blank' }); await sleep(500);
await send('Storage.clearDataForOrigin', { origin: `http://127.0.0.1:${HP}`, storageTypes: 'all' });
await send('Page.navigate', { url: URL }); await sleep(1500); await booted();
await clickEl('uiTierFull', 700);
await setValue('widthIn', BW, 'change', 1500); await setValue('heightIn', BH, 'change', 1500); await settle();

// ── 1. '+ Add feature' > Plot, the file given to the picker's input; its Black pen row picked: the card's pen section ──────
await ev(`(async()=>{ const { revealSidebarSection } = await import('/b-spline-gen/html/main/sidebar-tabs.js'); revealSidebarSection('panel-layers'); return 1; })()`); await sleep(800);
await clickEl('layerStackAddBtn', 700);
await ev(`(async()=>{ const b = document.getElementById('layerStackAdd_plot'); b.click(); await new Promise(r=>setTimeout(r,500)); return 1; })()`);
{
  const doc = await send('DOM.getDocument', { depth: 0 });
  const node = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#plotFileInput' });
  await send('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [PLOT] });
  for (let i = 0; i < 40 && !(await plots()).length; i++) await sleep(250);
  await settle();
}
await ev(`(async()=>{ const c = document.querySelector('#layerStackList [data-ed-caret="plot:p1"]'); if (c && c.getAttribute('aria-expanded') !== 'true') c.click(); await new Promise(r=>setTimeout(r,600)); return 1; })()`);
// a REAL tap on the Black pen's row
const penPick = '#layerStackList [data-ed-select="plot:p1"][data-ed-sub="pen1"]';
if (!(await tap(penPick))) await ev(`(async()=>{ await (${LS}).selectSidebarRow('plot:p1', 'pen1'); return 1; })()`);
await sleep(1200);
const picked = await ev(`(async()=>{ const S = ${LS}; return JSON.stringify(S.sidebarSelection()); })()`);
console.log('picked', picked);
const card1 = await panelFacts('#layerStackCard #plotPenSettings');
console.log('card 1', JSON.stringify(card1));
await shot(`${MODE}_1_pen_card`, await rectOf('#layerStackCard .layer-card-layer'));
// the pen rows: Show pen width is each pen row's toggle beside its eye (Fred: "on the layer line"); a REAL tap on the Red pen's
const rowToggles = async (list) => JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('${list} [data-row-entry="penWidth"]')].map((b)=>{ const r=b.getBoundingClientRect(); return { id: b.id, pressed: b.getAttribute('aria-pressed'), title: b.title, size: [Math.round(r.width), Math.round(r.height)], icon: b.querySelector('svg')?.getAttribute('data-ui-icon') || b.innerHTML.slice(0, 40) }; }))`));
const sideToggles = await rowToggles('#layerStackList');
console.log('sidebar pen toggles', JSON.stringify(sideToggles));
await tap('#layerCardEye_plot_p1__pen2_penWidth');
await sleep(800);
const sideToggles2 = await rowToggles('#layerStackList');
console.log('after tap', JSON.stringify(sideToggles2), JSON.stringify((await plots())[0].pens.map((p)=>[p.id, p.showWidth])));
await shot(`${MODE}_1_pen_rows`, await rectOf('#layerStackList'));
await tap('#layerCardEye_plot_p1__pen2_penWidth'); // back on (its width shows in the 3D shot)
await sleep(800);

// ── 2. Style: the chip tapped open (the app's icon picker), Dashed tapped ───────────────────────────────────────────────────
await tap('#plotPen_styleChip');
await shot(`${MODE}_2_style_picker`);
await tap('[data-plot-pen-choice="style:dashed"]');
await sleep(800);
// ── 3. Fill: the Pattern chip tapped open, Hatch tapped, Spacing 3 mm typed ────────────────────────────────────────────────
await tap('#plotPen_patternChip');
await sleep(600);
await shot(`${MODE}_3_pattern_picker`);
await tap('[data-plot-pen-choice="pattern:hatch"]');
for (let i = 0; i < 20 && !(await ev(`!!document.getElementById('plotPen_fill_spacing')`)); i++) await sleep(300);
await setValue('plotPen_fill_spacing', 3, 'change', 1200);
const card2 = await panelFacts('#layerStackCard #plotPenSettings');
console.log('card 2', JSON.stringify(card2));
await shot(`${MODE}_4_pen_card_dashed_hatch`, await rectOf('#layerStackCard .layer-card-layer'));
await shot(`${MODE}_4_pen_card_fill`, await rectOf('#layerStackCard [data-plot-pen-group="outline"]'));

// ── 4. a new pen (the Properties' Add a pen): it fills the Black pen's shapes; Crosshatch, 2.5 mm ─────────────────────────
await ev(`(async()=>{ const S = ${LS}; const item = S.stackItems().find((i)=>i.key==='plot:p1'); await S.PROPS_EXTRA.find((m)=>m.id==='addLayer').run(S.rowSubject(item, 'pen1')); await S.selectSidebarRow('plot:p1', 'pen3'); await new Promise(r=>setTimeout(r,1000)); return 1; })()`);
await tap('#plotPen_patternChip'); await sleep(500);
await tap('[data-plot-pen-choice="pattern:crosshatch"]'); await sleep(900);
await setValue('plotPen_fill_spacing', 2.5, 'change', 1200);
const card3 = await panelFacts('#layerStackCard #plotPenSettings');
console.log('card 3', JSON.stringify(card3));
await shot(`${MODE}_5_new_pen_card`, await rectOf('#layerStackCard .layer-card-layer'));
const afterPens = await plots();
console.log('plots', JSON.stringify(afterPens));

// ── 5. the 3D view: the three pens on the relief ───────────────────────────────────────────────────────────────────────────
const cam = (euler, r, tx, ty) => ev(`(async()=>{ const p = window.__preview, o = p._orbit, T = p._THREE;
  o._targetOrb.q.setFromEuler(new T.Euler(${euler[0]}, ${euler[1]}, ${euler[2]}, 'ZXY')); o._targetOrb.r = ${r}; o._targetOrb.target.set(${tx}, ${ty}, 0.8);
  p._needsRender = true; await new Promise(r=>setTimeout(r,2500)); return ${canvasRect}; })()`);
const drape = async () => JSON.parse(await ev(`(async()=>{ const p = window.__preview; for (let i=0;i<40 && !p._plotGroup;i++) await new Promise(r=>setTimeout(r,250)); return JSON.stringify((p._plotDraped||[]).map((d)=>({ name: d.name, widthMm: d.widthMm, runs: d.draped.length }))); })()`));
await sleep(1500);
const drape1 = await drape();
console.log('drape', JSON.stringify(drape1));
await cam([0.5, 0, 0], BH * (MODE === 'desktop' ? 0.9 : 1.2), 0, 0); // let the orbit settle, then the shot's view
const view3d = JSON.parse(await cam([0.5, 0, 0], BH * (MODE === 'desktop' ? 0.9 : 1.2), 0, 0));
await shot(`${MODE}_6_3d_pens`, view3d); // the default: the pen lines only
// the steep-spot pill (bottom-right, above the thin-spot pill): its count; a REAL tap shows the marks, a second tap hides them
const pillFacts = async () => JSON.parse(await ev(`(()=>{ const b=document.querySelector('.steep-spot-badge'), c=b&&b.querySelector('.steep-spot-count'); if(!c) return 'null';
  const r=c.getBoundingClientRect(), g=window.__preview._plotGroup, m=g&&g.children.find((k)=>k.name==='Steep marks');
  return JSON.stringify({ shown: b.style.display, text: c.textContent, pressed: c.getAttribute('aria-pressed'), size: [Math.round(r.width), Math.round(r.height)],
    marksVisible: m ? m.visible : null, dots: m ? m.geometry.attributes.position.count : 0, inkChildren: g ? g.children.filter((k)=>k.visible!==false).map((k)=>k.name) : [] }); })()`));
const steep0 = await pillFacts();
console.log('steep pill', JSON.stringify(steep0));
let steep1 = null, steep2 = null;
if (steep0 && steep0.shown === 'flex') {
  await tap('.steep-spot-badge .steep-spot-count');
  await ev(`(async()=>{ window.__preview._needsRender = true; await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  steep1 = await pillFacts();
  console.log('steep pill on', JSON.stringify(steep1));
  await shot(`${MODE}_6_3d_steep_pill_on`, view3d);
  await tap('.steep-spot-badge .steep-spot-count');
  steep2 = await pillFacts();
  console.log('steep pill off again', JSON.stringify(steep2));
}

// ── 6. the editor's Plot tab (the card's Edit in 2D): the same block in its panel; a REAL corner drag resizes the Plot ──────
const door = await ev(`(async()=>(${LS}).cardDoorId('plot:p1'))()`);
await clickEl(door, 3000);
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer && document.getElementById("plotBox")')); i++) await sleep(500);
await sleep(1200);
const editorPanel = await panelFacts('#plotPenSettings');
const edToggles = await rowToggles('#editorLayerStackList');
console.log('editor pen toggles', JSON.stringify(edToggles));
if (!MOBILE) await shot(`${MODE}_7_editor_pen_rows`, await rectOf('#editorLayerStackList', false));
console.log('editor panel', JSON.stringify(editorPanel));
await shot(`${MODE}_7_editor_plot_tab`);
if (!MOBILE) await shot(`${MODE}_7_editor_panel`, await rectOf('#editorPlotPanel', false));
const scr = async (x, y) => JSON.parse(await ev(`(()=>{ const g = document.getElementById('plotDrawing'); const m = g.getScreenCTM(); return JSON.stringify([m.a*${x}+m.c*${y}+m.e, m.b*${x}+m.d*${y}+m.f]); })()`));
const press = async (pts) => {
  if (MOBILE) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] });
    for (const p of pts.slice(1)) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1] }] }); await sleep(40); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts[0][0], y: pts[0][1] });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0][0], y: pts[0][1], button: 'left', clickCount: 1 });
    for (const p of pts.slice(1)) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1], button: 'left', buttons: 1 }); await sleep(40); }
    const l = pts[pts.length - 1]; await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: l[0], y: l[1], button: 'left', clickCount: 1 });
  }
  await sleep(1200);
};
const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
const corner = JSON.parse(await ev(`(async()=>{ const { plotBox } = ${PC}; const b = plotBox(); const k = b.records.filter((r)=>r.kind==='scale').sort((p,q)=>(q.hx+q.hy)-(p.hx+p.hy))[0]; return JSON.stringify({ k: [k.hx, k.hy], c: [b.place.at[0] + ${BW}/2, ${BH}/2 - b.place.at[1]] }); })()`));
const out = [corner.c[0] + (corner.k[0] - corner.c[0]) * 1.3, corner.c[1] + (corner.k[1] - corner.c[1]) * 1.3];
await shot(`${MODE}_8_before_resize_canvas`, JSON.parse(await ev(`(()=>{ const r = window.svgEditor._sketchLayer.node.ownerSVGElement.getBoundingClientRect(); return JSON.stringify({ x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, ${VW}), height: Math.min(r.height, ${VH}) }); })()`)));
await press(line(await scr(corner.k[0], corner.k[1]), await scr(out[0], out[1])));
const afterResize = JSON.parse(await ev(`(async()=>{ const { P } = ${ST}; return JSON.stringify({ scale: P.plotLayers[0].scale, place: document.getElementById('editorPlotPlace').textContent, note: document.getElementById('editorPlotScaleNote').textContent, undo: window.svgEditor._undoStack.length }); })()`));
console.log('after resize', JSON.stringify(afterResize));
await shot(`${MODE}_8_resized_canvas`, JSON.parse(await ev(`(()=>{ const r = window.svgEditor._sketchLayer.node.ownerSVGElement.getBoundingClientRect(); return JSON.stringify({ x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, ${VW}), height: Math.min(r.height, ${VH}) }); })()`)));
// the hatch spacing at the new size: the gap between neighbouring parallel hatch lines of the Black pen, in mm (board inches x 25.4)
const spacing = JSON.parse(await ev(`(async()=>{ const { plotInkLocal } = await import('/b-spline-gen/html/core/plot/plot-place.js'); const { plotFills } = await import('/b-spline-gen/html/core/plot/plot-ink.js'); const { P } = ${ST};
  const ink = plotInkLocal(P.plotLayers[0], plotFills()); const black = ink.find((i)=>i.pen.id==='pen1');
  const segs = black.lines.filter((l)=>l.length===2 && Math.hypot(l[1][0]-l[0][0], l[1][1]-l[0][1]) > 3);
  const dir = (l)=>Math.round(((Math.atan2(l[1][1]-l[0][1], l[1][0]-l[0][0]) * 180 / Math.PI) + 360) % 180);
  const counts = {}; for (const l of segs) counts[dir(l)] = (counts[dir(l)]||0)+1; const main = +Object.entries(counts).sort((a,b)=>b[1]-a[1])[0][0];
  const hatch = segs.filter((l)=>dir(l)===main).map((l)=>{ const [a,b]=l; const nx=-(b[1]-a[1]), ny=b[0]-a[0], n=Math.hypot(nx,ny); return (a[0]*nx+a[1]*ny)/n; }).sort((x,y)=>x-y);
  const gaps = hatch.slice(1).map((v,i)=>v-hatch[i]).filter((g)=>g>0.5); return JSON.stringify({ angle: main, hatchLines: segs.filter((l)=>dir(l)===main).length, lines: black.lines.length, minGap: Math.min(...gaps), medianGap: gaps.sort((x,y)=>x-y)[gaps.length>>1] }); })()`));
console.log('hatch spacing', JSON.stringify(spacing));
// the 2D board's ink per pen (polylines drawn), then Pen 3 hidden (its eye) and the star zoomed: the Black pen's dashes + hatch
const ink2d = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#plotDrawing g[data-plot-pen-id]')].map((g)=>[g.dataset.plotPenId, g.getAttribute('stroke'), g.querySelectorAll('polyline').length]))`));
console.log('2d ink', JSON.stringify(ink2d));
await ev(`(async()=>{ (${PC}).setPenVisible('p1', 'pen3', false); await new Promise(r=>setTimeout(r,800)); return 1; })()`);
const star = JSON.parse(await ev(`(()=>{ const g = document.querySelector('#plotDrawing g[data-plot-pen-id="pen1"]'); const r = g.getBoundingClientRect(); return JSON.stringify({ x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, ${VW} - Math.max(0, r.x)), height: Math.min(r.height * 0.55, ${VH} - Math.max(0, r.y)) }); })()`));
await send('Page.captureScreenshot', { format: 'png', clip: { ...star, scale: 2 } }).then((r) => { writeFileSync(`${OUT}/${MODE}_9_black_pen_zoom.png`, Buffer.from(r.result.data, 'base64')); console.log('shot zoom'); });
writeFileSync(`${OUT}/facts.json`, JSON.stringify({ picked, sideToggles, sideToggles2, edToggles, ink2d, card1, card2, card3, afterPens, drape1, steep0, steep1, steep2, editorPanel, afterResize, spacing, plotsEnd: await plots(), errors }, null, 2));
ws.close(); chrome.kill();
process.exit(0);
