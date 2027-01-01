/**
 * core/bricks/piece-plan.js — PORTABLE (see rng.js). Small, shape-agnostic helpers shared by
 * along-path.js's own straight/gentle-curve construction AND arc-voussoir.js's own true-circle
 * construction (split out to a file of its own specifically so NEITHER has to import the OTHER --
 * along-path.js calls into arc-voussoir.js for a declared arc run, and a reverse import back here
 * would be circular).
 */
import { mulberry32, seedFor } from './rng.js';

/** One deterministic sample pick + 180deg flip for piece `id`, from `set.samples` (or a no-sample
 *  fallback if the set declares none). */
export function pickSample(set, seed, purpose, id) {
  if (!set.samples || !set.samples.length) return { sampleId: null, flip: false };
  const sampleRng = mulberry32(seedFor(seed, purpose + '-sample', id));
  const sample = set.samples[Math.floor(sampleRng() * set.samples.length)];
  const flip = mulberry32(seedFor(seed, purpose + '-flip', id))() < 0.5;
  return { sampleId: sample.id, flip };
}

/**
 * H23 item 74 (Fred via advisor): plan a single corner-bounded (or arc-segment-bounded) run's own
 * piece lengths -- as many WHOLE pieces (length = `pitch`) as fit, then exactly ONE final piece
 * sized to the best-matching declared FILL_FRACTIONS entry (never an arbitrary leftover length) --
 * "no void wider than grout, no arbitrary cut sizes." The small mismatch between that chosen
 * fraction and the run's own true remaining length is absorbed by slightly WIDENING OR NARROWING
 * every joint in THIS run (never a piece's own length) -- real masonry courses do exactly this
 * rather than cut an odd-sized brick. A run too short for even the smallest declared fraction
 * becomes a single piece spanning the whole run (still a real, correct brick, just not matching a
 * named fraction -- there is no better option shorter than the run itself).
 *
 * @param {number} runLength — arc-length of the run (straight, curved, or a true arc's own length -- never looks at shape)
 * @param {number} pitch — one WHOLE piece's own length (brickLengthIn or brickHeightIn, by orientation)
 * @param {number} nominalJoint — the set's own declared grout.widthIn
 * @param {number[]} fractions — FILL_FRACTIONS, descending
 * @returns {{lengths:number[], jointWidth:number}} lengths.length - 1 joints, each `jointWidth`
 */
/** T86 item 22: a RUSTIC run (library.js RUSTIC, `rustic` 0..1): whole pieces of random length in the declared range
 *  (`rand(k)` in [0, 1), seeded by the caller) for as long as at least the smallest fraction still fits after them;
 *  the rest is one end piece (two halves if it is longer than the range allows). Joints stay the nominal width. */
export function planRusticLengths(runLength, pitch, nominalJoint, fractions, rustic, spread, rand) {
  const minEnd = Math.min(...fractions) * pitch;
  if (runLength < minEnd - 1e-9) return { lengths: [runLength], jointWidth: nominalJoint };
  const lo = pitch * (1 - spread * rustic), hi = pitch * (1 + spread * rustic);
  const lengths = [];
  let used = 0;
  for (let k = 0; ; k++) {
    const l = lo + (hi - lo) * rand(k);
    if (used + l + nominalJoint + minEnd > runLength) break;
    lengths.push(l);
    used += l + nominalJoint;
  }
  const rest = runLength - used;
  if (rest <= hi) lengths.push(rest);
  else lengths.push((rest - nominalJoint) / 2, (rest - nominalJoint) / 2);
  return { lengths, jointWidth: nominalJoint };
}

