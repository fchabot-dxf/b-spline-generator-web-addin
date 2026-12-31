// @vitest-environment node
/**
 * Weekly boards: the content tuning, simplified after the Ally run of d9ab6f64 (coordinator for Fred 2026-12-30: "the tuning is
 * hurting the boards"). Readability first -- an item is judged by its own shape, not chased with knobs: a weak or too-small item
 * is grown to its room, then swapped (each swap at its own room, kept only when it measures better, else back to the best);
 * Soften edges only cures a hole (once, 0.05 in; a hole that stays = a swap); no height raise. Size by AREA and by the short
 * side ACROSS the item's own axis (a diagonal sliver fails). The board kept is the best-measured state, at the recipe's own carve
 * depth unless the 1.25 in rule needed less. The pick starts bold: bold Stamp shapes, compact flat Mesh models.
 */
import { describe, it, expect } from 'vitest';
import { builtRuleViolations, tuneRecipe, contentIssues, placedContent, recipeProblems, normalizeRules, DEFAULT_RULES, CONTENT_TUNE,
  CONTENT_PICK, smallOf, boardScore, bestState, BOLD_SHAPES, BOLD_MIN, CONTENT_SHAPES, shapeBoldness, randomRecipes } from '../tools/weekly-boards/recipes.js';
import { resolveMeshModels, pickMeshModel } from '../tools/weekly-boards/mesh-pick.js';
import { SMK_SOURCE } from '../bspline-frame-builder/b-spline-gen/html/core/stl/smk.js';
import { SMITHSONIAN_SOURCE } from '../bspline-frame-builder/b-spline-gen/html/core/stl/smithsonian.js';

const rules = normalizeRules({ ...DEFAULT_RULES, content: { needOneOf: ['vector', 'pixel', 'mesh'], combinations: true, noneChance: 'rare', bricks: 'free', on: {} }, features: { never: ['plot'] } });
const BASE = { name: 'weekly tune test', base: 'new', seed: 4242, board: { widthIn: 7, heightIn: 10 }, frame: 'template_1', params: { seed: 777, noiseType: 'stone', carveZ: 1.25 } };
// two items as pickContent lays them (upper / lower halves, scale 0.8): a Pixel emoji and a Mesh model
const OWL = placedContent(BASE, { content: 'pixel-emoji', emoji: '🦉', spot: 'upper', scale: 0.8, seat: 'smooth' });
const GOAT = placedContent(BASE, { content: 'mesh-library', model: { source: 'smk', id: 'KAS1', title: 'Goat', licence: 'Public Domain', url: 'https://api.smk.dk/3d/KAS1.stl', tile: { id: 'KAS1' } }, modelSeed: 99, spot: 'lower', scale: 0.8 });
const RECIPE = { ...BASE, content: [OWL, GOAT] };
// a measure as W.finishMeasure writes it (board inches, +Y up)
const measure = (i, it, over = {}) => ({ i, content: it.content, what: it.emoji || (it.model && it.model.title) || it.shape || null, seat: it.seat || null, at: it.at, sizeIn: it.sizeIn,
  gridCells: 400, cellIn: 0.05, centroid: it.at, extentIn: [it.sizeIn, it.sizeIn], orientedIn: [it.sizeIn, it.sizeIn], areaIn2: +(0.6 * it.sizeIn * it.sizeIn).toFixed(4),
  signalIn: 0.8, hillsRangeIn: 0.2, signalOverHills: 4, ...over });
const facts = (measures, { through = [], measuredIn = 1.2, carveZ = 1.25 } = {}) => ({ features: { height: 1, stl: 1 }, contentMeasures: measures,
  settings: { frameTemplate: 'template_1', frameBars: true, backMode: 'shell', widthIn: 7, heightIn: 10 }, thickness: { measuredIn, carveZ, frameBarsZ: [-1, 0.8] },
  thinSpots: { total: through.length, through: through.length, thin: 0, throughAt: through } });
const fine = (r) => r.content.map((it, i) => measure(i, it));
const with0 = (r, over) => { const ms = fine(r); ms[0] = measure(0, r.content[0], over); return ms; };
const WEAK = { signalIn: 0.35, hillsRangeIn: 0.3, signalOverHills: 1.1667 };

