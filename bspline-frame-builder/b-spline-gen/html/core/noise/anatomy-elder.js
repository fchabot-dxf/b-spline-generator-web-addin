/**
 * anatomy-elder.js -- the Old female body for the Anatomy post-process (core/noise/anatomy.js ANATOMY_TYPES): an old
 * woman's thin, bony torso from the front. OLD FEMALE A2 (Fred 2026-12-28: picked "Row 4, A2 bony" from the rework sheet,
 * .evidence/anatomy-redesign/sheet_elder_A_vs_A2_A3.png): a hand-built FIXED template, like Back A (anatomy-back.js) -- no
 * seed hill fit, the seed varies the proportions only. It replaced the seed-fitted Old female of 2026-12-25 in place
 * (owner override 2026-12-26; main/app-init.js MIGRATIONS 'anatomy-elder-template'); anatomy.js's 'elder' row carries
 * the same knobs as Back (`body`: the low band taken over, the grain and the Shape hills cut).
 *
 * Frame: as Gaunt's (ax 0 on the axis .. 1 at the board's side, yb 0 top .. 1 bottom; X = board heights). The board's
 * top is the lower neck: the body fills it.
 *   1. BIG FORMS: the torso (the trapezius slope to the shoulder), the shoulder caps; small deflated breasts set wide and
 *      low (a long flat upper slope, a full lower pole that rolls into a wide, SHALLOW fold -- lit, never a black band in
 *      the TOP view); loose folds under them to the flank and at the armpit, the cleavage creases.
 *   2. NECK AND COLLARBONES: the sternocleidomastoid cords' V down INTO the jugular notch, between the clavicle heads; the
 *      clavicles' S (ELDER_CLAVICLE: up from the head, a forward bow, then a dip and up again to the acromion), the
 *      hollows above and below; a visible breastbone and its angle.
 *   3. FINE PARTS: a soft, rounded costal arch (no chevron), a few irregular flank ribs (some missing), a flat belly, a
 *      side roll at the waist, soft belly rolls, the navel, crepe on the chest.
 * The body sliders (anatomy.js ANATOMY_CONTROLS): Soft Tissue -> the belly, its fold and the side roll; Abdomen -> the sink
 * under the arch and the navel; Rib Prominence -> the costal arch and the flank ribs; Skin Detail -> the creases, folds and
 * crepe; Rib Angle -> the flank ribs' slope; the offsets move the whole body / the chest parts / the belly parts.
 */
import { sstep, gauss, seedRandom, segDist, boxBlur } from './anatomy-fit.js';
import { anatomyControls } from './anatomy.js'; // the body sliders (read at build time only: anatomy.js imports this module)
import { ANATOMY_GRID, bodySides, crease } from './anatomy-gaunt.js';

/** The body (A2, Fred 2026-12-28), heights in the skin's units, sizes in board heights. Per-seed draws are [lo, hi]
 *  (salt: ELDER_SALT + their index in buildElder). */
export const ELDER_BODY = Object.freeze({
  sx: [0.86, 1.1], waist: [0.6, 0.72], torso: 0.18, blur: 1,
  sternum: 0.009, supra: 0.022, infra: 0.018, scm: 0.045, notch: 0.07,
  // the costal arch: its ridge, its width, the sink below it and how soft its start is; apex: the arch's rounding on the axis
  costal: 0.003, costalW: 0.024, sink: 0.007, sinkSoft: [-0.02, 0.16], apex: 0.12,
  ribs: Object.freeze({ n: 6, amp: 0.016, missing: 0.3, ax0: 0.5, y0: 0.42, gap: 0.055, drop: [0.06, 0.13] }),
  // the breasts: size / middle / reach, the lower pole's length (x rd) and the fold under it (depth, width)
  breast: Object.freeze({ size: [0.7, 1.02], cy: [0.46, 0.53], cx: [0.52, 0.6], amp: 0.07, rx: 0.13, ru: 0.26, rd: 0.1, out: 0.42, pu: 1.8, lowPole: 2.2 }),
  fold: 0.006, foldW: 0.05, skirt: 0.035, // skirt: soft flesh under the lower pole, so the fall to the belly is gentle (lit, not a black band)
  sagFolds: 0.007, armpit: 0.006, belly: 0.03, pannus: 0.012, rolls: [1, 1.99], roll: 0.007, sideRoll: 0.02, cleavage: 0.0025,
});
/** The clavicle: its medial head at the notch (x0, board heights) .. the acromion (ax), its line yb(t) = y0 + rise t^2 -
 *  bow sin(0.85 pi t) - sCurve sin(2 pi t) (t 0..1 along it): sCurve the S (up out of the head, down again before the
 *  shoulder); ridge height / width, the medial head. */
