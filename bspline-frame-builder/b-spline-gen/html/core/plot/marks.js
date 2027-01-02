/**
 * core/plot/marks.js -- the MARKS a layer of tone holds (core/plot/plot-place.js `dots`; the trace-*.js tones make them): a flat list of
 * numbers, x, y, x, y ... A DOT is two of them, a straight LINE four; a STROKE is any number of points, ended by a null. PURE.
 */
const kind = (o) => Object.freeze(o);
/** By kind: `per` numbers a mark (0 = strokes, null-ended), its word in names, one mark's word in counts, its icon (core/icons.js). */
export const MARKS = Object.freeze({
  dots: kind({ per: 2, word: 'stippling', one: 'dot', icon: 'plot-stipple' }),
  benday: kind({ per: 2, word: 'Ben-Day', one: 'dot', icon: 'plot-benday' }),
  rounds: kind({ per: 0, word: 'rounds', one: 'round', icon: 'plot-rounds' }),
  lines: kind({ per: 4, word: 'cross-hatching', one: 'line', icon: 'plot-crosshatch' }),
  strokes: kind({ per: 0, word: 'brush strokes', one: 'stroke', icon: 'plot-strokes' }),
  blotches: kind({ per: 0, word: 'blotches', one: 'line', icon: 'plot-blotches' }),
  veins: kind({ per: 0, word: 'veins', one: 'line', icon: 'plot-veins' }),
});
/** The MARKS entry of a layer or a made pen (an unknown or missing kind: dots). */
export const marksOf = (pen) => MARKS[pen.kind] || MARKS.dots;
/** How many marks { kind, dots } holds, and that in words. */
export const markCount = (pen) => { const { per } = marksOf(pen); return per ? pen.dots.length / per : pen.dots.reduce((n, v) => n + (v === null ? 1 : 0), 0); };
export const markText = (pen) => { const n = markCount(pen); return `${n.toLocaleString('en-US')} ${marksOf(pen).one}${n === 1 ? '' : 's'}`; };
/** The marks as lines of points: [[[x, y], ...], ...] (a dot: one point). */
export function markLines(pen) {
  const { per } = marksOf(pen), out = [];
  let l = [];
  for (let i = 0; i < pen.dots.length; i += 2) {
    if (pen.dots[i] === null) { out.push(l); l = []; i--; continue; }
    l.push([pen.dots[i], pen.dots[i + 1]]);
    if (per && l.length * 2 === per) { out.push(l); l = []; }
  }
  return out;
}
/** Lines of points as one SVG path (`f`: a number -> its text); a round line cap makes the dots. */
export const marksD = (lines, f) => lines.map(([a, ...rest]) => `M${f(a[0])} ${f(a[1])}${rest.length ? rest.map((q) => `L${f(q[0])} ${f(q[1])}`).join('') : 'h0'}`).join('');
