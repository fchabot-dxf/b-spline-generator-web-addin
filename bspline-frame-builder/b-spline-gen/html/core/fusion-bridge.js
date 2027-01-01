
/**
 * fusion-bridge.js — Handles communication with the Fusion 360 Python backend.
 */

import { P, isFusionMode, setIsFusionMode } from './state.js';
import { COORD_SYSTEM } from './coords.js';
import { fusLog } from './fusion-log.js';
import { releaseHeldStage, holdLoadingStage } from './loading-signal.js';
import FUSION_HOST from '../data/fusion-host.js';
import { setHeaderFaceLabel } from './header-faces.js';
import { frameSeedIds } from './frame-record.js';

export { fusLog } from './fusion-log.js';

let pollInterval = null;

/**
 * Asks Python for the design's widthIn/heightIn parameters (B9). The reply
 * arrives asynchronously via the 'sync_board' handshake — unchanged.
 */
export function requestDesignParams() {
    try {
        adsk.fusionSendData('get_design_params', '{}');
        fusLog('get_design_params sent to Python');
    } catch (e) {
        fusLog(`requestDesignParams FAILED: ${e.message}`);
    }
}

/** The single control that reflects Fusion send/import state: the header 'Send to Fusion' button.
 *  (#btnFusionApply was removed from the HTML on 2026-04-09; this replaces four null-guarded lookups.) */
export const FUSION_IDLE_LABEL = 'Send to Fusion';
export function fusionActionButton() { return document.getElementById('btnDownload'); }
export function setFusionActionState(text, disabled) {
    const b = fusionActionButton(); if (!b) return;
    setHeaderFaceLabel(b, text); b.disabled = !!disabled; // the label only: a phone keeps its icon (core/header-faces.js)
    // Send targets: the Send ▾ menu is the same action -- busy with it (a second Send mid-import is the hazard item 70 names)
    const menu = document.getElementById('btnSendMenu');
    if (menu) menu.disabled = !!disabled;
}

/** The status line's kinds, DECLARED once (UX2; Fred 2026-11-30, a failed Send: "can't dismiss the error ... can't
 *  copy logs"). autoClearMs: the line clears itself; dismiss: a ✕ closes it; copyLog: a "Copy log" link
 *  (main/copy-log.js registers the action, setFusionStatusCopyLog). A kind not listed reads as 'info'. */
export const FUSION_STATUS_KINDS = Object.freeze({
    info: Object.freeze({ autoClearMs: 0, dismiss: true, copyLog: false }),
    busy: Object.freeze({ autoClearMs: 0, dismiss: false, copyLog: false }), // a Send is running: nothing to close
    ok: Object.freeze({ autoClearMs: 3000, dismiss: false, copyLog: false }),
    warn: Object.freeze({ autoClearMs: 0, dismiss: true, copyLog: true }),
});
/** The line's buttons: their labels are drawn by CSS from data-label (.fusion-status-btn::before), so the line's own
 *  text stays exactly the message (callers and tests read it). */
const STATUS_BUTTONS = Object.freeze({
    copyLog: Object.freeze({ label: 'Copy log', title: 'Copy the add-in log and this page’s log' }),
    close: Object.freeze({ label: '✕', title: 'Dismiss', aria: 'Dismiss' }),
});
/** Largest text one adsk.fusionSendData message carries (the chunked Send's chunk; Copy log's report). */
export const FUSION_MESSAGE_MAX_CHARS = 256 * 1024;

let _statusGen = 0;
let _statusCopyLog = null;
/** main/copy-log.js hands the line its Copy log action (core does not import main/). */
export function setFusionStatusCopyLog(fn) { _statusCopyLog = fn; }

function _statusButton(action, onClick) {
    const spec = STATUS_BUTTONS[action];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fusion-status-btn';
    b.dataset.action = action;
    b.dataset.label = spec.label;
    b.title = spec.title;
    b.setAttribute('aria-label', spec.aria || spec.label);
    b.addEventListener('click', onClick);
    return b;
}

/** Hide the status line (its ✕). */
export function dismissFusionStatus() {
    const el = document.getElementById('fusion-status');
    if (!el) return;
    ++_statusGen; // a pending auto-clear belongs to the line just closed
    el.textContent = '';
    el.hidden = true;
}

