/**
 * stl/import-pipeline.js -- MESH-WORKER (2026-12-27): THE heavy part of adding a Mesh, as one pure function, so it can run in a
 * Web Worker (core/stl/import.worker.js) as well as inline (core/stl/import-client.js falls back to it). No DOM, no app state.
 *
 *   prepareStlMesh({ buf | soup | mesh, storedDetail, crop }, onStep) ->
 *     { original, stored, storedDetail, storedTris, origTris, bounds, health, crop: null | { full, fullBounds, capped, openLoops } }
 *
 * The steps are exactly the ones core/stl/layer.js createStlLayer and main/stl-panel.js addStlFromSoup ran inline before
 * (parse, weld, crop, reduce, health, encode), in the same order, on the same functions: the result is bit for bit the same
 * wherever it runs (measured on phone profile, 2026-12-27: a 1M-triangle STL froze the page 4.4 s inline -- health 2.4 s,
 * reduce 1.4 s, weld 0.4 s; .evidence/mesh-worker/).
 * MESH_IMPORT_STEPS is the one list of steps; the loading card names the running one (core/loading-signal.js 'stl' ctx.step).
 */
import { parseStl } from './parse.js';
import { indexMesh, decimate, encodeMesh, meshBounds, meshHealth } from './mesh.js';
import { cropMesh, isFullCropBox } from './crop.js';

export const STL_STORED_DETAIL_DEFAULT = 50000; // re-exported by core/stl/layer.js (its one home is here: the worker reads it)
export const STL_NO_TRIANGLES_MESSAGE = 'The Mesh has no usable triangles.';

/** The steps, in order; `label` is what the loading card adds after "reading the STL: ". */
export const MESH_IMPORT_STEPS = Object.freeze([
  Object.freeze({ id: 'parse', label: 'reading the file' }),
  Object.freeze({ id: 'weld', label: 'joining the triangles' }),
  Object.freeze({ id: 'crop', label: 'cropping' }),
  Object.freeze({ id: 'reduce', label: 'reducing the detail' }),
  Object.freeze({ id: 'health', label: 'checking for holes' }),
  Object.freeze({ id: 'encode', label: 'packing' }),
]);
export const meshImportStepLabel = (id) => MESH_IMPORT_STEPS.find((s) => s.id === id)?.label || '';

/**
 * @param {{ buf?: ArrayBuffer|Uint8Array, soup?: Float32Array, mesh?: {positions, indices}, storedDetail?: number, crop?: object|null }} input
 *   buf: an STL file's bytes (parsed here); soup: a triangle soup (a GLB / library model); mesh: an already welded mesh (used as is).
 *   crop: a box (fractions of the model's own box, core/stl/crop.js): the welded model is CUT to it before it is stored.
 * @param {(stepId: string) => void} [onStep] called as each step starts
 */
export function prepareStlMesh(input, onStep = () => {}) {
  const { buf = null, mesh = null, crop = null } = input || {};
  const storedDetail = input && input.storedDetail != null ? input.storedDetail : STL_STORED_DETAIL_DEFAULT;
  let soup = input ? input.soup : null;
  if (!mesh && buf) { onStep('parse'); soup = parseStl(buf).soup; }
  let original = mesh;
  let cut = null;
  if (!original) { onStep('weld'); original = indexMesh(soup); }
  if (crop && !isFullCropBox(crop)) {
    onStep('crop');
    const full = original;
    const c = cropMesh(full, crop);
    cut = { full, fullBounds: meshBounds(full.positions), capped: c.capped, openLoops: c.openLoops };
    original = c.mesh;
  }
  if (!(original.indices.length > 0)) throw new Error(STL_NO_TRIANGLES_MESSAGE);
  onStep('reduce');
  const reduced = decimate(original, storedDetail);
  onStep('health');
  const health = meshHealth(original);
  onStep('encode');
  return {
    original,
    stored: encodeMesh(reduced),
    storedDetail,
    storedTris: reduced.indices.length / 3,
    origTris: original.indices.length / 3,
    bounds: meshBounds(original.positions), // the original's box (core/stl/layer.js fitUnitInBounds: the first size)
    health,
    crop: cut,
  };
}

/** The ArrayBuffers a prepared result can hand over without a copy (each once: a transfer list must not repeat one). */
export function preparedTransferables(out) {
  const list = [];
  const add = (a) => { if (a && a.buffer instanceof ArrayBuffer && !list.includes(a.buffer)) list.push(a.buffer); };
  if (out && out.original) { add(out.original.positions); add(out.original.indices); }
  if (out && out.crop && out.crop.full) { add(out.crop.full.positions); add(out.crop.full.indices); }
  return list;
}

/**
 * The worker's one message handler (core/stl/import.worker.js wires it to self; a test's fake worker calls it directly).
 * In:  { id, op: 'ping' } | { id, op: 'prepare', input }
 * Out: { id, pong: true } | { id, step } (progress) | { id, ok: true, out } (with its transfer list) | { id, ok: false, message }
 */
export function handleMeshImportMessage(data, post) {
  const { id, op, input } = data || {};
  if (op === 'ping') { post({ id, pong: true }); return; }
  if (op !== 'prepare') { post({ id, ok: false, message: `Unknown Mesh import request ${op}.` }); return; }
  let out;
  try {
    out = prepareStlMesh(input, (step) => post({ id, step }));
  } catch (e) {
    post({ id, ok: false, message: String((e && e.message) || e) });
    return;
  }
  post({ id, ok: true, out }, preparedTransferables(out));
}
