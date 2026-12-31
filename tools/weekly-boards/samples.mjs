#!/usr/bin/env node
// Weekly boards: the CONTENT candidates sheet (design step, .evidence/weekly-content/DESIGN.md): 9 boards side by side, each a
// candidate way to give a board its Vector / Pixel content -- the same board with the three "Sits on the board" seats, Pixel vs
// Vector of one emoji, a stamp shape, a Vector shape, two kinds in an hourglass's two chambers, a word in Vector over a brick
// frame, a Lattice with a small accent -- built in the real app (harness.mjs), with each item MEASURED (what it changed in the
// heights against the hills under it: harness.mjs W.finishMeasure).
//
//   node tools/weekly-boards/samples.mjs --out <dir> [--quality preview|full] [--rules <rules.json>] [--recipes-only]
//
// Writes <dir>/recipes.json (plain recipes: rebuild one with generate.mjs --recipe), the previews, review.html, contact.png and
// <dir>/measures.json (one row per content item: signal vs hills / grain).
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomRecipe, placedContent, describeRecipe, recipeProblems, loadRules, RULES_FILE } from './recipes.js';

/** The candidates: [label, base seed, overrides, content items, extra features]. The base seed gives a real random recipe's
 *  terrain (the variety table), the overrides pin what the comparison needs. */
const BOARD = { widthIn: 6, heightIn: 9 };
export const CANDIDATES = Object.freeze([
  ['A centrepiece: Pixel emoji, Smooth (the new-layer seat)', 101, { frame: 'template_1', board: BOARD, noiseType: 'reef', bricks: null },
    [{ content: 'pixel-emoji', emoji: '🐟', spot: 'centre', scale: 0.85, seat: 'smooth' }]],
  ['B the same, Flat emboss', 101, { frame: 'template_1', board: BOARD, noiseType: 'reef', bricks: null },
    [{ content: 'pixel-emoji', emoji: '🐟', spot: 'centre', scale: 0.85, seat: 'flat' }]],
  ['C the same, Textured', 101, { frame: 'template_1', board: BOARD, noiseType: 'reef', bricks: null },
    [{ content: 'pixel-emoji', emoji: '🐟', spot: 'centre', scale: 0.85, seat: 'textured' }]],
  ['D the same emoji in Vector (its silhouette)', 101, { frame: 'template_1', board: BOARD, noiseType: 'reef', bricks: null },
    [{ content: 'vector-emoji', emoji: '🐟', spot: 'centre', scale: 0.85 }]],
  ['E a Pixel stamp shape (0.25 in, hard edge)', 202, { frame: 'template_15', board: { widthIn: 6, heightIn: 9 }, noiseType: 'simplex', bricks: null },
    [{ content: 'pixel-stamp', shape: 'star', spot: 'centre', scale: 0.85, brush: { amountIn: 0.25, hardness: 0.9 } }]],
  ['F a Vector shape', 303, { frame: 'template_20', board: { widthIn: 7, heightIn: 10 }, noiseType: 'moon', bricks: null },
    [{ content: 'vector-shape', shape: 'crescent', spot: 'centre', scale: 0.85 }]],
  ['G two kinds, one per chamber: Vector emoji + Pixel text', 404, { frame: 'template_1', board: { widthIn: 6, heightIn: 10 }, noiseType: 'eroded', bricks: null },
    [{ content: 'vector-emoji', emoji: '🍁', spot: 'upper', scale: 0.8 }, { content: 'pixel-text', text: 'OAK', spot: 'lower', scale: 0.8 }]],
  ['H a word in Vector inside a brick frame', 505, { frame: 'template_6', board: { widthIn: 7, heightIn: 10 }, noiseType: 'reef',
    bricks: { wall: 'none', framePreset: 'plain_soldier_1', size: { wall: 1.25, frame: 1.25 }, finish: 'new', corners: null, seed: 11 } },
    [{ content: 'vector-text', text: 'SEA', font: 'Georgia', spot: 'centre', scale: 0.9 }]],
  ['I a Lattice + a small Pixel accent', 606, { frame: 'template_3', board: { widthIn: 6, heightIn: 9 }, noiseType: 'stone', bricks: null },
    [{ content: 'pixel-emoji', emoji: '🦉', spot: 'upper', scale: 0.5 }], [{ type: 'lattice' }]],
]);

