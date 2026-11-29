/**
 * Fred 2026-11-30 ("Can we allow filters to carve too with a toggle?"; he engraves a 0.25 in plate): TERRAIN TEXTURE >
 * Relief, Raised | Carved (P.textureRelief). On a 'Flat (no hills)' board (P.shapeFlat) Carved cuts the texture's grain DOWN
 * from the surface height -- H = surfaceHeightIn - max(0, g) * carveZ -- where Raised (today) adds it. The Flatten band's flat
 * follows the same sign; a hills board ignores the setting. Absent on every saved board = 'raised' = the heights bit for bit
 * as main 7a7cc9c8 (MIGRATIONS 'texture-relief-raised' is a declared no-op). The control greys while Flat (no hills) is off
 * (main/terrain-shape-flat.js SHAPE_FLAT_ROWS).
 * And (Fred 2026-11-30, "allow texture strength up to 4x too"): Texture Strength's slider travels 0..4; <= 1 is unchanged.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import FRAME_DEFS from '../bspline-frame-builder/b-spline-gen/html/data/frame-defs.js';
import { generateHeightmap } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { P, DEFAULT, updateP, saveLastSession, loadLastSession } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { setSectionReadOnly, bind, syncPair } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';
import { JOB_STEP_KINDS } from '../bspline-frame-builder/b-spline-gen/html/core/job-timeline.js';
import { bandWeightGrid } from '../bspline-frame-builder/b-spline-gen/html/core/flatten-band.js';
import { normalizeFrameRecord } from '../bspline-frame-builder/b-spline-gen/html/core/frame-record.js';
import { frameCutProfile } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-frame-profile.js';
import { MIGRATIONS, runMigrations } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { heightsInputDigest } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';

const PALETTE = 'bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html';
const HTML = readFileSync(PALETTE, 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const sha = (a) => createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 16);
const FLAT_UI = '../bspline-frame-builder/b-spline-gen/html/main/terrain-shape-flat.js';
const flatUi = () => import(/* @vite-ignore */ FLAT_UI);
const range = (h) => { let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; } return { lo, hi }; };

const W = 7, H = 9;
const HOURGLASS = frameCutProfile(FRAME_DEFS, normalizeFrameRecord({ templateId: 'template_1' }), { widthIn: W, heightIn: H }).primitives;
const GRID = { widthIn: W, heightIn: H, nx: 57, nz: 73, edgeMargin: 0 };
const PLATE = { carveZ: 0.25, shapeFlat: true, surfaceHeightIn: 0.25, textureStrength: 1 }; // Fred's 0.25 in plate
const BAND = (applies) => ({ bandEnabled: true, bandAppliesTo: applies, bandWidthIn: 0.5, bandInnerFeatherIn: 1, bandOuterFeatherIn: 0.25,
  bandHeightIn: 0.1, bandOutline: HOURGLASS });
// flat boards (the setting acts) and hills boards (it does not); every one a real parameter set
const FLAT_SETS = {
  'plate 0.25': { ...DEFAULT, ...GRID, ...PLATE },
  'eroded, radial, faded, smoothed, strength 0.6': { ...DEFAULT, ...GRID, noiseType: 'eroded', symmetry: 'radial', symOffsetX: 0.05,
    edgeMargin: 0.15, smoothIntensity: 0.6, smoothRadius: 0.8, detailDensity: 0.7, carveZ: 1.5, shapeFlat: true, surfaceHeightIn: 0.9,
    textureStrength: 0.6 },
  'plate + band (shape)': { ...DEFAULT, ...GRID, ...PLATE, ...BAND('shape') },
  'plate + band (both)': { ...DEFAULT, ...GRID, ...PLATE, ...BAND('both') },
  'plate + band (texture)': { ...DEFAULT, ...GRID, ...PLATE, ...BAND('texture') },
};
const HILLS_SETS = {
  'hills defaults': { ...DEFAULT, ...GRID },
  'hills legacy, smoothed': { ...DEFAULT, ...GRID, terrainFit: 'legacy', smoothIntensity: 0.6, smoothRadius: 0.8, carveZ: 1.5 },
  'hills + band (shape)': { ...DEFAULT, ...GRID, ...BAND('shape') },
  'hills defaults, strength 0.5': { ...DEFAULT, ...GRID, textureStrength: 0.5 }, // <= 1: unchanged by the 0..4 travel
};
const gen = (p, o = {}) => generateHeightmap({ ...p, ...o }).heights;
const absent = (p) => { const q = { ...p }; delete q.textureRelief; return q; };

