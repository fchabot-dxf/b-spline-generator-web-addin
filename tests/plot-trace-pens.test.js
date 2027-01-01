// A picture into pen shapes (Fred 2026-12-31, the Plot's tracing widget): core/plot/trace-pens.js, b-spline's wrapper around the
// pinned Sketch tracer. What Fred approved on the mockup (.evidence/plot-trace/mockup.png): N pens asked gives N, repeatably, a
// small accent keeps its pen; specks leave by area; the paper colour is found along the edge; a small picture is traced at 2x;
// the traced SVG becomes one pen per colour through the ordinary-SVG import.
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  TRACE_CONTROLS, TRACE_DEFAULTS, TRACE_WORK, workScale, traceParam, pickPalette, paperColour, speckArea, tracePens, keptSvg,
} from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-pens.js';
import { readPlotDrawing } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plain-svg.js';
import { traceImageData, DEFAULT_TRACE_PARAMS, hexToRgb } from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace/index.js';

/** A w x h RGBA picture: `paper` everywhere, then each [x, y, w, h, [r, g, b]] box painted over it. */
function picture(w, h, paper, boxes) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...paper, 255], i * 4);
  for (const [x0, y0, bw, bh, c] of boxes) for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) data.set([...c, 255], (y * w + x) * 4);
  return { data, width: w, height: h };
}
const ORANGE = [255, 170, 46], DARK = [65, 43, 50], PINK = [196, 27, 130], WHITE = [255, 255, 255];
// a drawing: white paper, an orange face, two small dark eyes (0.4 % of the picture each), a pink mouth
const face = () => picture(200, 200, WHITE, [[40, 40, 120, 120, ORANGE], [70, 80, 12, 14, DARK], [118, 80, 12, 14, DARK], [80, 120, 40, 20, PINK]]);
const near = (hex, [r, g, b], tol = 12) => { const c = hexToRgb(hex); return Math.abs(c.r - r) <= tol && Math.abs(c.g - g) <= tol && Math.abs(c.b - b) <= tol; };
const has = (palette, rgb) => palette.some((e) => near(e.hex, rgb));

afterEach(() => vi.restoreAllMocks());

describe('the controls and their defaults (the approved mockup)', () => {
  it('Colour / Black & white, Pens 2-12 (4), Black from 1-254 (128), Drop specks 0-10 (3), Smooth 0-10 (1), Soften 0-5 (0)', () => {
    expect(TRACE_DEFAULTS).toEqual({ mode: 'colour', pens: 4, threshold: 128, specks: 3, smooth: 1, soften: 0 });
    const range = (k) => { const c = TRACE_CONTROLS.find((x) => x.key === k); return [c.min, c.max]; };
    expect([range('pens'), range('threshold'), range('specks'), range('smooth'), range('soften')]).toEqual([[2, 12], [1, 254], [0, 10], [0, 10], [0, 5]]);
    const shown = (p) => TRACE_CONTROLS.filter((c) => !c.when || c.when(p)).map((c) => c.key);
    expect(shown({ mode: 'colour' })).toEqual(['mode', 'pens', 'specks', 'smooth', 'soften']);
    expect(shown({ mode: 'bw' })).toEqual(['mode', 'threshold', 'specks', 'smooth']);
    expect([traceParam('pens', 40), traceParam('pens', '6'), traceParam('mode', 'x'), traceParam('smooth', 'abc')]).toEqual([12, 6, 'colour', 1]);
  });

  it('a picture of 512 px or less is traced at twice its size, a big one at 1024 px on its long side', () => {
    expect(TRACE_WORK).toEqual({ maxPx: 1024, smallPx: 512, smallScale: 2 });
    expect([workScale(512, 300), workScale(513, 300), workScale(1024, 700), workScale(2048, 1000), workScale(300, 4096)]).toEqual([2, 1, 1, 0.5, 0.25]);
    expect(speckArea(3)).toBe(36);
    expect(speckArea(3, 2)).toBe(144); // the same speck, drawn twice as large
    expect(speckArea(3, 0.5)).toBe(36);
  });
});

