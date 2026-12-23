# 2D editor audit: sidebar (right panel / phone drawer) and toolbar

Branch `editor-audit` at origin/main cfa29fd7. Read-only: no app code changed.
Probe: `tools/repro/editor_audit.mjs` (headless Chrome over CDP, real touch swipes and taps, storage cleared, Math.random
seeded). Summary printer: `tools/repro/editor_audit_summary.mjs`. Raw numbers: `.evidence/audit/summary.txt` (main
run) and `summary-latticeGen.txt` (the same board after the Lattice is generated). 0 page errors in both runs.

The board: Pixel (Height 1), Bricks with a Brick frame, Vector 1 with an inner Layer 2, a Lattice, a Mesh (Tetra.stl)
and the Wood frame. Sizes: phone390 (390x844, DPR 3, touch), phone412 (412x915), tablet (768x1024, touch),
desktop (1280x800), fusion (1000x850 with body.fusion-mode). Every shot path below is relative to `.evidence/audit/`.
I opened every shot I cite.

"Guess" marks anything I did not measure directly.

## What passes (measured)

- **Load.** From a tap on 2D to a usable editor takes 148-196 ms at every size. The loading card shows at 1-21 ms,
  before the one long frame (105-187 ms).
- **Folds (637d83af verified).** Every drawer-branch, panel-header and General section opens AND closes from both its
  title and its chevron, at all 5 sizes. The fold state survives a feature switch at every size.
- **Keyboard.** Tab never leaves the modal: 0 stops outside it, 0 stops off screen.
- **Shapes.** The list has no shape rows today, which already matches the feature > layer decision.

## Top 10

| # | What Fred sees | Where | How bad | Shot |
|---|---|---|---|---|
| 1 | Phone, list unfolded: the panels can't be used. The drawer body shrinks to 116 px (390) or 152 px (412). The pinned tool head inside it is 101-105 px, so about 11-15 px of panel shows. Pixel: its own scroller sits at y 835-905 (70 px, mostly off screen), the body doesn't scroll, and 50 controls can't be reached. Bricks: 53 controls are never usable (16 at 412). | `#editorDrawerBody` / `#heightPanelBody`; layer-stack.js:1119 (phone fold); layout-app.css:62-66 | broken | phone390/pixel-unfolded.png, phone390/bricks-unfolded.png |
| 2 | Arming Stripe, Lattice or Shape Lattice drops the drawer 290 px to peek (326 px with a generated Lattice). The tool row lands at y=853, below the 844 px screen, so every tool disappears. | editor-drawer.js:348 `snapTo('peek')` for TOOL_PANELS (:26) | broken | phone390/vector-drawer-bottom.png |
| 3 | A Lattice is two different things. Before Generate it is a "Vector": Vector icon, Vector tools, Vector's Layers/Stamp branches. After Generate it becomes 3 separate top-level features, Nodes, Ties and Rails, with no parent row (the feature count goes 6 -> 8). | layer-stack.js:417 (`type: isLatticeLayer ? 'lattice' : 'draw'`), FEATURE_TYPES lattice :244 | confusing | phone390/lattice-folded.png, phone390/latticeGen-unfolded.png |
| 4 | Things jump on every list action. Unfolding or folding the list moves the panels 181 px (Vector/Pixel/Lattice), 213 (Frame) or 223 (Bricks/Mesh). Picking a row folds the list again (-181/-223), and the picked row moves up to 526 px (Pixel). | refreshEditorStack layer-stack.js:1405-1440, fold tap :1477-1494 | annoying | phone390/vector-folded.png vs phone390/vector-unfolded.png |
| 5 | The canvas jumps when the feature changes. Mesh and Frame hide the context bar (canvas -48 px on phone/tablet, -38 on desktop/fusion), and Vector/Lattice bring it back (+48/+38). The brick tools Brick frame, Brush and Raised show the bar (0 -> 48 px), which moves the canvas 48 px and the first panel head 54-176 px. | editor-tabs.js:100 `TOOLBAR_TOP_GROUPS_BY_TAB`, :128 | annoying | phone390/mesh-folded.png, phone390/bricks-after-tools.png |
| 6 | Undo isn't in the header on phone/tablet. It floats on the canvas as a 102x52 pill (44x44 buttons) and disappears when the drawer goes up (drawer top 101: `editor-history-no-room`). Desktop has it in the header at 34x34. | editor.js:255-275, editor.css:166-235 | confusing | phone390/vector-drawer-top.png |
| 7 | The tools live in 4 places with 4 looks. Vector/Lattice: 34 px icons in a 2-row grid in the panel head. Pixel: its own 2-row grid in `#heightToolsHead`. Bricks: 73x40 tabs with 9 px labels plus Generate, wrapping to 2 rows on desktop. Frame and Mesh: no tools. | palette.html:3060, 3076, 3413-3415; editor-tabs.js:28-73 | confusing | phone390/pixel-folded.png, phone390/bricks-folded.png, desktop/vector-open.png |
| 8 | Vector's panel has a "Layers" fold ("Vector 1 · 2 layers", + Layer) that repeats the list above it. On phone with the list unfolded, its + Layer can't be reached: 0 px visible at 390, covered by `#toolNode` at 412. | draw-tree.js:21, palette.html:3482 `#drawLayerActions` | confusing | phone390/vector-drawer-top.png, desktop/vector-open.png |
| 9 | Things are cut off. The fill-style chips Stroke/Fill/Both overflow their 24 px `overflow:hidden` group by 9 px (phone/tablet) or 5 px (desktop), on Vector and Lattice at every size. The icons still show; they only look cramped. The pinned head's `top:-14px` cuts the brick tab icons at the top. On tablet the names truncate ("Brick frame" fits 19 of 59 px; feature-name buttons 15x28). | base.css:1458-1466 `.segmented-group`; layout-app.css:62-66; `.ed-stack-sub-name` | annoying | phone390/vector-folded.png, phone390/bricks-folded-bottom.png, tablet/vector-open.png |
| 10 | Small and keyboard-hostile. Labels are 9-10 px. The chevrons are 14x15. Sliders are 4 px tall (guess: the real finger hit box may be bigger). Two checkboxes are 13x13. The 11 tool buttons show no focus ring. The first tool is 47 Tab presses away (5 stops per list row). | editor.css:62-75 `.tool-btn{outline:none}`; 0 `:focus-visible` rules | annoying | desktop/vector-open.png |

