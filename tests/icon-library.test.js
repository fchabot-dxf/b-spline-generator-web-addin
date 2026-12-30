/**
 * The Pixel ICON LIBRARY (Fred 2026-12-29: "an icon library we can add directly, with a search, like the STL one" -- Noto + Fluent
 * Emoji Flat; then "In the library we should be able to search them together"):
 *  - the search reads the real shipped index (data/emoji-index.json): a keyword finds an emoji whose name lacks it;
 *  - ONE search over every source: "cat" in All gives cards from both local sources (each with its badge), the tabs filter it;
 *  - the Fluent cards read the declared base (FLUENT_EMOJI_BASE, or a developer's local copy);
 *  - a tap places the icon INTO the selected Pixel feature, about 1 in, centred on it, ONE undo step -- the emoji burn's path;
 *  - offline: one clear line, nothing thrown;
 *  - Openverse (online drawings, advisor 2026-12-29): asked after the local cards (debounced), its cards AFTER them with licence +
 *    creator, only adapt + share licences, illustration SVGs; a 429 / throttled answer = one "limit reached" line, the local cards
 *    stay and it is not asked again until the time it named; a placed drawing keeps its credit on the layer.
 *    The Openverse answer is a REAL response captured once (2026-12-29, q=cat, category=illustration: tests/fixtures/openverse/
 *    images-q-cat-illustration.json); the throttled body is DRF's { detail } shape with the message measured that day.
 * Real shapes: the real index file, the real sheet, the real height panel on the real P; the fetch serves the real index and a real
 * Fluent picture (tests/fixtures/fluent/cat_face.svg); the canvas raster is a stand-in with the browser's { width, height, rgba }.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { takeUndoParts, restoreUndoParts } from '../bspline-frame-builder/b-spline-gen/html/editor/undo-parts.js';
import { decodedRaster, ensureRasterDecoded, _resetRasterCacheForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/raster.js';
import { _resetHeightCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/height/layer.js';
import {
  parseEmojiIndex, searchIcons, iconSrc, ICON_FILTERS, FLUENT_EMOJI_BASE, FLUENT_EMOJI_BASE_KEY, _resetEmojiIndexForTests,
  OPENVERSE_API, _resetOnlineForTests,
} from '../bspline-frame-builder/b-spline-gen/html/core/icon-library.js';
import { openIconLibrarySheet, iconSourceOf } from '../bspline-frame-builder/b-spline-gen/html/main/icon-library-sheet.js';
import { EMOJI_BURN_DEPS, LIBRARY_ICON_IN } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-emoji-burn.js';
import {
  initHeightPanel, _resetHeightPanelForTests, newHeightPatch, placeHeightIcon, whenHeightIdle, activeHeightLayer, addImagePatch,
} from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const INDEX = JSON.parse(readFileSync(path.join(HERE, '../bspline-frame-builder/b-spline-gen/html/data/emoji-index.json'), 'utf8'));
const CAT_SVG = readFileSync(path.join(HERE, 'fixtures/fluent/cat_face.svg'), 'utf8');
const CAT = '\u{1F431}'; // 🐱 cat face
const OPENVERSE_CAT = readFileSync(path.join(HERE, 'fixtures/openverse/images-q-cat-illustration.json'), 'utf8');
const OPENVERSE_THROTTLED = readFileSync(path.join(HERE, 'fixtures/openverse/throttled-429.json'), 'utf8');
const rows = parseEmojiIndex(INDEX);
/** The page's worker (window.BSPLINE_PRESETS_API_URL) and its Openverse route: the app never calls api.openverse.org itself. */
const WORKER = 'https://worker.test';
const OV = `${WORKER}/openverse/images`;

const NS = 'http://www.w3.org/2000/svg';
function makeEditor() {
  const g = document.createElementNS(NS, 'g');
  document.body.appendChild(g);
  return {
    _sketchLayer: { node: g, children: () => { const a = []; a.toArray = () => a; return a; } }, _layers: [],
    _undoStack: [], _currentMode: 'select', _selected: [],
    setMode(m) { this._currentMode = m; },
    _snapshotState() { return { svg: g.innerHTML, parts: takeUndoParts() }; },
    pushState() { this._undoStack.push(this._snapshotState()); },
    undo() { this._undoStack.pop(); const top = this._undoStack[this._undoStack.length - 1]; g.innerHTML = top.svg; restoreUndoParts(top.parts); },
    _deselect() {}, _notifyChange() {},
  };
}
const okText = (body) => ({ ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) });
/** The page's fetch, mocked: the shipped index, the real Fluent cat, Openverse's captured answer (`openverse`: 'ok' | 'throttled');
 *  anything else 404. */
