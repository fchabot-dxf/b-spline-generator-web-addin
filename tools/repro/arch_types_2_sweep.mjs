// Fit sweep for the round-2 arch types (Fred 2026-12-28): every template x boards x sizes, the arch laid by the engine
// (arch-surround.js layArch, Red brick, seed 3) -- "lays" = laid with 0 overlapping pieces (the head stack's own check).
//   node tools/repro/arch_types_2_sweep.mjs [--templates t1,t2] [--specs a,b] [--boards 4x6,9x12] [--fan] [--json out] [--parts]
// --fan lays every spec with the proposed fan merge on (ARCH_SPECS fanMerge: true) for the comparison Fred decides on.
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
const R = pathToFileURL(new URL('../../bspline-frame-builder/b-spline-gen/html/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')).href;
const opt = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FRAME_DEFS = (await import(R + 'data/frame-defs.js')).default;
const { normalizeFrameRecord } = await import(R + 'core/frame-record.js');
const { frameContourSilhouette } = await import(R + 'editor/contour-from-frame.js');
const { layArch, ARCH_SPECS } = await import(R + 'core/bricks/arch-surround.js');
const { brickSetById } = await import(R + 'core/bricks/library.js');
const { buildRibbonPrimitives } = await import(R + 'editor/editor-brick-tool.js');
const RED = brickSetById(1);
const ids = opt('--templates', 'all') === 'all' ? FRAME_DEFS.templates.map((t) => t.id) : opt('--templates').split(',');
const specs = opt('--specs', Object.keys(ARCH_SPECS).join(',')).split(',');
const boards = opt('--boards', '4x6,5x7,7x9,9x12').split(',').map((b) => b.split('x').map(Number));
const sizes = [0.75, 1, 1.25];
const fan = process.argv.includes('--fan');
const tally = {}, throws = [], rows = [];
for (const id of ids) for (const [W, H] of boards) {
  const prims = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: id }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
  for (const sz of sizes) {
    const out = specs.map((k) => {
      let r;
      try { r = layArch(fan ? { ...ARCH_SPECS[k], fanMerge: true } : k, prims, [], { set: RED, scale: sz / 0.75, seed: 3 }); } catch (e) { throws.push(`${k} ${id} ${W}x${H}@${sz}: ${e.message}`); return 'X'; }
      const ok = !!(r && !r.fit);
      tally[k] ||= {}; tally[k][`${W}x${H}`] = (tally[k][`${W}x${H}`] || 0) + (ok ? 1 : 0);
      if (!ok) return r ? r.fit.replace('arch', '') : 'null';
      if (!process.argv.includes('--parts')) return `ok${r.step}`;
      const parts = {}; for (const b of r.pieces) parts[b.part] = (parts[b.part] || 0) + 1;
      return `ok${r.step}${JSON.stringify(parts)}`;
    });
    rows.push({ id, W, H, sz, out });
    console.log(`${id.padEnd(12)} ${W}x${H} @${sz}  ` + out.map((v, i) => `${specs[i]}=${v}`).join(' '));
  }
}
console.log('\nlays (of ' + ids.length * sizes.length + ' per board):');
for (const k of specs) console.log(`${k.padEnd(18)} ` + boards.map(([W, H]) => `${W}x${H}:${tally[k]?.[`${W}x${H}`] ?? 0}`).join('  ') + `  all:${Object.values(tally[k] || {}).reduce((a, v) => a + v, 0)}`);
if (throws.length) console.log('THROWS\n' + throws.join('\n'));
if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ fan, tally, throws, rows }, null, 1));
