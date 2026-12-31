// @vitest-environment node
/**
 * Weekly boards (Fred 2026-12-29, tools/weekly-boards): every recipe the variety table can yield is a PORTRAIT board built
 * only from the app's declared tables (frame templates, the Brick frame picker's presets, wall patterns, finishes, corners,
 * filters); the review sheet shows the general idea per numbered card with the recipe collapsed; save.mjs sends the weekly
 * key only in its header, never prints it, and uploads only "weekly ..." boards that were built in full.
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { FRAME_PICKER, FRAME_PRESETS, BRICK_PATTERNS, QUOIN_TYPES } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { BRICK_FINISHES } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-surface-styles.js';
import { NoiseList } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { VARIETY, randomRecipe, randomRecipes, recipeProblems, describeRecipe, WEEKLY_COUNT, DEFAULT_RULES, loadRules, normalizeRules, rulesProblems, allowedFrames, builtRuleViolations } from '../tools/weekly-boards/recipes.js';
import { withFrame } from '../tools/weekly-boards/generate.mjs';
import { reviewSheetHtml } from '../tools/weekly-boards/sheet.mjs';
import { uploadBoards } from '../tools/weekly-boards/save.mjs';
import { projectDiff } from '../tools/weekly-boards/harness.mjs';

const SEEDS = Array.from({ length: 3000 }, (_, i) => i * 7919 + 1);
const offeredPresets = new Set(FRAME_PICKER.flatMap((e) => e.options.map((o) => o.preset)));
const templates = new Set(FRAME_DEFS.templates.map((t) => t.id));

describe('weekly boards: the variety table', () => {
  const recipes = SEEDS.map((s) => randomRecipe(s));

  it('every recipe it yields is a portrait board inside the rules\' sizes', () => {
    const { widthIn: { min: w0, max: w1 }, heightIn: { min: h0, max: h1 } } = DEFAULT_RULES.board;
    for (const r of recipes) {
      const { widthIn: w, heightIn: h } = r.board;
      expect(h > w, `${w}x${h}`).toBe(true);
      expect(w >= w0 && w <= w1 && h >= h0 && h <= h1, `${w}x${h}`).toBe(true);
    }
  });

  it('every recipe uses declared ids only: a template, an offered Brick frame preset, a wall pattern, a live finish', () => {
    for (const r of recipes) {
      expect(recipeProblems(r), JSON.stringify(r)).toEqual([]);
      if (r.frame !== null) expect(templates.has(r.frame)).toBe(true);
      expect(NoiseList.some((n) => n.id === r.params.noiseType)).toBe(true);
      if (!r.bricks) continue;
      const b = r.bricks;
      expect(b.framePreset === 'none' || (FRAME_PRESETS[b.framePreset] && offeredPresets.has(b.framePreset)), b.framePreset).toBeTruthy();
      expect(BRICK_PATTERNS[b.wall], b.wall).toBeTruthy();
      expect(BRICK_FINISHES.find((f) => f.id === b.finish && !f.retired), b.finish).toBeTruthy();
      expect(b.corners === null || !!QUOIN_TYPES[b.corners]).toBe(true);
      // bricks on = something laid
      expect(b.wall !== 'none' || b.framePreset !== 'none').toBe(true);
    }
  });

  it('the choices are the app tables: every template and every picker entry turns up', () => {
    const seenT = new Set(recipes.map((r) => r.frame));
    for (const t of FRAME_DEFS.templates.filter((x) => !x.hidden)) expect(seenT.has(t.id), t.id).toBe(true);
    const seenP = new Set(recipes.filter((r) => r.bricks).map((r) => r.bricks.framePreset));
    for (const e of FRAME_PICKER.filter((x) => x.id !== 'none')) expect(e.options.some((o) => seenP.has(o.preset)), e.id).toBe(true);
  });

  it('a week is reproducible from its seed and names its boards 01..12', () => {
    const a = randomRecipes(WEEKLY_COUNT, 20261230, { date: '2026-12-31' });
    expect(a).toEqual(randomRecipes(WEEKLY_COUNT, 20261230, { date: '2026-12-31' }));
    expect(a.map((r) => r.name)).toEqual(Array.from({ length: 12 }, (_, i) => `weekly 2026-12-31 ${String(i + 1).padStart(2, '0')}`));
    expect(new Set(a.map((r) => JSON.stringify(r.params))).size).toBe(12);
  });

  it('recipeProblems catches a landscape board and unknown ids', () => {
    const ok = randomRecipe(5);
    expect(recipeProblems({ ...ok, board: { widthIn: 9, heightIn: 7 } })).toContain('board 9x7 is not portrait');
    expect(recipeProblems({ ...ok, board: { widthIn: 7, heightIn: 7 } })).toContain('board 7x7 is not portrait');
    expect(recipeProblems({ ...ok, frame: 'template_99' })).toContain('unknown frame template template_99');
    expect(recipeProblems({ ...ok, bricks: { wall: 'nope', framePreset: 'nada' } })).toEqual(['unknown wall pattern nope', 'unknown frame preset nada']);
  });

  it('the description is the general idea, a short phrase, not a settings list', () => {
    const r = { name: 'weekly x', board: { widthIn: 6, heightIn: 9 }, frame: 'template_1', params: { noiseType: 'stone', scale: 3.3, seed: 42, carveZ: 1.25 },
      bricks: { wall: 'none', framePreset: 'plain_soldier_1', finish: 'weathered' } };
    expect(describeRecipe(r)).toBe('Hourglass with stone hills and a weathered plain brick frame');
    for (const x of SEEDS.slice(0, 200).map((s) => randomRecipe(s))) expect(x.description).not.toMatch(/\d/);
  });
});

describe('weekly boards: Fred\'s rules (rules.json)', () => {
  const T = FRAME_DEFS.templates.map((t) => t.id);
  const week = (rules, n = 12, seeds = [1, 2, 3, 4, 5]) => seeds.flatMap((s) => randomRecipes(n, s, { rules }));

  it('every board has frame bars: a random week never yields frame null, and a recipe without a frame is a problem', () => {
    for (const r of week(DEFAULT_RULES, 12, Array.from({ length: 60 }, (_, i) => i + 1))) expect(r.frame, r.name).toMatch(/^template_\d+$/);
    expect(recipeProblems({ ...randomRecipe(3), frame: null })).toContain('no frame template (every board has frame bars)');
    expect(recipeProblems({ ...randomRecipe(3), params: { ...randomRecipe(3).params, backMode: 'rim' } })).toContain('a Rim back turns the frame bars off (every board has frame bars)');
  });

  it('frames.only restricts the picks to the listed templates; a recipe outside it is a problem', () => {
    const rules = normalizeRules({ ...DEFAULT_RULES, frames: { only: ['template_1', 'template_18'] } });
    const picks = new Set(week(rules).map((r) => r.frame));
    expect([...picks].sort()).toEqual(['template_1', 'template_18']);
    expect(recipeProblems({ ...randomRecipe(3, { rules }), frame: 'template_2' }, rules)).toContain('frame template_2 is not allowed by the rules');
  });

  it('frames.never excludes; frames.prefer is picked from most of the time, never forced', () => {
    const never = normalizeRules({ ...DEFAULT_RULES, frames: { never: ['template_1', 'template_9'] } });
    expect(week(never).some((r) => ['template_1', 'template_9'].includes(r.frame))).toBe(false);
    expect(allowedFrames(never)).toHaveLength(T.length - 2);
    const prefer = normalizeRules({ ...DEFAULT_RULES, frames: { prefer: ['template_22'] } });
    const share = week(prefer, 12, Array.from({ length: 20 }, (_, i) => i + 1)).filter((r) => r.frame === 'template_22').length / 240;
    expect(share).toBeGreaterThan(0.5);
    expect(share).toBeLessThan(0.95);
    expect(rulesProblems({ ...DEFAULT_RULES, frames: { only: ['template_1'], never: ['template_1'] } })).toContain('frames: the rules leave no template');
    expect(rulesProblems({ ...DEFAULT_RULES, frames: { never: ['template_99'] } })).toContain('frames.never: unknown template template_99');
  });

  it('the board size range is the rules\' (one source) and is honoured', () => {
    const rules = normalizeRules({ ...DEFAULT_RULES, board: { widthIn: { min: 5, max: 6 }, heightIn: { min: 10, max: 11 } } });
    for (const r of week(rules)) {
      expect(r.board.widthIn >= 5 && r.board.widthIn <= 6 && r.board.heightIn >= 10 && r.board.heightIn <= 11, JSON.stringify(r.board)).toBe(true);
    }
    expect(VARIETY.board.widthIn).toBeUndefined(); // no second copy of the range in the table
    expect(recipeProblems({ ...randomRecipe(4, { rules }), board: { widthIn: 7, heightIn: 10 } }, rules)).toContain("board widthIn 7 is outside the rules' 5..6");
  });

  // Fred 2026-12-31: "1.5 is good" -- his live rules.json max went 1.25 -> 1.5 (larger boards can be taller)
  it('thickness: never more than the rules\' maximum (1.5 in) -- in every recipe, and measured on the built board', () => {
    expect(loadRules().thicknessIn.max).toBe(1.5);
    for (const r of week(DEFAULT_RULES)) expect(r.params.carveZ, r.name).toBeLessThanOrEqual(1.5);
    const r = randomRecipe(8);
    expect(recipeProblems({ ...r, params: { ...r.params, carveZ: 1.75 } })).toContain("board thickness 1.75 in is over the rules' 1.5 in");
    const { carveZ: _drop, ...noDepth } = r.params;
    expect(recipeProblems({ ...r, params: noDepth })).toContain('params.carveZ (the board thickness) must be set, at most 1.5 in');
    // the built board: what the build measured decides, not the recipe
    const built = (measuredIn, extra = {}) => ({ settings: { frameTemplate: 'template_1', frameBars: true, ...extra }, thickness: { carveZ: 1.5, measuredIn } });
    expect(builtRuleViolations(built(1.5))).toEqual([]);
    expect(builtRuleViolations(built(1.56))).toEqual(['board thickness 1.56 in is over 1.5 in']);
    expect(builtRuleViolations(built(1.2, { frameBars: false }))).toEqual(['no frame bars']);
    expect(builtRuleViolations({ settings: { frameTemplate: 'template_1', frameBars: true } })).toEqual(['board thickness ? in is over 1.5 in']);
  });

  it('--frame imposes a template on an idea (a rework); the generated description follows', () => {
    const r = randomRecipe(11, { rules: normalizeRules({ ...DEFAULT_RULES, frames: { only: ['template_1'] } }) });
    const re = withFrame(r, 'template_18');
    expect(re.frame).toBe('template_18');
    expect(re.description.startsWith('Arched Head')).toBe(true);
    expect(withFrame({ ...r, description: 'my own words' }, 'template_18').description).toBe('my own words');
  });
});

describe('weekly boards: the review sheet', () => {
  it('numbers the boards 1..N, the idea as the caption, the recipe collapsed', () => {
    const recipes = randomRecipes(3, 9, { date: '2026-12-31' });
    const results = recipes.map((recipe, i) => ({ ok: true, facts: { recipe, files: { preview3d: `0${i + 1}.preview3d.png`, preview2d: `0${i + 1}.preview2d.png` }, timings: { buildMs: 1000 }, thinSpots: { total: 2 }, warnings: [] } }));
    results[1] = { ok: false, name: recipes[1].name, recipe: recipes[1], error: 'boom' };
    const html = reviewSheetHtml(results);
    expect([...html.matchAll(/<div class="num">(\d+)<\/div>/g)].map((m) => m[1])).toEqual(['1', '2', '3']);
    expect([...html.matchAll(/<figcaption>([^<]*)<\/figcaption>/g)].map((m) => m[1])).toEqual(recipes.map((r) => r.description));
    // the recipe and the notes only inside <details>
    const visible = html.replace(/<details>[\s\S]*?<\/details>/g, '');
    expect(visible).not.toMatch(/noiseType|thin spot/);
    expect(html).toMatch(/<details><summary>recipe<\/summary>.*2 thin spots/);
    expect(html).toContain('not built: boom');
  });
});

describe('weekly boards: save.mjs', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'weekly-save-test-'));
  const P = JSON.stringify({ P: { widthIn: 6, heightIn: 9 } });
  for (const f of ['a', 'b', 'c', 'd']) writeFileSync(path.join(dir, `${f}.project.json`), P);
  writeFileSync(path.join(dir, 'batch.json'), JSON.stringify([
    { name: 'weekly 2026-12-31 01', files: { project: 'a.project.json' }, roundTrip: { ok: true } },
    { name: 'Fred board', files: { project: 'b.project.json' }, roundTrip: { ok: true } },
    { name: 'weekly 2026-12-31 03', files: { preview3d: 'c.png' } }, // a preview build: no project
    { name: 'weekly 2026-12-31 04', files: { project: 'd.project.json' }, roundTrip: { ok: false } },
    { name: 'weekly 2026-12-31 05', error: 'never booted' },
  ]));
  const KEY = 'secret-weekly-key-xyz';

  it('PUTs only built "weekly ..." boards, the key in the X-Weekly-Key header only, never in the log', async () => {
    const calls = [], lines = [];
    const fetchImpl = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, json: async () => ({ ok: true }) }; };
    const res = await uploadBoards(dir, { key: KEY, api: 'https://w.test/', fetchImpl, log: (l) => lines.push(l) });
    expect(calls.map((c) => c.url)).toEqual(['https://w.test/projects/weekly%202026-12-31%2001']);
    expect(calls[0].init.method).toBe('PUT');
    expect(calls[0].init.headers['X-Weekly-Key']).toBe(KEY);
    expect(calls[0].init.headers.Authorization).toBeUndefined();
    expect(calls[0].init.body).toBe(P);
    expect(res.map((r) => r.ok)).toEqual([true, false, false, false, false]);
    expect(lines.join('\n')).not.toContain(KEY);
    expect(JSON.stringify(res)).not.toContain(KEY);
  });

  it('--only picks board numbers; no key -> refuses before any request', async () => {
    const calls = [];
    const fetchImpl = async (url) => { calls.push(url); return { ok: true, status: 200, json: async () => ({}) }; };
    await uploadBoards(dir, { key: KEY, api: 'https://w.test', only: [2, 3], fetchImpl, log: () => {} });
    expect(calls).toEqual([]);
    await expect(uploadBoards(dir, { key: '', fetchImpl, log: () => {} })).rejects.toThrow(/WEEKLY_KEY/);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('weekly boards: the round trip comparator', () => {
  it('names the keys two saved projects differ on, the thumbnail ignored', () => {
    const a = { P: { a: 1, b: [1, 2], editorSvg: '<svg/>' }, preDelta: null, thumbnail: 'x' };
    expect(projectDiff(a, { ...a, thumbnail: 'y' })).toEqual([]);
    expect(projectDiff(a, { ...a, P: { ...a.P, b: [1, 3], c: 0 } })).toEqual(['P.b', 'P.c']);
    expect(projectDiff(a, { ...a, preDelta: [0] })).toEqual(['preDelta']);
  });
});
