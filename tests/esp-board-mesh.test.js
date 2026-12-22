/**
 * The ESP board's own 3D piece (core/preview/board-mesh.js, TerrainPreview.boardMesh): the meshes the 3D preview DREW
 * (the real buildSolidMesh / buildTopOnlyMesh and the frame's applyFrameToPanel), merged in the board's frame for its
 * 'model' widget (esp32-lab SPEC 4.9): which parts go, the roll of a wide board, and the closed / open answer that picks
 * the widget's `solid`.
 */
import { describe, it, expect } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameSolidSpec } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { applyFrameToPanel } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';
import { buildHeightField, buildTopOnlyMesh } from '../bspline-frame-builder/b-spline-gen/html/core/preview/terrain-mesh.js';
import { mergeBoardMesh, boardMeshParts, BOARD_MESH_PARTS } from '../bspline-frame-builder/b-spline-gen/html/core/preview/board-mesh.js';
import { TerrainPreview } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';
import { FakeTHREE, carvedPanel } from './helpers/drawn-panel.js';

// buildTopOnlyMesh also asks its geometry for bounds and a Lambert material: the shared fake, extended here only
const THREE = {
  ...FakeTHREE,
  BufferGeometry: class extends FakeTHREE.BufferGeometry { computeBoundingBox() {} computeBoundingSphere() {} },
  MeshLambertMaterial: FakeTHREE.MeshPhongMaterial,
};
const hills = (x, y) => 1.5 + 0.2 * Math.sin(x) * Math.cos(y);
const framed = (id) => {
  const { mesh, grid } = carvedPanel(7, 9, 71, 91, hills, 0.5);
  const spec = frameSolidSpec(FRAME_DEFS, normalizeFrameRecord({ templateId: id }), { widthIn: 7, heightIn: 9 });
  return { mesh, extra: applyFrameToPanel(FakeTHREE, mesh, grid, spec) };
};
const tris = (m) => (m.geometry.index ? m.geometry.index.array.length : m.geometry.attributes.position.array.length) / 3;

describe('the piece the board gets', () => {
  it('a thickened board (the real buildSolidMesh, no frame): one closed, outward piece -> solid; upright as drawn', () => {
    const { mesh } = carvedPanel(7, 9, 36, 46, hills, 0.5);
    const m = mergeBoardMesh(boardMeshParts(mesh, []));
    expect(m.triangles).toBe(tris(mesh));
    expect(m.closed).toBe(true);
    expect(m.roll).toBe(false);
    expect(Array.from(m.positions)).toEqual(Array.from(mesh.geometry.attributes.position.array)); // the drawn corners, not new ones
    expect(m.max[1] - m.min[1]).toBeGreaterThan(m.max[0] - m.min[0]);
  });

  it('a top-only board (no Thicken: the real buildTopOnlyMesh): an open sheet -> not solid', () => {
    const field = buildHeightField(new Float32Array(36 * 46).map((_, k) => hills(k % 36, Math.floor(k / 36))), 36, 46, 7, 9);
    const top = buildTopOnlyMesh(THREE, field, null, {});
    const m = mergeBoardMesh(boardMeshParts(top, []));
    expect(m.triangles).toBe(tris(top));
    expect(m.closed).toBe(false);
  });

  it.each(['template_1', 'template_2', 'template_5'])('%s framed: the trimmed terrain + rim + wall + bars, every triangle drawn and no other', (id) => {
    const { mesh, extra } = framed(id);
    expect(extra.map((e) => e.name)).toEqual(['frame-panel-rim', 'frame-panel-wall', 'frame-bars']);
    const parts = boardMeshParts(mesh, extra);
    expect(parts.map((p) => p.name ?? 'terrain')).toEqual(['terrain', 'frame-panel-rim', 'frame-panel-wall', 'frame-bars']);
    const m = mergeBoardMesh(parts);
    expect(m.triangles).toBe(parts.reduce((n, p) => n + tris(p), 0));
    expect(m.triangles).toBeLessThan(tris(mesh) + extra.reduce((n, e) => n + tris(e), 0) + 1);
    // the bars' corners come through untouched, offset by the parts before them
    const before = parts.slice(0, 3).reduce((n, p) => n + p.geometry.attributes.position.array.length / 3, 0);
    const bars = extra[2].geometry, i0 = bars.index.array[0];
    expect(Array.from(m.positions.slice((before + i0) * 3, (before + i0) * 3 + 3))).toEqual(Array.from(bars.attributes.position.array.slice(i0 * 3, i0 * 3 + 3)));
    expect(m.indices[m.indices.length - bars.index.array.length]).toBe(before + i0);
    expect(m.closed).toBe(false); // the clipped rim meets the grid at T-junctions: both sides drawn
  });

  it('a frame mesh not declared as part of the piece is left out', () => {
    const { mesh, extra } = framed('template_1');
    const stray = { name: 'stl-ghost', geometry: extra[2].geometry };
    expect(boardMeshParts(mesh, [...extra, stray])).toHaveLength(4);
    expect(BOARD_MESH_PARTS).toEqual(['frame-panel-rim', 'frame-panel-wall', 'frame-window-wall', 'frame-bars', 'frame-window-bars']);
  });

  it('a board wider than tall is turned a quarter (x, y) -> (-y, x): its long side up, the winding and the closed answer kept', () => {
    const { mesh } = carvedPanel(12, 5, 30, 20, hills, 0.5);
    const P = mesh.geometry.attributes.position.array;
    const m = mergeBoardMesh(boardMeshParts(mesh, []));
    expect(m.roll).toBe(true);
    for (const k of [0, 7, 333]) expect([m.positions[k * 3], m.positions[k * 3 + 1], m.positions[k * 3 + 2]]).toEqual([-P[k * 3 + 1], P[k * 3], P[k * 3 + 2]]);
    expect(m.max[1] - m.min[1]).toBeGreaterThan(11.9);
    expect(m.max[0] - m.min[0]).toBeLessThan(5.2);
    expect(m.closed).toBe(true);
  });

  it('TerrainPreview.boardMesh reads its own drawn meshes (the drape overlay and the STL ghosts are not among them); null before a build', () => {
    const { mesh, extra } = framed('template_2');
    const fake = { _mesh: mesh, _frameMeshes: extra, _drapeMesh: { geometry: mesh.geometry }, _stlGhosts: [{ geometry: extra[1].geometry }] };
    const m = TerrainPreview.prototype.boardMesh.call(fake);
    expect(m.triangles).toBe(tris(mesh) + extra.reduce((n, e) => n + tris(e), 0));
    expect(TerrainPreview.prototype.boardMesh.call({ _mesh: null, _frameMeshes: [] })).toBeNull();
  });
});
