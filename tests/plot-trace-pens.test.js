// A picture into pen shapes (Fred 2026-12-31, the Plot's tracing widget): core/plot/trace-pens.js, b-spline's own code around the
// tracing library (core/plot/tracer.js). What Fred approved on the mockup (.evidence/plot-trace/mockup.png): N pens asked gives N, repeatably, a
// small accent keeps its pen; specks leave by area; the paper colour is found along the edge; a small picture is traced at 2x;
// the traced SVG becomes one pen per colour through the ordinary-SVG import.
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  TRACE_CONTROLS, TRACE_DEFAULTS, TRACE_WORK, workScale, traceParam, pickPalette, paperColour, speckArea, tracePens, penList, keptSvg, hexToRgb, toned,
} from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-pens.js';
import { mergeColours, separateColours, cleanMerges } from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-merge.js';
import { readPlotDrawing } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plain-svg.js';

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
    expect(TRACE_DEFAULTS).toEqual({ mode: 'colour', tip: 2, from: 'found', pens: 4, bright: 0, contrast: 0, threshold: 128, specks: 3, bits: 3, smooth: 1, soften: 0 });
    const range = (k) => { const c = TRACE_CONTROLS.find((x) => x.key === k); return [c.min, c.max]; };
    expect([range('pens'), range('threshold'), range('specks'), range('smooth'), range('soften')]).toEqual([[2, 12], [1, 254], [0, 10], [0, 10], [0, 5]]);
    const shown = (p) => TRACE_CONTROLS.filter((c) => !c.when || c.when(p)).map((c) => c.key);
    expect(shown({ mode: 'colour' })).toEqual(['mode', 'tip', 'from', 'pens', 'bright', 'contrast', 'specks', 'smooth', 'soften']);
    expect(shown({ mode: 'bw' })).toEqual(['mode', 'tip', 'bright', 'contrast', 'threshold', 'specks', 'smooth']);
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

describe('made for the line width (Fred 2027-01-02)', () => {
  const at = (mm) => () => mm; // the board: one traced pixel = mm
  const BLACK = [0, 0, 0], GREY = [150, 150, 150];
  /** Every pixel a `tip` px wide line covers when it runs along colour `hex`'s shapes and fills them. */
  const inked = (r, hex, tip, w, h) => {
    const d = readPlotDrawing(keptSvg(r.svg, r.palette.map((e) => e.hex).filter((x) => x !== hex))).pens[0], k = d ? 96 / 25.4 : 1, out = new Set();
    for (const l of d ? d.lines : []) for (let n = 1; n < l.length; n++) {
      const [ax, ay] = l[n - 1].map((v) => v * k), [bx, by] = l[n].map((v) => v * k), L = Math.hypot(bx - ax, by - ay) || 1;
      for (let t = 0; t <= L; t += 0.5) for (let y = -tip; y <= tip; y++) for (let x = -tip; x <= tip; x++) {
        const px = Math.floor(ax + ((bx - ax) * t) / L + x), py = Math.floor(ay + ((by - ay) * t) / L + y);
        if (px >= 0 && py >= 0 && px < w && py < h && Math.hypot(px + 0.5 - ax - ((bx - ax) * t) / L, py + 0.5 - ay - ((by - ay) * t) / L) <= tip / 2) out.add(py * w + px);
      }
    }
    return out;
  };

  it('a wide line ends where its colour ends: the black square does not swell over the grey', () => {
    const im = () => picture(200, 200, GREY, [[60, 60, 80, 80, BLACK]]);
    const r = tracePens(im(), { pens: 2, tip: 2, specks: 0, smooth: 0 }, { fit: at(0.1) }); // 2 mm = 20 px
    const black = [...inked(r, '#000000', 20, 200, 200)].map((i) => [i % 200, Math.floor(i / 200)]);
    expect(black.length).toBeGreaterThan(2000);
    for (const v of [0, 1]) { expect(Math.min(...black.map((p) => p[v]))).toBeGreaterThanOrEqual(57); expect(Math.max(...black.map((p) => p[v]))).toBeLessThanOrEqual(142); }
  });

  it('a sliver the line cannot draw goes to the colour beside it; half the width and over is drawn', () => {
    const im = () => picture(200, 200, GREY, [[40, 40, 120, 4, BLACK], [40, 120, 120, 14, BLACK]]);
    const black = (r) => r.palette.find((e) => hexToRgb(e.hex).r < 75);
    expect(black(tracePens(im(), { pens: 2, tip: 2, specks: 0 }, { fit: at(0.1) })).pathCount).toBe(1); // 20 px line: the 4 px bar leaves
    expect(black(tracePens(im(), { pens: 2, tip: 0.3, specks: 0 }, { fit: at(0.1) })).pathCount).toBe(2);
  });

  it('a speck dropped is drawn in the colour around it: no bare spot', () => {
    const im = picture(200, 200, GREY, [[20, 20, 160, 160, BLACK], [90, 90, 9, 9, GREY]]);
    const r = tracePens(im, { pens: 2, tip: 1, specks: 6 }, { fit: at(0.1) }); // 10 px line; 81 px2 < 144
    const black = r.palette.find((e) => hexToRgb(e.hex).r < 75);
    expect(readPlotDrawing(keptSvg(r.svg, r.palette.map((e) => e.hex).filter((x) => x !== black.hex))).pens[0].lines.length).toBe(1); // no hole left in it
  });

  it('the lightest colour is drawn first, black last', () => {
    const r = tracePens(picture(200, 200, BLACK, [[20, 20, 70, 70, WHITE], [110, 110, 70, 70, GREY]]), { pens: 3 }, { fit: at(0.5) });
    expect(r.palette.map((e) => e.hex)).toEqual(['#ffffff', '#969696', '#000000']);
    expect(readPlotDrawing(r.svg).pens.map((p) => p.colour)).toEqual(['#ffffff', '#969696', '#000000']);
  });

  it('Brightness lifts the middle tones, black and white stay; Contrast spreads them', () => {
    const im = picture(3, 1, BLACK, [[1, 0, 1, 1, [100, 100, 100]], [2, 0, 1, 1, WHITE]]), v = (q) => [q.data[0], q.data[4], q.data[8]];
    const [k, mid, w] = v(toned(im, 50, 0));
    expect([k, w]).toEqual([0, 255]);
    expect(mid).toBeGreaterThan(130);
    expect(v(toned(im, 0, 50))[1]).toBeLessThan(80);
    expect(toned(im, 0, 0)).toBe(im);
  });
});

