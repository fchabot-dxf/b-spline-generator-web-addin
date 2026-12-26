/**
 * Fred 2026-12-25 ("Anatomical has easily flat spots" -> "Fix saved"): a 'fill' board's fit takes the terrain below zero
 * too (core/terrain.js terrainKeepsBelowZero). Before, max(0, h) cut every h < 0 to one value and the fit put it at the
 * floor: on his board (chest + Gaunt, Texture Strength 2.68, Abdomen 0.30) a flat plateau over a third of the board.
 * Fred 2026-12-26: the chest filter was removed (core/noise/index.js REMOVED_FILTERS), so the board here is his settings with
 * the filter swapped for Glacier (no tweaks) at seed 5 -- found by search: it goes well below zero and its plateau on main
 * d590f1e0 is as big as his was (MEASURED there: 30.0 % of cells at the floor; his chest board 33.4 %).
 *   (a) that board has (almost) no cells at the floor height any more (main d590f1e0: 30.0 % at this grid);
 *   (b) a 'fill' board with no h < 0 builds byte-identical to main d590f1e0 (digests MEASURED there, this same build);
 *   (c) a SAVED 'fill' board, loaded through the project-load / session-restore paths and MIGRATIONS, gets the fixed map
 *       (Fred: saved boards too) -- MIGRATIONS 'terrain-fit-below-zero' is the declared, no-op record of it.
 */
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { P, DEFAULT, lastResult, loadLastSession, NEW_BOARD_ONLY_KEYS } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap, terrainFitRange } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

const clone = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
const fnv = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
/** The share (%) of cells at the grid's lowest height (within 1e-4 in): a cut plateau puts many there, relief a few. */
const floorShare = (h) => { let mn = Infinity; for (const v of h) if (v < mn) mn = v; let n = 0; for (const v of h) if (v <= mn + 1e-4) n++; return (100 * n) / h.length; };

// Fred's board from his 2026-12-25 phone log (bspline diagnostics); its removed chest filter (Abdomen 0.30, seed 90038) -> Glacier, seed 5
const FRAME = { recordVersion: 1, templateId: 'template_3', params: {}, seeds: { waistReach: 0.2649856785602245, waistRadius: 0.224802,
  cornerRadiusTop: 0.9341725842928568, waistCenterY: -0.0838117106773823, topInset: 0.11737170293538995 }, genSeed: null, frameBottomZ: -1,
  panelLip: 0, appearance: '3D Ash - Unfinished', insetWindow: { enabled: false, cx: 0, cy: 0, w: 0, h: 0 }, joinedMiters: [] };
const FRED = { widthIn: 7, heightIn: 10, carveZ: 1.4, spacing: 0.05, seed: 5, noiseType: 'glacier', anatomy: 'gaunt', anatomyAmount: 0.35,
  textureStrength: 2.68, textureRelief: 'raised', scale: 8.5, detailDensity: 1, filterTweaks: {} };
// his board as it LOADS (snapshot-manager applySnapshot: DEFAULT for a missing key, a new-board-only key left absent, then
// MIGRATIONS) -- not a new board's DEFAULT. `o`: what the case changes on that saved record.
const loaded = (o = {}) => {
  const rec = { terrainFit: 'fill', ...clone(FRED), ...o }, p = {}; // (a fill board, as his saves)
  for (const k of Object.keys(DEFAULT)) if (!(k in rec) && !NEW_BOARD_ONLY_KEYS.includes(k)) p[k] = clone(DEFAULT[k]);
  Object.assign(p, rec);
  runMigrations(p);
  return p;
};
const gen = (o) => generateHeightmap({ ...loaded(o), nx: 71, nz: 101 }).heights;

