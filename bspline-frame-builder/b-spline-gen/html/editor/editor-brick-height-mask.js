/**
 * editor/editor-brick-height-mask.js — F35 item 5: the "brick-specific mask
 * rasterizer" editor-brick-tool.js's own header names as a real follow-up
 * ("the engine's own per-brick heightOffset jitter... are NOT yet wired in --
 * that needs a brick-specific mask rasterizer (sampleHeight + buildSpatialIndex
 * per grid point) instead of the generic SVG rasterizer"). Builds a mask in
 * the SAME {body,fillet,isStamped,metrics} shape core/stamp.js's own
 * rasterizeSvg returns, so main/stamp-mask-manager.js only needs a one-line
 * branch and core/engine/apply-stamp-layers.js's existing compositor needs
 * ZERO changes.
 *
 * Reads the Bricks layer's own CURRENT drawn polygons straight off the DOM
 * (the same authoritative source clearGenerated/regenerateOwnedBrickElements
 * already read/write), grouped by (set,seed,reliefIn) -- Wall/Frame's fire-
 * and-forget regime and Brush's own independently-regenerating elements can
 * each carry a DIFFERENT set/seed/relief snapshot (F35 item 3's own per-
 * element settings), so the DOM (every brick tagged at draw time -- see
 * editor-brick-tool.js's own drawBrick) is the only place that's always
 * current regardless of which tool drew what.
 */
import { buildSpatialIndex, sampleHeight, brickSetById, pointInPolygon, brickTopHeight, decodeTopAxis, seedReads } from '../core/bricks/index.js';
import { uniformSet, shapedSet, TOP_PROFILES, ridgeAngleOf, FACE_CUT_REF_HEIGHT_IN } from '../core/bricks/library.js';
import { faceTopIn } from '../core/bricks/height-profile.js';
import { preloadSetDetail, sampleDetailAtFor, setDetailSettled } from './editor-brick-surface.js';
import { BRICK_GEN_ATTR, BRICK_ATTR, BRICK_TOP_FLAT_ATTR, BRICK_JOIN_RAISED_ATTR, BRICK_TOP_PROFILE_ATTR, BRICK_TOP_AXIS_ATTR, BRICK_TOP_ANGLE_ATTR, BRICK_QUOIN_LOOK_ATTR, BRICK_ORNAMENT_ATTR } from './editor-brick-tool.js';
import { accentedBrickIndices, accentedRunIndices, ACCENT_MARK_ATTR } from './brick-accents.js';
import { surfaceStyleById, styledSet, styledDetail, styleTopJitter, styleAtWear } from './brick-surface-styles.js';
import { heightLevelsFor } from '../core/bricks/height-records.js';
import { closeFootprint } from '../core/stamp/soften.js';

// F35 item 16 follow-up (Fred: "keep the UI responsive... yield between stages if they block the
// main thread"): at Masonry/Masonry max resolution this loop runs up to ~525,000 iterations fully
// synchronously (measured: shots/seatC/resolution_scale_grid.png) -- a plain setTimeout yield, same
// one-liner convention as core/engine/rebuild.js's own `yieldToMain`, inserted every N rows so the
// browser can actually paint a "Carving relief…" status and process input between chunks. Yielding
// changes nothing about the computed output, only how it's time-sliced -- every existing test on
// this function's own output still applies unchanged. No core/state.js import needed for a bare
// setTimeout (this file stays within the existing editor/-never-imports-core/state.js boundary).
const yieldToMain = () => new Promise((resolve) => setTimeout(resolve, 0));
const YIELD_EVERY_N_ROWS = 32;
/** The per-element look a piece's kind reads (the Raised brush paints the Brush's joint). */
const LOOK_KIND = Object.freeze({ raisedBrush: 'brush' });

/** A brick's FACE: the plateau its shoulder rises to (heightProfile: reliefIn x (1 - surfaceShare)) + its own
 *  offset (Level, accent, style jitter) -- no crown dome, photo detail or chip, which ride on the face. Clamped
 *  like sampleHeight. Flush grout fills a joint up to here (item 62). */
export function brickFaceHeight(brick, set) {
  // a flat-topped piece (a motif's raisedTop 'flat') has no detail share: its face IS its plateau (height-profile.js)
  // (a profiled top -- library.js TOP_PROFILES -- likewise: its face is its top on the axis; a quoin look carves its own face)
  const share = brick.topFlat || brick.top || brick.quoinLook || brick.ornament ? 0 : Math.max(0, Math.min(1, (set.heightProfile && set.heightProfile.surfaceShare) || 0));
  const face = (set.reliefIn ?? 0.125) * (1 - share) + (brick.heightOffset || 0);
  return Math.max(0, Math.min(set.reliefMaxIn ?? 0.25, face));
}

/** The 'stand' height model (core/bricks/library.js HEIGHT_MODELS): the set re-declared so brickTopHeight carves, on top of
 *  the Height, inches of its own that never scale with the Height: the shoulder rounds over `roundIn` (reliefIn x
 *  (1 - surfaceShare)); the set's own SHAPE stays -- its crown dome at the set's own inches (reliefIn x crown: rocks domed,
 *  bricks slightly); the photo detail (the grain, each brick its own sample) is `wearIn` alone -- Wear 0, no grain (owner
 *  2026-12-27: "Forme du jeu seulement"). */
