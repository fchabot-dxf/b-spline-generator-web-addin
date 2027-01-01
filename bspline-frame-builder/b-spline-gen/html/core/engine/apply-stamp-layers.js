/**
 * Apply enabled stamp layers to a clean height field.
 *
 * Each stamp layer carries a two-channel mask:
 *   • body   — depth-normalized 0..1 contribution scaled by layerDepth
 *   • fillet — edge-rolloff 0..1 contribution scaled by filletAmplitude
 *   • isStamped (optional) — boolean mask of stamped pixels for suppression
 *
 * Older single-Float32Array masks (in-flight from before the two-channel
 * refactor) are accepted as a body-only mask.
 *
 * Per-layer suppression blends the underlying terrain toward a Gaussian-
 * smoothed copy of itself before adding the stamp; this prevents fine
 * detail from poking through deep stamps.
 *
 * Fillet amplitude must match the value the rasterizer baked into the
 * fillet channel (mask.metrics.effectiveFilletIn). Using the unclamped
 * slider value would scale the fillet larger than the channel was
 * normalized for — visible as a big lip on stamps where the rasterizer
 * had to clamp the fillet to the inscribed radius.
 */

import { gaussianSmooth } from '../gaussian.js';
import { dbg } from '../debug.js';
import { fitPlane } from '../bricks/plane-fit.js';
import { sampleGridAt } from '../stl/ghost.js';
import { passStrength } from '../stamp/strength.js';
import { closeFootprint } from '../stamp/soften.js';
import { perfStage } from '../perf-stage.js';

/** BRICKS SPEED (Fred 2026-12-28; MEASURED, phone rig CPU x4: a Smooth wall smoothed the same terrain twice per build --
 *  the surface under the bricks and the Cover reference, 35-65 ms each -- and again on every brick tap though the terrain had
 *  not moved): gaussianSmooth of a grid whose BITS and sigma equal one of the last SMOOTH_MEMO_SIZE calls' gets a copy of that
 *  result. The input is compared word for word (never hashed): the same bytes in, the same bytes out. */
const SMOOTH_MEMO_SIZE = 3;
const _smoothMemo = []; // [{ nx, nz, sigma, bits, out }], the newest last
export function smoothReusing(arr, nx, nz, sigma) {
  if (!(arr instanceof Float32Array)) return gaussianSmooth(arr, nx, nz, sigma);
  const bits = new Uint32Array(arr.buffer, arr.byteOffset, arr.length);
  const same = (e) => {
    if (e.nx !== nx || e.nz !== nz || !Object.is(e.sigma, sigma) || e.bits.length !== bits.length) return false;
    for (let k = 0; k < bits.length; k++) if (e.bits[k] !== bits[k]) return false;
    return true;
  };
  const hit = _smoothMemo.find(same);
  if (hit) return hit.out.slice();
  const out = gaussianSmooth(arr, nx, nz, sigma);
  _smoothMemo.push({ nx, nz, sigma, bits: bits.slice(), out: out.slice() });
  while (_smoothMemo.length > SMOOTH_MEMO_SIZE) _smoothMemo.shift();
  return out;
}
/** Tests: forget the remembered smoothings. */
export function _forgetSmoothMemo() { _smoothMemo.length = 0; }

/**
 * F35 item 18 (1), brick top FLAT: per grid point, the height of the plane its brick sits on --
 * NaN where no brick covers it. `brickOf` comes from the brick mask (editor-brick-height-mask.js);
 * each brick's plane is the least-squares fit (core/bricks/plane-fit.js) of `heights` over EVERY
 * grid point the brick covers -- the terrain as it is at THIS rebuild, so a terrain/sculpt change
 * that rebuilds without re-rasterizing the mask still lands each brick on the new ground. Fitted
 * in grid units centred on the brick (well conditioned at any resolution); a brick covering fewer
 * than 3 non-collinear points falls back to fitPlane's level plane at its mean height.
 */
