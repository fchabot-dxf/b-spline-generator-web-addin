/**
 * core/bricks/ornament-families.js -- PORTABLE (see rng.js). ORNAMENT FAMILIES (Fred 2026-12-31, the approved mockup
 * .evidence/ornament-families/approved-mockup.png: "decide the ornament by types of stones ... 3 lines"): the frame's pieces
 * fall in three families, each with ONE motif / fill pick (brickSettings.frameOrnaments[key], editor-brick-tool.js
 * frameOrnamentsOf -> input.frame.ornaments):
 *   blocks -- the block stones: corner stones (quoins) and their chain, springers, sill blocks, a user's mid-course block,
 *             a curve-end stone (the straight one of a mitred pair)
 *   curve  -- the curve stones: the keystone, the arch's stone voussoirs, the curve one of a mitred curve-end pair
 *   bands  -- every brick piece of the frame: the bands' pieces (their accents among them) and the arch's courses
 * ONE table of roles (ORNAMENT_ROLES: a piece's role -> its family, its words in the hint) read by ONE resolver
 * (ornamentRoleOf: a piece's role from the engine's own tags, never from its looks), applied ONCE after the lay
 * (applyOrnamentFamilies, engine.js) and counted in the sidebar from the same table (main/brick-panel.js). The families'
 * words live with the Frame labels (core/frame-labels.js UI_LABELS: each entry names its key).
 * A pick: absent = the piece as laid (a stone's Corners face; a band's preset motif -- "From preset", Fred: presets are
 * layout only, the pick is his override); a motif or a fill id (ornaments.js ORNAMENT_MOTIFS) = that motif on every piece of
 * the family; 'none' on Bands = no motif on any band piece. A fill's Fill scale / Fill border ride on the pick (`scale`,
 * `border`: absent = 1 and the auto border), as the stone-fills rows did on the Corners pick.
 */
import { ORNAMENT_MOTIFS, isFillMotif, ornamentFits } from './ornaments.js';

/** The pick that leaves a band piece's motif to its preset (Bands only; absent = this). */
export const ORNAMENT_FROM_PRESET = 'preset';
/** The pick that lays no motif (on Bands it takes the preset's off too). */
export const ORNAMENT_NONE = 'none';

/**
 * THE FAMILIES, in line order. key = brickSettings.frameOrnaments' key; labelKey / hintKey = core/frame-labels.js UI_LABELS;
 * kinds = the ORNAMENT_MOTIFS kinds its picker offers (a stone: tiles and the fills; a band piece: the strips too);
 * fromPreset = absent reads "From preset" (the preset's own motifs) and the picker offers it.
 */
export const ORNAMENT_FAMILIES = Object.freeze([
  Object.freeze({ key: 'blocks', labelKey: 'ornamentBlocks', kinds: Object.freeze(['tile']), stone: true }),
  Object.freeze({ key: 'curve', labelKey: 'ornamentCurve', kinds: Object.freeze(['tile']), stone: true }),
  Object.freeze({ key: 'bands', labelKey: 'ornamentBands', kinds: Object.freeze(['tile', 'strip']), stone: false, fromPreset: true }),
]);
export const ORNAMENT_FAMILY = Object.freeze(Object.fromEntries(ORNAMENT_FAMILIES.map((f) => [f.key, f])));

/**
 * THE ROLES: every piece the frame lays (bands + arch) -> its family and its words in the line's hint (UI_LABELS key).
 * `parts`: the arch pieces' `part` tags (arch-surround.js) that are this role. Order = the hint's order.
 */
export const ORNAMENT_ROLES = Object.freeze({
  cornerStone: Object.freeze({ family: 'blocks', wordKey: 'ornamentRoleCorner', parts: Object.freeze(['cornerStone']) }), // a Corners pick's corner stone (contour-bands quoinPart 'stone'); an all-around arch's
  chainStone: Object.freeze({ family: 'blocks', wordKey: 'ornamentRoleChain' }), // a Corners pick's chain stones up the arms (frame-blocks.js quoinChain)
  springer: Object.freeze({ family: 'blocks', wordKey: 'ornamentRoleSpringer', parts: Object.freeze(['springer']) }),
  sillBlock: Object.freeze({ family: 'blocks', wordKey: 'ornamentRoleSill', parts: Object.freeze(['sillBlock']) }), // the arch's, and a portal's Sills (frameBlock 'sill-*')
  frameBlock: Object.freeze({ family: 'blocks', wordKey: 'ornamentRoleBlock' }), // a user's mid-course block (the editor's Blocks tool)
  curveEndStone: Object.freeze({ family: 'blocks', wordKey: 'ornamentRoleCurveEnd' }), // one stone over a curve end (Stones at curve ends): a springer's place
  curveEndStraight: Object.freeze({ family: 'blocks', wordKey: 'ornamentRoleCurveEnd' }), // a mitred pair's straight stone (mitreStone 'straight')
  keystone: Object.freeze({ family: 'curve', wordKey: 'ornamentRoleKeystone', parts: Object.freeze(['keystone']) }),
  voussoirStone: Object.freeze({ family: 'curve', wordKey: 'ornamentRoleArchStone', parts: Object.freeze(['voussoirStone']) }), // an Alternating arch's stone voussoirs
  curveEndCurve: Object.freeze({ family: 'curve', wordKey: 'ornamentRoleCurveEnd' }), // a mitred pair's curve stone (mitreStone 'curve')
  bandPiece: Object.freeze({ family: 'bands', wordKey: 'ornamentRoleBand' }), // a band's brick (its accents and motif pieces among them)
  cornerWrap: Object.freeze({ family: 'bands', wordKey: 'ornamentRoleBand' }), // an inner band's L round a corner stone (quoinPart 'wrap'): a band brick
  // the arch's brick courses: hood, rings (a rung row's role: ring / band / bead), the side course, brick voussoirs and steps
  archCourse: Object.freeze({ family: 'bands', wordKey: 'ornamentRoleArchCourse', parts: Object.freeze(['hood', 'ring', 'band', 'bead', 'side', 'voussoirLong', 'voussoirShort', 'step']) }),
});
const ROLE_OF_PART = Object.freeze(Object.fromEntries(Object.entries(ORNAMENT_ROLES).flatMap(([role, r]) => (r.parts || []).map((p) => [p, role]))));

