import { P, DEFAULT, loadLastSession, saveLastSession, markBootRestoreComplete, lastResult } from '../core/state.js';
import { encodeLayersAttr, decodeLayersAttr } from '../editor/layers-attr.js';
import { reopenKeepingLocks } from '../editor/layers.js';
import { jobProjectOf, deriveJobSteps, normalizeJobTimeline } from '../core/job-timeline.js';
import { NoiseModes, NoiseLabels, REMOVED_FILTERS } from '../core/noise/index.js';
import { syncUItoParam, updateSpacingLabels } from '../core/ui-utils.js';
import { resolveGrid } from '../core/terrain.js';
import { stripOriginalAttrs } from '../core/svg-utils.js';
import { rebuild, whenRebuildIdle } from '../core/engine.js';
import { DRAPE_COVER_CHANGED } from '../core/engine/rebuild.js';
import { beginLoadingSequence, withLoadingStage } from '../core/loading-signal.js';
import { openRebuildHold, joinRebuildHold, isRebuildHeld, deferToHold } from '../core/engine/scheduler.js';
import { updatePreviewSculptMode } from '../core/sculpt-interaction.js';
import { updateGlobalButtons, takeSnapshot, globalHistoryLog, setUndoRestoring, isEditorOpen, ensureUndoBaseline, editorApplyBaseline, editorCancelBaseline } from '../core/history.js';
import { AppState } from './app-state.js';
import { markDirty } from '../core/dirty.js';
import { showToast } from '../core/toast.js';

// save audit: the change pipeline's serialize order (see the editor change handler)
let _serializeSeq = 0;
import { refreshAllStampMasks, updateStampMasks } from './stamp-mask-manager.js';
import { perfStage } from '../core/perf-stage.js';
import { VectorEditor } from '../editor/index.js';
import { buildDrapeSvg, nextPow2, hasBackLayers, drapeCoverOf } from '../core/preview/drape-svg.js';
import { dbg, isDebugEnabled } from '../core/debug.js';
import { fusLog } from '../core/fusion-bridge.js';
import { buildSketchManifest } from '../editor/editor-sketch-manifest.js';
import { frameContext, drawFrameProfile } from '../editor/editor-frame-profile.js';
import { isFittedView, applyView } from '../editor/editor-view.js';
import { boardRegion } from '../editor/editor-shape-lattice-interaction.js';
import { FRAME_DEFS, frameParam, normalizeFrameRecord, setFrameRecord, getFrameRecord } from '../core/frame-record.js';
import { syncFramePanel } from './frame-panel.js';
import { syncBackFlatUI } from './back-flat-ui.js';
import { syncFlattenBandUI } from './flatten-band-ui.js';
import { syncShapeFlatUI } from './terrain-shape-flat.js';
import { syncAnatomyUI } from './anatomy-ui.js';
import { syncPlantUI } from './plant-ui.js';
import { syncTextureSymmetryUI } from './texture-symmetry-ui.js';
import { renderTweaksPanel } from '../core/noise/tweaks-ui.js';
import { endEditorSession } from '../editor/editor-text-session.js';
import { brickSetById, FRAME_PRESETS, QUOIN_LEGACY, NEW_BRICK_HEIGHTS } from '../core/bricks/library.js';
import { QUOIN_LEGACY_WRAP } from '../core/bricks/quoin-types.js';
import { ARCH_SPECS, SURROUND_MODES } from '../core/bricks/arch-surround.js';
import { CURVE_END_STONE_LEGACY, CURVE_END_STONE_NEW } from '../core/bricks/stone-slabs.js';
import { paletteCss } from '../core/bricks/palette.js';
import { ROCK_SET_ID, BRICK_SET_IDS, elementSetId, frameLaysAccents } from '../editor/editor-brick-tool.js';
import { accentPanelFor, clampAccentLevel } from '../editor/brick-accents.js';
import { syncPlot } from './plot-controller.js';

/** The frame a fresh start opens on (data/frame-defs: "Template 1 - Hourglass"). */
const FRESH_START_FRAME_TEMPLATE = 'template_1';

// SE3a: snapshot of the unified editor document (P.editorSvg) captured
// when the SVG editor modal opens. The Cancel button restores it — reloads
// the editor from this document and remasks — so closing without applying
// genuinely undoes the in-flight edits (instead of silently keeping them
// because onChange already wrote P.editorSvg + remasked after every edit
// while the user was still typing).
// Audit B1: the brick settings are app state the editor's own undo stack never holds, but every
// Brick-tab change saves them at once -- so Cancel must put them back too, or the panel shows the
// discarded settings over the restored bricks (and the next Generate re-lays them).
// Blind-spot audit B9: the FRAME record likewise (the Frame tab edits it live): Cancel puts it back, or the
// restored bricks sit on the session's new frame.
export const SvgEditorSnapshot = { active: false, editorSvg: null, brickSettings: null, frame: null, fingerprint: null };

/** F35 item 25: what an editor session can change, as one comparable string -- the drawing, the frame record,
 *  the brick settings and the height patches. Taken when the editor opens (SvgEditorSnapshot.fingerprint); the viewport's
 *  [3D] closes without the Apply rebuild when nothing in it changed. */
export function editorSessionFingerprint() {
  return JSON.stringify({
    svg: P.editorSvg ?? null, frame: P.frame ?? null, bricks: P.brickSettings ?? null,
    relief: P.carveZ ?? null, // in-editor-3d.js 'relief': its slider builds no 3D in the editor, so [3D] must see it
    // HEIGHT-PAINTER: the Height tab's patches (their rasters by content hash: the text is never re-read here)
    heights: Array.isArray(P.heightLayers) ? P.heightLayers.map((l) => (l && l.raster ? { ...l, raster: l.raster.h } : l)) : null,
  });
}

/** Cancel's app-state half: put back what the editor session changed outside the drawing's own undo -- the
 *  document, the brick settings and (blind-spot audit B9) the frame record. The frame goes back FIRST: the
 *  restored bricks' laid key names that frame, so its re-lay finds them current and lays nothing. */
export function restoreEditorSnapshotState() {
  P.editorSvg = SvgEditorSnapshot.editorSvg;
  restoreBrickSettings(SvgEditorSnapshot.brickSettings);
  if (SvgEditorSnapshot.frame && JSON.stringify(SvgEditorSnapshot.frame) !== JSON.stringify(P.frame ?? null)) {
    setFrameRecord(SvgEditorSnapshot.frame);
  }
}

/** F35 item 25: close the editor when nothing changed -- Cancel's close without its restore + remask + drape
 *  (there is nothing to restore). */
export function closeEditorUnchanged() {
  const editor = typeof window !== 'undefined' ? window.svgEditor : null;
  SvgEditorSnapshot.active = false; // onCommit's Cancel branch restores only an active snapshot
  if (editor) endEditorSession(editor, { commit: false });
  else document.getElementById('svgEditorModal')?.style.setProperty('display', 'none');
}

/** Put P.brickSettings back IN PLACE (other modules hold the same object, e.g. editor._brickSettings). */
export function restoreBrickSettings(saved) {
  if (!saved || !P.brickSettings) return;
  for (const k of Object.keys(P.brickSettings)) delete P.brickSettings[k];
  Object.assign(P.brickSettings, JSON.parse(JSON.stringify(saved)));
  announceBrickSettingsRestored();
}

/** Audit v2 N2: P.brickSettings was REPLACED from outside the brick panel -- Cancel (above), the session
 *  restore (initApp), a project load or a global undo (snapshot-manager.js applySnapshot). The panel
 *  (main/brick-panel.js) re-syncs every control, editor and sidebar, and the pending state from it. Before
 *  this, only Cancel announced it: after a reload or a load the panels showed the DEFAULTS. */
export function announceBrickSettingsRestored() {
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('brickSettingsRestored'));
}

/**
 * SE8b-2: what editor._onChange(kind) actually runs, declared once — the
 * dispatch's own point: the step that must never run during a drag is
 * `persist` (saveLastSession, a localStorage write), so THAT'S what's
 * conditional, not a scattered `if (kind === 'live')` guard buried in the
 * pipeline body. `_notifyChange`'s two kinds (editor.js): 'live' (at most
 * once per animation frame during a drag) and 'commit' (once per
 * gesture, or the default for any other caller). Every step still runs
 * in the SAME order it always did — nothing about WHAT runs changes.
 */
export const CHANGE_PIPELINE = {
    live:   ['serialize', 'remask'],
    commit: ['serialize', 'persist', 'remask'],
    // item 69: a sidebar write to a layer's tooling field (core/state.js layerToolingChanged) -- re-serialize the
    // roster (data-editor-layers) into P.editorSvg and save it; the sidebar already remasks on its own
    tooling: ['serialize', 'persist'],
};

/** 2026-10-10 (seat A, advisor: one correct update behind the loading stage, never a wrong intermediate one): a board
 *  size change (the sidebar, or an undo / redo of it) is ONE 3D build. Its stages, declared once -- each joins the
 *  rebuild hold (core/engine/scheduler.js) when it starts and closes when done; the build runs after the last:
 *  'editor-resync' (_resyncEditorToStock, below), 'brick-relay' (main/brick-panel.js, the re-lay on the new board),
 *  'change-pipeline' (every editor onChange that runs meanwhile, its remask included). */
export const STOCK_CHANGE_STAGES = ['editor-resync', 'brick-relay', 'change-pipeline'];
/** The boot's restore (initSvgEditor): its one build waits for the drape, which follows the mask pass (see there). */
export const BOOT_RESTORE_STAGES = ['boot-drape'];
/** ...and the work it postpones to its end (deferToHold). MEASURED (phone rig, CPU 4, loaded board):
 *  'stamp-masks': three mask passes per nudge -- the param's own on the OLD editor (2.1 s wall), the resync's, the
 *  re-lay's -- and only the last one's masks reach the build; deferred, the latest pass runs once, on the final editor.
 *  'frame-3d': the Frame panel's sync re-meshed the 3D frame on the OLD terrain (~0.6 s) before the build applies the
 *  frame again on the new one -- dropped when the hold ends in a build (supersededByBuild). */
export const STOCK_CHANGE_DEFERS = ['stamp-masks', 'frame-3d'];

/**
 * F35 item 18 (4), the editor's STATIC backdrop (Fred: the editor loads fast, Apply builds the 3D):
 * the SAME table for a change made while the SVG editor is OPEN (core/history.js isEditorOpen) -- no
 * `remask`, so an in-editor edit never re-masks + rebuilds the 3D (and so never redraws the editor's
 * backdrop, which only follows a rebuild). The document is still serialized + persisted on every
 * commit, exactly as before. The 3D is built once when the session ends: Apply and Cancel are the
 * only ways the modal closes and both already remask (initSvgEditor's onCommit). MEASURED before:
 * one Brick-tab Generate at 0.015 in spacing kept the app busy 8.1 s (2 remasks + a full rebuild).
 */
export const CHANGE_PIPELINE_IN_EDITOR = {
    live:   ['serialize'],
    commit: ['serialize', 'persist'],
    tooling: ['serialize', 'persist'],
};

// The same rule for the changes that do not come through the editor's onChange (the relief height, the Height tab,
// the Frame tab's record writes): core/in-editor-3d.js IN_EDITOR_3D, one row per kind.

/** PERF category timing — off by default (core/debug.js's own gate), so
 *  this costs nothing until switched on. Goes through THREE channels when
 *  on: `dbg()` (site devtools console), `fusLog` (the add-in's log file —
 *  a no-op outside Fusion, see fusion-log.js), and `window.__perfLog`
 *  (SE8b-3: a plain array of `{kind, step, ms}` records) — the structured
 *  one a headless measurement tool (scripts/smoke-editor.mjs's `perf`
 *  mode) reads back directly via CDP, rather than scraping/parsing
 *  formatted console text. Takes the pieces structured (not a
 *  pre-formatted string) so the array entry and the human-readable line
 *  can't drift apart. Exported (despite the underscore — same convention
 *  as SE8a's stripRasterizationFontDefs) for direct testing without
 *  needing a real drag/pipeline run. */
export function _perfLog(kind, step, ms) {
    if (!isDebugEnabled('PERF')) return;
    const msg = `${kind} ${step} ${ms.toFixed(1)}ms`;
    dbg('PERF', msg);
    try { fusLog('[PERF] ' + msg); } catch (_) {}
    if (typeof window !== 'undefined') {
        if (!Array.isArray(window.__perfLog)) window.__perfLog = [];
        window.__perfLog.push({ kind, step, ms });
    }
}

/**
 * Run the CHANGE_PIPELINE for `kind`, timing each step that actually
 * executes. Takes its steps as plain callbacks (`serialize`/`persist`/
 * `remask`) rather than reaching for `window.svgEditor`/`P`/`resolveGrid`
 * directly, so the ORCHESTRATION (which steps run, in what order, timed
 * how) is testable with plain mock functions — no live editor, DOM, or
 * 3D preview needed. `serialize` returning falsy stops the pipeline
 * there (mirrors the ORIGINAL code's `if (svg) { persist; remask }`
 * guard exactly: an editor that isn't drawn yet has nothing to persist
 * or remask either).
 */
