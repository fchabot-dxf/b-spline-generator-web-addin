/**
 * Fred 2026-12-26 ("Old board don't keep it" -> "Nothing is kept, just notice and use the next filter"): Anatomical (chest),
 * Pond Ripples (ripples) and Terraced Basalt (basalt) are REMOVED -- their files, their modes, their tweaks; then Fibrous
 * Grain (hetero), Cracked Earth (cracked), Hand-Carved (carved) and Draped Silk (silk). core/noise/index.js REMOVED_FILTERS
 * maps each to the next filter in the old dropdown order (FILTER_ORDER_84821F95) that is still in the app -- derived, so a
 * chain of removals (chest -> carved, gone too -> faceted) lands on a live filter; a board that loads on one goes through ONE
 * migration (main/app-init.js MIGRATIONS 'removed-noise-type-to-next'): that filter, the removed tweaks dropped, a toast. The
 * Anatomy styles lost their link to the chest's sliders; on every other filter they lay bit for bit as before (the pins
 * below, MEASURED on the code before the removal: branch filter-retire-chest 1f91121a; the Faceted Stone boards, which
 * replace the Hand-Carved ones, on 549b118b, before Hand-Carved went).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import { NoiseList, NoiseModes, NoiseLabels, NoiseTweaks, NoiseMetadata, REMOVED_FILTERS, FILTER_ORDER_84821F95, nextLiveFilter, populateNoiseDropdown } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { DEFAULT, NEW_BOARD_ONLY_KEYS } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';

const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const GONE = ['basalt', 'carved', 'chest', 'cracked', 'hetero', 'ripples', 'silk'];
// the dropdown order before the removal (core/noise/index.js _all at origin/main 84821f95)
const OLD_ORDER = ['simplex', 'sculptural', 'hetero', 'basalt', 'artifact', 'stone', 'cracked', 'chest', 'carved', 'faceted',
  'ripples', 'sandstone', 'silk', 'eroded', 'magma', 'reef', 'glacier', 'mars', 'moon', 'venus', 'mycelium', 'dunes'];
const toasts = () => [...(document.getElementById('cpmToastHost')?.children || [])].map((el) => el.textContent);

describe('removed filters are gone', () => {
  it('no mode, label, tweak schema, metadata or list entry; the picker has no option for them', () => {
    for (const id of GONE) {
      expect(NoiseModes[id], id).toBeUndefined();
      expect(NoiseLabels[id], id).toBeUndefined();
      expect(NoiseTweaks[id], id).toBeUndefined();
      expect(NoiseMetadata[id], id).toBeUndefined();
    }
    // (filters added since, e.g. Mountain Ridges or the 2026-12-28 rocks, are not in the old order: the old ones keep their
    // order; tests/noise-new-filters.test.js)
    expect(NoiseList.map((m) => m.id).filter((id) => OLD_ORDER.includes(id))).toEqual(OLD_ORDER.filter((id) => !GONE.includes(id)));
    document.body.innerHTML = '<select id="noiseType"></select>';
    const sel = document.getElementById('noiseType');
    populateNoiseDropdown(sel);
    expect([...sel.options].map((o) => o.value)).toEqual(NoiseList.map((m) => m.id));
  });
  it('REMOVED_FILTERS: each removed id -> the next filter in the old dropdown that is still in the app (chains included)', () => {
    expect(FILTER_ORDER_84821F95).toEqual(OLD_ORDER);
    expect(Object.isFrozen(FILTER_ORDER_84821F95)).toBe(true);
    expect(Object.keys(REMOVED_FILTERS).sort()).toEqual(GONE);
    expect(REMOVED_FILTERS).toEqual({
      hetero: { label: 'Fibrous Grain', next: 'artifact' },
      basalt: { label: 'Terraced Basalt', next: 'artifact' },
      cracked: { label: 'Cracked Earth', next: 'faceted' },
      chest: { label: 'Anatomical', next: 'faceted' }, // was carved, removed too: the chain goes on
      carved: { label: 'Hand-Carved', next: 'faceted' },
      ripples: { label: 'Pond Ripples', next: 'sandstone' },
      silk: { label: 'Draped Silk', next: 'eroded' },
    });
    for (const [id, r] of Object.entries(REMOVED_FILTERS)) {
      // a live filter, never a removed one, and the FIRST live one after the removed id (nothing live skipped)
      expect(typeof NoiseModes[r.next], id).toBe('function');
      expect(REMOVED_FILTERS[r.next], id).toBeUndefined();
      const i = OLD_ORDER.indexOf(id), j = OLD_ORDER.indexOf(r.next);
      expect(i, id).toBeGreaterThanOrEqual(0);
      expect(j, id).toBeGreaterThan(i);
      expect(OLD_ORDER.slice(i + 1, j).every((between) => GONE.includes(between)), id).toBe(true);
    }
  });
  it('derived, not hand-written: one more removal re-routes the chain (Faceted gone too -> Sandstone); the last id has no next', () => {
    const live = (id) => typeof NoiseModes[id] === 'function';
    for (const id of GONE) expect(nextLiveFilter(id, live), id).toBe(REMOVED_FILTERS[id].next);
    const liveNoFaceted = (id) => live(id) && id !== 'faceted';
    expect(['cracked', 'chest', 'carved'].map((id) => nextLiveFilter(id, liveNoFaceted))).toEqual(['sandstone', 'sandstone', 'sandstone']);
    expect(nextLiveFilter('hetero', liveNoFaceted)).toBe('artifact');
    expect(nextLiveFilter('dunes', live)).toBeUndefined(); // (a removed LAST filter has no next: an owner call, not a guess)
    expect(nextLiveFilter('nope', live)).toBeUndefined();
  });
});

describe('a board saved on a removed filter loads on the next one', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  for (const id of GONE) {
    it(`${id}: noiseType -> ${REMOVED_FILTERS?.[id]?.next}, its tweaks dropped (the others kept), one toast`, () => {
      const next = REMOVED_FILTERS[id].next;
      const p = { ...DEFAULT, noiseType: id, filterTweaks: { [id]: { someKnob: 0.3 }, simplex: { keep: 1 } } };
      runMigrations(p);
      expect(p.noiseType).toBe(next);
      expect(p.filterTweaks[id]).toBeUndefined();
      expect(p.filterTweaks.simplex).toEqual({ keep: 1 });
      const msg = `${REMOVED_FILTERS[id].label} was removed: this board now uses ${NoiseLabels[next]}.`;
      expect(toasts()).toEqual([msg]);
      // once: the board is on a real filter now, so the entry no longer applies
      expect(MIGRATIONS.find((m) => m.id === 'removed-noise-type-to-next').when(p)).toBe(false);
      runMigrations(p);
      expect(p.noiseType).toBe(next);
    });
  }
  it('the removed link key (P.anatomyChestLink) is dropped from a saved board; no new board carries it', () => {
    const p = { ...DEFAULT, noiseType: 'faceted', anatomyChestLink: true };
    runMigrations(p);
    expect('anatomyChestLink' in p).toBe(false);
    expect('anatomyChestLink' in DEFAULT).toBe(false);
    expect(NEW_BOARD_ONLY_KEYS).not.toContain('anatomyChestLink');
  });
});

describe('the Anatomy styles on the remaining filters: bit for bit as before the removal', () => {
  const MOVED = { anatomyRibs: 0.26, anatomySoftTissue: 0.3, anatomyAbdomen: 0.2, anatomySkinDetail: 0.15, anatomyRibAngle: -20, anatomySpine: 2, anatomyChestOffset: 0.1 };
  const boards = [];
  for (const anatomy of ['gaunt', 'back', 'elder']) {
    boards.push([`${anatomy}, simplex 1234, Amount 1`, { anatomy, noiseType: 'simplex', seed: 1234, anatomyAmount: 1 }]);
    boards.push([`${anatomy}, eroded 7, Amount 0.6, not mirrored`, { anatomy, noiseType: 'eroded', seed: 7, anatomyAmount: 0.6, symmetry: 'none' }]);
    boards.push([`${anatomy}, faceted 90038, Amount 1, sliders moved`, { anatomy, noiseType: 'faceted', seed: 90038, anatomyAmount: 1, ...MOVED }]);
  }
  const PIN = {
    'gaunt, simplex 1234, Amount 1': '72cd5150755330bc',
    'gaunt, eroded 7, Amount 0.6, not mirrored': '441b87a6da057490',
    'gaunt, faceted 90038, Amount 1, sliders moved': '063e7c05173a06fd', // faceted rows: (re-pinned 2026-12-28, branch filters-rework: the filter was replaced in place by its approved Filter Lab rework, owner override 2026-12-26 -- no old-look pin for a reworked filter)
    'back, simplex 1234, Amount 1': '08859eab35474654', // Back A (2026-12-28, replaced in place: MIGRATIONS 'anatomy-back-template')
    'back, eroded 7, Amount 0.6, not mirrored': '61e9a5d6884ec2db',
    'back, faceted 90038, Amount 1, sliders moved': '84452d577f6db35b', // batch-1228c: Back A on the reworked Faceted Stone (both replaced in place), measured on the merge
    'elder, simplex 1234, Amount 1': '6b1d571f61330aa7', // Old female A2 (2026-12-28, replaced in place: MIGRATIONS 'anatomy-elder-template')
    'elder, eroded 7, Amount 0.6, not mirrored': '56e542dc733475db',
    'elder, faceted 90038, Amount 1, sliders moved': 'aad56cca2bd645e8', // Old female A2 on the reworked Faceted Stone, measured on batch-1228c
  };
  it('hashes', () => {
    const got = Object.fromEntries(boards.map(([n, o]) => [n, sha(generateHeightmap({ ...DEFAULT, widthIn: 7, heightIn: 10, nx: 70, nz: 100, terrainFit: 'legacy', ...o }).heights)]));
    expect(got).toEqual(PIN);
  });
});
