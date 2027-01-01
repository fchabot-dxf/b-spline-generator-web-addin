/**
 * Corner stones at full size (Fred 2027-01-01: "C'est à moi d'être vigilant"): a corner stone is laid at the size set on every
 * square corner of the frame -- never skipped, never shrunk -- it wins over what lies under it, the frame outline trims it,
 * and two stones that overlap are split by one straight joint ("make a joint connecting the intersections").
 * The cases are the nine boards of the before / after sheet, laid through the app's own path (DEFAULT.brickSettings ->
 * frameBandsOf -> brickLayInput -> generateBricks). Before the change the engine skipped a stone whose side was shorter
 * than stone + joint + a run (primitive-ribbon.js buildBlockJoint), and two of its own stones could overlap.
 */
import { describe, it, expect } from 'vitest';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { scaledSet } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { pointInPolygon, polygonIntersection } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import * as ribbon from '../bspline-frame-builder/b-spline-gen/html/core/bricks/primitive-ribbon.js';
import { elementSettings, resolvedSetFor, scaleFor } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { layBoard, boardPrimitives } from './brick-legacy-board-helpers.js';
import { tess } from './bare-ground.js';
import { bboxOf, boxesMeet } from './helpers/polygon-overlap.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const q = (type, size) => ({ type, ...(size ? { size } : {}) });

// The sheet's cases. `stone` = the stone's side as set (in), `corners` = the frame's square corners, `jointed` = how many
// of them hold a stone split against its neighbour (a pair of stones that overlap at full size).
// (frame-fan-merge: case 2 names its preset's own 0.5 in, the sheet's board -- general-size lays a board with no size of its
// own at the board's one default, the Wall's 1 1/4 in, where the one soldier band and so its stone are deeper)
const CASES = [
  { n: 1, tpl: 'template_5', W: 9, H: 12, preset: 'florentine_architrave', size: 0.375, quoin: q('plain', 4), stone: 2.3, corners: 4, jointed: 0 },
  { n: 2, tpl: 'template_2', W: 3, H: 4, preset: 'plain_soldier_1_quoin', size: 0.5, stone: 0.625, corners: 4, jointed: 0 },
  { n: 3, tpl: 'template_2', W: 4.5, H: 6.5, preset: 'three_band', size: 0.5, quoin: q('long_short'), stone: 1.5, corners: 4, jointed: 2 },
  { n: 4, tpl: 'template_18', W: 4.5, H: 6.5, preset: 'three_band_quoin', size: 0.5, stone: 1.1, corners: 2, jointed: 0 },
  { n: 5, tpl: 'template_11', W: 3, H: 4, preset: 'three_band_quoin', size: null, stone: 1.1, corners: 3, jointed: 0 },
  { n: 6, tpl: 'template_6', W: 3, H: 4, preset: 'plain_soldier_2', size: null, quoin: q('raised'), stone: 0.875, corners: 6, jointed: 2 },
  { n: 7, tpl: 'template_13', W: 4.5, H: 6.5, preset: 'three_band_quoin', size: 0.5, stone: 1.1, corners: 4, jointed: 2 },
  { n: 8, tpl: 'template_2', W: 4, H: 6, preset: 'english_frame', size: null, quoin: q('long_short'), stone: 1.0, corners: 4, jointed: 0 },
  { n: 9, tpl: 'template_15', W: 4.5, H: 6.5, preset: 'soldier_stretcher_quoin', size: null, stone: 1.1, corners: 2, jointed: 2 },
];
const title = (c) => `case ${c.n}: ${c.tpl} ${c.W}x${c.H} ${c.preset}${c.quoin ? ` + ${c.quoin.type}` : ''}`;

const settingsOf = (c) => {
  const s = clone(DEFAULT.brickSettings);
  s.frameBandPreset = c.preset;
  s.brickSizeIn = c.size; // the board's one Brick size (general-size); null = its default
  if (c.quoin) s.frameQuoin = c.quoin;
  s.frameOffset = { on: true, distance: 0 };
  return s;
};
const jointOf = (s) => { const fs = elementSettings(s, 'frame'); return scaledSet(resolvedSetFor(fs), scaleFor(fs)).grout.widthIn; };

