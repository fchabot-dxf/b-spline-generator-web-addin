/**
 * main.js — Application composition root.
 *
 * Boots the 3D preview, populates the noise/seed dropdowns, wires the
 * sidebar/header/keyboard/export modules, then defers Fusion-mode
 * detection to the next paint frame so the palette has time to lay out.
 *
 * Most concrete logic lives in:
 *   - main/header-controls.js     header + settings buttons
 *   - main/global-events.js       keyboard shortcuts + sculpt buttons
 *   - main/export-flow.js         export wizard + STEP / Fusion send
 *   - core/noise/tweaks-ui.js     per-filter knob panel
 *   - core/ui-utils.js            resizer + mobile viewport
 *   - core/fusion-bridge.js       Python ↔ palette bridge
 *
 * This file just orders the boot steps and bridges the Fusion-mode
 * handshake (sync_board / import_ready / reset_ui) into applyParam.
 */
import { populateAnatomySelect } from './anatomy-ui.js';
import { populatePlantSelect } from './plant-ui.js';
import { initResizer, resizeApp, setupMobileViewportHandling } from '../core/ui-utils.js';
import { paintFusionMemory } from '../core/fusion-memory-line.js';
import { initMobilePreviewResizer } from './mobile-resizer.js';
import { initSidebarLayout, initEditorSideLayout } from './sidebar-layout.js';
import { initStickyHeads } from './sticky-heads.js';
import { initSidebarTabs } from './sidebar-tabs.js';
import { initEasyMode } from './easy-mode.js';
import { initUsageLog } from './usage-log.js';
import { initEasyView } from './easy-view.js';
import { initSettingsSearch } from './settings-search.js';
import { mountPanelResets } from './panel-reset.js';
import { initArtTabs } from './art-tabs.js';
import { initDrawTree } from './draw-tree.js';
import { initEditorToolBar } from './editor-tool-bar.js';
import { initEditorChrome } from './editor-chrome.js';
import { applySectionThemes } from './section-themes.js';
import { rebuild, scheduleRebuild } from '../core/engine.js';
import { updatePreviewSculptMode } from '../core/sculpt-interaction.js';
import { fusLog, pollMode, stopFusionPolling, setFusionActionState, FUSION_IDLE_LABEL, requestDesignParams, setFusionStatus } from '../core/fusion-bridge.js';
import { TerrainPreview } from '../core/preview.js';
import { populateNoiseDropdown } from '../core/noise/index.js';
import { bindTweaksUI, renderTweaksPanel } from '../core/noise/tweaks-ui.js';
import { bindShapeFlat } from './terrain-shape-flat.js';
import { bindFlattenBand } from './flatten-band-ui.js';
import { bindBoardScale } from './board-scale.js';
import { bindFusionStock, onStockPulled } from './fusion-stock.js';
import { onPenSaved } from './pen-gcode.js';
import { PEN_SAVE } from '../core/plot/pen-gcode.js';
import { FUSION_STOCK } from '../core/fusion-stock.js';
import { bindControlChoices } from './control-groups.js';
import { scheduleUndoSnapshot as _bandUndoStep } from '../core/history.js';
import { initBrickPanel } from './brick-panel.js';
import { AppState } from './app-state.js';
import { saveLastSession, flushSessionSave, prepareLastSession, isFusionMode, P, lastResult } from '../core/state.js';
import { renderStlPanel, bindStlPanel, applyStlTransform, pickStlLayer, isStlLocked, activeStlLayer, openStlId } from './stl-panel.js';
import { updateStlGhosts, ghostSurface } from '../core/stl/ghost.js';
import { initHeightPanel } from './height-panel.js';
import { initPlotController } from './plot-controller.js';
import { initPlotPenPanel } from './plot-pen-panel.js';
import { sendPlotsToFusion, onSendPlotResult } from './plot-send.js';
import { PLOT_SEND } from '../core/plot/plot-send.js';
import { initLayerStack } from './layer-stack.js';
import { initSelectionOutline } from './selection-outline.js';
import { isDirty } from '../core/dirty.js';
import { applyParam } from './param-manager.js';
import { updateStampMasks } from './stamp-mask-manager.js';
import { initApp, initSvgEditor } from './app-init.js';
import { inEditor3dAction } from '../core/in-editor-3d.js';
import { bindControls } from './ui-bindings.js';
import { attachNumberSteppers } from './stepper-steps.js';
import { bindProjectManager } from './cloud-project-manager.js';
import { receiveEditPasswordFromFusion } from './edit-password.js';
import { initFramePanel, onFrameResult, onDeleteFrameResult, syncFramePanel, importSuccessStatus } from './frame-panel.js';
import { onSketchPulled } from './pull-sketch.js';
import { onPullAvailability, requestPullAvailability, initPullAvailability } from './pull-availability.js';
import { SEND_ASK, onSendBoardState } from './send-ask.js';
import { onLogCopied } from './copy-log.js';
import { initClearMenu } from './editor-clear-menu.js';
import { initViewModeToggle } from './view-mode-toggle.js';
import { applyCanvasCorners } from './canvas-corners.js';
import { initJobTimelineStrip } from './job-timeline-strip.js';
import { mountControlHelp } from './control-help.js';
import { openJobStepTarget } from './job-timeline-open.js';
import { bindHeaderAndSettings } from './header-controls.js';
import { downloadEditorSvg } from '../editor/tools/action-tools.js';
import { paintBuildInfo, loadSiteVersion } from './build-badge.js';
import { installErrorRing } from './copy-diagnostics.js';
import { wireGlobalEvents } from './global-events.js';
import { installGestureWatch, holdLoadingStage, releaseHeldStage } from '../core/loading-signal.js';
import { applyFrameLabels } from '../core/frame-labels.js';
import { paintFeatureHeads } from './feature-icons.js';
import { applyHeaderFace } from '../core/header-faces.js';
import { hydrateUiIcons } from '../core/icons.js';
import { notoEmojify } from '../core/noto-emoji.js';
import {
    onGenerate, downloadStep, onFusionApply, executeExport, exportStl, closeWizard,
} from './export-flow.js';

