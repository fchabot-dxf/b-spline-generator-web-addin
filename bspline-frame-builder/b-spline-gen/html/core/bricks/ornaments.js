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
  return { beveled, incised, form, flat, vee, border };
}

// ------------------------------------------------------------------------------------------------ the motifs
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
  let f = c.border(x, y, 0.055);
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
  let f = c.border(x, y, 0.065);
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
  let f = c.border(x, y, 0.04);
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

/**
 * THE LIBRARY. Per motif:
 *   label, source            the picker name; the reference it is drawn from (photos are never committed)
 *   kind                     'tile' (one square cell on a square piece) | 'strip' (cells repeated along a long piece)
 *   group                    'bold' | 'medium' | 'fine' | 'strip' -- how it carves (NOTES.md ranking)
 *   cellAspect               a cell's length / the piece's short side (default 1)
 *   depthIn                  the ground depth below the face (default ORNAMENT_DEPTH_IN)
 *   relief, profile          the motif's DEFAULT style (a user override replaces it, absent = this)
 *   profiles                 the profiles it allows (absent = both); an override it does not allow lays its default
 *   minIn                    the MEASURED minimum piece size (in, the short side) per relief + profile: the smallest size at
 *                            which under 1% of the carved area is left standing more than the 1/16 in ball's own corner
 *                            radius, at that size and every bigger one swept (ornament-mock-evidence/scripts/analyze.mjs's tool closing, swept
 *                            0.25 - 2.5 in on 2026-12-28; 0.25 = clean at the smallest size swept). null = never clean.
 *   field(x, y, c)           the heightfield, from the primitives above
 */
