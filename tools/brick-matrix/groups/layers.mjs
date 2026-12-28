import { touchFrames } from '../touch.mjs';
// Brick matrix group 'layers': bricks on layers.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

import { CLEAR_MENU } from './clear.mjs';

// ---- bricks on layers (F35 item 22 slice 3, seat 37 fb-app bb9e664): Wall / Frame / Brush land on the ACTIVE layer
// beside art (a fresh board gets no Bricks layer); brick regions: no "Move to layer" for a brick (fixed region layers); a layer's carve covers
// its bricks; Clear Bricks / Clear Artwork split by node, not by layer. 37's seven rows (run.mjs runBrickLayers).
export const BRICK_LAYERS = {
  // the editor layer stack (Fred 2026-11-24): '+ Add layer' > Draw adds a layer; a row's ⋯ menu holds the old row's carve
  addChip: 'editorLayerStackAddBtn', addDraw: 'editorLayerStackAdd_draw', wallTool: 'region:wall', selectTool: 'toolSelect',
  menuMove: 'Move to layer', menuNewLayer: 'New layer…', // the context menu's own labels (editor-context-menu.js)
  carveItem: 'Stamp into the surface (3D)', framePreset: 'brickFramePreset_none', // a frame change that always leaves a wall
  // brick regions (Fred 2026-12-25): a new Brick feature starts with Frame = None (NEW_BRICK_BOARD), so the Frame row lays these
  // bands first -- then framePreset (None) above is a real frame change
  frameLaid: 'brickFramePreset_single_soldier',
  artworkTab: 'row:draw',
  clears: CLEAR_MENU.options.filter((o) => o.item === 'editorClear_bricks' || o.item === 'editorClear_artwork'),
  stroke: [[0.3, 0.5], [0.5, 0.56], [0.7, 0.5]],
  introducedBy: 'bb9e664',
  // F35 item 40 (Fred: "We don't see layers still"), since the editor layer stack (2026-11-24): the stack lists every layer
  // ABOVE the Brick panel, with a tool picked too; a new wall still goes on its own Wall layer, whichever layer is active
  brickTab: { stack: 'editorLayerStackList', wallTool: 'region:wall', generate: 'brickGenerate' },
  // Fred 2026-11-30 ("add the toggle on the layers"): the ⋯ entries declared `row` (main/layer-stack.js EDITOR_ROW_MENU) were
  // icons on the editor row; owner 2026-12-23 (the editor TREE): the row keeps its eye only -- every ⋯ entry is a button of
  // the selected row's Properties (#editorLayerProps): edProps_<entry id>, its aria-label the entry's label
  propsButton: (entry) => `edProps_${entry}`,
};

// ---- a Vector's INNER layers (Fred 2026-11-30, "the SAME way Pixel has paint layers"): '＋ Layer' adds 'Layer N' above the
// selected one (the new drawing target); the Vector row folds its inner rows in both stacks (main/layer-stack.js
// FEATURE_TYPES.draw subRows). Owner 2026-12-23 (the editor TREE): '＋ Layer' is the selected Vector's Properties button
// (main/layer-stack.js PROPS_EXTRA), the Draw tree's own Layers branch gone
export const VECTOR_LAYERS = {
  add: 'edProps_addLayer', pen: 'toolDraw', select: 'toolSelect',
  stroke: [[0.3, 0.7], [0.45, 0.62], [0.6, 0.72]], // away from seedClearBoard's own stroke
  introducedBy: 'vector-layers',
};

// ---- the editor TREE (owner 2026-12-23, step 1 of the 2D editor redesign; main/layer-stack.js EDITOR_TREE): the editor's
// list is a "Layers" box holding feature > layer rows (no shape rows; eye + chevron on a row, no ⋯), a generated Lattice ONE
// feature holding Nodes / Ties / Rails; the selected row's Properties (#editorLayerProps, outside the list) hold the ⋯ entries;
// the panels follow the selection; the list folds to its TITLE LINE (chevron, Layers, the count, then 'Feature › Layer', the +)
// only by the user's own action (owner 2026-12-23, "a conscious collapse": the chevron / the word Layers / its separator all the
// way up), never by a pick; its separator (#editorLayerStackSplit) sets its height. Real input throughout.
export const EDITOR_TREE_ROWS = {
  desktop: { width: 1400, height: 900 }, phone: { width: 390, height: 844 },
  latticeOpen: ['row:draw', 'row:lattice'], latticeGenerate: 'shapeLatticeGenerate', // Lattice regions: + Add generates, no tool
  latticeKinds: ['Nodes', 'Ties', 'Rails'], props: 'editorLayerProps', body: 'editorDrawerBody', stampPanel: 'drawBranch_stamp',
  pathText: 'editorLayerStackPathText', pathToggle: 'editorLayerStackPathToggle', title: 'editorLayerStackTitle', split: 'editorLayerStackSplit', minTouchPx: 28,
  addChip: 'editorLayerStackAddBtn', addGrid: 'editorLayerStackAddGrid', // the title line's + and its Add feature menu
  introducedBy: 'editor-tree',
};

// ---- a Pixel card's Relief in the SIDEBAR (Fred 2026-11-30, live site: "Height 1", 6 paint layers, Strength 23 % --
// Carved, then Raised did nothing): '+ Add feature' > Pixel, its paint layers painted, Strength 23 % on the card, then REAL
// taps on the card's Carved and Raised (main/layer-stack.js cardRowId('relief', key)_<choice>)
export const PIXEL_CARD_RELIEF = {
  addBtn: 'layerStackAddBtn', addPixel: 'layerStackAdd_height', paintLayers: 6, strength: 23,
  introducedBy: 'pixel-relief-fix',
};

// ---- EACH FEATURE ITS OWN FILE (Fred 2026-12-25, "Oui dans chaque feature"; main/download-menu.js FEATURE_DOWNLOADS): a REAL
// right-click on a feature row, then a REAL tap on its menu's Download, saves that feature's file (the blob the page hands
// saveAs, read back): named '<board> - <feature>.<ext>'; Vector / Lattice / Bricks an SVG of that feature only (Bricks
// painted, never one flat grey), Pixel its 16-bit PNG. The main app's Features list (one row per type), then the editor's tree.
export const FEATURE_DOWNLOAD = {
  desktop: { width: 1400, height: 900 }, label: 'Download',
  types: ['draw', 'lattice', 'brick', 'height'], typeNames: { draw: 'Vector', lattice: 'Lattice', brick: 'Bricks', height: 'Pixel' },
  ext: { draw: 'svg', lattice: 'svg', brick: 'svg', height: 'png' },
  lists: { sidebar: 'layerStackList', editor: 'editorLayerStackList' },
  introducedBy: 'feature-download',
};

// ---- bricks UI review B2 (2026-12-26, live at 1400 and 390): Brick frame picked in the MAIN app, then the viewport's [2D] --
// the editor highlighted Wall on the Vector tab (its Stamp drawer + Vector tools). Now the editor opens on the main app's row:
// its layer active, its tab, its brick region; the Vector Stamp branch not shown (B3: never a brick layer's).
export const MAIN_PICK_OPENS_EDITOR = {
  pick: 'sidebar:frame', door: 'viewMode_2d', kind: 'frame', tab: 'brick', region: 'frame', stampBranch: 'drawBranch_stamp',
  introducedBy: 'fix-brick-layer-bugs',
};