## Tables by area

### Toolbar (tool grids + context bar `#editorToolbarTop`): 9 problems

| Problem | Type | Size | Measure | Shot |
|---|---|---|---|---|
| T1 Tools in 4 containers / looks | all | all | Vector 11 and Lattice 7 tools at 34x34 in `#editorToolbarArtwork`; Pixel 10 icons in `#heightToolsHead`; Bricks 5 tabs at 73x40 + Generate in the brick `.sticky-actions`; Frame and Mesh 0 | phone390/pixel-folded.png, phone390/bricks-folded.png |
| T2 Arming a tool drops the drawer to peek, so the tools go off screen | Vector, Lattice, latticeGen | phone | Stripe/Lattice/Shape Lattice: drawer 422 -> 712, tool row y 853 > 844 | phone390/vector-drawer-bottom.png |
| T3 Context bar hidden on Mesh/Frame, so the canvas jumps | Mesh, Frame | all | canvas dy -48 (phone/tablet), -38 (desktop/fusion); back +48/+38 on Vector/Lattice | phone390/mesh-folded.png |
| T4 Brick tools toggle the context bar | Bricks | all | Brick frame/Brush/Raised: topH 0 -> 48, canvas 48, first head 54-176 | phone390/bricks-after-tools.png |
| T5 Fill-style chips clipped (minor: the icons still show) | Vector, Lattice | all | button boxes cut by 9 px (phone/tablet), 5 px (desktop) in the 24 px group | phone390/vector-folded.png |
| T6 Pixel context bar scrolls sideways with nothing showing there is more | Pixel | phone, tablet | sW632/cW374 at 390 (258 px hidden); 793/728 tablet | phone390/pixel-folded.png |
| T7 Tool buttons show no keyboard focus | all | desktop, fusion | 11 tools with `outline:none` (7 with the Lattice), 0 `:focus-visible` rules | desktop/vector-open.png |
| T8 Tiny labels | Bricks, Vector, Pixel | all | brick tab labels 9 px; Stroke/Color/Style 9 px (desktop/tablet); "Size" 9 px; colour caret 9 px; "Grid ▾" 10 px | desktop/vector-open.png, phone390/bricks-folded.png |
| T9 Context bars disagree | Bricks vs Vector | all | Bricks uses text buttons Select/Heights/Blocks (gone again after Scissors), Vector uses icon steppers | phone390/bricks-unfolded.png, phone390/bricks-after-tools.png |

### Header (Cancel, Apply, ⋮, undo): 3 problems

