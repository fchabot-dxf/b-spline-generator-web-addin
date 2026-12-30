/**
 * Settings > Save log (Fred: "a json copied to clipboard" -> "i thought you would make an actual .json file"): the
 * action log + the model now (core/action-log.js logReport) saved as a .json file AND copied to the clipboard, with
 * the result shown on the button itself (a corner toast was easy to miss on a wide screen). When the clipboard
 * refuses, the JSON opens in a box, selected, with its own Copy button.
 *
 * Inside Fusion (Fred 2026-11-30, a failed Send: "can't copy logs"): the palette's web view refuses the clipboard and
 * drops a page download (which still read "✓ Saved"), and the error the Send names is in the ADD-IN's log, which the
 * page cannot read. So in the palette Copy log asks the add-in ('copy_log', b-spline-gen.py _handle_copy_log): it puts
 * the end of its log + this page's log on the Windows clipboard and saves the same text next to its log; its reply
 * ('log_copied', main.js -> onLogCopied) says copied, or where the file is.
 * The same action is the status line's "Copy log" link (core/fusion-bridge.js FUSION_STATUS_KINDS.warn.copyLog).
 */
import { P, isFusionMode } from '../core/state.js';
import { logReport } from '../core/action-log.js';
import { diagnosticsData } from './copy-diagnostics.js';
import { FUSION_MESSAGE_MAX_CHARS, setFusionStatus, setFusionStatusCopyLog } from '../core/fusion-bridge.js';
import { showToast } from '../core/toast.js';
import { choiceDialog } from '../core/confirm-dialog.js';
import { currentProjectInfo, quickSave } from './cloud-project-manager.js';

function _fileName() {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  return `bspline-log-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}.json`;
}

function _download(text, name) {
  try {
    const blob = new Blob([text], { type: 'application/json' });
    if (typeof saveAs === 'function') { saveAs(blob, name); return true; } // FileSaver (loaded by the page)
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return true;
  } catch (_) { return false; }
}

/** The result, on the button that asked (Settings) -- or as a toast when the status line's link asked (no button). */
function _tell(btn, text, type = 'ok') {
  if (!btn) { showToast(text, type); return; }
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;
  btn.textContent = text;
  btn.style.color = type === 'ok' ? '#2e7d32' : '#a60';
  clearTimeout(btn._flashTimer);
  btn._flashTimer = setTimeout(() => { btn.textContent = btn.dataset.label; btn.style.color = ''; }, 3500);
}

function _isFusionPalette() {
  return isFusionMode && typeof adsk !== 'undefined' && typeof adsk.fusionSendData === 'function';
}

let _askedBy = null; // the button that asked the add-in, until its 'log_copied'

/** Inside Fusion: hand the log to the add-in. A report too large for one message stays here (the box) and the
 *  add-in copies its own log. False when the message could not be sent (then the page's own path runs). */
function _askAddin(text, kb, btn) {
  const full = JSON.stringify({ report: text });
  const fits = full.length <= FUSION_MESSAGE_MAX_CHARS; // the message itself (the report's quotes are escaped in it)
  try {
    adsk.fusionSendData('copy_log', fits ? full : JSON.stringify({ report: null, reportKb: kb }));
  } catch (_) { return false; }
  _askedBy = btn;
  if (btn) _tell(btn, 'Copying…');
  if (!fits) _showLogBox(text);
  return true;
}

/** The add-in's 'log_copied' reply {copied, path, kb}. */
export function onLogCopied(data) {
  let r = {}; try { r = JSON.parse(data || '{}'); } catch (_) { r = {}; }
  const btn = _askedBy; _askedBy = null;
  if (r.copied) {
    _tell(btn, `✓ Log copied (${r.kb} KB)`);
    return;
  }
  if (btn) _tell(btn, 'Not copied — see the status line', 'warn');
  // where the file is stays on the status line until closed (a toast is gone before a path can be read)
  setFusionStatus(r.path ? `The clipboard refused -- the log is saved at ${r.path}` : 'The add-in could not copy or save the log.', 'info');
}

