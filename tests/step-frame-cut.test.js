/**
 * The STEP download cut to the frame (Fred, via a test node: "the downloaded stamped solid doesn't get the frame cuts...
 * make the STEP match, and the STL too"). MEASURED on his 4 x 6 board: the stamped solid was ONE closed shell of 6 faces,
 * the full rectangle -- main/export-flow.js downloadFiles() called generateThickenedStep() with no frame (only the Send
 * carries one, and the Fusion add-in cuts there).
 *
 * Now: every STEP download body (clean / stamped, solid / surface) is cut to the SAME loop the STL and the 3D view trim to
 * (main/frame-panel.js currentFrameSolidSpec -> frame-mesh.js frameLoopsWorld `panel`: the lip, else the outline), the inset
 * window cut out, the bars left out; no frame = the file of before, byte for byte (pinned). Checked against the STL of the
 * same board (core/stl-writer.js buildStlSolid, its walls = its cut) and by a structural B-rep check of the file's own text
 * (tests/helpers/step-brep-check.js): one closed shell, every edge used by exactly two faces in opposite senses, every loop
 * connected, every face facing out, every edge lying on its faces' surfaces.
 * The STL on the owner's board (4 x 6) is checked too: closed for every template (it was not for an outline line lying on
 * a grid line -- template_6 / template_9 at 0.1 in).
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameSolidSpec } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { frameLoopsWorld, frameLoopPieces, windowHoleWorld } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';
import { generateThickenedStep } from '../bspline-frame-builder/b-spline-gen/html/core/stepWriter.js';
import { buildStlSolid } from '../bspline-frame-builder/b-spline-gen/html/core/stl-writer.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { buildThickenData, fillFloorIn } from '../bspline-frame-builder/b-spline-gen/html/core/engine/build-thicken-data.js';
import { carvedPanel } from './helpers/drawn-panel.js';
import { checkStep, parseStep, topFaceLoops } from './helpers/step-brep-check.js';

/** The header's timestamp is the only part that changes run to run. */
const stable = (text) => text.replace(/FILE_NAME\('([^']*)', '[^']*'/, "FILE_NAME('$1', 'T'");
const sha = (text) => createHash('sha256').update(stable(text)).digest('hex');

// ── no frame: pinned ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** A small board: top z = f(x, y), the back offset along the normal (tests/helpers/drawn-panel.js). */
function smallBoard(W, H, nx, nz, f, thick = 0.4) {
  const p = carvedPanel(W, H, nx, nz, f, thick);
  const heights = new Float32Array(nx * nz);
  for (let k = 0; k < nx * nz; k++) heights[k] = p.grid.topPos[k * 3 + 2];
  return { heights, offsetPts: p.grid.botPos };
}
const wavy = (x, y) => 1.2 + 0.25 * Math.sin(x * 1.7) * Math.cos(y * 0.9) + 0.03 * x;
const bump = (x, y) => wavy(x, y) + 0.06 * Math.exp(-((x - 0.3) ** 2 + (y + 0.5) ** 2) / 0.05);

/** sha256 of each file as origin/main 1748fe90 wrote it (before the frame cut existed), the timestamp normalised. */
const PIN = [
  'abeb6c2f4b3e109dcf921eda551bd547c9b2e2c45164b0cfa3b1d565bc9c6f3f',
  '3d58b6c64d919330d2caf1529506489a85178aad8fb27baea21b2bd0536f11c7',
  'a9bcab8d86777b3233ad30b20f6950f11296076eb4c38454f16c8339e843509c',
  '6b81f619603ed09251736b099c1d7f0d713ee4eeb2bd0b79258d7753f097727e',
  'fc05727a352a3c1b092fd8165ff400aca20690a8eb58201be9c538e471c2edcc',
];

describe('no frame chosen: the STEP of before, byte for byte (pinned)', () => {
  const b = smallBoard(4, 6, 17, 23, bump);
  const clean = smallBoard(4, 6, 17, 23, wavy).heights;
  const step = (opts, extra = {}) => generateThickenedStep(b.heights, b.offsetPts,
    { widthIn: 4, heightIn: 6, nx: 17, nz: 23, orientation: 'z-up', options: opts, ...extra }, clean);
  const ALL = { stamped: true, clean: true, stampedSurf: true, cleanSurf: true };
  it('every variant, both orientations, Thicken off; frameCut absent or null', () => {
    expect([
      sha(step(ALL)), sha(step({ stamped: true })), sha(step({ cleanSurf: true })), sha(step(ALL, { orientation: 'y-up' })),
      sha(generateThickenedStep(b.heights, null, { widthIn: 4, heightIn: 6, nx: 17, nz: 23, options: { stamped: true } }, clean)),
    ]).toEqual(PIN);
    expect(sha(step(ALL, { frameCut: null }))).toBe(PIN[0]);
    expect(sha(step({ stamped: true }, { frameCut: undefined }))).toBe(PIN[1]);
  });
});