export const ELDER_CLAVICLE = Object.freeze({ x0: 0.032, ax: 0.9, y0: 0.106, rise: 0.035, bow: 0, sCurve: 0.018, ridge: 0.02, width: 0.007, head: 0.022 });
const ELDER_SALT = 4300;

/** A seed's draw: k its index, lo..hi; onAxis: the same on both sides of a board that is not mirrored. */
const drawOf = (noiseRefs, side) => (k, lo, hi, onAxis = false) => lo + (hi - lo) * seedRandom(noiseRefs.noiseFine, ELDER_SALT + k + (onAxis ? 0 : 37 * side));

/** Old female's frame: FIXED (no seed hill fit) -- the default frame, the width scaled per seed (the shape of seedFit()'s
 *  result, anatomy-gaunt.js). */
export function elderFit(noiseRefs) {
  return { knots: [[0, 0], [1, 1]], sx: drawOf(noiseRefs, 0)(1, ELDER_BODY.sx[0], ELDER_BODY.sx[1], true), shoulder: { dax: 0, dyb: 0 }, parts: [] };
}

/** A soft band a..b, edges soft s wide on each side. */
const softBand = (x, a, b, s) => sstep(a - s, a + s, x) * (1 - sstep(b - s, b + s, x));

/** Build the Old female for one board side. -> { W, H, a2, skin, fit, breast: { size, cx, cy }, clavicle(X) -> yb }
 *  (breast: this side's draws; clavicle: its line; for the tests) */
