// Weekly boards: the MESH model of a board (Fred 2026-12-30, option B: "the generator gets the model from the app's real
// libraries itself and hands it to the page").
//
// PICK: the app's own library code (core/stl/libraries.js STL_LIBRARIES + LIBRARY_OPS, core/stl/catalog.js), seeded: the
// libraries in a seeded order; a library with a mirrored catalog (the Smithsonian: its Shape filter's data, shipped in the app)
// is filtered exactly as the sheet's Shape filter does (filterCatalog + catalogTiles: offline, so a week seed always gives the
// same model); a library without one (SMK) through the sheet's own search (fetchLibraryPage), a seeded page. Only OPEN models
// are kept: the tile's licence (SMK: parseSmkSearch keeps public-domain rights only and names the licence), else the library's
// declared one (the Smithsonian's 3D API rows carry no licence field: its declared 'CC0 (Smithsonian Open Access)'), tested
// against OPEN_LICENCE; anything else is skipped.
//
// DOWNLOAD: in Node, with an honest user agent naming the tool (never a browser's), cached under the run's out folder
// (cachedGet); the page gets the bytes through CDP request interception (harness.mjs) so the app's own Mesh import
// (main/stl-panel.js addStlFromLibrary) runs unchanged. A refusal is passed through as it came (status + body), never worked
// around.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { STL_LIBRARIES, opsOf, fetchLibraryPage } from '../../bspline-frame-builder/b-spline-gen/html/core/stl/libraries.js';
import { filterCatalog, catalogTiles, CATALOG_FILTER } from '../../bspline-frame-builder/b-spline-gen/html/core/stl/catalog.js';
import { rngFrom, OPEN_LICENCE } from './recipes.js';

/** The user agent of every Node request: the tool's own name and where it lives (Fred: never spoof a browser). */
export const MESH_USER_AGENT = 'bspline-weekly-boards/1'; // the tool's name only: no account, no URL (privacy)
export { OPEN_LICENCE };
/** The pick's declared defaults: the Shape filter's Flat (a plate reads as a relief on a board) at the sheet's own ratio, then
 *  COMPACT among those (its box's middle side at least `compact` x its long side: lying flat it is not a thin strip -- reads at
 *  small size; Ally 2026-12-30: slivers), read from the catalog's box sides before any download; the live search's deepest
 *  page, and the hosts whose requests the harness serves from Node (every library's own host). */
export const MESH_PICK = Object.freeze({
  shape: 'flat',
  ratio: CATALOG_FILTER.ratio,
  compact: 0.6,
  maxPage: 15,
  hosts: Object.freeze(STL_LIBRARIES.map((l) => l.host)),
});

/** fetch with the tool's user agent (any other header kept). */
export function nodeFetch(url, init = {}, fetchImpl = globalThis.fetch) {
  return fetchImpl(url, { ...init, headers: { ...(init.headers || {}), 'User-Agent': MESH_USER_AGENT } });
}

/** A model title as the week compares them (two scans of one species read the same on a caption). */
export const titleKey = (t) => String(t || '').trim().toLowerCase();
export const licenceOf = (tile, lib) => String((tile && tile.licence) || (lib && lib.licence) || '');
export const isOpenLicence = (text) => OPEN_LICENCE.test(String(text || ''));

const APP = new URL('../../bspline-frame-builder/b-spline-gen/html/', import.meta.url);
/** A library's shipped catalog (its catalogPath, relative to the app root). */
export const readCatalog = (lib) => JSON.parse(readFileSync(new URL(lib.catalogPath, APP), 'utf8'));

/** A catalog box's compactness lying flat (d = [small, mid, large]): mid / large; no box = 0. */
export const compactOf = (d) => (Array.isArray(d) && d.length >= 3 && d[2] > 0 ? d[1] / d[2] : 0);
/** One library's candidate tiles for `q` / `shape`: the catalog's Shape filter, or a seeded page of its live search. */
async function tilesOf(lib, { q, shape, ratio, compact, maxPage }, rng, fetchImpl, catalogOf) {
  if (lib.shape && lib.catalogPath && shape && shape !== 'any') {
    const cat = catalogOf(lib);
    const models = filterCatalog(cat, { q, shape, ratio });
    const tight = compact > 0 ? models.filter((m) => compactOf(m.d) >= compact) : models; // none compact: the flat ones
    return catalogTiles(cat, tight.length ? tight : models, lib);
  }
  const opts = opsOf(lib).queries({ q })[0];
  const first = await fetchLibraryPage(lib, opts, 0, fetchImpl);
  const pages = Math.max(1, Math.min(maxPage, Math.ceil((first.total || 0) / (lib.pageSize || 24))));
  const page = Math.floor(rng() * pages);
  return page ? (await fetchLibraryPage(lib, opts, page, fetchImpl)).tiles : first.tiles;
}

