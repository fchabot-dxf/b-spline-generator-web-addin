import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// Brick matrix group 'vector-draw': the Vector tab's Line and Pen with REAL pointer input (CDP mouse + keys), Fred
// 2026-11-30 -- the click-by-click straight-line path moved from the Pen to the LINE tool, and the Pen's bare click
// leaves a dot. Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
//   Line: 3 clicks + Enter = ONE 3-point path, one undo step, no dot / dashed segment left; 3 clicks + a double-click =
//         the same; 2 clicks + Esc = nothing added; a drag = ONE <line> (unchanged).
//   Pen:  a click = ONE filled circle of the stroke width; a drag = ONE freehand path (unchanged).
//   Emoji burn (owner 2026-12-26, editor/editor-emoji-burn.js): a dove text, the canvas menu's Burn in as Vector > Noto = the
//         Noto shapes, ONE undo step back to the text; Convert to Pixel > As shown on this device = one Pixel patch, ONE undo
//         step. The Noto picture comes from tests/fixtures/noto (a fetch stand-in in the page): never the network.
// Points are fractions of the editor canvas (its svg's box); each case starts from what the board holds and reads the
// sketch's NEW children only.
export const VECTOR_DRAW = {
  line: 'toolLine', pen: 'toolDraw', select: 'toolSelect',
  clicks: [[0.35, 0.35], [0.62, 0.36], [0.6, 0.62]],
  drag: [[0.3, 0.7], [0.45, 0.72], [0.66, 0.74]],
  penDot: [0.5, 0.5],
  penDrag: [[0.3, 0.2], [0.4, 0.26], [0.5, 0.22], [0.6, 0.28]],
  circle: 'toolCircle', circleDrag: [[0.4, 0.5], [0.5, 0.5]], // min-shape-size: a circle shrunk by three REAL corner drags stops at 0.05 in (MIN_SHAPE_IN)
  minShapeIn: 0.05,
  introducedBy: 'line-click-path',
};
export const rows = [];

// Text sketch over its carve (helper for the advisor 2026-12-28, the back-features live check): every text layer's Fusion
// sketch -- the `stamp.layers[i].svg` of a REAL captured Send payload -- must sit on the label it carves. Live, the back text's
// Centreline sketch landed 2.95 in off (above the board's top edge) and its Outline sketch half the text width aside.
// Each case: one text layer made as the editor's text tool makes it (alphabetic baseline at x/y, buildTspans), Arial 0.7 in,
// carved 0.06 in flat. `at` = the text's anchor point (fractions of the board, editor frame). `anchor` = its text-anchor.
// The carve's footprint = the layer's own svg (getLayerSvg, what the stamp mask rasterises) rendered by the browser at
// TEXT_SKETCH.ppi, its ink box; a back layer's mirrored side to side (core/stamp/placement.js BACK_VIEW axis 'x'). The
// sketch's box = the sent svg's geometry box (paths: getBBox; a <text> left as text: its rendered ink, the same render).
// Both in board inches (centred, y up, as the Fusion sketch). Pass: every edge within TEXT_SKETCH.tolIn.
export const TEXT_SKETCH = {
  ppi: 200, tolIn: 0.02, size: 0.7, family: 'Arial', depth: -0.06,
  cases: [
    { id: 'back-mid-cl', text: 'TULIP 2026', placement: 'onBack', anchor: 'middle', geometry: 'centerline', at: [0.30, 0.30] },
    { id: 'back-mid-ol', text: 'TULIP 2026', placement: 'onBack', anchor: 'middle', geometry: 'outline', at: [0.30, 0.42] },
    { id: 'back-start-cl', text: 'NO 7', placement: 'onBack', anchor: 'start', geometry: 'centerline', at: [0.55, 0.85] },
    { id: 'top-start-cl', text: 'OAK 1', placement: 'withSurface', anchor: 'start', geometry: 'centerline', at: [0.12, 0.58] },
    { id: 'top-start-ol', text: 'OAK 2', placement: 'withSurface', anchor: 'start', geometry: 'outline', at: [0.12, 0.70] },
    { id: 'top-mid-cl', text: 'ELM 3', placement: 'withSurface', anchor: 'middle', geometry: 'centerline', at: [0.70, 0.58] },
    { id: 'top-mid-ol', text: 'ELM 4', placement: 'withSurface', anchor: 'middle', geometry: 'outline', at: [0.70, 0.70] },
    { id: 'top-end-ol', text: 'ASH 5', placement: 'withSurface', anchor: 'end', geometry: 'outline', at: [0.88, 0.82] },
  ],
  introducedBy: 'back-features',
};
/** The page code (run in the palette page, the 2D editor open): makes TEXT_SKETCH's layers (a case whose placement the build
 *  does not know is skipped: origin/main has no 'onBack'), captures ONE real Send payload through a stand-in
 *  adsk.fusionSendData (export-flow.js onFusionApply, sendTarget 'newComponent': no board check), and returns per case
 *  { id, carve: [x0,y0,x1,y1], sketch: [...], dmax, kind } in board inches. Used by the vector-draw rows and by
 *  tools/repro/text_sketch_vs_carve.mjs (any served build). */
