// Weekly boards: the recipe format and THE variety table (Fred 2026-12-29: every Wednesday evening a scheduled Claude task
// proposes 12 ideas -- recipe, quick preview, one line each; Fred and Claude swap the ones he likes less for replacements;
// the final 12 are built at full quality overnight and saved to the cloud for Thursday morning).
//
// A recipe is plain JSON, so an edit during review is a changed field:
//   {
//     "name": "weekly 2026-12-31 05",                 // the cloud name (the worker's weekly key writes only "weekly " names)
//     "description": "Hourglass with stone hills and a plain brick frame",     // the general idea, the review card's title
//     "base": "new" | { "project": "<path to a saved project JSON>" },        // the start: the app's New board or a save
//     "seed": 1234,                     // seeds the page's Math.random (the app's own rolls: new-board seed, brick seed...)
//     "board": { "widthIn": 6, "heightIn": 9 },       // portrait only (heightIn > widthIn)
//     "frame": "template_1",                          // wood frame template (FRAME_DEFS): ALWAYS one (Fred: every board has frame bars)
//     "params": { "noiseType": "stone", "seed": 4242, "symmetry": "x", ... },  // any board key, through the app's applyParam
//     "bricks": null | {                              // '+ Brick', then the Brick tab's own setters
//       "wall": "stretcher",                          // BRICK_PATTERNS id ('none' = no wall)
//       "framePreset": "plain_soldier_1",             // FRAME_PRESETS id (a FRAME_PICKER option) or 'none'
//       "set": { "wall": 1, "frame": 1 },             // BRICK_SETS ids per element (optional)
//       "size": { "wall": 1.25, "frame": 1.25 },      // brick length, inches, per element (optional)
//       "finish": "new" | "weathered",                // BRICK_FINISHES id (optional)
//       "corners": "plain" | null,                    // QUOIN_TYPES id or null (optional)
//       "seed": 10                                    // the brick seed (optional)
//     }
//   }
//
// The choices below are READ from the app's own declared tables (frame templates, FRAME_PICKER, BRICK_PATTERNS, BRICK_SETS,
// BRICK_FINISHES, QUOIN_TYPES, NoiseList, ANATOMY_TYPES, PLANT_TYPES, TEXTURE_SYMMETRY), so a new template / preset / filter
// joins the variety by itself. Only the RANGES (slider spans, how often bricks show up) are this tool's own; Fred's RULES
// (tools/weekly-boards/rules.json: which frames only / preferred / never, the board size range) narrow the picks, and
// finalize.mjs checks every recipe against them. Node module (reads rules.json), no DOM.
import { readFileSync } from 'node:fs';

import FRAME_DEFS from '../../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { FRAME_PICKER, FRAME_PRESETS, BRICK_PATTERNS, BRICK_SETS, QUOIN_TYPES, brickTypesFor } from '../../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { framePresetsForTemplate } from '../../bspline-frame-builder/b-spline-gen/html/core/bricks/frame-families.js';
import { BRICK_FINISHES } from '../../bspline-frame-builder/b-spline-gen/html/editor/brick-surface-styles.js';
import { NoiseList } from '../../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { ANATOMY_TYPES } from '../../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';
import { PLANT_TYPES } from '../../bspline-frame-builder/b-spline-gen/html/core/noise/leaf-veins.js';
import { TEXTURE_SYMMETRY } from '../../bspline-frame-builder/b-spline-gen/html/core/fold.js';
import { STAMP_SHAPES, BRUSH_TIPS } from '../../bspline-frame-builder/b-spline-gen/html/core/height/brush.js';
import { FONT_MAP } from '../../bspline-frame-builder/b-spline-gen/html/editor/editor-fonts.js';
import { OPENVERSE_API } from '../../bspline-frame-builder/b-spline-gen/html/core/icon-library.js';
import { placeItem, PLACEMENT, frameBarsBuild, frameArchFits } from './placement.js';

const uniq = (a) => [...new Set(a)];
/** The shape symmetry choices: the texture's own list without its 'shape' (= follow the shape) entry. */
const SHAPE_SYMMETRY = TEXTURE_SYMMETRY.map((s) => s.id).filter((id) => id !== 'shape');

/** The number of boards a week makes (Fred: 12 ideas, all 12 built; the review swaps the ones he likes less). */
export const WEEKLY_COUNT = 12;
/** The cloud name prefix the weekly key may write (cloud/preset-worker/src/weekly-gate.js WEEKLY_GATE.namePrefix). */
export const WEEKLY_PREFIX = 'weekly ';

/** The rules file the tools read by default (plain JSON, Fred edits it). */
export const RULES_FILE = new URL('./rules.json', import.meta.url);
/** The rule kinds a field takes (each a list of the app's ids; empty = no constraint). */
export const RULE_KINDS = Object.freeze(['only', 'prefer', 'never']);

/** Read a rules file (default rules.json). */
export function loadRules(file = RULES_FILE) {
  return normalizeRules(JSON.parse(readFileSync(file, 'utf8')));
}
/** Rules with every field present: frames { only, prefer, never }, board { widthIn, heightIn } { min, max }, thicknessIn { max }
 *  (NaN = no limit). */
export function normalizeRules(raw = {}) {
  const lists = (o) => Object.fromEntries(RULE_KINDS.map((k) => [k, Array.isArray(o && o[k]) ? [...o[k]] : []]));
  const range = (o) => ({ min: Number(o && o.min), max: Number(o && o.max) });
  const b = (raw && raw.board) || {};
  const t = (raw && raw.thicknessIn) || {};
  const f = (raw && raw.features) || {};
  const c = raw && raw.content;
  const onOff = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v !== false])) : {});
  return { frames: lists(raw && raw.frames), board: { widthIn: range(b.widthIn), heightIn: range(b.heightIn) },
    thicknessIn: { max: t.max === undefined || t.max === null ? NaN : Number(t.max) },
    // the feature types (FEATURE_IDS): only / prefer / never lists + an on / off map (absent = the type's declared default)
    features: { ...lists(f), on: onOff(f.on) },
    // Fred's content rule (2026-12-30); ABSENT = no content picked (an old rules file makes the same recipes)
    content: c && typeof c === 'object' ? {
      needOneOf: Array.isArray(c.needOneOf) ? c.needOneOf.filter((k) => k in CONTENT_KINDS) : Object.keys(CONTENT_KINDS),
      combinations: c.combinations !== false, noneChance: c.noneChance ?? 'rare', bricks: c.bricks ?? 'free', on: onOff(c.on),
    } : null };
}

/** Detection only: what is wrong with a rules object (unknown ids, a field with nothing left, a bad range). */
export function rulesProblems(rules) {
  const r = normalizeRules(rules), out = [];
  for (const k of RULE_KINDS) for (const id of r.frames[k]) if (!FRAME_DEFS.templates.some((t) => t.id === id)) out.push(`frames.${k}: unknown template ${id}`);
  if (!allowedFrames(r).length) out.push('frames: the rules leave no template');
  for (const side of ['widthIn', 'heightIn']) {
    const { min, max } = r.board[side];
    if (!(Number.isFinite(min) && Number.isFinite(max) && min > 0 && max >= min)) out.push(`board.${side}: needs 0 < min <= max`);
  }
  if (!(r.board.heightIn.max > r.board.widthIn.min)) out.push('board: no portrait size fits the ranges');
  if (!Number.isNaN(r.thicknessIn.max) && !(r.thicknessIn.max > 0)) out.push('thicknessIn.max: needs a number > 0');
  for (const k of RULE_KINDS) for (const id of r.features[k]) if (!(featureIdOf(id) in FEATURE_IDS)) out.push(`features.${k}: unknown feature ${id}`);
  for (const id of Object.keys(r.features.on)) if (!(featureIdOf(id) in FEATURE_IDS)) out.push(`features.on: unknown feature ${id}`);
  if (r.content) {
    for (const id of Object.keys(r.content.on)) if (!contentById(id)) out.push(`content.on: unknown content ${id}`);
    const nc = r.content.noneChance;
    if (!(typeof nc === 'number' ? nc >= 0 && nc <= 1 : nc in CONTENT_PICK.noneChance)) out.push(`content.noneChance: ${nc} (a number 0..1 or ${Object.keys(CONTENT_PICK.noneChance).join(' / ')})`);
    if (!contentRows(r).length) out.push('content: the rules leave no content row (rows on, their feature types on)');
  }
  return out;
}

/** The templates the rules allow: every listed template, narrowed to `only` (when given), minus `never`. */
export function allowedFrames(rules = DEFAULT_RULES) {
  const f = normalizeRules(rules).frames;
  return VARIETY.frame.templates.filter((id) => (!f.only.length || f.only.includes(id)) && !f.never.includes(id));
}

