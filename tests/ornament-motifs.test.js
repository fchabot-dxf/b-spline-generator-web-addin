/**
 * Ornamental tiles phase 1 (Fred 2026-12-28, "Build: frame + corners first"; ornament-mock-evidence/NOTES.md): the declared
 * motif library core/bricks/ornaments.js. Real fields on real piece shapes: every motif's cut stays at or under the face
 * (never above it: the Max Height clamp never eats it), the declared profile defaults (fine = Beveled; Fleur cross Beveled
 * only), the measured minimum sizes and the note under them (DETECTION ONLY, never a clamp), the Bead strip (Fred: "A bead?").
 */
import { describe, it, expect } from 'vitest';
import {
  ORNAMENT_MOTIFS, ORNAMENT_TILE_IDS, ornamentCutIn, ornamentProfileOf, ornamentReliefOf, ornamentSizeNote, ornamentDepthOf,
  ornamentIconSvg, ornamentFrame,
} from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornaments.js';

// the stone fills (Fred 2026-12-31, core/bricks/stone-fills.js): one tile each, fit 'clip', after the wall photo's tiles
const STONE_FILLS = ['fill_vermiculated', 'fill_diaper', 'fill_diaper_course', 'fill_hex_star', 'fill_dots', 'fill_fish_scale', 'fill_woven', 'fill_hazarbaf_pinwheel', 'fill_hazarbaf_stars', 'fill_star_lattice', 'fill_star_rosettes', 'fill_girih8', 'fill_girih12', 'fill_girih8_filled', 'fill_arabesque', 'fill_floral', 'fill_vine', 'fill_fan', 'fill_fan_v', 'fill_reeding'];
const square = (x0, y0, s) => [{ x: x0, y: y0 }, { x: x0 + s, y: y0 }, { x: x0 + s, y: y0 + s }, { x: x0, y: y0 + s }];
const oblong = (x0, y0, w, h) => [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }];
/** every grid point of a piece: [min, max] of the motif's cut there, and how much of it is cut at all */
function cutRange(orn, poly, n = 41) {
  const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  let lo = Infinity, hi = -Infinity, cut = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = ornamentCutIn(orn, poly, x0 + ((i + 0.5) / n) * w, y0 + ((j + 0.5) / n) * h);
    lo = Math.min(lo, v); hi = Math.max(hi, v); if (v < -1e-4) cut++;
  }
  return { lo, hi, cutShare: cut / (n * n) };
}

describe('every motif cuts DOWN from the face, never above it', () => {
  for (const id of Object.keys(ORNAMENT_MOTIFS)) {
    const m = ORNAMENT_MOTIFS[id];
    // a tile on a 1 in square stone; a strip on a 3 x 0.5 in course piece
    const poly = m.kind === 'tile' ? square(2, 3, 1) : oblong(2, 3, 3, 0.5);
    for (const relief of ['raised', 'incised']) for (const profile of ['rounded', 'beveled']) {
      it(`${id} ${relief} ${profile}: 0 >= cut >= -depth, and it carves`, () => {
        const r = cutRange({ id, relief, profile, up: { x: 0, y: -1 } }, poly);
        expect(r.hi).toBeLessThanOrEqual(0);
        expect(r.lo).toBeGreaterThanOrEqual(-ornamentDepthOf(id) - 1e-9);
        expect(r.lo).toBeLessThan(-0.5 * ornamentDepthOf(id)); // a real relief, not a flat face
        expect(r.cutShare).toBeGreaterThan(0.05);
      });
    }
  }
  it('a point outside the piece is not cut (the neighbours and the joints are untouched)', () => {
    expect(ornamentCutIn({ id: 'bold_rosette' }, square(0, 0, 1), 1.3, 0.5)).toBe(0);
    expect(ornamentCutIn({ id: 'nope' }, square(0, 0, 1), 0.5, 0.5)).toBe(0);
  });
});

describe('the declared style defaults', () => {
  it('phase 1 set: bold, medium, strips and Fleur cross (with the Bead strip), plus the Bead border (the first outline motif), plus the wall photo\'s six tiles (2026-12-30), plus the stone fills (2026-12-31)', () => {
    expect(Object.keys(ORNAMENT_MOTIFS).sort()).toEqual(['acanthus_rosette', 'bead', 'bead_border', 'bead_reel', 'bold_rosette', 'egg_dart', 'five_petal', 'fleur_cross',
      'four_flowers', 'four_scrolls', 'layered_daisy', 'leaf_cross', 'lozenge', 'palmette', 'quatrefoil', 'rosette', 'sawtooth', 'tudor_rose', 'whirl_rosette',
      ...STONE_FILLS].sort());
    expect(ORNAMENT_TILE_IDS).toEqual(['leaf_cross', 'tudor_rose', 'quatrefoil', 'bold_rosette', 'rosette', 'lozenge', 'fleur_cross', 'bead_border',
      'layered_daisy', 'whirl_rosette', 'four_scrolls', 'palmette', 'four_flowers', 'acanthus_rosette', ...STONE_FILLS]);
  });
  it('fine motifs default to Beveled; Fleur cross is Beveled only (a Rounded override lays Beveled)', () => {
    for (const [id, m] of Object.entries(ORNAMENT_MOTIFS)) expect(ornamentProfileOf(id), id).toBe(m.group === 'fine' ? 'beveled' : 'rounded');
    expect(ornamentProfileOf('fleur_cross', 'rounded')).toBe('beveled');
    expect(ornamentProfileOf('bold_rosette', 'beveled')).toBe('beveled');
    expect(ornamentProfileOf('bold_rosette', 'nonsense')).toBe('rounded');
  });
  it('relief defaults Raised; an Incised override cuts the shapes in (the same field, the other sign)', () => {
    expect(ornamentReliefOf('quatrefoil')).toBe('raised');
    expect(ornamentReliefOf('quatrefoil', 'incised')).toBe('incised');
    const P = square(0, 0, 1);
    // the boss's centre: at the face raised, at the full depth incised
    expect(ornamentCutIn({ id: 'quatrefoil' }, P, 0.5, 0.5)).toBeCloseTo(0, 6);
    expect(ornamentCutIn({ id: 'quatrefoil', relief: 'incised' }, P, 0.5, 0.5)).toBeCloseTo(-ornamentDepthOf('quatrefoil'), 6);
  });
  it('the Beveled profile changes the cut (a faceted ridge, not a dome)', () => {
    const P = square(0, 0, 1);
    let diff = 0;
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
      const x = (i + 0.5) / 20, y = (j + 0.5) / 20;
      diff += Math.abs(ornamentCutIn({ id: 'bold_rosette', profile: 'beveled' }, P, x, y) - ornamentCutIn({ id: 'bold_rosette' }, P, x, y));
    }
    expect(diff / 400).toBeGreaterThan(0.002);
  });
  it('a strip repeats its cell along a long piece (cells = length / (height x cellAspect))', () => {
    const fr = ornamentFrame(oblong(0, 0, 3, 0.5), { x: 0, y: -1 }, ORNAMENT_MOTIFS.egg_dart.cellAspect);
    expect(fr.n).toBe(Math.round(3 / (0.5 * 0.85)));
    expect(fr.lenV).toBeCloseTo(0.5, 9);
  });
});

