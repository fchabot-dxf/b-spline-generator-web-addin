/**
 * The Clean solid on the ONE shared back (Fred via advisor 2027-01-01, measured live on a 7x9 stand-brick Send: the Clean panel
 * was self-crossing -- its top under the back at ~4 points in 10, a net signed volume of 3.15 in3 against 9.95 for Stamped).
 * Both STEP solids share the back built from the STAMPED top (the frame bars extrude to the Clean panel's underside, CAM
 * machines the Stamped body). Bricks standing above the terrain by more than the thickness put the terrain (the Clean top)
 * under that back. core/stepWriter.js cleanTopOnBack lifts the Clean top there, to the thickness past the back and never past
 * the Stamped top; the Stamped body is the file of before, byte for byte.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ rebuild: vi.fn(async () => {}) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({ updateStampMasks: vi.fn(async () => {}) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));

import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { fusionStepVariants, fusionSendParts } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { generateThickenedStep, cleanTopOnBack } from '../bspline-frame-builder/b-spline-gen/html/core/stepWriter.js';
import { buildThickenData } from '../bspline-frame-builder/b-spline-gen/html/core/engine/build-thicken-data.js';

const W = 7, H = 9, NX = 71, NZ = 91, T = 0.125;
const THICKEN = { // the fixture board's Thicken line (7x9, Shell, down, adaptive, 0.125 in)
  widthIn: W, heightIn: H, thickness: T, thickenEnabled: true, thickenMode: 'adaptive', thickenDir: 'down',
  extraThickenThin: 0.4, extraThickenThinFalloff: 0.05, thickenYellowOffset: 0.01, backMode: 'shell',
};
/** The terrain (the Clean top): hills between ~0.2 and ~0.6 in. */
const clean = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) clean[j * NX + i] = 0.4 + 0.18 * Math.sin(i * 0.13) * Math.cos(j * 0.09);
/** Stand bricks (heightModel 'stand'): 1 x 0.5 in bricks in running bond, each top flat at the highest terrain under it
 *  + 0.3 in, the grout standing 0.2 in above the terrain -- the stamp RAISES the surface by more than the thickness. */
const stamped = new Float32Array(NX * NZ);
{
  const dx = W / (NX - 1), dy = H / (NZ - 1), top = new Map();
  const brickOf = (x, y) => { const row = Math.floor(y / 0.5), sx = x + (row % 2 ? 0.5 : 0); return `${row}:${Math.floor(sx)}`; };
  const inGrout = (x, y) => { const row = Math.floor(y / 0.5), sx = x + (row % 2 ? 0.5 : 0); return (y % 0.5) < 0.06 || (sx % 1) < 0.06; };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const id = brickOf(i * dx, j * dy); top.set(id, Math.max(top.get(id) ?? -Infinity, clean[j * NX + i]));
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = i * dx, y = j * dy, k = j * NX + i;
    stamped[k] = inGrout(x, y) ? clean[k] + 0.2 : top.get(brickOf(x, y)) + 0.3;
  }
}
/** The ONE back, as the app builds it (core/engine/rebuild.js -> buildThickenData on the stamped heights). */
const offsetPts = buildThickenData(stamped, NX, NZ, THICKEN).data.offsetPts;
const shared = { widthIn: W, heightIn: H, carveZ: 1.5, thickness: T, nx: NX, nz: NZ, orientation: 'z-up' };

