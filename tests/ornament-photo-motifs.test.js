/**
 * Ornament blocks from the wall photo (Fred 2026-12-30, "consider these for ornamental"; PREVIEW until Fred picks): six tile
 * motifs drawn from the photo's square carved blocks, in the ONE motif table (core/bricks/ornaments.js ORNAMENT_MOTIFS).
 * Real cuts through the app's height rule (ornamentCutIn) on a 1.25 in square stone with the quoin's up: the centre stands at
 * the face and the ground sits the full depth down, the symmetry each design has (4-fold / the whirl's 7 blades and its turn
 * / the palmette's mirror and its up), the depth budget, and the Corners picker lists them while the Generate draw does not
 * move (a saved or seeded Generated corner draws the same).
 */
import { describe, it, expect } from 'vitest';
import { ORNAMENT_MOTIFS, ORNAMENT_TILE_IDS, ornamentCutIn, ornamentDepthOf, ornamentSizeNote, motifField, ornamentIconSvg } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornaments.js';
import { QUOIN_GENERATE, QUOIN_CUSTOM, quoinParamsOf, quoinRisks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { ornamentFamilyMotifs } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornament-families.js';

const S = 1.25, UP = { x: 0, y: -1 }; // a 1.25 in stone; board inches grow DOWN, the quoin's up is -y
const STONE = [{ x: 0, y: 0 }, { x: S, y: 0 }, { x: S, y: S }, { x: 0, y: S }];
/** the cut (in, <= 0) at a CELL point (x right, y up, in [-0.5, 0.5]) of the stone */
const cutAt = (id, x, y, style = {}) => ornamentCutIn({ id, up: UP, ...style }, STONE, (x + 0.5) * S, (0.5 - y) * S);
const PHOTO = ['layered_daisy', 'whirl_rosette', 'four_scrolls', 'palmette', 'four_flowers', 'acanthus_rosette'];
const grid = (n = 33) => { const out = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push([(i + 0.5) / n - 0.5, (j + 0.5) / n - 0.5]); return out; };

describe('the six wall-photo motifs are tiles of the one table', () => {
  it('declared from the photo, Raised + Rounded by default, a fixed tile (keeps its proportions)', () => {
    for (const id of PHOTO) {
      const m = ORNAMENT_MOTIFS[id];
      expect(m, id).toBeTruthy();
      expect([m.kind, m.fit, m.relief, m.profile, m.source], id).toEqual(['tile', 'fixed', 'raised', 'rounded', 'wall photo 2026-12-30']);
    }
  });
  it('the Ornaments\' stone pickers list them (after the phase 1 tiles), each with an icon from its own field', () => {
    // (ornament-families 2026-12-31: the Blocks / Curve stones lines replaced the Corners Custom motif row)
    for (const key of ['blocks', 'curve']) expect(ornamentFamilyMotifs(key).slice(8, 8 + PHOTO.length), key).toEqual(PHOTO); // (the stone fills follow them, 2026-12-31)
    expect(ORNAMENT_TILE_IDS.slice(0, 8)).toEqual(['leaf_cross', 'tudor_rose', 'quatrefoil', 'bold_rosette', 'rosette', 'lozenge', 'fleur_cross', 'bead_border']);
    for (const id of PHOTO) expect(ornamentIconSvg(id, 30), id).toMatch(/^<svg [^>]*><rect /);
  });
  it('the Generate draw picks no motif (ornament-families: the motif is the Ornaments\' Blocks pick, not a Corners value)', () => {
    expect(QUOIN_GENERATE).not.toHaveProperty('motif');
    expect(QUOIN_GENERATE.face).not.toContain('motif');
  });
});

describe('no size note (Fred 2026-12-30, "I have many bits, don\'t block this by size")', () => {
  it('a wall-photo motif on a small piece gives no size note, in any style, as a frame tile or a corner', () => {
    for (const id of PHOTO) for (const relief of ['raised', 'incised']) for (const profile of ['rounded', 'beveled']) {
      for (const sizeIn of [0.25, 0.5, 0.75]) {
        expect(ornamentSizeNote(id, sizeIn, { relief, profile }), `${id} ${relief} ${profile} ${sizeIn}`).toBe(null);
        expect(ornamentSizeNote(id, sizeIn, { relief, profile, what: 'corner' }), `${id} corner ${sizeIn}`).toBe(null);
      }
    }
    expect(ornamentSizeNote('bold_rosette', 0.5)).toMatch(/needs a/); // a measured motif still notes a small piece
  });
  it('a small motif corner (a 0.375 in stone) lists no motif risk in the Corners notes; a measured motif there still does', () => {
    // (the motif: the Ornaments' Blocks pick, in the risk context -- editor-brick-tool.js frameQuoinRiskCtx)
    const ctx = (motif) => ({ stackDepth: 0.75, joint: 0.03, motif }), corner = quoinParamsOf({ type: QUOIN_CUSTOM, size: 0.5, edge: 'square', stones: 0 });
    for (const id of PHOTO) expect(quoinRisks(corner, ctx(id)).filter((n) => /needs a/.test(n)), id).toEqual([]);
    expect(quoinRisks(corner, ctx('bold_rosette')).some((n) => /Bold rosette needs a/.test(n))).toBe(true);
  });
});

describe('real cuts on a 1.25 in stone', () => {
  for (const id of PHOTO) {
    it(`${id}: inside the depth budget in every style, a real relief, the ground at the full depth`, () => {
      const depth = ornamentDepthOf(id);
      for (const relief of ['raised', 'incised']) for (const profile of ['rounded', 'beveled']) {
        let lo = 0, hi = -Infinity, ground = 0;
        for (const [x, y] of grid()) {
          const v = cutAt(id, x, y, { relief, profile });
          lo = Math.min(lo, v); hi = Math.max(hi, v);
          if (v <= -depth + 1e-9) ground++;
        }
        const k = `${id} ${relief} ${profile}`;
        expect(hi, k).toBeLessThanOrEqual(0); // never above the face (the Max Height clamp never eats it)
        expect(lo, k).toBeGreaterThanOrEqual(-depth - 1e-9); // never below the declared ground
        expect(hi, k).toBeGreaterThan(-0.1 * depth); // the full relief: something at the face ...
        expect(lo, k).toBeLessThan(-0.9 * depth); // ... and something at the ground
        if (relief === 'raised') expect(ground / 33 ** 2, `${k} ground share`).toBeGreaterThan(0.08); // open ground round the shapes
      }
      // carves at a 1.25 in stone in its default style (no size note)
      expect(ornamentSizeNote(id, S), id).toBe(null);
    });
  }
  it('the centre stands at the face (a boss / ball / the palmette\'s central leaf), a corner of the stone near it is ground', () => {
    for (const id of ['layered_daisy', 'whirl_rosette', 'four_scrolls', 'four_flowers', 'acanthus_rosette']) {
      expect(cutAt(id, 0, 0), id).toBeCloseTo(0, 6);
      expect(cutAt(id, 0, 0, { relief: 'incised' }), id).toBeCloseTo(-ornamentDepthOf(id), 6);
      expect(cutAt(id, 0.47, 0.47 - 0.2), `${id} beside the corner`).toBeCloseTo(-ornamentDepthOf(id), 6);
    }
    expect(cutAt('palmette', 0.035, 0.05)).toBeGreaterThan(-0.4 * ornamentDepthOf('palmette')); // beside its midrib
  });
});

describe('each design keeps the symmetry it has', () => {
  const field = (id, x, y) => motifField(id, x, y, 'rounded', S);
  it('the daisy, the four scrolls, the four flowers and the acanthus rosette are 4-fold (a quarter turn lays the same)', () => {
    for (const id of ['layered_daisy', 'four_scrolls', 'four_flowers', 'acanthus_rosette']) {
      let lo = 1, hi = 0;
      for (const [x, y] of grid(21)) {
        expect(field(id, -y, x), `${id} (${x}, ${y})`).toBeCloseTo(field(id, x, y), 9);
        lo = Math.min(lo, field(id, x, y)); hi = Math.max(hi, field(id, x, y));
      }
      expect(hi - lo, `${id} is a relief, not a flat face`).toBeGreaterThan(0.9);
    }
  });
  it('the whirl turns: its blades repeat every seventh of a turn, a mirror does not lay the same', () => {
    let mirrored = 0;
    for (const [x, y] of grid(21)) {
      const r = Math.hypot(x, y);
      if (r < 0.1 || r > 0.36) continue;
      const a = Math.atan2(y, x) + (2 * Math.PI) / 7;
      expect(field('whirl_rosette', r * Math.cos(a), r * Math.sin(a))).toBeCloseTo(field('whirl_rosette', x, y), 6);
      mirrored = Math.max(mirrored, Math.abs(field('whirl_rosette', -x, y) - field('whirl_rosette', x, y)));
    }
    expect(mirrored).toBeGreaterThan(0.3);
  });
  it('the palmette is mirrored left-right and stands UP the stone: the volutes at the bottom, the leaf tips at the top', () => {
    for (const [x, y] of grid(21)) expect(field('palmette', -x, y), `(${x}, ${y})`).toBeCloseTo(field('palmette', x, y), 9);
    const d = ornamentDepthOf('palmette');
    for (const sx of [-1, 1]) {
      expect(cutAt('palmette', sx * 0.425, -0.25)).toBeGreaterThan(-0.3 * d); // a volute's roll, low on the stone
      expect(cutAt('palmette', sx * 0.425, 0.25)).toBeCloseTo(-d, 6); // the same spot mirrored up: open ground
    }
    // the quoin's up is the motif's up: on the board the volutes sit nearer the stone's bottom edge (larger y)
    expect(ornamentCutIn({ id: 'palmette', up: UP }, STONE, 0.925 * S, 0.75 * S)).toBeGreaterThan(-0.3 * d);
    expect(ornamentCutIn({ id: 'palmette', up: UP }, STONE, 0.925 * S, 0.25 * S)).toBeCloseTo(-d, 6);
  });
});
