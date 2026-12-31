// Stroke lists for the dense flower / leaf boards (claude 91-94): Pixel dabs and stamps through the app's own
// paintHeightStroke / stampHeight. Positions in editor inches (x right, y down, origin top-left); pt() converts to
// board inches (+Y up, origin centre). Petals and leaves are squashed round dabs (roundness < 1, angle = their axis).
const W = 4, H = 6;
export const pt = (x, y) => [x - W / 2, H / 2 - y];
const B = (o) => ({ tip: 'round', opacity: 1, flow: 1, spacing: 0.1, hardness: 0.5, buildUp: false, ...o });
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const deg = (dx, dy) => (Math.atan2(-dy, dx) * 180) / Math.PI; // editor direction -> board angle (CCW, +Y up)
const dab = (x, y, brush) => ({ pts: [pt(x, y), pt(x + 0.0005, y)], brush });
const line = (pts, brush) => ({ pts: pts.map(([x, y]) => pt(x, y)), brush });
const curve = (a, c, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; });

/** Poisson-ish scatter: n tries, radius from rFn, keeping centres at least `gap` x (r1 + r2) apart (gap < 1 = overlap). */
export function scatter(R, n, { x0 = 0.3, x1 = 3.7, y0 = 0.3, y1 = 5.7, rFn, gap = 0.7, inside = () => true, tries = 4000 }) {
  const out = [];
  for (let k = 0; k < tries && out.length < n; k++) {
    const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0), r = rFn(R, x, y);
    if (!inside(x, y)) continue;
    if (out.every((o) => Math.hypot(o.x - x, o.y - y) > gap * (o.r + r))) out.push({ x, y, r });
  }
  return out;
}

/** Edge-to-edge packing: passes [rMin, rMax, gap, n] from big to small, each new bloom kept `gap` x (r1 + r2) from every
 *  earlier one (gap < 1 = overlap), centres a little past the board edge so the cover runs off it. */
export function packed(R, passes, { x0 = -0.12, x1 = 4.12, y0 = -0.12, y1 = 6.12, tries = 30000 } = {}) {
  const out = [];
  for (const [r0, r1, gap, n] of passes) {
    let got = 0;
    for (let k = 0; k < tries && got < n; k++) {
      const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0), r = r0 + (r1 - r0) * R();
      if (out.every((o) => Math.hypot(o.x - x, o.y - y) > gap * (o.r + r))) { out.push({ x, y, r }); got++; }
    }
  }
  return out;
}

/** A daisy: `n` long squashed petals round a domed centre, laid with Set so a later (bigger) flower sits over an earlier one. */
export function daisy(f, { n = 12, base = 0.1, R = Math.random, petalRound = 0.3, eye = 0.5 } = {}) {
  const s = [], rot = R() * Math.PI;
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
    s.push(dab(f.x + dx * f.r * 0.52, f.y + dy * f.r * 0.52, B({ mode: 'set', targetIn: base, falloff: 'dome', sizeIn: f.r * 0.98, roundness: petalRound, angle: deg(dx, dy), hardness: 0.35 })));
  }
  s.push(dab(f.x, f.y, B({ mode: 'set', targetIn: base + 0.045, falloff: 'dome', sizeIn: f.r * eye, hardness: 0.2 })));
  return s;
}

