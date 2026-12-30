/**
 * editor/brick-accents.js -- F35 item 15, RAISED ACCENTS (Fred's 4th sheet, shots/fred/ref_accent_brick_levels.jpg):
 * selected Wall bricks sit proud (or recessed) of the wall by a Level, in a decorative motif, inside a zone
 * (the whole wall, F35 item 57). Pure: no DOM, no engine call. Everything is DECLARED:
 *   ACCENT_MOTIFS  -- the rule that picks a brick from its (course, column) in the zone
 *   ACCENT_PRESETS -- the user's choices: a motif + its parameters + a zone (a new preset = one more entry)
 * Plus 'custom' ("Click bricks"): the raised bricks are the ones under the user's stored click POINTS, so a
 * re-lay (new pattern, size, seed) re-maps each click to whichever brick now lies under it.
 *
 * (course, column) are DERIVED from the bricks' positions here, not taken from the layout engine (no engine
 * op): course pitch = the typical vertical step between brick centres, column pitch = the typical step along
 * a course. Course 0 is the zone's BOTTOM course (the board's y grows downward). Course-free layouts
 * (herringbone, fieldstone) still get a grid, just a looser one.
 * The ZONE is measured over the WALL's own extent (its bricks' lowest to highest point), not the board:
 * a Wall inside a frame (or, later, a wall element anywhere on the board) gets ITS zone (ACCENT_ZONES).
 */
import { pointInPolygon, polygonCentroid, hashedRandom } from '../core/bricks/index.js';
import { signedArea } from '../core/bricks/geometry.js';
import { TURNED_UNIT_PITCH } from '../core/bricks/library.js';

const mod = (a, n) => ((a % n) + n) % n;

/** motif id -> (course, column, params, ctx) => raised? */
export const ACCENT_MOTIFS = Object.freeze({
  checker: (c, i) => mod(c + i, 2) === 0,
  // every nth brick of every mth course; `shift` slides the picked column along per picked course
  everyNth: (c, i, p) => mod(c, p.m) === 0 && mod(i + (c / p.m) * (p.shift || 0), p.n) === 0,
  // a diagonal run: `width` bricks per course, stepping one column per course, repeating every `period`
  staircase: (c, i, p) => mod(i - c, p.period) < (p.width || 1),
  // a stepped triangle outline `height` courses tall, one every `period` columns
  pyramid: (c, i, p) => c < p.height && Math.abs(mod(i, p.period) - Math.floor(p.period / 2)) === p.height - 1 - c,
  // a staircase that turns back every `amp` courses
  zigzag: (c, i, p) => { const t = mod(c, 2 * p.amp); return mod(i, p.period) === (t <= p.amp ? t : 2 * p.amp - t); },
  // Wall presets (Fred 2026-12-28, accent E): ONE stepped zigzag running ALONG a band of `amp` + 1 courses (the zone's
  // bottom courses): one brick per column, climbing a course per column for `amp` columns, then back down
  zigzagRow: (c, i, p) => { const t = mod(i, 2 * p.amp); return c === (t <= p.amp ? t : 2 * p.amp - t); },
  // whole courses: `count` courses out of every `every`
  courseBand: (c, i, p) => mod(c, p.every) < (p.count || 1),
  // alternate bricks of every `every`th course
  crenellation: (c, i, p) => mod(c, p.every) === 0 && mod(i, 2) === 0,
  // a seeded share of the zone's bricks
  random: (c, i, p, ctx) => hashedRandom(ctx.seed, 'accent-random', c * 100003 + i) < p.share,
  // stepped diamond outline or filled diamond
  diamond: (c, i, p) => {
    const period = p.period || 8, half = Math.floor(period / 2);
    const d = Math.abs(mod(c, period) - half) + Math.abs(mod(i, period) - half);
    return p.fill ? d <= (p.radius || 2) : d === (p.radius || 2);
  },
  // vertical columns / pilasters repeating every `every` columns
  columnStripe: (c, i, p) => mod(i, p.every || 3) < (p.count || 1),
  // a cross / plus '+' motif centered periodically
  cross: (c, i, p) => {
    const pr = p.periodRows || p.period || 6, pc = p.periodCols || p.period || 6;
    const mr = Math.floor(pr / 2), mc = Math.floor(pc / 2);
    const dr = Math.abs(mod(c, pr) - mr), dc = Math.abs(mod(i, pc) - mc);
    return (dr === 0 && dc <= (p.arm || 1)) || (dc === 0 && dr <= (p.arm || 1));
  },
  // intersecting diagonal staircases forming a diamond wireframe lattice
  diaperLattice: (c, i, p) => {
    const period = p.period || 6;
    return mod(i - c, period) === 0 || mod(i + c, period) === 0;
  },
  // F35 item 31: a user TILE -- `rows` x `cols` cells, cells[row][col] true = raised; row 0 = the zone's bottom
  // course. Cell = (course mod rows, brick mod cols); the bond's stagger is already in the columns (accentGrid's
  // half-bond rule), so the tile repeats over the wall WITH the stagger.
  tile: (c, i, p) => !!(p.cells && p.cells[mod(c, p.rows)] && p.cells[mod(c, p.rows)][mod(i, p.cols)]),
});

/** F35 item 31: the TILE a preset repeats with (rows x cols, each <= `max`), measured, not declared: the
 *  smallest tile that reproduces the preset's rule over a 48 x 48 window -- or null when it has none (a
 *  course-bounded or seeded motif: pyramid, random). The periodic presets become the same tile data a user tile
 *  is. */
export function tileOf(preset, max = 8, ctx = { seed: 1 }) {
  const rule = preset && ACCENT_MOTIFS[preset.motif];
  if (!rule) return null;
  const at = (c, i) => !!rule(c, i, preset.params || {}, ctx);
  const WINDOW = 48;
  const sizes = [];
  for (let rows = 1; rows <= max; rows++) for (let cols = 1; cols <= max; cols++) sizes.push([rows, cols]);
  sizes.sort((a, b) => a[0] * a[1] - b[0] * b[1]);
  for (const [rows, cols] of sizes) {
    let ok = true;
    for (let c = 0; c < WINDOW && ok; c++) for (let i = 0; i < WINDOW && ok; i++) if (at(c, i) !== at(c % rows, i % cols)) ok = false;
    if (ok) return { rows, cols, cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, k) => at(r, k))) };
  }
  return null;
}

// zone = [from, to] as fractions of the WALL's height, from its bottom. F35 item 57 (Fred: "always puts them at the
// bottom, never higher"): the presets cover the WHOLE wall, as their picker icons show; LOWER_THIRD stays declared.
export const ACCENT_ZONES = Object.freeze({ WHOLE: Object.freeze([0, 1]), LOWER_THIRD: Object.freeze([0, 1 / 3]) });
const { WHOLE, LOWER_THIRD } = ACCENT_ZONES;

/** Wall presets (Fred 2026-12-28): a preset may declare OPTIONS the user picks, the same declared shape as a wall
 *  pattern's params (core/bricks/library.js BRICK_PATTERNS[id].params: { label, options, labels?, default }), shown as
 *  chips under the Wall's accent grid (main/brick-panel.js renderAccentOptions). The pick is kept per preset in
 *  `accent.params[presetId]` (absent = the declared default, so a saved board reads as before). Option `zoneFrom`
 *  moves the zone's bottom edge (a share of the wall's height); any other key overrides the motif param of that name. */
