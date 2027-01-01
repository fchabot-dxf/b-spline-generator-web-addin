/**
 * Ornamental tiles phase 1 (Fred 2026-12-28, "Build: frame + corners first"; ornament-mock-evidence/NOTES.md) on REAL lays:
 * the Ornamental band presets (FRAME_PICKER tiles, BAND_MOTIFS slot ornaments) and the Corners picker's motif face (the
 * Rosette quoin = Bold rosette; Custom lists the ornament tiles; Fleur cross needs a 1 in corner). Every board is laid 9x12
 * portrait through the app's own path (frameBandsOf -> brickLayInput -> generateBricks); heights through the app's own
 * height rule (height-profile.js brickTopHeight / quoinTopHeight) and the height mask read-back (data-brick-ornament).
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}),
  sampleDetailAtFor: vi.fn(() => undefined),
}));

import { layBoard, pascalLike } from './brick-legacy-board-helpers.js';
import { FRAME_PRESETS, FRAME_PICKER, BRICK_SETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { ORNAMENT_MOTIFS, ORNAMENT_TILE_IDS, ornamentCutIn, ornamentDepthOf, ornamentFits, ornamentSizeOf, ornamentIconSvg } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornaments.js';
import { ornamentFamilyMotifs } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/ornament-families.js';
import { brickTopHeight, quoinTopHeight, faceTopIn } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/height-profile.js';
import { QUOIN_TYPES, quoinParamsOf, quoinRisks } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/quoin-types.js';
import { frameQuoinRiskCtx, frameOrnamentNotesFor, BRICK_GEN_ATTR, BRICK_ORNAMENT_ATTR, presetHasOrnament } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { pointInPolygon } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/geometry.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const BOARD = { templateId: null, W: 9, H: 12 };
const ORNAMENT_PRESETS = ['ornamental_band', 'ornamental_band_bold', 'ornamental_band_beveled'];
const settingsOf = (preset, over = {}) => pascalLike({
  setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 }, frameBandPreset: preset, frameBandPatterns: [],
  sizeByElement: { wall: FRAME_PRESETS[preset].bestSize, frame: FRAME_PRESETS[preset].bestSize, brush: 0.75 }, reliefIn: 0.125,
  edgeByElement: { wall: null, frame: null, brush: null }, seed: 7, frameQuoin: null, ...over });
const centroid = (poly) => ({ x: poly.reduce((a, p) => a + p.x, 0) / poly.length, y: poly.reduce((a, p) => a + p.y, 0) / poly.length });
/** the motif ids a preset's bands declare, by band */
const declared = (preset) => FRAME_PRESETS[preset].map((b) => [...new Set(b.motif ? [].concat(...(BAND_ROWS(b.motif))) : [])]);
import { BAND_MOTIFS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
const BAND_ROWS = (id) => BAND_MOTIFS[id].rows.map((r) => r.seq.map((s) => s[2]).filter(Boolean));

describe('the Ornamental band presets lay their declared motifs', () => {
  it('two picker tiles, one per look, each laying its preset; the Beveled preset has no tile (bricks-ui-cleanup item 3)', () => {
    for (const [tile, preset] of [['ornamental', 'ornamental_band'], ['ornamental_bold', 'ornamental_band_bold']]) {
      expect(FRAME_PICKER.find((e) => e.id === tile).options.map((o) => o.preset)).toEqual([preset]);
      expect(presetHasOrnament(preset)).toBe(true);
    }
    expect(FRAME_PICKER.find((e) => e.id === 'ornamental_beveled')).toBeUndefined(); // FAILS on origin/main 62819623: its own tile
    expect(presetHasOrnament('ornamental_band_beveled')).toBe(true); // still declared: a saved board lays it
    for (const id of Object.keys(FRAME_PRESETS).filter((p) => !ORNAMENT_PRESETS.includes(p))) expect(presetHasOrnament(id), id).toBe(false);
  });
  for (const preset of ORNAMENT_PRESETS) {
    it(`${preset}: each band's pieces carry its own motifs, inner run pieces only, facing outward; corners mitred and plain`, () => {
      const r = layBoard(settingsOf(preset), BOARD);
      const byBand = declared(preset);
      const orn = r.frameBricks.filter((b) => b.ornament);
      expect(orn.length).toBeGreaterThan(40);
      // every ornament id laid is one its band declares, and every declared one is laid
      const laid = byBand.map((_, i) => new Set(r.frameBricks.filter((b) => b.bandIndex === i && b.ornament).map((b) => b.ornament.id)));
      laid.forEach((set, i) => expect([...set].sort(), `band ${i}`).toEqual([...byBand[i]].sort()));
      // outward: a piece on the top run faces up (board y grows down), the bottom down, the left left, the right right
      for (const b of orn) {
        const c = centroid(b.polygon), up = b.ornament.up;
        const d = [[c.y, { x: 0, y: -1 }], [BOARD.H - c.y, { x: 0, y: 1 }], [c.x, { x: -1, y: 0 }], [BOARD.W - c.x, { x: 1, y: 0 }]].sort((p, q) => p[0] - q[0]);
        const side = d[0][1]; // the board edge nearest the piece
        expect(up.x * side.x + up.y * side.y, JSON.stringify(c)).toBeCloseTo(1, 6);
      }
      // the corners: no quoin, and the mitred pieces nearest each board corner carry no ornament
      expect(r.frameBricks.some((b) => b.quoinPart)).toBe(false);
      for (const [cx, cy] of [[0, 0], [BOARD.W, 0], [0, BOARD.H], [BOARD.W, BOARD.H]]) {
        const near = r.frameBricks.filter((b) => b.polygon.some((p) => Math.hypot(p.x - cx, p.y - cy) < 0.05));
        expect(near.length).toBeGreaterThan(0);
        for (const b of near) expect(b.ornament, `${cx},${cy}`).toBeUndefined();
      }
    });
  }
  it('beside a corner stone the run\'s cut-short pieces lay plain: every ornament piece is a whole cell (no squashed motif)', () => {
    // a Custom corner of 1.25 in cuts the tile band's run short beside the stone (0.07 - 0.29 in pieces, measured)
    for (const preset of ORNAMENT_PRESETS) for (const size of [0.75, 1, 1.25]) {
      const q = { ...quoinParamsOf('rosette'), type: 'custom', size: 1.25 };
      const r = layBoard(settingsOf(preset, { sizeByElement: { wall: size, frame: size, brush: 0.75 }, frameQuoin: q }), BOARD);
      expect(r.frameBricks.some((b) => b.quoinLook), `${preset} ${size}`).toBe(true);
      const orn = r.frameBricks.filter((b) => b.ornament);
      expect(orn.length, `${preset} ${size}`).toBeGreaterThan(20);
      for (const b of orn) {
        const m = ORNAMENT_MOTIFS[b.ornament.id], sz = ornamentSizeOf(b.polygon, b.ornament.id, b.ornament.up);
        expect(ornamentFits(b.polygon, b.ornament.id, b.ornament.up), `${preset} ${size} ${b.ornament.id} ${sz.toFixed(3)}`).toBe(true);
        if (m.kind === 'tile') expect(sz, `${preset} ${size} ${b.ornament.id}`).toBeGreaterThan(0.5 * size);
      }
    }
  });
  it('the Beveled preset declares Beveled on every band; the bold one only on its egg-and-dart strip', () => {
    const style = (preset) => layBoard(settingsOf(preset), BOARD).frameBricks.filter((b) => b.ornament).map((b) => `${b.ornament.id}:${b.ornament.profile || '-'}`);
    expect(new Set(style('ornamental_band_beveled').map((s) => s.split(':')[1]))).toEqual(new Set(['beveled']));
    const bold = new Set(style('ornamental_band_bold'));
    expect([...bold].filter((s) => s.startsWith('egg_dart'))).toEqual(['egg_dart:beveled']);
    expect([...bold].filter((s) => !s.startsWith('egg_dart')).every((s) => s.endsWith(':-'))).toBe(true);
  });
  it('Ornamental bold + Ornament profile Beveled lays exactly the Beveled preset (why its tile left: one look, one way to pick it)', () => {
    const digest = (r) => r.frameBricks.map((b) => `${b.polygon.map((p) => `${p.x.toFixed(5)},${p.y.toFixed(5)}`).join(' ')}|${b.ornament ? JSON.stringify(b.ornament) : ''}`).join('\n');
    const size = { sizeByElement: { wall: 1, frame: 1, brush: 0.75 } };
    const viaRow = layBoard(settingsOf('ornamental_band_bold', { ...size, frameOrnamentProfile: 'beveled' }), BOARD);
    const preset = layBoard(settingsOf('ornamental_band_beveled', size), BOARD);
    expect(viaRow.frameBricks.length).toBeGreaterThan(40);
    expect(digest(viaRow)).toBe(digest(preset));
  });
  it('the user override (frameOrnamentProfile / frameOrnamentRelief) reaches every ornament piece; absent = the preset\'s own', () => {
    const r = layBoard(settingsOf('ornamental_band', { frameOrnamentProfile: 'beveled', frameOrnamentRelief: 'incised' }), BOARD);
    const orn = r.frameBricks.filter((b) => b.ornament);
    for (const b of orn) expect([b.ornament.profile, b.ornament.relief]).toEqual(['beveled', 'incised']);
    // the override changes no piece's polygon (it is a face look, not a lay)
    const plain = layBoard(settingsOf('ornamental_band'), BOARD);
    expect(r.frameBricks.map((b) => b.polygon)).toEqual(plain.frameBricks.map((b) => b.polygon));
    for (const b of plain.frameBricks.filter((p) => p.ornament)) expect(b.ornament.profile === undefined && b.ornament.relief === undefined).toBe(true);
  });
});

describe('ONE height rule: an ornament piece is its flat face with the motif cut DOWN from it', () => {
  const set = { ...BRICK_SETS[0], reliefIn: 0.125, reliefMaxIn: 0.25 };
  for (const preset of ORNAMENT_PRESETS) {
    it(`${preset}: every ornament piece stays at or under its face, carves its motif's depth, and the clamp never eats it`, () => {
      const r = layBoard(settingsOf(preset), BOARD);
      const orn = r.frameBricks.filter((b) => b.ornament);
      for (const b of orn.slice(0, 24)) {
        const top = faceTopIn(b, set), xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y);
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
          const x = Math.min(...xs) + ((i + 0.5) / 16) * (Math.max(...xs) - Math.min(...xs)), y = Math.min(...ys) + ((j + 0.5) / 16) * (Math.max(...ys) - Math.min(...ys));
          if (!pointInPolygon(x, y, b.polygon)) continue;
          const h = brickTopHeight(x, y, b, set, 7);
          lo = Math.min(lo, h); hi = Math.max(hi, h);
          expect(h).toBeCloseTo(top + ornamentCutIn(b.ornament, b.polygon, x, y), 9); // the one rule
        }
        expect(hi).toBeLessThanOrEqual(top + 1e-9);
        expect(top - lo).toBeGreaterThan(0.5 * ornamentDepthOf(b.ornament.id));
        expect(top - lo).toBeLessThanOrEqual(ornamentDepthOf(b.ornament.id) + 1e-9);
      }
      // a piece lifted past the clamp still keeps its motif: the face sits AT the clamp and the ground below it
      const b = { ...orn[0], heightOffset: 0.5 }, c = centroid(b.polygon);
      expect(faceTopIn(b, set)).toBe(0.25);
      expect(brickTopHeight(c.x, c.y, b, set, 7)).toBeLessThanOrEqual(0.25);
    });
  }
});

