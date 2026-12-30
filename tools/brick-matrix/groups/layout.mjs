import { touchFrames } from '../touch.mjs';
// Brick matrix group 'layout': Generate fully visible at drawer PEEK height.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).
import { SIDEBAR_TABS } from '../../../bspline-frame-builder/b-spline-gen/html/main/sidebar-tabs.js';

// ---- layout (Fred, live: "Wall is missing the generate button"): in the drawer layout (phone, or a Fusion
// palette docked narrower than editor/breakpoints.js MOBILE_MAX_PX) the drawer opens at PEEK height; the
// tool's Generate must still show IN FULL there. One row per viewport x tool.
export const PEEK_LAYOUT = {
  viewports: [
    // `drawer`: the editor's layout there (editor/breakpoints.js EDITOR_MOBILE_MAX_PX, Fred 2026-11-24: the bottom drawer only
    // below 768 px -- from 768 the right column); either way Generate shows in full
    { name: 'phone 390x844', width: 390, height: 844, mobile: true, drawer: true },
    { name: 'palette 700x850', width: 700, height: 850, mobile: false, drawer: true },
    { name: 'palette 880x850', width: 880, height: 850, mobile: false, drawer: false },
  ],
  tools: ['wall', 'frame'],
  element: 'brickGenerate',
};

// ---- iPad shell (Fred 2026-11-25, live iPad Chrome, landscape AND portrait: the header + the top of the sidebar were scrolled off
// the top). `100vh` is the large viewport on iPad / phone browsers (toolbars retracted), taller than what is visible, so a
// shell sized by it overran the screen and the page itself scrolled up under the browser toolbar. Headless Chrome has no
// dynamic toolbar (100vh == innerHeight there), so the row checks what makes it safe: the shell is declared in 100dvh (never a
// bare 100vh height / min-height), is position:fixed, and the DOCUMENT never scrolls -- after a panel opens and the sidebar is
// scrolled to its bottom, scrollTop is 0, nothing overflows, and the header sits fully on screen. One row per viewport:
// landscape + portrait iPad, and the short visible heights Chrome's toolbar leaves.
export const IPAD_SHELL = {
  viewports: [
    { name: 'iPad landscape 1180x820', width: 1180, height: 820 }, { name: 'iPad landscape 1024x768', width: 1024, height: 768 },
    { name: 'iPad landscape 1180x700 (toolbar)', width: 1180, height: 700 }, { name: 'iPad portrait 820x1180', width: 820, height: 1180 },
    { name: 'iPad portrait 768x1024', width: 768, height: 1024 }, { name: 'iPad portrait 820x1080 (toolbar)', width: 820, height: 1080 },
  ],
  shell: '.cad-app-shell', header: 'header.cad-navbar',
};

// ---- the floating 2D/3D pill + the Height readout stay off the phone drawer (Fred, 390 shots: raised, the drawer's tool
// row -- Draw's Select, Brick's Wall -- sat under them). One row per editor tab x drawer state: whatever is VISIBLE
// of the two does not intersect the drawer's rect, and the pill's buttons are real >= minPx tap targets that
// elementFromPoint hits. `tabs` = the layer rows picked in the editor stack (the retired tab buttons; run.mjs LAYER_ROWS,
// picked with real input); `states` = editor-drawer.js DRAWER_SNAP_STATES.
export const TOGGLE_CLEAR = {
  viewport: { name: 'phone 390x844', width: 390, height: 844 },
  tabs: ['row:frame', 'row:draw', 'row:lattice', 'row:brick', 'row:height'],
  states: ['peek', 'half', 'full'],
  minPx: 28,
  desktop: { name: 'desktop 1366x900', width: 1366, height: 900 }, // unchanged: the pill stays, the class never lands
};

// ---- the Height patch's dashed outline keeps its on-screen width when the phone drawer is raised over the canvas and lowered
// again (measured on origin/main, 390 x 844: Height tab opened while the drawer was FULL drew the outline 1.5 in wide -- the
// 0-high canvas reads a CTM scale of 1 -- and nothing redrew it when the drawer came down). `drawerStates` run in order; the
// outline's stroke-width (editor inches) x the canvas's real px-per-inch must equal `px` CSS px at each.
export const OUTLINE_STROKE = { viewport: { name: 'phone 390x844', width: 390, height: 844 }, drawerStates: ['full', 'peek', 'half'], px: 1.5, tolPx: 0.2 };

// ---- panel fit (item 74, seat D, measured: at 1366 the Photo crop row's W/H sat off its 220 px panel, x 1368-1508): each
// declared control (its JS-wrapped stepper when it has one) lies fully inside its nearest scrolling ancestor. One row per
// viewport x section; `open` = the clicks that show the section.
// bricks audit 2 (2026-12-28): `at` = the viewports (names) a section runs at (default: every viewport without `only`; an
// `only` viewport runs just the sections naming it -- `mobile`: a touch screen, a coarse pointer); `oneLine`: each id's words
// sit on one line (a choice row's button); `noClip`: each of these ids shows all its words or an ellipsis, never a middle cut
export const PANEL_FIT = {
  viewports: [{ name: 'desktop 1366x900', width: 1366, height: 900 }, { name: 'narrow 900x900', width: 900, height: 900 },
    { name: 'desktop 1400x900', width: 1400, height: 900, only: true }, { name: 'iPad portrait 820x1180 (touch)', width: 820, height: 1180, mobile: true, only: true }],
  sections: [
    // (the 'Photo crop' section, this table's first row, left with the photo, Fred 2026-11-23)
    // (item 74e's "Applies on the next Generate" lines retired with the Lattice regions, Fred 2026-12-25: every choice rebuilds)
    // Lattice regions: the Lattice row's Boundary choices fit their row
    { name: 'Lattice Boundary choices', open: ['row:draw', 'row:lattice'], ids: ['shapeLatticeKindBoard', 'shapeLatticeKindShape', 'shapeLatticeKindFrame'] },
    // item 74j: the four segment-style choices fit their row (measured: "Kink" was clipped at 1366) -- the Contour row of a
    // Shape lattice (its Boundary set to Shape first)
    // item 8 (Fred: a segment is picked by TAPPING it): the style choices show once a segment is picked -- segment 0 picked
    // as a tap on it does (properties-shape-lattice.js noteSegmentPicked); this row checks the fit, not the tap
    { name: 'Shape segment styles', open: ['row:draw', 'row:lattice', 'shapeLatticeKindShape', 'region:Contour'], ids: ['shapeSegStyleAuto', 'shapeSegStyleStraight', 'shapeSegStyleCurve', 'shapeSegStyleKink'],
      pickSegment: 0, unfold: ['shapeLatticeSegmentsBlock'] }, // folded by default when narrow: opened by its label, as a user does
    // bricks audit 2: the Brick stroke's bar row fits the bar (measured on 92f503ab: 1013 px of row in a 599 px bar at 820, the
    // Width / pattern chip cut to "e (Stre" on a touch screen, Lift off the end). Its '⋯' has no id; the phone's bar (and a narrow
    // mouse window's) scrolls sideways by its declaration (main/editor-tool-bar.js), so no 390 / 900 row here
    // batch-1229b: Select first in the tools row narrowed the bar (Lift's box 25 px past it at 820): the Profile pair is in the '⋯'
    { name: 'Brick stroke bar', open: ['row:brick', 'brickTool_brush'], ids: ['brickSubTools_brush', 'brickBrushPresetChip', 'brickBrushStripesChip', 'brickRaisedLevel'],
      noClip: ['brickBrushPresetChip'], at: ['desktop 1366x900', 'desktop 1400x900', 'iPad portrait 820x1180 (touch)'] },
    // bricks audit 2: the main card's Wall sits choices each on one line (measured on 92f503ab at 1400: "Follow terrain" on two).
    // Last: 'sidebar:' applies the editor
    { name: 'Wall sits choices', open: ['sidebar:wall'], ids: ['brickBtnTopFlat', 'brickBtnTopSmooth', 'brickBtnTopOrganic'], oneLine: true,
      at: ['desktop 1366x900', 'desktop 1400x900'] },
  ],
};

// ---- item 74h (Fred: grey + explain): a lattice rails anchor is greyed while it would lay the same rails as the current
// one. T1, after a Generate: the Box Lattice at 1 in greys Start / End (Center current), at `liveSpacing` none; the Shape
// Lattice's span differs, so none greys there (measured, seat D). `why` = the tooltip shown on a greyed anchor.
export const ANCHOR_GREY = {
  why: 'Same rails as the current anchor at this spacing', liveSpacing: 0.75,
  panels: [
    // Lattice regions (Fred 2026-12-25): ONE panel; a Board lattice (what + Add makes) then the same lattice as a Shape one,
    // each on its Rails row
    { name: 'Lattice (Board)', open: ['row:draw', 'row:lattice', 'shapeLatticeKindBoard', 'region:Rails'], generate: 'shapeLatticeGenerate', prefix: 'shapeLattice', greyAt1: ['Start', 'End'] },
    // (the Shape lattice made by the Boundary switch on T1: Start / End greyed at 1 in too -- observed 2026-12-25; the fact is the
    // rail plan's on the span its own Generate stored; main's separate Shape Lattice tool, with its own shape, greyed none)
    { name: 'Lattice (Shape)', open: ['row:lattice', 'shapeLatticeKindShape', 'region:Rails'], generate: 'shapeLatticeGenerate', prefix: 'shapeLattice', greyAt1: ['Start', 'End'] },
  ],
};

// ---- item 74i, re-declared for the Lattice regions (Fred 2026-12-25): the retired "Offset from frame" toggle is the Boundary's
// Frame choice now. A REAL click on Frame: the frame-distance row shows, the Shape / Segments blocks hide, the lattice is a
// Frame one, ONE undo step; a real click on Shape: the Shape block back, the distance row gone.
export const FOLLOWS_FRAME = {
  open: ['row:draw', 'row:lattice'], frame: 'shapeLatticeKindFrame', shape: 'shapeLatticeKindShape', distance: 'shapeLatticeFromFrameRow',
  blocks: ['shapeLatticeShapeBlock', 'shapeLatticeSegmentsBlock'],
};

