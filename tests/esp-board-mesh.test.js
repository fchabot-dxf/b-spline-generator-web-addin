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
import { mergeBoardMesh, boardMeshParts, BOARD_MESH_PARTS, boardMeshKey, boardPieceColour, boardFaceColours, boardPalette, BOARD_FACE_COLOURS, BOARD_DRAPED_PARTS, BOARD_FINE, drapeRgbAt, boardLightMask } from '../bspline-frame-builder/b-spline-gen/html/core/preview/board-mesh.js';
import { extractSolidExportArrays } from '../bspline-frame-builder/b-spline-gen/html/core/preview/terrain-mesh.js';
import { createHash } from 'node:crypto';
import { TERRAIN_BASE_COLOUR } from '../bspline-frame-builder/b-spline-gen/html/core/preview/terrain-mesh.js';
import { BRICK_SET_COLOURS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/palette.js';
import { TerrainPreview } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';
import { FakeTHREE, carvedPanel, PANEL_COLOUR } from './helpers/drawn-panel.js';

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

describe('per-face colours (Palette 0.67, Fred: "I need full color not just one"): each triangle as the 3D draws it', () => {
  const W = 64, H = 64;
  const drape = (fn) => { const px = new Uint8ClampedArray(W * H * 4); for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const v = fn(c, r); if (v) px.set(v, (r * W + c) * 4); } return px; };
  const RED = [0xa5, 0x43, 0x2e, 255];
  const hex = (rgb) => `#${rgb.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
  // the carved panel's terrain material: white x its vertex colours (PANEL_COLOUR, terrain-mesh.js useColours)
  const PANEL = hex(PANEL_COLOUR.map((x) => Math.round(255 * x)));
  const framedWithSpec = (id) => {
    const { mesh, grid } = carvedPanel(7, 9, 71, 91, hills, 0.5);
    const spec = frameSolidSpec(FRAME_DEFS, normalizeFrameRecord({ templateId: id }), { widthIn: 7, heightIn: 9 });
    return { mesh, spec, extra: applyFrameToPanel(FakeTHREE, mesh, grid, spec) };
  };
  /** The triangles of each part in the merged order: [part, a, b, c] a triangle. */
  const trianglesOf = (parts) => parts.flatMap((p) => { const I = p.geometry.index.array, out = []; for (let k = 0; k < I.length; k += 3) out.push([p, I[k], I[k + 1], I[k + 2]]); return out; });
  const uvCentre = (p, a, b, c) => { const U = p.geometry.attributes.uv.array; return [(U[a * 2] + U[b * 2] + U[c * 2]) / 3, (U[a * 2 + 1] + U[b * 2 + 1] + U[c * 2 + 1]) / 3]; };

  it('a framed board with the LEFT HALF of its drape painted: the painted terrain red, the rest its material colour, the bars the frame\'s wood, the walls theirs; one index a triangle', () => {
    const { mesh, extra, spec } = framedWithSpec('template_1');
    const parts = boardMeshParts(mesh, extra), merged = mergeBoardMesh(parts);
    const left = drape((c) => (c < W / 2 ? RED : null));
    const drapeOf = (p) => (p === mesh ? 'all' : BOARD_DRAPED_PARTS[p.name] ?? 'none');
    const f = boardFaceColours(parts, { pixels: left, width: W, height: H }, drapeOf);
    expect(f.faceColor).toBeInstanceOf(Uint8Array);
    expect(f.faceColor.length).toBe(merged.triangles);
    expect(f.colors.length).toBeLessThanOrEqual(BOARD_FACE_COLOURS.max);
    expect(BOARD_FACE_COLOURS.max).toBe(256);
    expect(f.exact).toBe(true);
    const tris = trianglesOf(parts), colourOf = (t) => f.colors[f.faceColor[t]];
    let checked = { red: 0, panel: 0, bars: 0, wall: 0 };
    tris.forEach(([p, a, b, c], t) => {
      if (p === mesh || p.name === 'frame-panel-rim') {
        const [u] = uvCentre(p, a, b, c);
        if (u < 0.45) { expect(colourOf(t)).toBe('#a5432e'); checked.red++; }
        else if (u > 0.55) { expect(colourOf(t)).toBe(PANEL); checked.panel++; }
      } else if (p.name === 'frame-bars') { expect(colourOf(t)).toBe(spec.color.toLowerCase()); checked.bars++; }
      else if (p.name === 'frame-panel-wall') { expect(colourOf(t)).toBe(PANEL); checked.wall++; } // its flat edge colour: the panel's
    });
    expect(Math.min(...Object.values(checked))).toBeGreaterThan(10);
    expect(spec.color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(spec.color.toLowerCase()).not.toBe(PANEL);
    // no drape at all: the terrain is its material colour everywhere
    const plain = boardFaceColours(parts, {}, drapeOf);
    expect(new Set(tris.map(([p], t) => (p === mesh ? plain.colors[plain.faceColor[t]] : null)).filter(Boolean))).toEqual(new Set([PANEL]));
  });

  it('the terrain\'s own walls take the drape only when the preview draws it there ("caps": Colour edges off on a solid board)', () => {
    const { mesh } = carvedPanel(7, 9, 36, 46, hills, 0.5); // the real buildSolidMesh: caps, then the walls
    const all = drape(() => RED), parts = [mesh];
    const tris = trianglesOf(parts), U = mesh.geometry.attributes.uv.array;
    const isWall = ([, a, b, c]) => Math.abs((U[b * 2] - U[a * 2]) * (U[c * 2 + 1] - U[a * 2 + 1]) - (U[c * 2] - U[a * 2]) * (U[b * 2 + 1] - U[a * 2 + 1])) === 0;
    const walls = tris.map((t, i) => (isWall(t) ? i : -1)).filter((i) => i >= 0);
    expect(walls.length).toBeGreaterThan(100);
    const caps = boardFaceColours(parts, { pixels: all, width: W, height: H }, () => 'caps');
    const every = boardFaceColours(parts, { pixels: all, width: W, height: H }, () => 'all');
    for (const t of walls) { expect(caps.colors[caps.faceColor[t]]).toBe(PANEL); expect(every.colors[every.faceColor[t]]).toBe('#a5432e'); }
    expect(caps.colors[caps.faceColor[0]]).toBe('#a5432e'); // a cap: painted either way
  });

  it('more than 256 colours: a median cut to 256, deterministic, a painted fill\'s exact colour kept; every index in the palette', () => {
    const { mesh } = carvedPanel(7, 9, 71, 91, hills, 0.5);
    // a smooth gradient over the left half (many colours), a flat red fill over the right half
    const grad = drape((c, r) => (c < W / 2 ? [c * 8, r * 4, (c * r) & 255, 255] : RED));
    const parts = [mesh];
    const f = boardFaceColours(parts, { pixels: grad, width: W, height: H }, () => 'all');
    expect(f.distinct).toBeGreaterThan(256);
    expect(f.exact).toBe(false);
    expect(f.colors.length).toBe(256);
    expect(f.colors).toContain('#a5432e');
    expect(Math.max(...f.faceColor)).toBeLessThan(256);
    const g = boardFaceColours(parts, { pixels: grad, width: W, height: H }, () => 'all');
    expect(g.colors).toEqual(f.colors);
    expect(Array.from(g.faceColor)).toEqual(Array.from(f.faceColor));
    // the palette's own rule on a known set: <= 256 exact (heaviest first), else 256 boxes each holding its heaviest
    const w = new Map([[0x112233, 1], [0x445566, 3]]);
    expect(boardPalette(w).colors).toEqual([0x445566, 0x112233]);
    const many = new Map(Array.from({ length: 1000 }, (_, i) => [i * 4099 & 0xffffff, 1 + (i % 7)]));
    const p = boardPalette(many);
    expect(p.colors.length).toBe(256);
    for (const rgb of many.keys()) expect(p.indexOf.get(rgb)).toBeLessThan(256);
    for (const c of p.colors) expect(many.has(c)).toBe(true); // a real colour of the piece, never a blend
  });

  it('the coloured key: colours change it (palette or a face\'s index); the same colours give the same key; no colours = the 0.65 key', () => {
    const { mesh, extra } = framedWithSpec('template_2');
    const parts = boardMeshParts(mesh, extra), m = mergeBoardMesh(parts);
    const f = boardFaceColours(parts, { pixels: drape((c) => (c < 20 ? RED : null)), width: W, height: H }, (p) => (p === mesh ? 'all' : 'none'));
    const plainKey = boardMeshKey(m.positions, m.indices);
    expect(plainKey).toMatch(/^b1\./);
    expect(boardMeshKey(m.positions, m.indices, null)).toBe(plainKey);
    const key = boardMeshKey(m.positions, m.indices, f);
    expect(key).toMatch(/^c1\.\d+\.\d+\.[0-9a-f]{16}$/);
    expect(key.length).toBeLessThanOrEqual(64);
    expect(boardMeshKey(m.positions, m.indices, { colors: f.colors.slice(), faceColor: f.faceColor.slice() })).toBe(key);
    const fc = f.faceColor.slice(); fc[fc.length >> 1] = (fc[fc.length >> 1] + 1) % f.colors.length;
    expect(boardMeshKey(m.positions, m.indices, { colors: f.colors, faceColor: fc })).not.toBe(key);
    const cols = f.colors.slice(); cols[0] = cols[0] === '#000000' ? '#000001' : '#000000';
    expect(boardMeshKey(m.positions, m.indices, { colors: cols, faceColor: f.faceColor })).not.toBe(key);
  });

  it('TerrainPreview.boardMesh({ colours: true }): faces from its own drape canvas, the terrain in caps mode when Colour edges is off on a solid board', () => {
    const { mesh, extra } = framedWithSpec('template_1');
    const red = drape(() => RED);
    const canvas = { width: W, height: H, getContext: () => ({ getImageData: () => ({ data: red }) }) };
    const fake = { _mesh: mesh, _frameMeshes: extra, _drapeTexture: { image: canvas }, _meshIsSolid: true, _colourEdges: false };
    const m = TerrainPreview.prototype.boardMesh.call(fake, { colours: true });
    expect(m.faces.faceColor.length).toBe(m.triangles);
    const tris = trianglesOf(boardMeshParts(mesh, extra));
    const at = (name) => tris.findIndex(([p]) => (name ? p.name === name : p === mesh));
    expect(m.faces.colors[m.faces.faceColor[at(null)]]).toBe('#a5432e'); // the terrain's top
    expect(m.faces.colors[m.faces.faceColor[at('frame-panel-rim')]]).toBe('#a5432e'); // the rim shows the drape always
    expect(m.faces.colors[m.faces.faceColor[at('frame-panel-wall')]]).toBe(PANEL); // the walls: no drape on them
    expect(TerrainPreview.prototype.boardMesh.call(fake).faces).toBeUndefined(); // a 0.65 board: no colours worked out
  });
});

describe('the fine input (Palette 0.72-0.73, esp32-lab 76df515: light, full, fine and the zoom level, cut by the client from ONE input)', () => {
  // a real-size framed board: the drawn piece under the client's full level (100 000), as the app's framed boards are
  const W = 512, H = 512, RED = [0xa5, 0x43, 0x2e, 255], BLUE = [0x2e, 0x6d, 0xa5, 255];
  // a painted lattice: diagonal bands and a disc, many colour edges across the grid's triangles
  const paint = () => { const px = new Uint8ClampedArray(W * H * 4); for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const v = ((c + r) >> 5) % 3 === 0 ? RED : Math.hypot(c - 300, r - 220) < 90 ? BLUE : null; if (v) px.set(v, (r * W + c) * 4); } return px; };
  const canvasOf = (px) => ({ width: W, height: H, getContext: () => ({ getImageData: () => ({ data: px }) }) });
  const board = (f = hills, id = 'template_1', nx = 121, nz = 156) => {
    const { mesh, grid } = carvedPanel(7, 9, nx, nz, f, 0.5);
    const extra = id ? applyFrameToPanel(FakeTHREE, mesh, grid, frameSolidSpec(FRAME_DEFS, normalizeFrameRecord({ templateId: id }), { widthIn: 7, heightIn: 9 })) : [];
    return { mesh, extra, grid };
  };
  const fakePreview = ({ mesh, extra }, px = paint()) => ({ _mesh: mesh, _frameMeshes: extra, _drapeTexture: px ? { image: canvasOf(px) } : null, _meshIsSolid: true, _colourEdges: true });
  const snapshot = (m) => ({ pos: Array.from(m.geometry.attributes.position.array), idx: Array.from(m.geometry.index.array), uv: Array.from(m.geometry.attributes.uv?.array ?? []) });
  const areaOf = (P, I) => { let a = 0; for (let k = 0; k < I.length; k += 3) { const A = I[k] * 3, B = I[k + 1] * 3, C = I[k + 2] * 3; const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[C] - P[A], vy = P[C + 1] - P[A + 1], vz = P[C + 2] - P[A + 2]; a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; } return a; };

  it('declared: up to 4 times the client\'s full level (SPEC 4.9 "Zoom detail": the finest mesh there is), 3 halvings = the drape\'s 8 times the grid', () => {
    expect(BOARD_FINE).toEqual({ triangles: 400000, levels: 3 });
  });

  it('a framed board under 100 000 triangles with a painted drape: the fine piece is over 100 000 (the client can cut a fine level), within BOARD_FINE; the drawn piece and the preview\'s own meshes unchanged', () => {
    const b = board(), fake = fakePreview(b);
    const before = [b.mesh, ...b.extra].map(snapshot);
    const drawn = TerrainPreview.prototype.boardMesh.call(fake, { colours: true });
    expect(drawn.triangles).toBeLessThan(100000); // as on main: the client's full level is the whole piece, no fine level
    const fine = TerrainPreview.prototype.boardMesh.call(fake, { colours: true, fine: true });
    expect(fine.triangles).toBeGreaterThan(100000);
    expect(fine.triangles).toBeLessThanOrEqual(BOARD_FINE.triangles);
    expect(fine.indices.length / 3).toBe(fine.triangles);
    // the app's own meshes: the same arrays, the same values, the same triangle count
    expect([b.mesh, ...b.extra].map(snapshot)).toEqual(before);
    expect(b.mesh.geometry.index.array.length / 3).toBe(before[0].idx.length / 3);
    // the drawn piece is what it was (the 0.67 board's piece, the 0.65 key)
    const again = TerrainPreview.prototype.boardMesh.call(fake, { colours: true });
    expect(Array.from(again.positions)).toEqual(Array.from(drawn.positions));
    expect(boardMeshKey(again.positions, again.indices, again.faces)).toBe(boardMeshKey(drawn.positions, drawn.indices, drawn.faces));
  });

  it('one colour a triangle of the fine piece, every index in its palette; the key: the same for the same board built again, another when a height changes', () => {
    const fine = TerrainPreview.prototype.boardMesh.call(fakePreview(board()), { colours: true, fine: true });
    expect(fine.triangles).toBeGreaterThan(TerrainPreview.prototype.boardMesh.call(fakePreview(board())).triangles); // the refined piece's own colours
    expect(fine.faces.faceColor.length).toBe(fine.triangles);
    expect(fine.faces.faceColor.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(fine.faces.colors.length);
    expect(fine.faces.colors).toEqual(expect.arrayContaining(['#a5432e', '#2e6da5']));
    const key = boardMeshKey(fine.positions, fine.indices, fine.faces);
    expect(key).toMatch(/^c1\.\d+\.\d+\.[0-9a-f]{16}$/);
    const twin = TerrainPreview.prototype.boardMesh.call(fakePreview(board()), { colours: true, fine: true });
    expect(twin.positions).not.toBe(fine.positions);
    expect(boardMeshKey(twin.positions, twin.indices, twin.faces)).toBe(key);
    const bumped = TerrainPreview.prototype.boardMesh.call(fakePreview(board((x, y) => hills(x, y) + (Math.hypot(x - 1, y - 1) < 0.5 ? 0.02 : 0))), { colours: true, fine: true });
    expect(boardMeshKey(bumped.positions, bumped.indices, bumped.faces)).not.toBe(key);
  });

  it('the same surface, finer colours: the area is the area drawn; the paint is placed closer to the drape; an unframed solid board stays closed', () => {
    const b = board(hills, null), fake = fakePreview(b);
    const drawn = TerrainPreview.prototype.boardMesh.call(fake, { colours: true });
    const fine = TerrainPreview.prototype.boardMesh.call(fake, { colours: true, fine: true });
    expect(fine.triangles).toBeGreaterThan(drawn.triangles);
    expect(areaOf(fine.positions, fine.indices)).toBeCloseTo(areaOf(drawn.positions, drawn.indices), 3);
    expect(drawn.closed).toBe(true);
    expect(fine.closed).toBe(true); // no crack, no T-junction: the board still skips faces turned away
    // where each piece's colour disagrees with the drape at 16 points of each top triangle: less area on the fine piece
    const d = { pixels: paint(), width: W, height: H }, hex = (n) => (n < 0 ? null : `#${n.toString(16).padStart(6, '0')}`);
    const wrong = (m) => {
      const P = m.positions, I = m.indices; let w = 0;
      // the board-frame top: z above the middle of the piece; uv from x, y (the carved panel's own field: 0..1 over 7 x 9)
      for (let k = 0, t = 0; k < I.length; k += 3, t++) {
        const A = I[k] * 3, B = I[k + 1] * 3, C = I[k + 2] * 3;
        const nz = (P[B] - P[A]) * (P[C + 1] - P[A + 1]) - (P[B + 1] - P[A + 1]) * (P[C] - P[A]);
        if (!(nz > 1e-9)) continue; // the top only (counter-clockwise seen from +z)
        const face = m.faces.colors[m.faces.faceColor[t]];
        let off = 0;
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4 - i; j++) {
          const wa = (i + 0.5) / 4.5, wb = (j + 0.5) / 4.5, wc = 1 - wa - wb;
          const x = wa * P[A] + wb * P[B] + wc * P[C], y = wa * P[A + 1] + wb * P[B + 1] + wc * P[C + 1];
          const got = hex(drapeRgbAt(d, x / 7 + 0.5, y / 9 + 0.5));
          if (got !== null && got !== face) off++;
        }
        w += (nz / 2) * off / 10;
      }
      return w;
    };
    expect(wrong(fine)).toBeLessThan(wrong(drawn) * 0.6);
  });

  it('no drape: nothing finer to show -- the fine piece IS the drawn piece (no triangle added for nothing)', () => {
    const b = board(), fake = fakePreview(b, null);
    const drawn = TerrainPreview.prototype.boardMesh.call(fake, { colours: true });
    const fine = TerrainPreview.prototype.boardMesh.call(fake, { colours: true, fine: true });
    expect(fine.triangles).toBe(drawn.triangles);
    expect(Array.from(fine.positions)).toEqual(Array.from(drawn.positions));
    expect(boardMeshKey(fine.positions, fine.indices, fine.faces)).toBe(boardMeshKey(drawn.positions, drawn.indices, drawn.faces));
  });

  it('the export is untouched: the app\'s export arrays (extractSolidExportArrays, what Send / STL read) hash the same before and after the fine piece', () => {
    const b = board(hills, null), fake = fakePreview(b);
    const g = b.mesh.geometry;
    g.getAttribute = (k) => g.attributes[k]; g.getIndex = () => g.index;
    const hash = () => { const e = extractSolidExportArrays(b.mesh, b.grid.botPos, b.grid.nx, b.grid.nz, 'z-up'); return createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(e).map(([k, v]) => [k, ArrayBuffer.isView(v) || Array.isArray(v) ? Array.from(v) : v])))).digest('hex'); };
    const h0 = hash();
    const fine = TerrainPreview.prototype.boardMesh.call(fake, { colours: true, fine: true });
    expect(fine.triangles).toBeGreaterThan(TerrainPreview.prototype.boardMesh.call(fake).triangles);
    expect(hash()).toBe(h0);
  });

  it('a slice at a time: boardMeshSteps yields between its loops, and run to its end gives the very piece boardMesh({ fine }) gives', () => {
    const fake = fakePreview(board());
    const gen = TerrainPreview.prototype.boardMeshSteps.call(fake, { colours: true });
    let r, n = 0; do { r = gen.next(); n++; } while (!r.done);
    expect(n).toBeGreaterThan(20);
    const once = TerrainPreview.prototype.boardMesh.call(fake, { colours: true, fine: true });
    expect(boardMeshKey(r.value.positions, r.value.indices, r.value.faces)).toBe(boardMeshKey(once.positions, once.indices, once.faces));
  });
});

