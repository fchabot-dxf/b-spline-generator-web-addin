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

function fakePreview() {
  return {
    _drapeTexture: null,
    buildDrapeTexture: vi.fn(async () => ({ userData: {}, dispose: vi.fn() })),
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

  it('the drape canvas readback runs only where its line is read (the add-in, or the DRAPE debug category)', () => {
    expect(drapeProbeWanted()).toBe(false);
    globalThis.adsk = { fusionSendData: () => {} };
    try { expect(drapeProbeWanted()).toBe(true); } finally { delete globalThis.adsk; }
  });
});
