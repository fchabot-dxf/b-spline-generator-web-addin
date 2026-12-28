/**
 * Seat D 2026-10-08 (phone, Photo blur drag at CPU x4: each tick repaints the editor's backdrop -- a 384-wide
 * generateHeightmap, ~72 ms of a ~165 ms tick; the photo sampler about half of it): the per-sample work that is the
 * same for every sample of one heightmap moved out of the loops (terrain.js's filter pick + its noiseRefs object, the
 * photo sampler's tweaks / rotation / cover scale). The OUTPUT must not move by one bit: GOLDEN holds the sha256 of
 * every filter's heightmap and of the photo filter under its tweaks, measured on the code BEFORE that change.
 * Fred 2026-11-23 ("Remove photo"): the photo sampler and its cases left with the photo; every filter's hash is
 * unchanged by that removal (the same GOLDEN values). Fred 2026-12-26: Anatomical / Pond Ripples / Terraced Basalt removed,
 * then Fibrous Grain / Cracked Earth / Hand-Carved / Draped Silk (their cases with them); every other value unchanged.
 * Fred 2026-12-28: Worn Rock / Cracked Rock / Honeycomb Rock / Microscopic added (pinned when they shipped; their heights
 * equal their Filter Lab prototypes', tests/noise-new-filters.test.js); every other value unchanged.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { NoiseModes } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
const BASE = {
  widthIn: 7, heightIn: 9, carveZ: 1.5, seed: 42, scale: 3.7, macroScale: 0.65, mapZoom: 1, seedOffsetX: 0.03, seedOffsetY: -0.02,
  octaves: 4, roughness: 0.5, edgeMargin: 0.2, symOffsetX: 0, symOffsetY: 0, warpIntensity: 1.0, symmetry: 'none', nx: 48, nz: 62,
};
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const CASES = () => [
  ...Object.keys(NoiseModes).sort().map((id) => [`filter ${id}`, { ...BASE, noiseType: id }]),
  ['filter simplex, isolateSkeleton', { ...BASE, noiseType: 'simplex', isolateSkeleton: true }],
  ['filter simplex, symmetry radial', { ...BASE, noiseType: 'simplex', symmetry: 'radial', symOffsetX: 0.05 }],
  // ANATOMY (Fred 2026-12-24, core/noise/anatomy.js): the Gaunt body shaped into a filter (pinned when it shipped)
  ['filter simplex, anatomy gaunt 0.6', { ...BASE, noiseType: 'simplex', anatomy: 'gaunt', anatomyAmount: 0.6 }],
  ['filter sculptural, anatomy gaunt 1, symmetry x', { ...BASE, noiseType: 'sculptural', symmetry: 'x', anatomy: 'gaunt', anatomyAmount: 1 }],
  ['filter sandstone, anatomy gaunt 2', { ...BASE, noiseType: 'sandstone', anatomy: 'gaunt', anatomyAmount: 2 }],
];
// measured on the code before the change (see the header); a missing entry fails, never passes
const GOLDEN = {
  "filter artifact": "70fe1f456535c168",
  "filter dunes": "92b681846b89ca0d",
  "filter eroded": "72afcb4ab86a16ff",
  "filter faceted": "8f878f5a69bca032",
  "filter glacier": "b5267d81486f3436",
  "filter magma": "06b6c36bbc687bf7",
  "filter mars": "0ae0ac7692aa2c99",
  "filter moon": "8740c466b0e6d591",
  "filter mycelium": "5ffdf06ea3d022c9",
  "filter reef": "e02f8c696f1d2b70",
  "filter sandstone": "5d5e1b20fd38e4e2",
  "filter sculptural": "54aaa9b9448a2b61",
  "filter simplex": "7d7fe10f715212ce",
  "filter stone": "a934b30b512c4fa4",
  "filter venus": "cf0d5b8d4153cc3d",
  "filter simplex, isolateSkeleton": "68623755e3aefc51",
  "filter simplex, symmetry radial": "41a662ce2f26c056",
  "filter simplex, anatomy gaunt 0.6": "e3039b9dc652255b",
  "filter sculptural, anatomy gaunt 1, symmetry x": "6a27d78790cb5179",
  "filter sandstone, anatomy gaunt 2": "96425685c6d05dc7",
  "filter wornRock": "fc786f5261a3d7c4",
  "filter crackedRock": "92b2113721490bbe",
  "filter honeycombRock": "2a875456dc5b3b0a",
  "filter microscopic": "d23eb3762103e4af",
};

describe('generateHeightmap: every filter, byte-identical to the measured golden output', () => {
  it('hashes', () => {
    const got = Object.fromEntries(CASES().map(([name, p]) => [name, sha(generateHeightmap(p).heights)]));
    if (process.env.PRINT_GOLDEN) console.log('GOLDEN=' + JSON.stringify(got));
    expect(got).toEqual(GOLDEN);
  });
});
