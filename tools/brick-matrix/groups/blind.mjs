import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { touchSeq } from '../touch.mjs';
import { blame, PROF_MARK } from '../blame.mjs';
import { tapWork, TAP_TRACE_CATEGORIES } from '../tap-work.mjs';
// Brick matrix group 'blind': no freeze without its card (Fred's rule: a loading signal before every long computation).
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

// ---- BLIND_BUDGET (seat D 2026-10-08, advisor pick after the phone audits -- tools/repro/art_phone_audit.mjs): each
// fix so far pinned its own path in a unit test (frame / photo stages, the brush bake, Generate's requires sync, the
// board size); nothing stopped the NEXT long computation from running before its card. Each row is a user action on
// Fred's phone rig -- 390x844, coarse pointer, REAL CDP touch, CPU throttled (`cpu`) for the measured action only --
// and its BLIND time: long-task ms before the card's first visible animation frame (sampled per frame; a long task's
// own entry is delivered after it ends, so a card set at the end of a blind task would read as shown -- MEASURED).
// THE MEASURE (advisor 2026-12-28, tools/brick-matrix/tap-work.mjs): a light Chrome trace of each timed action. A row fails
// when its TAP WORK -- the action's own JavaScript before the card (its input events, what they scheduled) -- is over its budget;
// AMBIENT -- every main-thread task t0 -> card, no 50 ms floor (paint / commit frames, the 3D loop, the tap) -- is reported
// against `ambientFlagMs` and only warns. The long-task blind above stays in each detail, labelled the old measure, for a
// transition (history), and decides a row only when its trace could not be read. Row names and budgets are unchanged.
// A row fails over its budget. `closeEditor`: Apply first (the editor closes, its board kept); `sidebar`: that sidebar tab, its collapsed panels opened (the editor closed); `open`: the
// editor, on that tab; `pre`: taps (unthrottled) that set the action up; `act`: { tap } an element id,
// { tapSel } a selector, { set, value } a field's input + change, { stroke } a touch drag in board fractions,
// { drag, values } a slider's input ticks then its release.
// A SEQUENTIAL group (index.mjs): --parallel runs it alone after the others, so no other group's load is in its timing.
export const BLIND_BUDGET = {
  viewport: { width: 390, height: 844 },
  cpu: 4,
  quietMs: 800,
  // a long task is only REPORTED from 50 ms, so any real freeze before the card reads >= ~50: 25 catches every one (MEASURED
  // broken: 52-281 ms; fixed: 0, once 1 ms -- a task overlapping the card's first frame); raised per row only with a reason.
  // Kept for TAP WORK (2026-12-28): its rows with a card read 0.9-11.8 ms over 5 runs on main 8e053c12; a 60 ms busy loop in
  // the eye's tap read red
  budgetMs: 25,
  // AMBIENT's flag (warns, never fails). MEASURED 2026-12-28, 5 runs on main 8e053c12 (CPU x4): the rows with a card read
  // 1-91 ms (the eye's hide row the highest, 50-91: its paint / commit frames and the 3D frames in flight; every other row
  // under 45); 150 sits well above all of them, so a flag means more than the usual frames
  ambientFlagMs: 150,
  // LOAD CALIBRATION -- DETECTION ONLY (advisor 2026-10-09: it must never pass a row on its own). On a FAIL the page
  // runs a fixed workload under the same CPU throttle, `runs` times, and its median is set against `quietMs`, the
  // same workload's median on a quiet PC: the FAIL's detail then says how loaded the machine was at that moment
  // ("machine loaded x2.4" from `loadedAt`), so a gate reader can tell a load-inflated FAIL from a real one. The verdict
  // never changes. quietMs: MEASURED 2026-10-09 (seat D, right after a gate, nothing else heavy: the app page at 390 px,
  // CPU x4, 2 probes x 7 runs -> medians 331 / 342 ms, single runs 280-373): a load factor under ~1.15 is noise, so a
  // loaded verdict starts at 1.5.
  calibration: { iterations: 3e6, runs: 3, quietMs: 336, loadedAt: 1.5 },
  rows: [
    { name: 'Board width change (sidebar, editor closed)', sidebar: 'board', act: { set: 'widthIn', value: 7.25 }, fixedBy: '497e30d' },
    // the sidebar phone audit's small ones (advisor: the budget pins them)
    { name: 'Output: Colour edges', sidebar: 'output', act: { tap: 'colourEdges' } },
    // the layer stack (Fred 2026-11-23): Vector stamping's '+' moved to the LAYERS stack's '+ Add layer > Draw' (the same add
    // behind the same 'heightMask' card, main/layer-stack.js); the picker opens first (pre), the Draw tile is the timed tap
    { name: 'Layers: add a Draw layer', sidebar: 'layers', pre: ['layerStackAddBtn'], act: { tap: 'layerStackAdd_draw' } },
    // the SVG Blueprint is per layer now: in the open Draw card (the row above left the new Draw layer's card open)
    { name: 'Layers: Draw card Blueprint Clear', sidebar: 'layers', act: { tap: 'btnStampClear' } },
    // MEASURED: no task at all on one run, one 57 ms task (no rebuild, no card) on another -- the long-task floor, left as
    // the Scissors check's 53 ms was (advisor); pinned here against a real regression
    { name: 'Surface: Reset tweaks', sidebar: 'surface', act: { tap: 'filterTweaksReset' }, budgetMs: 100 },
    // seat A's re-time 2026-10-09 (smoothRadius 1944 ms "blind" on the photo board): the drag's rebuild starts after the
    // drag + its debounce, ~0.85 s past t0 -- a settle counting quiet from t0 ended the row before it (seat D, MEASURED)
    { name: 'Surface: smoothing slider drag', sidebar: 'surface', act: { drag: 'smoothRadiusSlider', values: [2, 3, 4, 5] } },
    // the layer stack: a fresh board has no Brick layer, so its tools (the Brick card's body) are not in the page until one is added
    // bricks-ui-cleanup item 1 (2027-01-01): Generate is a re-roll, shown only while something laid reads the seed -- '+ Brick'
    // lays the plain stretcher wall (nothing random: no Generate), so the Wall gets Uneven lengths first (the seed then moves
    // its bricks), and goes back to 0 after, so the rows below time the same board as before
    { name: 'Wall Generate (a re-roll: Uneven lengths laid)', sidebar: 'layers', preSidebar: ['layerStackAddBtn', 'layerStackAdd_brick'], open: 'row:brick', pre: ['region:wall', 'set:brickUneven=0.5'], act: { tap: 'brickGenerate' }, post: ['set:brickUneven=0'], fixedBy: '200ad4c' },
    { name: 'Brush stroke', pre: ['brickTool_brush'], act: { stroke: [[0.22, 0.45], [0.78, 0.5]] }, fixedBy: '12718cf' },
    { name: 'Raised brush stroke', pre: ['brickTool_brush', 'set:brickRaisedLevel=0.0625'], act: { stroke: [[0.22, 0.62], [0.78, 0.64]] }, fixedBy: '12718cf' }, // brick regions: the Brush at Raised 1/16 in (the Raised brush merged in)
    { name: 'Grout cut stroke', pre: ['brickTool_groutCut'], act: { stroke: [[0.3, 0.2], [0.7, 0.75]] }, post: ['brickTool_brush'], fixedBy: '12718cf' }, // Fred 2026-12-27: its own tool
    { name: 'Area brush stroke', pre: ['region:wall', 'brickTool_area', 'brickWallAreaWidth_2'], act: { stroke: [[0.3, 0.3], [0.62, 0.38]] } },
    { name: 'Frame tab Generate', pre: ['row:frame'], act: { tap: 'editorFrameGenerate' } },
    // (the Photo tab's four rows and Surface > Photo's two left with the photo, Fred 2026-11-23)
    // the sidebar's quick settings on a board WITH bricks (seat D 2026-10-09, feedback audit on seat A's loaded board:
    // a pick re-rendered the Brick panel before its stage could paint, 53-79 ms frozen with no card)
    // the Brick panel's body is the Brick card's now (main/layer-stack.js HOSTED): its card is opened first (pre), then stays open
    // the Bricks regroup (Fred 2026-12-28, B): Brick type / Brick colour / Grout colour live ONLY in each layer's block -- the
    // Wall row picked in the sidebar (a touch), then its own controls (the colour: its swatch opens the app's mosaic, a cell picked)
    { name: 'Wall card: brick type Grey brick (bricks laid)', closeEditor: true, sidebar: 'layers', pre: ['layerCardName_bricks', 'sidebar:wall'], act: { tap: 'brickSet_4' } },
    { name: 'Wall card: brick colour from the mosaic (bricks laid)', sidebar: 'layers', pre: ['brickColour_field'], act: { tapSel: '.color-mosaic-cell:nth-child(5)' } },
    // general-size (Fred 2027-01-01): the ONE grout colour is the Bricks row's (General's Grout, Full -- the matrix runs Full), no
    // layer card's: the Bricks row is picked by its name (there is no 'bricks' brick layer for a 'sidebar:' step to find)
    { name: 'Bricks card: grout colour None (bricks laid)', sidebar: 'layers', pre: ['layerCardName_bricks'], act: { tap: 'brickGroutColorNone' } },
    // seat A's re-time 2026-10-09 (loaded board): the size nudge's apply serialised every carved layer in the tap, 55-85 ms
    // before the 'frame' card -- main/ui-bindings.js PARAM_STAGES
    { name: 'Board width change (bricks laid)', sidebar: 'board', act: { set: 'widthIn', value: 7.5 } },
    // owner 2026-12-24 ("Hidden layers shouldn't be carved"): the sidebar eye takes the layer out of the heights -- a re-mask + a
    // rebuild behind their cards; the tap's own sync work (the canvas classes over every laid brick) must not run before one
    { name: 'Sidebar eye: hide the Bricks (bricks laid)', sidebar: 'layers', act: { tap: 'layerCardEye_bricks' } },
    { name: 'Sidebar eye: show the Bricks again', sidebar: 'layers', act: { tap: 'layerCardEye_bricks' } },
    // the Art tab (seat A's re-time 2026-10-09, main e6c4f35: 0.56-0.9 s with no feedback at all) -- in order, each on
    // the last one's board: a Generate, its Undo, the Redo, a Shape Generate, its Undo
    // redesign phase 2: the lattices are the top-level Lattice tab's (a real tap reaches its own Art tabs, not Draw's);
    // the editor tree (owner 2026-12-23): the Lattice tab shows no Art-tab strip -- its tool row holds both lattice tools
    // Lattice regions (Fred 2026-12-25): ONE Lattice panel, ONE Regenerate, no tool to arm -- the Lattice row (+ Add makes and
    // generates one when the board has none) shows it; its Boundary (Board / Shape / Frame) rebuilds at once
    { name: 'Art: Lattice Regenerate', open: 'row:draw', pre: ['row:lattice'], act: { tap: 'shapeLatticeGenerate' } },
    { name: 'Art: Undo after a Regenerate', act: { tap: 'editorUndo' } },
    { name: 'Art: Redo', act: { tap: 'editorRedo' } },
    { name: 'Art: Lattice Boundary Shape (rebuilds)', pre: ['row:lattice'], act: { tap: 'shapeLatticeKindShape' } },
    { name: 'Art: Undo after the Boundary change', act: { tap: 'editorUndo' } },
    // seat D 2026-10-09 (Fred's projects: 3D after a Generate ~120 ms blind): the phone's 3D toggle = Apply; its first
    // step 'saving the drawing' is on screen before the commit
    { name: '3D (Apply) after the edits', act: { tap: 'viewMode_3d_editor' } },
  ],
};
export const sequential = true; // index.mjs: --parallel runs it alone, after the parallel groups
export const runsLast = true; // it reloads the page

