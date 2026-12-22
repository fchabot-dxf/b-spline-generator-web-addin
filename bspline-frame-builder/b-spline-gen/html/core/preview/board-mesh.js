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
 * `boardPieceColour`: the piece's ONE colour (the model widget's `color`, a board before Palette 0.67): the colour that
 * covers the most of the drawn top as the 3D preview draws it -- the drape's paint (the vectors' colours, a brick wall's
 * palette or height greys) where it covers, else the terrain material's own (TERRAIN_BASE_COLOUR).
 *
 * `boardFaceColours` (Palette 0.67, SPEC 4.9 per-face colours; Fred: "I need full color not just one"): ONE colour a
 * triangle of the merged piece, the colour the 3D preview draws there -- the drape's paint at the triangle's centre where
 * the drape is drawn on that part (BOARD_DRAPED_PARTS; the terrain: all of it, or its caps only, as _rebuildDrapeMesh
 * draws it) and opaque (the same sampler boardPieceColour reads, drapeTriangleRgb), else the part's own material colour
 * (times its vertex colours where the material uses them: a heat map, the walls' flat edge colours). At most
 * BOARD_FACE_COLOURS.max colours: the exact ones when they fit, else a median cut (boardPalette).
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
export function mergeBoardMesh(parts) { return runSteps(mergeBoardMeshSteps(parts)); }
/** mergeBoardMesh a slice at a time (a generator: it yields between its long loops; runSteps runs it at once). */
export function* mergeBoardMeshSteps(parts) {
  const geos = parts.map((p) => p.geometry ?? p).filter((g) => g?.attributes?.position?.array);
  let nv = 0, ni = 0;
  for (const g of geos) { const n = g.attributes.position.array.length / 3; nv += n; ni += g.index ? g.index.array.length : n - (n % 3); }
  if (!ni) return null;
  const positions = new Float32Array(nv * 3), indices = new Uint32Array(ni);
  let v = 0, t = 0;
  for (const g of geos) {
    yield;
    const P = g.attributes.position.array, n = P.length / 3;
    positions.set(P, v * 3);
    if (g.index) { const I = g.index.array; for (let k = 0; k < I.length; k++) indices[t++] = I[k] + v; }
    else for (let k = 0; k < n - (n % 3); k++) indices[t++] = k + v;
    v += n;
  }
  // the bounds of what is drawn (the trim leaves the terrain's cut-away corners in its position array)
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < indices.length; k++) {
    if (k % (3 * BOARD_FINE_STEP) === 0 && k) yield;
    const o = indices[k] * 3;
    for (let a = 0; a < 3; a++) { const c = positions[o + a]; if (c < min[a]) min[a] = c; if (c > max[a]) max[a] = c; }
  }
  const roll = max[0] - min[0] > max[1] - min[1];
  if (roll) {
    for (let o = 0; o < positions.length; o += 3) { const x = positions[o]; positions[o] = -positions[o + 1]; positions[o + 1] = x; }
    const [x0, y0] = min, [x1, y1] = max;
    min[0] = -y1; max[0] = -y0; min[1] = x0; max[1] = x1;
  }
  yield;
  const closed = yield* meshClosedSteps(positions, indices, min, max);
  return { positions, indices, roll, closed, triangles: indices.length / 3, min, max };
}

/**
 * The light level's triangles (esp32-lab 4da8f10, Palette 0.76 `lightMask`; Fred: "et si le grossier n'avait juste pas
 * de cadre", "et pas d'epaisseur non plus"): one flag a triangle of the merged piece, in mergeBoardMesh's order -- 1 for
 * the relief's top face, 0 for the rest (the frame's parts, the walls, the back), which comes with the full level.
 * The top face: the terrain part's (the first, boardMeshParts) triangles with an area on the drape's uv (a wall's corners
 * repeat the uv of the top corner above them: none) facing +z (the bottom cap is wound the other way). A refined part
 * (refineBoardPartsSteps) answers the same: its new corners are midpoints. A generator (runSteps runs it at once).
 */
