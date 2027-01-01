/**
 * core/bricks/band-motif.js — PORTABLE (see rng.js). Frame motifs phase 1: the band MOTIF mechanism -- one interpreter for
 * library.js BAND_MOTIFS (the data). contour-bands.js asks it two things per motif band row:
 *   motifRowPlan  -- how the row's run is cut (its pitch, the cycled piece lengths, the start piece) so the motif's module
 *                    lattice lines up from the band's corner line, row to row;
 *   tagMotifRow   -- each laid piece's RELIEF (raised / flush / recessed), added to its heightOffset (RELIEF_LEVELS).
 * The pieces themselves are laid by primitive-ribbon.js exactly as any band's are (mitres, fans, notches, the yield); a band
 * without a motif never reaches this file, so every other lay is unchanged.
 */
import { BAND_MOTIFS, RELIEF_LEVELS, RELIEF_CHARS, RELIEF_SHARE, RELIEF_SHARE_LEVELS, RELIEF_STEPS, reliefRatioShare } from './library.js';
import { MIN_CLOSER_FRACTION, CLOSER_MAX_FRACTION } from './piece-plan.js';
import { signedArea } from './geometry.js';
import { isFillMotif } from './ornaments.js'; // stone-fills: a fill on a run's piece runs on into the next one

/** The band's motif (BAND_MOTIFS entry), or null. */
export function motifOf(band) {
  return (band && band.motif && BAND_MOTIFS[band.motif]) || null;
}
/** A motif that sets the row's cut (1D runs or a grid); a `fill` motif only tags the band pattern's own pieces. */
export const motifCutsRows = (motif) => !!(motif && (motif.rows || motif.grid));
/** The rows a motif declares (a grid: its tile's rows), or null (a fill motif: the band's own). */
export const motifRowCount = (motif) => (motif && motif.grid ? motif.grid.tile.length : motif && motif.rows ? motif.rows.length : null);
/** One row's depth (in) under a motif that cuts rows. */
export const motifRowDepth = (motif, H) => (motif.rowDepth || 1) * H;

const unitOf = (motif, L, H) => (motif.unit === 'H' ? H : L);
function rowSlots(motif, row) {
  if (motif.grid) return { offset: 0, slots: [{ len: 1, relief: null }] };
  const spec = motif.rows[row % motif.rows.length];
  // ornamental tiles (Fred 2026-12-28): a slot's optional third entry names its ORNAMENT (core/bricks/ornaments.js)
  return { offset: spec.offset || 0, slots: spec.seq.map(([len, relief, ornament]) => ({ len, relief, ...(ornament ? { ornament } : {}) })) };
}

/**
 * The cut of row `row` of a motif band: the row's run starts at `from` = d0 - bandStart along a run from the band's corner
 * line (a right-angle mitre moves one inch along per inch of depth); the lattice of slot boundaries (offset + the cycled
 * slot modules) is anchored at that corner line. The START piece runs to the first boundary that leaves it at least a
 * closer's floor plus half the row's depth (the mitre takes a triangle that deep); each later piece is one slot, a joint
 * shorter than its module. Returns the ribbonPieces inputs (pitch, sequence, forcedFStart) + the slot the second piece
 * takes (`firstSlot`) and, for a grid, the start piece's lattice column (`startColumn`).
 * `bond` (the band's optional FRAME_PRESETS `bond`, in the motif's unit): the lattice is anchored at the BOARD's corner line
 * instead, shifted `bond` along -- so bands declaring the same bond have their joints stacked across bands, and a bond of half
 * a piece lays them in running bond (2026-10-14, the short-brick presets). Absent: anchored at the band's own corner line.
 */
