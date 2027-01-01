/**
 * usage-log.js -- Fred 2026-12-31: "add a logger that logs all my button presses so we know what I reach for ... in a few
 * days we see if it's useful". It guides the Easy mode redesign: which settings he really uses, and how he gets to them.
 *
 * OWNER ONLY: it records on a device where the edit password is saved (main/edit-password.js getEditPassword), checked at
 * every event; a public visitor has none, so nothing is ever recorded or sent for them. No values are kept (a text field,
 * a slider, a number: only THAT it changed), never a password field, never the Settings rows marked data-usage-skip.
 *
 * ONE table (USAGE_CONTROLS) says what counts as a control; ONE capture-phase listener per event type reads it. Events
 * are buffered in memory, written to localStorage in batches (idle / timer), capped (oldest dropped), and appended to the
 * worker (PUT /usage/<deviceId>, Bearer edit password) every ~10 minutes and when the page hides.
 */
import { getEditPassword, withEditPassword } from './edit-password.js';
import { sectionKey } from './sidebar-tabs.js';
import { getUiTier } from './easy-mode.js';

export const USAGE_LOG = Object.freeze({
  eventsKey: 'bspline.usageLog',     // newline-delimited JSON, oldest first
  seqKey: 'bspline.usageLog.seq',    // the last event number handed out (never reset by Clear: the worker dedupes on it)
  sentKey: 'bspline.usageLog.sent',  // the last event number the worker has
  deviceKey: 'bspline.usageLog.device',
  cap: 20000,
  labelMax: 40,
  flushMs: 3000,
  uploadMs: 10 * 60 * 1000,
  pagehideBatch: 300,                // a keepalive request body may not pass 64 KB
  route: '/usage/',
});

/** What counts as a control: a tap (click on one of these) or a change (a committed edit of one of these). */
export const USAGE_CONTROLS = Object.freeze([
  Object.freeze({ kind: 'tap', dom: 'click', selector: 'button, [role="tab"], [role="button"], [role="switch"], summary, .panel-header, .easy-chip, .relief-toggle > *' }),
  Object.freeze({ kind: 'change', dom: 'change', selector: 'input:not([type="password"]), select, textarea' }),
]);
/** Never recorded, whatever matched above. */
export const USAGE_SKIP = '[data-usage-skip], #editPasswordSection, input[type="password"]';

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Pure: the control's label -- data-ui-label, else aria-label / its <label> / title / visible text -- at most `max` chars. */
export function controlLabel(el, max = USAGE_LOG.labelMax) {
  const doc = el.ownerDocument;
  const tagged = el.closest('[data-ui-label]') || el.querySelector('[data-ui-label]');
  let t = tagged ? tagged.getAttribute('data-ui-label') : '';
  if (!t) t = el.getAttribute('aria-label');
  if (!t && el.id && doc) { const l = doc.querySelector(`label[for="${el.id}"]`); if (l) t = l.textContent; }
  if (!t) t = el.getAttribute('title');
  if (!t && !/^(input|select|textarea)$/i.test(el.tagName)) t = el.textContent;
  return cut(clean(t), max);
}

/** Pure: the control's own id, else the nearest ancestor's ('' if none). */
export function controlId(el) { const h = el.id ? el : el.closest('[id]'); return h ? h.id : ''; }

/** Pure: which view the control sits in. */
export function viewOf(el, tier) {
  if (el.closest('#svgEditorModal')) return 'editor';
  return tier === 'easy' && el.closest('.cad-sidebar') ? 'easy-view' : 'sidebar';
}
/** Pure: the sidebar section (its key) the control sits in, else 'chrome' (header, settings, canvas) / 'editor'. */
export function panelOf(el) {
  const p = el.closest('.panel');
  const key = p ? sectionKey(p.classList) : null;
  if (key) return key;
  return el.closest('#svgEditorModal') ? 'editor' : 'chrome';
}

const nowMs = () => Date.now();
const lines = (s) => (s ? s.split('\n').filter(Boolean) : []);

/**
 * The logger. Everything the outside touches is a parameter so the tests drive it with a fake document, storage, fetch and
 * clock. `requireTrusted`: only real user events (a code-dispatched click / change is not "what he reached for").
 */
