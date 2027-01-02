/**
 * core/bricks/contour-bands.js — PORTABLE (see rng.js). Core primitive #3 (the advisor, after
 * Fred's own UI lock -- "the Brick tab has three tools: Brush, Wall, Frame" -- contour bands get
 * their OWN entry point rather than being folded only into an option of bricksFillShape):
 *
 *   bricksContourBands(primitives, bands, opts) -> { bricks, innerPath }
 *
 * H23 item 76 (advisor, 4th architecture attempt, after three reverted attempts at patching the
 * OLD bricksAlongPath/offsetPathInward-based row machinery -- see WORK-LOG's own "primitive-
 * ribbon.js" entry for the full account): EACH ROW is built as an independent ribbon directly from
 * the ORIGINAL frame `primitives` (lines + true circular arcs) plus that row's own depth range,
 * never by compounding an offset through a PREVIOUSLY-offset polyline. "No band depends on the
 * previous band's own polyline, only on the original primitives + d." This is what finally
 * sidesteps the compounding-error-through-a-degenerate-region class of bug the three reverted
 * attempts kept hitting.
 *
 * `primitives`: the CLOSED contour's own ordered list, each either `{type:'line', p0, p1}` or
 * `{type:'arc', cx, cy, r, theta1, theta2}` -- RAW geometry only (no inward-normal/radialSign
 * convention baked in yet; this function derives the path's own GLOBAL inward sign ONCE, same as
 * `radialSignAt` needs, and enriches each primitive with it before handing rows to
 * primitive-ribbon.js's own `ribbonPieces`). No declared corner list: `ribbonPieces` derives every
 * joint directly from where consecutive primitives actually meet, degenerating to "no clip" on its
 * own for a tangent-continuous (non-corner) transition.
 *
 * A band's own BRICKS ARE NEVER STRETCHED to fit `widthIn` exactly -- a brick's cross-dimension is
 * always its natural size (brickLengthIn for 'soldier', brickHeightIn for 'stretcher'; MEASURED,
 * not assumed: a first pass here offset each band's centreline by widthIn/2 directly, which is
 * only correct when widthIn happens to equal that natural size -- confirmed wrong by a rendered
 * preview showing visible gaps/overlaps at every band seam once a preset's own declared widthIn
 * diverged from the pattern's real brick size). Instead `widthIn` is SNAPPED to the nearest whole
 * number of that pattern's own brick-width rows (at least 1), each row its own independent ribbon,
 * stacked outer -> inner within the band -- so a wider band is genuinely MULTIPLE COURSES of
 * full-size bricks, never one row of stretched ones, and the next band always starts exactly where
 * the actual (snapped) rows end, with no seam gap.
 */
import { isSimplePolygon, untangleMicroLoops, dedupePolygon, inwardSignFor, pointInPolygon, polygonPointTester, dropSpikes, cumulativeLengths, pointAtArcLength, polygonIntersection, polygonIntersectionParts, signedArea, clipToField, polygonDifference, offsetPathInward, clipToHalfPlane } from './geometry.js';
import { radialSignAt } from './arc-voussoir.js';
import { ribbonPieces, ribbonJoints, centredRibbon, boundaryAtDepth, wallRegionAtDepth, lineBetweenLinesDropsAt, longArcDropsAt, QUOIN_BLOCK_IN, CORNER_STONE_RULES, buildBlockJoint, MIN_LINE_RUN_IN } from './primitive-ribbon.js';
import { withCentredRuns } from './piece-plan.js';
import { HUB_FAN } from './hub-fan.js';
import { FAN_MIN_TIP_OF_HEIGHT } from './fan-centre.js'; // the smallest face (the hub fan's wedge end, opts.hubFan)
import { placeFrameBlocks } from './frame-blocks.js'; // Fred 2026-10-15: mid-course blocks
import { openRibbonOutline } from './ribbon-outline.js'; // F35 item 55 (seat E): a Brush stroke's grout region
import { scaledSet, BRICK_PATTERNS, bandTakesUnevenLengths, QUOIN_TYPES, ridgeAngleOf, RELIEF_LEVELS } from './library.js';
import { cornerStoneSliverW, narrowEndOf, NEEDLE_END, contourJoints, planCurveEndStones, curveEndLays, curveEndSliverW, discFits, relayFanStretch, polyParam, CURVE_END_STONE_IN, curveEndAlongOf, curveEndSpanOf, curveEndJoinClear, curveEndSnaps } from './stone-slabs.js'; // curve-end-stones: the Corners pick's stones at curve ends
import { quoinLayOf, QUOIN_LEGACY_WRAP } from './quoin-types.js'; // the quoin system (Fred 2026-12-28): the Corners pick's bundle, opts.quoin
import { minPieceAreaOf, LAID_BY_COURSES } from './piece-floor.js';
import { bricksFillShape } from './fill-shape.js';
import { axisLen, courseHeightFor } from './layouts/bond.js';
import { motifOf, motifCutsRows, motifRowCount, motifRowDepth, motifRowPlan, tagMotifRow, tagQuoins, motifFloorKeep, MOTIF_FLECK_SQIN } from './band-motif.js'; // frame motifs
import { ornamentFits } from './ornaments.js'; // ornamental tiles: a piece carries its ornament only when it is a whole cell
/** A piece's own fields without its ornament (a cut-short piece lays plain). */
const withoutOrnament = ({ ornament, ...rest }) => rest; // eslint-disable-line no-unused-vars

const ARC_TESS_STEPS = 16; // only for inwardSignFor's own tessellation -- a smoothness floor for
// deciding which way is "inward", never a correctness requirement (ribbonPieces itself never
// tessellates an arc's own interior; its only geometry is the exact analytic circle).

function tessellate(primitives, steps = ARC_TESS_STEPS) {
  const points = [];
  for (const prim of primitives) {
    if (prim.type === 'arc') {
      for (let k = 0; k < steps; k++) {
        const t = prim.theta1 + ((prim.theta2 - prim.theta1) * k) / steps;
        points.push({ x: prim.cx + prim.r * Math.cos(t), y: prim.cy + prim.r * Math.sin(t) });
      }
    } else {
      points.push(prim.p0);
    }
  }
  return points;
}

/** Enrich each RAW primitive with the one orientation fact it needs for `ribbonPieces`' own
 *  offsetting (a line's constant inward normal; an arc's own radialSign) -- derived from the WHOLE
 *  path's own global inward sign, computed ONCE, never re-derived per primitive (the exact bug
 *  class `radialSignAt`'s own fix, item 76 above, closed). */
function enrichPrimitives(primitives, inwardSign) {
  return primitives.map((prim) => {
    if (prim.type === 'line') {
      const dx = prim.p1.x - prim.p0.x, dy = prim.p1.y - prim.p0.y, len = Math.hypot(dx, dy) || 1;
      return { ...prim, nx: (-dy / len) * inwardSign, ny: (dx / len) * inwardSign };
    }
    const midT = (prim.theta1 + prim.theta2) / 2;
    const mid = { x: prim.cx + prim.r * Math.cos(midT), y: prim.cy + prim.r * Math.sin(midT) };
    const direction = Math.sign(prim.theta2 - prim.theta1) || 1;
    const tangent = { tx: -Math.sin(midT) * direction, ty: Math.cos(midT) * direction };
    const radialSign = radialSignAt(tangent, mid.x, mid.y, prim.cx, prim.cy, inwardSign);
    return { ...prim, radialSign };
  });
}

/** Fred 2026-12-27 ("remove bottom edge of frame for a portal look", Brick frame only): the contour's BOTTOM EDGE -- the
 *  indices of its straight, level primitives lying at its lowest point (the largest y: board inches run down the board, as
 *  the editor's). Every template and the plain board have one such line; [] when there is none (the ring stays closed). */
const BOTTOM_EDGE_EPS_IN = 1e-6;
export function bottomEdgeOf(primitives) {
  const lowest = Math.max(...tessellate(primitives).map((p) => p.y));
  return primitives.map((prim, k) => (prim.type === 'line' && Math.abs(prim.p0.y - prim.p1.y) <= BOTTOM_EDGE_EPS_IN
    && Math.abs(prim.p0.y - lowest) <= BOTTOM_EDGE_EPS_IN ? k : -1)).filter((k) => k >= 0);
}
/** The OPEN chain a frame's rows run along when its bottom edge is open (opts.openBottom): every primitive but the edge's,
 *  in contour order from the one after it to the one before it; its two ends cut flush on the edge's line (ribbonPieces'
 *  open-end cut, the Brush's own crossings cut). `idx` maps a chain position back to the contour's index, `pos` the other
 *  way. null (the ring stays closed) when there is no bottom edge or it is not one run of the contour. */
function openChainOf(primitives, edge, cuts = null) {
  const n = primitives.length, open = new Set(edge);
  if (!open.size || open.size >= n) return null;
  const first = edge.find((k) => !open.has((k - 1 + n) % n)), last = edge.find((k) => !open.has((k + 1) % n));
  if (first == null || last == null || edge.filter((k) => !open.has((k - 1 + n) % n)).length !== 1) return null;
  const idx = [];
  for (let k = (last + 1) % n; k !== first; k = (k + 1) % n) idx.push(k);
  // each cut's point is the chain's own end on the edge (an arc side takes the root nearest it: cutJoint)
  const cutOf = (prim, point) => { const l = Math.hypot(prim.p1.x - prim.p0.x, prim.p1.y - prim.p0.y) || 1; return { point, dirX: (prim.p1.x - prim.p0.x) / l, dirY: (prim.p1.y - prim.p0.y) / l }; };
  return { edge: open, idx, pos: new Map(idx.map((k, i) => [k, i])), prims: idx.map((k) => primitives[k]),
    cutEnds: cuts || { start: cutOf(primitives[last], primitives[last].p1), end: cutOf(primitives[first], primitives[first].p0) } };
}
/** The wall's region with the bottom edge open: the contour with that edge's lines moved OUT by the wall's depth, so the
 *  region at that depth (wallRegionAtDepth, the one region a lay derives) meets the board's own edge where the bottom
 *  bands were; the engine clips the wall to the board as ever. */
/** Fred 2026-12-27 ("Add sills as checkbox to portal", opts.sills): a portal's sides each end on a SILL BLOCK -- a mid-course
 *  block (frame-blocks.js placeFrameBlocks, the quoin unit, snapped to the run's joints) declared at the foot of each side,
 *  SILL_POINT_IN up the side from the edge: the run's end piece is the block's home, so every window it tries starts at the
 *  edge (the block sits on it). */
const SILL_POINT_IN = 0.05;
// sill-size (Fred 2026-12-31, "the sill simply needs a slider for size"): `size` = { along, depth } -- the Sill size
// (opts.sillSizeIn): along the side and across the stack, up to the stack's depth; null = the quoin unit, as before
function sillBlocksOf(primitives, open, size = null) {
  const n = primitives.length, last = open.idx[0], first = open.idx[open.idx.length - 1];
  const along = (prim, fromStart, d) => {
    if (prim.type === 'line') {
      const [a, b] = fromStart ? [prim.p0, prim.p1] : [prim.p1, prim.p0], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, t = Math.min(d, l / 2) / l;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    const sweep = prim.theta2 - prim.theta1, dt = Math.sign(sweep) * Math.min(d / prim.r, Math.abs(sweep) / 2);
    const th = fromStart ? prim.theta1 + dt : prim.theta2 - dt;
    return { x: prim.cx + prim.r * Math.cos(th), y: prim.cy + prim.r * Math.sin(th) };
  };
  // (each with its `foot`: the open run's flush cut on the bottom edge -- the block reaches it, frame-blocks.js footBlockPolygon)
  const sill = (id, p, line) => ({ id, ...p, foot: { line, keep: p }, ...(size ? { sizeIn: size.along, depthIn: size.depth } : {}) });
  return n ? [sill('sill-start', along(primitives[last], true, SILL_POINT_IN), open.cutEnds.start), sill('sill-end', along(primitives[first], false, SILL_POINT_IN), open.cutEnds.end)] : [];
}
// (an open run's gap -- arch-surround.js's Arch head runs -- may hold ARCS: an arc moves out the same way, its radius by `depth`
// on its outward side (radialSign: + = the inside toward its centre), so its depth-`depth` boundary is the arc itself)
const openWallPrimitives = (primitives, open, depth) => primitives.map((prim, k) => (!open.edge.has(k) ? prim
  : prim.type === 'arc' ? { ...prim, r: prim.r + prim.radialSign * depth }
  : { ...prim, p0: { x: prim.p0.x - prim.nx * depth, y: prim.p0.y - prim.ny * depth }, p1: { x: prim.p1.x - prim.nx * depth, y: prim.p1.y - prim.ny * depth } }));

/** Fred (live, 2026-10-04): "White rock frame bands are ugly ... it just uses the same logic as red brick, but
 *  it's wrong for it" -- a White Rocks band was laid as a brick COURSE, soldier/stretcher pieces cut from rock
 *  textures. Declared rule: a set whose OWN layout is a band-capable area pattern (library.js BRICK_SETS
 *  `layout`, e.g. White Rocks' 'fieldstone'; BRICK_PATTERNS `bandCapable`) lays EVERY band with that pattern,
 *  whatever pattern or preset the band names -- course patterns don't apply to rocks, exactly as the Wall
 *  already lays such a set with its own layout. Null for a brick set: its bands keep their own patterns.
 *  Closed contours only: the area band fills the RING between two closed boundaries (buildAreaBandBricks'
 *  slit polygon); an open brush stroke has no ring, so its bands keep their own patterns. */
export function setBandPattern(set, closed = true) {
  if (!closed) return null;
  // a set may declare the area pattern its bands lay (`bandLayout`, e.g. Grey stone: rubble walls, stone-ring bands)
  const name = set && (set.bandLayout || set.layout);
  const def = name && BRICK_PATTERNS[name];
  return def && def.kind === 'tile2d' && def.bandCapable ? name : null;
}

/** Every band's own row count + naturalWidth/pitch/sequence/stagger, precomputed ONCE -- shared by
 *  the `centered` total-width pre-pass (T86 item 7) and the main build loop below, so the two never
 *  compute a band's own row geometry two different ways.
 *
 *  T86 item 20: a band-capable AREA pattern (fieldstone -- `BRICK_PATTERNS[name].bandCapable`) has
 *  no "natural brick-row width" to snap to at all (it's a Poisson-disc/power-diagram fill, not
 *  stacked courses) -- `naturalWidth = band.widthIn` and `rows = 1` makes `naturalWidth * rows`
 *  (what every other caller of this plan already uses for "how much depth did this band consume")
 *  equal the band's own DECLARED width exactly, no rounding, instead of snapping to a meaningless
 *  row count the way a course pattern does. */
function planBands(bands, L, H, set, closed) {
  const setPattern = setBandPattern(set, closed);
  return bands.map((band) => {
    const patternName = setPattern || band.pattern || 'stretcher';
    const patternDef = BRICK_PATTERNS[patternName] || BRICK_PATTERNS.stretcher;
    const isAreaBand = patternDef.kind === 'tile2d' && !!patternDef.bandCapable;
    // brick-turned-units (library.js QUOIN_TYPES): a band declaring a corner TYPE takes block corners -- one block per corner
    // square, its own band deep (the row loop below); every band without one as before
    const quoinType = band.corner && QUOIN_TYPES[band.corner] ? QUOIN_TYPES[band.corner] : null;
    const cornerStyle = quoinType ? 'block' : band.cornerStyle || 'mitre';
    // Fred 2026-10-17 (seat E, via the advisor; the Greek key's own tiles too big for narrow wood frames): a band's
    // own declared `tileFactor` (library.js FRAME_PRESETS, e.g. greek_key_mosaic's 0.75; editor-brick-tool.js
    // frameBandsOf applies a saved board's own per-band override first) scales the TWO things that set this band's
    // own tile size -- naturalWidth/pitch below, and motifRowPlan's own L/H for a row-cutting grid motif (the main
    // loop below, `scaledL`/`scaledH`). Absent or 1 (every other band today): bL/bH === L/H exactly, byte-identical.
    const tf = band.tileFactor && band.tileFactor !== 1 ? band.tileFactor : null;
    const [bL, bH] = tf ? [L * tf, H * tf] : [L, H];
    const naturalWidth = isAreaBand ? band.widthIn : courseHeightFor(patternDef, bL, bH);
    const pitch = patternDef.kind === 'course-alternating' ? bL : axisLen(patternDef.pitchAxis, bL, bH);
    const sequence = patternDef.kind === 'course-alternating' ? [L, H] : undefined;
    const staggerFrac = patternDef.staggerFrac || 0;
    const rows = isAreaBand ? 1 : Math.max(1, Math.round(band.widthIn / naturalWidth));
    // T86 item 30: a band narrowed to fit (narrowSingleBand) is ONE row of the declared depth; its bricks are cut to it
    // 2026-10-11 (the arch's hood, arch-surround.js): a one-row band of a declared depth keeps a FILL motif's relief tag (a
    // row-cutting motif sets its own depth, so it never pairs with narrowedTo); no band paired them before -- unchanged
    if (band.narrowedTo > 0) {
      const fillMotif = !isAreaBand && motifOf(band) && !motifCutsRows(motifOf(band)) ? motifOf(band) : null;
      return { patternName, cornerStyle, naturalWidth: band.narrowedTo, pitch, sequence, staggerFrac, rows: 1, isAreaBand, ...(fillMotif ? { motif: fillMotif } : {}) };
    }
    // frame motifs (band-motif.js): a band's declared `rows` (and a row-cutting motif's own row depth / row count) win over
    // the widthIn snap -- a motif's courses are its structure at every brick size. A band with neither is as before.
    const motif = isAreaBand ? null : motifOf(band);
    if (motif || band.rows > 0) {
      const motifRows = motifCutsRows(motif) ? motifRowCount(motif) : null;
      const declaredRows = band.rows > 0 ? band.rows : motifRows || rows;
      return { patternName, cornerStyle, naturalWidth: motifCutsRows(motif) ? motifRowDepth(motif, bH) : naturalWidth, pitch, sequence, staggerFrac,
        rows: declaredRows, isAreaBand, motif, scaledL: bL, scaledH: bH, ...(quoinType ? { quoinType } : {}) };
    }
    return { patternName, cornerStyle, naturalWidth, pitch, sequence, staggerFrac, rows, isAreaBand, scaledL: bL, scaledH: bH, ...(quoinType ? { quoinType } : {}) };
  });
}

/** Represents the RING between two closed boundaries (`outer`, `inner`, both CCW/CW-consistent
 *  tessellated polylines from `boundaryAtDepth`) as a single SIMPLE polygon -- the standard
 *  "keyhole"/slit technique: walk `outer` forward, a zero-WIDTH bridge out to `inner[0]`, walk
 *  `inner` in REVERSE back to `inner[0]`, the SAME bridge back. The two bridge edges are the exact
 *  same segment traversed in opposite directions, so they contribute zero net area/crossings to any
 *  ray-cast or Greiner-Hormann walk -- no changes needed in `pointInPolygon`/`polygonIntersection`
 *  themselves, this is purely a way to hand an annulus to algorithms that only know "simple
 *  polygon". KNOWN, ACCEPTED minor cosmetic residual: a stone whose own cell happens to straddle the
 *  bridge's own single radial seam can get an extra (unnecessary but geometrically correct) cut
 *  there -- one specific position around the ring, not a general defect, same class of residual
 *  already documented for cross-row seams elsewhere in this file's own git history. */
/** The index to start the slit's own bridge at -- the LONGEST edge in `outer`, a deliberate choice:
 *  a tessellated boundary's own longest edge is reliably the middle of a long straight run (an arc
 *  contributes many short, closely-spaced tessellation points; a line contributes exactly two, far
 *  apart), i.e. as far from any corner's own degenerate ray-casting/clipping behaviour as this
 *  boundary gets. T86 item 21 (the advisor's own amendment, from the mixed-preset shot): starting
 *  the bridge at `outer[0]` -- WHATEVER point `boundaryAtDepth`'s own tessellation happens to begin
 *  at, often a board corner -- MEASURED a real, substantial coverage gap concentrated right there
 *  (64.4% in a 1.1x1.3in sample box around the corner, vs 92%+ once the bridge starts mid-edge
 *  instead) -- a corner's own sharp turn plus the slit's own degenerate double-edge apparently
 *  interact badly with Poisson-disc's own candidate acceptance nearby. Picking a safer start point
 *  is a complete fix at the SOURCE (no change needed to fieldstoneLayout, pointInPolygon, or
 *  polygonIntersection at all) -- confirmed by direct measurement, not assumed from the theory alone. */
function longestEdgeStart(poly) {
  let bestI = 0, bestLenSq = -1;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const lenSq = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    if (lenSq > bestLenSq) { bestLenSq = lenSq; bestI = i; }
  }
  return bestI;
}
function nearestIndex(point, poly) {
  let bestJ = 0, bestDistSq = Infinity;
  for (let j = 0; j < poly.length; j++) {
    const distSq = (poly[j].x - point.x) ** 2 + (poly[j].y - point.y) ** 2;
    if (distSq < bestDistSq) { bestDistSq = distSq; bestJ = j; }
  }
  return bestJ;
}
function ribbonSlitPolygon(outerIn, innerIn) {
  if (outerIn.length < 3 || innerIn.length < 3) return outerIn;
  // rotate `outer` to the longest-edge start, then find `inner`'s own NEAREST point to that SAME
  // world position -- NOT the same array index: `outer`/`inner` are tessellated independently (each
  // arc's own offset radius differs by depth, so the SAME primitive can contribute a different
  // point count at each depth -- MEASURED a real case, 102 outer points vs 38 inner, where rotating
  // both by the same raw index landed `inner`'s own bridge on a world position having nothing to do
  // with `outer`'s, collapsing the ribbon's own stone count by 40%). Nearest-point matching is
  // robust to this by construction -- `inner` is always roughly a scaled-down `outer`, so its own
  // closest point to any `outer` position IS the corresponding radial spot, regardless of how the
  // two arrays' own lengths/tessellation densities differ.
  const k = Math.min(longestEdgeStart(outerIn), outerIn.length - 1);
  const outer = [...outerIn.slice(k), ...outerIn.slice(0, k)];
  const innerK = nearestIndex(outer[0], innerIn);
  const inner = [...innerIn.slice(innerK), ...innerIn.slice(0, innerK)];
  const innerReversedTail = inner.slice(1).reverse();
  return [...outer, outer[0], inner[0], ...innerReversedTail, inner[0], outer[0]];
}

/** T86 item 20 (Fred: "a frame of fieldstone and a wall of soldier with dot raised"): a band-
 *  capable AREA pattern (today, only fieldstone) fills its own RIBBON region -- the ring between
 *  the band's own outer edge (`depthSoFar`) and inner edge (`depthSoFar + widthIn`) -- with the
 *  SAME `fieldstoneLayout` Wall fill already uses (same tiers, same `largeStones` range), reusing
 *  `bricksFillShape`'s own full pipeline (piece/sample/height-offset assignment) unchanged: the
 *  ribbon is just handed in as `polygon` via `ribbonSlitPolygon` above, exactly like any other
 *  (possibly concave) board outline `bricksFillShape` already clips against -- "corners included, no
 *  mitres needed" per the dispatch, since a stone's own clip against the ring's real edges already
 *  handles a corner correctly with no separate corner-piece machinery the rectangular bond patterns
 *  need. `set.layout` is forced to `patternName` (not read from the real set) so the BAND's own
 *  pattern choice decides which `fill-shape.js` LAYOUTS entry runs, independent of whatever the
 *  Wall's own current set defaults to. */
function buildAreaBandBricks(enriched, d0, d1, band, patternName, set, seed, bandIndex, nextId, open = null) {
  // Fred 2026-12-27 (portal look): with the bottom edge open the band is the U between its two open boundaries (each reaching
  // the board's edge, openWallPrimitives) -- the inner one taken a joint past the edge, so the difference is one simple U
  const at = (d, past = 0) => boundaryAtDepth(open ? openWallPrimitives(enriched, open, d + past) : enriched, d).filter((p) => p != null);
  const outer = at(d0);
  const inner = at(d1);
  if (outer.length < 3 || inner.length < 3) return { pieces: [], nextId };
  const ribbon = open ? (polygonDifference(outer, at(d1, set.grout.widthIn)).sort((p, q) => Math.abs(signedArea(q)) - Math.abs(signedArea(p)))[0] || []) : ribbonSlitPolygon(outer, inner);
  if (ribbon.length < 3) return { pieces: [], nextId };
  const { bricks } = bricksFillShape(ribbon, null, {
    set: { ...set, layout: patternName }, seed, largeStones: band.largeStones,
    fences: [outer, inner], // the ring's own edges bound its stones exactly (fieldstone.js fencePoints)
  });
  const pieces = bricks.map((b, i) => ({ ...b, id: `${patternName}-${nextId + i}`, bandIndex, rowIndex: 0, pieceIndex: i }));
  return { pieces, nextId: nextId + pieces.length };
}

/**
 * @param {({type:'line', p0:{x,y}, p1:{x,y}}|{type:'arc', cx:number, cy:number, r:number, theta1:number, theta2:number})[]} primitives
 *   — the contour's own ordered RAW primitives, depth-0 (the true board/frame outline, or -- T86
 *   item 7, `opts.closed=false` -- an OPEN stroke's own fitted line segments).
 * @param {{widthIn:number, pattern:'soldier'|'stretcher'|'header'|'flemish'|'stack', cornerStyle?:'mitre'|'butt'|'lapped'|'block'}[]} bands — outer -> inner (closed), or edge -> edge across the centreline (open + centered)
 * @param {object} opts
 * @param {object} opts.set — a library.BRICK_SETS entry
 * @param {number} [opts.scale=1] — uniform multiplier on the set's own brick length/height (grout unaffected)
 * @param {number} opts.seed
 * @param {boolean} [opts.closed=true] — T86 item 7: false for an OPEN primitive list (a brush
 *   stroke's own fitted line segments) -- no wraparound joint at the two true ends (square/butt
 *   cut, `ribbonPieces`' own open-path support), and `inwardSign` is never auto-detected (an open
 *   polyline has no "inside" to detect) -- each line's own `(-dy,dx)/len` normal is used AS-IS
 *   (a fixed left-of-travel convention), never flipped.
 * @param {boolean} [opts.centered=false] — T86 item 7: only meaningful with `closed:false`. `bands`
 *   stack straddling the stroke's own centreline (depth 0) instead of starting from it and going
 *   only inward -- the SAME forward per-row loop below, just started at `-totalWidth/2` instead of
 *   `0`, so `bands[0]` sits at one edge of the stack and `bands[last]` at the other, exactly
 *   mirroring "width = sum of the bands, centred" (the dispatch's own phrase) with no separate
 *   left/right construction.
 * @returns {{ bricks: Array, innerPath: {x:number,y:number}[] }} innerPath = the last band's own
 *   inner edge (tessellated), where bricksFillShape (the Wall tool) should start from -- `[]` when
 *   `opts.closed===false` (`boundaryAtDepth` is a closed-contour concept; an open stroke has no
 *   Wall-starting inner edge to give it).
 */
