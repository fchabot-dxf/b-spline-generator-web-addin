/**
 * Frame stress sweep fixes (Fred 2027-01-01, the sweep's triage): each confirmed bug on the real board it was found on, laid
 * through the app's own path (DEFAULT.brickSettings -> frameBandsOf -> brickLayInput -> generateBricks, as a generate lays).
 */
import { describe, it, expect, vi } from 'vitest';

// (the sets' photo detail is an image load: none here, as tests/brick-top-flat.test.js)
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({ preloadSetDetail: vi.fn(async () => {}), sampleDetailAtFor: vi.fn(() => undefined) }));

import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput, BRICK_GEN_ATTR } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { insetWindowOuterRect, rectToPrimitives } from '../bspline-frame-builder/b-spline-gen/html/core/inset-window.js';
import { polygonIntersection } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { applyStampLayers, STAMP_PASS_KIND } from '../bspline-frame-builder/b-spline-gen/html/core/engine/apply-stamp-layers.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { bricksContourBands } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/contour-bands.js';

const editorOf = (W, H) => ({ _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });
const areaOf = (P) => { if (!P || P.length < 3) return 0; let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p.x * q.y - q.x * p.y; } return Math.abs(a / 2); };
const rectPoly = (r, d = 0) => [{ x: r.x1 + d, y: r.y1 + d }, { x: r.x2 - d, y: r.y1 + d }, { x: r.x2 - d, y: r.y2 - d }, { x: r.x1 + d, y: r.y2 - d }];
const overlap = (a, b) => areaOf(polygonIntersection(a, b));

/** A new board's settings with the case's picks, as the Brick tab writes them. The board's ONE brick size (general-size, Fred
 *  2027-01-01): `size`, else the preset's best size -- the size each sweep case was found at (the frame laid at its preset's
 *  bestSize beside the Wall then; a new board's default is now 1 1/4 in for every element). */
function settingsOf({ preset, size = null, offset = 0, surround = null }) {
  const s = JSON.parse(JSON.stringify(DEFAULT.brickSettings));
  s.frameBandPreset = preset;
  s.brickSizeIn = size ?? (FRAME_PRESETS[preset].bestSize || 1.25);
  s.frameOffset = { on: true, distance: offset };
  if (surround) s.windowSurround = { ...surround };
  return s;
}
/** The board's band contour (main/brick-panel.js resolveFrameGeom: the template's silhouette, or the board rectangle) and the
 *  inset window's outer rect (`win`: centre offset and size as shares of the board). */
function geomOf({ tpl = null, W, H, win = null, offset = 0 }) {
  const contour = tpl
    ? frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: tpl }), board: { widthIn: W, heightIn: H } }, offset, 0).primitives
    : rectToPrimitives({ x1: 0, y1: 0, x2: W, y2: H });
  return { primitives: buildRibbonPrimitives(contour), insetRect: win ? insetWindowOuterRect({ cx: win.cx * W, cy: win.cy * H, w: win.w * W, h: win.h * H }, W, H) : null };
}
function inputOf(c) {
  const s = settingsOf(c), g = geomOf(c);
  return { s, g, input: brickLayInput(editorOf(c.W, c.H), s, { primitives: g.primitives, bands: frameBandsOf(s), insetRect: g.insetRect }) };
}
const lay = (c) => { const k = inputOf(c); return { ...k, r: generateBricks(k.input) }; };
const SMALL_WINDOW = { cx: 0, cy: 0, w: 0.25, h: 0.3 };

describe('frame stress fixes: the wall stays out of the window on an Arch preset', () => {
  // the sweep's case: no template, 9x12, arch_keystone, window small, surround plain_soldier_1 / mitre -- 28 wall bricks lay in
  // the window and 195 wall x surround pairs overlapped (the arch opening's wall fill took no account of the surround)
  it('arch_keystone + a window surround: no wall brick in the opening, none under the surround', () => {
    const { r, g } = lay({ W: 9, H: 12, preset: 'arch_keystone', win: SMALL_WINDOW, surround: { preset: 'plain_soldier_1', corner: 'mitre' } });
    expect(r.archBricks.length).toBeGreaterThan(100); // the arch is laid
    expect(r.surroundBricks.length).toBeGreaterThan(20); // ... and the surround
    expect(r.bricks.length).toBeGreaterThan(50); // ... and a wall inside the arch
    const hole = rectPoly(g.insetRect, 0.02);
    expect(r.bricks.filter((b) => overlap(b.polygon, hole) > 1e-3).length).toBe(0);
    let pairs = 0;
    for (const w of r.bricks) for (const sb of r.surroundBricks) if (overlap(w.polygon, sb.polygon) > 1e-4) pairs++;
    expect(pairs).toBe(0);
  });
});

