// Brick matrix group 'lay': lay warnings, the bands-reduced note, a wall with no Frame element, the sidebar Frame-bands pick, carving under a flat wall,
// strokes following the global size and the quick Set (A6).
import { dragIn } from './areas.mjs';
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

// ---- lay warnings (seat 37, audit B1, fb-app dd5a59c): bands that cover the whole board leave no room for the
// wall -- the app says so, and the wall comes back when the bands fit again (before the fix it never did).
export const LAY_WARNING = {
  template: 'template_9',
  // item 28: a stack too deep for the board is reduced first, so "no room for the wall" is now a board too narrow
  // for even ONE band: T9 7x9 at 1-1/2 in (measured: no wall; at 3/4 in a 146-brick wall). T86 item 30: there the single
  // band is now NARROWED to fill the web -- still no wall, so the warning still shows, beside the band-fit note
  tooManySize: 1.5, // inches, typed in the size stepper (brickSize; Fred 2026-12-25: the dropdown retired)
  fitsSize: 0.75, // inches (was the retired dropdown's 'quarter3': the number box took it as no value, so row 2 stayed at 1-1/2)
  tooMany: 'brickFramePreset_three_band', // brick regions: the main app's Frame card (the quick Frame bands row retired)
  fits: 'brickFramePreset_single_soldier',
  notes: { sidebar: 'brickLayWarnings', editor: 'brickEditorLayWarnings' },
  text: 'no room for the wall', // a stable part of "The frame bands cover the whole board -- no room for the wall: ..."
  introducedBy: 'dd5a59c',
};

// ---- F35 item 63 (seat D): the MAIN sidebar's Frame bands pick lays the frame when none is on the board (measured on
// T18 before the fix: wall laid, quick Soldier -> 0 frame bricks, 3D unchanged); under template None (item 66: the board
// rectangle) the row stays live and the pick lays the bands along the board edge.
export const QUICK_FRAME_LAYS = {
  template: 'template_18', pick: 'brickFramePreset_single_soldier', row: 'brickFramePresetList', // brick regions: the main app's
  noTemplatePick: 'brickFramePreset_double_course', introducedBy: 'item 63', card: 'sidebar:frame', // Frame card (quick row retired)
  // A1 (3D-panel audit): a stack that only partly fits says so in the SIDEBAR too (T18 7x9: 1 of 3 laid, measured)
  // bricks-ui-cleanup item 5 (2027-01-01): said ONCE, where the band count is picked -- the Options note (the sidebar Frame
  // card's too), no longer the lay-notes box
  reducedPick: 'brickFramePreset_three_band', sidebarNote: 'brickFrameOptionsNote', reducedText: 'Bands reduced to fit the board:',
};

// ---- bands reduced to fit (T86 item 28 engine `bandsReduced`; F35 item 35 note, seat 37 fb-app 21a1ffd): on T1 7x9
// at the 1.25 in default, 3-band keeps 1 band -- the wall stays, the note says so, the dropped bands' rows are disabled.
export const BANDS_NOTE = {
  template: 'template_1', tooDeep: 'brickFramePreset_three_band', fits: 'brickFramePreset_single_soldier',
  note: 'brickFrameOptionsNote', text: 'Bands reduced to fit the board: 1 of 3 laid.', // (bricks-ui-cleanup item 5: the one place)
  // Fred 2026-10-10 ("unused band should just be hidden"): the bands not laid (2 and 3) have no controls; band 1 keeps its own
  unlaid: '[id^="brickFrameBandPattern_1_"], [id^="brickFrameBandPattern_2_"]', laid: '[id^="brickFrameBandPattern_0_"]',
  emptyWarning: 'brickEditorLayWarnings', introducedBy: '21a1ffd',
};

// ---- a wall with NO Frame element (F35 item 42, Fred: "I don't always use frames"): it fills the frame contour (the
// template's outer edge; the board rectangle for template None), no band reserve. Measured before: T18 7x10, 0.75 in,
// Wall only: x 1.00-6.00 (the Soldier band depth kept clear). `tol` = within a joint.
export const WALL_NO_FRAME = {
  cases: [{ template: 'template_18', heightIn: 10 }, { template: '', heightIn: 9 }],
  wallTool: 'region:wall', generate: 'brickGenerate', tol: 0.1,
  marker: "import('./editor/editor-brick-tool.js').then((m) => !!m.frameGeomForLay)",
};

