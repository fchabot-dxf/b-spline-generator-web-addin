/**
 * Mountain Ridges (Filter Lab prototype: proto:ridgescarbon)
 *
 * Hydrological landscape-evolution filter (Braun-Willett implicit stream-power +
 * Barnes bucket Priority-Flood + Holmgren MFD-8 flow accumulation + single-steepest
 * thalweg incision + Perron Péclet critical-area initiation + talus arêtes):
 *
 *   1. Tectonic massif corridors with headwater mountain passes & basin widening:
 *      domain-warped range corridors where longitudinal saddle uplift breaks closed
 *      noise loops into realistic mountain passes (cols) draining both ways, while
 *      valleyFlatness widens tectonic basin floors from crisp V-gorges (0) to
 *      glacier tongues (0.25-0.45) and broad flat arid basins (0.75-1.0).
 *   2. Priority-Flood + MFD-8 flow accumulation: O(N) radix-bucket flood guarantees
 *      globally connected drainage with zero trapped lakes, while multi-flow
 *      accumulation (slope^4) routes hillside runoff smoothly off-axis without
 *      45/90-degree grid artifacts.
 *   3. Single-receiver implicit FastScape (Whipple-Tucker concavity m = 0.5) +
 *      talus angle-of-repose: committing stream incision to the steepest receiver
 *      forces tributaries to coalesce sharply into accordant Y-junction valleys
 *      (Playfair's Law) across 3-4 Strahler orders, while critical talus ceilings
 *      meet back-to-back at razor-sharp watershed arêtes.
 */
export const id = 'ridgescarbon';
export const label = 'Mountain Ridges';
export const cMultiplier = 2.2;
export const nominalRange = [0.04, 0.94];

