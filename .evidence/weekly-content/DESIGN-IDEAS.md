# Weekly boards, idea first (Fred 2026-12-31: "one idea per board")

## What makes Fred's saved boards work

Studied: the 109 saved "claude ..." boards (read-only GETs of the cloud list, thumbnails and settings; nothing saved).

1. **One titled idea.** The names say it: fern, sunrise, brick tower, stained glass, owl, medallion, garden tiles, caged lion, spine, daisy meadow. One subject per board, never a scatter of small things.
2. **The subject is the size of the board.** It fills the opening (the medallion sun, the owl, the caged lion). Or it repeats over the board (flower carpet, leaf fields, rows of tiles). Or it follows the frame (a vine up the hourglass, bubbles rising in the flask, a river along the frame, falling sand in the sand timer).
3. **The frame is part of the idea.** An hourglass gets two chambers (sun above, dune below). A flask gets a neck to rise through. A tall narrow board becomes a column or a totem.
4. **The hills serve the subject.** Under a subject they are quiet. Fred's boards use density 1 almost always and mapZoom 0.75-1. Since board 21, peakShape is mostly 0.1-1.2, and his small boards use texture 0.05-0.08. The hills are loud only when the land is the idea (the leaf boards 97-104, the anatomy boards).
5. **Bricks only when they say something:** a tower, a paved garden, a doorway, a frame. A full wall never sits under a small item.
6. **Carve height follows size.** 4x6 boards: 0.6-0.8 in. Large boards: up to 1.5 in.

## The creations (commit 393dc3d1, tools/repro/creations)

These are Fred's saved claude 1-4 and 11-14 (Hourglass Garden, Sand Timer, Tide Pool, Tracery, Alchemist's Flask, Causeway, First Rain, Fishing Net). The commit is not on any branch, but it is in the repo's objects: `git show 393dc3d1:tools/repro/creations/recipes.mjs`. How each one was made:

- **One concept line that names harmony or contrast, and why.** Examples:
  - "Contrast: masonry against flow"
  - "Harmony: the water answers the frame"
- **Two or three hand-chosen effects, no more.** Each serves the concept: a filter, a frame ring, and one art piece.
- **Art comes in two styles, and never as one big perfect shape:**
  - HAND-DRAWN: many short jittered strokes (a sketched vine with alternating leaves).
  - PRECISE: many small exact repeats (quarry diamonds, rising bubbles, rain streaks with splash rings).
- **The art follows the frame:**
  - a trellis built on the frame-offset contour;
  - ripple rings that are true offsets of the frame;
  - a glass ring just inside the flask;
  - a net hanging from the top and swelling with the wavy edge.
- **The brick frame is quiet:** a thin, low ring (weathered fieldstone or one red header course) that edges the idea.
- **Carve height is chosen per piece** (0.5-1.5 in).

What the weekly tool cannot do yet is the composed art: the trellis, echo rings, bubbles, rain and diamond fields drawn as Vector paths. Its content rows are single emoji, shapes and models. **Next step (proposed):** an `art` content row that imports declared SVG path data through the Vector SVG import, with the creations' motif functions (sketch, leaves, bubbles, rainStreaks, splashes, diamondField, offset rings) as its library. That is what lets an idea repeat over the board or follow the frame, instead of placing one picture.

**Stale filters in the creations.** The app removed these on 2026-12-26 (d4f6e467). Its rule for saved boards is "use the next filter":

| Creation | Old filter | App's next filter | Idea repair |
|---|---|---|---|
| First Rain | cracked | faceted | **crackedRock** (the look the idea needs) |
| Causeway | basalt | artifact | artifact (honeycombRock would echo the columns better: proposal) |
| Fishing Net | carved | faceted | faceted |

