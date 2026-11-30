// Stamp supersample measurement harness: synthetic shapes rasterised with area-coverage AA (like Skia), run through
// the OLD 1x pipeline and the candidate pipelines, compared against the analytic profiles.
// Usage: OLD_SDF=<main dee87ce9's core/stamp/sdf.js saved as a .mjs> node harness.mjs [variant filter]   (env SUB, BLUR)
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../bspline-frame-builder/b-spline-gen/html') + '/';
const imp = (p) => import(pathToFileURL(APP + p).href);
const { computeSDF: oldSDF, sampleSDF: oldSample } = await import(pathToFileURL(path.resolve(process.env.OLD_SDF)).href);
const { computeStampSDF, sampleSDF } = await imp('core/stamp/sdf.js'); const computeSDF = oldSDF;
const { sampleGridDistances } = await imp('core/stamp/supersample.js');
const { buildStampMask } = await imp('core/stamp/mask.js');
const { COORD_SYSTEM } = await imp('core/coords.js');

const W = 7, H = 9, SP = 0.05;
const SUB = Number(process.env.SUB || 16); const BLUR = Number(process.env.BLUR || 0); // BLUR in grid cells (sigma)
const nx = Math.round(W / SP) + 1, nz = Math.round(H / SP) + 1;

// ---------- shapes: signed distance in inches, + inside; board coords x right, y DOWN (SVG) ----------
function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - ax - t * vx, py - ay - t * vy);
}
const SHAPES = {
  vline: { sd: (x, y) => 0.25 - segDist(x, y, 1.53, 2.11, 5.47, 6.83) }, // 0.5 in stroke, round caps
  disk: { sd: (x, y) => 0.75 - Math.hypot(x - 3.51, y - 4.47) },
  // a half-plane-ish diagonal edge (about 30 deg), inside = below the line, clipped to a box well inside the board
  diag: { sd: (x, y) => { const nxn = Math.sin(0.52), nyn = -Math.cos(0.52); const d = -((x - 3.5) * nxn + (y - 4.5) * nyn); const box = Math.min(x - 1.013, 6.021 - x, y - 1.037, 8.009 - y); return Math.min(d, box); } },
};

function rasterise(sd, bw, bh, sub = SUB) {
  const px = new Uint8ClampedArray(bw * bh * 4);
  const sx = W / bw, sy = H / bh;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    // quick reject
    const cx = (x + 0.5) * sx, cy = (y + 0.5) * sy; const c = sd(cx, cy); const r = Math.hypot(sx, sy);
    let a;
    if (c > r) a = 1; else if (c < -r) a = 0; else {
      let n = 0; for (let v = 0; v < sub; v++) for (let u = 0; u < sub; u++) if (sd((x + (u + 0.5) / sub) * sx, (y + (v + 0.5) / sub) * sy) > 0) n++;
      a = n / (sub * sub);
    }
    px[(y * bw + x) * 4 + 3] = Math.round(a * 255);
  }
  return px;
}

