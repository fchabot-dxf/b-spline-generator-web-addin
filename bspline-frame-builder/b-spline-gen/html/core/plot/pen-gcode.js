/**
 * core/plot/pen-gcode.js -- a pen's G-code, straight from the app (Fred 2027-01-02: "this makes me wonder if fusion should be used at
 * all, the prob is then alignment"). PURE: no DOM, no app state. Fusion still carves; the ink's zero and axes are those of the CAM
 * setup read from it (core/fusion-stock.js), so a board turned in its stock gives a turned file.
 *
 * For the shop's LinuxCNC router, in the words of its own PLOT page (ultimate-bee-linuxcnc plotdata.py): mm, the spindle off, long
 * moves near the top of the machine, M30. One file per pen. The pen sits beside the spindle, so it has a zero of its OWN (`wcs`):
 * its tip is touched on the same point of the stock the setup's zero is on. The carving's G54 is never used nor changed.
 */
import { toSetup } from '../fusion-stock.js';
import { MM_PER_IN, PLOT_DRAPE, drapePens, tipSampler } from './relief-drape.js';
import { linemerge, linesort } from './shared/optimize/index.js';

/** upMm, liftFeed and drawFeed = the PLOT page's own first values (pen up 5 mm, 60 ipm). */
export const PEN_GCODE = Object.freeze({
  ext: 'ngc',
  wcs: 'G55',       // the pen's zero
  machineSafeZ: -5, // G53: the height of the first and last long moves (plotdata.py SAFE)
  upMm: 5,          // the pen's tip this far above the surface between two lines
  liftFeed: 1524, drawFeed: 1524, // mm/min
  blendMm: 0.025,   // G64 P: corners may be rounded by this much
  flatMm: 0.02,     // a point this close to the straight line between its neighbours is left out (the shop's LinuxCNC session, 2027-01-02)
  travelStepMm: 1,  // the surface under a move between two lines is looked at this often
  // a layer of dots: touch, wait, a short lift (thousands of them: the lift is what takes the time), the next one
  dotUpMm: 1.5,     // above the highest the tip meets on its way to the next dot
  dotWaitS: 0.1,    // the tip rests this long, for the paint to take
});

const num = (v) => { const t = v.toFixed(3).replace(/\.?0+$/, ''); return t === '-0' ? '0' : t; };
/** Words a G-code comment can hold. */
const plain = (s) => String(s).normalize('NFKD').replace(/[^\w .,+-]/g, '').trim();

/** The add-in's Save window: pen_file.py SAVE_PEN / PEN_SAVED. */
export const PEN_SAVE = { action: 'save_pen_gcode', reply: 'pen_gcode_saved' };

