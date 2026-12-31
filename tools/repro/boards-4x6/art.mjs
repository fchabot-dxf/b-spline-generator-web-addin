// Vector art for the 4x6 boards: SVG in the editor's own units (inches, origin top-left, y down; board W x H).
// Strokes only (fill none, round caps) like the editor's own Pen / Line paths, uploaded through the app's Browse (#stampUpload).
const f = (n) => (Math.round(n * 1000) / 1000).toString();
const pathOf = (pts) => 'M' + pts.map(([x, y]) => `${f(x)},${f(y)}`).join('L');
const stroke = (d, w, color = '#3e2723') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const circle = (cx, cy, r, w, color = '#3e2723') => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="none" stroke="${color}" stroke-width="${w}"/>`;
export const svgDoc = (W, H, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 96}" height="${H * 96}" viewBox="0 0 ${W} ${H}">${body}</svg>`;

/** Quadratic bezier sampled. */
function quad(a, c, b, n = 24) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); } return o; }
function cubic(a, c1, c2, b, n = 32) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([u ** 3 * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * b[0], u ** 3 * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * b[1]]); } return o; }
/** A spiral (fiddlehead) from radius r0 down to ~0 round (cx, cy), starting angle a0, turning `turns` (sign = direction). */
function spiral(cx, cy, r0, a0, turns, n = 60) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n; const a = a0 + turns * 2 * Math.PI * t; const r = r0 * (1 - 0.85 * t); o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; }

/** Fern: a gently curved stem with alternating leaflets, smaller toward the tip, and a fiddlehead at the top. */
export function fern(W, H, { x0 = W / 2, y0 = H * 0.86, top = H * 0.16, lean = 0.25, w = 0.05 } = {}) {
  const stem = cubic([x0, y0], [x0 - 0.1, y0 - (y0 - top) * 0.4], [x0 + lean, top + (y0 - top) * 0.3], [x0 + lean * 0.6, top], 60);
  const parts = [stroke(pathOf(stem), w * 1.4)];
  const n = 11;
  for (let i = 1; i < n; i++) {
    const t = 0.08 + 0.84 * (i / n);
    const k = Math.round(t * (stem.length - 1));
    const [px, py] = stem[k];
    const [qx, qy] = stem[Math.min(stem.length - 1, k + 1)];
    const ang = Math.atan2(qy - py, qx - px);
    const len = 1.15 * (1 - t) + 0.25;
    for (const side of [-1, 1]) {
      const a = ang + side * 1.05;
      const tip = [px + len * Math.cos(a) + 0, py + len * Math.sin(a) - len * 0.25];
      const ctrl = [px + len * 0.5 * Math.cos(a + side * 0.25), py + len * 0.5 * Math.sin(a + side * 0.25) - len * 0.35];
      const leaf = quad([px, py], ctrl, tip, 16);
      parts.push(stroke(pathOf(leaf), w));
      // pinnules: short ticks along the leaflet
      for (let j = 2; j < 15; j += 2) {
        const [lx, ly] = leaf[j], [mx, my] = leaf[j + 1];
        const la = Math.atan2(my - ly, mx - lx);
        const pl = 0.24 * (1 - j / 16) * (len / 1.2) + 0.05;
        parts.push(stroke(pathOf([[lx, ly], [lx + pl * Math.cos(la - side * 0.9), ly + pl * Math.sin(la - side * 0.9)]]), w * 0.7));
      }
    }
  }
  const [tx, ty] = stem[stem.length - 1];
  parts.push(stroke(pathOf(spiral(tx + 0.17, ty + 0.02, 0.2, Math.PI, -1.4)), w * 1.2));
  return parts.join('');
}

/** Sunburst: rays from a centre, alternating long / short, inside a radius, plus two rings. */
export function sunburst(cx, cy, r0, r1, n = 24, w = 0.05) {
  const parts = [circle(cx, cy, r0 * 0.92, w), circle(cx, cy, r1 + 0.12, w * 0.8)];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    const rr = i % 2 ? r1 * 0.78 : r1;
    parts.push(stroke(pathOf([[cx + r0 * Math.cos(a), cy + r0 * Math.sin(a)], [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]]), w));
  }
  return parts.join('');
}

