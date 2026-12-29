/**
 * Thicken pipeline orchestrator.
 *
 * Takes the stamped top-surface heights and produces everything the rest
 * of the app needs to render and reason about a thickened solid:
 *
 *   normals          — per-vertex top-surface normals (always computed,
 *                      even when thicken is disabled — caller may need
 *                      them for the status bar)
 *   safeMap, maxSafe — curvature-derived safe-offset map + global min,
 *                      driving the "Max Safe Thickness" indicator
 *   hasIntersect     — true when requested thickness exceeds maxSafe
 *   peakZ, floorZ    — Z bounds of (top + bottom) surfaces, drives camera
 *   data             — thickenData payload (offsetPts, colours, problem
 *                      points, etc.) when thickenEnabled; null otherwise
 *   counts, minThk,  — aggregates the rebuild status bar reads
 *   sumThk
 *
 * Pipeline (when thicken is enabled):
 *   1. Offset CPs from analytical safe-thickness map
 *   2. Per-cell adjustments: extra-thicken-thin auto-fill, manual mask
 *      from main module, sculpt postDelta on the bottom surface
 *   3. Spatial Gaussian smoothing of the offset surface
 *   4. Per-cell intersection / thinness analysis → vertex colours +
 *      worst-point list
 *
 * The back's source: opts.backHeights (Back locked: the frozen underside) wins;
 * else opts.backFrom (STL-RELIEF 'afterBack': the heights without the
 * "After thicken" STLs, core/engine/rebuild.js buildHeights backBase) feeds
 * steps 1-3 (normals, safe map, offset); else the top heights, as always.
 * The top side (z bounds, step 4, the returned normals) always reads `heights`.
 */

import {
  computeNormals,
  computeSafeOffsetMap,
  computeMaxSafeThickness,
  computeOffsetPoints,
  smoothOffsetPoints,
} from '../thicken.js';
import { outlineField, rectOutline } from '../flatten-band.js';

const INTERSECT_TOLERANCE = 0.002;
const OFFSET_SMOOTH_RADIUS_IN = 0.3;
const SAFE_MAP_BOTTOM_SMOOTH_IN = 0.3;
const MAX_WORST_POINTS = 20;

// Beige default = 0xd4b896 / 255, matching the flat material the top mesh
// uses when no warnings are present.
const BEIGE = [0.831, 0.722, 0.588];
const RED   = [1.0,   0.1,   0.1];   // top-bot intersection
const PINK  = [1.0,   0.4,   0.7];   // self-intersection (bottom only)
const BLUE  = [0.5,   0.8,   1.0];   // thin

/** Fred 2026-11-23 ("divide this in two settings"), the FILL FLOOR: on a terrainFit 'fill' board the whole body stays inside
 *  the stock 0..carveZ -- the terrain's lowest point maps to the wood left under the deepest valley (core/terrain.js reads it
 *  as params.terrainFloorIn): P.thickness while Thicken is on and DOWN, whichever the Back -- Shell: the shell's bottom then
 *  lands at about 0 (its geometric offset at +0.005 in on Fred's board; the back as built, after the thin fill and the 0.3 in
 *  smoothing, dips to -0.026 in at 0.125 in -- kept as is, Fred 2026-11-23); Flat: the valley floor stays `thickness` above the
 *  flat bottom at 0. 0 with Thicken off or up. A TINY carve depth (carveZ <= that floor, Fred OK 2026-11-23) takes 0: the
 *  relief fills 0..carveZ and the back sits under it as on a legacy board -- never an inverted terrain. A legacy board (no
 *  fill) has no floor. The heights stage gets it through this one rule (core/engine/rebuild.js). */
export function fillFloorIn(p) {
  // Back = Rim reads no direction (its middle is always the DOWN shell), so it keeps the down floor whatever thickenDir says
  if (!p || p.terrainFit !== 'fill' || !p.thickenEnabled || (p.thickenDir === 'up' && p.backMode !== 'rim')) return 0;
  const t = Number(p.thickness) || 0;
  return Number(p.carveZ) > t ? t : 0;
}