const area = (P) => { let a = 0; for (let i = 0; i < (P || []).length; i++) { const p = P[i], n = P[(i + 1) % P.length]; a += p.x * n.y - n.x * p.y; } return Math.abs(a) / 2; };
const segDist = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
const edgeDist = (p, P) => Math.min(...P.map((a, i) => segDist(p, a, P[(i + 1) % P.length])));
// two polygons that do not overlap: the closest approach is vertex to edge
const polyDist = (A, B) => Math.min(...A.map((p) => edgeDist(p, B)), ...B.map((p) => edgeDist(p, A)));
const minAngleDeg = (P) => {
  let best = 180;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], ux = a.x - p.x, uy = a.y - p.y, vx = b.x - p.x, vy = b.y - p.y, lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (lu < 0.02 || lv < 0.02) continue;
    best = Math.min(best, (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)))) * 180) / Math.PI);
  }
  return best;
};

/** The lay of one case and the piece standing on each square corner of its outline: { r, J, outline, corners: [{ k, C, piece, u, v }] }
 *  (u, v = how far the piece reaches from the corner along each of the corner's two sides). */
const laid = new Map();
function layOf(c) {
  if (laid.has(c.n)) return laid.get(c.n);
  const s = settingsOf(c), r = layBoard(s, { templateId: c.tpl, W: c.W, H: c.H }), P = boardPrimitives(c.tpl, c.W, c.H), outline = tess(P), corners = [];
  for (let k = 0; k < P.length; k++) {
    const a = P[(k + P.length - 1) % P.length], b = P[k];
    if (a.type !== 'line' || b.type !== 'line') continue;
    const la = Math.hypot(a.p1.x - a.p0.x, a.p1.y - a.p0.y), lb = Math.hypot(b.p1.x - b.p0.x, b.p1.y - b.p0.y);
    const u = { x: (a.p0.x - a.p1.x) / la, y: (a.p0.y - a.p1.y) / la }, v = { x: (b.p1.x - b.p0.x) / lb, y: (b.p1.y - b.p0.y) / lb };
    if (Math.abs(u.x * v.x + u.y * v.y) > 0.2) continue; // a square corner (template_13's top two lean a few degrees)
    const C = b.p0, t = { x: C.x + 0.06 * (u.x + v.x), y: C.y + 0.06 * (u.y + v.y) };
    if (!pointInPolygon(t.x, t.y, outline)) continue; // an inside corner: no stone stands there
    const piece = r.frameBricks.find((f) => pointInPolygon(t.x, t.y, f.polygon)) || null;
    const reach = (d) => (piece ? Math.max(...piece.polygon.map((p) => (p.x - C.x) * d.x + (p.y - C.y) * d.y)) : 0);
    corners.push({ k, C, piece, u: reach(u), v: reach(v) });
  }
  const out = { r, J: jointOf(s), outline, corners };
  laid.set(c.n, out);
  return out;
}

describe('corner stones are laid at the size set', () => {
  it('the rule is declared once', () => {
    expect(ribbon.CORNER_STONE_RULES).toMatchObject({ fit: 'full', meet: 'crossings' });
    expect(Object.isFrozen(ribbon.CORNER_STONE_RULES)).toBe(true);
  });

  it.each(CASES.map((c) => [title(c), c]))('%s: every square corner holds its stone, none shrunk', (_t, c) => {
    const { corners } = layOf(c);
    expect(corners.length).toBe(c.corners);
    const rows = corners.map((x) => ({ k: x.k, long: +Math.max(x.u, x.v).toFixed(3), short: +Math.min(x.u, x.v).toFixed(3) }));
    // the stone's long reach is the size set on every corner; its short reach too, but for a stone split against its neighbour
    for (const row of rows) expect(row.long, `corner ${row.k}`).toBeCloseTo(c.stone, 2);
    const cut = rows.filter((row) => row.short < c.stone - 0.005);
    expect(cut.length, JSON.stringify(rows)).toBe(c.jointed);
    for (const row of cut) expect(row.short, `corner ${row.k}`).toBeGreaterThan(0.3 * c.stone);
  });
});

