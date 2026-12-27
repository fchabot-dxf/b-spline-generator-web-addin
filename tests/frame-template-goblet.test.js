/**
 * Template 23 GOBLET (owner 2026-12-27, the cup-frame v3 sheet): the cup -- a rim arc, two bowl arcs, two straight
 * stems, two straight flares and a base arc. The outline is the outer edge, the inner edge the constant offset, every
 * joint a corner mitre. Its OWN split rule (declared once, template_data.py `regions.splitRule` = fb_engine/
 * goblet_geometry.py SPLIT_TURN_DEG / STOCK_WIDTHS_IN; no other template carries it): a bend is mitred when it turns
 * more than 50 deg OR when the joined piece would not fit the widest stock board (3 / 4 in), otherwise its bars are one
 * piece -- 6 pieces for the goblet, 4 for a tulip. A joint the user taps keeps their choice through handle moves.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { normalizeFrameRecord, framePayload, getFrameRecord, setFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import {
  frameCutProfile, frameInnerProfile, frameMiters, frameSolidSpec, frameGenerateFailure, frameSplitRule, ruleJoinedMiters,
  joinedMitersFor, effectiveJoinedMiters, frameVisibleMiters, framePieces, framePiecesText, stockBoardFor, stockBoardLabel,
  minStockWidthIn, drawFrameProfile,
} from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { frameHandles, frameSeedGeometry, frameParamRanges } from '../bspline-frame-builder/b-spline-gen/html/editor/frame-handles.js';
import { PRESETS, PARAM_ORDER, FRAME_ONLY_PARAM_KEYS, GOBLET, GOBLET_SEGMENT_COUNT } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-shape-lattice-generator.js';
import { HANDLE_SEGMENT_INDEX, controlledSegments } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-shape-lattice-interaction.js';
import { frameLabel, initFramePanel, setEditorTab, syncFramePanel } from '../bspline-frame-builder/b-spline-gen/html/main/frame-panel.js';
import { pointInPolygon, miterSeamArrays } from '../bspline-frame-builder/b-spline-gen/html/core/preview/frame-mesh.js';
import { familyForTemplate, framePresetsForTemplate } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/frame-families.js';
import { FRAME_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';
import { templateIconSvg } from '../bspline-frame-builder/b-spline-gen/html/editor/frame-template-icon.js';

const ID = 'template_23';
const tpl = FRAME_DEFS.templates.find((t) => t.id === ID);
const PIECES = ['rim', 'bowl_R', 'stem_R', 'flare_R', 'base', 'flare_L', 'stem_L', 'bowl_L'];
const T = 0.75; // the default frame thickness
// the handle shapes the sheet names: the default goblet, a tulip (short shallow bowl on a tall stem: bowl -> stem
// turns under 50 deg), a martini (wide cone on a long stem: the bowl -> stem bend turns ~68 deg)
const SHAPES = {
  goblet: {},
  tulip: { cupRimWidth: 0.8, cupStemTop: 0.174, cupStemWidth: 0.353, cupBowlBulge: 0.073 },
  martini: { cupRimWidth: 0.95, cupStemTop: -0.617, cupStemWidth: 0.282, cupBowlBulge: 0.03 },
};
const board = (W, H) => ({ widthIn: W, heightIn: H });
const rec = (seeds = {}, extra = {}) => normalizeFrameRecord({ templateId: ID, seeds, ...extra });
const profiles = (r, W = 9, H = 12) => {
  const outer = frameCutProfile(FRAME_DEFS, r, board(W, H));
  return { outer, inner: frameInnerProfile(FRAME_DEFS, r, board(W, H)) };
};
const piecesOf = (r, W = 9, H = 12) => { const { outer, inner } = profiles(r, W, H); return framePieces(tpl, r, outer.primitives, inner.primitives); };
const unit = (v) => { const n = Math.hypot(v.x, v.y); return { x: v.x / n, y: v.y / n }; };
const dirAt = (p, s) => {
  if (p.type === 'L') return unit({ x: p.p1.x - p.p0.x, y: p.p1.y - p.p0.y });
  const th = p.theta1 + p.dTheta * s, sg = Math.sign(p.dTheta);
  return { x: -Math.sin(th) * sg, y: Math.cos(th) * sg };
};
/** The unsigned turn (deg) between prim a's end direction and prim b's start direction. */
const turnDeg = (a, b) => {
  const u = dirAt(a, 1), v = dirAt(b, 0);
  return Math.abs((Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y) * 180) / Math.PI);
};

