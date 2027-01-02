/**
 * DOTS in a Plot (Fred 2027-01-02, pointillism): a traced colour filled, dotted or both; the dots scattered, mixed from the pens'
 * colours after the photo's shading; a layer of dots goes through the board, the re-trace, the plot file and the pen's G-code.
 */
import { describe, it, expect } from 'vitest';
import { scatter, traceDots, dotGap, DOT_GAP } from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-dots.js';
import { traceRounds, traceStrokes, traceBlotches, traceVeins } from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-organic.js';
import { markLines } from '../bspline-frame-builder/b-spline-gen/html/core/plot/marks.js';
import { traceBenday } from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-benday.js';
import { traceLines } from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-lines.js';
import { tracePens, TRACE_DEFAULTS } from '../bspline-frame-builder/b-spline-gen/html/core/plot/trace-pens.js';
import { newPlotFeature, withDrawing, withRetrace, plotOnBoard, plotSummary, orderDots, isDotsLayer, layerIcon, markText, plotRecordOf } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-place.js';
import { plotSvgText, plotCurvesPayload } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plot-send.js';
import { penProgram, orderDots as walk, PEN_GCODE } from '../bspline-frame-builder/b-spline-gen/html/core/plot/pen-gcode.js';
import { parsePlainSvg } from '../bspline-frame-builder/b-spline-gen/html/core/plot/plain-svg.js';

/** A w x h picture, each pixel colour(x, y). */
function picture(w, h, colour) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...colour(x, y), 255], (y * w + x) * 4);
  return { width: w, height: h, data };
}
const BLACK = { hex: '#101010', mm: 2 }, RED = { hex: '#d02020', mm: 2 }, BLUE = { hex: '#2040c0', mm: 2 };
const one = (pic, under, own, more = {}) => traceDots({ picture: pic, labels: new Uint8Array(pic.width * pic.height), under: [under], own, mmPerPx: 0.5, ...more });
const count = (r, hex) => { const p = r.pens.find((q) => q.hex === hex); return p ? p.points.length / 2 : 0; };

describe('the scatter', () => {
  const pts = scatter(200, 120, 6, (i) => i % 200 < 100), at = Array.from({ length: pts.length / 2 }, (_, k) => [pts[2 * k], pts[2 * k + 1]]);
  it('keeps to its area, its distance, and leaves no hole', () => {
    expect(at.every(([x]) => x < 100)).toBe(true);
    let least = Infinity; at.forEach((a, i) => at.slice(i + 1).forEach((b) => { least = Math.min(least, Math.hypot(a[0] - b[0], a[1] - b[1])); }));
    expect(least).toBeGreaterThanOrEqual(6);
    for (let y = 3; y < 120; y += 5) for (let x = 3; x < 98; x += 5) expect(Math.min(...at.map((a) => Math.hypot(a[0] - x, a[1] - y)))).toBeLessThan(8);
  });
  it('is not a grid, and is the same every time', () => {
    expect(new Set(at.map(([, y]) => Math.round(y * 2))).size).toBeGreaterThan(100);
    expect(scatter(200, 120, 6, (i) => i % 200 < 100)).toEqual(pts);
  });
});

