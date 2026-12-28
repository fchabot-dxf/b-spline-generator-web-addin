/**
 * core/bricks/wall-rings.js -- PORTABLE (see rng.js). The Concentric wall (Fred approved the mock 2026-12-28, centre B;
 * library.js WALL_RINGS / BRICK_PATTERNS 'concentric'): the brick frame's contour courses carried on inward as the wall.
 *
 * No new layout code: the rings ARE contour-bands.js bricksContourBands -- ONE band of N ring rows, each offset from the
 * wood frame's ORIGINAL primitives (offsets never compound), mitred at every corner (curve-to-straight too), the rings
 * from opposite sides resolved at the medial line (its yieldAtMedialLine) -- laid from the frame's wall depth in
 * (opts.startDepthIn), in the WALL's own set and size. The rings stop where the middle still holds a panel at least
 * `centreMinCourses` courses wide; the wall fill (fill-shape.js bricksFillShape) lays that panel in `centrePattern`, and
 * then fills whatever the rings and the panel leave (an inward corner's bare diamond: T6 Tab Top) by the wall's own
 * exclusion rule (cut a joint off what is laid, the fill's own floor). Each ring's straight runs choose their start by
 * the declared run rule (primitive-ribbon.js bondedRunSpans): corner pieces at least half a brick, joints broken.
 */
import { bricksContourBands, clipPiecesToBoard } from './contour-bands.js';
import { minPieceAreaOf } from './piece-floor.js';
import { bricksFillShape, bricksClearOf } from './fill-shape.js';
import { courseHeightFor } from './layouts/bond.js';
import { BRICK_PATTERNS, scaledSet } from './library.js';
import { pointInPolygon, polygonCentroid, clipToField, signedArea, polygonIntersection, polygonDifference } from './geometry.js';
import { CELL_PART } from './cell-parts.js';

/** The tessellation the ring count reads (the contour's deepest point): a smoothness floor, like contour-bands' own */
const INRADIUS_ARC_STEPS = 48;
/** the deepest point's grid scan: a coarse pass at a fraction of a course, then a fine pass round the best few */
const INRADIUS_SCAN = Object.freeze({ coarseShareOfCourse: 0.5, refine: 8, keep: 6 });

/** The closed contour as a polyline (lines by their start, arcs sampled). */
export function contourPolyline(primitives) {
  const pts = [];
  for (const p of primitives) {
    if (p.type === 'arc') {
      for (let k = 0; k < INRADIUS_ARC_STEPS; k++) {
        const t = p.theta1 + ((p.theta2 - p.theta1) * k) / INRADIUS_ARC_STEPS;
        pts.push({ x: p.cx + p.r * Math.cos(t), y: p.cy + p.r * Math.sin(t) });
      }
    } else pts.push(p.p0);
  }
  return pts;
}

/** Board outline -> line primitives (a wall laid with no frame contour: the plain board, the picker icons). */
export const outlinePrimitives = (outline) => outline.map((p, i) => ({ type: 'line', p0: p, p1: outline[(i + 1) % outline.length] }));

const segDist = (x, y, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1e-18;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
  return Math.hypot(a.x + t * dx - x, a.y + t * dy - y);
};
const edgeDist = (poly, x, y) => { let d = Infinity; for (let k = 0; k < poly.length; k++) d = Math.min(d, segDist(x, y, poly[k], poly[(k + 1) % poly.length])); return d; };

/** The contour's inradius: the largest distance from an inside point to the contour (where the last ring would close). */
export function contourInradius(poly, courseIn) {
  const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const g = Math.max(courseIn * INRADIUS_SCAN.coarseShareOfCourse, Math.max(x1 - x0, y1 - y0) / 400);
  const best = [];
  const consider = (x, y) => {
    if (!pointInPolygon(x, y, poly)) return;
    const d = edgeDist(poly, x, y);
    if (best.length < INRADIUS_SCAN.keep || d > best[best.length - 1].d) {
      best.push({ x, y, d }); best.sort((a, b) => b.d - a.d); if (best.length > INRADIUS_SCAN.keep) best.pop();
    }
  };
  for (let y = y0 + g / 2; y < y1; y += g) for (let x = x0 + g / 2; x < x1; x += g) consider(x, y);
  let r = best.length ? best[0].d : 0;
  const f = g / INRADIUS_SCAN.refine;
  for (const c of best.slice()) {
    for (let j = -INRADIUS_SCAN.refine; j <= INRADIUS_SCAN.refine; j++) for (let i = -INRADIUS_SCAN.refine; i <= INRADIUS_SCAN.refine; i++) {
      const x = c.x + i * f, y = c.y + j * f;
      if (pointInPolygon(x, y, poly)) r = Math.max(r, edgeDist(poly, x, y));
    }
  }
  return r;
}

