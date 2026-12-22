/**
 * core/preview/board-mesh.js -- the piece for the ESP board's own 3D view (esp32-lab SPEC 4.9 / 5.2 'model', Palette
 * 0.59+): the board draws the mesh itself and turns / zooms it under a finger, so the app sends the GEOMETRY the 3D
 * preview already built, once per change (main/esp-panel.js), never a picture. Pure (no THREE): it reads the drawn
 * meshes' own position / index arrays, nothing is meshed or computed again.
 *
 * What is sent (owner 2026-12-21: the piece as the user sees it in the app's 3D): the terrain mesh with the index the
 * frame trim left it (frame-mesh.js applyFrameToPanel), and the frame's meshes named in BOARD_MESH_PARTS (the trimmed
 * edge's rim, the panel's walls, the wood bars). Not sent: the drape overlays (they share the terrain's own geometry),
 * the STL ghosts (placement aids), the iso-curves and wireframe lines.
 *
 * The frame: the preview's world is Z-up with the board in XY (x = the board's width, y = its height, inches) and the
 * relief toward +Z -- already the board's own frame (x right, y up, z toward the viewer). A board wider than tall is
 * turned a quarter, (x, y) -> (-y, x) (counter-clockwise about z, so the winding keeps its sense), so its long side
 * stands upright in the board's portrait box (1.44 wide x 2 tall), as the retired picture camera did.
 *
 * `closed`: the mesh, welded the way the board's client welds it (espPanel.js meshLevel: corners on its 1/16000-unit
 * grid, the piece fitted to 1.44 x 2), has every directed edge matched by its reverse and a positive volume: a closed,
 * outward piece, so the board may skip faces turned away (the widget's `solid`); otherwise it draws both sides.
 *
 * `boardMeshKey`: the piece's content key (Palette 0.65, SPEC 4.9 kept pieces): the board keeps the last piece with its
 * key over a page reload, another app, a dropped link; link.model(id, mesh, {key}) asks first and a kept one shows at
 * once, nothing sent. A hash of the positions' bytes and the indices (never a project's name): the same arrays give the
 * same key on every load, any changed corner or triangle another.
 *
 * `boardPieceColour`: the piece's ONE colour (the model widget's `color`) until the board takes per-face colours: the
 * colour that covers the most of the drawn top as the 3D preview draws it -- the drape's paint (the vectors' colours, a
 * brick wall's palette or height greys) where it covers, else the terrain material's own (TERRAIN_BASE_COLOUR).
 */
import { TERRAIN_BASE_COLOUR } from './terrain-mesh.js';
import { sampleRowForV, DRAPE_TEXTURE_FLIPY } from './drape-svg.js';

/** DECLARED: the frame meshes (frame-mesh.js names) that are part of the piece the board shows. */
export const BOARD_MESH_PARTS = Object.freeze(['frame-panel-rim', 'frame-panel-wall', 'frame-window-wall', 'frame-bars', 'frame-window-bars']);

/** The board's model box and grid (esp32-lab SPEC 4.9): fitted into wide x tall units, perUnit steps a unit. */
export const BOARD_MODEL_BOX = Object.freeze({ wide: 1.44, tall: 2, perUnit: 16000 });

/** The parts of the drawn scene that make the piece: the terrain mesh, then the frame meshes in BOARD_MESH_PARTS. */
export function boardMeshParts(terrain, frameMeshes = []) {
  if (!terrain?.geometry) return [];
  return [terrain, ...frameMeshes.filter((m) => m?.geometry && BOARD_MESH_PARTS.includes(m.name))];
}

/**
 * The parts' geometries (each { attributes.position.array, index?.array }) as one mesh in the board's frame:
 * { positions: Float32Array, indices: Uint32Array, roll, closed, triangles, min, max } (min / max: the bounds after the
 * roll), or null with no triangle.
 */
