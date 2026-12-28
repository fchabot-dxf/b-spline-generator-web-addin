/**
 * Fred 2026-11-22 (live site, board 'claude 47', 7 x 12, template_3 Tapered Hourglass): the STL ghost hung past the frame's
 * waist notch over empty space while the terrain itself was trimmed. The ghost is now trimmed to the SAME outline the terrain
 * preview is (core/preview/index.js _trimPoly, set by _applyFrame from frameLoopsWorld(spec, grid).panel): the REAL
 * TerrainPreview _applyFrame + setStlGhosts + refreshFrame on a FakeTHREE, a real ghost (ghostGeometry) of a plate larger than
 * the board.
 */
import { describe, it, expect } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameSolidSpec } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { frameLoopsWorld, pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';
import { TerrainPreview } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';
import { indexMesh, encodeMesh } from '../bspline-frame-builder/b-spline-gen/html/core/stl/mesh.js';
import { normaliseStlLayer } from '../bspline-frame-builder/b-spline-gen/html/core/stl/layer.js';
import { ghostGeometry } from '../bspline-frame-builder/b-spline-gen/html/core/stl/ghost.js';
import { trimGhost } from '../bspline-frame-builder/b-spline-gen/html/core/stl/ghost-trim.js';
import { FakeTHREE, carvedPanel } from './helpers/drawn-panel.js';

const W = 7, H = 12, NX = 71, NZ = 121;
const GRID = { nx: NX, nz: NZ, widthIn: W, heightIn: H };
const FLAT = new Float32Array(NX * NZ).fill(0.5);

/** A wavy plate 8.4 x 13.4 in (past the 7 x 12 board on every side), 42 x 67 quads: a real ghost with fine triangles. */
function plateRecord(id = 'plate') {
  const nx = 42, ny = 67, sx = 8.4, sy = 13.4, soup = [];
  const p = (i, j) => { const x = -sx / 2 + (i / nx) * sx, y = -sy / 2 + (j / ny) * sy; return [x, y, 0.2 + 0.1 * Math.sin(x) * Math.cos(y)]; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) soup.push(...p(i, j), ...p(i + 1, j), ...p(i + 1, j + 1), ...p(i, j), ...p(i + 1, j + 1), ...p(i, j + 1));
  return normaliseStlLayer({ id, unitIn: 1, mesh: encodeMesh(indexMesh(Float32Array.from(soup))) });
}

/** The THREE the preview needs here: FakeTHREE (the trim) + the ghost's materials / mesh fields. */
const THREE = {
  ...FakeTHREE,
  // the ghost passes a BufferAttribute to setIndex (FakeTHREE's takes a plain array)
  BufferGeometry: class extends FakeTHREE.BufferGeometry { setIndex(ix) { super.setIndex(ix && ix.array ? ix.array : ix); } getAttribute(k) { return this.attributes[k]; } },
  Mesh: class extends FakeTHREE.Mesh { constructor(g, m) { super(g, m); this.userData = {}; this.children = []; } add(c) { this.children.push(c); } },
  MeshLambertMaterial: class { constructor(o) { Object.assign(this, o); } dispose() {} },
  MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } dispose() {} },
};

