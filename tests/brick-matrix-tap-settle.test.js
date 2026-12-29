/** The matrix's real tap (tools/brick-matrix/tap-settle.mjs): measured a rendered frame apart until it stops moving, so a
 *  press never lands on the frame before the page's scroll (batch-1227f, layout "Toggle clear ... Pixel": the + menu read HIDDEN). */
import { describe, it, expect } from 'vitest';
import { settleTarget } from '../tools/brick-matrix/tap-settle.mjs';

/** A page whose target is where the OLD frame had it for the first reads, then where the scrolled frame puts it. */
const pageSeq = (reads) => { const seen = []; let i = 0; return { seen, measure: async (first) => { seen.push(first); return reads[Math.min(i++, reads.length - 1)]; } }; };

describe('settleTarget', () => {
  it('never taps the first read of a page that is still a frame behind its scroll', async () => {
    // the + at 146 in the frame before the scroll, at 130 in the frame after it (the 119 -> 8 scroll of the layout group)
    const p = pageSeq([{ x: 366, y: 146 }, { x: 366, y: 130 }, { x: 366, y: 130 }]);
    const at = await settleTarget(p.measure);
    expect(at).toEqual({ x: 366, y: 130 });
  });
  it('asks the page to scroll on the first measure only, so a later read cannot move the target again', async () => {
    const p = pageSeq([{ x: 1, y: 1 }, { x: 1, y: 1 }]);
    await settleTarget(p.measure);
    expect(p.seen[0]).toBe(true);
    expect(p.seen.slice(1).every((f) => f === false)).toBe(true);
  });
  it('a target that goes missing or gets covered while settling is reported as such, never tapped', async () => {
    expect(await settleTarget(pageSeq([{ x: 1, y: 1 }, { miss: 'COVERED by artTabsHead' }]).measure)).toEqual({ miss: 'COVERED by artTabsHead' });
    expect(await settleTarget(pageSeq([{ miss: 'MISSING' }]).measure)).toEqual({ miss: 'MISSING' });
  });
  it('a target that never settles ends after the declared tries with its last read', async () => {
    let n = 0;
    const at = await settleTarget(async () => ({ x: ++n, y: 0 }), { tries: 3 });
    expect(at).toEqual({ x: 4, y: 0 });
  });
});
