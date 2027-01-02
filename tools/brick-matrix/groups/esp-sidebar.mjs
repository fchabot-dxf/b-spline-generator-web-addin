// Brick matrix group 'esp-sidebar': the ESP panel's "Hide the whole sidebar while the board is linked" (main/esp-panel-hide.js
// ESP_HIDE_IN_APP 'sidebar') in the real app, at every size, with NO board: the page's WebSocket is a fake that answers the
// app's hello like the device (as tests/esp-panel*.test.js do), so nothing ever goes to esp32-lab.local.
// Per size (desktop, phone, phone landscape x2, the Fusion palette 1000x731 with body.fusion-mode), on a fresh seeded page (storage cleared, Math.random seeded: the same board
// every run, so (a) can be pixel-compared with another tree's run of this group):
//   (a) ESP off (baseline)                 (b) ESP on, nothing stored, not linked: the sidebar shown
//   (b2) linked, Palette, NOTHING stored: the sidebar gone by default (Fred 2026-12-20: "by default I want the sidebar to be
//       hidden when I connect the board"), the view fills the grid, the whole board in the camera
//   (c) linked, Palette, switch off (an explicit untick): shown  (d) linked, Palette, switch on (ticked in Settings): the sidebar gone, the view
//       takes the whole main grid, the 3D renderer resized to it, the whole board in the camera (its 8 corners inside the
//       view, the angle kept: core/preview fitToBoard), Settings (header) on screen and hit-testable
//   (e) (d) with the 2D editor open: still hidden, the editor up      (f) linked, Canvas role, editor open: the sidebar back
//   (g) Disconnect: the sidebar, the view and the board's framing back where (a) had them
//   Settings: the ESP block open (every list), nothing past the panel sideways, phone touch targets >= 28 px, labels wrap
//   (never clipped), the modal on screen and its last section reachable by scrolling.
// A screenshot per size x state in the report dir (espsb_<size>_<state>.png). ESP_SIDEBAR_STATES=a runs (a) only (a run
// with --root on another tree, for the pixel diff).
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
export const ESP_SIDEBAR = {
  sizes: [
    { name: 'desktop 1280x800', tag: 'desktop', width: 1280, height: 800, mobile: false },
    { name: 'phone 390x844', tag: 'phone', width: 390, height: 844, mobile: true },
    { name: 'landscape 844x390', tag: 'land844', width: 844, height: 390, mobile: true },
    { name: 'landscape 952x360', tag: 'land952', width: 952, height: 360, mobile: true },
    // the Fusion add-in palette: body.fusion-mode set on the page as main.js onFusionDetected does
    { name: 'fusion palette 1000x731', tag: 'fusion', width: 1000, height: 731, mobile: false, fusion: true },
  ],
  minTouchPx: 28,
  tolPx: 1,
  introducedBy: 'esp-hide-sidebar',
};
export const rows = [];

let js, jsJSON, sleep, checkRow, send, shot, waitApp, click;
export function bind(ctx) { ({ js, jsJSON, sleep, checkRow, send, shot, waitApp, click } = ctx); }
export async function run() { await runEspSidebar(); }

const SEED_AND_FAKE_BOARD = `try { localStorage.clear(); } catch (e) {}
  (() => { let a = 0x2f6b9d1; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  (() => { const B = window.__espFakeBoard = { sent: [], socket: null };
    class FakeWS { constructor(url) { this.url = url; B.socket = this; setTimeout(() => this.onopen && this.onopen(), 0); }
      send(d) { if (typeof d !== 'string') return; for (const line of d.split('\\n')) { if (!line) continue; const m = JSON.parse(line); B.sent.push(m.t);
        if (m.t === 'hello') setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, max: 65536 }) }), 0);
        if (m.t === 'ping') setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ t: 'pong', n: m.n }) }), 0); } } // the device answers the client's keep-alive (6 s silence = link lost)
      close() { setTimeout(() => this.onclose && this.onclose(), 0); } }
    window.WebSocket = FakeWS;
    const realFetch = window.fetch; // the header connect button's "is the board on?" look (hideWhenAway): answered here, never the network
    window.fetch = (input, init) => (/esp32-lab[.]local/.test(String(input && input.url || input)) ? Promise.resolve(new Response('', { status: 200 })) : realFetch(input, init)); })();`;
const BUILT = `import('./core/engine/rebuild.js').then((m) => (typeof m.whenRebuildIdle !== 'function' ? true
  : Promise.race([m.whenRebuildIdle().then(() => true), new Promise((r) => setTimeout(() => r(false), 0))]))
  .then((idle) => idle && (document.getElementById('loading-stage')?.hidden ?? true)))`;
