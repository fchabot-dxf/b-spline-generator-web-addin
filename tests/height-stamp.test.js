/**
 * The Pixel STAMP tool (Fred 2026-11-30: "I also want a dot/stamp tool in Pixel, with a stamp selector and size: round,
 * square are obvious, but lozenge, star, donut, +5"). Its ten shapes are rows of the brush's own tip table
 * (core/height/brush.js BRUSH_TIPS, flagged `stamp`; each with its mask = `dist` and its outline = `rings`); a click lays ONE
 * of them through the brush's dab (createStroke, one dab, one commit = one undo step) at the stamp's Size (the bounding
 * circle's diameter) and Rotation, in the brush's mode / opacity / amount / hardness / falloff. The Shape is the side panel's
 * picker (main/icon-select.js mountIconGrid); Size, Mode, Opacity, Rotation are its context-bar row.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createStroke, BRUSH_DEFAULTS, BRUSH_TIPS, STAMP_SHAPES, stampBrush } from '../bspline-frame-builder/b-spline-gen/html/core/height/brush.js';
import { decodedRaster, f16Round } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  initHeightPanel, newHeightPatch, activeHeightLayer, _resetHeightPanelForTests, setHeightField, setHeightTool, heightToolSettings,
  paintHeightStroke, stampHeight, selectHeightRect, whenHeightIdle, HEIGHT_TOOLS, TOOL_DEFAULTS,
} from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { EDITOR_TOOL_BAR, toolBarItems, toolBarItemCount, TOOL_BAR_MAX_ITEMS } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tool-bar.js';
import { heightBrushHandler } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-height-tool.js';
import { setEditorTab } from '../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js';

const TEN = ['round', 'square', 'lozenge', 'star', 'donut', 'triangle', 'hexagon', 'cross', 'heart', 'crescent'];
/** The mask's own distance at R = 1, unsquashed: < 1 inside, 1 on the outline, > 1 outside. */
const d = (shape, u, v) => BRUSH_TIPS[shape].dist(u, v, 1, 1);
const polar = (deg, r) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];

