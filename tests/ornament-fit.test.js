/**
 * Ornament FIT (Fred 2026-12-28, "some of the ornaments should actually adapt to the shape of the quoin"): each motif names
 * how it takes a piece that is not a plain rectangle (core/bricks/ornaments.js ORNAMENT_FITS, ORNAMENT_MOTIFS fit) --
 * fixed (radial tiles keep their proportions, inside the largest circle that fits), follow (strips run along the piece's
 * own course, bending with a curved side), warp (the lozenge's cell stretched over the four sides), outline (the Bead
 * border, inside every edge). Real lays through the app's own path (layBoard: frameBandsOf -> brickLayInput ->
 * generateBricks), heights through the app's own rule (brickTopHeight / quoinTopHeight).
 *
 * The PIN: a plain rectangle lays exactly as phase 1 did (the hash below was taken on e2e2eef9, before fit existed).
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));

import { layBoard, pascalLike, sha } from './brick-legacy-board-helpers.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import * as ORN from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornaments.js';
import { brickTopHeight, quoinTopHeight, faceTopIn } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-profile.js';
import { quoinParamsOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { ornamentFamilyMotifs } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornament-families.js';
import { pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';
import * as TOOL from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { boardPrimitives } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const { ORNAMENT_MOTIFS, ornamentDepthOf, ornamentFrame } = ORN;
const SET = { reliefIn: 0.125, reliefMaxIn: 0.25 };
/** `corner`: null, 'rosette' (the Rosette corner: its Bold rosette) or custom(motif) -- the corner stones' motif is the
 *  Ornaments' Blocks pick (ornament-families, Fred 2026-12-31: the Corners motif rows moved there) */
const settingsOf = (preset, size, corner = null) => {
  const motif = corner === 'rosette' ? 'bold_rosette' : corner && corner.motif;
  const frameQuoin = corner && typeof corner === 'object' ? (({ motif: _m, ...q }) => q)(corner) : corner; // eslint-disable-line no-unused-vars
  return pascalLike({
    setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPreset: preset, frameBandPatterns: [],
    sizeByElement: { wall: size, frame: size, brush: 0.75 }, reliefIn: 0.125,
    edgeByElement: { wall: null, frame: null, brush: null }, seed: 7, frameQuoin, frameOrnaments: motif ? { blocks: { motif } } : null });
};
const custom = (motif, over = {}) => ({ ...quoinParamsOf('rosette'), type: 'custom', motif, ...over });
const heightOf = (b, x, y) => (b.quoinLook ? quoinTopHeight(x, y, b, SET, 7) : brickTopHeight(x, y, b, SET, 7));
const motifOf = (b) => (b.ornament ? b.ornament.id : b.quoinLook && b.quoinLook.face === 'motif' ? b.quoinLook.motif : null);
const QUOIN_UP = { x: 0, y: -1 };
/** the test's OWN rectangle check (not the module's): 4 corners after dropping straight-through points, all square */
function isRect(P) {
  const Q = P.filter((b, i) => {
    const a = P[(i + P.length - 1) % P.length], c = P[(i + 1) % P.length];
    return Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) > 1e-6 * Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y);
  });
  if (Q.length !== 4) return false;
  return Q.every((b, i) => { const a = Q[(i + 3) % 4], c = Q[(i + 1) % 4]; return Math.abs((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) <= 0.02 * Math.hypot(a.x - b.x, a.y - b.y) * Math.hypot(c.x - b.x, c.y - b.y); });
}
/** points on an n x n grid over the piece's box that fall inside it */
function samples(P, n) {
  const xs = P.map((p) => p.x), ys = P.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = x0 + ((i + 0.5) / n) * (x1 - x0), y = y0 + ((j + 0.5) / n) * (y1 - y0);
    if (pointInPolygon(x, y, P)) out.push({ x, y });
  }
  return out;
}
const edgeDist = (x, y, P) => {
  let d = Infinity;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[j], b = P[i], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy, t = L2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2)) : 0;
    d = Math.min(d, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
  }
  return d;
};

