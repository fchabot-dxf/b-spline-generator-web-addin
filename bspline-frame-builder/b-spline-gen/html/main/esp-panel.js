/**
 * main/esp-panel.js -- the "ESP Panel" (Fred's ESP32-S3 2.8" touch board, 240 x 320) as a second screen. The API is
 * fixed and lives in esp32-lab (panel/INTEGRATING.md, panel/SPEC.md); its two client files are vendored unchanged in
 * main/esp-panel-vendor/. This module is the app's side: the PROFILE (data), the ADAPTER (the only code touching the
 * app) and the board's ROLE. Imported only once the Settings switch "Connect ESP panel" is on
 * (main/esp-panel-switch.js); off, nothing here loads, listens or renders.
 *
 * ROLES (ESP_PANEL_ROLES, per device; Fred: "anything that gets built needs to be reassignable"):
 *   preview  the 3D preview on the board: one image widget; after each on-screen render that changes the picture (the
 *            preview's loop only renders when something changed) and a short quiet time, one more frame is drawn and
 *            copied right after its render (the drawing buffer is readable then; the renderer is not changed) and
 *            sent with link.image (one picture in flight, latest wins). A tap on the board: onPreviewTap (v1: nothing).
 *   palette  FOLLOW FOCUS: the sidebar section the user is in (the last one tapped / focused that is open, else the
 *            first open one), its controls GENERATED from the markup (main/esp-panel-items.js), one page per section
 *            (pushContext / release as the section changes). Board values go into the real controls with the events a
 *            hand causes, so the app's own handlers, undo and rebuild run exactly as for a hand.
 *   auto     phone-size screen (the app's own breakpoints, editor/breakpoints.js) -> preview, otherwise -> palette.
 */
import { mountPanelProfile } from './esp-panel-vendor/panelProfile.js';
import { MOBILE_QUERY, LANDSCAPE_PHONE_QUERY } from '../editor/breakpoints.js';
import { sectionKey, tabOfSection, SIDEBAR_TABS } from './sidebar-tabs.js';
import { sectionItems, readControl, writeControl, loadOverrides } from './esp-panel-items.js';
import { renderEspPanelSettings } from './esp-panel-settings.js';

export const ESP_PANEL_APP = Object.freeze({ id: 'bspline-generator', name: 'B-spline', version: '1' });
export const ESP_PANEL_WS_URL = 'ws://esp32-lab.local:82/panel';
export const ESP_PANEL_ROLE_KEY = 'bspline.espPanel.role';
export const ESP_PANEL_ROLES = Object.freeze([
  Object.freeze({ id: 'auto', label: 'Auto', title: 'Phone-size screen: Preview; otherwise: Palette' }),
  Object.freeze({ id: 'preview', label: 'Preview', title: 'The board shows the 3D preview' }),
  Object.freeze({ id: 'palette', label: 'Palette', title: 'The board shows the sidebar section you are in' }),
]);
/** "Phone-size": the app shell's own phone layouts (the drawer), the same queries the sidebar and resizer use. */
export const ESP_PANEL_PHONE_QUERY = `${MOBILE_QUERY}, ${LANDSCAPE_PHONE_QUERY}`;
/** The board's SKIN (esp32-lab SPEC 5.3): this app's look, read from what the app really paints (measured in the live
 *  app, 2026-12-19: three blues are declared, the one on an active button is --cad-accent-blue #0696d7; the sidebar's
 *  number / select frames are .cad-stepper: 2 px corners, a 1 px #ddd outline on #eee; section headers are bold
 *  capitals, control labels are not). Real elements first, variables where they are what is painted. */
