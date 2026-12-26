/**
 * Cracked Rock (Filter Lab prototype, Fred 2026-12-26). Designed from Fred's rock reference photos (the fractured
 * cliff, the slate cleavage, the top-down crack network, the crumbly broken face): a fractured rock face. Angular
 * blocks with chipped edges, rough faces with step ledges, and joints that stop and branch.
 *
 *   1. Blocks  -- a Voronoi of blocks on a lattice stretched along Joint Angle. Network 0: the cells are long and
 *                 thin -- parallel slabs whose joints run a while, then stop or branch into the next one (refs 3-4);
 *                 Network 1: no stretch -- a polygonal crack network (ref 6). Each block is a plane with its own
 *                 height and lean; neighbours meet at a crisp step (a blend 1.25 mesh cells each side; at a corner the
 *                 three blocks share it evenly).
 *   2. Splits  -- about half of the blocks are split once more by a straight fracture that ends at the block's edge.
 *   3. Ledges  -- some blocks carry step ledges: a sawtooth of treads and sharp risers parallel to the joints.
 *   4. Chips   -- the higher block's edge is broken off in angular facets: a straight bevel whose width and depth
 *                 change from piece to piece along the edge (piecewise linear, so the edge is ragged, not a chamfer).
 *   5. Cracks  -- every joint and split is a round-bottomed crack that opens and closes along its length; some joints
 *                 are closed (a step, no crack).
 *   6. Fine cracks -- hairlines across the blocks, in patches; Network turns them from cleavage-parallel to polygonal.
 *   7. Faces   -- rough fractured faces (ridged noise) + a light grain.
 * Symmetry: on a mirrored board the blocks and cracks are laid on the UNFOLDED board (rock-blocks.js boardFrame), so a
 * crack crosses the mirror line as one straight crack, never a chevron; each block's height and lean are read from
 * smooth fields at its MIRRORED centre, so the big height pattern stays mirrored (measured: the heights correlate 0.46 ..
 * 0.62 with their mirror image, 0.62 .. 0.76 after a 0.35 in blur; seeds 42, 1, 2 -- the blocks themselves differ, so
 * not 1). "Cracks Follow Symmetry" = 1 mirrors the cracks with the ground (the round-1 chevrons, correlation 1).
 * Speed: the per-board setup is built once per heightmap and each block's constants once per board (cache below).
 * Defaults from the round-2 scorer sweeps (DINOv2 vs Fred's refs 3, 4, 6, 7; seeds 42, 1, 2) + the eye.
 * Clean on the mesh: a step is a blend at least 2.5 mesh cells wide, a crack at least 5, a chip facet at least 3; the
 * grain's finest wave is at least 6 mesh cells long. The mirror line is flat (mirror-seam.js).
 */
import { cellGap } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/cells.js';
import { mirrorSeam } from '../../../bspline-frame-builder/b-spline-gen/html/core/noise/mirror-seam.js';
import { h2, sm, symmetryOf, boardFrame, meshUnits } from './rock-blocks.js';

export const id = 'crackedRock';
export const label = 'Cracked Rock';
export const cMultiplier = 3.0;
// MEASURED in the lab (tools/filter-lab, 2026-12-26): default tweaks, seeds 1-6 + 42, 4x6 board, the 0.5 / 99.5 percentiles
export const nominalRange = [0.15, 0.80]; // p0.5 0.149 / 0.154, p99.5 0.774 / 0.807 (no mirror / Mirror X)

export const tweaks = [
  { key: 'cracks',     label: 'Cracks',        default: 0.45,  min: 0.0, max: 1.0, step: 0.05, desc: 'Depth of the fractures along the joints' },
  { key: 'network',    label: 'Network',       default: 0.3,  min: 0.0, max: 1.0, step: 0.05, desc: '0 = parallel slabs, 1 = a polygonal crack network' },
  { key: 'fineCracks', label: 'Fine Cracks',   default: 0.25, min: 0.0, max: 1.0, step: 0.05, desc: 'Hairline cracks across the blocks' },
  { key: 'jointAngle', label: 'Joint Angle',   default: 35,   min: -90, max: 90,  step: 1,    desc: 'Direction of the main joints (degrees; 0 = level)' },
  { key: 'blockSize',  label: 'Block Size',    default: 0.85,  min: 0.4, max: 2.5, step: 0.05, desc: 'Size of the rock blocks' },
  { key: 'relief',     label: 'Block Relief',  default: 0.6,  min: 0.0, max: 1.0, step: 0.05, desc: 'How far the blocks step and lean against each other' },
  { key: 'chips',      label: 'Chipped Edges', default: 0.8,  min: 0.0, max: 1.0, step: 0.05, desc: 'Broken, angular block edges' },
  { key: 'ledges',     label: 'Step Ledges',   default: 0.6,  min: 0.0, max: 1.0, step: 0.05, desc: 'Stepped ledges on the block faces' },
  { key: 'roughness',  label: 'Roughness',     default: 0.6,  min: 0.0, max: 1.0, step: 0.05, desc: 'Rough fractured faces' },
  { key: 'grain',      label: 'Surface Grain', default: 0.3,  min: 0.0, max: 1.0, step: 0.05, desc: 'Fine granular skin' },
  { key: 'cracksFollowSymmetry', label: 'Cracks Follow Symmetry', default: 0, min: 0, max: 1, step: 1, desc: 'Off: a crack crosses the mirror line as one crack. On: the cracks are mirrored with the ground' },
];

