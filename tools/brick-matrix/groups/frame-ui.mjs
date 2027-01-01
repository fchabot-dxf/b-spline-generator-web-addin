// Brick matrix group 'frame-ui': the frame presets' corners (a preset bundles its corner) + per-element accents.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

import path from 'node:path';
import { readFileSync } from 'node:fs';
import { set } from './_shared.mjs';
import { MIGRATION } from './migration.mjs';

// ---- group setup pins (advisor, 2026-10-05): what a group's rows depend on is declared, never the new-board default.
// The frame group's rows were measured at 1 in; the default moving to 1.25 in (37, 124b799) made T1 7x9 three soldier
// bands fill the board (B1's empty wall) and failed "Frame Set: Red Brick, the rock wall stays" -- a default leaking
// into a fixture, the same class as MIGRATION's neutral set. Applied when the group runs on its own (--parallel = the
// gate); an all-groups run shares one baseline with the wall group's own size rows, so it is left as is.
export const setup =
  // T86 item 28: frame-ui accents band 1 of three_band after its rock-frame row, so three ROCK rings (0.75 + 0.6 +
  // 0.75 in, declared widths that no brick size changes). On a 7x9 the fit rule keeps one ring at a 1/3 share; on a
  // 9x12 two fit under 1/3 and 1/2 alike (T1's narrowest gap 4.96 in). runFrameUi's own reload keeps the board.
  // resize-fit-default (3823f44a, Fred 2026-12-31): a NEW board's resize is Scale to fit -- 7x9 -> 9x12 would scale the bricks,
  // the joint and the rock rings by 9/7 (measured: size 1.607, joint 0.0437, one ring laid), so the pins keep sizes first
  [
    { pick: 'boardResizeModeGroup', value: 'keep', why: 'the 9x12 pins below keep the brick sizes (a new board scales to fit)' },
    { set: 'widthIn', value: 9, event: 'change', why: 'band 1 of three rock rings exists on a 9x12 board' },
    { set: 'heightIn', value: 12, event: 'change', why: 'band 1 of three rock rings exists on a 9x12 board' },
  ];

// ---- the runner, moved verbatim from run.mjs. Its page / CDP helpers are run.mjs's own, bound once by
// groups/index.mjs bindGroups(ctx) before the first runner runs.
let HERE, sleep, send, js, jsJSON, click, setValue, exists, CANVAS, heightsSettled, canvasSettled, editorOpen, apply, waitApp, checkRow, openEditorTab, reloadWithSession, drag, realTap;
export function bind(ctx) { ({ HERE, sleep, send, js, jsJSON, click, setValue, exists, CANVAS, heightsSettled, canvasSettled, editorOpen, apply, waitApp, checkRow, openEditorTab, reloadWithSession, drag, realTap } = ctx); }
export async function run() { await runFrameUi(); }

// Seat 37: item 33 (fb-app f0e3728) and per-element accents (ed618f3). Fred 2026-10-11: a frame PRESET bundles its corner
// -- item 33's Corners row is retired, the corner variants are preset chips (library.js QUOIN_VARIANT_OF + butt_frame /
// quoin_corners / double_course). Expected values are read from the app's OWN declarations in the page (core
// FRAME_PRESETS' declared corners, editor-brick-tool.js frameCornerOf) -- never copied numbers.
function frameUiState() {
  return `(async()=>{ const T=await import('./editor/editor-brick-tool.js'); const { P } = await import('./core/state.js'); const L=await import('./core/bricks/library.js');
    const G=await import('./core/bricks/height-grey.js').catch(()=>null);
    const greyOf=(n)=>'url(#brick-height-grey-'+String(n.getAttribute('data-layer')).replace(/[^A-Za-z0-9_-]/g,'_')+')';
    const s=P.brickSettings||{};
    const frames=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="frame"]')];
    return JSON.stringify({ ownCorner: T.frameCornerOf(s), preset: s.frameBandPreset, pick: s.frameCorner ?? null,
      presetCorners: Object.fromEntries(Object.entries(L.FRAME_PRESETS).map(([k,b])=>[k,(b[0]&&b[0].cornerStyle)||'mitre'])),
      pickChip: Object.fromEntries(Object.keys(L.FRAME_PRESETS).map((k)=>[k,(L.framePickOf(k).entry||{}).id||k])),
      picker: L.FRAME_PICKER.map((e)=>e.id), quoin: s.frameQuoin ?? null,
      quoinTiles: [...document.querySelectorAll('[id^="brickFrameQuoin_"]')].map((b)=>b.id.replace('brickFrameQuoin_','')),
      quoinRow: (document.getElementById('brickFrameQuoinRow')||{style:{display:'none'}}).style.display!=='none',
      quoinName: (document.getElementById('brickFrameQuoinTriggerName')||{}).textContent||'',
      cornerButtons: document.querySelectorAll('[id^="brickFrameCorner_"]').length,
      chips: [...document.querySelectorAll('[id^="brickFramePreset_"]')].map((b)=>b.id.replace('brickFramePreset_','')),
      activeChip: [...document.querySelectorAll('[id^="brickFramePreset_"].active')].map((b)=>b.id.replace('brickFramePreset_','')),
      frames: frames.length, notGrey: G ? frames.filter((n)=>{ const f=n.getAttribute('fill'); return f!==G.NEUTRAL_BRICK_GREY && f!==greyOf(n); }).length : frames.length }); })()`;
}
async function frameUiRead() { return jsJSON(frameUiState()); }
async function relaid(before) { return (await canvasSettled(before)) !== before; }

