# Easy mode for beginners: design

Status: DESIGN ONLY (2026-12-26). No app code was changed. The mockups are display-only: real app pages with rows hidden in
the page, or plain HTML mock pages. Branch `easy-mode-design`.

What Fred decided while this was written (applied below):
1. Most panels stay. The complex ones get simpler by HIDING settings: one declared tier per control. That is the base.
2. Combined knobs are a second layer, and they are RELATIVE: a knob scales its members from where they are now. Nothing jumps,
   a board's own mix is kept, and it works on any board. Opening a board changes nothing.
3. Layout B (the distinct simplified view) is the pick, IF it maintains itself: generated from the declared tables, no
   hand-kept step list. Not a wizard: "it can just be a menu". Keep B's look (big preview, bottom sheet, big tiles, one knob).
4. Every panel keeps its own tab. The categories are the sidebar's branches, and Surface splits into **Shape** and
   **Texture**, in the full sidebar too. Mesh settings is a feature (Features). Sculpt Bottom moves next to Sculpt Top.
5. Sculpt Top and Bottom become one **Sculpt** panel; the face is picked where you aim. The brush ring shows the face by
   colour plus the face icon, no text.

---

## 1. Recommendation

- **Slice 0, the category split (0.5-1 day):** Surface becomes Shape (Terrain Shape, Flat Border, Sculpt) and Texture
  (Terrain Texture, Anatomy, Plant); Mesh settings moves to Features, after the layer list. It is one edit of
  `SIDEBAR_TABS` and helps the full app on its own (section 6.1).
- **Slice 1, the tier (2-3 days):** one declared `tier` per control, hide-only, with an Easy | Full switch and an inventory
  test that fails on any control with no tier (section 4).
- **Then layout B, generated (5-9 seat-days):** the 5 category tabs on top, one chip per panel, and the real panel body
  hosted in a bottom sheet (desktop: a right column). It reads `SIDEBAR_TABS`, the tier and `EASY_KNOBS`, so a new panel or
  control shows up in easy mode with no easy-mode edit. The relative knobs (section 5) ride in it.
- **The Sculpt merge is its own small slice (1-2 days):** one panel, the face picked per stroke where you aim, the ring
  coloured and marked with the face icon (section 7).

---

## 2. Today's UI, measured

Measured in the real app (headless, fresh board, all branches and sections and sub-folds open,
`tools/repro/easy_mode_inventory.mjs` -> `.evidence/easy-mode-design/inventory.json`). A "setting" is one thing the user sets.
A slider and its number box count as 1, and the stepper's - / + are not counted. 14 sections sit in 4 branches today
(`main/sidebar-tabs.js:21-35`). With everything open, the phone sidebar is **8284 px** tall.

| Rank | Section (declared in) | Settings today | Jargon | A first board needs it? |
|---|---|---|---|---|
| 1 | Terrain Shape `panel-skeleton` (palette html:991-1147) | **15** | Region Scale, Map Zoom, Pan "screens", Offset "fraction", Smoothing Radius | yes: hills, symmetry |
| 2 | Plant `panel-plant` (`main/plant-ui.js:16` PLANT_GROUPS, `core/noise/leaf-veins.js:72-85`) | **13** (style picked) | Main Vein Position/Angle, Fine Mesh | no (optional extra) |
| 3 | Terrain Texture `panel-filter` (html:1150-1234) + Edit Filter tweaks (`core/noise/index.js:109`, 2-4 per filter) | **10** (Smooth Hills) | Fine Scale, Detail Coverage, Empty Zone Detail | yes: the look |
| 4 | Anatomy `panel-anatomy` (`main/anatomy-ui.js:21` ANATOMY_GROUPS, `core/noise/anatomy.js:45-64`) | 10 (style picked) | Rib Prominence, Chest/Belly Offset | no |
| 5 | Wood frame `panel-frame` (html:888-983) | 8 (+4 inset window fields) | Frame bottom (z), Trim offset, Panel lip | yes: shape |
| 6 | View `panel-view` (html:1464) | 5 (+3 decal) | Colour Edges, Fusion colour decal | no |
| 7 | Flat Border `panel-band` (html:1267-1329) | 7 | Feather in / out, Applies to | sometimes |
| 8 | Sculpt Top / Bottom (html:1340, 1402) | 3 each (+5 tools, 3 actions) | Hardness, Noise Scale | no |
| 9 | Stock `panel-stock` (html:708) | 4 | -- | yes: size, depth |
| 10 | Mesh settings, Export, Resolution | 3 each | Orientation Y-up/Z-up, Carve Direction | Export: STL units only |

