# Filter Terrain: design note (lab round, 2026-12-26)

Fred: "the shape is independent from texture, but I want filters to have their own matching terrain too ... I could raise or
lower the shape panel one depending on how much of the texture terrain I want." Then: "some may not need it", "we create new
terrain by filters, so they make sense", "this follows its filter symmetry too", "both terrain influence applied at the
same time".

Nothing in the app changed. The proto is `tools/filter-lab/protos/with-terrain.js` (mechanism) and
`tools/filter-lab/protos/terrain-decls.js` (the declarations); numbers come from `tools/filter-lab/terrain-probe.mjs`.
Line numbers below are `core/terrain.js` at origin/main bfe37ede (branch texture-symmetry will shift them).

## Recommendation in five lines

1. **Two sliders.** Shape (Terrain Shape panel, default 1) multiplies the panel's hills. Filter Terrain (Terrain Texture
   panel, per filter) sets how much of the filter's own landforms.
2. **One mechanism:** `fine = detail + filterTerrain * land`, computed where the filter is called. The fine value then goes
   through today's valley / peak split unchanged. Both terrains always apply together (a sum).
3. **One declaration per filter module**, `export const terrain = ...`: own (embedded or crafted), generic, or absent =
   none (no slider shown).
4. **Defaults reproduce today bit for bit:** embedded filters 1, crafted and generic 0, Shape 1. No migration needed.
5. **Generic fallback = "magnified"** (the filter itself zoomed 4x on a coarse lattice, blurred, cubic B-spline). Crafted
   terrains look better wherever one was designed; the generic one is for filters nobody has crafted yet.

## 1. The mechanism

A declaration resolves to two functions of the texture coordinates, same signature as a mode fn
`(su, sv, aspect, params, noiseRefs)`:

- `detail`: the filter with its big landforms flat;
- `land`: the landforms, a signed offset in the filter's own value units.

```
fine = detail + filterTerrain * land          // then today's Pass 1 + 2, untouched
h    = lerp(fine * LOW, PEAK_BASE + fine * PEAK_RNG, shape * coarse)
```

| kind | the module exports | detail | land | default |
|---|---|---|---|---|
| embedded | `terrain = { kind: 'own', default: 1, detail }` | `terrain.detail` | `fn - detail` | 1 |
| crafted | `terrain = { kind: 'own', default: 0, land }` | `fn` | `terrain.land` | 0 |
| generic | `terrain = { kind: 'generic', default: 0 }` | `fn` | derived lattice | 0 |
| none | nothing | `fn` | none | no slider |

Skips that keep it exact and cheap (`filterFine` in with-terrain.js):

- embedded, amount 1: call `fn` alone (today's value, bit for bit);
- embedded, amount 0: call `detail` alone;
- crafted / generic, amount 0: call `fn` alone, `land` is never evaluated (today's value and today's cost).

Where the value lives: `P.filterTweaks[id].terrain` (per filter, like every other filter slider; absent = the declared
default). The row is drawn from the declaration, next to Texture Strength.

### Hooks in core/terrain.js

- **150-156** (`modeFunc = withPlant(withAnatomy(NoiseModes[...]))`): wrap the filter first:
  `withAnatomy(withFilterTerrain(NoiseModes[noiseType], NoiseTerrain[noiseType], amount, params), ...)`. Same pattern as
  the two wrappers already there. Amount at its default hands back the filter's own fn (as `withPlant` does for
  `plant: 'none'`), so line **212** (`let fine = modeFunc(...)`) does not change.
- **140** (`tweaks`): the amount is read here once: `tweaks.terrain ?? decl.default`.
- **320** (`let h = lerp(...)`): `if (shapeAmount !== 1) coarse *= shapeAmount;` just before it, after Density (310-318).
  `P.shapeAmount` absent = 1 = no multiply.
- **251-258** (Flat, no hills): nothing to add. The filter terrain is inside `fine`, so a flat board shows it too; the
  Shape slider has no effect there (there is no coarse field).
- **61-67** (Terrain Fit memo key): nothing to add. `filterTweaks` and `shapeAmount` are already in the key.
- **Generic lattice**: built once per `makeTerrainSampler` (121), lazily, keyed on the `modeParams` object. It does not
  depend on nx / nz, so the preview, the Send grid and the fit's reference sampling read the same field.
- `core/noise/index.js` **70**: one more table, `NoiseTerrain = { id -> m.terrain ?? null }`, read by terrain.js and by
  the slider row.

### Symmetry (assumes texture-symmetry lands first)

The filter terrain is computed inside the mode wrapper, so it receives the TEXTURE's folded coordinates and follows
`P.textureSymmetry` with no code of its own. The Shape hills keep the shape's fold. The generic lattice is laid out in
texture coordinates, so it mirrors with the texture.
Render: `symmetry-moon-shapeX-textureNone.png`, `symmetry-mycelium-shapeX-textureNone.png` (left = texture mirrored with
the shape, right = shape Mirror X + texture None; both sliders 0.5).

