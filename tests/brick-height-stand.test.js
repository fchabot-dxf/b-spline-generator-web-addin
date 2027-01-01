/**
 * Bricks' height model 'stand' (owner 2026-12-27, approved: "height should move grout too, and grout depth is grout depth";
 * "That doesn't make sense to link height and wear, what if there no wear"). brickSettings.heightModel 'stand' (core/state.js,
 * NEW boards): Height (reliefIn) = how far the bricks AND their grout stand above the surface; the joints sit Grout depth
 * below the brick tops (Flush: at them); each brick's top rounds over topRoundIn and its wear (photo detail) is wearIn,
 * inches of their own that never scale with the Height. 'Wall sits' (brickTopMode 'flat' | 'smooth' | 'organic',
 * core/bricks/library.js WALL_SITS) says what surface they stand on. Every brick pass is SET over that surface, never added
 * onto earlier bricks, so two overlapping brick layers no longer stack.
 * A SAVED board has no heightModel: MIGRATIONS 'brick-height-legacy' writes 'legacy' (today's maths), then 'new-brick-heights'
 * (Fred 2026-12-29, "Tout seuls a l'ouverture" -- the owner's override of AGENTS.md rule 3) moves it onto 'stand' with the
 * rest of the new-board height set (tests/fixtures/brick-height-legacy.json: taken on the code before the model, the saved
 * boards re-pinned on frame-accent-lift; PIN=1 re-pins).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

// a real-shaped photo detail (the adapter's [-1, 1] high-pass value), so a brick's wear is on the record in every mask;
// `photo.perSample` (the seed / set rows): each set's photos differ and each brick reads its own sample, as the adapter does
const photo = vi.hoisted(() => ({ perSample: false }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn((setId) => (x, y, b) => {
    if (!photo.perSample) return Math.sin(x * 37.1) * Math.cos(y * 41.3);
    const n = [...`${setId}:${(b && b.sampleId) || ''}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
    return Math.sin(x * (23 + n % 29) + n) * Math.cos(y * (19 + n % 31) - n);
  }),
}));

import { runMigrations, MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { BRICK_GEN_ATTR, brickDepth } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { applyStampLayers } from '../bspline-frame-builder/b-spline-gen/html/core/engine/apply-stamp-layers.js';
import { _collectStampPasses } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { brickPassFieldsOf } from '../bspline-frame-builder/b-spline-gen/html/core/stamp/pass-fields.js';
import { fitPlane } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/plane-fit.js';
import { brickSetById } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/index.js';
import { pascalLike, layBoard } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const PINNED = 'tests/fixtures/brick-height-legacy.json';
const pinned = (() => { try { return JSON.parse(readFileSync(PINNED, 'utf8')); } catch (_) { return {}; } })();
const got = {};
const check = (key, value) => {
  got[key] = value;
  if (process.env.PIN === '1') { writeFileSync(PINNED, JSON.stringify({ ...pinned, ...got }, null, 1) + '\n'); return; }
  expect(value, key).toBe(pinned[key]);
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const saved = (over) => { const p = { brickSettings: pascalLike(over) }; runMigrations(p); return p.brickSettings; };
const digest = (a) => createHash('sha1').update(Buffer.from(Float32Array.from(a, (v) => Math.round(v * 1e6) / 1e6).buffer)).digest('hex').slice(0, 16);

const grid = (W, H, spacing) => ({ W, H, nx: Math.round(W / spacing) + 1, nz: Math.round(H / spacing) + 1 });
/** A hilly terrain in inches, never planar under a brick (row j = y H(1 - j/(nz-1)), as the rasterizer reads the grid). */
const hills = ({ nx, nz }, amp = 0.15) => {
  const t = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) t[j * nx + i] = 0.4 + amp * Math.sin(i * 0.09) * Math.cos(j * 0.11) + 0.0015 * i;
  return t;
};
const flatGround = ({ nx, nz }) => new Float32Array(nx * nz).fill(0.4);

