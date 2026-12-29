/**
 * BRICKS SPEED (Fred 2026-12-28; MEASURED, phone rig CPU x4: every brick commit re-rasterized the drape -- a 2048 px canvas,
 * then a full readback for a log line nobody reads on the web -- 80-130 ms, though a Height / Wear / grout-cut tap moves no
 * colour): main/app-init.js refreshDrape keeps the texture shown while the drape SVG and its size are the same; a drape that
 * can wait on a font or an outside load is drawn again every time, as before.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const drape = vi.hoisted(() => ({ svg: '<svg><rect fill="#a33"/></svg>' }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/preview/drape-svg.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildDrapeSvg: () => drape.svg };
});

import { refreshDrape } from '../bspline-frame-builder/b-spline-gen/html/main/app-init.js';
import { drapeProbeWanted } from '../bspline-frame-builder/b-spline-gen/html/core/preview/index.js';

/** The app's texture shape (MEASURED 2026-12-29 in the page: its three.js CanvasTexture has NO userData -- a mock that
 *  had one hid that the keep never worked in the app). */
const realTexture = () => ({ dispose: vi.fn() });
function fakePreview() {
  return {
    _drapeTexture: null,
    buildDrapeTexture: vi.fn(async () => realTexture()),
    setDrapeTexture: vi.fn(function (t) { this._drapeTexture = t || null; }),
  };
}
beforeEach(() => { window.svgEditor = { save: () => '<svg/>', _layers: [] }; drape.svg = '<svg><rect fill="#a33"/></svg>'; });
afterEach(() => { delete window.svgEditor; });

describe('refreshDrape keeps the texture while the drape is the same', () => {
  it('the same drape SVG again: no new raster, the shown texture set again; a new colour: drawn again', async () => {
    const p = fakePreview();
    await refreshDrape(p);
    const first = p._drapeTexture;
    await refreshDrape(p);
    expect(p.buildDrapeTexture).toHaveBeenCalledTimes(1);
    expect(p.setDrapeTexture).toHaveBeenCalledTimes(2);
    expect(p._drapeTexture).toBe(first); // (setDrapeTexture disposes only a DIFFERENT texture)
    drape.svg = '<svg><rect fill="#3a3"/></svg>';
    await refreshDrape(p);
    expect(p.buildDrapeTexture).toHaveBeenCalledTimes(2);
    expect(p._drapeTexture).not.toBe(first);
  });

  it('text, an image or an outside url(): drawn every time (a font or a load can change the raster)', async () => {
    for (const svg of ['<svg><text>A</text></svg>', '<svg><image href="x.png"/></svg>', '<svg><rect fill="url(http://x/p)"/></svg>']) {
      drape.svg = svg;
      const p = fakePreview();
      await refreshDrape(p); await refreshDrape(p);
      expect(p.buildDrapeTexture, svg).toHaveBeenCalledTimes(2);
    }
    drape.svg = '<svg><rect fill="url(#grout)"/></svg>'; // a reference inside the drape: kept
    const p = fakePreview();
    await refreshDrape(p); await refreshDrape(p);
    expect(p.buildDrapeTexture).toHaveBeenCalledTimes(1);
  });

  // 2026-12-29 (MEASURED, phone rig: a colour pick rasterized the same drape twice and applied two textures -- the frame
  // made again for each): the same drape asked for twice, one after the other, is drawn and applied ONCE
  it('one colour pick = one drape apply: the same drape twice -> one raster, one new texture set', async () => {
    const p = fakePreview();
    drape.svg = '<svg><rect fill="#333"/></svg>';
    await refreshDrape(p); // the palette's own repaint (or the commit's) ...
    await refreshDrape(p); // ... and the other one, on the same drape
    expect(p.buildDrapeTexture).toHaveBeenCalledTimes(1);
    const newTextures = new Set(p.setDrapeTexture.mock.calls.map(([t]) => t));
    expect(newTextures.size).toBe(1);
  });

  // review R2 (2026-12-28): two refreshes in flight (two quick colour picks) -- the OLDER raster finishing last set its
  // texture over the newer one, so the 3D showed the previous colour until the next commit
  it('an older refresh finishing last never sets its texture over the newer one (and disposes it)', async () => {
    const p = fakePreview();
    const pending = [];
    p.buildDrapeTexture = vi.fn(() => new Promise((res) => pending.push(res)));
    drape.svg = '<svg><rect fill="#a33"/></svg>';
    const a = refreshDrape(p);
    drape.svg = '<svg><rect fill="#3a3"/></svg>';
    const b = refreshDrape(p);
    // (batch-1228c: refreshDrape first awaits the back's own drape -- back-features' syncBackDrape -- so both rasters start a
    // microtask later; the race below is the same)
    await vi.waitFor(() => expect(pending.length).toBe(2));
    const texA = realTexture(), texB = realTexture();
    pending[1](texB); await b;
    pending[0](texA); await a;
    expect(p._drapeTexture).toBe(texB);
    expect(p.setDrapeTexture).not.toHaveBeenCalledWith(texA);
    expect(texA.dispose).toHaveBeenCalled();
  });

  it('the drape canvas readback runs only where its line is read (the add-in, or the DRAPE debug category)', () => {
    expect(drapeProbeWanted()).toBe(false);
    globalThis.adsk = { fusionSendData: () => {} };
    try { expect(drapeProbeWanted()).toBe(true); } finally { delete globalThis.adsk; }
  });
});
