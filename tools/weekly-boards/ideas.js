// Weekly boards, IDEA FIRST (Fred 2026-12-31: "one idea per board"; .evidence/weekly-content/DESIGN-IDEAS.md).
//
// An IDEA RECIPE is one titled idea and the settings chosen to serve it -- what the Wednesday task's model writes, and what
// this module turns into the plain recipe the harness builds (recipes.js shape):
//
//   { title, concept,                     the idea: a short title + one line saying what the board shows and why it works
//     source: 'seed' | 'proposer' | 'pick', from?, closest?   where it came from (IDEA_SOURCES), the board it grew from, the
//                                         saved board of Fred's it is nearest to (the contact sheet pairs them)
//     board, frame,                       as in a recipe
//     terrain: <TERRAIN_MOODS id>,        the hills' mood (the hills serve the idea: calm under a subject)
//     params: { carveZ?, noiseType, ... }  carveZ: the idea's own carve height (within the rules), else the board size's
//                                         (recipes.js CARVE_HEIGHT: "smaller boards do need shorter height") -- never
//                                         the rules' maximum by default
//     bricks?, features?,
//     content: [ items ] }                as in a recipe, with three idea-only ways to say where / what:
//        spot + scale                     placed in the opening (placement.js), as the random week does
//        anchor: { fanCentre, near, lift }  on the European fan wall's fan centre nearest \`near\` (placement.js fanCentres),
//                                         moved up \`lift\` x sizeIn (a shell's hinge on the fan's hinge)
//        modelRef: { source, id }         a Mesh model named by the idea (mesh-pick.js modelFromCatalog), not drawn by seed
//        turnDeg                          a Mesh turned about the board's normal after it is laid flat (harness.mjs)
//
// An idea is built as composed: no content tuning (recipe.tune false: no grow, no swap); Fred's rules are still checked, the
// size / hole checks stay as SAFETY reports. Pure: no DOM, no network.
import { recipeProblems, placedContent, contentById, DEFAULT_RULES, normalizeRules, describeRecipe, carveHeightFor } from './recipes.js';
import { fanCentres } from './placement.js';
import { modelFromCatalog } from './mesh-pick.js';
import { SEED_IDEAS, SCALLOP_IDEAS } from './idea-library.js';
import { REMOVED_FILTERS } from '../../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';

/** A REMOVED filter an idea (or an older recipe, e.g. the creations' 'cracked') names -> the live one it is built with: the app's
 *  own rule (core/noise/index.js REMOVED_FILTERS: "use the next filter"), except where a live filter IS the idea's look
 *  (advisor 2026-12-31: Cracked Earth -> Cracked Rock). The compiled recipe records the repair (idea.repaired). */
export const FILTER_REPAIRS = Object.freeze({
  ...Object.fromEntries(Object.entries(REMOVED_FILTERS).map(([id, r]) => [id, r.next])),
  cracked: 'crackedRock',
});

export const IDEA_SOURCES = Object.freeze(['seed', 'proposer', 'pick']);

/**
 * THE terrain moods: the hills' settings an idea names in one word (params written after them win). NOT APPROVED numbers --
 * Fred is being asked; this table is the one place to change them. MEASURED 2026-12-31 (Ally, bare builds of week 20261231
 * #8, eroded seed 56106): mapZoom 2 = clearly calmer (a few broad slopes, best); mapZoom 0.4 = busier; density 0.3 = BUSIER
 * (lower density = more bumps); textureStrength 0.06 + peakShape 0.2 = slightly smoother (Fred's own: papa 0.05 / 0.2, Jean
 * 0.08 / 0.2). The random week's VARIETY ranges (mapZoom 0.7-1.6, density 0.6-1, peakShape 1-3.5, texture strength never
 * set = 1) sit on the busy side ("too dense": too many bumps packed together).
 */
export const TERRAIN_MOODS = Object.freeze({
  calm: Object.freeze({ mapZoom: 2, density: 1, peakShape: 0.2, textureStrength: 0.06 }), // under a subject: broad slopes
  soft: Object.freeze({ mapZoom: 1.5, density: 1, peakShape: 0.5, textureStrength: 0.3 }), // a little more ground, still quiet
  lively: Object.freeze({ mapZoom: 1, density: 1, peakShape: 1.2, textureStrength: 1 }), // the hills ARE the idea (a landscape)
});

/** The named lists generate.mjs --ideas builds. */
export const IDEA_LISTS = Object.freeze({ scallop: SCALLOP_IDEAS, seed: SEED_IDEAS });

/** Whether \`x\` is an idea recipe (a title and a concept, not yet a built recipe). */
export const isIdea = (x) => !!(x && typeof x === 'object' && typeof x.title === 'string' && typeof x.concept === 'string' && !x.idea);

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return (h % 2147483646) + 1; };