let sleep, send, onCdp, js, jsJSON, shot, checkRow, waitApp, pickLayerRow, pickRegion;
export function bind(ctx) { ({ sleep, send, onCdp, js, jsJSON, shot, checkRow, waitApp, pickLayerRow, pickRegion } = ctx); }
export async function run() { await runBlindBudget(); }

/** Pure: the calibration's words for a FAIL's detail -- never a verdict. `medianMs` = this moment's workload median. */
export function loadNote(medianMs, cal = BLIND_BUDGET.calibration) {
  if (!Number.isFinite(medianMs)) return 'calibration: not measured';
  if (!cal.quietMs) return `calibration ${Math.round(medianMs)} ms (no quiet baseline declared)`;
  const x = medianMs / cal.quietMs, r = Math.round(x * 10) / 10;
  return `calibration ${Math.round(medianMs)} ms vs quiet ${cal.quietMs} ms: ${x >= cal.loadedAt ? `machine loaded x${r} -- this FAIL may be load; re-run quiet` : `machine not loaded (x${r}) -- a real FAIL`}`;
}
// the fixed workload (integer + sqrt math, no allocation); returns its time in ms
const CALIBRATE = (n) => `(() => { const t = performance.now(); let s = 0; for (let i = 0; i < ${n}; i++) s = (s + Math.sqrt(i ^ (s & 1023))) % 1e9; return performance.now() - t + (s < 0 ? 1 : 0); })()`;
async function calibrate(cal = BLIND_BUDGET.calibration) {
  await send('Emulation.setCPUThrottlingRate', { rate: BLIND_BUDGET.cpu });
  const t = [];
  try { for (let i = 0; i < cal.runs; i++) t.push(await js(CALIBRATE(cal.iterations))); } finally { await send('Emulation.setCPUThrottlingRate', { rate: 1 }); }
  return t.sort((a, b) => a - b)[Math.floor(t.length / 2)];
}