async function runFrameUi() {
  await send('Page.reload', {}); await waitApp();
  await openEditorTab('row:brick');
  await click('region:wall', 800); await click('brickGenerate', 2000);
  await click('region:frame', 900);
  await click('brickFramePreset_plain', 2000);
  // 1. no corner picker in the frame picker. Brick frame redo (Fred 2026-12-26) + the quoin system (Fred 2026-12-28): the
  //    frame picker lists its entries only (library.js FRAME_PICKER, no Quoin tile: the frames lay bands); every cornered
  //    preset (butt / lapped / the pre-redo quoins) is an older preset, shown only while a board uses it; the corners are
  //    their own picker, Corners (brickFrameQuoin_* tiles, core/bricks/quoin-types.js QUOIN_TYPES + Custom + Generate)
  let st = await frameUiRead();
  const cornered = Object.keys(st.presetCorners).filter((k) => st.presetCorners[k] !== 'mitre');
  // ornament-families (d4523e65, Fred 2026-12-31): a `hidden` type (Rosette) is no tile -- its look is Ornaments > Blocks now;
  // a saved board's pick still lays. The tiles = the types QUOIN_TYPES declares shown, in order, then Custom + Generate.
  const { shown: quoinTypes, hidden: hiddenTypes } = await jsJSON(`(async()=>{ const T=(await import('./core/bricks/quoin-types.js')).QUOIN_TYPES;
    return JSON.stringify({ shown: Object.keys(T).filter((k)=>!T[k].hidden), hidden: Object.keys(T).filter((k)=>T[k].hidden) }); })()`);
  checkRow('frame-ui', 'Presets: no corner picker in the frame picker (no Quoin tile); the Corners picker lists None + the quoin types + Custom + Generate',
    st.cornerButtons === 0 && cornered.length > 0 && [...st.chips].sort().join() === [...st.picker].sort().join() && !st.picker.includes('quoin') && cornered.every((k) => st.pickChip[k] === k)
      && st.quoinRow && st.quoinTiles.join() === [...quoinTypes, 'custom', 'generate'].join() && hiddenTypes.every((k) => !st.quoinTiles.includes(k)),
    `${st.cornerButtons} corner buttons, chips ${st.chips.join(',')} (picker ${st.picker.join(',')}), ${cornered.filter((k) => st.pickChip[k] === k).length}/${cornered.length} cornered presets older, Corners ${st.quoinRow ? 'shown' : 'HIDDEN'}: ${st.quoinTiles.join(',')} (hidden types ${hiddenTypes.join(',') || 'none'})`);
  // 2. each Corners type re-lays the frame at once, is the saved pick; the frame preset is untouched (a Corners pick lays
  //    the corners only)
  for (const id of quoinTypes.filter((t) => t !== 'none')) {
    await click('brickFrameQuoin_none', 1500);
    const before = await js(CANVAS);
    await click(`brickFrameQuoin_${id}`, 400);
    const moved = await relaid(before);
    const s2 = await frameUiRead();
    checkRow('frame-ui', `Corners: ${id} re-lays the frame at once and is the board's pick`, moved && s2.quoin === id && s2.preset === st.preset && s2.frames > 0,
      `re-laid ${moved}, pick ${JSON.stringify(s2.quoin)}, preset ${s2.preset}, chip "${s2.quoinName}", ${s2.frames} frame bricks, ${s2.notGrey} not grey`);
    // grey by height (Fred 2026-10-08, "grey only"): the corner stones read like every frame brick -- their layer's height
    // greys, or the neutral grey until its mask lands; never a set colour or a photo
    if (id === 'plain') checkRow('frame-ui', 'Corners: the corner stones wear the frame’s height greys', s2.notGrey === 0, `${s2.notGrey} of ${s2.frames} frame bricks neither their layer's greys nor neutral`);
  }
  // 2a. the retired Rosette corner's look (ornament-families d4523e65, Fred 2026-12-31: Rosette = Ornaments > Blocks > Bold rosette):
  //     on a cornered frame, the Blocks line's Bold rosette re-lays the frame at once, is the board's pick, and every laid corner
  //     stone wears it as its face; the frame preset and the Corners pick are untouched
  await click('brickFrameQuoin_raised', 1500);
  const ornOf = () => jsJSON(`(async()=>{ const { P } = await import('./core/state.js'); const n=window.svgEditor._sketchLayer.node;
    const st=[...n.querySelectorAll('[data-brick="frame"][data-brick-ornament-role="cornerStone"]')];
    const motif=(e)=>{ try { return JSON.parse(e.getAttribute('data-brick-quoin-look')||'{}').motif||null; } catch { return null; } };
    return JSON.stringify({ pick: ((P.brickSettings.frameOrnaments||{}).blocks||{}).motif||null, quoin: P.brickSettings.frameQuoin ?? null, preset: P.brickSettings.frameBandPreset,
      stones: st.length, rosettes: st.filter((e)=>motif(e)==='bold_rosette').length, line: !!document.getElementById('brickOrnFamily_blocks_bold_rosette') }); })()`);
  const o0 = await ornOf();
  const beforeOrn = await js(CANVAS);
  await click('brickOrnFamily_blocks_bold_rosette', 400);
  const ornMoved = await relaid(beforeOrn);
  const o1 = await ornOf();
  checkRow('frame-ui', 'Ornaments: Blocks > Bold rosette (the retired Rosette corner) re-lays the frame at once, is the board\'s pick, on every corner stone',
    o0.line && ornMoved && o1.pick === 'bold_rosette' && o1.stones > 0 && o1.rosettes === o1.stones && o1.quoin === 'raised' && o1.preset === st.preset,
    `line ${o0.line ? 'shown' : 'MISSING'}, re-laid ${ornMoved}, pick ${JSON.stringify(o1.pick)}, ${o1.rosettes}/${o1.stones} corner stones rosette (before ${o0.rosettes}), Corners ${JSON.stringify(o1.quoin)}, preset ${o1.preset}`);
  await click('brickOrnFamily_blocks_none', 1500);
  // 2b. frame-grout (Fred 2026-12-31: "picking Corners = Custom makes the Grout settings disappear" on the Frame layer): a named
  //     pick, then Custom (the real tiles): the Frame's Grout section and its three rows (joint depth, width, colour) stay on
  //     screen in the Frame's own section, and so do its Size and Colour rows (shared rows: never moved to another layer's)
  const groutOf = () => jsJSON(`JSON.stringify((()=>{ const vis=(id)=>{ const e=document.getElementById(id); if(!e) return false; const r=e.getBoundingClientRect(); return r.height>0 && getComputedStyle(e).display!=='none'; };
    const inSec=(id)=>(document.getElementById(id)?.closest('.brick-sec')||{}).id||'none';
    return { sec: vis('brickSec_frame_grout'), depth: vis('brickGroutDepthRow'), width: vis('brickGroutWidthRow'), paint: vis('brickGroutPaintRow'), size: vis('brickSizeBlock'),
      where: ['brickGroutDepthRow','brickGroutWidthRow','brickGroutPaintRow'].map(inSec).join(','), sizeIn: inSec('brickSizeBlock') }; })())`);
  await click('brickFrameQuoin_long_short', 1500);
  const gNamed = await groutOf();
  await click('brickFrameQuoin_custom', 1500);
  const gCustom = await groutOf();
  // accent-lift-only (Fred 2027-01-01, "remove the toggle then only keep the accent lift slider"): Custom has no Relief row (a
  // stone is an accent: the one Accent lift raises or sinks it), and the Accent lift row is never hidden
  const lift = await jsJSON(`JSON.stringify({ reliefRow: !!document.getElementById('brickFrameQuoinParam_relief'),
    liftHidden: (document.getElementById('brickAccentLiftRow')||{style:{display:'none'}}).style.display === 'none' })`);
  checkRow('frame-ui', 'Corners: Custom has no Relief row; the one Accent lift row is not hidden', !lift.reliefRow && !lift.liftHidden,
    `Relief row ${lift.reliefRow ? 'STILL THERE' : 'gone'}, Accent lift row ${lift.liftHidden ? 'HIDDEN' : 'shown'}`);
  const groutOk = (g) => g.sec && g.depth && g.width && g.paint && g.size && g.where === 'brickSec_frame_grout,brickSec_frame_grout,brickSec_frame_grout' && g.sizeIn === 'brickSec_frame_bricks';
  checkRow('frame-ui', 'Corners: Custom keeps the Frame layer\'s Grout section (joint depth, width, colour) and its Size row on screen', groutOk(gNamed) && groutOk(gCustom),
    `named ${JSON.stringify(gNamed)} / custom ${JSON.stringify(gCustom)}`);
  await click('brickFrameQuoin_none', 1500);
  // 3. a board with an explicit (legacy) corner: a preset pick keeps it (Fred 2026-12-31: a preset is the band layout only)
  await js(`(async()=>{ const { P } = await import('./core/state.js'); P.brickSettings.frameCorner = 'butt'; return 1; })()`);
  await click('brickFramePreset_three_band', 2000);
  const s4 = await frameUiRead();
  checkRow('frame-ui', 'Presets: a preset pick keeps a legacy explicit corner (layout only)', s4.pick === 'butt' && s4.preset === 'three_band',
    `pick ${s4.pick}, preset ${s4.preset}, corner ${s4.ownCorner}`);
  await js(`(async()=>{ const { P } = await import('./core/state.js'); P.brickSettings.frameCorner = null; return 1; })()`); // back to the preset's own for the rows below
  await click('brickFramePreset_plain', 2000);
  await click('brickFrameBandPattern_0_fieldstone', 2000);
  // 5. per-element accents (ed618f3): a band's own accent marks only that band; its level moves the relief
  if (await editorOpen()) await apply();
  let Z = await heightsSettled(null);
  await openEditorTab('row:brick'); await click('region:frame', 900);
  await click('brickFramePreset_three_band', 2000);
  if (!(await exists('brickAccent_band1_checker'))) { checkRow('frame-ui', 'Accents: band 1', false, '', 'ed618f3'); return; }
  await apply(); Z = await heightsSettled(Z);
  await openEditorTab('row:brick'); await click('region:frame', 900);
  await click('brickAccent_band1_checker', 2000);
  const acc = await jsJSON(`JSON.stringify((()=>{ const f=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="frame"]')]; const by=(b)=>f.filter((n)=>n.getAttribute('data-brick-band')===String(b)); return { b1: by(1).filter((n)=>n.getAttribute('data-brick-accent')==='1').length, b1n: by(1).length, b0: by(0).filter((n)=>n.getAttribute('data-brick-accent')==='1').length }; })())`);
  await apply(); const Z1 = await heightsSettled(Z);
  checkRow('frame-ui', 'Accents: band 1 checker marks band 1 only, 3D moves', acc.b1 > 0 && acc.b0 === 0 && Z1 !== Z, `band 1 outlined ${acc.b1}/${acc.b1n}, band 0 outlined ${acc.b0}, 3D ${Z1 !== Z ? 'changed' : 'UNCHANGED'}`);
  await openEditorTab('row:brick'); await click('region:frame', 900);
  // settings-overlap: the band's own level box is gone -- the ONE Accent lift (General) moves its accent bricks
  const noBox = !(await exists('brickAccentLevel_band1'));
  await setValue('brickAccentLift', -0.0625, 'change'); await sleep(1500);
  await apply(); const Z2 = await heightsSettled(Z1);
  checkRow('frame-ui', 'Accents: the one Accent lift -1/16 moves band 1\'s relief (no level box of its own)', noBox && Z2 !== Z1, `level box ${noBox ? 'gone' : 'STILL THERE'}, 3D ${Z2 !== Z1 ? 'changed' : 'UNCHANGED'}`);
  // preset-layout-only (be5728d3, Fred 2026-12-31 "accents should be separate"; was F35 item 58's drop): a new preset pick is the
  // band layout only -- the band accents stay, keyed by band number: band 1's checker outlines the new preset's band 1
  await openEditorTab('row:brick'); await click('region:frame', 900);
  await click('brickFramePreset_soldier_stretcher', 2000);
  const kept = await jsJSON(`(async()=>{ const { P } = await import('./core/state.js'); const n=window.svgEditor._sketchLayer.node;
    const f=[...n.querySelectorAll('[data-brick="frame"]')], on=(e)=>e.getAttribute('data-brick-accent')==='1';
    return JSON.stringify({ preset: P.brickSettings.frameBandPreset, list: P.brickSettings.frameBandAccents, b1: f.filter((e)=>e.getAttribute('data-brick-band')==='1' && on(e)).length,
      other: f.filter((e)=>e.getAttribute('data-brick-band')!=='1' && on(e)).length, frames: f.length }); })()`);
  checkRow('frame-ui', 'Accents: a new frame preset keeps the band accents (layout only, by band number)',
    kept.preset === 'soldier_stretcher' && Array.isArray(kept.list) && (kept.list[1] || {}).preset === 'checker' && kept.b1 > 0 && kept.other === 0 && kept.frames > 0,
    `preset ${kept.preset}, band accents ${JSON.stringify(kept.list)}, band 1 outlined ${kept.b1}, other bands outlined ${kept.other}, ${kept.frames} frame bricks`);
  if (await exists('brickAccent_band1_none')) await click('brickAccent_band1_none', 1500); // the rows below start with no band accent, as before
  // F35 item 57 (Fred: "always puts them at the bottom, never higher"): a Wall preset reaches the wall's top third.
  // Checkerboard: 0b04ee2 offers a pattern's OWN presets (Stretcher has no Course bands; the id still lays in a saved board)
  await click('region:wall', 900); await click('brickAccent_checker', 1500);
  const reach = await jsJSON(`JSON.stringify((()=>{ const w=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="wall"]')];
    const cy=(n)=>{ const q=n.getAttribute('points').trim().split(/\\s+/).map((s)=>Number(s.split(',')[1])); return q.reduce((a,b)=>a+b,0)/q.length; };
    const ys=w.map(cy), top=Math.min(...ys), btm=Math.max(...ys); const hi=w.filter((n)=>n.getAttribute('data-brick-accent')==='1' && (btm-cy(n))/(btm-top) > 2/3);
    return { wall: w.length, high: hi.length }; })())`);
  checkRow('frame-ui', 'Accents: a Wall preset (Checkerboard) reaches the top third of the wall', reach.wall > 0 && reach.high > 0, `${reach.high} outlined wall bricks in the top third (of ${reach.wall})`);
  await click('brickAccent_none', 1000);
  // 6. the brush's own accent outlines its bricks
  await openEditorTab('row:brick'); await click('brickTool_brush', 900);
  if (await exists('brickAccent_brush_checker')) {
    await click('brickAccent_brush_checker', 800);
    await click('brickTool_brush', 300); await drag([[0.3, 0.5], [0.5, 0.55], [0.7, 0.5]]);
    const br = await jsJSON(`JSON.stringify((()=>{ const b=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="brush"]')]; return { n: b.length, marked: b.filter((n)=>n.getAttribute('data-brick-accent')==='1').length }; })())`);
    checkRow('frame-ui', 'Accents: brush checker outlines brush bricks', br.n > 0 && br.marked > 0, `${br.marked}/${br.n} brush bricks outlined`);
  }
  if (await editorOpen()) await apply();
  // 7. a board saved on butt_frame (item 33 folded it; 2026-10-11 a preset again) restores on its OWN preset and corner; one
  //    saved on quoin_corners restores through MIGRATIONS 'quoin-picker' (Fred 2026-12-28): its bands (single_soldier) + the
  //    Corners pick Plain at its old size, the L wrap kept -- the migration fixture's session with its preset rewritten
  const session = JSON.parse(readFileSync(path.join(HERE, MIGRATION.fixture), 'utf8'));
  for (const old of ['butt_frame', 'quoin_corners']) {
    session.P.brickSettings.frameBandPreset = old;
    delete session.P.brickSettings.frameCorner;
    delete session.P.brickSettings.frameQuoin;
    await reloadWithSession(MIGRATION.sessionKey, JSON.stringify(session));
    await openEditorTab('row:brick'); await click('region:frame', 900);
    const st = await frameUiRead();
    if (old === 'quoin_corners') checkRow('frame-ui', 'Presets: a board saved on quoin_corners restores as Soldier + the Corners pick Plain (its L wrap kept)',
      st.preset === 'single_soldier' && !!st.quoin && st.quoin.type === 'plain' && st.quoin.wrap === 'L' && st.activeChip.join() === 'single_soldier' && st.quoinName === 'Plain' && st.frames > 0,
      `preset ${st.preset}, Corners ${JSON.stringify(st.quoin)} ("${st.quoinName}"), active ${st.activeChip.join(',')}, ${st.frames} frame bricks`);
    else checkRow('frame-ui', `Presets: a board saved on ${old} restores on its own preset and corner`, st.preset === old && st.pick === null && st.ownCorner === st.presetCorners[old] && st.activeChip.join() === old,
      `preset ${st.preset}, corner ${st.ownCorner} (its own ${st.presetCorners[old]}), pick ${st.pick}, active ${st.activeChip.join(',')}`);
    if (await editorOpen()) await apply();
  }
  // the quoin_corners board left its migrated Corners pick (Plain, L wrap) on the board: cleared, so the corner rows below read
  // the bare bands (with it every band already lays a block corner and the block chip would lay the mitre's frame)
  await js(`(async()=>{ const BP=await import('./main/brick-panel.js'); BP.setFrameQuoin(null); await new Promise((r)=>setTimeout(r,1500)); return 1; })()`);
  await runCornerEffect();
  await runFanCentre();
  await runSillSize();
  await runCardSuits();
}

