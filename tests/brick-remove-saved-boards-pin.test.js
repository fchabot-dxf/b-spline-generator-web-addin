/**
 * Fred 2026-12-28 (the Remove tool; AGENTS.md §3): a SAVED board -- no removal records -- draws byte-identical. The Remove tool
 * filters each element's bricks by its records at draw time (core/bricks/height-records.js splitRemoved) and keeps the removed
 * polygons on the element's grout node (data-grout-removed); with no record nothing of that may change: the same pieces, the
 * same grout paths, no new attribute. The digests were taken on the code BEFORE the tool (origin/batch-1228a 4a610152, PIN=1
 * there writes them) through the editor's own lay (runBricks) and the strokes' own redraw (forceRegenerateOwnedBrickElements),
 * over the drawn SVG with the random element ids replaced by their order of appearance.
 * batch-1228c: re-taken on origin/main 014d9e52's code + the merged branches before this one (cbe91803, still no Remove tool):
 * main's own brick drawing moved after 4a610152; the merged code with the tool draws those digests byte for byte.
 * Then brick-type-everywhere's new setting (wallStoneSetId, null on these boards) joins each element's data-brick-settings
 * record: the drawn SVG with that key taken out is byte-identical to the digests before (measured 46defd83 vs 743e2ebf).
 * And ornament-tiles' frameOrnamentProfile / frameOrnamentRelief (null) the same way (measured 2f0b1b65 vs 465671fb).
 * settings-overlap (one Accent lift): DEFAULT accent / brushAccent no longer carry levelIn, so the record loses
 * "levelIn":0.0625 twice; the base SVG with those keys taken out is byte-identical to the branch's (measured, all 4 boards).
 * ornament-families (2026-12-31): each frame / arch piece carries its editor-only data-brick-ornament-role and the record a
 * frameOrnaments (null); the branch's SVG with those taken out matched the old digests on all 4 boards (measured), re-taken.
 * bricks-ui-cleanup item 14 (2027-01-01): DEFAULT no longer carries invert (the Height is signed), so each record loses
 * "invert":false; with it put back after reliefIn the SVG matched the old digests on all 4 boards (measured), re-taken.
 * wear-general (Fred 2027-01-01): DEFAULT's wear fields changed (surfaceStyle / wearIn gone, surfaceWear 0.5 -> 0) and the
 * data-brick-settings record carries DEFAULT's keys, so the record's text changed (seen in the drawn SVG); no lay code changed
 * on that branch, re-taken.
 * batch-0101d (0101b Edge removal + 0101c wear-general merged; AGENTS.md 3): re-taken. Measured against origin/main's base 56f156a0 with the
 * data-brick-settings text taken out (and again with groutPaint / wear / surface / finish / paintInsetIn keys dropped from it): the
 * drawn SVG of all 4 boards is byte-identical (same pieces, same paths) except the grout node's data-grout-inset="0" attribute,
 * which went with the grout paint Edge (DEFAULT.groutPaint.paintInsetIn removed). So frame-stress-fixes moved none of these boards;
 * only DEFAULT's keys in the record and that one attribute changed.
 * bricks-ui-cleanup merged with batch-0101f (2027-01-01): re-taken -- with "invert":false put back after reliefIn, the SVG of all
 * 4 boards equals batch-0101f's digests (measured); only the record lost that key.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { HEAVY_TEST_MS } from './heavy-test-timeout.js';

vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/editor-commit.js', () => ({ commitEdit: vi.fn() }));

import { PIN_BOARDS, layBoard, canonSvg, fnv } from './brick-remove-boards.js';

const FIXTURE = 'tests/fixtures/brick-remove-saved-boards.json';

describe('the Remove tool: a saved board (no removal records) draws byte-identical', () => {
  it('Wall + Frame, arch, wall-only and strokes boards: the drawn SVG digests taken before the tool', () => {
    const now = {};
    for (const id of Object.keys(PIN_BOARDS)) {
      const { ed } = layBoard(id);
      const svg = canonSvg(ed);
      expect(svg).not.toContain('data-grout-removed');
      now[id] = `${ed._sketchLayer.node.querySelectorAll('[data-brick-gen="1"]').length}#${fnv(svg)}`;
    }
    if (process.env.PIN === '1') { writeFileSync(FIXTURE, JSON.stringify(now, null, 1)); return; }
    const pinned = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    expect(Object.keys(pinned)).toEqual(Object.keys(PIN_BOARDS));
    expect(now).toEqual(pinned);
  }, HEAVY_TEST_MS);
});