export function buildThickenData(heights, nx, nz, params, opts = {}) {
  const {
    widthIn, heightIn, thickness, thickenEnabled,
    thickenMode, thickenDir, extraThickenThin,
    extraThickenThinFalloff, thickenYellowOffset,
  } = params;
  const { extraThickenThinMask = null, postDelta = null, backHeights = null, backFrom = null, rimOutline = null, backDelta = null } = opts;

  // STL-RELIEF 'afterBack': the OFFSET (back) side reads `under` (the heights without the afterBack STLs); the TOP side
  // (z bounds, analysis, the returned normals) reads `heights`. No backFrom = one array, one normals pass, as before.
  const under = (backFrom && backFrom.length === nx * nz && backFrom !== heights) ? backFrom : heights;
  const normals = computeNormals(heights, nx, nz, widthIn, heightIn);
  const underNormals = under === heights ? normals : computeNormals(under, nx, nz, widthIn, heightIn);
  const safeMap = computeSafeOffsetMap(under, nx, nz, widthIn, heightIn, SAFE_MAP_BOTTOM_SMOOTH_IN);
  const maxSafe = computeMaxSafeThickness(safeMap);
  const hasIntersect = thickness > maxSafe + 1e-4;

  let peakZ = -Infinity, floorZ = Infinity;
  for (let k = 0; k < nx * nz; k++) {
    const z = heights[k];
    if (z > peakZ)  peakZ  = z;
    if (z < floorZ) floorZ = z;
  }

  if (!thickenEnabled) {
    // THROUGH (Fred 2026-11-30): Thicken off has no back -- the body is the stock under the top surface, so the bottom is
    // the stock bottom, z = 0. A top BELOW it is a through cut (stockThrough). None = null data, as always.
    const through = stockThrough(heights, nx, nz, widthIn, heightIn);
    return {
      normals, safeMap, maxSafe, hasIntersect,
      peakZ, floorZ,
      data: through,
      counts: { self: 0, topBot: 0, thin: 0, through: through ? through.throughCells : 0 },
      minThk: 0, sumThk: 0,
    };
  }

  const sign = thickenDir === 'up' ? 1 : -1;
  // job-timeline step 3 slice 2 (Fred, via advisor): Back LOCKED -- the underside is frozen at the moment it was
  // cut (core/job-timeline-snapshot.js), so later front (top-surface) edits never move it. Bypasses the whole
  // offset computation (safe-map, thin-fill, smoothing -- the frozen heights were already smoothed, once, at
  // capture time): the bottom point at each cell is the CURRENT top point's (x, y) straight down to the frozen z.
  // Back 'flat' (Fred 2026-11-23, the Thicken line's Back: Shell / Flat): the body is solid from the top surface down to a
  // flat bottom at z = 0, the stock bottom -- each bottom point the top point's own (x, y) at z 0 (thickness, direction and
  // the sculpted bottom are not read). A locked Back still wins (its frozen underside). Absent / 'shell' = the offset shell.
  // Base below 0 (Fred 2026-11-24, "Extend below zero is fine"): P.flatBaseDropIn moves that flat bottom down to
  // z = -flatBaseDropIn -- a plinth under the stock; the top (relief, fill, floor) is unchanged. Absent / 0 = at 0, bit for bit.
  // Back 'rim' (Fred 2026-12-28, "shell the flat back as one piece ... a bit like frame bars"): ONE piece -- the middle is
  // the shell above (always DOWN: the direction is not read), and a band rimWidthIn wide inside the frame's outline
  // (opts.rimOutline: the trim's own loop, core/flatten-band-outline.js frameOutlineOf; the board rectangle without a
  // frame) drops solid to the flat bottom -- z = 0, or -flatBaseDropIn (Base below 0 applies to Rim as to Flat). rimOffsetPts.
  const flatDrop = Number(params.flatBaseDropIn) || 0;
  const shellPts = () => buildAdjustedOffsetPts({
    heights: under, normals: underNormals, nx, nz, widthIn, heightIn,
    thickness, thickenMode, safeMap, sign: params.backMode === 'rim' ? -1 : sign, // Rim: always the down shell
    extraThickenThin, extraThickenThinFalloff,
    extraThickenThinMask, postDelta,
  });
  const offsetPts = backHeights
    ? buildFrozenOffsetPts({ nx, nz, widthIn, heightIn, thickness, backHeights })
    : params.backMode === 'flat'
    ? buildFrozenOffsetPts({ nx, nz, widthIn, heightIn, thickness, backHeights: flatDrop ? new Float32Array(nx * nz).fill(-flatDrop) : new Float32Array(nx * nz) })
    : params.backMode === 'rim'
    ? rimOffsetPts(shellPts(), { nx, nz, widthIn, heightIn, rimWidthIn: params.rimWidthIn, flatDrop, outline: rimOutline })
    : shellPts();

  // BACK FEATURES (placement 'onBack', Fred 2026-12-28): the back stamps' delta (board coordinates, carved < 0) laid on the
  // back points AFTER the back is built and smoothed -- carved = INTO the wood (toward the top), raised = out of it -- on the
  // Shell, the Flat and the Rim back alike. A LOCKED back is the underside as cut: never re-carved. None = the points as before.
  if (backDelta && !backHeights && backDelta.length === nx * nz) {
    const into = thickenDir === 'up' && params.backMode !== 'flat' && params.backMode !== 'rim' ? -1 : 1; // the back above the top (Thicken up shell): down; Rim is always the down shell
    const pts = new Float32Array(offsetPts.smoothed);
    for (let k = 0; k < nx * nz; k++) pts[k * 3 + 2] -= backDelta[k] * into;
    offsetPts.smoothed = pts;
  }

  // Update z-bounds with bottom-surface z.
  for (let k = 0; k < nx * nz; k++) {
    const bZ = offsetPts.smoothed[k * 3 + 2];
    if (bZ > peakZ)  peakZ  = bZ;
    if (bZ < floorZ) floorZ = bZ;
  }

  // which side the back lies on: below the top (Thicken down; a Flat or Rim back, at z = 0 / -flatBaseDropIn), above it
  // (Thicken up: the shell -- or the frozen underside it was captured from -- is offset upward)
  const backBelow = thickenDir === 'up' && params.backMode !== 'flat' && params.backMode !== 'rim' ? -1 : 1;
  const analysis = analyseThickness({
    heights, offsetPts: offsetPts.smoothed, normals,
    nx, nz, widthIn, heightIn,
    thickness, yellowOffset: thickenYellowOffset, backBelow,
  });

  return {
    normals, safeMap, maxSafe, hasIntersect,
    peakZ, floorZ,
    data: {
      offsetPts:    offsetPts.smoothed,
      rawOffsetPts: offsetPts.raw,
      clampMap:     offsetPts.clampMap,
      worstPts:     analysis.worstPts,
      thinPts:      analysis.thinPts,
      intersectPts: analysis.intersectPts,
      meshColours:  analysis.meshColours,
      botColours:   analysis.botColours,
    },
    counts: analysis.counts,
    minThk: analysis.minThk,
    sumThk: analysis.sumThk,
  };
}

