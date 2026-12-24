/**
 * Anatomical: Back -- a lean back, rear view.
 *
 * The spine as a groove between the two erector columns, with the vertebrae
 * knuckling through it (the C7 knob at the neck the strongest), the shoulder
 * blades as raised triangular plates with their spine ridge and medial
 * border, the trapezius diamond over the upper back, the lats sweeping to the
 * waist, faint lower ribs on the flanks, and the two lower-back dimples. See
 * anatomy-kit.js for the body frame and why the whole body volume is drawn
 * here.
 */
import { sstep, gauss, makeLayoutCache, torsoVolume, profile, segDist,
  HILLS_TWEAK, ANATOMY_C_MULTIPLIER, anatomyMode } from './anatomy-kit.js';

export const id = 'anat-back';
export const label = 'Anatomical: Back';
export const nominalRange = [0.04, 1]; // the output (anatomy-kit.js anatomyMode: inside 0..1 like the other modes)
export const cMultiplier = ANATOMY_C_MULTIPLIER; // the Macro layer = broad hills the body drapes over (anatomy-kit.js HILLS)

export const tweaks = [
  HILLS_TWEAK,
  { key: 'spineStrength',   label: 'Spine',          default: 1, min: 0, max: 2, step: 0.05, desc: 'Spine groove, vertebrae, erector columns' },
  { key: 'scapulaStrength', label: 'Shoulder Blades', default: 1, min: 0, max: 2, step: 0.05, desc: 'Shoulder blade plates and ridges' },
  { key: 'ribStrength',     label: 'Ribs',           default: 1, min: 0, max: 2, step: 0.05, desc: 'Faint lower ribs on the flanks' },
  { key: 'skinDetail',      label: 'Skin Detail',    default: 1, min: 0, max: 3, step: 0.1,  desc: 'Skin drape + grain' },
];

// Signed distance to triangle a-b-c (negative inside), in the units given.
function sdTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const e0x = bx - ax, e0y = by - ay, e1x = cx - bx, e1y = cy - by, e2x = ax - cx, e2y = ay - cy;
  const v0x = px - ax, v0y = py - ay, v1x = px - bx, v1y = py - by, v2x = px - cx, v2y = py - cy;
  const c0 = Math.max(0, Math.min(1, (v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y)));
  const c1 = Math.max(0, Math.min(1, (v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y)));
  const c2 = Math.max(0, Math.min(1, (v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y)));
  const q0x = v0x - e0x * c0, q0y = v0y - e0y * c0;
  const q1x = v1x - e1x * c1, q1y = v1y - e1y * c1;
  const q2x = v2x - e2x * c2, q2y = v2y - e2y * c2;
  const s = Math.sign(e0x * e2y - e0y * e2x);
  const d0 = q0x * q0x + q0y * q0y, d1 = q1x * q1x + q1y * q1y, d2 = q2x * q2x + q2y * q2y;
  const s0 = s * (v0x * e0y - v0y * e0x), s1 = s * (v1x * e1y - v1y * e1x), s2 = s * (v2x * e2y - v2y * e2x);
  const d = Math.min(d0, d1, d2);
  const inside = s0 > 0 && s1 > 0 && s2 > 0;
  return inside ? -Math.sqrt(d) : Math.sqrt(d);
}

const layout = makeLayoutCache((v) => {
  const sY = v(1, 0.10, 0.14);
  const L = {
    sY,
    c7Y: v(2, 0.05, 0.08),
    vertGap: v(3, 0.042, 0.055),
    medialX: v(4, 0.28, 0.36),
    supAngleY: sY + v(5, 0.02, 0.06),
    infAngleY: v(6, 0.44, 0.52),
    infAngleDx: v(7, 0.03, 0.10),
    glenoidX: v(8, 0.82, 0.90),
    spineTilt: v(9, 0.0, 0.06),
    trapBottom: v(10, 0.50, 0.62),
    erector: v(11, 0.8, 1.2),
    dimpleX: v(12, 0.16, 0.23),
    dimpleY: v(13, 0.88, 0.93),
    waist: v(14, 0.84, 0.94),
    chestW: v(15, 1.08, 1.16),
    ribDrop: v(16, 0.04, 0.12),
  };
  L.widthKnots = [[0, 0.40], [sY - 0.06, 0.48], [sY + 0.13, L.chestW], [0.36, L.chestW], [0.76, L.waist], [1.0, L.waist + 0.06]];
  return L;
});

// body + detail + skin at Hills 0, default tweaks: min / max over 8 seeds x 7x9 / 9x12 / 12x9 x symmetry x / none,
// rounded out (MEASURED 2026-12-23, .evidence/anatomical/measure-range.mjs)
const RANGE = [-0.03, 0.68];

