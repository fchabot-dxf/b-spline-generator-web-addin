// Brick matrix group 'handedit': hand edits to laid bricks.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

// ---- F35 item 65 (seat D): a brick moved BY HAND (Select tool, a real drag) follows in the 3D and survives Apply +
// reopen. Measured before the fix: the move was stored as a transform the height mask never read -- 3D unchanged.
export const HAND_EDIT = {
  template: 'template_1', size: 1.5, // inches, typed in the size stepper (Fred 2026-12-25: the dropdown retired)
  selectTool: 'toolSelect', // (was eaten by the comment above: the row read 'not in this build' and skipped)
  dragBrickWidths: 0.6, // drag the middle wall brick right by this share of its own width
  introducedBy: 'item 65',
};

// ---- the Remove tool (Fred 2026-12-28, replaces the retired Missing bricks): on a phone (390 px, a REAL touch) the Remove
// tool's button and a tap on a wall brick take that one brick out; it stays out through Generate and Apply + reopen (the
// record re-matched to each lay, P.brickSettings.removals), the 3D changes, and a tap on the removed spot puts it back.
export const REMOVE_TOOL = {
  button: 'brickTool_remove', countChip: 'brickRemoveCount',
  viewport: { width: 390, height: 844 }, restore: { width: 1400, height: 900 },
  introducedBy: 'remove-brick-tool',
};

// ---- the runner, moved verbatim from run.mjs. Its page / CDP helpers are run.mjs's own, bound once by
// groups/index.mjs bindGroups(ctx) before the first runner runs.
import { touchSeq } from '../touch.mjs';
let js, jsJSON, click, setValue, sleep, exists, heightsSettled, editorOpen, apply, checkRow, openEditorTab, drag, send, realTap;
export function bind(ctx) { ({ js, jsJSON, click, setValue, sleep, exists, heightsSettled, editorOpen, apply, checkRow, openEditorTab, drag, send, realTap } = ctx); }
export async function run() { await runHandEdit(); await runRemoveTool(); }

