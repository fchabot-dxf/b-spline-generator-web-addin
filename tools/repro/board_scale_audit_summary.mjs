// Summarise tools/repro/board_scale_audit.mjs facts: node tools/repro/board_scale_audit_summary.mjs <facts.json>
import { readFileSync } from 'node:fs';
const f = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const b = f.before;
const o = (v) => JSON.stringify(v);
console.log('BOARD', f.board, o(f.cfg), 'build', o(f.build), 'records', o(f.records), 'stroke bricks', f.stroke, 'errors', (f.errors || []).length);
console.log('before', o({ board: b.board, kinds: Object.fromEntries(Object.entries(b.kinds).map(([k, v]) => [k, { n: v.n, slivers: v.slivers, minArea: +v.minArea.toFixed(4), parts: v.parts }])), keystone: b.keystones, quoins: b.quoins.map((q) => [q.w, q.h]), sizes: b.sizes, sculpt: b.sculpt, fillet: b.stampEdgeFilletRadius, star: b.star.c, R: b.star.R, roster: b.roster && b.roster.map((l) => [l.name, l.tx, l.ty, l.edgeFilletRadius]) }));
for (const [name, c] of Object.entries(f.cases)) {
  console.log(`\n== ${name}`);
  if (name === 'keep') { console.log(o({ board: c.after.board, changedKeys: c.changedKeys, PexceptSizeAndSvgSame: c.PexceptSizeAndSvgSame, starSame: c.starSame, bs: c.brickSettingsSame, frame: c.frameSame, sculpt: c.after.sculpt, kinds: Object.fromEntries(Object.entries(c.after.kinds).map(([k, v]) => [k, v.n])), undo: c.undo })); continue; }
  if (name === 'reload') { console.log(o({ sameP: c.sameP, sameLayout: c.sameLayout, sameHeights: c.sameHeights, changedKeys: c.changedKeys, before: c.before.kinds && Object.fromEntries(Object.entries(c.before.kinds).map(([k, v]) => [k, v.n])), after: c.after.kinds && Object.fromEntries(Object.entries(c.after.kinds).map(([k, v]) => [k, v.n])), boards: [c.before.board, c.after.board], refs: [c.before.ref, c.after.ref] })); continue; }
  if (name === 'editor') { console.log(o(c)); continue; }
  const a = c.after;
  console.log(o({ steps: c.steps, sExpected: c.sExpected, ref: a.ref, historyAdded: c.historyAdded, changedKeys: c.changedKeys }));
  console.log('sizes', o(a.sizes), 'carveZ', a.carveZ, 'relief', a.reliefIn, 'topRound', a.topRoundIn, 'rim', a.rimWidthIn, 'fillet(P mirror)', a.stampEdgeFilletRadius, 'frame', o(a.frame));
  console.log('roster', o(a.roster && a.roster.map((l) => [l.name, l.depth, l.tx, l.ty, l.edgeFilletRadius])));
  console.log('star', o({ got: a.star.c, R: a.star.R, expected: c.starExpected, liveSame: o(a.star.live) === o({ d: a.star.saved && a.star.saved.d, t: a.star.saved && a.star.saved.t }), vb: [a.star.savedViewBox, a.star.liveViewBox] }));
  console.log('sculpt', o({ before: b.sculpt && [b.sculpt.xc, b.sculpt.yc, b.sculpt.halfAreaIn2], after: a.sculpt && [a.sculpt.xc, a.sculpt.yc, a.sculpt.halfAreaIn2], expected: b.sculpt && [+(b.sculpt.xc * c.sExpected).toFixed(4), +(b.sculpt.yc * c.sExpected).toFixed(4), +(b.sculpt.halfAreaIn2 * c.sExpected ** 2).toFixed(4)] }));
  console.log('kinds', o(Object.fromEntries(Object.entries(a.kinds).map(([k, v]) => [k, { n: v.n, slivers: v.slivers, minArea: +v.minArea.toFixed(4), parts: v.parts }]))), 'off-board', a.off, 'axisOff', a.axisOff);
  console.log('layout(live)', o(Object.fromEntries(Object.entries(c.layout).map(([k, v]) => [k, [v.before, v.after, v.matchedScaledCopy]]))), 'layout(saved)', o(Object.fromEntries(Object.entries(c.layoutSaved).map(([k, v]) => [k, [v.before, v.after, v.matchedScaledCopy]]))));
  console.log('keystone ratio', c.keystoneRatio, 'quoin ratio', c.quoinRatio, 'keystone', o(a.keystones));
  console.log('truth (single edit = two edits?)', o(c.truth.cmp), 'accent', o(c.accent));
  console.log('heights', o({ star: a.heightsStar, ctl: a.heightsCtl, grid: a.grid, hmin: a.hmin, hmax: a.hmax }), 'before', o({ star: b.heightsStar, ctl: b.heightsCtl, hmin: b.hmin, hmax: b.hmax }));
  console.log('undo', o({ steps: c.undo.steps.map((s) => [s.board, s.ref]), afterEditUndos: c.undo.afterEditUndos, final: c.undo.final, P: c.undo.bitExactP, layout: c.undo.bitExactLayout, heights: c.undo.bitExactHeights, keys: c.undo.changedKeysVsBefore }));
  if (c.undo.svgDiff && !c.undo.svgDiff.same) console.log('svgDiff', o(c.undo.svgDiff).slice(0, 900));
}
