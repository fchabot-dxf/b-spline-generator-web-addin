// @vitest-environment node
/**
 * Weekly boards (tools/weekly-boards/harness.mjs), the REAL app round trip: a recipe built headless (serve.py + Chrome, as the
 * repro probes) gives a project from the app's own Save serializer that, loaded back in a FRESH page through the Load path,
 * builds the same carved heights and the same 3D mesh, and saves back to the same board settings. One small board, preview
 * grid (the round trip does not depend on the grid), bricks on, so the drawing's brick layers travel through the save too, and one
 * Vector item (Fred's content rule: every board carries content).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openHarness } from '../tools/weekly-boards/harness.mjs';
import { placedContent, CONTENT_PICK } from '../tools/weekly-boards/recipes.js';
import { resolveMeshModels } from '../tools/weekly-boards/mesh-pick.js';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const RECIPE = { name: 'weekly roundtrip test', base: 'new', seed: 4242, board: { widthIn: 6, heightIn: 9 }, frame: 'template_1',
  params: { seed: 777, noiseType: 'stone', symmetry: 'x', carveZ: 1.25 },
  bricks: { wall: 'none', framePreset: 'plain_soldier_1', size: { frame: 1 }, finish: 'new', corners: null, seed: 10 } };
// Fred's content rule (rules.json content): the board carries one item, a Vector star (offline: no download), placed as the generator does
RECIPE.content = [placedContent(RECIPE, { content: 'vector-shape', shape: 'star', spot: 'centre', scale: 0.85, seat: 'smooth' })];

describe.skipIf(!existsSync(CHROME))('weekly boards: a recipe round-trips through the app (real browser)', () => {
  it('the saved project loads back in a fresh page and builds identically', async () => {
    const out = mkdtempSync(path.join(os.tmpdir(), 'weekly-roundtrip-'));
    const h = await openHarness();
    try {
      const f = await h.buildBoard(RECIPE, { out, quality: 'preview', verify: true, file: 'rt' });
      expect(f.pageErrors).toEqual([]);
      expect(f.settings).toMatchObject({ widthIn: 6, heightIn: 9, noiseType: 'stone', frameTemplate: 'template_1' });
      expect(f.settings.bricks).toMatchObject({ framePreset: 'plain_soldier_1', finish: 'new' });
      // Fred's rules on the BUILT board: frame bars on, the measured thickness within 1.25 in
      expect(f.settings.frameBars).toBe(true);
      expect(f.thickness.measuredIn).toBeGreaterThan(1);
      expect(f.thickness.measuredIn).toBeLessThanOrEqual(1.25);
      expect(f.ruleViolations).toEqual([]);
      // the content is on the board (it changed the heights) and travels through the save
      expect(f.features.draw).toBe(1);
      expect(f.contentMeasures).toHaveLength(1);
      expect(f.contentMeasures[0].gridCells).toBeGreaterThan(0);
      // the read rule: under 2 x the hills it is seated Flat emboss, and the recipe in the facts says so
      const m0 = f.contentMeasures[0];
      expect(m0.signalOverHills >= CONTENT_PICK.readOverHills || m0.seat === 'flat', JSON.stringify(m0)).toBe(true);
      if (m0.reseated) expect(f.recipe.content[0].seat).toBe('flat');
      expect(f.thickness.frameBarsZ).not.toBeNull();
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
      bricks: { wall: 'none', framePreset: 'plain_header_3', size: { wall: 1, frame: 1 }, finish: 'new', corners: null, seed: 950303 },
      content: [], contentNone: true }; // an explicit 'none' (Fred's rule allows it, rarely): the thickness fit is the bricks' alone
    try {
      const f = await h.buildBoard(R, { out, quality: 'preview', verify: false, file: 'th' });
      expect(f.thickness.frameBarsZ).not.toBeNull();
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

  // MEASURED 2026-12-30 (Ally, week 20261231): every Mesh board read 1.26..2.59 in thick -- the just-inserted model's placement
  // ghost and gizmo were measured as the board, and the thickness fit then flattened the hills (carve depth 1.25 -> 0.09) -- and
  // standing models came out a few cells wide. Now: overlays are never the board, and the Mesh is sized by its footprint.
  // Needs the Smithsonian's 3D files (downloaded in Node with the tool's user agent, cached in the test's folder).
  it('a Mesh board keeps its carve depth (no flattened hills) and its model reads at least minSizeIn across', async () => {
    const out = mkdtempSync(path.join(os.tmpdir(), 'weekly-mesh-'));
    const h = await openHarness({ cacheDir: path.join(out, 'mesh-cache') });
    const base = { name: 'weekly mesh test', base: 'new', seed: 99, board: { widthIn: 7.5, heightIn: 10.5 }, frame: 'template_15',
      params: { seed: 4321, noiseType: 'simplex', symmetry: 'none', carveZ: 1.25 }, bricks: null };
    const item = { ...placedContent(base, { content: 'mesh-library', spot: 'centre', scale: 0.85 }), model: null, modelSeed: 1234567 };
    const [R] = await resolveMeshModels([{ ...base, content: [item] }]);
    try {
      // a tuning swap picks its new model as generate.mjs does
      const resolve = async (next) => { const [x] = await resolveMeshModels([next]); return x.contentDropped ? null : x; };
      const f = await h.buildBoard(R, { out, quality: 'preview', verify: false, file: 'mesh', resolve });
      expect(f.thicknessFit).toEqual([]);
      expect(f.thickness.carveZ).toBe(1.25);
      expect(f.thickness.measuredIn).toBeLessThanOrEqual(1.25);
      const m = f.contentMeasures[0];
      expect(m.gridCells).toBeGreaterThan(0);
      // the minimum on the SHORT side too (Ally rerun 2026-12-30: a goat 1.20 x 0.09 in), the model in its best pose
      expect(Math.min(...m.extentIn), JSON.stringify(m)).toBeGreaterThanOrEqual(CONTENT_PICK.minSizeIn);
      expect(['inserted', 'layFlat']).toContain(m.footprint.pose);
      expect(f.thinSpots.through).toBe(0);
      expect(f.ruleViolations).toEqual([]);
    } finally {
      h.close();
      rmSync(out, { recursive: true, force: true });
    }
  }, 300000);
});