describe('Template 23: listing and declaration', () => {
  it('listed as "23. Goblet", the frame-only preset, no new Fusion parameter, 8 mitred bars', () => {
    expect(tpl.name).toBe('Template 23 - Goblet');
    expect(frameLabel(tpl)).toBe('23. Goblet');
    expect(tpl.hidden).toBe(false);
    expect(tpl.silhouettePreset).toBe('goblet');
    expect(PRESETS.goblet.frameOnly).toBe(true);
    expect(PARAM_ORDER.goblet).toEqual(['cupRimWidth', 'cupStemTop', 'cupStemWidth', 'cupBowlBulge']);
    for (const k of PARAM_ORDER.goblet) expect(FRAME_ONLY_PARAM_KEYS).toContain(k);
    expect(tpl.params.map((p) => p.name)).toEqual(['widthIn', 'heightIn', 'boundingboxoffset', 'frame_thickness']);
    expect(tpl.regions.outline).toEqual(PIECES.map((p) => `proj_${p}`));
    expect(tpl.regions.miters).toHaveLength(8);
    expect(tpl.regions.bars.map((b) => b.name)).toEqual(['frame_top', 'frame_right_1', 'frame_right_2', 'frame_right_3',
      'frame_bottom', 'frame_left_3', 'frame_left_2', 'frame_left_1']);
    expect(tpl.regions.bars.map((b) => b.name)).toEqual(tpl.features[0].bodyNames);
    expect(tpl.handles.map((h) => [h.key, h.binding, h.basis])).toEqual([['cupRimWidth', 'seeded', 'hw'],
      ['cupStemTop', 'seeded', 'hh'], ['cupStemWidth', 'seeded', 'hw'], ['cupBowlBulge', 'seeded', 'hw']]);
    expect(tpl.seedMap.map((e) => [e.id, e.kind, e.prim])).toEqual(PIECES.map((p, i) => [p, p.startsWith('stem') || p.startsWith('flare') ? 'line' : 'arc', i]));
    // every one of the 8 joints is joinable (the rule picks which), each with its mirror
    expect(tpl.regions.joinable.map((j) => j.id)).toEqual(['rimBowlL', 'rimBowlR', 'bowlStemR', 'stemFlareR', 'flareBaseR',
      'flareBaseL', 'stemFlareL', 'bowlStemL']);
  });

  it('the split rule is declared ONCE, on this template only: 50 deg, stock boards 3 and 4 in', () => {
    expect(frameSplitRule(tpl)).toEqual({ turnDeg: 50, stockWidthsIn: [3, 4] });
    for (const t of FRAME_DEFS.templates) if (t.id !== ID) expect(frameSplitRule(t), t.id).toBeNull();
  });

  it('the provisional model is the declared goblet', () => {
    expect(tpl.shapeModel.features).toEqual({
      cupRimWidth: { hw: GOBLET.rimWidth, hh: 0 }, cupStemTop: { hw: 0, hh: GOBLET.stemTop },
      cupStemWidth: { hw: GOBLET.stemWidth, hh: 0 }, cupBowlBulge: { hw: GOBLET.bowlBulge, hh: 0 } });
  });
});

/** The literal Fusion build (2_shape_outline's own expressions) at W x H, as { piece: [[x, y], ...] } (in, y up). */
function literalPieces(W, H) {
  const sk = tpl.sketches.find((s) => s.Name === '2_shape_outline');
  const ev = (e) => Function('widthIn', 'heightIn', 'boundingboxoffset', `return (${e.replace(/ in/g, '')});`)(W, H, 0.25);
  const out = {};
  for (const b of sk.Blocks) for (const st of b.BuildSequence || []) {
    if (st.Type === 'Arc3Point' || st.Type === 'Line') out[st.ID] = st.Points.map(([x, y]) => [ev(x), ev(y)]);
  }
  return out;
}
const circle3 = ([ax, ay], [bx, by], [cx, cy]) => {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  return { c: [ux, uy], r: Math.hypot(ax - ux, ay - uy) };
};

