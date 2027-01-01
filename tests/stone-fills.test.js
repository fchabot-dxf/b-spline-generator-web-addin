/**
 * stone-fills (Fred 2026-12-31, picked from .evidence/stone-fills/sheet.png): the FILL motifs (core/bricks/stone-fills.js,
 * ORNAMENT_MOTIFS fit 'clip') and the OUTLINE faces (QUOIN_PARAMS.face stepped / sunk_panel / pulvinated / boss). Real
 * pieces from the app's own lay (layBoard: frameBandsOf -> brickLayInput -> generateBricks), heights through the app's own
 * rules (quoinTopHeight / ornamentCutIn). Owner rulings: no tool limit (no size note, no dropped pit), one Fill scale and one
 * Fill border shared by every fill (border 0 = to the edge, absent = auto), fills are ordinary ornaments any piece takes.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));

import { layBoard, pascalLike } from './brick-legacy-board-helpers.js';
import { ORNAMENT_MOTIFS, ORNAMENT_TILE_IDS, ornamentCutIn, ornamentDepthOf, ornamentSizeNote, ornamentSizeOf, ornamentFits, ornamentIconSvg, isFillMotif } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornaments.js';
import { ornamentFamilyMotifs } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornament-families.js';
import { quoinTopHeight, faceTopIn, STONE_FACES } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-profile.js';
import { QUOIN_PARAMS, quoinParamsOf } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

// the sheet's fills, one entry each (the owner's pick of 2026-12-31)
const FILLS = ['fill_vermiculated', 'fill_diaper', 'fill_diaper_course', 'fill_hex_star', 'fill_dots', 'fill_fish_scale', 'fill_woven',
  'fill_hazarbaf_pinwheel', 'fill_hazarbaf_stars', 'fill_star_lattice', 'fill_star_rosettes', 'fill_girih8', 'fill_girih12', 'fill_girih8_filled',
  'fill_arabesque', 'fill_floral', 'fill_vine', 'fill_fan', 'fill_fan_v', 'fill_reeding'];
const OUTLINE_FACES = ['stepped', 'sunk_panel', 'pulvinated', 'boss'];
const SET = { reliefIn: 0.125, reliefMaxIn: 0.25 };
const UP = { x: 0, y: -1 };
const settingsOf = (preset, size, frameQuoin = null, over = {}) => pascalLike({
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPreset: preset, frameBandPatterns: [],
  sizeByElement: { wall: size, frame: size, brush: 0.75 }, reliefIn: 0.125, edgeByElement: { wall: null, frame: null, brush: null }, seed: 7, frameQuoin, ...over });
const custom = (over) => ({ ...quoinParamsOf('rosette'), type: 'custom', ...over });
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
const area = (P) => Math.abs(P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p.x * q.y - q.x * p.y; }, 0)) / 2;

// ---------------------------------------------------------------------------------------------- the real app's pieces
const RECT = { templateId: null, W: 9, H: 12 };
const rectLay = layBoard(settingsOf('ornamental_band', 1), RECT);
const archLay = layBoard(settingsOf('ornamental_band', 1), { templateId: 'template_18', W: 9, H: 12 });
const keyLay = layBoard(settingsOf('arch_keystone', 1), { templateId: 'template_2', W: 9, H: 12 });
const strip = rectLay.frameBricks.find((b) => b.ornament && ORNAMENT_MOTIFS[b.ornament.id].kind === 'strip' && b.polygon.length === 4);
const wedge = archLay.frameBricks.find((b) => b.ornament && ORNAMENT_MOTIFS[b.ornament.id].kind === 'strip' && b.polygon.length > 4);
const keystone = (keyLay.archBricks || []).find((b) => b.part === 'keystone');
/** a corner stone of the rectangle board: a Custom corner with face `q.face`; a fill / motif (`q.motif`, its motifScale /
 *  motifBorder) is the Ornaments' Blocks pick (ornament-families, 2026-12-31: the Corners motif rows moved there) */
