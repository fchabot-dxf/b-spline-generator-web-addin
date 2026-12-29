/**
 * Seat D 2026-10-08 (phone, Photo blur drag at CPU x4: each tick repaints the editor's backdrop -- a 384-wide
 * generateHeightmap, ~72 ms of a ~165 ms tick; the photo sampler about half of it): the per-sample work that is the
 * same for every sample of one heightmap moved out of the loops (terrain.js's filter pick + its noiseRefs object, the
 * photo sampler's tweaks / rotation / cover scale). The OUTPUT must not move by one bit: GOLDEN holds the sha256 of
 * every filter's heightmap and of the photo filter under its tweaks, measured on the code BEFORE that change.
 * Fred 2026-11-23 ("Remove photo"): the photo sampler and its cases left with the photo; every filter's hash is
 * unchanged by that removal (the same GOLDEN values). Fred 2026-12-26: Anatomical / Pond Ripples / Terraced Basalt removed,
 * then Fibrous Grain / Cracked Earth / Hand-Carved / Draped Silk (their cases with them); every other value unchanged.
 * 2026-12-28 (filters-rework): Mars Surface, Wind Dunes, Faceted Stone and Mycelial Web were replaced in place by their
 * approved Filter Lab reworks (owner override 2026-12-26: no old-look pin for a reworked filter): those four values are
 * re-pinned (the Moon v2 precedent), every other value unchanged.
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
  // Back A (Fred 2026-12-28 "Back only is good") and Old female A2 (Fred 2026-12-28 "Row 4, A2 bony"): the fixed templates replaced
  // the old styles in place; pinned when they shipped (main/app-init.js 'anatomy-back-template', 'anatomy-elder-template'; the old
  // Old female's were 3e2d9dde0588f437 / e87d8493a8e704d3)
  ['filter simplex, anatomy elder 0.6', { ...BASE, noiseType: 'simplex', anatomy: 'elder', anatomyAmount: 0.6 }],
  ['filter sculptural, anatomy elder 1, symmetry none', { ...BASE, noiseType: 'sculptural', symmetry: 'none', anatomy: 'elder', anatomyAmount: 1 }],
  ['filter simplex, anatomy back 0.6', { ...BASE, noiseType: 'simplex', anatomy: 'back', anatomyAmount: 0.6 }],
  ['filter sculptural, anatomy back 1, symmetry none', { ...BASE, noiseType: 'sculptural', symmetry: 'none', anatomy: 'back', anatomyAmount: 1 }],
  ['filter sandstone, anatomy back 2', { ...BASE, noiseType: 'sandstone', anatomy: 'back', anatomyAmount: 2 }],
];
// measured on the code before the change (see the header); a missing entry fails, never passes
const GOLDEN = {
  "filter artifact": "70fe1f456535c168",
  "filter dunes": "729862298a91ef52",
  "filter eroded": "72afcb4ab86a16ff",
  "filter faceted": "89732c06ee05b770",
  "filter glacier": "b5267d81486f3436",
  "filter magma": "06b6c36bbc687bf7",
  "filter mars": "78af2c03360cea34",
  "filter moon": "8740c466b0e6d591",
  "filter mycelium": "6b4c8e5215369a74",
  "filter reef": "e02f8c696f1d2b70",
  "filter ridges": "cdd5249a4f1213a0",
  "filter sandstone": "5d5e1b20fd38e4e2",
  "filter scales": "ddfb763cc26d7df6",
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
  "filter simplex, anatomy elder 0.6": "dfbd613b8db908a4",
  "filter sculptural, anatomy elder 1, symmetry none": "c61cd34772348eab",
  "filter simplex, anatomy back 0.6": "8f347a5a0f97f96e",
  "filter sculptural, anatomy back 1, symmetry none": "f4d748b396520de6",
  "filter sandstone, anatomy back 2": "1a343d6be5bccf68",
};

describe('generateHeightmap: every filter, byte-identical to the measured golden output', () => {
  it('hashes', () => {
    const got = Object.fromEntries(CASES().map(([name, p]) => [name, sha(generateHeightmap(p).heights)]));
    if (process.env.PRINT_GOLDEN) console.log('GOLDEN=' + JSON.stringify(got));
    expect(got).toEqual(GOLDEN);
  });
});
