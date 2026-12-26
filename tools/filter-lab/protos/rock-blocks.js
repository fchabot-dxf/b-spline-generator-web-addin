/**
 * Jointed rock blocks: the block structure shared by the Worn Rock and Cracked Rock prototypes (worn-rock.js,
 * cracked-rock.js). Not a filter by itself (not in index.js PROTOS); it graduates with them, next to cells.js.
 *
 *   1. Slabs  -- parallel main joints at an angle, irregular spacing (a jittered 1-D lattice).
 *   2. Blocks -- each slab is cut by its own cross joints (own spacing, offset and lean), so no cross joint runs
 *                through the whole board.
 *   3. Splits -- about half of the blocks are split once more by a diagonal fracture through their middle (a third
 *                joint direction); the two halves step and lean apart.
 *   4. Planes -- every block is one flat-ish plane: its own height (a broad field read at the block's centre + its own
 *                offset) and its own lean. Neighbours meet at a step along the joint; the step is a blend `eRise` wide
 *                on each side, so a diagonal joint is never a one-mesh-cell stair-step.
 *
 * rockBlocks(opt) -> sample(x0, z0, out): fills
 *   out.h      the block planes' height (about 0.5 +- relief)
 *   out.edge   distance to the nearest joint (x/z units)
 *   out.d1 / out.b1   distance to the nearest MAIN joint, and that joint's number
 *   out.dj / out.jb   distance to the nearest CROSS joint of the point's slab, and that joint's number
 *   out.d3     distance to the point's own block's diagonal split (9 when the block has none)
 *   out.i1     the slab number;  out.p1 / out.pa: position across / along the slabs;  out.x / out.z: warped position
 */
const SLAB = 0.5;   // slab thickness (lattice units at size 1)
const JIT = 0.8;    // joint spacing irregularity
const SPLIT = 0.5;  // share of the blocks that carry a diagonal split

