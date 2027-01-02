/**
 * Fred 2026-12-25: "wall pattern and frame pattern should be above brick settings like size and spacing".
 * The choice that decides WHAT is laid (Wall: Pattern, Frame: Bands) is the first section of its tab; reading order only.
 */
import { describe, it, expect } from 'vitest';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';

const ids = (tab) => BRICK_TAB_SECTIONS[tab].sections.map((s) => s.id);
const rowsOf = (tab, sec) => BRICK_TAB_SECTIONS[tab].sections.find((s) => s.id === sec).rows;

// the Bricks regroup (Fred 2026-12-28): the what-is-laid choice is the first row of each layer's Bricks section; general-size
// (Fred 2027-01-01): the size & spacing are General's one each (the feature block, above every layer's block), no layer's
describe('what-is-laid comes first', () => {
  it('Wall: the Pattern first in its Bricks section; the brick size is General\'s', () => {
    expect(ids('wall')).toEqual(['bricks']); // (no Brick top, no More: bricks-ui-cleanup 2027-01-01)
    const r = rowsOf('wall', 'bricks');
    expect(r.indexOf('brickWallPatternRow')).toBe(0);
    expect(r).not.toContain('brickSizeBlock');
    expect(rowsOf('general', 'bricks')[0]).toBe('brickSizeBlock');
  });
  it('Frame: the frame (Bands) picker first in its Bricks section; the brick size is General\'s', () => {
    expect(ids('frame')).toEqual(['bricks']); // (no Brick top: Edge rounding went, bricks-ui-cleanup; no More: one-more-toggle)
    const r = rowsOf('frame', 'bricks');
    expect(r.indexOf('brickFramePresetRow')).toBe(0);
    expect(r).not.toContain('brickSizeBlock');
  });
  it('the other blocks keep the same order (the Grout is the feature block\'s one)', () => {
    expect(ids('brush')).toEqual(['bricks']); // (no More since Recessed / Flush retired, 2026-12-28; no Brick top since bricks-ui-cleanup)
    expect(ids('general')).toEqual(['top', 'bricks', 'grout', 'surface']); // (no More: one-more-toggle, Fred 2027-01-01 option A)
  });
});
