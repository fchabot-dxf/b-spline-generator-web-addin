/**
 * core/plot/trace-benday.js -- BEN-DAY DOTS in a traced picture (Fred 2027-01-02, kept beside Stippling): dots of ONE size, a pen's round
 * tip, on a neat grid, the tone in a few flat steps -- none, every fourth dot, every second, all of them, which overlap. Each pen has
 * its grid at its own angle and goes over the one before (core/plot/trace-lines.js toneNeeds). PURE: no DOM, no app state.
 */
import { toneNeeds, toneMarks } from './trace-lines.js';

export const BENDAY = Object.freeze({
  angles: Object.freeze([45, 15, 75, 30, 60, 0]), // degrees, by the pen's turn
  ofTip: 0.82,                                    // the full grid's spacing, of the tip: the dots overlap
  steps: Object.freeze([0.16, 0.42, 0.7]),        // from this much tone: every fourth dot, every second, all
});
/** The spacing of a pen's full grid, centre to centre (mm): as set, else its dots just overlap. */
export const bendayGap = (mm, pen) => (mm > 0 ? mm : Math.round(BENDAY.ofTip * pen.mm * 100) / 100);

/** What traceDots takes, and its answer (kind: 'benday'), the pens in the order they are drawn. */
export function traceBenday(args) {
  const { picture: { width: w, height: h }, gapMm = 0, mmPerPx } = args, [fourth, second, every] = BENDAY.steps;
  return toneMarks(toneNeeds(args), 'benday', 2, gapMm, (p, need, turn) => {
    const g = bendayGap(gapMm, p) / mmPerPx, a = (BENDAY.angles[turn % BENDAY.angles.length] * Math.PI) / 180, ux = Math.cos(a) * g, uy = Math.sin(a) * g, R = Math.ceil(Math.hypot(w, h) / 2 / g), points = [];
    for (let i = -R; i <= R; i++) {
      for (let j = -R; j <= R; j++) {
        const x = w / 2 + i * ux - j * uy, y = h / 2 + i * uy + j * ux;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        if (need[Math.floor(y) * w + Math.floor(x)] >= (i % 2 === 0 && j % 2 === 0 ? fourth : (i + j) % 2 === 0 ? second : every)) points.push(x, y);
      }
    }
    return points;
  });
}