describe('Template 23: lays on 9x12, and the app outline IS the Fusion literal build', () => {
  it('9x12: 3 arcs + 4 lines + base arc, no defects, every piece matches the literal expressions', () => {
    const { outer, inner } = profiles(rec());
    expect(outer.defects).toEqual([]);
    expect(inner.defects).toEqual([]);
    expect(outer.primitives.map((p) => p.type)).toEqual(['A', 'A', 'L', 'L', 'A', 'L', 'L', 'A']);
    expect(outer.primitives).toHaveLength(GOBLET_SEGMENT_COUNT);
    const geo = frameSeedGeometry(tpl, outer, 9, 12), lit = literalPieces(9, 12);
    expect(Object.keys(geo)).toEqual(PIECES);
    const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7; // the literal fractions carry 9 decimals
    for (const p of PIECES) {
      const g = geo[p].points, l = lit[p];
      const ends = l.length === 3 ? [l[0], l[2]] : [l[0], l[1]];
      const gEnds = [g[0], g[g.length - 1]];
      // a swapped (convex) arc is written the other way round in Fusion: compare the two ends as a set
      const ok = (same(gEnds[0], ends[0]) && same(gEnds[1], ends[1])) || (same(gEnds[0], ends[1]) && same(gEnds[1], ends[0]));
      expect(ok, `${p} ends`).toBe(true);
      if (l.length === 3) {
        const cg = circle3(...g), cl = circle3(...l);
        expect(cg.r, `${p} radius`).toBeCloseTo(cl.r, 5);
        expect(cg.c[0], `${p} centre x`).toBeCloseTo(cl.c[0], 5);
        expect(cg.c[1], `${p} centre y`).toBeCloseTo(cl.c[1], 5);
      }
    }
    // the base on the safe zone's bottom line, the rim's top on its top, the stems vertical
    expect(Math.max(...geo.rim.points.map((q) => q[1]))).toBeCloseTo(5.75, 6);
    expect(Math.min(...geo.base.points.map((q) => q[1]))).toBeCloseTo(-5.75, 6);
    expect(geo.stem_R.points[0][0]).toBeCloseTo(geo.stem_R.points[1][0], 12);
  });

  it.each([[9, 12], [7, 9], [7, 10], [12, 16], [6, 9]])('%sx%s at the 0.75 in bar: 8 miters on the true offset corners, generates', (W, H) => {
    const r = rec(), { outer, inner } = profiles(r, W, H);
    expect(inner.defects).toEqual([]);
    const miters = frameMiters(outer.primitives, inner.primitives);
    expect(miters).toHaveLength(8);
    for (const m of miters) {
      for (const k of [m.aIdx, m.bIdx]) {
        const p = outer.primitives[k], q = inner.primitives[k];
        if (p.type === 'L') {
          const d = unit({ x: p.p1.x - p.p0.x, y: p.p1.y - p.p0.y });
          expect(Math.abs((m.inner.x - p.p0.x) * d.y - (m.inner.y - p.p0.y) * d.x), `miter ${m.aIdx}/${m.bIdx} on line ${k}`).toBeCloseTo(T, 9);
        } else {
          expect(Math.abs(q.rx - p.rx), `offset radius ${k}`).toBeCloseTo(T, 9);
          expect(Math.hypot(m.inner.x - p.cx, m.inner.y - p.cy), `miter ${m.aIdx}/${m.bIdx} on arc ${k}`).toBeCloseTo(q.rx, 9);
        }
      }
      expect(pointInPolygon(m.inner.x, m.inner.y, outer.polygon)).toBe(true);
    }
    expect(frameGenerateFailure(FRAME_DEFS, r, board(W, H), tpl, outer.region, T)({})).toBeNull();
  });
});

