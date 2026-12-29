/**
 * core/bricks/layouts/bond.js — PORTABLE (see rng.js). The 'bond' layout: rectangular bricks in
 * horizontal courses, clipped to `boardOutline`.
 *
 * H23 item 72 (advisor, "patterns of different width" / ref_brick_bond_zones.jpg): the wall can be
 * split into horizontal ZONES, top -> bottom, each with its own declared PATTERN (library.js's own
 * `BRICK_PATTERNS` table -- F35 item 7, the SAME table Frame bands read, per the advisor-approved
 * shared (u,v) proposal: u=along a course, v=across courses, exactly `colPitch`/`coursePitch` below).
 * Each zone is `{ pattern, rows }` or `{ pattern, heightIn }` (`bond` is kept as a deprecated alias
 * for `pattern` -- every pre-item-7 caller used that field name); a zone with neither is a FILL zone
 * that absorbs whatever height the sized zones don't claim (if several zones are unsized, they split
 * the leftover height evenly). Default (no zones given) = a single stretcher zone covering the whole
 * board, i.e. byte-identical to the pre-zones behaviour.
 *
 * Only `BRICK_PATTERNS` entries of `kind:'course'` (stretcher/stack/soldier/header) or
 * `'course-alternating'` (flemish) are meaningful here -- a `'tile2d'` pattern (herringbone/
 * basketweave) needs a genuinely different cell-generation algorithm (its own layout file, same
 * category as fieldstone.js) and is never reachable through a zone; `patternFor` falls back to
 * stretcher for any name this file can't lay out itself, same graceful-fallback convention the
 * pre-item-7 `bondKind()` already used.
 *
 * Produces CELLS only (geometry + adjacency) -- no pieces, no suppression, no samples. Those are
 * shape-agnostic and live in pieces.js/suppression.js/samples.js, operating on whatever a layout
 * hands back here (Fred/the advisor: "nothing in suppression/clumping/frame/pieces assumes
 * rectangles beyond the bond layout itself").
 *
 * Edge treatment, H23 item 74 (de, F35 item 1 review: "a brick crossing the edge should be CUT,
 * not dropped or left hanging"): every cell is clipped to `boardOutline` via geometry.js's own
 * clipPolygonToBoard -- an EXACT cut, never stretched (a cut-down brick's own remaining shape is
 * still its true physical size, just trimmed, same as a real last-brick-in-a-row cut to fit a
 * wall), for a convex OR concave board alike (H23 item 76 cont.: concave boards used to fall back
 * to a keep-whole-or-drop heuristic that MEASURED 0.26-0.44in gaps at a concave Frame interior --
 * `clipPolygonToBoard` now cuts exactly there too). Adjacency/course assignment below still uses
 * each cell's own UNCLIPPED grid centre (cx/cy) -- clipping only trims the stored polygon, never
 * the logical grid position neighbours/suppression reason about.
 */
import { rectPolygon } from '../geometry.js';
import { clipBoardCellParts, recordCellParts, orphanParentId } from '../cell-parts.js';
import { BRICK_PATTERNS, MIN_PIECE_FRACTION, RUSTIC, COURSE_ROW_ORIGIN, ridgeAngleOf } from '../library.js';
import { hashedRandom } from '../rng.js';
import { SMALL_CUT_RULES } from '../small-cuts.js';

function patternFor(name) {
  const p = BRICK_PATTERNS[name];
  return (p && (p.kind === 'course' || p.kind === 'course-alternating')) ? { ...p, id: name } : BRICK_PATTERNS.stretcher;
}

// T86 item 15 (Fred, shots/fred/empty_course_top.png: "empty line of brick, can it be filled with
// half bricks"): the SAME quarter-brick floor this project already uses elsewhere for "is a leftover
// piece worth keeping" -- library.js MIN_PIECE_FRACTION, the one shared declaration (T86 item 28).

// Exported for band-course.js's own reuse (F35 item 8: the Frame per-band pattern picker needs the
// SAME pitch/cross-axis convention, placed along a curved band's own (u,v) frame instead of flat x/y).
export const axisLen = (axis, L, H) => (axis === 'height' ? H : L);

/** This pattern's own COURSE HEIGHT (the `v`/cross dimension every row-generator below agrees on,
 *  used by resolveZones for pitch/row-count math before any row is actually built). flemish's own
 *  course height is simply brickHeightIn regardless of its own stretcher/header alternation -- a
 *  header SHOWS its end face but is still the SAME physical brick height as the stretcher beside it
 *  in a real flemish course (one course = one row of bricks, always).
 *  T86 item 2: exported for contour-bands.js's own reuse, same reason `axisLen` already is -- the
 *  SAME row-depth convention, now needed by the Frame-band engine too (replacing band-course.js). */
export function courseHeightFor(pattern, L, H) {
  return pattern.kind === 'course-alternating' ? H : axisLen(pattern.crossAxis, L, H);
}

