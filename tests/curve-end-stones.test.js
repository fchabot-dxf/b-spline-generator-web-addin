/**
 * curve-end-stones (Fred 2026-12-30, on template_11: "a stone where the side flows into the curve"): the Corners pick's
 * "Stones at curve ends" (quoin-types.js QUOIN_PARAMS.curveEnds) lays the all-around waist springer at every curve end of a
 * brick frame, through the ONE stone mechanism both lays share (core/bricks/stone-slabs.js): 1.2 x the arch keystone along
 * the band, the bands' full depth, fitted among the corner and chain stones (fitStones: a whole brick between two, else one
 * stone). Measured on REAL lays (synthetic boards, never the owner's file). Fails on quoin-layout 22bed4a1: no stone-slabs
 * module, no curveEnds parameter, no curve-end stone laid, the Corners row of a named type shows only Corner size.
 * Off (absent, every saved board) = the lay exactly as before: base digests pinned from 22bed4a1.
 */
import { describe, it, expect } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { pascalLike, layBoard, layDigest, boardPrimitives } from './brick-legacy-board-helpers.js';
import { contourJoints, CURVE_END_STONE_IN, WAIST_STONE, KEYSTONE_HALF_IN, STONE_FIT } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/stone-slabs.js';
import { SURROUND_MODES, ARCH_SPECS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/arch-surround.js';
import { QUOIN_PARAMS, quoinParamsOf, quoinLayOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { polygonIntersection, signedArea } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';

const W = 9, H = 12, T = 'template_11';
const board = (preset, quoin) => {
  const p = { brickSettings: pascalLike({ frameBandPreset: preset, frameBandPatterns: [], pattern: 'none', reliefIn: 0.125, setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
    sizeByElement: { wall: 0.75, frame: FRAME_PRESETS[preset].bestSize || 1.25, brush: 0.75 }, frameQuoin: quoin }) };
  runMigrations(p);
  return p.brickSettings;
};
const layOf = (preset, quoin, templateId = T) => layBoard(board(preset, quoin), { templateId, W, H });
const frameOf = (r) => [...r.frameBricks, ...(r.archBricks || [])];
const LS = (on) => ({ type: 'long_short', size: 1.5, ...(on ? { curveEnds: 'on' } : {}) });
const PRESETS = ['florentine_architrave', 'three_band', 'dentil_cornice'];
const SLIVER_IN = 0.1;
const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const width = (P) => Math.min(...P.map((a, i) => { const b = P[(i + 1) % P.length], L = Math.hypot(b.x - a.x, b.y - a.y); return L < 1e-6 ? Infinity : Math.max(...P.map((v) => Math.abs(cross(a, b, v)) / L)); }));
const segDist = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)); return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y); };
const polyDist = (A, B) => Math.min(...[[A, B], [B, A]].flatMap(([P, Q]) => P.map((p) => Math.min(...Q.map((a, i) => segDist(p, a, Q[(i + 1) % Q.length]))))));
const overlap = (A, B) => { const x = polygonIntersection(A, B); return x.length >= 3 ? Math.abs(signedArea(x)) : 0; };
const cy = (P) => P.reduce((s, p) => s + p.y, 0) / P.length;
const cornerStones = (frame) => frame.filter((b) => b.quoinPart === 'stone' && !b.quoinChain && !b.curveEnd);

describe('one declared rule: the shared stone module', () => {
  it('template_11 has 4 curve ends (a straight flowing into a curve), the joins Fred circled', () => {
    const ends = contourJoints(boardPrimitives(T, W, H)).filter((j) => j.kind === 'curveEnd');
    expect(ends).toHaveLength(4);
    expect(ends.map((j) => j.p.y.toFixed(2)).sort()).toEqual(['5.63', '5.63', '9.65', '9.65']);
  });
  it('the curve-end stone is the all-around waist stone: 1.2 x the arch keystone, the same fit', () => {
    expect(SURROUND_MODES.all_around.waistAlong).toBe(WAIST_STONE);
    expect(ARCH_SPECS.arch_head.keystoneHalfIn).toBe(KEYSTONE_HALF_IN);
    expect(CURVE_END_STONE_IN).toBeCloseTo(1.2 * 2 * 0.32, 9);
    expect([SURROUND_MODES.all_around.fitL, SURROUND_MODES.all_around.cornerMinL]).toEqual([STONE_FIT.fitL, STONE_FIT.cornerMinL]);
  });
  it('QUOIN_PARAMS.curveEnds: Off / On, shown for a named type too, absent = off', () => {
    expect(QUOIN_PARAMS.curveEnds).toMatchObject({ kind: 'enum', named: true, label: 'Stones at curve ends' });
    expect(QUOIN_PARAMS.curveEnds.values).toEqual(['off', 'on']);
    expect(quoinParamsOf('long_short').curveEnds).toBe('off');
    expect(quoinLayOf(quoinParamsOf('long_short'), 1).curveEnds).toBeUndefined();
    expect(quoinLayOf(quoinParamsOf({ type: 'long_short', curveEnds: 'on' }), 1).curveEnds).toBe(true);
  });
});

