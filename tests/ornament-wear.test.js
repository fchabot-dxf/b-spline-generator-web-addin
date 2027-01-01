/**
 * Ornament wear (Fred 2026-12-31, "can ornament also get weathered"): an ornament / quoin-face piece follows the Finish / Wear.
 * Measured on the app's own brickTopHeight with the Weathered style resolved at a Wear (styleAtWear + styledSet, as the height
 * mask builds its set). FAILS before the change: ornament and quoin-look pieces ignored the Wear (heights identical at every Wear).
 */
import { describe, it, expect } from 'vitest';
import { brickTopHeight } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-profile.js';
import { brickSetById } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { styleAtWear, styledSet, surfaceStyleById } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-surface-styles.js';

const setAt = (wear) => styledSet(brickSetById(1), wear === null ? surfaceStyleById('clean') : styleAtWear(surfaceStyleById('weathered'), wear));
const poly = [{ x: 0, y: 0 }, { x: 1.75, y: 0 }, { x: 1.75, y: 1.75 }, { x: 0, y: 1.75 }];
const stone = (profile, relief, face = 'motif') => ({ id: 'q1', polygon: poly, kind: 'frame', heightOffset: 0,
  quoinLook: { edge: 'square', edgeIn: 0.04, face, motif: 'bold_rosette', motifProfile: profile, motifRelief: relief } });
const tile = { id: 't1', polygon: poly, kind: 'frame', heightOffset: 0, ornament: { id: 'bold_rosette', profile: 'rounded', relief: 'raised', up: { x: 0, y: -1 } } };
let detail = -0.8;
const grid = (b, set) => { const o = []; for (let i = 1; i < 35; i++) for (let j = 1; j < 35; j++) o.push(brickTopHeight(i * 0.05, j * 0.05, b, set, 7, () => detail)); return o; };
const maxDiff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

describe('ornament wear', () => {
  const cases = [['rounded raised', stone('rounded', 'raised')], ['beveled incised', stone('beveled', 'incised')], ['plain face', stone('rounded', 'raised', 'plain')], ['band ornament tile', tile]];
  for (const [name, b] of cases) {
    it(`${name}: Wear 1 changes the heights, never above the unworn piece, never below the ground`, () => {
      const base = grid(b, setAt(null)), worn = grid(b, setAt(1));
      expect(maxDiff(base, worn)).toBeGreaterThan(0.01);
      worn.forEach((v, i) => { expect(v).toBeLessThanOrEqual(base[i] + 1e-9); expect(v).toBeGreaterThanOrEqual(0); });
    });
    it(`${name}: Wear 0 (Weathered at Wear 0, and New) leaves the piece as it was`, () => {
      const plain = grid(b, brickSetById(1));
      expect(maxDiff(plain, grid(b, setAt(null)))).toBe(0);
      expect(maxDiff(grid(b, setAt(0)).map((v) => v), plain)).toBeLessThan(1e-9);
    });
    it(`${name}: the wear is patchy -- some of the face stays clean while some is bitten deep`, () => {
      detail = 1; const base = grid(b, setAt(null)), worn = grid(b, setAt(1)).map((v, i) => base[i] - v);
      const clean = worn.filter((d) => d < 0.002).length / worn.length;
      expect(clean).toBeGreaterThan(0.2);
      expect(Math.max(...worn)).toBeGreaterThan(0.03); detail = -0.8;
    });
  }
  it('more Wear bites a larger area', () => {
    const b = cases[0][1], base = grid(b, setAt(null));
    const area = (w) => grid(b, setAt(w)).filter((v, i) => base[i] - v > 0.004).length;
    expect(area(1)).toBeGreaterThan(area(0.3));
  });
});