describe('minimum size: the note under it (DETECTION ONLY)', () => {
  it('Egg-and-dart under 0.625 in rounded: the note says so and offers Beveled', () => {
    const n = ornamentSizeNote('egg_dart', 0.5);
    expect(n).toMatch(/Egg-and-dart needs a 0\.625 in rounded/);
    expect(n).toMatch(/try Beveled/);
    expect(ornamentSizeNote('egg_dart', 0.5, { profile: 'beveled' })).toBe(null);
    expect(ornamentSizeNote('egg_dart', 0.625)).toBe(null);
  });
  it('Fleur cross: a corner under 1 in gets the note, its only profile', () => {
    const n = ornamentSizeNote('fleur_cross', 0.9, { what: 'corner' });
    expect(n).toMatch(/Fleur cross needs a 1 in corner beveled \(its only profile\)/);
    expect(n).toMatch(/bigger bricks/);
    expect(ornamentSizeNote('fleur_cross', 1, { what: 'corner' })).toBe(null);
  });
  it('the bold motifs carve clean at 1 in rounded (no note); the Bold rosette at 0.75 in rounded is over its measured 1%', () => {
    for (const id of ['leaf_cross', 'tudor_rose', 'quatrefoil', 'bold_rosette']) expect(ornamentSizeNote(id, 1), id).toBe(null);
    expect(ornamentSizeNote('bold_rosette', 0.75)).toMatch(/Bold rosette needs a 0\.875 in rounded.*try Beveled/);
    expect(ornamentSizeNote('bold_rosette', 0.75, { profile: 'beveled' })).toBe(null);
  });
  it('every motif declares a measured minimum for each allowed profile, both reliefs (the wall photo\'s tiles: none)', () => {
    for (const [id, m] of Object.entries(ORNAMENT_MOTIFS)) for (const r of ['raised', 'incised']) for (const p of m.profiles || ['rounded', 'beveled']) {
      // the wall photo's tiles declare no minimum (Fred 2026-12-30, "I have many bits, don't block this by size")
      // nor the stone fills (Fred 2026-12-31, "Oublie la limite de la mèche": no tool limit)
      if (m.source === 'wall photo 2026-12-30' || m.fit === 'clip') expect(m.minIn[r][p], `${id} ${r} ${p}`).toBe(null);
      else expect(m.minIn[r][p], `${id} ${r} ${p}`).toBeGreaterThan(0);
    }
  });
});

describe('the Bead strip (Fred 2026-12-28: "A bead?")', () => {
  it('a row of round beads: one per cell, each bead a dome at the face, the gap between two beads at the ground', () => {
    const P = oblong(0, 0, 2.7, 0.5), fr = ornamentFrame(P, { x: 0, y: -1 }, ORNAMENT_MOTIFS.bead.cellAspect);
    expect(fr.n).toBe(6);
    const mid = 0.25, cw = fr.cw;
    for (let k = 0; k < fr.n; k++) {
      expect(ornamentCutIn({ id: 'bead', up: { x: 0, y: -1 } }, P, (k + 0.5) * cw, mid)).toBeCloseTo(0, 6); // the bead's crown
      if (k > 0) expect(ornamentCutIn({ id: 'bead', up: { x: 0, y: -1 } }, P, k * cw, mid)).toBeCloseTo(-ornamentDepthOf('bead'), 6); // between two
    }
  });
});

describe('the picker icons are generated from the motif fields', () => {
  it('every motif has an icon; profile changes it; same input = same icon', () => {
    for (const id of Object.keys(ORNAMENT_MOTIFS)) {
      const a = ornamentIconSvg(id, 30);
      expect(a, id).toMatch(/^<svg /);
      expect(a.match(/<rect /g).length, id).toBeGreaterThan(40);
      expect(ornamentIconSvg(id, 30)).toBe(a);
    }
    expect(ornamentIconSvg('bold_rosette', 30, { profile: 'beveled' })).not.toBe(ornamentIconSvg('bold_rosette', 30));
  });
});
