/**
 * The four filters reworked from their approved Filter Lab protos (Fred 2026-12-26/27: "Filters yes finish it", "They were
 * amazing"): Mars Surface (proto mars-v2), Wind Dunes (dunes-v2), Faceted Stone (faceted-v3), Mycelial Web (mycelium-v2).
 * Each replaced its core/noise module IN PLACE (owner override 2026-12-26: no old-look pin for a reworked filter), keeping
 * its id, label and place in the dropdown.
 *
 * Pinned here:
 *  1. the heights: generateHeightmap through the lab's path (tools/filter-lab/lab-core.js evaluate, the app's own terrain
 *     code) on the lab's DEFAULT board. The hashes were taken FROM THE PROTO FILES on their branches and matched the app
 *     modules bit for bit (raw filter values max |diff| = 0): .evidence/filters-rework/hash-proof.json, made by
 *     .evidence/filters-rework/proof-proto-equals-app.test.js. So a change to a module that moves a height fails here.
 *  2. the tweak rows each filter declares (NoiseTweaks: key, label, default, range), and that every row reaches the heights.
 *  3. a saved board's OLD tweak keys are ignored (not read, no crash): the heights equal the default ones.
 */
import { describe, it, expect } from 'vitest';
import * as lab from '../tools/filter-lab/lab-core.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { NoiseList, NoiseTweaks, NoiseMetadata, NoiseShared, getTweakDefaults } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { SYMMETRY_FREE } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import { PINS, hashOf } from './noise-rework-pins.cases.js';

// the proto's hash per case (= the app module's), PINS order: default texture, default hills, default mirror X, set A, set B
const HASHES = {
  mars:     ['1abf7c2b', '160be107', '217f2d68', '2615e680', 'eff95f08'],
  dunes:    ['f32d3234', '58d1f4e4', '6261fc69', 'fa3cc3d1', 'a7cf5dec'],
  faceted:  ['0cf86bc8', 'bfa7dd06', 'b8ee0c83', '4bbdfceb', '7db35c37'],
  mycelium: ['2a9511d5', '5ec166d8', '2a3b713f', 'd494fe1c', '7c86508c'],
};

