/**
 * core/stl/libraries.js -- SMK-LIBRARY (SMITHSONIAN-BROWSER-DESIGN.md section 9): the DECLARED list of model libraries the STL
 * sheet browses, and the one table of what each library does (search a page, download a model, name where a record came from).
 * A library is one entry in STL_LIBRARIES + one in LIBRARY_OPS: the sheet (main/stl-library-sheet.js) and the panel
 * (main/stl-panel.js) read these and nothing library-specific of their own. No DOM here.
 *
 * Fred 2026-11-22: "searching searches all libs at once and simply tells me which libs they're from along their sizes etc":
 * the sheet's default is ALL_LIBRARIES (every library, searched in parallel, interleaved); one library can be picked to get its
 * own filters back.
 */
import { SMITHSONIAN_SOURCE, fetchSmithsonianPage, downloadSmithsonianModelSoup } from './smithsonian.js';
import { SMK_SOURCE, fetchSmkPage, smkTypeNames, downloadSmkStlSoup } from './smk.js';
import { NASA_SOURCE, fetchNasaPage, downloadNasaSoup } from './nasa.js';
import { transformSoup } from './gltf.js';
import { localModel } from './recent.js';
import { soupOfMesh } from './crop.js';

/** Every library, in the order the sheet lists (and interleaves) them. */
export const STL_LIBRARIES = Object.freeze([SMITHSONIAN_SOURCE, SMK_SOURCE, NASA_SOURCE]);

/**
 * A library's traits for ONE tile: a library whose files come in several formats (NASA: STL and GLB) declares `formats: { stl: {...},
 * glb: {...} }`; the entry for the tile's `format` (orient, previewTurn) overrides the library's own. Any other library: itself.
 */
export function traitsOf(lib, tile) {
  return (lib && lib.formats && tile && lib.formats[tile.format]) ? { ...lib, ...lib.formats[tile.format] } : lib;
}

/** The Library picker's first entry (its default): every library at once. */
export const ALL_LIBRARIES = Object.freeze({ id: 'all', label: 'All libraries' });

/** The sheet's title when it holds several libraries. */
export const LIBRARY_SHEET_LABEL = '3D model libraries';

export function libraryById(id) { return STL_LIBRARIES.find((l) => l.id === id) || null; }

/** The library a stored record's `source` came from (a record from before SMK has provider 'smithsonian'). */
export function libraryOfRecordSource(src) { return (src && libraryById(src.provider)) || SMITHSONIAN_SOURCE; }

/**
 * Per library: the searches one query runs (`queries(filters)` -> a list of per-feed options; the sheet runs each as its own
 * paged feed), how a page is fetched, the model download, the record's `source`, and the file a tile downloads.
 *   filters = { q, unit, type } (unit: the Smithsonian museum; type: SMK's Type; each only when that library is the one picked)
 */
