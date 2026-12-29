/**
 * rasterizeSvg — produces a normalized 0..1 alpha mask for one stamp
 * layer from its SVG. The mask is consumed by engine/rebuild.js where
 * it's multiplied by `layerDepth` and added on top of the base terrain.
 *
 * Pipeline:
 *   1. Sanitize the SVG (strip svg.js metadata, normalize fonts).
 *   2. Render to an offscreen canvas of (nx*s, nz*s) -- s = the declared
 *      supersample (core/stamp/supersample.js STAMP_SUPERSAMPLE, lowered
 *      per layer past STAMP_PIXEL_BUDGET).
 *   3. Compute the distance field from the alpha channel (core/stamp/sdf.js
 *      computeStampSDF) and read it at every grid point.
 *   4. For each grid point: ask the active profile module for Z_p,
 *      blend in the fillet outside the boundary, normalize to 0..1
 *      (core/stamp/mask.js buildStampMask).
 *
 * Profile-specific math lives in core/stamp/profiles/<id>.js — adding a
 * new profile means dropping in a file, not editing this loop.
 */
import { dbg } from '../debug.js';
import { fusLog } from '../fusion-bridge.js';
import {
    sanitizeSvgForRaster,
    prepareSvgForRaster,
    renderSvgNative,
    loadCanvg,
} from './render-svg.js';
import { stampBufferSize, gridDistancesFromRaster } from './supersample.js';
import { buildStampMask } from './mask.js';

// Reused offscreen canvas — rasterizeSvg is serialized at the call site
// (stamp-mask-manager.js' generation counter) so a single shared buffer
// is fine.
const stampCanvas = document.createElement('canvas');
const stampCtx = stampCanvas.getContext('2d', { willReadFrequently: true });

// Distance cache: keyed on (svg + blur + grid + supersample), which is
// everything that determines the grid distances. Profile / depth / fillet
// changes don't invalidate this — the per-grid-point loop just re-runs
// with the cached distances, skipping the SVG render + distance sweep.
// Holds only the grid-sized distances (never the supersampled buffer).
// LRU bounded so multi-layer projects don't grow the cache unbounded.
const SDF_CACHE_MAX = 8;
const sdfCache = new Map();

