/**
 * core/plot/trace-lines.js -- SHADING LINES in a traced picture (Fred 2027-01-02: "Fill everywhere once and then shade"; "build shading
 * lines into the app"): straight pen strokes side by side, close together where the photo is dark and far apart where it is light. The other
 * way to shade beside the dots (core/plot/trace-dots.js); the same areas, pens and answer. PURE: no DOM, no app state.
 *
 * From what is under them (a fill, or the bare board) the pens take over from each other towards the photo's tone: the nearest tone first,
 * up to solid, then the next one over it, each in its own direction so they cross. Darker pens shade, lighter ones put the lights in.
 */
import { hexToRgb, labOf } from './trace-pens.js';
import { dotPens } from './trace-dots.js';
import { markCount } from './marks.js';

export const LINES = Object.freeze({
  angles: Object.freeze([45, -35, 80, 10, -65, 25]), // degrees, by the pen's turn
  steps: Object.freeze([8, 4, 2]), reachMm: 8,        // every 8th line first, then those between; fewer steps for a wide pen, whose 8th lines stand too far apart
  minMm: 1.5, joinMm: 0.8,                            // no shorter stroke; a gap shorter than this is drawn through
  blurMm: 0.35,                                       // the photo's tone is read over this
  tone: 6,                                            // lightness (0-100) a pen must be away from what it covers: one black over another shows nothing
  // which pens suit a spot's colour: how far that colour is from the greys-to-the-pen line, plus `strong` of what the pen is stronger by;
  // a pen worse than the best one by `hue` stays out. A near-grey spot leans to the fill under it (`lean`). Greys and black (under `grey`) always may.
  hue: 5, strong: 0.15, lean: 0.3, grey: 12,
  solid: 0.9,                                         // how much of the wood the closest lines cover, when the pens are picked
});
/** The closest spacing of a pen's lines (mm): as set, else side by side. */
export const lineGap = (mm, pen) => (mm > 0 ? mm : Math.max(0.3, pen.mm));
/** Line k's turn among `n`: 0, n/2, n/4, 3n/4 ... so that any number of them stands evenly. */
function turnOf(k, n) { let r = 0; for (let b = 1, h = n / 2; h >= 1; b *= 2, h /= 2) if (k & b) r += h; return r; }

/** The photo in Lab, its tone averaged over `r` px each way: { L, a, b } by pixel. */
export function toneMap({ data, width: w, height: h }, r) {
  const n = w * h, ch = [0, 1, 2].map((c) => Float32Array.from({ length: n }, (_, i) => data[i * 4 + c]));
  const soft = (src, step, len, lines, next) => {
    const out = new Float32Array(n);
    for (let j = 0; j < lines; j++) {
      const at = (i) => j * next + Math.min(len - 1, Math.max(0, i)) * step;
      let s = 0; for (let i = -r; i <= r; i++) s += src[at(i)];
      for (let i = 0; i < len; i++) { out[at(i)] = s / (2 * r + 1); s += src[at(i + r + 1)] - src[at(i - r)]; }
    }
    return out;
  };
  const q = r > 0 ? ch.map((c) => soft(soft(c, 1, w, h, w), w, h, w, 1)) : ch, L = new Float32Array(n), a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { const l = labOf({ r: q[0][i], g: q[1][i], b: q[2][i] }); L[i] = l.r; a[i] = l.g; b[i] = l.b; }
  return { L, a, b };
}

/**
 * How much of each pen every spot needs, for a tone made in LAYERS (these lines; core/plot/trace-benday.js): what traceDots takes ->
 * { drawn: [{ p (the pen), need (0..1 by pixel) }] in the order they go on, used: [hex] }, or null (no pen, nothing to draw on).
 */
