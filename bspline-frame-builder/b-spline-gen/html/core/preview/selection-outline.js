/**
 * preview/selection-outline.js -- the SELECTION OUTLINE on the 3D surface (owner 2026-12-27, "A: blue outline"; the 2D
 * half is main/selection-outline.js). Display only: an overlay mesh of its own, never part of the terrain, never saved,
 * exported or sent.
 *
 * How it stays cheap (the mock drew it on the CPU: 117-441 ms a selection):
 *   once per selection change   the footprint grid (nx x nz, 1 = covered) -> a SIGNED DISTANCE field in inches (two exact
 *                               Euclidean distance transforms, Felzenszwalb; a few ms on the phone grid), stored as one
 *                               byte per point in a small DataTexture; the overlay's index = only the top-cap triangles
 *                               near the edge (the band), so the GPU shades a thin strip, not the whole board
 *   per frame                   one texture read per band fragment: the ring and its glow are measured in SCREEN pixels
 *                               from the field's own screen derivative (2 px at any zoom, in both views' look)
 * The field's zero lies midway between a covered and an uncovered point (where the carve's own edge is); the ring sits
 * just INSIDE it (a whole-board footprint's edge is the panel edge: an outside ring would be off the surface). The board
 * rectangle's edge is exact (worked out in the shader); the panel's trim loop is applied to the grid (trimInside).
 */

/** The look: ring width and glow in screen px; `rangeCells`: how far (grid cells) the field reads before it saturates. */
export const OUTLINE_3D = Object.freeze({ ringPx: 2, glowPx: 4, glowAlpha: 0.75, rangeCells: 6, renderOrder: 10 });

const INF = 1e20;
/** 1-D squared distance transform (Felzenszwalb & Huttenlocher) of f (length n, spacing s) into d; scratch v, z. */
function dt1(f, n, s, d, v, z) {
  let k = -1; // the lower envelope's last parabola (points with f = INF never join it)
  for (let q = 0; q < n; q++) {
    if (f[q] >= INF) continue;
    const xq = q * s, fq = f[q] + xq * xq;
    if (k < 0) { k = 0; v[0] = q; z[0] = -INF; z[1] = INF; continue; }
    let x;
    for (;;) {
      const p = v[k], xp = p * s;
      x = (fq - (f[p] + xp * xp)) / (2 * (xq - xp));
      if (x <= z[k]) { k--; continue; } // z[0] = -INF: stops at 0
      break;
    }
    k++; v[k] = q; z[k] = x; z[k + 1] = INF;
  }
  if (k < 0) { for (let q = 0; q < n; q++) d[q] = INF; return; }
  k = 0;
  for (let q = 0; q < n; q++) {
    const xq = q * s;
    while (z[k + 1] < xq) k++;
    const t = xq - v[k] * s;
    d[q] = t * t + f[v[k]];
  }
}
/** Squared Euclidean distance (inches^2) from every grid point to the nearest point where feature[k] is set. */
function edt2(feature, nx, nz, dx, dy) {
  const n = nx * nz, g = new Float64Array(n), m = Math.max(nx, nz);
  const f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  for (let k = 0; k < n; k++) g[k] = feature[k] ? 0 : INF;
  for (let i = 0; i < nx; i++) { // columns (spacing dy)
    for (let j = 0; j < nz; j++) f[j] = g[j * nx + i];
    dt1(f, nz, dy, d, v, z);
    for (let j = 0; j < nz; j++) g[j * nx + i] = d[j];
  }
  for (let j = 0; j < nz; j++) { // rows (spacing dx)
    const o = j * nx;
    for (let i = 0; i < nx; i++) f[i] = g[o + i];
    dt1(f, nx, dx, d, v, z);
    for (let i = 0; i < nx; i++) g[o + i] = d[i];
  }
  return g;
}

/**
 * The footprint `mask` (nx x nz, row j = y -H/2 + j*dy) as a signed distance field, one byte per point: 128 = the edge,
 * below = inside, above = outside, +-127 = +-rangeIn inches. Points past the grid count as covered (the board edge is
 * the shader's own, exact). Returns { bytes, rangeIn, any } (`any`: the mask covers at least one point).
 */