describe('frame stress fixes: a surround\'s corner Block is cut at the window opening', () => {
  const inOpening = (r, g) => { const hole = rectPoly(g.insetRect, 0.02); return r.surroundBricks.filter((b) => overlap(b.polygon, hole) > 1e-3); };
  const boxOf = (P) => ({ x0: Math.min(...P.map((p) => p.x)), x1: Math.max(...P.map((p) => p.x)), y0: Math.min(...P.map((p) => p.y)), y1: Math.max(...P.map((p) => p.y)) });
  // the sweep's case: no template, 9x12, plain_soldier_1, window small, surround plain_soldier_1 / block -- the 4 corner
  // stones (the 1.1 in unit, deeper than the soldier band) lay 0.35 in into the opening
  it('plain_soldier_1 / block: no surround piece in the opening; each corner stone keeps its full size, as an L round the opening', () => {
    const { r, g } = lay({ W: 9, H: 12, preset: 'plain_soldier_1', win: SMALL_WINDOW, surround: { preset: 'plain_soldier_1', corner: 'block' } });
    expect(inOpening(r, g).length).toBe(0);
    const all = boxOf(r.surroundBricks.flatMap((b) => b.polygon));
    for (const [cx, cy] of [[all.x0, all.y0], [all.x1, all.y0], [all.x1, all.y1], [all.x0, all.y1]]) {
      const stone = r.surroundBricks.find((b) => b.polygon.some((p) => Math.hypot(p.x - cx, p.y - cy) < 1e-6));
      expect(stone, `a stone at ${cx},${cy}`).toBeTruthy();
      const bb = boxOf(stone.polygon);
      expect(bb.x1 - bb.x0).toBeGreaterThan(1.05); // not shrunk: the unit stone's own reach, both ways
      expect(bb.y1 - bb.y0).toBeGreaterThan(1.05);
      expect(stone.polygon.length).toBe(6); // the square less the opening's corner
      expect(areaOf(stone.polygon)).toBeLessThan((bb.x1 - bb.x0) * (bb.y1 - bb.y0) - 0.05);
    }
  });
  it('a multi-band surround (three_band, plain_stretcher_3) / block: no piece in the opening, no surround piece on another', () => {
    for (const sp of ['three_band', 'plain_stretcher_3']) {
      const { r, g } = lay({ W: 9, H: 12, preset: 'plain_soldier_1', win: SMALL_WINDOW, surround: { preset: sp, corner: 'block' } });
      expect(r.surroundBricks.length, sp).toBeGreaterThan(20);
      expect(inOpening(r, g).length, sp).toBe(0);
      let pairs = 0;
      const S = r.surroundBricks;
      for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) if (overlap(S[i].polygon, S[j].polygon) > 1e-4) pairs++;
      expect(pairs, sp).toBe(0);
    }
  });
});

describe('frame stress fixes: the fit rule does not flap as the board grows (template_21, the spade)', () => {
  // the sweep's case: template_21, 9x12, soldier_stretcher_quoin -- across W = 8.875 to 9.2 in the bands kept went
  // 1, all, 1, 1, 1, all ...: the narrowest-gap reading saw-toothed (4.52, 4.63, 4.72, then back to 4.48) with the arc steps
  const planAt = (preset, W) => {
    const { input } = inputOf({ tpl: 'template_21', W, H: 12, preset });
    const plan = bricksContourBands(input.frame.primitives, input.frame.bands, { set: input.frame.set || input.set, seed: input.seed, scale: input.scale, bandFit: input.bandFit, planOnly: true });
    return { kept: plan.bandsReduced ? plan.bandsReduced.kept : input.frame.bands.length, gap: plan.bandsReduced ? plan.bandsReduced.gapIn : null };
  };
  const widths = Array.from({ length: 14 }, (_, k) => 8.875 + 0.025 * k);
  for (const preset of ['soldier_stretcher_quoin', 'three_band']) it(`${preset}: the bands kept change at most once from W 8.875 to 9.2; the gap reading grows evenly`, () => {
    const rows = widths.map((W) => planAt(preset, W));
    const kept = rows.map((r) => r.kept);
    expect(kept.slice(1).filter((v, i) => v !== kept[i]).length, kept.join(' ')).toBeLessThanOrEqual(1);
    for (let i = 1; i < kept.length; i++) expect(kept[i], kept.join(' ')).toBeGreaterThanOrEqual(kept[i - 1]); // a wider board never keeps fewer
    const gaps = rows.map((r) => r.gap).filter((g) => g != null);
    expect(gaps.length).toBeGreaterThan(8); // the stack is reduced here, so the reading is reported
    for (let i = 1; i < gaps.length; i++) { expect(gaps[i] - gaps[i - 1], gaps.map((g) => g.toFixed(3)).join(' ')).toBeGreaterThan(-1e-6); expect(gaps[i] - gaps[i - 1]).toBeLessThan(0.02); }
  });
});