export function textSketchProbe(spec = TEXT_SKETCH) {
  return `(async()=>{ const W8=(ms)=>new Promise((r)=>setTimeout(r,ms)); const SPEC=${JSON.stringify(spec)};
  const ed=window.svgEditor; const S=await import('./core/state.js'); const L=await import('./editor/layers.js');
  const C=await import('./editor/editor-commit.js'); const IO=await import('./editor/editor-io.js'); const X=await import('./main/export-flow.js');
  const B=await import('./editor/editor-text-baseline.js'); const PL=await import('./core/stamp/placement.js');
  const Wd=S.P.widthIn, Hd=S.P.heightIn; const known=PL.STAMP_PLACEMENTS||['withSurface'];
  const made=[];
  for (const c of SPEC.cases) {
    if (!known.includes(c.placement)) { made.push({ id: c.id, skipped: 'placement ' + c.placement + ' unknown to this build' }); continue; }
    L.addLayer(ed, {}); const lay=ed._layers[ed._layers.length-1]; L.setActiveLayer(ed, lay.id);
    const x=Wd*c.at[0], y=Hd*c.at[1];
    const t=ed._sketchLayer.text('').font({ family: SPEC.family, size: SPEC.size, anchor: c.anchor }).fill('#1e88e5')
      .attr({ 'data-layer': lay.id, 'data-anchor-y': y - B.getAscenderForFont(SPEC.family, SPEC.size) });
    t.attr({ x, y }); B.buildTspans(t, c.text, x, y);
    C.commitEdit(ed); await W8(150);
    L.setLayerStampField(ed, lay.id, 'depth', SPEC.depth); L.setLayerStampField(ed, lay.id, 'profile', 'flat');
    L.setLayerStampField(ed, lay.id, 'fusionGeometry', c.geometry);
    if (c.placement !== 'withSurface') L.setLayerPlacement(ed, lay.id, c.placement);
    made.push({ id: c.id, layer: lay.id, back: c.placement === 'onBack' });
  }
  const R=await import('./core/engine/rebuild.js'); if (R.whenRebuildIdle) await R.whenRebuildIdle(); await W8(1500); if (R.whenRebuildIdle) await R.whenRebuildIdle();
  // the ink box of an svg rendered as the stamp renders it (an <img>), in its viewBox's own frame scaled to the board
  const clean = (t) => String(t).split(' svgjs:data=').map((part, i) => (i ? part.slice(part.indexOf('"', 1) + 1) : part)).join(''); // svg.js's undeclared-prefix attribute: not XML
  const ink = (svgText) => new Promise((res) => { const doc=new DOMParser().parseFromString(clean(svgText), 'image/svg+xml'); const root=doc.documentElement;
    const w=Math.round(Wd*SPEC.ppi), h=Math.round(Hd*SPEC.ppi); root.setAttribute('width', w); root.setAttribute('height', h); root.setAttribute('preserveAspectRatio', 'none');
    const img=new Image(); img.onload=()=>{ const cv=document.createElement('canvas'); cv.width=w; cv.height=h; const g=cv.getContext('2d'); g.drawImage(img,0,0,w,h);
      const a=g.getImageData(0,0,w,h).data; let x0=w,y0=h,x1=-1,y1=-1;
      for (let j=0;j<h;j++) for (let i=0;i<w;i++) if (a[(j*w+i)*4+3]>40) { if(i<x0)x0=i; if(i>x1)x1=i; if(j<y0)y0=j; if(j>y1)y1=j; }
      res(x1<0 ? null : [x0/SPEC.ppi, y0/SPEC.ppi, (x1+1)/SPEC.ppi, (y1+1)/SPEC.ppi]); };
    img.onerror=()=>res(null); img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(root)); });
  // editor frame (origin top-left, y down) -> board (centred, y up); a back layer is mirrored first (BACK_VIEW axis x)
  const toBoard = (b, back) => { const xs = back ? [Wd-b[2], Wd-b[0]] : [b[0], b[2]]; return [xs[0]-Wd/2, Hd/2-b[3], xs[1]-Wd/2, Hd/2-b[1]].map((v)=>+v.toFixed(4)); };
  // the sent svg (96 px / in, viewBox centred, y down): paths by geometry; any <text> by its rendered ink
  const sketchBox = async (svgText) => { if (!svgText) return null;
    if (svgText.indexOf('<text') >= 0) { const b=await ink(svgText); return b && toBoard(b, false); }
    const holder=document.createElement('div'); holder.style.cssText='position:fixed;left:-9999px;top:0;width:10px;height:10px;overflow:hidden';
    holder.innerHTML=clean(svgText); document.body.appendChild(holder); const sv=holder.querySelector('svg'); let bb=null; try { bb=sv.getBBox(); } catch (_) {} holder.remove();
    if (!bb || !(bb.width>0)) return null; return [bb.x/96, -(bb.y+bb.height)/96, (bb.x+bb.width)/96, -bb.y/96].map((v)=>+v.toFixed(4)); };
  // ONE real Send payload, captured
  const sends=[]; const hadAdsk=window.adsk; window.adsk={ fusionSendData(a, d) { sends.push([a, d]); return ''; } };
  let payload=null;
  try { S.setIsFusionMode(true); X.onFusionApply(window.__preview, { sendTarget: 'newComponent' });
    for (let i=0;i<240 && !sends.some((s)=>s[0]==='generate_finish'||s[0]==='generate');i++) await W8(250);
    const ch=sends.filter((s)=>s[0]==='generate_chunk').map((s)=>JSON.parse(s[1])).sort((a,b)=>a.index-b.index).map((c)=>c.data);
    const one=sends.find((s)=>s[0]==='generate'); payload=JSON.parse(ch.length ? ch.join('') : one[1]);
  } finally { S.setIsFusionMode(false); try { (await import('./core/fusion-bridge.js')).stopFusionPolling(); } catch (_) {} if (hadAdsk === undefined) delete window.adsk; else window.adsk=hadAdsk; }
  const order=X.exportableStampLayers().map((l)=>String(l.id)); const sent=(payload.stamp && payload.stamp.layers) || [];
  const out=[];
  for (const m of made) { if (m.skipped) { out.push(m); continue; }
    const k=order.indexOf(String(m.layer)); const sl=sent.find((s)=>s.index===k+1);
    const cb=await ink(IO.getLayerSvg(ed, m.layer)); const carve=cb && toBoard(cb, m.back);
    const sketch=sl ? await sketchBox(sl.svg) : null;
    const dmax=carve && sketch ? +Math.max(...carve.map((v,i)=>Math.abs(v-sketch[i]))).toFixed(4) : null;
    out.push({ id: m.id, carve, sketch, dmax, side: sl ? (sl.side||'top') : null, name: sl ? (sl.sketchName||null) : null, kind: sl ? (sl.svg.indexOf('<text')>=0 ? 'text' : 'paths') : null, svg: sl ? sl.svg : null });
  }
  for (const m of made) if (m.layer != null && L.removeLayer) L.removeLayer(ed, m.layer);
  return JSON.stringify(out); })()`;
}
/** The Noto dove the burn row's fetch stand-in serves (the test fixture: a real Noto file). */
// read when the row runs, not at import: vitest imports the group index under jsdom, where import.meta.url is not a file: URL
const doveSvg = () => readFileSync(fileURLToPath(new URL('../../../tests/fixtures/noto/emoji_u1f54a.svg', import.meta.url)), 'utf8');