export function motifRowPlan(motif, { row, d0, d1, bandStart, L, H, J, bond }) {
  // brick-turned-units: `fit: 'run'` -- the slot is a share of a BRICK's pitch (L + J); each straight run lays whole units
  // fitted to its own length (primitive-ribbon.js fitRunLengths, `runFit`), the odd rows a half unit at both ends. A curved
  // run has no fit: it lays the same unit as a plain motif row (whole units, the odd rows starting on a half, one closer)
  if (motif.fit === 'run') {
    const P = motif.rows[row % motif.rows.length].seq[0][0] * (L + J), odd = row % 2 === 1;
    return { pitch: P - J, sequence: [P - J], forcedFStart: odd ? (P / 2 - J) / (P - J) : 1, firstSlot: 0,
      slots: [{ len: P, relief: motif.rows[row % motif.rows.length].seq[0][1] }], startColumn: 0, runFit: { unit: P, half: odd } };
  }
  const unit = unitOf(motif, L, H);
  const rs = rowSlots(motif, row), slots = rs.slots;
  const offset = bond === undefined ? rs.offset : rs.offset + bond - bandStart / unit;
  // the run's pitch (the closers' and the run merge's base) is one MODULE, joint included: an end closer the mitre cuts to a
  // sliver then merges into its neighbour under the 1.2 ceiling (MEASURED 9x12 at 1 in: on a one-cell pitch the merge was
  // refused at 1.23 and the sliver stayed, 0.17 of a cell)
  // `maxPieceFactor` (Fred 2026-10-15, the short-brick motifs): the closers and the merge are based on the motif's own piece
  // instead, so no closer or merged piece passes maxPieceFactor x its longest slot (a closer reaches CLOSER_MAX_FRACTION x the
  // pitch) -- on a whole-brick pitch a third-brick run's end pieces reached 3-4 bricks on short curves. Absent: as before.
  const pitch = motif.maxPieceFactor ? (motif.maxPieceFactor * (Math.max(...slots.map((s) => s.len)) * unit - J)) / CLOSER_MAX_FRACTION : unit;
  const from = d0 - bandStart;
  // the start piece's reach past the run's start: a closer's floor plus half the row's depth (a right-angle mitre's triangle);
  // under maxPieceFactor the floor alone -- a curve run starts on a smooth joint with no triangle, and that half depth made its
  // start piece 1.7-2x the motif's brick (MEASURED T1 9x12 notch); a mitre-clipped start sliver merges forward (ceiling above)
  const minEnd = from + J + MIN_CLOSER_FRACTION * (pitch - J) + (motif.maxPieceFactor ? 0 : (d1 - d0) / 2);
  const period = slots.reduce((s, x) => s + x.len, 0) * unit;
  // the boundary at the start of slot 0 of the period just before minEnd, then forward slot by slot
  let b = offset * unit + Math.floor((minEnd - offset * unit) / period - 1) * period, i = 0;
  while (b < minEnd - 1e-9) { b += slots[i].len * unit; i = (i + 1) % slots.length; }
  const ordered = slots.map((_, k) => slots[(i + k) % slots.length]);
  return {
    pitch,
    sequence: ordered.map((s) => s.len * unit - J),
    forcedFStart: (b - from - J) / pitch,
    firstSlot: i,
    slots,
    startColumn: Math.round(b / unit) - 1,
  };
}

/** A piece under the floor smaller than this (sq in) drops -- the yield's MEDIAL_HOLE_SQIN, a grout-wide fleck. */
export const MOTIF_FLECK_SQIN = 0.002;
/** The FLOOR of a motif-cut row: a quarter of its smallest slot piece x the row's depth (the run merge's own floor rule,
 *  piece-plan.js mergeSlivers, on the motif's module). `keep[k]` = piece k stays: a run piece under the floor AND under
 *  MOTIF_FLECK_SQIN does not; a bigger one stays (a small piece beats a hole -- MEASURED T15 7x10 1.25 in: dropping a
 *  sub-floor end closer left a 0.054-face bare patch). A corner's fan slice and a quoin always stay. The pitch of one module
 *  (motifRowPlan) is what keeps end slivers rare: the run merge takes them. null when every piece stays. */
export function motifFloorKeep(pieces, sources, plan, depth) {
  const floor = MIN_CLOSER_FRACTION * Math.min(plan.pitch, ...plan.sequence) * depth;
  // a small piece beats a hole (contour-bands.js yieldAtMedialLine's own rule): only a fleck that reads as joint drops
  const keep = pieces.map((p, k) => { const a = Math.abs(signedArea(p.polygon)); return !(sources[k] >= 0) || a >= floor || a >= MOTIF_FLECK_SQIN; });
  return keep.every(Boolean) ? null : keep;
}