// the body in the body frame (anatomy-kit.js): out.body = the torso volume, out.detail = everything on it
function shape(x, y, c, out) {
  const { L, a2, noiseFine, spineK, scapK, ribK } = c;
  const X = x * a2;

  const vol = torsoVolume(x, profile(y, L.widthKnots));
  const body = 0.45 * vol;
  let h = 0;

  // ── trapezius: a raised diamond, neck to mid-back ──
  {
    const w = 0.95 * (1 - sstep(L.sY, L.trapBottom, y)) * sstep(-0.05, L.sY, y) + 0.001;
    h += 0.06 * Math.sqrt(w / 0.95) * sstep(1.5, 0.0, x / w);
  }

  // ── spine: groove between the erector columns, vertebrae knuckling through ──
  {
    const groove = -0.06 * gauss(X, 0.022) * sstep(0.06, 0.18, y);
    const erect = 0.20 * L.erector * gauss(X - 0.06, 0.035) * sstep(0.32, 0.66, y) * (1 - 0.4 * sstep(0.92, 1.05, y));
    // vertebrae: spaced wider down the back, each its own size, sinking into the groove by the lower back
    const phase = Math.pow(Math.max(0, y - L.c7Y) / L.vertGap, 0.88);
    const knuckle = Math.pow(0.5 + 0.5 * Math.cos(phase * 2 * Math.PI), 1.5) * (0.8 + 0.5 * noiseFine.noise2(Math.round(phase) * 0.71 + 3.3, 9.1));
    const knobs = gauss(X, 0.016) * knuckle * 0.035 * (1 - sstep(0.35, 0.7, y));
    const c7 = 0.07 * gauss(X, 0.014) * gauss(y - L.c7Y, 0.014);
    h += (groove + erect + knobs + c7) * spineK;
  }

  // ── shoulder blades ──
  {
    const Sx = L.medialX * a2, Sy = L.supAngleY;
    const Ix = (L.medialX + L.infAngleDx) * a2, Iy = L.infAngleY;
    const Gx = L.glenoidX * a2, Gy = L.supAngleY + 0.05;
    const sd = sdTriangle(X, y, Sx, Sy, Ix, Iy, Gx, Gy);
    if (sd < 0.12) {
      const plate = sstep(0.07, -0.08, sd) * 0.11;
      const medial = gauss(segDist(X, y, Sx, Sy, Ix, Iy), 0.018) * 0.03;
      const angle = 0.04 * gauss(Math.hypot(X - Ix, y - Iy), 0.02);
      const spAy = L.supAngleY + 0.06, spBy = L.sY - 0.005 - L.spineTilt;
      const spine = gauss(segDist(X, y, Sx + 0.005, spAy, 0.93 * a2, spBy), 0.012) * 0.09 * sstep(0.02, -0.01, sd - 0.02);
      const fossa = -0.03 * sstep(0.0, -0.04, sd) * sstep(spAy, spAy + 0.08, y);
      h += (plate + medial + angle + spine + fossa) * scapK;
    }
  }

  // ── lats sweeping to the waist ──
  {
    const oX = (x - 0.74) * a2 / 0.10, oY = (y - 0.60) / 0.18;
    h += 0.08 * sstep(1.1, 0.2, Math.sqrt(oX * oX + oY * oY));
  }

  // ── faint lower ribs on the flanks ──
  if (x > 0.4 && y > 0.42 && y < 0.85) {
    const yy = y - L.ribDrop * Math.pow(x, 1.6);
    const u = (yy - 0.48) / 0.24;
    const tt = u * 3 + 0.15 * noiseFine.noise2(x * 2.2 + 7.7, u * 3.1);
    const gap = 0.5 + 0.5 * Math.cos(tt * 2 * Math.PI);
    const rib = (1 - gap * gap) * sstep(-0.04, 0.12, u) * (1 - sstep(0.88, 1.04, u)) * sstep(0.45, 0.85, x);
    h += rib * 0.015 * ribK;
  }

  // ── lower back: the two dimples and the soft crest line out to the flank ──
  {
    const dX = (x - L.dimpleX) * a2, dY = y - L.dimpleY;
    const dimple = -0.10 * Math.exp(-(dX * dX + dY * dY) / (2 * 0.017 * 0.017));
    const crest = -0.02 * gauss(segDist(X, y, L.dimpleX * a2, L.dimpleY, 0.98 * a2, L.dimpleY - 0.10), 0.02) * sstep(L.dimpleX, L.dimpleX + 0.1, x);
    h += dimple + crest;
  }

  out.body = body; out.detail = h;
  return out;
}

export const fn = anatomyMode({
  shape,
  context: (params, noiseRefs, aspect) => {
    const t = params.tweaks ?? {};
    return {
      L: layout(noiseRefs.noiseFine, aspect), a2: aspect / 2, noiseFine: noiseRefs.noiseFine,
      spineK: t.spineStrength ?? 1, scapK: t.scapulaStrength ?? 1, ribK: t.ribStrength ?? 1, skinAmp: 0.016 * (t.skinDetail ?? 1),
    };
  },
  range: RANGE,
});
