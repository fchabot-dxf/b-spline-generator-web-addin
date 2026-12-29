/**
 * frame-holds-shape (MEASURED live 2026-12-20, Template 1 Hourglass on 7 x 9, Send, then ONLY widthIn 7 -> 7.5 in
 * Fusion): the sent frame bent -- corner radii 0.625 -> 0.78 / 0.79, waist 0.68 -> 0.55, new 0.03 / 0.04 in arcs in
 * the offset -- because the seeds put the shape outline in place and no dimension held it. The app lays 7.5 x 9 with
 * radii 0.625, waist 0.684, waist reach 0.993. The template's declared holds (frame-defs `holds`, template_data.py
 * FRAME_HOLDS) now ride in the Send's seedGeometry as Fusion expressions; each must reproduce the seeded shape at the
 * sent size (no change there) and give what the app lays at any other size.
 */
import { describe, it, expect } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameCutProfile } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { frameSeedGeometry } from '../bspline-frame-builder/b-spline-gen/html/editor/frame-handles.js';
import { FRAME_SHAPE_FIT_TOL_IN } from '../bspline-frame-builder/b-spline-gen/html/core/pull-frame-shape.js';

const tplOf = (id) => FRAME_DEFS.templates.find((t) => t.id === id);
const T1 = tplOf('template_1');
const HOLDS = ['dim_rad_shoulder_R', 'dim_rad_waist_R', 'dim_rad_hip_R', 'dim_waist_x_R', 'dim_shoulder_y_R'];

/** A sent expression evaluated the way Fusion would on a W x H board ("N in" is inches; sqrt / abs are Fusion's). */
const fusionValue = (expr, W, H, bbo) => Function('widthIn', 'heightIn', 'boundingboxoffset', 'sqrt', 'abs',
  `return (${expr.replace(/(\d*\.?\d+)\s*in\b/g, '($1)')});`)(W, H, bbo, Math.sqrt, Math.abs);

/** What the app lays on a W x H board, read off the drawn outline: the right side's radii and the waist centre
 *  (its x from the centre line, its drop below the safe zone's top) -- the quantities each hold dimensions. */
function appLays(rec, W, H) {
  const p = frameCutProfile(FRAME_DEFS, rec, { widthIn: W, heightIn: H });
  const hh = p.region.h / 2, waist = p.primitives[2], shoulder = p.primitives[1];
  return {
    dim_rad_shoulder_R: shoulder.rx, dim_rad_waist_R: waist.rx, dim_rad_hip_R: p.primitives[3].rx,
    dim_waist_x_R: Math.abs(waist.cx - W / 2), dim_shoulder_y_R: hh - (H / 2 - shoulder.cy),
  };
}
const sentAt = (rec, W, H) => frameSeedGeometry(T1, frameCutProfile(FRAME_DEFS, rec, { widthIn: W, heightIn: H }), W, H, rec);

const RECORDS = {
  'a fresh board (the fitted model)': { templateId: 'template_1' },
  'a Generated board (every handle seeded)': { templateId: 'template_1', seeds: { waistReach: 0.3, cornerRadiusTop: 0.15, cornerRadiusBottom: 0.25, waistCenterY: 0.05, waistRadius: 0.2 } },
  'one handle dragged (the rest from the model)': { templateId: 'template_1', seeds: { cornerRadiusTop: 0.15 } },
  'a wider border': { templateId: 'template_1', params: { boundingboxoffset: 0.5 }, seeds: { waistReach: 0.4 } },
};

describe.each(Object.entries(RECORDS))('Template 1 holds, %s', (_, raw) => {
  const rec = normalizeFrameRecord(raw);
  const bbo = rec.params?.boundingboxoffset ?? 0.25;
  const sent = sentAt(rec, 7, 9);

  it('the Send carries one hold per free shape value, as an expression in the board size only', () => {
    expect(Object.keys(sent).filter((k) => k.startsWith('dim_')).sort()).toEqual([...HOLDS].sort());
    for (const id of HOLDS) {
      // only the board's own parameters, and no min / max (Fusion has neither: template_11 p02_02_loop.py)
      const names = sent[id].expression.match(/[A-Za-z_]\w*/g).filter((n) => !['in', 'sqrt', 'abs'].includes(n));
      expect(new Set(names), id).toEqual(new Set(names.filter((n) => ['widthIn', 'heightIn', 'boundingboxoffset'].includes(n))));
    }
  });

  it('at the sent size each hold is exactly the seeded shape (the Send lays what it laid before)', () => {
    const app = appLays(rec, 7, 9);
    for (const id of HOLDS) expect(Math.abs(fusionValue(sent[id].expression, 7, 9, bbo) - app[id]), id).toBeLessThan(1e-9);
  });

  it.each([[7.5, 9], [8, 11], [6.5, 8], [7, 10]])('on %s x %s in Fusion each hold is what the app lays there', (W, H) => {
    const app = appLays(rec, W, H);
    for (const id of HOLDS) {
      const got = fusionValue(sent[id].expression, W, H, bbo);
      expect(Math.abs(got - app[id]), `${id} at ${W}x${H}`).toBeLessThan(1e-9);
      expect(Math.abs(got - app[id])).toBeLessThan(FRAME_SHAPE_FIT_TOL_IN);
    }
  });
});