// ---- the runner, moved verbatim from run.mjs. Its page / CDP helpers are run.mjs's own, bound once by
// groups/index.mjs bindGroups(ctx) before the first runner runs.
let sleep, send, js, jsJSON, click, exists, heightsSettled, editorOpen, apply, rows, record, waitApp, seedClearBoard, checkRow, openEditorTab, reloadWithStorage, key, drag, go, realTap, pickLayerRow;
export function bind(ctx) { ({ sleep, send, js, jsJSON, click, exists, heightsSettled, editorOpen, apply, rows, record, waitApp, seedClearBoard, checkRow, openEditorTab, reloadWithStorage, key, drag, go, realTap, pickLayerRow } = ctx); }
export async function run() { await runBrickLayers(); await runVectorInnerLayers(); await runPixelCardRelief(); await runEditorTree(); await runFeatureDownload(); await runMainPickOpensEditor(); }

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
async function rightClickBrick(kind, { tool = null } = {}) {
  await openEditorTab('row:brick');
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(500);
  // F35 item 64: bricks sit on their kind's own layer, usually NOT the active one, and an inactive layer takes no art-tool
  // pointer events (.inactive-layer) -- so, like a user, activate the brick's layer first (its row in the Layers list)
  const brickLayer = await js(`(()=>{ const n=window.svgEditor._sketchLayer.node.querySelector('[data-brick="${kind}"]'); return n ? n.getAttribute('data-layer') : ''; })()`);
  if (brickLayer) await pickLayerById(brickLayer); // its row in the editor layer stack (a Brick part: a sub-row of Bricks)
  await sleep(400);
  if (tool) await click(tool, 600); // e.g. the generic Select tool: a region row's own canvas mode picks the region, no piece menu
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
/** The open context menu's row labels ([] = no menu). */
const menuLabels = () => jsJSON(`JSON.stringify([...document.querySelectorAll('.context-menu-popover .context-menu-row-label')].map((e) => e.textContent.trim()))`);
const escape = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(400); };
async function menuRow(label) {
  return js(`(()=>{ const b=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r)=>(r.querySelector('.context-menu-row-label')?.textContent||'').trim()===${JSON.stringify(label)}); if(!b) return 'missing'; b.click(); return 'ok'; })()`);
}
// ---- the editor layer stack (Fred 2026-11-24): a layer is reached by ITS row -- a Brick part is a sub-row of the Bricks row,
// folded open by its caret first -- and its old row buttons (carve, ...) are its Properties' buttons (owner 2026-12-23: the
// ⋯ menu moved under the tree, #editorLayerProps); all with REAL input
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
  const a = await realTap(id); await sleep(600); // the row selected: its Properties under the tree
  if (a !== 'ok') return `row ${a}`;
  return propsTap(label);
}
/** A Properties button of the selected row, by its entry's label (its aria-label), with a real tap. */
async function propsTap(label) {
  const item = await js(`(()=>{ const b=[...document.querySelectorAll('#editorLayerProps [data-ed-prop]')].find((x)=>x.getAttribute('aria-label')===${JSON.stringify(label)}); return b ? b.id : ''; })()`);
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
  await click('region:wall', 800); await click('brickGenerate', 2000);
  await click('region:frame', 800);
  if (await js(`import('./core/state.js').then((m) => m.P.brickSettings.frameBandPreset === 'none')`)) await click(B.frameLaid, 2500);
  await click('brickGenerate', 2000);
  // 1. F35 item 64 (supersedes slice 3's "on the active layer"): a fresh board: Wall + Frame each land on their KIND's
  // own layer; no legacy holdsBricks layer. Brick regions (Fred 2026-12-25): + Brick makes the three region layers at once
  // (Wall, Frame, Strokes), and a region's row IS its layer, so picking the Frame row makes the Frame layer the active one
  const s1 = await layersRead();
  const kindId = (st, kind) => (st.layers.find((l) => l.brickKind === kind) || {}).id;
  checkRow('layers', 'Fresh board: Wall + Frame each on their own kind layer (item 64)',
    s1.wallN > 0 && s1.frameN > 0 && s1.wall.length === 1 && s1.wall[0] === kindId(s1, 'wall') && s1.frame.length === 1 && s1.frame[0] === kindId(s1, 'frame')
      && s1.layers.length === s0.layers.length + 3 && !!kindId(s1, 'brush') && String(s1.active) === String(kindId(s1, 'frame')) && !s1.layers.some((l) => l.holdsBricks),
    `active ${s0.active} -> ${s1.active}; wall on ${s1.wall} (Wall = ${kindId(s1, 'wall')}), frame on ${s1.frame} (Frame = ${kindId(s1, 'frame')}); layers ${s0.layers.length} -> ${s1.layers.length}`);
  // 2. brick regions (Fred 2026-12-25: fixed Wall / Frame / Strokes layers, as the lattice's): a wall piece's menu (the Select
  // tool's, a piece menu: it has Delete) has no "Move to layer" -- was: Move to layer -> New layer moved the wall + its record
  let menu2 = [];
  if (await rightClickBrick('wall', { tool: B.selectTool })) { menu2 = await menuLabels(); await escape(); }
  const s2 = await layersRead();
  checkRow('layers', 'Fixed region layers: a wall piece has no Move to layer; the wall + its record stay on the Wall layer',
    menu2.includes('Delete') && !menu2.includes(B.menuMove) && s2.wall.join() === s1.wall.join() && s2.record.join() === s1.wall.join() && s2.frame.join() === s1.frame.join() && s2.wallN === s1.wallN,
    `menu [${menu2.join(', ') || 'none'}]; wall on ${s2.wall} (${s2.wallN}), record on ${s2.record}, frame on ${s2.frame}`);
  await openEditorTab('row:brick');
  // 3. a frame change re-lays the wall ON its own layer
  const s3a = await layersRead();
  await click('region:frame', 800); await click(B.framePreset, 2500);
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
  // brick regions (Fred 2026-12-25, fixed region layers): a stroke piece's menu has no "Move to layer" -- the stroke (spine
  // + every piece) stays on the Strokes layer (was: moving one piece to Layer 1 took the spine and every piece along)
  let menu7 = [];
  if (await rightClickBrick('brush', { tool: B.selectTool })) { menu7 = await menuLabels(); await escape(); }
  const s7b = await layersRead();
  checkRow('layers', 'Fixed region layers: a stroke piece has no Move to layer; spine and pieces stay on the Strokes layer',
    menu7.includes('Delete') && !menu7.includes(B.menuMove) && s7b.brushN === s7.brushN && s7b.brush.join() === String(brushId) && s7b.spine.join() === String(brushId),
    `menu [${menu7.join(', ') || 'none'}]; bricks (${s7b.brushN}) on ${s7b.brush}, spine on ${s7b.spine} (Strokes = ${brushId})`);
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
  // brick regions (Fred 2026-12-25): picking the Wall row makes the Wall layer the active one (the row IS the layer)
  checkRow('layers', 'Brick tab: the layers show with a tool; a new wall goes on the Wall layer, not the picked row',
    vis.above && vis.shown && vis.rows >= 3 && vis.bricksSelected && !!wallKind && vis.active === String(wallKind.id) && on.length === 1 && on[0] === wallKind.id && wallKind.id !== pick,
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
  // 10. Fred 2026-11-27 (bricks cant be deleted): the Bricks row's Delete (its Properties, owner 2026-12-23) removes every brick + brick layer; one Ctrl+Z restores
  await reloadWithStorage({});
  await openEditorTab('row:brick');
  await click('region:wall', 800); await click('brickGenerate', 2000);
  const b0 = await layersRead();
  const m = await realTap('edStackRow_bricks'); await sleep(600);
  const d = await propsTap('Delete'); await sleep(1200);
  const b1 = await layersRead();
  await key('z'); await sleep(1500);
  const b2 = await layersRead();
  checkRow('layers', 'Bricks row > Delete: every brick + brick layer goes; one undo brings them back',
    m === 'ok' && d === 'ok' && b0.wallN > 0 && b1.wallN === 0 && !b1.layers.some((l) => l.brickKind) && b2.wallN === b0.wallN && b2.layers.filter((l) => l.brickKind).length === b0.layers.filter((l) => l.brickKind).length,
    `row ${m}, Delete ${d}; wall bricks ${b0.wallN} -> ${b1.wallN} -> undo ${b2.wallN}; brick layers ${b0.layers.filter((l) => l.brickKind).length} -> ${b1.layers.filter((l) => l.brickKind).length} -> ${b2.layers.filter((l) => l.brickKind).length}`);
  // 11. the FEATURE stack's one card (main/layer-stack.js stackCard) -- owner 2026-11-28: the editor's rows do NOT expand
  // their fields; the shared fields stay in the editor's panel below. With the Bricks row selected the stack holds no card
  // row; with a Vector row selected the Draw tab's OWN Relief (its Stamp branch) is on screen, never superseded, and REAL
  // taps on it write the layer's own field (Carved: depth below 0; Raised: back above 0). (The Brick tab has no Relief
  // control of its own in the editor -- on origin/main neither: the bricks' Relief is the sidebar Bricks card's.)
  await openEditorTab('row:brick'); await sleep(800);
  const bk = await jsJSON(`JSON.stringify((()=>{ const c=document.querySelector('#editorLayerStackList > [data-stack-key="bricks"]');
    return { selected: !!c && c.classList.contains('is-selected'), cardRows: document.querySelectorAll('#editorLayerStackList [data-card-row-wrap]').length }; })())`);
  await openEditorTab('row:draw'); await sleep(800);
  // the editor tree (owner 2026-12-23): the Stamp settings are the LAYER's -- its layer row picked (EDITOR_PANEL_SCOPES)
  const vLayer = await js(`(()=>{ const c=document.querySelector('#editorLayerStackList > .is-selected[data-stack-type="draw"]'); const b=c && c.querySelector('.ed-stack-sub [data-ed-select]'); return b ? b.id : ''; })()`);
  if (vLayer) { await realTap(vLayer); await sleep(800); }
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
  // 12. the sidebar (owner 2026-12-24: the sidebar takes the 2D editor's list, the approved mock 2026-12-23): the Wood frame
  // row first (no drag handle, a gap under it); a REAL tap on each row SELECTS it -- the one card under the list shows that
  // row (never a card inside a row) and the list itself does not move (every row's top up to the tapped one the same before / after, 0 px; since 2026-12-26 only the chevron folds in the sidebar); a row
  // with layer rows (the Bricks, a Vector, a generated Lattice) has a real chevron: a tap unfolds its layer rows (the Lucide
  // chevron down, read as ▾; aria-expanded true), a second folds them (right, ▸; 2026-12-24 feature-icons); nothing is written (the stack order stays as it was)
  await js(`import('./main/sidebar-tabs.js').then((m) => { m.revealSidebarSection('panel-layers'); return 1; })`); await sleep(500);
  const side = () => jsJSON(`JSON.stringify((()=>{ const l=document.getElementById('layerStackList'); const f=l.firstElementChild;
    const rows=[...l.children].filter((c)=>c.dataset.stackFixed || (c.dataset.stackKey && c.dataset.stackKey !== 'thicken'));
    const card=document.querySelector('#layerStackCard [data-card-key]');
    return { first: f ? (f.dataset.stackFixed || f.dataset.stackKey) : null, handle: !!(f && f.querySelector('.layer-card-handle')), gap: !!(f && f.classList.contains('stack-fixed-gap')),
      card: card ? card.dataset.cardKey : null, cardInList: !!l.querySelector('.layer-card-body, [data-card-key]'), tops: [...l.children].map((c) => Math.round(c.getBoundingClientRect().top)), keys: [...l.children].map((c) => c.dataset.stackFixed || c.dataset.stackKey || ''),
      rows: rows.map((c, i)=>{ const b=c.querySelector(':scope > .layer-card-head > button[data-ed-caret]'); if (b) b.id='__mxFold' + i;
        const n=c.querySelector(':scope > .layer-card-head [data-ed-select]');
        const subs=c.querySelector(':scope > .ed-stack-subs');
        return { key: c.dataset.stackFixed || c.dataset.stackKey, type: c.dataset.stackType || '', name: n ? n.id : '', fold: b ? b.id : '', glyph: b ? ((b.querySelector('svg') || { getAttribute: () => '' }).getAttribute('class') || '').replace(/^.*lucide-chevron-(down|right).*$/, (m, d) => (d === 'down' ? '▾' : '▸')) || b.textContent : '', exp: b ? b.getAttribute('aria-expanded') : '',
          selected: c.classList.contains('is-selected'), inner: subs && subs.getClientRects().length ? subs.querySelectorAll('.ed-stack-sub').length : 0, chevPx: b ? (b.querySelector('svg') ? Math.round(b.querySelector('svg').getBoundingClientRect().width) : parseFloat(getComputedStyle(b).fontSize)) : 0 }; }) }; })())`);
  const order0 = await js(`import('./core/state.js').then((m) => JSON.stringify(m.P.layerOrder ?? null))`);
  const s0s = await side();
  const per = [];
  // a target scrolled to the middle first (the sidebar's sticky bar covers its top): the "list moved" is then the app's own
  const mid = async (id) => { await js(`(()=>{ document.getElementById(${JSON.stringify(id)})?.scrollIntoView({ block: 'center' }); return 1; })()`); await sleep(300); };
  for (const r0 of s0s.rows) {
    if (r0.name) await mid(r0.name);
    const before = await side();
    const tS = r0.name ? await realTap(r0.name) : 'no name'; await sleep(600);
    const a = await side(), ra = a.rows.find((x) => x.key === r0.key) || {};
    // the list does not move: every row's top up to the tapped one the same (Fred 2026-12-26, STACK_VIEWS.sidebar
    // rowTapFolds false: only the chevron folds in the sidebar; a row tap only selects)
    const upTo = Math.max(0, before.keys.indexOf(r0.key));
    const shift = Math.max(0, ...before.tops.slice(0, upTo + 1).map((t, i) => Math.abs((a.tops[i] ?? t) - t)));
    const picked = tS === 'ok' && ra.selected && a.card === r0.key && !a.cardInList && shift === 0;
    // its chevron (a row with layer rows): unfold / fold, the glyph and aria-expanded saying which
    const folds = (x) => x.key === 'bricks' || x.type === 'draw' || x.type === 'lattice';
    let fold = 'none', foldOk = !folds(r0) || !!ra.fold;
    if (ra.fold) {
      const was = ra.exp === 'true';
      await mid(ra.fold);
      const tA = await realTap(ra.fold); await sleep(500);
      const x = (await side()).rows.find((y) => y.key === r0.key) || {};
      if (x.fold) await mid(x.fold);
      const tB = x.fold ? await realTap(x.fold) : 'no chevron'; await sleep(500);
      const y = (await side()).rows.find((z) => z.key === r0.key) || {};
      const says = (v) => v.glyph === (v.exp === 'true' ? '▾' : '▸') && (v.exp === 'true' ? v.inner > 0 : v.inner === 0);
      foldOk = tA === 'ok' && tB === 'ok' && (x.exp === 'true') === !was && (y.exp === 'true') === was && says(x) && says(y) && x.chevPx >= 16; // the Lucide chevron's drawing (owner 2026-12-24 "left but big": 16+ px)
      fold = `${ra.glyph}->${x.glyph}${x.inner ? ` (${x.inner} inner)` : ''}->${y.glyph}; chevron ${x.chevPx}px`;
    }
    per.push({ key: r0.key, ok: picked && foldOk, txt: `${r0.key}: tap ${tS}, selected ${ra.selected}, card ${a.card}, list moved ${shift}px; fold ${fold}` });
  }
  const order1 = await js(`import('./core/state.js').then((m) => JSON.stringify(m.P.layerOrder ?? null))`);
  checkRow('layers', 'Feature stack (sidebar): the Wood frame on top; a tap selects (its card under the list, the list unmoved); a chevron folds the layer rows',
    s0s.first === 'frame' && !s0s.handle && s0s.gap && per.length >= 3 && per.some((p) => p.key === 'bricks') && per.every((p) => p.ok) && order0 === order1,
    `first row ${s0s.first} (handle ${s0s.handle}, gap ${s0s.gap}); rows: ${per.map((p) => p.txt + (p.ok ? '' : ' FAIL')).join(', ')}; order ${order0} -> ${order1}`);
  // 13. Fred 2026-11-30 ("add the toggle on the layers"); owner 2026-12-23 (the editor TREE: the toggles are the selected
  // row's Properties): the Vector row selected (a REAL tap), its Properties' STAMP toggle (a REAL tap): the layer stops
  // stamping -- the 3D changes, the toggle says off, the row stays selected; a second tap puts the 3D back exactly
  await reloadWithStorage({});
  await seedClearBoard(); // the template_1 frame, a Pen stroke on a Vector layer, a Wall
  const wall13 = await wallOverAdd();
  const vecId = await js(`String(((window.svgEditor._layers || []).find((l) => !l.brickKind) || {}).id ?? '')`);
  await apply(); const V0 = await heightsSettled(null);
  const vecRow = `edStackRow_layer_${String(vecId).replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const tapStamp = async () => {
    await openEditorTab('row:brick'); await sleep(600);
    const r = vecId ? await realTap(vecRow) : 'no Vector layer'; await sleep(600);
    const t = r === 'ok' ? await realTap(B.propsButton('stamp')) : `row ${r}`; await sleep(900);
    return t;
  };
  const rowState = () => jsJSON(`JSON.stringify((()=>{ const t=document.getElementById(${JSON.stringify(B.propsButton('stamp'))}); const c=document.querySelector('#editorLayerStackList > [data-stack-key="layer:${vecId}"]');
    const l=(window.svgEditor._layers || []).find((x) => String(x.id) === ${JSON.stringify(vecId)}) || {};
    return { pressed: t ? t.getAttribute('aria-pressed') : 'none', off: !!t && t.classList.contains('is-off'), rowSelected: !!c && c.classList.contains('is-selected'),
      onRow: !!c && !!c.querySelector('[data-ed-tog], [data-ed-menu]'), carve: l.carve !== false }; })())`);
  const t1 = await tapStamp();
  const r1 = await rowState();
  await apply(); const V1 = await heightsSettled(V0);
  const t2 = await tapStamp();
  const r2 = await rowState();
  await apply(); const V2 = await heightsSettled(V1);
  checkRow('layers', 'Vector Properties Stamp toggle (real taps): 3D changes, the toggle says off, row stays selected; again -> 3D back',
    !!vecId && wall13 === 'add' && t1 === 'ok' && t2 === 'ok' && r1.pressed === 'false' && r1.off && !r1.carve && r1.rowSelected && !r1.onRow
      && V1 !== V0 && r2.pressed === 'true' && r2.carve && r2.rowSelected && V2 === V0,
    `Wall over the Vector: ${wall13}; Vector layer ${vecId || 'none'}; tap ${t1}: pressed ${r1.pressed}, struck ${r1.off}, carve ${r1.carve}, row selected ${r1.rowSelected}, toggles on the row ${r1.onRow}; 3D ${V0} -> ${V1}; tap ${t2}: pressed ${r2.pressed}, carve ${r2.carve} -> 3D ${V2}`);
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
  // one unawaited sequence (touch.mjs): a swipe's length must not depend on the page's reply time; the long-press is the explicit holdMs
  const touchDrag = async (p, holdFor) => {
    await touchFrames({ send, sleep }, Array.from({ length: 9 }, (_, k) => [{ x: p.x, y: p.y + (p.toY - p.y) * k / 8 }]), { stepMs: 30, holdMs: holdFor });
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

/** seedClearBoard's Wall fills the frame and stamps AFTER the Vector (its pass is the later one). On a new board the bricks are
 *  on Cover (core/state.js brickSettings.cover, owner 2026-12-27 "layers follow terrain but not the other layers and features"):
 *  where they are laid, the Vector below them no longer shows -- measured on 92f503ab: all 951 of the Pen stroke's points lie
 *  under the Wall, and the heights are the same with or without the Vector pass. A row about the VECTOR's own carve sets the
 *  Wall's "Over features below" to Add, through the card row's own setter (main/layer-stack.js FEATURE_TYPES.brick.rows.over),
 *  so the Vector rides on the bricks and its carve shows, as on a saved board. Returns the Wall's setting after it ('add'). */
const wallOverAdd = () => js(`(async()=>{ const S = await import('./main/layer-stack.js'); await S.FEATURE_TYPES.brick.rows.over.set(null, 'add');
  await new Promise((r) => setTimeout(r, 600)); return S.FEATURE_TYPES.brick.rows.over.get(); })()`);

// ---------------------------------------------------------------- a Vector's inner layers (VECTOR_LAYERS above)
// the active layer, its feature (core/stamp/order.js editorLayerKey), that feature's editor row: its inner rows (names,
// the selected one), its fold; the art on the active layer
const VSTATE = `(async()=>{ const O = await import('./core/stamp/order.js'); const ed=window.svgEditor; const act=String(ed._activeLayer);
  const l=(ed._layers||[]).find((x)=>String(x.id)===act) || {};
  const key=l.id!=null ? O.editorLayerKey(l) : '';
  const card=document.querySelector('#editorLayerStackList > [data-stack-key="' + key + '"]');
  const inner=card ? [...card.querySelectorAll('.ed-stack-sub')].map((r)=>({ id: r.dataset.edSubRow, name: (r.querySelector('.ed-stack-sub-name')||{}).textContent, sel: r.classList.contains('is-selected'), shown: r.getClientRects().length > 0 })) : [];
  const kids=[...ed._sketchLayer.node.children].filter((n)=>n.getAttribute('data-layer')===act).length;
  return JSON.stringify({ act, key, featureId: l.featureId ?? null, layerName: l.layerName ?? null, n: (ed._layers||[]).length, order: (ed._layers||[]).map((x)=>String(x.id)),
    inner, kids, subsOpen: !!card && card.classList.contains('subs-open') }); })()`;
async function runVectorInnerLayers() {
  const V = VECTOR_LAYERS;
  const names = ['Vector inner layers: + Layer (real tap) adds "Layer 2" above the selected one, selected; a real Pen drag draws into it; the 3D changes',
    'Vector inner layers: the chevron (real taps) folds / unfolds the Vector\'s inner rows, in the editor and the sidebar'];
  await reloadWithStorage({});
  await seedClearBoard(); // the template_1 frame, a Pen stroke on a Vector layer, a Wall
  const wallOver = await wallOverAdd();
  await apply(); const H0 = await heightsSettled(null);
  await openEditorTab('row:draw'); await sleep(600); // the Vector row selected: its Properties hold '＋ Layer'
  if (!(await exists(V.add))) { for (const n of names) checkRow('layers', n, false, '', V.introducedBy); return; }
  const s0 = await jsJSON(VSTATE);
  const tap = await realTap(V.add); await sleep(2000);
  const s1 = await jsJSON(VSTATE);
  const pen = await realTap(V.pen); await sleep(400);
  await drag(V.stroke); await sleep(800);
  await realTap(V.select); await sleep(400);
  const s2 = await jsJSON(VSTATE);
  await apply(); const H1 = await heightsSettled(H0, 30000, 20000);
  const above = s1.order.indexOf(s1.act) === s0.order.indexOf(s0.act) + 1;
  checkRow('layers', names[0],
    tap === 'ok' && pen === 'ok' && s1.n === s0.n + 1 && s1.key === s0.key && s1.featureId === s0.key.slice('layer:'.length) && s1.layerName === 'Layer 2' && above
      && s1.inner.map((r) => r.name).join('|') === 'Layer 2|Layer 1' && !!s1.inner[0] && s1.inner[0].sel && s1.inner[0].id === s1.act
      && s2.act === s1.act && s2.kids === 1 && wallOver === 'add' && H1 !== H0,
    `Wall over the Vector: ${wallOver}; + Layer tap ${tap}: layers ${s0.n} -> ${s1.n}, feature ${s0.key} -> ${s1.key} (featureId ${s1.featureId}), new ${s1.act} '${s1.layerName}' above ${s0.act} ${above}; inner rows ${s1.inner.map((r) => `${r.name}${r.sel ? '*' : ''}`).join(', ')}; Pen ${pen}: ${s2.kids} element(s) on ${s2.act}; 3D ${H0} -> ${H1}`);
  // 2. the fold: the editor's chevron, then (the editor closed) the sidebar's
  await openEditorTab('row:draw'); await sleep(600);
  // the list is rebuilt on every tap: tag the chevron again before each one
  const caretId = () => js(`(()=>{ const c=document.querySelector('#editorLayerStackList > [data-stack-key="${s1.key}"] > .layer-card-head [data-ed-caret]'); if (!c) return ''; c.id='__mxVCaret'; return c.id; })()`);
  const e0 = await jsJSON(VSTATE);
  let caret = await caretId();
  const t1 = caret ? await realTap(caret) : 'no chevron'; await sleep(500);
  const e1 = await jsJSON(VSTATE);
  caret = await caretId();
  const t2 = caret ? await realTap(caret) : 'no chevron'; await sleep(500);
  const e2 = await jsJSON(VSTATE);
  const shown = (s) => s.inner.filter((r) => r.shown).length;
  await apply();
  await js(`import('./main/sidebar-tabs.js').then((m) => { m.revealSidebarSection('panel-layers'); return 1; })`); await sleep(500);
  // the sidebar's chevron (since 2026-12-24 the editor's own: it folds the layer rows, the card stays under the list)
  const side = () => jsJSON(`JSON.stringify((()=>{ const c=document.querySelector('#layerStackList > [data-stack-key="${s1.key}"]'); if (!c) return null; const b=c.querySelector(':scope > .layer-card-head > button[data-ed-caret]'); if (b) b.id='__mxVFold';
    const subs=c.querySelector(':scope > .ed-stack-subs'); return { open: c.classList.contains('subs-open'), fold: b ? b.id : '', inner: subs && subs.getClientRects().length ? subs.querySelectorAll('.ed-stack-sub').length : 0 }; })())`);
  const q0 = await side();
  const midV = async () => { await js(`(()=>{ document.getElementById('__mxVFold')?.scrollIntoView({ block: 'center' }); return 1; })()`); await sleep(300); }; // under the sticky bar
  await midV();
  const u1 = q0 && q0.fold ? await realTap(q0.fold) : 'no chevron'; await sleep(600);
  const q1 = await side();
  await midV();
  const u2 = q0 && q0.fold ? await realTap(q0.fold) : 'no chevron'; await sleep(600);
  const q2 = await side();
  const sideOk = !!q0 && u1 === 'ok' && u2 === 'ok' && q1.open === !q0.open && q2.open === q0.open && [q0, q1, q2].every((q) => q.inner === (q.open ? 2 : 0));
  // the editor's fold starts where the re-pick above left it: a tap on the selected, open row folds it since 2026-12-25 (Fred
  // "Clicking a feature or layer should expand, not only clicking the chevron"; main/layer-stack.js rowTapFolds) -- so, as
  // for the sidebar, each chevron tap flips it from wherever it starts and the inner rows shown follow
  const edOk = e1.subsOpen === !e0.subsOpen && e2.subsOpen === e0.subsOpen && [e0, e1, e2].every((s) => shown(s) === (s.subsOpen ? 2 : 0));
  checkRow('layers', names[1],
    t1 === 'ok' && t2 === 'ok' && edOk && sideOk,
    `editor chevron ${t1}/${t2}: open ${e0.subsOpen} (${shown(e0)} rows) -> ${e1.subsOpen} (${shown(e1)}) -> ${e2.subsOpen} (${shown(e2)}); sidebar chevron ${u1}/${u2}: `
      + `${q0 ? `${q0.open} (${q0.inner}) -> ${q1.open} (${q1.inner}) -> ${q2.open} (${q2.inner})` : 'no card'}`);
}

// ---------------------------------------------------------------- a Pixel card's Relief (PIXEL_CARD_RELIEF above)
async function runPixelCardRelief() {
  const R = PIXEL_CARD_RELIEF;
  const name = 'Pixel card Relief (real taps, 6 paint layers, Strength 23 %): Carved -> 3D changes; Raised -> 3D back';
  await reloadWithStorage({});
  if (await editorOpen()) await apply();
  await js(`import('./main/sidebar-tabs.js').then((m) => { m.revealSidebarSection('panel-layers'); return 1; })`); await sleep(500);
  const a = await realTap(R.addBtn); await sleep(600);
  const b = await realTap(R.addPixel); await sleep(4000);
  // its paint layers (the patch's own '+ Paint layer'), each painted with its own soft blob through the panel's own write
  const painted = await js(`(async()=>{ const H = await import('./main/height-panel.js'); const Ra = await import('./core/height/raster.js');
    if (!H.activeHeightLayer()) return 'no patch';
    while ((H.activeHeightLayer().layers || []).length < ${R.paintLayers}) await H.addPaintLayer();
    const rec = H.activeHeightLayer();
    for (const [i, l] of rec.layers.entries()) {
      const cols = l.raster.cols, rows = l.raster.rows, d = new Float32Array(cols * rows);
      const cx = cols * (0.25 + 0.1 * i), cy = rows * (0.3 + 0.08 * i), r = Math.min(cols, rows) * 0.22;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const q = Math.hypot(x - cx, y - cy) / r; if (q < 1) d[y * cols + x] = 0.25 * (1 - q * q); }
      H.selectPatchLayer(l.id); H.setPatchLayerField(l.id, 'raster', await Ra.encodeRaster(d, cols, rows));
    }
    return String(H.activeHeightLayer().layers.length); })()`);
  await sleep(1500);
  if (await editorOpen()) await apply();
  const rid = await js(`import('./core/state.js').then((m) => String(((m.P.heightLayers || [])[0] || {}).id || ''))`);
  if (!rid) { checkRow('layers', name, false, `add ${a}/${b}: no Pixel patch (${painted})`); return; }
  const key = `height:${rid}`, k = key.replace(/[^A-Za-z0-9_-]/g, '_');
  await js(`import('./main/sidebar-tabs.js').then((m) => { m.revealSidebarSection('panel-layers'); return 1; })`); await sleep(400);
  await js(`import('./main/layer-stack.js').then((m) => m.openLayerStackItem(${JSON.stringify(key)}))`); await sleep(800);
  await js(`(()=>{ const s=document.getElementById('layerCardRow_strength_${k}'); if (!s) return 'none'; s.value=${JSON.stringify(String(R.strength))}; s.dispatchEvent(new Event('change')); return 'ok'; })()`);
  const H0 = await heightsSettled(null);
  const state = () => jsJSON(`import('./core/state.js').then((m) => { const r=(m.P.heightLayers || [])[0] || {};
    return JSON.stringify({ raise: r.raise, strength: r.strength, layers: (r.layers || []).length,
      on: [...document.querySelectorAll('#layerCardRow_relief_${k} [data-card-choice]')].filter((x) => x.classList.contains('active')).map((x) => x.dataset.cardChoice).join() }); })`);
  const s0 = await state();
  const t1 = await realTap(`layerCardRow_relief_${k}_carved`); await sleep(800);
  const H1 = await heightsSettled(H0, 30000, 20000);
  const s1 = await state();
  const t2 = await realTap(`layerCardRow_relief_${k}_raised`); await sleep(800);
  const H2 = await heightsSettled(H1, 30000, 20000);
  const s2 = await state();
  checkRow('layers', name,
    t1 === 'ok' && t2 === 'ok' && s0.layers === R.paintLayers && s0.strength === R.strength / 100 && s0.raise !== false && s0.on === 'raised'
      && s1.raise === false && s1.on === 'carved' && H1 !== H0 && s2.raise === true && s2.on === 'raised' && H2 === H0,
    `${s0.layers} paint layers, strength ${s0.strength}; Carved tap ${t1}: raise ${s0.raise} -> ${s1.raise} (button ${s1.on}), 3D ${H0} -> ${H1}; Raised tap ${t2}: raise ${s2.raise} (button ${s2.on}), 3D ${H2}${H2 === H0 ? ' (back)' : ' (NOT back)'}`);
}

// ---------------------------------------------------------------- the editor tree (EDITOR_TREE_ROWS above)
// the tree as drawn: each feature row (its name, eye, ⋯ / toggles left on it), its layer rows, a third level (none expected)
const TREE_STATE = `JSON.stringify((()=>{ const L=document.getElementById('editorLayerStackList'); if (!L) return null;
  const cards=[...L.querySelectorAll(':scope > [data-stack-key]')].filter((c)=>c.dataset.stackKey !== 'thicken');
  return { rows: cards.map((c)=>({ key: c.dataset.stackKey, type: c.dataset.stackType || '', name: ((c.querySelector(':scope > .layer-card-head .layer-card-name')||{}).textContent||'').trim(),
      members: c.dataset.stackMembers || '', eye: !!c.querySelector(':scope > .layer-card-head [data-ed-eye]'), sel: c.classList.contains('is-selected'),
      subs: [...c.querySelectorAll(':scope > .ed-stack-subs > .ed-stack-sub')].map((r)=>((r.querySelector('.ed-stack-sub-name')||{}).textContent||'').trim()) })),
    menus: L.querySelectorAll('[data-ed-menu], [data-ed-tog]').length, deep: L.querySelectorAll('.ed-stack-sub .ed-stack-sub, .ed-stack-subs .ed-stack-subs').length,
    propsOutside: !!document.getElementById('editorLayerProps') && !L.contains(document.getElementById('editorLayerProps')) }; })())`;
// the first settings panel's top, the Properties' top, the Name box, the Properties buttons, the Stamp panel shown
const PANELS_AT = `JSON.stringify((()=>{ const top=(id)=>{ const e=document.getElementById(id); return e && e.getClientRects().length ? Math.round(e.getBoundingClientRect().top) : null; };
  const st=document.getElementById('drawBranch_stamp');
  // (the Name box retired, owner 2026-12-23: the selected row's own name, renamed by a click on it)
  const nm = document.querySelector('#editorLayerStackList .ed-stack-sub.is-selected .ed-stack-sub-name, #editorLayerStackList .is-selected:not(.sub-selected) > .layer-card-head .layer-card-title');
  return { props: top('editorLayerProps'), body: top('editorDrawerBody'), name: nm ? nm.textContent.trim() : '',
    actions: [...document.querySelectorAll('#editorLayerProps [data-ed-prop]')].map((b)=>b.dataset.edProp), stamp: !!st && st.getClientRects().length > 0,
    scope: (document.getElementById('editorDrawerContent')||{}).dataset?.edScope || '' }; })())`;
async function runEditorTree() {
  const T = EDITOR_TREE_ROWS;
  const names = ['Editor tree (real taps): a generated Lattice is ONE "Lattice N" row holding Nodes / Ties / Rails; two levels, an eye on each row, no ⋯ / toggles on rows',
    'Editor tree Properties (real taps): a Vector feature row vs its layer row -- the Name, the buttons and the panels follow; a chevron tap moves no panel',
    'Editor tree on a phone 390x844 (real taps): starts folded to its title line "Layers N Feature › Layer +" (list + icon bar gone); the chevron (>= 28 px) opens it, a pick never folds it, the chevron folds it, the word Layers opens it',
    'Editor list separator on a phone 390x844 (real touch drags): up 60 shortens the list (stored), all the way up folds it, down from folded opens it; the canvas never moves',
    'Editor + menu on a phone 390x844 (a real tap): the declared heading ("Feature", ADD_PICKERS) first, then every feature row fully inside the menu\'s visible box and the screen, scrolled to its top; a tap at the first row\'s top edge lands on it'];
  await send('Emulation.setDeviceMetricsOverride', { ...T.desktop, deviceScaleFactor: 1, mobile: false });
  await reloadWithStorage({});
  await seedClearBoard(); // the template_1 frame, a Pen stroke on a Vector layer, a Wall
  if (!(await exists(T.props))) { for (const n of names) checkRow('layers', n, false, '', T.introducedBy); return; }
  for (const id of T.latticeOpen) await go(id, 700);
  await click(T.latticeGenerate, 3500);
  await openEditorTab('row:draw'); await sleep(600);
  // 1. the tree's shape
  const t = await jsJSON(TREE_STATE);
  const lat = t ? t.rows.filter((r) => r.type === 'lattice') : [];
  const kinds = lat[0] ? [...lat[0].subs].sort().join('|') : '';
  checkRow('layers', names[0],
    !!t && lat.length === 1 && /^Lattice \d+$/.test(lat[0].name) && kinds === [...T.latticeKinds].sort().join('|') && lat[0].members.split('|').length === 3
      && t.rows.filter((r) => r.key !== 'frame').every((r) => r.eye) && t.menus === 0 && t.deep === 0 && t.propsOutside,
    t ? `rows ${t.rows.map((r) => `${r.name}${r.subs.length ? ` [${r.subs.join(', ')}]` : ''}`).join('; ')}; lattice rows ${lat.length}; ⋯/toggles on rows ${t.menus}; third level ${t.deep}; Properties outside the list ${t.propsOutside}` : 'no list');
  // 2. Properties follow the selection: the Vector FEATURE row, then its LAYER row; a chevron tap moves nothing
  const vec = t ? t.rows.find((r) => r.type === 'draw') : null;
  const featId = vec ? `edStackRow_${vec.key.replace(/[^A-Za-z0-9_-]/g, '_')}` : '';
  const subId = vec ? await js(`(()=>{ const c=document.querySelector('#editorLayerStackList > [data-stack-key="${vec.key}"]'); const b=c && c.querySelector('.ed-stack-sub [data-ed-select]'); return b ? b.id : ''; })()`) : '';
  const f1 = featId ? await realTap(featId) : 'no Vector row'; await sleep(700);
  const pf = await jsJSON(PANELS_AT);
  const openIt = vec ? await js(`(()=>{ const c=document.querySelector('#editorLayerStackList > [data-stack-key="${vec.key}"]'); if (!c || c.classList.contains('subs-open')) return ''; const k=c.querySelector('[data-ed-caret]'); if (!k) return ''; k.id=k.id || '__mxVecCaret'; return k.id; })()`) : '';
  if (openIt) { await realTap(openIt); await sleep(400); }
  const f2 = subId ? await realTap(subId) : 'no layer row'; await sleep(700);
  const pl = await jsJSON(PANELS_AT);
  const caret = vec ? await js(`(()=>{ const c=document.querySelector('#editorLayerStackList > [data-stack-key="${lat[0] ? lat[0].key : vec.key}"] > .layer-card-head [data-ed-caret]'); if (!c) return ''; c.id=c.id || '__mxTreeCaret'; return c.id; })()`) : '';
  const c1 = caret ? await realTap(caret) : 'no chevron'; await sleep(500);
  const pc = await jsJSON(PANELS_AT);
  checkRow('layers', names[1],
    f1 === 'ok' && f2 === 'ok' && c1 === 'ok' && pf.scope.endsWith(':feature') && pl.scope.endsWith(':layer') && pf.actions.includes('stamp') && pf.actions.includes('delete')
      && pl.actions.includes('addLayer') && !pf.stamp && pl.stamp && pc.props === pl.props && pc.body === pl.body,
    `feature tap ${f1}: Name '${pf.name}', [${pf.actions.join(', ')}], Stamp panel ${pf.stamp} (${pf.scope}); layer tap ${f2}: Name '${pl.name}', [${pl.actions.join(', ')}], Stamp panel ${pl.stamp} (${pl.scope}); `
      + `chevron ${c1}: Properties top ${pl.props} -> ${pc.props}, panels top ${pl.body} -> ${pc.body}`);
  // 3. the phone
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }] });
  try {
    await send('Emulation.setDeviceMetricsOverride', { ...T.phone, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); // a phone's media: (pointer: coarse)
    await js(`(() => { try { sessionStorage.removeItem('bspline.editor.drawerHeightPx'); sessionStorage.removeItem('bspline.editor.layerListFolded'); localStorage.removeItem('bspline.editor.layerListHeightPx'); } catch (_) {} return 1; })()`);
    await send('Page.reload', {}); await waitApp();
    if (!(await editorOpen())) await click('viewMode_2d', 2500); // the editor opened, nothing picked yet
    for (let i = 0; i < 30 && !(await js('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
    const PHONE = `JSON.stringify((()=>{ const s=document.getElementById('editorLayerStack'), p=document.getElementById(${JSON.stringify(T.pathText)}), b=document.getElementById(${JSON.stringify(T.pathToggle)}), l=document.getElementById('editorLayerStackList');
      const h=(e)=>e && e.getClientRects().length ? Math.round(e.getBoundingClientRect().height) : 0; const pr=document.getElementById(${JSON.stringify(T.props)}), c=document.getElementById('editorSVGContainer');
      return { folded: !!s && s.classList.contains('is-folded'), path: p ? p.dataset.path || '' : '', pathShown: h(p) > 0, sameLine: !!p && !!b && p.parentElement === b.parentElement, btnH: h(b), listH: h(l),
        propsShown: h(pr) > 0, canvas: c ? Math.round(c.getBoundingClientRect().top) : null, stored: localStorage.getItem('bspline.editor.layerListHeightPx') }; })())`;
    const a0 = await jsJSON(PHONE); // the phone's start: folded to the title line
    const u = await realTap(T.pathToggle); await sleep(700); // the chevron opens
    const a1 = await jsJSON(PHONE);
    const picked = await go('row:draw', 900); // a pick: the list stays open
    const a2 = await jsJSON(PHONE);
    // a LAYER row of another feature: the list stays open, the line's path follows
    const pick = await js(`(()=>{ const b=[...document.querySelectorAll('#editorLayerStackList .ed-stack-sub [data-ed-select]')].find((x)=>x.getClientRects().length && !x.closest('.is-selected')); return b ? b.id : ''; })()`);
    const k = pick ? await realTap(pick) : 'no other row'; await sleep(900);
    const a3 = await jsJSON(PHONE);
    const f = await realTap(T.pathToggle); await sleep(700); // the chevron folds
    const a4 = await jsJSON(PHONE);
    const w = await realTap(T.title); await sleep(700); // the word Layers opens
    const a5 = await jsJSON(PHONE);
    checkRow('layers', names[2],
      a0.folded && a0.pathShown && a0.path !== '' && a0.listH === 0 && !a0.propsShown && a0.btnH >= T.minTouchPx && a0.sameLine
        && u === 'ok' && !a1.folded && a1.listH > 0 && a1.propsShown && picked === 'ok' && !a2.folded && a2.listH > 0
        && k === 'ok' && !a3.folded && a3.path !== a2.path
        && f === 'ok' && a4.folded && a4.pathShown && a4.path.includes('›') && a4.listH === 0 && !a4.propsShown && w === 'ok' && !a5.folded && a5.listH > 0,
      `start: folded ${a0.folded}, line path '${a0.path}' shown ${a0.pathShown}, list ${a0.listH} px, icon bar ${a0.propsShown}, chevron ${a0.btnH} px; chevron tap ${u}: folded ${a1.folded}, list ${a1.listH} px; `
        + `Vector pick ${picked}: folded ${a2.folded}, path '${a2.path}'; row tap ${k}: folded ${a3.folded}, path '${a3.path}'; chevron tap ${f}: folded ${a4.folded}, line '${a4.path}', list ${a4.listH} px; Layers tap ${w}: folded ${a5.folded}, list ${a5.listH} px`);
    // 4. the separator: real touch drags (the drawer's own splitter mechanism, a second instance)
    const dragSplit = async (dy) => {
      const at = await jsJSON(`JSON.stringify((()=>{ const e=document.getElementById(${JSON.stringify(T.split)}); if (!e || !e.getClientRects().length) return null; e.scrollIntoView({ block: 'nearest' }); const r=e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })())`);
      if (!at) return 'MISSING';
      await touchFrames({ send, sleep }, Array.from({ length: 13 }, (_, i) => [{ x: at.x, y: at.y + dy * i / 12 }]), { stepMs: 25 }); await sleep(600);
      return 'ok';
    };
    const d0 = await jsJSON(PHONE);
    const g1 = await dragSplit(-60); const d1 = await jsJSON(PHONE);
    const g2 = await dragSplit(-700); const d2 = await jsJSON(PHONE);
    const g3 = await dragSplit(100); const d3 = await jsJSON(PHONE);
    checkRow('layers', names[3],
      g1 === 'ok' && Math.abs(d0.listH - 60 - d1.listH) <= 2 && d1.stored === String(d1.listH) && !d1.folded && g2 === 'ok' && d2.folded
        && g3 === 'ok' && !d3.folded && d3.listH > 0 && d0.canvas === d1.canvas && d1.canvas === d2.canvas && d2.canvas === d3.canvas,
      `list ${d0.listH} px; up 60 ${g1}: ${d1.listH} px (stored ${d1.stored}); to the top ${g2}: folded ${d2.folded}; down 100 ${g3}: folded ${d3.folded}, ${d3.listH} px; canvas top ${[d0, d1, d2, d3].map((d) => d.canvas).join(' / ')}`);
    // 5. the + menu (owner 2026-12-24, his phone shot: "Feature" over the menu, its first row looked cut at the top)
    const want = await js(`import('./main/layer-stack.js').then((m) => (m.ADD_PICKERS.find((p) => p.grid === ${JSON.stringify(T.addGrid)}) || {}).heading || '')`);
    const tm = await realTap(T.addChip); await sleep(600);
    const m = await jsJSON(`JSON.stringify((()=>{ const g=document.getElementById(${JSON.stringify(T.addGrid)}); if (!g || g.style.display === 'none') return { open: false };
      const gr=g.getBoundingClientRect(), vb={ t: gr.top + g.clientTop, b: gr.top + g.clientTop + g.clientHeight }, H=window.visualViewport ? visualViewport.height : innerHeight;
      // what a row SHOWS: its own box and its children's (an icon or a label taller than a held row would spill out of it)
      const shows=(e)=>{ const rs=[e, ...e.children].map((x)=>x.getBoundingClientRect()); return { t: Math.min(...rs.map((r)=>r.top)), b: Math.max(...rs.map((r)=>r.bottom)) }; };
      const inBox=(x)=>x.t >= vb.t - 0.5 && x.b <= vb.b + 0.5 && x.t >= -0.5 && x.b <= H + 0.5;
      const head=g.firstElementChild, rows=[...g.querySelectorAll('.layer-add-option')];
      const f=rows[0], fr=f && f.getBoundingClientRect(), hit=f ? document.elementFromPoint(fr.left + fr.width / 2, fr.top + 3) : null;
      return { open: true, head: head && !head.matches('button') ? head.textContent.trim() : '', headIn: !!head && inBox(shows(head)), rows: rows.length,
        cut: rows.filter((r)=>!inBox(shows(r))).map((r)=>r.id.replace(/^.*_/, '')), scrollTop: g.scrollTop, box: [Math.round(vb.t), Math.round(vb.b)],
        hitFirst: !!hit && !!f && f.contains(hit) }; })())`);
    await realTap(T.addChip); await sleep(400); // closes it
    checkRow('layers', names[4],
      tm === 'ok' && m.open && want !== '' && m.head === want && m.headIn && m.rows >= 5 && m.cut.length === 0 && m.scrollTop === 0 && m.hitFirst,
      `+ tap ${tm}: open ${m.open}; heading '${m.head || ''}' (declared '${want}') inside ${m.headIn}; ${m.rows} rows, cut [${(m.cut || []).join(', ')}]; scrollTop ${m.scrollTop}; visible box ${(m.box || []).join('-')}; first row's top edge hit ${m.hitFirst}`);
  } finally {
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
    await send('Emulation.setDeviceMetricsOverride', { ...T.desktop, deviceScaleFactor: 1, mobile: false });
  }
}

