/**
 * Four Filter Lab prototypes became app filters (Fred 2026-12-28: "Filters yes finish it", "They were amazing"):
 * Worn Rock, Cracked Rock (core/noise/worn-rock.js, cracked-rock.js + the shared rock-blocks.js), Honeycomb Rock
 * (honeycomb-rock.js) and Microscopic (microscopic.js). Pinned here:
 *   1. each is declared: in the picker (NoiseList, grouped with its like), with its tweak rows (NoiseTweaks) and, for
 *      Honeycomb Rock, its own shared-slider values (NoiseShared);
 *   2. the port gives the SAME heights as the approved prototype. PROTO_HASH was measured on the PROTOTYPE files
 *      (origin/filter-stone-v2 bf283db4, origin/filter-honeycomb 74bbfd10, origin/filter-desmids 0fff7e36) through
 *      generateHeightmap on the boards below (.evidence/filters-new/hash-proof.txt, made by proto-hash-proof.test.js.txt
 *      there); the app modules must give those hashes;
 *   3. no saved board changes: every filter that was in the app before gives the same heights on the DEFAULT board
 *      (EXISTING_HASH, measured on origin/main 541e5614, before the new modules were added).
 */
import { describe, it, expect } from 'vitest';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { NoiseModes, NoiseList, NoiseTweaks, NoiseShared, NoiseMetadata, FILTER_ORDER_84821F95, filterSharedBest, getTweakDefaults }
  from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { sha, defaultBoardParams, casesOf } from './noise-new-filters-cases.js';

// measured on the PROTOTYPE files (see the header); a missing entry fails, never passes. (batch-1228d: two boards re-pinned
// for the Terrain Fit fill fix, Fred 2026-12-29 "saved boards open with the fix" -- MEASURED on main cd8e88d1 they dipped
// under the fill floor 0.125, to 0.119754 / 0.123877; with the fix they land on it, 0.125000; every other board bit for bit)
const PROTO_HASH = {
  'wornRock default': '941ede075aa69ad8',
  'wornRock tweaks A': '7f960c048e2eac06', // the fill fix (above); the prototype's: b4270f4117a99b0f
  'wornRock tweaks B': '489c46006b6decea',
  'wornRock flat, no mirror, its shared values': 'd95471aac324c9ed',
  'crackedRock default': 'cbdf86b003f68f31',
  'crackedRock tweaks A': 'a3ad6c50bf2bcaa3',
  'crackedRock tweaks B': '7e05c1eb0230db25', // the fill fix (above); the prototype's: d269bd22e5de5d52
  'crackedRock flat, no mirror, its shared values': 'c820ca91ced3b41f',
  'honeycombRock default': '9a34b6c5a5b1284c',
  'honeycombRock tweaks A': 'cbe88920c0dfceec',
  'honeycombRock tweaks B': '72c07ebd4bb953f6',
  'honeycombRock flat, no mirror, its shared values': 'df0ac87619389659',
  'microscopic default': '13144cb57331442c',
  'microscopic tweaks A': '8cc1997908662a0c',
  'microscopic tweaks B': '0c8d1d5deadcb4f2',
  'microscopic flat, no mirror, its shared values': 'a5feb53a793b3663',
};

// measured on origin/main 541e5614 (before this change): the DEFAULT board, each filter with no stored tweaks
// (batch-1228c: Wind Dunes, Faceted Stone, Mars Surface and Mycelial Web were replaced in place by the filters rework,
// owner override 2026-12-26, before this branch merged: those four are its values, measured on the merge; the rest as measured)
const EXISTING_HASH = {
  'artifact': 'ac474684d0ca53b9',
  'dunes': 'f411e295a30df292', // v2 (filters rework, on main before this merged)
  'eroded': '16e4e3c3b501dbdc',
  'faceted': 'e1ed66579474348b', // v3 (filters rework); batch-1228d, the Terrain Fit fill fix (Fred 2026-12-29: saved boards open with it): on main cd8e88d1 7b4467da04c10de4, its highest 1.504894 over carveZ 1.5 -- now 1.500000
  'glacier': '0d568dae0f630071',
  'magma': 'ae11a00a7e95a770',
  'mars': '88a2a605e989dccf', // v2 (filters rework)
  'moon': 'ff73070ff4190be1',
  'mycelium': 'ba704a4171742658', // v2 (filters rework)
  'reef': '4ea500e313756b25',
  'sandstone': '63e690df4d46b595',
  'sculptural': 'a65002454b775a28',
  'simplex': '69b1456544a7f2f1',
  'stone': '78014ac17ec4baaa',
  'venus': '1b79ebcb6ec1f95a',
};