// ---------- Gustavson edtaa3 (anti-aliased EDT), for the AA option ----------
const SQRT2 = Math.SQRT2;
function gradient(img, w, h) {
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const k = y * w + x; const a = img[k]; if (!(a > 0 && a < 1)) continue;
    let X = -img[k - w - 1] - SQRT2 * img[k - 1] - img[k + w - 1] + img[k - w + 1] + SQRT2 * img[k + 1] + img[k + w + 1];
    let Y = -img[k - w - 1] - SQRT2 * img[k - w] - img[k - w + 1] + img[k + w - 1] + SQRT2 * img[k + w] + img[k + w + 1];
    const L = Math.hypot(X, Y); if (L > 0) { X /= L; Y /= L; } gx[k] = X; gy[k] = Y;
  }
  return { gx, gy };
}
function edgedf(gx, gy, a) {
  if (gx === 0 || gy === 0) return 0.5 - a;
  const L = Math.hypot(gx, gy); gx = Math.abs(gx / L); gy = Math.abs(gy / L); if (gx < gy) { const t = gx; gx = gy; gy = t; }
  const a1 = 0.5 * gy / gx;
  if (a < a1) return 0.5 * (gx + gy) - Math.sqrt(2 * gx * gy * a);
  if (a < 1 - a1) return (0.5 - a) * gx;
  return -0.5 * (gx + gy) + Math.sqrt(2 * gx * gy * (1 - a));
}
function edtaa(img, w, h) {
  const { gx, gy } = gradient(img, w, h);
  const N = w * h; const dx = new Int32Array(N), dy = new Int32Array(N), dist = new Float64Array(N);
  for (let i = 0; i < N; i++) { const a = img[i]; dist[i] = a <= 0 ? 1e6 : a < 1 ? edgedf(gx[i], gy[i], a) : 0; }
  const distaa = (c, xc, yc, xi, yi) => {
    const cl = c - xc - yc * w; let a = img[cl]; if (a > 1) a = 1; if (a < 0) a = 0; if (a === 0) return 1e6;
    const di = Math.hypot(xi, yi); return di + (di === 0 ? edgedf(gx[cl], gy[cl], a) : edgedf(xi, yi, a));
  };
  const EPS = 1e-3; let changed;
  const relax = (i, c, ox, oy) => { // candidate from neighbour c with extra offset (ox, oy)
    const nxv = dx[c] + ox, nyv = dy[c] + oy; const nd = distaa(c, dx[c], dy[c], nxv, nyv);
    if (nd < dist[i] - EPS) { dx[i] = nxv; dy[i] = nyv; dist[i] = nd; changed = true; }
  };
  do {
    changed = false;
    for (let y = 1; y < h; y++) {
      for (let x = 0; x < w; x++) { const i = y * w + x; if (dist[i] <= 0) continue;
        if (x > 0) relax(i, i - 1, 1, 0); if (x > 0) relax(i, i - w - 1, 1, 1); relax(i, i - w, 0, 1); if (x < w - 1) relax(i, i - w + 1, -1, 1); }
      for (let x = w - 2; x >= 0; x--) { const i = y * w + x; if (dist[i] <= 0) continue; relax(i, i + 1, -1, 0); }
    }
    for (let y = h - 2; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (dist[i] <= 0) continue;
        if (x < w - 1) relax(i, i + 1, -1, 0); if (x < w - 1) relax(i, i + w + 1, -1, -1); relax(i, i + w, 0, -1); if (x > 0) relax(i, i + w - 1, 1, -1); }
      for (let x = 1; x < w; x++) { const i = y * w + x; if (dist[i] <= 0) continue; relax(i, i - 1, 1, 0); }
    }
  } while (changed);
  return dist;
}
function aaSDF(pixels, w, h) {
  const N = w * h; const img = new Float32Array(N); for (let i = 0; i < N; i++) img[i] = pixels[i * 4 + 3] / 255;
  const out = edtaa(img, w, h); const inv = img.map((a) => 1 - a); const ins = edtaa(inv, w, h);
  const s = new Float32Array(N); for (let i = 0; i < N; i++) s[i] = Math.max(0, ins[i]) - Math.max(0, out[i]); return s;
}

function blurAlpha(px, w, h, sigma) { const r = Math.ceil(sigma * 3); const k = []; let s = 0; for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * sigma * sigma)); k.push(v); s += v; } const K = k.map((v) => v / s);
  const a = new Float32Array(w * h); for (let i = 0; i < w * h; i++) a[i] = px[i * 4 + 3]; const t = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += K[i + r] * a[y * w + Math.min(w - 1, Math.max(0, x + i))]; t[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let i = -r; i <= r; i++) v += K[i + r] * t[Math.min(h - 1, Math.max(0, y + i)) * w + x]; px[(y * w + x) * 4 + 3] = Math.round(v); } }
// ---------- cheap AA: one vector EDT seeded at the pixels straddling the 0.5 contour, + the seed's own sub-pixel df ----------
function cheapAA(pixels, w, h) {
  const N = w * h; const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = pixels[i * 4 + 3] / 255;
  const ins = (i) => pixels[i * 4 + 3] > 127;
  const FAR = 9999; const vx = new Int16Array(N).fill(FAR), vy = new Int16Array(N).fill(FAR);
  const gxs = new Float32Array(N), gys = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; const c = ins(i);
    const s = (x > 0 && ins(i - 1) !== c) || (x < w - 1 && ins(i + 1) !== c) || (y > 0 && ins(i - w) !== c) || (y < h - 1 && ins(i + w) !== c);
    if (!s) continue; vx[i] = 0; vy[i] = 0;
    const A = (xx, yy) => a[Math.min(h - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx))];
    gxs[i] = -A(x - 1, y - 1) - SQRT2 * A(x - 1, y) - A(x - 1, y + 1) + A(x + 1, y - 1) + SQRT2 * A(x + 1, y) + A(x + 1, y + 1);
    gys[i] = -A(x - 1, y - 1) - SQRT2 * A(x, y - 1) - A(x + 1, y - 1) + A(x - 1, y + 1) + SQRT2 * A(x, y + 1) + A(x + 1, y + 1);
  }
  // Danielsson sweep storing SIGNED offsets (P - E) so the seed can be found
  const tryN = (i, j, dx, dy) => { if (vx[j] === FAR) return; const ax = vx[j] + dx, ay = vy[j] + dy; if (ax * ax + ay * ay < vx[i] * vx[i] + vy[i] * vy[i]) { vx[i] = ax; vy[i] = ay; } };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x > 0) tryN(i, i - 1, 1, 0); if (y > 0) { tryN(i, i - w, 0, 1); if (x > 0) tryN(i, i - w - 1, 1, 1); if (x < w - 1) tryN(i, i - w + 1, -1, 1); } }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) tryN(i, i + 1, -1, 0); if (y < h - 1) { tryN(i, i + w, 0, -1); if (x < w - 1) tryN(i, i + w + 1, -1, -1); if (x > 0) tryN(i, i + w - 1, 1, -1); } }
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const ox = vx[i], oy = vy[i]; if (ox === FAR) { out[i] = ins(i) ? 14000 : -14000; continue; }
    const e = i - ox - oy * w; const di = Math.hypot(ox, oy);
    const df = di === 0 ? edgedf(gxs[e], gys[e], a[e]) : edgedf(ox, oy, a[e]); // + = e's centre outside the edge
    out[i] = ins(i) ? di - df : -(di + df);
  }
  return out;
}

