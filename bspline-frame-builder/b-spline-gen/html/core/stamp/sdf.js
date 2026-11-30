/**
 * Distance-field math primitives for the stamp rasterizer. No SVG, no
 * profile knowledge — just `pixels → SDF`, plus bilinear sampling and
 * the powerStep S-curve used by fillet alpha.
 */

/**
 * G1-continuous power curve for adjustable "tightness". Tangent-flat at
 * both ends so it can connect to flat surfaces without slope mismatch.
 *   t = 0 (x = edge0): returns 0
 *   t = 1 (x = edge1): returns 1
 * Higher p = sharper transition; default 2.2 is a reasonable middle.
 */
export function powerStep(edge0, edge1, x, p = 2.2) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return 1.0 - Math.pow(1.0 - Math.pow(t, p), p);
}

/**
 * Bilinear SDF sample. Anti-pixelates the rasterized boundary so the
 * stamp looks smooth even at modest buffer resolutions.
 */
export function sampleSDF(sdf, w, h, x, y) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1);
    const fx = x - x0, fy = y - y0;
    return sdf[y0 * w + x0] * (1 - fx) * (1 - fy) +
        sdf[y0 * w + x1] * fx * (1 - fy) +
        sdf[y1 * w + x0] * (1 - fx) * fy +
        sdf[y1 * w + x1] * fx * fy;
}

// "No edge reached yet" (each offset component). Int16 holds it and every real offset: a mask buffer side stays far
// below it (core/stamp/supersample.js STAMP_PIXEL_BUDGET). A buffer with no edge at all reads ±FAR·√2 everywhere.
const FAR = 9999;
const SQRT2 = Math.SQRT2;

/**
 * Signed distance (px, + = the pixel centre is OUTSIDE) from a pixel centre to a straight edge through that pixel,
 * from its coverage `a` (0..1) and the edge normal (gx, gy) -- Gustavson & Strand's anti-aliased edge model ("Anti-
 * aliased Euclidean distance transform", 2011). An axis-aligned edge reads 0.5 - a; a = 1 / a = 0 read -0.5 / +0.5
 * on an axis (a hard edge on the pixel's own border).
 */
function edgeDistance(gx, gy, a) {
    if (gx === 0 || gy === 0) return 0.5 - a;
    const len = Math.sqrt(gx * gx + gy * gy);
    let nx = Math.abs(gx / len), ny = Math.abs(gy / len);
    if (nx < ny) { const t = nx; nx = ny; ny = t; }
    const a1 = 0.5 * ny / nx;
    if (a < a1) return 0.5 * (nx + ny) - Math.sqrt(2 * nx * ny * a);
    if (a < 1 - a1) return (0.5 - a) * nx;
    return -0.5 * (nx + ny) + Math.sqrt(2 * nx * ny * (1 - a));
}

/**
 * The Vector stamp's distance field (pixels, + inside) from a canvas buffer (RGBA, only alpha read): the shape is
 * alpha > 127. Every pixel finds its nearest EDGE pixel (one with a 4-neighbour on the other side of 127) by
 * Danielsson's two-pass 8-point vector sweep, then adds that edge pixel's own sub-pixel distance to the edge
 * (edgeDistance). With `coverage` true the edge pixel's alpha is read as its coverage (a plain render: the anti-
 * aliasing places the edge inside the pixel); false reads only its side (alpha > 127 = 1, else 0: a blurred render,
 * whose alpha is not a coverage) -- the edge then lies half way between the two pixel centres.
 *
 * Measured against analytic shapes at 4x (a 0.5 in V-bit stroke, 0.05 in grid): ramp height error 0.0029 in mean
 * with `coverage` false, 0.0010 with true; slope error 1.46 -> 0.53 deg mean; same cost.
 */
export function computeStampSDF(pixels, w, h, coverage = true) {
    const N = w * h;
    const side = new Uint8Array(N);
    for (let i = 0; i < N; i++) side[i] = pixels[i * 4 + 3] > 127 ? 1 : 0;
    const alphaAt = coverage
        ? (i) => pixels[i * 4 + 3] / 255
        : (i) => side[i];

    // Seeds: the edge pixels (offset 0); every other pixel starts FAR. Offsets are SIGNED (pixel - its edge pixel).
    const vx = new Int16Array(N).fill(FAR);
    const vy = new Int16Array(N).fill(FAR);
    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            const i = row + x, s = side[i];
            if ((x > 0 && side[i - 1] !== s) || (x < w - 1 && side[i + 1] !== s)
                || (y > 0 && side[i - w] !== s) || (y < h - 1 && side[i + w] !== s)) { vx[i] = 0; vy[i] = 0; }
        }
    }

    // Two-pass sweep: forward (L, T, TL, TR), backward (R, B, BR, BL); a neighbour's edge is kept when strictly nearer.
    const tryN = (i, j, dx, dy) => {
        if (vx[j] === FAR) return;
        const ax = vx[j] + dx, ay = vy[j] + dy;
        const cx = vx[i], cy = vy[i];
        if (ax * ax + ay * ay < cx * cx + cy * cy) { vx[i] = ax; vy[i] = ay; }
    };
    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            const i = row + x;
            if (x > 0) tryN(i, i - 1, 1, 0);
            if (y > 0) {
                tryN(i, i - w, 0, 1);
                if (x > 0) tryN(i, i - w - 1, 1, 1);
                if (x < w - 1) tryN(i, i - w + 1, -1, 1);
            }
        }
    }
    for (let y = h - 1; y >= 0; y--) {
        const row = y * w;
        for (let x = w - 1; x >= 0; x--) {
            const i = row + x;
            if (x < w - 1) tryN(i, i + 1, -1, 0);
            if (y < h - 1) {
                tryN(i, i + w, 0, -1);
                if (x < w - 1) tryN(i, i + w + 1, -1, -1);
                if (x > 0) tryN(i, i + w - 1, 1, -1);
            }
        }
    }

    // The clamped alpha at (x, y), for an edge pixel's own normal (a Sobel gradient, read only at the edge pixels).
    const A = (x, y) => alphaAt(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x)));
    const dist = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const ox = vx[i], oy = vy[i];
        if (ox === FAR) { dist[i] = side[i] ? FAR * SQRT2 : -FAR * SQRT2; continue; }
        const e = i - ox - oy * w;
        const a = alphaAt(e);
        let df, di;
        if (ox === 0 && oy === 0) {
            const ex = e % w, ey = (e - ex) / w;
            const gx = -A(ex - 1, ey - 1) - SQRT2 * A(ex - 1, ey) - A(ex - 1, ey + 1)
                + A(ex + 1, ey - 1) + SQRT2 * A(ex + 1, ey) + A(ex + 1, ey + 1);
            const gy = -A(ex - 1, ey - 1) - SQRT2 * A(ex, ey - 1) - A(ex + 1, ey - 1)
                + A(ex - 1, ey + 1) + SQRT2 * A(ex, ey + 1) + A(ex + 1, ey + 1);
            df = edgeDistance(gx, gy, a);
            di = 0;
        } else {
            df = edgeDistance(ox, oy, a);
            di = Math.sqrt(ox * ox + oy * oy);
        }
        dist[i] = side[i] ? di - df : -(di + df);
    }
    return dist;
}
