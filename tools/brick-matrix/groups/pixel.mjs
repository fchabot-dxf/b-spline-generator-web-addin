// Brick matrix group 'pixel': the Pixel (height) tab's tools in the real app. Declared rows / constants for this group live
// HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
//   1. the STAMP (Fred 2026-11-30, main/height-panel.js HEIGHT_TOOLS 'shapeStamp'): with REAL pointer input (CDP mouse) --
//      arm the Stamp on the rail, open the Shape picker's chip, tap the Star tile, click the canvas once -> the active paint
//      layer changes, every changed pixel inside the star's footprint (core/height/brush.js BRUSH_TIPS.star's own mask at the
//      stamp's size, round the clicked point), and ONE editor undo step.
export const PIXEL_STAMP_ROW = {
  rail: '[data-height-tool="shapeStamp"]', chip: 'height_stampShapeChip', tile: '[data-height-choice="stampShape:star"]', shape: 'star',
  label: 'Shape stamp', // the rail button's name and its panel branch's title (the patch's Relief / Blend branch is "Stamp")
  tolPx: 1.5,  // the footprint's edge allowance, patch pixels (a pixel's centre vs the mask's edge)
  minPixels: 300, // a 0.5 in star at 100 px / in: ~700 pixels
  introducedBy: 'pixel-stamp',
};
//   2. the TEXT tool (owner 2026-12-26, main/height-panel.js HEIGHT_TOOLS 'text'): arm it on the rail, click the canvas (real mouse) ->
//      the focused input opens; type words + an emoji (CDP insertText), Enter -> exactly ONE new Pixel patch, no <text> element, ONE
//      editor undo step.
export const PIXEL_TEXT_ROW = { rail: '[data-height-tool="text"]', input: '#heightTextInput', typed: 'Hi \u{1F54A}', introducedBy: 'pixel-text-tool' };
//   3. the ICON LIBRARY (Fred 2026-12-29, main/height-panel.js HEIGHT_TOOLS 'iconLibrary'): tap its rail button (real mouse) -> the
//      sheet opens; type "cat" (CDP insertText) -> cards; tap the Noto cat face (real mouse) -> the sheet closes and ONE new layer of the
//      selected Pixel feature holds it (no new feature), ONE editor undo step. (Noto from the live asset site.)
export const PIXEL_ICON_ROW = { rail: '[data-height-tool="iconLibrary"]', sheet: '#iconLibOverlay', input: '#iconLibQuery', typed: 'cat',
  tile: '#iconLibGrid .icon-lib-tile[data-source="noto"][data-emoji="\u{1F431}"]', introducedBy: 'icon-library' };
export const rows = [];

let js, jsJSON, send, sleep, shot, checkRow, openEditorTab;
export function bind(ctx) { ({ js, jsJSON, send, sleep, shot, checkRow, openEditorTab } = ctx); }
export async function run() { await runStamp(); await runText(); await runIcon(); }

/** A real mouse press + release at the centre of the element matching `sel` (only when it is what the pointer hits). */
async function tapSelector(sel) {
  const at = await jsJSON(`JSON.stringify((()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return { miss: 'MISSING' };
    if (typeof e.scrollIntoView === 'function') e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r=e.getBoundingClientRect(); if(!r.width || !r.height) return { miss: 'HIDDEN' };
    const x=r.left+r.width/2, y=r.top+r.height/2; const h=document.elementFromPoint(x, y);
    return h && (h===e || e.contains(h)) ? { x, y } : { miss: 'COVERED by ' + (h ? (h.id || String(h.className || h.tagName)) : 'nothing') }; })())`);
  if (at.miss) return at.miss;
  await mouseAt(at.x, at.y);
  return 'ok';
}
async function mouseAt(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
}