const SESSION = `(await import('./main/esp-panel.js')).espPanelSession()`;
/** In the page: the board's 8 corners (W x H x its body's height span) through the 3D camera: the reach in NDC (<= 1 =
 *  the whole board on screen). */
const BOARD_IN_VIEW = `const boardInView = () => { const p = window.__preview, T = window.THREE; if (!p || !T || !p._lastW) return null;
    const [z0, z1] = p._lastZRange || [0, 0]; let m = 0; p._camera.updateMatrixWorld();
    for (const x of [-p._lastW / 2, p._lastW / 2]) for (const y of [-p._lastH / 2, p._lastH / 2]) for (const z of [z0, z1]) {
      const v = new T.Vector3(x, y, z).project(p._camera); m = Math.max(m, Math.abs(v.x), Math.abs(v.y)); }
    return Math.round(m * 1000) / 1000; };`;
/** In the page: the layout now. */
const MEASURE = `(async () => JSON.stringify(await (async () => { ${BOARD_IN_VIEW} const g = document.querySelector('.cad-main-content'), sb = g.querySelector(':scope > .cad-sidebar'), v = g.querySelector(':scope > .cad-viewport');
  const R = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const cv = document.getElementById('previewCanvas'); const b = document.getElementById('settings-btn'); const br = b.getBoundingClientRect();
  const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2); const s = ${SESSION};
  const modal = document.getElementById('svgEditorModal');
  return { attr: g.getAttribute('data-esp-hidden-in-app'), sbShown: getComputedStyle(sb).display !== 'none', sb: R(sb), view: R(v), grid: R(g),
    canvas: { bw: cv.width, bh: cv.height, cw: cv.clientWidth, ch: cv.clientHeight }, dpr: devicePixelRatio,
    settings: { on: br.width > 0 && br.top >= 0 && br.right <= innerWidth + 0.5, hit: !!hit && (hit === b || b.contains(hit)) },
    editor: getComputedStyle(modal).display !== 'none', esp: s ? { state: s.status.state, mode: s.mode, menu: s.menu.level } : null, board: boardInView(),
    pageW: document.documentElement.scrollWidth, innerW: innerWidth }; })()))()`;
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const sameRect = (a, b, tol) => near(a.x, b.x, tol) && near(a.y, b.y, tol) && near(a.w, b.w, tol) && near(a.h, b.h, tol);
const rect = (r) => `${r.w}x${r.h}@${r.x},${r.y}`;

async function settle(ms = 600) {
  await sleep(ms);
  for (let i = 0; i < 60 && !(await js(BUILT)); i++) await sleep(500);
  await sleep(400);
}
/** The 3D camera has arrived: its board reach unchanged over 5 reads 200 ms apart (15 s at most; the caller's row then judges
 *  what it reads). A fixed 1500 ms read a phone view mid-move on a busy PC (the Ally, 2027-01-02: reach 1.131, settled 0.95). */
const REACH = `(() => { ${BOARD_IN_VIEW} return boardInView(); })()`;
async function cameraStill() {
  let last = null, same = 0;
  for (let i = 0; i < 75 && same < 4; i++) { const r = await js(REACH); same = r != null && r === last ? same + 1 : 0; last = r; await sleep(200); }
}
async function sizeTo(sz) {
  await send('Emulation.setDeviceMetricsOverride', { width: sz.width, height: sz.height, deviceScaleFactor: 1, mobile: sz.mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: sz.mobile, maxTouchPoints: sz.mobile ? 5 : 1 });
  await send('Emulation.setEmulatedMedia', { features: sz.mobile ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] : [] });
}
const setEditor = async (open) => {
  if (open) await click('viewMode_2d', 2500);
  else if (await js(`!!document.getElementById('viewMode_3d_editor')?.offsetParent`)) await click('viewMode_3d_editor', 2000);
  else await click('editorApply', 2000);
  await settle(300);
};
const sidebarSwitch = (on) => js(`(async () => { const t = document.querySelector('[data-esp-hide="sidebar"]'); if (!t) return 'MISSING';
  if (t.checked !== ${on}) { t.checked = ${on}; t.dispatchEvent(new Event('change')); } await new Promise((r) => setTimeout(r, 300)); return 'ok'; })()`);

