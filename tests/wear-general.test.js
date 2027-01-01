/**
 * WEAR GENERAL (Fred 2027-01-01, "wear should be a general feature slider that applies to everything; remove layer-specific
 * wear"): ONE Wear slider, the Brick tab's General > Brick top (brickSettings.surfaceWear 0..1), always shown whatever the
 * Finish, drives the wear of every brick, stone and ornament of the board; the Wear depth row and its own field (wearIn) are
 * gone, a saved board's older wear fields (surface style, Wear depth) are folded into the one Wear on read and dropped when it
 * is moved. The REAL palette markup, the REAL brick panel (the lay stubbed), the app's own mask options (brickMaskOptions) and
 * mask style (brickMaskStyle), measured on the engine's brickTopHeight.
 * FAILS before: the Wear row hid on a New board and moving it wore nothing there (the style stayed Clean); Wear 0 on a Weathered
 * board still widened the shoulders and multiplied the chips; the Wear depth row and wearIn existed.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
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
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { tierOf } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { brickMaskStyle } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { styledSet, styledDetail, surfaceStyleById } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-surface-styles.js';
import { generateBricks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/engine.js';
import { brickTopHeight } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-profile.js';
import { pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import { brickSetById } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const fire = (id, value, type) => { const e = $(id); e.value = String(value); e.dispatchEvent(new Event(type, { bubbles: true })); };
const clone = (o) => JSON.parse(JSON.stringify(o));
const shown = (id) => !!$(id) && $(id).style.display !== 'none';
/** A board loaded as a project load / reload / undo does: P.brickSettings replaced whole, then announced (app-init.js). */
const load = (s) => { P.brickSettings = clone(s); document.dispatchEvent(new CustomEvent('brickSettingsRestored')); };
const newBoard = (over = {}) => ({ ...clone(DEFAULT.brickSettings), ...over });

// ---- the three kinds of piece the Wear must reach: a brick (Red brick), a stone (White rocks, wearWholeFace), an ornament tile
const board = [{ x: 0, y: 0 }, { x: 7, y: 0 }, { x: 7, y: 9 }, { x: 0, y: 9 }];
const midPiece = (set) => { const b = generateBricks({ boardOutline: board, set, seed: 3, scale: 1, suppression: 0, clumping: 0 }).bricks; return b[Math.floor(b.length / 2)]; };
const sq = [{ x: 0, y: 0 }, { x: 1.75, y: 0 }, { x: 1.75, y: 1.75 }, { x: 0, y: 1.75 }];
const ornament = { id: 't1', polygon: sq, kind: 'frame', heightOffset: 0, ornament: { id: 'bold_rosette', profile: 'rounded', relief: 'raised', up: { x: 0, y: -1 } } };
const DETAIL = (x, y) => 0.8 * Math.sin(x * 9.1) * Math.cos(y * 7.3); // a photo-detail stub with pits and bumps
const PIECES = { brick: [brickSetById(1), midPiece(brickSetById(1))], stone: [brickSetById(3), midPiece(brickSetById(3))], ornament: [brickSetById(1), ornament] };
/** One piece's heights on a grid, its set worn the way the app's mask wears it for the board's settings (or unstyled: null). */
function heights(kind, settings) {
  const [set, piece] = PIECES[kind];
  const style = settings ? brickMaskStyle(brickMaskOptions(settings)) : null;
  const s = style ? styledSet(set, style) : set, detail = style ? styledDetail(DETAIL, style) : DETAIL;
  const xs = piece.polygon.map((p) => p.x), ys = piece.polygon.map((p) => p.y);
  const out = [];
  for (let i = 1; i < 40; i++) for (let j = 1; j < 40; j++) {
    const x = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * i / 40, y = Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * j / 40;
    if (pointInPolygon(x, y, piece.polygon)) out.push(brickTopHeight(x, y, piece, s, 7, detail));
  }
  return out;
}
const maxDiff = (a, b) => a.reduce((m, v, k) => Math.max(m, Math.abs(v - b[k])), 0);

let saved;
beforeAll(() => {
  saved = P.brickSettings;
  P.brickSettings = newBoard();
  localStorage.clear();
  document.body.innerHTML = BODY;
  window.svgEditor = { setMode: () => {} };
  BP.initBrickPanel();
  BP.selectBrickRegion('wall');
});
afterAll(() => { P.brickSettings = saved; window.svgEditor = null; });

describe('one Wear, General\'s, always shown', () => {
  it('the Wear row is the Brick tab General\'s Brick top row; no layer tab declares a wear row', () => {
    const top = BRICK_TAB_SECTIONS.general.sections.find((s) => s.id === 'top');
    expect(top.rows).toContain('brickSurfaceWearRow');
    const wearRows = Object.entries(BRICK_TAB_SECTIONS).flatMap(([tab, t]) => t.sections.flatMap((s) => s.rows.filter((r) => /wear/i.test(r)).map((r) => `${tab}:${r}`)));
    expect(wearRows).toEqual(['general:brickSurfaceWearRow']);
  });
  it('Brick top is the Wear alone (the Finish row removed: ONE Wear slider), in Easy and Full', () => {
    const top = BRICK_TAB_SECTIONS.general.sections.find((s) => s.id === 'top');
    expect(top.rows).toEqual(['brickSurfaceWearRow']);
    expect(top.tier).toBeUndefined(); // (a section with no tier shows in Easy too)
    expect([tierOf($('brickSurfaceWear')), tierOf($('brickSurfaceWearSlider'))]).toEqual(['easy', 'easy']);
    expect($('brickFinishRow')).toBeNull();
    expect(document.querySelectorAll('[id^="brickFinish"]')).toHaveLength(0);
    expect(BP.BRICK_SETTING_OF.brickSurfaceWearRow).toBe('surfaceWear');
  });
  it('a New board shows it, at 0', () => {
    load(newBoard());
    expect(shown('brickSurfaceWearRow')).toBe(true);
    expect([$('brickSurfaceWearSlider').value, $('brickSurfaceWear').value]).toEqual(['0', '0']);
  });
  it('the old specific wear controls are gone from the DOM: the only wear controls are the one Wear\'s', () => {
    for (const id of ['brickWearInRow', 'brickWearIn', 'brickWearInSlider']) expect($(id)).toBeNull();
    const ids = [...document.querySelectorAll('[id]')].map((n) => n.id).filter((id) => /wear/i.test(id)).sort();
    expect(ids).toEqual(['brickSurfaceWear', 'brickSurfaceWearRow', 'brickSurfaceWearSlider']);
    expect('wearIn' in DEFAULT.brickSettings).toBe(false);
    expect('surfaceStyle' in DEFAULT.brickSettings).toBe(false);
    expect(DEFAULT.brickSettings.surfaceWear).toBe(0);
  });
});

