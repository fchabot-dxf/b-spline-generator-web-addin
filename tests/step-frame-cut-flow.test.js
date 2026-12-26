/**
 * The STEP download's flow (main/export-flow.js): the website's download cuts every STEP body to the frame (the frame
 * record -> currentFrameSolidSpec, the STL's and the 3D view's own trim); with no frame it writes the file of before; the
 * Send to Fusion stays UNCUT (the add-in cuts it from the payload's `frame` -- a body cut here too would be cut twice).
 * Fred, via a test node: "the downloaded stamped solid doesn't get the frame cuts... make the STEP match, and the STL too".
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ rebuild: vi.fn(async () => {}) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({ updateStampMasks: vi.fn(async () => {}) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));

import { P, setLastResult, setIsFusionMode } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { executeExport, stepDownloadTexts, fusionStepVariants } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { currentFrameSolidSpec } from '../bspline-frame-builder/b-spline-gen/html/main/frame-panel.js';
import { generateThickenedStep } from '../bspline-frame-builder/b-spline-gen/html/core/stepWriter.js';
import { carvedPanel } from './helpers/drawn-panel.js';
import { checkStep, parseStep, topFaceLoops } from './helpers/step-brep-check.js';

const stable = (text) => text.replace(/FILE_NAME\('([^']*)', '[^']*'/, "FILE_NAME('$1', 'T'");
const sha = (text) => createHash('sha256').update(stable(text)).digest('hex');
const W = 4, H = 6, NX = 21, NZ = 31;
const p = carvedPanel(W, H, NX, NZ, (x, y) => 1.1 + 0.2 * Math.sin(x * 1.3) * Math.cos(y * 0.8), 0.3);
const heights = new Float32Array(NX * NZ);
for (let k = 0; k < NX * NZ; k++) heights[k] = p.grid.topPos[k * 3 + 2];
const offsetPts = p.grid.botPos;
const shared = { widthIn: W, heightIn: H, carveZ: 0.9, nx: NX, nz: NZ, orientation: 'z-up' };
/** The top face's x extent of the first solid in a STEP text. */
const xExtent = (text) => { const xs = topFaceLoops(parseStep(text), 0, 'solid')[0].pts.map((q) => q[0]); return [Math.min(...xs), Math.max(...xs)].map((v) => +v.toFixed(6)); };

let saved;
beforeEach(() => {
  P.widthIn = W; P.heightIn = H; P.frame = null;
  P.spacing = 0.2; P.sameAsDisplayResolution = true; P.exportOrientation = 'z-up'; P.carveZ = 0.9;
  setIsFusionMode(false);
  setLastResult({ heights, nx: NX, nz: NZ, thickenData: { offsetPts } });
  saved = [];
  globalThis.saveAs = (blob, name) => saved.push({ blob, name });
});
afterEach(() => { delete globalThis.saveAs; P.frame = null; });

describe('the website\'s STEP download (executeExport, not in Fusion)', () => {
  it('a frame chosen: the downloaded stamped solid is cut to it (one closed solid, the outline\'s extent, not the board\'s)', async () => {
    P.frame = { templateId: 'template_20' };
    await executeExport(null, { stamped: true });
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('B-Spline-stamped-solid.step');
    const text = await saved[0].blob.text();
    const { solids } = checkStep(text, { deviation: false });
    expect(solids).toHaveLength(1);
    expect(solids[0]).toMatchObject({ closed: true, loopBreaks: 0, inwardFaces: 0 });
    expect(xExtent(text)).toEqual([-1.75, 1.75]); // template_20's outline on a 4 in board, not the board's -2..2
  });

  it('no frame: the file of before, byte for byte (the writer with no frameCut)', async () => {
    await executeExport(null, { stamped: true });
    const text = await saved[0].blob.text();
    expect(sha(text)).toBe(sha(generateThickenedStep(heights, offsetPts, { ...shared, options: { stamped: true } }, heights)));
    expect(xExtent(text)).toEqual([-2, 2]);
  });

  it('stepDownloadTexts: every picked variant gets the cut; frameCut null = the uncut writer', () => {
    P.frame = { templateId: 'template_14' };
    const frameCut = currentFrameSolidSpec(W, H);
    expect(frameCut).not.toBeNull();
    const variants = [
      { fileLabel: 'clean-surface', opts: { cleanSurf: true } }, { fileLabel: 'clean-solid', opts: { clean: true } },
      { fileLabel: 'stamped-surface', opts: { stampedSurf: true } }, { fileLabel: 'stamped-solid', opts: { stamped: true } },
    ];
    const cut = stepDownloadTexts({ shared: { ...shared, options: {} }, heights, offsetPts, unstamped: heights, selectedVariants: variants, frameCut });
    expect(cut.map((f) => f.name)).toEqual(variants.map((v) => `B-Spline-${v.fileLabel}.step`));
    for (const f of cut) {
      const loops = topFaceLoops(parseStep(f.text), 0, /solid/.test(f.name) ? 'solid' : 'surface');
      const xs = loops[0].pts.map((q) => q[0]);
      expect(Math.max(...xs)).toBeLessThan(1.8); // the outline, not the board edge (2)
    }
    const plain = stepDownloadTexts({ shared: { ...shared, options: {} }, heights, offsetPts, unstamped: heights, selectedVariants: variants, frameCut: null });
    plain.forEach((f, k) => expect(sha(f.text)).toBe(sha(generateThickenedStep(heights, offsetPts, { ...shared, options: variants[k].opts }, heights))));
  });
});

describe('the Send to Fusion stays UNCUT (the add-in cuts it)', () => {
  it('fusionStepVariants with a frame chosen: each base\'s solid is the whole 6-face board, as with no frame', () => {
    P.frame = { templateId: 'template_1', panelLip: 0.0625, insetWindow: { enabled: true, cx: 0, cy: 0, w: 1.8, h: 2.2 } };
    expect(currentFrameSolidSpec(W, H)).not.toBeNull();
    const options = { stamped: true, clean: true, stampedSurf: true, cleanSurf: true };
    const sent = fusionStepVariants({ shared: { ...shared, options }, heights, offsetPts, unstamped: heights, options });
    expect(sent.map((v) => v.name)).toEqual(['Clean', 'Stamped']);
    for (const v of sent) {
      const { solids } = checkStep(v.stepText, { deviation: false });
      expect(solids).toHaveLength(1);
      expect(solids[0]).toMatchObject({ faces: 6, closed: true });
      expect(xExtent(v.stepText)).toEqual([-2, 2]);
      expect(sha(v.stepText)).toBe(sha(generateThickenedStep(heights, offsetPts, { ...shared, options, baseFilter: v.name }, heights)));
    }
  });

  it('the Send builds its STEP through fusionStepVariants, and frameCut is passed only by the download', () => {
    const src = readFileSync('bspline-frame-builder/b-spline-gen/html/main/export-flow.js', 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); // code only
    const send = src.slice(src.indexOf('async function sendToFusion('), src.indexOf('async function downloadFiles('));
    expect(send).toMatch(/const stepVariants = fusionStepVariants\(\{ shared, heights, offsetPts, unstamped, options \}\);/);
    expect(send).not.toMatch(/frameCut|generateThickenedStep/);
    const fus = src.slice(src.indexOf('export function fusionStepVariants('), src.indexOf('export function stepDownloadTexts('));
    expect(fus).not.toMatch(/frameCut/);
    const dl = src.slice(src.indexOf('async function downloadFiles('));
    expect(dl).toMatch(/const frameCut = currentFrameSolidSpec\(shared\.widthIn, shared\.heightIn\);/);
  });
});