export function flatBrickPlaneHeights(heights, brickOf, count, nx, joints = null) {
  const out = new Float32Array(heights.length).fill(NaN);
  if (!brickOf || !(count > 0)) return out;
  const members = Array.from({ length: count }, () => []);
  for (let k = 0; k < brickOf.length; k++) {
    const b = brickOf[k];
    if (b >= 0 && b < count) members[b].push(k);
  }
  const planes = joints ? new Array(count).fill(null) : null;
  members.forEach((ks, b) => {
    if (!ks.length) return;
    let mi = 0, mj = 0;
    for (const k of ks) { mi += k % nx; mj += Math.floor(k / nx); }
    mi /= ks.length; mj /= ks.length;
    const plane = fitPlane(ks.map((k) => ({ x: (k % nx) - mi, y: Math.floor(k / nx) - mj, z: heights[k] })));
    for (const k of ks) out[k] = plane.eval((k % nx) - mi, Math.floor(k / nx) - mj);
    if (planes) planes[b] = { plane, mi, mj };
  });
  // Fred 2027-01-01 ("i dont understand why grout is sticking out here"; his board: two 1 in stones on a curved slope, the
  // joint between them a ridge above both): `joints` = { isStamped, cells } -- a JOINT point (stamped, no brick) within
  // `cells` grid steps of a brick stands on the LOWEST plane of the bricks that near, carried out to the point, not on the
  // draped surface. A big flat stone leaves the ground under it by more than the joint's depth where the ground curves
  // (MEASURED on his pieces, a 0.15 in/in2 bowl: the draped joint 0.057 in above the stone beside it), and the joint is
  // declared from the tops: its depth below them. The lowest, as a flush joint takes the lowest face it touches
  // (editor-brick-height-mask.js). A point with no brick that near stays NaN (draped), as before; no `joints` = as before.
  if (joints && joints.isStamped && joints.cells > 0) {
    const nz = Math.floor(heights.length / nx), r = Math.max(1, Math.ceil(joints.cells));
    for (let k = 0; k < brickOf.length; k++) {
      if (brickOf[k] >= 0 || !joints.isStamped[k]) continue;
      const i = k % nx, j = Math.floor(k / nx);
      let low = Infinity, seenA = -1, seenB = -1;
      for (let dj = -r; dj <= r; dj++) {
        const jj = j + dj;
        if (jj < 0 || jj >= nz) continue;
        for (let di = -r; di <= r; di++) {
          const ii = i + di;
          if (ii < 0 || ii >= nx || di * di + dj * dj > r * r) continue;
          const b = brickOf[jj * nx + ii];
          if (b < 0 || b >= count || b === seenA || b === seenB || !planes[b]) continue;
          seenB = seenA; seenA = b; // (the last two bricks met: a window mostly sees the same one or two again)
          const pl = planes[b], z = pl.plane.eval(i - pl.mi, j - pl.mj);
          if (z < low) low = z;
        }
      }
      if (low < Infinity) out[k] = low;
    }
  }
  return out;
}

/** F35 item 44: what a stamp pass IS (rebuild.js _collectStampPasses tags each): a layer's ART, or a layer's BRICKS.
 *  A pass without a kind is art (every pre-item-22 caller). */
export const STAMP_PASS_KIND = Object.freeze({ art: 'art', bricks: 'bricks', stl: 'stl', height: 'height' }); // 'stl': core/stl/layer.js (STL-RELIEF); 'height': core/height/layer.js (HEIGHT-PAINTER)
/** HEIGHT-PAINTER: the pass kinds made from a self-contained RECORD with the STL stamp options (Max / Add, Raised / Carved,
 *  Z offset, before / after thicken) -- read by the STL Max / Add branches below (rebuild.js's 'afterBack' split reads
 *  PLACEMENT_PASS_KINDS, below, since every kind carries a placement).
 *  A height pass carries its signed painted height as the body with depth +/-1, so those branches are exact for it. Level
 *  (one rigid object) stays the STL's alone: a height patch always follows the terrain, like an SVG layer (Fred 2026-11-22). */
export const RECORD_PASS_KINDS = Object.freeze([STAMP_PASS_KIND.stl, STAMP_PASS_KIND.height]);
/** The pass kinds that carry a `placement` (core/stamp/placement.js: 'withSurface' | 'afterBack') -- read by rebuild.js's ONE
 *  'afterBack' split. Fred 2026-11-23: every kind now (a vector layer's art and the bricks joined the STL and height patches). */
export const PLACEMENT_PASS_KINDS = Object.freeze([STAMP_PASS_KIND.art, STAMP_PASS_KIND.bricks, STAMP_PASS_KIND.stl, STAMP_PASS_KIND.height]);