function preview(templateId) {
  const { mesh, grid } = carvedPanel(W, H, NX, NZ, () => 2, 1.5);
  const scene = { objs: new Set(), add(o) { this.objs.add(o); }, remove(o) { this.objs.delete(o); } };
  const gizmo = { got: null, setGhosts(list) { this.got = list; } };
  const h = Object.assign(Object.create(TerrainPreview.prototype), {
    _THREE: THREE, _scene: scene, _mesh: mesh, _lastGrid: grid, _frameMeshes: [], _frameRimDrapeMesh: null,
    _leaders: { setData() {} }, _worstPts: [], _stlGizmo: gizmo, _needsRender: false,
  });
  const spec = templateId ? frameSolidSpec(FRAME_DEFS, normalizeFrameRecord({ templateId }), { widthIn: W, heightIn: H }) : null;
  h._frameProvider = () => spec;
  h._applyFrame();
  return { h, spec, grid, gizmo };
}
/** A box mesh record (12 triangles: the low-poly case) of half sizes hx, hy, height hz, placed at (px, py). */
function boxRecord(id, hx, hy, hz, px = 0, py = 0) {
  const soup = [], q = (a, b, c, d) => soup.push(...a, ...b, ...c, ...a, ...c, ...d);
  const P0 = [-hx, -hy, 0], P1 = [hx, -hy, 0], P2 = [hx, hy, 0], P3 = [-hx, hy, 0];
  const T0 = [-hx, -hy, hz], T1 = [hx, -hy, hz], T2 = [hx, hy, hz], T3 = [-hx, hy, hz];
  q(P0, P3, P2, P1); q(T0, T1, T2, T3); q(P0, P1, T1, T0); q(P1, P2, T2, T1); q(P2, P3, T3, T2); q(P3, P0, T0, T3);
  return normaliseStlLayer({ id, unitIn: 1, position: { x: px, y: py, z: 0 }, mesh: encodeMesh(indexMesh(Float32Array.from(soup))) });
}
const RECT = [{ x: -W / 2, y: -H / 2 }, { x: W / 2, y: -H / 2 }, { x: W / 2, y: H / 2 }, { x: -W / 2, y: H / 2 }];
const segDist = (x, y, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)) : 0;
  return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
};
/** The drawn ghost's corners (every vertex its triangles use) that lie OUTSIDE `poly` by more than 1e-5 in. */
const outsideCorners = (m, poly) => {
  const pos = m.geometry.attributes.position.array, out = [];
  for (const v of new Set(m.geometry.index.array)) {
    const x = pos[v * 3], y = pos[v * 3 + 1];
    if (pointInPolygon(x, y, poly)) continue;
    if (poly.some((a, i) => segDist(x, y, a, poly[(i + 1) % poly.length]) <= 1e-5)) continue;
    out.push([+x.toFixed(3), +y.toFixed(3)]);
  }
  return out;
};
/** The x, y area of the drawn ghost's upward-facing triangles (the box top: drawn once over every point it covers). */
const topArea = (m) => {
  const pos = m.geometry.attributes.position.array, ix = m.geometry.index.array;
  let s = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const s2 = (pos[b] - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[c] - pos[a]) * (pos[b + 1] - pos[a + 1]);
    if (s2 > 1e-12) s += s2 / 2;
  }
  return s;
};
const polyArea = (poly) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
const centroidsOf = (m) => {
  const pos = m.geometry.attributes.position.array, ix = m.geometry.index.array, out = [];
  for (let t = 0; t < ix.length; t += 3) out.push([0, 1].map((k) => (pos[ix[t] * 3 + k] + pos[ix[t + 1] * 3 + k] + pos[ix[t + 2] * 3 + k]) / 3));
  return out;
};