/** T86 (advisor, size sheet v3: T1 7x9 three_band at 1.25 in, the middle band fanned out past the board): no band
 *  piece is laid outside the board -- item 19's wall invariant, extended to bands. Exported: the engine runs the WALL's
 *  pieces through it too (seat E, 2026-10-08: a wall region inverted at 2 - 8 in laid whole wall bricks off the board). A piece with real area outside
 *  the outline (more than BOARD_CLIP_TOLERANCE_SQIN) is cut to it (geometry polygonIntersection); what is left under
 *  `minArea` (the stack's floor, piece-floor.js: a quarter brick, a stone ring's smallest stone) drops. A piece inside the board is kept exactly as built. WHY it reaches out:
 *  a band deeper than the board's medial line (half the waist) inverts the offset ring -- a waist arc's offset circle
 *  grows past the far side and meets its neighbours outside the board; the fit rule for that is T86 item 28. */
const BOARD_CLIP_TOLERANCE_SQIN = 1e-3; // above the fine tessellation's own chord error on a piece
const BOARD_CLIP_ARC_STEPS = 128; // per arc: a chord sags < 1e-4 in on the templates' fillets
/** board edges bucketed on a grid (BOARD_EDGE_CELL_IN): a piece meets the board's outline only if one of its edges meets an
 *  edge in a cell its box covers */
const BOARD_EDGE_CELL_IN = 0.25;
function boardEdgeIndex(board) {
  const cells = new Map(), key = (i, j) => i * 100003 + j, C = BOARD_EDGE_CELL_IN;
  for (let k = 0; k < board.length; k++) {
    const a = board[k], b = board[(k + 1) % board.length];
    for (let i = Math.floor(Math.min(a.x, b.x) / C); i <= Math.floor(Math.max(a.x, b.x) / C); i++) for (let j = Math.floor(Math.min(a.y, b.y) / C); j <= Math.floor(Math.max(a.y, b.y) / C); j++) {
      const kk = key(i, j); if (!cells.has(kk)) cells.set(kk, []); cells.get(kk).push(k);
    }
  }
  return (x0, y0, x1, y1) => {
    const found = new Set();
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(y0 / C); j <= Math.floor(y1 / C); j++) for (const k of cells.get(key(i, j)) || []) found.add(k);
    return found;
  };
}
const segDist = (p, a, b) => { const ex = b.x - a.x, ey = b.y - a.y, l = ex * ex + ey * ey || 1e-18, t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l)); return Math.hypot(a.x + t * ex - p.x, a.y + t * ey - p.y); };
const segsMeet = (a, b, c, d, eps) => {
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x), d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return segDist(c, a, b) <= eps || segDist(d, a, b) <= eps || segDist(a, c, d) <= eps || segDist(b, c, d) <= eps;
};
const BOARD_CLEAR_EPS_IN = 1e-6; // a piece nearer the outline than this takes the full clip
/** frame-mirror (Fred 2027-01-01, T19's shoulders: "make it better, consistently predictable"): a piece the board clip leaves
 *  under the floor used to drop and leave its ground bare -- MEASURED T19 4.5x6.5 single_soldier: a neck voussoir's straight
 *  side crosses the shoulder arc as a 0.52 in chord, the next voussoir keeps only the cap past it (0.002 sq in) and drops, and
 *  the outline stood 0.044 in off the nearest piece where a half joint is 0.017. Its ground now goes to the piece across its
 *  joint: the ONE laid piece with an edge the remnant lies along (every remnant vertex over that edge's span, within a joint
 *  of it) takes the board's own ground past that edge, as deep as the remnant reaches -- so its side follows the outline.
 *  Spliced on as a tip's extension is (mergeAcrossSeam); refused (the remnant drops, as before) when that ground comes
 *  within a joint of any other piece. `fixed(b)`: a piece that never grows (a stone). */
const BOARD_CLIP_KEEP_SHARE = 0.5; // an under-floor piece the clip leaves at least this share of stays (clipPiecesToBoard)
const REMNANT_SAG_IN = 0.004; // an arc's chord sag past the joint (bricks-joint-rule's ARC_SAG_IN)
const REMNANT_WELD_IN = 1e-4; // two points of the ground nearer than this are one (mergeAcrossSeam's own seam tolerance)
function mergeBoardRemnants(out, remnants, board, joint, fixed) {
  const reach = joint + REMNANT_SAG_IN;
  for (const remnant of remnants) {
    const rb = boxOfPoly(remnant);
    let best = null;
    out.forEach((b, k) => {
      if ((fixed && fixed(b)) || !boxesMeet([rb[0] - reach, rb[1] - reach, rb[2] + reach, rb[3] + reach], boxOfPoly(b.polygon))) return;
      const P = b.polygon;
      for (let e = 0; e < P.length; e++) {
        const A = P[e], B = P[(e + 1) % P.length], ex = B.x - A.x, ey = B.y - A.y, len = Math.hypot(ex, ey);
        if (len < 1e-9) continue;
        let near = Infinity, far = 0, side = 0, over = true;
        for (const v of remnant) {
          const t = ((v.x - A.x) * ex + (v.y - A.y) * ey) / (len * len), d = ((v.x - A.x) * -ey + (v.y - A.y) * ex) / len;
          if (t < 0 || t > 1) { over = false; break; }
          near = Math.min(near, Math.abs(d)); far = Math.max(far, Math.abs(d)); side += d;
        }
        if (!over || near > reach || (best && best.near <= near)) continue;
        best = { k, A, B, near, far, nx: (-ey / len) * Math.sign(side), ny: (ex / len) * Math.sign(side) };
      }
    });
    if (!best) continue;
    const { k, A, B, far, nx, ny } = best, deep = far + joint;
    // (deduped to a hair: the outline's own crossing of the edge sits 1e-5 in off the edge's end)
    const ground = dedupePolygon(polygonIntersection([A, B, { x: B.x + nx * deep, y: B.y + ny * deep }, { x: A.x + nx * deep, y: A.y + ny * deep }], board), REMNANT_WELD_IN);
    if (ground.length < 3 || overlapArea(ground, remnant) < 0.9 * Math.abs(signedArea(remnant))) continue;
    const gb = boxOfPoly(ground);
    if (out.some((b, j) => j !== k && boxesMeet([gb[0] - joint, gb[1] - joint, gb[2] + joint, gb[3] + joint], boxOfPoly(b.polygon)) && polygonDistance(ground, b.polygon) < joint - SEAM_TOLERANCE_IN)) continue;
    const onSeam = (v) => segDist(v, A, B) < REMNANT_WELD_IN;
    const merged = mergeAcrossSeam(out[k].polygon, ground, onSeam);
    if (merged) out[k] = { ...out[k], polygon: merged };
  }
}
export function clipPiecesToBoard(bricks, board, minArea, mergeJoint = 0, fixed = null) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of board) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const edgesNear = boardEdgeIndex(board);
  const out = [], remnants = [];
  for (const b of bricks) {
    // a piece clear of the outline (no edge of it meets an outline edge) with a vertex inside lies wholly inside: kept
    // exactly as built, as the clip below keeps it -- without the clip (MEASURED, seat E 2026-10-10: 52% of a T1 9x12 0.75 in
    // stone-frame Generate was this loop's polygonIntersection, almost all of it on pieces wholly inside)
    const P = b.polygon;
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const p of P) { bx0 = Math.min(bx0, p.x); by0 = Math.min(by0, p.y); bx1 = Math.max(bx1, p.x); by1 = Math.max(by1, p.y); }
    const near = edgesNear(bx0 - BOARD_CLEAR_EPS_IN, by0 - BOARD_CLEAR_EPS_IN, bx1 + BOARD_CLEAR_EPS_IN, by1 + BOARD_CLEAR_EPS_IN);
    let clear = true;
    for (const k of near) {
      const c = board[k], d = board[(k + 1) % board.length];
      for (let i = 0; clear && i < P.length; i++) if (segsMeet(P[i], P[(i + 1) % P.length], c, d, BOARD_CLEAR_EPS_IN)) clear = false;
      if (!clear) break;
    }
    if (clear && pointInPolygon(P[0].x, P[0].y, board)) { out.push(b); continue; }
    const area = Math.abs(signedArea(b.polygon));
    const inside = polygonIntersection(b.polygon, board);
    const kept = inside.length >= 3 ? Math.abs(signedArea(inside)) : 0;
    if (area - kept <= BOARD_CLIP_TOLERANCE_SQIN && b.polygon.every((p) => p.x >= x0 - 1e-6 && p.x <= x1 + 1e-6 && p.y >= y0 - 1e-6 && p.y <= y1 + 1e-6)) { out.push(b); continue; }
    if (kept >= minArea) out.push({ ...b, polygon: inside });
    // frame-mirror: a piece ALREADY under the floor before the clip was kept on purpose (the yield's "a small piece beats a
    // hole", a fan's end slice); the clip trims it like any other while it keeps most of itself -- MEASURED the coverage
    // matrix, template_8 7x9 1.25 in: a fan's first slice, 0.099 sq in under the 0.104 floor, lost 0.015 to the outline
    // and dropped, 0.2 of a brick face bare
    else if (mergeJoint > 0 && area < minArea && kept >= BOARD_CLIP_KEEP_SHARE * area) out.push({ ...b, polygon: inside });
    else if (mergeJoint > 0 && kept > 0) remnants.push(inside);
  }
  if (remnants.length) mergeBoardRemnants(out, remnants, board, mergeJoint, fixed);
  return out;
}

/** T86 item 16f (B1): an innermost-row piece next to a bare tip (tip-fill.js bareTips) is laid DEEPER into it: the piece's
 *  inner-edge vertices (depth d1 from its own source primitive) are pushed on along that primitive's depth direction --
 *  the same column, longer. Its part past d1 is kept where it lies in the tip on ITS side of the tip's bisector (the medial
 *  line through the apex), half a joint off it, before the zone's base, and a joint off every wall brick (the zone's
 *  blockers: the wall is never dropped). That extension is spliced onto the piece (mergeAcrossSeam); a refused splice
 *  falls back to the twin minus everything past d1 that is not the extension (twinMinusBeyond, differences only); a
 *  refused fallback keeps the piece as laid. The two sides meet at the medial line like any neck. A fan / quoin piece is
 *  not lengthened (it has no single depth direction).
 *  The frame's OWN fan slices near a tip are blockers too, grown by a joint like the wall's (seat D, 2026-10-08, MEASURED: a
 *  tip is judged bare against the wall only; on T11 butt_frame 0.75 in the corner fan already held it, the run's extension
 *  took it, the fan yielded to the extension at the medial split and the split trimmed the extension back -- 0.17 sq in
 *  bare). An extension takes only ground no piece holds. */
function fillTips(bricks, tipRow, zones, set, enriched, reach) {
  const { start, count, sources, d1 } = tipRow;
  const J = set.grout.widthIn, half = J / 2;
  const areaOf = (p) => (p && p.length >= 3 ? Math.abs(signedArea(p)) : 0);
  const fanBlockers = new Map(zones.map((z) => [z, bricks
    .filter((b) => b.fan && b.polygon.some((p) => Math.hypot(p.x - z.apex.x, p.y - z.apex.y) < z.depthIn + reach + set.brickLengthIn))
    .map((b) => offsetPathInward(b.polygon, J, -inwardSignFor(b.polygon)))]));
  for (let k = 0; k < count; k++) {
    const src = sources[k];
    if (!(src >= 0)) continue;
    const b = bricks[start + k], depth = sourceDepth(enriched[src]);
    const P = b.polygon, m = P.length, atD1 = P.map((p) => Math.abs(depth(p) - d1) < 1e-4);
    if (!atD1.some(Boolean)) continue;
    const c = P.reduce((acc, p) => ({ x: acc.x + p.x / m, y: acc.y + p.y / m }), { x: 0, y: 0 });
    for (const z of zones) {
      if (!P.some((p) => Math.hypot(p.x - z.apex.x, p.y - z.apex.y) < z.depthIn + reach + set.brickLengthIn)) continue;
      // the piece, its sides extended past d1 (an inner-edge vertex next to a side edge moves along THAT edge; one inside a
      // curved inner edge along the depth direction) -- the same column, longer
      const deep = P.map((p, i) => {
        if (!atD1[i]) return p;
        const ni = [(i - 1 + m) % m, (i + 1) % m].find((q) => !atD1[q]);
        let d;
        if (ni !== undefined) d = { x: p.x - P[ni].x, y: p.y - P[ni].y };
        else { const h = 1e-5; d = { x: depth({ x: p.x + h, y: p.y }) - depth({ x: p.x - h, y: p.y }), y: depth({ x: p.x, y: p.y + h }) - depth({ x: p.x, y: p.y - h }) }; }
        const l = Math.hypot(d.x, d.y) || 1;
        return { x: p.x + (d.x / l) * reach, y: p.y + (d.y / l) * reach };
      });
      // the extension: past d1, before the zone's base, on this piece's side of the tip's bisector half a joint off it
      const nx = -z.dir.y, ny = z.dir.x, side = Math.sign((c.x - z.apex.x) * nx + (c.y - z.apex.y) * ny) || 1;
      const baseLine = { point: { x: z.apex.x + z.dir.x * z.depthIn, y: z.apex.y + z.dir.y * z.depthIn }, dirX: nx, dirY: ny };
      const sideLine = { point: { x: z.apex.x + nx * side * half, y: z.apex.y + ny * side * half }, dirX: z.dir.x, dirY: z.dir.y };
      // only a piece the tip lies near takes part: one of its inner-edge vertices within a brick length of the zone (a column
      // that does not truly meet the tip is refused by the merge)
      const zoneDist = (p) => { if (pointInPolygon(p.x, p.y, z.polygon)) return 0; let d = Infinity; const Z = z.polygon; for (let q = 0; q < Z.length; q++) { const a = Z[q], b2 = Z[(q + 1) % Z.length], ex = b2.x - a.x, ey = b2.y - a.y, l = ex * ex + ey * ey || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l)); d = Math.min(d, Math.hypot(a.x + t * ex - p.x, a.y + t * ey - p.y)); } return d; };
      if (!P.some((p, i) => atD1[i] && zoneDist(p) <= set.brickLengthIn)) continue;
      let ext = clipToField(deep, (p) => d1 - depth(p));
      // inside the zone itself (taken toward the band past the strip between the row and the wall region)
      const zoneReach = clipToHalfPlane(offsetPathInward(z.polygon, 2 * J, -inwardSignFor(z.polygon)), baseLine, z.apex); // past d1: the depth clip above sets the seam exactly
      ext = zoneReach.length >= 3 ? polygonIntersection(ext, zoneReach) : [];
      ext = clipToHalfPlane(ext, baseLine, z.apex);
      ext = clipToHalfPlane(ext, sideLine, { x: z.apex.x + nx * side, y: z.apex.y + ny * side });
      // T86 item 16f: a joint off every wall brick near the tip (z.blockers) -- the part still touching the row's seam
      for (const w of [...(z.blockers || []), ...fanBlockers.get(z)]) {
        if (areaOf(ext) < 1e-5) break;
        const parts = polygonDifference(ext, w).filter((q) => q.some((p) => Math.abs(depth(p) - d1) < 1e-4));
        const next = parts.length ? parts.reduce((a, q) => (areaOf(q) > areaOf(a) ? q : a)) : [];
        // a difference that GAINS area has failed (geometry.js KNOWN LIMITATION): no fill rather than a wrong one
        if (areaOf(next) > areaOf(ext) + 1e-6) { ext = []; break; }
        // an extension that would WRAP a blocker (what is left still reaches round it: the blocker meets its convex hull) is
        // not laid -- the strip it keeps beside the blocker is a thin tongue, Fred's short grain (advisor, 2026-10-07: T14 1.5 in)
        if (next.length >= 3 && areaOf(next) < areaOf(ext) - 1e-6 && areaOf(polygonIntersection(convexHull(next), w)) > WRAP_MIN_SQIN) { ext = []; break; }
        ext = next;
      }
      ext = dedupePolygon(ext);
      if (areaOf(ext) < 1e-5) continue;
      const merged = mergeAcrossSeam(bricks[start + k].polygon, ext, (p) => Math.abs(depth(p) - d1) < 1e-4)
        || twinMinusBeyond(deep, ext, bricks[start + k].polygon, depth, d1);
      if (merged) bricks[start + k] = { ...bricks[start + k], polygon: merged };
    }
  }
}

/** T86 item 16f: a blocker overlapping an extension's convex hull by more than this is wrapped, not trimmed (sq in). */
const WRAP_MIN_SQIN = 1e-5;
/** The convex hull of a point set (monotone chain), counter-clockwise. */
function convexHull(points) {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y), cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], hi = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of pts.reverse()) { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

/** T86 item 16f: the fallback when the splice is refused -- the piece's deeper twin minus everything past the seam (d1)
 *  that is not the extension, by differences only. null unless that is ONE simple polygon with both areas. */
function twinMinusBeyond(deep, ext, piece, depth, d1) {
  const areaOf = (p) => (p && p.length >= 3 ? Math.abs(signedArea(p)) : 0);
  let out = deep;
  for (const cut of polygonDifference(clipToField(deep, (p) => d1 - depth(p)), ext)) {
    const parts = polygonDifference(out, cut).filter((q) => areaOf(q) > 1e-6);
    if (parts.length !== 1) return null;
    out = parts[0];
  }
  out = dedupePolygon(out);
  const target = areaOf(piece) + areaOf(ext);
  return out.length >= 3 && isSimplePolygon(out) && Math.abs(areaOf(out) - target) < TWIN_AREA_TOL * target ? out : null;
}
/** How far the fallback's area may stray from piece + extension (the twin's own seam is clipped, not shared). */
const TWIN_AREA_TOL = 0.02;

/** `piece` and `ext` share a seam (a run of `piece`'s vertices on it, and `ext`'s own run on it, between two of `piece`'s):
 *  the one polygon covering both -- `piece`'s outline with `ext`'s outer path spliced in between its two seam ends. null
 *  when the two do not join as declared (the result must be simple and have both areas). */
function mergeAcrossSeam(piece, ext, onSeam) {
  const areaOf = (p) => Math.abs(signedArea(p));
  const n = ext.length, seamE = ext.map(onSeam);
  if (seamE.every(Boolean) || !seamE.some(Boolean)) return null;
  // ext's outer path: from the last seam vertex before a non-seam run, around the non-seam vertices, to the next seam vertex
  const firstOut = seamE.findIndex((v, i) => !v && seamE[(i - 1 + n) % n]);
  if (firstOut < 0) return null;
  const path = [ext[(firstOut - 1 + n) % n]];
  let i = firstOut;
  while (!seamE[i]) { path.push(ext[i]); i = (i + 1) % n; }
  path.push(ext[i]); // path: seam end A, the outer vertices, seam end B
  const A = path[0], B = path[path.length - 1];
  // insert the path into `piece` on the edge (or vertex) where A and B sit, in either direction; keep the valid one
  const m = piece.length;
  const segDist = (p, a, b) => { const ex = b.x - a.x, ey = b.y - a.y, l = ex * ex + ey * ey || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l)); return { d: Math.hypot(a.x + t * ex - p.x, a.y + t * ey - p.y), t }; };
  const locate = (p) => { let best = null; for (let e = 0; e < m; e++) { const r = segDist(p, piece[e], piece[(e + 1) % m]); if (!best || r.d < best.d) best = { e, t: r.t, d: r.d }; } return best; };
  const la = locate(A), lb = locate(B);
  if (la.d > 1e-4 || lb.d > 1e-4) return null;
  const target = areaOf(piece) + areaOf(ext);
  // the outline with piece's stretch from P forward to Q replaced by `inner` (P ... Q, the extension's outer path)
  const build = (P, Q, inner) => {
    const out = [inner[inner.length - 1]]; // Q
    const steps = P.e === Q.e && P.t <= Q.t ? m : (P.e - Q.e + m) % m; // vertices from Q's edge end round to P's edge start
    for (let s = 1; s <= steps; s++) out.push(piece[(Q.e + s) % m]);
    out.push(...inner.slice(0, -1)); // P, then the outer vertices
    return dedupePolygon(out);
  };
  for (const cand of [build(la, lb, path), build(lb, la, [...path].reverse())]) {
    if (cand.length >= 3 && isSimplePolygon(cand) && Math.abs(areaOf(cand) - target) < 1e-4 * Math.max(1, target)) return cand;
  }
  return null;
}

/** T86 16(c) part 2 (Fred's T18 / T19 / T14 necks): where the board is narrower than twice the band, a row's pieces from
 *  OPPOSITE sides lay over the same ground (each is built from its own primitive with no knowledge of the other).
 *  Declared rule: every point of the band area belongs to the piece whose OWN depth there is smallest -- depth from
 *  the primitive the piece was offset from, exactly as it was built (sourceDepth) -- i.e. the side of the medial line
 *  it lies on; ties go to the lower source index (seed-stable). Each side stops half the set's grout joint short of
 *  the line (advisor, from seat A's Fusion e2e: a 0-gap seam becomes zero-area sliver profiles in the Bricks sketch),
 *  so the seam is a joint like any other. Each piece is cut against the ORIGINAL pieces it
 *  conflicts with, never against already-cut ones, so no region is handed round a cycle (attempt A, WORK-LOG) and
 *  the smallest-depth piece always keeps its ground. The one ground that goes: a far piece's tongue left past the
 *  line inside a near-side joint, cut off from its own piece (MEASURED on the 171-case sweep: every gap that opens
 *  is narrower than the same board's widest existing joint -- it is joint, not a hole). Conflicting = two pieces that overlap by more than
 *  MEDIAL_OVERLAP_SQIN and are either two runs of different source primitives -- across a neck, or (T86 item 21b)
 *  joint neighbours whose corner pieces reach past their mitre, which IS their medial line -- or a corner's fan slice
 *  against a run or a quoin: the fan is the filler and yields, by declaration, everything the other covers plus a
 *  joint (a fan's own dropped fillet gives no usable depth past the fillet's centre).
 *  A piece no conflict touches is returned as the same object (clean boards are byte-identical). Under-size pieces
 *  after the cut: see the drop loop below. */
const MEDIAL_OVERLAP_SQIN = 1e-4;
const FAN = -1; // origins src of a joint's fan slice (primitive-ribbon kiteFan)
const ribbonKeyOf = (bandIndex, row) => `${bandIndex}:${row}`; // a band row's ribbon key (quoinRibbons, opts.blockOff)
const QUOIN = -2; // a block corner's quoin (a declared corner owner); -3 is an area band's stone, never cut here
/** Fred 2026-10-10 (his board "Armor": a Quoin frame with 2 bands laid; a joint missing at a corner, dark squares with a
 *  grout colour): every band's ribbon laid its OWN quoin square (QUOIN_SET's unit, 1.1 in) at its own corner, so an inner
 *  band's square lay over the outer one (T3 7x10 1 in mixed: 2.67 sq in overlap; the even-odd grout painted it). The
 *  rule: the outermost ribbon at a corner keeps the square; each further ribbon's corner piece is an L -- its own square
 *  minus the square of the ribbon just outside it grown by one joint -- that wraps that square's inner corner, its arms
 *  along that square's inner faces. The ribbon's runs already stop one joint off its own square's far faces, which are
 *  the L's ends. A corner where the outer ribbon laid no square (its corner fell back to the mitre) keeps the inner
 *  square as before. */
const QUOIN_INNER_WRAP = 'L';
/** QUOIN_INNER_WRAP: each later ribbon's quoin (by the corner it sits at: its square's corner vertex, within 1.5 blocks
 *  of the outer one's) becomes its square minus the outer square grown by `joint` (geometry polygonDifference) */
function wrapInnerQuoins(bricks, ribbons, joint) {
  for (let r = 1; r < ribbons.length; r++) for (const q of ribbons[r]) {
    let outer = null, best = Infinity;
    for (let k = r - 1; k >= 0 && !outer; k--) for (const o of ribbons[k]) {
      // its size: the side of a square of its area (a square's own side; a curved block's first edge is one arc step)
      const d = Math.hypot(o.square[0].x - q.square[0].x, o.square[0].y - q.square[0].y), size = Math.sqrt(Math.abs(signedArea(o.square)));
      if (d < 1.5 * size && d < best) { best = d; outer = o; } // a deep band puts its corner up to ~1.4 sizes in (T5 9x12 1 in)
    }
    if (!outer) continue;
    q.wrapped = true;
    const grown = offsetPathInward(outer.square, joint, -inwardSignFor(outer.square));
    const pieces = polygonDifference(q.square, grown);
    const L = (pieces || []).filter((p) => p && p.length >= 3).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0];
    if (L && !(pieces && pieces.holeIgnored)) bricks[q.at] = { ...bricks[q.at], polygon: L };
  }
}
/** Nothing lays under a quoin (Fred: "a joint all round every piece, no overlaps"): a band whose own corner could not take
 *  a square or an L (its run too short for a block, an arc or a reflex corner: the mitre / fan fallback) laid its corner
 *  pieces inside the quoin of a band outside it (MEASURED T5 9x12 0.75 in three_band: 28 overlaps, 1.05 sq in). Each such
 *  piece that OVERLAPS a quoin (more than MEDIAL_OVERLAP_SQIN of the quoin itself) has it, grown by one joint, cut out of
 *  it (the largest part kept); under the stack's floor it drops. A piece only within a joint of a quoin is not under it
 *  and lays as before (MEASURED T5 9x12 1.5 in mixed_bands: testing the grown quoin dropped an outer run piece that sits
 *  0.01 in off band 2's L, a 0.149 sq in bare patch main never had). A part left under the floor MERGES into its
 *  row neighbour (advisor 2026-10-10, as rubble / ashlar grow a block over a sliver): the neighbour becomes the hull of
 *  both, the quoins (grown by a joint) cut out again, when that meets no other piece; with no such neighbour it drops.
 *  Returns the kept indices (bricks and their origins stay in step). */
const boxOfPoly = (p) => [Math.min(...p.map((v) => v.x)), Math.min(...p.map((v) => v.y)), Math.max(...p.map((v) => v.x)), Math.max(...p.map((v) => v.y))];
const boxesMeet = (a, b) => !(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]);
const overlapArea = (a, b) => Math.abs(signedArea(polygonIntersection(a, b)) || 0);
const largestOf = (parts) => (parts || []).filter((p) => p && p.length >= 3).sort((a, c) => Math.abs(signedArea(c)) - Math.abs(signedArea(a)))[0] || null;
/** corner-stones-full-size: how far inside a corner stone's joint a piece beside it may sit and stay as laid -- the chord sag
 *  of a piece on an arc (tests/bricks-joint-rule.test.js ARC_SAG_IN, the joint rule's own floor). */
const STONE_JOINT_SAG_IN = 0.004;
/** A piece's under-floor remnant merged into a neighbour (seat E 2026-10-10, the advisor's rule: as rubble / ashlar grow a
 *  block over a sliver): for each candidate index `j` in order, the hull of the remnant and `pieces[j]`, `clear`ed again
 *  (the cutter that left the remnant, grown by its joint) and every other laid piece it meets (`live(k)`), grown by
 *  `joint`, cut out of it (MEASURED T11 7x9 1.5 in: a gable triangle's hull bulged 0.001 sq in past the joint), taken
 *  when it is no smaller than the neighbour and overlaps nothing. Returns { j, polygon } or null (the remnant drops).
 *  cutUnderQuoins' remnants. */
