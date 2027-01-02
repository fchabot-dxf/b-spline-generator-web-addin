/**
 * preview/index.js — TerrainPreview composition root.
 *
 * The actual work lives in sibling modules; this file wires them together
 * and owns the public API consumed by the rest of the app:
 *
 *   update(...)              — rebuild the whole scene from a fresh height grid
 *   setThickenOverlay(...)   — re-colour without a full rebuild
 *   setSculptMode(config)    — enter/leave sculpt mode
 *   setCurvesVisible(v)      — toggle iso-curve view
 *   getMeshData(orientation) — pull verts+indices for Fusion CustomGraphics
 *   getSnapshot(w,h)         — PNG data URL of the current scene
 *   goHome()                 — reset orbit to home isometric view
 *   fitToBoard()             — the whole board in the canvas's current size again, the angle kept (refit)
 *   boardMesh({colours, fine}) — the ESP board's own 3D piece (board-mesh.js): the drawn terrain + frame meshes
 *                              merged in the board's frame, for its 'model' widget (no picture, no new mesh);
 *                              with colours: true also `faces` (boardFaceColours: a colour a triangle, Palette 0.67);
 *                              fine: true, its draped triangles refined where a colour edge crosses them (0.72+);
 *   boardMeshSteps({colours}) — that fine piece a slice at a time (a generator; main/esp-panel.js runs it across frames);
 *                              the piece carries zoomSteps(region, heightAt): the board's zoomed view finer (board-zoom.js)
 *   setOnGeometry(fn)        — fn() after each geometry change (update(), refreshFrame()): the board's mesh again;
 *                              also after a drape change (setDrapeTexture): the board's piece colour (boardColour),
 *                              and on a 0.67 board its per-face colours
 *   addGeometryListener(fn)  — fn() after each geometry change too (the selection outline); returns an unsubscribe
 *   setSelectionOutline(o)   — the selected row's footprint field drawn on the surface (selection-outline.js); null = none
 *   animateTo(theta,phi)     — orbit to a specific heading (ViewCube)
 *   setGroundGridVisible(v)  — toggle the reference grid
 *   buildDrapeTexture(svg,w,h) — SE11: rasterize a drape SVG string (see
 *                              drape-svg.js's buildDrapeSvg) to a
 *                              transparent-background THREE.CanvasTexture,
 *                              or null if it fails
 *   setDrapeTexture(texture) — SE11e: set/clear the drape and rebuild the
 *                              LIT overlay mesh that shows it
 *                              (_rebuildDrapeMesh) — a second mesh sharing
 *                              the terrain's own geometry (and its
 *                              specular/shininess/flatShading, for
 *                              matching shading), rebuilt after every
 *                              update() rebuild
 *   dispose()
 *
 * The B-spline surface evaluation, mesh build, sculpt overlay, leader
 * lines, ground grid, and orbit controller are all in their own files.
 */

import { dbg, isDebugEnabled } from '../debug.js';
import { perfStage } from '../perf-stage.js';
import { fusLog } from '../fusion-bridge.js';
import { sanitizeSvgForRaster, prepareSvgForRaster, renderSvgNative } from '../stamp/render-svg.js';
import { DRAPE_TEXTURE_FLIPY } from './drape-svg.js';
import { ViewCube } from './view-cube.js';
import { shaderChecksOn } from '../render-debug.js';
import { GroundGrid } from './ground-grid.js';
import { viewDirOf } from './z-scale.js';
import { LeaderLineOverlay, SteepSpotPill } from './leader-lines.js';
import { applyFrameToPanel, frameLoopsWorld, pointInPolygon, recolourFrameEdges } from './frame-mesh.js';
import { ADAPTIVE_DISPLAY, adaptiveGridIndices } from './adaptive-mesh.js';
import { OrbitController, HOME_BUTTON_TITLE } from './orbit-controller.js';
import { boardMeshParts, mergeBoardMesh, mergeBoardMeshSteps, boardPieceColour, boardFaceColours, boardFaceColoursSteps, BOARD_DRAPED_PARTS, refineBoardPartsSteps, runSteps, boardLightMask, boardLightMaskSteps } from './board-mesh.js';
import { boardZoomSource, boardZoomMeshSteps } from './board-zoom.js';

/** Where preview `p` draws the drape on each part of its piece (board-mesh.js boardFaceColours' drapeOf): its terrain
 *  whole, or its caps only when 'Colour edges' is off on a solid board (_rebuildDrapeMesh); the frame parts in
 *  BOARD_DRAPED_PARTS (the rim, _applyFrame). A refined part (refineBoardPartsSteps) answers as its drawn `source`. */
/** The drape canvas's painted-pixel diagnostic (buildDrapeTexture) runs only where its line is read: inside the add-in
 *  (fusLog's adsk tunnel exists) or with the DRAPE debug category on. */
export function drapeProbeWanted() {
  return isDebugEnabled('DRAPE') || (typeof adsk !== 'undefined' && !!adsk.fusionSendData);
}
/** The walls' artwork-colour sampler (H23 item 67) of preview `p`: its drape canvas, when Colour edges is on and a drape
 *  exists -- the ONE recipe _applyFrame builds the walls with and setDrapeTexture recolours them with. */
function edgeSamplerOf(p) {
  const img = p._colourEdges && p._drapeTexture && p._drapeTexture.image;
  return img ? (u, v) => sampleDrapeUV(img, u, v) : null;
}
function boardDrapeOf(p) {
  const terrainDrape = p._meshIsSolid && !p._colourEdges ? 'caps' : 'all';
  return (part) => { const s = part?.source ?? part; return s === p._mesh ? terrainDrape : BOARD_DRAPED_PARTS[s?.name] ?? 'none'; };
}
/** The ESP board's FINE piece (Palette 0.72, board-mesh.js BOARD_FINE): the drawn parts with their draped triangles
 *  refined where a colour edge crosses them, merged, with their per-face colours when `colours`. A generator (yields
 *  between slices of work); the preview `p`'s meshes and drape are read when it starts. */
function* boardMeshSteps(p, { colours = true } = {}) {
  const drawn = boardMeshParts(p._mesh, p._frameMeshes);
  if (!drawn.length) return null;
  const drape = TerrainPreview.prototype._drapePixels.call(p), drapeOf = boardDrapeOf(p);
  const zoomSrc = boardZoomSource(p._lastGrid, drape, p._mesh); // the drawn top grid as this piece has it (board-zoom.js)
  const parts = yield* refineBoardPartsSteps(drawn, drape, drapeOf);
  yield;
  const mesh = yield* mergeBoardMeshSteps(parts);
  if (!mesh) return mesh;
  mesh.lightMask = yield* boardLightMaskSteps(parts);
  // the board's zoomed view finer than this piece (esp32-lab 5968f83 o.zoomMesh): (region, heightAt) -> a steps generator
  if (zoomSrc) mesh.zoomSteps = (region, heightAt = null) => boardZoomMeshSteps(mesh, zoomSrc, region, heightAt);
  if (!colours) return mesh;
  yield;
  mesh.faces = yield* boardFaceColoursSteps(parts, drape, drapeOf);
  return mesh;
}
import { SculptController } from './sculpt-controller.js';
import { StlGizmoController, StlGizmoThreeView } from './stl-gizmo.js';
import { CROP_PREVIEW_LOOK } from '../stl/crop.js';
import { trimGhost } from '../stl/ghost-trim.js';
import {
  buildHeightField,
  buildLiveBrushColours,
  buildTopOnlyMesh,
  buildSolidMesh,
  buildSolidWireframe,
  buildIsoCurves,
  extractSolidExportArrays,
  topCapIndices,
  bottomCapSplit,
  mirroredUvs,
  TERRAIN_BASE_COLOUR,
} from './terrain-mesh.js';
import { sampleDrapeUV } from './drape-svg.js';
import { OUTLINE_3D, bandIndex, bandGeometry, disposeBandGeometry, outlineMaterial, outlineTexture } from './selection-outline.js';
import { stockOutlineGroup, disposeStockOutline } from './stock-outline.js';
import { plotSamplers, drapeForView, drapeNeedsCard, plotOverlayGroup, disposePlotGroup, steepSpots } from './plot-overlay.js';
import { withLoadingStageShownFirst } from '../loading-signal.js';

/** A geometry change of preview `p` (update(), refreshFrame()): its count goes up and its hook hears it (the ESP board's
 *  piece, setOnGeometry). A function, so a stand-in `this` (the tests' update.call) needs no method of its own. */