// sha256 (16 hex) of generateHeightmap(set).heights with NO textureRelief key, measured on main 7a7cc9c8 (before the setting)
const PIN = {
  'plate 0.25': '4f6572fa581b003d',
  'eroded, radial, faded, smoothed, strength 0.6': '23f878f178f09ade',
  'plate + band (shape)': '0943ec2a8a5b5db7',
  'plate + band (both)': '9a9e1000ac85219a',
  'plate + band (texture)': 'ea74007cc52ae497',
  'hills defaults': '6015fcd25b3aae28',
  'hills legacy, smoothed': 'f39132022c928f3e',
  'hills + band (shape)': '4125325cb3daa4d3',
  'hills defaults, strength 0.5': '2b4c897f4161661d',
};

describe('saved boards: absent textureRelief = Raised = the heights before the setting', () => {
  it('every set, the key absent and Raised, matches the pin measured on main 7a7cc9c8', () => {
    const got = {}, raised = {};
    for (const [name, p] of Object.entries({ ...FLAT_SETS, ...HILLS_SETS })) {
      got[name] = sha(gen(absent(p)));
      raised[name] = sha(gen(absent(p), { textureRelief: 'raised' }));
    }
    if (process.env.PRINT_PINS) console.log('PIN=' + JSON.stringify(got, null, 2));
    expect(got).toEqual(PIN);
    expect(raised).toEqual(PIN);
  });
  it("a hills board is identical with either value (the setting acts on Flat (no hills) only)", () => {
    for (const [name, p] of Object.entries(HILLS_SETS)) expect(sha(gen(p, { textureRelief: 'carved' })), name).toBe(PIN[name]);
  });
  it("declared: DEFAULT 'raised', a string param, a heights input; MIGRATIONS 'texture-relief-raised' once, writing nothing", () => {
    expect(DEFAULT.textureRelief).toBe('raised');
    const keep = P.textureRelief;
    try {
      updateP('textureRelief', 'carved'); expect(P.textureRelief).toBe('carved');
      const d1 = heightsInputDigest(57, 73);
      updateP('textureRelief', 'raised'); expect(P.textureRelief).toBe('raised');
      expect(heightsInputDigest(57, 73)).not.toBe(d1);
    } finally { P.textureRelief = keep; }
    expect(MIGRATIONS.filter((m) => m.id === 'texture-relief-raised')).toHaveLength(1);
    const p = { noiseType: 'simplex' };
    runMigrations(p);
    expect('textureRelief' in p).toBe(false);
  });
});

