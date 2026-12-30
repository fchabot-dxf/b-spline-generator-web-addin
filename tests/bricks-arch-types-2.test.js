/**
 * Fred 2026-12-28 (arch types round 2: "build alternating and banded arches plus a bead arch, all of them actually"): the
 * variants of C Arch head -- the same jambs, plain-quoin springers, keystone and side course; only the rows over the head
 * change. Each is an ARCH_SPECS entry whose ladder rungs DECLARE their rows (arch-surround.js rungRows), a FRAME_PRESETS id
 * and its own picker tile:
 *   E arch_alt      hood + one full-depth ring, its voussoirs stone and brick in turn from the keystone (spec.voussoirs)
 *   F arch_gauged   one deep ring of thin voussoirs (tileFactor 0.6), raised; a slim keystone; the fan rule declared OFF
 *                   (Fred 2026-12-28: its re-cut wedges "are ugly") -- every board lays the voussoirs as cut
 *   G arch_banded   rowlock ring + raised header course + rowlock ring, the keystone through all three
 *   H arch_stepped  long (raised) and short voussoirs in turn, a flush step block over each short one
 * Real app shapes: the frame contour of template_2 (the bottle) at 4x6 and 9x12, laid by generateBricks as the app lays it.
 */
import { describe, it, expect, vi } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { ARCH_SPECS, CORNER_FAN_RULES, rungRows, layArch } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/arch-surround.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { FRAME_PRESETS, FRAME_PICKER, framePickOf, brickSetById, scaledSet, RELIEF_LEVELS, BAND_MOTIFS, TOP_PROFILES } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { brickRoleOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/colour-roles.js';
import { signedArea, polygonIntersection, pointInPolygon, dedupePolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { polygonsOverlap, buildRibbonPrimitives, frameArchOf } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const RED = brickSetById(1);
const TYPES = ['arch_alt', 'arch_gauged', 'arch_banded', 'arch_stepped', 'arch_bead'];
const rectPoly = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const tplPrims = (id, W, H) => buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord({ templateId: id }), board: { widthIn: W, heightIn: H } }, 0, 0).primitives);
const centroid = (poly) => ({ x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length });
const area = (poly) => Math.abs(signedArea(poly));
const lay = (preset, W, H, size = 1) => generateBricks({ boardOutline: rectPoly(0, 0, W, H), set: RED, scale: size / 0.75, seed: 3,
  frame: { primitives: tplPrims('template_2', W, H), bands: [...FRAME_PRESETS[preset]] }, arch: { spec: FRAME_PRESETS[preset].arch } });
/** distance from p to the closed polyline Q */
const distTo = (p, Q) => {
  let best = Infinity;
  for (let i = 0; i < Q.length; i++) {
    const a = Q[i], b = Q[(i + 1) % Q.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    best = Math.min(best, Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y));
  }
  return best;
};
/** the arclength along closed polyline Q of the point nearest p */
const paramOn = (p, Q) => {
  let best = Infinity, s = 0, acc = 0;
  for (let i = 0; i < Q.length; i++) {
    const a = Q[i], b = Q[(i + 1) % Q.length], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1e-12;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (l * l)));
    const d = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
    if (d < best) { best = d; s = acc + t * l; }
    acc += l;
  }
  return { s, per: acc };
};
/** a head run's pieces of `parts` in order out from the keystone (the run's own id prefix), by the arclength of their
 *  centres along the arch's outer edge (the frame's inner edge) from the keystone's */
