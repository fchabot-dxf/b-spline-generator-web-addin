/**
 * core/bricks/stroke-arcs.js — PORTABLE (see rng.js). Fred 2026-12-27 ("Draw should ... make arced bricks, or small pieces,
 * whichever is easier"): a drawn stroke's simplified polyline as TANGENT-CONTINUOUS line + circular-arc primitives -- the raw
 * format bricksContourBands already lays (`{type:'line',p0,p1}` / `{type:'arc',cx,cy,r,theta1,theta2}`) -- so every bend is
 * laid by the engine's own TRUE arc construction (arc-voussoir.js through primitive-ribbon.js: tapered bricks, radial joints,
 * the same one the frame's arched heads use) instead of a mitre between two short straight runs.
 * MEASURED before (straight segments, a 2-course stroke round a 0.5 in curl, Set 1 at 1.25 in): 19 overlapping brick pairs --
 * the mitre between two runs shorter than the ribbon is wide folds the inner side. Arcs were picked over short pieces
 * because the engine already lays them exactly (no new brick shape), and a curved stroke reads as one curved course.
 *
 *   strokeArcPrimitives(points, { halfWidthIn, courseIn, brickIn }) -> primitives
 *
 * Every interior vertex is filleted with a circle tangent to its two segments:
 *  - its radius is the circle the drawn curve already is there (the tangent length its segments allow: all of an end
 *    segment, half of a shared one), unless that circle strays more than STROKE_ARCS.maxSagIn from the vertex (a deliberate
 *    corner) -- then the tightest radius allowed;
 *  - never under the ribbon's half width + STROKE_ARCS.innerShare of a course (`minRadius`), so the inner course never folds;
 *  - two corners too tight for the segment between them -- it cannot hold both fillets at the radius where the inner edge
 *    keeps STROKE_ARCS.mergeShare of a course (same turn, total turn under STROKE_ARCS.maxMergeTurnRad) -- merge into one
 *    corner at the crossing of their outer segments, then are filleted as one; a corner that cannot hold `minRadius` keeps
 *    the largest radius its segments allow (a drawn curve tighter than `minRadius` stays the curve it is: MEASURED, merging
 *    it at `minRadius` turned a 1 in hairpin's five even corners into one 0.36 in and one 2 in arc, a wedge gap between).
 */
export const STROKE_ARCS = Object.freeze({
  maxSagIn: 0.05, // a fillet may stray this far from the drawn vertex (the stroke's own RDP tolerance, editor-brick-tool.js)
  innerShare: 0.5, // the inner course's edge keeps at least this share of a course height as its radius
  mergeShare: 0.1, // two corners merge only when the inner edge would keep less than this share of a course between them
  maxMergeTurnRad: Math.PI * (170 / 180), // two corners merge only while their turns add up to less than this
  minTurnRad: 1e-4, // a vertex turning less is straight
  minRunShare: 0.5, // a straight shorter than this share of a brick between two arcs is taken into them
  smoothPasses: 2, // a grout cut's path: corner-cutting passes (smoothStrokePath)
});

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const len = (v) => Math.hypot(v.x, v.y);
const unit = (v) => { const l = len(v) || 1; return { x: v.x / l, y: v.y / l }; };
const cross = (a, b) => a.x * b.y - a.y * b.x;
const dot = (a, b) => a.x * b.x + a.y * b.y;
/** the signed turn at vertex i (radians, + = toward the left normal) */
const turnAt = (p, i) => { const a = unit(sub(p[i], p[i - 1])), b = unit(sub(p[i + 1], p[i])); return Math.atan2(cross(a, b), dot(a, b)); };
/** where line (a0 -> a1) meets line (b0 -> b1): { point, ta, tb } along each, or null when parallel */
function crossing(a0, a1, b0, b1) {
  const r = sub(a1, a0), s = sub(b1, b0), d = cross(r, s);
  if (Math.abs(d) < 1e-12) return null;
  const q = sub(b0, a0), ta = cross(q, s) / d, tb = cross(q, r) / d;
  return { point: { x: a0.x + r.x * ta, y: a0.y + r.y * ta }, ta, tb };
}

function cleaned(points) {
  const p = [];
  for (const q of points || []) if (!p.length || len(sub(q, p[p.length - 1])) > 1e-6) p.push({ x: q.x, y: q.y });
  // drop straight-through vertices
  for (let i = p.length - 2; i >= 1; i--) if (Math.abs(turnAt(p, i)) < STROKE_ARCS.minTurnRad) p.splice(i, 1);
  return p;
}

/** the tangent length vertex i may use on each side: all of an end segment, half of a shared one */
const legOf = (p, i) => Math.min(len(sub(p[i], p[i - 1])) * (i === 1 ? 1 : 0.5), len(sub(p[i + 1], p[i])) * (i === p.length - 2 ? 1 : 0.5));

