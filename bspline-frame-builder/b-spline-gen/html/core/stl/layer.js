/**
 * stl/layer.js -- STL-RELIEF (STL-RELIEF-DESIGN.md): the STL layer RECORD (P.stlLayers[i]), its declared defaults, and the stamp PASS it
 * becomes. Self-contained (Fred: no stack, the app's parameters are scattered): every STL setting lives in the record and reads none
 * of the other stamp / brick / photo keys. The pass joins the app at exactly one place: core/engine/rebuild.js _collectStampPasses.
 *
 * A saved record stores its OWN values; a field it lacks reads as the declared default (normaliseStlLayer never writes back to a
 * loaded board -- AGENTS.md rule 3).
 */
import { decimate, encodeMesh, decodeMesh, meshBounds, meshHealth } from './mesh.js';
import { prepareStlMesh, STL_STORED_DETAIL_DEFAULT, STL_NO_TRIANGLES_MESSAGE } from './import-pipeline.js';
import { renderDepth } from './raster.js';
import { cropFalloffOf, applyCropFalloff, placedFootprint } from './crop.js';
import { STAMP_PLACEMENTS } from '../stamp/placement.js';
import { strengthOf } from '../stamp/strength.js';
import { recordGroundOf } from '../stamp/pass-fields.js';
import { softenBody, softCoverage } from '../stamp/soften.js';

/** 'cover' (Fred 2026-12-27, "I want layers to follow terrain but not the other layer and features!"): where the Mesh covers,
 *  every feature below it stops showing, then it is added like 'add' (core/engine/apply-stamp-layers.js). */
export const STL_BLENDS = Object.freeze(['max', 'add', 'cover']);
/** 'withSurface' (slice 1): part of the heights like any stamp. 'afterBack' (built): the top only; the back is thickened from the
 *  heights without it (core/engine/rebuild.js buildHeights backBase -> build-thicken-data.js backFrom). The one table:
 *  core/stamp/placement.js (vector layers and bricks read it too). */
export const STL_PLACEMENTS = STAMP_PLACEMENTS;
/** Fred 2026-11-22, "On the terrain": 'follow' (the default = the stamp as it always was: each point of the STL sits on the terrain
 *  under it) or 'level' (ONE rigid object at the terrain height under its centre + Z: the terrain is filled or cut to it;
 *  core/engine/apply-stamp-layers.js, the one 'level' branch). */
export const STL_SURFACES = Object.freeze(['follow', 'level']);
/** Triangles a stored mesh is capped at when imported (a size WARNING shows past STL_WARN_TOTAL_TRIS; no hard stop). Its one
 *  home is core/stl/import-pipeline.js (the import worker reads it too). */
export { STL_STORED_DETAIL_DEFAULT, STL_NO_TRIANGLES_MESSAGE };
export const STL_WARN_TOTAL_TRIS = 150000;

/** The declared defaults. position x/y are inches from the board centre, z the Z offset (inches; negative sinks it into the surface). */
export const STL_LAYER_DEFAULTS = Object.freeze({
  v: 1,
  enabled: true,
  name: 'STL',
  position: Object.freeze({ x: 0, y: 0, z: 0 }),
  rotation: Object.freeze({ x: 0, y: 0, z: 0 }), // degrees
  scale: 1,        // uniform, on top of unitIn
  zScale: 1,       // the relief's height factor ("Depth")
  unitIn: 1,       // inches per mesh unit (fitted at import)
  compress: 0,     // 0 = linear; 1 = strongly compressed (bas-relief tone map)
  blend: 'max',
  raise: true,     // false = carve (the STL's shape as a hollow)
  softness: 0,     // inches of edge blur
  placement: 'withSurface',
  surface: 'follow', // absent = follow = the stamp as before 'level' existed
  storedDetail: STL_STORED_DETAIL_DEFAULT,
});

/** What a NEW Mesh is made with over the absent-field defaults (Fred 2026-12-27: a new layer of every type is on Cover; main/
 *  app-init.js MIGRATIONS 'mesh-new-cover' -- a saved Mesh keeps its stored blend, absent = 'max'). Read by createStlLayer. */