function mergeRemnant(remnant, pieces, candidates, clear, live, joint) {
  const meets = (p, k, j) => k !== j && live(k) && boxesMeet(boxOfPoly(p), boxOfPoly(pieces[k].polygon)) && overlapArea(p, pieces[k].polygon) > MEDIAL_OVERLAP_SQIN;
  for (const j of candidates) {
    let merged = clear(convexHull([...remnant, ...pieces[j].polygon]));
    for (let k = 0; k < pieces.length && merged; k++) {
      if (meets(merged, k, j)) merged = largestOf(polygonDifference(merged, offsetPathInward(pieces[k].polygon, joint, -inwardSignFor(pieces[k].polygon))));
    }
    if (!merged || merged.length < 3 || Math.abs(signedArea(merged)) < Math.abs(signedArea(pieces[j].polygon)) - 1e-9) continue;
    // it must hold the remnant (a neighbour beyond the quoin: the cut kept the neighbour's side and lost the remnant --
    // MEASURED T6 7x9 1 in recessed_panel, the tab slot's band-2 piece "merged" into the run past the block)
    if (overlapArea(merged, remnant) < 0.9 * Math.abs(signedArea(remnant))) continue;
    if (!pieces.some((b, k) => meets(merged, k, j))) return { j, polygon: merged };
  }
  return null;
}
const FIT_TIE_SQIN = 1e-6; // two neighbours' fits nearer than this are a tie (the lower index, as before)

/** Fred 2027-01-01, the SEAM rule ("so bricks don't break in the real world"): no laid piece spans a change of course
 *  direction. Where a curved course (an arc's run, a fan) meets the straight course beside a corner stone, the two ran on to
 *  a slanted mitre: the curve's end pieces bent down beside the stone and the mitre cut the soldiers' tops at a slant
 *  (MEASURED template_18 4.5x6.5 three_band_quoin 0.5 in, both bottom corners: primitive-ribbon.js ribbonJoints' mitreLine(o, q)
 *  between the bottom line's run and the neck arc's, the side line and the shoulder arc dead at that row's depth). The joint
 *  is ONE straight line carrying on a face of the stone, and the lay picks which (no setting):
 *   - level: along the stone's inner edge (its top, seen from the straight course): the curve stops on it, and the straight
 *     course's pieces under it rise square to it;
 *   - upright: along the stone's side face: a curve piece that crosses it is cut in two by a joint there.
 *  Only the two runs of ONE row are joined this way (the curve's pieces of the straight course's own top row), and never
 *  past the straight side's own end. `order` is the tie-break; a pick is scored [pieces over the ceiling, straight pieces
 *  not cut square, pieces cut] -- the least wins. Not a pick: one that overlaps a piece, one that leaves a piece with no
 *  room for the smallest face, a level joint whose given-up ground no straight piece rises into. No pick: the pieces stay. */
export const COURSE_SEAM_RULES = Object.freeze({
  order: Object.freeze(['level', 'upright']),
  reachOfStone: 1, // the curve is read this many stone lengths along the straight course, past the stone
  dipSqIn: 1e-4, // a curve piece reaches below the stone's edge by more ground than this: the two courses share a joint here
  squareShare: 0.97, // a straight piece holding less than this of its own column is not cut square
  takenShare: 0.9, // level: the straight pieces rising under the joint take this share of the ground the curve pieces give up
  satOnShare: 0.5, // a straight piece rises to the level joint when the curve held this share of the ground over it
  ceiling: 1.2, // no piece over this x a brick (piece-plan.js CLOSER_MAX_FRACTION)
});
function seamAtCornerStones(bricks, origins, cornerStoneOf, enriched, set, minArea, toContour) {
  const J = set.grout.widthIn, minFace = FAN_MIN_TIP_OF_HEIGHT * set.brickHeightIn, ceil = COURSE_SEAM_RULES.ceiling * set.brickLengthIn * set.brickHeightIn;
  const areaOf = (p) => (p && p.length >= 3 ? Math.abs(signedArea(p)) : 0), n = enriched.length;
  const isStone = new Set(cornerStoneOf.keys());
  for (const [id, k] of cornerStoneOf) {
    const at = bricks.findIndex((b) => b.id === id);
    if (at < 0) continue;
    const stone = bricks[at].polygon;
    for (const [li, fromStart] of [[k, true], [(k - 1 + n) % n, false]]) {
      const line = enriched[li];
      if (!line || line.type !== 'line') continue;
      const C = fromStart ? line.p0 : line.p1, far = fromStart ? line.p1 : line.p0, len = Math.hypot(far.x - C.x, far.y - C.y);
      if (len < 1e-9) continue;
      const t = { x: (far.x - C.x) / len, y: (far.y - C.y) / len }, sOf = (p) => (p.x - C.x) * t.x + (p.y - C.y) * t.y, dOf = (p) => (p.x - C.x) * line.nx + (p.y - C.y) * line.ny;
      const at2 = (s, d) => ({ x: C.x + t.x * s + line.nx * d, y: C.y + t.y * s + line.ny * d });
      const a = Math.max(...stone.map(sOf)), h = Math.max(...stone.map(dOf));
      if (len <= a + J) continue; // the stone holds the whole side: no straight course beside it, so no change of course here
      const reach = Math.min(len, a + COURSE_SEAM_RULES.reachOfStone * a); // ... and never past the straight side's own end
      const zone = [at2(a, 0), at2(reach, 0), at2(reach, h + J), at2(a, h + J)];
      const curved = (i) => { const src = origins[i].src, prim = src >= 0 ? enriched[toContour(src)] : null; return src === FAN || !!(prim && prim.type === 'arc'); };
      // the straight course's top row under the stone's edge, beside the stone ...
      const rowKey = (i) => `${bricks[i].bandIndex}:${bricks[i].rowIndex}`;
      const under = bricks.map((b, i) => i).filter((i) => origins[i].src >= 0 && toContour(origins[i].src) === li && !isStone.has(bricks[i].id)
        && Math.max(...bricks[i].polygon.map(dOf)) <= h + 1e-6 && Math.max(...bricks[i].polygon.map(sOf)) > a && Math.min(...bricks[i].polygon.map(sOf)) < reach);
      if (!under.length) continue;
      const topOf = new Map();
      for (const i of under) topOf.set(rowKey(i), Math.max(topOf.get(rowKey(i)) || 0, ...bricks[i].polygon.map(dOf)));
      const topRow = [...topOf].sort((x, y) => y[1] - x[1])[0][0];
      // ... and the curve's pieces of that SAME row that come down below the stone's edge: the two runs of one row, joined there
      const dips = bricks.map((b, i) => i).filter((i) => !isStone.has(bricks[i].id) && curved(i) && rowKey(i) === topRow && boxesMeet(boxOfPoly(bricks[i].polygon), boxOfPoly(zone))
        && areaOf(polygonIntersection(bricks[i].polygon, zone)) > COURSE_SEAM_RULES.dipSqIn);
      if (!dips.length) continue;
      const column = (i) => { const P = bricks[i].polygon, ss = P.map(sOf), ds = P.map(dOf); return { s0: Math.min(...ss), s1: Math.max(...ss), d0: Math.min(...ds), d1: Math.max(...ds) }; };
      // ... and only those the curve sat on: the ground between a piece's own top and the stone's edge was the curve's
      const satOn = (i) => {
        const c = column(i), rise = [at2(c.s0, c.d1), at2(c.s1, c.d1), at2(c.s1, h), at2(c.s0, h)];
        if (h - c.d1 <= 1e-6) return areaOf(bricks[i].polygon) < COURSE_SEAM_RULES.squareShare * (c.s1 - c.s0) * (c.d1 - c.d0);
        return dips.reduce((sum, j) => sum + areaOf(polygonIntersection(bricks[j].polygon, rise)), 0) >= COURSE_SEAM_RULES.satOnShare * areaOf(rise);
      };
      const soldiers = under.filter((i) => rowKey(i) === topRow && satOn(i));
      const build = {
        level: () => {
          const changed = new Map();
          for (const i of dips) changed.set(i, [clipToHalfPlane(bricks[i].polygon, { point: at2(0, h + J), dirX: t.x, dirY: t.y }, at2(0, h + J + 1))]);
          // the ground a curve piece gives up is a straight piece's to take: ground no piece rises into would lie bare, so that is no pick
          const strips = soldiers.map((i) => { const c = column(i); return [at2(c.s0 - J / 2, 0), at2(c.s1 + J / 2, 0), at2(c.s1 + J / 2, h + J), at2(c.s0 - J / 2, h + J)]; });
          let given = 0, taken = 0;
          for (const i of dips) {
            const low = polygonIntersection(bricks[i].polygon, [at2(a - J, 0), at2(len + J, 0), at2(len + J, h + J), at2(a - J, h + J)]);
            given += areaOf(low); taken += strips.reduce((sum, z) => sum + areaOf(polygonIntersection(low, z)), 0);
          }
          if (taken < COURSE_SEAM_RULES.takenShare * given) return null;
          for (const i of soldiers) { const c = column(i), rect = [at2(c.s0, c.d0), at2(c.s1, c.d0), at2(c.s1, h), at2(c.s0, h)]; changed.set(i, [Math.sign(signedArea(rect)) === Math.sign(signedArea(bricks[i].polygon)) ? rect : rect.reverse()]); }
          return changed;
        },
        upright: () => {
          const changed = new Map();
          for (const i of dips) {
            const P = bricks[i].polygon, side = { dirX: line.nx, dirY: line.ny }, ss = P.map(sOf);
            if (Math.min(...ss) >= a || Math.max(...ss) <= a + J) continue; // it does not cross the stone's side: nothing to cut
            changed.set(i, [clipToHalfPlane(P, { point: at2(a, 0), ...side }, at2(a - 1, 0)), clipToHalfPlane(P, { point: at2(a + J, 0), ...side }, at2(a + J + 1, 0))].sort((x, y) => areaOf(y) - areaOf(x)));
          }
          return changed.size ? changed : null;
        },
      };
      let best = null;
      for (const pick of COURSE_SEAM_RULES.order) {
        const changed = build[pick]();
        if (!changed) continue;
        const parts = [...changed].flatMap(([i, ps]) => ps.map((p) => ({ i, p })));
        const laidParts = parts.filter((x) => areaOf(x.p) >= minArea);
        const others = bricks.map((b, j) => j).filter((j) => !changed.has(j));
        const overlaps = laidParts.some((x, u) => others.some((j) => boxesMeet(boxOfPoly(x.p), boxOfPoly(bricks[j].polygon)) && overlapArea(x.p, bricks[j].polygon) > MEDIAL_OVERLAP_SQIN)
          || laidParts.some((y, v) => v > u && y.i !== x.i && boxesMeet(boxOfPoly(x.p), boxOfPoly(y.p)) && overlapArea(x.p, y.p) > MEDIAL_OVERLAP_SQIN));
        if (overlaps) continue;
        const notSquare = (i) => { const ps = changed.get(i) || [bricks[i].polygon], c = column(i); return areaOf(ps[0]) < COURSE_SEAM_RULES.squareShare * (c.s1 - c.s0) * ((changed.has(i) ? h : c.d1) - c.d0); };
        const score = [laidParts.filter((x) => areaOf(x.p) > ceil).length, parts.filter((x) => areaOf(x.p) > 1e-6 && (areaOf(x.p) < minArea || !discFits(x.p, minFace))).length,
          soldiers.filter(notSquare).length, changed.size];
        if (score[1]) continue; // a pick that leaves a piece with no room for the smallest face is not one: the pieces stay as laid
        const less = (u, v) => { for (let q = 0; q < u.length; q++) if (u[q] !== v[q]) return u[q] < v[q]; return false; };
        if (!best || less(score, best.score)) best = { pick, changed, score };
      }
      if (!best) continue;
      for (const [i, ps] of best.changed) {
        const laid = ps.filter((p) => areaOf(p) >= minArea);
        bricks[i] = { ...bricks[i], polygon: laid[0] || [], courseSeam: best.pick };
        laid.slice(1).forEach((p, x) => { bricks.push({ ...bricks[i], id: `${bricks[i].id}-s${x + 1}`, polygon: p }); origins.push(origins[i]); });
      }
    }
  }
  for (let i = bricks.length - 1; i >= 0; i--) if (bricks[i].polygon.length < 3) { bricks.splice(i, 1); origins.splice(i, 1); }
}
function cutUnderQuoins(bricks, ribbons, joint, minArea, wallZone, intoStones = null, sliverW = 0, besideStones = null, pastSideStones = null, byFit = null, lost = null) {
  const quoins = new Set(ribbons.flat().map((q) => q.at));
  const own = [...quoins].map((at) => bricks[at].polygon);
  const grown = own.map((p) => offsetPathInward(p, joint, -inwardSignFor(p)));
  const gBox = grown.map(boxOfPoly), keep = [], dropped = new Set();
  // corner-stones-full-size: a corner stone longer than its side (`pastSideStones`) stands where the rows were not laid round it -- a piece
  // beside it, not under it, may reach into its joint (MEASURED the joint rule, template_8 6x9 0.75 in quoin_corners: a fan
  // slice 0.003 in off the new top stone; template_5 6x9 1 in: a piece touching a stone on a dead short side). Its joint is
  // cleared too: the test reads the stone a joint round, less the chord sag a piece on an arc may sit inside it (STONE_JOINT_SAG_IN:
  // a piece that near is as laid -- MEASURED 24 of 1008 lays moved off main's without it, pieces 0.001 - 0.003 in inside)
  const tight = new Map((pastSideStones || []).map((at) => { const k = [...quoins].indexOf(at); return [k, offsetPathInward(own[k], Math.max(0, joint - STONE_JOINT_SAG_IN), -inwardSignFor(own[k]))]; }));
  const clearOfQuoins = (poly) => {
    for (let k = 0; k < grown.length && poly; k++) {
      if (!boxesMeet(boxOfPoly(poly), gBox[k]) || overlapArea(poly, tight.get(k) || own[k]) <= MEDIAL_OVERLAP_SQIN) continue;
      poly = largestOf(polygonDifference(poly, grown[k]));
    }
    return poly;
  };
  // every piece is cut first, then the remnants are placed -- a remnant used to merge into its neighbour's UNCUT outline
  // (the size check against it failed when the neighbour was cut too) and then that neighbour's own remnant had no one
  // left: both dropped (MEASURED frame-motifs recessed_panel with quoin corners, T6 7x9 1 in: the two band-2 pieces in
  // the tab's slot, 0.037 sq in each, a 0.086 sq in bare patch)
  const remnants = new Map(); // brick index -> its under-floor part
  // curve-end-wider (`intoStones`: the quoin keys whose stones take the parts a cut leaves beside them -- 'curveEnds' under
  // the 'band' rule, stone-slabs.js curveEndJoinClear; null = none, the cut as before): a band-deep stone on a tight curve
  // cuts a piece of the inner course in TWO, and the smaller part (beside the stone's curve-side face) was lost -- bare
  // ground (MEASURED claude 64 10x14 three_band: 0.031 sq in each side)
  const sideStones = intoStones ? ribbons.flat().filter((q) => intoStones.has(q.key)).map((q) => q.at) : [];
  // corner-stones-full-size (`besideStones`: the brick indices of the corner stones, CORNER_STONE_RULES.absorbSlivers): a piece
  // a full-size corner stone cuts to a sliver or a needle is a remnant the same way (it joins its row neighbour, steps 1 - 4)
  // -- but it never joins the stone (step 5 is the curve-end stones')
  const cutBy = [...sideStones, ...(besideStones || [])];
  const ownAt = [...quoins], extras = []; // [brick index, a part the cut left beside a side stone]
  const rowOf = (b) => `${b.bandIndex}:${b.rowIndex}`, rowWhole = new Map();
  if (sliverW > 0) for (const b of bricks) { const a = Math.abs(signedArea(b.polygon)); if (a > (rowWhole.get(rowOf(b)) || 0)) rowWhole.set(rowOf(b), a); }
  for (let i = 0; i < bricks.length; i++) {
    if (quoins.has(i)) { keep.push(i); continue; }
    const before = bricks[i].polygon, poly = clearOfQuoins(before);
    if (poly === before) { keep.push(i); continue; }
    if (lost) lost.push({ ...bricks[i], polygon: before }); // (the ground it held before the cut: coverLostGround reads what none holds at the end)
    // (`sliverW`, curve-end-wider -- CURVE_END_STONE_RULES absorbSlivers: a piece cut by a curve-end stone to a sliver, no
    // room anywhere for Fred's short grain, is a remnant whatever its area -- MEASURED the sweep, course bricks beside the stones)
    // (and one cut to a needle -- under half its row's whole brick, its narrow end over NEEDLE_END short grains past the last
    // place the disc fits, stone-slabs.js narrowEndOf: MEASURED template_4 10x14 three band, 1.35 bricks, a fan brick cut by
    // the curve stone's face to 0.30 sq in of a 0.72 row, 4.0 x)
    const needle = sliverW > 0 && poly && discFits(poly, sliverW) && Math.abs(signedArea(poly)) < 0.5 * (rowWhole.get(rowOf(bricks[i])) || 0) && narrowEndOf(poly, sliverW) > NEEDLE_END;
    const overAny = (list) => list.some((j) => { const k = ownAt.indexOf(j); return k >= 0 && boxesMeet(boxOfPoly(before), gBox[k]) && overlapArea(before, own[k]) > MEDIAL_OVERLAP_SQIN; });
    const sliver = sliverW > 0 && poly && (needle || !discFits(poly, sliverW)) && discFits(before, sliverW) && overAny(cutBy);
    for (const j of sideStones) {
      const k = ownAt.indexOf(j);
      if (!boxesMeet(boxOfPoly(before), gBox[k]) || overlapArea(before, own[k]) <= MEDIAL_OVERLAP_SQIN) continue;
      const parts = polygonDifference(before, grown[k]).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
      for (const part of parts.slice(1)) { const q = clearOfQuoins(part); if (q && Math.abs(signedArea(q)) > MEDIAL_OVERLAP_SQIN && (!poly || overlapArea(q, poly) <= MEDIAL_OVERLAP_SQIN)) extras.push([i, q]); }
    }
    if (poly && Math.abs(signedArea(poly)) >= minArea && !sliver) { bricks[i] = { ...bricks[i], polygon: poly }; keep.push(i); continue; }
    dropped.add(i);
    if (poly) remnants.set(i, poly);
  }
  // a remnant's row neighbours: same band and row, next in build order, not a quoin (a fan slice takes a fan's remnant);
  // a neighbour that merged into another piece stands for that piece (MEASURED frame-motifs zigzag_band, T8 9x12 1.5 in:
  // the remnant beside one that had joined its own neighbour found no one left, 0.083 sq in bare)
  const absorbed = new Map(); // remnant index -> the piece it joined
  const resolve = (j) => { while (absorbed.has(j)) j = absorbed.get(j); return j; };
  // frame-mirror (Fred 2027-01-01, "consistently predictable"; `byFit`: the frame's own lay, { wrap: its rows are closed }):
  // on a closed row the last piece and the first are neighbours too, and of two neighbours the one the remnant FITS first -- the least ground their hull adds (fitOrder) --
  // not the lower index. MEASURED template_5 9x12 three_band_quoin: the strip under the left top stone joined the side's
  // run, its mirror twin under the right one (whose run starts the contour: piece 0, no neighbour by index) the arc's piece.
  const rowCount = new Map();
  if (byFit && byFit.wrap) for (const b of bricks) rowCount.set(rowOf(b), Math.max(rowCount.get(rowOf(b)) || 0, (b.pieceIndex || 0) + 1));
  const nextTo = (a, b) => { const d = Math.abs(a.pieceIndex - b.pieceIndex), n = rowCount.get(rowOf(a)) || 0; return d === 1 || (n > 2 && d === n - 1); };
  const rowNeighbours = (i, ok) => [...new Set(bricks.map((b, j) => j).filter((j) => j !== i && !quoins.has(j)
    && bricks[j].bandIndex === bricks[i].bandIndex && bricks[j].rowIndex === bricks[i].rowIndex && nextTo(bricks[j], bricks[i])).map(resolve))].filter((j) => j !== i && ok(j));
  const fitOrder = (poly, list, polyOf = (j) => bricks[j].polygon) => (!byFit || list.length < 2 ? list : list.map((j) => [j, Math.abs(signedArea(convexHull([...poly, ...polyOf(j)]))) - Math.abs(signedArea(polyOf(j)))])
    .sort((x, y) => (Math.abs(x[1] - y[1]) > FIT_TIE_SQIN ? x[1] - y[1] : x[0] - y[0])).map(([j]) => j));
  const clear = (p) => { const q = clearOfQuoins(p); return q && wallZone ? largestOf(polygonDifference(q, wallZone)) : q; };
  const laid = (j) => !dropped.has(j) && !remnants.has(j);
  const intoLaid = () => {
    for (const [i, poly] of [...remnants]) {
      const got = mergeRemnant(poly, bricks, fitOrder(poly, rowNeighbours(i, laid)), clear, (k) => k !== i && laid(k), joint);
      if (got) { bricks[got.j] = { ...bricks[got.j], polygon: got.polygon }; remnants.delete(i); absorbed.set(i, got.j); }
    }
  };
  // 1. into a laid neighbour
  intoLaid();
  // 2. what none took: remnants side by side become one piece (laid when it clears the floor)
  for (const [i, poly] of [...remnants]) {
    if (!remnants.has(i)) continue;
    const pieces = bricks.map((b, k) => (remnants.has(k) ? { ...b, polygon: remnants.get(k) } : b));
    const got = mergeRemnant(poly, pieces, fitOrder(poly, rowNeighbours(i, (j) => remnants.has(j)), (j) => pieces[j].polygon), clear, (k) => k !== i && (!dropped.has(k) || remnants.has(k)), joint);
    if (got) { remnants.set(got.j, got.polygon); remnants.delete(i); absorbed.set(i, got.j); }
  }
  for (const [i, poly] of [...remnants]) if (Math.abs(signedArea(poly)) >= minArea) { bricks[i] = { ...bricks[i], polygon: poly }; dropped.delete(i); keep.push(i); remnants.delete(i); }
  // 3. what is still under the floor: a laid neighbour once more (one grown in step 1 or 2)
  intoLaid();
  // 4. last: any laid frame piece it touches, the band outside included (MEASURED frame-motifs recessed_panel with quoin
  // corners, T6 9x12 1 in: two quoins' Ls leave a slot whose band-3 remnants pool to 0.065 sq in, under the 0.067 floor,
  // with no row neighbour left -- the slot's cap above takes it); else it drops
  for (const [i, poly] of [...remnants]) {
    const pb = boxOfPoly(poly), gapTo = (b) => Math.max(0, b[0] - pb[2], pb[0] - b[2]) + Math.max(0, b[1] - pb[3], pb[1] - b[3]);
    const near = bricks.map((b, j) => [j, gapTo(boxOfPoly(b.polygon))]).filter(([j, g]) => j !== i && !quoins.has(j) && laid(j) && g <= 2 * joint).sort((a, b) => a[1] - b[1]).map(([j]) => j);
    const got = mergeRemnant(poly, bricks, near, clear, (k) => k !== i && laid(k), joint);
    if (got) { bricks[got.j] = { ...bricks[got.j], polygon: got.polygon }; remnants.delete(i); absorbed.set(i, got.j); }
  }
  // 5. curve-end-wider: a part left beside a side stone (and a remnant still there) joins that stone -- grown over it, clear of
  // every other piece and of the wall by a joint -- else a laid piece it touches; else it drops
  if (sideStones.length) {
    const clearBut = (j) => (p) => {
      for (let k = 0; k < grown.length && p; k++) {
        if (ownAt[k] === j || !boxesMeet(boxOfPoly(p), gBox[k]) || overlapArea(p, own[k]) <= MEDIAL_OVERLAP_SQIN) continue;
        p = largestOf(polygonDifference(p, grown[k]));
      }
      return p && wallZone ? largestOf(polygonDifference(p, wallZone)) : p;
    };
    for (const [i, poly] of [...extras, ...remnants]) {
      const pb = boxOfPoly(poly), gapTo = (b) => Math.max(0, b[0] - pb[2], pb[0] - b[2]) + Math.max(0, b[1] - pb[3], pb[1] - b[3]);
      let got = null;
      for (const j of sideStones.filter((j) => gapTo(boxOfPoly(bricks[j].polygon)) <= 2 * joint)) {
        got = mergeRemnant(poly, bricks, [j], clearBut(j), (k) => k !== i && k !== j && (laid(k) || quoins.has(k)), joint);
        if (got) break;
      }
      if (!got) {
        const near = bricks.map((b, j) => [j, gapTo(boxOfPoly(b.polygon))]).filter(([j, g]) => j !== i && !quoins.has(j) && laid(j) && g <= 2 * joint).sort((a, b) => a[1] - b[1]).map(([j]) => j);
        got = mergeRemnant(poly, bricks, near, clear, (k) => k !== i && laid(k), joint);
      }
      if (got) { bricks[got.j] = { ...bricks[got.j], polygon: got.polygon }; remnants.delete(i); }
    }
  }
  return keep.filter((i) => !dropped.has(i)).sort((a, b) => a - b);
}
/** corner-stones-full-size (CORNER_STONE_RULES.meet 'crossings'): the points where the outlines of `A` and `B` cross -- an
 *  edge of one crossing an edge of the other inside both, and the middle of a stretch two edges share (two stones on one
 *  short side share its line: their outer edges, and their inner ones, lie on each other). */
function outlineCrossings(A, B) {
  const pts = [], E = 1e-7;
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) {
    const a0 = A[i], a1 = A[(i + 1) % A.length], b0 = B[j], b1 = B[(j + 1) % B.length];
    const rx = a1.x - a0.x, ry = a1.y - a0.y, qx = b1.x - b0.x, qy = b1.y - b0.y, wx = b0.x - a0.x, wy = b0.y - a0.y;
    const lr = Math.hypot(rx, ry), lq = Math.hypot(qx, qy), den = rx * qy - ry * qx;
    if (lr < 1e-9 || lq < 1e-9) continue;
    if (Math.abs(den) > 1e-9 * lr * lq) {
      const t = (wx * qy - wy * qx) / den, u = (wx * ry - wy * rx) / den;
      if (t > E && t < 1 - E && u > E && u < 1 - E) pts.push({ x: a0.x + rx * t, y: a0.y + ry * t });
    } else if (Math.abs(wx * ry - wy * rx) < 1e-6 * lr) { // on one line: the middle of the stretch they share
      const t0 = (wx * rx + wy * ry) / (lr * lr), t1 = ((b1.x - a0.x) * rx + (b1.y - a0.y) * ry) / (lr * lr);
      const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1));
      if ((hi - lo) * lr > 1e-6) pts.push({ x: a0.x + (rx * (lo + hi)) / 2, y: a0.y + (ry * (lo + hi)) / 2 });
    }
  }
  return pts.filter((p, k) => !pts.slice(0, k).some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1e-6));
}
const centroidOf = (P) => { let a = 0, x = 0, y = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], c = p.x * q.y - q.x * p.y; a += c; x += (p.x + q.x) * c; y += (p.y + q.y) * c; } return Math.abs(a) > 1e-12 ? { x: x / (3 * a), y: y / (3 * a) } : { x: P[0].x, y: P[0].y }; };
/** corner-stones-full-size (Fred 2027-01-01, rule 3: "make a joint connecting the intersections"): two corner stones that
 *  overlap are split by ONE straight joint -- the line through the two points where their outlines cross (outlineCrossings:
 *  the two farthest apart), each stone keeping its own side of it, half a joint back. Only the ground the other stone takes
 *  (it, a joint round) is cut off a stone: the rest of it stays as laid. Fewer than two crossings, or no line through them
 *  that leaves the two stones' corners (`refs`, one per stone) on opposite sides: the line through the overlap's middle,
 *  square to the line between the two corners. Two stones closer than a joint are split the same way (their outlines read half a
 *  joint larger). `ats`: the brick indices of the stones; `bricks` is updated in place. `trim` (a brick -> it, trimmed to the outline): applied to each stone first.
 *  Returns the pairs split (additive: the sweep counts them). */
