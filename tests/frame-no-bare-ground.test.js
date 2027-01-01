/**
 * No bare ground inside the frame band, and the pieces follow the outline (Fred 2027-01-01). The health scan: every template
 * of FRAME_DEFS on a 4.5 x 6.5 and a 9 x 12 board under eight frame presets and the fifteen motif presets (1058 lays), a new
 * board's settings, laid through the app's own path.
 *
 * What it caught: a new board's frame is laid at the board-wide Brick size (1.25 in). The Greek key mosaic then asks for a
 * 3 in band of 12 tile rows; where that is too deep for a feature of the board the lone band was narrowed to ONE row of the
 * narrowed depth, its motif gone (contour-bands.js narrowSingleBand + planBands `narrowedTo`): one course of bricks 1.5 - 2.3 in
 * deep. MEASURED before the change: 28 of the 46 Greek key lays were laid that way, template_18 4.5x6.5 0.88 sq in in one bare
 * patch, template_21 9x12 6.9 sq in and no piece within an inch of the outline's lower half. Now the band keeps the whole
 * rows that fit (NARROW_RULES.rows 'whole': 6 - 9 of the 12), a mosaic again: the largest patch on those 28 lays is 0.003 sq in.
 */
import { describe, it, expect } from 'vitest';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { layBoard, boardPrimitives } from './brick-legacy-board-helpers.js';
import { tess, bareGround, GRID_IN } from './bare-ground.js';

const PRESETS = ['single_soldier', 'three_band_quoin', 'greek_key_mosaic', 'plain_soldier_1', 'plain_soldier_1_quoin', 'three_band', 'dentil_cornice', 'florentine_architrave'];
// + the motif presets (the Greek key above; the lattices, the chequer, the dogtooth and bullnose bands, the short bricks, the tiles)
const MOTIF_PRESETS = ['zigzag_band', 'diaper_lattice', 'checker_tile_runner', 'chequer_band', 'dogtooth_band', 'bullnose_band', 'half_running_bond', 'half_stack_bond',
  'third_stepped_bond', 'half_slim_third', 'short_alternating', 'half_soldier_course', 'ornamental_band', 'ornamental_band_bold', 'ornamental_band_beveled'];
const BOARDS = [[4.5, 6.5], [9, 12]];
const TEMPLATES = FRAME_DEFS.templates.map((t) => t.id).filter((id) => /^template_\d+$/.test(id));

// The joint of a new board's bricks (in): a piece stands half of it inside the outline.
const JOINT_IN = 0.034, HALF_JOINT_IN = JOINT_IN / 2;
// The largest bare patch a lay may hold (sq in). The scan's grid is 0.04 in (0.0016 sq in a point), and a point is bare more
// than a joint from every piece: where three or more joints meet (a fan's hub, a mitre on the centre line) a point or two is.
// MEASURED over the 322 lays that are not the Greek key: the largest patch is 0.0032 sq in (2 points) after the change,
// 0.11 sq in before (template_18 / template_19). 0.01 sq in = 6 points, a joint-wide strip 0.3 in long: a fortieth of the
// 1.25 in brick's face, and under a tenth of the smallest piece the frame lays (0.104 sq in).
const BARE_PATCH_MAX_SQIN = 0.01;
// How far the outline may stand off the nearest frame piece: ONE joint, plus the chord sag of a piece on an arc and the
// sampling (tests/frame-outline-follow.test.js' own tolerance). A piece's edge stands half a joint inside the outline, and
// where a joint between two pieces runs out to the outline the nearest piece is half a joint in and half a joint to the
// side (0.024 in); where a mitre or a fan's joints run out, up to a joint (MEASURED on the lays with no corner stone, the
// same before the change: 0.024 - 0.036 in). Ground within a joint of a piece is joint, as the bare scan reads it. The
// bare wedges stood 0.07 - 0.2 in off. At a corner of the outline the pieces' own corner stands half a joint off BOTH
// sides -- half a joint / cos(half the turn) from the outline's corner -- so a sample that near a sharp corner is allowed
// that much when it is more (template_22's 133 degree tips: 0.043 in).
const GAP_TOLERANCE_IN = 0.005, SAMPLES = 60;
// A lay with fewer frame pieces than this laid no frame to speak of (the checks would pass on nothing).
const MIN_FRAME_PIECES = 5;