describe('the STL ghost is trimmed to the terrain\'s own outline (template_3, 7 x 12)', () => {
  it('no ghost triangle centroid lies outside the trim outline; the ghost really crossed it before the trim', () => {
    const { h, spec, grid, gizmo } = preview('template_3');
    const poly = frameLoopsWorld(spec, grid).panel;
    expect(h._trimPoly).toEqual(poly); // the ONE outline: the terrain's trim loop
    const g = ghostGeometry(plateRecord(), FLAT, GRID);
    const outsideBefore = centroidsOf({ geometry: { attributes: { position: { array: g.positions } }, index: { array: g.indices } } })
      .filter(([x, y]) => !pointInPolygon(x, y, poly)).length;
    expect(outsideBefore).toBeGreaterThan(100); // the plate hangs past the waist notch and the board edges
    h.setStlGhosts([g]);
    expect(h._stlGhosts).toHaveLength(1);
    const cs = centroidsOf(h._stlGhosts[0]);
    expect(cs.length).toBeGreaterThan(0);
    expect(cs.filter(([x, y]) => !pointInPolygon(x, y, poly))).toEqual([]);
    // the gizmo picks / places on the SAME trimmed ghost
    expect(gizmo.got[0].indices.length).toBe(h._stlGhosts[0].geometry.index.array.length);
    expect(gizmo.got[0].positions.length).toBe(h._stlGhosts[0].geometry.attributes.position.array.length);
  });

  it('no frame template: the ghost is trimmed to the board rectangle the terrain covers (Fred 2026-12-27)', () => {
    const { h } = preview(null);
    expect(h._trimPoly).toBe(null);
    const g = ghostGeometry(plateRecord(), FLAT, GRID); // 8.4 x 13.4 in, past the 7 x 12 board on every side
    h.setStlGhosts([g]);
    const m = h._stlGhosts[0];
    expect(outsideCorners(m, RECT)).toEqual([]);
    expect(topArea(m)).toBeCloseTo(W * H, 3); // the whole board, no more
  });

  it('a frame change alone (refreshFrame) re-trims the ghosts already shown', () => {
    const { h, grid } = preview(null);
    const spec = frameSolidSpec(FRAME_DEFS, normalizeFrameRecord({ templateId: 'template_3' }), { widthIn: W, heightIn: H });
    const g = ghostGeometry(plateRecord(), FLAT, GRID);
    h.setStlGhosts([g]);
    const full = h._stlGhosts[0].geometry.index.array.length;
    h._frameProvider = () => spec;
    h.refreshFrame();
    const poly = frameLoopsWorld(spec, grid).panel;
    expect(h._stlGhosts[0].geometry.index.array.length).toBeLessThan(full);
    expect(centroidsOf(h._stlGhosts[0]).filter(([x, y]) => !pointInPolygon(x, y, poly))).toEqual([]);
  });

  it('trimGhost: the meet line is recomputed from the kept triangles only', () => {
    const { spec, grid } = preview('template_3');
    const poly = frameLoopsWorld(spec, grid).panel;
    const g = ghostGeometry({ ...plateRecord(), position: { x: 0, y: 0, z: -0.1 } }, FLAT, GRID); // half sunk: it meets the surface
    expect(g.meetLine.length).toBeGreaterThan(0);
    const t = trimGhost(g, poly);
    expect(t.meetLine.length).toBeGreaterThan(0);
    expect(t.meetLine.length).toBeLessThan(g.meetLine.length);
    // every kept segment comes from a kept triangle: its midpoint is no further than one plate quad (0.2 in) outside
    const inOrNear = (x, y) => pointInPolygon(x, y, poly) || [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]].some(([dx, dy]) => pointInPolygon(x + dx, y + dy, poly));
    for (let i = 0; i < t.meetLine.length; i += 6) expect(inOrNear((t.meetLine[i] + t.meetLine[i + 3]) / 2, (t.meetLine[i + 1] + t.meetLine[i + 4]) / 2)).toBe(true);
    expect(trimGhost(g, null)).toBe(g);
  });
});

/**
 * Fred 2026-12-27 ("Stl are sticking out of frame and aren't cut", the website's 3D view). MEASURED on the live build
 * (fresh 7 x 9 board, template_1, tools/repro/stl_frame_cut_probe.mjs): a box STL (12 triangles) past the board drew ghost
 * corners at x / y +-5.25 in over a board that ends at +-3.5 / +-4.5 -- the ghost kept or dropped WHOLE triangles by their
 * centroid, so a large triangle whose centre was inside stayed whole, hanging past the outline. The ghost is now CUT at the
 * outline by the terrain's own exact trim (frame-mesh.js clipPanelToOutline, its walls too).
 */
