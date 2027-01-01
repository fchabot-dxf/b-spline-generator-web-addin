// Brick matrix group 'brush': the Brick stroke (Brush) settings and the Grout cut tool.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

import { E, click, set } from './_shared.mjs';

// the Brush's size for this group: 3/4 in, where the presets differ. KNOWN ISSUE (the same on main; the owner is asked separately):
// at the default 1-1/4 in brush size the 2-wide (band 0.4 in) and 1-wide (0.2 in) presets both round to ONE course and lay the
// same bricks. Main's preset rows only passed because every new stroke landed on a new layer id (data-layer is in the hash);
// on the fixed Strokes layer (brick regions) the rows saw the truth (ASUS on 95c2de6f).
export const setup = [{ brickSize: 0.75, why: 'Brush presets: 2-wide and 1-wide differ at 3/4 in (at 1-1/4 in both lay one course: known issue)' }];

export const rows = [
  // ---- Brush settings (new strokes)
  { name: 'Brush profile: Continuous', kind: 'brush', do: click('brickBtnProfileContinuous'), expect: E(false, true, null) },
  { name: 'Brush orientation: Soldier', kind: 'brush', do: click('brickBtnOrientationSoldier'), expect: E(false, true, null) },
  { name: 'Brush profile: Stripped', kind: 'brush', do: click('brickBtnProfileStripped'), expect: E(false, true, null) },
  // bricks-ui-cleanup item 2 (2027-01-01): the 1-wide / 2-wide picks merged into ONE Stretcher pick; the Stripes chips set the courses
  { name: 'Brush stripes: 2', kind: 'brush', do: click('brickBrushStripes_2'), expect: E(false, true, null) },
  { name: 'Brush preset: Flemish / Soldier / Flemish', kind: 'brush', do: click('brickBrushPreset_flemish_soldier_flemish_3'), expect: E(false, true, null) },
  { name: 'Brush preset: Stretcher', kind: 'brush', do: click('brickBrushPreset_stretcher_1'), expect: E(false, true, null) },
  // (the Stripe panel's brick-style rows left with the Brick Stripe tool -- Fred 2026-12-27, "Stripe is stupid")
  // F35 item 16 (seat 37): the Raised brush -- its Level lifts each new stroke's bricks (data-brick-height-offset);
  // its Grout mode waits for the engine's groutCut (main/brick-control-requires.js hides it until then).
  // Brick regions: the Raised brush merged into the Brush (its Level); Fred 2026-12-27: its Grout mode is the Grout cut TOOL.
  { name: 'Raised brush level 1/8', kind: 'brush', tool: 'brush', // brick regions: the Raised brush merged into the Brush (its Raised level)
    do: set('brickRaisedLevel', 0.125, 'input'), expect: E(false, true, null), introducedBy: '0f45668' },
  // (Fred 2026-12-27: Grout cut is its own TOOL, not a brush setting -- no settings row; the GROUT_CUT runner below draws
  // with it: 'Grout cut tool: a joint through the Wall, one undo step')
];

// ---- T86 item 10 (seat D): the Raised brush's GROUT mode cuts a joint through the laid Wall -- a stroke drawn with real
// pointer input (board inches through the sketch layer's screen transform) across the wall's interior. The check samples
// the line the app RECORDED (groutCutPolylines: the drawn stroke is simplified, so the declared points can sit outside a
// 0.034 in joint -- measured): under no wall piece after the cut, under wall pieces again after one Undo (+1 undo step).
// The piece COUNT is no criterion: a cut splits bricks but drops the pieces under the quarter-brick floor (measured on
// this group's board: 50 -> 49; T1 at 0.75 in: 193 -> 197).
export const GROUT_CUT = {
  tool: 'groutCut', stroke: [[1.8, 3.2], [3.5, 4.4], [5.2, 6.2]], // Fred 2026-12-27: the Grout cut is its own tool
  marker: 'groutCutPolylines', introducedBy: 'T86 item 10',
};
let js, jsJSON, send, sleep, openBrickTool, clickEl, checkRow, key;
export function bind(ctx) { ({ js, jsJSON, send, sleep, openBrickTool, click: clickEl, checkRow, key } = ctx); }
export async function run() { await runGroutCut(); await runBrushCut(); }

/** a kind's pieces vs a line (board inches): how many of its samples lie under a piece; null = the recorded cut. `stepIn`: one
 *  sample every stepIn inches along the line (absent: 6 per recorded segment, the Wall row's) -- a Brush stroke is a narrow band
 *  the line only crosses: 6 samples over the whole cut put one or two inside it, and with Stripes 2 that one can sit in the joint
 *  between the two courses (MEASURED on bricks-ui-cleanup 16c8b804: 0 after Undo with the stroke restored, 10 -> 9 pieces) */
const COUNTS = (line = null, kind = 'wall', stepIn = null) => `(async()=>{ const bt=await import('./editor/editor-brick-tool.js'); const { pointInPolygon }=await import('./core/bricks/index.js'); const ed=window.svgEditor;
  const wall=[...ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="${kind}"]')].map((n)=>n.getAttribute('points').trim().split(/\\s+/).map((s)=>{ const [x,y]=s.split(',').map(Number); return {x,y}; }));
  const line=${line ? JSON.stringify(line) : 'bt.groutCutPolylines(ed).flatMap((c)=>c.polyline)'}; const samples=[];
  for (let i=1;i<line.length;i++){ const a=line[i-1], b=line[i], n=${stepIn ? `Math.max(6, Math.ceil(Math.hypot(b.x-a.x, b.y-a.y) / ${stepIn}))` : '6'}; for (let k=0;k<n;k++) samples.push({x:a.x+(b.x-a.x)*k/n, y:a.y+(b.y-a.y)*k/n}); }
  const nodes=[...ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="${kind}"]')];
  const C=await import('./core/bricks/index.js');
  const hits=wall.map((pg,i)=>({ pg, i })).filter(({ pg })=>samples.some((s)=>pointInPolygon(s.x,s.y,pg))).slice(0,4)
    .map(({ pg, i })=>({ owner: nodes[i].getAttribute('data-brick-owner'), layer: nodes[i].getAttribute('data-layer'), n: pg.length, recut: C.bricksGroutCut([{ id: 'x', polygon: pg }], line, { widthIn: 0.034 }).length }));
  return JSON.stringify({ line, wall: wall.length, samples: samples.length, over: samples.filter((s)=>wall.some((pg)=>pointInPolygon(s.x,s.y,pg))).length, undo: ed._undoStack.length, hits }); })()`;