/** Where an anchored item goes: [X, Y] board inches, or null (no such fan on this board). */
export function anchorAt(recipe, item) {
  const a = item.anchor;
  if (!a || !('fanCentre' in a)) return null;
  const fans = fanCentres(recipe);
  if (!fans.length) return null;
  const [nx, ny] = Array.isArray(a.near) ? a.near : [0, 0];
  const f = fans.slice().sort((p, q) => Math.hypot(p.at[0] - nx, p.at[1] - ny) - Math.hypot(q.at[0] - nx, q.at[1] - ny))[0];
  const lift = (Number(a.lift) || 0) * (Number(item.sizeIn) || 0);
  return [+f.at[0].toFixed(3), +(f.at[1] + lift).toFixed(3)];
}

/** One idea item -> a recipe item (its place and its model resolved), or { error }. */
function ideaItem(recipe, it) {
  const row = contentById(it && it.content);
  if (!row) return { error: `unknown content ${it && it.content}` };
  let out = { ...it };
  if (it.modelRef) {
    const model = modelFromCatalog(it.modelRef);
    if (!model) return { error: `model ${it.modelRef.source}:${it.modelRef.id} is not in the catalog (or not CC0 / public domain)` };
    delete out.modelRef;
    out.model = model;
  }
  if (it.anchor) {
    const at = anchorAt(recipe, it);
    if (!at) return { error: `anchor ${JSON.stringify(it.anchor)}: no fan centre on this board (the wall is not the European fan, or it lays nothing)` };
    out.at = at;
  } else if (!Array.isArray(it.at)) {
    const p = placedContent(recipe, { ...out, spot: it.spot || 'centre', scale: it.scale ?? 0.85 });
    if (!p) return { error: `no room for ${row.id} at ${it.spot || 'centre'}` };
    out = p;
  }
  return { item: out };
}

/** The idea as a plain recipe (recipes.js shape) + { problems } of the idea itself (detection only). */
export function compileIdea(idea, rules = DEFAULT_RULES) {
  const problems = [];
  if (!(typeof idea.title === 'string' && idea.title.trim())) problems.push('title missing');
  if (!(typeof idea.concept === 'string' && idea.concept.trim())) problems.push('concept missing (one line: what the board shows)');
  if (idea.source && !IDEA_SOURCES.includes(idea.source)) problems.push(`unknown source ${idea.source}`);
  if (idea.terrain && !TERRAIN_MOODS[idea.terrain]) problems.push(`unknown terrain mood ${idea.terrain}`);
  const p = idea.params || {};
  const own = p.carveZ !== undefined && p.carveZ !== null;
  const repaired = p.noiseType && FILTER_REPAIRS[p.noiseType] ? { from: p.noiseType, to: FILTER_REPAIRS[p.noiseType] } : null;
  if (own && !Number.isFinite(Number(p.carveZ))) problems.push(`params.carveZ ${p.carveZ} is not a number`);
  const carveZ = own ? Number(p.carveZ) : carveHeightFor(idea.board, rules);
  const recipe = {
    name: idea.name || `idea ${idea.title}`,
    description: `${idea.title}: ${idea.concept}`,
    idea: { title: idea.title, concept: idea.concept, source: idea.source || 'seed', ...(idea.from ? { from: idea.from } : {}), ...(idea.closest ? { closest: idea.closest } : {}), ...(idea.terrain ? { terrain: idea.terrain } : {}), carve: own ? 'own' : 'board size', ...(repaired ? { repaired } : {}) },
    base: 'new',
    seed: idea.seed ?? hash(idea.title),
    board: idea.board,
    frame: idea.frame,
    params: { ...(TERRAIN_MOODS[idea.terrain] || {}), ...p, ...(carveZ != null ? { carveZ } : {}), ...(repaired ? { noiseType: repaired.to } : {}) },
    bricks: idea.bricks || null,
    ...(Array.isArray(idea.features) && idea.features.length ? { features: idea.features } : {}),
    content: [],
    ...(idea.contentNone ? { contentNone: true } : {}),
    tune: false,
  };
  for (const [i, it] of (idea.content || []).entries()) {
    const r = ideaItem(recipe, it);
    if (r.error) problems.push(`content ${i + 1}: ${r.error}`);
    else recipe.content.push(r.item);
  }
  return { recipe, problems };
}

/** Detection only: what is wrong with an idea (its own shape, then Fred's rules on the recipe it builds); [] = buildable. */
export function ideaProblems(idea, rules = DEFAULT_RULES) {
  const { recipe, problems } = compileIdea(idea, rules);
  return [...problems, ...recipeProblems(recipe, normalizeRules(rules))];
}

/** The idea's recipe; throws with every problem when it is not buildable. */
export function ideaRecipe(idea, rules = DEFAULT_RULES) {
  const bad = ideaProblems(idea, rules);
  if (bad.length) throw new Error(`idea "${idea.title}": ${bad.join('; ')}`);
  return compileIdea(idea, rules).recipe;
}

/** The general phrase of an idea's settings (describeRecipe), for the review's small print under the idea's own words. */
export const ideaSettingsPhrase = (recipe) => describeRecipe({ ...recipe, description: '' });
