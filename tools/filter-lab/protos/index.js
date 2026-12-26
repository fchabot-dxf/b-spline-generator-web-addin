// Filter Lab prototypes: one import + one entry per proto file (the browser cannot list a folder). Each file has the
// core/noise mode shape: id, label, cMultiplier, nominalRange, tweaks, fn(su, sv, aspect, params, noiseRefs).
import * as exampleRidges from './example-ridges.js';
import * as myceliumV2 from './mycelium-v2.js';

export const PROTOS = [
  exampleRidges,
  myceliumV2,
];
