// Brick matrix group 'layers': bricks on layers.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

import { CLEAR_MENU } from './clear.mjs';

// ---- bricks on layers (F35 item 22 slice 3, seat 37 fb-app bb9e664): Wall / Frame / Brush land on the ACTIVE layer
// beside art (a fresh board gets no Bricks layer); a brick element moves with "Move to layer"; a layer's carve covers
// its bricks; Clear Bricks / Clear Artwork split by node, not by layer. 37's seven rows (run.mjs runBrickLayers).
export const BRICK_LAYERS = {
  // the editor layer stack (Fred 2026-11-24): '+ Add layer' > Draw adds a layer; a row's ⋯ menu holds the old row's carve
  addChip: 'editorLayerStackAddBtn', addDraw: 'editorLayerStackAdd_draw', wallTool: 'brickTool_wall', selectTool: 'toolSelect',
  menuMove: 'Move to layer', menuNewLayer: 'New layer…', // the context menu's own labels (editor-context-menu.js)
  carveItem: 'Stamp into the surface (3D)', framePreset: 'brickFramePreset_none', // a frame change that always leaves a wall
  artworkTab: 'row:draw',
  clears: CLEAR_MENU.options.filter((o) => o.item === 'editorClear_bricks' || o.item === 'editorClear_artwork'),
  stroke: [[0.3, 0.5], [0.5, 0.56], [0.7, 0.5]],
  introducedBy: 'bb9e664',
  // F35 item 40 (Fred: "We don't see layers still"), since the editor layer stack (2026-11-24): the stack lists every layer
  // ABOVE the Brick panel, with a tool picked too; a new wall still goes on its own Wall layer, whichever layer is active
  brickTab: { stack: 'editorLayerStackList', wallTool: 'brickTool_wall', generate: 'brickGenerate' },
  // Fred 2026-11-30 ("add the toggle on the layers"): the ⋯ entries declared `row` (main/layer-stack.js EDITOR_ROW_MENU) as
  // icons on the editor row: edStackTog_<entry id>_<row id part>
  rowToggle: (entry, layerId) => `edStackTog_${entry}_layer_${String(layerId).replace(/[^A-Za-z0-9_-]/g, '_')}`,
};

// ---- the runner, moved verbatim from run.mjs. Its page / CDP helpers are run.mjs's own, bound once by
// groups/index.mjs bindGroups(ctx) before the first runner runs.
let sleep, send, js, jsJSON, click, exists, heightsSettled, editorOpen, apply, rows, record, waitApp, seedClearBoard, checkRow, openEditorTab, reloadWithStorage, key, drag, go, realTap, pickLayerRow;
export function bind(ctx) { ({ sleep, send, js, jsJSON, click, exists, heightsSettled, editorOpen, apply, rows, record, waitApp, seedClearBoard, checkRow, openEditorTab, reloadWithStorage, key, drag, go, realTap, pickLayerRow } = ctx); }
export async function run() { await runBrickLayers(); }

