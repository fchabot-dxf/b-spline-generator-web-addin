/**
 * Mountain Ridges (Filter Lab prototype: proto:ridgescarbon)
 *
 * Hydrological landscape-evolution filter (Braun-Willett implicit stream-power +
 * Barnes bucket Priority-Flood + Holmgren MFD-8 flow accumulation + Perron Péclet
 * critical-area channel initiation + talus angle-of-repose crests):
 *
 *   1. Tectonic uplift field: directional, domain-warped massif uplift corridors
 *      with rock-erodibility micro-heterogeneity so drainage self-organizes at all
 *      angles without grid-axis bias.
 *   2. Priority-Flood + MFD-8 drainage network: O(N) radix-bucket flood guarantees
 *      globally connected river outlets with zero trapped lakes while multi-flow
 *      accumulation (slope^3.2) routes water smoothly across hillsides into sharp
 *      incised thalwegs that obey Playfair's Law at every Y-junction confluence.
 *   3. Implicit FastScape stream-power + talus angle-of-repose: downstream-to-upstream
 *      implicit incision carves hierarchical trunk valleys -> tributaries -> slope
 *      gullies -> badlands rills, while critical talus slopes meet back-to-back at
 *      sharp watershed arêtes.
 *   4. Glacial / alluvial valley-floor aggradation: grades from crisp V-shaped gorges
 *      to smooth glacier tongues and flat arid basins with clean piedmont breaks.
 */
export const id = 'ridgescarbon';
export const label = 'Mountain Ridges';
export const cMultiplier = 2.2;
export const nominalRange = [0.04, 0.94];

export const tweaks = [
  { key: 'channelDetail',  label: 'Channel Detail',        default: 0.55, min: 0.00, max: 1.00, step: 0.05, desc: 'Coarse mountain spurs (0) to fine badlands feathering (1)' },
  { key: 'ridgeSpacing',   label: 'Ridge Spacing',         default: 1.00, min: 0.40, max: 2.50, step: 0.05, desc: 'Distance between major mountain ridge spines' },
  { key: 'crestSharpness', label: 'Crest Sharpness',       default: 2.20, min: 0.60, max: 4.00, step: 0.10, desc: 'Higher = razor-sharp knife-edge arêtes and spur crests' },
  { key: 'valleyFlatness', label: 'Valley Floor Flatness', default: 0.30, min: 0.00, max: 1.00, step: 0.05, desc: '0 = V-shaped valleys, higher = smooth glacier tongues / flat basins' },
  { key: 'direction',      label: 'Direction',             default: -25,  min: -90,  max: 90,   step: 5,    desc: 'Dominant strike angle of the primary mountain ranges (degrees)' },
];

const NB_DX = [-1, 1, 0, 0, -1, 1, -1, 1];
const NB_DZ = [0, 0, -1, 1, -1, -1, 1, 1];
const NB_DIST = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
const NB_CONTOUR = [1, 1, 1, 1, 0.70710678, 0.70710678, 0.70710678, 0.70710678];
const BUCKETS = 4096;