function jointMeetingStones(bricks, ats, joint, refs = [], trim = null) {
  const BIG = 1e3; let pairs = 0;
  // each pair's joint is read from the two stones AS SET, not from what an earlier pair left of them: three or four stones
  // that all overlap (a stone wider than half the board) are parted by the same lines whatever the order (MEASURED plain
  // board 3 x 4, Plain 4x: read from the cut outlines, the later joints ran skew and two stones still overlapped 2.2 sq in)
  const asSet = ats.map((at) => bricks[at].polygon);
  // the outline trims a stone before it is cut (`trim`, rule 2): a stone keeps the largest part a cut leaves, which must be one
  // on the board (MEASURED same board: the 5 in stones hang 2 in off it, and three of the four kept the part off the board)
  if (trim) for (const at of ats) bricks[at] = trim(bricks[at]);
  for (let a = 0; a < ats.length; a++) for (let b = a + 1; b < ats.length; b++) {
    const A = asSet[a], B = asSet[b];
    if (!boxesMeet(boxOfPoly(A), boxOfPoly(B))) continue;
    // (two stones closer than a joint meet too: read half a joint larger each, their joint lands between them)
    const area = (P) => (P.length >= 3 ? Math.abs(signedArea(P)) : 0), grow = (P) => offsetPathInward(P, joint / 2, -inwardSignFor(P));
    const over = area(polygonIntersection(A, B)) > MEDIAL_OVERLAP_SQIN, eA = over ? A : grow(A), eB = over ? B : grow(B);
    const I = over ? polygonIntersection(A, B) : polygonIntersection(eA, eB);
    if (area(I) <= MEDIAL_OVERLAP_SQIN) continue;
    // each stone's own side: its corner's (`refs`; none given: its middle). The crossings' lines, the longest first: the first
    // that leaves the two corners on opposite sides (two stones as wide as their short side are one square: its four sides'
    // middles cross, and only one of the two lines through them parts the corners)
    const cA = refs[a] || centroidOf(A), cB = refs[b] || centroidOf(B), X = outlineCrossings(eA, eB), lines = [];
    for (let i = 0; i < X.length; i++) for (let j = i + 1; j < X.length; j++) { const l = Math.hypot(X[i].x - X[j].x, X[i].y - X[j].y); if (l > 1e-6) lines.push({ l, p: X[i], d: { x: (X[j].x - X[i].x) / l, y: (X[j].y - X[i].y) / l } }); }
    lines.sort((u, v) => v.l - u.l);
    const sideOf = (p, d, c) => (c.x - p.x) * -d.y + (c.y - p.y) * d.x;
    const parts = (ln) => sideOf(ln.p, ln.d, cA) * sideOf(ln.p, ln.d, cB) < -1e-12;
    let { p: p0, d } = lines.find(parts) || {};
    if (!d) { // no crossing line parts them: the line square to the one between the two corners, through the overlap's middle
      const l = Math.hypot(cB.x - cA.x, cB.y - cA.y);
      if (l < 1e-9) continue; // (two stones on one corner: no line between them)
      p0 = centroidOf(I); d = { x: -(cB.y - cA.y) / l, y: (cB.x - cA.x) / l };
    }
    const sA = Math.sign(sideOf(p0, d, cA)) || 1, n = { x: -d.y * sA, y: d.x * sA }; // the line's normal, toward A's side
    // the ground stone `k` gives up: the other stone (a joint round) on the other's side of the line, from half a joint on k's side
    const given = (toward, other) => {
      const o = { x: p0.x + toward.x * (joint / 2), y: p0.y + toward.y * (joint / 2) };
      const half = [{ x: o.x - d.x * BIG, y: o.y - d.y * BIG }, { x: o.x + d.x * BIG, y: o.y + d.y * BIG }, { x: o.x + d.x * BIG - toward.x * BIG, y: o.y + d.y * BIG - toward.y * BIG }, { x: o.x - d.x * BIG - toward.x * BIG, y: o.y - d.y * BIG - toward.y * BIG }];
      return polygonIntersection(half, offsetPathInward(other, joint, -inwardSignFor(other)));
    };
    const gA = given(n, B), gB = given({ x: -n.x, y: -n.y }, A);
    const curA = bricks[ats[a]].polygon, curB = bricks[ats[b]].polygon;
    const nA = gA.length >= 3 ? largestOf(polygonDifference(curA, gA)) : curA, nB = gB.length >= 3 ? largestOf(polygonDifference(curB, gB)) : curB;
    if (!nA || !nB) continue;
    bricks[ats[a]] = { ...bricks[ats[a]], polygon: nA }; bricks[ats[b]] = { ...bricks[ats[b]], polygon: nB };
    pairs++;
  }
  return pairs;
}

/** No bare ground under a corner stone's cut (Fred's rule: no bare ground inside the frame band, and the pieces follow the
 *  outline). A full-size corner stone on a small board stands over pieces of several runs; cutUnderQuoins keeps the LARGEST
 *  part of each cut piece and pools the under-floor remnants by hull, before the medial yield and the board clip have said
 *  whose ground is whose -- so ground inside the board could end with no piece: MEASURED template_18 / template_19 4.5x6.5
 *  plain_soldier_1_quoin at 1.25 in, the wedge between each bottom stone's inner face and the shoulder arc (four shoulder
 *  voussoirs cut through, the parts past the stone 0.02 - 0.04 sq in each, none merged: 0.11 sq in bare a side and the
 *  outline 0.2 in off the nearest piece where a half joint is 0.017).
 *  This pass runs LAST, on the pieces as laid: the ground each cut piece held (`lost`, as it lay before the cut) that is
 *  inside the board, out of the wall's region and a joint clear of every laid piece is bare. Bare parts a joint apart are one
 *  pocket. A pocket is laid as its own piece when it clears the piece floor and has room for the smallest face; else it
 *  joins the laid piece it fits best (mergeRemnant: the least ground added, never a stone -- `fixed`); else it stays bare.
 *  A pocket under COVER_GROUND.minSqIn is joint, not ground. */
export const COVER_GROUND = Object.freeze({
  minSqIn: 0.002, // a bare pocket under this is a grout-wide fleck, not lost ground (the yield's own MEDIAL_HOLE_SQIN)
  fleckSqIn: 1e-4, // a part of a cut under this is numeric dust (MEDIAL_OVERLAP_SQIN)
  holdShare: 0.9, // a pocket built over several parts must hold this share of them (mergeRemnant's own share)
  nudgeIn: 1e-4, // a refused cut is redone with the cutter this much larger (it breaks a shared edge)
  seamShare: 0.5, // a piece that takes a pocket grows by the pocket and at most this share of a joint along the pocket's outline
});
function coverLostGround(pieces, lost, board, wallZone, joint, minArea, minFace, fixed) {
  const areaOf = (p) => (p && p.length >= 3 ? Math.abs(signedArea(p)) : 0);
  const out = pieces.slice();
  const grownOf = (p) => offsetPathInward(p, joint, -inwardSignFor(p));
  const grown = out.map((b) => grownOf(b.polygon)), gBox = grown.map(boxOfPoly);
  // `p` less a laid piece (a joint round, `cutter`). A cut the check refuses hands the part back whole (checkedDifference): cut
  // again with the cutter a hair larger, and a part still over the piece is not bare ground (MEASURED template_2 4.5x6.5
  // plain_soldier_1_quoin: a neck voussoir came back whole, 0.25 sq in of it under the piece that had taken its ground)
  const clearOfPiece = (p, cutter) => checkedDifference(p, cutter).flatMap((q) => (overlapArea(q, cutter) <= COVER_GROUND.fleckSqIn ? [q]
    : polygonDifference(q, offsetPathInward(cutter, COVER_GROUND.nudgeIn, -inwardSignFor(cutter))).filter((r) => overlapArea(r, cutter) <= COVER_GROUND.fleckSqIn)));
  // the parts of `poly` inside the board, out of the wall's region, a joint clear of every laid piece
  const bareOf = (poly) => {
    let parts = polygonIntersectionParts(poly, board).filter((p) => areaOf(p) > COVER_GROUND.fleckSqIn);
    for (let k = 0; k < grown.length && parts.length; k++) {
      parts = parts.flatMap((p) => (boxesMeet(boxOfPoly(p), gBox[k]) ? clearOfPiece(p, grown[k]) : [p])).filter((p) => areaOf(p) > COVER_GROUND.fleckSqIn);
    }
    if (wallZone) parts = parts.flatMap((p) => polygonDifference(p, wallZone)).filter((p) => areaOf(p) > COVER_GROUND.fleckSqIn);
    return parts;
  };
  // a pocket that IS a laid piece, a thousandth of an inch off: the two outlines run along each other all the way round and their
  // intersection reads 0 (MEASURED template_8 9x12 corbelled_cornice_quoin: one 0.22 sq in voussoir laid twice), so its own
  // inner corners are asked too
  const liesOn = (p, q) => { const inner = offsetPathInward(p, joint / 2, inwardSignFor(p)); return inner.filter((v) => pointInPolygon(v.x, v.y, q)).length * 2 > inner.length; };
  const parts = lost.flatMap((b) => bareOf(b.polygon).map((p) => ({ p, from: b })));
  if (!parts.length) return pieces;
  // pockets: parts within a joint of each other (two pieces of one run leave their parts a joint apart)
  const group = parts.map((_, i) => i), find = (i) => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
  const reach = joint + REMNANT_SAG_IN, boxes = parts.map((x) => boxOfPoly(x.p));
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    if (find(i) === find(j) || !boxesMeet([boxes[i][0] - reach, boxes[i][1] - reach, boxes[i][2] + reach, boxes[i][3] + reach], boxes[j])) continue;
    if (overlapArea(parts[i].p, parts[j].p) > COVER_GROUND.fleckSqIn || polygonDistance(parts[i].p, parts[j].p) <= reach) group[find(j)] = find(i);
  }
  const pockets = new Map();
  parts.forEach((x, i) => { const g = find(i); if (!pockets.has(g)) pockets.set(g, []); pockets.get(g).push(x); });
  let placed = 0;
  for (const list of pockets.values()) {
    list.sort((a, b) => areaOf(b.p) - areaOf(a.p));
    let pocket = list[0].p;
    if (list.length > 1) {
      const sum = list.reduce((a, x) => a + areaOf(x.p), 0);
      const whole = largestOf(bareOf(convexHull(list.flatMap((x) => x.p))));
      if (whole && list.reduce((a, x) => a + overlapArea(whole, x.p), 0) >= COVER_GROUND.holdShare * Math.min(sum, areaOf(whole))) pocket = whole;
    }
    // (read again on the pieces as they are NOW: a pocket placed before this one may have taken part of it)
    pocket = placed ? largestOf(bareOf(pocket)) : pocket;
    pocket = pocket ? dedupePolygon(dropSpikes(pocket)) : [];
    if (areaOf(pocket) < COVER_GROUND.minSqIn || !isSimplePolygon(pocket)) continue;
    if (out.some((b) => boxesMeet(boxOfPoly(pocket), boxOfPoly(b.polygon)) && (overlapArea(pocket, b.polygon) > MEDIAL_OVERLAP_SQIN || liesOn(pocket, b.polygon)))) continue; // never over a laid piece
    const pb = boxOfPoly(pocket);
    if (areaOf(pocket) >= minArea && discFits(pocket, minFace)) {
      const from = list[0].from, id = out.some((b) => b.id === from.id) ? `${from.id}-g` : from.id;
      const { fan, fanApex, hubFanAt, fanHub, ornament, ...plain } = from; // eslint-disable-line no-unused-vars
      out.push({ ...plain, id, polygon: pocket });
      grown.push(grownOf(pocket)); gBox.push(boxOfPoly(grown[grown.length - 1]));
      placed++;
      continue;
    }
    // the laid pieces beside it (no stone), the one it fits best first: the least ground their hull adds, then the lower index
    const near = out.map((b, j) => j).filter((j) => !(fixed && fixed(out[j])) && boxesMeet([pb[0] - reach, pb[1] - reach, pb[2] + reach, pb[3] + reach], boxOfPoly(out[j].polygon)) && polygonDistance(pocket, out[j].polygon) <= reach)
      .map((j) => [j, areaOf(convexHull([...pocket, ...out[j].polygon])) - areaOf(out[j].polygon)]).sort((a, b) => (Math.abs(a[1] - b[1]) > FIT_TIE_SQIN ? a[1] - b[1] : a[0] - b[0])).map(([j]) => j);
    const clear = (p) => { let q = largestOf(polygonIntersectionParts(p, board)); if (q && wallZone) q = largestOf(polygonDifference(q, wallZone)); return q; };
    // the piece takes the pocket and the joint between them, no more (its hull may not fill its own curved side), and stays
    // a joint off every other piece (MEASURED template_5 6x9 quoin_corners at 1.5 in: a crumb's merge straightened an arc
    // piece's curved side, 0.04 sq in added for a 0.004 crumb, and closed the joint to the next piece)
    const room = areaOf(pocket) + COVER_GROUND.seamShare * joint * pocket.reduce((a, v, i) => a + Math.hypot(pocket[(i + 1) % pocket.length].x - v.x, pocket[(i + 1) % pocket.length].y - v.y), 0);
    const fits = (j) => {
      const got = mergeRemnant(pocket, out, [j], clear, () => true, joint);
      if (!got || areaOf(got.polygon) > areaOf(out[j].polygon) + room) return null;
      const mb = boxOfPoly(got.polygon);
      // (a seam the piece already had under the joint is its own: the merge may not narrow it)
      const tight = (b) => { const d = polygonDistance(got.polygon, b.polygon); return d < joint - REMNANT_SAG_IN - SEAM_TOLERANCE_IN && d < polygonDistance(out[j].polygon, b.polygon) - SEAM_TOLERANCE_IN; };
      return out.some((b, k) => k !== j && boxesMeet([mb[0] - joint, mb[1] - joint, mb[2] + joint, mb[3] + joint], boxOfPoly(b.polygon)) && tight(b)) ? null : got;
    };
    const got = near.reduce((g, j) => g || fits(j), null);
    if (!got) continue;
    out[got.j] = { ...out[got.j], polygon: got.polygon };
    grown[got.j] = grownOf(got.polygon); gBox[got.j] = boxOfPoly(grown[got.j]);
    placed++;
  }
  return placed ? out : pieces;
}

/** QUOIN_INNER_WRAP: the inner ribbons' corners whose piece (an L by now) still overlaps another quoin -- per ribbon key
 *  (`band:row`), the corner indices `ribbonPieces` lays as the mitre instead (its `blockOff`) */
function cornersThatCannotWrap(bricks, ribbons) {
  const all = ribbons.flat(), off = new Map();
  for (let r = 1; r < ribbons.length; r++) for (const q of ribbons[r]) {
    if (q.corner == null) continue;
    // a CURVED block exists only as the L of an outer band's curved corner (Fred 2026-10-11: it matches the square quoins):
    // an inner band's own kink -- an offset of the contour, no corner outside it -- keeps the mitre (MEASURED T3 7x10
    // 0.75 in three_band: band 2's waist offset turns 56 deg; the matched block reached into the wall as a pentagon)
    if (q.curved && !q.wrapped) { if (!off.has(q.key)) off.set(q.key, new Set()); off.get(q.key).add(q.corner); continue; }
    const p = bricks[q.at].polygon, pb = boxOfPoly(p);
    if (!all.some((o) => o.at !== q.at && boxesMeet(pb, boxOfPoly(bricks[o.at].polygon)) && overlapArea(p, bricks[o.at].polygon) > MEDIAL_OVERLAP_SQIN)) continue;
    if (!off.has(q.key)) off.set(q.key, new Set());
    off.get(q.key).add(q.corner);
  }
  return off;
}
const MEDIAL_HOLE_SQIN = 0.002; // a drop opening less than this (a grout-wide fleck, 0.034 x 0.06 in) is not a hole
const MEDIAL_DROP_PASSES = 16; // a bound on the one-at-a-time drop trials below (T14's X takes 4)
function sourceDepth(prim) {
  if (prim.type === 'line') return (p) => (p.x - prim.p0.x) * prim.nx + (p.y - prim.p0.y) * prim.ny;
  return (p) => prim.radialSign * (prim.r - Math.hypot(p.x - prim.cx, p.y - prim.cy));
}
/** (da - db) scaled by its own gradient: the signed distance (to first order) from p to the medial line da = db,
 *  negative on a's side. Depth differences change at |n_a - n_b| per inch (2 for two facing sides), so the raw
 *  difference would make a half-joint setback a quarter joint wide at a neck. */
const MEDIAL_GRAD_STEP_IN = 1e-5;
function medialDistance(da, db, p) {
  const f = (q) => da(q) - db(q), h = MEDIAL_GRAD_STEP_IN;
  const gx = (f({ x: p.x + h, y: p.y }) - f({ x: p.x - h, y: p.y })) / (2 * h);
  const gy = (f({ x: p.x, y: p.y + h }) - f({ x: p.x, y: p.y - h })) / (2 * h);
  return f(p) / Math.max(Math.hypot(gx, gy), 1e-6);
}
/** `piece` minus `cutter`, checked: a cut may remove only the ground the two share. MEASURED (T18 1.25 in, the joint
 *  rule's shoulder): a cutter that only TOUCHED a piece (shared area 0) came back from polygonDifference as a 0.016 sq in
 *  remnant of a 0.468 sq in voussoir, and its mirror twin came back LARGER than it went in. No shared ground: the
 *  piece is kept whole; a result that disagrees with area(piece) - area(shared) by more than CUT_CHECK_SQIN: the cut is
 *  refused and the piece kept whole (an overlap the sweep sees, never a brick silently lost).
 *  T86 item 12 (seat E, MEASURED over 35,201 cuts -- every template, 7x9 + 9x12, 0.75 to 8 in, single + three band): a
 *  sound cut's error grows with the piece (97.5 % exact to 1e-4 of its area, 99.9 % within 0.31 %), while the failures
 *  the check exists for are wild (10 cuts beyond 3 %, up to 60 %). The absolute limit alone refused 556 sound cuts on
 *  big pieces (life-size T1 9x12 at 3 in: 0.0013 sq in off on a 2.38 sq in piece) and left their overlaps standing
 *  (item 12's "line-arc / arc-arc overlap"). The limit is the larger of CUT_CHECK_SQIN and CUT_CHECK_SHARE of the piece. */
const CUT_CHECK_SQIN = 1e-3;
const CUT_CHECK_SHARE = 0.005;
const SEAM_TOLERANCE_IN = 0.002; // a seam this much under the joint is a joint (arc chords sag ~0.004 in at 1.25 in)
/** The shortest distance between two polygons' outlines (vertex to edge, both ways); 0 when they cross. */
function polygonDistance(A, B) {
  let best = Infinity;
  for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let k = 0; k < Q.length; k++) {
    const u = Q[k], v = Q[(k + 1) % Q.length], dx = v.x - u.x, dy = v.y - u.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / l2));
    best = Math.min(best, Math.hypot(p.x - u.x - t * dx, p.y - u.y - t * dy));
  }
  return best;
}
/** T86 (seat B, the neck seams at big bricks): where piece and cutter share an EDGE exactly (two cutters from the
 *  same run meet at the run's joint, and the piece was already cut along one of them), polygonIntersection and
 *  polygonDifference both miss the overlap -- MEASURED T16 6x9 1.5 in: a 0.013 x 0.004 in tip of the piece inside
 *  the cutter came back untouched (shared 0), and the seam there read 0.022 in. A cut whose result still has a vertex
 *  clearly inside the cutter (deeper than CUT_INSIDE_IN) is redone with the cutter a hair larger (CUT_NUDGE_IN), which
 *  breaks the shared edge; after it the seam is the joint (0.0341 in). */
const CUT_NUDGE_IN = 1e-6;
const CUT_INSIDE_IN = 1e-4;
function checkedDifferenceOnce(piece, cutter) {
  const shared = Math.abs(signedArea(polygonIntersection(piece, cutter)));
  if (shared < 1e-9) return [piece]; // a sharp tip in a joint-wide strip shares ~1e-7 sq in
  const left = polygonDifference(piece, cutter).map((q) => dropSpikes(q)).filter((q) => q.length >= 3); // a spike along the cutter reaches the next piece
  const kept = left.reduce((sum, q) => sum + Math.abs(signedArea(q)), 0);
  const whole = Math.abs(signedArea(piece));
  return Math.abs(kept - (whole - shared)) > Math.max(CUT_CHECK_SQIN, CUT_CHECK_SHARE * whole) ? [piece] : left;
}
function checkedDifference(piece, cutter) {
  const left = checkedDifferenceOnce(piece, cutter);
  const missed = left.some((q) => q.some((p) => pointInPolygon(p.x, p.y, cutter) && polygonDistance([p], cutter) > CUT_INSIDE_IN));
  return missed ? checkedDifferenceOnce(piece, offsetPathInward(cutter, CUT_NUDGE_IN, -inwardSignFor(cutter))) : left;
}

/** T86 item 30 (seat E's sweep, fan slices crossing at 2-8 in): at big depth two corners' fans reach past each other
 *  -- MEASURED every overlapping fan pair (7x9 / 9x12, 0.75-8 in, single soldier) is two DIFFERENT corners' fans, never
 *  one corner's own slices. One corner = the same two live primitives either side (`sides`); a fan from before the
 *  sides were recorded counts as the same corner (the old rule). Two kinds:
 *   - two corners on either side of ONE edge (they share a side): the edge's run is dead between them, and
 *     primitive-ribbon's dropLinesInvertedAmongLive makes them one corner with one fan -- not split here (MEASURED:
 *     splitting the tiny overlaps left between such fans opened 0.3-0.6 sq in bare wedges on T1 / T10 / T12 7x9 4 in);
 *   - two FACING corners (no shared side: across a neck -- T18, T4): split like two runs, each point to the fan whose
 *     corner's nearer side is nearer (fanDepth), each side half a joint short of the line. */
const sameFanCorner = (a, b) => !a.sides || !b.sides || (a.sides[0] === b.sides[0] && a.sides[1] === b.sides[1])
  || a.sides.some((s) => b.sides.includes(s)); // a shared side: not split (see above)
const fanKey = (o) => o.sides[0] * 1e6 + o.sides[1]; // the tie order between two corners' fans (seed-stable)
/** Two corners either side of ONE edge whose fans STILL overlap after the yield are split after all (seat E, 2026-10-08).
 *  The exemption above holds while the edge between them is dead, but a band narrowed to where that edge's run is one
 *  joint (narrowSingleBand, 7eb3df7) keeps the edge alive and the two fans apart -- MEASURED at 8 in: T1 7x9 2 pairs (0.61
 *  sq in each), T5 9x12 6 pairs (up to 1.08 sq in, a slice 93 % covered); T16 / T17 9x12 8 in 29 / 27 pairs. Only a pair
 *  still overlapping more than this share of its smaller slice once the yield is done is split (a post-pass): splitting
 *  every shared-side pair the yield sees (MEASURED) opened 0.3 - 3 sq in wedges on 12 lays (T1 / T10 / T12 7x9 4 in --
 *  item 30's own wedge cases -- whose overlap the runs' yield already resolves). The split goes by each corner's OTHER
 *  side (the shared one ties): a point is the fan's whose own side is nearer, each side half a joint short of the line. */
export const SHARED_SIDE_SPLIT_SHARE = 0.05;
const sharedSideOf = (a, b) => (a && b && a.sides && b.sides && !(a.sides[0] === b.sides[0] && a.sides[1] === b.sides[1])
  ? a.sides.find((s) => b.sides.includes(s)) : undefined);
function splitSharedSideFans(bricks, originOf, primitives, set) {
  const areaOf = (p) => (p.length < 3 ? 0 : Math.abs(signedArea(p)));
  const fans = bricks.map((b, k) => ({ b, k, o: originOf.get(b.id) })).filter((f) => f.b.fan && f.o && f.o.sides);
  const pairs = [];
  for (let x = 0; x < fans.length; x++) for (let y = x + 1; y < fans.length; y++) {
    const s = sharedSideOf(fans[x].o, fans[y].o);
    if (s === undefined) continue;
    const lens = polygonIntersection(fans[x].b.polygon, fans[y].b.polygon);
    if (areaOf(lens) > SHARED_SIDE_SPLIT_SHARE * Math.min(areaOf(fans[x].b.polygon), areaOf(fans[y].b.polygon))) pairs.push([fans[x], fans[y], s]);
  }
  if (!pairs.length) return bricks;
  const depth = primitives.map(sourceDepth), setback = set.grout.widthIn / 2, poly = bricks.map((b) => b.polygon);
  const own = (o, s) => depth[o.sides[0] === s ? o.sides[1] : o.sides[0]];
  const largest = (ps) => ps.reduce((best, q) => (areaOf(q) > areaOf(best) ? q : best), []);
  for (const [i, j, s] of pairs) {
    const gi = offsetPathInward(poly[i.k], 2 * setback, -inwardSignFor(poly[i.k])), gj = offsetPathInward(poly[j.k], 2 * setback, -inwardSignFor(poly[j.k]));
    const di = own(i.o, s), dj = own(j.o, s), iFirst = fanKey(i.o) > fanKey(j.o);
    const takenByJ = clipToField(gj, (p) => medialDistance(dj, di, p) - setback, !iFirst);
    const takenByI = clipToField(gi, (p) => medialDistance(di, dj, p) - setback, iFirst);
    const ni = takenByJ.length >= 3 ? largest(checkedDifference(poly[i.k], takenByJ)) : poly[i.k];
    const nj = takenByI.length >= 3 ? largest(checkedDifference(poly[j.k], takenByI)) : poly[j.k];
    poly[i.k] = ni; poly[j.k] = nj;
  }
  return bricks.map((b, k) => (poly[k] === b.polygon ? b : { ...b, polygon: poly[k] })).filter((b) => b.polygon.length >= 3);
}
/** What one lay's medial cuts share (levelSeamsAtShortSides cuts the same pieces again for every line it tries, most of them
 *  untouched): each answer is kept by the two polygons it was read from, so only the changed pieces are worked out again. */