export function toneNeeds({ picture, labels, under, own, chosen = null, mmPerPx }) {
  const white = { r: 255, g: 255, b: 255 }, none = null;
  let pens = (own || []).filter((p) => hexToRgb(p.hex) && (!chosen || chosen.includes(p.hex)));
  if (!pens.length || !(mmPerPx > 0)) return none;
  const inside = Uint8Array.from(labels, (l) => (under[l] !== undefined ? 1 : 0)), photo = toneMap(picture, Math.round(LINES.blurMm / mmPerPx));
  const beneath = under.map((u) => labOf(u ? hexToRgb(u) : white));
  if (!chosen) { // the dots' own pick, for lines that may close up
    const lin = (c) => [c.r, c.g, c.b].map((v) => { const q = v / 255; return q <= 0.04045 ? q / 12.92 : ((q + 0.055) / 1.055) ** 2.4; }), spots = [], n = inside.reduce((s, v) => s + v, 0), step = Math.max(1, Math.floor(n / 160));
    let seen = 0;
    for (let i = 0; i < inside.length; i++) if (inside[i] && seen++ % step === 0) { const o = i * 4, u = under[labels[i]]; spots.push({ tone: lin({ r: picture.data[o], g: picture.data[o + 1], b: picture.data[o + 2] }), under: lin(u ? hexToRgb(u) : white) }); }
    if (!spots.length) return none;
    const even = (4 * LINES.solid) / Math.PI; // (dotPens counts discs: the same cover for every width)
    pens = dotPens(spots, pens.map((p) => ({ ...p, mm: 1, of: p })), even).map((p) => p.of);
  }
  const all = pens.map((p) => ({ ...p, lab: labOf(hexToRgb(p.hex)) })), sat = (p) => Math.hypot(p.lab.g, p.lab.b);
  const far = (p, i) => {
    const u = beneath[labels[i]], a = photo.a[i] + LINES.lean * u.g, b = photo.b[i] + LINES.lean * u.b, s = sat(p), t = s ? Math.min(1, Math.max(0, (a * p.lab.g + b * p.lab.b) / (s * s))) : 0;
    return Math.hypot(a - t * p.lab.g, b - t * p.lab.b) + LINES.strong * Math.max(0, s - Math.hypot(a, b));
  };
  const near = Float32Array.from(inside, (v, i) => (v ? Math.min(...all.map((p) => far(p, i))) + LINES.hue : 0));
  // the shades from the lightest down, then the lights from the darkest up; `from`: the tone each spot has so far
  const darks = [...all].sort((p, q) => q.lab.r - p.lab.r), drawn = [];
  for (const way of [-1, 1]) {
    const from = Float32Array.from(labels, (l) => (beneath[l] ? beneath[l].r : 0));
    for (const p of way < 0 ? darks : [...darks].reverse()) {
      const need = new Float32Array(inside.length); let any = false;
      for (let i = 0; i < inside.length; i++) {
        if (!inside[i] || (from[i] - p.lab.r) * -way < LINES.tone || (sat(p) > LINES.grey && far(p, i) > near[i])) continue;
        const t = (from[i] - photo.L[i]) / (from[i] - p.lab.r);
        from[i] = p.lab.r;
        if (t > 0) { need[i] = Math.min(1, t); any = true; }
      }
      if (any) drawn.push({ p, need });
    }
  }
  return { drawn, used: pens.map((p) => p.hex) };
}
/** The layers' answer, as traceDots': each pen once, with its marks (`marksOf(p, need, turn)`: numbers, core/plot/marks.js). */
export function toneMarks(needs, kind, gapMm, marksOf) {
  if (!needs) return { pens: [], used: [], gapMm: gapMm || 0, count: 0 };
  const made = new Map();
  needs.drawn.forEach(({ p, need }, turn) => { const to = made.get(p) || []; for (const v of marksOf(p, need, turn)) to.push(v); made.set(p, to); });
  const pens = [...made].filter(([, points]) => points.length).map(([p, points]) => ({ hex: p.hex, mm: p.mm, kind, points }));
  return { pens, used: needs.used, gapMm: gapMm || 0, count: pens.reduce((n, p) => n + markCount({ kind, dots: p.points }), 0) };
}

/**
 * The shading lines of a traced picture: what traceDots takes, and its answer with `points` = [x0, y0, x1, y1, ...] px, four numbers a line.
 * { pens: [{ hex, mm, points, kind: 'lines' }], in the order they are drawn, used: [hex], gapMm, count }.
 */
export function traceLines(args) {
  const { picture: { width: w, height: h }, gapMm = 0, mmPerPx } = args;
  return toneMarks(toneNeeds(args), 'lines', gapMm, (p, need, turn) => {
    const gap = lineGap(gapMm, p), steps = LINES.steps.find((s) => s * gap <= LINES.reachMm) || 2, deg = (LINES.angles[turn % LINES.angles.length] * Math.PI) / 180;
    const ux = Math.cos(deg), uy = -Math.sin(deg), g = gap / mmPerPx, R = Math.hypot(w, h) / 2, join = LINES.joinMm / mmPerPx, least = Math.max(LINES.minMm, p.mm) / mmPerPx, points = [];
    for (let k = -Math.ceil(R / g); k <= R / g; k++) {
      const limit = (turnOf(((k % steps) + steps) % steps, steps) + 0.5) / steps, ox = w / 2 - uy * k * g, oy = h / 2 + ux * k * g;
      let a = null, b = null;
      const end = () => { if (a !== null && b - a >= least) points.push(ox + ux * a, oy + uy * a, ox + ux * b, oy + uy * b); a = null; };
      for (let t = -R; t <= R; t++) {
        const x = Math.floor(ox + ux * t), y = Math.floor(oy + uy * t);
        if (x >= 0 && y >= 0 && x < w && y < h && need[y * w + x] >= limit) { if (a === null) a = t; b = t; } else if (a !== null && t - b > join) end();
      }
      end();
    }
    return points;
  });
}