let preview = null;
window.svgEditor = null; // exposed for editor.js

// H9: fades out and removes #app-splash (bspline_gen_palette.html). Called
// from the initApp callback in both onFusionDetected/onWebDetected below --
// the app's real "ready" point (after session load, migrations, mesh
// rebuild), not a fixed timer. Removing the element (not just hiding it)
// means it can't reappear later this session.
function hideSplashScreen() {
    const splash = document.getElementById('app-splash');
    if (!splash) return;
    splash.classList.add('app-splash-hidden');
    splash.addEventListener('transitionend', () => splash.remove(), { once: true });
}

installErrorRing(); // from app start: the last ~20 errors for Settings > Copy diagnostics
hydrateUiIcons(document); // the palette's static [data-ui-icon] placeholders get their icons (core/icons.js UI_ICONS)

document.addEventListener('DOMContentLoaded', () => {
    fusLog('[main.js] DOMContentLoaded: Initializing application');
    loadSiteVersion(); // splash + Settings > Version from html/version.json; fire-and-forget, never blocks loading

    // Save audit #4: the last session is NOT cleared any more -- a reload (or the phone evicting the tab) used to
    // throw away the drawing and every unsaved change. initApp restores it (loadLastSession).
    // Leaving the page: keep the session copy current (a phone can evict the tab without another chance), and in a
    // browser warn when there are changes not saved to the cloud (not inside Fusion: a palette reload must not block).
    window.addEventListener('pagehide', () => saveLastSession());
    // a phone backgrounding the tab may never fire pagehide: a pending coalesced save is written as it hides
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSessionSave(); });
    window.addEventListener('beforeunload', (e) => {
        if (isFusionMode || !isDirty()) return;
        e.preventDefault();
        e.returnValue = '';
    });

    // 1. 3D Preview
    const canvas = document.getElementById('previewCanvas');
    preview = new TerrainPreview(canvas);
    AppState.preview = preview;
    // SE11: a purpose-built handle for headless verification (same idea as
    // window.__perfLog, SE8b-3) — AppState itself is a module-scoped
    // export, not a window global, so a CDP script can't reach
    // preview._drapeTexture any other way.
    window.__preview = preview;
    installGestureWatch(); // item 41: a slider drag's rebuilds show the loading pill, not the card

    // 2. Resizer + mobile viewport
    initResizer(preview);
    initMobilePreviewResizer();
    initSidebarLayout();
    initEditorSideLayout();
    initStickyHeads(); // Fred 2026-11-24: an open panel's header stays pinned under the seed bar (styles/layout-app.css)
    initSidebarTabs(); // F35 items 48 + 47: the sidebar's tabs + pinned sections
    applySectionThemes(); // F35 item 30: the declared section tints (sidebar + editor panels)
    setupMobileViewportHandling();
    window.addEventListener('resize', () => resizeApp(preview));

    // 3. Dropdowns from registries (must run before bindControls so the
    //    <select>s are populated when the listeners attach).
    const noiseSelect = document.getElementById('noiseType');
    populateNoiseDropdown(noiseSelect);
    populatePlantSelect(); // the PLANT panel: its style options (core/noise/leaf-veins.js PLANT_TYPES) and its groups (main/plant-ui.js)
    populateAnatomySelect(); // the ANATOMY panel: its style options (core/noise/anatomy.js ANATOMY_TYPES) and its groups of sliders (main/anatomy-ui.js)

    // 4. Edit-Filter slider panel — per-filter knobs from each mode's
    //    `tweaks` schema.
    bindTweaksUI({
        panelEl:  document.getElementById('filterTweaksPanel'),
        bodyEl:   document.getElementById('filterTweaksBody'),
        resetBtnEl: document.getElementById('filterTweaksReset'),
        terrainEl: document.getElementById('filterTerrainBody'), // TERRAIN TEXTURE > Filter Terrain (core/noise/filter-terrain.js)
        attachSteppers: (root) => attachNumberSteppers(document, root), // the rows' - / +, on every render (a filter pick redraws them)
        getActiveFilterId: () => noiseSelect?.value || 'simplex',
        onChange: () => scheduleRebuild(
            () => rebuild(preview, updateStampMasks, updatePreviewSculptMode),
            0,
        ),
        // Reset all's outer-panel keys (the five shared sliders, Detail Respects Symmetry): written as a user edit is, with
        // their panel's own sync (the Relief buttons); its onChange above is the one rebuild
        applyParam: (k, v) => applyParam(k, v, { rebuild: false }),
    });
    renderTweaksPanel(noiseSelect?.value || 'simplex');
    if (noiseSelect) noiseSelect.addEventListener('change', (e) => renderTweaksPanel(e.target.value));

    renderStlPanel(document.getElementById('stlLayerBody')); // STL-RELIEF: Surface > STL stamp, from its declared STL_CONTROLS
    bindStlPanel({
        onChange: () => scheduleRebuild(() => rebuild(preview, updateStampMasks, updatePreviewSculptMode), 0),
        // the ghost toggle / a different STL picked: redraw the ghosts from the heights already built (no rebuild)
        refreshGhosts: () => {
            const r = lastResult;
            if (r && ghostSurface(r)) updateStlGhosts(preview, P.stlLayers, ghostSurface(r), { nx: r.nx, nz: r.nz, widthIn: P.widthIn, heightIn: P.heightIn });
        },
    });
    // the 3D placement gizmo (core/preview/stl-gizmo.js): its release is ONE panel write; a press on another ghost picks that STL;
    // the job timeline's STL lock turns it off (orbit then gets every press)
    preview.setStlGizmoHandlers({
        commit: (id, values) => applyStlTransform(id, values),
        pick: (id) => pickStlLayer(id),
        isLocked: () => isStlLocked(),
        activeId: () => openStlId(),
    });
    // HEIGHT-PAINTER slice 1: the editor's Height tab. Its changes are made in the editor, where Fred's "no 3D while
    // editing" holds (core/in-editor-3d.js): the 3D is built by Apply / the 3D toggle (app-init.js editorSessionFingerprint
    // sees the patches); a change with the editor closed (a project's own restore) rebuilds as any other.
    initHeightPanel({
        onChange: () => { if (inEditor3dAction('height') === 'rebuild') scheduleRebuild(() => rebuild(preview, updateStampMasks, updatePreviewSculptMode), 0); },
    });

    // the PLOT features (Draw on relief, Fred 2026-12-30): drawn on the relief, never carved (no rebuild); the layer stack's
    // Plot rows (main/layer-stack.js FEATURE_TYPES.plot) and the editor's plot tab
    initPlotController();
    initPlotPenPanel(); // its pens' settings (main/plot-pen-panel.js: the editor's plot tab, a pen row's sidebar card)

    // F35 item 1: the Brick tab (set picker + declared tool list + common
    // controls). Output lands on the editor's own layers -- rebuilds happen
    // through the SAME commitEdit -> editor._onChange -> updateStampMasks
    // path every other carved layer already triggers, so this needs no
    // onChange callback of its own.
    initBrickPanel();
    // the unified LAYER STACK (Fred 2026-11-23): every layer as a card, the Thicken line, '+ Add layer' -- after the STL,
    // Height and Brick panels it hosts / reads; a new stamp order rebuilds the 3D
    initLayerStack({ onChange: () => scheduleRebuild(() => rebuild(preview, updateStampMasks, updatePreviewSculptMode), 0) });
    // the SELECTION OUTLINE (owner 2026-12-27, "A: blue outline"): the selected row outlined in the 2D editor and the 3D
    initSelectionOutline(preview);
    initArtTabs(); // the Artwork editor's tabs (mockup v2)
    initDrawTree(); // phase 4: the Draw drawer as one collapse tree (main/draw-tree.js)
    initEditorToolBar(); // the context bar: the active tool's settings at the top of the canvas (main/editor-tool-bar.js)
    initEditorChrome(); // redesign phase 3: the selection bar, Fit in the canvas corner, the Grid popover (tools-only rows)

    // 5. Sidebar / header / theme / project manager.
    bindControls(preview);
    // TERRAIN SHAPE's Flat (no hills): greys the rows it no longer reads (after the generic binder writes P); TERRAIN TEXTURE's
    // Relief buttons (a pick = one undo step, the same scheduler as the band's Applies to)
    bindShapeFlat(document, { applyParam, snapshot: _bandUndoStep });
    // Surface > FLATTEN BAND: its Applies-to buttons, the Flat height's travel, the frame it follows, the Flat Border's row
    bindFlattenBand({ applyParam, snapshot: _bandUndoStep, scheduleHeights: () => scheduleRebuild(() => rebuild(preview, updateStampMasks, updatePreviewSculptMode), 0) });
    // STOCK DIMENSIONS' "When the size changes": Keep sizes | Scale to fit (a pick = one undo step, the same scheduler)
    bindBoardScale({ snapshot: _bandUndoStep });
    bindFusionStock({ snapshot: _bandUndoStep }); // STOCK DIMENSIONS > Stock in Fusion: read, never typed
    // the Anatomy / Plant panels' choice rows ("Over features below", main/control-groups.js): a pick = one undo step
    bindControlChoices({ applyParam, snapshot: _bandUndoStep });
    // Fred 2026-12-23: each sidebar section's header Reset (its settings back to their defaults, one undo step), once its
    // controls exist and are bound (the STL panel's own are rendered above)
    mountPanelResets();
    bindProjectManager(preview);
    bindHeaderAndSettings(preview, {
        onGenerate,
        onDownloadStep: downloadStep,
        onFusionApply,
        onWizardExport: () => executeExport(preview),
        // the website's Download ▾ (main/download-menu.js): STL, and the editor's own Download SVG
        onDownloadStl: () => exportStl(preview),
        onDownloadSvg: () => downloadEditorSvg(window.svgEditor),
        onWizardCancel: closeWizard,
        onSendPlotLines: sendPlotsToFusion, // the Send ▾ menu's Send Plot lines (main/plot-send.js)
    });
    if (window.initBsplineTheme) window.initBsplineTheme();

    // Fred: the wood frame and the brick frame named from ONE table (core/frame-labels.js) in the page's static text
    applyFrameLabels();
    // owner 2026-12-24: each feature panel's title shows the feature's icon, as its layer row does (main/feature-icons.js)
    paintFeatureHeads();
    // FB-APP S2 (F6): the sidebar FRAME section + the editor's cut-profile provider.
    initFramePanel();
    // F35 item 28: the editor header's Clear menu (All / one entry per tab that declares `clears`)
    initClearMenu();
    // F35 item 25: the [2D | 3D] pill on the 3D viewport and in the editor
    initViewModeToggle();
    applyCanvasCorners(); // the toggle and the heights readout stacked in their declared corner (main/canvas-corners.js)
    initJobTimelineStrip({ opener: openJobStepTarget }); // the job timeline along each canvas bottom (main/job-timeline-strip.js)
    // EASY MODE (Fred 2026-12-26): every control's declared tier stamped, the header's Easy | Full, then the simplified view
    // generated from SIDEBAR_TABS (main/easy-mode.js, main/easy-view.js) -- after every panel built its rows; device UI only
    initEasyMode();
    initEasyView();
    initSettingsSearch(); // Fred 2027-01-01: one search box under the category tabs, any tab, Easy or Full (main/settings-search.js)
    initUsageLog(); // Fred 2026-12-31: what he reaches for (owner device only, main/usage-log.js)
    mountControlHelp(); // Fred 2026-11-30: what each height / depth / offset is measured from (main/control-help.js CONTROL_HELP)
    notoEmojify(document.body); // Fred 2026-12-20: the page's emoji as Noto pictures (core/noto-emoji.js; off while NOTO_EMOJI_BASE is empty)

    // 7. Fusion 360 detection. Two RAFs to yield to browser paint so
    //    the palette has settled before we start polling.
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            pollMode(onFusionDetected, onWebDetected);
        });
    });

    // 8. Bridge callbacks from Python (onFusionNotify in index.html).
    //    Without this, stale polling can continue after first export
    //    and re-hide the palette.
    window.addEventListener('fusionHandshake', handleFusionHandshake);
});

