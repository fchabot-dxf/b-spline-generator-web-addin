/**
 * STL-REF (Fred 2026-12-29): a saved project embedded each LIBRARY mesh ("claude 76": 3.0 MB of 3.6 MB). A Mesh layer whose
 * source is a library model is now saved as a reference (meshRef: the content hash), not its mesh; a load gets the original back
 * (memory, device store, else a download) and re-derives the SAME stored mesh. Own-file meshes and every older project (inline mesh)
 * are untouched. Real stl-panel records (addStlFromSoup), the real SMK download path with a mocked fetch.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import {
  addStlFromSoup, setStoredDetail, stlLayersForSave, rehydrateLibraryMeshes, _resetStlPanelForTests,
} from '../bspline-frame-builder/b-spline-gen/html/main/stl-panel.js';

const tri = (a, b, c) => [...a, ...b, ...c];
function bumpySoup(n) { // a bumpy tile
  const z = (i, j) => 0.4 * Math.sin(i * 0.7) * Math.cos(j * 0.6) + 0.01 * i;
  const t = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) t.push(tri([i, j, z(i, j)], [i + 1, j, z(i + 1, j)], [i + 1, j + 1, z(i + 1, j + 1)]), tri([i, j, z(i, j)], [i + 1, j + 1, z(i + 1, j + 1)], [i, j + 1, z(i, j + 1)]));
  return Float32Array.from(t.flat());
}
function binaryStl(soup) {
  const n = soup.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) dv.setFloat32(84 + t * 50 + 12 + k * 4, soup[t * 9 + k], true);
  return buf;
}
const SOUP = bumpySoup(60); // 7,200 triangles
const SOURCE = { provider: 'smk', id: 'KMS1', title: 'A statue', uri: 'https://api.smk.dk/stl/KMS1.stl' };
const mockFetch = (impl) => { const f = vi.fn(impl); vi.stubGlobal('fetch', f); return f; };
const okFetch = () => mockFetch(async () => ({ ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => binaryStl(SOUP) }));
const saved = {};
beforeEach(() => {
  Object.assign(saved, { stl: P.stlLayers, w: P.widthIn, h: P.heightIn });
  P.widthIn = 7; P.heightIn = 9; delete P.stlLayers;
  _resetStlPanelForTests();
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (saved.stl === undefined) delete P.stlLayers; else P.stlLayers = saved.stl;
  P.widthIn = saved.w; P.heightIn = saved.h;
});
/** a library layer whose stored mesh is a REDUCED copy (so the derivation really decimates) */
function libraryLayer() { const r = addStlFromSoup(SOUP, 'A statue', { source: SOURCE }); setStoredDetail(1500); return P.stlLayers.find((l) => l.id === r.id); }

describe('a library Mesh is saved as a reference', () => {
  it('no mesh in the saved record, only its content hash; the live record is untouched; the save is far smaller', async () => {
    const rec = libraryLayer();
    expect(rec.mesh.nt).toBeLessThan(2000);
    const [out] = await stlLayersForSave(P.stlLayers);
    expect(out.mesh).toBeUndefined();
    expect(out.meshRef).toEqual({ h: rec.mesh.h, nv: rec.mesh.nv, nt: rec.mesh.nt });
    expect(out.source).toEqual(SOURCE);
    expect(out.storedDetail).toBe(1500);
    expect(out.original).toEqual(rec.original);
    expect(P.stlLayers[0].mesh.h).toBe(rec.mesh.h); // the live list still holds the mesh
    expect(JSON.stringify(out).length).toBeLessThan(JSON.stringify(rec).length / 10);
  });
  it('an own file (no source) stays inline', async () => {
    const r = addStlFromSoup(SOUP, 'mine');
    const [out] = await stlLayersForSave(P.stlLayers);
    expect(out.mesh).toEqual(P.stlLayers.find((l) => l.id === r.id).mesh);
    expect(out.meshRef).toBeUndefined();
  });
  it('a library record whose mesh is not what the original re-derives (edited) stays inline', async () => {
    const rec = libraryLayer();
    P.stlLayers = [{ ...rec, mesh: { ...rec.mesh, h: 'edited-by-hand' } }];
    const [out] = await stlLayersForSave(P.stlLayers);
    expect(out.mesh.h).toBe('edited-by-hand');
    expect(out.meshRef).toBeUndefined();
  });
  it('with no original to check against (not in memory, not on the device) it stays inline: never a reference that cannot be proved', async () => {
    const rec = libraryLayer();
    _resetStlPanelForTests();
    P.stlLayers = [rec];
    const [out] = await stlLayersForSave(P.stlLayers);
    expect(out.mesh.h).toBe(rec.mesh.h);
  });
});

describe('a load gets the mesh back', () => {
  it('re-fetches the model (mocked download) and the stored mesh is bit-identical to the saved one', async () => {
    const rec = libraryLayer();
    const [ref] = await stlLayersForSave(P.stlLayers);
    _resetStlPanelForTests(); // a fresh page: no original in memory
    const fetchMock = okFetch();
    const r = await rehydrateLibraryMeshes([JSON.parse(JSON.stringify(ref))]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(SOURCE.uri);
    expect(r.failed).toEqual([]);
    expect(r.changed).toEqual([]);
    expect(r.layers[0].meshRef).toBeUndefined();
    expect(r.layers[0].mesh).toEqual(rec.mesh); // pos, idx, h, min, size: every byte
  });
  it('the original already in memory is not downloaded again', async () => {
    libraryLayer();
    const [ref] = await stlLayersForSave(P.stlLayers);
    const fetchMock = okFetch();
    const r = await rehydrateLibraryMeshes([ref]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(r.layers[0].mesh).toBeTruthy();
  });
  it('a failed download keeps the layer (no mesh, still a reference), names it, and does not throw', async () => {
    libraryLayer();
    const [ref] = await stlLayersForSave(P.stlLayers);
    _resetStlPanelForTests();
    mockFetch(async () => ({ ok: false, status: 503, statusText: 'Unavailable', headers: { get: () => null } }));
    const r = await rehydrateLibraryMeshes([ref]);
    expect(r.layers).toHaveLength(1);
    expect(r.layers[0].mesh).toBeUndefined();
    expect(r.layers[0].meshRef).toEqual(ref.meshRef);
    expect(r.failed).toHaveLength(1);
    expect(r.failed[0].name).toBe('A statue');
    expect(r.failed[0].message).toMatch(/503/);
    P.stlLayers = r.layers;
    expect((await stlLayersForSave(P.stlLayers))[0].meshRef).toEqual(ref.meshRef); // saving it again keeps the reference
  });
  it('a library that now serves a different model: the layer gets it, and it is reported as changed', async () => {
    libraryLayer();
    const [ref] = await stlLayersForSave(P.stlLayers);
    _resetStlPanelForTests();
    mockFetch(async () => ({ ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => binaryStl(bumpySoup(61)) }));
    const r = await rehydrateLibraryMeshes([ref]);
    expect(r.changed).toEqual(['A statue']);
    expect(r.layers[0].mesh).toBeTruthy();
  });
  it('a project saved before (inline mesh) loads exactly as before: same list, no download', async () => {
    const rec = libraryLayer();
    const fetchMock = okFetch();
    const list = [rec, { ...rec, id: 'other', mesh: { ...rec.mesh } }];
    const r = await rehydrateLibraryMeshes(list);
    expect(r.layers).toBe(list);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