/**
 * The model for `seed`: { source, id, title, licence, url, tile, query, shape, tried } -- `tile` is the app's own tile (what the
 * sheet hands its Insert), `tried` the libraries passed over and why. Throws when no library gives an open model.
 */
export async function pickMeshModel(seed, { q = '', shape = MESH_PICK.shape, ratio = MESH_PICK.ratio, compact = MESH_PICK.compact, maxPage = MESH_PICK.maxPage,
  libraries = STL_LIBRARIES, fetchImpl = nodeFetch, catalogOf = readCatalog, unreachable = null, avoid = null } = {}) {
  const rng = rngFrom(seed);
  const order = libraries.map((lib) => ({ lib, k: rng() })).sort((a, b) => a.k - b.k).map((x) => x.lib);
  const tried = [];
  for (const lib of order) {
    // a library that failed earlier in the run (unreachable: a Map id -> why) is passed over, not asked again (SMK's API can
    // take ~20 s to time out)
    if (unreachable && unreachable.has(lib.id)) { tried.push({ library: lib.id, why: unreachable.get(lib.id) }); continue; }
    let tiles;
    try { tiles = await tilesOf(lib, { q, shape, ratio, compact, maxPage }, rng, fetchImpl, catalogOf); } catch (e) {
      const why = (e && e.message) || String(e);
      if (unreachable) unreachable.set(lib.id, why);
      tried.push({ library: lib.id, why }); continue;
    }
    // `avoid`: titles already on the week's boards (no model twice in one week, Ally 2026-12-30: two goats)
    const open = tiles.filter((t) => isOpenLicence(licenceOf(t, lib)) && opsOf(lib).fileUrl(t) && !(avoid && avoid.has(titleKey(t.title))));
    if (!open.length) { tried.push({ library: lib.id, why: tiles.length ? 'no CC0 / public-domain model' : 'no model' }); continue; }
    const titled = open.filter((t) => String(t.title || '').trim()); // a caption names the model: a titled one when there is one
    const pool = titled.length ? titled : open;
    const tile = pool[Math.floor(rng() * pool.length)];
    return { source: lib.id, id: tile.id, title: tile.title, licence: licenceOf(tile, lib), url: opsOf(lib).fileUrl(tile), tile, query: q, shape, tried };
  }
  throw new Error(`no library gave an open model: ${tried.map((t) => `${t.library}: ${t.why}`).join('; ')}`);
}

/**
 * GET `url` once per run: from `dir` when cached, else through `fetchImpl` (nodeFetch: the tool's user agent), a 200 answer
 * written to `dir` (<sha1>.bin + .json). Returns { status, statusText, contentType, body: Buffer, cached }. A refusal is returned
 * as it came (never cached, never retried another way).
 */
export async function cachedGet(url, dir, fetchImpl = nodeFetch) {
  const key = createHash('sha1').update(url).digest('hex');
  const bin = path.join(dir, `${key}.bin`), meta = path.join(dir, `${key}.json`);
  if (existsSync(bin) && existsSync(meta)) {
    const m = JSON.parse(readFileSync(meta, 'utf8'));
    return { status: 200, statusText: 'OK', contentType: m.contentType, body: readFileSync(bin), cached: true };
  }
  const res = await fetchImpl(url);
  const body = Buffer.from(await res.arrayBuffer());
  const contentType = (res.headers && res.headers.get && res.headers.get('content-type')) || 'application/octet-stream';
  if (res.status === 200) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(bin, body);
    writeFileSync(meta, JSON.stringify({ url, contentType, bytes: body.length, at: new Date().toISOString() }, null, 1));
  }
  return { status: res.status, statusText: res.statusText || '', contentType, body, cached: false };
}

/** A paused CDP request (Fetch.requestPaused's `request`) -> the Fetch.fulfillRequest params (+ `served`, for the log): a
 *  CORS preflight answered here; anything else served from `get(url)` (cachedGet), with the CORS headers the page's fetch
 *  needs. A Range request gets the whole file (200): the app's GLB reader takes a 200 as "no range support" and uses it. */