async function onFusionDetected() {
    fusLog('Fusion 360 Mode Detected');
    document.body.classList.add('fusion-mode');
    syncFramePanel(); // FB-APP S5: [Send frame] is enabled in Fusion mode only
    initPullAvailability(); // Get Fusion edits: greyed when there is nothing to get (main/pull-availability.js)
    requestPullAvailability();
    const dlBtn = document.getElementById('btnDownloadAddin');
    if (dlBtn) dlBtn.style.display = 'none';
    const headerBtn = document.getElementById('btnDownload');
    if (headerBtn) applyHeaderFace(headerBtn, 'fusion'); // core/header-faces.js: the label + its phone icon (Fred 2026-10-15)
    // On every Fusion-mode load (including palette hide/re-show HTML
    // reloads), reset the Send-to-Fusion button to its idle label so it
    // never shows a stale in-progress state.
    setFusionActionState(FUSION_IDLE_LABEL, false);

    await prepareLastSession(); // MESH-SAVE-IDB: the session's Meshes read back from IndexedDB before the board is built
    initApp(preview, () => { wireGlobalEvents(preview); hideSplashScreen(); });
    initSvgEditor(preview);

    // Ask Python for the design's widthIn/heightIn parameters. Python
    // responds via 'sync_board' (handled below). If the params don't
    // exist in the design, Python returns an empty dict and the palette
    // keeps its last-session values. Delay slightly so initApp's UI
    // sync runs first; otherwise applyParam writes during the initApp
    // sweep can overwrite the values we just received.
    setTimeout(requestDesignParams, 250);
}

