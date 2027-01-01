#!/usr/bin/env node
// Frame stress sweep (Fred 2026-12-31): lays every case of tools/frame-stress/lib.mjs AXES headless and writes the odd ones.
//
//   node tools/frame-stress/sweep.mjs --shard 1/3 --jobs 8 --out <dir>
//
//   --shard i/n   this node's share: every n-th case, starting at the i-th (default 1/1 = everything)
//   --jobs N      worker processes on this PC (default 1); each takes every N-th case of the shard
//   --out <dir>   where results-<i>of<n>.json goes (default .evidence/frame-stress)
//   --only a,b    only these axes (ids in lib.mjs AXES)
//   --every K     a smoke subset: every K-th case of the shard
//   --projects <dir>  also lay every saved project file (*.json, the app's own Save file) of a folder, as a load lays it
//   --label name  the node's name, written into the results
//   --list        print the axes and their case counts, lay nothing
//
// It is a heavy run: start it through tools/heavy-run.sh / tools/heavy-run.ps1 (the shared CPU lock). Then the card sheets:
//   node tools/frame-stress/sheet.mjs <dir> [<dir> ...]
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, openSync, closeSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadApp, buildCases, projectCases, shardOf, parseShard, runCase, AXES, CHECKS, CAUSES } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
const args = process.argv.slice(2), opt = (name, dflt = null) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; }, flag = (name) => args.includes(`--${name}`);
const [si, sn] = parseShard(opt('shard', '1/1')), [ki, km] = parseShard(opt('sub', '1/1'));
const jobs = Math.max(1, Number(opt('jobs', 1)) || 1), every = Math.max(1, Number(opt('every', 1)) || 1);
const OUT = path.resolve(opt('out', path.join(ROOT, '.evidence/frame-stress'))), only = opt('only') ? opt('only').split(',') : null, projectsDir = opt('projects');
const tag = `${si}of${sn}`, partFile = (k) => path.join(OUT, `.part-${tag}-${k}of${jobs}.json`), progressFile = (k) => path.join(OUT, `.part-${tag}-${k}of${jobs}.progress`);
const isChild = args.includes('--sub');

const app = await loadApp({ migrations: !!projectsDir });
const projects = projectsDir ? projectCases(readdirSync(projectsDir).filter((f) => f.toLowerCase().endsWith('.json')).sort().flatMap((f) => { try { return [{ name: f.replace(/\.json$/i, ''), json: JSON.parse(readFileSync(path.join(projectsDir, f), 'utf8')) }]; } catch (e) { console.error(`[frame-stress] ${f}: not read (${e.message})`); return []; } })) : [];
const all = [...buildCases(app, { only }), ...(only && !only.includes('projects') ? [] : projects)];
const axisCounts = Object.fromEntries([...AXES.map((a) => a.id), 'projects'].map((id) => [id, all.filter((c) => c.axis === id).length]));
if (flag('list')) { for (const a of AXES) console.log(String(axisCounts[a.id]).padStart(6), a.id.padEnd(18), a.what); if (projects.length) console.log(String(projects.length).padStart(6), 'projects'); console.log(String(all.length).padStart(6), 'cases in all'); process.exit(0); }
const mine = shardOf(all, si, sn).filter((_, i) => i % every === 0);
mkdirSync(OUT, { recursive: true });

/** Lay this process's cases; rows of a clean case are { id, axis, ms }. A picture is kept for the first odd case of each
 *  cause + axis + preset, up to CHECKS.examplesPerCause per cause. */
function runCases(cases, progress) {
  const rows = [], kept = new Map(), seen = new Set(), t0 = Date.now();
  const wantPicture = (row) => { let want = false; for (const x of row.causes) { const k = `${x.cause}|${row.axis}|${row.preset}`; if (seen.has(k) || (kept.get(x.cause) || 0) >= CHECKS.examplesPerCause) continue; seen.add(k); kept.set(x.cause, (kept.get(x.cause) || 0) + 1); want = true; } return want; };
  cases.forEach((c, i) => {
    const row = runCase(app, c, { wantPicture });
    rows.push(row.causes.length ? row : { id: row.id, axis: row.axis, ms: row.ms, ...(row.facts && row.facts.probe ? { facts: row.facts } : {}) });
    if (progress && (i % 25 === 24 || i === cases.length - 1)) progress(i + 1, cases.length, Date.now() - t0);
  });
  return rows;
}
const sha = (() => { try { return execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return null; } })();

if (isChild) {
  const part = mine.filter((_, i) => i % km === ki - 1);
  const rows = runCases(part, (done) => writeFileSync(progressFile(ki), String(done)));
  writeFileSync(partFile(ki), JSON.stringify(rows));
  process.exit(0);
}