// ---------------------------------------------------------------- each feature its own file (FEATURE_DOWNLOAD above)
// page side: every blob the page hands saveAs is kept (the download itself still goes to the real saveAs)
const DL_CATCH = `(()=>{ if (!window.__fdCatch) { window.__fdCatch = []; const real = window.saveAs;
  window.saveAs = (blob, name) => { window.__fdCatch.push({ blob, name }); try { if (real) real(blob, name); } catch (_) {} }; }
  window.__fdCatch.length = 0; return 1; })()`;
// page side: the last caught file, read as the type's file: an SVG's groups and brick fills, a PNG's signature + 16-bit IHDR
const DL_READ = `(async()=>{ const c = (window.__fdCatch || []).slice(-1)[0]; if (!c) return JSON.stringify(null);
  const { currentProjectName } = await import('./main/cloud-project-manager.js');
  const buf = new Uint8Array(await c.blob.arrayBuffer()); const out = { name: c.name, size: buf.length, board: currentProjectName() || 'B-Spline' };
  if (/\\.png$/.test(c.name)) { out.png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47; out.depth = buf[24]; return JSON.stringify(out); }
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(buf), 'image/svg+xml'), root = doc.documentElement;
  out.svg = root.tagName === 'svg' && !doc.querySelector('parsererror');
  out.art = [...root.querySelectorAll('g[id^="art:"]')].map((g) => g.id); out.frame = !!root.querySelector('g#frame');
  const fills = [...root.querySelectorAll('g[id^="bricks:"] path')].map((p) => (p.getAttribute('fill') || '').toLowerCase());
  out.bricks = fills.length; out.greyBricks = fills.filter((f) => /^#([0-9a-f]{2})\\1\\1$/.test(f)).length; out.grout = root.querySelectorAll('g[id^="grout:"]').length;
  return JSON.stringify(out); })()`;