// ── the owner's board: 4 x 6, a real terrain + a stamp, the real Thicken back ───────────────────────────────────────────

const W = 4, H = 6, NX = 41, NZ = 61, GRID = { W, H, nx: NX, nz: NZ };
const BASE = {
  ...DEFAULT, widthIn: W, heightIn: H, carveZ: 0.9, seed: 41118, scale: 3.7, noiseType: 'simplex', symmetry: 'x', edgeMargin: 0,
  terrainFit: 'fill', thickenEnabled: true, thickness: 0.25, thickenDir: 'down', backMode: 'shell',
};
/** The board the way core/engine/rebuild.js builds it (terrain + fill floor, then the back), a 0.12 in deep stamp cut into
 *  the stamped top (a hard edge: the hardest case for an edge to follow the surface). `back`: shell | flat | up | none. */
function ownerBoard(back = 'shell') {
  const p = { ...BASE, backMode: back === 'flat' ? 'flat' : 'shell', thickenDir: back === 'up' ? 'up' : 'down', thickenEnabled: back !== 'none' };
  const { heights: clean } = generateHeightmap({ ...p, nx: NX, nz: NZ, terrainFloorIn: fillFloorIn(p) });
  const heights = Float32Array.from(clean);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = -W / 2 + (i * W) / (NX - 1), y = -H / 2 + (j * H) / (NZ - 1);
    if (Math.hypot(x - 0.2, y + 0.7) < 1.1) heights[j * NX + i] -= 0.12;
  }
  const t = back === 'none' ? null : buildThickenData(heights, NX, NZ, p, {});
  return { heights, clean, offsetPts: t && t.data ? t.data.offsetPts : null };
}
const spec = (id, extra = {}) => frameSolidSpec(FRAME_DEFS, normalizeFrameRecord({ templateId: id, ...extra }), { widthIn: W, heightIn: H });
const WINDOW = { panelLip: 0.0625, insetWindow: { enabled: true, cx: 0, cy: 0.2, w: 1.8, h: 2.2 } };

// ── geometry helpers (the STL read back from its own triangles) ─────────────────────────────────────────────────────────

/** The STL's cut: the x, y segment of every wall (a vertical triangle running top -> back). */
function stlWallSegments(solid) {
  const P = solid.positions, I = solid.index, segs = [];
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]].map((k) => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]]);
    const a2 = (v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[2][0] - v[0][0]) * (v[1][1] - v[0][1]);
    const zs = v.map((q) => q[2]);
    if (Math.abs(a2) > 1e-12 || Math.max(...zs) - Math.min(...zs) < 1e-6) continue;
    const pts = [];
    for (const q of v) if (!pts.some((r) => Math.hypot(r[0] - q[0], r[1] - q[1]) < 1e-9)) pts.push(q);
    if (pts.length === 2) segs.push([{ x: pts[0][0], y: pts[0][1] }, { x: pts[1][0], y: pts[1][1] }]);
  }
  return segs;
}
/** The STL's up-facing x, y area (its top cap). */
function stlTopArea(solid) {
  const P = solid.positions, I = solid.index;
  let up = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const a2 = ((P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1])) / 2;
    if (a2 > 1e-12) up += a2;
  }
  return up;
}
const segDist = (p, [a, c]) => {
  const dx = c.x - a.x, dy = c.y - a.y, l2 = dx * dx + dy * dy || 1;
  const s = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(a.x + dx * s - p.x, a.y + dy * s - p.y);
};
/** Distance from p to the closest of `segs`, with a coarse bucket grid so a few thousand points x segments stay quick. */
function nearest(segs) {
  const B = 0.05, grid = new Map(), key = (i, j) => `${i},${j}`;
  segs.forEach((s, k) => {
    for (let i = Math.floor(Math.min(s[0].x, s[1].x) / B) - 1; i <= Math.floor(Math.max(s[0].x, s[1].x) / B) + 1; i++) {
      for (let j = Math.floor(Math.min(s[0].y, s[1].y) / B) - 1; j <= Math.floor(Math.max(s[0].y, s[1].y) / B) + 1; j++) {
        if (!grid.has(key(i, j))) grid.set(key(i, j), []);
        grid.get(key(i, j)).push(k);
      }
    }
  });
  return (p) => {
    const list = grid.get(key(Math.floor(p.x / B), Math.floor(p.y / B)));
    if (!list) return Math.min(...segs.map((s) => segDist(p, s)));
    return Math.min(...list.map((k) => segDist(p, segs[k])));
  };
}
const shoelace = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p.x * q.y - q.x * p.y; } return s / 2; };
/** The STL's own chord error along the cut: the trim loop is sampled at the terrain cell, so an arc of radius r is off its
 *  chord by up to cell^2 / (8 r); a line not at all. */