// ---- a carving ART stroke under FLAT bricks (F35 item 44, seat E; Fred: "if there's a carving in art, the bricks don't work").
// Measured before (7x9 T1): every Flat brick the carve crosses moved off the stroke (1,752 points, max 0.10 in). The row lays a
// Wall (Flat tops, the new-board default), draws this stroke on the art layer (carving), and checks in 3D: the crossed bricks'
// points away from the stroke are unchanged, and the stroke itself cuts. It FAILS (not skips) on a build without the fix.
export const CARVE_UNDER_FLAT = {
  stroke: { a: { x: 1.6, y: 2.2 }, b: { x: 5.4, y: 6.8 }, widthIn: 0.35 }, farMarginIn: 0.15,
  wallTool: 'region:wall', generate: 'brickGenerate', minNearChangedShare: 0.9,
  // owner 2026-12-27: a new board's wall sits Smooth (core/bricks/library.js WALL_SITS) -- the row sets Flat tiles itself
  topMode: 'flat',
  introducedBy: 'F35 item 44',
};

// ---- grey by height (Fred 2026-10-08, "Yes, grey only"; seat D): on T1 with a Wall (Checkerboard raised accents) and a
// Frame, every brick is never a set colour or photo -- neutral grey right after a lay, its layer's height greys once the
// mask lands (core/bricks/height-grey.js, editor/brick-height-grey.js); the SVG download is flat greys, the accented
// pieces lighter; the repaint (the 'brick-height-greys' performance measure) stays inside `repaintBudgetMs`.
export const GREY_BY_HEIGHT = {
  // accent: Checkerboard, a Stretcher wall's own preset (0b04ee2: a pattern offers its own; Course bands is not one)
  template: 'template_1', accent: 'brickAccent_checker', wallTool: 'region:wall', frameTool: 'region:frame', generate: 'brickGenerate',
  // Fred 2026-10-15: a NEW board opens in the Colour look -- the download is checked in it first, then in Height grey
  // (General's 2D look switch, the real control) for the greys below. The 2D look retired 2026-12-28: its row shows only on
  // a saved Height grey board, so the board is made one first (as a loaded board: stored, then re-read), then the row is tapped
  heightLook: 'brickLook_height',
  repaintBudgetMs: 250, // MEASURED unthrottled at 1366 on the mock (3 layers, 141 x 181): 24-187 ms with a full re-encode
};

// ---- the runner, moved verbatim from run.mjs. Its page / CDP helpers are run.mjs's own, bound once by
// groups/index.mjs bindGroups(ctx) before the first runner runs.
let sleep, send, js, jsJSON, click, setValue, exists, heightsSettled, editorOpen, apply, rows, waitApp, checkRow, wallCount, openEditorTab, reloadWithStorage;
// ---- audit A6 (seat E, on seat D's draft): a drawn Brush stroke follows the GLOBAL brick size (Fred: single size), and the
// Strokes layer's own Brick type (the board-wide quick Set retired: Fred 2026-12-28, B -- per layer only). A real drag on a
// board with no Wall / Frame, then the size preset: the stroke re-lays at the new size; then a Wall laid, the Strokes tool
// picked again and its Brick type: the stroke takes the set. FAILS (not skips) without the fix.
export const STROKES_FOLLOW = {
  stroke: [[1.2, 4.5], [5.8, 4.5]], sizeIn: 0.75,
  layerSet: 'brickSet_4', setId: 4, wallTool: 'region:wall', brushTool: 'brickTool_brush', generate: 'brickGenerate',
};

export function bind(ctx) { ({ sleep, send, js, jsJSON, click, setValue, exists, heightsSettled, editorOpen, apply, rows, waitApp, checkRow, wallCount, openEditorTab, reloadWithStorage } = ctx); }
export async function run() { await runGreyByHeight(); await runLayWarnings(); await runBandsNote(); await runWallNoFrame(); await runQuickFrameLays(); await runCarveUnderFlat(); await runStrokesFollow(); }