// ornament-families (Fred 2026-12-31): the corner stones' motif is the Ornaments' Blocks pick (it replaced the Corners
// Custom motif rows and the Rosette tile) -- the same ornament table and rule
describe('the Ornaments\' Blocks pick on the corner stones is the same ornament table and rule', () => {
  const quoinBoard = (frameQuoin, motif = null) => layBoard(settingsOf('plain_soldier_2', { sizeByElement: { wall: 0.75, frame: 0.75, brush: 0.75 }, frameQuoin,
    frameOrnaments: motif ? { blocks: { motif } } : null }), BOARD);
  const set = { reliefIn: 0.125, reliefMaxIn: 0.25 };
  it('the Blocks choice lists every ornament tile, its icons generated from the fields; Rosette is no Corners tile now', () => {
    expect(ornamentFamilyMotifs('blocks')).toEqual(ORNAMENT_TILE_IDS);
    for (const id of ORNAMENT_TILE_IDS) expect(ornamentIconSvg(id, 30), id).toMatch(/^<svg [^>]*><rect /);
    expect(QUOIN_TYPES.rosette.hidden).toBe(true);
    expect(quoinParamsOf('rosette')).not.toHaveProperty('motif');
  });
  it('a corner stone under the Bold rosette pick carries it, cut down from its top by ornamentCutIn (the band\'s rule)', () => {
    const r = quoinBoard('rosette', 'bold_rosette');
    const stones = r.frameBricks.filter((b) => b.quoinPart === 'stone' && !b.quoinChain);
    expect(stones.length).toBe(4);
    for (const s of stones) {
      expect(s.quoinLook).toMatchObject({ face: 'motif', motif: 'bold_rosette', edge: 'square' });
      const top = faceTopIn(s, set), xs = s.polygon.map((p) => p.x), ys = s.polygon.map((p) => p.y);
      let lo = Infinity;
      for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) {
        const x = Math.min(...xs) + (i / 20) * (Math.max(...xs) - Math.min(...xs)), y = Math.min(...ys) + (j / 20) * (Math.max(...ys) - Math.min(...ys));
        const h = quoinTopHeight(x, y, s, set, 7);
        expect(h).toBeCloseTo(top + ornamentCutIn({ id: 'bold_rosette', up: { x: 0, y: -1 }, insetIn: 0 }, s.polygon, x, y), 9);
        lo = Math.min(lo, h);
      }
      expect(top - lo).toBeCloseTo(ornamentDepthOf('bold_rosette'), 2);
    }
  });
  it('a Custom corner keeps its edge under the pick; None lays the stone plain', () => {
    const r = quoinBoard({ ...quoinParamsOf('rosette'), type: 'custom', edge: 'chamfer' }, 'tudor_rose');
    for (const s of r.frameBricks.filter((b) => b.quoinPart === 'stone' && !b.quoinChain)) expect(s.quoinLook).toMatchObject({ face: 'motif', motif: 'tudor_rose', edge: 'chamfer' });
    for (const s of quoinBoard('rosette').frameBricks.filter((b) => b.quoinPart === 'stone' && !b.quoinChain)) expect(s.quoinLook && s.quoinLook.face).not.toBe('motif');
  });
  it('Fleur cross (Beveled only) under a 1 in corner: the risk note says so -- detection only, the stone still lays', () => {
    const ctx = frameQuoinRiskCtx(settingsOf('plain_soldier_2', { sizeByElement: { wall: 0.75, frame: 0.75, brush: 0.75 }, frameOrnaments: { blocks: { motif: 'fleur_cross' } } }));
    expect(ctx.motif).toBe('fleur_cross');
    const small = { ...quoinParamsOf('rosette'), type: 'custom', size: 1 };
    const sIn = small.size * ctx.stackDepth;
    expect(sIn).toBeLessThan(1);
    expect(quoinRisks(small, ctx).join(' ')).toMatch(/Fleur cross needs a 1 in corner/);
    const big = { ...small, size: Math.ceil((1.05 / ctx.stackDepth) * 4) / 4 };
    expect(quoinRisks(big, ctx).join(' ')).not.toMatch(/Fleur cross/);
    expect(quoinBoard(small, 'fleur_cross').frameBricks.filter((b) => b.quoinPart === 'stone' && !b.quoinChain).length).toBe(4); // never a clamp
    // the Bold rosette at the Rosette's own size: clean, no note
    expect(quoinRisks(quoinParamsOf('rosette'), { ...ctx, motif: 'bold_rosette' }).join(' ')).not.toMatch(/needs a/);
  });
});

