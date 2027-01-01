/**
 * core/bricks/ornaments.js -- PORTABLE (see rng.js). ORNAMENTAL TILES (Fred 2026-12-28, "Build: frame + corners first";
 * design: ornament-mock-evidence/NOTES.md): ONE declared library of procedural FACE-RELIEF motifs, read by ONE height rule
 * (ornamentCutIn, below) wherever a piece carries one -- a frame band's tile / strip (BAND_MOTIFS slot ornament, band-motif.js
 * tagMotifRow) and a quoin's motif face (the Corners picker, quoin-types.js face 'motif' -> height-profile.js quoinTopHeight).
 *
 * A motif is a heightfield f(x, y) in [0, 1] on a unit CELL (x across, y up, both in [-0.5, 0.5]): 1 = the piece's own
 * face, 0 = the ornament's ground, the motif's `depthIn` below it. The ornament CUTS DOWN from the face and never rises above
 * it, so the Max Height clamp never eats it and the 'stand' height model is unaffected. A piece's cell is its short side
 * (x `cellAspect` across), repeated along a long piece (a strip of beads, a course of egg-and-dart).
 *
 * EXTENDING ("we can add more", Fred): one ORNAMENT_MOTIFS entry per motif -- a field built from the declared primitives
 * below (circle / ellipse / teardrop / ring / strap / V-groove), drawn through the style context `c` (c.form / c.flat /
 * c.vee / c.border), plus its measured minimum sizes (the 1/16 in ball check: ornament-mock-evidence/scripts/analyze.mjs).
 * Its picker icon is generated from the same field (ornamentIconSvg); nothing else needs to know the motif.
 *
 * Two STYLE axes, each a per-motif default with a user override (absent = the motif's own, so a saved board never moves):
 *   relief  -- raised: the shapes stand at the face, the ground depthIn below | incised: the shapes are cut INTO the face
 *   profile -- rounded: quarter-round shoulders (soft terracotta) | beveled: chip carving, a petal / leaf a faceted ridge to a
 *              sharp midrib, a flat form (border, strap, boss) a flat top behind a 45 degree chamfer. A motif may allow ONE
 *              profile only (`profiles`): Fleur cross is Beveled only (rounded, its arm gaps fill below 2.5 in).
 */
import { CLIP_FIELDS, fillFrameOf, fillHeightAt, FILL_RUN_ASPECT } from './stone-fills.js'; // stone-fills (2026-12-31): fit 'clip'

export const ORNAMENT_DEPTH_IN = 0.0625; // the default ground depth: 1/16 in below the face
export const ORNAMENT_PROFILES = Object.freeze(['rounded', 'beveled']);
export const ORNAMENT_RELIEFS = Object.freeze(['raised', 'incised']);
/** The axes' labels (the Frame card's and the Corners picker's segmented rows). */
export const ORNAMENT_AXIS_LABELS = Object.freeze({
  relief: Object.freeze({ raised: 'Raised', incised: 'Incised' }),
  profile: Object.freeze({ rounded: 'Rounded', beveled: 'Beveled' }),
});

// ------------------------------------------------------------------------------------------------ the primitives
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const dome = (sd, w) => { const t = clamp01(-sd / w); return Math.sqrt(1 - (1 - t) * (1 - t)); };
const circleSd = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
function ellipseSd(x, y, cx, cy, a, b, th) {
  const c = Math.cos(th), s = Math.sin(th), dx = x - cx, dy = y - cy;
  const p = dx * c + dy * s, q = -dx * s + dy * c;
  return (Math.hypot(p / a, q / b) - 1) * Math.min(a, b);
}
/** a teardrop / pointed petal: an ellipse whose width tapers to a point toward its +a end (taper 0..1) */
function teardropSd(x, y, cx, cy, a, b, th, taper) {
  const c = Math.cos(th), s = Math.sin(th), dx = x - cx, dy = y - cy;
  const p = dx * c + dy * s, q = -dx * s + dy * c;
  const bb = b * Math.max(0.08, 1 - taper * clamp01((p / a + 1) / 2) ** 1.5);
  return (Math.hypot(p / a, q / bb) - 1) * Math.min(a, bb);
}
function segDist(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 > 0 ? clamp01(((x - ax) * dx + (y - ay) * dy) / L2) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const ringSd = (x, y, cx, cy, r, half) => Math.abs(Math.hypot(x - cx, y - cy) - r) - half;
const TAU = 2 * Math.PI;
/** a strap `half` wide along an ARC of the circle (cx, cy, r), from angle a0 counter-clockwise over `span` (round ends) */
function arcSd(x, y, cx, cy, r, a0, span, half) {
  const dx = x - cx, dy = y - cy;
  let t = Math.atan2(dy, dx) - a0; t -= TAU * Math.floor(t / TAU);
  if (t <= span) return Math.abs(Math.hypot(dx, dy) - r) - half;
  const e0 = Math.hypot(dx - r * Math.cos(a0), dy - r * Math.sin(a0)), e1 = Math.hypot(dx - r * Math.cos(a0 + span), dy - r * Math.sin(a0 + span));
  return Math.min(e0, e1) - half;
}
/** a quadratic curve a -> b bent through control k: the distance to it and the share s (0 at a, 1 at b) of its nearest point */
function curveNear(x, y, ax, ay, kx, ky, bx, by, n = 10) {
  let d = Infinity, s = 0, px = ax, py = ay;
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t, qx = u * u * ax + 2 * u * t * kx + t * t * bx, qy = u * u * ay + 2 * u * t * ky + t * t * by;
    const dx = qx - px, dy = qy - py, L2 = dx * dx + dy * dy, w = L2 > 0 ? clamp01(((x - px) * dx + (y - py) * dy) / L2) : 0;
    const dd = Math.hypot(x - px - w * dx, y - py - w * dy);
    if (dd < d) { d = dd; s = (i - 1 + w) / n; }
    px = qx; py = qy;
  }
  return [d, s];
}

/**
 * The style context every motif draws through. `form(sd, level, w, hw)`: a shape with signed distance sd (< 0 inside),
 * standing `level` (0..1) -- rounded: a quarter-round shoulder `w` wide; beveled: a faceted ridge rising over `hw` (its half
 * width: the sharp midrib) when hw is given, else a flat top behind a 45 degree chamfer. `flat(sd, level)`: a flat-topped
 * form (border, strap): a small round-over (rounded) or the 45 degree chamfer (beveled). `vee(...)`: a V-groove multiplier
 * (1 = untouched). `border(x, y, bw)`: a flat square rim bw wide at the cell's edge (none incised: the face is the frame).
 */
function styleCtx(profile, relief, sizeIn, depthIn) {
  const beveled = profile === 'beveled';
  const cham = depthIn / (sizeIn || 1); // 45 degrees: a chamfer as wide as it is deep, in cell units
  const form = beveled
    ? (sd, level, w, hw) => level * clamp01(-sd / (hw || cham * level))
    : (sd, level, w) => level * dome(sd, w);
  const flat = beveled ? (sd, level) => level * clamp01(-sd / (cham * level)) : (sd, level) => level * dome(sd, 0.018);
  const vee = (x, y, ax, ay, bx, by, w, depth) => 1 - depth * clamp01(1 - segDist(x, y, ax, ay, bx, by) / w);
  const incised = relief === 'incised';
  const border = incised ? () => 0 : (x, y, bw) => flat(0.5 - bw - Math.max(Math.abs(x), Math.abs(y)), 1);
  return { beveled, incised, form, flat, vee, border, sizeIn: sizeIn || 1, depthIn };
}

// ------------------------------------------------------------------------------------------------ the motifs
/** The motifs whose cell has a flat square rim (c.border), its width a share of the cell: declared so the fixed fit can run
 *  the rim along a slanted / arched piece's own outline (ORNAMENT_MOTIFS border). */
