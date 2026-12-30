/**
 * core/icon-library.js -- the Pixel ICON LIBRARY's sources and search (Fred 2026-12-29: "In Pixel, is there an icon library we can
 * add directly, with a search, like the STL one?" -- he picked Noto emoji AND a second colour set, Microsoft Fluent Emoji Flat;
 * then "In the library we should be able to search them together": ONE search box over every source, "All" by default).
 *
 * Declared data, read by one mechanism each:
 *   ICON_SOURCES   each source: its id, its name on the cards' badge, which index bit says it has an emoji's picture, the picture's
 *                  URL for a row (srcOf), its licence and the credit line the sheet's footer shows (as the Smithsonian sheet's)
 *   ICON_FILTERS   the sheet's tabs, in order: All, then one per source (main/icon-library-sheet.js renders them, editor/tab-strip.js)
 *   FLUENT_EMOJI_BASE  where the Fluent pictures are served: the shared asset site's fluent-emoji/flat/ folder (fred-assets), built
 *                  by tools/fluent-emoji-build/build.mjs. Until it is published there, a developer points the app at a local copy
 *                  of that folder with localStorage[FLUENT_EMOJI_BASE_KEY] (nothing else changes)
 *   EMOJI_INDEX_PATH   the search index (data/emoji-index.json, the same build): one row per emoji, its CLDR name and keywords and
 *                  which sources have it; fetched only when the picker opens (loadEmojiIndex), once per session
 *
 * Search (searchIcons): every word typed must START a word of the emoji's name or of its keywords ("cat" finds cat face, "pet"
 * finds it too: a keyword). Order is stable: the exact name first, then name matches, then keyword matches, each in the index's
 * own order (Unicode's); in All an emoji's Noto card comes right before its Fluent card.
 * ONLINE sources (`online: true`, Fred 2026-12-29: "drawings / clipart" too): Openverse (api.openverse.org, the WordPress Foundation's
 * search over openly licensed images), asked THROUGH Fred's worker (its route /openverse/images holds the registered key; the page's
 * window.BSPLINE_PRESETS_API_URL is the worker): ONE declared constant, OPENVERSE_API. The anonymous quota is a few searches a day
 * (measured 2026-12-29: throttled after ~15, "Expected available in 85389 seconds"), so the sheet asks it only for typed words,
 * debounced, each query once per session, and after a 429 / a throttled answer not again until the time it names ("Openverse limit
 * reached, try later"); the local sources keep working. Licences that allow adapting + sharing only (no ND), mature=false. Drawings
 * AND photos (Fred 2026-12-30: "the Wikipedia pictures are great too"; Openverse indexes Wikimedia Commons): OPENVERSE_KINDS, the
 * Openverse results' own filter All | Drawings | Photos (default All); a photo is a raster (JPG / PNG), its card shows Openverse's
 * thumbnail (the picture itself when that fails) and it is placed with the same grey mapping as any picture.
 * Each card keeps its credit (title, creator, licence, source page), stored on the placed layer (layer.iconSource.credit).
 * OpenClipart is NOT a source: its JSON search (openclipart.org/search/json/) answers a 302 to the home page and /api/search a 401
 * (checked 2026-12-29): no anonymous API to call from the browser.
 */
import { notoEmojiSrc } from './noto-emoji.js';

/** THE Fluent picture folder (the asset site, once published there). */
export const FLUENT_EMOJI_BASE = 'https://fchabot-assets.pages.dev/fluent-emoji/flat/';
/** A developer's override of FLUENT_EMOJI_BASE (a local copy of tools/fluent-emoji-build/out/fluent-emoji/flat/), per device. */
export const FLUENT_EMOJI_BASE_KEY = 'bspline.fluentEmojiBase';
/** The search index, relative to the app's html/ folder. */
export const EMOJI_INDEX_PATH = 'data/emoji-index.json';