/** A tile cell's relief: tile[row][col] as RELIEF_CHARS (outside the tile: flush). */
function cellRelief(tile, row, col) {
  const line = tile[row];
  return (line && RELIEF_CHARS[line[col]]) || 'flush';
}
const mod = (a, n) => ((a % n) + n) % n;

/** What an ARC run of a grid motif lays when its band has meanderCurves on (BAND_MOTIFS.<m>.curvePattern names one).
 *  A grid's columns do not line up row to row on a curve, so a curve never carries the key itself: it lays a plain,
 *  regular pattern ALONG each row, never across rows. `rows`: the motif rows (an int, negative from the last row, or
 *  'mid'), the whole row raised; `seq`: a relief sequence repeated from the run's start by piece, the same every row. */
export const CURVE_PATTERNS = Object.freeze({
  rings: { rows: [1, -2] },                       // the key's own border lines, continued round the curve
  along: { seq: ['flush', 'flush', 'raised'] },   // 2 field, 1 motif, repeating from the row's start
  plain: { rows: ['mid'] },                       // all field, one motif row in the middle
  meander: { tile: true },                        // the key's own row, its column picked by arc-length fraction
});
/** `tile: true`: the motif's own tile row, its column = the piece's fraction of the run x (an integer count of the tile's
 *  periods that fits the arc at its contour radius, one cell = plan.pitch), so each row turns at the same places. */
function curveRelief(pattern, row, rows, j, n, motif, prim, plan, frac) {
  const p = CURVE_PATTERNS[pattern];
  if (!p) return 'flush';
  if (p.tile && motif.grid) {
    const line = motif.grid.tile[row % motif.grid.tile.length];
    const periods = frac !== undefined ? 1 : Math.max(1, Math.round((prim.r * Math.abs(prim.theta2 - prim.theta1)) / (line.length * plan.pitch)));
    return RELIEF_CHARS[line[Math.floor((frac !== undefined ? frac : j / n) * periods * line.length) % line.length]] || 'flush';
  }
  if (p.rows && p.rows.some((r) => (r === 'mid' ? row === rows >> 1 : mod(r, rows) === row))) return 'raised';
  return p.seq ? p.seq[j % p.seq.length] : 'flush';
}

/** The unit tangent of a contour primitive at its start (`atEnd` false) or end, in the contour's travelling direction. */
function tangentOf(prim, atEnd) {
  if (prim.type === 'line') { const dx = prim.p1.x - prim.p0.x, dy = prim.p1.y - prim.p0.y, L = Math.hypot(dx, dy); return { x: dx / L, y: dy / L }; }
  const th = atEnd ? prim.theta2 : prim.theta1, d = Math.sign(prim.theta2 - prim.theta1) || 1;
  return { x: -Math.sin(th) * d, y: Math.cos(th) * d };
}
/** How many cells a run's end side is cut back at the band's full depth (`rows` cells): its junction's cut bisects the turn, so it
 *  moves tan(turn / 2) cells along per cell of depth -- back toward the run's middle on a convex turn (the inward side), away from it
 *  on a concave one (the run keeps its whole length). */
function endCutBack(prim, other, atEnd, rows) {
  const t = tangentOf(prim, atEnd), o = tangentOf(other, !atEnd), cross = t.x * o.y - t.y * o.x, dot = t.x * o.x + t.y * o.y;
  const convex = cross * (prim.nx * -t.y + prim.ny * t.x) * (atEnd ? 1 : -1) > 0;
  return convex ? Math.abs(Math.tan(Math.atan2(Math.abs(cross), dot) / 2)) * rows : 0;
}

/** Where a piece of a straight run sits on the run's own lattice, in CELLS (pitch = one cell): `u` its centre along the run from the
 *  contour's start vertex, `v` from its end, `len` the contour's length. The corner square is anchored at the contour's vertex (the
 *  mitre only cuts the inner rows' pieces away), so u / v read the same for every row -- the columns line up row to row. An end
 *  running into a curve's fan (`mitre*` false) carries no corner square; its key stops where the fan's cut leaves EVERY row
 *  (`z0` / `z1`, the key zone in cells), so the key still ends on a whole period. */