export const ACCENT_BAND_POSITION = Object.freeze({
  zoneFrom: Object.freeze({ label: 'Band height', options: Object.freeze([0.15, 0.35, 0.55, 0.75]),
    labels: Object.freeze(['Low', 'Mid-low', 'Mid-high', 'High']), default: 0.55 }), // 0.55 = the mock Fred picked
});
/** The Zigzag band (accent E, Fred's photo): one stepped zigzag inside a 4-course band (amp 3 = courses 0..3 of the zone,
 *  counted from its bottom), the band's bottom at the declared position. */
const ZIGZAG_BAND = Object.freeze({ id: 'zigzagBand', label: 'Zigzag band', motif: 'zigzagRow', params: Object.freeze({ amp: 3 }),
  zone: Object.freeze([ACCENT_BAND_POSITION.zoneFrom.default, 1]), options: ACCENT_BAND_POSITION });
/** A preset's option values for this accent: each declared option's default, then the accent's own pick. */
export function accentOptionValues(accent, preset) {
  const decl = (preset && preset.options) || {};
  const picked = (accent && accent.params && preset && accent.params[preset.id]) || {};
  return Object.fromEntries(Object.entries(decl).map(([k, o]) => [k, decl[k].options.includes(picked[k]) ? picked[k] : o.default]));
}
/** The preset as this accent lays it: its options applied (zoneFrom -> the zone's bottom, the rest -> motif params). */
function withAccentOptions(preset, accent) {
  if (!preset || !preset.options) return preset;
  const { zoneFrom, ...rest } = accentOptionValues(accent, preset);
  return { ...preset, params: { ...(preset.params || {}), ...rest }, zone: zoneFrom === undefined ? preset.zone : [zoneFrom, (preset.zone || WHOLE)[1]] };
}

/** The 14 general presets (10 legacy + 4 new motifs). Ids are stable keys. */
export const ACCENT_PRESETS = Object.freeze([
  { id: 'checker', label: 'Checker', motif: 'checker', params: {}, zone: WHOLE },
  { id: 'staircase', label: 'Staircase', motif: 'staircase', params: { period: 6, width: 1 }, zone: WHOLE },
  { id: 'doubleStaircase', label: 'Double staircase', motif: 'staircase', params: { period: 8, width: 2 }, zone: WHOLE },
  { id: 'pyramid', label: 'Pyramid', motif: 'pyramid', params: { period: 8, height: 4 }, zone: WHOLE },
  { id: 'zigzag', label: 'Zigzag', motif: 'zigzag', params: { amp: 3, period: 8 }, zone: WHOLE },
  { id: 'courseBand', label: 'Course bands', motif: 'courseBand', params: { every: 4, count: 1 }, zone: WHOLE },
  { id: 'doubleBand', label: 'Double course bands', motif: 'courseBand', params: { every: 6, count: 2 }, zone: WHOLE },
  { id: 'crenellation', label: 'Crenellation', motif: 'crenellation', params: { every: 3 }, zone: WHOLE },
  { id: 'sparseDots', label: 'Sparse dots', motif: 'everyNth', params: { n: 4, m: 3, shift: 2 }, zone: WHOLE },
  { id: 'random', label: 'Random 15%', motif: 'random', params: { share: 0.15 }, zone: WHOLE },
  { id: 'diamond', label: 'Diaper diamond', motif: 'diamond', params: { period: 8, radius: 2, fill: false }, zone: WHOLE },
  { id: 'columnStripe', label: 'Column stripes', motif: 'columnStripe', params: { every: 3, count: 1 }, zone: WHOLE },
  { id: 'cross', label: 'Cross motif', motif: 'cross', params: { period: 6, arm: 1 }, zone: WHOLE },
  { id: 'diaperLattice', label: 'Diaper lattice', motif: 'diaperLattice', params: { period: 6 }, zone: WHOLE },
  ZIGZAG_BAND, // Wall presets (Fred 2026-12-28, accent E)
]);
/** brick-turned-units (Fred 2026-12-28, the drawn mock wall_F_v2: "Yes, build them"): accent PANELS -- not a motif that
 *  raises laid bricks but units the engine lays INTO the wall (generateBricks `accentPanel`, layouts/bond.js
 *  applyAccentPanel), the wall's bricks stopping square against them. `panel` = the units' top profile (library.js
 *  TOP_PROFILES); `params` = { units: across the widest course, unitPitch: a unit's share of a brick's pitch, x / y: the
 *  panel's centre as shares of the wall's width / height, smallCuts: the small-cut rule its steps' wall pieces follow },
 *  overridden per board by accent.params. A new panel = one entry
 *  here + one in the pattern's PATTERN_ACCENT_PRESETS list (its Wall grid tile). */
export const ACCENT_PANELS = Object.freeze([
  Object.freeze({ id: 'dogtoothPanel', label: 'Diamond dogtooth panel', panel: 'turned',
    // smallCuts 'even' (core/bricks/small-cuts.js, Fred 2026-12-28): a wall piece cut under 1/4 brick at a step is evened
    // out with its neighbour into two equal pieces
    params: Object.freeze({ units: 8, unitPitch: TURNED_UNIT_PITCH, x: 0.5, y: 0.5, smallCuts: 'even' }), zone: WHOLE }),
  // diamond-band (owner 2026-12-28: "Add bands of diamonds as a setting in any wall that can use horizontal bands"):
  // full-width bands of turned units, two courses each (layouts/bond.js applyAccentBands, `shape: 'bands'`), their ends
  // under the same small-cut rule; the Diamond dogtooth panel at the centre is one of its options (advisor pick B)
  Object.freeze({ id: 'diamondBand', label: 'Diamond band', panel: 'turned', shape: 'bands',
    params: Object.freeze({ units: 8, unitPitch: TURNED_UNIT_PITCH, x: 0.5, y: 0.5, smallCuts: 'even' }), zone: WHOLE,
    options: Object.freeze({
      count: Object.freeze({ label: 'Bands', options: Object.freeze([1, 2, 3]), labels: Object.freeze(['1', '2', '3']), default: 2 }),
      centrePanel: Object.freeze({ label: 'Centre panel', options: Object.freeze(['off', 'diamond']), labels: Object.freeze(['Off', 'Diamond']), default: 'off' }),
    }) }),
]);
/** The engine's accentPanel for an accent on a panel preset; null for any other accent. The board's own values for the
 *  preset are kept per preset in accent.params[presetId] (the Ridge angle; a declared option's pick, the Wall presets'
 *  options mechanism: accentOptionValues), over the preset's. */
export function accentPanelFor(accent) {
  const preset = accent && typeof accent.preset === 'string' ? ACCENT_PANELS.find((p) => p.id === accent.preset) : null;
  if (!preset) return null;
  const own = (accent.params && accent.params[preset.id]) || {};
  return { profile: preset.panel, ...(preset.shape ? { shape: preset.shape } : {}), ...preset.params, ...own, ...accentOptionValues(accent, preset) };
}
export const ACCENT_CUSTOM = Object.freeze({ id: 'custom', label: 'Custom (pick bricks)' });
// settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout"): an accent no longer carries its own levelIn -- every
// accent stands the board's ONE Accent lift above its plain bricks (brickSettings.accentLiftIn, editor-brick-tool.js
// accentLiftOf; MIGRATIONS 'one-accent-lift' folded the old levels in)
export const DEFAULT_ACCENT = Object.freeze({ preset: 'none', clicks: [] });