/** A five-petal blossom (cherry / apple): broad rounded petals, a small domed eye. */
export function blossom(f, { base = 0.1, R = Math.random, split = false } = {}) {
  const s = [], rot = R() * Math.PI;
  for (let i = 0; i < 5; i++) {
    const a = rot + (i / 5) * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
    s.push(dab(f.x + dx * f.r * 0.5, f.y + dy * f.r * 0.5, B({ mode: 'set', targetIn: base, falloff: 'dome', sizeIn: f.r * (split ? 1.0 : 0.95), roundness: split ? 0.7 : 0.78, angle: deg(dx, dy), hardness: split ? 0.45 : 0.3 })));
  }
  // split: a groove between neighbouring petals, from near the eye to the rim
  if (split) for (let i = 0; i < 5; i++) {
    const a = rot + ((i + 0.5) / 5) * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
    s.push(line([[f.x + dx * f.r * 0.3, f.y + dy * f.r * 0.3], [f.x + dx * f.r * 1.0, f.y + dy * f.r * 1.0]], B({ mode: 'lower', amountIn: 0.045, falloff: 'smooth', sizeIn: Math.max(0.06, f.r * 0.14), hardness: 0.4 })));
  }
  // a notch at each petal's tip, then the eye
  for (let i = 0; i < 5; i++) {
    const a = rot + (i / 5) * 2 * Math.PI;
    s.push(dab(f.x + Math.cos(a) * f.r * 0.97, f.y + Math.sin(a) * f.r * 0.97, B({ mode: 'lower', amountIn: 0.03, falloff: 'smooth', sizeIn: Math.max(0.07, f.r * 0.22), hardness: 0.4 })));
  }
  s.push(dab(f.x, f.y, B({ mode: 'set', targetIn: base + 0.035, falloff: 'dome', sizeIn: f.r * 0.42, hardness: 0.2 })));
  return s;
}

/** A leaf: a squashed dab (Set to `base`), then a carved midrib and `pairs` pairs of side veins (Lower strokes). */
export function leaf(x, y, len, angRad, { base = 0.1, round = 0.36, pairs = 4, vein = 0.032, veinW = 0.06 } = {}) {
  const dx = Math.cos(angRad), dy = Math.sin(angRad), nx = -dy, ny = dx;
  const s = [dab(x, y, B({ mode: 'set', targetIn: base, falloff: 'dome', sizeIn: len, roundness: round, angle: deg(dx, dy), hardness: 0.45 }))];
  const half = len * 0.44, wid = len * round * 0.5;
  s.push(line([[x - dx * half, y - dy * half], [x + dx * half, y + dy * half]], B({ mode: 'lower', amountIn: vein, falloff: 'smooth', sizeIn: veinW, hardness: 0.4 })));
  for (let i = 1; i <= pairs; i++) {
    const t = -0.62 + (1.2 * i) / (pairs + 1), cx = x + dx * half * t, cy = y + dy * half * t, reach = wid * 0.78 * (1 - Math.abs(t) * 0.45);
    for (const sd of [-1, 1]) {
      s.push(line([[cx, cy], [cx + (nx * sd * 0.8 + dx * 0.6) * reach, cy + (ny * sd * 0.8 + dy * 0.6) * reach]], B({ mode: 'lower', amountIn: vein * 0.75, falloff: 'smooth', sizeIn: veinW * 0.8, hardness: 0.4 })));
    }
  }
  return s;
}

/** A heart-shaped (linden) leaf from the Heart stamp, its tip pointing along `angRad`, with palmate veins from the notch. */
export function heartLeaf(x, y, size, angRad, { base = 0.1, vein = 0.03, veinW = 0.06 } = {}) {
  const dx = Math.cos(angRad), dy = Math.sin(angRad), nx = -dy, ny = dx;
  // stamp rotation 0 = the heart's point down (board -Y); the point turned to the board angle of (dx, dy)
  const s = [{ stamp: pt(x, y), over: { shape: 'heart', sizeIn: size, rotation: deg(dx, dy) + 90 }, brush: B({ mode: 'set', targetIn: base, falloff: 'dome', hardness: 0.5 }) }];
  const notch = [x - dx * size * 0.28, y - dy * size * 0.28], tip = [x + dx * size * 0.42, y + dy * size * 0.42];
  const v = (pts, k = 1) => line(pts, B({ mode: 'lower', amountIn: vein * k, falloff: 'smooth', sizeIn: veinW * k, hardness: 0.4 }));
  s.push(v([notch, tip]));
  for (const sd of [-1, 1]) {
    for (const [f, spread] of [[0.15, 0.95], [0.38, 0.75]]) {
      const a = [notch[0] + dx * size * f * 0.7, notch[1] + dy * size * f * 0.7];
      const e = [a[0] + (nx * sd * spread + dx * 0.55) * size * 0.3, a[1] + (ny * sd * spread + dy * 0.55) * size * 0.3];
      s.push(v(curve(a, [a[0] + nx * sd * size * 0.14, a[1] + ny * sd * size * 0.14], e, 6), 0.8));
    }
  }
  return s;
}

