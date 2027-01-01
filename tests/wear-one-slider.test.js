/**
 * WEAR, ONE SLIDER (Fred 2026-12-28, "merge wear into one slider"): the Bricks' Wear (brickSettings.surfaceWear 0..1, the edges
 * and the shape) and Wear depth (wearIn, inches of photo texture carved into each brick's face on a 'stand' board) are ONE
 * slider: moving the Wear writes surfaceWear = w and wearIn = WEAR_DEPTH_PER_WEAR x w (editor/brick-surface-styles.js), the line
 * the Finish looks sit on. A saved board whose pair is OFF the line keeps both values and, on a 'stand' board, still shows the
 * retired Wear depth row (the Overall % precedent); a board on the line hides it. Nothing but the user's slider writes the pair.
 * The REAL palette markup and the REAL brick panel (the lay stubbed).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { tierOf } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(() => ({ wallCount: 3, frameCount: 0 })), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js', async (importOriginal) => ({ ...(await importOriginal()), frameContext: vi.fn(() => ({})) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/contour-from-frame.js', async (importOriginal) => ({ ...(await importOriginal()), frameContourSilhouette: vi.fn(() => ({ primitives: [] })) }));

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as BP from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import * as SURF from '../bspline-frame-builder/b-spline-gen/html/editor/brick-surface-styles.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { brickPassFieldsOf } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/pass-fields.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const fire = (id, value, type) => { const e = $(id); e.value = String(value); e.dispatchEvent(new Event(type, { bubbles: true })); };
const clone = (o) => JSON.parse(JSON.stringify(o));
const shown = (id) => $(id).style.display !== 'none';
/** A board loaded as a project load / reload / undo does: P.brickSettings replaced whole, then announced (app-init.js). */
const load = (s) => { P.brickSettings = clone(s); document.dispatchEvent(new CustomEvent('brickSettingsRestored')); };
/** A saved 'stand' board (core/state.js DEFAULT's height model) with its own pair. */
const standBoard = (over) => ({ ...clone(DEFAULT.brickSettings), heightModel: 'stand', ...over });

let saved;
beforeAll(() => {
  saved = P.brickSettings;
  P.brickSettings = clone(DEFAULT.brickSettings);
  localStorage.clear();
  document.body.innerHTML = BODY;
  window.svgEditor = { setMode: () => {} };
  BP.initBrickPanel();
  BP.selectBrickRegion('wall');
});
afterAll(() => { P.brickSettings = saved; window.svgEditor = null; });

describe('the line: Wear depth = 0.04 in per unit of Wear, declared once next to the looks', () => {
  it('the factor is 0.04 (Wear 1 = the old heaviest wear depth) and the Weathered look sits on it', () => {
    expect(SURF.WEAR_DEPTH_PER_WEAR).toBe(0.04);
    const weathered = SURF.BRICK_FINISHES.find((f) => f.id === 'weathered').sets;
    expect(weathered.wearIn).toBe(SURF.wearInAtWear(weathered.surfaceWear));
    expect(SURF.wearInAtWear(1)).toBe(0.04);
    expect(SURF.wearInAtWear(0.35)).toBe(0.014); // (float noise off a 0.05 slider step rounded away)
  });
});

describe('the Wear slider writes both values', () => {
  beforeEach(() => load(standBoard({ surfaceStyle: 'weathered', surfaceWear: 0.5, wearIn: 0.02 })));

  it('dragging and releasing the slider: surfaceWear = w and wearIn = 0.04 w, each tick', () => {
    fire('brickSurfaceWearSlider', 0.8, 'input');
    expect([P.brickSettings.surfaceWear, P.brickSettings.wearIn]).toEqual([0.8, 0.032]);
    fire('brickSurfaceWearSlider', 0.25, 'change');
    expect([P.brickSettings.surfaceWear, P.brickSettings.wearIn]).toEqual([0.25, 0.01]);
    expect($('brickSurfaceWear').value).toBe('0.25');
  });
  it('typing in its number box writes both too; Wear 0 carves no texture', () => {
    fire('brickSurfaceWear', 0, 'change');
    expect([P.brickSettings.surfaceWear, P.brickSettings.wearIn]).toEqual([0, 0]);
    fire('brickSurfaceWear', 1, 'change');
    expect([P.brickSettings.surfaceWear, P.brickSettings.wearIn]).toEqual([1, 0.04]);
  });
  it('the board stays on the line: the Wear depth row never shows while the Wear is moved', () => {
    for (const w of [0.1, 0.55, 0.95]) {
      fire('brickSurfaceWearSlider', w, 'input');
      expect(SURF.wearPairOnLine(P.brickSettings), String(w)).toBe(true);
      expect(shown('brickWearInRow'), String(w)).toBe(false);
    }
  });
});

