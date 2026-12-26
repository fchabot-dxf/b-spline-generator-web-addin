/**
 * Templates 21 SPADE / 22 DIAMOND (Fred 2026-12-26: "The other frame can be a diamond with a fat foot like this
 * one"; approved silhouettes A2 "Tige plus epaisse" and D2 "Carreau de carte"). Contour only: one carving area, seven
 * bars following the outline -- three arcs a side over a straight base -- every joint a real angle and mitred.
 * No short grain: the spade's top point is 56 deg (A2's own was a cusp), every bottom corner 45 deg.
 * The app's outline (editor-shape-lattice-generator.js `_solveCardSuit`) and the Fusion literal build
 * (fb_engine/card_suit_geometry.py through the template's own expressions) are the SAME construction.
 */
import { describe, it, expect } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord, framePayload } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameCutProfile, frameInnerProfile, frameMiters, frameSolidSpec, frameGenerateFailure, frameCornersWithoutMitre } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { frameHandles, frameSeedGeometry, frameParamRanges } from '../bspline-frame-builder/b-spline-gen/html/editor/frame-handles.js';
import { PRESETS, PARAM_ORDER, FRAME_ONLY_PARAM_KEYS, CARD_SUIT, CARD_SUIT_SEGMENT_COUNT } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-shape-lattice-generator.js';
import { HANDLE_SEGMENT_INDEX, controlledSegments } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-shape-lattice-interaction.js';
import { frameLabel } from '../bspline-frame-builder/b-spline-gen/html/main/frame-panel.js';
import { pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';
import { familyForTemplate, framePresetsForTemplate } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/frame-families.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { templateIconSvg } from '../bspline-frame-builder/b-spline-gen/html/editor/frame-template-icon.js';

const tplOf = (id) => FRAME_DEFS.templates.find((t) => t.id === id);
const SUITS = [['template_21', 'spade', 'Template 21 - Spade', '21. Spade'], ['template_22', 'diamond', 'Template 22 - Diamond', '22. Diamond']];
const PIECES = {
  spade: ['upper_R', 'lobe_R', 'foot_R', 'base', 'foot_L', 'lobe_L', 'upper_L'],
  diamond: ['upper_R', 'lower_R', 'foot_R', 'base', 'foot_L', 'lower_L', 'upper_L'],
};
const T = 0.75; // the default frame thickness
const board = (W, H) => ({ widthIn: W, heightIn: H });
const rec = (id, seeds = {}, extra = {}) => normalizeFrameRecord({ templateId: id, seeds, ...extra });
const profile = (id, W = 7, H = 9, seeds) => frameCutProfile(FRAME_DEFS, rec(id, seeds), board(W, H));
const inner = (id, W = 7, H = 9, seeds) => frameInnerProfile(FRAME_DEFS, rec(id, seeds), board(W, H));
const unit = (v) => { const n = Math.hypot(v.x, v.y); return { x: v.x / n, y: v.y / n }; };
const angle = (u, v) => (Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y))) * 180) / Math.PI;
/** A primitive's own travel direction at its start (s = 0) or end (s = 1). */
const dirAt = (p, s) => {
  if (p.type === 'L') return unit({ x: p.p1.x - p.p0.x, y: p.p1.y - p.p0.y });
  const th = p.theta1 + p.dTheta * s, sg = Math.sign(p.dTheta);
  return { x: -Math.sin(th) * sg, y: Math.cos(th) * sg };
};
/** The interior angle at the joint between prims a -> b (deg; > 180 = an inside, reflex corner). */
const jointAngle = (a, b) => {
  const back = dirAt(a, 1), fwd = dirAt(b, 0);
  const turn = (Math.atan2(back.x * fwd.y - back.y * fwd.x, back.x * fwd.x + back.y * fwd.y) * 180) / Math.PI;
  return 180 - turn; // y down: the loop (clockwise on screen) is counter-clockwise in these axes, a convex turn is + here
};