/** Each ring piece stays on its OWN side of the medial line: ring row r's outer edge lies `depthOfRow(r)` in from the
 *  contour, so a point of its piece nearer the contour than that (less a joint) is across the medial line -- the other
 *  side's ground. MEASURED (T6 Tab Top 9x12 1 in, no frame): rows deeper than half the tab (2.09 in) run on past it from
 *  both sides, the left side's row 8 lying where the right side's row 6 - 7 belong; the medial yield (contour-bands.js)
 *  resolves only pieces that overlap, and these sat side by side, the rows that belonged there gone -- a 0.12 in strip bare
 *  down the tab. Each such piece is CUT to its own side (geometry.js clipToField on the distance to the contour); what is
 *  across is the fill's (layWallRings' rest). A part no larger than a grout-wide fleck is not laid (cell-parts.js CELL_PART). */
export function ringsOnOwnSide(pieces, contour, depthOfRow, jointIn) {
  return pieces.flatMap((b) => {
    const limit = depthOfRow(b.rowIndex || 0) - jointIn;
    const field = (p) => limit - edgeDist(contour, p.x, p.y);
    if (b.polygon.every((p) => field(p) <= 0)) return [b];
    const kept = clipToField(b.polygon, field);
    return kept.length >= 3 && Math.abs(signedArea(kept)) > CELL_PART.minSqIn ? [{ ...b, polygon: kept }] : [];
  });
}

/** A cleared piece that still overlaps a laid one: the clear's grown cutter crossed itself (a ring piece the medial yield
 *  notched -- MEASURED T16 9x12 1 in + soldier frame, a 0.0075 sq in remnant 0.0067 under a ring piece) -- cut by the laid
 *  piece itself instead (no joint there: a hair beside it beats an overlap). */
const OVERLAP_SQIN = 1e-4; // contour-bands.js MEDIAL_OVERLAP_SQIN
function recutOverlaps(b, laid) {
  const box = bboxOf(b.polygon);
  let parts = [b.polygon];
  for (const l of laid) {
    if (!boxesMeet(box, l.box || (l.box = bboxOf(l.polygon)))) continue;
    parts = parts.flatMap((q) => (Math.abs(signedArea(polygonIntersection(q, l.polygon)) || 0) > OVERLAP_SQIN ? polygonDifference(q, l.polygon) : [q]))
      .filter((q) => q && q.length >= 3);
  }
  return parts.length === 1 && parts[0] === b.polygon ? [b] : parts.map((polygon, k) => ({ ...b, id: `${b.id}^${k}`, polygon }));
}
const bboxOf = (p) => [Math.min(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.x)), Math.max(...p.map((q) => q.y))];
const boxesMeet = (a, c) => !(a[2] < c[0] || c[2] < a[0] || a[3] < c[1] || c[3] < a[1]);

/** How many rings a wall of `spec` lays from `startDepthIn` in, on a contour of inradius `inradiusIn`: as many as leave a
 *  centre panel at least `centreMinCourses` courses wide (the panel's inradius at least half that). */
export function ringCountFor(spec, s, startDepthIn, inradiusIn) {
  const L = s.brickLengthIn, H = s.brickHeightIn, J = s.grout.widthIn;
  const ring = courseHeightFor(BRICK_PATTERNS[spec.ringPattern], L, H); // a ring row's depth, its joint inside (contour-bands)
  const centre = courseHeightFor(BRICK_PATTERNS[spec.centrePattern], L, H) + J; // a fill course's pitch (bond.js)
  const free = inradiusIn - startDepthIn - J / 2 - (spec.centreMinCourses * centre) / 2;
  return { rings: Math.max(0, Math.floor(free / ring + 1e-9)), ringDepthIn: ring, centreCourseIn: centre };
}

/**
 * @param {Array} primitives -- the closed contour's raw lines + arcs (generateBricks' frame.primitives, or the board outline's)
 * @param {{x:number,y:number}[]} interiorOutline -- the wall's region (the frame's innerPath, at `startDepthIn`)
 * @param {object} opts -- { spec (WALL_RINGS entry), set, scale, seed, startDepthIn, fill: bricksFillShape's other opts, exclusions }
 * @returns {{ bricks: Array, rings: number, ringBricks: number, panelBricks: number, restBricks: number, panelRegion }}
 */