export function outlineField(mask, nx, nz, dx, dy, rangeIn = OUTLINE_3D.rangeCells * Math.max(dx, dy)) {
  const n = nx * nz, bytes = new Uint8Array(n);
  let any = false, none = true;
  for (let k = 0; k < n; k++) { if (mask[k]) any = true; else none = false; }
  if (!any) { bytes.fill(255); return { bytes, rangeIn, any }; }
  const half = 0.5 * Math.min(dx, dy);
  const out = new Uint8Array(n);
  for (let k = 0; k < n; k++) out[k] = mask[k] ? 0 : 1;
  const toOut = none ? null : edt2(out, nx, nz, dx, dy); // inside points: how far the nearest uncovered one is
  const toIn = edt2(mask, nx, nz, dx, dy);              // outside points: how far the nearest covered one is
  const sc = 127 / rangeIn;
  for (let k = 0; k < n; k++) {
    const sd = mask[k] ? -((toOut ? Math.sqrt(toOut[k]) : INF) - half) : Math.sqrt(toIn[k]) - half;
    bytes[k] = Math.max(0, Math.min(255, Math.round(128 + sd * sc)));
  }
  return { bytes, rangeIn, any };
}

/** `mask` closed by `r` inches (dilate, then erode -- both through the distance transform): gaps narrower than 2r fill
 *  (a brick region's mortar joints: the region outlines as ONE shape). A new array. */
export function closeMask(mask, nx, nz, dx, dy, r) {
  if (!(r > 0)) return mask;
  const n = nx * nz, r2 = r * r, toIn = edt2(mask, nx, nz, dx, dy), grown = new Uint8Array(n);
  let any = false;
  for (let k = 0; k < n; k++) if (toIn[k] <= r2) grown[k] = 1; else any = true;
  if (!any) return grown;
  const out = new Uint8Array(n);
  for (let k = 0; k < n; k++) out[k] = grown[k] ? 0 : 1;
  const toOut = edt2(out, nx, nz, dx, dy), closed = new Uint8Array(n);
  for (let k = 0; k < n; k++) closed[k] = mask[k] || (grown[k] && toOut[k] > r2) ? 1 : 0; // never loses a covered point
  return closed;
}

/** Which grid points lie inside the panel's trim loop `poly` (world inches, centred, +y up; even-odd), as 1 / 0. Null
 *  poly = all inside. A scanline fill: one pass over the loop's edges per row. */
export function trimInside(poly, nx, nz, W, H) {
  const m = new Uint8Array(nx * nz);
  if (!poly || poly.length < 3) return m.fill(1);
  const dx = W / (nx - 1), dy = H / (nz - 1), xs = [];
  for (let j = 0; j < nz; j++) {
    const y = -H / 2 + j * dy;
    xs.length = 0;
    for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
      const p = poly[a], q = poly[b];
      if ((p.y > y) !== (q.y > y)) xs.push(p.x + ((y - p.y) * (q.x - p.x)) / (q.y - p.y));
    }
    xs.sort((u, v) => u - v);
    for (let t = 0; t + 1 < xs.length; t += 2) {
      const i0 = Math.max(0, Math.ceil((xs[t] + W / 2) / dx)), i1 = Math.min(nx - 1, Math.floor((xs[t + 1] + W / 2) / dx));
      for (let i = i0; i <= i1; i++) m[j * nx + i] = 1;
    }
  }
  return m;
}

/** The top-cap triangles of `index` (vertex ids < nx*nz: the top grid points) the edge can cross -- a corner near it (its
 *  field byte short of saturated), corners on both sides, or a triangle wider than the field reads (the adaptive mesh's
 *  big flat ones) -- as a new index array: the only ones the overlay draws. */