export async function copyLogToClipboard(e) {
  const fromStatusLine = !e || !e.currentTarget || (e.currentTarget.closest && e.currentTarget.closest('#fusion-status'));
  const btn = fromStatusLine ? null : e.currentTarget;
  const text = logReport(typeof window !== 'undefined' ? window.svgEditor : null, P, diagnosticsData());
  const kb = Math.max(1, Math.round(text.length / 1024));
  if (_isFusionPalette() && _askAddin(text, kb, btn)) return;
  const name = _fileName();
  const saved = _download(text, name);
  let copied = false;
  try { await navigator.clipboard.writeText(text); copied = true; } catch (_) { copied = false; }
  if (saved || copied) {
    _tell(btn, `✓ ${saved ? 'Saved ' + name : ''}${saved && copied ? ' + ' : ''}${copied ? 'copied' : ''} (${kb} KB)`);
  }
  if (!copied) _showLogBox(text);
}

/** Settings > "Copy project link": the open cloud project's record URL (currentProjectInfo), for handing to Claude.
 *  Disabled with no cloud project open. With unsaved changes it asks first (never saves without that tap). */
export function syncProjectLinkButton(doc = document) {
  const b = doc.getElementById('btnCopyProjectLink');
  if (!b) return;
  const has = !!currentProjectInfo().url;
  b.disabled = !has;
  b.title = has ? 'Copy the link to this cloud project' : 'Save to cloud Projects first';
}
async function _copyUrl(url, okText) {
  try { await navigator.clipboard.writeText(url); } catch (_) { showToast('Could not copy: ' + url, 'warn'); return false; }
  showToast(okText, 'ok');
  return true;
}
export async function copyProjectLink() {
  const info = currentProjectInfo();
  if (!info.url) { showToast('Save to cloud Projects first', 'warn'); return false; }
  if (!info.dirty) return _copyUrl(info.url, 'Copied');
  const pick = await choiceDialog(`"${info.name}" has unsaved changes. The link opens the last saved version.`, {
    choices: [
      { id: 'cancel', label: 'Cancel', className: 'pm-prompt-cancel' },
      { id: 'last', label: 'Copy last saved', className: 'pm-prompt-btn' },
      { id: 'save', label: 'Save & copy', className: 'pm-prompt-ok' },
    ],
    cancelId: 'cancel', focusId: 'save',
  });
  if (pick === 'last') return _copyUrl(info.url, 'Link shows the last saved version');
  if (pick !== 'save') return false;
  await quickSave(); // the app's normal Save to this project
  if (currentProjectInfo().dirty) { showToast('Not saved, nothing copied', 'warn'); return false; }
  return _copyUrl(info.url, 'Saved and copied');
}

// the status line's "Copy log" link runs this same action
setFusionStatusCopyLog(() => copyLogToClipboard());

function _showLogBox(text) {
  const overlay = document.createElement('div');
  overlay.className = 'pm-prompt-overlay';
  overlay.style.zIndex = '20000';
  overlay.innerHTML = `
    <div class="pm-prompt-dialog" role="dialog" aria-modal="true" style="width:min(92vw,520px);">
      <div class="pm-prompt-message">Copy this and paste it in the chat:</div>
      <textarea readonly style="width:100%; height:40vh; font-size:10px; font-family:monospace; box-sizing:border-box;"></textarea>
      <div class="pm-prompt-actions">
        <button type="button" class="pm-prompt-btn pm-prompt-cancel">Close</button>
        <button type="button" class="pm-prompt-btn pm-prompt-ok">Copy</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const ta = overlay.querySelector('textarea');
  ta.value = text;
  setTimeout(() => { ta.focus(); ta.select(); }, 0);
  overlay.querySelector('.pm-prompt-cancel').addEventListener('click', () => overlay.remove());
  const okBtn = overlay.querySelector('.pm-prompt-ok');
  okBtn.addEventListener('click', () => {
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    okBtn.textContent = ok ? '✓ Copied' : 'Select all + copy by hand';
    if (ok) setTimeout(() => overlay.remove(), 900);
  });
}
