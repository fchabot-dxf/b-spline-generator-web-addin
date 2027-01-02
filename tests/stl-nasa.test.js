/**
 * NASA 3D Resources as the third library of the STL sheet (core/stl/nasa.js, tools/build_nasa_catalog.mjs, the baked
 * data/stl-catalog-nasa.json). Real shapes: the shipped catalog file, a slice of the repo's real GitHub tree
 * (tests/fixtures/nasa/tree-sample.json), a real NASA STL (Orion plug, Galileo probe) and a real Draco GLB (alm.glb, 0.7 MB, read
 * by byte range; its loader is the only stub: node has no THREE). NO network.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  NASA_SOURCE, nasaCatalogUrl, fetchNasaPage, filterNasa, nasaTile, downloadNasaSoup, _resetNasaCatalogForTests,
} from '../bspline-frame-builder/b-spline-gen/html/core/stl/nasa.js';
import { STL_LIBRARIES, libraryById, opsOf, downloadLibrarySoup, traitsOf } from '../bspline-frame-builder/b-spline-gen/html/core/stl/libraries.js';
import { _resetGltfLoaderForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/gltf.js';
import { rotationMatrix } from '../bspline-frame-builder/b-spline-gen/html/core/stl/raster.js';
import { parseStl } from '../bspline-frame-builder/b-spline-gen/html/core/stl/parse.js';
import { openStlLibrarySheet, SIZE_LOOKUP_DELAY_MS } from '../bspline-frame-builder/b-spline-gen/html/main/stl-library-sheet.js';
import { renderStlPanel, bindStlPanel, _resetStlPanelForTests } from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import { modelsFromTree, buildCatalog, slugOf } from '../tools/build_nasa_catalog.mjs';

const CATALOG_FILE = 'bspline-frame-builder/b-spline-gen/html/data/stl-catalog-nasa.json';
const catalog = () => JSON.parse(readFileSync(CATALOG_FILE, 'utf8'));
const bytes = (name) => { const b = readFileSync(`tests/fixtures/nasa/${name}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const $ = (id) => document.getElementById(id);
const flush = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const RAW = 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/';

/** fetch: the catalog, the raw files (Range answered with 206 + Content-Range), everything else 404. */
function nasaFetch({ files = {}, catalogBody = null } = {}) {
  return vi.fn(async (url, init) => {
    const s = String(url);
    if (s === nasaCatalogUrl()) return catalogBody ? catalogBody() : new Response(JSON.stringify(catalog()), { status: 200, headers: { 'content-type': 'application/json' } });
    const key = Object.keys(files).find((k) => s === `${RAW}${k.split('/').map(encodeURIComponent).join('/')}`);
    if (key) {
      const buf = files[key];
      const range = init && init.headers && init.headers.Range;
      if (range) {
        const [a, b] = /bytes=(\d+)-(\d+)/.exec(range).slice(1).map(Number);
        const part = buf.slice(a, Math.min(b + 1, buf.byteLength));
        return new Response(part, { status: 206, headers: { 'content-range': `bytes ${a}-${a + part.byteLength - 1}/${buf.byteLength}` } });
      }
      return new Response(buf, { status: 200, headers: { 'content-length': String(buf.byteLength) } });
    }
    return new Response('not stubbed', { status: 404 });
  });
}

