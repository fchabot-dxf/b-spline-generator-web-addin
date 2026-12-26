/**
 * The STL download's flow (main/export-flow.js exportStl): built at the EXPORT resolution exactly as the STEP is
 * (withExportResolution -- same as Display: the display grid as built; off: rebuilt at P.exportSpacing), in P.stlUnits
 * (absent = mm), named after the project, saved through the page's saveAs, under its own loading stage. It is an entry of
 * the website's ONE Download ▾ menu (Fred 2026-11-30: STEP, STL, SVG); the Export Settings' units select is declared.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', async () => {
  const st = await import('../bspline-frame-builder/b-spline-gen/html/core/state.js');
  const { resolveGrid } = await import('../bspline-frame-builder/b-spline-gen/html/core/terrain.js');
  // the build: a flat 1 in top at the CURRENT P.spacing (what withExportResolution swapped in), Thicken off
  return { rebuild: vi.fn(async () => {
    const { nx, nz } = resolveGrid(st.P.widthIn, st.P.heightIn, st.P.spacing);
    st.setLastResult({ heights: new Float32Array(nx * nz).fill(1), nx, nz, thickenData: null });
  }) };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({ updateStampMasks: vi.fn(async () => {}) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));

import { P, setLastResult, DEFAULT, setIsFusionMode } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { DOWNLOAD_FORMATS, DOWNLOAD_MENU_ID, downloadItemId } from '../bspline-frame-builder/b-spline-gen/html/main/download-menu.js';
import { bindDownloadMenu } from '../bspline-frame-builder/b-spline-gen/html/main/header-controls.js';
import { resolveGrid } from '../bspline-frame-builder/b-spline-gen/html/core/terrain.js';
import { exportStl, buildStlFile, STL_BUTTON } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { parseBinaryStl, STL_UNITS } from '../bspline-frame-builder/b-spline-gen/html/core/stl-writer.js';
import { REBUILD_INERT_KEYS } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { LOADING_STAGES, LOADING_SEQUENCES } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

const PALETTE = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
// the body only, scripts out (no stylesheet fetches: tests/art-tabs.test.js's way)
const BODY = PALETTE.slice(PALETTE.indexOf('<body'), PALETTE.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
/** Triangles of the closed flat board on an nx x nz grid: 2 caps of 2 (nx-1)(nz-1), 2 wall triangles per boundary edge. */
const flatCount = (nx, nz) => 2 * 2 * (nx - 1) * (nz - 1) + 2 * (2 * (nx - 1) + 2 * (nz - 1));

let saved;
beforeEach(() => {
  P.widthIn = 7; P.heightIn = 9; P.frame = null;
  P.spacing = 0.4; P.exportSpacing = 0.15; P.sameAsDisplayResolution = true;
  P.exportOrientation = 'z-up'; P.stlUnits = 'mm';
  const { nx, nz } = resolveGrid(7, 9, 0.4);
  setLastResult({ heights: new Float32Array(nx * nz).fill(1), nx, nz, thickenData: null });
  saved = [];
  globalThis.saveAs = (blob, name) => saved.push({ blob, name });
});
afterEach(() => { delete globalThis.saveAs; });

describe('exportStl: the Export resolution, as the STEP reads it', () => {
  it('same as Display: the display grid as built', async () => {
    const out = await exportStl(null);
    const { nx, nz } = resolveGrid(7, 9, 0.4);
    expect(out.triangles).toBe(flatCount(nx, nz));
    expect(saved).toHaveLength(1);
    const stl = parseBinaryStl(await saved[0].blob.arrayBuffer());
    expect(stl.count).toBe(flatCount(nx, nz));
    expect(saved[0].blob.size).toBe(84 + 50 * stl.count);
  });

  it('Export resolution split off: the triangle count follows P.exportSpacing, and Display is put back', async () => {
    P.sameAsDisplayResolution = false;
    const out = await exportStl(null);
    const ex = resolveGrid(7, 9, 0.15), disp = resolveGrid(7, 9, 0.4);
    expect(ex.nx * ex.nz).toBeGreaterThan(disp.nx * disp.nz);
    expect(out.triangles).toBe(flatCount(ex.nx, ex.nz));
    expect(parseBinaryStl(await saved[0].blob.arrayBuffer()).count).toBe(flatCount(ex.nx, ex.nz));
    expect(P.spacing).toBe(0.4);
  });

  it('runs under its own loading stage (a card) in the stlExport sequence', async () => {
    expect(LOADING_STAGES.stlBuild).toMatchObject({ surface: 'card' });
    expect(LOADING_SEQUENCES.stlExport.stages).toEqual(['heightMask', 'rebuild', 'stlBuild']);
    // the build happens inside the stage (export-flow.js source: withLoadingStage('stlBuild', ... buildStlFile ...))
    const src = readFileSync('bspline-frame-builder/b-spline-gen/html/main/export-flow.js', 'utf8');
    expect(src).toMatch(/beginLoadingSequence\('stlExport'\)/);
    expect(src).toMatch(/withLoadingStage\('stlBuild', async \(\) => \{ out = buildStlFile\(\); \}\)/);
  });
});