async function noteState(id) {
  return (await jsJSON(`JSON.stringify((()=>{ const n=document.getElementById(${JSON.stringify(id)}); if(!n) return { missing: true }; return { shown: n.offsetParent !== null && getComputedStyle(n).display !== 'none', text: (n.textContent||'').trim() }; })())`));
}
// F35 item 42 (WALL_NO_FRAME above): Wall only, no Frame element -> the wall's box = the frame contour's box
async function runWallNoFrame() {
  const N = WALL_NO_FRAME;
  for (const c of N.cases) {
    const name = `No Frame element (${c.template || 'template None'}): the wall fills the frame contour`;
    await reloadWithStorage({});
    if (!(await js(N.marker))) { checkRow('lay', name, false, '', 'F35 item 42'); continue; }
    await js(`(()=>{ const h=document.getElementById('heightIn'); h.value=${JSON.stringify(String(c.heightIn))}; h.dispatchEvent(new Event('change')); return 1; })()`); await sleep(2000);
    await openEditorTab('row:frame');
    await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); s.value=${JSON.stringify(c.template)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
    await openEditorTab('row:brick'); await click(N.wallTool, 900); await click(N.generate, 2500);
    const m = await jsJSON(`(async()=>{ const ed=window.svgEditor; const fp=await import('./editor/editor-frame-profile.js'); const cf=await import('./editor/contour-from-frame.js');
      const ctx=fp.frameContext(ed); const sil=ctx?cf.frameContourSilhouette(ctx,0,0):null;
      const cpts = sil && sil.primitives ? sil.primitives.flatMap((p)=>Object.values(p).filter((v)=>v&&typeof v==='object'&&'x' in v).map((v)=>[v.x,v.y])) : [[0,0],[ed._mW,ed._mH]];
      const wpts=[...ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="wall"]')].flatMap((n)=>n.getAttribute('points').trim().split(/[ ]+/).map((q)=>q.split(',').map(Number)));
      const bb=(p)=>[Math.min(...p.map((q)=>q[0])),Math.max(...p.map((q)=>q[0])),Math.max(...p.map((q)=>q[1]))];
      return JSON.stringify({ wall: wpts.length ? bb(wpts) : null, contour: bb(cpts), frame: ed._sketchLayer.node.querySelectorAll('[data-brick="frame"]').length }); })()`);
    // x left / x right / the bottom (a template's top is often an arch: its apex is not in the primitives' points)
    const ok = !!m.wall && m.frame === 0 && m.wall.every((v, i) => Math.abs(v - m.contour[i]) <= N.tol);
    checkRow('lay', name, ok, `wall x ${m.wall ? m.wall[0].toFixed(2) + '-' + m.wall[1].toFixed(2) + ' bottom ' + m.wall[2].toFixed(2) : 'none'} vs contour x ${m.contour[0].toFixed(2)}-${m.contour[1].toFixed(2)} bottom ${m.contour[2].toFixed(2)}; frame bricks ${m.frame}`);
  }
  if (await editorOpen()) await apply();
}