describe('the ten shapes: declared once, in the brush tip table', () => {
  it('STAMP_SHAPES = the BRUSH_TIPS rows flagged stamp, in the picker order; each has a label, a mask, an outline, a bounding radius', () => {
    expect(STAMP_SHAPES).toEqual(TEN);
    for (const k of TEN) {
      const t = BRUSH_TIPS[k];
      expect(t.stamp, k).toBe(true);
      expect(typeof t.label, k).toBe('string');
      expect(typeof t.dist, k).toBe('function');
      expect(t.circumR, k).toBeGreaterThan(0);
      expect(Array.isArray(t.rings) && t.rings.length >= 1 && t.rings[0].length >= 3, k).toBe(true);
    }
    expect(BRUSH_TIPS.chisel.stamp).toBeFalsy(); // the brush's blade is no stamp
  });
  it('every outline point lies ON the mask\'s edge, and the outline touches its bounding circle (Size = its diameter)', () => {
    for (const k of TEN) {
      const t = BRUSH_TIPS[k];
      let far = 0;
      for (const ring of t.rings) for (const [u, v] of ring) { expect(d(k, u, v), `${k} (${u}, ${v})`).toBeCloseTo(1, 2); far = Math.max(far, Math.hypot(u, v)); }
      expect(far, k).toBeCloseTo(t.circumR, 6);
    }
  });
  it('round / square / lozenge: centre, edge, inside / outside', () => {
    expect(d('round', 0, 0)).toBe(0); expect(d('round', 0.6, 0.8)).toBeCloseTo(1, 9); expect(d('round', 0.75, 0.75)).toBeGreaterThan(1);
    expect(d('square', 0, 0)).toBe(0); expect(d('square', 0.99, 0.99)).toBeLessThan(1); expect(d('square', 1.01, 0)).toBeGreaterThan(1);
    expect(d('lozenge', 0, 0)).toBe(0); expect(d('lozenge', 0.95, 0)).toBeLessThan(1); expect(d('lozenge', 0.5, 0.5)).toBeCloseTo(1, 9); expect(d('lozenge', 0.55, 0.55)).toBeGreaterThan(1);
  });
  it('star: a tip inside, the notch between two tips outside; donut: the centre EMPTY, the ring full', () => {
    expect(d('star', 0, 0)).toBeLessThan(0.01);
    expect(d('star', 0, 0.93)).toBeLessThan(1);                // up the top tip
    expect(d('star', ...polar(162, 0.9))).toBeLessThan(1);     // the next tip (72 degrees on)
    expect(d('star', ...polar(126, 0.6))).toBeGreaterThan(1);  // the notch between them
    expect(d('donut', 0, 0)).toBeGreaterThan(1);               // the hole
    expect(d('donut', 0.3, 0)).toBeGreaterThan(1);
    expect(d('donut', 0.75, 0)).toBeCloseTo(0, 6);             // the middle of the ring: the deepest point
    expect(d('donut', 0, -0.6)).toBeLessThan(1);
    expect(d('donut', 0.5, 0)).toBeCloseTo(1, 6);              // the hole's rim
  });
  it('triangle / hexagon / cross: centre inside, an outside point past each edge, the cross\'s corner outside', () => {
    expect(d('triangle', 0, 0)).toBeLessThan(0.01); expect(d('triangle', 0, 0.97)).toBeLessThan(1); expect(d('triangle', 0, -0.45)).toBeLessThan(1); expect(d('triangle', 0, -0.55)).toBeGreaterThan(1);
    expect(d('triangle', 0.5, 0.5)).toBeGreaterThan(1);
    expect(d('hexagon', 0, 0)).toBeLessThan(0.01); expect(d('hexagon', 0.97, 0)).toBeLessThan(1); expect(d('hexagon', 0, 0.85)).toBeLessThan(1); expect(d('hexagon', 0, 0.9)).toBeGreaterThan(1);
    expect(d('cross', 0, 0)).toBeLessThan(0.01); expect(d('cross', 0.9, 0)).toBeLessThan(1); expect(d('cross', 0, -0.9)).toBeLessThan(1);
    expect(d('cross', 0.6, 0.6)).toBeGreaterThan(1);         // between two arms
    expect(d('cross', 0.25, 0.25)).toBeLessThan(1);          // the middle square
  });
  it('heart: the dip between the lobes outside, the point at the bottom inside; crescent: the centre cut away, the back full', () => {
    const ring = BRUSH_TIPS.heart.rings[0], dip = ring[0][1], tip = ring[48][1]; // the curve at t = 0 (the dip), t = pi (the point)
    expect(ring[0][0]).toBeCloseTo(0, 9); expect(ring[48][0]).toBeCloseTo(0, 9);
    expect(d('heart', 0, dip + 0.05)).toBeGreaterThan(1); expect(d('heart', 0, dip - 0.05)).toBeLessThan(1);
    expect(d('heart', 0, tip + 0.05)).toBeLessThan(1); expect(d('heart', 0, tip - 0.05)).toBeGreaterThan(1);
    expect(d('heart', 0.45, dip + 0.1)).toBeLessThan(1);      // a lobe
    expect(d('crescent', 0, 0)).toBeGreaterThan(1);           // cut away
    expect(d('crescent', 0.9, 0)).toBeGreaterThan(1);
    expect(d('crescent', -0.7, 0)).toBeLessThan(0.1);         // the thickest part of the back
    expect(d('crescent', -1.05, 0)).toBeGreaterThan(1);
  });
});

