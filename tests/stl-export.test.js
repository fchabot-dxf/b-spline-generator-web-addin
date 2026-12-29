/**
 * STL download (Fred 2026-11-30: "In the web app I'd want STL export"): core/stl-writer.js builds ONE closed solid of the
 * carved piece as the 3D view draws it (the top, the Thicken back / Flat back / the stock bottom, the walls; trimmed to the
 * frame's panel loop, the inset window cut out; the frame bars are a separate piece and stay out) and writes a binary STL.
 * Checked against the 3D view's OWN meshes (terrain-mesh.js buildSolidMesh, frame-mesh.js applyFrameToPanel): the file
 * parses, is watertight with outward winding, its volume is the drawn solid's, its z range the model's height range.
 */
import { describe, it, expect } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameSolidSpec } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { applyFrameToPanel, frameLoopsWorld, pointInPolygon, _forgetClipPlans, _clipPlanCount } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';
import { buildHeightField, buildSolidMesh } from '../bspline-frame-builder/b-spline-gen/html/core/preview/terrain-mesh.js';
import {
  buildStlSolid, writeBinaryStl, parseBinaryStl, stlFileName, STL_UNITS,
} from '../bspline-frame-builder/b-spline-gen/html/core/stl-writer.js';
import { FakeTHREE, carvedPanel } from './helpers/drawn-panel.js';

const W = 7, H = 9, BOARD = { widthIn: W, heightIn: H };
const rec = (id, extra = {}) => normalizeFrameRecord({ templateId: id, ...extra });
const wavy = (x, y) => 1.5 + 0.3 * Math.sin(x * 1.3) * Math.cos(y * 0.7) + 0.02 * x;

/** The heights a carvedPanel grid was built from (its top z). */
const heightsOf = (grid) => { const n = grid.nx * grid.nz, h = new Float32Array(n); for (let k = 0; k < n; k++) h[k] = grid.topPos[k * 3 + 2]; return h; };

/** A board drawn by the REAL buildSolidMesh with the given back (flat at z = 0, or the normal-offset shell). */
function board(nx, nz, { back = 'shell', thick = 0.4, f = wavy } = {}) {
  const p = carvedPanel(W, H, nx, nz, f, thick);
  if (back === 'flat') {
    const off = new Float32Array(nx * nz * 3);
    for (let k = 0; k < nx * nz; k++) { off[k * 3] = p.grid.topPos[k * 3]; off[k * 3 + 1] = p.grid.topPos[k * 3 + 1]; off[k * 3 + 2] = 0; }
    const mesh = buildSolidMesh(FakeTHREE, p.grid.topPos, off, nx, nz, {});
    return { mesh, grid: { ...p.grid, botPos: off } };
  }
  return p;
}

/** Every edge of a parsed STL shared by exactly two triangles, in opposite directions (points matched by their float32 bits). */
function edgeReport(stl) {
  const ids = new Map(), id = (t, k) => {
    const key = `${stl.triangles[t * 9 + k * 3]},${stl.triangles[t * 9 + k * 3 + 1]},${stl.triangles[t * 9 + k * 3 + 2]}`;
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key);
  };
  const dir = new Map();
  let degenerate = 0;
  for (let t = 0; t < stl.count; t++) {
    const v = [id(t, 0), id(t, 1), id(t, 2)];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) degenerate++;
    for (let e = 0; e < 3; e++) { const k = `${v[e]}>${v[(e + 1) % 3]}`; dir.set(k, (dir.get(k) || 0) + 1); }
  }
  let unpaired = 0, overused = 0;
  for (const [k, n] of dir) {
    const [a, b] = k.split('>');
    if (n > 1) overused++;
    if ((dir.get(`${b}>${a}`) || 0) !== n) unpaired++;
  }
  return { unpaired, overused, degenerate, points: ids.size };
}