const BORDER_W = Object.freeze({ bold_rosette: 0.055, fleur_cross: 0.065, quatrefoil: 0.04 });
/** Rosette (photo 1, terracotta): 4 heart petals, diagonal acanthus tips, a beaded centre */
function rosette(x, y, c) {
  let f = 0;
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, [ux, uy] = polar(1, a), vx = -uy, vy = ux;
    const lobe = (t) => circleSd(x, y, 0.27 * ux + t * vx, 0.27 * uy + t * vy, 0.105);
    const sd = Math.min(lobe(0.075), lobe(-0.075), ellipseSd(x, y, 0.2 * ux, 0.2 * uy, 0.13, 0.1, a));
    f = Math.max(f, c.form(sd, 0.8, 0.06, 0.1) * c.vee(x, y, 0.22 * ux, 0.22 * uy, 0.4 * ux, 0.4 * uy, 0.028, 0.55));
  }
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, [ux, uy] = polar(1, a);
    f = Math.max(f, c.form(teardropSd(x, y, 0.33 * ux, 0.33 * uy, 0.12, 0.055, a, 0.8), 0.55, 0.035, 0.05)
      * c.vee(x, y, 0.24 * ux, 0.24 * uy, 0.42 * ux, 0.42 * uy, 0.018, 0.35));
  }
  f = Math.max(f, c.form(circleSd(x, y, 0, 0, 0.07), 1, 0.045, 0.07));
  for (let k = 0; k < 8; k++) { const [bx, by] = polar(0.118, (k * Math.PI) / 4); f = Math.max(f, c.form(circleSd(x, y, bx, by, 0.027), 0.95, 0.027, 0.027)); }
  return f;
}
/** Oak leaf cross (photo 1): 4 lobed oak leaves on the diagonals, stems, buds, a central ball */
function leafCross(x, y, c) {
  let f = 0;
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, [ux, uy] = polar(1, a);
    f = Math.max(f, c.flat(segDist(x, y, 0, 0, 0.22 * ux, 0.22 * uy) - 0.02, 0.6));
    const cx = 0.31 * ux, cy = 0.31 * uy, dx = x - cx, dy = y - cy;
    const p = dx * ux + dy * uy, q = -dx * uy + dy * ux, phi = Math.atan2(q / 0.115, p / 0.17);
    const lobed = (Math.hypot(p / 0.17, q / 0.115) - (1 + 0.16 * Math.cos(6 * phi))) * 0.115;
    f = Math.max(f, c.form(lobed, 0.75, 0.05, 0.1) * c.vee(x, y, 0.17 * ux, 0.17 * uy, 0.45 * ux, 0.45 * uy, 0.016, 0.45));
  }
  for (let k = 0; k < 4; k++) { const [bx, by] = polar(0.34, (k * Math.PI) / 2); f = Math.max(f, c.form(circleSd(x, y, bx, by, 0.045), 0.6, 0.04, 0.045)); }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.125), 1, 0.125, 0.125));
}
/** Five-petal flower (photo 1's border strips; a STRIP cell): 5 round notched petals and a boss */
function fivePetal(x, y, c) {
  let f = 0;
  for (let k = 0; k < 5; k++) {
    const a = Math.PI / 2 + (k * 2 * Math.PI) / 5, [ux, uy] = polar(1, a);
    f = Math.max(f, c.form(circleSd(x, y, 0.19 * ux, 0.19 * uy, 0.135), 0.8, 0.06, 0.12) * c.vee(x, y, 0.25 * ux, 0.25 * uy, 0.36 * ux, 0.36 * uy, 0.02, 0.4));
  }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.085), 1, 0.06, 0.085));
}
/** Egg-and-dart (photo 2's moulding; a STRIP cell, x along the course, y up = away from the board's inside) */
function eggDart(x, y, c) {
  let f = c.form(ellipseSd(x, y, 0, 0.02, 0.26, 0.34, 0), 0.9, 0.12, 0.2);
  const outer = ellipseSd(x, y, 0, 0, 0.4, 0.47, 0), inner = ellipseSd(x, y, 0, 0, 0.33, 0.41, 0);
  f = Math.max(f, c.flat(Math.max(outer, -inner), 0.7) * (y > -0.2 ? 1 : clamp01((y + 0.42) / 0.22)));
  for (const sx of [-0.5, 0.5]) {
    f = Math.max(f, c.flat(segDist(x, y, sx, 0.4, sx, -0.15) - 0.022, 0.6));
    f = Math.max(f, c.form(teardropSd(x, y, sx, -0.25, 0.17, 0.07, -Math.PI / 2, 0.95), 0.6, 0.03, 0.07));
  }
  return f;
}
/** Lozenge strapwork (photo 2's tile band): a diamond strap meeting its neighbours, a ring + small rosette, corner bosses */
function lozenge(x, y, c) {
  const d = Math.abs(x) + Math.abs(y);
  let f = c.flat(Math.abs(d - 0.46) - 0.04, 0.8);
  f = Math.max(f, c.flat(ringSd(x, y, 0, 0, 0.19, 0.025), 0.7));
  for (let k = 0; k < 4; k++) { const [px, py] = polar(0.085, Math.PI / 4 + (k * Math.PI) / 2); f = Math.max(f, c.form(circleSd(x, y, px, py, 0.06), 0.85, 0.04, 0.06)); }
  f = Math.max(f, c.form(circleSd(x, y, 0, 0, 0.035), 1, 0.03, 0.035));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) f = Math.max(f, c.form(circleSd(x, y, 0.38 * sx, 0.38 * sy, 0.075), 0.9, 0.075, 0.075));
  return f;
}
/** Bold rosette (Fred's stock photo): flat border, 4 broad pointed petals with a soft midrib, 4 pointed corner leaves, a boss */
function boldRosette(x, y, c) {
  let f = c.border(x, y, BORDER_W.bold_rosette);
  for (let k = 0; k < 4; k++) { // corner leaves behind the petals
    const a = Math.PI / 4 + (k * Math.PI) / 2, [ux, uy] = polar(1, a);
    f = Math.max(f, c.form(teardropSd(x, y, 0.29 * ux, 0.29 * uy, 0.2, 0.15, a, 0.85), 0.55, 0.07, 0.13)
      * c.vee(x, y, 0.2 * ux, 0.2 * uy, 0.44 * ux, 0.44 * uy, 0.02, c.beveled ? 0 : 0.25));
  }
  for (let k = 0; k < 4; k++) { // the broad petals, on the axes
    const a = (k * Math.PI) / 2, [ux, uy] = polar(1, a);
    const sd = teardropSd(x, y, 0.21 * ux, 0.21 * uy, 0.22, 0.175, a, 0.6);
    // rounded: a soft dome whose crest runs out along the axis (the soft midrib); beveled: a faceted ridge
    f = Math.max(f, c.beveled ? c.form(sd, 0.85, 0, 0.15) : c.form(sd, 0.85, 0.11) * (0.92 + 0.08 * clamp01(1 - segDist(x, y, 0.06 * ux, 0.06 * uy, 0.38 * ux, 0.38 * uy) / 0.05)));
  }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.095), 1, 0.095, 0.095));
}
/** Fleur cross (Fred's tile photo): flat border, 4 fleur arms (spear tip + two curled lobes), 4 small diagonal petals, a
 *  boss; flat-topped, the ground cut DEEP (depthIn 1/8 in) */
function fleurCross(x, y, c) {
  let f = c.border(x, y, BORDER_W.fleur_cross);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, [ux, uy] = polar(1, a), vx = -uy, vy = ux;
    f = Math.max(f, c.form(teardropSd(x, y, 0.27 * ux, 0.27 * uy, 0.17, 0.065, a, 0.9), 0.95, 0.02, 0.06));
    for (const s of [-1, 1]) { // a curled lobe: a crescent opening outward
      const cx = 0.22 * ux + s * 0.13 * vx, cy = 0.22 * uy + s * 0.13 * vy;
      const sd = Math.max(circleSd(x, y, cx, cy, 0.08), -circleSd(x, y, cx + 0.045 * ux + s * 0.02 * vx, cy + 0.045 * uy + s * 0.02 * vy, 0.045));
      f = Math.max(f, c.form(sd, 0.95, 0.02, 0.035));
    }
  }
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, [ux, uy] = polar(1, a);
    f = Math.max(f, c.form(teardropSd(x, y, 0.2 * ux, 0.2 * uy, 0.1, 0.045, a, 0.9), 0.85, 0.02, 0.045));
  }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.1), 1, 0.06, 0.1));
}
/** Quatrefoil: 4 rounded heart petals on the diagonals and a boss */
function quatrefoil(x, y, c) {
  let f = c.border(x, y, BORDER_W.quatrefoil);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, [ux, uy] = polar(1, a), vx = -uy, vy = ux;
    const lobe = (t) => circleSd(x, y, 0.29 * ux + t * vx, 0.29 * uy + t * vy, 0.11);
    const sd = Math.min(lobe(0.07), lobe(-0.07), teardropSd(x, y, 0.2 * ux, 0.2 * uy, 0.16, 0.12, a + Math.PI, 0.8));
    f = Math.max(f, c.form(sd, 0.85, 0.08, 0.12) * c.vee(x, y, 0.33 * ux, 0.33 * uy, 0.43 * ux, 0.43 * uy, 0.03, c.beveled ? 0.5 : 0.45));
  }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.075), 1, 0.06, 0.075));
}
/** Tudor rose: 5 big outer petals, 5 inner petals between them, sepal points, a boss */
function tudorRose(x, y, c) {
  let f = 0;
  for (let k = 0; k < 5; k++) {
    const a = Math.PI / 2 + (k * 2 * Math.PI) / 5, b = a + Math.PI / 5;
    const [ox, oy] = polar(0.26, a), [sx, sy] = polar(1, b), [ix, iy] = polar(0.14, b);
    f = Math.max(f, c.form(teardropSd(x, y, 0.38 * sx, 0.38 * sy, 0.1, 0.05, b, 0.95), 0.45, 0.03, 0.05));
    f = Math.max(f, c.form(circleSd(x, y, ox, oy, 0.17), 0.6, 0.06, 0.17));
    f = Math.max(f, c.form(circleSd(x, y, ix, iy, 0.105), 0.82, 0.05, 0.105));
  }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.065), 1, 0.05, 0.065));
}
// The wall photo of 2026-12-30 (Fred, "consider these for ornamental": square carved blocks set in a wall; drawn from it,
// never traced -- the photo is never committed)
/** a DISHED petal (the wall photo's daisies): a raised rim `rim` wide round a shallow scoop, the scoop's floor at `floor`
 *  of the rim's level (never down to the ground: the ball carves it at any size) */
const dished = (c, sd, level, rim, floor) => c.form(sd, level, rim, rim) * (1 - (1 - floor) * clamp01((-sd - rim) / rim));
/** Layered daisy (wall photo 1): two rings of 8 broad round petals, each dished (a rim round a scoop), the inner ring
 *  between the outer one's, a domed centre */
function layeredDaisy(x, y, c) {
  let f = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, b = a + Math.PI / 8, [ux, uy] = polar(1, a), [vx, vy] = polar(1, b);
    f = Math.max(f, dished(c, ellipseSd(x, y, 0.31 * ux, 0.31 * uy, 0.135, 0.12, a), 0.62, 0.034, 0.55));
    f = Math.max(f, dished(c, ellipseSd(x, y, 0.19 * vx, 0.19 * vy, 0.11, 0.09, b), 0.85, 0.032, 0.6));
  }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.1), 1, 0.1, 0.1));
}
/** Whirl rosette (wall photo 2): a round roll ring, 7 scooped blades whirling out from a centre ball (each a ramp rising to
 *  a crest along its leading edge, then a drop to the next), a small leaf in each corner outside the ring */