describe('the stamp\'s brush (one dab of the brush\'s own createStroke)', () => {
  const N = 101, C = 50; // 100 px / in; the dab at the centre pixel
  const SET = { ...BRUSH_DEFAULTS, mode: 'set', targetIn: 1, opacity: 1, flow: 1, hardness: 1 };
  function stamp(st) {
    const raster = { cols: N, rows: N, data: new Float32Array(N * N) };
    const s = createStroke(raster, stampBrush(SET, { shape: 'round', sizeIn: 0.6, rotation: 0, ...st }), { pxPerInX: 100, pxPerInY: 100 });
    s.addPoint(C, C, 1); s.finish();
    return (dc, dr) => raster.data[(C + dr) * N + C + dc];
  }
  it('Size is the bounding circle\'s diameter: a 0.6 in square reaches its corner at 0.3 in, not past it', () => {
    const sq = stamp({ shape: 'square' });
    expect(sq(20, 20)).toBe(1);  // 0.283 in from the centre: inside the corner
    expect(sq(22, 22)).toBe(0);  // 0.311 in: past the bounding circle
    expect(sq(20, 0)).toBe(1); expect(sq(22, 0)).toBe(0); // half side 0.3 / sqrt 2 = 0.212 in
  });
  it('Rotation 45 turns the square into the lozenge', () => {
    const turned = stamp({ shape: 'square', rotation: 45 }), loz = stamp({ shape: 'lozenge' }), up = stamp({ shape: 'square' });
    for (const [c, r] of [[29, 0], [0, 29], [-29, 0], [0, -29], [14, 14], [-14, 14], [16, 16], [31, 0], [20, 20], [0, 0], [10, -18]]) {
      expect(turned(c, r), `(${c}, ${r})`).toBe(loz(c, r));
    }
    expect(loz(29, 0)).toBe(1); expect(loz(16, 16)).toBe(0); expect(loz(31, 0)).toBe(0);
    expect(up(20, 20)).toBe(1); expect(turned(20, 20)).toBe(0); // the upright square differs
  });
  it('the brush\'s own tip, angle, squash and pressure size are replaced; its mode, opacity, hardness and falloff are kept', () => {
    const b = stampBrush({ ...SET, tip: 'chisel', roundness: 0.25, angle: 30, followStroke: true, pressureSize: true, falloff: 'dome', opacity: 0.4 }, { shape: 'star', sizeIn: 1, rotation: 10 });
    expect(b).toMatchObject({ tip: 'star', sizeIn: 1, angle: 10, roundness: 1, followStroke: false, pressureSize: false, falloff: 'dome', opacity: 0.4, mode: 'set', hardness: 1 });
  });
});

