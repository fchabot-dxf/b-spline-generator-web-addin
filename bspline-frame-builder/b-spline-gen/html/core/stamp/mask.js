/**
 * core/stamp/mask.js -- a Vector stamp layer's two-channel mask from its signed distance at every grid point (inches,
 * + inside; core/stamp/supersample.js sampleGridDistances). Pure: no canvas, no DOM -- core/stamp/index.js
 * rasterizeSvg renders the SVG and builds the distance field, then hands it here. Profile-specific math lives in
 * core/stamp/profiles/<id>.js.
 *
 *   body:      0..1, multiplied by layerDepth at apply time.
 *   fillet:    0..1, multiplied by min(filletRadius, |layerDepth|) at apply time (stays stable when the depth slider
 *              moves: no fillet wobble).
 *   isStamped: sentinel byte for terrain-suppression coverage.
 *   metrics:   what the UI shows (core/stamp's depth cap / fillet cap readout).
 */
import { getProfile } from './profiles/index.js';

/**
 * @param {Float32Array} distIn  signed distance per grid point (k = j*nx + i), inches
 * @param {number} nx
 * @param {number} nz
 * @param {number} R_eff  the shape's inscribed radius, inches (the distance field's deepest inside value)
 * @param {object} tool  { stampProfile, stampDepth, stampVBitAngle, edgeFilletRadius, filletPower }
 */
export function buildStampMask(distIn, nx, nz, R_eff, tool) {
    const { stampProfile, stampDepth, stampVBitAngle } = tool;
    const edgeFilletRadius = tool.edgeFilletRadius || 0;
    const filletPower = tool.filletPower ?? 2.2;
    const N = nx * nz;
    const bodyMask = new Float32Array(N);
    const filletMask = new Float32Array(N);
    const isStampedMask = new Uint8Array(N);

    const maxDepth = Math.abs(stampDepth);
    const angleRad = (stampVBitAngle || 90) * Math.PI / 180;
    const vSlope = 1.0 / Math.tan(angleRad / 2);

    // Resolve the active profile module (no string tests below).
    const profile = getProfile(stampProfile);

    const requestedFillet = Math.max(0, edgeFilletRadius || 0);
    const filletRadiusIn = (R_eff > 0) ? Math.min(requestedFillet, R_eff) : requestedFillet;

    // ctx is read by profile modules. filletRadiusIn is the clamped (to inscribed radius) value, which is what
    // filletPart needs to compute peak heights that match the wall at +inR.
    const ctx = { distIn: 0, maxDepth, R_eff, vSlope, angleRad, filletRadiusIn };

    // Fillet sizing.
    //
    // Vertical-walled profiles (flat, ballnose) keep the legacy `outR = 2R` baseline that the user confirmed looks
    // "beautiful" — wide gentle ramp, fully outside the boundary.
    //
    // Sloped-walled profiles (vbit, adaptive) use a scaled tangent arc with `outR = R` so the slider's visible effect
    // tracks its value. The pure geometric `R · tan(wall/2)` collapses to sub-pixel sizes on typical buffer
    // resolutions, which made the fillet feel binary on vbit.
    const wallAngleRad = profile.wallAngleRad ? profile.wallAngleRad(ctx) : Math.PI / 2;
    const filletOutR = filletRadiusIn * (profile.hasVerticalWall ? 2.0 : 1.0);
    const filletInR = filletRadiusIn * Math.cos(wallAngleRad);

    // For sloped-wall profiles (vbit, adaptive) the fillet has to span both sides of the boundary to actually round
    // the corner. For flat/ballnose (vertical wall) the fillet stays outside-only — extending it inside would just
    // eat into the plateau pointlessly.
    const filletExtendsInside = !!profile.filletExtendsInside;
    const filletInnerExtent = filletExtendsInside ? filletInR : 0;

    // The fillet channel's height at apply time (core/engine/apply-stamp-layers.js: min(fillet, |depth|)): a profile that
    // declares filletHoldsPeakInside (ball nose) keeps body + fillet at this peak inside the edge until its wall is taller.
    const filletAmpIn = Math.min(filletRadiusIn, maxDepth);
    const holdsPeak = filletRadiusIn > 0 && filletAmpIn > 0 && !!profile.filletHoldsPeakInside;

    const profileOutsideExtent = profile.outsideExtent(ctx);
    const sentinelOutsideReach = Math.max(0.05, profileOutsideExtent);

    for (let k = 0; k < N; k++) {
        const d = distIn[k];
        ctx.distIn = d;

        let bodyN = 0;
        let filletN = 0;

        // Decide which path this grid point falls into:
        //   - Inside fillet zone: spans [-outR, +innerExtent]. Profile's filletPart determines the curve.
        //   - Inside boundary, past fillet zone: natural Z_p (the wall / plateau).
        //   - Outside boundary, past fillet zone: zero.
        const inFilletZone = filletRadiusIn > 0 && d > -filletOutR && d < filletInnerExtent;

        if (inFilletZone) {
            const part = profile.filletPart(ctx, d, filletOutR, filletInR, filletPower);
            bodyN = part.bodyN;
            filletN = part.filletN;
        } else if (d >= 0) {
            // Inside the boundary, past the fillet zone: pure profile, normalized by maxDepth.
            const Z_p = profile.Zp(ctx);
            bodyN = maxDepth > 0 ? Z_p / maxDepth : 0;
            if (holdsPeak && Z_p < filletAmpIn) filletN = 1 - Z_p / filletAmpIn; // body + fillet = the fillet's peak
        }
        // (else: distIn < -outR → terrain, both channels 0)

        bodyMask[k] = bodyN;
        filletMask[k] = filletN;

        // Sentinel: tag grid points covered by the stamp footprint so terrain suppression works there even when both
        // channels round to 0.
        isStampedMask[k] = (
            d > -sentinelOutsideReach
            || (filletRadiusIn > 0 && d > -filletRadiusIn * 2.0)
        ) ? 1 : 0;
    }

    // Diagnostic metrics so the UI can show users what's actually happening — particularly the geometry-driven depth
    // cap that vbit/ballnose hit on narrow features (and which looks like "the depth slider stopped working" past
    // that point). depthReachedIn is what they'd see if layerDepth = maxDepth.
    let bodyMax = 0;
    for (let k = 0; k < N; k++) if (bodyMask[k] > bodyMax) bodyMax = bodyMask[k];
    const depthReachedIn = bodyMax * maxDepth;

    const metrics = {
        profileId: profile.id,
        inscribedRadiusIn: R_eff,
        requestedFilletIn: requestedFillet,
        effectiveFilletIn: filletRadiusIn,
        filletRadiusCapped: filletRadiusIn !== requestedFillet,
        maxDepth,
        depthReachedIn,
        depthCapped: depthReachedIn < maxDepth - 1e-6,
        bodyAtBoundary: profile.boundaryDepth(ctx),
        filletOuterReachIn: filletOutR,
    };

    return { body: bodyMask, fillet: filletMask, isStamped: isStampedMask, metrics };
}
