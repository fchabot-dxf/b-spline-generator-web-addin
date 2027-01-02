/**
 * main/stl-panel.js -- STL-RELIEF (STL-RELIEF-DESIGN.md): Surface > STL stamp. Load an STL, place it (X / Y / Z, size, rotation) on
 * the surface and stamp it into the B-spline; several STLs per board. The panel is RENDERED from one declared table, STL_CONTROLS
 * (a new setting is one entry, never a new binding); every setting lives in its own record, P.stlLayers[i] (core/stl/layer.js
 * STL_LAYER_DEFAULTS), and reads none of the other stamp / brick / photo keys.
 *
 * Nothing here rewrites a loaded board: a control writes only when the user moves it (AGENTS.md rule 3); a record's absent field
 * reads as its declared default (normaliseStlLayer). COPY-ON-WRITE: P.stlLayers starts as the SAME array as DEFAULT.stlLayers and
 * a history snapshot restores keys by reference, so a write NEVER mutates the list or a record: it builds a new array holding a
 * new record (nested position / rotation copied) and assigns it to P.stlLayers. The STL file itself is STORED in the project (a compact, capped copy:
 * "Stored detail"); the FULL original stays in memory this session and on this device (MESH-SANDBOX, core/blob-store.js
 * putOriginal) so the detail can go up as well as down and Edit base model (main/stl-sandbox.js) can bring any cut part back.
 */
import { P, scheduleSessionSave, lastResult } from '../core/state.js';
import { scheduleUndoSnapshot } from '../core/history.js';
import { showToast } from '../core/toast.js';
import { setSectionReadOnly } from '../core/ui-utils.js';
import { withLoadingStage, updateLoadingStage } from '../core/loading-signal.js';
import { parseStl } from '../core/stl/parse.js';
import { decodeMesh, indexMesh, meshHash, decimate, encodeMesh } from '../core/stl/mesh.js';
import { putOriginal, getOriginal, canKeepOriginals } from '../core/blob-store.js'; // MESH-SANDBOX: the device store of originals
import { soupFromGlbBuffer } from '../core/stl/gltf.js';
import { prepareStlMesh, meshImportStepLabel } from '../core/stl/import-pipeline.js';
import { prepareStlMeshAsync } from '../core/stl/import-client.js'; // MESH-WORKER: the heavy part in a Web Worker
import { SMITHSONIAN_SOURCE } from '../core/stl/smithsonian.js';
import { STL_LIBRARIES, opsOf, downloadLibrarySoup, libraryOfRecordSource, mbNumber, traitsOf } from '../core/stl/libraries.js';
import { openStlLibrarySheet } from './stl-library-sheet.js';
import {
  createStlLayer, restoreAtDetail, normaliseStlLayer, stlHealth, totalStoredTris, getStlErrors, STL_WARN_TOTAL_TRIS,
} from '../core/stl/layer.js';
import { ghostState, STL_GHOST_COLOURS } from '../core/stl/ghost.js';
import { stlPass } from '../core/stl/layer.js';
import { solveStlDepth, getStlStockReport, getStlUnder, stlStockMessage } from '../core/stl/stock.js';
import { layFlatFrame, wrapDeg } from '../core/stl/orient.js';
import { resolveGrid } from '../core/terrain.js';
import { meshBounds, meshHealth } from '../core/stl/mesh.js';
import { rotationMatrix, mirrorSigns } from '../core/stl/raster.js';
import { cropMesh, isFullCropBox, normaliseCropBox, cropBoxIn, cropBoxOf, STL_CROP_EDGES, STL_CROP_FALLOFF_DEFAULTS } from '../core/stl/crop.js';
import { pushRecent, recentEntryOf, noteLocalModel, forgetLocalModel, LOCAL_LIBRARY, _resetLocalModelsForTests } from '../core/stl/recent.js';
import { BRUSH_FALLOFFS } from '../core/falloff.js';
import { openLoopsNote } from './stl-crop-controls.js';
import { uiIconSvg } from '../core/icons.js';
import { attachControlHelp } from './control-help.js';
import { typedLayerName } from '../editor/layers.js'; // a nameless new Mesh is 'Mesh 1', 'Mesh 2' ...
import { notoEmojify } from '../core/noto-emoji.js';
import { TIER_ATTR } from './easy-mode.js'; // the declared Easy / Full tier of a row (STL_GROUPS / STL_CONTROLS / STL_ACTIONS `tier`)

/** A row's builder-declared tier, as the attribute the one tier mechanism reads (main/easy-mode.js builderTier). */
const tierAttr = (row) => (row && row.tier ? { [TIER_ATTR]: row.tier } : {});
const FULL = Object.freeze({ [TIER_ATTR]: 'full' }); // a part with no table row of its own that is Full-only (Base on surface, Centre, Reset rotation, the ghost box)

/** The controls' groups, in order: each one FOLDS inside the open STL's card (the app's .panel-sub collapse); `open` = its
 *  default (the user's last fold is remembered per viewer, never in P). 'detail' holds no STL_CONTROLS entry: the Stored detail
 *  slider / box, the stored-size, source and mesh-health notes and Re-import (renderDetailGroup). */
export const STL_GROUPS = Object.freeze([
  Object.freeze({ id: 'place', tier: 'easy', label: 'Place', note: 'inches from the board centre; +Y is up the screen', open: true }),
  Object.freeze({ id: 'size', tier: 'easy', label: 'Size', open: true }),
  Object.freeze({ id: 'rotate', tier: 'full', label: 'Rotate', note: 'degrees; tilt and Lay flat: Edit base model', open: true }),
  Object.freeze({ id: 'stamp', tier: 'full', label: 'Stamp', open: false }),
  Object.freeze({ id: 'detail', tier: 'full', label: 'Detail', note: 'stored in the project', open: false }),
  // STL-CROP (Fred 2026-11-22): the crop-edge Falloff controls (a live stamp setting). MESH-SANDBOX (2026-12-27): the crop BOX
  // moved into Edit base model (main/stl-sandbox.js, move, don't duplicate); this group says so (renderCropGroup)
  Object.freeze({ id: 'crop', tier: 'full', label: 'Crop edges', note: 'fade the edges; crop in Edit base model', open: false }),
]);
/** The board-wide block's heading in a Mesh card (#stlGlobal: what reaches every Mesh, not the open one; coordinator for Fred
 *  2026-12-28: the shared block first, plain and neutral, with its grey note; the Mesh's own settings below, tinted). */
export const STL_GLOBAL_HEAD = Object.freeze({ title: 'All Meshes', note: 'applies to every Mesh' });
/** Where the folds are remembered (a per-viewer convenience, like the sidebar's open sections; UI state, never P). */
export const STL_GROUP_OPEN_KEY = 'bspline.stl.groupOpen';
let _groupOpen = null; // group id -> open
const groupIsOpen = (g) => {
  if (!_groupOpen) {
    try { _groupOpen = JSON.parse(localStorage.getItem(STL_GROUP_OPEN_KEY) || '{}') || {}; } catch (_) { _groupOpen = {}; }
  }
  return typeof _groupOpen[g.id] === 'boolean' ? _groupOpen[g.id] : g.open === true;
};
function setGroupOpen(g, open) {
  groupIsOpen(g);
  _groupOpen[g.id] = open;
  try { localStorage.setItem(STL_GROUP_OPEN_KEY, JSON.stringify(_groupOpen)); } catch (_) { /* storage unavailable: kept this session only */ }
}

/**
 * Every setting of the ACTIVE STL, once. kind: 'slider' (a range + number pair) or 'choice' (a segmented pair of buttons).
 * `path` is where it lives in the record. `range(P)` is only the slider's travel (X / Y reach the board edge): it is NOT a rule, a typed
 * value outside it is stored as typed (owner: floating Z allowed, no clamp).
 */
