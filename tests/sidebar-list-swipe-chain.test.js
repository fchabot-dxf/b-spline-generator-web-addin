/**
 * Fred 2026-12-28 (phone, Easy > Features): "I can't scroll the feature list by dragging on the title headers." Measured with
 * real touch drags at 390x844 (tools/repro/header_drag_scroll.mjs): a swipe that started on ANY row of the sidebar's feature
 * list scrolled nothing, and one on the card heads below it scrolled. The cause is CSS. The sidebar's list does not scroll
 * itself (overflow: hidden), but the editor list's `overscroll-behavior: contain` still applied to it. An overflow: hidden box
 * is a scroll container, so it ended the swipe's scroll chain before the sidebar.
 * The check: from a real row of the real palette markup (the stack mounted as the app does) up to the sidebar, no scroll
 * container may end the chain. The palette's own stylesheets are cascaded here (top-level rules, specificity then source
 * order) for each box on that path.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import * as S from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { initSidebarTabs } from '../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
// the stylesheets the palette links, in its order
const SHEETS = [...HTML.matchAll(/<link rel="stylesheet" href="\.\.\/\.\.\/styles\/([\w-]+\.css)">/g)].map((m) => m[1]);
const CSS = SHEETS.map((f) => readFileSync(`bspline-frame-builder/styles/${f}`, 'utf8')).join('\n');

/** The top-level style rules ({ selector, decls }), in source order (an @-block's content is skipped: @media / @supports). */
function topRules(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let i = 0, depth = 0, start = 0, sel = null, skipDepth = -1;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '{') {
      const head = src.slice(start, i).trim();
      if (depth === 0 && head.startsWith('@')) skipDepth = depth;
      if (skipDepth < 0 && depth === 0) sel = head;
      depth++; start = i + 1;
    } else if (c === '}') {
      depth--;
      if (skipDepth < 0 && depth === 0 && sel != null) { out.push({ selector: sel, decls: src.slice(start, i) }); sel = null; }
      if (skipDepth === depth) skipDepth = -1;
      start = i + 1;
    } else if (c === ';' && depth === 0) start = i + 1;
  }
  return out;
}
const RULES = topRules(CSS);
/** A selector's specificity [ids, classes, types], close enough for this cascade (:not / :is / :has count their argument). */
function specificity(sel) {
  const s = sel.replace(/:(?:not|is|has|where)\(/g, ' (').replace(/::?[\w-]+(\([^)]*\))?/g, (m) => (m.startsWith('::') ? ' T' : ' .p'));
  return [(s.match(/#[\w-]+/g) || []).length, (s.match(/\.[\w-]+|\[[^\]]+\]/g) || []).length, (s.match(/(^|[\s>+~(])[a-zA-Z][\w-]*/g) || []).length];
}
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
/** The winning value of `prop` (or its shorthand `short`) on element `el` from the palette's rules. */
function cascaded(el, prop, short = null) {
  let best = null;
  RULES.forEach((r, order) => {
    for (const part of r.selector.split(',').map((x) => x.trim()).filter(Boolean)) {
      let hit = false;
      try { hit = el.matches(part); } catch { continue; } // a selector jsdom cannot read (a vendor pseudo) does not match
      if (!hit) continue;
      for (const d of r.decls.split(';')) {
        const [k, ...v] = d.split(':');
        const key = (k || '').trim();
        if (key !== prop && key !== short) continue;
        const val = v.join(':').trim().replace(/\s*!important$/, '');
        const imp = /!important\s*$/.test(v.join(':'));
        const rank = { imp, spec: specificity(part), order };
        if (!best || (rank.imp !== best.imp ? rank.imp : (cmp(rank.spec, best.spec) || rank.order - best.order) > 0)) best = { ...rank, val: key === short ? val.split(/\s+/).pop() : val };
      }
    }
  });
  return best ? best.val : null;
}

const KEYS = ['stlLayers', 'heightLayers', 'layerOrder'];
const saved = Object.fromEntries(KEYS.map((k) => [k, P[k]]));
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  window.svgEditor = null;
  S._resetLayerStackForTests();
});
function mount() {
  const side = HTML.slice(HTML.indexOf('<aside class="cad-sidebar">'), HTML.indexOf('</aside>') + 8);
  document.body.innerHTML = `<div id="svgEditorModal" style="display:none"></div>${side}`;
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  window.svgEditor = { _layers: [{ id: '0', name: 'Lines', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 },
    { id: '6', name: 'Lines · Layer 2', layerName: 'Layer 2', featureId: '0', visible: true, carve: true, depth: 0.25, profile: 'vbit', angle: 90 }],
  _activeLayer: '0', _sketchLayer: null, pushState: vi.fn(), _notifyChange: vi.fn(), _onChange: vi.fn(), setMode: vi.fn(), open: vi.fn() };
  P.stlLayers = []; P.heightLayers = []; P.layerOrder = null;
  initSidebarTabs(document);
  S.initLayerStack();
}

describe('a swipe on the sidebar\'s feature list scrolls the sidebar (Fred 2026-12-28)', () => {
  it('from a feature row\'s head up to the sidebar, no scroll container ends the scroll chain', () => {
    mount();
    const row = document.querySelector('#layerStackList > [data-stack-key] > .layer-card-head .layer-card-name');
    expect(row).not.toBeNull();
    const sidebar = row.closest('.cad-sidebar');
    expect(sidebar).not.toBeNull();
    const path = [];
    for (let p = row; p && p !== sidebar; p = p.parentElement) path.push(p);
    expect(path.some((p) => p.id === 'layerStackList')).toBe(true); // the list itself is on the path
    const enders = path.map((p) => {
      const ox = cascaded(p, 'overflow-x', 'overflow') || 'visible', oy = cascaded(p, 'overflow-y', 'overflow') || 'visible';
      const container = ![ox, oy].every((v) => v === 'visible' || v === 'clip');
      const ob = cascaded(p, 'overscroll-behavior-y', 'overscroll-behavior') || 'auto';
      return { box: p.id || p.className, container, ob };
    }).filter((b) => b.container && (b.ob === 'contain' || b.ob === 'none'));
    expect(enders).toEqual([]);
  });
});