| Problem | Type | Size | Measure | Shot |
|---|---|---|---|---|
| H1 Undo/redo float on the canvas, not in the header | all | phone, tablet | `.editor-history` pill 102x52 at bottom-left; desktop has it in the header at 34x34. The Wood frame panel also has its own Undo button next to Generate. | phone390/vector-unfolded.png, phone390/frame-folded.png |
| H2 Undo vanishes with the drawer up | all | phone | drawer top 101 -> `editor-history-no-room`, undoShown false | phone390/vector-drawer-top.png |
| H3 The ⋮ menu is a hand-built popover (against AGENTS §2, "use icon-select.js") | all | phone | editor-drawer.js:99 `initHeaderOverflowMenu` | (code) |

Header sizes for the record (all at or above 28 px): phone ⋮ 28x30, Cancel 50x30, Apply 47x30. Tablet: Download SVG
98x28, Clear 63x28, Cancel 58x28, Apply 59x28. Desktop: Cancel/Apply 75x24 (fine pointer).

### Feature list / tree (`#editorLayerStack`): 8 problems

| Problem | Type | Size | Measure | Shot |
|---|---|---|---|---|
| L1 Unfolded, the list takes the drawer | all | phone | list 235 px (sH 580, scrolls on its own); panel window 116 px (390), 152 (412) | phone390/vector-unfolded.png |
| L2 Picking a row folds the list again, so things jump | all | phone | panels -181/-223 px; the selected row moves up to 526 px | phone390/pixel-unfolded.png |
| L3 Generated Lattice = 3 top-level features | Lattice | all | rows Nodes, Ties, Rails; FEATURES 6 -> 8, no parent row | phone390/latticeGen-unfolded.png |
| L4 Ungenerated Lattice looks like a Vector | Lattice | all | Vector icon, Vector tools, Layers/Stamp branches. Right after Add it showed the Lattice/Shape tabs. | phone390/lattice-folded.png, phone390/explore-board.png |
| L5 Row controls differ by type | all | all | Pixel row: no eye. Bricks: eye + ⋯. Vector/Lattice: eye + stamp + colour + ⋯. Brick inner rows: eye/stamp/colour. Mesh: stamp + ⋯. Wood frame: no controls. | desktop/vector-open.png, phone390/pixel-folded.png, phone390/frame-folded.png |
| L6 Tablet names truncated | all | tablet | `#edStackRow_layer_*` name buttons 15x28, names cut to "L..."/"V.."; "Brick frame" 59 > 19 px | tablet/vector-open.png |
| L7 Too many Tab stops | all | desktop, fusion | 5 stops per row; first non-list control (`#toolSelect`) at Tab 47 (53 with the generated Lattice) | (focus data) |
| L8 Names don't match | all | all | header "FEATURES" 10 px vs Fred's "layer panel"; "Brick" vs "Bricks" vs "Brick frame" vs "Wood frame" vs "Frame" (Fred's shot); every inner layer is "Layer 1"; inner layers listed top-first (Layer 2 above Layer 1) | phone390/vector-unfolded.png |

### Panels (`#editorDrawerBody` content): 12 problems

| Problem | Type | Size | Measure | Shot |
|---|---|---|---|---|
| P1 Vector "Layers" fold repeats the list | Vector, Lattice | all | "Vector 1 · 2 layers" + Layer | desktop/vector-open.png |
| P2 Pinned head is tall and offset | Vector, Bricks | all | `#artTabsHead` 105 px (97 latticeGen), brick `.sticky-actions` 101 px (144 on desktop/fusion); `top:-14px` + `margin:-14px` cuts the brick tab icons at the top | phone390/bricks-folded-bottom.png |
| P3 Chevron hit area 14x15 | all | all | `.drawer-branch-caret` 14x15 (11.4x15 on desktop). The title also toggles, so it is not blocking. | phone390/vector-folded.png |
| P4 Folding "Size & joint" jumps the panel | Bricks | all | first head dy 37 (390), 55 (412), 159 (tablet), 83 (desktop), 108 (fusion): the scroll clamps when the last section folds | phone390/bricks-folded-bottom.png |
| P5 Sliders 4 px tall (guess: hit box) | Pixel, Bricks | phone, tablet | range inputs 233x4 (Pixel), 196x4 (Bricks); tablet 78x4 and 41x4 | phone390/pixel-folded.png |
| P6 13x13 checkboxes | Bricks, Frame | all | `#brickSuppressFrame`, `#editorFrameInsetWindowToggle` | phone390/frame-folded.png |
| P7 10 px text | Bricks, Pixel, Mesh, Frame | all | `#brickToolHint`, `#brickElementLabel_frame`, `#heightCarveRange` ("Deepest point 0.20 in above th…"), "Mesh"/"Wood frame" labels, "1 = a hard edge…" | phone390/pixel-folded.png |
| P8 Two stacked scrollers in a 235 px column | all | desktop, fusion | list cH 222/sH 469 above the panel (Brick 2112/450; Pixel `#heightPanelBody` 1535/343) | desktop/vector-open.png |
| P9 Three fold mechanisms | all | all | `.drawer-branch-head` + caret span (drawer-tree.js:70-145); `.panel-header::before` (Bricks); `.lattice-section-chevron` (lattice-side-column.js:361) | phone390/bricks-folded.png, phone390/vector-folded.png |
| P10 Pixel scrolls its own inner box, the others scroll the drawer body | Pixel | all | `#heightPanelBody` sH 1393/cH 190 inside a non-scrolling body | phone390/pixel-folded.png |
| P11 A second tab level and odd names inside panels | Vector, Pixel | all | ART_TABS (art-tabs.js:17) General/Draw/Lattice/Shape/Text; Pixel's layers fold is "Patch & layers" | phone390/vector-folded.png |
| P12 The Mesh panel has nothing to edit | Mesh | all | it reads "Edit in the sidebar card (Features)... comes later"; there is no context bar or tools | phone390/mesh-folded.png |

### Phone drawer (`#editorMobileDrawer`): 4 problems (T2 and H2 are counted above)

| Problem | Type | Size | Measure | Shot |
|---|---|---|---|---|
| D1 Pixel unreachable with the list unfolded | Pixel | phone | `#heightPanelBody` at y 835-905 (cH 70), no body scroll, 50 unseen controls at 390 and 412 | phone390/pixel-unfolded.png |
| D2 Bricks unusable with the list unfolded | Bricks | phone | the body scrolls 0 -> 1874, but only a ~15 px slit shows under the 101 px pinned head: 53 controls never usable (390), 16 (412) | phone390/bricks-unfolded.png |
| D3 Panel heads covered by the tool grid | Vector, Lattice | phone | unfolded: Lattice's Layers/Stamp heads hit `#editorToolbarArtwork`; Vector's + Layer hit by `#toolNode` (412) | phone390/lattice-unfolded.png |
| D4 "Can't scroll when collapsed": NOT reproduced in emulation | all | phone | folded: Bricks body 0 -> 1651 with 0 unseen; Pixel `#heightPanelBody` 0 -> 1203 with 3 unseen (guess: probe artifact); Vector 0 -> 17. Being fixed on branch phone-stack-scroll (ff5805ec). Guess: a real-Chrome-Android touch/overscroll difference. | Fred's .evidence/fred/collapsed.png |

Drawer snap sizes at 390: half has its top at 422 and is 422 tall (the default); full has its top at 101 (743 tall);
peek has its top at 712 (132 tall).

**Total: 36 problems** (toolbar 9, header 3, list 8, panels 12, drawer 4).

## Blocks the decided redesign

Fred's direction:
- every tool goes in the top bar, which is two rows on a phone (tools, then the tool's settings);
- a tool with options gets a corner mark, and tapping it again opens the options;
- the layers box is a tree, feature > layer ONLY: shapes are not tree rows and stay pickable on the canvas. His words:
  "Its not necessary to go to the shape since we can manipulate individually still".
- on a phone the list folds to one row "Feature > Layer" with a Layers button;
- a Properties area goes under the list;
- undo goes in the header.

The code that stands in the way:

1. **Tools are owned by panels, not the top bar.** The tool rows are declared per tab: `toolbarId` / `toolRowId` /
   `peekEssentials` in EDITOR_TABS (editor-tabs.js:28-73), plus SHARED_ART_TOOLS (:27) and SHARED_PEEK_ESSENTIALS
   (:76). The markup is in palette.html: Pixel 3060 `#heightToolsHead`, Bricks 3076 `#editorToolbarBrick`,
   Vector/Lattice 3413-3415 `#editorToolbarArtwork` inside `#artTabsHead`. The top bar (palette.html:1976) is declared
   by EDITOR_TOOL_BAR (editor-tool-bar.js:89) with TOOL_BAR_MAX_ITEMS = 6 (:25). The 11 Vector tools don't fit that
   cap, so the cap needs a second row for tools.
2. **The top bar hides per tab.** TOOLBAR_TOP_GROUPS_BY_TAB (editor-tabs.js:100, :128) drops groups by tab, so the
   two-row bar would not be stable (T3, T4).
3. **There is no "tool has options" model.** Options live in TOOL_PANELS (editor-drawer.js:26), and arming one snaps
   the drawer to peek (:348). The corner mark and options menu need a declared option list per tool in EDITOR_TOOL_BAR.
   The peek snap has to go, or it will hide the new menu as well.
4. **Undo is placed per pointer type.** Coarse pointers get the floating pill (editor.css:166-235) with its no-room
   hide (editor.js:255-275). The header slot already exists (palette.html:1938-1942); on a phone it also has to fit
   ⋮/Cancel/Apply.
5. **The tree depth breaks on the Lattice.** A generated Lattice becomes 3 top-level "lattice" features (FEATURE_TYPES
   lattice, layer-stack.js:244; grouping at :417), and an ungenerated one is typed 'draw'. For feature > layer, Nodes,
   Ties and Rails would have to be one feature's layers. Shapes need no change: the list has no shape rows.
6. **The list rebuilds itself and owns the row actions.** refreshEditorStack clears the list (`innerHTML=''`,
   layer-stack.js:1417) on every change. rowControls (:1375) puts eye/stamp/colour/⋯ on each row, but the decided
   direction moves them into Properties. The phone fold is EDITOR_STACK_LAYOUTS phone `fold:true, maxRows:5` (:1119),
   with the fold tap at :1477-1494; the one-row "Feature > Layer" + Layers button replaces it. Guess: a Properties
   area built inside the list would be wiped on each refresh, so it must sit outside `#editorLayerStackList`.
7. **The panels follow hidden tabs, not the tree.**
   - The hidden header strip `#editorModeTabs` (palette.html:1924) still drives setEditorTab (editor-tabs.js:107-137).
   - ART_TABS (art-tabs.js:17) adds a second tab level inside the panel.
   - Vector's Layers branch (draw-tree.js:21 + `#drawLayerActions`, palette.html:3482) repeats the tree and would
     become a third copy.
8. **The pinned head inside the scroller** (layout-app.css:62-66, `top:-14px; margin:-14px`) exists only to hold the
   tool rows. Once the tools move up it goes away, and so do P2 and D2.

## Quick fixes (no design call)

1. Let the fill-style chips fit: give the editor's `.segmented-group` `height:auto` (the precedent is editor.css:1603
   `.layer-row .segmented-group`) (T5).
2. Add a `:focus-visible` ring to `.tool-btn` (editor.css:62-75 sets `outline:none`) (T7).
3. Raise every editor label to at least 11 px: brick tab labels, Stroke/Color/Style, Size, Grid, Features, the hints
   (T8, P7).
4. On a coarse pointer, pad the `.drawer-branch-caret` and the 13x13 checkboxes to a 28 px hit area (P3, P6).
5. Keep the panel from jumping when the last section ("Size & joint") folds, e.g. a bottom spacer so the scroll
   doesn't clamp (P4).
6. Tablet: give the stack row name `flex:1; min-width:0` so names show before the icons squeeze them (L6).
7. Use a roving tabindex in the list (1 stop per row, arrows inside) so the tools are reachable in a few Tabs (L7).
8. Rebuild the header ⋮ menu on `main/icon-select.js` instead of the hand-built popover (AGENTS §2) (H3).
9. Remove the `top:-14px` clip on the brick tab strip (P2, the clip only; the height is a redesign matter).

## Needs Fred's call

1. When you arm Stripe, Lattice or Shape Lattice on a phone: A) keep dropping the drawer to peek (the tools vanish), or
   B) leave the drawer where it is?
2. A generated Lattice: A) one "Lattice" feature with Nodes, Ties and Rails as its layers, or B) three separate
   features as now?
3. On a phone, when the layer list unfolds: A) float it over the panels (the panels stay put), or B) push the panels
   down as now?
4. After you pick a row in the unfolded list: A) fold the list back (now), or B) keep it open until you tap Layers?
5. Mesh and Frame have no tools: A) keep the top bar's rows anyway (blank) so the canvas never moves, or B) hide the bar
   (now, the canvas jumps 38-48 px)?
6. Vector's own "Layers" fold with + Layer: A) remove it once the tree has + Layer, or B) keep it?
7. The list's heading: A) "Layers", or B) "Features"?
8. The Pixel row has no eye: A) add one like the other rows, or B) keep it without?