describe('a Finish tap to Weathered puts the pair on the line (decision A, Fred 2026-12-28: ONE slider)', () => {
  it('a new board (Clean, Wear 0.5, no depth), Finish Weathered tapped: Wear depth = 0.04 x 0.5, no Wear depth row', () => {
    load(clone(DEFAULT.brickSettings));
    BP.setFinish('weathered', 'surface');
    expect(P.brickSettings).toMatchObject({ surfaceStyle: 'weathered', surfaceWear: 0.5, wearIn: 0.02 });
    expect(shown('brickSurfaceWearRow')).toBe(true);
    expect(shown('brickWearInRow')).toBe(false);
  });
  it('Finish Weathered is the declared pair (Wear 0.5, depth 0.02); a load of a saved pair writes nothing', () => {
    load(standBoard({ surfaceStyle: 'clean', surfaceWear: 0.8, wearIn: 0 }));
    BP.setFinish('weathered', 'surface');
    expect([P.brickSettings.surfaceWear, P.brickSettings.wearIn]).toEqual([0.5, 0.02]);
    const off = standBoard({ surfaceStyle: 'weathered', surfaceWear: 0.8, wearIn: 0 });
    load(off);
    expect(JSON.stringify(P.brickSettings)).toBe(JSON.stringify(off));
  });
  it('a saved board off the line keeps its pair and its Wear depth row until Finish is tapped (Custom: tap resets it)', () => {
    const off = standBoard({ surfaceStyle: 'weathered', surfaceWear: 0.5, wearIn: 0.03 });
    load(off);
    expect(JSON.stringify(P.brickSettings)).toBe(JSON.stringify(off));
    expect(shown('brickWearInRow')).toBe(true);
    BP.setFinish('weathered', 'surface');
    expect([P.brickSettings.surfaceWear, P.brickSettings.wearIn]).toEqual([0.5, 0.02]);
    expect(shown('brickWearInRow')).toBe(false);
  });
});

describe('Finish still sets the same values', () => {
  beforeEach(() => load(clone(DEFAULT.brickSettings)));

  it('Weathered: weathered surface, Wear 0.5, Wear depth 0.02, no crumble -- on the line, the Wear depth row hidden', () => {
    BP.setFinish('weathered', 'settings');
    expect(P.brickSettings).toMatchObject({ surfaceStyle: 'weathered', surfaceWear: 0.5, wearIn: 0.02, suppression: 0 });
    expect(shown('brickSurfaceWearRow')).toBe(true);
    expect(shown('brickWearInRow')).toBe(false);
  });
  it('New: clean surface, no Wear depth, no crumble (the Wear it leaves is not read on Clean) -- the row hidden', () => {
    BP.setFinish('weathered', 'settings');
    fire('brickSurfaceWearSlider', 0.9, 'change');
    BP.setFinish('new', 'settings');
    expect(P.brickSettings).toMatchObject({ surfaceStyle: 'clean', wearIn: 0, suppression: 0 });
    expect(P.brickSettings.surfaceWear).toBe(0.9);
    expect(shown('brickWearInRow')).toBe(false);
  });
  it('Weathered, then the slider: the slider\'s own pair (Finish then reads Custom off its 0.5)', () => {
    BP.setFinish('weathered', 'settings');
    fire('brickSurfaceWearSlider', 0.75, 'change');
    expect([P.brickSettings.surfaceWear, P.brickSettings.wearIn]).toEqual([0.75, 0.03]);
    expect(BP.finishOf(P.brickSettings)).toBeNull();
  });
});

