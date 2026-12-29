// The pinned cases of tests/noise-rework-pins.test.js: the four filters reworked from their Filter Lab protos
// (2026-12-28), each on the lab's DEFAULT board (4 x 6 in at 40 samples / in, the app DEFAULT seed) at default tweaks
// (texture + hills views, and mirrored) and at two non-default tweak sets.
export const hashOf = (f32) => { const b = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength); let h = 0x811c9dc5; for (const x of b) { h ^= x; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };

const cases = (mode, a, b) => [
  { mode, name: 'default tweaks, texture', view: 'texture', tweaks: {} },
  { mode, name: 'default tweaks, hills', view: 'hills', tweaks: {} },
  { mode, name: 'default tweaks, texture, mirror X', view: 'texture', symmetry: 'x', tweaks: {} },
  { mode, name: 'tweak set A, texture', view: 'texture', tweaks: a },
  { mode, name: 'tweak set B, hills, radial', view: 'hills', symmetry: 'radial', tweaks: b },
];

export const PINS = [
  ...cases('mars', { craterAmount: 1.6, freshCraters: 0, fissures: 1, plainsDetail: 0.2 },
    { smallCraters: 2.5, chaosKnobs: 0.2, plainRoughness: 0.9, wrinkleRidges: 1.2, cracksFree: 0 }),
  ...cases('dunes', { windDirection: 135, duneType: 1, duneSize: 1.6, crestSharp: 0.3 },
    { duneType: 0.3, smallDunes: 1, rippleAmount: 0.8, interduneFlats: 0.7 }),
  ...cases('faceted', { stoneSize: 1.6, coursing: 0.6, jointWidth: 0.12, chinkStones: 0.2 },
    { sizeMix: 0.2, jointEven: 1, edgeChamfer: 0.15, faceDome: 0.8, stoneVariety: 0.9, grain: 0 }),
  ...cases('mycelium', { tubeLayout: 0, starCells: 1, cellDensity: 0.6, filamentCount: 6 },
    { hubRim: 1, hubDetail: 0.3, hubSize: 1.4, tubeWidth: 1.5, fineVessels: 0.4, dots: 0, webFree: 0 }),
];
