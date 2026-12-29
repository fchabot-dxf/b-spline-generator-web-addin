/**
 * MESH-SAVE-IDB (STL review bug 1, reproduced: the browser auto-save silently stopped after ~8 Meshes). Each Mesh at 50k
 * triangles added ~0.6 M characters to the localStorage session copy; the 9th threw QuotaExceededError (console only) and
 * every later change was lost on reload. Now the session copy holds `{ ref: h }` for each stored Mesh / height raster and
 * the blob lives ONCE in IndexedDB under the same h (core/blob-store.js, the undo history's declared table); boot reads them
 * back before the board is built (prepareLastSession, then the synchronous loadLastSession). A save that fails anyway shows a
 * message once. Real state.js save / restore, real Mesh panel adds, real stamp passes; IndexedDB is an in-memory fake
 * (tests/helpers/fake-indexeddb.js) and localStorage gets a quota scaled to the test meshes (LIMIT below).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import {
  P, DEFAULT, saveLastSession, loadLastSession, prepareLastSession, persistableP, SESSION_TOO_BIG_MESSAGE, SESSION_UNREAD_MESSAGE, _resetSessionTooBigForTests,
} from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { _resetSessionBlobsForTests, SESSION_BLOB_IDB } from '../bspline-frame-builder/b-spline-gen/html/core/blob-store.js';
import { startHistoryAt, globalHistoryLog, globalRedoLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import {
  renderStlPanel, bindStlPanel, addStlFromSoup, removeStlLayer, _resetStlPanelForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import { _resetStlCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import { _collectStampPasses } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { applyStampLayers } from '../bspline-frame-builder/b-spline-gen/html/core/engine/apply-stamp-layers.js';
import { installFakeIndexedDB } from './helpers/fake-indexeddb.js';

const KEY = 'splineGenLastSession';
// the browser's ~5 M characters, scaled to these meshes (~90 k characters each): 6 fit inline, the 7th does not
const LIMIT = 600_000;
const tri = (a, b, c) => [...a, ...b, ...c];
function gridSoup(n, seed) { // a bumpy tile, a different relief per seed (a different content hash)
  const t = [], z = (i, j) => 0.3 * Math.sin(i * (0.5 + 0.07 * seed)) * Math.cos(j * 0.5) + 0.02 * i + 0.01 * seed;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    t.push(tri([i, j, z(i, j)], [i + 1, j, z(i + 1, j)], [i + 1, j + 1, z(i + 1, j + 1)]), tri([i, j, z(i, j)], [i + 1, j + 1, z(i + 1, j + 1)], [i, j + 1, z(i, j + 1)]));
  }
  return Float32Array.from(t.flat());
}
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const NX = 36, NZ = 46;
const stampedHash = () => sha(applyStampLayers(new Float32Array(NX * NZ).fill(0.4), _collectStampPasses(NX, NZ), NX, NZ));
const $ = (id) => document.getElementById(id);

let fake, writes, quotaOn = true, failSession = false;
const origSetItem = Storage.prototype.setItem;
beforeAll(() => {
  // one spy for the file (a second spyOn after mockRestore does not re-attach -- tests/session-save-coalesce.test.js)
  writes = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) {
    if (k === KEY && failSession) throw new DOMException('forced', 'QuotaExceededError');
    if (quotaOn) {
      let used = 0;
      for (let i = 0; i < this.length; i++) { const kk = this.key(i); if (kk !== k) used += kk.length + (this.getItem(kk) || '').length; }
      if (used + k.length + String(v).length > LIMIT) throw new DOMException('quota', 'QuotaExceededError');
    }
    return origSetItem.call(this, k, v);
  });
});
afterAll(() => { writes.mockRestore(); });

const saved = {};
let clock = 0;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2030, 0, 1) + (++clock) * 3600e3); // core/toast.js dedupes one text inside 1.5 s: each test its own hour
  fake = installFakeIndexedDB();
  _resetSessionBlobsForTests();
  _resetSessionTooBigForTests();
  localStorage.clear();
  quotaOn = true; failSession = false;
  Object.assign(saved, { stl: P.stlLayers, w: P.widthIn, h: P.heightIn });
  P.widthIn = 7; P.heightIn = 9;
  P.stlLayers = DEFAULT.stlLayers;
  document.body.innerHTML = '<div id="stlLayerBody"></div>';
  _resetStlPanelForTests();
  _resetStlCachesForTests();
  renderStlPanel($('stlLayerBody'));
  bindStlPanel({});
  globalHistoryLog.length = 0; globalRedoLog.length = 0;
});
afterEach(async () => {
  await vi.advanceTimersByTimeAsync(5000); // pending writes / saves / garbage runs land inside this test
  DEFAULT.stlLayers.length = 0;
  P.stlLayers = saved.stl; P.widthIn = saved.w; P.heightIn = saved.h;
  globalHistoryLog.length = 0; globalRedoLog.length = 0;
  fake.uninstall();
  vi.useRealTimers();
});

/** A fresh page: only localStorage and IndexedDB survive; the board starts at the defaults and boots from the session copy. */
async function reload() {
  _resetSessionBlobsForTests();
  _resetStlCachesForTests();
  P.stlLayers = [];
  const ready = prepareLastSession();
  await vi.advanceTimersByTimeAsync(50);
  await ready;
  return loadLastSession();
}
const addMeshes = (n) => { for (let i = 0; i < n; i++) addStlFromSoup(gridSoup(60, i), `m${i}`); };
const toasts = () => [...document.querySelectorAll('#cpmToastHost > div')].map((d) => d.textContent);

