/**
 * The ESP board's zoomed view finer than the piece (esp32-lab 5968f83 o.zoomMesh; Fred: "16 is fine, I just want more
 * detail"): core/preview/board-zoom.js through the preview's own piece (TerrainPreview boardMeshSteps -> mesh.zoomSteps),
 * on boards drawn by the real buildSolidMesh / applyFrameToPanel, their heights the real terrain (terrain.js).
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameSolidSpec } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { applyFrameToPanel } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';
import { extractSolidExportArrays } from '../bspline-frame-builder/b-spline-gen/html/core/preview/terrain-mesh.js';
import { runSteps, drapeRgbAt } from '../bspline-frame-builder/b-spline-gen/html/core/preview/board-mesh.js';
import { TerrainPreview } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';
import { generateHeightmap, terrainHeightAt } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { DEFAULT, P, persistableP } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { terrainPointHeight, terrainParams } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { FakeTHREE, carvedPanel } from './helpers/drawn-panel.js';

const PX = 0.00226; // one board pixel at zoom 16 on a 7 x 9 in board (the client's zoomRegion: 16000 / (sc * s))
const terrain = (W, H) => terrainHeightAt({ ...DEFAULT, widthIn: W, heightIn: H });
/** A board whose drawn heights ARE the terrain's (the default board's terrain), with `bump` added where it says. */
const boardOf = ({ W = 7, H = 9, nx = 141, nz = 181, frame = null, bump = () => 0 } = {}) => {
  const at = terrain(W, H);
  const f = (x, y) => at((x + W / 2) / W, (y + H / 2) / H) + bump(x, y);
  const { mesh, grid } = carvedPanel(W, H, nx, nz, f, 0.5);
  const extra = frame ? applyFrameToPanel(FakeTHREE, mesh, grid, frameSolidSpec(FRAME_DEFS, normalizeFrameRecord({ templateId: frame }), { widthIn: W, heightIn: H })) : [];
  return { mesh, extra, grid, at, f, W, H, nx, nz };
};
const RED = [0xa5, 0x43, 0x2e, 255], BLUE = [0x2e, 0x6d, 0xa5, 255], DW = 1024, DH = 1024;
const paint = () => { const px = new Uint8ClampedArray(DW * DH * 4); for (let r = 0; r < DH; r++) for (let c = 0; c < DW; c++) { const v = ((c + r) >> 4) % 3 === 0 ? RED : Math.hypot(c - 512, r - 512) < 60 ? BLUE : null; if (v) px.set(v, (r * DW + c) * 4); } return px; };
const fakePreview = (b, px = paint()) => ({ _mesh: b.mesh, _frameMeshes: b.extra, _lastGrid: b.grid, _meshIsSolid: true, _colourEdges: true,
  _drapeTexture: px ? { image: { width: DW, height: DH, getContext: () => ({ getImageData: () => ({ data: px }) }) } } : null });
const pieceOf = (b, px) => runSteps(TerrainPreview.prototype.boardMeshSteps.call(fakePreview(b, px), { colours: true }));
/** The client's region for a view centred on board point (x, y) (preview frame), `half` inches each way, in the piece's frame. */
const regionAt = (piece, x, y, half = 0.45) => {
  const pts = [[x - half, y - half], [x + half, y + half]].map(([px, py]) => (piece.roll ? [-py, px] : [px, py]));
  return { lo: [Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), piece.min[2]], hi: [Math.max(pts[0][0], pts[1][0]), Math.max(pts[0][1], pts[1][1]), piece.max[2]], pixel: PX };
};
const inBox = (Q, k, r) => Q[k * 3] >= r.lo[0] && Q[k * 3] <= r.hi[0] && Q[k * 3 + 1] >= r.lo[1] && Q[k * 3 + 1] <= r.hi[1];
const cornersIn = (Q, r) => { let n = 0; for (let k = 0; k < Q.length / 3; k++) if (inBox(Q, k, r)) n++; return n; };
const inside = (Q, k, r) => inBox(Q, k, r) && Q[k * 3] > r.lo[0] && Q[k * 3] < r.hi[0] && Q[k * 3 + 1] > r.lo[1] && Q[k * 3 + 1] < r.hi[1];
const keyOf = (Q, k) => `${Q[k * 3]},${Q[k * 3 + 1]},${Q[k * 3 + 2]}`;
/** The fine top's corners: those not among the piece's own corners. */
const fineCorners = (out, piece) => {
  const own = new Set(); for (let k = 0; k < piece.positions.length / 3; k++) own.add(keyOf(piece.positions, k));
  const ks = []; for (let k = 0; k < out.positions.length / 3; k++) if (!own.has(keyOf(out.positions, k))) ks.push(k);
  return ks;
};

