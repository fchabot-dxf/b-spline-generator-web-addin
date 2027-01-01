/**
 * Quoin types (Fred 2026-12-28: "Use a quoin there" -- quoins are their own declared types, any frame corner slot takes
 * one). A slot names its type by ONE declared field (the arch head's springer: ARCH_SPECS.arch_head.springerQuoin); the
 * slot's code calls quoinBlock and never knows the shape.
 *
 * THE QUOIN SYSTEM (Fred 2026-12-28, the Corners picker; design: quoin-mock-evidence/PROPOSAL.md). A quoin is no longer part
 * of a frame preset: a brick frame lays its bands, and the Frame card's CORNERS picker (brickSettings.frameQuoin, read by the
 * engine as input.frame.quoin) says what stands at each corner. Quoins are PARAMETRIC: ONE declared parameter table
 * (QUOIN_PARAMS), read by one mechanism per geometry --
 *   corner stone   contour-bands.js (quoinLayOf -> blockIn) -> primitive-ribbon.js buildBlockJoint / buildCurveBlockJoint
 *   chain stones   contour-bands.js (quoinLayOf .chain) -> frame-blocks.js placeFrameBlocks (whole bricks of the run)
 *   look           height-profile.js quoinTopHeight (the face / edge cut DOWN from the stone's top: the clamp never eats it)
 *   relief         the RELIEF_LEVELS tag every motif piece carries (the board's relief rule reads it)
 * Every quoin, named or not, is a bundle of those parameters:
 *   QUOIN_TYPES    the named presets (the picker's tiles): { label, term, params } over QUOIN_DEFAULTS
 *   'custom'       the user's own bundle: frameQuoin = { type: 'custom', ...params }
 *   'generated'    a seeded draw (generateQuoin) that STORES its parameters: frameQuoin = { type: 'generated', seed, ...params }
 *                  -- a saved board never draws again
 * quoinRisks() lists the combinations that may break the owner's rules. DETECTION ONLY: a note under the picker, never a
 * clamp; Custom reaches every combination (the Generate button draws again until it has none: it hands out good results).
 *
 * The springer slot's API (the arch head): a type's stone standing on a straight vertical side (a jamb), in board inches --
 *   ctx = { xo, n, y1, Dw, Sw, J }
 *     xo  the side's outer edge (the band's outer line), n = +1 when the inside is +x, -1 when it is -x;
 *     y1  the block's top (y grows down), a joint below the course above it;
 *     Dw  the band's depth above the slot (the head: hood + rings), Sw the band's depth below it (the side course),
 *         each measured from xo to a joint past the rows' inner edge; J the joint.
 *   returns { polygon, clear, yFoot, look, relief }
 *     polygon  the stone (convex);
 *     clear    the board the wall keeps off: the stone and a joint round its inner faces, from a joint above its top
 *              (y1 - J) to its foot line;
 *     yFoot    the level line the course below it starts on (a joint below the stone);
 *     look / relief  the bundle's look (quoinLookOf; null = the set's own profile) and relief level, for the height rule.
 */
import { mulberry32 } from './rng.js';
import { ORNAMENT_MOTIFS, ORNAMENT_TILE_IDS, ORNAMENT_PROFILES, ORNAMENT_RELIEFS, ORNAMENT_AXIS_LABELS, ornamentProfileOf, ornamentReliefOf, ornamentSizeNote, ornamentIconSvg, innerCircleOf, isFillMotif } from './ornaments.js';

/** The parameters, in the Custom rows' order. `kind` picks the row (number / int: a stepper; enum: a segmented row, or an
 *  icon grid with `grid`); `custom: false` = not a Custom row (declared for saved boards only); `group` = the card's heading
 *  the row sits under (QUOIN_PARAM_GROUPS). Sizes are multiples of the frame's laid band STACK depth, so they follow the bands
 *  and the brick size.
 *  WHEN A ROW SHOWS (one filter, quoinRowShown -- corners-form-audit, Fred 2026-12-31 "settings dont change anything"): a row
 *  hides when it can do nothing here, detection only, never a clamp (the bundle keeps its value):
 *    - `shownWhen(q)` false: this bundle never reads it (Long side / Long along on a square stone, the chain rows with no
 *      stone per arm, Edge width on a Set / Square edge, the motif rows on another face);
 *    - no corner slot of this frame reads it (QUOIN_SLOTS `uses`, editor-brick-tool.js frameQuoinSlotsFor): an arch's
 *      springers and an all-around arch's corner / curve-end stones (the springer slot) take the look only -- Corner size,
 *      the shape, the chain and Stones at curve ends hide on a frame whose every corner stone is one;
 *    - `shownOn(board)` false: this frame has nothing for it (Stones at curve ends on a frame with no curve end). */