describe('template_11 9 x 12, Long & short 1.5 + Stones at curve ends', () => {
  for (const preset of PRESETS) {
    it(`${preset}: a stone at each of the 4 curve ends, the corner stones' relief, none dropped`, () => {
      const frame = frameOf(layOf(preset, LS(true))), ce = frame.filter((b) => b.curveEnd);
      // (curve-end-wider, Fred 2026-12-31 "2 mitred stones": each curve end's stone is two, the straight's and the curve's)
      expect(ce.filter((b) => b.mitreStone === 'straight')).toHaveLength(4);
      expect(ce.every((b) => b.mitreStone), 'every curve-end stone mitred').toBe(true);
      const corner = cornerStones(frame)[0];
      for (const b of ce) { expect(b.quoinPart).toBe('stone'); expect(b.relief ?? null).toBe(corner.relief ?? null); }
    });
    it(`${preset}: no curve-end stone overlaps a piece; no new sliver (under ${SLIVER_IN} in)`, () => {
      const on = frameOf(layOf(preset, LS(true))), off = frameOf(layOf(preset, LS(false)));
      for (const c of on.filter((b) => b.curveEnd)) {
        expect(width(c.polygon), c.id).toBeGreaterThanOrEqual(SLIVER_IN);
        for (const b of on) if (b !== c) expect(overlap(c.polygon, b.polygon), `${c.id} x ${b.id}`).toBeLessThanOrEqual(1e-4);
      }
      const thin = (frame) => frame.filter((b) => width(b.polygon) < SLIVER_IN).map((b) => b.id);
      expect(thin(on).filter((id) => !thin(off).includes(id))).toEqual([]);
    });
  }
  // fitStones: no band strip between the curve-end stone and the corner stone -- a whole brick, else the stone runs to a joint
  // off the corner stone (Cornice dentil: was a 0.25 in strip, its outer brick dropped; Three band: the stone overlapped the 1.9
  // in corner stone and was not laid; curve-end-wider, Fred 2026-12-31 "same size as their partner": a fillet pair's straight
  // stone too short for its size with a brick between meets the corner stone at a joint)
  for (const preset of ['three_band', 'dentil_cornice']) {
    it(`${preset}: each lower curve-end stone stands a joint off its corner stone, or a whole brick (no band strip between)`, () => {
      const frame = frameOf(layOf(preset, LS(true))), corners = cornerStones(frame);
      const lower = frame.filter((b) => b.curveEnd && b.mitreStone === 'straight' && cy(b.polygon) > 8); // (curve-end-wider: the pair's straight stone, beside the corner)
      expect(lower).toHaveLength(2);
      for (const c of lower) {
        const k = corners.reduce((m, q) => (polyDist(c.polygon, q.polygon) < polyDist(c.polygon, m.polygon) ? q : m)), gap = polyDist(c.polygon, k.polygon);
        expect(gap, c.id).toBeGreaterThan(0.01);
        // (a joint -- no brick fits there -- or every band piece between them a whole brick: none under half the brick's face)
        const between = frame.filter((b) => !b.curveEnd && b.quoinPart !== 'stone' && polyDist(b.polygon, c.polygon) < 0.1 && polyDist(b.polygon, k.polygon) < gap + 0.1);
        if (gap >= 0.1) { expect(between.length, c.id).toBeGreaterThan(0); for (const b of between) expect(width(b.polygon), `${c.id} ${b.id}`).toBeGreaterThanOrEqual(SLIVER_IN); }
      }
    });
  }
  // (curve-end-wider: the pair's straight stone, about the depth past its mitre, takes the bottom arms' room -- their chain
  // stones give way to it, never lapped; the top corner, no curve end near, keeps its 2)
  it('florentine_architrave: the chain stops a joint before a curve-end stone (the shoulder corners give way to the pair)', () => {
    const arms = (frame) => { const n = new Map(); for (const b of frame) if (b.quoinChain) { const k = `${b.quoinChain.corner}${b.quoinChain.arm}`; n.set(k, (n.get(k) || 0) + 1); } return n; };
    const on = frameOf(layOf('florentine_architrave', LS(true))), off = frameOf(layOf('florentine_architrave', LS(false)));
    const chain = on.filter((b) => b.quoinChain), ce = on.filter((b) => b.curveEnd);
    expect(chain.length).toBeGreaterThan(0);
    for (const c of ce) for (const k of chain) expect(polyDist(c.polygon, k.polygon), `${c.id} - ${k.id}`).toBeGreaterThan(0.01);
    expect([...arms(off).values()].every((n) => n === 2)).toBe(true);
    expect(Math.max(...arms(on).values())).toBe(2); // the top corner keeps its 2
    expect(arms(on).size).toBeLessThan(arms(off).size); // the two bottom corners' arms: none (the lay before the pair: 1 each)
  });
});