/** The role of one laid frame / arch piece, from the engine's own tags (most specific first); null = a piece no family
 *  covers (an undeclared arch part: the table test lists every part the engine lays). */
export function ornamentRoleOf(b) {
  if (!b) return null;
  if (b.mitreStone === 'straight') return 'curveEndStraight'; // (curve-end-wider: a mitred curve-end pair)
  if (b.mitreStone === 'curve') return 'curveEndCurve';
  if (b.curveEnd) return 'curveEndStone';
  if (b.part) return ROLE_OF_PART[b.part] || null;
  if (b.quoinChain) return 'chainStone';
  if (b.frameBlock != null) return String(b.frameBlock).startsWith('sill-') ? 'sillBlock' : 'frameBlock';
  if (b.quoinPart === 'stone') return 'cornerStone';
  if (b.quoinPart === 'wrap') return 'cornerWrap';
  return 'bandPiece';
}
/** The family key of a piece (ORNAMENT_ROLES), or null. */
export const ornamentFamilyOf = (b) => { const r = ornamentRoleOf(b); return r ? ORNAMENT_ROLES[r].family : null; };

/** The motifs family `key`'s picker offers, in ORNAMENT_MOTIFS order: its kinds (the fills are tiles). */
export const ornamentFamilyMotifs = (key) => {
  const f = ORNAMENT_FAMILY[key];
  return f ? Object.keys(ORNAMENT_MOTIFS).filter((id) => f.kinds.includes(ORNAMENT_MOTIFS[id].kind)) : [];
};

/** A family's pick as stored ({ motif, scale?, border? } | absent), normalised: { motif, scale, border } or null (absent:
 *  as laid). An unknown motif id (a motif retired since) reads as absent. */
export function ornamentPickOf(picks, key) {
  const p = picks && picks[key];
  if (!p || typeof p !== 'object' || !p.motif) return null;
  if (p.motif === ORNAMENT_FROM_PRESET) return null;
  if (p.motif !== ORNAMENT_NONE && !ORNAMENT_MOTIFS[p.motif]) return null;
  const scale = Number(p.scale) > 0 ? Number(p.scale) : null;
  const border = p.border != null && Number.isFinite(Number(p.border)) && Number(p.border) >= 0 ? Number(p.border) : null;
  return { motif: p.motif, scale, border };
}

/** The Fill scale / Fill border rows (shown for a fill pick only): the stone-fills rows' ranges, per family now. */
export const ORNAMENT_FILL_PARAMS = Object.freeze({
  scale: Object.freeze({ min: 0.25, max: 2, step: 0.05, suffix: 'x', labelKey: 'fillScale', titleKey: 'fillScaleTitle', placeholder: '1' }),
  border: Object.freeze({ min: 0, max: 0.2, step: 0.005, suffix: 'in', labelKey: 'fillBorder', titleKey: 'fillBorderTitle', placeholder: 'auto' }),
});

/** Pure: the laid pieces' roles counted ({ role: n }) and per family ({ key: n }). */
export function ornamentRoleCounts(pieces) {
  const roles = {}, families = {};
  for (const b of pieces || []) {
    const r = ornamentRoleOf(b);
    if (!r) continue;
    roles[r] = (roles[r] || 0) + 1;
    const f = ORNAMENT_ROLES[r].family;
    families[f] = (families[f] || 0) + 1;
  }
  return { roles, families };
}