/** In the page: Settings open, the ESP block's every list open, measured. */
const SETTINGS_PROBE = (phone, minPx) => `(async () => JSON.stringify(await (async () => { const W = (ms) => new Promise((r) => setTimeout(r, ms));
  document.getElementById('settings-btn').click(); await W(300); document.getElementById('settingsTab_devices').click(); await W(150);
  const box = document.getElementById('espPanelSettings');
  const openAll = async () => { for (let pass = 0; pass < 3; pass++) { for (const d of box.querySelectorAll('details')) if (!d.open) { d.open = true; d.dispatchEvent(new Event('toggle')); } await W(150); } };
  await openAll();
  const panel = document.getElementById('settings-panel'), body = panel.querySelector('.cad-modal-body'), pr = panel.getBoundingClientRect();
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const name = (e) => e.id || e.dataset.espControl || e.dataset.espHide || e.dataset.espRule || e.dataset.espPin || (e.textContent || '').trim().slice(0, 24) || e.tagName;
  const all = [...box.querySelectorAll('*')].filter(shown);
  const wide = all.filter((e) => { const r = e.getBoundingClientRect(); return r.right > pr.right + 0.5 || r.left < pr.left - 0.5; }).map(name);
  // a tap target: a button / select / text field / summary, and a tick's row (its label)
  const targets = [...box.querySelectorAll('button, select, input:not([type=checkbox]), summary')].filter(shown)
    .concat([...box.querySelectorAll('input[type=checkbox]')].filter(shown).map((c) => c.closest('label') || c));
  const small = ${phone} ? targets.filter((e) => e.getBoundingClientRect().height < ${minPx} - 0.5).map((e) => name(e) + ' ' + Math.round(e.getBoundingClientRect().height)) : [];
  const clipped = all.filter((e) => e.children.length === 0 && (e.textContent || '').trim() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').map(name);
  body.scrollTop = body.scrollHeight; await W(100);
  const pane = body.querySelector('.settings-pane:not([hidden])'), last = [...pane.children].filter(shown).at(-1), lr = last.getBoundingClientRect(), br = body.getBoundingClientRect();
  return { panel: { x: Math.round(pr.left), y: Math.round(pr.top), w: Math.round(pr.width), h: Math.round(pr.height) }, innerW: innerWidth, innerH: innerHeight,
    onScreen: pr.left >= -0.5 && pr.right <= innerWidth + 0.5 && pr.top >= -0.5 && pr.bottom <= innerHeight + 0.5,
    lastReach: lr.bottom <= br.bottom + 1 && lr.top >= br.top - 1, lastName: name(last), scroll: Math.round(body.scrollHeight), wide: [...new Set(wide)].slice(0, 12),
    small: [...new Set(small)].slice(0, 12), clipped: [...new Set(clipped)].slice(0, 12), details: box.querySelectorAll('details').length }; })()))()`;