/** Fred 2026-12-28 (Uneven lengths on the Brick frame, primitive-ribbon.js linePieces): re-cut a planned run's whole MIDDLE
 *  pieces (`spans`, { sA, sB } along the run, mutated in place) to uneven lengths in the RUSTIC range
 *  ([1 - spread x rustic, 1 + spread x rustic] x `pitch`, `rand(k)` in [0, 1), seeded by the caller), their total kept -- so
 *  both end pieces and every piece the corner's mitre zone touches (outside [from, to]) stay exactly as planned. A joint it
 *  can move keeps `minLap` x pitch off every joint of the course beside it (`below`, joint centres on the same run axis);
 *  the last re-cut piece takes what is left, so its joint is the end piece's, fixed. Joints stay `jointWidth`. Returns the
 *  set of re-cut indices (empty when fewer than two whole middle pieces sit in the zone, or `rustic` is 0).
 *  A STROKE's run (Fred 2026-12-28, the Strokes' Rustic): its bends are tangent arcs, so its runs are short -- a run between
 *  two smooth joints (no mitre: nothing reaches into it) is the stroke's middle too. `keepFirst` / `keepLast` false = that
 *  end piece may re-cut (the stroke's own two ends and every mitre-touched piece are still kept: the caller says which end is
 *  the stroke's, the zone keeps the rest); `wholeOnly` false = a closer cut piece in the block re-cuts too, when the block
 *  can lay in the RUSTIC range (else its whole pieces alone), and a piece reaching into a joint's reach may re-cut as long as
 *  every joint it moves lands clear of it (the block's own two ends never move). The defaults are the Brick frame's rule. */
export function unevenRunSpans(spans, { pitch, jointWidth, rustic, from, to, below = [], rand, spread = 0.4, minLap = 0.25,
  keepFirst = true, keepLast = true, wholeOnly = true }) {
  const varied = new Set();
  if (!(rustic > 0) || spans.length < (keepFirst ? 1 : 0) + (keepLast ? 1 : 0) + 2) return varied;
  const lo = pitch * (1 - spread * rustic), hi = pitch * (1 + spread * rustic), lap = minLap * pitch, J = jointWidth;
  const blockOf = (whole) => {
    // (the frame: every piece inside the zone; a stroke: every piece reaching out of it, its moved joints kept clear below)
    const inZone = wholeOnly ? (i) => spans[i].sA >= from + (i === 0 && !keepFirst ? -1e-6 : 1e-6) && spans[i].sB <= to - (i === spans.length - 1 && !keepLast ? -1e-6 : 1e-6)
      : (i) => spans[i].sB > from + 1e-6 && spans[i].sA < to - 1e-6;
    const ok = (i) => i >= (keepFirst ? 1 : 0) && i < spans.length - (keepLast ? 1 : 0) && inZone(i)
      && (!whole || Math.abs(spans[i].sB - spans[i].sA - pitch) < 1e-6);
    let a = -1, b = -1;
    for (let i = 0; i < spans.length;) { // the longest contiguous block of (whole) middle pieces inside the zone
      if (!ok(i)) { i++; continue; }
      let j = i;
      while (ok(j + 1)) j++;
      if (j - i > b - a) { a = i; b = j; }
      i = j + 1;
    }
    if (a < 0 || b - a < 1) return null;
    const m = b - a + 1, total = spans[b].sB - spans[a].sA - (m - 1) * J;
    // the first moved joint clear of the start's reach, the last clear of the end's (inside the zone: lo itself)
    const loFirst = Math.max(lo, from + 1e-3 - spans[a].sA), loLast = Math.max(lo, spans[b].sB - (to - 1e-3));
    return loFirst <= hi && loLast <= hi && total >= loFirst + loLast + (m - 2) * lo - 1e-9 && total <= m * hi + 1e-9 ? { a, b, m, loFirst, loLast } : null;
  };
  const block = (!wholeOnly && blockOf(false)) || blockOf(true);
  if (!block) return varied;
  const { a, b, m, loFirst, loLast } = block;
  let pos = spans[a].sA, left = spans[b].sB - spans[a].sA - (m - 1) * J; // the pieces' own total, kept
  for (let k = 0; k < m; k++) {
    const r = m - k;
    let l;
    if (r === 1) l = left;
    else {
      const restMin = loLast === lo ? (r - 1) * lo : (r - 2) * lo + loLast; // what the pieces after this one need at least
      const minL = Math.max(k === 0 ? loFirst : lo, left - (r - 1) * hi), maxL = Math.min(hi, left - restMin);
      // drawn round what is left per piece (not the brick itself): long draws early make the later ones shorter by a little
      // each, never squeeze the run's tail down to a row of the shortest pieces (MEASURED: three 0.6 x pieces at a stroke's end)
      l = Math.min(maxL, Math.max(minL, left / r + (hi - lo) * (rand(k) - 0.5)));
      const clear = (v) => below.every((j) => Math.abs(pos + v + J / 2 - j) >= lap - 1e-9);
      if (!clear(l)) {
        // the length closest to the drawn one, still feasible, whose joint clears every joint beside it (layouts/bond.js rusticRow)
        const options = below.flatMap((j) => [j + lap - J / 2 - pos, j - lap - J / 2 - pos]).filter((v) => v >= minL - 1e-12 && v <= maxL + 1e-12 && clear(v));
        if (options.length) l = options.reduce((x, y) => (Math.abs(y - l) < Math.abs(x - l) ? y : x));
      }
    }
    spans[a + k] = { sA: pos, sB: pos + l };
    varied.add(a + k);
    pos += l + J;
    left -= l;
  }
  return varied;
}