const cornerOf = ({ motif, motifScale, motifBorder, ...q }) => {
  const frameOrnaments = motif ? { blocks: { motif, ...(motifScale != null ? { scale: motifScale } : {}), ...(motifBorder != null ? { border: motifBorder } : {}) } } : null;
  const face = q.face === 'motif' ? 'plain' : q.face;
  return layBoard(settingsOf('ornamental_band', 1, custom({ ...q, face }), { frameOrnaments }), RECT).frameBricks
    .find((b) => b.quoinLook && b.quoinLook.face === q.face && b.quoinPart === 'stone' && !b.quoinChain);
};

describe('the sheet\'s fills are ordinary ornaments (one ORNAMENT_MOTIFS entry each, fit \'clip\')', () => {
  it('every fill is a tile of the one table, after the existing motifs, in the Ornaments\' stone pickers under its Fills heading', () => {
    for (const id of FILLS) {
      expect(ORNAMENT_MOTIFS[id], id).toBeTruthy();
      expect([ORNAMENT_MOTIFS[id].fit, ORNAMENT_MOTIFS[id].kind, ORNAMENT_MOTIFS[id].group], id).toEqual(['clip', 'tile', 'fill']);
      expect(ORNAMENT_MOTIFS[id].clip.kind, id).toBeTruthy();
    }
    expect(ORNAMENT_TILE_IDS.slice(-FILLS.length)).toEqual(FILLS);
    // (ornament-families: the Blocks / Curve stones pickers offer the tiles; the main/brick-panel.js grid heads the fills)
    for (const key of ['blocks', 'curve']) expect(ornamentFamilyMotifs(key), key).toEqual(ORNAMENT_TILE_IDS);
    expect(FILLS.every((id) => isFillMotif(id))).toBe(true);
    expect(isFillMotif('bold_rosette')).toBe(false);
    for (const id of FILLS) expect(ornamentIconSvg(id, 30), id).toMatch(/^<svg [^>]*><rect /);
    expect(new Set(FILLS.map((id) => ornamentIconSvg(id, 30))).size).toBe(FILLS.length); // each its own tile
  });
  it('the real pieces this test lays exist (a band strip, a curve wedge, a keystone)', () => {
    expect(strip).toBeTruthy();
    expect(wedge).toBeTruthy();
    expect(keystone).toBeTruthy();
  });
});

describe('every fill carves a real relief on a corner stone, a band strip, a curve wedge and a keystone', () => {
  for (const id of FILLS) {
    it(id, () => {
      const depth = ornamentDepthOf(id);
      // the corner stone: the Ornaments' Blocks pick (applyOrnamentFamilies -> quoinTopHeight)
      const stone = cornerOf({ face: 'motif', motif: id });
      expect(stone, id).toBeTruthy();
      expect(stone.quoinLook.motif).toBe(id);
      const top = faceTopIn(stone, SET);
      const pieces = [
        ['corner', stone.polygon, (x, y) => quoinTopHeight(x, y, stone, SET, 7) - top],
        ['strip', strip.polygon, (x, y) => ornamentCutIn({ id, up: strip.ornament.up, run: true }, strip.polygon, x, y)],
        ['wedge', wedge.polygon, (x, y) => ornamentCutIn({ id, up: wedge.ornament.up, run: true }, wedge.polygon, x, y)],
        ['keystone', keystone.polygon, (x, y) => ornamentCutIn({ id, up: UP }, keystone.polygon, x, y)],
      ];
      for (const [name, P, h] of pieces) {
        expect(ornamentFits(P, id, UP), `${id} ${name}`).toBe(true);
        const hs = samples(P, 90).map((p) => h(p.x, p.y));
        const lo = Math.min(...hs), hi = Math.max(...hs), cut = hs.filter((v) => v < -0.05 * depth).length / hs.length;
        expect(hi, `${id} ${name}: never above the face`).toBeLessThanOrEqual(1e-9);
        expect(lo, `${id} ${name}: never below its depth`).toBeGreaterThanOrEqual(-depth - 1e-9);
        expect(lo, `${id} ${name}: a real relief`).toBeLessThan(-0.5 * depth);
        expect(cut, `${id} ${name}: carved area`).toBeGreaterThan(0.04);
        expect(cut, `${id} ${name}: not one flat sunk face`).toBeLessThan(0.995);
      }
    });
  }
});