A beginner's first board needs: Stock (size, depth), Wood frame (template, wood), Terrain Shape (Generate New Seed, symmetry),
Terrain Texture (noise type, how strong), and Download / Save in the header. Everything else is an extra.

Reference shots (today, fresh board):
- `.evidence/easy-mode-design/today_phone.png`. Main app: today, phone 390x844.
- `.evidence/easy-mode-design/today_desktop.png`. Main app: today, desktop 1280x800.

---

## 3. How other tools do it (short; from general knowledge, not re-checked in this session)

- **Photoshop Elements** has Quick / Guided / Expert tabs at the top, all over the same document. It works because the switch
  is always visible and switching loses nothing.
- **Office's simplified ribbon** is a one-line ribbon with a toggle, and the full ribbon is one tap away. It shows that
  hide-only with a visible toggle is enough for most users.
- **Camera apps (Auto / Pro)**: Pro is a tab next to Photo, not a setting. That makes it easy to find and easy to leave.
- **Carbide Create, Vectric, Easel**: the editions (Standard / Pro, Desktop / Pro) gate features by licence. There is no
  in-app easy view, so beginners face the full UI of their edition.
- **What fails:** a mode buried in a settings menu (nobody finds it); a guided flow you cannot leave mid-way (it traps you);
  switching modes that resets values (users lose work, then never switch again).

Lessons applied here: a visible Easy | Full switch; switching is instant and writes nothing; and every hidden setting can be
reached from its own panel.

---

## 4. Base layer: the declared tier (hide-only)

### 4.1 The declaration
- **Controls the modules already build from tables** get a `tier: 'advanced'` field on their row: anatomy rows
  (`core/noise/anatomy.js` ANATOMY_CONTROLS), plant rows (`core/noise/leaf-veins.js`), filter tweaks (each
  `core/noise/<mode>.js` `tweaks`), `main/stl-panel.js` STL_CONTROLS, `main/layer-stack.js` FEATURE_CARD_ROWS, and the brick
  quick rows. These are the same tables that already carry `help` (see `main/control-help.js` header).
- **Hand-written palette controls** get one table keyed by control id, `EASY_TIER` in a new `main/easy-mode.js`. It is built
  the same way as `CONTROL_HELP` (`main/control-help.js:18`): the control's id maps to `'advanced'`.
- **The safe default:** a control that no table names reads as shown. A new control can never vanish from easy mode.
- **The automatic decision:** an inventory test (the `tests/control-help.test.js` pattern) lists every control in the palette
  and in the row tables. It fails when a control has no explicit tier (`'easy'` or `'advanced'`). Whoever adds a control
  therefore makes the call when adding it, and the test, not memory, keeps the tables complete.
- **Sections:** no panel is hidden in slice 1 (Fred: most panels stay). If one should go later, an optional
  `SIDEBAR_SECTION_TIER` sits next to `SIDEBAR_SECTION_FEATURES` (`main/sidebar-tabs.js:39`), as AGENTS.md section 2
  requires.

### 4.2 The mechanism (one)
- `body[data-ui-tier="easy"]` plus one CSS rule hides `[data-tier="advanced"]`.
- One function runs at init (and after the row tables rebuild their panels) and stamps `data-tier` on each control's row. It
  uses the same row lookup the mock used: the control-groups wrapper, else the slider row and its label.
- The mode is stored per device (`localStorage`, `bspline.main.uiTier`, try/catch), the same pattern as the sidebar's open
  branches (`main/sidebar-tabs.js:50`). **It is never stored in the board.** Switching flips one attribute: it is instant and
  writes no setting, so saved boards cannot change and no migration is needed.
- **"N more settings ▸ Show"** sits at the foot of each simplified panel. It shows that panel's advanced rows for the session
  (a class on the panel). This is how a beginner moves up to the full app, one panel at a time.
- **"• N changed"** on that line is DETECTION ONLY: it counts hidden settings that differ from `DEFAULT` (`core/state.js`).
  Nothing is blocked or reset. A beginner who opens a board with hidden tweaks sees that they exist.

### 4.3 The tier, panel by panel (proposal v1)