export const QUOIN_PARAMS = Object.freeze({
  // quoin-layout (Fred 2026-12-30, "add it as a slider"): `control: 'slider'` = the row is a slider + its value box, the value
  // shown with `suffix`; a named type may declare its own range (QUOIN_TYPES[id].ranges.size: Long & short 1-1.5)
  // `named: true` = the row shows under a NAMED type too (its own value rides on the pick: { type, size, curveEnds }); every
  // other row is Custom's only
  size: Object.freeze({ kind: 'number', group: 'shape', named: true, min: 1, max: 4, step: 0.25, control: 'slider', suffix: 'x', label: 'Corner size (x bands)', title: 'The corner stone: a multiple of the bands\' depth (1 = flush with the bands)' }),
  shape: Object.freeze({ kind: 'enum', group: 'shape', values: Object.freeze(['square', 'oblong']), labels: Object.freeze(['Square', 'Oblong']), label: 'Corner stone' }),
  longShare: Object.freeze({ kind: 'number', group: 'shape', min: 1.25, max: 2.5, step: 0.25, label: 'Long side (x short)', shownWhen: (q) => q.shape === 'oblong' }),
  longArm: Object.freeze({ kind: 'enum', group: 'shape', values: Object.freeze(['horizontal', 'vertical', 'alternate']), labels: Object.freeze(['Across', 'Up', 'Alternate']), label: 'Long along', shownWhen: (q) => q.shape === 'oblong' }),
  stones: Object.freeze({ kind: 'int', group: 'stones', min: 0, max: 4, step: 1, label: 'Stones per arm', title: 'Stones along each side after the corner stone' }),
  course: Object.freeze({ kind: 'number', group: 'stones', min: 0.5, max: 2, step: 0.25, label: 'Stone length (x bands)', title: 'Each stone\'s length along the side; snapped to the run\'s own joints (whole bricks)', shownWhen: (q) => q.stones > 0 }),
  alternation: Object.freeze({ kind: 'enum', group: 'stones', values: Object.freeze(['none', 'long_short']), labels: Object.freeze(['None', 'Long & short']), label: 'Alternation', shownWhen: (q) => q.stones > 0 }),
  ratio: Object.freeze({ kind: 'number', group: 'stones', min: 1.25, max: 3, step: 0.25, label: 'Long : short', shownWhen: (q) => q.stones > 0 && q.alternation === 'long_short' }),
  // Fred 2026-12-28 (q2, option B): ONE stone spans every band and the chain starts right after it. 'L' (the inner bands wrap
  // the stone with an L) is how every quoin board before the picker laid: MIGRATIONS 'quoin-picker' writes it, nothing else
  wrap: Object.freeze({ kind: 'enum', group: 'stones', values: Object.freeze(['none', 'L']), labels: Object.freeze(['One stone', 'L wrap']), label: 'Inner bands', custom: false }),
  // curve-end-stones (Fred 2026-12-30, on template_11: "a stone where the side flows into the curve"): a stone at every curve
  // end of the frame -- the all-around waist springer (stone-slabs.js planCurveEndStones: 1.2 x the arch keystone along the
  // band, the bands' full depth, fitted with a whole brick or one stone); the chain stops a joint before one. Absent = 'off'
  curveEnds: Object.freeze({ kind: 'enum', group: 'stones', named: true, values: Object.freeze(['off', 'on']), labels: Object.freeze(['Off', 'On']), label: 'Stones at curve ends',
    shownOn: (b) => b.curveEnds !== false, // corners-form-audit: a frame with no curve end (a rectangle) has nowhere to lay one
    title: 'A stone where a straight side flows into a curve' }),
  relief: Object.freeze({ kind: 'enum', group: 'surface', values: Object.freeze(['raised', 'flush', 'recessed']), labels: Object.freeze(['Raised', 'Flush', 'Recessed']), label: 'Relief' }),
  edge: Object.freeze({ kind: 'enum', group: 'surface', values: Object.freeze(['set', 'square', 'chamfer', 'bevel', 'round', 'vjoint']), labels: Object.freeze(['Set', 'Square', 'Chamfer', 'Bevel', 'Round', 'V']), label: 'Edge', title: 'Set = the brick set\'s own worn shoulder' }),
  edgeIn: Object.freeze({ kind: 'number', group: 'surface', min: 0.02, max: 0.12, step: 0.01, label: 'Edge width (in)', shownWhen: (q) => q.edge !== 'set' && q.edge !== 'square' }),
  // stone-fills (Fred 2026-12-31): + the OUTLINE faces, defined by the distance to the stone's edge (height-profile.js
  // STONE_FACES / stone-fills.js STONE_FACE_FIELDS) -- Stepped insets, Sunk panel (chamfered), Pulvinated (cushion), Boss
  face: Object.freeze({ kind: 'enum', group: 'surface', grid: true, values: Object.freeze(['plain', 'tooled', 'rock', 'pillow', 'diamond', 'motif', 'stepped', 'sunk_panel', 'pulvinated', 'boss']),
    labels: Object.freeze(['Plain', 'Tooled', 'Rock', 'Pillow', 'Diamond', 'Motif', 'Stepped', 'Sunk panel', 'Pulvinated', 'Boss']), label: 'Face' }),
  // ornamental tiles (Fred 2026-12-28): the face motif is an ORNAMENT_MOTIFS tile (core/bricks/ornaments.js) -- an icon grid
  // whose icons are generated from the motif's own field; its two style axes default to the motif's own (null)
  // `groupOf` (stone-fills, 2026-12-31): the icon grid's headings -- the motifs, then the Fills (ORNAMENT_MOTIFS fit 'clip')
  motif: Object.freeze({ kind: 'enum', group: 'surface', grid: true, values: ORNAMENT_TILE_IDS, labels: Object.freeze(ORNAMENT_TILE_IDS.map((id) => ORNAMENT_MOTIFS[id].label)),
    icon: (v, px) => ornamentIconSvg(v, px), groupOf: (v) => (isFillMotif(v) ? 'Fills' : 'Motifs'), label: 'Motif', shownWhen: (q) => q.face === 'motif' }),
  motifProfile: Object.freeze({ kind: 'enum', group: 'surface', values: ORNAMENT_PROFILES, labels: Object.freeze(ORNAMENT_PROFILES.map((v) => ORNAMENT_AXIS_LABELS.profile[v])),
    label: 'Motif profile', valueOf: (q) => ornamentProfileOf(q.motif, q.motifProfile),
    valuesOf: (q) => (ORNAMENT_MOTIFS[q.motif] && ORNAMENT_MOTIFS[q.motif].profiles) || ORNAMENT_PROFILES, shownWhen: (q) => q.face === 'motif' }),
  motifRelief: Object.freeze({ kind: 'enum', group: 'surface', values: ORNAMENT_RELIEFS, labels: Object.freeze(ORNAMENT_RELIEFS.map((v) => ORNAMENT_AXIS_LABELS.relief[v])),
    label: 'Motif relief', valueOf: (q) => ornamentReliefOf(q.motif, q.motifRelief), shownWhen: (q) => q.face === 'motif' }),
  // stone-fills (Fred 2026-12-31): a FILL motif's two shared values -- its scale (every lateral length x it, 1 = the sheet's
  // cell; "the ones that are not very pretty, we could just reduce their scale") and its border (in: the plain margin inside
  // the edge, 0 = the fill runs to the edge; null = the auto drafted margin). No tool limit, no clamp: the slider's range is
  // a range, a typed value is laid as typed
  motifScale: Object.freeze({ kind: 'number', group: 'surface', min: 0.25, max: 2, step: 0.05, control: 'slider', suffix: 'x', label: 'Fill scale',
    title: 'The fill\'s pattern size (1 = as drawn)', placeholder: '1', shownWhen: (q) => q.face === 'motif' && isFillMotif(q.motif) }),
  motifBorder: Object.freeze({ kind: 'number', group: 'surface', min: 0, max: 0.2, step: 0.005, control: 'slider', suffix: 'in', label: 'Fill border',
    title: 'The plain margin between the edge and the fill (0 = to the edge; empty = auto)', placeholder: 'auto', shownWhen: (q) => q.face === 'motif' && isFillMotif(q.motif) }),
});
/** The Corners card's headings (QUOIN_PARAMS `group`), card order: the stone's shape, the stones along each side, its surface. */
export const QUOIN_PARAM_GROUPS = Object.freeze({
  shape: Object.freeze({ label: 'Shape' }),
  stones: Object.freeze({ label: 'Stones' }),
  surface: Object.freeze({ label: 'Surface' }),
});
/** Whether parameter `key`'s row shows for bundle `q` on `board` = what the frame's corners are (editor-brick-tool.js
 *  frameQuoinBoardFor: { slots -- the QUOIN_SLOTS ids its corners stand --, curveEnds -- whether it has a curve end }; null =
 *  not known, no frame read yet: every row the bundle reads). The rule is QUOIN_PARAMS' header's: the bundle reads it
 *  (`shownWhen`), a slot of this frame reads it (QUOIN_SLOTS `uses`) and the frame has something for it (`shownOn`).
 *  Detection only: a hidden row keeps its value. */