describe('terrainHeightAt: the terrain between the grid\'s points (terrain.js, one rule with generateHeightmap)', () => {
  it.each([
    ['default board', {}],
    ['fill fit, eroded filter, symmetry radial, an edge margin', { terrainFit: 'fill', noiseType: 'eroded', symmetry: 'radial', edgeMargin: 0.04 }],
    ['Flat (no hills), raised texture', { shapeFlat: true, surfaceHeightIn: 0.4 }],
  ])('%s: at every grid point it IS generateHeightmap\'s value', (_, extra) => {
    const params = { ...DEFAULT, ...extra, nx: 36, nz: 46 };
    const grid = generateHeightmap(params).heights, at = terrainHeightAt(params);
    let worst = 0;
    for (let j = 0; j < 46; j++) for (let i = 0; i < 36; i++) worst = Math.max(worst, Math.abs(Math.fround(at(i / 35, j / 45)) - grid[j * 36 + i]));
    expect(worst).toBe(0);
  });

  it('a Carved texture relief hangs from the whole grid\'s minimum: no point function (null)', () => {
    expect(terrainHeightAt({ ...DEFAULT, shapeFlat: true, textureRelief: 'carved' })).toBeNull();
  });

  it('the app\'s own: rebuild.js terrainPointHeight reads P as the build does (generateHeightmap\'s value at P\'s grid)', () => {
    const at = terrainPointHeight();
    expect(typeof at).toBe('function');
    const g = generateHeightmap(terrainParams(141, 181)).heights; // the build's own parameters (rebuild.js buildHeights)
    expect(Math.fround(at(70 / 140, 90 / 180))).toBe(g[90 * 141 + 70]);
  });
});