/** Rosette medallion: concentric rings, a ring of petals (pointed arcs), a dot ring. */
export function rosette(cx, cy, R, { petals = 12, w = 0.045 } = {}) {
  const parts = [circle(cx, cy, R, w * 1.2), circle(cx, cy, R * 0.86, w), circle(cx, cy, R * 0.32, w)];
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * 2 * Math.PI;
    const a1 = a - Math.PI / petals * 0.9, a2 = a + Math.PI / petals * 0.9;
    const base1 = [cx + R * 0.34 * Math.cos(a1), cy + R * 0.34 * Math.sin(a1)];
    const base2 = [cx + R * 0.34 * Math.cos(a2), cy + R * 0.34 * Math.sin(a2)];
    const tip = [cx + R * 0.8 * Math.cos(a), cy + R * 0.8 * Math.sin(a)];
    const c1 = [cx + R * 0.66 * Math.cos(a1 + 0.05), cy + R * 0.66 * Math.sin(a1 + 0.05)];
    const c2 = [cx + R * 0.66 * Math.cos(a2 - 0.05), cy + R * 0.66 * Math.sin(a2 - 0.05)];
    parts.push(stroke(pathOf([...quad(base1, c1, tip, 12), ...quad(tip, c2, base2, 12).slice(1)]), w));
    // inner vein
    parts.push(stroke(pathOf([[cx + R * 0.38 * Math.cos(a), cy + R * 0.38 * Math.sin(a)], [cx + R * 0.66 * Math.cos(a), cy + R * 0.66 * Math.sin(a)]]), w * 0.6));
  }
  return parts.join('');
}

/** A branch: a wavy line with a few short twigs and leaf outlines. */
export function branch(x0, y0, x1, y1, { w = 0.06, leaves = 5, sag = 0.15 } = {}) {
  const mid = [(x0 + x1) / 2, (y0 + y1) / 2 + sag];
  const line = quad([x0, y0], mid, [x1, y1], 40);
  const parts = [stroke(pathOf(line), w)];
  for (let i = 1; i <= leaves; i++) {
    const k = Math.round((i / (leaves + 1)) * 40);
    const [px, py] = line[k];
    const side = i % 2 ? -1 : 1;
    const tip = [px + 0.22, py + side * 0.32];
    parts.push(stroke(pathOf([...quad([px, py], [px + 0.25, py + side * 0.08], tip, 10), ...quad(tip, [px - 0.02, py + side * 0.26], [px, py], 10).slice(1)]), w * 0.6));
  }
  return parts.join('');
}

/** Wavy flower stems for a tile board: n stems with a 5-petal flower each. */
export function flower(cx, cy, r, w = 0.04) {
  const parts = [circle(cx, cy, r * 0.28, w)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 2 * Math.PI - Math.PI / 2;
    const tip = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const b1 = [cx + r * 0.3 * Math.cos(a - 0.6), cy + r * 0.3 * Math.sin(a - 0.6)], b2 = [cx + r * 0.3 * Math.cos(a + 0.6), cy + r * 0.3 * Math.sin(a + 0.6)];
    parts.push(stroke(pathOf([...quad(b1, [cx + r * 1.0 * Math.cos(a - 0.5), cy + r * 1.0 * Math.sin(a - 0.5)], tip, 10), ...quad(tip, [cx + r * 1.0 * Math.cos(a + 0.5), cy + r * 1.0 * Math.sin(a + 0.5)], b2, 10).slice(1)]), w));
  }
  return parts.join('');
}

/** Straight lines (e.g. carved joints / a border). */
export const lines = (segs, w = 0.05) => segs.map(([a, b]) => stroke(pathOf([a, b]), w)).join('');
export const polyline = (pts, w = 0.05, closed = false) => stroke(pathOf(closed ? [...pts, pts[0]] : pts), w);
export { stroke, circle, pathOf, quad, cubic, spiral };

// ── 2026-12-31 round (claude 96-104) ─────────────────────────────────────────────────────────────────────────────────
/** A six-armed snowflake: arms from r0 to R, each with `branches` pairs of side branches leaning toward the tip, and a
 *  hexagon ring at the hub. `rot` = first arm's angle (radians). */