function chordTol(sp) {
  const cell = frameLoopsWorld(sp, GRID).cell;
  const arcs = (sp.panelPrimitives || sp.outerPrimitives).filter((p) => p.type !== 'L');
  return 2e-6 + (arcs.length ? Math.max(...arcs.map((a) => (cell * cell) / (8 * Math.min(a.rx, a.ry)))) : 0);
}

/**
 * STEP vs STL on the same board: the same outline, the same window, no bars. `loops` = the STEP top face's bounds
 * (step-brep-check topFaceLoops), `solid` = the STL's buildStlSolid.
 */
function expectSameCut(loops, solid, sp) {
  const segs = stlWallSegments(solid);
  expect(segs.length).toBeGreaterThan(20);
  const tol = chordTol(sp);
  const outer = loops.find((l) => l.outer).pts.map(([x, y]) => ({ x, y }));
  const holes = loops.filter((l) => !l.outer).map((l) => l.pts.map(([x, y]) => ({ x, y })));
  // every STEP cut point lies on the STL's cut (exactly on its lines; within its own chord error on an arc) ...
  const toStl = nearest(segs);
  let worst = 0;
  for (const p of [outer, ...holes].flat()) worst = Math.max(worst, toStl(p));
  expect(worst).toBeLessThanOrEqual(tol);
  // ... and back: every STL wall corner lies on the STEP's cut (within the STL's chord error: a wall corner may be where a
  // grid line crosses a chord), and every point the STL trims along (its trim loop's vertices) lies ON it
  const stepSegs = [outer, ...holes].flatMap((l) => l.map((p, i) => [p, l[(i + 1) % l.length]]));
  const toStep = nearest(stepSegs);
  let back = 0, onLoop = 0;
  for (const s of segs) for (const p of s) back = Math.max(back, toStep(p));
  for (const p of frameLoopsWorld(sp, GRID).panel) onLoop = Math.max(onLoop, toStep(p));
  expect(back).toBeLessThanOrEqual(tol);
  expect(onLoop).toBeLessThan(1e-5);
  // the same area: the STEP's top face = the STL's top cap (the loop minus the window)
  const area = Math.abs(shoelace(outer)) - holes.reduce((s, h) => s + Math.abs(shoelace(h)), 0);
  const perim = outer.reduce((s, p, i) => s + Math.hypot(outer[(i + 1) % outer.length].x - p.x, outer[(i + 1) % outer.length].y - p.y), 0);
  expect(Math.abs(area - stlTopArea(solid))).toBeLessThanOrEqual(perim * tol + 1e-4);
  // the window: the same hole, exactly (straight lines on both)
  const hole = windowHoleWorld(sp, W, H);
  expect(holes.length).toBe(hole ? 1 : 0);
  if (hole) {
    const xs = holes[0].map((p) => p.x), ys = holes[0].map((p) => p.y);
    expect(Math.min(...xs)).toBeCloseTo(hole.x1, 6); expect(Math.max(...xs)).toBeCloseTo(hole.x2, 6);
    expect(Math.min(...ys)).toBeCloseTo(hole.y1, 6); expect(Math.max(...ys)).toBeCloseTo(hole.y2, 6);
  }
  // no bars: nothing past the cut (the STEP's x, y extent = the STL's)
  const ext = (pts) => [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))];
  const stlExt = ext(segs.flat());
  ext(outer).forEach((v, k) => expect(Math.abs(v - stlExt[k])).toBeLessThanOrEqual(tol));
}

/** The structural verdict a solid body must get (one closed shell that imports as one solid). */
function expectClosedSolid(r, { window }) {
  expect(r).toMatchObject({ closed: true, unpaired: 0, overused: 0, loopBreaks: 0, inwardFaces: 0, genus: window ? 1 : 0 });
  expect(r.vertexOff).toBeLessThan(1e-8);
  // m cut edges: m top + m back edges + m pillars (one per vertex); faces = the top + the back + one wall per cut edge
  expect(r.edges % 3).toBe(0);
  expect(r.faces).toBe(2 + r.edges / 3);
}

// ── the trim loop, walked per primitive ──────────────────────────────────────────────────────────────────────────────