export function noteGeometryChange(p) {
  p._geometryRev = (p._geometryRev || 0) + 1;
  p._onGeometry?.();
  for (const fn of p._geometryListeners || []) fn(); // addGeometryListener (the selection outline re-reads its footprint)
}

/** The selection outline's overlay meshes off the scene (functions of `p`, as noteGeometryChange: a stand-in `this` with
 *  none of the outline's fields is a no-op). Only the band wrapper's OWN index is freed (selection-outline.js). */
function clearSelectionOutline(p) {
  for (const m of p._selOutlineMeshes || []) { p._scene.remove(m); if (m.userData.ownIndex) disposeBandGeometry(m.geometry); }
  p._selOutlineMeshes = [];
  if (p._selOutlineMat) { p._selOutlineMat.dispose(); p._selOutlineMat = null; }
}
/** The overlay against p's CURRENT terrain: the top cap's band triangles (a wrapper sharing the terrain's position / uv)
 *  and the frame rim (its own geometry, shared), one material. A field made on another grid waits for the next one. */
function rebuildSelectionOutline(p) {
  clearSelectionOutline(p);
  const o = p._selOutline;
  if (!o || !o.any || !p._mesh || o.nx !== p._lastNx || o.nz !== p._lastNz) return;
  const THREE = p._THREE;
  if (!o.texture) o.texture = outlineTexture(THREE, o.bytes, o.nx, o.nz);
  const mat = p._selOutlineMat = outlineMaterial(THREE, o.texture, { ...o, W: p._lastWidth, H: p._lastHeight });
  const add = (geometry, ownIndex) => {
    const m = new THREE.Mesh(geometry, mat);
    m.renderOrder = OUTLINE_3D.renderOrder; m.name = 'selection-outline'; m.userData.ownIndex = ownIndex;
    m.visible = p._mesh.visible; m.frustumCulled = false;
    p._scene.add(m); p._selOutlineMeshes.push(m);
  };
  const base = p._mesh.geometry;
  if (base && base.index && base.attributes && base.attributes.uv) {
    const band = bandIndex(base.index.array, o.bytes, o.nx, o.nz);
    if (band.length) add(bandGeometry(THREE, base, band), true);
  }
  const rim = p._frameRimMesh && p._frameRimMesh.geometry;
  if (rim && rim.attributes && rim.attributes.uv) add(rim, false);
}

/** The 3D view's lights (the plot ink's brightness is matched to them: PLOT_LOOK.inkGlow / inkLight). */
export const PREVIEW_LIGHTS = Object.freeze({
  ambient: Object.freeze({ colour: 0xffffff, power: 0.30 }),
  sun: Object.freeze({ colour: 0xfff4d0, power: 1.4, from: Object.freeze([4, 8, 3]) }),
  fill: Object.freeze({ colour: 0xb8d0ff, power: 0.60, from: Object.freeze([-5, 3, -4]) }),
});

export class TerrainPreview {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    const THREE = window.THREE;
    if (!THREE) throw new Error('THREE not loaded');

    this._THREE  = THREE;
    this._canvas = canvas;
    this._mesh   = null;
    this._meshIsSolid = false;
    this._curves = null;
    this._animId = null;
    this._needsRender = true;
    this._curvesVisible = false;
    this._lastW = 0;
    this._lastH = 0;

    // Last-rebuild cached state — used by getMeshData and reapply paths.
    this._lastNx = 0;
    this._lastNz = 0;
    this._lastWidth = 0;
    this._lastHeight = 0;
    this._lastHeights   = null;
    this._lastOffsetPts = null;

    // Thicken overlay state.
    this._heatColours = null;
    this._worstPts    = [];
    this._showLeaders = true;
    this._solidMeshes = []; // wireframe lines added when thickenWireframe is on
    // FB-APP S3 (F7): the frame-spec provider ((W, H) -> spec | null) + the
    // meshes it adds (outline edge wall, wood bars). Asked with the grid size
    // actually drawn, at the end of update() and on every refreshFrame().
    this._frameProvider = null;
    this._frameMeshes = [];
    this._frameRimDrapeMesh = null; // H23 item 67: the rim's own drape overlay, see _applyFrame
    this._frameRimMesh = null; // the trimmed panel's rim strip (_applyFrame): the selection outline draws on it too
    // SELECTION OUTLINE (owner 2026-12-27, core/preview/selection-outline.js): the selected row's footprint field and the
    // overlay meshes that show it (rebuilt against each new terrain / frame, like the drape). Display only.
    this._selOutline = null;
    this._selOutlineMeshes = [];
    this._selOutlineMat = null;
    // ESP panel (main/esp-panel.js): fn() runs after each geometry change (the end of update(), refreshFrame()): the
    // board's own 3D piece (boardMesh) is sent again. null -- the default, the panel off -- costs one check a change.
    this._onGeometry = null;
    this._geometryRev = 0; // counts the geometry changes (boardMesh's piece): the ESP board knows which one it holds

    // SE11: the drape texture, if any — survives mesh rebuilds (re-applied
    // in update(), same pattern as _heatColours) since it's independent of
    // the height data itself.
    this._drapeTexture = null;
    // SE11e: a SECOND mesh sharing the terrain's own geometry (no copy),
    // rendered LIT (matching the terrain's own shading) with the drape
    // texture as its map — see _rebuildDrapeMesh's own comment for why a
    // separate mesh, not a
    // material property on the terrain mesh itself.
    this._drapeMesh = null;
    // BACK FEATURES (Fred 2026-12-28): the back features' own colours on the back cap (setBackDrape). `_backDrapeOn`: the
    // board has back features -- the top's drape then stays off the back cap. Off (every board without them): as before.
    this._backDrapeTexture = null;
    this._backDrapeOn = false;
    this._backDrapeMesh = null;
    // H23 item 67: "Colour edges" view toggle, default ON (today's new
    // behaviour) -- OFF reverts the WALLS (not the top surface, which always
    // showed the drape) to their pre-item-67 wood/heat-map look. Survives
    // mesh rebuilds the same way _drapeTexture does (set via setColourEdges,
    // read by _rebuildDrapeMesh and _applyFrame).
    this._colourEdges = true;

    // Renderer + scene + camera + lights.
    this._renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this._renderer.debug.checkShaderErrors = shaderChecksOn(); // dev hosts / ?debug only (core/render-debug.js)
    this._renderer.setPixelRatio(window.devicePixelRatio);
    this._renderer.setClearColor(0xffffff, 1);
    canvas.style.touchAction = 'none';

