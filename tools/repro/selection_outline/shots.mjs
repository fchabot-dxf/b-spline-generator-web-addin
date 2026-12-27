// Selection outline shots + timings (owner 2026-12-27, "A: blue outline"; branch selection-outline): the mock sheet's cases
// (a Vector layer, a Pixel layer, all the Bricks) + a brick region, a hidden layer and no selection, in the 2D editor and the
// main 3D view, through the REAL wiring (the lists' own picks; the outline follows by itself). Timings: the controller's
// own (selectionOutlineTimings), a direct timed redraw per case, the 3D per-frame cost with / without the outline, the 2D
// pan frame; then the phone profile with the CPU throttled 4x.
// Usage: node tools/repro/selection_outline/shots.mjs <outdir> <W> <H> <tag>
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { startSession, sleep } from './cdp.mjs';
import { buildBoard } from './board.mjs';

const OUT = path.resolve(process.argv[2]); const W = Number(process.argv[3] || 1400), H = Number(process.argv[4] || 900), TAG = process.argv[5] || String(W);
const phone = W < 600;
mkdirSync(OUT, { recursive: true });
const S = await startSession({ out: OUT });
await S.boot(W, H, phone);
const b = await buildBoard(S);
const pixelRow = b.rows.find((r) => r.key.startsWith('height:') && r.sub != null && r.label === 'Layer 2');
const brickRow = b.rows.find((r) => r.key === 'bricks' && r.sub != null && r.label === 'Wall');
const meshRow = b.rows.find((r) => r.key.startsWith('stl:'));
const CASES = [
  { id: 'vector', label: 'Vector layer', key: b.key, sub: b.textLayer },
  { id: 'pixel', label: 'Pixel layer', key: pixelRow.key, sub: pixelRow.sub },
  { id: 'bricks', label: 'Bricks (all)', key: 'bricks', sub: null },
  { id: 'region', label: 'Brick region (Wall)', key: 'bricks', sub: brickRow ? brickRow.sub : null },
  { id: 'mesh', label: 'Mesh (3D only)', key: meshRow.key, sub: null },
  { id: 'hidden', label: 'Hidden Vector layer', key: b.key, sub: b.textLayer, hide: true },
  { id: 'none', label: 'Wood frame (none)', key: 'frame', sub: null },
];
const SO = `await import('/b-spline-gen/html/main/selection-outline.js')`;
const LS = `await import('/b-spline-gen/html/main/layer-stack.js')`;
const scale = phone ? 1 : 0.5;
const shotAt = (file) => S.shot(path.join(OUT, file), { x: 0, y: 0, width: W, height: H, scale });
const report = { rows: [], cols: ['2D editor', '3D view'], cells: [], timings: {} };
const T = report.timings;
const RENDER_COST = `const renderCost = (n) => { const p = window.__preview, r = p._renderer, gl = r.getContext(), px = new Uint8Array(4); const t = performance.now();
  for (let i = 0; i < n; i++) { r.render(p._scene, p._camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return +((performance.now() - t) / n).toFixed(3); };`;
const PAN_COST = `const panCost = async (n) => { const svg = window.svgEditor._sketchLayer.node.ownerSVGElement, vb = svg.getAttribute('viewBox'); const [x, y, w, h] = vb.split(/[ ,]+/).map(Number);
  const t = performance.now(); for (let i = 0; i < n; i++) { svg.setAttribute('viewBox', (x + (i % 2 ? 0.01 : 0)) + ' ' + y + ' ' + w + ' ' + h); await new Promise((r) => requestAnimationFrame(r)); }
  svg.setAttribute('viewBox', vb); return +((performance.now() - t) / n).toFixed(2); };`;
const setHidden = (on) => S.ev(`(async()=>{ const L=await import('/b-spline-gen/html/editor/layers.js'); L.setLayerVisible(window.svgEditor, ${JSON.stringify(b.textLayer)}, ${on ? 'false' : 'true'}); await new Promise(r=>setTimeout(r,3500)); return 1; })()`);
/** A direct, timed redraw of one case (selection change cost): the footprint read + the build, then the first frame. */
const timed = (view, c) => S.ev(`(async()=>{ const so=${SO}; const S=${LS}; ${RENDER_COST} ${PAN_COST}
  const fp = S.selectionFootprint(${JSON.stringify(c.key)}, ${JSON.stringify(c.sub)});
  if (${JSON.stringify(view)} === '2d') { const t = performance.now(); const g = await so.drawOutline2D(window.svgEditor, fp); const built = +(performance.now() - t).toFixed(2);
    const t1 = performance.now(); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); const firstFrames = +((performance.now() - t1) / 2).toFixed(2);
    return JSON.stringify({ built, firstFrames, parts: g ? g.querySelectorAll('[data-sel-solid] > g > *, [data-sel-dashed] > g > *').length : 0, panWith: await panCost(20) }); }
  const p = window.__preview; const t = performance.now(); await so.drawOutline3D(p, fp); const built = +(performance.now() - t).toFixed(2);
  const first = renderCost(1); const withOutline = renderCost(30);
  const band = p._selOutlineMeshes.reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count / 3 : 0), 0);
  const kept = p._selOutline; p.setSelectionOutline(null); const without = renderCost(30); if (kept) p.setSelectionOutline(kept);
  return JSON.stringify({ built, firstRender: first, frameWith: withOutline, frameWithout: without, frameDelta: +(withOutline - without).toFixed(3), bandTris: band, grid: p._lastNx + 'x' + p._lastNz }); })()`);

