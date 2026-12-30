/**
 * blob-store.js -- THE store for a project's big content-addressed blobs (an STL mesh, a height patch's raster).
 *
 * One declared table (BLOB_STORES; its session stores are re-exported by core/history.js as UNDO_BLOB_STORES) and one mechanism
 * that reads it:
 *   - the undo history keeps each blob ONCE in memory, h -> blob (undoBlobMap; history.js swaps it for `{ ref: h }` in a
 *     snapshot and prunes the map when snapshots drop);
 *   - the browser's last-session copy (core/state.js saveLastSession) keeps each blob ONCE in IndexedDB under the same h
 *     (MESH-SAVE-IDB, review bug 1: localStorage holds ~5 M characters; at 50k triangles a Mesh is ~0.6 M, so the 9th Mesh
 *     threw QuotaExceededError and every later change was lost on reload). The session copy holds `{ ref: h }` for a blob
 *     only once IndexedDB has confirmed it (until then it stays inline, as before -- a reload never meets a ref whose blob
 *     was not written). On boot, prepareSessionBlobs reads the refs back BEFORE the board is built.
 * Saved files, cloud projects and downloads never see a ref (they go through persistableP on the live P, inline as ever).
 * A blob is stored as its JSON text, so what a restore reads back is exactly what JSON.parse of the old inline copy gave.
 */

const _isStoredMesh = (m) => !!(m && typeof m === 'object' && typeof m.h === 'string' && m.h && typeof m.pos === 'string' && typeof m.idx === 'string');
const _isStoredRaster = (m) => !!(m && typeof m === 'object' && typeof m.h === 'string' && m.h && typeof m.data === 'string' && typeof m.enc === 'string');
/** One entry per stored blob kind: the P list, the record field holding the blob, how to recognise a stored one, when two with
 *  the same h are the same content; `inner` = a list INSIDE each record whose items hold the same field (a layered height
 *  patch's `layers[i].raster`, core/height/compose.js). */
const _isOriginalRef = (m) => !!(m && typeof m === 'object' && typeof m.h === 'string' && m.h && Number.isFinite(m.nt) && !('pos' in m));
/** `keep`: 'session' (absent: the undo history's map + the session copy's IndexedDB, below) or 'device' -- MESH-SANDBOX
 *  (2026-12-27, owner: "this device only"): a Mesh's full ORIGINAL (main/stl-panel.js, the Edit base model sandbox) kept in its
 *  OWN IndexedDB store (`idbStore`) on this device; the record holds only `{ h, nt }` (its key), never the mesh: a saved file,
 *  a cloud project and the session copy stay the size they were. Read and written by putOriginal / getOriginal. */
export const BLOB_STORES = Object.freeze([
    Object.freeze({ list: 'stlLayers', field: 'mesh', isStored: _isStoredMesh,
        same: (a, b) => a.pos === b.pos && a.idx === b.idx && a.nv === b.nv && a.nt === b.nt }),
    // `fields`: a Pixel layer's SOURCE raster (main/height-panel.js layer transform, core/height/layer-place.js) -- the same kind
    // of blob, kept once in the same map
    Object.freeze({ list: 'heightLayers', field: 'raster', fields: Object.freeze(['sourceRaster']), inner: 'layers', isStored: _isStoredRaster,
        same: (a, b) => a.data === b.data && a.enc === b.enc && a.cols === b.cols && a.rows === b.rows }),
    Object.freeze({ list: 'stlLayers', field: 'original', keep: 'device', idbStore: 'originals', isStored: _isOriginalRef,
        same: (a, b) => a.h === b.h, cap: 24 }),
]);
/** The stores the undo history and the session copy swap for refs (everything but the device-only ones). */
export const SESSION_BLOB_STORES = Object.freeze(BLOB_STORES.filter((s) => s.keep !== 'device'));
/** The device store of Mesh originals (its one entry above). */
export const ORIGINAL_STORE = BLOB_STORES.find((s) => s.keep === 'device' && s.field === 'original');

/** A `{ ref: h }` stand-in of store `s` (never a stored blob itself). */
export const isBlobRef = (s, m) => !!(m && typeof m === 'object' && typeof m.ref === 'string' && !s.isStored(m) && !('pos' in m) && !('data' in m));
/** The record fields store `s` keeps blobs in: its `field`, then its `fields` (more slots of the same kind of blob, the same map). */
const _fieldsOf = (s) => (s.fields ? [s.field, ...s.fields] : [s.field]);
/** `rec` with each blob slot of store `s` (rec[field], and rec[inner][i][field], for each of its fields) through `fn`; the SAME
 *  object when none changed. */
