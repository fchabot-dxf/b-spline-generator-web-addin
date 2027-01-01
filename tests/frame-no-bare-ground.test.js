/**
 * No bare ground inside the frame band, and the pieces follow the outline (Fred 2027-01-01). The health scan: every template
 * of FRAME_DEFS on a 4.5 x 6.5 and a 9 x 12 board under eight frame presets (368 lays), a new board's settings, laid through
 * the app's own path.
 *
 * What it caught: a new board's frame is laid at the board-wide Brick size (1.25 in), so on a 4.5 x 6.5 board a full-size
 * corner stone (CORNER_STONE_RULES fit 'full') stands over pieces of several runs. MEASURED before the change, Single soldier
 * with corner stones (plain_soldier_1_quoin):
 *  - template_18 / template_19: the wedge between each bottom stone's inner face and the shoulder arc, 0.11 sq in a side, the
 *    outline 0.2 in off the nearest piece -- cutUnderQuoins kept only the largest part of each cut voussoir;
 *  - template_7: 0.15 sq in left of the top stone where its mirror side was laid -- the remnants pooled down the row each
 *    passed on only its own first part;
 *  - template_2 / template_13: a 0.004 sq in crumb at each top stone's inner corner, the outline 0.07 in off.
 * Now the ground a stone's cut leaves goes to a piece (contour-bands.js coverLostGround).
 */
import { describe, it, expect } from 'vitest';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { layBoard, boardPrimitives } from './brick-legacy-board-helpers.js';
import { tess, bareGround, GRID_IN } from './bare-ground.js';

const PRESETS = ['single_soldier', 'three_band_quoin', 'greek_key_mosaic', 'plain_soldier_1', 'plain_soldier_1_quoin', 'three_band', 'dentil_cornice', 'florentine_architrave'];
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

/** The lays allowed more, each `{ bare: largest patch sq in, gap: in }` at today's measure, rounded up.
 *  Greek key mosaic at the board-wide 1.25 in Brick size asks for a 3 in band: on these boards the fit rule narrows it to one
 *  band 1.7 - 2.3 in deep (bandsReduced, step 'narrow') and the lay breaks -- bare ground and pieces off the outline. The same
 *  boards at the preset's own 0.75 in are clean (0.000 - 0.003 sq in). Not a corner-stone cut: it is the same without the
 *  corner-stone chain, and it waits on the owner's decision (which size the Greek key takes on a small board). */
const KNOWN = Object.freeze({
  'template_4 4.5x6.5 greek_key_mosaic': { bare: 0.13, gap: 0.22 },
  'template_7 4.5x6.5 greek_key_mosaic': { bare: 0.05, gap: 0.13 },
  'template_8 4.5x6.5 greek_key_mosaic': { bare: 0.03, gap: 0.14 },
  'template_11 9x12 greek_key_mosaic': { bare: 0.03, gap: 0.08 },
  'template_16 4.5x6.5 greek_key_mosaic': { bare: 0.09, gap: 0.27 },
  'template_17 4.5x6.5 greek_key_mosaic': { bare: 0.09, gap: 0.27 },
  'template_18 4.5x6.5 greek_key_mosaic': { bare: 0.9, gap: 0.55 },
  'template_19 4.5x6.5 greek_key_mosaic': { bare: 0.3, gap: 0 },
  'template_21 9x12 greek_key_mosaic': { bare: 6.8, gap: 9 }, // (no frame piece within an inch of the outline's lower half: the gap reads the scan's "none near", 9)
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
    for (const key of Object.keys(KNOWN)) expect(key).toMatch(/greek_key_mosaic$/); // the known list holds the one explained cause
  });
  for (const tpl of TEMPLATES) {
    it(`${tpl}: no bare patch, no piece off the outline (8 presets, 2 boards)`, () => {
      const bad = [], stale = [];
      for (const [W, H] of BOARDS) for (const preset of PRESETS) {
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
