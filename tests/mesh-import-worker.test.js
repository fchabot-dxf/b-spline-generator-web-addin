/**
 * MESH-WORKER (2026-12-27): a big Mesh is read in a Web Worker (core/stl/import-client.js + core/stl/import.worker.js run
 * core/stl/import-pipeline.js prepareStlMesh), so the page stays live while it is welded, reduced and checked. These tests inject a
 * fake worker that runs the real worker handler on a structured clone (as a real worker gets it), and check:
 *  - the panel's file insert and the library insert go through the worker, the bytes / soup TRANSFERRED (not copied);
 *  - the result is bit for bit the inline one, and the stored record + the stamp are the ones main (e3e7bd04) made for the same
 *    file (pins measured on main with the inline code): saved boards are unchanged;
 *  - the loading card names the running step; no Worker / a worker that cannot start = the same work inline.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  renderStlPanel, bindStlPanel, addStlFromBuffer, addStlFromSoup, addStlFromLibrary, _resetStlPanelForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import { SMK_SOURCE } from '../bspline-frame-builder/b-spline-gen/html/core/stl/smk.js';
import { stlPass, _resetStlCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import { prepareStlMesh, handleMeshImportMessage } from '../bspline-frame-builder/b-spline-gen/html/core/stl/import-pipeline.js';
import { prepareStlMeshAsync, setMeshImportWorkerFactory } from '../bspline-frame-builder/b-spline-gen/html/core/stl/import-client.js';
import { currentLoadingStage } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import { mountLayerStack } from './helpers/layer-stack-mount.js';

// a 64,800-triangle dome with ripples (an open surface): above the 50,000 stored detail, so the reduce step really runs
function domeSoup(n) {
  const out = new Float32Array(n * n * 2 * 9); let o = 0;
  const z = (x, y) => Math.sqrt(Math.max(0, 1.2 - x * x - y * y)) * 0.8 + 0.05 * Math.sin(7 * x) * Math.cos(5 * y);
  const pt = (i, j) => { const x = -1 + 2 * i / n, y = -1 + 2 * j / n; return [x * 3, y * 3, z(x, y)]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
    for (const v of [a, b, c, a, c, d]) { out[o++] = v[0]; out[o++] = v[1]; out[o++] = v[2]; }
  }
  return out;
}
function binaryStl(soup) {
  const n = soup.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) dv.setFloat32(84 + t * 50 + 12 + k * 4, soup[t * 9 + k], true);
  return buf;
}
// MEASURED on main e3e7bd04 (inline createStlLayer, board 12 x 16, grid 61 x 81) for domeSoup(180):
const MAIN_PIN = {
  h: '1o16x6y', nv: 25195, nt: 49777, origTris: 64800, storedTris: 49777, unitIn: 1,
  health: { triangles: 64800, vertices: 32761, openEdges: 720, nonManifoldEdges: 0, boundaryLoops: 1, components: 1 },
  body: '1279ay6',
};
const GRID = { nx: 61, nz: 81, widthIn: 12, heightIn: 16 };
const bodyHash = (rec) => {
  _resetStlCachesForTests();
  const b = stlPass({ ...rec, id: 'x' }, GRID).mask.body;
  let h = 2166136261; const u = new Uint32Array(b.buffer, b.byteOffset, b.length);
  for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
};
const sameBytes = (a, b) => a.length === b.length && Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));

/** A worker-like object running the REAL handler on a structured clone (the transfer list detaches the sender's buffers, as a
 *  real postMessage does). `log` gets every request; `opts.hold` (a promise) delays the final answer; `opts.failPing` /
 *  `opts.crashOnPrepare` fire onerror instead. */
function fakeWorker(log, opts = {}) {
  return () => {
    const w = {
      onmessage: null, onerror: null, terminated: false,
      postMessage(msg, transfer = []) {
        log.push({ op: msg.op, transfer: [...transfer], sizes: transfer.map((b) => b.byteLength) });
        const data = structuredClone(msg, { transfer });
        setTimeout(async () => {
          if (opts.failPing || (opts.crashOnPrepare && data.op === 'prepare')) { w.onerror && w.onerror({ message: 'boom' }); return; }
          const answers = [];
          handleMeshImportMessage(data, (out, tr = []) => answers.push(structuredClone(out, { transfer: tr })));
          for (const a of answers) {
            if (a.ok !== undefined && opts.hold) await opts.hold;
            if (!w.terminated) w.onmessage && w.onmessage({ data: a });
          }
        }, 0);
      },
      terminate() { w.terminated = true; },
    };
    log.workers = (log.workers || 0) + 1;
    return w;
  };
}