// ---- Brick-tab v2 (Fred, 2026-10-07: "sections are unique"; "organise the params into actual sections"): per viewport x
// Brick tab, the shown section titles are unique, every shown control of the tab sits in a shown section (the tab's
// chrome excepted: `outside`), and no section runs past the panel's right edge. The sections themselves are the app's
// declaration (main/brick-tab-sections.js BRICK_TAB_SECTIONS); this only checks what the page shows.
export const BRICK_SECTIONS_LAYOUT = {
  viewports: [
    { name: 'desktop 1366x900', width: 1366, height: 900, mobile: false },
    { name: 'narrow 900x900', width: 900, height: 900, mobile: false },
    { name: 'phone 390x844', width: 390, height: 844, mobile: true },
  ],
  tabs: ['brickTab_general', 'region:wall', 'region:frame', 'brickTool_brush'], // brick regions: Wall / Frame are regions, the Raised brush merged into the Brush
  // phase 4: the drawer tree's branch headers (main/brick-tab-sections.js BRICK_DRAWER_TREE) are tree controls, not settings
  outside: '#editorToolbarBrick, #brickLayersSlot, .sticky-actions, [id^="brickSubTools_"], #brickWallAreaRow, #brickEditorLayWarnings, .drawer-branch-head',
};

// ---- 2026-10-07 (seat A): at phone width the sidebar's board size stays reachable WHILE the editor is open; the open
// editor follows the new board in place (app-init _resyncEditorToStock): its own board, and the SVG download's size.
export const BOARD_FOLLOWS = {
  viewport: { name: 'phone 390x844', width: 390, height: 844, mobile: true },
  from: [7, 9], to: [9, 12],
};

// ---- touch targets (Fred, 2026-10-08, "yes, all controls"; seat D): on a phone (coarse pointer) every shown control -- the
// main sidebar's tabs (their collapsed panels opened), the editor's Brick / Art / Frame tabs -- has its smaller side
// >= minPx (styles/editor.css --touch-target-min) and lies on screen (the bigger targets push nothing past the right
// edge; advisor: the narrow phone too). A checkbox counts by its label (the label row is the target); `skip` = not a tap
// target of its own (a range slider's thumb is; the colour input sits under its own toggle). One row per viewport x tab.
export const TOUCH_TARGETS = {
  viewports: [{ name: 'phone 390x844', width: 390, height: 844 }, { name: 'narrow phone 360x780', width: 360, height: 780 }],
  minPx: 28,
  sidebarTabs: SIDEBAR_TABS.map((t) => t.id), // the sidebar tree's branches, read from the app's own declaration
  brickTabs: ['brickTab_general', 'region:wall', 'region:frame', 'brickTool_brush', 'brickTool_scissors'], // brick regions: as `tabs`
  artTabs: ['general', 'draw', 'lattice', 'text', 'edit'], // main/art-tabs.js ART_TABS (no Shape tab: Lattice regions, Fred 2026-12-25)
  skip: 'input[type="range"], #editorColor, input[type="hidden"], input[type="color"]',
};

// ---- the FOLDED feature list scrolls with the sheet (owner 2026-12-22, phone: "I cant scroll it when its collapsed"; advisor: A).
// Measured (tools/repro/phone_stack_scroll.mjs): a swipe on the folded row moved no scroller -- the stack sat beside the drawer
// body's scroller, the folded list was no scroller. One row per viewport: the Vector row picked (folded), its settings' folds
// opened (something to scroll), a REAL touch swipe up from the folded row's middle: a scroller moves; then the control, the
// same swipe over the settings below it (the tool grid was the control until the tools moved to the top bar, 2026-12-23:
// a swipe there scrolls no sheet, by design).
export const FOLDED_SWIPE = {
  viewports: [{ name: 'phone 390x844', width: 390, height: 844 }, { name: 'phone 412x765', width: 412, height: 765 }],
  row: 'row:draw', panel: 'editorLayersPanel', stack: 'editorLayerStack', control: 'editorLayersPanel', swipePx: 200, minMovePx: 40,
};

// ---- the page never pinch-zooms; only the drawing does (Fred 2026-10-08, "stop page zoom"; seat D). MEASURED on
// 102eb01: a pinch that started off the drawing (on the old Expand tip) was the browser's -- the whole app page zoomed
// x2.94. One row per piece of app chrome (page scale stays 1) plus the drawing itself (its view zooms, the page not).
// Real CDP touch on a coarse-pointer phone. `editor`: the chrome lives in the open editor (else the editor is closed).
export const PAGE_ZOOM = {
  viewport: { name: 'phone 390x844', width: 390, height: 844 },
  chrome: [{ name: 'sidebar', sel: '.cad-sidebar', editor: false }, { name: 'editor toolbar', sel: '#editorToolbarTop', editor: true },
    { name: 'drawer', sel: '#editorMobileDrawer', editor: true }],
  minZoom: 1.2, // the drawing's pinch spreads the fingers ~1:3: its view must zoom in at least this much
};
// ---- the 3D preview under real fingers (seat D 2026-10-08, page zoom off): a pinch zooms the model, a two-finger drag
// pans it, one finger orbits -- read from the preview's own orbit target (window.__preview). MEASURED on 9b10ecc: no
// pinch or pan worked near the middle -- the view cube's 160 px canvas over the top-right corner took the second
// finger's touchstart, so the preview never began the pinch. The pinch row puts its second finger ON the cube.
// maxJumpDeg: lifting one finger of a pinch -- the other one then moved a few px orbits only a little (the stale start of
// the first finger used to jump the view, the 2D editor's old release jump).
export const PREVIEW_3D = { sel: '#previewCanvas', maxZoomRatio: 0.8, minPan: 0.05, minOrbitDeg: 10, maxJumpDeg: 5 };

// ---- frame handles clear of the OS edge-gesture zone (Fred 2026-10-09, (a)): at Fit on a coarse pointer every template's
// frame and inset-window handles sit more than zonePx from the screen's left / right edge (editor/editor-view.js
// FIT_EDGE_MARGIN_PX). MEASURED before (seat D): 11 of 19 templates had handles inside 24 px, two at 3 px.
export const FIT_EDGE_HANDLES = { viewports: [{ name: 'phone 390x844', width: 390, height: 844 }, { name: 'narrow phone 360x780', width: 360, height: 780 }], zonePx: 24 };

// ---- the Expand tip is gone (Fred 2026-10-08, "remove it completely"): it covered a third of the phone's drawing and ate
// the gestures that started on it. After a first stroke no tip shows; a pinch where it sat (formerArea, px in
// #editorCanvasContainer) zooms the drawing. legacyKey: its old "seen" flag, cleared so a pre-removal build would show it.
export const NO_EXPAND_TIP = { text: 'Try EXPAND', ids: ['editorExpandCallout', 'editorExpandCalloutDismiss'],
  legacyKey: 'bspline.editor.expandCalloutDismissed', formerArea: { left: 54, top: 60, width: 230, height: 98 } };

// ---- the icon font never shows its ligature NAMES (Fred, iPad Chrome on the live site, Projects dialog: 'create_new_folder New
// Folder', 'save_as Save As...', and the word 'image' huge in every tile -- the Google Fonts request had not delivered the font).
// The font is now served same-origin (fonts/material-symbols-outlined.woff2). One row per viewport x block:
// `cdn` blocks fonts.googleapis / gstatic (the reported failure: the icons must STILL be icons); `all` also blocks the app's own
// font file (the worst case: the icon spans must render as empty boxes, never as words). The Projects dialog is opened over one
// seeded project, so a tile placeholder (the 'image' icon) is on screen.
export const ICON_FONT = {
  viewports: [{ name: 'phone 390x844', width: 390, height: 844, mobile: true }, { name: 'iPad 820x1180', width: 820, height: 1180, mobile: true }],
  blocks: [
    { name: 'Google Fonts blocked', urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'], iconsDrawn: true },
    { name: 'every font request blocked', urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*', '*material-symbols-outlined.woff2*'], iconsDrawn: false },
  ],
  project: 'Icon font probe', store: 'brickMatrixCloudStandIn', // run.mjs CLOUD_STAND_IN's localStorage key
  maxWidthEm: 1.3, // a drawn icon is 1em wide; a ligature WORD in a fallback face is wider
};

// ---- picker fit (Fred 2026-12-26, live iPad Chrome landscape 1180x682: "the pickers in brick are almost all clipped by the UI").
// His sidebar is a 260 px scroller and WebKit clips a position:fixed grid to it; the editor's short panel let a grid run past the
// window's bottom. main/icon-select.js now opens every picker's grid in the TOP LAYER, inside the window. One row per viewport x
// place: the main app's Bricks region cards (each group unfolded) and the editor's brick regions; every icon picker chip there,
// tapped with real input, opens a grid that is wholly inside the window, in the top layer (or inside every scrolling ancestor
// where the Popover API is missing) and whose every tile in view is the topmost element at its centre.
export const PICKER_FIT = {
  viewports: [
    { name: 'iPad landscape 1180x682 (Fred)', width: 1180, height: 682, mobile: false, touch: true },
    { name: 'phone 390x844', width: 390, height: 844, mobile: true, touch: true },
    { name: 'desktop 1400x900', width: 1400, height: 900, mobile: false, touch: false },
  ],
  cards: ['sidebar:wall', 'sidebar:frame', 'sidebar:strokes', 'sidebar:bricks'], // the main app's Bricks rows (run.mjs pickSidebarRegion; bricks = the feature row)
  editor: ['region:wall', 'region:frame', 'brickTool_brush'],
  // the brick pickers (chips other than the + Add buttons) a place shows at least
  minPickers: { 'sidebar:wall': 2, 'sidebar:frame': 1, 'sidebar:strokes': 1, 'region:wall': 2, 'region:frame': 1, 'brickTool_brush': 1 },
};

// ---- the runner, moved verbatim from run.mjs. Its page / CDP helpers are run.mjs's own, bound once by
// groups/index.mjs bindGroups(ctx) before the first runner runs.
let sleep, send, js, jsJSON, shot, click, rows, verdict, waitApp, openBrickTab, key, checkRow, go, LAYER_ROWS;
export function bind(ctx) { ({ sleep, send, js, jsJSON, shot, click, rows, verdict, waitApp, openBrickTab, key, checkRow, go, LAYER_ROWS } = ctx); }
export async function run() { await runLayout(); await runPanelFit(); await runAnchorGrey(); await runFollowsFrame(); await runBrickSections(); await runBoardFollows(); await runTouchTargets(); await runToggleClear(); await runOutlineStroke(); await runFoldedSwipe(); await runPageZoom(); await runFitEdgeHandles(); await runIpadShell(); await runPickerFit(); await runIconFont(); }

// ---------------------------------------------------------------- layout (hoisted)
// Layout rows judge only a SETTLED page (the advisor's loaded --parallel gate measured mid-boot and mid-re-snap):
// the Brick tab really active, the drawer really in its fixed (drawer) layout and not dragging, the tool
// really active, and Generate's rect unchanged over SETTLE_SAMPLES polls (> the drawer's 0.18s snap transition).
// (the Brick panel itself stays hidden until a tool is picked, so readiness is the editor + the active tab;
// the per-tool settle below then requires Generate to have a real box)
function brickTabReady() { return js(`import('./main/editor-tabs.js').then((m) => !!window.svgEditor?._sketchLayer && m.getEditorTab() === 'brick')`); } // the Bricks row picked
function LAYOUT_PROBE(tool) { return `import('./main/brick-panel.js').then((M)=>JSON.stringify((()=>{ const g=document.getElementById(${JSON.stringify(PEEK_LAYOUT.element)}); const d=document.getElementById('editorMobileDrawer');
  const b=g ? g.getBoundingClientRect() : { top: 0, bottom: 0, height: 0 };
  return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height), innerW: innerWidth, innerH: innerHeight,
    drawerLayout: !!d && getComputedStyle(d).position === 'fixed', dragging: !!d && d.classList.contains('is-dragging'), peek: !!d && d.classList.contains('is-peek'),
    toolActive: (M.activeBrickRegion() || {}).id === ${JSON.stringify(tool)} || !!document.getElementById(${JSON.stringify('brickTool_' + tool)})?.classList.contains('active'), // brick regions: Wall / Frame = a region
    shownPx: Math.round(Math.max(0, Math.min(b.bottom, innerHeight) - Math.max(b.top, 0))) }; })()))`; }
async function settledLayout(tool, drawer = true) {
  const SETTLE_SAMPLES = 4, SETTLE_POLL_MS = 300, SETTLE_MAX_MS = 20000;
  let last = null, same = 0, r = null;
  for (let t = 0; t < SETTLE_MAX_MS; t += SETTLE_POLL_MS) {
    r = (await jsJSON(LAYOUT_PROBE(tool)));
    const ready = r.drawerLayout === drawer && !r.dragging && r.toolActive && r.h > 0;
    const key = `${r.top}/${r.h}/${r.innerW}`;
    same = ready && key === last ? same + 1 : 0; last = key;
    if (same >= SETTLE_SAMPLES - 1) return { r, settled: true };
    await sleep(SETTLE_POLL_MS);
  }
  return { r, settled: false };
}
async function runLayout() {
  for (const vp of PEEK_LAYOUT.viewports) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: vp.mobile, maxTouchPoints: vp.mobile ? 5 : 1 });
    let ready = false;
    for (let attempt = 1; attempt <= 3 && !ready; attempt++) {
      if (attempt > 1) console.log(`layout ${vp.name}: Brick tab not up, attempt ${attempt}`);
      await send('Page.reload', {}); await waitApp();
      await openBrickTab(); ready = await brickTabReady();
    }
    for (const tool of PEEK_LAYOUT.tools) {
      for (let i = 0; i < 3 && !(await jsJSON(LAYOUT_PROBE(tool))).toolActive; i++) await click(`region:${tool}`, 1000); // brick regions: Wall / Frame by their layer rows
      const { r, settled } = await settledLayout(tool, vp.drawer);
      const ok = settled && r.top >= 0 && r.bottom <= r.innerH + 0.5;
      const name = `${vp.drawer ? 'Peek' : 'Column'} ${vp.name}: ${tool} Generate fully shown`;
      rows.push({ name, kind: 'layout', result: settled ? 'ok' : 'setup: page never settled (see observed)', observed: r,
        verdict: { pending: 'n/a', canvas: 'n/a', threeD: 'n/a', layout: ok ? 'PASS' : 'FAIL' } });
      console.log(`${ok ? 'pass' : 'FAIL'}  ${vp.drawer ? 'Peek' : 'Column'} ${vp.name}: ${tool} Generate`.padEnd(54) + (settled ? ` ${r.shownPx}/${r.h} px shown, bottom ${r.bottom} of ${r.innerH}${r.peek ? ' (drawer at peek)' : ''}`
        : ` NOT SETTLED ${JSON.stringify(r)}`));
      if (!ok) await shot(`FAIL_peek_${vp.width}_${tool}`);
    }
  }
}

