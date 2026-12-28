/**
 * Mountain Ridges (core/noise/ridges.js), Fred 2026-12-28 ("Filters yes finish it"): the Filter Lab's Carbon proto
 * (proto:ridgescarbon, origin/filter-ridges-carbon 09c66517) graduated as built -- a stream-power drainage DEM, Mirror
 * Detail, zoom gullies. Pinned here: the app filter builds the PROTO's heights (hashes measured on the proto through
 * generateHeightmap on the app's DEFAULT board, before it was copied), the declared tweaks, and that its mirror follows
 * the TEXTURE's symmetry (core/fold.js), which the proto (written before texture symmetry) read from the shape's.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { NoiseModes, NoiseList, NoiseTweaks } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as ridges from '../bspline-frame-builder/b-spline-gen/html/core/noise/ridges.js';

const NX = 121, NZ = 161;
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const board = (tweaks = {}, extra = {}) => ({ ...DEFAULT, nx: NX, nz: NZ, noiseType: 'ridges', filterTweaks: { ridges: tweaks }, ...extra });
const heights = (tweaks, extra) => generateHeightmap(board(tweaks, extra)).heights;

describe('ridges.js: registered, with the proto\'s tweaks', () => {
  it('is in the filter list as Mountain Ridges, after every filter that was there before', () => {
    expect(NoiseModes.ridges).toBe(ridges.fn);
    expect(NoiseList[NoiseList.length - 1]).toEqual({ id: 'ridges', label: 'Mountain Ridges' });
  });
  it('declares Channel Detail / Ridge Spacing / Crest Sharpness / Valley Floor Flatness / Direction / Mirror Detail', () => {
    expect(NoiseTweaks.ridges.map((t) => [t.key, t.default])).toEqual([
      ['channelDetail', 0.55], ['ridgeSpacing', 1], ['crestSharpness', 2.1], ['valleyFlatness', 0.14], ['direction', -25], ['mirrorDetail', 1],
    ]);
  });
});

describe('ridges.js: the app filter builds the proto\'s heights (DEFAULT board, 121 x 161)', () => {
  // measured on tools/filter-lab/protos/mountain-ridges-carbon.js (09c66517) put in NoiseModes for one generateHeightmap
  const PROTO = [
    ['defaults', {}, {}, 'a83604cc68dd9759'],
    ['Channel Detail 0.9, Direction 40, Valley Floor Flatness 0.5', { channelDetail: 0.9, direction: 40, valleyFlatness: 0.5 }, {}, 'b3bf27f4eb30ad3b'],
    ['Ridge Spacing 1.8, Crest Sharpness 3.2, Mirror Detail 0.3', { ridgeSpacing: 1.8, crestSharpness: 3.2, mirrorDetail: 0.3 }, {}, '06e422af5c661ff5'],
    ['defaults, Mirror X & Y, Map Zoom 2 (zoom gullies)', {}, { symmetry: 'radial', mapZoom: 2 }, 'a9a44337bc8fd246'],
    ['defaults, Flat (no hills)', {}, { shapeFlat: true, surfaceHeightIn: 0 }, '221a19726759df5d'],
  ];
  for (const [name, tweaks, extra, hash] of PROTO) {
    it(name, () => { expect(sha(heights(tweaks, extra))).toBe(hash); });
  }
});

describe('ridges.js: Mirror Detail and the texture\'s own symmetry', () => {
  // the largest |h(i, j) - h(NX - 1 - i, j)| over the board, inches: 0 = an exact left / right mirror
  const mirrorError = (h) => {
    let worst = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX >> 1; i++) worst = Math.max(worst, Math.abs(h[j * NX + i] - h[j * NX + NX - 1 - i]));
    return worst;
  };
  it('Mirror Detail 1 (default) on a Mirror X board mirrors exactly; 0.3 keeps the board\'s relief but the halves differ', () => {
    expect(DEFAULT.symmetry).toBe('x');
    expect(mirrorError(heights({}))).toBeLessThan(1e-6);
    expect(mirrorError(heights({ mirrorDetail: 0.3 }))).toBeGreaterThan(0.05);
  });
  it('the mirror is the TEXTURE\'s: texture symmetry None on a Mirror X shape leaves Mirror Detail with nothing to do', () => {
    const none = heights({}, { textureSymmetry: 'none' });
    expect(mirrorError(none)).toBeGreaterThan(0.05);
    expect(sha(heights({ mirrorDetail: 0.3 }, { textureSymmetry: 'none' }))).toBe(sha(none));
    // and a texture Mirror X on an unmirrored shape gives Mirror Detail its two halves back
    const texX = { symmetry: 'none', textureSymmetry: 'x' };
    expect(sha(heights({ mirrorDetail: 0.3 }, texX))).not.toBe(sha(heights({}, texX)));
  });
});