describe('Template 23: the split rule -- 6 pieces for the goblet, 4 for a tulip, 6 for a martini', () => {
  it('goblet 9x12: only the stem -> flare bends (30 deg) are joined; 6 pieces, every one fits the 3 in board', () => {
    const r = rec(SHAPES.goblet), { outer, inner } = profiles(r);
    expect(ruleJoinedMiters(tpl, outer.primitives, inner.primitives)).toEqual(['stemFlareR', 'stemFlareL']);
    const pcs = framePieces(tpl, r, outer.primitives, inner.primitives);
    expect(pcs.map((p) => p.names.join('+'))).toEqual(['rim', 'bowl_R', 'stem_R+flare_R', 'base', 'flare_L+stem_L', 'bowl_L']);
    expect(pcs.map((p) => p.stockIn)).toEqual([3, 3, 3, 3, 3, 3]);
    expect(framePiecesText(pcs)).toBe('6 pieces: rim 3 in board, 2 x bowl 3 in board, 2 x stem+flare 3 in board, base 3 in board.');
  });

  it('tulip 9x12: the bowl -> stem bend turns under 50 deg, so bowl + stem + flare are ONE piece a side: 4 pieces', () => {
    const r = rec(SHAPES.tulip), { outer, inner } = profiles(r);
    expect(turnDeg(outer.primitives[1], outer.primitives[2])).toBeLessThan(50);
    const pcs = framePieces(tpl, r, outer.primitives, inner.primitives);
    expect(pcs.map((p) => p.names.join('+'))).toEqual(['rim', 'bowl_R+stem_R+flare_R', 'base', 'flare_L+stem_L+bowl_L']);
    expect(pcs.every((p) => p.stockIn === 3)).toBe(true);
  });

  it('martini 9x12: the bowl -> stem bend turns over 50 deg, mitred: 6 pieces', () => {
    const r = rec(SHAPES.martini), { outer } = profiles(r);
    expect(turnDeg(outer.primitives[1], outer.primitives[2])).toBeGreaterThan(50);
    expect(piecesOf(r)).toHaveLength(6);
  });

  it('the rule flips AT 50 deg: across a bowl-depth sweep, bowl -> stem is joined exactly when its turn is under 50', () => {
    let seenJoined = false, seenCut = false;
    for (let s = -0.6; s <= 0.3; s += 0.02) {
      const r = rec({ ...SHAPES.tulip, cupStemTop: s }), { outer, inner } = profiles(r);
      if (inner.defects.length) continue;
      const turn = turnDeg(outer.primitives[1], outer.primitives[2]);
      if (Math.abs(turn - 50) < 1e-6) continue;
      const joined = ruleJoinedMiters(tpl, outer.primitives, inner.primitives).includes('bowlStemR');
      const fits = framePieces(tpl, r, outer.primitives, inner.primitives).every((p) => p.stockIn != null);
      expect(joined, `stemTop ${s.toFixed(2)}: turn ${turn.toFixed(1)}`).toBe(turn < 50 && fits);
      if (joined) seenJoined = true; else seenCut = true;
    }
    expect(seenJoined && seenCut).toBe(true); // the sweep crosses the threshold both ways
  });

  it('a joined piece that would not fit the widest (4 in) board is cut at its sharpest bend: tulip at 18x24', () => {
    const r = rec(SHAPES.tulip), { outer, inner } = profiles(r, 18, 24);
    // every bend under 50 deg, but bowl + stem + flare would be wider than 4 in, so the stem -> flare bend is cut
    expect(ruleJoinedMiters(tpl, outer.primitives, inner.primitives)).toEqual(['bowlStemR', 'bowlStemL']);
    const pcs = framePieces(tpl, r, outer.primitives, inner.primitives);
    expect(pcs).toHaveLength(6);
    expect(pcs.every((p) => p.widthIn <= 4)).toBe(true);
  });

  it('each piece is labelled with the board it fits: 3 in, 4 in, or too wide', () => {
    expect(stockBoardFor(1.41, [3, 4])).toBe(3);
    expect(stockBoardFor(3.14, [3, 4])).toBe(4);
    expect(stockBoardFor(4.2, [3, 4])).toBeNull();
    expect(stockBoardLabel(3)).toBe('3 in');
    expect(stockBoardLabel(null)).toBe('too wide');
    const pcs = piecesOf(rec(SHAPES.tulip), 12, 16);
    expect(pcs.map((p) => p.stockIn)).toEqual([3, 4, 3, 4]);
    // the narrowest straight board: a 3 x 1 rectangle at 30 deg still needs only 1 in
    const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
    const rect = [[0, 0], [3, 0], [3, 1], [0, 1]].map(([x, y]) => ({ x: x * c - y * s, y: x * s + y * c }));
    expect(minStockWidthIn(rect)).toBeCloseTo(1, 9);
  });
});

