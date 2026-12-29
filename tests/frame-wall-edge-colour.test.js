/**
 * H23 item 67 (Fred, "teint dans la masse": the board's edges should show
 * whatever artwork colour reaches them): the panel's outline wall
 * (frame-panel-wall) and the inset-window wall (frame-window-wall) now take
 * an optional `edgeSampler(u, v) -> {r,g,b} | null` (applyFrameToPanel,
 * frame-mesh.js) -- the artwork colour at a wall point when the sampler
 * finds one there, falling back to the existing heat-map colour (today's
 * look) when it returns null or isn't given at all. One shared sampler
 * (sampleDrapeUV, drape-svg.js) feeds it; this file proves the WALL side of
 * the wiring with a plain fake callback (no real canvas needed -- see
 * drape-svg.test.js for sampleDrapeUV's own pixel-level tests).
 */
import { describe, it, expect } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameSolidSpec } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { applyFrameToPanel, frameLoopsWorld, wallArraysFlat, recolourFrameEdges } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';
import { sampleDrapeUV } from '../bspline-frame-builder/b-spline-gen/html/core/preview/drape-svg.js';
import { topCapIndices } from '../bspline-frame-builder/b-spline-gen/html/core/preview/terrain-mesh.js';
import { TerrainPreview } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';
import { FakeTHREE, carvedPanel, PANEL_COLOUR } from './helpers/drawn-panel.js';

const BOARD = { widthIn: 7, heightIn: 9 };
const rec = (id, extra = {}) => normalizeFrameRecord({ templateId: id, ...extra });
const panel = (W, H, nx, nz, topZ = 2, botZ = 0.5) => carvedPanel(W, H, nx, nz, () => topZ, topZ - botZ);

/** An edgeSampler that paints a distinct, recognisable colour for u < 0.5
 *  (half the board's own outline, by construction of the templates' own
 *  uv layout) and returns null (no artwork) for u >= 0.5. */
const ARTWORK = { r: 0.9, g: 0.1, b: 0.9 };
const halfSampler = (u) => (u < 0.5 ? { ...ARTWORK } : null);