export function quoinRowShown(key, q, board = null) {
  const d = QUOIN_PARAMS[key];
  if (!d || !q) return false;
  if (d.shownWhen && !d.shownWhen(q)) return false;
  if (!board) return true;
  if (Array.isArray(board.slots) && !board.slots.some((id) => QUOIN_SLOTS[id] && (!QUOIN_SLOTS[id].uses || QUOIN_SLOTS[id].uses.includes(key)))) return false;
  return !d.shownOn || d.shownOn(board);
}
/** Absent parameter = this. `size` absent from a type = the SLOT's own default (QUOIN_SLOTS sizeDefault). */
export const QUOIN_DEFAULTS = Object.freeze({
  size: 1.25, shape: 'square', longShare: 1.5, longArm: 'horizontal', stones: 0, course: 1, alternation: 'none', ratio: 2,
  wrap: 'none', curveEnds: 'off', relief: 'flush', edge: 'set', edgeIn: 0.04, face: 'plain', motif: 'bold_rosette', motifProfile: null, motifRelief: null,
  motifScale: null, motifBorder: null, // stone-fills: null = 1 and the auto border
});
/** How every quoin board laid before the Corners picker wrapped its inner bands (MIGRATIONS 'quoin-picker' writes it). */
export const QUOIN_LEGACY_WRAP = 'L';