export const STL_NEW_FIELDS = Object.freeze({ blend: 'cover' });

/** A record with every absent field read as its declared default (a fresh object; the input is never touched). */
export function normaliseStlLayer(rec) {
  const d = STL_LAYER_DEFAULTS;
  const r = rec || {};
  return {
    ...d, ...r,
    position: { ...d.position, ...(r.position || {}) },
    rotation: { ...d.rotation, ...(r.rotation || {}) },
    blend: STL_BLENDS.includes(r.blend) ? r.blend : d.blend,
    placement: STL_PLACEMENTS.includes(r.placement) ? r.placement : d.placement,
    surface: STL_SURFACES.includes(r.surface) ? r.surface : d.surface,
  };
}

/** The bas-relief tone map on a 0..1 value: 0 = linear, towards 1 = the low parts lifted (the tall parts compressed). */
export function compressRelief(body, c) {
  if (!(c > 1e-6)) return body; // numerics, not a user clamp: below ~1e-16 a = 1 + 30c rounds to 1 and 0/0 is NaN; this tiny is linear anyway
  const a = 1 + 30 * Math.min(1, c);
  return Math.log(1 + (a - 1) * body) / Math.log(a);
}

let _idSeq = 0;
export const newStlId = () => `stl${Date.now().toString(36)}${(_idSeq++).toString(36)}`;

/** inches per mesh unit so the STL's longest horizontal side is half the board's shorter side (a first fit; the Scale slider adjusts). */
export function fitUnitIn(mesh, board) { return fitUnitInBounds(meshBounds(mesh.positions), board); }
/** fitUnitIn from the mesh's box already measured (the import worker measures it: core/stl/import-pipeline.js `bounds`). */
export function fitUnitInBounds({ min, max }, board) {
  const side = Math.max(max[0] - min[0], max[1] - min[1]) || 1;
  return (0.5 * Math.min(board.widthIn, board.heightIn)) / side;
}

/**
 * Build the record for an imported STL soup. The ORIGINAL welded mesh is returned too (kept in memory this session so
 * Stored detail can go up as well as down; only the stored copy is saved).
 * The mesh health is measured on the ORIGINAL here and kept in the record (`health`): the decimated copy's vertex
 * clustering makes open / non-manifold edges of its own, so measuring the stored copy would report holes the file has not.
 * A soup with no usable triangle (empty, or every triangle collapsed) throws STL_NO_TRIANGLES_MESSAGE (the panel shows it).
 * `mesh` (optional, STL-CROP): the welded mesh itself in place of `soup` (a cropped model, core/stl/crop.js cropMesh): it is the
 * original then; absent = indexMesh(soup), as before.
 * @returns {{ record: object, original: {positions, indices} }}
 */
export function createStlLayer({ soup, mesh = null, prepared = null, name, board, storedDetail = STL_STORED_DETAIL_DEFAULT }) {
  // MESH-WORKER: the heavy part (weld, reduce, health, encode) is core/stl/import-pipeline.js prepareStlMesh -- `prepared` = its
  // result already made (in the import worker, core/stl/import-client.js); absent = made here, inline, exactly as before
  const p = prepared || prepareStlMesh({ soup, mesh, storedDetail });
  const { original } = p;
  if (!(original.indices.length > 0)) throw new Error(STL_NO_TRIANGLES_MESSAGE);
  const record = {
    ...normaliseStlLayer({}),
    ...STL_NEW_FIELDS,
    id: newStlId(),
    name: name || 'Mesh',
    unitIn: p.bounds ? fitUnitInBounds(p.bounds, board) : fitUnitIn(original, board),
    storedDetail: p.storedDetail,
    origTris: p.origTris,
    storedTris: p.storedTris,
    health: p.health,
    mesh: p.stored,
  };
  return { record, original };
}

/** Re-store the layer's mesh at a new detail from `source` (the in-memory original, or the stored copy: lower only).
 *  The record's `health` (measured on the original at import) is kept as it is. */