export function mapBlobs(s, rec, fn) {
    if (!rec || typeof rec !== 'object') return rec;
    let out = rec;
    const fields = _fieldsOf(s);
    for (const f of fields) if (rec[f] !== undefined) { const n = fn(rec[f]); if (n !== rec[f]) out = { ...out, [f]: n }; }
    if (s.inner && Array.isArray(rec[s.inner])) {
        let changed = false;
        const items = rec[s.inner].map((it) => {
            if (!it || typeof it !== 'object') return it;
            let next = it;
            for (const f of fields) {
                if (it[f] === undefined) continue;
                const n = fn(it[f]);
                if (n !== it[f]) next = { ...next, [f]: n };
            }
            if (next !== it) changed = true;
            return next;
        });
        if (changed) out = { ...out, [s.inner]: items };
    }
    return out;
}
/** Each blob slot's value of store `s` in `rec` (read only). */
export function eachBlob(s, rec, visit) { mapBlobs(s, rec, (b) => { visit(b); return b; }); }
/** `p` with every blob slot of every store through `fn(s, blob)`; the SAME object when none changed. */
export function mapAllBlobs(p, fn) {
    if (!p || typeof p !== 'object') return p;
    const swapped = {};
    for (const s of SESSION_BLOB_STORES) {
        const recs = p[s.list];
        if (!Array.isArray(recs)) continue;
        let any = false;
        const next = recs.map((l) => { const n = mapBlobs(s, l, (b) => fn(s, b)); if (n !== l) any = true; return n; });
        if (any) swapped[s.list] = next;
    }
    return Object.keys(swapped).length ? { ...p, ...swapped } : p;
}

// ── the undo history's half: h -> blob in memory, one map per store (core/history.js reads and prunes it) ─────────────────
const _undoMaps = new Map(SESSION_BLOB_STORES.map((s) => [s.list, new Map()]));
export const undoBlobMap = (list) => _undoMaps.get(list);

// ── the session's half: the same blobs in IndexedDB, key `<list>:<h>` ──────────────────────────────────────────────────
// bootTimeoutMs: the longest the boot waits for IndexedDB (opening it, reading the session's blobs back). Some browsers never
// answer at all (iOS Safari / Chrome in some private or low-storage states, an upgrade stuck in another tab): the app would
// stay on the splash for ever. Past it, IndexedDB counts as broken for this page and the boot goes on with what it has.
export const SESSION_BLOB_IDB = Object.freeze({ name: 'bsplineSessionBlobs', version: 2, store: 'blobs', gcDelayMs: 3000, bootTimeoutMs: 3000 }); // v2: + the device stores (BLOB_STORES keep 'device')
/** `promise`, or a rejection after `ms` (the late answer, if any, is ignored). */
function _withTimeout(promise, ms, what) {
    let timer;
    const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(`${what}: no answer in ${ms} ms`), { timedOut: true })), ms); });
    return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}
const _key = (s, h) => `${s.list}:${h}`;
const _durable = new Set();  // keys IndexedDB has confirmed (written, or read back) -- only these become refs
const _pending = new Set();  // keys being written
const _failed = new Set();   // keys whose write failed this page session (they stay inline; never retried in a loop)
const _loaded = new Map();   // key -> blob read back by prepareSessionBlobs, for the synchronous restore
let _dbPromise = null;
let _idbBroken = false;      // open failed (no IndexedDB, private mode...): the session stays inline, as before

