/**
 * The Bricks regroup's stacked pinned heads (owner 2026-12-28: the Feature head, the layer head under it, a section's head
 * under both) take a large part of a short editor panel. Measured 2026-12-28 on iPad landscape 1180x682 (tools/brick-matrix
 * layout "Picker fit"): the editor's brick panel was 221 px tall, 152 px of it pinned; a picker chip brought into view
 * (scrollIntoView, centred) sat under the pinned Wall head, so its tap folded the Wall instead of opening the picker. The
 * tree's content now has a scroll-margin-top of the pinned stack (styles/editor.css: the area's --sticky-head-top + the
 * Feature head + the layer head + a section head, the heads measured on the tree), so anything brought into view parks
 * below it. Only the tree's content: the phone's drawer scroller is shared with the other panels (a padding on it hid the
 * Pixel rows: layout 'Toggle clear of the drawer'). The REAL palette body + editor.css; layout heights stubbed.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, runBricks: vi.fn(), runBricksPreview: vi.fn(), runBricksOutlinePreview: vi.fn(), buildRibbonPrimitives: vi.fn(() => []) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));

import { initBrickPanel, selectBrickRegion } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const CSS = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
// the editor.css rules (selector -> value) that give a scroll-margin-top
const MARGIN_RULES = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), m: /scroll-margin-top:\s*([^;]+)/.exec(body) }))
  .filter((r) => r.m).map((r) => ({ sel: r.sel, value: r.m[1].trim() }));
const marginOf = (el) => MARGIN_RULES.filter((r) => r.sel.split(',').some((x) => { try { return el.matches(x.trim()); } catch { return false; } })).map((r) => r.value);
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);

// the heads' real heights (V2 "Stripe": 30 px heads; a section's head 37 px), everything else laid out at 0
const HEIGHT = (el) => (el.id === 'brickTab_general' || el.classList.contains('drawer-branch-head') ? 30 : el.classList.contains('panel-header') ? 37 : 0);
const realRect = Element.prototype.getBoundingClientRect, realRects = Element.prototype.getClientRects;
beforeAll(() => {
  Element.prototype.getBoundingClientRect = function () { const h = HEIGHT(this); return { top: 0, left: 0, right: 100, bottom: h, width: 100, height: h, x: 0, y: 0 }; };
  Element.prototype.getClientRects = function () { return HEIGHT(this) ? [this.getBoundingClientRect()] : []; };
  localStorage.clear();
  document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  $('editorBrickPanel').style.overflowY = 'auto'; // the panel scrolls (styles/editor.css; jsdom reads no stylesheet)
  window.svgEditor = { setMode: () => {} };
  initBrickPanel();
});
afterAll(() => { Element.prototype.getBoundingClientRect = realRect; Element.prototype.getClientRects = realRects; });

describe('the editor\'s brick panel: what is brought into view parks below the pinned heads (2026-12-28)', () => {
  it('the Wall picked: its chips park below the bar + Feature head + Wall head + a section head; the scroller itself is left alone', () => {
    selectBrickRegion('wall');
    const tree = $('brickDrawerTree');
    expect(tree.style.getPropertyValue('--brick-feature-head-h')).toBe('30px');
    expect(tree.style.getPropertyValue('--brick-layer-head-h')).toBe('30px');
    expect(tree.style.getPropertyValue('--brick-sec-head-h')).toBe('37px');
    const chip = $('brickPatternTrigger');
    expect(tree.contains(chip)).toBe(true);
    expect(marginOf(chip)).toEqual(['calc(var(--sticky-head-top, 0px) + var(--brick-feature-head-h, 0px) + var(--brick-layer-head-h, 0px) + var(--brick-sec-head-h, 0px))']);
    // the shared scroller (the phone's drawer holds the other panels too) and anything outside the tree: no margin, no padding
    expect($('editorBrickPanel').style.scrollPaddingTop).toBe('');
    expect(marginOf($('editorLayerStackAddBtn'))).toEqual([]);
  });
});
