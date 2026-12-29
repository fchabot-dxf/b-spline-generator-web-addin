/**
 * Bricks speed (2026-12-29; MEASURED in the page, phone rig CPU x4): a brick colour pick rasterized the 3D drape TWICE,
 * the same SVG -- once from main/app-init.js's BRICK_PALETTE_CHANGED listener, at once, then from the commit's change
 * pipeline (its remask step), after the masks -- and applied two textures (the frame made again for each). A palette
 * change (brick-panel.js _paletteChanged, its only sender) commits first, and that commit repaints the drape: the event
 * itself draws nothing.
 *
 * vi.mock stands in for the engine / mask / editor modules (tests/boot-restore-one-build.test.js's harness): what is under
 * test is the WIRING initApp sets up.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({
  rebuild: vi.fn(async () => {}),
  whenRebuildIdle: vi.fn(async () => {}),
  scheduleRebuild: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  refreshAllStampMasks: vi.fn(async () => {}),
  updateStampMasks: vi.fn(async () => true),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/index.js', () => ({
  VectorEditor: class { initEditor() {} open() {} },
}));

import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { initApp } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { BRICK_PALETTE_CHANGED } from '../bspline-frame-builder/b-spline-gen/html/core/bricks/palette.js';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('a palette change draws the drape once (through its commit), never from the event too', () => {
  it('after initApp, BRICK_PALETTE_CHANGED alone rasterizes no drape', async () => {
    localStorage.clear();
    P.editorSvg = '';
    const own = { _drapeTexture: null, buildDrapeTexture: vi.fn(async () => ({ dispose() {} })), setDrapeTexture: vi.fn() };
    // every other preview method initApp calls: a no-op (what is counted is the drape's)
    const preview = new Proxy(own, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' && /^[a-z]/.test(k) ? () => {} : undefined) });
    initApp(preview, () => {});
    for (let i = 0; i < 5; i++) await flush();
    // an editor with a coloured brick on it: a drape the listener would draw
    window.svgEditor = { save: () => '<svg xmlns="http://www.w3.org/2000/svg"><g id="Layer 1" data-layer-id="0"><polygon points="0,0 1,0 1,1" fill="#a33" data-layer="0"/></g></svg>', _layers: [{ id: '0', visible: true, carve: true }] };
    own.buildDrapeTexture.mockClear(); own.setDrapeTexture.mockClear();
    document.dispatchEvent(new CustomEvent(BRICK_PALETTE_CHANGED));
    for (let i = 0; i < 5; i++) await flush();
    expect(own.buildDrapeTexture).not.toHaveBeenCalled();
    expect(own.setDrapeTexture).not.toHaveBeenCalled();
    window.svgEditor = undefined;
  });
});