export async function runChangePipeline(kind, { serialize, persist, remask }, pipeline = CHANGE_PIPELINE) {
    const steps = pipeline[kind] || pipeline.commit;
    const frameStart = performance.now();
    for (const step of steps) {
        const stepStart = performance.now();
        if (step === 'serialize') {
            const svg = await serialize();
            if (!svg) break;
        } else if (step === 'persist') {
            persist();
        } else if (step === 'remask') {
            await remask();
        }
        _perfLog(kind, step, performance.now() - stepStart);
    }
    _perfLog(kind, 'total', performance.now() - frameStart);
}

/**
 * Resolve the SVG to restore the editor with: the unified source of truth,
 * P.editorSvg. SE4c: the legacy per-stamp-layer `.svg` fallback that used
 * to live here is folded into MIGRATIONS' `legacy-stamp-svg` entry — by the
 * time this is called, a legacy-shaped save has already been migrated into
 * P.editorSvg once, so there's nothing left to fall back to.
 *
 * Shared by BOTH the initial palette-load restore and the modal-reopen path
 * so they can't drift. Reopen used to read `.svg` off ctx.activeLayer(),
 * which in the unified model returns an EDITOR layer (id/name/tooling — no
 * `.svg`), so it passed undefined to open() and reopened blank (RO1).
 */
export function editorRestoreSvg() {
  return P.editorSvg || null;
}

/** Item 37: who builds the 3D at boot -- ONE owner, so a reload never shows an intermediate surface.
 *  'initSvgEditor': a saved drawing exists; the editor's restore masks it (its layers exist only there) and builds.
 *  'initApp': no drawing; initApp builds the plain surface itself (the editor restore does nothing then). */
export function bootBuildOwner() {
  return editorRestoreSvg() ? 'initSvgEditor' : 'initApp';
}

/**
 * Declared one-time migrations, run by `runMigrations(P)` right after P is
 * populated from a save (loadLastSession, or applySnapshot's cloud-project-
 * load path). Each entry's `when` gates on P's CURRENT shape rather than a
 * version number, so running the list twice (e.g. undo/redo going through
 * applySnapshot too) is a no-op once a migration's own `when` stops matching.
 */
