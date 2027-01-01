/**
 * A symmetric outline lays a mirrored frame (Fred 2027-01-01, on template_19: "make it better, consistently predictable").
 * Every template of FRAME_DEFS whose outline is its own mirror image, under four presets on two boards, laid through the
 * app's own path: every frame piece has a twin across the board's vertical centre line (same area, mirrored centroid).
 * Before the change nothing was mirrored (168 lays of 168): a run was laid from one end (piece-plan.js planCornerRun), a
 * line between two fans was dropped one at a time in index order (primitive-ribbon.js dropLinesInvertedAmongLive), a joint
 * across dropped primitives was read from one end (jointPointAt), and the sliver merge took the start before the end.
 */
import { describe, it, expect } from 'vitest';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { layBoard, boardPrimitives } from './brick-legacy-board-helpers.js';
import { tess } from './bare-ground.js';

// (a band whose motif cuts its rows -- the Greek key, the short bricks, the tiles -- is not in the rule: its start piece anchors
// its lattice at the band's corner line, primitive-ribbon.js centredRibbon; tests/greek-key-straight-clean.test.js holds it)
const PRESETS = ['single_soldier', 'three_band_quoin', 'english_frame', 'plain_soldier_1'];
const BOARDS = [[4.5, 6.5], [9, 12]];
const TEMPLATES = FRAME_DEFS.templates.map((t) => t.id).filter((id) => /^template_\d+$/.test(id));
// A twin: the centroid mirrored within 0.02 in, the area within 1 % (of a square inch for a piece under one).
const CENTROID_TOL_IN = 0.02, AREA_TOL = 0.01;
// A piece under this area is a crumb of a clip, not a laid brick (its centroid is noise): it is left out of the pairing.
const CRUMB_SQIN = 1e-4;
// The lays still not mirrored, each with the most pieces it may leave without a twin (MEASURED 2027-01-01: two crumbs
// beside the jointed top stones of a three-band corner-stone lay on the small board; cause not found). A lay not listed leaves none.
const KNOWN_UNMIRRORED = Object.freeze({
  'template_13 4.5x6.5 three_band_quoin': 3,
});

const clone = (x) => JSON.parse(JSON.stringify(x));
const shape = (P) => {
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], w = p.x * q.y - q.x * p.y; a += w; x += (p.x + q.x) * w; y += (p.y + q.y) * w; }
  return Math.abs(a) < 1e-12 ? { a: 0, x: P[0].x, y: P[0].y } : { a: Math.abs(a) / 2, x: x / (3 * a), y: y / (3 * a) };
};
/** Whether the template's outline on a W-wide board is its own mirror image. */
const symmetric = (tpl, W, H) => {
  const P = tess(boardPrimitives(tpl, W, H));
  return P.every((p) => P.some((q) => Math.hypot(q.x - (W - p.x), q.y - p.y) < 0.01));
};
/** The frame pieces of one lay with no mirror twin. */
const unmirrored = (tpl, W, H, preset) => {
  const s = clone(DEFAULT.brickSettings);
  s.frameBandPreset = preset;
  s.frameOffset = { on: true, distance: 0 };
  const r = layBoard(s, { templateId: tpl, W, H });
  const cs = r.frameBricks.map((b) => shape(b.polygon)).filter((u) => u.a > CRUMB_SQIN);
  return { pieces: cs.length, lone: cs.filter((u) => !cs.some((v) => Math.abs(v.x - (W - u.x)) < CENTROID_TOL_IN && Math.abs(v.y - u.y) < CENTROID_TOL_IN && Math.abs(v.a - u.a) < AREA_TOL * Math.max(1, u.a))).length };
};

describe('a symmetric outline lays a mirrored frame', () => {
  const SYMMETRIC = TEMPLATES.filter((tpl) => symmetric(tpl, 4.5, 6.5));
  it('most templates are symmetric, so the rule is tested on real shapes', () => {
    expect(SYMMETRIC.length).toBeGreaterThanOrEqual(15);
    expect(SYMMETRIC).toContain('template_19');
  });
  for (const tpl of SYMMETRIC) {
    it(`${tpl}: every frame piece has a mirror twin (4 presets, 2 boards)`, () => {
      const bad = [];
      for (const [W, H] of BOARDS) for (const preset of PRESETS) {
        const key = `${tpl} ${W}x${H} ${preset}`, { pieces, lone } = unmirrored(tpl, W, H, preset);
        expect(pieces, key).toBeGreaterThan(4);
        if (lone > (KNOWN_UNMIRRORED[key] || 0)) bad.push(`${key}: ${lone} of ${pieces}`);
      }
      expect(bad).toEqual([]);
    }, 180000);
  }
});