export function standSet(set, roundIn, wearIn) {
  const T = Math.max(0, Number(roundIn) || 0), Wr = Math.max(0, Number(wearIn) || 0);
  const hp = set.heightProfile || {};
  const domeIn = (set.reliefIn ?? 0.125) * (hp.crown ?? 0);
  const R = T + Wr > 1e-9 ? T + Wr : 1e-9; // (nothing to round or wear: the dome alone, reliefIn x crown = domeIn)
  return { ...set, reliefIn: R, heightProfile: { ...hp, surfaceShare: Wr / R, crown: domeIn / R } };
}

/** NO GROUT PAST A FREE EDGE (Fred 2026-12-31, claude 64: "its the grout joint width that extends out", "the grout should not
 *  be there if theres no wall", "when there a wall it makes sense that its there", "the brick should go up to the frame line";
 *  every board, saved ones too -- "saved boards, I don't care"): the joint rule below makes every non-brick point within one
 *  grout width of a brick a joint, so a free edge of the brickwork (a frame band with no wall beside it) carried a flat grout
 *  strip outside its bricks (claude 64: 0.094 in, its frame joint width). Here every joint point (stamped, not a brick of this
 *  layer) outside the GAPS BETWEEN BRICKS goes back to the ground (body 0, not stamped). The gaps: the footprint of this
 *  layer's bricks + the other layers' (`others`, outlines) closed across two grout widths and a cell (core/stamp/soften.js
 *  closeFootprint) -- every joint between two bricks lies in it, a free edge's outside does not. Writes `body` / `isStamped`
 *  in place. */
function betweenBricksOnly(body, isStamped, ownBrick, others, { nx, nz, widthIn, heightIn, reach }) {
  const iSpan = Math.max(1, nx - 1), jSpan = Math.max(1, nz - 1);
  const all = Uint8Array.from(ownBrick);
  for (const poly of others) { // a scanline fill at the grid's own points (row j = y heightIn(1 - j/jSpan), as the loop reads)
    if (poly.length < 3) continue;
    const ys = poly.map((p) => p.y);
    const j0 = Math.max(0, Math.floor(jSpan * (1 - Math.max(...ys) / heightIn))), j1 = Math.min(nz - 1, Math.ceil(jSpan * (1 - Math.min(...ys) / heightIn)));
    for (let j = j0; j <= j1; j++) {
      const y = heightIn * (1 - j / jSpan), xs = [];
      for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
        const p = poly[a], q = poly[b];
        if ((p.y > y) !== (q.y > y)) xs.push(p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y));
      }
      xs.sort((u, v) => u - v);
      for (let m = 0; m + 1 < xs.length; m += 2) {
        for (let i = Math.max(0, Math.ceil((xs[m] / widthIn) * iSpan)); i <= Math.min(nx - 1, Math.floor((xs[m + 1] / widthIn) * iSpan)); i++) all[j * nx + i] = 1;
      }
    }
  }
  // (closed across two grout widths + a cell each side: a crossing of joints, sampled at the grid's points, is a cell wider
  // than its joints -- MEASURED on the zigzag band, tests/brick-motif-ridge.test.js: radius reach/cell left 9 crossings bare)
  const cellIn = widthIn / iSpan;
  const gaps = closeFootprint(all, nx, nz, cellIn, 2 * reach + 2 * cellIn);
  if (!gaps) return;
  for (let k = 0; k < nx * nz; k++) if (isStamped[k] && !ownBrick[k] && !gaps[k]) { body[k] = 0; isStamped[k] = 0; }
}

/** brick-turned-units: a drawn piece's top profile ({ top: { profile, axis } }), or nothing. */
function topOf(n) {
  const profile = n.getAttribute(BRICK_TOP_PROFILE_ATTR), axis = profile ? decodeTopAxis(n.getAttribute(BRICK_TOP_AXIS_ATTR)) : null;
  const angle = n.hasAttribute(BRICK_TOP_ANGLE_ATTR) ? Number(n.getAttribute(BRICK_TOP_ANGLE_ATTR)) : NaN;
  return axis ? { top: { profile, axis, ...(Number.isFinite(angle) ? { angleDeg: angle } : {}) } } : {};
}
/** A quoin piece's look / a band piece's ornament attribute back (JSON); a broken one reads as none (the set's own profile). */
function parseQuoinLook(attr) {
  try { const v = JSON.parse(attr); return v && typeof v === 'object' ? v : undefined; } catch (_) { return undefined; }
}

function parsePoints(pointsAttr) {
  return (pointsAttr || '').trim().split(/\s+/).filter(Boolean).map((pair) => {
    const [x, y] = pair.split(',').map(Number);
    return { x, y };
  });
}

/** The attributes collectLiveBrickGroups reads off each live piece -- the ONE list brickHeightMaskKey reads too, so the key
 *  covers every input the raster takes from the drawing (tests/brick-mask-reuse.test.js checks the reader names no other). */