describe('the pen colours', () => {
  it('4 pens asked gives the 4 colours of the drawing, its small eyes included', () => {
    const { palette } = tracePens(face(), { pens: 4, specks: 0 });
    expect(palette.length).toBe(4);
    for (const c of [WHITE, ORANGE, DARK, PINK]) expect(has(palette, c)).toBe(true);
    // (Sketch's own colour mode on the same picture, 4 colours asked, loses the eyes' colour: the reason for the wrapper)
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(has(traceImageData(face(), { ...DEFAULT_TRACE_PARAMS, colorMode: 'color', colors: 4 }).palette, DARK)).toBe(false);
  });

  it('is repeatable: the same picture gives the same shapes, whatever Math.random says', () => {
    const a = tracePens(face(), {});
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.123);
    const b = tracePens(face(), {});
    rnd.mockReturnValue(0.987);
    const c = tracePens(face(), {});
    expect(b.svg).toBe(a.svg);
    expect(c.svg).toBe(a.svg);
    expect(rnd).not.toHaveBeenCalled();
  });

  it('a picture with fewer colours than pens asked gives what it has', () => {
    const pal = pickPalette(picture(60, 60, WHITE, [[10, 10, 30, 30, ORANGE]]), 6);
    expect(pal.length).toBe(2);
  });

  it('Black & white: one black pen on white paper, from the threshold', () => {
    const grey = picture(120, 120, [240, 240, 235], [[30, 30, 50, 50, [60, 60, 70]], [90, 90, 20, 20, [150, 150, 150]]]);
    const lo = tracePens(grey, { mode: 'bw', threshold: 128, specks: 0 });
    expect(lo.palette.map((e) => e.hex).sort()).toEqual(['#000000', '#ffffff']);
    expect(lo.paper).toBe('#ffffff');
    const grey2 = picture(120, 120, [240, 240, 235], [[30, 30, 50, 50, [60, 60, 70]], [90, 90, 20, 20, [150, 150, 150]]]);
    const hi = tracePens(grey2, { mode: 'bw', threshold: 200, specks: 0 }); // the lighter box counts as ink too
    const black = (r) => r.palette.find((e) => e.hex === '#000000');
    expect(black(hi).pathCount).toBe(black(lo).pathCount + 1);
  });
});

describe('the paper', () => {
  it('is the colour along the edge, even behind a 1 px frame line of another colour', () => {
    const im = picture(200, 200, WHITE, [[40, 40, 120, 120, ORANGE], [0, 0, 200, 1, DARK], [0, 0, 1, 200, DARK], [70, 80, 30, 30, DARK]]);
    const { palette, paper } = tracePens(im, { pens: 3, specks: 0 });
    expect(near(paper, WHITE)).toBe(true);
    expect(paperColour(picture(50, 50, ORANGE, []), palette) && near(paperColour(picture(50, 50, ORANGE, []), palette), ORANGE)).toBe(true);
  });

  it('is none when no colour holds most of the edge', () => {
    const half = picture(100, 100, WHITE, [[0, 0, 50, 100, ORANGE]]);
    expect(tracePens(half, { pens: 2, specks: 0 }).paper).toBe(null);
  });
});

describe('specks', () => {
  const dotted = () => picture(200, 200, WHITE, [[40, 40, 100, 100, ORANGE], [170, 170, 4, 4, ORANGE], [80, 80, 5, 5, WHITE]]);
  const count = (svg) => (svg.match(/<path\b/g) || []).length;
  const holes = (svg) => (svg.match(/M /g) || []).length - count(svg); // extra subpaths

  it('a shape and a hole under the area leave; at 0 they stay', () => {
    const all = tracePens(dotted(), { pens: 2, specks: 0 });
    const clean = tracePens(dotted(), { pens: 2, specks: 3 }); // under 36 px2: the 4 x 4 dot (16) and the 5 x 5 hole (25)
    const orange = (r) => r.palette.find((e) => near(e.hex, ORANGE));
    expect(orange(all).pathCount).toBe(2);
    expect(orange(clean).pathCount).toBe(1);
    expect(holes(all.svg)).toBeGreaterThan(holes(clean.svg));
    expect(count(clean.svg)).toBeLessThan(count(all.svg));
  });

  it('a big hole is kept (a letter\'s counter)', () => {
    const ring = picture(200, 200, WHITE, [[40, 40, 120, 120, DARK], [70, 70, 60, 60, WHITE]]);
    const r = tracePens(ring, { pens: 2 });
    const drawing = readPlotDrawing(keptSvg(r.svg, [r.paper]));
    expect(drawing.pens.length).toBe(1);
    expect(drawing.pens[0].regions.length).toBe(1);
    expect(drawing.pens[0].regions[0].lines.length).toBe(2); // one shape: the square and its hole
  });
});

describe('into a Plot', () => {
  it('the traced shapes less the paper become one pen per colour, each with its filled regions', () => {
    const r = tracePens(face(), {});
    expect(near(r.paper, WHITE)).toBe(true);
    const drawing = readPlotDrawing(keptSvg(r.svg, [r.paper]));
    expect(drawing.pens.length).toBe(3);
    for (const c of [ORANGE, DARK, PINK]) expect(drawing.pens.some((p) => near(p.colour, c))).toBe(true);
    expect(drawing.pens.some((p) => near(p.colour, WHITE))).toBe(false);
    expect(drawing.pens.find((p) => near(p.colour, DARK)).regions.length).toBe(2); // the two eyes
    for (const p of drawing.pens) expect(p.fill).toBeTruthy();
  });

  it('keptSvg with nothing skipped is the traced SVG itself', () => {
    const r = tracePens(face(), {});
    expect(keptSvg(r.svg, [])).toBe(r.svg);
    expect(keptSvg(r.svg, r.palette.map((e) => e.hex))).not.toContain('<path');
  });
});
