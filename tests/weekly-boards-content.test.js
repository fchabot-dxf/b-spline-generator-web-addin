// @vitest-environment node
/**
 * Weekly boards CONTENT (Fred 2026-12-30: "each one needs to have either a Vector, Pixel or Mesh, or a combination, rarely
 * none"), design step: the declared content table (recipes.js CONTENT), where an item goes (placement.js: inside the frame's
 * real opening, clear of the bars and brick bands), the caption words, the recipe check, and the candidates sheet's recipes
 * (samples.mjs). A recipe without content is exactly what it was (hash pin of the 2026-12-31 week from origin/main c2143cf9).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { CONTENT, CONTENT_KINDS, CONTENT_THEMES, CONTENT_SHAPES, describeContent, describeRecipe, recipeProblems, placedContent,
  randomRecipe, randomRecipes, recipeSummary, emojiName, DEFAULT_RULES, carveHeightFor } from '../tools/weekly-boards/recipes.js';
import { openingPolygon, largestCircle, placeItem, brickBandIn, PLACEMENT } from '../tools/weekly-boards/placement.js';
import { candidateRecipes, sampleRules } from '../tools/weekly-boards/samples.mjs';
import { NoiseList } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';

const inside = (poly, [x, y]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const edgeDist = (poly, [x, y]) => Math.min(...poly.map((b, i) => {
  const a = poly[(i + poly.length - 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1], L = ex * ex + ey * ey;
  const t = L ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / L)) : 0;
  return Math.hypot(x - a[0] - t * ex, y - a[1] - t * ey);
}));
// the rules without the content rule: what every recipe was before it (the seed rules.json carries one)
const NO_CONTENT = { ...DEFAULT_RULES, content: null };
const corners = (p) => { const w = p.widthIn / 2, h = p.sizeIn / 2; return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([dx, dy]) => [p.at[0] + dx, p.at[1] + dy]); };

describe('weekly boards content: placement inside the frame opening', () => {
  const board = { widthIn: 6, heightIn: 9 };
  const poly = openingPolygon('template_1', board);

  it('the opening is the app\'s inner bar edge, in board inches from the centre (+Y up)', () => {
    expect(poly.length).toBeGreaterThan(10);
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    // Template 1 at 6 x 9 in: bars 1 in thick -> the opening spans x -2..2, y -3.5..3.5, its waist narrower than its chambers
    expect(Math.min(...xs)).toBeCloseTo(-2, 1); expect(Math.max(...xs)).toBeCloseTo(2, 1);
    expect(Math.min(...ys)).toBeCloseTo(-3.5, 1); expect(Math.max(...ys)).toBeCloseTo(3.5, 1);
    expect(edgeDist(poly, [0, 0])).toBeLessThan(largestCircle(poly).r);
  });

  it('every spot\'s box sits inside the opening, the margin clear of the bars; upper / lower = the two chambers', () => {
    for (const spot of PLACEMENT.spots) for (const aspect of [1, 2]) {
      const p = placeItem({ frame: 'template_1', board, bricks: null }, { spot, aspect });
      for (const c of corners(p)) {
        expect(inside(poly, c), `${spot} ${c}`).toBe(true);
        expect(edgeDist(poly, c)).toBeGreaterThanOrEqual(PLACEMENT.marginIn - 1e-6);
      }
    }
    expect(placeItem({ frame: 'template_1', board }, { spot: 'upper' }).at[1]).toBeGreaterThan(0);
    expect(placeItem({ frame: 'template_1', board }, { spot: 'lower' }).at[1]).toBeLessThan(0);
  });

  it('a brick frame\'s bands take room: the item shrinks and stays clear of them', () => {
    const bricks = { framePreset: 'plain_soldier_1', size: { frame: 1.25 } };
    const band = brickBandIn(bricks);
    expect(band).toBeGreaterThan(0);
    const plain = placeItem({ frame: 'template_1', board, bricks: null }, {}), withBricks = placeItem({ frame: 'template_1', board, bricks }, {});
    expect(withBricks.sizeIn).toBeLessThan(plain.sizeIn);
    for (const c of corners(withBricks)) expect(edgeDist(poly, c)).toBeGreaterThanOrEqual(band + PLACEMENT.marginIn - 1e-6);
  });
});

describe('weekly boards content: the declared table', () => {
  it('every row is a Vector / Pixel / Mesh kind with an applier the harness declares', () => {
    const harness = readFileSync(new URL('../tools/weekly-boards/harness.mjs', import.meta.url), 'utf8');
    const appliers = new Set([...harness.matchAll(/^ {4}(\w+): async \(it\) =>/gm)].map((m) => m[1]));
    for (const row of CONTENT) {
      expect(Object.keys(CONTENT_KINDS)).toContain(row.kind);
      if (row.available !== false) expect(appliers, row.id).toContain(row.apply);
      else expect(row.why).toBeTruthy();
    }
    // all three kinds the rule names are usable (Mesh: a library model, picked and downloaded by mesh-pick.js)
    for (const kind of Object.keys(CONTENT_KINDS)) expect(CONTENT.some((r) => r.kind === kind && r.available !== false), kind).toBe(true);
  });

  it('every themed emoji is in the app\'s emoji index, every theme a real filter', () => {
    for (const [k, list] of Object.entries(CONTENT_THEMES)) {
      if (k !== 'any') expect(NoiseList.some((n) => n.id === k), k).toBe(true);
      for (const e of list) expect(emojiName(e), `${k} ${e}`).toBeTruthy();
    }
  });

  it('the caption names the content: "a fish emoji in Pixel", "a star in Vector", "the word OAK in Pixel"', () => {
    expect(describeContent({ content: 'pixel-emoji', emoji: '🐟' })).toBe('a fish emoji in Pixel');
    expect(describeContent({ content: 'vector-shape', shape: 'star' })).toBe('a star in Vector');
    expect(describeContent({ content: 'pixel-text', text: 'OAK' })).toBe('the word OAK in Pixel');
    expect(describeContent({ content: 'vector-emoji', emoji: '🦉' })).toBe('an owl emoji in Vector');
    const r = { ...randomRecipe(7, { rules: NO_CONTENT }), content: [{ content: 'pixel-emoji', emoji: '🐈', at: [0, 0], sizeIn: 1 }] };
    delete r.params.anatomy; delete r.params.plant;
    expect(describeRecipe(r)).toMatch(/ with a cat emoji in Pixel(, | and )/);
    expect(describeContent({ content: 'mesh-library', model: { title: 'French Army canteen' } })).toBe('the model "French Army canteen" in Mesh');
  });

  it('recipeProblems catches an unknown content, a missing place, an emoji not in the index, a Mesh model that is not open', () => {
    const r = randomRecipe(11, { rules: NO_CONTENT });
    const ok = { ...r, content: [placedContent(r, { content: 'vector-shape', shape: CONTENT_SHAPES[0] })] };
    expect(recipeProblems(ok)).toEqual([]);
    expect(recipeProblems({ ...r, content: [{ content: 'nope' }] }).join()).toMatch(/unknown content nope/);
    expect(recipeProblems({ ...r, content: [{ content: 'pixel-emoji', emoji: '🐟' }] }).join()).toMatch(/at \[X, Y\] missing/);
    expect(recipeProblems({ ...r, content: [{ content: 'pixel-emoji', emoji: 'x', at: [0, 0], sizeIn: 1 }] }).join()).toMatch(/not in the app's emoji index/);
    expect(recipeProblems({ ...r, content: [{ content: 'mesh-library', at: [0, 0], sizeIn: 1 }] }).join()).toMatch(/model missing/);
    expect(recipeProblems({ ...r, content: [{ content: 'mesh-library', model: null, modelSeed: 5, at: [0, 0], sizeIn: 1 }] })).toEqual([]);
    const model = { source: 'smithsonian', id: 'x', title: 'T', url: 'https://3d-api.si.edu/x.glb', tile: { id: 'x' } };
    expect(recipeProblems({ ...r, content: [{ content: 'mesh-library', model: { ...model, licence: 'CC BY-NC 4.0' }, at: [0, 0], sizeIn: 1 }] }).join()).toMatch(/not CC0 \/ public domain/);
    expect(recipeProblems({ ...r, content: [{ content: 'mesh-library', model: { ...model, licence: 'CC0 (Smithsonian Open Access)' }, at: [0, 0], sizeIn: 1 }] })).toEqual([]);
  });

  // the 2026-12-31 week without a content rule: as on origin/main c2143cf9 (60577f18364ddc50) except slot 10 -- Diamond at 4.5 x 12,
  // for which the app builds no frame bars (frameSolidSpec; the Ally build of 2026-12-30 had none), drawn again: Arched Head 7.5 x 9.5
  it('a recipe without content is what it was, unless the app could not build its frame bars (hash: the 2026-12-31 week)', () => {
    const rs = randomRecipes(12, 20261231, { date: '2026-12-31', rules: NO_CONTENT });
    for (const r of rs) expect('content' in r).toBe(false);
    const hashOf = (list) => createHash('sha256').update(JSON.stringify(list.map((r) => ({ r, sum: recipeSummary(r) })))).digest('hex').slice(0, 16);
    // 2026-12-31: the carve depth follows the board size (recipes.js CARVE_HEIGHT) instead of the rules' maximum; with it set back
    // to the old 1.25 the week is byte-for-byte what it was, so nothing else moved
    expect(hashOf(rs.map((r) => ({ ...r, params: { ...r.params, carveZ: 1.25 } })))).toBe('15f3032e3dcb9e3a');
    for (const r of rs) expect(r.params.carveZ).toBe(carveHeightFor(r.board));
    expect(rs[9]).toMatchObject({ frame: 'template_19', board: { widthIn: 7.5, heightIn: 9.5 } });
  });
});

describe('weekly boards content: the candidates sheet', () => {
  const recipes = candidateRecipes(DEFAULT_RULES), rules = sampleRules(DEFAULT_RULES);
  it('9 placed, valid recipes covering Vector and Pixel, a combination and an extra feature', () => {
    expect(recipes).toHaveLength(9);
    for (const r of recipes) {
      expect(recipeProblems(r, rules), r.name).toEqual([]);
      for (const it of r.content) expect(it.sizeIn, `${r.name} ${it.content}`).toBeGreaterThanOrEqual(0.5);
    }
    const kinds = new Set(recipes.flatMap((r) => r.content.map((it) => CONTENT.find((c) => c.id === it.content).kind)));
    expect([...kinds].sort()).toEqual(['pixel', 'vector']);
    expect(recipes.some((r) => new Set(r.content.map((it) => it.content.split('-')[0])).size > 1)).toBe(true);
    expect(recipes.some((r) => (r.features || []).some((f) => f.type === 'lattice'))).toBe(true);
  });
});