/** WHAT A PASS PAINTS, weighted 0..1 -- the ONE rule COVER hides by (applyStampLayers below), read too by a pass's Organic
 *  <-> Flat surface (surfaceBase) and the Flat readout (seatReport): the pass's coverage array when it has one -- a Pixel / Mesh softened footprint (mask.coverage), the
 *  bricks' stamped points with their joints closed (core/stamp/soften.js closeFootprint, `cellIn` = the grid spacing in
 *  inches) -- else null, and each point is paintedAt its stamped flag / body / fillet. */
function coverageOf(layer, m, isStamped, nx, nz, cellIn) {
  if (m.coverage && m.coverage.length === nx * nz) return m.coverage;
  return layer.kind === STAMP_PASS_KIND.bricks && isStamped ? perfStage('stamps:cover', () => closeFootprint(isStamped, nx, nz, cellIn)) : null;
}
const paintedAt = (stamped, bodyVal, filletVal) => (stamped || bodyVal > 1e-6 || filletVal > 1e-6 ? 1 : 0);

/** A pass with its ORGANIC <-> FLAT fields (core/stamp/pass-fields.js surfaceFollowOf: both or neither). */
export const followsSurface = (layer) => !!layer && typeof layer.surfaceFlat === 'number';

/**
 * ORGANIC <-> FLAT (Fred 2026-12-27; core/stamp/pass-fields.js surfaceFollowOf): the surface a pass with the fields sits on, over
 * the points it paints (weighted 0..1 by the same rule Cover hides by: coverageOf / paintedAt), BEFORE its own rule adds its
 * relief. Per point, from the running heights `h`:
 *   1. Cover: back to the terrain (`reference`), as the Cover step does;
 *   2. surfaceTexture t: (1 - t) of the texture's relief taken off -- h - (1 - t) (reference - shape); t = 0 = the terrain's
 *      SHAPE (+ whatever features are below, on Add). `shape` absent (the board has no texture to take off): nothing to take off;
 *   3. surfaceFlat f: toward ONE level plane, the weighted mean of step 2 over the footprint -- f = 1 replaces it, so the
 *      layer's base is exactly flat (no grain, no texture, no hills). Its height and Z offset are added after, by its own
 *      rule: at f = 1 its top is that plane + its height + its Z offset (a flat emboss the Z offset raises / lowers).
 * -> { w, base } (Float32Array(n) each; w 0 = not painted), or null when it paints nothing.
 */
function surfaceBase(layer, h, reference, shape, m, body, fillet, isStamped, nx, nz, covers) {
  const n = nx * nz;
  const coverage = ArrayBuffer.isView(m) ? null : coverageOf(layer, m, isStamped, nx, nz, layer.coverCellIn);
  const t = typeof layer.surfaceTexture === 'number' ? Math.max(0, Math.min(1, layer.surfaceTexture)) : 1;
  const strip = t < 1 && shape && shape.length === n ? shape : null, cut = 1 - t;
  const w = new Float32Array(n), base = new Float32Array(n);
  let sw = 0, sz = 0;
  for (let k = 0; k < n; k++) {
    const wk = coverage ? coverage[k] : paintedAt(isStamped ? isStamped[k] : body[k] > 1e-6, body[k], fillet ? fillet[k] : 0);
    if (!(wk > 0)) continue;
    let s = h[k];
    if (covers) s += wk * (reference[k] - s);
    if (strip) s -= wk * cut * (reference[k] - strip[k]);
    w[k] = wk; base[k] = s; sw += wk; sz += wk * s;
  }
  if (!(sw > 0)) return null;
  const f = Math.max(0, Math.min(1, layer.surfaceFlat));
  if (f > 0) {
    const plane = sz / sw;
    for (let k = 0; k < n; k++) if (w[k] > 0) base[k] = f * w[k] >= 1 ? plane : base[k] + f * w[k] * (plane - base[k]);
  }
  return { w, base };
}

/**
 * FLAT EMBOSS READOUT (seating review, owner 2026-12-27; core/stamp/pass-fields.js setSeatReport): per pass at 100 % Flat
 * (surfaceFlat >= 1), over the points it FULLY paints (weight 1, the rule Cover hides by): groundMax = the highest `ground`
 * (the terrain under it, before any feature) and top = the highest of the FINAL `heights` there (its flat top). Detection only:
 * nothing is changed. -> { [pass id]: { groundMax, top } } (a pass painting no full point: absent).
 */