const runFromKeystone = (res, run, parts) => {
  const edge = res.archRegion[0].outer, k = paramOn(centroid(res.archBricks.find((b) => b.part === 'keystone').polygon), edge);
  // a cut short voussoir (H) is placed by its whole footprint: the short piece and its step block(s)
  const whole = (b) => (b.id.endsWith('~s') ? res.archBricks.filter((o) => o.id.startsWith(b.id.slice(0, -2) + '~')).flatMap((o) => o.polygon) : b.polygon);
  return res.archBricks.filter((b) => b.id.startsWith(`arch-${run}-`) && parts.includes(b.part))
    .map((b) => { const { s, per } = paramOn(centroid(whole(b)), edge), d = Math.abs(s - k.s); return { b, d: Math.min(d, per - d) }; })
    .sort((u, v) => u.d - v.d).map((x) => x.b);
};
const BOARDS = [[4, 6], [9, 12]];
/** neighbours: two pieces facing each other across a joint */
const segD = (v, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((v.x - a.x) * dx + (v.y - a.y) * dy) / l2)); return Math.hypot(a.x + dx * t - v.x, a.y + dy * t - v.y); };
const faces = (p, q, J) => {
  // a shared JOINT along the run: the vertices of p near q's outline span more than six joints -- not two pieces of the
  // two legs touching across a mitre's diagonal (MEASURED 9x12 H: a cut short's 0.19 in chamfer on the diagonal faces the
  // other leg's short; a mitre puts both legs' pieces on it, their turns cannot match both ways)
  const nv = p.filter((v) => q.some((a, i) => segD(v, a, q[(i + 1) % q.length]) < 1.5 * J));
  return nv.some((u) => nv.some((v) => Math.hypot(u.x - v.x, u.y - v.y) > 6 * J));
};
/** every pair of neighbouring pieces of one row (of `parts`) in run `run` */
const neighbourPairs = (res, run, parts, J) => {
  const ps = res.archBricks.filter((b) => b.id.startsWith(`arch-${run}-`) && parts.includes(b.part)), out = [];
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    if (ps[i].bandIndex === ps[j].bandIndex && (faces(ps[i].polygon, ps[j].polygon, J) || faces(ps[j].polygon, ps[i].polygon, J))) out.push([ps[i], ps[j]]);
  }
  return out;
};
const J1 = scaledSet(RED, 1 / 0.75).grout.widthIn;

describe('the declaration', () => {
  it.each(TYPES)('%s: a C variant (springer quoin, keystone set, side course as Arch head), no band of its own, best at 1 in, its own tile', (id) => {
    const spec = ARCH_SPECS[id], C = ARCH_SPECS.arch_head;
    for (const k of ['springerQuoin', 'stoneSetId', 'head', 'keystoneRelief']) expect(spec[k], k).toEqual(C[k]);
    expect(spec.ladder.every((r) => Array.isArray(r.rows) && r.rows.length > 0)).toBe(true);
    expect([...FRAME_PRESETS[id]]).toEqual([]);
    expect([FRAME_PRESETS[id].arch, FRAME_PRESETS[id].bestSize]).toEqual([id, 1]);
    expect(frameArchOf({ frameBandPreset: id })).toBe(id);
    const { entry, legacy } = framePickOf(id);
    expect(legacy).toBe(false);
    expect(entry.axes).toEqual([]); // a tile: one look, no option row
    expect(entry.options.map((o) => o.preset)).toEqual([id]);
  });
  it('the tiles follow Arch head in the picker', () => {
    const ids = FRAME_PICKER.map((e) => e.id);
    expect(ids.slice(ids.indexOf('arch_head'), ids.indexOf('arch_head') + 1 + TYPES.length)).toEqual(['arch_head', ...TYPES]);
  });
  it('a rung without declared rows is the hood + rings it always laid (C and the Keystone arch read the same bands)', () => {
    const L = 1.3, H = 0.4;
    expect(rungRows(ARCH_SPECS.arch_head, { hood: true, rings: 2 }, L, H)).toEqual({
      bands: [{ pattern: 'stretcher', widthIn: 0.2, narrowedTo: 0.2, motif: 'raised' }, { pattern: 'soldier', widthIn: 0.65, narrowedTo: 0.65 }, { pattern: 'soldier', widthIn: 0.65, narrowedTo: 0.65 }],
      roles: ['hood', 'ring', 'ring'] });
    expect(rungRows(ARCH_SPECS.arch_banded, ARCH_SPECS.arch_banded.ladder[0], L, H).roles).toEqual(['ring', 'band', 'ring']);
  });
  it('F declares the corner fan rule (Fred 2026-12-28, "Both": widen the whole ring, then round the wall\'s inner corner); no other arch does', () => {
    expect(ARCH_SPECS.arch_gauged.cornerFan).toBe('widenThenRound');
    expect(CORNER_FAN_RULES.widenThenRound).toEqual({ pointIn: 0.002, apexIn: 0.125, maxTipDeg: 30, minTipDeg: 1, minPointDeg: 15, widenStepTf: 0.05, widenMaxTf: 1.5, roundStepIn: 0.005, minEndIn: 0.017 });
    // (F's all-around version is F: the same spec, surround 'all_around' -- arch-surround.js SURROUND_MODES)
    for (const id of Object.keys(ARCH_SPECS)) if (id !== 'arch_gauged' && id !== 'arch_gauged_all') expect(ARCH_SPECS[id].cornerFan, id).toBeUndefined();
    expect(ARCH_SPECS.arch_gauged_all.cornerFan).toBe('widenThenRound');
  });
});