// F35 item 44 (CARVE_UNDER_FLAT above): a carving art stroke under Flat bricks moves no brick point off the stroke
async function runCarveUnderFlat() {
  const C = CARVE_UNDER_FLAT, name = 'Carving art under Flat bricks: crossed bricks keep their tops, the stroke cuts';
  await reloadWithStorage({});
  await openEditorTab('row:brick'); await click(C.wallTool, 900); await click(C.generate, 2500);
  await js(`import('./main/brick-panel.js').then((m)=>{ m.setBrickTopMode(${JSON.stringify(C.topMode)}); return 1; })`);
  await apply(); await heightsSettled(null);
  await js(`import('./core/state.js').then((m)=>{ window.__carveH0=Float32Array.from(m.lastResult.heights); return 1; })`);
  await openEditorTab('row:draw');
  // a fresh board's drawing has no layer since the layer stack (Fred 2026-11-23: a new file has no layers): the stroke goes on
  // the first drawing layer, made by the app's own addLayer when there is none (as a drawn stroke's ensureActiveLayer would)
  await js(`import('./editor/layers.js').then((L)=>{ const ed=window.svgEditor; const lid=(ed._layers.find((l)=>!l.brickKind && !l.holdsBricks) || L.addLayer(ed, { skipUndo: true })).id; const s=${JSON.stringify(C.stroke)};
    ed._sketchLayer.path('M'+s.a.x+','+s.a.y+' L'+s.b.x+','+s.b.y).fill('none').stroke({ color:'#000000', width:s.widthIn }).attr('data-layer', String(lid)); return 1; })`);
  await apply(); await heightsSettled(null);
  const m = await jsJSON(`(async()=>{ const st=await import('./core/state.js'); const A=window.__carveH0, B=st.lastResult.heights; const W=st.P.widthIn, H=st.P.heightIn;
    const nx=Math.round(Math.sqrt(A.length*W/H)), nz=A.length/nx; const s=${JSON.stringify(C.stroke)}, far=s.widthIn/2+${C.farMarginIn};
    const segD=(x,y)=>{ const dx=s.b.x-s.a.x, dy=s.b.y-s.a.y; let t=((x-s.a.x)*dx+(y-s.a.y)*dy)/(dx*dx+dy*dy); t=Math.max(0,Math.min(1,t)); return Math.hypot(x-(s.a.x+t*dx), y-(s.a.y+t*dy)); };
    const polys=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="wall"]')].map((n)=>{ const v=n.getAttribute('points').trim().split(/[ ,]+/).map(Number); const o=[]; for(let i=0;i+1<v.length;i+=2) o.push({x:v[i],y:v[i+1]}); return o; });
    const pip=(x,y,p)=>{ let c=false; for(let i=0,j=p.length-1;i<p.length;j=i++){ if(((p[i].y>y)!==(p[j].y>y)) && x<(p[j].x-p[i].x)*(y-p[i].y)/(p[j].y-p[i].y)+p[i].x) c=!c; } return c; };
    const crossed=polys.filter((p)=>{ for(let t=0;t<=1;t+=0.01){ if (pip(s.a.x+t*(s.b.x-s.a.x), s.a.y+t*(s.b.y-s.a.y), p)) return true; } return false; });
    let near=0, nearChanged=0, farOnCrossed=0, farOnCrossedChanged=0, maxFar=0;
    for (let j=0;j<nz;j++) for (let i=0;i<nx;i++) { const k=j*nx+i; const x=i/(nx-1)*W, y=(1-j/(nz-1))*H; const d=Math.abs(B[k]-A[k]); const sd=segD(x,y); // heights row 0 = the board's bottom edge (measured)
      if (sd < s.widthIn/2) { near++; if (d>1e-4) nearChanged++; continue; }
      if (sd > far && crossed.some((p)=>pip(x,y,p))) { farOnCrossed++; if (d>1e-4) { farOnCrossedChanged++; maxFar=Math.max(maxFar,d); } } }
    return JSON.stringify({ crossed: crossed.length, near, nearChanged, farOnCrossed, farOnCrossedChanged, maxFar:+maxFar.toFixed(4) }); })()`);
  const ok = m.crossed > 0 && m.farOnCrossed > 0 && m.farOnCrossedChanged === 0 && m.nearChanged >= C.minNearChangedShare * m.near;
  checkRow('lay', name, ok, `${m.crossed} bricks crossed; off-stroke points on them changed ${m.farOnCrossedChanged}/${m.farOnCrossed} (max ${m.maxFar} in); under the stroke ${m.nearChanged}/${m.near} cut`);
  if (await editorOpen()) await apply();
}

// a frame preset the frame redo (2026-12-26) no longer shows as its own chip is still declared and reachable through run.mjs
// click() (pickFramePreset): 'present' = the chip exists OR core/bricks/library.js FRAME_PRESETS declares the id
const presetReachable = async (id) => (await exists(id)) || (String(id).startsWith('brickFramePreset_')
  && !!(await js(`import('./core/bricks/library.js').then((L) => !!L.FRAME_PRESETS[${JSON.stringify(String(id).slice('brickFramePreset_'.length))}])`)));

