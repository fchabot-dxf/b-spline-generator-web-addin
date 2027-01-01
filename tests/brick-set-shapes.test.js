/**
 * Brick set shapes (owner 2026-12-28: "Grey and white yes diff", picked C off .evidence/brick-set-shapes/sheet_pairs_wear0.png):
 * a NEW board (brickSettings.setShapes 2, core/state.js DEFAULT) carves White rocks as round river rocks (a round dome, no
 * ridges) and Grey stone as a level split slab leaning its own seeded way -- core/bricks/library.js SET_SHAPES, read by the
 * one resolver shapedSet. At Wear 0 a set shows its shape only (the grain is the Wear), so the two now differ there.
 * A SAVED board (no setShapes) keeps today's: MIGRATIONS 'set-shapes-v1' writes 1 = the sets as declared (pinned below:
 * tests/fixtures/brick-set-shapes-saved.json, taken on the code before the change; PIN=1 re-pins; the saved masks re-pinned on
 * frame-accent-lift: a saved board also opens on the new brick heights, MIGRATIONS 'new-brick-heights', Fred 2026-12-29).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

// a real-shaped photo detail (the adapter's [-1, 1] high-pass value): each set's photos differ, each brick reads its own sample
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn((setId) => (x, y, b) => {
    const n = [...`${setId}:${(b && b.sampleId) || ''}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
    return Math.sin(x * (23 + n % 29) + n) * Math.cos(y * (19 + n % 31) - n);
  }),
}));

import { runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { BRICK_GEN_ATTR, brickDepth, elementEdgeRadius } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { BRICK_SETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { brickTopHeight } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-profile.js';
import { pascalLike, layBoard } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/brick-set-shapes-saved.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const digest = (a) => createHash('sha1').update(Buffer.from(Float32Array.from(a, (v) => Math.round(v * 1e6) / 1e6).buffer)).digest('hex').slice(0, 16);
const clone = (o) => JSON.parse(JSON.stringify(o));
const G = { W: 5, H: 5, nx: 201, nz: 201 }; // 0.025 in

let roots = [];
afterEach(() => { roots.forEach((r) => r.remove()); roots = []; });
/** The wall's pieces on layer 'W', DOM-shaped as drawn (set `setId`, the lay's seed `seed`). */
function drawWall(bricks, setId, seed = 1) {
  const root = document.createElement('div');
  bricks.forEach((b, k) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    for (const [a, v] of [['data-layer', 'W'], [BRICK_GEN_ATTR, '1'], ['data-brick', 'wall'], ['data-brick-set', String(setId)], ['data-brick-seed', String(seed)],
      ['data-brick-id', `wall${k}`], ['data-brick-height-offset', String(b.heightOffset || 0)], ...(b.sampleId ? [['data-brick-sample', b.sampleId]] : [])]) poly.setAttribute(a, v);
    root.appendChild(poly);
  });
  document.body.appendChild(root); roots.push(root);
  return { _sketchLayer: { node: root } };
}
/** The app's mask for a board's wall (stamp-mask-manager.js brickMaskOptions, the pass depth brickDepth). */
async function maskOf(s, bricks, setId, seed = 1) {
  return rasterizeBrickHeightMask(drawWall(bricks, setId, seed), { id: 'W', depth: brickDepth(s) }, G.nx, G.nz, G.W, G.H, brickMaskOptions(s));
}
const PATTERN = { 3: 'fieldstone', 5: 'coursed_rubble' };
const wallOf = (s) => layBoard(s, { templateId: null, W: G.W, H: G.H }).bricks;

describe('a saved White rocks / Grey stone board keeps its set shapes (MIGRATIONS set-shapes-v1; the new brick heights)', () => {
  for (const setId of [3, 5]) {
    for (const model of ['legacy', 'stand']) {
      it(`set ${setId}, ${model} board: the mask as pinned`, async () => {
        // a board saved before the set shapes: no setShapes (a stand board too: saved between the two changes)
        // general-size (Fred 2027-01-01, re-pinned): the board's ONE brick size, the 1 1/4 in its wall laid at -- the Soldier frame
        // a null preset lays takes it too (it was 0.4 in, pascalLike's frame), so the wall's region and its count moved
        const p = { brickSettings: pascalLike({ pattern: PATTERN[setId], frameBandPreset: null, setIds: { wall: setId, frame: 4, brush: 4, raisedBrush: 4 },
          brickSizeIn: 1.25, ...(model === 'stand' ? { heightModel: 'stand', topRoundIn: 0.01, wearIn: 0 } : {}) }) };
        delete p.brickSettings.sizeByElement;
        runMigrations(p);
        const s = p.brickSettings;
        const bricks = wallOf(s);
        expect(bricks.length).toBeGreaterThan(4);
        const m = await maskOf(s, bricks, setId);
        expect(s.setShapes).toBe(1);
        check(`saved set ${setId} ${model}`, `${bricks.length}:${digest(m.body)}`);
      });
    }
  }
  it('every set\'s top, as declared (no shape fields of the new kind): brickTopHeight byte-identical', () => {
    const poly = [...Array(7)].map((_, i) => ({ x: 0.5 * Math.cos(i * 2 * Math.PI / 7), y: 0.4 * Math.sin(i * 2 * Math.PI / 7) }));
    for (const set of BRICK_SETS) {
      const b = { id: `p${set.id}`, polygon: poly, heightOffset: 0 };
      const v = [];
      for (let y = -0.38; y <= 0.38; y += 0.04) for (let x = -0.48; x <= 0.48; x += 0.04) v.push(brickTopHeight(x, y, b, set, 3, null));
      check(`top set ${set.id}`, digest(v));
    }
  });
});

