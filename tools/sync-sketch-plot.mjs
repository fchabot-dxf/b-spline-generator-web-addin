/**
 * tools/sync-sketch-plot.mjs -- the ONE way Sketch Studio's plotting core comes into b-spline (Fred 2026-12-30, "Plot: full
 * settings inside bspline"; .evidence/plot-shared-plan/PLAN.md section 2, option a). It copies `packages/core/plot` at a NAMED
 * Sketch commit, byte for byte, into core/plot/shared/ and writes core/plot/shared/SOURCE.json (repo, commit, the plot tree,
 * every file's sha-256). Sketch Studio stays the only place that code is edited: tests/plot-shared-pin.test.js fails when a
 * copied file differs from SOURCE.json, and its golden check fails when a sync changes what the fills / outlines draw (a saved
 * board's ink: AGENTS.md rule 3 -- a changed golden ships with a MIGRATIONS entry or Fred's yes).
 *
 * Left out: vendor/earcut.* (not used by plot/: only Sketch's relief-model.js) and any tests/ folder.
 *
 * A second, sibling copy (Fred 2026-12-31, "i want bspline to generate the plotting": an ordinary SVG imported into a Plot): Sketch's
 * SVG reader, packages/core/svg-import.js (paths M..Z, transforms, units) + the one file it imports, packages/core/import-arcs.js,
 * copied the same way into core/plot/svg-import/ with its own SOURCE.json (tests/plot-svg-import-pin.test.js). Both copies come
 * from the SAME commit in one run: SYNC_TARGETS declares them.
 *
 * A third (Fred 2026-12-31, "plot should have the option to upload a vector or a raster, and then we could have a tracing
 * widget"): Sketch's trace engine, packages/core/trace (bitmap -> coloured SVG shapes; vendored imagetracerjs 1.2.6, Unlicense,
 * its licence file and its -text .gitattributes in vendor/ travel in the tree), copied whole into core/plot/trace/
 * (tests/plot-trace-pin.test.js).
 * Usage: node tools/sync-sketch-plot.mjs <Sketch-Studio checkout> <commit>
 *   e.g. node tools/sync-sketch-plot.mjs D:/APPS/Sketch-Studio 3e373ada
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLOT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bspline-frame-builder', 'b-spline-gen', 'html', 'core', 'plot');
export const SHARED_DIR = path.join(PLOT_DIR, 'shared');
export const SVG_IMPORT_DIR = path.join(PLOT_DIR, 'svg-import');
export const TRACE_DIR = path.join(PLOT_DIR, 'trace');
export const SKETCH_PLOT = 'packages/core/plot';
export const SKETCH_TRACE = 'packages/core/trace';
export const SKIP = [/^vendor\/earcut\./, /(^|\/)tests\//];
/** The SVG reader's files, as named in Sketch Studio packages/core/ (svg-import.js imports only ./import-arcs.js). */
export const SVG_IMPORT_FILES = Object.freeze(['svg-import.js', 'import-arcs.js']);
/** Every copy this tool makes. tree: a whole Sketch folder (less `skip`); files: named files of one Sketch folder. */
export const SYNC_TARGETS = Object.freeze([
  Object.freeze({ dir: SHARED_DIR, from: SKETCH_PLOT, kind: 'tree', skip: SKIP,
    note: 'An exact copy of Sketch Studio packages/core/plot. Do not edit here: change it in Sketch Studio, then re-run tools/sync-sketch-plot.mjs.' }),
  Object.freeze({ dir: SVG_IMPORT_DIR, from: 'packages/core', kind: 'files', files: SVG_IMPORT_FILES,
    note: 'An exact copy of Sketch Studio packages/core/svg-import.js and the one file it imports. Do not edit here: change it in Sketch Studio, then re-run tools/sync-sketch-plot.mjs.' }),
  Object.freeze({ dir: TRACE_DIR, from: SKETCH_TRACE, kind: 'tree', skip: [/(^|\/)tests\//],
    note: 'An exact copy of Sketch Studio packages/core/trace (the Trace app\'s engine; vendor/ = imagetracerjs 1.2.6, Unlicense). Do not edit here: change it in Sketch Studio, then re-run tools/sync-sketch-plot.mjs.' }),
]);
/** The hash a copied file is pinned by: sha-256 of its bytes with CRLF read as LF (a Windows checkout may write CRLF). */
export const fileHash = (buf) => createHash('sha256').update(Buffer.from(buf).toString('latin1').replace(/\r\n/g, '\n'), 'latin1').digest('hex');

function main() {
  const [repo, ref] = process.argv.slice(2);
  if (!repo || !ref) { console.error('usage: node tools/sync-sketch-plot.mjs <Sketch-Studio checkout> <commit>'); process.exit(2); }
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { maxBuffer: 64 << 20 });
  const commit = git('rev-parse', `${ref}^{commit}`).toString().trim();
  // the package's licence (Sketch Studio's, PolyForm Noncommercial 1.0.0) travels with each copy
  const licence = git('show', `${commit}:LICENSE.md`);
  for (const t of SYNC_TARGETS) {
    const tree = t.kind === 'tree' ? git('rev-parse', `${commit}:${t.from}`).toString().trim() : null;
    const listed = t.kind === 'tree'
      ? git('ls-tree', '-r', '--name-only', commit, t.from).toString().split('\n').filter(Boolean)
      : t.files.map((f) => `${t.from}/${f}`);
    rmSync(t.dir, { recursive: true, force: true });
    const files = {};
    for (const full of listed) {
      const rel = full.slice(t.from.length + 1);
      if ((t.skip || []).some((re) => re.test(rel))) continue;
      const bytes = git('show', `${commit}:${full}`);
      mkdirSync(path.dirname(path.join(t.dir, rel)), { recursive: true });
      writeFileSync(path.join(t.dir, rel), bytes);
      files[rel] = fileHash(bytes);
    }
    writeFileSync(path.join(t.dir, 'LICENSE.md'), licence);
    const source = t.kind === 'tree'
      ? { note: t.note, repo: 'fchabot-dxf/Sketch-Studio', path: t.from, commit, tree, skipped: (t.skip || []).map(String), licence: { file: 'LICENSE.md', sha256: fileHash(licence) }, files }
      : { note: t.note, repo: 'fchabot-dxf/Sketch-Studio', path: t.from, commit, licence: { file: 'LICENSE.md', sha256: fileHash(licence) }, files };
    writeFileSync(path.join(t.dir, 'SOURCE.json'), JSON.stringify(source, null, 2) + '\n');
    console.log(`synced ${Object.keys(files).length} files from ${commit.slice(0, 8)} into ${path.basename(t.dir)}/${tree ? ` (tree ${tree.slice(0, 8)})` : ''}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
