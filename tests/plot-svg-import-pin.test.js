// Sketch Studio's SVG reader in b-spline (Fred 2026-12-31, an ordinary SVG imported into a Plot: core/plot/plain-svg.js): an EXACT
// copy of packages/core/svg-import.js and the one file it imports (import-arcs.js), in core/plot/svg-import/, from the SAME Sketch
// commit as core/plot/shared/ (tools/sync-sketch-plot.mjs SYNC_TARGETS). A file edited here, or one added beside them, fails.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileHash, SVG_IMPORT_DIR, SVG_IMPORT_FILES, SHARED_DIR } from '../tools/sync-sketch-plot.mjs';

describe('core/plot/svg-import: the pinned copy of Sketch Studio packages/core/svg-import.js', () => {
  const source = JSON.parse(readFileSync(path.join(SVG_IMPORT_DIR, 'SOURCE.json'), 'utf8'));
  const shared = JSON.parse(readFileSync(path.join(SHARED_DIR, 'SOURCE.json'), 'utf8'));

  it("is the plot copy's Sketch commit, from packages/core", () => {
    expect(source.commit).toBe(shared.commit);
    expect(source.path).toBe('packages/core');
    expect(Object.keys(source.files).sort()).toEqual([...SVG_IMPORT_FILES].sort());
  });

  it('every copied file matches SOURCE.json byte for byte, and nothing was added beside them; the licence travels with it', () => {
    const onDisk = readdirSync(SVG_IMPORT_DIR).filter((f) => f !== 'SOURCE.json' && f !== 'LICENSE.md').sort();
    expect(onDisk).toEqual(Object.keys(source.files).sort());
    expect(onDisk.filter((f) => fileHash(readFileSync(path.join(SVG_IMPORT_DIR, f))) !== source.files[f])).toEqual([]);
    expect(fileHash(readFileSync(path.join(SVG_IMPORT_DIR, 'LICENSE.md')))).toBe(source.licence.sha256);
    expect(source.licence.sha256).toBe(shared.licence.sha256);
  });

  it('is self-contained: svg-import.js imports only ./import-arcs.js, which imports nothing', () => {
    const imports = (f) => [...readFileSync(path.join(SVG_IMPORT_DIR, f), 'utf8').matchAll(/^import\b[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    expect(imports('svg-import.js')).toEqual(['./import-arcs.js']);
    expect(imports('import-arcs.js')).toEqual([]);
  });
});
