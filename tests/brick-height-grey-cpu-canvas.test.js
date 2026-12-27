// The brick height-grey encode keeps its small canvas on the CPU (Surface test node trace, 2026-12-26: on batch-1226q
// ~99 % of the 'brick-height-greys' repaint was toDataURL waiting on Chrome's GPU process (CommandBufferProxyImpl::
// WaitForGetOffset; DoReadbackARGBImagePixels + the screen swap), 330 ms vs 2 ms with willReadFrequently -- the lay
// group's 250 ms repaint budget). A GPU-backed 2D canvas must not come back: the encoder asks for a CPU one.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { canvasEncode } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-height-grey.js';

describe('canvasEncode: CPU-backed canvas (no GPU readback in the repaint)', () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks getContext('2d') with willReadFrequently: true", () => {
    const calls = [];
    const ctx = { putImageData: () => {} };
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      if (tag !== 'canvas') return realCreate(tag);
      return { width: 0, height: 0, getContext: (...a) => { calls.push(a); return ctx; }, toDataURL: () => 'data:image/png;base64,AA==' };
    });
    if (typeof globalThis.ImageData === 'undefined') {
      vi.stubGlobal('ImageData', class { constructor(d, w, h) { this.data = d; this.width = w; this.height = h; } });
    }
    const url = canvasEncode(new Uint8ClampedArray(4 * 2 * 3), 2, 3);
    expect(url).toBe('data:image/png;base64,AA==');
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('2d');
    expect(calls[0][1]).toMatchObject({ willReadFrequently: true });
  });
});
