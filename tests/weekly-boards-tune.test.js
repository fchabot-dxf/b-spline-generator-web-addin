// @vitest-environment node
/**
 * Weekly boards: the content tuning (coordinator for Fred 2026-12-30, the Ally rerun of 8b1a7aa8). A built board's content is
 * checked from its measures (harness.mjs W.finishMeasure / W.facts shapes) and the recipe tuned, one step per rebuild: a weak
 * item (under 2x the hills after the Flat emboss) is grown to its room, then its own height raised, then swapped; a sliver
 * (under 0.75 in on its SHORT side, Ally: a goat 1.20 x 0.09 in) grown, then swapped; an item holding a THROUGH spot (the
 * carved top at the board's back: a hole) gets its Soften edges raised. Only what stays weak is reported; a through spot and
 * a sliver fail the board.
 */
import { describe, it, expect } from 'vitest';
import { builtRuleViolations, tuneRecipe, contentIssues, placedContent, recipeProblems, normalizeRules, DEFAULT_RULES, CONTENT_TUNE,
  CONTENT_PICK } from '../tools/weekly-boards/recipes.js';
import { resolveMeshModels } from '../tools/weekly-boards/mesh-pick.js';
import { SMK_SOURCE } from '../bspline-frame-builder/b-spline-gen/html/core/stl/smk.js';

const rules = normalizeRules({ ...DEFAULT_RULES, content: { needOneOf: ['vector', 'pixel', 'mesh'], combinations: true, noneChance: 'rare', bricks: 'free', on: {} }, features: { never: ['plot'] } });
const BASE = { name: 'weekly tune test', base: 'new', seed: 4242, board: { widthIn: 7, heightIn: 10 }, frame: 'template_1', params: { seed: 777, noiseType: 'stone', carveZ: 1.25 } };
// two items as pickContent lays them (upper / lower halves, scale 0.8): a Pixel emoji and a Mesh model
const OWL = placedContent(BASE, { content: 'pixel-emoji', emoji: '🦉', spot: 'upper', scale: 0.8, seat: 'smooth' });
const GOAT = placedContent(BASE, { content: 'mesh-library', model: { source: 'smk', id: 'KAS1', title: 'Goat', licence: 'Public Domain', url: 'https://api.smk.dk/3d/KAS1.stl', tile: { id: 'KAS1' } }, modelSeed: 99, spot: 'lower', scale: 0.8 });
const RECIPE = { ...BASE, content: [OWL, GOAT] };
// a measure as W.finishMeasure writes it (board inches, +Y up)
const measure = (i, it, over = {}) => ({ i, content: it.content, what: it.emoji || (it.model && it.model.title) || it.shape || null, seat: it.seat || null, at: it.at, sizeIn: it.sizeIn,
  gridCells: 400, cellIn: 0.05, centroid: it.at, extentIn: [it.sizeIn, it.sizeIn], signalIn: 0.8, hillsRangeIn: 0.2, signalOverHills: 4, reliefIn: 0.25, ...over });
const facts = (measures, { through = [], measuredIn = 1.2 } = {}) => ({ features: { height: 1, stl: 1 }, contentMeasures: measures,
  settings: { frameTemplate: 'template_1', frameBars: true, backMode: 'shell', widthIn: 7, heightIn: 10 }, thickness: { measuredIn, frameBarsZ: [-1, 0.8] },
  thinSpots: { total: through.length, through: through.length, thin: 0, throughAt: through } });
const fine = (r) => r.content.map((it, i) => measure(i, it));

