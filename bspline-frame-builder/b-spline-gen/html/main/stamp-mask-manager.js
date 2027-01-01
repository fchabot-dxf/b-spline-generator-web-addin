import { P } from '../core/state.js';
import { applyBrickHeightGreys } from '../editor/brick-height-grey.js';
import { rasterizeSvg } from '../core/stamp.js';
import { applyLayerTransform } from '../core/stamp/transform.js';
import { scheduleRebuild, rebuild } from '../core/engine.js';
import { deferToHold } from '../core/engine/scheduler.js';
import { getLayerSvg } from '../editor/editor-io.js';
import { carvesNow } from '../editor/layers.js';
import { frameContext, frameSolidSpec } from '../editor/editor-frame-profile.js';
import { frameLoopsWorld } from '../core/preview/frame-mesh.js';
import { maskEdgeSource } from '../core/bricks/mask-edge.js';
import { frameWindowGeometry } from '../editor/contour-from-frame.js';
import { rectContains } from '../core/inset-window.js';
import { layerHasBrickPieces, brickDepth, elementGroutWidth, elementGroutDepth, elementGroutProfile, BRICK_KINDS, accentLiftOf } from '../editor/editor-brick-tool.js';
import { rasterizeBrickHeightMask, brickHeightMaskText } from '../editor/editor-brick-height-mask.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { perfStage } from '../core/perf-stage.js';
import { placementOf } from '../core/stamp/placement.js';
import { brickPassFieldsOf } from '../core/stamp/pass-fields.js';
import { softenBody } from '../core/stamp/soften.js';
import { heightModelOf, wallSitsOf, setShapesOf } from '../core/bricks/library.js';
import { noteLayerFootprint, dropLayerFootprint, keepLayerFootprints, announceFootprints } from '../core/stamp/footprint-store.js';

// Monotonic counter incremented on every refresh. Each in-flight
// rasterize captures the value at start; if it doesn't match at finish,
// a newer refresh has superseded it and we drop the result. Without this
// rapid slider drags can land an OLD mask after a newer one and paint
// stale stamps for one frame.
let _refreshGeneration = 0;

/**
 * SE3a: the mask-clear invariant — "a layer with no content has no
 * mask" — factored out as its own pure-ish function (only touches
 * `editorLayers` entries; no rasterizing, no DOM) so it's testable
 * without mocking rasterizeSvg/scheduleRebuild/getLayerSvg. `emptyIdxs`
 * is the set of indices into `editorLayers` that are visible but
 * currently have no content.
 */
export function clearEmptyLayerMasks(editorLayers, emptyIdxs) {
  for (const idx of emptyIdxs) {
    const layer = editorLayers[idx];
    if (layer) { layer._mask = null; layer._brickMask = null; }
  }
}

/** The brick height mask's options (editor/editor-brick-height-mask.js rasterizeBrickHeightMask), read off a board's
 *  brickSettings -- exported so a pin lays a board's mask exactly as the app does. */
