/**
 * FOLDS TOGGLE IN PLACE (coordinator for Fred 2027-01-01, "clicks don't take"): a Features card's fold tap -- a card group's head,
 * the feature block's head, the layer section's head -- rebuilt the whole card through refreshLayerStack, ~2 s a tap on a brick
 * board (measured: stampTiers' per-ancestor querySelectorAll, 2.5 s of a 2.6 s tap). Now the tap flips the fold in place
 * (main/fold-toggle.js setFoldInPlace): no refresh, the head and the body stay the same nodes, the state stays in the same maps
 * (a later refresh draws the same fold). And stampTiers asks the DOM once per panel, not once per ancestor per row.
 * Real shapes: the real palette markup (sidebar + editor drawer), the brick sections as the app builds them, an editor roster.
 */
import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';
import { applyBrickTabSections } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';
import { stampTiers } from '../bspline-frame-builder/b-spline-gen/html/main/easy-mode.js';
import { FOLD_LOOKS } from '../bspline-frame-builder/b-spline-gen/html/main/fold-toggle.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder', 'brickSettings'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
const settle = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let off = null;
// the stack refreshes once its background loads land (initEditorStack): land them before counting a tap's refreshes
beforeAll(async () => {
  await import('../bspline-frame-builder/b-spline-gen/html/main/height-panel.js');
  await import('../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js');
  await import('../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js');
});
afterEach(() => {
  if (off) { off(); off = null; }
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  S._resetLayerStackForTests();
  setEditorTab('artwork');
});

function mount() {
  const side = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<!-- Symbol Keyboard (Docked) -->'));
  document.body.innerHTML = `<div id="svgEditorModal" style="display:none"></div>${side}<div>${drawer}</div>`;
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  window.svgEditor = { _layers: [
    { id: '3', name: 'Wall', visible: true, carve: true, depth: 0.125, brickKind: 'wall' },
    { id: '4', name: 'Brick frame', visible: true, carve: true, depth: 0.125, brickKind: 'frame' },
  ], _activeLayer: '3', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), setMode: vi.fn(), open: vi.fn() };
  P.stlLayers = []; P.heightLayers = []; P.layerOrder = null; P.brickSettings = { ...(saved.brickSettings || {}) };
  initSidebarTabs(document);
  applyBrickTabSections('general', document);
  S.initLayerStack();
}
const card = () => $('layerStackCard').querySelector('[data-card-key]');
/** refreshLayerStack's runs while `fn` runs (each tells the selection outline first: onStackSelectionShown). */
async function refreshesDuring(fn) {
  let n = 0;
  off = S.onStackSelectionShown(() => { n++; });
  await fn();
  await settle();
  off(); off = null;
  return n;
}

describe('a fold tap on the Features card: in place, no rebuild', () => {
  it('a card group\'s head: its group folds and unfolds, no refreshLayerStack, the same head / body / card nodes', async () => {
    mount();
    await S.selectSidebarRow('bricks', '3');
    await settle();
    const head = card().querySelector('[data-card-group-toggle="brick:wall_bricks"]');
    const grp = head.closest('[data-card-group]'), body = grp.querySelector('.layer-card-group-body'), c0 = card();
    const caret0 = head.querySelector('.layer-card-group-caret').innerHTML;
    expect(grp.classList.contains(FOLD_LOOKS.cardGroup.cls)).toBe(false);
    expect(await refreshesDuring(() => head.click())).toBe(0);
    expect(grp.classList.contains('is-folded')).toBe(true);
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(head.querySelector('.layer-card-group-caret').innerHTML).not.toBe(caret0); // the caret turned
    expect(card()).toBe(c0);
    expect(card().querySelector('[data-card-group-toggle="brick:wall_bricks"]')).toBe(head);
    expect(grp.querySelector('.layer-card-group-body')).toBe(body);
    expect(await refreshesDuring(() => head.click())).toBe(0);
    expect(grp.classList.contains('is-folded')).toBe(false);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(head.querySelector('.layer-card-group-caret').innerHTML).toBe(caret0);
  });
  it('the feature block\'s head and the layer section\'s head: their section folds in place, no refreshLayerStack', async () => {
    mount();
    await S.selectSidebarRow('bricks', '3');
    await settle();
    const c0 = card();
    const fHead = $('layerStackCardHead'), lHead = $('layerStackCardLayerHead');
    const fBody = fHead.parentElement.querySelector(':scope > .panel-body'), lBody = lHead.parentElement.querySelector(':scope > .panel-body');
    expect(await refreshesDuring(() => lHead.click())).toBe(0);
    expect(lHead.parentElement.classList.contains('collapsed')).toBe(true);
    expect(lHead.getAttribute('aria-expanded')).toBe('false');
    expect(lHead.title).toBe(FOLD_LOOKS.cardSection.titles[0]);
    expect(fHead.parentElement.classList.contains('collapsed')).toBe(false);
    expect(await refreshesDuring(() => fHead.click())).toBe(0);
    expect(fHead.parentElement.classList.contains('collapsed')).toBe(true);
    expect(card()).toBe(c0);
    expect($('layerStackCardHead')).toBe(fHead);
    expect($('layerStackCardLayerHead')).toBe(lHead);
    expect(fHead.parentElement.querySelector(':scope > .panel-body')).toBe(fBody);
    expect(lHead.parentElement.querySelector(':scope > .panel-body')).toBe(lBody);
  });
  it('the state stays in the same maps: a later refresh keeps the card and its folds; another row picked and back draws them folded', async () => {
    mount();
    await S.selectSidebarRow('bricks', '3');
    await settle();
    card().querySelector('[data-card-group-toggle="brick:wall_bricks"]').click();
    $('layerStackCardLayerHead').click();
    await settle();
    const c0 = card();
    S.refreshLayerStack();
    await settle();
    expect(card()).toBe(c0); // nothing to rebuild: the card on screen is what the state says
    await S.selectSidebarRow('bricks', '4');
    await settle();
    await S.selectSidebarRow('bricks', '3');
    await settle();
    expect(card()).not.toBe(c0); // rebuilt for the pick...
    expect(card().querySelector('[data-card-group="wall_bricks"]').classList.contains('is-folded')).toBe(true); // ...with the same folds
    expect($('layerStackCardLayerHead').parentElement.classList.contains('collapsed')).toBe(true);
  });
});

describe('stampTiers asks the DOM once per panel', () => {
  it('the Bricks card\'s panel: a handful of querySelectorAll calls, not one per ancestor per row (133 on this card before)', async () => {
    mount();
    await S.selectSidebarRow('bricks', '3');
    await settle();
    const panel = document.querySelector('.cad-sidebar .panel.panel-layers');
    const spy = vi.spyOn(Element.prototype, 'querySelectorAll');
    stampTiers(document, panel);
    const calls = spy.mock.calls.length;
    spy.mockRestore();
    expect(calls).toBeLessThan(20);
  });
});