/** Resolve a declared zone list into a concrete per-zone row count, given the board's total
 *  height -- an unsized zone (no `rows`/`heightIn`) fills whatever's left over. */
/** Wall presets (Fred 2026-12-28, B Banded running bond): a zone whose pattern is a 'course-cycle' entry
 *  (library.js BRICK_PATTERNS) becomes its declared cycle of plain zones, repeated top -> bottom: to the zone's own
 *  `rows` (the last cycle cut there), else past its height (`heightIn`, or the whole board) -- the bond lay stops at
 *  the board's edge as for any zone list. No layout of its own: the cycle's courses are laid by the code below. */
function expandCycles(list, pitchFor, totalHeight) {
  return list.flatMap((z) => {
    const def = BRICK_PATTERNS[z.pattern || z.bond];
    if (!def || def.kind !== 'course-cycle') return [z];
    const cycle = def.cycle.filter((c) => c.rows > 0);
    const out = [];
    if (z.rows != null) {
      for (let left = z.rows, k = 0; left > 0; k++) { const c = cycle[k % cycle.length], n = Math.min(c.rows, left); out.push({ pattern: c.pattern, rows: n }); left -= n; }
      return out;
    }
    const cycleIn = cycle.reduce((s, c) => s + c.rows * pitchFor(c.pattern), 0);
    const target = z.heightIn != null ? z.heightIn : totalHeight;
    for (let h = 0; h <= target + cycleIn; h += cycleIn) for (const c of cycle) out.push({ pattern: c.pattern, rows: c.rows });
    return out;
  });
}

function resolveZones(set, zones, totalHeight) {
  const J = set.grout.widthIn;
  const pitchFor = (name) => courseHeightFor(patternFor(name), set.brickLengthIn, set.brickHeightIn) + J;
  const list = expandCycles((zones && zones.length) ? zones : [{ pattern: 'stretcher' }], pitchFor, totalHeight);

  const sized = list.map((z) => {
    const pattern = z.pattern || z.bond || 'stretcher'; // z.bond: deprecated pre-item-7 alias
    const pitch = pitchFor(pattern);
    if (z.rows != null) return { pattern, pitch, rows: z.rows };
    if (z.heightIn != null) return { pattern, pitch, rows: Math.max(1, Math.round(z.heightIn / pitch)) };
    return { pattern, pitch, rows: null };
  });

  const fixedHeight = sized.filter((z) => z.rows != null).reduce((s, z) => s + z.rows * z.pitch, 0);
  const unsized = sized.filter((z) => z.rows == null);
  if (unsized.length) {
    const share = Math.max(0, totalHeight - fixedHeight) / unsized.length;
    for (const z of unsized) z.rows = Math.max(1, Math.ceil(share / z.pitch));
  }
  return sized;
}

/** 'course' kind (stretcher/stack/soldier/header): the pre-item-7 uniform-grid row, generalised
 *  from a `rotated` boolean to an explicit `pitchAxis`/`crossAxis` pair -- `rotated` could only ever
 *  express "swap both axes together", which covers stretcher/stack/soldier but not header (header
 *  needs ONLY its pitch axis swapped; its own cross/course-height axis is brickHeightIn either way,
 *  same as stretcher/stack -- "the brick's own HEIGHT face shows AND also spans the course height",
 *  library.js's own FRAME_PRESETS comment). `staggerFrac` (0..1, a FRACTION of colPitch, not a bare
 *  bool) generalises the old `stagger && c%2===1 ? colPitch/2 : 0` to any declared offset fraction. */
function uniformRow(courseIndex, pattern, minX, maxX, courseCy, cH, L, H, J) {
  const cL = axisLen(pattern.pitchAxis, L, H);
  const colPitch = cL + J;
  const staggerFrac = pattern.staggerFrac || 0;
  const stagger = (staggerFrac > 0 && courseIndex % 2 === 1) ? colPitch * staggerFrac : 0;
  const colCount = Math.ceil((maxX - minX + colPitch) / colPitch) + 1;
  const row = [];
  for (let i = -1; i < colCount; i++) {
    const cx = minX - stagger + i * colPitch + cL / 2;
    if (cx + cL / 2 < minX - 1e-6 || cx - cL / 2 > maxX + 1e-6) continue;
    const polygon = rectPolygon(cx, courseCy, cL / 2, cH / 2);
    row.push({ courseIndex, colIndex: row.length, cx, cy: courseCy, polygon });
  }
  return row;
}

/** 'course-alternating' (flemish): the textbook bond -- one course repeats [stretcher(L), header(H)]
 *  end to end (period = L+J+H+J), and alternate courses are offset by HALF that period so every
 *  header centres over the MIDDLE of a stretcher in the course below (and vice versa) -- the
 *  standard historical flemish-bond stagger, not independently re-derived. Walks a generous run of
 *  repeat units from well before `minX` so a partial unit at either true edge is still included
 *  (clipPolygonToBoard trims it to the real outline afterward, same as every other pattern here). */
