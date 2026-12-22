/**
 * core/preview/board-zoom.js -- the ESP board's zoomed view made FINER than the piece (esp32-lab 5968f83, the client's
 * `o.zoomMesh`; Fred: "16 is fine, I just want more detail"). Zoomed in 1.5 or more, the client asks the app for the part
 * the view sees, { lo, hi, pixel } in the piece's own units (the board frame: a wide board rolled, board-mesh.js
 * mergeBoardMesh), and cuts its zoom level from the answer ALONE -- so the answer carries everything seen there: the
 * relief's top made finer, and the piece's own triangles for the rest (the frame's rim, walls and bars, the board's walls).
 *
 * What is finer, and why (measured 2026-12-22 on the default board, 0.05 in grid, zoom 16 = 0.0023 in a board pixel, a grid
 * cell about 21 pixels):
 *   - the TERRAIN (B-spline base: shape + texture) is a function of the point (terrain.js terrainHeightAt): between the
 *     grid's points it differs from the drawn grid by 1.8 px rms, 8.4 px at most. Sampled at one corner every
 *     BOARD_ZOOM.pxPerCorner pixels, wherever nothing else changed the heights: a grid cell whose four drawn corners equal
 *     the terrain's own value (BOARD_ZOOM.untouchedIn) -- no vector / pixel / brick / lattice / STL / height layer, no
 *     sculpt, no Pass 3 smoothing, no Flatten band, no stock-top clip there.
 *   - every other height exists only at the preview's grid (the layers' masks, the STL and height rasters, the sculpt
 *     deltas, the smoothing are built at nx x nz, core/engine/rebuild.js; a finer window would mean a second build
 *     pipeline): there the finer corners lie on the drawn grid's own triangles -- the shape as drawn, nothing invented.
 *   - the COLOUR: the drape (the paint at 8 times the grid) at each fine triangle's centre, mapped to the NEAREST colour
 *     of the palette the piece went with; where it is not painted, the terrain's own colour there (its material, times
 *     its vertex colours: a heat map), as the piece's colours are made (board-mesh.js boardFaceColours).
 * The finer top covers the grid half-cells the piece's top face covers whole (its lightMask triangles); the edge of that
 * region (the frame's trim, the board's walls) keeps the drawn grid's heights, so it meets the piece's own triangles there
 * without a crack. Pure: it reads the piece and the source; nothing of the app changes.
 */
import { drapeRgbAt, materialRgb, BOARD_FINE_STEP } from './board-mesh.js';

/**
 * DECLARED: one finer corner every `pxPerCorner` board pixels (the client then cuts the view to its 30 000 triangles at
 * 1 px); at most `maxCorners` finer corners a view (fewer per cell beyond it); `marginCells` grid cells around the box the
 * client gives (its box is the piece's own corners in the view: the view's edge may lie up to a cell past them); a grid
 * point is the terrain's own when its drawn height is within `untouchedIn` inches of terrainHeightAt's.
 */
export const BOARD_ZOOM = Object.freeze({ pxPerCorner: 1.5, maxCorners: 160000, marginCells: 2, untouchedIn: 1e-5 });

/** The zoom's source, read with the piece (core/preview/index.js boardMeshSteps): the drawn top grid (`grid`: the preview's
 *  { W, H, nx, nz, topPos }; its heights copied), the drape when it is drawn on the top ({ pixels, width, height }), and
 *  the terrain mesh's own colour where the drape does not cover (`terrain`: its material colour, times its top corners'
 *  vertex colours where the material uses them -- a heat map -- copied), as boardFaceColours colours the piece. */