describe('the measured case: a fresh 7 x 9 Template 1, widthIn 7 -> 7.5', () => {
  it('the held frame keeps the radii and moves the waist the way the app does (not 0.79 / 0.55)', () => {
    const rec = normalizeFrameRecord({ templateId: 'template_1' });
    const sent = sentAt(rec, 7, 9);
    const at = (id) => fusionValue(sent[id].expression, 7.5, 9, 0.25);
    expect(at('dim_rad_shoulder_R')).toBeCloseTo(0.625, 3);
    expect(at('dim_rad_hip_R')).toBeCloseTo(0.625, 3);
    expect(at('dim_rad_waist_R')).toBeCloseTo(0.684, 3);
    // waist reach (the pinch's depth from the side) = hw - (waist centre x - waist radius)
    expect(3.5 - (at('dim_waist_x_R') - at('dim_rad_waist_R'))).toBeCloseTo(0.993, 3);
  });
});

describe('where holds come from', () => {
  it('only with the record, and only for a template that declares them: the seed map itself is unchanged', () => {
    const rec = normalizeFrameRecord({ templateId: 'template_1' });
    const prof = frameCutProfile(FRAME_DEFS, rec, { widthIn: 7, heightIn: 9 });
    const ids = (geo) => Object.keys(geo).sort();
    expect(ids(frameSeedGeometry(T1, prof, 7, 9, rec))).toEqual([...T1.seedMap, ...T1.holds].map((e) => e.id).sort());
    expect(ids(frameSeedGeometry(T1, prof, 7, 9))).toEqual(T1.seedMap.map((e) => e.id).sort()); // no record: no holds
    const rec2 = normalizeFrameRecord({ templateId: 'template_2' }); // declares none (yet)
    const geo2 = frameSeedGeometry(tplOf('template_2'), frameCutProfile(FRAME_DEFS, rec2, { widthIn: 7, heightIn: 9 }), 7, 9, rec2);
    expect(ids(geo2)).toEqual(tplOf('template_2').seedMap.map((e) => e.id).sort());
  });

  it('of all templates, only T1 sends holds: every other one, with its record, sends exactly its own seed map', () => {
    const withHolds = [];
    for (const tpl of FRAME_DEFS.templates) {
      const rec = normalizeFrameRecord({ templateId: tpl.id });
      const prof = frameCutProfile(FRAME_DEFS, rec, { widthIn: 9, heightIn: 12 });
      const geo = frameSeedGeometry(tpl, prof, 9, 12, rec);
      const held = Object.entries(geo).filter(([, s]) => 'expression' in s).map(([k]) => k).sort();
      if (held.length) withHolds.push([tpl.id, held]);
      else expect(Object.keys(geo).sort(), tpl.id).toEqual(Object.keys(frameSeedGeometry(tpl, prof, 9, 12)).sort());
    }
    expect(withHolds).toEqual([['template_1', [...HOLDS].sort()]]);
  });

  it('a value the app clamped at the sent size gets no hold (it stays free, as before), the others still do', () => {
    const rec = normalizeFrameRecord({ templateId: 'template_1', seeds: { cornerRadiusTop: 0.001 } }); // below the arc floor
    const sent = sentAt(rec, 7, 9);
    expect(sent.dim_rad_shoulder_R).toBeUndefined();
    // the chain's height hold is laid through the shoulder radius (shoulderDrop), so it goes with it
    expect(sent.dim_shoulder_y_R).toBeUndefined();
    const kept = HOLDS.filter((h) => !['dim_rad_shoulder_R', 'dim_shoulder_y_R'].includes(h));
    expect(Object.keys(sent).filter((k) => k.startsWith('dim_')).sort()).toEqual(kept.sort());
    // ... and every hold still sent is exactly the seeded shape at the sent size
    const app = appLays(rec, 7, 9);
    for (const id of kept) expect(Math.abs(fusionValue(sent[id].expression, 7, 9, 0.25) - app[id]), id).toBeLessThan(1e-9);
  });
});
