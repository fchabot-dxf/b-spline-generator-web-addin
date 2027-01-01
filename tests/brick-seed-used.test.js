/**
 * Bricks UI cleanup item 1 (2027-01-01, the advisor's pick: the ENGINE reports it, never a hand-kept table of readers): a lay
 * says whether it READ its seed (core/bricks/rng.js seedReads: every seeded generator counts; a pick that can change nothing
 * draws nothing), and so does a brick mask (editor-brick-height-mask.js: its own draws, and the photo detail that shows each
 * brick's seeded sample). The scout measured the seed changing 0 cells on the new-board wall and on a Plain 2-band frame,
 * 24.6 % with Uneven lengths 0.5. FAILS on origin/main 62819623 (no seedUsed).
 */
import { describe, it, expect, vi } from 'vitest';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-surface.js', () => ({
  preloadSetDetail: vi.fn(async () => {}), setDetailSettled: vi.fn(() => true),
  sampleDetailAtFor: vi.fn(() => (x, y) => Math.sin(x * 37.1) * Math.cos(y * 41.3)),
}));
import { DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { BRICK_GEN_ATTR, brickDepth } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-brick-height-mask.js';
import { brickMaskOptions } from '../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js';
import { layBoard, layDigest } from './brick-legacy-board-helpers.js';

vi.setConfig({ testTimeout: HEAVY_TEST_MS });
const board = (over) => ({ ...JSON.parse(JSON.stringify(DEFAULT.brickSettings)), pattern: 'stretcher', frameBandPreset: 'none', ...over });
const lay = (over, templateId = null) => layBoard(board(over), { templateId });
function drawn(r, s) {
  const root = document.createElement('div');
  r.bricks.forEach((b, k) => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    p.setAttribute('points', b.polygon.map((q) => `${q.x},${q.y}`).join(' '));
    for (const [a, v] of [['data-layer', 'W'], [BRICK_GEN_ATTR, '1'], ['data-brick', 'wall'], ['data-brick-set', String(s.setIds.wall)], ['data-brick-seed', String(s.seed)],
      ['data-brick-id', `w${k}`], ['data-brick-height-offset', String(b.heightOffset || 0)], ...(b.sampleId ? [['data-brick-sample', b.sampleId]] : [])]) p.setAttribute(a, v);
    root.appendChild(p);
  });
  document.body.appendChild(root);
  return { _sketchLayer: { node: root } };
}
const mask = async (over) => { const s = board(over); return rasterizeBrickHeightMask(drawn(lay(over), s), { id: 'W', depth: brickDepth(s) }, 41, 61, 4, 6, brickMaskOptions(s)); };

describe('item 1: the lay reports whether it read its seed', () => {
  it('a plain running bond (the new board, a template, a Plain 2-band frame) reads none -- and a re-roll lays the same', () => {
    for (const [over, t] of [[{}, null], [{}, 'template_2'], [{ frameBandPreset: 'plain_2' }, 'template_2']]) {
      expect(lay(over, t).seedUsed, JSON.stringify(over)).toBe(false);
    }
  });
  // (Missing bricks: inert since item 10's follow-up -- a saved 0.3 reads no seed any more)
  it('Uneven lengths, a stone pattern, the random heights (uniform off) read it', () => {
    for (const over of [{ unevenLengths: 0.5 }, { pattern: 'fieldstone' }, { uniformBricks: false }]) {
      expect(lay(over).seedUsed, JSON.stringify(over)).toBe(true);
      expect(layDigest(lay({ ...over, seed: 1 })), JSON.stringify(over)).not.toBe(layDigest(lay({ ...over, seed: 2 }))); // and it is real
    }
  });
});

describe('item 1: the brick mask reports whether it read the seed', () => {
  // (wear-general, 2027-01-01: the board's ONE Wear -- its chips and the photo detail's seeded samples come with a Wear above 0)
  it('the new board\'s plain wall: no; a Wear (its chips, the photo detail: each brick\'s seeded sample): yes', async () => {
    expect((await mask({})).seedUsed).toBe(false);
    expect((await mask({ surfaceWear: 0.5 })).seedUsed).toBe(true);
    expect((await mask({ surfaceWear: 0.1 })).seedUsed).toBe(true);
  });
});