describe('the light level shows the relief\'s face only (esp32-lab 4da8f10 lightMask; Fred: "pas de cadre", "pas d\'epaisseur non plus")', () => {
  const count = (m) => m.reduce((a, v) => a + (v ? 1 : 0), 0);
  // the real buildSolidMesh lays its corners out as [top (nx * nz), bottom (nx * nz), walls]: a top-face triangle has
  // its three corners among the first nx * nz
  const topOnlyCorners = (I, k, nTop) => I[k] < nTop && I[k + 1] < nTop && I[k + 2] < nTop;
  it('a thickened board, no frame: exactly the top cap -- not the walls, not the bottom', () => {
    const nx = 36, nz = 46, { mesh } = carvedPanel(7, 9, nx, nz, hills, 0.5);
    const parts = boardMeshParts(mesh, []), m = mergeBoardMesh(parts), mask = boardLightMask(parts);
    expect(mask.length).toBe(m.triangles);
    expect(count(mask)).toBe((nx - 1) * (nz - 1) * 2);
    for (let k = 0; k < m.indices.length; k += 3) expect([k / 3, !!mask[k / 3]]).toEqual([k / 3, topOnlyCorners(m.indices, k, nx * nz)]);
  });
  it('a top-only board (no Thicken): every triangle', () => {
    const top = buildTopOnlyMesh(THREE, buildHeightField(new Float32Array(9 * 12).map((_, i) => (i % 7) * 0.1), 9, 12, 7, 9), null, {});
    const mask = boardLightMask(boardMeshParts(top, []));
    expect(count(mask)).toBe(tris(top));
  });
  it('a framed board (template_1): the frame\'s parts all 0, the trimmed terrain\'s top face all 1, in the merged piece\'s order', () => {
    const { mesh, extra } = framed('template_1'), parts = boardMeshParts(mesh, extra);
    expect(parts.length).toBeGreaterThan(1);
    const m = mergeBoardMesh(parts), mask = boardLightMask(parts), nT = tris(mesh), nTop = 71 * 91;
    expect(mask.length).toBe(m.triangles);
    expect(count(mask.subarray(nT))).toBe(0);
    let top = 0;
    for (let k = 0; k < nT * 3; k += 3) { const want = topOnlyCorners(m.indices, k, nTop); top += want; expect(!!mask[k / 3]).toBe(want); }
    expect(top).toBeGreaterThan(1000);
  });
  it('the fine piece (refined where colour edges cross): a flag a triangle, the flagged face the same area as the drawn top', () => {
    const W = 256, H = 256, px = new Uint8ClampedArray(W * H * 4);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (((c + r) >> 4) % 2) px.set([0xa5, 0x43, 0x2e, 255], (r * W + c) * 4);
    const { mesh, extra } = framed('template_1');
    const fake = { _mesh: mesh, _frameMeshes: extra, _drapeTexture: { image: { width: W, height: H, getContext: () => ({ getImageData: () => ({ data: px }) }) } }, _meshIsSolid: true, _colourEdges: true };
    const drawn = TerrainPreview.prototype.boardMesh.call(fake, { colours: true });
    const fine = TerrainPreview.prototype.boardMesh.call(fake, { colours: true, fine: true });
    expect(fine.triangles).toBeGreaterThan(drawn.triangles);
    expect(fine.lightMask.length).toBe(fine.triangles);
    expect(drawn.lightMask.length).toBe(drawn.triangles);
    const area = (m) => { let a = 0; const P = m.positions, I = m.indices; for (let k = 0; k < I.length; k += 3) if (m.lightMask[k / 3]) { const A = I[k] * 3, B = I[k + 1] * 3, C = I[k + 2] * 3; a += ((P[B] - P[A]) * (P[C + 1] - P[A + 1]) - (P[B + 1] - P[A + 1]) * (P[C] - P[A])) / 2; } return a; };
    expect(area(drawn)).toBeGreaterThan(30);
    expect(Math.abs(area(fine) - area(drawn)) / area(drawn)).toBeLessThan(1e-4);
  });
});