/** The lays allowed more on THIS branch, each `{ bare: largest patch sq in, gap: in }` at today's measure, rounded up. None is
 *  the narrowed Greek key. All are laid clean by the frame mirror rule (centred runs, a clip remnant joins the piece across its
 *  joint), which is not on this branch: template_18 / template_19's shoulder voussoir dropped at the board clip, a run's start
 *  piece dropped at template_23's top corner and at template_16 / template_17's. The list goes when that rule is merged. */
const KNOWN = Object.freeze({
  'template_16 4.5x6.5 ornamental_band': { bare: 0.01, gap: 0.06 },
  'template_16 9x12 greek_key_mosaic': { bare: 0.03, gap: 0.05 },
  'template_17 9x12 greek_key_mosaic': { bare: 0.03, gap: 0.05 },
  'template_18 4.5x6.5 single_soldier': { bare: 0.08, gap: 0.05 },
  'template_18 4.5x6.5 three_band_quoin': { bare: 0.08, gap: 0.05 },
  'template_18 4.5x6.5 plain_soldier_1': { bare: 0.08, gap: 0.05 },
  'template_18 4.5x6.5 plain_soldier_1_quoin': { bare: 0.08, gap: 0.05 },
  'template_18 4.5x6.5 three_band': { bare: 0.08, gap: 0.05 },
  'template_19 4.5x6.5 single_soldier': { bare: 0.08, gap: 0.05 },
  'template_19 4.5x6.5 three_band_quoin': { bare: 0.08, gap: 0.05 },
  'template_19 4.5x6.5 plain_soldier_1': { bare: 0.08, gap: 0.05 },
  'template_19 4.5x6.5 plain_soldier_1_quoin': { bare: 0.08, gap: 0.05 },
  'template_19 4.5x6.5 three_band': { bare: 0.08, gap: 0.05 },
  'template_23 4.5x6.5 greek_key_mosaic': { bare: 0.05, gap: 0.10 },
  'template_23 4.5x6.5 third_stepped_bond': { bare: 0.09, gap: 0.16 },
  'template_23 4.5x6.5 short_alternating': { bare: 0.09, gap: 0.16 },
  'template_23 4.5x6.5 half_soldier_course': { bare: 0.09, gap: 0.16 },
  'template_23 9x12 greek_key_mosaic': { bare: 0.05, gap: 0.09 },
  'template_23 9x12 checker_tile_runner': { bare: 0.11, gap: 0.15 },
});

const clone = (x) => JSON.parse(JSON.stringify(x));
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const at = (prim, t) => (prim.type === 'line'
  ? { x: prim.p0.x + (prim.p1.x - prim.p0.x) * t, y: prim.p0.y + (prim.p1.y - prim.p0.y) * t }
  : { x: prim.cx + prim.r * Math.cos(prim.theta1 + (prim.theta2 - prim.theta1) * t), y: prim.cy + prim.r * Math.sin(prim.theta1 + (prim.theta2 - prim.theta1) * t) });
/** The outline's direction at a primitive's start (t = 0) or end (t = 1). */
const dirAt = (prim, t) => { const e = 1e-4, a = at(prim, t ? 1 - e : 0), b = at(prim, t ? 1 : e), l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };

/** One lay's health: { pieces, bare: the largest bare patch (sq in), gap: the most the outline stands off the nearest frame
 *  piece past what its place allows (in; 0 = within the rule everywhere) }. */