export const LIVE_BRICK_ATTRS = Object.freeze(['data-brick-set', 'data-brick-seed', 'data-brick-relief', BRICK_ATTR, 'data-brick-id', 'points',
  'data-brick-sample', 'data-brick-flip', 'data-brick-height-offset', BRICK_TOP_FLAT_ATTR, BRICK_JOIN_RAISED_ATTR, 'data-brick-band',
  'data-brick-row', 'data-brick-piece', 'data-brick-owner', ACCENT_MARK_ATTR,
  BRICK_QUOIN_LOOK_ATTR, BRICK_TOP_PROFILE_ATTR, BRICK_TOP_AXIS_ATTR, BRICK_TOP_ANGLE_ATTR, // the quoin look + profiled tops (main 2026-12-28)
  BRICK_ORNAMENT_ATTR]); // ornamental tiles (2026-12-28): a band piece's ornament profile / relief
const liveBrickNodes = (editor, layer) => editor._sketchLayer.node.querySelectorAll(`[data-layer="${layer.id}"][${BRICK_GEN_ATTR}="1"]`);
/** betweenBricksOnly: the OTHER layers' laid pieces (a wall beside the frame band sits on its own layer) -- a
 *  gap between this layer's bricks and theirs is a joint too. Their outlines only (no joint node: it has no points). */
const neighbourBrickPolygons = (editor, layer) => [...editor._sketchLayer.node.querySelectorAll(
  `[${BRICK_GEN_ATTR}="1"][points]:not([data-layer=${JSON.stringify(String(layer.id))}])`)].map((n) => n.getAttribute('points'));

/** BRICKS SPEED (Fred 2026-12-28; MEASURED, phone rig CPU x4: every brick tap re-rasterized the Wall's height mask, 90-250 ms,
 *  and a mask made again is a new object, so the 3D rebuilt in full even when nothing it carves had changed -- a colour pick,
 *  1.5-1.9 s): EVERYTHING rasterizeBrickHeightMask(editor, layer, nx, nz, widthIn, heightIn, opts) reads, as one exact text --
 *  the layer's id and depth, the grid and board, the options, each live piece's LIVE_BRICK_ATTRS in drawing order -- or null
 *  when a set's photo detail is not settled yet (the raster awaits it; nothing is reused before). Two calls with the same key
 *  make the same mask, so main/stamp-mask-manager.js keeps the one it has. */
export function brickHeightMaskKey(editor, layer, nx, nz, widthIn, heightIn, opts = {}) {
  const { text, settled } = brickHeightMaskText(editor, layer, nx, nz, widthIn, heightIn, opts);
  return settled ? text : null;
}
/** brickHeightMaskKey's text whether or not the sets' detail is settled, and whether it is (`settled`): the same text read
 *  again AFTER a raster that awaited the detail (rasterizeBrickHeightMask preloads it first), now settled, is that raster's
 *  key -- the drawing did not change while it waited. */
export function brickHeightMaskText(editor, layer, nx, nz, widthIn, heightIn, opts = {}) {
  const { text, sets } = readMaskText(editor, layer, nx, nz, widthIn, heightIn, opts);
  let settled = true;
  for (const id of sets) if (Number.isFinite(id) && !setDetailSettled(id)) settled = false;
  return { text, settled };
}
/** brickHeightMaskText's text and the set ids it names, read off the drawing as it is now (no settled check). */
function readMaskText(editor, layer, nx, nz, widthIn, heightIn, opts) {
  const pieces = [], sets = new Set();
  liveBrickNodes(editor, layer).forEach((n) => {
    pieces.push(LIVE_BRICK_ATTRS.map((a) => n.getAttribute(a)));
    sets.add(Number(n.getAttribute('data-brick-set')));
  });
  const num = (k, v) => (typeof v === 'number' && (Object.is(v, -0) || !Number.isFinite(v)) ? `${Object.is(v, -0) ? '-0' : String(v)}#num` : v);
  // betweenBricksOnly reads the other layers' outlines too (a wall laid beside keeps the band's joint): in the key
  return { text: JSON.stringify([String(layer.id), layer.depth, nx, nz, widthIn, heightIn, opts, pieces, neighbourBrickPolygons(editor, layer)], num), sets };
}

/** Groups the Bricks layer's own live polygons by `${setId}:${seed}:${relief}`,
 *  reconstructing just enough of core/bricks/'s own brick shape
 *  ({id, polygon, sampleId, flip, heightOffset}) for buildSpatialIndex/
 *  sampleHeight to consume -- see this file's own header for why the DOM,
 *  not a parallel cache, is the source of truth here. */