/**
 * T86 item 27 (Fred, for 37's pattern builder F35-31e): a CUSTOM BOND from a tile -- `customBond = { courses: [{
 * pieces, offset }] }`, repeated course by course (course c uses courses[c mod n], c = the tile row from library.js
 * COURSE_ROW_ORIGIN: the wall's bottom course is courses[0], as accentCuts' row 0 is -- T86-27 correction). `pieces` = lengths in brick units (1, 1/2, 1/4, 3/4 ...), repeated along the
 * course; a piece of p bricks spans p pitches less one joint (L + (p - 1)(L + J): two halves + their joint = one
 * brick). `offset` = the course's shift in brick pitches. The ends are cut by the board clip like any course
 * (closers). Courses are stretcher-high. A built-in bond is a tile too: stretcher = [{pieces:[1], offset:0},
 * {pieces:[1], offset:0.5}] lays exactly uniformRow's bricks (the same arithmetic, pinned by a test).
 */
function customRow(courseIndex, bond, minX, maxX, courseCy, cH, L, J) {
  const course = bond.courses[courseIndex % bond.courses.length] || {};
  const seq = (course.pieces || []).map(Number).filter((p) => p > 0);
  if (!seq.length) return [];
  const pitch = L + J, offset = Number(course.offset) || 0;
  const periodUnits = seq.reduce((s, p) => s + p, 0);
  let u = 0; // the first piece's start, in pitches from minX - offset * pitch: one period before the course's left edge
  while (-offset + u > 0) u -= periodUnits;
  u -= periodUnits;
  const row = [];
  for (let k = 0; minX - offset * pitch + u * pitch < maxX + pitch; k++) {
    const p = seq[k % seq.length], len = L + (p - 1) * pitch;
    const cx = minX - offset * pitch + u * pitch + len / 2;
    if (!(cx + len / 2 < minX - 1e-6 || cx - len / 2 > maxX + 1e-6)) {
      row.push({ courseIndex, colIndex: row.length, cx, cy: courseCy, polygon: rectPolygon(cx, courseCy, len / 2, cH / 2) });
    }
    u += p;
  }
  return row;
}

function flemishRow(courseIndex, minX, maxX, courseCy, cH, L, H, J) {
  const period = L + J + H + J;
  const phase = (courseIndex % 2 === 1) ? period / 2 : 0;
  const row = [];
  let x = minX - phase - period;
  while (x < maxX + period) {
    const units = [{ x0: x, w: L }, { x0: x + L + J, w: H }];
    for (const u of units) {
      const cx = u.x0 + u.w / 2;
      if (!(cx + u.w / 2 < minX - 1e-6 || cx - u.w / 2 > maxX + 1e-6)) {
        const polygon = rectPolygon(cx, courseCy, u.w / 2, cH / 2);
        row.push({ courseIndex, colIndex: row.length, cx, cy: courseCy, polygon });
      }
    }
    x += period;
  }
  return row;
}

function englishRow(courseIndex, minX, maxX, courseCy, cH, L, H, J) {
  const isHeader = courseIndex % 2 === 1;
  const w = isHeader ? H : L;
  const pitch = w + J;
  const stagger = (!isHeader && (courseIndex % 4 === 2)) ? (L + J) * 0.5 : 0;
  const row = [];
  let x = minX - stagger - pitch;
  while (x < maxX + pitch) {
    const cx = x + w / 2;
    if (!(cx + w / 2 < minX - 1e-6 || cx - w / 2 > maxX + 1e-6)) {
      row.push({ courseIndex, colIndex: row.length, cx, cy: courseCy, polygon: rectPolygon(cx, courseCy, w / 2, cH / 2) });
    }
    x += pitch;
  }
  return row;
}

function monkRow(courseIndex, minX, maxX, courseCy, cH, L, H, J) {
  const period = 2 * (L + J) + (H + J);
  const phase = (courseIndex % 3) * (L + J);
  const row = [];
  let x = minX - phase - period;
  while (x < maxX + period) {
    const units = [{ x0: x, w: L }, { x0: x + L + J, w: L }, { x0: x + 2 * (L + J), w: H }];
    for (const u of units) {
      const cx = u.x0 + u.w / 2;
      if (!(cx + u.w / 2 < minX - 1e-6 || cx - u.w / 2 > maxX + 1e-6)) {
        row.push({ courseIndex, colIndex: row.length, cx, cy: courseCy, polygon: rectPolygon(cx, courseCy, u.w / 2, cH / 2) });
      }
    }
    x += period;
  }
  return row;
}

/**
 * @param {{x:number,y:number}[]} boardOutline — closed polygon, board inches
 * @param {{brickLengthIn:number, brickHeightIn:number, grout:{widthIn:number}}} set — the active brick set
 * @param {{pattern?:string, bond?:string, rows?:number, heightIn?:number}[]} [zones] — top -> bottom
 *   (`pattern` is any library.BRICK_PATTERNS key of kind 'course'/'course-alternating'; `bond` is a
 *   deprecated pre-item-7 alias, still read when `pattern` is omitted)
 * @returns {{cells: Array}} cells[i] = { id, polygon, courseIndex, colIndex, neighbors:{left,right,above,below} }
 */