const MIRROR_BAND = 0.04;   // su
const JIT = 0.85;           // lattice jitter
const SPLIT = 0.45;         // share of the blocks that carry a straight split
const BASE = 0.49, GAIN = 0.85;   // output = BASE + GAIN * relief: about 0.14 .. 0.80, the deepest crack above 0
const BASE_F = 1.2, LEAN_F = 1.2;   // the blocks' height / lean fields (per mass size): low enough that mirrored blocks match

// The per-board setup (constants + the sampling closures) is built once per heightmap: generateHeightmap hands every
// sample the same params and noiseRefs objects, so they key the cache (a new board, seed or tweak = new objects).
let cache = null;
export const fn = (su, sv, aspect, params, noiseRefs) => {
  if (!cache || cache.params !== params || cache.noiseRefs !== noiseRefs || cache.aspect !== aspect) {
    cache = { params, noiseRefs, aspect, run: build(aspect, params, noiseRefs) };
  }
  return cache.run(su, sv);
};

function build(aspect, params, noiseRefs) {
  const { scale, warpIntensity } = params;
  const { noiseFine, noiseWarp } = noiseRefs;
  const t = params.tweaks ?? {};
  const cracks  = t.cracks ?? 0.45;
  const network = t.network ?? 0.3;
  const fine    = t.fineCracks ?? 0.25;
  const size    = t.blockSize ?? 0.85;
  const relief  = t.relief ?? 0.6;
  const chips   = t.chips ?? 0.8;
  const ledges  = t.ledges ?? 0.6;
  const rough   = t.roughness ?? 0.6;
  const grain   = t.grain ?? 0.3;
  const follow  = (t.cracksFollowSymmetry ?? 0) >= 0.5;
  const seed = (Number.isFinite(params.seed) ? params.seed : 42) | 0;

  const f = scale * 0.9;
  const mesh = meshUnits(params, f * aspect);   // one mesh cell, in x/z units
  const spec = symmetryOf(params, noiseRefs, follow);
  const mirX = spec.unfold && spec.fx, mirZ = spec.unfold && spec.fy;
  const fr = {};
  const ang = (t.jointAngle ?? 35) * Math.PI / 180;
  const n1x = -Math.sin(ang), n1z = Math.cos(ang);   // across the joints
  const T = 0.21 * size;                             // slab thickness
  const S = 1 + 3.2 * (1 - network);                 // stretch along the joints
  const TS = T * S;
  const eRise = 1.25 * mesh;
  const eGroove = Math.max(2.5 * mesh, 0.022 * size);
  const chipMax = Math.max(3 * mesh, (0.04 + 0.09 * chips) * size);
  const segLen = 0.11 * size;                        // chip / crack-opening pieces along an edge
  const wq = warpIntensity * size;
  const gf = Math.min(9.0, 1 / (6 * mesh));
  const rf = 2.4 / size;
  const Sh = 1 + 2.2 * (1 - network);                // the hairlines' stretch
  let d3own = 9;

  // a block's own constants (its height, lean, split and ledges), computed once per block and kept for the board
  const cellRec = new Map();
  const rec = (cx, cy, Px, Py) => {
    const key = (cx + 32768) * 65536 + (cy + 32768);
    let r = cellRec.get(key);
    if (r) return r;
    const pac = Px * TS, p1c = Py * T;
    // the block's height and lean are read from smooth fields at its centre -- on a mirrored board at the MIRRORED
    // centre, with the lean flipped across the mirror line, so the big heights stay mirrored while the joints run free
    let xb = p1c * n1x + pac * n1z, zb = p1c * n1z - pac * n1x;   // the block's centre on the board
    const sX = mirX && xb < 0 ? -1 : 1, sZ = mirZ && zb < 0 ? -1 : 1;
    if (mirX) xb = Math.abs(xb);
    if (mirZ) zb = Math.abs(zb);
    const base = noiseFine.noise2(xb * 0.5 / size + 11.3, zb * 0.5 / size + 4.7) * 0.9
      + noiseWarp.noise2(xb * BASE_F / size + 3.1, zb * BASE_F / size + 9.4) * 1.3;
    const lx = noiseWarp.noise2(xb * LEAN_F / size + 21.5, zb * LEAN_F / size + 2.6) * sX;
    const lz = noiseWarp.noise2(xb * LEAN_F / size + 6.2, zb * LEAN_F / size + 30.8) * sZ;
    r = { pac, p1c, h0: base * 0.55 * relief,
      t1: ((lx * n1x + lz * n1z) * 1.1 + 0.09) / T * 0.6 * relief, ta: (lx * n1z - lz * n1x) * 0.7 / TS * 0.6 * relief,
      split: h2(cx, cy, seed + 12) < SPLIT, c3: 0, s3: 0, o3: 0, k3: 0,
      ledge: ledges > 0 && h2(cx, cy, seed + 8) < 0.1 + 0.5 * ledges, lc: 0, ls: 0, lo: 0, rw: 0, lk: 0, salt: cx * 31 + cy };
    if (r.split) {
      const a3 = (h2(cx, cy, seed + 13) - 0.5) * 2.6;
      r.c3 = Math.cos(a3); r.s3 = Math.sin(a3) / S;
      r.o3 = (h2(cx, cy, seed + 14) - 0.5) * 0.5 * T;
      r.k3 = (h2(cx, cy, seed + 15) - 0.5) * 0.16 * relief;
    }
    if (r.ledge) {
      const al = (h2(cx, cy, seed + 9) - 0.5) * (0.3 + 1.6 * network);
      const sp = T * (0.35 + 0.45 * h2(cx, cy, seed + 10));
      r.lc = Math.cos(al) / sp; r.ls = Math.sin(al) / sp; r.lo = h2(cx, cy, seed + 11) * 3;
      r.rw = Math.min(0.5, Math.max(0.12, 2.5 * mesh / sp));
      r.lk = (h2(cx, cy, seed + 16) < 0.5 ? 1 : -1) * ledges * 0.06 * (0.4 + relief);
    }
    cellRec.set(key, r);
    return r;
  };
  // one block's surface, extended to the point (pa, p1): plane + split + ledges
  const plane = (cx, cy, Px, Py, pa, p1, own) => {
    const r = rec(cx, cy, Px, Py);
    const dpa = pa - r.pac, dp1 = p1 - r.p1c;
    let h = r.h0 + dp1 * r.t1 + dpa * r.ta;
    // a straight split through the block, ending at its edge; the halves step apart
    if (r.split) {
      const d = dpa * r.s3 + dp1 * r.c3 + r.o3;
      h += (sm(0.5 + d / (2 * eRise)) - 0.5) * r.k3;
      if (own) d3own = Math.abs(d);
    } else if (own) d3own = 9;
    // step ledges: treads + sharp risers, parallel to the joints (turned per block, more so in a network)
    if (r.ledge) {
      const tl = dp1 * r.lc + dpa * r.ls + r.lo;
      const fl = Math.floor(tl);
      const kh = 0.3 + 1.4 * h2(fl, r.salt, seed + 17);   // each tread its own riser height
      const stair = fl + sm((tl - fl - (1 - r.rw)) / r.rw);
      h += (stair - tl + 0.5) * kh * r.lk;
    }
    return h;
  };

  // the current sample's three nearest cells (crackLayer fills them) and the joint helpers that read them
  let c1x = 0, c1y = 0, P1x = 0, P1y = 0, c2x = 0, c2y = 0, P2x = 0, P2y = 0, c3x = 0, c3y = 0, P3x = 0, P3y = 0;
  let va = 0, vb = 0, vpa = 0, vp1 = 0, jE = 0, jAlong = 0;
  // the real distance to the joint with a neighbour (its bisector, mapped back from the stretched space) + the
  // position along that joint
  // (the along position is measured one way for both blocks of a joint: from the lower cell key to the higher)
  const joint = (Qx, Qy, qx, qy) => {
    const nx = Qx - P1x, ny = Qy - P1y;
    const g = nx * (va - (P1x + Qx) * 0.5) + ny * (vb - (P1y + Qy) * 0.5);
    const Ax = nx / TS, Ay = ny / T, len = Math.hypot(Ax, Ay);
    jE = -g / len; jAlong = (vp1 * Ax - vpa * Ay) / len * (c1x * 7919 + c1y < qx * 7919 + qy ? 1 : -1);
  };
  const pairId = (cx, cy) => { const k1 = c1x * 7919 + c1y, k2 = cx * 7919 + cy; return Math.floor(h2(Math.min(k1, k2), Math.max(k1, k2), seed + 30) * 1e6); };
  const jointCrack = (cx, cy, e, al) => {
    const pid = pairId(cx, cy);
    if (h2(pid, 0, seed + 31) < 0.18) return 0;
    const u = al / (segLen * 2.3), k0 = Math.floor(u), fu = u - k0;
    const o = sm(h2(k0, pid, seed + 22) * (1 - fu) + h2(k0 + 1, pid, seed + 22) * fu);
    const wg = eGroove * (0.75 + 0.7 * h2(pid, 1, seed + 32));   // each joint its own width
    return e < wg ? (1 - sm(e / wg)) * cracks * 0.26 * (0.2 + 0.8 * o) : 0;
  };


  // the blocks, joints, chips and cracks at board point (X, Z)
  const crackLayer = (X, Z) => {
    const nw = noiseWarp.noise2(X * 0.45 / size + 5.1, Z * 0.45 / size + 1.7);   // the warp; also the hairline patches
    const Xw = X + nw * 0.22 * wq;
    const Zw = Z + noiseWarp.noise2(X * 0.45 / size + 13.9, Z * 0.45 / size + 27.1) * 0.22 * wq;
    const p1 = Xw * n1x + Zw * n1z, pa = Xw * n1z - Zw * n1x;
    const a = pa / TS, b = p1 / T;
    const ia = Math.floor(a), ib = Math.floor(b);
    // the three nearest cells (stretched space)
    let d1 = 1e9, d2 = 1e9, d3 = 1e9;
    c1x = 0; c1y = 0; P1x = 0; P1y = 0; c2x = 0; c2y = 0; P2x = 0; P2y = 0; c3x = 0; c3y = 0; P3x = 0; P3y = 0;
    va = a; vb = b; vpa = pa; vp1 = p1;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cx = ia + i, cy = ib + j;
        const hp = h2(cx, cy, seed + 1);                        // one hash, two jitters (its high and low bits)
        const px = cx + 0.5 + (hp - 0.5) * JIT;
        const py = cy + 0.5 + ((hp * 65536) % 1 - 0.5) * JIT;
        const dx = a - px, dy = b - py, d = dx * dx + dy * dy;
        if (d < d1) {
          d3 = d2; c3x = c2x; c3y = c2y; P3x = P2x; P3y = P2y;
          d2 = d1; c2x = c1x; c2y = c1y; P2x = P1x; P2y = P1y;
          d1 = d; c1x = cx; c1y = cy; P1x = px; P1y = py;
        } else if (d < d2) {
          d3 = d2; c3x = c2x; c3y = c2y; P3x = P2x; P3y = P2y;
          d2 = d; c2x = cx; c2y = cy; P2x = px; P2y = py;
        } else if (d < d3) { d3 = d; c3x = cx; c3y = cy; P3x = px; P3y = py; }
      }
    }
    joint(P2x, P2y, c2x, c2y); const e2 = jE, al2 = jAlong;
    joint(P3x, P3y, c3x, c3y); const e3 = jE, al3 = jAlong;

    let h1 = plane(c1x, c1y, P1x, P1y, pa, p1, true);
    // the nearer joint (in real distance: the 2nd nearest cell in the stretched space is not always the nearer joint)
    const near3 = e3 < e2;
    const eN = near3 ? e3 : e2, alN = near3 ? al3 : al2, cNx = near3 ? c3x : c2x, cNy = near3 ? c3y : c2y;
    const PNx = near3 ? P3x : P2x, PNy = near3 ? P3y : P2y;
    const eF = near3 ? e2 : e3, cFx = near3 ? c2x : c3x, cFy = near3 ? c2y : c3y, PFx = near3 ? P2x : P3x, PFy = near3 ? P2y : P3y;
    let h = h1;
    if (eN < chipMax || eN < eRise) {
      // chips: the higher block's edge broken off in angular facets; the width of the facet here, from the pieces
      let w = 0, k0 = 0, fu = 0, pid = 0;
      if (chips > 0) {
        pid = pairId(cNx, cNy);
        const u = alN / segLen;
        k0 = Math.floor(u); fu = u - k0;
        const r0 = h2(k0, pid, seed + 20), r1 = h2(k0 + 1, pid, seed + 20);
        const w0 = r0 < 0.3 ? 0 : (r0 - 0.3) / 0.7, w1 = r1 < 0.3 ? 0 : (r1 - 0.3) / 0.7;
        w = (w0 + (w1 - w0) * fu) * chipMax;
      }
      // (past the step blend and the facet the neighbour's surface is not needed)
      if (eN < eRise || (w > mesh && eN < w)) {
        let hn = plane(cNx, cNy, PNx, PNy, pa, p1, false);
        if (w > mesh) {
          const lowF = 0.05 + 0.45 * (h2(k0, pid, seed + 21) * (1 - fu) + h2(k0 + 1, pid, seed + 21) * fu);
          const hi = Math.max(h1, hn), lo = Math.min(h1, hn);
          const hEdge = lo + (hi - lo) * lowF - 0.03 * chips;
          if (h1 >= hn) { if (eN < w) h1 = hEdge + (h1 - hEdge) * (eN / w); }
          else hn = hEdge;
        }
        // the step: an even share between the blocks at the joint (and among three at a corner)
        const wN = 0.5 * (1 - sm(eN / eRise));
        let num = h1, den = 1;
        if (wN > 0) { const q = wN / (1 - wN + 1e-9); num += hn * q; den += q; }
        if (eF < eRise) {
          const wF = 0.5 * (1 - sm(eF / eRise));
          const q = wF / (1 - wF + 1e-9);
          num += plane(cFx, cFy, PFx, PFy, pa, p1, false) * q; den += q;
        }
        h = num / den;
      }
    }
    // the cracks along the joints (with the 2nd and the 3rd nearest block: a corner is one crack, never a pit): each
    // opens and closes along its length; some joints are closed
    if (cracks > 0) {
      const g2 = e2 < eGroove * 1.45 ? jointCrack(c2x, c2y, e2, al2) : 0;
      const g3 = e3 < eGroove * 1.45 ? jointCrack(c3x, c3y, e3, al3) : 0;
      h -= Math.max(g2, g3);
    }
    // the splits' cracks (shallower)
    if (cracks > 0 && d3own < eGroove) h -= (1 - sm(d3own / eGroove)) * cracks * 0.1;

    // fine cracks: hairlines in patches (cleavage-parallel -> polygonal with Network)
    if (fine > 0) {
      const patch = sm(nw * 2.4 + fine * 1.4 - 0.6);
      if (patch > 0) {
        const hw = Math.max(2 * mesh, 0.012 * size);
        const hg = cellGap(pa * 2.2 / (size * Sh) + 3.3, p1 * 2.2 / size + 7.1, seed + 9, 0.95) * size / 2.2;
        if (hg < hw) h -= (1 - sm(hg / hw)) * fine * 0.07 * patch;
      }
    }
    // rough fractured faces: ridged noise, sharp-crested facets
    if (rough > 0) {
      // (r1: cleavage striations along the joints; r2: sharp-crested facets)
      const r1 = 0.5 - Math.abs(noiseFine.noise2(p1 * rf * 2.6 + 2.9, pa * rf * 0.3 + 8.1));
      const r2 = 0.5 - Math.abs(noiseFine.noise2(X * rf * 1.6 + 6.6, Z * rf * 1.6 + 1.2));
      h += (r1 * 0.08 + r2 * 0.08) * rough;
    }
    return h;
  };
  const skin = (X, Z) => grain > 0
    ? noiseFine.noise2(X * gf + 17.7, Z * gf + 3.1) * grain * 0.03
    : 0;

  const folded = (s) => {
    boardFrame(s, sv0, params, noiseRefs, spec, fr);
    const X = fr.gx * f * aspect, Z = fr.gz * f;
    return BASE + GAIN * (crackLayer(X, Z) + skin(X, Z));
  };
  const skinFolded = (s) => { boardFrame(s, sv0, params, noiseRefs, spec, fr); return skin(fr.gx * f * aspect, fr.gz * f); };
  let sv0 = 0;
  return (su, sv) => {
    sv0 = sv;
    if (spec.unfold) {
      // blocks + cracks on the unfolded board (straight across the mirror line); the skin on the mirrored board
      boardFrame(su, sv, params, noiseRefs, spec, fr);
      return BASE + GAIN * (crackLayer(fr.ux * f * aspect, fr.uz * f) + mirrorSeam(skinFolded, su, MIRROR_BAND));
    }
    return mirrorSeam(folded, su, MIRROR_BAND);
  };
}