/** THE variety table. Lists come from the app's tables; ranges = [min, max] (uniform), `steps` round them. The board size
 *  range is the rules' (rules.json board), so it has one source. */
export const VARIETY = Object.freeze({
  board: Object.freeze({ stepIn: 0.5, minAspect: 1.15 }), // portrait: h >= w * minAspect (sizes: the rules' board ranges)
  frame: Object.freeze({
    templates: FRAME_DEFS.templates.filter((t) => !t.hidden).map((t) => t.id), // every board has one (frame bars)
    preferChance: 0.7, // a rules 'prefer' list is picked from this often
  }),
  terrain: Object.freeze({
    noiseType: NoiseList.map((n) => n.id),
    symmetry: SHAPE_SYMMETRY,
    ranges: Object.freeze({ scale: [2, 6], peakShape: [1, 3.5], density: [0.6, 1], clustering: [0, 0.6], mapZoom: [0.7, 1.6] }),
    steps: Object.freeze({ scale: 0.1, peakShape: 0.05, density: 0.01, clustering: 0.01, mapZoom: 0.05 }),
    anatomy: ANATOMY_TYPES.map((t) => t.id), anatomyChance: 0.15,
    plant: PLANT_TYPES.map((t) => t.id), plantChance: 0.15,
  }),
  bricks: Object.freeze({
    chance: 0.6,
    wall: Object.keys(BRICK_PATTERNS), // every declared Wall pattern ('none' = frame only)
    // every option the Brick frame picker offers; Fred's rule: a family SUGGESTS, never hides -- the template's fitting
    // options are preferred this often, any option otherwise
    framePresets: uniq(FRAME_PICKER.flatMap((e) => e.options.map((o) => o.preset))),
    preferFittingChance: 0.7,
    wallWithFrameChance: 0.4,
    finishes: BRICK_FINISHES.filter((f) => !f.retired).map((f) => f.id),
    corners: [null, ...Object.keys(QUOIN_TYPES)],
    sizes: [1, 1.25, 1.5], // brick length, inches
  }),
});

/**
 * THE carve height by board size (Fred 2026-12-31: "the height of the bspline is too high in some of yours", "smaller boards do
 * need shorter height", "larger can be taller", "1.5 is good"): interpolated on the board's SHORT side between these points
 * (inches -> inches), held flat past the ends, rounded to stepIn, never over the rules' thicknessIn.max. Anchored on Fred's
 * own saved boards: Maman 4x6 0.6, Jean / Pascal 4x6 0.8, papa 4.5x6.5 0.8; the largest boards (short side 9, the rules' widest)
 * at 1.5. An idea recipe may set its own carveZ (within the rules); this is the default, and the random proposer's.
 */
export const CARVE_HEIGHT = Object.freeze({ byShortSideIn: Object.freeze([[4, 0.7], [4.5, 0.8], [9, 1.5]]), stepIn: 0.05 });
export function carveHeightFor(board, rules = DEFAULT_RULES) {
  if (!board || !(board.widthIn > 0) || !(board.heightIn > 0)) return null;
  const pts = CARVE_HEIGHT.byShortSideIn, x = Math.min(board.widthIn, board.heightIn);
  let z = x <= pts[0][0] ? pts[0][1] : pts[pts.length - 1][1];
  for (let i = 1; i < pts.length; i++) {
    const [x0, z0] = pts[i - 1], [x1, z1] = pts[i];
    if (x >= x0 && x <= x1) { z = z0 + ((z1 - z0) * (x - x0)) / (x1 - x0); break; }
  }
  z = Math.round(z / CARVE_HEIGHT.stepIn) * CARVE_HEIGHT.stepIn;
  const max = normalizeRules(rules).thicknessIn.max;
  return +(Number.isFinite(max) ? Math.min(z, max) : z).toFixed(4);
}

/** mulberry32: a small seeded RNG (0..1), so a week's ideas are reproducible from one number. */
export function rngFrom(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickOf = (rng, list) => list[Math.floor(rng() * list.length)];
const fix = (v) => +v.toFixed(4);
const inRange = (rng, [lo, hi], step) => fix(Math.min(hi, Math.max(lo, Math.round((lo + rng() * (hi - lo)) / step) * step)));

/** The template's suggested presets among `presets` (frame-families.js: fits === true), [] when it has no family. */
export function fittingPresets(templateId, presets = VARIETY.bricks.framePresets) {
  return framePresetsForTemplate(templateId, presets.map((id) => ({ id }))).filter((p) => p.fits === true && p.id !== 'none').map((p) => p.id);
}

/** A portrait board size inside the rules' ranges. */
function randomBoard(rng, rules) {
  const { widthIn: w, heightIn: h } = rules.board, b = VARIETY.board;
  for (let i = 0; i < 50; i++) {
    const widthIn = inRange(rng, [w.min, w.max], b.stepIn), heightIn = inRange(rng, [h.min, h.max], b.stepIn);
    if (heightIn >= widthIn * b.minAspect) return { widthIn, heightIn };
  }
  return { widthIn: w.min, heightIn: h.max };
}

/** A frame template under the rules: from `prefer` (what the rules still allow of it) `preferChance` of the time. */
function randomFrame(rng, rules) {
  const allowed = allowedFrames(rules);
  const preferred = rules.frames.prefer.filter((id) => allowed.includes(id));
  return preferred.length && rng() < VARIETY.frame.preferChance ? pickOf(rng, preferred) : pickOf(rng, allowed);
}

/** One random recipe from the table under `rules` (default rules.json); `seed` makes it reproducible. */
export function randomRecipe(seed, { name = null, rules = DEFAULT_RULES } = {}) {
  rules = normalizeRules(rules);
  name = name || `${WEEKLY_PREFIX}idea ${seed}`; // a redraw keeps the name
  let r = drawRecipe(seed, name, rules);
  // drawn again from seeds of its own (a week's other slots stay what they were) when the app would not build it as drawn: no
  // frame bars at that size, a head arch with no jambs to stand on (both: the app's own checks, placement.js), or -- Fred's
  // content rule -- no room for content (a slim template on a narrow board)
  for (let k = 1; unbuildable(r) && k <= CONTENT_PICK.redraws; k++) r = drawRecipe(((seed ^ Math.imul(k, 0x9e3779b1)) >>> 0) % 2147483646 + 1, name, rules);
  return r;
}
const unbuildable = (r) => !!r.contentNoRoom || !frameBarsBuild(r.frame, r.board) || !!(r.bricks && r.bricks.framePreset && !frameArchFits(r.bricks.framePreset, r.frame, r.board));
function drawRecipe(seed, name, rules) {
  const bad = rulesProblems(rules);
  if (bad.length) throw new Error(`rules: ${bad.join('; ')}`);
  const rng = rngFrom(seed), V = VARIETY, T = V.terrain;
  const board = randomBoard(rng, rules);
  const frame = randomFrame(rng, rules);
  const params = { seed: Math.floor(rng() * 99999), noiseType: pickOf(rng, T.noiseType), symmetry: pickOf(rng, T.symmetry) };
  // the board's thickness = the stock's Carve depth (STOCK DIMENSIONS carveZ): by the board's size (CARVE_HEIGHT; Fred 2026-12-31:
  // "smaller boards do need shorter height", "larger can be taller") -- no longer the rules' maximum on every board
  const carveZ = carveHeightFor(board, rules);
  if (carveZ != null) params.carveZ = carveZ;
  for (const [k, r] of Object.entries(T.ranges)) params[k] = inRange(rng, r, T.steps[k]);
  if (rng() < T.anatomyChance) params.anatomy = pickOf(rng, T.anatomy.filter((id) => id !== 'none'));
  if (rng() < T.plantChance) params.plant = pickOf(rng, T.plant.filter((id) => id !== 'none'));
  let bricks = null;
  if (rng() < V.bricks.chance) {
    const B = V.bricks;
    const fitting = fittingPresets(frame);
    const framePreset = fitting.length && rng() < B.preferFittingChance ? pickOf(rng, fitting) : pickOf(rng, B.framePresets);
    // a full wall covers the hills: with a brick frame, the wall is laid only `wallWithFrameChance` of the time
    let wall = framePreset !== 'none' && rng() >= B.wallWithFrameChance ? 'none' : pickOf(rng, B.wall);
    if (wall === 'none' && framePreset === 'none') wall = 'stretcher'; // bricks on: something is laid
    const size = pickOf(rng, B.sizes);
    bricks = { wall, framePreset, size: { wall: size, frame: size }, finish: pickOf(rng, B.finishes),
      corners: framePreset === 'none' ? null : pickOf(rng, B.corners), seed: Math.floor(rng() * 1000000) };
  }
  if (bricks && !featureOn(rules, 'brick')) bricks = null; // drawn first, so the other picks do not move
  const recipe = { name: name || `${WEEKLY_PREFIX}idea ${seed}`, description: '', base: 'new', seed: Math.floor(rng() * 2147483646) + 1, board, frame, params, bricks };
  // content (Fred's rule, rules.content): its OWN random stream, so every pick above is what it was without the rule
  if (rules.content) {
    let c = pickContent(seed, recipe, rules);
    // Fred: content is required, bricks are free -- a brick frame whose bands leave no room loses the frame (a wall stays)
    if (c.contentNoRoom && recipe.bricks && recipe.bricks.framePreset && recipe.bricks.framePreset !== 'none') {
      recipe.bricks = recipe.bricks.wall === 'none' ? null : { ...recipe.bricks, framePreset: 'none', corners: null };
      recipe.contentDroppedBrickFrame = true;
      c = pickContent(seed, recipe, rules);
    }
    Object.assign(recipe, c);
  }
  recipe.description = describeRecipe(recipe);
  return recipe;
}

/** n recipes from one week seed, named "weekly <date> 01".."12" when a date is given (the review's numbers). */
export function randomRecipes(n, weekSeed, { date = null, rules = DEFAULT_RULES } = {}) {
  const base = rngFrom(weekSeed);
  return Array.from({ length: n }, (_, i) => randomRecipe(Math.floor(base() * 2147483646) + 1,
    { name: date ? `${WEEKLY_PREFIX}${date} ${String(i + 1).padStart(2, '0')}` : null, rules }));
}

const templateName = (id) => (FRAME_DEFS.templates.find((t) => t.id === id)?.name || id || '').replace(/^Template \d+ - /, '');
const noiseLabel = (id) => NoiseList.find((n) => n.id === id)?.label || id;
const pickerLabel = (presetId) => FRAME_PICKER.find((e) => e.options.some((o) => o.preset === presetId))?.label || presetId;

const an = (words) => `${/^[aeiou]/i.test(words) ? 'an' : 'a'} ${words}`;

// ── CONTENT (Fred 2026-12-30: "each one needs to have either a Vector, Pixel or Mesh, or a combination, rarely none; bricks are
// up to you") ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** The content kinds Fred's rule counts, as the app names them on screen (AGENTS.md glossary: Vector = draw, Pixel = height,
 *  Mesh = stl) -> the layer stack's feature type (main/layer-stack.js FEATURE_TYPES). */