describe('the Fill border: one shared value, 0 = the fill runs to the edge, absent = the auto margin', () => {
  const sq = keystone.polygon;
  for (const id of FILLS) {
    it(`${id}: border 0 carves more and right up to the edge; the auto border keeps a plain margin`, () => {
      const pts = samples(sq, 110), at = (o) => pts.map((p) => ornamentCutIn({ id, up: UP, ...o }, sq, p.x, p.y));
      const auto = at({}), zero = at({ borderIn: 0 }), wide = at({ borderIn: 0.15 });
      const carved = (hs) => hs.filter((v) => v < -1e-4).length;
      // within 0.04 in of the edge: inside the auto margin (0.045 in at least), and inside the reach of every fill at border 0
      // (the vermiculation's outer ridge and a punched dot's own radius are the pattern's, not a margin)
      const nearEdge = (hs) => hs.filter((v, k) => v < -1e-4 && edgeDist(pts[k].x, pts[k].y, sq) < 0.04).length;
      expect(carved(zero), id).toBeGreaterThan(carved(auto));
      expect(carved(auto), id).toBeGreaterThan(carved(wide));
      expect(nearEdge(auto), `${id}: the auto margin is plain`).toBe(0);
      expect(nearEdge(zero), `${id}: border 0 reaches the edge`).toBeGreaterThan(0);
    });
  }
});

/** the repeats along a line: how many times the cut crosses half the line's own deepest cut going down */
function repeats(id, P, a, b, o, n = 3000) {
  const hs = [];
  for (let i = 0; i <= n; i++) hs.push(ornamentCutIn({ id, up: UP, borderIn: 0, ...o }, P, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n));
  const lim = 0.5 * Math.min(...hs);
  let count = 0;
  for (let i = 1; i <= n; i++) if (hs[i - 1] >= lim && hs[i] < lim) count++;
  return count;
}
describe('the Fill scale: 0.5 doubles the repeats (every lateral length x the scale, the depth kept)', () => {
  // a 4 x 2 in piece, its pole at (2, 1): a lattice is anchored there, so a line through it reads the same slice of the
  // pattern at both scales; the vermiculation (anchored on the board, random) is read over nine lines
  const big = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }];
  const along = [[{ x: 0.2, y: 1 }, { x: 3.8, y: 1 }]], across = [[{ x: 2, y: 0.05 }, { x: 2, y: 1.95 }]];
  const many = Array.from({ length: 9 }, (_, k) => [{ x: 0.2, y: 0.2 + 0.2 * k }, { x: 3.8, y: 0.2 + 0.2 * k }]);
  for (const [id, lines] of [['fill_diaper', along], ['fill_dots', along], ['fill_fish_scale', across], ['fill_star_lattice', along], ['fill_hex_star', along],
    ['fill_woven', along], ['fill_reeding', across], ['fill_hazarbaf_pinwheel', along], ['fill_girih12', along], ['fill_arabesque', along], ['fill_vermiculated', many]]) {
    it(id, () => {
      const count = (o) => lines.reduce((a, [p, q]) => a + repeats(id, big, p, q, o), 0);
      const one = count({}), half = count({ scale: 0.5 });
      expect(one, id).toBeGreaterThan(3);
      expect(half / one, `${id}: ${one} -> ${half}`).toBeGreaterThan(1.75);
      expect(half / one, `${id}: ${one} -> ${half}`).toBeLessThan(2.3);
      // the depth is kept
      const lo = (o) => Math.min(...samples(big, 200).map((p) => ornamentCutIn({ id, up: UP, ...o }, big, p.x, p.y)));
      expect(Math.abs(lo({ scale: 0.5 }) - lo({})), id).toBeLessThan(0.15 * ornamentDepthOf(id));
    });
  }
  it('scale k IS the pattern drawn k times smaller: the fill at scale 0.5 on a piece = the fill at scale 1 on the piece twice as big', () => {
    const big2 = big.map((p) => ({ x: 2 * p.x, y: 2 * p.y }));
    // (not the vine: its wave is fitted to the piece, a smaller scale lays more rows of it; nor the rosettes: an app motif
    // reads its own real size)
    for (const id of FILLS.filter((f) => f !== 'fill_vine' && f !== 'fill_star_rosettes')) for (let i = 0; i < 60; i++) {
      const x = 0.1 + 0.063 * i, y = 0.1 + 0.03 * i;
      expect(ornamentCutIn({ id, up: UP, scale: 0.5, borderIn: 0.05 }, big, x, y), id).toBeCloseTo(ornamentCutIn({ id, up: UP, borderIn: 0.1 }, big2, 2 * x, 2 * y), 9);
    }
  });
  it('the Blocks pick carries the scale and the border onto the stone (applyOrnamentFamilies -> quoinTopHeight)', () => {
    expect(cornerOf({ face: 'motif', motif: 'fill_diaper' }).quoinLook).not.toHaveProperty('motifScale');
    const s1 = cornerOf({ face: 'motif', motif: 'fill_diaper' }), s2 = cornerOf({ face: 'motif', motif: 'fill_diaper', motifScale: 0.5, motifBorder: 0 });
    expect(s2.quoinLook).toMatchObject({ motifScale: 0.5, motifBorder: 0 });
    const diff = samples(s1.polygon, 40).reduce((a, p) => a + Math.abs(quoinTopHeight(p.x, p.y, s1, SET, 7) - quoinTopHeight(p.x, p.y, s2, SET, 7)), 0);
    expect(diff).toBeGreaterThan(0.05);
  });
});

