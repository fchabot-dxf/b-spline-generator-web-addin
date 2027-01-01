// Sketch Studio's trace engine in b-spline (Fred 2026-12-31, the Plot's tracing widget: core/plot/trace-pens.js): an EXACT copy of
// packages/core/trace (the Trace app's engine; vendor/ = imagetracerjs 1.2.6, Unlicense) in core/plot/trace/, from the SAME Sketch
// commit as core/plot/shared/ (tools/sync-sketch-plot.mjs SYNC_TARGETS). A file edited here, or one added beside them, fails:
// b-spline's own tweaks live in core/plot/trace-pens.js, never in the copy.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileHash, TRACE_DIR, SKETCH_TRACE, SHARED_DIR, SYNC_TARGETS } from '../tools/sync-sketch-plot.mjs';

const PINNED_TRACE_TREE = '43b8c2c2';
const walk = (dir, base = dir) => readdirSync(dir).flatMap((n) => {
  const p = path.join(dir, n);
  return statSync(p).isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')];
});

describe('core/plot/trace: the pinned copy of Sketch Studio packages/core/trace', () => {
  const source = JSON.parse(readFileSync(path.join(TRACE_DIR, 'SOURCE.json'), 'utf8'));
  const shared = JSON.parse(readFileSync(path.join(SHARED_DIR, 'SOURCE.json'), 'utf8'));

  it("is declared in SYNC_TARGETS, at the plot copy's Sketch commit, the whole packages/core/trace tree", () => {
    expect(SYNC_TARGETS.some((t) => t.dir === TRACE_DIR && t.from === SKETCH_TRACE && t.kind === 'tree')).toBe(true);
    expect(source.commit).toBe(shared.commit);
    expect(source.path).toBe('packages/core/trace');
    expect(source.tree.startsWith(PINNED_TRACE_TREE)).toBe(true);
  });

  it('every copied file matches SOURCE.json byte for byte, and nothing was added beside them; the licences travel with it', () => {
    const onDisk = walk(TRACE_DIR).filter((f) => f !== 'SOURCE.json' && f !== 'LICENSE.md').sort();
    expect(onDisk).toEqual(Object.keys(source.files).sort());
    expect(onDisk.filter((f) => fileHash(readFileSync(path.join(TRACE_DIR, f))) !== source.files[f])).toEqual([]);
    expect(fileHash(readFileSync(path.join(TRACE_DIR, 'LICENSE.md')))).toBe(source.licence.sha256);
    expect(source.licence.sha256).toBe(shared.licence.sha256);
    // the vendored tracer with its own licence (public domain) and the rule that keeps its bytes exact on checkout
    for (const f of ['index.js', 'trace-image.js', 'color-groups.js', 'vendor/imagetracer.js', 'vendor/imagetracer_v1.2.6.js', 'vendor/imagetracer.LICENSE', 'vendor/.gitattributes']) expect(onDisk).toContain(f);
    expect(readFileSync(path.join(TRACE_DIR, 'vendor/imagetracer.LICENSE'), 'utf8')).toContain('released into the public domain');
  });

  it('loads: the vendored tracer and the entry points the wrapper uses', async () => {
    const T = await import('../bspline-frame-builder/b-spline-gen/html/core/plot/trace/index.js');
    expect(typeof T.ImageTracer.imagedataToTracedata).toBe('function');
    for (const k of ['applyThreshold', 'ensureSvgViewBox', 'extractPaletteFromTracedata', 'tracedPathArea', 'normalizeHex', 'hexToRgb']) expect(typeof T[k]).toBe('function');
  });
});