describe('Templates 21 / 22: listing and declaration', () => {
  it.each(SUITS)('%s: listed by its own label, the frame-only preset, no new Fusion parameter, 7 mitred bars', (id, suit, name, label) => {
    const tpl = tplOf(id);
    expect(tpl.name).toBe(name);
    expect(frameLabel(tpl)).toBe(label);
    expect(tpl.hidden).toBe(false);
    expect(tpl.silhouettePreset).toBe(suit);
    expect(PRESETS[suit].frameOnly).toBe(true);
    expect(PARAM_ORDER[suit]).toEqual(['footNeck']);
    expect(FRAME_ONLY_PARAM_KEYS).toContain('footNeck');
    expect(tpl.params.map((p) => p.name)).toEqual(['widthIn', 'heightIn', 'boundingboxoffset', 'frame_thickness']);
    expect(tpl.regions.outline).toEqual(PIECES[suit].map((p) => `proj_${p}`));
    expect(tpl.regions.miters).toHaveLength(7);
    expect(tpl.regions.bars.map((b) => b.name)).toEqual(['frame_right_1', 'frame_right_2', 'frame_right_3', 'frame_bottom',
      'frame_left_3', 'frame_left_2', 'frame_left_1']);
    expect(tpl.regions.bars.map((b) => b.name)).toEqual(tpl.features[0].bodyNames);
    expect(tpl.handles.map((h) => [h.key, h.binding, h.basis])).toEqual([['footNeck', 'seeded', 'hw']]);
    expect(tpl.seedMap.map((e) => [e.id, e.kind, e.prim])).toEqual(PIECES[suit].map((p, i) => [p, p === 'base' ? 'line' : 'arc', i]));
  });

  it('the provisional model is the declared neck (spade 0.6 x hw, diamond 0.35 x hw)', () => {
    expect(tplOf('template_21').shapeModel.features).toEqual({ footNeck: { hw: CARD_SUIT.spadeFootNeck, hh: 0 } });
    expect(tplOf('template_22').shapeModel.features).toEqual({ footNeck: { hw: CARD_SUIT.diamondFootNeck, hh: 0 } });
    expect(CARD_SUIT.spadeFootNeck).toBe(0.6);
    expect(CARD_SUIT.diamondFootNeck).toBe(0.35);
  });
});

/** The literal Fusion build (2_shape_outline's own expressions) at W x H, as { piece: [[x, y], ...] } (in, y up). */
function literalPieces(tpl, W, H) {
  const sk = tpl.sketches.find((s) => s.Name === '2_shape_outline');
  const ev = (e) => Function('widthIn', 'heightIn', 'boundingboxoffset', `return (${e.replace(/ in/g, '')});`)(W, H, 0.25);
  const out = {};
  for (const b of sk.Blocks) for (const st of b.BuildSequence || []) {
    if (st.Type === 'Arc3Point' || st.Type === 'Line') out[st.ID] = st.Points.map(([x, y]) => [ev(x), ev(y)]);
  }
  return out;
}
const circle3 = ([ax, ay], [bx, by], [cx, cy]) => {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  return { c: [ux, uy], r: Math.hypot(ax - ux, ay - uy) };
};

describe('Templates 21 / 22: the app outline IS the Fusion literal build', () => {
  it.each(SUITS)('%s at 7x9: every piece\'s ends and circle match the template\'s own literal expressions', (id, suit) => {
    const tpl = tplOf(id), prof = profile(id);
    expect(prof.defects).toEqual([]);
    expect(prof.primitives.map((p) => p.type)).toEqual(['A', 'A', 'A', 'L', 'A', 'A', 'A']);
    expect(prof.primitives).toHaveLength(CARD_SUIT_SEGMENT_COUNT);
    const geo = frameSeedGeometry(tpl, prof, 7, 9), lit = literalPieces(tpl, 7, 9);
    expect(Object.keys(geo)).toEqual(PIECES[suit]);
    for (const p of PIECES[suit]) {
      const g = geo[p].points, l = lit[p];
      // a clockwise-declared literal arc runs the other way round in Fusion; the app's seed runs along the loop
      const ends = l.length === 3 ? [l[0], l[2]] : [l[0], l[1]];
      const gEnds = [g[0], g[g.length - 1]];
      const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7; // the literal fractions carry 9 decimals
      expect(same(gEnds[0], ends[0]) && same(gEnds[1], ends[1]), `${p} ends`).toBe(true);
      if (l.length === 3) {
        const cg = circle3(...g), cl = circle3(...l);
        expect(cg.r, `${p} radius`).toBeCloseTo(cl.r, 5);
        expect(cg.c[0], `${p} centre x`).toBeCloseTo(cl.c[0], 5);
        expect(cg.c[1], `${p} centre y`).toBeCloseTo(cl.c[1], 5);
      }
    }
    // the top point on the centre line at the safe zone's top, the base on its bottom line, full width
    expect(geo.upper_R.points[0][0]).toBeCloseTo(0, 12);
    expect(geo.upper_R.points[0][1]).toBeCloseTo(4.25, 12);
    expect(geo.base.points[0][1]).toBeCloseTo(-4.25, 12);
    expect(geo.base.points[0][0]).toBeCloseTo(3.25, 12);
    expect(geo.base.points[1][0]).toBeCloseTo(-3.25, 12);
  });
});