async function onWebDetected() {
    fusLog('Web/Browser Mode Detected');
    const headerBtn = document.getElementById('btnDownload');
    if (headerBtn) applyHeaderFace(headerBtn, 'web');
    await prepareLastSession(); // MESH-SAVE-IDB: the session's Meshes read back from IndexedDB before the board is built
    initApp(preview, () => { wireGlobalEvents(preview); hideSplashScreen(); });
    initSvgEditor(preview);
}

export function handleFusionHandshake(ev) {
    const action = ev?.detail?.action;
    if (!action) return;

    if (action === 'import_ready' || action === 'reset_ui') {
        stopFusionPolling();
        setFusionActionState(FUSION_IDLE_LABEL, false);
        releaseHeldStage(); // item 70
        return;
    }
    // item 70: the add-in reports each step of a Send by its declared id (data/fusion-send-stages.js) -- held on the
    // card ("Waiting - Fusion: building the frame, step 9 of 11") until the next step or the end
    if (action === 'import_stage') {
        let id = ''; try { id = JSON.parse(ev.detail.data || '{}').id || ''; } catch (e) {}
        if (id) holdLoadingStage(id);
        return;
    }

    if (action === 'import_progress') {
        let msg = ''; try { msg = JSON.parse(ev.detail.data || '{}').msg || ''; } catch (e) {}
        if (msg) setFusionStatus(msg, 'busy');
        return;
    }
    if (action === 'import_success') {
        requestPullAvailability(); // a Send puts the board's sketch in Fusion
        releaseHeldStage(); // item 70: Fusion's stages end; the button was held until now
        setFusionActionState(FUSION_IDLE_LABEL, false);
        const s = importSuccessStatus(ev.detail.data); // a frame that failed rides on this reply (frameError)
        setFusionStatus(s.text, s.kind);
        return;
    }
    // workflow audit #15: a failed Send reports at once (the palette used to wait out its whole poll)
    if (action === 'import_failed') {
        requestPullAvailability();
        let msg = ''; try { msg = JSON.parse(ev.detail.data || '{}').msg || ''; } catch (e) {}
        stopFusionPolling();
        setFusionActionState(FUSION_IDLE_LABEL, false);
        releaseHeldStage(); // item 70
        setFusionStatus(msg || 'The Send failed in Fusion', 'warn');
        return;
    }
    if (action === 'frame_result') { onFrameResult(ev.detail.data); return; } // the frame, built by the one Send
    if (action === 'delete_frame_result') { onDeleteFrameResult(ev.detail.data); return; } // F26 item 2 (b)
    if (action === PLOT_SEND.reply) { onSendPlotResult(ev.detail.data); return; } // Send Plot lines (main/plot-send.js)
    if (action === 'clear_result') { // Fred: "Clear Fusion design"
        let r = {}; try { r = JSON.parse(ev.detail.data || '{}'); } catch (e) {}
        if (!r.ok) { setFusionStatus(r.error || 'The Fusion design was not cleared.', 'warn'); return; }
        const n = (r.frames || []).length + (r.bsplineSets || 0);
        setFusionStatus(n ? 'Fusion design cleared' : 'Nothing to clear in this Fusion design', 'ok');
        return;
    }

    if (action === 'pull_availability') { onPullAvailability(ev.detail.data); return; } // main/pull-availability.js
    if (action === SEND_ASK.reply) { onSendBoardState(ev.detail.data); return; } // main/send-ask.js: the Send's question
    if (action === PEN_SAVE.reply) { onPenSaved(ev.detail.data); return; } // main/pen-gcode.js
    if (action === FUSION_STOCK.reply) { onStockPulled(ev.detail.data); return; } // main/fusion-stock.js
    if (action === 'sketch_pulled') { onSketchPulled(ev.detail.data); return; } // main/pull-sketch.js
    if (action === 'log_copied') { onLogCopied(ev.detail.data); return; } // Copy log, done by the add-in (main/copy-log.js)

    if (action === 'pong') return;

    // F35 item 34: the add-in's cached edit password (its config outside the deployed folder), at startup
    if (action === 'edit_password') {
        let d = {}; try { d = JSON.parse(ev.detail.data || '{}'); } catch (e) {}
        receiveEditPasswordFromFusion(d.password || null);
        return;
    }

    // the add-in's Fusion memory reading before each Send (fb_shared/fusion_memory.py): one line, detection only
    if (action === 'fusion_memory') {
        try { paintFusionMemory(JSON.parse(ev.detail.data || '{}')); } catch (e) { fusLog(`fusion_memory parse failed: ${e.message}`); }
        return;
    }

    if (action === 'build_info') {
        // Python pushed the deployed build stamp {sha, built_at, dirty, status,
        // message}: the Settings > Version badge, and a stale mark on the Settings
        // button -- never the status line over the header (H23 item 93, build-badge.js).
        try {
            paintBuildInfo(JSON.parse(ev.detail.data || '{}'));
        } catch (e) {
            fusLog(`build_info parse failed: ${e.message}`);
        }
        return;
    }

    if (action === 'sync_board') {
        // Python pushed widthIn / heightIn from the active Fusion design.
        // Apply via applyParam so the full plumbing runs: state update,
        // input sync, spacing labels, stamp-mask refresh against the new
        // grid, and rebuild. Inputs remain editable — manual changes
        // still flow through the same applyParam path.
        fusLog(`sync_board received: data=${ev.detail.data}`);
        try {
            const board = JSON.parse(ev.detail.data || '{}');
            if (typeof board.widthIn === 'number' && isFinite(board.widthIn)) {
                applyParam('widthIn', board.widthIn);
                // Belt-and-suspenders: write the DOM directly too, in
                // case some later sweep clobbers the input value.
                const w = document.getElementById('widthIn');
                if (w) w.value = board.widthIn;
                fusLog(`sync_board: applied widthIn=${board.widthIn} (DOM=${w?.value})`);
            }
            if (typeof board.heightIn === 'number' && isFinite(board.heightIn)) {
                applyParam('heightIn', board.heightIn);
                const h = document.getElementById('heightIn');
                if (h) h.value = board.heightIn;
                fusLog(`sync_board: applied heightIn=${board.heightIn} (DOM=${h?.value})`);
            }
        } catch (e) {
            fusLog(`sync_board parse failed: ${e.message}`);
        }
    }
}
