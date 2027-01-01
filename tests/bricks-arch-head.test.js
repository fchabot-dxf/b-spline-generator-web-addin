/**
 * Fred 2026-12-28 ("C Arch head"): the frame preset 'arch_head' -- the full arch (raised hood, two rowlock rings, the raised
 * stone keystone) over the HEAD of the frame only (the contour above its jambs: the longest straight vertical side each
 * side), ONE plain stretcher course down the jambs and along the sill. The head's rings end on a SPRINGER standing on each
 * jamb: a corner slot holding a quoin (Fred 2026-12-28: "Use a quoin there"; ARCH_SPECS.arch_head.springerQuoin names its
 * type, quoin-types.js), the 'plain' quoin one square block the head's full depth -- no sloped face, no notch, no hooked tip
 * (Fred's "simple shapes, no short grain"). Every run is an open run of the band engine ending
 * flush on a declared cut a joint off a stone (contour-bands.js opts.openRun), every corner of it mitred. A frame with no
 * straight jambs does not lay it and says why (fit 'archNoJambs', detection only).
 */
import { describe, it, expect, vi } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { ARCH_SPECS, jambsOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/arch-surround.js';
import { QUOIN_TYPES, quoinBlock } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { bricksContourBands } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/contour-bands.js';
import { FRAME_PRESETS, FRAME_PICKER, framePickOf, brickSetById, scaledSet, RELIEF_LEVELS, MIN_PIECE_FRACTION, BRICK_SETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { signedArea, polygonIntersection, offsetPathInward, inwardSignFor } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { polygonsOverlap, buildRibbonPrimitives, frameArchOf, brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { tess, bareGround, PATCH_MAX_FACE } from './bare-ground.js';
import { presetFrameInput, framePiecesOf } from './preset-lay.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const RED = brickSetById(1);
const SPEC = ARCH_SPECS.arch_head;
const rectPoly = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const rectPrims = (W, H) => [[0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0]].map(([a, b, c, d]) => ({ type: 'line', p0: { x: a, y: b }, p1: { x: c, y: d } }));
const tplPrims = (id, W, H) => buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: id }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
const centroid = (poly) => ({ x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length });
const area = (poly) => Math.abs(signedArea(poly));
const lay = (primitives, W, H, size = 1, extra = {}) => generateBricks({ boardOutline: rectPoly(0, 0, W, H), set: RED, scale: size / 0.75, seed: 3,
  frame: { primitives, bands: [...FRAME_PRESETS.arch_head], ...extra }, arch: { spec: FRAME_PRESETS.arch_head.arch } });
/** convex: every turn the same way (collinear vertices allowed) */
const isConvex = (poly) => {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], c = poly[(i + 2) % poly.length];
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) < 1e-12) continue;
    if (sign && Math.sign(cr) !== sign) return false;
    sign = Math.sign(cr);
  }
  return true;
};