let js, jsJSON, send, sleep, exists, editorOpen, apply, checkRow, pickLayerRow, realTap;
export function bind(ctx) { ({ js, jsJSON, send, sleep, exists, editorOpen, apply, checkRow, pickLayerRow, realTap } = ctx); }
export async function run() { await runVectorDraw(); }

// the sketch's children (tag + the bits the rows read), the undo depth and the preview layer's leftovers
const STATE = `JSON.stringify((()=>{ const ed=window.svgEditor; const kids=[...ed._sketchLayer.node.children];
  return { n: kids.length, undo: (ed._undoStack||[]).length, preview: ed._drawPreviewLayer ? ed._drawPreviewLayer.node.children.length : -1,
    dots: ed._drawPreviewLayer ? ed._drawPreviewLayer.node.querySelectorAll('[data-click-path-dot]').length : -1, open: !!ed._anchorMode,
    sw: ed._strokeWidth, color: ed._color,
    last: kids.slice(-3).map((k)=>({ tag: k.tagName.toLowerCase(), d: k.getAttribute('d'), r: k.getAttribute('r'), fill: k.getAttribute('fill'),
      x1: k.getAttribute('x1'), x2: k.getAttribute('x2') })) }; })())`;
const screenOf = async ([fx, fy]) => jsJSON(`(()=>{ const svg=window.svgEditor._sketchLayer.node.ownerSVGElement; const r=svg.getBoundingClientRect(); return JSON.stringify({x:r.left+r.width*${fx}, y:r.top+r.height*${fy}}); })()`);
async function mouse(type, p, extra = {}) {
  await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: type === 'mouseMoved' && !extra.buttons ? 'none' : 'left', buttons: 0, clickCount: 1, ...extra });
}
async function realClick(f, clickCount = 1) {
  const p = await screenOf(f);
  await mouse('mouseMoved', p);
  await mouse('mousePressed', p, { buttons: 1, clickCount }); await mouse('mouseReleased', p, { clickCount });
  await sleep(250);
}
async function realDoubleClick(f) { await realClick(f, 1); await realClick(f, 2); }
async function realDrag(fs) {
  const ps = []; for (const f of fs) ps.push(await screenOf(f));
  await mouse('mouseMoved', ps[0]); await mouse('mousePressed', ps[0], { buttons: 1 });
  for (let i = 1; i < ps.length; i++) for (let k = 1; k <= 8; k++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ps[i - 1].x + (ps[i].x - ps[i - 1].x) * k / 8, y: ps[i - 1].y + (ps[i].y - ps[i - 1].y) * k / 8, button: 'left', buttons: 1 });
    await sleep(15);
  }
  await mouse('mouseReleased', ps[ps.length - 1]); await sleep(600);
}
async function plainKey(k) {
  const vk = { Enter: 13, Escape: 27, Backspace: 8 }[k] || 0;
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code: k, windowsVirtualKeyCode: vk });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: vk });
  await sleep(600);
}
const nPts = (d) => (String(d || '').match(/[ML]/g) || []).length;
const added = (a, b) => b.n - a.n;
async function tool(id) { const r = await realTap(id); await sleep(500); return r; }