async function runLayWarnings() {
  const W = LAY_WARNING;
  await send('Page.reload', {}); await waitApp();
  await openEditorTab('row:frame');
  await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); if(!s) return 0; s.value=${JSON.stringify(W.template)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2000)); return 1; })()`);
  await apply(); await heightsSettled(null);
  await js(`import('./main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('./main/layer-stack.js')).then(async (s) => { if (s.stackItems().some((i) => i.type === 'brick')) s.openLayerStackItem('bricks'); else await s.addStackFeature('brick'); return 1; })`);
  await click('sidebar:frame', 900); // brick regions: the Frame card holds the bands
  if (!(await presetReachable(W.tooMany))) { checkRow('lay', `${W.template}: too many bands -> no wall + notes`, false, '', W.introducedBy); return; }
  const size = async (id) => { // the Brick frame's size (the bands fit by it; per element since 2026-10-11), then the sidebar
    await openEditorTab('row:brick'); await click('region:frame', 900); await setValue('brickSize', id, 'change'); await sleep(2500);
    await apply(); await heightsSettled(null);
    await js(`import('./main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('./main/layer-stack.js')).then(async (s) => { if (s.stackItems().some((i) => i.type === 'brick')) s.openLayerStackItem('bricks'); else await s.addStackFeature('brick'); return 1; })`);
    await click('sidebar:frame', 900); // brick regions: the Frame card holds the bands
  };
  // 1. bands that cover the board: no wall, both notes say so
  await size(W.tooManySize);
  await click(W.tooMany, 2500);
  const side1 = await noteState(W.notes.sidebar);
  await openEditorTab('row:brick'); await click('region:wall', 900); // the Brick panel (and its note) shows once a tool is picked
  const walls1 = await wallCount(), ed1 = await noteState(W.notes.editor);
  const ok1 = walls1 === 0 && side1.shown && ed1.shown && side1.text.includes(W.text) && ed1.text.includes(W.text);
  checkRow('lay', `${W.template}: too many bands -> no wall + notes`, ok1, `wall ${walls1}, sidebar note ${side1.shown ? 'shown' : 'hidden'}, editor note ${ed1.shown ? 'shown' : 'hidden'}${side1.text.includes(W.text) ? '' : ' (text differs: ' + side1.text.slice(0, 60) + ')'}`);
  await apply(); await heightsSettled(null);
  // 2. bands that fit again: the wall comes back, both notes go
  await size(W.fitsSize);
  await click(W.fits, 2500);
  const side2 = await noteState(W.notes.sidebar);
  await openEditorTab('row:brick'); await click('region:wall', 900);
  const walls2 = await wallCount(), ed2 = await noteState(W.notes.editor);
  checkRow('lay', `${W.template}: bands fit again -> wall back, notes hidden`, walls2 > 0 && !side2.shown && !ed2.shown,
    `wall ${walls2}, sidebar note ${side2.shown ? 'shown' : 'hidden'}, editor note ${ed2.shown ? 'shown' : 'hidden'}`);
  if (await editorOpen()) { await apply(); await heightsSettled(null); }
}

// F35 item 63: the sidebar Frame bands pick lays a frame that is not on the board yet (QUICK_FRAME_LAYS)
async function runQuickFrameLays() {
  const Q = QUICK_FRAME_LAYS;
  const setTemplate = (t) => js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); if(!s) return 0; s.value=${JSON.stringify(t)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2000)); return 1; })()`);
  const frames = () => js(`window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="frame"]').length`);
  await reloadWithStorage({}); // the defaults: a Soldier preset that is not laid until the Frame tool lays it
  await openEditorTab('row:brick'); await setTemplate(Q.template);
  await click('region:wall', 800); await click('brickGenerate', 2500);
  await apply(); const z0 = await heightsSettled(null);
  const f0 = await frames();
  // a bug fix: an older build has the pick (it did nothing), so it runs and FAILS there -- only a build without it skips
  await click(Q.card, 900);
  if (!(await presetReachable(Q.pick))) { checkRow('lay', 'Sidebar Frame bands lays the frame (no Frame on the board)', false, '', Q.introducedBy); return; }
  await click(Q.pick, 2500); const z1 = await heightsSettled(z0);
  const f1 = await frames();
  checkRow('lay', 'Sidebar Frame bands lays the frame (no Frame on the board)', f0 === 0 && f1 > 0 && z1 !== z0, `frame bricks ${f0} -> ${f1}, 3D ${z1 !== z0 ? 'changed' : 'UNCHANGED'}`);
  await click(Q.reducedPick, 2500);
  const note = await jsJSON(`JSON.stringify((()=>{ const e=document.getElementById(${JSON.stringify(Q.sidebarNote)}); return { shown: !!e && getComputedStyle(e).display !== 'none', text: e ? e.textContent.trim() : '' }; })())`);
  checkRow('lay', 'Sidebar shows the band-fit note (a stack that only partly fits)', note.shown && note.text.startsWith(Q.reducedText), `sidebar note ${note.shown ? `"${note.text}"` : 'HIDDEN'}`);
  // template None = the board rectangle (item 66): the row stays live, a pick lays the bands along the board edge
  await openEditorTab('row:brick'); await setTemplate(''); await apply(); const z2 = await heightsSettled(z1);
  await click(Q.card, 900);
  const g = await jsJSON(`JSON.stringify((()=>{ const b=[...document.querySelectorAll('#${Q.row} button')]; return { n: b.length, off: b.filter((x)=>x.disabled).length }; })())`);
  await click(Q.noTemplatePick, 2500); const z3 = await heightsSettled(z2);
  const f3 = await frames();
  checkRow('lay', 'Sidebar Frame bands under template None lays along the board edge', g.n > 0 && g.off === 0 && f3 > 0 && z3 !== z2, `${g.off}/${g.n} greyed, frame bricks ${f3}, 3D ${z3 !== z2 ? 'changed' : 'UNCHANGED'}`);
}

