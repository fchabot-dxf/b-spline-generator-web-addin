/**
 * The Anatomy and Plant panels' "Over features below" row (Fred 2026-12-27; core/noise/texture-over.js): the cross-type row's
 * label (core/frame-labels.js UI_LABELS.overFeaturesBelow, also main/layer-stack.js FEATURE_CARD_ROWS 'over'), Cover / Intersect,
 * the sidebar's segmented buttons (main/control-groups.js type 'choice'), shown while the texture is picked, Full tier; a pick
 * writes P.anatomyOver / P.plantOver; the section's Reset puts it back; a new board starts on Intersect, an absent key (a saved
 * board) reads Cover (MIGRATIONS 'texture-over-cover' writes it). On the palette's own markup with the real sidebar tree; mocks as tests/plant-panel.test.js.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn(), sculptClear: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/terrain.js', () => ({ resolveGrid: vi.fn(() => ({ nx: 10, nz: 10 })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', () => ({
  runMigrations: vi.fn(),
  editorRestoreSvg: vi.fn(() => ''),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { panelResetKeys } from '../bspline-frame-builder/b-spline-gen/html/main/panel-reset.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { applyParam } from '../bspline-frame-builder/b-spline-gen/html/main/param-manager.js';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { populatePlantSelect, syncPlantUI } from '../bspline-frame-builder/b-spline-gen/html/main/plant-ui.js';
import { populateAnatomySelect, syncAnatomyUI } from '../bspline-frame-builder/b-spline-gen/html/main/anatomy-ui.js';
import { bindControlChoices } from '../bspline-frame-builder/b-spline-gen/html/main/control-groups.js';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const panel = (key) => document.querySelector(`.cad-sidebar .panel.${key}`);
const shown = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return false; return true; };
const PANELS = [
  { name: 'Anatomy', panel: 'panel-anatomy', key: 'anatomyOver', pick: { anatomy: 'gaunt' }, none: { anatomy: 'none' }, row: '[data-anatomy-control="anatomyOver"]' },
  { name: 'Plant', panel: 'panel-plant', key: 'plantOver', pick: { plant: 'leaf-maple' }, none: { plant: 'none' }, row: '[data-plant-control="plantOver"]' },
];
const sync = () => { syncAnatomyUI(); syncPlantUI(); };

describe('the Anatomy and Plant panels: "Over features below"', () => {
  const saved = JSON.parse(JSON.stringify(P));
  const snapshot = vi.fn();
  beforeEach(() => {
    localStorage.clear();
    window.togglePanel = vi.fn();
    window.svgEditor = null;
    document.body.innerHTML = BODY;
    setPaintScheduler((cb) => cb());
    initSidebarTabs();
    populateAnatomySelect();
    populatePlantSelect();
    bindControlChoices({ applyParam, snapshot });
    snapshot.mockClear();
  });
  afterEach(() => {
    setPaintScheduler(null);
    for (const k of Object.keys(P)) delete P[k];
    Object.assign(P, JSON.parse(JSON.stringify(saved)));
    document.body.innerHTML = '';
  });

  for (const T of PANELS) {
    it(`${T.name}: the row is in the panel's Strength group with the cross-type label, Cover / Intersect buttons >= 28 px, Full tier`, () => {
      Object.assign(P, T.pick); delete P[T.key]; sync();
      const row = document.querySelector(T.row);
      expect(row, 'row').toBeTruthy();
      expect(panel(T.panel).contains(row)).toBe(true);
      expect(row.closest('[data-anatomy-group], [data-plant-group]').querySelector('.panel-header').textContent).toBe('Strength');
      expect(row.querySelector('.cad-label').textContent).toBe(UI_LABELS.overFeaturesBelow);
      expect(UI_LABELS.overFeaturesBelow).toBe('Over features below');
      expect(row.dataset.tier).toBe('full');
      const group = row.querySelector(`.segmented-group[role="group"][data-param="${T.key}"]`);
      expect(group.getAttribute('aria-label')).toBe('Over features below');
      expect(group.style.height).toBe('28px');
      expect(group.style.boxSizing).toBe('content-box');
      const btns = [...group.querySelectorAll('button')];
      expect(btns.map((b) => [b.dataset.value, b.textContent])).toEqual([['cover', 'Cover'], ['intersect', 'Intersect']]);
      expect(btns.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']); // absent = Cover
      expect(shown(row)).toBe(true);
      Object.assign(P, T.none); sync();
      expect(shown(row)).toBe(false); // no texture picked: nothing to choose
    });

    it(`${T.name}: a pick writes P.${T.key} (one undo step) and marks the button; the section's Reset covers the key`, () => {
      Object.assign(P, T.pick); delete P[T.key]; sync();
      const btn = (v) => document.querySelector(`${T.row} button[data-value="${v}"]`);
      btn('cover').click();
      expect(P[T.key]).toBeUndefined(); // already the board's: nothing written, no undo step
      expect(snapshot).not.toHaveBeenCalled();
      btn('intersect').click();
      expect(P[T.key]).toBe('intersect');
      expect(snapshot).toHaveBeenCalledTimes(1);
      expect(btn('intersect').classList.contains('active')).toBe(true);
      expect(btn('cover').getAttribute('aria-pressed')).toBe('false');
      expect(panelResetKeys(panel(T.panel))).toContain(T.key);
      expect(DEFAULT[T.key]).toBe('intersect'); // a NEW board's (a saved one's absent key reads Cover: MIGRATIONS 'texture-over-cover')
    });
  }
});