describe('the one slider drives bricks, stones and ornaments together', () => {
  it('on a New board, Wear 0.8 wears all three (and the stand top\'s texture depth follows)', () => {
    load(newBoard());
    const before = Object.fromEntries(Object.keys(PIECES).map((k) => [k, heights(k, P.brickSettings)]));
    fire('brickSurfaceWearSlider', 0.8, 'change');
    expect(P.brickSettings.surfaceWear).toBe(0.8);
    for (const k of Object.keys(PIECES)) expect(maxDiff(before[k], heights(k, P.brickSettings)), k).toBeGreaterThan(0.005);
    expect(brickMaskOptions(P.brickSettings).wearIn).toBe(0.032);
  });
  it('more Wear wears each of them more', () => {
    load(newBoard());
    const plain = Object.fromEntries(Object.keys(PIECES).map((k) => [k, heights(k, null)]));
    fire('brickSurfaceWearSlider', 0.3, 'change');
    const low = Object.fromEntries(Object.keys(PIECES).map((k) => [k, maxDiff(plain[k], heights(k, P.brickSettings))]));
    fire('brickSurfaceWearSlider', 1, 'change');
    for (const k of Object.keys(PIECES)) expect(maxDiff(plain[k], heights(k, P.brickSettings)), k).toBeGreaterThan(low[k]);
  });
});

describe('Wear 0 = zero wear everywhere', () => {
  it('a Weathered board set to 0: every brick, stone and ornament is exactly the set as declared, no texture depth', () => {
    load(newBoard());
    fire('brickSurfaceWearSlider', 0.5, 'change');
    fire('brickSurfaceWearSlider', 0, 'change');
    const o = brickMaskOptions(P.brickSettings);
    expect(brickMaskStyle(o)).toBe(surfaceStyleById('clean'));
    expect(o.wearIn).toBe(0);
    for (const k of Object.keys(PIECES)) expect(maxDiff(heights(k, null), heights(k, P.brickSettings)), k).toBe(0);
  });
  it('a saved Weathered board (its older fields) set to 0: the same, and its older fields are dropped', () => {
    load(newBoard({ surfaceStyle: 'weathered', surfaceWear: 0.7, wearIn: 0.03 }));
    fire('brickSurfaceWear', 0, 'change');
    expect('surfaceStyle' in P.brickSettings || 'wearIn' in P.brickSettings).toBe(false);
    for (const k of Object.keys(PIECES)) expect(maxDiff(heights(k, null), heights(k, P.brickSettings)), k).toBe(0);
  });
});

describe('a saved board still loads, its older wear folded into the one Wear', () => {
  it('a saved Clean board (which stored Wear 0.5 and a Wear depth) reads Wear 0: unworn, as it looked', () => {
    const board = newBoard({ surfaceStyle: 'clean', surfaceWear: 0.5, wearIn: 0.03 });
    load(board);
    expect(JSON.stringify(P.brickSettings)).toBe(JSON.stringify(board)); // a load writes nothing
    expect($('brickSurfaceWear').value).toBe('0');
    expect(brickMaskOptions(P.brickSettings)).toMatchObject({ surfaceStyle: 'clean', surfaceWear: 0, wearIn: 0 });
    expect(P.brickSettings.wearIn).toBe(0.03); // (read, never rewritten on load)
  });
  it('a saved Weathered board reads its own Wear; its own Wear depth is dropped for the Wear\'s', () => {
    load(newBoard({ surfaceStyle: 'weathered', surfaceWear: 0.7, wearIn: 0.01 }));
    expect($('brickSurfaceWear').value).toBe('0.7');
    expect(brickMaskOptions(P.brickSettings)).toMatchObject({ surfaceStyle: 'weathered', surfaceWear: 0.7, wearIn: 0.028 });
  });
  it('setWear (the weekly boards\' setter, the Finish API gone) writes the one Wear as the slider does, the slider follows', () => {
    load(newBoard({ surfaceStyle: 'weathered', surfaceWear: 0.7, wearIn: 0.01 }));
    BP.setWear(0.5);
    expect([P.brickSettings.surfaceWear, $('brickSurfaceWear').value, 'surfaceStyle' in P.brickSettings, 'wearIn' in P.brickSettings]).toEqual([0.5, '0.5', false, false]);
    BP.setWear(0);
    expect([P.brickSettings.surfaceWear, $('brickSurfaceWear').value]).toEqual([0, '0']);
  });
});
