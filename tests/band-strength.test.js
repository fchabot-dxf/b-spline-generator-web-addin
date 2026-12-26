/**
 * Fred 2026-12-26: Flat Border > Strength (P.bandStrength, 0..1, absent = 1). The band's weight is scaled once, in
 * core/terrain.js: effective weight = weight * strength. 1 / absent = the old heights bit for bit (MIGRATIONS 'band-strength-full').
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { DEFAULT, SLIDER_PAIRS } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameCutProfile } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { bandWeightGrid } from '../bspline-frame-builder/b-spline-gen/html/core/flatten-band.js';
import { BAND_ROWS } from '../bspline-frame-builder/b-spline-gen/html/main/flatten-band-ui.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const fnv = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
const W = 7, H = 9;
const HOURGLASS = frameCutProfile(FRAME_DEFS, normalizeFrameRecord({ templateId: 'template_1' }), { widthIn: W, heightIn: H }).primitives;
const BASE = { widthIn: W, heightIn: H, carveZ: 1.5, seed: 42, scale: 3.7, macroScale: 0.65, mapZoom: 1, seedOffsetX: 0.03, seedOffsetY: -0.02, symmetry: 'none', noiseType: 'simplex', smoothIntensity: 0, nx: 57, nz: 73 };
const BAND = { bandEnabled: true, bandAppliesTo: 'both', bandWidthIn: 0.5, bandInnerFeatherIn: 1, bandOuterFeatherIn: 0.25, bandHeightIn: 0.3, bandOutline: HOURGLASS };
const gen = (o) => generateHeightmap({ ...DEFAULT, ...BASE, ...o }).heights;
const { bandStrength: _drop, ...DEFAULT_NO_STRENGTH } = DEFAULT; // a board saved before the key (absent)
const genOld = (o) => generateHeightmap({ ...DEFAULT_NO_STRENGTH, ...BASE, ...o }).heights;

describe('Flat Border strength in the heightmap', () => {
  const w = bandWeightGrid({ ...DEFAULT, ...BASE, ...BAND }, BASE.nx, BASE.nz);
  const off = gen({});
  const inBand = [];
  for (let k = 0; k < w.length; k++) if (w[k] > 0) inBand.push(k);
  it('the points to test exist', () => { expect(inBand.length).toBeGreaterThan(500); });
  it('Strength 0 = band off, at every point', () => {
    expect(fnv(gen({ ...BAND, bandStrength: 0 }))).toBe(fnv(off));
  });
  it('Strength 0.5 (Shape only) is halfway between the terrain and the full flat, inside the band', () => {
    const full = gen({ ...BAND, bandAppliesTo: 'shape', bandStrength: 1 });
    const half = gen({ ...BAND, bandAppliesTo: 'shape', bandStrength: 0.5 });
    const none = gen({ bandAppliesTo: 'shape' });
    let n = 0;
    for (const k of inBand) {
      if (w[k] < 1 || full[k] === none[k]) continue;
      expect(half[k]).toBeCloseTo((full[k] + none[k]) / 2, 5); n++;
    }
    expect(n).toBeGreaterThan(100);
  });
  it('Strength 0.5 differs from 1 and from 0 (Both)', () => {
    const a = fnv(gen({ ...BAND, bandStrength: 0.5 }));
    expect(a).not.toBe(fnv(gen({ ...BAND, bandStrength: 1 })));
    expect(a).not.toBe(fnv(off));
  });
  it('respects Applies to: Texture only at 0.5 still leaves the shape untouched in the band', () => {
    const tex = gen({ ...BAND, bandAppliesTo: 'texture', bandStrength: 0.5 });
    const texFull = gen({ ...BAND, bandAppliesTo: 'texture', bandStrength: 1 });
    expect(fnv(tex)).not.toBe(fnv(texFull));
    expect(fnv(tex)).not.toBe(fnv(off));
  });
  it('a saved board (no bandStrength) and Strength 1 carve bit for bit as before: hash pin, band on', () => {
    const OLD_HASH = '10bc2d65';
    expect(fnv(genOld(BAND))).toBe(OLD_HASH);
    expect(fnv(gen({ ...BAND, bandStrength: 1 }))).toBe(OLD_HASH);
  });
});

describe('Flat Border strength: state, migration, panel', () => {
  it('declared: default 1, a slider pair, a no-op MIGRATIONS entry that fires only when absent', () => {
    expect(DEFAULT.bandStrength).toBe(1);
    expect(SLIDER_PAIRS.bandStrength).toBe('bandStrengthSlider');
    const m = MIGRATIONS.filter((x) => x.id === 'band-strength-full');
    expect(m).toHaveLength(1);
    expect(m[0].when({})).toBe(true);
    expect(m[0].when({ bandStrength: 0.4 })).toBe(false);
    const p = {}; m[0].apply(p); expect(p).toEqual({});
  });
  it('the row sits inside the greyed-when-off settings block, with a slider + number pair', () => {
    const block = HTML.slice(HTML.indexOf('data-band-row="settings"'));
    const end = block.indexOf('STL-RELIEF');
    const body = block.slice(0, end);
    expect(body).toContain('id="bandStrengthSlider"');
    expect(body).toContain('id="bandStrength"');
    expect(BAND_ROWS.find((r) => r.row === 'settings').whenOff).toBe('grey');
  });
});
