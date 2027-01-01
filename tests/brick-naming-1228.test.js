/**
 * Four naming fixes (owner 2026-12-28, via the advisor; labels only -- every id, key and stored field is what it was, so a saved
 * board lays exactly as before). Labels come from core/frame-labels.js UI_LABELS:
 *  1. Lift: the Brick frame's row reads "Frame lift (in)"; the stroke bar's reads "Stroke lift (in)", "0 = a plain stroke" a hint.
 *  2. Rustic -> "Uneven lengths" (it varies brick LENGTHS in a course + a small jitter); since general-size (2027-01-01) ONE
 *     board-wide row in General (brickUnevenRow), no layer copy.
 *  3. "Pick bricks" -> "Pick accent bricks": the Wall tool and an Accent row's button.
 *  4. Height: ONE control, in the feature block (all brick layers); none in a layer's section (main app card + editor: the
 *     sections are one table, main/brick-tab-sections.js). Already one on origin/bricks-regroup (the regroup moved it): pinned.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { UI_LABELS } from '../bspline-frame-builder/b-spline-gen/html/core/frame-labels.js';
import { BRICK_TAB_SECTIONS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-tab-sections.js';
import { BRICK_SUB_TOOLS } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const doc = new DOMParser().parseFromString(`<!DOCTYPE html><html>${BODY}</html>`, 'text/html'); // the body only: no stylesheet fetch
const labelOf = (rowId) => doc.getElementById(rowId)?.querySelector('label')?.textContent.trim();

describe('the renamed rows', () => {
  it('1. Frame lift / Stroke lift, the plain-stroke note a hint under it', () => {
    expect([UI_LABELS.liftIn, UI_LABELS.strokeLift, UI_LABELS.strokeLiftHint]).toEqual(['Frame lift (in)', 'Stroke lift (in)', '0 = a plain stroke']);
    expect(labelOf('brickLevelRow_frame')).toBe('Frame lift (in)');
    expect(labelOf('brickRaisedLevelRow')).toBe('Stroke lift (in)');
    expect(doc.querySelector('#brickRaisedLevelRow [data-ui-label="strokeLiftHint"]')?.textContent).toBe('0 = a plain stroke');
  });
  it('2. Uneven lengths, the board\'s one row (was Rustic; general-size 2027-01-01: no layer copies)', () => {
    expect(UI_LABELS.unevenLengths).toBe('Uneven lengths');
    expect(labelOf('brickUnevenRow')).toBe('Uneven lengths');
    for (const id of ['brickRusticRow_wall', 'brickRusticRow_frame', 'brickRusticRow_brush']) expect(doc.getElementById(id), id).toBeNull();
    expect(HTML).not.toMatch(/>Rustic</);
  });
  it('3. Pick accent bricks: the Wall tool (the Accent rows build their button from the same label)', () => {
    expect(UI_LABELS.pickAccentBricks).toBe('Pick accent bricks');
    expect(BRICK_SUB_TOOLS.pick.label).toBe('Pick accent bricks');
  });
  it('4. one Height control, in the feature block only', () => {
    expect(doc.querySelectorAll('#brickReliefHeight').length).toBe(1);
    const tabsWith = Object.entries(BRICK_TAB_SECTIONS).filter(([, d]) => d.sections.some((s) => s.rows.includes('brickReliefHeightRow'))).map(([t]) => t);
    expect(tabsWith).toEqual(['general']);
  });
});