export function bandIndex(index, bytes, nx, nz, wideCells = OUTLINE_3D.rangeCells) {
  const out = [], count = nx * nz;
  const near = (k) => bytes[k] > 0 && bytes[k] < 255;
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    if (a >= count || b >= count || c >= count) continue;
    if (near(a) || near(b) || near(c) || (bytes[a] < 128) !== (bytes[b] < 128) || (bytes[a] < 128) !== (bytes[c] < 128)) { out.push(a, b, c); continue; }
    const ia = a % nx, ib = b % nx, ic = c % nx, ja = (a - ia) / nx, jb = (b - ib) / nx, jc = (c - ic) / nx;
    const i0 = Math.min(ia, ib, ic), i1 = Math.max(ia, ib, ic), j0 = Math.min(ja, jb, jc), j1 = Math.max(ja, jb, jc);
    // covered up to the board's edge: the shader's exact edge ring runs there
    const atEdge = bytes[a] < 128 && (i0 < wideCells || i1 > nx - 1 - wideCells || j0 < wideCells || j1 > nz - 1 - wideCells);
    if (atEdge || i1 - i0 > wideCells || j1 - j0 > wideCells) out.push(a, b, c);
  }
  return out;
}

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG = `
uniform sampler2D uField;
uniform vec2 uN;        // grid points (nx, nz)
uniform vec2 uBoard;    // board W, H (inches)
uniform float uRange;   // inches at byte 0 / 255
uniform vec3 uColour;
uniform float uRingPx;
uniform float uGlowPx;
uniform float uGlowAlpha;
varying vec2 vUv;
void main() {
  vec2 tc = (vUv * (uN - 1.0) + 0.5) / uN;           // grid point (i, j) at its texel's centre
  float d = (texture2D(uField, tc).r * 255.0 - 128.0) / 127.0 * uRange; // signed inches, + outside
  vec2 p = (vUv - 0.5) * uBoard;
  d = max(d, max(abs(p.x) - 0.5 * uBoard.x, abs(p.y) - 0.5 * uBoard.y)); // the board edge, exact
  float ipp = length(vec2(dFdx(d), dFdy(d)));         // inches per screen px along the field's slope
  if (ipp <= 0.0) discard;
  float s = d / ipp;                                   // signed screen px from the edge
  float ring = clamp(s + uRingPx + 0.5, 0.0, 1.0) * clamp(0.5 - s, 0.0, 1.0);
  float off = s > 0.0 ? s : max(0.0, -uRingPx - s);    // px from the ring
  float glow = uGlowAlpha * (1.0 - smoothstep(0.0, uGlowPx, off)) * 0.6;
  float a = ring + (1.0 - ring) * glow;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColour, a);
}`;

/** The overlay material (one per outline; both meshes share it). */
export function outlineMaterial(THREE, texture, o) {
  const c = new THREE.Color(o.colour || '#0066cc');
  return new THREE.ShaderMaterial({
    uniforms: {
      uField: { value: texture }, uN: { value: new THREE.Vector2(o.nx, o.nz) }, uBoard: { value: new THREE.Vector2(o.W, o.H) },
      uRange: { value: o.rangeIn }, uColour: { value: new THREE.Vector3(c.r, c.g, c.b) },
      uRingPx: { value: o.ringPx ?? OUTLINE_3D.ringPx }, uGlowPx: { value: o.glowPx ?? OUTLINE_3D.glowPx }, uGlowAlpha: { value: o.glowAlpha ?? OUTLINE_3D.glowAlpha },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    side: THREE.DoubleSide, extensions: { derivatives: true },
  });
}
/** The field as a texture (RGBA bytes: WebGL1 has no one-channel byte format), filtered between points. */
export function outlineTexture(THREE, bytes, nx, nz) {
  const rgba = new Uint8Array(nx * nz * 4);
  for (let k = 0; k < nx * nz; k++) rgba[k * 4] = rgba[k * 4 + 1] = rgba[k * 4 + 2] = rgba[k * 4 + 3] = bytes[k];
  const t = new THREE.DataTexture(rgba, nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.flipY = false;
  t.needsUpdate = true;
  return t;
}
/** A wrapper geometry over a base geometry's position / uv (shared, never copied) with an index of its own. */
export function bandGeometry(THREE, base, index) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'uv']) if (base.attributes[name]) g.setAttribute(name, base.attributes[name]);
  g.setIndex(index);
  return g;
}
/** Free a wrapper's OWN buffers only: the shared attributes are detached first (a dispose would free them on the GPU,
 *  breaking the terrain mesh that owns them). */
export function disposeBandGeometry(g) {
  if (!g) return;
  for (const name of ['position', 'uv']) if (g.attributes[name]) g.deleteAttribute(name);
  g.dispose();
}