/** the laid frame written as drawBrick writes it (its attributes, the ornament JSON) -- the height mask's own source */
function drawnFixture(r) {
  const root = document.createElement('div');
  r.frameBricks.forEach((b, k) => {
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', b.polygon.map((p) => `${p.x},${p.y}`).join(' '));
    poly.setAttribute('data-layer', 'L');
    poly.setAttribute(BRICK_GEN_ATTR, '1');
    poly.setAttribute('data-brick', 'frame');
    poly.setAttribute('data-brick-set', '1');
    poly.setAttribute('data-brick-seed', '1');
    poly.setAttribute('data-brick-id', `p${k}`);
    poly.setAttribute('data-brick-height-offset', String(b.heightOffset || 0));
    if (b.ornament) poly.setAttribute(BRICK_ORNAMENT_ATTR, JSON.stringify(b.ornament));
    root.appendChild(poly);
  });
  document.body.appendChild(root);
  return { editor: { _sketchLayer: { node: root } }, cleanup: () => root.remove() };
}

describe('the height mask reads the ornament back (data-brick-ornament): the 3D carves the motif', () => {
  it('an ornament piece\'s mask varies by its motif\'s depth inside the piece; a plain piece of the same frame stays flat', async () => {
    const r = layBoard(settingsOf('ornamental_band_bold'), BOARD);
    const f = drawnFixture(r);
    const NX = 361, NZ = 481; // 0.025 in
    const m = await rasterizeBrickHeightMask(f.editor, { id: 'L', depth: 0.125 }, NX, NZ, BOARD.W, BOARD.H);
    f.cleanup();
    const at = (x, y) => m.body[Math.round((1 - y / BOARD.H) * (NZ - 1)) * NX + Math.round((x / BOARD.W) * (NX - 1))] * 0.125;
    const spread = (b) => {
      const xs = b.polygon.map((p) => p.x), ys = b.polygon.map((p) => p.y), vals = [];
      for (let i = 2; i < 18; i++) for (let j = 2; j < 18; j++) {
        const x = Math.min(...xs) + (i / 20) * (Math.max(...xs) - Math.min(...xs)), y = Math.min(...ys) + (j / 20) * (Math.max(...ys) - Math.min(...ys));
        if (pointInPolygon(x, y, b.polygon)) vals.push(at(x, y));
      }
      return Math.max(...vals) - Math.min(...vals);
    };
    const tile = r.frameBricks.find((b) => b.ornament && b.ornament.id === 'bold_rosette');
    expect(spread(tile)).toBeGreaterThan(0.6 * ornamentDepthOf('bold_rosette'));
    const plainTile = r.frameBricks.find((b) => b.bandIndex === 1 && !b.ornament && b.polygon.length === 4 && spread(b) >= 0);
    expect(spread(plainTile)).toBeLessThan(0.02);
  });
});

describe('the min-size note reads the laid pieces (DETECTION ONLY)', () => {
  it('the bold band laid Rounded: Egg-and-dart is under its 0.625 in -> "try Beveled"; as declared (Beveled) no note', () => {
    const asDeclared = drawnFixture(layBoard(settingsOf('ornamental_band_bold'), BOARD));
    expect(frameOrnamentNotesFor(asDeclared.editor).join(' ')).not.toMatch(/Egg-and-dart/);
    asDeclared.cleanup();
    const rounded = drawnFixture(layBoard(settingsOf('ornamental_band_bold', { frameOrnamentProfile: 'rounded' }), BOARD));
    const notes = frameOrnamentNotesFor(rounded.editor);
    rounded.cleanup();
    expect(notes.join(' ')).toMatch(/Egg-and-dart needs a 0\.625 in rounded .*try Beveled/);
  });
  it('every ornament preset at its own best size lays with no min-size note', () => {
    for (const preset of ORNAMENT_PRESETS) {
      const f = drawnFixture(layBoard(settingsOf(preset), BOARD));
      expect(frameOrnamentNotesFor(f.editor), preset).toEqual([]);
      f.cleanup();
    }
  });
});