describe.each(TYPES)('%s on template_2', (id) => {
  it.each(BOARDS)('%d x %d at 1 in: lays (keystone, two springers, the head, the side course), 0 overlaps, the wall clear of it', (W, H) => {
    const res = lay(id, W, H);
    expect(res.archFit).toBeUndefined();
    const parts = (p) => res.archBricks.filter((b) => b.part === p);
    expect([parts('keystone').length, parts('springer').length]).toEqual([1, 2]);
    expect(parts('side').length).toBeGreaterThan(4);
    expect(res.archBricks.length - parts('side').length - 3).toBeGreaterThan(10);
    const a = res.archBricks;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) expect(polygonsOverlap(a[i].polygon, a[j].polygon), `${a[i].id} / ${a[j].id}`).toBe(false);
    for (const w of res.bricks) for (const b of a) expect(polygonsOverlap(w.polygon, b.polygon)).toBe(false);
    expect(res.bricks.length).toBeGreaterThan(10);
  });
});

describe('E Alternating voussoirs', () => {
  it.each(BOARDS)('%d x %d: out from the keystone the ring is brick, stone, brick, stone... on both runs; the stones Grey ashlar, raised, stone-coloured', (W, H) => {
    const res = lay('arch_alt', W, H), v = ARCH_SPECS.arch_alt.voussoirs;
    for (const run of [1, 2]) {
      const ring = runFromKeystone(res, run, ['ring', 'voussoirStone']);
      expect(ring.length).toBeGreaterThan(5);
      expect(ring[0].part).toBe('ring'); // brick beside the stone keystone, then stone...
      const pairs = neighbourPairs(res, run, ['ring', 'voussoirStone'], J1);
      expect(pairs.length).toBeGreaterThanOrEqual(ring.length - 2);
      for (const [a, b] of pairs) expect(a.part === b.part, `${a.id} / ${b.id} both ${a.part}`).toBe(false);
    }
    for (const b of res.archBricks.filter((p) => p.part === 'voussoirStone')) {
      expect(b.setId).toBe(v.setId);
      expect(b.relief).toBe('raised');
      expect(b.heightOffset).toBeGreaterThan(RELIEF_LEVELS.raised / 2);
      expect(brickRoleOf(b, 'frame')).toBe('stone');
    }
    for (const b of res.archBricks.filter((p) => p.part === 'ring')) expect(b.setId).toBeUndefined();
  });
});