export const MIGRATIONS = [
  // 'photo-orientation', 'photo-mirror-mode' and 'photo-edge' (2026-10-10: which way a board's photo sampled) are RETIRED
  // with the photo (Fred 2026-11-23, 'photo-removed' below): they only decided keys nothing reads any more. A board they
  // already wrote keeps its keys in its data.
  {
    id: 'photo-filter-to-layer',
    // 2026-10-10 (Fred: the photo as its own LAYER on top of the chosen filter): a save on the old Photo FILTER becomes
    // the photo layer over a plain filter. Kept after the photo's removal (Fred 2026-11-23) for its noiseType: such a
    // board builds on 'simplex' -- exactly what main built for it with its photo layer off -- never on the default
    // filter 'removed-noise-type-to-default' would pick. Its photo keys are written as before (they are not read).
    when: (p) => p.noiseType === 'photo',
    apply: (p) => {
      p.noiseType = 'simplex';
      p.photoLayer = !p.isolateSkeleton;
      p.photoFilterAmount = 0;
    },
  },
  {
    id: 'photo-removed',
    // Fred 2026-11-23 ("Remove photo"): the photo (Surface > Photo, the editor's Photo tab, the terrain's photo layer) is
    // removed; new textures come from an image imported into a Height patch (core/height/import.js). The DOCUMENTED
    // removal: a board saved with its photo layer on now builds exactly as main 9c3f6618 built it with its photo layer
    // OFF (tests/photo-removed-pin.test.js pins the digests). Its photo keys (photoLayer, photoImageDataUrl, photoEdits,
    // photoPatternId, photoFilterAmount, photoMirrorMode, photoOrientation, photoEdge, filterTweaks.photo) stay in its
    // data untouched (AGENTS.md rule 3) and nothing reads them -- so this entry writes nothing. Each of Fred's cloud
    // boards that used a photo has a '<name> v2' holding the same relief as a height patch ('Photo relief').
    when: (p) => p.photoLayer === true,
    apply: () => {},
  },
  {
    id: 'texture-strength',
    // Fred 2026-11-23 (Terrain Texture > Texture Strength): a board saved before the slider has no textureStrength; absent
    // reads as 1 = the texture exactly as before (core/terrain.js), so this entry writes nothing -- DECLARED so the new
    // default is on the record (tests/texture-strength.test.js pins the heightmap digests against main eb918410).
    when: (p) => p.textureStrength === undefined,
    apply: () => {},
  },
  {
    id: 'texture-relief-raised',
    // Fred 2026-11-30 (Terrain Texture > Relief, Raised | Carved): a board saved before it has no textureRelief; absent reads
    // 'raised' = the grain above the surface exactly as before (core/texture-relief.js), so this entry writes nothing
    // -- DECLARED so the default is on the record (tests/texture-relief.test.js pins the heightmap digests against main 7a7cc9c8).
    when: (p) => p.textureRelief === undefined,
    apply: () => {},
  },
  {
    id: 'lattice-new-stamped',
    // Fred 2026-12-25 (Lattice regions, item 6): a lattice made with '+ Add feature > Lattice' is stamped from the start
    // (main/layer-stack.js NEW_LATTICE_STAMPED: its kind layers' carve on). NEW lattices only: a saved board's kind layers
    // keep the carve they were saved with (editor-lattice-pattern.js LATTICE_KIND_LAYER_DEFAULTS stays carve false for
    // every other way a kind layer is made), and a region's stamp "Same as lattice / Own setting" reads 'Same' unless set
    // apart, never written on load (core/stamp/target.js stampFollowsLattice) -- so this entry writes nothing, DECLARED so
    // the default is on the record (tests/lattice-regions-saved.test.js pins saved box / shape / frame lattices' pieces).
    when: () => false,
    apply: () => {},
  },
  {
    id: 'brick-cover-legacy',
    // Fred 2026-12-27 made a NEW board's bricks Cover and this entry wrote false on a board saved before; Fred 2026-12-28 put
    // the new-board default back to Add (core/state.js brickSettings.cover false). A board saved before has no key (a load
    // replaces brickSettings whole), which reads Add (only === true is Cover) -- what it was saved with -- so this entry now
    // writes nothing, DECLARED so the default is on the record (tests/cover-all-types.test.js still pins a saved board's
    // heights against main e3e7bd04). The Cover default never went live (batch 1227f), so no saved board holds it from there.
    when: () => false,
    apply: () => {},
  },
  {
    id: 'layer-new-cover',
    // Fred 2026-12-27: a Vector / Lattice layer made from now on (editor/layers.js addLayer: '+ Add feature', a first draw, an
    // inner layer, a generated lattice's kind layers) is on Cover (layer.cover true). A saved layer keeps what it was saved
    // with -- absent = Add, never written on load -- so this entry writes nothing, DECLARED so the default is on the record
    // (tests/cover-all-types.test.js pins a saved board's heights against main e3e7bd04).
    when: () => false,
    apply: () => {},
  },
  {
    id: 'mesh-new-cover',
    // Fred 2026-12-27: a Mesh imported from now on is on Cover (core/stl/layer.js STL_NEW_FIELDS, blend 'cover'). A saved Mesh
    // keeps its stored blend -- absent = 'max' (STL_LAYER_DEFAULTS), never written on load -- so this entry writes nothing,
    // DECLARED so the default is on the record (tests/cover-all-types.test.js pins a saved board's heights).
    when: () => false,
    apply: () => {},
  },
  {
    id: 'pixel-new-cover',
    // Fred 2026-12-27 ("pixel features above another should cover them"): a Pixel feature made from now on -- '+ Add feature >
    // Pixel', an imported heightmap -- is on Cover (core/height/layer.js HEIGHT_NEW_FIELDS): where it is painted it sits on the
    // terrain and hides the features below it (any type). NEW features only: a saved one keeps the blend it was saved with, and one saved without the field
    // reads 'add' (HEIGHT_LAYER_DEFAULTS, never written on load) -- so this entry writes nothing, DECLARED so the default is on
    // the record (tests/pixel-cover.test.js pins an old two-feature board's heights against main e3e7bd04).
    when: () => false,
    apply: () => {},
  },
  {
    id: 'layer-surface-follow-new',
    // Fred 2026-12-27 ("a per layer setting that makes a vector or pixel layer from organic follow to flat a slider, and make flat
    // actually flat, and add a follow texture toggle, by default it follows the shape only"; core/stamp/pass-fields.js
    // surfaceFollowOf): a Vector / Lattice layer (editor/layers.js addLayer) or a Pixel feature (core/height/layer.js
    // HEIGHT_NEW_FIELDS) made from now on carries surfaceFlat 0 + surfaceTexture 0 -- Organic, on the terrain's SHAPE, no
    // texture (the Texture slider: 100 % = shape + texture, today's Organic). A saved layer has neither field and keeps its look exactly (its suppression smooths as before; Organic = 0,
    // the old Flat = 1); nothing is written on load -- so this entry writes nothing, DECLARED so the default is on the record
    // (tests/layer-surface-follow.test.js pins a saved Vector board, Organic and Flat, and a saved Pixel board).
    when: () => false,
    apply: () => {},
  },
  {
    id: 'anatomy-none',
    // Fred 2026-12-24 (TERRAIN TEXTURE > Edit Filter > Anatomy, core/noise/anatomy.js): a board saved before it has no
    // anatomy; absent reads 'none' = the filter's own fn, the heights exactly as before, so this entry writes nothing --
    // DECLARED so the default is on the record (tests/anatomy.test.js pins saved boards' digests).
    when: (p) => p.anatomy === undefined,
    apply: () => {},
  },
  {
    id: 'anatomy-controls-default',
    // Fred 2026-12-25 (Edit Filter > Anatomy's body sliders, core/noise/anatomy.js ANATOMY_CONTROLS): a board saved before
    // them has no anatomySoftTissue .. anatomySpine; absent reads the default = today's body bit for bit, so this entry writes
    // nothing -- DECLARED so the default is on the record (tests/anatomy.test.js pins the three styles' digests).
    when: (p) => p.anatomySoftTissue === undefined,
    apply: () => {},
  },
  {
    id: 'anatomy-back-template',
    // Fred 2026-12-28 ("Anatomy doesn't look like anatomy" -> "Back only is good", Back A of the redesign renders,
    // .evidence/anatomy-redesign): the Back style is now a fixed template that carries the board (core/noise/anatomy-back.js;
    // its knobs on anatomy.js ANATOMY_TYPES 'back' `body`: the grain and the Shape hills cut under it). It REPLACED the
    // 2026-12-25 Back in place, under the owner override of 2026-12-26 (a reworked style may replace its code with no
    // old-look pin): a board saved on Back loads with the NEW look; every other style and None lay bit for bit as before.
    // Nothing to rewrite, so this entry writes nothing -- DECLARED so the change is on the record (tests/anatomy.test.js
    // 'Back A' block; tests/heightmap-golden.test.js pins the new Back and the untouched Gaunt / Old female).
    when: (p) => p.anatomy === 'back',
    apply: () => {},
  },
  {
    id: 'anatomy-elder-template',
    // Fred 2026-12-28 (the Old female rework sheet, .evidence/anatomy-redesign/sheet_elder_A_vs_A2_A3.png: "Row 4, A2 bony"):
    // the Old female style is now a fixed template that carries the board (core/noise/anatomy-elder.js; Back's knobs on
    // anatomy.js ANATOMY_TYPES 'elder' `body`), with an S-curved collarbone, a soft costal arch and a shallow fold under the
    // breasts. It REPLACED the 2026-12-25 Old female in place, under the owner override of 2026-12-26 (a reworked style may
    // replace its code with no old-look pin): a board saved on Old female loads with the NEW look; None, Gaunt and Back lay
    // bit for bit as before. Nothing to rewrite, so this entry writes nothing -- DECLARED so the change is on the record
    // (tests/anatomy.test.js 'Old female A2' block; tests/heightmap-golden.test.js pins).
    when: (p) => p.anatomy === 'elder',
    apply: () => {},
  },
  {
    id: 'plant-none',
    // Fred 2026-12-26 (the PLANT panel, core/noise/leaf-veins.js withPlant): a board saved before it has no P.plant; absent
    // reads 'none' = the map's own fn, the heights exactly as before, and its sliders (plantAmount .. plantFollowHillsAmount)
    // are never read -- so this entry writes nothing, DECLARED so the default is on the record (tests/plant-styles.test.js
    // pins the 'none' digests).
    when: (p) => p.plant === undefined,
    apply: () => {},
  },
  {
    id: 'texture-over-cover',
    // Fred 2026-12-27 ("Anatomical and plant also cover the features, can it be a choice"; core/noise/texture-over.js): the
    // Anatomy / Plant panels' "Over features below" (P.anatomyOver / P.plantOver). A NEW board starts on 'intersect' (Fred: new
    // boards on it; core/state.js NEW_BOARD_ONLY_KEYS); a board saved before has neither -- its loaders leave them absent --
    // and keeps 'cover' = the texture runs over the features too, the heights exactly as before (tests/texture-cover-choice.test.js
    // pins a saved board with Anatomy + Plant + a Vector + bricks against the build before the choice).
    when: (p) => p.anatomyOver === undefined || p.plantOver === undefined,
    apply: (p) => { if (p.anatomyOver === undefined) p.anatomyOver = 'cover'; if (p.plantOver === undefined) p.plantOver = 'cover'; },
  },
  {
    id: 'texture-symmetry-shape',
    // Fred 2026-12-26 (TERRAIN TEXTURE > Symmetry, core/fold.js TEXTURE_SYMMETRY: "both texture and shape panels have their
    // own symmetry settings"): a board saved before it has no P.textureSymmetry; absent reads 'shape' = the texture folds
    // by the shape's P.symmetry exactly as before, so this entry writes nothing -- DECLARED so the default is on the record
    // (tests/texture-symmetry.test.js pins saved boards' digests, Mirror X and Mirror X & Y).
    when: (p) => p.textureSymmetry === undefined,
    apply: () => {},
  },
  {
    id: 'detail-respects-symmetry-retired',
    // Fred 2026-12-26 ("some texture setting then becomes redundant"): TERRAIN TEXTURE's 'Detail Respects Symmetry'
    // (P.detailDensityRespectSymmetry) retires into the texture's Symmetry -- the Detail Coverage mask follows the
    // texture's fold. A board saved with it OFF keeps its unfolded mask and its checkbox (main/texture-symmetry-ui.js
    // RESPECT_SYMMETRY_RETIREMENT shows the row on it, decided at load); nothing is rewritten, so this entry writes nothing
    // (tests/texture-symmetry.test.js pins such a board's digest).
    when: (p) => p.detailDensityRespectSymmetry === false,
    apply: () => {},
  },
  {
    id: 'anatomy-chest-link-removed',
    // Fred 2026-12-26 (the Anatomical filter removed, core/noise/index.js REMOVED_FILTERS): its link to the Anatomy styles'
    // sliders (P.anatomyChestLink, 2026-12-25) went with it; nothing reads the key, a board saved with it drops it.
    when: (p) => 'anatomyChestLink' in p,
    apply: (p) => { delete p.anatomyChestLink; },
  },
  {
    id: 'clip-to-stock-top-off',
    // Fred 2026-11-30 (STOCK DIMENSIONS > Flatten above the stock top, core/clip-stock-top.js): a board saved before it has no
    // clipToStockTop; absent reads OFF = the heights exactly as before (nothing is clipped), so this entry writes nothing --
    // DECLARED so the default is on the record (tests/clip-stock-top.test.js pins a saved board's digests against main 2d8da1e2).
    when: (p) => p.clipToStockTop === undefined,
    apply: () => {},
  },
  {
    id: 'terrain-fit-below-zero',
    // Fred 2026-12-25 ("Anatomical has easily flat spots" -> "Fix saved"): a 'fill' board's fit takes its terrain below
    // zero too (core/terrain.js terrainKeepsBelowZero) instead of cutting it flat at the floor. Fred decided saved boards
    // get it as well: a saved 'fill' board with h < 0 now refits (its flat floor patches become relief); one with no
    // h < 0 is bit for bit as before. Writes nothing -- DECLARED so the change is on the record (tests/terrain-fit-below-zero.test.js).
    when: (p) => p.terrainFit === 'fill',
    apply: () => {},
  },
  {
    id: 'terrain-fit-fill-sampler',
    // Fred 2026-12-29 ("Fix the sampler"; saved boards OPEN WITH THE FIX -- an owner override of AGENTS.md rule 3 for this
    // fix only): a 'fill' board's fit range takes in the carve grid's own lowest / highest value (core/terrain.js
    // gridFitRange), so no grid point lands under the floor or over carveZ any more. A saved 'fill' board whose grid stayed
    // inside the reference range is bit for bit as before; one that dipped under (or rose over) refits to floor..carveZ
    // exactly. Writes nothing -- DECLARED so the change is on the record (tests/terrain-fit-fill-sampler.test.js).
    when: (p) => p.terrainFit === 'fill',
    apply: () => {},
  },
  {
    id: 'terrain-fit-legacy',
    // Fred 2026-11-23 ("carve depth Z ... just lifts the model in the air"; "Relief fills it", new boards only): a NEW board's
    // terrain spans 0..carveZ (P.terrainFit 'fill', core/terrain.js TERRAIN_FIT_REF). A board saved before has no terrainFit
    // -- its loaders leave the key absent (core/state.js NEW_BOARD_ONLY_KEYS) -- and keeps the old scale: 'legacy', its
    // heights bit for bit (tests/terrain-fit.test.js pins framed, no-frame and session-restored boards against main 68937a66).
    when: (p) => p.terrainFit === undefined,
    apply: (p) => { p.terrainFit = 'legacy'; },
  },
  {
    id: 'stl-fit-on-insert-legacy',
    // Fred 2026-12-27 (a new Mesh fits the carve depth when added, core/state.js stlFitOnInsert true): a board saved before has
    // no key (NEW_BOARD_ONLY_KEYS) and keeps off, so a Mesh it adds later lands as before. Meshes already on it are never rescaled.
    when: (p) => p.stlFitOnInsert === undefined,
    apply: (p) => { p.stlFitOnInsert = false; },
  },
  {
    id: 'hidden-not-carved',
    // Owner 2026-12-24 ("Hidden layers shouldn't be carved"; old boards: "Old boards just use the new settings"): a layer hidden
    // by its eye is out of the heights, the STL download, the Send and the SVG download (editor/layers.js isExported /
    // carvesNow), on every board. Reverses turn 207 / audit B6 ("hidden is display-only"). The DOCUMENTED change: a board
    // saved with hidden layers now carves without them; its stored flags (visible / carve / showColor) are NOT rewritten, so
    // this entry writes nothing. A board with no hidden layer carves, exports and sends byte-identically
    // (tests/hidden-layers.test.js pins both). A Pixel paint layer's eye already left the heights before this.
    when: (p) => {
      const m = p.editorSvg && p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      try { return !!m && decodeLayersAttr(m[1]).some((l) => l && l.visible === false); } catch (_) { return false; }
    },
    apply: () => {},
  },
  {
    id: 'flatten-band-off',
    // Fred 2026-11-25 (Surface > Flatten band, core/flatten-band.js): a board saved before it has no band keys; absent reads
    // as the band OFF = the heights exactly as before (core/terrain.js applies no weight), so this entry writes nothing --
    // DECLARED so the defaults are on the record (tests/flatten-band.test.js pins a saved board's digests).
    when: (p) => p.bandEnabled === undefined,
    apply: () => {},
  },
  {
    id: 'band-strength-full',
    // Fred 2026-12-26 (Flat Border > Strength): a board saved before it has no bandStrength; absent reads 1 = the band's full
    // pull exactly as before (core/terrain.js scales the weight only below 1), so this entry writes nothing -- DECLARED so the
    // default is on the record (tests/band-strength.test.js pins a band-on heightmap hash).
    when: (p) => p.bandStrength === undefined,
    apply: () => {},
  },
  {
    id: 'back-mode-shell',
    // Fred 2026-11-23 (the Thicken line's Back: Shell / Flat): a board saved before it has no backMode; absent reads 'shell'
    // = the offset shell exactly as before (core/engine/build-thicken-data.js), so this entry writes nothing -- DECLARED so
    // the setting's default is on the record (tests/back-mode.test.js; the saved-board pins in tests/terrain-fit.test.js).
    when: (p) => p.backMode === undefined,
    apply: () => {},
  },
  {
    id: 'flat-base-drop-zero',
    // Fred 2026-11-24 ("Extend below zero is fine": Back = Flat's Base below 0): a board saved before it has no
    // flatBaseDropIn; absent reads 0 = the flat bottom at the stock bottom exactly as before (core/engine/build-thicken-data.js),
    // so this entry writes nothing -- DECLARED so the default is on the record (tests/flat-base-drop.test.js).
    when: (p) => p.flatBaseDropIn === undefined,
    apply: () => {},
  },
  {
    id: 'rim-width-default',
    // Fred 2026-12-28 (Back = Rim, default 3/4 in): a board saved before it has no rimWidthIn; it is read only with Back = Rim,
    // which no board saved before has, so this entry writes nothing -- DECLARED so the default is on the record
    // (tests/rim-back.test.js; the Shell / Flat back hash pins there).
    when: (p) => p.rimWidthIn === undefined,
    apply: () => {},
  },
  {
    id: 'stamp-supersample-4x',
    // Fred 2026-11-30 ("fix it for all boards"): an INTENDED change to how every saved board's Vector stamps carve. A layer's
    // mask was rasterised at one pixel per grid point, so its distance field -- every bit profile's depth and fillet --
    // was terraced about a cell wide (measured on his "Tapered Hourglass 7x9 2026-11-23"). It is now rasterised at
    // core/stamp/supersample.js STAMP_SUPERSAMPLE pixels per cell and read from the anti-aliased edge: the stamps come out
    // smooth and closer to what was drawn (measured on a V-bit stroke: 0.020 in mean too high before, 0.001 now; narrow
    // V-bit crests up to ~0.04 in lower). A ball nose with a fillet keeps the fillet's peak inside its rim until the dome
    // passes it (core/stamp/profiles/ballnose.js filletHoldsPeakInside), as the old rim looked. Nothing in the board's data
    // changes, so this entry writes nothing -- DECLARED so the change is on the record (tests/stamp-supersample.test.js
    // pins the new masks of real boards: a V-bit line with a fillet, a flat-endmill shape, a ball nose with a fillet, text).
    when: (p) => typeof p.editorSvg === 'string' && /data-layer=/.test(p.editorSvg),
    apply: () => {},
  },
  {
    id: 'removed-noise-type-to-next',
    // Fred 2026-12-26 ("Nothing is kept, just notice and use the next filter"): a board on a REMOVED filter
    // (core/noise/index.js REMOVED_FILTERS, one row each) loads on the next filter still in the app, in the old dropdown order;
    // the removed filter's tweaks are dropped, and a toast says so. Runs before the catch-all below.
    when: (p) => typeof p.noiseType === 'string' && Object.prototype.hasOwnProperty.call(REMOVED_FILTERS, p.noiseType),
    apply: (p) => {
      const gone = REMOVED_FILTERS[p.noiseType];
      if (p.filterTweaks) delete p.filterTweaks[p.noiseType];
      p.noiseType = gone.next;
      if (typeof document !== 'undefined') showToast(`${gone.label} was removed: this board now uses ${NoiseLabels[gone.next]}.`, 'info');
    },
  },
  {
    id: 'removed-noise-type-to-default',
    // T78 item 10 (Fred: "Remove the filter"): the Biomechanical filter was
    // removed after two rejected reworks. A save naming a filter that is no
    // longer in the registry loads with the default filter, and that
    // filter's leftover tweak settings are dropped. Covers any future
    // removal the same way.
    when: (p) => typeof p.noiseType === 'string' && !(p.noiseType in NoiseModes),
    apply: (p) => {
      if (p.filterTweaks) delete p.filterTweaks[p.noiseType];
      p.noiseType = DEFAULT.noiseType;
    },
  },
  {
    id: 'legacy-stamp-svg',
    // Pre-SE4 saves carried each layer's drawing as a field on its own
    // P.stampLayers entry; content now lives only in the editor document
    // (P.editorSvg).
    when: (p) => !p.editorSvg && Array.isArray(p.stampLayers) && p.stampLayers.some(l => l && l.svg),
    apply: (p) => {
      const layers = p.stampLayers;
      const bodies = [];
      // One loop over every legacy layer with content, not a .find() —
      // a multi-layer legacy save must land each layer's drawing under
      // its own data-layer group, not just the first.
      const failed = new Set();
      layers.forEach((layer, idx) => {
        if (!layer || !layer.svg) return;
        try {
          // Strict parse first (a save that parses keeps its re-edit attrs byte for byte). An older save whose
          // data-original-svg holds raw markup (invalid XML) parses again with those attrs stripped, as the rasterizer
          // does (core/svg-utils.js stripOriginalAttrs). Still unreadable: the layer keeps its svg (below), never dropped.
          const isSvg = (d) => !!d.documentElement && d.documentElement.nodeName.toLowerCase() === 'svg' && !d.querySelector('parsererror');
          let parsed = new DOMParser().parseFromString(layer.svg, 'image/svg+xml');
          if (!isSvg(parsed)) parsed = new DOMParser().parseFromString(stripOriginalAttrs(layer.svg), 'image/svg+xml');
          if (!isSvg(parsed)) { failed.add(idx); return; }
          const root = parsed.documentElement;
          const metadata = root.querySelector('.editor-metadata');
          if (metadata) metadata.remove();
          Array.from(root.children).forEach((ch) => {
            ch.setAttribute('data-layer', String(idx));
            bodies.push(ch.outerHTML);
          });
        } catch (e) {
          console.warn(`[migration] legacy-stamp-svg: layer ${idx} failed to parse:`, e);
        }
      });

      // Nothing readable at all: the save is left exactly as it was (no editorSvg written), so a later fix can still read it.
      if (failed.size && !bodies.length) { console.warn(`[migration] legacy-stamp-svg: ${failed.size} layer drawing(s) could not be read; save left untouched`); return; }

      // Roster entry per P.stampLayers position (not just the ones with
      // content) so editor._layers stays position-aligned with
      // P.stampLayers on the next open() — an empty legacy layer becomes
      // an empty editor layer, not a missing one.
      const toolingFields = [
        'depth', 'profile', 'angle', 'tx', 'ty', 'rotation', 'scale',
        'mirrorX', 'mirrorY', 'blur', 'smoothing', 'suppression',
        'edgeFilletRadius', 'filletPower',
      ];
      const roster = layers.map((layer, idx) => {
        const entry = { id: String(idx), name: layer?.name || `Layer ${idx + 1}`, visible: true };
        for (const f of toolingFields) {
          if (layer && layer[f] !== undefined) entry[f] = layer[f];
        }
        return entry;
      });
      const layersAttr = encodeLayersAttr(roster);

      p.editorSvg = `<svg xmlns="http://www.w3.org/2000/svg" data-editor-layers="${layersAttr}">${bodies.join('')}</svg>`;

      if (failed.size) console.warn(`[migration] legacy-stamp-svg: ${failed.size} layer drawing(s) could not be read; kept on the save`);
      layers.forEach((layer, idx) => {
        if (!layer || failed.has(idx)) return; // an unreadable drawing stays where it was saved
        delete layer.svg;
        delete layer.mask;
      });
    },
  },
  {
    id: 'layer-carve-flag',
    // SE10 AMEND: `carve` is new and independent of `visible` — but every
    // save from BEFORE this turn only ever had `visible`, and back then
    // `visible === false` ALSO meant "don't carve" (there was no other
    // switch). editor/layers.js's own applyToolingDefaults already fills
    // a MISSING `carve` with a flat TOOLING_DEFAULTS.carve (true) on
    // restore — which would silently start carving a layer the user had
    // deliberately hidden pre-SE10. This migration gives every
    // already-saved layer its correct HISTORICAL carve value
    // (carve = it was visible) before that flat default ever gets a
    // chance to apply, so old documents carve exactly as before.
    when: (p) => {
      if (!p.editorSvg) return false;
      const m = p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      if (!m) return false;
      try {
        const layers = decodeLayersAttr(m[1]);
        return Array.isArray(layers) && layers.some((l) => l && l.carve === undefined);
      } catch (_) {
        return false;
      }
    },
    apply: (p) => {
      const m = p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      if (!m) return;
      try {
        const layers = decodeLayersAttr(m[1]);
        if (!Array.isArray(layers)) return;
        layers.forEach((l) => {
          if (l && l.carve === undefined) l.carve = l.visible !== false;
        });
        const newAttr = encodeLayersAttr(layers);
        p.editorSvg = p.editorSvg.replace(m[0], `data-editor-layers="${newAttr}"`);
      } catch (e) {
        console.warn('[migration] layer-carve-flag failed:', e);
      }
    },
  },
  {
    id: 'node-radius-to-diameter',
    // NODE-D (Fred: "node size should be entered as diameter not
    // radius"): every layer's own `.pattern.widths.nodeRadius` (a lattice
    // layer's own node size, OLD meaning: a radius) is now
    // `.pattern.widths.nodeDiameter` (NEW meaning: a diameter — the
    // PATTERN_DEFAULTS.widths merge every reader already does would
    // otherwise silently substitute the NEW default for a custom OLD
    // value instead of converting it, since the merge has no `nodeRadius`
    // key to find). Same "gate on current shape, not a version number"
    // convention as layer-carve-flag above, and the SAME data-editor-
    // layers JSON round-trip, since that's where `.pattern` actually
    // lives (editor-io.js's own `open()`, not this file).
    when: (p) => {
      if (!p.editorSvg) return false;
      const m = p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      if (!m) return false;
      try {
        const layers = decodeLayersAttr(m[1]);
        return Array.isArray(layers) && layers.some((l) => l && l.pattern && l.pattern.widths
          && l.pattern.widths.nodeRadius !== undefined && l.pattern.widths.nodeDiameter === undefined);
      } catch (_) {
        return false;
      }
    },
    apply: (p) => {
      const m = p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      if (!m) return;
      try {
        const layers = decodeLayersAttr(m[1]);
        if (!Array.isArray(layers)) return;
        layers.forEach((l) => {
          const w = l && l.pattern && l.pattern.widths;
          if (w && w.nodeRadius !== undefined && w.nodeDiameter === undefined) {
            w.nodeDiameter = w.nodeRadius * 2;
            delete w.nodeRadius;
          }
        });
        const newAttr = encodeLayersAttr(layers);
        p.editorSvg = p.editorSvg.replace(m[0], `data-editor-layers="${newAttr}"`);
      } catch (e) {
        console.warn('[migration] node-radius-to-diameter failed:', e);
      }
    },
  },
  {
    id: 'border-to-contour-width',
    // T74 AMEND 1 (Fred: "if draw boundary is off I shouldn't see it at
    // all"): the separate "Border" clone feature (`pattern.boundary.border
    // = {enabled, width, color}`) is retired — its ONE surviving concept,
    // width, moves to `pattern.contour.width` (colour was already
    // redundant with `pattern.colors.contour`, dropped here, never
    // migrated). The old "show contour" checkbox (`contour.show`) and
    // Border's own "draw boundary" checkbox (`border.enabled`) become the
    // ONE `contour.show` — since Border's clone was "the thing actually
    // drawn" whenever it was on (even if the SE14b contour segments
    // themselves were hidden), an enabled Border wins the merge so a
    // saved document that used to show something visually keeps showing
    // it. Same "gate on current shape" / data-editor-layers JSON
    // round-trip convention as node-radius-to-diameter above.
    when: (p) => {
      if (!p.editorSvg) return false;
      const m = p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      if (!m) return false;
      try {
        const layers = decodeLayersAttr(m[1]);
        return Array.isArray(layers) && layers.some((l) => l && l.pattern && l.pattern.boundary
          && l.pattern.boundary.border !== undefined);
      } catch (_) {
        return false;
      }
    },
    apply: (p) => {
      const m = p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      if (!m) return;
      try {
        const layers = decodeLayersAttr(m[1]);
        if (!Array.isArray(layers)) return;
        layers.forEach((l) => {
          const pat = l && l.pattern;
          if (!pat || !pat.boundary || pat.boundary.border === undefined) return;
          const border = pat.boundary.border || {};
          const contour = pat.contour || {};
          const mergedShow = !!border.enabled || contour.show !== false;
          const mergedWidth = contour.width !== undefined
            ? contour.width
            : (border.width != null ? border.width : null);
          pat.contour = { ...contour, show: mergedShow, width: mergedWidth };
          delete pat.boundary.border;
        });
        const newAttr = encodeLayersAttr(layers);
        p.editorSvg = p.editorSvg.replace(m[0], `data-editor-layers="${newAttr}"`);
      } catch (e) {
        console.warn('[migration] border-to-contour-width failed:', e);
      }
    },
  },
  {
    id: 'box-lattice-margin-to-size',
    // T75 (LAT-SIZE, advisor's own decision: ONE shared size concept for
    // both lattice tools): `PATTERN.margin` (lattice CELLS) is retired as
    // the box Lattice's own fill-area driver, replaced by `PATTERN.size`
    // (real inches, shared with the Shape Lattice tool's own field).
    // An already-saved BOX LATTICE pattern (never a Shape Lattice one --
    // `extent.mode === 'boundary'` uses a completely different, UNAFFECTED
    // region mechanism, `sizedBoardRegion` there already falls back to
    // its own pre-existing default exactly as before) converts its own
    // margin+spacing into an EQUIVALENT explicit `size`, LOSSLESSLY:
    // margin (cells) * spacing (in/cell) = the exact same real-inches
    // inset `_resolveExtent`'s own OLD formula already produced, so this
    // never changes what an existing save actually renders. `margin`/
    // `spacing`'s own HISTORICAL defaults (1 cell, 0.25in) are hardcoded
    // here deliberately -- margin's own live default no longer exists
    // (retired from PATTERN_DEFAULTS this SAME turn), so this is the one
    // place its old value is preserved. `margin` itself is deleted after
    // conversion, matching node-radius-to-diameter's own "delete the
    // retired key" convention.
    when: (p) => {
      if (!p.editorSvg) return false;
      const m = p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      if (!m) return false;
      try {
        const layers = decodeLayersAttr(m[1]);
        return Array.isArray(layers) && layers.some((l) => l && l.pattern
          && !(l.pattern.extent && l.pattern.extent.mode === 'boundary')
          && l.pattern.size === undefined);
      } catch (_) {
        return false;
      }
    },
    apply: (p) => {
      const m = p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      if (!m) return;
      try {
        const layers = decodeLayersAttr(m[1]);
        if (!Array.isArray(layers)) return;
        const boardW = p.widthIn || 7, boardH = p.heightIn || 9;
        layers.forEach((l) => {
          const pat = l && l.pattern;
          if (!pat || (pat.extent && pat.extent.mode === 'boundary') || pat.size !== undefined) return;
          const spacing = pat.spacing ?? 0.25;
          const margin = pat.margin ?? 1;
          const marginIn = margin * spacing;
          pat.size = { width: boardW - 2 * marginIn, height: boardH - 2 * marginIn };
          delete pat.margin;
        });
        const newAttr = encodeLayersAttr(layers);
        p.editorSvg = p.editorSvg.replace(m[0], `data-editor-layers="${newAttr}"`);
      } catch (e) {
        console.warn('[migration] box-lattice-margin-to-size failed:', e);
      }
    },
  },
  {
    id: 'contour-from-frame-outer-edge',
    // F26 (Fred, screenshot: "offset from frame at 0 is clamped to the
    // inside of frame rather than outside, and doesn't accept negative
    // value"): `pattern.contour.fromFrame.distance`'s reference point moved
    // from the frame's INNER edge (the cut profile offset inward by
    // `frame_thickness`) to its OUTER edge directly -- `distance=0` used to
    // sit `frame_thickness` inward of the outline, now it sits ON the
    // outline. `distanceRef: 'outer'` (contour-from-frame.js's own
    // CONTOUR_FROM_FRAME_DEFAULTS, and editor-lattice-pattern.js's
    // PATTERN_DEFAULTS) is the declared marker: present -> already in the
    // new scheme (a fresh pattern, or already migrated); a `distance`
    // present WITHOUT it -> pre-F26, needs `+= frame_thickness` once so the
    // contour's ACTUAL drawn position does not move on load. `frame_thickness`
    // is read from the ONE project-wide frame record (`p.frame`, `core/
    // frame-record.js`'s own `frameParam`, the SAME helper every other frame
    // reader uses) -- not per-layer, since the frame itself isn't -- falling
    // back to T1/T2's own shared declared default (0.75) only if no frame is
    // on record at all (a saved distance with no frame ever chosen has
    // nothing more specific to convert against).
    when: (p) => {
      if (!p.editorSvg) return false;
      const m = p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      if (!m) return false;
      try {
        const layers = decodeLayersAttr(m[1]);
        return Array.isArray(layers) && layers.some((l) => l && l.pattern && l.pattern.contour
          && l.pattern.contour.fromFrame && l.pattern.contour.fromFrame.distance !== undefined
          && l.pattern.contour.fromFrame.distanceRef !== 'outer');
      } catch (_) {
        return false;
      }
    },
    apply: (p) => {
      const m = p.editorSvg.match(/data-editor-layers="([^"]*)"/);
      if (!m) return;
      try {
        const layers = decodeLayersAttr(m[1]);
        if (!Array.isArray(layers)) return;
        const t = frameParam(FRAME_DEFS, p.frame, 'frame_thickness') ?? 0.75;
        layers.forEach((l) => {
          const ff = l && l.pattern && l.pattern.contour && l.pattern.contour.fromFrame;
          if (!ff || ff.distance === undefined || ff.distanceRef === 'outer') return;
          ff.distance = Number(ff.distance) + t;
          ff.distanceRef = 'outer';
        });
        const newAttr = encodeLayersAttr(layers);
        p.editorSvg = p.editorSvg.replace(m[0], `data-editor-layers="${newAttr}"`);
      } catch (e) {
        console.warn('[migration] contour-from-frame-outer-edge failed:', e);
      }
    },
  },
  {
    id: 'brick-scale-to-brickLengthIn',
    // F35 item 16 (Fred: "I'd rather they all have the same size"): the old per-element 0.5-2x
    // Scale multiplier (and the separate Frame-only frameBrickLengthIn override) are replaced by
    // ONE global brickLengthIn in real inches. A pre-item-16 save still carries `scale` (brickLengthIn
    // absent) -- convert it ONCE, relative to whichever brick SET was active, so an existing board's
    // own brick size on screen doesn't silently jump on the next load.
    when: (p) => p.brickSettings && p.brickSettings.brickLengthIn === undefined && typeof p.brickSettings.scale === 'number',
    apply: (p) => {
      const set = brickSetById(p.brickSettings.setId) || brickSetById(1);
      p.brickSettings.brickLengthIn = set.brickLengthIn * p.brickSettings.scale;
      delete p.brickSettings.scale;
      delete p.brickSettings.frameBrickLengthIn;
    },
  },
  {
    id: 'window-surround-legacy-none',
    // Fred 2026-10-10: a new board's window surround follows the Frame (core/state.js windowSurround 'follow'). A board
    // saved before that has no key (a load replaces brickSettings whole, so it never takes the new default) and laid no
    // surround: it says so explicitly, None, and keeps laying exactly as before.
    when: (p) => p.brickSettings && !p.brickSettings.windowSurround,
    apply: (p) => { p.brickSettings.windowSurround = { preset: 'none' }; },
  },
  {
    id: 'brick-set-per-element',
    // F35 item 23: one board-wide `setId` -> a set per element (`setIds`). A board that was on the ROCK set
    // (White Rocks, which leaves the Set row) becomes the Fieldstone pattern on its Wall and fieldstone bands on
    // its Frame -- the same stones, now implied by the pattern; its elements' brick set falls back to the first
    // brick set. Runs after the size migration above (which still reads the old `setId`).
    when: (p) => p.brickSettings && !p.brickSettings.setIds,
    apply: (p) => {
      const b = p.brickSettings;
      const old = b.setId ?? 1;
      const rock = old === ROCK_SET_ID;
      const base = rock || !BRICK_SET_IDS.includes(old) ? (BRICK_SET_IDS[0] ?? 1) : old;
      b.setIds = { wall: base, frame: base, brush: base, raisedBrush: base };
      if (rock) {
        b.pattern = 'fieldstone';
        b.frameBandPatterns = (FRAME_PRESETS[b.frameBandPreset] || []).map(() => 'fieldstone');
      }
      delete b.setId;
    },
  },
  {
    id: 'brick-height-records',
    // Fred 2026-10-11: selected bricks' heights are records (core/state.js heights). A board saved before has none -- a load
    // replaces brickSettings whole, so it says so explicitly and carves exactly as before.
    when: (p) => p.brickSettings && !Array.isArray(p.brickSettings.heights),
    apply: (p) => { p.brickSettings.heights = []; },
  },
  {
    id: 'frame-blocks',
    // Fred 2026-10-15: the Frame's mid-course blocks (core/state.js frameBlocks). A board saved before has none -- a load replaces
    // brickSettings whole, so it says so explicitly and lays exactly as before.
    when: (p) => p.brickSettings && !Array.isArray(p.brickSettings.frameBlocks),
    apply: (p) => { p.brickSettings.frameBlocks = []; },
  },
  {
    id: 'brick-removals',
    // Fred 2026-12-28 (the Remove tool): bricks taken out by hand are records (core/state.js removals). A board saved before has
    // none -- a load replaces brickSettings whole, so it says so explicitly and lays exactly as before (no record = the same
    // arrays drawn, no grout attribute: tests/brick-remove-saved-boards-pin.test.js).
    when: (p) => p.brickSettings && !Array.isArray(p.brickSettings.removals),
    apply: (p) => { p.brickSettings.removals = []; },
  },
  {
    id: 'grout-per-element',
    // the one board-wide joint width -> a joint per element (groutByElement). A saved board keeps its exact width
    // on every element (it lays as before); a new board starts at each element's set's joint (null).
    when: (p) => p.brickSettings && !p.brickSettings.groutByElement,
    apply: (p) => {
      const b = p.brickSettings;
      const w = b.grout && Number.isFinite(b.grout.widthIn) ? b.grout.widthIn : null;
      b.groutByElement = { wall: w, frame: w, brush: w };
      if (b.grout) delete b.grout.widthIn;
    },
  },
  {
    id: 'brick-size-per-element',
    // Fred 2026-10-11 (per-pattern defaults): the one board-wide brick size and joint depth / profile -> per element, each
    // null = the element's pattern's declared default. A saved board copies its OWN values into every element as the
    // user's overrides, so it lays byte-identical; a new board starts on the defaults (its brickSettings carry the maps).
    // A save with no size key laid at scale 1 -- each element at its own set's length -- and keeps exactly that.
    when: (p) => p.brickSettings && !p.brickSettings.sizeByElement,
    apply: (p) => {
      const b = p.brickSettings;
      const L = Number.isFinite(b.brickLengthIn) && b.brickLengthIn > 0 ? b.brickLengthIn : null;
      const own = (kind) => (brickSetById(elementSetId(b, kind)) || brickSetById(1)).brickLengthIn;
      b.sizeByElement = { wall: L ?? own('wall'), frame: L ?? own('frame'), brush: L ?? own('brush') };
      delete b.brickLengthIn;
      const g = b.grout || (b.grout = {});
      const d = Number.isFinite(g.depthIn) ? g.depthIn : null;
      const pr = g.profile === 'recessed' || g.profile === 'flush' ? g.profile : null;
      b.groutDepthByElement = { wall: d, frame: d, brush: d };
      b.groutProfileByElement = { wall: pr, frame: pr, brush: pr };
      delete g.depthIn;
      delete g.profile;
      // a surface style's remembered profile (setSurfaceStyle): one per element now
      if (typeof b.groutProfileBeforeStyle === 'string') {
        const was = b.groutProfileBeforeStyle;
        b.groutProfileBeforeStyle = { wall: was, frame: was, brush: was };
      }
    },
  },
  {
    id: 'brick-look-mode',
    // Fred 2026-10-15 (colour plan, fork 1): new boards open in the Colour look; a board saved before it has no lookMode
    // (the load replaces brickSettings whole) and keeps the Height look -- today's view, untouched.
    when: (p) => p.brickSettings && p.brickSettings.lookMode == null,
    apply: (p) => { p.brickSettings.lookMode = 'height'; },
  },
  {
    id: 'brick-uniform-legacy',
    // Brick frame redo (Fred 2026-12-26, "Build it": one brick kind, one height on NEW boards, core/state.js uniformBricks):
    // a board saved before has no key (a load replaces brickSettings whole) and keeps today's height jitter, odd samples and
    // random chips exactly (tests/brick-uniform-legacy-pin.test.js pins a Pascal-like board).
    when: (p) => p.brickSettings && p.brickSettings.uniformBricks == null,
    apply: (p) => { p.brickSettings.uniformBricks = false; },
  },
  {
    id: 'relief-share-legacy',
    // Brick frame redo (Fred 2026-12-26, "Share of Max Height", core/state.js reliefRule): a board saved before has no
    // reliefRule and keeps the +1/8 in raise of its raised pieces (library.js RELIEF_LEVELS), byte-identical
    // (tests/brick-raised-share.test.js pins a Pascal-like board on each Raised option).
    when: (p) => p.brickSettings && p.brickSettings.reliefRule == null,
    apply: (p) => { p.brickSettings.reliefRule = 'absolute'; },
  },
  {
    id: 'brick-height-legacy',
    // Owner 2026-12-27 (the bricks' height model, core/bricks/library.js HEIGHT_MODELS): a NEW board stands its bricks and
    // grout Height above the surface ('stand'); a board saved before has no heightModel and keeps today's maths exactly --
    // the top shape scaled by the Height, joints below the terrain, Lift added per pass (tests/brick-height-stand.test.js
    // pins a Pascal-like board's stamped heights).
    when: (p) => p.brickSettings && p.brickSettings.heightModel == null,
    apply: (p) => { p.brickSettings.heightModel = 'legacy'; },
  },
  {
    id: 'new-brick-heights',
    // frame-accent-lift (Fred 2026-12-29, "Tout seuls a l'ouverture" + "Oui, tout appliquer": the owner's override of AGENTS.md
    // rule 3 for this one change, seen on .evidence/frame-accent-lift/papa_new_heights_sheet.png): every board opens on the
    // NEW-board height set (core/bricks/library.js NEW_BRICK_HEIGHTS -- relief rule 'ratio', one kind, the stand model) with
    // the frame's Accent lift at its default. Runs AFTER the three legacy entries above ('brick-uniform-legacy',
    // 'relief-share-legacy', 'brick-height-legacy': a key a board never saved first reads its old value, then this writes the
    // new one), so those stay declared as the record of what such a board held. The same outlines; one kind re-picks the
    // samples (no odd ones) and drops random chips (Weathered keeps its own); the joints sit Grout depth below the tops (the
    // board can thicken by them). A board already on the set is untouched.
    when: (p) => !!p.brickSettings && NEW_BRICK_HEIGHTS.keys.some((k) => p.brickSettings[k] !== DEFAULT.brickSettings[k]),
    apply: (p) => {
      for (const k of NEW_BRICK_HEIGHTS.keys) p.brickSettings[k] = DEFAULT.brickSettings[k];
      for (const k of NEW_BRICK_HEIGHTS.clears) delete p.brickSettings[k];
    },
  },
  {
    id: 'set-shapes-v1',
    // Owner 2026-12-28 (core/bricks/library.js SET_SHAPES): a NEW board carves White rocks round and Grey stone as a leaning
    // slab (setShapes 2); a board saved before has none and keeps every set as declared (tests/brick-set-shapes.test.js pins
    // saved White rocks / Grey stone boards, legacy and stand).
    when: (p) => p.brickSettings && p.brickSettings.setShapes == null,
    apply: (p) => { p.brickSettings.setShapes = 1; },
  },
  {
    id: 'one-accent-lift',
    // settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout": the owner's override of AGENTS.md rule 3, as
    // 'new-brick-heights'): ONE Accent lift (brickSettings.accentLiftIn) replaces the frame's frameAccentLiftIn and each accent's
    // own levelIn (the Wall's Raised pattern, every band's accent row, the strokes' accent). The value that wins keeps a
    // typical board closest to how it looked: (1) the frame's own Accent lift when the user set one; else (2) a board whose
    // laid frame lays relief accents (motifs, arch, raised corners -- the Easy look, on most frame presets), or whose Wall raises
    // a panel, keeps it ABSENT: those pieces stay exactly as laid (the rule's step, which follows the Height) and its other
    // accents take that step too;
    // else (3) the first accent that is on -- the Wall's Raised pattern (a panel's level was never read: skipped), then each
    // band's, then the strokes' -- keeps the level it carved (the mask clamped it to ACCENT_LEVEL_RANGE); else absent. The
    // old fields go (nothing reads them). Heights only: no piece outline or count changes.
    when: (p) => !!p.brickSettings && ('frameAccentLiftIn' in p.brickSettings || [p.brickSettings.accent, p.brickSettings.brushAccent,
      ...(Array.isArray(p.brickSettings.frameBandAccents) ? p.brickSettings.frameBandAccents : [])].some((a) => a && typeof a === 'object' && 'levelIn' in a)),
    apply: (p) => {
      const b = p.brickSettings, fin = (v) => typeof v === 'number' && Number.isFinite(v), on = (a) => !!(a && a.preset && a.preset !== 'none');
      const bands = Array.isArray(b.frameBandAccents) ? b.frameBandAccents : [];
      // the frame counts when it is laid on the board (its pieces are in the drawing), or -- no drawing to read -- when it would be
      const frameLaid = typeof p.editorSvg !== 'string' || p.editorSvg.includes('data-brick="frame"');
      let lift;
      // a Wall raising a panel (its turned units stand at the rule's step, as the frame's raised pieces) keeps it absent too
      const wallPanel = on(b.accent) && !!accentPanelFor(b.accent);
      if (fin(b.frameAccentLiftIn)) lift = b.frameAccentLiftIn;
      else if (!(frameLaysAccents(b) && frameLaid) && !wallPanel) {
        const first = [on(b.accent) && !accentPanelFor(b.accent) ? b.accent : null, ...bands.filter(on), on(b.brushAccent) ? b.brushAccent : null]
          .find((a) => a && Number.isFinite(Number(a.levelIn)));
        if (first) lift = clampAccentLevel(first.levelIn);
      }
      if (lift !== undefined) b.accentLiftIn = lift;
      delete b.frameAccentLiftIn;
      for (const a of [b.accent, b.brushAccent, ...bands]) if (a && typeof a === 'object') delete a.levelIn;
    },
  },
  {
    id: 'grout-style-memory-retired',
    // settings-overlap (Fred 2026-12-29, "Finish writes only what it shows"): Weathered no longer switches the joints to Recessed,
    // so the profiles it remembered to put back (groutProfileBeforeStyle) are never read again: dropped. Each layer's joint
    // keeps the profile it holds now -- the board carves as before.
    when: (p) => !!p.brickSettings && 'groutProfileBeforeStyle' in p.brickSettings,
    apply: (p) => { delete p.brickSettings.groutProfileBeforeStyle; },
  },
  {
    id: 'carve-follows-height',
    // settings-overlap (Fred 2026-12-29, the owner's override of AGENTS.md rule 3, as 'new-brick-heights'; items B and C, the
    // advisor applying "everything follows Height" / "grout depth is grout depth"): every board carves with
    //  - Uneven lengths changing LENGTHS only (core/bricks/library.js RUSTIC: no +-0.02 in x amount per brick);
    //  - a quoin's face / edge cut depths and an ornament's ground depth x Height / 0.125 in (library.js FACE_CUT_REF_HEIGHT_IN);
    //  - Weathered's joints at the Joint depth row (its hidden x1.6 gone) and its top jitter following the Wear
    //    (editor/brick-surface-styles.js: 0 at Wear 0, the 0.012 in it had at 0.5).
    // No stored field changes (the same outlines and counts), so this entry writes nothing -- DECLARED so the change is on the
    // record (tests/brick-top-z-terms.test.js measures it; tests/settings-overlap-pins.test.js pins that no lay moves).
    when: () => false,
    apply: () => {},
  },
  {
    id: 'quoin-one-level',
    // the quoin double-raise (Fred 2026-12-29 "one Accent lift for everything", confirmed 2026-12-30: the owner's override of
    // AGENTS.md rule 3, as 'carve-follows-height'): a raised / recessed Corners pick laid on a band piece that already carries a
    // relief level (a motif's -- Cornice dentil's raised pieces) takes the pick's level INSTEAD of adding it on top
    // (core/bricks/contour-bands.js tagQuoinPieces): Cornice dentil + Long & short now stands its corner stones at the band's
    // raised level (it stood 1/8 in above it on every rule). A corner on an untagged / flush piece, and every board without a
    // Corners relief, lays exactly as before. No stored field changes (heights only: the same outlines, samples and counts), so
    // this entry writes nothing -- DECLARED so the change is on the record (tests/quoin-one-level-pins.test.js pins it).
    when: () => false,
    apply: () => {},
  },
  {
    id: 'quoin-layout',
    // the Corners pick's layout fix (Fred 2026-12-30, on the template_10 Cornice dentil + Long & short sheet; "Every side,
    // capped"; the owner's override of AGENTS.md rule 3 for every chain type, as 'carve-follows-height'): every board lays
    //  - mirror-matched chain stones, each its declared length from its corner (core/bricks/frame-blocks.js `exact`), one
    //    count per corner on both its arms, its left / right twin the same, capped so two corners' chains leave one of the
    //    band's bricks between them and an arm running into a straight bar stops a joint short of that hip's mitre
    //    (contour-bands.js quoinChainBlocks);
    //  - no L strip round a stone: the outer band's later rows lay no block of their own where its first row laid the stone;
    //  - Long & short at its new declared size, 1.5 (core/bricks/quoin-types.js QUOIN_TYPES.long_short; a pick with its own
    //    size keeps it, never clamped to the slider's 1-1.5), its short stones the band stack's depth (shortDepth, "short is
    //    band width"; was size / ratio).
    // No stored field changes, so this entry writes nothing -- DECLARED so the change is on the record
    // (tests/quoin-layout-pins.test.js pins the changed and the unchanged saved boards).
    when: () => false,
    apply: () => {},
  },
  {
    id: 'curve-end-wider',
    // Fred 2026-12-31 ("stone at curve end, can we make stones wider", his red outline on claude 64): a curve-end stone runs
    // along the band as far as the band is deep (core/state.js curveEndStone 'band', core/bricks/stone-slabs.js
    // CURVE_END_STONE_RULES) -- the all-around arches' curve-end springers and waist stones, and the Corners pick's stones at
    // curve ends. A board saved before has no key (a load replaces brickSettings whole): one that LAYS curve-end stones (a
    // frame preset whose arch surrounds all around -- arch-surround.js SURROUND_MODES springers 'curveEnds' -- or a Corners
    // pick with Stones at curve ends on) keeps the lengths it laid ('legacy': half a brick for a springer, 1.2 x the keystone
    // for a waist stone, 0.768 in for the Corners pick's); any other lays no curve-end stone, so it takes the new rule
    // ('band') and its lay is unchanged. Pinned: tests/curve-end-wider.test.js (saved boards byte-identical, the new length).
    when: (p) => p.brickSettings && p.brickSettings.curveEndStone == null,
    apply: (p) => {
      const b = p.brickSettings, preset = FRAME_PRESETS[b.frameBandPreset], spec = preset && preset.arch ? ARCH_SPECS[preset.arch] : null;
      const allAround = !!(spec && (SURROUND_MODES[spec.surround || 'head'] || {}).springers === 'curveEnds');
      const q = b.frameQuoin, cornersPick = !!(q && typeof q === 'object' && q.curveEnds === 'on');
      b.curveEndStone = allAround || cornersPick ? CURVE_END_STONE_LEGACY : CURVE_END_STONE_NEW;
    },
  },
  {
    id: 'job-timeline',
    // Fred 2026-10-14 (the job timeline, core/job-timeline.js): a board saved before it (or a new one) gets Fred's
    // default order of ITS steps -- its layers from the saved roster, its frame -- with the head at the start (nothing done)
    when: (p) => !p.jobTimeline,
    apply: (p) => {
      const m = typeof p.editorSvg === 'string' ? p.editorSvg.match(/data-editor-layers="([^"]*)"/) : null;
      let roster = [];
      try { roster = m ? decodeLayersAttr(m[1]) : []; } catch (_) { roster = []; }
      p.jobTimeline = normalizeJobTimeline(null, deriveJobSteps(jobProjectOf(roster, p.frame, p.stlLayers)));
    },
  },
  // 'frame-corner-presets' (item 33: a board on butt_frame / quoin_corners became Soldier + a Corners-row pick) is
  // RETIRED with the picker (Fred 2026-10-11: a preset bundles its corner) -- both are listed presets again, so it would
  // now turn a board saved on "Soldier · quoin" into Soldier + a hidden corner. A board it already migrated keeps its
  // explicit frameCorner (still read, tests/frame-corner-legacy-pin.test.js); one it never saw lays from its own bands.
  {
    id: 'greek-key-tile-legacy-1x',
    // Fred 2026-10-17 (seat E, via the advisor): the Greek key mosaic's own tiles shrank to 0.75 of their size (narrow
    // wood frames; library.js FRAME_PRESETS.greek_key_mosaic tileFactor). A board saved on it before this has no
    // frameBandTileFactor key (a load replaces brickSettings whole, so it never takes the new DEFAULT empty array)
    // and laid at the old, full tile size: pin band 0 (the preset's only band) to 1, its own old tileFactor, so it
    // keeps laying byte-identical (tests/greek-key-tile-legacy-pin.test.js). A board not on this preset, or one
    // saved after (frameBandTileFactor already an array, even empty), is untouched -- a fresh pick gets 0.75.
    when: (p) => p.brickSettings && p.brickSettings.frameBandPreset === 'greek_key_mosaic' && !p.brickSettings.frameBandTileFactor,
    apply: (p) => { p.brickSettings.frameBandTileFactor = [1]; },
  },
  {
    id: 'greek-key-meander-curves-legacy-flat',
    // Fred 2026-10-17 (seat E, via the advisor): the Greek key mosaic's key now continues around an arc (library.js
    // FRAME_PRESETS.greek_key_mosaic meanderCurves; BAND_MOTIFS.greek_key curveMeander). A board saved on it before
    // this has no frameBandMeanderCurves key (a load replaces brickSettings whole) and laid flush on every arc: pin
    // band 0 to false so it keeps laying byte-identical. Independent of the tileFactor migration above (a board can
    // have either, both or neither). A board saved after (already an array, even empty) is untouched -- a fresh pick
    // gets the meander.
    when: (p) => p.brickSettings && p.brickSettings.frameBandPreset === 'greek_key_mosaic' && !p.brickSettings.frameBandMeanderCurves,
    apply: (p) => { p.brickSettings.frameBandMeanderCurves = [false]; },
  },
  {
    id: 'quoin-picker',
    // Fred 2026-12-28 (the quoin system, core/bricks/quoin-types.js): the Quoin preset left the frame picker -- a quoin is the
    // Corners pick (brickSettings.frameQuoin). A board saved on an old quoin preset (quoin_corners, every <id>_quoin:
    // library.js QUOIN_LEGACY) becomes its plain bands + the Corners pick { type: 'plain', size, wrap: 'L' } -- the SAME lay:
    // size = the user's Corner size, else the preset's cornerScale, else null (the 1.1 in White rocks unit of the presets from
    // before the redo); wrap 'L' = the inner bands wrap the stone as they always did (a NEW pick lays option B, one stone across
    // every band). Pinned: tests/frame-preset-saved-boards-pin.test.js (72 old quoin boards, digests from before the picker).
    // A board with an explicit legacy corner (frameCorner: the preset's own corner never laid) or a Corners pick is untouched.
    when: (p) => p.brickSettings && Object.prototype.hasOwnProperty.call(QUOIN_LEGACY, p.brickSettings.frameBandPreset)
      && p.brickSettings.frameQuoin === undefined && !p.brickSettings.frameCorner,
    apply: (p) => {
      const b = p.brickSettings, old = b.frameBandPreset, own = Number(b.frameCornerSize);
      const size = Number.isFinite(own) && own > 0 ? own : (FRAME_PRESETS[old] && FRAME_PRESETS[old].cornerScale) || null;
      b.frameBandPreset = QUOIN_LEGACY[old];
      b.frameQuoin = { type: 'plain', size, wrap: QUOIN_LEGACY_WRAP };
      delete b.frameCornerSize;
    },
  },
];