export function mergeBoardMesh(parts) {
  const geos = parts.map((p) => p.geometry ?? p).filter((g) => g?.attributes?.position?.array);
  let nv = 0, ni = 0;
  for (const g of geos) { const n = g.attributes.position.array.length / 3; nv += n; ni += g.index ? g.index.array.length : n - (n % 3); }
  if (!ni) return null;
  const positions = new Float32Array(nv * 3), indices = new Uint32Array(ni);
  let v = 0, t = 0;
  for (const g of geos) {
    const P = g.attributes.position.array, n = P.length / 3;
    positions.set(P, v * 3);
    if (g.index) { const I = g.index.array; for (let k = 0; k < I.length; k++) indices[t++] = I[k] + v; }
    else for (let k = 0; k < n - (n % 3); k++) indices[t++] = k + v;
    v += n;
  }
  // the bounds of what is drawn (the trim leaves the terrain's cut-away corners in its position array)
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < indices.length; k++) {
    const o = indices[k] * 3;
    for (let a = 0; a < 3; a++) { const c = positions[o + a]; if (c < min[a]) min[a] = c; if (c > max[a]) max[a] = c; }
  }
  const roll = max[0] - min[0] > max[1] - min[1];
  if (roll) {
    for (let o = 0; o < positions.length; o += 3) { const x = positions[o]; positions[o] = -positions[o + 1]; positions[o + 1] = x; }
    const [x0, y0] = min, [x1, y1] = max;
    min[0] = -y1; max[0] = -y0; min[1] = x0; max[1] = x1;
  }
  return { positions, indices, roll, closed: meshClosed(positions, indices, min, max), triangles: indices.length / 3, min, max };
}

/** Closed and outward, as the board will hold it: corners welded on the client's grid (BOARD_MODEL_BOX), triangles that
 *  lose a corner to the weld left out (the client drops them too); every directed edge has its reverse, volume > 0. */