describe('Carved on a flat board: the same grain, cut down from the surface height', () => {
  for (const [name, p] of Object.entries(FLAT_SETS)) {
    it(`${name}: Raised - base === base - Carved at every point (base = the surface, or the band's flat where it reaches)`, () => {
      const r = gen(p, { textureRelief: 'raised' }), c = gen(p, { textureRelief: 'carved' });
      const s = p.surfaceHeightIn, b = p.bandHeightIn;
      // the band's Shape weight per point (the app's own grid); 0 off the band and with Applies to Texture
      const w = p.bandEnabled && p.bandAppliesTo !== 'texture' ? bandWeightGrid(p, p.nx, p.nz) : null;
      let worst = 0, cut = 0;
      for (let k = 0; k < r.length; k++) {
        const base = w ? s + (b - s) * w[k] : s;
        worst = Math.max(worst, Math.abs((r[k] - base) - (base - c[k])));
        if (base - c[k] > 1e-4) cut++;
      }
      expect(worst).toBeLessThan(2e-6); // float32 heights
      expect(cut).toBeGreaterThan(r.length / 4); // the grain really cuts
    });
  }
  it('plate 0.25: the highest point is the surface height (never above it), the lowest within LOW * carveZ under it', () => {
    const c = range(gen({ ...FLAT_SETS['plate 0.25'], edgeMargin: 0.1 }, { textureRelief: 'carved' })); // its border = the surface
    expect(c.hi).toBe(Math.fround(0.25));
    expect(c.lo).toBeLessThan(0.25 - 0.01);
    expect(c.lo).toBeGreaterThanOrEqual(0.25 - 0.22 * 0.25 - 1e-6);
    const noBorder = range(gen(FLAT_SETS['plate 0.25'], { textureRelief: 'carved' }));
    expect(noBorder.hi).toBeLessThanOrEqual(Math.fround(0.25));
    const raised = range(gen(FLAT_SETS['plate 0.25'], { textureRelief: 'raised' }));
    expect(raised.lo).toBeGreaterThanOrEqual(Math.fround(0.25));
    expect(raised.hi).toBeGreaterThan(0.26);
  });
  it('the Flatten band (Shape) on a carved plate: its flat is the band height minus the grain', () => {
    const p = FLAT_SETS['plate + band (shape)'];
    const w = bandWeightGrid(p, p.nx, p.nz), r = gen(p, { textureRelief: 'raised' }), c = gen(p, { textureRelief: 'carved' });
    let n = 0, below = 0;
    for (let k = 0; k < r.length; k++) if (w[k] >= 1) { n++; expect(c[k]).toBeLessThanOrEqual(Math.fround(0.1) + 1e-7); if (c[k] < 0.1 - 1e-4) below++; }
    expect(n).toBeGreaterThan(20);
    expect(below).toBeGreaterThan(n / 4);
  });
});

describe('Texture Strength up to 4 (Fred 2026-11-30)', () => {
  it('the slider travels 0..4, step 0.01, default 1', () => {
    document.body.innerHTML = BODY;
    expect($('textureStrengthSlider').min).toBe('0');
    expect($('textureStrengthSlider').max).toBe('4');
    expect($('textureStrengthSlider').step).toBe('0.01');
    expect($('textureStrengthSlider').value).toBe('1');
    expect(DEFAULT.textureStrength).toBe(1);
  });
  it('a slid 2.5 and a typed 3.75 reach P.textureStrength and survive a save -> load', () => {
    document.body.innerHTML = BODY;
    const keep = P.textureStrength;
    try {
      syncPair('textureStrength', 'textureStrengthSlider');
      bind('textureStrength', 'number', (v) => updateP('textureStrength', v));
      const sld = $('textureStrengthSlider');
      sld.value = '2.5'; sld.dispatchEvent(new Event('input')); sld.dispatchEvent(new Event('change'));
      expect(P.textureStrength).toBe(2.5);
      const num = $('textureStrength');
      num.value = '3.75'; num.dispatchEvent(new Event('input')); num.dispatchEvent(new Event('change'));
      expect(P.textureStrength).toBe(3.75);
      updateP('textureStrength', 2.5);
      saveLastSession();
      P.textureStrength = 1;
      expect(loadLastSession()).toBe(true);
      expect(P.textureStrength).toBe(2.5);
    } finally { P.textureStrength = keep; }
  });
  for (const relief of ['raised', 'carved']) {
    it(`flat plate (${relief}): the grain at strength 2 is 2x the grain at 1, point for point`, () => {
      const p = FLAT_SETS['plate 0.25'], s = p.surfaceHeightIn;
      const g1 = gen(p, { textureRelief: relief, textureStrength: 1 }), g2 = gen(p, { textureRelief: relief, textureStrength: 2 });
      let worst = 0;
      for (let k = 0; k < g1.length; k++) worst = Math.max(worst, Math.abs((g2[k] - s) - 2 * (g1[k] - s)));
      expect(worst).toBeLessThan(2e-6);
      expect(sha(g2)).not.toBe(sha(g1));
    });
  }
});