describe('the pens of the dots', () => {
  it('follow the shading: more black where the photo is darker, none on white', () => {
    const r = one(picture(300, 60, (x) => Array(3).fill(Math.round(255 * (x / 299)))), null, [BLACK]), xs = r.pens[0].points.filter((_, i) => i % 2 === 0);
    const in3 = [0, 1, 2].map((k) => xs.filter((x) => Math.floor(x / 100) === k).length);
    expect(in3[0]).toBeGreaterThan(in3[1]); expect(in3[1]).toBeGreaterThan(in3[2] * 2);
    expect(one(picture(60, 60, () => [255, 255, 255]), null, [BLACK, { hex: '#ffffff', mm: 2 }], { chosen: [BLACK.hex, '#ffffff'] }).count).toBe(0);
  });
  it('mix: purple comes out of red and blue', () => {
    const r = one(picture(120, 120, () => [140, 40, 130]), null, [BLACK, RED, BLUE], { chosen: [RED.hex, BLUE.hex] });
    expect(count(r, RED.hex)).toBeGreaterThan(50); expect(count(r, BLUE.hex)).toBeGreaterThan(50); expect(count(r, BLACK.hex)).toBe(0);
  });
  it('over a fill land only where the photo is another colour than the fill', () => {
    const pic = picture(200, 100, (x) => (x < 100 ? [200, 160, 120] : [90, 60, 40])), r = one(pic, '#c8a078', [BLACK, { hex: '#5a3c28', mm: 2 }]);
    const xs = r.pens.flatMap((p) => p.points.filter((_, i) => i % 2 === 0));
    expect(xs.filter((x) => x < 90).length).toBeLessThan(5); expect(xs.filter((x) => x > 110).length).toBeGreaterThan(150);
  });
  it('stay out of the colours that are not dotted', () => {
    const pic = picture(100, 100, () => [60, 60, 60]), labels = Uint8Array.from({ length: 10000 }, (_, i) => (i % 100 < 50 ? 0 : 1));
    const r = traceDots({ picture: pic, labels, under: [undefined, null], own: [BLACK], mmPerPx: 0.5 });
    expect(r.count).toBeGreaterThan(50); expect(r.pens[0].points.filter((_, i) => i % 2 === 0).every((x) => x >= 50)).toBe(true);
  });
  it('are a few that matter when the app picks them, and the spacing follows the widest', () => {
    const own = [BLACK, RED, BLUE, { hex: '#20a040', mm: 2 }, { hex: '#f0d020', mm: 2 }], r = one(picture(120, 120, (x) => Array(3).fill(x * 2)), null, own);
    expect(r.used).toContain(BLACK.hex); expect(r.used.length).toBeLessThan(own.length);
    expect(r.gapMm).toBe(1.7); expect(dotGap(0, [{ mm: 0.7 }])).toBe(0.6); expect(dotGap(99, own)).toBe(DOT_GAP.max);
  });
  it('a trace says which pixel went to which colour', () => {
    const r = tracePens(picture(120, 120, (x) => (x < 60 ? [255, 255, 255] : [20, 20, 20])), { ...TRACE_DEFAULTS, pens: 2 }, { fit: () => 0.5 });
    const at = (x, y) => r.grid.hexes[r.grid.labels[y * 120 + x]];
    expect([at(10, 60), at(110, 60)]).toEqual(['#ffffff', '#141414']);
  });
});