/** `run` without the points its neighbours' straight 3D line passes within `tol` of (inches): the first and last stay. */
export function straighten(run, tol) {
  const keep = new Set([0, run.length - 1]), todo = [[0, run.length - 1]];
  while (todo.length) {
    const [s, e] = todo.pop(), a = run[s], b = run[e], d = [b.x - a.x, b.y - a.y, b.z - a.z], L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    let worst = tol, at = -1;
    for (let i = s + 1; i < e; i++) {
      const q = [run[i].x - a.x, run[i].y - a.y, run[i].z - a.z];
      const t = L2 ? Math.min(1, Math.max(0, (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / L2)) : 0;
      const off = Math.hypot(q[0] - t * d[0], q[1] - t * d[1], q[2] - t * d[2]);
      if (off > worst) { worst = off; at = i; }
    }
    if (at > 0) { keep.add(at); todo.push([s, at], [at, e]); }
  }
  return run.filter((_, i) => keep.has(i));
}

/** The lines in the order that moves the pen least between them, touching ones joined. Board inches in and out. */
export function orderLines(lines) {
  const mm = lines.filter((l) => l && l.length >= 2).map((l) => l.map(([x, y]) => [x * MM_PER_IN, y * MM_PER_IN]));
  return linesort(linemerge(mm)).map((l) => l.map(([x, y]) => [x / MM_PER_IN, y / MM_PER_IN]));
}

/** Dots ([x, y] each) in the order a pen walks them: always the nearest one left. */
export function orderDots(dots) {
  if (dots.length < 3) return dots;
  const xs = dots.map((q) => q[0]), ys = dots.map((q) => q[1]), low = (a) => a.reduce((m, v) => Math.min(m, v), Infinity), high = (a) => a.reduce((m, v) => Math.max(m, v), -Infinity);
  const x0 = low(xs), y0 = low(ys), W = high(xs) - x0, H = high(ys) - y0, cell = Math.sqrt((W * H) / dots.length) || Math.max(W, H) / dots.length || 1;
  const nx = Math.floor(W / cell) + 1, ny = Math.floor(H / cell) + 1, cells = new Map(), of = (q) => [Math.floor((q[0] - x0) / cell), Math.floor((q[1] - y0) / cell)];
  for (const q of dots) { const [i, j] = of(q), k = j * nx + i; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(q); }
  const out = []; let at = [x0, y0];
  while (out.length < dots.length) {
    const [ci, cj] = of(at); let best = null, bd = Infinity;
    for (let r = 0; r <= Math.max(nx, ny) && (r - 1) * cell < bd; r++) for (let j = cj - r; j <= cj + r; j++) {
      if (j < 0 || j >= ny) continue;
      for (let i = ci - r; i <= ci + r; i += Math.abs(j - cj) === r || !r ? 1 : 2 * r) {
        for (const q of (i >= 0 && i < nx && cells.get(j * nx + i)) || []) { const d = Math.hypot(q[0] - at[0], q[1] - at[1]); if (d < bd) { bd = d; best = q; } }
      }
    }
    const [i, j] = of(best), left = cells.get(j * nx + i); left.splice(left.indexOf(best), 1);
    out.push(at = best);
  }
  return out;
}

/**
 * One pen's program. `pen` = { name, lines, widthMm: its round tip's } in board inches (plot-send.js plotInkOnBoard), `setup` = the chosen CAM setup,
 * `sample` / `inside` = the carved relief and the panel's trim, `topZ` = the relief's highest point (inches).
 * -> { text, lines: how many lines and dots it draws, mm: their length } ; lines 0 = no ink on the panel, text ''.
 */
export function penProgram({ pen, setup, sample: surface, inside = null, topZ, board = null, title = '', zero = '' }) {
  const o = PEN_GCODE, up = o.upMm / MM_PER_IN, tip = pen.widthMm > 0 ? pen.widthMm : PLOT_DRAPE.penWidthMm;
  const sample = tipSampler(surface, tip);
  const runs = drapePens([{ ...pen, lines: [...orderLines(pen.lines), ...orderDots(pen.lines.filter((l) => l && l.length === 1).map((l) => l[0])).map((q) => [q])] }], sample, { inside })[0].draped.map((r) => straighten(r, o.flatMm / MM_PER_IN));
  if (!runs.length) return { text: '', lines: 0, mm: 0 };
  const at = (x, y, z) => toSetup(setup, [x, y, z]).map((v) => num(v * MM_PER_IN));
  const xy = (q) => { const [x, y] = at(q.x, q.y, 0); return `X${x} Y${y}`; };
  const z = (v) => `Z${at(0, 0, v)[2]}`;
  const xyz = (q) => { const [x, y, h] = at(q.x, q.y, q.z); return `X${x} Y${y} Z${h}`; };
  // over the uncut stock round the panel too
  const clear = Math.max(topZ, setup.zero[2] + setup.stock.hi[2]) + up;
  const travelZ = (a, b, up, step = o.travelStepMm) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * MM_PER_IN / step));
    let top = Math.max(a.surfaceZ, b.surfaceZ);
    for (let k = 1; k < n; k++) {
      const x = a.x + (b.x - a.x) * k / n, y = a.y + (b.y - a.y) * k / n;
      if (inside && !inside(x, y)) return clear;
      top = Math.max(top, sample(x, y).z);
    }
    return Math.min(clear, top + up);
  };
  const head = [
    `(${plain(title) || 'Plot'}: ${plain(pen.name)})`,
    `(Zero: the pen tip on ${plain(zero) || 'the setup zero'}, kept in ${o.wcs}. Setup: ${plain(setup.name)})`,
    `(Pen tip: ${num(tip)} mm, round. Pen up: ${num(o.upMm)} mm, press: ${num(PLOT_DRAPE.pressMm)} mm)`,
    ...(board ? [`(Board: ${num(board.w * MM_PER_IN)} x ${num(board.h * MM_PER_IN)} mm)`] : []),
  ];
  const out = [
    // Fred 2027-01-02: stop, before any move, while the pen's zero was never set (it reads 0, 0, 0 = the machine's own home).
    // The same words as the shop's own macros; #5241-#5243 are G55's X Y Z; #<_task> is 0 in the
    // preview, which then still draws (simulator, 2027-01-02: without it an unset G55 left the preview empty, with no word why).
    'o1 if [[#<_task> EQ 1] AND [#5241 EQ 0] AND [#5242 EQ 0] AND [#5243 EQ 0]]',
    `  (ABORT, ${o.wcs} is not set: touch the pen tip on the work zero and set ${o.wcs} first)`,
    'o1 endif',
    'G21 G17 G40 G49 G80 G90 G94', 'M5', `G64 P${num(o.blendMm)}`, `G53 G0 Z${num(o.machineSafeZ)}`, o.wcs,
  ];
  let mm = 0, last = null;
  let wasDot = false;
  const dotUp = o.dotUpMm / MM_PER_IN;
  for (const run of runs) {
    const a = run[0], dot = run.length === 1;
    if (dot) {
      if (wasDot) out.push(`G0 ${z(travelZ(last, a, dotUp, Math.min(o.travelStepMm, tip / 2)))}`, `G0 ${xy(a)}`);
      else {
        if (last) out.push(`G1 ${z(last.surfaceZ + up)} F${o.liftFeed}`, `G0 ${z(travelZ(last, a, up))}`);
        out.push(`G0 ${xy(a)}`, `G0 ${z(a.surfaceZ + up)}`);
      }
      out.push(`G1 ${z(a.z)} F${o.liftFeed}`, `G4 P${o.dotWaitS}`);
      last = a; wasDot = true;
      continue;
    }
    if (last) {
      const lifted = last.surfaceZ + up, over = travelZ(last, a, up);
      out.push(`G1 ${z(lifted)} F${o.liftFeed}`);
      if (over > lifted + 1e-6) out.push(`G0 ${z(over)}`);
    }
    out.push(`G0 ${xy(a)}`, `G0 ${z(a.surfaceZ + up)}`, `G1 ${z(a.z)} F${o.liftFeed}`);
    run.slice(1).forEach((q, k) => {
      out.push(`G1 ${xyz(q)}${k ? '' : ` F${o.drawFeed}`}`);
      mm += Math.hypot(q.x - run[k].x, q.y - run[k].y, q.z - run[k].z) * MM_PER_IN;
    });
    last = run[run.length - 1];
  }
  out.push(`G1 ${z(last.surfaceZ + up)} F${o.liftFeed}`, `G53 G0 Z${num(o.machineSafeZ)}`, 'G54', 'M30', '');
  // how far it goes, in its own zero's numbers: to compare with the machine's travel before a start
  const reach = ['X', 'Y', 'Z'].map((k) => {
    const v = out.filter((r) => /^G[01] /.test(r)).flatMap((r) => { const m = new RegExp(`${k}(-?[\\d.]+)`).exec(r); return m ? [Number(m[1])] : []; });
    return `${k} ${num(v.reduce((a, b) => Math.min(a, b)))} to ${num(v.reduce((a, b) => Math.max(a, b)))}`;
  });
  return { text: [...head, `(Goes from ${reach.join(', ')} mm)`, ...out].join('\n'), lines: runs.length, mm };
}