const _hasIdb = () => !_idbBroken && typeof indexedDB !== 'undefined' && !!indexedDB;
function _db() {
    if (!_hasIdb()) return Promise.reject(new Error('IndexedDB unavailable'));
    if (!_dbPromise) {
        _dbPromise = new Promise((resolve, reject) => {
            let req;
            try { req = indexedDB.open(SESSION_BLOB_IDB.name, SESSION_BLOB_IDB.version); } catch (e) { reject(e); return; }
            req.onupgradeneeded = () => {
                const db = req.result;
                for (const n of [SESSION_BLOB_IDB.store, ...BLOB_STORES.filter((x) => x.idbStore).map((x) => x.idbStore)]) if (!db.objectStoreNames.contains(n)) db.createObjectStore(n);
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
            req.onblocked = () => reject(new Error('IndexedDB open blocked'));
        });
        _dbPromise = _withTimeout(_dbPromise, SESSION_BLOB_IDB.bootTimeoutMs, 'IndexedDB open').catch((e) => { _idbBroken = true; _dbPromise = null; throw e; });
    }
    return _dbPromise;
}
/** One transaction: `fn(store)` returns a request or a list of them; resolves with their results once the transaction completes. */
async function _tx(mode, fn, storeName = SESSION_BLOB_IDB.store) {
    const db = await _db();
    return new Promise((resolve, reject) => {
        let tx;
        try { tx = db.transaction(storeName, mode); } catch (e) { reject(e); return; }
        const reqs = fn(tx.objectStore(storeName));
        const list = Array.isArray(reqs) ? reqs : [reqs];
        tx.oncomplete = () => resolve(Array.isArray(reqs) ? list.map((r) => r && r.result) : list[0] && list[0].result);
        tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    });
}

/**
 * The session copy of `p`: each stored blob IndexedDB already holds as `{ ref: h }`; any other one inline, with its write
 * started -- `onDurable()` runs when a write lands (the caller saves again, now with the ref) or fails (the caller saves
 * again so a failure is reported). `waiting` = a write is in flight (a failed save will be retried by it).
 */
export function sessionBlobsOut(p, onDurable) {
    let waiting = false;
    const out = mapAllBlobs(p, (s, b) => {
        if (!s.isStored(b)) return b;
        const k = _key(s, b.h);
        if (_durable.has(k)) return { ref: b.h };
        if (_hasIdb() && !_failed.has(k)) {
            waiting = true;
            if (!_pending.has(k)) {
                _pending.add(k);
                const text = JSON.stringify(b);
                _tx('readwrite', (st) => st.put(text, k))
                    .then(() => { _durable.add(k); })
                    .catch((e) => { _failed.add(k); console.warn('session blob write failed:', e); })
                    .finally(() => { _pending.delete(k); if (typeof onDurable === 'function') onDurable(); });
            }
        }
        return b;
    });
    return { p: out, waiting };
}

/** Every `{ ref }` of every store in a session P, as IndexedDB keys. */
function _refKeys(p) {
    const keys = new Set();
    for (const s of SESSION_BLOB_STORES) {
        const recs = p && p[s.list];
        if (Array.isArray(recs)) for (const l of recs) eachBlob(s, l, (b) => { if (isBlobRef(s, b)) keys.add(_key(s, b.ref)); });
    }
    return keys;
}

/** Boot: read back every blob the session copy `p` refers to (before the board is built). Resolves at once when it refers to none. */
export async function prepareSessionBlobs(p) {
    const keys = [..._refKeys(p)].filter((k) => !_loaded.has(k));
    if (!keys.length) return { read: 0, missing: 0, unreadable: false };
    let texts = [];
    let unreadable = false; // IndexedDB did not answer / failed (a reload may still read them), not "answered: not there"
    try { texts = await _withTimeout(_tx('readonly', (st) => keys.map((k) => st.get(k))), SESSION_BLOB_IDB.bootTimeoutMs, 'IndexedDB read'); }
    catch (e) {
        unreadable = true;
        _idbBroken = true; // this page: no more waiting on it (saves stay inline); nothing stored is deleted
        console.warn('session blobs read failed:', e);
    }
    let missing = 0;
    keys.forEach((k, i) => {
        const t = texts[i];
        if (typeof t !== 'string') { missing++; return; }
        try { _loaded.set(k, JSON.parse(t)); _durable.add(k); } catch (_) { missing++; }
    });
    if (missing) console.warn(`session restore: ${missing} stored blob(s) could not be read back`);
    return { read: keys.length - missing, missing, unreadable };
}

/** The restore's synchronous half: the session copy `p` with each `{ ref }` back to the blob prepareSessionBlobs read (a ref
 *  it could not read stays as it is: the layer reports it, nothing else is touched). */
export function sessionBlobsIn(p) {
    return mapAllBlobs(p, (s, b) => {
        if (!isBlobRef(s, b)) return b;
        const k = _key(s, b.ref);
        return _loaded.has(k) ? _loaded.get(k) : b;
    });
}
/** Drop the read-back copies (the live P holds them now). */
export function releaseLoadedSessionBlobs() { _loaded.clear(); }

let _gcTimer = null;
/**
 * Garbage: after a save, drop the blobs nothing refers to any more -- not the stored session copy (re-read at collection time,
 * so another tab's newer copy is kept), not the undo history's map, not a write in flight. A ref of the stored copy that
 * IndexedDB lost (another tab collected it) is written again from `liveP()` / the undo map.
 */
export function scheduleSessionBlobGc(readStoredP, liveP) {
    if (!_hasIdb()) return;
    if (_gcTimer) clearTimeout(_gcTimer);
    _gcTimer = setTimeout(() => { _gcTimer = null; collectSessionBlobs(readStoredP, liveP).catch((e) => console.warn('session blob gc failed:', e)); },
        SESSION_BLOB_IDB.gcDelayMs);
}
export async function collectSessionBlobs(readStoredP, liveP) {
    if (!_hasIdb()) return { deleted: 0, rewritten: 0 };
    const keys = await _tx('readonly', (st) => st.getAllKeys());
    const stored = readStoredP() || {};
    const keep = new Set(_pending);
    for (const s of SESSION_BLOB_STORES) {
        const recs = stored[s.list];
        if (Array.isArray(recs)) for (const l of recs) eachBlob(s, l, (b) => {
            if (isBlobRef(s, b)) keep.add(_key(s, b.ref)); else if (s.isStored(b)) keep.add(_key(s, b.h));
        });
    }
    // what this page still has (the live board, the undo map): kept, and the source of a lost ref's rewrite
    const live = new Map();
    const lp = liveP ? liveP() : null;
    mapAllBlobs(lp, (s, b) => { if (s.isStored(b)) live.set(_key(s, b.h), b); return b; });
    for (const s of SESSION_BLOB_STORES) for (const [h, b] of undoBlobMap(s.list)) live.set(_key(s, h), b);
    for (const k of live.keys()) keep.add(k);
    const have = new Set(keys);
    const drop = keys.filter((k) => !keep.has(k));
    // refs of the stored copy IndexedDB no longer holds: write them again
    const lost = [..._refKeys(stored)].filter((k) => !have.has(k) && live.has(k));
    for (const k of lost) _durable.delete(k);
    if (drop.length || lost.length) {
        await _tx('readwrite', (st) => [...drop.map((k) => st.delete(k)), ...lost.map((k) => st.put(JSON.stringify(live.get(k)), k))]);
    }
    for (const k of drop) _durable.delete(k);
    for (const k of lost) _durable.add(k);
    return { deleted: drop.length, rewritten: lost.length };
}

// ── the device store: a Mesh's full original (ORIGINAL_STORE), MESH-SANDBOX ─────────────────────────────────────────────
// Kept as typed arrays (structured clone: no JSON, no base64), plus `t` (last use) so the store keeps its `cap` most recent
// originals (the oldest is dropped past it: a device cache, never a project's content -- a dropped one is downloaded again
// for a library model, or the sandbox edits the saved copy, with a note). The `__lru` key holds key -> t.
const LRU_KEY = '__lru';
/** True when this page can keep originals on the device (IndexedDB there and not found broken). */
export const canKeepOriginals = () => _hasIdb();
/** Keep `mesh` ({ positions, indices }) under `key` on this device. Resolves true once IndexedDB holds it, false when it could not. */
export async function putOriginal(key, mesh, s = ORIGINAL_STORE) {
    if (!key || !mesh || !_hasIdb()) return false;
    try {
        const lru = (await _tx('readonly', (st) => st.get(LRU_KEY), s.idbStore)) || {};
        lru[key] = Date.now();
        const drop = Object.keys(lru).sort((a, b) => lru[b] - lru[a]).slice(s.cap);
        for (const k of drop) delete lru[k];
        await _tx('readwrite', (st) => [st.put({ positions: mesh.positions, indices: mesh.indices }, key), st.put(lru, LRU_KEY), ...drop.map((k) => st.delete(k))], s.idbStore);
        return true;
    } catch (e) { console.warn('original store write failed:', e); return false; }
}
/** The mesh kept under `key` on this device, or null (none, or IndexedDB unavailable / not answering). */
export async function getOriginal(key, s = ORIGINAL_STORE) {
    if (!key || !_hasIdb()) return null;
    try {
        const m = await _withTimeout(_tx('readonly', (st) => st.get(key), s.idbStore), SESSION_BLOB_IDB.bootTimeoutMs, 'IndexedDB read');
        return m && m.positions && m.indices ? { positions: m.positions, indices: m.indices } : null;
    } catch (e) { console.warn('original store read failed:', e); return null; }
}

/** Tests only: forget every in-memory record of IndexedDB (a fresh page). */
export function _resetSessionBlobsForTests() {
    _durable.clear(); _pending.clear(); _failed.clear(); _loaded.clear();
    _dbPromise = null; _idbBroken = false;
    if (_gcTimer) { clearTimeout(_gcTimer); _gcTimer = null; }
}
/** Diagnostics: the keys IndexedDB has confirmed this page session. */
export const sessionBlobKeys = () => [..._durable];