describe('every motif declares its fit, from one vocabulary', () => {
  it('radial tiles fixed, the lozenge warp, the strips follow, the Bead border outline -- and the Ornaments Blocks picker lists it', () => {
    expect(Object.keys(ORN.ORNAMENT_FITS || {})).toEqual(['fixed', 'follow', 'warp', 'outline', 'clip']);
    const fitOf = Object.fromEntries(Object.entries(ORNAMENT_MOTIFS).map(([id, m]) => [id, m.fit]));
    expect(fitOf).toEqual({
      leaf_cross: 'fixed', tudor_rose: 'fixed', quatrefoil: 'fixed', bold_rosette: 'fixed', rosette: 'fixed', lozenge: 'warp', fleur_cross: 'fixed',
      five_petal: 'follow', bead: 'follow', bead_reel: 'follow', sawtooth: 'follow', egg_dart: 'follow', bead_border: 'outline',
      // the wall photo's tiles (2026-12-30): keep their proportions (the palmette too: it stands up, never stretched)
      layered_daisy: 'fixed', whirl_rosette: 'fixed', four_scrolls: 'fixed', palmette: 'fixed', four_flowers: 'fixed', acanthus_rosette: 'fixed',
      // the stone fills (2026-12-31): a periodic field clipped inside any piece
      ...Object.fromEntries(['fill_vermiculated', 'fill_diaper', 'fill_diaper_course', 'fill_hex_star', 'fill_dots', 'fill_fish_scale', 'fill_woven', 'fill_hazarbaf_pinwheel', 'fill_hazarbaf_stars', 'fill_star_lattice', 'fill_star_rosettes', 'fill_girih8', 'fill_girih12', 'fill_girih8_filled', 'fill_arabesque', 'fill_floral', 'fill_vine', 'fill_fan', 'fill_fan_v', 'fill_reeding'].map((id) => [id, 'clip'])),
    });
    expect(ornamentFamilyMotifs('blocks')).toContain('bead_border');
    expect(ORN.ornamentIconSvg('bead_border', 30)).toMatch(/^<svg [^>]*><rect /);
  });
});

describe('PIN: a plain rectangle lays exactly as phase 1 (taken on e2e2eef9, before fit)', () => {
  // every ornament band piece and motif corner stone on the 9 x 12 board, each preset, plain / Rosette / Custom corners
  const CASES = [
    ['ornamental_band', 1, null], ['ornamental_band_bold', 1.25, null], ['ornamental_band_beveled', 1, null],
    ['ornamental_band', 1, 'rosette'], ['ornamental_band_bold', 1.25, custom('lozenge')],
    // (ornament-families: the Corners' motif relief override retired -- the pick is the motif; the hash re-taken on stone-fills
    // fcc09265 with the override dropped, through the old Corners motif path: the Blocks pick lays the same)
    ['ornamental_band', 1, custom('quatrefoil', { edge: 'chamfer' })], ['ornamental_band_bold', 1.25, custom('fleur_cross', { size: 1.25 })],
  ];
  it('every rectangle ornament piece on a rectangle board hashes as before (the only others: the inner band\'s mitred corner tiles)', () => {
    const rows = [];
    for (const [preset, size, q] of CASES) {
      const r = layBoard(settingsOf(preset, size, q), { templateId: null, W: 9, H: 12 });
      const pieces = r.frameBricks.filter((b) => motifOf(b));
      expect(pieces.length).toBeGreaterThan(20);
      for (const b of pieces) {
        if (!isRect(b.polygon)) { expect(b.polygon.length, `${preset} ${b.id}`).toBe(5); continue; } // a tile the band's mitre cuts a corner off
        rows.push([b.id, motifOf(b), ...samples(b.polygon, 9).map((p) => +heightOf(b, p.x, p.y).toFixed(6))]);
      }
    }
    expect(rows.length).toBe(370);
    expect(sha(rows)).toBe('833347d7b421c69e'); // accent-lift-only (2027-01-01): the Rosette corner stones are accents, so the rule steps the plain tiles down
  });
  it('the straight runs of a curved board (Arched Head) lay as before; only its curved / slanted pieces change', () => {
    const r = layBoard(settingsOf('ornamental_band', 1, 'rosette'), { templateId: 'template_18', W: 9, H: 12 });
    const pieces = r.frameBricks.filter((b) => motifOf(b));
    const rect = pieces.filter((b) => isRect(b.polygon)), other = pieces.filter((b) => !isRect(b.polygon));
    expect(rect.length).toBeGreaterThan(8);
    expect(other.length).toBeGreaterThan(5);
    const rows = rect.map((b) => [b.id, motifOf(b), ...samples(b.polygon, 9).map((p) => +heightOf(b, p.x, p.y).toFixed(6))]);
    expect(rows.length).toBe(11);
    expect(sha(rows)).toBe('30eb825c3a16a60d'); // (accent-lift-only: as above)
  });
});

