/**
 * Header / settings-panel button wiring. Owns:
 *   - The header's "Download ▾" (website: STEP / STL / SVG, main/download-menu.js) / "Send to Fusion" button.
 *   - The export-wizard cancel/run buttons.
 *   - The "Download Add-in" button (main/addin-download.js: the OS's installer, else the ZIP).
 *   - The app-refresh (cache-bust) button.
 *   - The "Random seed" button.
 *   - The Settings panel's "Haptic feedback" toggle.
 *   - The Settings panel's "Connect ESP panel" switch (main/esp-panel-switch.js; the panel modules load only when on).
 *   - The Settings panel's "Game controller" switch (main/gamepad-switch.js; the controller modules load only when on).
 *
 * Takes onGenerate / onFusionApply as injected callbacks so the export
 * pipeline lives in its own module — header-controls just translates
 * clicks into invocations.
 */
import { beginLoadingSequence } from '../core/loading-signal.js';
import { isFusionMode } from '../core/state.js';
import { applyParam } from './param-manager.js';
import { isHapticEnabled, setHapticEnabled } from '../core/haptics.js';
import { isJobTimelineEnabled, setJobTimelineEnabled } from '../core/job-timeline-enabled.js';
import { renderJobStrips } from './job-timeline-strip.js';
import { onClearFusionDesign } from './export-flow.js';
import { copyLogToClipboard } from './copy-log.js';
import { pullSketchFromFusion } from '../core/fusion-bridge.js';
import { offeredSendTargets } from './send-targets.js';
import { DOWNLOAD_FORMATS, DOWNLOAD_MENU_ID, downloadItemId } from './download-menu.js';
import { bindAddinDownloadButton, renderAddinInstallSection } from './addin-download.js';
import { bindEspPanelSwitch } from './esp-panel-switch.js';
import { bindGamepadSwitch } from './gamepad-switch.js';
import { bindFullscreenButton } from './fullscreen-button.js';
import { mountSettingsTabs } from './settings-tabs.js';

export function bindHeaderAndSettings(preview, { onGenerate, onFusionApply, onWizardExport, onDownloadStep, onDownloadStl, onDownloadSvg, onWizardCancel }) {
    // Fusion: the one Send. The website: the Download ▾ menu (STEP opens the export dialog, as this button did before)
    const btnDownload = document.getElementById('btnDownload');
    if (btnDownload) btnDownload.addEventListener('click', () => { if (isFusionMode) onFusionApply(preview); });
    bindDownloadMenu({ step: () => onDownloadStep(preview, 'default'), stepAll: () => onDownloadStep(preview, 'all'), stepPick: () => onGenerate(preview), stl: onDownloadStl, svg: onDownloadSvg });

    bindSendTargetMenu(preview, onFusionApply);

    const btnWizardExport = document.getElementById('btnWizardExport');
    if (btnWizardExport) btnWizardExport.addEventListener('click', onWizardExport);

    document.getElementById('btnPullFromFusion')?.addEventListener('click', pullSketchFromFusion);
    document.getElementById('btnMainLayersPullFusion')?.addEventListener('click', pullSketchFromFusion);

    document.getElementById('btnClearFusionDesign')?.addEventListener('click', onClearFusionDesign);
    document.getElementById('btnCopyLog')?.addEventListener('click', copyLogToClipboard);
    // the Clear section is Fusion-only; the settings panel is opened from the header (⚙)
    document.getElementById('settings-btn')?.addEventListener('click', () => {
        const sec = document.getElementById('clearFusionSection');
        if (sec) sec.style.display = isFusionMode ? '' : 'none';
        // the website's installers; inside Fusion the add-in's own "Update to latest" command does this
        const addin = document.getElementById('addinInstallSection');
        if (addin) addin.style.display = isFusionMode ? 'none' : '';
        if (!isFusionMode) renderAddinInstallSection(document.getElementById('addinInstallLinks'));
    });
    // the Settings tabs (main/settings-tabs.js SETTINGS_TABS); re-checked after the handler above has shown / hidden its rows
    const settingsTabs = mountSettingsTabs(document);
    document.getElementById('settings-btn')?.addEventListener('click', () => settingsTabs?.refresh());
    const btnWizardCancel = document.getElementById('btnWizardCancel');
    if (btnWizardCancel) btnWizardCancel.addEventListener('click', onWizardCancel);

    // the one-click installer for this OS, else the plain ZIP (main/addin-download.js ADDIN_INSTALLERS)
    bindAddinDownloadButton(document.getElementById('btnDownloadAddin'));

    // App refresh — bypasses HTTP cache so new code is picked up without
    // hitting browser refresh. window.location.reload(true) is deprecated;
    // appending a cache-buster query forces all subresources to re-fetch.
    const btnAppRefresh = document.getElementById('btnAppRefresh');
    if (btnAppRefresh) {
        btnAppRefresh.addEventListener('click', () => {
            const url = new URL(window.location.href);
            url.searchParams.set('_r', Date.now().toString());
            window.location.href = url.toString();
        });
    }

    // Settings-panel open/close is owned SOLELY by the inline handler in
    // bspline_gen_palette.html (opens #settings-panel-overlay). A duplicate
    // toggle here referenced a wrong id ('settings-overlay') and toggled
    // `.hidden` onto #settings-panel, hiding the modal content (grey/empty
    // modal). Removed [SM1].

    const btnRandomSeed = document.getElementById('btnRandomSeed');
    if (btnRandomSeed) {
        btnRandomSeed.addEventListener('click', () => {
            beginLoadingSequence('newSeed'); // item 41: the carve + rebuild it causes read as steps
            applyParam('seed', Math.floor(Math.random() * 99999));
        });
    }

    // H13 HAPTICS: isHapticEnabled() already resolves the persisted value,
    // or the touch-device default when nothing was saved yet -- the
    // checkbox just mirrors it and writes back on change.
    const hapticCheckbox = document.getElementById('hapticEnabled');
    if (hapticCheckbox) {
        hapticCheckbox.checked = isHapticEnabled();
        hapticCheckbox.addEventListener('change', () => {
            setHapticEnabled(hapticCheckbox.checked);
        });
    }

    // Fred 2026-10-16: DEFAULT OFF (isJobTimelineEnabled's own unset-default, core/job-timeline-enabled.js) -- the
    // checkbox mirrors it and writes back on change, same shape as Haptic feedback above; re-renders at once so
    // flipping it shows/hides the strip live, not only on the next reload.
    const jobTimelineCheckbox = document.getElementById('jobTimelineEnabled');
    if (jobTimelineCheckbox) {
        jobTimelineCheckbox.checked = isJobTimelineEnabled();
        jobTimelineCheckbox.addEventListener('change', () => {
            setJobTimelineEnabled(jobTimelineCheckbox.checked);
            renderJobStrips();
        });
    }

    // the ESP panel: DEFAULT OFF; main/esp-panel-switch.js imports the panel modules only once it is on
    bindEspPanelSwitch(preview);
    // the game controller: DEFAULT OFF; main/gamepad-switch.js imports the controller modules only once it is on
    bindGamepadSwitch(preview);
    bindFullscreenButton(document.getElementById('btnFullscreen'));
}