const saved = {};
beforeEach(() => {
  Object.assign(saved, { stl: P.stlLayers, w: P.widthIn, h: P.heightIn, three: globalThis.THREE });
  P.widthIn = 7; P.heightIn = 9; delete P.stlLayers;
  document.body.innerHTML = '<div id="stlLayerBody"></div>';
  _resetStlPanelForTests();
  _resetNasaCatalogForTests();
  _resetGltfLoaderForTests();
});
afterEach(() => {
  for (const o of document.querySelectorAll('.cad-modal-overlay')) o.remove();
  if (saved.stl === undefined) delete P.stlLayers; else P.stlLayers = saved.stl;
  P.widthIn = saved.w; P.heightIn = saved.h;
  if (saved.three === undefined) delete globalThis.THREE; else globalThis.THREE = saved.three;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('N1. the baked catalog (data/stl-catalog-nasa.json)', () => {
  it('every entry is a loadable STL or GLB of a declared section, with a numeric size; nothing else is listed', () => {
    const cat = catalog();
    expect(cat).toMatchObject({ v: 1, source: 'nasa', base: RAW });
    expect(cat.models.length).toBe(599);
    expect(new Set(cat.models.map((m) => m.id)).size).toBe(cat.models.length);
    for (const m of cat.models) {
      expect(m.k === 'stl' || m.k === 'glb', m.id).toBe(true);
      expect(m.id.toLowerCase().endsWith(`.${m.k}`), m.id).toBe(true);
      expect(m.id.startsWith(m.s === 'model' ? '3D Models/' : '3D Printing/'), m.id).toBe(true);
      expect(Number.isFinite(m.b) && m.b > 0, m.id).toBe(true);
      expect(typeof m.t === 'string' && m.t.length > 0, m.id).toBe(true);
      expect(m.p !== '' || m.c === '', m.id).toBe(true); // a CDN thumbnail needs a picture
    }
    expect(new Set(cat.models.map((m) => m.id.split('/').slice(0, 2).join('/'))).size).toBe(314); // 333 folders - 19 with nothing readable
  });
  it('big files are LISTED with their size (owner: no hiding): 35 are over 20 MB', () => {
    const big = catalog().models.filter((m) => m.b > 20e6);
    expect(big).toHaveLength(35);
    expect(Math.max(...big.map((m) => m.b))).toBeGreaterThan(90e6);
  });
});

describe('N2. tools/build_nasa_catalog.mjs on a slice of the real GitHub tree', () => {
  const tree = JSON.parse(readFileSync('tests/fixtures/nasa/tree-sample.json', 'utf8'));
  const models = modelsFromTree(tree);
  const by = (id) => models.find((m) => m.id === id);
  it('drops the folder of BLEND files only and the Images and Textures section; lists STL and GLB files', () => {
    expect(models.map((m) => m.id)).not.toContainEqual(expect.stringContaining('Curiosity Rover (MSL)'));
    expect(models.map((m) => m.id)).not.toContainEqual(expect.stringContaining('Images and Textures'));
    expect(models).toHaveLength(11);
    expect(models.every((m) => m.k === 'stl' || m.k === 'glb')).toBe(true);
  });
  it('a one-model folder is titled by the folder; several files are titled by the part; section, format and size come from the path', () => {
    expect(by('3D Models/1999 RQ36 asteroid/1999 RQ36 asteroid.glb')).toMatchObject({ t: '1999 RQ36 asteroid', s: 'model', k: 'glb', b: 329596, p: '1999 RQ36 asteroid.png' });
    expect(by('3D Printing/Galileo/Galileo probe.stl')).toMatchObject({ t: 'Galileo probe', s: 'printable', k: 'stl', p: 'Galileo.png' });
    expect(by('3D Printing/Moon/Moon (far side).stl').t).toBe('Moon (far side)');
    expect(by('3D Models/Aquarius (B)/Aquarius (B) (compact).glb').t).toBe('Aquarius (B) (compact)');
    // a folder holding an STL set and a GLB lists both formats
    expect(models.filter((m) => m.id.startsWith('3D Printing/Crab Nebula/')).map((m) => m.k).sort()).toEqual(['glb', 'stl', 'stl', 'stl']);
  });
  it('the thumbnail slug keeps parentheses and joins the rest with hyphens; a CDN that answers 404 leaves c empty', async () => {
    expect(slugOf('Aqua (A)')).toBe('aqua-(a)');
    expect(slugOf('70-meter Dish')).toBe('70-meter-dish');
    const seen = [];
    const fetchImpl = async (url) => { seen.push(url); return { status: /galileo/.test(url) ? 200 : 404, arrayBuffer: async () => new ArrayBuffer(0) }; };
    const cat = await buildCatalog(tree, { check: true, built: '2027-01-01', fetchImpl });
    expect(cat).toMatchObject({ v: 1, source: 'nasa', built: '2027-01-01', base: RAW });
    expect(cat.models.find((m) => m.id.endsWith('Galileo probe.stl')).c).toBe('galileo');
    expect(cat.models.find((m) => m.id.endsWith('1999 RQ36 asteroid.glb')).c).toBe('');
    expect(seen.find((u) => /galileo/.test(u))).toBe('https://assets.science.nasa.gov/dynamicimage/assets/science/cds/3d/resources/printable/galileo/Galileo.png?w=300&h=300&fit=clip');
    expect(seen.filter((u) => /galileo/.test(u))).toHaveLength(1); // one request per picture, not per file
  });
});

describe('N3. fetchNasaPage: a client-side search and paging over the baked catalog', () => {
  it('no words: all 599 in 24-tile pages; the catalog is fetched once for every page', async () => {
    const f = nasaFetch();
    const p0 = await fetchNasaPage({ page: 0 }, f);
    const p1 = await fetchNasaPage({ page: 1 }, f);
    const last = await fetchNasaPage({ page: 24 }, f);
    expect(p0.total).toBe(599);
    expect(p0.tiles).toHaveLength(24);
    expect(p1.tiles).toHaveLength(24);
    expect(p1.tiles[0].id).not.toBe(p0.tiles[0].id);
    expect(last.tiles).toHaveLength(599 - 24 * 24);
    expect((await fetchNasaPage({ page: 25 }, f)).tiles).toHaveLength(0);
    expect(f.mock.calls).toHaveLength(1);
  });
  it('words: every word somewhere in the title, any case; no hit: total 0', async () => {
    const f = nasaFetch();
    const r = await fetchNasaPage({ q: '  HUBBLE telescope ' }, f);
    expect(r.total).toBeGreaterThan(3);
    expect(r.tiles.every((t) => /hubble/i.test(t.title) && /telescope/i.test(t.title))).toBe(true);
    expect((await fetchNasaPage({ q: 'zzzqqq' }, f)).total).toBe(0);
    expect(filterNasa(catalog(), 'galileo probe').map((m) => m.t)).toEqual(['Galileo probe', 'Galileo without probe']);
  });
  it('a tile has the SMK shape: id, title, format, file url (encoded), the listed size, pictures, section, licence', async () => {
    const [t] = (await fetchNasaPage({ q: 'galileo probe' }, nasaFetch())).tiles;
    expect(t).toEqual({
      id: '3D Printing/Galileo/Galileo probe.stl', title: 'Galileo probe', format: 'stl',
      url: `${RAW}3D%20Printing/Galileo/Galileo%20probe.stl`, sizeBytes: 37884,
      thumbUrl: 'https://assets.science.nasa.gov/dynamicimage/assets/science/cds/3d/resources/printable/galileo/Galileo.png?w=300&h=300&fit=clip',
      previewUrl: 'https://assets.science.nasa.gov/dynamicimage/assets/science/cds/3d/resources/printable/galileo/Galileo.png?w=800&h=800&fit=clip',
      type: 'printable', dims: null, licence: NASA_SOURCE.licence,
    });
  });
  it('a picture the NASA CDN does not know shows the repo\'s own PNG', () => {
    const cat = catalog();
    const m = cat.models.find((x) => x.p && !x.c);
    const t = nasaTile(cat, m);
    expect(t.thumbUrl.startsWith(RAW)).toBe(true);
    expect(t.thumbUrl.endsWith(encodeURIComponent(m.p))).toBe(true);
  });
  it('a refused catalog: a readable Error; the next search asks again', async () => {
    await expect(fetchNasaPage({}, nasaFetch({ catalogBody: () => new Response('no', { status: 503, statusText: 'Unavailable' }) }))).rejects.toThrow('The NASA catalog answered 503 Unavailable.');
    const f = nasaFetch();
    expect((await fetchNasaPage({}, f)).total).toBe(599);
  });
});

describe('N4. downloadNasaSoup: an STL through the STL parse with progress, a GLB through the Draco path', () => {
  it('an STL: the triangles of the file, progress reported per chunk', async () => {
    const f = nasaFetch({ files: { '3D Printing/Galileo/Galileo probe.stl': bytes('galileo-probe.stl') } });
    const progress = [];
    const soup = await downloadNasaSoup(`${RAW}3D%20Printing/Galileo/Galileo%20probe.stl`, f, { onProgress: (got, total) => progress.push([got, total]) });
    expect(soup).toEqual(parseStl(bytes('galileo-probe.stl')).soup);
    expect(soup.length).toBe(756 * 9);
    expect(progress.at(-1)).toEqual([37884, 37884]);
  });
  it('a refused STL download: an Error naming the host', async () => {
    await expect(downloadNasaSoup(`${RAW}x.stl`, nasaFetch())).rejects.toThrow('raw.githubusercontent.com answered 404');
  });
  it('a GLB: geometry only by byte RANGE (no full download), its textures stripped before the loader; the scene is the soup', async () => {
    let parsed = null;
    const mesh = { isMesh: true, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
      geometry: { attributes: { position: { array: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), itemSize: 3, count: 3 } }, index: null, dispose() {} } };
    const scene = { updateMatrixWorld() {}, traverse(fn) { fn(scene); fn(mesh); } };
    globalThis.THREE = {
      DRACOLoader: class { setDecoderPath() { return this; } },
      GLTFLoader: class { setDRACOLoader() { return this; } parse(buf, path, ok) { parsed = buf; ok({ scene }); } },
    };
    const path = '3D Models/Apollo Lunar Module/Apollo Lunar Module.glb';
    const f = nasaFetch({ files: { [path]: bytes('alm.glb') } });
    const soup = await downloadNasaSoup(`${RAW}${path.split('/').map(encodeURIComponent).join('/')}`, f);
    expect(Array.from(soup)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect(f.mock.calls.every(([, init]) => init && init.headers && init.headers.Range)).toBe(true);
    const dv = new DataView(parsed);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(parsed, 20, dv.getUint32(12, true))));
    expect(JSON.parse(new TextDecoder().decode(new Uint8Array(bytes('alm.glb'), 20, new DataView(bytes('alm.glb')).getUint32(12, true)))).images.length).toBeGreaterThan(0); // the recorded GLB has textures ...
    expect(json.images).toBeUndefined();   // ... the loader gets none
    expect(json.textures).toBeUndefined();
    expect(json.extensionsUsed || []).not.toContain('EXT_texture_webp');
  });
});

