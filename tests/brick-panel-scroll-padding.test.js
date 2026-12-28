/**
 * The Bricks regroup's stacked pinned heads (owner 2026-12-28: the Feature head, the layer head under it, a section's head
 * under both) take a large part of a short editor panel. Measured 2026-12-28 on iPad landscape 1180x682 (tools/brick-matrix
 * layout "Picker fit"): the editor's brick panel was 221 px tall, 152 px of it pinned; a picker chip brought into view
 * (scrollIntoView, centred) sat under the pinned Wall head, so its tap folded the Wall instead of opening the picker. The
 * panel's scroll-padding-top now covers the pinned stack, so anything brought into view parks below it. The bar's own part
 * stays the area's --sticky-head-top (main/sticky-heads.js). The REAL palette body; layout heights stubbed (jsdom has none).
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
  it('the Wall picked: the scroll padding = the bar (its --sticky-head-top) + Feature head + Wall head + a section head', () => {
    selectBrickRegion('wall');
    expect($('editorBrickPanel').style.scrollPaddingTop).toBe('calc(var(--sticky-head-top, 0px) + 97px)');
  });
});