export function restoreAtDetail(record, source, storedDetail) {
  const stored = decimate(source, storedDetail);
  return { ...record, storedDetail, storedTris: stored.indices.length / 3, mesh: encodeMesh(stored) };
}

/** The mesh report: the one measured on the original at import (record.health), else measured on the stored copy. */
export const stlHealth = (record) => record.health ?? meshHealth(decodeMesh(record.mesh));

/** Total stored triangles over the project's STLs (the panel's size warning reads this). */
export const totalStoredTris = (layers) => (layers || []).reduce((n, l) => n + (l?.storedTris || l?.mesh?.nt || 0), 0);

// ── the pass ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Three LRU caches (a get moves the entry to the newest end; the oldest is dropped past the cap):
//   mesh   mesh.h -> the decoded mesh
//   raster (mesh, unit, scale, zScale, position x/y, rotation, grid, mirror) -> renderDepth's { height, covered, hMax }
//   body   raster key + compress + softness -> the FINAL { body, covered, hMax } a pass carries (the softness blur is the
//          costly step: ~1e9 multiply-adds on a 1000 x 1000 grid at 2 in)
// position.z, raise, blend and surface are applied at pass time / in applyStampLayers, so they never rebuild a raster or a body.
export const STL_CACHE_CAPS = Object.freeze({ mesh: 8, raster: 16, body: 16 });
const _meshCache = new Map();
const _rasterCache = new Map();
const _bodyCache = new Map();
function lruGet(map, key) {
  const v = map.get(key);
  if (v !== undefined) { map.delete(key); map.set(key, v); }
  return v;
}
function lruSet(map, key, v, cap) {
  map.set(key, v);
  while (map.size > cap) map.delete(map.keys().next().value);
  return v;
}
function decoded(rec) {
  const key = rec.mesh.h || `${rec.mesh.nv}:${rec.mesh.nt}`;
  return lruGet(_meshCache, key) || lruSet(_meshCache, key, decodeMesh(rec.mesh), STL_CACHE_CAPS.mesh);
}
const rasterKey = (rec, g) => JSON.stringify([rec.mesh.h || rec.mesh.nt, rec.unitIn, rec.scale, rec.zScale, rec.position.x, rec.position.y, rec.rotation, g.nx, g.nz, g.widthIn, g.heightIn,
  ...(rec.mirror ? [rec.mirror] : [])]); // MESH-SANDBOX: a mirrored record (absent: the key as before)

/** The pass's final body (0..1), its coverage and the relief height, from the caches when the inputs are the same. */
function passBody(rec, grid) {
  const { nx, nz } = grid;
  const rKey = rasterKey(rec, grid);
  // the crop-edge falloff (core/stl/crop.js): null when absent / width 0 / no edge -- then the key and the body are as before
  const fo = cropFalloffOf(rec.cropFalloff);
  const bKey = JSON.stringify(fo ? [rKey, rec.compress, rec.softness, fo] : [rKey, rec.compress, rec.softness]);
  const hit = lruGet(_bodyCache, bKey);
  if (hit) { lruGet(_rasterCache, rKey); return hit; } // the body's raster is "used" too: the two caches age together
  const r = lruGet(_rasterCache, rKey) || lruSet(_rasterCache, rKey, renderDepth(decoded(rec), rec, grid), STL_CACHE_CAPS.raster);
  const n = nx * nz;
  let body = new Float32Array(n);
  let covered = r.covered;
  if (r.hMax > 1e-9) for (let k = 0; k < n; k++) body[k] = r.covered[k] ? r.height[k] / r.hMax : 0;
  if (rec.compress > 0) for (let k = 0; k < n; k++) if (covered[k]) body[k] = compressRelief(body[k], rec.compress);
  if (fo) applyCropFalloff(body, covered, r.height, placedFootprint(decoded(rec), rec), fo, grid);
  const hard = covered;
  ({ body, covered } = softenBody(body, covered, rec.softness, grid)); // the one footprint softening (core/stamp/soften.js)
  const entry = { body, covered, hMax: r.hMax };
  // Cover with soft edges: the softened footprint's coverage 0..1, made once on demand (core/stamp/soften.js softCoverage)
  if (rec.softness > 0) entry.coverage = () => (entry._coverage || (entry._coverage = softCoverage(hard, rec.softness, grid)));
  return lruSet(_bodyCache, bKey, entry, STL_CACHE_CAPS.body);
}