/**
 * Compute raw offset CPs from the analytical safe map, apply per-cell
 * adjustments (auto thin-fill, manual mask, sculpt delta), then smooth.
 */
function buildAdjustedOffsetPts({
  heights, normals, nx, nz, widthIn, heightIn,
  thickness, thickenMode, safeMap, sign,
  extraThickenThin, extraThickenThinFalloff,
  extraThickenThinMask, postDelta,
}) {
  const { pts: rawOffsetPts, clampMap } = computeOffsetPoints(
    heights, normals, nx, nz, widthIn, heightIn,
    thickness, thickenMode === 'adaptive', safeMap, sign,
  );

  const adjusted = new Float32Array(rawOffsetPts);
  const falloff  = Math.max(0.001, extraThickenThinFalloff);
  for (let k = 0; k < nx * nz; k++) {
    let zAdjust = 0;
    const physicalDist = (rawOffsetPts[k * 3 + 2] - heights[k]) * sign;
    const deficit = thickness - physicalDist;
    if (deficit > 0) {
      const weight = Math.min(1.0, deficit / falloff);
      zAdjust += (extraThickenThin * weight) * sign;
    }
    if (extraThickenThinMask) zAdjust += extraThickenThinMask[k] * sign;
    if (postDelta)            zAdjust += postDelta[k];
    adjusted[k * 3 + 2] += zAdjust;
  }

  const smoothed = smoothOffsetPoints(adjusted, nx, nz, widthIn, heightIn, OFFSET_SMOOTH_RADIUS_IN);
  return { raw: rawOffsetPts, smoothed, clampMap };
}

/** Back = Rim's width (inches) when the board has none (P.rimWidthIn, Fred 2026-12-28: 3/4 in). */
export const RIM_WIDTH_DEFAULT_IN = 0.75;