// integer hash -> 0..1
export const h2 = (a, b, s) => {
  let h = Math.imul(a | 0, 0x8da6b343) ^ Math.imul(b | 0, 0xd8163841) ^ Math.imul(s | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export const sm = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

export function rockBlocks({ noiseFine, noiseWarp, seed, angleDeg, size, relief, lean, warp, bend, crossSpread, eRise }) {
  const ang = angleDeg * Math.PI / 180;
  const T1 = SLAB * size;
  const n1x = -Math.sin(ang), n1z = Math.cos(ang);               // normal of the main joints
  const bnd = (b, a, s) => b + h2(b, a, s) * JIT;                // joint b of a salted 1-D lattice, in [b, b + JIT)

  return (x0, z0, out) => {
    // warp = small wobble of the joints; bend = a broad sweep, so the slabs fan and curve across the board
    const x = x0 + noiseWarp.fbm(x0 * 0.8 / size + 5.1, z0 * 0.8 / size + 1.7, 2) * warp
      + noiseWarp.noise2(x0 * 0.22 / size + 40.3, z0 * 0.22 / size + 7.7) * bend;
    const z = z0 + noiseWarp.fbm(x0 * 0.8 / size + 2.3, z0 * 0.8 / size + 8.9, 2) * warp
      + noiseWarp.noise2(x0 * 0.22 / size + 13.9, z0 * 0.22 / size + 27.1) * bend;
    const p1 = x * n1x + z * n1z, pa = x * n1z - z * n1x;
    const q1 = p1 / T1;

    // one block's plane, extended to this point
    const block = (i1, lo1, hi1, i2, lo2, hi2, n2x, n2z, L, off, q2, own) => {
      const c1 = (lo1 + hi1) * 0.5, c2 = (lo2 + hi2) * 0.5;
      const P1 = c1 * T1, P2 = (c2 - off) * L;
      const det = n1x * n2z - n1z * n2x;
      const xc = (P1 * n2z - n1z * P2) / det, zc = (n1x * P2 - P1 * n2x) / det;
      const base = noiseFine.fbm(xc * 0.5 / size + 11.3, zc * 0.5 / size + 4.7, 2) * 0.55
        + (h2(i1, i2, seed + 5) - 0.5) * 0.42;
      const tilt = (q1 - c1) * (h2(i1, i2, seed + 6) - 0.35) * 0.6 + (q2 - c2) * (h2(i1, i2, seed + 7) - 0.5) * 0.4;
      let h = 0.5 + base * relief + tilt * lean;
      if (h2(i1, i2, seed + 12) < SPLIT) {
        const a3 = ang + (0.45 + 0.75 * h2(i1, i2, seed + 13)) * (h2(i1, i2, seed + 14) < 0.5 ? 1 : -1);
        const d = (x - xc) * -Math.sin(a3) + (z - zc) * Math.cos(a3);
        const k = h2(i1, i2, seed + 15) - 0.5;
        h += (sm(0.5 + d / (2 * eRise)) - 0.5) * k * 0.5 * relief + Math.abs(d) * k * 0.9 * lean / size;
        if (own) out.d3 = Math.abs(d);
      } else if (own) out.d3 = 9;
      return h;
    };

    // a slab with its own cross joints: the height at this point as if the point were in slab i1
    const slab = (i1, own) => {
      const lo1 = bnd(i1, 0, seed), hi1 = bnd(i1 + 1, 0, seed);
      const a2 = ang + Math.PI * 0.5 + (h2(i1, 1, seed + 1) - 0.5) * crossSpread;
      const n2x = -Math.sin(a2), n2z = Math.cos(a2);
      const L = T1 * (0.9 + 1.6 * h2(i1, 2, seed + 2));
      const off = h2(i1, 3, seed + 3) * 31;
      const q2 = (x * n2x + z * n2z) / L + off;
      let i2 = Math.floor(q2);
      if (q2 < bnd(i2, i1, seed + 4)) i2--;
      const lo2 = bnd(i2, i1, seed + 4), hi2 = bnd(i2 + 1, i1, seed + 4);
      let h = block(i1, lo1, hi1, i2, lo2, hi2, n2x, n2z, L, off, q2, own);
      const dLo = (q2 - lo2) * L, dHi = (hi2 - q2) * L;
      if (dLo < eRise) {
        const hn = block(i1, lo1, hi1, i2 - 1, bnd(i2 - 1, i1, seed + 4), lo2, n2x, n2z, L, off, q2);
        h += (hn - h) * 0.5 * (1 - sm(dLo / eRise));
      } else if (dHi < eRise) {
        const hn = block(i1, lo1, hi1, i2 + 1, hi2, bnd(i2 + 2, i1, seed + 4), n2x, n2z, L, off, q2);
        h += (hn - h) * 0.5 * (1 - sm(dHi / eRise));
      }
      if (own) { out.dj = Math.min(dLo, dHi); out.jb = dLo < dHi ? i2 : i2 + 1; }
      return h;
    };

    let i1 = Math.floor(q1);
    if (q1 < bnd(i1, 0, seed)) i1--;
    const d1Lo = (q1 - bnd(i1, 0, seed)) * T1, d1Hi = (bnd(i1 + 1, 0, seed) - q1) * T1;
    let h = slab(i1, true);
    if (d1Lo < eRise) h += (slab(i1 - 1, false) - h) * 0.5 * (1 - sm(d1Lo / eRise));
    else if (d1Hi < eRise) h += (slab(i1 + 1, false) - h) * 0.5 * (1 - sm(d1Hi / eRise));

    out.h = h;
    out.d1 = Math.min(d1Lo, d1Hi); out.b1 = d1Lo < d1Hi ? i1 : i1 + 1;
    out.edge = Math.min(out.d1, out.dj);
    out.i1 = i1; out.p1 = p1; out.pa = pa; out.x = x; out.z = z;
  };
}