async function runBandsNote() {
  const W = BANDS_NOTE;
  await reloadWithStorage({}); // the defaults (1.25 in)
  await openEditorTab('row:frame');
  await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); if(!s) return 0; s.value=${JSON.stringify(W.template)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2000)); return 1; })()`);
  await openEditorTab('row:brick');
  await click('region:wall', 800); await click('brickGenerate', 2000);
  await click('region:frame', 900); await click('brickGenerate', 2000);
  const read = () => jsJSON(`JSON.stringify({ note: (()=>{ const e=document.getElementById(${JSON.stringify(W.note)}); return e && e.offsetParent!==null ? e.textContent.trim() : null; })(),
    unlaid: document.querySelectorAll(${JSON.stringify(W.unlaid)}).length,
    laid: document.querySelectorAll(${JSON.stringify(W.laid)}).length,
    empty: (()=>{ const e=document.getElementById(${JSON.stringify(W.emptyWarning)}); return !!e && e.offsetParent!==null && getComputedStyle(e).display!=='none'; })() })`);
  await click(W.tooDeep, 2500);
  // bricks-ui-cleanup item 5: the Options note is built with its row, so it is looked for AFTER the pick (a new board's
  // None frame has no Options row, so no note yet)
  if (!(await exists(W.note))) { checkRow('lay', `${W.template}: 3-band reduced to fit -> note, wall kept, the unlaid bands hidden`, false, '', W.introducedBy); return; }
  const a = await read(), wa = await wallCount();
  checkRow('lay', `${W.template}: 3-band reduced to fit -> note, wall kept, the unlaid bands hidden`, wa > 0 && a.note === W.text && a.unlaid === 0 && a.laid > 0 && !a.empty,
    `wall ${wa}, note ${a.note === null ? 'HIDDEN' : `"${a.note}"`}, unlaid bands' controls ${a.unlaid} (0 = hidden), band 1's ${a.laid}, empty-wall warning ${a.empty ? 'SHOWN' : 'hidden'}`);
  await click(W.fits, 2500);
  const b = await read();
  checkRow('lay', `${W.template}: a stack that fits -> no note, its band shown`, b.note === null && b.laid > 0, `note ${b.note === null ? 'hidden' : `"${b.note}"`}, band 1's controls ${b.laid}`);
  if (await editorOpen()) await apply();
}

// audit A6 (STROKES_FOLLOW above): a drawn stroke follows the Brush's size and the Strokes layer's Brick type
async function runStrokesFollow() {
  const F = STROKES_FOLLOW;
  const read = () => jsJSON(`(()=>{ const n=window.svgEditor._sketchLayer.node; const sp=n.querySelector('[data-brick="brush-spine"]'); const s=sp?JSON.parse(sp.getAttribute('data-brick-settings')):{};
    return JSON.stringify({ pieces: n.querySelectorAll('[data-brick="brush"]').length, size: s.brickLengthIn, setId: s.setId, sets: [...new Set([...n.querySelectorAll('[data-brick="brush"]')].map((b)=>b.getAttribute('data-brick-set')))] }); })()`);
  await reloadWithStorage({});
  await openEditorTab('row:brick'); await click('brickTool_brush', 800);
  await dragIn(F.stroke); await sleep(1500);
  const a = await read();
  await setValue('brickSize', F.sizeIn, 'change'); await sleep(2500);
  const b = await read();
  checkRow('lay', 'A6: a stroke follows the Brush\'s size (no Wall / Frame on the board)', a.pieces > 0 && b.size === F.sizeIn && b.pieces !== a.pieces,
    `pieces ${a.pieces} -> ${b.pieces}, snapshot size ${a.size} -> ${b.size}`);
  await click(F.wallTool, 800); await click(F.generate, 2500);
  await click(F.brushTool, 800); await click(F.layerSet, 2500);
  const c = await read();
  checkRow('lay', 'A6: the Strokes layer\'s Brick type reaches a stroke', c.setId === F.setId && c.sets.length === 1 && c.sets[0] === String(F.setId),
    `stroke set ${b.setId} -> ${c.setId}, pieces' sets ${JSON.stringify(c.sets)}`);
  if (await editorOpen()) await apply();
}