/** The named presets, picker order (None first). `params` over QUOIN_DEFAULTS; null = None (the mitre). The `block` of the
 *  arch-head helper's 'plain' is kept: the springer's stone (quoinBlock below). */
const plainBlock = ({ xo, n, y1, Dw, J }) => {
  const w = Dw - J, y2 = y1 + w, yFoot = y2 + J;
  return {
    polygon: [{ x: xo, y: y1 }, { x: xo + n * w, y: y1 }, { x: xo + n * w, y: y2 }, { x: xo, y: y2 }],
    clear: [{ x: xo - n * Dw, y: y1 - J }, { x: xo + n * Dw, y: y1 - J }, { x: xo + n * Dw, y: yFoot }, { x: xo - n * Dw, y: yFoot }],
    yFoot,
  };
};
export const QUOIN_TYPES = Object.freeze({
  none: Object.freeze({ label: 'None', term: 'mitred corner', params: null }),
  // plain: one square block, the band stack's full depth each way -- no sloped face; the arch head's springer is this stone
  plain: Object.freeze({ label: 'Plain', term: 'plain block quoin', params: Object.freeze({}), block: plainBlock }),
  long_short: Object.freeze({ label: 'Long & short', term: 'long-and-short work (alternating quoins)',
    // size: Fred 2026-12-30 "just a bit smaller than medium" (was 2; quoin-layout), its slider 1-1.5 ("from 1 to 1.5x")
    // shortDepth: Fred 2026-12-30 ("short is band width"): a short stone is the band stack's depth exactly, a long one the
    // corner size (the slider) -- at 1 the two are flush; `ratio` is then not read (Custom keeps it: no shortDepth there)
    params: Object.freeze({ size: 1.5, stones: 3, course: 0.75, alternation: 'long_short', ratio: 2, shortDepth: Object.freeze({ ref: 'band', scale: 1 }), relief: 'raised', edge: 'square' }),
    ranges: Object.freeze({ size: Object.freeze({ min: 1, max: 1.5, step: 0.05 }) }) }),
  raised: Object.freeze({ label: 'Raised', term: 'proud / projecting quoin', params: Object.freeze({ size: 1.75, relief: 'raised', edge: 'chamfer', edgeIn: 0.05 }) }),
  rusticated: Object.freeze({ label: 'Rusticated', term: 'V-jointed rustication (channelled quoins)',
    params: Object.freeze({ size: 1.5, stones: 2, course: 1, relief: 'raised', edge: 'vjoint', edgeIn: 0.07, face: 'tooled' }) }),
  bevelled: Object.freeze({ label: 'Bevelled', term: 'bevelled / diamond-point quoin', params: Object.freeze({ size: 1.75, relief: 'raised', face: 'diamond', edge: 'square' }) }),
  cushion: Object.freeze({ label: 'Cushion', term: 'cushioned (pulvinated) rustication, rounded arris', params: Object.freeze({ size: 1.75, relief: 'raised', edge: 'round', edgeIn: 0.08, face: 'pillow' }) }),
  // Rosette = the Bold rosette (ornament-mock-evidence NOTES.md: rounded, clean from 0.625 in -- every corner the presets lay)
  rosette: Object.freeze({ label: 'Rosette', term: 'rosette corner block (ornament)', params: Object.freeze({ size: 1.75, face: 'motif', motif: 'bold_rosette', edge: 'square' }) }),
});
/** The picker's two non-preset tiles (brickSettings.frameQuoin.type). */
export const QUOIN_CUSTOM = 'custom', QUOIN_GENERATED = 'generated';

