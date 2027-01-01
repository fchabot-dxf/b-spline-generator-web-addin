/**
 * sculpt-interaction.js — High-level sculpting event handlers and interaction state.
 */

import { continuousGesture } from './loading-signal.js';
import {
    P, lastResult, preDelta, postDelta, updateP,
    setPreDelta, setPostDelta, setStrokeCache
} from './state.js';
import { 
    applyStroke, safePostStrokeScale, countPostIntersections, isDeltaEmpty 
} from './sculpt.js';
import { takeSnapshot } from './history.js';

import { 
    sculptDraw, sculptSmooth, sculptNoise, sculptInflate, sculptErase 
} from './sculpt/index.js';

let _sculptStrokeDirty = false;

/** The ground under the features (terrain + the Top sculpt): a result's cleanHeights when it has them on its grid, else its
 *  heights. Read by the Top brush (Smooth averages it) and by the stroke cache (the live ground during a drag). */
function groundOf(result) {
    const c = result && result.cleanHeights;
    return c && result.heights && c.length === result.heights.length ? c : result.heights;
}

/**
 * Compute all grid positions that should receive a stroke given a primary
 * position (ci, cj) and the current terrain symmetry setting.
 *
 * Mirror axis can be offset from center by symOffsetX/Y (P state, normalized
 * panel units in [-0.45..0.45]). Mirror index is `2*centerI - ci` clamped
 * to grid bounds.
 */
export function mirroredPositions(ci, cj, nx, nz, symmetry, symOffsetX = 0, symOffsetY = 0) {
    const positions = [{ ci, cj }];
    if (!symmetry || symmetry === 'none') return positions;

    const centerI = (nx - 1) * (0.5 + symOffsetX);
    const centerJ = (nz - 1) * (0.5 + symOffsetY);
    const mi = Math.round(2 * centerI - ci);
    const mj = Math.round(2 * centerJ - cj);
    const inBoundsI = mi >= 0 && mi < nx;
    const inBoundsJ = mj >= 0 && mj < nz;

    if (symmetry === 'x' || symmetry === 'radial') {
        if (inBoundsI && mi !== ci) positions.push({ ci: mi, cj });
    }
    if (symmetry === 'y' || symmetry === 'radial') {
        if (inBoundsJ && mj !== cj) positions.push({ ci, cj: mj });
    }
    if (symmetry === 'radial' && inBoundsI && inBoundsJ && mi !== ci && mj !== cj) {
        positions.push({ ci: mi, cj: mj });
    }
    return positions;
}

export function onSculptStroke(layer, ci, cj, screenDY, scheduleRebuild) {
    const { nx, nz } = lastResult ?? {};
    if (!nx || !nz) return;

    const strength = layer === 'top' ? P.sculptTopStrength : P.sculptBotStrength;
    const radiusIn = layer === 'top' ? P.sculptTopRadius : P.sculptBotRadius;
    const mode = layer === 'top' ? P.sculptTopMode : P.sculptBotMode;
    const noiseScale = layer === 'top' ? P.sculptTopNoiseScale : P.sculptBotNoiseScale;
    const respectSym = layer === 'top' ? P.sculptTopRespectSymmetry : P.sculptBotRespectSymmetry;
    const delta = layer === 'top' ? preDelta : postDelta;
    const sym = respectSym ? P.symmetry : 'none';
    const sox = respectSym ? (P.symOffsetX || 0) : 0;
    const soy = respectSym ? (P.symOffsetY || 0) : 0;
    const positions = mirroredPositions(ci, cj, nx, nz, sym, sox, soy);

    const dZ = -screenDY * strength;
    const absZ = new Float32Array(nx * nz);
    if (layer === 'top') {
        // the GROUND the Top sculpt shapes (Fred 2026-12-31, claude 64: "I should be able to adjust with sculpt and not see the
        // ridge"): terrain + sculpt before any feature (lastResult.cleanHeights), so Smooth beside the frame never averages the
        // brick tops in and pulls the ground up to them; a result without it (none built yet): the heights, as before
        absZ.set(groundOf(lastResult));
    } else if (P.thickenEnabled && lastResult.thickenData?.offsetPts) {
        const offsetPts = lastResult.thickenData.offsetPts;
        for(let k = 0; k < nx * nz; k++) absZ[k] = offsetPts[k * 3 + 2];
    }

    for (const pos of positions) {
        switch (mode) {
            case 'draw':
                sculptDraw(delta, nx, nz, pos.ci, pos.cj, P.widthIn, P.heightIn, radiusIn, dZ);
                break;
            case 'smooth':
                sculptSmooth(delta, absZ, nx, nz, pos.ci, pos.cj, P.widthIn, P.heightIn, radiusIn, Math.abs(screenDY) * strength * 2.0, layer, lastResult?.heights);
                break;
            case 'noise':
                sculptNoise(delta, nx, nz, pos.ci, pos.cj, P.widthIn, P.heightIn, radiusIn, dZ, noiseScale);
                break;
            case 'inflate':
                sculptInflate(delta, nx, nz, pos.ci, pos.cj, P.widthIn, P.heightIn, radiusIn, dZ * 1.5);
                break;
            case 'erase':
                sculptErase(delta, nx, nz, pos.ci, pos.cj, P.widthIn, P.heightIn, radiusIn, strength * 5.0);
                break;
        }
    }

    if (layer === 'top') setPreDelta(delta);
    else setPostDelta(delta);

    _sculptStrokeDirty = true;
    scheduleRebuild(0);
}