export function createUsageLogger({
  doc = document, win = window, storage = localStorage, fetchImpl = (...a) => fetch(...a), apiUrl = () => win.BSPLINE_PRESETS_API_URL || null,
  requireTrusted = true, schedule = (fn, ms) => setTimeout(fn, ms), tier = getUiTier, password = getEditPassword,
} = {}) {
  let buf = [];
  let timer = null;
  const get = (k) => { try { return storage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { storage.setItem(k, v); return true; } catch { return false; } };
  const num = (k) => Number(get(k)) || 0;

  const deviceId = () => {
    let id = get(USAGE_LOG.deviceKey);
    if (!id) {
      id = Array.from({ length: 16 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
      set(USAGE_LOG.deviceKey, id);
    }
    return id;
  };
  const deviceLabel = () => `${win.innerWidth < 600 ? 'phone' : 'desktop'} ${win.innerWidth}`;
  const isOwner = () => !!password();

  function record(kind, el) {
    const seq = num(USAGE_LOG.seqKey) + 1 + buf.length; // buffered ones already took theirs
    buf.push({
      n: seq, t: nowMs(), kind, id: controlId(el), label: controlLabel(el), panel: panelOf(el),
      tier: tier(), view: viewOf(el, tier()), w: win.innerWidth,
    });
    if (!timer) timer = schedule(flush, USAGE_LOG.flushMs);
  }

  /** Buffer -> storage; the oldest beyond the cap are dropped. */
  function flush() {
    timer = null;
    if (!buf.length) return;
    const add = buf; buf = [];
    const seq = add[add.length - 1].n;
    let all = lines(get(USAGE_LOG.eventsKey)).concat(add.map((e) => JSON.stringify(e)));
    if (all.length > USAGE_LOG.cap) all = all.slice(all.length - USAGE_LOG.cap);
    // a full storage drops the older half, then tries once more
    if (!set(USAGE_LOG.eventsKey, all.join('\n'))) { all = all.slice(Math.floor(all.length / 2)); set(USAGE_LOG.eventsKey, all.join('\n')); }
    set(USAGE_LOG.seqKey, String(seq));
    doc.dispatchEvent(new CustomEvent('usage-log-changed'));
  }

  function onEvent(spec, e) {
    if (requireTrusted && !e.isTrusted) return;
    if (!isOwner()) return;
    const t = e.target;
    if (!t || !t.closest) return;
    const el = t.closest(spec.selector);
    if (!el || el.closest(USAGE_SKIP)) return;
    record(spec.kind, el);
  }
  const offs = [];
  function start() {
    for (const spec of USAGE_CONTROLS) {
      const h = (e) => onEvent(spec, e);
      doc.addEventListener(spec.dom, h, true);
      offs.push(() => doc.removeEventListener(spec.dom, h, true));
    }
  }

  /** Events stored (plus the ones still buffered). */
  const count = () => lines(get(USAGE_LOG.eventsKey)).length + buf.length;
  /** All stored events, oldest first. */
  const events = () => { flush(); return lines(get(USAGE_LOG.eventsKey)).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); };
  function clear() { buf = []; set(USAGE_LOG.eventsKey, ''); doc.dispatchEvent(new CustomEvent('usage-log-changed')); }

  /** Append the not-yet-sent events to the worker. `max`: a smaller batch (page hide). Resolves whether it went. */
  async function upload({ max = Infinity, keepalive = false } = {}) {
    const pw = password(), base = apiUrl();
    if (!pw || !base) return false;
    const sent = num(USAGE_LOG.sentKey);
    const fresh = events().filter((e) => e.n > sent).slice(0, max);
    if (!fresh.length) return false;
    try {
      const r = await fetchImpl(`${base.replace(/\/+$/, '')}${USAGE_LOG.route}${deviceId()}`, withEditPassword({
        method: 'PUT', keepalive, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: deviceLabel(), events: fresh }),
      }, pw));
      if (!r.ok) return false; // wrong password / worker not deployed yet: keep the events for next time
      set(USAGE_LOG.sentKey, String(fresh[fresh.length - 1].n));
      return true;
    } catch { return false; }
  }

  function startUploads() {
    const every = win.setInterval ? win.setInterval(() => upload(), USAGE_LOG.uploadMs) : null;
    const hide = () => { flush(); upload({ max: USAGE_LOG.pagehideBatch, keepalive: true }); };
    win.addEventListener('pagehide', hide);
    doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') hide(); });
    offs.push(() => { if (every) win.clearInterval(every); win.removeEventListener('pagehide', hide); });
  }

  return { start, startUploads, stop: () => offs.splice(0).forEach((f) => f()), flush, count, events, clear, upload, isOwner, deviceId, deviceLabel };
}

// ---- the Settings > Help row ---------------------------------------------------------------------------------

export const usageLogStatusText = (owner, n) => (owner ? `Usage log: on (owner device) · ${n} events` : 'Usage log: off (no edit password on this device)');

function downloadJson(logger, doc, win) {
  const blob = new Blob([JSON.stringify({ device: logger.deviceId(), label: logger.deviceLabel(), events: logger.events() }, null, 1)], { type: 'application/json' });
  const a = doc.createElement('a');
  a.href = win.URL.createObjectURL(blob);
  a.download = `usage-log-${logger.deviceId()}.json`;
  doc.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => win.URL.revokeObjectURL(a.href), 1000);
}

/** Wires the row: status text (refreshed as events land and when the password changes), Download, Clear. */
export function bindUsageLogSettings(logger, doc = document, win = window) {
  const status = () => doc.getElementById('usageLogStatus');
  const paint = () => { const s = status(); if (s) s.textContent = usageLogStatusText(logger.isOwner(), logger.count()); };
  doc.getElementById('usageLogDownload')?.addEventListener('click', () => downloadJson(logger, doc, win));
  doc.getElementById('usageLogClear')?.addEventListener('click', () => { logger.clear(); paint(); });
  doc.addEventListener('usage-log-changed', paint);
  doc.getElementById('settings-panel-overlay')?.addEventListener('click', paint, true);
  doc.getElementById('editPasswordSave')?.addEventListener('click', () => setTimeout(paint, 0));
  doc.getElementById('editPasswordClear')?.addEventListener('click', () => setTimeout(paint, 0));
  paint();
  return paint;
}

let _logger = null;
export function initUsageLog(doc = document, win = window) {
  if (_logger) return _logger;
  _logger = createUsageLogger({ doc, win });
  _logger.start();
  _logger.startUploads();
  bindUsageLogSettings(_logger, doc, win);
  return _logger;
}