const WHIRL = Object.freeze({ blades: 7, r0: 0.07, r1: 0.39, twist: 2.1, ringR: 0.415, ringHalf: 0.04 });
function whirlRosette(x, y, c) {
  const r = Math.hypot(x, y);
  let f = c.form(ringSd(x, y, 0, 0, WHIRL.ringR, WHIRL.ringHalf), 0.9, WHIRL.ringHalf, WHIRL.ringHalf);
  if (r > WHIRL.r0 && r < WHIRL.r1) {
    const t = (r - WHIRL.r0) / (WHIRL.r1 - WHIRL.r0), sector = TAU / WHIRL.blades;
    let s = (Math.atan2(y, x) - WHIRL.twist * Math.sqrt(t)) / sector; s -= Math.floor(s); // 0 behind a blade, 1 at its crest
    const edge = (1 - s) * sector * r * 0.75; // the distance back from the leading edge (the spiral's slant)
    f = Math.max(f, (0.2 + 0.6 * s) * c.form(-edge, 1, 0.03, 0.03));
  }
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, [ux, uy] = polar(1, a);
    f = Math.max(f, c.form(teardropSd(x, y, 0.57 * ux, 0.57 * uy, 0.085, 0.045, a, 0.85), 0.6, 0.035, 0.045) * c.vee(x, y, 0.5 * ux, 0.5 * uy, 0.64 * ux, 0.64 * uy, 0.014, 0.35));
  }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.085), 1, 0.085, 0.085));
}
/** Four scrolls (wall photo 3): four strap rings in the quadrants, joined at the axes and open toward the corners (their ends
 *  a knob), a leaf curling inside each ring toward the centre, a small leaf in each corner, a centre ball */
function fourScrolls(x, y, c) {
  let f = 0;
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, [ux, uy] = polar(1, a), cx = 0.265 * ux, cy = 0.265 * uy, gap = 0.55;
    f = Math.max(f, c.form(arcSd(x, y, cx, cy, 0.17, a + gap, TAU - 2 * gap, 0.03), 0.85, 0.03, 0.03));
    for (const s of [-1, 1]) { const [kx, ky] = polar(0.17, a + s * gap); f = Math.max(f, c.form(circleSd(x, y, cx + kx, cy + ky, 0.04), 0.9, 0.04, 0.04)); }
    f = Math.max(f, c.form(teardropSd(x, y, cx + 0.01 * ux, cy + 0.01 * uy, 0.095, 0.05, a + Math.PI, 0.85), 0.7, 0.04, 0.05) * c.vee(x, y, cx + 0.06 * ux, cy + 0.06 * uy, cx - 0.08 * ux, cy - 0.08 * uy, 0.014, 0.35));
    f = Math.max(f, c.form(teardropSd(x, y, 0.57 * ux, 0.57 * uy, 0.075, 0.04, a, 0.85), 0.6, 0.03, 0.04));
  }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.065), 1, 0.05, 0.065)); // the centre ball, where the four rings meet
}
/** Palmette (wall photo 4; NOT 4-fold: it stands up the piece): a fan of 5 pointed leaves rising from a collar, the outer
 *  stems curling out and down into a volute at each bottom corner */
const PALM_BASE = Object.freeze([0, -0.36]);
function palmette(x, y, c) {
  const [bx, by] = PALM_BASE;
  let f = 0;
  for (let j = -2; j <= 2; j++) { // the fan: each leaf a broad pointed blade bending outward, a soft midrib
    const th = j * 0.4, L = [0.8, 0.74, 0.6][Math.abs(j)], tx = bx + L * Math.sin(th), ty = by + L * Math.cos(th);
    const kx = bx + 0.55 * L * Math.sin(th * 0.45), ky = by + 0.55 * L * Math.cos(th * 0.45);
    const [d, s] = curveNear(x, y, bx, by, kx, ky, tx, ty);
    const hw = (j ? 0.068 : 0.08) * Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * s ** 0.8)) ** 0.6;
    f = Math.max(f, c.form(d - hw, 0.85 - 0.06 * Math.abs(j), 0.04, Math.max(0.01, hw)) * (1 - 0.35 * clamp01(1 - d / 0.014) * clamp01(s * 4)));
  }
  for (const sx of [-1, 1]) { // the volutes: a stem from the collar up and out, around the eye and in
    const vx = sx * 0.32, vy = -0.25;
    f = Math.max(f, c.form(arcSd(x, y, vx, vy, 0.105, sx > 0 ? Math.PI : Math.PI / 2, 1.5 * Math.PI, 0.03), 0.8, 0.03, 0.03));
    const [d] = curveNear(x, y, bx, by - 0.02, sx * 0.12, -0.2, vx, vy + 0.105);
    f = Math.max(f, c.form(d - 0.028, 0.8, 0.028, 0.028));
    f = Math.max(f, c.form(circleSd(x, y, vx, vy, 0.04), 0.9, 0.04, 0.04));
  }
  return Math.max(f, c.flat(ellipseSd(x, y, bx, by - 0.04, 0.12, 0.06, 0), 0.95));
}
/** Four flowers (wall photo 5, a quincunx): a six-petal flower with a boss in each quadrant, a ball at the centre */
function fourFlowers(x, y, c) {
  let f = 0;
  for (let k = 0; k < 4; k++) {
    const q = Math.PI / 4 + (k * Math.PI) / 2, [fx, fy] = polar(0.335, q);
    for (let p = 0; p < 6; p++) { // a petal pointing at the centre ball, so a quarter turn lays the same block
      const a = q + (p * Math.PI) / 3, [ux, uy] = polar(1, a);
      f = Math.max(f, c.form(circleSd(x, y, fx + 0.12 * ux, fy + 0.12 * uy, 0.088), 0.75, 0.045, 0.088) * c.vee(x, y, fx + 0.15 * ux, fy + 0.15 * uy, fx + 0.22 * ux, fy + 0.22 * uy, 0.013, 0.4));
    }
    f = Math.max(f, c.form(circleSd(x, y, fx, fy, 0.052), 1, 0.052, 0.052));
  }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.07), 1, 0.07, 0.07));
}
/** Acanthus rosette (wall photo 6): an 8-petal flower with a boss, framed by four curved acanthus leaves sweeping round it
 *  (lobed outer edge, a midrib), a bud in each corner */
function acanthusRosette(x, y, c) {
  let f = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, [ux, uy] = polar(1, a);
    f = Math.max(f, dished(c, ellipseSd(x, y, 0.2 * ux, 0.2 * uy, 0.12, 0.085, a), 0.85, 0.03, 0.6));
  }
  const r = Math.hypot(x, y), phi = Math.atan2(y, x);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    let dp = phi - a; dp -= TAU * Math.round(dp / TAU);
    const u = dp / 0.62; // -1 .. 1 along the leaf
    if (Math.abs(u) < 1) {
      const hw = 0.065 * (1 - u * u) * (1 + 0.15 * Math.cos(5 * Math.PI * u));
      const sd = Math.abs(r - 0.4) - hw;
      f = Math.max(f, c.form(sd, 0.7, 0.035, Math.max(0.01, hw)) * (1 - 0.3 * clamp01(1 - Math.abs(r - 0.4) / 0.012) * (1 - u * u))); // the midrib
    }
    const [ux, uy] = polar(1, a);
    f = Math.max(f, c.form(circleSd(x, y, 0.6 * ux, 0.6 * uy, 0.045), 0.65, 0.04, 0.045));
  }
  return Math.max(f, c.form(circleSd(x, y, 0, 0, 0.08), 1, 0.08, 0.08));
}
/** Sawtooth over a roll (the corbel photo's fringe; a STRIP cell, y up): a projecting dogtooth pyramid under a round roll */
function sawtooth(x, y, c) {
  // the triangle (-0.5,0) (0.5,0) (0,-0.5): d = the distance in from its nearest edge (inradius 0.207 = its ridge)
  const d = Math.min(-y, (0.5 + y - Math.abs(x)) / Math.SQRT2);
  let f = c.form(-d, 0.8, 0.08, 0.2);
  const t = (y - 0.27) / 0.23; // the roll: a half round across y 0.04..0.5
  if (Math.abs(t) < 1) f = Math.max(f, c.beveled ? 0.9 * Math.min(1, (1 - Math.abs(t)) * 1.6) : 0.9 * Math.sqrt(1 - t * t));
  return f;
}
/** Bead-and-reel (a STRIP cell, x along): an oval bead, a pair of thin reels at the cell's edges */
function beadReel(x, y, c) {
  let f = c.form(ellipseSd(x, y, 0, 0, 0.3, 0.34, 0), 0.95, 0.3, 0.3);
  for (const sx of [-0.5, 0.5]) f = Math.max(f, c.form(ellipseSd(x, y, sx, 0, 0.07, 0.26, 0), 0.75, 0.07, 0.07));
  return f;
}
/** Bead (Fred 2026-12-28, "A bead?": beading / a string of pearls; a STRIP cell, x along): one round bead per cell, a hemisphere
 *  (rounded) or a faceted cone (beveled), the gap between two beads open to the ground */
function bead(x, y, c) {
  return c.form(circleSd(x, y, 0, 0, 0.36), 1, 0.36, 0.36);
}