/** Signed volume of a parsed STL (> 0 = outward winding). */
function stlVolume(stl) {
  let v = 0;
  const T = stl.triangles;
  for (let t = 0; t < stl.count; t++) {
    const o = t * 9;
    v += T[o] * (T[o + 4] * T[o + 8] - T[o + 5] * T[o + 7]) - T[o + 1] * (T[o + 3] * T[o + 8] - T[o + 5] * T[o + 6]) + T[o + 2] * (T[o + 3] * T[o + 7] - T[o + 4] * T[o + 6]);
  }
  return v / 6;
}

/** The volume a set of DRAWN triangles encloses (positions + index), by the divergence theorem with F = (0, 0, z): only the
 *  faces that are not vertical count, each z(centroid) x its signed x,y area -- the 3D view's own meshes, never the writer's. */
function drawnVolume(parts) {
  let v = 0;
  for (const { pos, index } of parts) {
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
      const area = ((pos[b] - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[c] - pos[a]) * (pos[b + 1] - pos[a + 1])) / 2;
      v += area * (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
    }
  }
  return v;
}
const meshPart = (m) => ({ pos: m.geometry.attributes.position.array, index: Array.from(m.geometry.index.array) });

const zRange = (stl, axis = 2) => {
  let lo = Infinity, hi = -Infinity;
  for (let i = axis; i < stl.triangles.length; i += 3) { const z = stl.triangles[i]; if (z < lo) lo = z; if (z > hi) hi = z; }
  return [lo, hi];
};

const stlOf = (b, opts = {}, frameSpec = null) => parseBinaryStl(writeBinaryStl(buildStlSolid({
  heights: heightsOf(b.grid), nx: b.grid.nx, nz: b.grid.nz, widthIn: W, heightIn: H, offsetPts: b.grid.botPos, frameSpec,
}), opts));