/** F35 item 32 (Fred: "raised brick should allow sunk bricks"): the accent LIFT is SIGNED -- + raises the marked
 *  bricks, - sinks them -- the Accent lift box's stepper range (typing is never clamped). The height mask clamps the brick
 *  top at the ground (core sampleHeight never returns below 0), so a sunk brick never goes below the grout floor. */
export const ACCENT_LEVEL_RANGE = Object.freeze({ min: -0.125, max: 0.125, step: 0.015625, default: 0.0625 });
export const clampAccentLevel = (v) => Math.max(ACCENT_LEVEL_RANGE.min, Math.min(ACCENT_LEVEL_RANGE.max, Number(v) || 0));

/** Per-element accents on PATH-FOLLOWING runs (advisor: Frame bands + Brush strokes): the same periodic presets
 *  and Click bricks as the Wall, on the run's OWN grid -- course = its row (rowIndex), brick = its piece along the
 *  run (pieceIndex), both stamped by the engine on every band / stroke brick -- over the whole run (no zone). The
 *  custom TILE builder stays Wall-only (PATTERN_BUILDER_SCOPE). `bricks` = [{ polygon, row, piece }]. */
export function accentedRunIndices(bricks, accent, ctx = {}) {
  const out = new Set();
  if (!accent || !accent.preset || accent.preset === 'none' || !bricks.length) return out;
  if (accent.preset === ACCENT_CUSTOM.id) {
    for (const pt of accent.clicks || []) {
      const k = bricks.findIndex((b) => pointInPolygon(pt.x, pt.y, b.polygon));
      if (k >= 0) out.add(k);
    }
    return out;
  }
  const preset = accentPresetById(accent.preset);
  const rule = preset && ACCENT_MOTIFS[preset.motif];
  if (!rule) return out;
  bricks.forEach((b, k) => { if (rule(b.row || 0, b.piece || 0, preset.params, ctx)) out.add(k); });
  return out;
}
/** The element accents a lay / the mask read, declared once: the Wall's (`accent`), one per Frame band
 *  (`frameBandAccents[i]`) and the Brush element's (`brushAccent`, every stroke on its own grid). */
export const elementAccents = (settings) => ({
  wall: settings && settings.accent,
  frameBands: (settings && settings.frameBandAccents) || [],
  brush: settings && settings.brushAccent,
});

/** F35 item 31 step 2: the custom pattern TILE (the builder). An accent `{ preset: 'tile', tile }` raises (or sinks)
 *  the tile's cells, repeated over the whole wall: tile = { rows, cols, cells[row][col], unit, base }. `base` = the
 *  bond the tile is drawn on (the wall pattern it was made for), `unit` = a cell's share of a brick (1 / 0.5 /
 *  0.25; the fractions need the engine's 'accentCuts', seat B T86-26). */
export const ACCENT_TILE = Object.freeze({ id: 'tile' });
export const ACCENT_TILE_LIMITS = Object.freeze({ min: 2, max: 8, rows: 4, cols: 6, maxCellsAcross: 16 });
export const ACCENT_TILE_UNITS = Object.freeze([
  { id: 1, label: '1', title: 'A cell is a whole brick' },
  { id: 0.5, label: '½', title: 'A cell is half a brick', requires: { engineOption: 'accentCuts' } },
  { id: 0.25, label: '¼', title: 'A cell is a quarter brick', requires: { engineOption: 'accentCuts' } },
]);
/** F35 item 31b: the engine input a tile at a FRACTION of a brick lays with -- generateBricks `accentCuts` (seat B
 *  T86-26): the wall's bricks are CUT at the tile's cell boundaries and each piece comes back `accentMarked`. A whole-
 *  brick tile (unit 1), a preset or no accent -> null: no key, today's lay (byte-identical). */
export function accentCutsFor(accent) {
  const t = accent && accent.preset === ACCENT_TILE.id && accent.tile;
  if (!t || !t.rows || !t.cols || !Array.isArray(t.cells)) return null;
  // item 31e: a CUSTOM bond is always marked by the engine (its pieces are not the accent grid's bricks), any unit
  if (!isCustomBondTile(t) && !(Number(t.unit) > 0 && Number(t.unit) < 1)) return null;
  return { unit: Number(t.unit) || 1, tile: { rows: t.rows, cols: t.cols, cells: t.cells.map((r) => r.map(Boolean)) } };
}

/* ------------------------------------------------------------------------------------------------------------
 * F35 item 31e (Fred: "the pattern builder is both pattern and raised-brick editor"): the tile edits the BOND too.
 * Base 'custom' = a CUSTOM BOND carried by the tile itself (one pattern object): tile.bond = { courses: [{ pieces,
 * offset }] }, one course per tile row (row 0 = the wall's bottom course, core COURSE_ROW_ORIGIN), `pieces` = each
 * piece's length in CELLS (summing to cols), `offset` = the course's shift in cells, the engine's sense (the pieces
 * start `offset` cells LEFT of the wall's left edge). customBondFor scales both by the unit into the engine's
 * customBond (brick units / pitches, seat B T86-27). A piece's cells are marked together (a tap raises the piece).
 * ---------------------------------------------------------------------------------------------------------- */
export const BOND_CUSTOM = 'custom';
export const isCustomBondTile = (t) => !!(t && t.base === BOND_CUSTOM && t.bond && Array.isArray(t.bond.courses));
const _blankCourse = (cols) => ({ pieces: Array(cols).fill(1), offset: 0 });
/** "Custom" starts from a blank grid: every cell its own piece, no offset. */
export const blankBond = (rows, cols) => ({ courses: Array.from({ length: rows }, () => _blankCourse(cols)) });
/** Resized: rows kept / added blank; each course's pieces kept in order up to `cols` (the last one cut), the rest
 *  single cells; offsets wrapped. */
export function resizeBond(bond, rows, cols) {
  const courses = Array.from({ length: rows }, (_, r) => {
    const c = bond && bond.courses && bond.courses[r];
    if (!c) return _blankCourse(cols);
    const pieces = [];
    let used = 0;
    for (const n of c.pieces) { if (used >= cols) break; const k = Math.min(n, cols - used); pieces.push(k); used += k; }
    while (used < cols) { pieces.push(1); used++; }
    return { pieces, offset: mod(c.offset || 0, cols) };
  });
  return { courses };
}
/** cell (0..cols-1) -> the index of the course's piece covering it. */
export function pieceOfCells(course, cols) {
  const of = Array(cols).fill(0);
  let x = -(course.offset || 0);
  course.pieces.forEach((n, k) => { for (let j = 0; j < n; j++) of[mod(x + j, cols)] = k; x += n; });
  return of;
}
/** The cells (absolute, in order) of piece k of a course. */
export function cellsOfPiece(course, cols, k) {
  let x = -(course.offset || 0);
  for (let i = 0; i < k; i++) x += course.pieces[i];
  return Array.from({ length: course.pieces[k] }, (_, j) => mod(x + j, cols));
}
const _withCourse = (tile, row, course, cells = tile.cells) => ({ ...tile, cells,
  bond: { courses: tile.bond.courses.map((c, r) => (r === row ? course : c)) } });
