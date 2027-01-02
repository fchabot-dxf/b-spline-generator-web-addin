/**
 * The pen's G-code from the app (Fred 2027-01-02): core/plot/pen-gcode.js. The file is read back move by move and turned into board
 * points again, by hand-written maths of the setup on Fred's "jean 4x6" (X along the board's back, Y to its left, the zero at
 * (2.75, -6.375, 0.80879)), never by the module's own. FAIL-BEFORE: the file did not exist.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PEN_GCODE, PEN_SAVE, penProgram, orderLines, straighten } from '../bspline-frame-builder/b-spline-gen/html/core/plot/pen-gcode.js';
import { PLOT_DRAPE, reliefSampler } from '../bspline-frame-builder/b-spline-gen/html/core/plot/relief-drape.js';

const MM = 25.4, W = 3.5, H = 5.5;
const SETUP = { name: 'Setup2 (2)', zero: [2.75, -6.375, 0.80879], axes: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], stock: { lo: [0, 0, -1], hi: [12.75, 5.5, 0] }, model: { lo: [3.625, 1, -0.93], hi: [9.125, 4.5, -0.07] } };
const toBoard = ({ x, y, z }) => [2.75 - y / MM, -6.375 + x / MM, 0.80879 + z / MM];
/** The moves in work coordinates: [{ g, x, y, z, f }]; the G53 ones apart. */
function moves(text) {
  const at = { x: NaN, y: NaN, z: NaN }, out = [];
  for (const line of text.split('\n')) {
    const m = /^G([01]) /.exec(line);
    if (!m) continue;
    const from = { ...at };
    for (const [, k, v] of line.matchAll(/([XYZ])(-?[\d.]+)/g)) at[k.toLowerCase()] = Number(v);
    out.push({ g: m[1], from, ...at, line });
  }
  return out;
}
const NX = 71, NZ = 111;
const grid = (f) => { const h = new Float32Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) h[j * NX + i] = f(-W / 2 + i * W / (NX - 1), -H / 2 + j * H / (NZ - 1)); return h; };
const relief = (f) => { const heights = grid(f); return { sample: reliefSampler({ heights, nx: NX, nz: NZ, widthIn: W, heightIn: H }), topZ: heights.reduce((a, b) => Math.max(a, b)) }; };
const cross = (x, y, r = 0.1) => [[[x - r, y], [x + r, y]], [[x, y - r], [x, y + r]]];

describe('the pen tip', () => {
  // a 45-degree-plus wall: 0.2 in left, 0.7 in right, the slope in between steep
  const wall = relief((x) => 0.2 + 0.5 / (1 + Math.exp(-x / 0.03)));
  const reach = (text, r) => { // how deep a ball of radius r (mm) goes into the relief, the press taken out: the worst of the moves
    let worst = -Infinity;
    for (const m of moves(text).filter((q) => q.g === '1' && /X/.test(q.line))) {
      const [x, y, z] = toBoard(m);
      for (let a = -r; a <= r; a += r / 20) for (let b = -r; b <= r; b += r / 20) {
        const d2 = a * a + b * b; if (d2 > r * r) continue;
        worst = Math.max(worst, wall.sample(x + a / MM, y + b / MM).z * MM - (z * MM + PLOT_DRAPE.pressMm + r - Math.sqrt(r * r - d2)));
      }
    }
    return worst;
  };
  const line = [[[-0.6, 0], [0.6, 0]], [[0.02, -1], [0.02, 1]]];

  it('a 2 mm tip stays out of a steep wall, touching it (the LinuxCNC simulator, 2027-01-02: up to 3.6 mm inside)', () => {
    const { text } = penProgram({ pen: { name: 'Blue', widthMm: 2, lines: line }, setup: SETUP, ...wall });
    const deep = reach(text, 1);
    expect(deep).toBeLessThan(0.05);
    expect(deep).toBeGreaterThan(-0.05);
    expect(text).toContain('(Pen tip: 2 mm, round.');
  });

  it('on the flat the tip is the surface, whatever its width', () => {
    for (const widthMm of [0.5, 2]) {
      const { text } = penProgram({ pen: { name: 'x', widthMm, lines: cross(0, 0) }, setup: SETUP, ...relief(() => 0.3) });
      for (const m of moves(text).filter((q) => q.g === '1' && /X/.test(q.line))) expect(toBoard(m)[2] * MM).toBeCloseTo(0.3 * MM - PLOT_DRAPE.pressMm, 2);
    }
  });
});

