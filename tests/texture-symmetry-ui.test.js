/**
 * TERRAIN TEXTURE > Texture Symmetry (Fred 2026-12-26, core/fold.js, main/texture-symmetry-ui.js) on the palette's own markup:
 * the dropdown binds the generic way, saves and restores with the session, and is one global undo step; 'Detail Respects
 * Symmetry' retires into it (its row only on a board saved with it off, decided at load); and a filter's declared
 * symmetry-free feature (core/noise/tweaks-ui.js entry type 'symmetryFree') is a checkbox shown only while the texture folds.
 * applySnapshot's heavy siblings are mocked exactly as tests/clip-stock-top-undo.test.js does.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/terrain.js', () => ({ resolveGrid: vi.fn(() => ({ nx: 10, nz: 10 })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', () => ({
  runMigrations: vi.fn(),
  editorRestoreSvg: vi.fn(() => ''),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { applyParam } from '../bspline-frame-builder/b-spline-gen/html/main/param-manager.js';
import { P, DEFAULT, updateP, saveLastSession, loadLastSession } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { bind } from '../bspline-frame-builder/b-spline-gen/html/core/ui-utils.js';
import { startHistoryAt, unifiedUndo, unifiedRedo, globalHistoryLog } from '../bspline-frame-builder/b-spline-gen/html/core/history.js';
import { buildRow } from '../bspline-frame-builder/b-spline-gen/html/core/noise/tweaks-ui.js';
import { TEXTURE_SYMMETRY, textureSymmetryOf, symmetryFree, unfoldedUV, foldUV } from '../bspline-frame-builder/b-spline-gen/html/core/fold.js';
import { syncTextureSymmetryUI, RESPECT_SYMMETRY_RETIREMENT } from '../bspline-frame-builder/b-spline-gen/html/main/texture-symmetry-ui.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
const $ = (id) => document.getElementById(id);
const labelBefore = (el) => el.closest('.cad-nested-input').previousElementSibling.textContent.trim();
const legacyRow = () => document.querySelector(`[data-legacy-row="${RESPECT_SYMMETRY_RETIREMENT.row}"]`);
const FREE = Object.freeze({ type: 'symmetryFree', key: 'cracksFree', label: 'Cracks ignore symmetry', default: false });

describe('Texture Symmetry: the dropdown', () => {
  const saved = { ...P };
  afterEach(() => { vi.useRealTimers(); for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved); document.body.innerHTML = ''; window.svgEditor = null; localStorage.clear(); });

  it('sits in TERRAIN TEXTURE with core/fold.js TEXTURE_SYMMETRY\'s options; the shape\'s stays in TERRAIN SHAPE; both labelled', () => {
    document.body.innerHTML = BODY;
    const sel = $('textureSymmetry');
    expect(sel.closest('.panel').classList.contains('panel-filter')).toBe(true);
    expect([...sel.options].map((o) => [o.value, o.textContent])).toEqual(TEXTURE_SYMMETRY.map((o) => [o.id, o.label]));
    expect(sel.value).toBe(DEFAULT.textureSymmetry);
    expect(DEFAULT.textureSymmetry).toBe('shape');
    expect(labelBefore(sel)).toBe('Texture Symmetry');
    expect($('symmetry').closest('.panel').classList.contains('panel-skeleton')).toBe(true);
    expect(labelBefore($('symmetry'))).toBe('Shape Symmetry');
    // locked by the same job step as the rest of TERRAIN TEXTURE
    expect(sel.closest('[data-job-lock]').dataset.jobLock).toBe('filter');
  });

  it('binds the generic way: a pick writes P (a string) and resolves; one undo step; Undo / Redo put P and the field back', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = BODY;
    window.svgEditor = null;
    Object.assign(P, { symmetry: 'x', textureSymmetry: 'shape' });
    startHistoryAt('Loaded project');
    bind('textureSymmetry', 'select', (v) => updateP('textureSymmetry', v));
    const sel = $('textureSymmetry');
    sel.value = 'none';
    sel.dispatchEvent(new Event('change'));
    vi.advanceTimersByTime(1000); // the undo coalesce window
    expect(P.textureSymmetry).toBe('none');
    expect(textureSymmetryOf(P)).toBe('none');
    expect(globalHistoryLog.length).toBe(2);
    let pending = null;
    const undo = (snap, restore) => { pending = applySnapshot(snap, null, { source: 'undo', restore }); };
    unifiedUndo(undo); await pending;
    expect(P.textureSymmetry).toBe('shape');
    expect(sel.value).toBe('shape');
    expect(textureSymmetryOf(P)).toBe('x');
    unifiedRedo(undo); await pending;
    expect(P.textureSymmetry).toBe('none');
    expect(sel.value).toBe('none');
  });

  it('saves and restores with the session; a session saved before it reads Same as shape', () => {
    Object.assign(P, { symmetry: 'radial', textureSymmetry: 'y' });
    saveLastSession();
    P.textureSymmetry = 'shape';
    expect(loadLastSession()).toBe(true);
    expect(P.textureSymmetry).toBe('y');
    const sess = JSON.parse(localStorage.getItem('splineGenLastSession'));
    delete sess.P.textureSymmetry;
    localStorage.setItem('splineGenLastSession', JSON.stringify(sess));
    P.textureSymmetry = DEFAULT.textureSymmetry;
    expect(loadLastSession()).toBe(true);
    expect(P.textureSymmetry).toBe('shape');
    expect(textureSymmetryOf(P)).toBe('radial');
  });
});

describe('Detail Respects Symmetry retires into Texture Symmetry', () => {
  const saved = { ...P };
  afterEach(() => { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved); document.body.innerHTML = ''; });

  it('its row shows only on a board loaded with it OFF; a new board does not show it', () => {
    document.body.innerHTML = BODY;
    expect(legacyRow().contains($('detailDensityRespectSymmetry'))).toBe(true);
    P.detailDensityRespectSymmetry = DEFAULT.detailDensityRespectSymmetry;
    syncTextureSymmetryUI({ boardLoaded: true });
    expect(legacyRow().hidden).toBe(true);
    P.detailDensityRespectSymmetry = false;
    syncTextureSymmetryUI({ boardLoaded: true });
    expect(legacyRow().hidden).toBe(false);
  });
  it('decided at load, never while editing: ticking it back on keeps the row', () => {
    document.body.innerHTML = BODY;
    P.detailDensityRespectSymmetry = false;
    syncTextureSymmetryUI({ boardLoaded: true });
    applyParam('detailDensityRespectSymmetry', true);
    applyParam('textureSymmetry', 'none');
    expect(legacyRow().hidden).toBe(false);
  });
});

describe('a filter\'s symmetry-free feature (tweaks entry type \'symmetryFree\')', () => {
  const saved = { ...P };
  afterEach(() => { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, saved); document.body.innerHTML = ''; });

  it('core/fold.js: free only while the texture folds and the checkbox (else its default) is on', () => {
    // the filter reads its tweak the usual way: params.tweaks?.<key> ?? <default>
    const read = (p) => symmetryFree(p, p.tweaks?.cracksFree ?? FREE.default);
    expect(read({ symmetry: 'x', tweaks: { cracksFree: true } })).toBe(true);
    expect(read({ symmetry: 'x', tweaks: {} })).toBe(false);
    expect(symmetryFree({ symmetry: 'x' }, true)).toBe(true); // a default of true
    expect(read({ symmetry: 'x', textureSymmetry: 'none', tweaks: { cracksFree: true } })).toBe(false);
    expect(read({ symmetry: 'none', textureSymmetry: 'radial', tweaks: { cracksFree: 1 } })).toBe(true); // the Filter Lab's number
  });
  it('core/fold.js unfoldedUV: the board\'s own point (noiseRefs.rawU / rawV), zoomed and panned like su / sv, never folded', () => {
    const p = { symmetry: 'x', mapZoom: 1.5, seedOffsetX: 0.1, symOffsetX: 0.05 };
    const o = unfoldedUV(p, { rawU: 0.1, rawV: 0.7 });
    const f = foldUV(0.1, 0.7, p, {}, 'texture');
    expect([o.zu, o.zv]).toEqual([f.zu, f.zv]);
    expect(o.zu).toBeCloseTo(0.5 + (0.1 - 0.5 + 0.1) / 1.5, 12);
    expect(f.su).not.toBe(f.zu);
  });
  it('core/noise/tweaks-ui.js renders it as a checkbox writing a boolean tweak; shown only while the texture folds', () => {
    document.body.innerHTML = BODY;
    Object.assign(P, { symmetry: 'x', textureSymmetry: 'shape', filterTweaks: {} });
    const row = buildRow('simplex', FREE);
    $('filterTweaksBody').appendChild(row);
    const box = row.querySelector('input[type=checkbox]');
    expect(row.dataset.tweakType).toBe('symmetryFree');
    expect(row.textContent).toBe('Cracks ignore symmetry');
    expect(box.checked).toBe(false);
    expect(row.hidden).toBe(false);
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(P.filterTweaks.simplex.cracksFree).toBe(true);
    applyParam('textureSymmetry', 'none'); // the texture no longer folds: the row hides
    expect(row.hidden).toBe(true);
    applyParam('symmetry', 'none');
    applyParam('textureSymmetry', 'x');
    expect(row.hidden).toBe(false);
    // a row built while the texture does not fold starts hidden
    applyParam('textureSymmetry', 'shape');
    expect(buildRow('simplex', FREE).hidden).toBe(true);
  });
});
