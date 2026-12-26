// Filter Lab prototypes: one import + one entry per proto file (the browser cannot list a folder). Each file has the
// core/noise mode shape: id, label, cMultiplier, nominalRange, tweaks, fn(su, sv, aspect, params, noiseRefs).
// (crater-model-v2.js is a helper moon-v2.js imports, not a mode.)
import * as exampleRidges from './example-ridges.js';
import * as moonV2 from './moon-v2.js';

export const PROTOS = [
  exampleRidges,
  moonV2,
];