/** A REAL right-click on the `type` feature row of list `list`, then a REAL tap on its menu's Download: the file it saved. */
async function downloadRow(list, type) {
  const F = FEATURE_DOWNLOAD;
  // the row's name where the pointer will press: scrolled to the MIDDLE of the sidebar (a 'nearest' scroll leaves a row above
  // at the scroller's top edge, under the sticky section head) and SETTLED (the sidebar keeps its scroll for a moment after a
  // pick, layer-stack.js holdCardRoom) -- re-read until the name is what the pointer hits there (realTap's rule)
  const POS = `JSON.stringify((()=>{ const c=document.querySelector('#${list} > [data-stack-type="${type}"]'); const n=c && c.querySelector(':scope > .layer-card-head .layer-card-name');
    if (!n) return null; n.scrollIntoView({ block: 'center' }); const r=n.getBoundingClientRect(); const x=r.left + r.width / 2, y=r.top + r.height / 2, h=document.elementFromPoint(x, y);
    return { x, y, name: n.textContent.trim(), hit: !!h && (h === n || n.contains(h)), cover: h ? (h.id || String(h.className || h.tagName)) : 'nothing' }; })())`;
  await sleep(1600); // past the last pick's scroll hold (CARD_HOLD_MS 1500)
  let at = null;
  for (let i = 0; i < 12; i++) { at = await jsJSON(POS); if (!at || at.hit) break; await sleep(250); }
  if (!at) return { err: 'no row' };
  if (!at.hit) return { err: `row name not under the pointer (covered by ${at.cover})`, row: at.name };
  const n0 = await js('(window.__fdCatch || []).length');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'right', buttons: 2, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'right', buttons: 0, clickCount: 1 });
  let item = '';
  for (let i = 0; i < 12 && !item; i++) {
    await sleep(250);
    item = await js(`(()=>{ const b=[...document.querySelectorAll('.context-menu-popover .context-menu-row')].find((r)=>(r.querySelector('.context-menu-row-label')?.textContent||'').trim()===${JSON.stringify(F.label)}); if (!b) return ''; b.id=b.id || '__fdDownload'; return b.id; })()`);
  }
  if (!item) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); return { err: 'no Download in the menu', row: at.name }; }
  const t = await realTap(item);
  for (let i = 0; i < 60 && (await js('(window.__fdCatch || []).length')) <= n0; i++) await sleep(500);
  const r = await jsJSON(DL_READ);
  return { tap: t, row: at.name, file: (await js('(window.__fdCatch || []).length')) > n0 ? r : null };
}
/** The file is `type`'s: its name '<board> - <row name>.<ext>', and its content that feature's alone. */
function fileOk(type, d) {
  const f = d && d.file, F = FEATURE_DOWNLOAD;
  if (!f || d.tap !== 'ok' || f.size <= 0) return false;
  const safe = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim();
  if (f.name !== `${safe(String(f.board).replace(/\.(json|stl)$/i, '')) || 'B-Spline'} - ${safe(d.row)}.${F.ext[type]}`) return false;
  if (type === 'height') return f.png && f.depth === 16;
  if (!f.svg || f.frame) return false;
  if (type === 'brick') return f.bricks > 0 && f.greyBricks === 0 && f.art.length === 0;
  if (type === 'lattice') return f.art.length >= 3 && f.bricks === 0;
  return f.art.length >= 1 && f.bricks === 0; // a Vector
}
const dlSaid = (d) => (d.err ? `${d.err}${d.row ? ` (row ${d.row})` : ''}` : d.file ? `row '${d.row}', tap ${d.tap}: ${d.file.name} ${d.file.size} B${d.file.png != null ? `, PNG ${d.file.png} ${d.file.depth}-bit`
  : `, art [${d.file.art.join(' ')}], bricks ${d.file.bricks} (grey ${d.file.greyBricks}), grout groups ${d.file.grout}, frame ${d.file.frame}`}` : `row '${d.row}', tap ${d.tap}: nothing saved`);