## 2. Combination: add before the split (recommended)

Compared in `combine-moon.png` and `combine-mycelium.png` (left = recommended, right = landforms added to the coarse
field instead).

| | add to fine, before the split (recommended) | add to the coarse field |
|---|---|---|
| Shape 0 + Filter Terrain 1 | the filter's own landscape alone | same |
| Shape 1 + Filter Terrain 0 | today's generic look | same |
| Shape 0.6 + Filter Terrain 0.4 | a sum of both | a sum of both |
| embedded filters reproduce today | yes, at 1 | **no** value of the slider does |
| code | one wrapper, Pass 2 untouched | Pass 2 rewritten |
| look | identical character | craters / detail a little stronger on the landform's high ground |

The two look almost the same. Only "add to fine" lets Moon, Eroded, Dunes and Mars load exactly as saved, because that is
where their landscape already sits today.

One consequence to know: Texture Strength and Detail Density act on `fine`, so they scale the filter terrain too (as they
already do for Moon's basins today). Keeping that is what keeps saved boards exact.

On a legacy board (no Terrain Fit 'fill'), Shape 0 gives the filter terrain at the valley share only (22% of the carve
depth), the same height the Flat (no hills) shape gives today. With 'fill' it spans the full depth.

## 3. Defaults and bit-exactness

Measured by `terrain-probe.mjs`: 4 x 6 in board, 40 samples/in (38 801 heights), hills, Terrain Fit 'fill', seed 42,
heights compared as Float32 bits against the app filter.

| filter | kind | default | heights that differ from today |
|---|---|---|---|
| Stone | generic | 0 | 0 of 38 801 |
| Mycelial Web | crafted | 0 | 0 of 38 801 |
| Coral Reef | crafted | 0 | 0 of 38 801 |
| Moon Surface | embedded | 1 | 0 of 38 801 |
| Eroded Hills | embedded | 1 | 0 of 38 801 |
| Wind Dunes | embedded | 1 | 0 of 38 801 |
| Mars Surface | embedded (not prototyped) | 1 | 0 by construction (amount 1 calls `fn` alone) |

Bit-exact is possible for every filter, on one condition: **the amount-1 branch must call `fn` alone.** Without it,
`detail + 1 * (fn - detail)` is not `fn` in floating point: Moon 696 of 38 801 raw values differ (max 5.6e-17), Dunes
6 365 (max 1.7e-17), Eroded 0. With the branch: 0 for all three. So no MIGRATIONS entry is needed (no default changes and
no preset lays differently); the pin is the existing `tests/heightmap-golden.test.js` plus one new absent-field test per
kind (`filterTweaks[id].terrain` absent and `shapeAmount` absent = the golden hash).

The lab's own trick was checked too: the wrapper recomputes the coarse value to apply Shape without editing terrain.js;
at Shape 1 through that path the heights differ from the app by 0.

## 4. Per-filter recommendation

Judged from the 3x3 sheets and from an all-filters hills sheet at seed 42. "Own" = worth crafting; until someone crafts
it, the filter can declare `generic` or nothing.

| filter | declare | terrain | reason |
|---|---|---|---|
| Moon Surface | own (embedded, 1) | the two largest crater classes: basins, rims, central peaks | prototyped; the clearest win, small craters stay when the basins go |
| Eroded Hills | own (embedded, 1) | the drainage-basin hills under the gullies | prototyped; at 0 only the gully net is left |
| Wind Dunes | own (embedded, 1) | the dune's stoss / slip-face profile; ripples + grain stay | prototyped; at default scale one dune IS the landform |
| Mars Surface | own (embedded, 1) | continental relief + mesa terraces; channels, craters, streaks stay | already one term (`relief`) in mars.js |
| Mycelial Web | own (crafted, 0) | buried roots: rounded swells that run with the main strands (same warp, 0.3x frequency) | prototyped; with the v2 hub: a mound under the hub, web draped over it |
| Coral Reef | own (crafted, 0) | a reef dome under each colony, sand channels sunk between | prototyped; the dome is the filter's own colony field, so it sits exactly under the coral |
| Venus Surface | own (crafted, 0) | broad volcanic rises and coronae (ring swells) | flow lines need something to flow around |
| Glacier Ice | own (crafted, 0) | a valley trough: high flanks, the ice tongue down the middle | gives the flow bands a direction |
| Molten Crust | own (crafted, 0) | overlapping flow lobes with raised fronts | matches the crust's plates |
| Cracked Earth | own (crafted, 0) | shallow playa pans: plates dish toward each basin centre | subtle, fits a dried lake bed |
| Reptile Scales (lab) | own (crafted, 0) | a body swell along the folds | when the filter graduates |
| Sandstone Waves | generic | magnified wave field | broad swells already match its look |
| Fibrous Grain | generic | magnified | a knotted texture reads fine as broad knots |
| Ridged Armor | none | | its plates are already board-sized |
| Smooth Hills | none | | it is a hills texture; the Shape slider covers it |
| Draped Silk | none | | already only broad folds |
| Hand-Carved | none | | tool facets on a flat panel; a landform fights the look |
| Faceted Stone | none | | facets are board-sized already |
| Artifact | none | | a flat worked surface |
| Stone | none (or generic) | | see `grid-stone.png`: the generic terrain only tilts the big blocks, hard to see; a wall face is flat |

## 5. The generic method

Sheet: `methods-stone-mycelium.png` (Shape 0, Filter Terrain 1, so only the derived terrain shows).

- **method 1, magnified (recommended):** the filter sampled zoomed 4x about the texture centre on a 48-cells-per-unit
  lattice, 3 binomial blur passes, stretched to 0..1 over the board, read with a cubic B-spline. Mycelium gets broad
  ridged veins and troughs; stone gets a slow tilt of its blocks.
- **method 2, low-pass:** the mean of 4 x 4 filter samples per cell on a 14-cell lattice. Almost flat for both filters: a
  uniform texture has a uniform average.
- **method 3, activity:** the spread of those samples (where the texture is busy). Also almost flat.

Only method 1 makes landforms with the texture's own character, and it is the cheapest. Methods 2 and 3 can be dropped.

DINOv2: no reference photos for stone or mycelium were found on this PC, so the tiles were scored against the filter's own
texture view (a weak proxy). Stone: 0.616 to 0.619 for every method (no signal). Mycelium: activity 0.685, low-pass 0.671,
crafted 0.640, magnified 0.621: the scorer prefers the tiles where the terrain is nearly absent, i.e. it measures "looks
like the texture", not "has a good landform". The pick is by eye.

## 6. Cost

`generateHeightmap`, 4 x 6 in at 40/in, hills + fill, the fit rebuilt on every run (about 145 000 filter calls), fastest of
9 on a shared machine (run to run noise about +-20%):

| filter | today | FT 0 | FT 0.5 declared | FT 1 declared | FT 0.5 generic (magnified) |
|---|---|---|---|---|---|
| Stone (generic) | 55 | 55 | 64 | 63 | 70 |
| Mycelial Web (crafted) | 77 | 71 | 128 | 111 | 98 |
| Coral Reef (crafted) | 109 | 102 | 132 | 144 | 128 |
| Moon (embedded) | 96 | 75 | 151 | 91 | 103 |
| Eroded (embedded) | 48 | 47 | 77 | 55 | 49 |
| Dunes (embedded) | 80 | 67 | 115 | 66 | 68 |

(ms.) Reading it:

- At the defaults the cost is today's (the wrapper hands back the filter's own fn).
- Generic: about +10 to +20 ms per build (lattice build about 2 000 filter calls, then 16 lattice reads per sample).
- Crafted: +25 to +50 ms in the proto, because each `land` recomputes the warp noise its filter already computed. In the
  app the land would share those terms inside the filter file and cost a few ms.