/** Tap a cell: its whole PIECE is raised / un-raised (marks never split a custom piece). */
export function bondTogglePiece(tile, row, col) {
  const course = tile.bond.courses[row];
  const cells = cellsOfPiece(course, tile.cols, pieceOfCells(course, tile.cols)[col]);
  const on = !tile.cells[row][col];
  return { ...tile, cells: tile.cells.map((r, i) => (i === row ? r.map((v, c) => (cells.includes(c) ? on : v)) : r)) };
}
/** Drag across cells a..b of a row: every piece they touch becomes ONE piece (walking right from a's piece, so a drag
 *  across the tile's edge joins round it); the joined piece takes a's piece's mark. A join that would leave the course
 *  a single ring piece is a no-op (a course needs a joint). */
export function bondJoin(tile, row, a, b) {
  const course = tile.bond.courses[row], n = course.pieces.length;
  const of = pieceOfCells(course, tile.cols);
  const first = of[a], last = of[b];
  if (first === last) return tile;
  const span = mod(last - first, n) + 1; // pieces first..last, walking right (wrapping)
  if (span >= n) return tile;
  const take = Array.from({ length: span }, (_, i) => mod(first + i, n));
  const order = Array.from({ length: n }, (_, i) => mod(first + i, n));
  const start = cellsOfPiece(course, tile.cols, first)[0];
  const pieces = [take.reduce((sum, k) => sum + course.pieces[k], 0), ...order.slice(span).map((k) => course.pieces[k])];
  const mark = tile.cells[row][start];
  const joinedCells = take.flatMap((k) => cellsOfPiece(course, tile.cols, k));
  const cells = tile.cells.map((r, i) => (i === row ? r.map((v, c) => (joinedCells.includes(c) ? mark : v)) : r));
  return _withCourse(tile, row, { pieces, offset: mod(-start, tile.cols) }, cells);
}
/** Tap the joint before cell `col` inside a piece: split it there (both halves keep the mark). */
export function bondSplit(tile, row, col) {
  const course = tile.bond.courses[row];
  const k = pieceOfCells(course, tile.cols)[col];
  const at = cellsOfPiece(course, tile.cols, k).indexOf(col);
  if (at <= 0) return tile; // the piece's own start: there is no joint inside it there
  const pieces = [...course.pieces.slice(0, k), at, course.pieces[k] - at, ...course.pieces.slice(k + 1)];
  return _withCourse(tile, row, { ...course, pieces });
}
/** Offset a course by `delta` cells to the RIGHT (its marks travel with its pieces). */
export function bondShift(tile, row, delta) {
  const course = tile.bond.courses[row];
  const cells = tile.cells.map((r, i) => (i === row ? r.map((_, c) => r[mod(c - delta, tile.cols)]) : r));
  return _withCourse(tile, row, { ...course, offset: mod((course.offset || 0) - delta, tile.cols) }, cells);
}
/** The engine's customBond for a custom-bond tile (cells x unit = brick units / pitches); null otherwise. */
export function customBondFor(tile) {
  if (!isCustomBondTile(tile)) return null;
  const u = Number(tile.unit) || 1;
  return { courses: tile.bond.courses.map((c) => ({ pieces: c.pieces.map((n) => n * u), offset: (c.offset || 0) * u })) };
}
/** What the Wall accent adds to a lay, declared ONCE (the lay input, the icons and the panel's re-lay rule read it):
 *  accentCuts (a cut / custom tile) and customBond (a custom tile), each only while the engine lists it. */
export function accentLayInput(accent, engineOptions = []) {
  const out = {};
  // a custom-bond tile adds NOTHING until the engine lays custom bonds (its cells index a bond that is not laid)
  if (accent && accent.preset === ACCENT_TILE.id && isCustomBondTile(accent.tile) && !engineOptions.includes('customBond')) return out;
  const cuts = engineOptions.includes('accentCuts') ? accentCutsFor(accent) : null;
  if (cuts) out.accentCuts = cuts;
  const bond = engineOptions.includes('customBond') && accent && accent.preset === ACCENT_TILE.id ? customBondFor(accent.tile) : null;
  if (bond) out.customBond = bond;
  const panel = engineOptions.includes('accentPanel') ? accentPanelFor(accent) : null; // brick-turned-units
  if (panel) out.accentPanel = panel;
  return out;
}
/** The engine's per-brick mark, kept on each drawn Wall brick (editor-only: never baked) -- the 2D outline, the icons
 *  and the height mask read it whenever the accent is cut (accentCutsFor), so all three show the engine's own pieces. */
export const ACCENT_MARK_ATTR = 'data-brick-accent-marked';

/** The builder's declared scope (Fred: "Custom is for wall only for now"): which element kinds may open it. */
export const PATTERN_BUILDER_SCOPE = Object.freeze(['wall']);

/** A blank tile (or one resized: the kept cells stay where they were). */
export function makeTile(rows = ACCENT_TILE_LIMITS.rows, cols = ACCENT_TILE_LIMITS.cols, from = null, extra = {}) {
  const clamp = (n) => Math.max(ACCENT_TILE_LIMITS.min, Math.min(ACCENT_TILE_LIMITS.max, Math.round(n)));
  const r = clamp(rows), c = clamp(cols);
  const cells = Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, k) => !!(from && from.cells && from.cells[i] && from.cells[i][k])));
  return { rows: r, cols: c, cells, unit: (from && from.unit) || 1, base: (from && from.base) || 'stretcher', ...extra };
}

/** A SAVED custom pattern (item 31 data shape, approved): ONE object -- its bond, its accent tile ON that bond, the
 *  tile unit and the signed level (a record only since settings-overlap: applying the pattern never writes the board's one
 *  Accent lift). Stored with the project (P.brickSettings.userPatterns) + in the browser. */
export function userPatternFrom(label, tile, levelIn) {
  const slug = String(label || 'pattern').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pattern';
  // item 31e: the bond is the built-in one the tile was drawn on, or the tile's own CUSTOM bond (its courses, in cells)
  const bond = isCustomBondTile(tile) ? { custom: { courses: tile.bond.courses.map((c) => ({ pieces: c.pieces.slice(), offset: c.offset || 0 })) } } : { builtin: tile.base };
  return { id: `user:${slug}`, label: String(label || 'Pattern').trim(), bond,
    accent: { tile: { rows: tile.rows, cols: tile.cols, cells: tile.cells.map((r) => r.slice()) } }, unit: tile.unit || 1, level: clampAccentLevel(levelIn) };
}
/** The accent a saved pattern applies (its tile ON its own bond -- marks never move to another bond). */
export const accentOfUserPattern = (u) => ({ preset: ACCENT_TILE.id, tile: { ...u.accent.tile, unit: u.unit, userId: u.id,
  ...(u.bond.custom ? { base: BOND_CUSTOM, bond: { courses: u.bond.custom.courses.map((c) => ({ ...c, pieces: c.pieces.slice() })) } } : { base: u.bond.builtin }) } });
/** item 31e: the Wall PATTERN (BRICK_PATTERNS id) a tile's base lays on -- a custom bond on the stretcher course grid
 *  (stretcher-high courses, the bond layout), a built-in bond as itself. */
export const wallPatternOfBase = (base) => (base === BOND_CUSTOM ? 'stretcher' : base);

// --- Pattern-specific geometry rules (F35 items: bespoke accents per bond/pattern) ---
function herringboneWeaveRule(bricks) {
  const out = new Set();
  bricks.forEach((b, k) => {
    const c = polygonCentroid(b.polygon);
    let cov = 0;
    for (const p of b.polygon) cov += (p.x - c.x) * (p.y - c.y);
    if (cov > 1e-4) out.add(k);
  });
  if (out.size === 0 || out.size === bricks.length) {
    bricks.forEach((_, k) => { if (k % 2 === 0) out.add(k); });
  }
  return out;
}