/** Where a quoin stands. Each reads the SAME bundle; `uses` = the parameters that slot reads (absent = every one).
 *  frame_corner: every convex corner of a brick frame's band stack that takes a stone -- the Corners row shows only on a
 *    frame with at least one (the engine's own count: contour-bands.js frameCornerEffect, every band 'block').
 *  springer: the arch head's springers follow the Corners pick's LOOK (Fred 2026-12-28, one setting): the stone stays the
 *    head's full depth (the plain block), its edge / face / relief the pick's. None = the spec's own type. The all-around
 *    frames' corner stones stand this slot too (arch-surround.js SURROUND_MODES corners, slotQuoinOf): square, the band's
 *    full depth, the pick's look (Fred 2026-12-29: "Square, full band").
 *  wall_edge / block: declared, NOT BUILT (a wall zone's vertical edge: the chain only; the mid-course blocks: the look). */
export const QUOIN_SLOTS = Object.freeze({
  frame_corner: Object.freeze({ label: 'Frame corners', sizeDefault: 1.25, built: true }),
  springer: Object.freeze({ label: 'Arch springers', sizeDefault: 1, built: true, uses: Object.freeze(['edge', 'edgeIn', 'relief', 'face', 'motif', 'motifProfile', 'motifRelief', 'motifScale', 'motifBorder']) }),
  wall_edge: Object.freeze({ label: 'Wall edge', built: false, uses: Object.freeze(['stones', 'course', 'alternation', 'ratio', 'edge', 'edgeIn', 'relief', 'face']) }),
  block: Object.freeze({ label: 'Mid-course blocks', built: false, uses: Object.freeze(['edge', 'edgeIn', 'relief', 'face', 'motif']) }),
});

/** The bundle a SLOT stands for a pick: the slot's own size (sizeDefault, x the band it stands in) and only the parameters it
 *  reads (`uses`) from the pick, the rest QUOIN_DEFAULTS (square, no chain, one stone). null = None. All-around frames (Fred
 *  2026-12-29): an arch's bottom corner stones are the springer slot's -- the band's full depth, the pick's look and relief. */
export function slotQuoinOf(slotId, pick) {
  const slot = QUOIN_SLOTS[slotId], q = quoinParamsOf(pick);
  if (!q || !slot || !slot.uses) return q;
  const out = { ...QUOIN_DEFAULTS, type: q.type, size: slot.sizeDefault };
  for (const k of slot.uses) out[k] = q[k];
  return out;
}

/** The Generate button's draw ranges -- narrower than Custom's (QUOIN_PARAMS). A draw, not a rule: Custom reaches everything.
 *  A value listed twice is drawn twice as often. */
export const QUOIN_GENERATE = Object.freeze({
  size: Object.freeze([1.25, 1.5, 1.75, 2, 2.5]), shape: Object.freeze(['square', 'square', 'oblong']), longShare: Object.freeze([1.5, 2]),
  longArm: Object.freeze(['horizontal', 'vertical', 'alternate']), stones: Object.freeze([0, 0, 1, 2, 3]), course: Object.freeze([0.75, 1, 1.25]),
  alternation: Object.freeze(['none', 'long_short']), ratio: Object.freeze([1.5, 2]),
  edge: Object.freeze(['square', 'chamfer', 'bevel', 'round', 'vjoint']), edgeIn: Object.freeze([0.04, 0.06, 0.08]), relief: Object.freeze(['raised', 'raised', 'flush']),
  face: Object.freeze(['plain', 'plain', 'tooled', 'rock', 'pillow', 'diamond', 'motif']),
  motif: Object.freeze(ORNAMENT_TILE_IDS.filter((id) => ORNAMENT_MOTIFS[id].group === 'bold')), // the motifs that carve clean on any corner
});