- Embedded between 0 and 1: two filter calls per sample, +50 to +60%. An optional `terrain.parts(…, out)` that fills
  detail and land in one pass removes it; worth it for Moon only.

## 7. Sheets (all hills view, seed 42, 4 x 6 in, no reference photos)

In `shots/filter-terrain/` of the filter-terrain-design worktree (shots/ is git-ignored; this note is tracked as
`docs/design/FILTER-TERRAIN-DESIGN.md`).

- `grid-stone.png`, `grid-mycelium.png`, `grid-moon.png`, `grid-eroded.png`: rows Shape 1 / 0.5 / 0, columns Filter
  Terrain 0 / 0.5 / 1.
- `grid-dunes.png` (embedded), `grid-reef.png` (crafted): same layout.
- `methods-stone-mycelium.png`: generic methods 1 / 2 / 3.
- `combine-moon.png`, `combine-mycelium.png`: the two combinations.
- `symmetry-moon-shapeX-textureNone.png`, `symmetry-mycelium-shapeX-textureNone.png`: shape Mirror X, texture None, both
  sliders 0.5 (right tile; left = texture mirrored too).

Re-render any of them: `node tools/filter-lab/grid.mjs --mode proto:terrMoon --view hills --set seed=42 --vary
filterTerrain=0,0.5,1 --vary2 shape=1,0.5,0 --cell 300 --out <file>`. Lab-only switches: `method` (0 declared, 1-3
generic), `combine` (0 / 1), `texSym` (1 = texture unfolded).

## 8. Open questions for Fred

1. Slider range: 0..1, or up to 2 to exaggerate a filter's landforms? (The proto allows 2.)
2. Should Texture Strength keep scaling the filter terrain (exact for saved boards), or only the detail on new boards?
