// Brick matrix group 'easy-mode': EASY MODE (Fred 2026-12-26, main/easy-mode.js + main/easy-view.js) in the real app on a phone.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
// The matrix itself runs in Full (run.mjs boots every page with window.__uiTierDefault = 'full': the other groups drive
// full-tier controls by id). This group, at 390 x 844 with touch:
//   1. Easy (a real tap on the header's Easy): the generated tabs + chips show, every one a >= minPx target; the Texture tab and
//      its Terrain Texture chip (real taps) open the sheet; an easy-tier control shows, a full-tier one is hidden;
//   2. a value changed in the sheet (Texture Strength, typed) reaches P and the 3D rebuilds;
//   3. Full (a real tap): the same control, now in the full sidebar, shows the same value; the board is unchanged by the
//      switch (P's hash before == after); the Easy chrome is hidden.
//   0. desktop first (the matrix's own 1400 x 900; Fred 2026-12-26 "right side is good, editor and main and easy and full"):
//      the sidebar's box ends at the window's right edge in Full and in Easy (switching never moves the panel), its handle
//      on its left edge in Full, and the view cube sits on the far (left) side of the 2D/3D toggle.
//   4. desktop, a long brick card (Bricks, Frame region; a board with no bricks gets them, as the brick groups do): the card's
//      in-place tiles scrolled past the sheet's top stay UNDER its sticky tabs and title (elementFromPoint at the tabs'
//      centre is still a tab), and every in-place grid wraps in several columns (coordinator 2026-12-26: the frame tiles
//      painted over the tabs; the band patterns stacked in one column).
// Then the board and the viewport go back as found.
export const EASY_SCROLL_ROW = { region: 'frame', pastTabsPx: 200, minCols: 3 };
export const EASY_MODE_ROW = {
  viewport: { width: 390, height: 844 }, restore: { width: 1400, height: 900 }, minPx: 28,
  easy: 'uiTierEasy', full: 'uiTierFull', tab: 'easyTab_surface', chip: 'easyChip_panel-filter',
  control: 'textureStrength', value: 2.5, hiddenControl: 'detailDensity',
  introducedBy: 'easy-mode',
};
export const rows = [];
export const runsLast = true; // it changes the viewport

let js, jsJSON, setValue, sleep, exists, heightsSettled, editorOpen, apply, checkRow, realTap, send;
export function bind(ctx) { ({ js, jsJSON, setValue, sleep, exists, heightsSettled, editorOpen, apply, checkRow, realTap, send } = ctx); }
export async function run() { await runEasyMode(); }

const READ = (control, hidden) => `(async()=>{ const { P } = await import('./core/state.js');
  const shown = (id) => { const e=document.getElementById(id); if(!e) return null; const r=e.getBoundingClientRect(); return r.width>0 && r.height>0; };
  const keys = Object.keys(P).sort(); const s = JSON.stringify(keys.map((k) => [k, P[k]])); let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  const targets = [...document.querySelectorAll('#easyView button, #uiTierToggle button')].filter((b) => b.getClientRects().length)
    .map((b) => { const r = b.getBoundingClientRect(); return { id: b.id || b.className, w: Math.round(r.width), h: Math.round(r.height) }; });
  return JSON.stringify({ tier: document.body.dataset.uiTier, value: P[${JSON.stringify(control)}], box: document.getElementById(${JSON.stringify(control)})?.value,
    shown: shown(${JSON.stringify(control)}), hiddenShown: shown(${JSON.stringify(hidden)}), viewShown: shown('easyTabs'), hash: h.toString(16),
    open: document.querySelector('.cad-sidebar .panel[data-easy-open]')?.className || null, targets }); })()`;

const SIDE = `JSON.stringify((()=>{ const r=(s)=>{ const e=document.querySelector(s); if(!e||!e.getClientRects().length) return null; const b=e.getBoundingClientRect(); return { left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width) }; };
  return { tier: document.body.dataset.uiTier, W: window.innerWidth, main: r('.cad-main-content'), sidebar: r('.cad-main-content > .cad-sidebar'), resizer: r('.cad-main-content > .cad-resizer'),
    viewport: r('.cad-main-content > .cad-viewport'), cube: r('#previewArea .view-cube'), home: r('#previewArea .view-home'), pill: r('#previewArea .view-mode-toggle') }; })())`;