describe('the STL of a small board (no frame): the 3D view\'s own solid', () => {
  for (const back of ['flat', 'shell']) {
    it(`${back} back: parses, watertight, outward, the drawn solid's volume, the model's z range`, () => {
      const b = board(36, 46, { back });
      const buf = writeBinaryStl(buildStlSolid({ heights: heightsOf(b.grid), nx: 36, nz: 46, widthIn: W, heightIn: H, offsetPts: b.grid.botPos }), { units: 'in', orientation: 'z-up' });
      const stl = parseBinaryStl(buf);
      expect(buf.byteLength).toBe(84 + 50 * stl.count);
      // top + back caps 2 x (35 x 45 x 2), the walls 2 per boundary edge (2 x 35 + 2 x 45)
      expect(stl.count).toBe(2 * 35 * 45 * 2 + 2 * (2 * 35 + 2 * 45));
      expect(edgeReport(stl)).toMatchObject({ unpaired: 0, overused: 0, degenerate: 0 });
      const vol = stlVolume(stl), drawn = drawnVolume([meshPart(b.mesh)]);
      expect(vol).toBeGreaterThan(0);
      expect(Math.abs(vol - drawn) / drawn).toBeLessThan(0.005);
      // the z range = the model's (the 3D view's Z ruler: the top and the back's points)
      let lo = Infinity, hi = -Infinity;
      for (let k = 2; k < b.grid.topPos.length; k += 3) for (const z of [b.grid.topPos[k], b.grid.botPos[k]]) { lo = Math.min(lo, z); hi = Math.max(hi, z); }
      const [zl, zh] = zRange(stl);
      expect(zl).toBeCloseTo(lo, 5);
      expect(zh).toBeCloseTo(hi, 5);
    });
  }

  it('Thicken off: the back is the stock bottom z = 0, a through cut (top below 0) is a hole', () => {
    const b = board(30, 40, { back: 'flat', f: (x, y) => 0.3 + 0.5 * Math.sin(x) }); // dips below 0 near x = -pi/2
    const solid = buildStlSolid({ heights: heightsOf(b.grid), nx: 30, nz: 40, widthIn: W, heightIn: H, offsetPts: null });
    const stl = parseBinaryStl(writeBinaryStl(solid, { units: 'in' }));
    expect(edgeReport(stl)).toMatchObject({ unpaired: 0, overused: 0 });
    let minTop = Infinity, maxTop = -Infinity;
    for (let k = 2; k < b.grid.topPos.length; k += 3) { minTop = Math.min(minTop, b.grid.topPos[k]); maxTop = Math.max(maxTop, b.grid.topPos[k]); }
    expect(minTop).toBeLessThan(0);
    expect(zRange(stl)).toEqual([0, expect.closeTo(maxTop, 5)]); // no wood below the stock bottom: the cut-through spot is open
    // the volume = the stock between 0 and the top (each grid triangle's prism, its thickness max(top, 0) at each corner)
    const field = buildHeightField(heightsOf(b.grid), 30, 40, W, H);
    let want = 0;
    for (let t = 0; t < field.indices.length; t += 3) {
      const [a, bb, c] = [field.indices[t] * 3, field.indices[t + 1] * 3, field.indices[t + 2] * 3], p = field.pos;
      const area = ((p[bb] - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (p[bb + 1] - p[a + 1])) / 2;
      want += area * (Math.max(0, p[a + 2]) + Math.max(0, p[bb + 2]) + Math.max(0, p[c + 2])) / 3;
    }
    expect(Math.abs(stlVolume(stl) - want) / want).toBeLessThan(0.005);
  });

  it('a back ABOVE the top (Thicken up) still winds outward', () => {
    const b = board(30, 40, { back: 'shell', thick: -0.3 });
    const stl = stlOf(b, { units: 'in' });
    expect(edgeReport(stl)).toMatchObject({ unpaired: 0, overused: 0 });
    expect(stlVolume(stl)).toBeGreaterThan(0);
    expect(Math.abs(stlVolume(stl) - Math.abs(drawnVolume([meshPart(b.mesh)]))) / stlVolume(stl)).toBeLessThan(0.005);
  });
});

describe('units and orientation', () => {
  const b = board(20, 26, { back: 'shell' });
  const solid = buildStlSolid({ heights: heightsOf(b.grid), nx: 20, nz: 26, widthIn: W, heightIn: H, offsetPts: b.grid.botPos });
  const inch = parseBinaryStl(writeBinaryStl(solid, { units: 'in', orientation: 'z-up' }));
  const mm = parseBinaryStl(writeBinaryStl(solid, { units: 'mm', orientation: 'z-up' }));
  const yup = parseBinaryStl(writeBinaryStl(solid, { units: 'mm', orientation: 'y-up' }));

  it('mm = inches x 25.4, point for point; the declared table says so', () => {
    expect(STL_UNITS.mm.perInch / STL_UNITS.in.perInch).toBe(25.4);
    expect(mm.count).toBe(inch.count);
    for (let i = 0; i < inch.triangles.length; i++) expect(mm.triangles[i]).toBeCloseTo(inch.triangles[i] * 25.4, 3);
    const [lo, hi] = zRange(inch), [lm, hm] = zRange(mm);
    expect(lm).toBeCloseTo(lo * 25.4, 3);
    expect(hm).toBeCloseTo(hi * 25.4, 3);
  });

  it('Y-up swaps the axes as the STEP does (x, z, -y), and stays outward + watertight', () => {
    for (let t = 0; t < mm.triangles.length; t += 3) {
      expect(yup.triangles[t]).toBe(mm.triangles[t]);
      expect(yup.triangles[t + 1]).toBe(mm.triangles[t + 2]);
      expect(yup.triangles[t + 2]).toBe(-mm.triangles[t + 1]);
    }
    expect(stlVolume(yup)).toBeGreaterThan(0);
    expect(edgeReport(yup)).toMatchObject({ unpaired: 0, overused: 0 });
  });
});

describe('trimmed to the frame (as the 3D view trims it), bars left out', () => {
  const CASES = [
    ...['template_1', 'template_2', 'template_3', 'template_4', 'template_5', 'template_6'].map((id) => [id, {}]),
    ['template_1', { panelLip: 0.0625 }],
    ['template_1', { panelLip: 0.0625, insetWindow: { enabled: true, cx: 0, cy: 0, w: 3, h: 3 } }],
    ['template_10', { insetWindow: { enabled: true, cx: 0, cy: 0.4, w: 2.2, h: 2.6 } }],
    ['template_18', { bars: false }],
  ];
  it.each(CASES)('%s %j: watertight, outward, the view\'s trimmed volume, its top area = the panel loop', (id, extra) => {
    const spec = frameSolidSpec(FRAME_DEFS, rec(id, extra), BOARD);
    expect(spec).not.toBeNull();
    // 'none' = Thicken off: the stock bottom z = 0 -- the same solid as a Flat back at 0 (this top never dips under 0)
    for (const back of ['shell', 'flat', 'none']) {
      const b = board(71, 91, { back: back === 'none' ? 'flat' : back });
      const offsetPts = back === 'none' ? null : b.grid.botPos;
      const solid = buildStlSolid({ heights: heightsOf(b.grid), nx: 71, nz: 91, widthIn: W, heightIn: H, offsetPts, frameSpec: spec });
      const stl = parseBinaryStl(writeBinaryStl(solid, { units: 'in' }));
      expect(edgeReport(stl)).toMatchObject({ unpaired: 0, overused: 0 });
      // the 3D view's own trimmed solid: the kept panel triangles + the rim (the walls are vertical: no volume term)
      const extras = applyFrameToPanel(FakeTHREE, b.mesh, b.grid, spec);
      const rim = extras.find((m) => m.name === 'frame-panel-rim');
      const drawn = drawnVolume([meshPart(b.mesh), meshPart(rim)]);
      const vol = stlVolume(stl);
      expect(vol).toBeGreaterThan(0);
      expect(Math.abs(vol - drawn) / drawn).toBeLessThan(0.005);
      // the top cap (the up-facing, non-vertical triangles above the back) covers exactly the panel loop minus the hole
      const loops = frameLoopsWorld(spec, b.grid);
      const loopArea = Math.abs(loops.panel.reduce((s, p, i) => { const q = loops.panel[(i + 1) % loops.panel.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
      const win = spec.insetWindow ? spec.insetWindow.hole : null;
      const hole = win ? (win.x2 - win.x1) * (win.y2 - win.y1) : 0;
      let up = 0, outside = 0;
      const T = stl.triangles;
      for (let t = 0; t < stl.count; t++) {
        const o = t * 9;
        const a2 = ((T[o + 3] - T[o]) * (T[o + 7] - T[o + 1]) - (T[o + 6] - T[o]) * (T[o + 4] - T[o + 1])) / 2;
        if (a2 > 1e-12 && stl.normals[t * 3 + 2] > 0) {
          up += a2;
          const cx = (T[o] + T[o + 3] + T[o + 6]) / 3, cy = (T[o + 1] + T[o + 4] + T[o + 7]) / 3;
          if (!pointInPolygon(cx, cy, loops.panel)) outside++;
        }
      }
      expect(outside).toBe(0);
      expect(up).toBeCloseTo(loopArea - hole, 3);
      // every wall (a vertical triangle) stands ON the panel loop or the window's hole -- none inside the board (a crack in
      // the top, e.g. a T-junction, would grow a wall there)
      const segs = loops.panel.map((p, i) => [p, loops.panel[(i + 1) % loops.panel.length]]);
      if (win) {
        const r = [[win.x1, win.y1], [win.x2, win.y1], [win.x2, win.y2], [win.x1, win.y2]].map(([x, y]) => ({ x: x - W / 2, y: H / 2 - y }));
        r.forEach((p, i) => segs.push([p, r[(i + 1) % 4]]));
      }
      const distToEdges = (x, y) => Math.min(...segs.map(([a, c]) => {
        const dx = c.x - a.x, dy = c.y - a.y, l2 = dx * dx + dy * dy || 1;
        const s = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
        return Math.hypot(a.x + dx * s - x, a.y + dy * s - y);
      }));
      let walls = 0, inner = 0;
      for (let t = 0; t < stl.count; t++) {
        const o = t * 9;
        const a2 = ((T[o + 3] - T[o]) * (T[o + 7] - T[o + 1]) - (T[o + 6] - T[o]) * (T[o + 4] - T[o + 1])) / 2;
        const zs = [T[o + 2], T[o + 5], T[o + 8]];
        if (Math.abs(a2) > 1e-9 || Math.max(...zs) - Math.min(...zs) < 0.05) continue; // a wall runs top -> back (a cap sliver does not)
        walls++;
        for (let k = 0; k < 3; k++) if (distToEdges(T[o + k * 3], T[o + k * 3 + 1]) > 1e-5) inner++;
      }
      expect(walls).toBeGreaterThan(0);
      expect(inner).toBe(0);
      // no frame bar in the file: nothing reaches down to the frame bottom (below the back) or out past the panel loop
      let minX = Infinity, maxX = -Infinity;
      for (let i = 0; i < T.length; i += 3) { minX = Math.min(minX, T[i]); maxX = Math.max(maxX, T[i]); }
      const loopX = loops.panel.map((p) => p.x);
      expect(minX).toBeGreaterThanOrEqual(Math.min(...loopX) - 1e-5);
      expect(maxX).toBeLessThanOrEqual(Math.max(...loopX) + 1e-5);
    }
  });
});

// review R3 (2026-12-28): the frame trim's remembered plan holds the whole panel's x, y and pieces; the STL download (its
// own, finer grid) kept one for the session next to the view's. It reads the view's plan, never stores one.
describe('the STL download keeps no trim plan of its own', () => {
  it('after the view\'s trim and a download: only the view\'s plan is held; the download is the same as from scratch', () => {
    const spec = frameSolidSpec(FRAME_DEFS, rec('template_1', {}), BOARD);
    _forgetClipPlans();
    const b = board(41, 53);
    applyFrameToPanel(FakeTHREE, b.mesh, b.grid, spec);
    expect(_clipPlanCount()).toBe(1);
    const solidOf = () => buildStlSolid({ heights: heightsOf(b.grid), nx: 41, nz: 53, widthIn: W, heightIn: H, offsetPts: b.grid.botPos, frameSpec: spec });
    const afterView = solidOf();
    expect(_clipPlanCount()).toBe(1);
    _forgetClipPlans();
    const scratch = solidOf();
    expect(_clipPlanCount()).toBe(0);
    expect(Array.from(afterView.positions)).toEqual(Array.from(scratch.positions));
    expect(Array.from(afterView.index)).toEqual(Array.from(scratch.index));
  });
});

describe('file name', () => {
  it('the project name + .stl; none = B-Spline.stl', () => {
    expect(stlFileName('Fred board')).toBe('Fred board.stl');
    expect(stlFileName('folder/x:y')).toBe('folderxy.stl');
    expect(stlFileName(null)).toBe('B-Spline.stl');
  });
});

describe('the real buildHeightField is the top', () => {
  it('the STL top points are the heights grid (untrimmed)', () => {
    const b = board(12, 15, { back: 'flat' });
    const heights = heightsOf(b.grid);
    const solid = buildStlSolid({ heights, nx: 12, nz: 15, widthIn: W, heightIn: H, offsetPts: b.grid.botPos });
    const field = buildHeightField(heights, 12, 15, W, H);
    for (let i = 0; i < field.pos.length; i++) expect(solid.positions[i]).toBe(field.pos[i]);
  });
});
