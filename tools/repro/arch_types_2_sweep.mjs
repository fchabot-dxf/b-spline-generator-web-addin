// Fit sweep for the round-2 arch types (Fred 2026-12-28): every template x boards x sizes, the arch laid by the engine
// (arch-surround.js layArch, Red brick, seed 3) -- "lays" = laid with 0 overlapping pieces (the head stack's own check).
//   node tools/repro/arch_types_2_sweep.mjs [--templates t1,t2] [--specs a,b] [--boards 4x6,9x12] [--corner-off] [--json out] [--parts] [--small]
// --small also counts the head's SMALL pieces: under a quarter (small-cuts.js SMALL_CUT_MIN) of its row's whole piece (pitch x
// laid depth), mitred corner pieces included -- what the shared small-cuts rule would re-cut once it is rolled out.
// --corner-off lays every spec with its corner fan rule off (ARCH_SPECS cornerFan: undefined), F as before Fred's "Both".
// A spec with a corner fan rule (F) is also checked piece against piece after the rule re-cuts it ("OVERLAP" if any cross).
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
const R = pathToFileURL(new URL('../../bspline-frame-builder/b-spline-gen/html/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')).href;
const opt = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FRAME_DEFS = (await import(R + 'data/frame-defs.js')).default;
const { normalizeFrameRecord } = await import(R + 'core/frame-record.js');
const { frameContourSilhouette } = await import(R + 'editor/contour-from-frame.js');
const { layArch, ARCH_SPECS, rungRows } = await import(R + 'core/bricks/arch-surround.js');
const { brickSetById, scaledSet } = await import(R + 'core/bricks/library.js');
const { buildRibbonPrimitives, polygonsOverlap } = await import(R + 'editor/editor-brick-tool.js');
const RED = brickSetById(1);
const ids = opt('--templates', 'all') === 'all' ? FRAME_DEFS.templates.map((t) => t.id) : opt('--templates').split(',');
const specs = opt('--specs', Object.keys(ARCH_SPECS).join(',')).split(',');
const boards = opt('--boards', '4x6,5x7,7x9,9x12').split(',').map((b) => b.split('x').map(Number));
const sizes = [0.75, 1, 1.25];
const cornerOff = process.argv.includes('--corner-off');
const tally = {}, throws = [], rows = [], small = {};
const SMALL = process.argv.includes('--small');
for (const id of ids) for (const [W, H] of boards) {
  const prims = buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: id }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
  for (const sz of sizes) {
    const out = specs.map((k) => {
      let r;
      try { r = layArch(cornerOff ? { ...ARCH_SPECS[k], cornerFan: undefined } : k, prims, [], { set: RED, scale: sz / 0.75, seed: 3 }); } catch (e) { throws.push(`${k} ${id} ${W}x${H}@${sz}: ${e.message}`); return 'X'; }
      const ok = !!(r && !r.fit);
      if (ok && ARCH_SPECS[k].cornerFan && !cornerOff) {
        const P = r.pieces; let crossed = false;
        for (let i = 0; i < P.length && !crossed; i++) for (let j = i + 1; j < P.length && !crossed; j++) crossed = polygonsOverlap(P[i].polygon, P[j].polygon);
        if (crossed) { tally[k] ||= {}; tally[k][`${W}x${H}`] ||= 0; return 'OVERLAP'; }
      }
      tally[k] ||= {}; tally[k][`${W}x${H}`] = (tally[k][`${W}x${H}`] || 0) + (ok ? 1 : 0);
      if (!ok) return r ? r.fit.replace('arch', '') : 'null';
      if (SMALL && ARCH_SPECS[k].head) {
        const st = scaledSet(RED, sz / 0.75), L = st.brickLengthIn, Hh = st.brickHeightIn, J = st.grout.widthIn;
        const { bands } = rungRows(ARCH_SPECS[k], ARCH_SPECS[k].ladder[r.step], L, Hh);
        const nf = Math.min(...r.pieces.filter((b) => Number.isFinite(b.bandIndex) && b.part !== 'side').map((b) => b.bandIndex));
        const area = (q) => Math.abs(q.reduce((a, p, i) => { const n = q[(i + 1) % q.length]; return a + p.x * n.y - n.x * p.y; }, 0) / 2);
        let n = 0, of = 0;
        for (const b of r.pieces) {
          const row = bands[b.bandIndex - nf];
          if (!row || b.part === 'side' || b.part === 'step') continue;
          of++;
          if (area(b.polygon) < 0.25 * (row.pattern === 'stretcher' ? L : Hh) * (row.tileFactor || 1) * (row.widthIn - J)) n++;
        }
        small[k] ||= { small: 0, of: 0 }; small[k].small += n; small[k].of += of;
      }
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
if (SMALL) { console.log('\nhead pieces under a quarter of their row\'s whole piece (laid cases only):'); for (const [k, v] of Object.entries(small)) console.log(`${k.padEnd(18)} ${v.small} of ${v.of}`); }
if (throws.length) console.log('THROWS\n' + throws.join('\n'));
if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ cornerOff, tally, small, throws, rows }, null, 1));