const medialMemo = () => ({ grown: new WeakMap(), meet: new WeakMap(), taken: new WeakMap(), cut: new WeakMap() });
const remembered = (memo, a, b, read) => {
  let m = memo.get(a);
  if (!m) memo.set(a, (m = new WeakMap()));
  if (!m.has(b)) m.set(b, read());
  return m.get(b);
};
function yieldAtMedialLine(bricks, origins, primitives, set, minArea, memo = medialMemo()) {
  const box = (p) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of p) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); } return [x0, y0, x1, y1]; };
  const boxes = bricks.map((b) => box(b.polygon));
  const conflicts = bricks.map(() => []);
  for (let i = 0; i < bricks.length; i++) {
    const oi = origins[i];
    if (oi.src < QUOIN) continue;
    for (let j = i + 1; j < bricks.length; j++) {
      const oj = origins[j], a = boxes[i], b = boxes[j];
      // the same source = one run's own pieces, or one corner's fan slices (T86 item 30: two corners' fans go on)
      if (oj.src < QUOIN || (oj.src === oi.src && !(oi.src === FAN && !sameFanCorner(oi, oj)))) continue;
      if (Math.min(oi.src, oj.src) === QUOIN && Math.max(oi.src, oj.src) !== FAN) continue; // a run meets a quoin on its cut
      if (oi.src === FAN && oj.src === FAN && sameFanCorner(oi, oj)) continue; // one corner's slices meet on their planned joint
      const reach = set.grout.widthIn; // T86 21b: a pair closer than a joint is a conflict too (touching = a 0-gap seam)
      if (a[2] + reach < b[0] || b[2] + reach < a[0] || a[3] + reach < b[1] || b[3] + reach < a[1]) continue;
      const meet = remembered(memo.meet, bricks[i].polygon, bricks[j].polygon, () => {
        const lens = polygonIntersection(bricks[i].polygon, bricks[j].polygon);
        return { overlapping: lens.length >= 3 && Math.abs(signedArea(lens)) > MEDIAL_OVERLAP_SQIN, gap: null };
      }), { overlapping } = meet;
      // T86 item 30: two corners' fans are split only where they really OVERLAP -- two that merely touch keep their ground
      // (MEASURED: splitting touching fans on T1 / T10 / T12 7x9 at 4 in opened 0.3-0.6 sq in bare wedges)
      if (!overlapping && oi.src === FAN && oj.src === FAN) continue;
      if (!overlapping && (meet.gap ??= polygonDistance(bricks[i].polygon, bricks[j].polygon)) >= set.grout.widthIn - SEAM_TOLERANCE_IN) continue;
      conflicts[i].push(j); conflicts[j].push(i);
    }
  }
  if (!conflicts.some((c) => c.length)) return bricks;
  const depth = primitives.map(sourceDepth);
  // T86 item 30: a fan's depth at p = its corner's nearer side (the fan fills between the two)
  const fanDepth = (o) => (p) => Math.min(depth[o.sides[0]](p), depth[o.sides[1]](p));
  const setback = set.grout.widthIn / 2; // each side stops half the band's joint short of the medial line
  const grown = bricks.map((b, i) => {
    if (!conflicts[i].length) return b.polygon;
    if (!memo.grown.has(b.polygon)) memo.grown.set(b.polygon, offsetPathInward(b.polygon, 2 * setback, -inwardSignFor(b.polygon)));
    return memo.grown.get(b.polygon);
  });
  const cutOne = (i, dropped) => {
    const b = bricks[i];
    if (dropped.has(i)) return [];
    let pieces = [b.polygon];
    const di = origins[i].src >= 0 ? depth[origins[i].src] : null;
    for (const j of conflicts[i]) {
      if (dropped.has(j)) continue;
      if (origins[i].src === FAN && origins[j].src === FAN) { // T86 item 30: two corners' fans split on their medial line
        const dfi = fanDepth(origins[i]), dfj = fanDepth(origins[j]);
        const taken = clipToField(grown[j], (p) => medialDistance(dfj, dfi, p) - setback, fanKey(origins[j]) > fanKey(origins[i]));
        if (taken.length >= 3) pieces = pieces.flatMap((q) => checkedDifference(q, taken));
        continue;
      }
      if (origins[j].src === FAN || origins[i].src === QUOIN) continue; // a run or a quoin keeps its ground against a fan
      if (origins[i].src === FAN) { // a fan yields to a run (or a quoin) all it covers, plus a joint
        pieces = pieces.flatMap((q) => remembered(memo.cut, q, grown[j], () => checkedDifference(q, grown[j])));
        continue;
      }
      // the ground piece j takes from piece i: where j covers it AND j's own depth is smaller (ties: lower source),
      // plus a strip half a joint wide on i's side of the line wherever j comes within half a joint of it (j grown
      // by the setback: at the lens tips j's own edge reaches the line and would otherwise touch i there), so the seam
      // is a joint like any other
      const dj = depth[origins[j].src];
      const taken = remembered(memo.taken, bricks[i].polygon, bricks[j].polygon, () => clipToField(grown[j], (p) => medialDistance(dj, di, p) - setback, origins[j].src > origins[i].src));
      if (taken.length < 3) continue;
      pieces = pieces.flatMap((q) => remembered(memo.cut, q, taken, () => checkedDifference(q, taken)));
    }
    if (pieces.length === 1) return pieces[0];
    // a cut can split a piece; the largest part stays the brick (the rest is a fragment in the other side's joint)
    return pieces.reduce((best, q) => (Math.abs(signedArea(q)) > Math.abs(signedArea(best)) ? q : best), []);
  };
  const areaOf = (poly) => (poly.length < 3 ? 0 : Math.abs(signedArea(poly)));
  // the ground of piece i (its cut) that no other piece covers once the others are re-cut without it
  const orphaned = (i, poly, others) => {
    const bi = box(poly);
    let left = areaOf(poly);
    others.forEach((q, k) => {
      if (k === i || q.length < 3) return;
      const bk = box(q);
      if (bk[2] < bi[0] || bi[2] < bk[0] || bk[3] < bi[1] || bi[3] < bk[1]) return;
      left -= areaOf(polygonIntersection(poly, q));
    });
    return left;
  };
  // A piece the cut leaves under `minArea` (the stack's floor, piece-floor.js) drops, one at a time, smallest first, and the cuts are redone
  // without it so its ground goes to the piece across the line. A drop that would open a hole (the re-cut pieces do
  // not cover the dropped piece's ground -- T14's X: a kite's tip beside the X is its own side's, nobody else's) is
  // undone and the piece stays, under-size: a small piece beats a hole. A sliver whose drop opens
  // less than MEDIAL_HOLE_SQIN still drops: a fleck that size reads as joint, a brick that size does not.
  let dropped = new Set();
  const kept = new Set();
  let cut = bricks.map((b, i) => cutOne(i, dropped));
  for (let pass = 0; pass < MEDIAL_DROP_PASSES; pass++) {
    let smallest = -1, smallestArea = minArea;
    cut.forEach((poly, i) => {
      if (!conflicts[i].length || dropped.has(i) || kept.has(i)) return;
      if (areaOf(poly) < smallestArea) { smallest = i; smallestArea = areaOf(poly); }
    });
    if (smallest < 0) break;
    const trial = new Set([...dropped, smallest]);
    // a piece's cut depends only on its own conflicts, so only the dropped piece's partners change
    const trialCut = cut.slice();
    trialCut[smallest] = [];
    for (const j of conflicts[smallest]) trialCut[j] = cutOne(j, trial);
    if (orphaned(smallest, cut[smallest], trialCut) > MEDIAL_HOLE_SQIN) { kept.add(smallest); continue; }
    dropped = trial; cut = trialCut;
  }
  const out = [];
  bricks.forEach((b, i) => {
    if (dropped.has(i) || cut[i].length < 3) return;
    out.push(cut[i] === b.polygon ? b : { ...b, polygon: cut[i] });
  });
  return out;
}

/** The seam rule with NO corner stone (Fred 2027-01-01: "these need to average their cut so the top one isn't snipping parts of
 *  others", "it can also be a straight line"). At a square corner whose one side is shorter than the straight course beside it is
 *  deep, that side lays no course of its own: the curve beyond it comes down onto the straight course, and the two met on
 *  the medial line (yieldAtMedialLine) -- a curve, so every piece of the straight course was cut at its own slant (MEASURED
 *  template_18 4.5x6.5 single soldier at 1.25 in: the eleven bottom soldiers' tops 0.87 - 1.18 in up). The joint is ONE LEVEL
 *  line at the averaged height of that cut (the cut pieces' ground over their width): the straight course's pieces end
 *  square on it and every other piece stops a joint above it; the medial rule then has nothing to cut there. Each corner is
 *  tried on its own and kept only when the lay is no worse for it: no more pieces under the floor or with no room for the
 *  smallest face than the medial cut leaves, and no more bare ground. Otherwise that corner keeps the medial cut. */
export const SHORT_SIDE_SEAM_RULES = Object.freeze({
  cornerDeg: Object.freeze([80, 100]), // a square corner, give or take
  cutShare: 0.97, // a straight piece the medial rule leaves less than this of is cut by it
  gridIn: 0.02, // the bare-ground check's grid
  bareSqIn: 0.002, // the level line may leave this much more ground bare than the medial cut (MEDIAL_HOLE_SQIN: a fleck reads as joint)
  liftStepIn: 0.03, liftMaxOfDepth: 0.1, // a line that fails at the averaged height is tried higher, this step at a time, by up to this share of the course's depth
});
function levelSeamsAtShortSides(bricks, origins, stoneCorners, stoneIds, enriched, set, minArea, toContour, board, yieldOf) {
  const R = SHORT_SIDE_SEAM_RULES, J = set.grout.widthIn, minFace = FAN_MIN_TIP_OF_HEIGHT * set.brickHeightIn, n = enriched.length;
  const areaOf = (p) => (p && p.length >= 3 ? Math.abs(signedArea(p)) : 0);
  const cosLo = Math.cos((R.cornerDeg[1] * Math.PI) / 180), cosHi = Math.cos((R.cornerDeg[0] * Math.PI) / 180);
  // a straight side's end is a short-side corner: square, no stone, the side past it a line too (its length read below)
  const endOf = (li, atStart) => {
    const k = atStart ? li : (li + 1) % n, line = enriched[li], side = enriched[atStart ? (li - 1 + n) % n : (li + 1) % n];
    if (stoneCorners.has(k) || !side || side.type !== 'line') return null;
    const C = atStart ? line.p0 : line.p1, far = atStart ? line.p1 : line.p0, len = Math.hypot(far.x - C.x, far.y - C.y);
    const sFar = atStart ? side.p0 : side.p1, lenS = Math.hypot(sFar.x - C.x, sFar.y - C.y);
    if (len < 1e-9 || lenS < 1e-9) return null;
    const cosC = ((sFar.x - C.x) * (far.x - C.x) + (sFar.y - C.y) * (far.y - C.y)) / (lenS * len);
    return cosC < cosLo || cosC > cosHi || (sFar.x - C.x) * line.nx + (sFar.y - C.y) * line.ny <= 0 ? null : { lenS };
  };
  const sites = [];
  for (let li = 0; li < n; li++) {
    const line = enriched[li];
    if (!line || line.type !== 'line') continue;
    const ends = [endOf(li, true), endOf(li, false)];
    if (!ends[0] && !ends[1]) continue;
    const C = line.p0, len = Math.hypot(line.p1.x - C.x, line.p1.y - C.y), t = { x: (line.p1.x - C.x) / len, y: (line.p1.y - C.y) / len };
    sites.push({ li, len, ends, t, sOf: (p) => (p.x - C.x) * t.x + (p.y - C.y) * t.y, dOf: (p) => (p.x - C.x) * line.nx + (p.y - C.y) * line.ny,
      at2: (s, d) => ({ x: C.x + t.x * s + line.nx * d, y: C.y + t.y * s + line.ny * d }) });
  }
  // ... and only a side with pieces of its own whose short end lays no course above them (read before any medial cut: most lays have none)
  const plainAt = (i) => !stoneIds.has(bricks[i].id) && bricks[i].polygon.length >= 3;
  const live = sites.filter((z) => {
    const own = bricks.map((b, i) => i).filter((i) => plainAt(i) && origins[i].src >= 0 && toContour(origins[i].src) === z.li);
    if (!own.length) return false;
    z.full = Math.max(...own.flatMap((i) => bricks[i].polygon.map(z.dOf)));
    z.short = z.ends.map((e) => !!e && e.lenS <= z.full + J); // (an end whose side lays a course of its own is a mitred corner, as laid)
    return z.short[0] || z.short[1];
  });
  if (!live.length) return null;
  let base = yieldOf(bricks, origins);
  if (base === bricks) return { bricks: base }; // no medial cut at all
  // the two measures a line is judged on, read over the site's own zone (z.s0 .. z.s1 along the side, z.low .. z.top deep) only
  const zoneBox = (z) => { const b = boxOfPoly([z.at2(z.s0, z.low), z.at2(z.s1, z.low), z.at2(z.s1, z.top), z.at2(z.s0, z.top)]); return [b[0] - J, b[1] - J, b[2] + J, b[3] + J]; };
  const inZone = (list, z) => { const zb = zoneBox(z); return list.filter((b) => b.polygon.length >= 3 && boxesMeet(boxOfPoly(b.polygon), zb)); };
  const underOf = (list, z) => inZone(list, z).filter((b) => !stoneIds.has(b.id) && (areaOf(b.polygon) < minArea || !discFits(b.polygon, minFace))).length;
  const segDist = (q, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l)); return Math.hypot(q.x - a.x - u * dx, q.y - a.y - u * dy); };
  const onBoard = polygonPointTester(board), testerOf = new WeakMap();
  const inPiece = (P) => { if (!testerOf.has(P)) testerOf.set(P, polygonPointTester(P)); return testerOf.get(P); };
  // the zone's ground, inside the board, farther than a joint from every piece (sq in); read no further once over `limit`
  const bareOf = (list, z, over = () => false) => {
    const near = inZone(list, z).map((b) => ({ P: b.polygon, inP: inPiece(b.polygon), box: boxOfPoly(b.polygon) })), reach = J * 1.05;
    let bare = 0, last = null; // the piece that held the last point is asked first: a neighbour point is most often in it too
    const holds = (c, q) => q.x >= c.box[0] - reach && q.x <= c.box[2] + reach && q.y >= c.box[1] - reach && q.y <= c.box[3] + reach
      && (c.inP(q.x, q.y) || c.P.some((a, k) => segDist(q, a, c.P[(k + 1) % c.P.length]) <= reach));
    for (let s = z.s0 + R.gridIn / 2; s < z.s1; s += R.gridIn) for (let d = z.low + R.gridIn / 2; d < z.top; d += R.gridIn) {
      const q = z.at2(s, d);
      if (last && holds(last, q)) continue;
      if (!onBoard(q.x, q.y)) continue;
      const held = near.find((c) => c !== last && holds(c, q));
      if (held) { last = held; continue; }
      bare++;
      if (over(bare * R.gridIn * R.gridIn)) return bare * R.gridIn * R.gridIn;
    }
    return bare * R.gridIn * R.gridIn;
  };
  let cur = bricks, curOrigins = origins, laid = 0, kept = 0;
  for (const z of live) {
    const byId = new Map(base.map((b) => [b.id, b.polygon]));
    const plain = (i) => !stoneIds.has(cur[i].id) && cur[i].polygon.length >= 3;
    const isOwn = (i) => curOrigins[i].src >= 0 && toContour(curOrigins[i].src) === z.li;
    const own = cur.map((b, i) => i).filter((i) => plain(i) && isOwn(i));
    if (!own.length) continue;
    const full = z.full, short = z.short;
    const col = (i) => { const ss = cur[i].polygon.map(z.sOf); return { s0: Math.min(...ss), s1: Math.max(...ss) }; };
    const inHalf = (c) => { const mid = (c.s0 + c.s1) / 2; return (short[0] && mid <= z.len / 2 + 1e-6) || (short[1] && mid >= z.len / 2 - 1e-6); };
    // the pieces the medial rule cut, on the short ends' halves of the straight course
    const cutOnes = own.filter((i) => inHalf(col(i)) && areaOf(byId.get(cur[i].id)) < R.cutShare * areaOf(cur[i].polygon));
    if (!cutOnes.length) continue;
    const curvedAbove = cur.some((b, i) => plain(i) && (curOrigins[i].src === FAN || (curOrigins[i].src >= 0 && enriched[toContour(curOrigins[i].src)].type === 'arc'))
      && cutOnes.some((j) => boxesMeet(boxOfPoly(b.polygon), boxOfPoly(cur[j].polygon)) && overlapArea(b.polygon, cur[j].polygon) > MEDIAL_OVERLAP_SQIN));
    if (!curvedAbove) continue; // no curve comes down onto this course
    const average = cutOnes.reduce((a, i) => a + areaOf(byId.get(cur[i].id)), 0) / cutOnes.reduce((a, i) => a + (col(i).s1 - col(i).s0), 0);
    z.s0 = short[0] ? 0 : Math.min(...cutOnes.map((i) => col(i).s0)) - J / 2; z.s1 = short[1] ? z.len : Math.max(...cutOnes.map((i) => col(i).s1)) + J / 2; z.top = full + J; z.low = Math.max(0, average - 2 * J);
    const cutSet = new Set(cutOnes), B = 4 * (z.len + full), baseUnder = underOf(base, z), baseBare = bareOf(base, z), tooBare = (sqIn) => sqIn - baseBare > R.bareSqIn;
    let done = false;
    // the averaged height first; then a little higher, a step at a time, while the line leaves a piece too small or ground bare
    for (let h = average; !done && h < full - 1e-6 && h <= average + R.liftMaxOfDepth * full; h += R.liftStepIn) {
      if (!(h - J / 2 > minFace)) continue;
      const below = [z.at2(short[0] ? -B : z.s0, -B), z.at2(short[1] ? z.len + B : z.s1, -B), z.at2(short[1] ? z.len + B : z.s1, h + J / 2), z.at2(short[0] ? -B : z.s0, h + J / 2)], belowBox = boxOfPoly(below);
      const wholeSide = short[0] && short[1];
      const next = [], nextOrigins = [];
      cur.forEach((b, i) => {
        let poly = b.polygon;
        if (cutSet.has(i)) poly = clipToHalfPlane(poly, { point: z.at2(0, h - J / 2), dirX: z.t.x, dirY: z.t.y }, z.at2(0, h - J / 2 - 1));
        else if (plain(i) && !isOwn(i) && boxesMeet(boxOfPoly(poly), belowBox) && overlapArea(poly, below) > MEDIAL_OVERLAP_SQIN) {
          const inside = wholeSide || (Math.min(...poly.map(z.sOf)) >= (short[0] ? -B : z.s0) && Math.max(...poly.map(z.sOf)) <= (short[1] ? B : z.s1));
          poly = inside ? clipToHalfPlane(poly, { point: z.at2(0, h + J / 2), dirX: z.t.x, dirY: z.t.y }, z.at2(0, h + J / 2 + 1)) : (largestOf(checkedDifference(poly, below)) || []);
        }
        if (poly === b.polygon) { next.push(b); nextOrigins.push(curOrigins[i]); return; }
        if (areaOf(poly) < MEDIAL_OVERLAP_SQIN) return; // wholly under the line: the straight course has its ground
        next.push({ ...b, polygon: poly, courseSeam: 'level' }); nextOrigins.push(curOrigins[i]);
      });
      const trial = yieldOf(next, nextOrigins);
      if (underOf(trial, z) > baseUnder || tooBare(bareOf(trial, z, tooBare))) continue;
      cur = next; curOrigins = nextOrigins; base = trial; laid++; done = true;
    }
    if (!done) kept++;
  }
  return { bricks: base, laid, kept }; // (the medial cut itself when no line was laid)
}

/**
 * T86 item 28 (Fred, the 3-band preset on a 7x9 at 1.25 in: "make the app do the best result"): the FIT RULE for a
 * band stack. The stack's total depth may take at most BAND_FIT_SHARE of the board's narrowest gap between opposite
 * sides (narrowestGap), so a wall always remains where the board allows. A deeper stack is reduced in the declared
 * order BAND_FIT_STEPS, innermost band first, one step at a time, until it fits:
 *   'row'    -- the innermost course band loses one of its extra rows
 *   'course' -- the innermost area band (herringbone, ...) shrinks to one course
 *   'drop'   -- the innermost band goes
 * The outermost band is never reduced: a board too narrow even for it keeps it as requested (today's lay and its
 * warning); after a reduction that still does not fit, the note says `fits: false`. A stack that fits is laid exactly as requested (no note). Ties into 16(c) part 2: a stack
 * deeper than half the gap is what inverts the innermost ring (the band overrun, a41a0b0).
 */
export const BAND_FIT_SHARE = 1 / 3;
export const BAND_FIT_STEPS = Object.freeze(['row', 'course', 'drop']);

/** The board's narrowest gap between opposite sides: from the middle of every boundary edge, a ray along the inward
 *  normal to the FIRST boundary it meets; the shortest. T86 item 31 (MEASURED: T7 read 0.007 in, T14 0.384, T17 0.345):
 *   - a ray whose first hit is a NEIGHBOURING primitive is a corner's wedge, not a gap: ignored (not continued past it);
 *   - a waist between two REFLEX primitive junctions is crossed by no edge normal (T14's hourglass: every side ray meets
 *     its corner first), so each reflex junction also reads its distance to the NEAREST point of a primitive that is
 *     neither its own nor a neighbour -- counted only where a circle fits across (WAIST_CLEARANCE_SHARE): the segment's
 *     middle at least that share of half its length from every boundary. Nearest, not a bisector ray: T16's junctions
 *     turn 104 deg and their bisectors met the far side 3.90 in away, past the 2.47 in waist. MEASURED (7x9), the
 *     clearance share of each template's nearest junction reading: real waists / necks 0.94-1.0 (T6 T9 T14-T19), a
 *     notch lip read down the board's side to the next edge 0.05-0.35 (T1 T3 T4 T5 T8 T10-T13).
 *  `source[k]` = the primitive that boundary vertex k (and edge k -> k+1) belongs to; omitted, every edge is its own. */
export const WAIST_CLEARANCE_SHARE = 0.9;
/** The halvings that find where a curve's ray changes the primitive it meets (narrowestGap): 2^-30 of an arc step. */
export const GAP_CHANGE_BISECTIONS = 30;
/** narrowestGap, remembered per exact board (the outline's coordinates and sources, keyed by content). It is a pure
 *  O(n^2) function of the board, and every lay AND each of the panel's corner / fan checks recomputed it for the same
 *  board -- MEASURED 2026-10-08 (phone, 4x CPU): 300 ms of a 470-620 ms Brick-tap lay, 81-90 ms of its checks. */
export const GAP_MEMO_MAX = 16;
const _gapMemo = new Map();
export function narrowestGapCached(board, source = board.map((_, k) => k)) {
  const key = board.map((p) => `${p.x},${p.y}`).join(';') + '|' + source.join(',');
  if (_gapMemo.has(key)) return _gapMemo.get(key);
  const gap = narrowestGap(board, source);
  if (_gapMemo.size >= GAP_MEMO_MAX) _gapMemo.delete(_gapMemo.keys().next().value);
  _gapMemo.set(key, gap);
  return gap;
}
export const gapMemoSize = () => _gapMemo.size; // tests
export const clearGapMemo = () => _gapMemo.clear(); // tests
export function narrowestGap(board, source = board.map((_, k) => k)) {
  const n = board.length, m = Math.max(...source) + 1;
  // signedArea is NEGATIVE for a counter-clockwise loop (x right, y up; measured on a unit square), whose inside is
  // on the left of each edge: (-dy, dx)
  const inward = signedArea(board) < 0 ? 1 : -1;
  const neighbours = (p, q) => p !== q && ((p + 1) % m === q || (q + 1) % m === p);
  // (-> { t, src, raw, edge }: the ray's reading -- Infinity when its first hit is a neighbour's, or nothing -- the primitive
  // it met first, the distance to that hit whoever's it is, and its edge; `probe`: a refining ray, which leaves the no-ray-qualifies reading `plain` alone)
  const firstHitOf = (ox, oy, nx, ny, from, skip, probe = false) => {
    let t0 = Infinity, hit = -1;
    for (let j = 0; j < n; j++) {
      if (skip.includes(j)) continue;
      const c = board[j], d = board[(j + 1) % n];
      const ex = d.x - c.x, ey = d.y - c.y;
      const den = nx * ey - ny * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((c.x - ox) * ey - (c.y - oy) * ex) / den; // along the ray
      const u = ((c.x - ox) * ny - (c.y - oy) * nx) / den; // along edge j
      if (t > 1e-6 && u >= 0 && u <= 1 && t < t0) { t0 = t; hit = j; }
    }
    if (hit >= 0 && !probe) plain = Math.min(plain, t0);
    return { t: hit >= 0 && !from.some((p) => neighbours(p, source[hit])) ? t0 : Infinity, src: hit >= 0 ? source[hit] : -1, raw: t0, edge: hit };
  };
  let plain = Infinity; // every first hit, filter or not: the reading when no ray qualifies (a lens, a triangle -- every
  // primitive the others' neighbour)
  const edgeNormal = (k) => {
    const a = board[k], b = board[(k + 1) % n], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    return len < 1e-9 ? null : { x: (-dy / len) * inward, y: (dx / len) * inward, dx, dy };
  };
  const clearance = (x, y) => {
    let c = Infinity;
    for (let k = 0; k < n; k++) {
      const a = board[k], b = board[(k + 1) % n], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
      const w = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
      c = Math.min(c, Math.hypot(x - a.x - w * dx, y - a.y - w * dy));
    }
    return c;
  };
  let best = Infinity;
  const rays = new Array(n).fill(null); // per edge: its middle's ray { nrm, t, src }
  for (let i = 0; i < n; i++) {
    const nrm = edgeNormal(i);
    if (!nrm) continue;
    const a = board[i], b = board[(i + 1) % n];
    rays[i] = { nrm, ...firstHitOf((a.x + b.x) / 2, (a.y + b.y) / 2, nrm.x, nrm.y, [source[i]], [i]) };
    best = Math.min(best, rays[i].t);
  }
  // Frame stress sweep (2027-01-01): along a CURVE the ray's first hit changes primitive somewhere between two of its
  // edges' middles (a neighbour's wedge gives way to the far side, or one far side to another), and the reading jumps
  // there: the shortest reading is AT that change, not at the first edge middle past it. MEASURED (template_21, the spade,
  // 9x12): that first middle read 4.48 - 4.80 in as the board grew by 0.1 in, a saw-tooth of one arc step (128 per arc) on
  // a grazing ray, and the fit rule kept 1, all, 1, 1, 1, all ... bands. So between two adjoining edges of one curve whose
  // rays meet different primitives the change is found by bisection (the point along the two half edges, the normal turned
  // evenly from one edge's to the other's) and read from both of its sides.
  // ... and where the change is the ray passing the JUNCTION of the two primitives it meets, that junction is a point of
  // both: the reading to it counts when either of them is no neighbour (MEASURED, the spade: the ray leaves the neighbouring
  // lobe at its junction with the far one, which it then meets at a graze -- on the far side's first chord, or 0.04 in
  // further when that chord leans away, by the arc steps again; the junction itself reads the same either way)
  const adjoins = (edge, src) => edge >= 0 && (source[(edge + 1) % n] === src || source[(edge - 1 + n) % n] === src);
  const atJunction = (near, far, from) => (far.src >= 0 && far.src !== from && !neighbours(from, far.src) && adjoins(near.edge, far.src) ? near.raw : Infinity);
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n, A = rays[i], B = rays[k];
    if (!A || !B || source[i] !== source[k] || A.src === B.src) continue;
    const a = board[i], v = board[k], b = board[(k + 1) % n], m0 = { x: (a.x + v.x) / 2, y: (a.y + v.y) / 2 }, m1 = { x: (v.x + b.x) / 2, y: (v.y + b.y) / 2 };
    const at = (s) => {
      const p = s < 0.5 ? { x: m0.x + (v.x - m0.x) * 2 * s, y: m0.y + (v.y - m0.y) * 2 * s } : { x: v.x + (m1.x - v.x) * (2 * s - 1), y: v.y + (m1.y - v.y) * (2 * s - 1) };
      const nx = A.nrm.x + (B.nrm.x - A.nrm.x) * s, ny = A.nrm.y + (B.nrm.y - A.nrm.y) * s, l = Math.hypot(nx, ny) || 1;
      return firstHitOf(p.x, p.y, nx / l, ny / l, [source[i]], [i, k], true);
    };
    let lo = 0, hi = 1, L = A, R = B;
    for (let it = 0; it < GAP_CHANGE_BISECTIONS; it++) {
      const mid = (lo + hi) / 2, r = at(mid);
      if (r.src === A.src) { lo = mid; L = r; } else { hi = mid; R = r; }
    }
    best = Math.min(best, L.t, R.t, atJunction(L, R, source[i]), atJunction(R, L, source[i]));
  }
  for (let v = 0; v < n; v++) {
    const pv = (v - 1 + n) % n;
    if (source[pv] === source[v]) continue; // a primitive junction only
    const n1 = edgeNormal(pv), n2 = edgeNormal(v);
    if (!n1 || !n2 || (n1.dx * n2.dy - n1.dy * n2.dx) * inward >= 0) continue; // reflex: turns away from the inside
    const V = board[v], own = [source[pv], source[v]];
    for (let j = 0; j < n; j++) {
      if (own.some((p) => p === source[j] || neighbours(p, source[j]))) continue;
      const c = board[j], d = board[(j + 1) % n], ex = d.x - c.x, ey = d.y - c.y, l2 = ex * ex + ey * ey;
      if (l2 < 1e-18) continue;
      const u = Math.max(0, Math.min(1, ((V.x - c.x) * ex + (V.y - c.y) * ey) / l2));
      const qx = c.x + u * ex, qy = c.y + u * ey, t = Math.hypot(qx - V.x, qy - V.y);
      if (!(t < best && t > 1e-6)) continue;
      const mx = (V.x + qx) / 2, my = (V.y + qy) / 2;
      if (!pointInPolygon(mx, my, board)) continue; // across the board, not the outside (a notch's mouth)
      if (clearance(mx, my) >= WAIST_CLEARANCE_SHARE * (t / 2)) best = t;
    }
  }
  return Number.isFinite(best) ? best : plain;
}