const ACTIVE_BUTTON = '.cad-btn.active';
export const ESP_PANEL_SKIN = Object.freeze({
  bg: { from: '.cad-sidebar', prop: 'background-color' },
  panel: '--cad-bg-standard',
  raised: { from: '.cad-sidebar .cad-stepper', prop: 'background-color' },
  header: { from: '.cad-navbar', prop: 'background-color' },
  headerInk: '--cad-text-main',
  text: { from: '.cad-sidebar', prop: 'color' },
  dim: '--cad-text-muted',
  // the accent painted on a chosen button; none on the page right now: the variable those buttons use
  accent: () => (document.querySelector(ACTIVE_BUTTON) ? { from: ACTIVE_BUTTON, prop: 'background-color' } : '--cad-accent-blue'),
  onAccent: () => (document.querySelector(ACTIVE_BUTTON) ? { from: ACTIVE_BUTTON, prop: 'color' } : '#ffffff'), // the app writes white on it
  border: { from: '.cad-sidebar .cad-stepper', prop: 'border-top-color' },
  good: '--cad-accent-green',
  warn: '#ffb300',                   // the app's warning ink (the stale-build mark); no variable holds it
  danger: '--cad-accent-red',
  radius: { from: '.cad-sidebar .cad-stepper', prop: 'border-top-left-radius' },
  borderWidth: { from: '.cad-sidebar .cad-stepper', prop: 'border-top-width' },
  density: 'normal',                 // phone first: the board is touched
  labelCase: { from: '.cad-sidebar .cad-label', prop: 'text-transform' },
  labelWeight: { from: '.cad-sidebar .cad-label', prop: 'font-weight' },
  buttons: 'filled',                 // .cad-btn: a filled face with an outline (borderWidth)
  active: 'fill',                    // .cad-btn.active / a registry tool: filled with the accent, white ink
  tabs: 'underline',
});
/** A section's page takes that section's own header tint (main/section-themes.js writes it on the section). */
export const sectionSkin = (key) => ({
  header: { from: `.cad-sidebar .panel.${key} > .panel-header`, prop: 'background-color' },
  headerInk: { from: `.cad-sidebar .panel.${key} > .panel-header`, prop: 'color' },
});
export const PREVIEW_IMAGE_ID = 'preview3d';
export const PREVIEW_PAGE_ID = 'esp.preview';
export const SECTION_PAGE_ID = 'esp.section';
export const PREVIEW_DEBOUNCE_MS = 250;   // quiet time after the last render before a picture is taken
export const CHANGE_THROTTLE_MS = 100;    // the board's values follow the page at most this often
export const VALUE_POLL_MS = 1000;        // values written by code (undo, a load) fire no event: looked at this often while linked
const PREVIEW_BACKGROUND = '#ffffff';     // the preview's own clear colour (core/preview/index.js setClearColor)

const readRole = (storage) => { try { const r = storage?.getItem(ESP_PANEL_ROLE_KEY); return ESP_PANEL_ROLES.some((x) => x.id === r) ? r : 'auto'; } catch (_) { return 'auto'; } };
const writeRole = (storage, r) => { try { storage?.setItem(ESP_PANEL_ROLE_KEY, r); } catch (_) { /* not remembered */ } };

/** The role in force: 'preview' | 'palette'. Auto asks the app's phone breakpoints. */
export function resolveEspPanelRole(role, matchMedia = globalThis.matchMedia) {
  if (role === 'preview' || role === 'palette') return role;
  let phone = false;
  try { phone = !!matchMedia?.(ESP_PANEL_PHONE_QUERY)?.matches; } catch (_) { phone = false; }
  return phone ? 'preview' : 'palette';
}

/** The hook for a tap on the board's preview picture: ev.x, ev.y in 0..1 of the image BOX (the picture is fitted
 *  inside it, centred). v1 does nothing with it. */
export function onPreviewTap(ev) { void ev; }