/** The rim width a board reads: P.rimWidthIn, absent / not a number = RIM_WIDTH_DEFAULT_IN. No clamp (a wide rim simply
 *  fills the narrow parts of the board solid: the inward offset meets itself there). */
export function rimWidthOf(p) {
  const v = p ? p.rimWidthIn : undefined;
  return v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? RIM_WIDTH_DEFAULT_IN : Number(v);
}

/** Back = Rim: the shell's points, with every grid point within rimWidthIn INSIDE the outline -- or outside it (cut away
 *  by the trim anyway; solid there, so the trim cuts wood, never a hole) -- dropped to the flat bottom at its own grid
 *  (x, y). The distance is the outline's exact signed distance (core/flatten-band.js outlineField, the Flatten Band's own),
 *  read at each grid point; `outline` is in the editor's frame (origin top-left, y down; null = the board rectangle).
 *  The shell leans along its normals (its (x, y) are not the grid's), so just inside the rim its (x, y) are eased back to
 *  the grid's over a band BLEND wide (4x the shell's largest lean, at least two cells): the rim's inner wall never folds
 *  over the shell (MEASURED on the default board: pinning nothing painted pink self-intersection stripes there). z is
 *  the shell's own, but never below the rim's flat bottom (Fred 2026-12-28, "flatten it": measured live on a 7 x 9
 *  template_1 + window board, the hollow dipped 0.0165 in below the rim, so the piece would rock on its middle; it now
 *  rests on the rim only). Every reader (preview, STL, STEP) takes these points. */
function rimOffsetPts(shell, { nx, nz, widthIn, heightIn, rimWidthIn, flatDrop, outline }) {
  const rw = rimWidthOf({ rimWidthIn });
  const W = widthIn, H = heightIn, dx = W / (nx - 1), dy = H / (nz - 1);
  const src = shell.smoothed;
  let lean = 0;
  for (let k = 0; k < nx * nz; k++) {
    const i = k % nx, j = (k / nx) | 0;
    lean = Math.max(lean, Math.abs(src[k * 3] - (-W / 2 + i * dx)), Math.abs(src[k * 3 + 1] - (-H / 2 + j * dy)));
  }
  const blend = Math.max(4 * lean, 2 * Math.max(dx, dy));
  const field = outlineField(outline && outline.length ? outline : rectOutline(W, H));
  const reach = Math.max(0, rw) + blend;
  const pts = new Float32Array(src);
  const bottom = flatDrop ? -flatDrop : 0; // the rim's flat bottom (z 0, or Base below 0's -flatBaseDropIn)
  for (let k = 0; k < nx * nz; k++) {
    const i = k % nx, j = (k / nx) | 0;
    const x = -W / 2 + i * dx, y = -H / 2 + j * dy;
    const ex = x + W / 2, ey = H / 2 - y; // the editor's frame
    const d = field.within(ex, ey, reach); // signed: < 0 inside the outline; +Infinity = farther than reach (either side)
    const inside = d !== Infinity ? -d : field.contains(ex, ey) ? Infinity : -Infinity; // how far in (negative = outside)
    if (inside <= rw) { pts[k * 3] = x; pts[k * 3 + 1] = y; pts[k * 3 + 2] = bottom; continue; } // +0, as Flat's
    if (src[k * 3 + 2] < bottom) pts[k * 3 + 2] = bottom; // the hollow never below the rim's flat bottom (Fred 2026-12-28)
    if (inside >= rw + blend) continue;
    const t = (inside - rw) / blend, w = t * t * (3 - 2 * t); // 0 at the rim's inner edge -> 1 = the shell's own (x, y)
    pts[k * 3] = x + w * (src[k * 3] - x);
    pts[k * 3 + 1] = y + w * (src[k * 3 + 1] - y);
  }
  return { raw: shell.raw, smoothed: pts, clampMap: shell.clampMap };
}

/** Back LOCKED (job-timeline step 3 slice 2): the bottom offset point at each cell is the CURRENT top point's own
 *  (x, y) -- the grid never moves, only the terrain on it does -- straight down to the FROZEN snapshot's z
 *  (core/job-timeline-snapshot.js, already resampled to this grid if it changed size since capture). No live
 *  computation (safe-map, thin-fill, smoothing) runs: the frozen heights were already fully computed, once, at
 *  capture time. clampMap has no true per-cell safe-limit reading here (nothing was clamped) -- filled with the
 *  nominal thickness so buildHeatColours' own ratio reads "safe" rather than "fully thin" by a stray zero. */