function PANEL_FIT_PROBE(ids, sec = {}) { return `JSON.stringify(${JSON.stringify(ids)}.map((id)=>{ const e=document.getElementById(id); if(!e) return { id, missing: true };
  const box=e.closest('.cad-stepper') || e; let a=box.parentElement; while (a && a!==document.body && getComputedStyle(a).overflowX==='visible') a=a.parentElement;
  const b=box.getBoundingClientRect(), r=(a||document.body).getBoundingClientRect();
  const out = { id, shown: b.width>0 && b.height>0, left: Math.round(b.left), right: Math.round(b.right), panel: (a&&a.id)||'body', pLeft: Math.round(r.left), pRight: Math.round(r.right),
    inside: b.left >= r.left - 0.5 && b.right <= r.right + 0.5 };
  if (${!!sec.oneLine}) { const t=e.querySelector('span') || e, cs=getComputedStyle(t), lh=parseFloat(cs.lineHeight) || parseFloat(cs.fontSize)*1.2;
    out.lines = Math.round(t.getBoundingClientRect().height / lh); out.inside = out.inside && out.lines === 1; }
  if (${JSON.stringify(sec.noClip || [])}.includes(id)) { const ell = getComputedStyle(e).textOverflow === 'ellipsis';
    out.clip = { sw: e.scrollWidth, cw: e.clientWidth, ellipsis: ell }; out.inside = out.inside && (ell || e.scrollWidth <= e.clientWidth + 1); }
  return out; }))`; }
async function runPanelFit() {
  for (const vp of PANEL_FIT.viewports) {
    const sections = PANEL_FIT.sections.filter((sec) => (sec.at ? sec.at.includes(vp.name) : !vp.only));
    if (!sections.length) continue;
    await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: !!vp.mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: !!vp.mobile, maxTouchPoints: vp.mobile ? 5 : 1 });
    await send('Page.reload', {}); await waitApp(); await openBrickTab();
    for (const sec of sections) {
      for (const id of sec.open) await go(id, 900);
      if (sec.pickSegment != null) { await js(`import('./editor/properties-shape-lattice.js').then((m) => { m.noteSegmentPicked(window.svgEditor, ${sec.pickSegment}); return 1; })`); await sleep(600); }
      for (const id of sec.unfold || []) await js(`(()=>{ const b=document.getElementById(${JSON.stringify(id)}); const body=b && b.firstElementChild && b.firstElementChild.nextElementSibling; if (body && body.offsetParent === null) b.firstElementChild.click(); return 1; })()`);
      if (sec.unfold) await sleep(600);
      const r = await jsJSON(PANEL_FIT_PROBE(sec.ids, sec));
      const ok = r.every((c) => !c.missing && c.shown && c.inside);
      const name = `Panel fit ${vp.name}: ${sec.name} fields inside the panel`;
      rows.push({ name, kind: 'layout', result: 'ok', observed: r, verdict: { pending: 'n/a', canvas: 'n/a', threeD: 'n/a', layout: ok ? 'PASS' : 'FAIL' } });
      const bad = r.filter((c) => c.missing || !c.shown || !c.inside);
      console.log(`${ok ? 'pass' : 'FAIL'}  ${name}`.padEnd(70) + (ok ? '' : ` ${JSON.stringify(bad)}`));
      if (!ok) await shot(`FAIL_panelfit_${vp.width}_${sec.name.replace(/\W+/g, '_')}`);
    }
  }
}

async function runAnchorGrey() {
  const A = ANCHOR_GREY;
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.reload', {}); await waitApp(); await openBrickTab();
  await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); s.value='template_1'; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2000)); return 1; })()`);
  const row = (prefix) => jsJSON(`JSON.stringify(Object.fromEntries(['Start','Center','End'].map((a)=>{ const b=document.getElementById(${JSON.stringify(prefix)}+'RailsAnchor'+a); return [a, { grey: !!b?.disabled, title: b?.title || '' }]; })))`);
  const spacing = (prefix, v) => js(`(()=>{ const e=document.getElementById(${JSON.stringify(prefix)}+'RailsSpacing'); e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); return 1; })()`);
  for (const pn of A.panels) {
    for (const id of pn.open) await go(id, 700);
    await click(pn.generate, 3500);
    const r1 = await row(pn.prefix);
    const greyed = Object.keys(r1).filter((a) => r1[a].grey);
    const ok1 = JSON.stringify(greyed) === JSON.stringify(pn.greyAt1) && greyed.every((a) => r1[a].title === A.why);
    checkRow('layout', `Anchor grey: ${pn.name} on T1 at 1 in greys ${pn.greyAt1.join(' + ') || 'none'}`, ok1, `greyed: ${greyed.join(', ') || 'none'}${greyed.length ? ` ("${r1[greyed[0]].title}")` : ''}`);
    await spacing(pn.prefix, A.liveSpacing); await sleep(600);
    const r2 = await row(pn.prefix); const g2 = Object.keys(r2).filter((a) => r2[a].grey);
    checkRow('layout', `Anchor grey: ${pn.name} at ${A.liveSpacing} in -- every anchor live`, g2.length === 0, `greyed: ${g2.join(', ') || 'none'}`);
    await spacing(pn.prefix, 1); await sleep(400);
  }
}

async function runFollowsFrame() {
  const F = FOLLOWS_FRAME;
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.reload', {}); await waitApp(); await openBrickTab();
  await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); s.value='template_1'; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2000)); return 1; })()`);
  for (const id of F.open) await go(id, 700);
  const realClick = async (id) => {
    const r = await jsJSON(`JSON.stringify((()=>{ const e=document.getElementById(${JSON.stringify(id)}); e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return { x: b.left + b.width/2, y: b.top + b.height/2 }; })())`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 }); await sleep(2500);
  };
  const shown = `(e)=>!!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none'`;
  const state = () => jsJSON(`JSON.stringify((()=>{ const vis=${shown}; const ed=window.svgEditor; const o=ed._layers.find((l)=>l.pattern && l.pattern.layers); const p=o && o.pattern;
    return { kind: p ? (p.extent && p.extent.mode === 'boundary' ? (((p.contour||{}).fromFrame||{}).on ? 'frame' : 'shape') : 'board') : null,
      distance: vis(document.getElementById(${JSON.stringify(F.distance)})), blocks: ${JSON.stringify(F.blocks)}.map((id)=>vis(document.getElementById(id))), steps: ed._undoStack.length }; })())`);
  const s0 = await state();
  await realClick(F.frame); const s1 = await state();
  checkRow('layout', 'Boundary Frame (was Offset from frame): the distance row shows, Shape / Segments hide, one undo step',
    s1.kind === 'frame' && s1.distance && s1.blocks.every((x) => !x) && s1.steps === s0.steps + 1,
    `${s0.kind} -> ${s1.kind}, distance ${s1.distance ? 'shown' : 'HIDDEN'}, blocks ${s1.blocks}, steps +${s1.steps - s0.steps}`);
  await realClick(F.shape); const s2 = await state();
  checkRow('layout', 'Boundary Shape: the Shape block back, the distance row gone',
    s2.kind === 'shape' && !s2.distance && s2.blocks[0], `${s2.kind}, distance ${s2.distance ? 'SHOWN' : 'hidden'}, blocks ${s2.blocks}`);
}