function herringboneStripesRule(bricks) {
  const out = new Set();
  const us = bricks.map((b) => {
    const c = polygonCentroid(b.polygon);
    return c.x + c.y;
  });
  const minU = Math.min(...us), maxU = Math.max(...us);
  const span = maxU - minU || 1;
  const stripeCount = Math.max(4, Math.min(12, Math.round(bricks.length / 8)));
  const stripeWidth = span / stripeCount || 1;
  us.forEach((u, k) => {
    if (mod(Math.floor((u - minU) / stripeWidth), 2) === 0) out.add(k);
  });
  return out;
}

function herringboneSpineRule(bricks) {
  const out = new Set();
  const xs = bricks.map((b) => polygonCentroid(b.polygon).x);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const span = maxX - minX || 1;
  const colCount = Math.max(3, Math.min(8, Math.round(bricks.length / 12)));
  const colWidth = span / colCount || 1;
  xs.forEach((x, k) => {
    const col = Math.floor((x - minX) / colWidth);
    if (mod(col, 2) === 0) out.add(k);
  });
  return out;
}

function herringboneBandsRule(bricks) {
  const out = new Set();
  const ys = bricks.map((b) => polygonCentroid(b.polygon).y);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = maxY - minY || 1;
  const bandCount = Math.max(3, Math.min(8, Math.round(bricks.length / 10)));
  const bandH = span / bandCount || 1;
  ys.forEach((y, k) => {
    const band = Math.floor((y - minY) / bandH);
    if (mod(band, 2) === 0) out.add(k);
  });
  return out;
}

function basketweaveHorizRule(bricks) {
  const out = new Set();
  bricks.forEach((b, k) => {
    const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    if (w >= h) out.add(k);
  });
  if (out.size === 0 || out.size === bricks.length) {
    bricks.forEach((_, k) => { if (k % 2 === 0) out.add(k); });
  }
  return out;
}

function basketweaveVertRule(bricks) {
  const out = new Set();
  bricks.forEach((b, k) => {
    const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    if (h > w) out.add(k);
  });
  if (out.size === 0 || out.size === bricks.length) {
    bricks.forEach((_, k) => { if (k % 2 === 1) out.add(k); });
  }
  return out;
}

function basketweaveCheckerRule(bricks) {
  const out = new Set();
  const info = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
    return { c: polygonCentroid(b.polygon), maxDim: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) };
  });
  const L = median(info.map((n) => n.maxDim)) || 1;
  const minX = Math.min(...info.map((n) => n.c.x)), minY = Math.min(...info.map((n) => n.c.y));
  info.forEach((n, k) => {
    const bx = Math.floor((n.c.x - minX + 0.1 * L) / L);
    const by = Math.floor((n.c.y - minY + 0.1 * L) / L);
    if (mod(bx + by, 2) === 0) out.add(k);
  });
  if (out.size === 0 || out.size === bricks.length) {
    bricks.forEach((_, k) => { if (k % 2 === 0) out.add(k); });
  }
  return out;
}

function basketweavePinwheelRule(bricks) {
  const out = new Set();
  const areas = bricks.map((b) => Math.abs(signedArea(b.polygon)));
  const medArea = median(areas) || 1;
  areas.forEach((a, k) => {
    if (a < medArea * 0.6) out.add(k);
  });
  if (out.size > 0 && out.size < bricks.length) return out;
  const info = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
    return { c: polygonCentroid(b.polygon), maxDim: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) };
  });
  const L = median(info.map((n) => n.maxDim)) || 1;
  const minX = Math.min(...info.map((n) => n.c.x)), minY = Math.min(...info.map((n) => n.c.y));
  info.forEach((n, k) => {
    const bx = Math.floor((n.c.x - minX + 0.1 * L) / L);
    const by = Math.floor((n.c.y - minY + 0.1 * L) / L);
    if (mod(bx, 2) === 0 && mod(by, 2) === 0) out.add(k);
  });
  if (out.size === 0 || out.size === bricks.length) {
    bricks.forEach((_, k) => { if (k % 4 === 0) out.add(k); });
  }
  return out;
}

function fieldstoneLargeRule(bricks) {
  const out = new Set();
  const areas = bricks.map((b, k) => ({ k, area: Math.abs(signedArea(b.polygon)) }));
  areas.sort((a, b) => b.area - a.area);
  const count = Math.max(1, Math.round(bricks.length * 0.25));
  for (let i = 0; i < count; i++) out.add(areas[i].k);
  return out;
}

function fieldstoneMediumRule(bricks) {
  const out = new Set();
  const areas = bricks.map((b, k) => ({ k, area: Math.abs(signedArea(b.polygon)) }));
  areas.sort((a, b) => b.area - a.area);
  const start = Math.floor(bricks.length * 0.35);
  const end = Math.min(bricks.length, Math.floor(bricks.length * 0.70));
  for (let i = start; i < end; i++) out.add(areas[i].k);
  if (out.size === 0) {
    for (let i = 0; i < Math.max(1, Math.floor(bricks.length / 2)); i++) out.add(areas[i].k);
  }
  return out;
}

function fieldstoneLedgeRule(bricks) {
  const out = new Set();
  const ys = bricks.map((b) => polygonCentroid(b.polygon).y);
  const minY = Math.min(...ys), maxY = Math.max(...ys), span = maxY - minY || 1;
  ys.forEach((y, k) => {
    if ((y - minY) / span >= 0.70) out.add(k);
  });
  if (out.size === 0) {
    bricks.forEach((_, k) => { if (k % 3 === 0) out.add(k); });
  }
  return out;
}

function fieldstoneScatteredRule(bricks, params, ctx) {
  const out = new Set();
  const seed = (ctx && ctx.seed) || 1;
  bricks.forEach((b, k) => {
    if (hashedRandom(seed, 'accent-fieldstone', k * 7919) < 0.20) out.add(k);
  });
  if (out.size === 0 && bricks.length > 0) out.add(0);
  return out;
}

function flemishHeadersRule(bricks) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  widths.forEach((w, k) => {
    if (w < medW * 0.8) out.add(k);
  });
  if (out.size === 0 || out.size === bricks.length) {
    bricks.forEach((_, k) => { if (k % 2 === 1) out.add(k); });
  }
  return out;
}

function flemishDiamondRule(bricks, params, ctx) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  const grid = accentGrid(bricks, ctx.zone || [0, 1]);
  grid.forEach((g, k) => {
    if (!g) return;
    const isHeader = widths[k] < medW * 0.8;
    if (isHeader && ACCENT_MOTIFS.diamond(g.course, g.column, { period: 6, radius: 2, fill: false })) out.add(k);
  });
  if (out.size === 0) {
    grid.forEach((g, k) => {
      if (g && ACCENT_MOTIFS.diamond(g.course, g.column, { period: 6, radius: 2, fill: false })) out.add(k);
    });
  }
  return out;
}

function flemishCheckerRule(bricks, params, ctx) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  const grid = accentGrid(bricks, ctx.zone || [0, 1]);
  grid.forEach((g, k) => {
    if (!g) return;
    const isHeader = widths[k] < medW * 0.8;
    if (isHeader && mod(g.course, 2) === 0) out.add(k);
  });
  if (out.size === 0) {
    grid.forEach((g, k) => { if (g && mod(g.course + g.column, 2) === 0) out.add(k); });
  }
  return out;
}

