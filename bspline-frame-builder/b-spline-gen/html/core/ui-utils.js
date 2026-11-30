/**
 * ui-utils.js — DOM binding and synchronization.
 */

import { INPUT_PAIRS, SLIDER_PAIRS, RESOLUTIONS } from './state.js';
import { resolveGrid } from './terrain.js';
import { scheduleUndoSnapshot } from './history.js';

/**
 * Binds a UI control (input/select) to a handler.
 */
export function bind(id, type, handler, immediate = false, desc = '') {
    const el = document.getElementById(id);
    if (!el) {
        console.warn(`[bind] Element not found: #${id}`);
        return;
    }
    const eventType = (el.tagName === 'SELECT' || type === 'select') ? 'change' : 'input';
    el.addEventListener(eventType, e => {
        let val;
        if (type === 'checkbox') {
            val = e.target.checked;
        } else if (type === 'number') {
            val = parseFloat(e.target.value);
            // Intermediate states like "" or "." parse to NaN — the user
            // is mid-edit. Don't propagate NaN to P (it'd echo back
            // "NaN" into the field via syncUItoParam and wreck the UI).
            if (Number.isNaN(val)) return;
        } else {
            val = e.target.value;
        }
        handler(val);
    });

    // For number inputs, ALSO listen on 'change' (fires on blur / commit).
    // syncUItoParam skips writeback while the input is focused, so any
    // clamping done in the handler (e.g. widthIn capped to 96) is invisible
    // until the user leaves the field. By re-firing the handler on blur —
    // when activeElement has moved off the input — syncUItoParam writes
    // the clamped value back and the field snaps from "200" → "96".
    if (type === 'number') {
        el.addEventListener('change', e => {
            const val = parseFloat(e.target.value);
            if (Number.isNaN(val)) return;
            handler(val);
        });
    }

    // UX-UNDO: ONE global undo step per COMMITTED value. `change` already
    // means "committed" for every type bind() attaches to — native for
    // checkbox/select, blur/Enter for number text inputs (the listener
    // just above), and the physical range slider's own release forwarded
    // here via syncPair below. Separate from the value-handler listener
    // above so it never runs the live-drag path twice.
    el.addEventListener('change', () => scheduleUndoSnapshot(id));

    if (immediate) {
        let val = el.value;
        if (type === 'number') val = parseFloat(val);
        handler(val);
    }
}

/**
 * Syncs a slider with its number input counterpart and vice-versa.
 */
export function syncPair(numId, sldId, desc = '') {
    const num = document.getElementById(numId);
    const sld = document.getElementById(sldId);
    if (!num || !sld) return;

    num.addEventListener('input', () => { sld.value = num.value; });
    sld.addEventListener('input', () => {
        num.value = sld.value;
        num.dispatchEvent(new Event('input'));
    });
    // UX-UNDO: forward the slider's own release ('change', native on
    // range inputs) to the number input's 'change' — the event bind()
    // listens on for the undo commit. Without this, dragging the
    // PHYSICAL slider never fired anything on the number input at all
    // (only 'input' was forwarded above), so releasing it committed
    // nothing to undo history.
    sld.addEventListener('change', () => {
        num.dispatchEvent(new Event('change'));
    });
}

/**
 * Syncs current State value to the UI (used for Undo/Redo/Init)
 */
export function syncUItoParam(key, value) {
    const inputId = INPUT_PAIRS[key] || key;
    const input = document.getElementById(inputId);
    if (input) {
        if (input.type === 'checkbox') {
            input.checked = !!value;
            // Programmatic .checked = … doesn't fire 'change'. Listeners
            // registered in bindTogglePanel rely on 'change' to keep
            // dependent panels in sync; dispatch one explicitly so the
            // initial sync from P state matches user-toggle behaviour.
            input.dispatchEvent(new Event('change'));
        } else {
            // Do NOT overwrite the input the user is actively typing in.
            // Otherwise, typing "7." on a number input echoes back
            // parseFloat("7.")===7, the dot disappears, and the caret
            // ends up one digit to the left of where the user dropped it.
            // For sliders / programmatic updates the input is not
            // focused, so the writeback still happens normally.
            if (document.activeElement !== input) {
                input.value = value;
            }
        }
    }
    const sliderId = SLIDER_PAIRS[key];
    if (sliderId) {
        const slider = document.getElementById(sliderId);
        if (slider) slider.value = value;
    }
}

