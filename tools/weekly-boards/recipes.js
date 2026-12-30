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
const ANATOMY_WORDS = Object.freeze({ gaunt: 'a gaunt body', back: 'a back', elder: 'an old body' });

/** The GENERAL idea of a board, a short phrase (Fred 2026-12-29: "Hourglass with an owl and a stone frame", not a settings
 *  spec) -- the review card's title. A recipe's own `description` (the scheduled task's words) wins over this. */
export function describeRecipe(r) {
  const p = r.params || {}, b = r.bricks, withs = [];
  const shape = templateName(r.frame) || 'Board';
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
