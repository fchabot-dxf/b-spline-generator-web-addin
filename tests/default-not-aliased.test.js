/**
 * core/state.js P was `{ ...DEFAULT }`, a SHALLOW copy: a fresh board's P.brickSettings / filterTweaks / lists were DEFAULT's own
 * objects, so editing the board wrote through into DEFAULT. Then (1) a loaded older board's missing key was filled from the
 * EDITED DEFAULT (main/snapshot-manager.js applySnapshot 'load': AGENTS.md rule 3) and (2) a panel Reset restored the edited value.
 * Real state.js + snapshot-manager.js (heavy siblings mocked as tests/panel-reset.test.js does).
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn(), sculptClear: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/terrain.js', () => ({ resolveGrid: vi.fn(() => ({ nx: 10, nz: 10 })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', () => ({
  runMigrations: vi.fn(),
  editorRestoreSvg: vi.fn(() => ''),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';

const NESTED = Object.keys(DEFAULT).filter((k) => DEFAULT[k] && typeof DEFAULT[k] === 'object');

describe('a fresh P never shares an object with DEFAULT', () => {
  it('no nested value of P is DEFAULT\'s own', () => {
    expect(NESTED).toContain('brickSettings');
    for (const k of NESTED) expect(P[k]).not.toBe(DEFAULT[k]);
  });

  it('editing P.brickSettings and P.filterTweaks leaves DEFAULT unchanged', () => {
    const before = JSON.stringify(DEFAULT);
    P.brickSettings.zzProbeKey = 123;
    P.filterTweaks.zzProbeKey = 456;
    P.stampLayers.push({ zz: 1 });
    const leaked = JSON.stringify(DEFAULT) !== before;
    delete P.brickSettings.zzProbeKey; delete P.filterTweaks.zzProbeKey; P.stampLayers.pop();
    expect(leaked).toBe(false);
  });

  it('a loaded board without brickSettings gets DEFAULT\'s, not the session\'s edit (AGENTS.md rule 3)', async () => {
    const pristine = JSON.stringify(DEFAULT.brickSettings);
    P.brickSettings.zzProbeKey = 123; // an edit on the fresh board
    await applySnapshot({ P: { widthIn: 10 } }, null, { source: 'load' });
    expect(JSON.stringify(P.brickSettings)).toBe(pristine);
    expect(JSON.stringify(DEFAULT.brickSettings)).toBe(pristine);
  });
});
