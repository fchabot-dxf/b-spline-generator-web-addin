// Filter Lab prototypes: one import + one entry per proto file (the browser cannot list a folder). Each file has the
// core/noise mode shape: id, label, cMultiplier, nominalRange, tweaks, fn(su, sv, aspect, params, noiseRefs).
import * as exampleRidges from './example-ridges.js';
// FILTER TERRAIN design round (shots/filter-terrain/DESIGN.md): app filters wrapped with the Shape / Filter Terrain sliders
import { terrStone, terrMycelium, terrMoon, terrEroded, terrDunes, terrReef } from './terrain-decls.js';

export const PROTOS = [
  exampleRidges,
  terrStone, terrMycelium, terrMoon, terrEroded, terrDunes, terrReef,
];
