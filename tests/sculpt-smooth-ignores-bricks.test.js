/**
 * Sculpt Smooth reads the GROUND, not the bricks (Fred 2026-12-31, cloud board "claude 64": "I should be able to adjust with
 * sculpt and not see the ridge"). Measured live before (headless probe, claude 64 4.5 x 6.5, Fred's own Top brush: Smooth,
 * 0.7 in, 0.01, traced along the frame's inner edge): the ground beside the frame was pulled UP 0.09 in, to the brick tops,
 * because the brush averaged the final heights (the bricks standing 0.12 in over the ground) and wrote the result into the
 * ground's sculpt (preDelta). The brush now averages lastResult.cleanHeights (terrain + sculpt, before any feature), and the
 * stroke's live preview (core/engine/rebuild.js stroke fast path) keeps that ground true while the drag runs.
 * Real modules: core/state.js, core/sculpt-interaction.js (the brush entry points the 3D view calls) and the real rebuild's
 * stroke fast path between ticks, as in the app.
 */
import { describe, it, expect, afterEach } from 'vitest';
import * as S from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { onSculptStart, onSculptStroke, onSculptStrokeEnd } from '../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js';
import { rebuild } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';

const { P } = S;
const W = 2, H = 1.5, SPACING = 0.02;
const BAND_IN = 0.8;      // the frame band: x < 0.8 in (the opening beyond it), like claude 64's left band (0.16 .. 0.83 in)
const BRICK_IN = 0.12;    // how far the bricks stand over the ground (claude 64: Height 0.116 in)
const GROUND = (x, y) => 0.2 + 0.02 * Math.sin(y * 3); // a gently rolling ground

function board(groundAt = GROUND, brickIn = BRICK_IN) {
  const { nx, nz } = resolveGrid(W, H, SPACING);
  const dx = W / (nx - 1), dy = H / (nz - 1);
  const clean = new Float32Array(nx * nz), heights = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, g = groundAt(i * dx, j * dy);
    clean[k] = g;
    heights[k] = i * dx < BAND_IN ? g + brickIn : g; // the final heights: the frame's bricks standing on the ground
  }
  return { nx, nz, dx, dy, clean, heights };
}
function load(b) {
  Object.assign(P, { widthIn: W, heightIn: H, spacing: SPACING, sculptTopMode: 'smooth', sculptTopRadius: 0.7, sculptTopStrength: 0.01,
    sculptTopRespectSymmetry: false, symmetry: 'none', clipToStockTop: false });
  S.setPreDelta(new Float32Array(b.nx * b.nz));
  S.setPostDelta(new Float32Array(b.nx * b.nz));
  S.setLastGridSize(b.nx, b.nz);
  S.setLastResult({ heights: new Float32Array(b.heights), cleanHeights: new Float32Array(b.clean), baseHeights: new Float32Array(b.clean), nx: b.nx, nz: b.nz });
}
/** Fred's traced case: Smooth along the band's inner edge, passes x ticks, the real stroke fast path after each tick */
async function smoothAlong(b, i, passes = 6) {
  const j0 = Math.round(0.3 / b.dy), j1 = Math.round(1.2 / b.dy);
  const tick = async () => new Promise((r) => setTimeout(r, 0)).then(() => rebuild(null, () => {}, () => {}));
  onSculptStart('top');
  let during = null;
  for (let p = 0; p < passes; p++) for (let j = j0; j <= j1; j += 2) { onSculptStroke('top', i, j, -10, () => {}); await tick(); }
  during = S.lastResult.cleanHeights;
  onSculptStrokeEnd('top', () => {}, () => {});
  return during;
}

afterEach(() => { S.setStrokeCache(null); });

describe('Sculpt Smooth beside the frame reads the ground, not the bricks', () => {
  it('Smooth traced along the frame inner edge shapes the ground exactly as if the bricks were not there', async () => {
    const run = async (brickIn) => { const b = board(GROUND, brickIn); load(b); await smoothAlong(b, Math.round(BAND_IN / b.dx)); return { b, pre: Float32Array.from(S.preDelta) }; };
    const { b, pre: without } = await run(0);       // the same ground, no frame on it
    const { pre: withFrame } = await run(BRICK_IN);  // the frame's bricks standing 0.12 in on it
    const edge = Math.round(BAND_IN / b.dx), jm = Math.round(0.75 / b.dy);
    const k = jm * b.nx + edge + Math.round(0.05 / b.dx); // the opening 0.05 in past the inner edge
    let worst = 0;
    for (let q = 0; q < withFrame.length; q++) worst = Math.max(worst, Math.abs(withFrame[q] - without[q]));
    console.log(`ground beside the frame raised ${withFrame[k].toFixed(4)} in with the frame vs ${without[k].toFixed(4)} in without; worst difference ${worst.toFixed(4)} in (bricks stand ${BRICK_IN} in)`);
    expect(worst).toBeLessThan(1e-4);
  });

  it('during the drag the live result keeps the true ground (terrain + sculpt), not the bricks', async () => {
    const b = board();
    load(b);
    const during = await smoothAlong(b, Math.round(BAND_IN / b.dx), 1);
    const kBand = Math.round(0.75 / b.dy) * b.nx + Math.round(0.4 / b.dx); // a point on the frame band
    console.log(`live ground on the band ${during[kBand].toFixed(4)} vs ground+sculpt ${(b.clean[kBand] + S.preDelta[kBand]).toFixed(4)}`);
    expect(during[kBand]).toBeCloseTo(b.clean[kBand] + S.preDelta[kBand], 5);
  });

  it('Smooth still smooths the ground itself (a bump in the opening comes down)', async () => {
    const bumpAt = (x, y) => GROUND(x, y) + 0.1 * Math.exp(-((x - 1.4) ** 2 + (y - 0.75) ** 2) / 0.02);
    const b = board(bumpAt);
    load(b);
    await smoothAlong(b, Math.round(1.4 / b.dx), 3);
    const k = Math.round(0.75 / b.dy) * b.nx + Math.round(1.4 / b.dx);
    console.log(`bump top moved ${S.preDelta[k].toFixed(4)} in`);
    expect(S.preDelta[k]).toBeLessThan(-0.01);
  });
});