describe('(a) his board: no plateau at the floor', () => {
  it('Fred\'s board (Glacier, Strength 2.68): under 0.5 % of cells at the floor height (main d590f1e0: 30.0 %)', () => {
    const h = gen({});
    expect(floorShare(h)).toBeLessThan(0.5);
    // its terrain really goes below zero, and the fit now takes it in (main: the range started at the cut, 0)
    expect(terrainFitRange(loaded())[0]).toBeLessThan(-0.1);
  }, 120000);
  it('still the fill: inside floor..carveZ, reaching near both ends', () => {
    const h = gen({});
    let lo = Infinity, hi = -Infinity; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    expect(lo).toBeGreaterThanOrEqual(-1e-6);
    expect(hi).toBeLessThanOrEqual(FRED.carveZ * (1 + 1e-5));
    expect(lo).toBeLessThan(0.05 * FRED.carveZ);
    expect(hi).toBeGreaterThan(0.95 * FRED.carveZ); // a 71 x 101 grid misses the exact peak a little (main: 0.96)
  }, 120000);
});

describe('(b) a fill board with no h < 0 is byte-identical to main d590f1e0', () => {
  const MAIN = { strength1: 'e5a503f0', simplex: 'e0923d9' }; // MEASURED on main d590f1e0, 71 x 101
  it('Fred\'s board at Texture Strength 1 (Glacier): no h < 0, the same heights', () => {
    expect(terrainFitRange(loaded({ textureStrength: 1 }))[0]).toBeGreaterThan(0);
    expect(fnv(gen({ textureStrength: 1 }))).toBe(MAIN.strength1);
  }, 120000);
  it('a plain simplex board (no anatomy, Strength 1): the same heights', () => {
    const o = { noiseType: 'simplex', seed: 90038, anatomy: 'none', textureStrength: 1, filterTweaks: {} }; // (his own seed, as measured)
    expect(terrainFitRange(loaded(o))[0]).toBeGreaterThan(0);
    expect(fnv(gen(o))).toBe(MAIN.simplex);
  }, 120000);
});

describe("(c) a saved 'fill' board gets the fix too (MIGRATIONS 'terrain-fit-below-zero')", () => {
  it('declared once; a no-op record on fill boards (writes nothing)', () => {
    const m = MIGRATIONS.filter((x) => x.id === 'terrain-fit-below-zero');
    expect(m).toHaveLength(1);
    expect(m[0].when({ terrainFit: 'fill' })).toBe(true);
    expect(m[0].when({ terrainFit: 'legacy' })).toBe(false);
    const p = { ...clone(FRED), terrainFit: 'fill' };
    const before = JSON.stringify(p);
    m[0].apply(p);
    expect(JSON.stringify(p)).toBe(before);
  });

  const saved = { ...P };
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved); window.svgEditor = null; _forgetHeights(); localStorage.clear(); });
  const SNAP = { ...clone(FRED), terrainFit: 'fill', frame: clone(FRAME) }; // as his board saves (a fill board, framed)
  const build = async () => {
    window.svgEditor = { _layers: [] };
    _forgetHeights();
    await rebuild({ update() {}, setStlGhosts() {} }, () => {}, () => {});
    return lastResult.heights;
  };
  it('a project load (snapshot-manager applySnapshot: DEFAULT for missing keys, then MIGRATIONS): under 0.5 % at the floor', async () => {
    for (const k of Object.keys(DEFAULT)) {
      if (k in SNAP) continue;
      if (NEW_BOARD_ONLY_KEYS.includes(k)) { delete P[k]; continue; }
      P[k] = clone(DEFAULT[k]);
    }
    Object.assign(P, clone(SNAP));
    runMigrations(P);
    expect(P.terrainFit).toBe('fill');
    expect(floorShare(await build())).toBeLessThan(0.5);
  }, 180000);
  it('a session restore (loadLastSession + MIGRATIONS): under 0.5 % at the floor', async () => {
    for (const k of Object.keys(DEFAULT)) P[k] = clone(DEFAULT[k]);
    localStorage.setItem('splineGenLastSession', JSON.stringify({ P: SNAP, preDelta: null, postDelta: null, extraThickenThinMask: null }));
    expect(loadLastSession()).toBe(true);
    runMigrations();
    expect(P.terrainFit).toBe('fill');
    expect(floorShare(await build())).toBeLessThan(0.5);
  }, 180000);
});