/** A source canvas fitted (whole, centred) into a w x h canvas on the preview's background. */
export function drawFitted(target, src, [w, h]) {
  target.width = w; target.height = h;
  const g = target.getContext('2d');
  if (!g) return target;
  g.fillStyle = PREVIEW_BACKGROUND;
  g.fillRect(0, 0, w, h);
  const sw = src.width || 1, sh = src.height || 1, k = Math.min(w / sw, h / sh);
  g.drawImage(src, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
  return target;
}

let S = null;

/** Turn the integration on (the Settings switch). Idempotent: a second call only redraws the settings. */
export function startEspPanel({ preview = null, container = null, doc = document, win = window, storage = win.localStorage, mount = mountPanelProfile } = {}) {
  if (S) { S.renderSettings(); return S; }
  S = createSession({ preview, container, doc, win, storage, mount });
  return S;
}

/** Turn it off: the link closes, every listener and the preview hook go, the settings box empties. */
export function stopEspPanel() {
  const s = S;
  S = null;
  s?.stop();
}

export const espPanelSession = () => S;

function createSession({ preview, container, doc, win, storage, mount }) {
  let status = { state: 'off', message: '' };
  let role = readRole(storage);
  let mode = null;          // the role in force
  let ctx = null;           // the pushed context (preview page, or the focused section's page)
  let focus = null;         // the focused section key (palette)
  let link = null;
  let settings = null;      // the Settings box (main/esp-panel-settings.js), when there is one
  const offs = [];          // undo every listener this session added
  const on = (target, type, fn, opts) => { target?.addEventListener(type, fn, opts); offs.push(() => target?.removeEventListener(type, fn, opts)); };

  // ---- the adapter: the only code touching the app ----
  const adapter = {
    get: (key) => readControl(key, doc),
    set: (key, value, ev) => { writeControl(key, value, ev, doc); },
    run: (action, ev) => { if (action === 'preview.tap') onPreviewTap(ev); },
    subscribe(onChange) {
      let timer = 0;
      const soon = () => { if (!timer) timer = win.setTimeout(() => { timer = 0; onChange(); }, CHANGE_THROTTLE_MS); };
      doc.addEventListener('input', soon, true);
      doc.addEventListener('change', soon, true);
      const poll = win.setInterval(() => { if (link?.state === 'linked') onChange(); }, VALUE_POLL_MS);
      return () => { doc.removeEventListener('input', soon, true); doc.removeEventListener('change', soon, true); win.clearInterval(poll); win.clearTimeout(timer); };
    },
  };

  const onStatus = (s) => {
    const was = status.state;
    status = { state: s.state ?? status.state, message: s.message ?? '', transport: s.transport ?? null };
    if (status.state === 'linked' && was !== 'linked' && mode === 'preview') scheduleCapture();
    settings?.status(status);
  };

  link = mount({ app: ESP_PANEL_APP, skin: ESP_PANEL_SKIN, themeWatch: false, panels: [] }, adapter, { storage, onStatus });
  // nothing moves to the board unless the user chose it (espPanel.js): turning this on with a role is that choice; the
  // pages carry no on-screen element, so nothing on screen is hidden
  for (const id of [PREVIEW_PAGE_ID, SECTION_PAGE_ID]) if (link.placement?.(id) !== 'device') link.setPlacement?.(id, 'device');

  // ---- preview role ----
  const cap = doc.createElement('canvas');
  let wantFrame = false, captureTimer = 0;
  function scheduleCapture() {
    win.clearTimeout(captureTimer);
    captureTimer = win.setTimeout(() => { wantFrame = true; preview?.requestRender?.(); }, PREVIEW_DEBOUNCE_MS);
  }
  function afterRender(src) {
    if (link.state !== 'linked') return;
    if (!wantFrame) { scheduleCapture(); return; } // the picture changed: wait for it to settle
    wantFrame = false;
    try {
      drawFitted(cap, src, link.imageSize(PREVIEW_IMAGE_ID) || [link.device?.screen?.w ?? 240, link.device?.screen?.h ?? 320]);
      link.image(PREVIEW_IMAGE_ID, cap);
    } catch (e) { console.warn('[esp-panel] preview capture failed', e); }
  }
  function startPreview() {
    ctx = link.pushContext({ id: 'preview', panels: [{ id: PREVIEW_PAGE_ID, title: 'Preview', header: 'Preview', items: [{ type: 'image', id: PREVIEW_IMAGE_ID, fill: true, action: 'preview.tap' }] }] });
    preview?.setAfterRender?.(afterRender);
    scheduleCapture();
  }
  function stopPreview() {
    preview?.setAfterRender?.(null);
    win.clearTimeout(captureTimer);
    wantFrame = false;
  }

  // ---- palette role: follow focus ----
  const sidebar = () => doc.querySelector('.cad-sidebar');
  const TOP = '.sidebar-branch-body, #sidebarPinned, .cad-sidebar-sections, .sidebar-group';
  const topPanels = () => [...doc.querySelectorAll('.cad-sidebar .panel')].filter((p) => sectionKey(p.classList) && p.parentElement?.matches(TOP));
  const panelOf = (key) => topPanels().find((p) => sectionKey(p.classList) === key) || null;
  const isOpen = (p) => {
    if (p.closest('.sidebar-branch-body[hidden]')) return false;
    const head = p.querySelector(':scope > .panel-header'), body = p.querySelector(':scope > .panel-body');
    return !(head?.classList.contains('collapsed') || body?.classList.contains('hidden'));
  };
  const firstOpen = () => topPanels().find(isOpen) || null;
  // a section's header words (its pin and other buttons left out, the leading glyph too); a section with no header (the
  // Features stack) takes its branch's label (SIDEBAR_TABS)
  const titleOf = (p) => {
    const key = sectionKey(p.classList), h = p.querySelector(':scope > .panel-header');
    let t = '';
    if (h) { const c = h.cloneNode(true); c.querySelectorAll('button').forEach((b) => b.remove()); t = c.textContent; }
    t = t.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim();
    return t || SIDEBAR_TABS.find((x) => x.id === tabOfSection(key))?.label || key.replace(/^panel-/, '');
  };
  function setFocus(key) {
    if (key === focus && ctx) return;
    ctx?.release();
    ctx = null;
    focus = key;
    const p = key && panelOf(key);
    if (!p) return; // nothing open: the board shows its splash (it never keeps a stale layout)
    const head = p.querySelector(':scope > .panel-header');
    ctx = link.pushContext({
      id: `section:${key}`,
      panels: [{ id: SECTION_PAGE_ID, title: titleOf(p), header: titleOf(p), items: () => sectionItems(panelOf(key), key, loadOverrides(storage)) }],
      adapter: head ? { skin: () => sectionSkin(key) } : null, // the Features stack has no header: the app's own
    });
  }
  function onSidebarTouch(e) {
    let panel = null;
    for (let n = e.target; n && n.nodeType === 1; n = n.parentElement) if (n.classList.contains('panel') && sectionKey(n.classList) && n.parentElement?.matches(TOP)) { panel = n; break; }
    if (!panel) return;
    const key = sectionKey(panel.classList);
    if (isOpen(panel)) setFocus(key);
    else if (key === focus) { const f = firstOpen(); setFocus(f ? sectionKey(f.classList) : null); } // its header just folded it
  }
  let paletteOffs = [];
  function startPalette() {
    const sb = sidebar();
    const add = (type) => { sb?.addEventListener(type, onSidebarTouch); paletteOffs.push(() => sb?.removeEventListener(type, onSidebarTouch)); };
    add('click'); add('focusin'); // bubbling: a header's own togglePanel (its inline onclick) has run first
    const f = firstOpen();
    focus = null;
    setFocus(f ? sectionKey(f.classList) : null);
  }
  function stopPalette() { for (const off of paletteOffs) off(); paletteOffs = []; focus = null; }

  // ---- the role in force ----
  function applyRole() {
    const next = resolveEspPanelRole(role, win.matchMedia?.bind(win));
    if (next === mode) return;
    if (mode === 'preview') stopPreview(); else if (mode === 'palette') stopPalette();
    ctx?.release();
    ctx = null;
    mode = next;
    if (mode === 'preview') startPreview(); else startPalette();
    settings?.redraw();
  }
  try {
    const mql = win.matchMedia?.(ESP_PANEL_PHONE_QUERY);
    if (mql?.addEventListener) on(mql, 'change', () => { if (role === 'auto') applyRole(); });
  } catch (_) { /* old engines: Auto is read when the role is set */ }

  const session = {
    get link() { return link; },
    get status() { return status; },
    get role() { return role; },
    get mode() { return mode; },
    get focus() { return focus; },
    roles: ESP_PANEL_ROLES,
    wsUrl: ESP_PANEL_WS_URL,
    setRole(r) { if (!ESP_PANEL_ROLES.some((x) => x.id === r)) return; role = r; writeRole(storage, r); applyRole(); },
    connectBluetooth: () => link.connectBluetooth(),
    connectWifi: () => link.connectWebSocket(ESP_PANEL_WS_URL),
    disconnect: () => link.disconnect(),
    overridesChanged: () => { link.refresh?.(); link.update(); }, // refresh: a new label / kind changes no id, so the client sees no new shape
    sectionPanels: topPanels,
    titleOf,
    storage,
    doc,
    win,
    renderSettings: () => settings?.redraw(),
    stop() {
      if (mode === 'preview') stopPreview(); else if (mode === 'palette') stopPalette();
      ctx?.release();
      ctx = null;
      mode = null;
      for (const off of offs) off();
      link.destroy();
      settings?.remove();
    },
  };
  settings = container ? renderEspPanelSettings(container, session) : null;
  applyRole();
  Promise.resolve(link.autoConnect?.()).catch((e) => console.warn('[esp-panel] autoConnect', e));
  return session;
}
