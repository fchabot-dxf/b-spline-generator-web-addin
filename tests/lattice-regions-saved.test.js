/**
 * Lattice regions (Fred 2026-12-25) -- SAVED BOARDS MUST NOT CHANGE (AGENTS.md 3). The box Lattice panel and the Shape
 * Lattice panel merged into ONE panel with ONE Regenerate that rebuilds the lattice's STORED kind. A saved Board (box),
 * Shape or Frame lattice must:
 *   - load untouched: the panel's init and a layers-changed event neither regenerate nor move a piece (and write nothing
 *     main did not: main's own in-memory "offset from frame by default" flag on a Board lattice, which a Board ignores);
 *   - Regenerate to the SAME pieces as main regenerated it with its own tool.
 * The pins (piece count + FNV hash of the sorted pieces, ids left out) were measured on origin/main 2f813d98 with this same
 * fixture (tests/lattice-pin-scenario.js): main pressed #latticeGenerate (box panel) for the Board lattice and
 * #shapeLatticeGenerate for Shape / Frame; here the one #shapeLatticeGenerate does all three.
 * The new-lattices-stamped default (item 6) is declared in app-init.js MIGRATIONS 'lattice-new-stamped': it writes nothing.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { savedLatticeBoard, digest, seededRandom, settle } from './lattice-pin-scenario.js';
import { initShapeLatticeProperties } from '../bspline-frame-builder/b-spline-gen/html/editor/properties-shape-lattice.js';
import { MIGRATIONS } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { setPaintScheduler } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';

// measured on origin/main 2f813d98 (saved = as the board was saved; regen = after its own tool's Regenerate, seeded)
const PINS = {
  box: { saved: { count: 38, hash: '618f72f0' }, regen: { count: 38, hash: '30f69c4a' } },
  shape: { saved: { count: 48, hash: '8188a674' }, regen: { count: 63, hash: 'c0ac0780' } },
  frame: { saved: { count: 57, hash: '091b9d79' }, regen: { count: 66, hash: '12cd77ab' } },
};
const realRandom = Math.random;
afterEach(() => { Math.random = realRandom; setPaintScheduler(null); delete window.svgEditor; });

describe('saved lattices load and regenerate exactly as on main', () => {
  for (const kind of Object.keys(PINS)) {
    it(`${kind}: loading leaves the pieces and the pattern as saved; Regenerate = main's own tool's result`, async () => {
      const { editor, owner } = await savedLatticeBoard(kind);
      expect(digest(editor)).toEqual(PINS[kind].saved);
      const savedJson = JSON.parse(JSON.stringify(owner.pattern));
      // LOAD
      initShapeLatticeProperties(editor);
      document.dispatchEvent(new CustomEvent('editorLayersChanged'));
      await settle();
      expect(digest(editor)).toEqual(PINS[kind].saved);
      const loaded = JSON.parse(JSON.stringify(owner.pattern));
      if (kind === 'box') {
        // main's own behaviour on load (currentPattern: a lattice on a board with a frame offsets from it by default), in
        // memory only -- a Board lattice never reads it; everything else as saved
        expect(loaded.contour.fromFrame.on).toBe(true);
        loaded.contour.fromFrame.on = savedJson.contour.fromFrame.on;
      }
      expect(loaded).toEqual(savedJson);
      // REGENERATE (the one button), same random sequence as the main measurement
      Math.random = seededRandom(31337);
      document.getElementById('shapeLatticeGenerate').click();
      await settle();
      expect(digest(editor)).toEqual(PINS[kind].regen);
      expect(owner.pattern.extent ? owner.pattern.extent.mode : 'board').toBe(kind === 'box' ? 'board' : 'boundary');
    });
  }
  it('the new-lattices-stamped default is declared in MIGRATIONS and writes nothing to a saved board', () => {
    const m = MIGRATIONS.find((x) => x.id === 'lattice-new-stamped');
    expect(m).toBeTruthy();
    expect(m.when({ layers: [] })).toBe(false);
  });
});