export function meshClosed(positions, indices, min, max) {
  const B = BOARD_MODEL_BOX;
  const sc = B.perUnit / Math.max((max[0] - min[0]) / B.wide, (max[1] - min[1]) / B.tall, 1e-9);
  const ctr = [0, 1, 2].map((a) => (min[a] + max[a]) / 2);
  const ids = new Map(), node = new Int32Array(positions.length / 3).fill(-1);
  const at = (i) => {
    if (node[i] >= 0) return node[i];
    const q = (a) => Math.round((positions[i * 3 + a] - ctr[a]) * sc) + 32768;
    const key = (q(0) * 65536 + q(1)) * 65536 + q(2);
    let n = ids.get(key);
    if (n === undefined) { n = ids.size; ids.set(key, n); }
    return (node[i] = n);
  };
  const edges = new Set(), tris = [];
  let vol = 0;
  for (let k = 0; k + 2 < indices.length; k += 3) {
    const a = at(indices[k]), b = at(indices[k + 1]), c = at(indices[k + 2]);
    if (a === b || b === c || a === c) continue;
    tris.push(a, b, c);
    const A = indices[k] * 3, Bv = indices[k + 1] * 3, C = indices[k + 2] * 3;
    const ax = positions[A], ay = positions[A + 1], az = positions[A + 2];
    const bx = positions[Bv], by = positions[Bv + 1], bz = positions[Bv + 2];
    const cx = positions[C], cy = positions[C + 1], cz = positions[C + 2];
    vol += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  const N = ids.size;
  for (let k = 0; k < tris.length; k += 3) for (let e = 0; e < 3; e++) edges.add(tris[k + e] * N + tris[k + (e + 1) % 3]);
  if (!edges.size) return false;
  for (const e of edges) { const a = Math.floor(e / N), b = e - a * N; if (!edges.has(b * N + a)) return false; }
  return vol > 0;
}

// ---- the content key (kept pieces, Palette 0.65) ----
const rotl = (x, r) => (x << r) | (x >>> (32 - r));
/** murmur3's word step over `words` from hash `h` (32-bit). */
function murmurWords(words, h) {
  for (let i = 0; i < words.length; i++) {
    let k = Math.imul(words[i] | 0, 0xcc9e2d51);
    k = Math.imul(rotl(k, 15), 0x1b873593);
    h = (Math.imul(rotl(h ^ k, 13), 5) + 0xe6546b64) | 0;
  }
  return h;
}
function fmix(h) {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
/** The DECLARED key format: a version tag, the corner and index counts, two 32-bit murmur3 hashes (two seeds) of the
 *  positions' float32 bytes and the indices. Under the client's 64 characters. */
export const BOARD_MESH_KEY = Object.freeze({ tag: 'b1', seeds: Object.freeze([0x9e3779b9, 0x85ebca77]) });
/** The piece's content key: (positions Float32Array-like, indices) -> 'b1.<corners>.<indices>.<16 hex>'. Pure. */
export function boardMeshKey(positions, indices) {
  const P = positions instanceof Float32Array ? positions : Float32Array.from(positions);
  const words = new Uint32Array(P.buffer, P.byteOffset, P.length);
  const I = indices ?? [];
  const hex = BOARD_MESH_KEY.seeds.map((seed) => {
    const h = murmurWords(I, murmurWords(words, seed ^ P.length) ^ I.length);
    return fmix(h ^ (P.length + I.length)).toString(16).padStart(8, '0');
  }).join('');
  return `${BOARD_MESH_KEY.tag}.${P.length / 3}.${I.length}.${hex}`;
}

// ---- the piece's one colour (the model widget's `color`) ----
/** DECLARED: the drape covers a point where its alpha is at least `opaque` (of 255); colours within one `bucketBits`
 *  -bit step per channel count as one (a painted fill's antialiased edge, a brick set's near shades), the bucket's most
 *  common exact colour is the one sent. */
export const BOARD_PIECE_COLOUR = Object.freeze({ opaque: 128, bucketBits: 4 });
const hex6 = (n) => `#${(n >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
/**
 * The colour that covers the most of the drawn top: each triangle of `indices` weighs its area on the drape (uv), at its
 * centre the drape's pixel (`pixels` RGBA, width x height, rows as the GPU samples them: sampleRowForV) where it is
 * opaque, else the terrain's `base`. Walls (no uv area) weigh nothing; the bottom repeats the top's uvs. With no drape
 * or no uvs: `base`. -> '#rrggbb'. Pure.
 */
export function boardPieceColour({ pixels = null, width = 0, height = 0, uvs = null, indices = null } = {}, base = TERRAIN_BASE_COLOUR) {
  const B = BOARD_PIECE_COLOUR, baseRgb = typeof base === 'string' ? parseInt(base.slice(1), 16) : base;
  if (!pixels || !(width > 0) || !(height > 0) || !uvs || !indices?.length) return hex6(baseRgb);
  const shift = 8 - B.bucketBits, bucketOf = (rgb) => (((rgb >>> 16) & 255) >> shift) << (2 * B.bucketBits) | (((rgb >>> 8) & 255) >> shift) << B.bucketBits | ((rgb & 255) >> shift);
  const byColour = new Map(), byBucket = new Map();
  for (let k = 0; k + 2 < indices.length; k += 3) {
    const a = indices[k] * 2, b = indices[k + 1] * 2, c = indices[k + 2] * 2;
    const area = Math.abs((uvs[b] - uvs[a]) * (uvs[c + 1] - uvs[a + 1]) - (uvs[c] - uvs[a]) * (uvs[b + 1] - uvs[a + 1]));
    if (!(area > 0)) continue;
    const u = (uvs[a] + uvs[b] + uvs[c]) / 3, v = (uvs[a + 1] + uvs[b + 1] + uvs[c + 1]) / 3;
    const col = Math.min(width - 1, Math.max(0, Math.round(u * (width - 1))));
    const row = Math.min(height - 1, Math.max(0, sampleRowForV(v, height, DRAPE_TEXTURE_FLIPY)));
    const o = (row * width + col) * 4;
    const rgb = pixels[o + 3] >= B.opaque ? (pixels[o] << 16) | (pixels[o + 1] << 8) | pixels[o + 2] : baseRgb;
    byColour.set(rgb, (byColour.get(rgb) ?? 0) + area);
    const q = bucketOf(rgb);
    byBucket.set(q, (byBucket.get(q) ?? 0) + area);
  }
  if (!byBucket.size) return hex6(baseRgb);
  let topBucket = -1, topW = -1;
  for (const [q, w] of byBucket) if (w > topW) { topW = w; topBucket = q; }
  let best = baseRgb, bestW = -1;
  for (const [rgb, w] of byColour) if (bucketOf(rgb) === topBucket && w > bestW) { bestW = w; best = rgb; }
  return hex6(best);
}