const $ = (id) => document.getElementById(id);
const pick = (fileObj) => { const inp = $('stlFile'); Object.defineProperty(inp, 'files', { value: [fileObj], configurable: true }); inp.dispatchEvent(new Event('change')); };
const saved = {};
beforeEach(() => {
  Object.assign(saved, { stl: P.stlLayers, w: P.widthIn, h: P.heightIn, fit: P.stlFitOnInsert });
  P.widthIn = 12; P.heightIn = 16; delete P.stlLayers; P.stlFitOnInsert = false;
  _resetStlCachesForTests(); _resetStlPanelForTests();
  document.body.innerHTML = '<div id="loading-stage" hidden><span class="loading-stage-text"></span></div><div id="stlLayerBody"></div>';
  renderStlPanel($('stlLayerBody')); bindStlPanel({}); mountLayerStack();
});
afterEach(() => {
  setMeshImportWorkerFactory(); // the real one back (no Worker here: inline)
  if (saved.stl === undefined) delete P.stlLayers; else P.stlLayers = saved.stl;
  P.widthIn = saved.w; P.heightIn = saved.h; P.stlFitOnInsert = saved.fit;
});
const added = () => vi.waitFor(() => { if (!(P.stlLayers || []).length) throw new Error('not yet'); return P.stlLayers[P.stlLayers.length - 1]; }, { timeout: 20000, interval: 10 });

describe('MESH-WORKER: a Mesh file is read in the import worker', () => {
  it('the panel\'s Add Mesh sends the file to the worker, TRANSFERRED (the page\'s copy is handed over), and stores main\'s record', async () => {
    const log = [];
    setMeshImportWorkerFactory(fakeWorker(log));
    const buf = binaryStl(domeSoup(180));
    const size = buf.byteLength;
    pick({ name: 'dome.stl', arrayBuffer: async () => buf });
    const rec = await added();
    expect(log.map((m) => m.op)).toEqual(['ping', 'prepare']);
    expect(log[1].transfer).toContain(buf);
    expect(log[1].sizes).toEqual([size]);
    expect(buf.byteLength).toBe(0); // detached: moved, not copied
    expect(rec.name).toBe('dome');
    expect({ h: rec.mesh.h, nv: rec.mesh.nv, nt: rec.mesh.nt, origTris: rec.origTris, storedTris: rec.storedTris, unitIn: rec.unitIn, health: rec.health, body: bodyHash(rec) })
      .toEqual(MAIN_PIN);
    expect($('stlStatus').hidden).toBe(true);
  });

  it('the worker\'s result is the inline one bit for bit (stored record, health, the welded original kept in memory)', async () => {
    const inline = prepareStlMesh({ buf: binaryStl(domeSoup(180)) });
    setMeshImportWorkerFactory(fakeWorker([]));
    const viaWorker = await prepareStlMeshAsync({ buf: binaryStl(domeSoup(180)) });
    expect(viaWorker.stored).toEqual(inline.stored);
    expect(viaWorker.stored.h).toBe(MAIN_PIN.h);
    expect(viaWorker.health).toEqual(inline.health);
    expect([viaWorker.origTris, viaWorker.storedTris, viaWorker.storedDetail]).toEqual([inline.origTris, inline.storedTris, inline.storedDetail]);
    expect(sameBytes(viaWorker.original.positions, inline.original.positions)).toBe(true);
    expect(sameBytes(viaWorker.original.indices, inline.original.indices)).toBe(true);
    expect(viaWorker.original.positions).toBeInstanceOf(Float32Array);
    expect(viaWorker.original.indices).toBeInstanceOf(Uint32Array);
  });

  it('the library insert (an SMK STL, cropped, laid flat) goes through the worker too: the same record as the inline add', async () => {
    const box = { x: [0.1, 0.9], y: [0, 0.8], z: [0, 1] };
    const log = [];
    setMeshImportWorkerFactory(fakeWorker(log));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(binaryStl(domeSoup(120)), { status: 200 })));
    try {
      const rec = await addStlFromLibrary({ id: 'KMS1', title: 'Relief', stlUrl: 'https://example.test/relief.stl' }, SMK_SOURCE, { crop: box });
      expect(rec).not.toBeNull();
      expect(log.map((m) => m.op)).toEqual(['ping', 'prepare']);
      expect(log[1].transfer).toHaveLength(1); // the downloaded soup's buffer
      setMeshImportWorkerFactory(null);
      const inline = addStlFromSoup(domeSoup(120), 'Relief', { source: rec.source, orient: SMK_SOURCE.orient, crop: rec.crop.box });
      expect(rec.mesh).toEqual(inline.mesh);
      expect(rec.crop).toEqual(inline.crop);
      expect(rec.rotation).toEqual(inline.rotation); // laid flat by the WHOLE model (the worker hands the uncropped mesh back)
      expect([rec.health, rec.unitIn, rec.origTris, rec.storedTris]).toEqual([inline.health, inline.unitIn, inline.origTris, inline.storedTris]);
    } finally { vi.unstubAllGlobals(); }
  });

  it('the loading card names the step the worker is on, and stays up until the Mesh is in', async () => {
    let release;
    const hold = new Promise((r) => { release = r; });
    setMeshImportWorkerFactory(fakeWorker([], { hold }));
    pick({ name: 'dome.stl', arrayBuffer: async () => binaryStl(domeSoup(60)) });
    await vi.waitFor(() => { if (!/: packing$/.test(currentLoadingStage()?.text || '')) throw new Error('no step yet'); }, { timeout: 5000, interval: 5 });
    expect(currentLoadingStage()).toMatchObject({ id: 'stl', text: 'Computing - reading the Mesh: packing', surface: 'card' });
    expect(P.stlLayers ?? []).toHaveLength(0);
    release();
    await added();
  });

  it('no Worker (node, tests) or a worker that cannot start: the same work inline, nothing handed over', async () => {
    for (const factory of [null, fakeWorker([], { failPing: true })]) {
      delete P.stlLayers; _resetStlPanelForTests(); renderStlPanel($('stlLayerBody')); bindStlPanel({}); mountLayerStack();
      setMeshImportWorkerFactory(factory);
      const buf = binaryStl(domeSoup(180));
      pick({ name: 'dome.stl', arrayBuffer: async () => buf });
      const rec = await added();
      expect(buf.byteLength).toBeGreaterThan(0);
      expect(rec.mesh.h).toBe(MAIN_PIN.h);
      expect(rec.health).toEqual(MAIN_PIN.health);
    }
  });

  it('a worker that dies mid-read: the panel says so and adds nothing', async () => {
    setMeshImportWorkerFactory(fakeWorker([], { crashOnPrepare: true }));
    pick({ name: 'dome.stl', arrayBuffer: async () => binaryStl(domeSoup(20)) });
    await vi.waitFor(() => { if ($('stlStatus').hidden) throw new Error('no message yet'); }, { timeout: 5000, interval: 5 });
    expect($('stlStatus').textContent).toMatch(/^Could not read dome\.stl: The Mesh could not be read in the background/);
    expect(P.stlLayers ?? []).toHaveLength(0);
  });

  it('the synchronous adds (tests, Re-import from a buffer) still make main\'s record inline', () => {
    const rec = addStlFromBuffer(binaryStl(domeSoup(180)), 'dome.stl');
    expect([rec.mesh.h, bodyHash(rec)]).toEqual([MAIN_PIN.h, MAIN_PIN.body]);
  });
});