describe('N5. the library registration: STL_LIBRARIES, LIBRARY_OPS, the record, the per-format traits', () => {
  it('NASA is the third declared library, with the declared credit; no shape data', () => {
    expect(STL_LIBRARIES.map((l) => l.id)).toEqual(['smithsonian', 'smk', 'nasa']);
    expect(libraryById('nasa')).toBe(NASA_SOURCE);
    expect(NASA_SOURCE).toMatchObject({ id: 'nasa', short: 'NASA', host: 'raw.githubusercontent.com', shape: false,
      credit: 'NASA 3D Resources (some models by contributors listed in the NASA README)' });
  });
  it('the source record and its ref round-trip (Stored-detail re-download after a reload)', () => {
    const ops = opsOf(NASA_SOURCE);
    const [t] = filterNasa(catalog(), 'galileo probe').map((m) => nasaTile(catalog(), m));
    const rec = ops.sourceRecord(t);
    expect(rec).toEqual({ provider: 'nasa', id: t.id, title: 'Galileo probe', uri: t.url });
    expect(ops.refOf(rec)).toEqual({ id: t.id, uri: t.url });
    expect(ops.fileUrl(t)).toBe(t.url);
  });
  it('traits: an STL is laid flat at Insert and turned upright in the preview; a GLB (glTF Y-up) is as stored', () => {
    expect(traitsOf(NASA_SOURCE, { format: 'stl' })).toMatchObject({ orient: 'layFlat', previewTurn: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] });
    expect(traitsOf(NASA_SOURCE, { format: 'glb' })).toMatchObject({ orient: null, previewTurn: null });
    const smk = libraryById('smk');
    expect(traitsOf(smk, { format: 'stl' })).toBe(smk); // a single-format library is itself
  });
  it('Turn in 3D (preview) turns an STL Z-up -> Y-up (x, y, z) -> (x, z, -y); the Insert download keeps it as stored', async () => {
    const path = '3D Printing/Galileo/Galileo probe.stl';
    const f = nasaFetch({ files: { [path]: bytes('galileo-probe.stl') } });
    const ref = { id: path, uri: `${RAW}${path.split('/').map(encodeURIComponent).join('/')}` };
    const stored = await downloadLibrarySoup(NASA_SOURCE, ref, f);
    const view = await downloadLibrarySoup(NASA_SOURCE, ref, f, { preview: true });
    for (let i = 0; i < stored.length; i += 3) {
      expect(view[i]).toBeCloseTo(stored[i], 4);
      expect(view[i + 1]).toBeCloseTo(stored[i + 2], 4);
      expect(view[i + 2]).toBeCloseTo(-stored[i + 1], 4);
    }
  });
});