describe('a new board: White rocks round river rocks, Grey stone a leaning split slab (owner 2026-12-28, pick C)', () => {
  const fresh = (setId, over = {}) => ({ ...clone(DEFAULT.brickSettings), pattern: PATTERN[setId], frameBandPreset: null,
    setIds: { wall: setId, frame: 1, brush: 1, raisedBrush: 1 }, ...over });

  it('a new board carries setShapes 2; a loaded board without it gets 1', () => {
    expect(DEFAULT.brickSettings.setShapes).toBe(2);
    const p = { brickSettings: pascalLike({}) };
    runMigrations(p);
    expect(p.brickSettings.setShapes).toBe(1);
    const q = { brickSettings: { ...pascalLike({}), setShapes: 2 } };
    runMigrations(q);
    expect(q.brickSettings.setShapes).toBe(2);
  });

  it('at Wear 0, White rocks and Grey stone carve differently on the same stones', async () => {
    const rocks = fresh(3), stone = fresh(5);
    expect(rocks.surfaceWear).toBe(0); // (wear-general: the board's one Wear)
    const bricks = wallOf(rocks);
    expect(digest((await maskOf(stone, bricks, 5)).body)).not.toBe(digest((await maskOf(rocks, bricks, 3)).body));
  });

  it('a White rock stands domed: its crown 0.35 x 0.125 in over its rim, at Wear 0', async () => {
    const rocks = fresh(3);
    const bricks = wallOf(rocks);
    const m = await maskOf(rocks, bricks, 3);
    const H = brickDepth(rocks);
    const inStone = [...m.body].map((v, k) => (m.isStamped[k] ? v * H : null)).filter((v) => v !== null).sort((a, b) => a - b);
    const span = inStone[Math.floor(inStone.length * 0.98)] - inStone[Math.floor(inStone.length * 0.3)];
    expect(span).toBeGreaterThan(0.025); // as declared today (crown 0.1): 0.0154 measured
  });

  it('a round dome has no ridges: around a stone, its top is smooth where the plain dome creases at the corners', () => {
    const poly = [...Array(7)].map((_, i) => ({ x: 0.5 * Math.cos(i * 2 * Math.PI / 7), y: 0.5 * Math.sin(i * 2 * Math.PI / 7) }));
    const b = { id: 1, polygon: poly };
    const roughness = (hp) => {
      const set = { reliefIn: 0.1, heightProfile: hp };
      const v = []; for (let a = 0; a < 720; a++) { const t = a * Math.PI / 360; v.push(brickTopHeight(0.25 * Math.cos(t), 0.25 * Math.sin(t), b, set, 1)); }
      let worst = 0; for (let k = 0; k < v.length; k++) worst = Math.max(worst, Math.abs(v[(k + 1) % v.length] - 2 * v[k] + v[(k + v.length - 1) % v.length]));
      return worst;
    };
    const plain = roughness({ crown: 0.35 });
    const round = roughness({ crown: 0.35, crownRound: true });
    expect(plain).toBeGreaterThan(1e-4); // the ridges: a kink at each corner's diagonal
    expect(round).toBeLessThan(plain / 10);
  });

  it('a Grey stone leans its own seeded way: the same stones on another seed carve differently, at Wear 0', async () => {
    const stone = fresh(5);
    const bricks = wallOf(stone);
    expect(digest((await maskOf(stone, bricks, 5, 2)).body)).not.toBe(digest((await maskOf(stone, bricks, 5, 1)).body));
  });

  it('the shoulder a new board starts from is the shape\'s own (White rocks soft 0.08 in, Grey stone crisp 0.02 in)', () => {
    expect(elementEdgeRadius(fresh(3), 'wall')).toBeCloseTo(0.08, 9);
    expect(elementEdgeRadius(fresh(5), 'wall')).toBeCloseTo(0.02, 9);
    expect(elementEdgeRadius({ ...fresh(3), setShapes: 1 }, 'wall')).toBeCloseTo(0.05, 9); // a saved board: the set as declared
  });
});
