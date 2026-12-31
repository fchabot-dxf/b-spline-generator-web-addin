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
import { STAMP_SHAPES } from '../../bspline-frame-builder/b-spline-gen/html/core/height/brush.js';
import { FONT_MAP } from '../../bspline-frame-builder/b-spline-gen/html/editor/editor-fonts.js';
import { placeItem, PLACEMENT } from './placement.js';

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
  return { frames: lists(raw && raw.frames), board: { widthIn: range(b.widthIn), heightIn: range(b.heightIn) },
    thicknessIn: { max: t.max === undefined || t.max === null ? NaN : Number(t.max) } };
}
/** The repo's rules (rules.json), the default of every function below. */
export const DEFAULT_RULES = Object.freeze(loadRules());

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
  const bad = rulesProblems(rules);
  if (bad.length) throw new Error(`rules: ${bad.join('; ')}`);
  const rng = rngFrom(seed), V = VARIETY, T = V.terrain;
  const board = randomBoard(rng, rules);
  const frame = randomFrame(rng, rules);
  const params = { seed: Math.floor(rng() * 99999), noiseType: pickOf(rng, T.noiseType), symmetry: pickOf(rng, T.symmetry) };
  // the board's thickness = the stock's Carve depth (STOCK DIMENSIONS carveZ): the rules' maximum, the deepest relief allowed
  if (Number.isFinite(rules.thicknessIn.max)) params.carveZ = rules.thicknessIn.max;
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
  const recipe = { name: name || `${WEEKLY_PREFIX}idea ${seed}`, description: '', base: 'new', seed: Math.floor(rng() * 2147483646) + 1, board, frame, params, bricks };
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

/**
 * THE content table: every way a weekly board gets a Vector / Pixel / Mesh feature, ONE row each, applied in the app by ONE
 * page-side mechanism (harness.mjs CONTENT_APPLIERS, keyed by `apply`) through the app's own code paths:
 *   kind     the rule's kind (CONTENT_KINDS)          apply    the harness applier
 *   pick     what the item names ('emoji' | 'shape' | 'text'), and where its choices come from
 *   aspect   the item's box width / height for placement.js (a word is wide: per letter)
 *   how      the app path it goes through (the review / design doc reads it)
 *   available false = declared but not usable headless / offline yet (`why`): never picked
 * An item in a recipe: { content: <row id>, emoji | shape | text, font?, spot?, scale?, at: [X, Y], sizeIn, seat?, brush? }
 * (at / sizeIn: placement.js, written into the recipe so an edit is a changed number; seat: the card's Sits on the board chip,
 * core/stamp/pass-fields.js SEAT_CHIPS; brush: the Stamp's brush for this one stamp).
 */
export const CONTENT = Object.freeze([
  Object.freeze({ id: 'pixel-emoji', kind: 'pixel', apply: 'pixelIcon', pick: 'emoji', aspect: () => 1,
    how: 'the icon library pick (main/height-panel.js placeHeightIcon -> editor-emoji-burn.js burnLibraryIcon): the Noto picture from the asset site, its brightness as height' }),
  Object.freeze({ id: 'pixel-stamp', kind: 'pixel', apply: 'pixelStamp', pick: 'shape', aspect: () => 1,
    how: "'+ Pixel' then the Stamp tool (main/height-panel.js stampHeight): one dab of a BRUSH_TIPS stamp shape" }),
  Object.freeze({ id: 'pixel-text', kind: 'pixel', apply: 'pixelText', pick: 'text', aspect: (it) => 0.62 * String(it.text || '').length,
    how: "the Pixel Text tool's bake (main/height-panel.js placeHeightText -> editor-pixel-text.js bakePixelText)" }),
  Object.freeze({ id: 'vector-shape', kind: 'vector', apply: 'vectorShape', pick: 'shape', aspect: () => 1,
    how: "'+ Vector' then the SVG import (main/stamp/svg-source.js importSvgIntoLayer) of the stamp shape's declared outline (BRUSH_TIPS rings)" }),
  Object.freeze({ id: 'vector-emoji', kind: 'vector', apply: 'vectorEmoji', pick: 'emoji', aspect: () => 1,
    how: "'+ Vector', an emoji text, then 'Burn in as Vector' with the Noto look (editor-emoji-burn.js burnEmojiText): the picture's shapes as Vector, carved as their silhouette" }),
  Object.freeze({ id: 'vector-text', kind: 'vector', apply: 'vectorText', pick: 'text', aspect: (it) => 0.62 * String(it.text || '').length,
    how: "'+ Vector' then the SVG import of a <text> in one of the editor's fonts (FONT_MAP)" }),
  Object.freeze({ id: 'mesh-library', kind: 'mesh', apply: 'meshLibrary', pick: 'model', aspect: () => 1, available: false,
    why: 'the Mesh libraries (core/stl/libraries.js: Smithsonian, SMK) are online downloads and the repo bundles no model',
    how: "'+ Mesh' then a library model (main/stl-panel.js)" }),
]);
export const contentById = (id) => CONTENT.find((c) => c.id === id) || null;
/** The other feature types a recipe may add (`features: [{ type }]`, '+ <type>' with the app's own defaults): not content
 *  under Fred's rule, part of "everything the app can do" (main/layer-stack.js FEATURE_TYPES). */
export const EXTRA_FEATURES = Object.freeze(['lattice']);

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
      : row.pick === 'text' ? `the word ${item.text}` : an(String(item.name || 'model'));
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
    ...(Array.isArray(r.content) && r.content.length ? [`content: ${r.content.map((it) => `${it.content} ${it.emoji || it.shape || it.text || ''} ${it.sizeIn} in at ${(it.at || []).join(', ')}${it.seat ? `, ${it.seat}` : ''}`).join(' · ')}`] : []),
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
  for (const f of Array.isArray(r.features) ? r.features : []) if (!EXTRA_FEATURES.includes(f && f.type)) out.push(`unknown extra feature ${f && f.type}`);
  return out;
}

/** The rules checked on the BUILT board (facts measured from the real build, not the recipe): [] = fine. */
export function builtRuleViolations(facts, rules = DEFAULT_RULES) {
  const R = normalizeRules(rules), out = [];
  const s = (facts && facts.settings) || {};
  if (!s.frameTemplate || !s.frameBars) out.push('no frame bars');
  if (s.frameTemplate && !allowedFrames(R).includes(s.frameTemplate)) out.push(`frame ${s.frameTemplate} is not allowed by the rules`);
  const t = facts && facts.thickness;
  if (Number.isFinite(R.thicknessIn.max) && !(t && t.measuredIn <= R.thicknessIn.max + 1e-6)) out.push(`board thickness ${t ? t.measuredIn : '?'} in is over ${R.thicknessIn.max} in`);
  return out;
}

/** The build qualities: 'preview' = the fast idea build (a coarser display grid, small PNGs, no project file: the preview
 *  grid must never reach a saved board); 'full' = the board's own resolution and the large renders. */
export const QUALITIES = Object.freeze({
  preview: Object.freeze({ spacing: 0.1, shot3d: [600, 450], shot2d: 360, writeProject: false }),
  full: Object.freeze({ spacing: null, shot3d: [1200, 900], shot2d: 900, writeProject: true }),
});
