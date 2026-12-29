/**
 * Fred 2026-12-28 (phone, Easy > Features, two chips "Features" and "Mesh Settings"): "Mesh setting, don't need that, no?" -- then
 * "remove the last chip too and just show the feature list". The Mesh settings SECTION (panel-stl) retired: its board-wide block
 * (#stlGlobal: Add Mesh, Browse 3D libraries, Fit new Meshes, the status / error lines, the total) is hosted FIRST in a Mesh's
 * card, a plain neutral block (main/layer-stack.js HOSTED section 'shared'), above the Mesh's own block, tinted (#stlActive in
 * it); no Mesh on the board, nothing about Mesh shows. The Add-Mesh sheet gains "Your file…" (the retired Add Mesh button's file route). The job timeline's Mesh step opens
 * the Features list on the first Mesh. Real palette markup, the real stack and panel, real binary STLs.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setStlStockReport } from '../bspline-frame-builder/b-spline-gen/html/core/stl/stock.js';
import { JOB_STEP_KINDS } from '../bspline-frame-builder/b-spline-gen/html/core/job-timeline.js';
import { SIDEBAR_TABS, branchSections } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { HOSTED, openLayerStackItem, stackItems } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { renderStlPanel, bindStlPanel, addStlFromBuffer, removeStlLayer, openStlAddSheet, _resetStlPanelForTests } from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import { openStlLibrarySheet } from '../bspline-frame-builder/b-spline-gen/html/main/stl-library-sheet.js';
import { SMITHSONIAN_SOURCE } from '../bspline-frame-builder/b-spline-gen/html/core/stl/smithsonian.js';
import { mountLayerStack } from './helpers/layer-stack-mount.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const tri = (a, b, c) => [...a, ...b, ...c];
function pyramidStl() {
  const A = [-5, -5, 0], B = [5, -5, 0], C = [5, 5, 0], D = [-5, 5, 0], T = [0, 0, 4];
  const soup = [tri(A, B, T), tri(B, C, T), tri(C, D, T), tri(D, A, T), tri(A, C, B), tri(A, D, C)].flat();
  const n = soup.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) dv.setFloat32(84 + t * 50 + 12 + k * 4, soup[t * 9 + k], true);
  return buf;
}
// the board-wide controls the retired section showed
const GLOBAL_IDS = ['stlAdd', 'stlBrowseSi', 'stlFile', 'stlFitOnInsert', 'stlStatus', 'stlErrors', 'stlTotal'];
const featureBlock = () => document.querySelector('#layerStackCard .layer-card-feature');
const saved = {};

describe('the palette and the declarations: no Mesh settings section', () => {
  it('the Features tab is the layer list alone; the page has no panel-stl; the panel body is parked in the list\'s park', () => {
    expect(branchSections(SIDEBAR_TABS.find((t) => t.id === 'layers'))).toEqual(['panel-layers']);
    document.body.innerHTML = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
    expect(document.querySelector('.panel-stl')).toBeNull();
    expect($('layerStackPark').contains($('stlLayerBody'))).toBe(true);
    expect($('stlLayerBody').getAttribute('data-job-lock')).toBe('stl'); // the job timeline's lock scope, kept
    expect(HOSTED.find((h) => h.content === 'stlGlobal')).toEqual({ content: 'stlGlobal', park: 'stlLayerBody', hosts: ['stl'], section: 'shared' });
  });
  it('the job timeline\'s Mesh step opens the Features list (no section to reveal now) on its first Mesh', () => {
    expect(JOB_STEP_KINDS.stl.opens).toEqual({ sidebar: 'panel-layers', stackType: 'stl' });
  });
});

describe('the board-wide block lives in a Mesh card\'s feature block', () => {
  beforeEach(() => {
    Object.assign(saved, { stl: P.stlLayers, w: P.widthIn, h: P.heightIn });
    P.widthIn = 7; P.heightIn = 9; delete P.stlLayers;
    document.body.innerHTML = '<div id="layerStackPark" hidden><div id="stlLayerBody" data-job-lock="stl"></div></div>';
    _resetStlPanelForTests();
    setStlStockReport({});
    renderStlPanel($('stlLayerBody'));
    bindStlPanel({}); mountLayerStack();
  });
  afterEach(() => {
    if (saved.stl === undefined) delete P.stlLayers; else P.stlLayers = saved.stl;
    P.widthIn = saved.w; P.heightIn = saved.h;
  });

  it('no Mesh on the board: the block is parked (hidden park), no card shows it', () => {
    expect($('stlGlobal')).not.toBeNull();
    for (const id of GLOBAL_IDS) expect($('stlGlobal').contains($(id)), id).toBe(true);
    expect($('stlLayerBody').contains($('stlGlobal'))).toBe(true);
    expect($('layerStackCard').contains($('stlGlobal'))).toBe(false);
  });

  it('a Mesh selected: the board-wide block FIRST, plain and neutral, then the Mesh\'s own block, tinted; gone with the last Mesh', () => {
    const rec = addStlFromBuffer(pyramidStl(), 'a.stl');
    const F = featureBlock();
    expect(F).not.toBeNull();
    expect(F.closest('[data-stack-type]').dataset.stackType).toBe('stl');
    const shared = $('stlGlobal').parentElement;
    expect(shared.classList.contains('layer-card-shared')).toBe(true);
    expect(shared.nextElementSibling).toBe(F); // shared settings ABOVE the Mesh's own (coordinator for Fred 2026-12-28)
    expect(shared.classList.contains('section-themed')).toBe(false); // plain, neutral: no theme tokens
    expect(shared.getAttribute('style')).toBeNull();
    expect($('stlGlobal').hidden).toBe(false);
    expect(F.querySelector(':scope > .layer-card-body').contains($('stlActive'))).toBe(true); // this Mesh's settings in its block
    expect(F.classList.contains('section-themed') && F.classList.contains('layer-card-own')).toBe(true); // tinted in its theme
    expect(shared.querySelector('.stl-global-title').textContent).toBe('All Meshes');
    expect(shared.querySelector('.stl-global-note').textContent).toBe('applies to every Mesh');
    expect($('stlGlobal').getAttribute('data-job-lock')).toBe('stl'); // the timeline's Mesh lock reaches it in the card too
    // one block, one place: never copied
    expect(document.querySelectorAll('#stlGlobal')).toHaveLength(1);
    removeStlLayer(rec.id);
    expect($('layerStackCard').contains($('stlGlobal'))).toBe(false);
    expect($('stlLayerBody').contains($('stlGlobal'))).toBe(true);
    expect(document.querySelector('.layer-card-shared')).toBeNull();
  });

  it('two Meshes: whichever is selected, its card hosts the block; the job timeline\'s Mesh step selects the first Mesh', async () => {
    const a = addStlFromBuffer(pyramidStl(), 'a.stl');
    const b = addStlFromBuffer(pyramidStl(), 'b.stl');
    const sharedOf = (id) => document.querySelector(`#layerStackCard [data-stl-card="${id}"]`)?.previousElementSibling;
    expect(sharedOf(b.id)?.contains($('stlGlobal'))).toBe(true);
    openLayerStackItem(`stl:${a.id}`);
    expect(sharedOf(a.id)?.contains($('stlGlobal'))).toBe(true);
    openLayerStackItem(`stl:${b.id}`);
    const { openJobStepTarget } = await import('../bspline-frame-builder/b-spline-gen/html/main/job-timeline-open.js');
    await openJobStepTarget({ kind: 'stl' }, JOB_STEP_KINDS.stl.opens);
    const first = stackItems().find((i) => i.type === 'stl');
    expect(document.querySelector('#layerStackCard [data-card-key]').dataset.cardKey).toBe(first.key);
  });
});

describe('the Add-Mesh sheet adds an own file (the retired Add Mesh button\'s route)', () => {
  const fetchImpl = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
  afterEach(() => { for (const o of document.querySelectorAll('.cad-modal-overlay')) o.remove(); });
  it('with onFile: a "Your file…" button in the header closes the sheet, then runs it; without: no button', () => {
    document.body.innerHTML = '';
    openStlLibrarySheet({ source: SMITHSONIAN_SOURCE, fetchImpl, onPick: vi.fn() });
    expect($('stlLibFile')).toBeNull();
    $('stlLibraryOverlay').remove();
    const onFile = vi.fn(() => expect($('stlLibraryOverlay')).toBeNull()); // the sheet is gone first
    openStlLibrarySheet({ source: SMITHSONIAN_SOURCE, fetchImpl, onPick: vi.fn(), onFile });
    const btn = $('stlLibFile');
    expect(btn.closest('.stl-lib-header')).not.toBeNull();
    expect(btn.textContent).toBe('Your file…');
    expect(btn.querySelector('svg')).not.toBeNull(); // its Lucide picture (folder-open)
    btn.click();
    expect(onFile).toHaveBeenCalledTimes(1);
  });
  it('the app\'s sheet (openStlAddSheet, the + Add feature > Mesh tile) opens the panel\'s own file input, parked or not', () => {
    document.body.innerHTML = '<div id="stlLayerBody"></div>';
    _resetStlPanelForTests();
    renderStlPanel($('stlLayerBody'));
    const click = vi.spyOn($('stlFile'), 'click').mockImplementation(() => {});
    const realFetch = globalThis.fetch;
    globalThis.fetch = fetchImpl;
    try {
      openStlAddSheet();
      $('stlLibFile').click();
      expect(click).toHaveBeenCalledTimes(1);
    } finally { globalThis.fetch = realFetch; }
  });
});