describe('N6. the sheet: NASA among the libraries', () => {
  const tiles = () => [...document.querySelectorAll('.stl-lib-tile')];
  const choose = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('change', { bubbles: true })); };
  const open = (f) => openStlLibrarySheet({ libraries: STL_LIBRARIES, fetchImpl: f, onPick: vi.fn() });
  it('All libraries searches NASA too: its tiles are badged NASA with the listed size; the others failing leaves it showing', async () => {
    const f = nasaFetch(); // Smithsonian and SMK answer 404 here
    open(f);
    await flush();
    expect([...$('stlLibLibrary').options].map((o) => o.value)).toEqual(['all', 'smithsonian', 'smk', 'nasa']);
    const nasa = tiles().filter((t) => t.getAttribute('data-library') === 'nasa');
    expect(nasa).toHaveLength(24);
    expect(nasa[0].querySelector('.stl-lib-badge').textContent).toBe('NASA');
    expect(nasa[0].querySelector('.stl-lib-size').textContent).toMatch(/^\d+(\.\d)? MB$/);
    expect($('stlLibTotals').textContent).toContain('NASA 599');
  });
  it('NASA alone: a word search, paging, the credit line, and a Shape filter leaves it out with a note', async () => {
    const f = nasaFetch();
    open(f);
    await flush();
    choose('stlLibLibrary', 'nasa');
    await flush();
    expect(document.querySelector('.stl-lib-credit').textContent).toBe('NASA 3D Resources (some models by contributors listed in the NASA README)');
    expect($('stlLibShape').hidden).toBe(true);
    $('stlLibQuery').value = 'eclipse 2017';
    $('stlLibSearch').click();
    await flush();
    expect(tiles().length).toBeGreaterThan(20);
    expect(tiles().every((t) => /eclipse/i.test(t.title))).toBe(true);
    choose('stlLibLibrary', 'all');
    await flush();
    choose('stlLibShape', 'flat');
    await flush();
    expect(tiles().some((t) => t.getAttribute('data-library') === 'nasa')).toBe(false);
    expect($('stlLibNotes').textContent).toMatch(/NASA: no shape data/);
  });
  it('the pane names the format of the SELECTED tile: an STL says STL download, a GLB says GLB file (geometry only)', async () => {
    const f = nasaFetch();
    open(f);
    await flush();
    choose('stlLibLibrary', 'nasa');
    $('stlLibQuery').value = 'crab nebula';
    $('stlLibSearch').click();
    await flush();
    const pick = (fmt) => tiles().find((t) => catalog().models.find((m) => m.id === t.getAttribute('data-model-id')).k === fmt);
    pick('glb').click();
    await flush();
    expect($('stlLibPaneInfo').textContent).toContain('GLB file:');
    expect($('stlLibPaneInfo').textContent).toContain('only its geometry downloads');
    pick('stl').click();
    await flush();
    expect($('stlLibPaneInfo').textContent).toContain('STL download:');
    expect($('stlLibPaneNote').textContent).toMatch(/^Turn in 3D downloads the model \(~/);
    expect($('stlLibPaneInfo').textContent).toContain('NASA 3D Resources');
    expect($('stlLibPaneInfo').textContent).not.toContain('checking the size'); // the catalog lists it: no request
    expect(SIZE_LOOKUP_DELAY_MS).toBeGreaterThan(0);
  });
});

