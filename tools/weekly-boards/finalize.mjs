#!/usr/bin/env node
// Weekly boards, the overnight step (Fred 2026-12-29): the week's final recipes -- the 12 ideas with the review's swaps
// applied (plain JSON: an edit is a changed field) -- built at FULL quality, each loaded back in a fresh page to prove it
// builds the same (the round trip), the review sheet written, then every board that passed saved to the cloud with the
// weekly key (save.mjs). A rework later replaces a board under the same "weekly <date> NN" name.
//
//   WEEKLY_KEY=... node tools/weekly-boards/finalize.mjs <recipes.json> --out <dir> [--no-save] [--dry-run]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { generateBoards, recipesOf } from './generate.mjs';
import { uploadBoards, DEFAULT_API } from './save.mjs';
import { WEEKLY_COUNT, recipeProblems } from './recipes.js';

const args = process.argv.slice(2);
const file = args[0];
const oi = args.indexOf('--out');
if (!file || file.startsWith('--') || oi < 0) { console.error('usage: finalize.mjs <recipes.json> --out <dir> [--no-save] [--dry-run]'); process.exit(2); }
const out = args[oi + 1];
const recipes = recipesOf(JSON.parse(readFileSync(file, 'utf8')));
const problems = recipes.flatMap((r, i) => recipeProblems(r).map((p) => `#${i + 1} ${r.name || ''}: ${p}`));
if (problems.length) { console.error(problems.join('\n')); process.exit(2); }
if (recipes.length !== WEEKLY_COUNT) console.log(`note: ${recipes.length} recipes (a week is ${WEEKLY_COUNT})`);
const save = !args.includes('--no-save');
if (save && !args.includes('--dry-run') && !process.env.WEEKLY_KEY) { console.error('finalize.mjs: WEEKLY_KEY is not set (or pass --no-save)'); process.exit(2); }

const t0 = Date.now();
const results = await generateBoards(recipes, { out, quality: 'full', verify: true, sheet: true, contact: true });
console.log(`built ${results.filter((r) => r.ok).length}/${results.length} in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
let saved = [];
if (save) saved = await uploadBoards(path.resolve(out), { key: process.env.WEEKLY_KEY, api: process.env.WEEKLY_API_URL || DEFAULT_API, dryRun: args.includes('--dry-run') });
const bad = results.filter((r) => !r.ok || !r.facts.roundTrip || !r.facts.roundTrip.ok).length + saved.filter((s) => !s.ok).length;
process.exit(bad ? 1 : 0);