function appFetch({ openverse = 'ok' } = {}) {
  const urls = [];
  const fn = async (url) => {
    urls.push(String(url));
    if (String(url).startsWith(OV)) {
      return openverse === 'throttled' ? { ok: false, status: 429, json: async () => JSON.parse(OPENVERSE_THROTTLED), text: async () => OPENVERSE_THROTTLED } : okText(OPENVERSE_CAT);
    }
    if (String(url).endsWith('/data/emoji-index.json')) return okText(JSON.stringify(INDEX));
    if (String(url).endsWith('/cat_face.svg')) return okText(CAT_SVG);
    return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
  };
  return { fn, urls };
}
/** The browser's raster of one picture (paintSvgCells' shape): its middle half an opaque orange (255, 160, 64), the rim transparent. */
function fakePaintSvgCells(cells, box, w, h) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = Math.round(h / 4); y < Math.round((3 * h) / 4); y++) for (let x = Math.round(w / 4); x < Math.round((3 * w) / 4); x++) rgba.set([255, 160, 64, 255], (y * w + x) * 4);
  return Promise.resolve({ width: w, height: h, rgba });
}

let ed;
const saved = {};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  _resetRasterCacheForTests(); _resetHeightCachesForTests(); _resetEmojiIndexForTests(); _resetOnlineForTests();
  Object.assign(saved, { hl: P.heightLayers, w: P.widthIn, h: P.heightIn, lo: P.layerOrder });
  Object.assign(P, { widthIn: 8, heightIn: 10, heightLayers: [], layerOrder: null });
  document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div>';
  localStorage.removeItem(FLUENT_EMOJI_BASE_KEY);
  _resetHeightPanelForTests();
  ed = makeEditor();
  window.svgEditor = ed;
  window.BSPLINE_PRESETS_API_URL = WORKER;
  initHeightPanel({});
  ed.pushState();
});
afterEach(() => {
  P.heightLayers = saved.hl; P.widthIn = saved.w; P.heightIn = saved.h; P.layerOrder = saved.lo;
  localStorage.removeItem(FLUENT_EMOJI_BASE_KEY);
  delete window.svgEditor; delete window.BSPLINE_PRESETS_API_URL; vi.useRealTimers();
});
const settle = async () => { for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(0); await whenHeightIdle(); } };

describe('the search (the shipped index)', () => {
  it('a keyword finds the emoji: "pet" -> cat face, though "pet" is not in its name; "cat" puts the exact name first', () => {
    const pet = searchIcons(rows, 'pet', 'noto').map((c) => c.row.emoji);
    expect(rows.find((r) => r.emoji === CAT).name).toBe('cat face');
    expect(pet).toContain(CAT);
    const cat = searchIcons(rows, 'cat', 'noto');
    expect(cat[0].row.name).toBe('cat'); // 🐈 the exact name
    expect(cat.map((c) => c.row.emoji)).toContain(CAT);
    expect(searchIcons(rows, 'zzqx', 'all')).toHaveLength(0);
  });
  it('ONE search over every source: "cat" in All gives Noto AND Fluent cards, an emoji\'s Noto card right before its Fluent one', () => {
    const all = searchIcons(rows, 'cat', 'all');
    const ids = new Set(all.map((c) => c.source.id));
    expect(ids.has('noto') && ids.has('fluent')).toBe(true);
    const i = all.findIndex((c) => c.row.emoji === CAT && c.source.id === 'noto');
    expect(all[i + 1]).toMatchObject({ source: { id: 'fluent' } });
    expect(all[i + 1].row.emoji).toBe(CAT);
    expect(ICON_FILTERS.map((f) => f.id)).toEqual(['all', 'noto', 'fluent', 'openverse']);
  });
  it('the Fluent cards read the declared base (and a developer\'s local copy when one is set)', () => {
    const card = searchIcons(rows, 'cat face', 'fluent').find((c) => c.row.emoji === CAT);
    expect(iconSrc(card)).toBe(`${FLUENT_EMOJI_BASE}cat_face.svg`);
    expect(FLUENT_EMOJI_BASE).toBe('https://fchabot-assets.pages.dev/fluent-emoji/flat/');
    localStorage.setItem(FLUENT_EMOJI_BASE_KEY, 'http://127.0.0.1:8899/fluent-emoji/flat');
    expect(iconSrc(card)).toBe('http://127.0.0.1:8899/fluent-emoji/flat/cat_face.svg');
    const noto = searchIcons(rows, 'cat face', 'noto').find((c) => c.row.emoji === CAT);
    expect(iconSrc(noto)).toBe('https://fchabot-assets.pages.dev/noto-emoji/svg/emoji_u1f431.svg');
  });
});