export const CONTENT_KINDS = Object.freeze({ vector: 'draw', pixel: 'height', mesh: 'stl' });
/** The fonts a Vector text may use: the editor's own font list (editor/editor-fonts.js FONT_MAP) without its symbol / icon
 *  fonts (Marlett, Webdings... draw pictures, not the word). */
export const TEXT_FONTS = Object.freeze(Object.keys(FONT_MAP).filter((f) => !/^(Marlett|Symbol|Webdings|Wingdings|Segoe)/.test(f)));
/** The Stamp shapes worth a carving on their own (core/height/brush.js STAMP_SHAPES without the plain round / square dot). */
export const CONTENT_SHAPES = Object.freeze(STAMP_SHAPES.filter((s) => s !== 'round' && s !== 'square'));
/** How BOLD a shape's silhouette is: its largest inscribed circle's radius over its circumradius, from the app's own outline
 *  (BRUSH_TIPS rings; a grid search, even-odd inside). A Vector is cut with a V-bit by default (editor/layers.js
 *  TOOLING_DEFAULTS profile 'vbit', 90 degrees: core/stamp/profiles/vbit.js caps the height at the inscribed radius), so a
 *  thin-armed shape never reaches its height: the Ally cross read x0.85 at every Height (2026-12-30). */
export function shapeBoldness(shape) {
  const tip = BRUSH_TIPS[shape];
  if (!tip || !Array.isArray(tip.rings)) return 0;
  const rings = tip.rings, R = tip.circumR || 1;
  const inside = (x, y) => { let c = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  const seg = (px, py, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(px - ax - t * dx, py - ay - t * dy); };
  let best = 0;
  for (let gx = -50; gx <= 50; gx++) for (let gy = -50; gy <= 50; gy++) {
    const x = gx * R / 50, y = gy * R / 50;
    if (!inside(x, y)) continue;
    let d = Infinity;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, seg(x, y, r[j], r[i]));
    if (d > best) best = d;
  }
  return +(best / R).toFixed(3);
}
/** The shapes the content pick and the tuning swap draw from: one bold silhouette that reads at small size (boldness at least
 *  BOLD_MIN: lozenge, triangle, hexagon, heart; not the star, cross, donut or crescent). CONTENT_SHAPES stays what a recipe may
 *  name (a saved recipe with a star is still valid). */
export const BOLD_MIN = 0.45;
export const BOLD_SHAPES = Object.freeze(CONTENT_SHAPES.filter((s) => shapeBoldness(s) >= BOLD_MIN));

/**
 * THE content table: every way a weekly board gets a Vector / Pixel / Mesh feature, ONE row each, applied in the app by ONE
 * page-side mechanism (harness.mjs CONTENT_APPLIERS, keyed by `apply`) through the app's own code paths:
 *   kind     the rule's kind (CONTENT_KINDS)          apply    the harness applier
 *   pick     what the item names ('emoji' | 'shape' | 'text'), and where its choices come from
 *   aspect   the item's box width / height for placement.js (a word is wide: per letter)
 *   how      the app path it goes through (the review / design doc reads it)
 *   on       picked by default (Fred's rules content.on overrides it per row: { "<row id>": true | false })
 *   available false = declared but not usable headless / offline yet (`why`): never picked
 * An item in a recipe: { content: <row id>, emoji | shape | text, font?, spot?, scale?, at: [X, Y], sizeIn, seat?, brush? }
 * (at / sizeIn: placement.js, written into the recipe so an edit is a changed number; seat: the card's Sits on the board chip,
 * core/stamp/pass-fields.js SEAT_CHIPS; brush: the Stamp's brush for this one stamp).
 */
export const CONTENT = Object.freeze([
  Object.freeze({ id: 'pixel-emoji', kind: 'pixel', apply: 'pixelIcon', pick: 'emoji', aspect: () => 1, on: true,
    how: 'the icon library pick (main/height-panel.js placeHeightIcon -> editor-emoji-burn.js burnLibraryIcon): the Noto picture from the asset site, its brightness as height' }),
  Object.freeze({ id: 'pixel-photo', kind: 'pixel', apply: 'pixelPhoto', pick: 'photo', aspect: () => 1, on: true,
    how: "the icon library's Openverse photo search (core/icon-library.js, through the worker; the Photos filter) for the hills' subject, the card placed as the sheet places it (main/icon-library-sheet.js iconPlacement -> placeHeightIcon): its brightness as height, its credit kept on the layer (photo-pick.js: picked and downloaded in Node, served to the page)" }),
  Object.freeze({ id: 'pixel-stamp', kind: 'pixel', apply: 'pixelStamp', pick: 'shape', aspect: () => 1, on: true,
    how: "'+ Pixel' then the Stamp tool (main/height-panel.js stampHeight): one dab of a BRUSH_TIPS stamp shape" }),
  Object.freeze({ id: 'pixel-text', kind: 'pixel', apply: 'pixelText', pick: 'text', aspect: (it) => 0.62 * String(it.text || '').length, on: false,
    how: "the Pixel Text tool's bake (main/height-panel.js placeHeightText -> editor-pixel-text.js bakePixelText)" }),
  Object.freeze({ id: 'vector-shape', kind: 'vector', apply: 'vectorShape', pick: 'shape', aspect: () => 1, on: true,
    how: "'+ Vector' then the SVG import (main/stamp/svg-source.js importSvgIntoLayer) of the stamp shape's declared outline (BRUSH_TIPS rings)" }),
  Object.freeze({ id: 'vector-emoji', kind: 'vector', apply: 'vectorEmoji', pick: 'emoji', aspect: () => 1, on: true,
    how: "'+ Vector', an emoji text, then 'Burn in as Vector' with the Noto look (editor-emoji-burn.js burnEmojiText): the picture's shapes as Vector, carved as their silhouette" }),
  Object.freeze({ id: 'vector-text', kind: 'vector', apply: 'vectorText', pick: 'text', aspect: (it) => 0.62 * String(it.text || '').length, on: false,
    how: "'+ Vector' then the SVG import of a <text> in one of the editor's fonts (FONT_MAP)" }),
  Object.freeze({ id: 'mesh-library', kind: 'mesh', apply: 'meshLibrary', pick: 'model', aspect: () => 1, on: true,
    how: "the library sheet's Insert (main/stl-panel.js addStlFromLibrary) of a CC0 / public-domain model the app's own library code lists (mesh-pick.js: picked and downloaded in Node, served to the page)" }),
]);
export const contentById = (id) => CONTENT.find((c) => c.id === id) || null;
/** The other feature types a recipe may add (`features: [{ type }]`, '+ <type>' with the app's own defaults): not content
 *  under Fred's rule, part of "everything the app can do" (main/layer-stack.js FEATURE_TYPES). */