function fitBandStack(bands, planned, gap, L, H) {
  const limit = BAND_FIT_SHARE * gap;
  const depthOf = (plans) => plans.reduce((sum, p) => sum + p.naturalWidth * p.rows, 0);
  const requested = depthOf(planned);
  if (requested <= limit) return null;
  const oneCourse = courseHeightFor(BRICK_PATTERNS.stretcher, L, H);
  const kept = planned.map((p) => ({ ...p }));
  const steps = [];
  while (depthOf(kept) > limit && kept.length > 1) { // the outermost band is never reduced
    const i = kept.length - 1, p = kept[i];
    if (!p.isAreaBand && p.rows > 1) { p.rows--; steps.push({ band: i, step: 'row' }); }
    else if (p.isAreaBand && p.naturalWidth > oneCourse) { p.naturalWidth = oneCourse; steps.push({ band: i, step: 'course' }); }
    else { kept.pop(); steps.push({ band: i, step: 'drop' }); }
  }
  if (!steps.length) return null; // a single band: laid as requested (today's lay and its warning)
  // a band that declares its rows (frame motifs) keeps the rows the fit left it
  const fitted = kept.map((p, i) => ({ ...bands[i], widthIn: p.naturalWidth * p.rows, ...(p.motif || bands[i].rows > 0 ? { rows: p.rows } : {}) }));
  return { bands: fitted, note: { requested: bands.length, kept: fitted.length, steps, gapIn: gap, limitIn: limit, requestedDepthIn: requested, depthIn: depthOf(kept), fits: depthOf(kept) <= limit } };
}

/** T86 item 30 (Fred's item 28 ruling, "make the app do the best result"; advisor (b')): a SINGLE band too deep for a
 *  feature of the board -- its row would drop a line lying between two lines (lineBetweenLinesDropsAt) -- is laid at the
 *  depth where that line's run is one joint (the seam with the facing row), instead of stranding fans and leaving the
 *  feature bare. Narrowing
 *  is LOCAL: MEASURED over 456 lays (8 presets x 19 templates x 0.75 / 1 / 1.25 in, 7x9) it changes none, and over 2,052
 *  (+ 1.5 in, 6x9 / 9x12) 36 -- T6 / T9 / T15 at 1.25-1.5 in, bare band ground up to 8.8 sq in -> 0; a BAND_FIT_SHARE of
 *  narrowestGap would have narrowed 201 of the 456 (when it still read T7 as 0.007 in -- item 31). Returns the narrowed
 *  band + its note step, or null when the band lays as requested. */
const NARROW_BISECT_STEPS = 24;
/** How a lone band too deep for a feature is narrowed (layContourBands): `rows` 'whole' -- a band of several declared rows keeps
 *  the whole rows that fit ('one': one row of the narrowed depth, the rule before); `rowSlackIn` -- a row this much deeper than
 *  the room still fits (rounding). */
export const NARROW_RULES = Object.freeze({ rows: 'whole', rowSlackIn: 1e-6 });
/** the arc trigger (longArcDropsAt) acts only on a band at least this deep (a plain threshold, advisor: not keyed to a preset). MEASURED
 *  (seat E, 2026-10-08): on every band depth it also caught corner arcs at 0.75 - 1.5 in -- 196 of 1,368 lays changed at
 *  Fred's sizes, where the corner fans already cover them -- and no length / turn tells the two apart (T18 7x9's dome is
 *  r 2.63, 93 deg; its fillets r 0.7 - 1.3, 69 - 170 deg; T1's 155 deg arc dies at 0.75 in and lays fine). An arc counts
 *  when it is at least as long as the band is deep. At 2 in it also took T18 / T19 9x12 from 0 to a 0.07-face patch
 *  (2 in measured a wash: two better, two worse), so the threshold is 3. */
const LONG_ARC_MIN_DEPTH_IN = 3;
function narrowSingleBand(enriched, band, planned, halfJoint, joint) {
  const depth = planned.naturalWidth * planned.rows;
  const rowEdge = (d) => d - halfJoint; // the row's inner edge under the joint rule (it stops half a joint short of the wall)
  // the trigger: a line between two lines drops (item 30), or an arc as long as the band is deep dies (longArcDropsAt)
  const arcs = depth >= LONG_ARC_MIN_DEPTH_IN - 1e-9; // a 3 in brick scales to 2.9999...
  const drops = (d) => lineBetweenLinesDropsAt(enriched, rowEdge(d)) || (arcs && longArcDropsAt(enriched, rowEdge(d), depth));
  if (!drops(depth)) return null;
  let lo = 0, hi = depth;
  for (let k = 0; k < NARROW_BISECT_STEPS; k++) { const mid = (lo + hi) / 2; if (drops(mid)) hi = mid; else lo = mid; }
  // the band stops where that line's run at its row edge is ONE JOINT: at a neck the line's run is the gap between the
  // two facing rows, so the seam there is one joint (seat D, 2026-10-08, MEASURED: "the cliff less a joint" left the
  // run's floor + 2 joints -- T15 / T9 7x9 1.5 in a 0.088 in seam, 2.6 joints, a bare line down the board)
  let jlo = 0, jhi = lo;
  // (an arc: the band stops a joint short of where it dies -- the same one-joint seam)
  for (let k = 0; k < NARROW_BISECT_STEPS; k++) { const mid = (jlo + jhi) / 2; if (lineBetweenLinesDropsAt(enriched, rowEdge(mid), joint) || (arcs && longArcDropsAt(enriched, rowEdge(mid + joint), depth))) jhi = mid; else jlo = mid; }
  const toIn = jlo;
  if (!(toIn > joint)) return null; // nothing sensible left to lay: as requested, with today's warning
  // the wall's boundary is taken PAST the cliff (hi: the line has dropped) and half a joint further: at the band's own
  // wall depth (lo) the consumed feature is still a sliver of wall -- T9 7x9 1.5 in a 0.018 in skeleton, a tapering neck
  // (T15 / T6 1.5 in) a spike under 0.01 in -- which bondLayout fills with cells over the band (MEASURED: 0.03-0.99 sq in).
  // Wall ground narrower than a joint is mortar. The caller takes the deeper of this and the band's own edge + half a
  // joint, so the band-to-wall seam stays at least a joint.
  return { band: { ...band, widthIn: toIn, narrowedTo: toIn }, step: { band: 0, step: 'narrow', toIn }, requestedDepthIn: depth, wallDepthIn: rowEdge(hi) + halfJoint };
}

/** The quoin system (Fred 2026-12-28, quoin-types.js): the chain stones' block ids start with this. */
const QUOIN_CHAIN_ID = 'quoin-chain-';
/**
 * The CHAIN of a Corners pick (quoin-types.js quoinLayOf .chain: [{ alongIn, depthIn }] from the corner out): for each outer
 * corner stone (band 0's quoin ribbon, '0:0'; a curved one takes none), the stones up both arms as frame-blocks.js blocks --
 * each centred on the outer band's row, its own length along the run (`sizeIn`: placeFrameBlocks snaps it to the run's own
 * joints, whole bricks) and depth (`depthIn`), starting a joint past the corner GROUP's footprint along that arm (the stone,
 * and with the L wrap the inner bands' Ls round it). Tagged `chain` (the stone's part, frame-blocks.js quoinChain).
 * curve-end-stones: `curveEnd` ({ pts, half }: the Corners pick's stones at curve ends, centred on those joins) -- an arm whose
 * side runs onto one stops a joint before its stone. null = as before.
 */
function quoinChainBlocks(bricks, quoinRibbons, chain, rowD, stackDepth, J, prims = null, gapIn = 0, caps = null, curveEnd = null) {
  const out = [];
  const outer = quoinRibbons.find((l) => l.length && l[0].key === '0:0') || [];
  const all = quoinRibbons.flat().map((g) => bricks[g.at].polygon);
  // quoin-layout (Fred 2026-12-30, "every side, capped"; option B, "count per corner"): the stones run along every side from
  // each corner, never meeting -- each arm's room is its straight side from the stone's reach: on a side shared with another
  // corner stone, half of what the two stones leave less one of the band's bricks (`gapIn`) between the two chains; on a side
  // running on into a curve, the side itself. A corner lays the fewest stones its own two arms have room for, and its left /
  // right twin (the mirror across the frame) the same, so the pair matches; corners above and below need not ("no need to
  // match vertically"). `caps` (corner -> stones): a corner whose stone could not lay keeps fewer (the caller re-places).
  // the strip a stone covers across its run: as deep as the deepest stone (a long stone reaches past the band stack)
  const stripIn = Math.max(stackDepth, ...chain.map((st) => st.depthIn || 0));
  const corners = outer.filter((qr) => !qr.curved).map((qr) => {
    const sq = bricks[qr.at].polygon, o = sq[0];
    const arm = (p) => { const dx = p.x - o.x, dy = p.y - o.y, e = Math.hypot(dx, dy) || 1; return { ux: dx / e, uy: dy / e, e }; };
    const A = arm(sq[1]), B = arm(sq[3]);
    const near = 2.5 * Math.max(A.e, B.e);
    const group = all.filter((P) => P.some((v) => Math.hypot(v.x - o.x, v.y - o.y) < near));
    // the arm's inward normal: square to the side (a stone is laid square to its run, frame-blocks.js blockPolygon), on the
    // other arm's side -- on a corner that is not square the other arm leans, and measuring across it let the stone's slanted
    // inner face reach past the start (MEASURED T20 9x12: every first stone 'meets a corner stone')
    const normal = (a, n) => { const px = -a.uy, py = a.ux, sg = px * n.ux + py * n.uy >= 0 ? 1 : -1; return { ux: px * sg, uy: py * sg }; };
    // the group's reach along arm a: the farthest any of its edges comes within the strip the stones cover (each edge clipped
    // to 0 <= w <= stripIn across the run, its far end read)
    const reach = (a, w, polys) => {
      let best = -Infinity;
      for (const P of polys) for (let i = 0; i < P.length; i++) {
        const p = P[i], q = P[(i + 1) % P.length];
        const up = (p.x - o.x) * a.ux + (p.y - o.y) * a.uy, uq = (q.x - o.x) * a.ux + (q.y - o.y) * a.uy;
        const wp = (p.x - o.x) * w.ux + (p.y - o.y) * w.uy, wq = (q.x - o.x) * w.ux + (q.y - o.y) * w.uy;
        let t0 = 0, t1 = 1;
        for (const [w0, w1, lo] of [[wp, wq, true], [wp, wq, false]]) {
          const d = w1 - w0, lim = lo ? -1e-6 : stripIn + 1e-6; // lo: w >= 0; else w <= stripIn
          if (Math.abs(d) < 1e-12) { if (lo ? w0 < lim : w0 > lim) { t0 = 1; t1 = 0; } continue; }
          const t = (lim - w0) / d;
          if ((lo && d > 0) || (!lo && d < 0)) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
        }
        if (t0 > t1) continue;
        for (const t of [t0, t1]) { const u = up + (uq - up) * t; if (u > best) best = u; }
      }
      return best;
    };
    // the stone's own face toward the arm (the side of the stone across from the corner: it runs along the OTHER arm) moved a
    // joint out: the first stone starts where that face is nearest and is cut along it (frame-blocks.js `face`), so on a
    // corner that is not square it sits against the stone's face with a joint, no gap and no wedge (MEASURED T20 9x12: square
    // to the run from the face's far end, the side arm's first stone stood 0.23 in up the slant from the stone)
    const faceOf = (a, n, w, at) => {
      const px = -n.uy, py = n.ux, sg = px * a.ux + py * a.uy >= 0 ? 1 : -1, nf = { x: px * sg, y: py * sg };
      const pt = { x: at.x + nf.x * J, y: at.y + nf.y * J }, cosA = nf.x * a.ux + nf.y * a.uy;
      // where the moved face crosses the strip's two edges (w = 0 and w = stripIn), along the arm
      const uAt = (wv) => { const q = { x: o.x + w.ux * wv, y: o.y + w.uy * wv }; return (((pt.x - q.x) * nf.x + (pt.y - q.y) * nf.y) / cosA) + ((q.x - o.x) * a.ux + (q.y - o.y) * a.uy); };
      return { start: Math.min(uAt(0), uAt(stripIn)), line: { point: pt, dirX: n.ux, dirY: n.uy }, square: cosA > 1 - 1e-9 };
    };
    const others = group.filter((P) => P !== sq); // the stone itself is read by its face; the rest (an older board's Ls) by reach
    return { c: outer.indexOf(qr), o, arms: [[A, B, 'p', sq[1]], [B, A, 'c', sq[3]]].map(([a, n, tag, at]) => {
      const w = normal(a, n), face = faceOf(a, n, w, at);
      return { a, n: w, tag, face, reach: Math.max(face.start - J, reach(a, w, others)) };
    }) };
  });
  const isStoneAt = (pt) => corners.some((k) => Math.hypot(k.o.x - pt.x, k.o.y - pt.y) < 1e-3);
  const roomOf = (k, arm) => {
    if (!prims) return Infinity; // (no sides given: as before -- every stone of the chain is asked for)
    const side = prims.find((pr) => pr.type === 'line' && [[pr.p0, pr.p1], [pr.p1, pr.p0]].some(([a, b]) => Math.hypot(a.x - k.o.x, a.y - k.o.y) < 1e-3
      && Math.abs(((b.x - a.x) * arm.a.ux + (b.y - a.y) * arm.a.uy) - Math.hypot(b.x - a.x, b.y - a.y)) < 1e-6));
    if (!side) return 0; // the arm runs onto a curve at once: no room
    const far = Math.hypot(side.p0.x - k.o.x, side.p0.y - k.o.y) < 1e-3 ? side.p1 : side.p0, len = Math.hypot(far.x - k.o.x, far.y - k.o.y);
    if (isStoneAt(far)) return (len - 2 * arm.reach - gapIn) / 2 - J;
    // a side running on into a straight bar at an angle (a gable down to its jamb): Fred's "every bar-to-bar joint mitred" --
    // the room ends a joint short of that hip's bisector mitre across the band stack, so the bars still meet on the mitre
    // (MEASURED T11 9x12 at 1.5: run to the hip's point, the 3rd stone crossed the mitre and the jamb tops were cut square to
    // the gable, 45 deg tips at both hips). A stone of depth d covers 0..d across its run: its far end must clear the mitre
    // over 0..min(d, stack); deeper than the stack (a long stone, in the wall) only the jamb's own strip.
    const ceOff = curveEnd && curveEnd.pts.some((p) => Math.hypot(p.x - far.x, p.y - far.y) < 1e-3) ? curveEnd.half + J : 0; // a curve-end stone there
    const at = (P) => Math.hypot(P.x - far.x, P.y - far.y) < 1e-3;
    const next = prims.find((pr) => pr !== side && pr.type === 'line' && (at(pr.p0) || at(pr.p1)));
    if (!next) return len - arm.reach - J - ceOff; // on into a curve (or nothing): the side itself, short of a curve-end stone there
    const to = at(next.p0) ? next.p1 : next.p0, e2 = Math.hypot(to.x - far.x, to.y - far.y) || 1, d2 = { x: (to.x - far.x) / e2, y: (to.y - far.y) / e2 };
    const a = arm.a, nn = arm.n;
    if (d2.x * -a.ux + d2.y * -a.uy < -1 + 1e-6) return len - arm.reach - J; // straight on (no hip)
    const bx = d2.x - a.ux, by = d2.y - a.uy, be = Math.hypot(bx, by);
    // the mitre's normal toward the arm's own side, and the jamb's inward normal
    const unit = (x, y, toward) => { const sg = x * toward.x + y * toward.y >= 0 ? 1 : -1; return { x: x * sg, y: y * sg }; };
    const m = unit(-by / be, bx / be, { x: -a.ux, y: -a.uy }), n2 = unit(-d2.y, d2.x, { x: -a.ux, y: -a.uy });
    // the farthest the stone's end (along the arm, from the corner) may reach at depth w and still be c off a line of normal q
    const bound = (q, w, c) => { const aq = a.ux * q.x + a.uy * q.y, nq = nn.ux * q.x + nn.uy * q.y;
      return aq < -1e-9 ? len + (c - w * nq) / aq : (w * nq >= c - 1e-9 || aq > 1e-9 ? Infinity : -Infinity); };
    return (d) => {
      const w = Math.min(d, stackDepth);
      let end = Math.min(bound(m, 0, J), bound(m, w, J));
      if (d > stackDepth + 1e-9) end = Math.min(end, Math.max(bound(m, d, J), bound(n2, d, stackDepth + J)));
      return end - arm.reach - J;
    };
  };
  // room: a length, or by the stone's depth (a hip's mitre leans across the run)
  const fits = (room) => { let used = -J, n = 0; for (const st of chain) { used += st.alongIn + J; if (used > (typeof room === 'function' ? room(st.depthIn || 0) : room) + 1e-9) break; n++; } return n; };
  const capOf = (k) => (caps && caps.has(k.c) ? caps.get(k.c) : Infinity);
  const own = (k) => Math.min(capOf(k), chain.length, ...k.arms.map((arm) => fits(roomOf(k, arm))));
  // the twin: the corner mirrored across the frame's middle (the laid bricks' extent), at the same height
  const xs = bricks.flatMap((b) => b.polygon.map((v) => v.x)), cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
  const twinOf = (k) => corners.find((t) => t !== k && Math.abs(2 * cx - t.o.x - k.o.x) < 0.05 && Math.abs(t.o.y - k.o.y) < 0.05) || null;
  const counts = new Map(corners.map((k) => { const t = twinOf(k); return [k.c, Math.min(own(k), t ? own(t) : Infinity)]; }));
  for (const k of corners) for (const { a, n: nn, tag, reach, face } of k.arms) {
    let along = reach + J;
    chain.slice(0, counts.get(k.c)).forEach((st, i) => {
      const mid = along + st.alongIn / 2;
      // the first stone is cut along the corner stone's face (a joint out) when that face is what it starts from
      const cut = i === 0 && prims && !face.square && Math.abs(along - face.start) < 1e-9 ? { face: { line: face.line, keep: { x: k.o.x + a.ux * (mid + st.alongIn), y: k.o.y + a.uy * (mid + st.alongIn) } } } : {};
      out.push({ id: `${QUOIN_CHAIN_ID}${k.c}${tag}${i}`, x: k.o.x + a.ux * mid + nn.ux * rowD / 2, y: k.o.y + a.uy * mid + nn.uy * rowD / 2,
        sizeIn: st.alongIn, depthIn: st.depthIn, chain: { corner: k.c, arm: tag, k: i }, ...(prims ? { exact: true } : {}), ...cut });
      along += st.alongIn + J;
    });
  }
  return { blocks: out, counts };
}
/** The quoin system: every quoin piece of a Corners pick says so (`quoinPart`: 'stone' | 'wrap' -- an in-memory tag, never
 *  drawn or carved), carries its relief (the RELIEF_LEVELS tag every motif piece carries: the board's relief rule reads it)
 *  and its look (height-profile.js quoinTopHeight: a stone its face and edge, an inner L its edge only, the motif on a stone
 *  alone). A piece with no part (a user's block, a sill): untouched. accent-lift-only (Fred 2027-01-01): every pick's relief
 *  is quoin-types.js QUOIN_RELIEF (no Relief row): every quoin piece is an accent, the one Accent lift sets its height.
 *  ONE level per piece (Fred 2026-12-29 "one Accent lift for everything", confirmed 2026-12-30; MIGRATIONS 'quoin-one-level'):
 *  the pick's relief REPLACES the level the piece already carries (a motif's raised / recessed tag, as band-motif.js tagQuoins
 *  does for a corner type) -- a raised stone on a raised Cornice dentil piece stands at the band's raised level, not 1/8 in
 *  above it; a recessed stone there at the recessed level. On an untagged / flush piece: as before (nothing to take off). */
function tagQuoinPieces(pieces, partOf, qLay) {
  const lift = RELIEF_LEVELS[qLay.relief] || 0, tagRelief = qLay.relief && qLay.relief !== 'flush';
  return pieces.map((b) => {
    const part = partOf.get(b.id);
    if (!part) return b;
    const look = qLay.look ? (part === 'stone' ? qLay.look : { ...qLay.look, face: 'plain' }) : null;
    const was = (b.relief && RELIEF_LEVELS[b.relief]) || 0; // the piece's own level (a motif's tag), taken off: one level, never two
    return { ...b, quoinPart: part, ...(look ? { quoinLook: look } : {}), ...(tagRelief ? { relief: qLay.relief, heightOffset: (b.heightOffset || 0) - was + lift } : {}) };
  });
}

/** Item 74b (Fred: grey + explain, measured: on T18 at 1.25 in Butt / Block / Lapped re-laid the identical frame): which
 *  corner styles change this frame. A style other than the mitre is effective when at least one joint of the planned
 *  rows takes its cut -- the same plan bricksContourBands lays (the fit rule, the narrowing, every row's depths), read
 *  from the joints alone (opts.cornerCutsOnly), no pieces laid. The mitre always is. */
export const CORNER_CUT_STYLES = Object.freeze(['butt', 'block', 'lapped']);
export function frameCornerEffect(primitives, bands, opts) {
  const out = { mitre: true };
  for (const style of CORNER_CUT_STYLES) {
    out[style] = bricksContourBands(primitives, bands.map((b) => ({ ...b, cornerStyle: style })), { ...opts, cornerCutsOnly: true }).cornerCuts > 0;
  }
  return out;
}
/** T86 item 16e: whether this frame lays any corner FAN (a fan centre choice acts on it) -- the same joints-only plan as
 *  frameCornerEffect, with the bands' own corner. */
/** Brick frame redo (Fred 2026-12-26, Edit bands): each band's planned course count on a closed frame at `opts.set` x
 *  `opts.scale` -- its declared `rows`, else its widthIn snapped to whole courses (planBands), before the fit rule. */
export function plannedBandRows(bands, opts) {
  const set = scaledSet(opts.set, opts.scale);
  return planBands(bands, set.brickLengthIn, set.brickHeightIn, set, true).map((p) => p.rows);
}
/** Fred 2026-12-27 (a stroke's arced bends, stroke-arcs.js): the full depth an OPEN, centred band stack lays at `opts.set` x
 *  `opts.scale` (every band's rows x its course depth, as bricksContourBands plans it), its first band's course depth and rows. */
export function openStackDepth(bands, opts) {
  const set = scaledSet(opts.set, opts.scale);
  const plans = planBands(bands, set.brickLengthIn, set.brickHeightIn, set, false);
  return { depthIn: plans.reduce((sum, b) => sum + b.naturalWidth * b.rows, 0), courseIn: plans.length ? plans[0].naturalWidth : 0, rows: plans.length ? plans[0].rows : 0 };
}
export function frameHasFan(primitives, bands, opts) {
  return bricksContourBands(primitives, bands, { ...opts, cornerCutsOnly: true }).fanCorners > 0;
}