// ---------------------------------------------------------------- Brick-tab v2 sections
const BRICK_SECTIONS_PROBE = (outside) => `JSON.stringify((()=>{
  const panel = document.getElementById('editorBrickPanel'); const pr = panel.getBoundingClientRect();
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const secs = [...panel.querySelectorAll('.brick-sec')].filter(shown);
  const titles = secs.map((s) => s.querySelector('.panel-header').textContent.trim());
  // phase 4: a title is unique within its BRANCH (General opens beside an element: two Crumbles, one per branch)
  const byBranch = {}; secs.forEach((s, i) => { const b = (s.closest('.drawer-branch') || {}).dataset?.branch || '-'; (byBranch[b] = byBranch[b] || []).push(titles[i]); });
  const dupes = Object.entries(byBranch).filter(([, t]) => new Set(t).size !== t.length).map(([b]) => b);
  const stray = [...panel.querySelectorAll('input, select, button, textarea')].filter(shown)
    .filter((c) => !c.closest(${JSON.stringify(outside)}) && !c.closest('.brick-sec')).map((c) => c.id || c.textContent.trim().slice(0, 20));
  const spill = secs.filter((s) => s.getBoundingClientRect().right > pr.right + 1).map((s) => s.id);
  return { titles, stray, spill, dupes };
})())`;
// a title tap TOGGLES its branch now: a probe that means "open X" taps only a branch that is not open (tool buttons: a plain click)
const clickOpen = (elId, wait) => (String(elId).startsWith('region:') ? click(elId, wait) : clickOpenEl(elId, wait)); // brick regions: a region by its layer row
const clickOpenEl = (elId, wait) => js(`(async()=>{ const e=document.getElementById(${JSON.stringify(elId)}); if(!e) return 'MISSING'; if(e.disabled) return 'DISABLED'; const b=e.closest('.drawer-branch, .sidebar-branch'); if(!(b && b.classList.contains('open') && /^(sidebarTab|brickTab)_/.test(${JSON.stringify(elId)}))) e.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
async function runBrickSections() {
  const L = BRICK_SECTIONS_LAYOUT;
  for (const vp of L.viewports) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: !!vp.mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: !!vp.mobile, maxTouchPoints: vp.mobile ? 5 : 1 });
    await send('Page.reload', {}); await waitApp(); await openBrickTab();
    for (const tab of L.tabs) {
      await clickOpen(tab, 900);
      const r = await jsJSON(BRICK_SECTIONS_PROBE(L.outside));
      const unique = r.dupes.length === 0;
      const ok = r.titles.length > 0 && unique && r.stray.length === 0 && r.spill.length === 0;
      checkRow('layout', `Brick sections ${vp.name}: ${tab.replace(/^brick(Tab|Tool)_/, '').replace(/^region:/, '')} -- unique titles, every control in a section, none past the edge`, ok,
        `titles: ${r.titles.join(' / ')}${r.stray.length ? `; outside a section: ${r.stray.join(', ')}` : ''}${r.spill.length ? `; past the edge: ${r.spill.join(', ')}` : ''}`);
      if (!ok) await shot(`FAIL_bricksections_${vp.width}_${tab}`);
    }
  }
  await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
}

// ---------------------------------------------------------------- the open editor follows a board change (phone)
async function runBoardFollows() {
  const B = BOARD_FOLLOWS;
  await send('Emulation.setDeviceMetricsOverride', { width: B.viewport.width, height: B.viewport.height, deviceScaleFactor: 1, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.reload', {}); await waitApp(); await openBrickTab();
  const setBoard = ([w, h]) => js(`(async () => { for (const [id, v] of [['widthIn', ${w}], ['heightIn', ${h}]]) { const e = document.getElementById(id);
    e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }
    await new Promise((r) => setTimeout(r, 1500)); return 1; })()`);
  await setBoard(B.from);
  await js(`(async () => { const m = document.getElementById('svgEditorModal'); if (!m || m.style.display === 'none') document.getElementById('viewMode_2d').click();
    for (let i = 0; i < 60 && !window.svgEditor?._draw; i++) await new Promise((r) => setTimeout(r, 250));
    await new Promise((r) => setTimeout(r, 1500)); return 1; })()`);
  await setBoard(B.to);
  const r = await jsJSON(`(async () => { const ed = window.svgEditor; const io = await import('./editor/editor-io.js');
    const head = ((await io.saveSvgDownload(ed)).match(/<svg[^>]*>/) || [''])[0];
    const m = document.getElementById('svgEditorModal');
    const view = await import('./editor/editor-view.js'); const fp = await import('./editor/editor-frame-profile.js');
    // "whole board" = what a fresh open shows: the frame's cut region (FB-APP F7) or, with no frame, the board
    const vb = ed._draw.viewbox(); const t = 1e-6; const g = fp.frameFitRegion(ed) || { x: 0, y: 0, w: ed._mW, h: ed._mH };
    const wholeBoard = vb.x <= g.x + t && vb.y <= g.y + t && vb.x + vb.width >= g.x + g.w - t && vb.y + vb.height >= g.y + g.h - t;
    return JSON.stringify({ open: !!(m && m.style.display !== 'none'), mW: ed._mW, mH: ed._mH, wholeBoard, fitted: view.isFittedView(ed),
      vb: [vb.x, vb.y, vb.width, vb.height].map((n) => +n.toFixed(3)),
      w: (head.match(/ width="([^"]+)"/) || [])[1], h: (head.match(/ height="([^"]+)"/) || [])[1], dlvb: (head.match(/viewBox="([^"]+)"/) || [])[1] }); })()`);
  const [W, H] = B.to;
  const ok = r.open && r.mW === W && r.mH === H && r.w === `${W}in` && r.h === `${H}in` && r.dlvb === `0 0 ${W} ${H}` && r.wholeBoard && r.fitted;
  checkRow('layout', `Board change with the editor open (${B.viewport.name}): the editor, its view (whole board, fitted) and the SVG download follow ${B.from.join('x')} -> ${W}x${H}`, ok,
    `editor open ${r.open}, editor board ${r.mW}x${r.mH}, view ${r.vb.join(' ')} (whole board ${r.wholeBoard}, fitted ${r.fitted}), download ${r.w}x${r.h} viewBox ${r.dlvb}`);
  if (!ok) await shot('FAIL_board_follows_phone');
  await setBoard(B.from);
  await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
}


// ---------------------------------------------------------------- touch targets (phone, coarse pointer)
function TOUCH_PROBE(rootExpr, minPx, skip) { return `JSON.stringify((() => { const root = ${rootExpr}; if (!root) return { missing: true }; const small = [], off = [];
  for (const e of root.querySelectorAll('button, input, select, [role="tab"]')) {
    if (e.matches(${JSON.stringify(skip)}) || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') continue;
    const t = (e.type === 'checkbox' && e.closest('label')) || e; t.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r0 = t.getBoundingClientRect();
    if (!r0.width || !r0.height) continue;
    // the TAP box: the control's own box, and its ::after / ::before when that is an absolutely placed box of its own (a
    // target that spills past a narrow visible column -- the row chevron, owner 2026-12-24 "compact but big"): a tap there
    // lands on the control. Placed by the pseudo's px offsets in the control's padding box.
    const r = { left: r0.left, right: r0.right, top: r0.top, bottom: r0.bottom };
    const cs0 = getComputedStyle(t), bl = parseFloat(cs0.borderLeftWidth) || 0, bt = parseFloat(cs0.borderTopWidth) || 0;
    const pw = r0.width - bl - (parseFloat(cs0.borderRightWidth) || 0), ph = r0.height - bt - (parseFloat(cs0.borderBottomWidth) || 0);
    for (const pe of ['::after', '::before']) {
      const p = getComputedStyle(t, pe);
      if (p.content === 'none' || p.content === 'normal' || p.position !== 'absolute' || p.pointerEvents === 'none') continue;
      const px = (v) => (/px$/.test(v) ? parseFloat(v) : null), L = px(p.left), R = px(p.right), Tp = px(p.top), B = px(p.bottom);
      if (L == null || R == null || Tp == null || B == null) continue;
      r.left = Math.min(r.left, r0.left + bl + L); r.right = Math.max(r.right, r0.left + bl + pw - R);
      r.top = Math.min(r.top, r0.top + bt + Tp); r.bottom = Math.max(r.bottom, r0.top + bt + ph - B);
    }
    r.width = r.right - r.left; r.height = r.bottom - r.top;
    const name = e.id || e.getAttribute('aria-label') || e.title || e.textContent.trim().slice(0, 16) || e.className;
    const px = Math.round(Math.min(r.width, r.height) * 10) / 10;
    if (px < ${minPx}) small.push(name + ' ' + px + 'px');
    if (r.right > innerWidth + 0.5 || r.left < -0.5) off.push(name + ' right ' + Math.round(r.right));
  }
  return { coarse: matchMedia('(pointer: coarse)').matches, small: [...new Set(small)], off: [...new Set(off)], pageW: document.documentElement.scrollWidth, innerW: innerWidth }; })())`; }
const SIDEBAR_ROOT = `document.querySelector('.cad-sidebar')`;
const EDITOR_ROOT = `document.getElementById('svgEditorModal')`;
async function touchRow(vp, name, opened, rootExpr) {
  const T = TOUCH_TARGETS, r = await jsJSON(TOUCH_PROBE(rootExpr, T.minPx, T.skip));
  const ok = opened && !r.missing && r.coarse && r.small.length === 0 && r.off.length === 0 && r.pageW <= r.innerW;
  checkRow('layout', `Touch targets ${vp.name} (coarse pointer): ${name} -- every control >= ${T.minPx} px, on screen`, ok,
    r.missing ? 'no root' : `${opened ? '' : 'tab did not open; '}${r.coarse ? '' : 'coarse pointer NOT emulated; '}${r.small.length ? `under ${T.minPx} px: ${r.small.join(', ')}; ` : ''}${r.off.length ? `off screen: ${r.off.join(', ')}; ` : ''}page ${r.pageW} / ${r.innerW} px`);
  if (!ok) await shot(`FAIL_touch_${vp.width}_${name.replace(/[^A-Za-z0-9]+/g, '_')}`); // a file name: no '/' ("Photo source / crop")
}
async function runTouchTargets() {
  const T = TOUCH_TARGETS;
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  for (const vp of T.viewports) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: true });
    await send('Page.reload', {}); await waitApp();
    // the main sidebar, the editor closed: each tab with its collapsed panels opened (as a finger does)
    for (const t of T.sidebarTabs) {
      const opened = (await clickOpen(`sidebarTab_${t}`, 600)) === 'ok';
      await js(`(async () => { const root = ${SIDEBAR_ROOT}; if (!root) return 0; for (const h of root.querySelectorAll('.panel-header.collapsed')) { if (h.getClientRects().length) { h.click(); await new Promise((r) => setTimeout(r, 120)); } } await new Promise((r) => setTimeout(r, 500)); return 1; })()`);
      await touchRow(vp, `sidebar ${t}`, opened, SIDEBAR_ROOT);
    }
    await openBrickTab();
    for (const id of T.brickTabs) await touchRow(vp, id.replace(/^brick(Tab|Tool)_/, 'Brick ').replace(/^region:/, 'Brick '), (await clickOpen(id, 900)) === 'ok', EDITOR_ROOT);
    for (const t of T.artTabs) {
      const opened = (await go('row:draw', 600)) === 'ok' && (await click(`artTab_${t}`, 900)) === 'ok';
      await touchRow(vp, `Art ${t}`, opened, EDITOR_ROOT);
    }
    await touchRow(vp, 'Frame', (await go('row:frame', 1200)) === 'ok', EDITOR_ROOT);
  }
  await send('Emulation.setEmulatedMedia', { features: [] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
}

// ---------------------------------------------------------------- the pill + Height readout clear of the drawer (phone)
// (owner 2026-12-23: the editor's 2D | 3D pill moved off the canvas into the editor header -- the rows read it THERE: shown,
// inside the header's box and the screen, never over the drawer, its buttons >= minPx and not covered)
const TOGGLE_CLEAR_PROBE = (tab, state, minPx) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const drawer = document.getElementById('editorMobileDrawer'); const dr = await import('./editor/editor-drawer.js');
  const px = ${JSON.stringify(state)} === 'peek' ? 96 : dr.drawerHeightPx(${JSON.stringify(state)}, window.innerHeight);
  drawer.style.height = px + 'px'; await sleep(500);
  const ro = document.getElementById('heightReadout'); if (ro && ${JSON.stringify(tab)} === 'row:height') { ro.hidden = false; ro.textContent = 'H 1.500"'; await sleep(200); }
  const d = drawer.getBoundingClientRect();
  const shown = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.hidden; };
  const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const out = { drawerTop: Math.round(d.top), over: [], small: [], blocked: [], seen: [] };
  const pill = document.querySelector('#svgEditorHeader .view-mode-toggle');
  const hdr = document.getElementById('svgEditorHeader').getBoundingClientRect();
  out.onCanvas = !!document.querySelector('#editorCanvasContainer .view-mode-toggle');
  if (pill) { const p = pill.getBoundingClientRect(); out.inHeader = p.left >= hdr.left - 0.5 && p.right <= Math.min(hdr.right, innerWidth) + 0.5 && p.top >= hdr.top - 0.5 && p.bottom <= hdr.bottom + 0.5; }
  for (const [name, e] of [['pill', pill], ['H readout', ro]]) {
    if (!shown(e)) continue; out.seen.push(name);
    if (hit(e.getBoundingClientRect(), d)) out.over.push(name);
  }
  if (shown(pill)) for (const b of pill.querySelectorAll('button')) {
    const r = b.getBoundingClientRect(); if (r.width < ${minPx} || r.height < ${minPx}) out.small.push(b.id);
    if (document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== b) out.blocked.push(b.id);
  }
  return JSON.stringify(out);
})()`;
async function runToggleClear() {
  const T = TOGGLE_CLEAR;
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: T.viewport.width, height: T.viewport.height, deviceScaleFactor: 1, mobile: true });
  await send('Page.reload', {}); await waitApp(); await openBrickTab();
  for (const tab of T.tabs) {
    const label = LAYER_ROWS[tab.slice(4)];
    const picked = await go(tab, 900); // the layer's row in the stack, real input (the board gets one when it has none)
    for (const state of T.states) {
      const r = await jsJSON(TOGGLE_CLEAR_PROBE(tab, state, T.minPx));
      const ok = picked === 'ok' && r.seen.includes('pill') && !!r.inHeader && !r.onCanvas && r.over.length === 0 && r.small.length === 0 && r.blocked.length === 0;
      checkRow('layout', `Toggle clear of the drawer ${T.viewport.name}: ${label} at ${state}`, ok,
        `${picked === 'ok' ? '' : `row pick: ${picked}; `}drawer top ${r.drawerTop}; visible: ${r.seen.join(', ') || 'none'}; pill in the header box ${!!r.inHeader}${r.onCanvas ? '; a pill ON the canvas' : ''}${r.over.length ? `; OVER the drawer: ${r.over}` : ''}${r.small.length ? `; under ${T.minPx}px: ${r.small}` : ''}${r.blocked.length ? `; covered: ${r.blocked}` : ''}`);
      if (!ok || process.env.TOGGLE_SHOTS) await shot(`${ok ? 'toggle' : 'FAIL_toggle'}_${label}_${state}`);
    }
  }
  await send('Emulation.setEmulatedMedia', { features: [] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
  await send('Emulation.setDeviceMetricsOverride', { width: T.desktop.width, height: T.desktop.height, deviceScaleFactor: 1, mobile: false });
  await send('Page.reload', {}); await waitApp(); await openBrickTab();
  const d = await jsJSON(`JSON.stringify((() => { const c = document.getElementById('editorCanvasContainer'); const p = document.querySelector('#svgEditorHeader .view-mode-toggle'); if (!p) return { missing: true };
    const r = p.getBoundingClientRect(), h = document.getElementById('svgEditorHeader').getBoundingClientRect();
    return { class: c.classList.contains('canvas-floaters-no-room'), vis: getComputedStyle(p).visibility, w: Math.round(r.width), top: Math.round(r.top), inHeader: r.top >= h.top - 0.5 && r.bottom <= h.bottom + 0.5 && r.right <= h.right + 0.5, onCanvas: !!c.querySelector('.view-mode-toggle') }; })())`);
  checkRow('layout', `Toggle clear of the drawer ${T.desktop.name}: the pill is in the editor header (shown, inside it, none on the canvas)`, !d.missing && d.vis === 'visible' && d.w > 0 && d.inHeader && !d.onCanvas,
    d.missing ? 'no pill in #svgEditorHeader' : `visibility ${d.vis}, ${d.w}px wide at top ${d.top}, inside the header ${d.inHeader}, on the canvas ${d.onCanvas}, canvas no-room class ${d.class}`);
  await shot('toggle_desktop');
}

// ---------------------------------------------------------------- the Height outline's stroke width across drawer states (phone)
async function runOutlineStroke() {
  const T = OUTLINE_STROKE;
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: T.viewport.width, height: T.viewport.height, deviceScaleFactor: 1, mobile: true });
    await js(`(() => { try { sessionStorage.removeItem('bspline.editor.drawerHeightPx'); } catch (_) {} return 1; })()`);
    await send('Page.reload', {}); await waitApp(); await openBrickTab();
    await js(`(async () => { const W = (ms) => new Promise((r) => setTimeout(r, ms));
      document.getElementById('editorTabArtwork')?.click(); await W(400);
      const dr = await import('./editor/editor-drawer.js'); const d = document.getElementById('editorMobileDrawer');
      d.style.height = dr.drawerHeightPx('full', innerHeight) + 'px'; await W(600);
      document.getElementById('editorTabHeight')?.click(); await W(600);
      if (!document.querySelector('.height-patch-outline')) { document.getElementById('heightNew')?.click(); await W(1500); }
      return 1; })()`);
    for (const state of T.drawerStates) {
      const r = await jsJSON(`(async () => { const W = (ms) => new Promise((r) => setTimeout(r, ms)); const dr = await import('./editor/editor-drawer.js'); const d = document.getElementById('editorMobileDrawer');
        d.style.height = (${JSON.stringify(state)} === 'peek' ? 96 : dr.drawerHeightPx(${JSON.stringify(state)}, innerHeight)) + 'px'; await W(700);
        const b = document.querySelector('.height-patch-outline'); const g = document.getElementById('heightPatches'); const m = g && g.getScreenCTM();
        return JSON.stringify({ found: !!b, sw: b ? Number(b.getAttribute('stroke-width')) : 0, scale: m ? Math.abs(m.a) : 0 }); })()`);
      const px = r.sw * r.scale;
      checkRow('layout', `Height outline stroke ${T.viewport.name}: ${state} drawer, opened at full`, r.found && Math.abs(px - T.px) <= T.tolPx,
        `${r.found ? `${px.toFixed(2)} screen px (${T.px} expected), stroke ${r.sw} in at ${r.scale.toFixed(2)} px/in` : 'no outline'}`);
      if (!(r.found && Math.abs(px - T.px) <= T.tolPx) || process.env.TOGGLE_SHOTS) await shot(`outline_${state}`);
    }
  } finally {
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
  }
}

// ---------------------------------------------------------------- the folded feature list scrolls with the sheet (phone, touch)
const SCROLL_TOPS = `JSON.stringify([document.scrollingElement, ...document.querySelectorAll('body *')].filter((e) => e.getClientRects().length && (e === document.scrollingElement || /(auto|scroll)/.test(getComputedStyle(e).overflowY)))
  .map((e) => ({ el: e.tagName.toLowerCase() + (e.id ? '#' + e.id : ''), top: Math.round(e.scrollTop) })))`;
async function swipeMoves(x, y, dy) {
  const a = await jsJSON(SCROLL_TOPS);
  await touchGesture(Array.from({ length: 13 }, (_, k) => [[x, y - (dy * k) / 12]]));
  const b = await jsJSON(SCROLL_TOPS);
  await js(`(() => { for (const e of [document.scrollingElement, ...document.querySelectorAll('body *')]) if (e.scrollTop) e.scrollTop = 0; return 1; })()`); await sleep(300);
  return b.map((m) => ({ el: m.el, d: m.top - ((a.find((o) => o.el === m.el) || {}).top || 0) })).filter((m) => m.d);
}
async function runFoldedSwipe() {
  const F = FOLDED_SWIPE;
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }, { name: 'hover', value: 'none' }] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  try {
    for (const vp of F.viewports) {
      await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: true });
      await js(`(() => { try { sessionStorage.removeItem('bspline.editor.drawerHeightPx'); } catch (_) {} return 1; })()`);
      await send('Page.reload', {}); await waitApp(); await openBrickTab();
      const picked = await go(F.row, 900);
      // the editor tree (owner 2026-12-23): the list folds to its title line ('Layers N Feature › Layer +') only by the user's
      // own action -- its chevron (#editorLayerStackPathToggle) toggles it. The Vector's settings to scroll (its Stamp) are its
      // LAYER's: that row picked (EDITOR_PANEL_SCOPES) with the list open, then the list folded by its chevron, as a user does
      if (await js(`!!document.getElementById(${JSON.stringify(F.stack)})?.classList.contains('is-folded')`)) await click('editorLayerStackPathToggle', 700);
      await js(`(async () => { const c = document.querySelector('#editorLayerStackList > .is-selected[data-stack-type="draw"]'); const b = c && c.querySelector('.ed-stack-sub [data-ed-select]'); if (b) b.click(); await new Promise((r) => setTimeout(r, 900)); return 1; })()`);
      if (!(await js(`!!document.getElementById(${JSON.stringify(F.stack)})?.classList.contains('is-folded')`))) await click('editorLayerStackPathToggle', 700);
      // the settings' folds opened, as a finger does: something to scroll
      await js(`(async () => { const root = document.getElementById(${JSON.stringify(F.panel)}); for (let p = 0; p < 2; p++) for (const h of root.querySelectorAll('.drawer-branch:not(.open) > .drawer-branch-head, .panel:not(.panel-sub) > .panel-header.collapsed')) if (h.getClientRects().length) { h.click(); await new Promise((r) => setTimeout(r, 120)); } await new Promise((r) => setTimeout(r, 500)); return 1; })()`);
      const at = await jsJSON(`JSON.stringify((() => { const s = document.getElementById(${JSON.stringify(F.stack)}), t = document.getElementById(${JSON.stringify(F.control)});
        const row = document.getElementById('editorLayerStackPathText'); const r = row && row.getClientRects().length ? row.getBoundingClientRect() : null, tr = t ? t.getBoundingClientRect() : null;
        return { folded: !!s && s.classList.contains('is-folded'), x: Math.round(innerWidth / 2) + 30, row: r ? Math.round(r.top + Math.min(20, r.height / 2)) : null, tools: tr ? Math.round(Math.min(tr.top + Math.min(80, tr.height / 2), innerHeight - 40)) : null }; })())`);
      const onRow = at.row != null ? await swipeMoves(at.x, at.row, F.swipePx) : [];
      const onTools = at.tools != null ? await swipeMoves(at.x, at.tools, F.swipePx) : [];
      const ok = picked === 'ok' && at.folded && onRow.some((m) => m.d >= F.minMovePx) && onTools.some((m) => m.d >= F.minMovePx);
      checkRow('layout', `Folded feature list (${vp.name}, touch): a swipe on the folded row scrolls the sheet, as one over its settings does`, ok,
        `${picked === 'ok' ? '' : `row pick: ${picked}; `}folded ${at.folded}; on the row: ${onRow.map((m) => `${m.el} +${m.d}`).join(', ') || 'nothing moved'}; on the settings: ${onTools.map((m) => `${m.el} +${m.d}`).join(', ') || 'nothing moved'}`);
      if (!ok) await shot(`FAIL_folded_swipe_${vp.width}x${vp.height}`);
    }
  } finally {
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
  }
}

// ---------------------------------------------------------------- page zoom + the Expand tip (phone, touch)
const touchPts = (pts) => pts.map(([x, y], id) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 }));
async function touchGesture(frames) {
  await touchFrames({ send, sleep }, frames.map(touchPts), { stepMs: 25 }); await sleep(600);
}
const pinchAt = (x, y, half) => Array.from({ length: 11 }, (_, k) => { const d = half * (0.33 + 0.067 * k); return [[x - d, y], [x + d, y]]; });
const VIEW_STATE = `JSON.stringify({ page: visualViewport.scale, vbW: window.svgEditor?._draw?.viewbox().width ?? 0, sketch: window.svgEditor?._sketchLayer?.node.querySelectorAll('path,line,polyline,polygon').length ?? 0 })`;
// a rect's on-screen part (the drawing: also above the drawer; `area`: also inside that box of the canvas container),
// its centre, and whether that centre hits the element
function AIM(sel, overDrawing, area) { return `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return JSON.stringify({ missing: true });
  const r = el.getBoundingClientRect(), box = { l: r.left, t: r.top, r: r.right, b: r.bottom };
  ${area ? `const c = document.getElementById('editorCanvasContainer').getBoundingClientRect(), A = ${JSON.stringify(area)};
  Object.assign(box, { l: Math.max(box.l, c.left + A.left), t: Math.max(box.t, c.top + A.top), r: Math.min(box.r, c.left + A.left + A.width), b: Math.min(box.b, c.top + A.top + A.height) });` : ''}
  const d = document.getElementById('editorMobileDrawer'); const dTop = ${overDrawing} && d && d.getClientRects().length ? d.getBoundingClientRect().top : innerHeight;
  box.l = Math.max(box.l, 0); box.t = Math.max(box.t, 0); box.r = Math.min(box.r, innerWidth); box.b = Math.min(box.b, innerHeight, dTop);
  const x = (box.l + box.r) / 2, y = (box.t + box.b) / 2, hit = document.elementFromPoint(x, y);
  return JSON.stringify({ x, y, w: box.r - box.l, h: box.b - box.t, hits: !!hit && el.contains(hit), hit: hit ? hit.tagName + '#' + hit.id : 'none' }); })()`; }
async function pinchRow(name, sel, { drawing = false, area = null } = {}) {
  const P = PAGE_ZOOM, a0 = await jsJSON(AIM(sel, drawing, area));
  if (a0.missing || a0.w < 60 || a0.h < 8) {
    checkRow('layout', `Page zoom (${P.viewport.name}, touch): ${name}`, false, `${sel} ${a0.missing ? 'missing' : `not on screen (${Math.round(a0.w)} x ${Math.round(a0.h)} px)`}`);
    return;
  }
  const a = await jsJSON(VIEW_STATE);
  await touchGesture(pinchAt(a0.x, a0.y, Math.min(90, a0.w / 2 - 4)));
  const b = await jsJSON(VIEW_STATE), zoom = b.vbW ? a.vbW / b.vbW : 1;
  const ok = a0.hits && b.page === 1 && b.sketch === a.sketch && (!drawing || zoom >= P.minZoom);
  checkRow('layout', `Page zoom (${P.viewport.name}, touch): ${name}`, ok,
    `${a0.hits ? '' : `the pinch lands on ${a0.hit}, not ${sel}; `}page zoom x${(+b.page).toFixed(2)} (1 expected)${drawing ? `, drawing zoom x${zoom.toFixed(2)} (>= ${P.minZoom})` : ''}, strokes ${b.sketch - a.sketch}`);
  if (!ok) await shot(`FAIL_pagezoom_${name.replace(/[^A-Za-z0-9]+/g, '_')}`);
  await send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 }); // the next row starts from an unzoomed page either way
}
const ORBIT = `JSON.stringify((() => { const o = window.__preview?._orbit?._targetOrb; if (!o) return null;
  return { r: o.r, q: [o.q.x, o.q.y, o.q.z, o.q.w], t: [o.target.x, o.target.y, o.target.z], page: visualViewport.scale }; })())`;
async function previewRows(vp) {
  const D = PREVIEW_3D;
  await js('window.scrollTo(0, 0), 1'); await sleep(400);
  const box = await jsJSON(`JSON.stringify((() => { const c = document.querySelector(${JSON.stringify(D.sel)}).getBoundingClientRect(); const v = window.__preview?._viewCube?._canvas?.getBoundingClientRect();
    const y0 = Math.max(c.top, 0), y1 = Math.min(c.bottom, innerHeight);
    return { x0: c.left, x1: c.right, y0, y1, cube: v ? { x0: v.left, y0: v.top, x1: v.right, y1: v.bottom } : null }; })())`);
  const before = async (frames) => { const a = await jsJSON(ORBIT); await touchGesture(frames); const b = await jsJSON(ORBIT); return { a, b }; };
  const row = (name, ok, detail) => { checkRow('layout', `3D preview (${vp.name}, touch): ${name}`, ok, detail); };
  if (!box.cube || !(await jsJSON(ORBIT))) { row('the preview and its view cube are there', false, JSON.stringify(box)); return; }
  // Fred 2026-10-09: the cube is smaller on a coarse pointer (core/preview/view-cube.js VIEW_CUBE_PX), taps still snap
  const cubeSize = await jsJSON(`import('./core/preview/view-cube.js').then((m) => JSON.stringify({ want: m.VIEW_CUBE_PX ? m.VIEW_CUBE_PX.coarse : null,
    got: Math.round(window.__preview._viewCube._canvas.getBoundingClientRect().width), coarse: matchMedia('(pointer: coarse)').matches }))`);
  row('the view cube is its declared coarse-pointer size', cubeSize.coarse && cubeSize.want != null && cubeSize.got === cubeSize.want,
    `${cubeSize.got} px (VIEW_CUBE_PX.coarse ${cubeSize.want}), coarse pointer ${cubeSize.coarse}`);
  // and a tap on it still snaps the view (its centre: the front face)
  { const a = await jsJSON(ORBIT); const c = [(box.cube.x0 + box.cube.x1) / 2, (box.cube.y0 + box.cube.y1) / 2];
    await touchFrames({ send, sleep }, [touchPts([c])]); await sleep(1500);
    const b = await jsJSON(ORBIT); const moved = 2 * Math.acos(Math.min(1, Math.abs(a.q.reduce((s, v, i) => s + v * b.q[i], 0)))) * 180 / Math.PI;
    row('a tap on the view cube snaps the view', moved > 1, `${moved.toFixed(1)} deg`); }
  // a pinch whose SECOND finger starts on the view cube (the measured failure), the first on the preview left of it
  const y = (box.cube.y0 + box.cube.y1) / 2, xa = box.cube.x0 - 70, xb = box.cube.x0 + 20;
  let { a, b } = await before(Array.from({ length: 11 }, (_, k) => [[xa - 5 * k, y], [xb + 5 * k, y]]));
  const zoom = b.r / a.r;
  row('a pinch (second finger on the view cube) zooms the model, not the page', zoom <= D.maxZoomRatio && b.page === 1,
    `distance x${zoom.toFixed(3)} (<= ${D.maxZoomRatio}), page x${b.page}`);
  await send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
  // a two-finger drag, both on the preview below the cube
  const yp = Math.min(box.y1 - 20, box.cube.y1 + 20), xm = (box.x0 + box.cube.x0) / 2;
  ({ a, b } = await before(Array.from({ length: 11 }, (_, k) => [[xm - 40 + 4 * k, yp - 4 * k], [xm + 40 + 4 * k, yp - 4 * k]])));
  const pan = Math.hypot(...a.t.map((v, i) => b.t[i] - v));
  row('a two-finger drag pans the model', pan >= D.minPan && b.page === 1, `target moved ${pan.toFixed(3)} (>= ${D.minPan}), page x${b.page}`);
  // one finger orbits
  ({ a, b } = await before(Array.from({ length: 11 }, (_, k) => [[xm - 50 + 10 * k, yp - 3 * k]])));
  const deg = 2 * Math.acos(Math.min(1, Math.abs(a.q.reduce((s, v, i) => s + v * b.q[i], 0)))) * 180 / Math.PI;
  row('one finger orbits the model', deg >= D.minOrbitDeg, `${deg.toFixed(1)} deg (>= ${D.minOrbitDeg})`);
  // a pinch that spreads 120 px, then the left finger lifts and the right one moves 6 px: no jump. (MEASURED, CDP: a
  // touchMove that omits a point keeps it DOWN; a touchEnd releases exactly the points it lists.)
  const send2 = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: touchPts(pts) });
  await send2('touchStart', [[xm - 30, yp], [xm + 30, yp]]);
  for (let k = 1; k <= 10; k++) { await sleep(25); await send2('touchMove', [[xm - 30 - 6 * k, yp], [xm + 30 + 6 * k, yp]]); }
  const right = (x) => [{ x, y: yp, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await sleep(150); const j0 = await jsJSON(ORBIT); // the view as the pinch left it
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: xm - 90, y: yp, id: 0, radiusX: 4, radiusY: 4, force: 1 }] }); // the left finger lifts
  for (let k = 1; k <= 3; k++) { await sleep(25); await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: right(xm + 90 + 2 * k) }); }
  await sleep(150); const j1 = await jsJSON(ORBIT);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(600);
  const jump = 2 * Math.acos(Math.min(1, Math.abs(j0.q.reduce((s, v, i) => s + v * j1.q[i], 0)))) * 180 / Math.PI;
  row('lifting one finger of a pinch: the other does not jump the view', jump <= D.maxJumpDeg, `${jump.toFixed(1)} deg across the lift + a 6 px move (<= ${D.maxJumpDeg})`);
}
async function runPageZoom() {
  const P = PAGE_ZOOM, T = NO_EXPAND_TIP, vp = P.viewport;
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: true });
  await send('Page.reload', {}); await waitApp();
  for (const c of P.chrome.filter((c) => !c.editor)) await pinchRow(`a pinch on the ${c.name} leaves the page unzoomed`, c.sel);
  await previewRows(vp);
  await openBrickTab(); // opens the editor
  const drawRow = await go('row:draw', 900); // a Draw layer's row in the stack (real input)
  const armed = drawRow === 'ok' && (await click('artTab_draw', 600)) === 'ok' && (await click('toolDraw', 600)) === 'ok';
  for (const c of P.chrome.filter((c) => c.editor)) await pinchRow(`a pinch on the ${c.name} leaves the page unzoomed`, c.sel);
  await js(`(async () => { try { localStorage.removeItem(${JSON.stringify(T.legacyKey)}); } catch (_) {} document.getElementById('toolFit')?.click(); await new Promise((r) => setTimeout(r, 300)); return 1; })()`);
  await pinchRow('a pinch on the drawing zooms the drawing, not the page', '#editorSVGContainer', { drawing: true });
  // the first stroke: no Expand tip shows
  const c0 = await jsJSON(AIM('#editorSVGContainer', true, null)), s0 = await jsJSON(VIEW_STATE);
  await touchGesture(Array.from({ length: 11 }, (_, k) => [[c0.x - 60 + 12 * k, c0.y]]));
  const tip = await jsJSON(`JSON.stringify({ text: document.body.innerText.includes(${JSON.stringify(T.text)}), ids: ${JSON.stringify(T.ids)}.filter((id) => document.getElementById(id)) })`);
  const s1 = await jsJSON(VIEW_STATE), drew = s1.sketch - s0.sketch;
  const ok = armed && drew === 1 && !tip.text && tip.ids.length === 0;
  checkRow('layout', `Expand tip removed (${vp.name}, touch): no tip after the first stroke`, ok,
    `${armed ? '' : `Draw tool not armed (Draw row: ${drawRow}); `}strokes ${drew} (1 expected), "${T.text}" shown ${tip.text}, its elements ${tip.ids.join(', ') || 'none'}`);
  if (!ok) await shot('FAIL_expand_tip_after_stroke');
  await pinchRow('a pinch where the Expand tip sat zooms the drawing, not the page', '#editorSVGContainer', { drawing: true, area: T.formerArea });
  await send('Emulation.setEmulatedMedia', { features: [] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
}

// ---------------------------------------------------------------- frame handles clear of the screen edges (coarse pointer)
async function runFitEdgeHandles() {
  const E = FIT_EDGE_HANDLES;
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  try {
    for (const vp of E.viewports) {
      await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: true });
      // the drawer as a fresh tab has it (at peek: the canvas at its tallest -- the view that ran the board past the screen);
      // its height persists per tab (sessionStorage), so the earlier rows' open drawer would otherwise carry over
      await js(`(() => { try { sessionStorage.removeItem('bspline.editor.drawerHeightPx'); } catch (_) {} return 1; })()`);
      await send('Page.reload', {}); await waitApp();
      // the editor opened straight onto the Frame tab (the route that measured the overflow: through the Brick tab first
      // the board fitted inside the screen even before the change -- the row then proved nothing)
      await js(`(async () => { const m = document.getElementById('svgEditorModal'); document.getElementById('viewMode_2d').click();
        for (let i = 0; i < 80 && !(window.svgEditor?._draw && m && getComputedStyle(m).display !== 'none'); i++) await new Promise((r) => setTimeout(r, 250));
        return 1; })()`);
      const picked = await go('row:frame', 1500);
      const at = await jsJSON(`JSON.stringify({ folded: !!document.getElementById('editorLayerStack')?.classList.contains('is-folded'),
        sel: document.querySelector('#editorLayerStackList .is-selected [data-ed-select]')?.id || '', handles: document.querySelectorAll('.frame-handle[data-key]').length })`);
      const r = await jsJSON(`(async () => { const sel = document.getElementById('editorFrameTemplate'); if (!sel) return JSON.stringify({ missing: true });
        const tpls = [...sel.options].map((o) => o.value).filter((v) => v && v !== 'none'); const near = []; let seen = 0;
        for (const t of tpls) {
          sel.value = t; sel.dispatchEvent(new Event('change')); await new Promise((r) => setTimeout(r, 1500));
          document.getElementById('toolFit')?.click(); await new Promise((r) => setTimeout(r, 500));
          for (const n of document.querySelectorAll('.frame-handle[data-key], .inset-window-handle[data-key]')) {
            const b = n.getBoundingClientRect(); if (!b.width) continue; seen++;
            const x = b.left + b.width / 2, d = Math.min(x, innerWidth - x);
            if (d < ${E.zonePx}) near.push(t + ' ' + n.getAttribute('data-key') + ' ' + Math.round(d) + 'px');
          }
        }
        const ed = window.svgEditor, m = ed._sketchLayer.node.getScreenCTM();
        return JSON.stringify({ templates: tpls.length, handles: seen, near, boardLeft: Math.round(m.e), boardRight: Math.round(innerWidth - (m.a * ed._mW + m.e)) }); })()`);
      checkRow('layout', `Frame handles at Fit (${vp.name}, coarse pointer): none within ${E.zonePx} px of a screen edge, every template`,
        !r.missing && r.templates > 0 && r.handles >= r.templates && r.near.length === 0, // handles really measured (never a vacuous pass)
        r.missing ? 'no template select' : `Frame row ${picked} (list folded ${at.folded}, selected ${at.sel || 'none'}, ${at.handles} handles); ${r.templates} templates, ${r.handles} handles measured, the last board ${r.boardLeft} / ${r.boardRight} px from the edges; in the zone: ${r.near.length ? r.near.slice(0, 8).join(', ') + (r.near.length > 8 ? ` (+${r.near.length - 8})` : '') : 'none'}`);
      if (r.missing || !(r.handles >= r.templates)) await shot(`FAIL_fithandles_${vp.width}`);
    }
  } finally {
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
  }
}


// ---------------------------------------------------------------- the iPad shell fills the visible viewport; the document never scrolls
async function runIpadShell() {
  const T = IPAD_SHELL;
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  try {
    for (const vp of T.viewports) {
      await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: true });
      await send('Page.reload', {}); await waitApp();
      const r = await jsJSON(`(async () => { const W = (ms) => new Promise((r) => setTimeout(r, ms));
        const shell = document.querySelector(${JSON.stringify(T.shell)}), hd = document.querySelector(${JSON.stringify(T.header)});
        if (!shell || !hd) return JSON.stringify({ missing: true });
        const decl = []; for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch (_) { continue; }
          for (const ru of rules) if (ru.selectorText && ru.selectorText.split(',').some((x) => x.trim() === '.cad-app-shell')) decl.push(ru.style.getPropertyValue('height') + '|' + ru.style.getPropertyValue('min-height')); }
        const aside = document.querySelector('aside'); aside.scrollTop = 1e6; await W(200);
        [...aside.querySelectorAll('.panel-header')].pop()?.scrollIntoView({ block: 'start' }); window.scrollTo(0, 300); await W(200);
        const se = document.scrollingElement, h = hd.getBoundingClientRect(), s = shell.getBoundingClientRect();
        return JSON.stringify({ decl, pos: getComputedStyle(shell).position, scrollTop: se.scrollTop, overflowY: se.scrollHeight - se.clientHeight,
          hTop: h.top, hBottom: h.bottom, hVisible: h.width > 0 && h.top >= 0 && h.bottom <= innerHeight, shellH: s.height, ih: innerHeight }); })()`);
      const dvh = !r.missing && r.decl.some((d) => /100dvh/.test(d.split('|')[0])) && !r.decl.some((d) => /100vh/.test(d.split('|')[1]));
      const ok = !r.missing && dvh && r.pos === 'fixed' && r.scrollTop === 0 && r.overflowY <= 0 && r.hVisible && Math.abs(r.shellH - r.ih) <= 0.5;
      checkRow('layout', `iPad shell (${vp.name}, touch): 100dvh fixed shell, the document never scrolls, the header stays fully visible`, ok,
        r.missing ? 'no shell / header' : `shell rule(s) height|min-height: ${r.decl.join(' ; ')} (dvh ${dvh}); position ${r.pos}; document scrollTop ${r.scrollTop}, overflow ${r.overflowY}px; header ${Math.round(r.hTop)}..${Math.round(r.hBottom)} of ${r.ih}; shell ${r.shellH} px`);
      if (!ok) await shot(`FAIL_ipad_shell_${vp.width}x${vp.height}`);
    }
  } finally {
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
  }
}

// ---------------------------------------------------------------- picker fit: every brick picker's grid wholly seen
const PICKER_TAG = (rootExpr) => `JSON.stringify((() => { const root = ${rootExpr}; if (!root) return null;
  for (const o of document.querySelectorAll('[data-picker-fit]')) delete o.dataset.pickerFit;
  return [...root.querySelectorAll('.icon-select-button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !b.disabled; })
    .map((b, i) => { b.dataset.pickerFit = String(i); return b.id || b.closest('.icon-select').id || b.title; }); })())`;
const PICKER_AIM = (i) => `(async () => { const b = document.querySelector('[data-picker-fit="${i}"]'); if (!b) return JSON.stringify(null);
  b.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 400)); const r = b.getBoundingClientRect();
  return JSON.stringify([r.left + r.width / 2, r.top + r.height / 2]); })()`;
const PICKER_SEEN = `JSON.stringify((() => { const g = [...document.querySelectorAll('.icon-select-grid')].find((e) => getComputedStyle(e).display !== 'none' && !e.closest('.icon-select-inline'));
  if (!g) return { open: false }; const r = g.getBoundingClientRect();
  let top = false; try { top = g.matches(':popover-open'); } catch (_) { top = false; }
  const V = { l: 0, t: 0, r: innerWidth, b: innerHeight };
  if (!top) for (let e = g.parentElement; e && e !== document.documentElement; e = e.parentElement) { const cs = getComputedStyle(e); if (!/(auto|scroll|overlay)/.test(cs.overflowX + ' ' + cs.overflowY)) continue; const b = e.getBoundingClientRect(); V.l = Math.max(V.l, b.left); V.t = Math.max(V.t, b.top); V.r = Math.min(V.r, b.right); V.b = Math.min(V.b, b.bottom); }
  const inWin = r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
  const inSeen = r.left >= V.l - 0.5 && r.top >= V.t - 0.5 && r.right <= V.r + 0.5 && r.bottom <= V.b + 0.5;
  const covered = []; for (const t of g.children) { const b = t.getBoundingClientRect(); if (!b.width) continue; const x = b.left + b.width / 2, y = b.top + b.height / 2;
    if (y < r.top || y > r.bottom || x < r.left || x > r.right) continue; const h = document.elementFromPoint(x, y); if (!h || !g.contains(h)) covered.push(t.id || t.title || '?'); }
  return { open: true, rect: [r.left, r.top, r.right, r.bottom].map(Math.round), top, inWin, inSeen, covered: covered.slice(0, 4) }; })())`;
async function pickerTap(x, y, touch) {
  if (touch) await touchFrames({ send, sleep }, [[{ x, y }]]); // one tap, start + end unawaited (touch.mjs): a busy page can't stretch it into a hold
  else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}
/** Every picker chip under `rootExpr`, tapped open, measured, closed: one row for the place. */
async function pickerFitRow(vp, place, rootExpr, opened) {
  const P = PICKER_FIT, chips = (await jsJSON(PICKER_TAG(rootExpr))) || [];
  const bad = []; let brick = 0;
  for (let i = 0; i < chips.length; i++) {
    const at = await jsJSON(PICKER_AIM(i));
    if (!at) { bad.push(`${chips[i]}: gone`); continue; }
    await pickerTap(at[0], at[1], vp.touch); await sleep(500);
    const m = await jsJSON(PICKER_SEEN);
    if (!/AddBtn$/.test(chips[i])) brick++;
    if (!m.open) bad.push(`${chips[i]}: did not open`);
    else if (!m.inWin || !(m.top || m.inSeen) || m.covered.length) bad.push(`${chips[i]}: grid ${m.rect.join(',')}${m.top ? ' (top layer)' : ''}${m.inWin ? '' : ' past the window'}${m.top || m.inSeen ? '' : ' cut by its scroller'}${m.covered.length ? ` covered: ${m.covered.join(' ')}` : ''}`);
    await js(`document.body.click()`); await sleep(200);
  }
  const want = P.minPickers[place] || 0, ok = opened && bad.length === 0 && brick >= want;
  checkRow('layout', `Picker fit ${vp.name}: ${place} -- every picker's grid wholly in the window, none cut or covered`, ok,
    `${opened ? '' : 'place did not open; '}${chips.length} chips (${brick} brick pickers, want >= ${want})${bad.length ? `; ${bad.join('; ')}` : ''}`);
  if (!ok) await shot(`FAIL_pickerfit_${vp.width}_${place.replace(/[^A-Za-z0-9]+/g, '_')}`);
}
async function runPickerFit() {
  const P = PICKER_FIT;
  try {
    for (const vp of P.viewports) {
      await send('Emulation.setEmulatedMedia', { features: vp.touch ? [{ name: 'pointer', value: 'coarse' }, { name: 'any-pointer', value: 'coarse' }] : [] });
      await send('Emulation.setTouchEmulationEnabled', { enabled: vp.touch, maxTouchPoints: vp.touch ? 5 : 1 });
      await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
      await send('Page.reload', {}); await waitApp();
      for (const card of P.cards) {
        const opened = (await click(card, 1500)) === 'ok';
        await js(`(async () => { for (let k = 0; k < 30; k++) { const h = document.querySelector('.cad-sidebar .layer-card-group.is-folded > .layer-card-group-head'); if (!h) break; h.click(); await new Promise((r) => setTimeout(r, 250)); } return 1; })()`);
        await pickerFitRow(vp, card, SIDEBAR_ROOT, opened);
      }
      await openBrickTab();
      for (const place of P.editor) await pickerFitRow(vp, place, EDITOR_ROOT, (await clickOpen(place, 1200)) === 'ok');
    }
  } finally {
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
  }
}

