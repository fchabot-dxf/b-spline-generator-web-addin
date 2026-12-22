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
import { mergeBoardMesh, boardMeshParts, BOARD_MESH_PARTS, boardMeshKey, boardPieceColour } from '../bspline-frame-builder/b-spline-gen/html/core/preview/board-mesh.js';
import { TERRAIN_BASE_COLOUR } from '../bspline-frame-builder/b-spline-gen/html/core/preview/terrain-mesh.js';
import { BRICK_SET_COLOURS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/palette.js';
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

describe('the piece\'s content key (Palette 0.65 kept pieces: link.model(id, mesh, {key}))', () => {
  it('the same drawn board gives the same key on every build (a reload); a moved corner or another triangle gives another', () => {
    // two separate builds of the same board, as two page loads make them
    const a = mergeBoardMesh(boardMeshParts(framed('template_2').mesh, framed('template_2').extra));
    const b = mergeBoardMesh(boardMeshParts(framed('template_2').mesh, framed('template_2').extra));
    expect(a.positions).not.toBe(b.positions);
    const key = boardMeshKey(a.positions, a.indices);
    expect(boardMeshKey(b.positions, b.indices)).toBe(key);
    expect(key).toMatch(/^b1\.\d+\.\d+\.[0-9a-f]{16}$/);
    expect(key.length).toBeLessThanOrEqual(64); // the client keeps 64 characters
    expect(key.startsWith(`b1.${a.positions.length / 3}.${a.indices.length}.`)).toBe(true);
    // one corner moved by the smallest float step
    const p = a.positions.slice(); const k = 3 * a.indices[a.indices.length >> 1] + 2;
    p[k] = new Float32Array([p[k] * (1 + 2 ** -23) || 1e-7])[0];
    expect(p[k]).not.toBe(a.positions[k]);
    expect(boardMeshKey(p, a.indices)).not.toBe(key);
    // one triangle's corners in another order (the same corners, the same count)
    const ix = a.indices.slice(); [ix[0], ix[1]] = [ix[1], ix[0]];
    expect(boardMeshKey(a.positions, ix)).not.toBe(key);
    // another board altogether
    const c = mergeBoardMesh(boardMeshParts(framed('template_5').mesh, framed('template_5').extra));
    expect(boardMeshKey(c.positions, c.indices)).not.toBe(key);
  });
});

describe('the piece\'s one colour (the model widget\'s color): what covers the most of the drawn top', () => {
  const W = 64, H = 64;
  /** An RGBA drape canvas's pixels, painted by fn(col, row) -> [r, g, b, a] | null (transparent). */
  const drape = (fn) => { const px = new Uint8ClampedArray(W * H * 4); for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const v = fn(c, r); if (v) px.set(v, (r * W + c) * 4); } return px; };
  const RED = [0xa5, 0x43, 0x2e, 255]; // core/bricks/palette.js BRICK_SET_COLOURS[1], a wall's field in the Colour look
  const top = () => { const { mesh } = carvedPanel(7, 9, 36, 46, hills, 0.5); return mesh.geometry; };

  it('no drape: the terrain material\'s own colour (terrain-mesh.js, the 3D\'s light wood)', () => {
    const g = top();
    expect(TERRAIN_BASE_COLOUR).toBe(0xd4b896);
    expect(buildTopOnlyMesh(THREE, buildHeightField(new Float32Array(16), 4, 4, 1, 1), null, {}).material.color).toBe(TERRAIN_BASE_COLOUR);
    expect(boardPieceColour({ uvs: g.attributes.uv.array, indices: g.index.array })).toBe('#d4b896');
    expect(boardPieceColour({ pixels: drape(() => null), width: W, height: H, uvs: g.attributes.uv.array, indices: g.index.array })).toBe('#d4b896');
  });

  it('a brick wall painted over the whole top: the wall\'s colour, its grout lines and antialiased edges left out', () => {
    const g = top();
    const wall = drape((c, r) => (r % 8 === 0 || c % 16 === 0 ? [0x55, 0x55, 0x55, 255] : (c % 16 === 1 ? [0xa0, 0x45, 0x30, 255] : RED)));
    expect(boardPieceColour({ pixels: wall, width: W, height: H, uvs: g.attributes.uv.array, indices: g.index.array })).toBe(BRICK_SET_COLOURS[1]);
  });

  it('paint over a third of the top: still the terrain; over two thirds: the paint', () => {
    const g = top(), at = (share) => boardPieceColour({ pixels: drape((c) => (c < share * W ? RED : null)), width: W, height: H, uvs: g.attributes.uv.array, indices: g.index.array });
    expect(at(1 / 3)).toBe('#d4b896');
    expect(at(2 / 3)).toBe('#a5432e');
  });

  it('only the drawn top counts: a frame\'s trimmed terrain index leaves the cut-away paint out; rows as the GPU samples them (flipY)', () => {
    const { mesh } = framed('template_1'), g = mesh.geometry;
    const kept = new Set(g.index.array);
    // paint only where no drawn triangle reaches: every pixel no kept vertex's uv lands on
    const hit = new Uint8Array(W * H);
    const uv = g.attributes.uv.array;
    for (const v of kept) { const c = Math.round(uv[v * 2] * (W - 1)), r = Math.round((1 - uv[v * 2 + 1]) * (H - 1)); for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < H && cc >= 0 && cc < W) hit[rr * W + cc] = 1; } }
    const outside = drape((c, r) => (hit[r * W + c] ? null : RED));
    expect(boardPieceColour({ pixels: outside, width: W, height: H, uvs: uv, indices: g.index.array })).toBe('#d4b896');
    // the top half of the canvas (row 0 = v 1) red: a board drawn only in v < 0.5 reads the terrain, only in v > 0.5 red
    const upper = drape((c, r) => (r < H / 2 ? RED : null));
    const g2 = top(), I = g2.index.array, U = g2.attributes.uv.array;
    const half = (hi) => { const out = []; for (let k = 0; k < I.length; k += 3) { const v = (U[I[k] * 2 + 1] + U[I[k + 1] * 2 + 1] + U[I[k + 2] * 2 + 1]) / 3; if (hi ? v > 0.55 : v < 0.45) out.push(I[k], I[k + 1], I[k + 2]); } return out; };
    expect(boardPieceColour({ pixels: upper, width: W, height: H, uvs: U, indices: half(true) })).toBe('#a5432e');
    expect(boardPieceColour({ pixels: upper, width: W, height: H, uvs: U, indices: half(false) })).toBe('#d4b896');
  });

  it('TerrainPreview.boardColour reads its own drape canvas and drawn terrain; the drape change calls the board\'s hook', () => {
    const g = top(), wall = drape(() => RED);
    const canvas = { width: W, height: H, getContext: () => ({ getImageData: (x, y, w, h) => ({ data: wall, width: w, height: h }) }) };
    expect(TerrainPreview.prototype.boardColour.call({ _mesh: { geometry: g }, _drapeTexture: { image: canvas } })).toBe('#a5432e');
    expect(TerrainPreview.prototype.boardColour.call({ _mesh: { geometry: g }, _drapeTexture: null })).toBe('#d4b896');
    let heard = 0;
    const fake = { _drapeTexture: null, _onGeometry: () => heard++, _rebuildDrapeMesh() {}, _geometryRev: 3 };
    TerrainPreview.prototype.setDrapeTexture.call(fake, { image: canvas, dispose() {} });
    expect(heard).toBe(1);
    expect(fake._geometryRev).toBe(3); // the shape is the same: no new piece, only its colour
  });
});