| Section | Shown in Easy | Hidden (values kept) |
|---|---|---|
| Stock | Width, Height, Carve Depth | Flatten above the stock top |
| Wood frame | Edit frame, Template, Bars on/off, Frame thickness, Wood, Delete frame | Frame bottom (z), Trim offset, Panel lip, Inset window (+4), shape controls |
| Terrain Shape | Flat (no hills), Surface height, Region Scale, Peak Shape, Symmetry | Density, Clustering, Map Zoom, Pan X/Y, Offset X/Y, Smoothing Intensity, Smoothing Radius, Smooth Respects Symmetry, Flat border (old) |
| Terrain Texture | Flat (no texture), Noise Type, Texture Strength, Relief, Fine Scale | Detail Coverage, Empty Zone Detail, Detail Respects Symmetry, Edit Filter (all tweaks), the Flat hint text |
| Anatomy | Style, Amount | Ribs, Rib Angle, Spine, Soft Tissue, Abdomen, Skin Detail, 3 offsets |
| Plant | Style, Amount | Veins group (6), Cells group (3), Follow group (3) |
| Flat Border | On, Strength, Flat width | Applies to, Flat height, Feather in / out |
| Sculpt Top / Bottom | Draw, Smooth, Erase, Brush Size, Strength, Undo/Redo/Clear | Noise, Inflate, Noise Scale |
| View | Environment | Wireframe, Colour Edges, Auto Rebuild, Fusion colour decal |
| Export | STL Units | Orientation, Carve Direction |
| Resolution | Display Resolution | Adaptive, Export-uses-display |
| Mesh settings, Features stack | as today (feature cards: `tier` on FEATURE_CARD_ROWS in a later slice) | -- |

With the knobs of section 5, the Easy column of Terrain Shape swaps Smoothing for the Smoothness knob, Texture swaps Texture
Strength for the Texture knob, and so on (see the mockups).