/* ---- the one application (engine.js, after the lay) ---- */
const r4 = (v) => Math.round(v * 1e4) / 1e4;
/** A stone's motif faces up the board (height-profile.js QUOIN_MOTIF_UP) -- its look's own when it carries one. */
const STONE_EDGE = Object.freeze({ edge: 'square', edgeIn: 0.04 });
const _outline = new WeakMap();
/** The contour's outline as points (lines' ends, arcs sampled), cached per primitives array. */
function outlineOf(primitives) {
  let pts = _outline.get(primitives);
  if (pts) return pts;
  pts = [];
  for (const pr of primitives || []) {
    if (pr.type === 'line') pts.push(pr.p0, pr.p1);
    else if (pr.type === 'arc') { const n = 24; for (let k = 0; k <= n; k++) { const t = pr.theta1 + ((pr.theta2 - pr.theta1) * k) / n; pts.push({ x: pr.cx + pr.r * Math.cos(t), y: pr.cy + pr.r * Math.sin(t) }); } }
  }
  _outline.set(primitives, pts);
  return pts;
}
/** A band piece's OUTWARD direction (its motif's up, as band-motif.js ornamentUpOf faces a band's pieces): toward the nearest
 *  point of the frame's contour from the piece's centroid (the bands lie inside it). null: no contour. */
function outwardUpOf(polygon, primitives) {
  const pts = outlineOf(primitives);
  if (pts.length < 2) return null;
  const c = { x: polygon.reduce((s, p) => s + p.x, 0) / polygon.length, y: polygon.reduce((s, p) => s + p.y, 0) / polygon.length };
  let best = Infinity, q = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / l2)) : 0;
    const p = { x: a.x + dx * t, y: a.y + dy * t }, d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d < best) { best = d; q = p; }
  }
  const L = q ? Math.hypot(q.x - c.x, q.y - c.y) : 0;
  return L > 1e-9 ? { x: r4((q.x - c.x) / L), y: r4((q.y - c.y) / L) } : null;
}
const fillOf = (pick) => ({ ...(pick.scale != null ? { motifScale: pick.scale } : {}), ...(pick.border != null ? { motifBorder: pick.border } : {}) });
/** A stone (or a piece already carrying a stone's look) takes the motif as its face: its look's edge kept (height-profile.js
 *  STONE_FACES.motif reads motif / motifScale / motifBorder). The motif's own profile and relief. */
function withStoneMotif(b, pick) {
  const { motifProfile: _p, motifRelief: _r, motifScale: _s, motifBorder: _b, ...look } = b.quoinLook || STONE_EDGE; // eslint-disable-line no-unused-vars
  return { ...b, quoinLook: { ...look, face: 'motif', motif: pick.motif, ...fillOf(pick) } };
}
/** A band piece takes the motif as its ornament (height-profile.js brickTopHeight: flat, the motif cut down from it), facing
 *  out; a fixed motif that does not fit the piece (ornaments.js ornamentFits: a cut-short closer) lays it plain, as the
 *  preset's own motifs do. A fill runs on along a run's long piece (band-motif.js: `run`). */
function withBandMotif(b, pick, primitives) {
  const { ornament: was, ...rest } = b;
  const up = (was && was.up) || outwardUpOf(b.polygon, primitives);
  const fill = isFillMotif(pick.motif);
  if (!fill && !ornamentFits(b.polygon, pick.motif, up)) return rest;
  return { ...rest, ornament: { id: pick.motif, ...(up ? { up } : {}), ...(fill ? { run: true } : {}),
    ...(pick.scale != null ? { scale: pick.scale } : {}), ...(pick.border != null ? { borderIn: pick.border } : {}) } };
}
/** A piece with no motif: a band piece's ornament taken off (its relief tag stays: presets are layout). */
const withoutMotif = (b) => {
  if (b.quoinLook && b.quoinLook.face === 'motif') return { ...b, quoinLook: { ...b.quoinLook, face: 'plain' } };
  if (!b.ornament) return b;
  const { ornament: _o, ...rest } = b; // eslint-disable-line no-unused-vars
  return rest;
};

/**
 * THE APPLICATION: each laid frame / arch piece takes its family's pick (ornamentPickOf). `primitives` = the frame's contour
 * (a band piece's motif faces out from it). No picks (absent) = the same array back, the lay untouched. New objects for the
 * pieces it changes, the rest as they were.
 */
export function applyOrnamentFamilies(pieces, picks, primitives = null) {
  if (!picks || !Array.isArray(pieces)) return pieces;
  const by = Object.fromEntries(ORNAMENT_FAMILIES.map((f) => [f.key, ornamentPickOf(picks, f.key)]));
  if (!Object.values(by).some(Boolean)) return pieces;
  return pieces.map((b) => {
    const fam = ornamentFamilyOf(b), pick = fam && by[fam];
    if (!pick) return b;
    if (pick.motif === ORNAMENT_NONE) return withoutMotif(b);
    return ORNAMENT_FAMILY[fam].stone || b.quoinLook ? withStoneMotif(b, pick) : withBandMotif(b, pick, primitives);
  });
}