export const LIBRARY_OPS = Object.freeze({
  smithsonian: Object.freeze({
    queries: ({ q = '', unit = '' } = {}) => [{ q, unit }],
    fetchPage: (lib, opts, page, fetchImpl) => fetchSmithsonianPage({ ...opts, page }, fetchImpl, lib),
    fileUrl: (tile) => tile.glbUrl,
    // the ONE Smithsonian download (its Voyager pose; preview = the small Thumb GLB)
    download: (lib, ref, fetchImpl, { preview = false, onFullModel } = {}) =>
      downloadSmithsonianModelSoup({ modelId: ref.id, glbUri: ref.uri, preview, onFullModel }, fetchImpl, lib),
    sourceRecord: (tile) => ({ provider: 'smithsonian', modelUrl: tile.id, title: tile.title, uri: tile.glbUrl }),
    refOf: (src) => ({ id: src.modelUrl, uri: src.uri }),
  }),
  smk: Object.freeze({
    // a Type of several object_names = one search per name (the API ANDs two name filters)
    queries: ({ q = '', type = 'all' } = {}) => { const names = smkTypeNames(type); return names.length ? names.map((name) => ({ q, name })) : [{ q }]; },
    fetchPage: (lib, opts, page, fetchImpl) => fetchSmkPage({ ...opts, page }, fetchImpl, lib),
    fileUrl: (tile) => tile.stlUrl,
    // the STL as stored (Z-up, standing); the 3D preview turns it upright for the view's front camera (lib.previewTurn)
    download: async (lib, ref, fetchImpl, { preview = false, onProgress } = {}) => {
      const soup = await downloadSmkStlSoup(ref.uri, fetchImpl, { onProgress }, lib);
      return preview ? transformSoup(soup, { rotation: lib.previewTurn }) : soup;
    },
    sourceRecord: (tile) => ({ provider: 'smk', id: tile.id, title: tile.title, uri: tile.stlUrl }),
    refOf: (src) => ({ id: src.id, uri: src.uri }),
  }),
  nasa: Object.freeze({
    queries: ({ q = '' } = {}) => [{ q }],   // one feed: a search over the baked catalog (core/stl/nasa.js)
    fetchPage: (lib, opts, page, fetchImpl) => fetchNasaPage({ ...opts, page }, fetchImpl, lib),
    fileUrl: (tile) => tile.url,
    // the file as stored; an STL's 3D preview is turned upright for the view's camera, a GLB (Y-up) is shown as it is
    download: async (lib, ref, fetchImpl, { preview = false, onProgress } = {}) => {
      const soup = await downloadNasaSoup(ref.uri, fetchImpl, { onProgress }, lib);
      const turn = lib.formats[/\.glb$/i.test(ref.uri) ? 'glb' : 'stl'].previewTurn;
      return preview && turn ? transformSoup(soup, { rotation: turn }) : soup;
    },
    sourceRecord: (tile) => ({ provider: 'nasa', id: tile.id, title: tile.title, uri: tile.url }),
    refOf: (src) => ({ id: src.id, uri: src.uri }),
  }),
  // an own STL file in the sheet's Recent list (core/stl/recent.js LOCAL_LIBRARY): its model is the in-memory original, never
  // searched, never downloaded; the record it makes has no `source` (as a file added with Add STL)
  local: Object.freeze({
    // the sheet's own-file entry (Fred 2026-12-27: '+ Add feature > Mesh' had no way to add a file; 2026-12-28: the Mesh settings
    // section's Add Mesh button retired into it): main/stl-library-sheet.js draws this ONE header button when its opener gives
    // it an `onFile` (main/stl-panel.js openStlAddSheet -> the panel's existing file input). `icon`: a core/icons.js UI_ICONS name.
    deviceEntry: Object.freeze({ id: 'stlLibFile', text: 'Your file…', icon: 'folder_open', title: 'Add an STL or GLB file from this device' }),
    queries: () => [],
    fetchPage: async () => ({ total: 0, tiles: [] }),
    fileUrl: () => '',
    download: async (lib, ref) => {
      const m = localModel(ref.id);
      if (!m) throw new Error('That file is no longer in memory: add it again.');
      return soupOfMesh(m.mesh);
    },
    sourceRecord: () => null,
    refOf: (src) => ({ id: src.id, uri: '' }),
  }),
});

export const opsOf = (lib) => LIBRARY_OPS[lib.id];

/** How long a library's search page may take before it counts as down (a phone's own fetch timeout can be minutes). */
export const LIBRARY_SEARCH_TIMEOUT_MS = 15000;

/**
 * The ONE way a search page is fetched, for every library: library `lib`'s fetchPage with an AbortController timeout
 * (LIBRARY_SEARCH_TIMEOUT_MS). A library that does not answer in time rejects with a readable message; the sheet shows it as that
 * library's error line, and the other libraries of an All search are unaffected. Downloads (progress-reported, can be huge) are
 * NOT timed here.
 */
export function fetchLibraryPage(lib, opts, page, fetchImpl, timeoutMs = LIBRARY_SEARCH_TIMEOUT_MS) {
  const ctl = new AbortController();
  const timedFetch = (url, init = {}) => fetchImpl(url, { ...init, signal: ctl.signal });
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ctl.abort();
      reject(new Error(`${lib.short || lib.label} isn't answering right now. Try again later or pick another library.`));
    }, timeoutMs);
  });
  return Promise.race([opsOf(lib).fetchPage(lib, opts, page, timedFetch), timeout]).finally(() => clearTimeout(timer));
}

/** Download library `lib`'s model `ref` ({ id, uri }) as ONE soup (Insert, Turn in 3D, the Stored-detail re-download). */
export function downloadLibrarySoup(lib, ref, fetchImpl, opts = {}) {
  return opsOf(lib).download(lib, ref, fetchImpl, opts);
}

/** Bytes -> '0.8 MB' / '15 MB' (decimal megabytes, as download sizes are quoted; one decimal under 10 MB). */
export function mbNumber(bytes) {
  const mb = bytes / 1e6;
  return mb < 10 ? mb.toFixed(1) : String(Math.round(mb));
}
export const mbText = (bytes) => `${mbNumber(bytes)} MB`;

/**
 * The size of the file at `url` without downloading it: a 1-byte Range request, read from Content-Range's total (a 200 answer:
 * its Content-Length, the body cancelled unread). Unknown -> null. Used for the SELECTED tile only (never one per grid tile).
 */
export async function fetchDownloadSize(url, fetchImpl) {
  try {
    const res = await fetchImpl(url, { headers: { Range: 'bytes=0-0' } });
    if (!res) return null;
    const range = res.headers && res.headers.get('content-range');
    const m = range && /\/(\d+)\s*$/.exec(range);
    let n = m ? Number(m[1]) : null;
    if (n == null && res.status === 200) n = Number(res.headers.get('content-length')) || null;
    try { await res.body?.cancel?.(); } catch (_) { /* nothing to cancel */ }
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (_) {
    return null;
  }
}