describe('weekly boards: the build check fails a hole and a sliver', () => {
  it('a THROUGH spot (the top at the board\'s back, build-thicken-data.js) fails the board; none = as before', () => {
    expect(builtRuleViolations(facts(fine(RECIPE)), rules, RECIPE)).toEqual([]);
    const v = builtRuleViolations(facts(fine(RECIPE), { through: [{ x: 0.1, y: 2, pastIn: 0.04 }] }), rules, RECIPE);
    expect(v.join()).toMatch(/1 through spot: the carved top reaches the board's back \(the shell back\), a hole through the board/);
  });

  it('an item under 0.75 in on its SHORT side fails the board (Ally: #8 goat 1.20 x 0.09 in)', () => {
    const ms = fine(RECIPE); ms[1] = { ...ms[1], extentIn: [1.2, 0.09] };
    expect(builtRuleViolations(facts(ms), rules, RECIPE).join()).toMatch(/content 2 mesh-library \(Goat\) is 1.2 x 0.09 in: under 0.75 in on its short side/);
  });
});

describe('weekly boards: tuneRecipe, one step per rebuild', () => {
  it('a board whose content reads and holds no through spot is left as it is', () => {
    expect(tuneRecipe(RECIPE, facts(fine(RECIPE)), { rules })).toEqual({ recipe: null, actions: [], unresolved: [] });
  });

  it('a weak Pixel item: grown to its room, then its height raised, then swapped; then reported', () => {
    const weak = (r, over = {}) => { const ms = fine(r); ms[0] = measure(0, r.content[0], { signalIn: 0.35, hillsRangeIn: 0.3, signalOverHills: 1.1667, ...over }); return ms; };
    // 1. grown: its room is the spot at scale 1 (placement.js), larger than the 0.8 it was laid at
    const room = placedContent(RECIPE, { ...OWL, scale: 1 });
    expect(room.sizeIn).toBeGreaterThan(OWL.sizeIn * 1.02);
    const t1 = tuneRecipe(RECIPE, facts(weak(RECIPE)), { rules });
    expect(t1.recipe.content[0]).toMatchObject({ sizeIn: room.sizeIn, at: room.at, emoji: '🦉', tune: { grown: true } });
    expect(t1.recipe.content[1]).toEqual(GOAT); // the other item untouched
    expect(t1.actions.join()).toMatch(/content 1 pixel-emoji \(🦉\): grown/);
    // 2. still weak once grown: its own height, aimed past the 2x line (0.25 + (2 x 0.3 - 0.35) x 1.15 = 0.5375 -> 0.55 in)
    const t2 = tuneRecipe(t1.recipe, facts(weak(t1.recipe)), { rules });
    expect(t2.recipe.content[0]).toMatchObject({ reliefIn: 0.55, emoji: '🦉' });
    expect(t2.recipe.content[0].sizeIn).toBe(room.sizeIn);
    // 3. still weak at the most height: another subject, never the one it had; it starts as made again
    const t3 = tuneRecipe(t2.recipe, facts(weak(t2.recipe, { reliefIn: CONTENT_TUNE.reliefMaxIn })), { rules });
    const s = t3.recipe.content[0];
    expect(s.content).toBe('pixel-emoji');
    expect(s.emoji).not.toBe('🦉');
    expect(s.tune).toMatchObject({ swaps: 1, tried: ['🦉'], grown: false });
    expect(s.reliefIn).toBeUndefined();
    expect(recipeProblems(t3.recipe, rules)).toEqual([]);
    // swaps used up: nothing left to try, the item is reported (not failed)
    const spent = { ...t3.recipe, content: [{ ...s, tune: { ...s.tune, swaps: CONTENT_TUNE.swaps, grown: true, reliefDone: true } }, GOAT] };
    const t4 = tuneRecipe(spent, facts(weak(spent)), { rules });
    expect(t4.recipe).toBe(null);
    expect(t4.unresolved.join()).toMatch(/content 1 pixel-emoji .*still x1.1667 the hills, under 2 after growing, raising, 2 swaps/);
    expect(builtRuleViolations(facts(weak(spent)), rules, spent)).toEqual([]);
  });

  it('a Mesh sliver: grown, then swapped for another model (no height step: it is fitted to the carve depth)', () => {
    const thin = (r) => { const ms = fine(r); ms[1] = measure(1, r.content[1], { extentIn: [1.2, 0.09] }); return ms; };
    const t1 = tuneRecipe(RECIPE, facts(thin(RECIPE)), { rules });
    expect(t1.recipe.content[1].tune).toMatchObject({ grown: true });
    expect(t1.recipe.content[1].sizeIn).toBeGreaterThan(GOAT.sizeIn);
    const t2 = tuneRecipe(t1.recipe, facts(thin(t1.recipe)), { rules });
    const s = t2.recipe.content[1];
    expect(s).toMatchObject({ content: 'mesh-library', model: null, tune: { swaps: 1, tried: ['Goat'] } });
    expect(s.modelSeed).not.toBe(GOAT.modelSeed);
    expect(s.reliefIn).toBeUndefined();
    expect(t2.actions.join()).toMatch(/content 2 mesh-library \(Goat\): swapped .*1.2 x 0.09 in, under 0.75 in/);
  });

  it('a weak Mesh is never raised: grown, then swapped', () => {
    const weak = (r) => { const ms = fine(r); ms[1] = measure(1, r.content[1], { signalOverHills: 1.4 }); return ms; };
    const t1 = tuneRecipe(RECIPE, facts(weak(RECIPE)), { rules });
    const t2 = tuneRecipe(t1.recipe, facts(weak(t1.recipe)), { rules });
    expect(t2.recipe.content[1]).toMatchObject({ model: null, tune: { swaps: 1 } });
  });

  it('a through spot in an item: Soften edges step by step, then reported; a spot outside every item is reported', () => {
    const spot = { x: OWL.at[0] + 0.2, y: OWL.at[1] - 0.1, pastIn: 0.03 };
    let r = RECIPE;
    for (const level of CONTENT_TUNE.softenIn) {
      const t = tuneRecipe(r, facts(fine(r), { through: [spot] }), { rules });
      expect(t.recipe.content[0].softenIn).toBe(level);
      expect(t.recipe.content[1]).toEqual(GOAT);
      r = t.recipe;
    }
    const last = tuneRecipe(r, facts(fine(r), { through: [spot] }), { rules });
    expect(last.recipe).toBe(null);
    expect(last.unresolved.join()).toMatch(/content 1 pixel-emoji .*1 through spot left at Soften edges 0.2 in/);
    const far = { x: -3.3, y: -4.8, pastIn: 0.02 };
    expect(contentIssues(RECIPE, facts(fine(RECIPE), { through: [far] })).looseThrough).toEqual([far]);
    expect(tuneRecipe(RECIPE, facts(fine(RECIPE), { through: [far] }), { rules }).unresolved.join()).toMatch(/1 through spot outside the content/);
  });

  it('a height raise that leaves the board over the thickness rule is undone, and not tried again', () => {
    const raised = { ...RECIPE, content: [{ ...OWL, reliefIn: 0.55, tune: { grown: true, reliefFrom: null } }, GOAT] };
    const ms = fine(raised); ms[0] = measure(0, raised.content[0], { signalOverHills: 1.2, reliefIn: 0.55 });
    const t = tuneRecipe(raised, facts(ms, { measuredIn: 1.31 }), { rules });
    expect(t.recipe.content[0].reliefIn).toBeUndefined();
    expect(t.recipe.content[0].tune).toEqual({ grown: true, reliefDone: true });
    expect(t.actions.join()).toMatch(/height back to as made/);
  });

  it('the swap is the same on a rebuild (seeded by the recipe), and the read line is CONTENT_PICK.readOverHills', () => {
    expect(CONTENT_PICK.readOverHills).toBe(2);
    const ms = fine(RECIPE); ms[0] = measure(0, OWL, { signalOverHills: 1.9 });
    const spent = { ...RECIPE, content: [{ ...OWL, tune: { grown: true, reliefDone: true } }, GOAT] };
    const a = tuneRecipe(spent, facts(ms), { rules }), b = tuneRecipe(spent, facts(ms), { rules });
    expect(a.recipe).toEqual(b.recipe);
    ms[0] = measure(0, OWL, { signalOverHills: 2 });
    expect(tuneRecipe(spent, facts(ms), { rules }).recipe).toBe(null);
  });
});

describe('weekly boards: a swapped Mesh never gets back a model it had', () => {
  it('resolveMeshModels passes over the item\'s tune.tried titles', async () => {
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