describe('the Stamp tool in the panel', () => {
  const saved = {};
  let ed;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    Object.assign(saved, { hl: P.heightLayers, w: P.widthIn, h: P.heightIn });
    P.widthIn = 2; P.heightIn = 2; P.heightLayers = DEFAULT.heightLayers;
    document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div><div id="editorToolBarGroup"><div id="editorToolBar"></div></div>';
    _resetHeightPanelForTests();
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'), sketch = document.createElementNS(NS, 'g');
    svg.appendChild(sketch); document.body.appendChild(svg);
    ed = window.svgEditor = { _sketchLayer: { node: sketch }, _undoStack: [], _currentMode: 'select', setMode(m) { this._currentMode = m; }, pushState() { this._undoStack.push({}); }, _notifyChange() {} };
    initHeightPanel({});
  });
  afterEach(() => { P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h; delete window.svgEditor; setEditorTab('artwork'); vi.useRealTimers(); });

  /** Board inches (+Y up) -> the editor point (y down). */
  const at = (X, Y) => ({ x: X + P.widthIn / 2, y: P.heightIn / 2 - Y });
  const pixels = () => decodedRaster(activeHeightLayer().raster);
  /** The stored height at board point (X, Y) on the 200 x 200 patch (the centre (0, 0) is pixel 99.5; raster r runs up). */
  const hAt = (data, X, Y) => data[Math.round(99.5 + Y * 100) * 200 + Math.round(99.5 + X * 100)];

  it('is a rail tool with its Shape picker in the side panel: ten tiles, each with the shape\'s drawn icon; a tap writes the shape id', () => {
    // labelled "Shape stamp" (advisor review): the patch's Relief / Blend branch is already titled "Stamp"
    expect(HEIGHT_TOOLS.find((t) => t.id === 'shapeStamp')).toMatchObject({ label: 'Shape stamp', stamp: true });
    const btn = document.querySelector('#editorToolbarHeight [data-height-tool="shapeStamp"]');
    expect(btn.getAttribute('aria-label')).toBe('Shape stamp');
    expect(btn.title.startsWith('Shape stamp: ')).toBe(true);
    setHeightTool('shapeStamp');
    // the shown branches' titles: the tool's is "Shape stamp", and no title appears twice
    const titles = [...document.querySelectorAll('[id^="heightBranch_"]:not([id$="_head"]):not([id$="_body"])')].filter((b) => b.style.display !== 'none')
      .map((b) => b.querySelector('.drawer-branch-title')?.textContent).filter(Boolean);
    expect(titles).toContain('Shape stamp');
    expect(new Set(titles).size).toBe(titles.length);
    const tiles = [...document.querySelectorAll('[data-height-choice^="stampShape:"]')];
    expect(tiles.map((b) => b.getAttribute('data-height-choice').slice('stampShape:'.length))).toEqual(TEN);
    for (const b of tiles) expect(b.querySelector('svg path'), b.textContent).toBeTruthy();
    const wrap = document.getElementById('height_stampShapePicker'), chip = document.getElementById('height_stampShapeChip');
    expect(wrap && chip).toBeTruthy();
    expect(wrap.classList.contains('icon-grid-picker')).toBe(true); // the app's one picker (mountIconGrid)
    document.querySelector('[data-height-choice="stampShape:heart"]').click();
    expect(heightToolSettings('shapeStamp').shape).toBe('heart');
    expect(document.querySelector('[data-height-choice="stampShape:heart"]').classList.contains('active')).toBe(true);
    // the brush's Tip picker is not the stamp's: hidden while the Stamp is armed
    expect(document.querySelector('[data-height-control="tip"]').hidden).toBe(true);
    setHeightTool('brush');
    expect(document.querySelector('[data-height-control="tip"]').hidden).toBe(false);
  });

  it('its bar row: Size, Mode, Opacity, Rotation + the overflow, at most six items with the stock line', () => {
    const row = EDITOR_TOOL_BAR.height.shapeStamp;
    expect(row.filter((i) => i.control).map((i) => i.control)).toEqual(['stampSizeIn', 'mode', 'opacity', 'stampRotation']);
    expect(row.some((i) => i.more)).toBe(true);
    expect(toolBarItemCount(toolBarItems('height', 'shapeStamp'))).toBeLessThanOrEqual(TOOL_BAR_MAX_ITEMS);
  });

  it('a click lays exactly ONE star of the stamp\'s size into the paint layer (a drag adds none), ONE undo step, the brush\'s own dab', async () => {
    await newHeightPatch(); // 200 x 200, 100 px / in
    setEditorTab('height');
    setHeightTool('shapeStamp');
    setHeightField('stampShape', 'star'); setHeightField('stampSizeIn', 1);
    setHeightField('mode', 'set'); setHeightField('targetIn', 0.2); setHeightField('hardness', 1);
    const before = pixels(), steps = ed._undoStack.length;
    heightBrushHandler.start(ed, at(0, 0), { pointerType: 'mouse', pressure: 0.5 });
    heightBrushHandler.update(ed, at(0.6, -0.6), {}); // a drag: no stamp along it, none at its end
    await heightBrushHandler.finish(ed);
    await whenHeightIdle();
    const after = pixels();
    expect(ed._undoStack.length).toBe(steps + 1);
    const T = f16Round(0.2);
    expect(hAt(after, 0, 0)).toBe(T);
    expect(hAt(after, 0, 0.46)).toBe(T);                      // up the top tip (the bounding circle: 0.5 in)
    expect(hAt(after, 0, 0.54)).toBe(0);                      // past it
    expect(hAt(after, ...polar(126, 0.3))).toBe(0);           // the notch between two tips
    expect(hAt(after, 0.6, -0.6)).toBe(0);                    // the drag's end: nothing
    let changed = 0;
    for (let i = 0; i < after.length; i++) if (after[i] !== before[i]) changed++;
    // one star: its area at circumradius 0.5 in (a regular pentagram, inner 0.382) is ~0.28 sq in = ~2800 pixels
    expect(changed).toBeGreaterThan(2400); expect(changed).toBeLessThan(3200);
    // the SAME dab the brush lays with that tip (paintHeightStroke: the brush's own stroke) on a fresh patch
    const stamped = Float32Array.from(after);
    await newHeightPatch();
    await paintHeightStroke([[0, 0]], { mode: 'set', targetIn: 0.2, hardness: 1, tip: 'star', sizeIn: 1, angle: 0, roundness: 1, followStroke: false });
    expect(pixels()).toEqual(stamped);
  });

  it('works inside the active selection only; Rotation turns the shape; nothing is written to the board record but the raster', async () => {
    await newHeightPatch();
    const recBefore = { ...activeHeightLayer() };
    setHeightTool('shapeStamp');
    setHeightField('stampShape', 'triangle'); setHeightField('stampSizeIn', 1); setHeightField('stampRotation', 180);
    expect(activeHeightLayer().raster).toBe(recBefore.raster); // a stamp setting is UI state (like the brush's): no write
    selectHeightRect([-1, -1], [0, 1]); // the left half
    await stampHeight([0, 0], {}, { mode: 'set', targetIn: 0.2, hardness: 1 });
    const p = pixels();
    expect(hAt(p, -0.02, -0.4)).toBe(f16Round(0.2));  // turned 180: the point is DOWN (and in the selection)
    expect(hAt(p, -0.1, -0.2)).toBe(f16Round(0.2));
    expect(hAt(p, -0.02, 0.4)).toBe(0);                // the upright triangle's point is gone
    expect(hAt(p, 0.1, -0.2)).toBe(0);                 // inside the triangle, outside the selection: untouched
    const { raster, ...rest } = activeHeightLayer();
    const { raster: r0, ...rest0 } = recBefore;
    expect(rest).toEqual(rest0);
    expect(TOOL_DEFAULTS.shapeStamp).toEqual({ shape: 'round', sizeIn: 0.5, rotation: 0 });
  });

  it('the cursor is the shape\'s outline at the Size and Rotation', async () => {
    await newHeightPatch();
    setEditorTab('height');
    setHeightTool('shapeStamp');
    setHeightField('stampShape', 'star'); setHeightField('stampSizeIn', 0.8);
    heightBrushHandler.hover(ed, { x: 1, y: 1 });
    const ring = document.getElementById('heightBrushRing');
    const pts = ring.getAttribute('d').slice(1, -1).split('L').map((s) => s.split(' ').map(Number));
    expect(pts.length).toBe(10);                                 // the star's ten corners
    expect(ring.getAttribute('transform')).toBe('translate(1 1)');
    expect(pts[0][0]).toBeCloseTo(0, 6); expect(pts[0][1]).toBeCloseTo(-0.4, 6); // the top tip, 0.4 in up the screen (y down)
    setHeightField('stampRotation', 90);
    heightBrushHandler.hover(ed, { x: 1, y: 1 });
    const turned = document.getElementById('heightBrushRing').getAttribute('d').slice(1).split('L')[0].split(' ').map(Number);
    expect(turned[0]).toBeCloseTo(-0.4, 6); expect(turned[1]).toBeCloseTo(0, 6); // turned counter-clockwise: the tip points left
  });
});
