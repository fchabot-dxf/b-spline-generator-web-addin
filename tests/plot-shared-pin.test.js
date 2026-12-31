// The shared plotting core (Fred 2026-12-30, "Plot: full settings inside bspline"; .evidence/plot-shared-plan/PLAN.md): an EXACT
// copy of Sketch Studio's packages/core/plot at one named commit, in core/plot/shared/ (tools/sync-sketch-plot.mjs). This file
// pins (1) the commit, (2) every copied file's hash against SOURCE.json -- a file edited here fails -- and (3) what the fills
// and outlines DRAW on fixed shapes: a sync that changes a saved board's ink fails the golden and ships with a MIGRATIONS entry
// or Fred's yes (AGENTS.md rule 3).
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileHash, SHARED_DIR } from '../tools/sync-sketch-plot.mjs';

const PINNED_COMMIT = '3e373ada30efa2c8cda79bc7d7d8afd7223508ef';
const PINNED_PLOT_TREE = '4cc1ac8b990bc7ce6bf21513607d1f6c00a8090a';

const walk = (dir, base = dir) => readdirSync(dir).flatMap((n) => {
  const p = path.join(dir, n);
  return statSync(p).isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')];
});

describe('core/plot/shared: the pinned copy of Sketch Studio packages/core/plot', () => {
  const source = JSON.parse(readFileSync(path.join(SHARED_DIR, 'SOURCE.json'), 'utf8'));

  it('is the pinned Sketch commit and plot tree', () => {
    expect(source.commit).toBe(PINNED_COMMIT);
    expect(source.tree).toBe(PINNED_PLOT_TREE);
    expect(source.path).toBe('packages/core/plot');
  });

  it('every copied file matches SOURCE.json byte for byte, and nothing was added beside them', () => {
    const onDisk = walk(SHARED_DIR).filter((f) => f !== 'SOURCE.json' && f !== 'LICENSE.md').sort();
    expect(onDisk).toEqual(Object.keys(source.files).sort());
    const changed = onDisk.filter((f) => fileHash(readFileSync(path.join(SHARED_DIR, f))) !== source.files[f]);
    expect(changed).toEqual([]);
    expect(fileHash(readFileSync(path.join(SHARED_DIR, 'LICENSE.md')))).toBe(source.licence.sha256);
    // the parts the plan names are there; earcut (not used by plot/) is not
    for (const f of ['index.js', 'fills/index.js', 'outlines/index.js', 'clip.js', 'vendor/clipper.js', 'svg/index.js', 'params.js']) expect(onDisk).toContain(f);
    expect(onDisk.some((f) => f.startsWith('vendor/earcut'))).toBe(false);
  });

  it('declares the fills and outline styles Pen Plotter offers (read from the copy, not restated here)', async () => {
    const { FILL_PATTERNS } = await import('../bspline-frame-builder/b-spline-gen/html/core/plot/shared/fills/index.js');
    const { OUTLINE_STYLES } = await import('../bspline-frame-builder/b-spline-gen/html/core/plot/shared/outlines/index.js');
    expect(FILL_PATTERNS.map((p) => p.id)).toEqual(['hatch', 'concentric', 'crosshatch', 'zigzag', 'stipple', 'dots']);
    expect(OUTLINE_STYLES.map((s) => s.id)).toEqual(['normal', 'dashed', 'jagged']);
  });

  // ── the golden: what each fill / outline draws on fixed shapes, at its declared defaults (ids left out: two module counters)
  // every shape read through the copy's own flattener (line / rect / ellipse / polyline -> points)
  const geomHash = async (shapes) => {
    const { shapeToPolyline } = await import('../bspline-frame-builder/b-spline-gen/html/core/plot/shared/index.js');
    const pts = shapes.map((s) => shapeToPolyline(s).map(([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`).join(' '));
    return createHash('sha256').update(pts.join('\n')).digest('hex').slice(0, 16) + `/${shapes.length}`;
  };
  const SHAPES = [
    { id: 'r', type: 'rect', x: 0, y: 0, w: 40, h: 25 },
    { id: 'e', type: 'ellipse', cx: 70, cy: 15, rx: 18, ry: 11 },
    { id: 'c', type: 'polyline', points: [[0, 40], [30, 40], [30, 50], [12, 50], [12, 70], [0, 70], [0, 40]] }, // concave L, closed
  ];
  const GOLDEN_FILLS = {
    hatch: 'b2b184edcdffbe2e/59 56134271fa8a1429/56',
    concentric: 'be97a1bbfb2685ee/15 439f81e601eb1233/14',
    crosshatch: '974b6a7dbdcc767b/118 0f7e8b4b1cb95603/111',
    zigzag: '6a58ce7352b6ca34/34 86f86527c8092c95/33',
    stipple: '316f36d221c68cf2/523 45ec39ff09389944/438',
    dots: 'cc2c3de8272aeab2/533 fa58d7fa4b55f222/453',
  };
  const GOLDEN_OUTLINES = { normal: 'bf2d99b38be5eb31/6', dashed: '78f36626abdc3025/230', jagged: '499dc89a00a5eff6/6' };

  it('the fills draw exactly what they drew at the pin (each at its declared defaults, + a 1 mm offset)', async () => {
    const { FILL_PATTERNS, expandLayerWithFill } = await import('../bspline-frame-builder/b-spline-gen/html/core/plot/shared/fills/index.js');
    const got = {};
    for (const p of FILL_PATTERNS) {
      const plain = expandLayerWithFill({ shapes: SHAPES, fill: { pattern: p.id } }).slice(SHAPES.length);
      const offset = expandLayerWithFill({ shapes: SHAPES, fill: { pattern: p.id, offset: 1 } }).slice(SHAPES.length);
      got[p.id] = `${await geomHash(plain)} ${await geomHash(offset)}`;
    }
    expect(got).toEqual(GOLDEN_FILLS);
  });

  it('the outline styles draw exactly what they drew at the pin (2 passes)', async () => {
    const { OUTLINE_STYLES, expandLayerOutline } = await import('../bspline-frame-builder/b-spline-gen/html/core/plot/shared/outlines/index.js');
    const got = {};
    for (const s of OUTLINE_STYLES) got[s.id] = await geomHash(expandLayerOutline(SHAPES, { style: s.id, passes: 2 }));
    expect(got).toEqual(GOLDEN_OUTLINES);
  });
});