### 4.4 Risks
- **Saved boards:** none. Nothing is written on switch, open or load. A hidden setting keeps its value and keeps building.
- **Brick matrix and probes** drive controls by id. A hidden control reads as "skipped" (the matrix's missing-control rule).
  The matrix must therefore run in Full. That is already the case if fresh devices start in Full; if they start in Easy, the
  matrix boot must set Full (one line in `tools/brick-matrix/boot.mjs`).
- **Help text:** unchanged. The `?` and the titles stay on the shown rows.
- **Reset (the panel's ↺):** resets every key of the panel, hidden ones included, as today. It should say so in its title in
  easy mode.

---

## 5. Second layer: relative combined knobs

One table, `EASY_KNOBS`, read by one knob mechanism. In easy mode, a knob replaces its members' rows.

### 5.1 Behaviour (the same for every knob)
- **Position.** The slider runs t = -1..+1, with a centre tick. **At rest it shows 100%** (centre). During a drag the readout
  shows the factor f = 2^t, so 50%..200% per drag.
- **Members scale from their values at pointerdown** (p0), never tick by tick, so nothing drifts:
  - multiplicative member: p = p0 x f;
  - additive member (one whose default is 0, where multiplying does nothing): p = p0 + t x span, with span declared per member.
- **It re-centres to 100% on release.** Each drag is a fresh nudge, and repeated drags compound. The knob shows no number that
  could disagree with the board, so it needs no "custom" state (the "custom knob" problem is gone).
- **At a range end:** a member that reaches the end of its own slider's existing range (the min/max its slider already has)
  stops there. The other members keep scaling. The readout notes it, e.g. "Vein Height at max". **No new clamp:** the limit
  is the member's existing slider range. A member that was typed outside its slider range is left as typed: the knob does not
  move it further out and does not pull it in. A member at 0 under multiplication stays 0. That is the board's own mix, kept.
  If every member is 0, a detection-only hint says "no effect at 0".
- **Undo:** one drag = one undo step, coalesced from pointerdown to pointerup through `scheduleUndoSnapshot`
  (`core/history.js:320`), as slider drags are. Each stepper `-`/`+` tap = ±10%, one step each.
- **Rebuild:** the same as a slider (live under Auto Rebuild; the loading card for long work).
- **Saved boards:** the knob has no value of its own. It writes only its members' own P keys, so a saved board holds plain
  params. Opening a board changes nothing.
- **Gamepad:** the D-pad's slider step (`core/gamepad-map.js:43-44` navLeft / navRight, "a slider / number: step down/up")
  works on a focused knob as ±10% per press, re-centred, one undo step per press (held repeat coalesced).
- **ESP board:** nothing to sync. The knob is not a param. The board's layer list lands on the panel as today.

### 5.2 The five knobs (members from `core/state.js` DEFAULT; ranges from each member's existing slider)

| Knob | Panel | Members (DEFAULT, slider range) | Scaling |
|---|---|---|---|
| **Texture** | Terrain Texture | `textureStrength` (1, 0..20, state.js:237), `detailStrength` (0.25, 0..1, state.js:233) | both x f |
| **Smoothness** | Terrain Shape | `smoothIntensity` (0, 0..1, state.js:58), `smoothRadius` (1.2, 0.1..20, state.js:59) | intensity **additive**, span 0.5 (+0.5 at +100%); radius x f |
| **Body relief** | Anatomy | `anatomyRibs`, `anatomySoftTissue`, `anatomyAbdomen`, `anatomySkinDetail`, `anatomySpine` (state.js:281-286; ranges `core/noise/anatomy.js:45-55`) | all x f |
| **Leaf relief** | Plant | `plantVeinHeight` (1, 0..2), `plantCellWalls` (1, 0..3), `plantFineMesh` (1, 0..3) (state.js:296-302) | all x f |
| **Border width** | Flat Border | `bandWidthIn` (0.5, 0..4), `bandInnerFeatherIn` (1, 0..6), `bandOuterFeatherIn` (0.25, 0..6) (state.js:379-381) | all x f |

Declared shape, one row per knob (illustration):
`{ id: 'texture', panel: 'panel-filter', after: 'noiseType', label: 'Texture', members: [{ key: 'textureStrength', scale: 'mul' }, { key: 'detailStrength', scale: 'mul' }] }`
plus `{ key: 'smoothIntensity', scale: 'add', span: 0.5 }`. The members' ranges are read from their own sliders, never
retyped.

Tests: one knob drag writes exactly its members (a P diff); a knob at rest writes nothing; one drag = one undo step; a member
at its range end stops while the others move; switching mode leaves a hashed P unchanged.

---

## 6. Layout options (A was the cheapest; Fred picked B, generated)

### A. Same sidebar, simplified panels (tier + knobs)
What the beginner sees: today's app with an Easy | Full switch above Generate New Seed, and shorter panels. Each panel ends
with "N more settings ▸ Show".

- `.evidence/easy-mode-design/A_phone_terrain-shape.png`. Main app: Terrain Shape, phone, today (15) vs Easy (6, with the
  Smoothness knob mid-drag at 130%, showing the additive member).
- `.evidence/easy-mode-design/A_phone_terrain-texture.png`. Main app: Terrain Texture, phone, today (10) vs Easy (5, with the
  Texture knob at rest at 100%; the "1 changed" dot is illustrative).
- `.evidence/easy-mode-design/A_phone_plant.png`. Main app: Plant (Maple), phone, today (13) vs Easy (3, with the Leaf relief
  knob).
- `.evidence/easy-mode-design/A_desktop_three-panels.png`. Main app: desktop sidebar column, the three panels, today vs Easy.
- `.evidence/easy-mode-design/A_phone_window.png` and `A_desktop_window.png`. Main app: the full window in Easy.

Cost: **low.** Hide-only takes about 1-2 seat-days: the tier table, one stamping function plus CSS, the switch, the "more"
line, the detection dot, the inventory test. Knobs add about 1-2 days: one mechanism, `EASY_KNOBS`, undo coalescing, tests.
Upkeep: one tier entry per new control, enforced by the test. **This is the cheapest layout with hide-only.**

### B. A distinct simplified view, generated from the tables (the pick)
What the beginner sees: a big preview; on top, **5 category tabs** (Board, Shape, Texture, Features, Output) in the
categories' declared colours; under them a row of **panel chips**, one per panel of that category; under that, a **bottom
sheet** with the open panel in easy tier: picture tiles for pickers and one relative knob where declared. It is a menu, not a
wizard: no Next / Back, any tab in any order. The Easy | Full switch sits in the header. On desktop the preview takes the
left and the tabs, chips and the sheet are a right column.

- `.evidence/easy-mode-design/B_phone.png`. Main app: Easy layout B, phone 390x844 (Board > Wood frame; Texture > Terrain
  Texture). The 5 tabs fit at 390 px.
- `.evidence/easy-mode-design/B_desktop.png`. Main app: Easy layout B, desktop 1280x800.

#### B.1 What is generated, from what
| On screen | Read from (already declared) | Easy-mode table needed? |
|---|---|---|
| Category tabs: label, colour, icon, order | `SIDEBAR_TABS` branches (`main/sidebar-tabs.js:21-35`), `SECTION_THEMES` / `SECTION_ICONS` (`main/section-themes.js`) | no |
| Panel chips: label, icon, order | each branch's `sections` (`branchSections`, `main/sidebar-tabs.js:41`) | no |
| Sheet content | the REAL panel body, hosted (moved, not copied) like the Features card hosts parked bodies (`main/layer-stack.js` HOSTED) | no |
| Which rows show | the tier (section 4) | no (the tier is shared with A) |
| Knobs | `EASY_KNOBS` (section 5) | it is the knob table itself |
| Pickers as big tiles | any control already built with `mountIconSelect` / `mountIconGrid` renders at `PICKER_TILE` size | no |
| Noise Type tiles | a new picture picker on `#noiseType` (today a plain select, `main/main.js:141`), thumbnails generated (B.3) | no |

One optional table, `EASY_PANEL_OVERRIDES` (section key -> { hidden?, order?, label? }), for the rare panel that should read
differently in easy mode. It starts empty. The Features chip opens the layer list as today (its cards already host their
panels).

#### B.2 What happens when someone adds something (no easy-mode edit)
| Added | Shows in easy mode as | Who decides |
|---|---|---|
| A new panel in `SIDEBAR_TABS` | a chip in its category | the branch it is declared in |
| A new control | shown, until its tier says otherwise | the inventory test forces the tier at add time |
| A new row-table control (anatomy, plant, tweaks, STL, feature cards) | same, through the row's `tier` field | same test |
| A new filter | a tile, once its thumbnail is generated | the freshness test fails until it is |
| A new category | a tab | `SIDEBAR_TABS` |

#### B.3 Tests that keep it automatic
- **Tier inventory:** every control in the palette and the row tables has an explicit tier (section 4.1).
- **Generation:** the tabs equal `SIDEBAR_TABS` minus overrides, in order; every section key is reachable as a chip.
- **Thumbnail freshness:** a filter-thumbnail manifest hashed from each filter's declared defaults, regenerated by a tool
  (the `gen_brick_icons` / brick-icons-fresh pattern). A new or changed filter fails the test until regenerated.
- **No writes:** switching Easy <-> Full and opening any chip leaves a hashed `P` identical.
- **Hosting round trip:** every hosted body returns to its sidebar home on switching back (ids still unique in the page).
- **Matrix:** one small `easy` group (390 px): open each tab and chip, check 28 px targets, check the loading card on a long
  rebuild.

#### B.4 Slices, cost, risk
| Slice | What | Seat-days |
|---|---|---|
| 0 | category split (section 6.1) | 0.5-1 |
| 1 | tier + switch + inventory test (section 4) | 2-3 |
| 2 | B shell on phone: tabs, chips, sheet hosting, overrides table, generation tests | 3-5 |
| 2b | Noise Type picture picker + thumbnail tool + freshness test (also useful in Full) | 1-2 |
| 3 | relative knobs (section 5) | 2-3 |
| 4 | B on desktop (right column; same generation) | 1-2 |

B itself (2 + 2b + 4) is about **5-9 seat-days**, down from 1.5-3 weeks for the earlier step-based B: the step list, its
upkeep and the Next / Back flow are gone. Risks: hosting moves real nodes (listeners stay on them, but code that looks
panels up by parent must not assume the sidebar; the hosting test covers it); the ESP board root menu reads the branches and
must fit 5 rows (not checked).

### C. Mix: B on phone, A on desktop
With B generated, C costs B minus slice 4, plus A's "N more settings" line on desktop. It is only worth it if the desktop
should look exactly like today in Easy. Since B's desktop column is cheap now (slice 4), B on both is simpler to test.

### 6.1 Categories: Surface splits into Shape and Texture (both views)

| Branch id | Label | Panels, in order |
|---|---|---|
| `board` | Board | Stock, Wood frame |
| `shape` (new) | Shape | Terrain Shape, Flat Border, Sculpt (Top + Bottom, section 7; until then Sculpt Top then Sculpt Bottom) |
| `surface` (kept) | **Texture** | Terrain Texture, Anatomy, Plant |
| `layers` | Features | the layer list, then Mesh settings |
| `output` | Output | View, Export, Resolution |

- **Mesh settings -> Features** (Fred: "isn't it a feature?"): it holds the global settings of the Mesh layers, whose cards
  already sit in the Features list (`main/sidebar-tabs.js:24`).
- **Sculpt Bottom -> Shape, right after Sculpt Top.** Its current place is only reasoning in the comment ("Sculpt bottom (the
  back) follows it as it followed Thicken", `main/sidebar-tabs.js:32`). No code depends on it: the Back = Flat greying
  (`main/back-flat-ui.js`, row `sculptBottom`) finds its row by data attribute, wherever the panel is.
- **The `surface` id is kept and relabelled Texture**, so a device's saved open set, `SIDEBAR_TAB_ALIASES` (`decor` ->
  `surface`), `SIDEBAR_UNLISTED_TAB` and `sidebarTab_surface` in the matrix keep working. Only `shape` is new.
- **A device's saved open set** has no `shape` yet: one declared field on the new branch, `splitFrom: 'surface'`, read by
  `initialOpenBranches`, opens Shape when Surface was open. `SIDEBAR_DEFAULT_OPEN` becomes `['board','shape','surface','layers']`.
  This is device UI state, not the board: saved boards are untouched.

Readers of the branch ids (to update or check):
| Reader | What changes |
|---|---|
| `main/sidebar-tabs.js` | the table, `splitFrom`, default open |
| `main/esp-panel-menu.js:139,146`, `main/esp-panel.js:776` | automatic (reads the branches); check the root menu fits 5 rows |
| `main/gamepad-input.js:100` | automatic |
| `main/job-timeline-open.js:20` | none (opens by section key) |
| `main/sidebar-layout.js` (multi-column) | check the column split with 5 branches |
| `tools/brick-matrix/groups/layout.mjs:127` | automatic |
| `tools/brick-matrix/groups/blind.mjs:42,45` | the smoothing row's branch becomes `shape` |
| `tools/brick-matrix/groups/texture-relief.mjs:39,98,105` | none (`surface` is still Texture) |
| `tools/brick-matrix/groups/clip-stock-top.mjs:10` | none (`board`) |
| `tests/sidebar-tabs.test.js` (~30 refs), `tests/esp-panel.test.js:67,1326`, `tests/esp-panel-editor.test.js:54` | expected section lists |
| older `tools/repro` probes | historic; not updated |

---

## 7. Sculpt: one panel, the face picked where you aim

### 7.1 What the code does today (verified)
- **Sculpt Top moves the back too.** The top sculpt (`preDelta`) is added to the top heights at rebuild
  (`core/engine/rebuild.js:339-340`; the stroke fast path at `:301-302`). The back is the Thicken offset of those heights
  unless Back is locked (`backHeights`) or a Mesh layer feeds it (`backFrom`) (`core/engine/build-thicken-data.js:27-28,78`).
  So with Thickness on and Back = Shell, a top stroke moves the underside as well.
- **Sculpt Bottom moves the back only.** `postDelta` is added only to the offset points
  (`core/engine/build-thicken-data.js:188`). With Back = Flat it does nothing, and the panel is greyed by `main/back-flat-ui.js`.
- **The brush has no real mesh hit.** `_raycast` (`core/preview/sculpt-controller.js:293-313`) intersects a horizontal plane
  at the last hit height, maps it to a grid cell and reads the top height. The face comes from `P.activeSculptLayer`, set by
  the panel's tool buttons (`main/ui-bindings.js:91-92`). The Bottom hover overlay uses the offset z (`:476-478`).
- **The two panels match one to one:** Draw / Smooth / Noise / Inflate, Erase, Brush Size, Strength (Hardness), Noise Scale,
  Respect symmetry, Undo / Redo / Clear. Only their defaults differ (radius 2.0 vs 1.0, strength 0.03 vs 0.008,
  `core/state.js:348-359`), plus the Top job lock (`data-job-lock="sculptTop"`) and the Bottom Back = Flat greying.

### 7.2 The merged panel
- One **Sculpt** section in Shape. Its header icon and colour are Sculpt Top's.
- A **Face** switch at the top: **[Top · back follows | Back only]**, and one line under it that states the asymmetry:
  - Top: "shapes the board. While Thickness is on (Back = Shell) the back follows the top, so the underside moves too."
  - Back only: "shapes the underside, the top stays. Needs Thickness on, Back = Shell (Features › Thicken)."
- **One declared face table** binds each shown control to its two stored params:
  `SCULPT_FACE_BINDINGS = { radius: { top: 'sculptTopRadius', bot: 'sculptBotRadius' }, strength: {...}, mode: {...}, ... }`.
  The rows show the selected face's values. **The stored params stay separate**, so saved boards, the rebuild digest
  (`core/engine/rebuild.js:64-66,119`) and the job timeline are unchanged, and no migration is needed. Each face keeps its
  own defaults (0.03 vs 0.008) and its own undo / clear.
- **The face switch writes `P.activeSculptLayer`**, which is already left out of saved boards
  (`main/snapshot-manager.js:72,77`).
- **Job lock per face:** the `sculptTop` step (`core/job-timeline.js:61`, `readOnly: 'section'`) must lock only the Top face,
  not the whole merged section. That is a small change to how the lock reads the section (lock by face, through the binding
  table).
- **Back = Flat** greys only the Back face (the `sculptBottom` row moves to the face switch's Back side).
- **Is one panel more confusing than two?** No, if the switch says "back follows": today's two panels hide the asymmetry
  just as well (nothing says Top moves the back). The merge puts the rule where the user chooses.
- How the user sees that a top stroke moved the back: orbit below. The view from below shows the back shell inside the frame
  (`docs/design/easy-mode-mock/assets/view_below.png`).

Mocks (real app, rows moved in the page, display only, `tools/repro/easy_mode_mock_sculpt.mjs`):
- `.evidence/easy-mode-design/S_phone_sculpt.png`. Main app: phone 390 px, today's two panels vs merged (Top) vs merged (Back
  only).
- `.evidence/easy-mode-design/S_desktop_sculpt.png`. Main app: desktop sidebar column, the same three.

### 7.3 How the face is picked
| Option | How | For | Against |
|---|---|---|---|
| A. Manual | the Face switch only | simplest; same as today | users must remember to switch before turning the board |
| B. Camera follows | the face flips when the camera goes below the board | no switch to touch | the state changes on a mere orbit, and a stroke near the edge-on angle can go to the wrong face |
| **C. Aim on the model** (recommended) | at pointerdown, the ray's direction picks the face: looking down (dir.z < 0) paints Top, looking up paints Back. **Locked for the whole stroke.** Side-on (|dir.z| small) or in 2D falls back to the switch | you paint what you see; no hidden state change | needs the switch as fallback; a real mesh hit would be better later |

C fits the code: `_raycast` already builds the ray (`raycaster.ray.direction`), so the face is a sign test at stroke start;
the Bottom overlay path already exists. The switch shows the face the next stroke will paint and follows the last stroke.

### 7.4 The brush ring shows the face (colour + icon, no text)
- The ring takes the face's declared stripe colour (`SECTION_THEMES` 'sculpt-top' hue 320, 'sculpt-bot' hue 295,
  `main/section-themes.js:26,29`, through the theme's stripe rule), and a small face icon at its edge: the same glyphs as
  the panel headers (`lib('sculpt-top')`, `lib('sculpt-bottom')`, `main/section-themes.js:51`). The Face switch wears the
  same colours and icons.
- **Measured on the real renders** (WCAG contrast, the two stripe colours vs pixels of `view_above.png` / `view_below.png`):
  2.1-2.7:1 on dark wood, 2.9-3.4:1 on light wood, about **1.2:1 on mid-tones**; Top vs Back is **1.02:1** (same lightness,
  only 25° of hue apart). So: a **white halo** around the ring (white vs either colour is 4.4:1), and **the icon carries the
  face**, not the colour.
- `.evidence/easy-mode-design/S_ring.png`. Main app: 3D view from above (Top ring + Sculpt Top icon) and from below (Back
  ring + Sculpt Bottom icon), with the switch in the same colours.

Cost: about **1-2 seat-days** (the binding table, the face switch, the per-face lock, option C, the ring + icon, tests:
the face table covers every control of both old panels; a stroke from below writes `postDelta` only; switching face
writes nothing).

Readers of the two panel ids and the sculpt params (to update or check): `bspline_gen_palette.html` (the two panels),
`main/sidebar-tabs.js`, `main/section-themes.js`, `main/ui-bindings.js:91-126`, `main/param-manager.js:61-64,110`,
`main/global-events.js:90-91` (clear top / bottom), `main/back-flat-ui.js:21`, `main/control-help.js` (Hardness help, both),
`main/formula-fields.js`, `core/job-timeline.js:61`, `core/sculpt-interaction.js`, `core/state.js`; tests: back-flat-ui,
control-help, editor-icons-build, feature-icons, formula-fields-f15, formula, labels-units, layer-stack, panel-reset,
rebuild-input-digest, sidebar-tabs, snapshot-manager, ui-icons. No brick-matrix group refers to them.

---

## 8. Slices, in order

| # | Slice | Seat-days | Ships alone? |
|---|---|---|---|
| 0 | Category split: Shape / Texture, Mesh -> Features, Sculpt Bottom next to Top (6.1) | 0.5-1 | yes, full app |
| 0b | One Sculpt panel, face per stroke (option C), ring colour + icon (7) | 1-2 | yes, full app |
| 1 | Tier + Easy \| Full switch + inventory test + P-hash pin (4) | 2-3 | yes (easy = the sidebar, trimmed) |
| 2 | B shell on phone, generated (B.1-B.3) | 3-5 | yes |
| 2b | Noise Type picture picker + thumbnails + freshness test | 1-2 | yes, full app too |
| 3 | Relative knobs, `EASY_KNOBS` (5) | 2-3 | yes |
| 4 | B on desktop | 1-2 | yes |

Total about 11-18 seat-days. Every slice writes no board setting on switch or open; the ones that move panels change device
UI state only.

---

## 9. Questions for Fred (A/B)

1. A fresh device (a new visitor) starts in: **A)** Easy, or **B)** Full (Easy is opt-in)? Existing devices keep what they
   have. (If "Easy" earlier answered this, it is A.)