// [key, label, default, min, max, step]: the proto's sliders ([key, label, default, off, on]: a symmetry-free checkbox)
const ROWS = {
  mars: [
    ['craterAmount', 'Craters', 1.0, 0, 2, 0.05], ['freshCraters', 'Fresh Crater', 1.0, 0, 2, 0.05], ['smallCraters', 'Small Craters', 1.0, 0, 3, 0.05],
    ['chaosKnobs', 'Chaos Knobs', 0.6, 0, 1, 0.05], ['fissures', 'Fissures', 0.6, 0, 1, 0.05], ['plainRoughness', 'Plain Roughness', 0.4, 0, 1, 0.05],
    ['plainsDetail', 'Plains Detail', 0.75, 0, 1.5, 0.05], ['wrinkleRidges', 'Wrinkle Ridges', 0.5, 0, 1.5, 0.05],
    ['cracksFree', 'Cracks ignore symmetry', true, 0, 1], // a 'symmetryFree' checkbox row: no range / step
  ],
  dunes: [
    ['windDirection', 'Wind Direction', 20, 0, 360, 5], ['duneSize', 'Dune Size', 1.0, 0.4, 2.5, 0.05], ['duneType', 'Dune Type', 0.0, 0, 1, 0.05],
    ['crestSharp', 'Crest Sharpness', 0.7, 0, 1, 0.05], ['smallDunes', 'Small Dunes', 0.5, 0, 1, 0.05], ['rippleAmount', 'Ripples', 0.35, 0, 1, 0.05],
    ['interduneFlats', 'Interdune Flats', 0.3, 0, 1, 0.05],
  ],
  faceted: [
    ['stoneSize', 'Stone Size', 1.0, 0.5, 2.5, 0.05], ['sizeMix', 'Size Mix', 0.8, 0, 1, 0.05], ['coursing', 'Coursing', 0.0, 0, 1, 0.05],
    ['jointWidth', 'Joint Width', 0.05, 0, 0.3, 0.01], ['jointEven', 'Joint Evenness', 0.5, 0, 1, 0.05], ['edgeChamfer', 'Edge Chamfer', 0.05, 0, 0.3, 0.01],
    ['faceDome', 'Face Dome', 0.0, 0, 1, 0.05], ['stoneVariety', 'Stone Variety', 0.5, 0, 1, 0.05], ['chinkStones', 'Chink Stones', 0.75, 0, 1, 0.05],
    ['grain', 'Grain', 0.4, 0, 1, 0.05],
  ],
  mycelium: [
    ['cellDensity', 'Cell Density', 1.0, 0.3, 1.4, 0.05], ['filamentCount', 'Filament Count', 10, 2, 12, 0.5], ['filamentWaviness', 'Filament Waviness', 0.8, 0, 1, 0.05],
    ['tubeAmount', 'Tube Amount', 1.0, 0, 2, 0.05], ['tubeLayout', 'Tube Layout', 1, 0, 1, 1], ['hubDetail', 'Hub Detail', 0.8, 0, 1, 0.05],
    ['hubRim', 'Hub Rim', 0.0, 0, 1, 0.05], ['hubSize', 'Hub Size', 1.0, 0.7, 1.6, 0.05], ['tubeWidth', 'Tube Width', 1.0, 0.5, 2, 0.05],
    ['fineVessels', 'Fine Vessels', 1.0, 0, 1.5, 0.05], ['tubeFibres', 'Tube Fibres', 0.5, 0, 1, 0.05], ['starCells', 'Star Cells', 0.0, 0, 1.5, 0.05],
    ['dots', 'Dots', 0.5, 0, 1, 0.05],
    ['webFree', 'Web ignores symmetry', true, 0, 1], // a 'symmetryFree' checkbox row
  ],
};
const META = { mars: ['Mars Surface', 3.0, [0.23, 0.71]], dunes: ['Wind Dunes', 2.0, [0.0, 0.6]], faceted: ['Faceted Stone', 2.5, [0.0, 0.99]], mycelium: ['Mycelial Web', 2.4, [0.0, 0.69]] };
// the tweak keys the OLD modules read (origin/main 541e5614); a saved board may still carry them
const OLD_KEYS = {
  mars: { reliefHeight: 1.1, riverDepth: 0.8, craterScale: 0.4, ridgeAmount: 0.15 },
  dunes: { crestSharpness: 3.2, windCurve: 1.2, rippleStrength: 0.15 }, // (the new Crest Sharpness row's key is crestSharp)
  faceted: { facetSize: 0.5, facetHeight: 0.4, seamSoftness: 0.3 },
  mycelium: { tendrilStrength: 0.9, branchStrength: 0.5, nodeStrength: 0.3 },
};
const IDS = Object.keys(ROWS);

describe('reworked filters: the proto heights, pinned', () => {
  PINS.forEach((c, k) => {
    it(`${c.mode}: ${c.name}`, () => {
      const r = lab.evaluate({ ...lab.DEFAULT_STATE, mode: c.mode, view: c.view, symmetry: c.symmetry || 'none', tweaks: c.tweaks });
      expect(r.info.source).toBe('app');
      expect([r.nx, r.nz]).toEqual([161, 241]);
      expect(hashOf(r.heights)).toBe(HASHES[c.mode][k % 5]);
    });
  });
});

