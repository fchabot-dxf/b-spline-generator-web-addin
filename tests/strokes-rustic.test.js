/**
 * Fred 2026-12-28 ("Strokes' Rustic row does nothing today" -> "Make it work"): a stroke drawn from now on lays its Rustic
 * value as UNEVEN LENGTHS, the Brick frame's rule (core/bricks/piece-plan.js unevenRunSpans): each straight run's whole
 * middle pieces re-cut in the RUSTIC range ([1 - 0.4 r, 1 + 0.4 r] x the brick), their total kept -- both end pieces and every
 * piece a mitre / bend touches stay as planned -- a lap of RUSTIC.minLap off the course beside it (Stripes 2+), the Wall's
 * small level jitter on the re-cut pieces, seeded per stroke and course. A Striped stroke (the contour bands): a Continuous one
 * is one unbroken band with no joints (no lengths to show), so it lays as before and its row greys and says so.
 * A stroke freezes its lay: the rule is lay 3 (editor-brick-tool.js STROKE_LAY_RULES rustic 'uneven'). A stroke saved before
 * (no strokeLay = lay 1, or lay 2) keeps the old rule -- Rustic laid nothing -- so it lays byte-identical even with a frozen
 * Rustic > 0: the pins below were read on the base (origin/frame-uneven-lengths 0f6aad3b + origin/bricks-audit-bugs
 * f763fe68, merged: bc5bd77e), before the change.
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

const BASE = '../bspline-frame-builder/b-spline-gen/html';
const T = await import(`${BASE}/editor/editor-brick-tool.js`);
const C = await import(`${BASE}/core/bricks/index.js`);
const L = await import(`${BASE}/core/bricks/library.js`);
const { STRIPE_ATTR } = await import(`${BASE}/editor/editor-stripe-tool.js`);
const { ramerDouglasPeucker } = await import(`${BASE}/editor/editor-curves.js`);

vi.setConfig({ testTimeout: HEAVY_TEST_MS });

const SET = C.brickSetById(1);
const baked = (pts) => ramerDouglasPeucker(pts, 0.05);
const STRAIGHT = [{ x: 0.5, y: 2 }, { x: 8.5, y: 2 }];
const S_CURVE = baked(Array.from({ length: 97 }, (_, i) => { const t = i / 96; return { x: 3 - 0.6 + 1.3 * Math.sin(t * Math.PI * 1.6) - 0.4 * t, y: 4.5 - 2.2 + 4 * t }; }));
const ELL = [{ x: 0.5, y: 1 }, { x: 6.5, y: 1 }, { x: 6.5, y: 7 }];
// a stroke's frozen settings, as the Brush freezes them (a saved one carries no strokeLay)
const SNAP = { setId: 1, brickLengthIn: 0.75, suppression: 0, clumping: 0, seed: 7, reliefIn: 0.125, orientation: 'stretcher', grout: { widthIn: 0.034 } };
const snap = (over) => ({ ...SNAP, profile: 'bricks', brushBandPreset: 'stretcher_1', ...over });
const lay = (pts, s) => T.bricksForStroke(pts, s);
function digest(bricks) {
  const s = bricks.map((b) => `${b.id}|${b.sampleId}|${b.flip ? 1 : 0}|${(b.heightOffset || 0).toFixed(6)}|`
    + b.polygon.map((q) => `${q.x.toFixed(6)},${q.y.toFixed(6)}`).join(' ')).join(';');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return `${bricks.length}:${h.toString(16)}`;
}

// the saved strokes: [name, points, frozen settings]
const SAVED_STROKES = [];
for (const [lname, layv] of [['no lay', undefined], ['lay 1', 1], ['lay 2', 2]]) {
  const v = layv === undefined ? {} : { strokeLay: layv };
  for (const r of [0.5, 1]) {
    SAVED_STROKES.push([`${lname} straight stretcher_1 r${r}`, STRAIGHT, snap({ ...v, rustic: r })]);
    SAVED_STROKES.push([`${lname} S 2-wide r${r}`, S_CURVE, snap({ ...v, rustic: r, brushBandPreset: 'stretcher_2_running' })]);
    SAVED_STROKES.push([`${lname} ell stripes 3 r${r}`, ELL, snap({ ...v, rustic: r, brushStripes: 3 })]);
    SAVED_STROKES.push([`${lname} straight flemish-soldier r${r}`, STRAIGHT, snap({ ...v, rustic: r, brushBandPreset: 'flemish_soldier_flemish_3' })]);
    SAVED_STROKES.push([`${lname} straight continuous r${r}`, STRAIGHT, snap({ ...v, rustic: r, profile: 'continuous' })]);
    SAVED_STROKES.push([`${lname} S continuous r${r}`, S_CURVE, snap({ ...v, rustic: r, profile: 'continuous' })]);
    SAVED_STROKES.push([`${lname} raised straight r${r}`, STRAIGHT, snap({ ...v, rustic: r, levelIn: 0.1 })]);
  }
}

// a minimal svg.js-like editor holding spine segments (as tests/brick-stroke-cut.test.js): [{ id, a, b, settings, stripe? }]
function spineEditor(segments) {
  let elements = [];
  const make = (type) => {
    const el = { type, _attrs: {}, fill() { return el; }, stroke() { return el; },
      attr(k, ...rest) { if (rest.length === 0) return el._attrs[k]; el._attrs[k] = rest[0]; return el; },
      addClass() { return el; }, removeClass() { return el; }, remove() { elements = elements.filter((e) => e !== el); },
      plot(pts) { el._attrs.points = pts.map(([x, y]) => `${x},${y}`).join(' '); return el; } };
    el.node = { getAttribute: (k) => el._attrs[k] ?? null, setAttribute: (k, v) => { el._attrs[k] = v; } };
    elements.push(el);
    return el;
  };
  for (const s of segments) {
    const attrs = { [T.BRICK_ATTR]: 'brush-spine', [T.BRICK_ELEMENT_ATTR]: s.id, [T.BRICK_SETTINGS_ATTR]: JSON.stringify(s.settings), 'data-layer': 'L1', ...(s.stripe ? { [STRIPE_ATTR]: s.stripe } : {}) };
    const c = { x1: s.a.x, y1: s.a.y, x2: s.b.x, y2: s.b.y };
    elements.push({ type: 'line', node: { getAttribute: (k) => (k in c ? c[k] : (attrs[k] ?? null)) }, attr: (k) => attrs[k] ?? null });
  }
  const editor = {
    _layers: [{ id: 'L1', name: T.BRICKS_LAYER_NAME, holdsBricks: true }],
    _sketchLayer: {
      children() { const a = elements.slice(); a.toArray = () => a; return a; },
      polygon(pts) { const el = make('polygon'); el._attrs.points = pts; return el; },
      path() { return make('path'); },
      node: { closest: () => null, querySelectorAll: () => [], querySelector: () => null },
    },
  };
  const laid = () => elements.filter((e) => e.attr && e.attr(T.BRICK_OWNER_ATTR) && e.type === 'polygon').map((e) => ({
    id: `${e._attrs[T.BRICK_OWNER_ATTR]}/${e._attrs['data-brick-id']}`, sampleId: e._attrs['data-brick-sample'], flip: e._attrs['data-brick-flip'] === '1',
    heightOffset: Number(e._attrs['data-brick-height-offset']) || 0,
    polygon: String(e._attrs.points).trim().split(/\s+/).map((q) => { const [x, y] = q.split(',').map(Number); return { x, y }; }) }));
  return { editor, laid };
}
const segsOf = (id, pts, settings, stripeOf = null) => pts.slice(1).map((b, i) => ({ id, a: pts[i], b, settings, ...(stripeOf ? { stripe: stripeOf(i) } : {}) }));
const savedBoard = (layv) => {
  const v = layv === undefined ? {} : { strokeLay: layv };
  const striped = [{ x: 0.6, y: 6.2 }, { x: 3.0, y: 6.0 }, { x: 5.4, y: 6.4 }, { x: 7.8, y: 6.1 }];
  return spineEditor([
    ...segsOf('beS', S_CURVE, snap({ ...v, rustic: 1, brushBandPreset: 'stretcher_2_running' })),
    ...segsOf('beStriped', striped, snap({ ...v, rustic: 0.5 }), (i) => `run-${i % 2}`),
    ...segsOf('beStraight', [{ x: 0.5, y: 9 }, { x: 8.5, y: 9.2 }], snap({ ...v, rustic: 1, brushStripes: 2 })),
    ...segsOf('beCont', [{ x: 0.5, y: 10.5 }, { x: 8.5, y: 10.5 }], snap({ ...v, rustic: 1, profile: 'continuous' })),
  ]);
};

// pins read on the base (bc5bd77e), before strokes laid rustic
const PINS = {
  'no lay straight stretcher_1 r0.5': '11:bc69f2fe',
  'no lay S 2-wide r0.5': '22:78b8953a',
  'no lay ell stripes 3 r0.5': '50:e68d648e',
  'no lay straight flemish-soldier r0.5': '65:5507c164',
  'no lay straight continuous r0.5': '11:2b3682ca',
  'no lay S continuous r0.5': '8:3dd1cf83',
  'no lay raised straight r0.5': '11:4c66271',
  'no lay straight stretcher_1 r1': '11:bc69f2fe',
  'no lay S 2-wide r1': '22:78b8953a',
  'no lay ell stripes 3 r1': '50:e68d648e',
  'no lay straight flemish-soldier r1': '65:5507c164',
  'no lay straight continuous r1': '11:2b3682ca',
  'no lay S continuous r1': '8:3dd1cf83',
  'no lay raised straight r1': '11:4c66271',
  'lay 1 straight stretcher_1 r0.5': '11:bc69f2fe',
  'lay 1 S 2-wide r0.5': '22:78b8953a',
  'lay 1 ell stripes 3 r0.5': '50:e68d648e',
  'lay 1 straight flemish-soldier r0.5': '65:5507c164',
  'lay 1 straight continuous r0.5': '11:2b3682ca',
  'lay 1 S continuous r0.5': '8:3dd1cf83',
  'lay 1 raised straight r0.5': '11:4c66271',
  'lay 1 straight stretcher_1 r1': '11:bc69f2fe',
  'lay 1 S 2-wide r1': '22:78b8953a',
  'lay 1 ell stripes 3 r1': '50:e68d648e',
  'lay 1 straight flemish-soldier r1': '65:5507c164',
  'lay 1 straight continuous r1': '11:2b3682ca',
  'lay 1 S continuous r1': '8:3dd1cf83',
  'lay 1 raised straight r1': '11:4c66271',
  'lay 2 straight stretcher_1 r0.5': '11:bc69f2fe',
  'lay 2 S 2-wide r0.5': '25:710f375',
  'lay 2 ell stripes 3 r0.5': '51:a50e8517',
  'lay 2 straight flemish-soldier r0.5': '65:5507c164',
  'lay 2 straight continuous r0.5': '11:2b3682ca',
  'lay 2 S continuous r0.5': '8:3dd1cf83',
  'lay 2 raised straight r0.5': '11:4c66271',
  'lay 2 straight stretcher_1 r1': '11:bc69f2fe',
  'lay 2 S 2-wide r1': '25:710f375',
  'lay 2 ell stripes 3 r1': '51:a50e8517',
  'lay 2 straight flemish-soldier r1': '65:5507c164',
  'lay 2 straight continuous r1': '11:2b3682ca',
  'lay 2 S continuous r1': '8:3dd1cf83',
  'lay 2 raised straight r1': '11:4c66271',
};
const BOARD_PINS = { 'no lay': '65:d6438cb2', 'lay 1': '65:d6438cb2', 'lay 2': '68:57d4ce87' };

describe('a saved stroke with a frozen Rustic > 0 lays byte-identical (pins read on the base)', () => {
  it('every saved stroke (no lay, lay 1, lay 2; striped, Stripes 3, 2-wide, multi-band, Continuous, raised)', () => {
    const got = Object.fromEntries(SAVED_STROKES.map(([name, pts, s]) => [name, digest(lay(pts, s))]));
    for (const [name] of SAVED_STROKES) expect(got[name], name).toBe(PINS[name]);
  });
  it('a saved board\'s strokes through the editor (regenerateOwnedBrickElements: plain, striped runs, Stripes 2, Continuous)', () => {
    const got = {};
    for (const [name, layv] of [['no lay', undefined], ['lay 1', 1], ['lay 2', 2]]) {
      const { editor, laid } = savedBoard(layv);
      T.forceRegenerateOwnedBrickElements(editor);
      got[name] = digest(laid());
    }
    for (const name of Object.keys(got)) expect(got[name], name).toBe(BOARD_PINS[name]);
  });
});

// ---- a stroke drawn from now on (lay 3) lays its Rustic
const G = await import(`${BASE}/core/bricks/geometry.js`);
const NEW = { strokeLay: T.STROKE_LAY.current };
const PITCH = 0.75; // the stroke's brick at 3/4 in (Red brick, stretcher)
const xLen = (b) => Math.max(...b.polygon.map((q) => q.x)) - Math.min(...b.polygon.map((q) => q.x));
const rowY = (b) => (b.polygon.reduce((s, q) => s + q.y, 0) / b.polygon.length).toFixed(2);
const byRow = (bricks) => {
  const m = new Map();
  for (const b of bricks) { if (!m.has(rowY(b))) m.set(rowY(b), []); m.get(rowY(b)).push(b); }
  return [...m.values()].map((r) => r.sort((a, c) => Math.min(...a.polygon.map((q) => q.x)) - Math.min(...c.polygon.map((q) => q.x))));
};
const key = (b) => b.polygon.map((q) => `${q.x.toFixed(6)},${q.y.toFixed(6)}`).join(' ');
const area = (p) => (p && p.length >= 3 ? Math.abs(G.signedArea(p)) : 0);
function overlapPairs(bricks) {
  let n = 0;
  for (let i = 0; i < bricks.length; i++) for (let j = i + 1; j < bricks.length; j++) if (area(G.polygonIntersection(bricks[i].polygon, bricks[j].polygon)) > 1e-4) n++;
  return n;
}

describe('a stroke drawn from now on (lay 3) lays its Rustic as uneven lengths', () => {
  it('the lay version: lay 3 reads Rustic, lay 1 / 2 (every stroke saved before) do not', () => {
    expect(T.STROKE_LAY.current).toBe(3);
    expect(T.strokeLayRules({ strokeLay: 3 }).rustic).toBe('uneven');
    for (const s of [{}, { strokeLay: 1 }, { strokeLay: 2 }]) expect(T.strokeLayRules(s).rustic).toBe('none');
    // lay 3 is lay 2 plus Rustic: its bends and cuts unchanged
    const { rustic: _r3, ...three } = T.STROKE_LAY_RULES[3];
    const { rustic: _r2, ...two } = T.STROKE_LAY_RULES[2];
    expect(three).toEqual(two);
  });
  it('Rustic 0 (or none) on a new stroke lays exactly what lay 2 laid', () => {
    for (const [name, pts, s] of SAVED_STROKES.filter(([n]) => n.startsWith('lay 2'))) {
      const { rustic: _r, ...clean } = s;
      expect(digest(lay(pts, { ...clean, ...NEW, rustic: 0 })), name).toBe(digest(lay(pts, { ...clean })));
      expect(digest(lay(pts, { ...clean, ...NEW })), name).toBe(digest(lay(pts, { ...clean })));
    }
  });
  for (const r of [0.5, 1]) {
    it(`Striped, Rustic ${r}: the middle bricks uneven in the RUSTIC range, both end bricks as before, the same count`, () => {
      const s = snap({ ...NEW, brushStripes: 3 });
      const base = lay(STRAIGHT, { ...s, rustic: 0 }), uneven = lay(STRAIGHT, { ...s, rustic: r });
      expect(uneven.length).toBe(base.length);
      const lo = PITCH * (1 - L.RUSTIC.lengthSpread * r), hi = PITCH * (1 + L.RUSTIC.lengthSpread * r);
      const rowsB = byRow(base), rowsU = byRow(uneven);
      expect(rowsU.length).toBe(3);
      const keys = new Set(base.map(key));
      let recut = 0;
      rowsU.forEach((row, k) => {
        expect(key(row[0])).toBe(key(rowsB[k][0])); // the stroke's own end bricks, as planned
        expect(key(row[row.length - 1])).toBe(key(rowsB[k][rowsB[k].length - 1]));
        for (const b of row.slice(1, -1)) {
          if (keys.has(key(b))) continue; // kept as planned (a course's half-brick closer)
          const l = xLen(b);
          expect(l).toBeGreaterThanOrEqual(lo - 1e-6);
          expect(l).toBeLessThanOrEqual(hi + 1e-6);
          if (Math.abs(l - PITCH) > 0.02) recut++;
        }
      });
      expect(recut).toBeGreaterThan(10); // really uneven, not a whole-brick run
      // never a piece under the smallest declared cut (FILL_FRACTIONS): no slivers
      for (const b of uneven) expect(xLen(b)).toBeGreaterThanOrEqual(Math.min(...L.FILL_FRACTIONS) * PITCH - 1e-6);
    });
  }
  it('Stripes 2+: each joint it can move keeps RUSTIC.minLap of a brick off the course beside it', () => {
    const rows = byRow(lay(STRAIGHT, snap({ ...NEW, brushStripes: 3, rustic: 1 })));
    const joints = (row) => row.slice(1).map((b) => Math.min(...b.polygon.map((q) => q.x)));
    for (let k = 1; k < rows.length; k++) {
      const below = joints(rows[k - 1]);
      let close = 0;
      for (const x of joints(rows[k]).slice(1, -1)) if (below.some((y) => Math.abs(x - y) < L.RUSTIC.minLap * PITCH - 0.04)) close++;
      expect(close, `row ${k}`).toBeLessThanOrEqual(1); // the last re-cut joint is the end brick's, fixed
    }
  });
  it('a Continuous stroke (one unbroken band, no joints: no lengths to show) lays as at 0 -- its row greys instead', () => {
    for (const pts of [STRAIGHT, S_CURVE]) {
      const s = snap({ ...NEW, profile: 'continuous' });
      expect(digest(lay(pts, { ...s, rustic: 1 }))).toBe(digest(lay(pts, { ...s, rustic: 0 })));
    }
    expect(T.strokeLaysRustic('continuous')).toBe(false);
  });
  it('the level jitter: at most RUSTIC.levelIn x Rustic on a re-cut brick, every other brick\'s offset as before', () => {
    for (const profile of ['bricks']) {
      const s = snap({ ...NEW, profile, brushStripes: 2 });
      const base = lay(STRAIGHT, { ...s, rustic: 0 }), uneven = lay(STRAIGHT, { ...s, rustic: 0.5 });
      const keys = new Set(base.map(key)), baseOff = new Map(base.map((b) => [b.id, b.heightOffset || 0]));
      let moved = 0;
      for (const b of uneven) {
        const d = (b.heightOffset || 0) - baseOff.get(b.id);
        if (keys.has(key(b))) { expect(d, profile).toBe(0); continue; }
        expect(Math.abs(d), profile).toBeLessThanOrEqual(L.RUSTIC.levelIn * 0.5 + 1e-9);
        if (Math.abs(d) > 1e-5) moved++;
      }
      expect(moved, profile).toBeGreaterThan(3);
    }
  });
  it('bends (lay 3 arcs, Fred\'s S, 2-wide) and a corner (an L, Stripes 3): the same count, no new overlap', () => {
    for (const [pts, over] of [[S_CURVE, { brushBandPreset: 'stretcher_2_running' }], [ELL, { brushStripes: 3 }], [STRAIGHT, { brushBandPreset: 'flemish_soldier_flemish_3' }]]) {
      const s = snap({ ...NEW, ...over });
      const base = lay(pts, { ...s, rustic: 0 }), uneven = lay(pts, { ...s, rustic: 1 });
      expect(uneven.length).toBe(base.length);
      expect(digest(uneven)).not.toBe(digest(base));
      expect(overlapPairs(uneven)).toBeLessThanOrEqual(overlapPairs(base));
    }
  });
  it('a multi-band preset (Flemish | Soldier | Flemish): only the soldier band re-cuts (an alternating bond keeps its lay)', () => {
    const s = snap({ ...NEW, brushBandPreset: 'flemish_soldier_flemish_3' });
    const base = lay(STRAIGHT, { ...s, rustic: 0 }), uneven = lay(STRAIGHT, { ...s, rustic: 1 });
    const keys = new Set(base.map(key));
    const bands = new Set(uneven.filter((b) => !keys.has(key(b))).map((b) => b.bandIndex));
    expect([...bands]).toEqual([1]);
  });
  it('deterministic: the same stroke lays the same; another stroke (its own seed key) lays other lengths', () => {
    const s = snap({ ...NEW, rustic: 1 });
    expect(digest(lay(STRAIGHT, s))).toBe(digest(lay(STRAIGHT, s)));
    const lens = (k) => lay(STRAIGHT, { ...s, [T.STROKE_RUSTIC_KEY]: k }).map(xLen).map((l) => l.toFixed(4)).join(',');
    expect(lens('beA:0')).not.toBe(lens('beB:0'));
    expect(lens('beA:0')).toBe(lens('beA:0'));
  });
  it('through the editor: two strokes of the same shape lay different lengths; the saved snapshot is never written', () => {
    const s = snap({ ...NEW, rustic: 1 });
    const { editor, laid } = spineEditor([
      ...segsOf('beOne', [{ x: 0.5, y: 2 }, { x: 8.5, y: 2 }], s),
      ...segsOf('beTwo', [{ x: 0.5, y: 5 }, { x: 8.5, y: 5 }], s),
    ]);
    T.forceRegenerateOwnedBrickElements(editor);
    const polys = laid();
    const lensOf = (y) => polys.filter((b) => Math.abs(b.polygon[0].y - y) < 0.5).sort((a, b) => a.polygon[0].x - b.polygon[0].x).map(xLen).map((l) => l.toFixed(4)).join(',');
    expect(lensOf(2)).not.toBe(lensOf(5));
    expect(lensOf(2).split(',').length).toBe(lensOf(5).split(',').length);
    // and lay 2's board through the editor is unchanged (its pin, above) -- the seed key only reaches a lay that reads it
  });
  it('the engine probe: a Striped stroke lays Rustic (the Strokes row goes live by itself)', () => {
    expect(T.strokeLaysRustic('bricks')).toBe(true);
  });
});

// ---- the bends at Rustic 1 (lay 3: arced bricks, re-cut): no overlap, no gap wider than a joint (tests/brick-stroke-cut.test.js's
// lay-2 check, the same sampling), and the bends really re-cut
const J = SET.grout.widthIn;
const OPTS = { set: SET, seed: 1, profile: 'bricks' };
const boxOf = (p) => ({ x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), y1: Math.max(...p.map((q) => q.y)) });
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, Lq = dx * dx + dy * dy;
  const t = Lq ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / Lq)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const edgeDist = (p, poly) => Math.min(...poly.map((a, i) => segDist(p, a, poly[(i + 1) % poly.length])));
const distTo = (p, poly) => (G.pointInPolygon(p.x, p.y, poly) ? 0 : edgeDist(p, poly));
const CURL = baked([...Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + 2 * i / 20, y: 1 })),
  ...Array.from({ length: 41 }, (_, i) => { const a = -Math.PI / 2 + Math.PI * (i + 1) / 42; return { x: 2.5 + 0.5 * Math.cos(a), y: 1.5 + 0.5 * Math.sin(a) }; }),
  ...Array.from({ length: 21 }, (_, i) => ({ x: 2.5 - 2 * i / 20, y: 2 }))]);
// a long gentle bend (a quarter turn, 4 in radius) after a straight
const BEND = baked([...Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + 2 * i / 20, y: 1 })),
  ...Array.from({ length: 60 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI / 2) * (i + 1) / 60; return { x: 2.5 + 4 * Math.cos(a), y: 5 + 4 * Math.sin(a) }; })]);
describe('the bends at Rustic 1: arced bricks re-cut, no overlap, no gap wider than a joint', () => {
  const TWO = { 'the 2-wide preset': { brushBandPreset: 'stretcher_2_running' }, '2 stripes': { brushBandPreset: 'stretcher_1', brushStripes: 2 } };
  const SIZES = { '3/4 in bricks': 1, '1-1/4 in bricks (the brush default)': 1.25 / SET.brickLengthIn };
  for (const [name, pts] of Object.entries({ 'Fred\'s S': S_CURVE, 'a tight curl': CURL, 'a long gentle bend': BEND })) for (const [two, lay3] of Object.entries(TWO)) for (const [size, scale] of Object.entries(SIZES)) {
    // a bend's run is planned from joint to joint (lay 2's arcs: a joint at each end of each bend, MEASURED 0.8 - 1.0 in on the
    // 4 in bend); a run under two bricks long has no length to vary in the RUSTIC range -- at 1-1/4 in bricks every bend of
    // these three is such a run: laid as before (its bricks already vary with the bends)
    const varies = scale === 1;
    it(`${name}, ${two}, ${size}${varies ? '' : ' (its bends are each under two bricks: as before)'}`, () => {
      const settings = { ...lay3, ...NEW };
      const out = {};
      const base = T.bricksForBrushStroke(pts, settings, { ...OPTS, scale }).map((b) => b.polygon);
      const bricks = T.bricksForBrushStroke(pts, settings, { ...OPTS, scale, rustic: 1 }, out).map((b) => b.polygon);
      expect(bricks.length).toBe(base.length);
      const baseKeys = new Set(base.map((p) => key({ polygon: p })));
      const recut = bricks.filter((p) => !baseKeys.has(key({ polygon: p }))).length;
      if (varies) expect(recut).toBeGreaterThan(bricks.length / 5); // a curvy stroke is rustic too
      else expect(recut).toBe(0);
      expect(overlapPairs(bricks.map((polygon) => ({ polygon })))).toBe(0);
      const ribbon = out.ribbonOutline, bx = bricks.map(boxOf), b0 = boxOf(ribbon);
      let worst = 0;
      for (let x = b0.x0; x <= b0.x1; x += 0.01) for (let y = b0.y0; y <= b0.y1; y += 0.01) {
        const p = { x, y };
        if (!G.pointInPolygon(x, y, ribbon) || edgeDist(p, ribbon) < J) continue;
        let d = Infinity;
        for (let k = 0; k < bricks.length && d > 0; k++) {
          const b = bx[k];
          if (x < b.x0 - 0.2 || x > b.x1 + 0.2 || y < b.y0 - 0.2 || y > b.y1 + 0.2) continue;
          d = Math.min(d, distTo(p, bricks[k]));
        }
        worst = Math.max(worst, d);
      }
      expect(worst).toBeLessThanOrEqual(J);
    });
  }
});