export function snowflake(cx, cy, R, { rot = 0, w = 0.06, branches = 3 } = {}) {
  const parts = [], hub = R * 0.2;
  parts.push(polyline(Array.from({ length: 6 }, (_, i) => [cx + hub * Math.cos(rot + Math.PI / 6 + (i * Math.PI) / 3), cy + hub * Math.sin(rot + Math.PI / 6 + (i * Math.PI) / 3)]), w * 0.9, true));
  for (let i = 0; i < 6; i++) {
    const a = rot + (i * Math.PI) / 3, dx = Math.cos(a), dy = Math.sin(a);
    parts.push(stroke(pathOf([[cx + dx * hub * 0.6, cy + dy * hub * 0.6], [cx + dx * R, cy + dy * R]]), w));
    for (let j = 0; j < branches; j++) {
      const t = 0.38 + (0.45 * j) / Math.max(1, branches - 1), L = R * (0.36 - 0.1 * j);
      const bx = cx + dx * R * t, by = cy + dy * R * t;
      for (const sd of [-1, 1]) { const ba = a + sd * (Math.PI / 3); parts.push(stroke(pathOf([[bx, by], [bx + Math.cos(ba) * L, by + Math.sin(ba) * L]]), w * 0.85)); }
    }
    // a small diamond at the tip
    const tx = cx + dx * R, ty = cy + dy * R, nx = -dy, ny = dx, d = R * 0.07;
    parts.push(polyline([[tx - dx * d, ty - dy * d], [tx + nx * d, ty + ny * d], [tx + dx * d * 1.6, ty + dy * d * 1.6], [tx - nx * d, ty - ny * d]], w * 0.7, true));
  }
  return parts.join('');
}

/** A three-strand plait down the board: strand k at x = cx + A(y) sin(2 pi (y - y0) / period + 2 pi k / 3), y0..y1. At every
 *  crossing one strand goes over and the other breaks (a `gap` either side), each strand alternating over / under.
 *  Returns { svg, crossings, conflicts }. */
export function plait(cx, y0, y1, ampAt, { period = 1.5, w = 0.16, gap = 0.17, n = 600 } = {}) {
  const S = [0, 1, 2].map((k) => Array.from({ length: n + 1 }, (_, i) => { const y = y0 + ((y1 - y0) * i) / n; return [cx + ampAt(y) * Math.sin((2 * Math.PI * (y - y0)) / period + (2 * Math.PI * k) / 3), y]; }));
  const cross = [];
  for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) for (let i = 0; i < n; i++) {
    const d0 = S[a][i][0] - S[b][i][0], d1 = S[a][i + 1][0] - S[b][i + 1][0];
    if (d0 === 0 || d0 * d1 < 0) cross.push({ i, a, b, y: S[a][i][1] });
  }
  cross.sort((p, q) => p.y - q.y);
  const last = [null, null, null]; let conflicts = 0;
  for (const c of cross) {
    // the strand that went under last time goes over now (alternation); a tie: the one moving right goes over
    let over;
    if (last[c.a] === 'under' && last[c.b] !== 'under') over = c.a;
    else if (last[c.b] === 'under' && last[c.a] !== 'under') over = c.b;
    else { const sa = S[c.a][c.i + 1][0] - S[c.a][c.i][0]; over = sa > 0 ? c.a : c.b; if (last[c.a] === last[c.b] && last[c.a] != null) conflicts++; }
    const under = over === c.a ? c.b : c.a;
    last[over] = 'over'; last[under] = 'under'; c.under = under;
  }
  const parts = [];
  for (let k = 0; k < 3; k++) {
    const cuts = cross.filter((c) => c.under === k).map((c) => c.y);
    let run = [];
    for (const p of S[k]) {
      if (cuts.some((y) => Math.abs(p[1] - y) < gap)) { if (run.length > 1) parts.push(stroke(pathOf(run), w)); run = []; } else run.push(p);
    }
    if (run.length > 1) parts.push(stroke(pathOf(run), w));
  }
  return { svg: parts.join(''), crossings: cross.length, conflicts };
}