describe('the whole-cell rule reads the fit: a cut-down fixed tile lays plain', () => {
  it('the plain Ornamental band on a rectangle: the mitre-cut corner tiles (over a third cut off) carry no rosette; the run\'s whole tiles still do', () => {
    const r = layBoard(settingsOf('ornamental_band', 1, null), { templateId: null, W: 9, H: 12 });
    const tiles = r.frameBricks.filter((b) => b.bandIndex === 1);
    const cut = tiles.filter((b) => b.polygon.length === 5 && !isRect(b.polygon) && Math.min(...b.polygon.map((p) => p.y)) < 1.5 && Math.max(...b.polygon.map((p) => p.x)) > 7);
    expect(cut.length).toBeGreaterThan(0);
    for (const b of cut) expect(b.ornament, b.id).toBeUndefined();
    expect(tiles.filter((b) => b.ornament && isRect(b.polygon)).length).toBeGreaterThan(10);
  });
});

describe('fixed: a radial tile keeps its proportions on a slanted or arched stone', () => {
  // the Trapezoid's corner stones are slanted (its sides lean), the Arched Head's springer stones follow the arch
  for (const [name, tpl, preset, size] of [['Trapezoid', 'template_20', 'ornamental_band_bold', 1.25], ['Arched Head', 'template_18', 'ornamental_band', 1]]) {
    it(`${name}: the Bold rosette is as wide as it is tall (never stretched to the stone's box) and its rim runs along every edge`, () => {
      const r = layBoard(settingsOf(preset, size, 'rosette'), { templateId: tpl, W: 9, H: 12 });
      const stones = r.frameBricks.filter((b) => b.quoinLook && b.quoinLook.face === 'motif' && !isRect(b.polygon));
      expect(stones.length).toBeGreaterThan(0);
      for (const s of stones) {
        const fr = ornamentFrame(s.polygon, QUOIN_UP, 1), top = faceTopIn(s, SET), depth = ornamentDepthOf('bold_rosette');
        const pts = samples(s.polygon, 70), deep = Math.max(...pts.map((p) => edgeDist(p.x, p.y, s.polygon)));
        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, standing = 0, rimLow = 0, rimN = 0;
        for (const p of pts) {
          const h = quoinTopHeight(p.x, p.y, s, SET, 7), d = edgeDist(p.x, p.y, s.polygon);
          if (d < 0.03 * deep) { rimN++; if (h < top - 0.5 * depth) rimLow++; continue; } // the rim, right at the edge
          if (d < 0.25 * deep || h < top - 0.5 * depth) continue; // the motif's own forms, clear of the rim
          standing++;
          const u = p.x * fr.ux + p.y * fr.uy, v = p.x * fr.vx + p.y * fr.vy;
          u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
        }
        expect(standing).toBeGreaterThan(50);
        expect((u1 - u0) / (v1 - v0), s.id).toBeGreaterThan(0.9);
        expect((u1 - u0) / (v1 - v0), s.id).toBeLessThan(1.1);
        expect(rimN).toBeGreaterThan(10);
        expect(rimLow, `${s.id}: the rim breaks along an edge`).toBe(0);
      }
    });
  }
});

describe('follow: a strip on a curved band runs along the curve', () => {
  it('Arched Head: every curved Bead piece carries whole beads along its own mid line, the ground at both of its long edges', () => {
    const r = layBoard(settingsOf('ornamental_band', 1, null), { templateId: 'template_18', W: 9, H: 12 });
    const curved = r.frameBricks.filter((b) => b.ornament && ORNAMENT_MOTIFS[b.ornament.id].kind === 'strip' && b.polygon.length > 4);
    expect(curved.length).toBeGreaterThan(4);
    let checked = 0;
    for (const b of curved) {
      const top = faceTopIn(b, SET), depth = ornamentDepthOf(b.ornament.id);
      // the piece's DEEPEST line: points as far from both long edges as it gets -- along a curved piece that is the arc's
      // own mid line. The beads' crowns (the face) stand on it, a whole bead's worth of them.
      const pts = samples(b.polygon, 70), deep = Math.max(...pts.map((p) => edgeDist(p.x, p.y, b.polygon)));
      const mid = pts.filter((p) => edgeDist(p.x, p.y, b.polygon) > 0.85 * deep);
      if (mid.length < 4) continue;
      checked++;
      const crowns = pts.filter((p) => brickTopHeight(p.x, p.y, b, SET, 7) > top - 0.1 * depth);
      expect(crowns.length, b.id).toBeGreaterThan(0);
      // every crown sits on the mid band of the piece (a bead centred across it), none near a long edge
      for (const p of crowns) expect(edgeDist(p.x, p.y, b.polygon), b.id).toBeGreaterThan(0.6 * deep);
    }
    expect(checked).toBeGreaterThan(2);
  });
});

