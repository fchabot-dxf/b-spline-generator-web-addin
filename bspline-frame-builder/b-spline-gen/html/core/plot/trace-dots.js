/**
 * core/plot/trace-dots.js -- DOTS in a traced picture (Fred 2027-01-02: "can we choose pointillism here"): single pen touches over
 * the filled picture, or on the bare board where a colour is not filled. PURE: no DOM, no app state.
 *
 * The traced colours only say WHERE the dots go. Every dotted area is one pool: each dot's pen is picked from the photo's own
 * shading, and what that pen got wrong is handed to the dots around it, so a few markers mix into the tones between them. Over a
 * fill the fill itself is one of the choices: a dot lands only where the photo is another colour than the one painted there.
 * The dots are SCATTERED, never in rows (Fred, same day: a grid is "very regular"), and the same picture always gives the same ones,
 * so the pens' files fit together.
 */
import { hexToRgb, labOf } from './trace-pens.js';

/** TONE (Fred's names 2027-01-02: Tone, Stippling, Ben-Day, Cross-hatching): how the picture is shaded over its fills, in the picker's order (Ben-Day: core/plot/trace-benday.js; lines: core/plot/trace-lines.js; the others: core/plot/trace-organic.js). */
export const SHADE_WAYS = Object.freeze([Object.freeze({ id: 'off', label: 'plotTraceWayOff', icon: 'plot-tone-off' }), Object.freeze({ id: 'dots', label: 'plotTraceWayDots', icon: 'plot-stipple' }), Object.freeze({ id: 'benday', label: 'plotTraceWayBenday', icon: 'plot-benday' }), Object.freeze({ id: 'rounds', label: 'plotTraceWayRounds', icon: 'plot-rounds' }), Object.freeze({ id: 'lines', label: 'plotTraceWayLines', icon: 'plot-crosshatch' }), Object.freeze({ id: 'strokes', label: 'plotTraceWayStrokes', icon: 'plot-strokes' }), Object.freeze({ id: 'blotches', label: 'plotTraceWayBlotches', icon: 'plot-blotches' }), Object.freeze({ id: 'veins', label: 'plotTraceWayVeins', icon: 'plot-veins' })]);
/** The way kept shading settings `d` say: none kept = off. */
export const shadeWay = (d) => (!d ? 'off' : SHADE_WAYS.some((v) => v.id === d.how) ? d.how : 'dots');
/** The dot spacing, centre to centre (mm). Until it is set it is `ofTip` of the widest dot pen: touching here and there. */
export const DOT_GAP = Object.freeze({ min: 0.5, max: 8, step: 0.1, ofTip: 0.85 });
export const dotGap = (mm, pens) => {
  const v = mm > 0 ? mm : DOT_GAP.ofTip * Math.max(...pens.map((p) => p.mm));
  return Math.min(DOT_GAP.max, Math.max(DOT_GAP.min, Math.round(v * 10) / 10));
};
const DOTS = Object.freeze({
  seed: 7,
  auto: 4,         // at most this many pens when the app picks them
  gain: 0.04,      // one more pen must bring the mix this much closer
  tones: 160,      // the spots looked at to pick them
  hue: 1.2,        // how much a pen of another hue than the spot is avoided, when a pen of the right hue is there ...
  hueNear: 25,     // ... its a*b* distance under this (none near: red, yellow and blue are free to mix)
  worth: 2,        // a dot must come this much closer (Lab) than no dot: no white dots on a white board
  keep: 0.95, keepHue: 0.6, // the error handed on, its hue part less so (no red blotches in skin)
});
const WOOD = Object.freeze({ r: 255, g: 255, b: 255 }); // nothing drawn: the lightest tone