export function seatReport(passes, heights, ground, nx, nz, cellIn) {
  const n = nx * nz, out = {};
  if (!heights || !ground || heights.length !== n || ground.length !== n) return out;
  for (const layer of passes || []) {
    if (!layer || !layer.enabled || !layer.svg || !layer.mask || !followsSurface(layer) || !(layer.surfaceFlat >= 1)) continue;
    const m = layer.mask;
    const body = ArrayBuffer.isView(m) ? m : m.body;
    const fillet = ArrayBuffer.isView(m) ? null : m.fillet;
    const isStamped = ArrayBuffer.isView(m) ? null : m.isStamped;
    if (!body || body.length !== n || (fillet && fillet.length !== n)) continue;
    const coverage = ArrayBuffer.isView(m) ? null : coverageOf(layer, m, isStamped, nx, nz, cellIn);
    let groundMax = -Infinity, top = -Infinity;
    for (let k = 0; k < n; k++) {
      const w = coverage ? coverage[k] : paintedAt(isStamped ? isStamped[k] : body[k] > 1e-6, body[k], fillet ? fillet[k] : 0);
      if (!(w >= 0.999)) continue;
      if (ground[k] > groundMax) groundMax = ground[k];
      if (heights[k] > top) top = heights[k];
    }
    if (top > -Infinity) out[layer.id] = { groundMax, top };
  }
  return out;
}

/**
 * `defaults` also takes, for a stamp split in two calls (rebuild.js: the 'afterBack' passes stamped after the others):
 *   reference  the terrain the suppression smooths (default: `cleanHeights`) -- the second call passes the FIRST call's clean
 *              terrain, so a late layer's suppression reads the same terrain it would have in one call;
 *   artDelta   a Float32Array(nx * nz) the art deltas accumulate into (default: a fresh one) -- shared by both calls, so a
 *              late Flat brick still fits its plane without the earlier art (F35 item 44).
 * Neither is passed by a single call: it is exactly as before.
 *   shape      FOLLOW TEXTURE off (rebuild.js shapeFor): the terrain's shape, a Float32Array(nx * nz) aligned with `reference`
 *              -- read only by a pass with its Organic <-> Flat fields and surfaceTexture below 1 (surfaceBase).
 *   shown      WHAT STILL SHOWS (Fred 2026-12-31: "joints painted only when they're real, same with the actual bricks too"):
 *              a Map the pass fills -- per pass id, how much of what that pass stamped still shows at each point once the
 *              later Cover passes put their points back on the terrain: a Float32Array(nx * nz) of 0..1 (the product of
 *              1 - w over the later Cover passes, w = the SAME weight the Cover step below hides by), or null where nothing
 *              of it is hidden. Shared by both calls of a split stamp. Read only, never written into the heights: a call
 *              with it stamps byte for byte as one without (rebuild.js publishes the brick passes' grids for the drape).
 */
