// @vitest-environment node
/**
 * Weekly boards: Fred's content rule inside the weekly 12 (2026-12-30: "each one needs to have either a vector, pixel, or mesh,
 * or combination, rarely none, bricks are up to you"). Under rules.content every random recipe carries 1-3 items of different
 * kinds (rarely none), each big enough to carve and inside the opening; a brick frame that leaves no room goes, never the
 * content; the rules' on / off lists are honoured; the build check fails a board whose content is not there.
 */
import { describe, it, expect } from 'vitest';
import { withFrame } from '../tools/weekly-boards/generate.mjs';
import { frameBarsBuild, frameArchFits } from '../tools/weekly-boards/placement.js';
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

describe('weekly boards: only boards the app builds as drawn', () => {
  // MEASURED 2026-12-30 (Ally, week 20261231): Diamond 4.5 x 12 and Sand Timer 4 x 9 were built with NO frame bars (the app's
  // frameSolidSpec has no inner edge there), and arch_banded_all on the Sand Timer drew the app's archNoJambs warning
  it('the app\'s own checks: frame bars at that size, a head arch only on a frame with jambs', () => {
    expect(frameBarsBuild('template_22', { widthIn: 4.5, heightIn: 12 })).toBe(false);
    expect(frameBarsBuild('template_14', { widthIn: 4, heightIn: 9 })).toBe(false);
    expect(frameBarsBuild('template_1', { widthIn: 6, heightIn: 9 })).toBe(true);
    expect(frameArchFits('arch_banded_all', 'template_14', { widthIn: 6, heightIn: 10 })).toBe(false);
    expect(frameArchFits('arch_bead_all', 'template_2', { widthIn: 5, heightIn: 11 })).toBe(true);
    expect(frameArchFits('plain_soldier_1', 'template_14', { widthIn: 6, heightIn: 10 })).toBe(true);
  });

  it('a random week never draws a board without bars or an arch with no jambs; such a recipe is a problem', () => {
    const rules = rulesWith();
    for (const r of weeks(rules, 12)) {
      expect(frameBarsBuild(r.frame, r.board), r.name).toBe(true);
      if (r.bricks) expect(frameArchFits(r.bricks.framePreset, r.frame, r.board), r.name).toBe(true);
    }
    const r = randomRecipe(5, { rules });
    expect(recipeProblems({ ...r, frame: 'template_22', board: { widthIn: 4.5, heightIn: 12 } }, rules).join()).toMatch(/no frame bars/);
    expect(recipeProblems({ ...r, frame: 'template_14', board: { widthIn: 6, heightIn: 10 }, bricks: { wall: 'none', framePreset: 'arch_banded_all', size: { wall: 1.25, frame: 1.25 }, finish: 'new', corners: 'plain', seed: 1 } }, rules).join()).toMatch(/jambs/);
  }, 120000);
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

  it('a board built with no frame bars, or with the app\'s arch warning, fails', () => {
    const f = facts({ height: 1 });
    expect(builtRuleViolations({ ...f, thickness: { measuredIn: 1, frameBarsZ: null } }, rules, { content: [{}] }).join()).toMatch(/no frame bars built/);
    expect(builtRuleViolations({ ...f, thickness: { measuredIn: 1, frameBarsZ: [-1, 0.8] } }, rules, { content: [{}] })).toEqual([]);
    expect(builtRuleViolations({ ...f, warnings: [{ id: 'archNoJambs', text: 'Arch head needs straight vertical sides (jambs)' }] }, rules, { content: [{}] }).join()).toMatch(/the app warns: Arch head/);
  });

  it('a feature type the rules turn off fails the board', () => {
    expect(builtRuleViolations(facts({ height: 1, lattice: 1 }), rules, { content: [{}] }).join()).toMatch(/lattice feature, which the rules turn off/);
  });
});
