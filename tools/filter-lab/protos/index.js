// Filter Lab prototypes: one import + one entry per proto file (the browser cannot list a folder). Each file has the
// core/noise mode shape: id, label, cMultiplier, nominalRange, tweaks, fn(su, sv, aspect, params, noiseRefs).
import * as exampleRidges from './example-ridges.js';
import * as reptileScales from './reptile-scales.js';
import { withTerrain } from './with-terrain.js';
// Reptile Scales with the Shape / Filter Terrain sliders (the rolls of its folds are its own terrain)
const terrReptile = withTerrain(reptileScales, reptileScales.terrain, { id: 'terrReptile', label: 'Reptile Scales + terrain (own)' });

export const PROTOS = [
  exampleRidges,
  reptileScales,
  terrReptile,
];