describe('Template 23: a hand toggle survives a handle move', () => {
  it('a joint set by hand keeps the user\'s choice; every other joint follows the rule for the new shape', () => {
    // goblet: stem -> flare joined by the rule; the user cuts it
    const r0 = rec(SHAPES.goblet, { joinOverrides: { stemFlareR: false, stemFlareL: false } });
    expect(effectiveJoinedMiters(FRAME_DEFS, r0, board(9, 12))).toEqual([]);
    // moving the handles to a tulip: the rule now joins bowl -> stem; the hand-cut stem -> flare stays cut
    const r1 = rec(SHAPES.tulip, { joinOverrides: r0.joinOverrides });
    expect(effectiveJoinedMiters(FRAME_DEFS, r1, board(9, 12))).toEqual(['bowlStemR', 'bowlStemL']);
    expect(piecesOf(r1).map((p) => p.names.join('+'))).toEqual(['rim', 'bowl_R+stem_R', 'flare_R', 'base', 'flare_L', 'stem_L+bowl_L']);
    // and the Send payload builds exactly that
    expect(framePayload(FRAME_DEFS, r1, board(9, 12)).joinedMiters).toEqual(['bowlStemR', 'bowlStemL']);
    // without the override the same tulip joins all three a side (the rule)
    expect(framePayload(FRAME_DEFS, rec(SHAPES.tulip), board(9, 12)).joinedMiters).toEqual(['bowlStemR', 'stemFlareR', 'stemFlareL', 'bowlStemL']);
  });

  it('joinOverrides round-trips save / load, keeps only declared joints, and is dropped on templates without the rule', () => {
    const r = rec({}, { joinOverrides: { rimBowlL: true, nope: true, bowlStemR: 'x' } });
    expect(r.joinOverrides).toEqual({ rimBowlL: true });
    expect(normalizeFrameRecord(JSON.parse(JSON.stringify(r)))).toEqual(r);
    expect(rec().joinOverrides).toBeUndefined();
    const t15 = normalizeFrameRecord({ templateId: 'template_15', joinOverrides: { anything: true } });
    expect(t15.joinOverrides).toBeUndefined();
  });

  it('templates without the rule: the joined set is the record\'s own, every corner drawn, no seams, no pieces', () => {
    for (const t of FRAME_DEFS.templates.filter((x) => ['template_14', 'template_15', 'template_16', 'template_17', 'template_1', 'template_22'].includes(x.id))) {
      const joined = (t.regions.joinable || []).slice(0, 1).map((j) => j.id);
      const r = normalizeFrameRecord({ templateId: t.id, joinedMiters: joined });
      const outer = frameCutProfile(FRAME_DEFS, r, board(7, 9)), inner = frameInnerProfile(FRAME_DEFS, r, board(7, 9));
      expect(joinedMitersFor(t, r, outer.primitives, inner.primitives), t.id).toEqual(r.joinedMiters);
      expect(effectiveJoinedMiters(FRAME_DEFS, r, board(7, 9)), t.id).toEqual(r.joinedMiters);
      expect(frameVisibleMiters(t, r, outer.primitives, inner.primitives), t.id).toEqual(frameMiters(outer.primitives, inner.primitives));
      expect(framePieces(t, r, outer.primitives, inner.primitives), t.id).toEqual([]);
      expect(frameSolidSpec(FRAME_DEFS, r, board(7, 9)).miterSeams, t.id).toBeUndefined();
      expect(framePayload(FRAME_DEFS, r).joinedMiters, t.id).toEqual(r.joinedMiters);
    }
  });
});

describe('Template 23: joined joints have no mitre line (2D, SVG, 3D)', () => {
  it('the visible miters are the 8 corners minus the joined ones; the 3D spec carries the same as seams', () => {
    const r = rec(SHAPES.goblet), { outer, inner } = profiles(r);
    const vis = frameVisibleMiters(tpl, r, outer.primitives, inner.primitives);
    expect(vis).toHaveLength(6);
    expect(vis.map((m) => m.bIdx).sort((a, b) => a - b)).toEqual([0, 1, 2, 4, 5, 7]);
    const spec = frameSolidSpec(FRAME_DEFS, r, board(9, 12));
    expect(spec.innerPrimitives).toHaveLength(8);
    expect(spec.miterSeams).toHaveLength(6);
    expect(frameSolidSpec(FRAME_DEFS, rec(SHAPES.tulip), board(9, 12)).miterSeams).toHaveLength(4);
    // the seam lines: one segment per seam on the top face (2 vertices x 3 coordinates)
    // a seam: down the outer wall, across the underside, up the inner wall, then 8 short segments back across the
    // top -- 11 segments of 2 points x 3 coordinates
    const arr = miterSeamArrays(spec.miterSeams, 9, 12, 0, () => 0.5);
    expect(arr.length).toBe(6 * 11 * 2 * 3);
    expect(arr.every(Number.isFinite)).toBe(true);
  });
});

