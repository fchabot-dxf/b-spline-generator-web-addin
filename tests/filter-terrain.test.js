/**
 * FILTER TERRAIN + SHAPE AMOUNT (Fred 2026-12-26: "the shape is independent from texture, but I want filters to have their
 * own matching terrain too ... I could raise or lower the shape panel one depending on how much of the texture terrain I
 * want"; 2026-12-28 "Filters yes finish it"). core/noise/filter-terrain.js is the ONE mechanism (declarations table +
 * withFilterTerrain), core/terrain.js calls it where it picks the filter and multiplies the coarse hills by P.shapeAmount.
 *
 * Pinned here:
 *   1. SAVED BOARDS (AGENTS.md rule 3): every filter that was in the app before builds the heights it built on origin/main
 *      541e5614 -- on the app's DEFAULT board, on a legacy-fit / zoomed / texture-mirrored board and on a Flat (no hills)
 *      board -- with the new fields absent AND with them written at their defaults. (tests/heightmap-golden.test.js pins
 *      the same on its own board.) No MIGRATIONS entry: no default changed and no preset lays differently.
 *   2. the declarations: every filter has a terrain; the landscape filters declare theirs, the rest are generic.
 *   3. the mechanism: the slider changes the heights, its ends are exact, a declared `detail` really is the filter with
 *      its landscape gone, the generic field is the same whatever grid is built.
 *   4. EMBEDDED DETAIL PINS: each declared `detail` is the filter's own fn with one term level. When a filter's fn is
 *      rewritten (Mars / Dunes v2: their detail is the filter's own body with `land` off, dunes.js / mars.js), its `detail` in core/noise/filter-terrain.js must be
 *      rewritten WITH it -- then re-pin HALF below (PRINT_FILTER_TERRAIN=1 prints the table).
 *   5. the sidebar: the Filter Terrain row is drawn from the declaration under Texture Strength; Shape Amount in TERRAIN SHAPE.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { generateHeightmap, terrainHeightAt } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { NoiseList, NoiseModes, getTweakDefaults } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { P, DEFAULT, SLIDER_PAIRS } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  FILTER_TERRAINS, GENERIC_TERRAIN, FILTER_TERRAIN_KEY, FILTER_TERRAIN_RANGE, filterTerrainOf, filterTerrainAmount, filterTerrainRow,
  withFilterTerrain,
} from '../bspline-frame-builder/b-spline-gen/html/core/noise/filter-terrain.js';
import { bindTweaksUI, renderTweaksPanel, resetAllTweaks } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import { SHAPE_FLAT_ROWS } from '../bspline-frame-builder/b-spline-gen/html/main/terrain-shape-flat.js';
import { attachNumberSteppers } from '../bspline-frame-builder/b-spline-gen/html/main/stepper-steps.js';
import { EASY_TIER } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { PerlinNoise } from '../bspline-frame-builder/b-spline-gen/html/core/noise.js';

const NX = 71, NZ = 91;
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
// the three boards of the saved-board pins: [the app's DEFAULT, legacy fit + zoom + pan + texture Mirror Y + strength + coverage, Flat (no hills)]
const BOARDS = [
  {},
  { terrainFit: 'legacy', symmetry: 'none', textureSymmetry: 'y', shapeFlat: false, mapZoom: 1.6, seedOffsetX: 0.2, textureStrength: 1.4, detailDensity: 0.7 },
  { shapeFlat: true, surfaceHeightIn: 0.3 },
];
const board = (id, extra = {}, tweaks) => ({ ...DEFAULT, nx: NX, nz: NZ, noiseType: id, ...extra, ...(tweaks ? { filterTweaks: { [id]: tweaks } } : {}) });
const heights = (id, extra, tweaks) => generateHeightmap(board(id, extra, tweaks)).heights;
const ft = (v) => ({ [FILTER_TERRAIN_KEY]: v });

// measured on origin/main 541e5614 (before core/noise/filter-terrain.js existed): sha of generateHeightmap's heights on BOARDS
const MAIN_541E5614 = {
  simplex: ['db410d9a634cfc11', '96e7f6d60a6d93bb', 'b63d2efe29f378c0'],
  sculptural: ['03d2f756321c2110', 'd5252277ba594534', '4b53e909444a92c1'],
  artifact: ['9cc51bcef2cde860', '4eaedff33a1a81fa', '0fbedc426175521d'],
  stone: ['f890475a9f454161', 'a2273304da1e2cfe', '48a172d8ec4d7d3d'],
  faceted: ['5df084eba74aaa7d', '9b62efb6899df1b0', '124434c756315b1c'], // v2 (the filters rework, as Mars / Dunes below)
  sandstone: ['53753f41bf714b6e', '657f2f7ce629fa50', 'f0259592dd4a072e'],
  eroded: ['fb3378741323773e', '7176cb72b7e6f48c', '692dca422b277345'],
  magma: ['ecced39260437641', '1830986ce2b86255', 'c07ebaee140a9e17'],
  reef: ['7b4c54f81748dddb', 'a5ddfd254519ed11', '83eb1a73d687d562'],
  glacier: ['5e08f9c223be12e7', 'd146ed09569a5b43', '19618a29a1fc8758'],
  // Mars / Dunes (and Faceted / Mycelium above): REPLACED by the filters rework (v2, owner override 2026-12-26: no old-look
  // pin) -- their heights here are origin/filters-rework afb2b6b0's own on these boards (measured there, the same after
  // the merge; tests/noise-rework-pins.test.js pins v2 too)
  mars: ['05ce082d4446cf35', '1df26f987891002d', '83c9ba37a47f271e'],
  moon: ['616a24fc2d4ec0fd', '4198d942c2ca6565', '7e9b4e9bc3230831'],
  venus: ['a057b22d514ef0d9', 'e28ff76512900f9e', 'e9aa13d2decfce1c'],
  mycelium: ['d00d29f3d528e8e7', '1c3294d2a5671c9d', '3fbaac9345ecafc6'], // v2 (the filters rework)
  dunes: ['92a2b3ca2bb54f8e', 'f58dc54977afb8e0', '2460928bcdd5ad38'],
};
// the filters that came with Filter Terrain or after it: their DEFAULT heights were never anything else
const NEW_FILTERS = ['ridges', 'scales', 'wornRock', 'crackedRock', 'honeycombRock', 'microscopic'];

describe('saved boards: every existing filter builds the heights it built on origin/main', () => {
  it('the table covers every filter in the app that is not new', () => {
    expect(NoiseList.map((m) => m.id).filter((id) => !NEW_FILTERS.includes(id)).sort()).toEqual(Object.keys(MAIN_541E5614).sort());
  });
  it('fields absent (a board saved before): 3 boards x every filter', () => {
    const got = Object.fromEntries(Object.keys(MAIN_541E5614).map((id) => [id, BOARDS.map((b) => sha(heights(id, b)))]));
    expect(got).toEqual(MAIN_541E5614);
  });
  it('fields written at their defaults (Shape Amount 1, the filter\'s declared Filter Terrain): the same heights', () => {
    expect(DEFAULT.shapeAmount).toBe(1);
    const got = Object.fromEntries(Object.keys(MAIN_541E5614).map((id) => [id,
      BOARDS.map((b) => sha(heights(id, { ...b, shapeAmount: 1 }, { ...getTweakDefaults(id), ...ft(filterTerrainOf(id).default) })))]));
    expect(got).toEqual(MAIN_541E5614);
  });
});

describe('the declarations: every filter has a terrain', () => {
  const OWN = ['dunes', 'eroded', 'mars', 'moon', 'ridges', 'scales'];
  it('the landscape filters declare their own (default 1); every other filter is generic (default 0)', () => {
    expect(Object.keys(FILTER_TERRAINS).sort()).toEqual(OWN);
    for (const { id } of NoiseList) {
      const d = filterTerrainOf(id);
      if (OWN.includes(id)) {
        expect(d.kind, id).toBe('own');
        expect(d.default, id).toBe(1);
        expect(typeof (d.detail || d.land), id).toBe('function');
        expect(!!d.detail !== !!d.land, id).toBe(true); // embedded (detail) or crafted (land), never both
      } else expect(d, id).toBe(GENERIC_TERRAIN);
    }
    expect(GENERIC_TERRAIN).toEqual({ kind: 'generic', default: 0 });
    for (const id of Object.keys(FILTER_TERRAINS)) expect(NoiseModes[id], `${id} is a filter of the app`).toBeDefined();
  });
  it('filterTerrainRow: a slider row in the Edit Filter schema shape, at the declared default, 0..1', () => {
    for (const { id } of NoiseList) {
      const r = filterTerrainRow(id);
      expect(r).toMatchObject({ key: 'filterTerrain', label: 'Filter Terrain', default: filterTerrainOf(id).default, min: 0, max: 1, step: 0.05, tier: 'easy' });
      expect(typeof r.desc).toBe('string');
    }
    expect(FILTER_TERRAIN_RANGE).toEqual({ min: 0, max: 1, step: 0.05 });
    // no filter's own tweak may take the key
    for (const { id } of NoiseList) expect(Object.keys(getTweakDefaults(id)), id).not.toContain(FILTER_TERRAIN_KEY);
  });
  it('filterTerrainAmount: the tweak when it is a number, else the declared default', () => {
    expect(filterTerrainAmount('moon', {})).toBe(1);
    expect(filterTerrainAmount('moon', undefined)).toBe(1);
    expect(filterTerrainAmount('stone', {})).toBe(0);
    expect(filterTerrainAmount('stone', ft(0.35))).toBe(0.35);
    expect(filterTerrainAmount('moon', ft(0))).toBe(0);
  });
});

describe('the mechanism (withFilterTerrain)', () => {
  const refs = (seed = 42) => ({ noiseFine: new PerlinNoise(seed), noiseWarp: new PerlinNoise(seed ^ 0x9e3779b9), noiseCoarse: new PerlinNoise(seed ^ 0x5f3759df), rawU: 0, rawV: 0 });
  it('at the amount that needs no terrain work it hands back the filter\'s OWN fn (embedded 1, generic 0)', () => {
    for (const { id } of NoiseList) {
      const fn = NoiseModes[id], d = filterTerrainOf(id);
      if (d.land) continue; // crafted: its default adds the land
      expect(withFilterTerrain(fn, id, {}), id).toBe(fn);
      expect(withFilterTerrain(fn, id, ft(d.default)), id).toBe(fn);
      expect(withFilterTerrain(fn, id, ft(0.5)), id).not.toBe(fn);
    }
    expect(withFilterTerrain(NoiseModes.moon, 'moon', ft(0))).toBe(FILTER_TERRAINS.moon.detail);
    // crafted (Reptile Scales' fold rolls): 0 = the filter alone; its default adds the land
    expect(withFilterTerrain(NoiseModes.scales, 'scales', ft(0))).toBe(NoiseModes.scales);
    expect(withFilterTerrain(NoiseModes.scales, 'scales', {})).not.toBe(NoiseModes.scales);
  });
  it('embedded, between the ends: fine = detail + amount x (fn - detail)', () => {
    const params = { ...DEFAULT, tweaks: {} }, r = refs();
    for (const id of ['eroded', 'dunes', 'moon', 'mars']) {
      const fn = NoiseModes[id], detail = FILTER_TERRAINS[id].detail, half = withFilterTerrain(fn, id, ft(0.25));
      for (const [su, sv] of [[0.21, 0.37], [0.5, 0.5], [0.83, 0.12], [0.07, 0.91]]) {
        const d = detail(su, sv, 7 / 9, params, r);
        expect(half(su, sv, 7 / 9, params, r), id).toBe(d + 0.25 * (fn(su, sv, 7 / 9, params, r) - d));
      }
    }
  });
  it('a declared detail is the filter with its LANDSCAPE gone: the texture view\'s broad relief drops, its fine relief stays', () => {
    // Flat (no hills) heights: the filter alone. Broad relief = the spread of the 9 x 9 block means; fine relief = the
    // mean spread inside a block. Without its landscape a filter keeps most of its fine relief and loses its broad one.
    const spread = (h) => {
      const B = 9, bw = Math.floor(NX / B), bh = Math.floor(NZ / B), means = [];
      let within = 0;
      for (let bj = 0; bj < B; bj++) for (let bi = 0; bi < B; bi++) {
        let s = 0, s2 = 0, n = 0;
        for (let j = bj * bh; j < (bj + 1) * bh; j++) for (let i = bi * bw; i < (bi + 1) * bw; i++) { const v = h[j * NX + i]; s += v; s2 += v * v; n++; }
        const m = s / n; means.push(m); within += Math.sqrt(Math.max(0, s2 / n - m * m));
      }
      const mm = means.reduce((a, b) => a + b, 0) / means.length;
      return { broad: Math.sqrt(means.reduce((a, b) => a + (b - mm) * (b - mm), 0) / means.length), fine: within / means.length };
    };
    const flat = { shapeFlat: true, surfaceHeightIn: 0, symmetry: 'none' };
    for (const id of ['eroded', 'dunes', 'ridges']) {
      const full = spread(heights(id, flat)), bare = spread(heights(id, flat, ft(0)));
      expect(bare.broad, `${id} broad relief`).toBeLessThan(full.broad * 0.5);
      expect(bare.fine, `${id} fine relief`).toBeGreaterThan(full.fine * 0.1);
    }
    // Moon: the basins go, the small craters and the knobbly ground stay (a different board, not a flat one)
    const moonFull = heights('moon', flat), moonBare = heights('moon', flat, ft(0));
    expect(sha(moonBare)).not.toBe(sha(moonFull));
    expect(spread(moonBare).fine).toBeGreaterThan(0.002);
  });
  it('generic: Filter Terrain adds broad landforms made from the texture, for every generic filter', () => {
    for (const { id } of NoiseList) {
      if (filterTerrainOf(id) !== GENERIC_TERRAIN) continue;
      const base = heights(id, { symmetry: 'none' }), full = heights(id, { symmetry: 'none' }, ft(1));
      let diff = 0;
      for (let k = 0; k < base.length; k++) diff = Math.max(diff, Math.abs(full[k] - base[k]));
      expect(diff, id).toBeGreaterThan(0.02 * DEFAULT.carveZ);
      for (const v of full) if (!Number.isFinite(v)) throw new Error(`${id}: a height is not a number`);
    }
  });
  it('generic: the landforms mirror with the texture and are the same field on any grid (the preview, the Send grid)', () => {
    const p = board('stone', { symmetry: 'x', smoothIntensity: 0 }, ft(1));
    const h = generateHeightmap(p).heights;
    let worst = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX >> 1; i++) worst = Math.max(worst, Math.abs(h[j * NX + i] - h[j * NX + NX - 1 - i]));
    expect(worst).toBeLessThan(1e-6);
    const at = terrainHeightAt({ ...p, nx: 23, nz: 31 }); // another grid's sampler: its own lattice
    for (const [i, j] of [[5, 7], [35, 45], [60, 80], [12, 66]]) expect(at(i / (NX - 1), j / (NZ - 1))).toBeCloseTo(h[j * NX + i], 6);
  });
});

describe('Shape Amount (P.shapeAmount): how much of the panel\'s hills', () => {
  it('0 = no hills: on a legacy-fit board, exactly the Flat (no hills) board at surface height 0', () => {
    const b = { terrainFit: 'legacy', smoothIntensity: 0 };
    for (const id of ['simplex', 'stone', 'dunes']) {
      expect(sha(heights(id, { ...b, shapeAmount: 0 })), id).toBe(sha(heights(id, { ...b, shapeFlat: true, surfaceHeightIn: 0 })));
    }
  });
  it('lowers the hills in step: the board\'s relief at 0.5 sits between 0 and 1', () => {
    const b = { terrainFit: 'legacy', smoothIntensity: 0 };
    const top = (h) => h.reduce((a, v) => Math.max(a, v), 0);
    const t0 = top(heights('simplex', { ...b, shapeAmount: 0 })), t5 = top(heights('simplex', { ...b, shapeAmount: 0.5 })), t1 = top(heights('simplex', b));
    expect(t5).toBeGreaterThan(t0 + 0.05);
    expect(t1).toBeGreaterThan(t5 + 0.05);
  });
  it('is a bound TERRAIN SHAPE slider: DEFAULT 1, its slider pair, greyed with the other hills rows on a Flat board, easy tier', () => {
    expect(SLIDER_PAIRS.shapeAmount).toBe('shapeAmountSlider');
    expect(SHAPE_FLAT_ROWS.find((r) => r.row === 'shapeAmount')).toMatchObject({ greysWhen: true, params: ['shapeAmount'] });
    expect(EASY_TIER.shapeAmount).toBe('easy');
  });
});

// each declared `detail` at Filter Terrain 0.5 on the DEFAULT board (see the header, point 4)
const HALF = {
  eroded: '378c0e585ac8cd47', dunes: '21886b8330b91d51', moon: '7c4bb0ca4efc3556', mars: '2dd03a95a7f2fa1a', ridges: '2d7d2ddd16f9df75', // dunes / mars: v2's detail (re-pinned 2026-12-28)
};
describe('embedded detail pins (re-pin when a filter\'s fn and its detail are rewritten together)', () => {
  it('Filter Terrain 0.5 on the DEFAULT board', () => {
    const got = Object.fromEntries(Object.keys(HALF).map((id) => [id, sha(heights(id, {}, ft(0.5)))]));
    if (process.env.PRINT_FILTER_TERRAIN) console.log('HALF=' + JSON.stringify(got));
    expect(got).toEqual(HALF);
  });
});

describe('the sidebar rows', () => {
  const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
  const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  const $ = (id) => document.getElementById(id);
  let changes;
  beforeEach(() => {
    document.body.innerHTML = BODY;
    P.filterTweaks = {};
    changes = 0;
    bindTweaksUI({ panelEl: $('filterTweaksPanel'), bodyEl: $('filterTweaksBody'), resetBtnEl: $('filterTweaksReset'), terrainEl: $('filterTerrainBody'), attachSteppers: (root) => attachNumberSteppers(document, root),
      getActiveFilterId: () => P.noiseType, onChange: () => { changes++; } });
  });
  const follows = (a, b) => !!(a.compareDocumentPosition(b) & 4); // b comes after a in the document

  it('Filter Terrain sits in TERRAIN TEXTURE between Texture Strength and Relief; Shape Amount in TERRAIN SHAPE before Region Scale', () => {
    const slot = $('filterTerrainBody');
    expect(slot.closest('.panel-filter')).not.toBeNull();
    expect(slot.closest('#filterTweaksPanel')).toBeNull(); // not inside the collapsed Edit Filter fold
    expect(follows($('textureStrength'), slot)).toBe(true);
    expect(follows(slot, $('textureReliefGroup'))).toBe(true);
    const amount = $('shapeAmount');
    expect(amount.closest('.panel-skeleton')).not.toBeNull();
    expect(amount.closest('[data-shape-flat-row="shapeAmount"]')).not.toBeNull();
    expect($('shapeAmountSlider').max).toBe('1');
    expect(follows(amount, $('macroScale'))).toBe(true);
    expect(follows($('surfaceHeightIn'), amount)).toBe(true);
  });
  it('the row is drawn from the filter\'s declaration: Moon starts at 1, Stone at 0; one row, the Edit Filter\'s own row markup', () => {
    for (const [id, def] of [['moon', '1'], ['stone', '0']]) {
      renderTweaksPanel(id);
      const rows = $('filterTerrainBody').querySelectorAll('.tweak-row');
      expect(rows.length, id).toBe(1);
      expect(rows[0].dataset.tweakKey).toBe('filterTerrain');
      expect(rows[0].dataset.tier).toBe('easy');
      expect(rows[0].querySelector('span').textContent).toBe('Filter Terrain');
      expect(rows[0].querySelector('input[type="range"]').value, id).toBe(def);
      expect(rows[0].querySelector('input[type="number"]').value, id).toBe(def);
      expect(rows[0].querySelector('.cad-slider-row > .cad-slider')).not.toBeNull();
      // the filter's own Edit Filter rows do not repeat it
      expect($('filterTweaksBody').querySelector('[data-tweak-key="filterTerrain"]'), id).toBeNull();
    }
  });
  it('a drag writes the filter\'s own amount (P.filterTweaks[id].filterTerrain) and asks for one rebuild; Reset all puts it back', () => {
    P.noiseType = 'stone';
    renderTweaksPanel('stone');
    const range = $('filterTerrainBody').querySelector('input[type="range"]');
    range.value = '0.6';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    expect(P.filterTweaks.stone.filterTerrain).toBe(0.6);
    expect(changes).toBe(1);
    expect($('filterTerrainBody').querySelector('input[type="number"]').value).toBe('0.6');
    expect($('filterTerrainBody').querySelector('.tweak-row').classList.contains('tweak-modified')).toBe(true);
    expect(P.filterTweaks.moon).toBeUndefined(); // the amount is the filter's own
    // the app's own - / + around the number box, as on Texture Strength beside it -- also after a filter pick redraws the row
    const stepper = () => $('filterTerrainBody').querySelector('.cad-stepper');
    expect([...stepper().children].map((e) => e.tagName + (e.textContent || ''))).toEqual(['BUTTON\u2212', 'INPUT', 'BUTTON+']);
    // (not bubbling: happy-dom activates the row's <label> for a click on a button inside it, a browser does not --
    // the real tap is checked in Chrome by tools/repro/filter_terrain_shots.mjs)
    stepper().querySelector('button:last-child').dispatchEvent(new MouseEvent('click'));
    expect(P.filterTweaks.stone.filterTerrain).toBeCloseTo(0.65, 9);
    renderTweaksPanel('moon');
    expect(stepper().querySelectorAll('button').length).toBe(2);
    expect($('filterTweaksBody').querySelectorAll('.cad-stepper').length).toBeGreaterThan(0);
    for (const s of $('filterTweaksBody').querySelectorAll('.cad-stepper')) expect(s.querySelectorAll('button').length).toBe(2);
    // the row's own reset: back to the declared default, the override gone
    renderTweaksPanel('stone');
    $('filterTerrainBody').querySelector('.tweak-reset').click();
    expect(P.filterTweaks.stone).toBeUndefined();
    expect($('filterTerrainBody').querySelector('input[type="number"]').value).toBe('0');
    $('filterTerrainBody').querySelector('input[type="range"]').value = '0.6';
    $('filterTerrainBody').querySelector('input[type="range"]').dispatchEvent(new Event('input', { bubbles: true }));
    resetAllTweaks('stone');
    renderTweaksPanel('stone');
    expect(P.filterTweaks.stone).toBeUndefined();
    expect($('filterTerrainBody').querySelector('input[type="range"]').value).toBe('0');
  });
});