describe('shading lines (Fred 2027-01-02: "build shading lines into the app")', () => {
  const PENCIL = { hex: '#101010', mm: 0.5 }, strokes = (r, k = 0) => { const p = r.pens[k].points, out = []; for (let i = 0; i < p.length; i += 4) out.push(p.slice(i, i + 4)); return out; };
  const lines = (pic, under, own, more = {}) => traceLines({ picture: pic, labels: new Uint8Array(pic.width * pic.height), under: [under], own, mmPerPx: 0.25, ...more });
  const length = (s) => s.reduce((n, [a, b, c, d]) => n + Math.hypot(c - a, d - b), 0);
  const grey = (v) => () => [v, v, v];
  it('stand closer where the photo is darker, and nowhere on white', () => {
    const at = [230, 180, 120, 60].map((v) => length(strokes(lines(picture(200, 200, grey(v)), null, [PENCIL]))));
    expect([...at].sort((a, b) => a - b)).toEqual(at); expect(at[3]).toBeGreaterThan(at[0] * 3);
    expect(lines(picture(200, 200, grey(255)), null, [PENCIL]).count).toBe(0);
  });
  it('are one way for a pen, solid in its own tone, and never shorter than 1.5 mm', () => {
    const r = lines(picture(200, 200, grey(16)), null, [PENCIL]), s = strokes(r), angle = s.map(([a, b, c, d]) => Math.round((Math.atan2(d - b, c - a) * 180) / Math.PI));
    expect(new Set(angle).size).toBe(1);
    expect(Math.min(...s.map(([a, b, c, d]) => Math.hypot(c - a, d - b)))).toBeGreaterThanOrEqual(6);
    expect((length(s) * 2) / 40000).toBeGreaterThan(0.95); // 2 px wide lines cover it
    expect(r.pens[0]).toMatchObject({ kind: 'lines', mm: 0.5 });
  });
  it('a second, darker pen takes over in the shadows and crosses the first', () => {
    const BROWN = { hex: '#9c6a4a', mm: 0.5 }, r = lines(picture(300, 200, (x) => Array(3).fill(Math.round(240 - x * 0.75))), '#f2d0b0', [PENCIL, BROWN], { chosen: [PENCIL.hex, BROWN.hex] });
    expect(r.pens.map((p) => p.hex)).toEqual([BROWN.hex, PENCIL.hex]);
    const mid = (s) => s.reduce((n, q) => n + (q[0] + q[2]) / 2, 0) / s.length, way = (q) => Math.atan2(q[3] - q[1], q[2] - q[0]);
    expect(mid(strokes(r, 1))).toBeGreaterThan(mid(strokes(r, 0)) + 20);
    expect(Math.abs(way(strokes(r, 0)[0]) - way(strokes(r, 1)[0]))).toBeGreaterThan(0.5);
  });
  it('a lighter pen puts the lights in over a dark fill; a green stays out of the skin', () => {
    const pic = picture(200, 200, (x) => (x < 100 ? [30, 30, 30] : [200, 200, 200])), r = lines(pic, '#1e1e1e', [{ hex: '#e0e0e0', mm: 0.5 }]);
    expect(strokes(r).every(([a, , c]) => Math.max(a, c) >= 98)).toBe(true); expect(r.count).toBeGreaterThan(10);
    const skin = lines(picture(200, 200, () => [170, 110, 80]), '#f2d0b0', [{ hex: '#8a4a30', mm: 0.5 }, { hex: '#1f8f6c', mm: 0.5 }], { chosen: ['#8a4a30', '#1f8f6c'] });
    expect(skin.pens.map((p) => p.hex)).toEqual(['#8a4a30']);
    const pale = lines(picture(200, 200, () => [205, 180, 160]), '#f2d0b0', [{ hex: '#a8593a', mm: 0.5 }, { hex: '#5a3324', mm: 0.5 }, { hex: '#1f8f6c', mm: 0.5 }], { chosen: ['#a8593a', '#5a3324', '#1f8f6c'] });
    expect(pale.pens.map((p) => p.hex)).not.toContain('#1f8f6c'); expect(pale.count).toBeGreaterThan(10);
  });
  it('add only what the fill left out: nothing over a fill of the photo\'s own tone, nor one black over another', () => {
    expect(lines(picture(200, 200, grey(120)), '#787878', [PENCIL]).count).toBe(0);
    expect(lines(picture(200, 200, () => [30, 24, 20]), '#0e0a08', [{ hex: '#1c1412', mm: 0.5 }]).count).toBe(0);
  });
  it('keep to their areas, and the app picks the pens when asked', () => {
    const labels = Uint8Array.from({ length: 40000 }, (_, i) => (i % 200 < 100 ? 0 : 1)), r = traceLines({ picture: picture(200, 200, grey(60)), labels, under: [undefined, null], own: [PENCIL, { hex: '#20a040', mm: 0.5 }], mmPerPx: 0.25 });
    expect(r.used).toEqual([PENCIL.hex]);
    expect(strokes(r).every(([a, , c]) => Math.min(a, c) >= 99)).toBe(true);
  });
});