describe('frameLoopPieces: the STL\'s own trim loop, per primitive', () => {
  it.each([['template_1', {}], ['template_14', {}], ['template_1', WINDOW], ['template_9', {}]])('%s %j: subdiv 1 IS frameLoopsWorld\'s panel; finer passes through every point of it', (id, extra) => {
    const sp = spec(id, extra);
    const panel = frameLoopsWorld(sp, GRID).panel;
    expect(frameLoopPieces(sp, GRID, 1).flat()).toEqual(panel);
    const fine = new Set(frameLoopPieces(sp, GRID, 8).flat().map((p) => `${p.x},${p.y}`));
    expect(panel.every((p) => fine.has(`${p.x},${p.y}`))).toBe(true);
  });
});

// ── STEP vs STL, and the B-rep check ───────────────────────────────────────────────────────────────────────────────────

describe('the STEP download is cut to the STL\'s loop (the owner\'s 4 x 6 board)', () => {
  const board = ownerBoard('shell');
  const ALL = { stamped: true, clean: true, stampedSurf: true, cleanSurf: true };
  const CASES = [
    ['a rect template', 'template_20', {}],
    ['a curved template', 'template_14', {}],
    ['lines and arcs', 'template_1', {}],
    ['a lip + an inset window', 'template_1', WINDOW],
    ['outline lines on grid lines', 'template_9', {}],
  ];
  it.each(CASES)('%s (%s): every body cut to the STL\'s outline and window, one closed solid each', (label, id, extra) => {
    const sp = spec(id, extra);
    const window = !!windowHoleWorld(sp, W, H);
    const step = generateThickenedStep(board.heights, board.offsetPts, { widthIn: W, heightIn: H, nx: NX, nz: NZ, options: ALL, frameCut: sp }, board.clean);
    const { solids, surfaces, entities } = checkStep(step, { deviation: false });
    expect(solids.map((s) => s.name)).toEqual(['panel', 'panel']); // Stamped + Clean: two bodies, no bar body
    expect(surfaces.map((s) => s.name)).toEqual(['surface', 'surface']);
    for (const r of solids) expectClosedSolid(r, { window });
    for (const r of surfaces) expect(r).toMatchObject({ faces: 1, loops: window ? 2 : 1, loopBreaks: 0, unpaired: 0, inwardFaces: 0 });
    // the stamped solid vs the STL of the same (stamped) board; the clean bodies vs the clean board's STL
    const stl = (h) => buildStlSolid({ heights: h, nx: NX, nz: NZ, widthIn: W, heightIn: H, offsetPts: board.offsetPts, frameSpec: sp });
    expectSameCut(topFaceLoops(entities, 0, 'solid'), stl(board.heights), sp);
    expectSameCut(topFaceLoops(entities, 1, 'solid'), stl(board.clean), sp);
    expectSameCut(topFaceLoops(entities, 0, 'surface'), stl(board.clean), sp);
    expectSameCut(topFaceLoops(entities, 1, 'surface'), stl(board.heights), sp);
  });

  it.each(CASES)('%s (%s): every edge of the stamped solid lies on its faces (the STEP\'s own surfaces)', (label, id, extra) => {
    const sp = spec(id, extra);
    const step = generateThickenedStep(board.heights, board.offsetPts, { widthIn: W, heightIn: H, nx: NX, nz: NZ, options: { stamped: true }, frameCut: sp }, board.clean);
    const { solids: [r], entities } = checkStep(step, { devSamples: 2 });
    expectClosedSolid(r, { window: !!windowHoleWorld(sp, W, H) });
    expect(r.maxEdgeDev).toBeLessThan(2e-5); // inches; the grid's own coordinates are written at 1e-6
    // and it is the cut solid: its top face spans the trim loop, not the board
    const xs = topFaceLoops(entities, 0, 'solid')[0].pts.map((q) => q[0]), loopXs = frameLoopsWorld(sp, GRID).panel.map((q) => q.x);
    expect(Math.abs(Math.max(...xs) - Math.max(...loopXs))).toBeLessThanOrEqual(chordTol(sp));
    expect(Math.abs(Math.min(...xs) - Math.min(...loopXs))).toBeLessThanOrEqual(chordTol(sp));
  });

  it('the Flat back, Thicken up (the back above the top: every face turned round), Y-up: still one closed solid facing out', () => {
    const sp = spec('template_1', WINDOW);
    for (const [back, orientation] of [['flat', 'z-up'], ['up', 'z-up'], ['shell', 'y-up']]) {
      const b = ownerBoard(back);
      const step = generateThickenedStep(b.heights, b.offsetPts, { widthIn: W, heightIn: H, nx: NX, nz: NZ, orientation, options: { stamped: true, cleanSurf: true }, frameCut: sp }, b.clean);
      const { solids, surfaces } = checkStep(step, { deviation: false });
      expect(solids).toHaveLength(1);
      expectClosedSolid(solids[0], { window: true });
      expect(surfaces[0]).toMatchObject({ loops: 2, loopBreaks: 0, inwardFaces: 0 });
    }
  });

  it('Thicken off: the bodies are the trimmed top surface (as the uncut file\'s were the whole top), on the STL\'s loop', () => {
    const b = ownerBoard('none');
    const sp = spec('template_14');
    const step = generateThickenedStep(b.heights, null, { widthIn: W, heightIn: H, nx: NX, nz: NZ, options: { stamped: true }, frameCut: sp }, b.clean);
    const { solids, surfaces, entities } = checkStep(step, { deviation: false });
    expect(solids).toHaveLength(0);
    expect(surfaces).toHaveLength(1);
    expect(surfaces[0]).toMatchObject({ faces: 1, loopBreaks: 0, inwardFaces: 0 });
    const loops = topFaceLoops(entities, 0, 'surface');
    const panel = frameLoopsWorld(sp, GRID).panel;
    const toLoop = nearest(panel.map((p, i) => [p, panel[(i + 1) % panel.length]]));
    expect(Math.max(...loops[0].pts.map(([x, y]) => toLoop({ x, y })))).toBeLessThanOrEqual(chordTol(sp));
  });
});