export function planPieceLengths(runLength, pitch, nominalJoint, fractions) {
  const minFraction = Math.min(...fractions);
  if (runLength < pitch * minFraction - 1e-9) {
    return { lengths: [runLength], jointWidth: nominalJoint };
  }
  let wholeCount = Math.max(0, Math.floor((runLength + nominalJoint) / (pitch + nominalJoint)));
  // back off whole pieces until what's left can be covered by at least the smallest fraction
  while (wholeCount > 0 && runLength - wholeCount * (pitch + nominalJoint) < pitch * minFraction - 1e-9) wholeCount--;
  const remainder = runLength - wholeCount * (pitch + nominalJoint);
  let bestFraction = fractions[0], bestErr = Infinity;
  for (const f of fractions) {
    const err = Math.abs(remainder - f * pitch);
    if (err < bestErr) { bestErr = err; bestFraction = f; }
  }
  const lengths = [...Array(wholeCount).fill(pitch), bestFraction * pitch];
  const nJoints = wholeCount; // one joint after each whole piece; the final piece reaches the run's own true end directly
  const idealTotal = lengths.reduce((a, b) => a + b, 0) + nJoints * nominalJoint;
  const jointWidth = nJoints > 0 ? Math.max(0, nominalJoint + (runLength - idealTotal) / nJoints) : nominalJoint;
  return { lengths, jointWidth };
}

/** Whether the runs planned right now are laid from their CENTRE (planCornerRun): false, 'fixed' (a brick -- a staggered
 *  row: a joint -- on the run's middle) or 'free' (a band of one row: either). Fred 2027-01-01: the frame's contours (frame,
 *  arch and surround bands) -- open strokes, brush rows, the concentric wall and a motif's own cut keep the one-end plan
 *  (primitive-ribbon.js centredRibbon declares which). `withCentredRuns(mode, fn)` runs `fn` with it set and puts it back
 *  (contour-bands.js sets it round each row's lay). */
let centredRuns = false;
export function withCentredRuns(on, fn) {
  const was = centredRuns;
  centredRuns = on === 'free' ? 'free' : on ? 'fixed' : false;
  try { return fn(); } finally { centredRuns = was; }
}