describe('reworked filters: id, label, dropdown place, declared tweaks', () => {
  it('keep their id, label and place in the dropdown', () => {
    // (the four filters added 2026-12-28 -- the rocks between Stone and Faceted, Microscopic after Wind Dunes -- sit among
    // them: tests/noise-new-filters.test.js pins where; the reworked ones keep their place relative to the rest)
    const ADDED = ['wornRock', 'crackedRock', 'honeycombRock', 'microscopic'];
    const ids = NoiseList.map((m) => m.id).filter((id) => !ADDED.includes(id));
    expect(ids.slice(ids.indexOf('stone'), ids.indexOf('stone') + 3)).toEqual(['stone', 'faceted', 'sandstone']);
    // (+ the filters that came with Filter Terrain after them: Mountain Ridges, Reptile Scales)
    expect(ids.slice(ids.indexOf('glacier'))).toEqual(['glacier', 'mars', 'moon', 'venus', 'mycelium', 'dunes', 'ridges', 'scales']);
    for (const id of IDS) {
      expect(NoiseList.find((m) => m.id === id).label, id).toBe(META[id][0]);
      expect(NoiseMetadata[id], id).toEqual({ cMultiplier: META[id][1], nominalRange: META[id][2] });
    }
  });
  for (const id of IDS) {
    it(`${id}: NoiseTweaks holds the proto's sliders (key, label, default, range, step)`, () => {
      const sliders = NoiseTweaks[id].filter((t) => !t.type), free = NoiseTweaks[id].filter((t) => t.type);
      expect(sliders.map((t) => [t.key, t.label, t.default, t.min, t.max, t.step])).toEqual(ROWS[id].filter((r) => r.length === 6));
      // the proto's 0 / 1 "... Follow Symmetry" slider = the app's declared symmetry-free checkbox (core/noise/tweaks-ui.js),
      // last in the list, on by default (= the proto's default: the feature crosses the mirror line)
      expect(free.map((t) => [t.type, t.key, t.label, t.default])).toEqual(ROWS[id].filter((r) => r.length === 5).map((r) => [SYMMETRY_FREE, r[0], r[1], r[2]]));
      expect(NoiseTweaks[id].map((t) => t.key)).toEqual(ROWS[id].map((r) => r[0]));
      for (const t of NoiseTweaks[id]) expect(typeof t.desc, t.key).toBe('string');
      expect(getTweakDefaults(id)).toEqual(Object.fromEntries(ROWS[id].map((r) => [r[0], r[2]])));
      expect(lab.protoShapeProblems({ id, label: META[id][0], cMultiplier: META[id][1], nominalRange: META[id][2], tweaks: sliders, fn: lab.modeInfo(id).fn })).toEqual([]);
    });
  }
  it('Mycelial Web: Hub Rim defaults to 0 (the plateau, Fred\'s pick)', () => {
    expect(getTweakDefaults('mycelium').hubRim).toBe(0);
  });
  it('none of the four declares shared-slider values (their protos carried none: the app DEFAULT applies)', () => {
    for (const id of IDS) expect(NoiseShared[id], id).toEqual({});
  });
});

describe('reworked filters: every tweak reaches the heights; old saved keys are ignored', () => {
  // a mirrored board (the two symmetry-free checkboxes act only there), 4 x 6 in at 20 samples / in
  const BOARD = { ...lab.DEFAULT_STATE, symmetry: 'x', res: 20 };
  for (const id of IDS) {
    it(`${id}: each tweak, at its min and its max, gives different heights`, () => {
      for (const [key, , , min, max] of ROWS[id]) {
        const far = key === 'windDirection' ? 90 : max; // (an angle: its max, 360, is its min, 0, again)
        const lo = hashOf(lab.evaluate({ ...BOARD, mode: id, tweaks: { [key]: min } }).heights);
        const hi = hashOf(lab.evaluate({ ...BOARD, mode: id, tweaks: { [key]: far } }).heights);
        expect(lo, `${id}.${key}`).not.toBe(hi);
      }
    });
    it(`${id}: a saved board's old tweak keys (${Object.keys(OLD_KEYS[id]).join(', ')}) change nothing`, () => {
      const P = { ...DEFAULT, widthIn: 4, heightIn: 6, noiseType: id, nx: 81, nz: 121, edgeMargin: 0, terrainFloorIn: DEFAULT.thickness };
      const plain = generateHeightmap({ ...P, filterTweaks: {} }, { mask: null }).heights;
      const old = generateHeightmap({ ...P, filterTweaks: { [id]: { ...OLD_KEYS[id] } } }, { mask: null }).heights;
      expect(plain.some((h) => h !== plain[0])).toBe(true);
      expect(hashOf(old)).toBe(hashOf(plain));
    });
    it(`${id}: folds by the TEXTURE's symmetry (core/fold.js), not the shape's`, () => {
      // a flat board (the texture alone). The protos predate Texture Symmetry and read P.symmetry: with the two apart, a
      // filter that still did would lay a mirrored layout on unmirrored coordinates (and the reverse)
      const P = { ...DEFAULT, widthIn: 4, heightIn: 6, noiseType: id, nx: 81, nz: 121, edgeMargin: 0, terrainFloorIn: DEFAULT.thickness, shapeFlat: true, surfaceHeightIn: 0, filterTweaks: {} };
      const h = (o) => hashOf(generateHeightmap({ ...P, ...o }, { mask: null }).heights);
      const none = h({ symmetry: 'none' }), mirror = h({ symmetry: 'x' });
      expect(mirror).not.toBe(none);
      expect(h({ symmetry: 'x', textureSymmetry: 'none' }), 'shape Mirror X, texture None').toBe(none);
      expect(h({ symmetry: 'none', textureSymmetry: 'x' }), 'shape None, texture Mirror X').toBe(mirror);
      expect(h({ symmetry: 'x', textureSymmetry: 'shape' }), 'Same as shape').toBe(mirror);
    });
  }
});
