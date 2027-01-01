// Brick matrix group 'easy-mode': EASY MODE (Fred 2026-12-26, main/easy-mode.js + main/easy-view.js) in the real app on a phone.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
// The matrix itself runs in Full (run.mjs boots every page with window.__uiTierDefault = 'full': the other groups drive
// full-tier controls by id). This group, at 390 x 844 with touch:
//   1. Easy (a real tap on the header's Easy): the generated tabs + chips show, every one a >= minPx target; the Texture tab and
//      its Terrain Texture chip (real taps) open the sheet; an easy-tier control shows, a full-tier one is hidden;
//   2. a value changed in the sheet (Texture Strength, typed) reaches P and the 3D rebuilds;
//   3. Full (a real tap): the same control, now in the full sidebar, shows the same value; the board is unchanged by the
//      switch (P's hash before == after); the tab chrome stays (one shared UI, Fred 2026-12-31).
//   0. desktop first (the matrix's own 1400 x 900; Fred 2026-12-26 "right side is good, editor and main and easy and full"):
//      the sidebar's box ends at the window's right edge in Full and in Easy (switching never moves the panel), its handle
//      on its left edge in Full, and the view cube sits on the far (left) side of the 2D/3D toggle.
//   4. desktop, a brick card (Bricks, Frame region; a board with no bricks gets them, as the brick groups do): its pickers
//      start CLOSED as in Full (owner 2026-12-26, "all picker choices show by default"): no grid open when the sheet shows;
//      a real tap on the Frame preset chip opens its grid in several columns inside the window; Escape closes it.
//   5. (owner 2026-12-26, "Sculpt never gets deactivated") Easy, Shape tab, Sculpt Top chip: the Draw tool (a real tap) turns
//      Sculpt on; closing the sheet (its X) turns it off (P.activeSculptLayer null); a one-finger touch drag on the 3D view
//      then ORBITS (the camera turns) and sculpts nothing (the board's hash is unchanged).
// Then the board and the viewport go back as found.
export const EASY_PICKER_ROW = { region: 'frame', chip: 'brickFramePresetTrigger', minCols: 3 };
export const EASY_MODE_ROW = {
  viewport: { width: 390, height: 844 }, restore: { width: 1400, height: 900 }, minPx: 28,
  easy: 'uiTierEasy', full: 'uiTierFull', tab: 'easyTab_surface', chip: 'easyChip_panel-filter',
  control: 'textureStrength', value: 2.5, hiddenControl: 'detailDensity',
  introducedBy: 'easy-mode',
  sculpt: { tab: 'easyTab_shape', chip: 'easyChip_panel-sculpt-top', tool: 'btnToolTopDraw', close: 'easySheetClose', minOrbitDeg: 3, introducedBy: 'easy-mode' },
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

const PICKERS = (chip) => `JSON.stringify((()=>{ const open=[...document.querySelectorAll('.cad-sidebar .icon-select-grid')].filter((g)=>g.style.display!=='none' && g.getClientRects().length);
  const c=document.getElementById(${JSON.stringify(chip)}), w=c && c.closest('.icon-select'), g=w && w.querySelector('.icon-select-grid');
  const r=g && g.style.display!=='none' && g.getClientRects().length ? g.getBoundingClientRect() : null, cr=c && c.getClientRects().length ? c.getBoundingClientRect() : null;
  return { open: open.map((x)=>x.parentElement.id || x.parentElement.dataset.for || x.id || 'grid'), chip: !!cr, chipH: cr && Math.round(cr.height),
    grid: r && { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), cols: getComputedStyle(g).gridTemplateColumns.split(' ').length, n: g.children.length },
    W: innerWidth, H: innerHeight }; })())`;

async function runPickersClosed(T) {
  const S = EASY_PICKER_ROW;
  const name = 'Easy (desktop): a brick card\'s pickers start CLOSED (no grid open, the chip shows); a tap on the Frame preset chip opens a multi-column grid inside the window; Escape closes it';
  const tE = await realTap(T.easy); await sleep(800);
  const pick = await js(`import('./main/sidebar-tabs.js').then((m) => m.revealSidebarSection('panel-layers')).then(() => import('./main/layer-stack.js')).then(async (s) => {
    if (!s.stackItems().some((i) => i.type === 'brick')) await s.addStackFeature('brick');
    const l = (window.svgEditor?._layers || []).find((x) => x && x.brickKind === ${JSON.stringify(S.region)});
    if (!l) return 'no ${S.region} layer';
    await s.selectSidebarRow('bricks', l.id); return 'ok'; }).then(async (r) => { (await import('./main/easy-view.js')).openEasySection('panel-layers'); return r; })`);
  await sleep(1500);
  const shut = pick === 'ok' ? await jsJSON(PICKERS(S.chip)) : { error: pick };
  await js(`(()=>{ document.getElementById(${JSON.stringify(S.chip)})?.scrollIntoView({ block: 'center' }); return 1; })()`); await sleep(400);
  const tC = pick === 'ok' ? await realTap(S.chip) : 'skipped'; await sleep(700);
  const opened = await jsJSON(PICKERS(S.chip));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(500);
  const after = await jsJSON(PICKERS(S.chip));
  const tF = await realTap(T.full); await sleep(800);
  const g = opened.grid;
  const ok = tE === 'ok' && tF === 'ok' && tC === 'ok' && !shut.error && shut.open.length === 0 && shut.chip === true
    && g && g.cols >= S.minCols && g.left >= 0 && g.top >= 0 && g.right <= opened.W && g.bottom <= opened.H && after.grid === null;
  checkRow('easy-mode', name, ok, shut.error ? `${shut.error} (taps ${tE}/${tF})` : `taps ${tE}/${tC}/${tF}; at first: open grids ${JSON.stringify(shut.open)}, chip shown ${shut.chip} (${shut.chipH} px); after the tap: ${JSON.stringify(g)} in ${opened.W}x${opened.H}; after Escape: ${after.grid ? 'STILL OPEN' : 'closed'}`);
}

// the top bar's buttons vs a category tab (computed): in Easy they carry the tab's border + radius, in Full they keep their own
const BAR = `JSON.stringify((()=>{ const cs=(e)=>{ if(!e||!e.getClientRects().length) return null; const c=getComputedStyle(e); return { border: c.borderTopWidth+' '+c.borderTopStyle+' '+c.borderTopColor, radius: c.borderTopLeftRadius, h: Math.round(e.getBoundingClientRect().height) }; };
  const nav=document.querySelector('header.cad-navbar'), r=nav.getBoundingClientRect(); const btns=[...nav.querySelectorAll('button')].filter((b)=>b.getClientRects().length);
  const rows=new Set(btns.filter((b)=>{const x=b.getBoundingClientRect(); return x.top<r.top-0.5||x.bottom>r.bottom+0.5;}).map((b)=>b.id)); const out=btns.filter((b)=>{const x=b.getBoundingClientRect(); return x.right>window.innerWidth+0.5||x.left<-0.5;}).map((b)=>b.id);
  return { tab: cs(document.querySelector('#easyTabs .easy-tab')), undo: cs(document.getElementById('btnGlobalUndo')), settings: cs(document.getElementById('settings-btn')), primary: cs(document.getElementById('btnDownload')),
    navH: Math.round(r.height), tops: rows.size, out, small: btns.filter((b)=>{const x=b.getBoundingClientRect(); return x.width<28||x.height<28;}).map((b)=>b.id), scrollW: document.documentElement.scrollWidth, W: window.innerWidth }; })())`;

async function runEasyMode() {
  const T = EASY_MODE_ROW;
  const names = [
    'Easy at 390 px: the generated tabs and chips are >= 28 px targets; the Texture chip opens its sheet (easy row shown, full row hidden)',
    'Easy top bar: its buttons wear the category tab\'s card (same border + radius), >= 28 px, one row, nothing off screen; Full\'s bar is as it was',
    'Easy: a value typed in the sheet (Texture Strength 2.5) reaches the board and the 3D',
    'Full: the same control shows the same value; the switch changed nothing on the board',
    'Easy: Sculpt Top on, then the sheet closed -> Sculpt is off and a one-finger drag orbits the 3D view without sculpting',
  ];
  if (!(await exists(T.easy))) { for (const n of names) checkRow('easy-mode', n, false, '', T.introducedBy); return; }
  if (await editorOpen()) await apply();
  await runDesktopSide(T);
  await send('Emulation.setDeviceMetricsOverride', { width: T.viewport.width, height: T.viewport.height, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(800);
  const before = await jsJSON(READ(T.control, T.hiddenControl));
  const barFull = await jsJSON(BAR);
  try {
    const tE = await realTap(T.easy); await sleep(700);
    const tT = await realTap(T.tab); await sleep(500);
    const tC = await realTap(T.chip); await sleep(700);
    const easy = await jsJSON(READ(T.control, T.hiddenControl));
    const small = easy.targets.filter((t) => t.w < T.minPx || t.h < T.minPx);
    const ok1 = tE === 'ok' && tT === 'ok' && tC === 'ok' && easy.tier === 'easy' && easy.viewShown === true && /panel-filter/.test(easy.open || '')
      && easy.shown === true && easy.hiddenShown === false && small.length === 0 && easy.targets.length >= 8 && easy.hash === before.hash;
    checkRow('easy-mode', names[0], ok1, `taps ${tE}/${tT}/${tC}; tier ${easy.tier}, open ${easy.open}, ${T.control} shown ${easy.shown}, ${T.hiddenControl} shown ${easy.hiddenShown}, small targets ${JSON.stringify(small)}, board ${easy.hash === before.hash ? 'unchanged' : 'CHANGED'}`);

    const barEasy = await jsJSON(BAR);
    const same = (a, t) => a && t && a.border === t.border && a.radius === t.radius;
    const okBar = same(barEasy.undo, barEasy.tab) && same(barEasy.settings, barEasy.tab) && same(barEasy.primary, { border: barEasy.primary && barEasy.primary.border, radius: barEasy.tab.radius })
      && barEasy.small.length === 0 && barEasy.tops === 0 && barEasy.out.length === 0 && barEasy.scrollW <= barEasy.W
      && !same(barFull.undo, barFull.tab || barEasy.tab) && barFull.undo.radius !== barEasy.tab.radius;
    checkRow('easy-mode', names[1], okBar, `Easy: tab ${JSON.stringify(barEasy.tab)} undo ${JSON.stringify(barEasy.undo)} settings ${JSON.stringify(barEasy.settings)} primary ${JSON.stringify(barEasy.primary)}; buttons outside the bar ${barEasy.tops}, off-screen ${JSON.stringify(barEasy.out)}, small ${JSON.stringify(barEasy.small)}, scrollW ${barEasy.scrollW}/${barEasy.W}; Full undo ${JSON.stringify(barFull.undo)}`);

    const z0 = await heightsSettled(null, 30000, 20000);
    await setValue(T.control, T.value, 'input'); await setValue(T.control, T.value, 'change');
    const z1 = await heightsSettled(z0, 30000, 20000);
    const typed = await jsJSON(READ(T.control, T.hiddenControl));
    const ok2 = typed.value === T.value && typed.tier === 'easy' && z1 !== z0;
    checkRow('easy-mode', names[2], ok2, `P.${T.control} ${typed.value}, 3D ${z1 !== z0 ? 'rebuilt' : 'UNCHANGED'}`);

    const tF = await realTap(T.full); await sleep(800);
    // the control's branch + panel open in the full sidebar (the app's own reveal), then read it
    await js(`(async()=>{ const m = await import('./main/sidebar-tabs.js'); m.revealSidebarSection('panel-filter'); await new Promise(r=>setTimeout(r,400)); document.getElementById(${JSON.stringify(T.control)})?.scrollIntoView({ block: 'center' }); return 1; })()`);
    await sleep(500);
    const full = await jsJSON(READ(T.control, T.hiddenControl));
    const ok3 = tF === 'ok' && full.tier === 'full' && full.viewShown === true && full.shown === true && Number(full.box) === T.value
      && full.value === T.value && full.hash === typed.hash;
    await sculptRow(names[4]);
    checkRow('easy-mode', names[3], ok3, `tap ${tF}; tier ${full.tier}, box ${full.box}, P ${full.value}, shown ${full.shown}, tab chrome shown ${full.viewShown}, board ${full.hash === typed.hash ? 'unchanged by the switch' : 'CHANGED'}`);
  } finally {
    await setValue(T.control, before.value, 'input'); await setValue(T.control, before.value, 'change');
    await js(`(async()=>{ const m = await import('./main/easy-mode.js'); m.setUiTier('full'); return 1; })()`);
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
    await send('Emulation.setDeviceMetricsOverride', { width: T.restore.width, height: T.restore.height, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
  }
  await runPickersClosed(T);
}

const SCULPT_STATE = `(async()=>{ const { P } = await import('./core/state.js'); const keys = Object.keys(P).sort(); const s = JSON.stringify(keys.map((k) => [k, P[k]])); let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  const o = window.__preview?._orbit?._targetOrb; const c = window.__preview?._canvas?.getBoundingClientRect();
  return JSON.stringify({ layer: P.activeSculptLayer ?? null, hash: h.toString(16), q: o ? [o.q.x, o.q.y, o.q.z, o.q.w] : null,
    box: c ? { x0: c.left, y0: Math.max(c.top, 0), x1: c.right, y1: Math.min(c.bottom, innerHeight) } : null }); })()`;

/** Easy -> Shape -> Sculpt Top chip -> Draw on -> the sheet's X -> Sculpt off; a touch drag orbits. (Touch: one finger, no awaited touchStart.) */
async function sculptRow(name) {
  const S = EASY_MODE_ROW.sculpt;
  const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) });
  if (!(await exists(S.close)) && !(await exists(S.tab))) { checkRow('easy-mode', name, false, '', S.introducedBy); return; }
  await realTap(EASY_MODE_ROW.easy); await sleep(600);
  const tT = await realTap(S.tab); await sleep(400);
  const tC = await realTap(S.chip); await sleep(500);
  await js(`document.getElementById(${JSON.stringify(S.tool)})?.scrollIntoView({ block: 'center' }), 1`); await sleep(300); // clear of the sticky tabs
  const tD = await realTap(S.tool); await sleep(400);
  const on = await jsJSON(SCULPT_STATE);
  const tX = await realTap(S.close); await sleep(700);
  const off = await jsJSON(SCULPT_STATE);
  let deg = 0;
  if (off.box && off.q) {
    const y = off.box.y1 - 40, x = (off.box.x0 + off.box.x1) / 2;
    touch('touchStart', [[x - 50, y]]); // not awaited: an awaited touchStart can stall the page
    for (let k = 1; k <= 10; k++) { await sleep(25); touch('touchMove', [[x - 50 + 10 * k, y - 3 * k]]); }
    await sleep(25); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(800);
  }
  const after = await jsJSON(SCULPT_STATE);
  if (off.q && after.q) deg = 2 * Math.acos(Math.min(1, Math.abs(off.q.reduce((s, v, i) => s + v * after.q[i], 0)))) * 180 / Math.PI;
  const ok = [tT, tC, tD, tX].every((t) => t === 'ok') && on.layer === 'top' && off.layer === null && after.layer === null && deg >= S.minOrbitDeg && after.hash === off.hash;
  checkRow('easy-mode', name, ok, `taps ${tT}/${tC}/${tD}/${tX}; Sculpt after Draw ${on.layer}, after the sheet closed ${off.layer}, after the drag ${after.layer}; drag orbit ${deg.toFixed(1)} deg (>= ${S.minOrbitDeg}), board ${after.hash === off.hash ? 'unchanged' : 'CHANGED'}`);
}