describe('saved boards lay exactly as before (AGENTS 3): a board off the line keeps both values and shows the old row', () => {
  const OFF = standBoard({ surfaceStyle: 'weathered', surfaceWear: 0.5, wearIn: 0.03 });

  it('loaded off the line: every setting untouched, the lay inputs (mask options, pass fields) identical; Wear depth shows its value', () => {
    expect(SURF.wearPairOnLine(OFF)).toBe(false);
    const before = { s: JSON.stringify(OFF), mask: JSON.stringify(brickMaskOptions(OFF)), pass: JSON.stringify(brickPassFieldsOf(OFF)) };
    load(OFF);
    expect(JSON.stringify(P.brickSettings)).toBe(before.s);
    expect(JSON.stringify(brickMaskOptions(P.brickSettings))).toBe(before.mask);
    expect(JSON.stringify(brickPassFieldsOf(P.brickSettings))).toBe(before.pass);
    expect(brickMaskOptions(P.brickSettings)).toMatchObject({ surfaceWear: 0.5, wearIn: 0.03 });
    expect(shown('brickSurfaceWearRow')).toBe(true);
    expect(shown('brickWearInRow')).toBe(true);
    expect($('brickWearIn').value).toBe('0.03');
  });
  it('its Wear depth can still be changed there, the row staying while it is edited (even onto the line)', () => {
    load(OFF);
    fire('brickWearIn', 0.035, 'change');
    expect([P.brickSettings.surfaceWear, P.brickSettings.wearIn]).toEqual([0.5, 0.035]);
    fire('brickWearInSlider', 0.02, 'input'); // = 0.04 x 0.5: on the line, mid-drag
    expect(P.brickSettings.wearIn).toBe(0.02);
    expect(shown('brickWearInRow')).toBe(true);
  });
  it('a Clean saved board with its own Wear depth: off the line, the row shows; moving nothing writes nothing', () => {
    const clean = standBoard({ surfaceStyle: 'clean', surfaceWear: 0.5, wearIn: 0.015 });
    load(clean);
    expect(JSON.stringify(P.brickSettings)).toBe(JSON.stringify(clean));
    expect(shown('brickWearInRow')).toBe(true);
    expect(shown('brickSurfaceWearRow')).toBe(false);
  });
  it('only the user moving the Wear puts it on the line: both written, the old row goes', () => {
    load(OFF);
    fire('brickSurfaceWearSlider', 0.6, 'change');
    expect([P.brickSettings.surfaceWear, P.brickSettings.wearIn]).toEqual([0.6, 0.024]);
    expect(shown('brickWearInRow')).toBe(false);
  });
  it('a saved legacy board (no stand model): Wear depth is not read there, the row never shows, the values untouched', () => {
    const legacy = { ...clone(DEFAULT.brickSettings), heightModel: 'legacy', surfaceStyle: 'weathered', surfaceWear: 0.7, wearIn: 0 };
    load(legacy);
    expect(JSON.stringify(P.brickSettings)).toBe(JSON.stringify(legacy));
    expect(shown('brickWearInRow')).toBe(false);
    expect(shown('brickSurfaceWearRow')).toBe(true);
  });
});

describe('a saved board on the line hides the old row', () => {
  it('Weathered 0.5 / 0.02, 1 / 0.04, a slider pair 0.35 / 0.014 and a new board (Clean, no depth): the Wear alone', () => {
    for (const pair of [{ surfaceStyle: 'weathered', surfaceWear: 0.5, wearIn: 0.02 }, { surfaceStyle: 'weathered', surfaceWear: 1, wearIn: 0.04 },
      { surfaceStyle: 'weathered', surfaceWear: 0.35, wearIn: 0.04 * 0.35 }, {}]) {
      const s = standBoard(pair);
      load(s);
      expect(JSON.stringify(P.brickSettings), JSON.stringify(pair)).toBe(JSON.stringify(s));
      expect(shown('brickWearInRow'), JSON.stringify(pair)).toBe(false);
    }
    expect(shown('brickTopRoundRow')).toBe(true); // (the stand board's Top rounding row is not the retired one)
  });
  it('the merged slider keeps the Wear row\'s id and icon key (brick-setting-icons matches brickSurfaceWearRow)', () => {
    expect($('brickSurfaceWearRow').contains($('brickSurfaceWearSlider'))).toBe(true);
    expect(BP.BRICK_SETTING_OF.brickSurfaceWearRow).toBe('surfaceWear');
  });
});