describe('F Gauged arch', () => {
  it.each(BOARDS)('%d x %d: thin voussoirs (pitch 0.6 x the soldier ring\'s; widened only where they would run to a point), the whole ring raised, the slim keystone', (W, H) => {
    const res = lay('arch_gauged', W, H), C = lay('arch_head', W, H);
    const ring = res.archBricks.filter((b) => b.part === 'ring');
    expect(ring.every((b) => b.relief === 'raised')).toBe(true);
    const key = res.archBricks.find((b) => b.part === 'keystone'), keyC = C.archBricks.find((b) => b.part === 'keystone');
    const width = (q) => Math.max(...q.map((p) => p.x)) - Math.min(...q.map((p) => p.x));
    expect(width(key.polygon)).toBeLessThan(width(keyC.polygon) * 0.8);
    // more voussoirs per inch of run than a plain soldier ring of the same rows (9x12: the declared 0.6); 4x6, widened to 0.9
    // where its slivers would run to a point, still at least as many
    const perRow = (r) => r.archBricks.filter((b) => b.part === 'ring').length / new Set(r.archBricks.filter((b) => b.part === 'ring').map((b) => b.bandIndex)).size;
    if (W === 9) expect(perRow(res)).toBeGreaterThan(perRow(C) * 1.3);
    else expect(perRow(res)).toBeGreaterThanOrEqual(perRow(C));
  });
  // the narrow end of a piece: its two longest edges (a voussoir's joints), how close they come and their angle
  const narrow = (poly) => {
    const q = dedupePolygon(poly, J1 * 0.5), n = q.length;
    const edges = q.map((a, k) => ({ a, b: q[(k + 1) % n] })).map((e) => ({ ...e, len: Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) })).sort((u, v) => v.len - u.len);
    const [e1, e2] = edges;
    const w = Math.min(segD(e1.a, e2.a, e2.b), segD(e1.b, e2.a, e2.b), segD(e2.a, e1.a, e1.b), segD(e2.b, e1.a, e1.b));
    let d = Math.abs(Math.atan2(e1.b.y - e1.a.y, e1.b.x - e1.a.x) - Math.atan2(e2.b.y - e2.a.y, e2.b.x - e2.a.x)) % Math.PI;
    if (d > Math.PI / 2) d = Math.PI - d;
    return { w, ang: (d * 180) / Math.PI };
  };
  const ruleOff = (W, H, size) => generateBricks({ boardOutline: rectPoly(0, 0, W, H), set: RED, scale: size / 0.75, seed: 3,
    frame: { primitives: tplPrims('template_2', W, H), bands: [...FRAME_PRESETS.arch_gauged] }, arch: { spec: { ...ARCH_SPECS.arch_gauged, cornerFan: undefined } } });
  it.each([[4, 6, 1], [9, 12, 1.25], [4, 6, 0.75], [7, 9, 1]])('%d x %d at %d in: no voussoir runs to a point -- each that tapers ends on an edge of at least 0.017 in; 0 overlaps, the wall clear', (W, H, size) => {
    const res = lay('arch_gauged', W, H, size), off = ruleOff(W, H, size);
    const pointed = (r) => r.archBricks.filter((b) => b.part === 'ring').map((b) => narrow(b.polygon)).filter((e) => e.ang >= 1 && e.ang < 30 && e.w < 0.017 - 1e-6);
    expect(pointed(off).length).toBeGreaterThan(1); // as declared (0.6, a sharp corner) the slivers run to a point here
    expect(pointed(res)).toEqual([]);
    const a = res.archBricks;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) expect(polygonsOverlap(a[i].polygon, a[j].polygon), `${a[i].id} / ${a[j].id}`).toBe(false);
    for (const w of res.bricks) for (const b of a) expect(polygonsOverlap(w.polygon, b.polygon)).toBe(false);
  }, HEAVY_TEST_MS);
  it('4x6 at 1 in: the WHOLE ring widened -- fewer, wider voussoirs on every rung row, none running to a point under 15 deg', () => {
    const res = lay('arch_gauged', 4, 6), off = ruleOff(4, 6, 1);
    const ring = (r) => r.archBricks.filter((b) => b.part === 'ring');
    expect(ring(res).length).toBeLessThan(ring(off).length * 0.8);
    // the crown too, far from any corner: the voussoirs beside the keystone are wider than as declared
    const crown = (r) => { const k = centroid(r.archBricks.find((b) => b.part === 'keystone').polygon); return ring(r).filter((b) => Math.abs(centroid(b.polygon).x - k.x) < 0.6 && centroid(b.polygon).y < k.y + 0.6); };
    expect(crown(res).length).toBeLessThan(crown(off).length);
    for (const b of ring(res)) { const e = narrow(b.polygon); if (e.w < 0.002) expect(e.ang, b.id).toBeGreaterThanOrEqual(15); }
  }, HEAVY_TEST_MS);
  it.each([[4, 6, 1], [9, 12, 1.25]])('%d x %d at %d in: the wall\'s inner corner is rounded -- the opening only loses its corners (nothing pokes past its old edges), the wall laid up to the arc', (W, H, size) => {
    const res = lay('arch_gauged', W, H, size), off = ruleOff(W, H, size);
    const lost = area(off.archOpening) - area(res.archOpening);
    expect(lost).toBeGreaterThan(0.002);
    expect(lost).toBeLessThan(0.3);
    // the re-cut ring stops a full joint off the rounded opening, as the ring does everywhere else
    const J = scaledSet(RED, size / 0.75).grout.widthIn;
    for (const b of res.archBricks.filter((x) => x.part === 'ring')) for (const v of b.polygon) expect(distTo(v, res.archOpening), b.id).toBeGreaterThan(J * 0.9);
    const onOrIn = (p, Q) => pointInPolygon(p.x, p.y, Q) || distTo(p, Q) < 1e-6;
    for (const p of res.archOpening) expect(onOrIn(p, off.archOpening)).toBe(true);
    // the old corners are gone: two vertices of the old opening (one a side) lie outside the new one
    const gone = off.archOpening.filter((p) => !onOrIn(p, res.archOpening));
    expect(gone.length).toBeGreaterThanOrEqual(2);
    expect(new Set(gone.map((p) => p.x < W / 2)).size).toBe(2);
    // the wall reaches the arc: a wall brick within two joints of each rounded corner's old vertex region
    for (const p of gone) expect(Math.min(...res.bricks.map((w) => distTo(p, w.polygon)))).toBeLessThan(0.5);
  }, HEAVY_TEST_MS);
  it.each([['template_1', 4, 6], ['template_4', 7, 9], ['template_10', 7, 9], ['template_12', 7, 9]])('%s %d x %d at 1 in (the fit sweep four): the re-cut ring keeps a joint between every two pieces, none crossing', (tpl, W, H) => {
    const r = layArch('arch_gauged', tplPrims(tpl, W, H), [], { set: RED, scale: 1 / 0.75, seed: 3 });
    expect(r && r.fit).toBeFalsy();
    const a = r.pieces;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) expect(polygonsOverlap(a[i].polygon, a[j].polygon), `${a[i].id} / ${a[j].id}`).toBe(false);
  }, HEAVY_TEST_MS);
  it('9x12 at 1 in: nothing runs to a point, so F lays byte for byte as without the rule (no widening, no rounding)', () => {
    expect(JSON.stringify(lay('arch_gauged', 9, 12))).toBe(JSON.stringify(ruleOff(9, 12, 1)));
  }, HEAVY_TEST_MS);
});

