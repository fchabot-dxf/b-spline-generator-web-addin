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
import { initLayerStack, _resetLayerStackForTests, selectSidebarRow, STACK_VIEWS, THICKEN_LINE_KEY, ADD_PICKERS } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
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

/** The margin-left layout-app.css's cascade gives `el` (happy-dom keeps no calc(var()) value): the winning declaration's
 *  text, by specificity then order, over the file's top-level rules whose selector matches (its @media blocks skipped). */
function marginLeftOf(el) {
  const text = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  for (let i = 0, depth = 0, start = 0, atBlock = false; i < text.length; i++) {
    if (text[i] === '{') { if (depth === 0) { const sel = text.slice(start, i).trim(); atBlock = sel.startsWith('@'); rules.push({ sel, body: '', open: i + 1, atBlock }); } depth++; }
    else if (text[i] === '}') { depth--; if (depth === 0) { const r = rules[rules.length - 1]; r.body = text.slice(r.open, i); start = i + 1; } }
  }
  const spec = (sel) => [(sel.match(/#[\w-]+/g) || []).length, (sel.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[a-z-]+/g) || []).length, (sel.match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length];
  let best = null, bestSpec = [-1, -1, -1];
  for (const r of rules) {
    if (r.atBlock) continue;
    const m = r.body.match(/(?:^|;)\s*margin-left\s*:\s*([^;!]+)/);
    if (!m) continue;
    for (const sel of r.sel.split(',').map((x) => x.trim())) {
      let ok = false; try { ok = el.matches(sel); } catch (_) { /* a selector happy-dom cannot read */ }
      if (!ok) continue;
      const sp = spec(sel), cmp = sp[0] - bestSpec[0] || sp[1] - bestSpec[1] || sp[2] - bestSpec[2];
      if (cmp >= 0) { best = m[1].replace(/\s+/g, ' ').trim(); bestSpec = sp; }
    }
  }
  return best === '0px' ? '0' : best;
}

describe('the list frame keeps the panels\' inset (Fred 2026-12-25: "Left side of layer frame is touching edge too close")', () => {
  it('the Features section never steps left by --panel-edge-gap (it has no stripe to carry to the edge); a themed panel still does', () => {
    mountPage();
    initLayerStack();
    const layers = document.querySelector('.cad-sidebar .panel-layers'), plant = document.querySelector('.cad-sidebar .panel-plant'); // (a themed panel; the Mesh settings section retired 2026-12-28)
    // section-themes.js themes every sidebar section by its panel-<id> class, the Features section included
    for (const p of [layers, plant]) p.classList.add('section-themed');
    expect(marginLeftOf(plant)).toBe('calc(-1 * var(--panel-edge-gap))'); // the stripe-to-the-edge step
    expect(marginLeftOf(layers)).toBe('0'); // was that same step: the frame at the sidebar's x 0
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
    // the + stays the ONE Add feature picker (ADD_PICKERS' sidebar entry), at the head line's right end
    const pick = ADD_PICKERS.find((p) => !p.inEditor);
    expect(pick.ids.chip).toBe('layerStackAddBtn');
    expect(head.lastElementChild).toBe($(pick.ids.wrap)); // mountIconGrid's picker (its chip + its tile grid)
    expect($(pick.ids.wrap).contains($('layerStackAddBtn')) && $(pick.ids.wrap).contains($(pick.grid))).toBe(true);
    expect(document.querySelectorAll('#layerStackPane [id$="AddBtn"]')).toHaveLength(1);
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

describe('the selected row\'s card hangs from the list frame (Fred 2026-12-25, main sidebar only; the editor unchanged)', () => {
  const EDITOR_CSS = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
  it('the sidebar card is the next box after the list frame, in its pane, with the attached look; one card, the same Stamp box', async () => {
    mountPage();
    initLayerStack();
    await selectSidebarRow('layer:0');
    const host = $('layerStackCard'), card = host.firstElementChild;
    expect($('layerStackList').nextElementSibling).toBe(host); // right under the frame, no box between
    expect(host.parentElement).toBe($('layerStackPane')); // inside the list's box (the list style's tokens reach it)
    expect($('layerStackList').contains(card)).toBe(false); // never inside the list itself
    expect(document.querySelectorAll('.layer-card-attached')).toHaveLength(1); // only ever one: the selected row's
    expect(card.classList.contains('layer-card-attached')).toBe(true);
    expect(STACK_VIEWS.sidebar.cardLook).toEqual(['layer-card-attached']);
    expect(card.dataset.cardKey).toBe('layer:0');
    expect($('layerStackCardStamp')).toBeNull(); // its Stamp is the row's icon toggle now (Fred 2026-12-26)
  });
  it('the editor view declares no attached card and its list shows none', async () => {
    mountPage();
    initLayerStack();
    await selectSidebarRow('layer:0');
    expect(STACK_VIEWS.editor.cardLook).toBeNull();
    expect($('editorLayerStack').querySelector('.layer-card-attached')).toBeNull();
  });
  it('the look: no gap and one frame line (the list style\'s tokens), its head the selected row\'s colour, no section stripe', () => {
    const rule = (sel) => { const i = EDITOR_CSS.indexOf(sel); expect(i, sel).toBeGreaterThan(-1); return EDITOR_CSS.slice(i, EDITOR_CSS.indexOf('}', i)); };
    const box = rule('.cad-sidebar .ed-stack-side .layer-stack-card > .layer-card-attached.panel {');
    expect(box).toMatch(/margin:\s*0/); expect(box).toMatch(/border:\s*1px solid var\(--ls-frame-line\)/); expect(box).toMatch(/border-top:\s*0/);
    const head = rule('.cad-sidebar .ed-stack-side .layer-stack-card > .layer-card-attached.section-themed > .panel-header:hover {');
    expect(head).toMatch(/background:\s*var\(--ls-sel\)/); expect(head).toMatch(/border-left:\s*0/); // the selected row's own colour (its .is-selected background)
    expect(EDITOR_CSS).toMatch(/\.ed-stack-sub\.is-selected \{ background: var\(--ls-sel\)/); // which IS the selected row's
    expect(EDITOR_CSS).toMatch(/:has\(> \.layer-stack-card:not\(:empty\)\) > \.ed-stack-list \{ border-bottom-left-radius: 0; border-bottom-right-radius: 0; \}/);
  });
});

describe('the main drag edge is a finger\'s target on a coarse pointer (Fred 2026-12-25; AGENTS.md rule 5)', () => {
  const EDITOR_CSS = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
  /** The top-level @media blocks of a stylesheet: [{ query, body }] (comments stripped). */
  const mediaBlocks = (css) => {
    const t = css.replace(/\/\*[\s\S]*?\*\//g, ''), out = [];
    const re = /@media([^{]+)\{/g;
    let m;
    while ((m = re.exec(t))) {
      let depth = 1, i = re.lastIndex;
      for (; i < t.length && depth; i++) { if (t[i] === '{') depth++; else if (t[i] === '}') depth--; }
      out.push({ query: m[1].trim(), body: t.slice(re.lastIndex, i - 1) });
      re.lastIndex = i;
    }
    return out;
  };
  const decl = (body, sel) => { const i = body.indexOf(sel); return i < 0 ? null : body.slice(body.indexOf('{', i) + 1, body.indexOf('}', i)); };
  it('a coarse pointer gets a transparent hit box of --touch-target-min (28 px) over the 3D view\'s edge; the 10 px edge and its pill stay', () => {
    const touchMin = mediaBlocks(EDITOR_CSS).find((b) => b.query === '(pointer: coarse)' && /--touch-target-min:\s*28px/.test(b.body));
    expect(touchMin).toBeTruthy(); // the app's one touch floor
    const blocks = mediaBlocks(CSS);
    const side = blocks.map((b) => (b.query === '(pointer: coarse)' ? decl(b.body, '.cad-resizer::before') : null)).find(Boolean);
    expect(side).toBeTruthy();
    expect(side).toMatch(/width:\s*var\(--touch-target-min, 28px\)/);
    // from the edge over the view, never over the sidebar's scrollbar: the sidebar is on the RIGHT (Fred 2026-12-26), so the
    // hit box grows LEFTWARDS from the handle's right edge
    expect(side).toMatch(/right:\s*0/);
    expect(side).not.toMatch(/(^|[;\s])left:\s*0/);
    expect(side).toMatch(/background:\s*transparent/);
    const stacked = blocks.find((b) => /pointer: coarse/.test(b.query) && /max-width: 900px/.test(b.query) && b.body.includes('.cad-resizer::before'));
    expect(stacked).toBeTruthy();
    expect(decl(stacked.body, '.cad-main-content > .cad-resizer::before')).toMatch(/bottom:\s*0;[^}]*height:\s*var\(--touch-target-min, 28px\)/); // upwards into the view
    // a mouse keeps the edge as it was: the hit box exists only under a coarse pointer, the edge is still 10 px
    const top = CSS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    expect(top).not.toContain('.cad-resizer::before');
    expect(decl(top, '.cad-resizer {')).toMatch(/width:\s*10px/);
  });
});
