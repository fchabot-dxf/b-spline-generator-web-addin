// The STEP download's frame cut (Fred, via a test node: "the downloaded stamped solid doesn't get the frame cuts"):
// writes sample STEP files of the owner's case -- a 4 x 6 in board at 0.05 in (81 x 121), a real terrain with a 0.12 in
// stamp, the real Thicken back -- cut to 3 frames (a rect template, a curved template, a lip + an inset window), plus the
// UNCUT file for comparison, and runs the structural B-rep check (tests/helpers/step-brep-check.js) on each.
// Writes <out>/manifest.json (each file's expected body count, face count, bounding box, check verdict) for the Fusion
// import check (tools/repro/step_frame_cut_fusion_import.py).
//   node tools/repro/step_frame_cut_samples.mjs [outDir]      (default: %TEMP%/step-frame-cut-samples)
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import FRAME_DEFS from '../../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameSolidSpec } from '../../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { generateThickenedStep } from '../../bspline-frame-builder/b-spline-gen/html/core/stepWriter.js';
import { DEFAULT } from '../../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap } from '../../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { buildThickenData, fillFloorIn } from '../../bspline-frame-builder/b-spline-gen/html/core/engine/build-thicken-data.js';
import { checkStep, parseStep, curveOf, evalCurve } from '../../tests/helpers/step-brep-check.js';

const out = process.argv[2] || join(tmpdir(), 'step-frame-cut-samples');
mkdirSync(out, { recursive: true });
const W = 4, H = 6, NX = 81, NZ = 121;
const p = {
  ...DEFAULT, widthIn: W, heightIn: H, carveZ: 0.9, seed: 41118, scale: 3.7, noiseType: 'simplex', symmetry: 'x', edgeMargin: 0,
  terrainFit: 'fill', thickenEnabled: true, thickness: 0.25, thickenDir: 'down', backMode: 'shell',
};
const { heights: clean } = generateHeightmap({ ...p, nx: NX, nz: NZ, terrainFloorIn: fillFloorIn(p) });
const heights = Float32Array.from(clean);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const x = -W / 2 + (i * W) / (NX - 1), y = -H / 2 + (j * H) / (NZ - 1);
  if (Math.hypot(x - 0.2, y + 0.7) < 1.1) heights[j * NX + i] -= 0.12;
}
const offsetPts = buildThickenData(heights, NX, NZ, p, {}).data.offsetPts;

/** The bounding box (inches) of the B-rep's edges (every edge curve sampled): the body's box wherever its faces reach
 *  their extremes on an edge (x / y always do: the walls are vertical; z can bulge inside a face). */
function bbox(text) {
  const E = parseStep(text), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const [, e] of E) if (e.type === 'EDGE_CURVE') {
    const c = curveOf(E, e.args[3].ref), t0 = c.U[0], t1 = c.U[c.U.length - 1], n = 8 * c.P.length;
    for (let s = 0; s <= n; s++) { const q = evalCurve(c, t0 + ((t1 - t0) * s) / n); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } }
  }
  return { lo: lo.map((v) => +v.toFixed(4)), hi: hi.map((v) => +v.toFixed(4)) };
}

const CASES = [
  ['uncut', null, {}],
  ['rect-template_20', 'template_20', {}],
  ['curved-template_14', 'template_14', {}],
  ['lip-window-template_1', 'template_1', { panelLip: 0.0625, insetWindow: { enabled: true, cx: 0, cy: 0.2, w: 1.8, h: 2.2 } }],
];
const manifest = { board: { widthIn: W, heightIn: H, nx: NX, nz: NZ }, files: [] };
for (const [label, id, extra] of CASES) {
  const frameCut = id ? frameSolidSpec(FRAME_DEFS, normalizeFrameRecord({ templateId: id, ...extra }), { widthIn: W, heightIn: H }) : null;
  const text = generateThickenedStep(heights, offsetPts, { widthIn: W, heightIn: H, nx: NX, nz: NZ, options: { stamped: true }, ...(frameCut ? { frameCut } : {}) }, clean);
  const file = `B-Spline-stamped-solid-${label}.step`;
  writeFileSync(join(out, file), text);
  const t0 = Date.now();
  const [r] = checkStep(text, { devSamples: 2 }).solids;
  const entry = { file, bytes: text.length, solids: 1, faces: r.faces, edges: r.edges, vertices: r.vertices, genus: r.genus,
    closed: r.closed, unpaired: r.unpaired, overused: r.overused, loopBreaks: r.loopBreaks, inwardFaces: r.inwardFaces,
    vertexOff: r.vertexOff, maxEdgeDevIn: r.maxEdgeDev, maxEdgeDevOn: r.maxEdgeDevOn, bboxIn: bbox(text), checkMs: Date.now() - t0 };
  manifest.files.push(entry);
  console.log(JSON.stringify(entry));
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`wrote ${manifest.files.length} STEP files + manifest.json to ${out}`);
