// Brick matrix group 'esp-canvas': the ESP panel's CANVAS role in the real app (main/esp-panel-canvas.js), with no board:
// the module's own capture and stroke replay, driven in the page as the session drives them on a board event.
//   1. the capture: the canvas the replay draws on is the editor's own SVG; its picture (svgPicture) is the board's crop
//      (canvasCrop: the editor's board + a margin, model units) at the crop's shape on the board's 240 x 320, the board
//      filling it, and shows the drawing (non-white pixels where the sketch has ink)
//   2. Vector Pen: a board stroke (down, moves with pts, up; 0..1 of the crop) = ONE freehand path starting at the crop's
//      model point, ONE undo step, and the editor's own Undo takes it back -- the editor's pointer path and the tool took it as a hand's
//   3. Vector Pen: with the editor zoomed in and panned, a board tap (down + up, no move) = ONE dot, the editor reading the
//      finger at the crop's model point (rows 2 and 3 read the down point with the editor's own _draw.point)
//   4. Pixel Brush: a board stroke across the patch paints it (pixels change) in ONE undo step
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
export const ESP_CANVAS = {
  pen: 'toolDraw', select: 'toolSelect', undo: 'editorUndo',
  stroke: [[0.32, 0.3], [0.42, 0.36], [0.52, 0.31], [0.62, 0.37]],
  dot: [0.45, 0.6],
  brushRail: '[data-height-tool="brush"]',
  introducedBy: 'esp-canvas-role',
};
export const rows = [];

let js, jsJSON, sleep, checkRow, pickLayerRow, realTap, openEditorTab, shot;
export function bind(ctx) { ({ js, jsJSON, sleep, checkRow, pickLayerRow, realTap, openEditorTab, shot } = ctx); }
export async function run() { await runEspCanvas(); }

/** In the page: the board's crop now (model units). */
const CROP = `JSON.stringify(await (async()=>{ const C = await import('./main/esp-panel-canvas.js'); return C.canvasCrop(window.svgEditor); })())`;
const near = (a, b, tol) => Number.isFinite(a) && Math.abs(a - b) <= tol;
const STATE = `JSON.stringify((()=>{ const ed=window.svgEditor; const kids=[...ed._sketchLayer.node.children];
  return { n: kids.length, undo: (ed._undoStack||[]).length, last: kids.slice(-1).map((k)=>({ tag: k.tagName.toLowerCase(), d: String(k.getAttribute('d')||'').slice(0,40) })) }; })())`;
/** In the page: the module's replay, fed board events (moves at the board's pace, the points in between carried in pts). */
const REPLAY = (pts) => `(async()=>{ const C = await import('./main/esp-panel-canvas.js'); const W=(ms)=>new Promise((r)=>setTimeout(r,ms));
  const r = C.createStrokeReplay(() => C.editorCanvasEl(document), { crop: () => C.canvasCrop(window.svgEditor) }); const pts = ${JSON.stringify(pts)};
  const rec = (e) => { const q = window.svgEditor._draw.point(e.clientX, e.clientY); window.__mxDown = [q.x, q.y]; }; window.addEventListener('pointerdown', rec, { capture: true, once: true });
  r.onEvent({ kind: 'stroke', phase: 'down', x: pts[0][0], y: pts[0][1] }); await W(30);
  const fine = []; for (let i = 1; i < pts.length; i++) for (let k = 1; k <= 8; k++) fine.push([pts[i-1][0] + (pts[i][0]-pts[i-1][0])*k/8, pts[i-1][1] + (pts[i][1]-pts[i-1][1])*k/8]);
  for (let i = 0; i < fine.length; i += 3) { const chunk = fine.slice(i, i + 3); const z = chunk[chunk.length-1]; r.onEvent({ kind: 'stroke', phase: 'move', x: z[0], y: z[1], pts: chunk }); await W(50); }
  const z = pts[pts.length-1]; r.onEvent({ kind: 'stroke', phase: 'up', x: z[0], y: z[1], pts: [], final: true }); await W(900); return 'ok'; })()`;