export function* boardLightMaskSteps(parts) {
  const geos = parts.map((p) => p.geometry ?? p).filter((g) => g?.attributes?.position?.array);
  let nt = 0;
  for (const g of geos) { const n = g.attributes.position.array.length / 3; nt += (g.index ? g.index.array.length : n - (n % 3)) / 3; }
  const mask = new Uint8Array(nt), g = geos[0], U = g?.attributes.uv?.array;
  if (!U) return mask;
  const P = g.attributes.position.array, n = P.length / 3, I = g.index?.array ?? null, len = I ? I.length : n - (n % 3);
  for (let k = 0, t = 0; k < len; k += 3, t++) {
    if (t % BOARD_FINE_STEP === BOARD_FINE_STEP - 1) yield;
    const a = I ? I[k] : k, b = I ? I[k + 1] : k + 1, c = I ? I[k + 2] : k + 2;
    const uvArea = (U[b * 2] - U[a * 2]) * (U[c * 2 + 1] - U[a * 2 + 1]) - (U[c * 2] - U[a * 2]) * (U[b * 2 + 1] - U[a * 2 + 1]);
    const up = (P[b * 3] - P[a * 3]) * (P[c * 3 + 1] - P[a * 3 + 1]) - (P[b * 3 + 1] - P[a * 3 + 1]) * (P[c * 3] - P[a * 3]);
    if (uvArea !== 0 && up > 0) mask[t] = 1;
  }
  return mask;
}
/** boardLightMaskSteps at once. */
export function boardLightMask(parts) { return runSteps(boardLightMaskSteps(parts)); }

/** Closed and outward, as the board will hold it: corners welded on the client's grid (BOARD_MODEL_BOX), triangles that
 *  lose a corner to the weld left out (the client drops them too); every directed edge has its reverse, volume > 0. */
export function meshClosed(positions, indices, min, max) { return runSteps(meshClosedSteps(positions, indices, min, max)); }
/** A number -> number table for at most `n` keys (integers below 2^53), sized once: open addressing in typed arrays, so a
 *  piece's million edges never pause the page to grow it (a Set / Map rehashes all it holds at once). */