export function brickMaskOptions(bs) {
  return { topMode: bs && bs.brickTopMode, // F35 item 18: Flat | Organic brick tops
    surfaceStyle: bs && bs.surfaceStyle, // F35 item 18 (2): Clean | Weathered
    surfaceWear: bs && bs.surfaceWear, // the Weathered Wear slider (0..1)
    uniform: !!(bs && bs.uniformBricks === true), // brick frame redo: one kind, no random chips
    // the joint recess reaches the WIDEST element joint (per-element grout): every joint's gap is covered
    groutWidthIn: bs ? Math.max(...BRICK_KINDS.map((k) => elementGroutWidth(bs, k))) : undefined,
    // Fred 2026-10-11: each element's joint depth + Recessed | Flush (its override, else its pattern's default)
    groutByKind: bs ? Object.fromEntries(['wall', 'frame', 'brush'].map((k) => [k,
      { depthIn: elementGroutDepth(bs, k), profile: elementGroutProfile(bs, k) }])) : undefined,
    // F35 item 16: per-element Level -- the Wall's is not read: bricks-ui-cleanup item 10 (2027-01-01, the advisor: a hidden value the user can't see or change must not keep changing the carve) -- its row went (the Frame's Lift stays)
    levels: bs && bs.elementLevelIn && { ...bs.elementLevelIn, wall: 0 },
    edges: bs && bs.edgeByElement, // Fred 2026-10-11: per-element EDGE TAPER
    accent: bs && bs.accent, // F35 item 15: raised accents (Wall)
    heights: bs && bs.heights, // Fred 2026-10-11: selected bricks' own heights (records)
    frameBandAccents: bs && bs.frameBandAccents, // per band (advisor)
    brushAccent: bs && bs.brushAccent, // the Brush element's, per stroke
    // settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout"): the ONE Accent lift every accent above takes
    accentLiftIn: bs ? accentLiftOf(bs).liftIn : 0,
    accentSeed: bs && bs.seed,
    // owner 2026-12-27 (core/bricks/library.js HEIGHT_MODELS / WALL_SITS): the height model + its top rounding and wear (a
    // saved board: 'legacy', neither read), and the surface the bricks sit on (Smooth: its sigma; else nothing added)
    ...(heightModelOf(bs) === 'stand' ? { heightModel: 'stand', topRoundIn: bs.topRoundIn, wearIn: bs.wearIn } : {}),
    ...(wallSitsOf(bs).smoothIn > 0 ? { smoothIn: wallSitsOf(bs).smoothIn } : {}),
    setShapes: setShapesOf(bs) }; // owner 2026-12-28: the sets' shape version (library.js SET_SHAPES; a saved board 1)
}

/**
 * H22 item 3: resolve the legacy P.stampLayers tooling-default entry (if
 * any) for an editor layer, joined by the editor layer's own id — never
 * by its current position in editor._layers.
 *
 * P.stampLayers is 3 fixed legacy slots predating per-layer editor
 * tooling; a FRESH editor roster's ids are '0'/'1'/'2'/... in creation
 * order (editor/layers.js's _nextLayerId — confirmed the same
 * correspondence app-init.js's MIGRATIONS relies on), so a layer's own id
 * IS its legacy slot index. Looking this up by ARRAY POSITION instead
 * breaks the moment a layer is reordered (H22 item 1's drag-to-reorder)
 * or an earlier layer is deleted — either shifts a later layer's position
 * without changing its id, silently borrowing a different legacy slot's
 * depth/profile/blur/etc.
 */
export function resolveLegacyStampLayer(eLayer) {
  const legacyIdx = Number(eLayer && eLayer.id);
  if (!Number.isInteger(legacyIdx) || legacyIdx < 0) return {};
  return (P.stampLayers && P.stampLayers[legacyIdx]) || {};
}

/**
 * T82 item 2: zero a rasterized stamp mask inside the frame's own inset window -- a literal hole through
 * the panel, so a stamp cannot carve material that isn't there. `hole` is insetWindowGeometry's own `.hole`
 * rectangle (board-local inches, origin top-left, y down -- the same `widthIn`/`heightIn` frame rasterizeSvg
 * itself renders into). `nx`/`nz` is the mask's own grid (`k = j*nx+i`, rasterizeSvg's own indexing): column
 * `i` maps directly to x (0 -> left edge, nx-1 -> right edge, no flip -- rasterizeSvg's own `fx` formula);
 * row `j` maps to y FLIPPED (j=0 -> board BOTTOM, j=nz-1 -> board TOP) -- the same row order
 * core/coords.js's gridRowToRasterY/rasterYToGridRow declare and core/render-topview.js's own top view
 * already reads back by, reused here rather than re-derived.
 */
export function clearStampMaskInWindow(result, hole, nx, nz, widthIn, heightIn) {
  if (!hole) return result;
  const iSpan = Math.max(1, nx - 1), jSpan = Math.max(1, nz - 1);
  for (let j = 0; j < nz; j++) {
    const y = heightIn * (1 - j / jSpan);
    for (let i = 0; i < nx; i++) {
      if (!rectContains(hole, (i / iSpan) * widthIn, y)) continue;
      const k = j * nx + i;
      result.body[k] = 0;
      result.fillet[k] = 0;
      result.isStamped[k] = 0;
      if (result.flatTop) result.flatTop.brickOf[k] = -1; // F35 item 18: no Flat brick top in the hole either
    }
  }
  return result;
}

