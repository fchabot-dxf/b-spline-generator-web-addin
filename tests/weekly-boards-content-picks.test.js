// @vitest-environment node
/**
 * Weekly boards: Fred's content rule inside the weekly 12 (2026-12-30: "each one needs to have either a vector, pixel, or mesh,
 * or combination, rarely none, bricks are up to you"). Under rules.content every random recipe carries 1-3 items of different
 * kinds (rarely none), each big enough to carve and inside the opening; a brick frame that leaves no room goes, never the
 * content; the rules' on / off lists are honoured; the build check fails a board whose content is not there.
 */
import { describe, it, expect } from 'vitest';
import { withFrame } from '../tools/weekly-boards/generate.mjs';
import { randomRecipes, randomRecipe, recipeProblems, builtRuleViolations, normalizeRules, contentById, CONTENT_PICK, placedContent,
  DEFAULT_RULES } from '../tools/weekly-boards/recipes.js';

const RULE = { needOneOf: ['vector', 'pixel', 'mesh'], combinations: true, noneChance: 'rare', bricks: 'free', on: {} };
const rulesWith = (over = {}) => normalizeRules({ ...DEFAULT_RULES, content: { ...RULE, ...(over.content || {}) }, features: { never: ['plot'], ...(over.features || {}) } });
const kindsOf = (r) => (r.content || []).map((it) => contentById(it.content).kind);
const weeks = (rules, n) => Array.from({ length: n }, (_, w) => randomRecipes(12, 20261231 + w * 7, { date: '2026-12-31', rules })).flat();

describe('weekly boards: the content picks', () => {
  const rules = rulesWith();
  const all = weeks(rules, 20); // 240 boards

  it('every board has content of the rule\'s kinds unless it drew none, rarely (about 1 in 12)', () => {
    const none = all.filter((r) => r.contentNone);
    expect(none.length).toBeGreaterThanOrEqual(6);
    expect(none.length).toBeLessThanOrEqual(40);
    for (const r of all) {
      if (r.contentNone) { expect(r.content).toEqual([]); continue; }
      expect(r.content.length, r.name).toBeGreaterThan(0);
      for (const k of kindsOf(r)) expect(['vector', 'pixel', 'mesh']).toContain(k);
      expect(recipeProblems(r, rules), r.name).toEqual([]);
    }
  }, 120000);

  it('combinations: sometimes 2-3 items, always of different kinds; all three kinds turn up', () => {
    const multi = all.filter((r) => r.content.length > 1);
    expect(multi.length).toBeGreaterThan(10);
    for (const r of multi) expect(new Set(kindsOf(r)).size, r.name).toBe(r.content.length);
    expect(new Set(all.flatMap(kindsOf))).toEqual(new Set(['vector', 'pixel', 'mesh']));
  });

  it('every item is at least minSizeIn and placed; a Mesh item waits for its model with a seed', () => {
    for (const r of all) for (const it of r.content) {
      expect(it.sizeIn, `${r.name} ${it.content}`).toBeGreaterThanOrEqual(CONTENT_PICK.minSizeIn);
      expect(it.at).toHaveLength(2);
      if (it.content === 'mesh-library') { expect(it.model).toBeNull(); expect(Number.isFinite(it.modelSeed)).toBe(true); }
    }
    expect(all.some((r) => r.contentNoRoom)).toBe(false);
  });

  it('bricks are free: brick frames still turn up, and one is dropped only when it leaves no room for the content', () => {
    expect(all.filter((r) => r.bricks && r.bricks.framePreset !== 'none').length).toBeGreaterThan(30);
    for (const r of all.filter((x) => x.contentDroppedBrickFrame)) expect(!r.bricks || r.bricks.framePreset === 'none', r.name).toBe(true);
  });

  it('deterministic from the week seed', () => {
    expect(randomRecipes(12, 20261231, { date: '2026-12-31', rules })).toEqual(randomRecipes(12, 20261231, { date: '2026-12-31', rules }));
  });

  it('the rules\' on / off lists: a kind turned off (features.never or features.on false) never shows', () => {
    const noMesh = weeks(rulesWith({ features: { on: { mesh: false } } }), 4);
    expect(noMesh.flatMap(kindsOf)).not.toContain('mesh');
    const noVector = weeks(rulesWith({ features: { never: ['plot', 'vector'] } }), 4);
    expect(noVector.flatMap(kindsOf)).not.toContain('vector');
    const onlyPixel = weeks(rulesWith({ content: { needOneOf: ['pixel'] } }), 4);
    expect(new Set(onlyPixel.flatMap(kindsOf))).toEqual(new Set(['pixel']));
    const rowOff = weeks(rulesWith({ content: { on: { 'pixel-emoji': false } } }), 4);
    expect(rowOff.flatMap((r) => r.content.map((it) => it.content))).not.toContain('pixel-emoji');
  }, 120000);

  it('noneChance never: no board without content', () => {
    expect(weeks(rulesWith({ content: { noneChance: 'never' } }), 4).filter((r) => r.contentNone)).toEqual([]);
  }, 60000);

  it('--frame (a rework) places the content again in the new frame\'s opening', () => {
    const r = all.find((x) => x.content.length === 1 && x.content[0].spot === 'centre' && x.frame !== 'template_6');
    const moved = withFrame(r, 'template_6');
    const again = placedContent({ ...r, frame: 'template_6' }, r.content[0]);
    expect(moved.content[0].at).toEqual(again.at);
    expect(moved.content[0].sizeIn).toBe(again.sizeIn);
    expect(moved.content[0].content).toBe(r.content[0].content);
  });

  it('a recipe that lost its content is a problem; one that drew none is not', () => {
    const r = randomRecipe(31, { rules });
    expect(recipeProblems({ ...r, content: [], contentNone: undefined }, rules).join()).toMatch(/content rule/);
    expect(recipeProblems({ ...r, content: [], contentNone: true }, rules)).toEqual([]);
  });
});

describe('weekly boards: the build check (finalize / generate) under the content rule', () => {
  const rules = rulesWith();
  const facts = (features, measures = []) => ({ features, contentMeasures: measures, settings: { frameTemplate: 'template_1', frameBars: true }, thickness: { measuredIn: 1 } });

  it('a content item that changed nothing (0 cells) fails the board', () => {
    const v = builtRuleViolations(facts({ height: 1 }, [{ i: 0, content: 'pixel-emoji', what: 'owl', gridCells: 0 }]), rules, { content: [{}] });
    expect(v.join()).toMatch(/content 1 pixel-emoji \(owl\) is not on the board/);
    expect(builtRuleViolations(facts({ height: 1 }, [{ i: 0, content: 'pixel-emoji', gridCells: 420 }]), rules, { content: [{}] })).toEqual([]);
  });

  it('a board built without any Vector / Pixel / Mesh feature fails, unless its recipe drew none', () => {
    expect(builtRuleViolations(facts({ brick: 1, lattice: 1 }), rules, { content: [{}] }).join()).toMatch(/content rule/);
    expect(builtRuleViolations(facts({ brick: 1 }), rules, { content: [], contentNone: true })).toEqual([]);
    expect(builtRuleViolations(facts({ stl: 1 }), rules, { content: [{}] })).toEqual([]);
  });

  it('a feature type the rules turn off fails the board', () => {
    expect(builtRuleViolations(facts({ height: 1, lattice: 1 }), rules, { content: [{}] }).join()).toMatch(/lattice feature, which the rules turn off/);
  });
});