describe('10 Meshes survive a reload', () => {
  it('saved, the session copy stays small and the reload brings back all 10 with the same heights', async () => {
    addMeshes(10);
    const meshTotal = P.stlLayers.reduce((n, l) => n + JSON.stringify(l.mesh).length, 0);
    expect(meshTotal).toBeGreaterThan(LIMIT); // inline, these could never fit
    const before = stampedHash();
    const meshes = P.stlLayers.map((l) => JSON.stringify(l.mesh));
    saveLastSession();
    await vi.advanceTimersByTimeAsync(1000); // the IndexedDB writes land, the session is saved again with refs
    const raw = localStorage.getItem(KEY);
    expect(raw).not.toBeNull(); // the live build: the one save threw QuotaExceededError, nothing was kept
    expect(raw.length).toBeLessThan(meshTotal / 10);
    expect(JSON.parse(raw).P.stlLayers.every((l) => l.mesh && typeof l.mesh.ref === 'string' && !('pos' in l.mesh))).toBe(true);
    expect(fake.store(SESSION_BLOB_IDB.name, SESSION_BLOB_IDB.store).size).toBe(10);

    expect(await reload()).toBe(true);
    expect(P.stlLayers.length).toBe(10);
    expect(P.stlLayers.map((l) => JSON.stringify(l.mesh))).toEqual(meshes);
    expect(stampedHash()).toBe(before);
    expect(toasts()).toEqual([]);
  });

  it('a session saved by the live build (Meshes inline) restores identically, and the next save moves them out', async () => {
    addMeshes(3);
    const before = stampedHash();
    const meshes = P.stlLayers.map((l) => JSON.stringify(l.mesh));
    // exactly the live build's copy: the whole persistable P, Meshes inline
    localStorage.setItem(KEY, JSON.stringify({ P: persistableP(), preDelta: null, postDelta: null, extraThickenThinMask: null, dirty: false }));
    const inlineLen = localStorage.getItem(KEY).length;

    expect(await reload()).toBe(true);
    expect(P.stlLayers.length).toBe(3);
    expect(P.stlLayers.map((l) => JSON.stringify(l.mesh))).toEqual(meshes);
    expect(stampedHash()).toBe(before);

    saveLastSession();
    await vi.advanceTimersByTimeAsync(1000);
    expect(localStorage.getItem(KEY).length).toBeLessThan(inlineLen / 5);
    expect(await reload()).toBe(true);
    expect(P.stlLayers.map((l) => JSON.stringify(l.mesh))).toEqual(meshes);
  });
});