// ---- sill-size (Fred 2026-12-31, "the sill simply needs a slider for size, I can control that"): the Sill size row under
// Sills (portal only) -- hidden until Sills is ticked, then shows the board's size (a new board, or a board saved before the
// row: 1.1 in) inside its range
// (editor-brick-tool.js frameSillRangeFor: one brick .. the laid band stack); the slider's two ends re-lay the sills, the
// bigger end bigger; unticking Sills hides it again. SILL_SIZE_BOARD: straight sides, a three-band stack deeper than 1.1 in.
export const SILL_SIZE_BOARD = { templateId: 'template_5', widthIn: 9, heightIn: 12, preset: 'three_band' };
const SILL_STATE = `(async()=>{ const { P }=await import('./core/state.js'); const row=document.getElementById('brickFrameSillSizeRow');
  const sl=document.getElementById('brickFrameSillSizeSlider'), box=document.getElementById('brickFrameSillSize');
  let area=0, n=0; for (const e of window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="frame"]')) { if (!/block-sill-/.test(e.getAttribute('data-brick-id')||'')) continue; const b=e.getBBox(); area+=b.width*b.height; n++; }
  return JSON.stringify({ shown: !!row && row.style.display!=='none' && row.offsetParent!==null, value: P.brickSettings.frameSillSizeIn ?? null,
    slider: sl ? +sl.value : null, box: box ? +box.value : null, min: sl ? +sl.min : null, max: sl ? +sl.max : null, sills: n, area: +area.toFixed(3) }); })()`;
