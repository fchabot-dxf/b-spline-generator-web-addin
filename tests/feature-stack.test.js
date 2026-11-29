/**
 * The FEATURE stack (Fred 2026-11-27, the glossary in AGENTS.md section 6): a main row of the stack is a FEATURE, a row
 * inside one a LAYER. The words on screen follow it (the panel reads "Features", the add button "+ Add feature", in the
 * sidebar and in the editor); inner rows keep "layer". Stored keys never change (the branch id 'layers', P.layerOrder ...).
 * Real shapes: the real palette markup, the real sidebar tree (initSidebarTabs), the real stack (initLayerStack).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { initLayerStack, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs, SIDEBAR_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _resetLayerStackForTests();
  try { localStorage.clear(); } catch (_) { /* none */ }
});

/** The real sidebar + the real editor drawer markup, the stack wired over them. */
function mountPage() {
  const side = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<!-- Symbol Keyboard (Docked) -->'));
  document.body.innerHTML = `<div id="svgEditorModal" style="display:none"></div>${side}<div>${drawer}</div>`;
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  window.svgEditor = { _layers: [{ id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 }], _activeLayer: '0', pushState: vi.fn(), _notifyChange: vi.fn() };
  P.stlLayers = []; P.heightLayers = []; P.layerOrder = null;
  initSidebarTabs(document);
  initLayerStack();
}

describe('the words on screen: Features / + Add feature for the MAIN rows', () => {
  it('the sidebar branch reads "Features" (its id stays "layers": a device\'s saved open set and the matrix read it)', () => {
    mountPage();
    expect($('sidebarTab_layers').textContent).toBe('Features');
    expect(SIDEBAR_TABS.find((t) => t.id === 'layers').label).toBe('Features');
  });
  it('both add buttons read "+ Add feature"; each tile says "Add a <type> feature"', () => {
    mountPage();
    for (const id of ['layerStackAddBtn', 'editorLayerStackAddBtn']) {
      expect($(id).textContent, id).toContain('Add feature');
      expect($(id).textContent, id).not.toContain('Add layer');
    }
    expect($('layerStackAdd_draw').title).toBe('Add a Vector feature');
    expect($('editorLayerStackAdd_height').getAttribute('aria-label')).toBe('Add a Pixel feature');
  });
  it('the editor stack\'s head reads "Features"; its fold button and the sidebar count say feature', () => {
    mountPage();
    expect(document.querySelector('#editorLayerStack .ed-stack-title').textContent).toBe('Features');
    expect($('editorLayerStackFold').getAttribute('aria-label')).toBe('Fold the feature list');
    expect($('layerStackSummary').textContent).toBe('1 feature');
    expect($('editorStlNote').textContent).toContain('(Features)');
    // the Thicken line's handle and a feature's Stamp box speak of features
    expect(document.querySelector('#layerStackList [data-stack-key="thicken"] .layer-card-handle').title).toContain('features below it');
    expect(document.querySelector('#layerStackList [data-stack-key="layer:0"] .layer-card-enable').title).toBe('Stamp this feature into the surface (3D)');
  });
  // (a locked row's toast, "unlock it in Features": tests/layer-lock.test.js reads the real toast)
});