describe('the sheet', () => {
  it('opens on All: typing "cat" shows cards from both local sources with their badges; the Fluent tab keeps only Fluent cards', async () => {
    const f = appFetch();
    const sheet = openIconLibrarySheet({ fetchImpl: f.fn, onPick: () => {} });
    await sheet.ready;
    expect(f.urls.filter((u) => u.endsWith('/data/emoji-index.json'))).toHaveLength(1); // loaded on open, once
    const input = document.getElementById('iconLibQuery');
    input.value = 'cat';
    input.dispatchEvent(new Event('input'));
    const tiles = () => [...document.querySelectorAll('#iconLibGrid .icon-lib-tile')];
    const sources = new Set(tiles().map((t) => t.dataset.source));
    expect(sources).toEqual(new Set(['noto', 'fluent']));
    expect(tiles().every((t) => t.querySelector('.icon-lib-badge'))).toBe(true);
    expect([...document.querySelectorAll('#iconLibTabs .ui-tab')].map((b) => b.textContent)).toEqual(['All', 'Noto', 'Fluent', 'Openverse']);
    document.getElementById('iconLibTab_fluent').click();
    expect(tiles().length).toBeGreaterThan(0);
    expect(tiles().every((t) => t.dataset.source === 'fluent' && t.querySelector('img').src.startsWith(FLUENT_EMOJI_BASE))).toBe(true);
    expect(document.getElementById('iconLibCredit').textContent).toMatch(/MIT/);
    sheet.close();
    expect(document.getElementById('iconLibOverlay')).toBeNull();
  });
  it('offline: one clear line, no throw, no cards', async () => {
    const sheet = openIconLibrarySheet({ fetchImpl: async () => { throw new TypeError('Failed to fetch'); } });
    await sheet.ready;
    expect(document.getElementById('iconLibStatus').textContent).toMatch(/No connection/);
    expect(document.querySelectorAll('#iconLibGrid .icon-lib-tile')).toHaveLength(0);
    sheet.close();
  });
});

const online = async (sheet) => { for (let i = 0; i < 40; i++) await vi.advanceTimersByTimeAsync(50); await sheet.onlineSettled(); };