describe('units, orientation, name', () => {
  it('P.stlUnits: mm = inches x 25.4 (the board is 7 in wide); absent / unknown = mm', () => {
    const width = (u) => {
      P.stlUnits = u;
      const t = parseBinaryStl(buildStlFile(undefined, { projectName: 'x' }).bytes).triangles;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < t.length; i += 3) { lo = Math.min(lo, t[i]); hi = Math.max(hi, t[i]); }
      return hi - lo;
    };
    expect(width('in')).toBeCloseTo(7, 5);
    expect(width('mm')).toBeCloseTo(7 * 25.4, 3);
    expect(width(undefined)).toBeCloseTo(7 * 25.4, 3);
  });

  it('P.exportOrientation y-up: the board\'s height runs along -z, its thickness along y', () => {
    P.stlUnits = 'in'; P.exportOrientation = 'y-up';
    const t = parseBinaryStl(buildStlFile(undefined, { projectName: 'x' }).bytes).triangles;
    const span = (k) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < t.length; i += 3) { lo = Math.min(lo, t[i]); hi = Math.max(hi, t[i]); } return [lo, hi]; };
    expect(span(1)).toEqual([0, 1]); // the stock bottom (0) to the 1 in top
    expect(span(2)[1] - span(2)[0]).toBeCloseTo(9, 5);
  });

  it('the file is the project\'s name + .stl', () => {
    expect(buildStlFile(undefined, { projectName: 'Fred oak panel' }).fileName).toBe('Fred oak panel.stl');
  });
});

describe('declared: the setting, the button, saved boards', () => {
  it('P.stlUnits defaults to mm, is a string param read only by the STL (no rebuild)', () => {
    expect(DEFAULT.stlUnits).toBe('mm');
    expect(REBUILD_INERT_KEYS.has('stlUnits')).toBe(true);
  });

  it('the Export Settings select offers exactly the declared units', () => {
    const doc = new DOMParser().parseFromString(BODY, 'text/html');
    const sel = doc.getElementById('stlUnits');
    expect(sel).not.toBeNull();
    expect([...sel.querySelectorAll('option')].map((o) => o.value)).toEqual(Object.keys(STL_UNITS));
    expect(sel.closest('.panel-export')).not.toBeNull();
  });

  it('the STL is an entry of the header\'s Download menu (not a second button in the STEP dialog)', () => {
    const doc = new DOMParser().parseFromString(BODY, 'text/html');
    const menu = doc.getElementById(DOWNLOAD_MENU_ID);
    expect(menu).not.toBeNull();
    expect(menu.parentElement.querySelector('#btnDownload')).not.toBeNull();
    expect(STL_BUTTON.id).toBe(downloadItemId('stl'));
    expect(doc.querySelector('#exportWizardModal [id*="Stl"]')).toBeNull();
  });
});

describe('the website\'s Download ▾ menu (Fred 2026-11-30: "all download options in the same button")', () => {
  const mount = () => {
    const doc = new DOMParser().parseFromString(BODY, 'text/html');
    document.body.innerHTML = doc.querySelector('.download-menu-wrap').outerHTML;
  };
  afterEach(() => { setIsFusionMode(false); document.body.innerHTML = ''; });

  it('one menu: STEP, All files, Choose STEP files, STL, SVG, each running its own existing action', () => {
    mount();
    const actions = { step: vi.fn(), stl: vi.fn(), svg: vi.fn() };
    bindDownloadMenu(actions);
    const menu = document.getElementById(DOWNLOAD_MENU_ID);
    expect([...menu.querySelectorAll('button')].map((b) => b.id)).toEqual(DOWNLOAD_FORMATS.map((f) => downloadItemId(f.id)));
    expect(DOWNLOAD_FORMATS.map((f) => f.id)).toEqual(['step', 'stepAll', 'stepPick', 'stl', 'svg']);
    expect(menu.hidden).toBe(true);
    document.getElementById('btnDownload').click();
    expect(menu.hidden).toBe(false);
    document.getElementById(downloadItemId('stl')).click();
    expect(actions.stl).toHaveBeenCalledTimes(1);
    expect(actions.step).not.toHaveBeenCalled();
    expect(menu.hidden).toBe(true);
    document.getElementById('btnDownload').click();
    document.getElementById(downloadItemId('step')).click();
    expect(actions.step).toHaveBeenCalledTimes(1);
  });

  it('inside Fusion the button is the Send: no menu opens', () => {
    mount();
    setIsFusionMode(true);
    bindDownloadMenu({ step: vi.fn() });
    document.getElementById('btnDownload').click();
    expect(document.getElementById(DOWNLOAD_MENU_ID).hidden).toBe(true);
  });

  it('the header binds STEP / All files to the one-click download, Choose STEP files to the export dialog, and keeps the Fusion Send', async () => {
    mount();
    const { bindHeaderAndSettings } = await import('../bspline-frame-builder/b-spline-gen/html/main/header-controls.js');
    const cb = { onGenerate: vi.fn(), onFusionApply: vi.fn(), onWizardExport: vi.fn(), onDownloadStep: vi.fn(), onDownloadStl: vi.fn(), onDownloadSvg: vi.fn(), onWizardCancel: vi.fn() };
    bindHeaderAndSettings('pv', cb);
    document.getElementById('btnDownload').click();
    document.getElementById(downloadItemId('step')).click();
    expect(cb.onDownloadStep).toHaveBeenCalledWith('pv', 'default');
    document.getElementById('btnDownload').click();
    document.getElementById(downloadItemId('stepAll')).click();
    expect(cb.onDownloadStep).toHaveBeenCalledWith('pv', 'all');
    document.getElementById('btnDownload').click();
    document.getElementById(downloadItemId('stepPick')).click();
    expect(cb.onGenerate).toHaveBeenCalledWith('pv');
    document.getElementById('btnDownload').click();
    document.getElementById(downloadItemId('svg')).click();
    expect(cb.onDownloadSvg).toHaveBeenCalledTimes(1);
    setIsFusionMode(true);
    document.getElementById('btnDownload').click();
    expect(cb.onFusionApply).toHaveBeenCalledWith('pv');
  });
});