describe('Ben-Day dots (Fred 2027-01-02: "this is different than stippling, we keep both")', () => {
  const PEN = { hex: '#101010', mm: 2 }, grey = (v) => () => [v, v, v];
  const run = (pic, under, own, more = {}) => traceBenday({ picture: pic, labels: new Uint8Array(pic.width * pic.height), under: [under], own, mmPerPx: 0.25, ...more });
  const spots = (r, k = 0) => { const p = r.pens[k].points, out = []; for (let i = 0; i < p.length; i += 2) out.push([p[i], p[i + 1]]); return out; };
  it('sit on a grid: every dot has its nearest neighbours at the same distance, closer as the tone darkens', () => {
    const near = (v) => { const s = spots(run(picture(300, 300, grey(v)), null, [PEN])).filter(([x, y]) => x > 60 && x < 240 && y > 60 && y < 240); return s.map(([x, y]) => Math.min(...s.filter((q) => q[0] !== x || q[1] !== y).map(([a, b]) => Math.hypot(a - x, b - y)))); };
    const at = [190, 130, 30].map((v) => near(v)), g = (0.82 * 2) / 0.25;
    for (const d of at) expect(Math.max(...d) - Math.min(...d)).toBeLessThan(1e-6);
    [2, Math.SQRT2, 1].forEach((k, i) => expect(at[i][0]).toBeCloseTo(k * g, 5));
  });
  it('the tone goes in flat steps: a little darker is the same pattern; none on white or on a fill of that tone', () => {
    const n = (v, under = null) => run(picture(300, 300, grey(v)), under, [PEN]).count;
    expect(n(185)).toBe(n(195)); expect(n(255)).toBe(0); expect(n(120, '#787878')).toBe(0);
  });
  it('a darker pen goes over the lighter one, its grid at another angle; on the board they are Ben-Day layers in that order, after the fills', () => {
    const BROWN = { hex: '#a8593a', mm: 2 }, r = run(picture(300, 300, () => [70, 40, 28]), '#f2d0b0', [PEN, BROWN], { chosen: [PEN.hex, BROWN.hex] });
    expect(r.pens.map((p) => [p.hex, p.kind])).toEqual([[BROWN.hex, 'benday'], [PEN.hex, 'benday']]);
    const rec = withDrawing(newPlotFeature([]), drawing(r.pens), '');
    expect(orderDots(rec).pens.map((p) => p.name)).toEqual(['Black', 'Brown Ben-Day', 'Black Ben-Day']);
    expect(markText(rec.pens[2])).toMatch(/ dots$/); expect(layerIcon(rec.pens[2])).toBe('plot-benday');
  });
});

describe('Rounds, Brush strokes, Blotches, Veins (Fred 2027-01-02: "all 4 organic are great and these 2 too")', () => {
  const PEN = { hex: '#101010', mm: 2 }, PX = 0.25, WAYS = [['rounds', traceRounds], ['strokes', traceStrokes], ['blotches', traceBlotches], ['veins', traceVeins]];
  const half = (v) => (x) => (x < 200 ? [v, v, v] : [255, 255, 255]); // tone on the left half only
  const run = (make, tone, under = null, more = {}) => make({ picture: picture(400, 300, tone), labels: new Uint8Array(400 * 300), under: [under], own: [PEN], mmPerPx: PX, ...more });
  /** The share of the left half the pen covers, drawn with its round tip. */
  const cover = (lines) => {
    const on = new Uint8Array(400 * 300), r = PEN.mm / PX / 2;
    const dab = (x, y) => { for (let j = Math.ceil(y - r); j <= y + r; j++) for (let i = Math.ceil(x - r); i <= x + r; i++) if (i >= 0 && j >= 0 && i < 400 && j < 300 && Math.hypot(i - x, j - y) <= r) on[j * 400 + i] = 1; };
    for (const l of lines) { dab(...l[0]); for (let k = 1; k < l.length; k++) { const [a, b] = [l[k - 1], l[k]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let s = 1; s <= n; s++) dab(a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n); } }
    let n = 0; for (let y = 20; y < 280; y++) for (let x = 20; x < 180; x++) n += on[y * 400 + x];
    return n / (260 * 160);
  };
  const lines = (r) => (r.pens[0] ? markLines({ ...r.pens[0], dots: r.pens[0].points }) : []);
  it.each(WAYS)('%s: more of it where it is darker, none on white or on a fill of that tone, none outside the tone; the same again each time', (kind, make) => {
    const at = [200, 140, 70].map((v) => run(make, half(v))), c = at.map((r) => cover(lines(r)));
    expect(c[0]).toBeGreaterThan(0.03); expect(c[1]).toBeGreaterThan(c[0] + 0.1); expect(c[2]).toBeGreaterThan(c[1] + 0.1);
    expect(at[1].pens[0].kind).toBe(kind); expect(at[1].count).toBe(lines(at[1]).length);
    expect(Math.max(...lines(at[1]).flat().map((q) => q[0]))).toBeLessThan(200 + PEN.mm / PX);
    expect(run(make, () => [255, 255, 255]).count).toBe(0); expect(run(make, () => [120, 120, 120], '#787878').count).toBe(0);
    expect(run(make, half(140))).toEqual(at[1]);
  });
  it.each(WAYS)('%s: a layer on the board with its name, count and icon; saved and opened, its lines are the same', (kind, make) => {
    const r = run(make, half(120)), rec = withDrawing(newPlotFeature([]), drawing(r.pens), ''), pen = rec.pens.find((p) => p.kind === kind);
    expect(pen.name).toBe({ rounds: 'Black rounds', strokes: 'Black brush strokes', blotches: 'Black blotches', veins: 'Black veins' }[kind]);
    expect(layerIcon(pen)).toBe(`plot-${kind}`); expect(markText(pen)).toMatch(/^[\d,]+ (round|stroke|line)s$/);
    const ink = (q) => plotOnBoard(q, null).filter((p) => p.marks).flatMap((p) => p.lines);
    expect(ink(rec).length).toBe(r.count); expect(ink(rec).flat().every((q) => q.every(Number.isFinite))).toBe(true);
    expect(ink(JSON.parse(JSON.stringify(rec)))).toEqual(ink(rec));
  });
  it('a solid blotch is filled to its edge: a black square is black all over', () => {
    expect(cover(lines(run(traceBlotches, half(16))))).toBeGreaterThan(0.97);
  });
});