// ── the STL on the owner's board ───────────────────────────────────────────────────────────────────────────────────────

describe('the STL of a 4 x 6 board: closed for every frame template (with and without a lip + window)', () => {
  /** Every directed edge of the solid has its reverse (watertight, consistently wound). */
  const openEdges = (s) => {
    const dir = new Map(), I = s.index;
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const k = `${I[t + e]}>${I[t + (e + 1) % 3]}`; dir.set(k, (dir.get(k) || 0) + 1); }
    let open = 0;
    for (const [k, n] of dir) { const [a, b] = k.split('>'); if ((dir.get(`${b}>${a}`) || 0) !== n) open++; }
    return open;
  };
  it('every template, bare and with a lip + window: no open edge, outward, its top = the loop minus the window', () => {
    const board = ownerBoard('shell'), bad = [];
    for (const { id } of FRAME_DEFS.templates) for (const extra of [{}, WINDOW]) {
      const sp = spec(id, extra);
      const s = buildStlSolid({ heights: board.heights, nx: NX, nz: NZ, widthIn: W, heightIn: H, offsetPts: board.offsetPts, frameSpec: sp });
      const loop = frameLoopsWorld(sp, GRID).panel, hole = windowHoleWorld(sp, W, H);
      const want = Math.abs(shoelace(loop)) - (hole ? (hole.x2 - hole.x1) * (hole.y2 - hole.y1) : 0);
      const open = openEdges(s);
      if (open || !(s.volume > 0) || Math.abs(stlTopArea(s) - want) > 1e-3) bad.push(`${id}${extra.panelLip ? ' +lip+window' : ''}: ${open} open edges`);
    }
    expect(bad).toEqual([]);
  });
});

describe('the cut is read from the STEP text, not assumed: a parse round trip', () => {
  it('the uncut file is ONE 6-face closed shell, the full rectangle (what Fred measured); the cut one is not', () => {
    const board = ownerBoard('shell');
    const sp = spec('template_20');
    const opts = { widthIn: W, heightIn: H, nx: NX, nz: NZ, options: { stamped: true } };
    const uncut = checkStep(generateThickenedStep(board.heights, board.offsetPts, opts, board.clean), { deviation: false }).solids;
    expect(uncut).toHaveLength(1);
    expect(uncut[0]).toMatchObject({ faces: 6, closed: true });
    const xs = topFaceLoops(parseStep(generateThickenedStep(board.heights, board.offsetPts, opts, board.clean)), 0, 'solid')[0].pts.map((p) => p[0]);
    expect([Math.min(...xs), Math.max(...xs)].map((v) => +v.toFixed(6))).toEqual([-2, 2]);
    const cutXs = topFaceLoops(parseStep(generateThickenedStep(board.heights, board.offsetPts, { ...opts, frameCut: sp }, board.clean)), 0, 'solid')[0].pts.map((p) => p[0]);
    expect([Math.min(...cutXs), Math.max(...cutXs)].map((v) => +v.toFixed(6))).toEqual([-1.75, 1.75]);
  });
});