export const EXTRA_FEATURES = Object.freeze(['lattice']);

/** The feature types as Fred's rules name them (features.only / prefer / never / on) -> the layer stack's type
 *  (main/layer-stack.js FEATURE_ADD_TYPES), and whether each is on when the rules say nothing. Plot: not in the app yet (Fred:
 *  never on weekly boards). 'bricks' is read as 'brick'. */
export const FEATURE_IDS = Object.freeze({ vector: 'draw', pixel: 'height', mesh: 'stl', lattice: 'lattice', brick: 'brick', plot: 'plot' });
export const FEATURE_DEFAULT_ON = Object.freeze({ vector: true, pixel: true, mesh: true, brick: true, lattice: false, plot: false });
export const FEATURE_ID_OF_TYPE = Object.freeze(Object.fromEntries(Object.entries(FEATURE_IDS).map(([id, t]) => [t, id])));
const featureIdOf = (id) => (id === 'bricks' ? 'brick' : id);
/** Is feature type `id` (FEATURE_IDS key) allowed under the rules: not in never, inside only (when given), its on / off
 *  (absent: FEATURE_DEFAULT_ON). */
export function featureOn(rules, id) {
  const F = normalizeRules(rules).features, k = featureIdOf(id), named = (list) => list.some((x) => featureIdOf(x) === k);
  if (named(F.never)) return false;
  if (F.only.length && !named(F.only)) return false;
  const on = Object.fromEntries(Object.entries(F.on).map(([x, v]) => [featureIdOf(x), v]));
  return k in on ? on[k] : !!FEATURE_DEFAULT_ON[k];
}
/** The licences a weekly board may carry (mesh-pick.js reads it too): CC0 / public domain only. */
export const OPEN_LICENCE = /\b(CC0|public domain|PDM)\b/i;

/** THE content pick's numbers (declared once): how often a board has no content ('rare' about 1 in 12), how many items
 *  (combinations: different kinds each), their spots per count (two = the two halves, three = top + the bottom's two corners),
 *  their size share, the seat each sits in (the card's Sits on the board chips: Smooth or Flat emboss; Textured blends into the
 *  grain and is left out), the stamp's own brush, the themed words (rows off by default), and the salt of its own stream. */
export const CONTENT_PICK = Object.freeze({
  noneChance: Object.freeze({ rare: 1 / 12, never: 0, sometimes: 0.25 }),
  counts: Object.freeze([0.7, 0.22, 0.08]), // 1, 2, 3 items (combinations on)
  layouts: Object.freeze([Object.freeze(['centre']), Object.freeze(['upper', 'lower']), Object.freeze(['upper', 'lowerLeft', 'lowerRight'])]),
  scale: Object.freeze([0.85, 0.8, 0.8]),
  seats: Object.freeze(['smooth', 'flat']),
  stampBrush: Object.freeze({ amountIn: 0.25, hardness: 0.9 }),
  latticeChance: 0.25, // when the rules turn the Lattice on
  salt: 0x5eed,
  minSizeIn: 0.75,     // an item smaller than this is not worth carving: it moves to the centre alone, else the brick frame goes
  redraws: 8,          // randomRecipes: a board the app would not build as drawn (no room, no bars, no jambs) is drawn again, up to this many times
  readOverHills: 2,    // the read rule (harness): a Pixel / Vector item whose signal is under 2 x the hills' range under it is seated Flat emboss
});
export const CONTENT_WORDS = Object.freeze({
  any: Object.freeze(['OAK', 'SEA', 'MOON', 'HOME', 'WILD', 'STONE']),
  reef: Object.freeze(['SEA', 'TIDE', 'REEF']), glacier: Object.freeze(['ICE', 'NORTH']), moon: Object.freeze(['MOON', 'LUNA']),
  dunes: Object.freeze(['SAND', 'WIND']), simplex: Object.freeze(['OAK', 'HILL']), stone: Object.freeze(['STONE', 'ROCK']),
});
const noneChanceOf = (v) => (typeof v === 'number' ? v : CONTENT_PICK.noneChance[v] ?? CONTENT_PICK.noneChance.rare);
const rowOn = (C, row) => (row.id in C.on ? C.on[row.id] : row.on !== false);
/** The content rows the rules allow (kind in needOneOf, its feature type on, the row on, usable). */
export function contentRows(rules) {
  const R = normalizeRules(rules), C = R.content;
  if (!C) return [];
  return CONTENT.filter((r) => r.available !== false && C.needOneOf.includes(r.kind) && featureOn(R, r.kind) && rowOn(C, r));
}

/** One item's own choices for `row` on `recipe` (its hills theme the emoji / words). */
function itemChoices(row, rng, recipe) {
  const theme = (recipe.params && recipe.params.noiseType) || 'any';
  if (row.pick === 'emoji') return { emoji: pickOf(rng, CONTENT_THEMES[theme] || CONTENT_THEMES.any) };
  // a photo of the hills' subject: the themed emoji's CLDR name is the search word (one subject); the photo itself is picked by
  // generate.mjs (photo-pick.js resolvePhotos: async, the app's Openverse search)
  if (row.pick === 'photo') { const emoji = pickOf(rng, CONTENT_THEMES[theme] || CONTENT_THEMES.any); return { emoji, query: emojiName(emoji), photo: null, photoSeed: Math.floor(rng() * 2147483646) + 1 }; }
  if (row.pick === 'shape') return { shape: pickOf(rng, BOLD_SHAPES), ...(row.id === 'pixel-stamp' ? { brush: { ...CONTENT_PICK.stampBrush } } : {}) };
  if (row.pick === 'text') return { text: pickOf(rng, CONTENT_WORDS[theme] || CONTENT_WORDS.any), ...(row.kind === 'vector' ? { font: pickOf(rng, TEXT_FONTS) } : {}) };
  // a Mesh: the model is picked from the libraries by generate.mjs (mesh-pick.js resolveMeshModels: async, the app's library code)
  return { model: null, modelSeed: Math.floor(rng() * 2147483646) + 1 };
}

/**
 * The content of `recipe` under rules.content, from its own stream (seed ^ salt): { content: [items], contentNone? , features? }.
 * Rarely none (contentNone: true, so the build check knows); else 1-3 items of DIFFERENT kinds (combinations), each placed
 * (placement.js) in its layout spot. An item under minSizeIn there is dropped; when none is left the first goes to the centre
 * alone; when even that is under minSizeIn: contentNoRoom (randomRecipe then drops the brick frame and asks again).
 */
export function pickContent(seed, recipe, rules) {
  const R = normalizeRules(rules), C = R.content, rng = rngFrom((Number(seed) ^ CONTENT_PICK.salt) >>> 0);
  const out = {};
  if (featureOn(R, 'lattice') && rng() < CONTENT_PICK.latticeChance) out.features = [{ type: 'lattice' }];
  const rows = contentRows(R);
  if (!rows.length || rng() < noneChanceOf(C.noneChance)) return { ...out, content: [], contentNone: true };
  const kinds = uniq(rows.map((r) => r.kind));
  let n = 1;
  if (C.combinations) { const x = rng(); n = x < CONTENT_PICK.counts[0] ? 1 : x < CONTENT_PICK.counts[0] + CONTENT_PICK.counts[1] ? 2 : 3; }
  n = Math.min(n, kinds.length);
  const order = kinds.map((k) => ({ k, r: rng() })).sort((a, b) => a.r - b.r).map((x) => x.k).slice(0, n);
  const items = order.map((kind, i) => {
    const row = pickOf(rng, rows.filter((r) => r.kind === kind));
    const seat = pickOf(rng, CONTENT_PICK.seats);
    return { content: row.id, ...itemChoices(row, rng, recipe), spot: CONTENT_PICK.layouts[n - 1][i], scale: CONTENT_PICK.scale[n - 1], ...(row.kind !== 'mesh' ? { seat } : {}) };
  });
  const big = (p) => p && p.sizeIn >= CONTENT_PICK.minSizeIn;
  let placed = items.map((it) => placedContent(recipe, it)).filter(big);
  if (!placed.length) { const first = placedContent(recipe, { ...items[0], spot: 'centre', scale: CONTENT_PICK.scale[0] }); placed = big(first) ? [first] : []; }
  // no room (the opening, less the brick bands, holds nothing of minSizeIn): randomRecipe makes room by dropping the brick frame
  return { ...out, content: placed, ...(placed.length ? {} : { contentNoRoom: true }) };
}

