/**
 * core/bricks/height-records.js -- PORTABLE (see rng.js). Fred 2026-10-11 (the Raised brush retired; advisor's plan approved
 * with his answers): a brick's own HEIGHT is set on selected bricks and stored as a declared record, never a brick id (ids
 * are build-order counters: every re-lay renumbers them). P.brickSettings.heights = [{ id, level, pick, points | region }]:
 *  - pick 'points' (a tap): each point picks the brick containing it -- on a size change, the brick under each point
 *    (Fred's answer 1; the accents' "Click bricks" rule, brick-accents.js);
 *  - pick 'region' (a box): the WHOLE bricks whose centroid lies in the region, on every lay (Fred's answer 2; the wall
 *    areas' rule, region.js WALL_REGION_PICK 'centroid').
 * A brick picked by several records takes the LATEST record's level (the last one set wins). `level` is in inches, + proud /
 * - recessed, added to the brick's own offset like an element's Level (editor-brick-height-mask.js).
 */
import { pointInPolygon, polygonCentroid } from './geometry.js';

export const HEIGHT_PICKS = Object.freeze(['points', 'region']);

/** The indices of `bricks` (each { polygon }) one record picks. */
export function bricksPickedBy(record, bricks) {
  if (!record) return [];
  if (record.pick === 'region') {
    const region = record.region;
    if (!Array.isArray(region) || region.length < 3) return [];
    return bricks.map((b, k) => [b, k]).filter(([b]) => { const c = polygonCentroid(b.polygon); return pointInPolygon(c.x, c.y, region); }).map(([, k]) => k);
  }
  const picked = new Set();
  for (const pt of record.points || []) {
    const k = bricks.findIndex((b) => pointInPolygon(pt.x, pt.y, b.polygon));
    if (k >= 0) picked.add(k);
  }
  return [...picked];
}

/** brick index -> level, every record applied in order (the latest one wins). */
export function heightLevelsFor(records, bricks) {
  const levels = new Map();
  for (const r of records || []) {
    const level = Number(r && r.level);
    if (!Number.isFinite(level)) continue;
    for (const k of bricksPickedBy(r, bricks)) levels.set(k, level);
  }
  return levels;
}

/* ---- the Select UI's side (Fred 2026-10-11: "Select raises / lowers the selected bricks"): a PICK is the not-yet-applied
 * selection, in the records' own shapes ({ pick: 'points', points } | { pick: 'region', region }); Raise / Lower / Set
 * turn it into records, Reset takes it back to zero. Pure: the panel hands in the bricks of this lay. ---- */

/** The default Raise / Lower step, inches (the Accent level's own default, 1/16). */
export const HEIGHT_STEP_IN = 0.0625;
const roundLevel = (v) => Math.round(v * 10000) / 10000;

/** The indices of `bricks` the picks (an array of { pick, points | region }) hold together. */
export function pickedIndices(picks, bricks) {
  const all = new Set();
  for (const p of picks || []) for (const k of bricksPickedBy(p, bricks)) all.add(k);
  return all;
}

/** A tap at `pt`: picks the brick under it, or UNpicks it when already picked. A brick held by a box (region) pick is
 *  unpicked by turning that box into the points of its other bricks (a box cannot lose one brick otherwise). */
export function togglePick(picks, pt, bricks) {
  const k = bricks.findIndex((b) => pointInPolygon(pt.x, pt.y, b.polygon));
  if (k < 0) return picks || [];
  const out = [];
  let held = false;
  for (const p of picks || []) {
    const mine = bricksPickedBy(p, bricks);
    if (!mine.includes(k)) { out.push(p); continue; }
    held = true;
    const rest = p.pick === 'region'
      ? mine.filter((j) => j !== k).map((j) => polygonCentroid(bricks[j].polygon))
      : (p.points || []).filter((q) => !pointInPolygon(q.x, q.y, bricks[k].polygon));
    if (rest.length) out.push({ pick: 'points', points: rest });
  }
  if (!held) {
    // a tap joins the points pick already there, so one Raise writes ONE record for the bricks tapped
    const at = out.findIndex((p) => p.pick !== 'region');
    if (at >= 0) out[at] = { ...out[at], points: [...out[at].points, { x: pt.x, y: pt.y }] };
    else out.push({ pick: 'points', points: [{ x: pt.x, y: pt.y }] });
  }
  return out;
}