describe('frame stress fixes: an arch run with no room for a row lays as an empty row, it does not throw', () => {
  // the sweep's case: template_8, 4.5x6.5, arch_bead_all -- "Cannot read properties of undefined (reading 'map')": an open
  // run whose row has no live primitive came back with no `sources` (primitive-ribbon.js ribbonPieces)
  const CASES = [[4.5, 6.5, 'arch_bead_all'], [4.5, 6, 'arch_bead_all'], [4.5, 6, 'arch_alt_all'], [4.5, 6, 'arch_banded_all'], [4.325, 6.5, 'arch_stepped_all']];
  for (const [W, H, preset] of CASES) it(`template_8 ${W}x${H} ${preset}: the board lays (an arch, or the frame's fallback), and the same twice`, () => {
    let r;
    expect(() => { r = lay({ tpl: 'template_8', W, H, preset }).r; }).not.toThrow();
    const frame = [...r.frameBricks, ...(r.archBricks || [])];
    expect(frame.length).toBeGreaterThan(10); // a frame is laid, by the arch or by its fallback
    for (const b of frame) expect(areaOf(b.polygon)).toBeGreaterThan(0);
    const again = lay({ tpl: 'template_8', W, H, preset }).r;
    expect([...again.frameBricks, ...(again.archBricks || [])].map((b) => b.polygon)).toEqual(frame.map((b) => b.polygon));
  });
});

describe('frame stress fixes: a joint beside big Flat stones does not stand above them on curved ground', () => {
  // Fred 2027-01-01 (his Hourglass 4.5x6.5, Arch head all around, Flat tops): the joint between the two 1 in waist stones
  // stood as a ridge above both. A Flat stone stands on the plane fitted under it; the joint stood on the draped ground,
  // which leaves that plane where the ground curves -- by more than the joint's depth under a big stone.
  const W = 4.5, H = 6.5, G = 0.015, NX = Math.round(W / G) + 1, NZ = Math.round(H / G) + 1;
  const compose = async (ground) => {
    const c = { tpl: 'template_1', W, H, preset: 'arch_head_all', size: 0.75 }, { s, r } = lay(c);
    s.brickTopMode = 'flat';
    const pieces = [...r.frameBricks, ...(r.archBricks || [])], root = document.createElement('div');
    pieces.forEach((b, k) => {
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
      for (const [a, v] of [['data-layer', 'L'], [BRICK_GEN_ATTR, '1'], ['data-brick', 'frame'], ['data-brick-set', String(b.setId || s.setIds.frame || 1)], ['data-brick-seed', String(s.seed || 1)],
        ['data-brick-id', `p${k}`], ['data-brick-height-offset', String(b.heightOffset || 0)]]) poly.setAttribute(a, v);
      root.appendChild(poly);
    });
    document.body.appendChild(root);
    let m;
    try { m = await rasterizeBrickHeightMask({ _sketchLayer: { node: root } }, { id: 'L', depth: s.reliefIn }, NX, NZ, W, H, brickMaskOptions(s)); } finally { root.remove(); }
    const t = new Float32Array(NX * NZ);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) t[j * NX + i] = ground((i / (NX - 1)) * W, H * (1 - j / (NZ - 1)));
    const z = applyStampLayers(t, [{ enabled: true, svg: '<svg/>', mask: m, depth: s.reliefIn, kind: STAMP_PASS_KIND.bricks }], NX, NZ);
    // every joint point touching a stone: its height over the highest stone point it touches
    const { brickOf } = m.flatTop, over = [];
    for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) {
      const k = j * NX + i;
      if (!m.isStamped[k] || brickOf[k] >= 0) continue;
      let top = -Infinity;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const q = (j + dj) * NX + i + di; if (brickOf[q] >= 0) top = Math.max(top, z[q]); }
      if (top > -Infinity) over.push(z[k] - top);
    }
    return { m, s, pieces, over };
  };
  const curved = (x, y) => 0.1 * x + 0.25 * Math.sin(1.8 * x) * Math.cos(1.5 * y); // rolling ground: slopes under 0.6 in/in, never a plane under a 1 in stone
  it('Arch head all around on template_1 4.5x6.5: on a curved slope no joint point stands above the stone it touches', async () => {
    const { m, s, pieces, over } = await compose(curved);
    expect(m.stand).toBe(true); // a new board's height model
    expect(pieces.filter((b) => b.part === 'springer' && areaOf(b.polygon) > 0.3).length).toBeGreaterThanOrEqual(4); // the big waist stones are laid
    expect(over.length).toBeGreaterThan(5000);
    expect(over.filter((d) => d > 1e-4).length).toBe(0);
    expect(s.reliefIn).toBeGreaterThan(0);
  }, 60000);
  it('... and on a plane (flat, or a plain slope) the joints sit where they did: the joint depth below the tops', async () => {
    for (const ground of [() => 0, (x, y) => 0.3 * x + 0.2 * (H - y)]) {
      const { over } = await compose(ground);
      expect(Math.max(...over)).toBeLessThan(-0.005); // below every stone they touch
    }
  }, 60000);
});
