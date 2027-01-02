/**
 * The Brick panel's frame and accent controls live in main/brick-frame-panel.js and main/brick-accent-panel.js (split out of
 * brick-panel.js, 2027-01-01). The files import each other, so any one must be able to load FIRST, and the public names stay on
 * brick-panel.js.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const PANEL = '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
const ACCENT = '../bspline-frame-builder/b-spline-gen/html/main/brick-accent-panel.js';
const FRAME = '../bspline-frame-builder/b-spline-gen/html/main/brick-frame-panel.js';

describe('brick-panel.js and its frame / accent files import each other', () => {
  beforeEach(() => { vi.resetModules(); });
  it('the frame file loads first', async () => {
    const F = await import(FRAME);
    expect(F.framePresetChipName({ frameBandPreset: 'header_band' })).not.toBe('');
  });
  it('the accent file loads first', async () => {
    const A = await import(ACCENT);
    expect(A.accentChoicesForPattern('stretcher')[0].id).toBe('none');
  });
  it('the panel loads first, and hands out the two files\' own functions', async () => {
    const B = await import(PANEL);
    const F = await import(FRAME);
    for (const name of ['setFrameBandPreset', 'setFrameQuoin', 'setFrameOrnament', 'setFrameRock', 'setWindowSurround', 'setFrameOffset', 'renderFrameOptions']) {
      expect(typeof B[name], name).toBe('function');
      expect(B[name], name).toBe(F[name]);
    }
    const A = await import(ACCENT);
    for (const name of ['setAccentPreset', 'setAccentLift', 'toggleAccentClickMode', 'setElementAccent', 'openPatternBuilder', 'builderSave', 'setStripeStyle']) {
      expect(typeof B[name], name).toBe('function');
      expect(B[name], name).toBe(A[name]);
    }
  });
});
