/**
 * 2026-12-27 (engine determinism): the owner's board (template_10 at 10 x 14, frame Set 1 at 1.325 in, seed 677458, frame
 * offset 0.0625, preset arch_keystone) laid its arch WITH the hood on his iPad (JavaScriptCore) and WITHOUT it on V8
 * (desktop Chrome, node, the Fusion palette): one input, two lays. MEASURED cause (arch-surround.js polyParam): nearest()
 * clamps both ends of a stone's span to one corner, and sub() re-wrapped a before measuring b - a, so a last-bit rounding
 * made the span EMPTY on one engine and the WHOLE LOOP on the other; the whole-loop sill block failed the stone count and
 * the ladder fell to step 1 (no hood). Fixed by geometry.js loopSpan (PARAM_TIE_IN): coinciding ends are an empty span.
 *
 * Another engine's libm may round Math.sin / cos / hypot / sqrt / atan2 one ulp the other way. This file plays that:
 * each run nudges a deterministic subset of those results by +-1 ulp, and every run must lay the SAME board (a lay hash
 * with coordinates rounded to 1e-4 in) -- the full stack (step 0) with its hood. Before the fix 11 of 25 runs flipped.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { buildRibbonPrimitives, brickLayInput, frameBandsOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { topAndBottom } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/arch-surround.js';
import { BRICK_SETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { presetFrameInput } from './preset-lay.js';

/** The owner's laid brick settings, as saved on the board (the Frame element's own). */
const SETTINGS = {"setIds": {"wall": 1, "frame": 1, "brush": 1, "raisedBrush": 1}, "grout": {}, "groutByElement": {"wall": null, "frame": null, "brush": null}, "reliefIn": 0.12, "invert": false, "largeStones": 0.5, "elementLevelIn": {"wall": 0, "frame": 0}, "rusticByElement": {"wall": 0, "brush": 0}, "userPatterns": [], "patternParams": {}, "wallRotationDeg": 0, "wallAreaWidthIn": 1, "frameBandAccents": [], "brushAccent": {"preset": "none", "levelIn": 0.0625, "clicks": []}, "suppression": 0, "clumping": 0.3, "seed": 677458, "frameBandPreset": "arch_keystone", "frameCorner": null, "frameFanCentre": null, "pattern": "none", "frameBandPatterns": [], "windowSurround": {"preset": "none"}, "frameBlocks": [], "sizeByElement": {"wall": 0.75, "frame": 1.325, "brush": 0.75}, "uniformBricks": false, "reliefRule": "absolute", "frameBandRows": [], "frameOffset": {"on": true, "distance": 0.0625}};
const W = 10, H = 14, TPL = 'template_10';

function layOwnerBoard() {
  const d = SETTINGS.frameOffset.distance;
  const sil = frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: TPL }), board: { widthIn: W, heightIn: H } }, d, 0);
  const ed = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
  return generateBricks(brickLayInput(ed, SETTINGS, { primitives: buildRibbonPrimitives(sil.primitives), bands: frameBandsOf(SETTINGS), templateId: TPL }));
}

/** The lay's hash: every piece in order (id, part, set, sample, vertex count ...), every number rounded to 1e-4 in. A
 *  one-ulp nudge moves a coordinate, not the lay -- MEASURED: up to 8e-8 in (the booleans amplify it), never a piece. */
const layHash = (r) => createHash('sha1').update(JSON.stringify([r.frameBricks, r.archBricks, r.bricks, r.archStep],
  (k, v) => (typeof v === 'number' ? Math.round(v * 1e4) : v))).digest('hex');
const summary = (r) => ({ step: r.archStep, hood: (r.archBricks || []).filter((b) => b.part === 'hood').length, arch: (r.archBricks || []).length });

/** Run `fn` with `fns` (Math function names) returning a one-ulp nudged value on a deterministic subset of calls. */
function withUlpNudges(fns, salt, fn) {
  const buf = new Float64Array(1), bits = new BigUint64Array(buf.buffer);
  const nudge = (v, up) => { if (!Number.isFinite(v) || v === 0) return v; buf[0] = v; bits[0] += (up === (v > 0)) ? 1n : -1n; return buf[0]; };
  const saved = fns.map((f) => [f, Math[f]]);
  let k = 0;
  for (const [f, orig] of saved) Math[f] = (...a) => { const v = orig(...a); k++; const h = ((k * 2654435761) ^ salt) >>> 0; return h % 3 === 0 ? nudge(v, (h & 8) !== 0) : v; };
  try { return fn(); } finally { for (const [f, orig] of saved) Math[f] = orig; }
}