const NEW = [
  ['wornRock', 'Worn Rock', 'stone'],
  ['crackedRock', 'Cracked Rock', 'wornRock'],
  ['honeycombRock', 'Honeycomb Rock', 'crackedRock'],
  ['microscopic', 'Microscopic', 'dunes'],
];

describe('the four new filters are declared', () => {
  const ids = NoiseList.map((m) => m.id);
  for (const [id, label, after] of NEW) {
    it(`${label}: in the picker right after ${after}, with its tweak rows`, () => {
      expect(NoiseList.find((m) => m.id === id)).toEqual({ id, label });
      expect(ids[ids.indexOf(id) - 1]).toBe(after);
      expect(typeof NoiseModes[id]).toBe('function');
      expect(NoiseTweaks[id].length).toBeGreaterThan(9);
      for (const t of NoiseTweaks[id]) {
        expect([t.default, t.min, t.max, t.step].every(Number.isFinite), `${id}.${t.key}`).toBe(true);
        expect(t.min <= t.default && t.default <= t.max, `${id}.${t.key}`).toBe(true);
        expect(typeof t.label === 'string' && t.label.length > 0).toBe(true);
      }
      expect(Object.keys(getTweakDefaults(id))).toEqual(NoiseTweaks[id].map((t) => t.key));
      const [lo, hi] = NoiseMetadata[id].nominalRange;
      expect(lo).toBeLessThan(hi);
    });
  }
  it('the rocks sit with Stone and Faceted, Microscopic two after Mycelial Web; Stone itself stays', () => {
    expect(ids.slice(ids.indexOf('stone'), ids.indexOf('faceted') + 1)).toEqual(['stone', 'wornRock', 'crackedRock', 'honeycombRock', 'faceted']);
    expect(ids.indexOf('microscopic') - ids.indexOf('mycelium')).toBe(2);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('Honeycomb Rock declares its shared sliders (Texture Strength 2, Detail Coverage 0.6, Empty Zone Detail 1); the other three declare none', () => {
    expect(NoiseShared.honeycombRock).toEqual({ textureStrength: 2, detailDensity: 0.6, detailStrength: 1 });
    expect(filterSharedBest('honeycombRock', DEFAULT)).toEqual({ textureStrength: 2, textureRelief: DEFAULT.textureRelief, scale: DEFAULT.scale, detailDensity: 0.6, detailStrength: 1 });
    for (const id of ['wornRock', 'crackedRock', 'microscopic']) expect(NoiseShared[id]).toEqual({});
  });
  it('Microscopic is a packed full-board texture by default: no central object unless asked, and no "single large" row', () => {
    const rows = NoiseTweaks.microscopic;
    expect(rows.find((t) => t.key === 'centre').default).toBe(0);
    expect(rows.find((t) => t.key === 'density').default).toBe(1);
    expect(rows.some((t) => /single|large/i.test(t.key + ' ' + t.label))).toBe(false);
  });
  it('the frozen dropdown order (a removed filter\'s `next`) names none of the new ids', () => {
    for (const [id] of NEW) expect(FILTER_ORDER_84821F95).not.toContain(id);
    expect(FILTER_ORDER_84821F95.length).toBe(22);
  });
});

describe('each new filter gives the heights of its approved prototype', () => {
  for (const [id] of NEW) {
    it(`${id}: the DEFAULT board at its default tweaks and two other tweak sets, and a flat unmirrored board`, () => {
      const got = Object.fromEntries(casesOf(id, NoiseShared[id]).map(([name, p]) => [name, sha(generateHeightmap(p, { mask: null }).heights)]));
      if (process.env.PRINT_GOLDEN) console.log('NEW=' + JSON.stringify(got));
      const want = Object.fromEntries(Object.keys(got).map((k) => [k, PROTO_HASH[k] ?? 'no prototype hash']));
      expect(got).toEqual(want);
      expect(new Set(Object.values(got)).size).toBe(4); // the tweak sets really change the heights
    });
  }
});

describe('no saved board changes: every filter that was in the app gives the same heights on the DEFAULT board', () => {
  it('hashes (measured before the new filters were added)', () => {
    const before = Object.keys(NoiseModes).filter((id) => !NEW.some(([n]) => n === id)).sort();
    const got = Object.fromEntries(before.map((id) => [id, sha(generateHeightmap(defaultBoardParams(id), { mask: null }).heights)]));
    if (process.env.PRINT_GOLDEN) console.log('EXISTING=' + JSON.stringify(got));
    expect(Object.keys(EXISTING_HASH).length).toBeGreaterThan(0);
    for (const id of Object.keys(EXISTING_HASH)) expect(got[id], id).toBe(EXISTING_HASH[id]);
    // a filter not pinned here is one another change added: it is not this file's to pin, but nothing pinned may be missing
    for (const id of Object.keys(EXISTING_HASH)) expect(before).toContain(id);
  });
});
