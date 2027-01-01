/**
 * Item C1 (settings-overlap; Fred 2026-12-29, "everything follows Height"), on a MEASURED case: Fred's board "papa Hourglass
 * 4.5x6.5 2026-12-29" -- Twin soldier frame at 0.45 in, inset 0.0625, open bottom, Corners Rosette (Bold rosette) at size 1.5,
 * Height 0.008181. Before, the rosette cut a fixed 1/16 in below the stone's face: on a 0.008 in board most of it fell below
 * the floor and was clamped there (engine.js sampleHeight's Math.max(0, ...); seat measurement, origin/corner-ornament-show
 * a54498be), so only the rim and the centre dot showed, and the two corners read differently. Now the cut depth follows the
 * Height (x Height / FACE_CUT_REF_HEIGHT_IN, editor-brick-height-mask.js): with the new-brick-heights migration (the stand
 * model) each corner stone keeps its whole rosette above the floor, and the two stones carve alike (mirror images).
 * Measured on the app's own height mask at the board's Display resolution (0.011 in: 410 x 592), each stone where the lay
 * puts it once the frame's inset is applied (0.855 in square at (0.3125, 0.3125) and (3.3325, 0.3125)).
 * FAILS on 48a760e0: each stone keeps 19.8 % of its carve above the floor (the branch: 100 %; both stones alike either way).
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({ preloadSetDetail: vi.fn(async () => {}), sampleDetailAtFor: vi.fn(() => undefined) }));

import { layBoard } from './brick-legacy-board-helpers.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { BRICK_GEN_ATTR, BRICK_QUOIN_LOOK_ATTR } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const W = 4.5, H = 6.5, GRID = 0.011, NX = Math.round(W / GRID) + 1, NZ = Math.round(H / GRID) + 1, INSET = 0.0625;
// Fred's board's brick settings that size the corner carve (saved before new-brick-heights: it opens on them)
const papa = () => {
  const p = { brickSettings: { ...clone(DEFAULT.brickSettings), reliefRule: undefined, uniformBricks: undefined, heightModel: undefined,
    frameBandPreset: 'double_soldier', sizeByElement: { wall: null, frame: 0.45, brush: null }, frameOffset: { on: true, distance: INSET },
    // (ornament-families, 2026-12-31: the Rosette's Bold rosette is the Ornaments' Blocks pick now -- the board as re-saved)
    frameBottomEdge: false, frameQuoin: { type: 'rosette', size: 1.5 }, frameOrnaments: { blocks: { motif: 'bold_rosette' } }, reliefIn: 0.008181 } };
  for (const k of ['reliefRule', 'uniformBricks', 'heightModel']) delete p.brickSettings[k];
  runMigrations(p);
  return p.brickSettings;
};

/** The two corner stones (laid on the board's own outline: shifted by the frame's inset, as the app's frame contour lays them). */
function cornerStones(bs) {
  const r = layBoard(bs, { templateId: 'template_1', W, H });
  return [...r.frameBricks, ...(r.archBricks || [])].filter((b) => b.quoinLook && b.quoinLook.face === 'motif').map((b) => {
    const left = Math.min(...b.polygon.map((q) => q.x)) < W / 2;
    return { ...b, polygon: b.polygon.map((q) => ({ x: q.x + (left ? INSET : -INSET), y: q.y + INSET })) };
  });
}
/** The app's height mask (inches) of `stones` with a face look `face`, on Fred's board at its Display resolution. */
async function maskIn(bs, stones, face) {
  const root = document.createElement('div');
  stones.forEach((b, k) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    for (const [a, v] of [['data-layer', 'L'], [BRICK_GEN_ATTR, '1'], ['data-brick', 'frame'], ['data-brick-set', String(bs.setIds.frame || 1)], ['data-brick-seed', String(bs.seed || 1)],
      ['data-brick-id', `q${k}`], ['data-brick-height-offset', String(b.heightOffset || 0)]]) poly.setAttribute(a, v);
    poly.setAttribute(BRICK_QUOIN_LOOK_ATTR, JSON.stringify({ ...b.quoinLook, face }));
    root.appendChild(poly);
  });
  document.body.appendChild(root);
  try {
    const m = await rasterizeBrickHeightMask({ _sketchLayer: { node: root } }, { id: 'L', depth: bs.reliefIn }, NX, NZ, W, H, brickMaskOptions(bs));
    const hn = m.stand ? bs.reliefIn : 1; // (stand: the body is normalised by the Height)
    return Float64Array.from(m.body, (v) => v * hn);
  } finally { root.remove(); }
}
/** Per stone: the rosette's carve (the plain face minus the rosette face, at each grid point inside it) and the share of it
 *  that stays above the floor (0: a body below it is clamped there), plus the points' indices. */
function carveOf(stone, plain, ros) {
  const xs = stone.polygon.map((q) => q.x), ys = stone.polygon.map((q) => q.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let want = 0, kept = 0, n = 0; const at = new Map();
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = (i / (NX - 1)) * W, y = H * (1 - j / (NZ - 1));
    if (x <= x0 + 1e-9 || x >= x1 - 1e-9 || y <= y0 + 1e-9 || y >= y1 - 1e-9) continue;
    const k = j * NX + i, c = plain[k] - ros[k];
    at.set(`${i},${j}`, c);
    if (!(c > 1e-7)) continue;
    n++; want += c; kept += plain[k] - Math.max(0, ros[k]);
  }
  return { n, wantIn: want, keptShare: kept / want, at, x0 };
}

describe('papa Hourglass: each corner rosette carves above the floor at Height 0.008181 (the cut follows the Height)', () => {
  it('both stones keep >= 90 % of their rosette carve above the floor, and carve alike (mirror images)', async () => {
    const bs = papa();
    expect(bs.heightModel).toBe('stand'); // (new-brick-heights opened it on the stand model)
    const stones = cornerStones(bs);
    expect(stones.map((s) => +(Math.max(...s.polygon.map((q) => q.x)) - Math.min(...s.polygon.map((q) => q.x))).toFixed(3))).toEqual([0.855, 0.855]);
    expect(stones.map((s) => +Math.min(...s.polygon.map((q) => q.x)).toFixed(4)).sort((a, b) => a - b)).toEqual([0.3125, 3.3325]);
    const [plain, ros] = [await maskIn(bs, stones, 'plain'), await maskIn(bs, stones, 'motif')];
    const [L, R] = stones.map((s) => carveOf(s, plain, ros)).sort((a, b) => a.x0 - b.x0);
    if (process.env.SHOW_CARVE) console.log('CARVE', JSON.stringify({ left: { n: L.n, wantIn: L.wantIn, kept: L.keptShare }, right: { n: R.n, wantIn: R.wantIn, kept: R.keptShare } }));
    expect(L.n).toBeGreaterThan(1000);
    expect(L.keptShare, `left ${L.keptShare}`).toBeGreaterThanOrEqual(0.9);
    expect(R.keptShare, `right ${R.keptShare}`).toBeGreaterThanOrEqual(0.9);
    // alike: the same carve, and point by point the right stone is the left one mirrored (the board's grid is symmetric: x_i <-> x_(NX-1-i))
    expect(Math.abs(L.wantIn - R.wantIn) / L.wantIn).toBeLessThan(0.02);
    let diff = 0, ref = 0;
    for (const [key, c] of L.at) { const [i, j] = key.split(',').map(Number); const m = R.at.get(`${NX - 1 - i},${j}`); if (m === undefined) continue; diff += Math.abs(c - m); ref += Math.abs(c); }
    expect(diff / ref).toBeLessThan(0.05);
  });
});