// ---------------------------------------------------------------- grey by height
const GREY_FILLS = `(async () => { const g = await import('./core/bricks/height-grey.js'); const ed = window.svgEditor; const root = ed._sketchLayer.node.ownerSVGElement;
  const bricks = [...ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick-set]')];
  const own = (n) => 'url(#brick-height-grey-' + String(n.getAttribute('data-layer')).replace(/[^A-Za-z0-9_-]/g, '_') + ')';
  const neutral = bricks.filter((n) => n.getAttribute('fill') === g.NEUTRAL_BRICK_GREY).length, grey = bricks.filter((n) => n.getAttribute('fill') === own(n)).length;
  const imgsOk = bricks.filter((n) => n.getAttribute('fill') === own(n)).every((n) => { const id = own(n).slice(5, -1); const im = root.querySelector('#' + id + ' image'); return !!im && (im.getAttribute('href') || '').startsWith('data:image/png'); });
  return JSON.stringify({ n: bricks.length, neutral, grey, other: bricks.length - neutral - grey, imgsOk, textures: root.querySelectorAll('[id^="brickfill-"]').length }); })()`;
async function runGreyByHeight() {
  const G = GREY_BY_HEIGHT;
  await reloadWithStorage({});
  await openEditorTab('row:frame');
  await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); s.value=${JSON.stringify(G.template)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,1500)); return 1; })()`);
  await openEditorTab('row:brick');
  await click(G.wallTool, 900); await click(G.generate, 2500); await click(G.accent, 1200);
  await click(G.frameTool, 900); await click(G.generate, 2500);
  const a = await jsJSON(GREY_FILLS);
  checkRow('lay', 'Grey by height: right after a lay every brick is neutral grey or its own layer’s greys -- never a set colour or a photo', a.n > 0 && a.other === 0 && a.textures === 0,
    `${a.n} bricks: ${a.neutral} neutral, ${a.grey} height greys, ${a.other} other; photo patterns ${a.textures}`);
  await js(`(performance.clearMeasures && performance.clearMeasures('brick-height-greys'), 1)`);
  await apply(); await heightsSettled(null);
  let b = await jsJSON(GREY_FILLS);
  for (let t = 0; t < 30 && b.grey < b.n; t++) { await sleep(1000); b = await jsJSON(GREY_FILLS); }
  checkRow('lay', 'Grey by height: once the masks land every brick shows its own layer’s height greys (a real image)', b.n > 0 && b.grey === b.n && b.imgsOk && b.textures === 0,
    `${b.grey}/${b.n} bricks on their layer's greys; images ok ${b.imgsOk}; photo patterns ${b.textures}`);
  // the Colour look (a new board's): every brick path is its element's palette colour for its role (an accent-flagged one
  // the accent), as core/bricks/palette.js declares it; the grout stays its own paths
  const c = await jsJSON(`(async () => { const ed = window.svgEditor; const pal = await import('./core/bricks/palette.js'); const { P } = await import('./core/state.js');
    const svg = await ed.saveSvgDownload(); const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const want = new Map([...ed._sketchLayer.node.querySelectorAll('[data-brick][data-brick-role]')].map((n) => { const kind = n.getAttribute('data-brick');
      const role = n.getAttribute('data-brick-accent') === '1' ? 'accent' : n.getAttribute('data-brick-role');
      return [(n.getAttribute('data-brick-owner') || kind) + ':' + n.getAttribute('data-brick-id'), (pal.paletteOf(P.brickSettings, kind)[role] || '').toLowerCase()]; }));
    const fills = [...doc.querySelectorAll('g[id^="bricks:"] path')].map((p) => [p.id, (p.getAttribute('fill') || '').toLowerCase()]);
    const known = fills.filter(([id]) => want.has(id)), off = known.filter(([id, f]) => f !== want.get(id));
    return JSON.stringify({ look: pal.lookModeOf(P.brickSettings), n: fills.length, known: known.length, off: off.length, sample: off.slice(0, 3), colours: [...new Set(known.map(([, f]) => f))].length,
      grout: doc.querySelectorAll('g[id^="grout:"] path').length }); })()`);
  checkRow('lay', 'Colour look: a new board\u2019s SVG download paints each brick its element\u2019s palette colour (by role, the accents the accent), the grout its own paths',
    c.look === 'colour' && c.n > 0 && c.known === c.n && c.off === 0 && c.colours > 1 && c.grout > 0,
    `look ${c.look}; ${c.n} brick paths, ${c.known} matched to a brick, ${c.off} off the palette ${JSON.stringify(c.sample)}; ${c.colours} colours; ${c.grout} grout paths`);
  await js(`import('./core/state.js').then(({ P }) => { P.brickSettings.lookMode = 'height'; document.dispatchEvent(new CustomEvent('brickSettingsRestored')); return 1; })`);
  await js(`import('./main/brick-panel.js').then((m) => (m.revealBrickControl ? m.revealBrickControl(${JSON.stringify(G.heightLook)}) : 0, 1), () => 1)`);
  await click(G.heightLook, 800);
  const d = await jsJSON(`(async () => { const ed = window.svgEditor; const svg = await ed.saveSvgDownload(); const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const fills = [...doc.querySelectorAll('g[id^="bricks:"] path')].map((p) => [p.id, p.getAttribute('fill')]);
    const lvl = (f) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(f || ''); return m && m[1] === m[2] && m[2] === m[3] ? parseInt(m[1], 16) : null; };
    const accented = new Set([...ed._sketchLayer.node.querySelectorAll('[data-brick="wall"][data-brick-accent="1"]')].map((n) => (n.getAttribute('data-brick-owner') || 'wall') + ':' + n.getAttribute('data-brick-id')));
    const wallIds = new Set([...ed._sketchLayer.node.querySelectorAll('[data-brick="wall"]')].map((n) => (n.getAttribute('data-brick-owner') || 'wall') + ':' + n.getAttribute('data-brick-id')));
    const acc = fills.filter(([id]) => accented.has(id)).map(([, f]) => lvl(f)), plain = fills.filter(([id]) => wallIds.has(id) && !accented.has(id)).map(([, f]) => lvl(f)).sort((x, y) => x - y);
    const ms = performance.getEntriesByName('brick-height-greys').map((e) => e.duration);
    const grout = [...doc.querySelectorAll('g[id^="grout:"] path')].map((p) => lvl(p.getAttribute('fill')));
    // a cutter's import (seat D): the size in inches = the board; every brick / grout subpath closed, 3+ points
    const top = doc.documentElement, inches = top.getAttribute('width') === ed._mW + 'in' && top.getAttribute('height') === ed._mH + 'in';
    const open = [...doc.querySelectorAll('g[id^="bricks:"] path, g[id^="grout:"] path')].filter((p) => (p.getAttribute('d') || '').split('M').filter(Boolean)
      .some((sub) => !sub.trim().endsWith('Z') || sub.split('L').length < 3)).length;
    return JSON.stringify({ n: fills.length, notGrey: fills.filter(([, f]) => lvl(f) == null).length, urls: svg.split('url(#').length - 1, acc: acc.length, accMin: Math.min(...acc), plainMedian: plain[Math.floor(plain.length / 2)],
      repaints: ms.length, repaintMaxMs: ms.length ? Math.round(Math.max(...ms)) : null, grout: grout.length, groutNotGrey: grout.filter((v) => v == null).length, groutMax: Math.max(...grout), inches, open, size: top.getAttribute('width') + ' x ' + top.getAttribute('height') }); })()`);
  checkRow('lay', 'Grey by height: in the Height look the SVG download is one flat grey per brick, the raised accents lighter than the plain wall, the grout its own darker grey',
    d.n > 0 && d.notGrey === 0 && d.urls === 0 && d.acc > 0 && d.accMin > d.plainMedian && d.grout > 0 && d.groutNotGrey === 0 && d.groutMax < d.plainMedian && d.inches && d.open === 0,
    `${d.n} brick paths, ${d.notGrey} not grey, url refs ${d.urls}; ${d.acc} accented, plain median ${d.plainMedian} < darkest accent ${d.accMin}; ${d.grout} grout paths (not grey ${d.groutNotGrey}), lightest ${d.groutMax}; ${d.size}, open / degenerate paths ${d.open}`);
  checkRow('lay', `Grey by height: the repaint on a mask update stays under ${G.repaintBudgetMs} ms`, d.repaints > 0 && d.repaintMaxMs <= G.repaintBudgetMs,
    `${d.repaints} repaints, slowest ${d.repaintMaxMs} ms`);
}
