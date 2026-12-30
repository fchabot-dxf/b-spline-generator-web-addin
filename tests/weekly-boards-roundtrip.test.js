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
  params: { seed: 777, noiseType: 'stone', symmetry: 'x' },
  bricks: { wall: 'none', framePreset: 'plain_soldier_1', size: { frame: 1 }, finish: 'new', corners: null, seed: 10 } };

describe.skipIf(!existsSync(CHROME))('weekly boards: a recipe round-trips through the app (real browser)', () => {
  it('the saved project loads back in a fresh page and builds identically', async () => {
    const out = mkdtempSync(path.join(os.tmpdir(), 'weekly-roundtrip-'));
    const h = await openHarness();
    try {
      const f = await h.buildBoard(RECIPE, { out, quality: 'preview', verify: true, file: 'rt' });
      expect(f.pageErrors).toEqual([]);
      expect(f.settings).toMatchObject({ widthIn: 4, heightIn: 6, noiseType: 'stone', frameTemplate: 'template_1' });
      expect(f.settings.bricks).toMatchObject({ framePreset: 'plain_soldier_1', finish: 'new' });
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
});