// ---------- pipelines -> grid distances (inches) ----------
function oldPipeline(sd) {
  const bw = nx, bh = nz; const px = rasterise(sd, bw, bh); if (BLUR) blurAlpha(px, bw, bh, BLUR); const sdf = oldSDF(px, bw, bh);
  let mx = 0; for (const v of sdf) if (v > mx) mx = v; const ipp = W / bw;
  const dist = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) { const fy = COORD_SYSTEM.gridRowToRasterY(j, nz, bh); for (let i = 0; i < nx; i++) { const fx = (i / (nx - 1)) * (bw - 1); dist[j * nx + i] = oldSample(sdf, bw, bh, fx, fy) * ipp; } }
  return { distIn: dist, maxInsideIn: mx * ipp };
}
function newPipeline(sd, s, kind) {
  const bw = nx * s, bh = nz * s; const px = rasterise(sd, bw, bh);
  if (BLUR) blurAlpha(px, bw, bh, BLUR * s);
  const t0 = performance.now();
  const sdf = kind === 'aa' ? aaSDF(px, bw, bh) : kind === 'cheap' ? cheapAA(px, bw, bh) : kind === 'raw' ? computeSDF(px, bw, bh) : kind === 'prod' ? computeStampSDF(px, bw, bh, true) : computeStampSDF(px, bw, bh, false);
  const t1 = performance.now();
  const r = sampleGridDistances(sdf, bw, bh, nx, nz, W); r.ms = t1 - t0; return r;
}