// ------------------------------------------------------------------------------------------------ fit: a piece's own shape
/**
 * FIT (Fred 2026-12-28, "some of the ornaments should actually adapt to the shape of the quoin"): how a motif takes a piece
 * that is not a plain rectangle. ONE vocabulary, each motif names its own (ORNAMENT_MOTIFS fit); ornamentCutIn reads it.
 * A rectangle lays the phase 1 rule for fixed / follow / warp (its cells straight over the piece: pinned,
 * tests/ornament-fit.test.js), so only a slanted, curved or arched piece -- or an outline motif -- takes the rules below.
 */
export const ORNAMENT_FITS = Object.freeze({
  fixed: 'keeps its proportions: one square cell on the piece\'s deepest inside point, as wide as the largest circle that fits',
  follow: 'its cells run along the piece\'s own course (a curved side bends them), each as tall as the piece',
  warp: 'its cell stretched corner to corner over the piece\'s four sides',
  outline: 'a border inside every edge of the piece, whatever its outline',
  // stone-fills (Fred 2026-12-31): a FILL -- a periodic field on the piece's own frame (bent round a curved piece's fan
  // centre), clipped inside its outline at the border; any piece takes it (stone-fills.js, dispatched by CLIP_FIELDS)
  clip: 'a periodic field laid on the piece\'s own frame, clipped inside its outline at the border',
});
/** The outline motifs' declared border: share of the piece's size S (its largest inside circle's diameter) -- the bead's
 *  radius, its centre line's inset from the edge, the channel's clearance around it, the rounded channel wall's width, and the
 *  bead pitch along the edge (x the bead radius). */
const BEAD_BORDER = Object.freeze({ beadR: 0.1, insetS: 0.19, clearS: 0.05, wallS: 0.03, pitchR: 2.5 }); // measured: the 1/16 in ball carves it clean from 0.625 in (minIn)

const areaOf = (P) => Math.abs(P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p.x * q.y - q.x * p.y; }, 0)) / 2;
const nearestEdgeIn = (x, y, P) => { let d = Infinity; for (let k = 0, l = P.length - 1; k < P.length; l = k++) d = Math.min(d, segDist(x, y, P[l].x, P[l].y, P[k].x, P[k].y)); return d; };
function insidePoly(x, y, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i].y > y) !== (P[j].y > y) && x < ((P[j].x - P[i].x) * (y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) c = !c;
  return c;
}
/** The piece's outline with repeated and straight-through points dropped (a run's straight side may carry extra vertices). */
const _clean = new WeakMap();
function cleanOutline(P) {
  let hit = _clean.get(P);
  if (hit) return hit;
  let Q = P.filter((p, i) => { const q = P[(i + P.length - 1) % P.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 1e-9; });
  for (let again = true; again && Q.length > 3;) {
    again = false;
    for (let i = 0; i < Q.length; i++) {
      const a = Q[(i + Q.length - 1) % Q.length], b = Q[i], c = Q[(i + 1) % Q.length];
      const d1x = b.x - a.x, d1y = b.y - a.y, d2x = c.x - b.x, d2y = c.y - b.y;
      if (Math.abs(d1x * d2y - d1y * d2x) <= 1e-6 * Math.hypot(d1x, d1y) * Math.hypot(d2x, d2y) && d1x * d2x + d1y * d2y > 0) { Q.splice(i, 1); again = true; break; }
    }
  }
  _clean.set(P, Q);
  return Q;
}
/** A plain rectangle: four sides, every corner square (within ~1 degree). */
export function isRectPiece(P) {
  const Q = cleanOutline(P);
  if (Q.length !== 4) return false;
  for (let i = 0; i < 4; i++) {
    const a = Q[(i + 3) % 4], b = Q[i], c = Q[(i + 1) % 4], d1x = a.x - b.x, d1y = a.y - b.y, d2x = c.x - b.x, d2y = c.y - b.y;
    if (Math.abs(d1x * d2x + d1y * d2y) > 0.02 * Math.hypot(d1x, d1y) * Math.hypot(d2x, d2y)) return false;
  }
  return true;
}
/** The piece's deepest inside point and its distance to the nearest edge (the largest circle that fits): a 24 x 24 search
 *  over the piece's box, then a shrinking pattern search. Cached per polygon. */
const _pole = new WeakMap();
export function innerCircleOf(P) {
  let hit = _pole.get(P);
  if (hit) return hit;
  const xs = P.map((p) => p.x), ys = P.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const score = (x, y) => (insidePoly(x, y, P) ? nearestEdgeIn(x, y, P) : -1);
  let best = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: score((x0 + x1) / 2, (y0 + y1) / 2) };
  for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) {
    const x = x0 + (i / 24) * (x1 - x0), y = y0 + (j / 24) * (y1 - y0), r = score(x, y);
    if (r > best.r) best = { x, y, r };
  }
  for (let step = Math.max(x1 - x0, y1 - y0) / 24; step > 1e-4; step /= 2) {
    for (let moved = true; moved;) {
      moved = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const x = best.x + dx * step, y = best.y + dy * step, r = score(x, y);
        if (r > best.r + 1e-12) { best = { x, y, r }; moved = true; }
      }
    }
  }
  hit = Object.freeze({ x: best.x, y: best.y, r: Math.max(0, best.r) });
  _pole.set(P, hit);
  return hit;
}
/** The bead border's layout on piece P: the outline split into SIDES at its sharp corners (a turn over 25 degrees: a curved
 *  side's own small turns stay inside one side), each side's beads spaced evenly corner to corner with one centred on each
 *  corner of the inset line (a convex corner's sits inset x tan(turn / 2) along the side). No sharp corner: one closed loop.
 *  Cached per polygon. */
