#!/usr/bin/env node
// Weekly boards: build boards from recipes in the REAL app, headless (tools/weekly-boards/harness.mjs), one browser per run.
//
//   node tools/weekly-boards/generate.mjs --recipe <file.json> --out <dir> [--quality preview|full] [--no-verify] [--sheet]
//   node tools/weekly-boards/generate.mjs --random 12 --week-seed 20261230 --date 2026-12-31 --out <dir> --quality preview --sheet
//
//   --recipe   a recipe JSON, or an array of recipes (batch: one browser), or { "recipes": [...] }
//   --random N N recipes from the variety table (recipes.js VARIETY), reproducible from --week-seed; --date names them
//              "weekly <date> 01".."NN" and the recipes are written to <out>/recipes.json (edit it, re-run with --recipe)
//   --quality  preview = the idea build (coarser grid, small PNGs, no project file); full (default) = the board as saved
//   --no-verify  skip the round trip (full quality loads the saved project back in a fresh page and compares the build)
//   --rules <file>  Fred's rules (default tools/weekly-boards/rules.json): frames only / prefer / never, the board size range
//   --frame <id>    impose this frame template on the run's recipes (a rework of one idea)
//   --sheet    also write <out>/review.html: the previews numbered 1..N, the idea as the caption, the recipe collapsed
//   --contact  also write <out>/contact.png: the 3D previews in one image (tools/grid_composite.py)
//   --ideas <list | file>  build IDEA recipes (ideas.js): a named list (ideas.js IDEA_LISTS: scallop, seed) or a JSON file of
//              ideas; each is built as composed (no content tuning). A --recipe file may hold ideas too.
//   --fred-boards <dir>  Fred's saved boards (snapshot JSON files, e.g. the copies of the cloud projects): the review sheet
//              and the contact sheet put each new board next to the closest of his (fred-boards.js)
// Writes per board: <name>.preview3d.png, <name>.preview2d.png, <name>.facts.json (+ <name>.project.json at full quality),
// and <out>/batch.json (every board's facts, in order). Exit 1 when a board failed or a round trip differed.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomRecipes, describeRecipe, placedContent, loadRules, rulesProblems, RULES_FILE } from './recipes.js';
import { openHarness } from './harness.mjs';
import { resolveMeshModels } from './mesh-pick.js';
import { resolvePhotos } from './photo-pick.js';
import { writeReviewSheet, contactManifest } from './sheet.mjs';
import { spawnSync } from 'node:child_process';
import { isIdea, ideaRecipe, IDEA_LISTS } from './ideas.js';
import { readFredBoards, closestBoard, writeThumb } from './fred-boards.js';

export function parseArgs(argv) {
  const opt = { quality: 'full', verify: null, sheet: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-verify') opt.verify = false;
    else if (a === '--verify') opt.verify = true;
    else if (a === '--sheet') opt.sheet = true;
    else if (a === '--contact') opt.contact = true;
    else if (a.startsWith('--')) { const v = argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); opt[a.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = v; }
    else throw new Error(`unexpected argument ${a}`);
  }
  if (!opt.out) throw new Error('--out <dir> is required');
  if (!opt.recipe && !opt.random && !opt.ideas) throw new Error('--recipe <file>, --ideas <list | file> or --random N is required');
  return opt;
}

/** The recipe with frame template `id` (its description re-written when it was the generated one). */
export function withFrame(recipe, id) {
  const out = { ...recipe, frame: id };
  // the content sits in the frame's opening: placed again in the new one (same spot / scale); an item it no longer holds is dropped
  if (Array.isArray(recipe.content) && recipe.content.length) out.content = recipe.content.map((it) => placedContent(out, it)).filter(Boolean);
  if (!recipe.description || recipe.description === describeRecipe(recipe)) out.description = describeRecipe(out);
  return out;
}

/** A recipe file's recipes: one recipe, an array, or { recipes: [...] }. */
export function recipesOf(json, rules) {
  const list = Array.isArray(json) ? json : json && Array.isArray(json.recipes) ? json.recipes : json && Array.isArray(json.ideas) ? json.ideas : [json];
  return list.map((x) => (isIdea(x) ? ideaRecipe(x, rules) : x)); // an idea recipe (ideas.js) -> the recipe it builds
}