describe('no tool limit (Fred 2026-12-31, "Oublie la limite de la mèche")', () => {
  it('no fill gives a size note, however small the piece, in any style, as a tile or a corner', () => {
    for (const id of FILLS) for (const relief of ['raised', 'incised']) for (const profile of ['rounded', 'beveled']) {
      expect(ornamentSizeNote(id, 0.05, { profile, relief, what: 'corner' }), id).toBe(null);
      expect(ornamentSizeNote(id, 0.05, { profile, relief }), id).toBe(null);
    }
  });
  it('a tiny piece still carves its fill (nothing is dropped for the ball): a 0.15 in stone at scale 0.25', () => {
    const tiny = [{ x: 0, y: 0 }, { x: 0.15, y: 0 }, { x: 0.15, y: 0.15 }, { x: 0, y: 0.15 }];
    for (const id of ['fill_vermiculated', 'fill_woven', 'fill_star_lattice', 'fill_dots', 'fill_hazarbaf_stars']) {
      expect(ornamentSizeOf(tiny, id, UP)).toBeCloseTo(0.15, 3);
      const lo = Math.min(...samples(tiny, 80).map((p) => ornamentCutIn({ id, up: UP, scale: 0.25, borderIn: 0.01 }, tiny, p.x, p.y)));
      expect(lo, id).toBeLessThan(-0.5 * ornamentDepthOf(id));
    }
  });
});