// Off (absent / 'off', every saved board): byte-identical to origin/main's lay (quoin-layout 8459ce41 hole fill included; repinned from main 108bcfa3, first pinned from 652303bf) -- digests from that lay, the
// all-around arches included (their stones moved to stone-slabs.js unchanged; curve-end-wider 2026-12-31 repinned the two
// all-around arches -- their curve ends are always the band rule's two mitred stones, Corners' curve ends or not; Fred: saved
// boards may change). accent-lift-only (Fred 2027-01-01) repinned the 8 boards whose stones or Cornice dentil gaps changed level: every
// stone an accent (Plain / None stones were flush), the dentil gaps plain (were recessed) -- heights only, outlines measured equal; corner-stones-full-size 2027-01-01 joined the
// needle wedge pairs above the bottom corner stones of three_band long_short / rusticated; frame-fan-merge re-took the lot
const BASE = {
  'dentil_cornice|null': '157/0:be9364b0a343ce4e:97d170e1550eee4a', 'dentil_cornice|"long_short"': '127/0:a1045d39f2a759e2:97d170e1550eee4a',
  'dentil_cornice|"rusticated"': '129/0:bc5a9baf964af765:97d170e1550eee4a', 'dentil_cornice|{"type":"plain","size":1.25,"wrap":"L"}': '136/0:d3975ef9578241c1:97d170e1550eee4a',
  'three_band|null': '107/0:24dd5717246b299a:97d170e1550eee4a', 'three_band|"long_short"': '74/0:ec6a2ef57472e490:97d170e1550eee4a',
  'three_band|"rusticated"': '72/0:eefdd1553148a072:97d170e1550eee4a', 'three_band|{"type":"plain","size":1.25,"wrap":"L"}': '92/0:569922d100cf81eb:97d170e1550eee4a',
  'florentine_architrave|null': '124/0:c13db8375aa63fbd:97d170e1550eee4a', 'florentine_architrave|"long_short"': '97/0:317f173cedae81ae:97d170e1550eee4a',
  'florentine_architrave|"rusticated"': '99/0:f38f9d1f218a627b:97d170e1550eee4a', 'florentine_architrave|{"type":"plain","size":1.25,"wrap":"L"}': '112/0:a0dc8965c4c29341:97d170e1550eee4a',
  'arch_banded_all|null': '111/0:b32959ff125ab262:97d170e1550eee4a', 'arch_banded_all|"long_short"': '111/0:b32959ff125ab262:97d170e1550eee4a',
  'arch_head_all|null': '103/0:a07d7dbdc196c4a3:97d170e1550eee4a', 'arch_head_all|"long_short"': '103/0:a07d7dbdc196c4a3:97d170e1550eee4a',
};
describe('Off = the lay before (template_11 9 x 12)', () => {
  for (const [key, digest] of Object.entries(BASE)) {
    it(key, { timeout: HEAVY_TEST_MS }, () => {
      const [preset, q] = [key.slice(0, key.indexOf('|')), JSON.parse(key.slice(key.indexOf('|') + 1))];
      expect(layDigest(layOf(preset, q))).toBe(digest);
      if (q) { // an explicit 'off' lays the same
        const off = typeof q === 'string' ? { type: q, curveEnds: 'off' } : { ...q, curveEnds: 'off' };
        expect(layDigest(layOf(preset, off))).toBe(digest);
      }
    });
  }
});