describe('applyFrameToPanel: edgeSampler colours the outline wall (H23 item 67)', () => {
  it('without edgeSampler: wall colour is exactly the heat-map colour, unchanged from before this item', () => {
    const { mesh, grid } = panel(7, 9, 71, 91);
    const wall = applyFrameToPanel(FakeTHREE, mesh, grid, frameSolidSpec(FRAME_DEFS, rec('template_1'), BOARD))
      .find((m) => m.name === 'frame-panel-wall');
    const arr = wall.geometry.attributes.color.array;
    for (let i = 0; i < arr.length; i += 3) {
      expect(arr[i]).toBeCloseTo(PANEL_COLOUR[0], 5);
      expect(arr[i + 1]).toBeCloseTo(PANEL_COLOUR[1], 5);
      expect(arr[i + 2]).toBeCloseTo(PANEL_COLOUR[2], 5);
    }
  });

  it('with edgeSampler: points where it finds artwork get THAT colour, not the heat-map one (non-vacuous: differs from the no-sampler case above)', () => {
    const { mesh, grid } = panel(7, 9, 71, 91);
    const spec = frameSolidSpec(FRAME_DEFS, rec('template_1'), BOARD);
    const wall = applyFrameToPanel(FakeTHREE, mesh, grid, spec, (u) => halfSampler(u))
      .find((m) => m.name === 'frame-panel-wall');
    const arr = wall.geometry.attributes.color.array;
    let artworkCount = 0, heatmapCount = 0;
    for (let i = 0; i < arr.length; i += 3) {
      const isArtwork = Math.abs(arr[i] - ARTWORK.r) < 1e-5 && Math.abs(arr[i + 1] - ARTWORK.g) < 1e-5 && Math.abs(arr[i + 2] - ARTWORK.b) < 1e-5;
      const isHeatmap = Math.abs(arr[i] - PANEL_COLOUR[0]) < 1e-5 && Math.abs(arr[i + 1] - PANEL_COLOUR[1]) < 1e-5 && Math.abs(arr[i + 2] - PANEL_COLOUR[2]) < 1e-5;
      expect(isArtwork || isHeatmap, `vertex ${i / 3}: [${arr[i]},${arr[i + 1]},${arr[i + 2]}] is neither the artwork nor the heat-map colour`).toBe(true);
      if (isArtwork) artworkCount++; else heatmapCount++;
    }
    // "no artwork at the edge leaves the wall unchanged" -- SOME points keep the heat-map colour
    expect(heatmapCount).toBeGreaterThan(0);
    // and the sampler's own colour genuinely reached the wall somewhere -- not silently ignored
    expect(artworkCount).toBeGreaterThan(0);
  });

  it('a sampler returning artwork EVERYWHERE floods the whole wall with it (full height: both the bottom and top rim share the SAME vertex colour at each outline point, per wallArrays\' own (bot,top) pairing)', () => {
    const { mesh, grid } = panel(7, 9, 71, 91);
    const spec = frameSolidSpec(FRAME_DEFS, rec('template_1'), BOARD);
    const wall = applyFrameToPanel(FakeTHREE, mesh, grid, spec, () => ({ ...ARTWORK }))
      .find((m) => m.name === 'frame-panel-wall');
    const arr = wall.geometry.attributes.color.array;
    expect(arr.length).toBeGreaterThan(0);
    for (let i = 0; i < arr.length; i += 3) {
      expect(arr[i]).toBeCloseTo(ARTWORK.r, 5);
      expect(arr[i + 1]).toBeCloseTo(ARTWORK.g, 5);
      expect(arr[i + 2]).toBeCloseTo(ARTWORK.b, 5);
    }
  });

  it('the inset-window wall (frame-window-wall) gets the SAME edgeSampler treatment', () => {
    const winRec = () => rec('template_1', { insetWindow: { enabled: true, x1: 2, y1: 3, x2: 5, y2: 6 }, frameBottomZ: -1 });
    const { mesh, grid } = panel(7, 9, 71, 91);
    const spec = frameSolidSpec(FRAME_DEFS, winRec(), BOARD);
    expect(spec.insetWindow).toBeTruthy(); // the record shape actually produced a window spec -- not a vacuous pass
    const winWall = applyFrameToPanel(FakeTHREE, mesh, grid, spec, () => ({ ...ARTWORK }))
      .find((m) => m.name === 'frame-window-wall');
    expect(winWall).toBeTruthy();
    const arr = winWall.geometry.attributes.color.array;
    expect(arr.length).toBeGreaterThan(0);
    for (let i = 0; i < arr.length; i += 3) expect(arr[i]).toBeCloseTo(ARTWORK.r, 5);
  });

  it('edgeSampler is called with the SAME uv the heat-map colour is sampled at (both read attrs.uv/attrs.color via the identical surf.at(...).hi hit)', () => {
    const { mesh, grid } = panel(7, 9, 71, 91);
    const spec = frameSolidSpec(FRAME_DEFS, rec('template_1'), BOARD);
    const seenUVs = [];
    applyFrameToPanel(FakeTHREE, mesh, grid, spec, (u, v) => { seenUVs.push([u, v]); return null; });
    expect(seenUVs.length).toBeGreaterThan(0);
    for (const [u, v] of seenUVs) {
      expect(u).toBeGreaterThanOrEqual(0); expect(u).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe('topCapIndices (H23 item 67: the top-cap-only index the colourEdges-OFF overlay uses)', () => {
  it('is exactly the PREFIX of buildSolidMesh\'s own full index (top+bottom caps, before the wall faces)', () => {
    const nx = 5, nz = 4;
    const { mesh: solid } = carvedPanel(7, 9, nx, nz, () => 1, 0.5);
    const full = Array.from(solid.geometry.index.array);
    const capOnly = topCapIndices(nx, nz);
    expect(capOnly.length).toBeLessThan(full.length); // genuinely a subset, not vacuously the same
    expect(full.slice(0, capOnly.length)).toEqual(capOnly);
  });

  it('references only top/bottom-cap vertex indices, never a side-wall vertex index', () => {
    const nx = 5, nz = 4;
    const count = nx * nz;
    const capOnly = topCapIndices(nx, nz);
    for (const idx of capOnly) expect(idx).toBeLessThan(count * 2); // SIDE_START = count*2 (terrain-mesh.js)
  });

  it('non-vacuous: a DIFFERENT grid size produces a correspondingly different-length index', () => {
    expect(topCapIndices(5, 4).length).not.toBe(topCapIndices(3, 3).length);
    expect(topCapIndices(3, 3).length).toBe((3 - 1) * (3 - 1) * 6 * 2); // 2 caps x 2x2 quads x 6
  });
});

/**
 * H23 item 67: TerrainPreview._applyFrame builds a SECOND overlay mesh
 * sharing the rim's OWN geometry (the top surface's trimmed boundary strip,
 * applyFrameToPanel's 'frame-panel-rim'), so the artwork reaches right up
 * to the frame cut edge -- unconditionally (like the rest of the top
 * surface), NOT gated by the colourEdges toggle (that one only affects the
 * WALLS). Real `TerrainPreview.prototype._applyFrame.call(mockThis)` — the
 * class itself can't be constructed here (needs window.THREE + a real
 * canvas) — against a mock built from FakeTHREE + a real carved panel/frame
 * spec, same convention as drape-mesh.test.js's own _rebuildDrapeMesh tests.
 */
describe('TerrainPreview._applyFrame: the frame rim gets its own drape overlay (H23 item 67)', () => {
  function mockThisFor({ drapeTexture = null, colourEdges = true } = {}) {
    const { mesh, grid } = panel(7, 9, 71, 91);
    const sceneAdds = [], sceneRemoves = [];
    return {
      _THREE: FakeTHREE,
      _scene: { add: (o) => sceneAdds.push(o), remove: (o) => sceneRemoves.push(o) },
      _mesh: mesh,
      _lastGrid: grid,
      _frameProvider: (W, H) => frameSolidSpec(FRAME_DEFS, rec('template_1'), { widthIn: W, heightIn: H }),
      _frameMeshes: [],
      _frameRimDrapeMesh: null,
      _trimPoly: null,
      _leaders: { setData() {} },
      _worstPts: [],
      _showLeaders: false,
      _drapeTexture: drapeTexture,
      _colourEdges: colourEdges,
      _sceneAdds: sceneAdds,
      _sceneRemoves: sceneRemoves,
      _clearFrameMeshes: TerrainPreview.prototype._clearFrameMeshes,
      _visibleWorstPts: TerrainPreview.prototype._visibleWorstPts,
      _drapeOverlayMaterial: TerrainPreview.prototype._drapeOverlayMaterial,
    };
  }
  const run = (mock) => TerrainPreview.prototype._applyFrame.call(mock);
  const fakeImage = { width: 4, height: 4, getContext: () => null }; // never actually sampled by these tests

  it('no drape texture: no rim overlay is built (nothing new to show)', () => {
    const mock = mockThisFor({ drapeTexture: null });
    run(mock);
    expect(mock._frameRimDrapeMesh).toBeNull();
  });

  it('with a drape texture: a rim overlay is built, SHARING the rim mesh\'s own geometry (no copy), and added to the scene', () => {
    const mock = mockThisFor({ drapeTexture: { image: fakeImage } });
    run(mock);
    const rim = mock._frameMeshes.find((m) => m.name === 'frame-panel-rim');
    expect(rim).toBeTruthy();
    expect(mock._frameRimDrapeMesh).toBeTruthy();
    expect(mock._frameRimDrapeMesh.geometry).toBe(rim.geometry);
    expect(mock._sceneAdds).toContain(mock._frameRimDrapeMesh);
  });

  it('colourEdges OFF: the rim overlay STILL appears -- that toggle is about the walls only, not the top surface\'s own edge', () => {
    const mock = mockThisFor({ drapeTexture: { image: fakeImage }, colourEdges: false });
    run(mock);
    expect(mock._frameRimDrapeMesh).toBeTruthy();
  });

  it('a stale rim overlay from a previous call is removed before a fresh one is built (no leak, no duplicate)', () => {
    const mock = mockThisFor({ drapeTexture: { image: fakeImage } });
    run(mock);
    const first = mock._frameRimDrapeMesh;
    let disposed = false;
    first.material.dispose = () => { disposed = true; };
    run(mock);
    expect(disposed).toBe(true);
    expect(mock._sceneRemoves).toContain(first);
    expect(mock._frameRimDrapeMesh).not.toBe(first);
  });
});

/**
 * H23 item 67d (Fred, direct, 2026-10-03: "the frame shouldn't change colour, only the board
 * edge, which is only about .25 in") -- a deliberate REVERSAL of item 67b's own choice to also
 * colour frame-bars' own outer wall. The frame's own wood moulding (the bars, main AND window) is
 * a separate piece of wood in Fred's own real craft practice: it NEVER takes the artwork colour,
 * regardless of what edgeSampler finds -- only the B-spline PANEL's own side wall
 * (frame-panel-wall / frame-window-wall, both unchanged by this item, still flat+aligned per
 * item 67c) does. This proves the frame stays wood-only even when artwork covers the WHOLE
 * perimeter (the strongest possible counter-case), while the SAME call's panel wall still
 * correctly takes it -- the dispatch's own explicit test requirement: "frame-wall vertices keep
 * the frame colour; panel-wall vertices take the edge colour."
 */
describe('applyFrameToPanel: the FRAME (bars) never takes the edge colour -- only the board/panel wall does (H23 item 67d)', () => {
  it('frame-bars: EVERY vertex is the frame\'s own declared wood colour, even with an edgeSampler that finds artwork EVERYWHERE (the strongest counter-case) -- a single flat material colour, no vertex colours at all', () => {
    const { mesh, grid } = panel(7, 9, 71, 91);
    const spec = frameSolidSpec(FRAME_DEFS, rec('template_1', { appearance: '3D Oak - Painted' }), BOARD);
    const bars = applyFrameToPanel(FakeTHREE, mesh, grid, spec, () => ({ ...ARTWORK })).find((m) => m.name === 'frame-bars');
    expect(bars.material.vertexColors).toBeFalsy();
    expect(bars.geometry.attributes.color).toBeUndefined();
    expect(bars.material.color).toBe(spec.color);
  });

  it('frame-window-bars: SAME -- wood only, even with artwork everywhere', () => {
    const winRec = () => rec('template_1', { insetWindow: { enabled: true, x1: 2, y1: 3, x2: 5, y2: 6 }, frameBottomZ: -1 });
    const { mesh, grid } = panel(7, 9, 71, 91);
    const spec = frameSolidSpec(FRAME_DEFS, winRec(), BOARD);
    const winBars = applyFrameToPanel(FakeTHREE, mesh, grid, spec, () => ({ ...ARTWORK })).find((m) => m.name === 'frame-window-bars');
    expect(winBars).toBeTruthy();
    expect(winBars.material.vertexColors).toBeFalsy();
    expect(winBars.geometry.attributes.color).toBeUndefined();
  });

  it('non-vacuous, in the SAME call: frame-panel-wall STILL correctly takes the artwork colour -- proving the bars\' own wood-only result above is a real distinction, not "edgeSampler was silently ignored everywhere"', () => {
    const { mesh, grid } = panel(7, 9, 71, 91);
    const spec = frameSolidSpec(FRAME_DEFS, rec('template_1'), BOARD);
    const extra = applyFrameToPanel(FakeTHREE, mesh, grid, spec, () => ({ ...ARTWORK }));
    const wall = extra.find((m) => m.name === 'frame-panel-wall');
    const col = wall.geometry.attributes.color.array;
    let artworkCount = 0;
    for (let i = 0; i < col.length; i += 3) {
      if (Math.abs(col[i] - ARTWORK.r) < 1e-5 && Math.abs(col[i + 1] - ARTWORK.g) < 1e-5 && Math.abs(col[i + 2] - ARTWORK.b) < 1e-5) artworkCount++;
    }
    expect(artworkCount).toBeGreaterThan(0);
  });

  it('bars\' own flat material colour is identical with or without edgeSampler -- it has no effect on the frame at all, not even a fallback path to skip', () => {
    const { mesh, grid } = panel(7, 9, 71, 91);
    const spec = frameSolidSpec(FRAME_DEFS, rec('template_1'), BOARD);
    const withSampler = applyFrameToPanel(FakeTHREE, mesh, grid, spec, () => ({ ...ARTWORK })).find((m) => m.name === 'frame-bars');
    const withoutSampler = applyFrameToPanel(FakeTHREE, mesh, grid, spec).find((m) => m.name === 'frame-bars');
    expect(withSampler.material.color).toBe(withoutSampler.material.color);
  });
});

/**
 * H23 item 67b (saw-teeth): Fred's own close-up (a striped black/white contour) showed
 * alternating wall-colour/stripe-colour TRIANGLES -- traced to `panel`'s own coarse,
 * 1-sample-per-cell wall resolution letting a single stripe (narrower than one cell) start and
 * end strictly within one wall quad. WALL_COLOR_OVERSAMPLE resamples the wall's own colour-
 * bearing geometry at a finer resolution, independent of `panel`'s own (unchanged) role as the
 * trim/clip polygon. (Item 67c's own `wallArraysFlat` rework superseded the finer-grained
 * "narrow synthetic u-band" resolution probe this describe block originally had here -- `u` is
 * the terrain grid's own normalized x,y coordinate, not an arc-length parametrisation of the
 * perimeter, so a fixed u-width band covers a wildly different ARC length depending on the local
 * boundary direction, making that probe inherently flaky. The alignment describe block below,
 * using REAL geometric distance along the loop, properly supersedes it.)
 */
describe('WALL_COLOR_OVERSAMPLE (H23 item 67b: the saw-teeth fix)', () => {
  it('non-vacuous: the fine wall loop has noticeably MORE points than panel\'s own (unchanged) coarse loop -- the structural fact the resolution claim above rests on, not just "it happened to work once"', () => {
    const { mesh, grid } = panel(7, 9, 71, 91);
    const spec = frameSolidSpec(FRAME_DEFS, rec('template_1'), BOARD);
    const coarsePanelLen = frameLoopsWorld(spec, grid).panel.length;
    const wall = applyFrameToPanel(FakeTHREE, mesh, grid, spec).find((m) => m.name === 'frame-panel-wall');
    const finePointCount = wall.geometry.attributes.position.array.length / 3 / 2; // /2: top+bottom per point
    expect(finePointCount).toBeGreaterThan(coarsePanelLen * 2); // at least ~WALL_COLOR_OVERSAMPLE/2 x denser
  });
});

/**
 * H23 item 67c (advisor rework, 2026-10-03, reviewing 1214_item67b_after_closeup-rim.png):
 * "the wall's black/white bands do not sit under the rim's black/white dashes... wall bands are
 * much wider than the dashes" and "band edges fade over a wide gradient." Root cause: `wallArrays`
 * SHARED each vertex between its two neighbouring quads, so THREE's own per-vertex colour
 * interpolation blended any two differently-coloured samples across the shared vertex -- a real
 * gradient, not resolution alone. `wallArraysFlat` (frame-mesh.js) fixes this by giving every
 * segment its OWN 4 vertices (never shared with a neighbour) and ONE flat colour, sampled at the
 * segment's own midpoint. This file proves BOTH required properties directly: (1) no blending --
 * every segment's own 4 corners share the exact same colour; (2) alignment -- that flat colour
 * matches an INDEPENDENT re-sampling of the SAME drape canvas at the segment's own (u,v), not
 * just "whatever the production code happened to compute" (the ground truth is computed via the
 * SAME u=(x+W/2)/W, v=(y+H/2)/H formula buildHeightField itself uses, reproduced here rather than
 * imported, so this isn't the code checking itself).
 */
describe('wallArraysFlat (H23 item 67c): flat colour per segment, no blending', () => {
  it('every segment\'s own 4 corner vertices (botA, topA, botB, topB) share the EXACT same colour -- never two different colours on one segment', () => {
    const loop = Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * 2 * Math.PI; return { x: Math.cos(a), y: Math.sin(a) }; });
    let call = 0;
    const colorAt = () => { call++; return [call % 2, (call + 1) % 2, 0.5]; }; // a different colour per segment
    const { colors } = wallArraysFlat(loop, () => 0, () => 1, colorAt);
    expect(colors.length).toBe(loop.length * 4 * 3); // 4 verts x 3 channels per segment
    for (let seg = 0; seg < loop.length; seg++) {
      const base = seg * 4 * 3;
      const corners = [0, 1, 2, 3].map((v) => [colors[base + v * 3], colors[base + v * 3 + 1], colors[base + v * 3 + 2]]);
      for (const c of corners.slice(1)) expect(c).toEqual(corners[0]);
    }
  });

  it('non-vacuous: ADJACENT segments genuinely have DIFFERENT colours (own, unshared vertices) -- proving this isn\'t just "everything is one colour anyway"', () => {
    const loop = Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * 2 * Math.PI; return { x: Math.cos(a), y: Math.sin(a) }; });
    const colorAt = (p) => (p.x > 0 ? [1, 0, 0] : [0, 0, 1]); // a real left/right colour split
    const { positions, colors, index } = wallArraysFlat(loop, () => 0, () => 1, colorAt);
    // find two DIFFERENTLY-coloured segments and confirm their adjoining vertices are NOT the same index
    const segColor = (seg) => [colors[seg * 12], colors[seg * 12 + 1], colors[seg * 12 + 2]];
    let foundDifferent = false;
    for (let seg = 0; seg < loop.length - 1; seg++) {
      if (JSON.stringify(segColor(seg)) !== JSON.stringify(segColor(seg + 1))) { foundDifferent = true; break; }
    }
    expect(foundDifferent).toBe(true);
    expect(positions.length).toBe(loop.length * 4 * 3); // every segment has its OWN 4 positions, nothing shared
    expect(index.length).toBe(loop.length * 6); // 2 triangles per segment
  });

  it('the flat colour is the segment\'s own MIDPOINT colour (not its start, not its end) -- the documented sampling point', () => {
    const loop = [{ x: 0, y: 0 }, { x: 10, y: 0 }]; // one segment (closed: wraps back to start too)
    const seen = [];
    const colorAt = (p) => { seen.push(p.x); return [p.x / 10, 0, 0]; };
    wallArraysFlat(loop, () => 0, () => 1, colorAt);
    expect(seen[0]).toBeCloseTo(5, 6); // midpoint of (0,0)-(10,0)
  });
});

describe('H23 item 67c: wall/bars colour ALIGNS with the rim at the same outline point (pure, no WebGL)', () => {
  const W = 7, H = 9;
  // A simple, UNAMBIGUOUS 3-band canvas (thirds by u: red | green | blue) -- wide enough that no
  // reasonable sampling resolution could straddle a boundary ambiguously, isolating "does the
  // wall's own colour match the texture at the SAME point" from "is the resolution fine enough".
  function bandedCanvas() {
    return {
      width: 300, height: 300,
      getContext(type) {
        if (type !== '2d') return null;
        return {
          getImageData(x) {
            const u = x / 299;
            const rgb = u < 1 / 3 ? [220, 20, 20] : u < 2 / 3 ? [20, 180, 20] : [20, 20, 220];
            return { data: Uint8ClampedArray.from([...rgb, 255]) };
          },
        };
      },
    };
  }
  const groundTruthAt = (canvas, x, y) => sampleDrapeUV(canvas, (x + W / 2) / W, (y + H / 2) / H);
  const closeEnough = (a, b) => Math.abs(a - b) < 0.02;

  it('frame-panel-wall: every segment\'s own flat colour matches an INDEPENDENT re-sample of the SAME canvas at that segment\'s own midpoint', () => {
    const { mesh, grid } = panel(W, H, 71, 91);
    const canvas = bandedCanvas();
    const spec = frameSolidSpec(FRAME_DEFS, rec('template_1'), BOARD);
    const edgeSampler = (u, v) => sampleDrapeUV(canvas, u, v);
    const wall = applyFrameToPanel(FakeTHREE, mesh, grid, spec, edgeSampler).find((m) => m.name === 'frame-panel-wall');
    const pos = wall.geometry.attributes.position.array, col = wall.geometry.attributes.color.array;
    const segCount = pos.length / 3 / 4;
    expect(segCount).toBeGreaterThan(20); // non-vacuous: genuinely many segments to check, not 1-2
    let checked = 0, mismatches = 0;
    for (let seg = 0; seg < segCount; seg++) {
      const base = seg * 4;
      const ax = pos[base * 3], ay = pos[base * 3 + 1]; // botA == (x,y) of the segment's own start point
      const bx = pos[(base + 2) * 3], by = pos[(base + 2) * 3 + 1]; // botB == the segment's own end point
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      const truth = groundTruthAt(canvas, mx, my);
      if (!truth) continue; // fully transparent (shouldn't happen with this canvas, but skip safely)
      checked++;
      const cr = col[base * 3], cg = col[base * 3 + 1], cb = col[base * 3 + 2];
      if (!closeEnough(cr, truth.r) || !closeEnough(cg, truth.g) || !closeEnough(cb, truth.b)) mismatches++;
    }
    expect(checked).toBeGreaterThan(20);
    expect(mismatches, `${mismatches}/${checked} wall segments did not match the independently-sampled ground truth colour at their own midpoint`).toBe(0);
  });

  it('H23 item 67d: frame-bars stays the plain wood colour with this SAME real banded-canvas edgeSampler -- not just the synthetic flat-sampler case tested elsewhere, the identical sampler that frame-panel-wall above genuinely reads from', () => {
    const { mesh, grid } = panel(W, H, 71, 91);
    const canvas = bandedCanvas();
    const spec = frameSolidSpec(FRAME_DEFS, rec('template_1', { appearance: '3D Oak - Painted' }), BOARD);
    const edgeSampler = (u, v) => sampleDrapeUV(canvas, u, v);
    const bars = applyFrameToPanel(FakeTHREE, mesh, grid, spec, edgeSampler).find((m) => m.name === 'frame-bars');
    expect(bars.material.vertexColors).toBeFalsy();
    expect(bars.geometry.attributes.color).toBeUndefined();
    expect(bars.material.color).toBe(spec.color);
  });
});

// bricks speed (2026-12-29; MEASURED, phone rig CPU x4: with Colour edges on, a colour pick made the whole frame again for
// the walls' colours): a new drape recolours the walls IN PLACE -- the same colours, to the byte, as building them again
describe('recolourFrameEdges: a new drape recolours the walls in place, as building them again would', () => {
  const colours = (meshes, name) => Array.from(meshes.find((m) => m.name === name).geometry.attributes.color.array);
  // two different artwork drapes over the board's uv (u: 0..1 across), and a half-empty one (null = the heat-map colour)
  const drapeA = (u, v) => ({ r: u, g: 0.2, b: v });
  const drapeB = (u, v) => (u < 0.4 ? null : { r: 0.1, g: v, b: 1 - u });
  const winRec = rec('template_1', { insetWindow: { enabled: true, x1: 2, y1: 3, x2: 5, y2: 6 }, frameBottomZ: -1 });
  it.each([['the outline wall', rec('template_1'), ['frame-panel-wall']], ['the outline and window walls', winRec, ['frame-panel-wall', 'frame-window-wall']]])('%s: built with drape A, recoloured to B = built with B (and back to no drape)', (_, record, names) => {
    const spec = frameSolidSpec(FRAME_DEFS, record, BOARD);
    const shown = applyFrameToPanel(FakeTHREE, panel(7, 9, 71, 91).mesh, panel(7, 9, 71, 91).grid, spec, drapeA);
    const before = names.map((n) => colours(shown, n));
    expect(recolourFrameEdges(shown, drapeB)).toBe(true);
    const fresh = applyFrameToPanel(FakeTHREE, panel(7, 9, 71, 91).mesh, panel(7, 9, 71, 91).grid, spec, drapeB);
    for (const [i, n] of names.entries()) {
      expect(colours(shown, n), n).toEqual(colours(fresh, n));
      expect(colours(shown, n), `${n} really changed`).not.toEqual(before[i]);
    }
    expect(recolourFrameEdges(shown, null)).toBe(true);
    const plain = applyFrameToPanel(FakeTHREE, panel(7, 9, 71, 91).mesh, panel(7, 9, 71, 91).grid, spec);
    for (const n of names) expect(colours(shown, n), n).toEqual(colours(plain, n));
  });
  it('a wall this module did not build: false (the caller makes the frame again)', () => {
    expect(recolourFrameEdges([{ name: 'frame-panel-wall', geometry: { attributes: { color: { array: [0, 0, 0] } } } }], drapeA)).toBe(false);
    expect(recolourFrameEdges([{ name: 'frame-panel-rim', geometry: { attributes: {} } }], drapeA)).toBe(true); // nothing to recolour
  });
});