// the active paint layer's heights now (decoded), kept on the page as the "before" of the next READ
const SNAP = `(async()=>{ const H = await import('./main/height-panel.js'); const R = await import('./core/height/raster.js'); await H.whenHeightIdle();
  const l = H.activePatchLayer(); if (!l || !l.raster) return JSON.stringify(null); await R.ensureRasterDecoded(l.raster);
  window.__pixelStampBefore = Float32Array.from(R.decodedRaster(l.raster)); return JSON.stringify({ n: window.__pixelStampBefore.length, undo: window.svgEditor?._undoStack?.length ?? -1 }); })()`;
// the board centre's point on the screen (the patch group's own CTM: editor inches -> screen), only where the canvas is hit
async function canvasPoint() {
  return jsJSON(`(async()=>{ const { P } = await import('./core/state.js'); const g=document.getElementById('heightPatches'); const m=g && g.getScreenCTM(); if (!m) return JSON.stringify({ miss: 'no patch group' });
    const ex=P.widthIn/2, ey=P.heightIn/2; const x=m.a*ex+m.c*ey+m.e, y=m.b*ex+m.d*ey+m.f; const h=document.elementFromPoint(x, y);
    const svg=window.svgEditor?._sketchLayer?.node.ownerSVGElement; const onCanvas=!!h && !!svg && (h===svg || svg.contains(h));
    return JSON.stringify(onCanvas ? { x, y, ex, ey } : { miss: 'COVERED by ' + (h ? (h.id || String(h.className || h.tagName)) : 'nothing') }); })()`);
}
// what changed since SNAP, judged against the shape's OWN mask at the stamp's size round the clicked board point
const READ = (pt, tolPx) => `(async()=>{ const H = await import('./main/height-panel.js'); const R = await import('./core/height/raster.js'); const B = await import('./core/height/brush.js');
  const Lm = await import('./core/height/layer.js'); const { P } = await import('./core/state.js'); await H.whenHeightIdle(); await new Promise((r) => setTimeout(r, 300));
  const rec = H.activeHeightLayer(), l = H.activePatchLayer(); if (!rec || !l) return JSON.stringify(null); await R.ensureRasterDecoded(l.raster);
  const now = R.decodedRaster(l.raster), was = window.__pixelStampBefore, cols = l.raster.cols, rows = l.raster.rows;
  const st = H.heightToolSettings('shapeStamp'), tip = B.BRUSH_TIPS[st.shape], sb = B.stampBrush(H.heightBrush(), st);
  const size = rec.sizeIn || { w: P.widthIn, h: P.heightIn }, ppx = cols / size.w, ppy = rows / size.h, Rin = sb.sizeIn / 2;
  const X = ${pt.ex} - P.widthIn / 2, Y = P.heightIn / 2 - ${pt.ey}; const q = Lm.boardToPatchPixel({ ...rec, sizeIn: size }, X, Y);
  const a = (sb.angle - (rec.rotation || 0)) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
  let changed = 0, outside = 0, maxOut = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const k = r * cols + c; if (now[k] === was[k]) continue; changed++;
    const dx = (c - q.c) / ppx, dy = (r - q.r) / ppy; const dd = tip.dist(cs * dx + sn * dy, cs * dy - sn * dx, Rin, 1);
    const allow = Rin + ${tolPx} / Math.min(ppx, ppy); if (dd > allow) { outside++; maxOut = Math.max(maxOut, dd / Rin); } }
  return JSON.stringify({ shape: st.shape, sizeIn: st.sizeIn, changed, outside, maxOut, undo: window.svgEditor?._undoStack?.length ?? -1, centre: [q.c, q.r] }); })()`;