describe('two corner stones that overlap meet at one joint', () => {
  const PAIRS = CASES.filter((c) => c.jointed);

  it.each(PAIRS.map((c) => [title(c), c]))('%s: no overlap, and the gap is the joint', (_t, c) => {
    const { corners, J } = layOf(c), cut = corners.filter((x) => x.piece && Math.min(x.u, x.v) < c.stone - 0.005);
    expect(cut.length).toBe(2);
    const [A, B] = cut.map((x) => x.piece.polygon);
    expect(area(polygonIntersection(A, B))).toBeLessThan(1e-4);
    expect(polyDist(A, B)).toBeGreaterThan(J - 0.004);
    expect(polyDist(A, B)).toBeLessThan(J + 0.004);
    // one straight joint: each stone shows a face square to the line between the two corners, J/2 from the middle
    const [Ca, Cb] = cut.map((x) => x.C), L = Math.hypot(Cb.x - Ca.x, Cb.y - Ca.y), d = { x: (Cb.x - Ca.x) / L, y: (Cb.y - Ca.y) / L };
    const along = (p) => (p.x - Ca.x) * d.x + (p.y - Ca.y) * d.y;
    const faceA = Math.max(...A.map(along)), faceB = Math.min(...B.map(along));
    expect(faceB - faceA).toBeCloseTo(J, 2);
    expect((faceA + faceB) / 2).toBeCloseTo(L / 2, 2); // the crossings of two equal stones lie on the middle line
    expect(A.filter((p) => Math.abs(along(p) - faceA) < 0.004).length).toBeGreaterThanOrEqual(2);
    expect(B.filter((p) => Math.abs(along(p) - faceB) < 0.004).length).toBeGreaterThanOrEqual(2);
    // the two of them still cover the ground of both full-size stones between the corners
    expect(faceA).toBeGreaterThan(0.3 * c.stone);
  });
});

describe('a corner stone wins over what is under it, and the outline trims it', () => {
  it.each(CASES.map((c) => [title(c), c]))('%s: no piece left under a stone, no stone past the outline', (_t, c) => {
    const { r, J, outline, corners } = layOf(c), stones = corners.filter((x) => x.piece).map((x) => x.piece);
    expect(stones.length).toBe(c.corners);
    const under = [];
    for (const st of stones) {
      const box = bboxOf(st.polygon);
      for (const b of [...r.frameBricks, ...r.bricks]) {
        if (b === st || !boxesMeet(box, bboxOf(b.polygon))) continue;
        const ov = area(polygonIntersection(st.polygon, b.polygon));
        if (ov > 1e-4) under.push(`${st.id} x ${b.id}: ${ov.toFixed(4)}`);
      }
    }
    expect(under).toEqual([]);
    const tol = Math.max(J, 0.02), out = [];
    for (const st of stones) for (const p of st.polygon) if (!pointInPolygon(p.x, p.y, outline) && edgeDist(p, outline) > tol) out.push(st.id);
    expect(out).toEqual([]);
  });
});

describe('template_18 4.5x6.5, three bands with corner stones at 0.5 in (Fred: "this is a real problem though")', () => {
  const c = CASES[3];
  const REACH = 2 * c.stone; // "beside the corner": within two stone sides of the corner point, the stone's own ground included
  const beside = () => {
    const { r, corners } = layOf(c), stones = corners.filter((x) => x.piece).map((x) => x.piece);
    return { r, stones, near: r.frameBricks.filter((b) => !stones.includes(b) && corners.some((x) => edgeDist(x.C, b.polygon) < REACH)) };
  };

  it('no fan of needles beside a corner stone', () => {
    const { near } = beside();
    expect(near.length).toBeGreaterThan(0);
    expect(near.filter((b) => b.fan).map((b) => b.id)).toEqual([]);
    expect(near.filter((b) => minAngleDeg(b.polygon) < 25).map((b) => `${b.id}: ${minAngleDeg(b.polygon).toFixed(1)} deg`)).toEqual([]);
  });

  it('the right corner is laid the way the left is (Fred: "other side is fine")', () => {
    const { near } = beside(), mid = c.W / 2;
    const side = (keep) => near.filter((b) => keep(b.polygon.reduce((s, p) => s + p.x, 0) / b.polygon.length));
    const left = side((x) => x < mid), right = side((x) => x > mid);
    // the same construction on both sides: the rows' own remainder (one narrow piece where a row ends) may fall on either side
    expect(Math.abs(right.length - left.length)).toBeLessThanOrEqual(1);
    const areas = (list) => list.map((b) => +area(b.polygon).toFixed(2)).sort((a, b) => a - b);
    expect(areas(right).reduce((s, a) => s + a, 0)).toBeCloseTo(areas(left).reduce((s, a) => s + a, 0), 1);
  });

  it('no two frame pieces overlap (the two inner curved blocks overlapped mid-board)', () => {
    const { r } = layOf(c), F = r.frameBricks, bad = [];
    const boxes = F.map((b) => bboxOf(b.polygon));
    for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) {
      if (!boxesMeet(boxes[i], boxes[j])) continue;
      const ov = area(polygonIntersection(F[i].polygon, F[j].polygon));
      if (ov > 1e-3) bad.push(`${F[i].id} x ${F[j].id}: ${ov.toFixed(3)}`);
    }
    expect(bad).toEqual([]);
  });
});