/**
 * H23 item 76 (advisor review of the wired-in fillet collapse + corner cascade): plan a run's own
 * piece lengths across its TRUE corner-to-corner reach -- `runLength` here is NOT necessarily a
 * primitive's own declared [0,totalLen] span; the CALLER (primitive-ribbon.js) measures the real
 * distance to each neighbour's own true mitre point first, which can be LONGER (a neighbour primitive
 * dropped out -- an infeasible fillet -- so this run must reach all the way to the next LIVE one) or
 * SHORTER (an ordinary declared corner simply doesn't line up with this run's own whole-pitch
 * phase) than the primitive's own nominal length.
 *
 * `planPieceLengths` above gives a fractional END piece but an unconditionally WHOLE start piece --
 * correct for a run with one open/free end, wrong for THIS codebase's every-joint-is-a-corner closed
 * contours: with no start-side correction, a run meeting a corner it doesn't naturally reach left the
 * entire mismatch for the mitre CLIP alone to absorb, two different ways depending on which direction
 * it missed by: (1) a neighbour's own dropped primitive forced ONE end piece to extend arbitrarily far
 * past its own natural size (MEASURED: up to 2.46x a nominal brick's own area, a visible oversized
 * triangle at a collapsed fillet); (2) an ordinary corner's own small, essentially RANDOM phase
 * mismatch let the clip shave an unbounded sliver off whichever piece happened to straddle the mitre
 * line (MEASURED: as small as 0.033x a nominal brick's own area, "a fractal of tiny bricks" at some
 * corners and not others, purely by chance of where each primitive's own independent whole-pitch
 * count happened to land). Both are the SAME root cause (no declared floor/ceiling on the clipped
 * remnant's own size) and the SAME fix: choose BOTH end pieces explicitly from the declared
 * `fractions` (the advisor's own approved corner set -- kingCloser/mitredThreeQuarter/mitredHalf are
 * literally fractions 1/0.75/0.5, "nothing below 1/4" is `fractions`' own smallest declared entry),
 * with whole pieces filling in between -- by CONSTRUCTION, not by hoping a generic half-plane clip
 * happens to land somewhere reasonable.
 *
 * @param {number} runLength — the TRUE corner-to-corner reach (caller-measured, see above)
 * @param {number} pitch @param {number} nominalJoint @param {number[]} fractions — same meaning as `planPieceLengths`
 * @param {number[]} [sequence] — T86 item 2: the declared, CYCLED along-run lengths for the MIDDLE
 *   (whole) pieces -- `[pitch]` (the default, when omitted) reproduces today's exact uniform-pitch
 *   behaviour byte for byte. A longer array (e.g. flemish's own `[L, H]`) makes consecutive middle
 *   pieces alternate lengths; `pitch` itself keeps its EXISTING meaning throughout (the end pieces'
 *   own fraction base, and the short-run floor below) -- `sequence` only ever governs what fills the
 *   space BETWEEN the two declared end pieces.
 * @param {number} [forcedFStart] — T86 item 2: when given, restricts the START end piece to exactly
 *   this ONE declared fraction (skipping the free fStart search) -- row-to-row stagger (running
 *   bond's own half-brick offset between courses) is `forcedFStart=0.5` on alternate rows, not a new
 *   concept: 0.5 is already one of `FILL_FRACTIONS`' own declared values, so "staggered" is just
 *   "the search is narrowed to the one fraction a real half-brick offset needs," matching how
 *   `layouts/bond.js`'s own `uniformRow` forces its row stagger today (a declared offset, not a free
 *   optimisation) -- never a NEW kind of cut.
 * @returns {{lengths:number[], jointWidth:number}} — lengths[0] and lengths[last] are each one of
 *   `fractions`*pitch (the SAME piece when lengths.length===1); every length between cycles `sequence`.
 */