// a fresh page, as Fred opens it: storage cleared, Math.random seeded (a fresh start picks a random frame and terrain --
// the same pick every run, so the rows time the same board)
const FRESH_SEEDED = `try { localStorage.clear(); } catch (e) {}
  (() => { let a = 0x2f6b9d1; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;
// the page-side recorders: long tasks, and the card's first visible frame after each action's start
const RECORDERS = `(() => { if (window.__blindRec) return 1; window.__blindRec = 1;
  const el = () => document.getElementById('loading-stage'); window.__vis = () => { const e = el(); return !!e && !e.hidden && e.getClientRects().length > 0; };
  window.__long = []; window.__shown = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push({ start: e.startTime, dur: e.duration }); }).observe({ entryTypes: ['longtask'] });
  { let was = false; const tick = () => { const v = window.__vis(); if (v && !was) window.__shown.push(performance.now()); was = v; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  // settled = QUIET ms with no long task since the action ENDED (this is called right after it) and no stage on screen
  // (seat D 2026-10-09: quiet counted from t0 could end a row before its own debounced rebuild began)
  window.__blind = async (t0, quiet) => { const W = (ms) => new Promise((r) => setTimeout(r, ms)); const t1 = performance.now(), tEnd = t1 + 30000;
    for (;;) { await W(100); const last = window.__long.filter((e) => e.start >= t0 - 5).reduce((m, e) => Math.max(m, e.start + e.dur), t1);
      if ((performance.now() - last >= quiet && !window.__vis()) || performance.now() > tEnd) break; }
    const tasks = window.__long.filter((e) => e.start >= t0 - 5), shown = window.__shown.find((t) => t >= t0 - 5);
    const cut = shown ?? Infinity;
    return JSON.stringify({ blindMs: Math.round(tasks.reduce((s, e) => s + Math.max(0, Math.min(e.start + e.dur, cut) - e.start), 0)),
      cardMs: shown == null ? null : Math.round(shown - t0), actMs: Math.round(t1 - t0), longestMs: Math.round(tasks.reduce((m, e) => Math.max(m, e.dur), 0)),
      tasks: tasks.map((e) => [Math.round(e.start - t0), Math.round(e.dur)]) }); };
  return 1; })()`;

const touch = (points, stepMs = 30, opts) => touchSeq({ send, sleep }, points, stepMs, opts); // a tap never waits on the page's reply (touch.mjs)
const centreOf = (sel) => jsJSON(`JSON.stringify((() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null;
  e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return r.width && r.height ? [r.left + r.width / 2, r.top + r.height / 2] : null; })())`);
async function tap(sel) { const c = await centreOf(sel); if (!c) return false; await touch([c]); return true; }
// the editor layer stack (Fred 2026-11-24): a 'row:<kind>' step picks that layer's row in the stack with the same real touch
// brick regions: 'region:<id>' picks a region by its layer row (a touch); 'set:<id>=<value>' types a field's value (the Brush's Raised level)
let lastPick = ''; // what the last row:/region: pick returned ('ok' or what stopped it), for the FAIL detail
const picked = (r) => { lastPick = String(r); return r === 'ok'; };
const step = async (id) => (lastPick = '', String(id).startsWith('row:') ? picked(await pickLayerRow(String(id).slice(4), { wait: 700, tapper: (x, y) => touch([[x, y]]) }))
  : String(id).startsWith('region:') ? picked(await pickRegion(String(id).slice(7), { wait: 700, tapper: (x, y) => touch([[x, y]]) }))
  // 'unfold:<type>:<group>': a main-app card's folded group (main/layer-stack.js mirrorRegion) opened with a touch on its head; an open one is left
  : String(id).startsWith('unfold:') ? (await js(`(()=>{ const h=document.querySelector('[data-card-group-toggle="${String(id).slice(7)}"]'); return h ? (h.getAttribute('aria-expanded')==='true' ? 'open' : 'folded') : 'missing'; })()`).then((st) => (st === 'folded' ? tap(`[data-card-group-toggle="${String(id).slice(7)}"]`) : st === 'open')))
  // 'sidebar:<kind>': the main sidebar's brick layer row of that kind (Wall / Frame / Strokes) picked with a touch
  : String(id).startsWith('sidebar:') ? (await js(`(()=>{ const l=(window.svgEditor?._layers||[]).find((x)=>x && x.brickKind===${JSON.stringify(String(id).slice(8))}); return l ? 'layerCardSub_bricks__' + String(l.id).replace(/[^A-Za-z0-9_-]/g, '_') : ''; })()`).then((rid) => (rid ? tap('#' + rid) : false)))
  : String(id).startsWith('set:') ? (await js(`(()=>{ const [k, v]=${JSON.stringify(String(id).slice(4))}.split('='); const e=document.getElementById(k); if(!e) return false; e.value=v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); return true; })()`))
  : tap('#' + id));
async function strokeIn(fracs) {
  const pts = await jsJSON(`JSON.stringify((() => { const ed = window.svgEditor, m = ed._sketchLayer.node.getScreenCTM(); const P = ${JSON.stringify(fracs)}.map(([fx, fy]) => [ed._mW * fx, ed._mH * fy]);
    const out = []; for (let i = 1; i < P.length; i++) for (let k = i === 1 ? 0 : 1; k <= 12; k++) { const x = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k / 12, y = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k / 12; out.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]); }
    return out; })())`);
  await touch(pts); return true;
}
async function doAct(a) {
  if (a.tap) return tap('#' + a.tap);
  if (a.tapSel) return tap(a.tapSel);
  if (a.set) return js(`(() => { const e = document.getElementById(${JSON.stringify(a.set)}); if (!e) return false; e.value = String(${JSON.stringify(a.value)});
    e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  if (a.stroke) return strokeIn(a.stroke);
  if (a.drag) { // a slider dragged: an input per value, 120 ms apart, then the release's change
    for (const v of a.values) {
      if (!(await js(`(() => { const e = document.getElementById(${JSON.stringify(a.drag)}); if (!e) return false; e.value = String(${v}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`))) return false;
      await sleep(120);
    }
    return js(`(() => { document.getElementById(${JSON.stringify(a.drag)}).dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  }
  return false;
}

// BLIND_PROFILE=<regex> (opt-in, seat D 2026-10-11): the matching rows' actions run under the CPU profiler and print which
// app code ran before the card and in their longest tasks (blame.mjs). Every row still runs, in order: a row's state is
// what the rows before it left (a filtered run skipped the row that opens the editor -- measured: setup control missing).
const PROFILE = process.env.BLIND_PROFILE ? new RegExp(process.env.BLIND_PROFILE, 'i') : null;
// the tasks a profiled row blames on their own (BLIND_PROFILE_TASK_MS, default 100): 40 names a pointerdown's 60 ms one
const PROFILE_TASK_MS = Number(process.env.BLIND_PROFILE_TASK_MS || 100);
// BLIND_HASH=<regex> (opt-in, gate-flakes 2026-12-24): each matching row's action runs on a fixed Math.random (reseeded just
// before it: Generate's new seed is a draw, so a timing-dependent number of earlier draws gave each run its own bricks), and
// after it settles the row prints a hash of what it laid -- every [data-brick-gen] element's tag + attributes, the ids drawn
// at run time left out -- and of the brick settings the session saved, so a fix that moves work behind a card proves the lay is
// byte-identical: run before and after, the HASH lines must match.
const HASH = process.env.BLIND_HASH ? new RegExp(process.env.BLIND_HASH, 'i') : null;
const RESEED = `(() => { let a = 0x5eed1; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return 1; })()`;
const BOARD_HASH = `JSON.stringify((() => {
  const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };
  const node = window.svgEditor && window.svgEditor._sketchLayer && window.svgEditor._sketchLayer.node;
  const drawn = ['id', 'data-layer', 'data-brick-owner']; // ids drawn at run time (the element, its layer, its record)
  const own = (n) => n.tagName + ' ' + [...n.attributes].filter((a) => !drawn.includes(a.name)).map((a) => a.name + '=' + a.value).sort().join(' ');
  const laid = node ? [...node.querySelectorAll('[data-brick-gen]')].map((n) => [own(n), ...[...n.querySelectorAll('*')].map(own)].join(' / ')) : [];
  let bs = null; try { bs = JSON.parse(localStorage.getItem('splineGenLastSession') || 'null').P.brickSettings || null; } catch (e) { bs = null; }
  const settings = JSON.stringify(bs);
  return { bricks: laid.length, bricksHash: fnv(laid.join(String.fromCharCode(10))), seed: bs ? bs.seed : null, settingsHash: fnv(settings) };
})())`;

// the timed action's light trace (tap-work.mjs): on before t0, read after the row settles. The mark set at t0 names the page's
// main thread and t0's trace time.
const T0_MARK = 'blindT0';
// BLIND_TAP_DUMP=<regex> (opt-in): the matching rows' traces are written as JSON (BLIND_TAP_DUMP_DIR, default the OS temp
// folder) -- to read what TAP WORK counted, or to make a test fixture from a real trace
const DUMP = process.env.BLIND_TAP_DUMP ? new RegExp(process.env.BLIND_TAP_DUMP, 'i') : null;
function dumpTrace(name, events, t0, m) {
  const f = path.join(process.env.BLIND_TAP_DUMP_DIR || os.tmpdir(), `blind-trace-${name.replace(/[^A-Za-z0-9]+/g, '_')}-${Date.now()}.json`);
  fs.writeFileSync(f, JSON.stringify({ t0, m, events }));
  console.log(`  TRACE ${name}: ${events.length} events -> ${f}`);
}
async function startTapTrace() {
  const events = []; let done; const complete = new Promise((r) => { done = r; });
  const off = onCdp((msg) => {
    if (msg.method === 'Tracing.dataCollected') { for (const e of msg.params.value) events.push(e); } else if (msg.method === 'Tracing.tracingComplete') done();
  });
  const r = await send('Tracing.start', { categories: TAP_TRACE_CATEGORIES, transferMode: 'ReportEvents' });
  if (r.error) { off(); console.log(`  blind: no trace (${r.error.message}) -- the long-task number decides`); return { stop: async () => [] }; }
  await sleep(300); // the page's trace buffer is on before the mark (the earlier probes' wait)
  return { stop: async () => { try { await send('Tracing.end'); await Promise.race([complete, sleep(20000)]); } finally { off(); } return events; } };
}
/** A gesture act (a stroke, a slider drag): its window starts at its release (tap-work.mjs fromRelease) -- the moves before
 *  it are the gesture's live feedback. A tap / a field set: from t0. */
export const isGesture = (act) => !!(act && (act.stroke || act.drag));
/** Pure: a row's detail -- TAP WORK (the verdict), AMBIENT (a flag), and the old long-task number, labelled, for the transition.
 *  A row with no card has no "before the card": its ambient (t0 -> settled) is reported, not flagged. */
export function blindDetail(m, tw, budget, flagMs = BLIND_BUDGET.ambientFlagMs) {
  const lastEnd = m.tasks.reduce((e, [s, d]) => Math.max(e, s + d), 0);
  const flag = m.cardMs == null ? 'no card: to settled, not flagged' : `flag at ${flagMs}`;
  const high = m.cardMs != null && tw && tw.ambientMs > flagMs ? ' AMBIENT HIGH -- a flag, not a failure' : '';
  const from = tw && tw.fromMs > 0 ? ` from the gesture's release at ${tw.fromMs} ms` : '';
  const head = tw
    ? `tap work ${tw.tapMs} ms (budget ${budget}), ambient ${tw.ambientMs} ms (${flag})${high}${from}`
    : 'tap work: no trace read (the old long-task number decides)';
  const top = tw && tw.tapTop.length ? `, tap top ${tw.tapTop.map(([ms, l]) => `${ms}ms ${l}`).join(' | ')}` : '';
  return `${head}, card at ${m.cardMs ?? 'never'} ms (the action took ${m.actMs} ms)${top}; old measure (transition): long-task blind ${m.blindMs} ms, longest task ${m.longestMs} ms, ${m.tasks.length} tasks to ${lastEnd} ms, first ${JSON.stringify(m.tasks.slice(0, 6))}`;
}

async function runBlindBudget() {
  const B = BLIND_BUDGET;
  await send('Emulation.setDeviceMetricsOverride', { ...B.viewport, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] });
  const added = await send('Page.addScriptToEvaluateOnNewDocument', { source: FRESH_SEEDED });
  try { await send('Page.reload', {}); await waitApp(); } finally { await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: added.result.identifier }); }
  await sleep(3000);
  await js(RECORDERS);
  if (PROFILE) { await js(PROF_MARK); await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 }); }
  try {
    for (const row of B.rows) {
      const budget = row.budgetMs ?? B.budgetMs, name = `No blind freeze (phone, CPU x${B.cpu}): ${row.name} -- under ${budget} ms before its card`;
      if (row.closeEditor) { await tap('#editorApply'); await sleep(4000); }
      if (row.sidebar) {
        // the ONE shared tab UI shows one section at a time (2026-12-31): reveal the section that holds the row's own control
        // (its act target, else its first setup control), else the row's branch's first section -- the same revealSidebarSection the other groups use
        const target = row.act.tap || row.act.set || row.act.drag || (row.pre || [])[0] || '';
        await js(`(async () => { const m = await import('./main/sidebar-tabs.js'); const t = m.SIDEBAR_TABS.find((x) => x.id === ${JSON.stringify(row.sidebar)});
          const el = document.getElementById(${JSON.stringify(target)}); const keys = m.SIDEBAR_TABS.flatMap((x) => m.branchSections(x)); let p = el; while (p && !keys.some((c) => p.classList && p.classList.contains(c))) p = p.parentElement; const k = p && keys.find((c) => p.classList.contains(c)); // a hosted body (the Brick card's) sits in a nested panel: climb to the declared section
          m.revealSidebarSection(k || t.sections[0]); return 1; })()`);
        await sleep(800);
        await js(`(async () => { const root = document.querySelector('.cad-sidebar'); if (!root) return 0; for (const h of root.querySelectorAll('.panel-header.collapsed')) { if (h.getClientRects().length) { h.click(); await new Promise((r) => setTimeout(r, 150)); } } return 1; })()`);
      }
      for (const id of row.preSidebar || []) { await tap('#' + id); await sleep(1500); }
      if (row.open) {
        await js(`(async () => { const m = document.getElementById('svgEditorModal'); if (!m || m.style.display === 'none') document.getElementById('viewMode_2d').click();
          for (let i = 0; i < 80 && !window.svgEditor?._draw; i++) await new Promise((r) => setTimeout(r, 250)); return 1; })()`);
        await sleep(2500); // the opening card (item 41) is off the tab strip before the tab is tapped
        const opened = await step(row.open); await sleep(1500);
        if (!opened) console.log(`blind ${name}: open step ${row.open} -> ${lastPick}`);
      }
      let ready = true, failedStep = '';
      for (const id of row.pre || []) { if (!(await step(id))) { ready = false; failedStep = `${id} -> ${lastPick}`; break; } await sleep(700); }
      await sleep(1200); // the setup's own work settles before the measured action
      if (!ready) { checkRow('blind', name, false, `setup control missing (${(row.pre || []).join(', ')}): ${failedStep}`); continue; }
      const trace = await startTapTrace(); // unthrottled, before t0: not timed (the throttle -> t0 gap stays as it was)
      await send('Emulation.setCPUThrottlingRate', { rate: B.cpu });
      let markT = null;
      const prof = !!PROFILE && PROFILE.test(row.name);
      if (prof) { await send('Profiler.start'); markT = await js('window.__profMark()'); }
      if (HASH && HASH.test(row.name)) await js(RESEED); // before t0: not timed
      const t0 = await js(`(console.timeStamp(${JSON.stringify(T0_MARK)}), performance.now())`); // the mark = t0 in the trace
      const did = await doAct(row.act);
      const m = did ? await jsJSON(`window.__blind(${t0}, ${B.quietMs})`) : null;
      await send('Emulation.setCPUThrottlingRate', { rate: 1 });
      const traced = await trace.stop();
      if (DUMP && DUMP.test(row.name)) dumpTrace(row.name, traced, t0, m);
      const tw = m ? tapWork(traced, { t0Mark: T0_MARK, endMs: m.cardMs ?? Infinity, fromRelease: isGesture(row.act) }) : null;
      if (prof) {
        const p = (await send('Profiler.stop')).result?.profile;
        if (p && m) {
          const end = m.tasks.reduce((e, [s, d]) => Math.max(e, s + d), 0);
          const w = [['before card', t0, t0 + (m.cardMs ?? end)], ...m.tasks.filter(([, d]) => d >= PROFILE_TASK_MS).map(([s, d]) => [`task @${s} ${d}ms`, t0 + s, t0 + s + d])];
          console.log(`  PROFILE ${row.name}: card ${m.cardMs ?? 'never'} ms, blind ${m.blindMs} ms`);
          for (const b of blame(p, w, markT, 6)) console.log(`   ${b.w}: ${b.top.map(([ms, c]) => ms + 'ms ' + c).join(' || ')}`);
        }
      }
      // the verdict: TAP WORK against the row's budget; no trace read (its mark lost) -> the old long-task number decides
      const ok = !!m && (tw ? tw.tapMs <= budget : m.blindMs <= budget);
      const load = ok || !m ? '' : ` -- ${loadNote(await calibrate())}`; // detection only: the verdict above is final
      checkRow('blind', name, ok, m ? `${blindDetail(m, tw, budget)}${load}` : 'the action could not be done');
      if (!ok) await shot(`FAIL_blind_${row.name.replace(/[^A-Za-z0-9]+/g, '_')}`);
      if (HASH && HASH.test(row.name)) { const h = await jsJSON(BOARD_HASH); console.log(`  HASH ${row.name}: bricks ${h.bricks} ${h.bricksHash}, seed ${h.seed}, saved brick settings ${h.settingsHash}`); }
      for (const id of row.post || []) { await step(id); await sleep(500); } // (a plain id is a tap, as before; 'set:' types a field)
    }
  } finally {
    await send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
  }
}