const SUBSETS = [['sin', 'cos'], ['hypot'], ['sqrt'], ['atan2'], ['sin', 'cos', 'hypot', 'sqrt', 'atan2']];
const SALTS = [1, 2, 3, 4, 5];

describe("the owner's arch_keystone board lays the same on every JS engine", () => {
  const plain = layOwnerBoard();
  it('V8 as is: the full stack (step 0) with its hood -- 32 hood pieces, 225 arch pieces', () => {
    expect(summary(plain)).toEqual({ step: 0, hood: 32, arch: 225 });
  });
  it.each(SUBSETS.map((s) => [s.join('+'), s]))('one-ulp nudges of %s (5 salts): the same lay hash every time', (_, fns) => {
    const want = layHash(plain);
    const got = SALTS.map((salt) => withUlpNudges(fns, salt, () => { const r = layOwnerBoard(); return { salt, ...summary(r), hash: layHash(r) }; }));
    expect(got).toEqual(SALTS.map((salt) => ({ salt, step: 0, hood: 32, arch: 225, hash: want })));
  });
});

/** A template's frame contour as the app builds it (frame offset `d`). */
const tplPrims = (tpl, W, H, d) => buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: tpl }), board: { widthIn: W, heightIn: H } }, d, 0).primitives);
const SET = BRICK_SETS[0];
const layPreset = (tpl, W, H, d, L, preset = 'arch_keystone') => generateBricks({ boardOutline: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], set: SET, seed: 1,
  scale: L / SET.brickLengthIn, suppression: 0, clumping: 0, ...presetFrameInput(tplPrims(tpl, W, H, d), preset) });

describe('the other ties the ulp sweep found (arch-surround.js, geometry.js sameParam)', () => {
  it("T22's pointed top: a centre line a few ulps either side of the apex still meets the top AT the apex", () => {
    const prims = tplPrims('template_22', 7, 9, 0.0625);
    const ends = prims.flatMap((p) => (p.type === 'line' ? [p.p0, p.p1] : [p.theta1, p.theta2].map((t) => ({ x: p.cx + p.r * Math.cos(t), y: p.cy + p.r * Math.sin(t) }))));
    const apex = ends.reduce((a, p) => (p.y < a.y ? p : a));
    // MEASURED before: cx = apex - 1e-15 met no top at all, so the "top" was the bottom (y 8.69): keystone over the sill
    for (const e of [-1e-12, -1e-15, 0, 1e-15, 1e-12]) expect(topAndBottom(prims, apex.x + e).topPoint.y, `cx = apex ${e}`).toBeCloseTo(apex.y, 9);
  });
  it.each([
    // T22: the top hit lost by the last bit -- the arch skipped on V8, laid (2nd rung) under a nudged libm
    ['template_22', 7, 9, 0.0625, 1.325],
    // T5's dipping top: the keystone's centre between two mirrored points of the rings' mid line, 0.043 in left or right
    ['template_5', 10, 14, 0, 1],
  ])('%s %sx%s offset %s at %s in: the same arch under one-ulp nudges (step, every arch piece)', (tpl, W, H, d, L) => {
    const archHash = (r) => [r.archStep, createHash('sha1').update(JSON.stringify(r.archBricks || [], (k, v) => (typeof v === 'number' ? Math.round(v * 1e4) : v))).digest('hex')];
    const want = archHash(layPreset(tpl, W, H, d, L));
    const got = SUBSETS.flatMap((fns) => SALTS.map((salt) => withUlpNudges(fns, salt, () => archHash(layPreset(tpl, W, H, d, L)))));
    expect(got).toEqual(got.map(() => want));
  });
  it('T11 10x14 offset 0.0625 at 1.325 in, butt_frame: the run through the gable apex is the same under one-ulp nudges (primitive-ribbon.js buildButtJoint)', () => {
    // both sides of the apex equally steep: which one runs through swapped by the last bit of a hypot (107 / 108 pieces)
    const frameHash = (r) => createHash('sha1').update(JSON.stringify(r.frameBricks, (k, v) => (typeof v === 'number' ? Math.round(v * 1e4) : v))).digest('hex');
    const want = frameHash(layPreset('template_11', 10, 14, 0.0625, 1.325, 'butt_frame'));
    const got = SUBSETS.flatMap((fns) => SALTS.map((salt) => withUlpNudges(fns, salt, () => frameHash(layPreset('template_11', 10, 14, 0.0625, 1.325, 'butt_frame')))));
    expect(got).toEqual(got.map(() => want));
  });
});