export function layWallRings(primitives, interiorOutline, opts) {
  const { spec, set, scale, seed } = opts;
  const startDepthIn = opts.startDepthIn > 0 ? opts.startDepthIn : 0;
  const s = scaledSet(set, scale);
  const plan = ringCountFor(spec, s, startDepthIn, 0);
  const contour = contourPolyline(primitives);
  const inradiusIn = contourInradius(contour, plan.ringDepthIn);
  const { rings } = ringCountFor(spec, s, startDepthIn, inradiusIn);
  const runRule = { cornerMinShare: spec.cornerMinShare, shiftStep: spec.shiftStep };
  const ringLay = rings > 0
    ? bricksContourBands(primitives, [{ widthIn: rings * plan.ringDepthIn, rows: rings, pattern: spec.ringPattern, runRule }],
      { set, scale, seed, bandFit: false, startDepthIn })
    : null;
  const exclusions = (opts.exclusions || []).filter((e) => e && e.polygon && e.polygon.length >= 3);
  // ring pieces are WALL pieces: ids of their own (the frame's are `frame-N`), cleared off the user's brush strokes as the fill is
  let ringBricks = ringLay ? ringLay.bricks.map((b) => ({ ...b, id: `ring-${String(b.id).replace(/^frame-/, '')}`, pieceId: 'ring' })) : [];
  if (ringBricks.length) ringBricks = ringsOnOwnSide(ringBricks, contour, (r) => startDepthIn + r * plan.ringDepthIn, s.grout.widthIn);
  // ... inside the wall's region: a ring deeper than half a narrow part (T6's tab) has lost that part's end line and runs on
  // to the contour, over the frame's bands -- cut to the region by the band clip's own step (its floor, as the engine's wall)
  if (ringBricks.length && startDepthIn > 0 && interiorOutline && interiorOutline.length >= 3) ringBricks = clipPiecesToBoard(ringBricks, interiorOutline, minPieceAreaOf(s));
  if (ringBricks.length && exclusions.length) ringBricks = bricksClearOf(ringBricks, exclusions, s);
  // a painted wall area (generateBricks' region): the ring pieces whose centroid lies in it, as the fill picks its cells
  // (region.js WALL_REGION_PICK 'centroid': whole pieces, none cut at the area's edge)
  const region = opts.fill && opts.fill.region;
  if (region && ringBricks.length) {
    ringBricks = ringBricks.filter((b) => { const c = polygonCentroid(b.polygon); return region.some((r) => r && r.outer && pointInPolygon(c.x, c.y, r.outer) && !(r.holes || []).some((h) => h.length >= 3 && pointInPolygon(c.x, c.y, h))); });
  }
  const panelRegion = ringLay ? ringLay.innerPath : interiorOutline;
  const fill = { ...(opts.fill || {}), set, scale, seed, suppression: 0, zones: [{ pattern: spec.centrePattern }] };
  const panel = panelRegion && panelRegion.length >= 3
    ? bricksFillShape(panelRegion, null, { ...fill, ...(exclusions.length ? { exclusions } : {}) }).bricks : [];
  // what the rings and the panel leave (an inward corner's diamond, a seam's opening; the whole middle where the region at the
  // rings' depth does not resolve -- T6's tab): the wall fill again, cleared a joint off every laid piece by the wall's
  // clearing rule (fill-shape.js bricksClearOf, as the engine clears the wall off a quoin: every cut piece kept, its tags
  // too) -- a small piece beats a hole (the shared small-cuts rule re-cuts it with its neighbour); a part no larger than a
  // grout-wide fleck is not laid (CELL_PART). MEASURED before: the fill's exclusion floor (even the fine one) left the
  // diamond's cut corners bare (T6 9x12 1 in + soldier frame: 0.34 sq in; fine floor: 0.02 - 0.04 sq in)
  const laid = [...ringBricks, ...panel];
  const rest = ringLay && interiorOutline && interiorOutline.length >= 3
    ? bricksClearOf(bricksFillShape(interiorOutline, null, { ...fill, ...(exclusions.length ? { exclusions } : {}) }).bricks, laid.map((b) => ({ polygon: b.polygon })), s)
      .flatMap((b) => recutOverlaps(b, laid))
      .filter((b) => Math.abs(signedArea(b.polygon)) > CELL_PART.minSqIn)
      .map((b) => ({ ...b, id: `rest-${b.id}` }))
    : [];
  return { bricks: [...laid, ...rest], rings, inradiusIn, ringBricks: ringBricks.length, panelBricks: panel.length, restBricks: rest.length, panelRegion };
}