describe('G Banded double ring', () => {
  it.each(BOARDS)('%d x %d: a raised header course runs between the two rings, the whole way round the head', (W, H) => {
    const res = lay('arch_banded', W, H);
    expect(res.archStep).toBeLessThan(3); // a rung with the course
    const outer = res.archRegion ? res.archRegion[0].outer : null;
    const edge = outer || res.interiorOutline;
    const band = res.archBricks.filter((b) => b.part === 'band'), ring = res.archBricks.filter((b) => b.part === 'ring');
    expect(band.length).toBeGreaterThan(6);
    for (const b of band) { expect(b.relief).toBe('raised'); expect(b.heightOffset).toBeGreaterThan(RELIEF_LEVELS.raised / 2); }
    // three rows by depth: the ring pieces either side of the course, the course pieces between them
    const rows = [...new Set([...band, ...ring].map((b) => b.bandIndex))].sort((a, z) => a - z);
    expect(rows).toHaveLength(3);
    expect(new Set(band.map((b) => b.bandIndex))).toEqual(new Set([rows[1]]));
    const depth = (b) => distTo(centroid(b.polygon), edge);
    const mean = (xs) => xs.reduce((a, v) => a + v, 0) / xs.length;
    const [d0, d1, d2] = rows.map((r) => mean([...band, ...ring].filter((b) => b.bandIndex === r).map(depth)));
    expect(d0).toBeLessThan(d1);
    expect(d1).toBeLessThan(d2);
    // both runs carry the course
    expect(band.some((b) => b.id.startsWith('arch-1-')) && band.some((b) => b.id.startsWith('arch-2-'))).toBe(true);
  });
});