describe('the zoomed view finer than the piece (board-zoom.js via the preview\'s piece: mesh.zoomSteps)', () => {
  it('a portrait board: the finer top lies in the piece\'s frame, ON the terrain between the grid\'s points, in the box', () => {
    const b = boardOf(), piece = pieceOf(b), r = regionAt(piece, 0.3, -0.5);
    expect(typeof piece.zoomSteps).toBe('function');
    const out = runSteps(piece.zoomSteps(r, b.at));
    expect(out.terrainCells * 2).toBe(out.halfCells); // every covered cell of the view is the terrain's own
    const ks = fineCorners(out, piece);
    expect(ks.length).toBeGreaterThan(10000);
    let off = 0, outside = 0;
    for (const k of ks) {
      const x = out.positions[k * 3], y = out.positions[k * 3 + 1], z = out.positions[k * 3 + 2];
      // in the box (the client's view): the terrain's own; the margin's outer edge keeps the drawn grid (it meets the piece)
      if (inside(out.positions, k, r)) off = Math.max(off, Math.abs(z - Math.fround(b.at((x + 3.5) / 7, (y + 4.5) / 9))));
      if (x < r.lo[0] - 0.16 || x > r.hi[0] + 0.16 || y < r.lo[1] - 0.16 || y > r.hi[1] + 0.16) outside++;
    }
    expect(off).toBeLessThan(2e-6); // the terrain's own height at that point (float32), not the drawn grid's
    expect(outside).toBe(0); // the box and its margin (two cells, rounded out to whole cells)
    for (let a = 0; a < 3; a++) {
      let lo = Infinity, hi = -Infinity; for (const k of ks) { lo = Math.min(lo, out.positions[k * 3 + a]); hi = Math.max(hi, out.positions[k * 3 + a]); }
      expect(lo).toBeGreaterThanOrEqual(piece.min[a] - 0.01); expect(hi).toBeLessThanOrEqual(piece.max[a] + 0.01);
    }
  });

  it('a board wider than tall (rolled (x, y) -> (-y, x)): the finer top lands in the rolled frame, where the piece is', () => {
    const b = boardOf({ W: 12, H: 5, nx: 241, nz: 101 }), piece = pieceOf(b);
    expect(piece.roll).toBe(true);
    const r = regionAt(piece, 2.0, 1.0, 0.3), out = runSteps(piece.zoomSteps(r, b.at));
    const ks = fineCorners(out, piece);
    expect(ks.length).toBeGreaterThan(5000);
    let off = 0, outside = 0;
    for (const k of ks) {
      const X = out.positions[k * 3], Y = out.positions[k * 3 + 1], z = out.positions[k * 3 + 2];
      if (inside(out.positions, k, r)) off = Math.max(off, Math.abs(z - Math.fround(b.at((Y + 6) / 12, (-X + 2.5) / 5)))); // the roll undone: preview (x, y) = (Y, -X)
      if (X < r.lo[0] - 0.16 || X > r.hi[0] + 0.16 || Y < r.lo[1] - 0.16 || Y > r.hi[1] + 0.16) outside++;
    }
    expect(off).toBeLessThan(2e-6);
    expect(outside).toBe(0);
    // the winding: the finer top faces +z, as the piece's top does
    const I = out.indices, Q = out.positions; let up = 0, down = 0;
    for (let t = 0; t < I.length; t += 3) { const A = I[t] * 3, B = I[t + 1] * 3, C = I[t + 2] * 3; const nz = (Q[B] - Q[A]) * (Q[C + 1] - Q[A + 1]) - (Q[B + 1] - Q[A + 1]) * (Q[C] - Q[A]); if (nz > 0) up++; else if (nz < 0) down++; }
    expect(up).toBeGreaterThan(down * 20);
  });

  it('finer than the piece in the box: 10 times its corners or more, about one every 1.5 board pixels', () => {
    const b = boardOf(), piece = pieceOf(b), r = regionAt(piece, -1, 1.5);
    const out = runSteps(piece.zoomSteps(r, b.at));
    expect(cornersIn(out.positions, r)).toBeGreaterThan(10 * cornersIn(piece.positions, r));
    expect(out.perCell).toBe(Math.ceil(0.05 / (1.5 * PX)));
  });

  it('where a layer changed the heights (a stamp, a sculpt...): the finer corners lie on the DRAWN grid, nothing invented; the rest on the terrain', () => {
    const disc = (x, y) => (Math.hypot(x - 0.2, y + 0.3) < 0.2 ? 0.08 : 0);
    const b = boardOf({ bump: disc }), piece = pieceOf(b), r = regionAt(piece, 0.2, -0.3, 0.4);
    const out = runSteps(piece.zoomSteps(r, b.at));
    const drawn = (x, y) => { // the piece's own top, as the grid's triangles draw it
      const gx = (x + 3.5) / 0.05, gy = (y + 4.5) / 0.05, i = Math.min(139, Math.floor(gx)), j = Math.min(179, Math.floor(gy)), s = gx - i, t = gy - j;
      const z = (ii, jj) => b.grid.topPos[(jj * 141 + ii) * 3 + 2];
      return s + t <= 1 ? z(i, j) + (z(i + 1, j) - z(i, j)) * s + (z(i, j + 1) - z(i, j)) * t : z(i + 1, j + 1) + (z(i, j + 1) - z(i + 1, j + 1)) * (1 - s) + (z(i + 1, j) - z(i + 1, j + 1)) * (1 - t);
    };
    let inDisc = 0, onGrid = 0, far = 0, onTerrain = 0;
    for (const k of fineCorners(out, piece)) {
      const x = out.positions[k * 3], y = out.positions[k * 3 + 1], z = out.positions[k * 3 + 2], d = Math.hypot(x - 0.2, y + 0.3);
      if (d < 0.17) { inDisc++; if (Math.abs(z - drawn(x, y)) < 1e-5) onGrid++; }
      if (d > 0.35 && inside(out.positions, k, r)) { far++; if (Math.abs(z - b.at((x + 3.5) / 7, (y + 4.5) / 9)) < 2e-6) onTerrain++; }
    }
    expect(inDisc).toBeGreaterThan(1000);
    expect(onGrid).toBe(inDisc);
    expect(far).toBeGreaterThan(1000);
    expect(onTerrain).toBe(far);
  });

  it('faceColor: one a triangle, every index in the piece\'s palette; painted triangles take the palette colour nearest the drape at their centre', () => {
    const b = boardOf(), px = paint(), piece = pieceOf(b, px), r = regionAt(piece, 0.6, 0.6, 0.3); // beside the blue disc: red bands on the bare terrain
    const out = runSteps(piece.zoomSteps(r, b.at));
    expect(out.faceColor).toBeInstanceOf(Uint8Array);
    expect(out.faceColor.length).toBe(out.indices.length / 3);
    expect(out.faceColor.reduce((a, c) => Math.max(a, c), 0)).toBeLessThan(piece.faces.colors.length);
    const d = { pixels: px, width: DW, height: DH }, hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
    // the colour the piece gives its top where the paint does not cover (the terrain's own: material x vertex colours)
    const bare = new Map();
    for (let t = 0; t < piece.indices.length / 3; t++) {
      if (!piece.lightMask[t]) continue;
      const k = [0, 1, 2].map((e) => piece.indices[t * 3 + e]);
      const x = k.reduce((s, v) => s + piece.positions[v * 3], 0) / 3, y = k.reduce((s, v) => s + piece.positions[v * 3 + 1], 0) / 3;
      if (Math.abs(x - 0.6) > 0.25 || Math.abs(y - 0.6) > 0.25 || drapeRgbAt(d, x / 7 + 0.5, y / 9 + 0.5) >= 0) continue;
      const c = piece.faces.colors[piece.faces.faceColor[t]]; bare.set(c, (bare.get(c) ?? 0) + 1);
    }
    const bareColour = [...bare.entries()].sort((p1, p2) => p2[1] - p1[1])[0][0];
    let painted = 0, same = 0, unpainted = 0, terrainColour = 0;
    for (let t = 0; t < out.indices.length / 3; t++) {
      const k = [0, 1, 2].map((e) => out.indices[t * 3 + e]);
      const x = k.reduce((s, v) => s + out.positions[v * 3], 0) / 3, y = k.reduce((s, v) => s + out.positions[v * 3 + 1], 0) / 3;
      if (Math.abs(x - 0.6) > 0.25 || Math.abs(y - 0.6) > 0.25) continue;
      const rgb = drapeRgbAt(d, x / 7 + 0.5, y / 9 + 0.5);
      if (rgb < 0) { unpainted++; if (piece.faces.colors[out.faceColor[t]] === bareColour) terrainColour++; continue; }
      painted++;
      if (piece.faces.colors[out.faceColor[t]] === hex(rgb)) same++;
    }
    // unpainted: the terrain's own colour -- not the colour of a coarser piece triangle that a paint edge crossed
    expect(unpainted).toBeGreaterThan(1000);
    expect(terrainColour / unpainted).toBeGreaterThan(0.995);
    expect(painted).toBeGreaterThan(1000);
    // the paint's own colours are in the palette: the nearest is the colour itself (a centre on a drape pixel's border may
    // round to its neighbour between the float32 corners here and the builder's own grid fractions)
    expect(same / painted).toBeGreaterThan(0.995);
  });

  it('a framed board (template_1): the frame\'s parts seen there come with it (the client cuts the view from this mesh alone)', () => {
    const b = boardOf({ frame: 'template_1' }), piece = pieceOf(b);
    // the view on the relief's right edge (its top face's last corner): terrain, the trimmed rim and the frame
    let edge = -Infinity;
    for (let t = 0; t < piece.indices.length / 3; t++) if (piece.lightMask[t]) for (let e = 0; e < 3; e++) { const v = piece.indices[t * 3 + e]; if (Math.abs(piece.positions[v * 3 + 1]) < 0.1) edge = Math.max(edge, piece.positions[v * 3]); }
    expect(edge).toBeGreaterThan(1);
    const r = regionAt(piece, edge, 0, 0.4);
    const out = runSteps(piece.zoomSteps(r, b.at));
    const own = new Set(); for (let k = 0; k < out.positions.length / 3; k++) own.add(keyOf(out.positions, k));
    let frameTris = 0, kept = 0;
    for (let t = 0; t < piece.indices.length / 3; t++) {
      if (piece.lightMask[t]) continue;
      const k = [0, 1, 2].map((e) => piece.indices[t * 3 + e]);
      if (!k.some((v) => inBox(piece.positions, v, r))) continue;
      frameTris++;
      if (k.every((v) => own.has(keyOf(piece.positions, v)))) kept++;
    }
    expect(frameTris).toBeGreaterThan(50);
    expect(kept).toBe(frameTris);
  });

  it('nothing finer: null -- no terrain and no paint, a zoom too low for a finer corner, a view off the piece', () => {
    const b = boardOf({ bump: () => 0.01 }), piece = pieceOf(b, null);
    expect(runSteps(piece.zoomSteps(regionAt(piece, 0, 0), b.at))).toBeNull(); // every height a layer's, no paint
    const b2 = boardOf(), piece2 = pieceOf(b2);
    expect(runSteps(piece2.zoomSteps({ ...regionAt(piece2, 0, 0), pixel: 0.05 }, b2.at))).toBeNull(); // a pixel the grid's size
    expect(runSteps(piece2.zoomSteps({ lo: [20, 20, 0], hi: [21, 21, 1], pixel: PX }, b2.at))).toBeNull();
  });

  it('the app is untouched: the preview\'s meshes, the export arrays and the saved state hash the same before and after', () => {
    const b = boardOf(), fake = fakePreview(b), g = b.mesh.geometry;
    g.getAttribute = (k) => g.attributes[k]; g.getIndex = () => g.index;
    const h = (v) => createHash('sha256').update(JSON.stringify(v, (k, x) => (ArrayBuffer.isView(x) ? Array.from(x) : x))).digest('hex');
    const state = () => h({ meshes: [b.mesh, ...b.extra].map((m) => [m.geometry.attributes, m.geometry.index]), grid: b.grid,
      exp: extractSolidExportArrays(b.mesh, b.grid.botPos, b.grid.nx, b.grid.nz, 'z-up'), saved: persistableP(), P });
    const before = state();
    const piece = runSteps(TerrainPreview.prototype.boardMeshSteps.call(fake, { colours: true }));
    const out = runSteps(piece.zoomSteps(regionAt(piece, 0, 0), terrainPointHeight()));
    expect(out).not.toBeNull();
    expect(state()).toBe(before);
  });

  it('a slice at a time: zoomSteps yields between its loops (the page never waits on it)', () => {
    const b = boardOf(), piece = pieceOf(b), gen = piece.zoomSteps(regionAt(piece, 0, 0), b.at);
    let r, n = 0; do { r = gen.next(); n++; } while (!r.done);
    expect(n).toBeGreaterThan(40);
    expect(r.value.indices.length).toBeGreaterThan(0);
  });
});