function collectLiveBrickGroups(editor, layer, levels = {}, edges = {}) {
  const nodes = liveBrickNodes(editor, layer);
  const groups = new Map();
  nodes.forEach((n) => {
    const setId = Number(n.getAttribute('data-brick-set'));
    if (!Number.isFinite(setId)) return;
    const seed = Number(n.getAttribute('data-brick-seed')) || 1;
    const relief = Number(n.getAttribute('data-brick-relief')) || null;
    // Fred 2026-10-11 (EDGE TAPER): an element's own shoulder width (opts.edges, keyed by its kind) is its set's
    // edgeRadiusIn -- a group of its own; untouched (null / absent) = the set's own, the group exactly as before
    const edgeIn = Number.isFinite(edges && edges[n.getAttribute(BRICK_ATTR)]) ? edges[n.getAttribute(BRICK_ATTR)] : null;
    const key = edgeIn === null ? `${setId}:${seed}:${relief}` : `${setId}:${seed}:${relief}:edge${edgeIn}`;
    if (!groups.has(key)) groups.set(key, { setId, seed, relief, edgeIn, bricks: [] });
    groups.get(key).bricks.push({
      id: n.getAttribute('data-brick-id') || `${key}-${groups.get(key).bricks.length}`,
      polygon: parsePoints(n.getAttribute('points')),
      sampleId: n.getAttribute('data-brick-sample') || null,
      flip: n.getAttribute('data-brick-flip') === '1',
      // F35 item 16: + the element's LEVEL (opts.levels, keyed by its kind: wall | frame | brush ...)
      heightOffset: (Number(n.getAttribute('data-brick-height-offset')) || 0) + (Number(levels[n.getAttribute(BRICK_ATTR)]) || 0),
      kind: n.getAttribute(BRICK_ATTR),
      // a motif's raised look (2026-10-11): a flat-topped plateau (height-profile.js brickTopHeight), joined to its raised
      // neighbours (the joint fill below)
      topFlat: n.getAttribute(BRICK_TOP_FLAT_ATTR) === '1',
      // the quoin system (Fred 2026-12-28): a quoin piece's declared look -- its face / edge cut down from its top
      // (core/bricks/height-profile.js quoinTopHeight); absent on every other piece
      ...(n.hasAttribute(BRICK_QUOIN_LOOK_ATTR) ? { quoinLook: parseQuoinLook(n.getAttribute(BRICK_QUOIN_LOOK_ATTR)) } : {}),
      // ornamental tiles (Fred 2026-12-28): a band piece's ornament -- its motif cut down from a flat face (height-profile.js)
      ...(n.hasAttribute(BRICK_ORNAMENT_ATTR) ? { ornament: parseQuoinLook(n.getAttribute(BRICK_ORNAMENT_ATTR)) } : {}),
      joinRaised: n.getAttribute(BRICK_JOIN_RAISED_ATTR) === '1',
      // brick-turned-units: a profiled top (library.js TOP_PROFILES) and its axis; its floor is set per group below
      ...topOf(n),
      // per-element accents on runs: the band / stroke it belongs to + its place on that run's own grid
      band: n.hasAttribute('data-brick-band') ? Number(n.getAttribute('data-brick-band')) : null,
      row: Number(n.getAttribute('data-brick-row')) || 0,
      piece: Number(n.getAttribute('data-brick-piece')) || 0,
      owner: n.getAttribute('data-brick-owner') || null,
      // the piece's id in the SVG download (svg-export.js: `<owner or kind>:<data-brick-id>`), for `faces` below
      pieceKey: `${n.getAttribute('data-brick-owner') || n.getAttribute(BRICK_ATTR)}:${n.getAttribute('data-brick-id') || ''}`,
      // item 31b: the engine's cut mark (a Wall tile at 1/2 or 1/4 brick)
      ...(n.hasAttribute(ACCENT_MARK_ATTR) ? { accentMarked: n.getAttribute(ACCENT_MARK_ATTR) === '1' } : {}),
    });
  });
  return [...groups.values()];
}

/** Builds a {body,fillet,isStamped,metrics} mask -- body[k] here is
 *  sampleHeight's own absolute-inches result, NORMALISED by that group's own
 *  reliefIn so it reconstructs correctly through apply-stamp-layers.js's
 *  existing `body*layerDepth` formula (layer.depth stays plain inches,
 *  unchanged semantics -- see editor-brick-tool.js's applyBrickLayerTooling,
 *  which this file does NOT touch). `fillet` stays all-zero (bricks have no
 *  edge-fillet concept); `isStamped` follows body>0, matching every other
 *  rasterizer's own convention. */
/** F35 item 18 (1), brick top FLAT | ORGANIC: `opts.topMode === 'flat'` also returns
 *  `flatTop = { brickOf, count }` -- `brickOf[k]` = which brick covers grid point k (0..count-1),
 *  -1 for grout/outside. That is ALL Flat needs from here: the plane each brick sits on is fitted
 *  LATER, by core/engine/apply-stamp-layers.js, against the terrain as it is at THAT rebuild. Baking
 *  terrain heights into the mask instead would go stale: a terrain slider or a sculpt stroke
 *  rebuilds WITHOUT re-rasterizing masks (main/param-manager.js applyParam). body/isStamped are
 *  the same in both modes except that in Flat every point inside a brick counts as stamped, so a
 *  brick top never has a draped hole where its profile reaches 0. Organic: no flatTop, unchanged.
 *
 *  F35 item 18 (2): `opts.surfaceStyle` (brick-surface-styles.js; absent/unknown = Clean = exactly
 *  the set's own look) restyles every brick: heightProfile overrides on the set, pit contrast on the
 *  photo detail and an extra seeded per-brick top offset (its Wear's: brick-surface-styles.js styleAtWear). It never
 *  deepens a joint (settings-overlap, Fred 2026-12-29: "grout depth is grout depth" -- its jointDepthScale 1.6 is gone).
 *
 *  JOINTS, the ONE implementation (turn 181): `opts.groutProfile === 'recessed'` recesses joints
 *  `opts.groutDepthIn` below the ground. F35 item 57's sibling, item 62
 *  (Fred: Flush still showed every brick as a separate ridge, measured joints at the ground 0.11 in below the
 *  median brick top): 'flush' (or absent) FILLS each joint up to the bricks' FACE (brickFaceHeight), the
 *  LOWEST face among the bricks it touches, so a raised accent brick still stands proud of the mortar.
 *  A joint = a non-brick point within one grout width (`opts.groutWidthIn`) of a brick, probed at
 *  the 4 axis offsets (any joint angle has one axis reaching across it). Elsewhere (no brick nearby)
 *  stays untouched, so the board outside the brickwork never sinks or rises. */