describe('N7. Insert of a NASA STL: one layer, laid flat by its own axes, the source stored', () => {
  it('the Orion plug (a Y-up STL: 2.8 x 1 x 2.8, thin along Y) ends face up: its thin axis vertical', async () => {
    const path = '3D Printing/Orion Capsule/Orion Capsule (plug).stl';
    const f = nasaFetch({ files: { [path]: bytes('orion-plug.stl') } });
    vi.stubGlobal('fetch', f);
    renderStlPanel($('stlLayerBody')); bindStlPanel({});
    $('stlBrowseSi').click();
    await flush();
    choose2('stlLibLibrary', 'nasa');
    $('stlLibQuery').value = 'orion plug';
    $('stlLibSearch').click();
    await flush();
    document.querySelector(`.stl-lib-tile[data-library="nasa"][data-model-id="${path}"]`).click();
    $('stlLibInsert').click();
    await flush(30);
    expect(P.stlLayers).toHaveLength(1);
    const rec = P.stlLayers[0];
    expect(rec.source).toEqual({ provider: 'nasa', id: path, title: 'Orion Capsule (plug)', uri: `${RAW}3D%20Printing/Orion%20Capsule/Orion%20Capsule%20(plug).stl` });
    const R = rotationMatrix(rec.rotation.x, rec.rotation.y, rec.rotation.z); // world = R * local, row-major
    expect(Math.abs(R[8])).toBeLessThan(0.01);   // local Z is no longer the board's up ...
    expect(Math.abs(R[7])).toBeCloseTo(1, 3);    // ... local Y (the thin axis) is
    expect($('stlSource').textContent).toBe('From NASA 3D Resources: Orion Capsule (plug)');
  });
  function choose2(id, v) { $(id).value = v; $(id).dispatchEvent(new Event('change', { bubbles: true })); }
});