describe('Templates 21 / 22: no short grain, every joint a real (mitred) angle', () => {
  const BOARDS = [[4, 6], [5, 7], [7, 9], [7, 10], [9, 12], [6, 9]];
  it.each(BOARDS)('%sx%s: spade top point 56 deg, every bottom corner 45 deg, the diamond\'s top never under 55', (W, H) => {
    for (const [id, suit] of SUITS) {
      const P = profile(id, W, H).primitives;
      const at = (i) => jointAngle(P[(i + 6) % 7], P[i]); // the joint at prim i's start
      if (suit === 'spade') expect(at(0)).toBeCloseTo(56, 6);
      else expect(at(0)).toBeGreaterThanOrEqual(55);
      expect(at(3), `${id} B_R`).toBeCloseTo(45, 6);
      expect(at(4), `${id} B_L`).toBeCloseTo(45, 6);
      for (let i = 0; i < 7; i++) expect(Math.abs(180 - at(i)), `${id} joint ${i} is a real angle`).toBeGreaterThan(3);
    }
  });

  it('the spade\'s shoulder is a 10 deg inside crease, its neck an inside corner; the diamond\'s side point is convex', () => {
    const S = profile('template_21').primitives, D = profile('template_22').primitives;
    expect(jointAngle(S[0], S[1])).toBeCloseTo(190, 3);
    expect(jointAngle(S[1], S[2])).toBeGreaterThan(240);
    expect(jointAngle(D[0], D[1])).toBeLessThan(180);
  });
});

describe('Templates 21 / 22: 7 miters on the true offset corners', () => {
  const carrier = (p, inn) => (p.type === 'L' ? null : { c: { x: p.cx, y: p.cy }, r: inn.rx });
  it.each([['template_21', 7, 9], ['template_21', 7, 10], ['template_21', 9, 12], ['template_21', 5, 7], ['template_22', 7, 9],
    ['template_22', 7, 10], ['template_22', 9, 12], ['template_22', 6, 9]])('%s %sx%s at the 0.75 in bar', (id, W, H) => {
    const prof = profile(id, W, H), inn = inner(id, W, H);
    expect(inn.defects).toEqual([]);
    const miters = frameMiters(prof.primitives, inn.primitives);
    expect(miters).toHaveLength(7);
    for (const m of miters) {
      // the inner end lies ON both neighbours' own offset curves -- the exact intersection Fusion's
      // ResolveCircleCircleCorner / ResolveLineCircleCorner steps compute, never an approximation
      for (const k of [m.aIdx, m.bIdx]) {
        const p = prof.primitives[k], q = inn.primitives[k];
        if (p.type === 'L') {
          const d = unit({ x: p.p1.x - p.p0.x, y: p.p1.y - p.p0.y });
          const dist = Math.abs((m.inner.x - p.p0.x) * d.y - (m.inner.y - p.p0.y) * d.x);
          expect(dist, `${id} miter ${m.aIdx}/${m.bIdx} on line ${k}`).toBeCloseTo(T, 9);
        } else {
          const cr = carrier(p, q);
          expect(Math.abs(cr.r - p.rx), `${id} offset radius ${k}`).toBeCloseTo(T, 9);
          expect(Math.hypot(m.inner.x - cr.c.x, m.inner.y - cr.c.y), `${id} miter ${m.aIdx}/${m.bIdx} on arc ${k}`).toBeCloseTo(cr.r, 9);
        }
      }
      expect(pointInPolygon(m.inner.x, m.inner.y, prof.polygon)).toBe(true);
    }
    expect(frameGenerateFailure(FRAME_DEFS, rec(id), board(W, H), tplOf(id), prof.region, T)({})).toBeNull();
  });

  it('the 3D trim: a ring of 7 inner pieces', () => {
    for (const [id] of SUITS) {
      const spec = frameSolidSpec(FRAME_DEFS, rec(id), board(7, 10));
      expect(spec.inner).toBeTruthy();
      expect(spec.innerPrimitives).toHaveLength(7);
    }
  });
});

describe('Templates 21 / 22: the Neck width handle and the record', () => {
  it.each(SUITS)('%s: one square at the right neck corner, moving the two foot pieces and their lobes / lower sides', (id, suit) => {
    const prof = profile(id, 7, 10);
    const hs = frameHandles(tplOf(id), prof);
    expect(hs.map((h) => h.key)).toEqual(['footNeck']);
    expect(hs[0].anchor.x).toBeCloseTo(prof.primitives[2].p0 ? prof.primitives[2].p0.x
      : prof.primitives[2].cx + prof.primitives[2].rx * Math.cos(prof.primitives[2].theta1), 9);
    expect(HANDLE_SEGMENT_INDEX[suit]).toEqual({ footNeck: 2 });
    expect(controlledSegments(suit, 'footNeck', 7)).toEqual([1, 2, 4, 5]);
    const r = frameParamRanges(tplOf(id), prof.region, prof.params, T);
    expect(r.footNeck.min).toBeLessThan(r.footNeck.max);
  });

  it.each(SUITS)('%s: a wider neck moves the neck corners out, the seeds round-trip through save / load', (id) => {
    const a = profile(id, 7, 9, {}), b = profile(id, 7, 9, { footNeck: 0.5 });
    const neckX = (P) => P[2].cx + P[2].rx * Math.cos(P[2].theta1);
    expect(neckX(b.primitives)).not.toBeCloseTo(neckX(a.primitives), 3);
    expect(neckX(b.primitives)).toBeCloseTo(3.5 + 0.5 * 3.25, 9);
    const r = rec(id, { footNeck: 0.5, stemWidth: 0.4 });
    expect(r.seeds).toEqual({ footNeck: 0.5 });
    expect(normalizeFrameRecord(JSON.parse(JSON.stringify(r)))).toEqual(r);
    expect(framePayload(FRAME_DEFS, r).seeds).toEqual({ footNeck: 0.5 });
  });
});

