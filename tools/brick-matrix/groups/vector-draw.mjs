// Brick matrix group 'vector-draw': the Vector tab's Line and Pen with REAL pointer input (CDP mouse + keys), Fred
// 2026-11-30 -- the click-by-click straight-line path moved from the Pen to the LINE tool, and the Pen's bare click
// leaves a dot. Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
//   Line: 3 clicks + Enter = ONE 3-point path, one undo step, no dot / dashed segment left; 3 clicks + a double-click =
//         the same; 2 clicks + Esc = nothing added; a drag = ONE <line> (unchanged).
//   Pen:  a click = ONE filled circle of the stroke width; a drag = ONE freehand path (unchanged).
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
    'Circle: three real corner drags onto the opposite corner (one past the anchor) stop at diameter >= 0.05 in, r positive, 4 corner handles left'];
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
  if (await editorOpen()) await apply();
}