export function onSculptStart(layer) {
    _sculptStrokeDirty = false;
    takeSnapshot("Sculpt " + layer);

    // Build the stroke cache so subsequent rebuild() calls during the drag
    // can skip generateHeightmap, stamps, normals, safeMap, and thicken.
    // We snapshot heights-minus-preDelta as `baseStamped` so each stroke tick
    // becomes  newHeights = baseStamped + preDelta  — a pure vector add.
    //
    // Currently only applied to top-layer sculpting; bot-layer postDelta feeds
    // into the thicken offset computation itself, which we'd need to refactor
    // to short-circuit in the same way.
    if (layer === 'top' && lastResult?.heights && lastResult?.nx && lastResult?.nz) {
        const n = lastResult.heights.length;
        const baseStamped = new Float32Array(n);
        // the ground without the sculpt too, so each tick's live ground = baseClean + preDelta (the Smooth brush reads it)
        const ground = groundOf(lastResult);
        const baseClean = new Float32Array(n);
        if (preDelta && preDelta.length === n) {
            for (let k = 0; k < n; k++) { baseStamped[k] = lastResult.heights[k] - preDelta[k]; baseClean[k] = ground[k] - preDelta[k]; }
        } else {
            baseStamped.set(lastResult.heights);
            baseClean.set(ground);
        }
        setStrokeCache({
            layer,
            baseStamped,
            baseClean,
            baseHeights: lastResult.baseHeights ? new Float32Array(lastResult.baseHeights) : null,
            thickenData: lastResult.thickenData || null,   // shared ref — reused, not copied
            nx: lastResult.nx,
            nz: lastResult.nz,
        });
    } else {
        setStrokeCache(null);
    }
}

export function onSculptStrokeEnd(layer, scheduleRebuild, updateGlobalButtons) {
    // Always tear down the stroke cache so the next rebuild does a full pass.
    setStrokeCache(null);
    if (!_sculptStrokeDirty) return;
    scheduleRebuild(0);
    _sculptStrokeDirty = false;
}

export function sculptClear(layer, scheduleRebuild) {
    const delta = layer === 'top' ? preDelta : postDelta;
    if (isDeltaEmpty(delta)) return;
    takeSnapshot("Clear " + layer);
    delta.fill(0);
    scheduleRebuild(0);
}

// FIX 1: Add scheduleRebuild as a parameter so we can pass it down
export function updatePreviewSculptMode(preview, scheduleRebuild) {
    if (!preview) return;
    const activeLayer = P.activeSculptLayer;
    const hint = document.getElementById('previewHint');

    // Defensive: if sculpt mode is being torn down, drop any stroke cache so
    // the next rebuild does a full pass even if onSculptStrokeEnd never fired
    // (e.g. user switched layers mid-drag, or a param change wiped sculpt mode).
    if (!activeLayer) setStrokeCache(null);

    // Keep current sculpt state if no active layer is set (preserve previous mode while UI is uninitialized)
    if (!activeLayer && preview && preview._sculpt) {
        return;
    }
    
    if (hint) {
        if (activeLayer) {
            const layerName = activeLayer.toUpperCase();
            const modeName = activeLayer === 'top' ? P.sculptTopMode : P.sculptBotMode;
            hint.textContent = `${modeName === 'smooth' ? 'Smoothing' : 'Sculpting'} ${layerName} · Right-drag to orbit · Scroll to zoom`;
            hint.style.color = modeName === 'smooth' ? '#44ccff' : '#ffcc00'; 
        } else {
            hint.textContent = 'Drag to orbit · Scroll to zoom';
            hint.style.color = 'var(--muted)';
        }
    }

    const respectSym = activeLayer === 'top' ? P.sculptTopRespectSymmetry : P.sculptBotRespectSymmetry;
    
    preview.setSculptMode(activeLayer ? {
        layer: activeLayer,
        widthIn: P.widthIn,
        heightIn: P.heightIn,
        nx: lastResult?.nx ?? 1,
        nz: lastResult?.nz ?? 1,
        radiusIn: activeLayer === 'top' ? P.sculptTopRadius : P.sculptBotRadius,
        heights: lastResult?.heights,
        offsetPts: lastResult?.thickenData?.offsetPts ?? null,
        symmetry: respectSym ? P.symmetry : 'none',
        symOffsetX: respectSym ? (P.symOffsetX || 0) : 0,
        symOffsetY: respectSym ? (P.symOffsetY || 0) : 0,
        onStart: (...a) => { continuousGesture(true); return onSculptStart(...a); }, // item 41: a stroke = a continuous gesture
        // FIX 2: Wrap callbacks so scheduleRebuild is safely injected
        onStroke: (layer, ci, cj, dy) => onSculptStroke(layer, ci, cj, dy, scheduleRebuild),
        onStrokeEnd: (layer) => { onSculptStrokeEnd(layer, scheduleRebuild); continuousGesture(false); },
        // FIX 3: Add missing onDelta and getDelta to power the floating Value Box!
        onDelta: (layer, ci, cj, dZ) => onSculptDelta(layer, ci, cj, dZ, scheduleRebuild),
        getDelta: (ci, cj) => {
            const delta = activeLayer === 'top' ? preDelta : postDelta;
            const nx = lastResult?.nx ?? 1;
            return delta[cj * nx + ci] || 0;
        }
    } : null);
}