const _beadLayout = new WeakMap();
function beadLayout(P, inset, pitch) {
  const hit = _beadLayout.get(P);
  if (hit && hit.inset === inset && hit.pitch === pitch) return hit;
  const Q = cleanOutline(P), n = Q.length;
  const signedArea = Q.reduce((a, p, i) => { const q = Q[(i + 1) % n]; return a + p.x * q.y - q.x * p.y; }, 0);
  const turnAt = Q.map((b, i) => {
    const a = Q[(i + n - 1) % n], c = Q[(i + 1) % n], d1x = b.x - a.x, d1y = b.y - a.y, d2x = c.x - b.x, d2y = c.y - b.y, cr = d1x * d2y - d1y * d2x;
    return { t: Math.abs(Math.atan2(cr, d1x * d2x + d1y * d2y)), convex: cr * signedArea >= 0 };
  });
  const SHARP = (25 * Math.PI) / 180, sharp = turnAt.map((v, i) => (v.t > SHARP ? i : -1)).filter((i) => i >= 0);
  const segs = [], sides = [];
  const reach = (i) => (turnAt[i].convex ? 1 : -1) * inset * Math.tan(Math.min(turnAt[i].t, 2.6) / 2);
  if (sharp.length < 2) {
    let acc = 0;
    for (let i = 0; i < n; i++) { const a = Q[i], b = Q[(i + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y); segs.push({ a, b, L, side: 0, start: acc }); acc += L; }
    const m = Math.max(4, Math.round(acc / pitch));
    sides.push({ closed: true, step: acc / m });
  } else {
    for (let k = 0; k < sharp.length; k++) {
      const i0 = sharp[k], i1 = sharp[(k + 1) % sharp.length];
      let acc = 0;
      for (let i = i0; i !== i1; i = (i + 1) % n) { const a = Q[i], b = Q[(i + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y); segs.push({ a, b, L, side: k, start: acc }); acc += L; }
      const a0 = reach(i0), a1 = reach(i1), span = Math.max(1e-9, acc - a0 - a1), m = Math.max(1, Math.round(span / pitch));
      sides.push({ closed: false, a0, step: span / m, m });
    }
  }
  const out = { inset, pitch, segs, sides };
  _beadLayout.set(P, out);
  return out;
}
/** An outline motif's field at board point (x, y) of piece P, sized by S (in): the beads along the outline at the declared
 *  inset (a whole bead in each corner, beadLayout), standing in a channel; raised -- the margin outside the channel and the
 *  field inside it at the face; incised -- only the beads cut in. */
function outlineField(spec, P, x, y, S, c) {
  const rb = spec.beadR * S, inset = spec.insetS * S, lay = beadLayout(P, inset, spec.pitchR * rb);
  let d = Infinity, seg = null, t = 0;
  for (const g of lay.segs) {
    const dd = segDist(x, y, g.a.x, g.a.y, g.b.x, g.b.y);
    if (dd < d) { d = dd; seg = g; t = g.L > 0 ? clamp01(((x - g.a.x) * (g.b.x - g.a.x) + (y - g.a.y) * (g.b.y - g.a.y)) / (g.L * g.L)) : 0; }
  }
  if (!seg) return 1;
  const side = lay.sides[seg.side], along = seg.start + t * seg.L;
  const q = side.closed ? (((along % side.step) + side.step) % side.step) - side.step / 2
    : along - (side.a0 + Math.min(side.m, Math.max(0, Math.round((along - side.a0) / side.step))) * side.step);
  const r = Math.hypot(q, d - inset) / rb;
  const beadF = r < 1 ? (c.beveled ? 1 - r : Math.sqrt(1 - r * r)) : 0;
  if (c.incised) return beadF;
  const ch = Math.abs(d - inset) - (rb + spec.clearS * S), wall = ch > 0 ? clamp01(ch / (c.beveled ? c.depthIn : spec.wallS * S)) : 0;
  return Math.max(beadF, wall);
}
/** The same border on a unit cell (the picker icon and the min-size sweep: a square piece c.sizeIn wide). */
function outlineCellField(spec) {
  return (x, y, c) => {
    const s = c.sizeIn, h = s / 2, sq = [{ x: -h, y: -h }, { x: h, y: -h }, { x: h, y: h }, { x: -h, y: h }];
    return outlineField(spec, sq, x * s, y * s, s, c);
  };
}

/** stone-fills (Fred 2026-12-31): a fill's frame on piece P (stone-fills.js fillFrameOf), cached per polygon and per the
 *  values it reads -- its up, the fill scale, the border, a quoin's edge inset, a band run's strip. */
const _fillFrames = new WeakMap();
function fillFrame(P, up, k, borderIn, insetIn, run) {
  let byKey = _fillFrames.get(P);
  if (!byKey) { byKey = new Map(); _fillFrames.set(P, byKey); }
  const key = `${up.x},${up.y},${k},${borderIn},${insetIn},${run ? 1 : 0}`;
  let G = byKey.get(key);
  if (!G) { G = fillFrameOf(P, cleanOutline(P), up, innerCircleOf(P), { k, borderIn, insetIn, run, motifField }); byKey.set(key, G); }
  return G;
}
/** A stone's own frame at scale 1 with the auto border (height-profile.js STONE_FACES' outline faces read it): its pole,
 *  inscribed radius, four sides. `insetIn` = the stone's edge treatment (the border starts inside it). */
export const stoneFrameOf = (P, up, insetIn = 0) => fillFrame(P, up, 1, null, insetIn, false);
/** The fill scale / border a piece's ornament asks for: `scale` (> 0; absent = 1, the sheet's cell), `borderIn` (>= 0 in;
 *  absent = the auto border). */
export const fillScaleOf = (orn) => (orn && Number(orn.scale) > 0 ? Number(orn.scale) : 1);
export const fillBorderOf = (orn) => (orn && orn.borderIn != null && Number.isFinite(Number(orn.borderIn)) && Number(orn.borderIn) >= 0 ? Number(orn.borderIn) : null);
/** A fill's inches from the face at board point (x, y) of piece P: raised = the field as drawn; incised = the other sign
 *  inside the border (the field's high parts cut depthIn deep, its ground at the face), the border at the face. */
function clipCutIn(m, P, fr, x, y, relief, depthIn, orn, inset) {
  const run = !!(orn && orn.run) && fr.lenU >= FILL_RUN_ASPECT * fr.lenV;
  const G = fillFrame(P, { x: fr.vx, y: fr.vy }, fillScaleOf(orn), fillBorderOf(orn), inset, run);
  const { h, t } = fillHeightAt(m.clipField, G, x, y);
  const raised = Math.max(-depthIn, h);
  return relief === 'incised' ? (t > 0 ? -depthIn - raised : 0) : raised;
}
/** A fill on a unit cell (the picker icon, motifField): a square piece `iconIn` wide, its auto border -- or, for a fill that
 *  bends with the course (`iconCurve`), a curve stone in the same square (its long sides concentric arcs) so its icon shows
 *  the bend. */
const arcPts = (R, t0, t1, n, cy) => Array.from({ length: n + 1 }, (_, k) => { const t = t0 + ((t1 - t0) * k) / n; return { x: R * Math.sin(t), y: cy - R * Math.cos(t) }; });
function clipCellField(spec) {
  const s = spec.iconIn, h = s / 2, cy = 1.6 * s;
  const sq = Object.freeze(spec.iconCurve ? [...arcPts(2.1 * s, -0.24, 0.24, 12, cy), ...arcPts(1.1 * s, 0.24, -0.24, 12, cy)]
    : [{ x: -h, y: -h }, { x: h, y: -h }, { x: h, y: h }, { x: -h, y: h }]);
  const fr = Object.freeze({ vx: 0, vy: -1, lenU: s, lenV: s });
  return (x, y, c) => 1 + clipCutIn(ORNAMENT_MOTIFS[spec.id], sq, fr, x * s, -y * s, 'raised', c.depthIn, null, 0) / c.depthIn;
}
/** No minimum size and no tool limit (Fred 2026-12-31, "Oublie la limite de la mèche"): every slot null, so the size note
 *  never shows for a fill. */
const FILL_NO_MIN = Object.freeze({ raised: Object.freeze({ rounded: null, beveled: null }), incised: Object.freeze({ rounded: null, beveled: null }) });
/** A fill's ORNAMENT_MOTIFS entry: fit 'clip', its field from CLIP_FIELDS[kind](spec) (the one table), a tile in the motif
 *  picker's Fills group, one profile (its own), its icon a square `iconIn` wide (default 0.8 in: the sheet's square; a curve
 *  stone with `iconCurve`). */
const fill = (id, label, kind, spec, depthIn, iconIn = 0.8, iconCurve = false) => {
  const clip = Object.freeze({ kind, ...spec });
  return Object.freeze({ fit: 'clip', clip, clipField: CLIP_FIELDS[kind](clip), label, kind: 'tile', group: 'fill', relief: 'raised', profile: 'rounded',
    profiles: Object.freeze(['rounded']), depthIn, source: 'stone-fills sheet (Fred 2026-12-31)', iconCells: 28,
    field: clipCellField({ id, iconIn, iconCurve }), minIn: FILL_NO_MIN });
};

/**
 * THE LIBRARY. Per motif:
 *   label, source            the picker name; the reference it is drawn from (photos are never committed)
 *   kind                     'tile' (one square cell on a square piece) | 'strip' (cells repeated along a long piece)
 *   group                    'bold' | 'medium' | 'fine' | 'strip' -- how it carves (NOTES.md ranking)
 *   fit                      how it takes a piece that is NOT a plain rectangle (a curved band's piece, a slanted or arched
 *                            frame's stone): an ORNAMENT_FITS key. A rectangle lays every fit's cells straight over the piece
 *                            (the phase 1 rule, pinned) -- except 'outline', which always follows the piece's own edges
 *   border                   a cell rim's width (share of the cell) when the motif has one (BORDER_W)
 *   cellAspect               a cell's length / the piece's short side (default 1)
 *   depthIn                  the ground depth below the face (default ORNAMENT_DEPTH_IN)
 *   relief, profile          the motif's DEFAULT style (a user override replaces it, absent = this)
 *   profiles                 the profiles it allows (absent = both); an override it does not allow lays its default
 *   minIn                    the MEASURED minimum piece size (in, the short side) per relief + profile: the smallest size at
 *                            which under 1% of the carved area is left standing more than the 1/16 in ball's own corner
 *                            radius, at that size and every bigger one swept (ornament-mock-evidence/scripts/analyze.mjs's tool closing, swept
 *                            0.25 - 2.5 in on 2026-12-28; 0.25 = clean at the smallest size swept). null = no size note
 *                            (a profile the motif does not allow, or no minimum declared: the wall photo's tiles).
 *   field(x, y, c)           the heightfield, from the primitives above
 */
/** No minimum size: every slot null, so the size note never shows (the wall photo's tiles, Fred 2026-12-30). */
const PHOTO_NO_MIN = Object.freeze({ raised: Object.freeze({ rounded: null, beveled: null }), incised: Object.freeze({ rounded: null, beveled: null }) });
const M = (o) => Object.freeze({ ...o, minIn: Object.freeze({ raised: Object.freeze(o.minIn.raised), incised: Object.freeze(o.minIn.incised) }) });
export const ORNAMENT_MOTIFS = Object.freeze({
  // bold: carve clean on any corner the presets lay (rounded 0.25 - 0.875 in, beveled from 0.25 in)
  leaf_cross: M({ fit: 'fixed', label: 'Oak leaf cross', kind: 'tile', group: 'bold', relief: 'raised', profile: 'rounded', source: 'photo 1', field: leafCross,
    minIn: { raised: { rounded: 0.375, beveled: 0.25 }, incised: { rounded: 0.625, beveled: 0.3125 } } }),
  tudor_rose: M({ fit: 'fixed', label: 'Tudor rose', kind: 'tile', group: 'bold', relief: 'raised', profile: 'rounded', source: 'grid 8', field: tudorRose,
    minIn: { raised: { rounded: 0.25, beveled: 0.25 }, incised: { rounded: 0.25, beveled: 0.625 } } }),
  quatrefoil: M({ fit: 'fixed', border: BORDER_W.quatrefoil, label: 'Quatrefoil', kind: 'tile', group: 'bold', relief: 'raised', profile: 'rounded', source: 'grid 6', field: quatrefoil,
    minIn: { raised: { rounded: 0.625, beveled: 0.25 }, incised: { rounded: 0.5, beveled: 0.5 } } }),
  bold_rosette: M({ fit: 'fixed', border: BORDER_W.bold_rosette, label: 'Bold rosette', kind: 'tile', group: 'bold', relief: 'raised', profile: 'rounded', source: 'stock photo', field: boldRosette,
    minIn: { raised: { rounded: 0.875, beveled: 0.25 }, incised: { rounded: 0.25, beveled: 0.3125 } } }),
  // medium: 0.875 - 1 in rounded (beveled carves them smaller)
  rosette: M({ fit: 'fixed', label: 'Rosette', kind: 'tile', group: 'medium', relief: 'raised', profile: 'rounded', source: 'photo 1', field: rosette,
    minIn: { raised: { rounded: 0.875, beveled: 0.625 }, incised: { rounded: 1.25, beveled: 1 } } }),
  lozenge: M({ fit: 'warp', label: 'Lozenge strapwork', kind: 'tile', group: 'medium', relief: 'raised', profile: 'rounded', source: 'photo 2 tiles', field: lozenge,
    minIn: { raised: { rounded: 1, beveled: 0.25 }, incised: { rounded: 1.125, beveled: 0.875 } } }),
  // fine: Beveled only (rounded, the arm gaps fill below 2.5 in); a corner of it needs 1 in
  fleur_cross: M({ fit: 'fixed', border: BORDER_W.fleur_cross, label: 'Fleur cross', kind: 'tile', group: 'fine', relief: 'raised', profile: 'beveled', profiles: Object.freeze(['beveled']), depthIn: 0.125,
    source: 'tile photo / grid 1', field: fleurCross, minIn: { raised: { rounded: null, beveled: 1 }, incised: { rounded: null, beveled: 1.75 } } }),
  // strips (size = the strip's height)
  five_petal: M({ fit: 'follow', label: 'Five-petal flower', kind: 'strip', group: 'strip', relief: 'raised', profile: 'rounded', source: 'photo 1 borders', field: fivePetal,
    minIn: { raised: { rounded: 0.25, beveled: 0.25 }, incised: { rounded: 0.25, beveled: 0.375 } } }),
  bead: M({ fit: 'follow', label: 'Bead', kind: 'strip', group: 'strip', cellAspect: 0.9, relief: 'raised', profile: 'rounded', source: 'beading (Fred 2026-12-28)', field: bead,
    minIn: { raised: { rounded: 0.25, beveled: 0.25 }, incised: { rounded: 0.25, beveled: 0.25 } } }),
  bead_reel: M({ fit: 'follow', label: 'Bead-and-reel', kind: 'strip', group: 'strip', cellAspect: 1.1, relief: 'raised', profile: 'rounded', source: 'photo 2 moulding', field: beadReel,
    minIn: { raised: { rounded: 0.25, beveled: 0.25 }, incised: { rounded: 0.375, beveled: 0.3125 } } }),
  sawtooth: M({ fit: 'follow', label: 'Sawtooth', kind: 'strip', group: 'strip', cellAspect: 0.7, relief: 'raised', profile: 'rounded', source: 'corbel photo fringe', field: sawtooth,
    minIn: { raised: { rounded: 0.375, beveled: 0.25 }, incised: { rounded: 0.5, beveled: 0.25 } } }),
  egg_dart: M({ fit: 'follow', label: 'Egg-and-dart', kind: 'strip', group: 'strip', cellAspect: 0.85, relief: 'raised', profile: 'rounded', source: 'photo 2 moulding', field: eggDart,
    minIn: { raised: { rounded: 0.625, beveled: 0.25 }, incised: { rounded: 0.875, beveled: 0.25 } } }),
  // outline (Fred 2026-12-28, "some of the ornaments should actually adapt to the shape of the quoin"): a border that runs
  // inside EVERY edge of the piece, whatever its outline (a slanted, curved or arched stone)
  bead_border: M({ fit: 'outline', outline: BEAD_BORDER, label: 'Bead border', kind: 'tile', group: 'bold', relief: 'raised', profile: 'rounded',
    source: 'beading (Fred 2026-12-28)', field: outlineCellField(BEAD_BORDER), minIn: { raised: { rounded: 0.625, beveled: 0.25 }, incised: { rounded: 0.375, beveled: 0.375 } } }),
  // the wall photo of 2026-12-30 (Fred, "consider these for ornamental"; kept, all six). Each carves clean on a 1.25 in stone
  // at the Masonry max grid with the 1/16 in ball (tools/repro/ornament_photo_sheet.mjs: the ball misses 0%). No minimum
  // size (Fred 2026-12-30, "I have many bits, don't block this by size"): minIn null in every slot, so ornamentSizeNote gives
  // no size note. group 'medium' keeps them out of the Corners Generate draw (QUOIN_GENERATE.motif, the 'bold' ones)
  layered_daisy: M({ fit: 'fixed', label: 'Layered daisy', kind: 'tile', group: 'medium', relief: 'raised', profile: 'rounded', source: 'wall photo 2026-12-30', field: layeredDaisy,
    minIn: PHOTO_NO_MIN }),
  whirl_rosette: M({ fit: 'fixed', label: 'Whirl rosette', kind: 'tile', group: 'medium', relief: 'raised', profile: 'rounded', source: 'wall photo 2026-12-30', field: whirlRosette,
    minIn: PHOTO_NO_MIN }),
  four_scrolls: M({ fit: 'fixed', label: 'Four scrolls', kind: 'tile', group: 'medium', relief: 'raised', profile: 'rounded', source: 'wall photo 2026-12-30', field: fourScrolls,
    minIn: PHOTO_NO_MIN }),
  palmette: M({ fit: 'fixed', label: 'Palmette', kind: 'tile', group: 'medium', relief: 'raised', profile: 'rounded', source: 'wall photo 2026-12-30', field: palmette,
    minIn: PHOTO_NO_MIN }),
  four_flowers: M({ fit: 'fixed', label: 'Four flowers', kind: 'tile', group: 'medium', relief: 'raised', profile: 'rounded', source: 'wall photo 2026-12-30', field: fourFlowers,
    minIn: PHOTO_NO_MIN }),
  acanthus_rosette: M({ fit: 'fixed', label: 'Acanthus rosette', kind: 'tile', group: 'medium', relief: 'raised', profile: 'rounded', source: 'wall photo 2026-12-30', field: acanthusRosette,
    minIn: PHOTO_NO_MIN }),
  // stone-fills (Fred 2026-12-31, picked from .evidence/stone-fills/sheet.png): the FILLS -- each one periodic field
  // (stone-fills.js CLIP_FIELDS), clipped inside any piece at the shared Fill border, at the shared Fill scale (1 = the cell
  // below, the sheet's). No minimum size, no tool limit. group 'fill': the motif picker's Fills group
  fill_vermiculated: fill('fill_vermiculated', 'Vermiculated', 'vermiculated', { cellIn: 0.12 }, 0.05, 0.5),
  fill_diaper: fill('fill_diaper', 'Diaper', 'diaper', { cellIn: 0.14, frame: 'straight' }, 0.04, 0.6),
  fill_diaper_course: fill('fill_diaper_course', 'Diaper, follows the curve', 'diaper', { cellIn: 0.14, frame: 'course' }, 0.04, 0.6, true),
  fill_hex_star: fill('fill_hex_star', 'Hex + star', 'hexStar', { cellIn: 0.4 }, 0.0625, 0.9),
  fill_dots: fill('fill_dots', 'Punched dots', 'dots', { pitchIn: 0.1 }, 0.025, 0.5),
  fill_fish_scale: fill('fill_fish_scale', 'Fish-scale', 'fishScale', { cellIn: 0.16 }, 0.03, 0.6),
  fill_woven: fill('fill_woven', 'Woven strap', 'woven', { pitchIn: 0.17 }, 0.0825, 0.6),
  fill_hazarbaf_pinwheel: fill('fill_hazarbaf_pinwheel', 'Hazarbaf pinwheel', 'hazarbaf', { cellIn: 0.26, layout: 'pinwheel' }, 0.0625, 0.7),
  fill_hazarbaf_stars: fill('fill_hazarbaf_stars', 'Hazarbaf stars + studs', 'hazarbaf', { cellIn: 0.34, layout: 'stars' }, 0.0625, 0.8),
  fill_star_lattice: fill('fill_star_lattice', 'Star lattice', 'lattice', { tiling: '488', thetaDeg: 45, cellIn: 0.32, strapIn: 0.07 }, 0.0625, 0.8),
  fill_star_rosettes: fill('fill_star_rosettes', 'Star lattice + rosettes', 'lattice', { tiling: '488', thetaDeg: 45, cellIn: 0.7, strapIn: 0.075, rosettes: Object.freeze(['rosette', 'layered_daisy']) }, 0.0625, 0.9),
  fill_girih8: fill('fill_girih8', 'Girih 8-fold', 'lattice', { tiling: '488', thetaDeg: 67.5, cellIn: 0.42, strapIn: 0.0625, interlace: true }, 0.0825, 0.9),
  fill_girih12: fill('fill_girih12', 'Girih 12-fold', 'lattice', { tiling: '31212', thetaDeg: 65, cellIn: 0.6, strapIn: 0.0625 }, 0.0625, 1),
  fill_girih8_filled: fill('fill_girih8_filled', 'Girih 8, filled', 'lattice', { tiling: '488', thetaDeg: 67.5, cellIn: 0.8, strapIn: 0.09, double: true, filler: true }, 0.0625, 1),
  fill_arabesque: fill('fill_arabesque', 'Arabesque strapwork', 'arabesque', { cellIn: 0.55 }, 0.0625, 0.9),
  fill_floral: fill('fill_floral', 'Floral arabesque', 'floral', { cellIn: 0.4 }, 0.0625, 0.9),
  fill_vine: fill('fill_vine', 'Scrolling vine', 'vine', {}, 0.0625, 0.8),
  fill_fan: fill('fill_fan', 'Fan grooves', 'fanGrooves', { profile: 'rounded' }, 0.025, 0.8),
  fill_fan_v: fill('fill_fan_v', 'Fan grooves, V', 'fanGrooves', { profile: 'beveled' }, 0.025, 0.8),
  fill_reeding: fill('fill_reeding', 'Reeding', 'reeding', {}, 0.025, 0.8),
});
/** stone-fills: is motif `id` a fill (fit 'clip': the Fill scale and Fill border rows show for it)? */
export const isFillMotif = (id) => !!(ORNAMENT_MOTIFS[id] && ORNAMENT_MOTIFS[id].fit === 'clip');
/** The tile motifs (a square piece: a quoin's face, a band's square tile), in table order. */
export const ORNAMENT_TILE_IDS = Object.freeze(Object.keys(ORNAMENT_MOTIFS).filter((id) => ORNAMENT_MOTIFS[id].kind === 'tile'));

export const ornamentDepthOf = (id) => (ORNAMENT_MOTIFS[id] && ORNAMENT_MOTIFS[id].depthIn) || ORNAMENT_DEPTH_IN;
/** The profile a motif lays with: the user's override when the motif allows it, else the motif's own default. */
export function ornamentProfileOf(id, override) {
  const m = ORNAMENT_MOTIFS[id];
  if (!m) return 'rounded';
  const allowed = m.profiles || ORNAMENT_PROFILES;
  return override && allowed.includes(override) ? override : m.profile;
}
/** The relief a motif lays with: the user's override, else the motif's own default. */
export function ornamentReliefOf(id, override) {
  const m = ORNAMENT_MOTIFS[id];
  if (!m) return 'raised';
  return ORNAMENT_RELIEFS.includes(override) ? override : m.relief;
}

/** The motif's field (0..1) at a CELL point (x, y in [-0.5, 0.5]), for a piece whose short side is sizeIn. */
export function motifField(id, x, y, profile = 'rounded', sizeIn = 1, relief = 'raised') {
  const m = ORNAMENT_MOTIFS[id];
  if (!m) return 1;
  return clamp01(m.field(x, y, styleCtx(profile, relief, sizeIn, ornamentDepthOf(id))));
}
/** Inches from the face for field value f: raised = the ground depthIn below, the shapes at the face; incised = the shapes cut
 *  depthIn deep at their crest. Never above the face (<= 0). */
export const reliefHeightIn = (f, depthIn, relief) => (relief === 'incised' ? -depthIn * clamp01(f) : -depthIn * (1 - clamp01(f)));

/** A piece's ornament frame, cached per polygon: its long axis (u), short axis (v, pointing `up` when given), extents and
 *  the cell count along u. A square piece takes v = the side nearest `up`. */
const _frames = new WeakMap();
export function ornamentFrame(polygon, up, cellAspect = 1) {
  const upx = up ? up.x : 0, upy = up ? up.y : 0;
  const hit = _frames.get(polygon);
  if (hit && hit.cellAspect === cellAspect && hit.upx === upx && hit.upy === upy) return hit;
  // u = the piece's own edge most ACROSS `up` (a band piece's run-parallel side: the run's tangent; a quoin's top), else its
  // longest edge; v = u's normal, pointing `up` -- so a strip's cells always run along its course, however short the piece
  let best = -Infinity, ux = 1, uy = 0;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const dx = polygon[i].x - polygon[j].x, dy = polygon[i].y - polygon[j].y, L = Math.hypot(dx, dy);
    if (!(L > 1e-9)) continue;
    const score = up ? Math.abs((dx * -upy + dy * upx) / L) + 1e-3 * L : L;
    if (score > best) { best = score; ux = dx / L; uy = dy / L; }
  }
  let vx = -uy, vy = ux;
  const ext = (ax, ay) => { let lo = Infinity, hi = -Infinity; for (const p of polygon) { const t = p.x * ax + p.y * ay; lo = Math.min(lo, t); hi = Math.max(hi, t); } return [lo, hi]; };
  let u0, u1, v0, v1;
  if (up && vx * upx + vy * upy < 0) { vx = -vx; vy = -vy; }
  // board inches grow DOWN (the SVG): with v up, u runs to the right as seen (cross < 0), so a motif is never mirrored
  if (ux * vy - uy * vx > 0) { ux = -ux; uy = -uy; }
  [u0, u1] = ext(ux, uy); [v0, v1] = ext(vx, vy);
  const lenU = u1 - u0, lenV = v1 - v0;
  const n = Math.max(1, Math.round(lenU / (lenV * cellAspect)));
  const fr = { ux, uy, vx, vy, u0, v0, lenU, lenV, n, cw: lenU / n, cellAspect, upx, upy };
  _frames.set(polygon, fr);
  return fr;
}
/** A piece's size for its motif (in), as the measured minimums read it: a strip's height (across its course), a tile's
 *  short side (its cell). `up` = the piece's ornament up (absent: its longest edge is its length). */
/** A WHOLE cell: a piece carries its slot's ornament only when it is at least this share of one cell long (a tile: of its
 *  own height; a strip: of one cell). A run's piece cut short -- the closer beside a corner stone -- lays plain instead of
 *  a squashed motif (no slivers of ornament), as a run's corner pieces do. */
export const ORNAMENT_WHOLE_CELL = 0.75;
export function ornamentFits(polygon, id, up = null) {
  const m = ORNAMENT_MOTIFS[id];
  if (!m) return false;
  if (m.fit === 'clip') return true; // a fill clips to any piece (stone-fills: no whole cell to keep)
  const fr = ornamentFrame(polygon, up, m.cellAspect || 1);
  // a fixed tile on a piece the frame cuts (a mitre's corner off, a slant): the motif it would carve (ornamentSizeOf) is at
  // least that share of a whole cell, else the piece lays plain -- no shrunken motif in a cut-down tile
  if (m.fit === 'fixed' && !isRectPiece(polygon)) return ornamentSizeOf(polygon, id, up) >= ORNAMENT_WHOLE_CELL * fr.lenV;
  return fr.lenU >= ORNAMENT_WHOLE_CELL * fr.lenV * (m.cellAspect || 1);
}
export function ornamentSizeOf(polygon, id, up = null) {
  const m = ORNAMENT_MOTIFS[id];
  if (!m) return 0;
  const fr = ornamentFrame(polygon, up, m.cellAspect || 1);
  // off a rectangle (and an outline motif): the size its fit carves it at (ORNAMENT_FITS)
  if (m.fit === 'clip') return 2 * innerCircleOf(polygon).r; // a fill: the largest circle that fits (no note reads it: no minimum)
  if (m.fit === 'outline' || (!isRectPiece(polygon) && m.fit === 'fixed')) return (m.fit === 'fixed' ? 1.92 : 2) * innerCircleOf(polygon).r;
  if (!isRectPiece(polygon) && (m.fit === 'follow' || m.fit === 'warp')) { const sd = pieceSides(polygon, fr); if (sd) return sd.T; }
  return m.kind === 'strip' ? fr.lenV : Math.min(fr.cw, fr.lenV);
}

/**
 * THE HEIGHT RULE (the one mechanism): inches the ornament cuts DOWN from the piece's face at board point (x, y), <= 0.
 * `orn` = { id, up?, profile?, relief? } (the piece's ornament: profile / relief absent = the motif's defaults); `polygon` the
 * piece (or, on a quoin, its face panel). An unknown id cuts nothing (0).
 */
export function ornamentCutIn(orn, polygon, x, y) {
  const m = orn && ORNAMENT_MOTIFS[orn.id];
  if (!m) return 0;
  const profile = ornamentProfileOf(orn.id, orn.profile), relief = ornamentReliefOf(orn.id, orn.relief), depthIn = ornamentDepthOf(orn.id);
  const fr = ornamentFrame(polygon, orn.up || null, m.cellAspect || 1);
  // stone-fills: a fill on any piece (its own frame, clipped at the border; `scale` / `borderIn` / `run` ride on orn)
  if (m.fit === 'clip') return clipCutIn(m, polygon, fr, x, y, relief, depthIn, orn, orn.insetIn > 0 ? orn.insetIn : 0);
  // a piece's own shape (ORNAMENT_FITS): an outline motif always, any other fit only off a plain rectangle
  if (m.fit === 'outline' || !isRectPiece(polygon)) {
    const h = fitCutIn(m, polygon, fr, x, y, styleOf(profile, relief, depthIn), orn.insetIn > 0 ? orn.insetIn : 0);
    if (h !== null) return h;
  }
  // `insetIn` (a quoin's edge treatment): the motif's cell sits that far inside the piece's own extents
  const inset = orn.insetIn > 0 ? Math.min(orn.insetIn, 0.45 * Math.min(fr.lenU, fr.lenV)) : 0;
  const lenU = fr.lenU - 2 * inset, lenV = fr.lenV - 2 * inset, n = inset ? Math.max(1, Math.round(lenU / (lenV * (m.cellAspect || 1)))) : fr.n, cw = lenU / n;
  const u = x * fr.ux + y * fr.uy - fr.u0 - inset, v = x * fr.vx + y * fr.vy - fr.v0 - inset;
  if (u < 0 || u > lenU || v < 0 || v > lenV) return 0;
  const k = Math.min(n - 1, Math.max(0, Math.floor(u / cw)));
  const cx = (u - k * cw) / cw - 0.5, cy = v / lenV - 0.5; // a cell's own [-0.5, 0.5] (its aspect is the motif's)
  return reliefHeightIn(m.field(cx, cy, styleCtx(profile, relief, lenV, depthIn)), depthIn, relief);
}

const styleOf = (profile, relief, depthIn) => ({ profile, relief, depthIn });
/** The piece's four SIDES for follow / warp: its 4 sharpest corners split the outline into chains (a curved side = one
 *  chain); the two most across the frame's v are the outer (further along v) and the inner, the other two its ends (a = the
 *  start along u). L = the course length (the two long sides' mean), T = the thickness (area / L). Null below 4 corners. */
const _sides = new WeakMap();
const chainDist = (x, y, ch) => { let d = Infinity; for (let i = 0; i + 1 < ch.length; i++) d = Math.min(d, segDist(x, y, ch[i].x, ch[i].y, ch[i + 1].x, ch[i + 1].y)); return d; };
const chainLen = (ch) => { let L = 0; for (let i = 0; i + 1 < ch.length; i++) L += Math.hypot(ch[i + 1].x - ch[i].x, ch[i + 1].y - ch[i].y); return L; };
function pieceSides(P, fr) {
  const hit = _sides.get(P);
  if (hit && hit.fr === fr) return hit.sides;
  const Q = cleanOutline(P), n = Q.length;
  let sides = null;
  if (n >= 4) {
    const turn = Q.map((b, i) => { const a = Q[(i + n - 1) % n], c = Q[(i + 1) % n], d1x = b.x - a.x, d1y = b.y - a.y, d2x = c.x - b.x, d2y = c.y - b.y; return Math.abs(Math.atan2(d1x * d2y - d1y * d2x, d1x * d2x + d1y * d2y)); });
    const corners = turn.map((t, i) => [t, i]).sort((p, q) => q[0] - p[0] || p[1] - q[1]).slice(0, 4).map((p) => p[1]).sort((a, b) => a - b);
    const chains = corners.map((c, k) => { const e = corners[(k + 1) % 4], ch = []; for (let i = c; ; i = (i + 1) % n) { ch.push(Q[i]); if (i === e) break; } return ch; });
    const along = (ch) => { const a = ch[0], b = ch[ch.length - 1], L = Math.hypot(b.x - a.x, b.y - a.y) || 1; return Math.abs(((b.x - a.x) * fr.ux + (b.y - a.y) * fr.uy) / L); };
    const mean = (ch, ax, ay) => ch.reduce((t, p) => t + p.x * ax + p.y * ay, 0) / ch.length;
    const order = [0, 1, 2, 3].sort((a, b) => along(chains[b]) - along(chains[a]) || a - b);
    const [l1, l2, e1, e2] = order.map((i) => chains[i]);
    const up1 = mean(l1, fr.vx, fr.vy) > mean(l2, fr.vx, fr.vy), first1 = mean(e1, fr.ux, fr.uy) < mean(e2, fr.ux, fr.uy);
    const outer = up1 ? l1 : l2, inner = up1 ? l2 : l1, L = (chainLen(outer) + chainLen(inner)) / 2;
    sides = { outer, inner, a: first1 ? e1 : e2, b: first1 ? e2 : e1, L, T: Math.max(1e-6, areaOf(Q) / (L || 1)) };
  }
  _sides.set(P, { fr, sides });
  return sides;
}
/** The fit rules off a rectangle (and an outline motif's on any piece): inches from the face at (x, y), or null = lay the
 *  rectangle rule. `inset` = a quoin's edge treatment (the motif keeps that far inside the edge). */
function fitCutIn(m, P, fr, x, y, st, inset) {
  const { profile, relief, depthIn } = st;
  if (m.fit === 'outline') {
    const pole = innerCircleOf(P), S = 2 * Math.max(0, pole.r - inset);
    if (!(S > 0)) return 0;
    const c = styleCtx(profile, relief, S, depthIn);
    return reliefHeightIn(outlineField(m.outline, P, x, y, S, c), depthIn, relief);
  }
  if (m.fit === 'follow' || m.fit === 'warp') {
    const sd = pieceSides(P, fr);
    if (!sd) return null;
    const dO = chainDist(x, y, sd.outer), dI = chainDist(x, y, sd.inner), dA = chainDist(x, y, sd.a), dB = chainDist(x, y, sd.b);
    const t = dI / (dI + dO || 1), s = dA / (dA + dB || 1);
    if (m.fit === 'warp') return reliefHeightIn(m.field(s - 0.5, t - 0.5, styleCtx(profile, relief, sd.T, depthIn)), depthIn, relief);
    const n = Math.max(1, Math.round(sd.L / (sd.T * (m.cellAspect || 1)))), k = Math.min(n - 1, Math.floor(s * n));
    return reliefHeightIn(m.field(s * n - k - 0.5, t - 0.5, styleCtx(profile, relief, sd.T, depthIn)), depthIn, relief);
  }
  // fixed: a square cell on the deepest inside point, the motif's own circle (0.96 of it) inside the largest one that fits;
  // the piece around it is the ground (raised) or the face (incised) -- never stretched, never cut by the outline. A motif
  // with a rim (`border`) runs it along the piece's own edges, at its own width, instead of the cell's square.
  const pole = innerCircleOf(P), half = 0.96 * Math.max(0, pole.r - inset);
  if (!(half > 0)) return 0;
  const cell = 2 * half, c = styleCtx(profile, relief, cell, depthIn);
  const dEdge = m.border ? nearestEdgeIn(x, y, P) - inset : 0, rim = c.incised ? () => 0 : (cx, cy, bw) => c.flat(dEdge / cell - bw, 1);
  const cx = ((x - pole.x) * fr.ux + (y - pole.y) * fr.uy) / cell, cy = ((x - pole.x) * fr.vx + (y - pole.y) * fr.vy) / cell;
  if (Math.abs(cx) > 0.5 || Math.abs(cy) > 0.5) return reliefHeightIn(m.border ? rim(cx, cy, m.border) : 0, depthIn, relief);
  return reliefHeightIn(m.field(cx, cy, m.border ? { ...c, border: rim } : c), depthIn, relief);
}

/** DETECTION ONLY (never a clamp, AGENTS.md section 5): the note for a piece of `sizeIn` (its short side) carrying motif
 *  `id` under its measured minimum, or null. Says the fix when the other profile carves it ("try Beveled"). `what`: the
 *  piece's name in the note (a corner: "corner"). */
export function ornamentSizeNote(id, sizeIn, { profile, relief, what } = {}) {
  const m = ORNAMENT_MOTIFS[id];
  if (!m || !(sizeIn > 0)) return null;
  const p = ornamentProfileOf(id, profile), r = ornamentReliefOf(id, relief), need = m.minIn[r][p];
  if (need == null || sizeIn >= need - 1e-6) return null;
  const other = (m.profiles || ORNAMENT_PROFILES).find((q) => q !== p);
  const otherNeed = other ? m.minIn[r][other] : null;
  const label = ORNAMENT_AXIS_LABELS.profile[p].toLowerCase();
  const piece = what ? ` ${what}` : '';
  const tail = otherNeed != null && sizeIn >= otherNeed - 1e-6 ? `; try ${ORNAMENT_AXIS_LABELS.profile[other]}` : `; use bigger bricks`;
  return `${m.label} needs a ${need} in${piece} ${label}${m.profiles && m.profiles.length === 1 ? ' (its only profile)' : ''} (this one is ${sizeIn.toFixed(2)} in)${tail}.`;
}

/** The recommendation an ornament board shows (a note, never a forced change): the grid reproduces every motif at Masonry
 *  max, Masonry ultra halves the stair-step on the rounded forms' walls (NOTES.md finding 1). */
export const ORNAMENT_RESOLUTION_NOTE = 'Ornaments: Masonry ultra resolution carves the rounded forms smoothest.';

// ------------------------------------------------------------------------------------------------ the picker icons
/** The motif's picker icon, generated from its own field: a shaded relief (light from the top left) on `cells` x `cells`
 *  squares, each row's equal neighbours merged into one rect. A strip shows two cells. Deterministic (the declared icon data
 *  is laid from this: tests/brick-icons-fresh.test.js). */
const _icons = new Map(); // (deterministic: the same input = the same icon -- the picker re-renders on every pick)
export function ornamentIconSvg(id, px = 30, { profile, relief, cells: cellsAsked = null } = {}) {
  const m = ORNAMENT_MOTIFS[id];
  if (!m) return '';
  const cells = cellsAsked || m.iconCells || 24; // a fill's fine pattern reads on a finer grid (stone-fills: iconCells)
  const key = `${id}|${px}|${profile || ''}|${relief || ''}|${cells}`;
  if (!_icons.has(key)) _icons.set(key, ornamentIconSvgOf(m, id, px, profile, relief, cells));
  return _icons.get(key);
}
function ornamentIconSvgOf(m, id, px, profile, relief, cells) {
  const p = ornamentProfileOf(id, profile), r = ornamentReliefOf(id, relief), strip = m.kind === 'strip';
  const nx = strip ? cells : cells, ny = strip ? Math.round(cells / (2 * (m.cellAspect || 1))) : cells;
  const depth = ornamentDepthOf(id), sizeIn = 1;
  const H = (i, j) => { // board-free: cell coords straight from the grid
    const u = ((i + 0.5) / nx) * (strip ? 2 : 1), k = Math.min(strip ? 1 : 0, Math.floor(u));
    const x = strip ? u - k - 0.5 : u - 0.5, y = 0.5 - (j + 0.5) / ny;
    return reliefHeightIn(m.field(x, y, styleCtx(p, r, sizeIn, depth)), depth, r) / depth; // -1 .. 0
  };
  const h = [];
  for (let j = 0; j < ny; j++) { const row = []; for (let i = 0; i < nx; i++) row.push(H(i, j)); h.push(row); }
  const at = (i, j) => h[Math.min(ny - 1, Math.max(0, j))][Math.min(nx - 1, Math.max(0, i))];
  const LEVELS = ['#5f3424', '#7d4630', '#9c5a3e', '#b86d4c', '#cf8560', '#e09e78', '#eebb98'];
  let rects = '';
  for (let j = 0; j < ny; j++) {
    let run = -1, start = 0;
    for (let i = 0; i <= nx; i++) {
      let lvl = -1;
      if (i < nx) {
        // the HEIGHT reads first (the face light, the ground dark), a soft light from the top-left models the forms
        const gx = (at(i + 1, j) - at(i - 1, j)) * 0.5, gy = (at(i, j + 1) - at(i, j - 1)) * 0.5;
        const shade = 0.12 + 0.78 * (1 + at(i, j)) - 0.35 * (gx + gy);
        lvl = Math.max(0, Math.min(LEVELS.length - 1, Math.round(shade * (LEVELS.length - 1))));
      }
      if (lvl !== run) {
        if (run >= 0) rects += `<rect x="${start}" y="${j}" width="${i - start}" height="1" fill="${LEVELS[run]}"/>`;
        run = lvl; start = i;
      }
    }
  }
  const w = px, hgt = Math.round((px * ny) / nx);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hgt}" viewBox="0 0 ${nx} ${ny}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}