describe('the declaration', () => {
  it("'arch_head': no band of its own, the arch_head spec, best at 1 in; its own picker entry next to Arch", () => {
    expect([...FRAME_PRESETS.arch_head]).toEqual([]);
    expect([FRAME_PRESETS.arch_head.arch, FRAME_PRESETS.arch_head.bestSize]).toEqual(['arch_head', 1]);
    expect(frameArchOf({ frameBandPreset: 'arch_head' })).toBe('arch_head');
    const ids = FRAME_PICKER.map((e) => e.id);
    expect(ids.indexOf('arch_head')).toBe(ids.indexOf('arch') + 1);
    expect(framePickOf('arch_head').entry.label).toBe('Arch head');
  });
  it('the same arch as the Keystone one (hood, rings, keystone, ladder), over the head; one stretcher course down the sides', () => {
    const K = ARCH_SPECS.rowlock_keystone;
    for (const key of ['hoodDepthH', 'rings', 'ringDepthL', 'hoodRelief', 'keystoneRelief', 'keystoneHalfIn', 'stoneSetId']) expect(SPEC[key], key).toEqual(K[key]);
    expect(SPEC.ladder).toEqual(K.ladder);
    expect(SPEC.head).toEqual({ sideRowH: 1, jambRunL: 0.5 });
  });
  it('the editor sends it with the Frame element', () => {
    const editor = { _mW: 7, _mH: 10, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
    const settings = { frameBandPreset: 'arch_head', seed: 1, setId: 1, brickLengthIn: 1 };
    expect(brickLayInput(editor, settings, { primitives: rectPrims(7, 10), bands: [], insetRect: null }).arch).toEqual({ spec: 'arch_head', curveEndStones: 'band' }); // (curve-end-wider: every lay takes the band rule, Fred 2026-12-31)
  });
});

describe('template_2 (the bottle): laid at 4x6, 7x9 and 9x12, at 0.75, 1 and 1.25 in', () => {
  const CASES = [[4, 6], [7, 9], [9, 12]].flatMap(([W, H]) => [0.75, 1, 1.25].map((size) => [W, H, size]));
  it.each(CASES)('%d x %d at %d in: every part, the wall in the opening, nothing overlapping', (W, H, size) => {
    const res = lay(tplPrims('template_2', W, H), W, H, size);
    expect(res.archFit).toBeUndefined();
    const parts = (p) => res.archBricks.filter((b) => b.part === p);
    expect([parts('keystone').length, parts('springer').length, parts('sillBlock').length]).toEqual([1, 2, 0]);
    expect(parts('ring').length).toBeGreaterThan(8);
    expect(parts('side').length).toBeGreaterThan(4);
    for (const b of res.archBricks) expect(b.setId).toBe(['keystone', 'springer'].includes(b.part) ? 6 : undefined);
    // raised like the Keystone arch: the hood and the keystone, the rest flush
    for (const b of [...parts('hood'), ...parts('keystone')]) expect(b.heightOffset).toBeCloseTo(RELIEF_LEVELS.raised, 1);
    for (let i = 0; i < res.archBricks.length; i++) for (let j = i + 1; j < res.archBricks.length; j++) {
      expect(polygonsOverlap(res.archBricks[i].polygon, res.archBricks[j].polygon), `${res.archBricks[i].id} / ${res.archBricks[j].id}`).toBe(false);
    }
    expect(res.bricks.length).toBeGreaterThan(10);
    // (inside by area: a thin piece the curved opening cuts can have its centroid just outside it)
    for (const w of res.bricks) expect(area(polygonIntersection(w.polygon, res.archOpening)) / area(w.polygon), w.id).toBeGreaterThan(0.99);
    for (const w of res.bricks) for (const a of res.archBricks) expect(polygonsOverlap(w.polygon, a.polygon)).toBe(false);
  });

  it('the springer slot takes its quoin from ONE declared field: the plain quoin, from the quoin types table', () => {
    expect(SPEC.springerQuoin).toBe('plain');
    expect(Object.keys(QUOIN_TYPES)).toContain('plain');
    expect(() => quoinBlock('no-such-quoin', { xo: 0, n: 1, y1: 0, Dw: 1, Sw: 0.5, J: 0.05 })).toThrow();
  });

  it.each(CASES)('%d x %d at %d in: the springer is a plain quoin on its jamb -- one square block, the head\'s full depth (no sloped face, no notch)', (W, H, size) => {
    const prims = tplPrims('template_2', W, H), res = lay(prims, W, H, size);
    const J = scaledSet(RED, size / 0.75).grout.widthIn;
    const jambs = jambsOf(prims, res.interiorOutline, W / 2);
    for (const sp of res.archBricks.filter((b) => b.part === 'springer')) {
      const q = sp.polygon, jb = jambs.find((j) => Math.abs(q[0].x - j.x) < 1e-9);
      expect(jb, 'stands on a jamb').toBeTruthy();
      expect(q).toHaveLength(4); // one block: no step, no bend, no hooked tip
      expect(isConvex(q)).toBe(true);
      const [a, b, c, e] = q;
      expect(a.y).toBeCloseTo(b.y, 9); // the top: level
      expect(e.x).toBeCloseTo(a.x, 9); // the outer edge: on the jamb, straight
      expect(c.x).toBeCloseTo(b.x, 9); // the inner face: vertical -- no sloped face
      expect(c.y).toBeCloseTo(e.y, 9); // the foot: level
      expect(c.y - b.y).toBeCloseTo(Math.abs(b.x - a.x), 9); // square
      // the head's full depth: as deep as the head's rows (their inner edge a joint past the stone's face)
      const headInner = Math.max(...res.archBricks.filter((p) => ['ring', 'hood'].includes(p.part) && Math.sign(centroid(p.polygon).x - W / 2) === Math.sign(a.x - W / 2)
          && Math.abs(Math.max(...p.polygon.map((v) => v.y)) - (a.y - J)) < 1e-6)
        .flatMap((p) => p.polygon.map((v) => Math.abs(v.x - a.x))));
      expect(Math.abs(b.x - a.x)).toBeCloseTo(headInner, 6);
      expect(Math.min(a.y, e.y)).toBeGreaterThanOrEqual(jb.yTop - 1e-9); // all of it on the jamb
      expect(Math.max(a.y, e.y)).toBeLessThanOrEqual(jb.yBot + 1e-9);
      // the head's rows end flush on one level line a joint above it, the side course's a joint below its foot
      const top = a.y, foot = e.y, xs = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
      const over = (p) => { const c0 = centroid(p.polygon); return c0.x > xs[0] - 1e-9 && c0.x < xs[1] + 1e-9; };
      const above = res.archBricks.filter((p) => ['ring', 'hood'].includes(p.part) && over(p) && Math.max(...p.polygon.map((v) => v.y)) > top - 2 * J && Math.max(...p.polygon.map((v) => v.y)) < top);
      const below = res.archBricks.filter((p) => p.part === 'side' && over(p) && Math.min(...p.polygon.map((v) => v.y)) > foot && Math.min(...p.polygon.map((v) => v.y)) < foot + 2 * J);
      expect(above.length).toBe(SPEC.rings + (res.archStep === 0 ? 1 : 0) - (res.archStep === 2 ? 1 : 0)); // one end per row
      for (const p of above) expect(Math.max(...p.polygon.map((v) => v.y))).toBeCloseTo(top - J, 6);
      expect(below).toHaveLength(1);
      expect(Math.min(...below[0].polygon.map((v) => v.y))).toBeCloseTo(foot + J, 6);
    }
  });

  it.each(CASES)('%d x %d at %d in: no hole -- the largest bare patch (the app\'s lay, tests/bare-ground.js) within the sweeps\' share of a face', (W, H, size) => {
    // MEASURED before the floor read the row's laid depth: 7x9 at 1.25 in left 0.14 of a face bare under the springer (a
    // planned 0.254-pitch closer of the side course dropped as a sliver)
    const prims = tplPrims('template_2', W, H), r = generateBricks({ boardOutline: rectPoly(0, 0, W, H), set: BRICK_SETS[0], seed: 1,
      scale: size / BRICK_SETS[0].brickLengthIn, suppression: 0, clumping: 0, ...presetFrameInput(prims, 'arch_head') });
    const s = scaledSet(BRICK_SETS[0], size / BRICK_SETS[0].brickLengthIn);
    expect(framePiecesOf(r).length).toBeGreaterThan(0);
    const bare = bareGround(tess(prims), [...framePiecesOf(r), ...r.bricks], s.grout.widthIn, { W, H });
    expect(bare.largestSqIn / (s.brickLengthIn * s.brickHeightIn)).toBeLessThanOrEqual(PATCH_MAX_FACE);
  });

  it.each(CASES)('%d x %d at %d in: no sliver -- a piece beside a stone at least the floor of its row, a mitred corner piece most of it', (W, H, size) => {
    const res = lay(tplPrims('template_2', W, H), W, H, size);
    const s = scaledSet(RED, size / 0.75), L = s.brickLengthIn, Hh = s.brickHeightIn, J = s.grout.widthIn;
    // the band floor: MIN_PIECE_FRACTION of its row's own piece, pitch x the row's LAID depth (the row less a joint)
    const face = { hood: L * (SPEC.hoodDepthH * Hh - J), ring: Hh * (SPEC.ringDepthL * L - J), side: L * (SPEC.head.sideRowH * Hh - J) };
    const grown = res.archBricks.filter((b) => ['keystone', 'springer'].includes(b.part)).map((b) => offsetPathInward(b.polygon, 2 * J, -inwardSignFor(b.polygon)));
    for (const b of res.archBricks.filter((p) => face[p.part])) {
      const share = area(b.polygon) / (MIN_PIECE_FRACTION * face[b.part]);
      const besideStone = grown.some((g) => polygonIntersection(b.polygon, g).length >= 3);
      // MEASURED (this sweep, plain quoin springers): a mitred corner's own piece 0.646 of the floor at the least (the side
      // course's bottom corner at 9x12 0.75 in, the band engine's own corner closer, far from any stone -- as on a plain frame)
      expect(share, `${b.id} ${b.part}${besideStone ? ' beside a stone' : ''}`).toBeGreaterThanOrEqual(besideStone ? 1 : 0.6);
    }
  });

  it('every joint of the head and the side course is a mitre (no butt / block corner anywhere)', () => {
    for (const [W, H, size] of [[4, 6, 1], [9, 12, 1]]) {
      const prims = tplPrims('template_2', W, H), opts = { set: RED, scale: size / 0.75, seed: 3, bandFit: false, cornerCutsOnly: true };
      const L = scaledSet(RED, size / 0.75).brickLengthIn, Hh = scaledSet(RED, size / 0.75).brickHeightIn;
      const stack = [{ pattern: 'stretcher', widthIn: SPEC.hoodDepthH * Hh, narrowedTo: SPEC.hoodDepthH * Hh, motif: 'raised' },
        ...Array.from({ length: SPEC.rings }, () => ({ pattern: 'soldier', widthIn: SPEC.ringDepthL * L, narrowedTo: SPEC.ringDepthL * L }))];
      for (const bands of [stack, [{ pattern: 'stretcher', widthIn: Hh, narrowedTo: Hh }]]) {
        expect(bands.every((b) => !b.cornerStyle)).toBe(true);
        expect(bricksContourBands(prims, bands, opts).cornerCuts).toBe(0);
      }
    }
  });

  it('the Keystone arch refuses template_2 at 4x6 (its five stones); the Arch head lays there at every size', () => {
    for (const size of [0.75, 1, 1.25]) {
      const prims = tplPrims('template_2', 4, 6);
      const key = generateBricks({ boardOutline: rectPoly(0, 0, 4, 6), set: RED, scale: size / 0.75, seed: 3, frame: { primitives: prims, bands: [] }, arch: { spec: 'rowlock_keystone' } });
      expect(key.archFit).toBe('archTooNarrow');
      expect(lay(prims, 4, 6, size).archFit).toBeUndefined();
    }
  });

  it('with the bottom edge open (portal): the side course runs down to the board edge on both sides, open there', () => {
    const res = lay(tplPrims('template_2', 7, 9), 7, 9, 1, { openBottom: true });
    expect(res.archFit).toBeUndefined();
    const side = res.archBricks.filter((b) => b.part === 'side');
    expect(side.some((b) => b.polygon.some((p) => p.y > 9 - 0.26 - 1e-6))).toBe(true); // reaches the bottom edge
    expect(side.every((b) => centroid(b.polygon).y < 9 - 0.5 || centroid(b.polygon).x < 1 || centroid(b.polygon).x > 6)).toBe(true); // no sill course
  });
});

describe('where it cannot lay, it says why (detection only, nothing else changes)', () => {
  it("no straight vertical jambs (template_14, template_17): 'archNoJambs', no arch pieces, the wall as without it", () => {
    for (const id of ['template_14', 'template_17']) {
      const prims = tplPrims(id, 7, 9);
      const res = lay(prims, 7, 9);
      expect(jambsOf(prims, res.interiorOutline, 3.5)).toBe(null);
      expect(res.archFit, id).toBe('archNoJambs');
      expect(res.archBricks).toBeUndefined();
      const plain = generateBricks({ boardOutline: rectPoly(0, 0, 7, 9), set: RED, scale: 1 / 0.75, seed: 3, frame: { primitives: prims, bands: [] } });
      expect(JSON.stringify(res.bricks)).toBe(JSON.stringify(plain.bricks));
    }
  });
  it("jambs too short / a frame too narrow for even one ring: 'archTooNarrow'", () => {
    expect(lay(rectPrims(1.1, 10), 1.1, 10).archFit).toBe('archTooNarrow');
    expect(lay(rectPrims(6, 1.5), 6, 1.5).archFit).toBe('archTooNarrow');
  });
});