/** T86 item 22: a RUNNING-BOND course with rustic lengths (library.js RUSTIC): the same start as uniformRow (stagger
 *  included), each brick's length drawn in the declared range (seeded), nudged so its joint keeps RUSTIC.minLap of a
 *  brick away from every joint of the course below. Returns the row and its joints (for the next course). */
function rusticRow(courseIndex, minX, maxX, courseCy, cH, L, J, stagger, rustic, seed, below) {
  const lo = L * (1 - RUSTIC.lengthSpread * rustic), hi = L * (1 + RUSTIC.lengthSpread * rustic), lap = RUSTIC.minLap * L;
  const row = [], joints = [];
  let x = minX - stagger - (L + J);
  for (let k = 0; x < maxX + L + J; k++) {
    let len = lo + (hi - lo) * hashedRandom(seed, 'rustic-length', courseIndex * 100003 + k);
    const clear = (l) => below.every((j) => Math.abs(x + l + J / 2 - j) >= lap - 1e-9);
    if (!clear(len)) {
      // the length closest to the drawn one, in range, whose joint clears EVERY joint below (just past one of them)
      const options = below.flatMap((j) => [j + lap - J / 2 - x, j - lap - J / 2 - x]).filter((l) => l >= lo && l <= hi && clear(l));
      if (options.length) len = options.reduce((a, b) => (Math.abs(b - len) < Math.abs(a - len) ? b : a));
    }
    const cx = x + len / 2;
    if (!(cx + len / 2 < minX - 1e-6 || cx - len / 2 > maxX + 1e-6)) {
      row.push({ courseIndex, colIndex: row.length, cx, cy: courseCy, polygon: rectPolygon(cx, courseCy, len / 2, cH / 2) });
    }
    joints.push(x + len + J / 2);
    x += len + J;
  }
  return { row, joints };
}
/** A tile row for course `c` (counted from the top, as laid) of `last + 1` courses -- library.js COURSE_ROW_ORIGIN, the
 *  ONE origin every tile input reads (customBond, accentCuts). */
const tileRowOf = (c, last) => (COURSE_ROW_ORIGIN === 'bottom' ? last - c : c);
const isRunningBondPattern = (p) => p.kind === 'course' && (p.staggerFrac || 0) > 0 && p.pitchAxis === 'length';

/**
 * T86 item 26 (Fred, for 37's pattern maker F35-31b): ACCENT CUTS -- an accent tile at sub-brick resolution.
 * `accentCuts = { unit, tile: { rows, cols, cells[row][col] } }`: a cell is `unit` (1/2 or 1/4) of a brick's pitch
 * (brick + joint) along a course and one course high; row 0 = the wall's BOTTOM course (37's accentGrid
 * convention), columns counted from the wall's left edge (minX) -- a half-bond stagger is a whole number of 1/2 and
 * 1/4 cells, so one grid fits every course. A brick whose cells are not all marked alike is SPLIT where the mark
 * changes: each piece spans its cells less one joint (the joint between them), like two closers. Every cell comes
 * out with `accentMarked` (true = the tile marks it), so only the marked fraction is raised / sunk. A brick off the
 * grid (unit 1, flemish's headers) is not cut: it takes the mark under its centre, columns by 37's own half-bond
 * rule (floor(x / pitch + 0.25)).
 */