Other removed filters: hetero goes to artifact, chest to faceted, ripples to sandstone, silk to eroded. Ideas apply these through `ideas.js FILTER_REPAIRS` (the app's REMOVED_FILTERS, with cracked overridden) and record what was repaired in `recipe.idea.repaired`.

## Why the random week failed

Each random week stacked independent draws: busy hills (mapZoom 0.7-1.6, density 0.6-1, peakShape 1-3.5, texture 1), a wall, a frame, a plant, and a small item placed on top. That is several ideas at once, and the item reads as a sticker. The tuning (grow, swap) cannot fix this, because the problem is the composition, not readability.

## The idea recipe (tools/weekly-boards/ideas.js)

`{ title, concept, source, from?, closest?, board, frame, terrain, params, bricks?, content }`

- **title + concept:** the idea, in Fred's words: a short title and one line saying what the board shows. The Wednesday task's model writes 12 of these a week.
- **terrain:** a mood from `TERRAIN_MOODS` (calm / soft / lively). This is the one table for the hills' numbers. Fred has not approved the numbers yet. calm = mapZoom 2, density 1, peakShape 0.2, texture 0.06 (the Ally's bare tests and Fred's papa / Jean boards).
- **carve height:** `recipes.js CARVE_HEIGHT`, interpolated on the board's short side. Short side 4 in gives 0.7, 4.5 in gives 0.8, 9 in gives 1.5. The value never goes over the rules' max, which is 1.5 since Fred's "1.5 is good". An idea may set its own. The random proposer now uses this rule too, instead of the max.
- **content:** recipe items, plus three things only ideas have:
  - `spot + scale`: placed in the opening.
  - `anchor: { fanCentre }`: placed on a European fan centre.
  - `modelRef`: names a Mesh model from the catalog, instead of drawing one by seed.
  - `turnDeg` turns a laid Mesh about the board's normal.
- **built as composed:** `tune: false` means no grow and no swap. Fred's rules (frames, size, thickness, no plot, content needOneOf) are still checked. The size and hole checks are reported as safety notes only.

## Idea sources

1. **The seed library** (`idea-library.js SEED_IDEAS`, 30 ideas), written in the style above: one subject at board scale, the frame used, quiet hills.
2. **The random generator as a PROPOSER, not a finisher.** A random board can suggest a starting point. The idea step then keeps only what serves one idea. Examples from the 12d run (the Ally's eye):
   - #6: European fan bricks around the shell dome. Fred picked this one; it becomes Scallop, below.
   - #2: a fieldstone wall with a bead arch frame, but too many small items.
   - #4: an hourglass roof with a soldier brick frame, but the scorpion got lost.
3. **Fred's picks** (`source: 'pick'`), such as Scallop.

## Worked example: Scallop (Fred's pick, 12d #6)

**12d #6 as built:** template_13 at 8 x 9.5. Simplex hills: mapZoom 0.75, density 0.82, peakShape 1.35. A fig leaf. A European fan wall with a plain soldier frame at 1.5 in, weathered. A 2.3 in Mimachlamys asperrima (CC0) at [0, -0.75].

**Measured in Node, with the app's own brick code** (frame contour, then bricksContourBands, then the europeanFanLayout grid):

- The wall's main fan has its centre (hinge) at [0, -0.221], with R = 3.204 in.
- It opens upward from just under the board's middle. That is why the 12d shell looked like the fans' centre.
- Bigger wall bricks give a bigger fan: at 2 in, R = 4.204 and the centre is at [0, -1.221].
- A test pins these centres to the layout's own key pieces.

**Is the shell in the carved surface?** The shell's measure (12d facts) is in the carved heights: signal 0.63 in, 2.9 times the hills under it. The dark shell with the blue outline in the old picture was the placement ghost. Since then the renders hide the ghost, gizmo and outline, so the previews show the carve only. The fan bricks did not cover the shell: the shell cut its own place in them (Cover). Ribs at about 0.15 in spacing need the full grid (0.05 in), not the 0.1 in preview grid: build with `--quality full`.

**One idea: the shell's hinge on the fan's hinge, so its ribs run on as the fan's joints.**

- Removed because they do not serve the idea: the fig leaf; the busy hills (now calm); the max carve height (now the size rule's 1.35 in).
- The shell's hinge is anchored on the fan centre nearest the middle, lifted by half the shell's size. The 12d render showed the hinge toward -Y, so turnDeg is 0.
- Three variants (`IDEA_LISTS.scallop`):
  - **A, fan echo:** 1.5 in bricks, a 2.6 in shell. A ring of fan bricks echoes its rim.
  - **B, big fan:** 2 in wall bricks with a 1.5 in frame, a 3.2 in shell in a 4.2 in fan.
  - **C, shell fills the fan:** a 3.1 in shell, about the fan's radius. New, crisp bricks.

## Contact sheet: each board next to Fred's closest

`generate.mjs --fred-boards <dir>` reads a folder of saved project JSONs (the Ally's copies). The closest board is the idea's named `closest` if it is in the folder. Otherwise it is the board with the most alike settings (`fred-boards.js SIMILARITY`: frame, filter, wall, frame preset, content kinds, plant, anatomy, size). The review sheet and contact.png show one row per board: the new board, then Fred's.

## Open

- The `art` content row (above) is needed before the creations' style (composed, frame-following motifs) can be written as idea recipes.
- The `TERRAIN_MOODS` numbers wait for Fred's yes.