export function buildElder(params, noiseRefs, aspect, side, fit) {
  const V = ELDER_BODY, C = ELDER_CLAVICLE;
  const a2 = aspect / 2, W = ANATOMY_GRID.nx + 1, H = ANATOMY_GRID.ny + 1;
  const nf = noiseRefs.noiseFine, d = drawOf(noiseRefs, side);
  const r = (k, lo, hi) => d(k, lo, hi), r0 = (k, lo, hi) => d(k, lo, hi, true);
  const K = anatomyControls(params);
  const sx = fit.sx;
  const waist = r0(2, V.waist[0], V.waist[1]), shY = r(3, 0.06, 0.1), shOff = r(4, -0.012, 0.012);
  const B = V.breast, bs = r(5, B.size[0], B.size[1]), bCx = r(6, B.cx[0], B.cx[1]), bCy = r(7, B.cy[0], B.cy[1]);
  const bRx = B.rx * bs, bRu = B.ru * bs, bRd = B.rd * bs, bAmp = B.amp * bs;
  const Ax = C.ax * a2, X0 = C.x0;
  const clavY = (X) => { const t = Math.min(1, Math.max(0, (X - X0) / (Ax - X0)));
    return C.y0 + shOff * t - C.bow * Math.sin(0.85 * Math.PI * t) - C.sCurve * Math.sin(2 * Math.PI * t) + C.rise * t * t; };
  // the ribs: a few at the flank, each its own spacing, slope, bow and strength; some missing
  const RB = V.ribs, ribs = [];
  let ry = RB.y0;
  const rot = (K.ribAngle * Math.PI) / 180;
  for (let k = 0; k < RB.n; k++) {
    ry += RB.gap * (0.75 + 0.5 * r(20 + k, 0, 1));
    const on = r(30 + k, 0, 1) > RB.missing;
    ribs.push({ y: ry, drop: r(40 + k, RB.drop[0], RB.drop[1]) + Math.tan(rot) * a2, bow: r(50 + k, -0.012, 0.012),
      str: on ? r(60 + k, 0.35, 1) : 0, w: r(70 + k, 0.007, 0.011) });
  }
  const nRolls = Math.floor(r0(80, V.rolls[0], V.rolls[1]));
  const rolls = [];
  for (let k = 0; k < nRolls; k++) rolls.push({ y: 0.7 + (0.16 * (k + 0.5 + 0.5 * (r0(81 + k, 0, 1) - 0.5))) / nRolls, ph: r0(85 + k, 0, 6.28), curve: r0(89 + k, -0.04, 0.06), amp: V.roll * r0(93 + k, 0.6, 1.2) });
  // the breast: (X, yb) -> 0..1, a long flattened upper slope, a full lower pole that sits outward and falls off softly
  const breastAt = (X, yb, grow = 1) => {
    const dy = yb - bCy, dx = X - bCx * a2 - B.out * Math.max(0, dy);
    const w = sstep(-0.3 * bRd, 0.3 * bRd, dy);
    const ry2 = bRu + (bRd * B.lowPole - bRu) * w, pw = B.pu - (B.pu - 1) * w;     // the lower pole: long, smooth, no cliff
    const rx2 = bRx * (dx < 0 ? 1.35 : 1.15);                                // the medial side melts into the chest
    const r2 = ((dx / rx2) ** 2 + (dy / ry2) ** 2) / (grow * grow);
    return Math.pow(1 - sstep(0, 1, r2), pw);
  };
  const skin = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const ax = (i / (W - 1)) / sx, y0 = j / (H - 1) + K.bodyOffset;
    const yc = y0 + K.chestOffset, ylo = y0 + K.bellyOffset;
    const X = ax * a2;
    // 1. big forms: the torso (the board's top is the lower neck: the body fills it; only out at the shoulder does the top
    // line come in, softly), the shoulder caps, the trapezius line
    const halfW = 1.04 - (1.04 - waist) * gauss(ylo - 0.74, 0.16) - 0.03 * sstep(0.9, 1.02, ylo);
    const topY = -0.22 + (shY + 0.16) * sstep(0.55, 1.05, ax);
    const rr = Math.min(1, ax / Math.max(0.3, halfW));
    let s = V.torso * sstep(halfW + 0.12, halfW - 0.2, ax) * sstep(topY - 0.08, topY + 0.12, y0) * (0.65 + 0.35 * (1 - rr * rr));
    s += 0.05 * gauss(Math.hypot((ax - 0.98) * a2, y0 - (shY + 0.12)), 0.065);
    s += 0.02 * gauss(segDist(X, y0, 0.11, -0.04, 0.85 * a2, shY - 0.01), 0.03);
    // the breasts, low; the wide shallow fold under the lower pole; a faint nipple low on it
    const b = breastAt(X, yc), hide = breastAt(X, yc, 1.35);
    s += bAmp * b;
    const dyF = yc - bCy, dxB = X - bCx * a2 - B.out * Math.max(0, dyF);
    const under = Math.max(0, 1 - (dxB / (bRx * 1.2)) ** 2);
    const foldY = bCy + bRd * 1.5 * Math.sqrt(under);
    s -= V.fold * gauss(yc - foldY, V.foldW) * sstep(0, 0.4, under);
    s += 0.012 * gauss(Math.hypot(dxB - 0.012, yc - (bCy + 0.6 * bRd)), 0.009);
    s += V.skirt * bs * gauss(yc - (bCy + 1.8 * bRd), 0.07) * gauss(dxB, 0.35 * a2);
    // loose skin: folds from under the breast out to the flank, folds at the armpit, the cleavage creases
    for (let k = 0; k < 2; k++) {
      const fy = bCy + bRd * 1.2 + 0.03 + 0.03 * k + 0.05 * Math.max(0, ax - bCx);
      s += K.skinDetail * V.sagFolds * (1 - 0.3 * k) * sstep(bCx - 0.05, bCx + 0.1, ax) * (1 - sstep(0.95, 1.05, ax)) * crease(yc - fy, 0.01);
    }
    for (let k = 0; k < 2; k++) s += K.skinDetail * V.armpit * crease(segDist(X, yc, (0.97 - 0.03 * k) * a2, 0.22 + 0.04 * k, (0.74 - 0.02 * k) * a2, 0.33 + 0.05 * k), 0.008);
    for (let k = 0; k < 3; k++) {
      const x0 = 0.012 + 0.014 * k, y00 = 0.22 + 0.04 * k;
      s += K.skinDetail * V.cleavage * (1 - 0.8 * b) * crease(segDist(X, yc, x0, y00, x0 + 0.03, y00 + 0.08), 0.007);
    }
    // 2. the neck and collarbones: the SCM cords' V into the notch, the hollows beside them, the S-curved clavicles
    {
      const ex = X0 * 0.6, ey = 0.098, sxT = 0.125, syT = -0.12;               // sternal head: the notch's side .. behind the ear
      const dx = sxT - ex, dy = syT - ey, t = Math.max(0, Math.min(1, ((X - ex) * dx + (y0 - ey) * dy) / (dx * dx + dy * dy)));
      const dd = Math.hypot(X - (ex + t * dx), y0 - (ey + t * dy));
      s += V.scm * (0.75 + 0.25 * t) * gauss(dd, 0.009 + 0.011 * t) * sstep(0, 0.05, t + 0.02);
      s += 0.5 * V.scm * gauss(segDist(X, y0, 0.07, clavY(0.07) - 0.01, 0.135, -0.07), 0.012);  // the clavicular head
      s -= 0.02 * gauss(Math.hypot(X - 0.05, y0 - (clavY(0.05) - 0.018)), 0.012);              // the small hollow between the heads
    }
    s -= V.notch * gauss(Math.hypot(X * 1.15, y0 - 0.098), 0.02);                            // the jugular notch
    s += 0.012 * gauss(X, 0.02) * (1 - sstep(0.04, 0.09, y0));                                // the throat above it
    const cy = clavY(X), tC = (X - X0) / (Ax - X0);
    s += C.ridge * gauss(y0 - cy, C.width * (1 + 0.6 * Math.min(1, Math.max(0, tC)))) * softBand(tC, 0, 1, 0.05); // the clavicle
    s += C.head * gauss(Math.hypot(X - X0, y0 - (clavY(X0) - 0.002)), 0.013);                // its medial head
    s += 0.035 * gauss(Math.hypot(X - Ax, y0 - (clavY(Ax) + 0.004)), 0.02);                  // the acromion
    s -= V.supra * gauss(y0 - (cy - 0.04), 0.03) * softBand(X, 0.075, 0.3, 0.035);          // the hollow above the clavicle
    s -= V.infra * gauss(y0 - (cy + 0.035), 0.016) * softBand(tC, 0.45, 0.95, 0.08);         // the hollow below its outer part
    s += V.sternum * gauss(X, 0.02) * softBand(yc, 0.125, 0.42, 0.02) * (1 - 0.5 * hide);   // the breastbone
    s += 0.6 * V.sternum * gauss(X, 0.02) * gauss(yc - 0.175, 0.01);                          // its angle
    // 3. the costal arch (soft, rounded on the axis), a few irregular flank ribs, the belly
    const axA = V.apex > 0 ? Math.sqrt(ax * ax + V.apex * V.apex) - V.apex : ax;
    const marginY = 0.58 + 0.2 * Math.pow(axA, 0.9);
    s += V.costal * Math.min(2, K.ribs) * gauss(yc - marginY, V.costalW) * softBand(ax, 0.05, 0.9, 0.05) * (1 - 0.8 * hide);
    s -= V.sink * Math.min(2, K.abdomen) * sstep(marginY + V.sinkSoft[0], marginY + V.sinkSoft[1], ylo) * (1 - sstep(0.8, 0.95, ylo)) * (1 - 0.4 * ax);
    const ribMask = sstep(RB.ax0, RB.ax0 + 0.15, ax) * (1 - sstep(0.93, 1.02, ax)) * (1 - 0.95 * hide) * sstep(0.3, 0.4, yc);
    if (ribMask > 0) {
      let rb = 0;
      for (const q of ribs) if (q.str) rb = Math.max(rb, q.str * gauss(yc - (q.y + q.drop * Math.pow(ax, 1.3) + q.bow * Math.sin(Math.PI * ax)), q.w));
      s += RB.amp * (rb - 0.3) * ribMask * K.ribs;
    }
    s += V.belly * K.softTissue * gauss(X, 0.22) * gauss(ylo - 0.9, 0.1);                     // the round lower belly
    s += V.pannus * K.softTissue * gauss(X, 0.2) * gauss(ylo - 0.95, 0.05);
    s += K.skinDetail * 0.02 * (V.pannus / 0.07) * crease(ylo - 1.0 - 0.02 * ax * ax, 0.012) * (1 - sstep(0.5, 0.75, ax)); // its overhang fold
    for (const q of rolls) s += K.skinDetail * q.amp * (1 - sstep(0.55, 0.8, ax)) * crease(ylo - q.y - q.curve * ax * ax - 0.012 * Math.sin(ax * 8 + q.ph), 0.01);
    s += V.sideRoll * K.softTissue * gauss(Math.hypot((ax - 0.92) * a2, ylo - 0.7), 0.05);    // the side roll at the waist
    s += K.skinDetail * 0.01 * crease(ylo - 0.74 - 0.02 * ax, 0.009) * sstep(0.72, 0.85, ax);
    s -= 0.04 * Math.min(2, K.abdomen) * gauss(Math.hypot(X * 1.8, ylo - 0.79), 0.014);       // the navel, a slit
    s += 0.012 * gauss(Math.hypot(X, ylo - 0.772), 0.014);
    s += K.skinDetail * 0.0035 * (1 - sstep(0.3, 0.42, yc)) * nf.noise2(X * 60 + 91.7, yc * 90 + 13.3); // crepe on the chest
    skin[j * W + i] = s;
  }
  return { W, H, a2, skin: boxBlur(skin, W, H, V.blur), fit, breast: { size: bs, cx: bCx, cy: bCy }, clavicle: clavY };
}

/** Old female's sides (anatomy.js ANATOMY_TYPES): on its fixed frame. */
export const elderSides = bodySides(buildElder, null, (params, noiseRefs) => elderFit(noiseRefs));
