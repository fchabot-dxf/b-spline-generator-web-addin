/**
 * stl/import-client.js -- MESH-WORKER (2026-12-27): run the Mesh import's heavy part (core/stl/import-pipeline.js prepareStlMesh)
 * in the Web Worker core/stl/import.worker.js, so a big file no longer freezes the page (phone profile, 1M triangles: 4.4 s
 * frozen inline). The file's bytes / the soup are TRANSFERRED to the worker and the welded mesh back (no copies).
 *
 * One worker, started on demand and stopped once it has nothing left to do (its memory goes with it). Before the first job a
 * ping proves the module worker really loaded (an old browser that cannot run a module worker errors on the ping, before
 * anything is transferred); no worker at all (Worker undefined: node / vitest, or the ping failed) = the same function inline.
 * The result is the same object either way (the same code on the same numbers).
 */
import { prepareStlMesh } from './import-pipeline.js';

export const MESH_IMPORT_WORKER_URL = new URL('./import.worker.js', import.meta.url);
/** How long the first ping may take before the worker is given up for the session (the job then runs inline). */
export const MESH_WORKER_PING_MS = 15000;

const defaultFactory = () => (typeof Worker === 'function' ? new Worker(MESH_IMPORT_WORKER_URL, { type: 'module' }) : null);
let _factory = defaultFactory;
let _unavailable = false; // the ping failed once: inline for the rest of the session
let _w = null;            // { worker, ready: Promise<boolean> }
let _seq = 0;
const _jobs = new Map();  // job id -> { resolve, reject, onStep }

/** Tests: a factory returning a worker-like object ({ postMessage, terminate, onmessage, onerror }), or null = no worker (inline).
 *  No argument = the real one back. */
export function setMeshImportWorkerFactory(factory) {
  stopWorker(new Error('The Mesh import worker was replaced.'));
  _factory = factory === undefined ? defaultFactory : factory;
  _unavailable = false;
}

function stopWorker(err) {
  const w = _w;
  _w = null;
  if (w) { try { w.worker.terminate(); } catch (_) { /* already gone */ } }
  for (const [, job] of _jobs) job.reject(err);
  _jobs.clear();
}

function onWorkerMessage(e) {
  const d = (e && e.data) || {};
  if (d.pong) return; // the ping's own listener reads it
  const job = _jobs.get(d.id);
  if (!job) return;
  if (d.step) { try { job.onStep(d.step); } catch (_) { /* a progress hook never breaks the import */ } return; }
  _jobs.delete(d.id);
  if (d.ok) job.resolve(d.out); else job.reject(new Error(d.message));
  if (!_jobs.size) stopWorker(null); // nothing left: its memory goes with it
}

/** The running worker once it answered the ping, or null (none / failed: run inline). */
async function readyWorker() {
  if (_unavailable) return null;
  if (!_w) {
    let worker = null;
    try { worker = _factory ? _factory() : null; } catch (_) { worker = null; }
    if (!worker) { _unavailable = true; return null; }
    const entry = { worker, ready: null };
    entry.ready = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), MESH_WORKER_PING_MS);
      worker.onmessage = (e) => {
        if (e && e.data && e.data.pong) { clearTimeout(timer); resolve(true); return; }
        onWorkerMessage(e);
      };
      worker.onerror = (ev) => {
        clearTimeout(timer);
        resolve(false);
        if (_w === entry) stopWorker(new Error(`The Mesh could not be read in the background: ${(ev && ev.message) || 'worker error'}`));
      };
      try { worker.postMessage({ id: 0, op: 'ping' }); } catch (_) { clearTimeout(timer); resolve(false); }
    });
    _w = entry;
  }
  const entry = _w;
  const ok = await entry.ready;
  if (!ok) {
    if (_w === entry) { _unavailable = true; stopWorker(new Error('The Mesh import worker did not start.')); }
    return null;
  }
  return _w === entry ? entry.worker : readyWorker();
}

/** The input's ArrayBuffers that move to the worker (each once; never a SharedArrayBuffer). */
function inputTransferables(input) {
  const list = [];
  const add = (a) => {
    const b = a instanceof ArrayBuffer ? a : a && a.buffer;
    if (b instanceof ArrayBuffer && !list.includes(b)) list.push(b);
  };
  if (input) { add(input.buf); add(input.soup); if (input.mesh) { add(input.mesh.positions); add(input.mesh.indices); } }
  return list;
}

/**
 * prepareStlMesh (core/stl/import-pipeline.js) off the main thread: resolves to the same object. The input's buffers are
 * transferred (the caller must not read `buf` / `soup` afterwards). `onStep(stepId)` as each step starts.
 */
export async function prepareStlMeshAsync(input, { onStep = () => {} } = {}) {
  const worker = await readyWorker();
  if (!worker) return prepareStlMesh(input, onStep);
  return new Promise((resolve, reject) => {
    const id = ++_seq;
    _jobs.set(id, { resolve, reject, onStep });
    try {
      worker.postMessage({ id, op: 'prepare', input }, inputTransferables(input));
    } catch (_) {
      // nothing was sent (a buffer that cannot be transferred): the same work inline
      _jobs.delete(id);
      if (!_jobs.size) stopWorker(null);
      try { resolve(prepareStlMesh(input, onStep)); } catch (e) { reject(e); }
    }
  });
}