export function runCell(piece, primitives, src, pitch, rows) {
  const prim = primitives[src], N = primitives.length, prev = primitives[(src + N - 1) % N], next = primitives[(src + 1) % N];
  const dx = prim.p1.x - prim.p0.x, dy = prim.p1.y - prim.p0.y, L = Math.hypot(dx, dy);
  const pts = piece.polygon, cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
  const s = ((cx - prim.p0.x) * dx + (cy - prim.p0.y) * dy) / L, mitreStart = prev.type === 'line', mitreEnd = next.type === 'line';
  const len = L / pitch;
  return { u: s / pitch, v: (L - s) / pitch, len, mitreStart, mitreEnd,
    z0: mitreStart ? rows : endCutBack(prim, prev, false, rows), z1: len - (mitreEnd ? rows : endCutBack(prim, next, true, rows)) };
}

/** The relief of piece j (of n) of one run, at row `row` of `rows`. `curves`: the band's own meanderCurves setting
 *  (false on a migrated legacy board -- app-init.js MIGRATIONS); with the motif's declared curvePattern it lays that
 *  pattern on an arc run instead of flush. Every straight run, and every motif without a curvePattern, is unchanged. */
function runRelief(motif, plan, row, rows, j, n, src, primitives, curves, piece) {
  if (motif.fill) return motif.fill;
  if (!(src >= 0)) return 'flush'; // a corner's fan slice or a quoin
  const isArc = primitives[src] && primitives[src].type === 'arc';
  if (motif.grid) {
    if (isArc) return curves && motif.curvePattern ? curveRelief(motif.curvePattern, row, rows, j, n, motif, primitives[src], plan) : 'flush'; // a grid's columns do not line up row to row on a curve
    const { tile, corner } = motif.grid;
    const R = rows, c = plan.startColumn + j, cEnd = plan.startColumn + (n - 1 - j);
    const line = tile[row % tile.length];
    if (curves && motif.curvePattern) {
      // a straight run of a band with the curve rule on, laid on ONE lattice read from where each piece physically sits, so
      // every row of the run lines up with its neighbours whatever its pieces' count or size. u = the piece's centre along the
      // run from the contour's start, v = from its end, in cells; a MITRED end carries the corner square, an end
      // running into a curve's fan carries none. Between the two the key's columns
      // stretch / squeeze to a WHOLE number of periods (clean at both ends); a run with no room for one lays the motif's
      // shortPattern (whole rows) -- a key squeezed under one cell a column would only smear.
      const { u, v, len, mitreStart, mitreEnd, z0, z1 } = runCell(piece, primitives, src, plan.pitch, R);
      const midC = z1 - z0;
      // a run STARTING at a curve's fan: the engine lays every run of a row from one mitre-anchored lattice, so this run's joints
      // stagger row to row; whole rows (fanStartPattern) are always aligned
      if (!mitreStart && motif.fanStartPattern) return curveRelief(motif.fanStartPattern, row, rows, j, n, motif, null, plan, 0);
      if (midC < line.length) return curveRelief(motif.shortPattern || motif.curvePattern, row, rows, j, n, motif, null, plan, Math.min(0.999, Math.max(0, u / len)));
      if (mitreStart && u < R) return cellRelief(corner, row, Math.max(0, Math.floor(u)));
      if (mitreEnd && v < R) return cellRelief(corner, row, Math.max(0, Math.floor(v)));
      if (u < z0 || u > z1) return RELIEF_CHARS[line[mod(Math.floor(u < z0 ? u - z0 : u - z1), line.length)]] || 'flush'; // a fan's ragged cut: the key runs on
      const uc = Math.floor(u) + 0.5; // the cell's centre: a piece a little off the lattice still reads its cell's column
      return RELIEF_CHARS[line[Math.floor(((uc - z0) * Math.floor(midC / line.length) * line.length) / midC) % line.length]] || 'flush'; // whole periods, z0 -> z1
    }
    if (c < R) return cellRelief(corner, row, c);
    if (cEnd < R) return cellRelief(corner, row, cEnd);
    return RELIEF_CHARS[line[mod(c, line.length)]] || 'flush';
  }
  if (j === 0 || j === n - 1) return motif.ends || 'flush';
  return plan.slots[(plan.firstSlot + j - 1) % plan.slots.length].relief || 'flush';
}