async function runFeatureDownload() {
  const F = FEATURE_DOWNLOAD;
  const names = F.types.map((t) => `Feature Download, main Features list (real right-click + tap): ${F.typeNames[t]} saves '<board> - <feature>.${F.ext[t]}', that feature only`);
  const edName = 'Feature Download, editor tree (real right-click + tap): every feature row saves its own file';
  await send('Emulation.setDeviceMetricsOverride', { ...F.desktop, deviceScaleFactor: 1, mobile: false });
  await reloadWithStorage({});
  await seedClearBoard(); // the template_1 frame, a Pen stroke on a Vector layer, a Wall
  for (const id of EDITOR_TREE_ROWS.latticeOpen) await go(id, 700);
  await click(EDITOR_TREE_ROWS.latticeGenerate, 3500);
  if (await editorOpen()) await apply();
  await js(`import('./main/sidebar-tabs.js').then((m) => { m.revealSidebarSection('panel-layers'); return 1; })`); await sleep(500);
  // the Pixel through the '+ Add feature' tile's own add (setup only: what is checked is the row menu's Download)
  const a = await js(`import('./main/layer-stack.js').then(async (m) => (await m.pickAddType('height')) || 'none')`); const b = 'ok'; await sleep(4000);
  // its paint layer painted (a soft blob) through the panel's own write: a heightmap with a range
  const painted = await js(`(async()=>{ const H = await import('./main/height-panel.js'); const Ra = await import('./core/height/raster.js');
    const rec = H.activeHeightLayer(); if (!rec) return 'no patch'; const l = rec.layers[0]; const cols = l.raster.cols, rows = l.raster.rows, d = new Float32Array(cols * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const q = Math.hypot(x - cols / 2, y - rows / 2) / (Math.min(cols, rows) * 0.3); if (q < 1) d[y * cols + x] = 0.25 * (1 - q * q); }
    H.selectPatchLayer(l.id); H.setPatchLayerField(l.id, 'raster', await Ra.encodeRaster(d, cols, rows)); return 'ok'; })()`);
  await sleep(1500);
  if (await editorOpen()) await apply();
  await js(`import('./main/sidebar-tabs.js').then((m) => { m.revealSidebarSection('panel-layers'); return 1; })`); await sleep(500);
  if (!(await exists(F.lists.sidebar))) { for (const n of [...names, edName]) checkRow('layers', n, false, '', F.introducedBy); return; }
  await js(DL_CATCH);
  for (const [i, t] of F.types.entries()) {
    const d = await downloadRow(F.lists.sidebar, t);
    checkRow('layers', names[i], fileOk(t, d), `${t === 'height' ? `Pixel added ${a}/${b}, painted ${painted}; ` : ''}${dlSaid(d)}`);
  }
  // the editor's tree: the same menu entry on every feature row
  if (!(await editorOpen())) await click('viewMode_2d', 2500);
  for (let i = 0; i < 30 && !(await js('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
  await sleep(800);
  const ed = [];
  for (const t of F.types) ed.push([t, await downloadRow(F.lists.editor, t)]);
  checkRow('layers', edName, ed.every(([t, d]) => fileOk(t, d)), ed.map(([t, d]) => `${F.typeNames[t]}: ${dlSaid(d)}${fileOk(t, d) ? '' : ' <- BAD'}`).join('; '));
  if (await editorOpen()) await apply();
}

// bricks UI review B2 (MAIN_PICK_OPENS_EDITOR above): the main app's selected brick region is the row the editor opens on
async function runMainPickOpensEditor() {
  const M = MAIN_PICK_OPENS_EDITOR;
  const name = 'Main app picks Brick frame, then 2D: the editor opens on Brick frame (its layer, the Brick tab, the Frame region)';
  if (!(await js(`import('./main/layer-stack.js').then((m) => typeof m.openEditorOnSelection === 'function', () => false)`))) { checkRow('layers', name, false, '', M.introducedBy); return; }
  if (await editorOpen()) await apply();
  const picked = await click(M.pick, 1200);
  const tapped = await realTap(M.door); await sleep(3000);
  for (let i = 0; i < 20 && !(await editorOpen()); i++) await sleep(500);
  const st = await jsJSON(`Promise.all([import('./main/editor-tabs.js'), import('./main/brick-panel.js'), import('./editor/layers.js')]).then(([t, b, L]) => {
    const ed = window.svgEditor, id = L.getActiveLayer(ed), l = (ed._layers || []).find((x) => String(x.id) === String(id));
    const sb = document.getElementById(${JSON.stringify(M.stampBranch)});
    return JSON.stringify({ kind: l ? l.brickKind || l.name : null, tab: t.getEditorTab(), region: (b.activeBrickRegion() || {}).id || null,
      stamp: !!sb && sb.offsetParent !== null }); })`);
  checkRow('layers', name, picked === 'ok' && tapped === 'ok' && st.kind === M.kind && st.tab === M.tab && st.region === M.region && !st.stamp,
    `pick ${picked}, 2D ${tapped}; editor layer ${st.kind}, tab ${st.tab}, region ${st.region}, Vector Stamp drawer ${st.stamp ? 'SHOWN' : 'hidden'}`);
  if (await editorOpen()) await apply();
}