// ---------------------------------------------------------------- icon font: never the ligature words
// An icon span shows a WORD when its face is not the loaded icon font and it is neither clipped to its 1em box nor transparent,
// or when the loaded face still renders wider than one icon (a ligature that did not form).
const ICON_WORDS_PROBE = (maxEm) => `JSON.stringify((() => {
  const faces = []; document.fonts.forEach((f) => { if (f.family.replace(/["']/g, '') === 'Material Symbols Outlined') faces.push(f.status); });
  const loaded = faces.includes('loaded'); const words = []; let seen = 0, drawn = 0;
  for (const n of document.querySelectorAll('.material-symbols-outlined')) {
    const r = n.getBoundingClientRect(); const cs = getComputedStyle(n);
    if (!r.width && !r.height) continue; // not shown
    let hidden = false; for (let e = n; e; e = e.parentElement) if (getComputedStyle(e).visibility === 'hidden' || getComputedStyle(e).display === 'none') hidden = true;
    if (hidden) continue; seen++;
    const fs = parseFloat(cs.fontSize), clipped = cs.overflow === 'hidden' && r.width <= fs * ${maxEm}, clear = cs.color === 'rgba(0, 0, 0, 0)' || cs.color === 'transparent';
    const word = loaded ? r.width > fs * ${maxEm} : !(clipped && clear);
    if (loaded) drawn++;
    if (word) words.push((n.textContent || '').trim() + '@' + Math.round(r.width) + 'px');
  }
  // the Lucide icons (core/icons.js, Fred 2026-12-20): an inline svg in a .ui-icon span, drawn with no font at all
  let svgSeen = 0, svgDrawn = 0;
  for (const n of document.querySelectorAll('.ui-icon')) {
    const r = n.getBoundingClientRect(); if (!r.width && !r.height) continue;
    let hidden = false; for (let e = n; e; e = e.parentElement) if (getComputedStyle(e).visibility === 'hidden' || getComputedStyle(e).display === 'none') hidden = true;
    if (hidden) continue; svgSeen++;
    const s = n.querySelector('svg'), sr = s && s.getBoundingClientRect();
    if (sr && sr.width > 0 && sr.width <= parseFloat(getComputedStyle(n).fontSize) * ${maxEm}) svgDrawn++;
    else words.push((n.dataset.uiIcon || '?') + ':no-svg@' + Math.round(r.width) + 'px');
  }
  return { faces, loaded, seen, drawn, svgSeen, svgDrawn, words, waiting: document.documentElement.classList.contains('icons-wait') };
})())`;

