/**
 * Fred 2026-12-28 (Main app, Thicken > Back): a third Back, RIM -- "shell the flat back as one piece ... a bit like frame
 * bars but one piece". The middle is the shell (the back follows the top at the thickness, always DOWN); a band
 * P.rimWidthIn wide (default 3/4 in, Fred's pick) inside the FRAME OUTLINE (the trim's own loop, core/flatten-band-outline.js
 * frameOutlineOf; the board rectangle without a frame) drops solid to the flat bottom: z 0, or -flatBaseDropIn (Base below 0
 * applies to Rim). At any width (Fred: "any width should be able to follow the shape").
 * Saved boards: Shell and Flat backs are pinned by hash (unchanged bit for bit); rimWidthIn is read only on Rim.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/history.js', async (orig) => ({ ...(await orig()), scheduleUndoSnapshot: vi.fn() }));
import { P, DEFAULT, updateP, SLIDER_PAIRS } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { buildThickenData, fillFloorIn } from '../bspline-frame-builder/b-spline-gen/html/core/engine/build-thicken-data.js';
import * as FBO from '../bspline-frame-builder/b-spline-gen/html/core/flatten-band-outline.js'; // a namespace: the file loads on the code before Rim too
const frameOutlineOf = (p) => FBO.frameOutlineOf(p);
import { outlineField } from '../bspline-frame-builder/b-spline-gen/html/core/flatten-band.js';
import { HEIGHTS_INERT_KEYS } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameSolidSpec } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { buildStlSolid, writeBinaryStl, parseBinaryStl } from '../bspline-frame-builder/b-spline-gen/html/core/stl-writer.js';
import { syncBackFlatUI, BACK_FLAT_ROWS } from '../bspline-frame-builder/b-spline-gen/html/main/back-flat-ui.js';
import { initLayerStack, _resetLayerStackForTests } from '../bspline-frame-builder/b-spline-gen/html/main/layer-stack.js';

const BASE = {
  ...DEFAULT, widthIn: 7, heightIn: 9, carveZ: 0.9, seed: 41118, scale: 3.7, noiseType: 'simplex', symmetry: 'x',
  edgeMargin: 0, terrainFit: 'fill', thickenEnabled: true, thickness: 0.125, thickenDir: 'down', backMode: 'shell', frame: null,
};
const NX = 141, NZ = 181, W = 7, H = 9, DX = W / (NX - 1), DY = H / (NZ - 1);
const gx = (k) => -W / 2 + (k % NX) * DX, gy = (k) => -H / 2 + Math.floor(k / NX) * DY;
/** A board the way core/engine/rebuild.js builds it: the terrain (with its fill floor), then the back (Rim: the outline). */
function board(o = {}) {
  const p = { ...BASE, ...o };
  const { heights } = generateHeightmap({ ...p, nx: NX, nz: NZ, terrainFloorIn: fillFloorIn(p) });
  const t = buildThickenData(heights, NX, NZ, p, { rimOutline: p.backMode === 'rim' ? frameOutlineOf(p) : null });
  return { p, heights, back: t.data.offsetPts, counts: t.counts };
}
const fnv = (f32) => { const u = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength); let h = 2166136261; for (const b of u) { h ^= b; h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
/** grid order broken along a row or a column = the back folds over itself (core/engine/build-thicken-data.js's own rule) */
const folds = (b) => { let n = 0; for (let k = 0; k < NX * NZ; k++) { const i = k % NX, j = (k / NX) | 0; if ((i < NX - 1 && b[k * 3] > b[(k + 1) * 3]) || (j < NZ - 1 && b[k * 3 + 1] > b[(k + NX) * 3 + 1])) n++; } return n; };
/** how far in from the outline each grid point is (negative = outside), the editor frame (y down) */
const insideOf = (outline) => { const f = outlineField(outline); return (k) => -f.at(gx(k) + W / 2, H / 2 - gy(k)); };

describe('saved boards: the Shell and Flat backs are unchanged, bit for bit', () => {
  // MEASURED on origin/main 4d43be4c (before Rim) with the same board: the pins are the backs every saved board builds
  it('Shell back hash pinned', () => { expect(fnv(board({ backMode: 'shell' }).back)).toBe(SHELL_PIN); });
  it('Shell absent back mode = the same pin', () => { expect(fnv(board({ backMode: undefined }).back)).toBe(SHELL_PIN); });
  it('Shell with a rimWidthIn set = the same pin (the width is read only on Rim)', () => { expect(fnv(board({ rimWidthIn: 2 }).back)).toBe(SHELL_PIN); });
  it('Flat back hash pinned (and Base below 0 0.25)', () => {
    expect(fnv(board({ backMode: 'flat' }).back)).toBe(FLAT_PIN);
    expect(fnv(board({ backMode: 'flat', flatBaseDropIn: 0.25 }).back)).toBe(FLAT_DROP_PIN);
  });
  it('Shell thicken up (the direction still acts on Shell) pinned', () => { expect(fnv(board({ thickenDir: 'up' }).back)).toBe(SHELL_UP_PIN); });
});
const SHELL_PIN = 'be831a3', FLAT_PIN = '581fca35', FLAT_DROP_PIN = 'e5392e4b', SHELL_UP_PIN = '819c5f8a';

describe('Rim geometry (no frame: the board rectangle)', () => {
  const shell = board({ backMode: 'shell' }).back;
  it("the band within 3/4 in of the edge sits at z 0 at its own grid point; deep inside, the back IS the shell (z never below the rim's 0)", () => {
    const { back } = board({ backMode: 'rim' });
    let rim = 0, mid = 0;
    for (let k = 0; k < NX * NZ; k++) {
      const d = Math.min(gx(k) + W / 2, W / 2 - gx(k), gy(k) + H / 2, H / 2 - gy(k));
      if (d <= 0.75 - 1e-6) {
        rim++;
        expect(back[k * 3 + 2]).toBe(0);
        expect(back[k * 3]).toBeCloseTo(gx(k), 5); expect(back[k * 3 + 1]).toBeCloseTo(gy(k), 5);
      } else if (d > 1.5) {
        mid++;
        for (let c = 0; c < 2; c++) expect(back[k * 3 + c]).toBe(shell[k * 3 + c]);
        expect(back[k * 3 + 2]).toBe(Math.max(shell[k * 3 + 2], 0)); // the hollow flattened at the rim's bottom (Fred 2026-12-28)
      }
    }
    expect(rim).toBeGreaterThan(4000); expect(mid).toBeGreaterThan(8000);
  });
  it('the default width is 3/4 in (absent rimWidthIn reads it)', () => {
    expect(DEFAULT.rimWidthIn).toBe(0.75);
    expect(fnv(board({ backMode: 'rim', rimWidthIn: undefined }).back)).toBe(fnv(board({ backMode: 'rim', rimWidthIn: 0.75 }).back));
  });
  it('Base below 0 drops the rim: z = -flatBaseDropIn; the middle stays the shell', () => {
    const { back } = board({ backMode: 'rim', flatBaseDropIn: 0.25 });
    expect(back[2]).toBe(Math.fround(-0.25));
    const mid = (NZ >> 1) * NX + (NX >> 1);
    expect(back[mid * 3 + 2]).toBe(shell[mid * 3 + 2]);
  });
  it('the Thicken direction is not read: up builds the same rim back as down (the fill floor stays the down one)', () => {
    expect(fillFloorIn({ ...BASE, backMode: 'rim', thickenDir: 'up' })).toBe(0.125);
    expect(fnv(board({ backMode: 'rim', thickenDir: 'up' }).back)).toBe(fnv(board({ backMode: 'rim' }).back));
  });
  for (const w of [0.25, 0.5, 0.75, 1, 2]) {
    it(`width ${w}: never folds (the rim's inner wall stays outside the shell), no self-intersection counted`, () => {
      const { back, counts } = board({ backMode: 'rim', rimWidthIn: w });
      expect(folds(back)).toBe(0);
      expect(counts.self).toBe(0);
    });
  }
});

// Fred 2026-12-28 ("flatten it"): the hollow inside the rim never goes below the rim's flat bottom, so the piece rests on
// its rim only. MEASURED live (Fusion, thicken-rim-back cf0dc24f) on this board -- the RA case's own Send payload params
// (7 x 9, template_1 + inset window, seed 21075, the rest default): the back's lowest z was -0.0165 in, in the hollow.
const RA = {
  ...DEFAULT, seed: 21075, backMode: 'rim',
  frame: { recordVersion: 1, templateId: 'template_1', params: {}, seeds: {}, genSeed: null, frameBottomZ: -1, panelLip: 0,
    appearance: '3D Ash - Unfinished', insetWindow: { enabled: true, cx: 0, cy: 0.6, w: 2, h: 2.4 }, joinedMiters: [], bars: false },
};
function raBoard(o = {}) {
  const p = { ...RA, ...o };
  const { heights } = generateHeightmap({ ...p, nx: NX, nz: NZ, terrainFloorIn: fillFloorIn(p) });
  return buildThickenData(heights, NX, NZ, p, { rimOutline: p.backMode === 'rim' ? frameOutlineOf(p) : null }).data.offsetPts;
}
const lowestZ = (b) => { let m = Infinity; for (let k = 0; k < NX * NZ; k++) m = Math.min(m, b[k * 3 + 2]); return m; };
describe("Rim: the hollow never goes below the rim's flat bottom (the RA board from the live check)", () => {
  const shell = raBoard({ backMode: 'shell' });
  it('the board does dip: its Shell back goes below z 0 in the middle (else this proves nothing)', () => {
    expect(lowestZ(shell)).toBeLessThan(-0.01);
  });
  for (const drop of [0, 0.25]) {
    it(`Base below 0 = ${drop}: the lowest back point is the rim bottom (${-drop}); every other point is the shell's z, or the rim bottom where the shell dipped under it`, () => {
      const back = raBoard({ flatBaseDropIn: drop });
      const bottom = Math.fround(drop ? -drop : 0);
      expect(lowestZ(back)).toBe(bottom);
      let clamped = 0, kept = 0;
      for (let k = 0; k < NX * NZ; k++) {
        const z = back[k * 3 + 2], s = shell[k * 3 + 2];
        if (z === bottom) { if (s < bottom) clamped++; continue; } // the rim band, or the flattened dip
        expect(z).toBe(s); kept++;
      }
      expect(kept).toBeGreaterThan(8000);
      if (drop === 0) expect(clamped).toBeGreaterThan(0); // the dip is there to flatten at z 0; under a 0.25 drop it is above the rim bottom
    });
  }
  it('the Shell and Flat backs of the same board are unchanged, bit for bit (pins measured on cf0dc24f)', () => {
    expect([fnv(shell), fnv(raBoard({ backMode: 'flat' })), fnv(raBoard({ backMode: 'flat', flatBaseDropIn: 0.25 }))])
      .toEqual([RA_SHELL_PIN, RA_FLAT_PIN, RA_FLAT_DROP_PIN]);
  });
});
const RA_SHELL_PIN = '632b5c89', RA_FLAT_PIN = '581fca35', RA_FLAT_DROP_PIN = 'e5392e4b'; // Flat ignores the terrain: the same as the BASE board's

describe('Rim follows the FRAME OUTLINE at any width (Template 10 - Arched Hourglass: waist notches + an arch)', () => {
  const frame = { templateId: 'template_10' };
  for (const w of [0.25, 0.5, 0.75, 1, 2]) {
    it(`width ${w}: a grid point is rim exactly when it is within ${w} in inside the outline, or outside it`, () => {
      const inside = insideOf(frameOutlineOf({ ...BASE, frame }));
      const { back } = board({ backMode: 'rim', rimWidthIn: w, frame });
      const shell = board({ backMode: 'shell', frame }).back;
      let rectWouldMiss = 0;
      for (let k = 0; k < NX * NZ; k++) {
        const d = inside(k);
        if (Math.abs(d - w) < 1e-4) continue; // on the band's inner edge itself: either side
        const isRim = back[k * 3 + 2] === 0 && Math.abs(back[k * 3] - gx(k)) < 1e-5 && Math.abs(back[k * 3 + 1] - gy(k)) < 1e-5;
        if (d < w) { expect(isRim, `k ${k} d ${d}`).toBe(true); } else expect(back[k * 3 + 2]).toBe(Math.max(shell[k * 3 + 2], 0)); // the shell's z, never below the rim's bottom
        const rect = Math.min(gx(k) + W / 2, W / 2 - gx(k), gy(k) + H / 2, H / 2 - gy(k));
        if (d < w && rect > w + 0.05) rectWouldMiss++;
      }
      expect(rectWouldMiss).toBeGreaterThan(100); // the notches / the arch: a rim of the board rectangle would not reach them
      expect(folds(back)).toBe(0);
    });
  }
});

describe('the STL download: a Rim board is ONE closed solid (watertight, outward), trimmed to the frame or not', () => {
  /** every edge shared by exactly two triangles in opposite directions (points matched by their float32 bits) */
  const unpaired = (stl) => {
    const ids = new Map(), id = (t, c) => { const o = t * 9 + c * 3, key = `${stl.triangles[o]},${stl.triangles[o + 1]},${stl.triangles[o + 2]}`; if (!ids.has(key)) ids.set(key, ids.size); return ids.get(key); };
    const dir = new Map();
    for (let t = 0; t < stl.count; t++) { const v = [id(t, 0), id(t, 1), id(t, 2)]; for (let e = 0; e < 3; e++) { const k = `${v[e]}>${v[(e + 1) % 3]}`; dir.set(k, (dir.get(k) || 0) + 1); } }
    let n = 0; for (const [k, c] of dir) { const [a, b] = k.split('>'); if (c !== 1 || dir.get(`${b}>${a}`) !== 1) n++; }
    return n;
  };
  for (const [name, frame] of [['no frame', null], ['Template 10 (notches + arch)', { templateId: 'template_10' }]]) {
    it(`${name}: watertight, outward, and its underside has the rim's flat bottom at z 0`, () => {
      const { heights, back } = board({ backMode: 'rim', frame });
      const spec = frame ? frameSolidSpec(FRAME_DEFS, normalizeFrameRecord(frame), { widthIn: W, heightIn: H }) : null;
      const solid = buildStlSolid({ heights, nx: NX, nz: NZ, widthIn: W, heightIn: H, offsetPts: back, frameSpec: spec });
      const stl = parseBinaryStl(writeBinaryStl(solid, { units: 'in' }));
      expect(unpaired(stl)).toBe(0);
      expect(solid.volume).toBeGreaterThan(0);
      let floor = 0; // down-facing triangles lying on z 0: the rim's bottom
      for (let t = 0; t < stl.count; t++) { const o = t * 9; if (stl.triangles[o + 2] === 0 && stl.triangles[o + 5] === 0 && stl.triangles[o + 8] === 0) floor++; }
      expect(floor).toBeGreaterThan(2000);
    });
  }
});

describe('the panel: Back select + Rim width (a `shows` row), Base below 0 shown for Rim too', () => {
  const PALETTE = 'bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html';
  const html = readFileSync(PALETTE, 'utf8');
  const body = html.slice(html.indexOf('<body'), html.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '').replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
  const keep = {};
  beforeEach(() => { for (const k of ['backMode', 'thickenEnabled', 'thickness']) keep[k] = P[k]; document.body.innerHTML = body; });
  afterEach(() => { Object.assign(P, keep); _resetLayerStackForTests(); document.body.innerHTML = ''; });
  const row = (r) => document.querySelector(`[data-back-flat-row="${r}"]`);
  it('the Back select offers Shell, Flat, Rim', () => {
    expect([...document.getElementById('backMode').options].map((o) => [o.value, o.textContent])).toEqual([['shell', 'Shell'], ['flat', 'Flat'], ['rim', 'Rim']]);
    try { updateP('backMode', 'rim'); expect(P.backMode).toBe('rim'); } finally { P.backMode = keep.backMode; }
  });
  it('Rim width: a slider + number pair after the Back select, declared in BACK_FLAT_ROWS, shown only while Back is Rim', () => {
    expect(BACK_FLAT_ROWS.filter((r) => r.row === 'rimWidth' && r.shows)).toHaveLength(1);
    const num = document.getElementById('rimWidthIn'), slider = document.getElementById('rimWidthInSlider');
    expect(row('rimWidth').contains(num) && row('rimWidth').contains(slider)).toBe(true);
    expect(num.hasAttribute('min') || num.hasAttribute('max')).toBe(false); // typed freely: no clamp
    expect(SLIDER_PAIRS.rimWidthIn).toBe('rimWidthInSlider');
    expect(document.getElementById('backMode').compareDocumentPosition(row('rimWidth')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const [mode, rim, drop] of [['shell', true, true], ['flat', true, false], ['rim', false, false]]) {
      P.backMode = mode; syncBackFlatUI(document);
      expect([row('rimWidth').hidden, row('flatBaseDrop').hidden], mode).toEqual([rim, drop]);
    }
  });
  it('on Rim, Sculpt bottom and the Offset stay live (not greyed): the middle is the shell', () => {
    Object.assign(P, { backMode: 'rim', terrainFit: 'legacy' });
    syncBackFlatUI(document);
    for (const r of ['sculptBottom', 'thickenOffset']) for (const n of document.querySelectorAll(`[data-back-flat-row="${r}"]`)) expect(n.classList.contains('shape-flat-greyed'), r).toBe(false);
  });
  it("the Thicken line reads 'rim back'", () => {
    initLayerStack({ onChange: () => {} });
    Object.assign(P, { thickenEnabled: true, backMode: 'rim' }); syncBackFlatUI(document);
    expect(document.getElementById('layerStackThickenState').textContent).toBe('rim back');
  });
});

describe('the record', () => {
  it("MIGRATIONS 'rim-width-default': declared once, writes nothing", () => {
    expect(MIGRATIONS.filter((m) => m.id === 'rim-width-default')).toHaveLength(1);
    const p = { noiseType: 'simplex' };
    runMigrations(p);
    expect('rimWidthIn' in p).toBe(false);
  });
  it('rimWidthIn is no heights input (the back only)', () => { expect(HEIGHTS_INERT_KEYS.has('rimWidthIn')).toBe(true); });
});

describe('Rim + back features (batch-1228c: placement onBack carved into a Rim back)', () => {
  // a back feature's delta (core/engine/rebuild.js backStampDelta: board coordinates, carved < 0) on the Rim's back points:
  // INTO the wood is up (+z), as on Flat -- Rim is always the down shell, whatever the Thicken direction (the test above)
  const withDelta = (o, backDelta) => {
    const p = { ...BASE, ...o };
    const { heights } = generateHeightmap({ ...p, nx: NX, nz: NZ, terrainFloorIn: fillFloorIn(p) });
    return buildThickenData(heights, NX, NZ, p, { rimOutline: frameOutlineOf(p), backDelta }).data.offsetPts;
  };
  const delta = new Float32Array(NX * NZ);
  const rimK = (NZ >> 1) * NX + 3, midK = (NZ >> 1) * NX + (NX >> 1); // a point on the rim band (3 cells in), one in the hollow
  delta[rimK] = -0.05; delta[midK] = -0.05;
  for (const thickenDir of ['down', 'up']) {
    it(`Thicken ${thickenDir}: a carved back feature cuts up into the rim band and the hollow by its depth; elsewhere the Rim back is untouched`, () => {
      const plain = board({ backMode: 'rim', thickenDir }).back, cut = withDelta({ backMode: 'rim', thickenDir }, delta);
      expect(cut[rimK * 3 + 2] - plain[rimK * 3 + 2]).toBeCloseTo(0.05, 6);
      expect(cut[midK * 3 + 2] - plain[midK * 3 + 2]).toBeCloseTo(0.05, 6);
      let moved = 0; for (let k = 0; k < NX * NZ; k++) if (k !== rimK && k !== midK && cut[k * 3 + 2] !== plain[k * 3 + 2]) moved++;
      expect(moved).toBe(0);
    });
  }
});