const folder = (base) => (base.endsWith('/') ? base : `${base}/`);
/** The Fluent folder in use: the override when one is set, else FLUENT_EMOJI_BASE. */
export function fluentEmojiBase(storage = globalThis.localStorage) {
  try { const v = storage && storage.getItem(FLUENT_EMOJI_BASE_KEY); if (v) return folder(v); } catch (_) { /* storage blocked */ }
  return FLUENT_EMOJI_BASE;
}

/** THE Openverse search: `route` on Fred's worker (cloud/preset-worker/src/openverse-route.js: the registered key lives there as worker
 *  secrets, never in the app; whitelisted params only), the worker being the page's window.BSPLINE_PRESETS_API_URL (the one the
 *  cloud projects use; a loopback page gets a dead address, so local runs never reach the real API); the filters every search sends. */
export const OPENVERSE_API = Object.freeze({
  route: 'openverse/images',
  licences: Object.freeze(['cc0', 'pdm', 'by', 'by-sa', 'by-nc', 'by-nc-sa']), // adapt + share (Fred doesn't sell carvings: NC is fine); never ND
  pageSize: 20,
});
/** The Openverse results' filter (the sheet's second strip, shown while Openverse is searched): each kind's extra params. All asks
 *  with no category (drawings, photos, scanned artworks); Drawings = the illustration SVGs the library started with; Photos = photographs. */