function quickHash(str) {
    let h = 0;
    for (let i = 0, n = str.length; i < n; i++) {
        h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return h;
}

function getCachedSdf(key) {
    if (!sdfCache.has(key)) return null;
    // LRU: re-insert to mark as most-recent.
    const v = sdfCache.get(key);
    sdfCache.delete(key);
    sdfCache.set(key, v);
    return v;
}

function setCachedSdf(key, value) {
    sdfCache.set(key, value);
    while (sdfCache.size > SDF_CACHE_MAX) {
        const oldestKey = sdfCache.keys().next().value;
        sdfCache.delete(oldestKey);
    }
}

/** Empty two-channel mask, returned on rasterizer failure paths so the
 *  engine's mask consumer always sees the same shape. `failed: true` (bricks speed review B2, 2026-12-28): the render
 *  failed (no native render, no canvg -- offline, a flaky palette), so main/stamp-mask-manager.js never keeps it. */
function emptyMask(nx, nz) {
    const N = nx * nz;
    return {
        body: new Float32Array(N),
        fillet: new Float32Array(N),
        isStamped: new Uint8Array(N),
        metrics: null,
        failed: true,
    };
}

// SE8c/SA-DEAD-1: routed through the declared dbg() gate (already
// imported in this file for the 'STAMP DEBUG' category below) instead
// of hand-rolling window.__editorDebug === 'STAMP-RASTER'. Category kept
// distinct from 'STAMP DEBUG' — this conversion doesn't merge the two,
// that's a separate judgment call not requested here.
function _sLog(msg) {
    dbg('STAMP-RASTER', msg);
    try { fusLog('[STAMP-RASTER] ' + msg); } catch (_) {}
}

export async function rasterizeSvg(
    svgText,
    nx,
    nz,
    blurIn,
    widthIn,
    heightIn,
    stampProfile,
    stampDepth,
    stampVBitAngle,
    edgeFilletRadius = 0,
    filletPower = 2.2,
) {
    _sLog('rasterizeSvg called  grid=' + nx + 'x' + nz +
          '  stock=' + widthIn.toFixed(2) + 'x' + heightIn.toFixed(2) +
          '  depth=' + stampDepth +
          '  svgLen=' + (svgText ? svgText.length : 'null') +
          '  blurIn=' + blurIn);
    if (svgText) {
        // Sample what's in the SVG so we can see whether the expanded path
        // is actually arriving here (look for fill-rule="nonzero" or the
        // characteristic geoD length around 5500+).
        const pathMatches = (svgText.match(/<path[^>]*>/g) || []);
        _sLog('svg contains  pathCount=' + pathMatches.length +
              '  hasNonzero=' + svgText.includes('fill-rule="nonzero"') +
              '  hasEvenodd=' + svgText.includes('fill-rule="evenodd"'));
        for (let i = 0; i < Math.min(pathMatches.length, 5); i++) {
            const m = pathMatches[i];
            const dMatch = m.match(/d="([^"]*)"/);
            const dLen = dMatch ? dMatch[1].length : 0;
            const fillMatch = m.match(/fill="([^"]*)"/);
            const strokeMatch = m.match(/stroke="([^"]*)"/);
            _sLog('  path[' + i + ']  fill=' + (fillMatch && fillMatch[1]) +
                  '  stroke=' + (strokeMatch && strokeMatch[1]) +
                  '  dLen=' + dLen);
        }
    }
    dbg('STAMP DEBUG', `Rasterizing for grid: ${nx}x${nz}. Stock: ${widthIn}x${heightIn}`);

    return new Promise(async (resolve) => {
        const processedSvg = sanitizeSvgForRaster(svgText);
        // s pixels per grid cell each way (core/stamp/supersample.js): the distance field is built on this finer
        // buffer and read back at the grid points, so the profiles' ramps are not terraced at the grid spacing.
        const { s, bufferW, bufferH } = stampBufferSize(nx, nz);
        stampCanvas.width = bufferW;
        stampCanvas.height = bufferH;
        const safeSvgText = prepareSvgForRaster(processedSvg, bufferW, bufferH);

        // Cache key — anything that affects the grid distances must be in here.
        // Profile / depth / fillet are NOT in the key: they don't change
        // the distances, only the per-grid-point loop's output, so they reuse the
        // cache freely. This is the main slider-responsiveness win.
        const cacheKey = `${quickHash(safeSvgText)}_${blurIn}_${nx}x${nz}_s${s}`;
        const cached = getCachedSdf(cacheKey);
        if (cached) {
            dbg('STAMP DEBUG', 'SDF cache hit — skipping render + SDF compute.');
            finishRaster(cached);
            return;
        }

        const viewBoxMatch = safeSvgText.match(/viewBox="([^"]+)"/i);
        dbg('STAMP DEBUG', 'rasterizeSvg: bufferW=', bufferW, 'bufferH=', bufferH, 's=', s, 'viewBox=', viewBoxMatch ? viewBoxMatch[1] : 'none');

        // --- Step 1: native browser SVG render (correct fonts, no canvg quirks) ---
        stampCtx.clearRect(0, 0, bufferW, bufferH);
        // Blur is in grid cells (the panel's "Blur (grid cells)"): s buffer pixels each.
        stampCtx.filter = blurIn > 0 ? `blur(${blurIn * s}px)` : 'none';

        let nativeOk = false;
        try {
            await renderSvgNative(stampCtx, safeSvgText, bufferW, bufferH);
            nativeOk = true;
            dbg('STAMP DEBUG', 'Native SVG render succeeded.');
        } catch (nativeErr) {
            console.warn('[SVG DEBUG] Native render failed, falling back to canvg:', nativeErr);
        }

        if (nativeOk) {
            const imageData = stampCtx.getImageData(0, 0, bufferW, bufferH);
            // Count opaque pixels (alpha > 127) so we can tell when the
            // SVG rendered but produced nothing visible.
            let opaque = 0;
            for (let i = 3; i < imageData.data.length; i += 4) {
                if (imageData.data[i] > 127) opaque++;
            }
            const totalPx = bufferW * bufferH;
            _sLog('native render OK  opaquePx=' + opaque + '/' + totalPx +
                  '  (' + ((opaque/totalPx)*100).toFixed(2) + '%)');
            dbg('STAMP DEBUG', 'Rasterization complete (native). Mask generated.');
            startSdfFromImageData(imageData);
            return;
        }
        _sLog('native render FAILED -> trying canvg fallback');

        // --- Step 2: canvg v3 fallback ---
        const Canvg = await loadCanvg();
        if (Canvg) {
            stampCtx.clearRect(0, 0, bufferW, bufferH);
            try {
                const instance = await Canvg.fromString(stampCtx, safeSvgText, { ignoreAnimation: true, ignoreMouse: true });
                await instance.render();
                const imageData = stampCtx.getImageData(0, 0, bufferW, bufferH);
                dbg('STAMP DEBUG', 'Rasterization complete (canvg fallback). Mask generated.');
                startSdfFromImageData(imageData);
            } catch (err) {
                console.error('[SVG DEBUG] rasterizeSvg: canvg render also failed:', err);
                resolve(emptyMask(nx, nz));
            }
        } else {
            console.error('[SVG DEBUG] rasterizeSvg: no renderer available — stamp mask will be empty');
            resolve(emptyMask(nx, nz));
        }

        // Step that computes the grid distances from canvas pixels and caches
        // them before handing off to the per-grid-point mask-build loop. The
        // alpha is a coverage (anti-aliasing) only on a plain render; a blurred
        // one is read by its side of 127 alone (core/stamp/sdf.js computeStampSDF).
        function startSdfFromImageData(imageData) {
            const dists = gridDistancesFromRaster(imageData.data, bufferW, bufferH, nx, nz, widthIn, !(blurIn > 0));
            setCachedSdf(cacheKey, dists);
            finishRaster(dists);
        }

        // The deepest inside distance is the inscribed-circle radius the profiles read (R_eff).
        function finishRaster({ distIn, maxInsideIn }) {
            resolve(buildStampMask(distIn, nx, nz, maxInsideIn, {
                stampProfile, stampDepth, stampVBitAngle, edgeFilletRadius, filletPower,
            }));
        }
    });
}