describe('merged colours (Fred 2027-01-02)', () => {
  const K1 = [10, 10, 10], K2 = [60, 60, 60], GREY = [160, 160, 160];
  const im = (shift = 0) => picture(200, 200, WHITE, [[20, 20, 60, 120, K1.map((v) => v + shift)], [80, 20, 60, 120, K2.map((v) => v + shift)], [20, 150, 120, 30, GREY]]);
  const merges = mergeColours([], '#0a0a0a', '#3c3c3c');

  it('two blacks merged are one shape in the colour dropped on, and take their paths together', () => {
    const r = tracePens(im(), { pens: 4 }, { merges });
    expect(r.palette.map((e) => [e.hex, e.pathCount, e.members.length])).toEqual([['#ffffff', 1, 1], ['#a0a0a0', 1, 1], ['#3c3c3c', 1, 2]]);
    expect(tracePens(im(), { pens: 4 }).palette.length).toBe(4);
  });

  it('holds on a new trace whose colours moved a little; kept aside when they are gone', () => {
    expect(tracePens(im(6), { pens: 4 }, { merges }).palette.map((e) => e.hex)).toEqual(['#ffffff', '#a0a0a0', '#424242']);
    const gone = tracePens(im(), { mode: 'bw' }, { merges });
    expect([gone.merges, gone.lost]).toEqual([[], merges]);
  });

  it('merging into a merged colour joins it; Separate gives them all back', () => {
    const all = mergeColours(merges, '#3c3c3c', '#a0a0a0');
    expect(all).toEqual([{ target: '#a0a0a0', members: ['#a0a0a0', '#3c3c3c', '#0a0a0a'] }]);
    expect(separateColours(all, '#a0a0a0')).toEqual([]);
    expect(cleanMerges([null, { target: 'x' }, { target: '#a0a0a0', members: ['#a0a0a0'] }])).toEqual([]);
  });
});

describe('deleted colours (Fred 2027-01-02, "add the delete on each row")', () => {
  // a middle tone whose left half is lighter and right half darker, between a light and a dark one, on white
  const LIGHT = [200, 200, 200], DARK = [40, 40, 40], M1 = [134, 134, 134], M2 = [106, 106, 106];
  const im = () => picture(240, 120, WHITE, [[10, 10, 50, 100, LIGHT], [60, 10, 60, 100, M1], [120, 10, 60, 100, M2], [180, 10, 50, 100, DARK]]);
  const run = (drops, params = { pens: 4 }, more = {}) => tracePens(im(), params, { drops, ...more });
  const at = (r, x) => r.grid.hexes[r.grid.labels[60 * 240 + x]];
  const all = run(null), lum = (e) => hexToRgb(e.hex).r, nonPaper = all.palette.filter((e) => e.hex !== all.paper).sort((a, b) => lum(b) - lum(a)), [light, mid, dark] = nonPaper.map((e) => e.hex);

  it('its area is shared between the closest colours left, the others keep their shade, and nothing is left bare', () => {
    expect([nonPaper.length, all.paper, at(all, 90), at(all, 150)]).toEqual([3, '#ffffff', mid, mid]);
    const r = run([mid]);
    expect(r.palette.map((e) => e.hex).sort()).toEqual(['#ffffff', light, dark].sort());
    expect([at(r, 30), at(r, 90), at(r, 150), at(r, 200), at(r, 3)]).toEqual([light, light, dark, dark, '#ffffff']);
    expect(r.drops).toEqual([mid]);
  });
  it('the lightest one goes to its neighbour, never to the paper; the last one stays', () => {
    expect(at(run([light]), 30)).toBe(mid);
    expect(run([light, mid, dark]).palette.length).toBe(4);
    expect(run(['#ffffff']).drops).toEqual([]);
  });
  it('a merged colour goes whole; kept aside where it does not hold', () => {
    const r = run([mid], { pens: 4 }, { merges: mergeColours([], light, mid) });
    expect(r.palette.map((e) => e.hex).sort()).toEqual(['#ffffff', dark].sort());
    const bw = run([mid], { mode: 'bw' });
    expect([bw.drops, bw.lostDrops, bw.palette.length]).toEqual([[], [mid], 2]);
  });
});