let roots = [];
afterEach(() => { roots.forEach((r) => r.remove()); roots = []; delete window.svgEditor; });

/** The board's pieces on their region layers (wall 'W', frame 'F'; `layers` maps a kind to another id), DOM-shaped as drawn. */
function drawPieces(laid, layers = { wall: 'W', frame: 'F' }) {
  const root = document.createElement('div');
  laid.forEach(({ b, kind, setId }, k) => {
    for (const layerId of [].concat(layers[kind] || [])) {
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
      for (const [a, v] of [['data-layer', layerId], [BRICK_GEN_ATTR, '1'], ['data-brick', kind], ['data-brick-set', String(setId)],
        ['data-brick-seed', '1'], ['data-brick-id', `${kind}${k}`], ['data-brick-height-offset', String(b.heightOffset || 0)],
        ...(b.sampleId ? [['data-brick-sample', b.sampleId]] : [])]) poly.setAttribute(a, v);
      root.appendChild(poly);
    }
  });
  document.body.appendChild(root);
  roots.push(root);
  return { _sketchLayer: { node: root } };
}
const piecesOf = (s, r) => [...r.bricks.map((b) => ({ b, kind: 'wall', setId: s.setIds.wall })), ...r.frameBricks.map((b) => ({ b, kind: 'frame', setId: s.setIds.frame }))];

/** The app's path for a board's bricks: each region layer's mask (stamp-mask-manager.js brickMaskOptions, brickDepth), the
 *  passes rebuild.js builds from them (_collectStampPasses), stamped over `terrain` (applyStampLayers). */
async function stamp(s, laid, g, terrain, layers, defaults = {}) {
  const editor = drawPieces(laid, layers);
  const ids = [...new Set(Object.values(layers || { wall: 'W', frame: 'F' }).flat())];
  const depth = brickDepth(s);
  const edLayers = [];
  for (const id of ids) {
    const mask = await rasterizeBrickHeightMask(editor, { id, depth }, g.nx, g.nz, g.W, g.H, brickMaskOptions(s));
    const fields = brickPassFieldsOf(s);
    edLayers.push({ id, name: id, carve: true, visible: true, _brickMask: mask, _brickDepth: depth, ...(Object.keys(fields).length ? { _brickPassFields: fields } : {}) });
  }
  window.svgEditor = { _layers: edLayers };
  const z = applyStampLayers(terrain, _collectStampPasses(g.nx, g.nz), g.nx, g.nz, defaults);
  return { z, masks: edLayers.map((l) => l._brickMask) };
}

/** A new board (core/state.js DEFAULT) on Set 1, its wall only, laid on a W x H rectangle. */
function newBoard(over = {}) {
  const s = { ...clone(DEFAULT.brickSettings), setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPreset: null, ...over };
  return s;
}
const pointOf = (g, k) => ({ x: (k % g.nx) / (g.nx - 1) * g.W, y: g.H * (1 - Math.floor(k / g.nx) / (g.nz - 1)) });
const inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
const edgeDist = (p, poly) => Math.min(...poly.map((a, i) => { const b = poly[(i + 1) % poly.length]; const dx = b.x - a.x, dy = b.y - a.y; const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); }));
/** Per brick: its grid points deeper than `inset` inside it (the plateau, past the shoulder). */
function plateaus(g, laid, inset) {
  const out = laid.map(() => []);
  for (let k = 0; k < g.nx * g.nz; k++) {
    const p = pointOf(g, k);
    const n = laid.findIndex(({ b }) => inside(p, b.polygon));
    if (n >= 0 && edgeDist(p, laid[n].b.polygon) > inset) out[n].push(k);
  }
  return out.filter((ks) => ks.length >= 6);
}
/** The joint points: in no brick, with a brick within `reach` on both sides along x or along y. */
function jointPoints(g, laid, reach) {
  const inAny = (p) => laid.some(({ b }) => inside(p, b.polygon));
  const out = [];
  for (let k = 0; k < g.nx * g.nz; k++) {
    const p = pointOf(g, k);
    if (inAny(p)) continue;
    const x = inAny({ x: p.x + reach, y: p.y }) && inAny({ x: p.x - reach, y: p.y });
    const y = inAny({ x: p.x, y: p.y + reach }) && inAny({ x: p.x, y: p.y - reach });
    if (x || y) out.push(k);
  }
  return out;
}
const std = (a) => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
/** Max residual of z over ks against the best plane through them (grid units). */
const planeResidual = (g, ks, z) => {
  const pl = fitPlane(ks.map((k) => ({ x: k % g.nx, y: Math.floor(k / g.nx), z: z[k] })));
  return Math.max(...ks.map((k) => Math.abs(pl.eval(k % g.nx, Math.floor(k / g.nx)) - z[k])));
};

