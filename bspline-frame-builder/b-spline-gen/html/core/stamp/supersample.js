/**
 * core/stamp/supersample.js -- the Vector stamp's raster SUPERSAMPLE (Fred 2026-11-30: "fix it for all boards").
 *
 * Measured on Fred's "Tapered Hourglass 7x9 2026-11-23" (one V-bit 90 deg stroke 0.5 in, grid 0.05 in): a layer's SVG
 * was rasterised at ONE pixel per grid point and its distance field read at those same pixels, so the distance (and
 * every profile's depth / fillet that reads it) took only a few discrete values -- terraces about one cell wide, in the
 * app and in Fusion. The mask is now rasterised at `s` pixels per grid cell (s = STAMP_SUPERSAMPLE, lowered per layer
 * only when the buffer would pass STAMP_PIXEL_BUDGET), its distance field built on that finer buffer and read back at
 * the grid points (bilinear between pixels, core/stamp/sdf.js sampleSDF). A finer GRID alone did not fix it; 4x did.
 */
import { COORD_SYSTEM } from '../coords.js';
import { sampleSDF, computeStampSDF } from './sdf.js';

/** Raster pixels per grid cell, each way, for a Vector layer's mask (the declared factor; see the header). */
export const STAMP_SUPERSAMPLE = 4;

/**
 * The most raster pixels one layer's mask buffer may hold. Past it the factor drops for that layer (4 -> 3 -> 2 -> 1,
 * never below 1). 4 M px keeps the finest RESOLUTIONS entry ('Masonry ultra', 0.008 in) on the default 7x9 board at 2x
 * (881 x 1131 grid -> 1762 x 2262 = 3.99 M px, just under the budget; 'Masonry max' 0.011 in is 639 x 821 -> 2.1 M px): about 8 MB of canvas kept between builds (core/stamp/index.js reuses one)
 * and about 33 MB more while a mask builds (the RGBA read-back, the distance transform's Int16 offsets, its Float32
 * field). Only the grid-sized distances are cached.
 */
export const STAMP_PIXEL_BUDGET = 4_000_000;

/** The supersample factor for an nx x nz grid: STAMP_SUPERSAMPLE, lowered until the buffer fits the budget (>= 1). */
export function stampSupersampleFor(nx, nz, factor = STAMP_SUPERSAMPLE, budget = STAMP_PIXEL_BUDGET) {
    let s = Math.max(1, Math.floor(factor));
    while (s > 1 && (nx * s) * (nz * s) > budget) s--;
    return s;
}

/** A layer's mask buffer: { s, bufferW, bufferH } -- nx*s x nz*s pixels. */
export function stampBufferSize(nx, nz, factor, budget) {
    const s = stampSupersampleFor(nx, nz, factor, budget);
    return { s, bufferW: nx * s, bufferH: nz * s };
}

/**
 * The signed distance (inches, + inside) at every grid point, read from a distance field in buffer pixels: grid point
 * (i, j) sits at its own board position (COORD_SYSTEM.gridColToRasterPx / gridRowToRasterPx: column i -> x, row j -> y
 * flipped), sampled bilinearly between the pixel centres around it. Also returns the field's own deepest inside
 * distance in inches (the inscribed radius the profiles read).
 */
export function sampleGridDistances(sdfPx, bufferW, bufferH, nx, nz, widthIn) {
    const inchPerPx = widthIn / bufferW;
    const distIn = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
        const fy = COORD_SYSTEM.gridRowToRasterPx(j, nz, bufferH);
        for (let i = 0; i < nx; i++) {
            const fx = COORD_SYSTEM.gridColToRasterPx(i, nx, bufferW);
            distIn[j * nx + i] = sampleSDF(sdfPx, bufferW, bufferH, fx, fy) * inchPerPx;
        }
    }
    let maxPx = 0;
    for (let k = 0; k < sdfPx.length; k++) if (sdfPx[k] > maxPx) maxPx = sdfPx[k];
    return { distIn, maxInsideIn: maxPx * inchPerPx };
}

/** A rendered layer buffer (canvas RGBA, bufferW x bufferH spanning the board) -> its grid distances: the stamp's
 *  distance field (core/stamp/sdf.js computeStampSDF; `coverage` = its alpha is a plain render's anti-aliasing, not a
 *  blur) read at every grid point. */
export function gridDistancesFromRaster(pixels, bufferW, bufferH, nx, nz, widthIn, coverage = true) {
    return sampleGridDistances(computeStampSDF(pixels, bufferW, bufferH, coverage), bufferW, bufferH, nx, nz, widthIn);
}