/** The level the picked bricks share now (the records applied), or null when they differ (mixed) / nothing is picked. */
export function sharedLevel(records, picks, bricks) {
  const idx = pickedIndices(picks, bricks);
  if (!idx.size) return null;
  const levels = heightLevelsFor(records, bricks);
  let shared;
  for (const k of idx) {
    const v = levels.get(k) || 0;
    if (shared === undefined) shared = v; else if (shared !== v) return null;
  }
  return shared;
}

/** `records` + one record per pick at `level` (the latest wins). `newId` makes the record ids. */
export function setPickedLevel(records, picks, level, newId) {
  const lv = roundLevel(level);
  return [...(records || []), ...(picks || []).map((p) => ({ id: newId(), level: lv, ...(p.pick === 'region' ? { pick: 'region', region: p.region.map((q) => ({ x: q.x, y: q.y })) } : { pick: 'points', points: p.points.map((q) => ({ x: q.x, y: q.y })) }) }))];
}

/** Raise (+) / Lower (-) the picked bricks by `step` from the level they share (mixed ones start from 0). */
export function stepPickedLevel(records, picks, step, bricks, newId) {
  const base = sharedLevel(records, picks, bricks) || 0;
  return setPickedLevel(records, picks, base + step, newId);
}

/** Reset the picked bricks to no height: a zero record over them, then every zero record no earlier record needs is dropped. */
export function resetPicked(records, picks, bricks, newId) {
  const next = setPickedLevel(records, picks, 0, newId);
  const out = [];
  next.forEach((r, i) => {
    if (r.level === 0) {
      const mine = bricksPickedBy(r, bricks);
      const earlier = next.slice(0, i).some((e) => e.level !== 0 && bricksPickedBy(e, bricks).some((k) => mine.includes(k)));
      if (!earlier) return;
    }
    out.push(r);
  });
  return out;
}

/** How many bricks of this lay carry a height (a level other than 0). */
export function heightedCount(records, bricks) {
  let n = 0;
  for (const v of heightLevelsFor(records, bricks).values()) if (v !== 0) n++;
  return n;
}

/* ---- REMOVED bricks (Fred 2026-12-28: the Remove tool; the automatic "Missing bricks" retired, hand removal replaces it).
 * The same records and the same pick rule as the heights above, so a re-lay (a setting change, Generate's new seed, Undo, a
 * reload) honours them exactly as it honours a height: P.brickSettings.removals = [{ id, kind, pick: 'points', points }] --
 * each point takes out the brick of element `kind` ('wall' | 'frame' | 'brush') that contains it on THIS lay. `kind` keeps a
 * removal on its own element (a Frame removal never takes a Wall brick that comes to lie under its point). No record, or no
 * record of a kind = that element lays exactly as before (the same array back). ---- */
export const REMOVAL_KINDS = Object.freeze(['wall', 'frame', 'brush']);
const removalsOf = (records, kind) => (records || []).filter((r) => r && r.kind === kind);

/** The brick a removal point takes out on a lay: the one containing it; else (Fred 2026-12-28: a size change can put the
 *  stored point in a joint) the NEAREST brick whose edge is within `snapIn` (one joint width) of it; -1 when none. Matched
 *  at lay time -- the stored point never moves, so going back to the old layout finds the original brick again. */
export function matchRemovalPoint(pt, bricks, snapIn = 0) {
  if (!pt || !bricks) return -1;
  const k = bricks.findIndex((b) => pointInPolygon(pt.x, pt.y, b.polygon));
  if (k >= 0 || !(snapIn > 0)) return k;
  let best = -1, bestD = snapIn * snapIn;
  bricks.forEach((b, i) => { const d = distSqToPolygon(pt, b.polygon); if (d <= bestD) { if (best < 0 || d < bestD) { best = i; bestD = d; } } });
  return best;
}
function distSqToPolygon(pt, poly) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const t = L > 0 ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / L)) : 0;
    const ex = a.x + t * dx - pt.x, ey = a.y + t * dy - pt.y;
    best = Math.min(best, ex * ex + ey * ey);
  }
  return best;
}