/** The candidates as recipes (placed: at / sizeIn written in). */
/** A dev tool (the weekly 12 carry the random content now): the candidates pin their own content, so no random content draw,
 *  and every feature they compare is on. */
export function sampleRules(rules) {
  const F = (rules && rules.features) || {};
  return { ...rules, content: null, features: { ...F, never: [], only: [], on: { ...(F.on || {}), lattice: true } } };
}
export function candidateRecipes(rules) {
  rules = sampleRules(rules);
  return CANDIDATES.map(([label, seed, over, items, features], i) => {
    const r = randomRecipe(seed, { rules, name: `content sample ${String(i + 1).padStart(2, '0')}` });
    const { noiseType, ...rest } = over;
    const params = { ...r.params, noiseType };
    delete params.anatomy; delete params.plant; // the comparison is the content: no Anatomy / Plant texture on top
    const recipe = { ...r, ...rest, params };
    recipe.content = items.map((it) => {
      const p = placedContent(recipe, it);
      if (!p) throw new Error(`${label}: ${it.content} does not fit`);
      return p;
    });
    if (features) recipe.features = features;
    recipe.description = `${label.split(' ')[0]}: ${describeRecipe(recipe)}`;
    recipe.candidate = label;
    const bad = recipeProblems(recipe, rules);
    if (bad.length) throw new Error(`${label}: ${bad.join('; ')}`);
    return recipe;
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  const args = process.argv.slice(2), val = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const out = val('--out');
  if (!out) { console.error('usage: samples.mjs --out <dir> [--quality preview|full] [--rules <rules.json>] [--recipes-only]'); process.exit(2); }
  const rulesFile = path.resolve(val('--rules', fileURLToPath(RULES_FILE)));
  const recipes = candidateRecipes(loadRules(rulesFile));
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'recipes.json'), JSON.stringify(recipes, null, 1));
  for (const r of recipes) console.log(`${r.name}  ${r.description}\n   ${r.content.map((c) => `${c.content} ${c.emoji || c.shape || c.text} ${c.sizeIn} in at ${c.at}`).join(' · ')}`);
  if (args.includes('--recipes-only')) process.exit(0);
  const { generateBoards } = await import('./generate.mjs');
  const results = await generateBoards(recipes, { out, quality: val('--quality', 'preview'), verify: false, sheet: true, contact: true, rulesFile });
  const measures = results.map((r, i) => ({ n: i + 1, candidate: recipes[i].candidate, ok: r.ok, error: r.ok ? null : r.error,
    features: r.ok ? r.facts.features : null, contentMeasures: r.ok ? r.facts.contentMeasures : null, pageErrors: r.ok ? r.facts.pageErrors : null, toasts: r.ok ? r.facts.toasts : null }));
  writeFileSync(path.join(out, 'measures.json'), JSON.stringify(measures, null, 1));
  for (const m of measures) {
    console.log(`#${m.n} ${m.candidate}: ${m.ok ? JSON.stringify(m.features) : `FAILED ${m.error}`}`);
    for (const c of m.contentMeasures || []) console.log(`   ${c.content} ${c.what || ''}${c.seat ? ` (${c.seat})` : ''}: signal ${c.signalIn} in, hills ${c.hillsRangeIn} in, grain ${c.grainRangeIn} in -> x${c.signalOverHills} of hills, x${c.signalOverGrain} of grain; ${c.gridCells} cells, centroid ${c.centroid} (aimed ${c.at})${c.error ? ` ERROR ${c.error}` : ''}`);
  }
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}