describe('the fill\'s style: Incised is the other sign inside the border; a band run is one continuous strip', () => {
  it('incised: the raised fill\'s ground at the face, its high parts cut, the border at the face', () => {
    const P = keystone.polygon, depth = ornamentDepthOf('fill_woven');
    for (const p of samples(P, 50)) {
      const r = ornamentCutIn({ id: 'fill_woven', up: UP }, P, p.x, p.y), inc = ornamentCutIn({ id: 'fill_woven', up: UP, relief: 'incised' }, P, p.x, p.y);
      if (edgeDist(p.x, p.y, P) < 0.04) expect(inc).toBe(0);
      else if (edgeDist(p.x, p.y, P) > 0.1) expect(inc).toBeCloseTo(-depth - r, 9);
    }
  });
  it('two strip pieces of one run: the fill carries on across the joint (no border at the ends, one board-anchored lattice)', () => {
    const a = [{ x: 0, y: 0 }, { x: 1.5, y: 0 }, { x: 1.5, y: 0.5 }, { x: 0, y: 0.5 }], b = [{ x: 1.5, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 0.5 }, { x: 1.5, y: 0.5 }];
    for (const id of ['fill_diaper', 'fill_woven', 'fill_star_lattice', 'fill_dots']) {
      let jump = 0, n = 0;
      for (let y = 0.15; y <= 0.35; y += 0.01) { jump += Math.abs(ornamentCutIn({ id, up: UP, run: true }, a, 1.4999, y) - ornamentCutIn({ id, up: UP, run: true }, b, 1.5001, y)); n++; }
      expect(jump / n, id).toBeLessThan(0.004);
      // the ends are carved (no border there); a lone piece keeps its margin at the end
      const endCut = (o) => samples(a, 60).filter((p) => p.x > 1.48 && ornamentCutIn({ id, up: UP, ...o }, a, p.x, p.y) < -1e-4).length;
      expect(endCut({ run: true }), id).toBeGreaterThan(0);
      expect(endCut({}), id).toBe(0);
    }
  });
});

describe('the outline faces (Stepped, Sunk panel, Pulvinated, Boss): defined by the distance to the edge, any outline', () => {
  it('declared once: QUOIN_PARAMS.face lists every STONE_FACES entry (but Motif: the Ornaments lines set it)', () => {
    expect(QUOIN_PARAMS.face.values).toEqual(Object.keys(STONE_FACES).filter((f) => f !== 'motif'));
    for (const f of OUTLINE_FACES) expect(QUOIN_PARAMS.face.values, f).toContain(f);
  });
  for (const face of OUTLINE_FACES) {
    it(`${face}: on the corner stone and on a strip / wedge / keystone outline, cut down from the top, deepest inside`, () => {
      const stone = cornerOf({ face });
      expect(stone, face).toBeTruthy();
      for (const [name, P] of [['corner', stone.polygon], ['strip', strip.polygon], ['wedge', wedge.polygon], ['keystone', keystone.polygon]]) {
        const brick = { ...stone, id: `${face}-${name}`, polygon: P, quoinLook: { edge: 'square', edgeIn: 0.04, face } };
        const top = faceTopIn(brick, SET), pts = samples(P, 160);
        const hs = pts.map((p) => quoinTopHeight(p.x, p.y, brick, SET, 7) - top);
        expect(Math.max(...hs), `${face} ${name}`).toBeLessThanOrEqual(1e-9);
        expect(Math.min(...hs), `${face} ${name}`).toBeLessThan(-0.015);
        // the edge band stays at (or near) the top for the insets / panel / boss margin; the cushion falls toward its edge
        const edge = hs.filter((v, k) => edgeDist(pts[k].x, pts[k].y, P) < 0.02), deep = hs.filter((v, k) => edgeDist(pts[k].x, pts[k].y, P) > 0.15);
        const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
        if (face === 'pulvinated') expect(mean(edge), `${face} ${name}`).toBeLessThan(mean(deep) - 0.01);
        else if (deep.length) expect(mean(edge), `${face} ${name}`).toBeGreaterThan(mean(deep) - (face === 'boss' ? 0.05 : 0) - 1e-9);
      }
    });
  }
});

describe('saved boards still load: an unknown face or motif lays the flat top / nothing', () => {
  it('a look with a face this code does not know is the flat top; an unknown fill id cuts nothing', () => {
    const P = keystone.polygon, b = { id: 'x', polygon: P, heightOffset: 0, quoinLook: { edge: 'square', edgeIn: 0.04, face: 'toString' } };
    expect(quoinTopHeight(P[0].x * 0.5 + P[2].x * 0.5, P[0].y * 0.5 + P[2].y * 0.5, b, SET, 7)).toBeCloseTo(faceTopIn(b, SET), 9);
    expect(ornamentCutIn({ id: 'fill_nope' }, P, 0, 0.3)).toBe(0);
    expect(area(P)).toBeGreaterThan(0.1);
  });
});