/** The surface style the mask wears every brick layer's pieces with (WEAR GENERAL, Fred 2027-01-01): opts.surfaceStyle resolved
 *  at opts.surfaceWear (main/stamp-mask-manager.js brickMaskOptions: the board's ONE Wear). */
export function brickMaskStyle(opts = {}) {
  return styleAtWear(surfaceStyleById(opts.surfaceStyle), opts.surfaceWear);
}

/** The 'stand' height model (opts.heightModel 'stand', core/bricks/library.js HEIGHT_MODELS; owner 2026-12-27): body[k] x
 *  the pass's depth (+/- the Height) = the Height + the point's own inches below or above the brick tops -- a brick point its
 *  top rounding (opts.topRoundIn) measured down from its top, + its set's own crown + its wear (opts.wearIn: the photo
 *  detail, standSet) + its lifts; a recessed joint the joint's
 *  depth below the tops; a flush joint the lowest touching top's lift. Every point inside a brick counts (its edge stands
 *  too). `stand: true` on the mask makes the compositor SET it over the surface. opts.smoothIn (both models, library.js
 *  WALL_SITS): the surface under the bricks is the terrain smoothed by that sigma -- `smoothCells` on the mask (grid cells). */
export async function rasterizeBrickHeightMask(editor, layer, nx, nz, widthIn, heightIn, opts = {}) {
  // bricks-ui-cleanup item 1: did this mask read the seed? (core/bricks/rng.js seedReads, counted over this raster's own
  // synchronous stretches only -- never what another task drew while it awaited -- plus a read of the bricks' photo detail,
  // which is where their seeded sample + flip picks reach the carve). On the result as `seedUsed`.
  let seedMark = seedReads(), seedCount = 0, detailRead = false;
  const seedPause = () => { seedCount += seedReads() - seedMark; };
  const seedResume = () => { seedMark = seedReads(); };
  const seedUsed = () => { seedPause(); seedResume(); return detailRead || seedCount > 0; };
  const detailCounted = (at) => (typeof at === 'function' ? (x, y, b) => { detailRead = true; return at(x, y, b); } : at);
  const body = new Float32Array(nx * nz);
  const fillet = new Float32Array(nx * nz);
  const isStamped = new Uint8Array(nx * nz);
  const flat = opts.topMode === 'flat';
  const brickOf = flat ? new Int32Array(nx * nz).fill(-1) : null;
  const stand = opts.heightModel === 'stand';
  const roundIn = stand ? Math.max(0, Number(opts.topRoundIn) || 0) : 0;
  // the Height the compositor multiplies body by (the pass's |depth|): every stand body value is over it
  const standH = stand ? Math.abs(Number(layer.depth) || 0) : 0;
  const hn = standH > 1e-9 ? standH : 1;
  const cutScale = standH / FACE_CUT_REF_HEIGHT_IN; // a face cut's depth over the Height it was drawn at (stand only, below)
  const smoothCells = opts.smoothIn > 0 && widthIn > 0 ? opts.smoothIn * Math.max(1, nx - 1) / widthIn : 0;
  const modelFields = { ...(stand ? { stand: true } : {}), ...(smoothCells > 0 ? { smoothCells } : {}) };
  const groups = collectLiveBrickGroups(editor, layer, opts.levels, opts.edges);
  // bricks speed review R1: this mask's key (`key`) is the text of THIS read of the drawing (no await between the two reads),
  // so a piece changed while the raster waits (a paint frame, a set's photo detail) never files this mask under its new
  // text. Its sets' detail is settled once preloadSetDetail below resolves (decoded or failed, both recorded first).
  const key = readMaskText(editor, layer, nx, nz, widthIn, heightIn, opts).text;
  // F35 item 15: the raised ACCENT lifts its Wall bricks (brick-accents.js, the same rule the 2D highlight shows), over the
  // WHOLE wall (its zone is measured on the wall's own extent). settings-overlap (Fred 2026-12-29, "un seul accent lift pour
  // tout"): by the board's ONE Accent lift, opts.accentLiftIn (inches, signed: editor-brick-tool.js accentLiftOf -- the same
  // value the frame's raised pieces stand above its plain ones); the accent's own levelIn is retired (MIGRATIONS
  // 'one-accent-lift' folded it in). sampleHeight floors the top at the ground.
  const lift = Number(opts.accentLiftIn) || 0;
  const accent = opts.accent;
  if (accent && accent.preset && accent.preset !== 'none' && lift) {
    const wall = groups.flatMap((g) => g.bricks.filter((b) => b.kind === 'wall'));
    for (const k of accentedBrickIndices(wall, accent, { seed: opts.accentSeed || 1 })) wall[k].heightOffset += lift;
  }
  // per-element accents on runs (advisor): each Frame BAND its own accent, the Brush accent on every stroke, each on
  // its own (row, piece) grid -- all by the one Accent lift
  const runAccent = (bricks, acc) => {
    if (!acc || !acc.preset || acc.preset === 'none' || !lift) return;
    for (const k of accentedRunIndices(bricks, acc, { seed: opts.accentSeed || 1 })) bricks[k].heightOffset += lift;
  };
  const all = groups.flatMap((g) => g.bricks);
  (opts.frameBandAccents || []).forEach((acc, i) => runAccent(all.filter((b) => b.kind === 'frame' && b.band === i), acc));
  if (opts.brushAccent) {
    const strokes = new Map();
    for (const b of all) if (b.kind === 'brush') { const k = b.owner || 'stroke'; if (!strokes.has(k)) strokes.set(k, []); strokes.get(k).push(b); }
    for (const bricks of strokes.values()) runAccent(bricks, opts.brushAccent);
  }
  // Fred 2026-10-11 (the Raised brush retired): each selected brick's own HEIGHT, a declared record re-matched to the bricks
  // of THIS lay (core/bricks/height-records.js: a tap's points, a box's region by centroid; the latest record wins)
  if (opts.heights && opts.heights.length) for (const [k, level] of heightLevelsFor(opts.heights, all)) all[k].heightOffset += level;
  if (!groups.length) return { body, fillet, isStamped, metrics: null, nx, nz, faces: {}, key, seedUsed: seedUsed(), ...modelFields, ...(flat ? { flatTop: { brickOf, count: 0 } } : {}) };

  seedPause();
  await Promise.all(groups.map((g) => preloadSetDetail(g.setId)));
  seedResume();

  const style = brickMaskStyle(opts); // F35 item 18 / WEAR GENERAL: the board's one Wear
  // brick-turned-units: how far below the tops a profiled top's floor sits -- its element's joint depth (its own, Recessed or
  // Flush: the depth is the floor either way), else the one joint depth, else Red brick's declared one
  const topFloorDepth = (kind) => {
    const look = opts.groutByKind ? opts.groutByKind[LOOK_KIND[kind] || kind] || opts.groutByKind.wall : null;
    const d = look && Number.isFinite(look.depthIn) ? look.depthIn : Number.isFinite(opts.groutDepthIn) ? opts.groutDepthIn : brickSetById(1).grout.depthIn;
    return Math.max(0, d);
  };
  let brickCount = 0;
  const faces = {};
  const built = groups.map((g) => {
    // brick frame redo (Fred 2026-12-26, "one kind, one height"): opts.uniform (brickSettings.uniformBricks) carves no
    // random chips -- the lay's own set resolution (resolvedSetFor) took the jitter and odd samples off already. Weathered,
    // a style that declares its own chips (profileScale.chipRate), keeps the set's: it is the user's own worn look.
    // owner 2026-12-28: the set in the board's shape version (library.js SET_SHAPES; absent / 1 = as declared)
    const declared = shapedSet(brickSetById(g.setId) || brickSetById(1), opts.setShapes || 1);
    const librarySet = opts.uniform && !(style && style.profileScale && style.profileScale.chipRate) ? uniformSet(declared) : declared;
    const ownSet = g.edgeIn === null ? librarySet
      : { ...librarySet, heightProfile: { ...(librarySet.heightProfile || {}), edgeRadiusIn: g.edgeIn } }; // EDGE TAPER
    // stand: the group's top shape is the rounding + wear, never its relief (the Height is the pass's depth)
    const set = stand ? standSet(styledSet(ownSet, style), roundIn, opts.wearIn) : styledSet(g.relief ? { ...ownSet, reliefIn: g.relief } : ownSet, style);
    for (const b of g.bricks) b.heightOffset += styleTopJitter(style, g.seed, b.id);
    // brick-turned-units: a profiled top falls to the JOINT FLOOR at its edges -- its element's joint depth below the brick
    // tops (stand: brickTopHeight's frame, the set's reliefIn = the tops; legacy: the ground, where a brick's top floors)
    // (a profile declaring a ridgeAngle -- library.js TOP_PROFILES turned -- slopes from its arris at half that angle instead:
    // its valleys reach x tan(angle / 2) below the arris, under the joint floor -- the joints beside it follow them, below)
    for (const b of g.bricks) {
      if (!b.top) continue;
      const ridge = stand && TOP_PROFILES[b.top.profile] && TOP_PROFILES[b.top.profile].ridgeAngle;
      const reach = Math.max(b.top.axis.a || 0, b.top.axis.b || 0);
      b.top.floorIn = !stand ? 0 : ridge ? set.reliefIn + (b.heightOffset || 0) - reach * Math.tan((ridgeAngleOf(b.top.angleDeg) * Math.PI) / 360)
        : set.reliefIn - topFloorDepth(b.kind);
    }
    // Fred 2026-10-08 (grey by height): each piece's FACE, every lift applied (Level, accents, style jitter) -- the SVG
    // download's one flat grey per brick reads it from here, the same level this mask carves (stand: the Height + its lifts)
    for (const b of g.bricks) faces[b.pieceKey] = stand ? standH + (b.heightOffset || 0) : brickFaceHeight(b, set);
    const cellSizeIn = Math.max(set.brickLengthIn || 1, set.brickHeightIn || 1) * 2;
    const base = brickCount;
    brickCount += g.bricks.length;
    return {
      set,
      index: buildSpatialIndex(g.bricks, cellSizeIn),
      result: { bricks: g.bricks, frameBricks: [], seed: g.seed },
      sampleDetailAt: detailCounted(styledDetail(sampleDetailAtFor(g.setId), style)),
      // Flat: brick object -> its number across ALL groups (the brickOf value)
      brickNo: flat ? new Map(g.bricks.map((b, n) => [b, base + n])) : null,
    };
  });

  // Fred 2026-10-11 (per-pattern defaults): the joint's depth + profile are PER ELEMENT (opts.groutByKind[kind] =
  // { depthIn, profile }, the Raised brush's the Brush's). A joint takes the DEEPEST recess among the elements whose bricks
  // it touches, and is flush only when every one of them is flush -- with one value for every element (any board saved
  // before) that is exactly the one-profile rule below. Without groutByKind (a caller from before): one profile, as ever.
  const byKind = opts.groutByKind || null;
  const recessOf = (look) => (look && look.profile === 'recessed' && look.depthIn > 0 ? look.depthIn : 0);
  const lookOf = (kind) => (byKind ? byKind[LOOK_KIND[kind] || kind] || byKind.wall : null);
  const jointDepthIn = byKind ? Math.max(0, ...Object.values(byKind).map(recessOf))
    : (opts.groutProfile === 'recessed' && opts.groutDepthIn > 0 ? opts.groutDepthIn : 0);
  const flush = byKind ? Object.values(byKind).some((l) => l && l.profile !== 'recessed') : opts.groutProfile !== 'recessed';
  const reach = opts.groutWidthIn > 0 ? opts.groutWidthIn : ((built[0].set.grout && built[0].set.grout.widthIn) || 0.034);
  const inAnyBrick = (px, py) => built.some((g) => g.index.query(px, py).some((c) => pointInPolygon(px, py, c.polygon)));
  const isJoint = (x, y) => inAnyBrick(x + reach, y) || inAnyBrick(x - reach, y) || inAnyBrick(x, y + reach) || inAnyBrick(x, y - reach);
  // per element: the looks of the elements whose bricks the 4 probes reach
  const touchedLooks = (x, y) => {
    const out = [];
    for (const [px, py] of [[x + reach, y], [x - reach, y], [x, y + reach], [x, y - reach]]) {
      for (const g of built) for (const c of g.index.query(px, py)) if (pointInPolygon(px, py, c.polygon)) out.push(lookOf(c.kind));
    }
    return out;
  };
  // a brick's face as a body value: normalised like the bricks' own (stand: the Height + its lifts, over the Height); a profiled
  // top's edge is its floor (a joint beside it fills no higher)
  const faceBody = (b, g) => (b.top ? (stand ? (standH + b.top.floorIn - g.set.reliefIn) / hn : 0)
    : stand ? (standH + (b.heightOffset || 0)) / hn : brickFaceHeight(b, g.set) / (g.set.reliefIn || 1));
  // Flush: the lowest face (as a body value, normalised like the bricks' own) among the bricks the 4 probes reach
  const flushBody = (x, y) => {
    let low = Infinity;
    for (const [px, py] of [[x + reach, y], [x - reach, y], [x, y + reach], [x, y - reach]]) {
      for (const g of built) {
        const b = g.index.query(px, py).find((c) => pointInPolygon(px, py, c.polygon));
        if (b) low = Math.min(low, faceBody(b, g));
      }
    }
    return low;
  };
  // 2026-10-11 (a motif's joinRaised): a joint point whose probes reach only joinRaised pieces -- two or more of them -- is
  // FILLED up to the lowest of their faces, so neighbouring raised cells read as one ridge (any other joint as before)
  const joinedBody = (x, y) => {
    const hit = new Set(); let low = Infinity;
    for (const [px, py] of [[x + reach, y], [x - reach, y], [x, y + reach], [x, y - reach]]) {
      for (const g of built) {
        const b = g.index.query(px, py).find((c) => pointInPolygon(px, py, c.polygon));
        if (!b) continue;
        if (!b.joinRaised) return null;
        hit.add(b); low = Math.min(low, faceBody(b, g));
      }
    }
    return hit.size >= 2 ? low : null;
  };
  // body is normalised by the depth the compositor multiplies it by (layer.depth), so the recess is
  // jointDepthIn DOWN for Raised and Carved alike
  const depthNorm = Number.isFinite(layer.depth) && Math.abs(layer.depth) > 1e-6 ? layer.depth : (built[0].set.reliefIn || 0.125);
  // a recessed joint's body: `recess` below the ground (legacy) / below the brick tops (stand: the Height - recess)
  const recessBody = (recess) => (stand ? (standH - recess) / hn : -recess / depthNorm);
  // brick-turned-units (stand): a joint beside a profiled top sinks to its floor when that is lower (the turned unit's deep
  // valleys run on through the joints between units); null when no probe reaches one
  const anyTop = stand && groups.some((g) => g.bricks.some((b) => b.top));
  const topFloorBody = (x, y) => {
    let low = null;
    for (const [px, py] of [[x + reach, y], [x - reach, y], [x, y + reach], [x, y - reach]]) {
      for (const g of built) {
        const b = g.index.query(px, py).find((c) => pointInPolygon(px, py, c.polygon));
        if (b && b.top) { const f = faceBody(b, g); low = low === null ? f : Math.min(low, f); }
      }
    }
    return low;
  };

  const iSpan = Math.max(1, nx - 1), jSpan = Math.max(1, nz - 1);
  // which points are this layer's bricks (betweenBricksOnly cuts the joints back to the gaps between bricks after the loop)
  const ownBrick = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    if (j > 0 && j % YIELD_EVERY_N_ROWS === 0) { seedPause(); await yieldToMain(); seedResume(); }
    const y = heightIn * (1 - j / jSpan);
    for (let i = 0; i < nx; i++) {
      const x = (i / iSpan) * widthIn;
      const k = j * nx + i;
      let inBrick = false;
      for (const g of built) {
        if (stand) {
          // every point inside a brick: the Height + its own inches from its top (the rounding + wear measured down from it)
          const b = g.index.query(x, y).find((c) => pointInPolygon(x, y, c.polygon));
          if (!b) continue;
          if (flat) brickOf[k] = g.brickNo.get(b);
          const raw = brickTopHeight(x, y, b, g.set, g.result.seed, g.sampleDetailAt);
          // settings-overlap (the advisor, applying Fred's "everything follows Height"): a quoin's face / edge cuts and an
          // ornament's ground are DEPTHS below the piece's flat face that follow the Height -- x Height / FACE_CUT_REF_HEIGHT_IN,
          // today's inches at the 0.125 in Height they were drawn at (their widths stay inches)
          const top = b.quoinLook || b.ornament ? faceTopIn(b, g.set) - g.set.reliefIn + cutScale * (raw - faceTopIn(b, g.set))
            : raw - (b.topFlat || b.top ? g.set.reliefIn : roundIn);
          body[k] = (standH + top) / hn;
          isStamped[k] = 1;
          inBrick = true;
          break;
        }
        if (flat) {
          // the SAME first-match order sampleHeight itself uses, so the brick found here is the one
          // whose profile sampleHeight returns
          const b = g.index.query(x, y).find((c) => pointInPolygon(x, y, c.polygon));
          if (!b) continue;
          brickOf[k] = g.brickNo.get(b);
          body[k] = sampleHeight(g.result, g.index, x, y, g.set, 0, g.sampleDetailAt) / (g.set.reliefIn || 1);
          isStamped[k] = 1;
          break;
        }
        const h = sampleHeight(g.result, g.index, x, y, g.set, 0, g.sampleDetailAt);
        if (h > 0) {
          body[k] = h / (g.set.reliefIn || 1);
          isStamped[k] = 1;
          break;
        }
      }
      if (isStamped[k]) ownBrick[k] = 1; // (only a brick point is stamped before the joint rules below)
      const joined = !isStamped[k] ? joinedBody(x, y) : null;
      if (joined !== null) {
        body[k] = joined;
        isStamped[k] = 1;
      } else if (byKind && !isStamped[k] && (jointDepthIn > 0 || flush)) {
        const looks = touchedLooks(x, y);
        const recess = looks.length ? Math.max(...looks.map(recessOf)) : 0;
        if (recess > 0) { body[k] = recessBody(recess); isStamped[k] = 1; }
        else if (looks.some((l) => l && l.profile !== 'recessed')) {
          const face = flushBody(x, y);
          if (face > 0 && face < Infinity) { body[k] = face; isStamped[k] = 1; }
        }
      } else if (!byKind && jointDepthIn > 0 && !isStamped[k] && isJoint(x, y)) {
        body[k] = recessBody(jointDepthIn);
        isStamped[k] = 1;
      } else if (!byKind && flush && !isStamped[k]) {
        const face = flushBody(x, y);
        if (face > 0 && face < Infinity) { body[k] = face; isStamped[k] = 1; }
      }
      if (anyTop && !inBrick) {
        const f = topFloorBody(x, y);
        if (f !== null && (!isStamped[k] || f < body[k])) { body[k] = f; isStamped[k] = 1; }
      }
    }
  }
  betweenBricksOnly(body, isStamped, ownBrick, neighbourBrickPolygons(editor, layer).map(parsePoints), { nx, nz, widthIn, heightIn, reach });
  // the JOINTS' height (the SVG download's grout grey): a recess sits jointDepthIn below the ground; a flush joint fills up
  // to the lowest face it touches -- the lowest face on the layer stands for them all (one flat grey per grout)
  const faceList = Object.values(faces);
  // (per element: the deepest recess stands for them all; none recessed = the lowest face)
  const jointIn = jointDepthIn > 0 ? (stand ? standH : 0) - jointDepthIn : (faceList.length ? Math.min(...faceList) : null);
  // jointCells (Flat tiles on a 'stand' board): the joint's reach in grid steps -- the compositor stands each joint point on
  // the planes of the tiles that near (core/engine/apply-stamp-layers.js flatBrickPlaneHeights `joints`)
  const jointCells = flat && stand && widthIn > 0 ? reach * Math.max(1, nx - 1) / widthIn : 0;
  return { body, fillet, isStamped, metrics: null, nx, nz, faces, jointIn, key, seedUsed: seedUsed(), ...modelFields, ...(flat ? { flatTop: { brickOf, count: brickCount } } : {}), ...(jointCells > 0 ? { jointCells } : {}) };
}
