/**
 * THROUGH spots (Fred 2026-11-30, "can it show broken or traverse spots too?"): the thickness check
 * (core/engine/build-thicken-data.js) marks a cell THROUGH where the top surface is at or past the back it is built on,
 * SIGNED (top z - bottom z, along the back's side, <= INTERSECT_TOLERANCE). The bottom is the one the body is built from:
 * the Flat back's plane (z = 0 / -flatBaseDropIn), the shell's offset point, a locked back's frozen underside; Thicken off
 * = the stock bottom z = 0 (a top at or below it). Through cells are RED top and bottom (through wins), counted in
 * counts.through, and stepped first by the corner badge (core/preview/leader-lines.js THIN_SPOT_BADGE: "3 through · 12
 * thin"). Display only. A board without through spots: colours, spots and counts exactly as before (pins measured on
 * main 2d8da1e2).
 * Measured before the change on main (Fred's 0.25 in plate, Flat back, Carved at strength 20, 7 x 9 in at 0.05 in):
 * 15333 cells with the top at or under the flat bottom, only 493 of them red -- 11120 blue (thin) and 3720 beige.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { buildThickenData, fillFloorIn } from '../bspline-frame-builder/b-spline-gen/html/core/engine/build-thicken-data.js';
import { LeaderLineOverlay, THIN_SPOT_BADGE, thinBadgeText, spotBadgeText, stepperText, thinSpotLabel } from '../bspline-frame-builder/b-spline-gen/html/core/preview/leader-lines.js';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap, resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';

const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const shs = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const RED = [1, 0.1, 0.1].map(Math.fround), BEIGE = [0.831, 0.722, 0.588].map(Math.fround);
const rgb = (c, k) => Array.from(c.slice(k * 3, k * 3 + 3));
const TOL = 0.002;

const W = 7, H = 9;
const { nx: NX, nz: NZ } = resolveGrid(W, H, 0.1);
const PLATE = { carveZ: 0.25, shapeFlat: true, surfaceHeightIn: 0.25, textureRelief: 'carved' }; // Fred's 0.25 in plate
// a board as rebuild.js builds it: the heights stage (fill floor included), then the thickness check
const board = (over) => {
  const p = { ...DEFAULT, widthIn: W, heightIn: H, ...over };
  const { heights } = generateHeightmap({ ...p, nx: NX, nz: NZ, edgeMargin: 0, terrainFloorIn: fillFloorIn(p) }, { mask: null });
  return { p, heights, t: buildThickenData(heights, NX, NZ, p, {}) };
};
const PLATE_FLAT_20 = { ...PLATE, textureStrength: 20, backMode: 'flat' };

describe('detection: the top at or past its back is THROUGH (signed), red top and bottom', () => {
  it("Fred's plate, Flat back, Carved at strength 20: every cell with the top at or under the flat bottom (z 0) is through and red", () => {
    const { heights, t } = board(PLATE_FLAT_20);
    const truth = [];
    for (let k = 0; k < NX * NZ; k++) if (heights[k] - t.data.offsetPts[k * 3 + 2] <= TOL) truth.push(k);
    expect(t.data.offsetPts.filter((_, i) => i % 3 === 2).every((z) => z === 0)).toBe(true); // the bottom IS the plane z 0
    expect(truth.length).toBeGreaterThan(1000);
    expect(t.counts.through).toBe(truth.length);
    for (const k of truth) {
      expect(rgb(t.data.meshColours, k), `top ${k}`).toEqual(RED);
      expect(rgb(t.data.botColours, k), `bottom ${k}`).toEqual(RED);
    }
    // the rest is unchanged in kind: nothing else red, the thin cells blue
    const red = new Set(truth);
    let otherRed = 0;
    for (let k = 0; k < NX * NZ; k++) if (!red.has(k) && rgb(t.data.meshColours, k).join() === RED.join()) otherRed++;
    expect(otherRed).toBe(t.counts.topBot);
    expect(t.counts.thin).toBeGreaterThan(0);
  });

  it('the spots: one per connected patch, at its deepest cell, deepest first; kind through; then the thin spots', () => {
    const { heights, t } = board(PLATE_FLAT_20);
    const spots = t.data.worstPts.filter((q) => q.kind === 'through');
    expect(spots.length).toBeGreaterThan(0);
    expect(t.data.worstPts.slice(0, spots.length)).toEqual(spots); // through first
    let lo = Infinity; for (const v of heights) lo = Math.min(lo, v);
    expect(spots[0].actual).toBeCloseTo(-lo, 6); // the deepest point past the back (0)
    expect(spots[0].z).toBe(lo);
    for (let i = 1; i < spots.length; i++) expect(spots[i].actual).toBeLessThanOrEqual(spots[i - 1].actual);
    expect(t.data.worstPts.length).toBeGreaterThan(spots.length); // the thin ones follow
  });

  it('every through patch is a spot -- the real count, not capped at 20 (the thin list keeps its cap)', () => {
    // an 11 x 11 locked board: the frozen back 0.25 under a flat top, except 36 isolated cells (even i, even j) where it
    // sits ABOVE the top -- 36 separate through patches, one cell each
    const n = 11, top = new Float32Array(n * n), back = new Float32Array(n * n).fill(-0.25);
    let truth = 0;
    for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) { back[j * n + i] = 0.1; truth++; }
    const p = { widthIn: 5, heightIn: 5, thickness: 0.25, thickenEnabled: true, thickenMode: 'uniform', thickenDir: 'down',
      extraThickenThin: 0, extraThickenThinFalloff: 0.05, thickenYellowOffset: 0.05 };
    const t = buildThickenData(top, n, n, p, { backHeights: back });
    expect(truth).toBe(36);
    expect(t.counts.through).toBe(36);
    expect(t.data.worstPts.filter((q) => q.kind === 'through')).toHaveLength(36);
  });

  it('a top that stays above its back has none: the same plate at strength 4, a Base below zero under strength 20', () => {
    expect(board({ ...PLATE, textureStrength: 4, backMode: 'flat' }).t.counts.through).toBe(0);
    const drop = board({ ...PLATE_FLAT_20, flatBaseDropIn: 0.5 }); // the flat bottom at -0.5, the top's lowest -0.29
    expect(drop.t.data.offsetPts[2]).toBe(Math.fround(-0.5));
    expect(drop.t.counts.through).toBe(0);
  });

  it('Shell back: the bottom is the offset point, which follows the carved top down -- not through (the shell stays whole)', () => {
    const { heights, t } = board({ ...PLATE, textureStrength: 20 });
    let minSigned = Infinity;
    for (let k = 0; k < NX * NZ; k++) minSigned = Math.min(minSigned, heights[k] - t.data.offsetPts[k * 3 + 2]);
    expect(minSigned).toBeGreaterThan(0.05);
    expect(t.counts.through).toBe(0);
  });

  it("the back's side is read: Thicken up puts the back ABOVE, a locked underside below the top is then through", () => {
    const top = new Float32Array(9);
    const base = { widthIn: 2, heightIn: 2, thickness: 0.25, thickenEnabled: true, thickenMode: 'uniform', extraThickenThin: 0,
      extraThickenThinFalloff: 0.05, thickenYellowOffset: 0.05 };
    const below = new Float32Array(9).fill(-0.25), above = new Float32Array(9).fill(0.25);
    expect(buildThickenData(top, 3, 3, { ...base, thickenDir: 'down' }, { backHeights: below }).counts.through).toBe(0);
    expect(buildThickenData(top, 3, 3, { ...base, thickenDir: 'down' }, { backHeights: above }).counts.through).toBe(9);
    expect(buildThickenData(top, 3, 3, { ...base, thickenDir: 'up' }, { backHeights: above }).counts.through).toBe(0);
    expect(buildThickenData(top, 3, 3, { ...base, thickenDir: 'up' }, { backHeights: below }).counts.through).toBe(9);
    // a Flat back is always under the top (z 0), whichever the direction
    expect(buildThickenData(new Float32Array(9).fill(0.3), 3, 3, { ...base, thickenDir: 'up', backMode: 'flat' }).counts.through).toBe(0);
  });

  it('Thicken off: the bottom is the stock bottom (z 0) -- a top below it is through, red on the top-only surface', () => {
    const { heights, t } = board({ ...PLATE, textureStrength: 20, thickenEnabled: false });
    let n = 0;
    for (let k = 0; k < NX * NZ; k++) {
      const through = heights[k] < 0;
      if (through) n++;
      expect(rgb(t.data.meshColours, k)).toEqual(through ? RED : BEIGE);
    }
    expect(n).toBeGreaterThan(1000);
    expect(t.counts.through).toBe(n);
    expect(t.data.offsetPts).toBeNull(); // no back, no solid: the preview keeps its top-only mesh
    expect(t.data.botColours).toBeNull();
    expect(t.data.worstPts.every((q) => q.kind === 'through')).toBe(true);
  });

  it('Thicken off: a top AT the stock bottom is not through (a Flat Border and the fill floor sit at exactly 0 by design)', () => {
    const p = { ...DEFAULT, widthIn: W, heightIn: H, thickenEnabled: false };
    const { heights } = generateHeightmap({ ...p, nx: NX, nz: NZ, edgeMargin: 0.1, terrainFloorIn: fillFloorIn(p) }, { mask: null });
    expect(heights.filter((z) => z === 0).length).toBeGreaterThan(100); // the border, on the stock bottom
    const t = buildThickenData(heights, NX, NZ, p, {});
    expect(t.data).toBeNull();
    expect(t.counts.through).toBe(0);
  });
});

// sha256 (16 hex) of the thickness check's output, measured on main 2d8da1e2 (before through spots), 7 x 9 in at 0.1 in
const PIN = {
  'hills shell': { top: 'f481f56826d149c2', bot: 'f481f56826d149c2', worst: '4f53cda18c2baa0c', counts: { self: 0, topBot: 0, thin: 0 } },
  'hills flat back': { top: 'f481f56826d149c2', bot: 'f481f56826d149c2', worst: '4f53cda18c2baa0c', counts: { self: 0, topBot: 0, thin: 0 } },
  'hills thin 0.6': { top: 'f481f56826d149c2', bot: '63116556bdcfc634', worst: '2e23e5b83aaf5947', counts: { self: 30, topBot: 0, thin: 0 } },
  'hills up': { top: '4b7d216e3d7878d9', bot: '4b7d216e3d7878d9', worst: 'e39f29b7fe33f321', counts: { self: 0, topBot: 0, thin: 2 } },
  'plate s4 shell': { top: '1374ee63675d691a', bot: '1374ee63675d691a', worst: 'a27156d28aabde41', counts: { self: 0, topBot: 0, thin: 63 } },
  'plate s4 flat': { top: 'f481f56826d149c2', bot: 'f481f56826d149c2', worst: '4f53cda18c2baa0c', counts: { self: 0, topBot: 0, thin: 0 } },
  'plate s20 shell': { top: '168e7f3b4ebe066c', bot: '168e7f3b4ebe066c', worst: '2b99458f617709de', counts: { self: 0, topBot: 0, thin: 6 } },
  'eroded thicken off': { data: null, counts: { self: 0, topBot: 0, thin: 0 } },
};
const PIN_SETS = {
  'hills shell': {},
  'hills flat back': { backMode: 'flat' },
  'hills thin 0.6': { smoothIntensity: 0.4, thickness: 0.6 },
  'hills up': { thickenDir: 'up' },
  'plate s4 shell': { ...PLATE, textureStrength: 4 },
  'plate s4 flat': { ...PLATE, textureStrength: 4, backMode: 'flat' },
  'plate s20 shell': { ...PLATE, textureStrength: 20 },
  'eroded thicken off': { noiseType: 'eroded', thickenEnabled: false }, // its lowest point 0.0019 in: above the stock bottom
};

describe('saved boards without through spots: colours, spots and counts exactly as before', () => {
  it('every set matches the pin measured on main 2d8da1e2, through 0', () => {
    const got = {};
    for (const [name, over] of Object.entries(PIN_SETS)) {
      const { t } = board(over);
      const { through, ...counts } = t.counts;
      expect(through, name).toBe(0);
      got[name] = t.data
        ? { top: sha(t.data.meshColours), bot: sha(t.data.botColours), worst: shs(JSON.stringify(t.data.worstPts)), counts }
        : { data: null, counts };
    }
    expect(got).toEqual(PIN);
  });

  it('a board whose top already met its back (legacy fit, Flat back, Flat Border at z 0): the same red colours, now counted as through', () => {
    const p = { ...DEFAULT, widthIn: W, heightIn: H, terrainFit: 'legacy', backMode: 'flat' };
    const { heights } = generateHeightmap({ ...p, nx: NX, nz: NZ, edgeMargin: 0.1, terrainFloorIn: fillFloorIn(p) }, { mask: null });
    const t = buildThickenData(heights, NX, NZ, p, {});
    // main 2d8da1e2: top = bot = '4a5858c336e8bbed', counts { self 0, topBot 324, thin 558 }
    expect(sha(t.data.meshColours)).toBe('4a5858c336e8bbed');
    expect(sha(t.data.botColours)).toBe('4a5858c336e8bbed');
    expect(t.counts).toEqual({ self: 0, topBot: 0, thin: 558, through: 324 });
  });
});

// ── the badge ─────────────────────────────────────────────────────────────────────────────────────────────────────
class Vector3 { constructor(x, y, z) { Object.assign(this, { x, y, z }); } project() { this.x /= 10; this.y /= 10; this.z = 0; return this; } }
const camera = {}, canvas = { clientWidth: 390, clientHeight: 400 };
const thin = (n) => Array.from({ length: n }, (_, i) => ({ x: i * 0.3, y: 0, z: 0, actual: 0.05 + i * 0.001 }));
const thru = (n) => Array.from({ length: n }, (_, i) => ({ x: -i * 0.3, y: 1, z: -0.2, actual: 0.28 - i * 0.01, kind: 'through' }));

describe('the corner badge names the through spots first', () => {
  let parent, overlay;
  beforeEach(() => {
    window.THREE = { Vector3 };
    parent = document.createElement('div');
    document.body.appendChild(parent);
    overlay = new LeaderLineOverlay(parent);
  });
  afterEach(() => { overlay.close(); parent.remove(); delete window.THREE; });
  const countBtn = () => parent.querySelector('.thin-spot-count');
  const tag = () => parent.querySelector('svg text')?.textContent;

  it('the wording is declared: through + thin, through only, thin only (today\'s text exactly)', () => {
    expect(spotBadgeText([...thru(3), ...thin(12)])).toBe('3 through · 12 thin');
    expect(spotBadgeText(thru(3))).toBe('3 through spots');
    expect(spotBadgeText(thru(1))).toBe('1 through spot');
    expect(spotBadgeText([...thru(1), ...thin(1)])).toBe('1 through · 1 thin');
    expect(spotBadgeText(thin(12))).toBe('12 thin spots');
    expect(spotBadgeText(thin(1))).toBe('1 thin spot');
    for (const n of [0, 1, 7, 20]) expect(spotBadgeText(thin(n))).toBe(thinBadgeText(n));
    expect(THIN_SPOT_BADGE.text.both).toBe('{t} through · {n} thin');
    expect(thinSpotLabel(thru(1)[0])).toBe('through 0.280"');
    expect(thinSpotLabel(thin(1)[0])).toBe('thin 0.050"');
  });

  it("on Fred's plate (Carved, strength 20) the badge reads both, opens on the deepest through spot, then steps into the thin ones", () => {
    const pts = board(PLATE_FLAT_20).t.data.worstPts;
    const t = pts.filter((q) => q.kind === 'through').length, n = pts.length - t;
    overlay.setData(pts, true);
    overlay.update(camera, canvas);
    expect(countBtn().textContent).toBe(`${t} through · ${n} thin`);
    expect(t).toBeGreaterThan(1);
    countBtn().click();
    // the stepper names the CURRENT spot's kind and counts within it (advisor review 2026-11-30)
    expect(countBtn().textContent).toBe(`1 / ${t} through`);
    expect(tag()).toBe(`through ${pts[0].actual.toFixed(3)}"`);
    const rect = parent.querySelector('svg rect');
    expect(Number(rect.getAttribute('width'))).toBeGreaterThanOrEqual(tag().length * 6); // the longer tag stays in its box
    expect(Number(rect.getAttribute('x')) + Number(rect.getAttribute('width'))).toBeLessThanOrEqual(canvas.clientWidth);
    overlay.step(t - 1); // the last through spot
    expect(countBtn().textContent).toBe(`${t} / ${t} through`);
    overlay.step(1); // into the thin ones: their own count
    expect(countBtn().textContent).toBe(`1 / ${n} thin`);
    expect(tag()).toMatch(/^thin /);
    overlay.step(n - 1);
    expect(countBtn().textContent).toBe(`${n} / ${n} thin`);
    overlay.step(1); // wraps back to the first through spot
    expect(countBtn().textContent).toBe(`1 / ${t} through`);
  });

  it('stepperText: within the current kind; a thin-only list reads today\'s text over the whole list', () => {
    const list = [...thru(11), ...thin(20)];
    expect(stepperText(list, 0)).toBe('1 / 11 through');
    expect(stepperText(list, 10)).toBe('11 / 11 through');
    expect(stepperText(list, 11)).toBe('1 / 20 thin');
    expect(stepperText(list, 30)).toBe('20 / 20 thin');
    expect(stepperText(thru(3), 2)).toBe('3 / 3 through');
    for (const [i, n] of [[0, 3], [2, 3], [0, 1], [19, 20]]) {
      expect(stepperText(thin(n), i)).toBe(THIN_SPOT_BADGE.text.stepping.replace('{i}', i + 1).replace('{n}', n));
    }
  });

  it('a thin-only board keeps today\'s badge, stepping text and tag box', () => {
    overlay.setData(thin(3), true);
    overlay.update(camera, canvas);
    expect(countBtn().textContent).toBe('3 thin spots');
    countBtn().click();
    expect(countBtn().textContent).toBe('1 / 3 thin');
    expect(parent.querySelector('svg rect').getAttribute('width')).toBe('76');
  });
});