export function planCornerRun(runLength, pitch, nominalJoint, fractions, sequence, forcedFStart) {
  // T86 item 21b, the JOINT RULE (advisor + Fred, 2026-10-06): every joint is the declared grout width; the run's
  // length error goes into its two END pieces (closers), never into its joints. MEASURED before: the old search kept
  // the ends on FILL_FRACTIONS and flexed every joint to absorb the error (jointWidth = nominal + slack / joints) --
  // over 456 band lays, 960 straight-run joints came out exactly 0 wide (a 0-gap seam: a zero-area sliver profile in
  // Fusion, seat A's e2e), 5,066 under 0.029 in and 264 over 0.09 in (nominal 0.034).
  // Declared: the run STARTS with a whole brick (a staggered row: its declared stagger fraction -- so courses stay
  // exactly half a brick apart, the running-bond rule); the middle pieces cycle `sequence`; the END closer takes all the
  // slack, kept within [MIN_CLOSER_FRACTION, CLOSER_MAX_FRACTION] of a brick by the number of whole pieces. A run too
  // short for that splits into two equal closers, or is one piece when no longer than CLOSER_MAX_FRACTION.
  const seq = sequence && sequence.length ? sequence : [pitch];
  const minClose = MIN_CLOSER_FRACTION * pitch, maxClose = CLOSER_MAX_FRACTION * pitch;
  if (runLength < 2 * minClose + nominalJoint - 1e-9) return { lengths: [runLength], jointWidth: nominalJoint };
  const wholeTotal = (w) => { let t = 0; for (let k = 0; k < w; k++) t += seq[k % seq.length]; return t; };
  // Fred 2027-01-01 ("on symmetrical structure we can start brick band from center"; "consistently predictable"): a
  // uniform run is laid from its CENTRE outward -- whole bricks about the middle and two EQUAL closers, so both ends are cut
  // alike and a run and its mirror image lay the same pieces. A brick is centred on the middle (a staggered row: a joint,
  // so courses still break joint by half a brick); a band of ONE row has no course to break joint with ('free') and takes
  // whichever of the two leaves the closers nearest a whole brick. A closer is at least CENTRED_CLOSER_MIN_FRACTION of a
  // brick -- a corner's mitre, a fan's apex and the yield cut an end piece again, and a quarter-brick closer at BOTH ends
  // left slivers that dropped (MEASURED the coverage matrix, template_11 7x9 1.5 in: a fan's end slice gone, 0.14 of a face
  // bare) -- and one over the ceiling splits into two equal pieces. (An alternating `sequence` keeps the one-end plan
  // below: its pieces have an order of their own.)
  if (centredRuns && seq.length === 1) {
    if (runLength <= maxClose && forcedFStart == null) return { lengths: [runLength], jointWidth: nominalJoint }; // a run no longer than a brick and a bit: one piece
    const floor = CENTRED_CLOSER_MIN_FRACTION * pitch;
    // (per parity of the whole-brick count: the most bricks that leave each closer at or over the floor)
    const centred = (parity) => {
      let best = null;
      for (let w = parity; ; w += 2) { const c = (runLength - w * pitch - (w + 1) * nominalJoint) / 2; if (c < floor - 1e-9) break; best = { w, c }; }
      return best;
    };
    const staggered = forcedFStart != null && forcedFStart !== 1, own = staggered ? 0 : 1;
    const fit = (q) => (q.c <= maxClose + 1e-9 ? Math.abs(q.c - pitch) : pitch + q.c); // one closer nearest a whole brick; a split one last
    const plans = (centredRuns === 'free' && !staggered ? [1, 0] : [own]).map(centred).filter(Boolean).sort((a, b) => fit(a) - fit(b));
    const plan = plans[0] || centred(1 - own);
    if (plan) {
      const end = plan.c > maxClose + 1e-9 ? [(plan.c - nominalJoint) / 2, (plan.c - nominalJoint) / 2] : [plan.c];
      return { lengths: [...end, ...Array(plan.w).fill(pitch), ...end], jointWidth: nominalJoint };
    }
    if (runLength <= maxClose) return { lengths: [runLength], jointWidth: nominalJoint };
    const half = (runLength - nominalJoint) / 2;
    return { lengths: [half, half], jointWidth: nominalJoint };
  }
  const startLen = (forcedFStart != null ? forcedFStart : 1) * pitch;
  const closers = (w) => {
    const left = runLength - wholeTotal(w) - (w + 1) * nominalJoint; // what the start piece and the end closer share
    return [startLen, left - startLen];
  };
  let w = 0;
  while (Math.max(...closers(w)) > maxClose && closers(w + 1).every((c) => c >= minClose)) w++;
  while (w > 0 && Math.min(...closers(w)) < minClose) w--;
  const [a, b] = closers(w);
  if (Math.min(a, b) < minClose) {
    // even no whole piece leaves a closer under the floor (a short run, or a stagger that does not fit): one piece
    // when it is no longer than a brick and a bit, else two equal closers
    if (runLength <= maxClose) return { lengths: [runLength], jointWidth: nominalJoint };
    const half = (runLength - nominalJoint) / 2;
    return { lengths: [half, half], jointWidth: nominalJoint };
  }
  const middle = [];
  for (let k = 0; k < w; k++) middle.push(seq[k % seq.length]);
  // a closer still over the ceiling (one more whole brick would leave it under the floor) splits into two equal closers
  const ends = b > maxClose ? [(b - nominalJoint) / 2, (b - nominalJoint) / 2] : [b];
  return { lengths: [a, ...middle, ...ends], jointWidth: nominalJoint };
}
// T86 item 21b: a closer (a run's end piece, which takes the run's slack) is at least this much of a brick, at most
// CLOSER_MAX_FRACTION (the 1.2x piece ceiling mergeSlivers already declares)
export const MIN_CLOSER_FRACTION = 0.25;
export const CLOSER_MAX_FRACTION = 1.2;
// frame-mirror: a CENTRED run's two closers are each at least this much of a brick (planCornerRun's centred plan)
export const CENTRED_CLOSER_MIN_FRACTION = 0.5;

