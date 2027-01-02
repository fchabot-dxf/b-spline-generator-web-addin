/**
 * The Brick panel's frame controls live in main/brick-frame-panel.js (split out of brick-panel.js, 2027-01-01). The two files
 * import each other, so either one must be able to load FIRST, and the public names stay on brick-panel.js.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const PANEL = '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
const FRAME = '../bspline-frame-builder/b-spline-gen/html/main/brick-frame-panel.js';

describe('brick-frame-panel.js and brick-panel.js import each other', () => {
  beforeEach(() => { vi.resetModules(); });
  it('the frame file loads first', async () => {
    const F = await import(FRAME);
    expect(F.framePresetChipName({ frameBandPreset: 'header_band' })).not.toBe('');
  });
  it('the panel loads first, and hands out the frame file\'s own functions', async () => {
    const B = await import(PANEL);
    const F = await import(FRAME);
    for (const name of ['setFrameBandPreset', 'setFrameQuoin', 'setFrameOrnament', 'setFrameRock', 'setWindowSurround', 'setFrameOffset', 'renderFrameOptions']) {
      expect(typeof B[name], name).toBe('function');
      expect(B[name], name).toBe(F[name]);
    }
  });
});