function flemishBandsRule(bricks, params, ctx) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  const grid = accentGrid(bricks, ctx.zone || [0, 1]);
  grid.forEach((g, k) => {
    if (!g) return;
    const isHeader = widths[k] < medW * 0.8;
    if (isHeader && mod(g.course, 2) === 0) out.add(k);
  });
  if (out.size === 0) {
    grid.forEach((g, k) => { if (g && mod(g.course, 2) === 0) out.add(k); });
  }
  return out;
}

function tilesDotsRule(bricks) {
  const out = new Set();
  const areas = bricks.map((b) => Math.abs(signedArea(b.polygon)));
  const medArea = median(areas) || 1;
  areas.forEach((a, k) => {
    if (a < medArea * 0.45) out.add(k);
  });
  if (out.size > 0 && out.size < bricks.length) return out;
  bricks.forEach((b, k) => { if (k % 3 === 0) out.add(k); });
  return out;
}

function englishHeadersRule(bricks) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  widths.forEach((w, k) => {
    if (w < medW * 0.8) out.add(k);
  });
  if (out.size === 0) bricks.forEach((_, k) => { if (k % 2 === 0) out.add(k); });
  return out;
}

function englishCheckerRule(bricks, params, ctx) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  const grid = accentGrid(bricks, ctx.zone || [0, 1]);
  grid.forEach((g, k) => {
    if (!g) return;
    const isHeader = widths[k] < medW * 0.8;
    if (isHeader && mod(g.column, 2) === 0) out.add(k);
  });
  if (out.size === 0) grid.forEach((g, k) => { if (g && mod(g.course + g.column, 2) === 0) out.add(k); });
  return out;
}

function englishDentilsRule(bricks, params, ctx) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  const grid = accentGrid(bricks, ctx.zone || [0, 1]);
  grid.forEach((g, k) => {
    if (!g) return;
    const isHeader = widths[k] < medW * 0.8;
    if (isHeader && mod(g.column, 3) === 0) out.add(k);
  });
  if (out.size === 0) grid.forEach((g, k) => { if (g && mod(g.column, 3) === 0) out.add(k); });
  return out;
}

function englishDiamondRule(bricks, params, ctx) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  const grid = accentGrid(bricks, ctx.zone || [0, 1]);
  grid.forEach((g, k) => {
    if (!g) return;
    const isHeader = widths[k] < medW * 0.8;
    if (isHeader && ACCENT_MOTIFS.diamond(g.course, g.column, { period: 6, radius: 2, fill: false })) out.add(k);
  });
  if (out.size === 0) grid.forEach((g, k) => { if (g && ACCENT_MOTIFS.diamond(g.course, g.column, { period: 6, radius: 2, fill: false })) out.add(k); });
  return out;
}

function monkHeadersRule(bricks) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  widths.forEach((w, k) => {
    if (w < medW * 0.8) out.add(k);
  });
  if (out.size === 0) bricks.forEach((_, k) => { if (k % 3 === 0) out.add(k); });
  return out;
}

function monkDiagonalRule(bricks, params, ctx) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  const grid = accentGrid(bricks, ctx.zone || [0, 1]);
  grid.forEach((g, k) => {
    if (!g) return;
    const isHeader = widths[k] < medW * 0.8;
    if (isHeader && mod(g.course + g.column, 2) === 0) out.add(k);
  });
  if (out.size === 0) grid.forEach((g, k) => { if (g && mod(g.course + g.column, 2) === 0) out.add(k); });
  return out;
}

function monkCheckerRule(bricks, params, ctx) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  const grid = accentGrid(bricks, ctx.zone || [0, 1]);
  grid.forEach((g, k) => {
    if (!g) return;
    const isHeader = widths[k] < medW * 0.8;
    if (isHeader && mod(g.course, 2) === 0) out.add(k);
  });
  if (out.size === 0) grid.forEach((g, k) => { if (g && mod(g.course, 2) === 0) out.add(k); });
  return out;
}

function monkStretchersRule(bricks) {
  const out = new Set();
  const widths = bricks.map((b) => {
    const xs = b.polygon.map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  });
  const medW = median(widths) || 1;
  widths.forEach((w, k) => {
    if (w >= medW * 0.8) out.add(k);
  });
  if (out.size === 0) bricks.forEach((_, k) => { if (k % 2 === 1) out.add(k); });
  return out;
}

function windmillHorizRule(bricks) {
  const out = new Set();
  bricks.forEach((b, k) => {
    const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    if (w > h * 1.2) out.add(k);
  });
  if (out.size === 0) bricks.forEach((_, k) => { if (k % 2 === 0) out.add(k); });
  return out;
}

function windmillVertRule(bricks) {
  const out = new Set();
  bricks.forEach((b, k) => {
    const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    if (h > w * 1.2) out.add(k);
  });
  if (out.size === 0) bricks.forEach((_, k) => { if (k % 2 === 1) out.add(k); });
  return out;
}

function windmillCoresRule(bricks) {
  const out = new Set();
  const areas = bricks.map((b) => Math.abs(signedArea(b.polygon)));
  const medArea = median(areas) || 1;
  areas.forEach((a, k) => {
    if (a < medArea * 0.6) out.add(k);
  });
  if (out.size === 0) {
    bricks.forEach((b, k) => {
      const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
      if (Math.abs(w - h) < Math.min(w, h) * 0.3) out.add(k);
    });
  }
  if (out.size === 0) bricks.forEach((_, k) => { if (k % 4 === 0) out.add(k); });
  return out;
}

function windmillCheckerRule(bricks, params, ctx) {
  const out = new Set();
  const grid = accentGrid(bricks, ctx.zone || [0, 1]);
  grid.forEach((g, k) => {
    if (g && mod(g.course + g.column, 2) === 0) out.add(k);
  });
  if (out.size === 0) bricks.forEach((_, k) => { if (k % 2 === 0) out.add(k); });
  return out;
}

/** diamond-band: offered on every wall pattern that takes a horizontal band accent and is laid in courses by the bond
 *  layout (the engine input reads there: stretcher -- and banded running bond, its alias -- stack, soldier, header,
 *  flemish, english). */
