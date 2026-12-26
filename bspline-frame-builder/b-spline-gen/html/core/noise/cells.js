/**
 * Shared jittered cell noise (Worley-style) for the cell-based filters
 * (T79: Faceted Stone; Hand-Carved and Pond Ripples used it until their
 * removal, Fred 2026-12-26). Promoted
 * from Fred's approved prototypes' helper (proto-filters/_cells.js) so it
 * isn't duplicated.
 *
 * cells(x, y, salt, jitter) -> { f1, f2, id, id2 }
 *   f1 / f2:  distance to the nearest / second-nearest cell point
 *   id / id2: 0..1 value of the nearest / second-nearest cell
 */
const hash = (x, y, s) => {
  const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

export function cells(x, y, salt = 0, jitter = 0.85) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0, id2 = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j;
      const px = cx + 0.5 + (hash(cx, cy, salt) - 0.5) * jitter;
      const py = cy + 0.5 + (hash(cx, cy, salt + 9) - 0.5) * jitter;
      const d = Math.hypot(x - px, y - py);
      if (d < f1) { f2 = f1; id2 = id; f1 = d; id = hash(cx, cy, salt + 3); } else if (d < f2) { f2 = d; id2 = hash(cx, cy, salt + 3); }
    }
  }
  return { f1, f2, id, id2 };
}

/**
 * The seed Fred approved the cell filters at. A filter's lattice salt is
 * its approved salt plus (seed - APPROVED_SEED): seed 42 reproduces the
 * approved layout exactly, every other seed gets its own layout (the
 * prototypes used one fixed lattice for every seed -- 72-79% of Faceted
 * Stone's facets sat in the same place at seeds 42, 7 and 123).
 */
export const APPROVED_SEED = 42;
export function latticeSalt(approvedSalt, seed) {
  return approvedSalt + ((Number.isFinite(seed) ? seed : APPROVED_SEED) - APPROVED_SEED);
}

/**
 * The width of `meshCells` cells of the board's own mesh, in the units of a
 * cell lattice whose coordinate is su * unitsPerSu (su runs 0..1 over half
 * the board width). A cell filter's thin features (seams, rims) must be at
 * least a few mesh cells wide, or the mesh only catches them where they
 * cross a vertex and draws them dotted.
 */
export function meshCellsInLattice(params, unitsPerSu, meshCells) {
  const widthIn = params.widthIn ?? 7;
  const meshIn = widthIn / Math.max(1, (params.nx ?? 141) - 1);
  return (meshCells * meshIn * unitsPerSu) / (widthIn / 2);
}

/**
 * cellGap(x, y, salt, jitter) -> f2 - f1: the distance between the nearest and the second-nearest cell point, the
 * cell-wall field alone (0 on a wall). Its own lattice (an integer hash, no Math.sin: about 4x cheaper than cells()),
 * for filters that read cell walls at every sample (core/noise/leaf-veins.js); cells() above is unchanged.
 */
export function cellGap(x, y, salt = 0, jitter = 0.85) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let d1 = 1e9, d2 = 1e9;
  const s = Math.imul(salt | 0, 0x27d4eb2d);
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j;
      let h = Math.imul(cx, 0x8da6b343) ^ Math.imul(cy, 0xd8163841) ^ s;
      h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
      h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
      h ^= h >>> 15;
      const px = cx + 0.5 + (((h & 0xffff) / 65536) - 0.5) * jitter;
      const py = cy + 0.5 + (((h >>> 16) / 65536) - 0.5) * jitter;
      const dx = x - px, dy = y - py, d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
  }
  return Math.sqrt(d2) - Math.sqrt(d1);
}
