/**
 * MESH-SANDBOX (owner 2026-12-27): "a stl mesh should have a edit base model option, isolating it in its original shape, and
 * allowing to crop from either side, and maybe other basic feature, in a sandbox"; "allow to keep that option as we edit";
 * "but editing redownloads it?" -> the full original is kept on THIS DEVICE (IndexedDB 'originals', core/blob-store.js
 * BLOB_STORES keep 'device'), never in the project; the sandbox edits SETTINGS of the Mesh (crop box against the original's own
 * box, rotation, mirror), so a cut part comes back by widening the box. Real panel, real stamp pass, real ghost, real history.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { takeSnapshot, unifiedUndo, globalHistoryLog, globalRedoLog, scheduleUndoSnapshot } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { indexMesh, decodeMesh, meshBounds } from '../bspline-frame-builder/b-spline-gen/html/core/stl/mesh.js';
import { placeMesh } from '../bspline-frame-builder/b-spline-gen/html/core/stl/raster.js';
import { createStlLayer, stlPass, _resetStlCachesForTests } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import { ghostGeometry } from '../bspline-frame-builder/b-spline-gen/html/core/stl/ghost.js';
import { applyStampLayers } from '../bspline-frame-builder/b-spline-gen/html/core/engine/apply-stamp-layers.js';
import {
  BLOB_STORES, SESSION_BLOB_STORES, ORIGINAL_STORE, SESSION_BLOB_IDB, putOriginal, getOriginal, canKeepOriginals, _resetSessionBlobsForTests,
} from '../bspline-frame-builder/b-spline-gen/html/core/blob-store.js';
import { UNDO_BLOB_STORES } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import {
  renderStlPanel, bindStlPanel, addStlFromSoup, setStoredDetail, applyStlCrop, activeStlLayer, loadBaseModel, applyBaseEdit,
  BASE_MODEL_NOTES, STL_ACTIONS, _resetStlPanelForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';
import {
  openStlSandbox, openSandbox, SANDBOX_TOOLS, faceSides, mirroredSettings,
} from '../bspline-frame-builder/b-spline-gen/html/main/stl-sandbox.js';
import { EDITOR_ROW_MENU } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';
import { installFakeIndexedDB } from './helpers/fake-indexeddb.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => {
  const real = await orig();
  return { ...real, scheduleUndoSnapshot: vi.fn((...a) => real.scheduleUndoSnapshot(...a)) };
});

const $ = (id) => document.getElementById(id);
const flush = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const tri = (a, b, c) => [...a, ...b, ...c];
/** A closed box [x0,x1] x [y0,y1] x [z0,z1] as a triangle soup (12 triangles, outward winding). */
function boxSoup(x0, x1, y0, y1, z0, z1) {
  const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  return quads.flatMap(([a, b, c, d]) => [tri(v(a), v(b), v(c)), tri(v(a), v(c), v(d))]).flat();
}
/** The measured case (the mock, 2026-12-27): a standing relief 309.4 x 23.6 x 357.5 model units. */
const standing = () => Float32Array.from(boxSoup(0, 309.4, 0, 23.6, 0, 357.5));
/** An L-shaped (left-right asymmetric) slab: a mirror shows. */
const lSlab = () => Float32Array.from(boxSoup(-5, 5, -3, 3, 0, 1).concat(boxSoup(1, 5, -3, 3, 1, 4)));
const zExtent = (rec) => { const b = meshBounds(decodeMesh(rec.mesh).positions); return b.max[2] - b.min[2]; };
const applySnapshot = (snap) => { for (const k of Object.keys(snap.P)) if (k !== 'editorSvg' && k !== 'frame') P[k] = snap.P[k]; };
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const binaryStl = (soup) => {
  const n = soup.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) dv.setFloat32(84 + t * 50 + 12 + k * 4, soup[t * 9 + k], true);
  return buf;
};
const STL_URL = 'https://api.smk.dk/api/v1/download-3d/8623j340n_KAS2906-8_small.stl';
const SMK_SRC = { provider: 'smk', id: 'KAS2906/8', title: 'Relief', uri: STL_URL };
/** fetch for the SMK download: the STL itself (and its size probe); `down` = the library does not answer. */
function smkFetch({ down = false } = {}) {
  return vi.fn(async (url, init) => {
    if (down) throw new TypeError('Failed to fetch');
    if (init && init.headers && init.headers.Range) return new Response(new Uint8Array(1), { status: 206, headers: { 'content-range': 'bytes 0-0/815012' } });
    if (String(url).startsWith('https://api.smk.dk/api/v1/download-3d/')) return new Response(binaryStl(standing()), { status: 200 });
    return new Response('{}', { status: 404 });
  });
}
const downloads = (f) => f.mock.calls.filter(([u, init]) => String(u).includes('download-3d') && !(init && init.headers && init.headers.Range)).map(([u]) => String(u));
const centreBtn = () => document.querySelector('#stlSbBar [data-tool="centre"]');
const mount = () => { renderStlPanel($('stlLayerBody')); bindStlPanel({}); };
/** A reload: the page's memory is gone (the originals in memory too); IndexedDB stays. */
const reload = () => { _resetStlPanelForTests(); _resetSessionBlobsForTests(); _resetStlCachesForTests(); mount(); };

