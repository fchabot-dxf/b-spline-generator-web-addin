/**
 * stone-fills (Fred 2026-12-31): adding the fill motifs (ORNAMENT_MOTIFS fit 'clip') and the outline faces (QUOIN_PARAMS.face
 * stepped / sunk_panel / pulvinated / boss) must not move a single EXISTING motif or face. Pinned on the code BEFORE the
 * fills (origin/main 904fae36; PIN=1 re-pins tests/fixtures/stone-fills-pin.json):
 *   - ornamentCutIn of every motif that existed then, both reliefs, both profiles, on a square, an oblong strip, a slanted
 *     trapezoid, a curve wedge and a keystone (the fits: fixed / follow / warp / outline);
 *   - quoinTopHeight of every face that existed then (plain, tooled, rock, pillow, diamond, motif) under every edge, on the
 *     same five stones.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ornamentCutIn } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornaments.js';
import { quoinTopHeight } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-profile.js';

const PINNED = 'tests/fixtures/stone-fills-pin.json';
const pinning = process.env.PIN === '1';
let pinned = {};
try { pinned = JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { /* first pin */ }
const check = (key, value) => {
  if (pinning) { pinned[key] = value; writeFileSync(PINNED, JSON.stringify(pinned, null, 1) + '\n'); }
  expect(value, key).toBe(pinned[key]);
};
const sha = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);

const arc = (C, R, t0, t1, n) => Array.from({ length: n + 1 }, (_, k) => { const t = t0 + ((t1 - t0) * k) / n; return { x: C.x + R * Math.sin(t), y: C.y - R * Math.cos(t) }; });
const tk = 0.18, xt = 2.25 * Math.tan(tk);
const PIN_SHAPES = Object.freeze({
  square: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
  strip: [{ x: 0, y: 0 }, { x: 2.4, y: 0 }, { x: 2.4, y: 0.5 }, { x: 0, y: 0.5 }],
  trapezoid: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.6, y: 0.9 }, { x: 0, y: 0.9 }],
  wedge: [...arc({ x: 0, y: 2.6 }, 2.6, -0.2, 0.2, 12), ...arc({ x: 0, y: 2.6 }, 1.8, 0.2, -0.2, 12)],
  keystone: [{ x: -xt, y: 0 }, { x: xt, y: 0 }, ...arc({ x: 0, y: 2.25 }, 1.4, tk, -tk, 10)],
});
const grid = (P, n, f) => {
  const xs = P.map((p) => p.x), ys = P.map((p) => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, out = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(+f(x0 + ((i + 0.5) / n) * w, y0 + ((j + 0.5) / n) * h).toFixed(7));
  return out;
};
const UP = { x: 0, y: -1 };
// the motifs and faces that existed before the fills (the pin's own list: a new entry is not pinned here)
const OLD_MOTIFS = ['leaf_cross', 'tudor_rose', 'quatrefoil', 'bold_rosette', 'rosette', 'lozenge', 'fleur_cross', 'five_petal', 'bead', 'bead_reel',
  'sawtooth', 'egg_dart', 'bead_border', 'layered_daisy', 'whirl_rosette', 'four_scrolls', 'palmette', 'four_flowers', 'acanthus_rosette'];
const OLD_FACES = ['plain', 'tooled', 'rock', 'pillow', 'diamond', 'motif'];
const EDGES = ['square', 'chamfer', 'bevel', 'round', 'vjoint'];
const SET = { reliefIn: 0.125, reliefMaxIn: 0.25 };

describe('every motif from before the fills cuts exactly as before', () => {
  for (const id of OLD_MOTIFS) {
    it(id, () => {
      for (const [name, P] of Object.entries(PIN_SHAPES)) {
        const rows = [];
        for (const relief of ['raised', 'incised']) for (const profile of ['rounded', 'beveled']) rows.push(grid(P, 24, (x, y) => ornamentCutIn({ id, relief, profile, up: UP }, P, x, y)));
        check(`motif ${id} ${name}`, sha(rows));
      }
    });
  }
});

describe('every quoin face from before the fills lays exactly as before', () => {
  for (const face of OLD_FACES) {
    it(face, () => {
      for (const [name, P] of Object.entries(PIN_SHAPES)) {
        const rows = [];
        for (const edge of EDGES) {
          const brick = { id: `q-${name}`, polygon: P, heightOffset: 0.03, quoinLook: { edge, edgeIn: 0.05, face, motif: 'quatrefoil' } };
          rows.push(grid(P, 24, (x, y) => quoinTopHeight(x, y, brick, SET, 7)));
        }
        check(`face ${face} ${name}`, sha(rows));
      }
    });
  }
});
