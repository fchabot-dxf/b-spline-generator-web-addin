/**
 * Audit C4 (Fred's Brick tab): the default grout repeated Set 1's declaration with a different width
 * (0.06 vs the set's 0.034, its 17% joint:height rule), so clicking White Rocks then Red Brick changed
 * the joints and the layout. The state default is now derived from Set 1 (library.js).
 */
import { describe, it, expect } from 'vitest';
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { groutWidthOf, boardJointOf, brickSizeOf, elementSettings } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { brickSetById } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/library.js';

describe('the default brick grout is Set 1 (Red Brick)\'s own', () => {
  const set1 = brickSetById(1);
  it('width and depth match the set (re-picking Red Brick changes nothing)', () => {
    expect(DEFAULT.brickSettings.setIds).toEqual({ wall: 1, frame: 1, brush: 1, raisedBrush: 1 }); // item 23: per element
    // general-size (Fred 2027-01-01): the board's ONE joint; a new board has none of its own -- the Wall's set's (Red = set 1)
    expect(DEFAULT.brickSettings.groutWidthIn).toBeNull();
    expect(groutWidthOf(DEFAULT.brickSettings)).toBe(set1.grout.widthIn);
    // its depth: none of its own = the pattern's default (Set 1's depth: audit C4)
    expect(DEFAULT.brickSettings.groutDepthIn).toBeNull();
    expect(boardJointOf(DEFAULT.brickSettings).depthIn).toBe(set1.grout.depthIn);
    for (const k of ['wall', 'frame', 'brush']) expect(elementSettings(DEFAULT.brickSettings, k).grout.widthIn, k).toBe(set1.grout.widthIn);
  });
  it('is a copy: editing the settings never writes into the frozen set', () => {
    expect(DEFAULT.brickSettings.grout).not.toBe(set1.grout);
  });
  it("Fred (2026-10-05): a new board starts at 1 1/4 in (was 1 in since turn 207), not the set's own 0.75", () => {
    expect(DEFAULT.brickSettings.brickSizeIn).toBeNull(); // the board's one size: none of its own = the default
    expect(brickSizeOf(DEFAULT.brickSettings)).toBe(1.25);
    for (const k of ['wall', 'frame', 'brush']) expect(elementSettings(DEFAULT.brickSettings, k).brickLengthIn, k).toBe(1.25);
    expect(set1.brickLengthIn).toBe(0.75); // the set's own declaration is unchanged
  });
  it("Fred (turn 207): a new board starts with RECESSED joints (Set 1's 0.05 in); its wall sits Smooth (owner 2026-12-27)", () => {
    expect(boardJointOf(DEFAULT.brickSettings)).toEqual({ depthIn: 0.05, profile: 'recessed' });
    for (const k of ['wall', 'frame', 'brush']) expect(elementSettings(DEFAULT.brickSettings, k).grout, k).toMatchObject({ depthIn: 0.05, profile: 'recessed' });
    expect(DEFAULT.brickSettings.brickTopMode).toBe('smooth'); // 'Wall sits' (core/bricks/library.js WALL_SITS; was Flat)
  });
});
