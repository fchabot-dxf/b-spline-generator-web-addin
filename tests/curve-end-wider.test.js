/**
 * curve-end-wider (Fred 2026-12-31, claude 64 10x14: "stone at curve end, can we make stones wider", his red outline): a
 * curve-end stone runs along the band AS FAR AS THE BAND IS DEEP and spans its whole depth (core/bricks/stone-slabs.js
 * CURVE_END_STONE_RULES 'band', DEFAULT core/state.js curveEndStone). A SYNTHETIC board shaped like claude 64 (its saved
 * brickSettings written out below, never the owner's file): template_10, arch_bead_all, Corners pick Rosette with Stones at
 * curve ends on, at 4.5x6.5 (Scale to fit 0.45 from 10x14: the frame's scaled params, frame 0.551, joint 0.00855) and at
 * 10x14 (sizes / 0.45). Laid through the app's own path (runMigrations -> frameBandsOf -> brickLayInput -> generateBricks).
 *  - a NEW board: at every curve end the stone there is about as long along the outer edge as the band is deep there (within
 *    a joint; a stone that had no room for a brick below the corner stone is one stone with it -- longer), reaches the
 *    band's inner edge, laps no other piece, and the arch keeps its rung;
 *  - a SAVED board (no curveEndStone key; MIGRATIONS 'curve-end-wider'): one that lays curve-end stones gets 'legacy' and
 *    lays byte-identically (digests captured on origin/main af068bf4, tests/fixtures/curve-end-wider-pins.json; PIN=1
 *    re-pins), any other gets 'band' (it lays no curve-end stone, so it is unchanged too).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameContourSilhouette } from '../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { buildRibbonPrimitives, frameBandsOf, brickLayInput } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { contourJoints } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/stone-slabs.js';
import { signedArea, pointInPolygon, polygonIntersection } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { layDigest } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/curve-end-wider-pins.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};

/** claude 64's brickSettings as saved at 4.5x6.5 (Scale to fit 0.45 from 10x14), written out. */
const C64 = () => ({
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, grout: {}, groutByElement: { wall: 0.0153, frame: 0.00855, brush: 0.0153 },
  groutPaint: { color: null, paintInsetIn: 0 }, groutPaintByElement: { wall: null, frame: null, brush: null }, reliefIn: 0.115567,
  invert: false, brickTopMode: 'flat', surfaceStyle: 'weathered', surfaceWear: 0.2, largeStones: 0.5, raisedLevelIn: 0.0625,
  raisedMode: 'bricks', elementLevelIn: { wall: 0, frame: 0 }, rusticByElement: { wall: 0, brush: 0 }, accent: { preset: 'none', clicks: [] },
  userPatterns: [], patternParams: {}, wallRotationDeg: 0, wallAreaWidthIn: 0.45, frameBandAccents: [], brushAccent: { preset: 'none', clicks: [] },
  suppression: 0, clumping: 0.3, seed: 677458, frameBandPreset: 'arch_bead_all', frameCorner: null, frameFanCentre: null, pattern: 'none',
  frameBandPatterns: [], orientation: 'stretcher', profile: 'bricks', brushBandPreset: 'stretcher_1',
  stripeStyles: ['red_bricks', 'white_continuous', 'red_continuous'], windowSurround: { preset: 'none' }, heights: [], frameBlocks: [],
  sizeByElement: { wall: 0.3375, frame: 0.55125, brush: 0.3375 }, groutDepthByElement: { wall: 0.05, frame: 0.05, brush: 0.05 },
  groutProfileByElement: { wall: 'recessed', frame: 'recessed', brush: 'recessed' }, lookMode: 'height', uniformBricks: true,
  reliefRule: 'ratio', frameBandRows: [], frameOffset: { on: true, distance: 0.0625 },
  edgeByElement: { frame: 0.01575, wall: 0.01575, brush: 0.01575 }, removals: [], heightModel: 'stand', setShapes: 1, wearIn: 0.008,
  accentLiftIn: 0.011, frameBandRidgeAngle: [], frameOrnamentProfile: null, frameOrnamentRelief: null,
  frameQuoin: { type: 'rosette', curveEnds: 'on' },
});
const S = 0.45;
/** claude 13 (Fred 2026-12-31, "corner stone at curve end are not very good" / "lets keep the blocks but remove the ornement" /
 *  "or make them bigger"): its brickSettings and frame record as saved at 4.5x6.5 (Scale to fit 0.643 from 7x10), written out --
 *  template_2 (Narrow Neck), Arch keystone all around, portal, Corners Square 1.25 + Palmette, curve ends off. */