async function runStamp() {
  const T = PIXEL_STAMP_ROW;
  const name = 'Pixel Shape stamp (real pointer): Star picked in the panel, one click -> one star footprint, one undo step';
  await openEditorTab('row:height');
  await js(`(async()=>{ const W=(ms)=>new Promise((r)=>setTimeout(r,ms)); if (!document.querySelector('.height-patch-outline')) { document.getElementById('heightNew')?.click(); await W(1500); } return 1; })()`);
  if (!(await js(`!!document.querySelector(${JSON.stringify(T.rail)})`))) { checkRow('pixel', name, false, '', T.introducedBy); return; }
  const arm = await tapSelector(T.rail); await sleep(500);
  const chip = await tapSelector(`#${T.chip}`); await sleep(500);
  const tile = await tapSelector(T.tile); await sleep(500);
  const picked = await js(`import('./main/height-panel.js').then((H) => H.heightToolSettings('shapeStamp')?.shape + '/' + H.heightTool())`);
  // the label: the rail button's name, the armed branch's title (shown), and no two shown branches with one title
  const names = await jsJSON(`JSON.stringify((()=>{ const b=document.querySelector(${JSON.stringify(T.rail)});
    const shown=[...document.querySelectorAll('[id^="heightBranch_"]:not([id$="_head"]):not([id$="_body"])')].filter((s) => s.style.display !== 'none').map((s) => s.querySelector('.drawer-branch-title')?.textContent || '');
    return { rail: b && b.getAttribute('aria-label'), branch: document.querySelector('#heightBranch_shapeStamp .drawer-branch-title')?.textContent || null, shown }; })())`);
  const labelOk = names.rail === T.label && names.branch === T.label && names.shown.includes(T.label) && new Set(names.shown).size === names.shown.length;
  await shot('pixel_stamp_picked');
  const before = await jsJSON(SNAP);
  const pt = await canvasPoint();
  if (!pt.miss) { await mouseAt(pt.x, pt.y); await sleep(800); }
  const after = pt.miss ? null : await jsJSON(READ(pt, T.tolPx));
  await shot('pixel_stamp_clicked');
  const ok = arm === 'ok' && chip === 'ok' && tile === 'ok' && picked === `${T.shape}/shapeStamp` && labelOk && !!before && !!after && after.shape === T.shape
    && after.changed >= T.minPixels && after.outside === 0 && after.undo === before.undo + 1;
  checkRow('pixel', name, ok, `arm ${arm}, chip ${chip}, tile ${tile}, picked ${picked}; label rail '${names.rail}', branch '${names.branch}', shown [${names.shown.join(' | ')}]; canvas ${pt.miss || 'ok'}; ${after ? `${after.changed} px changed, ${after.outside} outside the ${after.shape} footprint (worst ${after.maxOut.toFixed(3)} R), undo ${before.undo} -> ${after.undo}` : 'no read'}`);
}

const COUNTS = `(async()=>{ const H = await import('./main/height-panel.js'); const { P } = await import('./core/state.js'); await H.whenHeightIdle();
  const a = H.activeHeightLayer();
  return JSON.stringify({ patches: (P.heightLayers || []).length, active: a ? a.id : null, activeLayers: a ? (Array.isArray(a.layers) ? a.layers.length : 1) : 0, texts: window.svgEditor?._sketchLayer?.node.querySelectorAll('text').length ?? -1, undo: window.svgEditor?._undoStack?.length ?? -1 }); })()`;
async function key(type, k, code, vk, text) { await send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(text ? { text } : {}) }); }