/**
 * Step 3 unification: produce one stamp pass per editor layer. The
 * editor's sketch is the single SVG document; each layer's content is
 * a partition of it (children with `data-layer="<layer.id>"`).
 *
 * SE4b: the P.stampLayers content mirror is retired — masks live only
 * on the editor layer's own `_mask`.
 */
/** Item 74n: the panel's trim loop in board inches (editor: y down) -- the SAME loop the 3D preview trims the panel on
 *  (core/preview/frame-mesh.js frameLoopsWorld, from frameSolidSpec), so the bricks' edge height is carried past exactly
 *  that outline; null with no frame outline (the board rectangle = the grid's own edge, nothing outside it). */
export function panelTrimOutline(ctx, nx, nz, widthIn, heightIn) {
  const spec = ctx && ctx.defs && ctx.record ? frameSolidSpec(ctx.defs, ctx.record, { widthIn, heightIn }) : null;
  if (!spec || !spec.outerPrimitives) return null;
  const loop = frameLoopsWorld(spec, { W: widthIn, H: heightIn, nx, nz }).panel;
  return loop && loop.length >= 3 ? loop.map((p) => ({ x: p.x + widthIn / 2, y: heightIn / 2 - p.y })) : null;
}

/** BRICKS SPEED (Fred 2026-12-28; MEASURED, phone rig CPU x4: every brick tap re-made every carved layer's masks -- the Wall's
 *  90-250 ms -- and a mask made again is a new object, so the 3D rebuilt in full though a colour pick or the same value picked
 *  again changes no height, 1.5-1.9 s): a layer's mask is KEPT -- the same object, its post-steps (the window hole, the edge
 *  heights past the panel outline, Soften edges) already applied -- while everything it is made from is the same: its key is
 *  the raster's own inputs (editor-brick-height-mask.js brickHeightMaskKey: every piece attribute it reads; the art: the
 *  transformed SVG text and the tool settings) + the post-steps' inputs. The build digests a mask by identity
 *  (core/engine/rebuild.js), so a kept mask = no new heights. A key that cannot be made (a set's photo detail still loading;
 *  art with text, an image or a url() reference, whose raster can wait on a font or a load) = made again, as before. */