let fake = null;
const saved = {};
beforeEach(() => {
  Object.assign(saved, { stl: P.stlLayers, w: P.widthIn, h: P.heightIn });
  P.widthIn = 7; P.heightIn = 9; P.stlLayers = DEFAULT.stlLayers;
  document.body.innerHTML = '<div id="stlLayerBody"></div>';
  _resetStlPanelForTests(); _resetSessionBlobsForTests(); _resetStlCachesForTests();
  mount();
  globalHistoryLog.length = 0; globalRedoLog.length = 0;
  scheduleUndoSnapshot.mockClear();
});
afterEach(async () => {
  if (openSandbox()) openSandbox().cancel();
  await flush();
  DEFAULT.stlLayers.length = 0;
  P.stlLayers = saved.stl; P.widthIn = saved.w; P.heightIn = saved.h;
  globalHistoryLog.length = 0; globalRedoLog.length = 0;
  if (fake) { fake.uninstall(); fake = null; }
  _resetSessionBlobsForTests();
  vi.unstubAllGlobals();
});

describe('the bug measured on main: Apply crop -> Undo -> Stored detail brought the CUT part back', () => {
  it('after Undo the record is uncut, and more detail keeps it uncut (Z 357.5, not the cropped 221.6)', async () => {
    const rec = addStlFromSoup(standing(), 'Relief');
    expect(zExtent(rec)).toBeCloseTo(357.5, 0);
    takeSnapshot('add');
    await applyStlCrop(rec.id, { z: [0, 0.62] });
    expect(zExtent(activeStlLayer())).toBeCloseTo(221.6, 0);
    takeSnapshot('crop');
    unifiedUndo(applySnapshot);
    expect(activeStlLayer().crop).toBeUndefined();
    expect(zExtent(activeStlLayer())).toBeCloseTo(357.5, 0);
    await setStoredDetail(80000);
    expect(zExtent(activeStlLayer())).toBeCloseTo(357.5, 0); // main: 221.6 (the cut copy the crop had left in memory)
    expect(activeStlLayer().crop).toBeUndefined();
  });
});

describe('the declared parts', () => {
  it('the device store is one BLOB_STORES row, kept out of the session copy and out of undo', () => {
    expect(ORIGINAL_STORE).toMatchObject({ list: 'stlLayers', field: 'original', keep: 'device', idbStore: 'originals' });
    expect(BLOB_STORES).toContain(ORIGINAL_STORE);
    expect(SESSION_BLOB_STORES).not.toContain(ORIGINAL_STORE);
    expect(UNDO_BLOB_STORES).not.toContain(ORIGINAL_STORE);
    expect(SESSION_BLOB_IDB.version).toBe(2);
  });
  it('the card door and the row menu open the same sandbox; its tools are one table', async () => {
    expect(STL_ACTIONS.find((a) => a.id === 'stlEditBase')).toMatchObject({ tier: 'easy', group: 'head', icon: 'row-edit-base' });
    const entry = EDITOR_ROW_MENU.find((m) => m.id === 'editBase');
    expect(entry.applies({ kind: 'stl', id: 'x' })).toBe(true);
    expect(entry.applies({ kind: 'patch', id: 'x' })).toBe(false);
    expect(entry.uiIcon()).toBe('row-edit-base');
    const rec = addStlFromSoup(lSlab(), 'L');
    entry.run({ kind: 'stl', id: rec.id });
    await flush();
    expect($('stlSandbox')).toBeTruthy();
    expect([...document.querySelectorAll('#stlSbBar [data-tool]')].map((b) => b.dataset.tool)).toEqual(SANDBOX_TOOLS.map((t) => t.id));
    openSandbox().cancel();
    $('stlEditBase').click();
    await flush();
    expect($('stlSandbox')).toBeTruthy();
  });
  it('the box is fixed to the model; its faces are named by the screen side they face now (Top becomes Front after +90 X)', () => {
    expect(faceSides({ x: 0, y: 0, z: 0 }, {})).toEqual({ xmin: 'Left', xmax: 'Right', ymin: 'Front', ymax: 'Back', zmin: 'Bottom', zmax: 'Top' });
    const s = faceSides({ x: 90, y: 0, z: 0 }, {});
    expect([s.zmax, s.zmin, s.ymax]).toEqual(['Front', 'Back', 'Top']);
    expect(faceSides({ x: 0, y: 0, z: 0 }, { x: true }).xmax).toBe('Left'); // mirrored: its own +X looks left
  });
});