    this._scene  = new THREE.Scene();
    this._camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);

    this._scene.add(new THREE.AmbientLight(PREVIEW_LIGHTS.ambient.colour, PREVIEW_LIGHTS.ambient.power));
    for (const l of [PREVIEW_LIGHTS.sun, PREVIEW_LIGHTS.fill]) {
      const light = new THREE.DirectionalLight(l.colour, l.power);
      light.position.set(...l.from);
      this._scene.add(light);
    }

    // Sub-controllers.
    this._groundGrid = new GroundGrid(this._scene);
    this._leaders    = new LeaderLineOverlay(canvas.parentElement || document.body);
    // the Plot drawing's steep spots (core/preview/leader-lines.js STEEP_SPOT_BADGE): counted on a pill beside the thin-spot
    // one; their marks show only while it is on (Fred 2026-12-30: the 3D view shows only the pen lines by default)
    this._steepPill  = new SteepSpotPill(canvas.parentElement || document.body, (on) => this._showSteepMarks(on));

    this._orbit = new OrbitController({
      camera: this._camera,
      canvas,
      isInSculptMode: () => this._sculpt.hasMode(),
    });

    this._sculpt = new SculptController({
      scene:  this._scene,
      camera: this._camera,
      canvas,
      getMeshState: () => ({ nx: this._lastNx, offsetPts: this._lastOffsetPts }),
      hasOrbitDrag: () => this._orbit.hasDrag(),
    });

    // STL-RELIEF: the placement gizmo on the active STL's ghost -- a link of the pointer chain AFTER sculpt, BEFORE orbit.
    // Its commit / pick / lock come from main/ through setStlGizmoHandlers (core/preview never imports main/).
    this._stlGizmo = new StlGizmoController({
      view: new StlGizmoThreeView({ THREE, scene: this._scene, camera: this._camera, canvas }),
      isSuppressed: () => this._sculpt.hasMode(),
      requestRender: () => { this._needsRender = true; },
    });

    this._initUI();
    this._bindEvents();

    this._resize();
    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(canvas.parentElement || canvas);
    this._startLoop();
  }

  // ── Public API ──────────────────────────────────────────────────────

  setGroundGridVisible(v) { this._groundGrid.setVisible(v); }

  /**
   * Rebuild the terrain mesh and curves based on new height data.
   * @returns {{ minZ, maxZ }}
   */
  update(heights, nx, nz, width, height, carveZ,
         meshColours = null, worstPts = [], showLeaders = true,
         offsetPts = null, shadingIntensity = 0.25,
         thinPts = [], intersectPts = [],
         thickenWireframe = false, botColours = null, flatShading = false,
         adaptiveDisplay = false) {
    const THREE = this._THREE;
    this._dispose();
    this._groundGrid.update(width, height);

    this._heatColours = null;
    this._worstPts    = worstPts;
    this._showLeaders = showLeaders;
    this._lastHeights = heights;
    this._lastOffsetPts = offsetPts;
    this._lastNx = nx; this._lastNz = nz;
    this._lastWidth = width; this._lastHeight = height;

    if (nx < 2 || nz < 2 || isNaN(nx) || isNaN(nz)) {
      console.error(`[TerrainPreview] Invalid Grid received: ${nx}x${nz}. Forcing 2x2 placeholder.`);
      nx = Math.max(2, nx || 2);
      nz = Math.max(2, nz || 2);
    }

    const W = width, H = height;
    const count = nx * nz;
    const field = perfStage('preview:field', () => buildHeightField(heights, nx, nz, W, H));
    const { pos, minZ, maxZ } = field;

    const useMeshColours = meshColours && meshColours.length === count * 3;
    const hasSolid = offsetPts && offsetPts.length >= count * 3;
    const showSolid = hasSolid && !thickenWireframe;
    const liveBrushColours = buildLiveBrushColours(meshColours, this._sculpt.getConfig(), nx, nz);
    // F35 item 17: opt-in adaptive display mesh — same vertices, RTIN triangles (adaptive-mesh.js).
    const adaptiveMaxError = adaptiveDisplay ? ADAPTIVE_DISPLAY.maxErrorIn : 0;

    this._meshIsSolid = showSolid; // H23 item 67: topCapIndices only applies to buildSolidMesh's own layout
    if (showSolid) {
      const topColours = liveBrushColours || (useMeshColours ? meshColours : null);
      if (liveBrushColours) dbg('VertexColor', 'liveBrushColours sample:', Array.from(liveBrushColours.slice(0, 12)));
      this._mesh = perfStage('preview:mesh', () => buildSolidMesh(THREE, pos, offsetPts, nx, nz, {
        topColours, botColours, flatShading, topUvs: field.uvs, adaptiveMaxError,
      }));
      this._mesh.visible = !this._curvesVisible;
      this._scene.add(this._mesh);
    } else {
      const colours = liveBrushColours || (useMeshColours ? meshColours.slice() : null);
      if (adaptiveMaxError) field.indices = adaptiveGridIndices(pos, nx, nz, { maxError: adaptiveMaxError });
      this._mesh = buildTopOnlyMesh(THREE, field, colours, {
        isWireframeMode: !!thickenWireframe,
        flatShading,
      });
      this._mesh.visible = !this._curvesVisible;
      this._scene.add(this._mesh);
    }

    if (hasSolid && thickenWireframe) {
      if (this._mesh) {
        this._mesh.material.transparent = false;
        this._mesh.material.opacity = 1.0;
        this._mesh.material.depthWrite = true;
        this._mesh.material.needsUpdate = true;
      }
      const lines = buildSolidWireframe(THREE, pos, offsetPts, nx, nz);
      for (const line of lines) {
        this._scene.add(line);
        this._solidMeshes.push(line);
      }
    }

    this._curves = perfStage('preview:curves', () => buildIsoCurves(THREE, heights, nx, nz, W, H, this._curvesVisible));
    this._curves.visible = this._curvesVisible;
    this._scene.add(this._curves);

    // Track terrain centre Z so the orbit target follows height changes.
    const midZ = (minZ + maxZ) / 2;
    this._orbit.setTargetZ(midZ);
    // the Z ruler spans the WHOLE BODY (Fred 2026-11-24): the back's points too (a Flat base below 0, a shell dipping under
    // the stock bottom) -- the extent the solid mesh has; a top-only board (no back) = the top surface, as before
    let bodyMin = minZ, bodyMax = maxZ;
    if (hasSolid) for (let k = 2; k < count * 3; k += 3) { const z = offsetPts[k]; if (z < bodyMin) bodyMin = z; if (z > bodyMax) bodyMax = z; }
    this._groundGrid.setZExtent(W, H, bodyMin, bodyMax);
    this._lastZRange = [bodyMin, bodyMax]; // the body's height span (fitToBoard)
    this._syncZScale();

    if (W !== this._lastW || H !== this._lastH || this._lastW === 0) {
      const isFirstRun = (this._lastW === 0);
      this._orbit.fitToStock(W, H, midZ, isFirstRun);
      if (isFirstRun) this._resize();
      this._lastW = W;
      this._lastH = H;
    }

    // FB-APP S3 (F7): trim the panel to the frame + add the bars.
    this._lastGrid = { W, H, nx, nz, topPos: pos, botPos: showSolid ? offsetPts : null };
    perfStage('preview:frame', () => this._applyFrame());

    perfStage('preview:sculpt', () => this._sculpt.reapplySelection(heights, nx, nz, W, H));
    this._leaders.setData(this._visibleWorstPts(), this._showLeaders);

    // SE11e: a fresh terrain mesh (new geometry) was just built above —
    // rebuild the drape overlay mesh against it (if a drape texture is
    // set), the same way the thicken heat-map's own colours are carried
    // across a rebuild via meshColours, above.
    perfStage('preview:drapeMesh', () => this._rebuildDrapeMesh());
    this._rebuildPlotOverlay(); // Draw on relief: the drawing follows the new relief

    this._needsRender = true;
    perfStage('preview:noteGeometry', () => noteGeometryChange(this));
    return { minZ, maxZ };
  }

  /** DRAW ON RELIEF (Fred 2026-12-30, core/preview/plot-overlay.js): the plot drawing's pens in board inches ([{ name,
   *  colour, widthMm, lines }], main/plot-controller.js), or null = none. Draped on the relief at each geometry change (a
   *  long drawing behind the 'plotDrape' card); never carved, never exported. Returns a promise of the drawn draped pens. */
  setPlotDrawing(pens) {
    this._plotPens = pens && pens.length ? pens : null;
    return this._rebuildPlotOverlay();
  }

  /** The CAM stock's outline round the board (core/fusion-stock.js stockOutline), or null = none. `reveal`: zoom out, never in,
   *  until all of it is in view (Get stock). Home fits it too. */
  setStockOutline(outline, { reveal = false } = {}) {
    if (this._stockGroup) { this._scene.remove(this._stockGroup); disposeStockOutline(this._stockGroup); this._stockGroup = null; }
    this._stockReach = outline ? outline.reach : null;
    if (outline) {
      this._stockGroup = stockOutlineGroup(this._THREE, outline);
      this._scene.add(this._stockGroup);
      if (reveal) this._orbit.reveal(outline.reach);
    }
    this._needsRender = true;
  }

  /** The steep-spot pill's tap: the drawing's steep marks shown / hidden (no re-drape). */
  _showSteepMarks(on) {
    const m = this._plotGroup && this._plotGroup.children.find((c) => c.name === 'Steep marks');
    if (m) m.visible = !!on;
    this._needsRender = true;
  }

  _clearPlotOverlay() {
    if (this._plotGroup) { this._scene.remove(this._plotGroup); disposePlotGroup(this._plotGroup); this._plotGroup = null; }
  }

  _rebuildPlotOverlay() {
    const rev = (this._plotRev = (this._plotRev || 0) + 1);
    this._clearPlotOverlay();
    const g = this._lastGrid, pens = this._plotPens;
    if (!pens || !g || !this._lastHeights) { this._plotDraped = null; if (this._steepPill) this._steepPill.setCount(0); this._needsRender = true; return Promise.resolve(null); }
    const grid = { heights: this._lastHeights, nx: g.nx, nz: g.nz, W: g.W, H: g.H }, trim = this._trimPoly;
    const draw = () => {
      if (rev !== this._plotRev) return null; // a newer drawing / relief came first
      const draped = drapeForView(pens, grid, trim);
      this._plotGroup = plotOverlayGroup(this._THREE, draped, plotSamplers(grid), { base: this._mesh?.material, steepMarks: !!(this._steepPill && this._steepPill.on) });
      this._scene.add(this._plotGroup);
      this._plotDraped = draped;
      if (this._steepPill) this._steepPill.setCount(steepSpots(draped).length);
      this._needsRender = true;
      return draped;
    };
    if (!drapeNeedsCard(pens)) return Promise.resolve(draw());
    return withLoadingStageShownFirst('plotDrape', draw);
  }

  /**
   * Export the current mesh geometry in the requested orientation for Fusion
   * CustomGraphics. Returns null if no mesh is currently loaded.
   */
  getMeshData(orientation = 'z-up') {
    return extractSolidExportArrays(this._mesh, this._lastOffsetPts, this._lastNx, this._lastNz, orientation);
  }

  /** Update heat-map overlay without a full mesh rebuild. */
  setThickenOverlay(heatColours, worstPts, showLeaders) {
    this._heatColours = heatColours;
    this._worstPts    = worstPts ?? [];
    this._showLeaders = showLeaders;

    if (this._mesh) {
      const THREE = this._THREE;
      const geom  = this._mesh.geometry;
      const count = this._lastNx * this._lastNz;
      const useHeat = heatColours && heatColours.length === count * 3;
      if (useHeat) {
        geom.setAttribute('color', new THREE.BufferAttribute(heatColours.slice(), 3));
        this._mesh.material.vertexColors = true;
        this._mesh.material.color.setHex(0xffffff);
      } else {
        geom.deleteAttribute('color');
        this._mesh.material.vertexColors = false;
        this._mesh.material.color.setHex(TERRAIN_BASE_COLOUR);
      }
      this._mesh.material.needsUpdate = true;
      geom.attributes.color && (geom.attributes.color.needsUpdate = true);
    }
    this._leaders.setData(this._visibleWorstPts(), this._showLeaders);
    this._needsRender = true;
  }

  /**
   * SE11b/SE11e: rasterize a drape SVG string (drape-svg.js's
   * buildDrapeSvg output — board-sized viewBox, only the qualifying
   * coloured elements) into a THREE.CanvasTexture. Same native SVG
   * render path the stamp rasterizer uses (renderSvgNative: Blob → <img>
   * → drawImage — real fonts/strokes, no canvg quirks), left TRANSPARENT
   * (a freshly created canvas's own default) wherever nothing is drawn.
   *
   * SE11 used `material.map` (multiply), then SE11b used `emissiveMap`
   * (additive) to survive dark carve-groove vertex colours — but additive
   * light can never show black (adding zero light IS black), so Fred's
   * own ask ("black lines on the mesh", SE11d) was structurally
   * impossible under either scheme. SE11e drops both: the drape is
   * rendered by a SEPARATE mesh (see setDrapeTexture / _rebuildDrapeMesh
   * below) with THIS texture as an alpha-blended `map` — transparent
   * where nothing was drawn reveals the terrain underneath unchanged,
   * opaque where painted REPLACES the terrain's own colour with the
   * drape's before lighting is applied. That overlay mesh is LIT
   * (amend 2 — a first pass made it unlit, which fixed "black invisible"
   * but overcorrected into flat, shading-free colour; see
   * _rebuildDrapeMesh's own comment), so a colour still reads back
   * exactly as picked AND shades like part of the surface, not a sticker
   * on top of it. Returns null on an empty/failed render — the caller
   * passes that straight to setDrapeTexture(null) to clear it.
   */
  async buildDrapeTexture(svgString, w, h) {
    if (!svgString) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    // willReadFrequently: true — matches core/stamp/index.js's own
    // stampCtx creation exactly (the SAME renderSvgNative call already
    // proven working in Fusion's embedded browser for the stamp path);
    // not proven necessary here, but this is the one concrete difference
    // from a known-working call site, so matching it removes it as a
    // variable rather than leaving an unmatched, unexplained gap.
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    // No fill: a freshly created canvas is already fully transparent
    // (rgba(0,0,0,0)) everywhere — exactly the background this needs.
    // renderSvgNative draws straight onto it (no separate scratch canvas
    // needed any more — that existed only to protect an opaque
    // background fill from renderSvgNative's own internal clearRect,
    // which is moot now that "cleared" and "the background this wants"
    // are the same transparent state).
    try {
      const safe = prepareSvgForRaster(sanitizeSvgForRaster(svgString), w, h);
      await renderSvgNative(ctx, safe, w, h);
    } catch (e) {
      const msg = 'renderSvgNative failed: ' + (e && e.message ? e.message : e);
      console.warn('[TerrainPreview] drape render failed:', e);
      dbg('DRAPE', msg);
      try { fusLog('[DRAPE] ' + msg); } catch (_) {}
      return null;
    }
    // SE11b diagnostic, kept but re-aimed at alpha: prove the canvas
    // actually has real (non-transparent) content, so a blank/failed
    // render is distinguishable from "rendered fine, something else is
    // wrong downstream" instead of guessed at.
    // bricks-speed 2026-12-28: read back only where its line has a reader -- the add-in (fusLog's tunnel) or the DRAPE
    // debug category; on the web build it was a full-size readback + pixel loop on every remask, logged nowhere
    if (drapeProbeWanted()) try {
      const probe = ctx.getImageData(0, 0, w, h).data;
      let painted = 0;
      for (let i = 3; i < probe.length; i += 4) {
        if (probe[i] > 10) painted++;
      }
      const msg = `drape canvas after render: ${painted}/${probe.length / 4} painted (non-transparent) px`;
      dbg('DRAPE', msg);
      try { fusLog('[DRAPE] ' + msg); } catch (_) {}
    } catch (e) {
      const msg = 'drape canvas probe failed: ' + (e && e.message ? e.message : e);
      dbg('DRAPE', msg);
      try { fusLog('[DRAPE] ' + msg); } catch (_) {}
    }

    const THREE = this._THREE;
    const texture = new THREE.CanvasTexture(canvas);
    // SE11c: DRAPE_TEXTURE_FLIPY (drape-svg.js) — settled empirically via
    // scripts/smoke-editor.mjs's `drape-align` mode (real carve-vs-drape
    // data, not reasoning) after two reasoned guesses at this exact value
    // were each wrong at least once; see that constant's own comment.
    // Unaffected by SE11e's map/emissive change — flipY is about WHICH
    // texture row a uv v-value samples, orthogonal to how the material
    // uses the sampled colour.
    texture.flipY = DRAPE_TEXTURE_FLIPY;
    // SE11e amend (Fred): explicit, not relying on CanvasTexture's own
    // defaults — a non-power-of-two canvas silently disables mipmap
    // generation, which is what produced the reported banding on steep
    // groove walls (many texels per screen pixel, no mip level to
    // average them, so a single aliased sample shows through). The
    // caller now rounds w/h to a power of two (nextPow2, drape-svg.js)
    // specifically so `generateMipmaps: true` here actually takes
    // effect instead of being silently downgraded.
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  /**
   * SE11e (amend 2, Fred: "color still needs shading" — NOT unlit): (re)build
   * the drape OVERLAY mesh against the CURRENT terrain geometry. A
   * separate `THREE.Mesh` sharing `this._mesh.geometry` directly (no
   * copy — the SAME position/normal/uv buffers, so the overlay is always
   * pixel- and shading-exact with whatever terrain shape is current)
   * with a LIT `MeshPhongMaterial` — the FIRST amend's `MeshBasicMaterial`
   * (unlit) fixed "black is invisible" (SE11b's additive-emissive bug)
   * but overcorrected: flat, unshaded color reading as a paint sticker
   * rather than the surface's own material.
   *
   * Chose "a separate lit mesh, alpha-blended over the terrain" over the
   * amend's other offered option ("inject into the terrain material via
   * onBeforeCompile, mixing diffuseColor before lighting") because it
   * reaches the SAME visual result — at a painted pixel, `transparent`
   * alpha-blending REPLACES the terrain's colour with the drape's before
   * either one's lighting is computed, exactly like `mix(base, drape,
   * alpha)` — without hand-patching GLSL chunks: no shader-chunk version
   * coupling, no risk of a chunk name changing under a future Three.js
   * bump, testable by reading the material's own declared properties
   * (see tests/drape-mesh.test.js) instead of parsing injected shader
   * source. Reuses the terrain's OWN `specular`/`shininess`/`flatShading`
   * so the drape shades identically to the surface around it (cloning
   * `specular` — a `THREE.Color` — so mutating one material's color
   * object can never leak into the other's).
   *
   * `color: 0xffffff` (white) and no `vertexColors` on this material —
   * the drape's colour comes ONLY from its own texture, deliberately
   * independent of any active thicken/sculpt vertex-colour overlay on
   * the terrain beneath it (SE11b's own root cause was exactly this kind
   * of unwanted mixing, just via a different mechanism).
   *
   * `polygonOffset` (negative factor/units push a polygon TOWARD the
   * camera) keeps this exactly-coincident overlay from z-fighting with
   * the terrain surface it's drawn on top of — checked at a steep,
   * close-up angle in Fusion (WORK-LOG SE11e amend 2), no flicker.
   * `depthWrite: false` is the standard practice for a transparent
   * overlay — it still depth-TESTS against (renders behind) anything
   * genuinely in front of it, it just doesn't block something
   * transparent rendered after it from also showing through.
   *
   * Always removes any EXISTING drape mesh first — called after every
   * update() rebuild, when the terrain geometry it must match is brand
   * new, so a stale overlay would be pointing at now-disposed geometry.
   * No-ops (leaves it removed) when there's no drape texture or no
   * terrain mesh yet.
   */
  /** The drape overlay's own LIT material, matching whatever base material it's drawn on top of
   *  (specular/shininess/flatShading/side) -- shared by the terrain's own overlay (_rebuildDrapeMesh)
   *  and the frame rim's own overlay (_applyFrame, H23 item 67), so there's one recipe, not two. */
  _drapeOverlayMaterial(baseMat, map = this._drapeTexture) {
    const THREE = this._THREE;
    return new THREE.MeshPhongMaterial({
      map,
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: baseMat.side,
      specular: baseMat.specular ? baseMat.specular.clone() : undefined,
      shininess: baseMat.shininess,
      flatShading: baseMat.flatShading,
    });
  }

  /** The rim's drape overlay (_applyFrame's frameRimDrapeMesh) made again for the drape now set: the same mesh _applyFrame
   *  makes (the rim's shared geometry, _drapeOverlayMaterial), none without a drape or a rim. */
  _rebuildFrameRimDrape() {
    if (this._frameRimDrapeMesh) {
      this._scene.remove(this._frameRimDrapeMesh);
      this._frameRimDrapeMesh.material.dispose();
      this._frameRimDrapeMesh = null;
    }
    const rim = this._frameRimMesh;
    if (rim && this._drapeTexture) {
      this._frameRimDrapeMesh = new this._THREE.Mesh(rim.geometry, this._drapeOverlayMaterial(rim.material));
      this._scene.add(this._frameRimDrapeMesh);
    }
  }

  _rebuildDrapeMesh() {
    if (this._drapeMesh) {
      this._scene.remove(this._drapeMesh);
      this._drapeMesh.material.dispose();
      this._drapeMesh = null;
    }
    this._removeBackDrape();
    if (this._mesh) this._buildBackDrape();
    if (!this._drapeTexture || !this._mesh) return;
    const THREE = this._THREE;
    const mat = this._drapeOverlayMaterial(this._mesh.material);
    let geometry = this._mesh.geometry;
    // H23 item 67 ('Colour edges' OFF): paint the drape on the top/bottom
    // caps only, not the side walls -- a separate, lightweight geometry
    // SHARING the terrain's own position/uv/normal/color attribute objects
    // (no copy, same reason as the shared-geometry case above) but with a
    // top-cap-only index, so the walls show through the plain terrain mesh
    // underneath instead. Never disposed (same discipline as the shared
    // geometry case: dispose() would free the attribute buffers THIS
    // geometry shares with this._mesh.geometry, breaking the base mesh
    // too) -- a stale wrapper object is simply garbage-collected.
    if (this._meshIsSolid && !this._colourEdges) {
      const capGeom = new THREE.BufferGeometry();
      for (const name of ['position', 'uv', 'normal', 'color']) {
        if (geometry.attributes[name]) capGeom.setAttribute(name, geometry.attributes[name]);
      }
      capGeom.setIndex(geometry.userData?.adaptiveCaps || topCapIndices(this._lastNx, this._lastNz));
      geometry = capGeom;
    }
    // a board with BACK FEATURES: the top's colours stay off the back cap (its own drape is the back features', below)
    if (this._meshIsSolid && this._backDrapeOn && geometry.index) geometry = this._shareGeometry(geometry, bottomCapSplit(geometry.index.array, this._lastNx * this._lastNz).keep);
    this._drapeMesh = new THREE.Mesh(geometry, mat);
    this._drapeMesh.visible = this._mesh.visible;
    this._scene.add(this._drapeMesh);
  }

  /** A wrapper geometry SHARING `geometry`'s attribute objects (never disposed: see _rebuildDrapeMesh) with its own index, and
   *  `uv` replaced when given. */
  _shareGeometry(geometry, index, uv = null) {
    const THREE = this._THREE;
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'uv', 'normal', 'color']) if (geometry.attributes[name]) g.setAttribute(name, geometry.attributes[name]);
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    return g;
  }
  /** The back features' drape: the back cap only, its uvs mirrored (the texture is drawn as the back is seen). */
  _buildBackDrape() {
    const geometry = this._mesh && this._mesh.geometry;
    if (!this._backDrapeOn || !this._backDrapeTexture || !this._meshIsSolid || !geometry || !geometry.index || !geometry.attributes.uv) return;
    const THREE = this._THREE;
    const { bottom } = bottomCapSplit(geometry.index.array, this._lastNx * this._lastNz);
    if (!bottom.length) return;
    const g = this._shareGeometry(geometry, bottom, mirroredUvs(geometry.attributes.uv.array));
    this._backDrapeMesh = new THREE.Mesh(g, this._drapeOverlayMaterial(this._mesh.material, this._backDrapeTexture));
    this._backDrapeMesh.visible = this._mesh.visible;
    this._scene.add(this._backDrapeMesh);
  }
  _removeBackDrape() {
    if (!this._backDrapeMesh) return;
    this._scene.remove(this._backDrapeMesh);
    this._backDrapeMesh.material.dispose();
    // never geometry.dispose(): it would free the attribute buffers it SHARES with the terrain mesh (_rebuildDrapeMesh's rule)
    this._backDrapeMesh = null;
  }
  /** BACK FEATURES: the back features' colour texture (or null) and whether the board has back features at all (`on`: the top's
   *  colours then stay off the back cap). Off: the drape exactly as before. */
  setBackDrape(texture, on) {
    if (this._backDrapeTexture && this._backDrapeTexture !== texture) this._backDrapeTexture.dispose();
    this._backDrapeTexture = texture || null;
    this._backDrapeOn = !!on;
    this._rebuildDrapeMesh();
    this._needsRender = true;
  }

  /** Set (or clear, with null) the drape texture and rebuild the overlay
   *  mesh that shows it (_rebuildDrapeMesh above). Disposes the previous
   *  texture — buildDrapeTexture makes a fresh CanvasTexture on every
   *  refresh, so without this every edit would leak one GPU texture. */
  setDrapeTexture(texture) {
    const changed = (this._drapeTexture || null) !== (texture || null);
    if (this._drapeTexture && this._drapeTexture !== texture) {
      this._drapeTexture.dispose();
    }
    this._drapeTexture = texture || null;
    this._rebuildDrapeMesh();
    // bricks speed review B1 (2026-12-28): a colour pick builds no new heights (core/engine/rebuild.js BUILD_VIA_MASKS_KEYS),
    // so no update() re-applies the frame -- the parts of it that read the drape follow a NEW texture here: the Colour-edges
    // walls (sampled from it: the frame made again, as setColourEdges does) else only the rim's drape overlay (MEASURED,
    // phone rig CPU x4: the whole frame again was ~800 ms per new texture; nothing else _applyFrame makes reads the drape)
    // (2026-12-29: the walls are recoloured in place -- frame-mesh.js recolourFrameEdges, the same colours as making them
    // again; the frame is made again only when a wall cannot be)
    if (changed && this._frameMeshes && this._frameMeshes.length) {
      if (this._colourEdges && !recolourFrameEdges(this._frameMeshes, edgeSamplerOf(this))) this.refreshFrame();
      else this._rebuildFrameRimDrape();
    }
    this._needsRender = true;
    this._onGeometry?.(); // the ESP board's piece colour follows the paint (no geometryRev: the shape is the same)
  }

  /** H23 item 67: toggle the side walls (and the frame/window walls) between
   *  the artwork colour at each edge point and today's plain wood/heat-map
   *  look. The top surface is unaffected either way (it always shows the
   *  drape, same as before this item) -- a lightweight, no-rebuild update,
   *  same shape as setCurvesVisible/setGroundGridVisible. */
  setColourEdges(v) {
    this._colourEdges = !!v;
    this._rebuildDrapeMesh();
    this.refreshFrame();
    this._needsRender = true;
  }

  goHome() {
    const [x, y] = this._stockReach || [0, 0]; // the stock drawn round the board is in the view too
    this._orbit.goHome(Math.max(this._lastWidth, 2 * x), Math.max(this._lastHeight, 2 * y));
  }
  /** The whole board in view again after the view box changed size (the ESP panel's whole-sidebar hide): the app's own
   *  stock fit (OrbitController.fitToStock) at the canvas's size now, the view direction kept. */
  fitToBoard()                { this._orbit.refit(this._lastW, this._lastH, ...(this._lastZRange || [0, 0])); this._needsRender = true; }
  /** Turn the view as a mouse drag of (dx, dy) px would (the game controller's stick, main/gamepad-input.js). */
  orbitBy(dx, dy)             { this._orbit.orbitBy(dx, dy); }
  /** Pan as a mouse pan-drag of (dx, dy) px would (the game controller's right stick, sideways). */
  panBy(dx, dy)               { this._orbit.panBy(dx, dy); this._needsRender = true; }
  animateTo(theta, phi)       { this._orbit.animateTo(theta, phi); }
  setSculptMode(config)       { this._sculpt.setMode(config); }
  isOnSculptBoard(x, y)       { return this._sculpt.isOnBoard(x, y); }
  setCurvesVisible(visible) {
    this._curvesVisible = visible;
    if (this._mesh)      this._mesh.visible      = !visible;
    // SE11e: the drape overlay sits directly on the terrain surface —
    // hide it in lockstep, or it'd render as colour floating in space
    // once the surface it's drawn on top of disappears.
    if (this._drapeMesh) this._drapeMesh.visible = !visible;
    for (const m of this._selOutlineMeshes || []) m.visible = !visible; // the selection outline too
    if (this._backDrapeMesh) this._backDrapeMesh.visible = !visible;
    if (this._curves)    this._curves.visible    =  visible;
    this._needsRender = true;
  }

  /** STL-RELIEF: the STL ghosts (core/stl/ghost.js ghostGeometry: scene-space positions, indices, per-vertex colours). Replaces
   *  the previous ones; [] removes them. Overlay meshes of their own, never part of the terrain, never saved or exported. */
  setStlGhosts(rawList) {
    const THREE = this._THREE;
    for (const m of [...(this._stlGhosts || []), ...(this._stlMeetLines || [])]) {
      this._scene.remove(m); m.geometry.dispose(); m.material.dispose();
      for (const ch of m.children || []) { ch.geometry?.dispose(); ch.material?.dispose(); } // a crop preview's faint part
    }
    this._stlGhosts = [];
    this._stlMeetLines = [];
    // Fred 2026-11-22 (claude 47): trimmed to the SAME outline the terrain is (_trimPoly, _applyFrame; none = the board
    // rectangle the terrain grid covers -- Fred 2026-12-27: it trimmed nothing there, an STL past the board hung over the
    // ground); the untrimmed list is kept so a frame change alone (refreshFrame) re-trims them
    this._stlGhostSrc = rawList || [];
    const g0 = this._lastGrid;
    const loop = this._trimPoly || (g0 ? [{ x: -g0.W / 2, y: -g0.H / 2 }, { x: g0.W / 2, y: -g0.H / 2 }, { x: g0.W / 2, y: g0.H / 2 }, { x: -g0.W / 2, y: g0.H / 2 }] : null);
    const list = this._stlGhostSrc.map((g) => trimGhost(g, loop));
    for (const g of list) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(g.colours, 3));
      geo.setIndex(new THREE.BufferAttribute(g.indices, 1));
      geo.computeVertexNormals();
      // single-sided (Fred 2026-12-27, claude 64): only the faces looking at the viewer; the underside is not built (ghost.js STL_GHOST_UNDERSIDE_NZ)
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.78, side: THREE.FrontSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 5;
      mesh.userData.stlId = g.id; // the placement gizmo picks a ghost by its layer id
      // STL-CROP: the part the pending crop cuts away (ghost.js cutIndices), faint, as a child (it moves with the ghost in a drag)
      if (g.cutIndices && g.cutIndices.length) {
        const cg = new THREE.BufferGeometry();
        cg.setAttribute('position', geo.getAttribute('position'));
        cg.setIndex(new THREE.BufferAttribute(g.cutIndices, 1));
        const L = CROP_PREVIEW_LOOK;
        const faint = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: L.faintColour, transparent: true, opacity: L.faintOpacity, depthWrite: false, side: THREE.FrontSide }));
        faint.renderOrder = 5;
        faint.userData.stlId = g.id;
        mesh.add(faint);
      }
      this._scene.add(mesh);
      this._stlGhosts.push(mesh);
      // no meet line is drawn (Fred 2026-11-22: "only keep red"; ghost.js meetLine stays computed)
    }
    this._stlGizmo?.setGhosts(list, { meshes: this._stlGhosts, lines: this._stlMeetLines });
    this._needsRender = true;
  }

  /** SELECTION OUTLINE (owner 2026-12-27): the selected row's footprint as a signed distance field (selection-outline.js
   *  outlineField: { bytes, rangeIn, any } + { nx, nz, colour }), or null = none. Drawn on the terrain's top and the frame
   *  rim until replaced; a field made on another grid waits (hidden) for the next one. Never in a snapshot, never exported. */
  setSelectionOutline(o) {
    if (this._selOutline && this._selOutline.texture) this._selOutline.texture.dispose();
    this._selOutline = o && o.bytes ? { ...o, texture: null } : null;
    rebuildSelectionOutline(this);
    this._needsRender = true;
  }

  /** STL-RELIEF gizmo: { commit(id, {x?, y?, z?, rotZ?}), pick(id), isLocked(), activeId() } from main/ (main/stl-panel.js). */
  setStlGizmoHandlers(handlers) { this._stlGizmo.setHandlers(handlers); this._needsRender = true; }

  /** PNG data URL of the current scene at a custom resolution. */
  getSnapshot(width = 400, height = 300) {
    const renderer = this._renderer;
    // a thumbnail / export view never shows the placement ghost, its meet line or the gizmo (only the visible ones come back)
    const overlays = [...(this._stlGhosts || []), ...(this._stlMeetLines || []), ...(this._stlGizmo?.sceneObjects() || []), ...(this._selOutlineMeshes || []), ...(this._stockGroup ? [this._stockGroup] : [])].filter((o) => o.visible);
    for (const m of overlays) m.visible = false;
    const oldW = this._canvas.width;
    const oldH = this._canvas.height;
    const oldAspect = this._camera.aspect;

    renderer.setSize(width, height, false);
    this._camera.aspect = width / height;
    this._camera.updateProjectionMatrix();

    renderer.render(this._scene, this._camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');

    renderer.setSize(oldW, oldH, false);
    this._camera.aspect = oldAspect;
    this._camera.updateProjectionMatrix();
    for (const m of overlays) m.visible = true;
    return dataUrl;
  }

  dispose() {
    this.setStlGhosts([]);
    this.setStockOutline(null);
    this._plotRev = (this._plotRev || 0) + 1; this._clearPlotOverlay();
    cancelAnimationFrame(this._animId);
    this._ro.disconnect();
    this._groundGrid.dispose();
    this._sculpt.dispose();
    this._stlGizmo?.dispose();
    if (this._drapeMesh) { this._scene.remove(this._drapeMesh); this._drapeMesh.material.dispose(); }
    this._removeBackDrape();
    if (this._backDrapeTexture) this._backDrapeTexture.dispose();
    if (this._frameRimDrapeMesh) { this._scene.remove(this._frameRimDrapeMesh); this._frameRimDrapeMesh.material.dispose(); }
    if (this._drapeTexture) this._drapeTexture.dispose();
    clearSelectionOutline(this);
    if (this._selOutline && this._selOutline.texture) this._selOutline.texture.dispose();
    this._renderer.dispose();
    if (this._viewCube) this._viewCube.dispose();
    if (this._homeBtn)  this._homeBtn.remove();
  }

  // ── Internal ────────────────────────────────────────────────────────

  /** ESP panel: `fn()` after each geometry change (null: none). */
  setOnGeometry(fn) { this._onGeometry = fn || null; }
  /** fn() after each geometry change too, beside the ESP board's one slot (main/selection-outline.js). Returns an unsubscribe. */
  addGeometryListener(fn) { (this._geometryListeners ||= new Set()).add(fn); return () => this._geometryListeners.delete(fn); }
  /** The geometry's change count (each update() and refreshFrame()). */
  get geometryRev() { return this._geometryRev; }
  /** The ESP board's 3D piece: the drawn terrain (its trimmed index) and the frame's meshes (board-mesh.js
   *  BOARD_MESH_PARTS) merged in the board's frame, { positions, indices, closed, roll, ... }; null before a build.
   *  `colours: true` (a Palette 0.67 board): also `faces` = board-mesh.js boardFaceColours over the same parts, the drape
   *  drawn where this preview draws it -- the terrain whole, or its caps only when 'Colour edges' is off on a solid board
   *  (_rebuildDrapeMesh), and the parts in BOARD_DRAPED_PARTS (the rim, _applyFrame).
   *  `fine: true` (a Palette 0.72+ board, board-mesh.js BOARD_FINE): the client's input for its fine and zoom levels --
   *  the draped triangles a colour edge crosses refined (refineBoardParts), new arrays: the drawn meshes are only read. */
  boardMesh({ colours = false, fine = false } = {}) {
    const drawn = boardMeshParts(this._mesh, this._frameMeshes);
    if (!fine) {
      const mesh = mergeBoardMesh(drawn);
      if (!mesh) return mesh;
      mesh.lightMask = boardLightMask(drawn);
      if (!colours) return mesh;
      mesh.faces = boardFaceColours(drawn, TerrainPreview.prototype._drapePixels.call(this), boardDrapeOf(this));
      return mesh;
    }
    return runSteps(boardMeshSteps(this, { colours }));
  }
  /** The fine piece (Palette 0.72, `fine` above) a slice at a time: a generator for main/esp-panel.js to run between
   *  frames (board-mesh.js runSteps runs it at once). Reads the drawn meshes and the drape canvas when it starts. */
  boardMeshSteps({ colours = true } = {}) { return boardMeshSteps(this, { colours }); }
  /** The drape canvas's pixels now ({ pixels: RGBA, width, height }; no drape: pixels null). One read a call. */
  _drapePixels() {
    const cv = this._drapeTexture?.image;
    if (cv && typeof cv.getContext === 'function' && cv.width > 0 && cv.height > 0) {
      const c = cv.getContext('2d');
      if (c) return { pixels: c.getImageData(0, 0, cv.width, cv.height).data, width: cv.width, height: cv.height };
    }
    return { pixels: null, width: 0, height: 0 };
  }
  /** The ESP board's piece colour now (board-mesh.js boardPieceColour: the colour that covers the most of the drawn top,
   *  the drape's paint where it covers, else the terrain's own), '#rrggbb'. One read of the drape canvas a call. */
  boardColour() {
    const g = this._mesh?.geometry;
    return boardPieceColour({ ...TerrainPreview.prototype._drapePixels.call(this), uvs: g?.attributes?.uv?.array, indices: g?.index?.array });
  }

  /** FB-APP S3 (F7): `fn(widthIn, heightIn) -> frameSolidSpec | null`. */
  setFrameProvider(fn) { this._frameProvider = fn || null; this.refreshFrame(); }

  /** Re-apply the frame live (record / wood change), without a terrain rebuild. */
  refreshFrame() {
    this._applyFrame();
    if (this._stlGhostSrc && this._stlGhostSrc.length) this.setStlGhosts(this._stlGhostSrc); // the new outline trims them
    if (this._plotPens) this._rebuildPlotOverlay(); // and the drawing
    this._needsRender = true;
    noteGeometryChange(this);
  }

  _clearFrameMeshes() {
    for (const obj of this._frameMeshes) {
      this._scene.remove(obj);
      obj.geometry?.dispose();
      obj.material?.dispose();
    }
    this._frameMeshes = [];
  }

  /** The thin-spot markers that are on the board as drawn: a spot in stock the frame trims away is skipped (Fred:
   *  the "0.112" label pointed at nothing -- the thicken check runs on the whole stock rectangle). */
  _visibleWorstPts() {
    const pts = this._worstPts || [];
    const poly = this._trimPoly;
    return poly ? pts.filter((p) => pointInPolygon(p.x, p.y, poly)) : pts;
  }

  _applyFrame() {
    clearSelectionOutline(this); // it may draw on the rim about to go
    this._frameRimMesh = null;
    this._clearFrameMeshes();
    if (this._frameRimDrapeMesh) {
      this._scene.remove(this._frameRimDrapeMesh);
      this._frameRimDrapeMesh.material.dispose();
      this._frameRimDrapeMesh = null;
    }
    if (!this._mesh || !this._lastGrid) return;
    const g = this._lastGrid;
    const spec = this._frameProvider ? this._frameProvider(g.W, g.H) : null;
    try { this._trimPoly = spec ? frameLoopsWorld(spec, g).panel : null; } catch (_) { this._trimPoly = null; }
    this._leaders.setData(this._visibleWorstPts(), this._showLeaders);
    // H23 item 67: the one shared artwork-colour sampler, read from the SAME
    // drape canvas the top surface's own overlay samples (sampleDrapeUV,
    // drape-svg.js) -- only when the toggle is on and a drape exists; the
    // walls fall back to applyFrameToPanel's own existing heat-map colour
    // otherwise (undefined edgeSampler reproduces the exact pre-item-67
    // behaviour, see that function's own doc comment).
    const edgeSampler = edgeSamplerOf(this);
    for (const m of perfStage('frame:panel', () => applyFrameToPanel(this._THREE, this._mesh, g, spec, edgeSampler))) {
      this._scene.add(m);
      this._frameMeshes.push(m);
      // The rim is the TOP SURFACE's own trimmed boundary strip -- it shows
      // the drape unconditionally (like the rest of the top), NOT gated by
      // colourEdges (that toggle is about the WALLS only). A separate
      // overlay (not pushed into _frameMeshes, whose own cleanup disposes
      // each mesh's geometry -- this one SHARES the rim's geometry, same
      // "never dispose a shared geometry" discipline as _rebuildDrapeMesh).
      if (m.name === 'frame-panel-rim') this._frameRimMesh = m;
      if (m.name === 'frame-panel-rim' && this._drapeTexture) {
        const rimMat = this._drapeOverlayMaterial(m.material);
        this._frameRimDrapeMesh = new this._THREE.Mesh(m.geometry, rimMat);
        this._scene.add(this._frameRimDrapeMesh);
      }
    }
    perfStage('frame:selectionOutline', () => rebuildSelectionOutline(this)); // the selection outline follows the new terrain / trim
  }

  _dispose() {
    clearSelectionOutline(this); // before the terrain it shares buffers with goes (only its own index is freed)
    this._frameRimMesh = null;
    this._clearFrameMeshes();
    // H23 item 67: shares the rim mesh's own geometry (just disposed by
    // _clearFrameMeshes above, since the rim IS one of _frameMeshes) --
    // dispose only this overlay's own material, same discipline as the
    // terrain drape mesh below.
    if (this._frameRimDrapeMesh) {
      this._scene.remove(this._frameRimDrapeMesh);
      this._frameRimDrapeMesh.material.dispose();
      this._frameRimDrapeMesh = null;
    }
    if (this._mesh)   { this._scene.remove(this._mesh);   this._mesh.geometry.dispose();  this._mesh.material.dispose(); }
    // SE11e: the drape mesh SHARES this geometry (just disposed above) —
    // remove it and dispose only its own material, never the geometry a
    // second time. update() rebuilds it fresh against the new terrain
    // mesh via _rebuildDrapeMesh() right after this runs.
    if (this._drapeMesh) {
      this._scene.remove(this._drapeMesh);
      this._drapeMesh.material.dispose();
      this._drapeMesh = null;
    }
    this._removeBackDrape();
    if (this._curves) {
      this._scene.remove(this._curves);
      this._curves.children.forEach(l => l.geometry.dispose());
    }
    // Sculpt overlays are intentionally NOT cleared here — a selection
    // survives mesh rebuilds triggered by onDelta.
    for (const obj of this._solidMeshes) {
      this._scene.remove(obj);
      obj.geometry?.dispose();
      obj.material?.dispose();
    }
    this._solidMeshes = [];
    this._mesh = null; this._curves = null;
  }

  /** Ask for the drawing buffer to follow the canvas box. Applied by the render loop at the START of its next frame
   *  (_applyResize), right before that frame's render -- never in a separate rAF callback: a buffer resize CLEARS the
   *  canvas, and a separate callback queued after the loop's cleared the frame the loop had just drawn (Fred 2026-12-23:
   *  the 3D view went black for the whole phone divider drag; measured 39 of 84 composited frames black). */
  _resize() {
    this._resizePending = true;
    this._needsRender = true;
  }

  _applyResize() {
    this._resizePending = false;
    const rect = this._canvas.getBoundingClientRect();
    const w = rect.width  || this._canvas.clientWidth;
    const h = rect.height || this._canvas.clientHeight;
    if (w <= 0 || h <= 0) return;
    const pr = window.devicePixelRatio;
    const now = this._renderer.getSize(this._sizeProbe || (this._sizeProbe = new this._THREE.Vector2()));
    // a write of the same size still clears the buffer (a canvas width/height write always does): only a real change resizes
    if (this._renderer.getPixelRatio() !== pr || now.x !== w || now.y !== h) {
      this._renderer.setPixelRatio(pr);
      this._renderer.setSize(w, h, false);
      if (this._viewCube) this._viewCube.resize();
    }
    this._orbit.updateFrustum();
    this._needsRender = true;
  }

  _initUI() {
    const parent = this._canvas.parentElement || document.body;

    this._viewCube = new ViewCube(parent, (t, p) => this._orbit.animateTo(t, p));

    const btn = document.createElement('button');
    this._homeBtn = btn;
    btn.className = 'view-home'; // placed by main/canvas-corners.js CANVAS_CORNERS, under the view cube (this pin is until then)
    btn.title = HOME_BUTTON_TITLE; // item 51: each press goes to the next declared home view
    btn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
        <polyline points="9 22 9 12 15 12 15 22"></polyline>
      </svg>
    `;
    Object.assign(btn.style, {
      position: 'absolute', top: '135px', right: '20px',
      width: '32px', height: '32px', padding: '0',
      background: 'rgba(255, 255, 255, 0.82)', border: '1px solid #ccc',
      borderRadius: '4px', color: '#111', cursor: 'pointer',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      transition: 'all 0.15s', zIndex: '10',
      boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
    });
    btn.onmouseenter = () => {
      btn.style.background  = '#fff';
      btn.style.borderColor = '#aaa';
      btn.style.color       = '#0066cc';
    };
    btn.onmouseleave = () => {
      btn.style.background  = 'rgba(255, 255, 255, 0.82)';
      btn.style.borderColor = '#ccc';
      btn.style.color       = '#111';
    };
    btn.onclick = () => this.goHome();
    parent.appendChild(btn);
  }

  _bindEvents() {
    const el = this._canvas;
    el.oncontextmenu = e => e.preventDefault();

    el.addEventListener('mousedown', e => {
      if (this._sculpt.tryHandleCanvasMousedown(e)) return;
      if (this._stlGizmo.tryHandleCanvasMousedown(e)) return;
      this._orbit.handleCanvasMousedown(e);
    });

    el.addEventListener('mousemove', e => {
      this._sculpt.handleCanvasMousemove(e);
    });

    el.addEventListener('mouseleave', () => {
      this._sculpt.handleCanvasMouseleave();
    });

    window.addEventListener('mousemove', e => {
      if (this._sculpt.tryHandleWindowMousemove(e)) return;
      if (this._stlGizmo.tryHandleWindowMousemove(e)) return;
      this._orbit.tryHandleWindowMousemove(e);
    });

    window.addEventListener('mouseup', () => {
      this._sculpt.handleWindowMouseup();
      this._stlGizmo.handleWindowMouseup();
      this._orbit.handleWindowMouseup();
    });

    // STL gizmo: Escape or a lost pointer (the window loses focus) cancels a drag -- the ghost goes back, nothing is written
    window.addEventListener('keydown', e => this._stlGizmo.handleKeydown(e));
    window.addEventListener('blur', () => this._stlGizmo.handleBlur());

    // Wheel is registered passive so modern browsers can keep
    // compositing while high-frequency wheel/trackpad events fire (BUG-08).
    // The page wouldn't scroll over the canvas anyway — the canvas has
    // no scrollable content — but if the surrounding layout ever does,
    // CSS `overscroll-behavior: contain` on the canvas keeps the chain
    // from bubbling up to the document.
    try { el.style.overscrollBehavior = 'contain'; } catch (_) {}
    el.addEventListener('wheel', e => this._orbit.handleWheel(e), { passive: true });

    // Touch.
    el.addEventListener('touchstart', e => {
      if (e.touches.length === 1) {
        const touch = e.touches[0];
        if (this._sculpt.tryHandleTouchstart(touch)) {
          e.preventDefault();
          return;
        }
        if (this._stlGizmo.tryHandleTouchstart(touch)) {
          e.preventDefault();
          return;
        }
        this._orbit.beginTouchOrbit(touch);
      } else if (e.touches.length === 2) {
        this._stlGizmo.cancel(); // a second finger = a pinch: an STL drag in progress goes back, nothing is written
        this._orbit.beginTouchPinch(e.touches[0], e.touches[1]);
      }
    }, { passive: false });

    el.addEventListener('touchmove', e => {
      if (e.touches.length === 1 && this._sculpt.tryHandleTouchmove(e.touches[0])) {
        e.preventDefault();
        return;
      }
      if (e.touches.length === 1 && this._stlGizmo.tryHandleTouchmove(e.touches[0])) {
        e.preventDefault();
        return;
      }
      if (e.touches.length === 1) {
        e.preventDefault();
        this._orbit.handleTouchOrbitMove(e.touches[0]);
      } else if (e.touches.length === 2) {
        e.preventDefault();
        // Seat D 2026-10-08 (phone, real touch): a second finger that lands OFF this canvas -- on the view cube's own
        // 160 px canvas over the top-right corner (a quarter of a phone's 3D view) -- fires its touchstart there, never
        // here, so the pinch never began and every pinch near the middle did nothing. The moves of both fingers do
        // come here (a touch's events go to the target its FIRST finger started on): begin the pinch on the first.
        if (!this._orbit._touchPan) this._orbit.beginTouchPinch(e.touches[0], e.touches[1]);
        this._orbit.handleTouchPinchMove(e.touches[0], e.touches[1]);
      }
    }, { passive: false });

    el.addEventListener('touchend', e => {
      if (e.touches.length === 0) {
        this._sculpt.handleTouchend();
        this._stlGizmo.handleTouchend();
        this._orbit.endTouch();
      } else if (e.touches.length === 1 && this._orbit._touchPan) {
        // one finger of a pinch lifted: the other one orbits from HERE, not from where it first touched (the stale
        // start jumped the view -- the same release jump the 2D editor had)
        this._orbit.endTouch();
        this._orbit.beginTouchOrbit(e.touches[0]);
      }
    });
    el.addEventListener('touchcancel', () => this._stlGizmo.cancel()); // a lost touch: the STL drag goes back, nothing is written
  }

  /** Z ruler: on only while the camera sits in an exact side view (z-scale.js exactSideView). */
  _syncZScale() {
    const q = this._camera.quaternion;
    if (q) this._groundGrid.setViewDirection(viewDirOf(q));
  }

  _startLoop() {
    let firstFrame = true;
    const loop = () => {
      this._animId = requestAnimationFrame(loop);
      if (this._resizePending) this._applyResize(); // the buffer resize and this frame's render, in one callback (_resize)
      if (this._orbit.step()) this._needsRender = true;
      if (this._stlGizmo?.sync()) this._needsRender = true; // the STL handles: shown / hidden (lock, sculpt) / rescaled with the zoom

      if (this._needsRender) {
        // the view's box out of the layout (main/esp-panel-hide.js 'view': the 3D is on the ESP board only): nothing is
        // drawn on screen (the board draws its own piece, boardMesh)
        if (this._canvas.clientWidth > 0) {
          this._syncZScale();
          if (this._viewCube) {
            this._viewCube.sync(this._camera);
            this._viewCube.render();
          }
          this._renderer.render(this._scene, this._camera);
        }

        if (firstFrame && this._mesh) {
          firstFrame = false;
          this._canvas.classList.add('ready');
        }

        if (this._worstPts?.length && this._showLeaders) {
          this._leaders.update(this._camera, this._canvas);
        }
        this._needsRender = false;
      }

      this._sculpt.updateValueBoxPos();
    };
    loop();
  }
}