const _keptMasks = new Map(); // `${'art'|'bricks'}:${layer id}` -> { key, mask }
const keptMask = (slot, key) => { const e = key !== null ? _keptMasks.get(slot) : null; return e && e.key === key ? e.mask : null; };
const keepMask = (slot, key, mask) => { if (key !== null && mask) _keptMasks.set(slot, { key, mask }); else _keptMasks.delete(slot); };
/** Exact text of a value (-0 / NaN / +-Infinity kept apart, which JSON would merge). */
const exactText = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' && (Object.is(x, -0) || !Number.isFinite(x)) ? `${Object.is(x, -0) ? '-0' : String(x)}#num` : x));
const ART_KEY_REFUSES = /<text|<image|url\(/i; // a raster that can wait on a font or a load: never kept
let _edgeMemo = { text: null, src: null }; // maskEdgeSource of the last trim outline (by its exact text + grid)
/** Tests: forget every kept mask. */
export function _forgetKeptMasks() { _keptMasks.clear(); _edgeMemo = { text: null, src: null }; }
/** Tests: the kept masks' slots (`${'art'|'bricks'}:${layer id}`). */
export function _keptMaskSlots() { return [..._keptMasks.keys()]; }

export async function updateStampMasks(nx, nz) {
  const myGeneration = ++_refreshGeneration;
  const editor = (typeof window !== 'undefined') ? window.svgEditor : null;
  const editorLayers = (editor && Array.isArray(editor._layers)) ? editor._layers : null;
  // T82 item 2: the frame's own inset window (if any) -- computed once per refresh (frame-level, not
  // per-layer); unconditional (not opt-in like the Shape Lattice's contour.fromFrame), since the window is
  // a literal hole in the panel regardless of what any individual stamp layer is doing.
  const windowHole = frameWindowGeometry(frameContext(editor))?.hole || null;
  // item 74n: past the panel outline, each brick mask carries its edge points' height (maskEdgeSource), computed once
  // (its outline, and its exact text -- a kept brick mask's key -- read once per refresh; the edge source made once per outline)
  let trim;
  const trimOutline = () => {
    if (trim === undefined) { const loop = panelTrimOutline(frameContext(editor), nx, nz, P.widthIn, P.heightIn); trim = { loop, text: exactText([loop, nx, nz, P.widthIn, P.heightIn]) }; }
    return trim;
  };
  const brickEdgeSource = () => {
    const t = trimOutline();
    if (_edgeMemo.text !== t.text) _edgeMemo = { text: t.text, src: maskEdgeSource(t.loop, nx, nz, P.widthIn, P.heightIn) };
    return _edgeMemo.src;
  };

  // Build the work list. Each entry: { idx, layer, svg }
  const work = [];
  // SE3a: visible editor layers with no content — tracked separately from
  // "not in work" so the invariant below never touches a HIDDEN layer's
  // mask (a hidden layer still has content, just not shown right now).
  const emptyIdxs = [];

  if (editorLayers && editorLayers.length > 0) {
    editorLayers.forEach((layer, idx) => {
      if (!layer) return;
      // carvesNow(layer): its Stamp switch AND not hidden by its eye (owner 2026-12-24, editor/layers.js isExported) --
      // the same gate as core/engine/rebuild.js's stamp passes
      if (!carvesNow(layer)) { dropLayerFootprint(layer.id); return; } // the selection outline's copy: carves nothing now
      // F35 item 22 slice 3: a layer's ART (getLayerSvg leaves the brick-tool nodes out) and its BRICKS, each
      // its own mask -- combined per layer by the compositor (rebuild.js: the art pass, then the brick pass)
      const svg = perfStage('masks:svg', () => getLayerSvg(editor, layer.id));
      const bricks = layerHasBrickPieces(editor, layer.id);
      if (!svg && !bricks) { emptyIdxs.push(idx); dropLayerFootprint(layer.id); return; }   // nothing on this layer yet — skip
      work.push({ idx, layer, svg, bricks });
    });
  }

  // Invariant: a layer with no content has no mask. Without this, a
  // layer that just lost its content (Clear, or an edit that emptied it)
  // keeps rendering whatever it was stamping before, forever — the mask
  // was rasterized from content that no longer exists.
  clearEmptyLayerMasks(editorLayers, emptyIdxs);
  if (editorLayers) keepLayerFootprints(editorLayers.filter(Boolean).map((l) => l.id)); // a removed layer's copy goes
  if (editorLayers) { // review R3: a removed layer's kept masks go too (a deleted layer, another project's layers)
    const ids = new Set(editorLayers.filter(Boolean).map((l) => String(l.id)));
    for (const slot of [..._keptMasks.keys()]) if (!ids.has(slot.slice(slot.indexOf(':') + 1))) _keptMasks.delete(slot);
  }

  if (work.length === 0) { announceFootprints(); return myGeneration === _refreshGeneration; }

  const promises = work.map(async ({ layer, svg, bricks }) => {
    // Resolve tooling: editor wins, then the matching legacy P.stampLayers
    // entry (H22 item 3: joined by id, not by idx — see
    // resolveLegacyStampLayer above), then global P.*
    const eLayer = layer;
    const lLayer = resolveLegacyStampLayer(eLayer);

    const blurIn = eLayer.blur ?? lLayer.blur ?? 0;
    const stampProfile = eLayer.profile ?? lLayer.profile ?? P.stampProfile;
    const stampDepth = eLayer.depth ?? lLayer.depth ?? P.stampDepth;
    const stampVBitAngle = eLayer.angle ?? lLayer.angle ?? P.stampVBitAngle;
    const edgeFilletRadius = eLayer.edgeFilletRadius ?? lLayer.edgeFilletRadius ?? P.stampEdgeFilletRadius ?? 0;
    const filletPower = eLayer.filletPower ?? lLayer.filletPower ?? P.stampFilletPower ?? 2.2;
    const layerTransform = {
      tx: eLayer.tx ?? lLayer.tx ?? 0,
      ty: eLayer.ty ?? lLayer.ty ?? 0,
      rotation: eLayer.rotation ?? lLayer.rotation ?? 0,
      scale: eLayer.scale ?? lLayer.scale ?? 1,
      mirrorX: (eLayer.mirrorX !== undefined) ? !!eLayer.mirrorX : !!lLayer.mirrorX,
      mirrorY: (eLayer.mirrorY !== undefined) ? !!eLayer.mirrorY : !!lLayer.mirrorY,
    };
    // F35 item 5: the Bricks layer carries real per-brick height variation
    // (shoulder/crown/chip + photo-surface detail, core/bricks/'s own
    // sampleHeight) the generic SVG-polygon rasterizer below has no way to
    // express (it only knows "inside this shape at a uniform depth") --
    // routed to its own rasterizer instead, which reads the SAME layer
    // content but produces a per-grid-point-varying mask. See
    // editor-brick-height-mask.js's own header.
    // the bricks' own height (brickDepth: relief + Raised/Carved), never the layer's art depth
    const bDepth = brickDepth(P.brickSettings);
    // the bricks' Soften outline (brickSettings.softness) is not read: bricks-ui-cleanup item 10 (2027-01-01, the advisor: a hidden value the user can't see or change must not keep changing the carve) -- its row went, a saved value is inert
    const bSoft = 0;
    const bLayer = { id: eLayer.id, depth: bDepth }, bOpts = bricks ? brickMaskOptions(P.brickSettings) : null;
    const bText = () => perfStage('masks:bricksKey', () => brickHeightMaskText(editor, bLayer, nx, nz, P.widthIn, P.heightIn, bOpts));
    const bPost = () => `|${exactText([windowHole, bSoft])}|${trimOutline().text}`;
    const bBefore = bricks ? bText() : null;
    let bKey = bBefore && bBefore.settled ? bBefore.text + bPost() : null;
    const keptBricks = bricks ? keptMask(`bricks:${eLayer.id}`, bKey) : null;
    const brickResult = !bricks ? null : keptBricks
      || await withLoadingStage('heightMask', () => perfStage('masks:bricks', () => rasterizeBrickHeightMask(editor, bLayer, nx, nz, P.widthIn, P.heightIn, bOpts)));
    // review R1: a fresh raster is filed under the key it read itself (the drawing as the raster read it, after the paint
    // wait; null while a set's detail is unsettled), never under bBefore -- read before that wait, it can name a drawing the
    // raster never saw
    if (bricks && !keptBricks) bKey = brickResult && brickResult.key != null ? brickResult.key + bPost() : null;
    const artSvg = svg ? applyLayerTransform(svg, layerTransform, P.widthIn, P.heightIn) : null;
    const aKey = artSvg && !ART_KEY_REFUSES.test(artSvg)
      ? exactText([artSvg, nx, nz, blurIn, P.widthIn, P.heightIn, stampProfile, stampDepth, stampVBitAngle, edgeFilletRadius, filletPower, windowHole]) : null;
    const keptArt = svg ? keptMask(`art:${eLayer.id}`, aKey) : null;
    const result = !svg ? null : keptArt
      || await perfStage('masks:art', () => rasterizeSvg(
          artSvg,
          nx,
          nz,
          blurIn,
          P.widthIn,
          P.heightIn,
          stampProfile,
          stampDepth,
          stampVBitAngle,
          edgeFilletRadius,
          filletPower
        ));
    // Drop the result if a newer refresh has started. Comparing to the
    // global generation (rather than just `myGeneration === current`)
    // means newer raster passes can clobber older ones in any order.
    if (myGeneration !== _refreshGeneration) return;
    // bricks-ui-cleanup item 1: whether this layer's bricks mask read the seed (kept masks keep their own answer) -- the
    // Brick panel's Seed row / Generate follow it (main/brick-panel.js _seedUsedFact)
    if (brickResult && typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('brickMaskSeedUse', { detail: { layerId: eLayer.id, seedUsed: !!brickResult.seedUsed } }));
    // (a kept mask has its post-steps already: they run on a fresh one only)
    for (const m of [keptArt ? null : result, keptBricks ? null : brickResult]) if (m && windowHole) clearStampMaskInWindow(m, windowHole, nx, nz, P.widthIn, P.heightIn);
    if (brickResult && !keptBricks) { const src = brickEdgeSource(); if (src) brickResult.edgeSource = src; }
    // Fred 2026-11-27: the bricks' "Soften edges" (P.brickSettings.softness, inches): the one footprint softening
    // (core/stamp/soften.js), on the fresh mask -- none set = the mask exactly as rasterized
    if (brickResult && !keptBricks && bSoft > 0) {
      const soft = softenBody(brickResult.body, brickResult.isStamped || Uint8Array.from(brickResult.body, (v) => (v > 1e-6 ? 1 : 0)), bSoft, { nx, nz, widthIn: P.widthIn });
      brickResult.body = soft.body;
      brickResult.isStamped = soft.covered;
    }
    layer._mask = result;
    layer._brickMask = brickResult;
    // (review B2: a FAILED render -- rasterizeSvg's empty mask, `failed` -- is never kept: the next refresh renders again)
    if (svg) keepMask(`art:${eLayer.id}`, result && result.failed ? null : aKey, result); else _keptMasks.delete(`art:${eLayer.id}`);
    if (bricks) keepMask(`bricks:${eLayer.id}`, bKey, brickResult); else _keptMasks.delete(`bricks:${eLayer.id}`);
    noteLayerFootprint(layer.id, nx, nz, [result, brickResult]); // the selection outline's own copy (core/stamp/footprint-store.js)
    layer._brickDepth = bDepth;
    layer._brickPlacement = placementOf(P.brickSettings && P.brickSettings.placement); // Fred 2026-11-23: Before / After thicken
    // Fred 2026-11-27: the bricks' Strength / Z offset (core/stamp/pass-fields.js), read with their depth; none stored = no field
    const bFields = brickPassFieldsOf(P.brickSettings);
    if (Object.keys(bFields).length) layer._brickPassFields = bFields; else delete layer._brickPassFields;
  });
  await Promise.all(promises);
  const latest = myGeneration === _refreshGeneration;
  // Fred 2026-10-08 (grey by height): the 2D bricks repaint from the fresh masks -- on a mask update only (every
  // caller of this function: a refresh, a rebuild), never per paint
  if (latest) paintBrickHeightGreys();
  if (latest) announceFootprints();
  return latest;
}

/** The editor's brick height greys (editor/brick-height-grey.js) from the masks just set; timed as the
 *  'brick-height-greys' performance measure (the phone repaint cost, read by the matrix / probes). */
function paintBrickHeightGreys() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  if (!editor) return;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  applyBrickHeightGreys(editor);
  if (typeof performance !== 'undefined' && performance.measure) {
    try { performance.measure('brick-height-greys', { start: t0, end: performance.now() }); } catch { /* an old engine: no measure */ }
  }
}