export const OPENVERSE_KINDS = Object.freeze([
  Object.freeze({ id: 'all', label: 'All', params: Object.freeze({}) }),
  Object.freeze({ id: 'drawings', label: 'Drawings', params: Object.freeze({ category: 'illustration', extension: 'svg' }) }),
  Object.freeze({ id: 'photos', label: 'Photos', params: Object.freeze({ category: 'photograph' }) }),
]);
export const OPENVERSE_KIND_DEFAULT = 'all';
const openverseKind = (id) => OPENVERSE_KINDS.find((k) => k.id === id) || OPENVERSE_KINDS.find((k) => k.id === OPENVERSE_KIND_DEFAULT);
/** Whether an online result's picture is an SVG (drawn sharp at any size) rather than a raster (a photo, a PNG). */
export const isSvgPicture = (filetype, url) => String(filetype || '').toLowerCase() === 'svg' || /\.svg(?:[?#]|$)/i.test(String(url || ''));
/** The worker's Openverse search URL, or '' when the page names no worker (then Openverse is "unavailable"). */
export function openverseSearchUrl(api = OPENVERSE_API, cloud = globalThis.BSPLINE_PRESETS_API_URL) {
  const base = String(cloud || '').trim().replace(/\/+$/, '');
  return base ? `${base}/${api.route}` : '';
}
/** Openverse's licence codes as the card shows them. */
const LICENCE_LABEL = Object.freeze({ cc0: 'CC0', pdm: 'Public domain', by: 'CC BY', 'by-sa': 'CC BY-SA', 'by-nc': 'CC BY-NC', 'by-nc-sa': 'CC BY-NC-SA' });
export const licenceText = (code, version) => `${LICENCE_LABEL[code] || String(code || '').toUpperCase()}${version && code !== 'pdm' && code !== 'cc0' ? ` ${version}` : ''}`;
/** Session state of the online searches: each query's answer once, and the time a throttled source may be asked again. */
const _online = { cache: new Map(), until: new Map() };
export function _resetOnlineForTests() { _online.cache.clear(); _online.until.clear(); }
/** A throttled source's error (the sheet shows `limitLine`, never a crash). */
export class SourceLimitError extends Error {}

/** One Openverse search of `kind` (OPENVERSE_KINDS id): the cards for `query` ({ row: { name, id }, source, url, thumb, raster, kind,
 *  credit }), or throws (SourceLimitError when throttled). An empty query asks nothing. */
async function searchOpenverse(query, fetchImpl, { kind = OPENVERSE_KIND_DEFAULT } = {}, api = OPENVERSE_API, now = Date.now()) {
  const q = String(query || '').trim();
  if (!q) return [];
  const k = openverseKind(kind);
  const key = `openverse|${k.id}|${q.toLowerCase()}`;
  if (_online.cache.has(key)) return _online.cache.get(key);
  const until = _online.until.get('openverse') || 0;
  if (now < until) throw new SourceLimitError('limit');
  const params = new URLSearchParams({ q, license: api.licences.join(','), ...k.params, page_size: String(api.pageSize), mature: 'false' });
  const base = openverseSearchUrl(api);
  if (!base) throw new Error('no worker');
  let res;
  try { res = await fetchImpl(`${base}?${params}`); } catch (_) { throw new Error('offline'); }
  let body = null;
  try { body = await res.json(); } catch (_) { body = null; }
  const detail = body && typeof body.detail === 'string' ? body.detail : '';
  if (res.status === 429 || /throttled/i.test(detail)) {
    const secs = Number((/available in (\d+) seconds/i.exec(detail) || [])[1]) || 3600;
    _online.until.set('openverse', now + secs * 1000);
    throw new SourceLimitError('limit');
  }
  if (!res.ok || !body || !Array.isArray(body.results)) throw new Error(`answered ${res.status}`);
  const allowed = new Set(api.licences);
  const cards = body.results.filter((r) => r && r.url && allowed.has(r.license) && !r.mature).map((r) => {
    const raster = !isSvgPicture(r.filetype, r.url);
    return {
      row: { name: r.title || 'Untitled', id: r.id, emoji: '' },
      source: OPENVERSE_SOURCE,
      url: r.url,
      thumb: raster && r.thumbnail ? r.thumbnail : '', // a photo's grid picture: Openverse's small copy, not the full-size file
      raster,
      kind: r.category === 'photograph' ? 'photo' : 'drawing',
      filetype: r.filetype || '',
      credit: { title: r.title || '', creator: r.creator || '', creatorUrl: r.creator_url || '', licence: r.license, licenceVersion: r.license_version || '',
        licenceUrl: r.license_url || '', sourceUrl: r.foreign_landing_url || '', attribution: r.attribution || '' },
    };
  });
  _online.cache.set(key, cards);
  return cards;
}
const OPENVERSE_SOURCE = Object.freeze({ id: 'openverse', label: 'Openverse', online: true, licence: 'per image',
  credit: 'Drawings and photos found with Openverse (openverse.org); not endorsed or certified by Openverse. Each keeps its own licence and creator credit (on its card, and on the layer it makes).',
  limitLine: 'Openverse limit reached, try later.', failLine: 'Openverse unavailable.',
  kinds: OPENVERSE_KINDS, kindDefault: OPENVERSE_KIND_DEFAULT,
  search: (query, fetchImpl, opts) => searchOpenverse(query, fetchImpl, opts) });

export const ICON_SOURCES = Object.freeze([
  Object.freeze({ id: 'noto', label: 'Noto', bit: 1, licence: 'Apache 2.0',
    credit: 'Noto Emoji © Google, Apache License 2.0 (github.com/googlefonts/noto-emoji).',
    srcOf: (row) => notoEmojiSrc(row.emoji) }),
  Object.freeze({ id: 'fluent', label: 'Fluent', bit: 2, licence: 'MIT',
    credit: 'Fluent Emoji (Flat) © Microsoft Corporation, MIT License (github.com/microsoft/fluentui-emoji).',
    srcOf: (row, base = fluentEmojiBase()) => (row.fluent ? `${folder(base)}${row.fluent}.svg` : '') }),
  OPENVERSE_SOURCE,
]);
/** The sources answered from the index (instant) and the ones asked over the network. */
export const LOCAL_SOURCES = Object.freeze(ICON_SOURCES.filter((s) => !s.online));
export const ONLINE_SOURCES = Object.freeze(ICON_SOURCES.filter((s) => s.online));
export const ICON_ALL = Object.freeze({ id: 'all', label: 'All' });
/** The sheet's tabs (filters), in order. */
export const ICON_FILTERS = Object.freeze([ICON_ALL, ...ICON_SOURCES.map((s) => Object.freeze({ id: s.id, label: s.label }))]);
/** The index's own credit (its names and keywords). */
export const ICON_NAMES_CREDIT = 'Emoji names and keywords: Unicode CLDR, Unicode License v3.';
export const iconSourceById = (id) => ICON_SOURCES.find((s) => s.id === id) || null;

const words = (s) => String(s || '').toLowerCase().split(/[\s,:;.()\-–_/|]+/).filter(Boolean);

/** The index file's JSON ({ v: 1, items: [[emoji, name, 'kw|kw', bits, fluentName?], ...] }) as rows
 *  { i, emoji, name, keywords, bits, fluent, nameWords, keyWords }. */
export function parseEmojiIndex(json) {
  if (!json || !Array.isArray(json.items)) throw new Error('the icon list is not readable');
  return json.items.map(([emoji, name, kw, bits, fluent], i) => {
    const keywords = kw ? String(kw).split('|') : [];
    return { i, emoji, name, keywords, bits: bits | 0, fluent: fluent || '', nameWords: words(name), keyWords: keywords.flatMap(words) };
  });
}

const HERE = import.meta.url; // (a direct `new URL(x, import.meta.url)` is rewritten by the test bundler)
const indexUrl = () => new URL(`../${EMOJI_INDEX_PATH}`, HERE).href;
let _index = null; // the session's load (a failed one is forgotten: the next open tries again)
/** The parsed index, fetched once (lazily: the picker's first open). Rejects with a sentence when it can't be had. */
export function loadEmojiIndex(fetchImpl = (...a) => globalThis.fetch(...a)) {
  if (_index) return _index;
  _index = (async () => {
    let res;
    try { res = await fetchImpl(indexUrl()); } catch (_) { throw new Error('No connection: the icon list could not load.'); }
    if (!res || !res.ok) throw new Error(`The icon list could not load (${res ? res.status : 'no answer'}).`);
    return parseEmojiIndex(await res.json());
  })();
  _index.catch(() => { _index = null; });
  return _index;
}
export function _resetEmojiIndexForTests() { _index = null; }

/** A row's match rank for the query's words `q` (lowercase): 0 its name exactly, 1 every word starts a name word, 2 every word
 *  starts a name or keyword word, -1 no match. An empty query matches everything (rank 0). */
function rankOf(row, q, text) {
  if (!q.length) return 0;
  if (text === row.name.toLowerCase() || text === row.emoji) return 0;
  const starts = (list, w) => list.some((x) => x.startsWith(w));
  if (q.every((w) => starts(row.nameWords, w))) return 1;
  if (q.every((w) => starts(row.nameWords, w) || starts(row.keyWords, w))) return 2;
  return -1;
}

/** The cards for `query` under filter `filterId` ('all' or a source id): [{ row, source }] in the stable order (see the header). */
export function searchIcons(rows, query, filterId = ICON_ALL.id) {
  const text = String(query || '').trim().toLowerCase();
  const q = words(text);
  const sources = filterId === ICON_ALL.id ? LOCAL_SOURCES : LOCAL_SOURCES.filter((s) => s.id === filterId);
  const hits = [];
  for (const row of rows) {
    if (!sources.some((s) => row.bits & s.bit)) continue;
    const r = rankOf(row, q, text);
    if (r >= 0) hits.push([r, row]);
  }
  hits.sort((a, b) => a[0] - b[0] || a[1].i - b[1].i);
  const out = [];
  for (const [, row] of hits) for (const s of sources) if (row.bits & s.bit) out.push({ row, source: s });
  return out;
}

/** The picture URL of a card (an online card carries its own). */
export const iconSrc = (card) => card.url || card.source.srcOf(card.row);