export const STL_CONTROLS = Object.freeze([
  { id: 'posX', tier: 'easy', group: 'place', kind: 'slider', path: ['position', 'x'], label: 'X', step: 0.05, range: (p) => [-p.widthIn, p.widthIn] },
  { id: 'posY', tier: 'easy', group: 'place', kind: 'slider', path: ['position', 'y'], label: 'Y', step: 0.05, range: (p) => [-p.heightIn, p.heightIn] },
  { id: 'posZ', tier: 'full', group: 'place', kind: 'slider', path: ['position', 'z'], label: 'Z (height above the surface)', step: 0.01, range: () => [-3, 3],
    note: 'below 0 it sinks into the surface; above 0 it floats',
    help: 'Lifts the Mesh this far off the surface under it (Level: under its centre); below 0 it sinks in.' },
  { id: 'surface', tier: 'full', group: 'place', kind: 'choice', path: ['surface'], label: 'On the terrain',
    options: [['follow', 'Follow the terrain', 'Each point of the Mesh sits on the terrain under it (bends over hills)'], ['level', 'Level', 'One rigid object at the terrain height under its centre (+ Z): the terrain is filled or cut to it']] },
  { id: 'scale', tier: 'easy', group: 'size', kind: 'slider', path: ['scale'], label: 'Size', step: 0.01, range: () => [0.05, 4] },
  { id: 'zScale', tier: 'easy', group: 'size', kind: 'slider', path: ['zScale'], label: 'Depth (relief height)', step: 0.01, range: () => [0.05, 4],
    help: 'Multiplies the Mesh\'s own height: 1 = its true height, 2 = twice. A factor, not inches.' },
  // MESH-SANDBOX: tilt (X / Y) is edited in Edit base model (its Turn and Lay flat, main/stl-sandbox.js): `host: 'sandbox'` = declared
  // here (setStlField writes it, a saved board reads it) but not a card row
  { id: 'rotX', tier: 'full', host: 'sandbox', group: 'rotate', kind: 'slider', path: ['rotation', 'x'], label: 'Around X', step: 1, range: () => [-180, 180] },
  { id: 'rotY', tier: 'full', host: 'sandbox', group: 'rotate', kind: 'slider', path: ['rotation', 'y'], label: 'Around Y', step: 1, range: () => [-180, 180] },
  { id: 'rotZ', tier: 'full', group: 'rotate', kind: 'slider', path: ['rotation', 'z'], label: 'Around Z (turn)', step: 1, range: () => [-180, 180] },
  // Cover (Fred 2026-12-27): a NEW Mesh's (core/stl/layer.js STL_NEW_FIELDS); a saved one keeps its own, absent = Max. The open
  // card shows it as its "Over features below" row (main/layer-stack.js FEATURE_CARD_ROWS 'over' supersedes this one)
  { id: 'blend', tier: 'full', group: 'stamp', kind: 'choice', path: ['blend'], label: 'Over features below',
    options: [['cover', 'Cover', 'Hides the features under it where it covers; still follows the terrain'],
      ['max', 'Max', 'Only the part above the surface shows; nothing is dug'], ['add', 'Add', 'Its height is added to the surface everywhere it covers']] },
  { id: 'raise', tier: 'full', // (the card's Relief row is the same field, Easy: main/layer-stack.js FEATURE_CARD_ROWS 'relief'; this one is hidden under it)
    group: 'stamp', kind: 'choice', path: ['raise'], label: 'Relief',
    options: [[true, 'Raised', 'The Mesh stands out of the surface'], [false, 'Carved', 'The Mesh is cut into the surface as a hollow']] },
  { id: 'placement', tier: 'full', group: 'stamp', kind: 'choice', path: ['placement'], label: 'Thicken',
    options: [['withSurface', 'Before thicken', 'The back follows the Mesh: thicken offsets the surface with the Mesh in it'], ['afterBack', 'After thicken', 'Top only: the back stays as it is without this Mesh']] },
  { id: 'compress', tier: 'full', group: 'stamp', kind: 'slider', path: ['compress'], label: 'Compress (bas-relief)', step: 0.05, range: () => [0, 1],
    note: '0 = true heights; more lifts the low parts and flattens the tall ones' },
  { id: 'softness', tier: 'full', group: 'stamp', kind: 'slider', path: ['softness'], label: 'Edge softness (in)', step: 0.05, range: () => [0, 2],
    help: 'Rolls the Mesh\'s edges off over about this many inches across its outline (0 = sharp edges).' },
  // the crop-edge FALLOFF (Fred 2026-11-22): a live stamp setting, record.cropFalloff (core/stl/crop.js; absent = off). `dflt` =
  // what an absent field shows (STL_CROP_FALLOFF_DEFAULTS). The profiles are the height brush's own (core/falloff.js);
  // 'custom' waits for the shared curve widget (the height panel's is not exported yet).
  { id: 'cropFalloffWidth', tier: 'full', group: 'crop', kind: 'slider', path: ['cropFalloff', 'widthIn'], label: 'Falloff width (in)', step: 0.05, range: () => [0, 3],
    dflt: STL_CROP_FALLOFF_DEFAULTS.widthIn, note: '0 = off. The stamp fades in over this distance from the edges ticked below.' },
  { id: 'cropFalloffProfile', tier: 'full', group: 'crop', kind: 'choice', path: ['cropFalloff', 'profile'], label: 'Falloff profile', dflt: STL_CROP_FALLOFF_DEFAULTS.profile,
    options: Object.entries(BRUSH_FALLOFFS).filter(([, f]) => !f.custom).map(([k, f]) => [k, f.label, f.title]) },
]);
/** The falloff's five edge boxes, one per core/stl/crop.js STL_CROP_EDGES entry (rendered under the Falloff controls; each
 *  writes record.cropFalloff.edges[key] through setStlCropEdge, absent = on). */
export const STL_CROP_EDGE_BOXES = Object.freeze(STL_CROP_EDGES.map(([key, label]) => Object.freeze({
  key, label, id: `stl_cropEdge${key[0].toUpperCase()}${key.slice(1)}`, path: ['cropFalloff', 'edges', key], dflt: STL_CROP_FALLOFF_DEFAULTS.edges[key],
})));
/** What a control shows for record `n`: its value, or the declared `dflt` when the record has none (a nested field such as
 *  cropFalloff absent). Never written back. */
const controlValue = (n, c) => { const v = getPath(n, c.path); return v === undefined ? c.dflt : v; };

/**
 * The panel's ACTION buttons on the active STL (Fred 2026-11-22), declared once: rendered in their `group` (in a row right after
 * the control `after` names, else after the group's controls) and bound by one loop. Each press is ONE copy-on-write write and
 * ONE undo step; nothing runs at insert except the Fit when P.stlFitOnInsert is on.
 */
export const STL_ACTIONS = Object.freeze([
  // MESH-SANDBOX (2026-12-27): the door to Edit base model (main/stl-sandbox.js), at the head of the card (group 'head'); Lay flat
  // and the quick turns moved INTO it (owner: move, don't duplicate) -- the row menu has the same door (main/layer-stack.js
  // EDITOR_ROW_MENU 'editBase')
  Object.freeze({ id: 'stlEditBase', tier: 'easy', group: 'head', text: 'Edit base model…', icon: 'row-edit-base', title: 'The Mesh alone in its original shape: crop it from any side, lay it flat, turn or mirror it', run: () => openBaseEditor() }),
  Object.freeze({ id: 'stlFit', tier: 'easy', group: 'size', text: '⇕ Fit to carve depth', title: 'Set the Depth so this Mesh just fits the stock (Board > Carve Depth): Raised peaks at the top, Carved reaches the bottom', run: () => fitStlToCarveDepth() }),
]);
/** Open Edit base model on the active Mesh (lazy: the sandbox module and its 3D view load on first use). */
export async function openBaseEditor(id = activeStlLayer()?.id) {
  if (!find(id) || isStlLocked()) return null; // the job timeline's lock (the card's own door is disabled by it too): the row menu's door the same
  return (await import('./stl-sandbox.js')).openStlSandbox(id);
}

// ── state (UI only; the data is P.stlLayers) ────────────────────────────────────────────────────────────────────────
let _active = null;                 // the active record's id
let _open = null;                   // the id of the OPEN card (one at a time; the open card holds the settings); null = all closed
const _originals = new Map();       // record id -> the FULL welded original, uncut (MESH-SANDBOX: never replaced by a crop; kept on the
                                    // device too, core/blob-store.js putOriginal; the kept part is derived: keptOf)
let _hooks = { onChange: () => {}, refreshGhosts: () => {} };

const list = () => (Array.isArray(P.stlLayers) ? P.stlLayers : []);
const find = (id) => list().find((l) => l && l.id === id) || null;
export function activeStlLayer() { return find(_active) || list()[0] || null; }
const byId = (id) => document.getElementById(id);
const getPath = (obj, path) => path.reduce((o, k) => (o == null ? o : o[k]), obj);
/** A NEW record with `path` set to `v` (every object on the way is copied; `rec` is never touched). */
function withPath(rec, path, v) {
  const [k, ...rest] = path;
  if (!rest.length) return { ...rec, [k]: v };
  const inner = rec[k] != null && typeof rec[k] === 'object' ? rec[k] : {};
  return { ...rec, [k]: withPath(inner, rest, v) };
}
/** Copy-on-write: replace the record `id` by `change(record)` (a NEW record) in a NEW list. */
function updateRecord(id, change) {
  P.stlLayers = list().map((r) => (r && r.id === id ? change(r) : r));
}

/** The layer stack (main/layer-stack.js) re-reads the records after any STL write: a card's name, its Thicken side. */
export const LAYER_STACK_STALE = 'layerStackStale';
function commit(what) {
  scheduleSessionSave();
  scheduleUndoSnapshot(`stl:${what}`, 'Mesh');
  _hooks.onChange();
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(LAYER_STACK_STALE));
}

/** Write one control's value into the ACTIVE record (the user moved it) -- or into record `id` (the layer stack writes a
 *  card's Thicken side when it crosses the line: the same write as the card's own Thicken choice). */
export function setStlField(controlId, value, id = null) {
  const c = STL_CONTROLS.find((x) => x.id === controlId);
  const rec = id != null ? find(id) : activeStlLayer();
  if (!c || !rec) return false;
  let v = value;
  if (c.kind === 'slider') { v = parseFloat(value); if (!Number.isFinite(v)) return false; }
  if (c.kind === 'choice') v = c.options.find(([k]) => String(k) === String(value))?.[0];
  if (v === undefined) return false;
  updateRecord(rec.id, (r) => withPath(r, c.path, v));
  commit(c.id);
  return true;
}

/** An optional stamp field of record `id` with no STL_CONTROLS entry (the layer stack's card rows, main/layer-stack.js
 *  FEATURE_CARD_ROWS, e.g. `strength`): `value` undefined REMOVES the field (absent = its default, the record as before). One
 *  copy-on-write write, one commit (one undo step, one rebuild). */
export function setStlStampField(id, field, value) {
  if (!find(id)) return false;
  updateRecord(id, (r) => { const n = { ...r }; if (value === undefined) delete n[field]; else n[field] = value; return n; });
  commit(field);
  return true;
}

/** One falloff edge box (STL_CROP_EDGE_BOXES) of the ACTIVE record: on / off, one copy-on-write write + one undo step. */
export function setStlCropEdge(key, on) {
  const box = STL_CROP_EDGE_BOXES.find((b) => b.key === key);
  const rec = activeStlLayer();
  if (!box || !rec) return false;
  updateRecord(rec.id, (r) => withPath(r, box.path, !!on));
  commit(`cropEdge:${key}`);
  return true;
}

/**
 * The 3D placement gizmo's release (core/preview/stl-gizmo.js): write the dragged position / turn of layer `id` in ONE
 * copy-on-write write and ONE commit (one undo step, one rebuild), then re-sync the panel. `t` = { x?, y?, z?, rotZ? }, absolute
 * values; a key that is not a finite number is left out (as setStlField writes nothing for a non-number). Nothing to write or
 * no such layer: false, nothing happens. No clamp (owner: floating Z allowed; X / Y may go past the board).
 */
export function applyStlTransform(id, t = {}) {
  const rec = find(id);
  if (!rec || !t) return false;
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const pos = {};
  for (const k of ['x', 'y', 'z']) if (num(t[k])) pos[k] = t[k];
  const hasPos = Object.keys(pos).length > 0, hasRot = num(t.rotZ);
  if (!hasPos && !hasRot) return false;
  updateRecord(id, (r) => ({
    ...r,
    ...(hasPos ? { position: { ...(r.position || {}), ...pos } } : {}),
    ...(hasRot ? { rotation: { ...(r.rotation || {}), z: t.rotZ } } : {}),
  }));
  commit('gizmo');
  syncStlPanel();
  return true;
}

