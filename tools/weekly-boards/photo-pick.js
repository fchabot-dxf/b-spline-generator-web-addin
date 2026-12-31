// Weekly boards: the PHOTO of a Pixel photo item (Fred 2026-12-30: "Pixel also has image search").
//
// PICK: the app's own Pixel image search -- the icon library's Openverse source (core/icon-library.js ICON_SOURCES 'openverse':
// searchOpenverse, through Fred's worker, the licences the app allows, mature off) with its Photos filter, for the item's search
// word (the hills' themed emoji's CLDR name: one subject). The worker is the one the live app names (bspline_gen_palette.html
// REAL_CLOUD, read from the page, not copied). One card of the answer, by the item's seed; the card is turned into what the
// sheet hands placeHeightIcon (main/icon-library-sheet.js iconPlacement: the full picture URL, never the thumbnail, and
// iconSource with the photo's credit), so the layer records the licence and creator exactly as a hand-placed photo does.
// The app has no photo scoring to reuse (nothing ranks a picture for carving); the one-subject search word is the only steer.
//
// DOWNLOAD: the picture is fetched by NODE with the tool's own user agent (mesh-pick.js nodeFetch / cachedGet, cached under the
// run's folder) and handed to the page by the harness's request interception (its host added per build), so the app's own
// photo path (burnLibraryIcon -> paintRasterUrl) runs unchanged. A search that fails (no worker, the limit, offline) is named
// and the item falls back to the same subject's Noto emoji in Pixel, so the board keeps its content.
import { readFileSync } from 'node:fs';
import { ICON_SOURCES, OPENVERSE_API, licenceText } from '../../bspline-frame-builder/b-spline-gen/html/core/icon-library.js';
import { iconPlacement } from '../../bspline-frame-builder/b-spline-gen/html/main/icon-library-sheet.js';
import { nodeFetch } from './mesh-pick.js';
import { rngFrom } from './recipes.js';

/** The pick's declared choices: the Openverse results filter (OPENVERSE_KINDS id) and the page that names the live worker. */
export const PHOTO_PICK = Object.freeze({
  kind: 'photos',
  page: '../../bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html',
});
const OPENVERSE = ICON_SOURCES.find((s) => s.id === 'openverse');

/** The live app's worker URL (the page's REAL_CLOUD), read from the page itself. */
export function appCloudUrl() {
  const html = readFileSync(new URL(PHOTO_PICK.page, import.meta.url), 'utf8');
  const m = /var REAL_CLOUD = '([^']+)'/.exec(html);
  if (!m) throw new Error('bspline_gen_palette.html names no REAL_CLOUD worker');
  return m[1];
}

/**
 * The photo for `query` with `seed`: { library, id, url, title, licence, credit, placement, query, kind } -- `placement` is what
 * the sheet hands placeHeightIcon (iconPlacement of the app's card). Throws when the search fails or gives no usable photo.
 */
export async function pickPhoto(seed, query, { fetchImpl = nodeFetch, cloud = appCloudUrl(), source = OPENVERSE } = {}) {
  // the app's search reads the worker from the page global (window.BSPLINE_PRESETS_API_URL): set for this call only
  const had = 'BSPLINE_PRESETS_API_URL' in globalThis, prev = globalThis.BSPLINE_PRESETS_API_URL;
  globalThis.BSPLINE_PRESETS_API_URL = cloud;
  let cards;
  try { cards = await source.search(query, fetchImpl, { kind: PHOTO_PICK.kind }); } finally {
    if (had) globalThis.BSPLINE_PRESETS_API_URL = prev; else delete globalThis.BSPLINE_PRESETS_API_URL;
  }
  const pool = (cards || []).filter((c) => c && c.raster && /^https:\/\//.test(String(c.url || '')) && c.credit && OPENVERSE_API.licences.includes(c.credit.licence));
  if (!pool.length) throw new Error(`no photo for "${query}"`);
  const card = pool[Math.floor(rngFrom(seed)() * pool.length)];
  return { library: card.source.id, id: String(card.row.id || ''), url: card.url, title: card.row.name, licence: licenceText(card.credit.licence, card.credit.licenceVersion),
    credit: { ...card.credit }, placement: iconPlacement(card), query, kind: PHOTO_PICK.kind };
}

/**
 * Every unresolved photo item of `recipes` (content 'pixel-photo', photo null) gets its photo (pickPhoto). An item whose search
 * fails becomes the same subject's Noto emoji in Pixel ('pixel-emoji', its `photoFallback` = why), so the board keeps its
 * content. A generated description is written again. Returns new recipes (the input is not changed).
 */
export async function resolvePhotos(recipes, { fetchImpl = nodeFetch, log = () => {}, describe = null, cloud } = {}) {
  const out = [];
  let worker = cloud;
  for (const r of recipes) {
    const items = Array.isArray(r.content) ? r.content : [];
    if (!items.some((it) => it && it.content === 'pixel-photo' && !it.photo)) { out.push(r); continue; }
    const wasGenerated = describe && (!r.description || r.description === describe(r));
    const next = [];
    for (const it of items) {
      if (!(it && it.content === 'pixel-photo' && !it.photo)) { next.push(it); continue; }
      try {
        if (worker === undefined) worker = appCloudUrl();
        const ph = await pickPhoto(it.photoSeed, it.query, { fetchImpl, cloud: worker });
        next.push({ ...it, photo: ph });
        log(`  ${r.name}: photo "${ph.title}" for "${it.query}" (${ph.licence}${ph.credit.creator ? `, ${ph.credit.creator}` : ''}) ${ph.url}`);
      } catch (e) {
        const why = (e && e.message) || String(e);
        const { query, photo, photoSeed, ...rest } = it;
        next.push({ ...rest, content: 'pixel-emoji', photoFallback: `photo search for "${query}" failed: ${why}` });
        log(`  ${r.name}: photo for "${query}" failed (${why}): the ${it.emoji} emoji in Pixel instead`);
      }
    }
    const done = { ...r, content: next };
    if (wasGenerated) done.description = describe(done);
    out.push(done);
  }
  return out;
}