export async function refreshAllStampMasks(nx, nz, preview, updatePreviewSculptMode) {
  // a board size change holding the 3D (main/app-init.js STOCK_CHANGE_DEFERS): the latest pass runs once, at its end
  if (deferToHold('stamp-masks', () => refreshAllStampMasks(nx, nz, preview, updatePreviewSculptMode))) return;
  try {
    // seat D 2026-10-11 (Fred: "3D canvas also has some setting that refresh the geometry without spinner"; the 3D-controls
    // sweep, claude_1, 900 px, CPU x4): a Decor slider / brick setting serialised and rasterised every carved layer here
    // BEFORE its 'carving relief' card painted -- 59-261 ms blind (profiled: updateStampMasks -> getLayerSvg ->
    // _parseLayerContent, rasterizeSvg). The whole pass is the declared 'heightMask' stage, painted first.
    const isLatest = await withLoadingStage('heightMask', () => perfStage('masks', () => updateStampMasks(nx, nz)));
    if (!isLatest) return;
    scheduleRebuild(() => rebuild(preview, updateStampMasks, updatePreviewSculptMode));
    // Notify any UI that wants to read the per-layer mask.metrics now
    // that they're freshly computed (e.g. the panel's metrics readout).
    if (typeof document !== 'undefined' && typeof CustomEvent !== 'undefined') {
      document.dispatchEvent(new CustomEvent('stampMaskUpdated'));
    }
  } catch (e) {
    console.error('Failed to refresh stamp masks:', e);
  }
}
