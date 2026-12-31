// @vitest-environment node
/**
 * Weekly boards, IDEA FIRST (Fred 2026-12-31: one idea per board; .evidence/weekly-content/DESIGN-IDEAS.md): an idea recipe (a
 * title, a one-line concept, the settings chosen to serve it) compiles into the recipe the harness builds; the carve height
 * follows the board size (Fred: "smaller boards do need shorter height", "larger can be taller", "1.5 is good") unless the
 * idea sets its own; the Scallop (Fred's pick 12d #6) puts the shell's hinge on the European fan's centre; the seed library is
 * buildable under Fred's rules; the contact sheet pairs each board with the closest of Fred's saved boards.
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { europeanFanLayout } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/layouts/tiles.js';
import { CARVE_HEIGHT, carveHeightFor, randomRecipes, loadRules, normalizeRules, CONTENT_PICK, DEFAULT_RULES, ideaSafety } from '../tools/weekly-boards/recipes.js';
import { fanCentres, wallPlanOf } from '../tools/weekly-boards/placement.js';
import { compileIdea, ideaProblems, ideaRecipe, isIdea, IDEA_LISTS, TERRAIN_MOODS } from '../tools/weekly-boards/ideas.js';
import { modelFromCatalog } from '../tools/weekly-boards/mesh-pick.js';
import { closestBoard, readFredBoards, similarity, writeThumb, boardTraits, SIMILARITY } from '../tools/weekly-boards/fred-boards.js';
import { contactManifest } from '../tools/weekly-boards/sheet.mjs';
import { recipesOf, ideasOf } from '../tools/weekly-boards/generate.mjs';

const SCALLOP = IDEA_LISTS.scallop;
const SEED = IDEA_LISTS.seed;

describe('weekly boards: carve height by board size', () => {
  it("Fred's own boards anchor it: 4x6 ~0.7, 4.5x6.5 0.8, the largest 1.5; never over the rules' maximum", () => {
    expect(loadRules().thicknessIn.max).toBe(1.5); // Fred's live rules.json, 2026-12-31
    expect(carveHeightFor({ widthIn: 4, heightIn: 6 })).toBe(0.7); // Maman 0.6, Jean / Pascal 0.8
    expect(carveHeightFor({ widthIn: 4.5, heightIn: 6.5 })).toBe(0.8); // papa
    expect(carveHeightFor({ widthIn: 9, heightIn: 12 })).toBe(1.5);
    expect(carveHeightFor({ widthIn: 8, heightIn: 9.5 })).toBe(1.35); // the Scallop
    expect(carveHeightFor({ widthIn: 6, heightIn: 4 })).toBe(0.7); // the SHORT side
    const lower = normalizeRules({ ...DEFAULT_RULES, thicknessIn: { max: 1 } });
    expect(carveHeightFor({ widthIn: 9, heightIn: 12 }, lower)).toBe(1);
    // rising with size, never falling
    let last = 0;
    for (let w = 4; w <= 9; w += 0.5) { const z = carveHeightFor({ widthIn: w, heightIn: 12 }); expect(z).toBeGreaterThanOrEqual(last); last = z; }
    expect(CARVE_HEIGHT.byShortSideIn[0][0]).toBe(4);
  });

  it('the random proposer uses it too (no longer the maximum on every board)', () => {
    const week = randomRecipes(12, 20261231, { date: '2026-12-31' });
    for (const r of week) expect(r.params.carveZ, r.name).toBe(carveHeightFor(r.board));
    expect(week.some((r) => r.params.carveZ < loadRules().thicknessIn.max)).toBe(true);
  });
});

describe('weekly boards: the European fan centres', () => {
  it("the computed centres are the layout's own: each has the fan's key pieces round it, half a fan off has none", () => {
    const recipe = ideaRecipe(SCALLOP[0]);
    const fans = fanCentres(recipe);
    expect(fans.length).toBeGreaterThan(0);
    const { outline, set } = wallPlanOf(recipe);
    const { cells } = europeanFanLayout(outline, set);
    const p = set.brickLengthIn / 3 + set.grout.widthIn; // one ring's depth
    // a key piece: every corner within one ring of the centre (editor inches, y down)
    const keysAround = (X, Y) => cells.filter((c) => c.polygon.every((q) => Math.hypot(q.x - X, q.y - Y) <= p + 1e-6)).length;
    const ed = ([x, y]) => [x + recipe.board.widthIn / 2, recipe.board.heightIn / 2 - y];
    for (const f of fans) {
      const [X, Y] = ed(f.at);
      expect(keysAround(X, Y), JSON.stringify(f)).toBeGreaterThan(0);
      expect(keysAround(X + f.r / 2, Y)).toBe(0);
    }
    // 12d #6's board: the wall's main fan opens from just under the board's middle (the shell sat at [0, -0.75] there)
    expect(fans.map((f) => f.at)).toContainEqual([0, -0.221]);
    expect(fans[0].r).toBeCloseTo(3.204, 3);
  });

  it('bigger wall bricks make a bigger fan; no fan wall = no centres', () => {
    const big = ideaRecipe(SCALLOP[1]);
    expect(fanCentres(big)[0].r).toBeCloseTo(4.204, 3);
    expect(fanCentres({ ...big, bricks: { ...big.bricks, wall: 'stretcher' } })).toEqual([]);
    expect(fanCentres({ ...big, bricks: null })).toEqual([]);
  });
});

describe('weekly boards: idea recipes', () => {
  it("Scallop: Fred's pick 12d #6 as one idea -- the shell's hinge on the fan centre, no fig leaf, calm hills, the size's carve", () => {
    const { recipe, problems } = compileIdea(SCALLOP[0]);
    expect(problems).toEqual([]);
    expect(recipe.tune).toBe(false);
    expect(recipe.idea).toMatchObject({ title: 'Scallop', source: 'pick', terrain: 'calm', carve: 'board size' });
    expect(recipe.description).toMatch(/^Scallop: /);
    expect(recipe.params.plant).toBeUndefined();
    expect(recipe.params).toMatchObject({ ...TERRAIN_MOODS.calm, seed: 3846, noiseType: 'simplex', carveZ: 1.35 });
    const [shell] = recipe.content;
    // the model the Ally's 12d run resolved (batch.json), named by the idea
    expect(shell.model.url).toBe('https://3d-api.si.edu/content/document/3d_package:407a5ff5-c40b-414b-babc-39b51f7692cb/Mimachlamys_asperrima-150k-1024-low.glb');
    expect(shell.model.licence).toMatch(/CC0/);
    expect(shell.at).toEqual([0, +(-0.221 + 0.5 * 2.6).toFixed(3)]);
    expect(shell.sizeIn).toBeGreaterThan(2.3); // "the shell much bigger" (12d: 2.3 in)
    for (const v of SCALLOP) expect(ideaProblems(v), v.name).toEqual([]);
    expect(new Set(SCALLOP.map((v) => v.name)).size).toBe(SCALLOP.length);
  });

  it("an idea's own carve height wins (within the rules); the mood's numbers give way to the idea's params", () => {
    const own = ideaRecipe({ ...SCALLOP[0], params: { ...SCALLOP[0].params, carveZ: 0.8, mapZoom: 1.5 } });
    expect(own.params.carveZ).toBe(0.8);
    expect(own.params.mapZoom).toBe(1.5);
    expect(own.idea.carve).toBe('own');
    expect(ideaProblems({ ...SCALLOP[0], params: { ...SCALLOP[0].params, carveZ: 1.75 } })).toContain("board thickness 1.75 in is over the rules' 1.5 in");
  });

  it('detection: what an idea is missing or cannot build', () => {
    expect(ideaProblems({ ...SCALLOP[0], title: '' })).toContain('title missing');
    expect(ideaProblems({ ...SCALLOP[0], concept: ' ' })).toContain('concept missing (one line: what the board shows)');
    expect(ideaProblems({ ...SCALLOP[0], terrain: 'stormy' })).toContain('unknown terrain mood stormy');
    expect(ideaProblems({ ...SCALLOP[0], bricks: { ...SCALLOP[0].bricks, wall: 'stretcher' } }).join(' ')).toMatch(/no fan centre on this board/);
    expect(ideaProblems({ ...SCALLOP[0], content: [{ ...SCALLOP[0].content[0], modelRef: { source: 'smithsonian', id: 'nope' } }] }).join(' ')).toMatch(/not in the catalog/);
    expect(modelFromCatalog({ source: 'nowhere', id: 'x' })).toBe(null);
    expect(() => ideaRecipe({ ...SCALLOP[0], title: '' })).toThrow(/title missing/);
  });

  it('the seed library: about 30 ideas, every one buildable under the rules, content at board scale, rarely none', () => {
    expect(SEED.length).toBeGreaterThanOrEqual(28);
    expect(new Set(SEED.map((i) => i.title)).size).toBe(SEED.length);
    let none = 0;
    for (const idea of SEED) {
      expect(isIdea(idea), idea.title).toBe(true);
      expect(ideaProblems(idea), idea.title).toEqual([]);
      const r = ideaRecipe(idea);
      if (!r.content.length) { none++; continue; }
      // the subject at board scale: never a speck, and a lone or leading subject at least a quarter of the board's short side
      // (a repeat of three or more may be smaller: the repeat covers the board)
      for (const it of r.content) expect(it.sizeIn, `${idea.title} ${it.content}`).toBeGreaterThanOrEqual(CONTENT_PICK.minSizeIn);
      const big = Math.max(...r.content.map((it) => it.sizeIn));
      if (r.content.length < 3) expect(big, idea.title).toBeGreaterThanOrEqual(0.25 * Math.min(r.board.widthIn, r.board.heightIn));
    }
    expect(none).toBeLessThanOrEqual(Math.ceil(SEED.length / 12)); // Fred: "rarely none"
  });

  it('generate.mjs builds ideas: a named list, or ideas inside a recipe file', () => {
    expect(ideasOf('scallop', DEFAULT_RULES).map((r) => r.name)).toEqual(SCALLOP.map((v) => v.name));
    const mixed = recipesOf([SEED[0], ideaRecipe(SEED[1])], DEFAULT_RULES);
    expect(mixed.every((r) => r.idea && r.tune === false)).toBe(true);
    expect(() => ideasOf('missing.json', DEFAULT_RULES, () => [{ ...SEED[0], title: '' }])).toThrow(/title missing/);
  });
});

describe("weekly boards: Fred's closest saved board", () => {
  const snap = (P, thumb) => ({ P: { widthIn: 6, heightIn: 9, carveZ: 1, noiseType: 'stone', frame: { templateId: 'template_1' }, brickSettings: {}, ...P }, ...(thumb ? { thumbnail: thumb } : {}) });
  const PNG = 'data:image/png;base64,' + Buffer.from('fake').toString('base64');

  it('the idea\'s named board first, else the most alike settings; its picture goes to the sheet', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'fred-boards-'));
    try {
      writeFileSync(path.join(dir, 'claude 51 scallop.json'), JSON.stringify(snap({ frame: { templateId: 'template_13' }, noiseType: 'simplex' }, PNG)));
      writeFileSync(path.join(dir, 'claude 7.json'), JSON.stringify(snap({ noiseType: 'glacier', frame: { templateId: 'template_10' } })));
      writeFileSync(path.join(dir, 'claude 7.jpg'), 'jpg');
      writeFileSync(path.join(dir, 'broken.json'), '{');
      const boards = readFredBoards(dir);
      expect(boards.map((b) => b.name)).toEqual(['claude 51 scallop', 'claude 7']);
      const scallop = ideaRecipe(SCALLOP[0]);
      expect(closestBoard(scallop, boards)).toMatchObject({ why: 'similar', board: { name: 'claude 51 scallop' } });
      const named = ideaRecipe({ ...SCALLOP[0], closest: 'claude_7' });
      expect(closestBoard(named, boards)).toMatchObject({ why: 'named', board: { name: 'claude 7' } });
      expect(similarity(scallop, boards[0])).toBeGreaterThan(similarity(scallop, boards[1]));
      expect(writeThumb(boards[0], dir)).toBe('fred/claude_51_scallop.png');
      expect(writeThumb(boards[1], dir)).toBe('fred/claude_7.jpg');
      expect(closestBoard(scallop, [])).toBe(null);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('the contact sheet: one row per board, the new board then the closest of Fred\'s', () => {
    const facts = (name) => ({ recipe: { name, description: `${name}: x`, params: { carveZ: 1 } }, files: { preview3d: `${name}.png` }, timings: { totalMs: 1 }, ruleViolations: [] });
    const results = [{ ok: true, facts: facts('a') }, { ok: false, name: 'b' }, { ok: true, facts: facts('c') }];
    const m = contactManifest(results, 3, { pairs: [{ name: 'claude 51', file: 'fred/c51.png', why: 'named', score: 3 }, null, null] });
    expect(m.cols).toEqual(['new', "Fred's closest"]);
    expect(m.rows).toHaveLength(2);
    expect(m.cells.map((c) => [c.row, c.col, c.file])).toEqual([[0, 0, 'a.png'], [0, 1, 'fred/c51.png'], [1, 0, 'c.png']]);
    expect(contactManifest(results).cols).toHaveLength(2); // no pairs: as before
  });
});

describe('weekly boards: a removed filter in an idea is repaired', () => {
  it("the creations' Cracked Earth is built as Cracked Rock; other removed filters follow the app's next-filter rule", () => {
    const r = ideaRecipe({ ...SEED[0], params: { ...SEED[0].params, noiseType: 'cracked' } });
    expect(r.params.noiseType).toBe('crackedRock');
    expect(r.idea.repaired).toEqual({ from: 'cracked', to: 'crackedRock' });
    expect(ideaRecipe({ ...SEED[0], params: { ...SEED[0].params, noiseType: 'carved' } }).params.noiseType).toBe('faceted');
    expect(ideaRecipe(SEED[0]).idea.repaired).toBeUndefined();
  });
});

describe('weekly boards: Ally review of Scallop A/B/C (2026-12-31)', () => {
  it("no unrelated pairing: the same frame and a Mesh alone are not 'close' (claude 74 v2 for every Scallop); a subject word is", () => {
    const scallop = ideaRecipe(SCALLOP[1]);
    const P = { widthIn: 10, heightIn: 14, carveZ: 1.4, noiseType: 'faceted', frame: { templateId: 'template_13' }, brickSettings: { pattern: 'stretcher' },
      editorSvg: '<g data-brick="1"></g>', stlLayers: [{ title: 'Ashurbanipal på jagt efter vilde æsler' }], heightLayers: [{}] };
    const v2 = boardTraits('claude 74 v2', { P });
    expect(similarity(scallop, v2)).toBeLessThan(SIMILARITY.min);
    expect(closestBoard(scallop, [v2])).toBe(null);
    const shell = boardTraits('claude 200 shell', { P: { ...P, stlLayers: [{ title: 'Mimachlamys asperrima' }] } });
    expect(closestBoard(scallop, [v2, shell])).toMatchObject({ board: { name: 'claude 200 shell' }, why: 'similar' });
  });

  it('a composed idea reports findings only -- nothing it says was grown or swapped', () => {
    const r = ideaRecipe(SCALLOP[0]);
    const m = { i: 0, content: 'mesh-library', what: 'Mimachlamys asperrima', gridCells: 400, cellIn: 0.05, areaIn2: 0.4, orientedIn: [1, 0.4], extentIn: [1, 0.4], signalOverHills: 1.2, signalOverGrain: 3 };
    const facts = { contentMeasures: [m], thinSpots: { throughAt: [] } };
    const notes = ideaSafety(r, facts);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/^content 1 mesh-library \(Mimachlamys asperrima\): /);
    expect(notes[0]).toMatch(/nothing changed/);
    expect(notes.join(' ')).not.toMatch(/grown|swapped/);
    expect(ideaSafety(r, { contentMeasures: [{ ...m, areaIn2: 4, orientedIn: [2.6, 2.4], extentIn: [2.6, 2.4], signalOverHills: 3 }], thinSpots: { throughAt: [] } })).toEqual([]);
  });
});