/** A press on another STL's ghost in the 3D view makes it the active layer: UI state only (P is not written), the panel re-synced. */
export function pickStlLayer(id) {
  if (!find(id)) return false;
  _active = id;
  _open = id;
  syncStlPanel();
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('stlCardOpened', { detail: { id } })); // the stack closes its other card
  const c = typeof document !== 'undefined' ? [...document.querySelectorAll('[data-stl-card]')].find((x) => x.getAttribute('data-stl-card') === String(id)) : null;
  if (c && typeof c.scrollIntoView === 'function') c.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return true;
}

// ── actions ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const board = () => ({ widthIn: P.widthIn, heightIn: P.heightIn });
const status = (text, isError = false) => {
  const s = byId('stlStatus');
  if (!s) return;
  s.textContent = text || '';
  s.hidden = !text;
  s.classList.toggle('stl-error', !!isError);
};
const fileBase = (name) => String(name || '').replace(/\.[^.]+$/, '').slice(0, 40);

/** The STL list gained or lost a layer: the job-timeline strip declares this event (the 'stl' step exists only with a layer). */
const announceStlLayersChanged = () => { if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('stlLayersChanged')); };

/** A project load replaced the board (main/snapshot-manager.js applySnapshot): an STL file still being read must not join it. */
let _projectEpoch = 0;
export function noteStlProjectReplaced() { _projectEpoch++; }

/**
 * THE import path (an STL file, a GLB file, a library model all end here): a triangle soup (core/stl/parse.js parseStl's `.soup`
 * shape) becomes a new layer, placed at the board centre, fitted to half the board. `name` is shown as given (file callers pass
 * fileBase(file name)). `extra.source` ({ provider, modelUrl | id, title, uri }: where a library model came from) is stored on the
 * record when given; a record without it has no `source` key at all. `extra.orient` = the library's orientation rule at insert:
 * 'layFlat' (SMK: its STLs stand Z-up) sets the Lay flat rotation in this same write / undo step; anything else, nothing.
 */
export function addStlFromSoup(soup, name, extra = {}) {
  // STL-CROP: `extra.crop` = a box (fractions of the model's own box, core/stl/crop.js): the model is CUT to it before it is
  // stored, so the Stored detail is spent on the kept part; the record remembers the box (crop: informational, and the
  // Stored-detail re-download cuts the downloaded model the same way). No crop / the full box: exactly as before.
  return addStlPrepared(prepareStlMesh({ soup, crop: (extra && extra.crop) || null }), name, extra);
}

/** addStlFromSoup's second half: `prepared` = core/stl/import-pipeline.js prepareStlMesh's result (made inline, or in the
 *  import worker by the async callers: importFile, addStlFromLibrary), made with the same `extra.crop`. */
function addStlPrepared(prepared, name, extra = {}) {
  const cut = prepared.crop; // { full, fullBounds, capped, openLoops } when the model was cut
  const { record: made, original } = createStlLayer({ prepared, name: name || typedLayerName(list(), 'Mesh'), board: board() });
  let record = extra && extra.source ? { ...made, source: { ...extra.source } } : made;
  if (cut) record = { ...record, crop: { box: normaliseCropBox(extra.crop), bounds: cut.fullBounds, capped: cut.capped, openLoops: cut.openLoops } };
  // a cropped model is laid flat by the WHOLE model's shape (the pose it has uncropped), not by the kept part's
  if (extra && extra.orient === 'layFlat') record = { ...record, rotation: layFlatRotationOf(record, cut ? cut.full : undefined) };
  // Fred 2026-11-22: fitting at insert is an OPTION (P.stlFitOnInsert, default off) -- fitted once, in this same write / undo
  // step, on the surface already built (the clean terrain an STL is stamped on does not depend on the STL); none built yet:
  // after the next build (onStlStockChanged)
  const fit = P.stlFitOnInsert === true ? stlFitFor(record) : null;
  if (fit && fit.zScale !== undefined) record = { ...record, zScale: fit.zScale };
  else if (fit && fit.reason === 'notBuilt') _fitAfterBuild.add(record.id);
  // MESH-SANDBOX: the FULL original (uncut) is kept -- in memory and on this device under its content key, which the record
  // holds (`original`: { h, nt }, never the mesh) so Edit base model can bring back any cut part later
  const full = cut ? cut.full : original;
  record = { ...record, original: { h: meshHash(full), nt: full.indices.length / 3 } };
  P.stlLayers = [...list(), record];
  _originals.set(record.id, full);
  putOriginal(record.original.h, full);
  if (!record.source) noteLocalModel(record.id, record.name, original); // an own file: in the sheet's Recent while in memory
  _active = record.id;
  _open = record.id; // a new STL opens its card
  commit('add');
  syncStlPanel();
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('stlCardOpened', { detail: { id: record.id } })); // the sidebar list selects its row (its card under the list)
  announceStlLayersChanged();
  return record;
}

/** Add an STL (an ArrayBuffer of its bytes) as a new layer. */
export function addStlFromBuffer(buf, name) {
  return addStlFromSoup(parseStl(buf).soup, fileBase(name));
}

/** A GLB file starts with the 4 bytes 'glTF'. */
const isGlb = (buf) => {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return u8.byteLength >= 4 && u8[0] === 0x67 && u8[1] === 0x6c && u8[2] === 0x54 && u8[3] === 0x46;
};

/** The loading card names the import step running (core/stl/import-pipeline.js MESH_IMPORT_STEPS). */
const showImportStep = (step) => updateLoadingStage('stl', { step: meshImportStepLabel(step) });
/** A file's bytes -> the prepared mesh (core/stl/import-pipeline.js prepareStlMesh) made in the import worker: a GLB through the
 *  glTF loader first (here: it needs the page), anything else parsed as an STL in the worker. `buf` is handed over (not read after). */
async function preparedFromBuffer(buf, opts = {}) {
  const input = isGlb(buf) ? { soup: await soupFromGlbBuffer(buf) } : { buf };
  return prepareStlMeshAsync({ ...input, ...opts }, { onStep: showImportStep });
}

/** Download a library model as ONE soup (core/stl/libraries.js downloadLibrarySoup): the Smithsonian's every part of its Voyager
 *  scene, upright (no scene: every Low part, or `ref.uri` alone); SMK's STL as stored. `opts.onProgress(bytes, total)` while it streams. */
async function downloadModelSoup(lib, ref, opts = {}) {
  return downloadLibrarySoup(lib, ref, (...a) => globalThis.fetch(...a), opts);
}
/** The panel status line while a model downloads: 'Downloading <name>: 4.2 of 15 MB...'. */
const downloadProgress = (name) => (got, total) => status(`Downloading ${name || 'the model'}: ${mbNumber(got)}${total ? ` of ${mbNumber(total)}` : ''} MB…`);

/** Replace the mesh of layer `id` (default: the active one) from a file (more detail after a reload): its place / size / settings are kept. */
export function reimportStlBuffer(buf, name, id = activeStlLayer()?.id) {
  if (!find(id)) { status('That Mesh is gone, nothing was replaced.', true); return null; }
  return reimportStlPrepared(prepareStlMesh({ soup: parseStl(buf).soup, storedDetail: normaliseStlLayer(find(id)).storedDetail }), id);
}

/** Replace layer `id`'s mesh by `prepared` (prepareStlMesh at the layer's own Stored detail). */
function reimportStlPrepared(prepared, id) {
  const rec = find(id);
  if (!rec) { status('That Mesh is gone, nothing was replaced.', true); return null; }
  const fresh = createStlLayer({ prepared, name: rec.name, board: board() });
  const { mesh, origTris, storedTris, health } = fresh.record;
  const original = { h: meshHash(fresh.original), nt: fresh.original.indices.length / 3 }; // MESH-SANDBOX: the new original's key
  updateRecord(rec.id, (r) => { const n = { ...r, mesh, origTris, storedTris, health, original }; delete n.crop; return n; }); // the file as a whole: no crop
  _originals.set(rec.id, fresh.original);
  putOriginal(original.h, fresh.original);
  if (!rec.source) noteLocalModel(rec.id, rec.name, fresh.original);
  commit('reimport');
  syncStlPanel();
  return find(rec.id);
}

export function removeStlLayer(id) {
  if (!find(id)) return;
  P.stlLayers = list().filter((l) => !(l && l.id === id));
  _originals.delete(id);
  forgetLocalModel(id);
  if (_active === id) _active = list()[0]?.id ?? null;
  if (_open === id) _open = null; // removing the open STL opens nothing
  commit('remove');
  syncStlPanel();
  announceStlLayersChanged();
}

export function setStlEnabled(id, on) {
  if (!find(id)) return;
  updateRecord(id, (r) => ({ ...r, enabled: !!on }));
  commit('enabled');
  syncStlPanel();
}

/**
 * The Stored detail control: re-store the active mesh at `n` triangles (from the original while it is in memory; else the stored
 * copy, lower only). Not a number >= 1 (an empty box, 0, text): nothing changes and the box shows the record's value again.
 * Without the original, a request at or above the stored count re-stores nothing (re-quantising the decoded copy drifts).
 */
export function setStoredDetail(n) {
  const rec = activeStlLayer();
  if (!rec) return null;
  const want = typeof n === 'string' && n.trim() === '' ? NaN : Math.round(Number(n));
  const full = _originals.get(rec.id);
  const storedNow = rec.storedTris ?? rec.mesh?.nt ?? 0;
  // after a reload, going UP needs the original: from this device's store, else a library model downloads again (async; resolves
  // to the record). An own file's original comes only from the device store.
  const canFetch = (rec.source && rec.source.uri) || (rec.original && canKeepOriginals());
  if (Number.isFinite(want) && want > storedNow && !full && canFetch) return redownloadAndRestore(rec.id, want);
  if (!Number.isFinite(want) || want < 1 || (!full && want >= storedNow)) { syncStlPanel(); return rec; }
  // MESH-SANDBOX bug fix (measured on main 2026-12-27: Apply crop -> Undo -> more detail brought the CUT part back onto the uncut
  // record): the source is derived from the full original and the record AS IT IS NOW (its crop), never a copy a crop left behind
  restoreDetail(rec.id, full ? keptOf(rec, full) : decodeMesh(rec.mesh), want);
  return find(rec.id);
}