describe('Openverse, searched together with the local sources', () => {
  it('asks the worker\'s route (the page\'s BSPLINE_PRESETS_API_URL), never api.openverse.org; no worker named = one "unavailable" line', async () => {
    expect(OPENVERSE_API.route).toBe('openverse/images');
    expect(OPENVERSE_API.token).toBeUndefined(); // no key in the app
    const f = appFetch();
    let sheet = openIconLibrarySheet({ fetchImpl: f.fn });
    await sheet.ready;
    sheet.search('cat', { now: true });
    await online(sheet);
    expect(f.urls.filter((u) => /openverse/.test(u))).toEqual([expect.stringMatching(/^https:\/\/worker\.test\/openverse\/images\?/)]);
    sheet.close();
    _resetOnlineForTests();
    delete window.BSPLINE_PRESETS_API_URL;
    const g = appFetch();
    sheet = openIconLibrarySheet({ fetchImpl: g.fn });
    await sheet.ready;
    sheet.search('cat', { now: true });
    await online(sheet);
    expect(g.urls.filter((u) => /openverse/.test(u))).toEqual([]);
    expect(document.getElementById('iconLibNotes').textContent).toBe('Openverse unavailable.');
    expect(document.querySelectorAll('#iconLibGrid .icon-lib-tile[data-source="noto"]').length).toBeGreaterThan(0);
    sheet.close();
  });
  it('"cat" in All: Noto and Fluent at once, then Openverse\'s cards AFTER them (licence + creator), one debounced request with the declared filters', async () => {
    const f = appFetch();
    const sheet = openIconLibrarySheet({ fetchImpl: f.fn });
    await sheet.ready;
    const input = document.getElementById('iconLibQuery');
    for (const t of ['c', 'ca', 'cat']) { input.value = t; input.dispatchEvent(new Event('input')); await vi.advanceTimersByTimeAsync(100); }
    const tiles = () => [...document.querySelectorAll('#iconLibGrid .icon-lib-tile')];
    expect(new Set(tiles().map((t) => t.dataset.source))).toEqual(new Set(['noto', 'fluent'])); // the local ones answer at once
    const localCount = tiles().length;
    await online(sheet);
    const asked = f.urls.filter((u) => u.startsWith(OV));
    expect(asked).toHaveLength(1); // debounced: one request for "cat", none for "c" / "ca"
    const q = new URL(asked[0]).searchParams;
    expect(q.get('q')).toBe('cat');
    expect(q.get('license').split(',')).toEqual(['cc0', 'pdm', 'by', 'by-sa', 'by-nc', 'by-nc-sa']); // no ND
    expect(q.get('category')).toBe('illustration');
    expect(q.get('extension')).toBe('svg');
    const sources = tiles().map((t) => t.dataset.source);
    expect(new Set(sources)).toEqual(new Set(['noto', 'fluent', 'openverse']));
    expect(sources.slice(0, localCount).every((x) => x !== 'openverse')).toBe(true); // stable: the local cards stayed first
    expect(sources.slice(localCount).every((x) => x === 'openverse')).toBe(true);
    const first = document.querySelector('#iconLibGrid .icon-lib-tile[data-source="openverse"]');
    expect(first.dataset.id).toBe('5f0ae458-0cb9-496b-afa5-6291283251be'); // "Black Cat Vector" by Nicereddy, CC0
    expect(first.querySelector('.icon-lib-licence').textContent).toBe('CC0');
    expect(first.querySelector('.icon-lib-creator').textContent).toBe('by Nicereddy');
    expect(first.querySelector('img').getAttribute('src')).toBe('https://upload.wikimedia.org/wikipedia/commons/2/2b/Black_Cat_Vector.svg');
    expect(document.getElementById('iconLibCredit').textContent).toMatch(/not endorsed or certified by Openverse/);
    sheet.close();
  });
  it('throttled (429): one "Openverse limit reached, try later." line, the local cards stay, and it is not asked again until the time it named', async () => {
    const f = appFetch({ openverse: 'throttled' });
    const sheet = openIconLibrarySheet({ fetchImpl: f.fn });
    await sheet.ready;
    sheet.search('cat', { now: true });
    await online(sheet);
    expect(document.getElementById('iconLibNotes').textContent).toBe('Openverse limit reached, try later.');
    expect(document.querySelectorAll('#iconLibGrid .icon-lib-tile[data-source="noto"]').length).toBeGreaterThan(0);
    sheet.search('dog', { now: true });
    await online(sheet);
    expect(f.urls.filter((u) => u.startsWith(OV))).toHaveLength(1); // the limit respected: no second request
    expect(document.getElementById('iconLibNotes').textContent).toBe('Openverse limit reached, try later.');
    sheet.close();
  });
  it('a placed Openverse drawing keeps its credit on the layer (title, creator, licence, source page)', async () => {
    await newHeightPatch();
    await settle();
    const f = appFetch();
    let placing = null;
    const sheet = openIconLibrarySheet({ fetchImpl: f.fn,
      onPick: (card) => (placing = placeHeightIcon({ url: card.url, name: card.row.name, source: iconSourceOf(card) }, {}, { ...EMOJI_BURN_DEPS, fetch: async () => okText('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>'), paintSvgCells: fakePaintSvgCells, heightPanel: async () => ({ addImagePatch }) })) });
    await sheet.ready;
    sheet.setFilter('openverse');
    sheet.search('cat', { now: true });
    await online(sheet);
    document.querySelector('#iconLibGrid .icon-lib-tile[data-source="openverse"]').click();
    const r = await placing;
    await settle();
    expect(r.ok).toBe(true);
    const layer = P.heightLayers[0].layers[1];
    expect(layer.iconSource).toMatchObject({ library: 'openverse', id: '5f0ae458-0cb9-496b-afa5-6291283251be', url: 'https://upload.wikimedia.org/wikipedia/commons/2/2b/Black_Cat_Vector.svg',
      name: 'Black Cat Vector', credit: { title: 'Black Cat Vector', creator: 'Nicereddy', licence: 'cc0', licenceVersion: '1.0', sourceUrl: 'https://commons.wikimedia.org/w/index.php?curid=32160883' } });
    expect(layer.iconSource.credit.attribution).toMatch(/by Nicereddy is marked with CC0 1.0/);
  }, 30000);
});