describe('Templates 21 / 22: families suggest (never hide), the picker icon', () => {
  it.each(SUITS)('%s is in the pointed-apex family; every preset stays listed', (id) => {
    expect(familyForTemplate(id).id).toBe('family_3_gables');
    const list = Object.keys(FRAME_PRESETS).map((k) => ({ id: k, label: k }));
    expect(framePresetsForTemplate(id, list).map((p) => p.id).sort()).toEqual(list.map((p) => p.id).sort());
  });
  it('each draws its own icon from the engine', () => {
    const a = templateIconSvg(FRAME_DEFS, 'template_21'), b = templateIconSvg(FRAME_DEFS, 'template_22');
    expect(a).toMatch(/^<svg[^>]*viewBox="0 0 7 9"/);
    expect(b).toMatch(/^<svg[^>]*viewBox="0 0 7 9"/);
    expect(a).not.toBe(b);
    expect(a).not.toBe(templateIconSvg(FRAME_DEFS, 'template_20'));
  });
});

describe('T21 spade: A2\'s concave flanks and lobe size (advisor 2026-12-26)', () => {
  it.each([[4, 6], [7, 9], [7, 10], [9, 12]])('%sx%s: the upper arc is concave, the lobe arc passes A2\'s widest point and is at least A2\'s lobe circle', (W, H) => {
    const P = profile('template_21', W, H).primitives;
    const hw = W / 2 - 0.25, hh = H / 2 - 0.25, hwe = Math.min(hw, CARD_SUIT.portraitMaxAspect * hh), cx = W / 2, cy = H / 2;
    const up = P[0], lobe = P[1];
    const sx = up.cx + up.rx * Math.cos(up.theta1 + up.dTheta);
    expect(up.cx).toBeGreaterThan(sx); // concave: the centre lies outside, beyond the shoulder
    const Wx = cx + CARD_SUIT.spadeLobeReach * hwe, Wy = cy + CARD_SUIT.spadeLobeY * hh;
    expect(Math.hypot(Wx - lobe.cx, Wy - lobe.cy)).toBeCloseTo(lobe.rx, 9);
    expect(lobe.rx).toBeGreaterThanOrEqual(CARD_SUIT.spadeLobeRadius * Math.min(hwe, CARD_SUIT.designAspect * hh) - 1e-9);
  });
});

describe('T21 / T22: the "no true mitre" warning (detection only, advisor 2026-12-26)', () => {
  const rec2 = (id, seeds, t) => normalizeFrameRecord({ templateId: id, seeds, params: { frame_thickness: t } });
  it('the defaults never warn, even 0.75 in bars on 4x6', () => {
    for (const [id] of SUITS) for (const [W, H] of [[4, 6], [5, 7], [7, 9], [7, 10], [9, 12]]) {
      expect(frameCornersWithoutMitre(FRAME_DEFS, rec2(id, {}, 0.75), board(W, H)), `${id} ${W}x${H}`).toEqual([]);
    }
  });
  it('a narrow spade neck under a thick bar: both neck corners flagged; the record and the drawn shape are untouched', () => {
    const r = rec2('template_21', { footNeck: 0.3 }, 0.75);
    expect(frameCornersWithoutMitre(FRAME_DEFS, r, board(7, 9))).toEqual([1, 4]);
    expect(r.seeds).toEqual({ footNeck: 0.3 }); // nothing clamped
    expect(frameCutProfile(FRAME_DEFS, r, board(7, 9)).defects).toEqual([]);
  });
  it('only the card-suit presets warn (Templates 14 / 16 measured firing on square / landscape boards: not changed here)', () => {
    expect(frameCornersWithoutMitre(FRAME_DEFS, rec2('template_14', {}, 0.75), board(8, 8))).toEqual([]);
    expect(frameCornersWithoutMitre(FRAME_DEFS, rec2('template_16', {}, 0.75), board(12, 8))).toEqual([]);
  });
});