const C13 = () => ({"setIds":{"wall":1,"frame":1,"brush":1,"raisedBrush":1},"grout":{},"groutByElement":{"wall":0.0218571,"frame":null,"brush":0.0218571},"groutPaint":{"color":null,"paintInsetIn":0},"groutPaintByElement":{"wall":null,"frame":null,"brush":null},"reliefIn":0.11,"invert":false,"brickTopMode":"flat","surfaceStyle":"weathered","surfaceWear":0.25,"largeStones":0.5,"raisedLevelIn":0.0625,"raisedMode":"bricks","elementLevelIn":{"wall":0,"frame":0.0625},"rusticByElement":{"wall":0,"brush":0},"accent":{"preset":"none","clicks":[]},"userPatterns":[],"patternParams":{},"wallRotationDeg":0,"wallAreaWidthIn":0.642857,"frameBandAccents":[],"brushAccent":{"preset":"none","clicks":[]},"suppression":0,"clumping":0.3,"seed":359611,"frameBandPreset":"arch_keystone_all","frameCorner":null,"frameFanCentre":null,"pattern":"stretcher","frameBandPatterns":[],"orientation":"stretcher","profile":"bricks","windowSurround":{"preset":"none"},"heights":[],"frameBlocks":[],"removals":[],"sizeByElement":{"wall":0.482143,"frame":0.6,"brush":0.482143},"groutDepthByElement":{"wall":0.05,"frame":0.01,"brush":0.05},"groutProfileByElement":{"wall":"recessed","frame":"recessed","brush":"recessed"},"lookMode":"height","uniformBricks":true,"reliefRule":"ratio","heightModel":"stand","setShapes":1,"edgeByElement":{"wall":0.0225,"frame":0.0321429,"brush":0.0225},"wearIn":0.01,"frameBottomEdge":false,"frameBandRows":[],"frameBandRidgeAngle":[],"frameOrnamentProfile":null,"frameOrnamentRelief":null,"frameQuoin":{"size":1.25,"shape":"square","longShare":2,"longArm":"alternate","stones":0,"course":1,"alternation":"none","ratio":2,"wrap":"none","curveEnds":"off","relief":"raised","edge":"chamfer","edgeIn":0.04,"face":"motif","motif":"palmette","motifProfile":"beveled","motifRelief":null,"type":"custom"},"frameSills":false});
const C13_RECORD = Object.freeze({"templateId":"template_2","params":{"boundingboxoffset":0.160714,"frame_thickness":0.482143},"seeds":{"skeletonX":0.955198,"neckLength":0.29203,"neckWidth":0.757423,"bodyRadius":0.385855}});
/** The two sizes: 4.5x6.5 as saved (the frame's own params scaled by Scale to fit), 10x14 (sizes and joints / 0.45). */
const SIZES = Object.freeze({
  '4.5x6.5': { W: 4.5, H: 6.5, record: { templateId: 'template_10', params: { boundingboxoffset: 0.1125, frame_thickness: 0.3375 } }, k: 1 },
  '10x14': { W: 10, H: 14, record: { templateId: 'template_10' }, k: 1 / S },
  'claude 13': { W: 4.5, H: 6.5, record: C13_RECORD, k: 1, base: C13 },
});
const C64_SIZES = Object.freeze(['4.5x6.5', '10x14']);
const settingsAt = (size, over = {}) => {
  const b = { ...(SIZES[size].base || C64)(), ...over }, k = SIZES[size].k;
  for (const g of ['sizeByElement', 'groutByElement']) b[g] = Object.fromEntries(Object.entries(b[g]).map(([e, v]) => [e, v == null ? v : v * k]));
  return b;
};
const editorOf = (W, H) => ({ _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] });
const primsOf = (size, off) => {
  const { W, H, record } = SIZES[size];
  return buildRibbonPrimitives(frameContourSilhouette({ defs: FRAME_DEFS, record: normalizeFrameRecord(record), board: { widthIn: W, heightIn: H } }, off, 0).primitives);
};
const lay = (size, settings) => {
  const { W, H } = SIZES[size], primitives = primsOf(size, (settings.frameOffset || {}).distance || 0);
  return { r: generateBricks(brickLayInput(editorOf(W, H), settings, { primitives, bands: frameBandsOf(settings), templateId: 'template_10' })), primitives };
};
/** A board saved before (no curveEndStone key), opened as a load opens it. */
const saved = (size, over) => { const p = { brickSettings: settingsAt(size, over) }; delete p.brickSettings.curveEndStone; runMigrations(p); return p.brickSettings; };
/** A new board: today's DEFAULT for the key, the user's picks for the rest. */
const fresh = (size, over) => ({ ...settingsAt(size, over), curveEndStone: DEFAULT.brickSettings.curveEndStone });