export const tweaks = [
  { key: 'channelDetail',  label: 'Channel Detail',        default: 0.55, min: 0.00, max: 1.00, step: 0.05, desc: 'Coarse mountain spurs (0) to fine badlands feathering (1)' },
  { key: 'ridgeSpacing',   label: 'Ridge Spacing',         default: 1.00, min: 0.40, max: 2.50, step: 0.05, desc: 'Distance between major mountain ridge spines' },
  { key: 'crestSharpness', label: 'Crest Sharpness',       default: 2.10, min: 0.60, max: 4.00, step: 0.10, desc: 'Higher = razor-sharp knife-edge arêtes and spur crests' },
  { key: 'valleyFlatness', label: 'Valley Floor Flatness', default: 0.14, min: 0.00, max: 1.00, step: 0.05, desc: '0 = V-shaped valleys, higher = smooth glacier tongues / flat basins' },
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

  const uSpanRaw = Math.max(0.25, suHi - suLo);
  const vSpanRaw = Math.max(0.25, svHi - svLo);
  const padU = 0.16 * uSpanRaw;
  const padV = 0.16 * vSpanRaw;
  const u0 = suLo - padU, u1 = suHi + padU;
  const v0 = svLo - padV, v1 = svHi + padV;

  const physW = (u1 - u0) * aspect;
  const physH = v1 - v0;
  const maxSide = Math.max(physW, physH);

  // Resolution scales with channelDetail for fine badlands rills while keeping cold build fast (~50-75 ms)
  const targetLong = Math.round(280 + 85 * channelDetail);
  const cellSize = maxSide / targetLong;
  const W = Math.max(56, Math.min(385, Math.round(physW / cellSize) + 1));
  const H = Math.max(56, Math.min(385, Math.round(physH / cellSize) + 1));
  const N = W * H;

  const dx = physW / (W - 1);
  const dz = physH / (H - 1);
  const stepLen = 0.5 * (dx + dz);
  const cellArea = dx * dz;

  const ang = (directionDeg * Math.PI) / 180;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  // Calibrated from 5x4 2D sweep: places 2.5-4 sweeping ranges across a 4x6 board at default ridgeSpacing = 1.0
  const f0 = (scale * 0.56) / ridgeSpacing;
  const warpAmt = 0.47 * warpIntensity;
  const salt = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;

  // 1a. Evaluate smooth low-frequency tectonic fields (n1, n2, reg, rockCoarse) on a 3x coarser grid
  // (9x fewer multi-octave Perlin calls, zero visual loss since f0 wavelength spans ~70-120 fine cells)
  const CW = Math.max(20, Math.ceil(W / 3) + 1);
  const CH = Math.max(20, Math.ceil(H / 3) + 1);
  const CN = CW * CH;
  const cN1 = new Float32Array(CN);
  const cN2 = new Float32Array(CN);
  const cReg = new Float32Array(CN);
  const cRock = new Float32Array(CN);

  for (let cj = 0; cj < CH; cj++) {
    const sv = v0 + (v1 - v0) * (cj / (CH - 1));
    const Z = sv;
    for (let ci = 0; ci < CW; ci++) {
      const su = u0 + (u1 - u0) * (ci / (CW - 1));
      const X = su * aspect;
      const ck = cj * CW + ci;

      const rx = X * ca + Z * sa;
      const rz = -X * sa + Z * ca;

      const wf = f0 * 0.48;
      const wx = noiseWarp.fbm(rx * wf + 3.1, rz * wf + 7.4, 2, 2.0, 0.5) * warpAmt;
      const wz = noiseWarp.fbm(rx * wf + 11.7, rz * wf + 2.3, 2, 2.0, 0.5) * warpAmt;

      const ux = rx * f0 * 0.72 + wx;
      const uz = rz * f0 * 1.06 + wz;

      cN1[ck] = noiseFine.fbm(ux, uz, 3, 2.0, 0.36);
      cN2[ck] = noiseFine.fbm(ux * 1.38 + 17.3, uz * 1.38 + 29.1, 2, 2.0, 0.5);
      cReg[ck] = (noiseCoarse.noise2(ux * 0.38 + 5.7, uz * 0.38 + 9.2) + 1) * 0.5;
      cRock[ck] = (noiseFine.noise2(X * f0 * 3.0 + 11.3, Z * f0 * 3.0 + 6.1) + 1) * 0.5;
    }
  }

  const uplift = new Float32Array(N);
  const erod = new Float32Array(N);
  const h = new Float32Array(N);
  const baseFloor = new Float32Array(N);
  const baseSink = new Uint8Array(N);

  // Valley-floor tectonic basin half-width: 0 = crisp V-valleys, high = wide flat basins (Ref 2 / Ref 5)
  const basinHalfW = Math.max(0, (valleyFlatness - 0.16) * 0.22);
  const fineFreq = f0 * (6.2 + 3.0 * channelDetail);

  // 1b. Assemble fine DEM uplift & rock erodibility
  for (let j = 0; j < H; j++) {
    const sv = v0 + (v1 - v0) * (j / (H - 1));
    const Z = sv;
    const fy = (j / (H - 1)) * (CH - 1);
    const cj = Math.min(CH - 2, fy | 0);
    const ry = fy - cj;
    const ry1 = 1 - ry;

    for (let i = 0; i < W; i++) {
      const su = u0 + (u1 - u0) * (i / (W - 1));
      const X = su * aspect;
      const k = j * W + i;

      const fx = (i / (W - 1)) * (CW - 1);
      const ci = Math.min(CW - 2, fx | 0);
      const rx = fx - ci;
      const rx1 = 1 - rx;
      const ck = cj * CW + ci;
      const w00 = rx1 * ry1, w10 = rx * ry1, w01 = rx1 * ry, w11 = rx * ry;

      const n1 = cN1[ck] * w00 + cN1[ck + 1] * w10 + cN1[ck + CW] * w01 + cN1[ck + CW + 1] * w11;
      const n2 = cN2[ck] * w00 + cN2[ck + 1] * w10 + cN2[ck + CW] * w01 + cN2[ck + CW + 1] * w11;
      const reg = cReg[ck] * w00 + cReg[ck + 1] * w10 + cReg[ck + CW] * w01 + cReg[ck + CW + 1] * w11;
      const rockCoarse = cRock[ck] * w00 + cRock[ck + 1] * w10 + cRock[ck + CW] * w01 + cRock[ck + CW + 1] * w11;

      const rawDist = Math.abs(n1);
      const trunkDist = Math.max(0, rawDist - basinHalfW);

      // Longitudinal mountain-pass saddle uplift breaks closed n1=0 loops into realistic headwater cols
      const passRamp = Math.max(0, (n2 + 0.24) / 1.24);
      const passScale = 1 - 0.55 * Math.max(0, valleyFlatness - 0.25);
      const passLift = 0.42 * passScale * passRamp * passRamp * Math.exp(-(trunkDist * trunkDist) / 0.05);

      const subBasin = 0.65 + 0.55 * ((n2 + 1) * 0.5);
      const massif = (Math.pow(trunkDist, 0.62) * subBasin + passLift) * (0.76 + 0.36 * reg);

      const rockFine = (noiseFine.noise2(X * fineFreq + 41.2, Z * fineFreq + 19.8) + 1) * 0.5;
      const rockMicro = hash01(i, j, salt);
      erod[k] = 0.68 + 0.38 * rockCoarse + (0.18 + 0.24 * channelDetail) * rockFine +
                (0.12 + 0.28 * channelDetail) * (rockMicro - 0.5);

      const baseUplift = 0.015 + 0.015 * (1 - valleyFlatness);
      uplift[k] = baseUplift + (1 - baseUplift) * massif;
      h[k] = uplift[k] * (0.35 + 0.12 * rockCoarse + 0.07 * rockFine + 0.04 * rockMicro);

      const isBorder = (i === 0 || i === W - 1 || j === 0 || j === H - 1);
      const grade = 0.006 + 0.026 * Math.max(0, n2 + 0.85) * (0.5 + 0.5 * reg);
      baseFloor[k] = grade;
      const sinkThresh = 0.015 + 0.45 * basinHalfW;
      if ((isBorder && rawDist < 0.28) || (rawDist < sinkThresh && n2 < -0.24 + 0.30 * valleyFlatness)) {
        baseSink[k] = 1;
        h[k] = grade;
      }
    }
  }

  let sinkCount = 0;
  for (let k = 0; k < N; k++) sinkCount += baseSink[k];
  if (sinkCount < 12) {
    for (let i = 0; i < W; i += 4) { baseSink[i] = 1; baseSink[(H - 1) * W + i] = 1; }
    for (let j = 0; j < H; j += 4) { baseSink[j * W] = 1; baseSink[j * W + (W - 1)] = 1; }
  }

  const head = new Int32Array(BUCKETS);
  const next = new Int32Array(N);
  const visited = new Uint8Array(N);
  const stack = new Int32Array(N);
  const orderOf = new Int32Array(N);
  const area = new Float32Array(N);
  const receiver = new Int32Array(N);
  const recInvDist = new Float32Array(N);
  const hTmp = new Float32Array(N);

  const stepDist = new Float64Array(8);
  const invStepDist = new Float64Array(8);
  for (let d = 0; d < 8; d++) {
    stepDist[d] = NB_DIST[d] * stepLen;
    invStepDist[d] = 1 / stepDist[d];
  }

  // Wide physical dynamic range for channelDetail:
  // 0.0 -> bold sculpted Alpine spurs (large Ac + hillslope smoothing)
  // 0.55 -> multi-order mountain ridges & branching tributary gullies
  // 1.0 -> dense badlands feather-drainage right up to the divides (tiny Ac, zero creep)
  const refScale = (0.29 * ridgeSpacing) / Math.max(0.5, scale * 0.56);
  const refArea = refScale * refScale;
  const Ac = refArea * (0.16 * Math.pow(1 - channelDetail, 3.4) + 0.000015);
  // Canonical Whipple-Tucker stream-power concavity index theta = m/n = 0.50 (hardware Math.sqrt!)
  const K = (1.58 + 1.05 * channelDetail) / Math.pow(refArea, 0.325);

  const Smax = (1.65 + 1.55 * crestSharpness) * f0 * 0.46;
  const diffAlpha = Math.max(0, (2.35 - crestSharpness) * 0.065) + Math.pow(1 - channelDetail, 2.2) * 0.14;

  const nIter = 11;
  const dt = 0.28;
  const nbIdx = new Int32Array(8);
  const nbW = new Float64Array(8);

  for (let iter = 0; iter < nIter; iter++) {
    // A. Tectonic uplift
    let hMax = 1e-6;
    for (let k = 0; k < N; k++) {
      if (baseSink[k]) {
        h[k] = baseFloor[k];
      } else {
        h[k] += dt * uplift[k];
      }
      if (h[k] > hMax) hMax = h[k];
    }
    const invHMax = (BUCKETS - 1) / (hMax * 1.05 + 1e-6);

    // B. O(N) Radix-Bucket Priority-Flood
    head.fill(-1);
    visited.fill(0);
    let minBucket = BUCKETS - 1;

    for (let k = 0; k < N; k++) {
      const isPerim = (k < W || k >= N - W || (k % W) === 0 || (k % W) === W - 1);
      if (baseSink[k] || (isPerim && h[k] < hMax * 0.44)) {
        visited[k] = 1;
        let b = (h[k] * invHMax) | 0;
        if (b < 0) b = 0; else if (b >= BUCKETS) b = BUCKETS - 1;
        next[k] = head[b];
        head[b] = k;
        if (b < minBucket) minBucket = b;
      }
    }
    if (minBucket === BUCKETS - 1 && head[minBucket] === -1) {
      visited[0] = 1; head[0] = 0; next[0] = -1; minBucket = 0;
    }

    let nStack = 0;
    const breachEps = 8e-5 * hMax;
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
          let nbB = (h[nb] * invHMax) | 0;
          if (nbB < b) nbB = b;
          else if (nbB >= BUCKETS) nbB = BUCKETS - 1;
          next[nb] = head[nbB];
          head[nbB] = nb;
        }
      }
    }

    // C. Upstream-to-Downstream Holmgren MFD-8 Flow Accumulation (slope^4: zero sqrt/div in inner loop)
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
      let bestInvD = 1 / stepLen;
      let count = 0;
      let wSum = 0;

      for (let d = 0; d < 8; d++) {
        const ni = i + NB_DX[d];
        const nj = j + NB_DZ[d];
        if (ni < 0 || ni >= W || nj < 0 || nj >= H) continue;
        const nb = nj * W + ni;
        if (orderOf[nb] >= ordK) continue;

        const invD = invStepDist[d];
        const drop = hk - h[nb];
        const slope = (drop > 1e-7 ? drop : 1e-7) * invD;
        if (slope > bestSlope) {
          bestSlope = slope;
          bestRec = nb;
          bestInvD = invD;
        }
        const s2 = slope * slope;
        const w = NB_CONTOUR[d] * s2 * s2; // slope^4
        nbIdx[count] = nb;
        nbW[count] = w;
        wSum += w;
        count++;
      }

      receiver[k] = bestRec;
      recInvDist[k] = bestInvD;

      if (count > 0 && wSum > 0) {
        const ak = area[k] / wSum;
        for (let c = 0; c < count; c++) {
          area[nbIdx[c]] += ak * nbW[c];
        }
      }
    }

    // D. Downstream-to-Upstream Single-Receiver Implicit Stream-Power (m = 0.5 -> Math.sqrt) + Talus Ceiling
    const dtK = dt * K;
    for (let s = 0; s < nStack; s++) {
      const k = stack[s];
      const r = receiver[k];
      if (r < 0 || baseSink[k]) continue;

      const A = area[k];
      const Aeff = (A * A) / (A + Ac);
      const invD = recInvDist[k];
      const factor = dtK * erod[k] * Math.sqrt(Aeff) * invD;

      let hk = (h[k] + factor * h[r]) / (1 + factor);

      const cap = h[r] + Smax / invD;
      if (hk > cap) hk = cap + (hk - cap) * 0.11;
      h[k] = hk;
    }

    // E. Hillslope creep diffusion (smooths spurs at low channelDetail, rounds divides at low crestSharpness)
    if (diffAlpha > 1e-3 && iter < nIter - 1) {
      hTmp.set(h);
      for (let j = 1; j < H - 1; j++) {
        const row = j * W;
        for (let i = 1; i < W - 1; i++) {
          const k = row + i;
          if (baseSink[k]) continue;
          const lap = (hTmp[k - 1] + hTmp[k + 1] + hTmp[k - W] + hTmp[k + W]) * 0.25 - hTmp[k];
          const chanKeep = Ac / (area[k] + Ac);
          h[k] = hTmp[k] + diffAlpha * chanKeep * lap;
        }
      }
    }
  }

  // 2. Normalize interior board percentiles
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

  const sharpExp = 0.85 + 0.16 * crestSharpness;

  for (let k = 0; k < N; k++) {
    let v = Math.max(0, (h[k] - pLo) * invSpan);
    v = v / (1 + 0.14 * Math.max(0, v - 0.85));

    // Smooth C1 glacial / alluvial valley-floor compression
    if (valleyFlatness > 0.01) {
      const knee = 0.06 + 0.38 * valleyFlatness;
      const p = 1 + 3.2 * valleyFlatness;
      if (v < knee) {
        const u = v / knee;
        const curved = Math.pow(u, p) / p;
        v = knee * ((1 - valleyFlatness) * u + valleyFlatness * curved);
      } else {
        v -= knee * valleyFlatness * (1 - 1 / p);
      }
      const maxDrop = knee * valleyFlatness * (1 - 1 / p);
      v /= Math.max(0.35, 1 - maxDrop);
    }

    v = Math.pow(Math.max(0, v), sharpExp);
    hTmp[k] = 0.04 + 0.88 * Math.min(1.04, v);
  }

  // Light 16% sub-pixel anti-alias
  for (let j = 0; j < H; j++) {
    const row = j * W;
    for (let i = 0; i < W; i++) {
      const k = row + i;
      if (i === 0 || i === W - 1 || j === 0 || j === H - 1) {
        h[k] = hTmp[k];
        continue;
      }
      const avg = (hTmp[k - 1] + hTmp[k + 1] + hTmp[k - W] + hTmp[k + W]) * 0.18 +
                  (hTmp[k - W - 1] + hTmp[k - W + 1] + hTmp[k + W - 1] + hTmp[k + W + 1]) * 0.07;
      h[k] = hTmp[k] * 0.84 + avg * 0.16;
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
  const crestSharpness = Math.max(0.4, t.crestSharpness ?? 2.10);
  const valleyFlatness = Math.max(0, Math.min(1, t.valleyFlatness ?? 0.14));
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