async function runSillSize() {
  const B = SILL_SIZE_BOARD;
  if (!(await exists('brickFrameSillSizeRow'))) { checkRow('frame-ui', 'Sill size row', false, '', 'sill-size'); return; }
  await setValue('widthIn', B.widthIn, 'change'); await setValue('heightIn', B.heightIn, 'change'); await sleep(1500);
  await openEditorTab('row:brick');
  await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); s.value=${JSON.stringify(B.templateId)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
  await openEditorTab('row:brick'); await click('region:frame', 900);
  await click(`brickFramePreset_${B.preset}`, 2000);
  await click('brickFrameBottomEdge_off', 2000);
  const off = await jsJSON(SILL_STATE);
  await click('brickFrameSills', 2500);
  const on = await jsJSON(SILL_STATE);
  checkRow('frame-ui', 'Sill size: hidden until Sills is ticked, then shows 1.1 in inside its range (one brick .. the laid stack)',
    !off.shown && on.shown && (on.value === 1.1 || on.value === null) && on.slider === 1.1 && on.box === 1.1 && on.min <= 1.1 && on.max >= 1.1 && on.max > on.min && on.sills > 0,
    `Sills off: row ${off.shown ? 'SHOWN' : 'hidden'}; on: row ${on.shown ? 'shown' : 'HIDDEN'}, value ${on.value}, slider ${on.slider}, box ${on.box}, range ${on.min}..${on.max}, ${on.sills} sill nodes`);
  await setValue('brickFrameSillSizeSlider', on.min, 'change'); await sleep(2500);
  const lo = await jsJSON(SILL_STATE);
  await setValue('brickFrameSillSizeSlider', on.max, 'change'); await sleep(2500);
  const hi = await jsJSON(SILL_STATE);
  checkRow('frame-ui', 'Sill size: the slider\'s ends re-lay the sills, the bigger end bigger (the box follows)',
    lo.value === on.min && hi.value === on.max && hi.box === on.max && lo.sills > 0 && hi.sills > 0 && hi.area > lo.area,
    `min ${on.min}: value ${lo.value}, sill area ${lo.area}; max ${on.max}: value ${hi.value}, box ${hi.box}, sill area ${hi.area}`);
  await click('brickFrameSills', 2500);
  const gone = await jsJSON(SILL_STATE);
  checkRow('frame-ui', 'Sill size: unticking Sills hides the row again (the board keeps its size)', !gone.shown && gone.sills === 0 && gone.value === on.max,
    `row ${gone.shown ? 'SHOWN' : 'hidden'}, ${gone.sills} sill nodes, value ${gone.value}`);
  await click('brickFrameBottomEdge_on', 2000);
  if (await editorOpen()) await apply();
}