export function applyStampLayers(cleanHeights, layers, nx, nz, defaults = {}) {
  const { stampDepth = 0, stampEdgeFilletRadius = 0 } = defaults;
  const reference = defaults.reference && defaults.reference.length === cleanHeights.length ? defaults.reference : cleanHeights;
  const shape = defaults.shape && defaults.shape.length === cleanHeights.length ? defaults.shape : null;
  const shown = defaults.shown instanceof Map ? defaults.shown : null;
  const stampedHeights = new Float32Array(cleanHeights);
  if (!Array.isArray(layers)) return stampedHeights;
  // F35 item 44 (Fred: "if there's a carving in art, the bricks don't work"): what the ART passes so far added to each
  // point. A Flat brick fits its plane to the heights WITHOUT it (the terrain + the brick passes below), then adds it
  // back, so a carving under a brick cuts into it as in Organic. Measured before (7x9 T1, a 0.35 in carve across 20 of
  // 140 Flat bricks): 1,752 points of the crossed bricks off the stroke moved (max 0.10 in) -- each brick's plane had
  // been fitted over the groove -- and the plane replaced the groove under it.
  const shared = defaults.artDelta && defaults.artDelta.length === nx * nz ? defaults.artDelta : null;
  const artDelta = shared || new Float32Array(nx * nz);
  let anyArt = shared ? shared.some((v) => v !== 0) : false;
  // Owner 2026-12-27 (the 'stand' height model, core/bricks/library.js HEIGHT_MODELS): what the stand brick passes so far
  // set at each point, so the next one stands on the surface WITHOUT them -- two overlapping brick layers stand once
  // (each pass SET over the surface), never stacked (Lift was added per pass: 0.2 in became 0.37 where wall and frame met)
  let brickDelta = null;

  // Step 2 unification: prefer tooling values from the matching editor
  // layer when one exists. Falls through to the stamp layer's own field,
  // then the global default.
  //
  // H22 item 2 (Fred, via H22 item 1's flagged finding): joined BY ID, not
  // position. `layers` is already filtered (isCarved) by _collectStampPasses
  // (rebuild.js), so its own forEach index never lines up with the full,
  // unfiltered _layers array once any earlier layer is hidden/non-carved —
  // a positional lookup silently read a DIFFERENT layer's settings.
  const editorLayers = (typeof window !== 'undefined'
                        && window.svgEditor
                        && Array.isArray(window.svgEditor._layers))
    ? window.svgEditor._layers : null;
  const editorById = editorLayers
    ? new Map(editorLayers.filter(l => l && l.id != null).map(l => [String(l.id), l]))
    : null;
  const editorFor = (pass) => (editorById && pass.id != null ? (editorById.get(String(pass.id)) || null) : null);

  layers.forEach((layer, layerIdx) => {
    if (!layer || !layer.enabled || !layer.svg || !layer.mask) return;

    const m         = layer.mask;
    const body      = ArrayBuffer.isView(m) ? m : m.body;
    const fillet    = ArrayBuffer.isView(m) ? null : m.fillet;
    const isStamped = ArrayBuffer.isView(m) ? null : m.isStamped;
    if (!body || body.length !== nx * nz) return;
    if (fillet && fillet.length !== nx * nz) return;

    const eLayer = editorFor(layer) || {};
    const effectiveDepth = eLayer.depth ?? layer.depth ?? stampDepth;
    const effectiveSuppression = (typeof eLayer.suppression === 'number')
      ? eLayer.suppression
      : ((typeof layer.suppression === 'number') ? layer.suppression : 0);
    const effectiveSmoothing = eLayer.smoothing ?? layer.smoothing ?? 0;
    const effectiveProfile = eLayer.profile ?? layer.profile;

    dbg('STAMP DEBUG', `Applying stamp layer ${layerIdx} name=${layer.name} depth=${effectiveDepth} profile=${effectiveProfile} suppress=${effectiveSuppression}`);

    // LAYER STRENGTH (Fred 2026-11-27, the layer stack's Strength slider, main/layer-stack.js FEATURE_TYPES strength): a HEIGHT
    // scale, set on the pass by whoever builds it (core/stamp/strength.js). The layer's own height (art depth, the bricks' depth, the
    // STL's height, a height patch's +/-1), its fillet and its suppression are multiplied by it BEFORE its rule runs; the rule
    // itself is untouched (zOffset, the Level base, a Flat brick's plane: never scaled). Absent / 1 = no arithmetic at all.
    const strength = passStrength(layer);
    // ORGANIC <-> FLAT: a pass with the fields sits on surfaceBase below -- its suppression is not read (the slider owns the ground)
    const follows = followsSurface(layer);
    const suppressStrength = follows ? 0 : strength === null ? effectiveSuppression : effectiveSuppression * strength;
    const blurRadius = effectiveSmoothing || 0;
    const smoothedTerrain = suppressStrength > 0
      ? smoothReusing(reference, nx, nz, blurRadius)
      : null;

    const layerDepth = strength === null ? effectiveDepth : effectiveDepth * strength;
    const layerSign  = effectiveDepth >= 0 ? 1 : -1; // the sign of the layer's OWN depth (a 0 % carve stays a carve)
    const filletRadius = (m && m.metrics && Number.isFinite(m.metrics.effectiveFilletIn))
      ? m.metrics.effectiveFilletIn
      : (eLayer.edgeFilletRadius ?? layer.edgeFilletRadius ?? stampEdgeFilletRadius);
    const fullFillet = layerSign * Math.min(filletRadius, Math.abs(effectiveDepth)); // the amplitude the channel was baked for
    const filletAmplitude = strength === null ? fullFillet : fullFillet * strength;
    // Flat brick tops: fitted against the heights BELOW this layer (terrain + earlier layers), the
    // same base an Organic brick drapes onto
    const flatTop = (m && m.flatTop && m.flatTop.brickOf && m.flatTop.brickOf.length === nx * nz) ? m.flatTop : null;
    // COVER (Fred 2026-12-27: "I want layers to follow terrain but not the other layer and features!"; core/stamp/pass-fields.js
    // coverOf, the Pixel / Mesh records' blend 'cover'): a pass with `cover: true` sits on the TERRAIN where it is painted --
    // every feature stamped before it (any type) stops showing there -- then its own rule runs as usual (a Pixel / Mesh: Add).
    // "The terrain" = `reference`, the clean terrain + sculpt the suppression reads (the late 'afterBack' call passes the first
    // call's, so a late Cover layer hides the early features too). What it covers ("painted"), weighted 0..1:
    //   a Pixel / Mesh with Soften edges: its softened footprint's coverage (mask.coverage); else its stamped points;
    //   a Vector / Lattice: its body + fillet footprint;
    //   the bricks: their stamped points with the joints between them closed (core/stamp/soften.js closeFootprint), and a
    //   FLAT brick's plane is fitted to the terrain, not to what is below.
    // A pass without it stamps exactly as before.
    const covers = layer.cover === true;
    const surf = follows && !flatTop ? surfaceBase(layer, stampedHeights, reference, shape, m, body, fillet, isStamped, nx, nz, covers) : null;
    const coverage = covers && !surf ? coverageOf(layer, m, isStamped, nx, nz, layer.coverCellIn) : null;
    // `shown` (above): how much this Cover pass hides at each point -- written by the loops below where they hide, the same weight
    const hid = shown && covers ? new Float32Array(nx * nz) : null;
    // a look at the surface THIS pass stamps on (rebuild.js: what an STL's Fit measures), a fresh copy built only when asked: the
    // heights so far, a Cover pass's covered points back on the terrain (`reference`, weighted as the loop below weights them)
    if (defaults.onBefore) defaults.onBefore(layer, () => (covers && !surf ? stampedHeights.map((v, k) => {
      const c = coverage ? coverage[k] : paintedAt(isStamped ? isStamped[k] : body[k] > 1e-6, body[k], fillet ? fillet[k] : 0);
      return c > 0 ? v + c * (reference[k] - v) : v;
    }) : Float32Array.from(stampedHeights)));
    const isArt = layer.kind !== STAMP_PASS_KIND.bricks;
    // a brick pass's model (the mask says it, editor-brick-height-mask.js): 'stand' -- SET over the surface below it (the
    // heights without the art and the earlier stand bricks); `smoothCells` (Wall sits Smooth, library.js WALL_SITS) -- that
    // surface smoothed first, in either model. Neither = exactly as before.
    const stand = !isArt && m.stand === true;
    const smoothCells = !isArt && m.smoothCells > 0 ? m.smoothCells : 0;
    if (stand && !brickDelta) brickDelta = new Float32Array(nx * nz);
    const raw = stand || smoothCells ? stampedHeights.map((v, k) => v - artDelta[k] - (stand ? brickDelta[k] : 0)) : null;
    const under = raw && smoothCells ? perfStage('stamps:smooth', () => smoothReusing(raw, nx, nz, smoothCells)) : raw;
    // a Cover brick pass (both models): the terrain it goes back to -- `reference`, smoothed first on a Smooth wall
    const coverRef = covers && !isArt && smoothCells ? perfStage('stamps:smoothRef', () => smoothReusing(reference, nx, nz, smoothCells)) : reference;
    // Flat tiles' planes: fitted to the surface the pass sits on -- Cover: the terrain (coverRef); stand: `under`; else the
    // heights below without the art
    const base = flatTop && covers ? coverRef : stand ? under : (flatTop && anyArt ? stampedHeights.map((v, k) => v - artDelta[k]) : stampedHeights);
    // (stand: the joints beside the tiles stand on their planes too -- flatBrickPlaneHeights `joints`; a mask without its
    // jointCells, or the legacy model, keeps the joints draped as before)
    const planeZ = flatTop ? perfStage('stamps:planes', () => flatBrickPlaneHeights(base, flatTop.brickOf, flatTop.count, nx,
      stand && isStamped && m.jointCells > 0 ? { isStamped, cells: m.jointCells } : null)) : null;
    // STL-RELIEF: Carved (read only by the two STL branches below); a pass without the flag falls back to its depth's sign
    const stlCarves = layer.carve === true || (layer.carve === undefined && effectiveDepth < 0);
    // STL-RELIEF 'Level' (Fred 2026-11-22, core/stl/layer.js STL_SURFACES): ONE rigid object whose base is the clean terrain
    // under its pivot (bilinear, fractional grid coordinates from stlPass). Only this pass kind with surface 'level' reads it;
    // every other pass, and every follow STL, takes the branches below exactly as before.
    const stlLevel = layer.kind === STAMP_PASS_KIND.stl && layer.surface === 'level'; // STL only: a height patch always follows (Fred: "No rigid")
    const fromRecord = RECORD_PASS_KINDS.includes(layer.kind);
    const levelBase = stlLevel ? sampleGridAt(covers ? reference : cleanHeights, nx, nz, layer.pivot[0], layer.pivot[1]) : 0; // Cover: the terrain's
    // Z OFFSET of a pass that is not a record (art, bricks; Fred 2026-11-27, the layer stack's Z offset row): the SAME meaning
    // the STL / height branches give their record's zOffset -- (carve ? -1 : 1) * zOffset over the points the layer covers; a
    // Flat brick's on top of its plane. Never scaled by the strength. Absent / 0 = nothing added (core/stamp/pass-fields.js).
    const ownZ = !fromRecord && typeof layer.zOffset === 'number' && Number.isFinite(layer.zOffset) && layer.zOffset !== 0
      ? (stlCarves ? -1 : 1) * layer.zOffset : 0;

    if (stand) {
      // stand: each covered point = the surface (its brick's plane on Flat tiles) + the art + the Height and the point's own
      // inches (body x depth: +/- strength x (Height + its offset from the tops)); no suppression, no Lift (the Height is it)
      // Cover (core/stamp/pass-fields.js coverOf): weighted by its footprint with the joints closed (`coverage`), the surface
      // goes back to the terrain (coverRef) and the art below stops showing there; on a Flat tile the plane alone (fitted to
      // the terrain). Without Cover: exactly the stand rule.
      for (let k = 0; k < nx * nz; k++) {
        const c = !covers ? 0 : coverage ? coverage[k] : paintedAt(isStamped ? isStamped[k] : body[k] > 1e-6, body[k], fillet ? fillet[k] : 0);
        if (!(isStamped ? isStamped[k] : body[k] > 1e-6) && !(body[k] > 1e-6) && !(c > 0)) continue;
        const flatAt = planeZ && !Number.isNaN(planeZ[k]);
        const keep = flatAt && covers ? 0 : 1 - c; // the share of the art below that still shows
        const s = flatAt ? planeZ[k] : under[k] + c * (coverRef[k] - under[k]);
        const z = s + artDelta[k] * keep + body[k] * layerDepth + (fillet ? fillet[k] * filletAmplitude : 0);
        if (keep !== 1) artDelta[k] *= keep;
        if (hid) hid[k] = 1 - keep;
        brickDelta[k] += z - stampedHeights[k];
        stampedHeights[k] = z;
      }
    } else for (let k = 0; k < nx * nz; k++) {
      const bodyVal   = body[k];
      const filletVal = fillet ? fillet[k] : 0;
      // a Flat brick point: its brick's plane REPLACES the terrain under it (suppression is moot);
      // grout (NaN) falls through and stays draped, exactly as in Organic
      if (planeZ && !Number.isNaN(planeZ[k])) {
        // (Cover: on its terrain-fitted plane alone -- the features below are not added back, and no longer show here)
        stampedHeights[k] = planeZ[k] + (covers ? 0 : artDelta[k]) + bodyVal * layerDepth + filletVal * filletAmplitude;
        if (covers) artDelta[k] = 0;
        if (hid) hid[k] = 1;
        if (ownZ !== 0 && (isStamped ? isStamped[k] : bodyVal > 1e-6)) stampedHeights[k] += ownZ;
        continue;
      }
      const stamped   = isStamped ? isStamped[k] : (bodyVal > 1e-6);
      const ws = surf ? surf.w[k] : 0; // ORGANIC <-> FLAT: this point's weight (0 = not painted)
      const cover = !covers || surf ? 0 : coverage ? coverage[k] : paintedAt(stamped, bodyVal, filletVal);
      if (!stamped && bodyVal < 1e-6 && filletVal < 1e-6 && !(cover > 0) && !(ws > 0)) continue;

      const before = stampedHeights[k];
      // a legacy brick pass on a Smooth wall: it adds onto the smoothed surface (+ the art over it) instead of the heights
      if (under && stamped) stampedHeights[k] = under[k] + artDelta[k];
      if (ws > 0) {
        stampedHeights[k] = surf.base[k]; // its surface (Cover, texture, plane: surfaceBase)
        if (covers && !isArt) artDelta[k] *= 1 - ws;
        if (hid) hid[k] = ws;
      } else if (cover > 0) {
        stampedHeights[k] += cover * (coverRef[k] - stampedHeights[k]); // back to the terrain: what is below stops showing
        if (!isArt) artDelta[k] *= 1 - cover; // (an art pass's own delta below takes the drop in)
        if (hid) hid[k] = cover;
      }
      if (suppressStrength > 0) {
        stampedHeights[k] = (stampedHeights[k] * (1 - suppressStrength))
                          + (smoothedTerrain[k] * suppressStrength);
      }
      if (stlLevel) {
        // Level, over the points it covers: the object's top (Raised) or bottom (Carved) at base +/- (Z offset + its height).
        // Max: it only fills up to it (Raised) / only cuts down to it (Carved); Add: the terrain BECOMES it (filled and cut).
        if (stamped) {
          const objectH = (layer.zOffset || 0) + bodyVal * Math.abs(layerDepth);
          const target = stlCarves ? levelBase - objectH : levelBase + objectH;
          if (layer.blend === 'max') stampedHeights[k] = stlCarves ? Math.min(stampedHeights[k], target) : Math.max(stampedHeights[k], target);
          else stampedHeights[k] = target;
        }
      } else if (layer.blend === 'max') {
        // STL-RELIEF: the object only shows where it stands ABOVE the surface (zOffset < 0 sinks it in). Only covered points
        // (isStamped) count; a carve is the same shape as a hollow. A pass with no `blend` takes the add below. The carve
        // is the pass's own `carve` flag (core/stl/layer.js stlPass): a FLAT mesh has depth -0, whose sign cannot say it.
        if (stamped) {
          const lift = Math.max(0, (layer.zOffset || 0) + bodyVal * Math.abs(layerDepth));
          stampedHeights[k] += stlCarves ? -lift : lift;
        }
      } else if (fromRecord) {
        // STL, Add: the object's height plus its Z offset over the points it covers (a sunk object digs a pit); a carve is
        // the same signed the other way (into the surface)
        if (stamped) stampedHeights[k] += (stlCarves ? -1 : 1) * ((layer.zOffset || 0) + bodyVal * Math.abs(layerDepth));
      } else {
        stampedHeights[k] += bodyVal * layerDepth + filletVal * filletAmplitude;
        if (ownZ !== 0 && stamped) stampedHeights[k] += ownZ;
      }
      if (isArt) { artDelta[k] += stampedHeights[k] - before; anyArt = true; }
    }
    // item 74n (core/bricks/mask-edge.js): past the panel outline a brick pass carries its edge points' final height, so
    // the triangles the outline crosses are level with the bricks there (the trim cut them into teeth before); points
    // inside the outline are never a target, so nothing inside changes
    const edgeSource = !isArt && m.edgeSource && m.edgeSource.length === nx * nz ? m.edgeSource : null;
    if (edgeSource) for (let k = 0; k < nx * nz; k++) if (edgeSource[k] >= 0) stampedHeights[k] = stampedHeights[edgeSource[k]];
    if (shown) { // what this pass hid of each pass before it; then this pass itself, all shown so far
      if (hid) for (const [id, s] of shown) {
        let out = s;
        for (let k = 0; k < nx * nz; k++) if (hid[k] > 0) { if (!out) out = new Float32Array(nx * nz).fill(1); out[k] *= 1 - hid[k]; }
        if (out !== s) shown.set(id, out);
      }
      if (!shown.has(layer.id)) shown.set(layer.id, null);
    }
  });

  // NaN guard — fall back to the clean baseline (or 0).
  for (let k = 0; k < stampedHeights.length; k++) {
    if (isNaN(stampedHeights[k])) stampedHeights[k] = cleanHeights[k] || 0;
  }

  return stampedHeights;
}