async function boardDrag(pts) {
  const at = async ([x, y]) => jsJSON(`(()=>{ const n=window.svgEditor._sketchLayer.node, m=n.getScreenCTM(), pt=n.ownerSVGElement.createSVGPoint(); pt.x=${x}; pt.y=${y}; const s=pt.matrixTransform(m); return JSON.stringify({x:s.x, y:s.y}); })()`);
  const ps = []; for (const q of pts) ps.push(await at(q));
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ps[0].x, y: ps[0].y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ps[0].x, y: ps[0].y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i < ps.length; i++) for (let k = 1; k <= 12; k++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ps[i - 1].x + (ps[i].x - ps[i - 1].x) * k / 12, y: ps[i - 1].y + (ps[i].y - ps[i - 1].y) * k / 12, button: 'left', buttons: 1 });
    await sleep(15);
  }
  const z = ps[ps.length - 1];
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: z.x, y: z.y, button: 'left', buttons: 0, clickCount: 1 });
}
async function runGroutCut() {
  const G = GROUT_CUT, name = 'Grout cut tool: a joint through the Wall, one undo step';
  if (!(await js(`import('./editor/editor-brick-tool.js').then((m) => typeof m.${G.marker} === 'function', () => false)`))) {
    checkRow('brush', name, false, '', G.introducedBy); return;
  }
  await openBrickTool(G.tool);
  const before = await jsJSON(COUNTS([]));
  await boardDrag(G.stroke); await sleep(3500);
  const after = await jsJSON(COUNTS()); // the recorded cut line
  await key('z'); await sleep(3500);
  const undone = await jsJSON(COUNTS(after.line)); // the same line, on the board as it was
  await openBrickTool('brush'); // leave the brush as the group found it
  const ok = after.samples > 0 && after.over === 0 && undone.over > 0 && after.undo === before.undo + 1 && undone.wall === before.wall;
  checkRow('brush', name, ok, `recorded stroke samples under a wall piece: ${after.over}/${after.samples} after the cut, ${undone.over} after Undo; wall pieces ${before.wall} -> ${after.wall} -> ${undone.wall}; undo steps +${after.undo - before.undo}`);
}

// ---- T86 item 10 extended (Fred: "also cut Brush bricks"): the same cut step on Brush strokes -- (a) a cut drawn across an
// existing Brush stroke, (b) a Brush stroke drawn across an existing cut. Either way: the recorded cut line under no Brush
// piece; Undo of the later stroke puts the uncut pieces back (a).
export const GROUT_CUT_BRUSH = { brushStroke: [[1.6, 5.0], [5.4, 5.2]], cut: [[3.3, 4.3], [3.6, 5.9]], sampleStepIn: 0.02, introducedBy: 'T86 item 10 (brush)' };
async function drawWith(tool, grout, pts) {
  await openBrickTool(grout ? GROUT_CUT.tool : tool);
  await boardDrag(pts); await sleep(3500);
}
async function runBrushCut() {
  const B = GROUT_CUT_BRUSH;
  const nameA = 'Grout cut through a Brush stroke: no Brush piece under it, Undo restores', nameB = 'A Brush stroke drawn after a Grout cut is cut too';
  if (!(await js(`import('./core/bricks/index.js').then((m) => typeof m.applyGroutCuts === 'function', () => false)`))) {
    checkRow('brush', nameA, false, '', B.introducedBy); checkRow('brush', nameB, false, '', B.introducedBy); return;
  }
  // (a) stroke, then the cut across it
  await drawWith('brush', false, B.brushStroke);
  await drawWith(GROUT_CUT.tool, true, B.cut);
  const a = await jsJSON(COUNTS(null, 'brush', B.sampleStepIn));
  await key('z'); await sleep(3500);
  const aUndone = await jsJSON(COUNTS(a.line, 'brush', B.sampleStepIn));
  await key('z'); await sleep(3000); // the brush stroke too: the board as the group found it
  checkRow('brush', nameA, a.samples > 0 && a.over === 0 && aUndone.over > 0,
    `recorded cut samples under a Brush piece: ${a.over}/${a.samples} after the cut, ${aUndone.over} after Undo (brush pieces ${a.wall} -> ${aUndone.wall})${a.over ? ` hits ${JSON.stringify(a.hits)} line ${JSON.stringify(a.line)}` : ''}`);
  // (b) the cut, then a stroke across it
  await drawWith(GROUT_CUT.tool, true, B.cut);
  await drawWith('brush', false, B.brushStroke);
  const b = await jsJSON(COUNTS(null, 'brush', B.sampleStepIn));
  await key('z'); await sleep(3000); await key('z'); await sleep(3000);
  await openBrickTool('brush');
  checkRow('brush', nameB, b.samples > 0 && b.wall > 0 && b.over === 0,
    `recorded cut samples under a Brush piece: ${b.over}/${b.samples} (brush pieces ${b.wall})`);
}
