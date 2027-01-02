/**
 * core/plot/trace-tip.js -- a traced picture made for the LINE WIDTH that will draw it (Fred 2027-01-02, on 2 mm tips: more pens
 * should add tones, not detail the tip cannot draw). Pure: pixel grids in, pixel grids out. Every pixel carries a LABEL (which
 * colour); for a line `tip` px wide:
 *   1. a patch too thin to draw (under TIP.thin of the width) is given to the colours beside it;
 *   2. each colour's shapes are pulled in by most of half the width (TIP.inset), so the line drawn along their edge ends where the
 *      colour ends instead of covering its neighbour. A patch too thin for that keeps its middle, and is drawn a little wide.
 * All by exact distances (distanceTo: two passes, the same time whatever the number of colours).
 */
export const TIP = Object.freeze({ thin: 0.5, whole: 1, inset: 0.75, minPx: 1 }); // thin: of the width (whole: when a thinner pen of the same colour can take the patch); inset: of HALF the width (the rest overlaps, no bare seam); under minPx px wide: nothing to do

const FAR = 1e12;
function pass(f, n, d, v, z) { // Felzenszwalb & Huttenlocher's lower envelope of parabolas, one row
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k]));
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * (q - v[k])); }
    v[++k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; d[q] = (q - v[j]) ** 2 + f[v[j]]; }
}
/** For each pixel of a w x h grid, the SQUARED distance (px) to the nearest one where on(i) is true (huge when there is none). */
export function distanceTo(on, w, h) {
  const g = new Float64Array(w * h), n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let i = 0; i < g.length; i++) g[i] = on(i) ? 0 : FAR;
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; pass(f, h, d, v, z); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) f[x] = g[o + x]; pass(f, w, d, v, z); for (let x = 0; x < w; x++) g[o + x] = d[x]; }
  return g;
}
/** Each pixel's squared distance to the nearest pixel along its own patch's edge (the picture's border is an edge too). */
function toEdge(labels, w, h) {
  return distanceTo((i) => {
    const x = i % w, y = (i - x) / w, l = labels[i];
    return x === 0 || y === 0 || x === w - 1 || y === h - 1 || labels[i - 1] !== l || labels[i + 1] !== l || labels[i - w] !== l || labels[i + w] !== l;
  }, w, h);
}
const reach = (px) => Math.max(0, px - 0.5) ** 2; // an edge pixel's centre sits half a pixel inside the edge

/** A label's line width: `tip` is one width, or one per label (pens of different widths; 0 = a label no line draws). */
const widthOf = (tip) => (Array.isArray(tip) ? (l) => tip[l] || 0 : () => tip);
const widest = (tip) => (Array.isArray(tip) ? Math.max(...tip) : tip);

/** `labels` with every patch too thin for its line (`tip` px, or a list of them by label) given to the nearest colour that stays. The same array when nothing is.
 *  `shared`: a Set of the labels a thinner pen of the same colour draws too: they keep only patches their own line fits in (TIP.whole). */
export function dropThin(labels, w, h, tip, shared = new Set()) {
  if (!(widest(tip) >= TIP.minPx)) return labels;
  const of = widthOf(tip), edge = toEdge(labels, w, h), keep = new Uint8Array(labels.length);
  for (const t of new Set(Array.isArray(tip) ? tip : [tip])) for (const both of shared.size ? [false, true] : [false]) { // each width on its own
    const a = (t * (both ? TIP.whole : TIP.thin)) / 2, mine = (i) => of(labels[i]) === t && shared.has(labels[i]) === both;
    const core = distanceTo((i) => mine(i) && edge[i] >= reach(a), w, h);
    for (let i = 0; i < keep.length; i++) if (mine(i) && core[i] <= (a + 0.5) ** 2) keep[i] = 1;
  }
  return grown(labels, w, h, (i) => keep[i]);
}
/** `labels` with every patch a `tip` px line has room in made `none`: what is left is only what is too fine for that line. */
export function onlyFine(labels, w, h, tip, none) {
  const edge = toEdge(labels, w, h), core = distanceTo((i) => labels[i] !== none && edge[i] >= reach(tip / 2), w, h);
  return labels.map((l, i) => (core[i] <= (tip / 2 + 1) ** 2 ? none : l));
}
/** `labels` with every pixel where keep(i) is false given to the nearest patch that is kept (all of them when none is). */
function grown(labels, w, h, keep) {
  const out = labels.slice(), queue = new Int32Array(labels.length), seen = new Uint8Array(labels.length);
  let end = 0;
  for (let i = 0; i < out.length; i++) if (keep(i)) { seen[i] = 1; queue[end++] = i; }
  if (!end) return labels;
  for (let q = 0; q < end; q++) { // outwards from what stays, a pixel at a time
    const i = queue[q], x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < out.length && !seen[j]) { seen[j] = 1; out[j] = out[i]; queue[end++] = j; }
  }
  return out;
}
/** `labels` with every patch under `min` px2 given to the colours around it (a speck leaves no bare spot). */
export function dropSmall(labels, w, h, min) {
  if (!(min > 1)) return labels;
  const patch = new Int32Array(labels.length).fill(-1), sizes = [], queue = new Int32Array(labels.length);
  for (let s = 0; s < labels.length; s++) {
    if (patch[s] >= 0) continue;
    let end = 0;
    patch[s] = sizes.length; queue[end++] = s;
    for (let q = 0; q < end; q++) {
      const i = queue[q], x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < labels.length && patch[j] < 0 && labels[j] === labels[s]) { patch[j] = patch[s]; queue[end++] = j; }
    }
    sizes.push(end);
  }
  return grown(labels, w, h, (i) => sizes[patch[i]] >= min);
}
/** Where the line runs: `labels` with each patch pulled in for a `tip` px line, `none` everywhere else. */
export function pullIn(labels, w, h, tip, none) {
  if (!(widest(tip) >= TIP.minPx)) return labels;
  const mm = widthOf(tip), e = (l) => (mm(l) / 2) * TIP.inset, a = (l) => (mm(l) * TIP.thin) / 2, edge = toEdge(labels, w, h);
  const inner = distanceTo((i) => edge[i] >= reach(e(labels[i])), w, h), out = labels.slice();
  for (let i = 0; i < out.length; i++) { const l = labels[i]; if (edge[i] < reach(e(l)) && !(edge[i] >= reach(a(l)) && inner[i] > (e(l) + 0.5) ** 2)) out[i] = none; }
  return out;
}
/** Picture `im` averaged over squares `n` px wide (what a wide line can show of it), for picking its colours. */
export function coarse(im, n) {
  if (!(n >= 2)) return im;
  const w = Math.max(1, Math.floor(im.width / n)), h = Math.max(1, Math.floor(im.height / n)), data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) { const o = ((y * n + v) * im.width + x * n + u) * 4; r += im.data[o]; g += im.data[o + 1]; b += im.data[o + 2]; }
    data.set([r / (n * n), g / (n * n), b / (n * n), 255], (y * w + x) * 4);
  }
  return { width: w, height: h, data };
}
