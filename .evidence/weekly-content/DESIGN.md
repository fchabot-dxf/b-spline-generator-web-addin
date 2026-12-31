# Weekly boards: content (Vector / Pixel / Mesh) and "everything the app can do"

Design for the review; nothing is picked at random yet. Fred's rules (2026-12-30): every board has a Vector, Pixel or Mesh
feature, or a combination, rarely none; bricks are the generator's call; the generator can reach everything the app offers,
and his rules file switches things on and off ("we just turn them off for now"); no Plot.

## 1. Decisions (proposed)

1. **Content comes from the app's own libraries, through the app's own code paths.** Six ways today, declared as ONE table
   (`tools/weekly-boards/recipes.js` `CONTENT`) and applied by one page-side mechanism (`harness.mjs` `CONTENT_APPLIERS`):

   | id | kind | what | app path |
   |---|---|---|---|
   | pixel-emoji | Pixel | a Noto emoji picture, brightness = height | icon library pick: `placeHeightIcon` -> `burnLibraryIcon` |
   | pixel-stamp | Pixel | one stamp shape (star, heart, crescent, hexagon, lozenge, triangle, cross, donut) | '+ Pixel', then the Stamp tool: `stampHeight` |
   | pixel-text | Pixel | a word | the Pixel Text tool's bake: `placeHeightText` |
   | vector-shape | Vector | a stamp shape's declared outline as a path | '+ Vector', then the SVG import: `importSvgIntoLayer` |
   | vector-emoji | Vector | a Noto emoji's shapes, carved as its silhouette | '+ Vector', an emoji text, then 'Burn in as Vector' (Noto) |
   | vector-text | Vector | a word in an editor font | '+ Vector', then the SVG import of a `<text>` |
   | mesh-library | Mesh | a library model | **not usable yet** (see 6) |

2. **Where it goes is computed, not guessed** (`placement.js`): the frame opening is the app's own inner bar edge
   (`frameInnerProfile`, the edge the 3D bars draw), moved in by the brick frame's band widths and a 0.15 in margin. The item
   sits in the largest circle that fits there: the whole opening (`centre`) or one half (`upper` / `lower`: an hourglass's
   two chambers). Its box diagonal = `scale` x that circle (0.85 default), so it never touches the bars or the bricks, on any
   template, size or brick frame. The place is written into the recipe (`at`, `sizeIn`): an edit is a changed number.
3. **Combination = different kinds in different spots** (e.g. a Vector emoji in the upper chamber, a Pixel word in the lower).
   Two items never share a spot.
4. **Readability is measured, not eyeballed.** Each item's build records what it changed in the heights: its footprint
   (cells it moved by more than 0.01 in), its signal (95th percentile of the change), the hills under it (range) and the grain
   under it (range left after the best plane: what a flat emboss removes). `signal / grain` and `signal / hills` decide the
   defaults below once the sample sheet is back.