/**
 * H23 item 76 (advisor review, "nothing below 1/4"... "no piece larger than a whole brick, cap the
 * piece area at 1.2x"): MERGE any piece whose own CLIPPED area falls below `floorFraction` of one
 * whole piece's own nominal area into its immediate neighbour, in place. `planCornerRun`'s own
 * declared fractions bound a piece's PLANNED (pre-clip) length, but the mitre clip itself can still
 * trim an individual piece's own FINAL area to an arbitrary sliver wherever the mitre line happens to
 * cross close to a planned boundary (MEASURED: as small as 0.03% of a nominal brick -- a near-zero-
 * area triangle) -- a property of the CLIP, not of the plan, so it can only be caught after the real
 * (clipped) area is known, not predicted in advance from `lengths` alone.
 *
 * The CEILING guard matters just as much as the merge itself: a run of several consecutive slivers
 * can still sit under `floorFraction` even combined (several genuinely tiny pieces in a row), so the
 * naive "merge forward while under floor" loop can keep pulling in neighbours and, on the merge that
 * FINALLY clears the floor, accidentally swallow an already-normal-sized piece whole -- MEASURED: a
 * merge chain that stayed under the 0.25 floor through two tiny pieces then absorbed a full ~1.0
 * piece on the third step, landing at 1.27x, over the advisor's own declared 1.2x cap. Never merging
 * past `ceilingFraction` means that rare case leaves ONE sliver below the floor rather than ever
 * building a piece above the ceiling -- the explicit, numbered cap is the harder constraint of the
 * two (an oversized piece is what item 1 was specifically about), so it wins when they conflict.
 *
 * @param {{sA:number, sB:number}[]} spans — mutated in place (`sA`/`sB` are whatever coordinate the
 *   caller's own `areaOf` understands -- linear inches for a straight run, radians for an arc).
 * @param {(sA:number, sB:number) => number} areaOf — returns a span's own TRUE (clipped) area,
 *   built exactly the way the caller will build the final piece.
 * @param {number} nominalArea — one whole piece's own nominal (unclipped) area.
 */
export function mergeSlivers(spans, areaOf, nominalArea, floorFraction = 0.25, ceilingFraction = 1.2) {
  const floor = nominalArea * floorFraction, ceiling = nominalArea * ceilingFraction;
  // Fred 2027-01-01 ("consistently predictable"): both ends are read against the SAME spans each round and merged
  // together. The start merged first, then the end, let a run and its mirror image differ when the two ends wanted the
  // same middle piece (one took it, the other met the ceiling).
  for (;;) {
    if (spans.length < 2) return;
    const n = spans.length;
    const startWants = areaOf(spans[0].sA, spans[0].sB) < floor && areaOf(spans[0].sA, spans[1].sB) <= ceiling;
    const endWants = areaOf(spans[n - 1].sA, spans[n - 1].sB) < floor && areaOf(spans[n - 2].sA, spans[n - 1].sB) <= ceiling;
    if (!startWants && !endWants) return;
    if (startWants && endWants && n <= 3) {
      // both ends want the one piece between them (or each other): all of it as one piece, or nothing
      if (areaOf(spans[0].sA, spans[n - 1].sB) > ceiling) return;
      spans.splice(0, n, { sA: spans[0].sA, sB: spans[n - 1].sB });
      return;
    }
    if (endWants) { spans[n - 2].sB = spans[n - 1].sB; spans.pop(); }
    if (startWants) { spans[1].sA = spans[0].sA; spans.shift(); }
  }
}

/**
 * brick-turned-units (band-motif.js motifRowPlan, a motif with `fit: 'run'`): a run of WHOLE units fitted to its own length
 * -- n = the whole number of units nearest the run (at least one), their pitch P' = (runLength + joint) / n shared out from
 * the declared pitch, every joint the declared joint (the joint rule). `half` (the offset course): a half unit at each end
 * and n - 1 whole ones between, so the courses stay exactly half a unit apart and end square together.
 * @param {number} runLength @param {{unit:number, half:boolean}} runFit — unit = the declared pitch (piece + joint)
 * @param {number} nominalJoint @returns {{lengths:number[], jointWidth:number}}
 */
export function fitRunLengths(runLength, runFit, nominalJoint) {
  const J = nominalJoint, n = Math.max(1, Math.round((runLength + J) / runFit.unit)), P = (runLength + J) / n;
  if (!runFit.half) return { lengths: Array(n).fill(P - J), jointWidth: J };
  const h = P / 2 - J;
  if (!(h > 0)) return { lengths: Array(n).fill(P - J), jointWidth: J };
  return { lengths: [h, ...Array(n - 1).fill(P - J), h], jointWidth: J };
}