/** The full parameter bundle a pick resolves to, or null (None: the mitre; an unknown type lays as None). `pick` = a
 *  QUOIN_TYPES id, or { type, ...params } (a named type with its own values -- e.g. its size -- custom, generated). */
export function quoinParamsOf(pick) {
  if (pick == null) return null;
  const p = typeof pick === 'string' ? { type: pick } : pick;
  if (!p || typeof p !== 'object' || !p.type || p.type === 'none') return null;
  const named = QUOIN_TYPES[p.type];
  if (!named && p.type !== QUOIN_CUSTOM && p.type !== QUOIN_GENERATED) return null;
  const own = {};
  for (const k of Object.keys(QUOIN_DEFAULTS)) if (p[k] !== undefined) own[k] = p[k];
  return { ...QUOIN_DEFAULTS, ...(named && named.params ? named.params : {}), ...own, type: p.type }; // the type rides along: a bundle
}                                                                                // resolves to itself (quoinBlock, the springer)
/** The picker tile a pick shows: 'none', a QUOIN_TYPES id, 'custom' or 'generated'. */
export function quoinPickId(pick) {
  const t = typeof pick === 'string' ? pick : pick && typeof pick === 'object' ? pick.type : null;
  return t && (QUOIN_TYPES[t] || t === QUOIN_CUSTOM || t === QUOIN_GENERATED) ? t : 'none';
}

/** A seeded draw over QUOIN_GENERATE: same seed = same quoin. Stores every parameter (a saved board never draws again). */
export function generateQuoin(seed) {
  const s = Math.floor(Number(seed)) >>> 0;
  const rng = mulberry32(s ^ 0x51a0c0de);
  const q = { type: QUOIN_GENERATED, seed: s };
  for (const k of Object.keys(QUOIN_GENERATE)) q[k] = QUOIN_GENERATE[k][Math.floor(rng() * QUOIN_GENERATE[k].length)];
  if (q.alternation === 'long_short' && q.stones === 0) q.stones = 3; // alternation needs stones to show (the draw's own coherence)
  return q;
}
/** The Generate button: draws from `seed` on (seed, seed + 1, ...) until a draw has no risk note on this frame (quoinRisks,
 *  ctx), at most `tries` draws; none clean = the draw with the fewest notes. Same seed + ctx = same quoin. `ctx.slot` (a
 *  QUOIN_SLOTS id: a frame whose every corner stone is that slot's, e.g. an arch's springers) = each draw judged as the stone
 *  that slot lays from it (slotQuoinOf, against ctx.stoneIn), as frameQuoinRisksFor notes it. */
export function generateGoodQuoin(seed, ctx, tries = 64) {
  let best = null, bestN = Infinity;
  for (let k = 0; k < tries; k++) {
    const q = generateQuoin((Math.floor(Number(seed)) >>> 0) + k);
    const n = quoinRisks(ctx && ctx.slot ? slotQuoinOf(ctx.slot, q) : quoinParamsOf(q), ctx).length;
    if (n === 0) return q;
    if (n < bestN) { best = q; bestN = n; }
  }
  return best;
}

/** The look a quoin piece carries (height-profile.js quoinTopHeight); null = the set's own profile (a plain / legacy quoin). */
export function quoinLookOf(q) {
  if (!q || (q.edge === 'set' && q.face === 'plain')) return null;
  // a motif face's style overrides ride along only when set (absent = the motif's own: ornaments.js)
  const style = q.face === 'motif' ? { ...(q.motifProfile ? { motifProfile: q.motifProfile } : {}), ...(q.motifRelief ? { motifRelief: q.motifRelief } : {}),
    // stone-fills: a fill's scale / border, only when set (absent = 1 and the auto border)
    ...(q.motifScale > 0 ? { motifScale: q.motifScale } : {}), ...(q.motifBorder != null && q.motifBorder >= 0 ? { motifBorder: q.motifBorder } : {}) } : {};
  return { edge: q.edge === 'set' ? 'square' : q.edge, edgeIn: q.edgeIn, face: q.face, motif: q.motif, ...style };
}