async function runEspSidebar() {
  const E = ESP_SIDEBAR;
  const onlyA = process.env.ESP_SIDEBAR_STATES === 'a';
  const { result: { identifier } } = await send('Page.addScriptToEvaluateOnNewDocument', { source: SEED_AND_FAKE_BOARD });
  try {
    for (const sz of E.sizes) {
      const row = (state, ok, detail) => checkRow('esp-sidebar', `ESP sidebar ${sz.name}: ${state}`, ok, detail);
      await sizeTo(sz);
      await send('Page.reload', {});
      const boot = await waitApp();
      if (sz.fusion) await js(`import('./core/header-faces.js').then((m) => { document.body.classList.add('fusion-mode'); // as main.js onFusionDetected:
        const dl = document.getElementById('btnDownloadAddin'); if (dl) dl.style.display = 'none';            // the add-in download gone,
        const hb = document.getElementById('btnDownload'); if (hb) m.applyHeaderFace(hb, 'fusion'); return 1; })`); // Download's Fusion face
      await settle(1500);
      await cameraStill();
      const a = await jsJSON(MEASURE);
      await shot(`espsb_${sz.tag}_a_esp_off`);
      row('(a) ESP off: the sidebar and the view as the app lays them', boot.booted && !a.attr && a.sbShown && !a.esp && a.pageW <= a.innerW,
        `booted ${boot.booted}${boot.booted ? "" : " (" + boot.why + ")"}${boot.reloaded ? " after one " + boot.reloaded : ""}; sidebar ${rect(a.sb)}, view ${rect(a.view)}, page ${a.pageW}/${a.innerW}`);
      if (onlyA) continue;
      if (!(await js(`import('./main/esp-panel-hide.js').then((m) => !!m.ESP_HIDE_IN_APP?.some((r) => r.page === 'sidebar'))`))) {
        checkRow('esp-sidebar', `ESP sidebar ${sz.name}: (b..g) the whole-sidebar switch`, false, '', E.introducedBy); continue;
      }
      // (b) ESP on (the Settings switch), Palette, nothing stored (the sidebar switch at its default: on), never linked
      await js(`(async () => { const cb = document.getElementById('espPanelEnabled'); cb.checked = true; cb.dispatchEvent(new Event('change'));
        for (let i = 0; i < 50 && !${SESSION}; i++) await new Promise((r) => setTimeout(r, 100)); ${SESSION}.setRole('palette'); return 1; })()`);
      await settle(400);
      const b = await jsJSON(MEASURE);
      await shot(`espsb_${sz.tag}_b_on_unlinked`);
      row('(b) ESP on, not linked (nothing stored: the switch at its default, on): the sidebar shown, nothing moved', !!b.esp && b.esp.state !== 'linked' && b.esp.mode === 'palette' && !b.attr && b.sbShown && sameRect(b.view, a.view, E.tolPx),
        `esp ${JSON.stringify(b.esp)}; attr ${b.attr}; view ${rect(b.view)} vs ${rect(a.view)}`);
      // (b2) linked with NOTHING stored: hidden by default (Fred 2026-12-20), the 3D view re-framed in its new box
      await js(`(async () => { ${SESSION}.connectWifi(); for (let i = 0; i < 50 && ${SESSION}.status.state !== 'linked'; i++) await new Promise((r) => setTimeout(r, 100)); return 1; })()`);
      await settle(600);
      await sleep(500); await cameraStill(); // the camera's damped move to its new distance
      const b2 = await jsJSON(MEASURE);
      const stored2 = await js(`(async () => JSON.stringify((await import('./main/esp-panel-items.js')).loadOverrides().hideInApp))()`);
      await shot(`espsb_${sz.tag}_b2_linked_default_hidden`);
      const fills2 = sameRect(b2.view, b2.grid, E.tolPx);
      const renderer2 = near(b2.canvas.bw, Math.round(b2.canvas.cw * b2.dpr), 2) && near(b2.canvas.bh, Math.round(b2.canvas.ch * b2.dpr), 2) && near(b2.canvas.cw, b2.view.w, 2);
      row('(b2) linked, Palette, NOTHING stored: the sidebar hidden by default, the view fills the grid, the renderer resized, the whole board in view',
        b2.esp?.state === 'linked' && b2.attr === 'sidebar' && !b2.sbShown && fills2 && renderer2 && b2.board != null && b2.board <= 1 && b2.settings.on && b2.settings.hit && stored2 === '{}' && b2.pageW <= b2.innerW,
        `attr ${b2.attr}; stored hideInApp ${stored2}; view ${rect(b2.view)} grid ${rect(b2.grid)} (was ${rect(a.view)}); canvas buffer ${b2.canvas.bw}x${b2.canvas.bh} box ${b2.canvas.cw}x${b2.canvas.ch}; board reach ${b2.board} (a: ${a.board}); settings on ${b2.settings.on} hit ${b2.settings.hit}`);
      // (c) linked, the sidebar switch off (an explicit Settings untick: stored false, respected)
      await sidebarSwitch(false);
      await settle(600);
      const c = await jsJSON(MEASURE);
      await shot(`espsb_${sz.tag}_c_linked_shown`);
      row('(c) linked, Palette, switch off (explicit untick): the sidebar back, nothing moved', c.esp?.state === 'linked' && !c.attr && c.sbShown && sameRect(c.view, a.view, E.tolPx),
        `esp ${JSON.stringify(c.esp)}; attr ${c.attr}; view ${rect(c.view)}`);
      // (d) the switch on (ticked in Settings): the whole sidebar gone, the view takes the grid
      const t = await sidebarSwitch(true);
      await settle(600);
      await sleep(500); await cameraStill(); // the camera's damped move to its new distance
      const d = await jsJSON(MEASURE);
      await shot(`espsb_${sz.tag}_d_linked_hidden`);
      const fills = sameRect(d.view, d.grid, E.tolPx), wider = d.view.w * d.view.h > a.view.w * a.view.h;
      const renderer = near(d.canvas.bw, Math.round(d.canvas.cw * d.dpr), 2) && near(d.canvas.bh, Math.round(d.canvas.ch * d.dpr), 2) && near(d.canvas.cw, d.view.w, 2);
      row('(d) linked, Palette, switch on: the sidebar gone, the view fills the main grid, the renderer resized, the whole board in view, Settings on screen', t === 'ok' && d.attr === 'sidebar' && !d.sbShown && fills && wider && renderer && d.board != null && d.board <= 1 && d.settings.on && d.settings.hit && d.esp?.menu === 'root' && d.pageW <= d.innerW,
        `tick ${t}; attr ${d.attr}; view ${rect(d.view)} grid ${rect(d.grid)} (was ${rect(a.view)}); canvas buffer ${d.canvas.bw}x${d.canvas.bh} box ${d.canvas.cw}x${d.canvas.ch}; board reach ${d.board} (a: ${a.board}); settings on ${d.settings.on} hit ${d.settings.hit}; board menu at ${d.esp?.menu} (the home: no pins)`);
      // (e) the 2D editor open over it
      await setEditor(true);
      const e = await jsJSON(MEASURE);
      await shot(`espsb_${sz.tag}_e_hidden_editor`);
      row('(e) as (d) with the 2D editor open: still hidden, the editor up', e.editor && e.attr === 'sidebar' && e.esp?.state === 'linked' && e.pageW <= e.innerW,
        `editor ${e.editor}; attr ${e.attr}; page ${e.pageW}/${e.innerW}`);
      // (f) the Canvas role, the editor open: no sidebar on the board, so it is back in the app
      await js(`(async () => { ${SESSION}.setRole('canvas'); return 1; })()`);
      await settle(400);
      const f = await jsJSON(MEASURE);
      await shot(`espsb_${sz.tag}_f_canvas_editor`);
      row('(f) linked, Canvas role, editor open: the sidebar back in the app', f.editor && f.esp?.mode === 'canvas' && !f.attr && f.sbShown,
        `editor ${f.editor}; mode ${f.esp?.mode}; attr ${f.attr}`);
      await setEditor(false);
      // (g) Palette again (hidden), then Disconnect: restored exactly
      await js(`(async () => { ${SESSION}.setRole('palette'); return 1; })()`);
      await settle(400);
      const g0 = await jsJSON(MEASURE);
      await js(`(async () => { document.querySelector('#espPanelConnect .esp-connect-button').click(); return 1; })()`); // the client's connect control: Disconnect while linked
      await settle(600); await sleep(500); await cameraStill();
      const g = await jsJSON(MEASURE);
      await shot(`espsb_${sz.tag}_g_restored`);
      row('(g) Disconnect: the sidebar and the view back where (a) had them', g0.attr === 'sidebar' && g.esp?.state !== 'linked' && !g.attr && g.sbShown && sameRect(g.view, a.view, E.tolPx) && sameRect(g.sb, a.sb, E.tolPx)
        && near(g.canvas.cw, a.canvas.cw, 2) && g.board != null && g.board <= 1 && (Math.abs(g.board - a.board) <= 0.02 || a.board > 1), // (a)'s stock fit cut the board off (reach > 1): the refit's whole board is the better frame
        `before Disconnect attr ${g0.attr}; after: attr ${g.attr}; sidebar ${rect(g.sb)} vs ${rect(a.sb)}; view ${rect(g.view)} vs ${rect(a.view)}; canvas box ${g.canvas.cw} vs ${a.canvas.cw}; board reach ${g.board} vs (a) ${a.board}`);
      // Settings: the ESP block, every list open
      const st = await jsJSON(SETTINGS_PROBE(sz.mobile, E.minTouchPx));
      await js(`(() => { const b = document.querySelector('#settings-panel .cad-modal-body'); b.scrollTop = 0; const s = document.getElementById('espPanelSection'); b.scrollTop = s.getBoundingClientRect().top - b.getBoundingClientRect().top; return 1; })()`);
      await sleep(200); await shot(`espsb_${sz.tag}_settings_top`);
      await js(`(() => { const b = document.querySelector('#settings-panel .cad-modal-body'); const h = document.getElementById('espPanelHide'); b.scrollTop += h.getBoundingClientRect().top - b.getBoundingClientRect().top; return 1; })()`);
      await sleep(200); await shot(`espsb_${sz.tag}_settings_hide`);
      row('Settings, the ESP block open: on screen, nothing past the panel sideways, touch targets, labels wrap, the end reachable',
        st.onScreen && !st.wide.length && !st.small.length && !st.clipped.length && st.lastReach,
        `panel ${rect(st.panel)} in ${st.innerW}x${st.innerH} (on screen ${st.onScreen}); ${st.details} lists; past the side: ${st.wide.join(', ') || 'none'}; under ${E.minTouchPx} px: ${st.small.join(', ') || 'none'}; clipped: ${st.clipped.join(', ') || 'none'}; last (${st.lastName}) reachable ${st.lastReach}`);
      await js(`(async () => { document.getElementById('close-settings-btn')?.click(); const cb = document.getElementById('espPanelEnabled'); cb.checked = false; cb.dispatchEvent(new Event('change')); return 1; })()`);
    }
  } finally {
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await js(`(() => { try { localStorage.clear(); } catch (e) {} return 1; })()`);
    await send('Page.reload', {}); await waitApp();
  }
}
