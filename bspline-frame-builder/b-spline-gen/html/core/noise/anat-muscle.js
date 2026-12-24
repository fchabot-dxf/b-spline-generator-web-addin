/**
 * Anatomical: Muscle -- an athletic torso, front view.
 *
 * The MUSCLE relief Fred first asked chest.js for (T78 item 7, round 1:
 * pecs / abs / rib striations) before he redirected that filter to bone; kept
 * as its own mode here. Pectoral plates with a crisp lower edge and the
 * groove between them, deltoids, a rectus abdominis of rounded blocks split
 * by the linea alba and the tendon lines, serratus "fingers" under the arm,
 * the obliques over the hips and the inguinal V line, a navel. See
 * anatomy-kit.js for the body frame and why the whole body volume is drawn
 * here.
 */
import { sstep, gauss, makeLayoutCache, torsoVolume, profile, segDist,
  HILLS_TWEAK, ANATOMY_C_MULTIPLIER, anatomyMode } from './anatomy-kit.js';

export const id = 'anat-muscle';
export const label = 'Anatomical: Muscle';
export const nominalRange = [0.04, 1]; // the output (anatomy-kit.js anatomyMode: inside 0..1 like the other modes)
export const cMultiplier = ANATOMY_C_MULTIPLIER; // the Macro layer = broad hills the body drapes over (anatomy-kit.js HILLS)

export const tweaks = [
  HILLS_TWEAK,
  { key: 'pecStrength',  label: 'Chest',       default: 1, min: 0, max: 2, step: 0.05, desc: 'Pectoral + deltoid height' },
  { key: 'absStrength',  label: 'Abs',         default: 1, min: 0, max: 2, step: 0.05, desc: 'Ab block height' },
  { key: 'sideStrength', label: 'Sides',       default: 1, min: 0, max: 2, step: 0.05, desc: 'Serratus, obliques, V line' },
  { key: 'skinDetail',   label: 'Skin Detail', default: 1, min: 0, max: 3, step: 0.1,  desc: 'Skin drape + grain' },
];

const layout = makeLayoutCache((v) => {
  const sY = v(1, 0.10, 0.14);
  const L = {
    sY,
    pecCx: v(2, 0.40, 0.48),
    pecCy: sY + v(3, 0.13, 0.17),
    pecRx: v(4, 0.13, 0.17),       // board heights
    pecRyUp: v(5, 0.11, 0.14),
    pecRyDown: v(6, 0.065, 0.09),
    pecTilt: v(7, 0.10, 0.30),     // the lower edge rises toward the armpit
    pecSize: v(8, 0.85, 1.15),
    absRows: v(9, 0, 1) < 0.6 ? 3 : 4,
    absHalfW: v(10, 0.29, 0.35),   // x units
    absCurve: v(11, 0.0, 0.05),    // tendon lines dip toward the middle
    navelY: v(12, 0.74, 0.80),
    serratusN: Math.floor(v(13, 3, 4.99)),
    waist: v(14, 0.88, 0.96),
    chestW: v(15, 1.08, 1.16),
    vTop: v(16, 0.74, 0.82),
  };
  L.abTop = L.pecCy + L.pecRyDown * L.pecSize + 0.035;
  L.widthKnots = [[0, 0.40], [sY - 0.06, 0.48], [sY + 0.12, L.chestW], [0.40, L.chestW - 0.04], [0.74, L.waist], [1.0, L.waist + 0.05]];
  return L;
});

// body + detail + skin at Hills 0, default tweaks: min / max over 8 seeds x 7x9 / 9x12 / 12x9 x symmetry x / none,
// rounded out (MEASURED 2026-12-23, .evidence/anatomical/measure-range.mjs)
const RANGE = [-0.05, 0.71];
const superEllipse = (nx, ny) => Math.pow(Math.pow(Math.abs(nx), 2.5) + Math.pow(Math.abs(ny), 2.5), 0.4);