/** A solid's 'panel Top' / 'panel Bottom' control-point z, [i][j], read back from the STEP text. */
function panelZ(text, face) {
  const pts = new Map();
  for (const m of text.matchAll(/#(\d+)=CARTESIAN_POINT\('[^']*',\(([^)]*)\)\)/g)) pts.set(m[1], m[2].split(',').map(Number));
  const m = text.match(new RegExp(`B_SPLINE_SURFACE_WITH_KNOTS\\('panel ${face}',3,3,\\((\\(.*?\\))\\),`));
  return m[1].slice(1, -1).split('),(').map((r) => r.split(',').map((s) => pts.get(s.replace('#', ''))[2]));
}
/** Share of the control points where the top lies under the back, and the least top - back. */
function crossing(text) {
  const top = panelZ(text, 'Top'), bot = panelZ(text, 'Bottom');
  let under = 0, n = 0, least = Infinity;
  top.forEach((row, i) => row.forEach((z, j) => { const d = z - bot[i][j]; n++; if (d < 0) under++; least = Math.min(least, d); }));
  return { under: under / n, least };
}
const STAMPED_PIN = 'ac2b0a32255839c316258a7d466e5c3fde478cc623fbdcff9b88bbb9938ffe61';
const sha = (text) => createHash('sha256').update(text.replace(/FILE_NAME\('([^']*)', '[^']*'/, "FILE_NAME('$1', 'T'")).digest('hex');

beforeEach(() => { P.widthIn = W; P.heightIn = H; P.frame = null; });
afterEach(() => { P.frame = null; });

describe('the Clean solid never crosses the shared back (stand bricks)', () => {
  it('the board is the bug\'s: the stamp raises the terrain past the back (the Clean top lies under it)', () => {
    let under = 0;
    for (let k = 0; k < NX * NZ; k++) if (clean[k] < offsetPts[k * 3 + 2]) under++;
    expect(under / (NX * NZ)).toBeGreaterThan(0.2);
  });

  it('the Send\'s Clean solid: its top at or above the back at every point, a thickness past it where the Stamped top allows', () => {
    const options = { clean: true, stamped: true };
    const variants = fusionStepVariants({ shared: { ...shared, options }, heights: stamped, offsetPts, unstamped: clean, options });
    const byName = Object.fromEntries(variants.map((v) => [v.name, v.stepText]));
    const c = crossing(byName.Clean), s = crossing(byName.Stamped);
    expect(c.under).toBe(0);
    expect(s.under).toBe(0);
    expect(c.least).toBeGreaterThanOrEqual(Math.min(s.least, T) - 1e-6); // never thinner than the Stamped body (or T)
    // both solids still share ONE back, point for point
    expect(panelZ(byName.Clean, 'Bottom')).toEqual(panelZ(byName.Stamped, 'Bottom'));
  });

  it('the Stamped body is the file of before, byte for byte (the writer with no Clean top to lift)', () => {
    const options = { clean: true, stamped: true };
    const [st] = fusionStepVariants({ shared: { ...shared, options }, heights: stamped, offsetPts, unstamped: clean, options }).filter((v) => v.name === 'Stamped');
    expect(sha(st.stepText)).toBe(sha(generateThickenedStep(stamped, offsetPts, { ...shared, options, baseFilter: 'Stamped' }, stamped)));
    expect(sha(st.stepText)).toBe(STAMPED_PIN); // taken on the writer before cleanTopOnBack (origin/main fd42909b)
  });

  it('the cut Send (a frame chosen) too: the Clean top stays on the back inside the frame', () => {
    P.frame = { templateId: 'template_20' };
    const options = { clean: true, stamped: true };
    const { stepVariants } = fusionSendParts({ shared: { ...shared, options }, heights: stamped, offsetPts, unstamped: clean, options });
    const cl = stepVariants.find((v) => v.name === 'Clean').stepText;
    expect(crossing(cl).under).toBe(0);
  });

  it('cleanTopOnBack: lifts only under the back, never past the Stamped top; nothing to lift = the same array', () => {
    const lifted = cleanTopOnBack(clean, stamped, offsetPts, T);
    for (let k = 0; k < NX * NZ; k++) {
      const b = offsetPts[k * 3 + 2];
      expect(lifted[k]).toBeGreaterThanOrEqual(clean[k]);
      expect(lifted[k]).toBeLessThanOrEqual(Math.max(clean[k], stamped[k]));
      if (clean[k] >= Math.min(stamped[k], b + T)) expect(lifted[k]).toBe(clean[k]);
    }
    expect(cleanTopOnBack(stamped, stamped, offsetPts, T)).toBe(stamped);
    const carved = stamped.map((z) => z - 0.5); // a Clean top ABOVE the Stamped one (a carved stamp) is never touched
    expect(cleanTopOnBack(stamped, carved, buildThickenData(carved, NX, NZ, THICKEN).data.offsetPts, T)).toBe(stamped);
    // Thicken UP: the back above the Stamped top -- the Clean top is held a thickness under it, never under the Stamped top
    const up = buildThickenData(stamped, NX, NZ, { ...THICKEN, thickenDir: 'up' }).data.offsetPts;
    const high = stamped.map((z) => z + 0.4);
    const held = cleanTopOnBack(high, stamped, up, T);
    for (let k = 0; k < NX * NZ; k++) {
      expect(held[k]).toBeLessThanOrEqual(Math.max(up[k * 3 + 2] - T, stamped[k]) + 1e-6);
      expect(held[k]).toBeGreaterThanOrEqual(stamped[k]);
    }
  });
});