function restoreDetail(id, source, want) {
  const next = restoreAtDetail(find(id), source, want);
  updateRecord(id, (r) => ({ ...r, storedDetail: want, storedTris: next.storedTris, mesh: next.mesh }));
  commit('detail');
  syncStlPanel();
}

/** The device key of record `rec`'s full original: its own `original.h` (MESH-SANDBOX), else an older library record's source
 *  (downloaded once, then kept under it), else none (an older own file: its original was never kept). */
export const originalKeyOf = (rec) => (rec && rec.original && rec.original.h) || (rec && rec.source && rec.source.uri ? `src:${rec.source.provider || ''}:${rec.source.uri}` : null);

const _keptCache = new WeakMap(); // full original -> { key, mesh }: the last kept part derived from it
/** The part of `full` (record `rec`'s uncut original) the record keeps: its crop box -- fractions of the uncropped model's box,
 *  `rec.crop.bounds` -- cut from `full`; no crop: `full` itself. */
export function keptOf(rec, full) {
  const c = rec && rec.crop;
  if (!c || !c.box || isFullCropBox(c.box)) return full;
  const fb = meshBounds(full.positions);
  const box = c.bounds ? cropBoxOf(fb, cropBoxIn(c.bounds, c.box)) : normaliseCropBox(c.box);
  const key = JSON.stringify(box);
  const hit = _keptCache.get(full);
  if (hit && hit.key === key) return hit.mesh;
  const mesh = cropMesh(full, box).mesh;
  _keptCache.set(full, { key, mesh });
  return mesh;
}

/** Layer `rec`'s model downloaded again from its library (Smithsonian: all its parts, its source.uri if the lookup fails; SMK:
 *  its STL), welded: the FULL model (MESH-SANDBOX: the record's crop is applied by keptOf, never baked in). */
async function downloadOriginal(rec) {
  const lib = libraryOfRecordSource(rec.source);
  return indexMesh(await downloadModelSoup(lib, opsOf(lib).refOf(rec.source), { onProgress: downloadProgress(rec.name) }));
}

/** Record `rec`'s full original: in memory, else this device's store (MESH-SANDBOX), else -- a library model -- downloaded again
 *  and kept on the device (the second time it is not downloaded). null = not to be had (an own file not on this device).
 *  A download error is thrown (the caller says so and falls back). */
async function fullOriginalOf(rec) {
  const mem = _originals.get(rec.id);
  if (mem) return mem;
  const key = originalKeyOf(rec);
  const kept = key ? await getOriginal(key) : null;
  if (kept) { _originals.set(rec.id, kept); return kept; }
  if (!(rec.source && rec.source.uri)) return null;
  const m = await downloadOriginal(rec);
  _originals.set(rec.id, m);
  if (key) putOriginal(key, m);
  return m;
}

// ── STL-REF (Fred 2026-12-29): a LIBRARY model is saved as a reference, not as its mesh ─────────────────────────────────
// A saved project embedded each library mesh (3.0 MB of a 3.6 MB project). A Mesh layer whose `source` is a library model is
// saved without `mesh`: `meshRef: { h, nv, nt }` stands in (its content hash), and the record's source / crop / storedDetail /
// original key / transform stay. The stored mesh is a pure function of the full original + crop + storedDetail
// (prepareStlMesh: decimate -> encodeMesh), so a load re-derives it from the original (memory, this device's store, else a
// download). A record is only saved by reference when that derivation was just checked to give the SAME mesh hash on this
// device (else it stays inline, as before): the saved board lays and carves exactly as before. Own-file meshes stay inline.
const _refChecked = new Map(); // check key -> boolean (a decimate is the costly step; the verdict only depends on the key)
const isLibraryRecord = (rec) => !!(rec && rec.source && rec.source.uri);
const derivedStoredOf = (rec, full) => encodeMesh(decimate(keptOf(rec, full), normaliseStlLayer(rec).storedDetail));

/** `layers` as a project save writes them: each library record whose mesh re-derives exactly, by reference. The live list is
 *  never touched. A record already by reference (its model never came back this session) is written as it is. */
export async function stlLayersForSave(layers) {
  if (!Array.isArray(layers) || !layers.some(isLibraryRecord)) return layers;
  const out = [];
  for (const rec of layers) {
    if (!isLibraryRecord(rec) || !rec.mesh || !rec.mesh.h) { out.push(rec); continue; }
    const key = originalKeyOf(rec);
    const full = _originals.get(rec.id) || (key ? await getOriginal(key) : null);
    if (!full) { out.push(rec); continue; }
    const ck = JSON.stringify([rec.mesh.h, meshHash(full), normaliseStlLayer(rec).storedDetail, rec.crop || null]);
    let ok = _refChecked.get(ck);
    if (ok === undefined) { try { ok = derivedStoredOf(rec, full).h === rec.mesh.h; } catch (_) { ok = false; } _refChecked.set(ck, ok); }
    if (!ok) { out.push(rec); continue; }
    const { mesh, ...rest } = rec;
    out.push({ ...rest, meshRef: { h: mesh.h, nv: mesh.nv, nt: mesh.nt } });
  }
  return out;
}

/** A loaded project's `layers` with each by-reference record's mesh brought back (original: memory, device store, else a
 *  download, under the loading card). Never throws: a model that cannot be had leaves its layer in the list, without a mesh (it
 *  builds nothing, still saves as the reference) and is named in `failed`; `changed` names models whose re-derived mesh is not
 *  the saved one (the library's file changed). */
export async function rehydrateLibraryMeshes(layers) {
  const wanted = (r) => !!(r && r.meshRef && !r.mesh);
  if (!Array.isArray(layers) || !layers.some(wanted)) return { layers, failed: [], changed: [] };
  const failed = [], changed = [], out = [];
  for (const rec of layers) {
    if (!wanted(rec)) { out.push(rec); continue; }
    const name = rec.name || 'a Mesh';
    try {
      let full = null;
      await withLoadingStage('stl', async () => { updateLoadingStage('stl', { step: `getting ${name} from its library` }); full = await fullOriginalOf(rec); });
      if (!full) throw new Error('the model is not available');
      const mesh = derivedStoredOf(rec, full);
      const { meshRef, ...rest } = rec;
      if (mesh.h !== meshRef.h) changed.push(name);
      out.push({ ...rest, mesh });
    } catch (e) { failed.push({ name, message: e && e.message ? e.message : String(e) }); out.push(rec); }
  }
  return { layers: out, failed, changed };
}

/** Say what a library re-fetch could not do (detection only: nothing is blocked, the layers stay). */
export function reportLibraryRehydrate({ failed, changed }) {
  if (failed && failed.length) showToast(`Could not download ${failed.map((f) => f.name).join(', ')} from the library (${failed[0].message}). The layer${failed.length > 1 ? 's are' : ' is'} kept but shows nothing: load the project again to retry.`, 'warn');
  if (changed && changed.length) showToast(`${changed.join(', ')}: the library's model is not the one saved, so the shape may differ.`, 'warn');
}

async function redownloadAndRestore(id, want) {
  const rec = find(id);
  const epoch = _projectEpoch;
  let full = null;
  try {
    await withLoadingStage('stl', async () => { full = await fullOriginalOf(rec); });
  } catch (e) {
    status(`Could not download ${rec.name || 'the model'} again: ${e && e.message ? e.message : e}`, true);
    syncStlPanel();
    return find(id);
  }
  if (epoch !== _projectEpoch || !find(id)) { status('The project changed while the model was downloading: nothing changed.', true); syncStlPanel(); return find(id); }
  status('');
  if (!full) { syncStlPanel(); return find(id); } // an own file whose original is not on this device: the detail can only go down
  restoreDetail(id, keptOf(find(id), full), want);
  return find(id);
}

/** Z = 0: the base rests on the surface. */
export function snapStlBase() { return setStlField('posZ', 0); }
export function centreStl() { const a = setStlField('posX', 0), b = setStlField('posY', 0); return a && b; }
export function resetStlRotation() { return ['rotX', 'rotY', 'rotZ'].every((id) => setStlField(id, 0)); }

// ── fit to the stock, lay flat, quick turns (Fred 2026-11-22) ───────────────────────────────────────────────────────
/**
 * The Depth that fits record `rec` inside the stock on the LAST BUILT surface (core/stl/stock.js solveStlDepth over the
 * record's own pass at each Depth, the one rule): { zScale } or { reason }. The solve starts at its current Depth (the build's
 * cached raster; Depth 0 reads Depth 1); a negative Depth keeps its sign. 'notBuilt' = no surface for the current board grid yet.
 * (The pass is rebuilt per Depth: the crop-edge falloff's 'bottom' edge makes the stamp NOT linear in the Depth.)
 */
function stlFitFor(rec) {
  const r = lastResult;
  const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
  if (!r || !r.cleanHeights || r.nx !== nx || r.nz !== nz || r.cleanHeights.length !== nx * nz) return { reason: 'notBuilt' };
  // what the last build stamped this Mesh ON (terrain + the bricks, art and earlier Meshes before it), not the bare terrain: a Mesh that
  // follows other relief stacks on it. No build of this Mesh yet: the bare terrain
  const under = getStlUnder(rec.id);
  const base = under && under.length === nx * nz ? under : r.cleanHeights;
  const zNow = normaliseStlLayer(rec).zScale;
  const zs = Number.isFinite(zNow) && zNow !== 0 ? zNow : 1;
  const sign = Math.sign(zs), grid = { nx, nz, widthIn: P.widthIn, heightIn: P.heightIn };
  let f;
  try { f = solveStlDepth((s) => stlPass({ ...rec, enabled: true, zScale: sign * s }, grid), Math.abs(zs), base, nx, nz, P.carveZ); } catch (e) { return { reason: 'unreadable' }; }
  return f.zScale !== undefined ? { zScale: sign * f.zScale } : f;
}
/** Why the Fit changed nothing, one line per reason (the status line shows it). */
const FIT_NO_ROOM = Object.freeze({
  terrain: (top) => `Nothing changed: the terrain under this Mesh already reaches the stock ${top ? 'top' : 'bottom'} (Carve Depth ${P.carveZ} in).`,
  zOffset: (top) => `Nothing changed: its Z offset alone already takes it to the stock ${top ? 'top' : 'bottom'} (Carve Depth ${P.carveZ} in).`,
  flat: () => 'Nothing changed: this Mesh has no height to scale.',
  empty: () => 'Nothing changed: this Mesh covers no point of the board.',
  unreadable: () => 'Nothing changed: the stored mesh cannot be read.',
  notBuilt: () => 'The surface is not built yet: try again once it is.',
});

