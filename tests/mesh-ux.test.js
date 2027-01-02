/**
 * MESH-UX (Fred 2026-12-27, STL-REVIEW.md): the Mesh card's Easy set, the 3D drag grabbing only an open Mesh, a new Mesh fitting the
 * carve depth by default (a saved board keeps off), the sheet's own-file entry, and one error line when every library fails.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { P, DEFAULT, NEW_BOARD_ONLY_KEYS, loadLastSession, setLastResult, lastResult } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { runMigrations, MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import {
  STL_CONTROLS, STL_GROUPS, STL_ACTIONS, renderStlPanel, addStlFromSoup, activeStlLayer, toggleStlCard, openStlId, openStlAddSheet,
  bindStlPanel, _resetStlPanelForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import { tierOf, CONTROL_SELECTOR, stampTiers } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { StlGizmoController } from '../bspline-frame-builder/b-spline-gen/html/core/preview/stl-gizmo.js';
import { ghostState } from '../bspline-frame-builder/b-spline-gen/html/core/stl/ghost.js';
import { STL_LIBRARIES, LIBRARY_OPS } from '../bspline-frame-builder/b-spline-gen/html/core/stl/libraries.js';
import { _resetNasaCatalogForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/nasa.js';
import { openStlLibrarySheet } from '../bspline-frame-builder/b-spline-gen/html/main/stl-library-sheet.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { _resetStlCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';

const tri = (a, b, c) => [...a, ...b, ...c];
const pyramid = () => {
  const A = [-5, -5, 0], B = [5, -5, 0], C = [5, 5, 0], D = [-5, 5, 0], T = [0, 0, 4];
  return Float32Array.from([tri(A, B, T), tri(B, C, T), tri(C, D, T), tri(D, A, T), tri(A, C, B), tri(A, D, C)].flat());
};
const $ = (id) => document.getElementById(id);
const flush = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const saved = {};
let savedResult;
const surface = () => { const { nx, nz } = resolveGrid(7, 9, 0.1); const f = new Float32Array(nx * nz).fill(0.5); setLastResult({ cleanHeights: f, heights: f, nx, nz }); };
beforeEach(() => {
  savedResult = lastResult; P.spacing = 0.1; surface();
  Object.assign(saved, { stl: P.stlLayers, w: P.widthIn, h: P.heightIn, fit: P.stlFitOnInsert, carve: P.carveZ });
  P.widthIn = 7; P.heightIn = 9; P.carveZ = 1.5; P.stlLayers = [];
  document.body.innerHTML = '<div id="stlLayerBody"></div>';
  _resetStlPanelForTests(); _resetStlCachesForTests(); _resetNasaCatalogForTests(); // (the catalog is kept for the session: a test that loaded it must not feed the next)
});
afterEach(() => {
  P.stlLayers = saved.stl; P.widthIn = saved.w; P.heightIn = saved.h; P.carveZ = saved.carve; P.stlFitOnInsert = saved.fit;
  for (const o of document.querySelectorAll('.cad-modal-overlay')) o.remove();
  localStorage.clear(); vi.useRealTimers(); setLastResult(savedResult);
});

describe('1. the Mesh card in Easy: its rows declare their tier in the three tables', () => {
  const keyOf = (e) => e.id || e.getAttribute('data-stl-choice') || e.getAttribute('data-control-help');
  it('every group / control / action declares easy or full', () => {
    for (const row of [...STL_GROUPS, ...STL_CONTROLS, ...STL_ACTIONS]) expect(['easy', 'full'], row.id).toContain(row.tier);
  });
  it('Easy keeps exactly X, Y, Size, Depth, Fit to carve depth, Edit base model (MESH-SANDBOX: Lay flat moved into it), Remove here (Raised / Carved is the Relief row of the card, below); the rest is Full', () => {
    renderStlPanel($('stlLayerBody'));
    const root = $('stlActive');
    const easy = [...root.querySelectorAll(CONTROL_SELECTOR)].filter((c) => tierOf(c, root) === 'easy').map(keyOf).sort();
    expect(easy).toEqual(['stlEditBase', 'stlFit', 'stlRemove', 'stl:zScale', 'stl_posX', 'stl_posXSlider', 'stl_posY', 'stl_posYSlider',
      'stl_scale', 'stl_scaleSlider', 'stl_zScale', 'stl_zScaleSlider'].sort());
  });
  it('stampTiers marks the full rows (one mechanism): Z, Rotate sliders, Crop, Detail, Base on surface, the ghost box are hidden in Easy', () => {
    renderStlPanel($('stlLayerBody'));
    for (const id of ['stl_posZField', 'stl_rotZField', 'stl_blendField', 'stl_cropFalloffWidthField', 'stlSnap', 'stlCentre', 'stlStored']) {
      expect($(id).closest('[data-tier="full"]'), id).toBeTruthy();
    }
    for (const id of ['stl_posXField', 'stl_scaleField', 'stl_zScaleField', 'stlFit', 'stlEditBase', 'stlRemove']) {
      expect($(id).closest('[data-tier="full"]'), id).toBeNull();
    }
    expect(typeof stampTiers).toBe('function');
  });
});

describe('1b. the Mesh card rows above the groups', () => {
  it('Relief (Raised / Carved) stays Easy; Strength, Z offset, Soften edges and Ground under it are Full for a Mesh', async () => {
    const { FEATURE_CARD_ROWS } = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    const tier = (id) => (FEATURE_CARD_ROWS.find((r) => r.id === id).tier || {}).stl || 'easy';
    expect(tier('relief')).toBe('easy');
    for (const id of ['strength', 'zOffset', 'soften', 'ground']) expect(tier(id), id).toBe('full');
  });
});

describe('2. the 3D gizmo grabs only an open Mesh', () => {
  const ghost = (id, x) => ({ id, place: { x, y: 0, z: 0, rotZ: 0, baseZ: 0 }, positions: Float32Array.from([x - 1, -1, 0, x + 1, 1, 1]) });
  const rig = (activeId) => {
    const view = { draw() {}, preview() {}, setObjects() {}, wpp: () => 0.01 };
    const ctrl = new StlGizmoController({ view, pick: () => ({ kind: 'body', id: 'a', point: [0, 0, 0] }), ray: (cx, cy) => ({ origin: [cx * 0.1, -cy * 0.1, 50], dir: [0, 0, -1] }), isCoarse: () => true });
    ctrl.setHandlers({ commit: vi.fn(() => true), pick: vi.fn(), isLocked: () => false, activeId });
    ghostState.visible = true;
    ctrl.setGhosts([ghost('a', 0)], {});
    return ctrl;
  };
  it('no Mesh card open (activeId null): a press on the ghost is not consumed, so the view turns', () => {
    const ctrl = rig(() => null);
    expect(ctrl.tryHandleCanvasMousedown({ button: 0, clientX: 5, clientY: 5, preventDefault: vi.fn() })).toBe(false);
  });
  it('its card open: the same press drags the Mesh', () => {
    const ctrl = rig(() => 'a');
    expect(ctrl.tryHandleCanvasMousedown({ button: 0, clientX: 5, clientY: 5, preventDefault: vi.fn() })).toBe(true);
  });
  it('openStlId (what main.js hands the gizmo) is null with every card closed and the id once its card is open', () => {
    renderStlPanel($('stlLayerBody')); bindStlPanel();
    const a = addStlFromSoup(pyramid(), 'a');
    expect(activeStlLayer()).toBe(a);
    expect(openStlId()).toBe(a.id); // a new Mesh's card opens
    toggleStlCard(a.id);
    expect(openStlId()).toBeNull();   // closed: the active Mesh is still the first one, the open one is none
    toggleStlCard(a.id);
    expect(openStlId()).toBe(a.id);
  });
  it('main.js points the gizmo handler at openStlId, not at the first Mesh', () => {
    const src = readFileSync('bspline-frame-builder/b-spline-gen/html/main/main.js', 'utf8');
    expect(src).toMatch(/activeId:\s*\(\)\s*=>\s*openStlId\(\)/);
  });
});

describe('3. a new Mesh fits the carve depth; a board saved before keeps off', () => {
  it('a new board: stlFitOnInsert is on, and a Mesh added with it untouched is fitted (peak at the stock top)', () => {
    vi.useFakeTimers();
    expect(DEFAULT.stlFitOnInsert).toBe(true);
    P.stlFitOnInsert = DEFAULT.stlFitOnInsert;
    renderStlPanel($('stlLayerBody')); bindStlPanel();
    addStlFromSoup(pyramid(), 'a');
    vi.advanceTimersByTime(500);
    expect(activeStlLayer().zScale).not.toBe(1);
  });
  it('the key is new-board-only: a saved session without it loads it absent and MIGRATIONS writes the old behaviour (off)', () => {
    expect(NEW_BOARD_ONLY_KEYS).toContain('stlFitOnInsert');
    expect(MIGRATIONS.some((m) => m.id === 'stl-fit-on-insert-legacy')).toBe(true);
    localStorage.setItem('splineGenLastSession', JSON.stringify({ P: { widthIn: 7, heightIn: 9, terrainFit: 'fill' }, preDelta: null, postDelta: null, extraThickenThinMask: null }));
    P.stlFitOnInsert = true; // what a fresh DEFAULT holds
    expect(loadLastSession()).toBe(true);
    expect('stlFitOnInsert' in P).toBe(false);
    runMigrations();
    expect(P.stlFitOnInsert).toBe(false);
  });
  it('a board that saved the box (on or off) keeps what it saved', () => {
    for (const v of [true, false]) { const p = { stlFitOnInsert: v }; runMigrations(p); expect(p.stlFitOnInsert).toBe(v); }
  });
  it('a saved board adds a Mesh as before (Depth 1), and a Mesh already on it is never rescaled by the load', () => {
    vi.useFakeTimers();
    localStorage.setItem('splineGenLastSession', JSON.stringify({ P: { widthIn: 7, heightIn: 9, terrainFit: 'fill' } }));
    loadLastSession(); runMigrations();
    renderStlPanel($('stlLayerBody')); bindStlPanel();
    addStlFromSoup(pyramid(), 'a');
    vi.advanceTimersByTime(500);
    expect(activeStlLayer().zScale).toBe(1);
  });
});

describe('5. the sheet\'s own-file entry is declared in LIBRARY_OPS.local and shown by the sheet (one button: "Your file…")', () => {
  const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  const ok = async () => json({ response: { rows: [], rowCount: 0 }, total: 0, items: [] });
  it('the declared entry exists and the button reads it', () => { expect(LIBRARY_OPS.local.deviceEntry.id).toBe('stlLibFile'); });
  it('the sheet shows it when the opener gives onFile; pressing it closes the sheet and runs the file import', async () => {
    const onFile = vi.fn();
    openStlLibrarySheet({ libraries: STL_LIBRARIES, fetchImpl: ok, onPick: vi.fn(), onFile });
    await flush();
    const b = $(LIBRARY_OPS.local.deviceEntry.id);
    expect(b && b.textContent).toBe(LIBRARY_OPS.local.deviceEntry.text);
    expect(document.querySelectorAll('#stlLibraryOverlay button[title="' + LIBRARY_OPS.local.deviceEntry.title + '"]').length).toBe(1); // one own-file button
    b.click();
    expect(onFile).toHaveBeenCalledTimes(1);
    expect($('stlLibraryOverlay')).toBeNull();
  });
  it('the panel hands the sheet its own file input: the + menu sheet opens the existing import', async () => {
    renderStlPanel($('stlLayerBody')); bindStlPanel();
    const click = vi.spyOn($('stlFile'), 'click');
    openStlAddSheet();
    await flush();
    $(LIBRARY_OPS.local.deviceEntry.id).click();
    expect(click).toHaveBeenCalledTimes(1);
  });
  it('no onFile: no button (the sheet as before)', async () => {
    openStlLibrarySheet({ libraries: STL_LIBRARIES, fetchImpl: ok, onPick: vi.fn() });
    await flush();
    expect($(LIBRARY_OPS.local.deviceEntry.id)).toBeNull();
  });
});

describe('7. every library fails: the error shows once', () => {
  it('all three libraries down: each is named once in the notes, the status line does not repeat one', async () => {
    const down = vi.fn(async () => { throw new Error('Failed to fetch'); });
    openStlLibrarySheet({ libraries: STL_LIBRARIES, fetchImpl: down, onPick: vi.fn() });
    await flush();
    const status = $('stlLibStatus').textContent, notes = $('stlLibNotes').textContent;
    expect(notes.length).toBeGreaterThan(0);
    const bits = notes.split(/(?<=\.)\s*/).filter(Boolean);
    for (const b of bits) expect(status.includes(b.trim()), `${b} repeated in the status`).toBe(false);
    expect($('stlLibStatus').classList.contains('stl-error')).toBe(true);
  });
});