2. Picking the sculpt face: **A)** the switch only, **B)** the camera decides, or **C)** where you aim, per stroke, the switch
   as fallback (recommended)?
3. Sculpt: **A)** one panel with the face switch (recommended), or **B)** keep two panels (still both in Shape)?
4. The Back ring: **A)** the declared sculpt-bot colour + its icon + a white halo (as mocked; the colours alone are too
   close), or **B)** also a dashed ring for Back, so it reads without the icon?

---

## 10. Not verified

- The knob formulas were not run against the engine (there is no app code). The members' slider ranges come from the markup
  and the declared rows.
- The counts were measured on Smooth Hills (2 Edit Filter tweaks; other filters have up to 4), Maple (Plant) and the first
  Anatomy style.
- The "1 changed" dot in the Texture mock is illustrative: a fresh board has no hidden setting changed.
- The layout-B thumbnails are filter-lab renders (texture only, 4x6 in, seed 42), not app boards. The B mock's colours
  approximate the theme tokens from the declared hues.
- The ring contrast was measured on two renders of one board (one terrain, one wood colour), not on every wood.
- The ring in `S_ring.png` is drawn over a real render, not by the app; option C was not prototyped.
- The ESP board root menu with 5 branches, and `main/sidebar-layout.js`'s multi-column split with 5, were not checked.
- The comparable-tools notes are from general knowledge, not checked in this session.
- No vitest was run: there is no code change, only design and mock tooling.

## 11. Files
- `tools/repro/easy_mode_inventory.mjs`: the inventory and the today shots.
- `tools/repro/easy_mode_mock_a.mjs`: the layout A mocks in the real app (display only), and the frame icons.
- `tools/repro/easy_mode_mock_sculpt.mjs`: the Sculpt panel mocks in the real app (display only).
- `tools/repro/easy_mode_board_views.mjs`: the 3D views from above and below (`docs/design/easy-mode-mock/assets/view_*.png`).
- `docs/design/easy-mode-mock/build_mock_b.py`: the layout B mock pages; `build_mock_ring.py`: the brush-ring mock (icons
  inlined from `vendor/icon-backup.js`, no .svg files); `composite.py` builds the captioned composites.
- `.evidence/easy-mode-design/*.png`, `inventory.json`, `mock-a-report.json`.
  - These sit in `.evidence/`, not `shots/`: `shots/` is gitignored (`.gitignore:108`), and `.evidence/` is where the repo
    keeps tracked evidence.