function mockCanvasEditor() {
  const node = () => {
    const n = { children: [], attrs: {}, classes: [] };
    const self = (f) => (...a) => { f(...a); return n; };
    Object.assign(n, {
      id: self((v) => { n.attrs.id = v; }), attr: self((k, v) => { n.attrs[k] = v; }),
      fill: self((v) => { n.attrs.fill = v; }), font: self(() => {}),
      stroke: self((v) => { if (v && typeof v === 'object') { n.attrs.stroke = v.color; n.attrs.strokeWidth = v.width; } }),
      addClass: self((c) => { n.classes.push(c); }), center: self((x, y) => { n.attrs.cx = x; n.attrs.cy = y; }),
      path: () => { const c = node(); n.children.push(c); return c; },
      text: (s) => { const c = node(); c.text = s; n.children.push(c); return c; },
      circle: (d) => { const c = node(); c.isCircle = true; c.d = d; n.children.push(c); return c; },
      rect: (w, h) => {
        const c = node(); c.isSquare = true; c.d = w;
        c.move = (x, y) => { c.attrs.cx = x + w / 2; c.attrs.cy = y + h / 2; return c; };
        n.children.push(c); return c;
      },
      group: () => { const c = node(); c.parent = n; n.children.push(c); return c; },
      remove: () => { if (n.parent) n.parent.children = n.parent.children.filter((x) => x !== n); },
      findOne: (sel) => n.children.find((c) => '#' + c.attrs.id === sel) || null,
    });
    return n;
  };
  const PX = 100;
  return { _bgLayer: node(), _sketchLayer: node(), _mW: 9, _mH: 12, PX, _getMousePoint: (e) => ({ x: e.clientX / PX, y: e.clientY / PX }) };
}
const all = (n, out = []) => { out.push(n); for (const c of n.children) all(c, out); return out; };

describe('Template 23: the Frame tab (2D labels, tap toggles, info line)', () => {
  let root, ed;
  beforeEach(() => {
    root = document.createElement('div');
    root.innerHTML = `<input id="widthIn" value="9"><input id="heightIn" value="12">
      <select id="frameTemplate"></select><div id="frameSettings"><select id="frameAppearance"></select></div>
      <button id="btnStampEdit"></button><div id="editorSVGContainer"></div><div id="editorFrameShield"></div>
      <aside id="editorFramePanel"></aside><aside id="editorLayersPanel"></aside>
      <div id="frameFitWarning"></div><div id="frameJoinInfo"></div>`;
    document.body.appendChild(root);
    P.frame = null; P.widthIn = 9; P.heightIn = 12;
    ed = mockCanvasEditor();
    window.svgEditor = ed;
    initFramePanel();
    setFrameRecord({ templateId: ID });
    setEditorTab('frame');
    drawFrameProfile(ed);
  });
  afterEach(() => { setEditorTab('artwork'); root.remove(); window.svgEditor = null; P.frame = null; });
  const fire = (type, x, y) => document.getElementById('editorFrameShield').parentElement
    .dispatchEvent(new PointerEvent(type, { clientX: x * ed.PX, clientY: y * ed.PX, bubbles: true, cancelable: true, pointerId: 1 }));

  it('2D: 6 mitre lines and 6 piece labels, each naming its board', () => {
    const nodes = all(ed._bgLayer);
    expect(nodes.filter((n) => n.classes.includes('frame-miter'))).toHaveLength(6);
    const labels = nodes.filter((n) => n.classes.includes('frame-piece-label'));
    expect(labels.map((n) => n.text)).toEqual(['3 in', '3 in', '3 in', '3 in', '3 in', '3 in']);
    expect(ed._frameJoinMarkers).toHaveLength(8);
    syncFramePanel();
    expect(document.getElementById('frameJoinInfo').textContent).toBe('6 pieces: rim 3 in board, 2 x bowl 3 in board, 2 x stem+flare 3 in board, base 3 in board.');
  });

  it('tapping a joined stem -> flare marker cuts it AND its mirror by hand; the cut survives a handle move', () => {
    const jm = ed._frameJoinMarkers.find((m) => m.id === 'stemFlareR');
    expect(jm.joined).toBe(true);
    fire('pointerdown', jm.anchor.x, jm.anchor.y);
    fire('pointerup', jm.anchor.x, jm.anchor.y);
    expect(getFrameRecord().joinOverrides).toEqual({ stemFlareR: false, stemFlareL: false });
    expect(effectiveJoinedMiters(FRAME_DEFS, getFrameRecord(), board(9, 12))).toEqual([]);
    setFrameRecord({ ...getFrameRecord(), seeds: SHAPES.tulip }); // a handle move to the tulip
    expect(getFrameRecord().joinOverrides).toEqual({ stemFlareR: false, stemFlareL: false });
    expect(effectiveJoinedMiters(FRAME_DEFS, getFrameRecord(), board(9, 12))).toEqual(['bowlStemR', 'bowlStemL']);
    drawFrameProfile(ed);
    expect(all(ed._bgLayer).filter((n) => n.classes.includes('frame-miter'))).toHaveLength(6);
    // tapping it again joins the pair again (a clean toggle)
    const jm2 = ed._frameJoinMarkers.find((m) => m.id === 'stemFlareL');
    expect(jm2.joined).toBe(false);
    fire('pointerdown', jm2.anchor.x, jm2.anchor.y);
    expect(effectiveJoinedMiters(FRAME_DEFS, getFrameRecord(), board(9, 12))).toEqual(['bowlStemR', 'stemFlareR', 'stemFlareL', 'bowlStemL']);
  });
});