// ---- item 74b (Fred: grey + explain): a corner choice is greyed exactly where it would re-lay the identical frame. On the
// declared board some are greyed (measured: T18 7x9 at 1.25 in, square corners only on 1.11 in stubs); each corner is laid
// through the app's own generateBricks with P.brickSettings.frameCorner set directly (the read a legacy board still has;
// a greyed chip can't be clicked), and its frame compared with the mitre's: greyed <=> identical. 2026-10-11: the grey
// lives on the preset chips whose declared corner it is (CORNER_CHIP: one per cutting style); a mitre preset is never greyed.
const CORNER_CHIP = { butt: 'butt_frame', block: 'quoin_corners', lapped: 'double_course' };
export const CORNER_EFFECT_BOARD = { templateId: 'template_18', widthIn: 7, heightIn: 9, brickLengthIn: 1.25 };
async function runCornerEffect() {
  const B = CORNER_EFFECT_BOARD;
  await setValue('widthIn', B.widthIn, 'change'); await setValue('heightIn', B.heightIn, 'change'); await sleep(1500);
  await openEditorTab('row:brick');
  await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); s.value=${JSON.stringify(B.templateId)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
  await openEditorTab('row:brick'); await click('region:frame', 900);
  await setValue('brickSize', B.brickLengthIn, 'change'); await sleep(2000);
  await click('brickFramePreset_single_soldier', 2000);
  // Brick frame redo (2026-12-26): the corner chips are older presets now, each shown only while the board uses it -- each
  // one's grey is read with it the board's preset (same single 0.75 in Soldier band as single_soldier: the same corner facts)
  const r = await jsJSON(`(async()=>{ const { P }=await import('./core/state.js'); const BP=await import('./main/brick-panel.js'); const W=(ms)=>new Promise((r)=>setTimeout(r,ms));
    const hash=()=>{ const s=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="frame"]')].map((n)=>n.getAttribute('points')).sort().join('|'); let x=2166136261; for (let i=0;i<s.length;i++){ x^=s.charCodeAt(i); x=Math.imul(x,16777619);} return (x>>>0).toString(36)+'/'+s.split('|').length; };
    const chip=${JSON.stringify({ mitre: 'single_soldier', ...CORNER_CHIP })};
    const grey={}; let title='';
    for (const [c,id] of Object.entries(chip)) { BP.setFrameBandPreset(id); await W(2500); const b=document.getElementById('brickFramePreset_'+id); grey[c]=!!b?.disabled; if (c==='butt') title=b?.title||''; }
    BP.setFrameBandPreset('single_soldier'); await W(2500);
    const lay=async(c)=>{ P.brickSettings.frameCorner=c; BP.generateBricks(); await W(2500); return hash(); };
    const laid={}; for (const c of ['mitre','butt','block','lapped']) laid[c]=await lay(c);
    P.brickSettings.frameCorner=null; BP.generateBricks(); await W(2000);
    return JSON.stringify({ grey, laid, title }); })()`);
  const cut = ['butt', 'block', 'lapped'];
  const agree = cut.every((c) => r.grey[c] === (r.laid[c] === r.laid.mitre));
  checkRow('frame-ui', 'Presets: a corner chip is greyed exactly where its corner re-lays the identical frame (T18 7x9, 1.25 in)',
    agree && !r.grey.mitre && cut.some((c) => r.grey[c]),
    cut.map((c) => `${c} ${r.grey[c] ? 'greyed' : 'live'}, lay ${r.laid[c] === r.laid.mitre ? 'identical' : 'differs'}`).join('; ') + ` (mitre ${r.grey.mitre ? 'GREYED' : 'live'}; tooltip "${r.title}")`);
}

