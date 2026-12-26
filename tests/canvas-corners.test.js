/**
 * The canvases' corners, declared (main/canvas-corners.js; Fred 2026-10-14, desktop: the 2D/3D toggle sat on top of the
 * heights HUD, both pinned top-left). A corner with several items is one stack, in the declared order: they can never
 * collide. Runs on the REAL palette markup.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { CANVAS_CORNERS, applyCanvasCorners, cornerPos } from '../bspline-frame-builder/b-spline-gen/html/main/canvas-corners.js';
import { MOBILE_QUERY } from '../bspline-frame-builder/b-spline-gen/html/editor/breakpoints.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const $ = (id) => document.getElementById(id);

beforeEach(() => {
  document.body.innerHTML = BODY;
  // main/view-mode-toggle.js renderPill's own pin (top-left, absolute) on the 3D viewport (the editor's pill is in its header
  // since owner 2026-12-23)
  for (const host of ['previewArea']) {
    const pill = document.createElement('div');
    pill.className = 'view-mode-toggle';
    pill.style.cssText = 'position:absolute; top:10px; left:10px;';
    $(host).appendChild(pill);
  }
  // the 3D view's own corner items, as core/preview (view-cube.js, index.js _initUI) adds them: their own top-right pins
  const cube = document.createElement('canvas'); cube.className = 'view-cube'; cube.style.cssText = 'position:absolute; top:10px; right:10px; pointer-events:auto;';
  const home = document.createElement('button'); home.className = 'view-home'; home.style.cssText = 'position:absolute; top:135px; right:20px;';
  $('previewArea').append(cube, home);
});
// the layout: a portrait phone (MOBILE_QUERY: the 3D view stacked over the sidebar) or side by side (desktop)
const layout = (phone) => vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q === MOBILE_QUERY ? phone : false, media: q, addEventListener() {}, removeEventListener() {} }));
afterEach(() => vi.restoreAllMocks());

describe('the canvas corners', () => {
  it('every declared item is on the page', () => {
    expect(applyCanvasCorners()).toEqual([]);
  });
  it('the 2D/3D toggle, THEN the heights readout, in one stack (no longer both pinned at the same spot); the editor: the readout alone', () => {
    applyCanvasCorners();
    for (const [host, items] of [['previewArea', ['view-mode-toggle', 'canvasTotalHeights']], ['editorCanvasContainer', ['editorCanvasTotalHeights']]]) {
      const stack = $(host).querySelector(':scope > .canvas-corner-stack[data-corner="top-left"]');
      expect([...stack.children].map((c) => c.id || c.className), host).toEqual(items);
      for (const c of stack.children) { expect(c.style.position, c.id).toBe('static'); expect(c.style.top, c.id).toBe(''); }
      expect(stack.style.flexDirection).toBe('column');
    }
  });
  it('a corner a component places itself (Fit) is declared, and no stack is put there', () => {
    applyCanvasCorners();
    for (const [host, corners] of Object.entries(CANVAS_CORNERS)) {
      for (const [corner, items] of Object.entries(corners)) {
        if (Array.isArray(items)) continue;
        expect($(host).querySelector(`.canvas-corner-stack[data-corner="${corner}"]`), `${host} ${corner}`).toBeNull();
      }
    }
    expect(CANVAS_CORNERS.editorCanvasContainer['bottom-right'].own).toMatch(/Fit/);
  });
  it('desktop, the sidebar on the right (Fred 2026-12-26): the view cube and Home sit top-LEFT, away from it; the 2D/3D toggle and the readout top-right', () => {
    layout(false);
    applyCanvasCorners();
    const stack = (c) => $('previewArea').querySelector(`:scope > .canvas-corner-stack[data-corner="${c}"]`);
    expect([...stack('top-right').children].map((c) => c.className)).toEqual(['view-cube', 'view-home']); // cube, then Home under it
    for (const c of stack('top-right').children) { expect(c.style.position, c.className).toBe('static'); expect(c.style.right, c.className).toBe(''); }
    expect(stack('top-right').style.left).toBe('10px');
    expect(stack('top-right').style.right).toBe('');
    expect(stack('top-left').style.right).toBe('10px');
    expect(stack('top-left').style.left).toBe('');
    expect(stack('bottom-left').style.left).toBe('10px'); // the surface inspector stays bottom-left
    expect($('previewArea').querySelector('.view-cube').style.pointerEvents).toBe('auto');
  });
  it('a portrait phone (the panel under the view): the corners stay as declared -- the cube top-right, the toggle top-left', () => {
    layout(true);
    applyCanvasCorners();
    const stack = (c) => $('previewArea').querySelector(`:scope > .canvas-corner-stack[data-corner="${c}"]`);
    expect(stack('top-right').style.right).toBe('10px');
    expect(stack('top-left').style.left).toBe('10px');
  });
  it('a click-through readout stays click-through (the height inspector); the toggle takes clicks', () => {
    applyCanvasCorners();
    expect($('heightInspector').style.pointerEvents).toBe('none');
    expect($('previewArea').querySelector('.view-mode-toggle').style.pointerEvents).toBe('auto');
  });
  it('a bottom corner sits above the job timeline strip (--job-strip-height), a top one does not', () => {
    expect(cornerPos('bottom-left')).toContain('bottom:calc(10px + var(--job-strip-height, 0px))');
    expect(cornerPos('top-left')).toContain('top:10px;');
  });
  it('the heights HUD is a floating label (Fred 2026-10-16): no panel/background markup, no "Model Heights"/"Base H" visible text -- just "H <total>"', () => {
    for (const id of ['canvasTotalHeights', 'editorCanvasTotalHeights']) {
      const el = $(id);
      expect(el.classList.contains('heights-hud'), id).toBe(true);
      expect(el.style.background, id).toBe('');
      expect(el.style.padding, id).toBe('');
      expect(el.style.border, id).toBe('');
      expect(el.textContent.replace(/\s+/g, ' ').trim(), id).toMatch(/^H 0\.000"$/);
    }
  });
  it('the readout\'s base height is kept in its own title tooltip (nothing lost when the visible Base line was removed)', () => {
    expect($('canvasTotalHeights').hasAttribute('title')).toBe(true);
    expect($('editorCanvasTotalHeights').hasAttribute('title')).toBe(true);
  });
  it('applying twice moves nothing twice', () => {
    applyCanvasCorners(); applyCanvasCorners();
    expect($('previewArea').querySelectorAll('.canvas-corner-stack[data-corner="top-left"]').length).toBe(1);
    expect($('previewArea').querySelector('.canvas-corner-stack[data-corner="top-left"]').children.length).toBe(2);
  });
  it('the app applies them once the 2D/3D toggle exists (main.js, right after initViewModeToggle)', () => {
    const main = readFileSync('bspline-frame-builder/b-spline-gen/html/main/main.js', 'utf8');
    expect(main).toMatch(/initViewModeToggle\(\);\s*applyCanvasCorners\(\);/);
  });
});