function health(tpl, W, H, preset) {
  const s = clone(DEFAULT.brickSettings);
  s.frameBandPreset = preset;
  s.frameOffset = { on: true, distance: 0 };
  const r = layBoard(s, { templateId: tpl, W, H }), prims = boardPrimitives(tpl, W, H);
  const frame = [...r.frameBricks, ...(r.archBricks || [])].filter((b) => b.polygon.length >= 3);
  const bare = bareGround(tess(prims), [...frame, ...r.bricks.filter((b) => b.polygon.length >= 3)], JOINT_IN, { W, H }).largestSqIn;
  const boxes = frame.map((b) => { const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  const offPieces = (p, reach) => frame.reduce((m, b, k) => (p.x < boxes[k][0] - reach || p.x > boxes[k][2] + reach || p.y < boxes[k][1] - reach || p.y > boxes[k][3] + reach ? m
    : Math.min(m, b.polygon.reduce((d, a, i) => Math.min(d, segDist(p, a, b.polygon[(i + 1) % b.polygon.length])), Infinity))), Infinity);
  // each corner of the outline (where primitive k starts): what a sample near it is allowed
  const corners = prims.map((prim, k) => {
    const a = dirAt(prims[(k - 1 + prims.length) % prims.length], 1), b = dirAt(prim, 0), turn = Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y)));
    const c = Math.max(0.05, Math.cos(turn / 2));
    return { p: at(prim, 0), allow: HALF_JOINT_IN / c, within: HALF_JOINT_IN * Math.tan(Math.min(turn / 2, 1.5)) + JOINT_IN };
  });
  let gap = 0;
  prims.forEach((prim) => {
    for (let k = 0; k <= SAMPLES; k++) {
      const p = at(prim, k / SAMPLES);
      const allow = corners.reduce((m, c) => (Math.hypot(p.x - c.p.x, p.y - c.p.y) <= c.within ? Math.max(m, c.allow) : m), JOINT_IN) + GAP_TOLERANCE_IN;
      const d = offPieces(p, 1);
      gap = Math.max(gap, (d === Infinity ? 9 : d) - allow);
    }
  });
  return { pieces: frame.length, bare, gap: Math.max(0, gap) };
}

describe('no bare ground inside the frame band, and the pieces follow the outline', () => {
  it('the scan reads real shapes: 23 templates, and its grid is finer than the patch it allows', () => {
    expect(TEMPLATES.length).toBe(23);
    expect(GRID_IN * GRID_IN).toBeLessThan(BARE_PATCH_MAX_SQIN / 5);
  });
  it('a Greek key band too deep for the board keeps the whole tile rows that fit -- a mosaic, with one note', () => {
    const s = clone(DEFAULT.brickSettings);
    s.frameBandPreset = 'greek_key_mosaic';
    s.frameOffset = { on: true, distance: 0 };
    const r = layBoard(s, { templateId: 'template_18', W: 4.5, H: 6.5 }), note = r.bandsReduced;
    expect(note).toMatchObject({ requested: 1, kept: 1, fits: true });
    expect(note.steps).toEqual([{ band: 0, step: 'row', rows: 8, of: 12, toFeature: true }]); // was one 'narrow' step: one course, no motif
    expect(note.depthIn).toBeLessThan(note.requestedDepthIn);
    expect(r.frameBricks.length).toBeGreaterThan(200); // tiles (MEASURED 297), not the 60 deep bricks of one course
  });
  for (const tpl of TEMPLATES) {
    it(`${tpl}: no bare patch, no piece off the outline (23 presets, 2 boards)`, () => {
      const bad = [], stale = [];
      for (const [W, H] of BOARDS) for (const preset of [...PRESETS, ...MOTIF_PRESETS]) {
        const key = `${tpl} ${W}x${H} ${preset}`, h = health(tpl, W, H, preset), known = KNOWN[key];
        expect(h.pieces, key).toBeGreaterThanOrEqual(MIN_FRAME_PIECES);
        if (h.bare > (known ? known.bare : BARE_PATCH_MAX_SQIN)) bad.push(`${key}: bare patch ${h.bare.toFixed(3)} sq in`);
        if (h.gap > (known ? known.gap : 0)) bad.push(`${key}: the outline stands ${h.gap.toFixed(3)} in past its allowance off the nearest piece`);
        // a known lay that is clean again leaves the list
        if (known && h.bare <= BARE_PATCH_MAX_SQIN && h.gap === 0) stale.push(key);
      }
      expect(bad).toEqual([]);
      expect(stale).toEqual([]);
    }, 240000);
  }
});