const DIAMOND_BAND = ACCENT_PANELS.find((p) => p.id === 'diamondBand');
/** 4 tailored, curated accent presets per wall pattern template (or family). */
export const PATTERN_ACCENT_PRESETS = Object.freeze({
  stretcher: Object.freeze([
    { id: 'diamond', label: 'Diaper diamond', motif: 'diamond', params: { period: 8, radius: 2, fill: false }, zone: WHOLE },
    { id: 'staircase', label: 'Diagonal staircase', motif: 'staircase', params: { period: 6, width: 1 }, zone: WHOLE },
    { id: 'pyramid', label: 'Pyramid', motif: 'pyramid', params: { base: 7 }, zone: WHOLE },
    { id: 'zigzag', label: 'Stepped zigzag', motif: 'zigzag', params: { amp: 3, period: 8 }, zone: WHOLE },
    { id: 'crenellation', label: 'Dentil / crenellation', motif: 'crenellation', params: { every: 2 }, zone: WHOLE },
    { id: 'checker', label: 'Checkerboard', motif: 'checker', params: {}, zone: WHOLE },
    ZIGZAG_BAND, // Wall presets (Fred 2026-12-28, accent E)
    ACCENT_PANELS[0], // brick-turned-units: the Diamond dogtooth panel
    DIAMOND_BAND,
  ]),
  stack: Object.freeze([
    { id: 'stack_pilaster', label: 'Vertical pilasters', motif: 'columnStripe', params: { every: 3, count: 1 }, zone: WHOLE },
    { id: 'stack_checker', label: 'Grid checkerboard', motif: 'checker', params: {}, zone: WHOLE },
    { id: 'stack_bands', label: 'Horizontal bands', motif: 'courseBand', params: { every: 3, count: 1 }, zone: WHOLE },
    { id: 'stack_dots', label: 'Grid corner dots', motif: 'everyNth', params: { n: 3, m: 2, shift: 0 }, zone: WHOLE },
    DIAMOND_BAND,
  ]),
  soldier: Object.freeze([
    { id: 'soldier_fluting', label: 'Vertical fluting', motif: 'columnStripe', params: { every: 2, count: 1 }, zone: WHOLE },
    { id: 'soldier_crenellation', label: 'Dentil battlement', motif: 'crenellation', params: { every: 2 }, zone: WHOLE },
    { id: 'soldier_bands', label: 'Soldier bands', motif: 'courseBand', params: { every: 2, count: 1 }, zone: WHOLE },
    { id: 'soldier_dots', label: 'Soldier accent dots', motif: 'everyNth', params: { n: 4, m: 2, shift: 1 }, zone: WHOLE },
    DIAMOND_BAND,
  ]),
  header: Object.freeze([
    { id: 'header_diamond', label: 'Header diaper', motif: 'diamond', params: { period: 6, radius: 2, fill: false }, zone: WHOLE },
    { id: 'header_checker', label: 'Header checkerboard', motif: 'checker', params: {}, zone: WHOLE },
    { id: 'header_bands', label: 'Header course bands', motif: 'courseBand', params: { every: 3, count: 1 }, zone: WHOLE },
    { id: 'header_cross', label: 'Header cross / fleur', motif: 'cross', params: { period: 6, arm: 1 }, zone: WHOLE },
    DIAMOND_BAND,
  ]),
  flemish: Object.freeze([
    { id: 'flemish_headers', label: 'Raised headers', geometryRule: flemishHeadersRule, zone: WHOLE },
    { id: 'flemish_diamond', label: 'Header diaper diamond', geometryRule: flemishDiamondRule, zone: WHOLE },
    { id: 'flemish_checker', label: 'Alternating headers', geometryRule: flemishCheckerRule, zone: WHOLE },
    { id: 'flemish_bands', label: 'Header course bands', geometryRule: flemishBandsRule, zone: WHOLE },
    DIAMOND_BAND,
  ]),
  english: Object.freeze([
    { id: 'english_headers', label: 'Raised header courses', geometryRule: englishHeadersRule, zone: WHOLE },
    { id: 'english_checker', label: 'Header checkerboard', geometryRule: englishCheckerRule, zone: WHOLE },
    { id: 'english_dentils', label: 'Dentil headers', geometryRule: englishDentilsRule, zone: WHOLE },
    { id: 'english_diamond', label: 'English diaper diamond', geometryRule: englishDiamondRule, zone: WHOLE },
    DIAMOND_BAND,
  ]),
  monk: Object.freeze([
    { id: 'monk_headers', label: 'All monk headers', geometryRule: monkHeadersRule, zone: WHOLE },
    { id: 'monk_diagonal', label: 'Diagonal header steps', geometryRule: monkDiagonalRule, zone: WHOLE },
    { id: 'monk_checker', label: 'Alternating headers', geometryRule: monkCheckerRule, zone: WHOLE },
    { id: 'monk_stretchers', label: 'Raised stretcher pairs', geometryRule: monkStretchersRule, zone: WHOLE },
  ]),
  herringbone: Object.freeze([
    { id: 'herringbone_weave', label: 'Directional weave', geometryRule: herringboneWeaveRule, zone: WHOLE },
    { id: 'herringbone_spine', label: 'Herringbone spine', geometryRule: herringboneSpineRule, zone: WHOLE },
    { id: 'herringbone_stripes', label: 'Diagonal stripes', geometryRule: herringboneStripesRule, zone: WHOLE },
    { id: 'herringbone_bands', label: 'Chevron bands', geometryRule: herringboneBandsRule, zone: WHOLE },
  ]),
  double_herringbone: Object.freeze([
    { id: 'double_herringbone_weave', label: 'Twin directional weave', geometryRule: herringboneWeaveRule, zone: WHOLE },
    { id: 'double_herringbone_spine', label: 'Double chevron spine', geometryRule: herringboneSpineRule, zone: WHOLE },
    { id: 'double_herringbone_stripes', label: 'Twin diagonal stripes', geometryRule: herringboneStripesRule, zone: WHOLE },
    { id: 'double_herringbone_bands', label: 'Twin chevron bands', geometryRule: herringboneBandsRule, zone: WHOLE },
  ]),
  basketweave: Object.freeze([
    { id: 'basketweave_horiz', label: 'Horizontal blocks', geometryRule: basketweaveHorizRule, zone: WHOLE },
    { id: 'basketweave_vert', label: 'Vertical blocks', geometryRule: basketweaveVertRule, zone: WHOLE },
    { id: 'basketweave_checker', label: 'Block checkerboard', geometryRule: basketweaveCheckerRule, zone: WHOLE },
    { id: 'basketweave_pinwheel', label: 'Pinwheel / corner dots', geometryRule: basketweavePinwheelRule, zone: WHOLE },
  ]),
  windmill: Object.freeze([
    { id: 'windmill_horiz', label: 'Horizontal bricks', geometryRule: windmillHorizRule, zone: WHOLE },
    { id: 'windmill_vert', label: 'Vertical bricks', geometryRule: windmillVertRule, zone: WHOLE },
    { id: 'windmill_cores', label: 'Pinwheel cores', geometryRule: windmillCoresRule, zone: WHOLE },
    { id: 'windmill_checker', label: 'Pinwheel checkerboard', geometryRule: windmillCheckerRule, zone: WHOLE },
  ]),
  fieldstone: Object.freeze([
    { id: 'fieldstone_large', label: 'Prominent boulders', geometryRule: fieldstoneLargeRule, zone: WHOLE },
    { id: 'fieldstone_medium', label: 'Quarry feature stones', geometryRule: fieldstoneMediumRule, zone: WHOLE },
    { id: 'fieldstone_ledge', label: 'Foundation ledge', geometryRule: fieldstoneLedgeRule, zone: WHOLE },
    { id: 'fieldstone_scattered', label: 'Scattered river stones', geometryRule: fieldstoneScatteredRule, zone: WHOLE },
  ]),
  stacked_horizontal: Object.freeze([
    { id: 'stacked_horiz_bands', label: 'Alternating courses', motif: 'courseBand', params: { every: 2, count: 1 }, zone: WHOLE },
    { id: 'stacked_horiz_checker', label: 'Staggered blocks', motif: 'checker', params: {}, zone: WHOLE },
    { id: 'stacked_horiz_stripes', label: 'Vertical pilasters', motif: 'columnStripe', params: { every: 3, count: 1 }, zone: WHOLE },
    { id: 'stacked_horiz_dots', label: 'Accent dots', motif: 'everyNth', params: { n: 4, m: 2, shift: 1 }, zone: WHOLE },
  ]),
  tiles: Object.freeze([
    { id: 'tiles_dots', label: 'Encaustic dot inserts', geometryRule: tilesDotsRule, zone: WHOLE },
    { id: 'tiles_checker', label: 'Tile checkerboard', motif: 'checker', params: {}, zone: WHOLE },
    { id: 'tiles_lattice', label: 'Diaper lattice', motif: 'diaperLattice', params: { period: 6 }, zone: WHOLE },
    { id: 'tiles_cross', label: 'Cross / star clusters', motif: 'cross', params: { period: 6, arm: 1 }, zone: WHOLE },
  ]),
});