describe('outline: the Bead border runs inside every edge of the stone, slanted and curved ones too', () => {
  for (const [name, tpl, preset, size] of [['Trapezoid', 'template_20', 'ornamental_band_bold', 1.25], ['Arched Head', 'template_18', 'ornamental_band', 1], ['rectangle', null, 'ornamental_band', 1]]) {
    it(`${name}: a string of beads at one distance from every edge, in a channel; the margin and the field at the face`, () => {
      const r = layBoard(settingsOf(preset, size, custom('bead_border')), { templateId: tpl, W: 9, H: 12 });
      const stones = r.frameBricks.filter((b) => b.quoinLook && b.quoinLook.face === 'motif');
      expect(stones.length).toBeGreaterThan(0);
      for (const s of stones) {
        expect(s.quoinLook.motif).toBe('bead_border');
        const top = faceTopIn(s, SET), depth = ornamentDepthOf('bead_border'), S = ORN.ornamentSizeOf(s.polygon, 'bead_border', QUOIN_UP);
        expect(S, s.id).toBeGreaterThan(0.5);
        const at = (lo, hi) => samples(s.polygon, 120).filter((p) => { const d = edgeDist(p.x, p.y, s.polygon); return d >= lo * S && d <= hi * S; }).map((p) => quoinTopHeight(p.x, p.y, s, SET, 7));
        const B = ORNAMENT_MOTIFS.bead_border.outline, gap = B.insetS + B.beadR; // the bead's outer reach; the clear channel beyond it
        const line = at(B.insetS - 0.01, B.insetS + 0.01), channel = at(gap + 0.25 * B.clearS, gap + 0.75 * B.clearS);
        const margin = at(0, 0.5 * (B.insetS - B.beadR - B.clearS - B.wallS)), field = at(gap + B.clearS + B.wallS + 0.01, gap + B.clearS + B.wallS + 0.03);
        expect(line.length, s.id).toBeGreaterThan(20);
        expect(line.filter((h) => h > top - 0.15 * depth).length, `${s.id}: bead crowns on the line`).toBeGreaterThan(0.3 * line.length);
        expect(line.filter((h) => h < top - 0.85 * depth).length, `${s.id}: gaps between the beads`).toBeGreaterThan(0);
        for (const h of channel) expect(h, `${s.id}: the channel`).toBeLessThan(top - 0.85 * depth);
        for (const h of [...margin, ...field]) expect(h, `${s.id}: the face`).toBeGreaterThan(top - 1e-9);
      }
    });
  }
});

describe('the corner note reads the band stack the frame LAYS (detection only)', () => {
  it('template_18\'s narrow neck lays 1 of 3 bands: a size 1 Bold rosette corner is a small stone, and the note says so', () => {
    const W = 12, H = 16, tpl = 'template_18', s = settingsOf('ornamental_band', 1, custom('bold_rosette', { size: 1 }));
    const editor = { _mW: W, _mH: H, _sketchLayer: { node: { querySelectorAll: () => [], querySelector: () => null } }, _layers: [] };
    const laid = TOOL.frameLaidStackDepthFor && TOOL.frameLaidStackDepthFor(editor, s, { primitives: boardPrimitives(tpl, W, H), templateId: tpl });
    const declared = TOOL.frameQuoinRiskCtx(s).stackDepth;
    expect(laid).toBeGreaterThan(0);
    expect(laid).toBeLessThan(0.6 * declared);
    // the corner stones really lay at the corner size x the LAID stack (the note reads what is laid)
    const r = layBoard(s, { templateId: tpl, W, H });
    const stones = r.frameBricks.filter((b) => b.quoinPart === 'stone' && !b.quoinChain);
    expect(stones.length).toBeGreaterThan(0);
    const side = (b) => Math.min(Math.max(...b.polygon.map((p) => p.x)) - Math.min(...b.polygon.map((p) => p.x)), Math.max(...b.polygon.map((p) => p.y)) - Math.min(...b.polygon.map((p) => p.y)));
    expect(Math.min(...stones.map(side))).toBeLessThan(1.25 * laid);
    expect(Math.min(...stones.map(side))).toBeLessThan(ORNAMENT_MOTIFS.bold_rosette.minIn.raised.rounded);
    // the note the Corners card shows for this board names the Bold rosette's minimum (never a clamp: the stones still lay)
    expect(TOOL.frameQuoinRisksFor(s, laid).join(' ')).toMatch(/Bold rosette needs a 0\.875 in corner/);
    // a board that lays the declared stack (the plain rectangle) reads no laid depth: the note as before
    expect(TOOL.frameLaidStackDepthFor(editor, s, { primitives: boardPrimitives(null, W, H), templateId: null })).toBeNull();
  });
});
