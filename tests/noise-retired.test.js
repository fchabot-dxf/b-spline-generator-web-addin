/**
 * Fred 2026-12-26 ("Anatomical can remove, just make sure you learn from that one before"): RETIRED filters -- a mode file
 * declares `export const listed = false` (core/noise/index.js RETIRED FILTERS). No new board can pick it: it is out of
 * NoiseList (the picker's offer, the Filter Lab's --all-modes, the ESP board's select). A board saved on it still loads,
 * SHOWS its filter's name in the picker, and lays bit for bit as before (the pins below, measured on origin/main 84821f95).
 * Retired so far: chest (Anatomical), ripples (Pond Ripples), basalt (Terraced Basalt).
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import * as chest from '../bspline-frame-builder/b-spline-gen/html/core/noise/chest.js';
import { NoiseList, NoiseModes, NoiseLabels, NoiseTweaks, NoiseMetadata, NoiseRetired, populateNoiseDropdown } from '../bspline-frame-builder/b-spline-gen/html/core/noise/index.js';
import { syncUItoParam } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { anatomyReadsChest } from '../bspline-frame-builder/b-spline-gen/html/core/noise/anatomy.js';
import * as lab from '../tools/filter-lab/lab-core.js';
import * as cli from '../tools/filter-lab/cli.mjs';
import { CONTROL_WIDGETS } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-items.js';

const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
/** The options a user can pick from the filter <select>: the ones the list shows (not hidden) and allows (not disabled). */
const offered = (sel) => [...sel.options].filter((o) => !o.hidden && !o.disabled).map((o) => o.value);
const shownName = (sel) => sel.options[sel.selectedIndex]?.textContent; // what the closed picker reads
const select = () => { document.body.innerHTML = '<select id="noiseType" data-default="simplex"></select>'; const s = document.getElementById('noiseType'); populateNoiseDropdown(s); return s; };

describe('a retired filter is no new choice', () => {
  it('chest declares itself retired; NoiseList (the picker\'s offer) leaves it out', () => {
    expect(chest.listed).toBe(false);
    expect(NoiseRetired).toEqual(['basalt', 'chest', 'ripples']);
    expect(NoiseList.map((m) => m.id)).not.toContain('chest');
    expect(NoiseList.length).toBe(Object.keys(NoiseModes).length - 3);
  });
  it('the filter <select> never offers it (its option hidden + disabled); every listed filter still is, in order', () => {
    const s = select();
    expect(offered(s)).toEqual(NoiseList.map((m) => m.id));
    const o = s.querySelector('option[value="chest"]');
    expect([o.hidden, o.disabled, o.dataset.retired]).toEqual([true, true, '']);
    expect(s.value).toBe('simplex');
  });
  it('the Filter Lab: --all-modes leaves it out; --mode chest still renders it (labelled retired)', () => {
    expect(lab.axisValues('mode')).not.toContain('chest');
    expect(cli.cellCount(cli.buildQuery(cli.parseArgs(['--all-modes', '--out', 'x.png']).opt).query)).toBe(NoiseList.length);
    const m = lab.labModes().find((x) => x.key === 'chest');
    expect(m).toMatchObject({ source: 'app', retired: true, label: 'Anatomical [retired]' });
    expect(lab.modeInfo('chest')).toMatchObject({ label: 'Anatomical', fn: NoiseModes.chest });
  });
  it('the ESP board\'s select widget leaves a hidden option out unless it is the current one', () => {
    const s = select();
    const rule = CONTROL_WIDGETS.find((r) => r.kind === 'select');
    expect(rule.widget(s).options.map((o) => o.id)).not.toContain('chest');
    expect(rule.widget(s).options.map((o) => o.id)).toEqual(NoiseList.map((m) => m.id));
    s.value = 'chest';
    expect(rule.widget(s).options.map((o) => o.id)).toContain('chest');
  });
});

describe('a board saved on a retired filter is unchanged', () => {
  it('it keeps its mode, label, tweaks and metadata (so MIGRATIONS never resets it as unknown)', () => {
    expect(typeof NoiseModes.chest).toBe('function');
    expect(NoiseLabels.chest).toBe('Anatomical');
    expect(NoiseTweaks.chest.map((t) => t.key)).toEqual(['pectoralStrength', 'absStrength', 'ribStrength', 'skinDetail', 'ribAngle']);
    expect(NoiseMetadata.chest.cMultiplier).toBe(1.8);
    const p = { ...DEFAULT, noiseType: 'chest', filterTweaks: { chest: { ribStrength: 0.2 } } };
    runMigrations(p);
    expect(p.noiseType).toBe('chest');
    expect(p.filterTweaks.chest.ribStrength).toBe(0.2);
  });
  it('the picker SHOWS it on a loaded chest board ("Anatomical", not blank), and the list still does not offer it', () => {
    const s = select();
    syncUItoParam('noiseType', 'chest'); // the load / undo path writes the select this way
    expect(s.value).toBe('chest');
    expect(shownName(s)).toBe('Anatomical');
    expect(offered(s)).not.toContain('chest');
    syncUItoParam('noiseType', 'simplex');
    expect(shownName(s)).toBe(NoiseLabels.simplex);
  });
  it('the Anatomy <-> chest slider link still holds for a chest board saved with it', () => {
    expect(anatomyReadsChest({ noiseType: 'chest', anatomyChestLink: true })).toBe(true);
    expect(anatomyReadsChest({ noiseType: 'chest', anatomyChestLink: false })).toBe(false);
  });
  // PINNED on origin/main 84821f95 (the code before the retirement): old chest boards lay bit for bit as before
  const hm = (o) => generateHeightmap({ ...DEFAULT, widthIn: 7, heightIn: 9, nx: 60, nz: 78, ...o }).heights;
  const BOARDS = [
    ['chest, default tweaks, symmetry x', { noiseType: 'chest', seed: 42, symmetry: 'x' }],
    ['chest, tweaks moved, not mirrored', { noiseType: 'chest', seed: 77, symmetry: 'none', filterTweaks: { chest: { ribStrength: 0.24, absStrength: 0.2, skinDetail: 0.12, ribAngle: -18 } } }],
    ['chest + Gaunt 1, the link on, tweaks moved', { noiseType: 'chest', seed: 3, symmetry: 'x', anatomy: 'gaunt', anatomyAmount: 1, anatomyChestLink: true, filterTweaks: { chest: { ribStrength: 0.28, pectoralStrength: 0.3 } } }],
  ];
  const PIN = {
    'chest, default tweaks, symmetry x': 'c1a029d36464bc85',
    'chest, tweaks moved, not mirrored': 'c053d989f36d33ae',
    'chest + Gaunt 1, the link on, tweaks moved': '3489226a5c4f45f9',
  };
  it('old chest boards: heightmaps byte-identical to the pins', () => {
    const got = Object.fromEntries(BOARDS.map(([name, o]) => [name, sha(hm(o))]));
    if (process.env.PRINT_GOLDEN) console.log('PIN=' + JSON.stringify(got));
    expect(got).toEqual(PIN);
  });
});