const _PATTERN_ALIASES = {
  chevron: 'herringbone',
  basketweave_variation: 'basketweave',
  basketweave_stacked: 'basketweave',
  coursed_rubble: 'fieldstone',
  coursed_ashlar: 'fieldstone',
  stacked_variation: 'stacked_horizontal',
  square_grid: 'tiles',
  square_diamond: 'tiles',
  octagon_square: 'tiles',
  hexagon: 'tiles',
  lozenge: 'tiles',
  framed_square: 'tiles',
  european_fan: 'tiles', // Wall presets (Fred 2026-12-28)
  banded_running: 'stretcher',
};

const _ALL_PRESETS_MAP = new Map();
for (const p of ACCENT_PRESETS) _ALL_PRESETS_MAP.set(p.id, p);
for (const list of Object.values(PATTERN_ACCENT_PRESETS)) {
  for (const p of list) if (!_ALL_PRESETS_MAP.has(p.id)) _ALL_PRESETS_MAP.set(p.id, p);
}

export const accentPresetById = (id) => _ALL_PRESETS_MAP.get(id) || null;

export function accentPresetsForPattern(patternId) {
  if (!patternId || patternId === 'none') return PATTERN_ACCENT_PRESETS.stretcher;
  const key = _PATTERN_ALIASES[patternId] || patternId;
  return PATTERN_ACCENT_PRESETS[key] || PATTERN_ACCENT_PRESETS.stretcher;
}

const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** Typical step between distinct sorted values, ignoring steps below `minStep` (same course / column). */
function typicalStep(values, minStep, fallback) {
  const s = [...values].sort((a, b) => a - b);
  const steps = [];
  for (let k = 1; k < s.length; k++) if (s[k] - s[k - 1] > minStep) steps.push(s[k] - s[k - 1]);
  return steps.length ? median(steps) : fallback;
}

/** [{course, column}] per brick (same order), for the bricks whose centre lies in `zone` of the bricks'
 *  own vertical extent; null for a brick outside the zone. */
export function accentGrid(bricks, zone = LOWER_THIRD) {
  const allY = bricks.flatMap((b) => b.polygon.map((p) => p.y));
  const top = Math.min(...allY), span = Math.max(...allY) - top || 1;
  const info = bricks.map((b) => {
    const c = polygonCentroid(b.polygon);
    const ys = b.polygon.map((p) => p.y), xs = b.polygon.map((p) => p.x);
    const up = (top + span - c.y) / span; // 0 at the wall's bottom edge
    return { c, h: Math.max(...ys) - Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), inZone: up >= zone[0] && up <= zone[1] };
  });
  const inZone = info.filter((n) => n.inZone);
  if (!inZone.length) return bricks.map(() => null);
  const h = median(inZone.map((n) => n.h));
  const w = median(inZone.map((n) => n.w));
  const pitchY = typicalStep(inZone.map((n) => n.c.y), h * 0.3, h);
  const bottom = Math.max(...inZone.map((n) => n.c.y));
  const course = (n) => Math.round((bottom - n.c.y) / pitchY);
  // column pitch: the step between centres along a course
  const byCourse = new Map();
  for (const n of inZone) {
    const k = course(n);
    if (!byCourse.has(k)) byCourse.set(k, []);
    byCourse.get(k).push(n.c.x);
  }
  const steps = [];
  for (const xs of byCourse.values()) {
    xs.sort((a, b) => a - b);
    for (let k = 1; k < xs.length; k++) if (xs[k] - xs[k - 1] > w * 0.3) steps.push(xs[k] - xs[k - 1]);
  }
  const pitchX = steps.length ? median(steps) : w;
  // + 0.25: a half-bond course's centres sit half a pitch over, so both courses floor to the same column.
  // Along a course the columns strictly increase: a cut brick at the board's edge (centre close to its
  // neighbour's) takes the next column instead of sharing one (measured: the right-edge half brick).
  const column = new Map();
  for (const k of byCourse.keys()) {
    let prev = -Infinity;
    for (const n of inZone.filter((m) => course(m) === k).sort((a, b) => a.c.x - b.c.x)) {
      prev = Math.max(Math.floor(n.c.x / pitchX + 0.25), prev + 1);
      column.set(n, prev);
    }
  }
  return info.map((n) => (n.inZone ? { course: course(n), column: column.get(n) } : null));
}

/** Indices of the bricks the accent raises -- `bricks` = the WHOLE wall (the zone is measured over it).
 *  `accent` = {preset, levelIn, clicks}; `ctx` = {seed, zone?} (zone overrides the preset's: the icons). */
export function accentedBrickIndices(bricks, accent, ctx = {}) {
  const out = new Set();
  if (!accent || !accent.preset || accent.preset === 'none' || !bricks.length) return out;
  if (accent.preset === ACCENT_CUSTOM.id) {
    for (const pt of accent.clicks || []) {
      const k = bricks.findIndex((b) => pointInPolygon(pt.x, pt.y, b.polygon));
      if (k >= 0) out.add(k);
    }
    return out;
  }
  // item 31b: a CUT tile -- the engine marked every piece it laid (accentMarked); that is the answer, no grid
  if (accentCutsFor(accent) && bricks.every((b) => typeof b.accentMarked === 'boolean')) {
    bricks.forEach((b, k) => { if (b.accentMarked) out.add(k); });
    return out;
  }
  // item 31: `preset` may also be an ad-hoc preset object (a user tile, before it is saved)
  // item 31: a custom TILE (the builder / a saved pattern) repeats over the whole wall
  const preset = accent.preset === ACCENT_TILE.id && accent.tile
    ? { motif: 'tile', params: accent.tile, zone: accent.tile.zone || [0, 1] }
    : typeof accent.preset === 'object' ? accent.preset : withAccentOptions(accentPresetById(accent.preset), accent);
  if (!preset) return out;
  if (typeof preset.geometryRule === 'function') {
    return preset.geometryRule(bricks, preset.params || {}, ctx);
  }
  const rule = preset && ACCENT_MOTIFS[preset.motif];
  if (!rule) return out;
  const zone = ctx.zone || preset.zone;
  accentGrid(bricks, zone).forEach((g, k) => {
    if (g && rule(g.course, g.column, preset.params, ctx)) out.add(k);
  });
  return out;
}

/** Custom mode: a click on a brick that already holds a stored point removes that point (un-raise);
 *  a click on any other brick stores the click (raise). A click on grout changes nothing. */
export function toggleAccentClick(clicks, pt, bricks) {
  const hit = bricks.find((b) => pointInPolygon(pt.x, pt.y, b.polygon));
  if (!hit) return clicks;
  const inHit = (q) => pointInPolygon(q.x, q.y, hit.polygon);
  return clicks.some(inHit) ? clicks.filter((q) => !inHit(q)) : [...clicks, { x: +pt.x.toFixed(4), y: +pt.y.toFixed(4) }];
}