function keyTable(n) {
  let cap = 16; while (cap < n * 1.5) cap *= 2;
  const keys = new Float64Array(cap).fill(-1), vals = new Int32Array(cap), mask = cap - 1;
  const slot = (key) => {
    let h = Math.imul((key % 4294967296) ^ Math.imul(Math.floor(key / 4294967296), 0x9e3779b1), 0x85ebca77) & mask;
    while (keys[h] !== -1 && keys[h] !== key) h = (h + 1) & mask;
    return h;
  };
  let size = 0;
  return {
    get: (key) => { const h = slot(key); return keys[h] === key ? vals[h] : undefined; },
    set: (key, v) => { const h = slot(key); if (keys[h] !== key) { keys[h] = key; size++; } vals[h] = v; },
    get size() { return size; },
  };
}
/** meshClosed a slice at a time (yields every BOARD_FINE_STEP triangles). */
export function* meshClosedSteps(positions, indices, min, max) {
  const B = BOARD_MODEL_BOX;
  const sc = B.perUnit / Math.max((max[0] - min[0]) / B.wide, (max[1] - min[1]) / B.tall, 1e-9);
  const ctr = [0, 1, 2].map((a) => (min[a] + max[a]) / 2);
  const ids = keyTable(positions.length / 3), node = new Int32Array(positions.length / 3).fill(-1);
  const at = (i) => {
    if (node[i] >= 0) return node[i];
    const q = (a) => Math.round((positions[i * 3 + a] - ctr[a]) * sc) + 32768;
    const key = (q(0) * 65536 + q(1)) * 65536 + q(2);
    let n = ids.get(key);
    if (n === undefined) { n = ids.size; ids.set(key, n); }
    return (node[i] = n);
  };
  const tris = new Int32Array(indices.length - (indices.length % 3));
  let vol = 0, nt = 0;
  for (let k = 0; k + 2 < indices.length; k += 3) {
    if (k % (3 * BOARD_FINE_STEP) === 0 && k) yield;
    const a = at(indices[k]), b = at(indices[k + 1]), c = at(indices[k + 2]);
    if (a === b || b === c || a === c) continue;
    tris[nt++] = a; tris[nt++] = b; tris[nt++] = c;
    const A = indices[k] * 3, Bv = indices[k + 1] * 3, C = indices[k + 2] * 3;
    const ax = positions[A], ay = positions[A + 1], az = positions[A + 2];
    const bx = positions[Bv], by = positions[Bv + 1], bz = positions[Bv + 2];
    const cx = positions[C], cy = positions[C + 1], cz = positions[C + 2];
    vol += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  if (!nt) return false;
  // every directed edge, then each one's reverse
  const N = ids.size, edges = keyTable(nt);
  for (let k = 0; k < nt; k += 3) {
    if (k % (3 * BOARD_FINE_STEP) === 0 && k) yield;
    for (let e = 0; e < 3; e++) edges.set(tris[k + e] * N + tris[k + (e + 1) % 3], 1);
  }
  for (let k = 0; k < nt; k += 3) {
    if (k % (3 * BOARD_FINE_STEP) === 0) yield;
    for (let e = 0; e < 3; e++) if (edges.get(tris[k + (e + 1) % 3] * N + tris[k + e]) === undefined) return false;
  }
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
/** DECLARED: the key's tag when the piece carries per-face colours (Palette 0.67): the colours are part of the content
 *  the board keeps with the piece, so they go into its hash too, after the positions and indices. */
export const BOARD_MESH_KEY_COLOURED = 'c1';
/** The piece's content key: (positions Float32Array-like, indices[, faces {colors, faceColor}]) ->
 *  'b1.<corners>.<indices>.<16 hex>' (no colours: the 0.65 key, unchanged), or 'c1.<corners>.<indices>.<16 hex>' with the
 *  palette's colours and the per-triangle indices hashed after them. Pure. */
export function boardMeshKey(positions, indices, faces = null) {
  const P = positions instanceof Float32Array ? positions : Float32Array.from(positions);
  const words = new Uint32Array(P.buffer, P.byteOffset, P.length);
  const I = indices ?? [];
  let pal = null, fcw = null;
  if (faces?.colors && faces?.faceColor) {
    pal = Uint32Array.from(faces.colors, (c) => (typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16) || 0));
    fcw = new Uint32Array(Math.ceil(faces.faceColor.length / 4) + 1);
    new Uint8Array(fcw.buffer).set(faces.faceColor);
    fcw[fcw.length - 1] = faces.faceColor.length;
  }
  const hex = BOARD_MESH_KEY.seeds.map((seed) => {
    let h = murmurWords(I, murmurWords(words, seed ^ P.length) ^ I.length);
    if (pal) h = murmurWords(fcw, murmurWords(pal, h ^ pal.length) ^ fcw.length);
    return fmix(h ^ (P.length + I.length)).toString(16).padStart(8, '0');
  }).join('');
  return `${pal ? BOARD_MESH_KEY_COLOURED : BOARD_MESH_KEY.tag}.${P.length / 3}.${I.length}.${hex}`;
}

// ---- the piece's one colour (the model widget's `color`) ----
/** DECLARED: the drape covers a point where its alpha is at least `opaque` (of 255); colours within one `bucketBits`
 *  -bit step per channel count as one (a painted fill's antialiased edge, a brick set's near shades), the bucket's most
 *  common exact colour is the one sent. */
export const BOARD_PIECE_COLOUR = Object.freeze({ opaque: 128, bucketBits: 4 });
const hex6 = (n) => `#${(n >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
/**
 * THE drape sampler both colour rules read: the drape's pixel at the centre (on the drape, uv) of the triangle a, b, c
 * (corner numbers into `uvs`), rows as the GPU samples them (sampleRowForV), as 0xrrggbb where its alpha is at least
 * BOARD_PIECE_COLOUR.opaque, else -1 (the part's own colour shows there). `d`: { pixels (RGBA), width, height }.
 */
export function drapeTriangleRgb(d, uvs, a, b, c) {
  return drapeRgbAt(d, (uvs[a * 2] + uvs[b * 2] + uvs[c * 2]) / 3, (uvs[a * 2 + 1] + uvs[b * 2 + 1] + uvs[c * 2 + 1]) / 3);
}
/** The drape's pixel at (u, v) on the drape, as drapeTriangleRgb reads it (its one point sampler). */
export function drapeRgbAt(d, u, v) {
  const { pixels, width, height } = d;
  const col = Math.min(width - 1, Math.max(0, Math.round(u * (width - 1))));
  const row = Math.min(height - 1, Math.max(0, sampleRowForV(v, height, DRAPE_TEXTURE_FLIPY)));
  const o = (row * width + col) * 4;
  return pixels[o + 3] >= BOARD_PIECE_COLOUR.opaque ? (pixels[o] << 16) | (pixels[o + 1] << 8) | pixels[o + 2] : -1;
}
/** The triangle a, b, c's area on the drape (uv): 0 on a wall (its corners share the top's uvs). */
const uvArea = (uvs, a, b, c) => Math.abs((uvs[b * 2] - uvs[a * 2]) * (uvs[c * 2 + 1] - uvs[a * 2 + 1]) - (uvs[c * 2] - uvs[a * 2]) * (uvs[b * 2 + 1] - uvs[a * 2 + 1]));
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
  const d = { pixels, width, height };
  for (let k = 0; k + 2 < indices.length; k += 3) {
    const a = indices[k], b = indices[k + 1], c = indices[k + 2];
    const area = uvArea(uvs, a, b, c);
    if (!(area > 0)) continue;
    const painted = drapeTriangleRgb(d, uvs, a, b, c);
    const rgb = painted >= 0 ? painted : baseRgb;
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

// ---- per-face colours (Palette 0.67: link.model(id, mesh, {colors, faceColor})) ----
/** DECLARED: at most `max` colours a piece (SPEC 4.9: the board's palette holds 256, RGB565 each). */
export const BOARD_FACE_COLOURS = Object.freeze({ max: 256 });
/** DECLARED: the frame parts (frame-mesh.js names) the 3D preview draws the drape on (core/preview/index.js _applyFrame:
 *  the rim is the top surface's own trimmed strip, its overlay always on). The terrain's own mode is the preview's
 *  (all of it, or 'caps' -- its top and bottom, not its walls -- when 'Colour edges' is off on a solid board). */
export const BOARD_DRAPED_PARTS = Object.freeze({ 'frame-panel-rim': 'all' });

/** A material's colour as 0xrrggbb: a three.js Color (getHex; r128 has no colour management, so the hex as given), a
 *  number, a '#rrggbb' string, or { r, g, b } in 0..1. */
export function materialRgb(material) {
  const c = material?.color;
  if (c === undefined || c === null) return TERRAIN_BASE_COLOUR;
  if (typeof c === 'number') return c & 0xffffff;
  if (typeof c === 'string') return parseInt(c.replace('#', ''), 16) & 0xffffff;
  if (typeof c.getHex === 'function') return c.getHex() & 0xffffff;
  const ch = (x) => Math.max(0, Math.min(255, Math.round((x ?? 0) * 255)));
  return (ch(c.r) << 16) | (ch(c.g) << 8) | ch(c.b);
}

/**
 * One colour a triangle of the piece, in mergeBoardMesh's order (the parts in order, each part's triangles in its index
 * order): the drape's paint (drapeTriangleRgb) where the drape is drawn on that part (`drapeOf(part)` -> 'all' | 'caps' |
 * 'none'; 'caps': not on a triangle with no area on the drape, a wall) and opaque, else the part's material colour (times
 * its vertex colours, the corners' mean, where the material has vertexColors and the geometry a color attribute).
 * `drape`: { pixels, width, height } (no pixels: no drape). -> { colors: ['#rrggbb', ...] (<= BOARD_FACE_COLOURS.max),
 * faceColor: Uint8Array (one index a triangle), exact (every colour as drawn: no merging), distinct (exact colours
 * before the palette) }, or null with no triangle. Pure.
 */
export function boardFaceColours(parts, drape, drapeOf) { return runSteps(boardFaceColoursSteps(parts, drape, drapeOf)); }
/** boardFaceColours a slice at a time (yields every BOARD_FINE_STEP triangles). */
export function* boardFaceColoursSteps(parts, { pixels = null, width = 0, height = 0 } = {}, drapeOf = () => 'none') {
  const list = parts.map((p) => ({ part: p, g: p?.geometry ?? p })).filter((x) => x.g?.attributes?.position?.array);
  const hasDrape = !!pixels && width > 0 && height > 0, d = { pixels, width, height };
  let nt = 0;
  for (const { g } of list) { const n = g.attributes.position.array.length / 3; nt += (g.index ? g.index.array.length : n - (n % 3)) / 3; }
  if (!nt) return null;
  const rgbOf = new Uint32Array(nt), weight = new Map();
  let t = 0;
  for (const { part, g } of list) {
    const P = g.attributes.position.array, n = P.length / 3;
    const I = g.index ? g.index.array : null, len = I ? I.length : n - (n % 3);
    const uvs = g.attributes.uv?.array ?? null, mode = hasDrape && uvs ? drapeOf(part) : 'none';
    const mat = part?.material ?? null, base = materialRgb(mat);
    const vc = mat?.vertexColors && g.attributes.color?.array ? g.attributes.color.array : null;
    const br = (base >> 16) & 255, bg = (base >> 8) & 255, bb = base & 255;
    for (let k = 0; k + 2 < len; k += 3, t++) {
      if (t % BOARD_FINE_STEP === BOARD_FINE_STEP - 1) yield;
      const a = I ? I[k] : k, b = I ? I[k + 1] : k + 1, c = I ? I[k + 2] : k + 2;
      let rgb = -1;
      if (mode === 'all' || (mode === 'caps' && uvArea(uvs, a, b, c) > 0)) rgb = drapeTriangleRgb(d, uvs, a, b, c);
      if (rgb < 0) {
        if (vc) {
          const m = (o) => Math.max(0, Math.min(1, (vc[a * 3 + o] + vc[b * 3 + o] + vc[c * 3 + o]) / 3));
          rgb = (Math.round(br * m(0)) << 16) | (Math.round(bg * m(1)) << 8) | Math.round(bb * m(2));
        } else rgb = base;
      }
      rgbOf[t] = rgb;
      // its weight: the triangle's area (the piece as seen, not its triangle count: an adaptive mesh's big flat ones)
      const A = a * 3, B = b * 3, C = c * 3;
      const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[C] - P[A], vy = P[C + 1] - P[A + 1], vz = P[C + 2] - P[A + 2];
      const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      weight.set(rgb, (weight.get(rgb) ?? 0) + (area > 0 ? area : 0) + 1e-12);
    }
  }
  yield;
  const { colors, indexOf } = boardPalette(weight);
  const faceColor = new Uint8Array(nt);
  for (let k = 0; k < nt; k++) faceColor[k] = indexOf.get(rgbOf[k]);
  return { colors: colors.map(hex6), faceColor, exact: weight.size <= BOARD_FACE_COLOURS.max, distinct: weight.size };
}

/**
 * The palette for colours weighed by `weight` (Map 0xrrggbb -> area): every colour as it is when there are at most
 * BOARD_FACE_COLOURS.max (heaviest first, then by value); else a MEDIAN CUT over the colours merged where the board's
 * RGB565 cannot tell them apart (the heaviest standing for each) -- start with one box holding them all; split
 * the box whose widest channel's range times its weight is largest (splittable: two colours or more) along that channel
 * at its weighted median, until there are `max` boxes; each box's colour is its heaviest exact colour (a painted fill's
 * own colour, never a blend of it with its antialiased edge). Deterministic: ties broken by the colour's value.
 * -> { colors: [0xrrggbb], indexOf: Map(0xrrggbb -> palette index) }. Pure.
 */
export function boardPalette(weight, max = BOARD_FACE_COLOURS.max) {
  const all = [...weight.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0]);
  const indexOf = new Map();
  if (all.length <= max) { all.forEach(([rgb], i) => indexOf.set(rgb, i)); return { colors: all.map(([rgb]) => rgb), indexOf }; }
  // first the colours the board cannot tell apart (its RGB565) as one, the heaviest standing for them: nothing the board
  // could show is lost, and the cut has at most 65 536 to sort
  const groups = new Map();
  for (const [rgb, cw] of all) {
    const k = ((rgb >> 19) & 31) << 11 | ((rgb >> 10) & 63) << 5 | ((rgb >> 3) & 31);
    const g = groups.get(k);
    if (g) { g[1] += cw; g[2].push(rgb); } else groups.set(k, [rgb, cw, [rgb]]);
  }
  const ch = (rgb, k) => (rgb >> (16 - 8 * k)) & 255;
  const boxOf = (cols) => {
    let w = 0; const lo = [255, 255, 255], hi = [0, 0, 0];
    for (const [rgb, cw] of cols) { w += cw; for (let k = 0; k < 3; k++) { const v = ch(rgb, k); if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } }
    const ranges = [0, 1, 2].map((k) => hi[k] - lo[k]), axis = ranges.indexOf(Math.max(...ranges));
    return { cols, w, axis, score: cols.length > 1 ? ranges[axis] * w : -1 };
  };
  const boxes = [boxOf([...groups.values()])];
  while (boxes.length < max) {
    let at = -1;
    for (let i = 0; i < boxes.length; i++) if (boxes[i].score > 0 && (at < 0 || boxes[i].score > boxes[at].score)) at = i;
    if (at < 0) break;
    const { cols, w, axis } = boxes[at];
    const sorted = cols.slice().sort((x, y) => ch(x[0], axis) - ch(y[0], axis) || x[0] - y[0]);
    let acc = 0, cut = sorted.length - 1; // both halves keep a colour
    for (let i = 0; i < sorted.length - 1; i++) { acc += sorted[i][1]; if (acc >= w / 2) { cut = i + 1; break; } }
    boxes.splice(at, 1, boxOf(sorted.slice(0, cut)), boxOf(sorted.slice(cut)));
  }
  const colors = boxes.map((b) => b.cols.reduce((best, c) => (c[1] > best[1] || (c[1] === best[1] && c[0] < best[0]) ? c : best))[0]);
  boxes.forEach((b, i) => { for (const g of b.cols) for (const rgb of g[2]) indexOf.set(rgb, i); });
  return { colors, indexOf };
}

// ---- the fine level's input (Palette 0.72, esp32-lab 9e6d0b4: three levels, SPEC 4.9) ----
/**
 * DECLARED (esp32-lab 76df515, Palette 0.72-0.73, SPEC 4.9): to a 0.72+ board the client's model() sends light (5 000
 * triangles), full (100 000) and FINE (150 000, drawn when the piece is still), and on 0.73 it keeps the input and, when
 * the piece comes to rest zoomed in (1.5 or more), sends the part seen as level ZOOM (at most 60 000) -- "give model()
 * the finest mesh there is (4 times the full level)"; Fred: "3 et 4x pour quand on zoom". The client only DECIMATES: a
 * finer level exists only for an input finer than the full level. The heights exist at the preview's grid only
 * (core/engine/rebuild.js builds them, the stamp masks and the sculpt deltas at that grid; the one other grid, the Export
 * resolution, swaps the app's whole state and rebuilds it twice under the loading card), so the piece's GEOMETRY has
 * nothing finer to give. Its COLOURS do: the drape canvas is 8 times the grid (main/app-init.js refreshDrape) and one
 * colour a triangle shows a painted edge in steps of the grid. So the board's input refines the draped triangles a colour
 * edge crosses (refineBoardParts), nothing else: `triangles`, at most 4 times the full level (the SPEC's "4 times");
 * `levels`, at most this many halvings of a triangle, 3 = the drape's own 8 times (finer, there is nothing left to see).
 * (Zoomed in, esp32-lab 5968f83's o.zoomMesh asks for the view alone: there the terrain's own heights between the grid's
 * points are sampled too, board-zoom.js; the whole piece stays this one.)
 */
export const BOARD_FINE = Object.freeze({ triangles: 400000, levels: 3 });
/** How many triangles a refining loop works through between two yields (refineBoardPartsSteps). */
export const BOARD_FINE_STEP = 8192;

/** Runs a steps generator (refineBoardPartsSteps, boardMeshSteps) to its end at once: its value. */
export function runSteps(gen) { let r = gen.next(); while (!r.done) r = gen.next(); return r.value; }
/** Runs a steps generator in the background: at most `sliceMs` of work, then a timer (`setTimeout`) lets the page draw
 *  and answer, until its end. -> a Promise of its value; null when `alive()` turns false between slices or it throws. */
export function runStepsSliced(gen, { sliceMs = 8, setTimeout: later = (f) => globalThis.setTimeout(f, 0), now = () => globalThis.performance?.now?.() ?? Date.now(), alive = () => true } = {}) {
  return new Promise((resolve) => {
    const slice = () => {
      if (!alive()) { resolve(null); return; }
      const t0 = now();
      let r;
      try { do r = gen.next(); while (!r.done && now() - t0 < sliceMs); } catch (e) { console.warn('[board] steps failed', e); resolve(null); return; }
      if (r.done) resolve(r.value ?? null); else later(slice, 0);
    };
    slice();
  });
}

/**
 * The piece's parts with each DRAPED part (`drapeOf(part)` 'all' or 'caps', as boardFaceColours reads it) refined where
 * the drape's colour changes inside a triangle: a triangle whose three corner quarters' centres ((4A + B + C) / 6, on the
 * drape) do not all show its centre's colour (drapeRgbAt, the face colours' own sampler; 'caps': only triangles with an
 * area on the drape) has its edges halved -- an edge only where the triangle on its other side is in the same part (its
 * reverse edge), so the split never opens a crack or a T-junction against another part -- and every triangle on a halved
 * edge is split along it (1, 2 or 3 halved edges: 2, 3 or 4 triangles, the winding kept). Up to `levels` rounds, the
 * triangles facing the viewer first (projected area toward +z: the top, then the walls, then the bottom), the bigger
 * first, while the whole piece stays within `triangles`. New corners are their edge's midpoint (position, uv, vertex
 * colour): the surface is the same surface, only its colours get finer. A part left as it was is returned as it was; a
 * refined one as { name, material, geometry: { attributes: { position, uv, color? }, index }, source: the drawn part }.
 * No drape: the parts as they are. A generator: it yields every BOARD_FINE_STEP triangles (runSteps runs it at once).
 */
export function* refineBoardPartsSteps(parts, { pixels = null, width = 0, height = 0 } = {}, drapeOf = () => 'none', { triangles = BOARD_FINE.triangles, levels = BOARD_FINE.levels } = {}) {
  const geoOf = (p) => p?.geometry ?? p;
  let total = 0;
  for (const p of parts) { const g = geoOf(p), n = g.attributes.position.array.length / 3; total += (g.index ? g.index.array.length : n - (n % 3)) / 3; }
  let room = triangles - total;
  if (!(pixels && width > 0 && height > 0) || room < 2) return parts.slice();
  const d = { pixels, width, height }, out = [];
  for (const p of parts) {
    const g = geoOf(p), mode = g.attributes.uv?.array ? drapeOf(p) : 'none';
    if ((mode !== 'all' && mode !== 'caps') || room < 2) { out.push(p); continue; }
    const r = yield* refinePartSteps(g, d, mode, room, levels);
    if (!r) { out.push(p); continue; }
    room -= r.added;
    out.push({ name: p.name, material: p.material, geometry: r.geometry, source: p });
  }
  return out;
}
/** refineBoardPartsSteps at once. */
export function refineBoardParts(parts, drape, drapeOf, opts) { return runSteps(refineBoardPartsSteps(parts, drape, drapeOf, opts)); }

/** One part refined (refineBoardPartsSteps): { geometry, added } or null when nothing was split. */
function* refinePartSteps(g, d, mode, room, levels) {
  const P0 = g.attributes.position.array, U0 = g.attributes.uv.array, C0 = g.attributes.color?.array ?? null;
  const n0 = P0.length / 3;
  const capV = n0 + Math.floor(room / 2) + 1; // each halved edge: one corner, two triangles
  const pos = new Float32Array(capV * 3), uv = new Float32Array(capV * 2), col = C0 ? new Float32Array(capV * 3) : null;
  pos.set(P0); uv.set(U0.subarray ? U0.subarray(0, n0 * 2) : U0.slice(0, n0 * 2)); if (col) col.set(C0.subarray ? C0.subarray(0, n0 * 3) : C0.slice(0, n0 * 3));
  let idx = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: n0 - (n0 % 3) }, (_, i) => i);
  let nv = n0, added = 0;
  for (let level = 0; level < levels && room - added >= 2; level++) {
    const nt = idx.length / 3;
    // 1. the triangles a colour edge crosses
    const cand = [];
    for (let t = 0; t < nt; t++) {
      if (t % BOARD_FINE_STEP === BOARD_FINE_STEP - 1) yield;
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      if (a === b || b === c || a === c) continue;
      const ua = uv[a * 2], va = uv[a * 2 + 1], ub = uv[b * 2], vb = uv[b * 2 + 1], uc = uv[c * 2], vc = uv[c * 2 + 1];
      if (mode === 'caps' && !(Math.abs((ub - ua) * (vc - va) - (uc - ua) * (vb - va)) > 0)) continue;
      const c0 = drapeRgbAt(d, (ua + ub + uc) / 3, (va + vb + vc) / 3);
      if (drapeRgbAt(d, (4 * ua + ub + uc) / 6, (4 * va + vb + vc) / 6) !== c0 || drapeRgbAt(d, (ua + 4 * ub + uc) / 6, (va + 4 * vb + vc) / 6) !== c0
        || drapeRgbAt(d, (ua + ub + 4 * uc) / 6, (va + vb + 4 * vc) / 6) !== c0) cand.push(t);
    }
    if (!cand.length) break;
    const pri = new Float64Array(nt);
    for (const t of cand) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      pri[t] = (pos[b] - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[b + 1] - pos[a + 1]) * (pos[c] - pos[a]);
    }
    yield;
    cand.sort((s, t) => pri[t] - pri[s] || s - t);
    yield;
    // 2. each corner's triangles (counting sort): the triangle holding a directed edge p -> q
    const start = new Int32Array(nv + 1);
    for (let k = 0; k < idx.length; k++) start[idx[k] + 1]++;
    yield;
    for (let v = 0; v < nv; v++) start[v + 1] += start[v];
    const fill = start.slice(0, nv), tv = new Int32Array(idx.length);
    yield;
    for (let k = 0; k < idx.length; k++) tv[fill[idx[k]]++] = (k / 3) | 0;
    const triWith = (p, q) => {
      for (let s = start[p]; s < start[p + 1]; s++) {
        const t = tv[s], a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
        if ((a === p && b === q) || (b === p && c === q) || (c === p && a === q)) return t;
      }
      return -1;
    };
    yield;
    // 3. the edges to halve, the most wanted triangles first, while the piece stays within its triangles
    const mid = new Map(), split = new Uint8Array(nt);
    let full = false, seen = 0;
    for (const t of cand) {
      if (++seen % BOARD_FINE_STEP === 0) yield;
      const tri = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]], need = [];
      for (let e = 0; e < 3; e++) {
        const p = tri[e], q = tri[(e + 1) % 3], key = Math.min(p, q) * capV + Math.max(p, q);
        if (mid.has(key) || need.some((x) => x.key === key)) continue;
        const o = triWith(q, p);
        if (o >= 0) need.push({ p, q, key, o });
      }
      if (added + 2 * need.length > room) { full = true; break; }
      for (const { p, q, key, o } of need) {
        for (let k = 0; k < 3; k++) pos[nv * 3 + k] = (pos[p * 3 + k] + pos[q * 3 + k]) / 2;
        for (let k = 0; k < 2; k++) uv[nv * 2 + k] = (uv[p * 2 + k] + uv[q * 2 + k]) / 2;
        if (col) for (let k = 0; k < 3; k++) col[nv * 3 + k] = (col[p * 3 + k] + col[q * 3 + k]) / 2;
        mid.set(key, nv++);
        split[t] = 1; split[o] = 1;
        added += 2;
      }
    }
    if (!mid.size) break;
    yield;
    // 4. every triangle on a halved edge split along it
    const m = (p, q) => mid.get(Math.min(p, q) * capV + Math.max(p, q)) ?? -1;
    let len = 0;
    for (let t = 0; t < nt; t++) {
      if (t % BOARD_FINE_STEP === BOARD_FINE_STEP - 1) yield;
      if (!split[t]) { len += 3; continue; }
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      len += 3 * (1 + (m(a, b) >= 0) + (m(b, c) >= 0) + (m(c, a) >= 0));
    }
    const next = new Uint32Array(len);
    let w = 0;
    const tri = (x, y, z) => { next[w++] = x; next[w++] = y; next[w++] = z; };
    for (let t = 0; t < nt; t++) {
      if (t % BOARD_FINE_STEP === BOARD_FINE_STEP - 1) yield;
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      if (!split[t]) { tri(a, b, c); continue; }
      const m0 = m(a, b), m1 = m(b, c), m2 = m(c, a), k = (m0 >= 0) + (m1 >= 0) + (m2 >= 0);
      if (k === 3) { tri(a, m0, m2); tri(m0, b, m1); tri(m2, m1, c); tri(m0, m1, m2); }
      else if (k === 2) {
        // the two halved edges as x-y (mx) and y-z (my): (mx, y, my), (x, mx, my), (x, my, z)
        const [x, y, z, mx, my] = m2 < 0 ? [a, b, c, m0, m1] : m0 < 0 ? [b, c, a, m1, m2] : [c, a, b, m2, m0];
        tri(mx, y, my); tri(x, mx, my); tri(x, my, z);
      } else if (k === 1) {
        // the halved edge as x-y (mx): (x, mx, z), (mx, y, z)
        const [x, y, z, mx] = m0 >= 0 ? [a, b, c, m0] : m1 >= 0 ? [b, c, a, m1] : [c, a, b, m2];
        tri(x, mx, z); tri(mx, y, z);
      } else tri(a, b, c);
    }
    idx = next;
    if (full) break;
  }
  if (nv === n0) return null;
  const attributes = { position: { array: pos.slice(0, nv * 3), itemSize: 3 }, uv: { array: uv.slice(0, nv * 2), itemSize: 2 } };
  if (col) attributes.color = { array: col.slice(0, nv * 3), itemSize: 3 };
  return { geometry: { attributes, index: { array: idx } }, added: idx.length / 3 - (g.index ? g.index.array.length / 3 : Math.floor(n0 / 3)) };
}
