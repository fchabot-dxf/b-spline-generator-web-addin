#!/usr/bin/env node
// Weekly boards: upload the built boards of a folder to Fred's cloud with the WEEKLY key (env WEEKLY_KEY, header X-Weekly-Key;
// the worker's weekly-gate.js lets it PUT "weekly ..." projects only). Never the edit password; the key is never printed.
//
//   WEEKLY_KEY=... node tools/weekly-boards/save.mjs <dir> [--only 1,5,12] [--dry-run]
//
// <dir> = a generate.mjs / finalize.mjs output folder: its batch.json lists the boards in order (1..N); each board's
// <file>.project.json is PUT under its recipe name. --only = those board numbers; --dry-run = list, upload nothing.
// WEEKLY_API_URL overrides the worker URL (the app's own REAL_CLOUD, bspline_gen_palette.html).
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WEEKLY_PREFIX } from './recipes.js';

export const DEFAULT_API = 'https://projects-dansemur.dansemur.workers.dev';

/** The uploads a folder holds: [{ n, name, file }] from its batch.json (built boards with a project file, round trip ok). */
export function boardsIn(dir) {
  const batch = JSON.parse(readFileSync(path.join(dir, 'batch.json'), 'utf8'));
  return batch.map((b, i) => ({ n: i + 1, name: b.name, file: b.files && b.files.project ? path.join(dir, b.files.project) : null,
    skip: b.error ? `not built (${b.error})` : !b.files || !b.files.project ? 'no project file (a preview build)' : b.roundTrip && !b.roundTrip.ok ? 'round trip differs'
      : b.ruleViolations && b.ruleViolations.length ? `breaks the rules (${b.ruleViolations.join('; ')})` : null }));
}

/** Upload; returns [{ n, name, status, ok, error? }]. `fetchImpl` for tests. The key goes only into the request header. */
export async function uploadBoards(dir, { key, api = DEFAULT_API, only = null, dryRun = false, fetchImpl = fetch, log = console.log } = {}) {
  if (!dryRun && !key) throw new Error('WEEKLY_KEY is not set');
  const out = [];
  for (const b of boardsIn(dir)) {
    if (only && !only.includes(b.n)) continue;
    if (!b.name || !b.name.startsWith(WEEKLY_PREFIX)) { out.push({ ...b, ok: false, error: `name must start with "${WEEKLY_PREFIX}"` }); log(`#${b.n} ${b.name}: skipped, name must start with "${WEEKLY_PREFIX}"`); continue; }
    if (b.skip) { out.push({ ...b, ok: false, error: b.skip }); log(`#${b.n} ${b.name}: skipped, ${b.skip}`); continue; }
    if (!existsSync(b.file)) { out.push({ ...b, ok: false, error: 'project file missing' }); log(`#${b.n} ${b.name}: project file missing`); continue; }
    const body = readFileSync(b.file, 'utf8');
    if (dryRun) { out.push({ ...b, ok: true, dryRun: true, bytes: body.length }); log(`#${b.n} ${b.name}: would upload ${body.length} bytes`); continue; }
    const r = await fetchImpl(`${api.replace(/\/+$/, '')}/projects/${encodeURIComponent(b.name)}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Weekly-Key': key }, body,
    });
    let reply = {}; try { reply = await r.json(); } catch { /* */ }
    out.push({ n: b.n, name: b.name, status: r.status, ok: r.ok, ...(r.ok ? {} : { error: reply.error || `HTTP ${r.status}` }) });
    log(`#${b.n} ${b.name}: ${r.ok ? 'saved' : `FAILED ${r.status} ${reply.error || ''}`}`);
  }
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--only');
  if (!dir) { console.error('usage: save.mjs <dir> [--only 1,5] [--dry-run]'); process.exit(2); }
  const oi = args.indexOf('--only');
  const only = oi >= 0 ? args[oi + 1].split(',').map(Number) : null;
  try {
    const res = await uploadBoards(dir, { key: process.env.WEEKLY_KEY, api: process.env.WEEKLY_API_URL || DEFAULT_API, only, dryRun: args.includes('--dry-run') });
    const bad = res.filter((r) => !r.ok);
    console.log(`${res.length - bad.length}/${res.length} boards ${args.includes('--dry-run') ? 'ready' : 'saved'}`);
    process.exit(bad.length ? 1 : 0);
  } catch (e) { console.error(`save.mjs: ${e.message}`); process.exit(2); }
}
