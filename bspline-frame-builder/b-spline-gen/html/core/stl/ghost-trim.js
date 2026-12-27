/**
 * stl/ghost-trim.js -- the STL ghost trimmed to the board outline (Fred 2026-11-22, claude 47 / template_3: the ghost hung
 * past the frame's waist notch over empty space). Used by the 3D preview only (core/preview/index.js setStlGhosts). A module
 * of its own so core/stl/ghost.js -- which the heights stage imports (sampleGridAt) -- stays out of frame-mesh.js's import
 * closure (tests/heights-inert-keys.test.js scans that closure).
 */
import { meetLine } from './ghost.js';
import { clipPanelToOutline } from '../preview/frame-mesh.js'; // the terrain's own exact trim

/** The cell the outline's segments are bucketed by (clipPanelToOutline's `cell`, inches): the terrain trim's default. */
const GHOST_TRIM_CELL = 0.1;

/**
 * The ghost `g` (core/stl/ghost.js ghostGeometry's shape) TRIMMED to the board outline `poly` -- the SAME loop the terrain
 * preview is trimmed to (core/preview/index.js setStlGhosts: _trimPoly = frameLoopsWorld(spec, grid).panel, scene x / y;
 * no frame template: the board rectangle), by the terrain's own exact trim (core/preview/frame-mesh.js clipPanelToOutline).
 * Fred 2026-12-27 ("Stl are sticking out of frame and aren't cut", the website's 3D view): the ghost used to keep or drop
 * WHOLE triangles by their centroid, so an STL with large triangles (a box: 12) hung past the outline by up to a triangle
 * -- measured on the fresh board (7 x 9, template_1): a box past the board drew corners at x 5.25 in, the board ends at
 * 3.5. Now every triangle the outline crosses is CUT at it (the walls too: clipPanelToOutline's `walls`), every new
 * vertex's colour / kind / height-above-surface interpolated in its triangle (a kind is a label: the interpolated value
 * rounded -- nothing reads it past here). The part past the outline is DROPPED (not drawn faint: the faint set means "the
 * pending crop cuts this", and past the trim there is no board to show it on); the crop preview's faint triangles are
 * trimmed the same way, into the same vertex arrays (the faint mesh shares the ghost's positions). The meet line is
 * recomputed from the kept triangles. `counts` stay the whole STL's. A ghost wholly inside comes back as it is; null
 * `poly` = nothing to trim to (no terrain yet): `g` itself.
 */
export function trimGhost(g, poly) {
  if (!g || !Array.isArray(poly) || poly.length < 3) return g;
  const p = g.positions, nv = p.length / 3;
  const kindsF = Float32Array.from(g.kinds), rels = g.rels || new Float64Array(nv);
  const attrs = { colour: { array: g.colours, itemSize: 3 }, kind: { array: kindsF, itemSize: 1 }, rel: { array: rels, itemSize: 1 } };
  const clip = (ix) => clipPanelToOutline(p, ix, poly, attrs, GHOST_TRIM_CELL, { walls: true });
  const main = clip(g.indices), cut = g.cutIndices ? clip(g.cutIndices) : null;
  const untouched = (r, ix) => r.kept.length === ix.length && r.rim.index.length === 0;
  if (untouched(main, g.indices) && (!cut || untouched(cut, g.cutIndices))) return g;
  // the source vertices the kept triangles use, renumbered; then each rim's own vertices after them
  const map = new Int32Array(nv).fill(-1);
  let n = 0;
  for (const v of main.kept) if (map[v] < 0) map[v] = n++;
  if (cut) for (const v of cut.kept) if (map[v] < 0) map[v] = n++;
  const rims = cut ? [main.rim, cut.rim] : [main.rim];
  const total = n + rims.reduce((s, r) => s + r.position.length / 3, 0);
  const positions = new Float32Array(total * 3), colours = new Float32Array(total * 3), kinds = new Uint8Array(total), outRels = new Float64Array(total);
  for (let v = 0; v < nv; v++) {
    const k = map[v];
    if (k < 0) continue;
    for (let a = 0; a < 3; a++) { positions[k * 3 + a] = p[v * 3 + a]; colours[k * 3 + a] = g.colours[v * 3 + a]; }
    kinds[k] = g.kinds[v];
    outRels[k] = rels[v];
  }
  const rimBase = [];
  let at = n;
  for (const r of rims) {
    rimBase.push(at);
    const m = r.position.length / 3;
    for (let i = 0; i < m; i++, at++) {
      for (let a = 0; a < 3; a++) { positions[at * 3 + a] = r.position[i * 3 + a]; colours[at * 3 + a] = r.colour[i * 3 + a]; }
      kinds[at] = Math.round(r.kind[i]);
      outRels[at] = r.rel[i];
    }
  }
  const indexOf = (res, base) => {
    const out = new Uint32Array(res.kept.length + res.rim.index.length);
    res.kept.forEach((v, i) => { out[i] = map[v]; });
    res.rim.index.forEach((v, i) => { out[res.kept.length + i] = base + v; });
    return out;
  };
  const indices = indexOf(main, rimBase[0]);
  return {
    ...g, positions, colours, kinds, rels: outRels, indices,
    meetLine: g.rels ? meetLine(positions, outRels, indices) : new Float32Array(0),
    ...(cut ? { cutIndices: indexOf(cut, rimBase[1]) } : {}),
  };
}