describe('weekly boards: the build check fails a hole and an item too small to read', () => {
  it('a THROUGH spot (the top at the board\'s back, build-thicken-data.js) fails the board; none = as before', () => {
    expect(builtRuleViolations(facts(fine(RECIPE)), rules, RECIPE)).toEqual([]);
    const v = builtRuleViolations(facts(fine(RECIPE), { through: [{ x: 0.1, y: 2, pastIn: 0.04 }] }), rules, RECIPE);
    expect(v.join()).toMatch(/1 through spot: the carved top reaches the board's back \(the shell back\), a hole through the board/);
  });

  it('size by AREA and by the short side ACROSS its own axis: a diagonal sliver with a fair box fails (Ally #10 Branta, 19 cells)', () => {
    const ms = fine(RECIPE);
    ms[1] = { ...ms[1], gridCells: 19, extentIn: [0.95, 0.95], orientedIn: [1.34, 0.07], areaIn2: 0.0475 };
    const v = builtRuleViolations(facts(ms), rules, RECIPE).join();
    expect(v).toMatch(/content 2 mesh-library \(Goat\) is too small to read: 0.0475 sq in, under a 0.75 in square's 0.5625; 1.34 x 0.07 in, under 0.75 in across/);
    expect(smallOf({ areaIn2: 0.6, orientedIn: [1.2, 0.76] })).toBe(null);
    expect(smallOf({ areaIn2: 0.48, orientedIn: [0.7, 0.69] })).toMatch(/0.48 sq in/); // Ally #4: 0.69 x 0.7 in
    expect(smallOf({ areaIn2: 0.7, extentIn: [1.2, 0.09] })).toMatch(/1.2 x 0.09 in/); // no oriented extent: the axis box
  });
});

describe('weekly boards: tuneRecipe -- grow, then swap; never a height raise', () => {
  it('a board whose content reads and holds no hole is left as it is', () => {
    expect(tuneRecipe(RECIPE, facts(fine(RECIPE)))).toEqual({ recipe: null, actions: [], unresolved: [] });
  });

  it('a weak item: grown to its room, then swapped for another subject placed at ITS room; no height field ever', () => {
    const room = placedContent(RECIPE, { ...OWL, scale: 1 });
    expect(room.sizeIn).toBeGreaterThan(OWL.sizeIn * 1.02);
    const t1 = tuneRecipe(RECIPE, facts(with0(RECIPE, WEAK)));
    expect(t1.recipe.content[0]).toMatchObject({ sizeIn: room.sizeIn, at: room.at, emoji: '🦉', tune: { grown: true } });
    expect(t1.recipe.content[1]).toEqual(GOAT); // the other item untouched
    // still weak once grown: the next step is a swap (d9ab6f64 raised its height here)
    const t2 = tuneRecipe(t1.recipe, facts(with0(t1.recipe, WEAK)));
    const s = t2.recipe.content[0];
    expect(s.content).toBe('pixel-emoji');
    expect(s.emoji).not.toBe('🦉');
    expect(s.sizeIn).toBe(placedContent(RECIPE, { ...s, scale: 1 }).sizeIn); // its own grow
    expect(s.tune).toMatchObject({ swaps: 1, tried: ['🦉'], grown: true });
    expect(s.tune.best.item.emoji).toBe('🦉');
    for (const it of [t1, t2].flatMap((t) => t.recipe.content)) { expect(it.reliefIn).toBeUndefined(); expect(it.softenIn).toBeUndefined(); }
    expect(recipeProblems(t2.recipe, rules)).toEqual([]);
  });

  it('a swap is kept only when it measures better: worse, and no swap left -> back to the best it had', () => {
    const t1 = tuneRecipe(RECIPE, facts(with0(RECIPE, WEAK)));
    const t2 = tuneRecipe(t1.recipe, facts(with0(t1.recipe, WEAK)));
    // the swap measured worse (x0.82 against x1.1667, Ally #8): with swaps used up the owl comes back, grown, and is not tried again
    const spent = { ...t2.recipe, content: [{ ...t2.recipe.content[0], tune: { ...t2.recipe.content[0].tune, swaps: CONTENT_TUNE.swaps } }, GOAT] };
    const t3 = tuneRecipe(spent, facts(with0(spent, { signalOverHills: 0.82 })));
    expect(t3.recipe.content[0]).toMatchObject({ emoji: '🦉', sizeIn: t1.recipe.content[0].sizeIn, tune: { done: true } });
    expect(t3.actions.join()).toMatch(/back to its best/);
    // built again as the best: it is reported, nothing more is tried
    const t4 = tuneRecipe(t3.recipe, facts(with0(t3.recipe, WEAK)));
    expect(t4.recipe).toBe(null);
    expect(t4.unresolved.join()).toMatch(/content 1 pixel-emoji \(🦉\): still x1.1667 the hills, under 2/);
    // a swap that READS is simply kept
    const t5 = tuneRecipe(t2.recipe, facts(fine(t2.recipe)));
    expect(t5.recipe).toBe(null);
    expect(t5.unresolved).toEqual([]);
  });

  it('a Mesh too small: grown, then another model at its room (a swap avoids the title it had)', () => {
    const thin = (r) => { const ms = fine(r); ms[1] = measure(1, r.content[1], { orientedIn: [1.2, 0.09], areaIn2: 0.1 }); return ms; };
    const t1 = tuneRecipe(RECIPE, facts(thin(RECIPE)));
    expect(t1.recipe.content[1].tune).toMatchObject({ grown: true });
    const t2 = tuneRecipe(t1.recipe, facts(thin(t1.recipe)));
    expect(t2.recipe.content[1]).toMatchObject({ content: 'mesh-library', model: null, tune: { swaps: 1, tried: ['Goat'], grown: true } });
    expect(t2.actions.join()).toMatch(/content 2 mesh-library \(Goat\): swapped .*too small/);
  });

  it('a hole: Soften edges once at 0.05 in, then a swap (never 0.1 / 0.2); a hole outside every item is reported', () => {
    const spot = { x: OWL.at[0] + 0.2, y: OWL.at[1] - 0.1, pastIn: 0.03 };
    const t1 = tuneRecipe(RECIPE, facts(fine(RECIPE), { through: [spot] }));
    expect(t1.recipe.content[0].softenIn).toBe(CONTENT_TUNE.softenCureIn);
    expect(CONTENT_TUNE.softenCureIn).toBe(0.05);
    const t2 = tuneRecipe(t1.recipe, facts(fine(t1.recipe), { through: [spot] }));
    expect(t2.recipe.content[0].emoji).not.toBe('🦉');
    expect(t2.recipe.content[0].softenIn).toBeUndefined();
    const far = { x: -3.3, y: -4.8, pastIn: 0.02 };
    expect(contentIssues(RECIPE, facts(fine(RECIPE), { through: [far] })).looseThrough).toEqual([far]);
    expect(tuneRecipe(RECIPE, facts(fine(RECIPE), { through: [far] })).unresolved.join()).toMatch(/1 through spot outside the content/);
  });

  it('the swap is the same on a rebuild (seeded by the recipe), and the read line is CONTENT_PICK.readOverHills', () => {
    expect(CONTENT_PICK.readOverHills).toBe(2);
    const grown = { ...RECIPE, content: [{ ...OWL, tune: { grown: true } }, GOAT] };
    const a = tuneRecipe(grown, facts(with0(grown, { signalOverHills: 1.9 }))), b = tuneRecipe(grown, facts(with0(grown, { signalOverHills: 1.9 })));
    expect(a.recipe).toEqual(b.recipe);
    expect(tuneRecipe(grown, facts(with0(grown, { signalOverHills: 2 }))).recipe).toBe(null);
  });
});

describe('weekly boards: the board kept is the best-measured state, at its own carve depth', () => {
  it('boardScore: a hole, a weaker item or a carve depth a fit took away scores lower', () => {
    const ok = boardScore(RECIPE, facts(fine(RECIPE)), { rules, carveZ: 1.25 });
    expect(boardScore(RECIPE, facts(fine(RECIPE), { carveZ: 1.13 }), { rules, carveZ: 1.25 })).toBeLessThan(ok); // Ally #9
    expect(boardScore(RECIPE, facts(fine(RECIPE), { through: [{ x: OWL.at[0], y: OWL.at[1], pastIn: 0.1 }, { x: OWL.at[0], y: OWL.at[1] + 0.3, pastIn: 0.1 }] }), { rules, carveZ: 1.25 })).toBeLessThan(ok); // Ally #5
    expect(boardScore(RECIPE, facts(with0(RECIPE, { signalOverHills: 0.82 })), { rules, carveZ: 1.25 })).toBeLessThan(boardScore(RECIPE, facts(with0(RECIPE, { signalOverHills: 1.06 })), { rules, carveZ: 1.25 })); // Ally #8
    expect(boardScore(RECIPE, facts(fine(RECIPE), { measuredIn: 1.6 }), { rules, carveZ: 1.25 })).toBeLessThan(ok - 50); // over the rules' 1.5 in
  });

  it('bestState: the best score, the earlier on a tie (the budget ending mid-swap keeps the best, not the last)', () => {
    const s = [{ round: 0, score: 1.06 }, { round: 1, score: 1.4 }, { round: 2, score: -18 }];
    expect(bestState(s).round).toBe(1);
    expect(bestState([{ round: 0, score: 2 }, { round: 1, score: 2 }]).round).toBe(0);
  });
});

describe('weekly boards: content that reads at small size, picked up front', () => {
  it('bold Stamp shapes only (inscribed / circumradius from the app\'s outlines): no star, cross, donut or crescent', () => {
    expect(shapeBoldness('hexagon')).toBeGreaterThan(0.8);
    expect(shapeBoldness('cross')).toBeLessThan(BOLD_MIN);
    expect(BOLD_SHAPES.length).toBeGreaterThanOrEqual(3);
    for (const s of ['star', 'cross', 'donut', 'crescent']) expect(BOLD_SHAPES).not.toContain(s);
    for (const s of BOLD_SHAPES) expect(CONTENT_SHAPES).toContain(s);
    const week = Array.from({ length: 10 }, (_, w) => randomRecipes(12, 20261231 + w * 7, { date: '2026-12-31', rules })).flat();
    const shapes = week.flatMap((r) => r.content || []).filter((it) => it.shape).map((it) => it.shape);
    expect(shapes.length).toBeGreaterThan(10);
    for (const s of shapes) expect(BOLD_SHAPES).toContain(s);
  }, 120000);

  it('Mesh: among the flat catalog models, a compact one (lying flat it is not a strip), read from the box before any download', async () => {
    const cat = { v: 1, source: SMITHSONIAN_SOURCE.id, base: 'https://3d-api.si.edu/content/document/', models: [
      { id: 'strip', t: 'Strip', u: '', g: 'strip.glb', d: [0.02, 0.1, 1] },
      { id: 'plate', t: 'Plate', u: '', g: 'plate.glb', d: [0.02, 0.8, 1] }] };
    for (let s = 1; s <= 10; s++) {
      const m = await pickMeshModel(s, { libraries: [SMITHSONIAN_SOURCE], catalogOf: () => cat, fetchImpl: () => { throw new Error('no network'); } });
      expect(m.title, `seed ${s}`).toBe('Plate');
    }
  });

  it('a swapped Mesh never gets back a model it had (its tune.tried titles)', async () => {
    const PDM = SMK_SOURCE.publicDomain[0];
    const item = (n, title) => ({ object_number: `KAS${n}`, rights: PDM, titles: [{ title, language: 'engelsk' }], files_3D: [{ url: `https://api.smk.dk/3d/KAS${n}_small.stl`, mime_type: 'model/stl', file_size: 1000 }] });
    const items = [item(1, 'Goat'), item(2, 'Owl')];
    const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ found: items.length, items }) });
    for (let s = 1; s <= 8; s++) {
      const r = { name: 'b', description: '', content: [{ content: 'mesh-library', model: null, modelSeed: s, at: [0, 0], sizeIn: 1, tune: { swaps: 1, tried: ['Goat'] } }] };
      const [out] = await resolveMeshModels([r], { fetchImpl, libraries: [SMK_SOURCE] });
      expect(out.content[0].model.title, `seed ${s}`).toBe('Owl');
    }
  });
});