function buildFrozenOffsetPts({ nx, nz, widthIn, heightIn, thickness, backHeights }) {
  const count = nx * nz;
  const pts = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) {
    const i = k % nx;
    const j = (k / nx) | 0;
    pts[k * 3 + 0] = -widthIn / 2 + i * widthIn / (nx - 1);
    pts[k * 3 + 1] = -heightIn / 2 + j * heightIn / (nz - 1);
    pts[k * 3 + 2] = backHeights[k];
  }
  const clampMap = new Float32Array(count).fill(thickness);
  return { raw: pts, smoothed: pts, clampMap };
}

/**
 * Per-cell intersection + thinness analysis. Builds top/bot vertex colours
 * (beige default; red/pink/blue for problem cells) and the worst-N worst-
 * clamped point list.
 */
function analyseThickness({
  heights, offsetPts, normals, nx, nz, widthIn, heightIn,
  thickness, yellowOffset, backBelow = 1,
}) {
  const meshColours = new Float32Array(nx * nz * 3);
  const botColours  = new Float32Array(nx * nz * 3);
  const intersectPts = [], thinPts = [], worstClamped = [];
  let self = 0, topBot = 0, through = 0;
  let minThk = Infinity, sumThk = 0;
  // THROUGH (Fred 2026-11-30, "can it show broken or traverse spots too?"): which cells are through and how far past the
  // back the top goes there; allocated at the first through cell (a board without any never makes it)
  let depth = null;

  for (let k = 0; k < nx * nz; k++) {
    const i = k % nx;
    const j = (k / nx) | 0;
    const xT = -widthIn  / 2 + i * widthIn  / (nx - 1);
    const yT = -heightIn / 2 + j * heightIn / (nz - 1);
    const zT = heights[k];
    const xB = offsetPts[k * 3 + 0];
    const yB = offsetPts[k * 3 + 1];
    const zB = offsetPts[k * 3 + 2];
    const physicalThickness = Math.sqrt((xB - xT) ** 2 + (yB - yT) ** 2 + (zB - zT) ** 2);

    if (physicalThickness < minThk) minThk = physicalThickness;
    sumThk += physicalThickness;

    const isSelfIntersect = (i < nx - 1 && offsetPts[k * 3]     > offsetPts[(k + 1)  * 3]) ||
                            (i > 0      && offsetPts[k * 3]     < offsetPts[(k - 1)  * 3]) ||
                            (j < nz - 1 && offsetPts[k * 3 + 1] > offsetPts[(k + nx) * 3 + 1]) ||
                            (j > 0      && offsetPts[k * 3 + 1] < offsetPts[(k - nx) * 3 + 1]);
    // THROUGH: the top at or past the back it is built on, SIGNED -- the distance above can never tell a top that went
    // below its bottom point from a thick one. It wins over every other class (red, top and bottom).
    const signedThk = (zT - zB) * backBelow;
    const isThrough = signedThk <= INTERSECT_TOLERANCE;
    const isTopBotIntersect = (normals[k * 3 + 2] < -0.05) || (physicalThickness <= INTERSECT_TOLERANCE);
    const isThin = !isSelfIntersect && !isTopBotIntersect && !isThrough &&
                   (physicalThickness < thickness - yellowOffset - INTERSECT_TOLERANCE);

    // the leader marks the spot on the TOP surface above the thin cell (Fred: "the 0.112 label just floats there
    // pointing at nothing") -- the bottom offset point it used is hidden under the board in the preview, and near
    // an edge it lies OUTSIDE the board (the offset follows the edge normals outward)
    const pt = { x: xT, y: yT, z: zT, actual: physicalThickness };
    if (isThrough) {
      intersectPts.push(pt); through++;
      if (!depth) depth = { mask: new Uint8Array(nx * nz), past: new Float32Array(nx * nz) };
      depth.mask[k] = 1; depth.past[k] = Math.max(0, -signedThk);
    } else if (isTopBotIntersect || isSelfIntersect) {
      intersectPts.push(pt); worstClamped.push(pt);
      if (isSelfIntersect) self++; else topBot++;
    } else if (isThin) {
      thinPts.push(pt); worstClamped.push(pt);
    }

    // Top + bottom colours per cell.
    const red = isThrough || isTopBotIntersect;
    const top = red ? RED   : isThin           ? BLUE  : BEIGE;
    const bot = red ? RED   : isSelfIntersect  ? PINK
              : isThin            ? BLUE  : BEIGE;
    meshColours[k * 3 + 0] = top[0]; meshColours[k * 3 + 1] = top[1]; meshColours[k * 3 + 2] = top[2];
    botColours [k * 3 + 0] = bot[0]; botColours [k * 3 + 1] = bot[1]; botColours [k * 3 + 2] = bot[2];
  }

  worstClamped.sort((a, b) => a.actual - b.actual);
  // the through SPOTS step first (worse than thin), then the thin / other spots as before; none = the list as before
  const throughPts = depth ? throughSpots(depth.mask, depth.past, heights, nx, nz, widthIn, heightIn) : [];
  return {
    meshColours, botColours,
    worstPts: [...throughPts, ...worstClamped.slice(0, MAX_WORST_POINTS)],
    thinPts, intersectPts,
    counts: { self, topBot, thin: thinPts.length, through },
    minThk: minThk === Infinity ? 0 : minThk,
    sumThk,
  };
}