const linear = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const screen = (v) => { const c = Math.min(1, Math.max(0, v)); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055); };
const LIN = Float64Array.from({ length: 256 }, (_, v) => linear(v));
const linOf = (c) => [linear(c.r), linear(c.g), linear(c.b)];
const labLin = (q) => { const l = labOf({ r: screen(q[0]), g: screen(q[1]), b: screen(q[2]) }); return [l.r, l.g, l.b]; };
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hueFar = (a, b) => Math.hypot(a[1] - b[1], a[2] - b[2]);
const mixed = (a, b, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);
/** Repeatable random numbers, 0 .. 1. */
function random(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Spots scattered over the pixels `i` where inside(i), none closer than `r` px to another and no room left for one more:
 *  [x, y, ...] in px, in no order. */
export function scatter(w, h, r, inside, rand = random(DOTS.seed)) {
  const todo = [];
  for (let i = 0; i < w * h; i++) if (inside(i)) todo.push(i);
  for (let i = todo.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [todo[i], todo[j]] = [todo[j], todo[i]]; }
  const cell = r / Math.SQRT2, gw = Math.ceil(w / cell) + 1, grid = new Map(), out = [], r2 = r * r;
  for (const i of todo) {
    const x = (i % w) + rand(), y = Math.floor(i / w) + rand(), cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    let free = !grid.has(cy * gw + cx);
    for (let b = Math.max(0, cy - 2); free && b <= cy + 2; b++) for (let a = Math.max(0, cx - 2); a <= Math.min(gw - 1, cx + 2); a++) {
      const k = grid.get(b * gw + a);
      if (k !== undefined && (out[k] - x) ** 2 + (out[k + 1] - y) ** 2 < r2) { free = false; break; }
    }
    if (free) { grid.set(cy * gw + cx, out.length); out.push(x, y); }
  }
  return out;
}

/** The photo's colour round (x, y), `half` px each way, in linear light. */
function toneAt({ data, width: w, height: h }, x, y, half) {
  const s = [0, 0, 0]; let n = 0;
  for (let b = Math.max(0, Math.floor(y - half)); b <= Math.min(h - 1, y + half); b++) for (let a = Math.max(0, Math.floor(x - half)); a <= Math.min(w - 1, x + half); a++) {
    const o = (b * w + a) * 4; s[0] += LIN[data[o]]; s[1] += LIN[data[o + 1]]; s[2] += LIN[data[o + 2]]; n++;
  }
  return s.map((v) => v / (n || 1));
}
/** The part of the surface dots of `mm` cover at `perMm2` dots per mm2. */
const covers = (mm, perMm2) => Math.min(0.95, (Math.PI * mm * mm * perMm2) / 4);
/** What the dots aim at: the photo as perfect pens would dot it. What is under the dots shows between them, so a photo's own black is out
 *  of reach: aimed at, every dark picture comes out all black dots. */
const aimed = (q, pens, perMm2) => mixed(q.under, q.tone, Math.max(...pens.map((p) => covers(p.mm, perMm2))));

/** The few pens of `own` ([{ hex, mm }]) whose dots, mixed two by two with each other and with what is under them, come closest to
 *  `spots` ([{ tone, under }], linear light). */
export function dotPens(spots, own, perMm2, most = DOTS.auto) {
  const step = Math.max(1, Math.floor(spots.length / DOTS.tones)), seen = spots.filter((_, i) => i % step === 0).map((q) => ({ ...q, lab: labLin(aimed(q, own, perMm2)) }));
  const pens = own.map((p) => ({ p, lin: linOf(hexToRgb(p.hex)), cov: covers(p.mm, perMm2) })), on = (q, u) => mixed(u, q.lin, q.cov);
  const near = (q, a, b) => { let d = Infinity; for (let t = 0; t <= 1; t += 0.25) d = Math.min(d, far(q.lab, labLin(mixed(a, b, t)))); return d; };
  let best = seen.map((q) => far(q.lab, labLin(q.under)));
  const out = [], sum = (a) => a.reduce((s, v) => s + v, 0);
  while (out.length < most && out.length < pens.length) {
    let pick = null;
    for (const c of pens) {
      if (out.includes(c)) continue;
      const d = seen.map((q, i) => { const e = on(c, q.under); return Math.min(best[i], near(q, q.under, e), ...out.map((o) => near(q, on(o, q.under), e))); }), cost = sum(d);
      if (!pick || cost < pick.cost) pick = { c, d, cost };
    }
    if (out.length && !(pick.cost < sum(best) * (1 - DOTS.gain))) break;
    out.push(pick.c); best = pick.d;
  }
  return out.map((c) => c.p);
}

/**
 * The dots of a traced picture. `picture` { width, height, data } as it is to look (its tones set); `labels` the traced colour at each pixel;
 * `under` by label: undefined = no dots there, null = on the bare board, '#rrggbb' = on a fill of that colour; `own` the pens that may
 * be used ([{ hex, mm }]), `chosen` their hexes (null = the app picks a few); `gapMm` the spacing (0 = dotGap's own); `mmPerPx`.
 * -> { pens: [{ hex, mm, points: [x, y, ...] px }], the lightest first, used: [hex] the pens it had, gapMm, count }.
 */
export function traceDots({ picture, labels, under, own, chosen = null, gapMm = 0, mmPerPx }) {
  const none = { pens: [], used: [], gapMm: gapMm || 0, count: 0 }, w = picture.width, h = picture.height;
  let pens = (own || []).filter((p) => hexToRgb(p.hex));
  if (chosen) pens = pens.filter((p) => chosen.includes(p.hex));
  if (!pens.length || !(mmPerPx > 0)) return none;
  const inside = (i) => under[labels[i]] !== undefined, spread = (g) => scatter(w, h, g / mmPerPx, inside);
  let gap = dotGap(gapMm, pens), pts = spread(gap), area = 0;
  for (let i = 0; i < labels.length; i++) if (inside(i)) area++;
  if (!pts.length) return { ...none, gapMm: gap };
  const beneath = under.map((u) => linOf(u ? hexToRgb(u) : WOOD));
  const look = () => Array.from({ length: pts.length / 2 }, (_, k) => {
    const x = pts[2 * k], y = pts[2 * k + 1], l = labels[Math.floor(y) * w + Math.floor(x)];
    return { x, y, l, under: beneath[l], tone: toneAt(picture, x, y, (gap * 0.45) / mmPerPx), bare: !under[l] };
  });
  const density = () => pts.length / 2 / (area * mmPerPx * mmPerPx);
  let spots = look();
  if (!chosen) {
    pens = dotPens(spots, pens, density());
    const g = dotGap(gapMm, pens); // the spacing follows the pens picked
    if (g !== gap) { gap = g; pts = spread(gap); spots = look(); }
  }
  const perMm2 = density(), dark = (p) => labOf(hexToRgb(p.hex)).r;
  pens.sort((a, b) => dark(b) - dark(a));
  // what a spot looks like with each pen's dot on it, by what is under it; the last choice is no dot
  const sets = beneath.map((u) => [...pens.map((p) => ({ own: labLin(linOf(hexToRgb(p.hex))), lin: mixed(u, linOf(hexToRgb(p.hex)), covers(p.mm, perMm2)) })), { own: labLin(u), lin: u }].map((c) => ({ ...c, lab: labLin(c.lin) })));
  const cell = (2 * gap) / mmPerPx, gw = Math.ceil(w / cell) + 1, cells = new Map(), left = spots.map(() => [0, 0, 0]), done = new Uint8Array(spots.length);
  const cellOf = (q) => Math.floor(q.y / cell) * gw + Math.floor(q.x / cell);
  spots.forEach((q, k) => { const c = cellOf(q); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(k); });
  const points = pens.map(() => []), full = Math.max(...pens.map((p) => covers(p.mm, perMm2)));
  spots.forEach((q, k) => { // scattered in no order: the error wanders, no stripes
    done[k] = 1;
    const want = aimed(q, pens, perMm2).map((v, i) => Math.min(1.3, Math.max(-0.3, v + left[k][i]))), lab = labLin(want), self = labLin(q.tone), set = sets[q.l];
    const match = Math.max(0, 1 - Math.min(...set.slice(0, -1).map((c) => hueFar(c.own, self))) / DOTS.hueNear); // 1: a pen of this very hue
    let pick = 0, bd = Infinity;
    set.forEach((c, i) => { const d = (i < pens.length ? DOTS.worth : 0) + far(lab, c.lab) + DOTS.hue * full * match * hueFar(c.own, self); if (d < bd) { bd = d; pick = i; } });
    if (pick < pens.length) points[pick].push(q.x, q.y);
    const err = want.map((v, i) => v - set[pick].lin[i]), grey = 0.2126 * err[0] + 0.7152 * err[1] + 0.0722 * err[2], hue = 1 - (1 - DOTS.keepHue) * match;
    const near = [], c0 = cellOf(q); let sum = 0;
    for (const dy of [-gw, 0, gw]) for (const dx of [-1, 0, 1]) for (const j of cells.get(c0 + dy + dx) || []) {
      const d2 = (spots[j].x - q.x) ** 2 + (spots[j].y - q.y) ** 2;
      if (!done[j] && d2 <= cell * cell) { near.push([j, 1 / d2]); sum += 1 / d2; }
    }
    for (const [j, f] of near) for (let i = 0; i < 3; i++) left[j][i] += (DOTS.keep * (grey + hue * (err[i] - grey)) * f) / sum;
  });
  const out = pens.map((p, i) => ({ hex: p.hex, mm: p.mm, points: points[i] })).filter((p) => p.points.length);
  return { pens: out.map((p) => ({ ...p, kind: 'dots' })), used: pens.map((p) => p.hex), gapMm: gap, count: out.reduce((n, p) => n + p.points.length / 2, 0) };
}