5. **Taste: curated, themed, not random.** Emoji come from a short curated list per hills filter (`CONTENT_THEMES`: reef ->
   fish, octopus, crab; moon -> rocket, crescent; dunes -> camel, cactus...; every one checked against the app's emoji index).
   One strong silhouette, no faces, flags or ZWJ joins. Shapes: the Stamp's own list minus the plain dot / square.
6. **Mesh stays declared but off.** The app's Mesh libraries (Smithsonian, SMK) are online downloads and the repo bundles no
   model. Two ways to turn it on later: a small curated folder of models Fred owns / CC0 in the repo, or the generator
   fetching a library model in Node and serving it to the page (the firewall blocks HeadlessChrome on the Smithsonian).
7. **Captions name the content first**: "Hourglass with a fish emoji in Pixel and coral reef hills", "Trapezoid with a
   crescent in Vector...", "...the word OAK in Pixel...". A board without content reads exactly as before.

## 2. What is good for a carving

- **Pixel emoji**: shading becomes relief (white = 0.25 in up, dark less). Best for round, chunky subjects (fish, owl, cat,
  mushroom). Thin details vanish at preview resolution (0.1 in grid); at full resolution they hold to about 0.1 in.
- **Vector emoji**: the silhouette only (every shape of the picture is one mask), carved with the layer's V-bit profile
  (0.25 in). Crisp edges, no inner detail: good for leaf, star, crescent, fish; poor for faces.
- **Stamps**: very clean. The Stamp's default height is tiny (0.05 in), so a weekly stamp sets its own brush
  (`amountIn` 0.25, `hardness` 0.9); candidate E shows it.
- **Words**: Pixel text bakes this device's font; Vector text keeps the font name (Georgia on the overnight PC). Words need a
  curated list (theme words: OAK, SEA, MOON...). Proposed **off** until Fred wants words.

## 3. Content vs hills (the swamp question)

The hills go up to the carve depth (1.25 in); content is 0.25 in. A new layer already sits **Smooth** (on the hills' shape,
without their grain, and Cover hides features under it), so the grain should not swamp it, but steep hills under a small item
can. The three "Sits on the board" chips are the levers: Smooth (default), Flat emboss (one level plane: the clearest),
Textured (integrates, may disappear). Candidates A / B / C are the same board in each seat, D the same emoji in Vector.
Proposed defaults after the numbers: Smooth when `signal / grain` >= 2, else Flat emboss; Textured never by default.

## 4. Everything the app can do, switched by Fred's rules

The option space is read from the app's declared tables, never a parallel hand list, so a new app feature shows up by itself:

| area | source table | default |
|---|---|---|
| feature types | `FEATURE_ADD_TYPES` (brick, draw, lattice, height, stl) + Plot when it ships | Vector on, Pixel on, Bricks on (free), Lattice off, Mesh off, Plot never |
| content | `CONTENT` (above) | pixel-emoji, pixel-stamp, vector-shape, vector-emoji on; words off; mesh off |
| feature settings | `FEATURE_CARD_ROWS` (relief, strength, seat, follow, texture, zOffset, soften, over, ground) | seat varied (per 3); relief Raised; the rest at the app's defaults |
| Pixel tools | `HEIGHT_CONTROLS`, `BRUSH_TIPS` / `STAMP_SHAPES` | stamp height / hardness fixed (0.25 / 0.9) |
| emoji | the icon library index (`data/emoji-index.json`) narrowed by `CONTENT_THEMES` | curated themes |
| bricks | `BRICK_PATTERNS`, `FRAME_PICKER`, `BRICK_SETS`, `BRICK_FINISHES`, `QUOIN_TYPES`, `ENGINE_OPTIONS` | as today |
| terrain | `NoiseList` + each filter's own `tweaks` table, `ANATOMY_TYPES`, `PLANT_TYPES`, `TEXTURE_SYMMETRY` | filters / symmetry / anatomy / plant as today; filter tweaks at their defaults |
| board keys | `core/state.js` `DEFAULT` (132 keys) | each key classed vary / fixed / output-only; machine and export keys never varied |

**rules.json shape** (generic; today's fields keep working):

```json
"features": { "only": [], "prefer": [], "never": ["plot"],
              "on": { "vector": true, "pixel": true, "brick": true, "lattice": false, "mesh": false } },
"content":  { "needOneOf": ["vector", "pixel", "mesh"], "combinations": true, "noneChance": "rare", "bricks": "free",
              "on": { "pixel-emoji": true, "pixel-stamp": true, "pixel-text": false,
                      "vector-shape": true, "vector-emoji": true, "vector-text": false } },
"settings": { "pixel.seat": { "only": ["smooth", "flat"] }, "terrain.noiseType": { "never": [] } }
```

An absent field = today's behaviour (no content): an old rules file makes the same recipes (pinned by a hash test).
**Completeness test**: every `FEATURE_ADD_TYPES` id, `CONTENT` row, `FEATURE_CARD_ROWS` row, `NoiseList` id and `DEFAULT` key
must be classed in the catalogue; a new one fails the test until it is classed, so nothing is silently missed.

## 5. The candidates sheet (built on a test node)

`node tools/weekly-boards/samples.mjs --out <dir>` builds 9 boards (preview quality) and writes `contact.png`, `review.html`
and `measures.json`:

| # | candidate |
|---|---|
| A | Pixel emoji (fish), centrepiece, Smooth |
| B | the same, Flat emboss |
| C | the same, Textured |
| D | the same fish in Vector (silhouette) |
| E | Pixel stamp star, 0.25 in, hard edge (Flask) |
| F | Vector crescent (Trapezoid, moon hills) |
| G | two kinds, one per chamber: Vector maple leaf (upper) + Pixel word OAK (lower) |
| H | Vector word SEA inside a plain brick frame (Tab Top) |
| I | a Lattice + a small Pixel owl accent |

Not built on RenderRanchy (Fred). The harness code for content is new and untested in a browser until that run.

## 6. After the sheet (one question at a time)

1. Which seat by default: Smooth or Flat emboss? (A vs B, with the numbers)
2. For an emoji: Pixel, Vector, or both kinds in rotation? (A vs D)
3. Words (G, H): on or off?
4. Lattice (I): on, or off for now?

## 7. Since the sheet (2026-12-30)

- **No separate sheet (Fred):** the content is drawn inside the weekly 12 (`generate.mjs --random 12`) under `rules.content`;
  samples.mjs stays as a dev tool only (its own rules: no random draw, Lattice on).
- **Mesh on (Fred: option B):** a library model picked by mesh-pick.js through the app's own code (the Smithsonian catalog's
  Shape filter = Flat, SMK's live search), seeded per item, CC0 / public domain only, a titled model when there is one;
  downloaded in Node with `bspline-weekly-boards/1` (the tool name only, no account or URL), cached under `<out>/mesh-cache`, served to
  the page by CDP Fetch interception, so the app's Insert path runs unchanged. A library that fails is passed over for the
  rest of the run (named in the item's `tried`); the Smithsonian rows carry no per-row licence, so its declared library
  licence (CC0, Smithsonian Open Access) is the one recorded.
- **Room:** an item under 0.75 in (`CONTENT_PICK.minSizeIn`) is not worth carving: it moves to the centre alone; when even
  that is too small, the board's brick frame goes (bricks are free, content is required), and a slim template on a narrow
  board is drawn again from a seed of its own (`CONTENT_PICK.redraws`). Over 30 weeks of Fred's rules: 0 boards left without
  room, ~9% drew none (rule: rare = 1 in 12), ~32% keep a brick frame, the smallest 10% of items >= 0.8 in.
- **Build check:** a content item that changed nothing (0 cells) or failed, a board without any Vector / Pixel / Mesh
  feature (unless it drew none), or a feature type the rules turn off = a failed board (generate / finalize exit 1).
- **Ally defects (454322a9):** the Lattice editor session is now applied after '+ Lattice' (the owl's 0 cells: suspected
  open editor; to confirm on the node); the contact sheet uses WEEKLY_PYTHON / the repo .venv / python with a Pillow check,
  else says so; captions wrap (grid_composite.py --wrap).
- **Pixel photo (Fred: "Pixel also has image search"):** a declared row `pixel-photo`, on by default. Its search word is the
  hills' themed emoji's CLDR name (one subject). photo-pick.js runs the app's own Openverse search (core/icon-library.js,
  Photos filter, the app's licences, through the worker the live page names), picks one card by the item's seed, and records
  what the icon sheet hands placeHeightIcon (iconPlacement: full picture URL, iconSource with the credit). The picture is
  downloaded in Node and served to the page by interception. The app has no photo scoring to reuse; none was invented. A
  failed search (2026-12-30: the worker answers 429, Openverse "please register ... available in 50633 seconds", i.e. it
  calls anonymously) falls back to the same subject's Noto emoji in Pixel (`photoFallback` names why).

## 8. Content tuning (Ally runs of 8b1a7aa8 and d9ab6f64, 2026-12-30)

d9ab6f64 chased weak items with knobs (grow, raise height, soften) and it hurt the boards: a camel softened into a lump, a
raised star lowered the carve depth for good (#3 0.66 in, #9 stuck at 1.13), swaps that ended worse were kept. Simplified:

- **Readability first.** An item is judged by its own shape. A weak item (under 2x the hills after the Flat emboss, Mesh too)
  or a too-small one is 1. grown to its room (placement at scale 1), then 2. swapped for another subject (at most 2); every
  swap is placed at ITS room (its own grow) and measured, and is kept only when it measures better than the best the item
  had, else the item goes back to that best. No height raise. Only what stays weak is reported ("still: ..."), not failed.
- **Holes.** A "through" spot (core/engine/build-thicken-data.js) is the carved top at or past the board's back: with the
  shell back, the top offset along its normal by the shell thickness (a near-vertical content wall folds the shell through
  itself); with Thicken off, under the stock bottom. A hole: the board fails. Soften edges is used ONLY to cure one, once,
  0.05 in, on the item whose footprint holds it; a hole that stays means a swap. A hole outside the content is reported.
- **Size by area.** What an item changed must cover a 0.75 in square's area AND be at least 0.75 in across its own main axis
  (the principal axes of the changed cells, not the axis box: a diagonal sliver fails). A build-check rule.
- **Carve depth.** Every rebuild starts from the recipe's own carve depth; a fit lowered for a step that is then abandoned is
  never carried over. The board kept is the best-measured state seen (boardScore: holes, items, thickness, carve depth taken
  away), built again when it was not the last.
- **Up front.** Stamp shapes are picked bold (inscribed / circumradius >= 0.45 from the app's outlines: lozenge, triangle,
  hexagon, heart); Mesh models are picked flat AND compact (box middle / long side >= 0.6, from the catalog, before any
  download) and laid in their best pose (as inserted or Lay flat).
- **The Vector height write (#2 cross, x0.85 at every Height).** Most likely it landed (the d9ab6f64 facts' measure reliefIn is the height READ BACK from the layer: 0.6 / 0.75 there = written; not re-run here, no browser builds on this PC): a Vector is cut with a 90-degree V-bit by default
  (editor/layers.js TOOLING_DEFAULTS profile 'vbit'), whose height is capped at the shape's inscribed radius
  (core/stamp/profiles/vbit.js, the app's "Depth capped" note); a cross under about 1.2 in has arms whose inscribed radius is under 0.25 in, so every Height reads the same. Hence the
  bold-shape pick, and no height step.
- Numbers: recipes.js CONTENT_TUNE, BOLD_MIN; mesh-pick.js MESH_PICK.compact.