describe('non-destructive crop: the cut part comes back', () => {
  it('Done cuts; reopening shows the box; dragging the side back out brings the whole model back', async () => {
    const rec = addStlFromSoup(standing(), 'Relief');
    let ctl = await openStlSandbox(rec.id);
    expect(ctl.base.kind).toBe('original');
    ctl.setFace('zmax', 0.62);
    expect(Number($('stlSbCut_zmax').value)).toBeGreaterThan(0);
    await ctl.done();
    expect(zExtent(activeStlLayer())).toBeCloseTo(221.6, 0);
    ctl = await openStlSandbox(rec.id);
    expect(ctl.state.box.z[1]).toBeCloseTo(0.62, 6); // the earlier choice is there
    expect($('stlSbNote').textContent).toMatch(/earlier choices/);
    ctl.setFace('zmax', 1);
    await ctl.done();
    expect(zExtent(activeStlLayer())).toBeCloseTo(357.5, 0);
    expect('crop' in activeStlLayer()).toBe(false);
  });
  it('after a reload the original comes back from this device (round-trip through IndexedDB), so the cut part still comes back', async () => {
    fake = installFakeIndexedDB(); _resetSessionBlobsForTests();
    const rec = addStlFromSoup(standing(), 'Relief');
    await flush();
    expect(fake.store(SESSION_BLOB_IDB.name, 'originals').has(rec.original.h)).toBe(true);
    await applyStlCrop(rec.id, { z: [0, 0.62] });
    reload();
    const ctl = await openStlSandbox(rec.id);
    expect(ctl.base.kind).toBe('original');
    expect(zExtent({ mesh: activeStlLayer().mesh })).toBeCloseTo(221.6, 0);
    ctl.setFace('zmax', 1);
    await ctl.done();
    expect(zExtent(activeStlLayer())).toBeCloseTo(357.5, 0);
  });
});

describe('the device store', () => {
  it('putOriginal / getOriginal: the typed arrays come back equal; past the cap the least recent is dropped', async () => {
    expect(canKeepOriginals()).toBe(false); // no IndexedDB: nothing kept, nothing thrown
    expect(await putOriginal('k', indexMesh(standing()))).toBe(false);
    fake = installFakeIndexedDB(); _resetSessionBlobsForTests();
    expect(canKeepOriginals()).toBe(true);
    const m = indexMesh(lSlab());
    expect(await putOriginal('a', m)).toBe(true);
    const back = await getOriginal('a');
    expect(Array.from(back.positions)).toEqual(Array.from(m.positions));
    expect(Array.from(back.indices)).toEqual(Array.from(m.indices));
    expect(await getOriginal('none')).toBeNull();
    let t = Date.UTC(2030, 0, 1);
    const now = vi.spyOn(Date, 'now').mockImplementation(() => (t += 1000));
    for (let i = 0; i < ORIGINAL_STORE.cap; i++) await putOriginal(`k${i}`, m);
    now.mockRestore();
    expect(await getOriginal('a')).toBeNull(); // the oldest of cap + 1
    expect(await getOriginal('k0')).toBeTruthy();
  });
});

describe('without the original: the saved copy, with a note', () => {
  it('an own file on another device (no original kept): the saved copy, crop further only', async () => {
    const rec = addStlFromSoup(standing(), 'Relief');
    reload(); // no IndexedDB: the original is gone with the page
    const base = await loadBaseModel(rec.id);
    expect(base.kind).toBe('stored');
    expect(base.note).toBe(BASE_MODEL_NOTES.notOnDevice);
    const ctl = await openStlSandbox(rec.id);
    expect($('stlSbNote').textContent).toBe(BASE_MODEL_NOTES.notOnDevice);
    ctl.setFace('zmax', 0.5);
    await ctl.done();
    expect(zExtent(activeStlLayer())).toBeCloseTo(357.5 / 2, 0);
  });
  it('an older cut Mesh (saved before the original was kept) opens with its kept part as the base and says so', async () => {
    const rec = addStlFromSoup(standing(), 'Relief');
    await applyStlCrop(rec.id, { z: [0, 0.62] });
    const { original, ...older } = activeStlLayer(); // a record from before MESH-SANDBOX: no `original`
    P.stlLayers = [older];
    reload();
    const base = await loadBaseModel(rec.id);
    expect(base.kind).toBe('stored');
    expect(base.note).toBe(BASE_MODEL_NOTES.cutBefore);
    expect(meshBounds(base.mesh.positions).max[2] - meshBounds(base.mesh.positions).min[2]).toBeCloseTo(221.6, 0);
  });
});