/** Carving-friendly emoji by hills (a strong silhouette, one subject, no faces / flags / ZWJ joins), each a NoiseList id. A
 *  filter missing here draws from `any`. Names come from the app's emoji index (CLDR), so a caption reads "a fish emoji". */
export const CONTENT_THEMES = Object.freeze({
  any: Object.freeze(['🦉', '🐈', '🍁', '🌙', '⭐', '🐟', '🦋', '🌲', '🐌', '⚓']),
  reef: Object.freeze(['🐟', '🐠', '🐙', '🦀', '🐚', '🐬']),
  glacier: Object.freeze(['🐧', '❄️', '🐋', '🦭']),
  moon: Object.freeze(['🚀', '🌙', '⭐', '🪐']), mars: Object.freeze(['🚀', '🪐', '⭐']), venus: Object.freeze(['🪐', '🌙', '⭐']),
  dunes: Object.freeze(['🐪', '🦂', '🌵']), sandstone: Object.freeze(['🐪', '🦎', '🌵']),
  stone: Object.freeze(['🦎', '🐌', '🍄', '🦉']), wornRock: Object.freeze(['🦎', '🐌', '🐞']), crackedRock: Object.freeze(['🦎', '🌵', '🦂']),
  simplex: Object.freeze(['🦉', '🦌', '🍁', '🌲', '🐈']), eroded: Object.freeze(['🦌', '🐻', '🌲']), ridges: Object.freeze(['🦅', '🐐', '🌲']),
  mycelium: Object.freeze(['🍄', '🐌', '🍂']), scales: Object.freeze(['🐉', '🦎', '🐍']), magma: Object.freeze(['🔥', '🐉']),
  microscopic: Object.freeze(['🦠', '🐞', '🦋']), sculptural: Object.freeze(['🗝️', '⚓', '🦉']),
});

let _emojiNames = null;
/** The app's emoji index (data/emoji-index.json, CLDR names): emoji -> name. */
export function emojiName(emoji) {
  if (!_emojiNames) {
    const json = JSON.parse(readFileSync(new URL('../../bspline-frame-builder/b-spline-gen/html/data/emoji-index.json', import.meta.url), 'utf8'));
    _emojiNames = new Map(json.items.map(([e, name]) => [e.replace(/\uFE0F/g, ''), name]));
  }
  return _emojiNames.get(String(emoji || '').replace(/\uFE0F/g, '')) || null;
}

/** An item placed on `recipe`'s board (placement.js: at / sizeIn written in), or null when nothing fits there. */
export function placedContent(recipe, item) {
  const row = contentById(item.content);
  if (!row) throw new Error(`unknown content ${item.content}`);
  const p = placeItem(recipe, { spot: item.spot, scale: item.scale, aspect: row.aspect(item) });
  return p ? { ...item, at: p.at, sizeIn: p.sizeIn } : null;
}

/** The caption words of one item ("a fish emoji in Pixel", "a star in Vector", "the word OAK in Vector"). */
export function describeContent(item) {
  const row = contentById(item && item.content);
  if (!row) return '';
  const where = row.kind === 'vector' ? 'Vector' : row.kind === 'pixel' ? 'Pixel' : 'Mesh';
  const what = row.pick === 'emoji' ? an(`${emojiName(item.emoji) || 'emoji'} emoji`)
    : row.pick === 'shape' ? an(String(item.shape || 'shape'))
      : row.pick === 'text' ? `the word ${item.text}` : row.pick === 'photo' ? an(`${item.query || 'subject'} photo`) : item.model && item.model.title ? `the model "${item.model.title}"` : 'a library model';
  return `${what} in ${where}`;
}

