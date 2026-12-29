/**
 * A minimal in-memory IndexedDB for the tests (the repo has no fake-indexeddb package): open / upgradeneeded, one or more
 * object stores with out-of-line keys, transactions with put / get / delete / getAllKeys, every callback on a later
 * macrotask (setTimeout 0, so vi fake timers drive it too). `failPut(fn)` makes a put fail (an IndexedDB quota error).
 * `dump()` / `load()` carry the databases across a simulated reload.
 */
export function installFakeIndexedDB(target = globalThis) {
  let dbs = new Map(); // name -> { version, stores: Map(storeName -> Map(key -> value)) }
  let putFails = null;
  const later = (fn) => setTimeout(fn, 0);
  const domError = (name, message) => Object.assign(new Error(message), { name });

  function request() { return { result: undefined, error: null, onsuccess: null, onerror: null }; }

  function makeDb(name) {
    const rec = dbs.get(name);
    return {
      name,
      get version() { return rec.version; },
      objectStoreNames: { contains: (n) => rec.stores.has(n) },
      createObjectStore(n) { rec.stores.set(n, new Map()); return {}; },
      close() {},
      transaction(storeName, mode = 'readonly') {
        const names = Array.isArray(storeName) ? storeName : [storeName];
        for (const n of names) if (!rec.stores.has(n)) throw domError('NotFoundError', `no store ${n}`);
        const tx = { error: null, oncomplete: null, onerror: null, onabort: null };
        let open = 0, failed = false, finished = false;
        const finish = () => {
          if (finished || open) return;
          finished = true;
          later(() => { if (failed) { tx.onerror && tx.onerror({ target: tx }); tx.onabort && tx.onabort({ target: tx }); } else tx.oncomplete && tx.oncomplete({ target: tx }); });
        };
        const op = (fn) => {
          const r = request();
          open++;
          later(() => {
            try { r.result = fn(); r.onsuccess && r.onsuccess({ target: r }); }
            catch (e) { r.error = e; tx.error = e; failed = true; r.onerror && r.onerror({ target: r }); }
            open--;
            finish();
          });
          return r;
        };
        later(finish); // a transaction with no request completes too
        tx.objectStore = (n) => {
          const data = rec.stores.get(n);
          return {
            put(value, key) {
              if (mode !== 'readwrite') throw domError('ReadOnlyError', 'read-only transaction');
              return op(() => {
                if (putFails && putFails(key, value)) throw domError('QuotaExceededError', 'fake IndexedDB quota');
                data.set(key, structuredClone(value)); return key;
              });
            },
            get(key) { return op(() => (data.has(key) ? structuredClone(data.get(key)) : undefined)); },
            delete(key) {
              if (mode !== 'readwrite') throw domError('ReadOnlyError', 'read-only transaction');
              return op(() => { data.delete(key); return undefined; });
            },
            getAllKeys() { return op(() => [...data.keys()]); },
          };
        };
        return tx;
      },
    };
  }

  const indexedDB = {
    open(name, version = 1) {
      const r = { ...request(), onupgradeneeded: null, onblocked: null };
      later(() => {
        let rec = dbs.get(name);
        const upgrade = !rec || rec.version < version;
        if (!rec) { rec = { version, stores: new Map() }; dbs.set(name, rec); }
        rec.version = Math.max(rec.version, version);
        r.result = makeDb(name);
        if (upgrade && r.onupgradeneeded) r.onupgradeneeded({ target: r });
        r.onsuccess && r.onsuccess({ target: r });
      });
      return r;
    },
    deleteDatabase(name) { dbs.delete(name); const r = request(); later(() => r.onsuccess && r.onsuccess({ target: r })); return r; },
  };

  target.indexedDB = indexedDB;
  return {
    indexedDB,
    failPut(fn) { putFails = fn; },
    /** the values of one store (key -> value) */
    store(dbName, storeName) { return dbs.get(dbName)?.stores.get(storeName) ?? new Map(); },
    dump() { return structuredClone(dbs); },
    load(saved) { dbs = structuredClone(saved); },
    clear() { dbs = new Map(); },
    uninstall() { delete target.indexedDB; },
  };
}