describe('MESH-WORKER: the worker module itself', () => {
  it('answers the ping, then a prepare with the result and its buffers in the transfer list', async () => {
    const posted = [];
    vi.stubGlobal('self', { postMessage: (msg, transfer) => posted.push({ msg, transfer }) });
    try {
      await import('../bspline-frame-builder/b-spline-gen/html/core/stl/import.worker.js');
      const s = globalThis.self;
      expect(typeof s.onmessage).toBe('function');
      s.onmessage({ data: { id: 0, op: 'ping' } });
      expect(posted[0].msg).toEqual({ id: 0, pong: true });
      s.onmessage({ data: { id: 7, op: 'prepare', input: { buf: binaryStl(domeSoup(30)) } } });
      const steps = posted.filter((p) => p.msg.step).map((p) => p.msg.step);
      expect(steps).toEqual(['parse', 'weld', 'reduce', 'health', 'encode']);
      const done = posted.find((p) => p.msg.ok);
      expect(done.msg.id).toBe(7);
      expect(done.transfer).toEqual([done.msg.out.original.positions.buffer, done.msg.out.original.indices.buffer]);
      s.onmessage({ data: { id: 8, op: 'prepare', input: { buf: new Uint8Array(300).fill(9).buffer } } });
      expect(posted[posted.length - 1].msg).toEqual({ id: 8, ok: false, message: 'This is not an STL file (not binary STL, and no "solid" header).' });
    } finally { vi.unstubAllGlobals(); }
  });
});