describe('the pen file', () => {
  it('draws on the relief where the setup says: every drawing move back on its line, the press under the surface', () => {
    const R = relief((x, y) => 0.4 + 0.05 * Math.sin(12 * x) * Math.cos(9 * y));
    const lines = [...cross(0, 0), ...cross(1.5, 2.5), ...cross(-1.5, -2.5)];
    const { text, lines: n } = penProgram({ pen: { name: 'Blue', widthMm: 0.01, lines }, setup: SETUP, ...R });
    expect(n).toBe(6);
    const drawn = moves(text).filter((m) => m.g === '1' && /X/.test(m.line)).map(toBoard);
    expect(drawn.length).toBeGreaterThan(12);
    // halfway along each move too: the straight pieces stay on the relief (the drape's 0.02 mm + the straightening's 0.02)
    for (const m of moves(text).filter((q) => q.g === '1' && /X/.test(q.line))) {
      const [x, y, z] = toBoard({ x: (m.x + m.from.x) / 2, y: (m.y + m.from.y) / 2, z: (m.z + m.from.z) / 2 });
      expect(Math.abs((R.sample(x, y).z - z) * MM - PLOT_DRAPE.pressMm)).toBeLessThan(0.045);
    }
    for (const [x, y, z] of drawn) {
      const near = Math.min(...lines.map(([a, b]) => (a[1] === b[1] ? Math.abs(y - a[1]) : Math.abs(x - a[0]))));
      expect(near * MM).toBeLessThan(0.002);
      expect(Math.abs((R.sample(x, y).z - z) * MM - PLOT_DRAPE.pressMm)).toBeLessThan(0.005);
    }
    for (const [x, y] of [[0.1, 0], [1.6, 2.5], [-1.5, -2.6]]) expect(Math.min(...drawn.map((q) => Math.hypot(q[0] - x, q[1] - y)))).toBeLessThan(0.21);
  });

  it('never crosses the board low: a move between two lines clears the ridge between them, and the full stock off the panel', () => {
    const ridge = relief((x) => (Math.abs(x) < 0.3 ? 0.8 : 0.2)), up = PEN_GCODE.upMm / MM;
    const two = [[[-1, 0], [-1, 0.5]], [[1, 0], [1, 0.5]]];
    const trips = (text) => moves(text).filter((m) => m.g === '0' && /X/.test(m.line) && m.from.z === m.from.z);
    const over = trips(penProgram({ pen: { name: 'Blue', lines: two }, setup: SETUP, ...ridge }).text);
    expect(over.length).toBe(1);
    expect(toBoard(over[0])[2]).toBeGreaterThan(0.79 + up);
    const flat = relief(() => 0.2);
    const near = trips(penProgram({ pen: { name: 'Blue', lines: two }, setup: SETUP, ...flat }).text);
    expect(toBoard(near[0])[2]).toBeCloseTo(0.2 + up, 3); // flat: only the pen-up height
    const hole = trips(penProgram({ pen: { name: 'Blue', lines: two }, setup: SETUP, ...flat, inside: (x) => Math.abs(x) > 0.5 }).text);
    expect(toBoard(hole[0])[2]).toBeCloseTo(0.80879 + up, 3); // the uncut stock stands there
  });

  it('comes down and lifts straight, starts and ends high, and leaves the carving zero alone', () => {
    const { text } = penProgram({ pen: { name: 'Bleu (foncé)', lines: cross(0, 0) }, setup: SETUP, ...relief(() => 0.3), title: 'Jean', zero: 'Front right, top of the stock' });
    const rows = text.split('\n'), first = rows.findIndex((r) => /^G0 X/.test(r));
    expect(rows.slice(first - 2, first)).toEqual(['G53 G0 Z-5', 'G55']);
    expect(rows.slice(-4)).toEqual(['G53 G0 Z-5', 'G54', 'M30', '']);
    expect(text).not.toMatch(/G10|G92|M3\b|NaN/);
    for (const r of rows.filter((x) => x.startsWith('('))) expect(r).toMatch(/^\([^()]*\)$/);
    for (const m of moves(text)) if (/Z/.test(m.line) && !/X/.test(m.line)) expect([m.x, m.y]).toEqual([m.from.x, m.from.y]);
  });

  it('says how far it goes, and the board', () => {
    const { text } = penProgram({ pen: { name: 'Blue', lines: cross(0, 0) }, setup: SETUP, ...relief(() => 0.3), board: { w: W, h: H } });
    const m = moves(text), span = (k) => [Math.min(...m.map((q) => q[k]).filter((v) => v === v)), Math.max(...m.map((q) => q[k]).filter((v) => v === v))];
    const said = /\(Goes from X (\S+) to (\S+), Y (\S+) to (\S+), Z (\S+) to (\S+) mm\)/.exec(text).slice(1).map(Number);
    expect(said).toEqual([...span('x'), ...span('y'), ...span('z')]);
    expect(text).toContain('(Board: 88.9 x 139.7 mm)');
  });

  it('a straight slope needs two points; a bend keeps its own', () => {
    const slope = Array.from({ length: 20 }, (_, k) => ({ x: k / 20, y: 0, z: k / 40 }));
    expect(straighten(slope, 0.001).length).toBe(2);
    const bent = slope.map((q, k) => ({ ...q, z: Math.abs(k - 7) / 20 }));
    expect(straighten(bent, 0.001).map((q) => q.x)).toEqual([0, 7 / 20, 19 / 20]);
  });

  it('stops with a message before any move while G55 was never set (Fred 2027-01-02)', () => {
    const rows = penProgram({ pen: { name: 'Blue', lines: cross(0, 0) }, setup: SETUP, ...relief(() => 0.3) }).text.split('\n');
    const at = rows.indexOf('o1 if [[#<_task> EQ 1] AND [#5241 EQ 0] AND [#5242 EQ 0] AND [#5243 EQ 0]]');
    expect(at).toBeGreaterThan(-1);
    expect(rows[at + 1]).toMatch(/^ {2}\(ABORT, G55 is not set[^()]*\)$/);
    expect(rows[at + 2]).toBe('o1 endif');
    expect(rows.findIndex((r) => /^G/.test(r))).toBeGreaterThan(at + 2);
  });

  it('joins touching lines and takes the nearest next; no ink on the panel = no file', () => {
    expect(orderLines([[[0, 0], [1, 0]], [[1, 0], [1, 1]]]).length).toBe(1);
    const far = orderLines([[[0, 0], [0.5, 0]], [[3, 0], [3.5, 0]], [[1, 0], [1.5, 0]]]);
    expect(far.map((l) => Math.round(l[0][0]))).toEqual([0, 1, 3]);
    expect(penProgram({ pen: { name: 'x', lines: cross(0, 0) }, setup: SETUP, ...relief(() => 0.2), inside: () => false }).text).toBe('');
  });
});

it('the add-in and the app name the Save messages the same', () => {
  const py = readFileSync('bspline-frame-builder/b-spline-gen/pen_file.py', 'utf8');
  expect(py).toContain(`SAVE_PEN = '${PEN_SAVE.action}'`);
  expect(py).toContain(`PEN_SAVED = '${PEN_SAVE.reply}'`);
});