/** Ornamental tiles: the way a piece laid along contour primitive `prim` faces -- OUTWARD (away from the frame's inside),
 *  so a strip's eggs / teeth and a tile's top read the same all round the frame. A line's inward normal is (nx, ny); an
 *  arc's inside is toward its centre when radialSign is 1 (primitive-ribbon.js: depth shrinks r by radialSign x d). */
export function ornamentUpOf(prim, polygon) {
  if (!prim) return null;
  if (prim.type === 'line') return Number.isFinite(prim.nx) ? { x: -prim.nx, y: -prim.ny } : null;
  const cx = polygon.reduce((a, q) => a + q.x, 0) / polygon.length - prim.cx, cy = polygon.reduce((a, q) => a + q.y, 0) / polygon.length - prim.cy;
  const L = Math.hypot(cx, cy) || 1, s = prim.radialSign || 1;
  return { x: (s * cx) / L, y: (s * cy) / L };
}
const r4 = (v) => Math.round(v * 1e4) / 1e4;

/**
 * Tags one laid row: each piece gets `relief` and its heightOffset + RELIEF_LEVELS[relief]. `sources[k]` = the primitive
 * piece k was laid from (primitive-ribbon.js ribbonPieces; -1 a fan slice, -2 a quoin); a RUN = consecutive pieces of one
 * source, j its piece's place in it (0 = the start corner). `meanderCurves` is the BAND's own resolved setting
 * (editor-brick-tool.js frameBandsOf). Ornamental tiles: a run's INNER piece whose slot names an ornament carries it,
 * `ornament: { id, up, profile?, relief? }` (`style` = the band's own resolved ornamentProfile / ornamentRelief; absent = the
 * motif's own) -- a run's corner pieces stay plain, as a fan slice and a quoin (and a piece the later cuts leave shorter
 * than a whole cell: contour-bands.js, ornaments.js ornamentFits). Returns new piece objects (the
 * input is not touched).
 */
export function tagMotifRow(pieces, sources, primitives, motif, plan, row, rows, meanderCurves, style = null) {
  const out = pieces.slice();
  for (let k = 0; k < pieces.length;) {
    let e = k + 1;
    while (e < pieces.length && sources[e] === sources[k]) e++;
    for (let j = 0; j < e - k; j++) {
      const p = pieces[k + j];
      const relief = runRelief(motif, plan, row, rows, j, e - k, sources[k], primitives, meanderCurves, p);
      // a raised piece of a motif declaring raisedTop 'flat' / joinRaised carries it (the height mask reads both)
      const raisedLook = relief === 'raised' ? { ...(motif.raisedTop === 'flat' ? { topFlat: true } : {}), ...(motif.joinRaised ? { joinRaised: true } : {}) } : {};
      const slot = !motif.grid && !motif.fill && sources[k] >= 0 && j > 0 && j < e - k - 1 ? plan.slots[(plan.firstSlot + j - 1) % plan.slots.length] : null;
      const up = slot && slot.ornament ? ornamentUpOf(primitives[sources[k]], p.polygon) : null;
      const ornament = slot && slot.ornament ? { ornament: { id: slot.ornament, ...(up ? { up: { x: r4(up.x), y: r4(up.y) } } : {}),
        ...(style && style.profile ? { profile: style.profile } : {}), ...(style && style.relief ? { relief: style.relief } : {}),
        // stone-fills (2026-12-31): a fill on a run's long piece lays as one continuous strip (ornaments.js clipCutIn)
        ...(isFillMotif(slot.ornament) ? { run: true } : {}) } } : {};
      // brick-turned-units: a raised run piece of a motif declaring a TOP PROFILE carries it, its axis read off the piece
      const axis = relief === 'raised' && motif.top && sources[k] >= 0 ? motifTopAxis(p, primitives[sources[k]], motif, plan, row, j, e - k) : null;
      if (axis) raisedLook.top = { profile: motif.top, axis };
      out[k + j] = { ...p, relief, heightOffset: (p.heightOffset || 0) + (RELIEF_LEVELS[relief] || 0), ...raisedLook, ...ornament };
    }
    k = e;
  }
  return out;
}