export function strokeArcPrimitives(points, { halfWidthIn = 0, courseIn = 0, brickIn = 0 } = {}) {
  const p = cleaned(points);
  if (p.length < 2) return [];
  const minRadius = halfWidthIn + STROKE_ARCS.innerShare * courseIn;
  const foldRadius = halfWidthIn + STROKE_ARCS.mergeShare * courseIn;
  // merge corners too tight for the segment between them
  for (let guard = 0; guard < 4 * p.length; guard++) {
    let merged = false;
    for (let i = 1; i < p.length - 2; i++) {
      const ti = turnAt(p, i), tj = turnAt(p, i + 1);
      if (Math.sign(ti) !== Math.sign(tj) || Math.abs(ti) + Math.abs(tj) >= STROKE_ARCS.maxMergeTurnRad) continue;
      const need = foldRadius * (Math.tan(Math.abs(ti) / 2) + Math.tan(Math.abs(tj) / 2));
      if (need <= len(sub(p[i + 1], p[i]))) continue;
      const x = crossing(p[i - 1], p[i], p[i + 2], p[i + 1]);
      if (!x || x.ta <= 0 || x.tb <= 0) continue; // the outer segments must meet ahead of both
      p.splice(i, 2, x.point);
      merged = true;
      break;
    }
    if (!merged) break;
  }
  // each corner's tangent length (0: straight)
  const turn = p.map((_, i) => (i > 0 && i < p.length - 1 ? turnAt(p, i) : 0));
  const tan = turn.map((phi, i) => {
    const half = Math.abs(phi) / 2, tanH = Math.tan(half);
    if (Math.abs(phi) < STROKE_ARCS.minTurnRad || !(tanH > 0)) return 0;
    const rAvail = legOf(p, i) / tanH;
    const rSag = STROKE_ARCS.maxSagIn / (1 / Math.cos(half) - 1);
    return (rAvail >= minRadius ? Math.min(rAvail, Math.max(rSag, minRadius)) : rAvail) * tanH;
  });
  // a straight left between two arcs (or an arc and an end) shorter than STROKE_ARCS.minRunShare of a brick would lay a
  // sliver run: the arcs beside it widen to take it (each only as far as its other side allows)
  const minRun = STROKE_ARCS.minRunShare * brickIn;
  const segLen = (k) => len(sub(p[k + 1], p[k]));
  for (let k = 0; k < p.length - 1; k++) {
    const a = k, b = k + 1; // the segment from vertex a to vertex b
    const left = segLen(k) - tan[a] - tan[b];
    if (!(left > 1e-9 && left < minRun)) continue;
    const ends = [a, b].filter((i) => i > 0 && i < p.length - 1 && tan[i] > 0);
    if (!ends.length) continue;
    const room = (i) => (i === a ? segLen(i - 1) - tan[i - 1] - tan[i] : segLen(i) - tan[i] - tan[i + 1]); // on the vertex's other segment
    const rooms = ends.map((i) => Math.max(0, room(i))), total = rooms.reduce((x, y) => x + y, 0);
    if (total >= left - 1e-9) ends.forEach((i, k) => { tan[i] += (left * rooms[k]) / total; }); // each by the room it has
  }
  const out = [];
  let from = p[0];
  for (let i = 1; i < p.length - 1; i++) {
    const phi = turn[i], t = tan[i];
    if (!(t > 0)) continue;
    const r = t / Math.tan(Math.abs(phi) / 2);
    const din = unit(sub(p[i], p[i - 1])), dout = unit(sub(p[i + 1], p[i]));
    const a = { x: p[i].x - din.x * t, y: p[i].y - din.y * t }, b = { x: p[i].x + dout.x * t, y: p[i].y + dout.y * t };
    if (len(sub(a, from)) > 1e-6) out.push({ type: 'line', p0: from, p1: a });
    const n = { x: -din.y, y: din.x }, s = phi > 0 ? 1 : -1;
    const c = { x: a.x + n.x * r * s, y: a.y + n.y * r * s };
    const theta1 = Math.atan2(a.y - c.y, a.x - c.x);
    out.push({ type: 'arc', cx: c.x, cy: c.y, r, theta1, theta2: theta1 + phi });
    from = b;
  }
  const end = p[p.length - 1];
  if (len(sub(end, from)) > 1e-6 || !out.length) out.push({ type: 'line', p0: from, p1: end });
  return out;
}

/** Fred 2026-12-27 ("grout cut should be much more free"): a grout cut's path SMOOTHED -- Chaikin corner cutting,
 *  STROKE_ARCS.smoothPasses passes, its two ends kept where they were drawn. */
export function smoothStrokePath(points, passes = STROKE_ARCS.smoothPasses) {
  let p = (points || []).map((q) => ({ x: q.x, y: q.y }));
  for (let k = 0; k < passes && p.length > 2; k++) {
    const next = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      next.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y }, { x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
    }
    next.push(p[p.length - 1]);
    p = next;
  }
  return p;
}