async function runVectorDraw() {
  const V = VECTOR_DRAW;
  const names = ['Line: 3 real clicks + Enter = one 3-point path, one undo step, no aids left', 'Line: 3 real clicks + a double-click = one 3-point path',
    'Line: 2 real clicks + Esc = nothing added', 'Line: a real drag = one <line> (unchanged)', 'Pen: a real click = one dot of the stroke width', 'Pen: a real drag = one freehand path (unchanged)',
    'Circle: three real corner drags onto the opposite corner (one past the anchor) stop at diameter >= 0.05 in, r positive, 4 corner handles left',
    'Emoji burn: a dove text, menu Burn in as Vector > Noto = 10 Noto shapes, one undo step back to the text',
    'Emoji burn: menu Convert to Pixel > As shown on this device = one Pixel patch at the text, one undo step back to the text'];
  const row = await pickLayerRow('draw', { wait: 900 });
  if (!(await exists(V.line)) || !(await js(`!!window.svgEditor?._drawPreviewLayer`))) { for (const n of names) checkRow('vector-draw', n, false, '', V.introducedBy); return; }
  // 1. Line: 3 clicks + Enter
  let t = await tool(V.line);
  let a = await jsJSON(STATE);
  for (const f of V.clicks) await realClick(f);
  const mid = await jsJSON(STATE);
  await plainKey('Enter');
  let b = await jsJSON(STATE);
  checkRow('vector-draw', names[0], t === 'ok' && mid.open && mid.dots === 3 && added(a, mid) === 1 && added(a, b) === 1 && b.last[b.last.length - 1].tag === 'path'
    && nPts(b.last[b.last.length - 1].d) === 3 && b.undo - a.undo === 1 && b.preview === 0 && !b.open,
    `layer row ${row}, tool ${t}; open: ${mid.dots} dots, preview ${mid.preview}; after Enter: +${added(a, b)} (${b.last.at(-1)?.tag} ${b.last.at(-1)?.d}), undo +${b.undo - a.undo}, preview ${b.preview}`);
  // 2. Line: 2 clicks + a double-click on the 3rd point (the double-click's second press adds no point; its dblclick commits)
  a = await jsJSON(STATE);
  await realClick(V.clicks[0]); await realClick(V.clicks[1]); await realDoubleClick(V.clicks[2]);
  b = await jsJSON(STATE);
  checkRow('vector-draw', names[1], added(a, b) === 1 && b.last.at(-1).tag === 'path' && nPts(b.last.at(-1).d) === 3 && b.undo - a.undo === 1 && b.preview === 0 && !b.open,
    `+${added(a, b)} (${b.last.at(-1)?.tag} ${b.last.at(-1)?.d}), undo +${b.undo - a.undo}, preview ${b.preview}, open ${b.open}`);
  // 3. Line: 2 clicks + Esc (Esc also returns the editor to Select: the Line is re-armed for the next case)
  a = await jsJSON(STATE);
  await realClick(V.clicks[0]); await realClick(V.clicks[1]);
  const open3 = await jsJSON(STATE);
  await plainKey('Escape');
  b = await jsJSON(STATE);
  checkRow('vector-draw', names[2], open3.open && open3.dots === 2 && added(a, b) === 0 && b.undo === a.undo && b.preview === 0 && !b.open,
    `open with ${open3.dots} dots; after Esc: +${added(a, b)}, undo +${b.undo - a.undo}, preview ${b.preview}, mode ${await js('window.svgEditor._currentMode')}`);
  // 4. Line: a drag
  t = await tool(V.line);
  a = await jsJSON(STATE);
  await realDrag(V.drag);
  b = await jsJSON(STATE);
  checkRow('vector-draw', names[3], t === 'ok' && added(a, b) === 1 && b.last.at(-1).tag === 'line' && b.undo - a.undo === 1 && !b.open && b.preview === 0,
    `tool ${t}; +${added(a, b)} (${b.last.at(-1)?.tag} x1 ${b.last.at(-1)?.x1} x2 ${b.last.at(-1)?.x2}), undo +${b.undo - a.undo}, open ${b.open}`);
  // 5. Pen: a click
  t = await tool(V.pen);
  a = await jsJSON(STATE);
  await realClick(V.penDot);
  b = await jsJSON(STATE);
  const dot = b.last.at(-1) || {};
  checkRow('vector-draw', names[4], t === 'ok' && added(a, b) === 1 && dot.tag === 'circle' && Math.abs(Number(dot.r) * 2 - b.sw) < 1e-9 && dot.fill === b.color && b.undo - a.undo === 1 && !b.open,
    `tool ${t}; +${added(a, b)} (${dot.tag} r ${dot.r}, fill ${dot.fill}; stroke width ${b.sw}, colour ${b.color}), undo +${b.undo - a.undo}, open ${b.open}`);
  // 6. Pen: a drag
  a = await jsJSON(STATE);
  await realDrag(V.penDrag);
  b = await jsJSON(STATE);
  checkRow('vector-draw', names[5], added(a, b) === 1 && b.last.at(-1).tag === 'path' && b.undo - a.undo === 1,
    `+${added(a, b)} (${b.last.at(-1)?.tag}, ${String(b.last.at(-1)?.d || '').slice(0, 60)}...), undo +${b.undo - a.undo}`);
  // 7. Circle: draw by a real drag, then shrink with three real SE-corner drags onto the NW anchor
  t = await tool(V.circle);
  a = await jsJSON(STATE);
  await realDrag(V.circleDrag);
  const sel = await tool(V.select);
  const CIRCLE = `JSON.stringify((()=>{ const ed=window.svgEditor; const c=[...ed._sketchLayer.node.querySelectorAll('circle')].pop(); const recs=(ed._transformHandles||[]);
    const scr=(x,y)=>{ const m=ed._handleLayer.node.getScreenCTM(); return { x: m.a*x+m.c*y+m.e, y: m.b*x+m.d*y+m.f }; };
    const se=recs.find((r)=>r.id==='se'); return { r: c ? parseFloat(c.getAttribute('r')) : -1, corners: recs.filter((r)=>['nw','ne','se','sw'].includes(r.id)).length,
      sel: (ed._selectedElements||[]).length, se: se ? scr(se.hx, se.hy) : null, anchor: se ? scr(se.ax, se.ay) : null }; })())`;
  let c0 = await jsJSON(CIRCLE);
  const trace = [c0.r];
  for (let i = 0; i < 3 && c0.se; i++) {
    const to = i === 2 ? { x: c0.anchor.x - 40, y: c0.anchor.y - 40 } : c0.anchor; // the 3rd goes PAST the anchor: the circle mirrors, r stays positive
    await mouse('mouseMoved', c0.se); await mouse('mousePressed', c0.se, { buttons: 1 });
    for (let k = 1; k <= 8; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c0.se.x + (to.x - c0.se.x) * k / 8, y: c0.se.y + (to.y - c0.se.y) * k / 8, button: 'left', buttons: 1 }); await sleep(15); }
    await mouse('mouseReleased', to); await sleep(500);
    c0 = await jsJSON(CIRCLE); trace.push(c0.r);
  }
  checkRow('vector-draw', names[6], t === 'ok' && sel === 'ok' && trace[0] > 0.05 && c0.r > 0 && c0.r * 2 >= V.minShapeIn - 1e-6 && c0.corners === 4,
    `circle r by step ${trace.map((x) => x.toFixed(5)).join(' -> ')}; final diameter ${(c0.r * 2).toFixed(6)} (min ${V.minShapeIn}); corner handles ${c0.corners}; selected ${c0.sel}; tool ${t}, select ${sel}`);
  await tool(V.select);
  // 8-9. the emoji burn, through the canvas menu (its rows clicked), the Noto picture served by a fetch stand-in
  const burn = await jsJSON(`(async()=>{ const W=(ms)=>new Promise((r)=>setTimeout(r,ms)); const ed=window.svgEditor;
    const DOVE=${JSON.stringify(doveSvg())}; const real=window.fetch; const urls=[];
    window.fetch=async(input,init)=>{ const url=typeof input==='string'?input:input.url;
      if(url.startsWith('https://fchabot-assets.pages.dev/noto-emoji/')){ urls.push(url); return url.endsWith('/emoji_u1f54a.svg')?new Response(DOVE,{status:200}):new Response('',{status:404}); }
      return real(input,init); };
    try {
      const { commitEdit } = await import('./editor/editor-commit.js'); const M = await import('./editor/editor-context-menu.js'); const { P } = await import('./core/state.js');
      const L = await import('./editor/layers.js'); L.ensureActiveLayer(ed);
      const add = () => { const t=ed._sketchLayer.text('\u{1F54A}\uFE0F').font({ family: ed._fontFamily, size: 1.5, anchor: 'start' }).fill('#000000').attr({ 'data-layer': ed._activeLayer, x: P.widthIn*0.3, y: P.heightIn*0.4 }); commitEdit(ed); return t; };
      const pick = async (t, entry, look) => { M.openContextMenu(ed,{editor:ed,kind:'text',el:t,selection:[t],point:null,cutIntent:null},40,40);
        const row=[...document.querySelectorAll('.context-menu-row')].find((b)=>b.textContent.includes(entry)); if(!row) return 'no '+entry+' row'; row.click(); await W(200);
        const pop=[...document.querySelectorAll('.context-menu-popover')].pop(); const lr=pop&&[...pop.querySelectorAll('.context-menu-row')].find((b)=>b.textContent.startsWith(look)); if(!lr) return 'no '+look+' row'; lr.click();
        for(let i=0;i<40&&ed._sketchLayer.node.contains(t.node);i++) await W(150); await W(300); return 'ok'; };
      const count = () => ({ texts: ed._sketchLayer.node.querySelectorAll('text').length, paths: ed._sketchLayer.node.querySelectorAll('path').length, undo: ed._undoStack.length, patches: (P.heightLayers||[]).length });
      const t1 = add(); const v0 = count(); const vp = await pick(t1, 'Burn in as Vector', 'Noto'); const v1 = count(); ed.undo(); await W(400); const v2 = count();
      const t2 = [...ed._sketchLayer.node.querySelectorAll('text')].pop(); const el2 = t2 ? SVG.adopt(t2) : null;
      const pp = el2 ? await pick(el2, 'Convert to Pixel', 'As shown') : 'no text after undo'; const p1 = count(); ed.undo(); await W(400); const p2 = count();
      ed.undo(); await W(300); // the row's own text out again
      return JSON.stringify({ urls, vp, v0, v1, v2, pp, p1, p2, menuLeft: document.querySelectorAll('.context-menu-popover').length });
    } finally { window.fetch = real; } })()`);
  checkRow('vector-draw', names[7], burn && burn.vp === 'ok' && burn.urls.length === 1 && burn.urls[0].endsWith('/emoji_u1f54a.svg') && burn.v1.texts === burn.v0.texts - 1
    && burn.v1.paths - burn.v0.paths === 10 && burn.v1.undo - burn.v0.undo === 1 && burn.v2.texts === burn.v0.texts && burn.v2.paths === burn.v0.paths,
    burn ? `menu ${burn.vp}; fetched ${burn.urls.join(' ')}; texts ${burn.v0.texts} -> ${burn.v1.texts} -> undo ${burn.v2.texts}; paths +${burn.v1.paths - burn.v0.paths} -> undo ${burn.v2.paths - burn.v0.paths}; undo +${burn.v1.undo - burn.v0.undo}` : 'no result');
  checkRow('vector-draw', names[8], burn && burn.pp === 'ok' && burn.p1.patches === burn.v0.patches + 1 && burn.p1.texts === burn.v0.texts - 1 && burn.p2.patches === burn.v0.patches
    && burn.p2.texts === burn.v0.texts && burn.menuLeft === 0,
    burn ? `menu ${burn.pp}; patches ${burn.v0.patches} -> ${burn.p1.patches} -> undo ${burn.p2.patches}; texts ${burn.p1.texts} -> undo ${burn.p2.texts}; menus left open ${burn.menuLeft}` : 'no result');
  await runTextSketch();
  if (await editorOpen()) await apply();
}

// Text sketch over its carve (TEXT_SKETCH): one row per case, the real Send payload's sketch box against the carved label's box.
async function runTextSketch() {
  const T = TEXT_SKETCH;
  const nameOf = (c) => `Text sketch on its carve: ${c.id} (${c.placement} ${c.anchor} ${c.geometry}), every edge within ${T.tolIn} in`;
  let res = null, err = '';
  try { res = await jsJSON(textSketchProbe(T)); } catch (e) { err = String(e.message || e).slice(0, 160); }
  for (const c of T.cases) {
    const r = res && res.find((o) => o.id === c.id);
    if (r && r.skipped) { checkRow('vector-draw', nameOf(c), false, '', T.introducedBy); continue; }
    const ok = !!(r && r.carve && r.sketch && r.dmax != null && r.dmax <= T.tolIn);
    checkRow('vector-draw', nameOf(c), ok, r ? `carve [${r.carve}] sketch [${r.sketch}] (${r.kind}, ${r.side}) off ${r.dmax} in` : (err || 'no result'));
  }
}
