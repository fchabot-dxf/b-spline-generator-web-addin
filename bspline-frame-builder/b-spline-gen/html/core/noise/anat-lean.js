/**
 * Anatomical: Lean -- a lean torso, front view, skin over BONE.
 *
 * Fred's direction for chest.js (T78 item 7, rounds 2-3), drawn so it reads
 * at a glance on a default board: clavicles with the hollows above and below
 * them, the neck tendons meeting at the sternal notch, a sternum line, ribs as
 * raised bands down BOTH flanks (strongest at the sides, fading to the front),
 * the costal arch where the ribcage ends, a SUNKEN abdomen with faint ab lines
 * and a hollow navel. No hip bones (Fred removed them from chest.js, AMEND 8).
 * Everything soft-edged. See anatomy-kit.js for the body frame and why the
 * whole body volume is drawn here.
 */
import { sstep, gauss, makeLayoutCache, torsoVolume, profile, segDist,
  HILLS_TWEAK, ANATOMY_C_MULTIPLIER, anatomyMode } from './anatomy-kit.js';

export const id = 'anat-lean';
export const label = 'Anatomical: Lean';
export const nominalRange = [0.04, 1]; // the output (anatomy-kit.js anatomyMode: inside 0..1 like the other modes)
export const cMultiplier = ANATOMY_C_MULTIPLIER; // the Macro layer = broad hills the body drapes over (anatomy-kit.js HILLS)

export const tweaks = [
  HILLS_TWEAK,
  { key: 'ribStrength',  label: 'Ribs',        default: 1, min: 0, max: 2, step: 0.05, desc: 'Rib band height' },
  { key: 'boneStrength', label: 'Collarbones', default: 1, min: 0, max: 2, step: 0.05, desc: 'Clavicles, hollows, sternum' },
  { key: 'bellyDepth',   label: 'Belly',       default: 1, min: 0, max: 2, step: 0.05, desc: 'How sunken the abdomen is' },
  { key: 'skinDetail',   label: 'Skin Detail', default: 1, min: 0, max: 3, step: 0.1,  desc: 'Skin drape + grain' },
];

const layout = makeLayoutCache((v) => {
  const shoulderY = v(1, 0.11, 0.16);
  const L = {
    shoulderY,
    clavRise: v(2, -0.06, -0.01),
    clavWave: v(3, 0.005, 0.02),
    ribTop: shoulderY + v(4, 0.07, 0.10),
    xiphoidY: v(5, 0.43, 0.50),
    marginDrop: v(6, 0.16, 0.26),
    ribCount: Math.floor(v(7, 6, 9.99)),
    ribDrop: v(8, 0.10, 0.22),
    ribCurve: v(9, 1.4, 2.2),
    ribGrowth: v(10, 0.0, 0.5),
    navelY: v(11, 0.76, 0.84),
    waist: v(12, 0.84, 0.95),
    hip: v(13, 0.92, 1.02),
    chestW: v(14, 1.02, 1.12),
    abLines: v(15, 0, 1) < 0.5 ? 2 : 3,
  };
  L.flankBottom = L.xiphoidY + L.marginDrop;
  L.ribSpan = L.flankBottom - L.ribDrop - L.ribTop;
  L.widthKnots = [[0, 0.36], [shoulderY - 0.06, 0.44], [shoulderY + 0.12, L.chestW], [0.42, L.chestW - 0.03], [0.72, L.waist], [1.0, L.hip]];
  return L;
});

// body + detail + skin at Hills 0, default tweaks: min / max over 8 seeds x 7x9 / 9x12 / 12x9 x symmetry x / none,
// rounded out (MEASURED 2026-12-23, .evidence/anatomical/measure-range.mjs)
const RANGE = [-0.08, 0.81];