export function runMigrations(p = P) {
  for (const m of MIGRATIONS) {
    try {
      if (m.when(p)) m.apply(p);
    } catch (e) {
      console.warn(`[migration] ${m.id} failed:`, e);
    }
  }
}

let _coverListener = null; // initApp's DRAPE_COVER_CHANGED listener
export async function initApp(preview, wireGlobalEvents) {
  AppState.isInitializing = true;
  // bricks speed (2026-12-29; MEASURED, phone rig CPU x4: a colour pick rasterized the drape TWICE, the same SVG -- here at
  // once, then the commit's change pipeline after the masks): a palette change (brick-panel.js _paletteChanged, the only
  // sender of BRICK_PALETTE_CHANGED) commits first, and that commit's remask repaints the drape -- after the masks, with
  // their greys. Nothing here listens for it any more.
  // BRICK COLOUR ONLY WHERE THE BRICKS ARE REAL (Fred 2026-12-31): a build whose Cover features hide another part of the bricks
  // (core/engine/rebuild.js DRAPE_COVER_CHANGED; a moved Mesh / Pixel changes no drawing, so no commit repaints) repaints the drape
  if (typeof document !== 'undefined') {
    if (_coverListener) document.removeEventListener(DRAPE_COVER_CHANGED, _coverListener); // a second initApp: one listener
    _coverListener = () => refreshDrape(preview);
    document.addEventListener(DRAPE_COVER_CHANGED, _coverListener);
  }
  const restored = loadLastSession();
  runMigrations();
  if (restored) announceBrickSettingsRestored(); // audit v2 N2: the brick panel was built before this restore

  // Save audit #4: a restored session keeps its seed (a fresh one would change the terrain it was saved with);
  // only a fresh start rolls one
  if (!restored && !isNaN(P.seed)) {
    P.seed = Math.floor(Math.random() * 99999);
  }
  // Fred ("open on hourglass frame too"): a fresh start (no last session on this device) opens on the Hourglass
  // frame instead of no frame. A restored session keeps whatever frame it had (none included), and an old project
  // saved without a frame still loads as "no frame" (the record's own default stays no frame).
  if (!restored && !P.frame) P.frame = normalizeFrameRecord({ templateId: FRESH_START_FRAME_TEMPLATE });
  // the Frame panel was built before this ran (main.js initFramePanel): show the restored / fresh-start frame
  syncFramePanel();

  // syncUItoParam fires a real 'change' on checkboxes, which schedules an undo step -- and that step marked a fresh,
  // untouched start as "unsaved" (the leave-page warning then fired for nothing). The same guard applySnapshot uses.
  setUndoRestoring(true);
  Object.keys(P).forEach(k => syncUItoParam(k, P[k]));
  setUndoRestoring(false);
  // the Edit Filter rows: the restored filter's own, at its saved values. main.js rendered the panel once, before this
  // restore, for the dropdown's first filter, and only a user pick rendered it again (measured 2026-12-28: a board restored on
  // Mars showed Simplex's two rows). A render only READS P.filterTweaks: the loaded board's values are not touched.
  renderTweaksPanel(P.noiseType);
  syncBackFlatUI(); // Back: Flat greys what no longer acts; the Thicken line's label (the restore wrote P without events)
  syncFlattenBandUI({ boardLoaded: true }); // the Flatten band panel; the retiring Flat Border's row (shown on a board using it)
  syncShapeFlatUI(); // Flat (no hills)'s greyed rows + TERRAIN TEXTURE's Relief buttons
  syncAnatomyUI(); // Edit Filter > Anatomy: the Amount row while a body type is picked
  syncPlantUI(); // the Plant panel: its rows while a plant is picked
  syncPlot(); // the restored session's Plots (P.plotLayers)
  syncTextureSymmetryUI({ boardLoaded: true }); // Texture Symmetry: the symmetry-free rows; the retiring Detail Respects Symmetry row
  updateSpacingLabels(P.widthIn, P.heightIn);
  updateSpacingLabels(P.widthIn, P.heightIn, 'exportSpacing');

  if (preview) preview.setCurvesVisible(P.showMesh);

  AppState.isInitializing = false;

  // Item 37 (seat E, measured): the boot build has ONE owner (bootBuildOwner). A saved drawing is masked + built by
  // initSvgEditor's restore, the first point where the editor's layers exist; masking it here too (before the editor
  // existed) built an UNMASKED surface first -- 17 k of 25.5 k cells off by up to 0.37 in, on screen 1.4-5 s at x4.
  if (bootBuildOwner() === 'initApp') {
    beginLoadingSequence('sessionRestore');
    rebuild(preview, updateStampMasks, updatePreviewSculptMode).then(whenRebuildIdle).then(markBootRestoreComplete);
  }

  // Seed a baseline snapshot so the FIRST user action is undoable. Undo
  // requires a prior state to revert to (globalHistoryLog.length > 1);
  // without this floor, the first sculpt/clear leaves the log at length 1
  // and the Undo button never enables. Guard against double-seeding on
  // re-init (e.g. loading a session), which would push a duplicate floor.
  if (globalHistoryLog.length === 0) takeSnapshot("Initial");
  updateGlobalButtons();
  wireGlobalEvents();
}