/** brick-turned-units (library.js TOP_PROFILES): the top AXIS of piece j (of n) of a run laid from `prim`, in board inches
 *  (height-profile.js topAxisDistance). motif.topAxis:
 *    'across' -- the arris runs across the band (the band's normal; on an arc, radial) through the piece: at its middle,
 *                or -- a `runFit` half row's end halves (motifRowPlan) -- on the piece's edge at the run's end (the half
 *                is one face of a unit centred there; a curved run's end is a closer, its arris in its middle);
 *    'along'  -- the row's centre line (an arc: its mid radius), reach half the row each side: every piece of the run,
 *                mitred corner pieces included, reads the same section, so the mitre joins two equal sections. */
export function motifTopAxis(piece, prim, motif, plan, row, j, n) {
  const pts = piece.polygon;
  if (!pts || pts.length < 3 || !prim) return null;
  const extent = (u, o) => { let lo = Infinity, hi = -Infinity; for (const q of pts) { const s = (q.x - o.x) * u.x + (q.y - o.y) * u.y; lo = Math.min(lo, s); hi = Math.max(hi, s); } return [lo, hi]; };
  const half = !!(plan && plan.runFit && plan.runFit.half);
  const ridgeAt = half && j === 0 ? 0 : half && j === n - 1 && n > 1 && prim.type === 'line' ? 1 : 0.5;
  if (prim.type === 'line') {
    const L = Math.hypot(prim.p1.x - prim.p0.x, prim.p1.y - prim.p0.y) || 1;
    const t = { x: (prim.p1.x - prim.p0.x) / L, y: (prim.p1.y - prim.p0.y) / L }, nrm = { x: prim.nx, y: prim.ny };
    const u = motif.topAxis === 'along' ? nrm : t;
    const [lo, hi] = extent(u, prim.p0);
    const s = motif.topAxis === 'along' ? (lo + hi) / 2 : lo + ridgeAt * (hi - lo);
    return { kind: 'line', ax: prim.p0.x + u.x * s, ay: prim.p0.y + u.y * s, ux: u.x, uy: u.y, a: s - lo, b: hi - s };
  }
  if (motif.topAxis === 'along') {
    const rs = pts.map((q) => Math.hypot(q.x - prim.cx, q.y - prim.cy)), lo = Math.min(...rs), hi = Math.max(...rs);
    return { kind: 'circle', cx: prim.cx, cy: prim.cy, r: (lo + hi) / 2, a: (hi - lo) / 2, b: (hi - lo) / 2 };
  }
  const c = { x: pts.reduce((a, q) => a + q.x, 0) / pts.length, y: pts.reduce((a, q) => a + q.y, 0) / pts.length };
  const th = Math.atan2(c.y - prim.cy, c.x - prim.cx), dir = Math.sign(prim.theta2 - prim.theta1) || 1;
  const u = { x: -Math.sin(th) * dir, y: Math.cos(th) * dir };
  const [lo, hi] = extent(u, c);
  const s = lo + ridgeAt * (hi - lo);
  return { kind: 'line', ax: c.x + u.x * s, ay: c.y + u.y * s, ux: u.x, uy: u.y, a: s - lo, b: hi - s };
}

/** brick-turned-units (library.js QUOIN_TYPES): a band's corner blocks (sources -2) take their corner type -- its relief
 *  (replacing the flush tag the motif gave them) and its top profile, if any. New piece objects; the rest as they were. */
export function tagQuoins(pieces, sources, quoinType) {
  if (!quoinType) return pieces;
  return pieces.map((p, i) => {
    if (sources[i] !== -2) return p;
    const was = p.relief && RELIEF_LEVELS[p.relief] !== undefined ? RELIEF_LEVELS[p.relief] : 0;
    const relief = quoinType.relief || 'flush';
    const { top: _drop, topFlat: _f, joinRaised: _j, ...rest } = p;
    const axis = quoinType.top ? quoinDiagonalAxis(p.polygon) : null;
    return { ...rest, relief, heightOffset: (p.heightOffset || 0) - was + (RELIEF_LEVELS[relief] || 0), ...(axis ? { top: { profile: quoinType.top, axis } } : {}) };
  });
}
/** A corner block's MITRE axis (for a quoin type with a top profile): the diagonal from its outer corner (the block's first
 *  vertex, primitive-ribbon.js buildBlockJoint) to the opposite one, each reach out to the farthest vertex on its side. */