describe('a save that fails anyway is reported, once', () => {
  it('a forced quota error shows the message (one toast for repeated failures)', async () => {
    failSession = true;
    saveLastSession();
    saveLastSession();
    expect(toasts()).toEqual([SESSION_TOO_BIG_MESSAGE]);
    expect(SESSION_TOO_BIG_MESSAGE).toMatch(/too big to keep in the browser/);
  });

  it('IndexedDB refusing the Meshes: the inline copy no longer fits and the message shows after the retry', async () => {
    fake.failPut(() => true);
    addMeshes(10);
    saveLastSession(); // the writes are in flight: no message yet
    expect(toasts()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000); // they fail, the save runs again (inline), still too big
    expect(toasts()).toEqual([SESSION_TOO_BIG_MESSAGE]);
  });
});

describe('garbage', () => {
  it('a removed Mesh leaves IndexedDB once neither the session nor undo refers to it', async () => {
    addMeshes(4);
    saveLastSession();
    await vi.advanceTimersByTimeAsync(1000);
    const store = fake.store(SESSION_BLOB_IDB.name, SESSION_BLOB_IDB.store);
    expect(store.size).toBe(4);
    const gone = P.stlLayers[1];
    removeStlLayer(gone.id);
    startHistoryAt('Loaded'); // the undo history no longer holds the removed one
    saveLastSession();
    await vi.advanceTimersByTimeAsync(SESSION_BLOB_IDB.gcDelayMs + 500);
    expect(store.size).toBe(3);
    expect([...store.keys()].some((k) => k.endsWith(gone.mesh.h))).toBe(false);
    expect(await reload()).toBe(true);
    expect(P.stlLayers.length).toBe(3);
  });
});

describe('boot time limit: an IndexedDB that never answers', () => {
  it('the boot goes on after the limit, the message shows once, the stored copy (with its refs) is never written over', async () => {
    addMeshes(2);
    saveLastSession();
    await vi.advanceTimersByTimeAsync(1000);
    const stored = localStorage.getItem(KEY);
    expect(JSON.parse(stored).P.stlLayers.every((l) => l.mesh && typeof l.mesh.ref === 'string')).toBe(true);
    const blobsBefore = fake.store(SESSION_BLOB_IDB.name, SESSION_BLOB_IDB.store).size;

    // a fresh page whose IndexedDB never fires success OR error (Fred's iPad: iOS private / low storage, a stuck upgrade)
    const working = globalThis.indexedDB;
    globalThis.indexedDB = { open: () => ({}), deleteDatabase: () => ({}) };
    _resetSessionBlobsForTests();
    _resetStlCachesForTests();
    P.stlLayers = [];
    let done = false;
    const ready = prepareLastSession().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(SESSION_BLOB_IDB.bootTimeoutMs - 100);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
    await ready;
    expect(SESSION_BLOB_IDB.bootTimeoutMs).toBe(3000);
    expect(loadLastSession()).toBe(true); // the boot builds with what it has
    expect(toasts()).toEqual([SESSION_UNREAD_MESSAGE]);

    // edits on this page never write over the copy whose blobs a reload can still read
    P.widthIn = 8;
    saveLastSession();
    await vi.advanceTimersByTimeAsync(5000);
    expect(localStorage.getItem(KEY)).toBe(stored);
    expect(toasts()).not.toContain(SESSION_TOO_BIG_MESSAGE); // a held save is not a failed one (the first toast has faded by now)

    // the reload with a working IndexedDB gets everything back (nothing was deleted)
    globalThis.indexedDB = working;
    expect(fake.store(SESSION_BLOB_IDB.name, SESSION_BLOB_IDB.store).size).toBe(blobsBefore);
    _resetSessionTooBigForTests();
    expect(await reload()).toBe(true);
    expect(P.stlLayers.length).toBe(2);
    expect(P.stlLayers.every((l) => typeof l.mesh.pos === 'string')).toBe(true);
  });
});
