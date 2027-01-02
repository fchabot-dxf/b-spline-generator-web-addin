/**
 * core/stl/nasa.js -- NASA 3D Resources (github.com/nasa/NASA-3D-Resources) as the THIRD declared library of the STL sheet, beside
 * the Smithsonian and SMK. No key, no login. Measured 2026-01-01 (plain curl):
 *   - there is NO usable live index (the GitHub tree API allows 60 calls an hour, the site's listing is HTML), so the catalog is
 *     BAKED: data/stl-catalog-nasa.json, built by tools/build_nasa_catalog.mjs from the repo's tree (599 STL / GLB files in 314
 *     folders; the 19 folders with only BLEND / 3DS / FBX / LWO / 7z are left out). Search and paging are done here, on it.
 *   - the files: raw.githubusercontent.com/nasa/NASA-3D-Resources/master/<path>, CORS *, byte ranges answer 206, no size cap.
 *     STL 0.7 KB - 51 MB (median 1.3 MB); GLB (Draco, WebP textures) up to 94 MB, read by byte range WITHOUT textures.
 *   - the pictures: assets.science.nasa.gov dynamicimage (25-80 KB, CORS *) for 548 of 599; the others show the repo's own PNG.
 *   - ORIENTATION (measured on 37 STLs and 38 GLBs, not guessed): a GLB is glTF, Y-up (Saturn V 2 x 13 x 2, Gemini, Atlas: tall
 *     along Y) -- shown as stored. An STL is mostly a print bed, Z-up with its lowest point at z = 0 (a moon plate 78 x 78 x 3.6,
 *     a rover body), but the rocket families (Saturn V, Orion, New Horizons) are Y-up and the asteroids have no up at all. No
 *     single rule fits every STL, so the declared turn is the majority's (Z-up -> the view's Y-up, as SMK) and Insert lays the
 *     STL flat by its own principal axes (core/stl/orient.js layFlatFrame: independent of the file's up).
 * Credit (owner ruling): NASA media are generally not subject to copyright; credit NASA, no insignia or logos, no implied endorsement.
 * Some models are by third parties (see the repo README): the credit line says so.
 * Pure helpers, no DOM: the sheet (main/stl-library-sheet.js) renders what these return, in the SMK tile shape.
 */
import { downloadSmkStlSoup } from './smk.js';
import { soupFromGlbParts } from './gltf.js';

const STL_TURN = Object.freeze([-Math.SQRT1_2, 0, 0, Math.SQRT1_2]); // -90 degrees about X: Z-up -> the view's +Y up

export const NASA_SOURCE = Object.freeze({
  id: 'nasa',
  label: 'NASA 3D',                      // short: the phone's Library select truncates a longer name
  short: 'NASA',                          // the tile badge
  host: 'raw.githubusercontent.com',
  format: 'mixed',                        // a tile's own `format` ('stl' | 'glb') says which
  pageSize: 24,
  catalogPath: 'data/stl-catalog-nasa.json', // relative to the app root: the baked catalog (core/stl/catalog.js format: v, source, built, base, models)
  thumbSize: 300,                         // the grid tile's picture (assets.science.nasa.gov resizes)
  previewSize: 800,                       // the preview pane's large picture
  licence: 'NASA media (generally not subject to copyright)',
  credit: 'NASA 3D Resources (some models by contributors listed in the NASA README)',
  sourceNote: 'From NASA 3D Resources',
  shape: false,                           // no box data to filter by (a shape-filtered All search leaves NASA out)
  // per tile format (core/stl/libraries.js traitsOf): what differs between an STL and a GLB of this library
  formats: Object.freeze({
    stl: Object.freeze({ orient: 'layFlat', previewTurn: STL_TURN }),
    glb: Object.freeze({ orient: null, previewTurn: null }),
  }),
});

/** This module's own URL, held in a name: Vite (vitest) rewrites a literal `new URL(<template>, import.meta.url)` (as catalog.js). */
const HERE = import.meta.url;