async function runEspCanvas() {
  const E = ESP_CANVAS;
  const names = ['ESP Canvas: the picture is the editor SVG cropped to the board (+ margin), the board filling the screen, its ink drawn',
    'ESP Canvas: a board stroke on the Pen = one path, the finger read at the crop\'s point, one undo step; the editor Undo takes it back',
    'ESP Canvas: zoomed in and panned, a board tap on the Pen = one dot, the finger read at the crop\'s point',
    'ESP Canvas: a board stroke with the Pixel Brush paints the patch, one undo step'];
  const row = await pickLayerRow('draw', { wait: 900 });
  if (!(await js(`!!window.svgEditor?._sketchLayer`))) { for (const n of names) checkRow('esp-canvas', n, false, '', E.introducedBy); return; }
  // 2. the Pen stroke (first: the capture row reads the ink it leaves)
  const t = await realTap(E.pen); await sleep(500);
  const a = await jsJSON(STATE);
  const rep = await js(REPLAY(E.stroke));
  const b = await jsJSON(STATE);
  const down0 = await jsJSON(`JSON.stringify(window.__mxDown || null)`);
  const u = await realTap(E.undo); await sleep(900);
  const c = await jsJSON(STATE);
  // redo it, so the capture has ink (Ctrl+Shift+Z is the editor's; the replay again is simplest)
  await js(REPLAY(E.stroke));
  const crop = await jsJSON(`(async()=>${CROP})()`);
  const want0 = [crop.x + E.stroke[0][0] * crop.w, crop.y + E.stroke[0][1] * crop.h];
  // 1. the capture
  const cap = await jsJSON(`(async()=>{ const C = await import('./main/esp-panel-canvas.js'); const svg = C.editorCanvasEl(document);
    const same = svg === window.svgEditor._sketchLayer.node.ownerSVGElement; const crop = C.canvasCrop(window.svgEditor); const ed = window.svgEditor;
    const img = await C.svgPicture(svg, crop, [240, 320]); const want = C.fitSize([crop.w, crop.h], [240, 320]);
    const boardShare = Math.max(ed._mW / crop.w * img.width / 240, ed._mH / crop.h * img.height / 320); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, cv.width, cv.height).data; let ink = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i+1] + px[i+2] < 600) ink++;
    return JSON.stringify({ same, w: img.width, h: img.height, want, boardShare: +boardShare.toFixed(3), mW: ed._mW, mH: ed._mH, crop, ink }); })()`);
  checkRow('esp-canvas', names[0], cap.same && cap.w === cap.want[0] && cap.h === cap.want[1] && cap.boardShare > 0.9 && cap.ink > 50,
    `editor svg ${cap.same}; board ${cap.mW} x ${cap.mH}, crop ${[cap.crop.x, cap.crop.y, cap.crop.w, cap.crop.h].map((v) => v.toFixed(2)).join(' ')}; picture ${cap.w} x ${cap.h} (crop shape ${cap.want.join(' x ')}), the board ${Math.round(cap.boardShare * 100)}% of the screen; ink pixels ${cap.ink}`);
  // the editor's OWN reading of the finger's down point (its _draw.point, as its tools read a pointer) is the crop's model
  // point (what the tool then makes of it -- grid snap, smoothing -- is the tool's)
  const tol0 = 1e-6 * Math.max(crop.w, crop.h);
  checkRow('esp-canvas', names[1], row === 'ok' && t === 'ok' && rep === 'ok' && b.n - a.n === 1 && b.last[0]?.tag === 'path' && near(down0?.[0], want0[0], tol0) && near(down0?.[1], want0[1], tol0) && b.undo - a.undo === 1 && u === 'ok' && c.n === a.n,
    `layer row ${row}, pen ${t}; +${b.n - a.n} (${b.last[0]?.tag}); down read at ${down0?.map((v) => v.toFixed(4)).join(',')} vs ${want0.map((v) => v.toFixed(4)).join(',')}; undo +${b.undo - a.undo}; after Undo (${u}): ${c.n - a.n}`);
  await shot('esp_canvas_pen');
  // 3. the Pen tap, the editor zoomed in 2x about a point off the board's centre (a zoom and a pan)
  await js(`(async()=>{ const V = await import('./editor/editor-view.js'); const ed = window.svgEditor;
    ed._view = V.zoomAbout(ed._view, { x: ed._mW * 0.3, y: ed._mH * 0.7 }, 2); V.applyView(ed); await new Promise((q)=>setTimeout(q,300)); return 1; })()`);
  const d0 = await jsJSON(STATE);
  await js(`(async()=>{ const C = await import('./main/esp-panel-canvas.js'); const r = C.createStrokeReplay(() => C.editorCanvasEl(document), { crop: () => C.canvasCrop(window.svgEditor) });
    for (const k of window.svgEditor._sketchLayer.node.children) k.dataset.mxBefore = '1';
    window.addEventListener('pointerdown', (e) => { const q = window.svgEditor._draw.point(e.clientX, e.clientY); window.__mxDown = [q.x, q.y]; }, { capture: true, once: true });
    r.onEvent({ kind: 'stroke', phase: 'down', x: ${E.dot[0]}, y: ${E.dot[1]} }); await new Promise((q)=>setTimeout(q,60)); r.onEvent({ kind: 'stroke', phase: 'up', x: ${E.dot[0]}, y: ${E.dot[1]}, pts: [], final: true }); await new Promise((q)=>setTimeout(q,600)); return 1; })()`);
  const d1 = await jsJSON(STATE);
  const down1 = await jsJSON(`JSON.stringify(window.__mxDown || null)`);
  // the new child (the sketch layer keeps other elements after it: its last child is not the one just drawn)
  const added = await jsJSON(`JSON.stringify([...window.svgEditor._sketchLayer.node.children].filter((k) => !k.dataset.mxBefore).map((k) => ({ tag: k.tagName.toLowerCase(), cx: +k.getAttribute('cx'), cy: +k.getAttribute('cy') })))`);
  await js(`(()=>{ for (const k of window.svgEditor._sketchLayer.node.children) delete k.dataset.mxBefore; window.svgEditor.fitView(); return 1; })()`);
  const wantDot = [crop.x + E.dot[0] * crop.w, crop.y + E.dot[1] * crop.h];
  const dot = added[0] || {};
  checkRow('esp-canvas', names[2], d1.n - d0.n === 1 && added.length === 1 && dot.tag === 'circle' && near(down1?.[0], wantDot[0], tol0) && near(down1?.[1], wantDot[1], tol0) && d1.undo - d0.undo === 1,
    `+${d1.n - d0.n} (${added.map((k) => `${k.tag} at ${k.cx},${k.cy}`).join(', ')}); down read at ${down1?.map((v) => v.toFixed(4)).join(',')} vs ${wantDot.map((v) => v.toFixed(4)).join(',')}; undo +${d1.undo - d0.undo}`);
  await realTap(E.select); await sleep(400);
  // 4. the Pixel Brush across the patch
  await openEditorTab('row:height');
  await js(`(async()=>{ const W=(ms)=>new Promise((r)=>setTimeout(r,ms)); if (!document.querySelector('.height-patch-outline')) { document.getElementById('heightNew')?.click(); await W(1500); } return 1; })()`);
  await js(`(()=>{ const b=document.querySelector(${JSON.stringify(E.brushRail)}); if (b) b.click(); return !!b; })()`); await sleep(500);
  const snap = await jsJSON(`(async()=>{ const H = await import('./main/height-panel.js'); const R = await import('./core/height/raster.js'); await H.whenHeightIdle();
    const l = H.activePatchLayer(); if (!l || !l.raster) return JSON.stringify(null); await R.ensureRasterDecoded(l.raster);
    window.__espBefore = Float32Array.from(R.decodedRaster(l.raster)); const { P } = await import('./core/state.js');
    const g=document.getElementById('heightPatches'); const m=g && g.getScreenCTM(); const svg = (await import('./main/esp-panel-canvas.js')).editorCanvasEl(document); const r = svg.getBoundingClientRect();
    const at = (ex, ey) => [((m.a*ex+m.c*ey+m.e) - r.left) / r.width, ((m.b*ex+m.d*ey+m.f) - r.top) / r.height];
    return JSON.stringify({ tool: H.heightTool(), undo: window.svgEditor?._undoStack?.length ?? -1, a: at(P.widthIn*0.4, P.heightIn/2), b: at(P.widthIn*0.6, P.heightIn/2) }); })()`);
  if (!snap) { checkRow('esp-canvas', names[3], false, 'no paint layer'); return; }
  await js(REPLAY([snap.a, snap.b]));
  const after = await jsJSON(`(async()=>{ const H = await import('./main/height-panel.js'); const R = await import('./core/height/raster.js'); await H.whenHeightIdle(); await new Promise((r)=>setTimeout(r,300));
    const l = H.activePatchLayer(); await R.ensureRasterDecoded(l.raster); const now = R.decodedRaster(l.raster), was = window.__espBefore; let changed = 0;
    for (let i = 0; i < now.length; i++) if (now[i] !== was[i]) changed++; return JSON.stringify({ changed, undo: window.svgEditor?._undoStack?.length ?? -1 }); })()`);
  checkRow('esp-canvas', names[3], snap.tool === 'brush' && after.changed > 0 && after.undo - snap.undo === 1,
    `tool ${snap.tool}; stroke ${snap.a.map((v) => v.toFixed(2))} -> ${snap.b.map((v) => v.toFixed(2))}; ${after.changed} pixels changed, undo +${after.undo - snap.undo}`);
  await shot('esp_canvas_pixel');
}
