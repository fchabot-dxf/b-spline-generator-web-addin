/**
 * The sidebar's FEATURES stretch, tightened (Fred 2026-12-25, iPad Chrome 1024x1366: "Tighten the space here").
 *  1. THE GAP: a pick keeps the list still while a shorter card settles (layer-stack.js holdCardRoom). The room that needs
 *     was the card's own min-height and nothing released it: measured on his board shape (a Pixel card picked, the sidebar
 *     at its end, then the Thicken line), the 278 px Thicken card kept a 455 px box -- 177 px of blank above "Get Fusion
 *     edits", for good. Now the room sits at the sidebar's END (CARD_HOLD_ROOM) and a scroll after the hold trims it.
 *  2. THE DOUBLED HEADING: the FEATURES branch heading, then the list's own "Features 1" title line. The sidebar view
 *     declares no title word of its own (STACK_VIEWS title); the count and the + stay on its head line; the editor's list
 *     keeps its "Layers" title.
 * Real shapes: the real palette markup, the real sidebar tree (initSidebarTabs), the real stack (initLayerStack). happy-dom
 * has no layout, so the sidebar's scroll box is a small model of what Chrome does: content height = the rest + the card's
 * box (its content or its min-height, the larger) + the end room; the scroll position clamps to it; the list's screen top
 * follows the scroll (the brick matrix's 'layers' row checks the list stays still in the real app).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { initLayerStack, _resetLayerStackForTests, selectSidebarRow, STACK_VIEWS, THICKEN_LINE_KEY } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const CSS = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8');
const $ = (id) => document.getElementById(id);
const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  _resetLayerStackForTests();
  vi.restoreAllMocks();
  try { localStorage.clear(); } catch (_) { /* none */ }
});

/** The real sidebar + the real editor drawer markup, the stack wired over them (tests/feature-stack.test.js's mount). */
function mountPage() {
  const side = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
  const drawer = HTML.slice(HTML.indexOf('<div id="editorMobileDrawer">'), HTML.indexOf('<!-- Symbol Keyboard (Docked) -->'));
  document.body.innerHTML = `<div id="svgEditorModal" style="display:none"></div>${side}<div>${drawer}</div>`;
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  window.svgEditor = { _layers: [{ id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 }], _activeLayer: '0', pushState: vi.fn(), _notifyChange: vi.fn() };
  P.stlLayers = []; P.heightLayers = []; P.layerOrder = null;
  initSidebarTabs(document);
}

/** The sidebar's scroll box as Chrome lays it (measured 2026-12-25 at 1024x1366: Thicken card 278 px, a feature's 455 px). */
function modelScroll() {
  const sc = document.querySelector('.cad-sidebar'), host = $('layerStackCard'), list = $('layerStackList');
  sc.style.overflowY = 'auto';
  const M = { client: 1313, rest: 1400, listY: 600, stored: 0 };
  const natural = () => (host.firstElementChild ? (host.firstElementChild.dataset.cardKey === THICKEN_LINE_KEY ? 278 : 455) : 0);
  const box = () => Math.max(natural(), parseFloat(host.style.minHeight) || 0);
  const room = () => parseFloat(sc.style.getPropertyValue('--card-hold-room')) || 0;
  const height = () => M.rest + box() + room();
  const max = () => Math.max(0, height() - M.client);
  Object.defineProperty(sc, 'clientHeight', { configurable: true, get: () => M.client });
  Object.defineProperty(sc, 'scrollHeight', { configurable: true, get: () => Math.max(M.client, height()) });
  Object.defineProperty(sc, 'scrollTop', { configurable: true, get: () => Math.min(M.stored, max()), set: (v) => { M.stored = Math.max(0, Math.min(v, max())); } });
  Object.defineProperty(host, 'offsetHeight', { configurable: true, get: () => box() });
  list.getBoundingClientRect = () => ({ top: M.listY - sc.scrollTop, bottom: M.listY - sc.scrollTop + 200, left: 0, right: 300, width: 300, height: 200, x: 0, y: M.listY - sc.scrollTop });
  return { sc, host, natural, box, room, max };
}

describe('the gap under the sidebar card (Fred 2026-12-25: "Tighten the space here")', () => {
  it('a shorter card picked at the sidebar\'s end: the list stays still, the room goes to the sidebar\'s END (never a blank under the card), and a later scroll trims it', async () => {
    if (typeof globalThis.ResizeObserver !== 'function') globalThis.ResizeObserver = class { observe() {} disconnect() {} };
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    mountPage();
    const m = modelScroll();
    initLayerStack();
    await selectSidebarRow('layer:0'); // a feature's card (455 px), as Fred's Pixel card
    expect(m.natural()).toBe(455);
    m.sc.scrollTop = 1e6; // the sidebar scrolled to its end
    const at = m.sc.scrollTop;
    expect(at).toBe(m.max());
    await selectSidebarRow(THICKEN_LINE_KEY); // the Thicken line: its card is 177 px shorter
    expect(m.natural()).toBe(278);
    // the list did not move: the scroll position is still reachable (the hold's purpose, unchanged)
    expect(m.sc.scrollTop).toBe(at);
    // and nothing pads the card: no blank between it and "Get Fusion edits"
    expect(m.host.style.minHeight).toBe('');
    expect(m.box() - m.natural()).toBe(0);
    expect(m.room()).toBe(177); // the room is at the sidebar's end instead
    // the hold over, the user scrolls back up: the room closes (only what the scroll still needs)
    now += 5000;
    m.sc.scrollTop = 0;
    m.sc.dispatchEvent(new Event('scroll'));
    expect(m.room()).toBe(0);
    expect(m.host.style.minHeight).toBe('');
  });
  it('the room is drawn at the sidebar\'s end by the stylesheet (the variable the stack writes)', () => {
    expect(CSS).toMatch(/\.cad-sidebar::after\s*\{[^}]*height:\s*var\(--card-hold-room,\s*0px\)/);
    expect(CSS).toMatch(/\.cad-sidebar::after\s*\{[^}]*flex:\s*none/); // a flex item that never shrinks to nothing
  });
});

describe('one FEATURES heading in the sidebar; the editor keeps its "Layers" title line', () => {
  it('the sidebar list shows no title word of its own under the FEATURES branch heading; its count and + stay', () => {
    mountPage();
    initLayerStack();
    expect($('sidebarTab_layers').textContent).toBe('Features'); // the branch heading
    expect($('layerStackTitle').hidden).toBe(true); // the list's own "Features" (it read "FEATURES" then "Features 1")
    expect(STACK_VIEWS.sidebar.title).toEqual({ id: 'layerStackTitle', shown: false });
    const head = $('layerStackActions');
    expect(head.hidden).toBe(false);
    expect($('layerStackSummary').hidden).toBe(false);
    expect($('layerStackSummary').textContent).toBe('1'); // the count
    expect(head.contains($('layerStackAddBtn'))).toBe(true); // the +
  });
  it('the editor\'s list keeps its title line: "Layers", its count and its +', () => {
    mountPage();
    initLayerStack();
    expect($('editorLayerStackTitle').hidden).toBe(false);
    expect($('editorLayerStackTitle').textContent).toBe('Layers');
    expect(STACK_VIEWS.editor.title.shown).toBe(true);
    expect($('editorLayerStackTitle').parentElement.contains($('editorLayerStackAddBtn'))).toBe(true);
  });
});