/** 'Fit to carve depth': set layer `id`'s Depth (zScale) -- and nothing else -- so its stamp just fits the stock. One write, one
 *  undo step (the zScale control's own copy-on-write path). No room: nothing changes and the status line says why. */
export function fitStlToCarveDepth(id = activeStlLayer()?.id) {
  const rec = find(id);
  if (!rec) return false;
  const f = stlFitFor(rec);
  if (f.zScale === undefined) { status((FIT_NO_ROOM[f.reason] || FIT_NO_ROOM.flat)(normaliseStlLayer(rec).raise), true); return false; }
  updateRecord(rec.id, (r) => withPath(r, ['zScale'], f.zScale));
  commit('zScale');
  syncStlPanel();
  status(`Depth set to ${f.zScale.toFixed(3)}: it fits the stock (Carve Depth ${P.carveZ} in).`);
  return true;
}

/** Layers added with P.stlFitOnInsert on before any surface was built: fitted once, after the next build (onStlStockChanged). */
const _fitAfterBuild = new Set();

/** The Lay flat rotation of record `rec` (core/stl/orient.js layFlatFrame on its decoded stored mesh, from its rotation now),
 *  written to 0.1 degree (the boxes showed 7.4001 / -2.97684...; 0.05 degree is far below what a relief shows), wrapped, no -0.
 *  The ONE rule: Edit base model's Lay flat (on the whole original, mirrored as set) and a library's 'layFlat' insert both use it.
 *  Throws when the stored mesh cannot be read. */
export function layFlatRotationOf(rec, mesh = decodeMesh(rec.mesh)) { // `mesh`: a cropped insert passes the whole model
  const tenth = (v) => wrapDeg(Math.round(v * 10) / 10) + 0;
  const r = layFlatFrame(mesh, normaliseStlLayer(rec).rotation).rotation;
  return { x: tenth(r.x), y: tenth(r.y), z: tenth(r.z) };
}

/* MESH-SANDBOX: the card's Lay flat and quick turns moved into Edit base model (main/stl-sandbox.js SANDBOX_TOOLS). */

// ── crop (STL-CROP, Fred 2026-11-22; MESH-SANDBOX: the cut sides are set in Edit base model, main/stl-sandbox.js) ──────────
/** The layer keeps its place on the board: its mesh is centred on its own box (raster.js placeMesh), so the kept part's centre
 *  shift (stored-mesh frame) is put back into position.x / y, turned and scaled as the layer is. Z: its base rests again. */
function keptInPlace(rec, oldMesh, newMesh) {
  const n = normaliseStlLayer(rec);
  const s = n.unitIn * n.scale, m = mirrorSigns(n); // mirrored as the record is (core/stl/raster.js placeMesh)
  const d = [0, 1, 2].map((a) => ((newMesh.min[a] + newMesh.size[a] / 2) - (oldMesh.min[a] + oldMesh.size[a] / 2)) * s * m[a]);
  const R = rotationMatrix(n.rotation.x, n.rotation.y, n.rotation.z);
  return { ...n.position, x: n.position.x + R[0] * d[0] + R[1] * d[1] + R[2] * d[2], y: n.position.y + R[3] * d[0] + R[4] * d[1] + R[5] * d[2] };
}

/**
 * 'Apply crop' (MESH-SANDBOX: no longer destructive): cut layer `id` to `box` -- fractions of the part it keeps NOW -- in ONE
 * write + ONE undo step, through applyBaseEdit: the box is turned into fractions of the full original (loadBaseModel: in memory,
 * this device's store, or a library re-download), so a later Edit base model can widen it again. Without the original, the
 * saved copy is cut (crop further only). A box that keeps nothing changes nothing (the status line says so).
 */
export async function applyStlCrop(id = activeStlLayer()?.id, box = null) {
  if (!find(id) || !box || isFullCropBox(box)) return null;
  const base = await loadBaseModel(id);
  if (!base) return null;
  const rec = find(id);
  const keptNow = base.kind === 'original' ? keptOf(rec, base.mesh) : base.mesh;
  const onBase = cropBoxOf(meshBounds(base.mesh.positions), cropBoxIn(meshBounds(keptNow.positions), box));
  const done = applyBaseEdit(id, { box: onBase }, base);
  return done && done !== 'unchanged' ? find(id) : null;
}

// ── Edit base model (MESH-SANDBOX, owner 2026-12-27: "an edit base model option, isolating it in its original shape, allowing to
//    crop from either side ... in a sandbox"; "allow to keep that option as we edit") ───────────────────────────────────────
/** Notes the sandbox shows when it edits the SAVED copy (no original to be had): one per reason. */
export const BASE_MODEL_NOTES = Object.freeze({
  cutBefore: 'This Mesh was cut before its original was kept: the cut part is not on this device. You can crop further.',
  notOnDevice: 'The original file is not on this device (another device, or cleared storage): you are editing the saved copy, so you can crop further only. Re-import the file to bring the original back.',
  unreachable: (name, why) => `Could not download ${name || 'the model'} again (${why}): you are editing the saved copy, so you can crop further only. Open it again later to get the original back.`,
});
/**
 * The base model Edit base model works on, for layer `id`: { kind: 'original', mesh } -- the FULL original (in memory, else this
 * device's store, else a library model downloaded again behind the loading card and kept on the device) -- or { kind: 'stored',
 * mesh, note } -- the saved copy (decoded) with why. null: the layer is gone, the project changed meanwhile, or its saved copy
 * cannot be read (the status line says so).
 */
export async function loadBaseModel(id) {
  const rec = find(id);
  if (!rec) return null;
  let full = _originals.get(id) || null, failed = null;
  if (!full && (originalKeyOf(rec) || (rec.source && rec.source.uri))) {
    const epoch = _projectEpoch;
    try { await withLoadingStage('stl', async () => { full = await fullOriginalOf(rec); }); } catch (e) { failed = e; }
    if (epoch !== _projectEpoch || !find(id)) { status('The project changed while the model was loading: nothing changed.', true); return null; }
  }
  if (full) return { kind: 'original', mesh: full };
  let mesh;
  try { mesh = decodeMesh(find(id).mesh); } catch (e) { status(`Could not read the stored mesh: ${e && e.message ? e.message : e}`, true); return null; }
  const note = failed ? BASE_MODEL_NOTES.unreachable(rec.name, failed && failed.message ? failed.message : String(failed))
    : rec.crop ? BASE_MODEL_NOTES.cutBefore : BASE_MODEL_NOTES.notOnDevice;
  return { kind: 'stored', mesh, note };
}

/** The record's crop box as fractions of `base` (its full original): rec.crop.box re-read against the original's own box. */
export function cropBoxOnBase(rec, base) {
  const c = rec && rec.crop;
  if (!c || !c.box || base.kind !== 'original') return normaliseCropBox(null);
  return c.bounds ? cropBoxOf(meshBounds(base.mesh.positions), cropBoxIn(c.bounds, c.box)) : normaliseCropBox(c.box);
}
const MIRROR_AXES = Object.freeze(['x', 'y', 'z']);
/** A mirror setting as the record keeps it: { x?: true, y?: true, z?: true }, or null for none (the field is then absent). */
const mirrorField = (m) => { const out = {}; for (const a of MIRROR_AXES) if (m && m[a]) out[a] = true; return Object.keys(out).length ? out : null; };
const tenth = (v) => Math.round(v * 10) / 10;
const tenthDeg = (v) => tenth(wrapDeg(tenth(Number(v) || 0))) + 0; // rounded after the wrap too (wrapDeg(0.7) = 0.70000000000005)
const sameBox = (a, b) => JSON.stringify(normaliseCropBox(a)) === JSON.stringify(normaliseCropBox(b));

/**
 * Edit base model's Done (main/stl-sandbox.js): write the sandbox's settings into layer `id` in ONE copy-on-write write and ONE
 * undo step. `edit` = { box (fractions of `base`'s own box), rotation, mirror, centre }; `base` = loadBaseModel's result.
 *  - the crop: from the FULL original when it is there (the record keeps the box against the uncropped model's box, so any cut
 *    part comes back by widening it), else cut further from the saved copy; the kept part is stored at the layer's Stored detail
 *    and keeps its place on the board (keptInPlace);
 *  - rotation / mirror: settings, read by the stamp, the ghost and the Fusion relief alike (core/stl/raster.js placeMesh);
 *  - centre: the Mesh moved to the board centre (X = Y = 0).
 * Returns the new record, 'unchanged' when nothing differs (no write, no undo step), or null (a box keeping nothing: the
 * status line says so).
 */
