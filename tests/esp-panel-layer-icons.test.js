/**
 * ESP panel Layers list: each row carries the SAME picture the sidebar / editor row draws (layer-stack.js: a feature's
 * featureIconSvg, an inner layer's chip, LAYER_CHIPS compact) as `svg` (+ `iconColor` = the chip's colour); a row whose chip is
 * empty has no `svg` key (esp32-lab espPanel.js list rows take svg / iconColor). Real shapes: the editor roster as the app keeps
 * it (a Vector, a generated lattice, brick parts), the editor's own list rendered, then read through the board's item reader.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { initLayerStack, refreshEditorStack, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { readControl } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-items.js';
import { editorPageItems } from '../bspline-frame-builder/b-spline-gen/html/main/esp-panel-editor.js';
import '../bspline-frame-builder/b-spline-gen/html/editor/editor-context-menu.js';

const $ = (id) => document.getElementById(id);
const DOM = '<div id="svgEditorModal" style="display:none"></div><div id="layerStackAddGrid"></div><div id="layerStackList"></div><div id="layerStackCard"></div><span id="layerStackSummary"></span>'
  + '<div id="editorMobileDrawer"><div id="editorDrawerContent"><div id="editorLayerStack" class="ed-stack"><div id="editorLayerStackTree"><div class="ed-stack-head"><button id="editorLayerStackPathToggle"></button><span id="editorLayerStackTitle"></span><span id="editorLayerStackCount"></span>'
  + '<div id="editorLayerStackAddGrid"></div><span id="editorLayerStackPathText"></span></div><div id="editorLayerStackList" class="layer-stack ed-stack-list" role="list"></div></div></div><div id="editorLayerProps"></div><div id="editorDrawerBody"></div></div></div>';
// the row's markup read back through the DOM the same way as the chip's, minus the per-draw clip-path counter (-c7 / -c9)
const norm = (markup) => { const d = document.createElement('div'); d.innerHTML = markup; return d.innerHTML.replace(/-c\d+\b/g, '-cN'); };
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = {};
beforeEach(() => {
  for (const k of KEYS) saved[k] = P[k];
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = DOM;
  window.svgEditor = { _layers: [
    { id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '1', name: 'Rails', visible: true, carve: true, depth: 0.15, profile: 'vbit', angle: 90, pattern: { id: 'lat1', layers: { rails: '1' } } },
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
    { id: '4', name: 'Brick frame', visible: true, carve: true, depth: 0.125, brickKind: 'frame' },
  ], _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), setMode: vi.fn() };
  P.stlLayers = []; P.heightLayers = []; P.layerOrder = null;
  initLayerStack();
  refreshEditorStack();
});
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _resetLayerStackForTests();
  setEditorTab('artwork');
});

describe('ESP Layers list rows wear the sidebar chip', () => {
  it('a feature row: svg = its feature icon as drawn; an inner layer row: svg + iconColor = its chip; an empty chip: no svg key', () => {
    editorPageItems('layers', 'artwork', null); // the page's list control, as the board builds it
    const { rows } = readControl('editorLayerStackList');
    const picks = [...$('editorLayerStackList').querySelectorAll('.layer-card-name, .ed-stack-sub-pick')];
    expect(rows.length).toBe(picks.length);
    let features = 0, withChip = 0, empty = 0;
    for (const pick of picks) {
      const row = rows.find((r) => r.id === pick.id);
      const isSub = !!pick.closest('.ed-stack-sub');
      const chip = isSub ? pick.querySelector('.ed-stack-sub-icon') : pick.closest('.layer-card-head').querySelector('.layer-card-icon');
      const svg = chip && chip.querySelector('svg');
      if (svg) {
        withChip++;
        if (!isSub) features++;
        expect(norm(row.svg), pick.id).toBe(norm(svg.outerHTML));
        const color = chip.style.color;
        if (color) expect(row.iconColor, pick.id).toBe(color);
      } else { empty++; expect(row, pick.id).not.toHaveProperty('svg'); expect(row, pick.id).not.toHaveProperty('iconColor'); }
    }
    expect(features).toBeGreaterThan(0); // a feature row with its icon
    expect(withChip).toBeGreaterThan(features); // and an inner layer with a chip (a brick part / a lattice kind)
    expect(empty).toBeGreaterThan(0); // and a row whose chip is empty
    // a second read of an unchanged list is equal (the clip-path counter does not leak: the board resends only changed rows)
    expect(readControl('editorLayerStackList')).toEqual({ rows, selected: expect.anything() });
    // the brick wall's chip is tinted: its colour travels
    expect(rows.some((r) => r.svg && r.iconColor)).toBe(true);
  });
});

describe('chipColorOf: the colour an inline chip style paints with', () => {
  it('resolves a var() from the style\'s own custom properties, else its fallback; none = the row\'s text colour', async () => {
    const { chipColorOf } = await import('../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js');
    expect(chipColorOf('--kind-rails: #123456; color: var(--kind-rails, #999999)')).toBe('#123456');
    expect(chipColorOf('color: var(--kind-contour, #abcdef)')).toBe('#abcdef');
    expect(chipColorOf('color: #c0834a')).toBe('#c0834a');
    expect(chipColorOf('--kind-nodes: #fff')).toBe('');
    expect(chipColorOf('')).toBe('');
  });
});