// geometry read off the lay
const sampleLoop = (prims) => prims.flatMap((pr) => {
  if (pr.type === 'line') return [pr.p0];
  const n = 96, out = [];
  for (let i = 0; i < n; i++) { const t = pr.theta1 + ((pr.theta2 - pr.theta1) * i) / n; out.push({ x: pr.cx + pr.r * Math.cos(t), y: pr.cy + pr.r * Math.sin(t) }); }
  return out;
});
const distTo = (q, loop) => {
  let best = Infinity;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
    best = Math.min(best, Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy));
  }
  return best;
};
const area = (poly) => Math.abs(signedArea(poly));
/** Each curve end of the outer edge: the frame piece over it, its length along the outer edge, how deep it reaches, and how
 *  deep the band is there (the deepest corner of the pieces round it: every band piece reaches the inner edge). */
function curveEnds(size, settings) {
  const { r, primitives } = lay(size, settings), J = settings.groutByElement.frame ?? 0.03; // (claude 13: the set's own joint; a tolerance)
  const outer = sampleLoop(primitives), pieces = [...r.frameBricks, ...(r.archBricks || [])];
  const inward = (p) => { const c = { x: SIZES[size].W / 2, y: SIZES[size].H / 2 }, l = Math.hypot(c.x - p.x, c.y - p.y); return { x: (c.x - p.x) / l, y: (c.y - p.y) / l }; };
  const ends = contourJoints(primitives).filter((j) => j.kind === 'curveEnd').map(({ p }) => {
    const n = inward(p), q = { x: p.x + n.x * 4 * J, y: p.y + n.y * 4 * J };
    const piece = pieces.find((b) => pointInPolygon(q.x, q.y, b.polygon));
    const eps = 2 * J + 0.005, on = (v) => distTo(v, outer) <= eps, poly = piece ? piece.polygon : [];
    let along = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if (on(a) && on(b) && on({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) along += Math.hypot(b.x - a.x, b.y - a.y);
    }
    const reach = Math.max(0, ...poly.map((v) => distTo(v, outer))), R = 2 * reach;
    const near = pieces.filter((b) => b !== piece && b.polygon.some((v) => Math.hypot(v.x - p.x, v.y - p.y) <= R));
    return { p, piece, along, reach, depth: Math.max(0, ...near.flatMap((b) => b.polygon.filter((v) => Math.hypot(v.x - p.x, v.y - p.y) <= R).map((v) => distTo(v, outer)))) };
  });
  return { r, J, ends, pieces, outer };
}
/** Bare ground round the curve ends (within 1.5 D of one), in the band's outer `D` (no piece within 1.5 joints in any of 8
 *  directions -- a joint is not bare): its area, and where (rounded to a quarter inch). */
function bareOf(x, size, D, at0) {
  const { W } = SIZES[size], st = W / 400, R = 1.5 * x.J, bb = x.pieces.map((b) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const v of b.polygon) { x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); }
    return { b, x0, y0, x1, y1 };
  });
  const cov = (qx, qy) => bb.some((o) => qx >= o.x0 && qx <= o.x1 && qy >= o.y0 && qy <= o.y1 && pointInPolygon(qx, qy, o.b.polygon));
  const dirs = [...Array(8)].map((_, i) => [Math.cos((i * Math.PI) / 4) * R, Math.sin((i * Math.PI) / 4) * R]);
  let total = 0; const at = {}, seen = new Set();
  for (const c of at0) for (let qy = Math.floor((c.y - 1.5 * D) / st) * st + st / 2; qy < c.y + 1.5 * D; qy += st) for (let qx = Math.floor((c.x - 1.5 * D) / st) * st + st / 2; qx < c.x + 1.5 * D; qx += st) {
    const key = Math.round(qx / st) + ':' + Math.round(qy / st); if (seen.has(key)) continue; seen.add(key);
    if (!pointInPolygon(qx, qy, x.outer) || distTo({ x: qx, y: qy }, x.outer) > D) continue;
    if (cov(qx, qy) || dirs.some(([dx, dy]) => cov(qx + dx, qy + dy))) continue;
    total += st * st; const k = (Math.round(qx * 4) / 4) + ',' + (Math.round(qy * 4) / 4); at[k] = +((at[k] || 0) + st * st).toFixed(4);
  }
  return { total, at };
}
const overlaps = (pieces) => {
  const out = [];
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const a = pieces[i].polygon, b = pieces[j].polygon;
    const lap = polygonIntersection(a, b);
    const s = lap && lap.length >= 3 ? area(lap) : 0;
    if (s > 1e-4) out.push([pieces[i].id, pieces[j].id, +s.toFixed(5)]);
  }
  return out;
};