async function runText() {
  const T = PIXEL_TEXT_ROW;
  // owner 2026-12-29 ("I create a feature and select it to add the text into it"): with a Pixel feature selected the words are a NEW
  // LAYER of it (no new feature); a new feature only when there is none
  const name = 'Pixel Text tool (real pointer + keyboard): tap the board, type words + an emoji, Enter -> ONE new layer of the selected Pixel feature (no new feature), no text element, one undo step';
  await openEditorTab('row:height');
  await js(`(async()=>{ const W=(ms)=>new Promise((r)=>setTimeout(r,ms)); if (!document.querySelector('.height-patch-outline')) { document.getElementById('heightNew')?.click(); await W(1500); } return 1; })()`);
  if (!(await js(`!!document.querySelector(${JSON.stringify(T.rail)})`))) { checkRow('pixel', name, false, '', T.introducedBy); return; }
  const arm = await tapSelector(T.rail); await sleep(500);
  const before = await jsJSON(COUNTS);
  const pt = await canvasPoint();
  if (!pt.miss) { await mouseAt(pt.x, pt.y); await sleep(600); }
  const focused = await js(`(()=>{ const i=document.querySelector(${JSON.stringify(T.input)}); return !!i && document.activeElement===i; })()`);
  await shot('pixel_text_input');
  if (focused) { await send('Input.insertText', { text: T.typed }); await sleep(200); await key('rawKeyDown', 'Enter', 'Enter', 13); await key('char', 'Enter', 'Enter', 13, '\r'); await key('keyUp', 'Enter', 'Enter', 13); await sleep(1500); }
  const after = await jsJSON(COUNTS);
  const gone = await js(`!document.querySelector(${JSON.stringify(T.input)})`);
  await shot('pixel_text_baked');
  const ok = arm === 'ok' && !pt.miss && !!focused && gone && !!before && !!after && !!before.active && after.patches === before.patches && after.active === before.active
    && after.activeLayers === before.activeLayers + 1 && after.texts === before.texts && after.undo === before.undo + 1;
  checkRow('pixel', name, ok, `arm ${arm}; canvas ${pt.miss || 'ok'}; input focused ${focused}, gone after Enter ${gone}; ${after ? `patches ${before && before.patches} -> ${after.patches}, selected ${before && before.active} -> ${after.active} layers ${before && before.activeLayers} -> ${after.activeLayers}, text elements ${before && before.texts} -> ${after.texts}, undo ${before && before.undo} -> ${after.undo}` : 'no read'}`);
}

async function runIcon() {
  const T = PIXEL_ICON_ROW;
  const name = 'Pixel Icon library (real pointer + keyboard): tap the rail button, type "cat", tap the Noto cat face -> the sheet closes, ONE new layer of the selected Pixel feature (no new feature), one undo step';
  await openEditorTab('row:height');
  await js(`(async()=>{ const W=(ms)=>new Promise((r)=>setTimeout(r,ms)); if (!document.querySelector('.height-patch-outline')) { document.getElementById('heightNew')?.click(); await W(1500); } return 1; })()`);
  if (!(await js(`!!document.querySelector(${JSON.stringify(T.rail)})`))) { checkRow('pixel', name, false, '', T.introducedBy); return; }
  const before = await jsJSON(COUNTS);
  const open = await tapSelector(T.rail); await sleep(1500);
  const shown = await js(`!!document.querySelector(${JSON.stringify(T.sheet)})`);
  if (shown) { await js(`(()=>{ const i=document.querySelector(${JSON.stringify(T.input)}); if (i) i.focus(); return 1; })()`); await send('Input.insertText', { text: T.typed }); await sleep(1500); }
  await shot('pixel_icon_library_cat');
  const pick = shown ? await tapSelector(T.tile) : 'no sheet';
  let after = null;
  for (let i = 0; i < 20; i++) { await sleep(500); after = await jsJSON(COUNTS); if (after && before && after.undo > before.undo) break; }
  const closed = await js(`!document.querySelector(${JSON.stringify(T.sheet)})`);
  await shot('pixel_icon_placed');
  const ok = open === 'ok' && shown && pick === 'ok' && closed && !!before && !!after && !!before.active && after.patches === before.patches && after.active === before.active
    && after.activeLayers === before.activeLayers + 1 && after.undo === before.undo + 1;
  checkRow('pixel', name, ok, `rail ${open}; sheet ${shown}; tile ${pick}; closed ${closed}; ${after ? `patches ${before && before.patches} -> ${after.patches}, selected ${before && before.active} -> ${after.active} layers ${before && before.activeLayers} -> ${after.activeLayers}, undo ${before && before.undo} -> ${after.undo}` : 'no read'}`);
}