/** The one status line for Fusion traffic (UX2). kind: a FUSION_STATUS_KINDS key. Empty text hides it. */
export function setFusionStatus(text, kind = 'info') {
    const el = document.getElementById('fusion-status');
    if (!el) return;
    const gen = ++_statusGen;
    const spec = FUSION_STATUS_KINDS[kind] || FUSION_STATUS_KINDS.info;
    el.textContent = '';
    el.dataset.kind = kind;
    el.hidden = !text;
    if (!text) return;
    // Fred 2026-11-30 ("can't copy logs"): pinned at top:0 the line lay OVER the header -- a Send's message wraps to
    // 2-4 lines in a narrow palette and hid Settings (Save log) and Send under it. It sits just under the header now.
    const header = document.querySelector('.cad-navbar');
    el.style.top = header ? `${Math.max(0, Math.round(header.getBoundingClientRect().bottom))}px` : '';
    const span = document.createElement('span');
    span.className = 'fusion-status-text';
    span.textContent = text;
    el.appendChild(span);
    if (spec.copyLog) el.appendChild(_statusButton('copyLog', () => { if (_statusCopyLog) _statusCopyLog(); }));
    if (spec.dismiss) el.appendChild(_statusButton('close', dismissFusionStatus));
    if (spec.autoClearMs) {
        setTimeout(() => {
            if (_statusGen !== gen) return; // a newer message already replaced this one
            el.textContent = '';
            el.hidden = true;
        }, spec.autoClearMs);
    }
}

/**
 * Sends current 3D mesh data to Fusion's canvas for real-time preview.
 */
export function sendFusionMeshPreview(preview) {
    if (!isFusionMode || !preview) return;
    const data = preview.getMeshData(P.exportOrientation);
    if (!data) return;

    fusLog('[COORD_STD] sendFusionMeshPreview: sending mesh data to Fusion');

    const liveSync = document.getElementById('liveSync');
    if (liveSync && !liveSync.checked) return;

    try {
        adsk.fusionSendData('preview_mesh', JSON.stringify(data));
    } catch (e) {
        fusLog(`sendFusionMeshPreview FAILED: ${e.message}`);
    }
}

/**
 * Streams large payloads in 256KB chunks to bypass Fusion-web bridge limits.
 * `action` = the add-in handler the joined message is for (b-spline-gen.py CHUNKED_ACTIONS); absent = the Send ('generate').
 */
export async function sendFusionPayloadChunked(payloadString, { beforeFinish, action = null } = {}) {
    const CHUNK_SIZE = FUSION_MESSAGE_MAX_CHARS;
    const totalChunks = Math.ceil(payloadString.length / CHUNK_SIZE);

    fusLog(`[COORD_STD] sendFusionPayloadChunked: starting chunked send (${payloadString.length} chars, ${totalChunks} chunks)`);
    try {
        adsk.fusionSendData('generate_start', JSON.stringify(action ? { totalChunks, action } : { totalChunks }));
        for (let i = 0; i < totalChunks; i++) {
            const chunk = payloadString.substring(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
            const progress = Math.round(((i + 1) / totalChunks) * 100);
            fusLog(`[COORD_STD] Sending chunk ${i + 1}/${totalChunks} (${progress}%)...`);
            adsk.fusionSendData('generate_chunk', JSON.stringify({ index: i, data: chunk }));
        }
        if (beforeFinish) await beforeFinish(); // item 70: e.g. paint Fusion's first stage before the import starts
        adsk.fusionSendData('generate_finish', '{}');
        fusLog('[COORD_STD] Chunked send finished. Handoff to Python for import.');
    } catch (e) {
        fusLog(`[COORD_STD] sendFusionPayloadChunked FAILED: ${e.message}`);
        throw e;
    }
}

/**
 * Initiates the reliable polling loop for Fusion status updates.
 */
export function startFusionPolling() {
    if (pollInterval) clearInterval(pollInterval);
    let _pollTicks = 0;
    // F35 item 16 follow-up: called from sendToFusion (main/export-flow.js), which -- when Export
    // differs from Display -- has ALREADY swapped P.spacing to P.exportSpacing for the duration of
    // the Send (see export-flow.js's own withExportResolution); P.spacing here is already the
    // EFFECTIVE value this particular build is running at, not necessarily Display's own setting.
    const timeoutTicks = (P.spacing <= 0.05) ? 300 : 90;

    pollInterval = setInterval(() => {
        _pollTicks++;
        if (_pollTicks >= timeoutTicks) {
            fusLog(`Poll timeout (${timeoutTicks * 5}s): bridge never confirmed. Stopping poll — palette left open.`);
            clearInterval(pollInterval); pollInterval = null;
            // Do NOT send 'ok' here — that would hide the palette unexpectedly.
            // Just re-enable the button so the user knows the wait is over.
            setFusionActionState(FUSION_IDLE_LABEL, false);
            releaseHeldStage(); // item 70
            setFusionStatus('Fusion did not confirm the import — check the Fusion log', 'warn');
            return;
        }

        try {
            if (_pollTicks % 2 === 0) fusLog(`Still waiting for Fusion... (poll #${_pollTicks})`);
            adsk.fusionSendData('check_import_status', '{}');
        } catch (e) { fusLog(`Polling check failed: ${e.message}`); }
    }, 5000);
    return pollInterval;
}

export function stopFusionPolling() {
    if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
    }
}