// ── the control ───────────────────────────────────────────────────────────────────────────────────────────────────
describe('TERRAIN TEXTURE > Relief: Raised | Carved', () => {
  beforeEach(() => { document.body.innerHTML = BODY; });
  const saved = { ...P };
  afterEach(() => { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved); document.body.innerHTML = ''; });
  const buttons = () => [...document.querySelectorAll('#textureReliefGroup > button')];

  it('sits in the TERRAIN TEXTURE panel: the shared Raised / Carved toggle (.relief-toggle), one button per value', () => {
    const g = $('textureReliefGroup');
    expect(g).toBeTruthy();
    expect(g.closest('.panel').classList.contains('panel-filter')).toBe(true);
    expect(g.classList.contains('relief-toggle')).toBe(true);
    expect(buttons().map((b) => [b.dataset.value, b.textContent.trim(), b.classList.contains('relief-toggle-btn')]))
      .toEqual([['raised', 'Raised', true], ['carved', 'Carved', true]]);
  });
  it("is locked by the panel's own job-timeline step (filter), like its neighbours", () => {
    for (const [step, k] of Object.entries(JOB_STEP_KINDS)) {
      if (k.readOnly !== 'section') continue;
      document.body.innerHTML = BODY;
      setSectionReadOnly(step, true);
      const locked = buttons().every((b) => b.disabled);
      expect(locked, step).toBe(step === 'filter');
      expect($('textureStrength').disabled, step).toBe(step === 'filter');
    }
  });
  it('a tap writes the param, marks its button, records an undo step and rebuilds through applyParam', async () => {
    const { bindShapeFlat } = await flatUi();
    const applyParam = vi.fn((k, v) => updateP(k, v));
    const snapshot = vi.fn();
    P.shapeFlat = true; P.textureRelief = 'raised';
    bindShapeFlat(document, { applyParam, snapshot });
    const [raisedBtn, carvedBtn] = buttons();
    expect(raisedBtn.classList.contains('active')).toBe(true);
    carvedBtn.click();
    expect(applyParam).toHaveBeenCalledWith('textureRelief', 'carved');
    expect(P.textureRelief).toBe('carved');
    expect(snapshot).toHaveBeenCalledTimes(1);
    expect(carvedBtn.classList.contains('active')).toBe(true);
    expect(carvedBtn.getAttribute('aria-pressed')).toBe('true');
    expect(raisedBtn.classList.contains('active')).toBe(false);
    carvedBtn.click(); // the same value again: no write, no step
    expect(applyParam).toHaveBeenCalledTimes(1);
    expect(snapshot).toHaveBeenCalledTimes(1);
  });
  it('greys (shown, never disabled) with its one-line note while Flat (no hills) is off', async () => {
    const { syncShapeFlatUI } = await flatUi();
    const row = document.querySelector('[data-shape-flat-row="textureRelief"]');
    const note = document.querySelector('[data-shape-flat-note="textureRelief"]');
    expect(row.contains($('textureReliefGroup'))).toBe(true);
    for (const on of [false, true, false]) {
      P.shapeFlat = on;
      syncShapeFlatUI(document);
      expect(row.classList.contains('shape-flat-greyed'), `flat ${on}`).toBe(!on);
      expect(row.hidden).toBe(false);
      expect(buttons().some((b) => b.disabled)).toBe(false);
      expect(note.hidden, `note, flat ${on}`).toBe(on);
      if (!on) expect(note.textContent).toBe('Applies with Flat (no hills) on');
    }
  });
});