export function applyBaseEdit(id, edit = {}, base) {
  const rec = find(id);
  if (!rec || !base || !base.mesh) return null;
  const n = normaliseStlLayer(rec);
  const r = edit.rotation;
  const rotation = r ? { x: tenthDeg(r.x), y: tenthDeg(r.y), z: tenthDeg(r.z) } : { ...n.rotation };
  const mirror = mirrorField(edit.mirror !== undefined ? edit.mirror : rec.mirror);
  const baseB = meshBounds(base.mesh.positions);
  const want = edit.box && !isFullCropBox(edit.box) ? normaliseCropBox(edit.box) : null;
  let kept = null, crop = rec.crop || null;
  if (base.kind === 'original' ? !sameBox(want, cropBoxOnBase(rec, base)) : !!want) {
    if (want) {
      const c = cropMesh(base.mesh, want);
      if (!(c.mesh.indices.length > 0)) { status('Nothing was cut: that box keeps no part of the model.', true); return null; }
      kept = c.mesh;
      // against the uncropped model's box: the original's own, or (the saved copy) the box the record already kept it against
      const bounds = base.kind === 'original' ? baseB : (rec.crop && rec.crop.bounds) || baseB;
      crop = { box: base.kind === 'original' ? want : cropBoxOf(bounds, cropBoxIn(baseB, want)), bounds, capped: c.capped, openLoops: c.openLoops };
    } else { kept = base.mesh; crop = null; }
  }
  let next = { ...rec, rotation };
  if (mirror) next.mirror = mirror; else delete next.mirror;
  if (kept) {
    const stored = restoreAtDetail(rec, kept, n.storedDetail);
    next = { ...next, mesh: stored.mesh, storedTris: stored.storedTris, origTris: kept.indices.length / 3, health: meshHealth(kept) };
    if (crop) next.crop = crop; else delete next.crop;
    next.position = keptInPlace(rec, rec.mesh, stored.mesh); // where the kept part sat on the board BEFORE the edit; a new turn / mirror then acts about its own centre
  }
  if (edit.centre) next.position = { ...normaliseStlLayer(next).position, x: 0, y: 0 };
  const sig = (x) => JSON.stringify([normaliseStlLayer(x).rotation, x.mirror || null, x.mesh && x.mesh.h, x.position || null, x.crop || null]);
  if (sig(next) === sig(rec)) return 'unchanged';
  updateRecord(id, () => next);
  commit('baseEdit');
  syncStlPanel();
  status(kept && crop ? openLoopsNote(crop.openLoops) : '');
  return find(id);
}

/** The active STL against the stock, from the last build's report (core/stl/stock.js): one line, hidden when it fits. */
function showStlStock() {
  const report = getStlStockReport();
  for (const w of document.querySelectorAll('[data-stl-warn]')) { // every card header: the same message, as the icon's title
    const text = stlStockMessage(report[String(w.getAttribute('data-stl-warn'))]);
    w.title = text;
    w.hidden = !text;
  }
  const line = byId('stlStock');
  if (!line) return;
  const rec = activeStlLayer();
  const text = rec && rec.id != null ? stlStockMessage(report[String(rec.id)]) : '';
  line.textContent = text;
  line.hidden = !text;
}
/** A build just finished its heights (core/engine/rebuild.js -> setStlStockReport): the pending insert fits, then the line. */
function onStlStockChanged() {
  for (const id of [..._fitAfterBuild]) { _fitAfterBuild.delete(id); if (find(id)) fitStlToCarveDepth(id); }
  showStlStock();
}

async function importFile(file, { reimport = false } = {}) {
  if (!file) return;
  const target = reimport ? activeStlLayer()?.id : undefined; // the layer the user chose, captured BEFORE the file is read
  const epoch = _projectEpoch; // a project load during the read bumps it (noteStlProjectReplaced)
  try {
    let done = null;
    let stale = false;
    await withLoadingStage('stl', async () => {
      const buf = await file.arrayBuffer();
      if (epoch !== _projectEpoch) { stale = true; return; }
      if (reimport && !find(target)) { status('That Mesh is gone, nothing was replaced.', true); return; }
      // MESH-WORKER: parse + weld + reduce + health run in the import worker (the page stays live; the card names the step)
      const prepared = await preparedFromBuffer(buf, reimport ? { storedDetail: normaliseStlLayer(find(target)).storedDetail } : {});
      if (epoch !== _projectEpoch) { stale = true; return; } // the read and the worker are async
      done = reimport ? reimportStlPrepared(prepared, target) : addStlPrepared(prepared, fileBase(file.name));
    });
    if (stale) status(STALE_IMPORT, true);
    else if (done) status('');
  } catch (e) {
    status(`Could not read ${file.name || 'that file'}: ${e && e.message ? e.message : e}`, true);
  }
}
const STALE_IMPORT = 'The project changed while the Mesh was being read: add it again.';

/**
 * The library sheet's Insert: download the model from its library (`lib`, core/stl/libraries.js; the Smithsonian when not given)
 * and add it through the one import path, with where it came from and the library's orientation rule (SMK: laid flat).
 */
export async function addStlFromLibrary(tile, lib = SMITHSONIAN_SOURCE, opts = {}) {
  const epoch = _projectEpoch; // a project load during the download drops it (as importFile)
  const ops = opsOf(lib);
  const crop = opts && opts.crop && !isFullCropBox(opts.crop) ? normaliseCropBox(opts.crop) : null; // STL-CROP: the sheet's box
  try {
    let done = null;
    let stale = false;
    await withLoadingStage('stl', async () => {
      const soup = await downloadModelSoup(lib, { id: tile.id, uri: ops.fileUrl(tile) }, { onProgress: downloadProgress(tile.title) });
      if (epoch !== _projectEpoch) { stale = true; return; }
      const prepared = await prepareStlMeshAsync({ soup, crop }, { onStep: showImportStep }); // MESH-WORKER: in the import worker
      if (epoch !== _projectEpoch) { stale = true; return; }
      done = addStlPrepared(prepared, tile.title, { source: ops.sourceRecord(tile), orient: traitsOf(lib, tile).orient, ...(crop ? { crop } : {}) });
    });
    if (stale) status(STALE_IMPORT, true);
    else if (done) status(openLoopsNote(done.crop ? done.crop.openLoops : 0)); // '' hides it
    // Recent (core/stl/recent.js): a library model on this device, with its crop; an own file re-added from Recent replaces its
    // earlier entry (the new layer is noted by addStlFromSoup)
    if (done && lib.id === LOCAL_LIBRARY.id) forgetLocalModel(tile.id);
    else if (done) pushRecent(recentEntryOf(tile, lib, crop));
    return done;
  } catch (e) {
    status(`Could not load ${tile.title || 'that model'}: ${e && e.message ? e.message : e}`, true);
    return null;
  }
}

// ── rendering ───────────────────────────────────────────────────────────────────────────────────────────────────────
const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'style') e.style.cssText = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v); }
  for (const k of kids) if (k) e.appendChild(k);
  return e;
};
const cad = (text) => el('label', { class: 'cad-label', text });
/** What the two file buttons take: STL, and GLB (the glTF loader is there for the library anyway). */
const STL_FILE_ACCEPT = '.stl,model/stl,application/sla,application/octet-stream,.glb,model/gltf-binary';
/** The Stored detail slider's travel (min / max attributes only, NOT a rule: a typed value is taken as setStoredDetail takes it). */
const DETAIL_SLIDER = Object.freeze({ min: 500, step: 500 });

/** One STL_CONTROLS control, in its own field wrapper stl_<id>Field (label, control, note): the layer stack's card rows hide
 *  the wrapper of a control they supersede (main/layer-stack.js FEATURE_CARD_ROWS supersedes). */
function renderControl(c) {
  if (c.kind === 'choice') {
    return el('div', { id: `stl_${c.id}Field`, ...tierAttr(c) }, [cad(c.label), el('div', { class: 'relief-toggle', id: `stl_${c.id}`, style: 'margin-bottom:10px;' },
      c.options.map(([key, text, title]) => el('button', { type: 'button', class: 'relief-toggle-btn', 'data-stl-choice': `${c.id}:${key}`, title, text })))]);
  }
  const [min, max] = c.range(P);
  const s = el('input', { type: 'range', id: `stl_${c.id}Slider`, class: 'cad-slider', min: String(min), max: String(max), step: String(c.step) });
  const n = el('input', { type: 'number', id: `stl_${c.id}`, min: String(min), max: String(max), step: String(c.step) });
  const lab = cad(c.label);
  if (c.help) attachControlHelp(lab, [s, n], c.help, `stl:${c.id}`); // what it is measured from (main/control-help.js)
  return el('div', { id: `stl_${c.id}Field`, ...tierAttr(c) }, [lab, el('div', { class: 'cad-slider-row', style: 'margin-bottom:10px;' }, [s, el('div', { class: 'cad-stepper', style: 'width:66px;' }, [n])]),
    c.note ? el('div', { class: 'photo-layer-note', text: c.note }) : null]);
}

/** A row of STL_ACTIONS buttons (the panel's own button row: .photo-layer-buttons, 32 px tall). */
const actionRow = (actions) => el('div', { class: 'photo-layer-buttons', ...(actions.every((a) => a.tier === 'full') ? FULL : {}) },
  actions.map((a) => el('button', { type: 'button', id: a.id, class: 'cad-btn cad-btn-secondary', text: a.text, title: a.title, ...tierAttr(a) })));

/** The Detail group's content: the Stored detail slider + box, the stored-size / source / mesh-health notes, Re-import. */
function renderDetailGroup(gbody) {
  gbody.appendChild(el('div', { class: 'cad-slider-row', style: 'margin-bottom:6px;' }, [
    el('input', { type: 'range', id: 'stlDetailSlider', class: 'cad-slider', min: String(DETAIL_SLIDER.min), max: String(DETAIL_SLIDER.min), step: String(DETAIL_SLIDER.step) }),
    el('div', { class: 'cad-stepper cad-stepper-wide' }, [el('input', { type: 'number', id: 'stlDetail', min: '100', max: '400000', step: '1000' })]),
    el('span', { class: 'stl-unit', text: 'triangles' })]));
  gbody.appendChild(el('div', { id: 'stlStored', class: 'photo-layer-note' }));
  gbody.appendChild(el('div', { id: 'stlSource', class: 'photo-layer-note', hidden: '' }));
  gbody.appendChild(el('div', { id: 'stlHealth', class: 'photo-layer-note' }));
  gbody.appendChild(el('div', { class: 'photo-layer-buttons' }, [el('button', { type: 'button', id: 'stlReimport', class: 'cad-btn cad-btn-secondary', text: '⟳ Re-import for more detail…' })]));
}

/** The Crop edges group's head: the crop box itself is in Edit base model (MESH-SANDBOX) -- a note, the record's crop, the door. */
function renderCropGroup(gbody) {
  gbody.appendChild(el('div', { class: 'photo-layer-note', text: 'The crop box is in Edit base model: the Mesh alone, its six sides to drag. What you cut stays there to bring back.' }));
  gbody.appendChild(el('div', { id: 'stlCropNote', class: 'photo-layer-note', role: 'status', hidden: '' }));
  gbody.appendChild(el('div', { class: 'cad-label stl-crop-sub', text: 'Falloff (a live stamp setting: nothing is cut)' }));
}