const M = (o) => Object.freeze({ ...o, minIn: Object.freeze({ raised: Object.freeze(o.minIn.raised), incised: Object.freeze(o.minIn.incised) }) });
export const ORNAMENT_MOTIFS = Object.freeze({
  // bold: carve clean on any corner the presets lay (rounded 0.25 - 0.875 in, beveled from 0.25 in)
  leaf_cross: M({ label: 'Oak leaf cross', kind: 'tile', group: 'bold', relief: 'raised', profile: 'rounded', source: 'photo 1', field: leafCross,
    minIn: { raised: { rounded: 0.375, beveled: 0.25 }, incised: { rounded: 0.625, beveled: 0.3125 } } }),
  tudor_rose: M({ label: 'Tudor rose', kind: 'tile', group: 'bold', relief: 'raised', profile: 'rounded', source: 'grid 8', field: tudorRose,
    minIn: { raised: { rounded: 0.25, beveled: 0.25 }, incised: { rounded: 0.25, beveled: 0.625 } } }),
  quatrefoil: M({ label: 'Quatrefoil', kind: 'tile', group: 'bold', relief: 'raised', profile: 'rounded', source: 'grid 6', field: quatrefoil,
    minIn: { raised: { rounded: 0.625, beveled: 0.25 }, incised: { rounded: 0.5, beveled: 0.5 } } }),
  bold_rosette: M({ label: 'Bold rosette', kind: 'tile', group: 'bold', relief: 'raised', profile: 'rounded', source: 'stock photo', field: boldRosette,
    minIn: { raised: { rounded: 0.875, beveled: 0.25 }, incised: { rounded: 0.25, beveled: 0.3125 } } }),
  // medium: 0.875 - 1 in rounded (beveled carves them smaller)
  rosette: M({ label: 'Rosette', kind: 'tile', group: 'medium', relief: 'raised', profile: 'rounded', source: 'photo 1', field: rosette,
    minIn: { raised: { rounded: 0.875, beveled: 0.625 }, incised: { rounded: 1.25, beveled: 1 } } }),
  lozenge: M({ label: 'Lozenge strapwork', kind: 'tile', group: 'medium', relief: 'raised', profile: 'rounded', source: 'photo 2 tiles', field: lozenge,
    minIn: { raised: { rounded: 1, beveled: 0.25 }, incised: { rounded: 1.125, beveled: 0.875 } } }),
  // fine: Beveled only (rounded, the arm gaps fill below 2.5 in); a corner of it needs 1 in
  fleur_cross: M({ label: 'Fleur cross', kind: 'tile', group: 'fine', relief: 'raised', profile: 'beveled', profiles: Object.freeze(['beveled']), depthIn: 0.125,
    source: 'tile photo / grid 1', field: fleurCross, minIn: { raised: { rounded: null, beveled: 1 }, incised: { rounded: null, beveled: 1.75 } } }),
  // strips (size = the strip's height)
  five_petal: M({ label: 'Five-petal flower', kind: 'strip', group: 'strip', relief: 'raised', profile: 'rounded', source: 'photo 1 borders', field: fivePetal,
    minIn: { raised: { rounded: 0.25, beveled: 0.25 }, incised: { rounded: 0.25, beveled: 0.375 } } }),
  bead: M({ label: 'Bead', kind: 'strip', group: 'strip', cellAspect: 0.9, relief: 'raised', profile: 'rounded', source: 'beading (Fred 2026-12-28)', field: bead,
    minIn: { raised: { rounded: 0.25, beveled: 0.25 }, incised: { rounded: 0.25, beveled: 0.25 } } }),
  bead_reel: M({ label: 'Bead-and-reel', kind: 'strip', group: 'strip', cellAspect: 1.1, relief: 'raised', profile: 'rounded', source: 'photo 2 moulding', field: beadReel,
    minIn: { raised: { rounded: 0.25, beveled: 0.25 }, incised: { rounded: 0.375, beveled: 0.3125 } } }),
  sawtooth: M({ label: 'Sawtooth', kind: 'strip', group: 'strip', cellAspect: 0.7, relief: 'raised', profile: 'rounded', source: 'corbel photo fringe', field: sawtooth,
    minIn: { raised: { rounded: 0.375, beveled: 0.25 }, incised: { rounded: 0.5, beveled: 0.25 } } }),
  egg_dart: M({ label: 'Egg-and-dart', kind: 'strip', group: 'strip', cellAspect: 0.85, relief: 'raised', profile: 'rounded', source: 'photo 2 moulding', field: eggDart,
    minIn: { raised: { rounded: 0.625, beveled: 0.25 }, incised: { rounded: 0.875, beveled: 0.25 } } }),
});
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
  const fr = ornamentFrame(polygon, up, m.cellAspect || 1);
  return fr.lenU >= ORNAMENT_WHOLE_CELL * fr.lenV * (m.cellAspect || 1);
}
export function ornamentSizeOf(polygon, id, up = null) {
  const m = ORNAMENT_MOTIFS[id];
  if (!m) return 0;
  const fr = ornamentFrame(polygon, up, m.cellAspect || 1);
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
  // `insetIn` (a quoin's edge treatment): the motif's cell sits that far inside the piece's own extents
  const inset = orn.insetIn > 0 ? Math.min(orn.insetIn, 0.45 * Math.min(fr.lenU, fr.lenV)) : 0;
  const lenU = fr.lenU - 2 * inset, lenV = fr.lenV - 2 * inset, n = inset ? Math.max(1, Math.round(lenU / (lenV * (m.cellAspect || 1)))) : fr.n, cw = lenU / n;
  const u = x * fr.ux + y * fr.uy - fr.u0 - inset, v = x * fr.vx + y * fr.vy - fr.v0 - inset;
  if (u < 0 || u > lenU || v < 0 || v > lenV) return 0;
  const k = Math.min(n - 1, Math.max(0, Math.floor(u / cw)));
  const cx = (u - k * cw) / cw - 0.5, cy = v / lenV - 0.5; // a cell's own [-0.5, 0.5] (its aspect is the motif's)
  return reliefHeightIn(m.field(cx, cy, styleCtx(profile, relief, lenV, depthIn)), depthIn, relief);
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
export function ornamentIconSvg(id, px = 30, { profile, relief, cells = 24 } = {}) {
  const m = ORNAMENT_MOTIFS[id];
  if (!m) return '';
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