function applyAccentCuts(courses, accentCuts, minX, L, J) {
  const { unit, tile } = accentCuts;
  if (!tile || !tile.rows || !tile.cols || !tile.cells) return courses;
  const mod = (a, n) => ((a % n) + n) % n;
  const marked = (row, col) => !!(tile.cells[mod(row, tile.rows)] && tile.cells[mod(row, tile.rows)][mod(col, tile.cols)]);
  const last = courses.length - 1;
  return courses.map((row, c) => {
    const tileRow = tileRowOf(c, last);
    const out = [];
    for (const cell of row) {
      const xs = cell.polygon.map((p) => p.x), ys = cell.polygon.map((p) => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      // a cell = `unit` of a BRICK's pitch (L + J), so a piece of p bricks (a custom bond's 2, 1/2 ...) spans p / unit
      // cells (seat C 02, measured: sizing the cell from each piece's own length cut a 2-brick piece in two)
      const pitch = L + J;
      const u = unit * pitch, n = Math.round((x1 - x0 + J) / u);
      const k0 = (x0 - minX) / u;
      const onGrid = unit < 1 && n >= 1 && Math.abs(n * u - (x1 - x0 + J)) < 1e-6 && Math.abs(k0 - Math.round(k0)) < 1e-6;
      if (!onGrid) {
        const col = unit < 1 ? Math.floor(((x0 + x1) / 2 - minX) / u) : Math.floor(((x0 + x1) / 2 - minX) / pitch + 0.25);
        out.push({ ...cell, colIndex: out.length, accentMarked: marked(tileRow, col) });
        continue;
      }
      const first = Math.round(k0);
      let a = 0;
      while (a < n) {
        const m = marked(tileRow, first + a);
        let b = a;
        while (b + 1 < n && marked(tileRow, first + b + 1) === m) b++;
        const px0 = x0 + a * u, px1 = x0 + (b + 1) * u - J;
        const cx = (px0 + px1) / 2;
        out.push({ ...cell, colIndex: out.length, cx, polygon: rectPolygon(cx, (y0 + y1) / 2, (px1 - px0) / 2, (y1 - y0) / 2), accentMarked: m });
        a = b + 1;
      }
    }
    return out;
  });
}

/**
 * brick-turned-units (owner 2026-12-28, approved from the drawn mock wall_F_v2): a PANEL of turned units set into the
 * wall -- editor/brick-accents.js ACCENT_PRESETS 'dogtoothPanel' -> generateBricks `accentPanel` = { profile, units,
 * unitPitch, x, y }. One row of units per course, `units` across the widest course (the course nearest the wall's height
 * share `y`, centred at its width share `x`) and one fewer per course above and below, so the opening steps out HALF a
 * unit per course into a diamond and each course is offset half a unit. A unit is unitPitch x a brick's pitch (L + J),
 * less a joint, one course high; its arris runs up the course through its middle (library.js TOP_PROFILES). The wall's
 * bricks stop SQUARE one joint off the opening, course by course: each brick across it is cut there, both ends kept as
 * laid, unless the panel names a small-cut rule (`smallCuts`, small-cuts.js SMALL_CUT_RULES; Fred 2026-12-28 picked 'even':
 * an end piece under a quarter brick and its neighbour become two equal pieces). Units come out `relief: 'raised'` with
 * their `top`.
 */
function applyAccentPanel(courses, panel, minX, maxX, minY, maxY, L, J) {
  if (panel.shape === 'bands') return applyAccentBands(courses, panel, minX, maxX, minY, maxY, L, J); // diamond-band
  return diamondPanel(courses, panel, minX, maxX, minY, maxY, L, J);
}
/** A panel's geometry: N units across its widest course, the unit pitch P, its centre (cx, yc) and the course nearest yc. */
function panelFrame(courses, panel, minX, maxX, minY, maxY, L, J) {
  const N = Math.max(1, Math.round(Number(panel.units) || 0)), P = (Number(panel.unitPitch) || 0.6) * (L + J);
  const cx = minX + (Number.isFinite(panel.x) ? panel.x : 0.5) * (maxX - minX);
  const yc = minY + (Number.isFinite(panel.y) ? panel.y : 0.5) * (maxY - minY);
  const rowCy = courses.map((row) => (row.length ? row[0].cy : null));
  let c0 = -1;
  rowCy.forEach((cy, c) => { if (cy !== null && (c0 < 0 || Math.abs(cy - yc) < Math.abs(rowCy[c0] - yc))) c0 = c; });
  return { N, P, cx, yc, c0 };
}
/** A turned unit over [ua, ub] of a course (cy, hh): raised, its arris up the course through its middle. */
const turnedUnit = (panel, c, ua, ub, cy, hh) => {
  const ux = (ua + ub) / 2;
  return { courseIndex: c, cx: ux, cy, polygon: rectPolygon(ux, cy, (ub - ua) / 2, hh), relief: 'raised',
    top: { profile: panel.profile || 'turned', axis: { kind: 'line', ax: ux, ay: cy, ux: 1, uy: 0, a: (ub - ua) / 2, b: (ub - ua) / 2 },
      angleDeg: ridgeAngleOf(panel.ridgeAngle) } }; // the preset's ridge angle (accent.params[presetId].ridgeAngle), else 90
};
function diamondPanel(courses, panel, minX, maxX, minY, maxY, L, J) {
  const { N, P, cx, c0 } = panelFrame(courses, panel, minX, maxX, minY, maxY, L, J);
  if (c0 < 0) return courses;
  return courses.map((row, c) => {
    const n = N - Math.abs(c - c0);
    if (n <= 0 || !row.length) return row;
    const x0 = cx - (n * P) / 2, x1 = cx + (n * P) / 2;
    const ys = row[0].polygon.map((q) => q.y), y0 = Math.min(...ys), y1 = Math.max(...ys), cy = (y0 + y1) / 2, hh = (y1 - y0) / 2;
    const left = [], right = [];
    for (const cell of row) {
      const xs = cell.polygon.map((q) => q.x), a = Math.min(...xs), b = Math.max(...xs);
      if (b <= x0 - J / 2) { left.push({ cell, a, b }); continue; }
      if (a >= x1 + J / 2) { right.push({ cell, a, b }); continue; }
      if (Math.min(b, x0 - J / 2) - a > 1e-9) left.push({ cell, a, b: x0 - J / 2, cut: true });
      if (b - Math.max(a, x1 + J / 2) > 1e-9) right.push({ cell, a: Math.max(a, x1 + J / 2), b, cut: true });
    }
    const rule = panel.smallCuts && SMALL_CUT_RULES[panel.smallCuts];
    const byX = (p, q) => p.a - q.a;
    const runs = [left.sort(byX), right.sort(byX)];
    const [lRun, rRun] = rule ? [rule(runs[0], L, J, { ends: 'end' }), rule(runs[1], L, J, { ends: 'start' })] : runs;
    const out = [...lRun, ...rRun].map((p, k) => {
      const was = (k < lRun.length ? runs[0] : runs[1])[k < lRun.length ? k : k - lRun.length];
      if (!p.cut && p.a === was.a && p.b === was.b) return p.cell; // laid as it was
      return { ...p.cell, cx: (p.a + p.b) / 2, polygon: rectPolygon((p.a + p.b) / 2, cy, (p.b - p.a) / 2, hh) };
    });
    for (let k = 0; k < n; k++) out.push(turnedUnit(panel, c, x0 + k * P + J / 2, x0 + (k + 1) * P - J / 2, cy, hh));
    out.sort((p, q) => p.cx - q.cx);
    return out.map((cell, k) => ({ ...cell, colIndex: k }));
  });
}

/**
 * diamond-band (owner 2026-12-28: "Add bands of diamonds as a setting in any wall that can use horizontal bands"; Fred's
 * drawing: two full-width bands, one above and one below the diamond panel, each two courses tall): editor/brick-accents.js
 * ACCENT_PANELS 'diamondBand' -> `accentPanel` = { shape: 'bands', count, centrePanel, + the panel's params }. Each band =
 * TWO whole courses of the wall's own course height laid as turned units at the panel's pitch P, the upper course offset
 * HALF a unit (the Dogtooth frame band's look), wall edge to wall edge: the wall's courses above and below are untouched, so
 * its bricks end square one joint off the band. A band's end pieces follow the panel's small-cut rule (`smallCuts`,
 * small-cuts.js: 'even' = an end piece under a quarter UNIT and its neighbour become two equal pieces); every piece keeps
 * its arris through its own middle.
 * Placement: `count` bands at (j + 1) / (count + 1) of the wall's height (the pair of courses whose middle is nearest).
 * With `centrePanel: 'diamond'` the Diamond dogtooth panel is laid too (the same engine input, the same units on the same
 * grid), and the bands share the wall around it, symmetric about it: half of them centred in the wall below the panel,
 * half above (one wall course clear of its tips), an odd one through the panel's widest course (on the panel's own unit
 * grid, so the two read as one).
 */
function applyAccentBands(courses, panel, minX, maxX, minY, maxY, L, J) {
  const { N, P, cx, yc, c0 } = panelFrame(courses, panel, minX, maxX, minY, maxY, L, J);
  const count = Math.max(1, Math.round(Number(panel.count) || 1));
  const withPanel = panel.centrePanel === 'diamond' && c0 >= 0;
  const span = courses.map((row) => {
    if (!row.length) return null;
    const ys = row[0].polygon.map((q) => q.y);
    return { y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  // a band course: a whole course of the wall's usual height, inside the wall (not the cut top course, not a soldier course)
  const tally = new Map();
  for (const s of span) if (s) { const h = +(s.y1 - s.y0).toFixed(6); tally.set(h, (tally.get(h) || 0) + 1); }
  const usual = [...tally].sort((p, q) => q[1] - p[1])[0]?.[0];
  const whole = (c) => !!span[c] && Math.abs(span[c].y1 - span[c].y0 - usual) < 1e-6 && span[c].y0 >= minY - 1e-6 && span[c].y1 <= maxY + 1e-6;
  const used = new Set();
  const pick = (target, lo, hi) => { // the free pair (c, c + 1) in [lo, hi] whose middle is nearest target, one course clear of another band
    let best = -1;
    for (let c = Math.max(0, lo); c + 1 <= Math.min(hi, courses.length - 1); c++) {
      if (!whole(c) || !whole(c + 1) || [c - 1, c, c + 1, c + 2].some((k) => used.has(k))) continue;
      const d = Math.abs((span[c].y0 + span[c + 1].y1) / 2 - target);
      if (best < 0 || d < Math.abs((span[best].y0 + span[best + 1].y1) / 2 - target) - 1e-9) best = c;
    }
    if (best >= 0) { used.add(best); used.add(best + 1); }
    return best;
  };
  const bands = []; // each band's lower course
  const spread = (m, lo, hi) => { // m bands evenly over courses lo..hi
    if (m <= 0 || lo < 0 || hi >= courses.length || hi - lo < 1 || !span[lo] || !span[hi]) return;
    const y0 = span[lo].y0, y1 = span[hi].y1;
    for (let j = 0; j < m; j++) { const c = pick(y0 + ((j + 1) / (m + 1)) * (y1 - y0), lo, hi); if (c >= 0) bands.push(c); }
  };
  if (withPanel) {
    if (count % 2 === 1) { const c = pick(yc, c0 - 1, c0 + 1); if (c >= 0) bands.push(c); }
    const side = Math.floor(count / 2), last = courses.length - 1;
    spread(side, 0, c0 - N - 1); // below the panel's bottom tip (course c0 - N + 1), one wall course clear
    spread(side, c0 + N + 1, last);
  } else {
    spread(count, 0, courses.length - 1);
  }
  const laid = withPanel ? diamondPanel(courses, panel, minX, maxX, minY, maxY, L, J) : courses.map((row) => row);
  const rule = panel.smallCuts && SMALL_CUT_RULES[panel.smallCuts];
  for (const lower of bands) {
    for (const c of [lower, lower + 1]) {
      // the unit grid: with the panel, the panel's own (a course of n = N - |c - c0| units has its edges at cx - nP/2 + mP);
      // else the band's lower course has an edge at the wall's centre, the upper course half a unit along
      const n = withPanel ? N - Math.abs(c - c0) : c - lower;
      const shift = (((n % 2) + 2) % 2) * (P / 2);
      const e0 = cx + shift - Math.ceil((cx + shift - minX) / P + 1) * P;
      const cy = (span[c].y0 + span[c].y1) / 2, hh = (span[c].y1 - span[c].y0) / 2;
      const run = [];
      for (let e = e0; e < maxX; e += P) {
        const a = Math.max(minX, e + J / 2), b = Math.min(maxX, e + P - J / 2);
        if (b - a > 1e-9) run.push({ a, b });
      }
      const pieces = rule ? rule(run, P - J, J, { ends: 'both' }) : run;
      laid[c] = pieces.map((p, k) => ({ ...turnedUnit(panel, c, p.a, p.b, cy, hh), colIndex: k }));
    }
  }
  return laid;
}

export function bondLayout(boardOutline, set, zones, seed = 0, _largeStones, _fences, { rustic = 0, accentCuts, customBond, accentPanel } = {}) {
  let below = []; // T86 item 22: the previous rustic course's joints
  const custom = customBond && Array.isArray(customBond.courses) && customBond.courses.length ? customBond : null;
  const xs = boardOutline.map((p) => p.x), ys = boardOutline.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);

  const L = set.brickLengthIn, H = set.brickHeightIn, J = set.grout.widthIn;
  const maxDim = Math.max(L, H);

  const resolvedZones = resolveZones(set, zones, maxY - minY);
  const coursePatterns = [];
  for (const z of resolvedZones) for (let i = 0; i < z.rows; i++) coursePatterns.push(z.pattern);

  // course-by-course grid, keyed by [courseIndex] -> array of cells (so adjacency can look sideways
  // within a course directly by array index, and up/down by matching column-centre proximity --
  // adjacent courses can be staggered and/or a different pattern, so "the cell above" is whichever
  // overlaps this one's own x-span the most, not a fixed column index).
  const courses = [];
  let cy = minY;
  for (let c = 0; c < coursePatterns.length; c++) {
    const pattern = custom ? BRICK_PATTERNS.stretcher : patternFor(coursePatterns[c]);
    const cH = courseHeightFor(pattern, L, H);
    const coursePitch = cH + J;
    const courseCy = cy + cH / 2;
    const row = custom ? { courseCy, cH } // laid below, once the course count (the tile row origin) is known
      : pattern.subtype === 'english' || pattern.id === 'english'
        ? englishRow(c, minX, maxX, courseCy, cH, L, H, J)
        : pattern.subtype === 'monk' || pattern.id === 'monk'
          ? monkRow(c, minX, maxX, courseCy, cH, L, H, J)
          : pattern.kind === 'course-alternating'
            ? flemishRow(c, minX, maxX, courseCy, cH, L, H, J)
            : rustic > 0 && isRunningBondPattern(pattern)
              ? (() => { const r = rusticRow(c, minX, maxX, courseCy, cH, L, J, c % 2 === 1 ? (L + J) * pattern.staggerFrac : 0, rustic, seed, below); below = r.joints; return r.row; })()
              : uniformRow(c, pattern, minX, maxX, courseCy, cH, L, H, J);
    courses.push(row);
    cy += coursePitch;
    if (cy > maxY + maxDim) break; // past the board -- later zones (if any) would be invisible anyway
  }

  // T86 item 15: `clipPolygonToBoard` below only ever SHRINKS a cell to fit the board outline -- it
  // can never GROW one to reach further than its own declared rectangle. Course pitch rarely divides
  // `maxY - minY` evenly, so the stack above routinely ends with its last course's own top edge short
  // of the board's real top, a genuine strip no cell was ever generated to cover (MEASURED: this is
  // the actual mechanism behind Fred's own screenshot, not a clipping bug -- clipping had nothing to
  // clip). Fixed here, once, after the declared stack settles, rather than inside the loop above: a
  // CUT course, same pattern/bond/stagger as the course directly below it (same row-generator, same
  // `cx` grid), just a SHORTER `cH` sized to the exact remaining gap instead of the pattern's own
  // declared course height -- `clipPolygonToBoard` trims it the normal way afterward, so a curved or
  // arched top still comes out right (less of this course survives near the curve, same as any other).
  // Below the quarter-brick floor, the leftover simply stays open -- it reads as a slightly wider
  // joint against the board's own edge, not a separate sliver brick nobody could keep clean anyway.
  if (courses.length) {
    const remaining = maxY - cy;
    if (remaining >= MIN_PIECE_FRACTION * H) {
      const c = courses.length;
      const pattern = patternFor(coursePatterns[c - 1]);
      const courseCy = cy + remaining / 2;
      const row = custom ? { courseCy, cH: remaining }
        : pattern.subtype === 'english' || pattern.id === 'english'
          ? englishRow(c, minX, maxX, courseCy, remaining, L, H, J)
          : pattern.subtype === 'monk' || pattern.id === 'monk'
            ? monkRow(c, minX, maxX, courseCy, remaining, L, H, J)
            : pattern.kind === 'course-alternating'
              ? flemishRow(c, minX, maxX, courseCy, remaining, L, H, J)
              : rustic > 0 && isRunningBondPattern(pattern)
                ? rusticRow(c, minX, maxX, courseCy, remaining, L, J, c % 2 === 1 ? (L + J) * pattern.staggerFrac : 0, rustic, seed, below).row
                : uniformRow(c, pattern, minX, maxX, courseCy, remaining, L, H, J);
      courses.push(row);
    }
  }

  // T86-27 correction: a custom bond's course = its tile row from COURSE_ROW_ORIGIN (as accentCuts' rows are)
  if (custom) {
    const last = courses.length - 1;
    courses.forEach((slot, c) => { courses[c] = customRow(tileRowOf(c, last), custom, minX, maxX, slot.courseCy, slot.cH, L, J); });
  }
  const cut = accentCuts ? applyAccentCuts(courses, accentCuts, minX, L, J) : courses;
  const laid = accentPanel ? applyAccentPanel(cut, accentPanel, minX, maxX, minY, maxY, L, J) : cut; // brick-turned-units
  const cells = [];
  let nextId = 0;
  const idGrid = laid.map(() => []);
  for (let c = 0; c < laid.length; c++) {
    for (let k = 0; k < laid[c].length; k++) {
      const cell = laid[c][k];
      // every part (cell-parts.js): today's piece is the cell, a tip's other part is appended after the lay (fill-shape.js)
      const { main: clipped, extra } = clipBoardCellParts(cell.polygon, boardOutline, { x: cell.cx, y: cell.cy });
      if (clipped.length < 3) { // fully outside, or clipped to a degenerate sliver -- or lost whole across a bridge: its parts (cell-parts.js)
        idGrid[c].push(-1);
        recordCellParts(cells, { id: orphanParentId(c, k), courseIndex: c, colIndex: k, cx: cell.cx, cy: cell.cy, neighbors: {} }, extra);
        continue;
      }
      const id = nextId++;
      idGrid[c].push(id);
      const laidCell = { id, polygon: clipped, courseIndex: c, colIndex: k, cx: cell.cx, cy: cell.cy, neighbors: {},
        ...(cell.accentMarked !== undefined ? { accentMarked: cell.accentMarked } : {}),
        ...(cell.top ? { top: cell.top, relief: cell.relief } : {}) }; // brick-turned-units: a panel unit
      cells.push(laidCell);
      recordCellParts(cells, laidCell, extra);
    }
  }
  const byId = new Map(cells.map((c) => [c.id, c]));
  for (const cell of cells) {
    const row = idGrid[cell.courseIndex];
    const leftId = cell.colIndex > 0 ? row[cell.colIndex - 1] : -1;
    const rightId = cell.colIndex < row.length - 1 ? row[cell.colIndex + 1] : -1;
    cell.neighbors.left = leftId >= 0 ? byId.get(leftId) : null;
    cell.neighbors.right = rightId >= 0 ? byId.get(rightId) : null;
    // "above"/"below": the neighbouring course's own cell whose x-span overlaps this one's centre
    // most closely (courses can be staggered and/or a different bond kind, so there is no fixed
    // column correspondence).
    const findOverlap = (courseIdx) => {
      if (courseIdx < 0 || courseIdx >= idGrid.length) return null;
      let best = null, bestDist = Infinity;
      for (const otherId of idGrid[courseIdx]) {
        if (otherId < 0) continue;
        const other = byId.get(otherId);
        const d = Math.abs(other.cx - cell.cx);
        if (d < bestDist) { bestDist = d; best = other; }
      }
      return best && bestDist < maxDim ? best : null;
    };
    cell.neighbors.above = findOverlap(cell.courseIndex - 1);
    cell.neighbors.below = findOverlap(cell.courseIndex + 1);
  }
  return { cells, brickLengthIn: L, brickHeightIn: H };
}