/** --ideas: a named list (IDEA_LISTS) or a file of ideas -> recipes. */
export function ideasOf(arg, rules, read = (p) => JSON.parse(readFileSync(p, 'utf8'))) {
  const list = IDEA_LISTS[arg] || recipesOfIdeas(read(arg));
  return list.map((x) => ideaRecipe(x, rules));
}
const recipesOfIdeas = (json) => (Array.isArray(json) ? json : json && Array.isArray(json.ideas) ? json.ideas : [json]);

/** The python that draws the contact sheet (tools/grid_composite.py needs Pillow): WEEKLY_PYTHON, else the repo's .venv, else
 *  'python' on the PATH -- checked for Pillow first, so a PC without it gets a clear line instead of a traceback. */
export function contactPython(env = process.env, root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), run = spawnSync) {
  const venv = path.join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const exe = env.WEEKLY_PYTHON || (existsSync(venv) ? venv : 'python');
  const r = run(exe, ['-c', 'import PIL'], { encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) return { ok: false, exe, why: `${exe} ${r.error ? 'could not start' : 'has no Pillow'}: pip install pillow there, or set WEEKLY_PYTHON to a python that has it (the previews and review.html are written either way)` };
  return { ok: true, exe };
}

/** Build `recipes` into `out`; returns the per-board results ({ ok, facts } | { ok: false, error }). */
export async function generateBoards(recipes, { out, quality = 'full', verify = null, sheet = false, contact = false, rulesFile = fileURLToPath(RULES_FILE), fredBoards = null, log = console.log } = {}) {
  const rules = loadRules(rulesFile);
  mkdirSync(out, { recursive: true });
  // a Mesh item's model from the app's libraries (mesh-pick.js; a recipe already resolved is kept as it is)
  recipes = await resolveMeshModels(recipes, { log, describe: describeRecipe });
  recipes = await resolvePhotos(recipes, { log, describe: describeRecipe }); // a Pixel photo from the app's Openverse search (photo-pick.js)
  const h = await openHarness({ log, cacheDir: path.join(out, 'mesh-cache') }); // Mesh downloads: cached with the run, never in the repo
  const results = [];
  try {
    for (const [i, r] of recipes.entries()) {
      log(`[${i + 1}/${recipes.length}] ${r.name}`);
      try {
        // a tuning swap (recipes.js tuneRecipe) picks its new Mesh model / photo here: no title already on the week's boards
        const resolve = async (next) => {
          const others = recipes.filter((_, k) => k !== i);
          const [m] = await resolveMeshModels([next, ...others], { log, describe: describeRecipe });
          if (m.contentDropped && m.contentDropped.length > ((next.contentDropped || []).length)) return null;
          const [p] = await resolvePhotos([m], { log, describe: describeRecipe });
          return p;
        };
        const facts = await h.buildBoard(r, { out, quality, verify: verify ?? quality === 'full', rules, rulesFile, resolve, file: `${String(i + 1).padStart(2, '0')}_${r.name.replace(/[^A-Za-z0-9._-]+/g, '_')}` });
        recipes[i] = facts.recipe; // the tuned recipe (a swapped model's title counts for the boards after it)
        log(`  done in ${(facts.timings.totalMs / 1000).toFixed(1)} s (build ${(facts.timings.buildMs / 1000).toFixed(1)} s)${facts.roundTrip ? `, round trip ${facts.roundTrip.ok ? `same build${facts.roundTrip.sameProject ? ', same project' : ' (re-saved drawing: ' + facts.roundTrip.projectDiff.join(', ') + ')'}` : 'DIFFERS'}` : ''}`);
        if (facts.ruleViolations.length) log(`  RULES: ${facts.ruleViolations.join('; ')}`);
        results.push({ ok: true, facts });
      } catch (e) {
        log(`  FAILED: ${e.message}`);
        results.push({ ok: false, name: r.name, recipe: r, error: e.message });
      }
    }
  } finally { h.close(); }
  writeFileSync(path.join(out, 'batch.json'), JSON.stringify(results.map((x) => (x.ok ? x.facts : x)), null, 1));
  // each board beside the closest of Fred's saved boards (fred-boards.js), when a folder of them is given
  const boards = fredBoards ? readFredBoards(fredBoards) : null;
  if (fredBoards) log(`Fred's saved boards: ${boards.length} in ${fredBoards}`);
  const pairs = boards && boards.length ? results.map((r) => {
    const c = closestBoard(r.ok ? r.facts.recipe : r.recipe, boards);
    return c ? { name: c.board.name, why: c.why, score: c.score, file: writeThumb(c.board, out) } : { name: null, why: 'none', score: null, file: null }; // none close enough
  }) : null;
  if (pairs) writeFileSync(path.join(out, 'closest.json'), JSON.stringify(pairs, null, 1));
  if (sheet) log(`review sheet: ${writeReviewSheet(out, results, { quality, pairs })}`);
  if (contact && results.some((r) => r.ok)) {
    // one PNG of the 3D previews through the repo's compositor (tools/grid_composite.py)
    writeFileSync(path.join(out, 'contact.json'), JSON.stringify(contactManifest(results, 3, { pairs }), null, 1));
    const python = contactPython();
    if (!python.ok) log(`contact sheet skipped: ${python.why}`);
    else {
      const py = spawnSync(python.exe, [path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../grid_composite.py'), path.join(out, 'contact.json'), out, path.join(out, 'contact.png'),
        '--row-label', ' ', '--col-label', pairs ? '{}' : ' ', '--wrap', '--fit', '--cell-label', 'label={}', '--cell-label', 'build={}'], { encoding: 'utf8', windowsHide: true });
      log(py.status === 0 ? `contact sheet: ${path.join(out, 'contact.png')}` : `contact sheet failed (${python.exe}): ${py.stderr}`);
    }
  }
  return results;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  let opt;
  try { opt = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`generate.mjs: ${e.message}`); process.exit(2); }
  const rulesFile = path.resolve(opt.rules || fileURLToPath(RULES_FILE));
  const rules = loadRules(rulesFile);
  const badRules = rulesProblems(rules);
  if (badRules.length) { console.error(`generate.mjs: ${rulesFile}: ${badRules.join('; ')}`); process.exit(2); }
  let recipes;
  if (opt.random) {
    recipes = randomRecipes(Number(opt.random), Number(opt.weekSeed || Date.now() % 2147483646), { date: opt.date || null, rules });
    recipes = await resolveMeshModels(recipes, { log: console.log, describe: describeRecipe }); // so recipes.json names each model
    recipes = await resolvePhotos(recipes, { log: console.log, describe: describeRecipe }); // ... and each photo (its credit)
    mkdirSync(opt.out, { recursive: true });
    writeFileSync(path.join(opt.out, 'recipes.json'), JSON.stringify(recipes, null, 1));
  } else if (opt.ideas) {
    try { recipes = ideasOf(opt.ideas, rules); } catch (e) { console.error(`generate.mjs: ${e.message}`); process.exit(2); }
    mkdirSync(opt.out, { recursive: true });
    writeFileSync(path.join(opt.out, 'recipes.json'), JSON.stringify(recipes, null, 1)); // the recipes the ideas build (edit, re-run with --recipe)
  } else {
    recipes = recipesOf(JSON.parse(readFileSync(opt.recipe, 'utf8')), rules);
  }
  // --frame <id>: the frame bars imposed on this run's recipes (a rework of one idea); the description follows
  if (opt.frame) recipes = recipes.map((r) => withFrame(r, opt.frame));
  const results = await generateBoards(recipes, { out: opt.out, quality: opt.quality, verify: opt.verify, sheet: opt.sheet, contact: !!opt.contact, rulesFile, fredBoards: opt.fredBoards ? path.resolve(opt.fredBoards) : null });
  const bad = results.filter((r) => !r.ok || (r.facts.roundTrip && !r.facts.roundTrip.ok) || r.facts.ruleViolations.length);
  console.log(`${results.length - bad.length}/${results.length} boards ok`);
  process.exit(bad.length ? 1 : 0);
}