export const stem = (pts, { target = 0.06, w = 0.06 } = {}) => line(pts, B({ mode: 'set', targetIn: target, falloff: 'dome', sizeIn: w, hardness: 0.5, spacing: 0.15 }));
export { curve, B, dab, line, deg };

// ── 2026-12-31 round (claude 96-104): fewer, larger subjects (Fred: calm, not dense, larger features) ──────────────────

/** A fish swimming along `ang` (editor radians; y down): a squashed domed body (Set), a fan tail (Triangle stamp, its point
 *  into the body), a gill groove and an eye dimple (Lower). `len` = nose to tail tip. */
export function fish(x, y, len, ang, { base = 0.12 } = {}) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
  const s = [];
  const tx = x - dx * len * 0.36, ty = y - dy * len * 0.36;
  s.push({ stamp: pt(tx, ty), over: { shape: 'triangle', sizeIn: len * 0.42, rotation: deg(dx, dy) - 90 }, brush: B({ mode: 'set', targetIn: base * 0.75, falloff: 'smooth', hardness: 0.55 }) });
  s.push(dab(x + dx * len * 0.1, y + dy * len * 0.1, B({ mode: 'set', targetIn: base, falloff: 'dome', sizeIn: len * 0.72, roundness: 0.42, angle: deg(dx, dy), hardness: 0.3 })));
  const gx = x + dx * len * 0.26, gy = y + dy * len * 0.26, gw = len * 0.13;
  s.push(line(curve([gx + nx * gw, gy + ny * gw], [gx + dx * len * 0.05, gy + dy * len * 0.05], [gx - nx * gw, gy - ny * gw], 8), B({ mode: 'lower', amountIn: 0.03, falloff: 'smooth', sizeIn: 0.055, hardness: 0.4 })));
  s.push(dab(x + dx * len * 0.36 + nx * len * 0.05, y + dy * len * 0.36 + ny * len * 0.05, B({ mode: 'lower', amountIn: 0.035, falloff: 'dome', sizeIn: Math.max(0.07, len * 0.08), hardness: 0.3 })));
  return s;
}

/** A scallop shell: hinge at (hx, hy), the fan opening along `ang` (editor radians), radius `R`; a domed fan body (Set),
 *  `ribs` raised ribs from the hinge to the rim, a notch between ribs at the rim, two square ears at the hinge. */
export function scallop(hx, hy, R, ang, { base = 0.1, ribs = 11, spread = 1.0 } = {}) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
  const s = [];
  for (const sd of [-1, 1]) s.push({ stamp: pt(hx + nx * sd * R * 0.2 + dx * R * 0.08, hy + ny * sd * R * 0.2 + dy * R * 0.08), over: { shape: 'square', sizeIn: R * 0.3, rotation: deg(dx, dy) }, brush: B({ mode: 'set', targetIn: base * 0.8, falloff: 'smooth', hardness: 0.6 }) });
  s.push(dab(hx + dx * R * 0.55, hy + dy * R * 0.55, B({ mode: 'set', targetIn: base, falloff: 'dome', sizeIn: R * 1.12, roundness: 0.92, angle: deg(dx, dy), hardness: 0.35 })));
  for (let i = 0; i < ribs; i++) {
    const a = ang + spread * (-0.5 + i / (ribs - 1)) * 1.7;
    const ex = hx + Math.cos(a) * R * 1.02, ey = hy + Math.sin(a) * R * 1.02;
    s.push(line([[hx + dx * R * 0.12, hy + dy * R * 0.12], [ex, ey]], B({ mode: 'raise', amountIn: 0.03, falloff: 'dome', sizeIn: Math.max(0.06, R * 0.12), hardness: 0.35 })));
    if (i < ribs - 1) {
      const a2 = ang + spread * (-0.5 + (i + 0.5) / (ribs - 1)) * 1.7;
      s.push(dab(hx + Math.cos(a2) * R * 1.06, hy + Math.sin(a2) * R * 1.06, B({ mode: 'lower', amountIn: 0.025, falloff: 'smooth', sizeIn: Math.max(0.06, R * 0.14), hardness: 0.4 })));
    }
  }
  return s;
}