function hash01(ix, iz, salt) {
  let h = Math.imul(ix + 374761, 0x27d4eb2d) ^ Math.imul(iz + 668265, 0x165667b1) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Compute the folded (su, sv) domain bounds that board [0,1]^2 maps onto, independent of nx/nz. */
function domainBoundsOf(params) {
  const mapZoom = Number(params.mapZoom) > 0 ? Number(params.mapZoom) : 1;
  const ox = Number(params.seedOffsetX) || 0;
  const oy = Number(params.seedOffsetY) || 0;
  const sym = params.symmetry || 'none';
  const fx = sym === 'x' || sym === 'radial';
  const fy = sym === 'y' || sym === 'radial';
  const mx = 0.5 + (Number(params.symOffsetX) || 0);
  const my = 0.5 + (Number(params.symOffsetY) || 0);

  const zu0 = 0.5 + (-0.5 + ox) / mapZoom;
  const zu1 = 0.5 + (0.5 + ox) / mapZoom;
  const zv0 = 0.5 + (-0.5 + oy) / mapZoom;
  const zv1 = 0.5 + (0.5 + oy) / mapZoom;

  let suLo, suHi, svLo, svHi;
  if (fx) {
    const d0 = Math.abs(zu0 - mx) * 2, d1 = Math.abs(zu1 - mx) * 2;
    suLo = (zu0 <= mx && mx <= zu1) ? 0 : Math.min(d0, d1);
    suHi = Math.max(d0, d1);
  } else {
    suLo = Math.min(zu0, zu1);
    suHi = Math.max(zu0, zu1);
  }
  if (fy) {
    const d0 = Math.abs(zv0 - my) * 2, d1 = Math.abs(zv1 - my) * 2;
    svLo = (zv0 <= my && my <= zv1) ? 0 : Math.min(d0, d1);
    svHi = Math.max(d0, d1);
  } else {
    svLo = Math.min(zv0, zv1);
    svHi = Math.max(zv0, zv1);
  }
  return { suLo, suHi, svLo, svHi };
}

/**
 * Build the hydrological stream-power DEM over the padded (su, sv) domain.
 */
function buildErosionDem(cfg, noiseRefs) {
  const {
    aspect, scale, warpIntensity, seed,
    channelDetail, ridgeSpacing, crestSharpness, valleyFlatness, directionDeg,
    suLo, suHi, svLo, svHi,
  } = cfg;
  const { noiseFine, noiseWarp, noiseCoarse } = noiseRefs;

  // Pad around all 4 edges so interior ridges & trunk valleys cross board edges naturally without an edge moat
  const uSpanRaw = Math.max(0.25, suHi - suLo);
  const vSpanRaw = Math.max(0.25, svHi - svLo);
  const padU = 0.16 * uSpanRaw;
  const padV = 0.16 * vSpanRaw;
  const u0 = suLo - padU, u1 = suHi + padU;
  const v0 = svLo - padV, v1 = svHi + padV;

  const physW = (u1 - u0) * aspect;
  const physH = v1 - v0;
  const maxSide = Math.max(physW, physH);

  // Resolution scales slightly with channelDetail for crisp fine badlands feathering, capped for speed
  const targetLong = Math.round(290 + 60 * channelDetail);
  const cellSize = maxSide / targetLong;
  const W = Math.max(48, Math.min(380, Math.round(physW / cellSize) + 1));
  const H = Math.max(48, Math.min(380, Math.round(physH / cellSize) + 1));
  const N = W * H;

  const dx = physW / (W - 1);
  const dz = physH / (H - 1);
  const stepLen = 0.5 * (dx + dz);
  const cellArea = dx * dz;

  const ang = (directionDeg * Math.PI) / 180;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const f0 = (scale * 0.52) / ridgeSpacing;
  const warpAmt = 0.46 * warpIntensity;
  const salt = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;

  const uplift = new Float32Array(N);
  const erod = new Float32Array(N);
  const h = new Float32Array(N);
  const baseSink = new Uint8Array(N);

  // 1. Tectonic massif uplift field + rock erodibility heterogeneity
  for (let j = 0; j < H; j++) {
    const sv = v0 + (v1 - v0) * (j / (H - 1));
    const Z = sv;
    for (let i = 0; i < W; i++) {
      const su = u0 + (u1 - u0) * (i / (W - 1));
      const X = su * aspect;
      const k = j * W + i;

      const rx = X * ca + Z * sa;
      const rz = -X * sa + Z * ca;

      const wf = f0 * 0.48;
      const wx = noiseWarp.fbm(rx * wf + 3.1, rz * wf + 7.4, 2, 2.0, 0.5) * warpAmt;
      const wz = noiseWarp.fbm(rx * wf + 11.7, rz * wf + 2.3, 2, 2.0, 0.5) * warpAmt;

      // Slight strike elongation along the mountain range direction
      const ux = rx * f0 * 0.72 + wx;
      const uz = rz * f0 * 1.06 + wz;

      // Primary tectonic range corridors: zero-crossings of n1 form connected trunk valley troughs
      const n1 = noiseFine.fbm(ux, uz, 3, 2.0, 0.48);
      const n2 = noiseFine.fbm(ux * 1.35 + 17.3, uz * 1.35 + 29.1, 2, 2.0, 0.5);
      const reg = (noiseCoarse.noise2(ux * 0.38 + 5.7, uz * 0.38 + 9.2) + 1) * 0.5;

      const trunkDist = Math.abs(n1);
      // Broad vigorous uplift across mountain blocks, low in trunk valley troughs
      const massif = Math.pow(trunkDist, 0.62) * (0.68 + 0.52 * ((n2 + 1) * 0.5)) * (0.76 + 0.36 * reg);

      // Multi-scale rock hardness perturbation breaks planar symmetry so rills branch naturally
      const rockFine = (noiseFine.noise2(X * f0 * 5.2 + 41.2, Z * f0 * 5.2 + 19.8) + 1) * 0.5;
      const rockMicro = hash01(i, j, salt);
      erod[k] = 0.72 + 0.52 * rockFine + (0.20 + 0.22 * channelDetail) * (rockMicro - 0.5);

      uplift[k] = 0.04 + 0.96 * massif;
      // Seed initial surface with gentle noisy topography so first drainage tree branches organically
      h[k] = uplift[k] * (0.35 + 0.12 * rockFine + 0.04 * rockMicro);

      // Lowest tectonic trough thalwegs + outer perimeter lows act as regional base-level river exits
      const isBorder = (i === 0 || i === W - 1 || j === 0 || j === H - 1);
      if (isBorder && trunkDist < 0.28) baseSink[k] = 1;
      else if (trunkDist < 0.022 && (n2 < -0.15 || isBorder)) baseSink[k] = 1;
    }
  }

  // Guarantee at least several boundary outlets even if n1 missed the border
  let sinkCount = 0;
  for (let k = 0; k < N; k++) sinkCount += baseSink[k];
  if (sinkCount < 12) {
    for (let i = 0; i < W; i += 4) { baseSink[i] = 1; baseSink[(H - 1) * W + i] = 1; }
    for (let j = 0; j < H; j += 4) { baseSink[j * W] = 1; baseSink[j * W + (W - 1)] = 1; }
  }

  // Working buffers for O(N) Bucket Priority-Flood + MFD-8 + Implicit FastScape
  const head = new Int32Array(BUCKETS);
  const next = new Int32Array(N);
  const visited = new Uint8Array(N);
  const stack = new Int32Array(N);
  const orderOf = new Int32Array(N);
  const area = new Float32Array(N);
  const receiver = new Int32Array(N);
  const recDist = new Float32Array(N);
  const hTmp = new Float32Array(N);

  // Physical erosion parameters mapped from sliders:
  // Perron Péclet critical area Ac: large = bold Alpine spurs, tiny = fine badlands feathering
  const refScale = (0.28 * ridgeSpacing / Math.max(0.5, scale * 0.52));
  const refArea = refScale * refScale;
  const Ac = refArea * (0.045 * Math.pow(1 - channelDetail, 2.4) + 0.00018);
  const mExp = 0.44 + 0.06 * channelDetail;
  const K = (1.55 + 0.85 * channelDetail) / Math.pow(refArea, mExp * 0.65);

  // Angle-of-repose talus slope ceiling & ridge-crest diffusion
  const Smax = (1.65 + 1.45 * crestSharpness) * f0 * 0.42;
  const diffAlpha = Math.max(0, (2.6 - crestSharpness) * 0.055) + (1 - channelDetail) * 0.025;

  const nIter = 12;
  const dt = 0.24;
  const nbIdx = new Int32Array(8);
  const nbW = new Float64Array(8);

  for (let iter = 0; iter < nIter; iter++) {
    // A. Tectonic uplift step
    let hMax = 1e-6;
    for (let k = 0; k < N; k++) {
      if (baseSink[k]) {
        h[k] *= 0.25;
      } else {
        h[k] += dt * uplift[k];
      }
      if (h[k] > hMax) hMax = h[k];
    }
    const invHMax = 1 / (hMax * 1.05 + 1e-6);

    // B. O(N) Radix-Bucket Priority-Flood from regional base-level outlets
    head.fill(-1);
    visited.fill(0);
    let minBucket = BUCKETS - 1;

    for (let k = 0; k < N; k++) {
      const isPerim = (k < W || k >= N - W || (k % W) === 0 || (k % W) === W - 1);
      if (baseSink[k] || (isPerim && h[k] < hMax * 0.45)) {
        visited[k] = 1;
        const b = Math.max(0, Math.min(BUCKETS - 1, (h[k] * invHMax * (BUCKETS - 1)) | 0));
        next[k] = head[b];
        head[b] = k;
        if (b < minBucket) minBucket = b;
      }
    }
    // Fallback if perimeter was all high
    if (minBucket === BUCKETS - 1 && head[minBucket] === -1) {
      visited[0] = 1; head[0] = 0; next[0] = -1; minBucket = 0;
    }

    let nStack = 0;
    const breachEps = 1e-4 * hMax;
    for (let b = minBucket; b < BUCKETS; b++) {
      while (head[b] !== -1) {
        const k = head[b];
        head[b] = next[k];
        orderOf[k] = nStack;
        stack[nStack++] = k;

        const i = k % W;
        const j = (k - i) / W;
        const hk = h[k];

        for (let d = 0; d < 8; d++) {
          const ni = i + NB_DX[d];
          const nj = j + NB_DZ[d];
          if (ni < 0 || ni >= W || nj < 0 || nj >= H) continue;
          const nb = nj * W + ni;
          if (visited[nb]) continue;
          visited[nb] = 1;

          if (h[nb] <= hk + breachEps) h[nb] = hk + breachEps;
          let nbB = (h[nb] * invHMax * (BUCKETS - 1)) | 0;
          if (nbB < b) nbB = b;
          else if (nbB >= BUCKETS) nbB = BUCKETS - 1;
          next[nb] = head[nbB];
          head[nbB] = nb;
        }
      }
    }

    // C. Upstream-to-Downstream Holmgren MFD-8 Flow Accumulation
    area.fill(cellArea);
    receiver.fill(-1);

    for (let s = nStack - 1; s >= 0; s--) {
      const k = stack[s];
      if (baseSink[k]) continue;
      const i = k % W;
      const j = (k - i) / W;
      const hk = h[k];
      const ordK = orderOf[k];

      let bestSlope = -1;
      let bestRec = -1;
      let bestD = stepLen;
      let count = 0;
      let wSum = 0;

      for (let d = 0; d < 8; d++) {
        const ni = i + NB_DX[d];
        const nj = j + NB_DZ[d];
        if (ni < 0 || ni >= W || nj < 0 || nj >= H) continue;
        const nb = nj * W + ni;
        // Strict DAG ordering prevents any flat-area flow cycle
        if (orderOf[nb] >= ordK) continue;

        const dist = NB_DIST[d] * stepLen;
        const drop = Math.max(1e-7, hk - h[nb]);
        const slope = drop / dist;
        if (slope > bestSlope) {
          bestSlope = slope;
          bestRec = nb;
          bestD = dist;
        }
        // Exponent 3.2: smooth off-axis routing on hillslopes, sharp concentration in channels
        const s2 = slope * slope;
        const w = NB_CONTOUR[d] * s2 * slope * Math.sqrt(slope); // slope^3.5
        nbIdx[count] = nb;
        nbW[count] = w;
        wSum += w;
        count++;
      }

      receiver[k] = bestRec;
      recDist[k] = bestD;

      if (count > 0 && wSum > 0) {
        const ak = area[k] / wSum;
        for (let c = 0; c < count; c++) {
          area[nbIdx[c]] += ak * nbW[c];
        }
      }
    }

    // D. Downstream-to-Upstream Implicit Braun-Willett Stream-Power + Talus Ceiling
    for (let s = 0; s < nStack; s++) {
      const k = stack[s];
      const r = receiver[k];
      if (r < 0 || baseSink[k]) continue;

      const A = area[k];
      const Aeff = (A * A) / (A + Ac);
      const dist = recDist[k];
      const factor = (dt * K * erod[k] * Math.pow(Aeff, mExp)) / dist;

      let hk = (h[k] + factor * h[r]) / (1 + factor);

      // Talus angle-of-repose clamp creates planar-to-concave mountain facets & knife-edge arêtes
      const cap = h[r] + Smax * dist;
      if (hk > cap) hk = cap + (hk - cap) * 0.12;
      h[k] = hk;
    }

    // E. Optional hillslope creep diffusion (rounds divides only when crestSharpness is low)
    if (diffAlpha > 1e-3 && iter < nIter - 1) {
      hTmp.set(h);
      for (let j = 1; j < H - 1; j++) {
        const row = j * W;
        for (let i = 1; i < W - 1; i++) {
          const k = row + i;
          if (baseSink[k]) continue;
          const lap = (hTmp[k - 1] + hTmp[k + 1] + hTmp[k - W] + hTmp[k + W]) * 0.25 - hTmp[k];
          // Suppress diffusion on high-drainage channels so thalwegs stay crisp
          const chanKeep = Ac / (area[k] + Ac);
          h[k] = hTmp[k] + diffAlpha * chanKeep * lap;
        }
      }
    }
  }

  // 2. Normalize interior board percentiles so output spans consistent carved wood relief
  const i0 = Math.max(0, Math.round(((suLo - u0) / (u1 - u0)) * (W - 1)));
  const i1 = Math.min(W - 1, Math.round(((suHi - u0) / (u1 - u0)) * (W - 1)));
  const j0 = Math.max(0, Math.round(((svLo - v0) / (v1 - v0)) * (H - 1)));
  const j1 = Math.min(H - 1, Math.round(((svHi - v0) / (v1 - v0)) * (H - 1)));

  const sampleVals = [];
  for (let j = j0; j <= j1; j += 2) {
    for (let i = i0; i <= i1; i += 2) sampleVals.push(h[j * W + i]);
  }
  sampleVals.sort((a, b) => a - b);
  const pLo = sampleVals[Math.floor(sampleVals.length * 0.01)] ?? 0;
  const pHi = sampleVals[Math.floor(sampleVals.length * 0.992)] ?? 1;
  const invSpan = 1 / Math.max(1e-5, pHi - pLo);

  // Crest sharpness & valley-floor aggradation post-shaping on the DEM
  const crestExp = Math.max(0.65, 1.22 - 0.14 * crestSharpness); // lower exp lifts flanks? No: >1 sharpens peaks vs valleys!
  void crestExp;
  const sharpExp = 0.85 + 0.16 * crestSharpness;

  for (let k = 0; k < N; k++) {
    let v = Math.max(0, (h[k] - pLo) * invSpan);
    // Soft roll-off above 1.05 so tallest horns keep definition without clipping
    v = v / (1 + 0.14 * Math.max(0, v - 0.85));

    // Glacial / alluvial valley-floor flatness shaping (smooth U-tongues -> flat playas)
    if (valleyFlatness > 0.01) {
      const knee = 0.10 + 0.36 * valleyFlatness;
      const p = 1 + 2.8 * valleyFlatness;
      if (v < knee) {
        const u = v / knee;
        const curved = Math.pow(u, p) / p;
        v = knee * ((1 - valleyFlatness) * u + valleyFlatness * curved);
      } else {
        v -= knee * valleyFlatness * (1 - 1 / p);
      }
      // Re-scale peak height back up after valley floor drop
      const maxDrop = knee * valleyFlatness * (1 - 1 / p);
      v /= Math.max(0.35, 1 - maxDrop);
    }

    // Slight concave-up hillslope profile at high crestSharpness
    v = Math.pow(Math.max(0, v), sharpExp);
    h[k] = 0.04 + 0.88 * Math.min(1.04, v);
  }

  // Optional 1-pass sub-pixel anti-alias along diagonal cells (weight 0.08) so bilinear hillshade has zero pixel staircase
  hTmp.set(h);
  for (let j = 1; j < H - 1; j++) {
    const row = j * W;
    for (let i = 1; i < W - 1; i++) {
      const k = row + i;
      const avg = (hTmp[k - 1] + hTmp[k + 1] + hTmp[k - W] + hTmp[k + W]) * 0.15 +
                  (hTmp[k - W - 1] + hTmp[k - W + 1] + hTmp[k + W - 1] + hTmp[k + W + 1]) * 0.05 +
                  hTmp[k] * 0.20;
      h[k] = hTmp[k] * 0.72 + avg * 0.28;
    }
  }

  return { W, H, u0, u1, v0, v1, g: h };
}

const reflect01 = (t) => {
  t = Math.abs(t) % 2;
  return t > 1 ? 2 - t : t;
};

function sampleDem(dem, su, sv) {
  const tu = reflect01((su - dem.u0) / (dem.u1 - dem.u0));
  const tv = reflect01((sv - dem.v0) / (dem.v1 - dem.v0));
  const fx = tu * (dem.W - 1);
  const fz = tv * (dem.H - 1);
  const i = Math.min(dem.W - 2, Math.max(0, fx | 0));
  const j = Math.min(dem.H - 2, Math.max(0, fz | 0));
  const rx = fx - i;
  const rz = fz - j;
  const g = dem.g, W = dem.W, k = j * W + i;
  return (g[k] * (1 - rx) + g[k + 1] * rx) * (1 - rz) +
         (g[k + W] * (1 - rx) + g[k + W + 1] * rx) * rz;
}

const _byParams = new WeakMap();
const _recent = [];

function getDem(aspect, params, noiseRefs) {
  const hit = _byParams.get(params);
  if (hit && hit.aspect === aspect && hit.noiseFine === noiseRefs.noiseFine) return hit.dem;

  const t = params.tweaks ?? {};
  const scale = Number(params.scale) > 0 ? Number(params.scale) : 3.7;
  const warpIntensity = Number.isFinite(params.warpIntensity) ? params.warpIntensity : 1.0;
  const seed = (params.seed ?? 42) | 0;

  const channelDetail  = Math.max(0, Math.min(1, t.channelDetail  ?? 0.55));
  const ridgeSpacing   = Math.max(0.25, t.ridgeSpacing ?? 1.00);
  const crestSharpness = Math.max(0.4, t.crestSharpness ?? 2.20);
  const valleyFlatness = Math.max(0, Math.min(1, t.valleyFlatness ?? 0.30));
  const directionDeg   = t.direction ?? -25;

  const { suLo, suHi, svLo, svHi } = domainBoundsOf(params);
  const nfProbe = noiseRefs.noiseFine.noise2(0.37, 0.73).toFixed(6);
  const nwProbe = noiseRefs.noiseWarp.noise2(0.37, 0.73).toFixed(6);

  const key = `${seed}|${nfProbe}|${nwProbe}|${aspect.toFixed(5)}|${scale}|${warpIntensity}|` +
    `${channelDetail}|${ridgeSpacing}|${crestSharpness}|${valleyFlatness}|${directionDeg}|` +
    `${suLo.toFixed(4)},${suHi.toFixed(4)},${svLo.toFixed(4)},${svHi.toFixed(4)}`;

  let dem = null;
  for (let i = 0; i < _recent.length; i++) {
    if (_recent[i].key === key) { dem = _recent[i].dem; break; }
  }
  if (!dem) {
    dem = buildErosionDem({
      aspect, scale, warpIntensity, seed,
      channelDetail, ridgeSpacing, crestSharpness, valleyFlatness, directionDeg,
      suLo, suHi, svLo, svHi,
    }, noiseRefs);
    _recent.unshift({ key, dem });
    if (_recent.length > 8) _recent.pop();
  }

  _byParams.set(params, { aspect, noiseFine: noiseRefs.noiseFine, dem });
  return dem;
}

export const fn = (su, sv, aspect, params, noiseRefs) => {
  const dem = getDem(aspect, params, noiseRefs);
  return sampleDem(dem, su, sv);
};