/** The baked catalog file, absolute (its path is relative to the app root, two folders up from this module). */
export function nasaCatalogUrl(source = NASA_SOURCE) {
  return new URL(`../../${source.catalogPath}`, HERE).href;
}

const why = (e) => (e && e.message ? e.message : String(e));

let _catalog = null; // the session's one catalog load (a failed one is dropped, so the next search tries again)
/** Fetch the baked catalog once per session. A refused request (or a body that is not JSON) throws a readable Error. */
export function fetchNasaCatalog(fetchImpl = fetch, source = NASA_SOURCE) {
  if (!_catalog) {
    _catalog = (async () => {
      let res;
      try { res = await fetchImpl(nasaCatalogUrl(source)); } catch (e) { throw new Error(`Could not load the NASA catalog (${why(e)}).`); }
      if (!res || !res.ok) throw new Error(`The NASA catalog answered ${res ? res.status : '?'}${res && res.statusText ? ` ${res.statusText}` : ''}.`);
      return res.json();
    })();
    _catalog.catch(() => { _catalog = null; });
  }
  return _catalog;
}
export function _resetNasaCatalogForTests() { _catalog = null; }

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

/** The file's URL: the catalog's base + its repo path. */
export const nasaFileUrl = (cat, m) => `${(cat && cat.base) || ''}${encodePath(m.id)}`;

/** A picture of model `m` at `size`: the NASA CDN's resized one when the catalog verified it (m.c), else the repo's own PNG; '' = none. */
export function nasaPictureUrl(cat, m, size) {
  if (!m.p) return '';
  const folder = m.id.split('/').slice(0, -1).join('/');
  if (m.c) return `https://assets.science.nasa.gov/dynamicimage/assets/science/cds/3d/resources/${m.s}/${m.c}/${encodeURIComponent(m.p)}?w=${size}&h=${size}&fit=clip`;
  return `${(cat && cat.base) || ''}${encodePath(`${folder}/${m.p}`)}`;
}

/** The sheet's tile of one catalog model (SMK's shape: { id, title, format, <file url>, sizeBytes, thumbUrl, previewUrl, type, dims, licence }). */
export function nasaTile(cat, m, source = NASA_SOURCE) {
  return {
    id: m.id,
    title: m.t,
    format: m.k,
    url: nasaFileUrl(cat, m),
    sizeBytes: Number.isFinite(m.b) && m.b > 0 ? m.b : null,
    thumbUrl: nasaPictureUrl(cat, m, source.thumbSize),
    previewUrl: nasaPictureUrl(cat, m, source.previewSize),
    type: m.s,
    dims: null,
    licence: source.licence,
  };
}

/** The models whose title holds every word of `q` (case-insensitive); catalog order (alphabetical) kept. No words: all. */
export function filterNasa(cat, q = '') {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return (cat && Array.isArray(cat.models) ? cat.models : []).filter((m) => {
    if (!words.length) return true;
    const t = String(m.t || '').toLowerCase();
    return words.every((w) => t.includes(w));
  });
}

/** One page of a search over the baked catalog -> { total, tiles } (the catalog is fetched once; a refused fetch throws). */
export async function fetchNasaPage({ q = '', page = 0 } = {}, fetchImpl = fetch, source = NASA_SOURCE) {
  const cat = await fetchNasaCatalog(fetchImpl, source);
  const hits = filterNasa(cat, q);
  const from = Math.max(0, page | 0) * source.pageSize;
  return { total: hits.length, tiles: hits.slice(from, from + source.pageSize).map((m) => nasaTile(cat, m, source)) };
}

/**
 * Download one NASA model as a triangle soup, as stored (core/stl/parse.js soup shape): an STL read through the SMK path's own
 * parse (progress per chunk), a GLB through the Draco path (geometry only: its textures are never downloaded).
 */
export async function downloadNasaSoup(url, fetchImpl = fetch, { onProgress } = {}, source = NASA_SOURCE) {
  if (/\.glb$/i.test(String(url))) return soupFromGlbParts([{ url }], fetchImpl);
  return downloadSmkStlSoup(url, fetchImpl, { onProgress }, source);
}