// general-size (Fred 2027-01-01, re-pinned): a saved board's per-element size and joint fold into the board's one (the Wall's,
// else the frame's: this Pascal-like board lays every brick at the frame's 0.4 in, its joints at the Wall's depth / profile)
describe('a saved board opens on the stand model (MIGRATIONS brick-height-legacy, then new-brick-heights)', () => {
  const g = grid(4, 6, 0.05);
  const cases = {
    'pascal organic': {},
    'pascal flat': { brickTopMode: 'flat' },
    // item 10 (bricks-ui-cleanup, 2027-01-01): Lift (zOffset) and Overall % (strength) are inert at read time -- re-pinned after
    // measuring that this board now stamps exactly the same board without them (flat + recessed grout alone: 3d58f510c2e58c52,
    // 24c32a1284013bf3 after the merge with batch-0101f -- its general-size / accent-lift heights)
    'pascal recessed + lift + strength': { brickTopMode: 'flat', zOffset: 0.05, strength: 0.8,
      groutDepthByElement: { wall: 0.04, frame: 0.03, brush: null }, groutProfileByElement: { wall: 'recessed', frame: 'recessed', brush: null } },
    'pascal carved flush': { invert: true, groutProfileByElement: { wall: 'flush', frame: 'flush', brush: null } },
  };
  for (const [name, over] of Object.entries(cases)) {
    it(`${name}: the stamped heights as pinned`, async () => {
      const s = saved(over);
      const laid = piecesOf(s, layBoard(s));
      const { z } = await stamp(s, laid, g, hills(g));
      check(name, digest(z));
      expect(s.heightModel).toBe('stand');
    });
  }
  // bricks-ui-cleanup item 14 (2027-01-01): "Bricks are: Raised | Carved" went -- the Height is signed. A board at Height
  // -0.065 (no toggle) stamps EXACTLY what the Carved board (invert + 0.065) stamped: the pin above, taken before the change
  it('a signed Height -0.065 (no Raised | Carved toggle) stamps the pinned Carved board\'s heights', async () => {
    const s = saved({ reliefIn: -0.065, groutProfileByElement: { wall: 'flush', frame: 'flush', brush: null } });
    expect(s.invert).toBe(false); // (the helper's saved board: the toggle off, the sign on the Height)
    const laid = piecesOf(s, layBoard(s));
    const { z } = await stamp(s, laid, g, hills(g));
    expect(digest(z)).toBe(pinned['pascal carved flush']);
  });
  it('two overlapping region layers on a saved board: as pinned (the stand model sets each pass, never stacks)', async () => {
    const s = saved({ zOffset: 0.1 });
    const laid = piecesOf(s, layBoard(s));
    const { z } = await stamp(s, laid, g, hills(g), { wall: ['W', 'W2'], frame: 'F' });
    check('pascal overlap lift', digest(z));
  });
});

