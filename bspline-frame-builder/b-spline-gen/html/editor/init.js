import { el } from './dom.js';

/** The drawing (#sketch-layer) is its own compositing layer (owner 2026-12-30, Pixel phone, his board with a Brick frame:
 *  "a very long wait in the 2D editor for anything to appear, and it disappears if I resize the drag bar"). MEASURED
 *  (headless Chrome, 426 x 828 DPR 3, tools/repro/editor_blank_wait_probe.mjs EXPERIMENTS=4): his bricks are filled with
 *  their height greys (editor/brick-height-grey.js: a <pattern> holding the mask image, 169 fills), and while they sat in
 *  the svg's own layer every re-record of it -- each frame of a drawer drag (the svg box resizes), each layout settle of
 *  the open -- spent up to ~0.3-0.9 s in cc's display-list finish (RecordingSource::FinishDisplayItemListUpdate); on its
 *  own layer a resize moves it by its transform: ~1 ms a frame, and a zoom-in stays as sharp (same edge count). Its
 *  children are saved, never the group itself (editor-io.js serializeEditor reads innerHTML). */
export const SKETCH_LAYER_WILL_CHANGE = 'transform';

export function createEditorCanvas(containerId) {
    const container = el(containerId);
    if (!container) {
        throw new Error(`Editor container not found: ${containerId}`);
    }

    container.innerHTML = '';
    if (!window.SVG) {
        throw new Error('SVG.js is not loaded.');
    }

    const draw = window.SVG().addTo('#' + containerId).size('100%', '100%');
    
    const bgLayer = draw.group().id('bg-layer');
    // SE6: grid sits above the background but below the drawing, so it
    // reads as a faint reference under the artwork rather than over it.
    const gridLayer = draw.group().id('grid-layer');
    const sketchLayer = draw.group().id('sketch-layer');
    if (sketchLayer.node && sketchLayer.node.style) sketchLayer.node.style.willChange = SKETCH_LAYER_WILL_CHANGE; // see the constant
    // SE12 T37: a SIBLING of sketchLayer, not a child — every reader that
    // matters (serializeEditor/save/getLayerSvg, hit-testing, selection,
    // pushState's undo snapshot, refreshDrape) walks ONLY
    // sketchLayer.children(), so a sibling group is excluded from all of
    // them by construction, the same free exclusion handleLayer/
    // highlightLayer already get — no filtering code needed anywhere else.
    // pointer-events:none on the group covers every descendant path.
    const outlinePreviewLayer = draw.group().id('outlinePreview').attr('pointer-events', 'none');
    // Fred 2026-11-30: the Line tool's click-by-click path aids -- a dot on every placed point and the dashed segment to
    // the cursor (editor-interaction.js). A sibling of sketchLayer for the same reason as outlinePreview: never saved,
    // never in an undo step, never hit or selected.
    const drawPreviewLayer = draw.group().id('draw-preview-layer').attr('pointer-events', 'none');
    const handleLayer = draw.group().id('handle-layer');
    const highlightLayer = draw.group().id('highlight-layer');

    return { draw, bgLayer, gridLayer, sketchLayer, outlinePreviewLayer, drawPreviewLayer, handleLayer, highlightLayer };
}