function quoinDiagonalAxis(poly) {
  if (!poly || poly.length !== 4) return null;
  const o = poly[0], q = poly[2], L = Math.hypot(q.x - o.x, q.y - o.y);
  if (!(L > 1e-9)) return null;
  const u = { x: -(q.y - o.y) / L, y: (q.x - o.x) / L };
  const ds = poly.map((v) => (v.x - o.x) * u.x + (v.y - o.y) * u.y);
  return { kind: 'line', ax: o.x, ay: o.y, ux: u.x, uy: u.y, a: Math.max(0, -Math.min(...ds)), b: Math.max(0, ...ds) };
}

/** A band's declared relief for the WALL inside it (`insideRelief`, e.g. the recessed panel), or null. */
export function insideReliefOf(bands) {
  const b = (bands || []).find((x) => x && RELIEF_LEVELS[x.insideRelief] !== undefined);
  return b ? b.insideRelief : null;
}
/** The wall's pieces with that relief applied (new objects). */
export function tagInsideRelief(bricks, relief) {
  const level = RELIEF_LEVELS[relief] || 0;
  // a piece already tagged (a wall panel's unit, brick-turned-units) keeps its own relief; no wall piece was tagged before
  return bricks.map((b) => (b.relief ? b : { ...b, relief, heightOffset: (b.heightOffset || 0) + level }));
}

/** Brick frame redo (Fred 2026-12-26, "Share of Max Height"; library.js RELIEF_SHARE): the laid pieces of ONE element under
 *  the share rule -- each relief-tagged piece's absolute RELIEF_LEVELS lift is replaced by its RELIEF_SHARE_LEVELS share of
 *  `maxIn` (the board's Max Height), and with `lowerBase` (a frame that raises anything) every piece sits RELIEF_SHARE x
 *  maxIn lower, so a raised piece ends exactly where an untagged one stood. New piece objects; an untagged piece of an
 *  element that raises nothing is returned as it was. */
export function shareRelief(pieces, maxIn, lowerBase = false) {
  const base = lowerBase ? -RELIEF_SHARE * maxIn : 0;
  return pieces.map((b) => {
    const tag = b.relief && RELIEF_LEVELS[b.relief] !== undefined ? b.relief : null;
    if (!tag && !base) return b;
    const own = (b.heightOffset || 0) - (tag ? RELIEF_LEVELS[tag] : 0); // the piece's own offset (jitter), its lift taken off
    return { ...b, heightOffset: own + (tag ? RELIEF_SHARE_LEVELS[tag] * maxIn : 0) + base };
  });
}
/** brick-relief-ratio (Fred 2026-12-27; library.js RELIEF_NEIGHBOUR_RATIO): the laid pieces of ONE element under the ratio
 *  rule -- each piece's absolute RELIEF_LEVELS lift (if tagged) is replaced by its level's top, RELIEF_STEPS ratio steps below
 *  `maxIn`: with `raises` (an element that raises anything) raised at Max Height, flush / untagged one step down, recessed
 *  two; without, every step one fewer (plain at Max Height, recessed one step down). New piece objects; a piece whose
 *  height does not move is returned as it was. */
export function ratioRelief(pieces, maxIn, raises = false) {
  const shift = raises ? 0 : 1;
  return pieces.map((b) => {
    const tag = b.relief && RELIEF_LEVELS[b.relief] !== undefined ? b.relief : null;
    const steps = RELIEF_STEPS[tag || 'flush'] - shift;
    if (!tag && steps <= 0) return b;
    const own = (b.heightOffset || 0) - (tag ? RELIEF_LEVELS[tag] : 0); // the piece's own offset (jitter), its lift taken off
    return { ...b, heightOffset: own + (reliefRatioShare(steps) - 1) * maxIn };
  });
}
/** Whether a laid element raises anything (a piece tagged raised). */
export const raisesAny = (pieces) => pieces.some((b) => b.relief === 'raised');
/** Whether a laid element sinks anything (a piece tagged recessed). */
export const recessesAny = (pieces) => pieces.some((b) => b.relief === 'recessed');