// F35 item 65: a wall brick dragged by hand with the Select tool -> the 3D follows; the move survives Apply + reopen
async function runHandEdit() {
  const H = HAND_EDIT;
  await openEditorTab('row:brick');
  await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); if(!s) return 0; s.value=${JSON.stringify(H.template)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2000)); return 1; })()`);
  await click('region:wall', 800); await setValue('brickSize', H.size, 'change'); await sleep(2000); await click('brickGenerate', 2500);
  await apply(); const z0 = await heightsSettled(null);
  await openEditorTab('row:brick');
  if (!(await exists(H.selectTool))) { checkRow('handedit', 'Hand-moved brick: 3D follows, survives reopen', false, '', H.introducedBy); return; }
  await click(H.selectTool, 800);
  const b = await jsJSON(`JSON.stringify((()=>{ const ns=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="wall"]')]; const n=ns[Math.floor(ns.length/2)];
    const svg=window.svgEditor._sketchLayer.node.ownerSVGElement.getBoundingClientRect(), r=n.getBoundingClientRect();
    return { id: n.getAttribute('data-brick-id'), points: n.getAttribute('points'), fx: (r.x+r.width/2-svg.left)/svg.width, fy: (r.y+r.height/2-svg.top)/svg.height, fw: r.width/svg.width }; })())`);
  await drag([[b.fx, b.fy], [b.fx + b.fw * H.dragBrickWidths, b.fy]]);
  const piece = () => jsJSON(`JSON.stringify((()=>{ const n=window.svgEditor._sketchLayer.node.querySelector('[data-brick-id="${b.id}"]'); return n ? { points: n.getAttribute('points'), transform: n.getAttribute('transform') } : null; })())`);
  const after = await piece();
  await apply(); const z1 = await heightsSettled(z0);
  await openEditorTab('row:brick');
  const reopened = await piece();
  const moved = !!after && after.points !== b.points && !after.transform;
  checkRow('handedit', 'Hand-moved brick: 3D follows, survives reopen', moved && z1 !== z0 && !!reopened && reopened.points === after.points,
    `points ${moved ? 'moved' : 'UNMOVED'}${after && after.transform ? ' (transform ' + after.transform + ')' : ''}, 3D ${z1 !== z0 ? 'changed' : 'UNCHANGED'}, reopened ${reopened && after && reopened.points === after.points ? 'kept' : 'LOST'}`);
  if (await editorOpen()) await apply();
}

// the Remove tool at 390 px with real touches: one tap = one brick out (one undo step); kept through Generate and Apply +
// reopen; the 3D changes; a tap on the removed spot puts it back
async function runRemoveTool() {
  const R = REMOVE_TOOL;
  const NAME = 'Remove tool (phone tap): one brick out, kept through Generate + reopen, tap back restores';
  if (!(await js(`import('./editor/editor-brick-tool.js').then((m) => !!m.brickRemoveHandler)`))) { checkRow('handedit', NAME, false, 'no Remove tool in this build', R.introducedBy); return; }
  const touchTap = (x, y) => touchSeq({ send, sleep }, [[x, y]]);
  const WALL = `[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="wall"][data-brick-gen="1"]')]`;
  const POLY = `(n)=>n.getAttribute('points').trim().split(/\\s+/).map((p)=>{ const [x,y]=p.split(',').map(Number); return {x,y}; })`;
  // the board's state at board point p: wall bricks over it, the records, the count chip, the undo depth
  const state = (p) => jsJSON(`(async()=>{ const geo=await import('./core/bricks/geometry.js'); const st=await import('./core/state.js'); const poly=${POLY}; const ns=${WALL};
    return JSON.stringify({ wall: ns.length, cover: ${p ? `ns.filter((n)=>geo.pointInPolygon(${p.x},${p.y},poly(n))).length` : 'null'}, records: (st.P.brickSettings.removals||[]).length,
      chip: document.getElementById(${JSON.stringify(R.countChip)})?.textContent || null, undo: (window.svgEditor._undoStack||[]).length, mode: window.svgEditor._currentMode }); })()`);
  // a wall brick the finger can reach (its screen centre hits the editor canvas), nearest the canvas middle; its screen
  // centre + its board-inch centroid
  const target = () => jsJSON(`JSON.stringify((()=>{ const poly=${POLY}; const svg=window.svgEditor._sketchLayer.node.ownerSVGElement; const sr=svg.getBoundingClientRect();
    const mx=sr.left+sr.width/2, my=sr.top+sr.height/2; let best=null;
    for (const n of ${WALL}) { const r=n.getBoundingClientRect(); const x=r.left+r.width/2, y=r.top+r.height/2; const h=document.elementFromPoint(x,y);
      if (!h || !svg.contains(h)) continue; const d=Math.hypot(x-mx,y-my); if (best && best.d<=d) continue;
      const P=poly(n); best={ d, x, y, cx: P.reduce((a,q)=>a+q.x,0)/P.length, cy: P.reduce((a,q)=>a+q.y,0)/P.length }; }
    return best; })())`);
  if (await editorOpen()) await apply();
  const z0 = await heightsSettled(null);
  await send('Emulation.setDeviceMetricsOverride', { width: R.viewport.width, height: R.viewport.height, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(800);
  let detail = '', ok = false;
  try {
    await openEditorTab('row:brick'); await click('region:wall', 800);
    const tb = await realTap(R.button, touchTap); await sleep(900);
    const t = await target();
    if (tb !== 'ok' || !t) { detail = `Remove button ${tb}, reachable brick ${t ? 'yes' : 'NONE'}`; return; }
    const p = { x: t.cx, y: t.cy };
    const s0 = await state(p);
    await touchTap(t.x, t.y); await sleep(2500);
    const s1 = await state(p);
    await click('brickGenerate', 2500);
    const s2 = await state(p);
    await apply(); const z1 = await heightsSettled(z0);
    await openEditorTab('row:brick'); await click('region:wall', 800);
    const s3 = await state(p);
    if (s3.mode !== 'brickRemove') { await realTap(R.button, touchTap); await sleep(900); }
    const t2 = await jsJSON(`JSON.stringify((()=>{ const svg=window.svgEditor._sketchLayer.node.ownerSVGElement; const m=svg.getScreenCTM(); const q=svg.createSVGPoint(); q.x=${p.x}; q.y=${p.y};
      const l=window.svgEditor._sketchLayer.node.getScreenCTM(); const s=q.matrixTransform(l); return { x: s.x, y: s.y }; })())`);
    await touchTap(t2.x, t2.y); await sleep(2500);
    const s4 = await state(p);
    ok = s0.cover === 1 && s1.cover === 0 && s1.wall === s0.wall - 1 && s1.records === 1 && s1.undo === s0.undo + 1 && /^1 removed brick$/.test(s1.chip || '')
      && s2.cover === 0 && s2.records === 1 && z1 !== z0 && s3.cover === 0 && s3.records === 1 && s4.cover === 1 && s4.records === 0;
    detail = `tap: wall ${s0.wall}->${s1.wall}, over the spot ${s0.cover}->${s1.cover}, records ${s1.records}, undo +${s1.undo - s0.undo}, chip "${s1.chip}"; `
      + `Generate: over ${s2.cover}, records ${s2.records}; 3D ${z1 !== z0 ? 'changed' : 'UNCHANGED'}; reopen: over ${s3.cover}, records ${s3.records}; tap back: over ${s4.cover}, records ${s4.records}`;
  } finally {
    checkRow('handedit', NAME, ok, detail);
    if (await editorOpen()) await apply();
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
    await send('Emulation.setDeviceMetricsOverride', { width: R.restore.width, height: R.restore.height, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
  }
}