const CASES = Object.freeze([
  ['arch_bead_all + Rosette, curve ends on', {}],
  ['three_band + Rosette, curve ends on (the Corners pick)', { frameBandPreset: 'three_band' }],
]);
/** + at 4.5x6.5 the same board after board-scale-audit's Scale to fit (brickSettings.presetScale 0.45: the inch stones scaled). */
const casesAt = (size) => (size === '4.5x6.5' ? [...CASES, ...CASES.map(([n, o]) => [n + ', presetScale 0.45', { ...o, presetScale: S }])] : CASES);

describe('curve-end-wider: a NEW board lays a curve-end stone as long as the band is deep', () => {
  for (const size of C64_SIZES) for (const [name, over] of casesAt(size)) {
    it(`claude 64 ${size}: ${name}`, () => {
      const was = curveEnds(size, saved(size, over)), now = curveEnds(size, fresh(size, over));
      expect(now.ends.length).toBe(4);
      for (const e of now.ends) {
        const at = `${size} ${name} @ (${e.p.x.toFixed(2)}, ${e.p.y.toFixed(2)}): along ${e.along.toFixed(3)} reach ${e.reach.toFixed(3)} depth ${e.depth.toFixed(3)} ${e.piece && e.piece.id}`;
        expect(e.piece, at).toBeTruthy();
        // a stone of its own: as long as the band is deep (one joint either way); one with the corner stone: longer
        if (e.piece.part === 'cornerStone' && !e.piece.curveEnd) expect(e.along, at).toBeGreaterThan(e.depth - now.J);
        else expect(Math.abs(e.along - e.depth), at).toBeLessThanOrEqual(now.J + 0.02 * e.depth);
        expect(e.reach, at).toBeGreaterThanOrEqual(e.depth - 2 * now.J); // the band's whole depth
      }
      expect(overlaps(now.pieces)).toEqual([]);
      expect(now.r.archStep || 0).toBe(was.r.archStep || 0);
      // no new bare ground in the band (wider than a joint)
      const D = 0.95 * Math.min(...now.ends.map((e) => e.depth)), pts = now.ends.map((e) => e.p), bareWas = bareOf(was, size, D, pts), bareNow = bareOf(now, size, D, pts);
      if (process.env.BARE) console.log('BARE', size, name, bareWas.total.toFixed(4), JSON.stringify(bareWas.at), '->', bareNow.total.toFixed(4), JSON.stringify(bareNow.at));
      expect(bareNow.total).toBeLessThanOrEqual(bareWas.total + 1e-3 * D * D);
    });
  }
});

describe('curve-end-wider: a NEW board turns every stone motif to face the opening (Fred: "the ornements should face inward")', () => {
  for (const size of C64_SIZES) for (const [name, over] of CASES) {
    it(`claude 64 ${size}: ${name}`, () => {
      const motifs = (s) => { const r = lay(size, s).r; return [...r.frameBricks, ...(r.archBricks || [])].filter((b) => b.quoinLook && b.quoinLook.face === 'motif'); };
      const now = motifs(fresh(size, over)), c = { x: SIZES[size].W / 2, y: SIZES[size].H / 2 };
      expect(now.length).toBeGreaterThanOrEqual(4);
      for (const b of now) {
        const u = b.quoinLook.motifUp, at = `${b.id} ${JSON.stringify(u)}`;
        expect(u, at).toBeTruthy();
        expect(Math.abs(u.x) + Math.abs(u.y), at).toBe(1); // a quarter turn: a board axis
        const m = b.polygon.reduce((a, p) => ({ x: a.x + p.x / b.polygon.length, y: a.y + p.y / b.polygon.length }), { x: 0, y: 0 });
        expect(u.x * (c.x - m.x) + u.y * (c.y - m.y), at).toBeGreaterThan(0); // toward the inside
      }
      // a saved board's motifs stay up the board (no motifUp: height-profile.js QUOIN_MOTIF_UP)
      expect(motifs(saved(size, over)).filter((b) => b.quoinLook.motifUp)).toEqual([]);
    });
  }
});