// ---- T86 item 16e (Fred on the fan mock: "I like them all, add a choice"): the Fan centre row (its own section), on
// CORNER_EFFECT_BOARD (T18 7x9 at 1.25 in: 4 corner fans). Each choice re-lays the frame at once (Stone adds one stone per
// fan), a pick is ONE undo step (Undo puts the canvas and the active choice back, Redo forward), and on a frame with no
// fan corner (noFanTemplate) Eye / Stone are greyed with the declared reason, the Needle never.
export const FAN_CENTRE_ROWS = { fans: 4, noFanTemplate: 'template_9' };
const FRAME_HASH = `(()=>{ const n=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick="frame"]')]; const s=n.map((x)=>x.getAttribute('points')).sort().join('|'); let h=2166136261; for (let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619);} return JSON.stringify({ hash: (h>>>0).toString(36), count: n.length }); })()`;
async function fanState() {
  const f = await jsJSON(FRAME_HASH);
  return { ...f, ...(await jsJSON(`(async()=>{ const { P }=await import('./core/state.js'); const R=await import('./main/brick-control-requires.js');
    const list=document.getElementById('brickFrameFanCentreList'), row=document.getElementById('brickFrameFanCentreRow');
    const btn=(id)=>document.getElementById('brickFrameFanCentre_'+id);
    return JSON.stringify({ pick: P.brickSettings.frameFanCentre ?? null, buttons: list ? list.querySelectorAll('button').length : 0,
      shown: !!list && list.offsetParent !== null, ownSection: !!row && !document.getElementById('brickFrameCornerRow'),
      active: ['needle','eye','stone'].filter((id)=>btn(id)?.classList.contains('active')),
      grey: Object.fromEntries(['needle','eye','stone'].map((id)=>[id, !!btn(id)?.disabled])), why: R.FAN_CENTRE_NO_FAN, eyeTitle: btn('eye')?.title || '' }); })()`)) };
}
async function runFanCentre() {
  const R = FAN_CENTRE_ROWS;
  if (!(await exists('brickFrameFanCentreList'))) { checkRow('frame-ui', 'Fan centre row', false, '', 'T86 16e'); return; }
  // the Bricks regroup (owner 2026-12-28, main/brick-tab-sections.js): Fan centre is in the Frame layer's More, folded at
  // the start -- opened by its header, as a user does (a header tap toggles the section)
  const moreOpened = await js(`(()=>{ const sh=document.getElementById('brickFrameFanCentreRow')?.closest('[data-brick-section]'); const h=sh?.querySelector(':scope > .panel-header'), b=sh?.querySelector(':scope > .panel-body');
    if (!h || !b) return 'no section'; if (!b.classList.contains('hidden')) return 'open'; h.click(); return b.classList.contains('hidden') ? 'still folded' : 'opened'; })()`);
  await sleep(300);
  const s0 = await fanState();
  checkRow('frame-ui', 'Fan centre: its own section (Corners retired), Needle | Eye | Stone, Needle active', s0.shown && s0.ownSection && s0.buttons === 3 && s0.active.join() === 'needle' && s0.pick === null,
    `More ${moreOpened}; shown ${s0.shown}, own section ${s0.ownSection}, ${s0.buttons} buttons, active ${s0.active.join(',')}, pick ${s0.pick}`);
  await click('brickFrameFanCentre_eye', 400); await sleep(2500);
  const s1 = await fanState();
  checkRow('frame-ui', 'Fan centre: Eye re-lays the frame at once', s1.hash !== s0.hash && s1.active.join() === 'eye' && s1.count === s0.count,
    `frame ${s1.hash === s0.hash ? 'UNCHANGED' : 'changed'}, active ${s1.active.join(',')}, ${s0.count} -> ${s1.count} pieces`);
  await click('brickFrameFanCentre_stone', 400); await sleep(2500);
  const s2 = await fanState();
  checkRow('frame-ui', `Fan centre: Stone re-lays at once, one stone per fan (${R.fans})`, s2.hash !== s1.hash && s2.active.join() === 'stone' && s2.count === s1.count + R.fans,
    `frame ${s2.hash === s1.hash ? 'UNCHANGED' : 'changed'}, active ${s2.active.join(',')}, ${s1.count} -> ${s2.count} pieces`);
  await click('editorUndo', 2500);
  const u = await fanState();
  await click('editorRedo', 2500);
  const r = await fanState();
  checkRow('frame-ui', 'Fan centre: a pick is one undo step (Undo back to Eye, Redo to Stone)', u.hash === s1.hash && u.active.join() === 'eye' && r.hash === s2.hash && r.active.join() === 'stone',
    `undo: ${u.hash === s1.hash ? 'Eye frame' : 'OTHER frame'}, active ${u.active.join(',')}; redo: ${r.hash === s2.hash ? 'Stone frame' : 'OTHER frame'}, active ${r.active.join(',')}`);
  await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); s.value=${JSON.stringify(R.noFanTemplate)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2500)); return 1; })()`);
  await openEditorTab('row:brick'); await click('region:frame', 900); await sleep(1500);
  const g = await fanState();
  checkRow('frame-ui', `Fan centre: greyed with no fan corner (${R.noFanTemplate}), the Needle live`, g.grey.eye && g.grey.stone && !g.grey.needle && g.eyeTitle === g.why,
    `eye ${g.grey.eye ? 'greyed' : 'LIVE'}, stone ${g.grey.stone ? 'greyed' : 'LIVE'}, needle ${g.grey.needle ? 'GREYED' : 'live'}; tooltip "${g.eyeTitle}"`);
  await js(`(async()=>{ const { P }=await import('./core/state.js'); const BP=await import('./main/brick-panel.js'); P.brickSettings.frameFanCentre=null; BP.generateBricks(); await new Promise(r=>setTimeout(r,2000)); return 1; })()`);
}

// ---- T21 Spade / T22 Diamond (advisor 2026-12-26): picked from the Frame tab's REAL template picker (the icon chip, then
// the template's tile, real mouse input) on CARD_SUIT_ROWS' board with the template's default bars: the Frame tab draws it,
// the real [Generate] gives a frame that passes Generate's own checks (editor-frame-profile.js frameGenerateFailure, the
// ONE declaration) and no frameFitWarning shows. Then the spade's Neck width handle dragged narrow with a real pointer at
// the 0.75 in bar: the detection-only "too thick" line appears and the neck stays where it was dropped (nothing clamps
// it back). On a build without the templates the picker has no tile / the handle is missing: the rows FAIL.
export const CARD_SUIT_ROWS = { widthIn: 7, heightIn: 9, templates: ['template_21', 'template_22'], spade: 'template_21',
  neckBar: 0.75, neckTo: 0.35, neckKey: 'footNeck', warnText: 'too thick' }; // neckTo: inside the drag guard's reach (measured 0.25-0.42 warn, no undercut)
/** A real mouse tap at the centre of the first element `sel` matches inside the editor Frame picker's widget -- only when
 *  the element is what the pointer hits there. */
async function tapPicker(sel) {
  const at = await jsJSON(`JSON.stringify((()=>{ const s=document.getElementById('editorFrameTemplate'); const w=s && s.nextElementSibling;
    const e=w && w.classList.contains('icon-select') ? w.querySelector(${JSON.stringify(sel)}) : null; if(!e) return { miss: 'MISSING ' + ${JSON.stringify(sel)} };
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r=e.getBoundingClientRect(); if(!r.width || !r.height) return { miss: 'HIDDEN' };
    const x=r.left+r.width/2, y=r.top+r.height/2, h=document.elementFromPoint(x, y);
    return h && (h===e || e.contains(h)) ? { x, y } : { miss: 'COVERED by ' + (h ? (h.id || String(h.className || h.tagName)) : 'nothing') }; })())`);
  if (at.miss) return at.miss;
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, button: 'none', buttons: 0 });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
  return 'ok';
}
const CARD_SUIT_STATE = `(async()=>{ const R=await import('./core/frame-record.js'); const F=await import('./editor/editor-frame-profile.js'); const { P }=await import('./core/state.js');
  const rec=R.getFrameRecord(), tpl=R.findFrameTemplate(R.FRAME_DEFS, rec.templateId), board={ widthIn: P.widthIn, heightIn: P.heightIn };
  let failure='no template';
  if (tpl) { try { const region=F.frameCutProfile(R.FRAME_DEFS, rec, board).region; const t=R.frameParam(R.FRAME_DEFS, rec, 'frame_thickness');
    failure=F.frameGenerateFailure(R.FRAME_DEFS, rec, board, tpl, region, t)(rec.seeds || {}); } catch (e) { failure='threw ' + e.message; } }
  const g=document.getElementById(F.FRAME_PROFILE_GROUP_ID);
  const warn=document.getElementById('frameFitWarning');
  return JSON.stringify({ templateId: rec.templateId, genSeed: rec.genSeed ?? null, seeds: rec.seeds || {}, board, failure,
    thickness: tpl ? R.frameParam(R.FRAME_DEFS, rec, 'frame_thickness') : null,
    drawn: !!g && !!g.querySelector('.frame-inner-edge'), panel: document.getElementById('editorFramePanel')?.style.display !== 'none',
    warnShown: !!warn && warn.style.display !== 'none' && !!warn.textContent, warnText: warn ? warn.textContent : '' }); })()`;
async function runCardSuits() {
  const C = CARD_SUIT_ROWS;
  await setValue('widthIn', C.widthIn, 'change'); await setValue('heightIn', C.heightIn, 'change'); await sleep(1500);
  const row = await openEditorTab('row:frame'); await sleep(600);
  const picked = [];
  let ok1 = row === 'ok' || row === undefined;
  for (const id of C.templates) {
    const a = await tapPicker('.icon-select-button'); await sleep(500);
    const b = a === 'ok' ? await tapPicker(`.icon-select-option[data-value="${id}"]`) : 'chip ' + a; await sleep(2500);
    const s0 = await jsJSON(CARD_SUIT_STATE);
    const g = b === 'ok' && s0.templateId === id ? await realTap('editorFrameGenerate') : 'not picked'; await sleep(3000);
    const s = await jsJSON(CARD_SUIT_STATE);
    const good = b === 'ok' && g === 'ok' && s.templateId === id && s.panel && s.drawn && s.genSeed !== s0.genSeed && s.failure === null && !s.warnShown;
    ok1 = ok1 && good;
    picked.push(`${id}: pick ${b}, on ${s.templateId}, drawn ${s.drawn}, Generate ${g} (${s.genSeed !== s0.genSeed ? 'new seed' : 'SAME seed'}), checks ${s.failure === null ? 'pass' : 'FAIL ' + s.failure}, warning ${s.warnShown ? 'SHOWN "' + s.warnText + '"' : 'none'}`);
  }
  checkRow('frame-ui', `Card suits: T21 Spade then T22 Diamond from the Frame picker (${C.widthIn}x${C.heightIn}, default bars) draw, Generate passes, no warning`, ok1,
    `${row !== 'ok' && row !== undefined ? 'Frame row: ' + row + '; ' : ''}${picked.join('; ')}`);
  // 2. the spade's Neck width dragged narrow at the 0.75 in bar
  const a = await tapPicker('.icon-select-button'); await sleep(500);
  const b = a === 'ok' ? await tapPicker(`.icon-select-option[data-value="${C.spade}"]`) : 'chip ' + a; await sleep(2500);
  await setValue('editorFrameThickness', C.neckBar, 'change'); await sleep(1500);
  const before = await jsJSON(CARD_SUIT_STATE);
  const aim = await jsJSON(`(()=>{ const ed=window.svgEditor; const h=(ed?._frameHandles||[]).find((q)=>q.key===${JSON.stringify(C.neckKey)});
    const el=document.querySelector('.frame-handle[data-key="${C.neckKey}"]'); if(!h || !el) return JSON.stringify({ miss: 'no ${C.neckKey} handle' });
    const m=el.parentNode.getScreenCTM(); const sc=(x,y)=>{ const p=el.ownerSVGElement.createSVGPoint(); p.x=x; p.y=y; const q=p.matrixTransform(m); return { x: q.x, y: q.y }; };
    const r=el.getBoundingClientRect(), from={ x: r.left+r.width/2, y: r.top+r.height/2 };
    // the target x through the handle's OWN world -> value map (linear along its axis): two samples, then solve
    const y=h.anchor.y, x0=h.anchor.x, v0=h.valueFromWorld({ x: x0, y }, {}), v1=h.valueFromWorld({ x: x0 - 0.5, y }, {});
    if (!(Math.abs(v1 - v0) > 1e-9)) return JSON.stringify({ miss: 'handle value does not move along x' });
    const to=sc(x0 - 0.5 * (${C.neckTo} - v0) / (v1 - v0), y);
    return JSON.stringify({ from, to, v0 }); })()`);
  let drop = 'not dragged';
  if (!aim.miss && b === 'ok') {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: aim.from.x, y: aim.from.y, button: 'none', buttons: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: aim.from.x, y: aim.from.y, button: 'left', buttons: 1, clickCount: 1 });
    for (let k = 1; k <= 12; k++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: aim.from.x + (aim.to.x - aim.from.x) * k / 12, y: aim.from.y + (aim.to.y - aim.from.y) * k / 12, button: 'left', buttons: 1 });
      await sleep(30);
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: aim.to.x, y: aim.to.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(1500);
    drop = 'ok';
  }
  const after = await jsJSON(CARD_SUIT_STATE);
  const neck = Number(after.seeds[C.neckKey]);
  const ok2 = drop === 'ok' && after.templateId === C.spade && after.thickness === C.neckBar && Math.abs(neck - C.neckTo) < 0.05
    && after.warnShown && after.warnText.includes(C.warnText);
  checkRow('frame-ui', `Card suits: the spade's Neck width dragged to ${C.neckTo} at a ${C.neckBar} in bar shows the "too thick" line, not clamped`, ok2,
    `pick ${b}, ${aim.miss || 'handle found'}, bar ${after.thickness}, neck ${before.seeds[C.neckKey] ?? 'default'} -> ${Number.isFinite(neck) ? neck.toFixed(3) : '-'} (aimed ${C.neckTo}), warning ${after.warnShown ? '"' + after.warnText + '"' : 'NONE'}`);
}