describe('H Stepped voussoirs', () => {
  it.each(BOARDS)('%d x %d: long (raised) and short voussoirs in turn out from the keystone, a flush step block outside each cut short one', (W, H) => {
    const res = lay('arch_stepped', W, H), edge = res.interiorOutline;
    const steps = res.archBricks.filter((b) => b.part === 'step');
    expect(steps.length).toBeGreaterThan(6);
    for (const run of [1, 2]) {
      const ring = runFromKeystone(res, run, ['voussoirLong', 'voussoirShort']);
      expect(ring.length).toBeGreaterThan(5);
      expect(ring[0].part).toBe('voussoirShort'); // short beside the keystone, then long...
      const pairs = neighbourPairs(res, run, ['voussoirLong', 'voussoirShort'], J1);
      expect(pairs.length).toBeGreaterThanOrEqual(ring.length / 2);
      for (const [a, b] of pairs) expect(a.part === b.part, `${a.id} / ${b.id} both ${a.part}`).toBe(false);
    }
    for (const b of res.archBricks.filter((p) => p.part === 'voussoirLong')) expect(b.relief).toBe('raised');
    const shorts = res.archBricks.filter((p) => p.part === 'voussoirShort');
    for (const st of steps) {
      expect(st.relief).toBeUndefined(); // flush
      const sh = shorts.find((p) => p.id === st.id.replace(/~t\d+$/, '~s'));
      expect(sh, st.id).toBeTruthy();
      // the step lies OUTSIDE its short voussoir (nearer the frame), a joint between them
      expect(distTo(centroid(st.polygon), edge)).toBeLessThan(distTo(centroid(sh.polygon), edge));
      expect(polygonsOverlap(st.polygon, sh.polygon)).toBe(false);
      expect(area(polygonIntersection(st.polygon, sh.polygon))).toBeLessThan(1e-6);
    }
  });
});

describe('Bead arch', () => {
  it('declared: every rung is a bead course (one stretcher row of the bullnose motif, BAND_MOTIFS.bullnose) outside the rings', () => {
    expect(BAND_MOTIFS.bullnose.top).toBe('bullnose');
    expect(TOP_PROFILES.bullnose.section).toBe('round');
    for (const rung of ARCH_SPECS.arch_bead.ladder) {
      const [bead, ...rest] = rung.rows;
      expect([bead.pattern, bead.role, bead.motif]).toEqual(['stretcher', 'bead', 'bullnose']);
      expect(rest.length).toBeGreaterThan(0);
      for (const r of rest) expect([r.pattern, r.role, r.motif]).toEqual(['soldier', 'ring', undefined]);
    }
    expect(framePickOf('arch_bead').entry.label).toBe('Bead arch');
  });
  it.each(BOARDS)('%d x %d: a bullnose course runs the whole extrados, outside the rings -- every piece raised with a half-round top along the course', (W, H) => {
    const res = lay('arch_bead', W, H), edge = res.interiorOutline;
    const bead = res.archBricks.filter((b) => b.part === 'bead'), ring = res.archBricks.filter((b) => b.part === 'ring');
    expect(bead.length).toBeGreaterThan(6);
    for (const b of bead) {
      expect(b.relief, b.id).toBe('raised');
      expect(b.top && b.top.profile, b.id).toBe('bullnose');
      expect(b.top.axis.a, b.id).toBeGreaterThan(0.03);
      expect(b.top.axis.b, b.id).toBeCloseTo(b.top.axis.a, 6); // the round centred on the course
    }
    // on both sides of the keystone, and nearer the frame than any ring piece
    const kx = centroid(res.archBricks.find((b) => b.part === 'keystone').polygon).x;
    expect(bead.filter((b) => centroid(b.polygon).x < kx).length).toBeGreaterThanOrEqual(3);
    expect(bead.filter((b) => centroid(b.polygon).x > kx).length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...bead.map((b) => distTo(centroid(b.polygon), edge)))).toBeLessThan(Math.min(...ring.map((b) => distTo(centroid(b.polygon), edge))));
  });
});

describe('scaled sizes: each type ladders down instead of failing where C lays', () => {
  it.each([0.75, 1.25])('template_2 4x6 and 9x12 at %d in', (size) => {
    for (const [W, H] of BOARDS) {
      const c = lay('arch_head', W, H, size);
      if (c.archFit) continue;
      for (const id of ['arch_alt', 'arch_gauged', 'arch_banded', 'arch_bead']) expect(lay(id, W, H, size).archFit, `${id} ${W}x${H}`).toBeUndefined();
    }
    expect(scaledSet(RED, size / 0.75).brickLengthIn).toBeGreaterThan(0);
  });
});