/** The Crop edges group for the active STL: the falloff's edge boxes and the record's crop note. */
function syncCropGroup() {
  const rec = activeStlLayer();
  if (rec) {
    const n = normaliseStlLayer(rec);
    for (const b of STL_CROP_EDGE_BOXES) { const x = byId(b.id); if (x) { const v = getPath(n, b.path); x.checked = v === undefined ? b.dflt : !!v; } }
  }
  const note = byId('stlCropNote');
  if (!note) return;
  const c = rec && rec.crop;
  const pctOf = (r) => `${Math.round(r[0] * 100)}–${Math.round(r[1] * 100)} %`;
  const text = c && c.box ? `Cropped: X ${pctOf(c.box.x)}, Y ${pctOf(c.box.y)}, Z ${pctOf(c.box.z)} of the original. ${openLoopsNote(c.openLoops)}`.trim() : '';
  note.textContent = text;
  note.hidden = !text;
}

/** Build the panel from STL_CONTROLS into `body` (main.js, before bindStlPanel). */
export function renderStlPanel(body) {
  if (!body) return;
  body.innerHTML = '';
  byId('stlActive')?.remove(); // the settings block may sit in the layer stack's open card: a re-render replaces it there too
  byId('stlGlobal')?.remove(); // (the board-wide block too: a Mesh card's feature block hosts it)
  // the BOARD-WIDE block (Fred 2026-12-28: the Mesh settings section retired): Add Mesh, Browse, Fit new Meshes, the status and
  // error lines, the total. A Mesh card's FEATURE block hosts it (main/layer-stack.js HOSTED 'stlGlobal'); parked here otherwise
  // (its own job-lock scope: the timeline's Mesh lock reaches it in the card as in its park, core/ui-utils.js setSectionReadOnly)
  const global = el('div', { id: 'stlGlobal', class: 'layer-hosted-body stl-global', 'data-job-lock': 'stl' });
  global.appendChild(el('div', { class: 'stl-global-head' }, [el('span', { class: 'stl-global-title', text: STL_GLOBAL_HEAD.title }),
    el('span', { class: 'stl-global-note', text: STL_GLOBAL_HEAD.note })]));
  global.appendChild(el('div', { class: 'stl-add-row' }, [
    el('button', { type: 'button', id: 'stlAdd', class: 'cad-btn cad-btn-secondary', text: '＋ Add Mesh…' }),
    el('button', { type: 'button', id: 'stlBrowseSi', class: 'cad-btn cad-btn-secondary', text: '🏛 Browse 3D libraries…', title: `Pick a model from the open 3D collections: ${STL_LIBRARIES.map((l) => l.label).join(', ')}` }),
    el('input', { type: 'file', id: 'stlFile', accept: STL_FILE_ACCEPT, style: 'display:none;' }),
    el('input', { type: 'file', id: 'stlReimportFile', accept: STL_FILE_ACCEPT, style: 'display:none;' }),
  ]));
  // a board-wide P key (DEFAULT true on a new board; a saved one keeps off: MIGRATIONS 'stl-fit-on-insert-legacy'): its id IS the key, so main/ui-bindings.js bindControls binds it the generic way
  global.appendChild(el('label', { class: 'cad-label photo-layer-check' }, [el('input', { type: 'checkbox', id: 'stlFitOnInsert' }), el('span', { text: 'Fit new Meshes to the carve depth' })]));
  global.appendChild(el('div', { id: 'stlStatus', class: 'photo-layer-note', role: 'status', hidden: '' }));
  global.appendChild(el('div', { id: 'stlErrors', class: 'photo-layer-note stl-error', role: 'status', hidden: '' }));
  global.appendChild(el('div', { id: 'stlTotal', class: 'photo-layer-note' }));
  // (the STL cards are in the main panel's LAYER STACK now, Fred 2026-11-23: main/layer-stack.js builds one card per record,
  // in its place in the stack; the open card hosts the settings below, then the board-wide block above)
  const active = el('div', { id: 'stlActive', hidden: '' }); // moved into the open card by syncStlPanel (never copied)
  const head = STL_ACTIONS.filter((a) => a.group === 'head'); // Edit base model, above the groups
  if (head.length) active.appendChild(el('div', { class: 'photo-layer-buttons stl-head-actions' }, head.map((a) => {
    const b = el('button', { type: 'button', id: a.id, class: 'cad-btn cad-btn-secondary stl-door', title: a.title, ...tierAttr(a) });
    b.innerHTML = a.icon ? uiIconSvg(a.icon) : '';
    b.appendChild(el('span', { text: a.text }));
    return b;
  })));
  for (const g of STL_GROUPS) {
    const mine = STL_CONTROLS.filter((c) => c.group === g.id && c.host !== 'sandbox'); // `host: 'sandbox'`: edited in Edit base model
    const grp = el('div', { class: `panel-sub stl-group${groupIsOpen(g) ? '' : ' collapsed'}`, 'data-stl-group': g.id, ...tierAttr(g) });
    const head = el('div', { class: 'panel-header stl-group-head', role: 'button', tabindex: '0', 'aria-expanded': String(groupIsOpen(g)) },
      [el('span', { text: g.label }), g.note ? el('span', { class: 'photo-layer-group-note', text: g.note }) : null]);
    const gbody = el('div', { class: 'panel-body' });
    grp.append(head, gbody);
    const flip = () => { const open = grp.classList.contains('collapsed'); grp.classList.toggle('collapsed', !open); head.setAttribute('aria-expanded', String(open)); setGroupOpen(g, open); };
    head.addEventListener('click', flip);
    head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
    if (g.id === 'crop') renderCropGroup(gbody); // the cut first; its Falloff controls (STL_CONTROLS) follow
    for (const c of mine) {
      gbody.appendChild(renderControl(c));
      const next = STL_ACTIONS.filter((a) => a.after === c.id); // e.g. the quick turns beside their Rotate slider
      if (next.length) gbody.appendChild(actionRow(next));
    }
    if (g.id === 'crop') { // the falloff's edge boxes, after its width and profile
      gbody.appendChild(el('div', { class: 'cad-label', text: 'Fade from these edges' }));
      for (const b of STL_CROP_EDGE_BOXES) gbody.appendChild(el('label', { class: 'cad-label photo-layer-check' }, [el('input', { type: 'checkbox', id: b.id }), el('span', { text: b.label })]));
    }
    const own = STL_ACTIONS.filter((a) => a.group === g.id && !a.after);
    if (own.length) gbody.appendChild(actionRow(own));
    if (g.id === 'size') gbody.appendChild(el('div', { id: 'stlStock', class: 'photo-layer-note stl-error', role: 'status', hidden: '' })); // over the stock: detection only
    if (g.id === 'place') {
      gbody.appendChild(el('div', { class: 'photo-layer-buttons', ...FULL }, [
        el('button', { type: 'button', id: 'stlSnap', class: 'cad-btn cad-btn-secondary', text: '⤓ Base on surface', title: 'Z = 0: the lowest point rests on the surface' }),
        el('button', { type: 'button', id: 'stlCentre', class: 'cad-btn cad-btn-secondary', text: '⌖ Centre' }),
      ]));
    }
    if (g.id === 'detail') renderDetailGroup(gbody);
    active.appendChild(grp);
  }
  active.appendChild(el('div', { class: 'photo-layer-buttons' }, [el('button', { type: 'button', id: 'stlRemove', class: 'cad-btn cad-btn-secondary', text: '🗑 Remove' })]));
  active.appendChild(el('label', { class: 'cad-label photo-layer-check', ...FULL }, [el('input', { type: 'checkbox', id: 'stlGhost' }), el('span', { text: 'Show the placement ghost' })]));
  active.appendChild(el('div', { id: 'stlLegend', class: 'stl-legend' }));
  body.appendChild(global); // parked here while no Mesh card shows it
  body.appendChild(active); // parked here while no card is open
  notoEmojify(body); // its glyphs as Noto pictures (core/noto-emoji.js)
}

const KIB = 1024;
const sizeOf = (rec) => ((rec.mesh?.pos?.length || 0) + (rec.mesh?.idx?.length || 0));
const mb = (bytes) => (bytes / (KIB * KIB)).toFixed(bytes < KIB * KIB ? 2 : 1);
const hex = (c) => `rgb(${c.map((x) => Math.round(x * 255)).join(',')})`;
const LEGEND = Object.freeze([['open', 'open edge above the surface: a hole there can carve a pit']]); // Fred 2026-11-22: only red is coloured

function healthText(rec) {
  let h;
  try { h = stlHealth(rec); } catch (e) { return `The stored mesh cannot be read: ${e && e.message ? e.message : e}`; } // shown, not swallowed
  const bits = [h.openEdges === 0 ? 'closed mesh' : `${h.openEdges} open edges in ${h.boundaryLoops} outline${h.boundaryLoops === 1 ? '' : 's'}`];
  if (h.components > 1) bits.push(`${h.components} separate pieces`);
  if (h.nonManifoldEdges) bits.push(`${h.nonManifoldEdges} edges shared by 3+ faces`);
  return `Mesh: ${bits.join(', ')} (reported only; nothing is repaired)`;
}

/** One line per layer the last build could not use (getStlErrors), for the layers still in the project. */
function showStlErrors(recs) {
  const box = byId('stlErrors');
  if (!box) return;
  const lines = [];
  for (const [key, msg] of Object.entries(getStlErrors())) {
    const r = key.startsWith('#') ? recs[Number(key.slice(1))] : recs.find((x) => x && String(x.id) === key);
    if (r) lines.push(`${r.name || 'Mesh'}: ${msg}`);
  }
  box.textContent = '';
  for (const l of lines) box.appendChild(el('div', { text: l }));
  box.hidden = !lines.length;
}

/** True while the job timeline holds the STL section read-only (the class core/ui-utils.js setSectionReadOnly wrote). */
export function isStlLocked() { return !!byId('stlLayerBody')?.classList.contains('job-readonly'); }