describe('My pens (Fred 2027-01-02: "predefine my pen colors and let the trace app use that as best it can")', () => {
  const OWN = ['#000000', '#1e50c8', '#ffb030', '#c81e82', '#ffffff'];
  it('only pens of the list are used, each part of the picture in the nearest one; a pen with no use stays out', () => {
    const r = tracePens(face(), { from: 'mine', pens: 12, specks: 0 }, { own: OWN });
    expect(r.palette.map((e) => e.hex).sort()).toEqual(['#000000', '#c81e82', '#ffb030', '#ffffff']);
  });
  it('fewer layers than pens: the ones that matter most', () => {
    const r = tracePens(face(), { from: 'mine', pens: 2, specks: 0 }, { own: OWN });
    expect(r.palette.map((e) => e.hex)).toEqual(['#ffffff', '#ffb030']);
  });
  it('an empty list: the colours come from the picture', () => {
    expect(tracePens(face(), { from: 'mine' }, { own: [] }).svg).toBe(tracePens(face(), {}).svg);
  });

  describe('pens of different widths ("a pen can only use a single width, I can have multiple widths in a set")', () => {
    // 200 x 200 px at 0.25 mm a pixel: a black block 15 mm wide, and five black slats 0.75 mm thick, 2 mm apart, on grey
    const slats = () => {
      const data = new Uint8ClampedArray(200 * 200 * 4);
      for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) {
        const dark = (x >= 20 && x < 80 && y >= 20 && y < 80) || (x >= 110 && x < 170 && y >= 100 && y < 140 && (y - 100) % 8 < 3), v = dark ? 0 : 150;
        data.set([v, v, v, 255], (y * 200 + x) * 4);
      }
      return { width: 200, height: 200, data };
    };
    const run = (own, more = {}) => tracePens(slats(), { from: 'mine', pens: 6, specks: 1, smooth: 0 }, { own, fit: () => 0.25, ...more });
    const WIDE = [{ hex: '#969696', mm: 2 }, { hex: '#000000', mm: 2 }];
    const shapesOf = (r, hex) => (r.svg.match(new RegExp(`<path fill="rgb\\(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')}\\)"`, 'g')) || []).length;

    it('wide pens alone lose the slats; a thin pen draws them, last, and leaves the block to the wide one', () => {
      expect(run(WIDE).palette.map((e) => [e.hex, e.pathCount])).toEqual([['#969696', 1], ['#000000', 1]]);
      const r = run([...WIDE, { hex: '#000000', mm: 0.5 }]), fine = r.palette[r.palette.length - 1];
      expect(r.palette.map((e) => e.mm)).toEqual([2, 2, 0.5]);
      expect(fine.pathCount).toBe(5);
      expect(r.palette.find((e) => e.hex === '#000000').pathCount).toBe(1);
      expect([fine.box.x0 > 105, fine.box.y0 > 95]).toEqual([true, true]); // nothing on the block
      expect(r.svg.lastIndexOf('rgb(0,0,0)')).toBeLessThan(r.svg.indexOf('rgb(0,0,1)'));
      expect(shapesOf(r, '#000001')).toBe(5);
    });
    it('a thin pen with no detail to draw is not used', () => {
      expect(run([...WIDE, { hex: '#ff0000', mm: 0.5 }]).palette.map((e) => e.hex)).toEqual(['#969696', '#000000']);
    });
    it('the thin black merged into the wide one: no fine layer', () => {
      const r = run([...WIDE, { hex: '#000000', mm: 0.5 }], { merges: [{ target: '#000000', members: ['#000000', '#000001'] }] });
      expect(r.palette.map((e) => e.mm)).toEqual([2, 2]);
    });
    it('the list: a colour alone is a 2 mm pen; the same pen once; the same colour in two widths = two pens', () => {
      expect(penList(['#FF0000', '#ff0000', { hex: '#ff0000', mm: 0.7 }, { hex: '#ff0000', mm: 0.7 }, { hex: 'red' }, null, { hex: '#00ff00', mm: 99 }]))
        .toEqual([{ hex: '#ff0000', mm: 2 }, { hex: '#ff0001', mm: 0.7 }, { hex: '#00ff00', mm: 5 }]);
      const list = penList(['#000000', { hex: '#000000', mm: 0.5 }]);
      expect(penList(list)).toEqual(list);
    });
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