/** A pine cone standing point up: tip at (cx, yTip), base at (cx, yBase), widest (2 x halfW) a third of the way up.
 *  Scales in staggered rows from the tip down, so each lower row laps over the one above; every scale a squashed dome
 *  (Set, higher toward the cone's middle line so it reads round) with a small umbo boss. */
export function pinecone(cx, yTip, yBase, halfW, { base = 0.1, crown = 0.08, scale = 0.44, rowStep = 0.3 } = {}) {
  const s = [], H = yBase - yTip;
  const hw = (v) => halfW * Math.pow(Math.max(0, 1 - v), 0.7) * Math.min(1, 0.45 + v / 0.35 * 0.55); // v: 0 base .. 1 tip
  const rows = Math.floor(H / rowStep);
  for (let r = rows; r >= 0; r--) {
    const v = r / rows, y = yBase - v * H, w = hw(v);
    if (w < 0.06) { s.push(dab(cx, y, B({ mode: 'set', targetIn: base + crown * 0.6, falloff: 'dome', sizeIn: scale * 0.6, hardness: 0.3 }))); continue; }
    const n = Math.max(1, Math.round((2 * w) / (scale * 0.82)));
    const off = r % 2 ? 0.5 : 0;
    for (let k = 0; k < n + (off ? 0 : 1); k++) {
      const u = n === 1 ? 0 : -1 + (2 * (k + off)) / n; if (Math.abs(u) > 1.001) continue;
      const x = cx + u * w * 0.92, lift = crown * Math.sqrt(Math.max(0, 1 - u * u));
      const sz = scale * (0.75 + 0.25 * Math.sqrt(Math.max(0, 1 - u * u))) * Math.min(1, 0.55 + w / halfW);
      s.push(dab(x, y, B({ mode: 'set', targetIn: base + lift, falloff: 'dome', sizeIn: sz, roundness: 0.72, angle: 0, hardness: 0.3 })));
      s.push(dab(x, y + sz * 0.12, B({ mode: 'raise', amountIn: 0.02, falloff: 'dome', sizeIn: sz * 0.26, hardness: 0.3 })));
    }
  }
  return s;
}

/** A raised needle / awn / stalk stroke along a quadratic curve. */
export const needle = (a, c, b, { amount = 0.05, w = 0.07, n = 10 } = {}) => line(curve(a, c, b, n), B({ mode: 'raise', amountIn: amount, falloff: 'dome', sizeIn: w, hardness: 0.4, spacing: 0.15 }));

/** A wheat ear along `ang` from its foot (x, y): `pairs` alternating kernels (squashed domes, Set) tapering to the tip, and
 *  an awn from every other kernel. */
export function wheatEar(x, y, len, ang, { base = 0.12, pairs = 7, awns = true } = {}) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
  const s = [], step = len / (pairs + 0.5), k = Math.min(0.24, len * 0.17);
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.6) * step, taper = 1 - 0.45 * (i / pairs);
    for (const sd of [-1, 1]) {
      const kx = x + dx * t + nx * sd * k * 0.42 * taper, ky = y + dy * t + ny * sd * k * 0.42 * taper;
      const ka = ang + sd * 0.45;
      s.push(dab(kx, ky, B({ mode: 'set', targetIn: base, falloff: 'dome', sizeIn: k * taper, roundness: 0.55, angle: deg(Math.cos(ka), Math.sin(ka)), hardness: 0.35 })));
      if (awns && i % 2 === 0) { const aa = ang + sd * 0.3, L = len * 0.42, bend = ang + sd * 0.18; s.push(needle([kx, ky], [kx + Math.cos(aa) * L * 0.5, ky + Math.sin(aa) * L * 0.5], [kx + Math.cos(aa) * L * 0.5 + Math.cos(bend) * L * 0.5, ky + Math.sin(aa) * L * 0.5 + Math.sin(bend) * L * 0.5], { amount: 0.025, w: 0.05, n: 6 })); }
    }
  }
  s.push(dab(x + dx * len, y + dy * len, B({ mode: 'set', targetIn: base, falloff: 'dome', sizeIn: k * 0.55, hardness: 0.35 })));
  return s;
}