const started = Date.now();
console.log(`[frame-stress] ${all.length} cases in the sweep; shard ${si}/${sn}${every > 1 ? `, every ${every}` : ''}: ${mine.length} cases, ${jobs} job(s); out ${OUT}`);
let rows;
if (jobs === 1) {
  let last = 0;
  rows = runCases(mine, (done, total, ms) => { if (Date.now() - last > 15000 || done === total) { last = Date.now(); console.log(`[frame-stress] ${done}/${total} (${Math.round(ms / 1000)} s)`); } });
} else {
  // one hidden child per job, its output to a log file; only these children are ever stopped
  const kids = [];
  for (let k = 1; k <= jobs; k++) {
    for (const f of [partFile(k), progressFile(k)]) if (existsSync(f)) rmSync(f);
    const log = openSync(path.join(OUT, `.part-${tag}-${k}of${jobs}.log`), 'w');
    const child = spawn(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', fileURLToPath(import.meta.url), ...args.filter((a, i) => a !== '--jobs' && args[i - 1] !== '--jobs'), '--jobs', String(jobs), '--sub', `${k}/${jobs}`], { cwd: ROOT, stdio: ['ignore', log, log], windowsHide: true });
    kids.push({ k, child, log, done: new Promise((res) => child.on('exit', (code) => res(code))) });
  }
  const stop = () => { for (const kid of kids) try { kid.child.kill(); } catch { /* gone */ } };
  process.on('SIGINT', () => { stop(); process.exit(130); }); process.on('SIGTERM', () => { stop(); process.exit(143); });
  const tick = setInterval(() => { const done = kids.reduce((s, kid) => s + (existsSync(progressFile(kid.k)) ? Number(readFileSync(progressFile(kid.k), 'utf8')) || 0 : 0), 0); console.log(`[frame-stress] ${done}/${mine.length} (${Math.round((Date.now() - started) / 1000)} s)`); }, 20000);
  const codes = await Promise.all(kids.map((kid) => kid.done));
  clearInterval(tick);
  for (const kid of kids) closeSync(kid.log);
  const bad = kids.filter((kid, i) => codes[i] !== 0 || !existsSync(partFile(kid.k)));
  if (bad.length) { console.error(`[frame-stress] ${bad.length} job(s) failed: see ${bad.map((kid) => path.join(OUT, `.part-${tag}-${kid.k}of${jobs}.log`)).join(', ')}`); process.exit(1); }
  // the parts back in the shard's own order
  const parts = kids.map((kid) => JSON.parse(readFileSync(partFile(kid.k), 'utf8'))), at = new Map(parts.flat().map((r) => [r.id, r]));
  rows = mine.map((c) => at.get(c.id)).filter(Boolean);
  for (const kid of kids) for (const f of [partFile(kid.k), progressFile(kid.k), path.join(OUT, `.part-${tag}-${kid.k}of${jobs}.log`)]) if (existsSync(f)) rmSync(f);
  // at most examplesPerCause pictures per cause in the shard's file
  const kept = new Map();
  for (const r of rows) if (r.picture) { const fresh = r.causes.some((x) => (kept.get(x.cause) || 0) < CHECKS.examplesPerCause); if (!fresh) delete r.picture; else for (const x of r.causes) kept.set(x.cause, (kept.get(x.cause) || 0) + 1); }
}
const seconds = Math.round((Date.now() - started) / 1000), odd = rows.filter((r) => r.causes && r.causes.length);
const meta = { sweep: 'frame-stress', sha, label: opt('label', os.hostname()), node: process.version, platform: `${process.platform} ${process.arch}`, cpus: os.cpus().length, shard: [si, sn], jobs, every, only,
  started: new Date(started).toISOString(), seconds, casesInSweep: all.length, casesRun: rows.length, axes: AXES.map((a) => ({ id: a.id, what: a.what, cases: axisCounts[a.id] })), projects: projects.length, ranges: app.RANGES, checks: CHECKS };
const file = path.join(OUT, `results-${tag}${every > 1 ? `-every${every}` : ''}.json`);
writeFileSync(file, JSON.stringify({ meta, rows }));
const tally = {}; for (const r of odd) for (const x of r.causes) tally[x.cause] = (tally[x.cause] || 0) + 1;
console.log(`[frame-stress] done: ${rows.length} cases in ${seconds} s; ${odd.length} odd`);
for (const k of Object.keys(CAUSES)) if (tally[k]) console.log(`  ${String(tally[k]).padStart(6)}  ${CAUSES[k]}`);
console.log(`[frame-stress] wrote ${file}`);