/** The header's ONE menu mechanism (the Send ▾ menu, the website's Download ▾ menu): `items` ({ id, label, title }) as
 *  buttons `<idPrefix><id>` in `menu`; `toggle` opens / closes it (only while `when()` holds); a pick closes it and runs
 *  `onPick(item)`; a click outside or Escape closes it. */
export function bindHeaderMenu(toggle, menu, items, { idPrefix, onPick, when = () => true }) {
    if (!toggle || !menu) return;
    menu.innerHTML = '';
    const close = () => { menu.hidden = true; toggle.setAttribute('aria-expanded', 'false'); };
    for (const t of items) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cad-btn';
        b.id = `${idPrefix}${t.id}`;
        b.setAttribute('role', 'menuitem');
        b.textContent = t.label;
        b.title = t.title;
        b.addEventListener('click', () => { close(); onPick(t); });
        menu.appendChild(b);
    }
    toggle.addEventListener('click', (e) => {
        if (!when()) return;
        e.stopPropagation();
        menu.hidden = !menu.hidden;
        toggle.setAttribute('aria-expanded', String(!menu.hidden));
    });
    // a tap on the toggle's own label / icon span is the toggle's
    document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target) && !toggle.contains(e.target)) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}

/** Send targets (seat A 2026-10-14): the Send ▾ menu -- one entry per offered target (main/send-targets.js), each a
 *  Send to that target; the Send button itself stays "replace". */
export function bindSendTargetMenu(preview, onFusionApply) {
    bindHeaderMenu(document.getElementById('btnSendMenu'), document.getElementById('sendTargetMenu'), offeredSendTargets(), {
        idPrefix: 'sendTarget_', onPick: (t) => onFusionApply(preview, { sendTarget: t.id }),
    });
}

/** The website's Download ▾ (Fred 2026-11-30): #btnDownload opens the DOWNLOAD_FORMATS menu (main/download-menu.js);
 *  `actions` = { [format id]: () => ... }. Inside Fusion the button is the one Send (bindHeaderAndSettings), never this menu. */
export function bindDownloadMenu(actions) {
    bindHeaderMenu(document.getElementById('btnDownload'), document.getElementById(DOWNLOAD_MENU_ID), DOWNLOAD_FORMATS, {
        idPrefix: downloadItemId(''), onPick: (f) => actions[f.id]?.(), when: () => !isFusionMode,
    });
}