describe('MIGRATIONS brick-height-legacy and the new-board defaults', () => {
  it('a saved board (no heightModel) reads legacy first, then opens standing; a new board stands, Smooth, rounding 0.01, no wear', () => {
    const ids = MIGRATIONS.map((m) => m.id);
    expect(ids.indexOf('new-brick-heights')).toBeGreaterThan(ids.indexOf('brick-height-legacy'));
    const own = { brickSettings: pascalLike() };
    MIGRATIONS.find((m) => m.id === 'brick-height-legacy').apply(own);
    expect(own.brickSettings.heightModel).toBe('legacy');
    expect(saved().heightModel).toBe('stand');
    const p = { brickSettings: clone(DEFAULT.brickSettings) };
    runMigrations(p);
    expect(p.brickSettings.heightModel).toBe('stand');
    expect([DEFAULT.brickSettings.brickTopMode, DEFAULT.brickSettings.topRoundIn, DEFAULT.brickSettings.surfaceWear]).toEqual(['smooth', 0.01, 0]); // (wear-general: its wear is the board's one Wear)
  });
});

describe('a new board: Height = the bricks and their grout above the surface', () => {
  const g = grid(4, 3, 0.011);
  const recessed = (depthIn) => ({ groutDepthByElement: { wall: depthIn, frame: depthIn, brush: null }, groutProfileByElement: { wall: 'recessed', frame: 'recessed', brush: null } });
  // the board's wall and its brick frame, both on one layer
  const allPieces = (s) => piecesOf(s, layBoard(s, { templateId: null, W: g.W, H: g.H }));
  const ONE = { wall: 'W', frame: 'W' };
  // Set 1's own shape over its plateau, in its own inches (editor-brick-height-mask.js standSet): its crown dome (owner
  // 2026-12-27: Wear 0 = the set's shape only, no grain)
  const S1 = brickSetById(1);
  const FACE_IN = S1.reliefIn * S1.heightProfile.crown;

  it('Follow terrain: every brick top stands Height above the terrain under it, within its own face', async () => {
    for (const H of [0.03, 0.08]) {
      const s = newBoard({ brickTopMode: 'organic', reliefIn: H, ...recessed(0.04) });
      const laid = allPieces(s);
      const t = hills(g);
      const { z } = await stamp(s, laid, g, t, ONE);
      const ks = plateaus(g, laid, 0.06).flat();
      expect(ks.length).toBeGreaterThan(2000);
      const off = ks.map((k) => z[k] - t[k] - H);
      expect(Math.max(...off.map(Math.abs)), `H ${H}`).toBeLessThanOrEqual(FACE_IN + 1e-4);
    }
  });

  it('the joints sit Grout depth below the brick tops (Recessed), at them (Flush)', async () => {
    const t = hills(g);
    const s = newBoard({ brickTopMode: 'organic', reliefIn: 0.08, ...recessed(0.05) });
    const laid = allPieces(s);
    const js = jointPoints(g, laid, 0.03);
    expect(js.length).toBeGreaterThan(200);
    const { z } = await stamp(s, laid, g, t, ONE);
    for (const k of js) expect(z[k] - t[k]).toBeCloseTo(0.08 - 0.05, 5);
    const f = newBoard({ brickTopMode: 'organic', reliefIn: 0.08, groutProfileByElement: { wall: 'flush', frame: 'flush', brush: null } });
    const { z: zf } = await stamp(f, laid, g, t, ONE);
    for (const k of js) expect(zf[k] - t[k]).toBeCloseTo(0.08, 5);
  });

  it('no wear: each brick top is its set\'s own shape (the crown); wear adds inches of its own; neither scales with the Height', async () => {
    const t = flatGround(g);
    const tops = async (over) => {
      const s = newBoard({ brickTopMode: 'organic', ...over });
      const laid = allPieces(s);
      const { z } = await stamp(s, laid, g, t, ONE);
      return plateaus(g, laid, 0.06).map((ks) => std(ks.map((k) => z[k])));
    };
    const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
    const plain03 = await tops({ reliefIn: 0.03, surfaceWear: 0 });
    const plain = await tops({ reliefIn: 0.08, surfaceWear: 0 });
    expect(plain.length).toBeGreaterThan(10);
    expect(Math.max(...plain)).toBeLessThan(FACE_IN); // the set's own crown, never more
    expect(Math.abs(median(plain) - median(plain03))).toBeLessThan(1e-4);
    const worn03 = await tops({ reliefIn: 0.03, surfaceWear: 0.5 });
    const worn08 = await tops({ reliefIn: 0.08, surfaceWear: 0.5 });
    expect(median(worn08)).toBeGreaterThan(median(plain) + 0.004); // the wear shows
    expect(Math.abs(median(worn08) - median(worn03))).toBeLessThan(1e-4); // and never scales with the Height
  });

  it('Height moves the whole wall: every brick and joint point rises by the Height change, nothing else moves', async () => {
    const t = hills(g);
    const at = async (H) => { const s = newBoard({ brickTopMode: 'organic', reliefIn: H, surfaceWear: 0.25, ...recessed(0.03) }); return stamp(s, allPieces(s), g, t, ONE); };
    const a = await at(0.03), b = await at(0.08);
    let moved = 0;
    for (let k = 0; k < g.nx * g.nz; k++) {
      if (!a.masks[0].isStamped[k]) { expect(b.z[k]).toBe(a.z[k]); continue; }
      expect(b.z[k] - a.z[k]).toBeCloseTo(0.05, 5);
      moved++;
    }
    expect(moved).toBeGreaterThan(g.nx * g.nz * 0.5);
  });

  it('two overlapping brick layers: the wall stands once (Height), never twice', async () => {
    const t = hills(g);
    const s = newBoard({ brickTopMode: 'organic', reliefIn: 0.08 });
    const laid = allPieces(s);
    const { z } = await stamp(s, laid, g, t, { wall: ['W', 'W2'], frame: ['W', 'W2'] });
    const ks = plateaus(g, laid, 0.06).flat();
    expect(Math.max(...ks.map((k) => Math.abs(z[k] - t[k] - 0.08)))).toBeLessThanOrEqual(FACE_IN + 1e-4);
  });

  it('Cover (a new board, Over features below) with stand: the art below stops showing under the bricks; Add: they stand on it', async () => {
    // merge of layer-surface-follow (texture-cover-choice's Cover) and brick-height-follows-size ('stand'): the heights arrive
    // with 0.05 in of art over the terrain everywhere (shared artDelta, `reference` = the terrain, as the late call passes them)
    const t = hills(g), art = 0.05;
    const run = async (cover) => {
      const s = newBoard({ brickTopMode: 'organic', reliefIn: 0.08, cover });
      const laid = allPieces(s);
      const r = await stamp(s, laid, g, t.map((v) => v + art), ONE, { artDelta: new Float32Array(g.nx * g.nz).fill(art), reference: t });
      return { z: r.z, ks: plateaus(g, laid, 0.06).flat(), s };
    };
    const add = await run(false), cov = await run(true);
    expect(add.ks.length).toBeGreaterThan(2000);
    expect(Math.max(...add.ks.map((k) => Math.abs(add.z[k] - t[k] - art - 0.08)))).toBeLessThanOrEqual(FACE_IN + 1e-4);
    expect(Math.max(...cov.ks.map((k) => Math.abs(cov.z[k] - t[k] - 0.08)))).toBeLessThanOrEqual(FACE_IN + 1e-4);
  });

  it('Wall sits Smooth: each brick top far closer to a plane than Follow terrain on the same hills; Flat tiles: planes', async () => {
    const t = hills(g, 0.3);
    const res = async (mode, ground = t) => {
      const s = newBoard({ brickTopMode: mode, reliefIn: 0.08 });
      const laid = allPieces(s);
      const { z } = await stamp(s, laid, g, ground, ONE);
      return plateaus(g, laid, 0.06).map((ks) => planeResidual(g, ks, z));
    };
    const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
    // the bricks' own shape (the crown) on level ground: what a plane under each brick leaves
    const face = median(await res('flat', flatGround(g)));
    const follow = median(await res('organic')), smooth = median(await res('smooth')), flat = median(await res('flat'));
    expect(follow).toBeGreaterThan(face + 0.004);
    expect(smooth - face).toBeLessThan((follow - face) * 0.5);
    expect(flat).toBeLessThan(face + 0.0005); // a plane + the brick's own face
  });

  // advisor 2026-12-27 (test nodes, batch fe2c62d2: three seeds, three canvases, ONE heights hash; White rocks carved as Grey
  // stone): a stand brick keeps its set's own shape (the crown) on top of the Height, and its grain -- each brick its own
  // photo sample -- comes from the Wear alone (owner 2026-12-27: "Forme du jeu seulement")
  describe('each brick keeps its set\'s shape; its grain is the Wear', () => {
    afterEach(() => { photo.perSample = false; });
    const wallOf = (s) => layBoard(s, { templateId: null, W: g.W, H: g.H }).bricks.map((b) => ({ b, kind: 'wall', setId: s.setIds.wall }));
    const heightsOf = async (s, laid) => digest((await stamp(s, laid, g, flatGround(g), ONE)).z);
    const setOf = (id) => ({ setIds: { wall: id, frame: id, brush: id, raisedBrush: id } });

    it('two seeds (same bricks, other photo samples) carve different heights when worn; at Wear 0, no grain: the same', async () => {
      photo.perSample = true;
      const worn = { surfaceWear: 0.5 }; // (wear-general: the board's one Wear; its depth 0.02 in)
      const a = newBoard({ seed: 1, ...worn }), b = newBoard({ seed: 77, ...worn });
      const la = wallOf(a), lb = wallOf(b);
      // the seed re-picks the samples, not the bricks: the same polygons, other samples (as the matrix's seed rows)
      expect(lb.map(({ b: x }) => x.polygon)).toEqual(la.map(({ b: x }) => x.polygon));
      expect(lb.map(({ b: x }) => x.sampleId)).not.toEqual(la.map(({ b: x }) => x.sampleId));
      expect(await heightsOf(b, lb)).not.toBe(await heightsOf(a, la));
      const a0 = newBoard({ seed: 1 }), b0 = newBoard({ seed: 77 });
      expect(await heightsOf(b0, lb)).toBe(await heightsOf(a0, la));
    });

    it('a set\'s crown at Wear 0: White rocks domed, otherwise than red brick and than Grey stone; as declared (one shape), only worn', async () => {
      photo.perSample = true;
      const rocks = newBoard(setOf(3));
      const laid = wallOf(rocks);
      const as = (id) => laid.map((p) => ({ ...p, setId: id }));
      expect(rocks.surfaceWear).toBe(0);
      // the dome: each rock's plateau is not flat (0.125 x 0.1 in of crown)
      const { z } = await stamp(rocks, laid, g, flatGround(g), ONE);
      const tops = plateaus(g, laid, 0.06).map((ks) => std(ks.map((k) => z[k])));
      const median = (v) => [...v].sort((x, y) => x - y)[v.length >> 1];
      expect(median(tops)).toBeGreaterThan(0.001); // measured 0.0017 (a flat top: 0)
      // red brick (crown 0.12, shoulder 0.035) on the same pieces: another shape
      expect(await heightsOf(newBoard(setOf(1)), as(1))).not.toBe(await heightsOf(rocks, laid));
      // a new board's shapes (library.js SET_SHAPES 2, owner 2026-12-28): Grey stone a leaning slab -- otherwise at Wear 0
      expect(await heightsOf(newBoard(setOf(5)), as(5))).not.toBe(await heightsOf(rocks, laid));
      // the sets as declared (a saved board's shape version 1): one shape (crown 0.1, shoulder 0.05) -- the same at Wear 0, its
      // own stones' grain worn
      const v1 = (over) => newBoard({ ...over, setShapes: 1 });
      expect(await heightsOf(v1(setOf(5)), as(5))).toBe(await heightsOf(v1(setOf(3)), laid));
      expect(await heightsOf(v1({ ...setOf(5), surfaceWear: 0.5 }), as(5))).not.toBe(await heightsOf(v1({ ...setOf(3), surfaceWear: 0.5 }), laid));
    });
  });
});