/** A long & short chain's SHORT stone depth (in): a type's declared `shortDepth` ({ ref, scale }: QUOIN_DEPTH_REFS[ref] x
 *  scale; Long & short: the band stack, Fred 2026-12-30), else the corner stone `s` / `ratio` (Custom, Generated). */
const QUOIN_DEPTH_REFS = Object.freeze({ band: (s, stack) => stack, corner: (s) => s });
export function quoinShortDepthOf(q, s, stack) {
  const d = q && q.shortDepth, ref = d && QUOIN_DEPTH_REFS[d.ref];
  return ref ? ref(s, stack) * (d.scale > 0 ? d.scale : 1) : s / q.ratio;
}

/** What contour-bands.js reads (opts.quoin): the corner stone's sides (an oblong's; null = square, `size` x the stack), the
 *  chain stones per arm ({ alongIn, depthIn } from the corner out), the look, the relief. `unitIn` = the stone a sizeless
 *  bundle stands (a saved board's 1.1 in White rocks unit). */
export function quoinLayOf(q, stackDepth, unitIn = 0) {
  if (!q) return null;
  const s = q.size > 0 ? q.size * stackDepth : unitIn;
  const corner = q.shape === 'oblong' ? { long: s * q.longShare, short: s, longArm: q.longArm } : null;
  const chain = [];
  for (let k = 0; k < (q.stones | 0); k++) {
    // long & short: short first after the corner stone, then long
    const depth = q.alternation === 'long_short' && k % 2 === 0 ? quoinShortDepthOf(q, s, stackDepth) : s;
    chain.push({ alongIn: q.course * stackDepth, depthIn: Math.max(depth, 0) });
  }
  return { corner, chain, look: quoinLookOf(q), relief: q.relief, ...(q.curveEnds === 'on' ? { curveEnds: true } : {}) }; // (off: the bundle as before)
}

/** The bands a frame lays with a quoin picked: the corner stone `size` x the stack (contour-bands.js quoinScale; a sizeless
 *  bundle: the 1.1 in unit). wrap 'none' (option B): only the outer band lays the stone -- one stone across every band, the
 *  inner bands cut square against it (contour-bands.js cutUnderQuoins); wrap 'L': every band's corner a block (the inner
 *  bands wrap it with an L, as before the picker). None = the bands untouched. A NEW array. */
export function bandsWithQuoin(bands, q) {
  if (!q || !bands) return bands;
  return bands.map((b, i) => (q.wrap !== QUOIN_LEGACY_WRAP && i > 0 ? { ...b } : { ...b, cornerStyle: 'block', ...(q.size > 0 ? { quoinScale: q.size } : {}) }));
}

/** The combinations that MAY break the owner's rules, declared once: { id, note, test(q, c) } with c = { s (the corner
 *  stone, in; 0 = not known), stack, joint, ballIn, course (a chain stone's length, in), cornersLaid (the corner stones the
 *  frame's own bands lay for this bundle; undefined = not counted) }. `note` may be (q, c) => text (the motif's own). */
