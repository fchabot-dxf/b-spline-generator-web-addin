/**
 * The STEP download's flow (main/export-flow.js): the website's download cuts every STEP body to the frame (the frame
 * record -> currentFrameSolidSpec, the STL's and the 3D view's own trim); with no frame it writes the file of before. The
 * Send to Fusion carries the SAME cut when it has a frame and a solid, and marks its frame payload bodiesPreCut so the
 * add-in skips its own cut (fusionSendParts; Fred 2026-12-26, "better to cut before"); otherwise it is the Send of before.
 * Fred, via a test node: "the downloaded stamped solid doesn't get the frame cuts... make the STEP match, and the STL too".
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ rebuild: vi.fn(async () => {}) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({ updateStampMasks: vi.fn(async () => {}) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn() }));

import { P, setLastResult, setIsFusionMode } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { executeExport, stepDownloadTexts, fusionStepVariants, fusionSendParts } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { currentFrameSolidSpec, FRAME_PRE_CUT_KEY } from '../bspline-frame-builder/b-spline-gen/html/main/frame-panel.js';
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

describe('the Send to Fusion carries the bodies already CUT to the frame (Fred 2026-12-26: "better to cut before")', () => {
  const ALL = { stamped: true, clean: true, stampedSurf: true, cleanSurf: true };
  const parts = (options, extra = {}) => fusionSendParts({ shared: { ...shared, options }, heights, offsetPts, unstamped: heights, options, ...extra });

  it('a frame (lip + inset window) and a solid: both bases arrive cut -- the download\'s own cut, byte for byte -- and the frame says bodiesPreCut', () => {
    P.frame = { templateId: 'template_1', panelLip: 0.0625, insetWindow: { enabled: true, cx: 0, cy: 0, w: 1.8, h: 2.2 } };
    const frameCut = currentFrameSolidSpec(W, H);
    expect(frameCut).not.toBeNull();
    const { frame, stepVariants } = parts(ALL);
    expect(frame[FRAME_PRE_CUT_KEY]).toBe(true);
    expect(frame.templateId).toBe('template_1');
    expect(stepVariants.map((v) => v.name)).toEqual(['Clean', 'Stamped']);
    for (const v of stepVariants) {
      const { solids } = checkStep(v.stepText, { deviation: false });
      expect(solids).toHaveLength(1);
      expect(solids[0]).toMatchObject({ closed: true, loopBreaks: 0, inwardFaces: 0 });
      expect(solids[0].faces).toBeGreaterThan(6);                    // the outline's walls + the window's, not the 6-face board
      const [x0, x1] = xExtent(v.stepText);
      expect(x0).toBeGreaterThan(-2); expect(x1).toBeLessThan(2);    // the lip loop, not the board's edge
      expect(sha(v.stepText)).toBe(sha(generateThickenedStep(heights, offsetPts, { ...shared, options: ALL, baseFilter: v.name, frameCut }, heights)));
    }
  });

  it('no frame chosen: no frame, the uncut files byte for byte (the Send of before)', () => {
    const { frame, stepVariants } = parts(ALL);
    expect(frame).toBeNull();
    for (const v of stepVariants) {
      expect(sha(v.stepText)).toBe(sha(generateThickenedStep(heights, offsetPts, { ...shared, options: ALL, baseFilter: v.name }, heights)));
      expect(xExtent(v.stepText)).toEqual([-2, 2]);
    }
  });

  it('Thicken off (surfaces only, no solid for Fusion to cut): uncut files and no flag -- the old path', () => {
    P.frame = { templateId: 'template_20' };
    const options = { cleanSurf: true, stampedSurf: true };
    const { frame, stepVariants } = fusionSendParts({ shared: { ...shared, options }, heights, offsetPts: null, unstamped: heights, options });
    expect(frame.templateId).toBe('template_20');
    expect(FRAME_PRE_CUT_KEY in frame).toBe(false);
    for (const v of stepVariants) expect(sha(v.stepText)).toBe(sha(generateThickenedStep(heights, null, { ...shared, options, baseFilter: v.name }, heights)));
  });

  it('an append carries no frame and cuts nothing', () => {
    P.frame = { templateId: 'template_20' };
    const { frame, stepVariants } = parts(ALL, { isAppend: true });
    expect(frame).toBeNull();
    for (const v of stepVariants) expect(sha(v.stepText)).toBe(sha(generateThickenedStep(heights, offsetPts, { ...shared, options: ALL, baseFilter: v.name }, heights)));
  });

  it('fusionStepVariants with no frameCut is the uncut writer; the add-in reads the same flag literal', () => {
    const options = { stamped: true };
    const [v] = fusionStepVariants({ shared: { ...shared, options }, heights, offsetPts, unstamped: heights, options });
    expect(sha(v.stepText)).toBe(sha(generateThickenedStep(heights, offsetPts, { ...shared, options, baseFilter: 'Stamped' }, heights)));
    const py = readFileSync('bspline-frame-builder/frame-builder/fb_engine/frame_pre_cut.py', 'utf8');
    expect(py).toMatch(new RegExp(`^PRE_CUT_KEY = "${FRAME_PRE_CUT_KEY}"`, 'm'));
  });

  it('the Send builds its STEP and its frame through fusionSendParts, and posts that frame', () => {
    const src = readFileSync('bspline-frame-builder/b-spline-gen/html/main/export-flow.js', 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); // code only
    const send = src.slice(src.indexOf('async function sendToFusion('), src.indexOf('async function downloadFiles('));
    expect(send).toMatch(/const \{ frame, stepVariants \} = fusionSendParts\(\{ shared, heights, offsetPts, unstamped, options, isAppend \}\);/);
    expect(send).toMatch(/^\s*frame,$/m);
    expect(send).not.toMatch(/frameSendPayload\(|generateThickenedStep|fusionStepVariants\(/);
  });
});
