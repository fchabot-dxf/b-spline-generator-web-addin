/**
 * NO GROUT PAST A FREE EDGE (Fred 2026-12-31 on claude 64: "its the grout joint width that extends out", "the grout should not
 * be there if theres no wall", "when there a wall it makes sense that its there", "the brick should go up to the frame line";
 * every board, saved ones too: "saved boards, I don't care"). editor/editor-brick-height-mask.js betweenBricksOnly: the joint
 * rule made every non-brick point within one grout width of a brick (along an axis) a joint, so the frame band's edge with no
 * wall beside it carried a flat grout strip outside its bricks -- MEASURED on claude 64's save: 0.088 - 0.111 in between the
 * arch's inner bricks and the frame joint region's edge (median 0.094 = its frame joint width). Now only the gaps between
 * bricks are joints; a wall on its own layer beside the band keeps the joint between them.
 * Laid on claude 64's own drawing (tests/fixtures/claude64-frame-band.json: its Frame layer pieces as saved, its frame joint
 * region, its saved brickSettings) through the app's own options (stamp-mask-manager.js brickMaskOptions, brickDepth).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => (x, y) => Math.sin(x * 37.1) * Math.cos(y * 41.3)),
}));

import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { brickDepth } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { groutWidthOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const C64 = JSON.parse(readFileSync('tests/fixtures/claude64-frame-band.json', 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const saved = () => { const p = { brickSettings: clone(C64.brickSettings) }; runMigrations(p); return p.brickSettings; };

const parse = (pts) => pts.trim().split(/\s+/).map((q) => { const [x, y] = q.split(',').map(Number); return { x, y }; });
const bricks = C64.pieces.map((p) => parse(p.points));
const boxes = bricks.map((P) => [Math.min(...P.map((p) => p.x)), Math.min(...P.map((p) => p.y)), Math.max(...P.map((p) => p.x)), Math.max(...P.map((p) => p.y))]);
const inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
const inBrick = (p) => bricks.some((P, n) => p.x >= boxes[n][0] && p.x <= boxes[n][2] && p.y >= boxes[n][1] && p.y <= boxes[n][3] && inside(p, P));
const loopDist = (p, L) => { let best = Infinity; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length], dx = b.x - a.x, dy = b.y - a.y; const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)); } return best; };

const W = C64.widthIn, H = C64.heightIn, SPACING = 0.03;
const g = { nx: Math.round(W / SPACING) + 1, nz: Math.round(H / SPACING) + 1 };
const pointOf = (k) => ({ x: (k % g.nx) / (g.nx - 1) * W, y: H * (1 - Math.floor(k / g.nx) / (g.nz - 1)) });
const hole = C64.groutRegion[0].holes[0], outer = C64.groutRegion[0].outer;
const J = groutWidthOf(saved()); // claude 64: 0.094 (its frame's: no Wall laid, general-size's fold)

// the points the two rules are told apart on: the free edge's strip (in no brick, within half a joint of the joint region's hole
// edge -- the band's side with no wall -- and with no brick across it on either axis: not a joint's mouth) and the joints between
// bricks away from both edges (a brick within one joint each side along x or along y)
const cls = (() => {
  const freeEdge = [], between = [], brick = [];
  const near = (p) => { for (let d = SPACING / 2; d <= J; d += SPACING / 2) if (inBrick({ x: p.x + d, y: p.y }) || inBrick({ x: p.x - d, y: p.y }) || inBrick({ x: p.x, y: p.y + d }) || inBrick({ x: p.x, y: p.y - d })) return true; return false; };
  const two = (p) => (inBrick({ x: p.x + J, y: p.y }) && inBrick({ x: p.x - J, y: p.y })) || (inBrick({ x: p.x, y: p.y + J }) && inBrick({ x: p.x, y: p.y - J }));
  for (let k = 0; k < g.nx * g.nz; k++) {
    const p = pointOf(k);
    if (!inside(p, outer)) continue;
    if (inBrick(p)) { if (k % 7 === 0) brick.push(k); continue; }
    const dh = inside(p, hole) ? -1 : loopDist(p, hole);
    if (dh < 0) continue;
    if (dh < J / 2 && !two(p) && near(p)) freeEdge.push(k); // the strip the old rule carved: a brick within one joint on an axis
    else if (dh > J && loopDist(p, outer) > J && two(p)) between.push(k);
  }
  return { freeEdge, between, brick };
})();

let roots = [];
afterEach(() => { roots.forEach((r) => r.remove()); roots = []; });
/** claude 64's Frame layer as drawn (its pieces' attributes as saved), + optional pieces on other layers. */
function drawBoard(extra = []) {
  const root = document.createElement('div');
  for (const attrs of [...C64.pieces, ...extra]) {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    for (const [a, v] of Object.entries(attrs)) poly.setAttribute(a, v);
    root.appendChild(poly);
  }
  document.body.appendChild(root); roots.push(root);
  return { _sketchLayer: { node: root } };
}
const maskOf = async (s, extra) => rasterizeBrickHeightMask(drawBoard(extra), { id: C64.pieces[0]['data-layer'], depth: brickDepth(s) }, g.nx, g.nz, W, H, brickMaskOptions(s));
const share = (mask, ks) => ks.filter((k) => mask.isStamped[k]).length / ks.length;

describe('no grout past a free edge (claude 64, its arch band with no wall beside it)', () => {
  it('the saved board as it loads: no grout past the free edge; the joints between its bricks and the bricks carve', async () => {
    expect(cls.freeEdge.length).toBeGreaterThan(400);
    expect(cls.between.length).toBeGreaterThan(400);
    const mask = await maskOf(saved());
    // the strip (the old rule carved it, a brick within one joint along an axis): the ground there, untouched
    expect(share(mask, cls.freeEdge)).toBeLessThan(0.02);
    for (const k of cls.freeEdge) if (!mask.isStamped[k]) expect(mask.body[k]).toBe(0);
    // the joints between bricks stay, below the faces; every brick point is a brick
    expect(share(mask, cls.between)).toBeGreaterThan(0.98);
    expect(share(mask, cls.brick)).toBe(1);
    const face = Math.min(...cls.brick.map((k) => mask.body[k]));
    for (const k of cls.between) if (mask.isStamped[k]) expect(mask.body[k]).toBeLessThan(face);
  });

  it('a wall beside the band (its own layer): the joint between them stays', async () => {
    // a wall piece filling the opening right to the joint region's edge (the wall lays a joint off the band, as it does)
    const wall = { points: hole.map((p) => `${p.x},${p.y}`).join(' '), 'data-layer': 'W', 'data-brick-gen': '1', 'data-brick': 'wall',
      'data-brick-set': '1', 'data-brick-seed': '1', 'data-brick-id': 'wall0' };
    const mask = await maskOf(saved(), [wall]);
    expect(share(mask, cls.freeEdge)).toBeGreaterThan(0.9);
  });
});