/** frame-accent-lift: the relief levels a BAND_MOTIFS entry declares (its fill, its ends, each row slot, each grid cell) --
 *  read from the motif's data, as tagMotifRow lays them. An unknown motif declares none. */
export function motifReliefs(motifId) {
  const m = motifId ? BAND_MOTIFS[motifId] : null, out = new Set();
  if (!m) return out;
  if (m.fill) out.add(m.fill);
  if (m.ends) out.add(m.ends);
  for (const r of m.rows || []) for (const slot of r.seq || []) out.add(slot[1]);
  for (const line of [...((m.grid && m.grid.tile) || []), ...((m.grid && m.grid.corner) || [])]) for (const ch of line) if (RELIEF_CHARS[ch]) out.add(RELIEF_CHARS[ch]);
  return out;
}
/** frame-accent-lift (Fred 2026-12-29, "these should be considered accents, and adjustable"): where a relief level stands
 *  under each rule, as an offset from Max Height (`maxIn`) -- the very values shareRelief / ratioRelief / RELIEF_LEVELS
 *  give a piece of that level, its own jitter aside. `raises` = the element raises anything (the share / ratio rules lower
 *  its plain pieces then). An untagged piece stands at the 'flush' level. */
export function reliefLevelOffset(rule, maxIn, raises, level) {
  if (rule === 'share') return (RELIEF_SHARE_LEVELS[level] || 0) * maxIn + (raises ? -RELIEF_SHARE * maxIn : 0);
  if (rule === 'ratio') {
    const steps = RELIEF_STEPS[level] - (raises ? 0 : 1);
    return steps <= 0 ? 0 : (reliefRatioShare(steps) - 1) * maxIn;
  }
  return RELIEF_LEVELS[level] || 0;
}
/** The element's LEAD accent level: 'raised' when it raises anything, else 'recessed' when it sinks anything, else null. */
export const accentLeadOf = (raises, recesses) => (raises ? 'raised' : recesses ? 'recessed' : null);
/** The accent lift an element lays with TODAY under `rule` (Accent lift absent): how far its lead level stands from its
 *  plain one (+ raised above, - recessed below), in inches; 0 when it lays no accent. */
export function accentLiftToday(rule, maxIn, raises, recesses) {
  const lead = accentLeadOf(raises, recesses);
  return lead ? reliefLevelOffset(rule, maxIn, raises, lead) - reliefLevelOffset(rule, maxIn, raises, 'flush') : 0;
}
/** The laid pieces of ONE element with their accents at `liftIn` (the board's Accent lift, inches, signed) -- applied AFTER
 *  the board's relief rule, the one place a relief level becomes a height. Its plain (untagged / flush) pieces never move.
 *  accent-lift-only (Fred 2027-01-01, "remove the toggle then only keep the accent lift slider"; "raised flush recess is
 *  only a value of lift"): EVERY accent piece -- tagged raised or recessed, whatever tagged it -- stands exactly `liftIn`
 *  from the element's plain level: + all rise, 0 all level with the plain pieces, - all sink (no mirrored level any more).
 *  `raises` / `recesses`: the element's (a frame's bands + arch are one element, as the rules read them; the relief rule
 *  places the plain level by them), default these pieces'. New piece objects for the pieces that move (a piece already at
 *  its height is returned as it was). */
export function liftAccents(pieces, rule, maxIn, liftIn, { raises = raisesAny(pieces) } = {}) {
  if (!Number.isFinite(liftIn)) return pieces;
  const flush = reliefLevelOffset(rule, maxIn, raises, 'flush');
  return pieces.map((b) => {
    if (b.relief !== 'raised' && b.relief !== 'recessed') return b;
    const shift = flush + liftIn - reliefLevelOffset(rule, maxIn, raises, b.relief); // its rule level off, the plain level + the lift on
    return Math.abs(shift) > 1e-12 ? { ...b, heightOffset: (b.heightOffset || 0) + shift } : b;
  });
}