/** The slider's top: the in-memory original's count; else a library model's origTris (it can be downloaded again); else the stored count (down only). */
function detailSliderMax(rec) {
  const full = _originals.get(rec.id);
  if (full && full.indices) return keptOf(rec, full).indices.length / 3;
  if (rec.source && rec.source.uri && rec.origTris) return rec.origTris;
  return rec.storedTris ?? rec.mesh?.nt ?? 0;
}

/** Reflect the state on the whole panel. Safe to call any time (a load, an undo, a rebuild). */
/** Which STL card is open (null: none) -- the layer stack reads it when it builds the STL cards. */
export const openStlId = () => (find(_open) ? _open : null);
/** The stack's tap on an STL card's header: open it (and make it the active STL) or close it. One card at a time. */
export function toggleStlCard(id) {
  if (!find(id)) return false;
  _open = _open === id ? null : id; // tap = open / close the card (accordion: opening one closes the other)
  _active = id;
  syncStlPanel();
  _hooks.refreshGhosts();
  return true;
}
/** Another card of the stack opened: no STL card stays open (the settings park). */
export function closeStlCards() {
  if (_open === null) return;
  _open = null;
  syncStlPanel();
}

/** The STL cards' header state + the ONE settings block. The cards are the layer stack's (main/layer-stack.js: one card per
 *  record, [data-stl-card] with an .stl-card-body); this marks each one and moves #stlActive into the open card's body, or
 *  parks it hidden in the STL panel while none is open. */
function syncStlCards(recs, activeEl) {
  const park = byId('stlLayerBody');
  let host = null;
  for (const card of document.querySelectorAll('[data-stl-card]')) {
    const id = card.getAttribute('data-stl-card');
    const r = recs.find((x) => x && String(x.id) === id);
    const isOpen = !!r && id === String(_open);
    card.classList.toggle('stl-card-open', isOpen);
    card.classList.toggle('collapsed', !isOpen);
    const pick = card.querySelector('[data-stl-pick]');
    if (pick) pick.setAttribute('aria-expanded', String(isOpen)); // its title stays the stack's: the full name
    card.querySelector('.stl-row')?.classList.toggle('stl-row-active', !!r && id === String(_active));
    const box = card.querySelector('[data-stl-enable]');
    if (box && r) box.checked = r.enabled !== false;
    if (isOpen) host = card.querySelector('.stl-card-body');
  }
  if (host) { if (activeEl.parentElement !== host) host.appendChild(activeEl); activeEl.hidden = false; }
  else { activeEl.hidden = true; if (park && activeEl.parentElement !== park) park.appendChild(activeEl); }
}

export function syncStlPanel() {
  const activeEl = byId('stlActive');
  if (!activeEl) return;
  const recs = list();
  if (!find(_active)) _active = recs[0]?.id ?? null;
  if (!find(_open)) _open = null;
  syncStlCards(recs, activeEl);
  const rec = activeStlLayer();
  if (rec) {
    const n = normaliseStlLayer(rec);
    for (const c of STL_CONTROLS) {
      if (c.kind === 'slider') {
        const [min, max] = c.range(P);
        const v = controlValue(n, c);
        for (const id of [`stl_${c.id}Slider`, `stl_${c.id}`]) { const x = byId(id); if (x) { x.min = String(min); x.max = String(max); x.value = String(v); } }
      } else {
        const v = controlValue(n, c);
        for (const b of document.querySelectorAll(`#stl_${c.id} [data-stl-choice]`)) b.classList.toggle('active', b.getAttribute('data-stl-choice') === `${c.id}:${v}`);
      }
    }
    const detail = byId('stlDetail'); if (detail) detail.value = String(n.storedDetail);
    const slider = byId('stlDetailSlider');
    if (slider) {
      const max = detailSliderMax(rec);
      slider.min = String(Math.min(DETAIL_SLIDER.min, max)); // a mesh under 500 triangles still gets a usable travel
      slider.max = String(max);
      slider.value = String(n.storedDetail);
    }
    const stored = byId('stlStored');
    const can = _originals.has(rec.id);
    const refetch = !can && !!(rec.source && rec.source.uri);
    const kept = !can && !!rec.original && canKeepOriginals(); // MESH-SANDBOX: this device keeps the original
    if (stored) stored.textContent = `Stored ${(rec.storedTris ?? rec.mesh?.nt ?? 0).toLocaleString()} of ${(rec.origTris ?? rec.mesh?.nt ?? 0).toLocaleString()} triangles, about ${mb(sizeOf(rec))} MB. ${can ? 'The original is loaded: the detail can go up or down.' : kept ? 'After a reload the original comes back from this device: the detail can go up or down.' : refetch ? 'After a reload, more detail downloads the model again.' : 'After a reload the detail can only go down; re-import the file for more.'}`;
    const src = byId('stlSource');
    if (src) { src.hidden = !rec.source; src.textContent = rec.source ? `${libraryOfRecordSource(rec.source).sourceNote}: ${rec.source.title || rec.name || ''}` : ''; }
    const h = byId('stlHealth'); if (h) h.textContent = healthText(rec);
    const re = byId('stlReimport'); if (re) re.hidden = can;
  }
  syncCropGroup();
  showStlErrors(recs);
  showStlStock();
  const fitBox = byId('stlFitOnInsert'); if (fitBox) fitBox.checked = P.stlFitOnInsert === true;
  if (isStlLocked()) setSectionReadOnly('stl', true); // the rows were rebuilt enabled: put the job-timeline lock back (the one mechanism)
  const g = byId('stlGhost'); if (g) g.checked = ghostState.visible;
  const legend = byId('stlLegend');
  if (legend && !legend.childElementCount) {
    for (const [k, text] of LEGEND) legend.appendChild(el('span', { class: 'stl-legend-item' }, [el('i', { style: `background:${hex(STL_GHOST_COLOURS[k])};` }), document.createTextNode(text)]));
  }
  const total = totalStoredTris(recs);
  const t = byId('stlTotal');
  if (t) {
    t.hidden = !recs.length;
    t.textContent = total > STL_WARN_TOTAL_TRIS
      ? `⚠ ${total.toLocaleString()} triangles stored in this project. A very large project may not fit the browser's storage: lower the Stored detail of some Meshes.`
      : `${total.toLocaleString()} triangles stored in this project.`;
    t.classList.toggle('stl-error', total > STL_WARN_TOTAL_TRIS);
  }
}

/** The STL add sheet (STL_LIBRARIES): the panel's 'Browse 3D libraries…' and the layer stack's '+ Add layer > STL relief'
 *  open the same one. */
export function openStlAddSheet() {
  return openStlLibrarySheet({ libraries: STL_LIBRARIES, onPick: (tile, lib, opts) => addStlFromLibrary(tile, lib, opts),
    onFile: () => byId('stlFile')?.click() }); // the panel's own file input (it sits parked while no Mesh card shows it)
}

/** Wire the panel. `hooks.onChange`: rebuild the surface; `hooks.refreshGhosts`: redraw the ghosts only. */
export function bindStlPanel(hooks = {}) {
  _hooks = { onChange: hooks.onChange || (() => {}), refreshGhosts: hooks.refreshGhosts || (() => {}) };
  byId('stlAdd')?.addEventListener('click', () => byId('stlFile')?.click());
  byId('stlFile')?.addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; importFile(f); });
  byId('stlReimport')?.addEventListener('click', () => byId('stlReimportFile')?.click());
  byId('stlReimportFile')?.addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; importFile(f, { reimport: true }); });
  byId('stlRemove')?.addEventListener('click', () => { const r = activeStlLayer(); if (r) removeStlLayer(r.id); });
  byId('stlSnap')?.addEventListener('click', () => { snapStlBase(); syncStlPanel(); });
  byId('stlCentre')?.addEventListener('click', () => { centreStl(); syncStlPanel(); });
  byId('stlDetail')?.addEventListener('change', (e) => setStoredDetail(e.target.value));
  // the slider: the box follows live while dragging; the re-store (a decimate, ~100 ms+) runs on release only
  byId('stlDetailSlider')?.addEventListener('input', (e) => { const b = byId('stlDetail'); if (b) b.value = e.target.value; });
  byId('stlDetailSlider')?.addEventListener('change', (e) => setStoredDetail(e.target.value));
  byId('stlBrowseSi')?.addEventListener('click', () => openStlAddSheet());
  for (const b of STL_CROP_EDGE_BOXES) byId(b.id)?.addEventListener('change', (e) => { setStlCropEdge(b.key, e.target.checked); syncStlPanel(); });
  byId('stlGhost')?.addEventListener('change', (e) => { ghostState.visible = !!e.target.checked; _hooks.refreshGhosts(); });
  // (a card's header -- open / close, its Stamp box, its trash -- is the layer stack's: main/layer-stack.js calls
  // toggleStlCard / setStlEnabled / removeStlLayer)
  for (const a of STL_ACTIONS) byId(a.id)?.addEventListener('click', () => a.run()); // each run writes, commits and re-syncs
  if (typeof document !== 'undefined') document.addEventListener('stlStockChanged', onStlStockChanged); // one listener (same function)
  for (const c of STL_CONTROLS) {
    if (c.kind === 'slider') {
      const s = byId(`stl_${c.id}Slider`), n = byId(`stl_${c.id}`);
      s?.addEventListener('input', (e) => { if (n) n.value = e.target.value; setStlField(c.id, e.target.value); });
      n?.addEventListener('change', (e) => { setStlField(c.id, e.target.value); syncStlPanel(); }); // the box then shows what the record holds
    } else {
      for (const b of document.querySelectorAll(`#stl_${c.id} [data-stl-choice]`)) {
        b.addEventListener('click', () => { setStlField(c.id, b.getAttribute('data-stl-choice').split(':')[1]); syncStlPanel(); });
      }
    }
  }
  syncStlPanel();
}

/** Test / host hook. */
export function _resetStlPanelForTests() { _active = null; _open = null; _groupOpen = null; try { localStorage.removeItem(STL_GROUP_OPEN_KEY); } catch (_) { /* none */ } _originals.clear(); _fitAfterBuild.clear(); _hooks = { onChange: () => {}, refreshGhosts: () => {} }; _resetLocalModelsForTests(); }