describe('a low-poly STL ghost is cut at the outline, not kept whole (Fred 2026-12-27)', () => {
  it('template_3: a 12-triangle box past the board on every side is drawn exactly over the trim outline', () => {
    const { h, spec, grid } = preview('template_3');
    const poly = frameLoopsWorld(spec, grid).panel;
    const g = ghostGeometry(boxRecord('box', 5, 8, 0.5), FLAT, GRID);
    h.setStlGhosts([g]);
    const m = h._stlGhosts[0];
    expect(outsideCorners(m, poly)).toEqual([]);
    expect(topArea(m) / polyArea(poly)).toBeCloseTo(1, 4); // its top covers the whole outline, no more, no less
  });

  it('no frame: a box across the board\'s right edge ends AT the edge, its walls cut there too', () => {
    const { h } = preview(null);
    const g = ghostGeometry(boxRecord('edge', 1.5, 1, 0.5, W / 2), FLAT, GRID); // x 2 .. 5 in, the board ends at 3.5
    h.setStlGhosts([g]);
    const m = h._stlGhosts[0], pos = m.geometry.attributes.position.array, ix = m.geometry.index.array;
    expect(outsideCorners(m, RECT)).toEqual([]);
    expect(topArea(m)).toBeCloseTo(1.5 * 2, 6); // x 2 .. 3.5 by y -1 .. 1
    // the two side walls (y = +-1) are kept up to the edge: vertical triangles with a corner at x = 3.5, at the top height
    let wallsAtEdge = 0, zTop = -Infinity;
    for (let v = 0; v < pos.length / 3; v++) zTop = Math.max(zTop, pos[v * 3 + 2]);
    for (let t = 0; t < ix.length; t += 3) {
      const vs = [ix[t], ix[t + 1], ix[t + 2]];
      const flat = Math.abs((pos[vs[1] * 3] - pos[vs[0] * 3]) * (pos[vs[2] * 3 + 1] - pos[vs[0] * 3 + 1]) - (pos[vs[2] * 3] - pos[vs[0] * 3]) * (pos[vs[1] * 3 + 1] - pos[vs[0] * 3 + 1])) < 1e-9;
      if (flat && vs.some((v) => Math.abs(pos[v * 3] - W / 2) < 1e-6 && Math.abs(pos[v * 3 + 2] - zTop) < 1e-6)) wallsAtEdge++;
    }
    expect(wallsAtEdge).toBeGreaterThanOrEqual(2);
  });

  it('the crop preview\'s faint part is cut into the same vertex arrays', () => {
    const { spec, grid } = preview('template_3');
    const poly = frameLoopsWorld(spec, grid).panel;
    const g = ghostGeometry(boxRecord('crop', 5, 8, 0.5), FLAT, GRID, { cropBox: { x: [0, 0.5] } });
    expect(g.cutIndices && g.cutIndices.length).toBeGreaterThan(0);
    const t = trimGhost(g, poly);
    const nv = t.positions.length / 3;
    for (const ix of [t.indices, t.cutIndices]) {
      expect(Math.max(...ix)).toBeLessThan(nv);
      const fake = { geometry: { attributes: { position: { array: t.positions } }, index: { array: ix } } };
      expect(outsideCorners(fake, poly)).toEqual([]);
    }
    expect(t.colours.length).toBe(nv * 3);
    expect(t.kinds.length).toBe(nv);
  });
});

/**
 * Fred 2026-12-27, board "claude 64" (an SMK lion relief, cropped, capped 8, 48,880 triangles): the ghost showed tilted
 * translucent FLAT SHEETS -- the relief's own flat back plate (about 3,300 long triangles, 84 % facing down, edges up to 4 in).
 * The ghost drapes each vertex onto the terrain, so a long base triangle stretched into a tilted wedge, and drawn double-sided
 * a down-facing one read as a dark patch. The ghost no longer draws the model's underside (faces whose normal, in the placed
 * model frame before draping, points down past STL_GHOST_UNDERSIDE_NZ) and is drawn single-sided (front faces). Its top
 * relief and its vertical side walls stay. Display only: the carve reads the raster, never the ghost.
 */
import { cropMesh } from '../bspline-frame-builder/b-spline-gen/html/core/stl/crop.js';
import { decodeMesh } from '../bspline-frame-builder/b-spline-gen/html/core/stl/mesh.js';