export function boardZoomSource(grid, drape = null, terrain = null) {
  if (!grid || !(grid.nx >= 2) || !(grid.nz >= 2) || !grid.topPos) return null;
  const { W, H, nx, nz, topPos } = grid, top = new Float32Array(nx * nz);
  for (let k = 0; k < nx * nz; k++) top[k] = topPos[k * 3 + 2];
  const mat = terrain?.material ?? null, C = mat?.vertexColors ? terrain?.geometry?.attributes?.color?.array : null;
  return { W, H, nx, nz, top, drape: drape?.pixels && drape.width > 0 && drape.height > 0 ? drape : null,
    base: terrain ? materialRgb(mat) : null, vc: C && C.length >= nx * nz * 3 ? Float32Array.from(C.subarray ? C.subarray(0, nx * nz * 3) : C.slice(0, nx * nz * 3)) : null };
}

const hexInt = (c) => (typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16) || 0);
/** rgb (0xrrggbb) -> the index of the nearest of `colors` (squared RGB distance; ties: the first), memoised in `memo`. */
export function nearestColour(rgb, colors, memo = new Map()) {
  let k = memo.get(rgb);
  if (k !== undefined) return k;
  const r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
  let best = 0, bestD = Infinity;
  for (let i = 0; i < colors.length; i++) {
    const c = colors[i], dr = ((c >> 16) & 255) - r, dg = ((c >> 8) & 255) - g, db = (c & 255) - b, d = dr * dr + dg * dg + db * db;
    if (d < bestD) { bestD = d; best = i; }
  }
  memo.set(rgb, best);
  return best;
}

/**
 * The finer mesh of the part of `piece` the view sees (the client's zoomMesh answer), a slice at a time (yields every
 * BOARD_FINE_STEP items; board-mesh.js runSteps / runStepsSliced run it). `piece`: the merged piece as sent
 * ({ positions, indices, roll, lightMask, faces: { colors, faceColor } }); `src`: boardZoomSource; `region`: the
 * client's { lo, hi, pixel }; `heightAt`: terrain.js terrainHeightAt's function (null: the terrain is not sampled).
 * -> { positions, indices, faceColor (null for an uncoloured piece), halfCells (finer top), terrainCells (of them, on the terrain), perCell } in the piece's frame, or
 * null when nothing finer exists there (the view is the frame alone; one corner a cell is already the pixel size; no
 * terrain to sample and no paint).
 */