const SQUARE = (fill) => `<svg viewBox="0 0 100 100" width="100mm" height="100mm"><path fill="${fill}" d="M 10 10 L 90 10 L 90 90 L 10 90 Z"/></svg>`;
const drawing = (dots, fill = '#101010') => ({ ...parsePlainSvg(SQUARE(fill)), dots });
const DOTTED = [{ hex: '#101010', mm: 2, points: [20, 20, 30, 20, 20, 40] }, { hex: '#d02020', mm: 2, points: [50, 50] }];
describe('a layer of dots on the board', () => {
  const rec = withDrawing(newPlotFeature([]), drawing(DOTTED), 'cat.png');
  it('is a layer per pen after the fills, one point a dot, said in the summary', () => {
    expect(rec.pens.map((p) => p.name)).toEqual(['Black', 'Black stippling', 'Red stippling']);
    expect(plotSummary(rec)).toBe('3 layers · 1 shape · 4 dots');
    const b = plotOnBoard({ ...rec, scale: 2 }, null).find((p) => p.name === 'Black stippling');
    expect(b.lines.map((l) => l.length)).toEqual([1, 1, 1]);
    expect((b.lines[1][0][0] - b.lines[0][0][0]) * 25.4).toBeCloseTo(20, 6);
  });
  it('a pen that fills and dots is loaded once: its fill last, its dots first', () => {
    const many = { ...rec, pens: [{ ...rec.pens[0], id: 'a', colour: '#d02020', widthMm: 2 }, { ...rec.pens[0], id: 'b', colour: '#2040c0', widthMm: 2 }, ...rec.pens.slice(1)] };
    expect(orderDots(many).pens.map((p) => p.id)).toEqual(['b', 'a', rec.pens[2].id, rec.pens[1].id]);
  });
  it('a re-trace puts the new dots in the same layers, with their settings; no dots, no layer', () => {
    const mine = { ...rec, trace: {}, pens: rec.pens.map((p) => (p.name === 'Black stippling' ? { ...p, colour: '#333333', name: 'Shade', named: true, visible: false } : p)) };
    const next = withRetrace(mine, drawing([{ hex: '#101010', mm: 2, points: [60, 60] }]), {});
    expect(next.pens.filter(isDotsLayer)).toHaveLength(1);
    expect(next.pens.find(isDotsLayer)).toMatchObject({ name: 'Shade', colour: '#333333', visible: false, dots: [60, 60] });
    expect(withRetrace(mine, parsePlainSvg(SQUARE('#101010')), {}).pens.some(isDotsLayer)).toBe(false);
  });
  it('dots alone make a Plot', () => {
    const r = withDrawing(newPlotFeature([]), { ...parsePlainSvg('<svg viewBox="0 0 9 9" width="9mm" height="9mm"></svg>'), dots: DOTTED }, '');
    expect(plotRecordOf(r).pens.map((p) => p.lines.length)).toEqual([3, 1]);
  });
  const STROKES = [{ hex: '#101010', mm: 0.5, kind: 'lines', points: [20, 20, 30, 20, 20, 40, 30, 40] }];
  it('shading lines are a layer too: two points a stroke, in the plot file and the pen file, never in the Fusion sketches', () => {
    const r = withDrawing(newPlotFeature([]), drawing(STROKES), ''), shade = r.pens[1];
    expect([shade.name, markText(shade), plotSummary(r)]).toEqual(['Black cross-hatching', '2 lines', '2 layers · 1 shape · 2 lines']);
    expect([layerIcon(r.pens[0]), layerIcon(shade), layerIcon({ ...shade, kind: 'dots' }), layerIcon({ lines: [] })]).toEqual(['plot-fill', 'plot-crosshatch', 'plot-stipple', 'plot-pen']);
    const only = { ...r, pens: [shade] };
    expect(plotOnBoard(r, null)[1].lines.map((l) => l.length)).toEqual([2, 2]);
    expect((plotSvgText([only], null, 8, 8).match(/<polyline/g) || []).length).toBe(2);
    expect(plotCurvesPayload({ records: [only], sample: () => ({ z: 1, slopeDeg: 0, inside: true }) }).pens).toEqual([]);
  });
  it('re-traced from dots to lines, the marker keeps its layer and settings; its own name follows', () => {
    const mine = { ...rec, trace: {}, pens: rec.pens.map((p) => (p.name === 'Black stippling' ? { ...p, visible: false } : p)) }, next = withRetrace(mine, drawing(STROKES), {});
    expect(next.pens.filter(isDotsLayer)).toHaveLength(1);
    expect(next.pens.find(isDotsLayer)).toMatchObject({ id: rec.pens[1].id, name: 'Black cross-hatching', kind: 'lines', visible: false });
  });
  const flat = (x, y) => ({ z: 1, slopeDeg: 0, inside: true, x, y });
  it('goes into the plot file, not into the Fusion sketches', () => {
    const only = { ...rec, pens: rec.pens.slice(1) };
    expect((plotSvgText([only], null, 8, 8).match(/<polyline/g) || []).length).toBe(4);
    expect(plotCurvesPayload({ records: [only], sample: flat }).pens).toEqual([]);
  });
  it('is its own toolpath: touch, rest, a short lift over what is on the way, the nearest next', () => {
    const setup = { name: 'Top', zero: [0, 0, 1], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], stock: { lo: [-4, -4, 0], hi: [4, 4, 0] } };
    const wall = (x) => ({ z: x > 0.45 && x < 0.55 ? 1.2 : 1, slopeDeg: 0, inside: true });
    const r = penProgram({ pen: { name: 'Black stippling', widthMm: 2, lines: [[[0, 0]], [[1, 0]], [[0.2, 0]]] }, setup, sample: wall, topZ: 1.2 });
    const moves = r.text.split('\n').filter((l) => /^(G0|G1|G4) /.test(l));
    expect(r.lines).toBe(3);
    expect(moves.filter((l) => l === `G4 P${PEN_GCODE.dotWaitS}`)).toHaveLength(3);
    expect(moves.filter((l) => /^G0 X/.test(l)).map((l) => +/X(-?[\d.]+)/.exec(l)[1])).toEqual([0, 5.08, 25.4]);
    const lifts = moves.flatMap((l, i) => (/^G0 Z/.test(l) && /^G0 X/.test(moves[i + 1] || '') ? [+/Z(-?[\d.]+)/.exec(l)[1]] : []));
    expect(lifts).toEqual([1.5, 6.58]); // 1.5 over the flat, then 1.5 over the 5.08 mm wall
  });
  it('the walk takes every dot once, the nearest first', () => {
    const dots = Array.from({ length: 400 }, (_, i) => [(i * 37) % 20 + (i % 3) * 0.1, Math.floor(i / 20) + ((i * 7) % 5) * 0.1]), w = walk(dots);
    expect(new Set(w).size).toBe(400);
    for (let k = 0; k < 30; k++) { const rest = w.slice(k + 1), d = (q) => Math.hypot(q[0] - w[k][0], q[1] - w[k][1]); expect(d(w[k + 1])).toBeCloseTo(Math.min(...rest.map(d)), 9); }
  });
});
