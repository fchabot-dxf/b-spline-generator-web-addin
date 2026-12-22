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
  const { pixels, width, height } = d;
  const u = (uvs[a * 2] + uvs[b * 2] + uvs[c * 2]) / 3, v = (uvs[a * 2 + 1] + uvs[b * 2 + 1] + uvs[c * 2 + 1]) / 3;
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
export function boardFaceColours(parts, { pixels = null, width = 0, height = 0 } = {}, drapeOf = () => 'none') {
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