// the body in the body frame (anatomy-kit.js): out.body = the torso volume, out.detail = everything on it
function shape(x, y, c, out) {
  const { L, a2, noiseFine, ribK, boneK, bellyK } = c;
  const X = x * a2;

  // ── body volume ──
  const vol = torsoVolume(x, profile(y, L.widthKnots));
  const body = 0.50 * vol;
  let h = 0;

  // ── neck + clavicles ──
  const sY = L.shoulderY;
  if (y < sY + 0.12) {
    const clavY = sY + L.clavRise * x + L.clavWave * Math.sin(x * 7.4);
    const clavSpan = sstep(0.03, 0.09, x) * (1 - sstep(0.84, 0.97, x));
    const clavicle = gauss(y - clavY, 0.018) * clavSpan * 0.19;
    const yAt42 = sY + L.clavRise * 0.42 + L.clavWave * Math.sin(0.42 * 7.4);
    const supra = -0.11 * gauss((x - 0.42) * a2, 0.055) * gauss(y - (yAt42 - 0.045), 0.024);
    const infra = -0.05 * gauss((x - 0.62) * a2, 0.05) * gauss(y - (yAt42 + 0.045), 0.02);
    const above = 1 - sstep(sY - 0.02, sY + 0.01, y);
    const scm = gauss(segDist(X, y, 0.05 * a2, sY, 0.27 * a2, 0.0), 0.012) * 0.07 * above;
    const notch = -0.09 * gauss(X, 0.02) * gauss(y - (sY - 0.012), 0.016);
    h += (clavicle + supra + infra + scm + notch) * boneK;
  }

  // ── ribcage ──
  const marginY = L.xiphoidY + L.marginDrop * Math.pow(x, 1.2);
  const inCage = 1 - sstep(marginY - 0.03, marginY + 0.07, y);
  h += 0.10 * inCage; // the thorax stands proud of the belly
  // sternum: a soft plate down the centreline, notch to xiphoid
  const sternumLen = sstep(sY + 0.005, sY + 0.03, y) * (1 - sstep(L.xiphoidY - 0.04, L.xiphoidY + 0.01, y));
  h += 0.05 * gauss(X, 0.013) * sternumLen * boneK;
  // ribs: bands sloping down to the flank, strongest at the sides
  const yy = y - L.ribDrop * Math.pow(x, L.ribCurve);
  const u = (yy - L.ribTop) / L.ribSpan;
  if (u > -0.1 && u < 1.1 && x > 0.06) {
    // + a slow wander along each rib so the bands aren't ruled lines
    const tt = Math.pow(Math.max(0, u), 1 / (1 + L.ribGrowth)) * L.ribCount + 0.18 * noiseFine.noise2(x * 2.2 + 7.7, u * 3.1);
    const gap = 0.5 + 0.5 * Math.cos(tt * 2 * Math.PI); // 1 in a groove (tt whole), 0 on a rib (tt + 0.5)
    const rib = 1 - gap * gap;
    const ends = sstep(-0.04, 0.10, u) * (1 - sstep(0.96, 1.06, u));
    const side = sstep(0.08, 0.62, x) * (1 - 0.35 * sstep(0.85, 1.0, x));
    const belowMargin = 1 - sstep(marginY - 0.09, marginY + 0.04, y);
    h += rib * ends * side * belowMargin * 0.13 * ribK;
  }
  // costal arch: the soft edge where the ribcage ends
  h += gauss(y - marginY, 0.018) * sstep(0.02, 0.16, x) * 0.05 * ribK;

  // ── sunken abdomen ──
  const belly = sstep(marginY - 0.01, marginY + 0.10, y);
  if (belly > 0) {
    const sink = -0.17 * belly * (1 - 0.55 * x) * (1 - 0.45 * sstep(0.88, 1.02, y));
    const front = 1 - sstep(0.2, 0.36, x);
    const alba = -0.035 * gauss(X, 0.011);
    let abs = 0;
    const abTop = L.xiphoidY + 0.08, abStep = (L.navelY - 0.03 - abTop) / L.abLines;
    for (let i = 0; i < L.abLines; i++) abs -= 0.018 * gauss(y - (abTop + abStep * (i + 0.5) + 0.03 * x), 0.012);
    const navel = -0.12 * gauss(X, 0.016) * gauss(y - L.navelY, 0.013) + 0.02 * gauss(X, 0.035) * gauss(y - L.navelY, 0.03);
    h += (sink + (alba + abs) * front * belly + navel) * bellyK;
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
      ribK: t.ribStrength ?? 1, boneK: t.boneStrength ?? 1, bellyK: t.bellyDepth ?? 1, skinAmp: 0.018 * (t.skinDetail ?? 1),
    };
  },
  range: RANGE,
});