describe('a tap places the icon into the selected Pixel feature', () => {
  it('the Fluent cat: a new LAYER of the selected feature (no new feature), 1 in, centred on it, grey = the mean of R, G, B; ONE undo', async () => {
    const feat = await newHeightPatch();
    await settle();
    const f = appFetch();
    const steps = ed._undoStack.length;
    const before = P.heightLayers;
    let placing = null;
    const sheet = openIconLibrarySheet({ fetchImpl: f.fn,
      onPick: (card) => (placing = placeHeightIcon({ url: card.url, name: card.row.name, source: iconSourceOf(card) }, {}, { ...EMOJI_BURN_DEPS, fetch: f.fn, paintSvgCells: fakePaintSvgCells, heightPanel: async () => ({ addImagePatch }) })) });
    await sheet.ready;
    sheet.setFilter('fluent');
    sheet.search('cat face');
    const tile = document.querySelector(`#iconLibGrid .icon-lib-tile[data-emoji="${CAT}"]`);
    tile.click();
    expect(document.getElementById('iconLibOverlay')).toBeNull(); // the pick closed the sheet
    const r = await placing;
    await settle();
    expect(r.reason).toBeUndefined();
    expect(r.ok).toBe(true);
    expect(f.urls).toContain(`${FLUENT_EMOJI_BASE}cat_face.svg`);
    expect(P.heightLayers).toHaveLength(1);
    const rec = P.heightLayers[0];
    expect(rec.id).toBe(feat.id);
    expect(activeHeightLayer().id).toBe(feat.id);
    expect(rec.layers).toHaveLength(2); // its empty base + the icon
    const layer = rec.layers[1];
    expect(layer.name).toBe('cat face');
    expect(layer.kind).toBe('image');
    // its source kept on the layer (the advisor 2026-12-29: a resize can re-bake it from the SVG)
    expect(layer.iconSource).toEqual({ library: 'fluent', id: '1f431', url: `${FLUENT_EMOJI_BASE}cat_face.svg`, name: 'cat face' });
    // batch-1229c merge with pixel-layer-transform: an SVG icon also keeps HOW to redraw it, so the layer box re-bakes it sharp
    expect(layer.vectorSource).toEqual({ kind: 'svg-url', url: `${FLUENT_EMOJI_BASE}cat_face.svg` });
    expect(layer.xform).toBeTruthy();
    expect(ed._undoStack.length).toBe(steps + 1);
    // the board is 8 x 10 in, the feature the whole board at 100 px/in: the icon's 1 in = 100 px, centred on the feature (0, 0)
    expect(LIBRARY_ICON_IN).toBe(1);
    await ensureRasterDecoded(layer.raster);
    const { cols, rows: R } = layer.raster;
    const v = decodedRaster(layer.raster);
    const full = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < cols; c++) if (v[r * cols + c] > 0.01) full.push([c, r]);
    const xs = full.map((p) => p[0]), ys = full.map((p) => p[1]);
    // the picture's middle half (0.5 in) holds the colour: 50 px wide, centred on the grid's centre
    expect(Math.max(...xs) - Math.min(...xs) + 1).toBeGreaterThanOrEqual(49);
    expect(Math.max(...xs) - Math.min(...xs) + 1).toBeLessThanOrEqual(52);
    expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo((cols - 1) / 2, 0);
    expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo((R - 1) / 2, 0);
    const mid = v[Math.round((R - 1) / 2) * cols + Math.round((cols - 1) / 2)];
    expect(mid).toBeCloseTo((255 + 160 + 64) / 3 / 255, 2); // the import's grey: the mean of R, G and B
    ed.undo();
    expect(P.heightLayers).toBe(before);
  }, 30000);
});