// ---------- metrics ----------
const gx = (i) => i * W / (nx - 1), gyDown = (j) => H * (1 - j / (nz - 1));
function trueDist(sd) { const d = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) d[j * nx + i] = sd(gx(i), gyDown(j)); return d; }
function vbitMetrics(name, r, sd) {
  const tool = { stampProfile: 'vbit', stampDepth: 0.5, stampVBitAngle: 90 };
  const m = buildStampMask(r.distIn, nx, nz, r.maxInsideIn, tool); const h = m.body.map((v) => v * 0.5);
  const td = trueDist(sd); const th = td.map((d) => Math.max(0, Math.min(d, 0.5)));
  let e = 0, n = 0, emax = 0; for (let k = 0; k < h.length; k++) if (h[k] > 0 || th[k] > 0) { const x = Math.abs(h[k] - th[k]); e += x; n++; if (x > emax) emax = x; }
  // slope: cells whose 4 neighbours + itself lie strictly in the ramp (0, 0.25) of the true field, away from the crest
  let se = 0, sn = 0, smax = 0;
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const k = j * nx + i; const ks = [k, k - 1, k + 1, k - nx, k + nx];
    if (!ks.every((q) => td[q] > 0.01 && td[q] < 0.24)) continue;
    const hx = (h[k + 1] - h[k - 1]) / (2 * SP), hz = (h[k + nx] - h[k - nx]) / (2 * SP);
    const tx = (th[k + 1] - th[k - 1]) / (2 * SP), tz = (th[k + nx] - th[k - nx]) / (2 * SP);
    const n1 = [-hx, -hz, 1], n2 = [-tx, -tz, 1]; const dot = (n1[0] * n2[0] + n1[1] * n2[1] + 1) / (Math.hypot(...n1) * Math.hypot(...n2));
    const ang = Math.acos(Math.min(1, dot)) * 180 / Math.PI; se += ang; sn++; if (ang > smax) smax = ang;
  }
  // distinct height levels along the ramp (terraces)
  return `${name.padEnd(14)} height err mean ${(e / n).toFixed(4)} max ${emax.toFixed(4)} (n=${n}) | slope err mean ${(se / sn).toFixed(2)}deg max ${smax.toFixed(1)} (n=${sn})${r.ms ? ` | sdf ${r.ms.toFixed(0)} ms` : ''}`;
}
function ballMetrics(name, r, sd) {
  const tool = { stampProfile: 'ballnose', stampDepth: 0.5, stampVBitAngle: 90 };
  const m = buildStampMask(r.distIn, nx, nz, r.maxInsideIn, tool); const h = m.body.map((v) => v * 0.5);
  const td = trueDist(sd); const R = 0.75; const th = td.map((d) => d <= 0 ? 0 : 0.5 * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, d / R)) ** 2)));
  let e = 0, n = 0, emax = 0; for (let k = 0; k < h.length; k++) if (h[k] > 0 || th[k] > 0) { const x = Math.abs(h[k] - th[k]); e += x; n++; if (x > emax) emax = x; }
  return `${name.padEnd(14)} ballnose err mean ${(e / n).toFixed(4)} max ${emax.toFixed(4)} R_eff ${r.maxInsideIn.toFixed(4)} (true 0.75)`;
}
function flatMetrics(name, r, sd) {
  const tool = { stampProfile: 'flat', stampDepth: 0.5 };
  const m = buildStampMask(r.distIn, nx, nz, r.maxInsideIn, tool); const b = m.body;
  const td = trueDist(sd);
  // 50 % contour along grid edges (x and z neighbours), linearly interpolated, vs the true edge distance there
  let e = 0, n = 0, emax = 0;
  const edge = (k1, k2, p1, p2) => { const a = b[k1], c = b[k2]; if ((a - 0.5) * (c - 0.5) >= 0) return; const t = (0.5 - a) / (c - a);
    const px = p1[0] + t * (p2[0] - p1[0]), py = p1[1] + t * (p2[1] - p1[1]); if (Math.min(px - 1.013, 6.021 - px, py - 1.037, 8.009 - py) < 0.15) return; const d = Math.abs(sd(px, py)); e += d; n++; if (d > emax) emax = d; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; const p = [gx(i), gyDown(j)];
    if (i < nx - 1) edge(k, k + 1, p, [gx(i + 1), gyDown(j)]); if (j < nz - 1) edge(k, k + nx, p, [gx(i), gyDown(j + 1)]); }
  // misclassified grid points: carved but truly outside, or not carved but truly inside -- the farthest from the edge
  let mis = 0, misMax = 0; for (let k = 0; k < b.length; k++) { const carved = b[k] > 0.5, inside = td[k] > 0; if (carved !== inside) { mis++; misMax = Math.max(misMax, Math.abs(td[k])); } }
  return `${name.padEnd(14)} flat 50% contour (diag only, n=${n}) err mean ${(e / n).toFixed(4)} max ${emax.toFixed(4)} | misclassified ${mis} pts, farthest ${misMax.toFixed(4)} in`;
}

const variants = [
  ['old 1x', (sd) => oldPipeline(sd)],
  ['new s1', (sd) => newPipeline(sd, 1, 'corr')],
  ['raw s4', (sd) => newPipeline(sd, 4, 'raw')],
  ['new s4', (sd) => newPipeline(sd, 4, 'corr')],
  ['aa s1', (sd) => newPipeline(sd, 1, 'aa')],
  ['cheap s1', (sd) => newPipeline(sd, 1, 'cheap')],
  ['cheap s4', (sd) => newPipeline(sd, 4, 'cheap')],
  ['prod s4', (sd) => newPipeline(sd, 4, 'prod')],
  ['prod s2', (sd) => newPipeline(sd, 2, 'prod')],
  ['prod s1', (sd) => newPipeline(sd, 1, 'prod')],
  ['aa s4', (sd) => newPipeline(sd, 4, 'aa')],
];
const only = process.argv[2];
for (const [name, f] of variants) {
  if (only && !name.includes(only)) continue;
  console.log(vbitMetrics(name, f(SHAPES.vline.sd), SHAPES.vline.sd));
  console.log(ballMetrics(name, f(SHAPES.disk.sd), SHAPES.disk.sd));
  console.log(flatMetrics(name, f(SHAPES.diag.sd), SHAPES.diag.sd));
}
