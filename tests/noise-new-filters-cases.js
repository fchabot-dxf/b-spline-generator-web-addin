/**
 * The boards tests/noise-new-filters.test.js hashes the four new filters on (also read by the one-time prototype proof,
 * .evidence/filters-new/proto-hash-proof.test.js.txt). Not a test file.
 */
import { createHash } from 'node:crypto';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { fillFloorIn } from '../bspline-frame-builder/b-spline-gen/html/core/engine/build-thicken-data.js';
import { bandOutlineOf } from '../bspline-frame-builder/b-spline-gen/html/core/flatten-band-outline.js';

export const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);

/** generateHeightmap's params for the app's DEFAULT board (core/state.js) on filter `id`, as core/engine/rebuild.js
 *  terrainParams builds them; `tweaks` = the filter's tweak values (absent = none stored), `over` = other P keys. */
export function defaultBoardParams(id, tweaks, over = {}) {
  const P = { ...DEFAULT, noiseType: id, ...over };
  if (tweaks) P.filterTweaks = { [id]: tweaks };
  const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
  const edgeMargin = (P.edgeMarginIn > 0) ? Math.min(0.49, P.edgeMarginIn / Math.min(P.widthIn, P.heightIn)) : 0;
  return { ...P, nx, nz, edgeMargin, terrainFloorIn: fillFloorIn(P), bandOutline: bandOutlineOf(P) };
}

/** The boards each new filter is hashed on: [name, tweaks, other P keys]. 'flat' = TERRAIN SHAPE Flat (the texture alone),
 *  no mirror, the filter's own shared-slider values. */
export const NEW_FILTER_CASES = {
  wornRock: [
    ['default', undefined],
    ['tweaks A', { layering: 1, wear: 0.2, flowAngle: -40, flowVariation: 0.9, seams: 0.6, massSize: 1.6 }],
    ['tweaks B', { bedsFollowSymmetry: 1, crossBedding: 1, masses: 1, undercuts: 1, pitting: 1, relief: 0.4 }],
  ],
  crackedRock: [
    ['default', undefined],
    ['tweaks A', { network: 1, cracks: 0.9, fineCracks: 0.8, jointAngle: -20, blockSize: 1.5 }],
    ['tweaks B', { cracksFollowSymmetry: 1, chips: 0.2, ledges: 1, roughness: 1, grain: 0.8, relief: 1 }],
  ],
  honeycombRock: [
    ['default', undefined],
    ['tweaks A', { pitSize: 0.75, sizeVariation: 0.5, pitDepth: 1.0, ridgeWidth: 0.35, ridgeSoftness: 0.85, bigHollows: 0.0, nestedPits: 0.6, poreGrain: 0.8 }],
    ['tweaks B', { sizeVariation: 1.0, ridgeWidth: 0.2, ridgeSoftness: 0.5, bigHollows: 1.0, nestedPits: 1.0, poreGrain: 1.0, beddingLines: 0, ridgeFins: 1 }],
  ],
  microscopic: [
    ['default', undefined],
    ['tweaks A', { organismMix: 1, size: 1.5, overlap: 0.5, surfaceNet: 1, backgroundDetail: 0 }],
    ['tweaks B', { centre: 1, arms: 7, discs: 0.6, ribbedForms: 0.4, density: 0.7, lobeDepth: 1, detailFollowsSymmetry: 1 }],
  ],
};
export const FLAT = { shapeFlat: true, surfaceHeightIn: 0, symmetry: 'none' };
/** [case name, params] for one new filter, given its module shape (`shared` = its declared shared-slider values). */
export function casesOf(id, shared = {}) {
  return [
    ...NEW_FILTER_CASES[id].map(([name, tweaks]) => [`${id} ${name}`, defaultBoardParams(id, tweaks)]),
    [`${id} flat, no mirror, its shared values`, defaultBoardParams(id, undefined, { ...FLAT, ...shared })],
  ];
}