for (const view of ['2d', '3d']) {
  if (view === '2d') { await S.ev(`document.getElementById('viewMode_2d').click()`); await sleep(3500); }
  else {
    await S.ev(`document.getElementById('viewMode_3d').click()`); await sleep(3000); await S.settle();
    await S.ev(`(async()=>{ const m=await import('/b-spline-gen/html/main/sidebar-tabs.js'); m.revealSidebarSection?.('panel-layers'); await new Promise(r=>setTimeout(r,600)); return 1; })()`);
  }
  for (const [ri, c] of CASES.entries()) {
    if (view === '2d' && ri >= report.rows.length) report.rows.push(c.label);
    if (c.hide) await setHidden(true);
    if (view === '2d') {
      console.log('pick2d', c.id, await S.ev(`(async()=>{ const S=${LS}; const ok = await S.selectEditorRow(${JSON.stringify(c.key)}, ${JSON.stringify(c.sub)}); await new Promise(r=>setTimeout(r,1500)); return String(ok) + ' ' + JSON.stringify(S.editorSelection()); })()`));
      if (phone) await S.ev(`(()=>{ const p=document.getElementById('editorLayerStack'); if (p && p.classList.contains('is-folded')) ([...p.querySelectorAll('[data-ed-select]')].find((b)=>b.getClientRects().length))?.click(); return 1; })()`);
    } else {
      console.log('pick3d', c.id, await S.ev(`(async()=>{ const S=${LS}; await S.selectSidebarRow(${JSON.stringify(c.key)}, ${JSON.stringify(c.sub)}); await new Promise(r=>setTimeout(r,1500)); return JSON.stringify(S.outlineSelection()); })()`));
    }
    await sleep(800);
    const live = await S.ev(`(async()=>{ const so=${SO}; const g=document.getElementById('selectionOutline2d'); const p=window.__preview;
      return JSON.stringify({ timings: so.selectionOutlineTimings(), g2d: !!g, dashed: !!(g && g.querySelector('[data-sel-dashed]')), m3d: p._selOutlineMeshes.length }); })()`);
    console.log(view, c.id, 'live', live);
    const file = `${TAG}_${c.id}_${view}.png`;
    await shotAt(file);
    report.cells.push({ row: ri, col: view === '2d' ? 0 : 1, file });
    T[`${c.id}_${view}_live`] = JSON.parse(live || 'null');
    if (c.id !== 'none') { const t = await timed(view, c); console.log(view, c.id, 'timed', t); T[`${c.id}_${view}`] = JSON.parse(t || 'null'); }
    if (c.hide) await setHidden(false);
  }
  if (view === '2d') T.pan2dPlain = await S.ev(`(async()=>{ const so=${SO}; so.clearOutline2D(); ${PAN_COST} return panCost(20); })()`);
}
// the phone profile again with the CPU throttled 4x (a mid phone's CPU, roughly): the timed redraws, no shots
if (phone) {
  await S.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  T.throttled4x = {};
  for (const c of CASES.filter((x) => !x.hide && x.id !== 'none')) {
    await S.ev(`(async()=>{ const S=${LS}; await S.selectSidebarRow(${JSON.stringify(c.key)}, ${JSON.stringify(c.sub)}); return 1; })()`); await sleep(2500);
    const live = await S.ev(`(async()=>{ const so=${SO}; return JSON.stringify(so.selectionOutlineTimings()); })()`);
    const t = await timed('3d', c); console.log('4x 3d', c.id, live, t);
    T.throttled4x[`${c.id}_3d`] = { live: JSON.parse(live || 'null'), ...JSON.parse(t || 'null') };
  }
  await S.ev(`document.getElementById('viewMode_2d').click()`); await sleep(6000);
  for (const c of CASES.filter((x) => !x.hide && x.id !== 'none')) {
    await S.ev(`(async()=>{ const S=${LS}; await S.selectEditorRow(${JSON.stringify(c.key)}, ${JSON.stringify(c.sub)}); return 1; })()`); await sleep(3000);
    const live = await S.ev(`(async()=>{ const so=${SO}; return JSON.stringify(so.selectionOutlineTimings()); })()`);
    const t = await timed('2d', c); console.log('4x 2d', c.id, live, t);
    T.throttled4x[`${c.id}_2d`] = { live: JSON.parse(live || 'null'), ...JSON.parse(t || 'null') };
  }
  T.throttled4x.pan2dPlain = await S.ev(`(async()=>{ const so=${SO}; so.clearOutline2D(); ${PAN_COST} return panCost(20); })()`);
  await S.send('Emulation.setCPUThrottlingRate', { rate: 1 });
}
// saving / Send: the sketch serialised with and without the outline on screen, byte for byte
T.serialisedSame = await S.ev(`(async()=>{ const so=${SO}; const S=${LS}; const io=await import('/b-spline-gen/html/editor/editor-io.js');
  const ser = () => io.save(window.svgEditor);
  so.clearOutline2D(); const a = JSON.stringify(ser());
  await so.drawOutline2D(window.svgEditor, S.selectionFootprint(${JSON.stringify(b.key)}, null)); const b2 = JSON.stringify(ser());
  return String(a === b2) + ' ' + a.length + ' outline:' + !!document.getElementById('selectionOutline2d'); })()`);
T.errors = S.errors;
writeFileSync(path.join(OUT, `${TAG}_report.json`), JSON.stringify(report, null, 1));
console.log('timings', JSON.stringify(T));
process.exit(0);
