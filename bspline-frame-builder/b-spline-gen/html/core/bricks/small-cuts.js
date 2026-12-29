/**
 * core/bricks/small-cuts.js -- SMALL END CUTS (Fred 2026-12-28, option C of the diamond-step sheet,
 * .evidence/brick-turned-units/diamond_step_options.png: "Yes, C everywhere"): a run of pieces along a course that ends in a
 * cut piece under SMALL_CUT_MIN of a whole brick is re-cut, that piece and its neighbour together, into TWO EQUAL pieces
 * (one joint between them) -- what a bricklayer does, instead of a sliver, an over-long brick or a hole.
 * ONE shared rule, declared here; a lay names it by its flag (`smallCuts: 'even'`, SMALL_CUT_RULES) so a layout opts in and
 * a saved board that never named it lays as before (the later everywhere rollout gates saved boards through MIGRATIONS).
 * Today only the Diamond dogtooth panel names it (layouts/bond.js applyAccentPanel: the wall's runs either side of it).
 */

/** The smallest end piece a run keeps as cut, as a share of a whole brick's length. */
export const SMALL_CUT_MIN = 0.25;

/**
 * A course's run of pieces with its small end piece(s) evened out. `run` = intervals along the course, in order, one joint
 * apart: [{ a, b, ... }] (a < b; any other fields are kept). `ends` = which end(s) to look at: 'start', 'end' or 'both'
 * (a run whose other end is the board's edge or a frame's is left to that edge's own rule). An end piece narrower than
 * `min` x `L` (the whole brick's length) and its neighbour become two equal pieces over the pair's extent, `J` (the joint)
 * between them. A run of one piece is returned as it was. New objects for the changed pieces; the run's order is kept.
 */
export function evenSmallEnds(run, L, J, { ends = 'both', min = SMALL_CUT_MIN } = {}) {
  if (run.length < 2) return run;
  const out = run.slice();
  const even = (k, n) => { // k = the end piece, n = its neighbour
    const lo = Math.min(k, n), hi = Math.max(k, n);
    const a = out[lo].a, b = out[hi].b, w = (b - a - J) / 2;
    out[lo] = { ...out[lo], a, b: a + w };
    out[hi] = { ...out[hi], a: a + w + J, b };
  };
  const small = (p) => p.b - p.a < min * L - 1e-9;
  if ((ends === 'start' || ends === 'both') && small(out[0])) even(0, 1);
  const last = out.length - 1;
  if ((ends === 'end' || ends === 'both') && small(out[last]) && !(last === 1 && ends === 'both' && small(run[0]))) even(last, last - 1);
  return out;
}

/** The declared small-cut rules a lay can name (`smallCuts`): id -> (run, L, J, opts) => run. */
export const SMALL_CUT_RULES = Object.freeze({ even: evenSmallEnds });