describe('curve-end-wider: claude 13 -- its small straight-to-curve stones are band-deep blocks, their motifs facing in', () => {
  it('each curve end: a full-depth stone at least as long as the band is deep, a motif facing the opening; nothing laps', () => {
    const was = curveEnds('claude 13', saved('claude 13')), now = curveEnds('claude 13', fresh('claude 13'));
    expect(now.ends.length).toBe(4);
    for (const e of now.ends) {
      const at = `claude 13 @ (${e.p.x.toFixed(2)}, ${e.p.y.toFixed(2)}): along ${e.along.toFixed(3)} reach ${e.reach.toFixed(3)} depth ${e.depth.toFixed(3)} ${e.piece && e.piece.id}`;
      expect(e.piece, at).toBeTruthy();
      expect(e.along, at).toBeGreaterThanOrEqual(e.depth - now.J); // (two curve ends too close for a brick between: one stone, longer)
      expect(e.reach, at).toBeGreaterThanOrEqual(e.depth - 2 * now.J);
      expect(e.piece.quoinLook && e.piece.quoinLook.face, at).toBe('motif'); // a real block: it keeps the motif
    }
    expect(overlaps(now.pieces)).toEqual([]);
    expect(now.r.archStep || 0).toBe(was.r.archStep || 0);
    const c = { x: 2.25, y: 3.25 }, motifs = now.pieces.filter((b) => b.quoinLook && b.quoinLook.face === 'motif');
    for (const b of motifs) {
      const u = b.quoinLook.motifUp, m = b.polygon.reduce((a, p) => ({ x: a.x + p.x / b.polygon.length, y: a.y + p.y / b.polygon.length }), { x: 0, y: 0 });
      expect(u, b.id).toBeTruthy();
      expect(u.x * (c.x - m.x) + u.y * (c.y - m.y), b.id).toBeGreaterThan(0);
      if (b.part === 'cornerStone') expect(u.x, b.id).toBe(0); // corners face on the vertical axis
    }
  });
});

describe("curve-end-wider: a SAVED board keeps its curve-end stones (MIGRATIONS 'curve-end-wider')", () => {
  it('is declared once, after the Corners pick migrations', () => {
    const ids = MIGRATIONS.map((m) => m.id);
    expect(ids.filter((id) => id === 'curve-end-wider')).toHaveLength(1);
    expect(ids.indexOf('curve-end-wider')).toBeGreaterThan(ids.indexOf('quoin-layout'));
  });
  it('a new board takes the band rule; every saved board keeps the legacy one', () => {
    expect(DEFAULT.brickSettings.curveEndStone).toBe('band');
    expect(saved('10x14', {}).curveEndStone).toBe('legacy'); // all-around arch
    expect(saved('10x14', { frameBandPreset: 'three_band' }).curveEndStone).toBe('legacy'); // Corners pick, curve ends on
    expect(saved('10x14', { frameBandPreset: 'three_band', frameQuoin: { type: 'rosette', curveEnds: 'off' } }).curveEndStone).toBe('legacy'); // motif corners
    expect(saved('10x14', { frameBandPreset: 'arch_keystone', frameQuoin: null }).curveEndStone).toBe('legacy');
    const kept = { brickSettings: { ...settingsAt('10x14'), curveEndStone: 'band' } };
    runMigrations(kept);
    expect(kept.brickSettings.curveEndStone).toBe('band'); // a value already there is never rewritten
  });
  const SAVED = Object.freeze([
    ['claude 13 4.5x6.5 (Arch keystone all around, portal, Square + Palmette)', 'claude 13', {}],
    ...C64_SIZES.flatMap((size) => casesAt(size).map(([name, over]) => [`${size} ${name}`, size, over])),
    ['10x14 arch_keystone_all, no Corners pick', '10x14', { frameBandPreset: 'arch_keystone_all', frameQuoin: null }],
    ['10x14 arch_keystone (a head arch), no Corners pick', '10x14', { frameBandPreset: 'arch_keystone', frameQuoin: null }],
    ['4.5x6.5 three_band, curve ends off', '4.5x6.5', { frameBandPreset: 'three_band', frameQuoin: { type: 'rosette', curveEnds: 'off' } }],
  ]);
  for (const [name, size, over] of SAVED) {
    it(`saved ${name}: lays byte-identically`, () => check(`saved ${name}`, layDigest(lay(size, saved(size, over)).r)));
  }
});