export function bricksContourBands(primitives, bands, opts) {
  const laid = layContourBands(primitives, bands, opts);
  if (!laid.hubFanSpoiled) return laid;
  // a hub fan the runs beside it cut into (a wedge lost, or most of one: HUB_FAN.spoiledShare) is laid again as the slices
  // to the centre, which the runs cut as they always did (MEASURED template_8 7x9 1.25 in, template_11 7x9 1.5 in: bare
  // ground where a wedge went)
  const { hubFanSpoiled, ...again } = layContourBands(primitives, bands, { ...opts, hubFanSlicesAt: laid.hubFanSpoiled });
  return again;
}
function layContourBands(primitives, bands, opts) {
  const { seed } = opts;
  const requestedBands = bands; // as passed (the fit rule below may reduce `bands`): a second lay starts from these
  const closed = opts.closed !== false;
  const set = scaledSet(opts.set, opts.scale); // scaled ONCE here; the inner ribbonPieces calls
  // below get this already-scaled set directly (no opts.scale passed to them) so it's never applied twice.
  const inwardSign = closed ? inwardSignFor(tessellate(primitives)) : 1;
  const enriched = enrichPrimitives(primitives, inwardSign);
  // Fred 2026-12-27 (portal look): opts.openBottom -- a closed frame's rows run as the open chain round every side but the
  // bottom edge (openChainOf); everything else (the fit rule, the board clip, the wall's region) reads the closed contour.
  // Absent / false = the closed ring, byte-identical.
  // 2026-12-28 (Fred's "Arch head", arch-surround.js): opts.openRun = { gap, cutEnds } -- the same open chain round every
  // primitive but the contour indices `gap` (one run), its two ends cut on the DECLARED lines cutEnds.start / .end ({ point,
  // dirX, dirY }: the rows end flush on them). Rows only: the wall's region stays the closed contour's. Absent = as before.
  const open = closed && opts.openBottom ? openChainOf(enriched, bottomEdgeOf(primitives))
    : closed && opts.openRun ? openChainOf(enriched, opts.openRun.gap, opts.openRun.cutEnds) : null;
  const rowPrims = open ? open.prims : enriched, rowClosed = open ? false : closed;
  const toContour = (k) => (open && k >= 0 ? open.idx[k] : k); // a row's source index -> the contour's (fans / quoins kept)
  const toChain = (corners) => (open && corners ? new Set([...corners].filter((k) => open.pos.has(k)).map((k) => open.pos.get(k))) : corners); // blockOff corners -> the chain's

  const bricks = [];
  const origins = []; // per brick, for yieldAtMedialLine: { src } (-1 a fan, -2 a quoin, -3 an area band's stone)
  const quoinRibbons = []; // per ribbon (band row) that laid quoins: [{ at, square }] (QUOIN_INNER_WRAP)
  const L = set.brickLengthIn, H = set.brickHeightIn;
  let plannedBands = planBands(bands, L, H, set, closed);
  // Fred 2027-01-01 (fan option A, "hub piece"): opts.hubFan -- the frame's and an arch's corner fans are even wedges round one
  // hub piece (hub-fan.js), stopped square at the smallest face. Absent (a wall ring, a stroke) = the slices to the apex.
  const fanRule = opts.hubFan ? { minFace: FAN_MIN_TIP_OF_HEIGHT * H, brickArea: L * H, minHubArea: minPieceAreaOf(set, setBandPattern(opts.set, closed) || LAID_BY_COURSES), ...(opts.hubFanSlicesAt ? { slicesAt: opts.hubFanSlicesAt } : {}) } : null;
  // T86 item 28: a closed, outer stack (the frame) obeys the fit rule; centred and open ones (brush ribbons) have no board
  const fitBoard = closed && !opts.centered ? tessellate(primitives, BOARD_CLIP_ARC_STEPS) : null;
  const fitBoardSource = fitBoard ? primitives.flatMap((prim, k) => (prim.type === 'arc' ? Array(BOARD_CLIP_ARC_STEPS).fill(k) : [k])) : null;
  // opts.bandFit === false: a schematic on a tiny board (the band-preset / corner icons), drawn as requested
  const fit = fitBoard && opts.bandFit !== false ? fitBandStack(bands, plannedBands, narrowestGapCached(fitBoard, fitBoardSource), L, H) : null;
  if (fit) { bands = fit.bands; plannedBands = planBands(bands, L, H, set, closed); }
  // T86 item 30: a single band (as requested, or what item 28 left) too deep for a feature narrows to fit it
  let narrowNote = null, narrowWallDepth = 0;
  // course bands only: an AREA band (fieldstone) fills its ring polygon, it has no run to drop and strand
  if (closed && !opts.centered && opts.bandFit !== false && bands.length === 1 && !plannedBands[0].isAreaBand) {
    const narrowed = narrowSingleBand(enriched, bands[0], plannedBands[0], set.grout.widthIn / 2, set.grout.widthIn);
    if (narrowed) {
      // general-size (Fred 2027-01-01, one board-wide Brick size): a band that DECLARES its rows (a motif's lattice, a preset's
      // courses) keeps the whole rows that fit the narrowed depth -- NARROW_RULES.rows 'whole'. It was laid as ONE row of the
      // narrowed depth with its motif gone (planBands, `narrowedTo`): MEASURED greek_key_mosaic at 1.25 in, a 3 in band of 12
      // tile rows narrowed to 1.7 - 2.3 in became one course of bricks 2 in deep -- template_18 4.5x6.5 1.8 sq in bare,
      // template_21 9x12 13.6 sq in. No whole row fits: the one row of that depth, plain, as before. The wall then starts at
      // the band's own edge (the rows end short of the narrowed depth; the wall takes what is left).
      const plan = plannedBands[0], rowsFit = Math.floor((narrowed.step.toIn + NARROW_RULES.rowSlackIn) / plan.naturalWidth);
      const byRows = NARROW_RULES.rows === 'whole' && plan.rows > 1 && rowsFit >= 1;
      const step = byRows ? { band: 0, step: 'row', rows: Math.min(rowsFit, plan.rows), of: plan.rows, toFeature: true } : narrowed.step;
      bands = [byRows ? { ...bands[0], rows: step.rows, widthIn: step.rows * plan.naturalWidth } : narrowed.band];
      plannedBands = planBands(bands, L, H, set, closed); narrowWallDepth = byRows ? 0 : narrowed.wallDepthIn;
      const depthIn = byRows ? step.rows * plan.naturalWidth : narrowed.step.toIn;
      narrowNote = fit
        ? { ...fit.note, steps: [...fit.note.steps, step], depthIn, fits: true }
        : { requested: 1, kept: 1, steps: [step], requestedDepthIn: narrowed.requestedDepthIn, depthIn, fits: true };
    }
  }
  // Concentric wall (core/bricks/wall-rings.js): opts.startDepthIn -- a closed stack laid from this depth in, not the board
  // edge (the wall's rings inside the frame's bands, in the wall's own set and size): its first row's outer edge sits there,
  // no joint (the wall's region edge already keeps the frame's). Absent = 0, the board edge, byte-identical.
  let depthSoFar = opts.centered
    ? -plannedBands.reduce((sum, b) => sum + b.naturalWidth * b.rows, 0) / 2
    : closed && opts.startDepthIn > 0 ? opts.startDepthIn : 0;
  const ribbonStartDepth = depthSoFar; // F35 item 55: an open centred ribbon's first edge
  let nextId = 0;
  let cornerCuts = 0; // opts.cornerCutsOnly: the butt / block cuts the planned rows' joints take
  let fanCorners = 0; // ... and the corner fans they lay (T86 item 16e: a fan centre choice only acts on a frame with one)
  // T86 item 21b, the JOINT RULE: every seam is the declared joint, rows and bands included (advisor; seat A's Fusion
  // e2e counted 147 profiles for 126 pieces, the extras from 0-gap wall-vs-band contacts, and two abutting courses
  // read as one slab in 3D). Each row stops half a joint short of the row (or band) beside it and of the wall; only
  // the stack's own outer edge (the board, or an open stroke's two edges) has no joint.
  const halfJoint = set.grout.widthIn / 2;
  const stackStart = depthSoFar, stackEnd = depthSoFar + plannedBands.reduce((sum, b) => sum + b.naturalWidth * b.rows, 0);
  const rowDepths = (d0, d1) => [
    d0 > stackStart + 1e-9 ? d0 + halfJoint : d0,
    d1 < stackEnd - 1e-9 || closed ? d1 - halfJoint : d1,
  ];

  // T86 item 16f (B1): opts.tipZones (tip-fill.js bareTips: the wall region's acute tips the wall leaves bare) -- the
  // innermost course row's pieces next to a tip are laid deeper into it (fillTips, below)
  const tipZones = closed && !opts.centered && Array.isArray(opts.tipZones) ? opts.tipZones.filter((z) => z && z.polygon && z.polygon.length >= 3) : [];
  const lastCourseBand = tipZones.length && !plannedBands[plannedBands.length - 1].isAreaBand ? plannedBands.length - 1 : -1;
  // brick frame redo (Fred 2026-12-26, Corner size): a band declaring `quoinScale` (editor-brick-tool.js frameBandsOf) lays its
  // corner stones that many times the laid stack's depth -- they follow the brick size and the bands; none = the 1.1 in unit
  const stackDepth = plannedBands.reduce((sum, b) => sum + b.naturalWidth * b.rows, 0);
  // the quoin system (Fred 2026-12-28, quoin-types.js): opts.quoin = the Corners pick's parameter bundle (engine.js forwards
  // input.frame.quoin) -- an OBLONG corner stone passes its two sides as the block (primitive-ribbon.js buildBlockJoint), the
  // chain stones go in as mid-course blocks (below), every quoin piece carries the look and the relief (the end of the lay).
  // Absent = the lay as before; a plain bundle (square, no chain, no look, flush) lays the same pieces as the band's own
  // board size Scale to fit: the quoin unit (primitive-ribbon.js QUOIN_BLOCK_IN, the block a sizeless corner, a sizeless
  // Corners pick and a mid-course block stand) at the board's preset factor -- opts.presetScale (library.js presetScaleOf);
  // absent / 1 = the unit itself and every band's block null, as before (the lay byte-identical)
  const unitScale = opts.presetScale > 0 && opts.presetScale !== 1 ? opts.presetScale : 1;
  const quoinUnitIn = QUOIN_BLOCK_IN * unitScale;
  const qLay = opts.quoin ? quoinLayOf(opts.quoin, stackDepth, quoinUnitIn) : null;
  const blockInOf = (band) => (band && band.quoinScale > 0 ? (qLay && qLay.corner ? { ...qLay.corner } : band.quoinScale * stackDepth) : unitScale !== 1 ? quoinUnitIn : null);
  // quoin-layout (Fred 2026-12-30, "no L strips": one stone across every band -- quoin-types.js bandsWithQuoin, wrap 'none'):
  // the outer band's LATER rows lay no block of their own at a corner where its first row laid the stone -- each such row's
  // block is sized to end at the stone's inner faces and then dropped, so its run starts a joint past the stone (as the
  // corner types' later rows, tagQuoins); at every other corner (the first row laid none there) the row lays as before.
  // A saved board's L wrap ('L', MIGRATIONS 'quoin-picker') keeps its inner Ls.
  const oneStoneBand = (band) => !!(qLay && opts.quoin.wrap !== QUOIN_LEGACY_WRAP && band && band.quoinScale > 0);
  const shrinkBlockIn = (b, by) => (b && typeof b === 'object' ? { ...b, long: b.long - by, short: b.short - by } : b - by);
  // how far a piece may lengthen (it is clipped to the zone anyway): enough for a column that starts up the band's edge
  const tipReach = lastCourseBand >= 0 ? 2 * (Math.max(...tipZones.map((z) => z.depthIn)) + set.brickLengthIn) : 0;
  let tipRow = null;
  // corner-stones-full-size: the square corners of the frame's own outline that a row's joints laid no block at (`laidAt`: the
  // corners it did) -- [{ k, joint }], `joint` the block stood on the true corner (buildBlockJoint). A closed frame's rows only
  const missedCorners = (laidAt, d1, blockIn, off) => (CORNER_STONE_RULES.fit !== 'full' || !closed || open || opts.centered || opts.startDepthIn > 0 ? [] : enriched.map((cur, k) => {
    const prevIdx = (k - 1 + enriched.length) % enriched.length, prev = enriched[prevIdx];
    if (laidAt.has(k) || cur.type !== 'line' || prev.type !== 'line' || (off && off.has(k))) return null;
    const joint = buildBlockJoint(enriched, prevIdx, k, cur.p0, set.grout.widthIn, d1, blockIn);
    return joint ? { k, joint } : null; // (null: not a square, convex corner -- the mitre, as before)
  }).filter(Boolean));
  bands.forEach((band, bandIndex) => {
    // T86 item 2: read the SAME declared pitch/cross axes + stagger `layouts/bond.js`'s own
    // Wall-side rows already use (`axisLen`/`courseHeightFor`, imported not re-derived) instead of
    // this file's own former bare `pattern==='soldier'` ternary -- soldier/stretcher keep their
    // EXACT prior naturalWidth/pitch values (confirmed: `courseHeightFor`/`axisLen` reduce to the
    // identical two numbers for those two patterns), header/stack now resolve correctly too
    // (previously sized AS IF stretcher).
    // flemish ('course-alternating') has no single pitch at all -- its own `sequence` (below)
    // carries [L,H] instead, and `pitch` here is only the FILL-FRACTION base for its own end
    // pieces (same role every other pattern already gives it), not a per-piece length.
    const { patternName, cornerStyle, naturalWidth, pitch: patternPitch, sequence, staggerFrac, rows, isAreaBand, motif, scaledL, scaledH, quoinType } = plannedBands[bandIndex];
    if (isAreaBand) {
      // opts.cornerCutsOnly counts the ROWS' joints only (below); an area band's stones never add to them, and this
      // mode returns the counts alone -- so its stones are not laid (MEASURED 2026-10-07: the panel's corner / fan
      // checks laid a stone ring's whole fieldstone fill 4x per Brick tap, 9 of a 13.8 s phone tap at 4x throttle)
      if (!opts.cornerCutsOnly) {
        const [a0, a1] = rowDepths(depthSoFar, depthSoFar + band.widthIn);
        const { pieces, nextId: afterId } = buildAreaBandBricks(enriched, a0, a1, band, patternName, set, seed, bandIndex, nextId, open);
        bricks.push(...pieces);
        for (let i = 0; i < pieces.length; i++) origins.push({ src: -3 }); // an area band's stones
        nextId = afterId;
      }
      depthSoFar += naturalWidth * rows;
      return; // forEach callback -- next band
    }
    // Fred 2026-12-28 (Uneven lengths, opts.unevenLengths 0..1, the Brick frame's rusticByElement.frame): a band that takes it
    // (library.js bandTakesUnevenLengths: a plain course, no fixed-geometry motif, no quoin) lays each straight run's middle
    // pieces uneven, each row a lap off the row before it (`unevenBelow`); absent / 0 = every band as before
    const unevenAmount = Number(opts.unevenLengths) > 0 && bandTakesUnevenLengths(band) ? Number(opts.unevenLengths) : 0;
    let unevenBelow = null;
    let stoneCorners = null; // quoin-layout: the corners where this band's first row laid the stone (oneStoneBand)
    for (let row = 0; row < rows; row++) {
      const [d0, d1] = rowDepths(depthSoFar + naturalWidth * row, depthSoFar + naturalWidth * (row + 1));
      const odd = row % 2 === 1;
      // flemish: ALWAYS rotate its own 2-element sequence by one position on odd rows -- the
      // discrete equivalent of bond.js's own hardcoded "offset by half the period" for a 2-element
      // repeat (never gated by staggerFrac, which flemish doesn't declare at all: there is only one
      // correct flemish stagger, not a tunable one). Every other 'course'-kind pattern instead
      // forces its own START end piece to the declared `staggerFrac` fraction on odd rows (e.g.
      // stretcher's own 0.5 = a real half-brick running-bond offset) -- `forcedFStart` is already
      // one of `FILL_FRACTIONS`' own declared values, never a new kind of cut (see
      // `planCornerRun`'s own header).
      // frame motifs: a row-cutting motif sets the row's cut itself (band-motif.js motifRowPlan); every other band as before
      const motifPlan = motifCutsRows(motif)
        ? motifRowPlan(motif, { row, d0, d1, bandStart: depthSoFar, L: scaledL, H: scaledH, J: set.grout.widthIn, bond: band.bond }) : null;
      const pitch = motifPlan ? motifPlan.pitch : patternPitch;
      const rowSequence = motifPlan ? motifPlan.sequence : sequence && odd ? [sequence[1], sequence[0]] : sequence;
      const forcedFStart = motifPlan ? motifPlan.forcedFStart : !sequence && staggerFrac > 0 && odd ? staggerFrac : undefined;
      // brick-turned-units: a band with a corner TYPE lays ONE block per corner square, the band's own depth: row 0's block
      // reaches the band's inner edge, and every later row is cut square at the same face (its own block, inside row 0's, is
      // not laid -- below)
      const typedBlockIn = quoinType ? rowDepths(depthSoFar + naturalWidth * (rows - 1), depthSoFar + naturalWidth * rows)[1] - d0 : null;
      const oneStoneRow = row > 0 && stoneCorners && oneStoneBand(band); // quoin-layout: a later row of the stone's band
      const ownOff = (opts.blockOff && opts.blockOff.get(ribbonKeyOf(bandIndex, row))) || null;
      const rowBlockOff = oneStoneRow ? { has: (k) => !stoneCorners.has(k) || !!(ownOff && toChain(ownOff).has(k)) } : toChain(ownOff);
      const rowBlockIn = oneStoneRow ? shrinkBlockIn(blockInOf(band), d0 - rowDepths(depthSoFar, depthSoFar + naturalWidth)[0]) : null;
      if (opts.planOnly) continue; // T86 (seat E): the plan only -- the bands, the fit rule and the wall's inner path, no pieces
      if (opts.cornerCutsOnly) { // item 74b (frameCornerEffect): this row's joints only, no pieces
        const { joints } = withCentredRuns(!!opts.centredRuns && centredRibbon(rowClosed || !!open, band.runRule, motifPlan, rows), () => ribbonJoints(rowPrims, d0, d1, pitch, set.grout.widthIn, cornerStyle, bandIndex, rowSequence, forcedFStart, rowClosed, null, typedBlockIn || blockInOf(band), fanRule));
        cornerCuts += joints.filter((j) => j && (j.isButt || j.isBlock)).length;
        // (+ the corners the lay stands a stone on with no block joint -- missedCorners: the count is held to the lay)
        if (cornerStyle === 'block' && row === 0 && Math.abs(d0) < 1e-9) cornerCuts += missedCorners(new Set(joints.filter((j) => j && j.isBlock).map((j) => j.curIdx)), d1, typedBlockIn || blockInOf(band), null).length;
        fanCorners += joints.filter((j) => j && j.q && j.kiteFan && j.kiteFan.length).length;
        continue;
      }
      const ribbonKey = ribbonKeyOf(bandIndex, row);
      // (a stroke's own seed purpose, opts.unevenPurpose: each stroke its own lengths, the frame's 'frame-uneven'; a STROKE,
      // opts.unevenStroke: its bends -- true arcs -- and its runs between two smooth joints re-cut too; the frame's keep their plan)
      const uneven = unevenAmount && !motifPlan ? { rustic: unevenAmount, below: unevenBelow, joints: new Map(), purpose: opts.unevenPurpose || 'frame-uneven', stroke: !!opts.unevenStroke } : null;
      // (frame-mirror: a row of the FRAME's own lay (opts.centredRuns: the engine's frame call -- not an arch, an arch head, a
      // window surround, a wall ring or a stroke) with no run rule and no motif cut lays its runs from the centre -- centredRibbon)
      // The hub fan, less the corners this row stands a full-size corner stone on with no block joint (missedCorners, below): a
      // fan under a stone is mostly cleared away, and its slices' remnants join the runs beside the stone (cutUnderQuoins) -- a
      // hub there was left as an L round the stone's inner corner (MEASURED template_5 9x12 three_band_quoin, 0.12 sq in, no
      // room for the short grain, and not the same L at the two top corners)
      let rowFan = fanRule;
      if (fanRule && cornerStyle === 'block' && row === 0 && Math.abs(d0) < 1e-9) {
        const { joints } = withCentredRuns(!!opts.centredRuns && centredRibbon(rowClosed || !!open, band.runRule, motifPlan, rows), () => ribbonJoints(rowPrims, d0, d1, pitch, set.grout.widthIn, cornerStyle, bandIndex, rowSequence, forcedFStart, rowClosed, rowBlockOff, typedBlockIn || rowBlockIn || blockInOf(band)));
        const stood = missedCorners(new Set(joints.filter((j) => j && j.isBlock).map((j) => j.curIdx)), d1, typedBlockIn || blockInOf(band), rowBlockOff);
        if (stood.length) rowFan = { ...fanRule, skipCorners: new Set(stood.map((c) => c.k)) };
      }
      const laidRow = withCentredRuns(!!opts.centredRuns && centredRibbon(rowClosed || !!open, band.runRule, motifPlan, rows), () => ribbonPieces(
        rowPrims, d0, d1, set, patternName, pitch, set.grout.widthIn,
        seed ^ (bandIndex * 0x1000193) ^ (row * 0x01000000), 'frame', nextId, cornerStyle, bandIndex,
        rowSequence, forcedFStart, rowClosed, row, open ? open.cutEnds : closed ? null : opts.cutEnds || null, // T86 item 5: an open stroke's cut ends (portal: flush on the bottom edge)
        rowBlockOff, // an inner L that cannot fit: that corner's mitre (wrapInnerQuoins); quoin-layout: no stone there, no block
        typedBlockIn || rowBlockIn || blockInOf(band), // brick frame redo: the corner stones' size (null = the 1.1 in unit)
        uneven, // Uneven lengths (null = as before)
        band.runRule || null, // Concentric wall: each straight run's start rule (primitive-ribbon.js bondedRunSpans); none = as before
        motifPlan && motifPlan.runFit ? motifPlan.runFit : null, // brick-turned-units: whole units fitted to each straight run
        rowFan, // the hub fan (opts.hubFan; null = the slices to the apex, as before)
      ));
      if (uneven) unevenBelow = uneven.joints;
      // (portal: the chain's indices read back as the contour's, so every step below reads `enriched` as before)
      const { nextId: afterId } = laidRow;
      // (a typed corner's later rows: their own blocks dropped, row 0's block is the corner)
      if (row === 0 && oneStoneBand(band)) stoneCorners = new Set(laidRow.sources.map((src, i) => (src === QUOIN && laidRow.fanSides && laidRow.fanSides[i] ? laidRow.fanSides[i][1] : null)).filter((k) => k != null));
      const dropOwnBlock = (quoinType || oneStoneRow) && row > 0 ? laidRow.sources.map((src) => src !== QUOIN) : null;
      const laidPieces = dropOwnBlock ? laidRow.pieces.filter((_, i) => dropOwnBlock[i]) : laidRow.pieces;
      const rowSources = dropOwnBlock ? laidRow.sources.filter((_, i) => dropOwnBlock[i]) : laidRow.sources;
      const rowFanSides = dropOwnBlock && laidRow.fanSides ? laidRow.fanSides.filter((_, i) => dropOwnBlock[i]) : laidRow.fanSides;
      const laidSources = open ? rowSources.map(toContour) : rowSources;
      const laidFanSides = open && rowFanSides ? rowFanSides.map((s) => (s ? s.map(toContour) : s)) : rowFanSides;
      // frame motifs: each piece of a motif band carries its relief (band-motif.js tagMotifRow)
      // a motif-cut row drops a run piece under its own floor (band-motif.js motifFloorKeep: an end closer the mitre left a
      // sliver, which the merge could not take) -- it reads as a slightly wider joint, as a leftover under the quarter brick does
      const keep = motifPlan ? motifFloorKeep(laidPieces, laidSources, motifPlan, d1 - d0) : null;
      const sources = keep ? laidSources.filter((_, i) => keep[i]) : laidSources;
      const fanSides = keep && laidFanSides ? laidFanSides.filter((_, i) => keep[i]) : laidFanSides;
      // tagged before the drop: a run's place (its piece j of n) is the laid run's
      // ornamental tiles: the band's own ornament style (editor-brick-tool.js frameBandsOf: the user's override, else the preset's)
      const motifTagged = motif ? tagMotifRow(laidPieces, laidSources, enriched, motif, motifPlan, row, rows, band.meanderCurves,
        band.ornamentProfile || band.ornamentRelief ? { profile: band.ornamentProfile, relief: band.ornamentRelief } : null) : laidPieces;
      const quoined = quoinType ? tagQuoins(motifTagged, laidSources, quoinType) : motifTagged; // its corner type's level / top
      // a turned top's ridge angle: the band's own (editor-brick-tool.js frameBandsOf: frameBandRidgeAngle[i]), else 90
      const tagged = motif && motif.top === 'turned'
        ? quoined.map((p) => (p.top && p.top.profile === 'turned' ? { ...p, top: { ...p.top, angleDeg: ridgeAngleOf(band.ridgeAngle) } } : p)) : quoined;
      const pieces = keep ? tagged.filter((_, i) => keep[i]) : tagged;
      // T86 item 16f (B1): the innermost course row's pieces may reach into the bare tips (tipZones; fillTips, below)
      if (tipReach && bandIndex === lastCourseBand && row === rows - 1) tipRow = { start: bricks.length, count: pieces.length, sources, d1 };
      // T86 item 16d: a corner's fan slice is declared as such (`fan: true`, additive; the drawing never reads it) -- the
      // seam sweep (tests/bricks-seam-sweep.test.js) measures the fan-to-run joints by it
      const ribbonQuoins = [];
      sources.forEach((src, i) => { if (src === QUOIN) ribbonQuoins.push({ at: bricks.length + i, square: pieces[i].polygon, corner: fanSides[i] ? fanSides[i][1] : null, key: ribbonKey, curved: !!pieces[i].curved }); });
      bricks.push(...pieces.map((piece, i) => (sources[i] === FAN ? { ...piece, fan: true } : piece)));
      // T86 item 30: a fan slice also records its corner (the two primitives it sits between), for the fan-vs-fan split
      sources.forEach((src, i) => origins.push(src === FAN && fanSides && fanSides[i] ? { src, sides: fanSides[i] } : { src }));
      // corner-stones-full-size (CORNER_STONE_RULES.fit 'full'; Fred 2027-01-01, "always laid"): the row at the frame's own
      // outline lays its stone at EVERY square corner -- a corner one of whose sides is too short to live at this row's depth
      // (its two mitres eat it: ribbonJoints joins its neighbours over it, a fan or a notch, and no block) takes the same
      // block, stood on the true corner; the pieces laid under it give way (cutUnderQuoins, below)
      if (cornerStyle === 'block' && row === 0 && Math.abs(d0) < 1e-9 && laidRow.pieces.length) {
        const like = ribbonQuoins.length ? bricks[ribbonQuoins[0].at] : null;
        for (const { k, joint } of missedCorners(new Set(ribbonQuoins.map((q) => q.corner)), d1, typedBlockIn || blockInOf(band), rowBlockOff)) {
          const base = like || (quoinType ? tagQuoins([laidRow.pieces[0]], [QUOIN], quoinType)[0] : laidRow.pieces[0]);
          ribbonQuoins.push({ at: bricks.length, square: joint.blockPolygon, corner: k, key: ribbonKey, curved: false });
          bricks.push({ ...base, id: `frame-corner-${k}`, polygon: joint.blockPolygon });
          origins.push({ src: QUOIN });
          if (stoneCorners) stoneCorners.add(k);
        }
      }
      if (ribbonQuoins.length) quoinRibbons.push(ribbonQuoins);
      nextId = afterId;
    }
    depthSoFar += naturalWidth * rows;
  });
  // corners-row-curve-ends (Fred 2026-12-31, "why is corner brick check box gone?"): + the curve ends the rows run through --
  // where the Corners pick's "Stones at curve ends" lays (withCurveEnds, below: contourJoints 'curveEnd'); a portal's open
  // bottom edge has no row, so a curve end on it is not one. A frame whose only stones are at curve ends still takes the pick
  if (opts.cornerCutsOnly) {
    const runs = (k) => !open || (!open.edge.has(k) && !open.edge.has((k + 1) % primitives.length));
    const curveEnds = closed && plannedBands.length ? contourJoints(primitives).filter((jt) => jt.kind === 'curveEnd' && runs(jt.k)).length : 0;
    return { cornerCuts, fanCorners, curveEnds };
  }
  // corner-stones-full-size (CORNER_STONE_RULES): the corner stones of the outermost band that laid any -- each at the size
  // set, so two on one short side overlap: split by a joint through their outlines' crossings (jointMeetingStones)
  const cornerStoneOf = new Map((quoinRibbons[0] || []).filter((q) => q.corner != null && !q.curved).map((q) => [bricks[q.at].id, q.corner]));
  let stonesJointed = 0;
  if (CORNER_STONE_RULES.meet === 'crossings' && cornerStoneOf.size > 1) { const qs = quoinRibbons[0].filter((q) => cornerStoneOf.has(bricks[q.at].id));
    stonesJointed = jointMeetingStones(bricks, qs.map((q) => q.at), set.grout.widthIn, qs.map((q) => q.square[0]), fitBoard ? (b) => clipPiecesToBoard([b], fitBoard, 0)[0] || b : null); }
  if (QUOIN_INNER_WRAP === 'L' && quoinRibbons.length > 1) {
    wrapInnerQuoins(bricks, quoinRibbons, set.grout.widthIn);
    // an inner L that cannot fit (it still meets another quoin: two corners closer than its arms, a notch's short
    // straight) -- that corner of that ribbon is laid again as the mitre (advisor 2026-10-10, Fred's "always mitre"),
    // once: the second lay's mitred corner pieces are cut clear of the quoins like any other (cutUnderQuoins)
    if (!opts.blockOff) {
      const blockOff = cornersThatCannotWrap(bricks, quoinRibbons);
      // + `quoinsMitred` (additive): how many corners fell back (the sweep reports it)
      if (blockOff.size) return { ...bricksContourBands(primitives, requestedBands, { ...opts, blockOff }), quoinsMitred: [...blockOff.values()].reduce((n, s) => n + s.size, 0) };
    }
  }

  // centred bands straddle the path by design, and an open path has no board: only a closed outer stack is clipped
  // a band at least as deep as the board is wide (its bounding box's shorter side) has no medial line to split at --
  // every piece crosses the board: laid as requested, like item 28's "too narrow for even one band" (MEASURED: a
  // life-size 8 in soldier band on a 7 x 9 board, tests/bricks-no-corrupt-polygon.test.js, ~3000 conflicting pairs,
  // 2 s per lay). Not narrowestGap: its normal rays read T14's X corners as a gap narrower than a 1.25 in band.
  const boardWidth = fitBoard ? Math.min(...['x', 'y'].map((k) => Math.max(...fitBoard.map((p) => p[k])) - Math.min(...fitBoard.map((p) => p[k])))) : 0;
  if (tipRow) fillTips(bricks, tipRow, tipZones, set, enriched, tipReach);
  // the smallest piece the yield / the board clip may leave: the floor of the layout that laid the stack (piece-floor.js --
  // a stone ring's is its smallest stone's, not a quarter brick; every band of a set with a band pattern lays with it)
  const minArea = minPieceAreaOf(set, setBandPattern(opts.set, closed) || LAID_BY_COURSES);
  // Fred 2026-10-15 (mid-course blocks, frame-blocks.js): each declared block replaces whole pieces of the outer band's run and
  // goes in as a quoin -- cut under (cutUnderQuoins, below) and cleared from the wall (engine.js) as the corners' own; none = as before
  let blocksSkipped = null, sillsSkipped = null, quoinChainSkipped = null;
  // portal sills (opts.sills): one block at the foot of each side, laid as the mid-course blocks are (sillBlocksOf)
  // (opts.sillSizeIn: the Sill size -- that far up the side and across the stack, never past the stack's own depth)
  const sillSize = opts.sillSizeIn > 0 ? { along: opts.sillSizeIn, depth: Math.min(opts.sillSizeIn, stackDepth) } : null;
  const sills = open && opts.sills && !opts.planOnly ? sillBlocksOf(enriched, open, sillSize) : [];
  // the quoin system: the CHAIN -- each outer corner stone's stones up both arms (quoinChainBlocks), laid as mid-course blocks
  // (whole bricks of the run, each its own length and depth: long & short); a curved corner takes none
  // quoin-layout (Fred 2026-12-30): every corner the SAME stones, mirror-matched -- each stone its declared length from its corner
  // (`exact`: not snapped to the run's joints, which differ side to side), the count capped so two corners' chains leave one
  // of the band's bricks between them; a stone that cannot lay at one corner lowers the count at every corner (re-placed)
  const chainGapIn = plannedBands.length ? (plannedBands[0].scaledL || set.brickLengthIn) + 2 * set.grout.widthIn : 0;
  // curve-end-stones (Fred 2026-12-30, QUOIN_PARAMS.curveEnds 'on'): a stone at every curve end (stone-slabs.js) -- the chain's
  // room stops a joint short of each (below), the stones go in after the chain (fitted among the stones laid). Off: none
  const withCurveEnds = !!(qLay && qLay.curveEnds && closed && !opts.planOnly && plannedBands.length);
  // board size Scale to fit: the curve-end stone (1.2 x the arch keystone's width, stone-slabs.js CURVE_END_STONE_IN) at the
  // board's preset factor, as the arch's own keystone (arch-surround.js archSpecAt); unitScale 1 = the constant itself
  const curveEndStoneIn = CURVE_END_STONE_IN * unitScale;
  // curve-end-wider (stone-slabs.js CURVE_END_STONE_RULES, opts.curveEndStones): the stone's length along the band -- 'band': the
  // bands' full depth (the stone spans it); absent = curveEndStoneIn (the constant at the board's preset factor), as before
  const ceLen = curveEndAlongOf(opts.curveEndStones, stackDepth, curveEndStoneIn);
  // (the chain's room off it: the stone's reach onto the straight -- centred, half of it; from the curve end, none)
  const ceReach = (() => { const [a] = curveEndSpanOf(opts.curveEndStones, 0, ceLen, { x: 1, y: 0 }, { x: 1, y: 0 }); return -a; })();
  const ceRoom = withCurveEnds ? (() => { const o0 = wallRegionAtDepth(enriched, 0); return { pts: contourJoints(primitives).filter((jt) => jt.kind === 'curveEnd' && (o0.length < 3 || curveEndLays(opts.curveEndStones, jt, stackDepth, o0))).map((jt) => jt.p), half: ceReach }; })() : null; // (a gentle curve: no stone, no room -- tightMax)
  const chainOf = (caps) => (qLay && qLay.chain.length && closed && !opts.planOnly && plannedBands.length
    ? quoinChainBlocks(bricks, quoinRibbons, qLay.chain, plannedBands[0].naturalWidth, stackDepth, set.grout.widthIn, enriched, chainGapIn, caps, ceRoom) : { blocks: [], counts: new Map() });
  const chainCaps = new Map(); // corner -> the stones it keeps (a stone of its chain that could not lay lowers it, and its twin)
  let chain = chainOf(chainCaps);
  const blocksWith = (chainBlocks) => (sills.length || chainBlocks.length ? [...(opts.blocks || []), ...sills, ...chainBlocks] : opts.blocks);
  const frameBlocks = blocksWith(chain.blocks);
  if (closed && frameBlocks && frameBlocks.length) {
    const placeAll = (blocks) => placeFrameBlocks({ blocks, bricks, origins, quoinRibbons, primitives: enriched, sizeIn: quoinUnitIn, quoinSrc: QUOIN, minPieceSqIn: minArea, jointIn: set.grout.widthIn });
    let placed = placeAll(frameBlocks);
    // a corner keeps the fewest stones laid in a row from its own arms' corner (its twin follows: quoinChainBlocks counts)
    for (let pass = 0; pass < 4 && chain.blocks.length; pass++) {
      const lost = new Set(placed.skipped.filter((sk) => String(sk.id).startsWith(QUOIN_CHAIN_ID)).map((sk) => sk.id));
      if (!lost.size) break;
      for (const b of chain.blocks) if (lost.has(b.id)) chainCaps.set(b.chain.corner, Math.min(chainCaps.has(b.chain.corner) ? chainCaps.get(b.chain.corner) : Infinity, b.chain.k));
      chain = chainOf(chainCaps);
      placed = placeAll(blocksWith(chain.blocks));
    }
    if (placed.bricks !== bricks) { // (none placed: the same arrays back -- clearing them first would lose the frame)
      const b = placed.bricks, o = placed.origins, q = placed.quoinRibbons;
      bricks.length = 0; bricks.push(...b); origins.length = 0; origins.push(...o); quoinRibbons.length = 0; quoinRibbons.push(...q);
    }
    // (a sill that placed nothing is reported apart -- `sillsSkipped`: the Blocks list names only the user's own; a chain
    // stone that placed nothing -- 'run too short', 'meets a corner stone' -- is the Corners pick's: `quoinChainSkipped`)
    const isChain = (s) => String(s.id).startsWith(QUOIN_CHAIN_ID);
    const own = placed.skipped.filter((s) => !String(s.id).startsWith('sill-') && !isChain(s)), sill = placed.skipped.filter((s) => String(s.id).startsWith('sill-'));
    if (own.length) blocksSkipped = own;
    if (sill.length) sillsSkipped = sill;
    if (placed.skipped.some(isChain)) quoinChainSkipped = placed.skipped.filter(isChain);
  }
  // curve-end-stones: the stones at curve ends, the bands' full depth, fitted among the corner and chain stones laid
  // (planCurveEndStones: a whole brick between two, else one stone) -- each a quoin of its own (key 'curveEnds': cutUnderQuoins
  // clears the bands off it, the wall keeps off it), its sample the outer band's piece it covers most; part 'stone'
  let ceFan = null; // (curve-end-wider: the fan stretches planCurveEndStones found -- relaid after the cut, relayFanStretch)
  if (withCurveEnds) {
    const Jg = set.grout.widthIn, outer = wallRegionAtDepth(enriched, 0), wallAt = wallRegionAtDepth(enriched, depthSoFar + halfJoint);
    const fixed = quoinRibbons.flat().map((q) => bricks[q.at].polygon);
    const stones = outer.length >= 3 && wallAt.length >= 3 ? planCurveEndStones({ primitives, outer, openingEdge: offsetPathInward(wallAt, Jg, -inwardSignFor(wallAt)),
      depth: stackDepth, fixed, L: plannedBands[0].scaledL || set.brickLengthIn, J: Jg, len: ceLen, lenBefore: curveEndStoneIn, rule: opts.curveEndStones, brickH: ((plannedBands[0].scaledL || set.brickLengthIn) * set.brickHeightIn) / set.brickLengthIn,
      ...(curveEndSnaps(opts.curveEndStones) ? { runs: bricks.filter((b) => b.bandIndex === 0 && !(b.rowIndex > 0) && !quoinRibbons.flat().some((q) => bricks[q.at] === b)).map((b) => b.polygon) } : {}) }) : [];
    if (stones.fans && stones.fans.length) ceFan = { fans: stones.fans, outer, inner: offsetPathInward(wallAt, Jg / 2, -inwardSignFor(wallAt)), depth: stackDepth, J: Jg };
    stones.forEach((st, ci) => {
      let from = -1, best = 0;
      bricks.forEach((b, k) => { if (b.bandIndex !== 0) return; const x = polygonIntersection(b.polygon, st.polygon); const a = x.length >= 3 ? Math.abs(signedArea(x)) : 0; if (a > best) { best = a; from = k; } });
      if (from < 0) return; // (no band under it: nothing to take its look from)
      // corner-stones-full-size: a corner stone standing over the whole of it wins (rule 2) -- no curve-end stone under a stone
      if (cornerStoneOf.size && !fixed.reduce((rest, f) => (rest && overlapArea(rest, f) > MEDIAL_OVERLAP_SQIN ? largestOf(polygonDifference(rest, offsetPathInward(f, Jg, -inwardSignFor(f)))) : rest), st.polygon)) return;
      bricks.push({ ...bricks[from], id: `quoin-curve-end-${ci}`, polygon: st.polygon, curveEnd: true, ...(st.mitre ? { mitreStone: st.mitre } : {}) });
      origins.push({ src: QUOIN });
      quoinRibbons.push([{ at: bricks.length - 1, square: st.polygon, corner: null, key: 'curveEnds', curved: true }]);
    });
  }
  // (a curve-end stone is fitted among the corner stones -- `fixed`, above; one that still overlaps a corner stone meets it
  // on the same joint, rule 3)
  if (CORNER_STONE_RULES.meet === 'crossings' && withCurveEnds && cornerStoneOf.size) {
    const all = quoinRibbons.flat(), ce = all.filter((q) => q.key === 'curveEnds'), cs = all.filter((q) => cornerStoneOf.has(bricks[q.at].id));
    for (const c of cs) for (const e of ce) {
      stonesJointed += jointMeetingStones(bricks, [c.at, e.at], set.grout.widthIn, [c.square[0], null]);
      // no joint parted them (the curve-end stone lies inside the corner stone, a stone several bricks wide): the corner stone
      // wins over what is under it (rule 2) -- the curve-end stone keeps what lies clear of it, a joint off
      const C = bricks[c.at].polygon, E = bricks[e.at].polygon, x = polygonIntersection(C, E);
      if (x.length < 3 || Math.abs(signedArea(x)) <= MEDIAL_OVERLAP_SQIN) continue;
      const rest = largestOf(polygonDifference(E, offsetPathInward(C, set.grout.widthIn, -inwardSignFor(C))));
      if (rest) bricks[e.at] = { ...bricks[e.at], polygon: rest };
    }
  }
  const quoinIds = new Set(quoinRibbons.flat().map((q) => bricks[q.at].id)); // the result's `quoins` (below)
  // the quoin system: each quoin piece's part -- 'stone' (an outer corner stone, a chain stone: the face and the edge) or
  // 'wrap' (an inner band's L round it: the edge only); a user's mid-course block or a sill is neither (no look)
  const quoinPartOf = qLay ? new Map(quoinRibbons.flat().map((q) => [bricks[q.at].id, q.key === '0:0' || bricks[q.at].quoinChain || bricks[q.at].curveEnd ? 'stone' : q.key === 'blocks' ? null : 'wrap'])) : null;
  // nothing lays under a quoin (cutUnderQuoins) -- a stack of 2+ quoin ribbons only: a one-band quoin lays as before.
  // A second lay (opts.blockOff) is a multi-band stack whose inner ribbons may have mitred every corner: still cut
  // (MEASURED T15 7x9 0.75 soldier_stretcher: the inner band's mitred corner under the outer square, 5 overlaps)
  // the wall keeps half its own joint from the band (grout is one global width, so band + wall = one joint)
  const wallDepth = Math.max(bands.length ? depthSoFar + halfJoint : depthSoFar, narrowWallDepth);
  // the wall's region, never off the board (primitive-ribbon.js wallRegionAtDepth)
  const innerPath = closed ? wallRegionAtDepth(open && opts.openBottom ? openWallPrimitives(enriched, open, wallDepth) : enriched, wallDepth) : []; // portal: down to the edge
  // A curved block (primitive-ribbon.js buildCurveBlockJoint) needs it on ONE quoin ribbon too: it spans the whole row and
  // its faces meet the runs at the corner's own angle (MEASURED: T10 7x9 1.25 in, a short side's last piece 0.003 sq in under
  // it; T16 9x12 0.75 in, band 2's mitred corner under band 1's block). It cuts only a piece truly over a quoin -- a square
  // quoin's lay has none, so its pieces stay byte-identical
  // a merged remnant stays out of the wall's region by the band's half of the joint (MEASURED T5 9x12 1 in
  // soldier_stretcher: an arc piece's hull took the chord across its curved inner edge, 0.02 sq in into the wall)
  const wallZone = innerPath.length >= 3 ? offsetPathInward(innerPath, halfJoint, -inwardSignFor(innerPath)) : null;
  // (the pieces a stone cut or dropped, as they lay before it -- the frame's own lay, with a board to read the ground on)
  const lostUnderStones = opts.centredRuns && fitBoard && closed && !open ? [] : null;
  if (QUOIN_INNER_WRAP === 'L' && quoinRibbons.length >= 1) {
    const keep = cutUnderQuoins(bricks, quoinRibbons, set.grout.widthIn, minArea, wallZone, withCurveEnds && curveEndJoinClear(opts.curveEndStones) ? new Set(['curveEnds']) : null,
      withCurveEnds ? curveEndSliverW(opts.curveEndStones, ((plannedBands[0] && plannedBands[0].scaledL) || set.brickLengthIn) * set.brickHeightIn / set.brickLengthIn)
        : cornerStoneOf.size ? cornerStoneSliverW(((plannedBands[0] && plannedBands[0].scaledL) || set.brickLengthIn) * set.brickHeightIn / set.brickLengthIn) : 0,
      cornerStoneOf.size && CORNER_STONE_RULES.absorbSlivers > 0 ? quoinRibbons.flat().filter((q) => cornerStoneOf.has(bricks[q.at].id)).map((q) => q.at) : null,
      // (the stones the rule before skipped: one longer than a side of its corner, less a joint and a run -- primitive-ribbon.js buildBlockJoint's fit test)
      CORNER_STONE_RULES.fit === 'full' ? quoinRibbons.flat().filter((q) => cornerStoneOf.has(bricks[q.at].id) && q.square.length === 4 && [[1, -1], [3, 0]].some(([v, dk]) => {
        const pr = enriched[(q.corner + dk + enriched.length) % enriched.length];
        return Math.hypot(pr.p1.x - pr.p0.x, pr.p1.y - pr.p0.y) < Math.hypot(q.square[v].x - q.square[0].x, q.square[v].y - q.square[0].y) + set.grout.widthIn + MIN_LINE_RUN_IN;
      })).map((q) => q.at) : null,
      opts.centredRuns ? { wrap: closed && !open } : null, // (the frame's own lay; a closed frame's rows wrap: its last piece is next to its first)
      lostUnderStones);
    if (keep.length !== bricks.length) { const b = keep.map((i) => bricks[i]), o = keep.map((i) => origins[i]); bricks.length = 0; bricks.push(...b); origins.length = 0; origins.push(...o); }
  }
  // the seam rule (opts.courseSeams: the frame's own lay): one straight joint where a curved course meets the straight one beside a corner stone
  if (opts.courseSeams && cornerStoneOf.size && closed && !open) seamAtCornerStones(bricks, origins, cornerStoneOf, enriched, set, minArea, toContour);
  // (curve-end-wider: the fan beside a curve stone that ends at its tight arc's end -- even pieces over the gentle arc; Fred
  // 2026-12-31 -- each row of every band, the stones kept where they are)
  if (ceFan) {
    const Po = { ...polyParam(ceFan.outer), trueTan: true }, qs = bricks.filter((b) => quoinIds.has(b.id)).map((b) => b.polygon);
    let list = bricks.map((b, k) => ({ ...b, rowKey: `${b.bandIndex}:${b.rowIndex || 0}`, _o: k })).filter((b) => !quoinIds.has(b.id));
    for (const f of ceFan.fans) list = relayFanStretch(list, qs, f, { Po, outer: ceFan.outer, inner: ceFan.inner, depth: ceFan.depth, J: ceFan.J, onFace: true });
    const kept = bricks.map((b, k) => [b, origins[k]]).filter(([b]) => quoinIds.has(b.id)), o = [...kept.map(([, x]) => x), ...list.map((b) => origins[b._o])];
    bricks.length = 0; bricks.push(...kept.map(([b]) => b), ...list.map(({ rowKey, _o, ...b }) => b)); origins.length = 0; origins.push(...o);
  }
  const hubFansLaid = fanRule && !opts.hubFanSlicesAt ? bricks.filter((b, k) => origins[k].src === FAN && b.hubFanAt).map((b) => ({ id: b.id, apex: b.hubFanAt, sqIn: Math.abs(signedArea(b.polygon)) })) : [];
  // the seam rule at a short side with no corner stone (opts.courseSeams: the frame's own lay): one level joint where the medial line was a curve
  const levelled = opts.courseSeams && closed && !open && fitBoard && depthSoFar < boardWidth && !bands.some((b) => b.motif) // (a motif band's lattice is not a course: as laid)
    ? levelSeamsAtShortSides(bricks, origins, new Set(cornerStoneOf.values()), quoinIds, enriched, set, minArea, toContour, fitBoard, ((memo) => (bs, os) => yieldAtMedialLine(bs, os, enriched, set, minArea, memo))(medialMemo())) : null;
  const yielded = levelled ? levelled.bricks : depthSoFar < boardWidth ? yieldAtMedialLine(bricks, origins, enriched, set, minArea) : bricks;
  const split = yielded === bricks ? bricks : splitSharedSideFans(yielded, new Map(bricks.map((b, k) => [b.id, origins[k]])), enriched, set);
  const clipped = fitBoard ? clipPiecesToBoard(split, fitBoard, minArea, opts.centredRuns ? set.grout.widthIn : 0, (b) => quoinIds.has(b.id)) : bricks; // (the frame's own lay: a remnant joins the piece across its joint)
  // a piece whose outline crosses itself in a grout-wide fleck of a loop has the loop cut off (geometry.js untangleMicroLoops,
  // MEASURED T8 9x12 1.25 in corbelled_cornice); every simple piece as laid
  const covered = lostUnderStones && lostUnderStones.length
    ? coverLostGround(clipped, lostUnderStones, fitBoard, wallZone, set.grout.widthIn, minArea, FAN_MIN_TIP_OF_HEIGHT * set.brickHeightIn, (b) => quoinIds.has(b.id)) : clipped;
  const untangled = covered.map((b) => (isSimplePolygon(b.polygon) ? b : { ...b, polygon: untangleMicroLoops(b.polygon, MOTIF_FLECK_SQIN) }));
  const quoined = qLay ? tagQuoinPieces(untangled, quoinPartOf, qLay) : untangled;
  // ornamental tiles: a piece the cuts above left shorter than a whole cell (beside a corner stone, at the board's clip) lays
  // plain -- no squashed motif (ornaments.js ornamentFits); a board without ornaments is returned as it was
  const laid = quoined.some((b) => b.ornament) ? quoined.map((b) => (b.ornament && !ornamentFits(b.polygon, b.ornament.id, b.ornament.up) ? withoutOrnament(b) : b)) : quoined;
  const finalSqIn = new Map(laid.map((b) => [b.id, Math.abs(signedArea(b.polygon))]));
  const hubFanSpoiled = hubFansLaid.filter((f) => !((finalSqIn.get(f.id) || 0) >= HUB_FAN.spoiledShare * f.sqIn)).map((f) => f.apex);
  return { bricks: laid, innerPath, ...(hubFanSpoiled.length ? { hubFanSpoiled } : {}), ...(narrowNote ? { bandsReduced: narrowNote } : fit ? { bandsReduced: fit.note } : {}),
    // the wall region's depth (innerPath's), additive (Concentric wall: its rings start there, wall-rings.js)
    ...(closed ? { wallDepthIn: wallDepth } : {}),
    // the board's own outline as the band clip reads it (fine tessellation), additive: the engine clips the wall to it
    ...(fitBoard ? { board: fitBoard } : {}),
    // seat E 2026-10-10: the laid quoins' polygons, additive -- the engine clears the wall from any that reach past the
    // stack into the wall's region (a 1.1 in block on a thinner stack) and leaves them out of that region
    ...(quoinIds.size ? { quoins: laid.filter((b) => quoinIds.has(b.id)).map((b) => b.polygon) } : {}),
    ...(blocksSkipped ? { blocksSkipped } : {}), ...(sillsSkipped ? { sillsSkipped } : {}), ...(quoinChainSkipped ? { quoinChainSkipped } : {}), // a block with no run of the outer band under it (frame-blocks.js), additive
    ...(stonesJointed ? { cornerStonesJointed: stonesJointed } : {}), // corner-stones-full-size: the pairs of stones split by a joint, additive
    // F35 item 55 (seat E): an open centred ribbon's outline (a Brush stroke's grout region), additive
    ...(!closed && opts.centered ? { ribbonOutline: openRibbonOutline(enriched, ribbonStartDepth, depthSoFar) } : {}) };
}