/** The face a motif gets on the corner stone: the stone inside its edge treatment (height-profile.js quoinTopHeight). */
const motifFaceIn = (q, c) => c.s - 2 * (q.edge === 'chamfer' || q.edge === 'bevel' || q.edge === 'round' || q.edge === 'vjoint' ? (q.edgeIn > 0 ? q.edgeIn : 0.04) : 0);
const motifNote = (q, c) => ornamentSizeNote(q.motif, motifFaceIn(q, c), { profile: q.motifProfile, relief: q.motifRelief, what: 'corner' });
export const QUOIN_RISKS = Object.freeze([
  Object.freeze({ id: 'shortShallow', note: 'Short stones are shallower than the bands: the inner band is cut into an L.', test: (q, c) => q.stones > 0 && q.alternation === 'long_short' && quoinShortDepthOf(q, c.s, c.stack) < c.stack - 1e-9 }),
  Object.freeze({ id: 'shortGrain', note: 'Stones under about 0.15 in long: short grain.', test: (q, c) => q.stones > 0 && c.course < 2 * c.joint + 0.12 }),
  // (corners-form-audit: read only when the stone is known -- an arch's springer stone does not follow `size`; at c.s 0 the
  // note fired on every arch frame, 2026-12-31)
  Object.freeze({ id: 'edgeWide', note: 'The edge is wider than the stone: no flat face is left.', test: (q, c) => c.s > 0 && q.edge !== 'set' && q.edge !== 'square' && 2 * q.edgeIn > 0.6 * Math.min(c.s, q.stones > 0 ? c.course : c.s) }),
  Object.freeze({ id: 'vjointBall', note: 'V-joint near the 1/16 in ball: the V cuts round-bottomed.', test: (q, c) => q.edge === 'vjoint' && q.edgeIn < 2 * c.ballIn }),
  // ornamental tiles: the motif's MEASURED minimum (ornaments.js minIn, the 1/16 in ball check), e.g. Fleur cross 1 in
  Object.freeze({ id: 'motifSmall', note: motifNote, test: (q, c) => q.face === 'motif' && !!motifNote(q, c) }),
  Object.freeze({ id: 'recessedV', note: 'Recessed with a V-joint: the V sits below the band and reads as a hole.', test: (q) => q.relief === 'recessed' && q.edge === 'vjoint' }),
  Object.freeze({ id: 'oblongLong', note: 'An oblong side over 3 in: a short side takes the mitre there.', test: (q, c) => q.shape === 'oblong' && q.longShare * c.s > 3 }),
  // corners-form-audit (Fred 2026-12-31): a stone longer than the frame's sides lays nowhere (primitive-ribbon.js
  // buildBlockJoint: a side shorter than the stone and a joint takes the mitre) -- then every row reads as doing nothing
  Object.freeze({ id: 'noRoom', note: 'No corner of this frame has room for this stone (its sides are shorter): the corners stay mitred. A smaller size, or Square, lays it.', test: (q, c) => c.cornersLaid === 0 }),
]);
/** The stone a frame LAYS, read off its laid quoin pieces' outlines (the smallest one's inscribed circle, across: a square
 *  stone's side) -- for the slot whose stone does not follow `size` (QUOIN_SLOTS.springer: the arch's full depth). 0 = none. */
export function laidQuoinStoneIn(polygons) {
  let least = Infinity;
  for (const P of polygons || []) if (P && P.length >= 3) { const r = innerCircleOf(P).r; if (r > 0) least = Math.min(least, 2 * r); }
  return Number.isFinite(least) ? least : 0;
}
/** The 1/16 in ball's radius (the finishing bit the risks are read against). */
export const QUOIN_BALL_IN = 1 / 32;
/** DETECTION ONLY: the notes for bundle `q` on a frame (ctx = { stackDepth, joint, ballIn?, unitIn?, stoneIn?, cornersLaid? }).
 *  `stoneIn` = the stone the frame lays when it does not follow `size` (an arch's springer slot: laidQuoinStoneIn); absent
 *  = size x the stack. Never a clamp. */
export function quoinRisks(q, ctx) {
  if (!q || !ctx) return [];
  const stack = Number(ctx.stackDepth) || 0;
  const s = ctx.stoneIn !== undefined ? (Number(ctx.stoneIn) || 0) : q.size > 0 ? q.size * stack : (ctx.unitIn || 0);
  const c = { s, stack, joint: Number(ctx.joint) || 0, ballIn: ctx.ballIn ?? QUOIN_BALL_IN, course: (q.course || 0) * stack,
    ...(Number.isFinite(ctx.cornersLaid) ? { cornersLaid: ctx.cornersLaid } : {}) };
  return QUOIN_RISKS.filter((r) => r.test(q, c)).map((r) => (typeof r.note === 'function' ? r.note(q, c) : r.note));
}

/** The springer's pick: the Corners pick's bundle (its look and relief, QUOIN_SLOTS.springer.uses) when the board has one,
 *  else the spec's own declared type (frame-arch-head: ARCH_SPECS.arch_head.springerQuoin). */
export function springerQuoinOf(specType, frameQuoin) {
  return frameQuoin && typeof frameQuoin === 'object' ? frameQuoin : specType;
}

/**
 * The stone for a SPRINGER slot standing on a straight vertical side (the header's ctx). `type` = a QUOIN_TYPES id or a
 * bundle (quoinParamsOf). The stone is the plain block, the head's full depth (the springer slot reads the look only:
 * QUOIN_SLOTS.springer.uses); the bundle's look and relief ride on the result. Throws on an undeclared type.
 */
export function quoinBlock(type, ctx) {
  const q = typeof type === 'string' ? (QUOIN_TYPES[type] && QUOIN_TYPES[type].params ? quoinParamsOf(type) : null) : quoinParamsOf(type);
  if (!q) throw new Error(`quoin-types: no quoin type '${typeof type === 'string' ? type : type && type.type}'`);
  const look = quoinLookOf(q);
  return { ...plainBlock(ctx), look, relief: q.relief };
}