export function* boardZoomMeshSteps(piece, src, region, heightAt = null) {
  if (!piece?.positions || !src || !region || !(region.pixel > 0) || !region.lo || !region.hi) return null;
  const Z = BOARD_ZOOM, { W, H, nx, nz, top } = src, dx = W / (nx - 1), dy = H / (nz - 1);
  const P = piece.positions, nP = Math.floor(P.length / 3), I = piece.indices ?? Uint32Array.from({ length: nP - (nP % 3) }, (_, i) => i);
  const LM = piece.lightMask ?? null, FC = piece.faces?.faceColor ?? null, colors = piece.faces?.colors ? piece.faces.colors.map(hexInt) : null;
  if (!LM) return null;
  // the box in the preview's own frame (the roll undone: board (X, Y) = (-y, x)) and its grid cells, with the margin
  const roll = !!piece.roll, [X0, Y0] = region.lo, [X1, Y1] = region.hi;
  const bx0 = roll ? Y0 : X0, bx1 = roll ? Y1 : X1, by0 = roll ? -X1 : Y0, by1 = roll ? -X0 : Y1;
  const m = Z.marginCells;
  const ci0 = Math.max(0, Math.floor((bx0 + W / 2) / dx) - m), ci1 = Math.min(nx - 2, Math.ceil((bx1 + W / 2) / dx) + m - 1);
  const cj0 = Math.max(0, Math.floor((by0 + H / 2) / dy) - m), cj1 = Math.min(nz - 2, Math.ceil((by1 + H / 2) / dy) + m - 1);
  const NI = ci1 - ci0 + 1, NJ = cj1 - cj0 + 1;
  if (!(NI > 0 && NJ > 0)) return null;
  let n = Math.ceil(Math.max(dx, dy) / (Z.pxPerCorner * region.pixel));
  n = Math.min(n, Math.floor((Math.sqrt(Z.maxCorners) - 1) / Math.sqrt(NI * NJ)));
  if (n < 2) return null; // one corner a cell is already about a corner per pixel or two: nothing finer to give
  const ux = (k) => (roll ? P[k * 3 + 1] : P[k * 3]), uy = (k) => (roll ? -P[k * 3] : P[k * 3 + 1]);
  const gx = (k) => (ux(k) + W / 2) / dx, gy = (k) => (uy(k) + H / 2) / dy;
  // 1. the half-cells the piece's top face covers (a cell (i, j): half 0 = (i, j), (i+1, j), (i, j+1); half 1 = the other,
  //    the grid's own diagonal), each with the colour of the top triangle over its centre (+1; 0 = not covered)
  const mark = new Int16Array(NI * NJ * 2);
  const nT = Math.floor(I.length / 3), eps = 1e-9;
  for (let t = 0; t < nT; t++) {
    if (t % BOARD_FINE_STEP === BOARD_FINE_STEP - 1) yield;
    if (!LM[t]) continue;
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    const ax = gx(a), ay = gy(a), bxx = gx(b), byy = gy(b), cx = gx(c), cy = gy(c);
    const i0 = Math.max(ci0, Math.floor(Math.min(ax, bxx, cx))), i1 = Math.min(ci1, Math.ceil(Math.max(ax, bxx, cx)));
    const j0 = Math.max(cj0, Math.floor(Math.min(ay, byy, cy))), j1 = Math.min(cj1, Math.ceil(Math.max(ay, byy, cy)));
    if (i0 > i1 || j0 > j1) continue;
    const d = (byy - cy) * (ax - cx) + (cx - bxx) * (ay - cy);
    if (Math.abs(d) < 1e-14) continue;
    const col = (FC ? FC[t] : 0) + 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let h = 0; h < 2; h++) {
      const px = i + (h ? 2 / 3 : 1 / 3), py = j + (h ? 2 / 3 : 1 / 3);
      const l1 = ((byy - cy) * (px - cx) + (cx - bxx) * (py - cy)) / d, l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / d;
      if (l1 >= -eps && l2 >= -eps && 1 - l1 - l2 >= -eps) mark[((j - cj0) * NI + (i - ci0)) * 2 + h] = col;
    }
  }
  let halfCells = 0;
  for (let k = 0; k < mark.length; k++) if (mark[k]) halfCells++;
  if (!halfCells) return null; // the view is the frame's alone
  yield;
  // 2. the cells that are the terrain's own (both halves covered, the four drawn corners = the terrain's value there)
  const ok = new Uint8Array(NI * NJ);
  let terrainCells = 0;
  if (heightAt) {
    const nodeOk = new Uint8Array((NI + 1) * (NJ + 1));
    for (let j = 0; j <= NJ; j++) {
      for (let i = 0; i <= NI; i++) {
        const gi = ci0 + i, gj = cj0 + j;
        nodeOk[j * (NI + 1) + i] = Math.abs(top[gj * nx + gi] - heightAt(gi / (nx - 1), gj / (nz - 1))) <= Z.untouchedIn ? 1 : 0;
      }
      if (j % 16 === 15) yield;
    }
    for (let j = 0; j < NJ; j++) for (let i = 0; i < NI; i++) {
      const k = j * NI + i, w = NI + 1;
      if (mark[k * 2] && mark[k * 2 + 1] && nodeOk[j * w + i] && nodeOk[j * w + i + 1] && nodeOk[(j + 1) * w + i] && nodeOk[(j + 1) * w + i + 1]) { ok[k] = 1; terrainCells++; }
    }
  }
  const drape = src.drape;
  if (!terrainCells && !drape) return null; // the same surface and the same colours: nothing finer
  yield;
  // 3. the finer top: n x n corners a cell, two triangles a sub-cell along the grid's own diagonal (so each lies in one
  //    half-cell), where that half-cell is covered; colour: the drape at its centre, else the half-cell's own
  const LI = NI * n + 1, LJ = NJ * n + 1, node = new Int32Array(LI * LJ).fill(-1);
  const tri = [], tcol = [], memo = new Map();
  let used = 0;
  const id = (I2, J2) => { const k = J2 * LI + I2; if (node[k] < 0) node[k] = used++; return node[k]; };
  // where the drape does not cover: the terrain's own colour at that point (its material, times the vertex colours
  // interpolated on the grid's triangle), as the piece colours a triangle there; no terrain colour known: the piece's own
  const base = src.base ?? null, vc = src.vc, br = (base >> 16) & 255, bg = (base >> 8) & 255, bb = base & 255;
  const colourAt = (fu, fv, half) => {
    if (!colors) return 0;
    if (drape) {
      const rgb = drapeRgbAt(drape, (ci0 * n + fu) / (n * (nx - 1)), (cj0 * n + fv) / (n * (nz - 1)));
      if (rgb >= 0) return nearestColour(rgb, colors, memo);
    }
    if (base === null) return half - 1;
    if (!vc) return nearestColour(base, colors, memo);
    const i = Math.min(NI - 1, Math.floor(fu / n)), j = Math.min(NJ - 1, Math.floor(fv / n)), s = fu / n - i, r = fv / n - j;
    const k = (ii, jj) => ((cj0 + jj) * nx + ci0 + ii) * 3, A = k(i, j), B = k(i + 1, j), Cc = k(i, j + 1), D = k(i + 1, j + 1);
    const m = (o) => Math.max(0, Math.min(1, s + r <= 1 ? vc[A + o] + (vc[B + o] - vc[A + o]) * s + (vc[Cc + o] - vc[A + o]) * r : vc[D + o] + (vc[Cc + o] - vc[D + o]) * (1 - s) + (vc[B + o] - vc[D + o]) * (1 - r)));
    return nearestColour((Math.round(br * m(0)) << 16) | (Math.round(bg * m(1)) << 8) | Math.round(bb * m(2)), colors, memo);
  };
  for (let J2 = 0; J2 < LJ - 1; J2++) {
    const j = Math.floor(J2 / n), q = J2 - j * n;
    for (let I2 = 0; I2 < LI - 1; I2++) {
      const i = Math.floor(I2 / n), p = I2 - i * n, k = (j * NI + i) * 2;
      const hA = mark[k + (p + q <= n - 1 ? 0 : 1)], hB = mark[k + (p + q <= n - 2 ? 0 : 1)];
      if (hA) { tri.push(id(I2, J2), id(I2 + 1, J2), id(I2, J2 + 1)); tcol.push(colourAt(I2 + 1 / 3, J2 + 1 / 3, hA)); }
      if (hB) { tri.push(id(I2, J2 + 1), id(I2 + 1, J2), id(I2 + 1, J2 + 1)); tcol.push(colourAt(I2 + 2 / 3, J2 + 2 / 3, hB)); }
    }
    if (J2 % 8 === 7) yield;
  }
  // the finer corners: the terrain's own height where every cell around the corner is the terrain's, else on the drawn grid
  const fineXYZ = new Float64Array(used * 3);
  const cellOk = (i, j) => i >= 0 && j >= 0 && i < NI && j < NJ && ok[j * NI + i] === 1;
  for (let J2 = 0; J2 < LJ; J2++) {
    const j = Math.min(NJ - 1, Math.floor(J2 / n)), q = J2 - j * n, onJ = J2 % n === 0;
    for (let I2 = 0; I2 < LI; I2++) {
      const v = node[J2 * LI + I2];
      if (v < 0) continue;
      const i = Math.min(NI - 1, Math.floor(I2 / n)), p = I2 - i * n, onI = I2 % n === 0;
      const ia = onI ? Math.floor(I2 / n) - 1 : i, ja = onJ ? Math.floor(J2 / n) - 1 : j, ib = onI ? Math.floor(I2 / n) : i, jb = onJ ? Math.floor(J2 / n) : j;
      const own = heightAt && cellOk(ia, ja) && cellOk(ib, ja) && cellOk(ia, jb) && cellOk(ib, jb);
      const fu = (ci0 * n + I2) / (n * (nx - 1)), fv = (cj0 * n + J2) / (n * (nz - 1));
      let z;
      if (own) z = heightAt(fu, fv);
      else {
        const gi = ci0 + i, gj = cj0 + j, s = p / n, r = q / n;
        const za = top[gj * nx + gi], zb = top[gj * nx + gi + 1], zc = top[(gj + 1) * nx + gi], zd = top[(gj + 1) * nx + gi + 1];
        z = s + r <= 1 ? za + (zb - za) * s + (zc - za) * r : zd + (zc - zd) * (1 - s) + (zb - zd) * (1 - r);
      }
      fineXYZ[v * 3] = -W / 2 + (ci0 * n + I2) * dx / n; fineXYZ[v * 3 + 1] = -H / 2 + (cj0 * n + J2) * dy / n; fineXYZ[v * 3 + 2] = z;
    }
    if (J2 % 8 === 7) yield;
  }
  // 4. the rest of the piece seen there, as it is: every triangle with a corner in the box (with the margin), but the top
  //    face's triangles the finer top replaces (their centre in a covered half-cell)
  const rx0 = bx0 - m * dx, rx1 = bx1 + m * dx, ry0 = by0 - m * dy, ry1 = by1 + m * dy;
  const inBox = (k) => { const x = ux(k), y = uy(k); return x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1; };
  const restMap = new Int32Array(nP).fill(-1), rest = [], rcol = [];
  let restN = 0;
  for (let t = 0; t < nT; t++) {
    if (t % BOARD_FINE_STEP === BOARD_FINE_STEP - 1) yield;
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    if (!inBox(a) && !inBox(b) && !inBox(c)) continue;
    if (LM[t]) {
      const cx = (gx(a) + gx(b) + gx(c)) / 3, cy = (gy(a) + gy(b) + gy(c)) / 3, i = Math.floor(cx), j = Math.floor(cy);
      if (i >= ci0 && i <= ci1 && j >= cj0 && j <= cj1 && mark[((j - cj0) * NI + (i - ci0)) * 2 + (cx - i + cy - j <= 1 ? 0 : 1)]) continue;
    }
    for (const v of [a, b, c]) { if (restMap[v] < 0) restMap[v] = restN++; rest.push(restMap[v]); }
    rcol.push(FC ? FC[t] : 0);
  }
  yield;
  // 5. one mesh in the piece's frame (the roll again: (x, y) -> (-y, x))
  const positions = new Float32Array((used + restN) * 3);
  for (let v = 0; v < used; v++) {
    const x = fineXYZ[v * 3], y = fineXYZ[v * 3 + 1];
    positions[v * 3] = roll ? -y : x; positions[v * 3 + 1] = roll ? x : y; positions[v * 3 + 2] = fineXYZ[v * 3 + 2];
  }
  for (let k = 0; k < nP; k++) { const v = restMap[k]; if (v >= 0) positions.set(P.subarray ? P.subarray(k * 3, k * 3 + 3) : P.slice(k * 3, k * 3 + 3), (used + v) * 3); }
  const indices = new Uint32Array(tri.length + rest.length);
  indices.set(tri);
  for (let k = 0; k < rest.length; k++) indices[tri.length + k] = rest[k] + used;
  const faceColor = FC ? Uint8Array.from([...tcol, ...rcol]) : null;
  return { positions, indices, faceColor, halfCells, terrainCells, perCell: n };
}
