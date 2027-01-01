// @vitest-environment node
/**
 * Weekly boards (tools/weekly-boards/harness.mjs), the REAL app round trip: a recipe built headless (serve.py + Chrome, as the
 * repro probes) gives a project from the app's own Save serializer that, loaded back in a FRESH page through the Load path,
 * builds the same carved heights and the same 3D mesh, and saves back to the same board settings. One small board, preview
 * grid (the round trip does not depend on the grid), bricks on, so the drawing's brick layers travel through the save too.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openHarness } from '../tools/weekly-boards/harness.mjs';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const RECIPE = { name: 'weekly roundtrip test', base: 'new', seed: 4242, board: { widthIn: 4, heightIn: 6 }, frame: 'template_1',
  params: { seed: 777, noiseType: 'stone', symmetry: 'x', carveZ: 1.25 },
  bricks: { wall: 'none', framePreset: 'plain_soldier_1', size: { frame: 1 }, wear: 0.5, corners: null, seed: 10 } };

describe.skipIf(!existsSync(CHROME))('weekly boards: a recipe round-trips through the app (real browser)', () => {
  it('the saved project loads back in a fresh page and builds identically', async () => {
    const out = mkdtempSync(path.join(os.tmpdir(), 'weekly-roundtrip-'));
    const h = await openHarness();
    try {
      const f = await h.buildBoard(RECIPE, { out, quality: 'preview', verify: true, file: 'rt' });
      expect(f.pageErrors).toEqual([]);
      expect(f.settings).toMatchObject({ widthIn: 4, heightIn: 6, noiseType: 'stone', frameTemplate: 'template_1' });
      expect(f.settings.bricks).toMatchObject({ framePreset: 'plain_soldier_1', wear: 0.5 }); // (the board's one Wear: the Finish row is gone)
      // Fred's rules on the BUILT board: frame bars on, the measured thickness within 1.25 in
      expect(f.settings.frameBars).toBe(true);
      expect(f.thickness.measuredIn).toBeGreaterThan(1);
      expect(f.thickness.measuredIn).toBeLessThanOrEqual(1.25);
      expect(f.ruleViolations).toEqual([]);
      expect(f.hash.heights).toMatch(/^\d+:[0-9a-f]+$/);
      expect(f.roundTrip.reloaded).toEqual(f.hash); // the same carved heights and 3D mesh
      expect(f.roundTrip.sameBuild).toBe(true);
      // the board's settings come back exactly; only the re-serialised drawing may differ (the editor's own UI attributes)
      expect(f.roundTrip.projectDiff.filter((k) => k !== 'P.editorSvg')).toEqual([]);
      expect(f.roundTrip.ok).toBe(true);
      expect(JSON.parse(readFileSync(path.join(out, 'rt.facts.json'), 'utf8')).roundTrip.ok).toBe(true);
    } finally {
      h.close();
      rmSync(out, { recursive: true, force: true });
    }
  }, 300000);

  // MEASURED 2026-12-29 (week seed 20261230, idea 7): raised brick accents stood 1.2686 in at carve depth 1.25 -- the build
  // fits the board back under Fred's 1.25 in by lowering its carve depth, and the recipe in the facts is the one that builds it
  it('a board whose bricks stand above 1.25 in is fitted back under it', async () => {
    const out = mkdtempSync(path.join(os.tmpdir(), 'weekly-thickness-'));
    const h = await openHarness();
    const R = { name: 'weekly thickness test', base: 'new', seed: 1451791458, board: { widthIn: 5.5, heightIn: 10 }, frame: 'template_19',
      params: { seed: 59103, noiseType: 'honeycombRock', symmetry: 'none', carveZ: 1.25, scale: 4.6, peakShape: 1.25, density: 0.74, clustering: 0.08, mapZoom: 1.1 },
      bricks: { wall: 'none', framePreset: 'plain_header_3', size: { wall: 1, frame: 1 }, wear: 0, corners: null, seed: 950303 } };
    try {
      const f = await h.buildBoard(R, { out, quality: 'preview', verify: false, file: 'th' });
      expect(f.thicknessFit.length).toBeGreaterThan(0);
      expect(f.thicknessFit[0].measuredIn).toBeGreaterThan(1.25);
      expect(f.thickness.measuredIn).toBeLessThanOrEqual(1.25);
      expect(f.ruleViolations).toEqual([]);
      expect(f.recipe.params.carveZ).toBe(f.thickness.carveZ);
      expect(f.recipe.params.carveZ).toBeLessThan(1.25);
    } finally {
      h.close();
      rmSync(out, { recursive: true, force: true });
    }
  }, 300000);
});