/** H23 item 92: true when the add-in declared this page as its Fusion palette (?host=fusion, html/data/fusion-host.js). */
export function declaredFusionHost() {
    const search = typeof location !== 'undefined' ? location.search : '';
    return new URLSearchParams(search).get(FUSION_HOST.param) === FUSION_HOST.value;
}

/**
 * Detects if running inside Fusion 360 or in a standard browser.
 * H23 item 92: Fusion can inject `adsk` seconds after the page starts (measured ~3 s on a palette restoring a brick
 * wall -- the old fixed 300 ms opened it as the website, with no Send button). A page the add-in declared as its
 * palette waits for adsk up to FUSION_HOST.modeDetectTimeoutMs, deciding the moment it appears; any other page (the
 * website, an older add-in) decides after webGraceMs, so a browser session never waits on Fusion.
 */
export function pollMode(onFusionReady, onWebMode) {
    const waitMs = declaredFusionHost() ? FUSION_HOST.modeDetectTimeoutMs : FUSION_HOST.webGraceMs;
    const t0 = Date.now();
    const check = () => {
        if (typeof adsk !== 'undefined' && adsk.fusionSendData) {
            setIsFusionMode(true);
            // how close a late adsk came to modeDetectTimeoutMs -- the margin the declared timeout must keep
            fusLog(`[MODE] Fusion host: adsk after ${Date.now() - t0} ms (waits up to ${waitMs} ms)`);
            onFusionReady();
        } else if (Date.now() - t0 < waitMs) {
            setTimeout(check, FUSION_HOST.pollMs);
        } else {
            setIsFusionMode(false);
            onWebMode();
        }
    };
    check();
}

/**
 * Asks Python to extract the active or latest sketch from Fusion and send back its curves. Board-aware (seat A
 * 2026-10-14): the project's own board (P.boardId) goes along, so the add-in reads THAT board's sketch and size
 * (board_scope.py BoardScope/BoardNamer) -- never another board's, never a design-wide guess. The card stays up
 * while the add-in walks the sketch (released by main/pull-sketch.js onSketchPulled); the board size goes along too,
 * so a board with no widthIn/heightIn parameters places the curves on the palette's own board -- never a made-up size.
 */
export function pullSketchFromFusion() {
    if (typeof adsk !== 'undefined' && adsk.fusionSendData) {
        setFusionStatus('Pulling sketch from Fusion...', 'busy');
        holdLoadingStage('pullSketch');
        adsk.fusionSendData('pull_sketch_from_fusion', JSON.stringify({
            board: { id: P.boardId || '' }, widthIn: P.widthIn, heightIn: P.heightIn,
            frameSeedIds: frameSeedIds(), // part 2: the wood frame's own shape comes back
        }));
        fusLog('pull_sketch_from_fusion sent to Python');
    } else {
        fusLog('pull_sketch_from_fusion skipped: not in Fusion environment');
        import('./toast.js').then(({ showToast }) => {
            showToast('Pull from Fusion is available when running inside Autodesk Fusion 360.', 'warn');
        }).catch(() => {});
    }
}

