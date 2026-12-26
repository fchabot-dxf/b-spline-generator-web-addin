/**
 * Fred 2026-12-26: "Include project names in downloads". Every file the app downloads is
 * '<project name> - <kind>.<ext>' (core/download-name.js), each path through the app's own function: the STEP files
 * (the dialog's executeExport -> saveAs), the STL, the editor's Download SVG, the Pixel tab's heightmap PNG, a feature's
 * file. A board with no project name (unsaved) keeps today's names.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PNG_LIB } from './height-png16.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ rebuild: vi.fn(async () => {}) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({ updateStampMasks: vi.fn(async () => {}) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/height/import.js', async (orig) => ({ ...(await orig()), loadPngLib: async () => PNG_LIB }));
const project = vi.hoisted(() => ({ name: null }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/cloud-project-manager.js', () => ({ currentProjectName: () => project.name }));

import { P, DEFAULT, setLastResult, setIsFusionMode } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { sanitizeFileName, downloadName } from '../bspline-frame-builder/b-spline-gen/html/core/download-name.js';
import { executeExport, buildStlFile, downloadStep, STEP_VARIANTS, availableStepVariants, stepDownloadOptions } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { downloadEditorSvg } from '../bspline-frame-builder/b-spline-gen/html/editor/tools/action-tools.js';
import { featureFileName } from '../bspline-frame-builder/b-spline-gen/html/main/download-menu.js';
import { initHeightPanel, newHeightPatch, _resetHeightPanelForTests, exportHeightmap } from '../bspline-frame-builder/b-spline-gen/html/main/height-panel.js';
import { DOWNLOAD_FORMATS } from '../bspline-frame-builder/b-spline-gen/html/main/download-menu.js';
import { carvedPanel } from './helpers/drawn-panel.js';

describe('sanitising', () => {
  it('drops the characters a file name cannot hold, collapses spaces, keeps accents and emoji', () => {
    expect(sanitizeFileName('Maman: 4/6?')).toBe('Maman 46');
    expect(sanitizeFileName('  a\\b*c"d<e>f|g\u0001  h   i ')).toBe('abcdefg h i');
    expect(sanitizeFileName('Cadre été 🌸 à Léa')).toBe('Cadre été 🌸 à Léa');
    expect(sanitizeFileName('x'.repeat(200)).length).toBe(80);
    expect(Array.from(sanitizeFileName('🌸'.repeat(200))).length).toBe(80);
    expect(sanitizeFileName('name.')).toBe('name');
  });
  it('downloadName: project prefix, none = the old name', () => {
    expect(downloadName('stamped', 'step', 'Pascal 4x6', 'B-Spline-stamped.step')).toBe('Pascal 4x6 - stamped.step');
    expect(downloadName('stamped', 'step', 'Pascal 4x6.json', 'old')).toBe('Pascal 4x6 - stamped.step');
    expect(downloadName('stamped', 'step', null, 'B-Spline-stamped.step')).toBe('B-Spline-stamped.step');
    expect(downloadName('stamped', 'step', '?:', 'old')).toBe('old');
  });
});

const W = 4, H = 6, NX = 21, NZ = 31;
const p = carvedPanel(W, H, NX, NZ, (x, y) => 1.1 + 0.2 * Math.sin(x * 1.3) * Math.cos(y * 0.8), 0.3);
const heights = new Float32Array(NX * NZ);
for (let k = 0; k < NX * NZ; k++) heights[k] = p.grid.topPos[k * 3 + 2];

describe('every download path', () => {
  let saved;
  beforeEach(() => {
    project.name = null; saved = [];
    P.widthIn = W; P.heightIn = H; P.frame = null; P.spacing = 0.2; P.sameAsDisplayResolution = true; P.exportOrientation = 'z-up'; P.carveZ = 0.9;
    setIsFusionMode(false);
    setLastResult({ heights, nx: NX, nz: NZ, thickenData: { offsetPts: p.grid.botPos }, topPos: p.grid.topPos });
    globalThis.saveAs = (blob, name) => saved.push({ blob, name });
  });
  afterEach(() => { delete globalThis.saveAs; });

  it('STEP: the dialog\'s download is named after the project, unsaved keeps B-Spline-', async () => {
    await executeExport(null, { stamped: true });
    expect(saved[0].name).toBe('B-Spline-stamped-solid.step');
    project.name = 'Maman: 4/6?';
    await executeExport(null, { stamped: true });
    expect(saved[1].name).toBe('Maman 46 - stamped-solid.step');
  });

  it('STL', () => {
    expect(buildStlFile(undefined, { projectName: 'Pascal 4x6' }).fileName).toBe('Pascal 4x6.stl');
    expect(buildStlFile(undefined, { projectName: 'Maman: 4/6?' }).fileName).toBe('Maman 46.stl');
    expect(buildStlFile(undefined, { projectName: null }).fileName).toBe('B-Spline.stl');
  });

  it('the editor\'s Download SVG', async () => {
    const editor = { saveSvgDownload: async () => '<svg xmlns="http://www.w3.org/2000/svg"/>' };
    const unsaved = await downloadEditorSvg(editor);
    expect(unsaved).toMatch(/^svg-editor-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d\.svg$/);
    project.name = 'Pascal 4x6';
    const named = await downloadEditorSvg(editor);
    expect(named).toMatch(/^Pascal 4x6 - svg-editor-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d\.svg$/);
    expect(saved.map((s) => s.name)).toEqual([unsaved, named]);
  });

  it('a feature\'s file', () => {
    expect(featureFileName('Pascal 4x6', 'Wall', 'svg')).toBe('Pascal 4x6 - Wall.svg');
    expect(featureFileName('Maman: 4/6?', 'Rails/Ties', 'svg')).toBe('Maman 46 - RailsTies.svg');
    expect(featureFileName(null, 'Wall', 'svg')).toBe('B-Spline - Wall.svg');
  });

  it('the Pixel tab\'s heightmap PNG', async () => {
    const saveP = { hl: P.heightLayers, w: P.widthIn, h: P.heightIn };
    P.widthIn = 2; P.heightIn = 1; P.heightLayers = DEFAULT.heightLayers;
    document.body.innerHTML = '<div id="heightPanelBody"></div><div id="editorToolbarHeight"></div>';
    _resetHeightPanelForTests();
    window.svgEditor = { _undoStack: [], pushState() { this._undoStack.push({}); }, _notifyChange() {} };
    initHeightPanel({});
    await newHeightPatch();
    try {
      expect((await exportHeightmap({ png16: async () => PNG_LIB })).fileName).toBe('Pixel-1_0-0in.png');
      project.name = 'Pascal 4x6';
      expect((await exportHeightmap({ png16: async () => PNG_LIB })).fileName).toBe('Pascal 4x6 - Pixel-1_0-0in.png');
    } finally { P.heightLayers = saveP.hl; P.widthIn = saveP.w; P.heightIn = saveP.h; window.svgEditor = null; }
  });
});

describe('the STEP download: ONE file by default, All files = every variant', () => {
  let saved;
  const board = (stamp) => setLastResult({ heights, nx: NX, nz: NZ, thickenData: { offsetPts: p.grid.botPos }, topPos: p.grid.topPos,
    cleanHeights: stamp ? Float32Array.from(heights, (h) => h - 0.1) : undefined });
  beforeEach(() => {
    project.name = 'Pascal 4x6'; saved = [];
    P.widthIn = W; P.heightIn = H; P.frame = null; P.spacing = 0.2; P.sameAsDisplayResolution = true; P.exportOrientation = 'z-up'; P.carveZ = 0.9; P.thickenEnabled = true;
    setIsFusionMode(false);
    globalThis.saveAs = (blob, name) => saved.push({ blob, name });
  });
  afterEach(() => { delete globalThis.saveAs; });

  it('the variants are one declared table', () => {
    expect(STEP_VARIANTS.map((v) => v.fileLabel)).toEqual(['stamped-solid', 'clean-solid', 'stamped-surface', 'clean-surface']);
    expect(availableStepVariants({ thicken: true, stamp: false }).map((v) => v.key)).toEqual(['clean', 'cleanSurf']);
    expect(stepDownloadOptions('default', { thicken: false, stamp: false })).toMatchObject({ cleanSurf: true, clean: false });
  });
  it('with a stamp: exactly 1 file, the stamped solid', async () => {
    board(true);
    await downloadStep(null, 'default');
    expect(saved.map((f) => f.name)).toEqual(['Pascal 4x6 - stamped-solid.step']);
  });
  it('without a stamp: exactly 1 file, the clean solid', async () => {
    board(false);
    await downloadStep(null, 'default');
    expect(saved.map((f) => f.name)).toEqual(['Pascal 4x6 - clean-solid.step']);
  });
  it('All files: 4 files (a zip when JSZip is loaded, else the one the page can save), named by project', async () => {
    board(true);
    const files = [];
    globalThis.JSZip = class { constructor() { this.f = []; } file(n) { this.f.push(n); files.push(n); } async generateAsync() { return new Blob(['z']); } };
    try { await downloadStep(null, 'all'); } finally { delete globalThis.JSZip; }
    expect(files.sort()).toEqual(['Pascal 4x6 - clean-solid.step', 'Pascal 4x6 - clean-surface.step', 'Pascal 4x6 - stamped-solid.step', 'Pascal 4x6 - stamped-surface.step']);
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toMatch(/^Pascal 4x6 - \d+_export\.zip$/);
  });
  it('the Download menu declares STEP, All files, Choose STEP files before STL and SVG', () => {
    expect(DOWNLOAD_FORMATS.map((f) => f.id)).toEqual(['step', 'stepAll', 'stepPick', 'stl', 'svg']);
  });
});