describe('Template 23: handles, families, the picker icon', () => {
  it('four handles (rim width, bowl depth, stem width, bowl curve), each moving its own pieces', () => {
    const { outer } = profiles(rec());
    const hs = frameHandles(tpl, outer);
    expect(hs.map((h) => h.key)).toEqual(['cupRimWidth', 'cupStemTop', 'cupStemWidth', 'cupBowlBulge']);
    const R = outer.region;
    for (const h of hs) {
      expect(h.anchor.x, h.key).toBeGreaterThanOrEqual(R.x - 1e-9);
      expect(h.anchor.x, h.key).toBeLessThanOrEqual(R.x + R.w + 1e-9);
      expect(h.anchor.y, h.key).toBeGreaterThanOrEqual(R.y - 1e-9);
      expect(h.anchor.y, h.key).toBeLessThanOrEqual(R.y + R.h + 1e-9);
    }
    // no two handles on the same spot (each its own square)
    for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) {
      expect(Math.hypot(hs[i].anchor.x - hs[j].anchor.x, hs[i].anchor.y - hs[j].anchor.y)).toBeGreaterThan(0.3);
    }
    expect(HANDLE_SEGMENT_INDEX.goblet).toEqual({ cupRimWidth: 0, cupStemTop: 2, cupStemWidth: 2, cupBowlBulge: 1 });
    expect(controlledSegments('goblet', 'cupRimWidth', 8)).toEqual([0, 1, 7]);
    expect(controlledSegments('goblet', 'cupBowlBulge', 8)).toEqual([1, 7]);
    const r = frameParamRanges(tpl, outer.region, outer.params, T);
    for (const k of PARAM_ORDER.goblet) expect(r[k].min, k).toBeLessThan(r[k].max);
  });

  it('a wider stem moves the stems out; the seeds round-trip through save / load and the payload', () => {
    const a = profiles(rec()).outer.primitives[2], b = profiles(rec({ cupStemWidth: 0.3 })).outer.primitives[2];
    expect(b.p0.x).not.toBeCloseTo(a.p0.x, 3);
    expect(b.p0.x - 4.5).toBeCloseTo(0.3 * 4.25, 9);
    const r = rec({ cupStemWidth: 0.3, footNeck: 0.4 });
    expect(r.seeds).toEqual({ cupStemWidth: 0.3 });
    expect(normalizeFrameRecord(JSON.parse(JSON.stringify(r)))).toEqual(r);
    expect(framePayload(FRAME_DEFS, r).seeds).toEqual({ cupStemWidth: 0.3 });
  });

  it('suggested by the shouldered / flared family; every preset stays listed', () => {
    expect(familyForTemplate(ID).id).toBe('family_5_shouldered_flared');
    const list = Object.keys(FRAME_PRESETS).map((k) => ({ id: k, label: k }));
    expect(framePresetsForTemplate(ID, list).map((p) => p.id).sort()).toEqual(list.map((p) => p.id).sort());
  });

  it('draws its own picker icon from the engine', () => {
    const svg = templateIconSvg(FRAME_DEFS, ID);
    expect(svg).toMatch(/^<svg[^>]*viewBox="0 0 7 9"/);
    expect(svg).not.toBe(templateIconSvg(FRAME_DEFS, 'template_22'));
  });
});