/** `bricks` (each { polygon }) split by the removal records of `kind`: { kept, removed, by } (lay order; `by[i]` = the record
 *  points that took out `removed[i]`). A point matches through matchRemovalPoint (`snapIn`: the element's joint width). No
 *  record of that kind: `kept` IS `bricks`, `removed` and `by` empty. */
export function splitRemoved(bricks, records, kind, snapIn = 0) {
  const mine = removalsOf(records, kind);
  if (!mine.length || !bricks || !bricks.length) return { kept: bricks, removed: [], by: [] };
  const out = new Map();
  for (const r of mine) for (const pt of r.points || []) {
    const k = matchRemovalPoint(pt, bricks, snapIn);
    if (k >= 0) { if (!out.has(k)) out.set(k, []); out.get(k).push({ x: pt.x, y: pt.y }); }
  }
  if (!out.size) return { kept: bricks, removed: [], by: [] };
  const idx = [...out.keys()].sort((a, b) => a - b);
  return { kept: bricks.filter((_, k) => !out.has(k)), removed: idx.map((k) => bricks[k]), by: idx.map((k) => out.get(k)) };
}

/** The point a removal stores for a brick tapped at `pt`: its centroid (the middle of the brick, so a re-lay that shifts
 *  the joints a little still finds a brick there), or `pt` itself when the centroid falls outside the piece. */
export function removalPoint(polygon, pt) {
  const c = polygonCentroid(polygon);
  const p = pointInPolygon(c.x, c.y, polygon) ? c : pt;
  return { x: Math.round(p.x * 10000) / 10000, y: Math.round(p.y * 10000) / 10000 };
}

/** A tap of the Remove tool. `hit` = { kind, polygon, removed, by }: a laid brick (removed false) gains a record; a removed
 *  spot (removed true: the polygon of a brick taken out; `by`: the record points that took it out, a joint point snapped to
 *  it included) loses every record point of its kind inside it or in `by` -- the brick comes back.
 *  `newId` makes the record ids. Returns the next records (the same array when nothing changed). */
export function toggleRemoval(records, pt, hit, newId) {
  const list = records || [];
  if (!hit || !hit.polygon || hit.polygon.length < 3 || !REMOVAL_KINDS.includes(hit.kind)) return list;
  if (!hit.removed) return [...list, { id: newId(), kind: hit.kind, pick: 'points', points: [removalPoint(hit.polygon, pt)] }];
  let changed = false;
  const out = [];
  for (const r of list) {
    if (!r || r.kind !== hit.kind) { out.push(r); continue; }
    const pts = (r.points || []).filter((q) => !pointInPolygon(q.x, q.y, hit.polygon) && !samePointIn(q, hit.by));
    if (pts.length === (r.points || []).length) { out.push(r); continue; }
    changed = true;
    if (pts.length) out.push({ ...r, points: pts });
  }
  return changed ? out : list;
}

/** The records whose points match no removed brick of their kind on this lay (`removedByKind[kind]` = the polygons of the
 *  bricks this lay took out; `matchedByKind[kind]` = the record points that took them out, so a joint point snapped to its
 *  nearest brick counts as matched): the layout changed under them (a pattern, a size, the element gone). Detection only --
 *  the caller shows them; nothing is dropped or moved. */
export function staleRemovals(records, removedByKind, matchedByKind = null) {
  return (records || []).filter((r) => {
    if (!r || !REMOVAL_KINDS.includes(r.kind)) return true;
    const polys = (removedByKind && removedByKind[r.kind]) || [];
    const matched = (matchedByKind && matchedByKind[r.kind]) || [];
    return !(r.points || []).some((q) => samePointIn(q, matched) || polys.some((poly) => pointInPolygon(q.x, q.y, poly)));
  });
}
/** `q` is one of `pts` (a stored point read back off a grout node: the same numbers, rounded to 4 places on the way). */
const SAME_POINT_IN = 5e-4;
function samePointIn(q, pts) {
  return !!pts && pts.some((p) => p && Math.abs(p.x - q.x) <= SAME_POINT_IN && Math.abs(p.y - q.y) <= SAME_POINT_IN);
}