describe('a library model: downloaded once, then kept on this device', () => {
  it('the second open after a reload fetches nothing', async () => {
    fake = installFakeIndexedDB(); _resetSessionBlobsForTests();
    const f = smkFetch();
    vi.stubGlobal('fetch', f);
    const rec = addStlFromSoup(standing(), 'Relief', { source: SMK_SRC });
    await flush();
    reload();
    // the import kept it already: a library model's first open after a reload reads the device too
    expect((await loadBaseModel(rec.id)).kind).toBe('original');
    expect(downloads(f)).toEqual([]);
    fake.clear(); reload(); // cleared storage: downloaded again (behind the loading card), then kept
    expect((await loadBaseModel(rec.id)).kind).toBe('original');
    expect(downloads(f)).toEqual([STL_URL]);
    await flush();
    reload();
    expect((await loadBaseModel(rec.id)).kind).toBe('original');
    expect(downloads(f)).toEqual([STL_URL]); // the second open: no network
  });
  it('the library not answering: the saved copy, with the reason', async () => {
    vi.stubGlobal('fetch', smkFetch({ down: true }));
    const rec = addStlFromSoup(standing(), 'Relief', { source: SMK_SRC });
    reload();
    const base = await loadBaseModel(rec.id);
    expect(base.kind).toBe('stored');
    expect(base.note).toMatch(/^Could not download Relief again \(.*\): you are editing the saved copy/);
  });
});

describe('Done = ONE write and ONE undo step; Cancel = nothing', () => {
  it('crop + turn + mirror + centre in one Done: one commit; Cancel writes nothing', async () => {
    const rec = addStlFromSoup(lSlab(), 'L');
    const before = activeStlLayer();
    scheduleUndoSnapshot.mockClear();
    let ctl = await openStlSandbox(rec.id);
    ctl.setFace('xmin', 0.2); ctl.tool('turn'); $('stlSbTurnZPlus').click(); ctl.tool('mirror'); $('stlSbMirrorX').click();
    centreBtn().click();
    ctl.cancel();
    expect(activeStlLayer()).toBe(before);
    expect(scheduleUndoSnapshot).not.toHaveBeenCalled();
    ctl = await openStlSandbox(rec.id);
    ctl.setFace('xmin', 0.2); ctl.tool('turn'); $('stlSbTurnZPlus').click(); ctl.tool('mirror'); $('stlSbMirrorX').click();
    centreBtn().click();
    expect(ctl.state.centre).toBe(true);
    expect(ctl.undo()).toBe(true); // the sandbox's own undo: Centre off again
    expect(ctl.state.centre).toBe(false);
    await ctl.done();
    expect(scheduleUndoSnapshot).toHaveBeenCalledTimes(1);
    const after = activeStlLayer();
    expect(after.mirror).toBeTruthy();
    expect(after.crop.box.x[0]).toBeCloseTo(0.2, 6);
    expect($('stlSandbox')).toBeNull();
  });
  it('Done with nothing changed writes nothing (a saved board is not rewritten by opening it)', async () => {
    const rec = addStlFromSoup(lSlab(), 'L');
    const before = activeStlLayer();
    scheduleUndoSnapshot.mockClear();
    const ctl = await openStlSandbox(rec.id);
    await ctl.done();
    expect(activeStlLayer()).toBe(before);
    expect(scheduleUndoSnapshot).not.toHaveBeenCalled();
  });
});

