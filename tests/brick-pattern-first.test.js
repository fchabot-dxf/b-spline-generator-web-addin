/**
 * Fred 2026-12-25: "wall pattern and frame pattern should be above brick settings like size and spacing".
 * The choice that decides WHAT is laid (Wall: Pattern, Frame: Bands) is the first section of its tab; reading order only.
 */
import { describe, it, expect } from 'vitest';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';

const ids = (tab) => BRICK_TAB_SECTIONS[tab].sections.map((s) => s.id);
const rowsOf = (tab, sec) => BRICK_TAB_SECTIONS[tab].sections.find((s) => s.id === sec).rows;

// the Bricks regroup (Fred 2026-12-28): five sections per block -- the what-is-laid choice is the first row group of each layer's
// Bricks section, above the size & spacing
describe('what-is-laid comes first', () => {
  it('Wall: the Pattern above the brick size, in its Bricks section', () => {
    expect(ids('wall')).toEqual(['bricks', 'grout', 'more']); // (a layer's Brick top left with Edge rounding, 2026-12-28)
    const r = rowsOf('wall', 'bricks');
    expect(r.indexOf('brickWallPatternRow')).toBeGreaterThanOrEqual(0);
    expect(r.indexOf('brickWallPatternRow')).toBeLessThan(r.indexOf('brickSizeBlock'));
  });
  it('Frame: the frame (Bands) picker above the brick size, in its Bricks section', () => {
    expect(ids('frame')).toEqual(['bricks', 'grout', 'more']);
    const r = rowsOf('frame', 'bricks');
    expect(r.indexOf('brickFramePresetRow')).toBe(0);
    expect(r.indexOf('brickFramePresetRow')).toBeLessThan(r.indexOf('brickSizeBlock'));
  });
  it('the other blocks keep the same order (the feature block has no Grout: it is per layer)', () => {
    expect(ids('brush')).toEqual(['bricks', 'grout']); // (no More: Recessed / Flush retired 2026-12-28)
    expect(ids('general')).toEqual(['top', 'bricks', 'surface', 'more']);
  });
});