/**
 * One STL record as a stamp pass (core/engine/apply-stamp-layers.js), or null when it contributes nothing.
 * `carve` carries Raised / Carved on its own: a flat mesh has hMax 0, so the sign of `depth` (-0) cannot say it.
 * The mask arrays are SHARED with the cache (applyStampLayers only reads them): never write into them.
 */
export function stlPass(rawRec, grid) {
  const rec = normaliseStlLayer(rawRec);
  if (rec.enabled === false || !rec.mesh) return null;
  const entry = passBody(rec, grid);
  const { body, covered, hMax } = entry;
  const cover = rec.blend === 'cover';
  const coverage = cover && entry.coverage ? entry.coverage() : null;
  return {
    id: `stl:${rec.id}`,
    kind: 'stl',
    name: rec.name,
    enabled: true,
    svg: '1', // applyStampLayers' guard wants a non-empty marker; the mask is already built
    mask: { body, fillet: null, isStamped: covered, ...(coverage ? { coverage } : {}) },
    depth: (rec.raise ? 1 : -1) * hMax,
    carve: !rec.raise,
    blend: rec.blend,
    ...(cover ? { cover: true } : {}), // COVER: core/engine/apply-stamp-layers.js
    placement: rec.placement, // 'afterBack': stamped on the top only (core/engine/rebuild.js buildHeights backBase)
    ...strengthOf(rec.strength), // the record's Strength (core/stamp/strength.js; absent = 100 %: no key)
    surface: rec.surface,     // 'level': one rigid object at the terrain under `pivot` (core/engine/apply-stamp-layers.js)
    // the record's position in FRACTIONAL grid coordinates of this build's grid (column i at x = -W/2 + i*dx, row j at
    // y = -H/2 + j*dy: a LARGER row = up, buildHeightField's frame)
    ...(rec.surface === 'level' ? { pivot: [
      (rec.position.x + grid.widthIn / 2) / (grid.widthIn / (grid.nx - 1)),
      (rec.position.y + grid.heightIn / 2) / (grid.heightIn / (grid.nz - 1)),
    ] } : {}),
    zOffset: rec.position.z,
    profile: 'flat',
    ...recordGroundOf(rec.suppression), // "Ground under it" (core/stamp/pass-fields.js): absent = 0, as before
    edgeFilletRadius: 0,
    filletPower: 1,
  };
}

// ── errors ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// The one STL error map: record id -> message. stlPasses clears and refills it at each call (a layer that cannot be read is
// skipped, never breaks the board's build); updateStlGhosts (core/stl/ghost.js) adds its own failures. The panel reads it.
const _errors = new Map();
/** The id a record's error is filed under (its own id; `#<list index>` for a record without one). */
export const stlErrorId = (rec, i) => (rec && rec.id != null ? String(rec.id) : `#${i}`);
export function recordStlError(id, err) { _errors.set(String(id), String((err && err.message) || err)); }
/** { recordId: message } for every STL layer the last build (and the ghosts since) could not use. A fresh plain object. */
export function getStlErrors() { return Object.fromEntries(_errors); }

/** Every enabled STL record as a pass, in list order (the grid is the build's own). [] when there are none.
 *  A record that throws (a bad stored mesh) is skipped and its message recorded (getStlErrors). */
export function stlPasses(layers, grid) {
  _errors.clear();
  if (!Array.isArray(layers) || !layers.length) return [];
  const out = [];
  layers.forEach((l, i) => {
    try {
      const p = stlPass(l, grid);
      if (p) out.push(p);
    } catch (e) { recordStlError(stlErrorId(l, i), e); }
  });
  return out;
}

export function _resetStlCachesForTests() { _meshCache.clear(); _rasterCache.clear(); _bodyCache.clear(); _errors.clear(); }