/** Detection only: what is wrong with one content item. */
export function contentProblems(item) {
  const row = contentById(item && item.content), out = [];
  if (!row) return [`unknown content ${item && item.content}`];
  if (row.available === false) out.push(`${row.id} is not available: ${row.why}`);
  if (row.pick === 'shape' && !CONTENT_SHAPES.includes(item.shape)) out.push(`unknown shape ${item.shape}`);
  if (row.pick === 'emoji' && !emojiName(item.emoji)) out.push(`emoji ${item.emoji} is not in the app's emoji index`);
  if (row.pick === 'text' && !(typeof item.text === 'string' && item.text.trim())) out.push('text missing');
  if (row.pick === 'model') {
    const m = item.model;
    // unresolved (model null + modelSeed) until generate.mjs picks it from the libraries; resolved: a CC0 / public-domain model
    if (!m) { if (!Number.isFinite(item.modelSeed)) out.push('model missing (no modelSeed to pick it with)'); }
    else {
      if (!(m.source && m.id && m.url && m.tile)) out.push('model needs source, id, url and the library tile');
      if (!OPEN_LICENCE.test(String(m.licence || ''))) out.push(`model licence "${m.licence || ''}" is not CC0 / public domain`);
    }
  }
  if (row.pick === 'photo') {
    const ph = item.photo;
    // unresolved (photo null + its search word + photoSeed) until generate.mjs picks it; resolved: the app's own card, a licence
    // the app's Openverse search allows (OPENVERSE_API.licences), its credit kept
    if (!(typeof item.query === 'string' && item.query.trim())) out.push('photo search word (query) missing');
    if (!ph) { if (!Number.isFinite(item.photoSeed)) out.push('photo missing (no photoSeed to pick it with)'); }
    else {
      if (!(ph.url && /^https:\/\//.test(ph.url) && ph.placement && ph.placement.url === ph.url)) out.push('photo needs its full picture url and the placement the sheet hands placeHeightIcon');
      if (!(ph.credit && OPENVERSE_API.licences.includes(ph.credit.licence))) out.push(`photo licence "${(ph.credit && ph.credit.licence) || ''}" is not one the app's Openverse search allows`);
    }
  }
  if (row.id === 'vector-text' && item.font && !TEXT_FONTS.includes(item.font)) out.push(`unknown font ${item.font}`);
  if (item.spot && !PLACEMENT.spots.includes(item.spot)) out.push(`unknown spot ${item.spot}`);
  if (!(Array.isArray(item.at) && item.at.length === 2 && item.at.every(Number.isFinite))) out.push('at [X, Y] missing');
  if (!(Number(item.sizeIn) > 0)) out.push('sizeIn missing');
  return out;
}
const ANATOMY_WORDS = Object.freeze({ gaunt: 'a gaunt body', back: 'a back', elder: 'an old body' });

/** The GENERAL idea of a board, a short phrase (Fred 2026-12-29: "Hourglass with an owl and a stone frame", not a settings
 *  spec) -- the review card's title. A recipe's own `description` (the scheduled task's words) wins over this. */
export function describeRecipe(r) {
  const p = r.params || {}, b = r.bricks, withs = [];
  const shape = templateName(r.frame) || 'Board';
  // the content first (Fred 2026-12-30: "with a cat emoji in Pixel"); a recipe without content reads exactly as before
  for (const it of Array.isArray(r.content) ? r.content : []) { const w = describeContent(it); if (w) withs.push(w); }
  for (const f of Array.isArray(r.features) ? r.features : []) if (f && f.type) withs.push(an(f.type === 'lattice' ? 'Lattice' : f.type));
  if (p.anatomy && p.anatomy !== 'none') withs.push(ANATOMY_WORDS[p.anatomy] || `a ${p.anatomy} body`);
  if (p.plant && p.plant !== 'none') withs.push(an(`${p.plant.replace(/^leaf-/, '')} leaf`));
  if (p.noiseType) withs.push(`${noiseLabel(p.noiseType).toLowerCase().replace(/\s*hills$/, '')} hills`);
  if (b && b.wall && b.wall !== 'none') withs.push(an(`${b.wall.replace(/_/g, ' ')} wall`));
  if (b && b.framePreset && b.framePreset !== 'none') withs.push(an(`${b.finish === 'weathered' ? 'weathered ' : ''}${pickerLabel(b.framePreset).toLowerCase()} brick frame`));
  const list = withs.length > 1 ? `${withs.slice(0, -1).join(', ')} and ${withs[withs.length - 1]}` : withs[0] || '';
  return list ? `${shape} with ${list}` : shape;
}

/** The recipe summary the review sheet prints under each preview. */
export function recipeSummary(r) {
  const p = r.params || {}, b = r.bricks;
  const keys = Object.keys(p).filter((k) => k !== 'noiseType');
  return [
    `board ${r.board ? `${r.board.widthIn} x ${r.board.heightIn} in` : 'as base'} · frame ${r.frame || 'none'}`,
    `texture ${p.noiseType || 'as base'}${keys.length ? ` (${keys.map((k) => `${k} ${p[k]}`).join(', ')})` : ''}`,
    b ? `bricks: wall ${b.wall || '-'}, frame ${b.framePreset || '-'}, finish ${b.finish || '-'}, corners ${b.corners || 'none'}${b.size ? `, ${b.size.wall ?? '-'} / ${b.size.frame ?? '-'} in` : ''}` : 'bricks: none',
    ...(Array.isArray(r.content) && r.content.length ? [`content: ${r.content.map((it) => `${it.content} ${it.emoji || it.shape || it.text || ''} ${it.sizeIn} in at ${(it.at || []).join(', ')}${it.seat ? `, ${it.seat}` : ''}${Number.isFinite(it.reliefIn) ? `, height ${it.reliefIn} in` : ''}${it.softenIn ? `, soften ${it.softenIn} in` : ''}`).join(' · ')}`] : []),
    ...(Array.isArray(r.features) && r.features.length ? [`features: ${r.features.map((f) => f.type).join(', ')}`] : []),
  ];
}

/** Detection only: what is wrong with a recipe (empty = fine): portrait boards, declared ids, Fred's rules (`rules`,
 *  default rules.json: the frame allowed, the size in range; a `prefer` list is a preference, never a problem). */
export function recipeProblems(r, rules = DEFAULT_RULES) {
  const out = [];
  if (!r || typeof r !== 'object') return ['not an object'];
  if (typeof r.name !== 'string' || !r.name) out.push('name missing');
  if (r.board) {
    const { widthIn: w, heightIn: h } = r.board;
    if (!(w > 0 && h > 0)) out.push('board size missing');
    else if (!(h > w)) out.push(`board ${w}x${h} is not portrait`);
  }
  if (r.base !== undefined && r.base !== 'new' && !(r.base && typeof r.base.project === 'string')) out.push('base must be "new" or { project }');
  const R = normalizeRules(rules);
  if (r.frame == null) out.push('no frame template (every board has frame bars)');
  else if (!FRAME_DEFS.templates.some((t) => t.id === r.frame)) out.push(`unknown frame template ${r.frame}`);
  else if (!allowedFrames(R).includes(r.frame)) out.push(`frame ${r.frame} is not allowed by the rules`);
  // what the app itself builds: frame bars at this size (frameSolidSpec), the Brick frame's arch on jambs (jambsOf)
  if (r.frame && r.board && FRAME_DEFS.templates.some((t) => t.id === r.frame) && r.board.widthIn > 0 && r.board.heightIn > 0) {
    if (!frameBarsBuild(r.frame, r.board)) out.push(`the app builds no frame bars for ${r.frame} at ${r.board.widthIn}x${r.board.heightIn} (every board has frame bars)`);
    if (r.bricks && r.bricks.framePreset && !frameArchFits(r.bricks.framePreset, r.frame, r.board)) out.push(`Brick frame ${r.bricks.framePreset}: its arch needs straight vertical sides (jambs), ${r.frame} has none (the app warns archNoJambs)`);
  }
  if (r.board && r.board.widthIn > 0 && r.board.heightIn > 0) {
    for (const side of ['widthIn', 'heightIn']) {
      const { min, max } = R.board[side], v = r.board[side];
      if (v < min || v > max) out.push(`board ${side} ${v} is outside the rules' ${min}..${max}`);
    }
  }
  const p = r.params || {};
  if (Number.isFinite(R.thicknessIn.max)) {
    if (!Number.isFinite(Number(p.carveZ))) out.push(`params.carveZ (the board thickness) must be set, at most ${R.thicknessIn.max} in`);
    else if (Number(p.carveZ) > R.thicknessIn.max) out.push(`board thickness ${p.carveZ} in is over the rules' ${R.thicknessIn.max} in`);
  }
  if (p.backMode === 'rim') out.push('a Rim back turns the frame bars off (every board has frame bars)');
  if (p.noiseType && !NoiseList.some((n) => n.id === p.noiseType)) out.push(`unknown texture ${p.noiseType}`);
  if (r.bricks) {
    const b = r.bricks;
    if (b.wall && !BRICK_PATTERNS[b.wall]) out.push(`unknown wall pattern ${b.wall}`);
    if (b.framePreset && !FRAME_PRESETS[b.framePreset]) out.push(`unknown frame preset ${b.framePreset}`);
    if (b.finish && !BRICK_FINISHES.some((f) => f.id === b.finish)) out.push(`unknown finish ${b.finish}`);
    if (b.corners && !QUOIN_TYPES[b.corners]) out.push(`unknown corners ${b.corners}`);
    for (const [kind, id] of Object.entries(b.set || {})) {
      if (!BRICK_SETS.some((s) => s.id === id)) out.push(`unknown brick type ${id}`);
      else if (!brickTypesFor(kind, { pattern: b.wall, frameBandPreset: b.framePreset }, BRICK_SETS).includes(id)) out.push(`brick type ${id} cannot lay the ${kind} here`);
    }
  }
  if (r.content !== undefined && !Array.isArray(r.content)) out.push('content must be a list');
  for (const [i, it] of (Array.isArray(r.content) ? r.content : []).entries()) for (const p of contentProblems(it)) out.push(`content ${i + 1}: ${p}`);
  // Fred's rule: a board under rules.content has content unless it drew none (contentNone); every item a kind the rules allow
  if (R.content) {
    const items = Array.isArray(r.content) ? r.content : [];
    if (!items.length && r.contentNone !== true) out.push(r.contentNoRoom ? `no room for ${R.content.needOneOf.join(' / ')} content in the ${r.frame} opening on ${r.board && r.board.widthIn}x${r.board && r.board.heightIn} (none of ${CONTENT_PICK.minSizeIn} in fits)` : `no ${R.content.needOneOf.join(' / ')} content (Fred's content rule) and the recipe did not draw "none"`);
    for (const [i, it] of items.entries()) { const row = contentById(it && it.content); if (row && !featureOn(R, row.kind)) out.push(`content ${i + 1}: ${row.kind} is turned off by the rules`); }
  }
  for (const f of Array.isArray(r.features) ? r.features : []) if (f && EXTRA_FEATURES.includes(f.type) && !featureOn(R, f.type)) out.push(`feature ${f.type} is turned off by the rules`);
  for (const f of Array.isArray(r.features) ? r.features : []) if (!EXTRA_FEATURES.includes(f && f.type)) out.push(`unknown extra feature ${f && f.type}`);
  return out;
}

/** The rules checked on the BUILT board (facts measured from the real build, not the recipe): [] = fine. */
/** The app's frame notes that mean the Brick frame did not lay as picked (main/brick-panel.js FRAME notes, arch-surround.js fits). */
export const FRAME_FIT_WARNINGS = Object.freeze(['archNoJambs', 'archTooNarrow']);
export function builtRuleViolations(facts, rules = DEFAULT_RULES, recipe = null) {
  const R = normalizeRules(rules), out = [];
  // the content, as built: every item changed the board (a 0-cell item = it is not there), Fred's rule (at least one Vector /
  // Pixel / Mesh feature unless the recipe drew none), no feature type the rules turn off
  for (const m of (facts && facts.contentMeasures) || []) if (m.error || !(m.gridCells > 0)) out.push(`content ${m.i + 1} ${m.content}${m.what ? ` (${m.what})` : ''} is not on the board${m.error ? `: ${m.error}` : ' (it changed nothing)'}`);
  const built = (facts && facts.features) || {};
  if (R.content && facts && facts.features && !(recipe && recipe.contentNone === true)) {
    const want = R.content.needOneOf.map((k) => CONTENT_KINDS[k]);
    if (!want.some((t) => built[t] > 0)) out.push(`no ${R.content.needOneOf.join(' / ')} feature (Fred's content rule)`);
  }
  for (const [type, n] of Object.entries(built)) if (n > 0 && !featureOn(R, FEATURE_ID_OF_TYPE[type] || type)) out.push(`a ${FEATURE_ID_OF_TYPE[type] || type} feature, which the rules turn off`);
  const s = (facts && facts.settings) || {};
  if (!s.frameTemplate || !s.frameBars) out.push('no frame bars');
  else if (facts && facts.thickness && 'frameBarsZ' in facts.thickness && !facts.thickness.frameBarsZ) out.push(`no frame bars built (the app builds none for ${s.frameTemplate} at ${s.widthIn}x${s.heightIn})`);
  // the app's own warnings that the frame did not lay as picked (main/brick-panel.js notes): a failed board, not a quiet one
  for (const w of (facts && Array.isArray(facts.warnings) ? facts.warnings : [])) if (w && FRAME_FIT_WARNINGS.includes(w.id)) out.push(`the app warns: ${w.text}`);
  if (s.frameTemplate && !allowedFrames(R).includes(s.frameTemplate)) out.push(`frame ${s.frameTemplate} is not allowed by the rules`);
  const t = facts && facts.thickness;
  if (Number.isFinite(R.thicknessIn.max) && !(t && t.measuredIn <= R.thicknessIn.max + 1e-6)) out.push(`board thickness ${t ? t.measuredIn : '?'} in is over ${R.thicknessIn.max} in`);
  // a THROUGH spot (core/engine/build-thicken-data.js): the carved top at or past the back it is built on -- with Thicken on, the
  // shell's own back (the top offset along its normal by the shell thickness: a steep wall folds the shell through itself);
  // with Thicken off, under the stock bottom. Either way the board has a hole there: a failed board, not a note
  const th = facts && facts.thinSpots;
  if (th && th.through > 0) out.push(`${th.through} through spot${th.through === 1 ? '' : 's'}: the carved top reaches the board's back (${s.backMode && s.backMode !== 'none' ? `the ${s.backMode} back` : 'the stock bottom'}), a hole through the board`);
  // the size rule on what an item really changed (Ally 2026-12-30: a goat 1.20 x 0.09 in; Branta: a diagonal sliver of 19
  // cells inside a fair box): its area at least a minSizeIn square's, its short side (oriented, not the axis box) minSizeIn
  for (const m of (facts && facts.contentMeasures) || []) {
    const small = m && m.gridCells > 0 ? smallOf(m) : null;
    if (small) out.push(`content ${m.i + 1} ${m.content}${m.what ? ` (${m.what})` : ''} is too small to read: ${small}`);
  }
  return out;
}

// ── CONTENT TUNING (coordinator for Fred 2026-12-30; simplified after the Ally run of d9ab6f64) ───────────────────────────────
/** THE tuning numbers (declared once). Readability first: an item is judged by its own shape, never chased with knobs. An item
 *  that does not read (under CONTENT_PICK.readOverHills x the hills under it, after the Flat emboss re-seat) or is too small
 *  (smallOf) is 1. grown to its room (placement.js at scale 1), then 2. swapped for another subject (at most `swaps`), each
 *  swap placed at ITS room (its own grow) and measured; a swap is kept only when it measures better than the best the item
 *  had, else the item goes back to that best. Soften edges is NOT a readability tool: only the cure for a THROUGH spot (a
 *  hole) in an item's footprint, once, at softenCureIn; a hole that stays means a swap. Each step is a rebuild from the tuned
 *  recipe at the recipe's own carve depth (a fit lowered for an abandoned step is never carried over). */
export const CONTENT_TUNE = Object.freeze({
  rounds: 4,             // rebuilds of one board at most after its first build (then the best-measured state is kept: harness)
  softenCureIn: 0.05,    // Soften edges for an item with a through spot in its footprint (once; still a hole = swap)
  swaps: 2,              // another subject at most this many times
  spotMarginIn: 0.15,    // a through spot this close to an item's footprint box is that item's
  growMin: 1.02,         // growing less than 2 % is not a step
  better: 0.02,          // a swap must measure at least this much better (item score) to be kept
});
/** Why item measure m is too small to read (null = big enough): its changed cells' AREA under a minSizeIn square's, or its
 *  SHORT side -- the cells' extent across their main axis (W.finishMeasure orientedIn), the axis box when not measured --
 *  under minSizeIn. */
export function smallOf(m, minIn = CONTENT_PICK.minSizeIn) {
  if (!m) return null;
  const sides = Array.isArray(m.orientedIn) && m.orientedIn.every(Number.isFinite) ? m.orientedIn
    : Array.isArray(m.extentIn) && m.extentIn.every(Number.isFinite) ? m.extentIn : null;
  const why = [];
  if (Number.isFinite(m.areaIn2) && m.areaIn2 < minIn * minIn - 1e-6) why.push(`${m.areaIn2} sq in, under a ${minIn} in square's ${+(minIn * minIn).toFixed(4)}`);
  if (sides && Math.min(...sides) < minIn - 1e-6) why.push(`${sides.join(' x ')} in, under ${minIn} in across`);
  return why.length ? why.join('; ') : null;
}
const weakOf = (m, over) => Number.isFinite(m.signalOverHills) && m.signalOverHills < over;
/** The last measure of item i (W.finishMeasure: one per item; a re-seat replaces its first). */
const measureOf = (facts, i) => { const ms = ((facts && facts.contentMeasures) || []).filter((m) => m && m.i === i); return ms[ms.length - 1] || null; };
/** The through spots of the built board in item m's footprint box (its centroid +- half its extent, plus spotMarginIn). */
export function throughSpotsOf(facts, m) {
  const at = (facts && facts.thinSpots && facts.thinSpots.throughAt) || [];
  if (!m || !Array.isArray(m.centroid) || !Array.isArray(m.extentIn)) return [];
  const g = CONTENT_TUNE.spotMarginIn;
  return at.filter((p) => Math.abs(p.x - m.centroid[0]) <= m.extentIn[0] / 2 + g && Math.abs(p.y - m.centroid[1]) <= m.extentIn[1] / 2 + g);
}
/** One item's score as built (higher = reads better): not on the board = -Infinity; each hole -10; too small -5; then its
 *  signal over the hills, capped at the read line (every item that reads scores the same there). */
export function itemScore(m, holes = 0, { readOverHills = CONTENT_PICK.readOverHills } = {}) {
  if (!m || m.error || !(m.gridCells > 0)) return -Infinity;
  return -10 * holes + (smallOf(m) ? -5 : 0) + Math.min(Number(m.signalOverHills) || 0, readOverHills);
}
/** What the built board says about each content item: [{ i, measure, small, weak, through: [spots], score }] + the through
 *  spots no item holds (a frame / brick wall: reported, the tuning has no lever there). */
export function contentIssues(recipe, facts, { readOverHills = CONTENT_PICK.readOverHills } = {}) {
  const items = (recipe && Array.isArray(recipe.content)) ? recipe.content : [];
  const per = items.map((it, i) => {
    const m = measureOf(facts, i);
    const ok = m && !m.error && m.gridCells > 0;
    const through = ok ? throughSpotsOf(facts, m) : [];
    return { i, measure: m, small: ok ? smallOf(m) : null, weak: !!(ok && weakOf(m, readOverHills)), through, score: itemScore(m, through.length, { readOverHills }) };
  });
  const all = (facts && facts.thinSpots && facts.thinSpots.throughAt) || [];
  const loose = all.filter((p) => !per.some((x) => x.through.includes(p)));
  return { items: per, looseThrough: loose };
}
/** The board's score as built (the harness keeps the best-measured state): its items' scores, -10 per hole outside them, -100
 *  over the thickness rule, -20 x the share of the recipe's carve depth a fit took away (flat hills are a worse board). */
export function boardScore(recipe, facts, { rules = DEFAULT_RULES, carveZ = null } = {}) {
  const R = normalizeRules(rules), { items, looseThrough } = contentIssues(recipe, facts);
  let s = items.reduce((a, x) => a + x.score, 0) - 10 * looseThrough.length;
  const maxT = R.thicknessIn && R.thicknessIn.max, t = facts && facts.thickness;
  if (Number.isFinite(maxT) && !(t && t.measuredIn <= maxT + 1e-4)) s -= 100;
  const z0 = Number(carveZ), z1 = Number(t && t.carveZ);
  if (z0 > 0 && Number.isFinite(z1) && z1 < z0) s -= 20 * (z0 - z1) / z0;
  return s;
}
/** The state to keep of a board's builds ([{ round, recipe, score }], in order): the best score; an equal one keeps the earlier
 *  (fewer changes). The harness builds it again when it is not the last. */
export function bestState(states) {
  return (states || []).reduce((a, b) => (!a || b.score > a.score + 1e-9 ? b : a), null);
}
/** A deterministic stream for item i's swap n on `recipe` (a rebuild picks the same swap). */
const swapRng = (recipe, i, n) => rngFrom(((Number(recipe.seed) || 1) * 31 + i * 7919 + n * 104729) >>> 0 || 1);
/** The shapes the pick and the swap use: one bold silhouette (BOLD_SHAPES). */
const pickShapes = () => BOLD_SHAPES;
/** Another subject for item `it` (its row's own pick; never one it already had, `tried`), placed at its room: the new item, or
 *  null (none left). */
function swappedItem(recipe, it, i) {
  const row = contentById(it.content), tune = it.tune || {}, n = (tune.swaps || 0) + 1, rng = swapRng(recipe, i, n);
  const theme = (recipe.params && recipe.params.noiseType) || 'any';
  const was = row.pick === 'model' ? (it.model && it.model.title) : row.pick === 'shape' ? it.shape : row.pick === 'text' ? it.text : it.emoji;
  const tried = uniq([...(tune.tried || []), ...(was ? [was] : [])]);
  const fresh = (list) => list.filter((x) => !tried.includes(x));
  const { softenIn, ...plain } = it; // the new subject starts as made (no cure: it has no hole yet)
  const base = { ...plain, tune: { ...tune, swaps: n, tried } };
  let s = null;
  if (row.pick === 'emoji' || row.pick === 'photo') {
    const list = fresh(CONTENT_THEMES[theme] || CONTENT_THEMES.any).length ? fresh(CONTENT_THEMES[theme] || CONTENT_THEMES.any) : fresh(CONTENT_THEMES.any);
    if (list.length) { const emoji = pickOf(rng, list); s = row.pick === 'photo' ? { ...base, emoji, query: emojiName(emoji), photo: null, photoSeed: Math.floor(rng() * 2147483646) + 1 } : { ...base, emoji }; }
  } else if (row.pick === 'shape') { const list = fresh(pickShapes()); if (list.length) s = { ...base, shape: pickOf(rng, list), ...(it.brush ? { brush: { ...CONTENT_PICK.stampBrush } } : {}) }; }
  else if (row.pick === 'model') s = { ...base, model: null, modelSeed: Math.floor(rng() * 2147483646) + 1 }; // mesh-pick.js resolveMeshModels avoids `tried`
  else if (row.pick === 'text') { const list = fresh(CONTENT_WORDS[theme] || CONTENT_WORDS.any); if (list.length) s = { ...base, text: pickOf(rng, list) }; }
  if (!s) return null;
  // its own grow: the swap is placed at its room (scale 1), so it is measured at its best size
  const placed = placedContent(recipe, { ...s, scale: 1 }) || placedContent(recipe, s) || s;
  return { ...placed, tune: { ...s.tune, grown: true } };
}
/** An item without its tuning state (what `best` keeps). */
const bare = (it) => { const { tune, ...rest } = it; return rest; };
/**
 * The next recipe to build after `facts` (a built board), or null when there is nothing left to try:
 *   { recipe | null, actions: [what changes, per item], unresolved: [what stays wrong: the review reads it] }.
 * Pure (the harness rebuilds the board from the returned recipe; a swapped Mesh / photo is resolved by the caller first).
 * Each item keeps its best-measured version (tune.best: { item, score }); a swap that measured worse goes back to it.
 */
/** What the checks find on a board built AS COMPOSED (an idea: tune false) -- findings only, no remedy is applied or named:
 *  a through spot outside the content, an item with holes, too small, or under readOverHills x the hills. [] = nothing. */
export function ideaSafety(recipe, facts, { readOverHills = CONTENT_PICK.readOverHills } = {}) {
  const { items, looseThrough } = contentIssues(recipe, facts, { readOverHills });
  const out = [];
  if (looseThrough.length) out.push(`${looseThrough.length} through spot${looseThrough.length === 1 ? '' : 's'} outside the content (at ${looseThrough.map((p) => `${p.x}, ${p.y}`).join('; ')})`);
  for (const x of items) {
    const it = recipe.content[x.i], m = x.measure;
    if (!m || m.error || !(m.gridCells > 0)) continue;
    const why = [x.through.length ? `${x.through.length} through spot${x.through.length === 1 ? '' : 's'} in it` : null, x.small ? `small: ${x.small}` : null,
      x.weak ? `x${m.signalOverHills} the hills, under ${readOverHills}` : null].filter(Boolean);
    if (why.length) out.push(`content ${x.i + 1} ${it.content}${m.what ? ` (${m.what})` : ''}: ${why.join('; ')} (built as composed: nothing changed)`);
  }
  return out;
}
export function tuneRecipe(recipe, facts, { readOverHills = CONTENT_PICK.readOverHills } = {}) {
  const T = CONTENT_TUNE, actions = [], unresolved = [];
  const { items: issues, looseThrough } = contentIssues(recipe, facts, { readOverHills });
  if (looseThrough.length) unresolved.push(`${looseThrough.length} through spot${looseThrough.length === 1 ? '' : 's'} outside the content (at ${looseThrough.map((p) => `${p.x}, ${p.y}`).join('; ')}): no content lever there`);
  const content = (recipe.content || []).map((it, i) => {
    const x = issues[i], m = x.measure, tune = it.tune || {};
    const label = `content ${i + 1} ${it.content}${m && m.what ? ` (${m.what})` : ''}`;
    if (!m || m.error || !(m.gridCells > 0)) return it; // not on the board: the build check fails it (no lever here)
    // its best version so far (this one when it is at least as good)
    const best = tune.best && tune.best.score > x.score ? tune.best : { item: bare(it), score: x.score };
    const keep = (extra = {}) => ({ ...it, tune: { ...tune, ...extra, best } });
    const holes = x.through.length;
    if (!holes && !x.weak && !x.small) return tune.best || tune.swaps ? keep() : it;
    const why = [holes ? `${holes} through spot${holes === 1 ? '' : 's'} in it` : null, x.small ? `too small: ${x.small}` : null,
      x.weak ? `x${m.signalOverHills} the hills, under ${readOverHills}` : null].filter(Boolean).join('; ');
    if (tune.done) { unresolved.push(`${label}: still ${why}`); return it; }
    // a hole: Soften edges once (the cure), only when that is all that is wrong
    if (holes && !(Number(it.softenIn) >= T.softenCureIn - 1e-9) && !x.weak && !x.small) {
      actions.push(`${label}: Soften edges ${T.softenCureIn} in (${why})`);
      return { ...keep(), softenIn: T.softenCureIn };
    }
    // 1. grown to its room (not for a hole: size does not cure it)
    if (!holes && !tune.grown) {
      const room = placedContent(recipe, { ...it, scale: 1 });
      if (room && room.sizeIn > it.sizeIn * T.growMin) {
        actions.push(`${label}: grown ${it.sizeIn} -> ${room.sizeIn} in, its room (${why})`);
        return { ...keep({ grown: true }), at: room.at, sizeIn: room.sizeIn };
      }
    }
    // 2. another subject, at its room
    if ((tune.swaps || 0) < T.swaps) {
      const s = swappedItem(recipe, { ...it, tune: { ...tune, grown: true } }, i);
      if (s) {
        actions.push(`${label}: swapped for ${describeContent(s)} at ${s.sizeIn} in (${why})`);
        return { ...s, tune: { ...s.tune, best } };
      }
    }
    // nothing left: the best version it had (a swap that measured worse is undone), then reported
    if (best.score > x.score + T.better) {
      actions.push(`${label}: back to its best (${describeContent(best.item)}, score ${+best.score.toFixed(3)} > ${+x.score.toFixed(3)})`);
      return { ...best.item, tune: { ...tune, best, done: true } };
    }
    unresolved.push(`${label}: still ${why} after ${[tune.grown ? 'growing' : null, tune.swaps ? `${tune.swaps} swap${tune.swaps === 1 ? '' : 's'}` : null, Number(it.softenIn) > 0 ? `Soften edges ${it.softenIn} in` : null].filter(Boolean).join(', ') || 'no step'}`);
    return keep({ done: true });
  });
  if (!actions.length) return { recipe: null, actions, unresolved };
  const wasGenerated = !recipe.description || recipe.description === describeRecipe(recipe);
  const out = { ...recipe, content };
  if (wasGenerated && recipe.description) out.description = describeRecipe(out);
  return { recipe: out, actions, unresolved };
}

/** The build qualities: 'preview' = the fast idea build (a coarser display grid, small PNGs, no project file: the preview
 *  grid must never reach a saved board); 'full' = the board's own resolution and the large renders. */
export const QUALITIES = Object.freeze({
  preview: Object.freeze({ spacing: 0.1, shot3d: [600, 450], shot2d: 360, writeProject: false }),
  full: Object.freeze({ spacing: null, shot3d: [1200, 900], shot2d: 900, writeProject: true }),
});

/** The repo's rules (rules.json), the default of every function above (read last: normalizeRules reads the content tables). */
export const DEFAULT_RULES = Object.freeze(loadRules());