/** The through SPOTS: each 4-connected patch of through cells is one spot, marked at its deepest cell (on the top
 *  surface, like a thin spot) with `actual` = how far past the back the top goes there and kind 'through'. Deepest
 *  first. EVERY patch (no cap, advisor review 2026-11-30): the badge counts the real number of through spots; one
 *  flood fill over the grid, so it is cheap. (The thin list keeps its MAX_WORST_POINTS cap.) */
function throughSpots(mask, past, heights, nx, nz, widthIn, heightIn) {
  const seen = new Uint8Array(nx * nz);
  const stack = [];
  const spots = [];
  for (let s = 0; s < nx * nz; s++) {
    if (!mask[s] || seen[s]) continue;
    let best = s;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const k = stack.pop();
      if (past[k] > past[best]) best = k;
      const i = k % nx, j = (k / nx) | 0;
      if (i > 0      && mask[k - 1]  && !seen[k - 1])  { seen[k - 1] = 1;  stack.push(k - 1); }
      if (i < nx - 1 && mask[k + 1]  && !seen[k + 1])  { seen[k + 1] = 1;  stack.push(k + 1); }
      if (j > 0      && mask[k - nx] && !seen[k - nx]) { seen[k - nx] = 1; stack.push(k - nx); }
      if (j < nz - 1 && mask[k + nx] && !seen[k + nx]) { seen[k + nx] = 1; stack.push(k + nx); }
    }
    const i = best % nx, j = (best / nx) | 0;
    spots.push({
      x: -widthIn / 2 + i * widthIn / (nx - 1), y: -heightIn / 2 + j * heightIn / (nz - 1), z: heights[best],
      actual: past[best], kind: 'through',
    });
  }
  spots.sort((a, b) => b.actual - a.actual);
  return spots;
}

/** Thicken OFF: the body is the stock under the top, its bottom the stock bottom (z = 0) -- a top BELOW 0 is through
 *  (core/stock.js stockOvershoot's own z < 0). A top AT 0 is not: there the floor sits on the stock bottom by design --
 *  the fill floor and a Flat Border both fade to exactly 0 with Thicken off (MEASURED: a border of 0.1 puts 640 cells of
 *  the default board at 0.000). null when there is none (no colours, no spots: the board as before); else a top-only
 *  payload: red at the through cells, beige elsewhere, the spots, no back. */
function stockThrough(heights, nx, nz, widthIn, heightIn) {
  let mask = null, past = null, n = 0;
  for (let k = 0; k < nx * nz; k++) {
    if (!(heights[k] < 0)) continue;
    if (!mask) { mask = new Uint8Array(nx * nz); past = new Float32Array(nx * nz); }
    mask[k] = 1; past[k] = -heights[k]; n++;
  }
  if (!n) return null;
  const meshColours = new Float32Array(nx * nz * 3);
  for (let k = 0; k < nx * nz; k++) meshColours.set(mask[k] ? RED : BEIGE, k * 3);
  return {
    offsetPts: null, rawOffsetPts: null, clampMap: null, botColours: null,
    worstPts: throughSpots(mask, past, heights, nx, nz, widthIn, heightIn),
    thinPts: [], intersectPts: [],
    meshColours, throughCells: n,
  };
}