/** Job timeline step 3 (seat D): every input/select/button/textarea inside a [data-job-lock="<stepId>"] scope, made
 *  read-only (readOnly=true) or restored (false) -- the ONE selector rule every locked kind resolves through
 *  (core/job-timeline.js JOB_STEP_KINDS readOnly:'section'; advisor 2026-10-15, "don't hand-pick nodes in code").
 *  Scope resolves to the NEAREST [data-job-lock] ancestor, so a step whose own markup sits nested inside a wider
 *  section carrying a DIFFERENT step id (Seed's own Offset X/Y div + its Generate button, inside Filter's shared
 *  sidebar panel) locks independently of that parent -- never dragged inert by the parent's own lock, and vice
 *  versa. Not native `inert`: its ancestor-cascade has no override, so a nested narrower scope could never stay
 *  interactive while its parent is locked (the Seed/Filter case this exists for). A banner inserted for the locked
 *  step must be a SIBLING of the matched root, never a descendant, or its own "Move the head" button would be
 *  caught by this same walk. */
export function setSectionReadOnly(stepId, readOnly, doc = document) {
    const roots = doc.querySelectorAll(`[data-job-lock="${stepId}"]`);
    for (const root of roots) {
        root.classList.toggle('job-readonly', readOnly);
        root.setAttribute('aria-disabled', readOnly ? 'true' : 'false');
        const candidates = [root, ...root.querySelectorAll('input, select, button, textarea')];
        for (const el of candidates) {
            if (!('disabled' in el)) continue; // root may be a plain container, not a control itself
            if (el.closest('[data-job-lock]') !== root) continue; // a narrower nested step's own scope
            if (el.hasAttribute('data-control-help')) continue; // a help '?' (main/control-help.js) edits nothing: still readable
            el.disabled = readOnly;
        }
    }
}

/**
 * Updates the display labels in the resolution/spacing dropdown.
 */
/** F35 item 16 follow-up: generalized to populate EITHER the Display (`spacing`, default) or the
 *  Export (`exportSpacing`) resolution select -- both read the same RESOLUTIONS list, so this stays
 *  the one place that list turns into <option>s rather than a second copy of the loop. */
export function updateSpacingLabels(widthIn, heightIn, selectId = 'spacing') {
    const sel = document.getElementById(selectId);
    if (!sel) return;

    const currentVal = sel.value;
    sel.innerHTML = '';

    RESOLUTIONS.forEach(r => {
        const { nx, nz } = resolveGrid(widthIn, heightIn, r.val);
        const opt = document.createElement('option');
        opt.value = r.val.toString();
        opt.textContent = `${r.name} — ${r.val}" (~${nx}×${nz} pts)`;
        if (opt.value === currentVal) opt.selected = true;
        sel.appendChild(opt);
    });
}

/**
 * Main resize handler for the entire app.
 */
export function resizeApp(preview) {
    if (preview) {
        preview._resize();

        if (preview.camera) {
            if (window.innerWidth <= 700) {
                preview.camera.zoom = 1.8;
            } else {
                preview.camera.zoom = 1.25;
            }
            preview.camera.updateProjectionMatrix();
        }
    }
}

/**
 * Initializes the draggable resizer for the sidebar/preview boundary.
 */
export function initResizer(preview) {
    const resizer = document.getElementById('resizer');
    const app = document.querySelector('.app');
    if (!resizer || !app) return;

    let isResizing = false;
    let isMobile = false;
    let startPos = 0;
    let startSize = 0;

    resizer.addEventListener('pointerdown', (e) => {
        isResizing = true;
        isMobile = window.innerWidth <= 700;

        if (isMobile) {
            startPos = e.clientY;
            const previewArea = document.getElementById('previewArea');
            startSize = previewArea ? previewArea.getBoundingClientRect().height : 0;
        } else {
            startPos = e.clientX;
            const aside = document.querySelector('aside');
            startSize = aside ? aside.getBoundingClientRect().width : 0;
        }

        document.body.style.userSelect = 'none';
        document.body.style.cursor = isMobile ? 'row-resize' : 'col-resize';
        resizer.setPointerCapture(e.pointerId);
    });

    resizer.addEventListener('pointermove', (e) => {
        if (!isResizing) return;

        if (isMobile) {
            const deltaY = e.clientY - startPos;
            const newHeight = Math.max(100, Math.min(startSize + deltaY, window.innerHeight - 150));
            app.style.setProperty('--preview-height', `${newHeight}px`);
        } else {
            const deltaX = e.clientX - startPos;
            const newWidth = Math.max(200, Math.min(startSize + deltaX, window.innerWidth - 200));
            app.style.setProperty('--sidebar-width', `${newWidth}px`);
        }

        if (preview) preview._resize();
    });

    resizer.addEventListener('pointerup', (e) => {
        isResizing = false;
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        resizer.releasePointerCapture(e.pointerId);
        if (preview) preview._resize();
    });
}

/**
 * Injects mobile-specific viewport fixes (iOS notch/Safari height).
 */
export function setupMobileViewportHandling() {
  const fix = () => {
    const vh = window.innerHeight * 0.01;
    document.documentElement.style.setProperty('--vh', `${vh}px`);
  };
  window.addEventListener('resize', fix);
  fix();
}
