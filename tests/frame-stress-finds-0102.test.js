/**
 * What the frame stress sweep of 2027-01-02 found on main (tools/frame-stress, 24,279 lays), laid through the sweep's own path.
 *
 *  1. SLOW: the level seam at a short side (contour-bands.js levelSeamsAtShortSides) tries its line at up to a dozen heights, and
 *     each try cut every piece of the frame again and read its bare ground point by point against every piece. MEASURED
 *     template_8 9x12 plain_soldier_1 at 1 in, 4 courses: 7.4 s (0.3 s the day before the rule). It now works out only what a
 *     try changed (medialMemo) and stops reading once a try has failed: 0.36 s, and 8,557 lays compared piece for piece are the same.
 *     MEASURED against the same courses as headers: 330 times before, about 10 now. The limit is a RATIO to another lay of the same page, never a number of seconds (a loaded PC slows both).
 *  2. A BRICK LAID TWICE: template_8 9x12 corbelled_cornice_quoin, one 0.22 sq in voussoir on top of itself (coverLostGround).
 */
import { describe, it, expect } from 'vitest';
import { loadApp, layCase, checkLay, caseTitle } from '../tools/frame-stress/lib.mjs';

const app = await loadApp();
const lay = (c) => layCase(app, { id: 'find', axis: 'find', size: null, ...c });
const fastest = (c, n = 3) => Math.min(...Array.from({ length: n }, () => lay(c).ms));

describe('frame stress sweep, 2027-01-02', () => {
  it('a soldier frame with a level seam takes no more than a few times what the same courses take as headers', () => {
    const soldier = { tpl: 'template_8', board: [9, 12], preset: 'plain_soldier_1', size: 1, rows: 4 };
    fastest(soldier, 1); // (warm)
    const a = fastest(soldier), b = fastest({ ...soldier, preset: 'plain_header_1' });
    expect(a / b, `${Math.round(a)} ms against ${Math.round(b)} ms`).toBeLessThan(60);
  }, 90000);

  it('no brick is laid on top of another where a corner stone took its ground', () => {
    const c = { tpl: 'template_8', board: [9, 12], preset: 'corbelled_cornice_quoin', size: null };
    const full = { id: 'find', axis: 'find', ...c }; full.title = caseTitle(full);
    const found = checkLay(app, full, lay(c)).found.filter((f) => f.cause === 'overlap').map((f) => f.note);
    expect(found).toEqual([]);
  });
});
