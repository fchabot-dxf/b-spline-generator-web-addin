/**
 * Fred 2026-12-25: "wall pattern and frame pattern should be above brick settings like size and spacing".
 * The choice that decides WHAT is laid (Wall: Pattern, Frame: Bands) is the first section of its tab; reading order only.
 */
import { describe, it, expect } from 'vitest';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';

const ids = (tab) => BRICK_TAB_SECTIONS[tab].sections.map((s) => s.id);

describe('what-is-laid section comes first', () => {
  it('Wall starts with Pattern, then the brick settings', () => {
    expect(ids('wall')).toEqual(['pattern', 'bricks', 'colour', 'accent', 'height', 'joint']);
  });
  it('Frame starts with Bands, then the brick settings', () => {
    expect(ids('frame')).toEqual(['bands', 'bricks', 'colour', 'fanCentre', 'height', 'crumble', 'surround', 'joint']);
  });
  it('the other tabs keep their order', () => {
    expect(ids('brush')[0]).toBe('bricks');
    expect(ids('general')).toEqual(['look', 'board', 'height', 'crumble', 'random']); // + brick regions' board-wide Set & colours (Fred 2026-12-25), the Bricks row's Height (2026-12-27)
  });
});
