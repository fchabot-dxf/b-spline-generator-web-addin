/**
 * tools/sync-sketch-plot.mjs -- the ONE way Sketch Studio's plotting core comes into b-spline (Fred 2026-12-30, "Plot: full
 * settings inside bspline"; .evidence/plot-shared-plan/PLAN.md section 2, option a). It copies `packages/core/plot` at a NAMED
 * Sketch commit, byte for byte, into core/plot/shared/ and writes core/plot/shared/SOURCE.json (repo, commit, the plot tree,
 * every file's sha-256). Sketch Studio stays the only place that code is edited: tests/plot-shared-pin.test.js fails when a
 * copied file differs from SOURCE.json, and its golden check fails when a sync changes what the fills / outlines draw (a saved
 * board's ink: AGENTS.md rule 3 -- a changed golden ships with a MIGRATIONS entry or Fred's yes).
 *
 * Left out: vendor/earcut.* (not used by plot/: only Sketch's relief-model.js) and any tests/ folder.
 * Usage: node tools/sync-sketch-plot.mjs <Sketch-Studio checkout> <commit>
 *   e.g. node tools/sync-sketch-plot.mjs D:/APPS/Sketch-Studio 3e373ada
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHARED_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bspline-frame-builder', 'b-spline-gen', 'html', 'core', 'plot', 'shared');
export const SKETCH_PLOT = 'packages/core/plot';
export const SKIP = [/^vendor\/earcut\./, /(^|\/)tests\//];
/** The hash a copied file is pinned by: sha-256 of its bytes with CRLF read as LF (a Windows checkout may write CRLF). */
export const fileHash = (buf) => createHash('sha256').update(Buffer.from(buf).toString('latin1').replace(/\r\n/g, '\n'), 'latin1').digest('hex');

function main() {
  const [repo, ref] = process.argv.slice(2);
  if (!repo || !ref) { console.error('usage: node tools/sync-sketch-plot.mjs <Sketch-Studio checkout> <commit>'); process.exit(2); }
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { maxBuffer: 64 << 20 });
  const commit = git('rev-parse', `${ref}^{commit}`).toString().trim();
  const tree = git('rev-parse', `${commit}:${SKETCH_PLOT}`).toString().trim();
  const listed = git('ls-tree', '-r', '--name-only', commit, SKETCH_PLOT).toString().split('\n').filter(Boolean);
  rmSync(SHARED_DIR, { recursive: true, force: true });
  const files = {};
  for (const full of listed) {
    const rel = full.slice(SKETCH_PLOT.length + 1);
    if (SKIP.some((re) => re.test(rel))) continue;
    const bytes = git('show', `${commit}:${full}`);
    mkdirSync(path.dirname(path.join(SHARED_DIR, rel)), { recursive: true });
    writeFileSync(path.join(SHARED_DIR, rel), bytes);
    files[rel] = fileHash(bytes);
  }
  // the package's licence (Sketch Studio's, PolyForm Noncommercial 1.0.0) travels with the copy
  const licence = git('show', `${commit}:LICENSE.md`);
  writeFileSync(path.join(SHARED_DIR, 'LICENSE.md'), licence);
  const source = {
    note: 'An exact copy of Sketch Studio packages/core/plot. Do not edit here: change it in Sketch Studio, then re-run tools/sync-sketch-plot.mjs.',
    repo: 'fchabot-dxf/Sketch-Studio', path: SKETCH_PLOT, commit, tree, skipped: SKIP.map(String),
    licence: { file: 'LICENSE.md', sha256: fileHash(licence) },
    files,
  };
  writeFileSync(path.join(SHARED_DIR, 'SOURCE.json'), JSON.stringify(source, null, 2) + '\n');
  console.log(`synced ${Object.keys(files).length} files from ${commit.slice(0, 8)} (plot tree ${tree.slice(0, 8)})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