// the body in the body frame (anatomy-kit.js): out.body = the torso volume, out.detail = everything on it
function shape(x, y, c, out) {
  const { L, a2, noiseFine, pecK, absK, sideK } = c;
  const X = x * a2;

  const vol = torsoVolume(x, profile(y, L.widthKnots));
  const body = 0.45 * vol;
  let h = 0;

  // ── neck, clavicles, deltoids ──
  const sY = L.sY;
  if (y < sY + 0.3) {
    const above = 1 - sstep(sY - 0.02, sY + 0.01, y);
    const scm = gauss(segDist(X, y, 0.05 * a2, sY, 0.25 * a2, 0.0), 0.016) * 0.07 * above;
    const notch = -0.07 * gauss(X, 0.02) * gauss(y - (sY - 0.01), 0.016);
    const clav = gauss(y - (sY - 0.03 * x), 0.016) * sstep(0.04, 0.1, x) * (1 - sstep(0.8, 0.95, x)) * 0.06;
    const dX = (x - 0.97) * a2, dY = y - (sY + 0.09);
    const deltoid = sstep(1.1, 0.2, Math.sqrt(dX * dX + dY * dY * 0.7) / 0.10) * 0.22;
    h += scm + notch + clav + deltoid * pecK;
  }

  // ── pectorals: a plate, soft above, a crisp crease below ──
  {
    const dX = (X - L.pecCx * a2) / (L.pecRx * L.pecSize);
    const dyRaw = y - L.pecCy + L.pecTilt * (x - L.pecCx);
    const dY = dyRaw / ((dyRaw < 0 ? L.pecRyUp : L.pecRyDown) * L.pecSize);
    const r = Math.sqrt(dX * dX + dY * dY);
    const inner = sstep(0.0, 0.06, x); // the plates meet in a groove on the sternum
    const dome = sstep(1.15, 0.0, r) * inner;
    const crease = gauss(r - 1, 0.07) * sstep(0, 0.4, dY); // only along the lower edge
    h += (dome * 0.26 - crease * 0.06) * pecK;
    h -= 0.05 * gauss(X, 0.012) * sstep(sY, sY + 0.05, y) * (1 - sstep(L.abTop - 0.04, L.abTop, y));
  }

  // ── rectus abdominis: blocks either side of the linea alba ──
  if (y > L.abTop - 0.05 && x < L.absHalfW + 0.08) {
    const rows = L.absRows;
    const upperBottom = L.navelY - 0.015;
    const yy = y - L.absCurve * (1 - x / L.absHalfW); // the tendon lines bow down in the middle
    const cx0 = 0.035, cx1 = L.absHalfW * (1 - 0.25 * sstep(0.7, 1.0, y)); // narrower toward the pubis
    const nx = (x - (cx0 + cx1) / 2) / ((cx1 - cx0) / 2);
    let cell;
    if (yy < upperBottom) {
      const step = (upperBottom - L.abTop) / rows;
      const k = Math.max(0, Math.min(rows - 1, Math.floor((yy - L.abTop) / step)));
      const ny = (yy - (L.abTop + step * (k + 0.5))) / (step / 2);
      cell = sstep(1.12, 0.15, superEllipse(nx, ny)) * (1 - 0.1 * k);
    } else {
      // the long lower block, navel to pubis
      const half = (1.05 - upperBottom) / 2;
      const ny = (yy - (upperBottom + half)) / half;
      cell = sstep(1.12, 0.15, superEllipse(nx, ny)) * 0.7;
    }
    h += (cell * 0.12 + 0.03 * sstep(L.absHalfW + 0.04, L.absHalfW - 0.04, x)) * absK * sstep(L.abTop - 0.05, L.abTop, y);
  }
  h -= 0.10 * gauss(X, 0.015) * gauss(y - L.navelY, 0.012); // navel

  // ── sides: serratus fingers, obliques, the V line ──
  {
    let side = 0;
    // serratus: short fingers stacked down the side of the ribcage, each pointing down toward the front
    if (x > 0.5 && y > L.abTop - 0.12 && y < L.abTop + 0.25) {
      const ux = -0.85, uy = 0.53; // finger direction (board heights)
      for (let k = 0; k < L.serratusN; k++) {
        const cx = (0.80 - 0.035 * k) * a2, cy = L.abTop - 0.06 + 0.055 * k;
        const ex = X - cx, ey = y - cy;
        const along = (ex * ux + ey * uy) / 0.045, across = (ey * ux - ex * uy) / 0.017;
        side += 0.06 * sstep(1.1, 0.1, Math.sqrt(along * along + across * across)) * (1 - 0.15 * k);
      }
    }
    const oX = (x - 0.70) * a2 / 0.11, oY = (y - 0.78) / 0.16;
    side += sstep(1.1, 0.2, Math.sqrt(oX * oX + oY * oY)) * 0.12;
    // inguinal V: a groove from the flank down toward the pubis, lower ground beyond it
    const ax = 0.88 * a2, ay = L.vTop, bx = 0.10 * a2, by = 1.05;
    const vd = segDist(X, y, ax, ay, bx, by);
    const lineY = ay + (X - ax) * (by - ay) / (bx - ax);
    side -= 0.06 * gauss(vd, 0.02) + 0.05 * sstep(0, 0.05, y - lineY) * sstep(bx, bx + 0.05, X);
    h += side * sideK;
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
      pecK: t.pecStrength ?? 1, absK: t.absStrength ?? 1, sideK: t.sideStrength ?? 1, skinAmp: 0.016 * (t.skinDetail ?? 1),
    };
  },
  range: RANGE,
});