/** A thin relief like claude 64's: a bumpy 4 x 3 in top (24 x 18 quads), side walls down to a flat back plate (2 long
 *  triangles), cropped on x (the crop's cut caps the walls) -- the mesh the app stores after Crop. */
function cappedReliefRecord(id = 'relief') {
  const nx = 24, ny = 18, sx = 4, sy = 3, soup = [];
  const top = (i, j) => { const x = -sx / 2 + (i / nx) * sx, y = -sy / 2 + (j / ny) * sy; return [x, y, 0.15 + 0.12 * Math.exp(-(x * x + y * y)) + 0.03 * Math.sin(4 * x)]; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) soup.push(...top(i, j), ...top(i + 1, j), ...top(i + 1, j + 1), ...top(i, j), ...top(i + 1, j + 1), ...top(i, j + 1));
  const base = (p) => [p[0], p[1], 0];
  const wall = (a, b) => soup.push(...a, ...base(a), ...base(b), ...a, ...base(b), ...b); // outward when walked CCW from above
  for (let i = 0; i < nx; i++) { wall(top(i + 1, 0), top(i, 0)); wall(top(i, ny), top(i + 1, ny)); }
  for (let j = 0; j < ny; j++) { wall(top(0, j), top(0, j + 1)); wall(top(nx, j + 1), top(nx, j)); }
  // the flat back, facing down (clockwise seen from above)
  soup.push(-sx / 2, -sy / 2, 0, -sx / 2, sy / 2, 0, sx / 2, sy / 2, 0, -sx / 2, -sy / 2, 0, sx / 2, sy / 2, 0, sx / 2, -sy / 2, 0);
  const cut = cropMesh(indexMesh(Float32Array.from(soup)), { x: [0.1, 0.9] });
  return { rec: normaliseStlLayer({ id, unitIn: 1, mesh: encodeMesh(cut.mesh) }), capped: cut.capped };
}
const faceNz = (pos, ix, t) => {
  const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
  const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
  const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
  const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx, l = Math.hypot(fx, fy, fz);
  return l > 0 ? fz / l : 0;
};

describe('the ghost does not draw the model\'s underside (claude 64 flat sheets)', () => {
  it('a capped relief\'s back plate is gone, its top relief and side walls stay', () => {
    const { rec, capped } = cappedReliefRecord();
    expect(capped).toBeGreaterThan(0); // the crop really capped the walls
    // on NO terrain (heights null): the ghost's positions are the placed model frame, so face normals read as placed
    const g = ghostGeometry(rec, null, GRID);
    const full = g.positions; // one vertex per stored vertex: the ghost filters triangles, never vertices
    const all = decodeMesh(rec.mesh).indices;
    let down = 0, up = 0, side = 0;
    for (let t = 0; t < all.length; t += 3) { const nz = faceNz(full, all, t); if (nz < -0.2) down++; else if (nz > 0.2) up++; else side++; }
    expect(down).toBeGreaterThan(0);
    let gDown = 0, gUp = 0, gSide = 0;
    for (let t = 0; t < g.indices.length; t += 3) { const nz = faceNz(g.positions, g.indices, t); if (nz < -0.2) gDown++; else if (nz > 0.2) gUp++; else gSide++; }
    expect(gDown).toBe(0);
    expect(gUp).toBe(up);
    expect(gSide).toBe(side);
  });

  it('the ghost mesh is drawn single-sided (front faces), the crop preview\'s faint part too', () => {
    const { h } = preview('template_3');
    const { rec } = cappedReliefRecord();
    h.setStlGhosts([ghostGeometry(rec, FLAT, GRID, { cropBox: { x: [0, 0.5] } })]);
    const m = h._stlGhosts[0];
    expect(m.material.side).toBe(THREE.FrontSide);
    expect(m.children.length).toBe(1);
    expect(m.children[0].material.side).toBe(THREE.FrontSide);
  });
});