/**
 * The band-pattern (u,v) hook (F35 item 7's own declared proposal, library.js's own
 * `BRICK_PATTERNS` header: "a Frame band's is its own path-local frame (arc-length + perpendicular
 * offset, f3's own territory, not built here)" -- this is that territory). `bricksContourBands`
 * itself only ever consumes 'course'-kind patterns (soldier/stretcher); this is the separate,
 * smaller piece that lets a CONSUMER (de's own per-band pattern picker) place anything it wants --
 * including a 'tile2d' pattern -- along a curved Frame band, by giving it a way to turn its own
 * flat (u,v) pattern-space coordinates into real (x,y) world points without needing to know
 * anything about lines-vs-arcs, joints, or inward offsetting itself.
 *
 * Deliberately just a composition of two ALREADY-exact, already-tested primitives, nothing new
 * geometrically: `v` (signed depth from the board's own true outline, same convention every band/
 * row in `bricksContourBands` above already uses: 0 = the true outer edge, increasing = inward)
 * selects WHICH offset boundary via `boundaryAtDepth` (exact for lines, exact analytic circles for
 * arcs -- only the RETURN value is a tessellated polyline, the geometry itself is not approximated);
 * `u` (arc length along THAT boundary, wrapping -- a closed contour) locates the point on it via
 * `pointAtArcLength`. `u`'s own total range therefore shrinks/grows with `v` exactly the way a real
 * curved brick course does (an inner course has a shorter true circumference than an outer one,
 * same as the arc-voussoir pieces already taper) -- not corrected away, since that's the physically
 * correct behaviour, not an artifact.
 *
 * Returns a closure, not a one-shot function: `boundaryAtDepth`/`enrichPrimitives` do real work (the
 * whole path's own global inward sign, once), so a caller sampling many (u,v) points for one band
 * (exactly what a pattern generator does) pays that cost ONCE, not per sample.
 *
 * @param {Array} primitives — the SAME raw closed-contour primitives `bricksContourBands` takes.
 * @returns {(u:number, v:number) => {x:number,y:number,tx:number,ty:number,nx:number,ny:number}}
 *   `tx,ty` = unit tangent (the direction `u` increases in); `nx,ny` = unit normal, INWARD-positive
 *   (the direction `v` increases in) -- together a right-handed local frame at that (u,v).
 */
export function bandFrameAt(primitives) {
  const inwardSign = inwardSignFor(tessellate(primitives));
  const enriched = enrichPrimitives(primitives, inwardSign);
  const boundaryCache = new Map(); // v (depth) -> {boundary, cum} -- callers sample many u's per v (one row's whole pattern)
  return function sample(u, v) {
    let entry = boundaryCache.get(v);
    if (!entry) {
      // `boundaryAtDepth`'s own joint lookup (`jointPointAt` -> `curveIntersection`) can return
      // null at a depth no EXISTING caller happens to land on exactly (bricksContourBands only ever
      // calls it at depths quantised to a whole number of brick rows) -- MEASURED on T1 at an
      // arbitrary v=0.3: a null between two otherwise-valid points near a shoulder fillet's own
      // joint. That's a separate, pre-existing gap in the shared joint machinery (not something this
      // hook fixes), so this sampler just drops it -- the polyline connects its two real neighbours
      // directly instead, a locally tiny straight-line simplification, not a wrong answer.
      const boundary = boundaryAtDepth(enriched, v).filter((p) => p != null);
      // `pointAtArcLength`'s own `closed` flag only wraps `u` modulo whatever `cum` already spans --
      // it does NOT know to add a final closing edge back to the start on its own (editor-brick-
      // tool.js's own `buildArcSegments`, the established caller of this exact pair, explicitly
      // appends `points[0]` before computing `cum` for this reason). MEASURED missing this step on
      // the plain SQUARE fixture: an inset-by-1 square's own true 32in perimeter (4 sides of 8) came
      // back as `cum`'s own total of 24in (the left edge silently never walked, `u` jumping straight
      // from the top-left corner back to the bottom-left one with zero length) before this fix.
      const closedBoundary = boundary.length > 1 ? boundary.concat([boundary[0]]) : boundary;
      entry = { boundary: closedBoundary, cum: cumulativeLengths(closedBoundary) };
      boundaryCache.set(v, entry);
    }
    const { boundary, cum } = entry;
    const { x, y, tx, ty } = pointAtArcLength(boundary, cum, u, true);
    return { x, y, tx, ty, nx: -ty, ny: tx };
  };
}