/**
 * SE11: rebuild the 3D-drape texture from the current editor content and
 * layer roster (buildDrapeSvg, core/preview/drape-svg.js) and apply it to
 * the preview's top surface. Hooked into the SAME three places that
 * already call refreshAllStampMasks after a real content change below —
 * commit-only inside the CHANGE_PIPELINE remask step (never 'live', per
 * the dispatch's own "not per drag frame" rule), plus Apply and Cancel.
 * Seat B's real visible/carve/showColor fields (T26/SE10) aren't landed
 * yet — buildDrapeSvg already treats a missing field as true, so nothing
 * here needs to change when they land.
 */
// SE11b: unconditional fusLog (like _ioLog/_sLog) — the advisor's live-
// Fusion log capture must show this on the very next natural test, with
// no debug flag to remember to set first; dbg() stays gated behind DRAPE
// for optional console noise on the web build.
function _drapeLog(msg) {
    dbg('DRAPE', msg);
    try { fusLog('[DRAPE] ' + msg); } catch (_) {}
}

// T45: exported so snapshot-manager.js's applySnapshot (its 'load' source —
// a project load, not undo/redo) can refresh the drape after loading the
// new document into the live editor, the same way this file's own
// Apply/Cancel/boot-restore call sites already do below.
const DRAPE_KEEP_REFUSES = /<text|<image(?! data-drape-cover="1")|url\(\s*['"]?(?!#)/i; // a font / an outside load: its raster can change, never kept (the bricks' cover mask: an inline grid, kept)
// the drape key of each texture this file made (2026-12-29: on the texture itself, userData.drapeKey, it was never written --
// the app's three.js CanvasTexture has no userData -- so the keep above never kept anything in the app)
const _drapeKeys = new WeakMap();
let _drapeSeq = 0; // review R2: the latest refreshDrape call; an older one still rasterizing never sets its texture
export async function refreshDrape(preview) {
    if (!preview || !window.svgEditor) {
        _drapeLog(`skip: preview=${!!preview} svgEditor=${!!window.svgEditor}`);
        return;
    }
    const seq = ++_drapeSeq;
    const svg = window.svgEditor.save();
    const layers = window.svgEditor._layers || [];
    _drapeLog(`called: layers=${layers.length} savedSvgLen=${svg ? svg.length : 0}`);
    await syncBackDrape(preview, layers, svg); // BACK FEATURES: the back's own paint (a board without back features: nothing)
    // + the bricks' colour only where they are carved: the last build's brickShown (core/engine/rebuild.js; {} = nothing hidden)
    const drapeSvg = buildDrapeSvg(layers, svg, { css: paletteCss(P.brickSettings), cover: drapeCoverOf(lastResult) }); // the Colour look's palette (3D = 2D)
    _drapeLog(`buildDrapeSvg returned length=${drapeSvg.length}`);
    if (!drapeSvg) {
        _drapeLog('no qualifying/coloured elements - clearing drape texture');
        preview.setDrapeTexture(null);
        return;
    }
    const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
    // SE11e amend (Fred): bumped from x4 to x8 of the grid resolution
    // (still capped, now higher) and rounded to a power of two — see
    // nextPow2's own comment for why the power-of-two rounding is the
    // part that actually matters here (mipmap generation, not raw pixel
    // count alone).
    const texW = nextPow2(Math.min(2048, Math.max(512, nx * 8)));
    const texH = nextPow2(Math.min(2048, Math.max(512, nz * 8)));
    // bricks-speed 2026-12-28: the same drape SVG at the same size rasterizes to the same texture -- keep the one shown
    // (a commit that moves no colour: a Height / Wear / grout-cut tap). A raster that can wait on a font or an outside
    // load is never kept (DRAPE_KEEP_REFUSES).
    const drapeKey = DRAPE_KEEP_REFUSES.test(drapeSvg) ? null : `${texW}x${texH}|${drapeSvg}`;
    const kept = preview._drapeTexture;
    if (drapeKey && kept && _drapeKeys.get(kept) === drapeKey) {
        _drapeLog('drape SVG unchanged - texture kept');
        preview.setDrapeTexture(kept);
        return;
    }
    _drapeLog(`rasterizing to ${texW}x${texH} (grid ${nx}x${nz})`);
    let texture = null;
    try {
        texture = await preview.buildDrapeTexture(drapeSvg, texW, texH);
    } catch (e) {
        _drapeLog('buildDrapeTexture threw: ' + (e && e.message ? e.message : e));
    }
    _drapeLog(`buildDrapeTexture returned ${texture ? 'a texture' : 'null'}`);
    if (seq !== _drapeSeq) { // a newer call ran while this one rasterized: its drape is the current one
        _drapeLog('superseded by a newer refresh - texture dropped');
        if (texture && texture.dispose) texture.dispose();
        return;
    }
    if (texture && drapeKey) _drapeKeys.set(texture, drapeKey);
    preview.setDrapeTexture(texture);
    // SE11e: the drape is a separate overlay mesh now (_drapeMesh), not a
    // material property on the terrain mesh itself — log THAT instead of
    // the terrain material's own emissiveMap, which SE11e stopped setting
    // entirely (this line used to check it and would always read false
    // now, which isn't a bug, just a stale question).
    const drapeMesh = preview._drapeMesh;
    const drapeMat = drapeMesh && drapeMesh.material;
    _drapeLog(`setDrapeTexture done: drapeMesh=${drapeMesh ? drapeMesh.type : 'none'} ` +
        `material=${drapeMat ? drapeMat.type : 'none'} mapSet=${!!(drapeMat && drapeMat.map)} ` +
        `transparent=${drapeMat ? drapeMat.transparent : 'n/a'}`);
}

/** BACK FEATURES (Fred 2026-12-28, the advisor's call: "the 3D back shows the back features' own colours, not the top's"): the
 *  back features' coloured elements as the back cap's texture (core/preview/index.js setBackDrape mirrors it on). A board
 *  without back features: never touched (its back shows the drape exactly as before). */
async function syncBackDrape(preview, layers, svg) {
    if (typeof preview.setBackDrape !== 'function') return;
    if (!hasBackLayers(layers)) { if (preview._backDrapeOn || preview._backDrapeTexture) preview.setBackDrape(null, false); return; }
    const backSvg = buildDrapeSvg(layers, svg, { css: paletteCss(P.brickSettings), side: 'back' });
    let texture = null;
    if (backSvg) {
        const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
        try {
            texture = await preview.buildDrapeTexture(backSvg, nextPow2(Math.min(2048, Math.max(512, nx * 8))), nextPow2(Math.min(2048, Math.max(512, nz * 8))));
        } catch (e) { _drapeLog('back buildDrapeTexture threw: ' + (e && e.message ? e.message : e)); }
    }
    preview.setBackDrape(texture, true);
}

/**
 * Fred ("after making a lattice on a given stock size, if i resize the stock the art gets squished"): the saved
 * drawing (P.editorSvg) kept the OLD board size in its viewBox, and the stamp / drape renderers stretch that viewBox
 * over the board -- the art was squished until the editor was opened again (which refits). Now a stock-size change
 * (the editor closed) does what opening it does, invisibly: reopen the drawing at the new size (pieces keep their
 * inch positions), redraw the frame (frame-linked contours refit), and commit -- the change pipeline re-saves the
 * drawing at the new size, refills a boundary lattice when its inputs moved, remasks and redraws the drape.
 * Debounced: a stepper burst resyncs once. With the editor open, its own open/Apply handles it.
 */
let _stockResyncTimer = null;
let _resyncHoldClose = null; // the 'editor-resync' stage's close while a resync is pending
/** The editor follows the board (stockSizeChanged). 2026-10-07 (seat A, measured): at phone width the sidebar's board
 *  size stays reachable WHILE the editor is open -- this used to skip the open editor, which then kept the old board
 *  (outline, grid, the SVG download's size, the Shape Lattice's extent, the bricks' board) until it was reopened. An
 *  OPEN editor now follows in place (setModelMetrics: view, grid, outline, guides -- no reload, so undo and selection
 *  stay); a closed one reloads as before. Then, either way, the frame profile, one commit, and 'editorBoardResized'
 *  -- what else depends on the board inside the editor follows THAT (the Brick re-lay, main/brick-panel.js), so it
 *  always runs on the new size. */
function _resyncEditorToStock() {
  const close = _resyncHoldClose;
  _resyncHoldClose = null;
  try { _resyncEditorToStockNow(); } finally { if (close) close(); } // every exit closes the stage
}
/** Board size "Scale to fit" (main/board-scale.js): the editor follows the scaled drawing NOW, not after the debounce --
 *  the scale's own frame write re-lays the bricks 350 ms later (main/brick-panel.js frameRecordChanged), and a later key
 *  (Enter, the blur) restarts the debounce, so that re-lay ran on the editor's OLD drawing and saved it over the scaled
 *  one (measured 2026-12-27). The pending debounced run then finds nothing left to change and closes its stage. */
export function resyncEditorToBoardNow() { _resyncEditorToStockNow(); }
const _editorModalOpen = () => {
  const modal = document.getElementById('svgEditorModal');
  return !!(modal && modal.style.display && modal.style.display !== 'none');
};
/** The resync will change the editor: it is drawn and on another board (2026-12-26: whether or not it was ever opened or
 *  holds a drawing -- a fresh board resized from the sidebar kept the editor at 7 x 9, and '+ Brick' laid on that
 *  outline; measured). One test for both
 *  the resync and the hold below. 2026-10-10 (MEASURED, phone rig, CPU 1): a global undo dispatches stockSizeChanged on
 *  EVERY undo, and the hold opened for each one -- an undo of Offset X built 428 ms after the tap, waiting out the 350 ms
 *  debounce of a resync that had nothing to do. */
function _resyncWillChange() {
  const ed = window.svgEditor;
  return !!ed && !!ed._draw && !(ed._mW === P.widthIn && ed._mH === P.heightIn);
}
/** `silent` (the boot, 2026-12-26): a LOADED board with no drawing -- the editor model takes the board size in memory only: no
 *  commit (no P.editorSvg write, no dirty flag), no 'editorBoardResized' (nothing re-lays on a load). Same code, one flag. */
function _resyncEditorToStockNow({ silent = false } = {}) {
  if (!_resyncWillChange()) return;
  const ed = window.svgEditor;
  const editorOpen = _editorModalOpen();
  if (editorOpen || !P.editorSvg) {
    // (closed with no drawing: nothing to reload -- the same in-place metrics, no fit of a hidden view)
    // the WHOLE new board in view, as a fresh open shows it -- unless the user had zoomed / panned on purpose: their
    // view stays. The fit runs AFTER the frame profile is redrawn (a framed board fits its frame's region).
    const wasFitted = isFittedView(ed);
    const userView = ed._view ? { ...ed._view } : null;
    ed.setModelMetrics(P.widthIn, P.heightIn);
    drawFrameProfile(ed);
    if (!editorOpen) { /* hidden: the next open fits the view */ }
    else if (wasFitted || !userView) ed.fitView();
    else { ed._view = userView; applyView(ed); }
  } else {
    ed.open(editorRestoreSvg(), P.widthIn, P.heightIn);
    drawFrameProfile(ed);
  }
  if (silent) return;
  if (typeof ed._notifyChange === 'function') ed._notifyChange('commit');
  document.dispatchEvent(new CustomEvent('editorBoardResized', { detail: { w: P.widthIn, h: P.heightIn, editorOpen } }));
}
if (typeof document !== 'undefined') {
  document.addEventListener('stockSizeChanged', () => {
    // the card is up for the whole hold (a burst keeps the first one's); no hold when the resync has nothing to change
    // (an undo of anything but the size: the event comes with every global undo)
    if (_resyncWillChange()) {
      const holdSpec = { defers: STOCK_CHANGE_DEFERS };
      if (!isRebuildHeld()) { const held = openRebuildHold(STOCK_CHANGE_STAGES, holdSpec); withLoadingStage('rebuild', () => held, { spacing: P.spacing }); }
      else openRebuildHold(STOCK_CHANGE_STAGES, holdSpec);
      if (!_resyncHoldClose) _resyncHoldClose = joinRebuildHold('editor-resync');
    }
    clearTimeout(_stockResyncTimer);
    _stockResyncTimer = setTimeout(_resyncEditorToStock, 350);
  });
}

export function initSvgEditor(preview) {
  if (!window.svgEditor) window.svgEditor = new VectorEditor();

  window.svgEditor.initEditor(
    'editorSVGContainer',
    'svgEditorTopView',
    // onChange — fires after every edit, now via CHANGE_PIPELINE (SE8b-2):
    // `kind` ('live', at most once per animation frame during a drag, or
    // 'commit', once per gesture / any other discrete edit — see
    // editor._notifyChange) picks which steps run; only their ORDER and
    // wiring live here, the run-and-time loop is runChangePipeline, above.
    // Use saveForRasterization (async) so the SVG handed to stamp.js
    // carries embedded @font-face for every text element. Without this,
    // iOS rasterizes Symbol/Wingdings/Webdings text as plain Latin glyphs
    // (no document-level @font-face reaches a detached data: URL render
    // context).
    async (kind = 'commit') => {
      // Save audit #3: a drawing edit is an unsaved change (the Save button and the "unsaved changes" guard on
      // Load read this); a restore/load running with AppState.isInitializing set is not one
      if (kind === 'commit' && !AppState.isInitializing) markDirty();
      // Save audit (race): two quick edits serialize concurrently (font embedding is async) -- only the LATEST
      // one may write P.editorSvg, so an older one finishing last can't put back a stale drawing
      const seq = ++_serializeSeq;
      const closeHoldStage = joinRebuildHold('change-pipeline'); // a no-op unless a board size change is holding the 3D
      try {
        await runChangePipeline(kind, {
          serialize: async () => {
            const svg = await perfStage('change:serialize', () => window.svgEditor.saveForRasterization());
            // Step 3 unification: the editor's full document is the source
            // of truth. Persist to P.editorSvg so a page reload restores it.
            if (svg && seq === _serializeSeq) P.editorSvg = svg;
            return svg;
          },
          persist: () => perfStage('change:persist', saveLastSession),
          remask: async () => {
            const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
            const remaskNow = async () => {
              await refreshAllStampMasks(nx, nz, preview, updatePreviewSculptMode);
              // SE11: commit-only — 'kind' is this callback's own closure
              // variable from the enclosing (kind = 'commit') => {...}, so a
              // 'live' drag frame (which also runs this same remask step)
              // never rebuilds the drape texture mid-gesture.
              if (kind === 'commit') await perfStage('change:drape', () => refreshDrape(preview));
            };
            // a board size change holding the 3D defers the masks -- and the drape with them: it renders the editor's
            // SVG, whose brick height greys the masks paint (MEASURED: a drape drawn before the deferred masks left the
            // frame walls, which sample it, in the old greys)
            if (deferToHold('stamp-masks', remaskNow)) return;
            await remaskNow();
          },
        }, isEditorOpen() ? CHANGE_PIPELINE_IN_EDITOR : CHANGE_PIPELINE); // F35 item 18 (4): no 3D while editing
      } finally { closeHoldStage(); }
    },
    // onCommit — fires from Apply (svg=truthy) or Cancel (svg=null).
    // Apply: rebuild with font-embedded SVG and close.
    // Cancel: restore the snapshot we captured when the modal opened so
    // the in-flight edits (already written by onChange while typing)
    // really go away — otherwise "Cancel" silently keeps changes.
    async (svg) => {
      if (svg === 'push') return;
      if (svg) {
        // Apply path
        const fontEmbeddedSvg = await window.svgEditor.saveForRasterization();
        if (fontEmbeddedSvg) {
          // Step 3 unification: editor is source of truth.
          _serializeSeq++; // Apply's own copy is the latest -- an in-flight change save must not overwrite it
          const previousSvg = SvgEditorSnapshot.editorSvg ?? '';
          // the session's baseline (core/history.js editorApplyBaseline): taken now, or already when a board size edit
          // (Scale to fit) changed the board inside the session -- then the step carries that edit back too
          const applyStep = editorApplyBaseline(previousSvg !== fontEmbeddedSvg);
          P.editorSvg = fontEmbeddedSvg;
          saveLastSession();
          const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
          refreshAllStampMasks(nx, nz, preview, updatePreviewSculptMode);
          await refreshDrape(preview);
          showToast('✓ Applied'); // workflow audit #12: Apply used to close with no confirmation
          if (applyStep.step) {
            const frameNow = getFrameRecord() ? JSON.parse(JSON.stringify(getFrameRecord())) : null;
            const frameBack = applyStep.boardEdited && SvgEditorSnapshot.frame && JSON.stringify(SvgEditorSnapshot.frame) !== JSON.stringify(frameNow)
              ? { frame: { before: SvgEditorSnapshot.frame, after: frameNow } } : {};
            takeSnapshot('2D Edits', { restore: { editorSvg: { before: previousSvg, after: fontEmbeddedSvg }, ...frameBack } });
          } else {
            ensureUndoBaseline('Apply');
          }
          SvgEditorSnapshot.editorSvg = fontEmbeddedSvg;
          SvgEditorSnapshot.fingerprint = editorSessionFingerprint();
          updateGlobalButtons();
        }
      } else if (SvgEditorSnapshot.active) {
        // Cancel path — restore the pre-edit DOCUMENT (onChange already
        // wrote P.editorSvg + remasked live while the user was typing, so
        // restoring a per-layer field can't undo it — the edits are
        // already the live state by the time Cancel runs). Reload the
        // editor from the restored document with the SAME call the opener
        // uses, then remask. open() only manipulates DOM/SVG attributes
        // and reads the top-view canvas's pixel buffer (sync3DBackground)
        // — neither depends on the modal's visibility, checked by reading
        // both, so this is safe regardless of exactly when the modal
        // hides relative to this call.
        // a board edit inside the session (a Scale to fit size edit): the board before it comes back first, through the
        // undo restore and its declared restores (the drawing, the frame), so Cancel never leaves the scaled size under
        // the drawing as opened (core/history.js editorCancelBaseline)
        const boardBack = editorCancelBaseline();
        if (boardBack) {
          const { applySnapshot } = await import('./snapshot-manager.js');
          await applySnapshot(boardBack, preview, { source: 'undo',
            restore: { editorSvg: SvgEditorSnapshot.editorSvg ?? '', ...(SvgEditorSnapshot.frame ? { frame: SvgEditorSnapshot.frame } : {}) } });
        }
        restoreEditorSnapshotState();
        saveLastSession();
        reopenKeepingLocks(window.svgEditor, editorRestoreSvg(), P.widthIn, P.heightIn); // a layer lock survives Cancel (Fred 2026-10-18)
        const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
        refreshAllStampMasks(nx, nz, preview, updatePreviewSculptMode);
        await refreshDrape(preview);
      }
      SvgEditorSnapshot.active = false;
      const modal = document.getElementById('svgEditorModal');
      if (modal) modal.style.display = 'none';
    }
  );

  // Step 3 unification: restore the saved editor SVG so a reload picks
  // up the in-flight drawing instead of a blank canvas. A legacy-shaped
  // save (pre-P.editorSvg) has already been migrated by runMigrations()
  // in initApp, which runs before this — see MIGRATIONS above.
  //
  // T45 (Fred: "on open, a loaded project doesn't have the SVG until I
  // open the editor and Apply Stencils"): this block's own OLD comment
  // claimed refreshAllStampMasks ran here "same as the other call sites
  // above" — it never actually did. initApp's own earlier
  // refreshAllStampMasks call (this file, ~line 262) runs BEFORE
  // window.svgEditor exists at all (see that call site's own comment),
  // so it's a no-op; this restore call is the FIRST point in boot where
  // the editor has both a document AND real content to mask from. Without
  // this, only the DRAPE (a flat color texture) refreshed at boot — the
  // actual stamp MASKS (the 3D heightfield's own carved geometry) stayed
  // whatever initApp's own no-op left them (typically empty), invisible
  // until the user manually opened the editor and hit Apply Stencils
  // (which does call refreshAllStampMasks, in the onCommit callback
  // above) — exactly Fred's own reported symptom.
  try {
    const restoreSvg = editorRestoreSvg();
    if (restoreSvg) {
      window.svgEditor.open(restoreSvg, P.widthIn, P.heightIn);
      const { nx, nz } = resolveGrid(P.widthIn, P.heightIn, P.spacing);
      // Not awaited (initSvgEditor itself isn't async). Item 37: this is the boot build's owner (bootBuildOwner) --
      // the loading card covers it end to end, and its landed build is the declared restore end (bootRestore).
      beginLoadingSequence('sessionRestore');
      // SE11b: a restored drawing's colours should drape immediately, not
      // only after the next edit — "editor only... survives save/reopen"
      // (SE9) means drape survives reopen too.
      // 2026-10-10 (seat A, MEASURED with the order-free scene digest: a reload's frame walls came back in the colours
      // of the drape BEFORE the boot's mask pass -- the drape renders the editor SVG, whose brick greys that pass paints,
      // and the build's frame pass samples the drape): the drape follows the masks, and the boot's one build waits for
      // it -- BOOT_RESTORE_STAGES, the same rebuild hold a board size change uses.
      openRebuildHold(BOOT_RESTORE_STAGES);
      const closeBootDrape = joinRebuildHold('boot-drape');
      refreshAllStampMasks(nx, nz, preview, updatePreviewSculptMode)
        .then(() => refreshDrape(preview))
        .finally(closeBootDrape)
        .then(whenRebuildIdle).then(markBootRestoreComplete);
    } else {
      // a loaded board with no drawing: the editor model still has its 7 x 9 default, and '+ Brick' lays on the editor's size
      _resyncEditorToStockNow({ silent: true });
    }
  } catch (e) {
    console.warn('[initSvgEditor] editor SVG restore failed:', e);
    // item 37: initApp left the boot build to this restore -- a failed restore still builds the board (unmasked)
    rebuild(preview, updateStampMasks, updatePreviewSculptMode).then(whenRebuildIdle).then(markBootRestoreComplete);
  }

  // T61 (SE15 Slice 1, dev-only): window.__se15Manifest(layerId?) pulls a
  // real sketch manifest (SE15-CONSTRAINED-SKETCH-DESIGN.md §1) out of the
  // live page, built from a real layer's own PATTERN — the one way to get
  // real JSON for the add-in build routine's own test fixtures (Slice 3,
  // NOT built this turn — NO FUSION). Gated the SAME way every other
  // console-only hook in this codebase is (core/debug.js's own
  // window.__editorDebug), not always-on. To use: in devtools, run
  // `window.__editorDebug = 'SE15'`, then `window.__se15Manifest()` (the
  // active layer) or `window.__se15Manifest('3')` (layer id '3'); wrap in
  // `JSON.stringify(..., null, 2)` for a copy-pasteable string. Declared
  // here rather than inside editor-sketch-manifest.js itself — that
  // module's own contract is "no DOM, no editor object" (its header
  // comment), so the window/editor-reading glue lives at this boundary.
  window.__se15Manifest = (layerId) => {
    if (!isDebugEnabled('SE15')) {
      console.warn("[SE15] set window.__editorDebug = 'SE15' first, then call window.__se15Manifest() again.");
      return null;
    }
    const editor = window.svgEditor;
    const layers = Array.isArray(editor._layers) ? editor._layers : [];
    const layer = layerId != null ? layers.find((l) => l.id === layerId) : layers.find((l) => l.id === editor._activeLayer);
    if (!layer) {
      console.warn(`[SE15] no layer found for id=${layerId ?? '(active)'}`);
      return null;
    }
    const manifest = buildSketchManifest(layer.pattern || {}, boardRegion(editor), {
      layerId: layer.id, sketchName: `Layer ${layer.id}`, frame: frameContext(editor),
    });
    console.log(`[SE15] manifest for layer ${layer.id}:`, manifest);
    return manifest;
  };
}
