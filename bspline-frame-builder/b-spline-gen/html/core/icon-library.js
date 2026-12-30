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
 * Online clipart sources (OpenClipart, Openverse) are NOT here: see the branch's report (no anonymous API / a few searches a day).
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

export const ICON_SOURCES = Object.freeze([
  Object.freeze({ id: 'noto', label: 'Noto', bit: 1, licence: 'Apache 2.0',
    credit: 'Noto Emoji © Google, Apache License 2.0 (github.com/googlefonts/noto-emoji).',
    srcOf: (row) => notoEmojiSrc(row.emoji) }),
  Object.freeze({ id: 'fluent', label: 'Fluent', bit: 2, licence: 'MIT',
    credit: 'Fluent Emoji (Flat) © Microsoft Corporation, MIT License (github.com/microsoft/fluentui-emoji).',
    srcOf: (row, base = fluentEmojiBase()) => (row.fluent ? `${folder(base)}${row.fluent}.svg` : '') }),
]);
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
  const sources = filterId === ICON_ALL.id ? ICON_SOURCES : ICON_SOURCES.filter((s) => s.id === filterId);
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

/** The picture URL of a card. */
export const iconSrc = (card) => card.source.srcOf(card.row);
