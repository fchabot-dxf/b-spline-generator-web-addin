/**
 * The app's own confirm box (the project manager's, lifted here to share it). window.confirm is disabled inside
 * Fusion's palette (it returns null), so every "are you sure" goes through this. Uses the page's .pm-prompt-*
 * styles (choiceDialog is the N-button form; confirmDialog is its OK / Cancel case). `opts.okLabel` / `opts.cancelLabel` name the buttons; `opts.zIndex` lifts it above a modal (the SVG
 * editor's is 9999). Resolves true (OK) or false (Cancel, Escape, a tap outside).
 */
import { whileAskingUser } from './loading-signal.js';
// the loading card steps back while it is open (core/loading-signal.js whileAskingUser)
export function confirmDialog(message, opts = {}) {
  const { okLabel = 'OK', cancelLabel = 'Cancel', zIndex = null } = opts;
  return choiceDialog(message, {
    choices: [
      { id: false, label: cancelLabel, className: 'pm-prompt-cancel' },
      { id: true, label: okLabel, className: 'pm-prompt-ok pm-prompt-danger' },
    ],
    cancelId: false, enterId: true, focusId: true, zIndex,
  });
}

/**
 * The same box with N buttons (the Send's question, main/send-ask.js): `choices` = [{ id, label, className?, title? }]
 * in screen order; resolves the picked choice's id, `cancelId` on Escape or a tap outside, `enterId` (if given) on Enter.
 * `focusId` (default: the first choice) takes the focus. `lines` = extra message lines under the message. More than two
 * choices stack as full-width rows (.pm-prompt-choices), so long labels fit a 390 px phone.
 */
export function choiceDialog(message, opts = {}) { return whileAskingUser(() => _choiceDialog(message, opts)); }
function _choiceDialog(message, opts = {}) {
  const { choices = [], cancelId = null, enterId, focusId, zIndex = null, lines = [], className = '' } = opts;
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'pm-prompt-overlay';
    if (zIndex != null) overlay.style.zIndex = String(zIndex);
    const stacked = choices.length > 2;
    overlay.innerHTML = `
      <div class="pm-prompt-dialog${className ? ` ${_escape(className)}` : ''}" role="alertdialog" aria-modal="true">
        <div class="pm-prompt-message">${_escape(message).replace(/\n/g, '<br>')}</div>
        ${lines.map((l) => `<div class="pm-prompt-message pm-prompt-note">${_escape(l)}</div>`).join('')}
        <div class="pm-prompt-actions${stacked ? ' pm-prompt-choices' : ''}"></div>
      </div>
    `;
    const row = overlay.querySelector('.pm-prompt-actions');
    const cleanup = (v) => { overlay.remove(); resolve(v); };
    const buttons = choices.map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `pm-prompt-btn${c.className ? ` ${c.className}` : ''}`;
      b.textContent = c.label;
      if (c.title) b.title = c.title;
      b.dataset.choice = String(c.id);
      b.addEventListener('click', () => cleanup(c.id));
      row.appendChild(b);
      return b;
    });
    document.body.appendChild(overlay);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) cleanup(cancelId); });
    overlay.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && enterId !== undefined) { e.preventDefault(); cleanup(enterId); }
      if (e.key === 'Escape') { e.preventDefault(); cleanup(cancelId); }
    });
    const fi = focusId === undefined ? 0 : Math.max(0, choices.findIndex((c) => c.id === focusId));
    setTimeout(() => buttons[fi]?.focus(), 0);
  });
}

function _escape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