async function runDesktopSide(T) {
  const name = 'desktop: the sidebar on the RIGHT in Full and in Easy (same right edge), its handle on its left edge (a drag left widens the Easy sheet, Full keeps its width); the view cube left of the 2D/3D toggle';
  const full = await jsJSON(SIDE);
  const tE = await realTap(T.easy); await sleep(800);
  const easy = await jsJSON(SIDE);
  // Easy has the handle too (coordinator 2026-12-26): a real mouse drag LEFT widens the sheet, its own width
  let dragged = null;
  if (easy.resizer) {
    const x = (easy.resizer.left + easy.resizer.right) / 2, y = 400;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    for (let k = 1; k <= 6; k++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x - 20 * k, y, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x - 120, y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(600);
    dragged = await jsJSON(SIDE);
  }
  const tF = await realTap(T.full); await sleep(800);
  const back = await jsJSON(SIDE);
  // the Easy width this row set is not kept (the next rows and runs start from the default)
  await js(`(async()=>{ const { EASY_SHEET_LAYOUT: E } = await import('./main/sidebar-layout.js'); localStorage.removeItem(E.storageKey); document.documentElement.style.removeProperty(E.cssVar); return 1; })()`);
  const near = (a, b) => a != null && b != null && Math.abs(a - b) <= 1;
  const ok = tE === 'ok' && tF === 'ok' && full.tier === 'full' && easy.tier === 'easy' && back.tier === 'full'
    && full.sidebar && easy.sidebar && near(full.sidebar.right, full.main.right) && near(easy.sidebar.right, full.main.right)
    && full.resizer && near(full.resizer.right, full.sidebar.left) && full.viewport.right <= full.resizer.left + 1
    && easy.viewport.right <= easy.sidebar.left + 1 && back.sidebar.left === full.sidebar.left && back.sidebar.w === full.sidebar.w
    && full.cube && full.pill && full.cube.right <= full.pill.left && full.home && full.home.left < full.pill.left
    && easy.resizer && near(easy.resizer.right, easy.sidebar.left) && dragged && near(dragged.sidebar.w, easy.sidebar.w + 120) && near(dragged.sidebar.right, full.main.right);
  checkRow('easy-mode', name, ok, `taps ${tE}/${tF}; main right ${full.main && full.main.right}; Full sidebar ${JSON.stringify(full.sidebar)} handle ${JSON.stringify(full.resizer)} view ${JSON.stringify(full.viewport)}; Easy sheet ${JSON.stringify(easy.sidebar)} handle ${JSON.stringify(easy.resizer)} dragged 120 px left -> ${JSON.stringify(dragged && dragged.sidebar)} view ${JSON.stringify(easy.viewport)}; back ${JSON.stringify(back.sidebar)}; cube ${JSON.stringify(full.cube)} home ${JSON.stringify(full.home)} 2D/3D ${JSON.stringify(full.pill)}`);
}

const SCROLLED = (pastPx) => `(async()=>{ const card = document.getElementById('layerStackCard'), tabs = document.getElementById('easyTabs'), head = document.querySelector('.easy-sheet-head');
  if (!card || !tabs) return JSON.stringify({ error: 'no ' + (card ? 'tabs' : 'card') });
  const shown = (e) => e.getClientRects().length > 0;
  const grids = [...card.querySelectorAll('.icon-select-inline > .icon-select-grid')].filter(shown);
  if (!grids.length) return JSON.stringify({ error: 'no tiles in place' });
  const cols = grids.map((g) => ({ id: g.parentElement.id || g.parentElement.dataset.for || '', n: g.children.length, cols: getComputedStyle(g).gridTemplateColumns.split(' ').length }));
  const g = grids.reduce((a, b) => (b.getBoundingClientRect().height > a.getBoundingClientRect().height ? b : a));
  let sc = card.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
  if (!sc) return JSON.stringify({ error: 'no scroller' });
  const t = tabs.getBoundingClientRect(), cy = t.top + t.height / 2;
  sc.scrollTop += g.getBoundingClientRect().top - (cy - ${pastPx});
  await new Promise((r) => setTimeout(r, 300));
  const gr = g.getBoundingClientRect(), t2 = tabs.getBoundingClientRect(), x = t2.left + t2.width / 2, y = t2.top + t2.height / 2;
  const at = document.elementFromPoint(x, y), hr = head && shown(head) ? head.getBoundingClientRect() : null;
  const atHead = hr ? document.elementFromPoint(hr.left + hr.width / 2, hr.top + hr.height / 2) : null;
  const name = (e) => (e ? (e.id || String(e.className && e.className.baseVal != null ? e.className.baseVal : e.className) || e.tagName) : null);
  const out = { grid: g.parentElement.id || g.parentElement.dataset.for || '', gridTop: Math.round(gr.top), gridBottom: Math.round(gr.bottom), tabsY: Math.round(y),
    under: gr.top < y && gr.bottom > y, atTab: !!(at && at.closest('.easy-tab')), at: name(at), atHead: hr ? !!(atHead && head.contains(atHead)) : null, atHeadName: name(atHead), cols };
  sc.scrollTop = 0; return JSON.stringify(out); })()`;

async function runScrolledCard(T) {
  const S = EASY_SCROLL_ROW;
  const name = 'Easy (desktop): a long brick card scrolled -- its in-place tiles pass UNDER the sticky tabs and title (a tab at the tabs\' centre), and every in-place grid wraps in columns';
  const tE = await realTap(T.easy); await sleep(800);
  const pick = await js(`import('./main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('./main/layer-stack.js')).then(async (s) => {
    if (!s.stackItems().some((i) => i.type === 'brick')) await s.addStackFeature('brick');
    const l = (window.svgEditor?._layers || []).find((x) => x && x.brickKind === ${JSON.stringify(S.region)});
    if (!l) return 'no ${S.region} layer';
    await s.selectSidebarRow('bricks', l.id); return 'ok'; }).then(async (r) => { (await import('./main/easy-view.js')).openEasySection('panel-layers'); return r; })`);
  await sleep(1500);
  const m = pick === 'ok' ? await jsJSON(SCROLLED(S.pastTabsPx)) : { error: pick };
  const tF = await realTap(T.full); await sleep(800);
  const narrow = (m.cols || []).filter((c) => c.n >= S.minCols && c.cols < S.minCols);
  const ok = tE === 'ok' && tF === 'ok' && !m.error && m.under === true && m.atTab === true && m.atHead !== false && narrow.length === 0;
  checkRow('easy-mode', name, ok, m.error ? `${m.error} (taps ${tE}/${tF})` : `taps ${tE}/${tF}; tallest tiles ${m.grid} ${m.gridTop}..${m.gridBottom} under the tabs' centre y ${m.tabsY}: ${m.under}; there: ${m.at} (a tab: ${m.atTab}); title centre: ${m.atHeadName} (the title: ${m.atHead}); columns ${JSON.stringify(m.cols)}`);
}

async function runEasyMode() {
  const T = EASY_MODE_ROW;
  const names = [
    'Easy at 390 px: the generated tabs and chips are >= 28 px targets; the Texture chip opens its sheet (easy row shown, full row hidden)',
    'Easy: a value typed in the sheet (Texture Strength 2.5) reaches the board and the 3D',
    'Full: the same control shows the same value; the switch changed nothing on the board',
  ];
  if (!(await exists(T.easy))) { for (const n of names) checkRow('easy-mode', n, false, '', T.introducedBy); return; }
  if (await editorOpen()) await apply();
  await runDesktopSide(T);
  await send('Emulation.setDeviceMetricsOverride', { width: T.viewport.width, height: T.viewport.height, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(800);
  const before = await jsJSON(READ(T.control, T.hiddenControl));
  try {
    const tE = await realTap(T.easy); await sleep(700);
    const tT = await realTap(T.tab); await sleep(500);
    const tC = await realTap(T.chip); await sleep(700);
    const easy = await jsJSON(READ(T.control, T.hiddenControl));
    const small = easy.targets.filter((t) => t.w < T.minPx || t.h < T.minPx);
    const ok1 = tE === 'ok' && tT === 'ok' && tC === 'ok' && easy.tier === 'easy' && easy.viewShown === true && /panel-filter/.test(easy.open || '')
      && easy.shown === true && easy.hiddenShown === false && small.length === 0 && easy.targets.length >= 8 && easy.hash === before.hash;
    checkRow('easy-mode', names[0], ok1, `taps ${tE}/${tT}/${tC}; tier ${easy.tier}, open ${easy.open}, ${T.control} shown ${easy.shown}, ${T.hiddenControl} shown ${easy.hiddenShown}, small targets ${JSON.stringify(small)}, board ${easy.hash === before.hash ? 'unchanged' : 'CHANGED'}`);

    const z0 = await heightsSettled(null, 30000, 20000);
    await setValue(T.control, T.value, 'input'); await setValue(T.control, T.value, 'change');
    const z1 = await heightsSettled(z0, 30000, 20000);
    const typed = await jsJSON(READ(T.control, T.hiddenControl));
    const ok2 = typed.value === T.value && typed.tier === 'easy' && z1 !== z0;
    checkRow('easy-mode', names[1], ok2, `P.${T.control} ${typed.value}, 3D ${z1 !== z0 ? 'rebuilt' : 'UNCHANGED'}`);

    const tF = await realTap(T.full); await sleep(800);
    // the control's branch + panel open in the full sidebar (the app's own reveal), then read it
    await js(`(async()=>{ const m = await import('./main/sidebar-tabs.js'); m.revealSidebarSection('panel-filter'); await new Promise(r=>setTimeout(r,400)); document.getElementById(${JSON.stringify(T.control)})?.scrollIntoView({ block: 'center' }); return 1; })()`);
    await sleep(500);
    const full = await jsJSON(READ(T.control, T.hiddenControl));
    const ok3 = tF === 'ok' && full.tier === 'full' && full.viewShown === false && full.shown === true && Number(full.box) === T.value
      && full.value === T.value && full.hash === typed.hash;
    checkRow('easy-mode', names[2], ok3, `tap ${tF}; tier ${full.tier}, box ${full.box}, P ${full.value}, shown ${full.shown}, Easy chrome shown ${full.viewShown}, board ${full.hash === typed.hash ? 'unchanged by the switch' : 'CHANGED'}`);
  } finally {
    await setValue(T.control, before.value, 'input'); await setValue(T.control, before.value, 'change');
    await js(`(async()=>{ const m = await import('./main/easy-mode.js'); m.setUiTier('full'); return 1; })()`);
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
    await send('Emulation.setDeviceMetricsOverride', { width: T.restore.width, height: T.restore.height, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
  }
  await runScrolledCard(T);
}
