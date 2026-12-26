# Easy mode for beginners: design

Status: DESIGN ONLY (2026-12-26). No app code was changed. The mockups are display-only: real app pages with rows hidden in
the page, or plain HTML mock pages. Branch `easy-mode-design`.

What Fred decided while this was written (applied below):
1. Most panels stay. The complex ones get simpler by HIDING settings: one declared tier per control. That is the base and the
   first slice.
2. Combined knobs are a second layer, and they are RELATIVE: a knob scales its members from where they are now. Nothing jumps,
   a board's own mix is kept, and it works on any board. Opening a board changes nothing.
3. Compare the layouts: A) the same sidebar with simplified panels, B) a distinct simplified UI, C) a mix.

---

## 1. Recommendation

- **Build layout A, hide-only, first.** Add one `tier` declaration per control. Easy mode hides the `advanced` tier, with an
  Easy | Full switch and a per-panel "N more settings ▸ Show" line. Values are never rewritten. This is by far the cheapest
  layout.
- **Second slice: two relative knobs**, Texture and Smoothness, from one declared `EASY_KNOBS` table. Then add Body, Leaf and
  Border width.
- **Layout B (a distinct view with big tiles and steps) comes later, if at all.** One piece of it is cheap and useful in both
  layouts: a picture picker for Noise Type (`mountIconSelect` with filter thumbnails).

---

## 2. Today's UI, measured

Measured in the real app (headless, fresh board, all branches and sections and sub-folds open,
`tools/repro/easy_mode_inventory.mjs` -> `.evidence/easy-mode-design/inventory.json`). A "setting" is one thing the user sets.
A slider and its number box count as 1, and the stepper's - / + are not counted. 14 sections sit in 4 branches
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

## 6. Layout options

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

### B. A distinct simplified view (same state, same tables)
What the beginner sees: a bigger preview, a row of step chips (Size, Frame, Texture, Hills, Extras, Save), and, on phone, a
bottom sheet with picture tiles (filter thumbnails, frame-template icons from `editor/frame-template-icon.js`), one or two
knobs, and one primary action ("Next ›"). On desktop the steps are cards on the right.

- `.evidence/easy-mode-design/B_phone.png`. Main app: Easy layout B, phone 390x844 (Frame step, Texture step).
- `.evidence/easy-mode-design/B_desktop.png`. Main app: Easy layout B, desktop 1280x800.

How it stays one app:
- The steps are a declared `EASY_STEPS` table (step -> its sections / control ids / knobs).
- The sheet HOSTS the real control rows, the way the Features card hosts parked panel bodies today (`main/layer-stack.js:495`
  HOSTED). One control can sit in two places with no duplicate.
- Pickers use `mountIconGrid` / `PICKER_TILE`.
- Frame families only mark or order the fitting templates (AGENTS.md section 5).
- Switching is instant (the host moves the rows back).

Cost: **high**, about 1.5-3 weeks. It needs:
- a new shell (steps, sheet, desktop cards);
- a filter-thumbnail pipeline, like `gen_brick_icons` (regenerated when a filter changes);
- phone audits (28 px targets, the loading card);
- a matrix group for the easy view.

Upkeep: every new feature needs a step placement and maybe a thumbnail, and every UI change is checked in two layouts.

### C. Mix: B on phone, A on desktop
Cost: roughly B plus A. The phone shell is the expensive part, and it adds the most QA (two layouts on two form factors). It
only pays off if the phone is where beginners start.

**Cheapest with hide-only: A.** B's picture picker for Noise Type can be added to A on its own, without B's shell.

---

## 7. Smallest useful first slice

1. Add the `EASY_TIER` table plus `tier` fields for Terrain Shape, Terrain Texture and Plant (the three most complex panels),
   and the inventory test (it fails on a control with no tier).
2. Add the Easy | Full switch, stored per device.
3. Add the "N more settings ▸ Show" line, plus the detection-only "• N changed".
4. Add a P-hash pin test: switching mode leaves the board's settings identical.

Then the other panels' tiers, then the Texture and Smoothness knobs.

---

## 8. Questions for Fred (A/B)

1. Where does the Easy | Full switch live: **A)** on top of the sidebar above Generate (always visible, one extra row on
   phone), or **B)** in Settings > General?
2. A fresh device (a new visitor) starts in: **A)** Easy, or **B)** Full (Easy is opt-in)? Existing devices stay as they are.
3. Each simplified panel's "N more settings ▸ Show": **A)** keep it (shows that panel's hidden rows), or **B)** no, only the
   global switch?
4. Layout: **A)** the same sidebar, simplified (cheapest), or **B)** a distinct simplified view (or C: B on phone only)?

---

## 9. Not verified

- The knob formulas were not run against the engine (there is no app code). The members' slider ranges come from the markup
  and the declared rows.
- The counts were measured on Smooth Hills (2 Edit Filter tweaks; other filters have up to 4), Maple (Plant) and the first
  Anatomy style.
- The "1 changed" dot in the Texture mock is illustrative: a fresh board has no hidden setting changed.
- The layout-B thumbnails are filter-lab renders (texture only, 4x6 in, seed 42), not app boards.
- The comparable-tools notes are from general knowledge, not checked in this session.
- No vitest was run: there is no code change, only design and mock tooling.

## 10. Files
- `tools/repro/easy_mode_inventory.mjs`: the inventory and the today shots.
- `tools/repro/easy_mode_mock_a.mjs`: the layout A mocks in the real app (display only), and the frame icons.
- `docs/design/easy-mode-mock/build_mock_b.py`: the layout B mock pages; `composite.py` builds the captioned composites.
- `.evidence/easy-mode-design/*.png`, `inventory.json`, `mock-a-report.json`.
  - These sit in `.evidence/`, not `shots/`: `shots/` is gitignored (`.gitignore:108`), and `.evidence/` is where the repo
    keeps tracked evidence.