async function runIconFont() {
  const I = ICON_FONT;
  await send('Network.enable', {}); await send('Network.setCacheDisabled', { cacheDisabled: true });
  try {
    for (const vp of I.viewports) for (const blk of I.blocks) {
      await send('Network.setBlockedURLs', { urls: blk.urls });
      await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
      await js(`(() => { localStorage.setItem(${JSON.stringify(I.store)}, JSON.stringify({ ${JSON.stringify(I.project)}: { body: '{}', savedAt: Date.now() } })); return 1; })()`);
      await send('Page.reload', {}); await waitApp();
      await js(`document.getElementById('btnOpenProjectManager').click()`);
      for (let i = 0; i < 40; i++) { if (await js(`!!document.querySelector('#fmToolbarActions button') && !!document.querySelector('.pm-tile')`)) break; await sleep(250); }
      await sleep(1500); // the face has loaded or failed by now
      const r = await jsJSON(ICON_WORDS_PROBE(I.maxWidthEm));
      const tile = await jsJSON(`JSON.stringify({ tiles: document.querySelectorAll('.pm-tile:not(.pm-tile-folder)').length, buttons: document.querySelectorAll('#fmToolbarActions button').length })`);
      // the Projects dialog's icons are Lucide svgs now (none on the font): every one drawn whatever the font does; a font
      // span still shown (a name Fred has not picked yet) keeps the old rule
      const ok = tile.tiles > 0 && tile.buttons > 0 && r.seen + r.svgSeen > 0 && r.svgDrawn === r.svgSeen && r.words.length === 0
        && (!blk.iconsDrawn || r.seen === 0 || (r.loaded && r.drawn === r.seen));
      checkRow('layout', `Icon font (${vp.name}, ${blk.name}): the Projects dialog shows icons${blk.iconsDrawn ? '' : ' as empty boxes'}, never ligature words`, ok,
        `${tile.tiles} project tile(s), ${tile.buttons} toolbar buttons, ${r.svgSeen} Lucide icons (${r.svgDrawn} drawn), ${r.seen} font icon spans (${r.drawn} drawn from the font); faces ${r.faces.join('/') || 'none'}; words shown: ${r.words.length ? r.words.slice(0, 8).join(', ') : 'none'}`);
      await shot(`icons_${vp.width}_${blk.name.replace(/[^a-z0-9]+/gi, '_')}${ok ? '' : '_FAIL'}`);
      await js(`(() => { localStorage.removeItem(${JSON.stringify(I.store)}); return 1; })()`);
    }
  } finally {
    await send('Network.setBlockedURLs', { urls: [] }); await send('Network.setCacheDisabled', { cacheDisabled: false });
    await send('Emulation.clearDeviceMetricsOverride', {});
  }
}