export async function meshFulfil(requestId, request, get) {
  const cors = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Expose-Headers', value: '*' }];
  if (request.method === 'OPTIONS') return { params: { requestId, responseCode: 204, responseHeaders: cors, body: '' }, served: null };
  const r = await get(request.url);
  return { params: { requestId, responseCode: r.status, ...(r.statusText ? { responsePhrase: r.statusText } : {}),
    responseHeaders: [{ name: 'Content-Type', value: r.contentType }, ...cors], body: r.body.toString('base64') },
  served: { url: request.url, status: r.status, bytes: r.body.length, cached: r.cached } };
}

/**
 * Every unresolved Mesh item of `recipes` (content 'mesh-library', model null, its modelSeed) gets its model: pickMeshModel,
 * recorded in the recipe (source, id, title, licence, url, the library tile, the query / shape, the libraries passed over). An
 * item no library can fill is DROPPED and named in recipe.contentDropped (the build check then reports a board left without
 * content). A generated description is re-written with the model's title. Returns new recipes (the input is not changed).
 */
export async function resolveMeshModels(recipes, { fetchImpl = nodeFetch, log = () => {}, describe = null, libraries = STL_LIBRARIES } = {}) {
  const out = [], unreachable = new Map(); // one run: a library that failed is not asked again
  const used = new Set(); // the titles already picked this week (and any a recipe came with): never twice
  for (const r of recipes) for (const it of (Array.isArray(r.content) ? r.content : [])) if (it && it.model && it.model.title) used.add(titleKey(it.model.title));
  for (const r of recipes) {
    const items = Array.isArray(r.content) ? r.content : [];
    if (!items.some((it) => it && it.content === 'mesh-library' && !it.model)) { out.push(r); continue; }
    const wasGenerated = describe && (!r.description || r.description === describe(r));
    const kept = [], dropped = [];
    for (const it of items) {
      if (!(it && it.content === 'mesh-library' && !it.model)) { kept.push(it); continue; }
      try {
        // a swapped item (recipes.js tuneRecipe) never gets back a model it already had (its tune.tried titles)
        const tried = (it.tune && Array.isArray(it.tune.tried) ? it.tune.tried : []).map(titleKey);
        const m = await pickMeshModel(it.modelSeed, { fetchImpl, unreachable, libraries, avoid: tried.length ? new Set([...used, ...tried]) : used });
        used.add(titleKey(m.title));
        kept.push({ ...it, model: { source: m.source, id: m.id, title: m.title, licence: m.licence, url: m.url, tile: m.tile, query: m.query, shape: m.shape, tried: m.tried } });
        log(`  ${r.name}: Mesh "${m.title}" (${m.source}, ${m.licence})${m.tried.length ? `; passed over ${m.tried.map((t) => `${t.library}: ${t.why}`).join('; ')}` : ''}`);
      } catch (e) {
        dropped.push({ item: it, why: (e && e.message) || String(e) });
        log(`  ${r.name}: Mesh item dropped: ${(e && e.message) || e}`);
      }
    }
    const next = { ...r, content: kept, ...(dropped.length ? { contentDropped: dropped } : {}) };
    if (wasGenerated) next.description = describe(next);
    out.push(next);
  }
  return out;
}

/** A model NAMED by an idea recipe (\`ref\`: { source, id } of a library with a shipped catalog, the Smithsonian): the same record
 *  pickMeshModel gives (the app's own tile: catalogTiles; its file url: the library's fileUrl), offline, or null when the
 *  catalog has no such model or its licence is not open. An idea picks its subject; nothing is drawn by seed. */
export function modelFromCatalog(ref, { libraries = STL_LIBRARIES, catalogOf = readCatalog } = {}) {
  const lib = ref && libraries.find((l) => l.id === ref.source);
  if (!lib || !lib.catalogPath) return null;
  const cat = catalogOf(lib);
  const m = (cat.models || []).find((x) => x.id === ref.id);
  if (!m) return null;
  const [tile] = catalogTiles(cat, [m], lib);
  const licence = licenceOf(tile, lib), url = opsOf(lib).fileUrl(tile);
  if (!isOpenLicence(licence) || !url) return null;
  return { source: lib.id, id: tile.id, title: tile.title, licence, url, tile, query: '', shape: 'named', tried: [] };
}