describe('Finish is the ONE row (the Surface row retired 2026-12-29: Finish New | Weathered, Wear under it)', () => {
  const rowsOfAll = () => Object.values(BRICK_TAB_SECTIONS).flatMap((d) => d.sections.flatMap((x) => x.rows));
  const hash = (s) => createHash('sha1').update(JSON.stringify({ s, mask: brickMaskOptions(s), pass: brickPassFieldsOf(s) })).digest('hex').slice(0, 12);
  it('no Surface row anywhere: not declared in any tab (the card and the editor build from them), not in the markup, no Surface chips', () => {
    expect(rowsOfAll()).not.toContain('brickSurfaceStyleRow');
    expect($('brickSurfaceStyleRow')).toBeNull();
    expect($('brickSurfaceStyleToggle')).toBeNull();
    expect(document.querySelectorAll('[id^="brickSurfaceStyle_"]')).toHaveLength(0);
  });
  it('Finish is declared once, in Brick top, shown in Easy (an easy row) and in Full (a Full section shows all its rows), Wear under it', () => {
    const top = BRICK_TAB_SECTIONS.general.sections.find((x) => x.id === 'top');
    expect(top.rows.slice(0, 2)).toEqual(['brickFinishRow', 'brickSurfaceWearRow']);
    expect(top.easyRows).toContain('brickFinishRow');
    expect(rowsOfAll().filter((r) => r === 'brickFinishRow')).toHaveLength(1);
    expect(tierOf($('brickFinish_new'))).toBe('easy');
    expect($('brickFinish_weathered')).not.toBeNull();
  });
  it('Wear shows only under Weathered (a Finish tap moves it), a Custom Weathered board keeps it', () => {
    load(standBoard({ surfaceStyle: 'clean', surfaceWear: 0.5, wearIn: 0 }));
    expect(shown('brickSurfaceWearRow')).toBe(false);
    BP.setFinish('weathered', 'surface');
    expect(shown('brickSurfaceWearRow')).toBe(true);
    BP.setFinish('new', 'surface');
    expect(shown('brickSurfaceWearRow')).toBe(false);
    load(standBoard({ surfaceStyle: 'weathered', surfaceWear: 0.3, wearIn: 0.03 })); // Custom: no chip lit
    expect(shown('brickSurfaceWearRow')).toBe(true);
    expect(shown('brickWearInRow')).toBe(true);
    expect(document.querySelector('#brickFinishToggle .active')).toBeNull();
    expect($('brickFinishNote').textContent).toBe(BP.FINISH_CUSTOM_NOTE);
    expect(BP.FINISH_CUSTOM_NOTE).not.toMatch(/Surface/);
  });
  it('a saved Weathered board and a saved Clean board load, sync and lay exactly as before (settings + lay inputs pinned)', () => {
    for (const [b, want] of [[standBoard({ surfaceStyle: 'weathered', surfaceWear: 0.5, wearIn: 0.02 }), 'WEATHERED'], [standBoard({ surfaceStyle: 'clean', surfaceWear: 0.5, wearIn: 0 }), 'CLEAN']]) {
      const before = JSON.stringify(b);
      load(b);
      expect(JSON.stringify(P.brickSettings)).toBe(before);
      // re-pinned (settings-overlap): the mask options carry the ONE Accent lift (accentLiftIn: the rule's step, 0.025 at Height
      // 0.125) and DEFAULT's accents no longer carry a levelIn -- neither board lays an accent, so their carve is the same
      // re-pinned (ornament-families 2026-12-31): the settings carry frameOrnaments (null: no pick) -- MEASURED, without that key
      // the hashes are the ones before (e2f7ae7d9618 / 82f0532d4590)
      // re-pinned (batch-1231c): + sill-size's frameSillSizeIn (a DEFAULT key, corners-row-curve-ends) -- MEASURED, without it the
      // hashes are ornament-families' 2d51a5f53a42 / 375e51137702
      // re-pinned (bricks-ui-cleanup item 14, 2027-01-01): DEFAULT no longer carries invert (the Height is signed) -- MEASURED, with
      // invert: false put back after reliefIn the hashes are the ones before (4c43ea37e72f / a265538e36c5)
      expect(hash(P.brickSettings), want).toBe({ WEATHERED: '3b155de4f857', CLEAN: '326c0cdde8ff' }[want]);
    }
  });
});