// ---------------------------------------------------------------- bricks on layers (BRICK_LAYERS above)
// F35 item 22 slice 3 (37, fb-app bb9e664): Wall / Frame / Brush land on the ACTIVE layer beside art; a fresh board
// gets no Bricks layer. Read the app's own contract: brick nodes = layers.js isBrickToolNode, never a layer's name.
function layersState() {
  return `(async()=>{ const L = await import('./editor/layers.js'); const ed = window.svgEditor; const n = ed._sketchLayer.node;
    const all = (sel) => [...n.querySelectorAll(sel)];
    const ids = (sel) => [...new Set(all(sel).map((e) => String(e.getAttribute('data-layer'))))];
    const h = (str) => { let x = 5381; for (let i = 0; i < str.length; i++) x = ((x * 33) ^ str.charCodeAt(i)) >>> 0; return x.toString(36); };
    const polys = (sel) => h(all(sel).map((e) => e.getAttribute('points') || e.getAttribute('d') || '').sort().join('|'));
    const art = [...n.children].filter((e) => !L.isBrickToolNode(e) && !e.hasAttribute('data-brick-record'));
    return JSON.stringify({ active: String(ed._activeLayer), layers: (ed._layers || []).map((l) => ({ id: String(l.id), name: l.name, carve: l.carve !== false, holdsBricks: !!l.holdsBricks, brickKind: l.brickKind || null })),
      wall: ids('[data-brick="wall"]'), wallN: all('[data-brick="wall"]').length, wallPolys: polys('[data-brick="wall"]'),
      frame: ids('[data-brick="frame"]'), frameN: all('[data-brick="frame"]').length,
      record: ids('[data-brick-record="wall-full"]'),
      brush: ids('[data-brick="brush"]'), brushN: all('[data-brick="brush"]').length, spine: ids('[data-brick="brush-spine"]'),
      artN: art.length, artLayers: [...new Set(art.map((e) => String(e.getAttribute('data-layer'))))],
      undo: (ed._history || ed._undoStack || []).length }); })()`;
}
async function layersRead() {
  // the editor must exist before the probe reads it (under --parallel load a reload can leave it booting: measured on the
  // grey-sets gate, "Cannot read properties of undefined (reading '_sketchLayer')", 8 of 10 rows reported)
  for (let i = 0; i < 30 && !(await js('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  return jsJSON(layersState());
}
// The context menu acts on the SELECTION (editor-context-menu.js bindContextMenu): pick the brick with plain Select IN
// THE BRICK TAB, then right-click it. Fred 2026-10-10 (EDITOR_TAB_SELECTABLE): a brick is selected only in the Brick
// tab -- this used to pick it with the Artwork tab's Select tool, which the rule now refuses. Esc is the user's way back
// to plain Select in any tab (global-events.js returnToSelect).
async function rightClickBrick(kind) {
  await openEditorTab('row:brick');
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(500);
  // F35 item 64: bricks sit on their kind's own layer, usually NOT the active one, and an inactive layer takes no art-tool
  // pointer events (.inactive-layer) -- so, like a user, activate the brick's layer first (its row in the Layers list)
  const brickLayer = await js(`(()=>{ const n=window.svgEditor._sketchLayer.node.querySelector('[data-brick="${kind}"]'); return n ? n.getAttribute('data-layer') : ''; })()`);
  if (brickLayer) await pickLayerById(brickLayer); // its row in the editor layer stack (a Brick part: a sub-row of Bricks)
  await sleep(400);
  const at = await jsJSON(`JSON.stringify((()=>{ const ns=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="${kind}"]')];
    for (const n of ns) { const r=n.getBoundingClientRect(); const x=r.left+r.width/2, y=r.top+r.height/2; if (document.elementFromPoint(x,y)===n) return {x,y}; } return null; })())`);
  if (!at) return false;
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(500);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'right', buttons: 2, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'right', buttons: 0, clickCount: 1 });
  await sleep(700);
  return true;
}
async function menuRow(label) {
  return js(`(()=>{ const b=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r)=>(r.querySelector('.context-menu-row-label')?.textContent||'').trim()===${JSON.stringify(label)}); if(!b) return 'missing'; b.click(); return 'ok'; })()`);
}
// ---- the editor layer stack (Fred 2026-11-24): a layer is reached by ITS row -- a Brick part is a sub-row of the Bricks row,
// folded open by its caret first -- and its old row buttons (carve, ...) are its ⋯ menu's items; all with REAL input
const layerRowId = (layerId) => js(`(()=>{ const k=${JSON.stringify(String(layerId))}.replace(/[^A-Za-z0-9_-]/g, '_');
  const own=document.getElementById('edStackRow_layer_' + k); if (own) return own.id; const sub=document.getElementById('edStackRow_bricks__' + k); return sub ? sub.id : ''; })()`);
async function openSubRows(rowId) {
  const caret = await js(`(()=>{ const r=document.getElementById(${JSON.stringify(rowId)}); const card=r && r.closest('.ed-stack-card');
    if (!card || !r.closest('.ed-stack-subs') || card.classList.contains('subs-open')) return ''; const c=card.querySelector('[data-ed-caret]'); if (!c) return ''; c.id=c.id || '__mxCaret'; return c.id; })()`);
  if (caret) { await realTap(caret); await sleep(300); }
}
async function pickLayerById(layerId) {
  if (!(await editorOpen())) await click('viewMode_2d', 2500);
  const id = await layerRowId(layerId);
  if (!id) return 'no row';
  await openSubRows(id);
  const r = await realTap(id); await sleep(500);
  return r;
}
async function layerMenu(layerId, label) {
  if (!(await editorOpen())) await click('viewMode_2d', 2500);
  const id = await layerRowId(layerId);
  if (!id) return 'no row';
  await openSubRows(id);
  const a = await realTap(`edStackMenu_${id.slice('edStackRow_'.length)}`); await sleep(600);
  if (a !== 'ok') return `menu ${a}`;
  const item = await js(`(()=>{ const b=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r)=>(r.querySelector('.context-menu-row-label')?.textContent||'').trim()===${JSON.stringify(label)}); if(!b) return ''; b.id='__mxMenuRow'; return b.id; })()`);
  if (!item) return 'no item';
  const r = await realTap(item); await sleep(600);
  return r;
}
/** '+ Add layer' > Draw, with real input: a new drawing layer, the active one (its row selected: the Draw tools). */
async function addDrawLayer() {
  const a = await realTap(BRICK_LAYERS.addChip); await sleep(500);
  const b = await realTap(BRICK_LAYERS.addDraw); await sleep(1500);
  return a === 'ok' && b === 'ok' ? 'ok' : `add ${a}/${b}`;
}

// the layer stack: a fresh board has NO layer now (it had an empty, active "Layer 1"). Rows 7 + 8 need a drawing layer next
// to the one they add (a second one to pick / move to): set up through the app's own addLayer (a Brick part -- the Wall the
// Bricks row added -- is not one); the checks are unchanged.
const ensureLayer1 = () => js(`import('./editor/layers.js').then((L) => { const ed = window.svgEditor; if (!ed._layers.some((l) => !l.brickKind)) L.setActiveLayer(ed, L.addLayer(ed, { skipUndo: true }).id); return ed._layers.length; })`);

async function runBrickLayers() {
  const B = BRICK_LAYERS;
  await reloadWithStorage({}); // a FRESH board (no saved session): slice 3's contract is about new boards
  if (!(await editorOpen())) await click('viewMode_2d', 2500);
  // slice 3's own marker: layers.js isBrickToolNode (a build before it has the layer UI but a Bricks layer)
  if (!(await js(`import('./editor/layers.js').then((L) => !!L.isBrickToolNode)`))) { checkRow('layers', 'Fresh board: bricks on the active layer', false, '', B.introducedBy); return; }
  // read BEFORE the Bricks row is added: a fresh board reaches the Brick tools by '+ Add layer' > Brick (the Wall's layer)
  const s0 = await layersRead();
  await openEditorTab('row:brick');
  await click('brickTool_wall', 800); await click('brickGenerate', 2000);
  await click('brickTool_frame', 800); await click('brickGenerate', 2000);
  // 1. F35 item 64 (supersedes slice 3's "on the active layer"): a fresh board: Wall + Frame each land on their KIND's
  // own layer, created on first use ("Wall", "Frame"); the active layer is untouched; no legacy holdsBricks layer
  const s1 = await layersRead();
  const kindId = (st, kind) => (st.layers.find((l) => l.brickKind === kind) || {}).id;
  checkRow('layers', 'Fresh board: Wall + Frame each on their own kind layer (item 64)',
    s1.wallN > 0 && s1.frameN > 0 && s1.wall.length === 1 && s1.wall[0] === kindId(s1, 'wall') && s1.frame.length === 1 && s1.frame[0] === kindId(s1, 'frame')
      && s1.layers.length === s0.layers.length + 2 && s1.active === s0.active && !s1.layers.some((l) => l.holdsBricks),
    `active ${s0.active} -> ${s1.active}; wall on ${s1.wall} (Wall = ${kindId(s1, 'wall')}), frame on ${s1.frame} (Frame = ${kindId(s1, 'frame')}); layers ${s0.layers.length} -> ${s1.layers.length}`);
  // 2. Move to layer -> New layer...: the whole wall + its record move, the frame stays; one undo step brings it back
  let moved = false, detail = '';
  if (await rightClickBrick('wall')) {
    const a = await menuRow(B.menuMove); await sleep(500);
    const b = await menuRow(B.menuNewLayer); await sleep(1500);
    detail = `menu: ${a}/${b}`;
    moved = a === 'ok' && b === 'ok';
  } else detail = 'no wall brick under the pointer';
  const s2 = await layersRead();
  const newLayer = s2.layers.find((l) => !s1.layers.some((o) => o.id === l.id));
  const movedOk = moved && !!newLayer && s2.wall.length === 1 && s2.wall[0] === newLayer.id && s2.record.length === 1 && s2.record[0] === newLayer.id && s2.frame.join() === s1.frame.join() && s2.wallN === s1.wallN;
  checkRow('layers', 'Move to layer -> New layer: the wall + its record move, the frame stays',
    movedOk, `${detail}; new layer ${newLayer ? newLayer.id : 'NONE'}; wall on ${s2.wall} (${s2.wallN}), record on ${s2.record}, frame on ${s2.frame}`);
  if (movedOk) {
    await key('z'); await sleep(1200);
    const su = await layersRead();
    checkRow('layers', 'Move to layer: one undo puts the wall back', su.wall.join() === s1.wall.join() && su.record.join() === s1.wall.join(),
      `after one undo: wall on ${su.wall}, record on ${su.record}`);
    await key('y'); await sleep(1200); // redo: the wall on its new layer again, for the rows below
    const sr = await layersRead();
    if (sr.wall.join() !== s2.wall.join()) { await rightClickBrick('wall'); await menuRow(B.menuMove); await sleep(400); await menuRow(newLayer.name); await sleep(1500); }
  }
  await openEditorTab('row:brick');
  // 3. a frame change re-lays the wall ON its new layer
  const s3a = await layersRead();
  await click('brickTool_frame', 800); await click(B.framePreset, 2500);
  const s3 = await layersRead();
  checkRow('layers', 'A frame change re-lays the wall on its own layer', s3.wallPolys !== s3a.wallPolys && s3.wall.join() === s3a.wall.join() && s3.wallN > 0,
    `wall re-laid ${s3.wallPolys !== s3a.wallPolys}, on ${s3a.wall} -> ${s3.wall}`);
  // 4. that layer's carve off moves the 3D; on again -> the 3D exactly as before
  const wallLayer = s3.wall[0];
  await apply(); const Z0 = await heightsSettled(null);
  await openEditorTab('row:brick');
  const c1 = await layerMenu(wallLayer, B.carveItem); await apply(); const Z1 = await heightsSettled(Z0);
  await openEditorTab('row:brick');
  const c2 = await layerMenu(wallLayer, B.carveItem); await apply(); const Z2 = await heightsSettled(Z1);
  checkRow('layers', 'The wall layer carve off -> 3D changes; on -> 3D identical', c1 === 'ok' && c2 === 'ok' && Z1 !== Z0 && Z2 === Z0,
    `carve toggles ${c1}/${c2}; 3D ${Z0} -> off ${Z1} -> on ${Z2}`);
  // 5. save + reload: the same layer per kind, carve kept, nothing re-laid
  await openEditorTab('row:brick');
  await layerMenu(wallLayer, B.carveItem); // carve OFF for the round trip
  await apply(); await heightsSettled(null);
  const s5a = await layersRead();
  await sleep(1500);
  await send('Page.reload', {}); await waitApp();
  if (!(await editorOpen())) await click('viewMode_2d', 2500);
  for (let i = 0; i < 30 && !(await js('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  const s5 = await layersRead();
  const carveOf = (s, id) => (s.layers.find((l) => l.id === id) || {}).carve;
  checkRow('layers', 'Save + reload: layers per kind, carve, nothing re-laid',
    s5.wall.join() === s5a.wall.join() && s5.frame.join() === s5a.frame.join() && carveOf(s5, wallLayer) === false && s5.wallPolys === s5a.wallPolys,
    `wall ${s5a.wall} -> ${s5.wall}, frame ${s5a.frame} -> ${s5.frame}, wall-layer carve ${carveOf(s5, wallLayer)}, wall ${s5.wallPolys === s5a.wallPolys ? 'identical' : 'RE-LAID'}`);
  await layerMenu(wallLayer, B.carveItem); await apply(); await heightsSettled(null); // carve back on
  // 6. Clear -> Bricks takes every brick and leaves the art on the same layer; Clear -> Artwork leaves a brick layer
  for (const o of B.clears) {
    await reloadWithStorage({}); // the defaults, not the rows above's frame preset
    const f0 = await seedClearBoard();
    const sa = await layersRead();
    await go(o.tab, 800); await click(CLEAR_MENU.button, 600); await click(o.item, 1500); await sleep(2500);
    const sb = await layersRead();
    if (o.item === 'editorClear_bricks') {
      const shared = sa.artLayers.some((id) => sa.wall.includes(id));
      // item 64: the wall sits on its own kind layer, so art and bricks no longer share a layer by default (shared is reported)
      checkRow('layers', 'Clear Bricks: every brick goes, the art on its layer stays', sa.wallN > 0 && sb.wallN === 0 && sb.frameN === 0 && sb.brushN === 0 && sb.artN === sa.artN,
        `art on ${sa.artLayers}, wall on ${sa.wall} (shared ${shared}); bricks ${sa.wallN + sa.frameN} -> ${sb.wallN + sb.frameN + sb.brushN}; art ${sa.artN} -> ${sb.artN}`);
    } else {
      const kept = sa.wall.every((id) => sb.layers.some((l) => l.id === id));
      checkRow('layers', 'Clear Artwork: a layer holding bricks stays, with its bricks', kept && sa.wallN > 0 && sb.wallN === sa.wallN && sb.wall.join() === sa.wall.join() && sb.artN === 0,
        `wall layer kept ${kept}; wall ${sa.wallN} -> ${sb.wallN} on ${sb.wall}; art ${sa.artN} -> ${sb.artN}`);
    }
    void f0;
  }
  // 7. F35 item 64: a Brush stroke with Layer 2 active goes on the "Brush" kind layer (was: the active Layer 2), spine and
  // bricks; moving one brick moves the spine and every piece
  await reloadWithStorage({});
  await openEditorTab('row:brick');
  await ensureLayer1();
  await addDrawLayer(); // the second drawing layer, the active one
  const s7a = await layersRead();
  const layer2 = s7a.active;
  await openEditorTab('row:brick'); // the Bricks row: its tools (the active layer stays)
  await click('brickTool_brush', 900);
  await drag(B.stroke); await sleep(1500);
  const s7 = await layersRead();
  const brushId = (s7.layers.find((l) => l.brickKind === 'brush') || {}).id;
  checkRow('layers', 'A Brush stroke goes on the Brush kind layer (item 64), spine and bricks',
    s7.brushN > 0 && !!brushId && brushId !== layer2 && s7.brush.length === 1 && s7.brush[0] === brushId && s7.spine.length === 1 && s7.spine[0] === brushId && s7a.layers.length >= 2,
    `active ${layer2} of ${s7a.layers.length} layers; Brush layer ${brushId}; bricks (${s7.brushN}) on ${s7.brush}, spine on ${s7.spine}`);
  const layer1 = s7a.layers.find((l) => l.id !== layer2 && !l.brickKind);
  let m7 = 'no brush piece under the pointer';
  if (layer1 && await rightClickBrick('brush')) { const a = await menuRow(B.menuMove); await sleep(400); const b = await menuRow(layer1.name); await sleep(1500); m7 = `menu ${a}/${b}`; }
  const s7b = await layersRead();
  checkRow('layers', 'Move one brush piece to Layer 1: its spine and every piece follow',
    !!layer1 && s7b.brushN === s7.brushN && s7b.brush.join() === layer1.id && s7b.spine.join() === layer1.id,
    `${m7}; bricks (${s7b.brushN}) on ${s7b.brush}, spine on ${s7b.spine} (Layer 1 = ${layer1 ? layer1.id : 'none'})`);
  if (await editorOpen()) await apply();
  // 8. F35 item 40, since the editor layer stack: with a tool picked, the stack lists the layers ABOVE the Brick panel;
  // a drawing layer picked (the active one), then the Bricks row: a new wall still goes on its own Wall layer
  const T = B.brickTab;
  if (!(await js(`fetch('./bspline_gen_palette.html').then(r=>r.text()).then(t=>t.includes('id="${T.stack}"'))`))) {
    checkRow('layers', 'Brick tab: the layers show with a tool, a picked row takes the lay', false, '', 'F35 item 40'); return;
  }
  await reloadWithStorage({});
  await openEditorTab(B.artworkTab); await ensureLayer1(); await addDrawLayer();
  const pick = String(await js('String(window.svgEditor._activeLayer)'));
  await openEditorTab('row:brick'); await click(T.wallTool, 900);
  const vis = await jsJSON(`JSON.stringify((()=>{ const l=document.getElementById(${JSON.stringify(T.stack)}); const r=l.getBoundingClientRect(); const panel=document.getElementById('editorBrickPanel');
    const rows=[...l.querySelectorAll('[data-ed-select]')].map((e)=>e.id); const sel=document.querySelector('#${T.stack} > [data-stack-key="bricks"]');
    return { above: !!panel && panel.offsetParent !== null && r.bottom <= panel.getBoundingClientRect().top + 1, shown: l.offsetParent !== null && r.height > 0, rows: rows.length,
      bricksSelected: !!sel && sel.classList.contains('is-selected'), active: String(window.svgEditor._activeLayer) }; })())`);
  await click(T.generate, 2000);
  const on = await jsJSON(`JSON.stringify([...new Set([...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="wall"]')].map((n)=>n.getAttribute('data-layer')))])`);
  const wallKind = (await layersRead()).layers.find((l) => l.brickKind === 'wall');
  checkRow('layers', 'Brick tab: the layers show with a tool; a new wall goes on the Wall layer, not the picked row',
    vis.above && vis.shown && vis.rows >= 3 && vis.bricksSelected && vis.active === pick && !!wallKind && on.length === 1 && on[0] === wallKind.id && wallKind.id !== pick,
    `stack above the Brick panel ${vis.above}, shown ${vis.shown}, rows ${vis.rows}, Bricks selected ${vis.bricksSelected}; active ${vis.active} (picked ${pick}): wall on ${on} (Wall = ${wallKind ? wallKind.id : 'none'})`);
  if (await editorOpen()) await apply();
  // 9. Fred 2026-11-27 (draw cant be deleted ... can we open with none?): a fresh board's stack has NO Draw row; a lone Draw layer
  // added by hand offers Delete in its menu, and deleting it leaves no layer (nothing re-creates one)
  await reloadWithStorage({});
  if (!(await editorOpen())) await click('viewMode_2d', 2500);
  const drawRows = () => js(`document.querySelectorAll('[id^="edStackRow_layer_"]').length`);
  const fresh = await drawRows();
  await addDrawLayer();
  const lone = (await layersRead()).layers.filter((l) => !l.brickKind);
  const loneId = lone.length === 1 ? lone[0].id : '';
  const del = loneId ? await layerMenu(loneId, 'Delete') : 'no lone layer';
  await sleep(600);
  const after = await layersRead();
  checkRow('layers', 'Draw layer: a fresh board has none; the only one can be deleted, leaving none',
    fresh === 0 && !!loneId && del === 'ok' && after.layers.length === 0 && (await drawRows()) === 0,
    `fresh Draw rows ${fresh}; lone layer ${loneId || 'none'}; Delete tap ${del}; layers after ${after.layers.length}`);
  // 10. Fred 2026-11-27 (bricks cant be deleted): the Bricks row's menu > Delete removes every brick + brick layer; one Ctrl+Z restores
  await reloadWithStorage({});
  await openEditorTab('row:brick');
  await click('brickTool_wall', 800); await click('brickGenerate', 2000);
  const b0 = await layersRead();
  const m = await realTap('edStackMenu_bricks'); await sleep(600);
  const item = await js(`(()=>{ const b=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r)=>(r.querySelector('.context-menu-row-label')?.textContent||'').trim()==='Delete'); if(!b) return ''; b.id='__mxMenuRow'; return b.id; })()`);
  const d = item ? await realTap(item) : 'no Delete item'; await sleep(1200);
  const b1 = await layersRead();
  await key('z'); await sleep(1500);
  const b2 = await layersRead();
  checkRow('layers', 'Bricks row > Delete: every brick + brick layer goes; one undo brings them back',
    m === 'ok' && d === 'ok' && b0.wallN > 0 && b1.wallN === 0 && !b1.layers.some((l) => l.brickKind) && b2.wallN === b0.wallN && b2.layers.filter((l) => l.brickKind).length === b0.layers.filter((l) => l.brickKind).length,
    `menu ${m}, Delete ${d}; wall bricks ${b0.wallN} -> ${b1.wallN} -> undo ${b2.wallN}; brick layers ${b0.layers.filter((l) => l.brickKind).length} -> ${b1.layers.filter((l) => l.brickKind).length} -> ${b2.layers.filter((l) => l.brickKind).length}`);
  // 11. the FEATURE stack's one card (main/layer-stack.js stackCard) -- owner 2026-11-28: the editor's rows do NOT expand
  // their fields; the shared fields stay in the editor's panel below. With the Bricks row selected the stack holds no card
  // row; with a Vector row selected the Draw tab's OWN Relief (its Stamp branch) is on screen, never superseded, and REAL
  // taps on it write the layer's own field (Carved: depth below 0; Raised: back above 0). (The Brick tab has no Relief
  // control of its own in the editor -- on origin/main neither: the bricks' Relief is the sidebar Bricks card's.)
  await openEditorTab('row:brick'); await sleep(800);
  const bk = await jsJSON(`JSON.stringify((()=>{ const c=document.querySelector('#editorLayerStackList > [data-stack-key="bricks"]');
    return { selected: !!c && c.classList.contains('is-selected'), cardRows: document.querySelectorAll('#editorLayerStackList [data-card-row-wrap]').length }; })())`);
  await openEditorTab('row:draw'); await sleep(800);
  const head = await js(`(()=>{ const h=document.getElementById('drawBranch_stamp_head'); const b=document.getElementById('drawBranch_stamp_body'); return h && b && !b.getClientRects().length ? 'closed' : (h ? 'open' : 'none'); })()`);
  if (head === 'closed') { await realTap('drawBranch_stamp_head'); await sleep(600); }
  const depth = () => js(`(()=>{ const ed=window.svgEditor; const l=(ed._layers||[]).find((x)=>String(x.id)===String(ed._activeLayer)); return l ? Number(l.depth) : null; })()`);
  const tw = await jsJSON(`JSON.stringify((()=>{ const t=document.getElementById('stampReliefToggle'); return { onScreen: !!t && t.getClientRects().length > 0, superseded: !!t && t.hasAttribute('data-card-superseded'),
    cardRows: document.querySelectorAll('#editorLayerStackList [data-card-row-wrap]').length }; })())`);
  const d0 = await depth();
  // centred in its panel first: at 'nearest' the panel's sticky tool row (#editorToolbarArtwork) covers it
  const centre = (id) => js(`(()=>{ document.getElementById(${JSON.stringify(id)})?.scrollIntoView({ block: 'center' }); return 1; })()`);
  await centre('stampBtnReliefCarved'); await sleep(400);
  const rc1 = await realTap('stampBtnReliefCarved'); await sleep(1500); const d1 = await depth();
  await centre('stampBtnReliefRaised'); await sleep(400);
  const rc2 = await realTap('stampBtnReliefRaised'); await sleep(1500); const d2 = await depth();
  checkRow('layers', 'Feature stack: editor rows keep no fields; the panel\'s own Relief shows and works',
    bk.selected && bk.cardRows === 0 && tw.cardRows === 0 && tw.onScreen && !tw.superseded && rc1 === 'ok' && rc2 === 'ok' && d0 > 0 && d1 < 0 && d2 > 0,
    `Bricks row selected ${bk.selected}, card rows in the stack ${bk.cardRows}; Vector row: card rows ${tw.cardRows}, Draw tab Relief on screen ${tw.onScreen} (superseded ${tw.superseded}, Stamp branch ${head}); Carved tap ${rc1} depth ${d0} -> ${d1}; Raised tap ${rc2} -> ${d2}`);
  if (await editorOpen()) await apply();
  // 12. the sidebar (owner 2026-11-28, "every feature card can collapse"): the Wood frame row first (no drag handle, a gap
  // under it); every row's chevron (a REAL tap) folds the WHOLE feature (Fred 2026-11-30, STACK_VIEWS 'featureFold') --
  // open <-> closed, whatever it started as (a feature just added lands with its card open) -- its glyph and aria-expanded
  // saying which (▾ / ▸): open = its inner layers (the Bricks' parts) FIRST, then its card; closed = the row only; a second
  // tap puts it back; nothing is written (the stack order stays as it was)
  await js(`import('./main/sidebar-tabs.js').then((m) => { m.revealSidebarSection('panel-layers'); return 1; })`); await sleep(500);
  const side = () => jsJSON(`JSON.stringify((()=>{ const l=document.getElementById('layerStackList'); const f=l.firstElementChild;
    const rows=[...l.children].filter((c)=>c.dataset.stackFixed || (c.dataset.stackKey && c.dataset.stackKey !== 'thicken'));
    return { first: f ? (f.dataset.stackFixed || f.dataset.stackKey) : null, handle: !!(f && f.querySelector('.layer-card-handle')), gap: !!(f && f.classList.contains('stack-fixed-gap')),
      rows: rows.map((c, i)=>{ const b=c.querySelector(':scope > .layer-card-head > .layer-card-fold'); if (b) b.id='__mxFold' + i;
        const open = c.dataset.stackType === 'stl' ? c.classList.contains('stl-card-open') : !c.classList.contains('collapsed');
        const subs=c.querySelector(':scope > .ed-stack-subs'), kids=[...c.children].map((k)=>k.classList.contains('ed-stack-subs') ? 'inner' : k.classList.contains('layer-card-body') ? 'card' : 'head').join(',');
        return { key: c.dataset.stackFixed || c.dataset.stackKey, fold: b ? b.id : '', glyph: b ? b.textContent : '', exp: b ? b.getAttribute('aria-expanded') : '', open,
          inner: subs && subs.getClientRects().length ? subs.querySelectorAll('.ed-stack-sub').length : 0, kids, chevPx: b ? parseFloat(getComputedStyle(b).fontSize) : 0 }; }) }; })())`);
  const order0 = await js(`import('./core/state.js').then((m) => JSON.stringify(m.P.layerOrder ?? null))`);
  const s0s = await side();
  const per = [];
  for (const r0 of s0s.rows) {
    // re-read right before its taps: one card is open at a time, so an earlier row's tap may have closed this one
    const r = (await side()).rows.find((x) => x.key === r0.key) || r0;
    const tA = r.fold ? await realTap(r.fold) : 'no chevron'; await sleep(500);
    const a = (await side()).rows.find((x) => x.key === r.key) || {};
    const tB = a.fold ? await realTap(a.fold) : 'no chevron'; await sleep(500);
    const b = (await side()).rows.find((x) => x.key === r.key) || {};
    const says = (x) => x.glyph === (x.open ? '▾' : '▸') && x.exp === String(!!x.open); // the chevron shows the card's state
    // the Bricks: open = its parts (inner rows) shown, before its card; closed = none; every other row: no inner rows
    const inner = (x) => (x.key === 'bricks' && x.open ? x.inner > 0 && x.kids === 'head,inner,card' : x.inner === 0);
    per.push({ key: r.key, ok: says(r) && tA === 'ok' && a.open === !r.open && says(a) && tB === 'ok' && b.open === r.open && says(b) && inner(r) && inner(a) && inner(b) && a.chevPx >= 24,
      txt: `${r.key} ${r.glyph}->${tA === 'ok' ? a.glyph : tA}${a.inner ? ` (${a.inner} inner)` : ''}->${tB === 'ok' ? b.glyph : tB}; chevron ${a.chevPx}px` });
  }
  const order1 = await js(`import('./core/state.js').then((m) => JSON.stringify(m.P.layerOrder ?? null))`);
  checkRow('layers', 'Feature stack (sidebar): the Wood frame on top; every chevron folds its whole feature (inner rows, then card)',
    s0s.first === 'frame' && !s0s.handle && s0s.gap && per.length >= 3 && per.some((p) => p.key === 'bricks') && per.every((p) => p.ok) && order0 === order1,
    `first row ${s0s.first} (handle ${s0s.handle}, gap ${s0s.gap}); chevrons: ${per.map((p) => p.txt + (p.ok ? '' : ' FAIL')).join(', ')}; order ${order0} -> ${order1}`);
  // 13. Fred 2026-11-30 ("add the toggle on the layers"): a Vector row's STAMP icon, a REAL tap (the Bricks row selected): the
  // layer stops stamping -- the 3D changes, the icon and the ⋯ menu say off, the Vector row is NOT selected; a second tap
  // puts the 3D back exactly
  await reloadWithStorage({});
  await seedClearBoard(); // the template_1 frame, a Pen stroke on a Vector layer, a Wall
  const vecId = await js(`String(((window.svgEditor._layers || []).find((l) => !l.brickKind) || {}).id ?? '')`);
  await apply(); const V0 = await heightsSettled(null);
  const tapStamp = async () => {
    await openEditorTab('row:brick'); await sleep(600);
    const t = vecId ? await realTap(B.rowToggle('stamp', vecId)) : 'no Vector layer'; await sleep(900);
    return t;
  };
  const rowState = () => jsJSON(`JSON.stringify((()=>{ const t=document.getElementById(${JSON.stringify(B.rowToggle('stamp', vecId))}); const c=document.querySelector('#editorLayerStackList > [data-stack-key="layer:${vecId}"]');
    const l=(window.svgEditor._layers || []).find((x) => String(x.id) === ${JSON.stringify(vecId)}) || {};
    return { pressed: t ? t.getAttribute('aria-pressed') : 'none', off: !!t && t.classList.contains('is-off'), rowSelected: !!c && c.classList.contains('is-selected'),
      bricksSelected: !!document.querySelector('#editorLayerStackList > [data-stack-key="bricks"].is-selected'), carve: l.carve !== false }; })())`);
  const t1 = await tapStamp();
  const r1 = await rowState();
  // the ⋯ menu's Stamp entry, read off the open popover (its check box glyph), then closed with Esc
  const mm = vecId ? await realTap(`edStackMenu_layer_${String(vecId).replace(/[^A-Za-z0-9_-]/g, '_')}`) : 'no Vector layer'; await sleep(600);
  const menuStamp = await js(`(()=>{ const b=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r)=>(r.querySelector('.context-menu-row-label')?.textContent||'').trim()===${JSON.stringify(B.carveItem)}); return b ? (b.textContent.includes('☐') ? 'unchecked' : b.textContent.includes('☑') ? 'checked' : 'no box') : 'no item'; })()`);
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(400);
  await apply(); const V1 = await heightsSettled(V0);
  const t2 = await tapStamp();
  const r2 = await rowState();
  await apply(); const V2 = await heightsSettled(V1);
  checkRow('layers', 'Vector row stamp icon (real tap): 3D changes, ⋯ shows it off, row not selected; again -> 3D back',
    !!vecId && t1 === 'ok' && t2 === 'ok' && mm === 'ok' && r1.pressed === 'false' && r1.off && !r1.carve && !r1.rowSelected && r1.bricksSelected && menuStamp === 'unchecked'
      && V1 !== V0 && r2.pressed === 'true' && r2.carve && !r2.rowSelected && V2 === V0,
    `Vector layer ${vecId || 'none'}; tap ${t1}: pressed ${r1.pressed}, struck ${r1.off}, carve ${r1.carve}, row selected ${r1.rowSelected} (Bricks selected ${r1.bricksSelected}); ⋯ ${mm}: Stamp ${menuStamp}; 3D ${V0} -> ${V1}; tap ${t2}: pressed ${r2.pressed}, carve ${r2.carve} -> 3D ${V2}`);
  // 14. Fred 2026-11-30 ("Remove hamburger and allow dragging from anywhere"; main/layer-stack.js ROW_DRAG): no ≡ on a row;
  // a REAL mouse press on the Vector row's NAME, moved past the Bricks row, reorders (the Bricks row stays selected: the
  // release is no click); one Ctrl+Z puts the order back
  await openEditorTab('row:brick'); await sleep(800);
  const seqNow = () => js(`import('./main/layer-stack.js').then((m) => JSON.stringify(m.stackSequence(document.getElementById('editorLayerStackList'))))`);
  // where to press (the Vector row's name) and where to drop (past the Bricks row's middle, toward its far edge)
  const dragPlan = () => jsJSON(`JSON.stringify((()=>{ const L=document.getElementById('editorLayerStackList'); const v=L.querySelector(':scope > [data-stack-key="layer:${vecId}"]'); const b=L.querySelector(':scope > [data-stack-key="bricks"]');
    if (!v || !b) return null; const n=v.querySelector(':scope > .layer-card-head .layer-card-name'); n.scrollIntoView({ block: 'nearest' }); const rn=n.getBoundingClientRect(), rb=b.querySelector(':scope > .layer-card-head').getBoundingClientRect();
    const down = rn.top > rb.top; return { x: rn.left + Math.min(20, rn.width / 2), y: rn.top + rn.height / 2, toY: down ? rb.top + 3 : rb.bottom - 3,
      handles: L.querySelectorAll(':scope > [data-stack-key]:not([data-stack-key="thicken"]) .layer-card-handle').length }; })())`);
  const seqA = await seqNow();
  const p1 = vecId ? await dragPlan() : null;
  if (p1) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p1.x, y: p1.y, button: 'none', buttons: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p1.x, y: p1.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let k = 1; k <= 8; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p1.x, y: p1.y + (p1.toY - p1.y) * k / 8, button: 'left', buttons: 1 }); await sleep(40); }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p1.x, y: p1.toY, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(1500);
  }
  const seqB = await seqNow();
  const selB = await js(`String(document.querySelector('#editorLayerStackList > .is-selected')?.dataset.stackKey || '')`);
  await key('z'); await sleep(1500);
  const seqC = await seqNow();
  const swapped = (a, b) => { const x = JSON.parse(a), y = JSON.parse(b); return x.length === y.length && x.join() !== y.join() && [...x].sort().join() === [...y].sort().join(); };
  checkRow('layers', 'Row drag (real mouse, from the name; no ≡): reorders, the release selects nothing, one undo puts it back',
    !!p1 && p1.handles === 0 && swapped(seqA, seqB) && selB === 'bricks' && seqC === seqA,
    `≡ on rows ${p1 ? p1.handles : 'n/a'}; order ${seqA} -> drag ${seqB} -> undo ${seqC}; selected after the drop ${selB || 'none'}`);
  // 15. ... and a finger: a quick swipe on the row never drags (the list scrolls); a long-press (ROW_DRAG.holdMs) then a move does
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const holdMs = await js(`import('./main/layer-stack.js').then((m) => m.ROW_DRAG.holdMs)`);
  const touchDrag = async (p, holdFor) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    await sleep(holdFor);
    for (let k = 1; k <= 8; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y + (p.toY - p.y) * k / 8 }] }); await sleep(30); }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(1500);
  };
  const seq0 = await seqNow();
  const p2 = vecId ? await dragPlan() : null;
  if (p2) await touchDrag(p2, 40); // a swipe
  const seqS = await seqNow();
  const p3 = vecId ? await dragPlan() : null;
  if (p3) await touchDrag(p3, Number(holdMs) + 250); // a long-press, then the move
  const seqL = await seqNow();
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  checkRow('layers', 'Row drag by touch: a quick swipe never drags; a long-press then a move reorders',
    !!p2 && !!p3 && Number(holdMs) > 0 && seqS === seq0 && swapped(seq0, seqL),
    `hold ${holdMs} ms; order ${seq0} -> swipe ${seqS} -> long-press drag ${seqL}`);
}