describe('mirror: one setting, read by the stamp, the ghost and so the Fusion relief (it gets the heights)', () => {
  const GRID = { nx: 41, nz: 31, widthIn: 20, heightIn: 15 };
  const rec = (extra = {}) => {
    const { record } = createStlLayer({ soup: lSlab(), name: 'L', board: { widthIn: GRID.widthIn, heightIn: GRID.heightIn } });
    return { ...record, id: 'L', position: { x: 0, y: 0, z: 0 }, ...extra };
  };
  beforeEach(() => _resetStlCachesForTests());
  it('the stamp: mirror x lays the left-right flipped heights; it is part of the raster key', () => {
    const flat = new Float32Array(GRID.nx * GRID.nz);
    const a = applyStampLayers(flat.slice(), [stlPass(rec(), GRID)], GRID.nx, GRID.nz);
    const b = applyStampLayers(flat.slice(), [stlPass(rec({ mirror: { x: true } }), GRID)], GRID.nx, GRID.nz);
    expect(sha(a)).not.toBe(sha(b)); // no cache reset between the two: the raster cache tells a mirrored record apart
    for (let j = 0; j < GRID.nz; j++) for (let i = 0; i < GRID.nx; i++) expect(b[j * GRID.nx + i], `${i},${j}`).toBeCloseTo(a[j * GRID.nx + (GRID.nx - 1 - i)], 4);
  });
  it('the ghost: mirrored positions, and its winding flipped so the outside stays out', () => {
    const g0 = ghostGeometry(rec(), null, GRID), g1 = ghostGeometry(rec({ mirror: { x: true } }), null, GRID);
    for (let v = 0; v < g0.positions.length / 3; v++) {
      expect(g1.positions[v * 3]).toBeCloseTo(-g0.positions[v * 3], 5);
      expect(g1.positions[v * 3 + 1]).toBeCloseTo(g0.positions[v * 3 + 1], 5);
    }
    for (let t = 0; t < g0.indices.length; t += 3) expect([g1.indices[t], g1.indices[t + 1], g1.indices[t + 2]]).toEqual([g0.indices[t], g0.indices[t + 2], g0.indices[t + 1]]);
  });
  it('the sandbox\'s left-right mirror is a WORLD mirror whatever the turn (R\' = F R F + the own axis flipped)', () => {
    const m = indexMesh(lSlab()), rotation = { x: 20, y: -35, z: 50 };
    const s = mirroredSettings(rotation, {}, 'x');
    const a = placeMesh(m, { unitIn: 1, scale: 1, zScale: 1, rotation, position: { x: 0, y: 0 } }).xyz;
    const b = placeMesh(m, { unitIn: 1, scale: 1, zScale: 1, rotation: s.rotation, mirror: s.mirror, position: { x: 0, y: 0 } }).xyz;
    for (let i = 0; i < a.length; i += 3) {
      expect(b[i]).toBeCloseTo(-a[i], 1);
      expect(b[i + 1]).toBeCloseTo(a[i + 1], 1);
      expect(b[i + 2]).toBeCloseTo(a[i + 2], 1);
    }
    expect(mirroredSettings(s.rotation, s.mirror, 'x').mirror.x).toBe(false); // twice = none
  });
  it('GUARD: a saved Mesh (no mirror, no original) stamps the bytes pinned before this work; `original` changes nothing', () => {
    // the 'max raised' pin of tests/stl-level-drape.test.js (measured on 4dab80ff), the same record
    const pyramid = () => { const A = [-5, -5, 0], B = [5, -5, 0], C = [5, 5, 0], D = [-5, 5, 0], T = [0, 0, 4];
      return Float32Array.from([tri(A, B, T), tri(B, C, T), tri(C, D, T), tri(D, A, T), tri(A, C, B), tri(A, D, C)].flat()); };
    const G = { nx: 41, nz: 41, widthIn: 20, heightIn: 20 };
    const SLOPE = () => Float32Array.from({ length: G.nx * G.nz }, (_, k) => 0.1 * (k % G.nx) + 0.05 * Math.floor(k / G.nx));
    const { record: r } = createStlLayer({ soup: pyramid(), name: 'pyr', board: { widthIn: 20, heightIn: 20 } });
    const old = { ...r, id: 'pyr', position: { x: 1.3, y: -2.1, z: -0.4 }, blend: 'max', raise: true };
    delete old.surface;
    expect(sha(applyStampLayers(SLOPE(), [stlPass(old, G)], G.nx, G.nz))).toBe('545c30a30f7d84ec');
    _resetStlCachesForTests();
    expect(sha(applyStampLayers(SLOPE(), [stlPass({ ...old, original: { h: 'm12-x', nt: 6 } }, G)], G.nx, G.nz))).toBe('545c30a30f7d84ec');
  });
});

describe('applyBaseEdit directly', () => {
  it('a box keeping nothing changes nothing', async () => {
    const rec = addStlFromSoup(lSlab(), 'L');
    const base = await loadBaseModel(rec.id);
    const before = activeStlLayer();
    expect(applyBaseEdit(rec.id, { box: { x: [0, 0.05], y: [0, 1], z: [0.9, 1] } }, base)).toBeNull(); // above the low arm of the L: empty
    expect(activeStlLayer()).toBe(before);
  });
});