describe('4. touch targets', () => {
  it('a coarse pointer gives every Mesh-card checkbox a >= 28 px box from the one shared rule', () => {
    const css = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
    expect(css).toMatch(/@media \(pointer: coarse\) \{ \.photo-layer-check input\[type=checkbox\] \{ width: var\(--touch-target-min, 28px\)/);
  });
});

describe('6. wording', () => {
  it('the stock warning, loading card and stale-import line say Mesh', async () => {
    const { stlStockMessage } = await import('../bspline-frame-builder/b-spline-gen/html/core/stl/stock.js');
    expect(stlStockMessage({ count: 2, maxOver: 0.1, maxUnder: 0, carveZ: 1.5 })).toMatch(/This Mesh rises/);
    const { LOADING_STAGES } = await import('../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js');
    expect(LOADING_STAGES.stl.label()).toBe('reading the Mesh'); // a function since mesh-worker (its step)
  });
});

describe('8. selecting a Mesh row puts its settings in the main card, open', () => {
  it('X, Y, Size and Depth are visible (not behind a folded group) inside the Mesh card and edit that Mesh', async () => {
    const { mountLayerStack } = await import('./helpers/layer-stack-mount.js');
    renderStlPanel($('stlLayerBody')); bindStlPanel({ onChange: () => {}, refreshGhosts: () => {} }); mountLayerStack();
    const a = addStlFromSoup(pyramid(), 'a');
    const { openLayerStackItem } = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    openLayerStackItem(`stl:${a.id}`);
    const card = document.getElementById('layerStackCard');
    for (const id of ['stl_posX', 'stl_posY', 'stl_scale', 'stl_zScale', 'stlFit', 'stlEditBase']) {
      const e = card.querySelector(`#${id}`);
      expect(e, id).toBeTruthy();
      expect(e.closest('.collapsed'), `${id} sits in a folded group`).toBeNull();
    }
    const box = card.querySelector('#stl_scale');
    box.value = '0.5'; box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(activeStlLayer().scale).toBe(0.5);
  });
});
